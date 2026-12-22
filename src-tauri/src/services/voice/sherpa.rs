//! Dynamic FFI loader (`dlopen`) for Sherpa-ONNX v2.0.3 supporting:
//! 1. Online streaming Alibaba Paraformer bilingual (zh-en) ASR (~226 MB int8)
//! 2. Offline high-precision Alibaba SenseVoice-Small (zh/en/yue/ja/ko, auto punctuation & ITN, ~228 MB int8)
//!
//! Both share the same `libsherpa-onnx-c-api.dylib` (~8.7 MB), zero extra Cargo deps.

use futures::StreamExt;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::ffi::{c_char, c_float, c_int, c_void, CStr, CString};
use std::fs;
use std::io::Write;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::config::global_variable;

pub const SHERPA_VERSION: &str = "v2.0.3";
#[cfg(target_arch = "aarch64")]
pub const SHERPA_RUNTIME_SHA256: &str =
    "fb8854a17d2abd0704217da577a555a6b4b949f509f54f6e5386ded7c74b8818";
#[cfg(not(target_arch = "aarch64"))]
pub const SHERPA_RUNTIME_SHA256: &str =
    "cd652ba19061af79af4c475681ae2a204e413f529d1e696c1d9517ac23214c07";
#[cfg(target_arch = "aarch64")]
pub const SHERPA_RUNTIME_URLS: &[&str] = &[
    "https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-osx-arm64-shared-no-tts-lib.tar.bz2",
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-osx-arm64-shared-no-tts-lib.tar.bz2",
];
#[cfg(not(target_arch = "aarch64"))]
pub const SHERPA_RUNTIME_URLS: &[&str] = &[
    "https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-osx-x64-shared-no-tts-lib.tar.bz2",
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-osx-x64-shared-no-tts-lib.tar.bz2",
];

/// Direct int8 Paraformer files (~226 MB total). Primary: ModelScope CDN (~20 MB/s).
const PARAFORMER_MIRROR_BASES: &[(&str, bool)] = &[
    (
        "https://modelscope.cn/models/pengzhendong/sherpa-onnx-streaming-paraformer-bilingual-zh-en/resolve/master",
        true,
    ),
    (
        "https://huggingface.co/csukuangfj/sherpa-onnx-streaming-paraformer-bilingual-zh-en/resolve/main",
        false,
    ),
];

/// Direct int8 SenseVoice-Small files (~228 MB total). Primary: ModelScope CDN (~20 MB/s).
const SENSEVOICE_MIRROR_BASES: &[(&str, bool)] = &[
    (
        "https://modelscope.cn/models/pengzhendong/sherpa-onnx-sense-voice-zh-en-ja-ko-yue/resolve/master",
        true,
    ),
    (
        "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main",
        false,
    ),
];

struct ModelFileSpec {
    filename: &'static str,
    expected_bytes: u64,
    min_bytes: u64,
}

const PARAFORMER_FILES: &[ModelFileSpec] = &[
    ModelFileSpec {
        filename: "tokens.txt",
        expected_bytes: 75_756,
        min_bytes: 10_000,
    },
    ModelFileSpec {
        filename: "decoder.int8.onnx",
        expected_bytes: 71_664_561,
        min_bytes: 50_000_000,
    },
    ModelFileSpec {
        filename: "encoder.int8.onnx",
        expected_bytes: 165_462_184,
        min_bytes: 120_000_000,
    },
];

const SENSEVOICE_FILES: &[ModelFileSpec] = &[
    ModelFileSpec {
        filename: "tokens.txt",
        expected_bytes: 315_894,
        min_bytes: 50_000,
    },
    ModelFileSpec {
        filename: "model.int8.onnx",
        expected_bytes: 239_233_841,
        min_bytes: 180_000_000,
    },
];

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParaformerStatus {
    pub runtime_installed: bool,
    pub model_installed: bool,
    pub ready: bool,
    pub model_dir: String,
    pub disk_bytes: u64,
    pub version: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SenseVoiceStatus {
    pub runtime_installed: bool,
    pub model_installed: bool,
    pub ready: bool,
    pub model_dir: String,
    pub disk_bytes: u64,
}

pub fn base_dir() -> Result<PathBuf, String> {
    let app_dir = global_variable::get("PATH_APP_DIR").ok_or_else(|| {
        crate::tr!(
            "PATH_APP_DIR 未初始化",
            "PATH_APP_DIR 尚未初始化",
            "PATH_APP_DIR is not initialized"
        )
        .to_string()
    })?;
    Ok(PathBuf::from(app_dir)
        .join("voice_models")
        .join("sherpa-onnx"))
}

pub fn lib_dir() -> Result<PathBuf, String> {
    Ok(base_dir()?.join("lib"))
}

pub fn model_dir() -> Result<PathBuf, String> {
    Ok(base_dir()?.join("model"))
}

pub fn sensevoice_dir() -> Result<PathBuf, String> {
    Ok(base_dir()?.join("sensevoice"))
}

fn find_file_in_dir(dir: &Path, candidates: &[&str]) -> Option<PathBuf> {
    if !dir.is_dir() {
        return None;
    }
    for name in candidates {
        let p = dir.join(name);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Ok(entries) = fs::read_dir(dir) {
        for ent in entries.flatten() {
            let sub = ent.path();
            if sub.is_dir() {
                for name in candidates {
                    let p = sub.join(name);
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
    }
    None
}

fn find_dylib(dir: &Path, prefix: &str) -> Option<PathBuf> {
    if !dir.is_dir() {
        return None;
    }
    let mut matches: Vec<PathBuf> = Vec::new();
    let scan = |d: &Path, out: &mut Vec<PathBuf>| {
        if let Ok(entries) = fs::read_dir(d) {
            for ent in entries.flatten() {
                let p = ent.path();
                if let Some(fname) = p.file_name().and_then(|s| s.to_str()) {
                    if fname.starts_with(prefix) && fname.ends_with(".dylib") && p.is_file() {
                        out.push(p);
                    }
                }
            }
        }
    };
    scan(dir, &mut matches);
    if matches.is_empty() {
        if let Ok(entries) = fs::read_dir(dir) {
            for ent in entries.flatten() {
                let sub = ent.path();
                if sub.is_dir() {
                    scan(&sub, &mut matches);
                    let sub_lib = sub.join("lib");
                    if sub_lib.is_dir() {
                        scan(&sub_lib, &mut matches);
                    }
                }
            }
        }
    }
    matches.sort_by_key(|p| {
        p.file_name()
            .map(|s| s.to_string_lossy().len())
            .unwrap_or(999)
    });
    matches.into_iter().next()
}

fn dir_size(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }
    let mut total = 0u64;
    let mut stack = vec![path.to_path_buf()];
    while let Some(cur) = stack.pop() {
        if let Ok(entries) = fs::read_dir(&cur) {
            for ent in entries.flatten() {
                let p = ent.path();
                if let Ok(meta) = fs::symlink_metadata(&p) {
                    if meta.is_file() {
                        total += meta.len();
                    } else if meta.is_dir() {
                        stack.push(p);
                    }
                }
            }
        }
    }
    total
}

fn is_runtime_installed(ldir: &Path) -> bool {
    find_dylib(ldir, "libsherpa-onnx-c-api").is_some()
        && find_dylib(ldir, "libonnxruntime").is_some()
}

pub fn check_status() -> ParaformerStatus {
    let base = match base_dir() {
        Ok(b) => b,
        Err(_) => {
            return ParaformerStatus {
                runtime_installed: false,
                model_installed: false,
                ready: false,
                model_dir: String::new(),
                disk_bytes: 0,
                version: SHERPA_VERSION.to_string(),
            };
        }
    };
    let ldir = base.join("lib");
    let mdir = base.join("model");
    let runtime_installed = is_runtime_installed(&ldir);
    let encoder = find_file_in_dir(&mdir, &["encoder.int8.onnx", "encoder.onnx"]);
    let decoder = find_file_in_dir(&mdir, &["decoder.int8.onnx", "decoder.onnx"]);
    let tokens = find_file_in_dir(&mdir, &["tokens.txt"]);
    let model_installed = encoder.is_some() && decoder.is_some() && tokens.is_some();
    ParaformerStatus {
        runtime_installed,
        model_installed,
        ready: runtime_installed && model_installed,
        model_dir: base.to_string_lossy().into_owned(),
        disk_bytes: dir_size(&mdir),
        version: SHERPA_VERSION.to_string(),
    }
}

pub fn check_sensevoice_status() -> SenseVoiceStatus {
    let base = match base_dir() {
        Ok(b) => b,
        Err(_) => {
            return SenseVoiceStatus {
                runtime_installed: false,
                model_installed: false,
                ready: false,
                model_dir: String::new(),
                disk_bytes: 0,
            };
        }
    };
    let ldir = base.join("lib");
    let sdir = base.join("sensevoice");
    let runtime_installed = is_runtime_installed(&ldir);
    let model = find_file_in_dir(&sdir, &["model.int8.onnx", "model.onnx"]);
    let tokens = find_file_in_dir(&sdir, &["tokens.txt"]);
    let model_installed = model.is_some() && tokens.is_some();
    SenseVoiceStatus {
        runtime_installed,
        model_installed,
        ready: runtime_installed && model_installed,
        model_dir: sdir.to_string_lossy().into_owned(),
        disk_bytes: dir_size(&sdir),
    }
}

pub fn delete_installed() -> Result<(), String> {
    invalidate_paraformer_cache();
    let mdir = model_dir()?;
    if mdir.exists() {
        fs::remove_dir_all(&mdir).map_err(|e| {
            crate::tr_fmt!(
                "清理 Paraformer 模型失败: {}",
                "清理 Paraformer 模型失敗: {}",
                "Failed to remove Paraformer model: {}",
                e
            )
        })?;
    }
    cleanup_lib_if_unused();
    Ok(())
}

pub fn delete_sensevoice() -> Result<(), String> {
    invalidate_sensevoice_cache();
    let sdir = sensevoice_dir()?;
    if sdir.exists() {
        fs::remove_dir_all(&sdir).map_err(|e| {
            crate::tr_fmt!(
                "清理 SenseVoice 模型失败: {}",
                "清理 SenseVoice 模型失敗: {}",
                "Failed to remove SenseVoice model: {}",
                e
            )
        })?;
    }
    cleanup_lib_if_unused();
    Ok(())
}

fn cleanup_lib_if_unused() {
    if !check_status().model_installed && !check_sensevoice_status().model_installed {
        if let Ok(ldir) = lib_dir() {
            let _ = fs::remove_dir_all(&ldir);
        }
    }
}

async fn ensure_runtime_installed<F>(
    direct_client: &reqwest::Client,
    proxy_client: &reqwest::Client,
    ldir: &Path,
    tmp_dir: &Path,
    cancel_flag: &AtomicBool,
    on_progress: &mut F,
) -> Result<(), String>
where
    F: FnMut(&str, u64, u64, f64, &str),
{
    if is_runtime_installed(ldir) {
        return Ok(());
    }
    let archive = tmp_dir.join("runtime.tar.bz2");
    let mut last_err = String::new();
    let mut ok = false;
    for (idx, url) in SHERPA_RUNTIME_URLS.iter().enumerate() {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err(crate::tr!("已取消下载", "已取消下載", "Download cancelled").to_string());
        }
        let client = if idx == 0 { direct_client } else { proxy_client };
        match download_file_with_progress(
            client,
            url,
            &archive,
            1_000_000,
            Some(SHERPA_RUNTIME_SHA256),
            cancel_flag,
            |done, total| {
                let ratio = if total > 0 {
                    (done as f64 / total as f64).min(1.0)
                } else {
                    0.0
                };
                on_progress(
                    "runtime",
                    done,
                    total,
                    ratio * 0.12,
                    crate::tr!(
                        "正在下载推理运行时…",
                        "正在下載推論執行階段…",
                        "Downloading inference runtime…"
                    ),
                );
            },
        )
        .await
        {
            Ok(()) => {
                ok = true;
                break;
            }
            Err(e) => {
                if cancel_flag.load(Ordering::Relaxed) {
                    return Err(e);
                }
                last_err = e;
            }
        }
    }
    if !ok {
        return Err(crate::tr_fmt!(
            "下载推理运行时失败: {}",
            "下載推論執行階段失敗: {}",
            "Failed to download inference runtime: {}",
            last_err
        ));
    }

    on_progress(
        "extract_runtime",
        0,
        0,
        0.14,
        crate::tr!(
            "正在解压推理运行时…",
            "正在解壓縮推論執行階段…",
            "Extracting inference runtime…"
        ),
    );
    extract_tar_bz2(&archive, &tmp_dir.join("runtime_extract"))?;
    copy_dylibs_recursive(&tmp_dir.join("runtime_extract"), ldir)?;
    let _ = fs::remove_file(&archive);
    let _ = fs::remove_dir_all(tmp_dir.join("runtime_extract"));
    Ok(())
}

async fn download_model_files<F>(
    direct_client: &reqwest::Client,
    proxy_client: &reqwest::Client,
    target_dir: &Path,
    tmp_dir: &Path,
    files: &[ModelFileSpec],
    mirrors: &[(&str, bool)],
    stage_name: &str,
    cancel_flag: &AtomicBool,
    on_progress: &mut F,
) -> Result<(), String>
where
    F: FnMut(&str, u64, u64, f64, &str),
{
    let grand_total: u64 = files.iter().map(|f| f.expected_bytes).sum();
    let mut completed_bytes: u64 = 0;

    for spec in files {
        let dest = target_dir.join(spec.filename);
        if let Ok(meta) = fs::metadata(&dest) {
            if meta.len() >= spec.min_bytes {
                completed_bytes += meta.len();
                continue;
            }
        }

        if cancel_flag.load(Ordering::Relaxed) {
            return Err(crate::tr!("已取消下载", "已取消下載", "Download cancelled").to_string());
        }

        let part = tmp_dir.join(format!("{}.part", spec.filename));
        let mut last_err = String::new();
        let mut ok = false;

        for &(base_url, prefer_direct) in mirrors {
            let url = format!("{}/{}", base_url, spec.filename);
            let clients: &[&reqwest::Client] = if prefer_direct {
                &[direct_client, proxy_client]
            } else {
                &[proxy_client]
            };

            for client in clients {
                if cancel_flag.load(Ordering::Relaxed) {
                    return Err(
                        crate::tr!("已取消下载", "已取消下載", "Download cancelled").to_string()
                    );
                }
                let base_done = completed_bytes;
                match download_file_with_progress(
                    client,
                    &url,
                    &part,
                    spec.min_bytes,
                    None,
                    cancel_flag,
                    |done, _file_total| {
                        let agg_done = (base_done + done).min(grand_total);
                        let ratio = (agg_done as f64 / grand_total.max(1) as f64).min(1.0);
                        let msg = crate::tr_fmt!(
                            "正在下载 {}…",
                            "正在下載 {}…",
                            "Downloading {}…",
                            spec.filename
                        );
                        on_progress(
                            stage_name,
                            agg_done,
                            grand_total,
                            0.15 + ratio * 0.83,
                            &msg,
                        );
                    },
                )
                .await
                {
                    Ok(()) => {
                        ok = true;
                        break;
                    }
                    Err(e) => {
                        if cancel_flag.load(Ordering::Relaxed) {
                            return Err(e);
                        }
                        last_err = e;
                    }
                }
            }
            if ok {
                break;
            }
        }

        if !ok {
            return Err(crate::tr_fmt!(
                "下载 {} 失败: {}",
                "下載 {} 失敗: {}",
                "Failed to download {}: {}",
                spec.filename,
                last_err
            ));
        }

        let written_len = fs::metadata(&part)
            .map(|m| m.len())
            .unwrap_or(spec.expected_bytes);
        if dest.exists() {
            let _ = fs::remove_file(&dest);
        }
        fs::rename(&part, &dest).map_err(|e| {
            crate::tr_fmt!(
                "保存模型文件 {} 失败: {}",
                "儲存模型檔案 {} 失敗: {}",
                "Failed to save model file {}: {}",
                spec.filename,
                e
            )
        })?;
        completed_bytes += written_len;
    }

    Ok(())
}

fn build_download_clients() -> Result<(reqwest::Client, reqwest::Client), String> {
    let direct_client = reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600))
        .user_agent("Racoon-Desktop/3.0")
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "创建直连下载客户端失败: {}",
                "建立直連下載用戶端失敗: {}",
                "Failed to create direct download client: {}",
                e
            )
        })?;
    let proxy_client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600))
        .user_agent("Racoon-Desktop/3.0")
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "创建下载客户端失败: {}",
                "建立下載用戶端失敗: {}",
                "Failed to create download client: {}",
                e
            )
        })?;
    Ok((direct_client, proxy_client))
}

/// Download sherpa-onnx runtime (if missing) + Paraformer bilingual zh-en int8 files (~226 MB).
pub async fn download_bundle<F>(
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<ParaformerStatus, String>
where
    F: FnMut(&str, u64, u64, f64, &str),
{
    let base = base_dir()?;
    let ldir = base.join("lib");
    let mdir = base.join("model");
    let tmp_dir = base.join("_tmp_pf");
    fs::create_dir_all(&ldir).map_err(|e| {
        crate::tr_fmt!(
            "创建运行时目录失败: {}",
            "建立執行階段目錄失敗: {}",
            "Failed to create runtime directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&mdir).map_err(|e| {
        crate::tr_fmt!(
            "创建模型目录失败: {}",
            "建立模型目錄失敗: {}",
            "Failed to create model directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&tmp_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建临时目录失败: {}",
            "建立暫存目錄失敗: {}",
            "Failed to create temporary directory: {}",
            e
        )
    })?;

    let (direct_client, proxy_client) = build_download_clients()?;
    let res = async {
        ensure_runtime_installed(
            &direct_client,
            &proxy_client,
            &ldir,
            &tmp_dir,
            &cancel_flag,
            &mut on_progress,
        )
        .await?;
        download_model_files(
            &direct_client,
            &proxy_client,
            &mdir,
            &tmp_dir,
            PARAFORMER_FILES,
            PARAFORMER_MIRROR_BASES,
            "model",
            &cancel_flag,
            &mut on_progress,
        )
        .await?;
        Ok::<(), String>(())
    }
    .await;

    let _ = fs::remove_dir_all(&tmp_dir);
    res?;

    let final_status = check_status();
    if !final_status.ready {
        return Err(crate::tr!(
            "下载完成，但未找到完整的引擎或模型文件，请重试",
            "下載完成，但未找到完整的引擎或模型檔案，請重試",
            "Download finished, but required engine or model files are missing; please retry"
        )
        .to_string());
    }
    on_progress(
        "done",
        1,
        1,
        1.0,
        crate::tr!(
            "Paraformer 中英双语模型已就绪",
            "Paraformer 中英雙語模型已就緒",
            "Paraformer bilingual model is ready"
        ),
    );
    Ok(final_status)
}

/// Download sherpa-onnx runtime (if missing) + SenseVoice-Small int8 files (~228 MB).
pub async fn download_sensevoice_bundle<F>(
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<SenseVoiceStatus, String>
where
    F: FnMut(&str, u64, u64, f64, &str),
{
    let base = base_dir()?;
    let ldir = base.join("lib");
    let sdir = base.join("sensevoice");
    let tmp_dir = base.join("_tmp_sv");
    fs::create_dir_all(&ldir).map_err(|e| {
        crate::tr_fmt!(
            "创建运行时目录失败: {}",
            "建立執行階段目錄失敗: {}",
            "Failed to create runtime directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&sdir).map_err(|e| {
        crate::tr_fmt!(
            "创建精修模型目录失败: {}",
            "建立精修模型目錄失敗: {}",
            "Failed to create SenseVoice model directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&tmp_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建临时目录失败: {}",
            "建立暫存目錄失敗: {}",
            "Failed to create temporary directory: {}",
            e
        )
    })?;

    let (direct_client, proxy_client) = build_download_clients()?;
    let res = async {
        ensure_runtime_installed(
            &direct_client,
            &proxy_client,
            &ldir,
            &tmp_dir,
            &cancel_flag,
            &mut on_progress,
        )
        .await?;
        download_model_files(
            &direct_client,
            &proxy_client,
            &sdir,
            &tmp_dir,
            SENSEVOICE_FILES,
            SENSEVOICE_MIRROR_BASES,
            "sensevoice",
            &cancel_flag,
            &mut on_progress,
        )
        .await?;
        Ok::<(), String>(())
    }
    .await;

    let _ = fs::remove_dir_all(&tmp_dir);
    res?;

    let final_status = check_sensevoice_status();
    if !final_status.ready {
        return Err(crate::tr!(
            "下载完成，但未找到完整的 SenseVoice 模型文件，请重试",
            "下載完成，但未找到完整的 SenseVoice 模型檔案，請重試",
            "Download finished, but required SenseVoice model files are missing; please retry"
        )
        .to_string());
    }
    on_progress(
        "done",
        1,
        1,
        1.0,
        crate::tr!(
            "SenseVoice 精修模型已就绪",
            "SenseVoice 精修模型已就緒",
            "SenseVoice model is ready"
        ),
    );
    Ok(final_status)
}

async fn download_file_with_progress<F>(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    min_bytes: u64,
    expected_sha256: Option<&str>,
    cancel_flag: &AtomicBool,
    mut on_chunk: F,
) -> Result<(), String>
where
    F: FnMut(u64, u64),
{
    let resp = client.get(url).send().await.map_err(|e| {
        crate::tr_fmt!(
            "网络请求失败: {}",
            "網路請求失敗: {}",
            "Network request failed: {}",
            e
        )
    })?;
    if !resp.status().is_success() {
        return Err(crate::tr_fmt!(
            "下载失败，HTTP {}",
            "下載失敗，HTTP {}",
            "Download failed, HTTP {}",
            resp.status().as_u16()
        ));
    }
    let total = resp.content_length().unwrap_or(0);
    let mut file = fs::File::create(dest).map_err(|e| {
        crate::tr_fmt!(
            "创建临时文件失败: {}",
            "建立暫存檔案失敗: {}",
            "Failed to create temporary file: {}",
            e
        )
    })?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut last_emit = Instant::now() - Duration::from_secs(1);

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::Relaxed) {
            drop(file);
            let _ = fs::remove_file(dest);
            return Err(crate::tr!("已取消下载", "已取消下載", "Download cancelled").to_string());
        }
        let chunk = chunk_res.map_err(|e| {
            crate::tr_fmt!(
                "读取下载流失败: {}",
                "讀取下載串流失敗: {}",
                "Failed to read download stream: {}",
                e
            )
        })?;
        file.write_all(&chunk).map_err(|e| {
            crate::tr_fmt!(
                "写入文件失败: {}",
                "寫入檔案失敗: {}",
                "Failed to write file: {}",
                e
            )
        })?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        if last_emit.elapsed() >= Duration::from_millis(120) {
            last_emit = Instant::now();
            on_chunk(downloaded, total);
        }
    }
    file.flush().map_err(|e| {
        crate::tr_fmt!(
            "刷新文件失败: {}",
            "重新整理檔案失敗: {}",
            "Failed to flush file: {}",
            e
        )
    })?;
    if downloaded < min_bytes {
        let _ = fs::remove_file(dest);
        return Err(crate::tr_fmt!(
            "下载文件不完整（仅 {} 字节，预期至少 {} 字节）",
            "下載檔案不完整（僅 {} 位元組，預期至少 {} 位元組）",
            "Downloaded file is incomplete ({} bytes received, expected at least {} bytes)",
            downloaded,
            min_bytes
        ));
    }
    if let Some(exp) = expected_sha256 {
        let actual = hex::encode(hasher.finalize());
        if !actual.eq_ignore_ascii_case(exp.trim()) {
            let _ = fs::remove_file(dest);
            return Err(crate::tr!(
                "运行时压缩包 SHA-256 完整性校验失败，疑似镜像源返回异常文件",
                "執行階段壓縮檔 SHA-256 完整性驗證失敗，疑似鏡像來源回傳異常檔案",
                "Runtime archive SHA-256 verification failed; mirror may have returned an unexpected file"
            )
            .to_string());
        }
    }
    on_chunk(downloaded, total.max(downloaded));
    Ok(())
}

fn validate_tar_entries(archive: &Path) -> Result<(), String> {
    let out = Command::new("/usr/bin/tar")
        .arg("-tjf")
        .arg(archive)
        .output()
        .map_err(|e| {
            crate::tr_fmt!(
                "检查压缩包目录失败: {}",
                "檢查壓縮檔目錄失敗: {}",
                "Failed to inspect archive entries: {}",
                e
            )
        })?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(crate::tr_fmt!(
            "读取压缩包目录失败: {}",
            "讀取壓縮檔目錄失敗: {}",
            "Failed to read archive listing: {}",
            stderr.trim()
        ));
    }
    let listing = String::from_utf8_lossy(&out.stdout);
    for raw_line in listing.lines() {
        let entry = raw_line.trim();
        if entry.is_empty() {
            continue;
        }
        if entry.starts_with('/') || entry.contains('\0') {
            return Err(crate::tr_fmt!(
                "压缩包包含非法绝对路径条目: {}",
                "壓縮檔包含非法絕對路徑項目: {}",
                "Archive contains illegal absolute path entry: {}",
                entry
            ));
        }
        for comp in Path::new(entry).components() {
            if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
                return Err(crate::tr_fmt!(
                    "压缩包包含越权路径条目: {}",
                    "壓縮檔包含越權路徑項目: {}",
                    "Archive contains disallowed path traversal entry: {}",
                    entry
                ));
            }
        }
    }
    Ok(())
}

fn extract_tar_bz2(archive: &Path, dest: &Path) -> Result<(), String> {
    validate_tar_entries(archive)?;
    let _ = fs::remove_dir_all(dest);
    fs::create_dir_all(dest).map_err(|e| {
        crate::tr_fmt!(
            "创建解压目录失败: {}",
            "建立解壓縮目錄失敗: {}",
            "Failed to create extraction directory: {}",
            e
        )
    })?;
    let out = Command::new("/usr/bin/tar")
        .arg("-xjf")
        .arg(archive)
        .arg("-C")
        .arg(dest)
        .output()
        .map_err(|e| {
            crate::tr_fmt!(
                "调用 tar 解压失败: {}",
                "呼叫 tar 解壓縮失敗: {}",
                "Failed to run tar extraction: {}",
                e
            )
        })?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(crate::tr_fmt!(
            "解压压缩包失败: {}",
            "解壓縮檔案失敗: {}",
            "Failed to extract archive: {}",
            stderr.trim()
        ));
    }
    Ok(())
}

fn copy_dylibs_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    let mut stack = vec![src.to_path_buf()];
    let mut digests: HashMap<String, String> = HashMap::new();
    while let Some(cur) = stack.pop() {
        let Ok(entries) = fs::read_dir(&cur) else {
            continue;
        };
        for ent in entries.flatten() {
            let p = ent.path();
            let Ok(meta) = fs::symlink_metadata(&p) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(p);
                continue;
            }
            if !meta.is_file() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if name.ends_with(".dylib") && !name.contains('/') && !name.contains('\\') && name != "." && name != ".." {
                if let Ok(bytes) = fs::read(&p) {
                    let digest = hex::encode(Sha256::digest(&bytes));
                    let target = dst.join(name);
                    fs::write(&target, &bytes).map_err(|e| {
                        crate::tr_fmt!(
                            "复制动态库 {} 失败: {}",
                            "複製動態函式庫 {} 失敗: {}",
                            "Failed to copy dynamic library {}: {}",
                            name,
                            e
                        )
                    })?;
                    #[cfg(unix)]
                    let _ = fs::set_permissions(&target, fs::Permissions::from_mode(0o755));
                    digests.insert(name.to_string(), digest);
                }
            }
        }
    }
    if !digests.is_empty() {
        let manifest_path = dst.join("runtime_digests.json");
        if let Ok(json) = serde_json::to_string_pretty(&digests) {
            let _ = fs::write(&manifest_path, json);
            #[cfg(unix)]
            let _ = fs::set_permissions(&manifest_path, fs::Permissions::from_mode(0o600));
        }
    }
    Ok(())
}

fn verify_dylib_digest_if_pinned(ldir: &Path, dylib_path: &Path) -> Result<(), String> {
    let manifest_path = ldir.join("runtime_digests.json");
    if !manifest_path.is_file() {
        return Ok(());
    }
    let raw = fs::read_to_string(&manifest_path).map_err(|e| {
        crate::tr_fmt!(
            "读取运行时校验清单失败: {}",
            "讀取執行階段驗證清單失敗: {}",
            "Failed to read runtime digest manifest: {}",
            e
        )
    })?;
    let map: HashMap<String, String> = serde_json::from_str(&raw).map_err(|e| {
        crate::tr_fmt!(
            "解析运行时校验清单失败: {}",
            "解析執行階段驗證清單失敗: {}",
            "Failed to parse runtime digest manifest: {}",
            e
        )
    })?;
    let name = dylib_path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| {
            crate::tr!(
                "无效动态库文件名",
                "無效的動態函式庫檔名",
                "Invalid dynamic library filename"
            )
            .to_string()
        })?;
    let Some(expected) = map.get(name) else {
        return Err(crate::tr_fmt!(
            "动态库 {} 不在已校验清单内，拒绝加载",
            "動態函式庫 {} 不在已驗證清單內，拒絕載入",
            "Dynamic library {} is not in the verified manifest; refusing to load",
            name
        ));
    };
    let bytes = fs::read(dylib_path).map_err(|e| {
        crate::tr_fmt!(
            "读取动态库 {} 失败: {}",
            "讀取動態函式庫 {} 失敗: {}",
            "Failed to read dynamic library {}: {}",
            name,
            e
        )
    })?;
    let actual = hex::encode(Sha256::digest(&bytes));
    if !actual.eq_ignore_ascii_case(expected) {
        return Err(crate::tr_fmt!(
            "动态库 {} 完整性校验失败，请重新下载语音模型",
            "動態函式庫 {} 完整性驗證失敗，請重新下載語音模型",
            "Integrity check failed for dynamic library {}; please re-download the voice model",
            name
        ));
    }
    Ok(())
}

// ==================== Sherpa-ONNX v2.0.3 C-ABI Structs ====================

#[repr(C)]
struct SherpaOnnxFeatureConfig {
    sample_rate: i32,
    feature_dim: i32,
}

#[repr(C)]
struct SherpaOnnxHomophoneReplacerConfig {
    dict_dir: *const c_char,
    lexicon: *const c_char,
    rule_fsts: *const c_char,
}

// --- Online (Streaming Paraformer) ---

#[repr(C)]
struct SherpaOnnxOnlineTransducerModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
    joiner: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOnlineParaformerModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOnlineZipformer2CtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOnlineNemoCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOnlineToneCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOnlineModelConfig {
    transducer: SherpaOnnxOnlineTransducerModelConfig,
    paraformer: SherpaOnnxOnlineParaformerModelConfig,
    zipformer2_ctc: SherpaOnnxOnlineZipformer2CtcModelConfig,
    tokens: *const c_char,
    num_threads: i32,
    provider: *const c_char,
    debug: i32,
    model_type: *const c_char,
    modeling_unit: *const c_char,
    bpe_vocab: *const c_char,
    tokens_buf: *const c_char,
    tokens_buf_size: i32,
    nemo_ctc: SherpaOnnxOnlineNemoCtcModelConfig,
    t_one_ctc: SherpaOnnxOnlineToneCtcModelConfig,
}

#[repr(C)]
struct SherpaOnnxOnlineCtcFstDecoderConfig {
    graph: *const c_char,
    max_active: i32,
}

#[repr(C)]
struct SherpaOnnxOnlineRecognizerConfig {
    feat_config: SherpaOnnxFeatureConfig,
    model_config: SherpaOnnxOnlineModelConfig,
    decoding_method: *const c_char,
    max_active_paths: i32,
    enable_endpoint: i32,
    rule1_min_trailing_silence: c_float,
    rule2_min_trailing_silence: c_float,
    rule3_min_utterance_length: c_float,
    hotwords_file: *const c_char,
    hotwords_score: c_float,
    ctc_fst_decoder_config: SherpaOnnxOnlineCtcFstDecoderConfig,
    rule_fsts: *const c_char,
    rule_fars: *const c_char,
    blank_penalty: c_float,
    hotwords_buf: *const c_char,
    hotwords_buf_size: i32,
    hr: SherpaOnnxHomophoneReplacerConfig,
}

#[repr(C)]
struct SherpaOnnxOnlineRecognizerResult {
    text: *const c_char,
}

// --- Offline (SenseVoice-Small Refiner, exact v2.0.3 layout) ---

#[repr(C)]
struct SherpaOnnxOfflineTransducerModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
    joiner: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineParaformerModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineNemoEncDecCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineWhisperModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
    language: *const c_char,
    task: *const c_char,
    tail_paddings: i32,
    enable_token_timestamps: i32,
    enable_segment_timestamps: i32,
}

#[repr(C)]
struct SherpaOnnxOfflineTdnnModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineSenseVoiceModelConfig {
    model: *const c_char,
    language: *const c_char,
    use_itn: i32,
}

#[repr(C)]
struct SherpaOnnxOfflineMoonshineModelConfig {
    preprocessor: *const c_char,
    encoder: *const c_char,
    uncached_decoder: *const c_char,
    cached_decoder: *const c_char,
    merged_decoder: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineFireRedAsrModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineDolphinModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineZipformerCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineCanaryModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
    src_lang: *const c_char,
    tgt_lang: *const c_char,
    use_pnc: i32,
}

#[repr(C)]
struct SherpaOnnxOfflineWenetCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineOmnilingualAsrCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineMedAsrCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineFunASRNanoModelConfig {
    encoder_adaptor: *const c_char,
    llm: *const c_char,
    embedding: *const c_char,
    tokenizer: *const c_char,
    system_prompt: *const c_char,
    user_prompt: *const c_char,
    max_new_tokens: i32,
    temperature: c_float,
    top_p: c_float,
    seed: i32,
    language: *const c_char,
    itn: i32,
    hotwords: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineFireRedAsrCtcModelConfig {
    model: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineQwen3ASRModelConfig {
    conv_frontend: *const c_char,
    encoder: *const c_char,
    decoder: *const c_char,
    tokenizer: *const c_char,
    max_total_len: i32,
    max_new_tokens: i32,
    temperature: c_float,
    top_p: c_float,
    seed: i32,
    hotwords: *const c_char,
}

#[repr(C)]
struct SherpaOnnxOfflineCohereTranscribeModelConfig {
    encoder: *const c_char,
    decoder: *const c_char,
    language: *const c_char,
    use_punct: i32,
    use_itn: i32,
}

#[repr(C)]
struct SherpaOnnxOfflineModelConfig {
    transducer: SherpaOnnxOfflineTransducerModelConfig,
    paraformer: SherpaOnnxOfflineParaformerModelConfig,
    nemo_ctc: SherpaOnnxOfflineNemoEncDecCtcModelConfig,
    whisper: SherpaOnnxOfflineWhisperModelConfig,
    tdnn: SherpaOnnxOfflineTdnnModelConfig,
    tokens: *const c_char,
    num_threads: i32,
    debug: i32,
    provider: *const c_char,
    model_type: *const c_char,
    modeling_unit: *const c_char,
    bpe_vocab: *const c_char,
    telespeech_ctc: *const c_char,
    sense_voice: SherpaOnnxOfflineSenseVoiceModelConfig,
    moonshine: SherpaOnnxOfflineMoonshineModelConfig,
    fire_red_asr: SherpaOnnxOfflineFireRedAsrModelConfig,
    dolphin: SherpaOnnxOfflineDolphinModelConfig,
    zipformer_ctc: SherpaOnnxOfflineZipformerCtcModelConfig,
    canary: SherpaOnnxOfflineCanaryModelConfig,
    wenet_ctc: SherpaOnnxOfflineWenetCtcModelConfig,
    omnilingual: SherpaOnnxOfflineOmnilingualAsrCtcModelConfig,
    medasr: SherpaOnnxOfflineMedAsrCtcModelConfig,
    funasr_nano: SherpaOnnxOfflineFunASRNanoModelConfig,
    fire_red_asr_ctc: SherpaOnnxOfflineFireRedAsrCtcModelConfig,
    qwen3_asr: SherpaOnnxOfflineQwen3ASRModelConfig,
    cohere_transcribe: SherpaOnnxOfflineCohereTranscribeModelConfig,
}

#[repr(C)]
struct SherpaOnnxOfflineLMConfig {
    model: *const c_char,
    scale: c_float,
}

#[repr(C)]
struct SherpaOnnxOfflineCtcFstDecoderConfig {
    graph: *const c_char,
    max_active: i32,
}

#[repr(C)]
struct SherpaOnnxOfflineRecognizerConfig {
    feat_config: SherpaOnnxFeatureConfig,
    model_config: SherpaOnnxOfflineModelConfig,
    lm_config: SherpaOnnxOfflineLMConfig,
    decoding_method: *const c_char,
    max_active_paths: i32,
    hotwords_file: *const c_char,
    hotwords_score: c_float,
    rule_fsts: *const c_char,
    rule_fars: *const c_char,
    blank_penalty: c_float,
    hr: SherpaOnnxHomophoneReplacerConfig,
    ctc_fst_decoder_config: SherpaOnnxOfflineCtcFstDecoderConfig,
}

#[cfg(unix)]
extern "C" {
    fn dlopen(filename: *const c_char, flag: c_int) -> *mut c_void;
    fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
    fn dlerror() -> *const c_char;
}

#[cfg(target_os = "macos")]
const RTLD_NOW: c_int = 0x2;
#[cfg(target_os = "macos")]
const RTLD_GLOBAL: c_int = 0x8;
#[cfg(target_os = "macos")]
const RTLD_LOCAL: c_int = 0x4;

// Online function pointers
type CreateRecognizerFn =
    unsafe extern "C" fn(*const SherpaOnnxOnlineRecognizerConfig) -> *const c_void;
type DestroyRecognizerFn = unsafe extern "C" fn(*const c_void);
type CreateStreamFn = unsafe extern "C" fn(*const c_void) -> *const c_void;
type DestroyStreamFn = unsafe extern "C" fn(*const c_void);
type AcceptWaveformFn = unsafe extern "C" fn(*const c_void, i32, *const c_float, i32);
type IsReadyFn = unsafe extern "C" fn(*const c_void, *const c_void) -> i32;
type DecodeFn = unsafe extern "C" fn(*const c_void, *const c_void);
type GetResultFn =
    unsafe extern "C" fn(*const c_void, *const c_void) -> *const SherpaOnnxOnlineRecognizerResult;
type DestroyResultFn = unsafe extern "C" fn(*const SherpaOnnxOnlineRecognizerResult);
type IsEndpointFn = unsafe extern "C" fn(*const c_void, *const c_void) -> i32;
type ResetFn = unsafe extern "C" fn(*const c_void, *const c_void);
type InputFinishedFn = unsafe extern "C" fn(*const c_void);

// Offline function pointers
type CreateOfflineRecognizerFn =
    unsafe extern "C" fn(*const SherpaOnnxOfflineRecognizerConfig) -> *const c_void;
type DestroyOfflineRecognizerFn = unsafe extern "C" fn(*const c_void);
type CreateOfflineStreamFn = unsafe extern "C" fn(*const c_void) -> *const c_void;
type DestroyOfflineStreamFn = unsafe extern "C" fn(*const c_void);
type AcceptWaveformOfflineFn = unsafe extern "C" fn(*const c_void, i32, *const c_float, i32);
type DecodeOfflineStreamFn = unsafe extern "C" fn(*const c_void, *const c_void);
type GetOfflineResultJsonFn = unsafe extern "C" fn(*const c_void) -> *const c_char;
type DestroyOfflineResultJsonFn = unsafe extern "C" fn(*const c_char);

struct SherpaApi {
    create_recognizer: CreateRecognizerFn,
    destroy_recognizer: DestroyRecognizerFn,
    create_stream: CreateStreamFn,
    destroy_stream: DestroyStreamFn,
    accept_waveform: AcceptWaveformFn,
    is_ready: IsReadyFn,
    decode: DecodeFn,
    get_result: GetResultFn,
    destroy_result: DestroyResultFn,
    is_endpoint: IsEndpointFn,
    reset: ResetFn,
    input_finished: InputFinishedFn,

    create_offline_recognizer: CreateOfflineRecognizerFn,
    destroy_offline_recognizer: DestroyOfflineRecognizerFn,
    create_offline_stream: CreateOfflineStreamFn,
    destroy_offline_stream: DestroyOfflineStreamFn,
    accept_waveform_offline: AcceptWaveformOfflineFn,
    decode_offline_stream: DecodeOfflineStreamFn,
    get_offline_result_json: GetOfflineResultJsonFn,
    destroy_offline_result_json: DestroyOfflineResultJsonFn,
}

unsafe impl Send for SherpaApi {}
unsafe impl Sync for SherpaApi {}

const VOICE_MODEL_IDLE_TTL_MS: i64 = 180_000; // 3 分钟无语音使用自动卸载 ONNX 模型释放 250~500MB 内存

struct CachedRecognizer {
    api: Arc<SherpaApi>,
    recognizer: usize,
}

impl Drop for CachedRecognizer {
    fn drop(&mut self) {
        if self.recognizer != 0 {
            unsafe {
                (self.api.destroy_recognizer)(self.recognizer as *const c_void);
            }
        }
    }
}

struct CachedSenseVoice {
    api: Arc<SherpaApi>,
    recognizer: usize,
    lang: String,
}

impl Drop for CachedSenseVoice {
    fn drop(&mut self) {
        if self.recognizer != 0 {
            unsafe {
                (self.api.destroy_offline_recognizer)(self.recognizer as *const c_void);
            }
        }
    }
}

lazy_static::lazy_static! {
    static ref CACHED_API: Mutex<Option<Arc<SherpaApi>>> = Mutex::new(None);
    static ref CACHED_RECOGNIZER: Mutex<Option<Arc<CachedRecognizer>>> = Mutex::new(None);
    static ref CACHED_SENSEVOICE: Mutex<Option<Arc<CachedSenseVoice>>> = Mutex::new(None);
}

static VOICE_LAST_USED_MS: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);
static VOICE_REAPER_RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn voice_now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn touch_voice_model_use() {
    VOICE_LAST_USED_MS.store(voice_now_ms(), std::sync::atomic::Ordering::Relaxed);
    if VOICE_REAPER_RUNNING
        .compare_exchange(
            false,
            true,
            std::sync::atomic::Ordering::AcqRel,
            std::sync::atomic::Ordering::Acquire,
        )
        .is_err()
    {
        return;
    }
    let _ = std::thread::Builder::new()
        .name("voice-onnx-reaper".to_string())
        .spawn(|| loop {
            let now = voice_now_ms();
            let last = VOICE_LAST_USED_MS.load(std::sync::atomic::Ordering::Relaxed);
            let elapsed = now.saturating_sub(last);
            if elapsed >= VOICE_MODEL_IDLE_TTL_MS {
                let mut rec_g = CACHED_RECOGNIZER.lock().unwrap();
                let mut sv_g = CACHED_SENSEVOICE.lock().unwrap();
                // Double-check after acquiring locks so an active touch won't lose its cache
                if voice_now_ms().saturating_sub(
                    VOICE_LAST_USED_MS.load(std::sync::atomic::Ordering::Relaxed),
                ) >= VOICE_MODEL_IDLE_TTL_MS
                {
                    let _drop_rec = rec_g.take();
                    let _drop_sv = sv_g.take();
                    VOICE_REAPER_RUNNING.store(false, std::sync::atomic::Ordering::Release);
                    drop(sv_g);
                    drop(rec_g);
                    drop(_drop_rec);
                    drop(_drop_sv);
                    return;
                }
            }
            let rem = (VOICE_MODEL_IDLE_TTL_MS - elapsed).clamp(500, VOICE_MODEL_IDLE_TTL_MS);
            std::thread::sleep(Duration::from_millis(rem as u64));
        });
}

#[cfg(target_os = "macos")]
unsafe fn load_symbol<T>(handle: *mut c_void, name: &str) -> Result<T, String> {
    let cname = CString::new(name).map_err(|_| {
        crate::tr_fmt!(
            "非法符号名: {}",
            "非法符號名稱: {}",
            "Invalid symbol name: {}",
            name
        )
    })?;
    let sym = dlsym(handle, cname.as_ptr());
    if sym.is_null() {
        let err = dlerror();
        let msg = if err.is_null() {
            "symbol not found".to_string()
        } else {
            CStr::from_ptr(err).to_string_lossy().into_owned()
        };
        return Err(crate::tr_fmt!(
            "加载 Sherpa-ONNX 符号 {} 失败: {}",
            "載入 Sherpa-ONNX 符號 {} 失敗: {}",
            "Failed to load Sherpa-ONNX symbol {}: {}",
            name,
            msg
        ));
    }
    Ok(std::mem::transmute_copy(&sym))
}

#[cfg(target_os = "macos")]
fn get_or_load_api() -> Result<Arc<SherpaApi>, String> {
    let mut guard = CACHED_API.lock().unwrap();
    if let Some(ref api) = *guard {
        return Ok(api.clone());
    }

    let ldir = lib_dir()?;
    let ort_dylib = find_dylib(&ldir, "libonnxruntime").ok_or_else(|| {
        crate::tr!(
            "未找到 libonnxruntime.dylib，请先在「设置 → 语音便签」下载模型",
            "找不到 libonnxruntime.dylib，請先在「設定 → 語音便籤」下載模型",
            "libonnxruntime.dylib not found; please download the voice model in \"Settings → Voice Notes\""
        )
        .to_string()
    })?;
    let c_api_dylib = find_dylib(&ldir, "libsherpa-onnx-c-api").ok_or_else(|| {
        crate::tr!(
            "未找到 libsherpa-onnx-c-api.dylib，请先在「设置 → 语音便签」下载模型",
            "找不到 libsherpa-onnx-c-api.dylib，請先在「設定 → 語音便籤」下載模型",
            "libsherpa-onnx-c-api.dylib not found; please download the voice model in \"Settings → Voice Notes\""
        )
        .to_string()
    })?;

    verify_dylib_digest_if_pinned(&ldir, &ort_dylib)?;
    verify_dylib_digest_if_pinned(&ldir, &c_api_dylib)?;

    unsafe {
        let c_ort = CString::new(ort_dylib.to_string_lossy().as_bytes()).map_err(|_| {
            crate::tr!(
                "无效的 onnxruntime 路径",
                "無效的 onnxruntime 路徑",
                "Invalid onnxruntime path"
            )
            .to_string()
        })?;
        let ort_handle = dlopen(c_ort.as_ptr(), RTLD_NOW | RTLD_GLOBAL);
        if ort_handle.is_null() {
            let err = dlerror();
            let msg = if err.is_null() {
                "unknown".to_string()
            } else {
                CStr::from_ptr(err).to_string_lossy().into_owned()
            };
            return Err(crate::tr_fmt!(
                "加载 libonnxruntime 失败: {}",
                "載入 libonnxruntime 失敗: {}",
                "Failed to load libonnxruntime: {}",
                msg
            ));
        }

        let c_api = CString::new(c_api_dylib.to_string_lossy().as_bytes()).map_err(|_| {
            crate::tr!(
                "无效的 sherpa-onnx 路径",
                "無效的 sherpa-onnx 路徑",
                "Invalid sherpa-onnx path"
            )
            .to_string()
        })?;
        let handle = dlopen(c_api.as_ptr(), RTLD_NOW | RTLD_LOCAL);
        if handle.is_null() {
            let err = dlerror();
            let msg = if err.is_null() {
                "unknown".to_string()
            } else {
                CStr::from_ptr(err).to_string_lossy().into_owned()
            };
            return Err(crate::tr_fmt!(
                "加载 libsherpa-onnx-c-api 失败: {}",
                "載入 libsherpa-onnx-c-api 失敗: {}",
                "Failed to load libsherpa-onnx-c-api: {}",
                msg
            ));
        }

        let api = Arc::new(SherpaApi {
            create_recognizer: load_symbol(handle, "SherpaOnnxCreateOnlineRecognizer")?,
            destroy_recognizer: load_symbol(handle, "SherpaOnnxDestroyOnlineRecognizer")?,
            create_stream: load_symbol(handle, "SherpaOnnxCreateOnlineStream")?,
            destroy_stream: load_symbol(handle, "SherpaOnnxDestroyOnlineStream")?,
            accept_waveform: load_symbol(handle, "SherpaOnnxOnlineStreamAcceptWaveform")?,
            is_ready: load_symbol(handle, "SherpaOnnxIsOnlineStreamReady")?,
            decode: load_symbol(handle, "SherpaOnnxDecodeOnlineStream")?,
            get_result: load_symbol(handle, "SherpaOnnxGetOnlineStreamResult")?,
            destroy_result: load_symbol(handle, "SherpaOnnxDestroyOnlineRecognizerResult")?,
            is_endpoint: load_symbol(handle, "SherpaOnnxOnlineStreamIsEndpoint")?,
            reset: load_symbol(handle, "SherpaOnnxOnlineStreamReset")?,
            input_finished: load_symbol(handle, "SherpaOnnxOnlineStreamInputFinished")?,

            create_offline_recognizer: load_symbol(handle, "SherpaOnnxCreateOfflineRecognizer")?,
            destroy_offline_recognizer: load_symbol(handle, "SherpaOnnxDestroyOfflineRecognizer")?,
            create_offline_stream: load_symbol(handle, "SherpaOnnxCreateOfflineStream")?,
            destroy_offline_stream: load_symbol(handle, "SherpaOnnxDestroyOfflineStream")?,
            accept_waveform_offline: load_symbol(handle, "SherpaOnnxAcceptWaveformOffline")?,
            decode_offline_stream: load_symbol(handle, "SherpaOnnxDecodeOfflineStream")?,
            get_offline_result_json: load_symbol(handle, "SherpaOnnxGetOfflineStreamResultAsJson")?,
            destroy_offline_result_json: load_symbol(handle, "SherpaOnnxDestroyOfflineStreamResultJson")?,
        });

        *guard = Some(api.clone());
        Ok(api)
    }
}

#[cfg(target_os = "macos")]
fn get_or_init_recognizer() -> Result<Arc<CachedRecognizer>, String> {
    touch_voice_model_use();
    let mut guard = CACHED_RECOGNIZER.lock().unwrap();
    if let Some(ref cached) = *guard {
        return Ok(cached.clone());
    }

    let api = get_or_load_api()?;
    let mdir = model_dir()?;
    let encoder = find_file_in_dir(&mdir, &["encoder.int8.onnx", "encoder.onnx"]).ok_or_else(|| {
        crate::tr!(
            "未找到 Paraformer encoder.onnx 模型文件",
            "找不到 Paraformer encoder.onnx 模型檔案",
            "Paraformer encoder.onnx model file not found"
        )
        .to_string()
    })?;
    let decoder = find_file_in_dir(&mdir, &["decoder.int8.onnx", "decoder.onnx"]).ok_or_else(|| {
        crate::tr!(
            "未找到 Paraformer decoder.onnx 模型文件",
            "找不到 Paraformer decoder.onnx 模型檔案",
            "Paraformer decoder.onnx model file not found"
        )
        .to_string()
    })?;
    let tokens = find_file_in_dir(&mdir, &["tokens.txt"]).ok_or_else(|| {
        crate::tr!(
            "未找到 Paraformer tokens.txt 词表文件",
            "找不到 Paraformer tokens.txt 詞表檔案",
            "Paraformer tokens.txt vocabulary file not found"
        )
        .to_string()
    })?;

    unsafe {
        let c_enc = CString::new(encoder.to_string_lossy().as_bytes()).unwrap();
        let c_dec = CString::new(decoder.to_string_lossy().as_bytes()).unwrap();
        let c_tok = CString::new(tokens.to_string_lossy().as_bytes()).unwrap();
        let c_prov = CString::new("cpu").unwrap();
        let c_method = CString::new("greedy_search").unwrap();
        let c_empty = CString::new("").unwrap();

        let mut cfg: SherpaOnnxOnlineRecognizerConfig = std::mem::zeroed();
        cfg.feat_config.sample_rate = 16000;
        cfg.feat_config.feature_dim = 80;
        cfg.model_config.paraformer.encoder = c_enc.as_ptr();
        cfg.model_config.paraformer.decoder = c_dec.as_ptr();
        cfg.model_config.tokens = c_tok.as_ptr();
        cfg.model_config.num_threads = 4;
        cfg.model_config.provider = c_prov.as_ptr();
        cfg.model_config.debug = 0;
        cfg.model_config.model_type = c_empty.as_ptr();
        cfg.decoding_method = c_method.as_ptr();
        cfg.max_active_paths = 4;
        cfg.enable_endpoint = 1;
        cfg.rule1_min_trailing_silence = 1.6;
        cfg.rule2_min_trailing_silence = 0.75;
        cfg.rule3_min_utterance_length = 18.0;

        let rec = (api.create_recognizer)(&cfg);
        if rec.is_null() {
            return Err(crate::tr!(
                "初始化 Paraformer 识别器失败，请检查模型文件是否完整",
                "初始化 Paraformer 辨識器失敗，請檢查模型檔案是否完整",
                "Failed to initialize Paraformer recognizer; please verify model files are intact"
            )
            .to_string());
        }
        let rec_addr = rec as usize;
        let arc = Arc::new(CachedRecognizer {
            api,
            recognizer: rec_addr,
        });
        *guard = Some(arc.clone());
        touch_voice_model_use();
        Ok(arc)
    }
}

fn sensevoice_lang_for_locale(locale: &str) -> &'static str {
    if locale.starts_with("en") {
        "en"
    } else {
        // Explicit "zh" still recognizes mixed English words/acronyms (API, PR, React)
        // and prevents SenseVoice from misclassifying quiet room noise as English "i."
        "zh"
    }
}

#[cfg(target_os = "macos")]
fn get_or_init_sensevoice(locale: &str) -> Result<Arc<CachedSenseVoice>, String> {
    touch_voice_model_use();
    let want_lang = sensevoice_lang_for_locale(locale);
    let mut guard = CACHED_SENSEVOICE.lock().unwrap();
    if let Some(ref cached) = *guard {
        if cached.lang == want_lang {
            return Ok(cached.clone());
        }
    }
    let _old = guard.take();

    let api = get_or_load_api()?;
    let sdir = sensevoice_dir()?;
    let model = find_file_in_dir(&sdir, &["model.int8.onnx", "model.onnx"]).ok_or_else(|| {
        crate::tr!(
            "未找到 SenseVoice 模型文件",
            "找不到 SenseVoice 模型檔案",
            "SenseVoice model file not found"
        )
        .to_string()
    })?;
    let tokens = find_file_in_dir(&sdir, &["tokens.txt"]).ok_or_else(|| {
        crate::tr!(
            "未找到 SenseVoice tokens.txt",
            "找不到 SenseVoice tokens.txt",
            "SenseVoice tokens.txt not found"
        )
        .to_string()
    })?;

    unsafe {
        let c_model = CString::new(model.to_string_lossy().as_bytes()).unwrap();
        let c_lang = CString::new(want_lang).unwrap();
        let c_tok = CString::new(tokens.to_string_lossy().as_bytes()).unwrap();
        let c_prov = CString::new("cpu").unwrap();
        let c_method = CString::new("greedy_search").unwrap();
        let c_empty = CString::new("").unwrap();

        let mut cfg: SherpaOnnxOfflineRecognizerConfig = std::mem::zeroed();
        cfg.feat_config.sample_rate = 16000;
        cfg.feat_config.feature_dim = 80;
        cfg.model_config.sense_voice.model = c_model.as_ptr();
        cfg.model_config.sense_voice.language = c_lang.as_ptr();
        cfg.model_config.sense_voice.use_itn = 1;
        cfg.model_config.tokens = c_tok.as_ptr();
        cfg.model_config.num_threads = 4;
        cfg.model_config.provider = c_prov.as_ptr();
        cfg.model_config.debug = 0;
        cfg.model_config.model_type = c_empty.as_ptr();
        cfg.decoding_method = c_method.as_ptr();
        cfg.max_active_paths = 4;

        let rec = (api.create_offline_recognizer)(&cfg);
        if rec.is_null() {
            return Err(crate::tr!(
                "初始化 SenseVoice 引擎失败",
                "初始化 SenseVoice 引擎失敗",
                "Failed to initialize SenseVoice engine"
            )
            .to_string());
        }
        let rec_addr = rec as usize;
        let arc = Arc::new(CachedSenseVoice {
            api,
            recognizer: rec_addr,
            lang: want_lang.to_string(),
        });
        *guard = Some(arc.clone());
        touch_voice_model_use();
        Ok(arc)
    }
}

pub fn prewarm_paraformer() {
    #[cfg(target_os = "macos")]
    if check_status().ready {
        std::thread::spawn(|| {
            let _ = get_or_init_recognizer();
        });
    }
}

pub fn prewarm_sensevoice(locale: &str) {
    #[cfg(target_os = "macos")]
    if check_sensevoice_status().ready {
        let loc = locale.to_string();
        std::thread::spawn(move || {
            let _ = get_or_init_sensevoice(&loc);
        });
    }
}

pub fn invalidate_paraformer_cache() {
    let mut guard = CACHED_RECOGNIZER.lock().unwrap();
    let _ = guard.take();
}

pub fn invalidate_sensevoice_cache() {
    let mut guard = CACHED_SENSEVOICE.lock().unwrap();
    let _ = guard.take();
}

#[cfg(target_os = "macos")]
fn decode_sensevoice_chunk(api: &SherpaApi, rec: *const c_void, chunk: &[f32]) -> String {
    if chunk.len() < 2400 {
        return String::new();
    }
    let raw_text = unsafe {
        let stream = (api.create_offline_stream)(rec);
        if stream.is_null() {
            return String::new();
        }
        (api.accept_waveform_offline)(stream, 16000, chunk.as_ptr(), chunk.len() as i32);
        (api.decode_offline_stream)(rec, stream);
        let json_ptr = (api.get_offline_result_json)(stream);
        let parsed = if !json_ptr.is_null() {
            let s = CStr::from_ptr(json_ptr).to_string_lossy().into_owned();
            (api.destroy_offline_result_json)(json_ptr);
            serde_json::from_str::<serde_json::Value>(&s)
                .ok()
                .and_then(|v| v.get("text").and_then(|t| t.as_str()).map(|t| t.to_string()))
                .unwrap_or_default()
        } else {
            String::new()
        };
        (api.destroy_offline_stream)(stream);
        parsed
    };
    clean_sensevoice_text(&raw_text)
}

/// Runs SenseVoice-Small (auto punctuation + ITN + zh/en bilingual) on 16kHz Float32 PCM.
/// Automatically splits recordings > 24s at low-energy silence valleys.
#[cfg(target_os = "macos")]
pub fn refine_pcm_with_sensevoice(samples: &[f32], locale: &str) -> Result<String, String> {
    if samples.len() < 2880 {
        return Ok(String::new());
    }
    let cached_sv = get_or_init_sensevoice(locale)?;
    let api = &cached_sv.api;
    let rec = cached_sv.recognizer as *const c_void;

    let chunks = split_long_pcm_at_silence(samples, 16000 * 24, 16000 * 18);
    let mut combined = String::new();

    for chunk in chunks {
        let cleaned = decode_sensevoice_chunk(&api, rec, chunk);
        if !cleaned.is_empty() {
            append_refined_sentence(&mut combined, &cleaned);
        }
    }
    Ok(combined)
}

#[cfg(not(target_os = "macos"))]
pub fn refine_pcm_with_sensevoice(_samples: &[f32], _locale: &str) -> Result<String, String> {
    Err(crate::tr!(
        "当前平台暂不支持 SenseVoice",
        "目前平台暫不支援 SenseVoice",
        "SenseVoice is not supported on this platform"
    )
    .to_string())
}

/// Safety guard: never allow a short/hallucinated refinement (e.g. "i.") to overwrite
/// a substantially longer streaming transcript.
pub fn is_safe_refinement(stream_text: &str, refined_text: &str) -> bool {
    let r = refined_text.trim();
    if r.is_empty() {
        return false;
    }
    let s = stream_text.trim();
    if s.is_empty() {
        return true;
    }
    let r_chars = r.chars().filter(|c| !c.is_whitespace()).count();
    let s_chars = s.chars().filter(|c| !c.is_whitespace()).count();
    if s_chars <= 3 {
        return r_chars >= 1;
    }
    r_chars >= 2 && r_chars * 2 >= s_chars
}

fn strip_draft_trailing_punct(s: &str) -> String {
    s.trim()
        .trim_end_matches(|c| matches!(c, '。' | '.'))
        .to_string()
}

// ==================== 250ms Sliding-Window Live SenseVoice Session ====================

pub struct SenseVoiceStreamSession {
    tx: Option<mpsc::Sender<DecoderMsg>>,
    handle: Option<JoinHandle<String>>,
}

impl SenseVoiceStreamSession {
    #[cfg(target_os = "macos")]
    pub fn start<F>(locale: &str, mut on_text: F) -> Result<Self, String>
    where
        F: FnMut(String, String) + Send + 'static,
    {
        if !check_sensevoice_status().ready {
            return Err(crate::tr!(
                "请先在「设置 → 语音便签」下载 SenseVoice 模型",
                "請先在「設定 → 語音便籤」下載 SenseVoice 模型",
                "Please download the SenseVoice model in \"Settings → Voice Notes\" first"
            )
            .to_string());
        }
        let loc = locale.to_string();
        let (tx, rx) = mpsc::channel::<DecoderMsg>();

        let handle = std::thread::spawn(move || {
            let Ok(cached_sv) = get_or_init_sensevoice(&loc) else {
                return String::new();
            };
            let api = &cached_sv.api;
            let rec = cached_sv.recognizer as *const c_void;

            // Keep 250ms pre-roll so opening syllables are never clipped when speech starts
            const PREROLL_CAP: usize = 4_000;
            // Decode every ~240ms of new audio for snappy real-time output (~260ms first token)
            const DECODE_STEP: usize = 3_840;
            // Commit current sentence after 0.75s of quiet pause
            const PAUSE_COMMIT_SAMPLES: usize = 12_000;
            // Cap active window at 10s so each update stays <100ms even on 5-minute notes
            const MAX_ACTIVE_SAMPLES: usize = 160_000;

            let mut confirmed = String::new();
            let mut last_draft = String::new();
            let mut preroll: Vec<f32> = Vec::with_capacity(PREROLL_CAP * 2);
            let mut active_pcm: Vec<f32> = Vec::with_capacity(MAX_ACTIVE_SAMPLES);
            let mut has_speech = false;
            let mut speech_samples: usize = 0;
            let mut silence_samples: usize = 0;
            let mut samples_since_decode: usize = 0;
            let mut noise_floor: f32 = 0.012;
            let mut floor_initialized = false;

            while let Ok(msg) = rx.recv() {
                let mut finish_now = false;
                let mut batch: Vec<f32> = Vec::new();
                match msg {
                    DecoderMsg::Pcm(mut samples) => batch.append(&mut samples),
                    DecoderMsg::Finish => finish_now = true,
                }
                if !finish_now {
                    while let Ok(next_msg) = rx.try_recv() {
                        match next_msg {
                            DecoderMsg::Pcm(mut more) => batch.append(&mut more),
                            DecoderMsg::Finish => {
                                finish_now = true;
                                break;
                            }
                        }
                    }
                }

                if !batch.is_empty() {
                    // Process in ~100ms frames for adaptive noise-floor VAD
                    for frame in batch.chunks(1600) {
                        let energy: f32 = frame.iter().map(|v| v * v).sum();
                        let rms = (energy / (frame.len().max(1) as f32)).sqrt();
                        if !floor_initialized {
                            noise_floor = rms.clamp(0.005, 0.04);
                            floor_initialized = true;
                        }
                        let speech_thresh = (noise_floor * 2.1).max(0.018);

                        if rms > speech_thresh {
                            if !has_speech {
                                has_speech = true;
                                active_pcm.clear();
                                active_pcm.extend_from_slice(&preroll);
                            }
                            active_pcm.extend_from_slice(frame);
                            speech_samples += frame.len();
                            silence_samples = 0;
                            samples_since_decode += frame.len();
                        } else {
                            // Slowly track ambient noise floor on quiet frames
                            noise_floor = (noise_floor * 0.92 + rms * 0.08).clamp(0.004, 0.045);
                            if has_speech {
                                active_pcm.extend_from_slice(frame);
                                silence_samples += frame.len();
                                samples_since_decode += frame.len();
                            } else {
                                preroll.extend_from_slice(frame);
                                if preroll.len() > PREROLL_CAP {
                                    let drop_n = preroll.len() - PREROLL_CAP;
                                    preroll.drain(0..drop_n);
                                }
                            }
                        }
                    }

                    // 1. Check natural pause commit
                    if has_speech && speech_samples >= 4_800 && silence_samples >= PAUSE_COMMIT_SAMPLES {
                        let final_seg = decode_sensevoice_chunk(&api, rec, &active_pcm);
                        if !final_seg.is_empty() {
                            append_refined_sentence(&mut confirmed, &final_seg);
                        }
                        active_pcm.clear();
                        preroll.clear();
                        has_speech = false;
                        speech_samples = 0;
                        silence_samples = 0;
                        samples_since_decode = 0;
                        last_draft.clear();
                        on_text(confirmed.clone(), String::new());
                    } else if has_speech && active_pcm.len() >= MAX_ACTIVE_SAMPLES {
                        // 2. Long continuous speech without long pause: split cleanly at lowest-energy valley (6s..10s)
                        let cut = find_quiet_cut(&active_pcm, 16_000 * 6, active_pcm.len());
                        let final_seg = decode_sensevoice_chunk(&api, rec, &active_pcm[..cut]);
                        if !final_seg.is_empty() {
                            append_refined_sentence(&mut confirmed, &final_seg);
                        }
                        let rest = active_pcm[cut..].to_vec();
                        active_pcm = rest;
                        samples_since_decode = 0;
                        let next_draft = strip_draft_trailing_punct(&decode_sensevoice_chunk(
                            &api,
                            rec,
                            &active_pcm,
                        ));
                        last_draft = next_draft.clone();
                        on_text(confirmed.clone(), next_draft);
                    } else if has_speech && samples_since_decode >= DECODE_STEP && active_pcm.len() >= 3_200 {
                        // 3. Fast 240ms live draft update
                        samples_since_decode = 0;
                        let draft = strip_draft_trailing_punct(&decode_sensevoice_chunk(
                            &api,
                            rec,
                            &active_pcm,
                        ));
                        if draft != last_draft {
                            last_draft = draft.clone();
                            on_text(confirmed.clone(), draft);
                        }
                    }
                }

                if finish_now {
                    if has_speech && active_pcm.len() >= 2_400 {
                        let final_seg = decode_sensevoice_chunk(&api, rec, &active_pcm);
                        if !final_seg.is_empty() {
                            append_refined_sentence(&mut confirmed, &final_seg);
                        }
                    }
                    on_text(confirmed.clone(), String::new());
                    break;
                }
            }

            confirmed
        });

        Ok(Self {
            tx: Some(tx),
            handle: Some(handle),
        })
    }

    #[cfg(not(target_os = "macos"))]
    pub fn start<F>(_locale: &str, _on_text: F) -> Result<Self, String>
    where
        F: FnMut(String, String) + Send + 'static,
    {
        Err(crate::tr!(
            "当前平台暂不支持 SenseVoice",
            "目前平台暫不支援 SenseVoice",
            "SenseVoice is not supported on this platform"
        )
        .to_string())
    }

    pub fn push_pcm(&self, samples: &[f32]) {
        if let Some(ref tx) = self.tx {
            let _ = tx.send(DecoderMsg::Pcm(samples.to_vec()));
        }
    }

    pub fn finish(mut self) -> String {
        if let Some(tx) = self.tx.take() {
            let _ = tx.send(DecoderMsg::Finish);
        }
        if let Some(h) = self.handle.take() {
            return h.join().unwrap_or_default();
        }
        String::new()
    }
}

fn find_quiet_cut(samples: &[f32], lo: usize, hi: usize) -> usize {
    let win = 1600; // 100ms
    if hi <= lo + win {
        return hi;
    }
    let mut best_pos = hi;
    let mut best_energy = f32::MAX;
    let mut pos = lo;
    while pos + win <= hi {
        let energy: f32 = samples[pos..pos + win].iter().map(|v| v * v).sum();
        if energy < best_energy {
            best_energy = energy;
            best_pos = pos + win / 2;
        }
        pos += win / 2;
    }
    best_pos
}

fn split_long_pcm_at_silence(samples: &[f32], max_len: usize, search_start: usize) -> Vec<&[f32]> {
    if samples.len() <= max_len {
        return vec![samples];
    }
    let mut out = Vec::new();
    let mut offset = 0;
    let win = 1600; // 100ms RMS window
    while offset < samples.len() {
        let remain = samples.len() - offset;
        if remain <= max_len {
            out.push(&samples[offset..]);
            break;
        }
        let lo = offset + search_start.min(max_len - win);
        let hi = (offset + max_len).min(samples.len());
        let mut best_pos = hi;
        let mut best_energy = f32::MAX;
        let mut pos = lo;
        while pos + win <= hi {
            let energy: f32 = samples[pos..pos + win].iter().map(|v| v * v).sum();
            if energy < best_energy {
                best_energy = energy;
                best_pos = pos + win / 2;
            }
            pos += win / 2;
        }
        out.push(&samples[offset..best_pos]);
        offset = best_pos;
    }
    out
}

fn clean_sensevoice_text(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    // SenseVoice ITN already adds punctuation & casing; just collapse extraneous whitespace
    format_bilingual_text(trimmed)
}

pub fn append_refined_sentence(target: &mut String, segment: &str) {
    let seg = segment.trim();
    if seg.is_empty() {
        return;
    }
    if !target.is_empty() {
        let prev = target.chars().last().unwrap_or(' ');
        let next = seg.chars().next().unwrap_or(' ');
        if prev.is_ascii_alphanumeric() && next.is_ascii_alphanumeric() {
            target.push(' ');
        }
    }
    target.push_str(seg);
}

// ==================== Streaming Paraformer Session ====================

enum DecoderMsg {
    Pcm(Vec<f32>),
    Finish,
}

pub struct SherpaStreamSession {
    tx: Option<mpsc::Sender<DecoderMsg>>,
    handle: Option<JoinHandle<String>>,
}

impl SherpaStreamSession {
    #[cfg(target_os = "macos")]
    pub fn start<F>(mut on_text: F) -> Result<Self, String>
    where
        F: FnMut(String, String) + Send + 'static,
    {
        // Fast check without blocking caller on cold ONNX weight load
        if !check_status().ready {
            return Err(crate::tr!(
                "请先在「设置 → 语音便签」下载 Paraformer 模型",
                "請先在「設定 → 語音便籤」下載 Paraformer 模型",
                "Please download the Paraformer model in \"Settings → Voice Notes\" first"
            )
            .to_string());
        }

        let (tx, rx) = mpsc::channel::<DecoderMsg>();

        let handle = std::thread::spawn(move || {
            let Ok(cached_rec) = get_or_init_recognizer() else {
                return String::new();
            };
            let api = &cached_rec.api;
            let rec = cached_rec.recognizer as *const c_void;
            let stream = unsafe { (api.create_stream)(rec) };
            if stream.is_null() {
                return String::new();
            }

            let mut confirmed = String::new();
            let mut last_partial = String::new();

            while let Ok(msg) = rx.recv() {
                let mut finish_now = false;
                let mut batch: Vec<f32> = Vec::new();
                match msg {
                    DecoderMsg::Pcm(mut samples) => batch.append(&mut samples),
                    DecoderMsg::Finish => finish_now = true,
                }
                // Drain any buffered PCM chunks together so decoding never falls behind realtime
                if !finish_now {
                    while let Ok(next_msg) = rx.try_recv() {
                        match next_msg {
                            DecoderMsg::Pcm(mut more) => batch.append(&mut more),
                            DecoderMsg::Finish => {
                                finish_now = true;
                                break;
                            }
                        }
                    }
                }

                if !batch.is_empty() {
                    unsafe {
                        (api.accept_waveform)(stream, 16000, batch.as_ptr(), batch.len() as i32);
                        while (api.is_ready)(rec, stream) != 0 {
                            (api.decode)(rec, stream);
                        }
                        let res = (api.get_result)(rec, stream);
                        let raw = if !res.is_null() && !(*res).text.is_null() {
                            CStr::from_ptr((*res).text).to_string_lossy().into_owned()
                        } else {
                            String::new()
                        };
                        if !res.is_null() {
                            (api.destroy_result)(res);
                        }
                        let cleaned = format_bilingual_text(&raw);

                        if (api.is_endpoint)(rec, stream) != 0 {
                            if !cleaned.is_empty() {
                                append_sentence(&mut confirmed, &cleaned);
                            }
                            last_partial.clear();
                            (api.reset)(rec, stream);
                            on_text(confirmed.clone(), String::new());
                        } else if cleaned != last_partial {
                            last_partial = cleaned.clone();
                            on_text(confirmed.clone(), cleaned);
                        }
                    }
                }

                if finish_now {
                    unsafe {
                        // Feed 0.9s trailing silence so Paraformer's 600ms right-context flushes the final character
                        let tail = vec![0.0f32; 14_400];
                        (api.accept_waveform)(stream, 16000, tail.as_ptr(), tail.len() as i32);
                        (api.input_finished)(stream);
                        while (api.is_ready)(rec, stream) != 0 {
                            (api.decode)(rec, stream);
                        }
                        let res = (api.get_result)(rec, stream);
                        let raw = if !res.is_null() && !(*res).text.is_null() {
                            CStr::from_ptr((*res).text).to_string_lossy().into_owned()
                        } else {
                            String::new()
                        };
                        if !res.is_null() {
                            (api.destroy_result)(res);
                        }
                        let cleaned = format_bilingual_text(&raw);
                        if !cleaned.is_empty() {
                            append_sentence(&mut confirmed, &cleaned);
                        }
                        on_text(confirmed.clone(), String::new());
                    }
                    break;
                }
            }

            unsafe {
                (api.destroy_stream)(stream);
            }
            confirmed
        });

        Ok(Self {
            tx: Some(tx),
            handle: Some(handle),
        })
    }

    #[cfg(not(target_os = "macos"))]
    pub fn start<F>(_on_text: F) -> Result<Self, String>
    where
        F: FnMut(String, String) + Send + 'static,
    {
        Err(crate::tr!(
            "当前平台暂不支持 Sherpa-ONNX",
            "目前平台暫不支援 Sherpa-ONNX",
            "Sherpa-ONNX is not supported on this platform"
        )
        .to_string())
    }

    pub fn push_pcm(&self, samples: &[f32]) {
        if let Some(ref tx) = self.tx {
            let _ = tx.send(DecoderMsg::Pcm(samples.to_vec()));
        }
    }

    pub fn finish(mut self) -> String {
        if let Some(tx) = self.tx.take() {
            let _ = tx.send(DecoderMsg::Finish);
        }
        if let Some(h) = self.handle.take() {
            return h.join().unwrap_or_default();
        }
        String::new()
    }
}

fn is_cjk(ch: char) -> bool {
    matches!(ch as u32, 0x4E00..=0x9FFF | 0x3400..=0x4DBF | 0x3000..=0x303F | 0xFF00..=0xFFEF)
}

/// Cleans bilingual token spacing AND merges spelled-out ASCII acronyms (`a p i` → `API`, `p r` → `PR`)
/// while keeping normal English words (`a test`, `I am`) intact.
pub fn format_bilingual_text(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    // 1. Tokenize by whitespace and merge runs of 2+ isolated ASCII letters into uppercase acronyms
    let tokens: Vec<&str> = trimmed.split_whitespace().collect();
    let mut merged: Vec<String> = Vec::with_capacity(tokens.len());
    let mut idx = 0;
    while idx < tokens.len() {
        let is_single_ascii = |t: &str| {
            let mut cs = t.chars();
            matches!((cs.next(), cs.next()), (Some(c), None) if c.is_ascii_alphabetic())
        };
        if is_single_ascii(tokens[idx]) {
            let start = idx;
            while idx < tokens.len() && is_single_ascii(tokens[idx]) {
                idx += 1;
            }
            let run_len = idx - start;
            if run_len >= 2 {
                let mut acr = String::with_capacity(run_len);
                for t in &tokens[start..idx] {
                    acr.push(t.chars().next().unwrap().to_ascii_uppercase());
                }
                merged.push(acr);
            } else {
                merged.push(tokens[start].to_string());
            }
        } else {
            merged.push(tokens[idx].to_string());
            idx += 1;
        }
    }

    // 2. Rejoin tokens: omit spaces between adjacent CJK chars, preserve single space around ASCII
    let mut out = String::with_capacity(trimmed.len());
    for tok in merged {
        if !out.is_empty() {
            let prev = out.chars().last().unwrap_or(' ');
            let next = tok.chars().next().unwrap_or(' ');
            if !(is_cjk(prev) && is_cjk(next)) {
                out.push(' ');
            }
        }
        out.push_str(&tok);
    }
    out.trim().to_string()
}

fn append_sentence(target: &mut String, segment: &str) {
    let seg = segment.trim();
    if seg.is_empty() {
        return;
    }
    if !target.is_empty() {
        let last = target.chars().last().unwrap_or(' ');
        if !matches!(last, '。' | '！' | '？' | '.' | '!' | '?' | '，' | ',' | '\n') {
            if is_cjk(last) {
                target.push('，');
            } else {
                target.push(' ');
            }
        }
    }
    target.push_str(seg);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn c_abi_struct_sizes_match_sherpa_v2_0_3() {
        assert_eq!(std::mem::size_of::<SherpaOnnxOnlineRecognizerConfig>(), 272);
        assert_eq!(std::mem::size_of::<SherpaOnnxOnlineModelConfig>(), 136);
        assert_eq!(std::mem::size_of::<SherpaOnnxOfflineRecognizerConfig>(), 624);
        assert_eq!(std::mem::size_of::<SherpaOnnxOfflineModelConfig>(), 504);
    }

    #[test]
    fn refinement_safety_guard_blocks_truncation() {
        assert!(!is_safe_refinement("我刚把今天的需求整理了一下准备发给大家", "i."));
        assert!(is_safe_refinement("我刚把今天的需求整理了一下", "我刚把今天的需求整理了一下。"));
        assert!(is_safe_refinement("", "你好。"));
        assert!(!is_safe_refinement("你好世界", ""));
        assert_eq!(strip_draft_trailing_punct("我刚把。"), "我刚把");
    }

    #[test]
    fn bilingual_spacing_cleans_cjk_and_keeps_english() {
        assert_eq!(
            format_bilingual_text("今 天 下 午 讨 论 React 和 Tauri 的 API 设 计"),
            "今天下午讨论 React 和 Tauri 的 API 设计"
        );
        assert_eq!(
            format_bilingual_text("我刚把 tauri 的 a p i 调通了准备提一个 p r"),
            "我刚把 tauri 的 API 调通了准备提一个 PR"
        );
        assert_eq!(
            format_bilingual_text("this is a test"),
            "this is a test"
        );
        assert_eq!(format_bilingual_text("   你 好  世 界  "), "你好世界");
    }
}
