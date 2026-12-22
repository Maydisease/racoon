use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use zeroize::Zeroizing;

use crate::model::vault as store;
use crate::services::app_db;
use crate::services::vault::crypto;
use crate::services::vault::error::VaultError;
use crate::services::vault::quick_fill::{self, QuickFillState, TargetAppContext};
use crate::services::vault::state::VaultState;
use crate::services::vault::types::ItemInput;
use crate::services::vault::{self, clipboard, deepseek, touch_id};
use crate::utils::date::create_timestamp;

pub const BRIDGE_PORT: u16 = 47891;
const TOKEN_FILE_NAME: &str = "vault_bridge_token";
const EXT_DIR_NAME: &str = "chrome-extension";
const VAULT_FILE: &str = "vault.sqlite3";
const MAX_HTTP_BODY: usize = 64 * 1024;

const EXT_MANIFEST: &str = include_str!("../../../assets/chrome-extension/manifest.json");
const EXT_I18N: &str = include_str!("../../../assets/chrome-extension/i18n.js");
const EXT_BACKGROUND: &str = include_str!("../../../assets/chrome-extension/background.js");
const EXT_CONTENT: &str = include_str!("../../../assets/chrome-extension/content.js");
const EXT_POPUP_HTML: &str = include_str!("../../../assets/chrome-extension/popup.html");
const EXT_POPUP_CSS: &str = include_str!("../../../assets/chrome-extension/popup.css");
const EXT_POPUP_JS: &str = include_str!("../../../assets/chrome-extension/popup.js");
const EXT_LOCALE_ZH_CN: &str =
    include_str!("../../../assets/chrome-extension/_locales/zh_CN/messages.json");
const EXT_LOCALE_ZH_TW: &str =
    include_str!("../../../assets/chrome-extension/_locales/zh_TW/messages.json");
const EXT_LOCALE_EN: &str =
    include_str!("../../../assets/chrome-extension/_locales/en/messages.json");
const EXT_ICON_16: &[u8] = include_bytes!("../../../assets/chrome-extension/icon-16.png");
const EXT_ICON_48: &[u8] = include_bytes!("../../../assets/chrome-extension/icon-48.png");
const EXT_ICON_128: &[u8] = include_bytes!("../../../assets/chrome-extension/icon-128.png");

#[derive(Default)]
pub struct BrowserBridgeState {
    token: Mutex<Option<Zeroizing<String>>>,
    last_seen: Mutex<Option<Instant>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ChromeExtStatus {
    pub installed_dir: String,
    pub files_ready: bool,
    pub connected: bool,
    pub last_seen_secs_ago: Option<u64>,
    pub bridge_port: u16,
}

impl BrowserBridgeState {
    pub fn mark_seen(&self) {
        let mut guard = self.last_seen.lock().unwrap_or_else(|p| p.into_inner());
        *guard = Some(Instant::now());
    }

    pub fn connection_info(&self) -> (bool, Option<u64>) {
        let guard = self.last_seen.lock().unwrap_or_else(|p| p.into_inner());
        match *guard {
            Some(at) => (true, Some(at.elapsed().as_secs())),
            None => (false, None),
        }
    }

    pub fn ensure_token(&self) -> Result<Zeroizing<String>, String> {
        let mut guard = self.token.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(existing) = guard.as_ref() {
            return Ok(existing.clone());
        }
        let path = app_db::app_dir()?.join(TOKEN_FILE_NAME);
        if let Ok(raw) = fs::read_to_string(&path) {
            let trimmed = raw.trim();
            if trimmed.len() == 64 && trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
                let tok = Zeroizing::new(trimmed.to_string());
                *guard = Some(tok.clone());
                return Ok(tok);
            }
        }
        let bytes = crypto::random_bytes::<32>();
        let tok = Zeroizing::new(hex::encode(bytes));
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                crate::tr_fmt!(
                    "创建目录失败: {e}",
                    "建立目錄失敗: {e}",
                    "Failed to create directory: {e}",
                    e = e
                )
            })?;
        }
        fs::write(&path, tok.as_bytes()).map_err(|e| {
            crate::tr_fmt!(
                "写入扩展配对令牌失败: {e}",
                "寫入擴充功能配對權杖失敗: {e}",
                "Failed to write extension pairing token: {e}",
                e = e
            )
        })?;
        store::restrict_permissions(&path);
        *guard = Some(tok.clone());
        Ok(tok)
    }
}

pub fn extension_dir() -> Result<PathBuf, String> {
    Ok(app_db::app_dir()?.join(EXT_DIR_NAME))
}

pub fn install_or_refresh_extension_at(
    dir: &Path,
    port: u16,
    token: &str,
) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| {
        crate::tr_fmt!(
            "创建 Chrome 扩展目录失败: {e}",
            "建立 Chrome 擴充功能目錄失敗: {e}",
            "Failed to create Chrome extension directory: {e}",
            e = e
        )
    })?;

    let text_files: [(&str, &str); 7] = [
        ("manifest.json", EXT_MANIFEST),
        ("i18n.js", EXT_I18N),
        ("background.js", EXT_BACKGROUND),
        ("content.js", EXT_CONTENT),
        ("popup.html", EXT_POPUP_HTML),
        ("popup.css", EXT_POPUP_CSS),
        ("popup.js", EXT_POPUP_JS),
    ];
    for (name, content) in text_files {
        fs::write(dir.join(name), content.as_bytes()).map_err(|e| {
            crate::tr_fmt!(
                "写入扩展文件 {name} 失败: {e}",
                "寫入擴充功能檔案 {name} 失敗: {e}",
                "Failed to write extension file {name}: {e}",
                name = name,
                e = e
            )
        })?;
    }

    let locale_files: [(&str, &str); 3] = [
        ("zh_CN", EXT_LOCALE_ZH_CN),
        ("zh_TW", EXT_LOCALE_ZH_TW),
        ("en", EXT_LOCALE_EN),
    ];
    for (locale_dir, content) in locale_files {
        let sub = dir.join("_locales").join(locale_dir);
        fs::create_dir_all(&sub).map_err(|e| {
            crate::tr_fmt!(
                "创建扩展语言目录 _locales/{locale_dir} 失败: {e}",
                "建立擴充功能語言目錄 _locales/{locale_dir} 失敗: {e}",
                "Failed to create extension locale directory _locales/{locale_dir}: {e}",
                locale_dir = locale_dir,
                e = e
            )
        })?;
        fs::write(sub.join("messages.json"), content.as_bytes()).map_err(|e| {
            crate::tr_fmt!(
                "写入扩展语言文件 _locales/{locale_dir}/messages.json 失败: {e}",
                "寫入擴充功能語言檔案 _locales/{locale_dir}/messages.json 失敗: {e}",
                "Failed to write extension locale file _locales/{locale_dir}/messages.json: {e}",
                locale_dir = locale_dir,
                e = e
            )
        })?;
    }

    let bin_files: [(&str, &[u8]); 3] = [
        ("icon-16.png", EXT_ICON_16),
        ("icon-48.png", EXT_ICON_48),
        ("icon-128.png", EXT_ICON_128),
    ];
    for (name, content) in bin_files {
        fs::write(dir.join(name), content).map_err(|e| {
            crate::tr_fmt!(
                "写入扩展图标 {name} 失败: {e}",
                "寫入擴充功能圖示 {name} 失敗: {e}",
                "Failed to write extension icon {name}: {e}",
                name = name,
                e = e
            )
        })?;
    }

    let config_js = format!(
        "// Auto-generated by Racoon Vault. Do not share this file.\nconst RACOON_BRIDGE_CONFIG = {{ port: {}, token: {:?} }};\n",
        port, token
    );
    let config_path = dir.join("bridge-config.js");
    fs::write(&config_path, config_js.as_bytes()).map_err(|e| {
        crate::tr_fmt!(
            "写入扩展桥接配置失败: {e}",
            "寫入擴充功能橋接設定失敗: {e}",
            "Failed to write extension bridge config: {e}",
            e = e
        )
    })?;
    store::restrict_permissions(&config_path);

    Ok(dir.to_path_buf())
}

pub fn install_or_refresh_extension(state: &BrowserBridgeState) -> Result<PathBuf, String> {
    let dir = extension_dir()?;
    let tok = state.ensure_token()?;
    install_or_refresh_extension_at(&dir, BRIDGE_PORT, &tok)
}

pub fn get_extension_status(state: &BrowserBridgeState) -> Result<ChromeExtStatus, String> {
    let dir = extension_dir()?;
    let files_ready = dir.join("manifest.json").is_file()
        && dir.join("i18n.js").is_file()
        && dir.join("bridge-config.js").is_file();
    let (connected, last_seen_secs_ago) = state.connection_info();
    Ok(ChromeExtStatus {
        installed_dir: dir.to_string_lossy().into_owned(),
        files_ready,
        connected,
        last_seen_secs_ago,
        bridge_port: BRIDGE_PORT,
    })
}

pub fn run_one_click_install(state: &BrowserBridgeState) -> Result<ChromeExtStatus, String> {
    let dir = install_or_refresh_extension(state)?;
    let dir_str = dir.to_string_lossy().into_owned();

    // Put the exact folder path in clipboard (non-sensitive) for quick Cmd+Shift+G if user picks dialog.
    let _ = clipboard::write(&dir_str, false);

    #[cfg(target_os = "macos")]
    {
        // Open Chrome directly to the extensions page, and reveal the extracted folder in Finder
        // so the user can drag-and-drop it straight onto chrome://extensions in one motion!
        let _ = std::process::Command::new("open")
            .args(["-a", "Google Chrome", "chrome://extensions/"])
            .spawn();
        let _ = std::process::Command::new("open")
            .args(["-R", &dir_str])
            .spawn();
    }

    get_extension_status(state)
}

pub fn reveal_extension_dir(state: &BrowserBridgeState) -> Result<(), String> {
    let dir = install_or_refresh_extension(state)?;
    let _ = std::process::Command::new("open")
        .args(["-R", &dir.to_string_lossy()])
        .spawn();
    Ok(())
}

// ==================== Loopback Authenticated HTTP Bridge ====================

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn allowed_cors_origin(origin: Option<&str>) -> Option<&str> {
    let o = origin?.trim();
    if o.starts_with("chrome-extension://") && o.len() <= 128 && !o.contains(['\r', '\n']) {
        Some(o)
    } else {
        None
    }
}

struct ParsedRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: zeroize::Zeroizing<Vec<u8>>,
}

async fn read_http_request(stream: &mut TcpStream) -> Option<ParsedRequest> {
    tokio::time::timeout(
        std::time::Duration::from_secs(10),
        read_http_request_inner(stream),
    )
    .await
    .ok()?
}

async fn read_http_request_inner(stream: &mut TcpStream) -> Option<ParsedRequest> {
    let mut buf = zeroize::Zeroizing::new(Vec::with_capacity(2048));
    let mut tmp = zeroize::Zeroizing::new([0u8; 2048]);
    let header_end;
    loop {
        let n = stream.read(&mut *tmp).await.ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 16 * 1024 {
            return None;
        }
    }

    let head_str = std::str::from_utf8(&buf[..header_end - 4]).ok()?;
    let mut lines = head_str.split("\r\n");
    let first = lines.next()?;
    let mut parts = first.split_whitespace();
    let method = parts.next()?.to_string();
    let raw_path = parts.next()?;
    let path = raw_path.split('?').next().unwrap_or(raw_path).to_string();

    let mut headers = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    let content_len = headers
        .get("content-length")
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0);
    if content_len > MAX_HTTP_BODY {
        return None;
    }

    let mut body = zeroize::Zeroizing::new(buf[header_end..].to_vec());
    while body.len() < content_len {
        let n = stream.read(&mut *tmp).await.ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
        if body.len() > MAX_HTTP_BODY {
            return None;
        }
    }
    body.truncate(content_len);

    Some(ParsedRequest {
        method,
        path,
        headers,
        body,
    })
}

async fn send_json_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    cors_origin: Option<&str>,
    body: serde_json::Value,
) {
    let payload = body.to_string();
    let cors_header = match cors_origin {
        Some(origin) => format!(
            "Access-Control-Allow-Origin: {origin}\r\nAccess-Control-Allow-Headers: Content-Type, X-Racoon-Token\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nVary: Origin\r\n"
        ),
        None => String::new(),
    };
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\n{cors_header}Content-Length: {}\r\nConnection: close\r\n\r\n{}",
        payload.len(),
        payload
    );
    let _ = stream.write_all(resp.as_bytes()).await;
}

fn vault_path() -> Result<PathBuf, VaultError> {
    let dir = app_db::app_dir().map_err(VaultError::internal)?;
    Ok(dir.join(VAULT_FILE))
}

fn unix_secs() -> u64 {
    create_timestamp() / 1000
}

#[derive(Deserialize)]
struct MatchReq {
    #[serde(default)]
    url: String,
    #[serde(default)]
    query: String,
}

#[derive(Deserialize)]
struct UnlockPasswordReq {
    master_password: String,
}

#[derive(Deserialize)]
struct FillReq {
    id: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    mode: String,
}

#[derive(Deserialize)]
struct SaveReq {
    #[serde(default)]
    title: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    password: String,
    #[serde(default)]
    url: String,
}

#[derive(Deserialize)]
struct NativePickReq {
    pick_id: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    input_kind: String,
    anchor: quick_fill::BrowserAnchorInput,
}

#[derive(Deserialize)]
struct NativeAnchorReq {
    pick_id: String,
    screen_x: f64,
    screen_y: f64,
    left: f64,
    top: f64,
    width: f64,
    height: f64,
    #[serde(default = "default_true")]
    visible: bool,
    #[serde(default)]
    page_focused: Option<bool>,
}

fn default_true() -> bool {
    true
}

#[derive(Deserialize)]
struct NativeCloseReq {
    #[serde(default)]
    pick_id: String,
}

async fn handle_client(app: AppHandle, mut stream: TcpStream) {
    let Some(req) = read_http_request(&mut stream).await else {
        return;
    };

    let origin_hdr = req.headers.get("origin").map(|s| s.as_str());
    let cors_origin = allowed_cors_origin(origin_hdr);

    // Reject requests coming from normal web pages (http/https Origin).
    if origin_hdr.is_some() && cors_origin.is_none() {
        send_json_response(
            &mut stream,
            403,
            "Forbidden",
            None,
            serde_json::json!({
                "code": "forbidden_origin",
                "message": crate::tr!(
                    "仅允许已配对的 Chrome 扩展访问",
                    "僅允許已配對的 Chrome 擴充功能存取",
                    "Only paired Chrome extensions are allowed"
                )
            }),
        )
        .await;
        return;
    }

    if req.method == "OPTIONS" {
        send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true})).await;
        return;
    }

    let bridge_state = app.state::<BrowserBridgeState>();
    let Ok(expected_token) = bridge_state.ensure_token() else {
        send_json_response(
            &mut stream,
            500,
            "Internal Server Error",
            cors_origin,
            serde_json::json!({
                "code": "internal",
                "message": crate::tr!(
                    "桥接令牌未初始化",
                    "橋接權杖尚未初始化",
                    "Bridge token is not initialized"
                )
            }),
        )
        .await;
        return;
    };

    let provided_token = req
        .headers
        .get("x-racoon-token")
        .map(|s| s.as_str())
        .unwrap_or("");
    if !ct_eq(provided_token.as_bytes(), expected_token.as_bytes()) {
        send_json_response(
            &mut stream,
            401,
            "Unauthorized",
            cors_origin,
            serde_json::json!({
                "code": "unauthorized",
                "message": crate::tr!(
                    "扩展配对令牌无效，请在 Racoon 密码库设置中重新更新扩展",
                    "擴充功能配對權杖無效，請在 Racoon 密碼庫設定中重新更新擴充功能",
                    "Invalid extension pairing token. Please update the extension in Racoon Vault settings."
                )
            }),
        )
        .await;
        return;
    }

    bridge_state.mark_seen();

    let vault_state = app.state::<VaultState>();
    let qf_state = app.state::<QuickFillState>();

    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/api/ping") => {
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };
            let initialized = vault::is_initialized(&path).unwrap_or(false);
            let unlocked = vault_state.is_unlocked();
            let touch_id_available = touch_id::available();
            let touch_id_enabled = initialized && vault::has_touch_id(&path).unwrap_or(false);
            let cfg = quick_fill::load_config();
            send_json_response(
                &mut stream,
                200,
                "OK",
                cors_origin,
                serde_json::json!({
                    "ok": true,
                    "initialized": initialized,
                    "unlocked": unlocked,
                    "touch_id_available": touch_id_available,
                    "touch_id_enabled": touch_id_enabled,
                    "require_touch_id_on_fill": cfg.require_touch_id_on_fill,
                }),
            )
            .await;
        }
        ("POST", "/api/match") => {
            let parsed: MatchReq = serde_json::from_slice(&req.body).unwrap_or(MatchReq {
                url: String::new(),
                query: String::new(),
            });
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };
            let initialized = vault::is_initialized(&path).unwrap_or(false);
            let unlocked = vault_state.is_unlocked();
            let touch_id_available = touch_id::available();
            let touch_id_enabled = initialized && vault::has_touch_id(&path).unwrap_or(false);
            let cfg = quick_fill::load_config();
            let page_host = quick_fill::normalize_host(&parsed.url);

            if !unlocked {
                send_json_response(
                    &mut stream,
                    200,
                    "OK",
                    cors_origin,
                    serde_json::json!({
                        "initialized": initialized,
                        "unlocked": false,
                        "touch_id_available": touch_id_available,
                        "touch_id_enabled": touch_id_enabled,
                        "require_touch_id_on_fill": cfg.require_touch_id_on_fill,
                        "host": page_host,
                        "items": [],
                    }),
                )
                .await;
                return;
            }

            let target_ctx = TargetAppContext {
                pid: 0,
                bundle_id: "com.google.Chrome".to_string(),
                app_name: "Google Chrome".to_string(),
                page_url: if parsed.url.is_empty() { None } else { Some(parsed.url) },
                page_host: page_host.clone(),
            };

            let items_res = vault_state.with_session(|session| {
                let conn = vault::open_existing(&path)?;
                vault::list(&conn, session)
            });

            match items_res {
                Ok(summaries) => {
                    let mut ranked = quick_fill::rank_items_for_context(&summaries, Some(&target_ctx));
                    let q = parsed.query.trim().to_ascii_lowercase();
                    if !q.is_empty() {
                        ranked.retain(|it| {
                            format!("{} {} {} {}", it.title, it.username, it.host, it.tags.join(" "))
                                .to_ascii_lowercase()
                                .contains(&q)
                        });
                    }
                    send_json_response(
                        &mut stream,
                        200,
                        "OK",
                        cors_origin,
                        serde_json::json!({
                            "initialized": initialized,
                            "unlocked": true,
                            "touch_id_available": touch_id_available,
                            "touch_id_enabled": touch_id_enabled,
                            "require_touch_id_on_fill": cfg.require_touch_id_on_fill,
                            "host": page_host,
                            "items": ranked,
                        }),
                    )
                    .await;
                }
                Err(e) => {
                    send_json_response(&mut stream, 400, "Bad Request", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                }
            }
        }
        ("POST", "/api/unlock-touch-id") => {
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };
            if !vault::has_touch_id(&path).unwrap_or(false) {
                send_json_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    cors_origin,
                    serde_json::json!({
                        "code": "touch_id_unavailable",
                        "message": crate::tr!(
                            "尚未开启 Touch ID 解锁",
                            "尚未開啟 Touch ID 解鎖",
                            "Touch ID unlock is not enabled"
                        )
                    }),
                )
                .await;
                return;
            }
            qf_state.authenticating.store(true, Ordering::SeqCst);
            let auth = tauri::async_runtime::spawn_blocking(|| {
                touch_id::authenticate(crate::tr!(
                    "解锁 Racoon 密码库并自动填充网页账号",
                    "解鎖 Racoon 密碼庫並自動填充網頁帳號",
                    "Unlock Racoon Vault and autofill web accounts"
                ))
            })
            .await;
            qf_state.authenticating.store(false, Ordering::SeqCst);

            let domain_state = match auth {
                Ok(Ok(ds)) => ds,
                Ok(Err(e)) => {
                    send_json_response(&mut stream, 401, "Unauthorized", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::json!({"code": "internal", "message": e.to_string()})).await;
                    return;
                }
            };

            let unlock_res = (|| -> Result<(), VaultError> {
                let vid = vault::vault_id(&path)?;
                let secret = touch_id::load_secret(&vid).ok_or_else(|| {
                    VaultError::TouchIdUnavailable(
                        crate::tr!(
                            "Touch ID 已失效，请先在 Racoon 主窗口用主密码解锁",
                            "Touch ID 已失效，請先在 Racoon 主視窗使用主密碼解鎖",
                            "Touch ID has expired. Please unlock with your master password in the Racoon main window."
                        )
                        .into(),
                    )
                })?;
                vault_state.unlock_with(|| match vault::unlock_touch_id(&path, &secret, &domain_state)? {
                    Some(session) => Ok(session),
                    None => Err(VaultError::TouchIdUnavailable(
                        crate::tr!(
                            "这台 Mac 的指纹有变动，请在 Racoon 重新开启 Touch ID",
                            "這台 Mac 的指紋已變更，請在 Racoon 重新開啟 Touch ID",
                            "Touch ID fingerprints on this Mac changed. Please re-enable Touch ID in Racoon."
                        )
                        .into(),
                    )),
                })?;
                if let Err(err) = app_db::ensure_encrypted_storage_migrated() {
                    vault_state.lock();
                    return Err(VaultError::internal(err));
                }
                crate::config::global_variable::init_config();
                crate::services::quick_sticky::sync_shortcut_file_from_db();
                qf_state.mark_touch_id_verified();
                let _ = app.emit_all(quick_fill::EVENT_VAULT_UNLOCKED, ());
                let _ = vault_state.with_session(|session| {
                    let conn = vault::open_existing(&path)?;
                    deepseek::sync_legacy_to_global(&conn, session);
                    Ok(())
                });
                Ok(())
            })();

            match unlock_res {
                Ok(()) => send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true})).await,
                Err(e) => send_json_response(&mut stream, 401, "Unauthorized", cors_origin, serde_json::to_value(e).unwrap_or_default()).await,
            }
        }
        ("POST", "/api/unlock-password") => {
            let parsed: Result<UnlockPasswordReq, _> = serde_json::from_slice(&req.body);
            let Ok(payload) = parsed else {
                send_json_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    cors_origin,
                    serde_json::json!({
                        "code": "invalid",
                        "message": crate::tr!("请求参数无效", "請求參數無效", "Invalid request parameters")
                    }),
                )
                .await;
                return;
            };
            let master_password = Zeroizing::new(payload.master_password);
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };
            let unlock_res = (|| -> Result<(), VaultError> {
                vault_state.unlock_with(|| vault::unlock(&path, &master_password))?;
                if let Err(err) = app_db::ensure_encrypted_storage_migrated() {
                    vault_state.lock();
                    return Err(VaultError::internal(err));
                }
                crate::config::global_variable::init_config();
                crate::services::quick_sticky::sync_shortcut_file_from_db();
                let _ = app.emit_all(quick_fill::EVENT_VAULT_UNLOCKED, ());
                Ok(())
            })();
            match unlock_res {
                Ok(()) => send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true})).await,
                Err(e) => send_json_response(&mut stream, 401, "Unauthorized", cors_origin, serde_json::to_value(e).unwrap_or_default()).await,
            }
        }
        ("POST", "/api/fill") => {
            let parsed: Result<FillReq, _> = serde_json::from_slice(&req.body);
            let Ok(payload) = parsed else {
                send_json_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    cors_origin,
                    serde_json::json!({
                        "code": "invalid",
                        "message": crate::tr!("请求参数无效", "請求參數無效", "Invalid request parameters")
                    }),
                )
                .await;
                return;
            };
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };

            let item_title = match vault_state.with_session(|session| {
                let conn = vault::open_existing(&path)?;
                Ok(vault::detail(&conn, session, &payload.id)?.summary.title)
            }) {
                Ok(t) => t,
                Err(e) => {
                    send_json_response(&mut stream, 401, "Unauthorized", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };

            let cfg = quick_fill::load_config();
            let need_touch_id = cfg.require_touch_id_on_fill
                && touch_id::available()
                && !qf_state.has_recent_touch_id();

            if need_touch_id {
                let site_label = quick_fill::normalize_host(&payload.url)
                    .unwrap_or_else(|| crate::tr!("当前网页", "目前網頁", "the current page").to_string());
                let reason = crate::tr_fmt!(
                    "使用 Touch ID 为「{site}」填入「{title}」",
                    "使用 Touch ID 為「{site}」填入「{title}」",
                    "Use Touch ID to fill \"{title}\" on \"{site}\"",
                    site = site_label,
                    title = item_title
                );
                qf_state.authenticating.store(true, Ordering::SeqCst);
                let auth = tauri::async_runtime::spawn_blocking(move || touch_id::authenticate(&reason)).await;
                qf_state.authenticating.store(false, Ordering::SeqCst);
                match auth {
                    Ok(Ok(_)) => qf_state.mark_touch_id_verified(),
                    Ok(Err(e)) => {
                        send_json_response(&mut stream, 401, "Unauthorized", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                        return;
                    }
                    Err(e) => {
                        send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::json!({"code": "internal", "message": e.to_string()})).await;
                        return;
                    }
                }
            }

            let mode = payload.mode.as_str();
            let creds = vault_state.with_session(|session| {
                let conn = vault::open_existing(&path)?;
                let username = if mode == "user_pass" || mode == "username" || mode.is_empty() {
                    vault::read_field(&conn, session, &payload.id, "username", unix_secs())?.0
                } else {
                    Zeroizing::new(String::new())
                };
                let password = if mode == "user_pass" || mode == "password" || mode.is_empty() {
                    vault::read_field(&conn, session, &payload.id, "password", unix_secs())?.0
                } else {
                    Zeroizing::new(String::new())
                };
                let totp = if mode == "totp" {
                    vault::read_field(&conn, session, &payload.id, "totp", unix_secs())?.0
                } else {
                    Zeroizing::new(String::new())
                };
                Ok((username, password, totp))
            });

            match creds {
                Ok((username, password, totp)) => {
                    let body = serde_json::json!({
                        "username": username.as_str(),
                        "password": password.as_str(),
                        "totp": totp.as_str(),
                    });
                    drop(username);
                    drop(password);
                    drop(totp);
                    send_json_response(&mut stream, 200, "OK", cors_origin, body).await;
                }
                Err(e) => {
                    send_json_response(&mut stream, 400, "Bad Request", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                }
            }
        }
        ("POST", "/api/save") => {
            let parsed: Result<SaveReq, _> = serde_json::from_slice(&req.body);
            let Ok(payload) = parsed else {
                send_json_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    cors_origin,
                    serde_json::json!({
                        "code": "invalid",
                        "message": crate::tr!("请求参数无效", "請求參數無效", "Invalid request parameters")
                    }),
                )
                .await;
                return;
            };
            let path = match vault_path() {
                Ok(p) => p,
                Err(e) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::to_value(e).unwrap_or_default()).await;
                    return;
                }
            };
            let mut item = ItemInput::default();
            item.title = if payload.title.trim().is_empty() {
                quick_fill::normalize_host(&payload.url)
                    .unwrap_or_else(|| crate::tr!("网页账号", "網頁帳號", "Web Account").to_string())
            } else {
                payload.title.trim().to_string()
            };
            item.username = payload.username;
            item.password = payload.password;
            if !payload.url.trim().is_empty() {
                item.urls = vec![payload.url.trim().to_string()];
            }
            let res = vault_state.with_session(|session| {
                let conn = vault::open_existing(&path)?;
                vault::save(&conn, session, item, create_timestamp())
            });
            match res {
                Ok(id) => send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true, "id": id})).await,
                Err(e) => send_json_response(&mut stream, 400, "Bad Request", cors_origin, serde_json::to_value(e).unwrap_or_default()).await,
            }
        }
        ("POST", "/api/native-pick") => {
            let parsed: Result<NativePickReq, _> = serde_json::from_slice(&req.body);
            let Ok(payload) = parsed else {
                send_json_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    cors_origin,
                    serde_json::json!({
                        "code": "invalid",
                        "message": crate::tr!("无效的锚点参数", "無效的錨點參數", "Invalid anchor parameters")
                    }),
                )
                .await;
                return;
            };
            let input_kind = if payload.input_kind.trim().is_empty() {
                "user_pass".to_string()
            } else {
                payload.input_kind
            };
            let rx = match quick_fill::open_for_browser_pick(
                &app,
                payload.pick_id.clone(),
                payload.url,
                input_kind,
                payload.anchor,
            ) {
                Ok(rx) => rx,
                Err(err) => {
                    send_json_response(&mut stream, 500, "Error", cors_origin, serde_json::json!({"code": "internal", "message": err})).await;
                    return;
                }
            };

            let outcome = tokio::time::timeout(std::time::Duration::from_secs(300), rx).await;
            match outcome {
                Ok(Ok(quick_fill::BrowserPickOutcome::Filled {
                    mode,
                    username,
                    password,
                    totp,
                })) => {
                    let body = serde_json::json!({
                        "ok": true,
                        "filled": true,
                        "mode": mode,
                        "username": username.as_str(),
                        "password": password.as_str(),
                        "totp": totp.as_str(),
                    });
                    drop(username);
                    drop(password);
                    drop(totp);
                    send_json_response(&mut stream, 200, "OK", cors_origin, body).await;
                }
                _ => {
                    quick_fill::dismiss_browser_pick_by_id(&app, &payload.pick_id);
                    send_json_response(
                        &mut stream,
                        200,
                        "OK",
                        cors_origin,
                        serde_json::json!({"ok": true, "filled": false, "cancelled": true}),
                    )
                    .await;
                }
            }
        }
        ("POST", "/api/native-pick/anchor") => {
            if let Ok(payload) = serde_json::from_slice::<NativeAnchorReq>(&req.body) {
                quick_fill::update_browser_pick_anchor(
                    &app,
                    &payload.pick_id,
                    payload.screen_x,
                    payload.screen_y,
                    payload.left,
                    payload.top,
                    payload.width,
                    payload.height,
                    payload.visible,
                    payload.page_focused,
                );
            }
            send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true})).await;
        }
        ("POST", "/api/native-pick/close") => {
            let pick_id = serde_json::from_slice::<NativeCloseReq>(&req.body)
                .map(|p| p.pick_id)
                .unwrap_or_default();
            if pick_id.trim().is_empty() {
                quick_fill::hide_quick_fill_window(&app, false);
            } else {
                quick_fill::dismiss_browser_pick_by_id(&app, &pick_id);
            }
            send_json_response(&mut stream, 200, "OK", cors_origin, serde_json::json!({"ok": true})).await;
        }
        _ => {
            send_json_response(
                &mut stream,
                404,
                "Not Found",
                cors_origin,
                serde_json::json!({
                    "code": "not_found",
                    "message": crate::tr!("接口不存在", "介面不存在", "Endpoint not found")
                }),
            )
            .await;
        }
    }
}

pub fn spawn_bridge_server(app: AppHandle) {
    // Auto-refresh extension files in place if the user already installed them earlier.
    let state = app.state::<BrowserBridgeState>();
    if let Ok(dir) = extension_dir() {
        if dir.join("manifest.json").is_file() {
            let _ = install_or_refresh_extension(&state);
        }
    }

    tauri::async_runtime::spawn(async move {
        let addr = format!("127.0.0.1:{}", BRIDGE_PORT);
        let Ok(listener) = TcpListener::bind(&addr).await else {
            eprintln!(
                "[VaultBrowserBridge] {}",
                crate::tr_fmt!(
                    "无法监听 {addr}（端口可能已被占用）",
                    "無法監聽 {addr}（連接埠可能已被佔用）",
                    "Failed to bind {addr} (port may already be in use)",
                    addr = addr
                )
            );
            return;
        };
        loop {
            let Ok((stream, _peer)) = listener.accept().await else {
                continue;
            };
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                handle_client(handle, stream).await;
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_installer_writes_all_files_and_config() {
        let root = std::env::temp_dir().join(format!("racoon-ext-test-{}", uuid::Uuid::new_v4()));
        let dir = root.join("chrome-extension");
        let tok = "a".repeat(64);
        install_or_refresh_extension_at(&dir, BRIDGE_PORT, &tok).unwrap();

        for name in [
            "manifest.json",
            "i18n.js",
            "background.js",
            "content.js",
            "popup.html",
            "popup.css",
            "popup.js",
            "bridge-config.js",
            "icon-16.png",
            "icon-48.png",
            "icon-128.png",
            "_locales/zh_CN/messages.json",
            "_locales/zh_TW/messages.json",
            "_locales/en/messages.json",
        ] {
            assert!(dir.join(name).is_file(), "missing {name}");
        }
        let manifest: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(dir.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(manifest["manifest_version"], 3);
        assert_eq!(manifest["default_locale"], "zh_CN");
        assert_eq!(manifest["name"], "__MSG_extName__");
        assert_eq!(manifest["description"], "__MSG_extDesc__");
        assert_eq!(manifest["action"]["default_title"], "__MSG_actionTitle__");
        assert_eq!(manifest["permissions"], serde_json::json!(["activeTab"]));
        assert_eq!(
            manifest["content_scripts"][0]["js"],
            serde_json::json!(["i18n.js", "content.js"])
        );
        for locale_dir in ["zh_CN", "zh_TW", "en"] {
            let msg_path = dir.join("_locales").join(locale_dir).join("messages.json");
            let msgs: serde_json::Value =
                serde_json::from_str(&fs::read_to_string(&msg_path).unwrap()).unwrap();
            for key in ["extName", "extDesc", "actionTitle"] {
                assert!(
                    msgs[key]["message"].as_str().map(|s| !s.is_empty()).unwrap_or(false),
                    "missing {key} in {locale_dir}"
                );
            }
        }
        let cfg = fs::read_to_string(dir.join("bridge-config.js")).unwrap();
        assert!(cfg.contains(&tok));
        assert!(cfg.contains(&BRIDGE_PORT.to_string()));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn cors_allows_only_chrome_extensions() {
        assert!(allowed_cors_origin(Some("chrome-extension://abcdefghijklmnop")).is_some());
        assert!(allowed_cors_origin(Some("https://evil.example.com")).is_none());
        assert!(allowed_cors_origin(Some("http://127.0.0.1:4200")).is_none());
        assert!(allowed_cors_origin(None).is_none());
    }
}
