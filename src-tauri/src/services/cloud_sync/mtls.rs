//! Mutual TLS (mTLS) Client Certificate Service for Racoon Cloud (Single-User Multi-Device).
//!
//! Architecture:
//! - Private keys are generated locally on macOS via `/usr/bin/openssl` (ECDSA P-256) in a
//!   `0700` temporary directory wiped immediately on Drop; Cloudflare ONLY receives the CSR.
//! - Certificates are signed by the user's own Cloudflare-Managed CA (Free tier: up to 100 certs).
//! - Mobile certs are wrapped in an Apple `.mobileconfig` containing an encrypted `.p12` payload
//!   and uploaded as a 3-minute, 6-digit-PIN-protected, burn-after-read claim on the Worker.
//! - The macOS Desktop App automatically attaches its own `.p12` identity to every `reqwest` call
//!   to the cloud Worker.

use std::fs;
use std::io::Write;
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::{STANDARD as BASE64, URL_SAFE_NO_PAD as BASE64URL};
use base64::Engine as _;
use chrono::DateTime;
use rand::RngCore;
use reqwest::{Client, Identity, Method};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use zeroize::Zeroizing;

use super::{
    cloudflare, crypto, desktop_client_identity, load_stored_config, save_stored_config,
    saved_cf_token,
};
use crate::services::vault::touch_id;

const CF_API_BASE: &str = "https://api.cloudflare.com/client/v4";
const CLAIM_TTL_MS: i64 = 180_000; // 3 minutes

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudMtlsCurrentInfo {
    pub presented: bool,
    pub verified: bool,
    pub revoked: bool,
    pub serial: String,
    pub cn: String,
    pub sha1: String,
    pub not_after: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudMtlsCertRecord {
    pub serial: String,
    pub cf_cert_id: String,
    pub label: String,
    pub kind: String,
    pub fingerprint_sha256: String,
    pub common_name: String,
    pub issued_at: i64,
    pub claimed_at: i64,
    pub expires_at: i64,
    pub revoked: bool,
    pub revoked_at: i64,
    pub last_seen_at: i64,
    pub last_ip: String,
    pub last_ua: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudMtlsState {
    pub ok: bool,
    pub custom_domain: Option<String>,
    pub zone_id: Option<String>,
    pub hostname_mtls_enabled: bool,
    pub hostname_check_error: Option<String>,
    pub strict_mode: bool,
    pub has_desktop_cert: bool,
    pub desktop_cert_serial: Option<String>,
    pub current_mtls: CloudMtlsCurrentInfo,
    pub certs: Vec<CloudMtlsCertRecord>,
    pub token_template_url: String,
    pub touch_id_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudMtlsIssueResult {
    pub serial: String,
    pub cf_cert_id: String,
    pub label: String,
    pub claim_url: String,
    pub pin: String,
    pub expires_at: i64,
    pub state: CloudMtlsState,
}

struct TempKeyDir(PathBuf);

impl TempKeyDir {
    fn new() -> Result<Self, String> {
        let mut rnd = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut rnd);
        let name = format!("racoon-mtls-{}", hex::encode(rnd));
        let path = std::env::temp_dir().join(name);
        fs::DirBuilder::new()
            .mode(0o700)
            .create(&path)
            .map_err(|e| {
                crate::tr_fmt!(
                    "创建临时密钥目录失败: {}",
                    "建立暫存金鑰目錄失敗: {}",
                    "Failed to create temporary key directory: {}",
                    e
                )
            })?;
        Ok(Self(path))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempKeyDir {
    fn drop(&mut self) {
        if let Ok(entries) = fs::read_dir(&self.0) {
            for ent in entries.flatten() {
                let p = ent.path();
                if let Ok(meta) = fs::metadata(&p) {
                    if meta.is_file() {
                        let zeros = vec![0u8; meta.len().min(65536) as usize];
                        let _ = fs::write(&p, zeros);
                    }
                }
                let _ = fs::remove_file(&p);
            }
        }
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn openssl_bin() -> &'static str {
    // Prefer macOS built-in LibreSSL (`/usr/bin/openssl`) so PKCS#12 exports use
    // Apple Security.framework & iOS-compatible PBE algorithms on every Mac.
    if Path::new("/usr/bin/openssl").exists() {
        "/usr/bin/openssl"
    } else {
        "openssl"
    }
}

/// Builds a reqwest Client for calling the user's Racoon Cloud Worker, automatically
/// attaching the macOS Desktop client certificate (PEM via rustls) whenever provisioned.
pub fn build_cloud_http_client(timeout_secs: u64, user_agent: &str) -> Result<Client, String> {
    let cfg = load_stored_config();

    if let Some(pem_b64) = cfg.mtls_desktop_pem_b64.as_deref() {
        if !pem_b64.trim().is_empty() {
            if let Ok(pem_bytes) = BASE64.decode(pem_b64.trim()) {
                if let Ok(identity) = Identity::from_pem(&pem_bytes) {
                    if let Ok(client) = Client::builder()
                        .use_rustls_tls()
                        .timeout(Duration::from_secs(timeout_secs))
                        .user_agent(user_agent)
                        .identity(identity)
                        .build()
                    {
                        return Ok(client);
                    }
                }
            }
        }
    }

    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent(user_agent)
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "初始化云端客户端失败: {}",
                "初始化雲端用戶端失敗: {}",
                "Failed to initialize cloud HTTP client: {}",
                e
            )
        })
}

/// Canonicalizes both large decimal serials (returned by Cloudflare REST API)
/// and hex serials (returned by `request.cf.tlsClientAuth.certSerial`) into lowercase hex.
pub fn normalize_serial_hex(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let cleaned: String = trimmed
        .trim_start_matches("0x")
        .trim_start_matches("0X")
        .chars()
        .filter(|c| !matches!(c, ':' | '-' | ' '))
        .collect();
    if cleaned.is_empty() {
        return String::new();
    }
    // Large decimal string from Cloudflare Client Certificates API (typically 38-49 decimal digits)
    if cleaned.len() > 16 && cleaned.bytes().all(|b| b.is_ascii_digit()) && !cleaned.starts_with('0') {
        if let Some(hex_str) = decimal_str_to_hex(&cleaned) {
            return hex_str;
        }
    }
    if cleaned.bytes().all(|b| b.is_ascii_hexdigit()) {
        let stripped = cleaned.trim_start_matches('0');
        return if stripped.is_empty() {
            "0".to_string()
        } else {
            stripped.to_ascii_lowercase()
        };
    }
    cleaned.to_ascii_lowercase()
}

fn decimal_str_to_hex(dec: &str) -> Option<String> {
    let mut digits: Vec<u8> = dec
        .bytes()
        .map(|b| b.checked_sub(b'0'))
        .collect::<Option<Vec<u8>>>()?;
    let mut hex_rev: Vec<u8> = Vec::new();
    while !digits.is_empty() {
        let mut rem: u16 = 0;
        let mut next: Vec<u8> = Vec::with_capacity(digits.len());
        for d in digits {
            let cur = rem * 10 + d as u16;
            let q = (cur / 16) as u8;
            rem = cur % 16;
            if !next.is_empty() || q != 0 {
                next.push(q);
            }
        }
        hex_rev.push(rem as u8);
        digits = next;
    }
    if hex_rev.is_empty() {
        return Some("0".to_string());
    }
    const HEX_CHARS: &[u8; 16] = b"0123456789abcdef";
    let s: String = hex_rev
        .into_iter()
        .rev()
        .map(|v| HEX_CHARS[v as usize] as char)
        .collect();
    Some(s)
}

fn sanitize_cn(label: &str) -> String {
    let s: String = label
        .trim()
        .chars()
        .filter(|c| !matches!(c, '/' | '\r' | '\n' | '\0' | '=' | ','))
        .take(56)
        .collect();
    if s.is_empty() {
        "RacoonDevice".to_string()
    } else {
        s
    }
}

fn xml_escape(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(c),
        }
    }
    out
}

fn generate_ecdsa_key_and_csr(label: &str, kind: &str) -> Result<(Zeroizing<String>, String, String), String> {
    let dir = TempKeyDir::new()?;
    let key_path = dir.path().join("client.key");
    let csr_path = dir.path().join("client.csr");
    let bin = openssl_bin();

    let gen = Command::new(bin)
        .stdin(Stdio::null())
        .args(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out"])
        .arg(&key_path)
        .output()
        .map_err(|e| {
            crate::tr_fmt!(
                "调用 openssl 生成 ECDSA 密钥失败: {}",
                "呼叫 openssl 產生 ECDSA 金鑰失敗: {}",
                "Failed to invoke openssl to generate ECDSA key: {}",
                e
            )
        })?;
    if !gen.status.success() {
        return Err(crate::tr_fmt!(
            "openssl 生成私钥失败: {}",
            "openssl 產生私鑰失敗: {}",
            "openssl failed to generate private key: {}",
            String::from_utf8_lossy(&gen.stderr).trim()
        ));
    }

    let cn = sanitize_cn(label);
    let subj = format!("/CN={cn}/O=RacoonCloud/OU={kind}");
    let req = Command::new(bin)
        .stdin(Stdio::null())
        .args(["req", "-new", "-sha256", "-utf8", "-key"])
        .arg(&key_path)
        .args(["-subj", &subj, "-out"])
        .arg(&csr_path)
        .output()
        .map_err(|e| {
            crate::tr_fmt!(
                "调用 openssl 生成 CSR 失败: {}",
                "呼叫 openssl 產生 CSR 失敗: {}",
                "Failed to invoke openssl to generate CSR: {}",
                e
            )
        })?;
    if !req.status.success() {
        return Err(crate::tr_fmt!(
            "openssl 生成 CSR 失败: {}",
            "openssl 產生 CSR 失敗: {}",
            "openssl failed to generate CSR: {}",
            String::from_utf8_lossy(&req.stderr).trim()
        ));
    }

    let key_pem = Zeroizing::new(fs::read_to_string(&key_path).map_err(|e| {
        crate::tr_fmt!(
            "读取私钥失败: {}",
            "讀取私鑰失敗: {}",
            "Failed to read private key: {}",
            e
        )
    })?);
    let csr_pem = fs::read_to_string(&csr_path).map_err(|e| {
        crate::tr_fmt!(
            "读取 CSR 失败: {}",
            "讀取 CSR 失敗: {}",
            "Failed to read CSR: {}",
            e
        )
    })?;
    Ok((key_pem, csr_pem, cn))
}

fn package_pkcs12(
    key_pem: &str,
    cert_pem: &str,
    label: &str,
    p12_pass: &str,
) -> Result<Vec<u8>, String> {
    let dir = TempKeyDir::new()?;
    let key_path = dir.path().join("client.key");
    let cert_path = dir.path().join("client.crt");
    let p12_path = dir.path().join("client.p12");

    fs::write(&key_path, key_pem.as_bytes()).map_err(|e| {
        crate::tr_fmt!(
            "写入临时私钥失败: {}",
            "寫入暫存私鑰失敗: {}",
            "Failed to write temporary private key: {}",
            e
        )
    })?;
    let _ = fs::set_permissions(&key_path, fs::Permissions::from_mode(0o600));
    fs::write(&cert_path, cert_pem.as_bytes()).map_err(|e| {
        crate::tr_fmt!(
            "写入临时证书失败: {}",
            "寫入暫存憑證失敗: {}",
            "Failed to write temporary certificate: {}",
            e
        )
    })?;

    let bin = openssl_bin();
    let mut child = Command::new(bin)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .args(["pkcs12", "-export", "-inkey"])
        .arg(&key_path)
        .arg("-in")
        .arg(&cert_path)
        .args(["-name", &sanitize_cn(label), "-out"])
        .arg(&p12_path)
        .args(["-passout", "stdin"])
        .spawn()
        .map_err(|e| {
            crate::tr_fmt!(
                "调用 openssl 打包 PKCS#12 失败: {}",
                "呼叫 openssl 打包 PKCS#12 失敗: {}",
                "Failed to invoke openssl to package PKCS#12: {}",
                e
            )
        })?;
    if let Some(mut stdin) = child.stdin.take() {
        let mut line = Zeroizing::new(format!("{p12_pass}\n"));
        stdin.write_all(line.as_bytes()).map_err(|e| {
            crate::tr_fmt!(
                "向 openssl 传入 PKCS#12 密码失败: {}",
                "向 openssl 傳入 PKCS#12 密碼失敗: {}",
                "Failed to pass PKCS#12 password to openssl: {}",
                e
            )
        })?;
        line.clear();
    }
    let out = child.wait_with_output().map_err(|e| {
        crate::tr_fmt!(
            "等待 openssl 打包 PKCS#12 失败: {}",
            "等待 openssl 打包 PKCS#12 失敗: {}",
            "Failed while waiting for openssl to package PKCS#12: {}",
            e
        )
    })?;
    if !out.status.success() {
        return Err(crate::tr_fmt!(
            "openssl 打包 PKCS#12 失败: {}",
            "openssl 打包 PKCS#12 失敗: {}",
            "openssl failed to package PKCS#12: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }

    fs::read(&p12_path).map_err(|e| {
        crate::tr_fmt!(
            "读取 PKCS#12 失败: {}",
            "讀取 PKCS#12 失敗: {}",
            "Failed to read PKCS#12 bundle: {}",
            e
        )
    })
}

fn build_apple_mobileconfig(
    p12_bytes: &[u8],
    p12_pass: &str,
    label: &str,
    hostname: &str,
) -> Vec<u8> {
    let top_uuid = uuid::Uuid::new_v4().to_string().to_uppercase();
    let cert_uuid = uuid::Uuid::new_v4().to_string().to_uppercase();
    let p12_b64 = BASE64.encode(p12_bytes);
    let safe_label = xml_escape(label);
    let safe_host = xml_escape(hostname);
    let safe_pass = xml_escape(p12_pass);
    let id_suffix = &top_uuid[..8];

    let cert_payload_desc = crate::tr_fmt!(
        "Racoon Cloud mTLS 客户端双向证书（{}）",
        "Racoon Cloud mTLS 用戶端雙向憑證（{}）",
        "Racoon Cloud mTLS client certificate ({})",
        safe_host
    );
    let profile_desc = crate::tr_fmt!(
        "为 {} 安装专属 mTLS 双向客户端证书（存入系统钥匙串，清理浏览器缓存不影响身份）。",
        "為 {} 安裝專屬 mTLS 雙向用戶端憑證（儲存於系統鑰匙圈，清除瀏覽器快取不影響身分）。",
        "Installs a dedicated mTLS client certificate for {} (stored in the system keychain; clearing browser cache will not affect your identity).",
        safe_host
    );
    let profile_display_name = crate::tr_fmt!(
        "Racoon 双向证书 · {}",
        "Racoon 雙向憑證 · {}",
        "Racoon mTLS Certificate · {}",
        safe_label
    );

    let xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>Password</key>
      <string>{safe_pass}</string>
      <key>PayloadCertificateFileName</key>
      <string>racoon-client.p12</string>
      <key>PayloadContent</key>
      <data>{p12_b64}</data>
      <key>PayloadDescription</key>
      <string>{cert_payload_desc}</string>
      <key>PayloadDisplayName</key>
      <string>{safe_label}</string>
      <key>PayloadIdentifier</key>
      <string>com.medivh-racoon.mtls.cert.{id_suffix}</string>
      <key>PayloadType</key>
      <string>com.apple.security.pkcs12</string>
      <key>PayloadUUID</key>
      <string>{cert_uuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>{profile_desc}</string>
  <key>PayloadDisplayName</key>
  <string>{profile_display_name}</string>
  <key>PayloadIdentifier</key>
  <string>com.medivh-racoon.mtls.profile.{id_suffix}</string>
  <key>PayloadOrganization</key>
  <string>Racoon Cloud</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>{top_uuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
"#
    );
    xml.into_bytes()
}

fn random_url_token(bytes_len: usize) -> String {
    let mut buf = vec![0u8; bytes_len];
    rand::thread_rng().fill_bytes(&mut buf);
    BASE64URL.encode(buf)
}

fn random_six_digit_pin() -> String {
    let mut b = [0u8; 4];
    rand::thread_rng().fill_bytes(&mut b);
    let n = u32::from_be_bytes(b) % 1_000_000;
    format!("{n:06}")
}

fn extract_hostname(endpoint_url: &str, custom_domain: Option<&str>) -> Option<String> {
    if let Some(cd) = custom_domain.map(str::trim).filter(|s| !s.is_empty()) {
        return Some(
            cd.trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_ascii_lowercase(),
        );
    }
    url::Url::parse(endpoint_url.trim())
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()))
}

fn cf_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("RacoonCloudMtls/2.14")
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "初始化 Cloudflare HTTP 客户端失败: {}",
                "初始化 Cloudflare HTTP 用戶端失敗: {}",
                "Failed to initialize Cloudflare HTTP client: {}",
                e
            )
        })
}

async fn cf_json(
    token: &str,
    method: Method,
    path: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    let client = cf_client()?;
    let url = format!("{CF_API_BASE}{path}");
    let mut req = client.request(method, &url).bearer_auth(token);
    if let Some(b) = body {
        req = req.json(&b);
    }
    let resp = req.send().await.map_err(|e| {
        crate::tr_fmt!(
            "请求 Cloudflare API 失败: {}",
            "請求 Cloudflare API 失敗: {}",
            "Cloudflare API request failed: {}",
            e
        )
    })?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() || val.get("success").and_then(Value::as_bool) == Some(false) {
        let cf_err = val
            .get("errors")
            .and_then(Value::as_array)
            .and_then(|arr| arr.first())
            .and_then(|e| e.get("message"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if status.as_u16() == 403 || cf_err.to_ascii_lowercase().contains("authentication") || cf_err.to_ascii_lowercase().contains("permission") {
            return Err(crate::tr_fmt!(
                "Cloudflare 令牌缺少「区域 → SSL 和证书 (SSL and Certificates) → 编辑 (Edit)」权限（HTTP {}：{}）",
                "Cloudflare 權杖缺少「區域 → SSL 與憑證 (SSL and Certificates) → 編輯 (Edit)」權限（HTTP {}：{}）",
                "Cloudflare token is missing \"Zone → SSL and Certificates → Edit\" permission (HTTP {}: {})",
                status.as_u16(),
                if cf_err.is_empty() { "Forbidden" } else { cf_err }
            ));
        }
        return Err(crate::tr_fmt!(
            "Cloudflare API 返回错误（HTTP {}）：{}",
            "Cloudflare API 回傳錯誤（HTTP {}）：{}",
            "Cloudflare API returned an error (HTTP {}): {}",
            status.as_u16(),
            if cf_err.is_empty() { text.chars().take(180).collect::<String>() } else { cf_err.to_string() }
        ));
    }
    Ok(val.get("result").cloned().unwrap_or(Value::Null))
}

async fn resolve_zone_and_host() -> Result<(String, String, String), String> {
    let cfg = load_stored_config();
    let token = saved_cf_token().map(|z| z.to_string()).ok_or_else(|| {
        crate::tr!(
            "尚未保存 Cloudflare API 令牌，请先在云同步向导中保存含 SSL 编辑权限的令牌",
            "尚未儲存 Cloudflare API 權杖，請先在雲端同步精靈中儲存具備 SSL 編輯權限的權杖",
            "No Cloudflare API token saved. Please save a token with SSL Edit permission in the Cloud Sync wizard first"
        )
        .to_string()
    })?;
    let host = extract_hostname(&cfg.endpoint_url, cfg.custom_domain.as_deref()).ok_or_else(|| {
        crate::tr!(
            "尚未配置自定义域名，mTLS 客户端证书需要绑定到你自己的 Cloudflare 域名",
            "尚未設定自訂網域，mTLS 用戶端憑證必須綁定到您自己的 Cloudflare 網域",
            "No custom domain configured; mTLS client certificates require your own Cloudflare domain"
        )
        .to_string()
    })?;
    if host.ends_with(".workers.dev") {
        return Err(crate::tr!(
            "workers.dev 免费子域名不支持 Cloudflare 区域 mTLS，请先绑定自定义子域名",
            "workers.dev 免費子網域不支援 Cloudflare 區域 mTLS，請先綁定自訂子網域",
            "Free workers.dev subdomains do not support Cloudflare Zone mTLS; please bind a custom subdomain first"
        )
        .to_string());
    }
    let zone_id = cfg
        .zone_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| {
            crate::tr!(
                "未记录该域名的 Zone ID，请在云同步向导中重新关联自定义域名",
                "未記錄此網域的 Zone ID，請在雲端同步精靈中重新關聯自訂網域",
                "Zone ID not recorded for this domain; please re-link your custom domain in the Cloud Sync wizard"
            )
            .to_string()
        })?;
    Ok((token, zone_id, host))
}

async fn fetch_hostname_associations(token: &str, zone_id: &str) -> Result<Vec<String>, String> {
    let res = cf_json(
        token,
        Method::GET,
        &format!("/zones/{zone_id}/certificate_authorities/hostname_associations"),
        None,
    )
    .await?;
    let list = res
        .get("hostnames")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
                .collect::<Vec<String>>()
        })
        .unwrap_or_default();
    Ok(list)
}

async fn enable_hostname_association(token: &str, zone_id: &str, host: &str) -> Result<(), String> {
    let mut hosts = fetch_hostname_associations(token, zone_id).await?;
    let target = host.to_ascii_lowercase();
    if !hosts.iter().any(|h| h == &target) {
        hosts.push(target);
        cf_json(
            token,
            Method::PUT,
            &format!("/zones/{zone_id}/certificate_authorities/hostname_associations"),
            Some(json!({ "hostnames": hosts })),
        )
        .await?;
    }
    Ok(())
}

struct CfIssuedCert {
    cf_cert_id: String,
    cert_pem: String,
    serial_hex: String,
    fingerprint_sha256: String,
    expires_at_ms: i64,
}

async fn issue_cf_client_cert(
    token: &str,
    zone_id: &str,
    csr_pem: &str,
    validity_days: u32,
) -> Result<CfIssuedCert, String> {
    let days = validity_days.clamp(30, 3650);
    let res = cf_json(
        token,
        Method::POST,
        &format!("/zones/{zone_id}/client_certificates"),
        Some(json!({
            "csr": csr_pem,
            "validity_days": days,
        })),
    )
    .await?;

    let cf_cert_id = res
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let cert_pem = res
        .get("certificate")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let serial_raw = res
        .get("serial_number")
        .and_then(Value::as_str)
        .unwrap_or("");
    let serial_hex = normalize_serial_hex(serial_raw);
    let fingerprint_sha256 = res
        .get("fingerprint_sha256")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_lowercase();
    let expires_at_ms = res
        .get("expires_on")
        .and_then(Value::as_str)
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or_else(|| now_ms() + (days as i64) * 86_400_000);

    if cf_cert_id.is_empty() || cert_pem.is_empty() || serial_hex.is_empty() {
        return Err(crate::tr!(
            "Cloudflare 未返回完整的客户端证书数据",
            "Cloudflare 未回傳完整的用戶端憑證資料",
            "Cloudflare returned incomplete client certificate data"
        )
        .to_string());
    }
    Ok(CfIssuedCert {
        cf_cert_id,
        cert_pem,
        serial_hex,
        fingerprint_sha256,
        expires_at_ms,
    })
}

async fn worker_json_with_bootstrap(
    method: Method,
    path: &str,
    body: Option<Value>,
    include_bootstrap: bool,
) -> Result<Value, String> {
    let cfg = load_stored_config();
    let base = cfg.endpoint_url.trim().trim_end_matches('/');
    if base.is_empty() || !cfg.sync_initialized || cfg.sync_auth_proof_hex.is_empty() {
        return Err(crate::tr!(
            "请先完成云同步初始化并解锁主密码",
            "請先完成雲端同步初始化並解鎖主密碼",
            "Please initialize Cloud Sync and unlock with your master password first"
        )
        .to_string());
    }
    #[cfg(not(test))]
    if !base.starts_with("https://") {
        return Err(crate::tr!(
            "云端同步节点必须使用 https:// 加密连接",
            "雲端同步節點必須使用 https:// 加密連線",
            "Cloud sync endpoint must use an https:// encrypted connection"
        )
        .to_string());
    }
    let ident = desktop_client_identity();
    let client = build_cloud_http_client(15, &ident.user_agent)?;
    let url = format!("{base}{path}");
    let mut req = client
        .request(method, &url)
        .bearer_auth(&cfg.sync_auth_proof_hex)
        .header("X-Racoon-Task", "desktop:mtls_admin");
    if include_bootstrap && !cfg.bootstrap_token.trim().is_empty() {
        req = req.header("X-Bootstrap-Token", cfg.bootstrap_token.trim());
    }
    if let Some(b) = body {
        req = req.json(&b);
    }
    let resp = req.send().await.map_err(|e| {
        crate::tr_fmt!(
            "连接云端 Worker 失败: {}",
            "連線雲端 Worker 失敗: {}",
            "Failed to connect to cloud Worker: {}",
            e
        )
    })?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        let msg = val
            .get("message")
            .or_else(|| val.get("error"))
            .and_then(Value::as_str)
            .unwrap_or("");
        return Err(if msg.is_empty() {
            crate::tr_fmt!(
                "云端 Worker 返回 HTTP {}（请先将云端 Worker 更新部署至最新版）",
                "雲端 Worker 回傳 HTTP {}（請先將雲端 Worker 更新部署至最新版）",
                "Cloud Worker returned HTTP {} (please update and redeploy your cloud Worker to the latest version)",
                status.as_u16()
            )
        } else {
            msg.to_string()
        });
    }
    Ok(val)
}

async fn worker_json(method: Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    worker_json_with_bootstrap(method, path, body, false).await
}

pub async fn get_mtls_state() -> Result<CloudMtlsState, String> {
    let cfg = load_stored_config();
    let host = extract_hostname(&cfg.endpoint_url, cfg.custom_domain.as_deref());
    let mut hostname_mtls_enabled = false;
    let mut hostname_check_error: Option<String> = None;

    if let (Some(tok), Some(zone_id), Some(h)) = (
        saved_cf_token().map(|z| z.to_string()),
        cfg.zone_id.as_deref().filter(|s| !s.trim().is_empty()),
        host.as_deref().filter(|h| !h.ends_with(".workers.dev")),
    ) {
        match fetch_hostname_associations(&tok, zone_id).await {
            Ok(hosts) => {
                hostname_mtls_enabled = hosts.iter().any(|x| x == h);
            }
            Err(e) => {
                hostname_check_error = Some(e);
            }
        }
    }

    let val = worker_json(Method::GET, "/api/mtls/status", None).await?;
    let strict_mode = val
        .get("strict_mode")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let current_mtls: CloudMtlsCurrentInfo = val
        .get("current_mtls")
        .cloned()
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();
    let certs: Vec<CloudMtlsCertRecord> = val
        .get("certs")
        .cloned()
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    Ok(CloudMtlsState {
        ok: true,
        custom_domain: host,
        zone_id: cfg.zone_id.clone(),
        hostname_mtls_enabled,
        hostname_check_error,
        strict_mode,
        has_desktop_cert: cfg
            .mtls_desktop_pem_b64
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty()),
        desktop_cert_serial: cfg.mtls_desktop_serial.clone(),
        current_mtls,
        certs,
        token_template_url: cloudflare::token_template_url(),
        touch_id_available: touch_id::available(),
    })
}

pub async fn issue_desktop_cert(validity_days: u32) -> Result<CloudMtlsState, String> {
    let (token, zone_id, _host) = resolve_zone_and_host().await?;
    let ident = desktop_client_identity();
    let label = ident.name.clone();
    let (key_pem, csr_pem, cn) = generate_ecdsa_key_and_csr(&label, "desktop")?;
    let issued = issue_cf_client_cert(&token, &zone_id, &csr_pem, validity_days).await?;

    let combined_pem = Zeroizing::new(format!("{}\n{}\n", issued.cert_pem.trim(), key_pem.trim()));
    // Verify reqwest + rustls accepts our PEM client identity end-to-end
    let identity = Identity::from_pem(combined_pem.as_bytes()).map_err(|e| {
        crate::tr_fmt!(
            "验证生成的 Mac 桌面端客户端证书失败: {}",
            "驗證產生的 Mac 桌面端用戶端憑證失敗: {}",
            "Failed to verify generated Mac desktop client certificate: {}",
            e
        )
    })?;
    Client::builder()
        .use_rustls_tls()
        .identity(identity)
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "构建 Mac 桌面端 mTLS 客户端失败: {}",
                "建置 Mac 桌面端 mTLS 用戶端失敗: {}",
                "Failed to build Mac desktop mTLS client: {}",
                e
            )
        })?;

    // Register on Worker before persisting locally
    worker_json(
        Method::POST,
        "/api/mtls/register",
        Some(json!({
            "serial": issued.serial_hex,
            "cf_cert_id": issued.cf_cert_id,
            "label": label,
            "kind": "desktop",
            "fingerprint_sha256": issued.fingerprint_sha256,
            "common_name": cn,
            "expires_at": issued.expires_at_ms,
        })),
    )
    .await?;

    let mut cfg = load_stored_config();
    cfg.mtls_desktop_pem_b64 = Some(BASE64.encode(combined_pem.as_bytes()));
    cfg.mtls_desktop_serial = Some(issued.serial_hex);
    cfg.mtls_desktop_cf_id = Some(issued.cf_cert_id);
    save_stored_config(&cfg)?;

    get_mtls_state().await
}

pub async fn enable_mtls_and_setup_desktop() -> Result<CloudMtlsState, String> {
    let (token, zone_id, host) = resolve_zone_and_host().await?;
    enable_hostname_association(&token, &zone_id, &host).await?;

    let cfg = load_stored_config();
    let has_local = cfg
        .mtls_desktop_pem_b64
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());
    if !has_local {
        return issue_desktop_cert(1095).await;
    }
    get_mtls_state().await
}

pub async fn issue_device_cert(
    label_raw: String,
    validity_days: u32,
) -> Result<CloudMtlsIssueResult, String> {
    let label = label_raw.trim().to_string();
    if label.is_empty() {
        return Err(crate::tr!(
            "请输入设备备注名（例如 iPhone-主力机）",
            "請輸入裝置備註名稱（例如 iPhone-主力機）",
            "Please enter a device label (e.g., iPhone-Primary)"
        )
        .to_string());
    }
    let (token, zone_id, host) = resolve_zone_and_host().await?;
    // Ensure hostname mTLS association is active so Cloudflare requests client certs on TLS handshake
    enable_hostname_association(&token, &zone_id, &host).await?;

    let (key_pem, csr_pem, cn) = generate_ecdsa_key_and_csr(&label, "mobile")?;
    let issued = issue_cf_client_cert(&token, &zone_id, &csr_pem, validity_days).await?;

    let p12_pass = Zeroizing::new(random_url_token(18));
    let p12_bytes = package_pkcs12(&key_pem, &issued.cert_pem, &label, &p12_pass)?;
    let mobileconfig_bytes = build_apple_mobileconfig(&p12_bytes, &p12_pass, &label, &host);

    let claim_token = random_url_token(24);
    let pin = random_six_digit_pin();
    let pin_hash = crypto::sha256_hex(format!("{claim_token}:{pin}").as_bytes());
    let expires_at = now_ms() + CLAIM_TTL_MS;

    worker_json(
        Method::POST,
        "/api/mtls/register",
        Some(json!({
            "serial": issued.serial_hex,
            "cf_cert_id": issued.cf_cert_id,
            "label": label,
            "kind": "mobile",
            "fingerprint_sha256": issued.fingerprint_sha256,
            "common_name": cn,
            "expires_at": issued.expires_at_ms,
            "claim": {
                "token": claim_token,
                "pin_hash": pin_hash,
                "mobileconfig_b64": BASE64.encode(&mobileconfig_bytes),
                "expires_at": expires_at,
            }
        })),
    )
    .await?;

    let cfg = load_stored_config();
    let base = cfg.endpoint_url.trim().trim_end_matches('/');
    let claim_url = format!("{base}/mtls/claim/{claim_token}");
    let state = get_mtls_state().await?;

    Ok(CloudMtlsIssueResult {
        serial: issued.serial_hex,
        cf_cert_id: issued.cf_cert_id,
        label,
        claim_url,
        pin,
        expires_at,
        state,
    })
}

pub async fn revoke_cert(serial: String, cf_cert_id: String) -> Result<CloudMtlsState, String> {
    let norm = normalize_serial_hex(&serial);
    if norm.is_empty() {
        return Err(crate::tr!(
            "证书序列号为空",
            "憑證序號為空",
            "Certificate serial number is empty"
        )
        .to_string());
    }

    let is_self = load_stored_config()
        .mtls_desktop_serial
        .as_deref()
        .map(normalize_serial_hex)
        .as_deref()
        == Some(norm.as_str());

    // 0. If revoking this Mac's own active certificate and Touch ID is supported, require biometric confirmation first.
    if is_self && touch_id::available() {
        let prompt = crate::tr!(
            "吊销当前 Mac 本机双向证书（吊销后本机将失去 mTLS 凭证）",
            "撤銷目前 Mac 本機雙向憑證（撤銷後本機將失去 mTLS 憑證）",
            "Revoke this Mac's mTLS certificate (this Mac will lose its mTLS credentials)"
        );
        tauri::async_runtime::spawn_blocking(move || touch_id::verify_owner(prompt))
            .await
            .map_err(|e| {
                crate::tr_fmt!(
                    "唤起 Touch ID 验证失败: {}",
                    "喚起 Touch ID 驗證失敗: {}",
                    "Failed to invoke Touch ID verification: {}",
                    e
                )
            })??;
    }

    // 1. Revoke on Cloudflare Managed CA (best-effort if token available)
    if let Ok((token, zone_id, _host)) = resolve_zone_and_host().await {
        let clean_cert_id = cf_cert_id.trim();
        let valid_cert_id = !clean_cert_id.is_empty()
            && clean_cert_id.len() <= 128
            && clean_cert_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if valid_cert_id {
            let _ = cf_json(
                &token,
                Method::DELETE,
                &format!("/zones/{zone_id}/client_certificates/{clean_cert_id}"),
                None,
            )
            .await;
        }
    }

    // 2. Immediately mark revoked on Worker D1 & kick from online list
    worker_json(
        Method::POST,
        "/api/mtls/revoke",
        Some(json!({ "serial": norm })),
    )
    .await?;

    // 3. If revoking this Mac's own cert, clear local stored pem
    let mut cfg = load_stored_config();
    if is_self {
        cfg.mtls_desktop_pem_b64 = None;
        cfg.mtls_desktop_serial = None;
        cfg.mtls_desktop_cf_id = None;
        let _ = save_stored_config(&cfg);
    }

    match get_mtls_state().await {
        Ok(state) => Ok(state),
        Err(_) if is_self => {
            // If strict mode was enabled, revoking our own cert immediately blocks GET /api/mtls/status (403).
            // Return a valid state so the UI stays usable (user can toggle strict mode off via the escape hatch and re-issue).
            let host = extract_hostname(&cfg.endpoint_url, cfg.custom_domain.as_deref());
            Ok(CloudMtlsState {
                ok: true,
                custom_domain: host,
                zone_id: cfg.zone_id.clone(),
                hostname_mtls_enabled: true,
                hostname_check_error: None,
                strict_mode: true,
                has_desktop_cert: false,
                desktop_cert_serial: None,
                current_mtls: CloudMtlsCurrentInfo::default(),
                certs: Vec::new(),
                token_template_url: cloudflare::token_template_url(),
                touch_id_available: touch_id::available(),
            })
        }
        Err(e) => Err(e),
    }
}

pub async fn set_strict_mode(strict_mode: bool) -> Result<CloudMtlsState, String> {
    // Include out-of-band BOOTSTRAP_TOKEN when disabling strict mode as emergency break-glass
    // in case the desktop client certificate was lost or revoked.
    worker_json_with_bootstrap(
        Method::PUT,
        "/api/mtls/policy",
        Some(json!({ "strict_mode": strict_mode })),
        !strict_mode,
    )
    .await?;
    get_mtls_state().await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_decimal_and_hex_serials_identically() {
        // Real 160-bit Cloudflare decimal serial -> hex
        let dec = "364027147676626726289571183730041490650282141970";
        let hex_a = normalize_serial_hex(dec);
        let hex_b = normalize_serial_hex(&format!("0x{hex_a}"));
        let hex_c = normalize_serial_hex(&hex_a.to_ascii_uppercase());
        assert_eq!(hex_a, hex_b);
        assert_eq!(hex_a, hex_c);
        assert_eq!(normalize_serial_hex("00:ab:CD"), "abcd");
    }

    #[test]
    fn generates_ecdsa_csr_and_valid_mobileconfig() {
        let (key_pem, csr_pem, cn) = generate_ecdsa_key_and_csr("iPhone-主力机", "mobile").unwrap();
        assert!(key_pem.contains("BEGIN EC PRIVATE KEY") || key_pem.contains("BEGIN PRIVATE KEY"));
        assert!(csr_pem.contains("BEGIN CERTIFICATE REQUEST"));
        assert_eq!(cn, "iPhone-主力机");

        // Generate an X.509 v3 cert (matching Cloudflare Managed CA) + verify rustls client builder + mobileconfig
        let dir = TempKeyDir::new().unwrap();
        let kp = dir.path().join("k.pem");
        let cp = dir.path().join("c.pem");
        let cnf = dir.path().join("v3.cnf");
        fs::write(&kp, key_pem.as_bytes()).unwrap();
        fs::write(
            &cnf,
            "[req]\ndistinguished_name=dn\nx509_extensions=v3_req\nprompt=no\n[dn]\nCN=test-device\n[v3_req]\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\n",
        )
        .unwrap();
        let status = Command::new(openssl_bin())
            .stdin(Stdio::null())
            .args(["req", "-x509", "-new", "-key"])
            .arg(&kp)
            .arg("-config")
            .arg(&cnf)
            .args(["-days", "1", "-out"])
            .arg(&cp)
            .status()
            .unwrap();
        assert!(status.success());
        let cert_pem = fs::read_to_string(&cp).unwrap();
        let combined_pem = format!("{}\n{}\n", cert_pem.trim(), key_pem.trim());
        let id = Identity::from_pem(combined_pem.as_bytes()).unwrap();
        let built = Client::builder().use_rustls_tls().identity(id).build();
        assert!(built.is_ok(), "rustls identity build failed: {:?}", built.err());

        let p12 = package_pkcs12(&key_pem, &cert_pem, "iPhone-主力机", "secret123").unwrap();
        assert!(!p12.is_empty());

        let mc = build_apple_mobileconfig(&p12, "secret123", "iPhone-主力机", "racoon.example.com");
        let mc_str = String::from_utf8(mc).unwrap();
        assert!(mc_str.contains("com.apple.security.pkcs12"));
        assert!(mc_str.contains("racoon.example.com"));
    }
}
