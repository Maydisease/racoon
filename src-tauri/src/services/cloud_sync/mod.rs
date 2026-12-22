pub mod cloudflare;
pub mod collab;
pub mod crypto;
pub mod engine;
pub mod mtls;
pub mod scheduler;

use std::collections::{HashMap, HashSet};
use std::process::Command;

use lazy_static::lazy_static;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::model::config as config_model;

pub const CONFIG_KEY_CLOUD_SYNC: &str = "CLOUD_SYNC_CONFIG";
pub const EVENT_DEPLOY_PROGRESS: &str = "CLOUD_SYNC_DEPLOY_PROGRESS";
pub const EVENT_SYNC_PROGRESS: &str = "CLOUD_SYNC_RUN_PROGRESS";
pub const EVENT_SYNC_STATUS_CHANGED: &str = "CLOUD_SYNC_STATUS_CHANGED";
pub const EVENT_PRESENCE_CHANGED: &str = "CLOUD_SYNC_PRESENCE_CHANGED";
pub const EVENT_NOTES_CHANGED: &str = "CLOUD_SYNC_NOTES_CHANGED";
pub const EVENT_WHITEBOARDS_CHANGED: &str = "CLOUD_SYNC_WHITEBOARDS_CHANGED";
pub const EVENT_BOOKMARKS_CHANGED: &str = "CLOUD_SYNC_BOOKMARKS_CHANGED";
pub const EVENT_VAULT_CHANGED: &str = "CLOUD_SYNC_VAULT_CHANGED";
pub const EVENT_SYNC_SIGNAL_PUSH: &str = "CLOUD_SYNC_SIGNAL_PUSH";
pub const WORKER_SCRIPT_NAME: &str = "racoon-cloud";
pub const D1_DATABASE_NAME: &str = "racoon-sync";
pub const NEWS_D1_DATABASE_NAME: &str = "racoon-news";
pub const R2_BUCKET_NAME: &str = "racoon-sync-assets";
pub const BUNDLED_CLOUD_VERSION: &str = "2.45.0";

fn default_warn_pct() -> u8 {
    20
}
fn default_stop_pct() -> u8 {
    60
}
fn default_true() -> bool {
    true
}
fn default_safety_max_delete_count() -> usize {
    10
}
fn default_safety_max_delete_pct() -> u8 {
    20
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct SyncSafetyAlert {
    /// "pull_mass_delete" | "pull_mass_shrink" | "push_mass_delete" | "cloud_reset"
    pub kind: String,
    /// "pull" | "push" | "cloud_reset"
    pub direction: String,
    pub triggered_at: u64,
    pub title: String,
    pub summary: String,
    pub affected_count: usize,
    pub local_total: usize,
    pub pct: f64,
    pub notes_deleted: usize,
    pub notes_shrunk: usize,
    pub bookmarks_deleted: usize,
    pub vault_deleted: usize,
    pub whiteboards_deleted: usize,
    pub sample_items: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudSyncStoredConfig {
    pub enabled: bool,
    pub endpoint_url: String,
    pub account_id: String,
    pub account_name: String,
    pub worker_name: String,
    pub d1_database_id: String,
    pub d1_database_name: String,
    #[serde(default)]
    pub news_d1_database_id: String,
    pub r2_enabled: bool,
    pub r2_bucket_name: String,
    pub custom_domain: Option<String>,
    pub zone_id: Option<String>,
    pub zone_name: Option<String>,
    pub bootstrap_token: String,
    pub saved_cf_token: Option<String>,
    pub deployed_version: String,
    pub last_deployed_at: Option<u64>,
    pub last_sync_at: Option<u64>,
    pub last_sync_rev: u64,

    // Zero-knowledge E2EE credentials (persisted ONLY in local SQLCipher DB, never sent to UI)
    pub sync_initialized: bool,
    pub sync_salt_b64: String,
    pub sync_master_key_b64: String,
    pub sync_auth_proof_hex: String,

    // Quota stop-loss preferences mirrored with Cloudflare Worker
    #[serde(default = "default_warn_pct")]
    pub quota_warn_pct: u8,
    #[serde(default = "default_stop_pct")]
    pub quota_stop_pct: u8,
    #[serde(default = "default_true")]
    pub quota_hard_stop: bool,

    // Resilient background auto-sync state
    #[serde(default = "default_true")]
    pub auto_sync_enabled: bool,
    /// When set, background auto-sync is automatically paused due to a fatal/repeated failure
    /// (e.g. cloud Worker deleted/closed, auth mismatch, quota stop-loss, or prolonged offline).
    pub auto_sync_paused_reason: Option<String>,
    /// "cloud_gone" | "auth_failed" | "stop_loss" | "network_backoff"
    pub auto_sync_paused_kind: Option<String>,

    // Delta sync tracking to minimize Cloudflare D1/R2 usage
    pub last_sync_error: Option<String>,
    pub last_sync_summary: Option<String>,
    pub sync_cursors: HashMap<String, u64>,
    pub sync_fingerprints: HashMap<String, String>,
    pub uploaded_assets: HashSet<String>,
    /// Tracks the latest R2 overflow blob SHA-256 per `entity_type:entity_id` so edits can
    /// report `replaced_overflow_hash` and let the Worker immediately reclaim superseded 20MB blobs.
    pub overflow_hashes: HashMap<String, String>,
    /// Version marker indicating whether this client has backfilled `sync_asset_refs` on the Worker.
    pub asset_refs_backfilled_version: u32,
    /// Tracks whether Vault items have caught up with `last_sync_rev` (deferred when Vault is locked)
    pub vault_sync_rev: u64,

    // mTLS Desktop client certificate (combined PEM: cert + EC private key, stored ONLY locally)
    pub mtls_desktop_pem_b64: Option<String>,
    pub mtls_desktop_serial: Option<String>,
    pub mtls_desktop_cf_id: Option<String>,

    // Sync safety guard thresholds (protects local & cloud from mass-delete / empty-overwrite / cloud-reset)
    #[serde(default = "default_true")]
    pub safety_guard_enabled: bool,
    #[serde(default = "default_safety_max_delete_count")]
    pub safety_max_delete_count: usize,
    #[serde(default = "default_safety_max_delete_pct")]
    pub safety_max_delete_pct: u8,
    #[serde(default = "default_true")]
    pub safety_protect_shrink: bool,
    #[serde(default = "default_true")]
    pub safety_detect_cloud_reset: bool,
    pub safety_guard_alert: Option<SyncSafetyAlert>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudSyncPublicStatus {
    pub configured: bool,
    pub enabled: bool,
    pub endpoint_url: String,
    pub account_id: String,
    pub account_name: String,
    pub worker_name: String,
    pub d1_database_id: String,
    pub r2_enabled: bool,
    pub r2_bucket_name: String,
    pub custom_domain: Option<String>,
    pub zone_id: Option<String>,
    pub zone_name: Option<String>,
    pub has_saved_token: bool,
    pub saved_token_hint: Option<String>,
    pub deployed_version: String,
    pub bundled_version: String,
    pub last_deployed_at: Option<u64>,
    pub last_sync_at: Option<u64>,
    pub last_sync_rev: u64,
    pub sync_initialized: bool,
    pub quota_warn_pct: u8,
    pub quota_stop_pct: u8,
    pub quota_hard_stop: bool,
    pub auto_sync_enabled: bool,
    pub auto_sync_paused_reason: Option<String>,
    pub auto_sync_paused_kind: Option<String>,
    pub sync_in_flight: bool,
    pub consecutive_failures: u32,
    pub next_retry_in_secs: Option<u64>,
    pub last_sync_error: Option<String>,
    pub last_sync_summary: Option<String>,
    pub has_desktop_mtls_cert: bool,
    pub desktop_mtls_serial: Option<String>,
    pub token_template_url: String,
    pub safety_guard_enabled: bool,
    pub safety_max_delete_count: usize,
    pub safety_max_delete_pct: u8,
    pub safety_protect_shrink: bool,
    pub safety_detect_cloud_reset: bool,
    pub safety_guard_alert: Option<SyncSafetyAlert>,
}

fn mask_token_hint(tok: &str) -> Option<String> {
    let t = tok.trim();
    if t.len() < 10 {
        return None;
    }
    let prefix: String = t.chars().take(6).collect();
    let suffix: String = t
        .chars()
        .rev()
        .take(4)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    Some(format!("{prefix}…{suffix}"))
}

pub fn load_stored_config() -> CloudSyncStoredConfig {
    let Some(raw) = config_model::get_config_item_by_key(CONFIG_KEY_CLOUD_SYNC) else {
        return CloudSyncStoredConfig {
            quota_warn_pct: default_warn_pct(),
            quota_stop_pct: default_stop_pct(),
            quota_hard_stop: true,
            auto_sync_enabled: true,
            safety_guard_enabled: true,
            safety_max_delete_count: default_safety_max_delete_count(),
            safety_max_delete_pct: default_safety_max_delete_pct(),
            safety_protect_shrink: true,
            safety_detect_cloud_reset: true,
            ..Default::default()
        };
    };
    let mut cfg: CloudSyncStoredConfig = serde_json::from_str(&raw).unwrap_or_default();
    if cfg.quota_warn_pct == 0 {
        cfg.quota_warn_pct = default_warn_pct();
    }
    if cfg.quota_stop_pct == 0 {
        cfg.quota_stop_pct = default_stop_pct();
    }
    if cfg.safety_max_delete_count == 0 {
        cfg.safety_max_delete_count = default_safety_max_delete_count();
    }
    if cfg.safety_max_delete_pct == 0 {
        cfg.safety_max_delete_pct = default_safety_max_delete_pct();
    }
    cfg
}

pub fn save_stored_config(cfg: &CloudSyncStoredConfig) -> Result<(), String> {
    let raw = serde_json::to_string(cfg).map_err(|e| {
        crate::tr_fmt!(
            "序列化云同步配置失败: {}",
            "序列化雲端同步設定失敗: {}",
            "Failed to serialize cloud sync configuration: {}",
            e
        )
    })?;
    if config_model::exist_config_item_by_key(CONFIG_KEY_CLOUD_SYNC) {
        config_model::update_config(CONFIG_KEY_CLOUD_SYNC, &raw);
    } else {
        config_model::add_config(CONFIG_KEY_CLOUD_SYNC, &raw);
    }
    Ok(())
}

pub fn update_safety_policy(
    enabled: bool,
    max_delete_count: usize,
    max_delete_pct: u8,
    protect_shrink: bool,
    detect_cloud_reset: bool,
) -> Result<CloudSyncPublicStatus, String> {
    let mut cfg = load_stored_config();
    cfg.safety_guard_enabled = enabled;
    cfg.safety_max_delete_count = max_delete_count.clamp(3, 500);
    cfg.safety_max_delete_pct = max_delete_pct.clamp(5, 90);
    cfg.safety_protect_shrink = protect_shrink;
    cfg.safety_detect_cloud_reset = detect_cloud_reset;
    save_stored_config(&cfg)?;
    Ok(get_public_status())
}

pub fn clear_stored_config() -> Result<(), String> {
    scheduler::reset_runtime_state();
    save_stored_config(&CloudSyncStoredConfig {
        quota_warn_pct: default_warn_pct(),
        quota_stop_pct: default_stop_pct(),
        quota_hard_stop: true,
        auto_sync_enabled: true,
        safety_guard_enabled: true,
        safety_max_delete_count: default_safety_max_delete_count(),
        safety_max_delete_pct: default_safety_max_delete_pct(),
        safety_protect_shrink: true,
        safety_detect_cloud_reset: true,
        ..Default::default()
    })
}

pub fn get_public_status() -> CloudSyncPublicStatus {
    let cfg = load_stored_config();
    let saved_hint = cfg.saved_cf_token.as_deref().and_then(mask_token_hint);
    let rt = scheduler::runtime_snapshot();
    CloudSyncPublicStatus {
        configured: !cfg.endpoint_url.trim().is_empty(),
        enabled: cfg.enabled,
        endpoint_url: cfg.endpoint_url,
        account_id: cfg.account_id,
        account_name: cfg.account_name,
        worker_name: if cfg.worker_name.is_empty() {
            WORKER_SCRIPT_NAME.to_string()
        } else {
            cfg.worker_name
        },
        d1_database_id: cfg.d1_database_id,
        r2_enabled: cfg.r2_enabled,
        r2_bucket_name: cfg.r2_bucket_name,
        custom_domain: cfg.custom_domain,
        zone_id: cfg.zone_id,
        zone_name: cfg.zone_name,
        has_saved_token: cfg
            .saved_cf_token
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty()),
        saved_token_hint: saved_hint,
        deployed_version: cfg.deployed_version,
        bundled_version: BUNDLED_CLOUD_VERSION.to_string(),
        last_deployed_at: cfg.last_deployed_at,
        last_sync_at: cfg.last_sync_at,
        last_sync_rev: cfg.last_sync_rev,
        sync_initialized: cfg.sync_initialized && !cfg.sync_master_key_b64.is_empty(),
        quota_warn_pct: cfg.quota_warn_pct,
        quota_stop_pct: cfg.quota_stop_pct,
        quota_hard_stop: cfg.quota_hard_stop,
        auto_sync_enabled: cfg.auto_sync_enabled,
        auto_sync_paused_reason: cfg.auto_sync_paused_reason,
        auto_sync_paused_kind: cfg.auto_sync_paused_kind,
        sync_in_flight: rt.in_flight,
        consecutive_failures: rt.consecutive_failures,
        next_retry_in_secs: rt.next_retry_in_secs,
        last_sync_error: cfg.last_sync_error,
        last_sync_summary: cfg.last_sync_summary,
        has_desktop_mtls_cert: cfg
            .mtls_desktop_pem_b64
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty()),
        desktop_mtls_serial: cfg.mtls_desktop_serial,
        token_template_url: cloudflare::token_template_url(),
        safety_guard_enabled: cfg.safety_guard_enabled,
        safety_max_delete_count: cfg.safety_max_delete_count,
        safety_max_delete_pct: cfg.safety_max_delete_pct,
        safety_protect_shrink: cfg.safety_protect_shrink,
        safety_detect_cloud_reset: cfg.safety_detect_cloud_reset,
        safety_guard_alert: cfg.safety_guard_alert,
    }
}

pub fn saved_cf_token() -> Option<Zeroizing<String>> {
    load_stored_config()
        .saved_cf_token
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(Zeroizing::new)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CloudOnlineClient {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub version: String,
    pub ip: String,
    pub ua: String,
    pub location: String,
    pub isp: String,
    pub colo: String,
    pub mtls_verified: bool,
    pub cert_serial: String,
    pub cert_cn: String,
    pub cert_sha1: String,
    pub last_seen: i64,
    pub is_self: bool,
}

impl Default for CloudOnlineClient {
    fn default() -> Self {
        Self {
            id: String::new(),
            kind: "web".to_string(),
            name: String::new(),
            version: String::new(),
            ip: String::new(),
            ua: String::new(),
            location: String::new(),
            isp: String::new(),
            colo: String::new(),
            mtls_verified: false,
            cert_serial: String::new(),
            cert_cn: String::new(),
            cert_sha1: String::new(),
            last_seen: 0,
            is_self: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudPresenceSnapshot {
    pub ok: bool,
    pub latest_rev: u64,
    pub server_time: i64,
    pub online_clients: Vec<CloudOnlineClient>,
}

#[derive(Debug, Clone)]
pub struct DesktopClientIdentity {
    pub id: String,
    pub name: String,
    pub encoded_name: String,
    pub user_agent: String,
}

fn run_trim_cmd(program: &str, args: &[&str]) -> Option<String> {
    Command::new(program)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
}

fn percent_encode_header(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.as_bytes() {
        let is_unreserved =
            b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~' | b' ');
        if is_unreserved && *b != b' ' {
            out.push(*b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

lazy_static! {
    static ref DESKTOP_IDENTITY: DesktopClientIdentity = {
        let computer_name = run_trim_cmd("scutil", &["--get", "ComputerName"])
            .or_else(|| run_trim_cmd("hostname", &["-s"]))
            .unwrap_or_else(|| "macOS 桌面端".to_string());
        let macos_ver = run_trim_cmd("sw_vers", &["-productVersion"])
            .unwrap_or_else(|| "14.0".to_string());
        let host_seed = format!(
            "racoon-desktop|{}|{}|{}|{}",
            computer_name,
            std::env::var("USER").unwrap_or_default(),
            std::env::consts::OS,
            std::env::consts::ARCH
        );
        let id_hash = crypto::sha256_hex(host_seed.as_bytes());
        let id = format!("mac-{}", &id_hash[..12]);
        let name = format!("{} · 桌面端", computer_name);
        let encoded_name = percent_encode_header(&name);
        let user_agent = format!(
            "RacoonDesktop/{} (Macintosh; macOS {}; {})",
            BUNDLED_CLOUD_VERSION,
            macos_ver,
            std::env::consts::ARCH
        );
        DesktopClientIdentity {
            id,
            name,
            encoded_name,
            user_agent,
        }
    };
}

pub fn desktop_client_identity() -> &'static DesktopClientIdentity {
    &DESKTOP_IDENTITY
}
