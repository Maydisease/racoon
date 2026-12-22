use std::collections::HashMap;
use std::time::Duration;

use base64::Engine as _;
use reqwest::multipart::{Form, Part};
use reqwest::{Client, Method, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use super::{
    load_stored_config, save_stored_config, CloudSyncPublicStatus,
    BUNDLED_CLOUD_VERSION, D1_DATABASE_NAME, EVENT_DEPLOY_PROGRESS, NEWS_D1_DATABASE_NAME,
    R2_BUCKET_NAME, WORKER_SCRIPT_NAME,
};
use crate::services::vault::crypto;
use crate::utils::date::create_timestamp;

const CF_API_BASE: &str = "https://api.cloudflare.com/client/v4";
const WORKER_MJS: &str = include_str!("../../../../cloud/worker.mjs");
const D1_SCHEMA_SQL: &str = include_str!("../../../../cloud/schema.sql");
const WEB_SHELL_INDEX_HTML: &str = include_str!("../../../../cloud/web-shell/index.html");
const WEB_SHELL_APP_CSS: &str = include_str!("../../../../cloud/web-shell/app.css");
const WEB_SHELL_CRYPTO_IDB_JS: &str = include_str!("../../../../cloud/web-shell/crypto-idb.js");
const WEB_SHELL_IOS_KEYBOARD_JS: &str = include_str!("../../../../cloud/web-shell/ios-keyboard.js");
const WEB_SHELL_OFFLINE_SYNC_JS: &str = include_str!("../../../../cloud/web-shell/offline-sync.js");
const WEB_SHELL_BOOKMARKS_JS: &str = include_str!("../../../../cloud/web-shell/bookmarks-web.js");
const WEB_SHELL_VAULT_JS: &str = include_str!("../../../../cloud/web-shell/vault-web.js");
const WEB_SHELL_I18N_JS: &str = include_str!("../../../../cloud/web-shell/i18n.js");
const WEB_SHELL_APP_JS: &str = include_str!("../../../../cloud/web-shell/app.js");
const WEB_SHELL_MANIFEST: &str = include_str!("../../../../cloud/web-shell/manifest.webmanifest");
const WEB_SHELL_SW_JS: &str = include_str!("../../../../cloud/web-shell/sw.js");
const WEB_SHELL_YJS_BUNDLE: &str = include_str!("../../../../cloud/web-shell/yjs.bundle.js");
const WEB_SHELL_COLLAB_CORE: &str = include_str!("../../../../cloud/web-shell/collab-core.js");
const WEB_SHELL_WHITEBOARD_JS: &str = include_str!("../../../../cloud/web-shell/whiteboard-web.js");
const WEB_SHELL_MONACO_JS: &[u8] = include_bytes!("../../../../cloud/web-shell/monaco-md.bundle.js");
const WEB_SHELL_MONACO_CSS: &[u8] = include_bytes!("../../../../cloud/web-shell/monaco-md.bundle.css");
const WEB_SHELL_MD_AST_JS: &[u8] = include_bytes!("../../../../cloud/web-shell/md-ast.bundle.js");
const WEB_SHELL_WYSIWYG_JS: &[u8] = include_bytes!("../../../../cloud/web-shell/wysiwyg-md.bundle.js");
const WEB_SHELL_APPLE_ICON: &[u8] = include_bytes!("../../../../cloud/web-shell/apple-touch-icon.png");
const WEB_SHELL_ICON_192: &[u8] = include_bytes!("../../../../cloud/web-shell/icon-192.png");
const WEB_SHELL_ICON_512: &[u8] = include_bytes!("../../../../cloud/web-shell/icon-512.png");

/// Verified official Cloudflare pre-filled API Token template URL.
/// Pre-selects the exact minimum scopes required for 1-click deployment + official account-wide quota calibration.
pub fn token_template_url() -> String {
    let perms = r#"[{"key":"account_settings","type":"read"},{"key":"account_analytics","type":"read"},{"key":"workers_scripts","type":"edit"},{"key":"d1","type":"edit"},{"key":"workers_r2","type":"edit"},{"key":"zone","type":"read"},{"key":"dns","type":"edit"},{"key":"workers_routes","type":"edit"},{"key":"ssl_and_certificates","type":"edit"}]"#;
    let encoded: String = form_urlencoded::byte_serialize(perms.as_bytes()).collect();
    format!(
        "https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys={encoded}&accountId=*&zoneId=all&name=Racoon+Cloud+Sync"
    )
}

#[derive(Debug, Clone, Serialize)]
pub struct CfAccountInfo {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CfZoneInfo {
    pub id: String,
    pub name: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PreflightCheckItem {
    pub id: String,
    pub label: String,
    /// "ok" | "warn" | "error"
    pub status: String,
    pub required: bool,
    pub detail: String,
    pub missing_permission: Option<String>,
    pub action_url: Option<String>,
    pub action_label: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExistingDeploymentInfo {
    pub worker_exists: bool,
    pub d1_exists: bool,
    pub d1_id: Option<String>,
    pub r2_exists: bool,
    pub custom_hostnames: Vec<String>,
    pub workers_dev_url: Option<String>,
    pub recommended_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudPreflightReport {
    pub token_valid: bool,
    pub token_kind: String, // "account" | "user" | "unknown"
    pub token_expires_on: Option<String>,
    pub token_error: Option<String>,
    pub accounts: Vec<CfAccountInfo>,
    pub selected_account_id: Option<String>,
    pub selected_account_name: Option<String>,
    pub workers_subdomain: Option<String>,
    pub zones: Vec<CfZoneInfo>,
    pub r2_ready: bool,
    pub r2_not_enabled: bool,
    pub custom_domain_ready: bool,
    pub analytics_ready: bool,
    pub can_deploy: bool,
    pub checks: Vec<PreflightCheckItem>,
    pub existing: ExistingDeploymentInfo,
}

#[derive(Debug, Clone, Serialize)]
pub struct SubdomainCheckResult {
    pub fqdn: String,
    /// "available" | "reusable" | "conflict" | "invalid" | "error"
    pub status: String,
    pub detail: String,
    pub existing_record_types: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CloudDeployRequest {
    pub token: Option<String>,
    pub account_id: String,
    pub account_name: String,
    /// "custom" | "workers_dev"
    pub domain_mode: String,
    pub zone_id: Option<String>,
    pub zone_name: Option<String>,
    pub subdomain: Option<String>,
    pub workers_subdomain: Option<String>,
    pub use_r2: bool,
    pub save_token: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudDeployStepEvent {
    pub step: usize,
    pub total: usize,
    pub id: String,
    pub label: String,
    /// "running" | "done" | "skipped" | "error"
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudDeployResult {
    pub endpoint_url: String,
    pub worker_name: String,
    pub d1_database_id: String,
    pub r2_enabled: bool,
    pub health_ok: bool,
    pub health_note: String,
    pub status: CloudSyncPublicStatus,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudHealthReport {
    pub ok: bool,
    pub endpoint_url: String,
    pub version: Option<String>,
    pub has_r2: bool,
    pub news_enabled: bool,
    pub initialized: bool,
    pub latest_rev: u64,
    pub message: String,
}

struct CfRawResp {
    status: StatusCode,
    success: bool,
    result: Value,
    errors: Vec<(i64, String)>,
}

impl CfRawResp {
    fn first_error(&self) -> (i64, String) {
        self.errors
            .first()
            .cloned()
            .unwrap_or_else(|| (self.status.as_u16() as i64, format!("HTTP {}", self.status.as_u16())))
    }

    fn has_code(&self, code: i64) -> bool {
        self.errors.iter().any(|(c, _)| *c == code)
    }

    fn is_auth_denied(&self) -> bool {
        self.status == StatusCode::UNAUTHORIZED || self.status == StatusCode::FORBIDDEN
    }
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(90))
        .user_agent("RacoonCloudDeployer/1.0")
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "初始化 HTTP 客户端失败: {}",
                "初始化 HTTP 用戶端失敗: {}",
                "Failed to initialize HTTP client: {}",
                e
            )
        })
}

async fn cf_json_request(
    client: &Client,
    token: &str,
    method: Method,
    path: &str,
    body: Option<Value>,
) -> Result<CfRawResp, String> {
    let url = format!("{CF_API_BASE}{path}");
    let mut req = client
        .request(method, &url)
        .bearer_auth(token)
        .header("Accept", "application/json");
    if let Some(payload) = body {
        req = req.json(&payload);
    }
    let resp = req.send().await.map_err(|e| {
        if e.is_timeout() {
            crate::tr!(
                "连接 api.cloudflare.com 超时，请检查网络或代理设置",
                "連線 api.cloudflare.com 逾時，請檢查網路或代理設定",
                "Connection to api.cloudflare.com timed out; please check your network or proxy settings"
            )
            .to_string()
        } else {
            crate::tr_fmt!(
                "无法连接 Cloudflare API: {}",
                "無法連線 Cloudflare API: {}",
                "Unable to connect to Cloudflare API: {}",
                e
            )
        }
    })?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let parsed: Value = serde_json::from_str(&text).unwrap_or_else(|_| json!({}));
    let success = parsed.get("success").and_then(Value::as_bool).unwrap_or(status.is_success());
    let result = parsed.get("result").cloned().unwrap_or(Value::Null);
    let errors = parsed
        .get("errors")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|e| {
                    let c = e.get("code").and_then(Value::as_i64).unwrap_or(0);
                    let m = e
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or_else(|| crate::tr!("未知错误", "未知錯誤", "Unknown error"))
                        .to_string();
                    (c, m)
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Ok(CfRawResp {
        status,
        success,
        result,
        errors,
    })
}

fn looks_like_global_api_key(token: &str) -> bool {
    token.len() == 37 && token.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn validate_subdomain_label(raw: &str) -> Result<String, String> {
    let label = raw.trim().to_ascii_lowercase();
    if label.is_empty() {
        return Err(crate::tr!(
            "请输入子域名前缀（例如 racoon、vault 或 sync）",
            "請輸入子網域前綴（例如 racoon、vault 或 sync）",
            "Please enter a subdomain prefix (e.g., racoon, vault, or sync)"
        )
        .to_string());
    }
    if label.len() > 63 {
        return Err(crate::tr!(
            "子域名前缀不能超过 63 个字符",
            "子網域前綴不可超過 63 個字元",
            "Subdomain prefix must not exceed 63 characters"
        )
        .to_string());
    }
    if label.starts_with('-') || label.ends_with('-') {
        return Err(crate::tr!(
            "子域名前缀不能以连字符「-」开头或结尾",
            "子網域前綴不可由連字號「-」開頭或結尾",
            "Subdomain prefix cannot start or end with a hyphen (-)"
        )
        .to_string());
    }
    if !label.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') {
        return Err(crate::tr!(
            "子域名前缀仅支持小写字母、数字和连字符「-」",
            "子網域前綴僅支援小寫字母、數字與連字號「-」",
            "Subdomain prefix may only contain lowercase letters, digits, and hyphens (-)"
        )
        .to_string());
    }
    Ok(label)
}

/// Pure read-only Cloudflare preflight diagnostics (zero cloud mutations).
/// Supports BOTH User API Tokens AND Account API Tokens (`cfat_...`) seamlessly!
pub async fn preflight_token(
    raw_token: &str,
    selected_account_id: Option<&str>,
) -> Result<CloudPreflightReport, String> {
    let token = raw_token.trim();
    if token.is_empty() {
        return Err(crate::tr!(
            "请输入 Cloudflare API 令牌",
            "請輸入 Cloudflare API 權杖",
            "Please enter your Cloudflare API token"
        )
        .to_string());
    }
    if looks_like_global_api_key(token) {
        return Ok(invalid_token_report(crate::tr!(
            "你输入的是 37 位 Global API Key，请改用更安全的专用 API 令牌（点击上方「前往 Cloudflare 生成专用令牌」一键创建）",
            "您輸入的是 37 位 Global API Key，請改用更安全的專用 API 權杖（點擊上方「前往 Cloudflare 產生專用權杖」一鍵建立）",
            "You entered a 37-character Global API Key. Please use a scoped API Token instead (click \"Generate Dedicated Token on Cloudflare\" above)"
        )));
    }

    let client = build_client()?;
    let is_account_token = token.starts_with("cfat_");

    // Step 1: Call GET /accounts first (works for BOTH User Tokens and `cfat_` Account Tokens
    // without requiring the user to manually copy an Account ID!).
    let accounts_resp = cf_json_request(&client, token, Method::GET, "/accounts?per_page=50", None).await?;

    let mut accounts: Vec<CfAccountInfo> = Vec::new();
    if accounts_resp.success {
        if let Some(arr) = accounts_resp.result.as_array() {
            for item in arr {
                let id = item.get("id").and_then(Value::as_str).unwrap_or("").trim().to_string();
                let name = item
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_else(|| {
                        crate::tr!("Cloudflare 账户", "Cloudflare 帳戶", "Cloudflare Account")
                    })
                    .trim()
                    .to_string();
                if !id.is_empty() {
                    accounts.push(CfAccountInfo { id, name });
                }
            }
        }
    }

    // Step 2: Verify token status using the appropriate endpoint.
    let mut token_kind = if is_account_token { "account" } else { "user" }.to_string();
    let mut token_expires_on: Option<String> = None;
    let mut token_active = false;
    let mut token_err_msg: Option<String> = None;

    if let Some(first_acc) = accounts.first() {
        let primary_path = if is_account_token {
            format!("/accounts/{}/tokens/verify", first_acc.id)
        } else {
            "/user/tokens/verify".to_string()
        };
        let fallback_path = if is_account_token {
            "/user/tokens/verify".to_string()
        } else {
            format!("/accounts/{}/tokens/verify", first_acc.id)
        };

        let mut verify = cf_json_request(&client, token, Method::GET, &primary_path, None).await?;
        if !verify.success {
            let alt = cf_json_request(&client, token, Method::GET, &fallback_path, None).await?;
            if alt.success {
                token_kind = if is_account_token { "user" } else { "account" }.to_string();
                verify = alt;
            }
        }
        if verify.success {
            let st = verify.result.get("status").and_then(Value::as_str).unwrap_or("active");
            token_expires_on = verify
                .result
                .get("expires_on")
                .and_then(Value::as_str)
                .map(|s| s.to_string());
            if st == "active" {
                token_active = true;
            } else {
                token_err_msg = Some(crate::tr_fmt!(
                    "该令牌当前状态为「{}」（已过期或被停用），请重新生成",
                    "此權杖目前狀態為「{}」（已過期或遭停用），請重新產生",
                    "This token's status is \"{}\" (expired or disabled); please generate a new one",
                    st
                ));
            }
        } else {
            // /accounts already succeeded, so token IS valid even if verify endpoint was restricted.
            token_active = true;
        }
    } else {
        // /accounts failed or returned empty: check /user/tokens/verify to distinguish invalid token vs missing Account Settings: Read.
        let verify = cf_json_request(&client, token, Method::GET, "/user/tokens/verify", None).await?;
        if verify.success {
            let st = verify.result.get("status").and_then(Value::as_str).unwrap_or("active");
            token_expires_on = verify
                .result
                .get("expires_on")
                .and_then(Value::as_str)
                .map(|s| s.to_string());
            if st != "active" {
                return Ok(invalid_token_report(&crate::tr_fmt!(
                    "该令牌当前状态为「{}」（已过期或已停用），请重新生成",
                    "此權杖目前狀態為「{}」（已過期或已停用），請重新產生",
                    "This token's status is \"{}\" (expired or disabled); please generate a new one",
                    st
                )));
            }
            // Valid User Token, but missing Account Settings: Read!
            let check_token = PreflightCheckItem {
                id: "token".into(),
                label: crate::tr!("令牌有效性", "權杖有效性", "Token Validity").into(),
                status: "ok".into(),
                required: true,
                detail: crate::tr!(
                    "令牌处于激活状态",
                    "權杖處於啟用狀態",
                    "Token is active"
                )
                .into(),
                missing_permission: None,
                action_url: None,
                action_label: None,
            };
            let check_account = PreflightCheckItem {
                id: "account".into(),
                label: crate::tr!("账户识别", "帳戶辨識", "Account Detection").into(),
                status: "error".into(),
                required: true,
                detail: crate::tr!(
                    "令牌有效，但无法读取你的 Cloudflare 账户列表",
                    "權杖有效，但無法讀取您的 Cloudflare 帳戶清單",
                    "Token is valid, but cannot list your Cloudflare accounts"
                )
                .into(),
                missing_permission: Some(
                    crate::tr!(
                        "账户 → 账户设置 (Account Settings) → 读取 (Read)",
                        "帳戶 → 帳戶設定 (Account Settings) → 讀取 (Read)",
                        "Account → Account Settings → Read"
                    )
                    .into(),
                ),
                action_url: Some(token_template_url()),
                action_label: Some(
                    crate::tr!(
                        "一键生成完整权限令牌 ↗",
                        "一鍵產生完整權限權杖 ↗",
                        "Generate Full-Permission Token ↗"
                    )
                    .into(),
                ),
            };
            return Ok(CloudPreflightReport {
                token_valid: true,
                token_kind: "user".into(),
                token_expires_on,
                token_error: None,
                accounts: vec![],
                selected_account_id: None,
                selected_account_name: None,
                workers_subdomain: None,
                zones: vec![],
                r2_ready: false,
                r2_not_enabled: false,
                custom_domain_ready: false,
                analytics_ready: false,
                can_deploy: false,
                checks: vec![check_token, check_account],
                existing: ExistingDeploymentInfo {
                    worker_exists: false,
                    d1_exists: false,
                    d1_id: None,
                    r2_exists: false,
                    custom_hostnames: vec![],
                    workers_dev_url: None,
                    recommended_url: None,
                },
            });
        } else {
            let msg = if accounts_resp.has_code(9109) || accounts_resp.has_code(1000) {
                crate::tr!(
                    "令牌无效、已吊销或存在字符输错（请注意区分数字 0 与大写字母 O、数字 1 与小写字母 l）",
                    "權杖無效、已撤銷或有字元輸入錯誤（請注意區分數字 0 與大寫字母 O、數字 1 與小寫字母 l）",
                    "Token is invalid, revoked, or mistyped (watch out for 0 vs O and 1 vs l)"
                )
            } else if is_account_token {
                crate::tr!(
                    "令牌无效、已过期，或缺少「账户设置 (Account Settings): 读取」权限（请确认复制完整）",
                    "權杖無效、已過期，或缺少「帳戶設定 (Account Settings): 讀取」權限（請確認完整複製）",
                    "Token is invalid, expired, or missing \"Account Settings: Read\" permission (make sure you copied it in full)"
                )
            } else {
                crate::tr!(
                    "令牌无效或已过期，请确认复制完整后重试",
                    "權杖無效或已過期，請確認完整複製後重試",
                    "Token is invalid or expired; please copy it in full and retry"
                )
            };
            return Ok(invalid_token_report(msg));
        }
    }

    if !token_active {
        return Ok(invalid_token_report(
            token_err_msg.as_deref().unwrap_or_else(|| {
                crate::tr!(
                    "令牌未处于有效状态",
                    "權杖未處於有效狀態",
                    "Token is not active"
                )
            }),
        ));
    }

    let chosen_account = selected_account_id
        .and_then(|wanted| accounts.iter().find(|a| a.id == wanted))
        .unwrap_or(&accounts[0])
        .clone();
    let aid = chosen_account.id.clone();

    // Step 3: Run 7 read-only probes in parallel (~500ms total).
    let p_scripts = format!("/accounts/{aid}/workers/scripts");
    let p_subdomain = format!("/accounts/{aid}/workers/subdomain");
    let p_domains = format!("/accounts/{aid}/workers/domains");
    let p_d1 = format!("/accounts/{aid}/d1/database?name={D1_DATABASE_NAME}");
    let p_r2 = format!("/accounts/{aid}/r2/buckets");
    let p_zones = format!("/zones?account.id={aid}&status=active&per_page=50");

    let (scripts_r, subdomain_r, domains_r, d1_r, r2_r, zones_r, analytics_r) = tokio::join!(
        cf_json_request(&client, token, Method::GET, &p_scripts, None),
        cf_json_request(&client, token, Method::GET, &p_subdomain, None),
        cf_json_request(&client, token, Method::GET, &p_domains, None),
        cf_json_request(&client, token, Method::GET, &p_d1, None),
        cf_json_request(&client, token, Method::GET, &p_r2, None),
        cf_json_request(&client, token, Method::GET, &p_zones, None),
        probe_analytics_permission(&client, token, &aid),
    );

    let scripts_resp = scripts_r?;
    let subdomain_resp = subdomain_r?;
    let domains_resp = domains_r?;
    let d1_resp = d1_r?;
    let r2_resp = r2_r?;
    let zones_resp = zones_r?;
    let analytics_ready = analytics_r.unwrap_or(false);

    let mut checks: Vec<PreflightCheckItem> = Vec::new();
    let tpl_url = token_template_url();

    // Check 1: Token & Account
    let exp_hint = token_expires_on
        .as_deref()
        .map(|s| {
            crate::tr_fmt!(
                "（有效期至 {}）",
                "（有效期限至 {}）",
                " (expires {})",
                s.split('T').next().unwrap_or(s)
            )
        })
        .unwrap_or_default();
    let kind_label = if token_kind == "account" {
        crate::tr!("账户级", "帳戶級", "Account")
    } else {
        crate::tr!("用户级", "使用者級", "User")
    };
    checks.push(PreflightCheckItem {
        id: "token".into(),
        label: crate::tr!("令牌与账户", "權杖與帳戶", "Token & Account").into(),
        status: "ok".into(),
        required: true,
        detail: crate::tr_fmt!(
            "{} · {} 令牌有效{}",
            "{} · {} 權杖有效{}",
            "{} · {} token valid{}",
            chosen_account.name,
            kind_label,
            exp_hint
        ),
        missing_permission: None,
        action_url: None,
        action_label: None,
    });

    // Check 2: Workers Scripts Edit + workers.dev subdomain + existing worker detection
    let existing_worker = scripts_resp
        .success
        .then(|| {
            scripts_resp.result.as_array().map(|arr| {
                arr.iter().any(|s| {
                    s.get("id")
                        .and_then(Value::as_str)
                        .is_some_and(|id| id == WORKER_SCRIPT_NAME)
                })
            })
        })
        .flatten()
        .unwrap_or(false);

    let workers_subdomain = if subdomain_resp.success {
        subdomain_resp
            .result
            .get("subdomain")
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    // Empirically verified: `GET /workers/subdomain` returns 403 when token only has Workers Read (missing Edit),
    // and 404 when token HAS Workers Edit but user hasn't registered a workers.dev subdomain yet!
    let workers_edit_ok = scripts_resp.success
        && (subdomain_resp.success || subdomain_resp.status == StatusCode::NOT_FOUND);

    if workers_edit_ok {
        let mut detail = if existing_worker {
            crate::tr_fmt!(
                "权限正常 · 检测到已有「{}」服务（将平滑更新，不丢数据）",
                "權限正常 · 偵測到已有「{}」服務（將平滑更新，不遺失資料）",
                "Permission OK · Existing \"{}\" service found (will update seamlessly without data loss)",
                WORKER_SCRIPT_NAME
            )
        } else {
            crate::tr!(
                "权限正常 · 将自动部署零知识同步 Worker 与在线 Web 版",
                "權限正常 · 將自動部署零知識同步 Worker 與線上 Web 版",
                "Permission OK · Will automatically deploy the zero-knowledge sync Worker and Web app"
            )
            .to_string()
        };
        if let Some(ref sub) = workers_subdomain {
            detail.push_str(&crate::tr_fmt!(
                " · 免费子域 {}.workers.dev",
                " · 免費子網域 {}.workers.dev",
                " · Free subdomain {}.workers.dev",
                sub
            ));
        }
        checks.push(PreflightCheckItem {
            id: "workers".into(),
            label: crate::tr!("Workers 脚本权限", "Workers 指令碼權限", "Workers Scripts Permission").into(),
            status: "ok".into(),
            required: true,
            detail,
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else {
        let detail = if scripts_resp.success && subdomain_resp.is_auth_denied() {
            crate::tr!(
                "当前令牌仅有 Workers 只读权限，缺少部署所需的编辑权限",
                "目前權杖僅具備 Workers 唯讀權限，缺少部署所需的編輯權限",
                "Token only has Workers Read permission; Edit permission is required to deploy"
            )
            .to_string()
        } else {
            crate::tr!(
                "无法访问 Cloudflare Workers，请补充 Workers 脚本编辑权限",
                "無法存取 Cloudflare Workers，請補充 Workers 指令碼編輯權限",
                "Cannot access Cloudflare Workers; please add Workers Scripts Edit permission"
            )
            .to_string()
        };
        checks.push(PreflightCheckItem {
            id: "workers".into(),
            label: crate::tr!("Workers 脚本权限", "Workers 指令碼權限", "Workers Scripts Permission").into(),
            status: "error".into(),
            required: true,
            detail,
            missing_permission: Some(
                crate::tr!(
                    "账户 → Workers 脚本 (Workers Scripts) → 编辑 (Edit)",
                    "帳戶 → Workers 指令碼 (Workers Scripts) → 編輯 (Edit)",
                    "Account → Workers Scripts → Edit"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(crate::tr!("重新生成令牌 ↗", "重新產生權杖 ↗", "Regenerate Token ↗").into()),
        });
    }

    // Check 3: D1 Database permission + existing DB detection
    let mut existing_d1_id: Option<String> = None;
    let d1_ok = d1_resp.success;
    if d1_ok {
        if let Some(arr) = d1_resp.result.as_array() {
            for db in arr {
                if db.get("name").and_then(Value::as_str) == Some(D1_DATABASE_NAME) {
                    existing_d1_id = db.get("uuid").and_then(Value::as_str).map(|s| s.to_string());
                    break;
                }
            }
        }
        let detail = if existing_d1_id.is_some() {
            crate::tr_fmt!(
                "权限正常 · 检测到已有「{}」同步库（将直接复用，零数据丢失）",
                "權限正常 · 偵測到已有「{}」同步庫（將直接沿用，零資料遺失）",
                "Permission OK · Existing \"{}\" database found (will reuse directly with zero data loss)",
                D1_DATABASE_NAME
            )
        } else {
            crate::tr_fmt!(
                "权限正常 · 部署时将自动创建免费 D1 数据库「{}」",
                "權限正常 · 部署時將自動建立免費 D1 資料庫「{}」",
                "Permission OK · Will create free D1 database \"{}\" during deployment",
                D1_DATABASE_NAME
            )
        };
        checks.push(PreflightCheckItem {
            id: "d1".into(),
            label: crate::tr!("D1 同步数据库", "D1 同步資料庫", "D1 Sync Database").into(),
            status: "ok".into(),
            required: true,
            detail,
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else {
        checks.push(PreflightCheckItem {
            id: "d1".into(),
            label: crate::tr!("D1 同步数据库", "D1 同步資料庫", "D1 Sync Database").into(),
            status: "error".into(),
            required: true,
            detail: crate::tr!(
                "当前令牌缺少 D1 数据库权限，无法创建或读写加密同步库",
                "目前權杖缺少 D1 資料庫權限，無法建立或讀寫加密同步庫",
                "Token is missing D1 database permission; unable to create or access the encrypted sync database"
            )
            .to_string(),
            missing_permission: Some(
                crate::tr!(
                    "账户 → D1 → 编辑 (Edit)",
                    "帳戶 → D1 → 編輯 (Edit)",
                    "Account → D1 → Edit"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(crate::tr!("重新生成令牌 ↗", "重新產生權杖 ↗", "Regenerate Token ↗").into()),
        });
    }

    // Check 4: R2 Object Storage (optional — distinguishes 10042 not enabled vs missing permission!)
    let mut existing_r2 = false;
    let mut r2_ready = false;
    let mut r2_not_enabled = false;
    if r2_resp.success {
        r2_ready = true;
        if let Some(buckets) = r2_resp.result.get("buckets").and_then(Value::as_array) {
            existing_r2 = buckets
                .iter()
                .any(|b| b.get("name").and_then(Value::as_str) == Some(R2_BUCKET_NAME));
        }
        let detail = if existing_r2 {
            crate::tr_fmt!(
                "已开通 · 检测到已有「{}」加密附件桶（将直接复用）",
                "已開通 · 偵測到已有「{}」加密附件儲存貯體（將直接沿用）",
                "Enabled · Existing \"{}\" encrypted attachment bucket found (will reuse)",
                R2_BUCKET_NAME
            )
        } else {
            crate::tr_fmt!(
                "已开通 · 部署时将自动创建免费 10GB 加密附件桶「{}」",
                "已開通 · 部署時將自動建立免費 10GB 加密附件儲存貯體「{}」",
                "Enabled · Will create free 10 GB encrypted attachment bucket \"{}\" during deployment",
                R2_BUCKET_NAME
            )
        };
        checks.push(PreflightCheckItem {
            id: "r2".into(),
            label: crate::tr!(
                "R2 加密附件存储（可选）",
                "R2 加密附件儲存（選用）",
                "R2 Encrypted Attachment Storage (Optional)"
            )
            .into(),
            status: "ok".into(),
            required: false,
            detail,
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else if r2_resp.has_code(10042)
        || r2_resp
            .first_error()
            .1
            .to_ascii_lowercase()
            .contains("enable r2")
    {
        r2_not_enabled = true;
        checks.push(PreflightCheckItem {
            id: "r2".into(),
            label: crate::tr!(
                "R2 加密附件存储（可选）",
                "R2 加密附件儲存（選用）",
                "R2 Encrypted Attachment Storage (Optional)"
            )
            .into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr!(
                "账户尚未在 Cloudflare 控制台开通 R2（10GB 免费）。可点击去开通以支持笔记图片/白板大图，或先用纯 D1 模式继续",
                "帳戶尚未在 Cloudflare 主控台開通 R2（10GB 免費）。可點擊前往開通以支援筆記圖片／白板大圖，或先以純 D1 模式繼續",
                "R2 (10 GB free) is not yet enabled on your Cloudflare account. Enable it for note/whiteboard images, or continue in D1-only mode"
            )
            .into(),
            missing_permission: None,
            action_url: Some(format!("https://dash.cloudflare.com/{aid}/r2/overview")),
            action_label: Some(crate::tr!("去开通 R2 ↗", "前往開通 R2 ↗", "Enable R2 ↗").into()),
        });
    } else {
        checks.push(PreflightCheckItem {
            id: "r2".into(),
            label: crate::tr!(
                "R2 加密附件存储（可选）",
                "R2 加密附件儲存（選用）",
                "R2 Encrypted Attachment Storage (Optional)"
            )
            .into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr!(
                "令牌未授予 R2 权限。可先用纯 D1 模式部署（支持密码库/书签/纯文字笔记），或补充权限以同步图片附件",
                "權杖未授予 R2 權限。可先以純 D1 模式部署（支援密碼庫／書籤／純文字筆記），或補充權限以同步圖片附件",
                "Token lacks R2 permission. You can deploy in D1-only mode (Vault/Bookmarks/text notes), or add R2 permission to sync image attachments"
            )
            .into(),
            missing_permission: Some(
                crate::tr!(
                    "账户 → Workers R2 存储 (Workers R2 Storage) → 编辑 (Edit)",
                    "帳戶 → Workers R2 儲存空間 (Workers R2 Storage) → 編輯 (Edit)",
                    "Account → Workers R2 Storage → Edit"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(
                crate::tr!("补充 R2 权限 ↗", "補充 R2 權限 ↗", "Add R2 Permission ↗").into(),
            ),
        });
    }

    // Check 5: Zones & Custom Domains (optional)
    let mut zones: Vec<CfZoneInfo> = Vec::new();
    if zones_resp.success {
        if let Some(arr) = zones_resp.result.as_array() {
            for z in arr {
                let id = z.get("id").and_then(Value::as_str).unwrap_or("").trim().to_string();
                let name = z.get("name").and_then(Value::as_str).unwrap_or("").trim().to_string();
                let status = z.get("status").and_then(Value::as_str).unwrap_or("active").to_string();
                if !id.is_empty() && !name.is_empty() {
                    zones.push(CfZoneInfo { id, name, status });
                }
            }
        }
    }

    let mut existing_custom_hostnames: Vec<String> = Vec::new();
    if domains_resp.success {
        if let Some(arr) = domains_resp.result.as_array() {
            for d in arr {
                if d.get("service").and_then(Value::as_str) == Some(WORKER_SCRIPT_NAME) {
                    if let Some(h) = d.get("hostname").and_then(Value::as_str) {
                        existing_custom_hostnames.push(h.to_string());
                    }
                }
            }
        }
    }

    let custom_domain_ready = zones_resp.success && !zones.is_empty() && domains_resp.success;
    if custom_domain_ready {
        let names = zones
            .iter()
            .map(|z| z.name.as_str())
            .collect::<Vec<_>>()
            .join(crate::tr!("、", "、", ", "));
        checks.push(PreflightCheckItem {
            id: "zones".into(),
            label: crate::tr!("自定义域名（可选）", "自訂網域（選用）", "Custom Domain (Optional)").into(),
            status: "ok".into(),
            required: false,
            detail: crate::tr_fmt!(
                "已发现 {} 个可用域名（{}），下一步可直接创建子域名并自动签发 SSL",
                "已發現 {} 個可用網域（{}），下一步可直接建立子網域並自動簽發 SSL",
                "Found {} available domain(s) ({}); you can create a subdomain with automatic SSL in the next step",
                zones.len(),
                names
            ),
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else if zones_resp.success && !zones.is_empty() && !domains_resp.success {
        let names = zones
            .iter()
            .map(|z| z.name.as_str())
            .collect::<Vec<_>>()
            .join(crate::tr!("、", "、", ", "));
        checks.push(PreflightCheckItem {
            id: "zones".into(),
            label: crate::tr!("自定义域名（可选）", "自訂網域（選用）", "Custom Domain (Optional)").into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr_fmt!(
                "已发现域名（{}），但令牌缺少 Workers 自定义域绑定权限，暂将使用 workers.dev",
                "已發現網域（{}），但權杖缺少 Workers 自訂網域綁定權限，將暫時使用 workers.dev",
                "Found domain(s) ({}), but token lacks Workers custom domain binding permission; will use workers.dev for now",
                names
            ),
            missing_permission: Some(
                crate::tr!(
                    "账户 → Workers 脚本: 编辑 + 区域 → Workers 路由: 编辑 + DNS: 编辑",
                    "帳戶 → Workers 指令碼: 編輯 + 區域 → Workers 路由: 編輯 + DNS: 編輯",
                    "Account → Workers Scripts: Edit + Zone → Workers Routes: Edit + DNS: Edit"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(
                crate::tr!("补充域名权限 ↗", "補充網域權限 ↗", "Add Domain Permissions ↗").into(),
            ),
        });
    } else if zones_resp.success && zones.is_empty() {
        checks.push(PreflightCheckItem {
            id: "zones".into(),
            label: crate::tr!("自定义域名（可选）", "自訂網域（選用）", "Custom Domain (Optional)").into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr!(
                "当前账户暂无已激活的托管域名，将自动使用免费 *.workers.dev 地址",
                "目前帳戶尚無已啟用的託管網域，將自動使用免費 *.workers.dev 位址",
                "No active managed domains in this account; will automatically use a free *.workers.dev address"
            )
            .into(),
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else {
        checks.push(PreflightCheckItem {
            id: "zones".into(),
            label: crate::tr!("自定义域名（可选）", "自訂網域（選用）", "Custom Domain (Optional)").into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr!(
                "令牌未授予域名列表读取权限，将使用免费 *.workers.dev；如需绑定自有域名请补充区域权限",
                "權杖未授予網域清單讀取權限，將使用免費 *.workers.dev；如需綁定自有網域請補充區域權限",
                "Token lacks Zone Read permission; will use free *.workers.dev. Add Zone permissions to bind a custom domain"
            )
            .into(),
            missing_permission: Some(
                crate::tr!(
                    "区域 → 区域 (Zone): 读取 + DNS: 编辑 + Workers 路由: 编辑",
                    "區域 → 區域 (Zone): 讀取 + DNS: 編輯 + Workers 路由: 編輯",
                    "Zone → Zone: Read + DNS: Edit + Workers Routes: Edit"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(
                crate::tr!("补充域名权限 ↗", "補充網域權限 ↗", "Add Domain Permissions ↗").into(),
            ),
        });
    }

    // Check 6: SSL & Certificates (mTLS client certificates, optional)
    if let Some(first_zone) = zones.first() {
        let mtls_path = format!(
            "/zones/{}/certificate_authorities/hostname_associations",
            first_zone.id
        );
        let mtls_ok = cf_json_request(&client, token, Method::GET, &mtls_path, None)
            .await
            .map(|r| r.success)
            .unwrap_or(false);
        if mtls_ok {
            checks.push(PreflightCheckItem {
                id: "mtls_ssl".into(),
                label: crate::tr!(
                    "设备双向证书 mTLS 权限（可选）",
                    "裝置雙向憑證 mTLS 權限（選用）",
                    "Device mTLS Certificate Permission (Optional)"
                )
                .into(),
                status: "ok".into(),
                required: false,
                detail: crate::tr!(
                    "已具备「SSL 和证书」权限，可直接开启 mTLS 双向认证并签发手机/桌面端证书",
                    "已具備「SSL 與憑證」權限，可直接開啟 mTLS 雙向驗證並簽發手機／桌面端憑證",
                    "\"SSL and Certificates\" permission is available; you can enable mTLS and issue desktop/mobile device certificates"
                )
                .into(),
                missing_permission: None,
                action_url: None,
                action_label: None,
            });
        } else {
            checks.push(PreflightCheckItem {
                id: "mtls_ssl".into(),
                label: crate::tr!(
                    "设备双向证书 mTLS 权限（可选）",
                    "裝置雙向憑證 mTLS 權限（選用）",
                    "Device mTLS Certificate Permission (Optional)"
                )
                .into(),
                status: "warn".into(),
                required: false,
                detail: crate::tr!(
                    "缺少「区域 → SSL 和证书 (SSL and Certificates) → 编辑」权限，不影响基础同步，但无法签发 mTLS 设备证书",
                    "缺少「區域 → SSL 與憑證 (SSL and Certificates) → 編輯」權限，不影響基礎同步，但無法簽發 mTLS 裝置憑證",
                    "Missing \"Zone → SSL and Certificates → Edit\" permission; core sync works normally, but mTLS device certificates cannot be issued"
                )
                .into(),
                missing_permission: Some(
                    crate::tr!(
                        "区域 → SSL 和证书 (SSL and Certificates) → 编辑 (Edit)",
                        "區域 → SSL 與憑證 (SSL and Certificates) → 編輯 (Edit)",
                        "Zone → SSL and Certificates → Edit"
                    )
                    .into(),
                ),
                action_url: Some(tpl_url.clone()),
                action_label: Some(
                    crate::tr!("补充 SSL 权限 ↗", "補充 SSL 權限 ↗", "Add SSL Permission ↗").into(),
                ),
            });
        }
    }

    // Check 7: Account Analytics Read (official account-wide usage calibration via GraphQL, optional)
    if analytics_ready {
        checks.push(PreflightCheckItem {
            id: "analytics".into(),
            label: crate::tr!(
                "官方全账号用量统计（GraphQL Analytics）",
                "官方全帳號用量統計（GraphQL Analytics）",
                "Official Account Usage Analytics (GraphQL)"
            )
            .into(),
            status: "ok".into(),
            required: false,
            detail: crate::tr!(
                "已具备「账户分析 (Account Analytics): 读取」权限，止损保护将自动对齐 Cloudflare 后台全账号真实用量",
                "已具備「帳戶分析 (Account Analytics): 讀取」權限，止損保護將自動對齊 Cloudflare 後台全帳號真實用量",
                "\"Account Analytics: Read\" permission is available; stop-loss protection will calibrate against official account-wide Cloudflare usage"
            )
            .into(),
            missing_permission: None,
            action_url: None,
            action_label: None,
        });
    } else {
        checks.push(PreflightCheckItem {
            id: "analytics".into(),
            label: crate::tr!(
                "官方全账号用量统计（GraphQL Analytics）",
                "官方全帳號用量統計（GraphQL Analytics）",
                "Official Account Usage Analytics (GraphQL)"
            )
            .into(),
            status: "warn".into(),
            required: false,
            detail: crate::tr!(
                "缺少「账户 → 账户分析 (Account Analytics) → 读取」权限，将退回仅统计本应用自身流量；建议补充以避免同账号其他项目导致 R2 超额",
                "缺少「帳戶 → 帳戶分析 (Account Analytics) → 讀取」權限，將退回僅統計本應用自身流量；建議補充以避免同帳號其他專案導致 R2 超額",
                "Missing \"Account → Account Analytics → Read\" permission; falling back to app-only counters. Recommended to avoid R2 overages from other projects in the same account"
            )
            .into(),
            missing_permission: Some(
                crate::tr!(
                    "账户 → 账户分析 (Account Analytics) → 读取 (Read)",
                    "帳戶 → 帳戶分析 (Account Analytics) → 讀取 (Read)",
                    "Account → Account Analytics → Read"
                )
                .into(),
            ),
            action_url: Some(tpl_url.clone()),
            action_label: Some(
                crate::tr!("补充统计权限 ↗", "補充統計權限 ↗", "Add Analytics Permission ↗").into(),
            ),
        });
    }

    let workers_dev_url = workers_subdomain
        .as_deref()
        .map(|sub| format!("https://{WORKER_SCRIPT_NAME}.{sub}.workers.dev"));
    let recommended_url = existing_custom_hostnames
        .first()
        .map(|h| format!("https://{h}"))
        .or_else(|| if existing_worker { workers_dev_url.clone() } else { None });

    let can_deploy = workers_edit_ok && d1_ok && (custom_domain_ready || workers_subdomain.is_some());

    // If workers & d1 are OK, neither custom domain nor workers.dev subdomain is registered yet -> inform clearly
    if workers_edit_ok && d1_ok && !custom_domain_ready && workers_subdomain.is_none() {
        checks.push(PreflightCheckItem {
            id: "subdomain_missing".into(),
            label: crate::tr!("可用访问地址", "可用存取位址", "Available Endpoint URL").into(),
            status: "error".into(),
            required: true,
            detail: crate::tr!(
                "当前既没有可用的自定义域名，也未在 Cloudflare 开通免费 workers.dev 子域，请先任选其一",
                "目前既無可用的自訂網域，也未在 Cloudflare 開通免費 workers.dev 子網域，請先擇一設定",
                "Neither a custom domain nor a free workers.dev subdomain is configured; please set up one of them first"
            )
            .into(),
            missing_permission: None,
            action_url: Some(format!("https://dash.cloudflare.com/{aid}/workers-and-pages")),
            action_label: Some(
                crate::tr!(
                    "去开通免费 workers.dev ↗",
                    "前往開通免費 workers.dev ↗",
                    "Enable Free workers.dev ↗"
                )
                .into(),
            ),
        });
    }

    Ok(CloudPreflightReport {
        token_valid: true,
        token_kind,
        token_expires_on,
        token_error: None,
        accounts,
        selected_account_id: Some(chosen_account.id),
        selected_account_name: Some(chosen_account.name),
        workers_subdomain,
        zones,
        r2_ready,
        r2_not_enabled,
        custom_domain_ready,
        analytics_ready,
        can_deploy,
        checks,
        existing: ExistingDeploymentInfo {
            worker_exists: existing_worker,
            d1_exists: existing_d1_id.is_some(),
            d1_id: existing_d1_id,
            r2_exists: existing_r2,
            custom_hostnames: existing_custom_hostnames,
            workers_dev_url,
            recommended_url,
        },
    })
}

fn invalid_token_report(msg: &str) -> CloudPreflightReport {
    CloudPreflightReport {
        token_valid: false,
        token_kind: "unknown".into(),
        token_expires_on: None,
        token_error: Some(msg.to_string()),
        accounts: vec![],
        selected_account_id: None,
        selected_account_name: None,
        workers_subdomain: None,
        zones: vec![],
        r2_ready: false,
        r2_not_enabled: false,
        custom_domain_ready: false,
        analytics_ready: false,
        can_deploy: false,
        checks: vec![PreflightCheckItem {
            id: "token".into(),
            label: crate::tr!("令牌有效性", "權杖有效性", "Token Validity").into(),
            status: "error".into(),
            required: true,
            detail: msg.to_string(),
            missing_permission: None,
            action_url: Some(token_template_url()),
            action_label: Some(
                crate::tr!(
                    "前往 Cloudflare 生成专用令牌 ↗",
                    "前往 Cloudflare 產生專用權杖 ↗",
                    "Generate Dedicated Token on Cloudflare ↗"
                )
                .into(),
            ),
        }],
        existing: ExistingDeploymentInfo {
            worker_exists: false,
            d1_exists: false,
            d1_id: None,
            r2_exists: false,
            custom_hostnames: vec![],
            workers_dev_url: None,
            recommended_url: None,
        },
    }
}

/// Checks whether `{subdomain}.{zone_name}` is free, already bound to Racoon, or occupied by another site.
pub async fn check_subdomain_availability(
    raw_token: &str,
    account_id: &str,
    zone_id: &str,
    zone_name: &str,
    subdomain: &str,
) -> Result<SubdomainCheckResult, String> {
    let label = match validate_subdomain_label(subdomain) {
        Ok(l) => l,
        Err(msg) => {
            return Ok(SubdomainCheckResult {
                fqdn: format!("{}.{zone_name}", subdomain.trim()),
                status: "invalid".into(),
                detail: msg,
                existing_record_types: vec![],
            });
        }
    };
    let fqdn = format!("{label}.{zone_name}");
    let token = raw_token.trim();
    let client = build_client()?;

    // 1. Check if already bound as a Racoon Worker Custom Domain
    let domains_resp = cf_json_request(
        &client,
        token,
        Method::GET,
        &format!("/accounts/{account_id}/workers/domains?hostname={fqdn}"),
        None,
    )
    .await?;
    if domains_resp.success {
        if let Some(arr) = domains_resp.result.as_array() {
            for d in arr {
                let h = d.get("hostname").and_then(Value::as_str).unwrap_or("");
                let svc = d.get("service").and_then(Value::as_str).unwrap_or("");
                if h.eq_ignore_ascii_case(&fqdn) {
                    if svc == WORKER_SCRIPT_NAME {
                        return Ok(SubdomainCheckResult {
                            fqdn,
                            status: "reusable".into(),
                            detail: crate::tr!(
                                "该子域名已绑定到你的 Racoon 云端服务，部署时将直接复用",
                                "此子網域已綁定至您的 Racoon 雲端服務，部署時將直接沿用",
                                "This subdomain is already bound to your Racoon Cloud service and will be reused"
                            )
                            .into(),
                            existing_record_types: vec!["WORKER".into()],
                        });
                    } else {
                        return Ok(SubdomainCheckResult {
                            fqdn,
                            status: "conflict".into(),
                            detail: crate::tr_fmt!(
                                "该子域名已被另一个 Worker「{}」占用，请换一个前缀",
                                "此子網域已被另一個 Worker「{}」佔用，請更換前綴",
                                "This subdomain is already used by another Worker \"{}\"; please choose a different prefix",
                                svc
                            ),
                            existing_record_types: vec!["WORKER".into()],
                        });
                    }
                }
            }
        }
    }

    // 2. Check existing DNS records to guarantee we NEVER overwrite user's other services!
    let dns_resp = cf_json_request(
        &client,
        token,
        Method::GET,
        &format!("/zones/{zone_id}/dns_records?name={fqdn}&per_page=20"),
        None,
    )
    .await?;
    if !dns_resp.success {
        return Ok(SubdomainCheckResult {
            fqdn,
            status: "error".into(),
            detail: crate::tr!(
                "无法查询该域名的 DNS 记录（请确认令牌包含「区域 → DNS: 读取/编辑」）",
                "無法查詢此網域的 DNS 記錄（請確認權杖包含「區域 → DNS: 讀取／編輯」）",
                "Unable to query DNS records for this domain (ensure token has \"Zone → DNS: Read/Edit\")"
            )
            .into(),
            existing_record_types: vec![],
        });
    }

    let types: Vec<String> = dns_resp
        .result
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|r| r.get("type").and_then(Value::as_str).map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    if types.is_empty() {
        Ok(SubdomainCheckResult {
            fqdn,
            status: "available".into(),
            detail: crate::tr!(
                "该子域名空闲可用，部署时将自动创建 DNS 解析并签发 HTTPS 证书",
                "此子網域空閒可用，部署時將自動建立 DNS 解析並簽發 HTTPS 憑證",
                "Subdomain is available; DNS records and HTTPS certificate will be provisioned automatically"
            )
            .into(),
            existing_record_types: vec![],
        })
    } else {
        Ok(SubdomainCheckResult {
            fqdn,
            status: "conflict".into(),
            detail: crate::tr_fmt!(
                "该子域名已存在其他解析记录（{}），为防止误覆盖现有站点，请换一个前缀",
                "此子網域已存在其他解析記錄（{}），為避免誤覆蓋現有網站，請更換前綴",
                "Subdomain already has existing DNS records ({}); choose another prefix to avoid overwriting your site",
                types.join(" / ")
            ),
            existing_record_types: types,
        })
    }
}

fn emit_step(
    app: &AppHandle,
    step: usize,
    id: &str,
    label: &str,
    status: &str,
    detail: impl Into<String>,
) {
    let _ = app.emit_all(
        EVENT_DEPLOY_PROGRESS,
        CloudDeployStepEvent {
            step,
            total: 6,
            id: id.to_string(),
            label: label.to_string(),
            status: status.to_string(),
            detail: detail.into(),
        },
    );
}

fn friendly_cf_write_error(step_name: &str, needed_perm: &str, resp: &CfRawResp) -> String {
    let (code, msg) = resp.first_error();
    if resp.is_auth_denied() || code == 10000 || code == 9109 {
        crate::tr_fmt!(
            "{}失败：权限不足（请确认令牌已授予「{}」的编辑权限，而非只读）",
            "{}失敗：權限不足（請確認權杖已授予「{}」的編輯權限，而非唯讀）",
            "{} failed: insufficient permissions (ensure your token has Edit permission for \"{}\", not Read-only)",
            step_name,
            needed_perm
        )
    } else if code == 10042 {
        crate::tr_fmt!(
            "{}失败：当前 Cloudflare 账户尚未开通 R2 存储，请先在控制台开通或改用纯 D1 模式",
            "{}失敗：目前 Cloudflare 帳戶尚未開通 R2 儲存空間，請先在主控台開通或改用純 D1 模式",
            "{} failed: R2 storage is not enabled on this Cloudflare account; enable R2 in the dashboard or switch to D1-only mode",
            step_name
        )
    } else {
        crate::tr_fmt!(
            "{}失败（{}）：{}",
            "{}失敗（{}）：{}",
            "{} failed ({}): {}",
            step_name,
            code,
            msg
        )
    }
}

fn cf_asset_hash_32(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    // Cloudflare Workers Static Assets manifest requires 32 lowercase hex characters.
    hex::encode(&digest[..16])
}

struct StaticAssetFile {
    path: String,
    mime: String,
    bytes: Vec<u8>,
    hash: String,
}

fn make_static_asset(path: &str, mime: &str, bytes: Vec<u8>) -> StaticAssetFile {
    let hash = cf_asset_hash_32(&bytes);
    StaticAssetFile {
        path: path.to_string(),
        mime: mime.to_string(),
        bytes,
        hash,
    }
}

fn collect_bundled_web_assets() -> Vec<StaticAssetFile> {
    vec![
        make_static_asset("/index.html", "text/html; charset=utf-8", WEB_SHELL_INDEX_HTML.as_bytes().to_vec()),
        make_static_asset("/app.css", "text/css; charset=utf-8", WEB_SHELL_APP_CSS.as_bytes().to_vec()),
        make_static_asset("/crypto-idb.js", "application/javascript; charset=utf-8", WEB_SHELL_CRYPTO_IDB_JS.as_bytes().to_vec()),
        make_static_asset("/ios-keyboard.js", "application/javascript; charset=utf-8", WEB_SHELL_IOS_KEYBOARD_JS.as_bytes().to_vec()),
        make_static_asset("/offline-sync.js", "application/javascript; charset=utf-8", WEB_SHELL_OFFLINE_SYNC_JS.as_bytes().to_vec()),
        make_static_asset("/bookmarks-web.js", "application/javascript; charset=utf-8", WEB_SHELL_BOOKMARKS_JS.as_bytes().to_vec()),
        make_static_asset("/vault-web.js", "application/javascript; charset=utf-8", WEB_SHELL_VAULT_JS.as_bytes().to_vec()),
        make_static_asset("/i18n.js", "application/javascript; charset=utf-8", WEB_SHELL_I18N_JS.as_bytes().to_vec()),
        make_static_asset("/app.js", "application/javascript; charset=utf-8", WEB_SHELL_APP_JS.as_bytes().to_vec()),
        make_static_asset("/manifest.webmanifest", "application/manifest+json; charset=utf-8", WEB_SHELL_MANIFEST.as_bytes().to_vec()),
        make_static_asset("/sw.js", "application/javascript; charset=utf-8", WEB_SHELL_SW_JS.as_bytes().to_vec()),
        make_static_asset("/yjs.bundle.js", "application/javascript; charset=utf-8", WEB_SHELL_YJS_BUNDLE.as_bytes().to_vec()),
        make_static_asset("/collab-core.js", "application/javascript; charset=utf-8", WEB_SHELL_COLLAB_CORE.as_bytes().to_vec()),
        make_static_asset("/whiteboard-web.js", "application/javascript; charset=utf-8", WEB_SHELL_WHITEBOARD_JS.as_bytes().to_vec()),
        make_static_asset("/monaco-md.bundle.js", "application/javascript; charset=utf-8", WEB_SHELL_MONACO_JS.to_vec()),
        make_static_asset("/monaco-md.bundle.css", "text/css; charset=utf-8", WEB_SHELL_MONACO_CSS.to_vec()),
        make_static_asset("/md-ast.bundle.js", "application/javascript; charset=utf-8", WEB_SHELL_MD_AST_JS.to_vec()),
        make_static_asset("/wysiwyg-md.bundle.js", "application/javascript; charset=utf-8", WEB_SHELL_WYSIWYG_JS.to_vec()),
        make_static_asset("/apple-touch-icon.png", "image/png", WEB_SHELL_APPLE_ICON.to_vec()),
        make_static_asset("/icon-192.png", "image/png", WEB_SHELL_ICON_192.to_vec()),
        make_static_asset("/icon-512.png", "image/png", WEB_SHELL_ICON_512.to_vec()),
    ]
}

async fn upload_static_assets(
    client: &Client,
    token: &str,
    account_id: &str,
    assets: &[StaticAssetFile],
) -> Result<String, String> {
    let mut manifest = serde_json::Map::new();
    let mut by_hash: HashMap<&str, &StaticAssetFile> = HashMap::new();
    for a in assets {
        manifest.insert(
            a.path.clone(),
            json!({
                "hash": a.hash,
                "size": a.bytes.len(),
            }),
        );
        by_hash.insert(a.hash.as_str(), a);
    }

    let session_resp = cf_json_request(
        client,
        token,
        Method::POST,
        &format!("/accounts/{account_id}/workers/scripts/{WORKER_SCRIPT_NAME}/assets-upload-session"),
        Some(json!({ "manifest": manifest })),
    )
    .await?;

    if !session_resp.success {
        return Err(friendly_cf_write_error(
            crate::tr!(
                "初始化静态资源上传会话",
                "初始化靜態資源上傳工作階段",
                "Initialize static asset upload session"
            ),
            crate::tr!(
                "Workers 脚本 (Edit)",
                "Workers 指令碼 (Edit)",
                "Workers Scripts (Edit)"
            ),
            &session_resp,
        ));
    }

    let session_jwt = session_resp
        .result
        .get("jwt")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            crate::tr!(
                "Cloudflare 未返回资源上传凭证 (jwt)",
                "Cloudflare 未回傳資源上傳憑證 (jwt)",
                "Cloudflare did not return an asset upload token (jwt)"
            )
            .to_string()
        })?
        .to_string();

    let buckets = session_resp
        .result
        .get("buckets")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    if buckets.is_empty() {
        // Cloudflare already caches every file hash — session JWT acts directly as completion_token!
        return Ok(session_jwt);
    }

    let mut completion_jwt = session_jwt.clone();
    let upload_url = format!("{CF_API_BASE}/accounts/{account_id}/workers/assets/upload?base64=true");
    for bucket in buckets {
        let Some(hashes) = bucket.as_array() else {
            continue;
        };
        let mut form = Form::new();
        let mut added = 0usize;
        for h_val in hashes {
            if let Some(h) = h_val.as_str() {
                if let Some(file) = by_hash.get(h) {
                    let b64 = base64::engine::general_purpose::STANDARD.encode(&file.bytes);
                    let part = Part::text(b64)
                        .file_name(h.to_string())
                        .mime_str(&file.mime)
                        .map_err(|e| {
                            crate::tr_fmt!(
                                "构造静态资源分片失败: {}",
                                "建構靜態資源分片失敗: {}",
                                "Failed to build static asset multipart chunk: {}",
                                e
                            )
                        })?;
                    form = form.part(h.to_string(), part);
                    added += 1;
                }
            }
        }
        if added == 0 {
            continue;
        }
        let resp = client
            .post(&upload_url)
            .bearer_auth(&session_jwt)
            .multipart(form)
            .send()
            .await
            .map_err(|e| {
                crate::tr_fmt!(
                    "上传 Web 静态资源失败: {}",
                    "上傳 Web 靜態資源失敗: {}",
                    "Failed to upload Web static assets: {}",
                    e
                )
            })?;
        let status = resp.status();
        let body_text = resp.text().await.unwrap_or_default();
        let parsed: Value = serde_json::from_str(&body_text).unwrap_or_else(|_| json!({}));
        let ok = parsed.get("success").and_then(Value::as_bool).unwrap_or(status.is_success());
        if !ok {
            return Err(crate::tr_fmt!(
                "上传 Web 静态资源失败（HTTP {}）: {}",
                "上傳 Web 靜態資源失敗（HTTP {}）: {}",
                "Failed to upload Web static assets (HTTP {}): {}",
                status.as_u16(),
                body_text
            ));
        }
        if let Some(next_jwt) = parsed.pointer("/result/jwt").and_then(Value::as_str) {
            completion_jwt = next_jwt.to_string();
        }
    }

    Ok(completion_jwt)
}

/// 6-step idempotent 1-click deployment directly via Cloudflare REST API v4.
pub async fn deploy_one_click(
    app: &AppHandle,
    req: CloudDeployRequest,
) -> Result<CloudDeployResult, String> {
    let existing_cfg = load_stored_config();
    let token = req
        .token
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            existing_cfg
                .saved_cf_token
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        })
        .ok_or_else(|| {
            crate::tr!(
                "请先输入 Cloudflare API 令牌",
                "請先輸入 Cloudflare API 權杖",
                "Please enter your Cloudflare API token first"
            )
            .to_string()
        })?;

    let aid = req.account_id.trim();
    if aid.is_empty() {
        return Err(crate::tr!(
            "缺少 Cloudflare Account ID，请先完成第一步权限检测",
            "缺少 Cloudflare Account ID，請先完成第一步權限檢測",
            "Missing Cloudflare Account ID; please complete Step 1 preflight check first"
        )
        .to_string());
    }

    let use_custom_domain = req.domain_mode == "custom";
    let custom_fqdn = if use_custom_domain {
        let zname = req
            .zone_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                crate::tr!(
                    "请先选择一个托管域名",
                    "請先選擇一個託管網域",
                    "Please select a managed domain first"
                )
                .to_string()
            })?;
        let label = validate_subdomain_label(req.subdomain.as_deref().unwrap_or("racoon"))?;
        Some(format!("{label}.{zname}"))
    } else {
        None
    };

    let client = build_client()?;

    // ========== Step 1: Create or reuse D1 database ==========
    let step1_label = crate::tr!(
        "准备 D1 加密同步库",
        "準備 D1 加密同步庫",
        "Prepare D1 Encrypted Sync Database"
    );
    emit_step(
        app,
        1,
        "d1_create",
        step1_label,
        "running",
        crate::tr!(
            "正在检查并准备 D1 数据库…",
            "正在檢查並準備 D1 資料庫…",
            "Checking and preparing D1 database…"
        ),
    );
    let list_d1 = cf_json_request(
        &client,
        &token,
        Method::GET,
        &format!("/accounts/{aid}/d1/database?name={D1_DATABASE_NAME}"),
        None,
    )
    .await?;
    if !list_d1.success {
        let msg = friendly_cf_write_error(
            crate::tr!("读取 D1 数据库", "讀取 D1 資料庫", "Read D1 database"),
            "D1",
            &list_d1,
        );
        emit_step(app, 1, "d1_create", step1_label, "error", &msg);
        return Err(msg);
    }

    let mut d1_id = list_d1
        .result
        .as_array()
        .and_then(|arr| {
            arr.iter()
                .find(|d| d.get("name").and_then(Value::as_str) == Some(D1_DATABASE_NAME))
                .and_then(|d| d.get("uuid").and_then(Value::as_str))
                .map(str::to_string)
        });

    if d1_id.is_none() {
        let created = cf_json_request(
            &client,
            &token,
            Method::POST,
            &format!("/accounts/{aid}/d1/database"),
            Some(json!({ "name": D1_DATABASE_NAME })),
        )
        .await?;
        if !created.success {
            let msg = friendly_cf_write_error(
                crate::tr!("创建 D1 数据库", "建立 D1 資料庫", "Create D1 database"),
                "D1",
                &created,
            );
            emit_step(app, 1, "d1_create", step1_label, "error", &msg);
            return Err(msg);
        }
        d1_id = created
            .result
            .get("uuid")
            .and_then(Value::as_str)
            .map(str::to_string);
    }
    let d1_id = d1_id.ok_or_else(|| {
        crate::tr!(
            "未能获取 D1 数据库 UUID",
            "未能取得 D1 資料庫 UUID",
            "Failed to obtain D1 database UUID"
        )
        .to_string()
    })?;

    // Also provision/reuse isolated D1 database for AI News Briefing (`racoon-news` -> `NEWS_DB`).
    // Completely separate from `racoon-sync`; failures here degrade gracefully without blocking core sync.
    let mut news_d1_id: Option<String> = None;
    if let Ok(list_news_d1) = cf_json_request(
        &client,
        &token,
        Method::GET,
        &format!("/accounts/{aid}/d1/database?name={NEWS_D1_DATABASE_NAME}"),
        None,
    )
    .await
    {
        if list_news_d1.success {
            news_d1_id = list_news_d1
                .result
                .as_array()
                .and_then(|arr| {
                    arr.iter()
                        .find(|d| d.get("name").and_then(Value::as_str) == Some(NEWS_D1_DATABASE_NAME))
                        .and_then(|d| d.get("uuid").and_then(Value::as_str))
                        .map(str::to_string)
                });
        }
    }
    if news_d1_id.is_none() {
        if let Ok(created_news) = cf_json_request(
            &client,
            &token,
            Method::POST,
            &format!("/accounts/{aid}/d1/database"),
            Some(json!({ "name": NEWS_D1_DATABASE_NAME })),
        )
        .await
        {
            if created_news.success {
                news_d1_id = created_news
                    .result
                    .get("uuid")
                    .and_then(Value::as_str)
                    .map(str::to_string);
            }
        }
    }

    let d1_step_detail = if news_d1_id.is_some() {
        crate::tr_fmt!(
            "D1 同步库「{}」与独立新闻库「{}」均已就绪",
            "D1 同步庫「{}」與獨立新聞庫「{}」均已就緒",
            "D1 sync database \"{}\" and isolated news database \"{}\" are ready",
            D1_DATABASE_NAME,
            NEWS_D1_DATABASE_NAME
        )
    } else {
        crate::tr_fmt!(
            "D1 数据库「{}」已就绪",
            "D1 資料庫「{}」已就緒",
            "D1 database \"{}\" is ready",
            D1_DATABASE_NAME
        )
    };
    emit_step(app, 1, "d1_create", step1_label, "done", d1_step_detail);

    // ========== Step 2: Initialize idempotent D1 schema ==========
    let step2_label = crate::tr!(
        "初始化同步数据表",
        "初始化同步資料表",
        "Initialize Sync Schema"
    );
    emit_step(
        app,
        2,
        "d1_schema",
        step2_label,
        "running",
        crate::tr!(
            "正在初始化密文同步表与索引…",
            "正在初始化密文同步表與索引…",
            "Initializing encrypted sync tables and indexes…"
        ),
    );
    for raw_stmt in D1_SCHEMA_SQL.split(';') {
        let stmt = raw_stmt
            .lines()
            .filter(|l| !l.trim_start().starts_with("--"))
            .collect::<Vec<_>>()
            .join("\n");
        let clean = stmt.trim();
        if clean.is_empty() {
            continue;
        }
        let q_resp = cf_json_request(
            &client,
            &token,
            Method::POST,
            &format!("/accounts/{aid}/d1/database/{d1_id}/query"),
            Some(json!({ "sql": format!("{clean};") })),
        )
        .await?;
        if !q_resp.success {
            let msg = friendly_cf_write_error(
                crate::tr!("初始化 D1 表结构", "初始化 D1 資料表結構", "Initialize D1 schema"),
                "D1",
                &q_resp,
            );
            emit_step(app, 2, "d1_schema", step2_label, "error", &msg);
            return Err(msg);
        }
    }
    emit_step(
        app,
        2,
        "d1_schema",
        step2_label,
        "done",
        crate::tr!(
            "密文表 sync_records 与密钥槽表已就绪",
            "密文表 sync_records 與金鑰槽表已就緒",
            "Encrypted sync_records and keyslot tables are ready"
        ),
    );

    // ========== Step 3: Create or reuse R2 bucket (optional) ==========
    let step3_label = crate::tr!(
        "准备 R2 加密附件桶",
        "準備 R2 加密附件儲存貯體",
        "Prepare R2 Encrypted Attachment Bucket"
    );
    if req.use_r2 {
        emit_step(
            app,
            3,
            "r2_bucket",
            step3_label,
            "running",
            crate::tr!(
                "正在检查并准备 R2 存储桶…",
                "正在檢查並準備 R2 儲存貯體…",
                "Checking and preparing R2 bucket…"
            ),
        );
        let r2_create = cf_json_request(
            &client,
            &token,
            Method::POST,
            &format!("/accounts/{aid}/r2/buckets"),
            Some(json!({ "name": R2_BUCKET_NAME })),
        )
        .await?;
        // 409 Conflict or error code 10004 means bucket already exists in this account — idempotent OK!
        if !r2_create.success && r2_create.status != StatusCode::CONFLICT && !r2_create.has_code(10004) {
            let msg = friendly_cf_write_error(
                crate::tr!("创建 R2 存储桶", "建立 R2 儲存貯體", "Create R2 bucket"),
                crate::tr!("Workers R2 存储", "Workers R2 儲存空間", "Workers R2 Storage"),
                &r2_create,
            );
            emit_step(app, 3, "r2_bucket", step3_label, "error", &msg);
            return Err(msg);
        }
        emit_step(
            app,
            3,
            "r2_bucket",
            step3_label,
            "done",
            crate::tr_fmt!(
                "R2 存储桶「{}」已就绪",
                "R2 儲存貯體「{}」已就緒",
                "R2 bucket \"{}\" is ready",
                R2_BUCKET_NAME
            ),
        );
    } else {
        emit_step(
            app,
            3,
            "r2_bucket",
            step3_label,
            "skipped",
            crate::tr!(
                "已选择纯 D1 模式，跳过 R2 附件桶",
                "已選擇純 D1 模式，略過 R2 附件儲存貯體",
                "D1-only mode selected; skipping R2 bucket"
            ),
        );
    }

    // ========== Step 4: Upload Web static assets via Direct Upload API ==========
    let step4_label = crate::tr!(
        "上传在线 Web 前端资源",
        "上傳線上 Web 前端資源",
        "Upload Web App Static Assets"
    );
    emit_step(
        app,
        4,
        "assets_upload",
        step4_label,
        "running",
        crate::tr!(
            "正在增量上传 Web 静态资源…",
            "正在增量上傳 Web 靜態資源…",
            "Uploading Web static assets incrementally…"
        ),
    );
    let assets = collect_bundled_web_assets();
    let completion_jwt = match upload_static_assets(&client, &token, aid, &assets).await {
        Ok(jwt) => jwt,
        Err(msg) => {
            emit_step(app, 4, "assets_upload", step4_label, "error", &msg);
            return Err(msg);
        }
    };
    emit_step(
        app,
        4,
        "assets_upload",
        step4_label,
        "done",
        crate::tr_fmt!(
            "已上传 {} 个静态文件",
            "已上傳 {} 個靜態檔案",
            "Uploaded {} static asset files",
            assets.len()
        ),
    );

    // ========== Step 5: Deploy Worker script + bindings (incl. SQLite Durable Object CollabRoom) ==========
    let step5_label = crate::tr!(
        "部署零知识同步 Worker",
        "部署零知識同步 Worker",
        "Deploy Zero-Knowledge Sync Worker"
    );
    emit_step(
        app,
        5,
        "worker_deploy",
        step5_label,
        "running",
        crate::tr!(
            "正在部署 Worker 并绑定 D1 / R2 / 实时协同房间…",
            "正在部署 Worker 並綁定 D1 / R2 / 即時協同房間…",
            "Deploying Worker and binding D1, R2, and real-time collaboration rooms…"
        ),
    );
    let bootstrap_token = if existing_cfg.bootstrap_token.len() >= 32 {
        existing_cfg.bootstrap_token.clone()
    } else {
        hex::encode(crypto::random_bytes::<32>())
    };

    const COLLAB_MIGRATION_TAG: &str = "v1_collab";

    // Detect whether this Worker already has the Durable Object migration applied
    let existing_migration_tag: Option<String> = match cf_json_request(
        &client,
        &token,
        Method::GET,
        &format!("/accounts/{aid}/workers/scripts/{WORKER_SCRIPT_NAME}/settings"),
        None,
    )
    .await
    {
        Ok(r) if r.success => r
            .result
            .get("migration_tag")
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        _ => None,
    };

    let mut bindings = vec![
        json!({ "type": "d1", "name": "DB", "id": d1_id }),
        json!({ "type": "assets", "name": "ASSETS" }),
        json!({
            "type": "durable_object_namespace",
            "name": "COLLAB_ROOM",
            "class_name": "CollabRoom"
        }),
        json!({ "type": "secret_text", "name": "BOOTSTRAP_TOKEN", "text": bootstrap_token }),
    ];
    if let Some(ref nid) = news_d1_id {
        bindings.push(json!({ "type": "d1", "name": "NEWS_DB", "id": nid }));
    }
    if req.use_r2 {
        bindings.push(json!({
            "type": "r2_bucket",
            "name": "ASSETS_BUCKET",
            "bucket_name": R2_BUCKET_NAME
        }));
    }

    let build_worker_metadata = |include_migration: bool| -> Value {
        let mut obj = json!({
            "main_module": "worker.mjs",
            "compatibility_date": "2025-10-01",
            "bindings": bindings,
            "assets": {
                "jwt": completion_jwt,
                "config": {
                    "not_found_handling": "single-page-application",
                    "run_worker_first": true
                }
            }
        });
        if include_migration {
            let mut mig = json!({
                "new_tag": COLLAB_MIGRATION_TAG,
                "new_sqlite_classes": ["CollabRoom"]
            });
            if let Some(ref old_tag) = existing_migration_tag {
                if old_tag != COLLAB_MIGRATION_TAG {
                    mig["old_tag"] = json!(old_tag);
                }
            }
            obj["migrations"] = mig;
        }
        obj
    };

    let send_worker_put = |meta: Value| {
        let client_ref = &client;
        let token_ref = &token;
        let deploy_url = format!("{CF_API_BASE}/accounts/{aid}/workers/scripts/{WORKER_SCRIPT_NAME}");
        async move {
            let form = Form::new()
                .part(
                    "metadata",
                    Part::text(meta.to_string())
                        .mime_str("application/json")
                        .map_err(|e| {
                            crate::tr_fmt!(
                                "构造 metadata 失败: {}",
                                "建構 metadata 失敗: {}",
                                "Failed to build Worker metadata part: {}",
                                e
                            )
                        })?,
                )
                .part(
                    "worker.mjs",
                    Part::text(WORKER_MJS.to_string())
                        .file_name("worker.mjs")
                        .mime_str("application/javascript+module")
                        .map_err(|e| {
                            crate::tr_fmt!(
                                "构造 Worker 模块失败: {}",
                                "建構 Worker 模組失敗: {}",
                                "Failed to build Worker module part: {}",
                                e
                            )
                        })?,
                );
            let deploy_http = client_ref
                .put(&deploy_url)
                .bearer_auth(token_ref)
                .multipart(form)
                .send()
                .await
                .map_err(|e| {
                    crate::tr_fmt!(
                        "上传 Worker 失败: {}",
                        "上傳 Worker 失敗: {}",
                        "Failed to upload Worker: {}",
                        e
                    )
                })?;
            let deploy_status = deploy_http.status();
            let deploy_body = deploy_http.text().await.unwrap_or_default();
            let deploy_val: Value = serde_json::from_str(&deploy_body).unwrap_or_else(|_| json!({}));
            let deploy_ok = deploy_val
                .get("success")
                .and_then(Value::as_bool)
                .unwrap_or(deploy_status.is_success());
            let errs: Vec<(i64, String)> = deploy_val
                .get("errors")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .map(|e| {
                            (
                                e.get("code").and_then(Value::as_i64).unwrap_or(0),
                                e.get("message")
                                    .and_then(Value::as_str)
                                    .unwrap_or_else(|| {
                                        crate::tr!("未知错误", "未知錯誤", "Unknown error")
                                    })
                                    .to_string(),
                            )
                        })
                        .collect()
                })
                .unwrap_or_default();
            Ok::<CfRawResp, String>(CfRawResp {
                status: deploy_status,
                success: deploy_ok,
                result: deploy_val.get("result").cloned().unwrap_or(Value::Null),
                errors: errs,
            })
        }
    };

    let want_migration = existing_migration_tag.as_deref() != Some(COLLAB_MIGRATION_TAG);
    let mut deploy_resp = send_worker_put(build_worker_metadata(want_migration)).await?;
    if !deploy_resp.success && want_migration {
        let (code, err_msg) = deploy_resp.first_error();
        let low = err_msg.to_ascii_lowercase();
        // If Durable Object class/migration was already applied on this script, retry cleanly without migrations block
        if code == 10079
            || code == 10064
            || low.contains("migration")
            || low.contains("already exists")
            || low.contains("new_tag")
        {
            deploy_resp = send_worker_put(build_worker_metadata(false)).await?;
        }
    }
    if !deploy_resp.success {
        let msg = friendly_cf_write_error(
            crate::tr!("部署 Worker", "部署 Worker", "Deploy Worker"),
            crate::tr!("Workers 脚本", "Workers 指令碼", "Workers Scripts"),
            &deploy_resp,
        );
        emit_step(app, 5, "worker_deploy", step5_label, "error", &msg);
        return Err(msg);
    }

    // Enable workers.dev subdomain route if deploying in workers_dev mode.
    if !use_custom_domain {
        let _ = cf_json_request(
            &client,
            &token,
            Method::POST,
            &format!("/accounts/{aid}/workers/scripts/{WORKER_SCRIPT_NAME}/subdomain"),
            Some(json!({ "enabled": true })),
        )
        .await;
    }

    // Register daily R2 encrypted snapshot Cron Trigger (19:15 UTC = 03:15 Beijing Time daily).
    // Best-effort: even if an older API token lacks schedule scope, Worker also has a lazy daily trigger on push.
    if req.use_r2 {
        let _ = cf_json_request(
            &client,
            &token,
            Method::PUT,
            &format!("/accounts/{aid}/workers/scripts/{WORKER_SCRIPT_NAME}/schedules"),
            Some(json!([{ "cron": "15 19 * * *" }])),
        )
        .await;
    }

    emit_step(
        app,
        5,
        "worker_deploy",
        step5_label,
        "done",
        crate::tr_fmt!(
            "Worker「{}」部署成功",
            "Worker「{}」部署成功",
            "Worker \"{}\" deployed successfully",
            WORKER_SCRIPT_NAME
        ),
    );

    // ========== Step 6: Bind custom subdomain (if selected) & verify health ==========
    let step6_bind_label = crate::tr!(
        "绑定子域名并验证连通",
        "綁定子網域並驗證連線",
        "Bind Subdomain & Verify Health"
    );
    let step6_verify_label = crate::tr!(
        "验证云端节点连通性",
        "驗證雲端節點連線",
        "Verify Cloud Endpoint Health"
    );
    let endpoint_url = if let Some(ref fqdn) = custom_fqdn {
        emit_step(
            app,
            6,
            "domain_and_health",
            step6_bind_label,
            "running",
            crate::tr_fmt!(
                "正在创建子域名 {} 并签发 HTTPS 证书…",
                "正在建立子網域 {} 並簽發 HTTPS 憑證…",
                "Provisioning subdomain {} and issuing HTTPS certificate…",
                fqdn
            ),
        );
        let zone_id = req
            .zone_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                crate::tr!("缺少域名 Zone ID", "缺少網域 Zone ID", "Missing domain Zone ID")
                    .to_string()
            })?;
        let dom_resp = cf_json_request(
            &client,
            &token,
            Method::PUT,
            &format!("/accounts/{aid}/workers/domains"),
            Some(json!({
                "account_id": aid,
                "zone_id": zone_id,
                "hostname": fqdn,
                "service": WORKER_SCRIPT_NAME,
                "environment": "production"
            })),
        )
        .await?;
        if !dom_resp.success {
            let msg = friendly_cf_write_error(
                crate::tr!("绑定自定义子域名", "綁定自訂子網域", "Bind custom subdomain"),
                crate::tr!(
                    "Workers 脚本 + Workers 路由 + DNS",
                    "Workers 指令碼 + Workers 路由 + DNS",
                    "Workers Scripts + Workers Routes + DNS"
                ),
                &dom_resp,
            );
            emit_step(app, 6, "domain_and_health", step6_bind_label, "error", &msg);
            return Err(msg);
        }
        format!("https://{fqdn}")
    } else {
        emit_step(
            app,
            6,
            "domain_and_health",
            step6_verify_label,
            "running",
            crate::tr!(
                "正在检测 workers.dev 健康接口…",
                "正在檢測 workers.dev 健康端點…",
                "Checking workers.dev health endpoint…"
            ),
        );
        let sub = req
            .workers_subdomain
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                crate::tr!(
                    "缺少 workers.dev 子域名称",
                    "缺少 workers.dev 子網域名稱",
                    "Missing workers.dev subdomain name"
                )
                .to_string()
            })?;
        format!("https://{WORKER_SCRIPT_NAME}.{sub}.workers.dev")
    };

    // IMPORTANT: For freshly created custom subdomains, wait until Cloudflare's authoritative DoH
    // (1.1.1.1) returns an A record BEFORE probing `https://{fqdn}`!
    // Otherwise an eager request at t=0s can poison the user's local/VPS DNS resolver with a
    // 30-minute NXDOMAIN negative cache (Cloudflare SOA negative TTL = 1800s).
    if let Some(ref fqdn) = custom_fqdn {
        emit_step(
            app,
            6,
            "domain_and_health",
            step6_bind_label,
            "running",
            crate::tr_fmt!(
                "正在等待 {} 全球 DNS 生效（避免触发本地 DNS 负缓存）…",
                "正在等待 {} 全球 DNS 生效（避免觸發本機 DNS 負快取）…",
                "Waiting for {} global DNS propagation (to avoid local negative DNS caching)…",
                fqdn
            ),
        );
        wait_for_cf_doh_record(&client, fqdn).await;
        tokio::time::sleep(Duration::from_millis(1800)).await;
    }

    // Poll /api/health up to 6 times once DNS is confirmed live.
    let mut health_ok = false;
    let mut health_note = String::new();
    for attempt in 0..6 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(1600)).await;
        }
        if let Ok(report) = check_endpoint_health(&endpoint_url).await {
            if report.ok {
                health_ok = true;
                let storage_mode = if report.has_r2 {
                    "D1 + R2"
                } else {
                    crate::tr!("纯 D1", "純 D1", "D1-only")
                };
                health_note = crate::tr_fmt!(
                    "节点连通正常（v{}，{}）",
                    "節點連線正常（v{}，{}）",
                    "Endpoint healthy (v{}, {})",
                    report.version.as_deref().unwrap_or(BUNDLED_CLOUD_VERSION),
                    storage_mode
                );
                break;
            }
        }
    }
    if !health_ok {
        health_note = crate::tr!(
            "已部署成功！新子域名的全球 HTTPS 证书正在签发，通常 15–30 秒内生效，可稍后点击测试连接",
            "已部署成功！新子網域的全球 HTTPS 憑證正在簽發，通常 15–30 秒內生效，可稍後點擊測試連線",
            "Deployed successfully! Global HTTPS certificate for the new subdomain is being issued (typically ready within 15–30 seconds); test the connection shortly"
        )
        .to_string();
    }

    let mut stored = existing_cfg;
    stored.enabled = true;
    stored.endpoint_url = endpoint_url.clone();
    stored.account_id = aid.to_string();
    stored.account_name = req.account_name;
    stored.worker_name = WORKER_SCRIPT_NAME.to_string();
    stored.d1_database_id = d1_id.clone();
    stored.d1_database_name = D1_DATABASE_NAME.to_string();
    stored.news_d1_database_id = news_d1_id.unwrap_or_default();
    stored.r2_enabled = req.use_r2;
    stored.r2_bucket_name = if req.use_r2 {
        R2_BUCKET_NAME.to_string()
    } else {
        String::new()
    };
    stored.custom_domain = custom_fqdn;
    stored.zone_id = if use_custom_domain { req.zone_id } else { None };
    stored.zone_name = if use_custom_domain { req.zone_name } else { None };
    stored.bootstrap_token = bootstrap_token;
    stored.saved_cf_token = if req.save_token { Some(token) } else { None };
    stored.deployed_version = BUNDLED_CLOUD_VERSION.to_string();
    stored.last_deployed_at = Some(create_timestamp());
    save_stored_config(&stored)?;

    emit_step(app, 6, "domain_and_health", step6_bind_label, "done", &health_note);

    Ok(CloudDeployResult {
        endpoint_url,
        worker_name: WORKER_SCRIPT_NAME.to_string(),
        d1_database_id: d1_id,
        r2_enabled: req.use_r2,
        health_ok,
        health_note,
        status: super::get_public_status(),
    })
}

async fn wait_for_cf_doh_record(client: &Client, fqdn: &str) {
    let encoded: String = form_urlencoded::byte_serialize(fqdn.as_bytes()).collect();
    let url = format!("https://1.1.1.1/dns-query?name={encoded}&type=A");
    for attempt in 0..8 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(1200)).await;
        }
        let Ok(resp) = client
            .get(&url)
            .header("Accept", "application/dns-json")
            .timeout(Duration::from_secs(6))
            .send()
            .await
        else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(text) = resp.text().await else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let has_answer = val
            .get("Answer")
            .and_then(Value::as_array)
            .is_some_and(|arr| !arr.is_empty());
        if has_answer {
            return;
        }
    }
}

pub async fn check_endpoint_health(endpoint_url: &str) -> Result<CloudHealthReport, String> {
    let base = endpoint_url.trim().trim_end_matches('/');
    #[cfg(not(test))]
    if !base.starts_with("https://") {
        return Err(crate::tr!(
            "请输入以 https:// 开头的有效云端地址",
            "請輸入以 https:// 開頭的有效雲端位址",
            "Please enter a valid cloud URL starting with https://"
        )
        .to_string());
    }
    #[cfg(test)]
    if !base.starts_with("https://") && !base.starts_with("http://") {
        return Err(crate::tr!(
            "请输入以 https:// 开头的有效云端地址",
            "請輸入以 https:// 開頭的有效雲端位址",
            "Please enter a valid cloud URL starting with https://"
        )
        .to_string());
    }
    let stored = load_stored_config();
    let is_configured_node = stored.endpoint_url.trim().trim_end_matches('/') == base;
    // Attach the desktop mTLS client certificate when probing our configured node so strict mTLS gate allows /api/health.
    let client = if is_configured_node {
        super::mtls::build_cloud_http_client(10, &super::desktop_client_identity().user_agent)?
    } else {
        build_client()?
    };
    let mut req = client
        .get(format!("{base}/api/health"))
        .timeout(Duration::from_secs(10));
    // Send credentials if this endpoint matches our configured node so stealth /api/health returns full diagnostics.
    if is_configured_node {
        if !stored.sync_auth_proof_hex.trim().is_empty() {
            req = req.header("Authorization", format!("Bearer {}", stored.sync_auth_proof_hex.trim()));
        } else if !stored.bootstrap_token.trim().is_empty() {
            req = req.header("X-Bootstrap-Token", stored.bootstrap_token.trim());
        }
    }
    let resp = req.send().await.map_err(|e| {
        crate::tr_fmt!(
            "无法连接到 {}: {}",
            "無法連線至 {}: {}",
            "Unable to connect to {}: {}",
            base,
            e
        )
    })?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let val: Value = serde_json::from_str(&text).unwrap_or_else(|_| json!({}));
    let is_legacy = val.get("service").and_then(Value::as_str) == Some("racoon-cloud");
    let is_stealth = val.get("initialized").and_then(Value::as_bool).is_some();
    let ok = status.is_success()
        && val.get("ok").and_then(Value::as_bool) == Some(true)
        && (is_legacy || is_stealth);
    if !ok {
        let server_err = val
            .get("error")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let message = if let Some(detail) = server_err {
            crate::tr_fmt!(
                "连接校验失败（HTTP {}）：{}",
                "連線驗證失敗（HTTP {}）：{}",
                "Connection check failed (HTTP {}): {}",
                status.as_u16(),
                detail
            )
        } else {
            crate::tr_fmt!(
                "该地址未返回 Racoon Cloud 健康响应（HTTP {}）",
                "此位址未回傳 Racoon Cloud 健康回應（HTTP {}）",
                "Endpoint did not return a valid Racoon Cloud health response (HTTP {})",
                status.as_u16()
            )
        };
        return Ok(CloudHealthReport {
            ok: false,
            endpoint_url: base.to_string(),
            version: None,
            has_r2: false,
            news_enabled: false,
            initialized: false,
            latest_rev: 0,
            message,
        });
    }
    Ok(CloudHealthReport {
        ok: true,
        endpoint_url: base.to_string(),
        version: val.get("version").and_then(Value::as_str).map(str::to_string),
        has_r2: val.get("has_r2").and_then(Value::as_bool).unwrap_or(false),
        news_enabled: val.get("news_enabled").and_then(Value::as_bool).unwrap_or(false),
        initialized: val.get("initialized").and_then(Value::as_bool).unwrap_or(false),
        latest_rev: val.get("latest_rev").and_then(Value::as_u64).unwrap_or(0),
        message: crate::tr!(
            "云端节点连接正常",
            "雲端節點連線正常",
            "Cloud endpoint connected"
        )
        .to_string(),
    })
}

/// Connects this Mac directly to an already-deployed Racoon Cloud endpoint (e.g. second Mac or reinstall).
pub async fn connect_existing_endpoint(
    endpoint_url: &str,
    account_id: Option<String>,
    account_name: Option<String>,
    token_to_save: Option<String>,
) -> Result<CloudSyncPublicStatus, String> {
    let report = check_endpoint_health(endpoint_url).await?;
    if !report.ok {
        return Err(report.message);
    }
    let mut cfg = load_stored_config();
    cfg.enabled = true;
    cfg.endpoint_url = report.endpoint_url.clone();
    if let Some(aid) = account_id.filter(|s| !s.trim().is_empty()) {
        cfg.account_id = aid;
    }
    if let Some(aname) = account_name.filter(|s| !s.trim().is_empty()) {
        cfg.account_name = aname;
    }
    cfg.worker_name = WORKER_SCRIPT_NAME.to_string();
    cfg.r2_enabled = report.has_r2;
    cfg.deployed_version = report.version.unwrap_or_else(|| BUNDLED_CLOUD_VERSION.to_string());
    if let Some(tok) = token_to_save.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        cfg.saved_cf_token = Some(tok);
    }
    save_stored_config(&cfg)?;
    Ok(super::get_public_status())
}

/// Official account-wide Cloudflare Free-Tier usage metrics fetched via GraphQL Analytics API.
/// Only the macOS desktop holds the Cloudflare API Token; these pure numbers are posted to
/// the Worker's `/api/quota/calibrate` endpoint so edge stop-loss enforces account-wide totals
/// without ever storing the Cloudflare Management Token on the Worker.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OfficialAccountUsage {
    pub workers_daily_requests: Option<u64>,
    pub d1_daily_rows_written: Option<u64>,
    pub d1_daily_rows_read: Option<u64>,
    pub d1_storage_bytes: Option<u64>,
    pub r2_storage_bytes: Option<u64>,
    pub r2_monthly_class_a: Option<u64>,
    pub r2_monthly_class_b: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OfficialUsageError {
    PermissionDenied(String),
    Transport(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum R2OpClass {
    ClassA,
    ClassB,
    Free,
}

fn classify_r2_action_type(action_type: &str) -> R2OpClass {
    let a = action_type.trim();
    if a.is_empty() {
        return R2OpClass::Free;
    }
    if a.starts_with("Delete") || a.starts_with("Abort") {
        return R2OpClass::Free;
    }
    if a.starts_with("Get")
        || a.starts_with("Head")
        || a == "UsageSummary"
        || a == "ReportUsageSummary"
    {
        return R2OpClass::ClassB;
    }
    if a.starts_with("Put")
        || a.starts_with("List")
        || a.starts_with("Create")
        || a.starts_with("Copy")
        || a.starts_with("Upload")
        || a.starts_with("Complete")
        || a.starts_with("Lifecycle")
    {
        return R2OpClass::ClassA;
    }
    // Conservative fallback for unknown state-mutating actions
    R2OpClass::ClassA
}

fn graphql_has_auth_error(val: &Value) -> Option<String> {
    let errors = val.get("errors").and_then(Value::as_array)?;
    for err in errors {
        let msg = err
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let lower = msg.to_ascii_lowercase();
        let code = err
            .pointer("/extensions/code")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_ascii_lowercase();
        if code.contains("auth")
            || code.contains("forbidden")
            || lower.contains("not authorized")
            || lower.contains("does not have permission")
            || lower.contains("unauthorized")
            || lower.contains("forbidden")
            || lower.contains("authentication")
        {
            return Some(if msg.is_empty() {
                crate::tr!(
                    "缺少 Account Analytics:Read 权限",
                    "缺少 Account Analytics:Read 權限",
                    "Missing Account Analytics:Read permission"
                )
                .to_string()
            } else {
                msg.to_string()
            });
        }
    }
    None
}

async fn probe_analytics_permission(
    client: &Client,
    token: &str,
    account_id: &str,
) -> Result<bool, String> {
    let since = (chrono::Utc::now() - chrono::Duration::hours(24))
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string();
    let query = r#"query ProbeAnalytics($aid: String!, $since: Time!) {
      viewer {
        accounts(filter: { accountTag: $aid }) {
          workersInvocationsAdaptive(limit: 1, filter: { datetime_geq: $since }) {
            sum { requests }
          }
        }
      }
    }"#;
    let resp = client
        .post(format!("{CF_API_BASE}/graphql"))
        .bearer_auth(token)
        .json(&json!({
            "query": query,
            "variables": { "aid": account_id, "since": since }
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let st = resp.status();
    if st == StatusCode::UNAUTHORIZED || st == StatusCode::FORBIDDEN {
        return Ok(false);
    }
    if !st.is_success() {
        return Ok(false);
    }
    let val: Value = resp.json().await.unwrap_or(Value::Null);
    if graphql_has_auth_error(&val).is_some() {
        return Ok(false);
    }
    let has_accounts = val
        .pointer("/data/viewer/accounts")
        .and_then(Value::as_array)
        .map(|a| !a.is_empty())
        .unwrap_or(false);
    let has_errors = val
        .get("errors")
        .and_then(Value::as_array)
        .map(|e| !e.is_empty())
        .unwrap_or(false);
    Ok(has_accounts && !has_errors)
}

fn parse_official_account_usage_graphql(
    val: &Value,
    preferred_d1_id: Option<&str>,
) -> Result<OfficialAccountUsage, OfficialUsageError> {
    if let Some(auth_msg) = graphql_has_auth_error(val) {
        return Err(OfficialUsageError::PermissionDenied(auth_msg));
    }
    let Some(account) = val
        .pointer("/data/viewer/accounts/0")
        .filter(|v| v.is_object())
    else {
        let err_msg = val
            .pointer("/errors/0/message")
            .and_then(Value::as_str)
            .unwrap_or_else(|| {
                crate::tr!(
                    "Cloudflare GraphQL 未返回账户用量数据",
                    "Cloudflare GraphQL 未回傳帳戶用量資料",
                    "Cloudflare GraphQL did not return account usage data"
                )
            });
        return Err(OfficialUsageError::Transport(err_msg.to_string()));
    };

    let mut out = OfficialAccountUsage::default();

    // 1. Workers daily requests (sum across all scripts in account for UTC day)
    if let Some(arr) = account
        .get("workersInvocationsAdaptive")
        .and_then(Value::as_array)
    {
        let mut total = 0u64;
        for row in arr {
            total = total.saturating_add(
                row.pointer("/sum/requests")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            );
        }
        out.workers_daily_requests = Some(total);
    }

    // 2. D1 daily rows read & written (sum across all D1 DBs in account for UTC day)
    if let Some(arr) = account
        .get("d1AnalyticsAdaptiveGroups")
        .and_then(Value::as_array)
    {
        let mut read_total = 0u64;
        let mut write_total = 0u64;
        for row in arr {
            read_total = read_total.saturating_add(
                row.pointer("/sum/rowsRead")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            );
            write_total = write_total.saturating_add(
                row.pointer("/sum/rowsWritten")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            );
        }
        out.d1_daily_rows_read = Some(read_total);
        out.d1_daily_rows_written = Some(write_total);
    }

    // 3. D1 single-DB storage bytes (LATEST timestamp per DB, prefer Racoon's DB id, else max single DB)
    if let Some(arr) = account
        .get("d1StorageAdaptiveGroups")
        .and_then(Value::as_array)
    {
        // Track (latest_datetime, size_bytes) per databaseId so we use CURRENT size, not 48h peak
        let mut latest_per_db: HashMap<String, (String, u64)> = HashMap::new();
        for row in arr {
            let db_id = row
                .pointer("/dimensions/databaseId")
                .and_then(Value::as_str)
                .unwrap_or("_default")
                .to_string();
            let dt = row
                .pointer("/dimensions/datetime")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let sz = row
                .pointer("/max/databaseSizeBytes")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            match latest_per_db.get(&db_id) {
                Some((cur_dt, _)) if !dt.is_empty() && dt.as_str() < cur_dt.as_str() => {}
                Some((cur_dt, cur_sz)) if dt == *cur_dt => {
                    latest_per_db.insert(db_id, (dt, (*cur_sz).max(sz)));
                }
                _ => {
                    latest_per_db.insert(db_id, (dt, sz));
                }
            }
        }
        let matched_size = preferred_d1_id
            .filter(|s| !s.is_empty())
            .and_then(|want| latest_per_db.get(want).map(|(_, sz)| *sz));
        let max_size = latest_per_db.values().map(|(_, sz)| *sz).max();
        out.d1_storage_bytes = matched_size.or(max_size);
    }

    // 4. R2 storage bytes: take LATEST timestamp per bucket (NOT 48h historical peak!), then sum ALL buckets
    if let Some(arr) = account
        .get("r2StorageAdaptiveGroups")
        .and_then(Value::as_array)
    {
        let mut latest_per_bucket: HashMap<String, (String, u64)> = HashMap::new();
        for row in arr {
            let bucket = row
                .pointer("/dimensions/bucketName")
                .and_then(Value::as_str)
                .unwrap_or("_default")
                .to_string();
            let dt = row
                .pointer("/dimensions/datetime")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let payload = row
                .pointer("/max/payloadSize")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let meta = row
                .pointer("/max/metadataSize")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let total = payload.saturating_add(meta);
            match latest_per_bucket.get(&bucket) {
                Some((cur_dt, _)) if !dt.is_empty() && dt.as_str() < cur_dt.as_str() => {}
                Some((cur_dt, cur_sz)) if dt == *cur_dt => {
                    latest_per_bucket.insert(bucket, (dt, (*cur_sz).max(total)));
                }
                _ => {
                    latest_per_bucket.insert(bucket, (dt, total));
                }
            }
        }
        if !latest_per_bucket.is_empty() {
            let sum_all: u64 = latest_per_bucket
                .values()
                .map(|(_, sz)| *sz)
                .fold(0u64, u64::saturating_add);
            out.r2_storage_bytes = Some(sum_all);
        }
    }

    // 5. R2 monthly Class A & Class B operations across ALL buckets in account
    if let Some(arr) = account
        .get("r2OperationsAdaptiveGroups")
        .and_then(Value::as_array)
    {
        let mut class_a = 0u64;
        let mut class_b = 0u64;
        for row in arr {
            let action = row
                .pointer("/dimensions/actionType")
                .and_then(Value::as_str)
                .unwrap_or("");
            let reqs = row
                .pointer("/sum/requests")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            match classify_r2_action_type(action) {
                R2OpClass::ClassA => class_a = class_a.saturating_add(reqs),
                R2OpClass::ClassB => class_b = class_b.saturating_add(reqs),
                R2OpClass::Free => {}
            }
        }
        out.r2_monthly_class_a = Some(class_a);
        out.r2_monthly_class_b = Some(class_b);
    }

    Ok(out)
}

/// Queries all 7 Cloudflare Free-Tier account-wide usage metrics in a SINGLE GraphQL POST request.
pub async fn fetch_official_account_usage(
    token: &str,
    account_id: &str,
    preferred_d1_id: Option<&str>,
) -> Result<OfficialAccountUsage, OfficialUsageError> {
    let tok = token.trim();
    let aid = account_id.trim();
    if tok.is_empty() || aid.is_empty() {
        return Err(OfficialUsageError::Transport(
            crate::tr!(
                "缺少 Cloudflare 令牌或账户 ID",
                "缺少 Cloudflare 權杖或帳戶 ID",
                "Missing Cloudflare token or Account ID"
            )
            .to_string(),
        ));
    }

    let now = chrono::Utc::now();
    let now_iso = now.format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let day_start = now.format("%Y-%m-%dT00:00:00Z").to_string();
    let month_start = now.format("%Y-%m-01T00:00:00Z").to_string();
    let storage_since = (now - chrono::Duration::hours(48))
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string();

    let query = r#"query AccountQuotaCalibration(
      $aid: String!,
      $dayStart: Time!,
      $monthStart: Time!,
      $storageSince: Time!,
      $now: Time!
    ) {
      viewer {
        accounts(filter: { accountTag: $aid }) {
          workersInvocationsAdaptive(
            limit: 1000
            filter: { datetime_geq: $dayStart, datetime_leq: $now }
          ) {
            sum { requests }
          }
          d1AnalyticsAdaptiveGroups(
            limit: 1000
            filter: { datetime_geq: $dayStart, datetime_leq: $now }
          ) {
            sum { rowsRead rowsWritten }
          }
          d1StorageAdaptiveGroups(
            limit: 100
            orderBy: [datetime_DESC]
            filter: { datetime_geq: $storageSince, datetime_leq: $now }
          ) {
            dimensions { databaseId datetime }
            max { databaseSizeBytes }
          }
          r2StorageAdaptiveGroups(
            limit: 200
            orderBy: [datetime_DESC]
            filter: { datetime_geq: $storageSince, datetime_leq: $now }
          ) {
            dimensions { bucketName datetime }
            max { payloadSize metadataSize }
          }
          r2OperationsAdaptiveGroups(
            limit: 1000
            filter: { datetime_geq: $monthStart, datetime_leq: $now }
          ) {
            dimensions { actionType }
            sum { requests }
          }
        }
      }
    }"#;

    let client = build_client().map_err(OfficialUsageError::Transport)?;
    let resp = client
        .post(format!("{CF_API_BASE}/graphql"))
        .bearer_auth(tok)
        .json(&json!({
            "query": query,
            "variables": {
                "aid": aid,
                "dayStart": day_start,
                "monthStart": month_start,
                "storageSince": storage_since,
                "now": now_iso
            }
        }))
        .send()
        .await
        .map_err(|e| {
            OfficialUsageError::Transport(crate::tr_fmt!(
                "请求 Cloudflare GraphQL 失败: {}",
                "請求 Cloudflare GraphQL 失敗: {}",
                "Cloudflare GraphQL request failed: {}",
                e
            ))
        })?;

    let st = resp.status();
    if st == StatusCode::UNAUTHORIZED || st == StatusCode::FORBIDDEN {
        return Err(OfficialUsageError::PermissionDenied(
            crate::tr!(
                "当前令牌缺少 Account Analytics:Read 权限",
                "目前權杖缺少 Account Analytics:Read 權限",
                "Token is missing Account Analytics:Read permission"
            )
            .to_string(),
        ));
    }
    let val: Value = resp.json().await.map_err(|e| {
        OfficialUsageError::Transport(crate::tr_fmt!(
            "解析 GraphQL 响应失败: {}",
            "解析 GraphQL 回應失敗: {}",
            "Failed to parse GraphQL response: {}",
            e
        ))
    })?;
    if !st.is_success() {
        if let Some(auth_msg) = graphql_has_auth_error(&val) {
            return Err(OfficialUsageError::PermissionDenied(auth_msg));
        }
        return Err(OfficialUsageError::Transport(crate::tr_fmt!(
            "Cloudflare GraphQL 返回 HTTP {}",
            "Cloudflare GraphQL 回傳 HTTP {}",
            "Cloudflare GraphQL returned HTTP {}",
            st.as_u16()
        )));
    }

    parse_official_account_usage_graphql(&val, preferred_d1_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_subdomain_labels_strictly() {
        assert_eq!(validate_subdomain_label("Racoon").unwrap(), "racoon");
        assert_eq!(validate_subdomain_label("my-vault-01").unwrap(), "my-vault-01");
        assert!(validate_subdomain_label("").is_err());
        assert!(validate_subdomain_label("-bad").is_err());
        assert!(validate_subdomain_label("bad-").is_err());
        assert!(validate_subdomain_label("a.b").is_err());
        assert!(validate_subdomain_label("bad_name").is_err());
    }

    #[test]
    fn asset_hash_is_32_hex_chars() {
        let h = cf_asset_hash_32(b"hello racoon");
        assert_eq!(h.len(), 32);
        assert!(h.bytes().all(|b| b.is_ascii_hexdigit()));
    }

    #[test]
    fn template_url_contains_verified_permission_keys() {
        let u = token_template_url();
        assert!(u.starts_with("https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys="));
        assert!(u.contains("workers_scripts"));
        assert!(u.contains("workers_r2"));
        assert!(u.contains("workers_routes"));
        assert!(u.contains("account_settings"));
        assert!(u.contains("account_analytics"));
        assert!(u.contains("d1"));
        assert!(u.contains("dns"));
    }

    #[test]
    fn parses_official_graphql_account_usage_and_classifies_r2_ops() {
        assert_eq!(classify_r2_action_type("PutObject"), R2OpClass::ClassA);
        assert_eq!(classify_r2_action_type("ListObjectsV2"), R2OpClass::ClassA);
        assert_eq!(classify_r2_action_type("GetObject"), R2OpClass::ClassB);
        assert_eq!(classify_r2_action_type("HeadObject"), R2OpClass::ClassB);
        assert_eq!(classify_r2_action_type("DeleteObject"), R2OpClass::Free);

        let sample = json!({
            "data": {
                "viewer": {
                    "accounts": [{
                        "workersInvocationsAdaptive": [
                            { "sum": { "requests": 120 } },
                            { "sum": { "requests": 30 } }
                        ],
                        "d1AnalyticsAdaptiveGroups": [
                            { "sum": { "rowsRead": 4500, "rowsWritten": 320 } }
                        ],
                        "d1StorageAdaptiveGroups": [
                            { "dimensions": { "databaseId": "other-db", "datetime": "2026-12-10T06:00:00Z" }, "max": { "databaseSizeBytes": 9000000 } },
                            { "dimensions": { "databaseId": "racoon-db", "datetime": "2026-12-09T01:00:00Z" }, "max": { "databaseSizeBytes": 8800000 } },
                            { "dimensions": { "databaseId": "racoon-db", "datetime": "2026-12-10T06:00:00Z" }, "max": { "databaseSizeBytes": 3300000 } }
                        ],
                        "r2StorageAdaptiveGroups": [
                            { "dimensions": { "bucketName": "racoon-sync-assets", "datetime": "2026-12-09T01:00:00Z" }, "max": { "payloadSize": 540000000, "metadataSize": 5000 } },
                            { "dimensions": { "bucketName": "racoon-sync-assets", "datetime": "2026-12-10T06:00:00Z" }, "max": { "payloadSize": 100000, "metadataSize": 5000 } },
                            { "dimensions": { "bucketName": "other-project-bucket", "datetime": "2026-12-10T06:00:00Z" }, "max": { "payloadSize": 2000000, "metadataSize": 1000 } }
                        ],
                        "r2OperationsAdaptiveGroups": [
                            { "dimensions": { "actionType": "PutObject" }, "sum": { "requests": 150 } },
                            { "dimensions": { "actionType": "ListObjectsV2" }, "sum": { "requests": 50 } },
                            { "dimensions": { "actionType": "GetObject" }, "sum": { "requests": 800 } },
                            { "dimensions": { "actionType": "DeleteObject" }, "sum": { "requests": 999 } }
                        ]
                    }]
                }
            }
        });
        let usage = parse_official_account_usage_graphql(&sample, Some("racoon-db")).unwrap();
        assert_eq!(usage.workers_daily_requests, Some(150));
        assert_eq!(usage.d1_daily_rows_read, Some(4500));
        assert_eq!(usage.d1_daily_rows_written, Some(320));
        assert_eq!(usage.d1_storage_bytes, Some(3_300_000));
        // Sums across ALL buckets in the account (racoon + other-project)
        assert_eq!(usage.r2_storage_bytes, Some(2_106_000));
        assert_eq!(usage.r2_monthly_class_a, Some(200));
        assert_eq!(usage.r2_monthly_class_b, Some(800));
    }
}
