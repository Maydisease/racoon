use std::fs::{self, File};
use std::io::Write;
#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use futures::StreamExt;
use ring::signature::{UnparsedPublicKey, ED25519};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use crate::services::app_db;

pub const RELEASE_REPO: &str = "Maydisease/racoon";
const OFFICIAL_RELEASE_REPOS: &[&str] = &["Maydisease/racoon", "Maydisease/racoon-releases"];
pub const DEFAULT_MANIFEST_URL: &str =
    "https://github.com/Maydisease/racoon/releases/latest/download/latest.json";
pub const DEFAULT_RELEASES_PAGE: &str =
    "https://github.com/Maydisease/racoon/releases";
/// 32-byte raw Ed25519 public key used to verify release archive SHA-256 digests signed by GitHub Actions.
pub const UPDATE_SIGNING_PUBKEY_HEX: &str =
    "e5d2ba33bb3a2e9f9760d6e071a96f7e9be25856216bbed44bb7429438c4b77a";
pub const EVENT_APP_UPDATE_PROGRESS: &str = "APP_UPDATE_PROGRESS";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdaterConfig {
    #[serde(default = "default_true")]
    pub auto_check: bool,
    #[serde(default)]
    pub mirror_prefix: String,
    #[serde(default)]
    pub skipped_version: String,
}

fn default_true() -> bool {
    true
}

impl Default for UpdaterConfig {
    fn default() -> Self {
        Self {
            auto_check: true,
            mirror_prefix: String::new(),
            skipped_version: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdaterConfigView {
    pub current_version: String,
    pub build_number: String,
    pub git_commit: String,
    pub build_date: String,
    pub build_profile: String,
    pub os_version: String,
    pub bundle_identifier: String,
    pub data_dir: String,
    pub platform: String,
    pub arch_label: String,
    pub release_repo: String,
    pub releases_page_url: String,
    pub can_self_install: bool,
    pub running_app_path: Option<String>,
    pub auto_check: bool,
    pub mirror_prefix: String,
    pub skipped_version: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReleasePlatformEntry {
    pub url: String,
    #[serde(default)]
    pub dmg_url: Option<String>,
    pub sha256: String,
    #[serde(default)]
    pub size: u64,
    pub ed25519_sig: String,
    #[serde(default)]
    pub manifest_sig: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReleaseManifest {
    pub version: String,
    #[serde(default)]
    pub pub_date: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub release_url: String,
    #[serde(default)]
    pub platforms: std::collections::HashMap<String, ReleasePlatformEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub is_skipped: bool,
    pub pub_date: String,
    pub notes: String,
    pub release_url: String,
    pub download_url: String,
    pub dmg_url: Option<String>,
    pub sha256: String,
    pub size: u64,
    pub platform: String,
    pub can_self_install: bool,
    pub running_app_path: Option<String>,
    pub status_hint: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateProgressEvent {
    pub phase: String, // "checking" | "downloading" | "verifying" | "extracting" | "installing" | "restarting" | "error"
    pub pct: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub message: String,
}

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn current_platform_key() -> &'static str {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        "darwin-aarch64"
    }
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        "darwin-x86_64"
    }
    #[cfg(not(target_os = "macos"))]
    {
        "unsupported"
    }
}

pub fn arch_display_label() -> &'static str {
    match current_platform_key() {
        "darwin-aarch64" => "macOS · Apple Silicon (arm64)",
        "darwin-x86_64" => "macOS · Intel (x64)",
        _ => "Unsupported",
    }
}

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed.split(['-', '+']).next().unwrap_or(trimmed);
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

pub fn validate_mirror_prefix(raw: &str) -> Result<String, String> {
    let p = raw.trim();
    if p.is_empty() {
        return Ok(String::new());
    }
    let parsed = reqwest::Url::parse(p).map_err(|_| {
        crate::tr!(
            "镜像加速前缀格式无效，必须为合法的 https:// 地址",
            "鏡像加速前綴格式無效，必須為合法的 https:// 位址",
            "Invalid mirror prefix format; must be a valid https:// URL"
        )
        .to_string()
    })?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(crate::tr!(
            "镜像加速前缀必须使用 https:// 加密地址",
            "鏡像加速前綴必須使用 https:// 加密位址",
            "Mirror prefix must use an https:// encrypted URL"
        )
        .to_string());
    }
    Ok(p.to_string())
}

fn is_official_release_url(raw: &str) -> bool {
    let Ok(u) = reqwest::Url::parse(raw.trim()) else {
        return false;
    };
    if u.scheme() != "https" {
        return false;
    }
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let path_lower = u.path().to_ascii_lowercase();
    host == "github.com"
        && OFFICIAL_RELEASE_REPOS.iter().any(|repo| {
            let expected_prefix = format!("/{}/releases/", repo.to_ascii_lowercase());
            path_lower.starts_with(&expected_prefix)
        })
}

fn canonical_manifest_payload(
    version: &str,
    platform: &str,
    entry: &ReleasePlatformEntry,
    release_url: &str,
) -> String {
    format!(
        "racoon-manifest:v1\n{}\n{}\n{}\n{}\n{}\n{}\n{}",
        version.trim(),
        platform.trim(),
        entry.sha256.trim().to_ascii_lowercase(),
        entry.size,
        entry.url.trim(),
        entry.dmg_url.as_deref().unwrap_or("").trim(),
        release_url.trim(),
    )
}

fn verify_manifest_entry(
    manifest: &ReleaseManifest,
    platform: &str,
    entry: &ReleasePlatformEntry,
) -> Result<(), String> {
    if !is_official_release_url(&entry.url) {
        return Err(crate::tr!(
            "更新清单中的下载地址不在官方发布仓库内，已拒绝",
            "更新清單中的下載位址不在官方發布儲存庫內，已拒絕",
            "Download URL in update manifest is not from the official release repository; rejected"
        )
        .to_string());
    }
    if let Some(dmg) = entry.dmg_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !is_official_release_url(dmg) {
            return Err(crate::tr!(
                "更新清单中的 DMG 地址不在官方发布仓库内，已拒绝",
                "更新清單中的 DMG 位址不在官方發布儲存庫內，已拒絕",
                "DMG URL in update manifest is not from the official release repository; rejected"
            )
            .to_string());
        }
    }
    let rel_url = manifest.release_url.trim();
    if !rel_url.is_empty() && !is_official_release_url(rel_url) {
        return Err(crate::tr!(
            "更新清单中的发布页地址不在官方发布仓库内，已拒绝",
            "更新清單中的發布頁位址不在官方發布儲存庫內，已拒絕",
            "Release page URL in update manifest is not from the official release repository; rejected"
        )
        .to_string());
    }
    let msig = entry
        .manifest_sig
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            crate::tr!(
                "更新清单缺少 Ed25519 签名（manifest_sig），已拒绝更新",
                "更新清單缺少 Ed25519 簽章（manifest_sig），已拒絕更新",
                "Update manifest is missing Ed25519 signature (manifest_sig); update rejected"
            )
            .to_string()
        })?;
    let payload = canonical_manifest_payload(&manifest.version, platform, entry, rel_url);
    verify_ed25519_sig(payload.as_bytes(), msig).map_err(|_| {
        crate::tr!(
            "更新清单 Ed25519 签名校验未通过，疑似被篡改或重放",
            "更新清單 Ed25519 簽章驗證未通過，疑似遭竄改或重放",
            "Update manifest Ed25519 signature verification failed; possible tampering or replay"
        )
        .to_string()
    })?;
    Ok(())
}

pub fn apply_mirror_url(raw_url: &str, mirror_prefix: &str) -> String {
    let p = mirror_prefix.trim();
    if p.is_empty() || !p.starts_with("https://") {
        return raw_url.to_string();
    }
    let normalized = if p.ends_with('/') {
        p.to_string()
    } else {
        format!("{p}/")
    };
    format!("{normalized}{raw_url}")
}

/// Walks up from `current_exe()` to locate the enclosing `.app` bundle (e.g. `/Applications/racoon.app`).
/// Returns `None` when running an unbundled debug binary under `target/debug/`.
pub fn detect_running_app_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    for ancestor in exe.ancestors() {
        if ancestor
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("app"))
            .unwrap_or(false)
        {
            if ancestor.join("Contents/Info.plist").is_file() {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    None
}

fn updater_config_path() -> Result<PathBuf, String> {
    let dir = app_db::app_dir()?;
    fs::create_dir_all(&dir).map_err(|e| {
        crate::tr_fmt!(
            "创建配置目录失败: {}",
            "建立設定目錄失敗: {}",
            "Failed to create config directory: {}",
            e
        )
    })?;
    Ok(dir.join("updater_config.json"))
}

pub fn load_config() -> UpdaterConfig {
    let Ok(path) = updater_config_path() else {
        return UpdaterConfig::default();
    };
    match fs::read_to_string(&path) {
        Ok(s) => serde_json::from_str::<UpdaterConfig>(&s).unwrap_or_default(),
        Err(_) => UpdaterConfig::default(),
    }
}

pub fn save_config(cfg: &UpdaterConfig) -> Result<(), String> {
    let mut clean = cfg.clone();
    clean.mirror_prefix = validate_mirror_prefix(&cfg.mirror_prefix)?;
    let path = updater_config_path()?;
    let val = serde_json::to_string_pretty(&clean).map_err(|e| {
        crate::tr_fmt!(
            "序列化更新配置失败: {}",
            "序列化更新設定失敗: {}",
            "Failed to serialize updater settings: {}",
            e
        )
    })?;
    fs::write(&path, val).map_err(|e| {
        crate::tr_fmt!(
            "保存更新配置失败: {}",
            "儲存更新設定失敗: {}",
            "Failed to save updater settings: {}",
            e
        )
    })?;
    Ok(())
}

fn detect_bundle_build_number(app_bundle: Option<&Path>) -> String {
    static CACHED: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    CACHED
        .get_or_init(|| {
            if let Some(bundle) = app_bundle {
                let plist = bundle.join("Contents/Info.plist");
                if let Ok(out) = Command::new("/usr/libexec/PlistBuddy")
                    .args(["-c", "Print :CFBundleVersion"])
                    .arg(&plist)
                    .output()
                {
                    if out.status.success() {
                        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
                        if !s.is_empty() {
                            return s;
                        }
                    }
                }
            }
            "dev".to_string()
        })
        .clone()
}

fn detect_macos_version() -> String {
    static CACHED: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    CACHED
        .get_or_init(|| {
            if let Ok(out) = Command::new("/usr/bin/sw_vers")
                .arg("-productVersion")
                .output()
            {
                if out.status.success() {
                    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if !s.is_empty() {
                        return format!("macOS {s}");
                    }
                }
            }
            "macOS".to_string()
        })
        .clone()
}

fn pretty_data_dir() -> String {
    let raw = app_db::app_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    if let Ok(home) = std::env::var("HOME") {
        if !home.is_empty() && raw.starts_with(&home) {
            return format!("~{}", &raw[home.len()..]);
        }
    }
    raw
}

pub fn get_config_view() -> UpdaterConfigView {
    let cfg = load_config();
    let app_bundle = detect_running_app_bundle();
    let build_number = detect_bundle_build_number(app_bundle.as_deref());
    let build_profile = if cfg!(debug_assertions) {
        "Debug"
    } else {
        "Release"
    };
    UpdaterConfigView {
        current_version: current_version().to_string(),
        build_number,
        git_commit: option_env!("RACOON_GIT_SHA").unwrap_or("local").to_string(),
        build_date: option_env!("RACOON_BUILD_DATE").unwrap_or("").to_string(),
        build_profile: build_profile.to_string(),
        os_version: detect_macos_version(),
        bundle_identifier: "com.medivh-racoon.dev".to_string(),
        data_dir: pretty_data_dir(),
        platform: current_platform_key().to_string(),
        arch_label: arch_display_label().to_string(),
        release_repo: RELEASE_REPO.to_string(),
        releases_page_url: DEFAULT_RELEASES_PAGE.to_string(),
        can_self_install: app_bundle.is_some(),
        running_app_path: app_bundle.map(|p| p.to_string_lossy().into_owned()),
        auto_check: cfg.auto_check,
        mirror_prefix: cfg.mirror_prefix,
        skipped_version: cfg.skipped_version,
    }
}

pub fn verify_ed25519_sig(sha256_bytes: &[u8], sig_b64: &str) -> Result<(), String> {
    let pub_bytes = hex::decode(UPDATE_SIGNING_PUBKEY_HEX).map_err(|_| {
        crate::tr!(
            "内置更新公钥格式异常",
            "內建更新公鑰格式異常",
            "Built-in update public key format is invalid"
        )
        .to_string()
    })?;
    let sig_bytes = base64::engine::general_purpose::STANDARD
        .decode(sig_b64.trim())
        .map_err(|_| {
            crate::tr!(
                "更新包签名编码无效",
                "更新檔簽章編碼無效",
                "Invalid update package signature encoding"
            )
            .to_string()
        })?;
    let verifier = UnparsedPublicKey::new(&ED25519, &pub_bytes);
    verifier.verify(sha256_bytes, &sig_bytes).map_err(|_| {
        crate::tr!(
            "更新包 Ed25519 数字签名校验未通过，已中止安装",
            "更新檔 Ed25519 數位簽章驗證未通過，已中止安裝",
            "Update package Ed25519 signature verification failed; installation aborted"
        )
        .to_string()
    })
}

fn build_http_client(timeout_secs: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(format!("Racoon/{} ({})", current_version(), current_platform_key()))
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "初始化网络客户端失败: {}",
                "初始化網路用戶端失敗: {}",
                "Failed to initialize HTTP client: {}",
                e
            )
        })
}

async fn fetch_manifest(cfg: &UpdaterConfig) -> Result<Option<ReleaseManifest>, String> {
    let client = build_http_client(25)?;
    let primary_url = apply_mirror_url(DEFAULT_MANIFEST_URL, &cfg.mirror_prefix);
    let mut resp = client.get(&primary_url).send().await;
    // If custom mirror fails, transparently fall back to direct GitHub URL
    if resp.is_err() && !cfg.mirror_prefix.trim().is_empty() {
        resp = client.get(DEFAULT_MANIFEST_URL).send().await;
    }
    let resp = resp.map_err(|e| {
        crate::tr_fmt!(
            "无法连接更新服务器（可检查网络或配置镜像加速）: {}",
            "無法連線更新伺服器（請檢查網路或設定鏡像加速）: {}",
            "Unable to connect to the update server (check your network or configure a mirror): {}",
            e
        )
    })?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(crate::tr_fmt!(
            "更新清单拉取失败 (HTTP {})",
            "更新清單下載失敗 (HTTP {})",
            "Failed to fetch update manifest (HTTP {})",
            resp.status().as_u16()
        ));
    }
    let manifest = resp.json::<ReleaseManifest>().await.map_err(|e| {
        crate::tr_fmt!(
            "更新清单 JSON 解析失败: {}",
            "更新清單 JSON 解析失敗: {}",
            "Failed to parse update manifest JSON: {}",
            e
        )
    })?;
    Ok(Some(manifest))
}

pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    let cfg = load_config();
    let app_bundle = detect_running_app_bundle();
    let platform = current_platform_key().to_string();
    let cur = current_version().to_string();

    let Some(manifest) = fetch_manifest(&cfg).await? else {
        return Ok(UpdateCheckResult {
            current_version: cur.clone(),
            latest_version: cur,
            has_update: false,
            is_skipped: false,
            pub_date: String::new(),
            notes: String::new(),
            release_url: DEFAULT_RELEASES_PAGE.to_string(),
            download_url: String::new(),
            dmg_url: None,
            sha256: String::new(),
            size: 0,
            platform,
            can_self_install: app_bundle.is_some(),
            running_app_path: app_bundle.map(|p| p.to_string_lossy().into_owned()),
            status_hint: crate::tr!(
                "尚未发布正式线上版本",
                "尚未發布正式線上版本",
                "No official online release published yet"
            )
            .to_string(),
        });
    };

    let entry = manifest.platforms.get(&platform).ok_or_else(|| {
        crate::tr_fmt!(
            "最新版本 v{} 暂未包含当前架构（{}）的安装包",
            "最新版本 v{} 暫未包含目前架構（{}）的安裝包",
            "Latest release v{} does not include a package for this architecture ({})",
            manifest.version,
            platform
        )
    })?;
    verify_manifest_entry(&manifest, &platform, entry)?;

    let newer = is_newer_version(&manifest.version, &cur);
    let skipped = newer && !cfg.skipped_version.is_empty() && cfg.skipped_version == manifest.version;

    Ok(UpdateCheckResult {
        current_version: cur,
        latest_version: manifest.version.clone(),
        has_update: newer,
        is_skipped: skipped,
        pub_date: manifest.pub_date,
        notes: manifest.notes,
        release_url: if manifest.release_url.is_empty() {
            format!("{DEFAULT_RELEASES_PAGE}/tag/v{}", manifest.version.trim_start_matches('v'))
        } else {
            manifest.release_url
        },
        download_url: entry.url.clone(),
        dmg_url: entry.dmg_url.clone(),
        sha256: entry.sha256.clone(),
        size: entry.size,
        platform,
        can_self_install: app_bundle.is_some(),
        running_app_path: app_bundle.map(|p| p.to_string_lossy().into_owned()),
        status_hint: if newer {
            crate::tr_fmt!(
                "发现新版本 v{}",
                "發現新版本 v{}",
                "New version v{} available",
                manifest.version
            )
        } else {
            crate::tr!(
                "当前已是最新版本",
                "目前已是最新版本",
                "You are up to date"
            )
            .to_string()
        },
    })
}

fn emit_progress(app: &AppHandle, ev: UpdateProgressEvent) {
    let _ = app.emit_all(EVENT_APP_UPDATE_PROGRESS, ev);
}

fn find_extracted_app_bundle(dir: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir()
            && path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("app"))
                .unwrap_or(false)
            && path.join("Contents/Info.plist").is_file()
        {
            return Some(path);
        }
    }
    None
}

fn read_plist_string(plist_path: &Path, key: &str) -> Option<String> {
    let out = Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", &format!("Print :{key}")])
        .arg(plist_path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

fn validate_tar_gz_entries(archive: &Path) -> Result<(), String> {
    let out = Command::new("/usr/bin/tar")
        .arg("-tzf")
        .arg(archive)
        .output()
        .map_err(|e| {
            crate::tr_fmt!(
                "检查更新压缩包目录失败: {}",
                "檢查更新壓縮檔目錄失敗: {}",
                "Failed to inspect update archive entries: {}",
                e
            )
        })?;
    if !out.status.success() {
        return Err(crate::tr!(
            "无法读取更新压缩包目录",
            "無法讀取更新壓縮檔目錄",
            "Unable to read update archive listing"
        )
        .to_string());
    }
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        let entry = line.trim();
        if entry.is_empty() {
            continue;
        }
        if entry.starts_with('/') || entry.contains('\0') {
            return Err(crate::tr_fmt!(
                "更新压缩包包含非法绝对路径: {}",
                "更新壓縮檔包含非法絕對路徑: {}",
                "Update archive contains illegal absolute path: {}",
                entry
            ));
        }
        for comp in Path::new(entry).components() {
            if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
                return Err(crate::tr_fmt!(
                    "更新压缩包包含越权路径: {}",
                    "更新壓縮檔包含越權路徑: {}",
                    "Update archive contains disallowed path traversal: {}",
                    entry
                ));
            }
        }
    }
    Ok(())
}

pub async fn download_and_install_update(app: AppHandle) -> Result<(), String> {
    let target_app = detect_running_app_bundle().ok_or_else(|| {
        crate::tr!(
            "当前处于本地开发模式（非 .app 安装包），不支持就地自更新，请点击「浏览器下载 DMG」手动安装",
            "目前處於本機開發模式（非 .app 安裝包），不支援原地自動更新，請點擊「瀏覽器下載 DMG」手動安裝",
            "Running in local development mode (not an .app bundle); in-place self-update is unavailable. Click \"Download DMG in Browser\" to install manually"
        )
        .to_string()
    })?;

    emit_progress(
        &app,
        UpdateProgressEvent {
            phase: "checking".into(),
            pct: 2,
            downloaded_bytes: 0,
            total_bytes: 0,
            speed_bps: 0,
            message: crate::tr!(
                "正在校验最新版本清单…",
                "正在驗證最新版本清單…",
                "Verifying latest release manifest…"
            )
            .into(),
        },
    );

    let cfg = load_config();
    let manifest = fetch_manifest(&cfg).await?.ok_or_else(|| {
        crate::tr!(
            "尚未发布可用版本",
            "尚未發布可用版本",
            "No release available yet"
        )
        .to_string()
    })?;
    let platform = current_platform_key();
    let entry = manifest.platforms.get(platform).ok_or_else(|| {
        crate::tr_fmt!(
            "最新版本不包含 {} 安装包",
            "最新版本不包含 {} 安裝包",
            "Latest release does not include a {} package",
            platform
        )
    })?;
    verify_manifest_entry(&manifest, platform, entry)?;

    if !is_newer_version(&manifest.version, current_version()) {
        return Err(crate::tr!(
            "当前已是最新版本，无需重复升级",
            "目前已是最新版本，無需重複升級",
            "Already on the latest version; no update needed"
        )
        .to_string());
    }

    let now_ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let stage_id = uuid::Uuid::new_v4();
    let stage_dir = std::env::temp_dir().join(format!("racoon-update-{stage_id}"));
    let archive_path = stage_dir.join("update.app.tar.gz");
    let extract_dir = stage_dir.join("extracted");
    #[cfg(unix)]
    fs::DirBuilder::new()
        .mode(0o700)
        .create(&stage_dir)
        .map_err(|e| {
            crate::tr_fmt!(
                "创建临时升级目录失败: {}",
                "建立暫存升級目錄失敗: {}",
                "Failed to create temporary update directory: {}",
                e
            )
        })?;
    #[cfg(not(unix))]
    fs::create_dir_all(&stage_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建临时升级目录失败: {}",
            "建立暫存升級目錄失敗: {}",
            "Failed to create temporary update directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&extract_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建临时升级目录失败: {}",
            "建立暫存升級目錄失敗: {}",
            "Failed to create temporary update directory: {}",
            e
        )
    })?;

    // Stream download with live progress + incremental SHA-256 hashing
    let client = build_http_client(600)?;
    let dl_url = apply_mirror_url(&entry.url, &cfg.mirror_prefix);
    let mut resp = client.get(&dl_url).send().await;
    if resp.is_err() && !cfg.mirror_prefix.trim().is_empty() {
        resp = client.get(&entry.url).send().await;
    }
    let resp = resp.map_err(|e| {
        let _ = fs::remove_dir_all(&stage_dir);
        crate::tr_fmt!(
            "下载更新包失败: {}",
            "下載更新包失敗: {}",
            "Failed to download update package: {}",
            e
        )
    })?;
    if !resp.status().is_success() {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr_fmt!(
            "下载更新包失败 (HTTP {})",
            "下載更新包失敗 (HTTP {})",
            "Failed to download update package (HTTP {})",
            resp.status().as_u16()
        ));
    }

    let total_bytes = resp.content_length().unwrap_or(entry.size);
    let mut file = File::create(&archive_path).map_err(|e| {
        let _ = fs::remove_dir_all(&stage_dir);
        crate::tr_fmt!(
            "创建临时安装包文件失败: {}",
            "建立暫存安裝檔失敗: {}",
            "Failed to create temporary installer file: {}",
            e
        )
    })?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let started = Instant::now();
    let mut last_emit = Instant::now() - Duration::from_secs(1);

    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| {
            let _ = fs::remove_dir_all(&stage_dir);
            crate::tr_fmt!(
                "下载中断: {}",
                "下載中斷: {}",
                "Download interrupted: {}",
                e
            )
        })?;
        file.write_all(&chunk).map_err(|e| {
            let _ = fs::remove_dir_all(&stage_dir);
            crate::tr_fmt!(
                "写入临时文件失败: {}",
                "寫入暫存檔案失敗: {}",
                "Failed to write temporary file: {}",
                e
            )
        })?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        if last_emit.elapsed() >= Duration::from_millis(120) || downloaded == total_bytes {
            last_emit = Instant::now();
            let elapsed = started.elapsed().as_secs_f64().max(0.05);
            let speed_bps = (downloaded as f64 / elapsed) as u64;
            let pct = if total_bytes > 0 {
                ((downloaded as f64 / total_bytes as f64) * 82.0).min(82.0) as u8 + 4
            } else {
                40
            };
            emit_progress(
                &app,
                UpdateProgressEvent {
                    phase: "downloading".into(),
                    pct,
                    downloaded_bytes: downloaded,
                    total_bytes,
                    speed_bps,
                    message: crate::tr_fmt!(
                        "正在下载 v{} 更新包…",
                        "正在下載 v{} 更新包…",
                        "Downloading v{} update package…",
                        manifest.version
                    ),
                },
            );
        }
    }
    file.flush().map_err(|e| {
        crate::tr_fmt!(
            "刷新缓存失败: {}",
            "重新整理快取失敗: {}",
            "Failed to flush file buffer: {}",
            e
        )
    })?;
    drop(file);

    // Cryptographic verification: SHA-256 + Ed25519 signature
    emit_progress(
        &app,
        UpdateProgressEvent {
            phase: "verifying".into(),
            pct: 88,
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0,
            message: crate::tr!(
                "正在校验 SHA-256 与 Ed25519 数字签名…",
                "正在驗證 SHA-256 與 Ed25519 數位簽章…",
                "Verifying SHA-256 checksum and Ed25519 signature…"
            )
            .into(),
        },
    );
    let digest = hasher.finalize();
    let digest_hex = hex::encode(&digest);
    if !digest_hex.eq_ignore_ascii_case(entry.sha256.trim()) {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr!(
            "更新包 SHA-256 完整性校验失败，文件可能已损坏",
            "更新包 SHA-256 完整性驗證失敗，檔案可能已損毀",
            "Update package SHA-256 integrity check failed; the file may be corrupted"
        )
        .to_string());
    }
    if let Err(sig_err) = verify_ed25519_sig(&digest, &entry.ed25519_sig) {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(sig_err);
    }

    // Extract .app.tar.gz using macOS bsdtar to preserve Mach-O perms, symlinks & bundle attributes
    emit_progress(
        &app,
        UpdateProgressEvent {
            phase: "extracting".into(),
            pct: 93,
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0,
            message: crate::tr!(
                "签名验证通过，正在解压新版应用…",
                "簽章驗證通過，正在解壓縮新版應用程式…",
                "Signature verified; extracting new version…"
            )
            .into(),
        },
    );
    if let Err(err) = validate_tar_gz_entries(&archive_path) {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(err);
    }
    let tar_status = Command::new("/usr/bin/tar")
        .arg("-xzf")
        .arg(&archive_path)
        .arg("-C")
        .arg(&extract_dir)
        .status()
        .map_err(|e| {
            let _ = fs::remove_dir_all(&stage_dir);
            crate::tr_fmt!(
                "调用解压命令失败: {}",
                "呼叫解壓縮命令失敗: {}",
                "Failed to invoke extraction command: {}",
                e
            )
        })?;
    if !tar_status.success() {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr!(
            "解压更新包失败",
            "解壓縮更新包失敗",
            "Failed to extract update package"
        )
        .to_string());
    }

    let staged_app = find_extracted_app_bundle(&extract_dir).ok_or_else(|| {
        let _ = fs::remove_dir_all(&stage_dir);
        crate::tr!(
            "更新包中未找到有效的 .app 应用目录",
            "更新包中找不到有效的 .app 應用程式目錄",
            "No valid .app bundle found in update package"
        )
        .to_string()
    })?;

    // Verify extracted bundle identifier and short version match expected manifest (blocks historical downgrade replay)
    let staged_plist = staged_app.join("Contents/Info.plist");
    let bundle_id = read_plist_string(&staged_plist, "CFBundleIdentifier").unwrap_or_default();
    if bundle_id != "com.medivh-racoon.dev" {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr_fmt!(
            "更新包 Bundle Identifier 异常（{}），已中止安装",
            "更新包 Bundle Identifier 異常（{}），已中止安裝",
            "Unexpected Bundle Identifier ({}) in update package; installation aborted",
            bundle_id
        ));
    }
    let staged_ver = read_plist_string(&staged_plist, "CFBundleShortVersionString").unwrap_or_default();
    let expected_ver = manifest.version.trim().trim_start_matches(['v', 'V']);
    if staged_ver.trim().trim_start_matches(['v', 'V']) != expected_ver || !is_newer_version(&staged_ver, current_version()) {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr_fmt!(
            "更新包内部版本（{}）与清单声明（{}）不一致或存在降级风险，已中止安装",
            "更新包內部版本（{}）與清單宣告（{}）不一致或存在降級風險，已中止安裝",
            "Update package version ({}) does not match manifest ({}) or risks downgrade; installation aborted",
            staged_ver,
            expected_ver
        ));
    }

    // Verify target parent directory is writable before exiting
    let target_parent = target_app.parent().ok_or_else(|| {
        crate::tr!(
            "无法定位应用安装目录",
            "無法定位應用程式安裝目錄",
            "Unable to locate application installation directory"
        )
        .to_string()
    })?;
    let probe = target_parent.join(format!(".racoon-update-probe-{now_ts}"));
    if File::create(&probe).is_err() {
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr_fmt!(
            "当前账户无权写入 {}，请改为下载 DMG 手动拖入「应用程序」",
            "目前帳號無權寫入 {}，請改為下載 DMG 手動拖入「應用程式」",
            "Current user lacks write permission to {}; please download the DMG and drag it into Applications manually",
            target_parent.display()
        ));
    }
    let _ = fs::remove_file(&probe);

    emit_progress(
        &app,
        UpdateProgressEvent {
            phase: "installing".into(),
            pct: 97,
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0,
            message: crate::tr!(
                "正在替换应用并准备自动重启…",
                "正在取代應用程式並準備自動重新啟動…",
                "Replacing application and preparing to relaunch…"
            )
            .into(),
        },
    );

    let backup_app = target_parent.join(format!(
        ".{}.racoon-bak-{}",
        target_app
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("racoon.app"),
        now_ts
    ));
    let custom_data_dir = std::env::var("RACOON_DATA_DIR")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_default();
    let log_path = app_db::app_dir()
        .map(|d| {
            let logs = d.join("logs");
            #[cfg(unix)]
            let _ = fs::DirBuilder::new().recursive(true).mode(0o700).create(&logs);
            #[cfg(not(unix))]
            let _ = fs::create_dir_all(&logs);
            logs.join("updater.log")
        })
        .unwrap_or_else(|_| stage_dir.join("updater.log"));
    let pid = std::process::id().to_string();

    // 100% static shell script — all dynamic paths passed strictly as positional args ($1..$7)
    const STATIC_SWAP_SCRIPT: &str = r#"
PID="$1"
TARGET="$2"
STAGED="$3"
BACKUP="$4"
STAGE_ROOT="$5"
LOG="$6"
CUSTOM_DATA_DIR="$7"
umask 077
exec >"$LOG" 2>&1
echo "[racoon-updater] start pid=$PID target=$TARGET"
i=0
while kill -0 "$PID" 2>/dev/null && [ $i -lt 150 ]; do
  sleep 0.1
  i=$((i + 1))
done
echo "[racoon-updater] old process exited after $i ticks"
rm -rf "$BACKUP"
if mv "$TARGET" "$BACKUP"; then
  if mv "$STAGED" "$TARGET" || /usr/bin/ditto "$STAGED" "$TARGET"; then
    /usr/bin/xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true
    /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$TARGET" 2>/dev/null || true
    rm -rf "$BACKUP" "$STAGE_ROOT"
    echo "[racoon-updater] swapped successfully, relaunching..."
    if [ -n "$CUSTOM_DATA_DIR" ]; then
      /usr/bin/open -n --env "RACOON_DATA_DIR=$CUSTOM_DATA_DIR" "$TARGET"
    else
      /usr/bin/open -n "$TARGET"
    fi
    echo "[racoon-updater] relaunch command exited $?"
  else
    echo "[racoon-updater] mv staged failed, rolling back"
    if [ -d "$BACKUP" ]; then
      rm -rf "$TARGET"
      mv "$BACKUP" "$TARGET" 2>/dev/null || true
    fi
    rm -rf "$STAGE_ROOT"
  fi
else
  echo "[racoon-updater] mv target to backup failed"
  rm -rf "$STAGE_ROOT"
fi
"#;

    Command::new("/bin/sh")
        .arg("-c")
        .arg(STATIC_SWAP_SCRIPT)
        .arg("--")
        .arg(&pid)
        .arg(&target_app)
        .arg(&staged_app)
        .arg(&backup_app)
        .arg(&stage_dir)
        .arg(&log_path)
        .arg(&custom_data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| {
            let _ = fs::remove_dir_all(&stage_dir);
            crate::tr_fmt!(
                "启动升级替换进程失败: {}",
                "啟動升級取代程序失敗: {}",
                "Failed to launch update installer process: {}",
                e
            )
        })?;

    emit_progress(
        &app,
        UpdateProgressEvent {
            phase: "restarting".into(),
            pct: 100,
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0,
            message: crate::tr_fmt!(
                "升级至 v{} 就绪，应用即将自动重启…",
                "升級至 v{} 已就緒，應用程式即將自動重新啟動…",
                "Update to v{} is ready; relaunching now…",
                manifest.version
            ),
        },
    );

    let app_exit = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(350));
        app_exit.exit(0);
        std::thread::sleep(Duration::from_millis(2500));
        std::process::exit(0);
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::rand::SystemRandom;
    use ring::signature::{Ed25519KeyPair, KeyPair};

    #[test]
    fn semver_comparison_handles_v_prefix_and_prerelease() {
        assert!(is_newer_version("2.36.0", "2.35.0"));
        assert!(is_newer_version("v2.35.1", "2.35.0"));
        assert!(is_newer_version("3.0.0", "2.99.99"));
        assert!(!is_newer_version("2.35.0", "2.35.0"));
        assert!(!is_newer_version("2.34.9", "2.35.0"));
    }

    #[test]
    fn mirror_url_normalizes_trailing_slash() {
        assert_eq!(
            apply_mirror_url("https://github.com/a/b", ""),
            "https://github.com/a/b"
        );
        assert_eq!(
            apply_mirror_url("https://github.com/a/b", "https://ghfast.top"),
            "https://ghfast.top/https://github.com/a/b"
        );
        assert_eq!(
            apply_mirror_url("https://github.com/a/b", "https://ghfast.top/"),
            "https://ghfast.top/https://github.com/a/b"
        );
    }

    #[test]
    fn embedded_pubkey_is_valid_32_bytes_and_rejects_bad_sig() {
        let raw = hex::decode(UPDATE_SIGNING_PUBKEY_HEX).expect("valid hex");
        assert_eq!(raw.len(), 32);
        let msg = Sha256::digest(b"sample-archive");
        let fake_sig = base64::engine::general_purpose::STANDARD.encode([0u8; 64]);
        assert!(verify_ed25519_sig(&msg, &fake_sig).is_err());

        // Round-trip sanity with a fresh Ed25519 keypair
        let rng = SystemRandom::new();
        let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
        let kp = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap();
        let sig = kp.sign(&msg);
        let verifier = UnparsedPublicKey::new(&ED25519, kp.public_key().as_ref());
        assert!(verifier.verify(&msg, sig.as_ref()).is_ok());
    }

    #[test]
    fn verify_manifest_entry_requires_non_empty_manifest_sig() {
        assert!(is_official_release_url(
            "https://github.com/Maydisease/racoon/releases/download/v2.43.2/racoon_2.43.2_aarch64.dmg"
        ));
        assert!(is_official_release_url(
            "https://github.com/Maydisease/racoon-releases/releases/download/v2.43.1/racoon_2.43.1_aarch64.dmg"
        ));
        assert!(!is_official_release_url(
            "https://github.com/OtherUser/racoon/releases/download/v2.43.2/racoon.dmg"
        ));

        let mut entry = ReleasePlatformEntry {
            url: "https://github.com/Maydisease/racoon/releases/download/v2.43.2/racoon_2.43.2_aarch64.app.tar.gz".into(),
            dmg_url: None,
            sha256: "0".repeat(64),
            size: 1024,
            ed25519_sig: base64::engine::general_purpose::STANDARD.encode([1u8; 64]),
            manifest_sig: None,
        };
        let manifest = ReleaseManifest {
            version: "2.43.2".into(),
            pub_date: "2026-12-15T00:00:00Z".into(),
            notes: String::new(),
            release_url: "https://github.com/Maydisease/racoon/releases/tag/v2.43.2".into(),
            platforms: std::collections::HashMap::new(),
        };
        // Missing manifest_sig must be rejected (no silent downgrade).
        let err = verify_manifest_entry(&manifest, "darwin-aarch64", &entry).unwrap_err();
        assert!(err.contains("manifest_sig"), "{err}");

        // Blank manifest_sig must also be rejected.
        entry.manifest_sig = Some("   ".into());
        assert!(verify_manifest_entry(&manifest, "darwin-aarch64", &entry).is_err());

        // Forged manifest_sig must be rejected.
        entry.manifest_sig = Some(base64::engine::general_purpose::STANDARD.encode([0u8; 64]));
        assert!(verify_manifest_entry(&manifest, "darwin-aarch64", &entry).is_err());
    }
}
