//! Zero-Knowledge E2EE Bidirectional Delta Sync Engine & Cloudflare Free-Tier Quota Client.
//!
//! Syncs Notes (+ optional R2 encrypted attachments), Bookmarks (spaces/categories/items),
//! and Vault items (when unlocked) with the user's own Cloudflare Worker.
//! Strictly respects Cloudflare free-tier stop-loss limits (HTTP 429 `quota_stop_loss`).

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};
use zeroize::Zeroizing;

use super::crypto::{
    decrypt_asset, decrypt_record, derive_data_keys, derive_passphrase_keys, encrypt_asset,
    encrypt_record, random_bytes_32, sha256_hex, unwrap_smk, wrap_smk, DEFAULT_PBKDF2_ITERS,
};
use super::{
    load_stored_config, save_stored_config, CloudSyncPublicStatus, CloudSyncStoredConfig,
    SyncSafetyAlert, EVENT_SYNC_PROGRESS,
};
use crate::config::global_variable;
use crate::model::bookmark::{self, BookmarkCategory, BookmarkItem, BookmarkSpace};
use crate::model::note_store::{self, NoteDto, NoteFileDto, NotePatchDto};
use crate::model::note_tags;
use crate::model::whiteboard::{self, WhiteboardRecord, WhiteboardSyncOutcome};
use crate::services::vault::state::VaultState;
use crate::services::vault::types::{CanvasPosition, ItemInput, LayoutEntry};
use crate::services::vault;
use crate::utils::date::create_timestamp;

const PUSH_BATCH_SIZE: usize = 25;
const PUSH_BATCH_MAX_BYTES: usize = 650_000;
/// Cloudflare D1 enforces a hard 1MB row limit; encrypted payloads above 800KB automatically
/// spill over into R2 as encrypted `RCS1` blobs with a tiny encrypted pointer stored in D1.
const D1_MAX_CIPHERTEXT_CHARS: usize = 800_000;
const VAULT_FILE: &str = "vault.sqlite3";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudQuotaPolicy {
    pub warn_pct: u8,
    pub stop_pct: u8,
    pub hard_stop: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudQuotaMetric {
    pub id: String,
    pub label: String,
    pub period: String, // "daily" | "monthly" | "total"
    pub unit: String,   // "count" | "bytes"
    pub used: u64,
    pub limit: u64,
    pub pct: f64,
    pub status: String, // "ok" | "warn" | "stopped"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudQuotaTripped {
    pub id: String,
    pub label: String,
    pub pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudR2AutoGcStatus {
    #[serde(default)]
    pub coverage_complete: bool,
    #[serde(default)]
    pub uncovered_count: usize,
    #[serde(default)]
    pub tracked_entities: usize,
    #[serde(default)]
    pub total_refs: usize,
    #[serde(default)]
    pub pending_replaced_overflows: usize,
    #[serde(default)]
    pub last_run_at: u64,
    #[serde(default)]
    pub last_deleted: usize,
    #[serde(default)]
    pub last_freed_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudQuotaCalibration {
    #[serde(default)]
    pub source: String, // "cloudflare_official" | "worker_local"
    #[serde(default)]
    pub calibrated_at: Option<u64>,
    #[serde(default)]
    pub day_matched: bool,
    #[serde(default)]
    pub month_matched: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudQuotaActorSource {
    #[serde(default)]
    pub task: String,
    #[serde(default)]
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudQuotaActorItem {
    #[serde(default)]
    pub actor_id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub requests: u64,
    #[serde(default)]
    pub sql_queries: u64,
    #[serde(default)]
    pub rows_read: u64,
    #[serde(default)]
    pub rows_written: u64,
    #[serde(default)]
    pub r2_class_a: u64,
    #[serde(default)]
    pub r2_class_b: u64,
    #[serde(default)]
    pub last_at: u64,
    #[serde(default)]
    pub sources: Vec<CloudQuotaActorSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CloudQuotaActorBreakdown {
    #[serde(default)]
    pub day_utc: String,
    #[serde(default)]
    pub registered_count: usize,
    #[serde(default)]
    pub items: Vec<CloudQuotaActorItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudQuotaSnapshot {
    pub ok: bool,
    pub day_utc: String,
    pub month_utc: String,
    pub policy: CloudQuotaPolicy,
    pub has_r2: bool,
    pub record_count: u64,
    pub asset_count: u64,
    #[serde(default)]
    pub r2_snapshots_count: usize,
    #[serde(default)]
    pub r2_snapshots_bytes: u64,
    #[serde(default)]
    pub r2_auto_gc: Option<CloudR2AutoGcStatus>,
    #[serde(default)]
    pub calibration: Option<CloudQuotaCalibration>,
    #[serde(default)]
    pub analytics_permission_missing: bool,
    pub max_pct: f64,
    pub warn_active: bool,
    pub stop_loss_active: bool,
    pub tripped_metrics: Vec<CloudQuotaTripped>,
    pub metrics: Vec<CloudQuotaMetric>,
    #[serde(default)]
    pub actor_breakdown: Option<CloudQuotaActorBreakdown>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudSyncProgressEvent {
    pub job_id: String,
    pub device: String,
    pub state: String, // "running" | "done" | "error"
    pub phase: String, // "quota" | "pull" | "scan" | "assets" | "push" | "done" | "error"
    pub label: String,
    pub current: usize,
    pub total: usize,
    pub pct: u8,
    pub pulled: usize,
    pub pushed: usize,
    pub assets_done: usize,
    pub assets_total: usize,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct SyncOptions {
    /// Bypass destructive-change safety guard once (only after user explicitly confirms)
    pub bypass_safety_guard: bool,
    /// Authoritative local-to-cloud override: skip applying remote pull changes, force-push all
    /// local records to cloud, and remove extraneous remote records absent locally.
    pub force_push_local_authority: bool,
    /// Authoritative cloud-to-local recovery (for `push_mass_delete` incidents):
    /// takes an automatic pre-sync local snapshot, pulls full cloud state from rev 0,
    /// restores mutated local note hashes in-place & cleans exact duplicate orphan shells
    /// while preserving strictly-newer post-incident local edits and brand-new items.
    pub force_pull_cloud_authority: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudSyncRunReport {
    pub ok: bool,
    pub pulled: usize,
    pub pushed: usize,
    pub assets_uploaded: usize,
    pub assets_downloaded: usize,
    pub vault_synced: bool,
    pub stop_loss_tripped: bool,
    pub safety_guard_tripped: bool,
    pub safety_alert: Option<SyncSafetyAlert>,
    pub latest_rev: u64,
    pub message: String,
    pub quota: Option<CloudQuotaSnapshot>,
    pub status: CloudSyncPublicStatus,
}

#[derive(Serialize, Deserialize)]
struct SyncedNotePayload {
    hash: String,
    title: String,
    content: String,
    desc: String,
    thumb_url: Option<String>,
    thumb_hash: Option<String>,
    unread: i64,
    is_delete: bool,
    create_date: i64,
    update_date: i64,
    last_visit_date: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    yjs_state_b64: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct SyncedNoteFileMeta {
    hash: String,
    name: String,
    mime: String,
    size: i64,
    last_modified: i64,
    create_date: i64,
    update_date: i64,
}

#[derive(Serialize, Deserialize)]
struct SyncedNoteTagsPayload {
    note_hash: String,
    tags: Vec<String>,
    updated_at: i64,
}

#[derive(Serialize, Deserialize)]
struct SyncedVaultPayload {
    id: String,
    input: ItemInput,
    updated_at: u64,
    deleted_at: Option<u64>,
}

#[derive(Serialize, Deserialize)]
struct SyncedVaultLayoutPayload {
    entries: Vec<LayoutEntry>,
    updated_at: u64,
}

#[derive(Serialize, Deserialize)]
struct SyncedWhiteboardPayload {
    id: String,
    title: String,
    kind: String,
    pinned: bool,
    node_count: i64,
    thumbnail: String,
    viewport_json: String,
    doc_json: String,
    created_at: i64,
    updated_at: i64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SyncedWhiteboardAssetMeta {
    pub asset_id: String,
    pub sha256: String,
    pub mime: String,
    pub size: usize,
}

#[derive(Deserialize)]
struct PullRecord {
    entity_type: String,
    entity_id: String,
    rev: u64,
    deleted: bool,
    updated_at: i64,
    ciphertext_b64: String,
}

#[derive(Deserialize)]
struct PullResp {
    ok: bool,
    latest_rev: u64,
    next_cursor: u64,
    has_more: bool,
    records: Vec<PullRecord>,
}

#[derive(Default)]
struct PendingMutation {
    key: String,
    entity_type: String,
    entity_id: String,
    deleted: bool,
    updated_at: i64,
    ciphertext_b64: String,
    base_rev: i64,
    fingerprint: String,
    asset_refs: Option<Vec<String>>,
    new_overflow_hash: Option<String>,
    replaced_overflow_hash: Option<String>,
}

fn collect_note_asset_refs(
    payload: &SyncedNotePayload,
    overflow_hash: Option<&str>,
) -> Vec<String> {
    let mut set: HashSet<String> = HashSet::new();
    if let Some(ov) = overflow_hash.map(str::trim).filter(|s| !s.is_empty()) {
        set.insert(ov.to_ascii_lowercase());
    }
    if let Some(th) = payload
        .thumb_hash
        .as_deref()
        .and_then(normalize_note_img_hash_candidate)
    {
        set.insert(th);
    }
    extract_note_image_hashes_from_content(&payload.content, &mut set);
    let mut out: Vec<String> = set.into_iter().collect();
    out.sort();
    out
}

fn collect_whiteboard_asset_refs(
    doc_json: &str,
    overflow_hash: Option<&str>,
    wb_asset_sha_cache: &mut HashMap<String, String>,
) -> Vec<String> {
    let mut set: HashSet<String> = HashSet::new();
    if let Some(ov) = overflow_hash.map(str::trim).filter(|s| !s.is_empty()) {
        set.insert(ov.to_ascii_lowercase());
    }
    let mut aids: HashSet<String> = HashSet::new();
    extract_whiteboard_asset_ids_from_doc_json(doc_json, &mut aids);
    for aid in aids {
        if let Some(sha) = wb_asset_sha_cache.get(&aid) {
            if !sha.is_empty() {
                set.insert(sha.clone());
            }
            continue;
        }
        let sha = whiteboard::read_asset_raw_bytes(&aid)
            .ok()
            .filter(|b| !b.is_empty())
            .map(|b| sha256_hex(&b))
            .unwrap_or_default();
        wb_asset_sha_cache.insert(aid, sha.clone());
        if !sha.is_empty() {
            set.insert(sha);
        }
    }
    let mut out: Vec<String> = set.into_iter().collect();
    out.sort();
    out
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn now_unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn build_sync_client() -> Result<Client, String> {
    super::mtls::build_cloud_http_client(30, &super::desktop_client_identity().user_agent)
}

fn endpoint_base(cfg: &CloudSyncStoredConfig) -> Result<String, String> {
    let base = cfg.endpoint_url.trim().trim_end_matches('/').to_string();
    if base.is_empty() {
        return Err("尚未配置云端同步节点，请先完成 Cloudflare 部署".to_string());
    }
    #[cfg(not(test))]
    if !base.starts_with("https://") {
        return Err("云端同步节点必须使用 https:// 加密连接".to_string());
    }
    #[cfg(test)]
    if !base.starts_with("https://") && !base.starts_with("http://") {
        return Err("无效的云端同步节点地址".to_string());
    }
    Ok(base)
}

fn decode_sync_keys(cfg: &CloudSyncStoredConfig) -> Result<(Zeroizing<[u8; 32]>, Vec<u8>, Zeroizing<String>), String> {
    if !cfg.sync_initialized || cfg.sync_master_key_b64.is_empty() || cfg.sync_salt_b64.is_empty() {
        return Err("云端端到端加密尚未初始化，请先设置或输入云同步主密码".to_string());
    }
    let smk_vec = BASE64
        .decode(cfg.sync_master_key_b64.trim())
        .map_err(|_| "本地云同步密钥格式无效，请重新输入云同步主密码".to_string())?;
    if smk_vec.len() != 32 {
        return Err("本地云同步密钥长度异常".to_string());
    }
    let mut smk = Zeroizing::new([0u8; 32]);
    smk.copy_from_slice(&smk_vec);
    let salt = BASE64
        .decode(cfg.sync_salt_b64.trim())
        .map_err(|_| "本地云同步盐值格式无效".to_string())?;
    let auth = Zeroizing::new(cfg.sync_auth_proof_hex.clone());
    Ok((smk, salt, auth))
}

fn check_stop_loss_error(status: StatusCode, text: &str) -> Option<String> {
    if status != StatusCode::TOO_MANY_REQUESTS {
        return None;
    }
    let val: Value = serde_json::from_str(text).unwrap_or(Value::Null);
    if val.get("error").and_then(Value::as_str) == Some("quota_stop_loss") {
        let msg = val
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("已触发 Cloudflare 免费额度止损熔断，同步已暂停")
            .to_string();
        return Some(msg);
    }
    None
}

fn vault_db_path() -> Option<PathBuf> {
    global_variable::get("PATH_APP_DIR")
        .filter(|d| !d.is_empty())
        .map(|d| PathBuf::from(d).join(VAULT_FILE))
        .filter(|p| p.exists())
}

const MIN_LEGACY_SYNC_PASSPHRASE_CHARS: usize = 6;
const MIN_NEW_SYNC_PASSPHRASE_CHARS: usize = 12;

fn validate_new_sync_passphrase(pass: &str) -> Result<(), String> {
    if pass.chars().count() < MIN_NEW_SYNC_PASSPHRASE_CHARS {
        return Err(format!(
            "新建云同步主密码至少需要 {MIN_NEW_SYNC_PASSPHRASE_CHARS} 个字符（已有云端节点仍可使用原密码解锁）"
        ));
    }
    if u8::from(zxcvbn::zxcvbn(pass, &[]).score()) < 2 {
        return Err("云同步主密码过于简单或常见，请使用更长的短语或大小写/数字/符号组合".to_string());
    }
    Ok(())
}

/// Initializes a new cloud E2EE keyslot (first device) or unlocks an existing one (second device)
/// using the user's Sync Passphrase.
pub async fn setup_or_unlock_sync(passphrase: &str) -> Result<CloudSyncPublicStatus, String> {
    let pass = passphrase.trim();
    if pass.chars().count() < MIN_LEGACY_SYNC_PASSPHRASE_CHARS {
        return Err(format!(
            "云同步主密码至少需要 {MIN_NEW_SYNC_PASSPHRASE_CHARS} 个字符（已有节点按原密码解锁）"
        ));
    }

    let mut cfg = load_stored_config();
    let base = endpoint_base(&cfg)?;
    let client = build_sync_client()?;

    let boot_resp = client
        .get(format!("{base}/api/sync/bootstrap"))
        .send()
        .await
        .map_err(|e| format!("连接云端节点失败: {e}"))?;
    if !boot_resp.status().is_success() {
        return Err(format!("读取云端加密状态失败（HTTP {}）", boot_resp.status().as_u16()));
    }
    let boot_val: Value = boot_resp
        .json()
        .await
        .map_err(|e| format!("解析云端加密状态失败: {e}"))?;
    let initialized = boot_val
        .get("initialized")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    if !initialized {
        // First device: enforce stronger passphrase policy on newly created cloud E2EE keyslots
        // while keeping existing nodes unlockable without breaking legacy users.
        validate_new_sync_passphrase(pass)?;
        // First device: generate fresh 32-byte salt + 32-byte Sync Master Key, wrap SMK, upload keyslot.
        let salt = random_bytes_32();
        let smk = random_bytes_32();
        let pass_owned = Zeroizing::new(pass.to_string());
        let salt_for_kdf = (*salt).to_vec();
        let pk = tokio::task::spawn_blocking(move || {
            derive_passphrase_keys(&pass_owned, &salt_for_kdf, DEFAULT_PBKDF2_ITERS)
        })
        .await
        .map_err(|e| format!("派生加密密钥失败: {e}"))?;
        let wrapped = wrap_smk(&pk.kek, &smk)?;
        let salt_b64 = BASE64.encode(&*salt);

        let mut req = client
            .post(format!("{base}/api/sync/bootstrap"))
            .json(&json!({
                "auth_proof": &*pk.auth_proof_hex,
                "kdf": "pbkdf2-sha256",
                "kdf_params": { "iterations": DEFAULT_PBKDF2_ITERS },
                "salt_b64": salt_b64,
                "wrapped_dek_b64": wrapped,
            }));
        if !cfg.bootstrap_token.trim().is_empty() {
            req = req.header("X-Bootstrap-Token", cfg.bootstrap_token.trim());
        }
        let post_resp = req
            .send()
            .await
            .map_err(|e| format!("初始化云端零知识密钥槽失败: {e}"))?;
        let st = post_resp.status();
        let body = post_resp.text().await.unwrap_or_default();
        if !st.is_success() {
            let err_msg = serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
                .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
            return Err(format!("云端初始化失败: {err_msg}"));
        }

        cfg.sync_initialized = true;
        cfg.sync_salt_b64 = salt_b64;
        cfg.sync_master_key_b64 = BASE64.encode(&*smk);
        cfg.sync_auth_proof_hex = (*pk.auth_proof_hex).clone();
        cfg.last_sync_error = None;
        save_stored_config(&cfg)?;

        // Also push the user's current quota policy to the Worker right away
        let _ = update_quota_policy(cfg.quota_warn_pct, cfg.quota_stop_pct, cfg.quota_hard_stop).await;
    } else {
        // Existing cloud keyslot: derive auth_proof first, then fetch wrapped_dek via auth-gated /api/sync/unlock (v2.5.0+)
        // with graceful fallback for older Workers that still returned wrapped_dek_b64 inside bootstrap.
        let slot = boot_val
            .get("keyslot")
            .ok_or_else(|| "云端缺少密钥槽数据".to_string())?;
        let kdf_alg = slot
            .get("kdf")
            .and_then(Value::as_str)
            .unwrap_or("pbkdf2-sha256");
        if kdf_alg != "pbkdf2-sha256" {
            return Err(format!("不支持的云端 KDF 算法: {kdf_alg}"));
        }
        let salt_b64 = slot
            .get("salt_b64")
            .and_then(Value::as_str)
            .ok_or_else(|| "云端密钥槽缺少 salt_b64".to_string())?;
        let raw_iters = slot
            .pointer("/kdf_params/iterations")
            .and_then(Value::as_u64)
            .unwrap_or(DEFAULT_PBKDF2_ITERS as u64);
        if !(600_000..=5_000_000).contains(&raw_iters) {
            return Err(format!(
                "云端 KDF 迭代参数异常（{raw_iters}），疑似被降级或篡改，已拒绝解锁"
            ));
        }
        let iters = raw_iters as u32;
        let salt = BASE64
            .decode(salt_b64.trim())
            .map_err(|_| "云端盐值解码失败".to_string())?;
        if !(16..=64).contains(&salt.len()) {
            return Err(format!("云端盐值长度异常（{} 字节），已拒绝解锁", salt.len()));
        }

        let pass_owned = Zeroizing::new(pass.to_string());
        let salt_for_kdf = salt.clone();
        let pk = tokio::task::spawn_blocking(move || {
            derive_passphrase_keys(&pass_owned, &salt_for_kdf, iters)
        })
        .await
        .map_err(|e| format!("派生加密密钥失败: {e}"))?;
        let wrapped_owned: String = if let Some(w) = slot.get("wrapped_dek_b64").and_then(Value::as_str) {
            w.to_string()
        } else {
            let unlock_resp = client
                .post(format!("{base}/api/sync/unlock"))
                .header("Authorization", format!("Bearer {}", &*pk.auth_proof_hex))
                .send()
                .await
                .map_err(|e| format!("验证云端主密码失败: {e}"))?;
            let ust = unlock_resp.status();
            let ubody = unlock_resp.text().await.unwrap_or_default();
            let uval: Value = serde_json::from_str(&ubody).unwrap_or_else(|_| json!({}));
            if !ust.is_success() {
                let msg = uval
                    .get("message")
                    .or_else(|| uval.get("error"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("主密码校验失败（HTTP {}）", ust.as_u16()));
                return Err(msg);
            }
            uval.get("wrapped_dek_b64")
                .and_then(Value::as_str)
                .ok_or_else(|| "云端未返回密钥槽密文".to_string())?
                .to_string()
        };

        let smk = unwrap_smk(&pk.kek, &wrapped_owned)?;

        cfg.sync_initialized = true;
        cfg.sync_salt_b64 = salt_b64.to_string();
        cfg.sync_master_key_b64 = BASE64.encode(&*smk);
        cfg.sync_auth_proof_hex = (*pk.auth_proof_hex).clone();
        cfg.last_sync_error = None;
        save_stored_config(&cfg)?;
    }

    Ok(super::get_public_status())
}

const OFFICIAL_CALIBRATION_COOLDOWN: Duration = Duration::from_secs(600);

lazy_static::lazy_static! {
    static ref LAST_OFFICIAL_CALIBRATION_AT: std::sync::Mutex<Option<Instant>> =
        std::sync::Mutex::new(None);
    static ref LAST_ANALYTICS_PERM_MISSING: std::sync::Mutex<bool> =
        std::sync::Mutex::new(false);
    static ref BACKFILL_ATTEMPTED_THIS_SESSION: std::sync::atomic::AtomicBool =
        std::sync::atomic::AtomicBool::new(false);
}

fn should_run_official_calibration(force: bool) -> bool {
    if force {
        return true;
    }
    let guard = LAST_OFFICIAL_CALIBRATION_AT
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    match *guard {
        None => true,
        Some(ts) => ts.elapsed() >= OFFICIAL_CALIBRATION_COOLDOWN,
    }
}

fn mark_official_calibration_done(perm_missing: bool) {
    if let Ok(mut g) = LAST_OFFICIAL_CALIBRATION_AT.lock() {
        *g = Some(Instant::now());
    }
    if let Ok(mut p) = LAST_ANALYTICS_PERM_MISSING.lock() {
        *p = perm_missing;
    }
}

fn apply_local_official_fallback(
    snap: &mut CloudQuotaSnapshot,
    usage: &super::cloudflare::OfficialAccountUsage,
) {
    for m in &mut snap.metrics {
        let off = match m.id.as_str() {
            "workers_daily_requests" => usage.workers_daily_requests,
            "d1_daily_rows_written" => usage.d1_daily_rows_written,
            "d1_daily_rows_read" => usage.d1_daily_rows_read,
            "d1_storage_bytes" => usage.d1_storage_bytes,
            "r2_storage_bytes" => usage.r2_storage_bytes,
            "r2_monthly_class_a" => usage.r2_monthly_class_a,
            "r2_monthly_class_b" => usage.r2_monthly_class_b,
            _ => None,
        };
        if let Some(v) = off {
            let merged = m.used.max(v);
            m.used = merged;
            if m.limit > 0 {
                let pct = ((merged as f64 / m.limit as f64) * 10000.0).round() / 100.0;
                m.pct = pct.min(100.0);
                m.status = if m.pct >= snap.policy.stop_pct as f64 {
                    "stopped".to_string()
                } else if m.pct >= snap.policy.warn_pct as f64 {
                    "warn".to_string()
                } else {
                    "ok".to_string()
                };
            }
        }
    }
    let max_pct = snap
        .metrics
        .iter()
        .fold(0.0f64, |acc, m| acc.max(m.pct));
    snap.max_pct = (max_pct * 100.0).round() / 100.0;
    snap.tripped_metrics = snap
        .metrics
        .iter()
        .filter(|m| m.pct >= snap.policy.stop_pct as f64)
        .map(|m| CloudQuotaTripped {
            id: m.id.clone(),
            label: m.label.clone(),
            pct: m.pct,
        })
        .collect();
    snap.warn_active = snap
        .metrics
        .iter()
        .any(|m| m.pct >= snap.policy.warn_pct as f64);
    snap.stop_loss_active = snap.policy.hard_stop && !snap.tripped_metrics.is_empty();
    snap.calibration = Some(CloudQuotaCalibration {
        source: "cloudflare_official".to_string(),
        calibrated_at: Some(now_unix_ms() as u64),
        day_matched: true,
        month_matched: true,
    });
}

/// Fetches live Cloudflare Free-Tier usage & quota progress bars from the Worker,
/// automatically calibrating against Cloudflare's official account-wide GraphQL Analytics
/// on cooldown (or immediately when `force_calibrate` is true).
pub async fn fetch_quota() -> Result<CloudQuotaSnapshot, String> {
    fetch_quota_with_options(false).await
}

pub async fn fetch_quota_with_options(force_calibrate: bool) -> Result<CloudQuotaSnapshot, String> {
    let mut cfg = load_stored_config();
    if !cfg.enabled {
        return Err("云端模式已关闭".to_string());
    }
    let base = endpoint_base(&cfg)?;
    let client = build_sync_client()?;

    // Attempt official Cloudflare GraphQL account-wide calibration from Desktop (management token
    // NEVER leaves this Mac; only the 7 pure usage counters are sent to Worker `/api/quota/calibrate`).
    let mut fallback_official_usage: Option<super::cloudflare::OfficialAccountUsage> = None;
    let mut perm_missing = *LAST_ANALYTICS_PERM_MISSING
        .lock()
        .unwrap_or_else(|p| p.into_inner());

    if let Some(cf_token) = cfg
        .saved_cf_token
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if !cfg.account_id.trim().is_empty() && should_run_official_calibration(force_calibrate) {
            let d1_id_opt = Some(cfg.d1_database_id.as_str()).filter(|s| !s.trim().is_empty());
            match super::cloudflare::fetch_official_account_usage(
                cf_token,
                &cfg.account_id,
                d1_id_opt,
            )
            .await
            {
                Ok(usage) => {
                    perm_missing = false;
                    mark_official_calibration_done(false);
                    let mut cal_req = client
                        .post(format!("{base}/api/quota/calibrate"))
                        .header(
                            "X-Racoon-Task",
                            if force_calibrate {
                                "desktop:manual_quota_refresh"
                            } else {
                                "desktop:settings_quota_open"
                            },
                        )
                        .json(&usage);
                    if !cfg.sync_auth_proof_hex.is_empty() {
                        cal_req = cal_req.bearer_auth(&cfg.sync_auth_proof_hex);
                    } else if !cfg.bootstrap_token.trim().is_empty() {
                        cal_req = cal_req.header("X-Bootstrap-Token", cfg.bootstrap_token.trim());
                    }
                    if let Ok(cal_resp) = cal_req.send().await {
                        if cal_resp.status().is_success() {
                            let cal_text = cal_resp.text().await.unwrap_or_default();
                            if let Ok(mut snap) =
                                serde_json::from_str::<CloudQuotaSnapshot>(&cal_text)
                            {
                                snap.analytics_permission_missing = false;
                                if cfg.quota_warn_pct != snap.policy.warn_pct
                                    || cfg.quota_stop_pct != snap.policy.stop_pct
                                    || cfg.quota_hard_stop != snap.policy.hard_stop
                                {
                                    cfg.quota_warn_pct = snap.policy.warn_pct;
                                    cfg.quota_stop_pct = snap.policy.stop_pct;
                                    cfg.quota_hard_stop = snap.policy.hard_stop;
                                    let _ = save_stored_config(&cfg);
                                }
                                return Ok(snap);
                            }
                        }
                    }
                    // Older Worker (not yet redeployed with /api/quota/calibrate): still merge official usage locally
                    fallback_official_usage = Some(usage);
                }
                Err(super::cloudflare::OfficialUsageError::PermissionDenied(_)) => {
                    perm_missing = true;
                    mark_official_calibration_done(true);
                }
                Err(super::cloudflare::OfficialUsageError::Transport(_)) => {
                    // Transient network failure: do not lock cooldown, fall through to Worker /api/quota
                }
            }
        }
    }

    let mut req = client
        .get(format!("{base}/api/quota"))
        .header(
            "X-Racoon-Task",
            if force_calibrate {
                "desktop:manual_quota_refresh"
            } else {
                "desktop:settings_quota_open"
            },
        );
    if !cfg.sync_auth_proof_hex.is_empty() {
        req = req.bearer_auth(&cfg.sync_auth_proof_hex);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("获取免费额度统计失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if st == StatusCode::NOT_FOUND || st == StatusCode::CONFLICT {
        return Err("你的云端 Worker 需要升级到 v2.0.0 才能开启免费额度实时监控，请先点击上方「一键升级到 v2.0.0」".to_string());
    }
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("获取免费额度失败: {msg}"));
    }

    let mut snap: CloudQuotaSnapshot =
        serde_json::from_str(&text).map_err(|e| format!("解析免费额度数据失败: {e}"))?;
    if let Some(ref usage) = fallback_official_usage {
        apply_local_official_fallback(&mut snap, usage);
    }
    snap.analytics_permission_missing = perm_missing;

    // Keep local mirrored policy in sync with authoritative Worker state
    if cfg.quota_warn_pct != snap.policy.warn_pct
        || cfg.quota_stop_pct != snap.policy.stop_pct
        || cfg.quota_hard_stop != snap.policy.hard_stop
    {
        cfg.quota_warn_pct = snap.policy.warn_pct;
        cfg.quota_stop_pct = snap.policy.stop_pct;
        cfg.quota_hard_stop = snap.policy.hard_stop;
        let _ = save_stored_config(&cfg);
    }
    Ok(snap)
}

/// Saves warning & hard stop-loss percentage thresholds to the Cloudflare Worker (and locally).
pub async fn update_quota_policy(
    warn_pct: u8,
    stop_pct: u8,
    hard_stop: bool,
) -> Result<CloudQuotaSnapshot, String> {
    if !(1..=95).contains(&warn_pct) {
        return Err("预警阈值必须在 1%–95% 之间".to_string());
    }
    if !(5..=95).contains(&stop_pct) {
        return Err("止损熔断阈值必须在 5%–95% 之间".to_string());
    }
    if warn_pct > stop_pct {
        return Err("预警阈值不能高于止损熔断阈值".to_string());
    }

    let mut cfg = load_stored_config();
    let base = endpoint_base(&cfg)?;
    let client = build_sync_client()?;

    let mut req = client.put(format!("{base}/api/quota")).json(&json!({
        "warn_pct": warn_pct,
        "stop_pct": stop_pct,
        "hard_stop": hard_stop,
    }));
    if !cfg.sync_auth_proof_hex.is_empty() {
        req = req.bearer_auth(&cfg.sync_auth_proof_hex);
    } else if !cfg.bootstrap_token.trim().is_empty() {
        req = req.header("X-Bootstrap-Token", cfg.bootstrap_token.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("更新云端额度止损策略失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if st == StatusCode::NOT_FOUND {
        return Err("云端 Worker 尚未升级到 v2.0.0，请先点击「一键升级到 v2.0.0」".to_string());
    }
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("保存额度止损策略失败: {msg}"));
    }

    let snap: CloudQuotaSnapshot =
        serde_json::from_str(&text).map_err(|e| format!("解析额度响应失败: {e}"))?;

    cfg.quota_warn_pct = snap.policy.warn_pct;
    cfg.quota_stop_pct = snap.policy.stop_pct;
    cfg.quota_hard_stop = snap.policy.hard_stop;
    save_stored_config(&cfg)?;

    Ok(snap)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudR2SnapshotCounts {
    pub note: usize,
    pub whiteboard: usize,
    pub bookmark: usize,
    pub vault: usize,
    pub other: usize,
    pub total_active: usize,
    pub total_rows: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudR2SnapshotSummary {
    pub id: String,
    pub kind: String,
    pub note: String,
    pub day_utc: String,
    pub created_at: u64,
    pub latest_rev: u64,
    pub state_hash: String,
    pub record_count: usize,
    pub active_count: usize,
    pub size_bytes: u64,
    pub counts: CloudR2SnapshotCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudR2SnapshotsOverview {
    pub ok: bool,
    pub r2_enabled: bool,
    pub retention_days: u32,
    pub last_auto_day: String,
    pub snapshots: Vec<CloudR2SnapshotSummary>,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudR2SnapshotCreateResult {
    pub ok: bool,
    pub created: bool,
    pub duplicate: bool,
    pub skipped: bool,
    pub snapshot: Option<CloudR2SnapshotSummary>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CloudR2SnapshotRestoreResult {
    pub ok: bool,
    pub snapshot_id: String,
    pub safety_snapshot_id: Option<String>,
    pub restored_records: usize,
    pub tombstoned_records: usize,
    pub latest_rev: u64,
    pub message: String,
}

fn require_cloud_r2_auth() -> Result<(String, String), String> {
    let cfg = load_stored_config();
    if !cfg.enabled {
        return Err("云端模式已关闭".to_string());
    }
    if !cfg.sync_initialized || cfg.sync_auth_proof_hex.is_empty() {
        return Err("云同步尚未初始化".to_string());
    }
    let base = endpoint_base(&cfg)?;
    Ok((base, cfg.sync_auth_proof_hex))
}

pub async fn list_cloud_r2_snapshots() -> Result<CloudR2SnapshotsOverview, String> {
    let (base, auth) = require_cloud_r2_auth()?;
    let client = build_sync_client()?;
    let resp = client
        .get(format!("{base}/api/snapshots"))
        .bearer_auth(&auth)
        .send()
        .await
        .map_err(|e| format!("获取云端快照列表失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if st == StatusCode::NOT_FOUND {
        return Err(format!(
            "云端 Worker 需要升级到 v{} 才能使用 R2 每日密文快照",
            super::BUNDLED_CLOUD_VERSION
        ));
    }
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("获取云端快照失败: {msg}"));
    }
    serde_json::from_str(&text).map_err(|e| format!("解析云端快照列表失败: {e}"))
}

pub async fn create_cloud_r2_snapshot(note: Option<String>) -> Result<CloudR2SnapshotCreateResult, String> {
    let (base, auth) = require_cloud_r2_auth()?;
    let client = build_sync_client()?;
    let resp = client
        .post(format!("{base}/api/snapshots"))
        .bearer_auth(&auth)
        .json(&json!({ "note": note.unwrap_or_else(|| "手动云端快照".to_string()) }))
        .send()
        .await
        .map_err(|e| format!("创建云端快照失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if let Some(stop_msg) = check_stop_loss_error(st, &text) {
        return Err(stop_msg);
    }
    if st == StatusCode::NOT_FOUND {
        return Err(format!(
            "云端 Worker 需要升级到 v{} 才能创建 R2 密文快照",
            super::BUNDLED_CLOUD_VERSION
        ));
    }
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("创建云端快照失败: {msg}"));
    }
    serde_json::from_str(&text).map_err(|e| format!("解析创建结果失败: {e}"))
}

pub async fn restore_cloud_r2_snapshot(
    snapshot_id: &str,
    create_safety_snapshot: bool,
) -> Result<CloudR2SnapshotRestoreResult, String> {
    let (base, auth) = require_cloud_r2_auth()?;
    let client = build_sync_client()?;
    let resp = client
        .post(format!("{base}/api/snapshots/restore"))
        .bearer_auth(&auth)
        .json(&json!({
            "id": snapshot_id,
            "create_safety_snapshot": create_safety_snapshot,
        }))
        .send()
        .await
        .map_err(|e| format!("恢复云端快照失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("恢复云端快照失败: {msg}"));
    }
    serde_json::from_str(&text).map_err(|e| format!("解析恢复结果失败: {e}"))
}

pub async fn delete_cloud_r2_snapshot(snapshot_id: &str) -> Result<(), String> {
    let (base, auth) = require_cloud_r2_auth()?;
    let client = build_sync_client()?;
    let resp = client
        .delete(format!("{base}/api/snapshots/{snapshot_id}"))
        .bearer_auth(&auth)
        .send()
        .await
        .map_err(|e| format!("删除云端快照失败: {e}"))?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !st.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| format!("HTTP {}", st.as_u16()));
        return Err(format!("删除云端快照失败: {msg}"));
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub struct YjsMergeResponse {
    pub ok: bool,
    pub merged_title: String,
    pub merged_content: String,
    pub merged_state_b64: String,
}

lazy_static::lazy_static! {
    static ref PENDING_YJS_MERGES: std::sync::Mutex<HashMap<String, tokio::sync::oneshot::Sender<YjsMergeResponse>>> =
        std::sync::Mutex::new(HashMap::new());
}

pub fn submit_yjs_merge_response(req_id: &str, resp: YjsMergeResponse) {
    let tx = {
        let mut map = PENDING_YJS_MERGES
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        map.remove(req_id)
    };
    if let Some(tx) = tx {
        let _ = tx.send(resp);
    }
}

async fn request_frontend_yjs_merge<R: tauri::Runtime>(
    app: &AppHandle<R>,
    local_state_b64: &str,
    remote_state_b64: &str,
) -> Option<YjsMergeResponse> {
    if local_state_b64.trim().is_empty() || remote_state_b64.trim().is_empty() {
        return None;
    }
    let req_id = uuid::Uuid::new_v4().to_string();
    let (tx, rx) = tokio::sync::oneshot::channel();
    {
        let mut map = PENDING_YJS_MERGES
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        map.insert(req_id.clone(), tx);
    }
    let emit_ok = app
        .emit_all(
            "CLOUD_SYNC_YJS_MERGE_REQ",
            json!({
                "req_id": req_id,
                "local_state_b64": local_state_b64,
                "remote_state_b64": remote_state_b64,
            }),
        )
        .is_ok();
    if !emit_ok {
        let mut map = PENDING_YJS_MERGES
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        map.remove(&req_id);
        return None;
    }
    match tokio::time::timeout(Duration::from_secs(3), rx).await {
        Ok(Ok(res)) if res.ok && !res.merged_state_b64.trim().is_empty() => Some(res),
        _ => {
            let mut map = PENDING_YJS_MERGES
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            map.remove(&req_id);
            None
        }
    }
}

fn note_to_payload(n: &NoteDto) -> Option<SyncedNotePayload> {
    let hash = n.hash.as_deref().map(str::trim).filter(|s| !s.is_empty())?;
    Some(SyncedNotePayload {
        hash: hash.to_string(),
        title: n.title.clone().unwrap_or_default(),
        content: n.content.clone(),
        desc: n.desc.clone().unwrap_or_default(),
        thumb_url: n.thumb_url.clone(),
        thumb_hash: n.thumb_hash.clone(),
        unread: n.unread.unwrap_or(0),
        is_delete: n.is_delete.unwrap_or(false),
        create_date: n.create_date.unwrap_or_else(now_unix_ms),
        update_date: n.update_date.unwrap_or_else(now_unix_ms),
        last_visit_date: n.last_visit_date.unwrap_or(0),
        yjs_state_b64: n
            .yjs_state_b64
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string),
    })
}

fn whiteboard_to_payload(w: &WhiteboardRecord) -> SyncedWhiteboardPayload {
    SyncedWhiteboardPayload {
        id: w.id.clone(),
        title: w.title.clone(),
        kind: w.kind.clone(),
        pinned: w.pinned,
        node_count: w.node_count,
        thumbnail: w.thumbnail.clone(),
        viewport_json: w.viewport_json.clone(),
        doc_json: w.doc_json.clone(),
        created_at: w.created_at,
        updated_at: w.updated_at,
    }
}

fn whiteboard_local_fingerprint(w: &WhiteboardRecord) -> Option<String> {
    Some(whiteboard::canonical_whiteboard_fingerprint(w))
}

fn canonical_note_fingerprint(
    hash: &str,
    title: &str,
    content: &str,
    is_delete: bool,
) -> String {
    let title_fp = sha256_hex(title.trim().as_bytes());
    let norm_content = content.replace("\r\n", "\n");
    let body_bytes = serde_json::to_vec(&json!({
        "hash": hash.trim(),
        "content": norm_content,
        "is_delete": is_delete,
    }))
    .unwrap_or_default();
    let body_fp = sha256_hex(&body_bytes);
    format!("v2:{title_fp}:{body_fp}")
}

fn note_local_fingerprint(n: &NoteDto) -> Option<String> {
    let hash = n.hash.as_deref().map(str::trim).filter(|s| !s.is_empty())?;
    Some(canonical_note_fingerprint(
        hash,
        n.title.as_deref().unwrap_or(""),
        &n.content,
        n.is_delete.unwrap_or(false),
    ))
}

fn parse_v2_note_fingerprint(fp: &str) -> Option<(&str, &str)> {
    let rest = fp.strip_prefix("v2:")?;
    let (title_fp, body_fp) = rest.split_once(':')?;
    if title_fp.is_empty() || body_fp.is_empty() {
        return None;
    }
    Some((title_fp, body_fp))
}

/// Determines whether a local note has genuine unsynced user edits relative to `base_fp`.
/// - Ignores raw JSON serialization differences between PWA JS and Rust (`v2:` canonical format).
/// - Ignores read-only metadata changes (`last_visit_date`, `unread`, `desc`, `update_date`).
/// - Ignores `title` already matching `remote_title` (e.g., when WebSocket `note:_index` delivered
///   the remote rename 100ms before D1 pull).
/// - Seamlessly migrates legacy pre-`v2:` raw-JSON fingerprints without triggering false conflicts.
fn is_note_locally_modified(
    base_fp: Option<&str>,
    local_fp: Option<&str>,
    local_title: &str,
    remote_title: Option<&str>,
) -> bool {
    let Some(local) = local_fp else {
        return false;
    };
    let Some(base) = base_fp else {
        return true;
    };
    if base == local {
        return false;
    }
    let Some((base_title_fp, base_body_fp)) = parse_v2_note_fingerprint(base) else {
        // Legacy pre-v2 raw-JSON fingerprint: do not trigger false conflict on upgrade.
        return false;
    };
    let Some((local_title_fp, local_body_fp)) = parse_v2_note_fingerprint(local) else {
        return true;
    };
    if local_body_fp != base_body_fp {
        return true;
    }
    if local_title_fp != base_title_fp {
        if let Some(rt) = remote_title {
            if local_title.trim() == rt.trim() {
                return false;
            }
        }
        return true;
    }
    false
}

fn canonical_note_tags_fingerprint(note_hash: &str, tags: &[String]) -> String {
    let normalized = note_tags::normalize_tags(tags);
    let bytes = serde_json::to_vec(&json!({
        "note_hash": note_hash.trim(),
        "tags": normalized,
    }))
    .unwrap_or_default();
    sha256_hex(&bytes)
}

fn canonicalize_vault_layout_entries(entries: &[LayoutEntry]) -> Vec<LayoutEntry> {
    let mut by_id: BTreeMap<String, LayoutEntry> = BTreeMap::new();
    for entry in entries {
        let id = entry.id.trim();
        if id.is_empty() {
            continue;
        }
        let normalized = match &entry.position {
            Some(pos) => LayoutEntry {
                id: id.to_string(),
                col: 0,
                row: 0,
                position: Some(CanvasPosition {
                    x: if pos.x == 0.0 { 0.0 } else { pos.x },
                    y: if pos.y == 0.0 { 0.0 } else { pos.y },
                    z: pos.z,
                }),
            },
            None => LayoutEntry {
                id: id.to_string(),
                col: entry.col,
                row: entry.row,
                position: None,
            },
        };
        by_id.insert(id.to_string(), normalized);
    }
    by_id.into_values().collect()
}

fn canonical_vault_layout_fingerprint(entries: &[LayoutEntry]) -> String {
    let canonical = canonicalize_vault_layout_entries(entries);
    let bytes = serde_json::to_vec(&canonical).unwrap_or_default();
    sha256_hex(&bytes)
}

struct VaultLayoutReconcileOutcome {
    changed: bool,
    upsert_entries: Vec<LayoutEntry>,
    removed_ids: Vec<String>,
    resulting_fp: String,
    needs_repush: bool,
}

fn reconcile_vault_layout(
    local_entries: &[LayoutEntry],
    remote_entries: &[LayoutEntry],
    base_fp: Option<&str>,
) -> VaultLayoutReconcileOutcome {
    let local = canonicalize_vault_layout_entries(local_entries);
    let remote = canonicalize_vault_layout_entries(remote_entries);
    let local_fp = canonical_vault_layout_fingerprint(&local);
    let remote_fp = canonical_vault_layout_fingerprint(&remote);

    if local == remote {
        return VaultLayoutReconcileOutcome {
            changed: false,
            upsert_entries: Vec::new(),
            removed_ids: Vec::new(),
            resulting_fp: remote_fp,
            needs_repush: false,
        };
    }

    let local_modified = match base_fp {
        Some(b) => b != local_fp,
        None => !local.is_empty(),
    };

    if !local_modified {
        let remote_ids: HashSet<&str> = remote.iter().map(|e| e.id.as_str()).collect();
        let removed_ids: Vec<String> = local
            .iter()
            .filter(|e| !remote_ids.contains(e.id.as_str()))
            .map(|e| e.id.clone())
            .collect();
        return VaultLayoutReconcileOutcome {
            changed: true,
            upsert_entries: remote,
            removed_ids,
            resulting_fp: remote_fp,
            needs_repush: false,
        };
    }

    // Both sides modified offline: keep all local positions and add any remote entries missing locally
    // so concurrent card moves on two Macs never overwrite or wipe each other.
    let local_ids: HashSet<&str> = local.iter().map(|e| e.id.as_str()).collect();
    let added_from_remote: Vec<LayoutEntry> = remote
        .into_iter()
        .filter(|e| !local_ids.contains(e.id.as_str()))
        .collect();
    let changed = !added_from_remote.is_empty();
    let mut merged = local;
    merged.extend(added_from_remote.iter().cloned());
    let resulting_fp = canonical_vault_layout_fingerprint(&merged);
    let needs_repush = resulting_fp != remote_fp;

    VaultLayoutReconcileOutcome {
        changed,
        upsert_entries: added_from_remote,
        removed_ids: Vec::new(),
        resulting_fp,
        needs_repush,
    }
}

fn create_note_conflict_copy(
    title: &str,
    content: &str,
    desc: &str,
    thumb_url: Option<String>,
    thumb_hash: Option<String>,
    create_date: i64,
    update_date: i64,
) {
    let suffix = chrono::Local::now().format("%m-%d %H:%M").to_string();
    let base_title = if title.trim().is_empty() {
        "未命名笔记"
    } else {
        title.trim()
    };
    let copy_title = format!("{base_title}（冲突副本 {suffix}）");
    let _ = note_store::add_note(NoteDto {
        id: None,
        title: Some(copy_title),
        content: content.to_string(),
        content_length: Some(content.len()),
        content_hash: None,
        desc: Some(desc.to_string()),
        hash: Some(uuid::Uuid::new_v4().to_string()),
        thumb_url,
        thumb_hash,
        unread: Some(0),
        is_delete: Some(false),
        create_date: Some(create_date),
        update_date: Some(update_date.max(now_unix_ms())),
        last_visit_date: Some(0),
        yjs_state_b64: None,
    });
}

fn extract_raw_bytes_from_file(file: &NoteFileDto) -> Option<Vec<u8>> {
    let b64_raw = file.base64.as_deref()?.trim();
    if b64_raw.is_empty() {
        return None;
    }
    let clean = match b64_raw.find(";base64,") {
        Some(idx) => &b64_raw[idx + 8..],
        None => b64_raw,
    };
    BASE64.decode(clean.trim()).ok()
}

fn emit_sync_progress<R: tauri::Runtime>(app: &AppHandle<R>, ev: &CloudSyncProgressEvent) {
    let _ = app.emit_all(EVENT_SYNC_PROGRESS, ev);
}

async fn post_cloud_job_status(
    client: &Client,
    base: &str,
    auth_proof: &str,
    ev: &CloudSyncProgressEvent,
) {
    let _ = client
        .post(format!("{base}/api/sync/status"))
        .bearer_auth(auth_proof)
        .timeout(Duration::from_secs(6))
        .json(ev)
        .send()
        .await;
}

struct StagedPullEntry {
    rec: PullRecord,
    rec_key: String,
    prev_rev: u64,
    plaintext: Zeroizing<Vec<u8>>,
}

fn normalize_note_body_for_match(s: &str) -> String {
    s.replace("\r\n", "\n")
}

/// Pass A of cloud-to-local recovery (runs BEFORE applying staged cloud records):
/// Re-attaches locally mutated `note.hash` rows back to their canonical cloud hashes in-place
/// (preserving `note.id`, `note_image_config`, `note_tags`, `note_visits`, and any strictly-newer
/// post-incident local edits without creating duplicates).
fn restore_mutated_note_hashes_for_cloud_recovery_at(
    db_path: &Path,
    cloud_live_notes: &HashMap<String, SyncedNotePayload>,
    local_note_by_hash: &mut HashMap<String, NoteDto>,
) -> usize {
    if cloud_live_notes.is_empty() {
        return 0;
    }

    let mut orphans: Vec<(String, NoteDto)> = local_note_by_hash
        .iter()
        .filter(|(h, _)| !cloud_live_notes.contains_key(*h))
        .map(|(h, n)| (h.clone(), n.clone()))
        .collect();
    if orphans.is_empty() {
        return 0;
    }
    orphans.sort_by_key(|(_, n)| n.id.unwrap_or(i64::MAX));

    let mut cloud_create_counts: HashMap<i64, usize> = HashMap::new();
    for p in cloud_live_notes.values() {
        if p.create_date > 0 {
            *cloud_create_counts.entry(p.create_date).or_insert(0) += 1;
        }
    }
    let mut orphan_create_counts: HashMap<i64, usize> = HashMap::new();
    for (_, n) in &orphans {
        let cd = n.create_date.unwrap_or(0);
        if cd > 0 {
            *orphan_create_counts.entry(cd).or_insert(0) += 1;
        }
    }

    let mut missing_cloud: Vec<(&String, &SyncedNotePayload)> = cloud_live_notes
        .iter()
        .filter(|(h, _)| !local_note_by_hash.contains_key(*h))
        .collect();
    missing_cloud.sort_by(|a, b| a.0.cmp(b.0));

    let mut consumed_orphan_idx: HashSet<usize> = HashSet::new();
    let orphan_norm_bodies: Vec<String> = orphans
        .iter()
        .map(|(_, n)| normalize_note_body_for_match(&n.content))
        .collect();

    let mut restored = 0usize;
    for tier in 1..=4 {
        for (cloud_hash, cloud_note) in &missing_cloud {
            if local_note_by_hash.contains_key(*cloud_hash) {
                continue;
            }
            let cloud_body = normalize_note_body_for_match(&cloud_note.content);
            let cloud_title = cloud_note.title.trim();

            let matched_idx = orphans.iter().enumerate().position(|(idx, (_, orphan))| {
                if consumed_orphan_idx.contains(&idx) {
                    return false;
                }
                let o_cd = orphan.create_date.unwrap_or(0);
                let o_title = orphan.title.as_deref().unwrap_or("").trim();
                let o_del = orphan.is_delete.unwrap_or(false);
                match tier {
                    1 => {
                        cloud_note.create_date > 0
                            && o_cd == cloud_note.create_date
                            && o_del == cloud_note.is_delete
                            && orphan_norm_bodies[idx] == cloud_body
                    }
                    2 => {
                        cloud_note.create_date > 0
                            && o_cd == cloud_note.create_date
                            && o_title == cloud_title
                    }
                    3 => {
                        !cloud_body.trim().is_empty()
                            && o_del == cloud_note.is_delete
                            && o_title == cloud_title
                            && orphan_norm_bodies[idx] == cloud_body
                    }
                    4 => {
                        cloud_note.create_date > 0
                            && o_cd == cloud_note.create_date
                            && cloud_create_counts.get(&cloud_note.create_date).copied().unwrap_or(0) == 1
                            && orphan_create_counts.get(&o_cd).copied().unwrap_or(0) == 1
                    }
                    _ => false,
                }
            });

            if let Some(idx) = matched_idx {
                let (old_hash, mut orphan) = orphans[idx].clone();
                if let Some(orphan_id) = orphan.id {
                    if let Ok(true) = note_store::restore_note_hash_for_cloud_recovery_at(
                        db_path,
                        orphan_id,
                        cloud_hash,
                    ) {
                        consumed_orphan_idx.insert(idx);
                        local_note_by_hash.remove(&old_hash);
                        orphan.hash = Some((*cloud_hash).clone());
                        local_note_by_hash.insert((*cloud_hash).clone(), orphan);
                        restored += 1;
                    }
                }
            }
        }
    }
    restored
}

/// Pass B of cloud-to-local recovery (runs AFTER staged cloud records are hydrated):
/// Removes exact byte-for-byte duplicate orphan rows left over from a prior hash-rewrite +
/// real-time index bounce, migrating any `note_image_config` rows to the canonical cloud-hash note.
fn dedup_exact_orphan_notes_after_cloud_recovery_at(
    db_path: &Path,
    cloud_live_notes: &HashMap<String, SyncedNotePayload>,
) -> usize {
    if cloud_live_notes.is_empty() {
        return 0;
    }
    let Ok(all_notes) = note_store::get_all_notes_at(db_path) else {
        return 0;
    };
    let mut canonicals: Vec<(i64, i64, String, String, bool)> = Vec::new();
    let mut orphans: Vec<&NoteDto> = Vec::new();

    for n in &all_notes {
        let h = n.hash.as_deref().map(str::trim).unwrap_or("");
        if !h.is_empty() && cloud_live_notes.contains_key(h) {
            if let Some(id) = n.id {
                canonicals.push((
                    id,
                    n.create_date.unwrap_or(0),
                    n.title.as_deref().unwrap_or("").trim().to_string(),
                    normalize_note_body_for_match(&n.content),
                    n.is_delete.unwrap_or(false),
                ));
            }
        } else {
            orphans.push(n);
        }
    }

    let mut deduped = 0usize;
    for orphan in orphans {
        let Some(orphan_id) = orphan.id else {
            continue;
        };
        let o_cd = orphan.create_date.unwrap_or(0);
        if o_cd <= 0 {
            continue;
        }
        let o_title = orphan.title.as_deref().unwrap_or("").trim();
        let o_del = orphan.is_delete.unwrap_or(false);
        let o_body = normalize_note_body_for_match(&orphan.content);

        if let Some((cid, _, _, _, _)) = canonicals.iter().find(|(cid, cd, title, body, is_del)| {
            *cid != orphan_id && *cd == o_cd && title == o_title && *is_del == o_del && body == &o_body
        }) {
            if let Ok(true) = note_store::merge_duplicate_orphan_note_into_canonical_at(
                db_path,
                orphan_id,
                *cid,
            ) {
                deduped += 1;
            }
        }
    }
    deduped
}

#[derive(Default)]
struct PullGuardImpact {
    notes_deleted: usize,
    notes_shrunk: usize,
    bookmarks_deleted: usize,
    vault_deleted: usize,
    whiteboards_deleted: usize,
    severe_empty_wipe: bool,
    sample_items: Vec<String>,
}

fn push_sample(samples: &mut Vec<String>, item: String) {
    if samples.len() < 8 && !samples.contains(&item) {
        samples.push(item);
    }
}

fn evaluate_pull_guard(
    cfg: &CloudSyncStoredConfig,
    impact: &PullGuardImpact,
    local_total: usize,
) -> Option<SyncSafetyAlert> {
    if !cfg.safety_guard_enabled {
        return None;
    }
    let total_del =
        impact.notes_deleted + impact.bookmarks_deleted + impact.vault_deleted + impact.whiteboards_deleted;
    let pct = if local_total > 0 {
        (total_del as f64) * 100.0 / (local_total as f64)
    } else {
        0.0
    };
    let max_cnt = cfg.safety_max_delete_count.max(1);
    let max_pct = cfg.safety_max_delete_pct.max(1) as f64;

    let hit_threshold = total_del >= max_cnt && pct >= max_pct;
    let hit_small_wipe = local_total >= 5 && total_del >= 5 && total_del * 2 >= local_total;

    if hit_threshold || hit_small_wipe {
        return Some(SyncSafetyAlert {
            kind: "pull_mass_delete".into(),
            direction: "pull".into(),
            triggered_at: now_unix_ms() as u64,
            title: "云端下发异常大批量删除，已自动熔断保护本地数据".into(),
            summary: format!(
                "本次拉取将删除本地 {} 条数据（占总量 {:.1}%，已触发安全门槛 ≥{} 条且 ≥{}%：笔记 {} / 书签 {} / 密码 {}）。同步已暂停且未改动任何本地数据。",
                total_del,
                pct,
                max_cnt,
                cfg.safety_max_delete_pct,
                impact.notes_deleted,
                impact.bookmarks_deleted,
                impact.vault_deleted
            ),
            affected_count: total_del,
            local_total,
            pct: (pct * 10.0).round() / 10.0,
            notes_deleted: impact.notes_deleted,
            notes_shrunk: impact.notes_shrunk,
            bookmarks_deleted: impact.bookmarks_deleted,
            vault_deleted: impact.vault_deleted,
            whiteboards_deleted: impact.whiteboards_deleted,
            sample_items: impact.sample_items.clone(),
        });
    }

    if cfg.safety_protect_shrink && (impact.notes_shrunk >= 3 || impact.severe_empty_wipe) {
        let shrink_pct = if local_total > 0 {
            (impact.notes_shrunk as f64) * 100.0 / (local_total as f64)
        } else {
            0.0
        };
        return Some(SyncSafetyAlert {
            kind: "pull_mass_shrink".into(),
            direction: "pull".into(),
            triggered_at: now_unix_ms() as u64,
            title: "检测到云端覆盖导致长笔记内容异常清空/骤减".into(),
            summary: format!(
                "云端有 {} 篇长笔记正文出现断崖式缩水或被覆盖为空内容，已自动拦截以防线上 Bug 破坏本地原文。",
                impact.notes_shrunk
            ),
            affected_count: impact.notes_shrunk,
            local_total,
            pct: (shrink_pct * 10.0).round() / 10.0,
            notes_deleted: impact.notes_deleted,
            notes_shrunk: impact.notes_shrunk,
            bookmarks_deleted: impact.bookmarks_deleted,
            vault_deleted: impact.vault_deleted,
            whiteboards_deleted: impact.whiteboards_deleted,
            sample_items: impact.sample_items.clone(),
        });
    }

    None
}

fn evaluate_push_guard(
    cfg: &CloudSyncStoredConfig,
    notes_deleted: usize,
    bookmarks_deleted: usize,
    vault_deleted: usize,
    whiteboards_deleted: usize,
    synced_total: usize,
    samples: Vec<String>,
) -> Option<SyncSafetyAlert> {
    if !cfg.safety_guard_enabled {
        return None;
    }
    let total_del = notes_deleted + bookmarks_deleted + vault_deleted + whiteboards_deleted;
    let pct = if synced_total > 0 {
        (total_del as f64) * 100.0 / (synced_total as f64)
    } else {
        0.0
    };
    let max_cnt = cfg.safety_max_delete_count.max(1);
    let max_pct = cfg.safety_max_delete_pct.max(1) as f64;
    let hit_threshold = total_del >= max_cnt && pct >= max_pct;
    let hit_small_wipe = synced_total >= 5 && total_del >= 5 && total_del * 2 >= synced_total;

    if hit_threshold || hit_small_wipe {
        return Some(SyncSafetyAlert {
            kind: "push_mass_delete".into(),
            direction: "push".into(),
            triggered_at: now_unix_ms() as u64,
            title: "本地即将向云端推送异常大批量删除，已自动熔断".into(),
            summary: format!(
                "检测到本次将向云端删除 {} 条已同步记录（占 {:.1}%：笔记 {} / 白板 {} / 书签 {} / 密码 {}），已暂停推送以防误清空云端。",
                total_del, pct, notes_deleted, whiteboards_deleted, bookmarks_deleted, vault_deleted
            ),
            affected_count: total_del,
            local_total: synced_total,
            pct: (pct * 10.0).round() / 10.0,
            notes_deleted,
            notes_shrunk: 0,
            bookmarks_deleted,
            vault_deleted,
            whiteboards_deleted,
            sample_items: samples,
        });
    }
    None
}

fn evaluate_cloud_reset_guard(
    cfg: &CloudSyncStoredConfig,
    remote_latest_rev: u64,
    local_total: usize,
) -> Option<SyncSafetyAlert> {
    if !cfg.safety_guard_enabled || !cfg.safety_detect_cloud_reset {
        return None;
    }
    if cfg.last_sync_rev > 0 && remote_latest_rev < cfg.last_sync_rev {
        return Some(SyncSafetyAlert {
            kind: "cloud_reset".into(),
            direction: "cloud_reset".into(),
            triggered_at: now_unix_ms() as u64,
            title: "检测到云端版本回退或已被清空重置".into(),
            summary: format!(
                "本地已同步至 rev #{}，但云端当前仅为 rev #{}（云端数据库可能被清空、重建或回滚）。已自动暂停同步以保护本地 {} 条数据；确认无误后可一键「以本地为准重新覆盖云端」。",
                cfg.last_sync_rev, remote_latest_rev, local_total
            ),
            affected_count: local_total,
            local_total,
            pct: 100.0,
            notes_deleted: 0,
            notes_shrunk: 0,
            bookmarks_deleted: 0,
            vault_deleted: 0,
            whiteboards_deleted: 0,
            sample_items: vec![format!("本地版本 rev #{} → 云端版本 rev #{}", cfg.last_sync_rev, remote_latest_rev)],
        });
    }
    None
}

/// Runs a full bidirectional E2EE delta sync (Pull -> Guard -> Apply -> Diff -> Guard -> Push)
/// with real-time Desktop & Cloud Worker progress reporting and resumable batch checkpoints.
pub async fn sync_now<R: tauri::Runtime>(app: &AppHandle<R>, vault_state: &VaultState) -> Result<CloudSyncRunReport, String> {
    sync_now_with_options(app, vault_state, SyncOptions::default()).await
}

pub async fn sync_now_with_options<R: tauri::Runtime>(
    app: &AppHandle<R>,
    vault_state: &VaultState,
    opts: SyncOptions,
) -> Result<CloudSyncRunReport, String> {
    let mut cfg = load_stored_config();
    if !cfg.enabled {
        return Err("云端模式已关闭，当前为纯本地运行".to_string());
    }
    let base = endpoint_base(&cfg)?;
    let (smk, salt, auth_proof) = decode_sync_keys(&cfg)?;
    let data_keys = derive_data_keys(&smk, &salt);
    let client = build_sync_client()?;

    // Take an automatic pre-sync safety snapshot whenever user explicitly approves a bypassed
    // destructive sync, triggers local-to-cloud override, or restores local from cloud.
    if opts.bypass_safety_guard || opts.force_push_local_authority || opts.force_pull_cloud_authority {
        let note = if opts.force_push_local_authority {
            "以本地强制覆盖云端前自动保护快照"
        } else if opts.force_pull_cloud_authority {
            "以云端恢复本地前自动保护快照"
        } else {
            "放行高风险同步前自动保护快照"
        };
        let _ = tokio::task::spawn_blocking(move || crate::services::backup::create_snapshot("pre_sync", note)).await;
    }

    let job_id = uuid::Uuid::new_v4().to_string();
    let device_name = super::desktop_client_identity().name.clone();
    let mut last_cloud_report = Instant::now() - Duration::from_secs(10);

    let make_ev = |state: &str,
                   phase: &str,
                   label: String,
                   current: usize,
                   total: usize,
                   pct: u8,
                   pulled: usize,
                   pushed: usize,
                   assets_done: usize,
                   assets_total: usize,
                   detail: String| CloudSyncProgressEvent {
        job_id: job_id.clone(),
        device: device_name.clone(),
        state: state.to_string(),
        phase: phase.to_string(),
        label,
        current,
        total,
        pct,
        pulled,
        pushed,
        assets_done,
        assets_total,
        detail,
    };

    let ev_start = make_ev(
        "running",
        "quota",
        "准备检查云端增量变更…".into(),
        0,
        0,
        5,
        0,
        0,
        0,
        0,
        "边缘止损熔断由云端 Worker 自动实时护航".into(),
    );
    emit_sync_progress(app, &ev_start);
    // Avoid wasting 1 Worker request + 1 D1 write on idle no-op sync checks; only report live job
    // status to cloud once actual pull/push traffic begins!
    // Pre-flight stop-loss is already enforced atomically on /api/sync/pull & /api/sync/push (HTTP 429).
    let pre_quota: Option<CloudQuotaSnapshot> = None;

    let mut pulled_count = 0usize;
    let mut pushed_count = 0usize;
    let mut assets_uploaded = 0usize;
    let mut assets_downloaded = 0usize;
    let vault_unlocked = vault_state.is_unlocked() && vault_db_path().is_some();

    // ==================== 1. PULL REMOTE DELTA (Stage -> Safety Guard -> Apply) ====================
    let ev_pull = make_ev(
        "running",
        "pull",
        if opts.force_push_local_authority {
            "正在核对云端记录（以本地为准覆盖模式）…".into()
        } else if opts.force_pull_cloud_authority {
            "正在以云端为准全量恢复本地数据…".into()
        } else {
            "正在拉取云端增量变更…".into()
        },
        0,
        0,
        14,
        0,
        0,
        0,
        0,
        if opts.force_push_local_authority {
            "跳过云端覆写，准备以本地数据为权威覆盖云端".into()
        } else if opts.force_pull_cloud_authority {
            "从云端版本 rev #0 拉取完整记录并智能对齐本地数据".into()
        } else {
            format!("从版本 rev #{} 增量拉取", cfg.last_sync_rev)
        },
    );
    emit_sync_progress(app, &ev_pull);

    // Strictly fail if local DB cannot be read — NEVER treat a DB error as an empty library!
    let local_notes = note_store::get_all_notes()
        .map_err(|e| format!("读取本地笔记库失败，已中止同步以防误删: {e}"))?;
    let active_local_notes = local_notes
        .iter()
        .filter(|n| !n.is_delete.unwrap_or(false))
        .count();
    let mut local_note_by_hash: HashMap<String, NoteDto> = HashMap::new();
    for n in local_notes {
        if let Some(h) = n.hash.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            local_note_by_hash.insert(h.to_string(), n);
        }
    }

    let local_files = note_store::get_all_file_summaries()
        .map_err(|e| format!("读取本地附件元数据失败，已中止同步: {e}"))?;
    let mut local_file_hashes: HashSet<String> = local_files
        .iter()
        .map(|f| f.hash.to_ascii_lowercase())
        .collect();
    drop(local_files);

    let local_board_snapshot = bookmark::get_board()
        .map_err(|e| format!("读取本地书签库失败，已中止同步以防误删: {e}"))?;
    let local_bookmark_ids: HashSet<String> = local_board_snapshot
        .items
        .iter()
        .map(|i| i.id.clone())
        .collect();
    let local_bookmark_count = local_bookmark_ids.len();
    drop(local_board_snapshot);

    let local_vault_count = if vault_unlocked {
        vault_db_path()
            .and_then(|vp| vault::open_existing(&vp).ok())
            .and_then(|vconn| {
                vault_state
                    .with_session(|session| vault::list(&vconn, session))
                    .ok()
            })
            .map(|items| items.into_iter().filter(|i| i.deleted_at.is_none()).count())
            .unwrap_or(0)
    } else {
        0
    };
    let local_whiteboards = whiteboard::list_all_board_records()
        .map_err(|e| format!("读取本地白板库失败，已中止同步以防误删: {e}"))?;
    let mut local_wb_by_id: HashMap<String, WhiteboardRecord> = HashMap::new();
    for wb in local_whiteboards {
        local_wb_by_id.insert(wb.id.clone(), wb);
    }
    let local_wb_count = local_wb_by_id.len();
    let mut local_wb_asset_ids: HashSet<String> = whiteboard::list_local_asset_ids()
        .unwrap_or_default()
        .into_iter()
        .collect();

    let local_total_entities =
        active_local_notes + local_bookmark_count + local_vault_count + local_wb_count;

    let mut highest_rev = cfg.last_sync_rev;
    let mut notes_changed = false;
    let mut whiteboards_changed = false;
    let mut bookmarks_changed = false;
    let mut vault_changed = false;
    let mut trashed_note_ids: Vec<i64> = Vec::new();
    let mut remote_live_keys_for_override: HashSet<String> = HashSet::new();

    if opts.force_push_local_authority {
        // Authoritative local-to-cloud mode: scan remote live keys read-only (zero local mutations!)
        // so we know which stray cloud records need tombstones.
        let mut scan_cursor = 0u64;
        let mut remote_latest = 0u64;
        loop {
            let pull_resp = client
                .get(format!("{base}/api/sync/pull?since={scan_cursor}&limit=500"))
                .bearer_auth(&*auth_proof)
                .send()
                .await
                .map_err(|e| format!("读取云端记录目录失败: {e}"))?;
            let st = pull_resp.status();
            let text = pull_resp.text().await.unwrap_or_default();
            if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                cfg.last_sync_error = Some(stop_msg.clone());
                let _ = save_stored_config(&cfg);
                let q = fetch_quota().await.ok();
                return Ok(CloudSyncRunReport {
                    ok: false,
                    pulled: 0,
                    pushed: 0,
                    assets_uploaded: 0,
                    assets_downloaded: 0,
                    vault_synced: false,
                    stop_loss_tripped: true,
                    safety_guard_tripped: false,
                    safety_alert: None,
                    latest_rev: highest_rev,
                    message: stop_msg,
                    quota: q,
                    status: super::get_public_status(),
                });
            }
            if !st.is_success() {
                return Err(format!("读取云端记录目录失败（HTTP {}）", st.as_u16()));
            }
            let parsed: PullResp =
                serde_json::from_str(&text).map_err(|e| format!("解析云端目录失败: {e}"))?;
            if !parsed.ok {
                return Err("云端返回目录异常".to_string());
            }
            if parsed.latest_rev > remote_latest {
                remote_latest = parsed.latest_rev;
            }
            for rec in &parsed.records {
                let k = format!("{}:{}", rec.entity_type, rec.entity_id);
                if rec.deleted {
                    remote_live_keys_for_override.remove(&k);
                } else {
                    remote_live_keys_for_override.insert(k);
                }
            }
            if !parsed.has_more || parsed.next_cursor <= scan_cursor {
                break;
            }
            scan_cursor = parsed.next_cursor;
        }
        highest_rev = remote_latest;
        // Reset fingerprints so EVERY live local record is pushed authoritatively
        cfg.sync_fingerprints.clear();
        cfg.sync_cursors.clear();
        cfg.last_sync_rev = remote_latest;
        if vault_unlocked {
            cfg.vault_sync_rev = remote_latest;
        }
    } else {
        // Normal delta pull: stage & decrypt everything in memory first, evaluate safety guard,
        // and ONLY mutate local SQLite if the guard passes!
        let mut cursor = if opts.force_pull_cloud_authority {
            0
        } else if vault_unlocked && cfg.vault_sync_rev < cfg.last_sync_rev {
            cfg.vault_sync_rev
        } else {
            cfg.last_sync_rev
        };
        let mut staged: Vec<StagedPullEntry> = Vec::new();
        let mut impact = PullGuardImpact::default();
        let mut first_page = true;

        loop {
            let pull_resp = client
                .get(format!("{base}/api/sync/pull?since={cursor}&limit=200"))
                .bearer_auth(&*auth_proof)
                .header(
                    "X-Racoon-Task",
                    if opts.force_pull_cloud_authority {
                        "desktop:cloud_recovery_pull"
                    } else {
                        "desktop:delta_sync_pull"
                    },
                )
                .send()
                .await
                .map_err(|e| format!("拉取云端增量失败: {e}"))?;
            let st = pull_resp.status();
            let text = pull_resp.text().await.unwrap_or_default();
            if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                cfg.last_sync_error = Some(stop_msg.clone());
                let _ = save_stored_config(&cfg);
                let q = fetch_quota().await.ok();
                return Ok(CloudSyncRunReport {
                    ok: false,
                    pulled: pulled_count,
                    pushed: 0,
                    assets_uploaded: 0,
                    assets_downloaded,
                    vault_synced: false,
                    stop_loss_tripped: true,
                    safety_guard_tripped: false,
                    safety_alert: None,
                    latest_rev: highest_rev,
                    message: stop_msg,
                    quota: q,
                    status: super::get_public_status(),
                });
            }
            if !st.is_success() {
                return Err(format!("拉取云端增量失败（HTTP {}）", st.as_u16()));
            }
            let parsed: PullResp =
                serde_json::from_str(&text).map_err(|e| format!("解析拉取结果失败: {e}"))?;
            if !parsed.ok {
                return Err("云端返回拉取异常".to_string());
            }

            // Detect cloud wipe / rollback before applying anything!
            if first_page && !opts.bypass_safety_guard && !opts.force_pull_cloud_authority {
                if let Some(alert) =
                    evaluate_cloud_reset_guard(&cfg, parsed.latest_rev, local_total_entities)
                {
                    cfg.safety_guard_alert = Some(alert.clone());
                    cfg.auto_sync_paused_kind = Some("safety_guard".into());
                    cfg.auto_sync_paused_reason = Some(alert.summary.clone());
                    cfg.last_sync_error = Some(alert.summary.clone());
                    let _ = save_stored_config(&cfg);
                    let ev_guard = make_ev(
                        "error",
                        "error",
                        alert.title.clone(),
                        0,
                        0,
                        100,
                        0,
                        0,
                        0,
                        0,
                        alert.summary.clone(),
                    );
                    emit_sync_progress(app, &ev_guard);
                    return Ok(CloudSyncRunReport {
                        ok: false,
                        pulled: 0,
                        pushed: 0,
                        assets_uploaded: 0,
                        assets_downloaded: 0,
                        vault_synced: false,
                        stop_loss_tripped: false,
                        safety_guard_tripped: true,
                        safety_alert: Some(alert.clone()),
                        latest_rev: cfg.last_sync_rev,
                        message: alert.summary,
                        quota: pre_quota,
                        status: super::get_public_status(),
                    });
                }
            }
            first_page = false;

            if parsed.latest_rev > highest_rev {
                highest_rev = parsed.latest_rev;
            }

            for rec in parsed.records {
                let rec_key = format!("{}:{}", rec.entity_type, rec.entity_id);
                let prev_rev = cfg.sync_cursors.get(&rec_key).copied().unwrap_or(0);
                let is_vault_entity =
                    rec.entity_type == "vault_item" || rec.entity_type == "vault_layout";
                if !opts.force_pull_cloud_authority
                    && rec.rev <= prev_rev
                    && !(is_vault_entity && vault_unlocked && rec.rev > cfg.vault_sync_rev)
                {
                    continue;
                }

                let mut plaintext = if rec.deleted && rec.ciphertext_b64.is_empty() {
                    Zeroizing::new(Vec::new())
                } else {
                    match decrypt_record(
                        &data_keys.record_key,
                        &rec.entity_type,
                        &rec.entity_id,
                        &rec.ciphertext_b64,
                    ) {
                        Ok(pt) => pt,
                        Err(_) => continue,
                    }
                };

                // Transparently resolve R2 encrypted overflow records (>800KB notes stored in R2)
                if !plaintext.is_empty() && cfg.r2_enabled {
                    if let Ok(ptr_val) = serde_json::from_slice::<Value>(&plaintext) {
                        if let Some(ov_hash) = ptr_val
                            .get("__r2_overflow_hash")
                            .and_then(Value::as_str)
                            .map(|s| s.trim().to_ascii_lowercase())
                            .filter(|s| s.len() >= 16)
                        {
                            cfg.overflow_hashes
                                .insert(format!("{}:{}", rec.entity_type, rec.entity_id), ov_hash.clone());
                            if let Ok(resp) = client
                                .get(format!("{base}/api/assets/{ov_hash}"))
                                .bearer_auth(&*auth_proof)
                                .send()
                                .await
                            {
                                if resp.status().is_success() {
                                    if let Ok(blob) = resp.bytes().await {
                                        if let Ok(raw) =
                                            decrypt_asset(&data_keys.asset_key, &ov_hash, &blob)
                                        {
                                            plaintext = Zeroizing::new(raw);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Evaluate destructive impact BEFORE applying to local SQLite
                match rec.entity_type.as_str() {
                    "note" => {
                        if rec.deleted {
                            if let Some(existing) = local_note_by_hash.get(&rec.entity_id) {
                                if !existing.is_delete.unwrap_or(false) {
                                    impact.notes_deleted += 1;
                                    let t = existing
                                        .title
                                        .as_deref()
                                        .filter(|s| !s.trim().is_empty())
                                        .unwrap_or("未命名笔记");
                                    push_sample(&mut impact.sample_items, format!("删除笔记：{t}"));
                                }
                            }
                        } else if let Ok(p) = serde_json::from_slice::<SyncedNotePayload>(&plaintext)
                        {
                            if let Some(existing) = local_note_by_hash.get(&p.hash) {
                                let local_upd = existing.update_date.unwrap_or(0);
                                let trash_state_changed =
                                    existing.is_delete.unwrap_or(false) != p.is_delete;
                                if p.is_delete && !existing.is_delete.unwrap_or(false) {
                                    impact.notes_deleted += 1;
                                    let t = existing
                                        .title
                                        .as_deref()
                                        .filter(|s| !s.trim().is_empty())
                                        .unwrap_or("未命名笔记");
                                    push_sample(&mut impact.sample_items, format!("移入回收站：{t}"));
                                } else if !p.is_delete
                                    && (p.update_date >= local_upd || trash_state_changed)
                                {
                                    let old_len = existing.content.trim().chars().count();
                                    let new_len = p.content.trim().chars().count();
                                    if old_len >= 200 && new_len * 5 < old_len {
                                        impact.notes_shrunk += 1;
                                        if old_len >= 500 && new_len == 0 {
                                            impact.severe_empty_wipe = true;
                                        }
                                        let t = existing
                                            .title
                                            .as_deref()
                                            .filter(|s| !s.trim().is_empty())
                                            .unwrap_or("未命名笔记");
                                        push_sample(
                                            &mut impact.sample_items,
                                            format!("内容骤减：{t}（{old_len}字 → {new_len}字）"),
                                        );
                                    }
                                }
                            }
                        }
                    }
                    "bookmark_item" => {
                        if rec.deleted && local_bookmark_ids.contains(&rec.entity_id) {
                            impact.bookmarks_deleted += 1;
                            push_sample(
                                &mut impact.sample_items,
                                format!("删除书签：{}", rec.entity_id),
                            );
                        }
                    }
                    "whiteboard" => {
                        if rec.deleted && rec.entity_id != whiteboard::QUICK_STICKY_BOARD_ID {
                            if let Some(existing) = local_wb_by_id.get(&rec.entity_id) {
                                impact.whiteboards_deleted += 1;
                                push_sample(
                                    &mut impact.sample_items,
                                    format!("删除白板：{}", existing.title),
                                );
                            }
                        }
                    }
                    "vault_item" => {
                        if vault_unlocked {
                            let is_del = rec.deleted
                                || serde_json::from_slice::<SyncedVaultPayload>(&plaintext)
                                    .map(|vp| vp.deleted_at.is_some())
                                    .unwrap_or(false);
                            if is_del {
                                impact.vault_deleted += 1;
                                push_sample(
                                    &mut impact.sample_items,
                                    format!("删除密码条目：{}", rec.entity_id),
                                );
                            }
                        }
                    }
                    _ => {}
                }

                staged.push(StagedPullEntry {
                    rec,
                    rec_key,
                    prev_rev,
                    plaintext,
                });
            }

            if !parsed.has_more || parsed.next_cursor <= cursor {
                break;
            }
            cursor = parsed.next_cursor;
        }

        // Pull Safety Guard check BEFORE mutating a single local row!
        if !opts.bypass_safety_guard && !opts.force_pull_cloud_authority {
            if let Some(alert) = evaluate_pull_guard(&cfg, &impact, local_total_entities) {
                cfg.safety_guard_alert = Some(alert.clone());
                cfg.auto_sync_paused_kind = Some("safety_guard".into());
                cfg.auto_sync_paused_reason = Some(alert.summary.clone());
                cfg.last_sync_error = Some(alert.summary.clone());
                let _ = save_stored_config(&cfg);
                let ev_guard = make_ev(
                    "error",
                    "error",
                    alert.title.clone(),
                    0,
                    0,
                    100,
                    0,
                    0,
                    0,
                    0,
                    alert.summary.clone(),
                );
                emit_sync_progress(app, &ev_guard);
                return Ok(CloudSyncRunReport {
                    ok: false,
                    pulled: 0,
                    pushed: 0,
                    assets_uploaded: 0,
                    assets_downloaded: 0,
                    vault_synced: false,
                    stop_loss_tripped: false,
                    safety_guard_tripped: true,
                    safety_alert: Some(alert.clone()),
                    latest_rev: cfg.last_sync_rev,
                    message: alert.summary,
                    quota: pre_quota,
                    status: super::get_public_status(),
                });
            }
        }

        // When recovering local from cloud (`force_pull_cloud_authority`), collect all live cloud
        // notes and re-attach any locally mutated note hashes in-place BEFORE applying staged records.
        let mut cloud_live_notes_for_recovery: HashMap<String, SyncedNotePayload> = HashMap::new();
        if opts.force_pull_cloud_authority {
            for entry in &staged {
                if entry.rec.entity_type == "note" {
                    if entry.rec.deleted {
                        cloud_live_notes_for_recovery.remove(&entry.rec.entity_id);
                    } else if let Ok(p) = serde_json::from_slice::<SyncedNotePayload>(&entry.plaintext) {
                        cloud_live_notes_for_recovery.insert(p.hash.clone(), p);
                    }
                }
            }
            if let Ok(db_path) = crate::services::app_db::default_db_path() {
                let restored_hashes = restore_mutated_note_hashes_for_cloud_recovery_at(
                    &db_path,
                    &cloud_live_notes_for_recovery,
                    &mut local_note_by_hash,
                );
                if restored_hashes > 0 {
                    notes_changed = true;
                    pulled_count += restored_hashes;
                }
            }
        }

        let local_purged_trash_hashes = note_store::list_trashed_purge_hashes().unwrap_or_default();

        // Guard passed -> commit staged pull records with fine-grained 3-way reconciliation
        for entry in staged {
            let rec = entry.rec;
            let rec_key = entry.rec_key;
            let prev_rev = entry.prev_rev;
            let remote_unchanged_replay = opts.force_pull_cloud_authority && rec.rev <= prev_rev;
            let plaintext = entry.plaintext;

            match rec.entity_type.as_str() {
                "note" => {
                    let base_fp = cfg.sync_fingerprints.get(&rec_key).map(String::as_str);
                    if rec.deleted {
                        if remote_unchanged_replay {
                            // Cloud tombstone already predates last sync: clean up stale sync_fingerprints
                            // without deleting any locally re-created note.
                            cfg.sync_fingerprints.remove(&rec_key);
                            cfg.sync_cursors.insert(rec_key, rec.rev);
                            continue;
                        }
                        let live_existing = local_note_by_hash
                            .get(&rec.entity_id)
                            .cloned()
                            .or_else(|| note_store::get_note_by_hash(&rec.entity_id).ok().flatten());
                        if let Some(existing) = live_existing.as_ref() {
                            let local_fp = note_local_fingerprint(existing);
                            let local_modified = is_note_locally_modified(
                                base_fp,
                                local_fp.as_deref(),
                                existing.title.as_deref().unwrap_or(""),
                                None,
                            );
                            let local_upd = existing.update_date.unwrap_or(0);
                            let local_active = !existing.is_delete.unwrap_or(false);
                            // Modify wins over delete when local was edited more recently than remote deletion
                            if local_active && local_modified && rec.updated_at > 0 && local_upd > rec.updated_at {
                                cfg.sync_fingerprints.remove(&rec_key);
                            } else {
                                if let Some(id) = existing.id {
                                    // Cloud tombstone (`rec.deleted == true`) means permanent purge,
                                    // NOT move-to-trash! Soft-deleting here left an `is_delete = 1` row
                                    // with no fingerprint, causing Phase 2 to immediately resurrect it
                                    // back into cloud Trash on the very same sync cycle.
                                    let _ = note_store::delete_note(id, true);
                                    let _ = note_store::clear_trashed_purge_hashes(&[rec.entity_id.clone()]);
                                    local_note_by_hash.remove(&rec.entity_id);
                                    trashed_note_ids.push(id);
                                    notes_changed = true;
                                    pulled_count += 1;
                                }
                                cfg.sync_fingerprints.remove(&rec_key);
                                cfg.overflow_hashes.remove(&rec_key);
                            }
                        } else {
                            let _ = note_store::clear_trashed_purge_hashes(&[rec.entity_id.clone()]);
                            cfg.sync_fingerprints.remove(&rec_key);
                            cfg.overflow_hashes.remove(&rec_key);
                        }
                    } else if let Ok(p) = serde_json::from_slice::<SyncedNotePayload>(&plaintext) {
                        let fp = canonical_note_fingerprint(&p.hash, &p.title, &p.content, p.is_delete);
                        // Re-check live SQLite by hash in case WebSocket (`note:_index`) inserted
                        // this note while Phase 1 HTTP pull was in flight (prevents duplicate rows).
                        let live_existing = local_note_by_hash
                            .get(&p.hash)
                            .cloned()
                            .or_else(|| note_store::get_note_by_hash(&p.hash).ok().flatten());
                        if let Some(existing) = live_existing.as_ref() {
                            local_note_by_hash.insert(p.hash.clone(), existing.clone());
                            let local_fp = note_local_fingerprint(existing);
                            let local_modified = is_note_locally_modified(
                                base_fp,
                                local_fp.as_deref(),
                                existing.title.as_deref().unwrap_or(""),
                                Some(&p.title),
                            );
                            let local_upd = existing.update_date.unwrap_or(0);
                            let local_is_del = existing.is_delete.unwrap_or(false);
                            let same_content = existing.title.as_deref().unwrap_or("").trim() == p.title.trim()
                                && existing.content == p.content;

                            if p.is_delete && !local_is_del && local_modified && local_upd > p.update_date {
                                // Modify wins over remote soft-delete: preserve newer local note and re-push!
                                cfg.sync_fingerprints.remove(&rec_key);
                            } else if same_content && local_is_del == p.is_delete {
                                // Keep Yjs state hydrated even when text already matches
                                if existing.yjs_state_b64.as_deref().unwrap_or("").is_empty()
                                    && p.yjs_state_b64.as_deref().map(|s| !s.is_empty()).unwrap_or(false)
                                {
                                    if let Some(id) = existing.id {
                                        let _ = note_store::update_note(
                                            id,
                                            NotePatchDto {
                                                yjs_state_b64: p.yjs_state_b64.clone(),
                                                ..Default::default()
                                            },
                                        );
                                    }
                                }
                                cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                            } else {
                                // Try lossless offline Yjs CRDT merge first on true dual-side offline edits!
                                let mut crdt_merged = false;
                                if local_modified && !same_content && !local_is_del && !p.is_delete {
                                    if let (Some(local_yjs), Some(remote_yjs)) = (
                                        existing.yjs_state_b64.as_deref().filter(|s| !s.trim().is_empty()),
                                        p.yjs_state_b64.as_deref().filter(|s| !s.trim().is_empty()),
                                    ) {
                                        if let Some(merged) =
                                            request_frontend_yjs_merge(app, local_yjs, remote_yjs).await
                                        {
                                            let non_empty_safe = !merged.merged_content.trim().is_empty()
                                                || (existing.content.trim().is_empty()
                                                    && p.content.trim().is_empty());
                                            if non_empty_safe {
                                                if let Some(id) = existing.id {
                                                    let merged_title = if merged.merged_title.trim().is_empty() {
                                                        if p.update_date >= local_upd {
                                                            p.title.clone()
                                                        } else {
                                                            existing.title.clone().unwrap_or_default()
                                                        }
                                                    } else {
                                                        merged.merged_title.clone()
                                                    };
                                                    let merged_upd =
                                                        local_upd.max(p.update_date).max(now_unix_ms()) + 1;
                                                    let _ = note_store::update_note(
                                                        id,
                                                        NotePatchDto {
                                                            title: Some(merged_title),
                                                            content: Some(merged.merged_content),
                                                            yjs_state_b64: Some(merged.merged_state_b64),
                                                            update_date: Some(merged_upd),
                                                            ..Default::default()
                                                        },
                                                    );
                                                    notes_changed = true;
                                                    pulled_count += 1;
                                                    crdt_merged = true;
                                                    // Leave fingerprint dirty so Phase 2 pushes converged CRDT note back to cloud
                                                    cfg.sync_fingerprints.remove(&rec_key);
                                                }
                                            }
                                        }
                                    }
                                }

                                if !crdt_merged {
                                    let local_empty_shell =
                                        existing.content.trim().is_empty() && !p.content.trim().is_empty();
                                    if p.update_date >= local_upd
                                        || local_empty_shell
                                        || (local_is_del != p.is_delete && !local_modified)
                                    {
                                        // Fallback for legacy notes without Yjs vectors: keep remote as primary, preserve local as conflict copy.
                                        // Never spawn a conflict copy from an empty `note:_index` placeholder shell.
                                        if local_modified
                                            && !same_content
                                            && !local_is_del
                                            && !p.is_delete
                                            && !existing.content.trim().is_empty()
                                        {
                                            create_note_conflict_copy(
                                                existing.title.as_deref().unwrap_or(""),
                                                &existing.content,
                                                existing.desc.as_deref().unwrap_or(""),
                                                existing.thumb_url.clone(),
                                                existing.thumb_hash.clone(),
                                                existing.create_date.unwrap_or(local_upd),
                                                local_upd,
                                            );
                                        }
                                        if let Some(id) = existing.id {
                                            let _ = note_store::update_note(
                                                id,
                                                NotePatchDto {
                                                    title: Some(p.title.clone()),
                                                    content: Some(p.content.clone()),
                                                    desc: Some(p.desc.clone()),
                                                    thumb_url: p.thumb_url.clone(),
                                                    thumb_hash: p.thumb_hash.clone(),
                                                    unread: Some(p.unread),
                                                    is_delete: Some(p.is_delete),
                                                    update_date: Some(p.update_date),
                                                    last_visit_date: Some(p.last_visit_date),
                                                    yjs_state_b64: p.yjs_state_b64.clone(),
                                                    ..Default::default()
                                                },
                                            );
                                            if p.is_delete && !local_is_del {
                                                trashed_note_ids.push(id);
                                            }
                                            notes_changed = true;
                                            pulled_count += 1;
                                        }
                                        cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                                    } else {
                                        // Remote is strictly older than local: NEVER overwrite newer local note!
                                        if !remote_unchanged_replay
                                            && local_modified
                                            && !same_content
                                            && !local_is_del
                                            && !p.is_delete
                                            && !p.content.trim().is_empty()
                                        {
                                            create_note_conflict_copy(
                                                &p.title,
                                                &p.content,
                                                &p.desc,
                                                p.thumb_url.clone(),
                                                p.thumb_hash.clone(),
                                                p.create_date,
                                                p.update_date,
                                            );
                                            notes_changed = true;
                                        }
                                        // Leave fingerprint dirty so Phase 2 pushes our newer local note up to cloud
                                        cfg.sync_fingerprints.remove(&rec_key);
                                    }
                                }
                            }
                        } else if (!p.is_delete
                            || (opts.force_pull_cloud_authority && cfg.sync_fingerprints.contains_key(&rec_key)))
                            && !(p.is_delete && local_purged_trash_hashes.contains(&p.hash))
                        {
                            let added = note_store::add_note(NoteDto {
                                id: None,
                                title: Some(p.title.clone()),
                                content: p.content.clone(),
                                content_length: Some(p.content.len()),
                                content_hash: None,
                                desc: Some(p.desc.clone()),
                                hash: Some(p.hash.clone()),
                                thumb_url: p.thumb_url.clone(),
                                thumb_hash: p.thumb_hash.clone(),
                                unread: Some(p.unread),
                                is_delete: Some(p.is_delete),
                                create_date: Some(p.create_date),
                                update_date: Some(p.update_date),
                                last_visit_date: Some(p.last_visit_date),
                                yjs_state_b64: p.yjs_state_b64.clone(),
                            });
                            if let Ok(dto) = added {
                                local_note_by_hash.insert(p.hash.clone(), dto);
                                notes_changed = true;
                                pulled_count += 1;
                            }
                            cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                        } else if opts.force_pull_cloud_authority {
                            cfg.sync_fingerprints.remove(&rec_key);
                        } else {
                            cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "note_tags" => {
                    if rec.deleted {
                        if let Ok(true) = note_tags::delete_note_tags_synced(&rec.entity_id) {
                            pulled_count += 1;
                            notes_changed = true;
                        }
                        cfg.sync_fingerprints.remove(&rec_key);
                    } else if let Ok(p) = serde_json::from_slice::<SyncedNoteTagsPayload>(&plaintext)
                    {
                        let note_hash = if p.note_hash.trim().is_empty() {
                            rec.entity_id.clone()
                        } else {
                            p.note_hash.trim().to_string()
                        };
                        let normalized = note_tags::normalize_tags(&p.tags);
                        let ts = if p.updated_at > 0 {
                            p.updated_at
                        } else {
                            rec.updated_at.max(1)
                        };
                        if normalized.is_empty() {
                            if let Ok(true) = note_tags::delete_note_tags_synced(&note_hash) {
                                pulled_count += 1;
                                notes_changed = true;
                            }
                            cfg.sync_fingerprints.remove(&rec_key);
                        } else {
                            let fp = canonical_note_tags_fingerprint(&note_hash, &normalized);
                            if let Ok(changed) =
                                note_tags::replace_note_tags_synced(&note_hash, &normalized, ts)
                            {
                                if changed {
                                    pulled_count += 1;
                                    notes_changed = true;
                                }
                                cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                            }
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "note_file_meta" => {
                    if rec.deleted {
                        let h_lower = rec.entity_id.trim().to_ascii_lowercase();
                        cfg.uploaded_assets.remove(&h_lower);
                        cfg.sync_fingerprints.remove(&rec_key);
                        cfg.sync_cursors.insert(rec_key.clone(), rec.rev);
                    } else if cfg.r2_enabled {
                        if let Ok(meta) = serde_json::from_slice::<SyncedNoteFileMeta>(&plaintext) {
                            let h_lower = meta.hash.to_ascii_lowercase();
                            cfg.uploaded_assets.insert(h_lower.clone());
                            if !local_file_hashes.contains(&h_lower) {
                                // Download encrypted asset blob from R2 and save locally
                                if let Ok(resp) = client
                                    .get(format!("{base}/api/assets/{h_lower}"))
                                    .bearer_auth(&*auth_proof)
                                    .send()
                                    .await
                                {
                                    if resp.status().is_success() {
                                        if let Ok(blob) = resp.bytes().await {
                                            if let Ok(raw) = decrypt_asset(&data_keys.asset_key, &h_lower, &blob) {
                                                let data_url = format!(
                                                    "data:{};base64,{}",
                                                    meta.mime,
                                                    BASE64.encode(&raw)
                                                );
                                                let _ = note_store::add_file(NoteFileDto {
                                                    id: None,
                                                    name: meta.name,
                                                    mime: meta.mime,
                                                    size: raw.len() as i64,
                                                    last_modified: meta.last_modified,
                                                    hash: h_lower.clone(),
                                                    url: None,
                                                    base64: Some(data_url),
                                                    is_temp: Some(false),
                                                    is_delete: Some(false),
                                                    create_date: meta.create_date,
                                                    update_date: meta.update_date,
                                                });
                                                local_file_hashes.insert(h_lower);
                                                assets_downloaded += 1;
                                            }
                                        }
                                    }
                                }
                            }
                            cfg.sync_fingerprints.insert(rec_key.clone(), sha256_hex(&plaintext));
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "bookmark_space" => {
                    if rec.deleted {
                        let _ = bookmark::delete_synced_by_id_if_older("bookmark_space", &rec.entity_id, rec.updated_at);
                        cfg.sync_fingerprints.remove(&rec_key);
                        bookmarks_changed = true;
                    } else if let Ok(sp) = serde_json::from_slice::<BookmarkSpace>(&plaintext) {
                        let canon_fp = serde_json::to_vec(&sp)
                            .map(|b| sha256_hex(&b))
                            .unwrap_or_else(|_| sha256_hex(&plaintext));
                        match bookmark::upsert_synced_space(&sp) {
                            Ok(true) => {
                                pulled_count += 1;
                                bookmarks_changed = true;
                                cfg.sync_fingerprints.insert(rec_key.clone(), canon_fp);
                            }
                            Ok(false) => {
                                // Local is strictly newer -> force Phase 2 push
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                            Err(_) => {}
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "bookmark_category" => {
                    if rec.deleted {
                        let _ = bookmark::delete_synced_by_id_if_older("bookmark_category", &rec.entity_id, rec.updated_at);
                        cfg.sync_fingerprints.remove(&rec_key);
                        bookmarks_changed = true;
                    } else if let Ok(cat) = serde_json::from_slice::<BookmarkCategory>(&plaintext) {
                        let canon_fp = serde_json::to_vec(&cat)
                            .map(|b| sha256_hex(&b))
                            .unwrap_or_else(|_| sha256_hex(&plaintext));
                        match bookmark::upsert_synced_category(&cat) {
                            Ok(true) => {
                                pulled_count += 1;
                                bookmarks_changed = true;
                                cfg.sync_fingerprints.insert(rec_key.clone(), canon_fp);
                            }
                            Ok(false) => {
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                            Err(_) => {}
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "bookmark_item" => {
                    if rec.deleted {
                        let _ = bookmark::delete_synced_by_id_if_older("bookmark_item", &rec.entity_id, rec.updated_at);
                        cfg.sync_fingerprints.remove(&rec_key);
                        bookmarks_changed = true;
                    } else if let Ok(item) = serde_json::from_slice::<BookmarkItem>(&plaintext) {
                        let canon_fp = serde_json::to_vec(&item)
                            .map(|b| sha256_hex(&b))
                            .unwrap_or_else(|_| sha256_hex(&plaintext));
                        match bookmark::upsert_synced_item(&item) {
                            Ok(true) => {
                                pulled_count += 1;
                                bookmarks_changed = true;
                                cfg.sync_fingerprints.insert(rec_key.clone(), canon_fp);
                            }
                            Ok(false) => {
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                            Err(_) => {}
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "whiteboard" => {
                    if remote_unchanged_replay && !rec.deleted && local_wb_by_id.contains_key(&rec.entity_id) {
                        cfg.sync_cursors.insert(rec_key, rec.rev);
                        continue;
                    }
                    let base_fp = cfg.sync_fingerprints.get(&rec_key).map(String::as_str);
                    let local_fp = local_wb_by_id
                        .get(&rec.entity_id)
                        .and_then(whiteboard_local_fingerprint);
                    let local_modified = match (base_fp, local_fp.as_deref()) {
                        (Some(b), Some(l)) => b != l,
                        (None, Some(_)) => true,
                        _ => false,
                    };
                    if rec.deleted {
                        match whiteboard::delete_synced_board(
                            &rec.entity_id,
                            rec.updated_at,
                            local_modified,
                        ) {
                            Ok(WhiteboardSyncOutcome::Applied) => {
                                local_wb_by_id.remove(&rec.entity_id);
                                cfg.sync_fingerprints.remove(&rec_key);
                                whiteboards_changed = true;
                                pulled_count += 1;
                            }
                            Ok(WhiteboardSyncOutcome::SkippedLocalNewer) => {
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                            _ => {
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                        }
                    } else if let Ok(wp) = serde_json::from_slice::<SyncedWhiteboardPayload>(&plaintext) {
                        let wb_rec = WhiteboardRecord {
                            id: wp.id.clone(),
                            title: wp.title,
                            kind: wp.kind,
                            pinned: wp.pinned,
                            node_count: wp.node_count,
                            thumbnail: wp.thumbnail,
                            viewport_json: wp.viewport_json,
                            doc_json: wp.doc_json,
                            created_at: wp.created_at,
                            updated_at: wp.updated_at,
                        };
                        let remote_fp = whiteboard::canonical_whiteboard_fingerprint(&wb_rec);
                        match whiteboard::upsert_synced_board(wb_rec.clone(), local_modified) {
                            Ok(WhiteboardSyncOutcome::Applied)
                            | Ok(WhiteboardSyncOutcome::ConflictCopyCreated) => {
                                let after = whiteboard::get_board(&wp.id).unwrap_or(wb_rec);
                                let after_fp = whiteboard::canonical_whiteboard_fingerprint(&after);
                                local_wb_by_id.insert(wp.id, after);
                                if after_fp == remote_fp {
                                    cfg.sync_fingerprints.insert(rec_key.clone(), remote_fp);
                                } else {
                                    // Merged local + remote -> push merged result back so peer converges!
                                    cfg.sync_fingerprints.remove(&rec_key);
                                }
                                whiteboards_changed = true;
                                pulled_count += 1;
                            }
                            Ok(WhiteboardSyncOutcome::Unchanged) => {
                                cfg.sync_fingerprints.insert(rec_key.clone(), remote_fp);
                            }
                            Ok(WhiteboardSyncOutcome::SkippedLocalNewer) => {
                                cfg.sync_fingerprints.remove(&rec_key);
                            }
                            Err(_) => {}
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "whiteboard_asset_meta" => {
                    if !rec.deleted && cfg.r2_enabled {
                        if let Ok(meta) = serde_json::from_slice::<SyncedWhiteboardAssetMeta>(&plaintext) {
                            let sha_lower = meta.sha256.to_ascii_lowercase();
                            cfg.uploaded_assets.insert(sha_lower.clone());
                            if !local_wb_asset_ids.contains(&meta.asset_id) {
                                if let Ok(resp) = client
                                    .get(format!("{base}/api/assets/{sha_lower}"))
                                    .bearer_auth(&*auth_proof)
                                    .send()
                                    .await
                                {
                                    if resp.status().is_success() {
                                        if let Ok(blob) = resp.bytes().await {
                                            if let Ok(raw) =
                                                decrypt_asset(&data_keys.asset_key, &sha_lower, &blob)
                                            {
                                                if whiteboard::write_synced_asset_raw_bytes(
                                                    &meta.asset_id,
                                                    &raw,
                                                )
                                                .is_ok()
                                                {
                                                    local_wb_asset_ids.insert(meta.asset_id.clone());
                                                    assets_downloaded += 1;
                                                    whiteboards_changed = true;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            cfg.sync_fingerprints
                                .insert(rec_key.clone(), sha256_hex(&plaintext));
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "whiteboard_snapshot" => {
                    if rec.deleted {
                        if let Ok(true) = whiteboard::delete_synced_snapshot(&rec.entity_id) {
                            whiteboards_changed = true;
                            pulled_count += 1;
                        }
                        cfg.sync_fingerprints.remove(&rec_key);
                    } else if let Ok(mut snap) =
                        serde_json::from_slice::<whiteboard::WhiteboardSnapshotSyncRecord>(&plaintext)
                    {
                        if snap.id.trim().is_empty() {
                            snap.id = rec.entity_id.clone();
                        }
                        if snap.viewport_json.trim().is_empty() {
                            snap.viewport_json = r#"{"x":0,"y":0,"zoom":1}"#.to_string();
                        }
                        if snap.created_at <= 0 {
                            snap.created_at = rec.updated_at.max(1);
                        }
                        let fp = serde_json::to_vec(&snap)
                            .map(|b| sha256_hex(&b))
                            .unwrap_or_else(|_| sha256_hex(&plaintext));
                        match whiteboard::upsert_synced_snapshot(snap) {
                            Ok(true) => {
                                whiteboards_changed = true;
                                pulled_count += 1;
                                cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                            }
                            Ok(false) => {
                                cfg.sync_fingerprints.insert(rec_key.clone(), fp);
                            }
                            Err(_) => {}
                        }
                    }
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
                "vault_item" => {
                    if vault_unlocked {
                        if let Some(vpath) = vault_db_path() {
                            if let Ok(vconn) = vault::open_existing(&vpath) {
                                let base_fp = cfg.sync_fingerprints.get(&rec_key).map(String::as_str);
                                let local_fp = vault_state
                                    .with_session(|session| {
                                        let input = vault::editable(&vconn, session, &rec.entity_id)?;
                                        let list_items = vault::list(&vconn, session)?;
                                        let meta = list_items.into_iter().find(|i| i.id == rec.entity_id);
                                        let vp = SyncedVaultPayload {
                                            id: rec.entity_id.clone(),
                                            input,
                                            updated_at: meta.as_ref().map(|m| m.updated_at).unwrap_or(0),
                                            deleted_at: meta.and_then(|m| m.deleted_at),
                                        };
                                        Ok(serde_json::to_vec(&vp).ok().map(|b| sha256_hex(&b)))
                                    })
                                    .ok()
                                    .flatten();
                                let local_modified = match (base_fp, local_fp.as_deref()) {
                                    (Some(b), Some(l)) => b != l,
                                    (None, Some(_)) => true,
                                    _ => false,
                                };
                                if remote_unchanged_replay && !rec.deleted && local_fp.is_some() {
                                    cfg.sync_cursors.insert(rec_key, rec.rev);
                                    continue;
                                }

                                if rec.deleted {
                                    let del_secs = if rec.updated_at > 0 {
                                        (rec.updated_at as u64) / 1000
                                    } else {
                                        now_unix_secs()
                                    };
                                    let res = vault_state.with_session(|session| {
                                        vault::upsert_synced_item(
                                            &vconn,
                                            session,
                                            &rec.entity_id,
                                            ItemInput::default(),
                                            del_secs.max(1),
                                            true,
                                            local_modified,
                                        )
                                    });
                                    match res {
                                        Ok(vault::SyncUpsertOutcome::Applied) => {
                                            cfg.sync_fingerprints.remove(&rec_key);
                                            pulled_count += 1;
                                            vault_changed = true;
                                        }
                                        Ok(vault::SyncUpsertOutcome::SkippedLocalNewer) => {
                                            cfg.sync_fingerprints.remove(&rec_key);
                                        }
                                        _ => {}
                                    }
                                } else if let Ok(vp) = serde_json::from_slice::<SyncedVaultPayload>(&plaintext) {
                                    let canon_vault_fp = serde_json::to_vec(&vp)
                                        .map(|b| sha256_hex(&b))
                                        .unwrap_or_else(|_| sha256_hex(&plaintext));
                                    let is_del = vp.deleted_at.is_some();
                                    let res = vault_state.with_session(|session| {
                                        vault::upsert_synced_item(
                                            &vconn,
                                            session,
                                            &vp.id,
                                            vp.input,
                                            vp.updated_at.max(1),
                                            is_del,
                                            local_modified,
                                        )
                                    });
                                    match res {
                                        Ok(vault::SyncUpsertOutcome::Applied)
                                        | Ok(vault::SyncUpsertOutcome::ConflictCopyCreated) => {
                                            pulled_count += 1;
                                            vault_changed = true;
                                            cfg.sync_fingerprints.insert(rec_key.clone(), canon_vault_fp);
                                        }
                                        Ok(vault::SyncUpsertOutcome::SkippedLocalNewer) => {
                                            cfg.sync_fingerprints.remove(&rec_key);
                                        }
                                        Err(_) => {}
                                    }
                                }
                                cfg.sync_cursors.insert(rec_key, rec.rev);
                            }
                        }
                    }
                }
                "vault_layout" => {
                    if vault_unlocked {
                        if let Some(vpath) = vault_db_path() {
                            if let Ok(vconn) = vault::open_existing(&vpath) {
                                let base_fp = cfg.sync_fingerprints.get(&rec_key).map(String::as_str);
                                let local_non_test: Vec<LayoutEntry> = vault::layout(&vconn)
                                    .unwrap_or_default()
                                    .into_iter()
                                    .filter(|e| !e.id.starts_with("test-"))
                                    .collect();
                                if rec.deleted {
                                    let local_canonical =
                                        canonicalize_vault_layout_entries(&local_non_test);
                                    let local_fp =
                                        canonical_vault_layout_fingerprint(&local_canonical);
                                    let local_modified = match base_fp {
                                        Some(b) => b != local_fp,
                                        None => !local_canonical.is_empty(),
                                    };
                                    if !local_modified && !local_canonical.is_empty() {
                                        let removed_ids: Vec<String> = local_canonical
                                            .iter()
                                            .map(|e| e.id.clone())
                                            .collect();
                                        if vault::set_layout(&vconn, &[], &removed_ids).is_ok() {
                                            pulled_count += 1;
                                            vault_changed = true;
                                        }
                                    }
                                    cfg.sync_fingerprints.remove(&rec_key);
                                } else if let Ok(lp) =
                                    serde_json::from_slice::<SyncedVaultLayoutPayload>(&plaintext)
                                {
                                    let remote_non_test: Vec<LayoutEntry> = lp
                                        .entries
                                        .into_iter()
                                        .filter(|e| !e.id.starts_with("test-"))
                                        .collect();
                                    let outcome = reconcile_vault_layout(
                                        &local_non_test,
                                        &remote_non_test,
                                        base_fp,
                                    );
                                    let apply_ok = if outcome.changed {
                                        vault::set_layout(
                                            &vconn,
                                            &outcome.upsert_entries,
                                            &outcome.removed_ids,
                                        )
                                        .is_ok()
                                    } else {
                                        true
                                    };
                                    if apply_ok {
                                        if outcome.changed {
                                            pulled_count += 1;
                                            vault_changed = true;
                                        }
                                        if outcome.needs_repush {
                                            cfg.sync_fingerprints.remove(&rec_key);
                                        } else {
                                            cfg.sync_fingerprints
                                                .insert(rec_key.clone(), outcome.resulting_fp);
                                        }
                                    }
                                }
                                cfg.sync_cursors.insert(rec_key, rec.rev);
                            }
                        }
                    }
                }
                _ => {
                    cfg.sync_cursors.insert(rec_key, rec.rev);
                }
            }
        }

        // Pass B: after all cloud records are hydrated, clean up any exact byte-for-byte
        // duplicate orphan note rows left behind by a prior hash-rewrite + index bounce.
        if opts.force_pull_cloud_authority && !cloud_live_notes_for_recovery.is_empty() {
            if let Ok(db_path) = crate::services::app_db::default_db_path() {
                let deduped = dedup_exact_orphan_notes_after_cloud_recovery_at(
                    &db_path,
                    &cloud_live_notes_for_recovery,
                );
                if deduped > 0 {
                    notes_changed = true;
                }
            }
        }

        cfg.last_sync_rev = highest_rev;
        if vault_unlocked {
            cfg.vault_sync_rev = highest_rev;
        }
    }

    if notes_changed {
        let _ = app.emit_all(
            super::EVENT_NOTES_CHANGED,
            json!({ "trashed_ids": trashed_note_ids }),
        );
    }
    if whiteboards_changed {
        let _ = app.emit_all(super::EVENT_WHITEBOARDS_CHANGED, json!({}));
    }
    if bookmarks_changed {
        let _ = app.emit_all(super::EVENT_BOOKMARKS_CHANGED, json!({}));
    }
    if vault_changed {
        let _ = app.emit_all(super::EVENT_VAULT_CHANGED, json!({}));
    }

    // 释放阶段 1 的本地全量快照，避免阶段 2 并发持有两份全量内存
    drop(local_note_by_hash);
    drop(local_file_hashes);
    drop(local_wb_by_id);
    drop(local_wb_asset_ids);

    // ==================== 2. DIFF & PUSH LOCAL CHANGES ====================
    let ev_scan = make_ev(
        "running",
        "scan",
        "正在对比本地内容指纹（仅同步增量变更）…".into(),
        0,
        0,
        28,
        pulled_count,
        0,
        0,
        0,
        "扫描笔记、书签、附件与密码库变更".into(),
    );
    emit_sync_progress(app, &ev_scan);
    if pulled_count > 0 && last_cloud_report.elapsed() >= Duration::from_millis(1200) {
        post_cloud_job_status(&client, &base, &auth_proof, &ev_scan).await;
        last_cloud_report = Instant::now();
    }

    let mut pending: Vec<PendingMutation> = Vec::new();
    let mut live_keys: HashSet<String> = HashSet::new();

    // 2a. Notes (supports automatic R2 encrypted overflow for >800KB notes so D1 1MB limit never fails!)
    let mut skipped_oversized_notes = 0usize;
    let mut local_referenced_note_img_hashes: HashSet<String> = HashSet::new();
    let all_notes = note_store::get_all_notes()
        .map_err(|e| format!("读取本地笔记库失败，已中止推送以防误删云端: {e}"))?;
    for mut n in all_notes {
        // Ensure every note (including Trash items so Trash state syncs consistently) has a stable hash
        if n.hash.as_deref().map(str::trim).unwrap_or("").is_empty() {
            let new_hash = uuid::Uuid::new_v4().to_string();
            if let Some(id) = n.id {
                let _ = note_store::update_note(
                    id,
                    NotePatchDto {
                        hash: Some(new_hash.clone()),
                        ..Default::default()
                    },
                );
            }
            n.hash = Some(new_hash);
        }
        let Some(payload) = note_to_payload(&n) else {
            continue;
        };
        if let Some(th) = payload
            .thumb_hash
            .as_deref()
            .and_then(normalize_note_img_hash_candidate)
        {
            local_referenced_note_img_hashes.insert(th);
        }
        extract_note_image_hashes_from_content(&payload.content, &mut local_referenced_note_img_hashes);
        let key = format!("note:{}", payload.hash);
        live_keys.insert(key.clone());
        let fp = canonical_note_fingerprint(
            &payload.hash,
            &payload.title,
            &payload.content,
            payload.is_delete,
        );
        if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
            let json_bytes = serde_json::to_vec(&payload).map_err(|e| format!("序列化笔记失败: {e}"))?;
            let r2_blob_sha = sha256_hex(&json_bytes);
            let mut new_overflow_hash: Option<String> = None;
            let mut ct = encrypt_record(&data_keys.record_key, "note", &payload.hash, &json_bytes)?;
            if ct.len() > D1_MAX_CIPHERTEXT_CHARS {
                if cfg.r2_enabled && json_bytes.len() <= 24 * 1024 * 1024 {
                    // Spill oversized note body into R2 as an encrypted RCS1 blob, store tiny pointer in D1
                    if !cfg.uploaded_assets.contains(&r2_blob_sha) {
                        let enc_blob = encrypt_asset(&data_keys.asset_key, &r2_blob_sha, &json_bytes)?;
                        let resp = client
                            .put(format!("{base}/api/assets/{r2_blob_sha}"))
                            .bearer_auth(&*auth_proof)
                            .header("Content-Type", "application/octet-stream")
                            .header("X-Original-Mime", "application/json")
                            .body(enc_blob)
                            .send()
                            .await
                            .map_err(|e| format!("上传超大笔记到 R2 失败: {e}"))?;
                        let st = resp.status();
                        let text = resp.text().await.unwrap_or_default();
                        if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                            cfg.last_sync_error = Some(stop_msg.clone());
                            let _ = save_stored_config(&cfg);
                            let q = fetch_quota().await.ok();
                            return Ok(CloudSyncRunReport {
                                ok: false,
                                pulled: pulled_count,
                                pushed: pushed_count,
                                assets_uploaded,
                                assets_downloaded,
                                vault_synced: vault_unlocked,
                                stop_loss_tripped: true,
                                safety_guard_tripped: false,
                                safety_alert: None,
                                latest_rev: cfg.last_sync_rev,
                                message: stop_msg,
                                quota: q,
                                status: super::get_public_status(),
                            });
                        }
                        if !st.is_success() {
                            return Err(format!(
                                "上传超大笔记到 R2 失败（HTTP {}）",
                                st.as_u16()
                            ));
                        }
                        cfg.uploaded_assets.insert(r2_blob_sha.clone());
                        assets_uploaded += 1;
                    }
                    new_overflow_hash = Some(r2_blob_sha.clone());
                    let pointer_bytes = serde_json::to_vec(&json!({
                        "__r2_overflow_hash": r2_blob_sha,
                        "__orig_bytes": json_bytes.len(),
                        "hash": payload.hash,
                        "title": payload.title,
                        "desc": payload.desc.chars().take(120).collect::<String>(),
                        "is_delete": payload.is_delete,
                        "create_date": payload.create_date,
                        "update_date": payload.update_date,
                    }))
                    .unwrap_or_default();
                    ct = encrypt_record(&data_keys.record_key, "note", &payload.hash, &pointer_bytes)?;
                } else {
                    skipped_oversized_notes += 1;
                    continue;
                }
            }
            let replaced_overflow_hash = cfg
                .overflow_hashes
                .get(&key)
                .filter(|prev| new_overflow_hash.as_deref() != Some(prev.as_str()))
                .cloned();
            let asset_refs = if cfg.r2_enabled {
                Some(collect_note_asset_refs(&payload, new_overflow_hash.as_deref()))
            } else {
                None
            };
            let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
            pending.push(PendingMutation {
                key,
                entity_type: "note".into(),
                entity_id: payload.hash,
                deleted: false,
                updated_at: payload.update_date,
                ciphertext_b64: ct,
                base_rev,
                fingerprint: fp,
                asset_refs,
                new_overflow_hash,
                replaced_overflow_hash,
            });
        }
    }

    // 2a-tags. Note Tags (grouped per note_hash, deterministic sorted tag set)
    {
        let grouped_tags = note_tags::list_all_note_tags_grouped()
            .map_err(|e| format!("读取本地笔记标签失败，已中止推送以防误删云端: {e}"))?;
        let mut sorted_hashes: Vec<String> = grouped_tags.keys().cloned().collect();
        sorted_hashes.sort();
        for note_hash in sorted_hashes {
            let Some((tags, updated_at)) = grouped_tags.get(&note_hash) else {
                continue;
            };
            if tags.is_empty() {
                continue;
            }
            let key = format!("note_tags:{note_hash}");
            live_keys.insert(key.clone());
            let fp = canonical_note_tags_fingerprint(&note_hash, tags);
            if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                let ts = if *updated_at > 0 {
                    *updated_at
                } else {
                    now_unix_ms()
                };
                let payload = SyncedNoteTagsPayload {
                    note_hash: note_hash.clone(),
                    tags: tags.clone(),
                    updated_at: ts,
                };
                let json_bytes = serde_json::to_vec(&payload)
                    .map_err(|e| format!("序列化笔记标签失败: {e}"))?;
                let ct = encrypt_record(
                    &data_keys.record_key,
                    "note_tags",
                    &note_hash,
                    &json_bytes,
                )?;
                let base_rev = cfg
                    .sync_cursors
                    .get(&key)
                    .copied()
                    .map(|r| r as i64)
                    .unwrap_or(-1);
                pending.push(PendingMutation {
                    key,
                    entity_type: "note_tags".into(),
                    entity_id: note_hash,
                    deleted: false,
                    updated_at: ts,
                    ciphertext_b64: ct,
                    base_rev,
                    fingerprint: fp,
                    ..Default::default()
                });
            }
        }
    }

    // 2b. Note image files (R2 only) — 仅加载元信息摘要，按需单文件读取未上传附件的原始字节
    let mut assets_to_upload_total = 0usize;
    if cfg.r2_enabled {
        let files = note_store::get_all_file_summaries()
            .map_err(|e| format!("读取本地附件列表失败，已中止同步: {e}"))?;
        let valid_files: Vec<(NoteFileDto, String)> = files
            .into_iter()
            .filter_map(|f| {
                if f.is_delete.unwrap_or(false) || f.is_temp.unwrap_or(false) {
                    return None;
                }
                let h_lower = f.hash.trim().to_ascii_lowercase();
                if h_lower.len() < 16 || !h_lower.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return None;
                }
                // Never upload unreferenced local zombie files (also prevents ping-pong re-upload after Cloud Auto-GC!)
                if !local_referenced_note_img_hashes.contains(&h_lower) {
                    return None;
                }
                Some((f, h_lower))
            })
            .collect();

        assets_to_upload_total = valid_files
            .iter()
            .filter(|(_, h)| !cfg.uploaded_assets.contains(h))
            .count();

        let mut asset_idx = 0usize;
        for (f, h_lower) in valid_files {
            let key = format!("note_file_meta:{h_lower}");
            live_keys.insert(key.clone());

            if !cfg.uploaded_assets.contains(&h_lower) {
                asset_idx += 1;
                let pct = if assets_to_upload_total > 0 {
                    32 + ((asset_idx * 30) / assets_to_upload_total).min(30) as u8
                } else {
                    60
                };
                let ev_a = make_ev(
                    "running",
                    "assets",
                    format!("正在加密上传附件到 R2 ({asset_idx} / {assets_to_upload_total})"),
                    asset_idx,
                    assets_to_upload_total,
                    pct,
                    pulled_count,
                    0,
                    assets_uploaded,
                    assets_to_upload_total,
                    if f.name.is_empty() {
                        format!("加密块 {}", &h_lower[..12])
                    } else {
                        f.name.clone()
                    },
                );
                emit_sync_progress(app, &ev_a);
                if asset_idx == 1 || last_cloud_report.elapsed() >= Duration::from_millis(1600) {
                    post_cloud_job_status(&client, &base, &auth_proof, &ev_a).await;
                    last_cloud_report = Instant::now();
                }

                let raw_opt = f
                    .id
                    .and_then(|fid| note_store::read_file_raw_bytes(fid).ok().flatten())
                    .or_else(|| extract_raw_bytes_from_file(&f));
                if let Some(raw_bytes) = raw_opt {
                    if raw_bytes.len() <= 24 * 1024 * 1024 {
                        let enc_blob = encrypt_asset(&data_keys.asset_key, &h_lower, &raw_bytes)?;
                        let resp = client
                            .put(format!("{base}/api/assets/{h_lower}"))
                            .bearer_auth(&*auth_proof)
                            .header("Content-Type", "application/octet-stream")
                            .header(
                                "X-Original-Mime",
                                if f.mime.is_empty() {
                                    "application/octet-stream"
                                } else {
                                    &f.mime
                                },
                            )
                            .body(enc_blob)
                            .send()
                            .await
                            .map_err(|e| format!("上传加密图片到 R2 失败: {e}"))?;
                        let st = resp.status();
                        let text = resp.text().await.unwrap_or_default();
                        if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                            cfg.last_sync_error = Some(stop_msg.clone());
                            let _ = save_stored_config(&cfg);
                            let ev_stop = make_ev(
                                "error",
                                "error",
                                "已触发额度止损熔断".into(),
                                asset_idx,
                                assets_to_upload_total,
                                100,
                                pulled_count,
                                pushed_count,
                                assets_uploaded,
                                assets_to_upload_total,
                                stop_msg.clone(),
                            );
                            emit_sync_progress(app, &ev_stop);
                            post_cloud_job_status(&client, &base, &auth_proof, &ev_stop).await;
                            let q = fetch_quota().await.ok();
                            return Ok(CloudSyncRunReport {
                                ok: false,
                                pulled: pulled_count,
                                pushed: pushed_count,
                                assets_uploaded,
                                assets_downloaded,
                                vault_synced: vault_unlocked,
                                stop_loss_tripped: true,
                                safety_guard_tripped: false,
                                safety_alert: None,
                                latest_rev: cfg.last_sync_rev,
                                message: stop_msg,
                                quota: q,
                                status: super::get_public_status(),
                            });
                        }
                        if st.is_success() {
                            cfg.uploaded_assets.insert(h_lower.clone());
                            assets_uploaded += 1;
                            // Resumable checkpoint every 5 uploaded assets
                            if assets_uploaded % 5 == 0 {
                                let _ = save_stored_config(&cfg);
                            }
                        }
                    }
                }
            }

            if cfg.uploaded_assets.contains(&h_lower) {
                let meta = SyncedNoteFileMeta {
                    hash: h_lower.clone(),
                    name: f.name,
                    mime: if f.mime.is_empty() {
                        "image/png".into()
                    } else {
                        f.mime
                    },
                    size: f.size,
                    last_modified: f.last_modified,
                    create_date: f.create_date,
                    update_date: f.update_date,
                };
                let json_bytes = serde_json::to_vec(&meta).unwrap_or_default();
                let fp = sha256_hex(&json_bytes);
                if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                    let ct = encrypt_record(&data_keys.record_key, "note_file_meta", &h_lower, &json_bytes)?;
                    let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                    pending.push(PendingMutation {
                        key,
                        entity_type: "note_file_meta".into(),
                        entity_id: h_lower,
                        deleted: false,
                        updated_at: meta.update_date,
                        ciphertext_b64: ct,
                        base_rev,
                        fingerprint: fp,
                        ..Default::default()
                    });
                }
            }
        }
    }

    // 2c. Bookmarks (Spaces, Categories, Items)
    {
        let board = bookmark::get_board()
            .map_err(|e| format!("读取本地书签库失败，已中止推送以防误删云端: {e}"))?;
        for sp in board.spaces {
            let key = format!("bookmark_space:{}", sp.id);
            live_keys.insert(key.clone());
            let json_bytes = serde_json::to_vec(&sp).unwrap_or_default();
            let fp = sha256_hex(&json_bytes);
            if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                let ct = encrypt_record(&data_keys.record_key, "bookmark_space", &sp.id, &json_bytes)?;
                let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                pending.push(PendingMutation {
                    key,
                    entity_type: "bookmark_space".into(),
                    entity_id: sp.id,
                    deleted: false,
                    updated_at: sp.updated_at,
                    ciphertext_b64: ct,
                    base_rev,
                    fingerprint: fp,
                    ..Default::default()
                });
            }
        }
        for cat in board.categories {
            let key = format!("bookmark_category:{}", cat.id);
            live_keys.insert(key.clone());
            let json_bytes = serde_json::to_vec(&cat).unwrap_or_default();
            let fp = sha256_hex(&json_bytes);
            if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                let ct = encrypt_record(&data_keys.record_key, "bookmark_category", &cat.id, &json_bytes)?;
                let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                pending.push(PendingMutation {
                    key,
                    entity_type: "bookmark_category".into(),
                    entity_id: cat.id,
                    deleted: false,
                    updated_at: cat.updated_at,
                    ciphertext_b64: ct,
                    base_rev,
                    fingerprint: fp,
                    ..Default::default()
                });
            }
        }
        for item in board.items {
            let key = format!("bookmark_item:{}", item.id);
            live_keys.insert(key.clone());
            let json_bytes = serde_json::to_vec(&item).unwrap_or_default();
            let fp = sha256_hex(&json_bytes);
            if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                let ct = encrypt_record(&data_keys.record_key, "bookmark_item", &item.id, &json_bytes)?;
                let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                pending.push(PendingMutation {
                    key,
                    entity_type: "bookmark_item".into(),
                    entity_id: item.id,
                    deleted: false,
                    updated_at: item.updated_at,
                    ciphertext_b64: ct,
                    base_rev,
                    fingerprint: fp,
                    ..Default::default()
                });
            }
        }
    }

    // 2c-wb. Whiteboards + Whiteboard Assets (supports automatic R2 encrypted overflow >800KB)
    {
        let mut wb_asset_sha_cache: HashMap<String, String> = HashMap::new();
        let all_wbs = whiteboard::list_all_board_records()
            .map_err(|e| format!("读取本地白板库失败，已中止推送以防误删云端: {e}"))?;
        for wb in all_wbs {
            let fp = whiteboard::canonical_whiteboard_fingerprint(&wb);
            let payload = whiteboard_to_payload(&wb);
            let key = format!("whiteboard:{}", payload.id);
            live_keys.insert(key.clone());
            let json_bytes = serde_json::to_vec(&payload).map_err(|e| format!("序列化白板失败: {e}"))?;
            if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                let mut new_overflow_hash: Option<String> = None;
                let mut ct = encrypt_record(&data_keys.record_key, "whiteboard", &payload.id, &json_bytes)?;
                if ct.len() > D1_MAX_CIPHERTEXT_CHARS {
                    if cfg.r2_enabled && json_bytes.len() <= 24 * 1024 * 1024 {
                        let blob_hash = sha256_hex(&json_bytes);
                        if !cfg.uploaded_assets.contains(&blob_hash) {
                            let enc_blob = encrypt_asset(&data_keys.asset_key, &blob_hash, &json_bytes)?;
                            let resp = client
                                .put(format!("{base}/api/assets/{blob_hash}"))
                                .bearer_auth(&*auth_proof)
                                .header("Content-Type", "application/octet-stream")
                                .header("X-Original-Mime", "application/json")
                                .body(enc_blob)
                                .send()
                                .await
                                .map_err(|e| format!("上传超大白板到 R2 失败: {e}"))?;
                            let st = resp.status();
                            let text = resp.text().await.unwrap_or_default();
                            if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                                cfg.last_sync_error = Some(stop_msg.clone());
                                let _ = save_stored_config(&cfg);
                                let q = fetch_quota().await.ok();
                                return Ok(CloudSyncRunReport {
                                    ok: false,
                                    pulled: pulled_count,
                                    pushed: pushed_count,
                                    assets_uploaded,
                                    assets_downloaded,
                                    vault_synced: vault_unlocked,
                                    stop_loss_tripped: true,
                                    safety_guard_tripped: false,
                                    safety_alert: None,
                                    latest_rev: cfg.last_sync_rev,
                                    message: stop_msg,
                                    quota: q,
                                    status: super::get_public_status(),
                                });
                            }
                            if !st.is_success() {
                                return Err(format!("上传超大白板到 R2 失败（HTTP {}）", st.as_u16()));
                            }
                            cfg.uploaded_assets.insert(blob_hash.clone());
                            assets_uploaded += 1;
                        }
                        new_overflow_hash = Some(blob_hash.clone());
                        let pointer_bytes = serde_json::to_vec(&json!({
                            "__r2_overflow_hash": blob_hash,
                            "__orig_bytes": json_bytes.len(),
                            "id": payload.id,
                            "title": payload.title,
                            "kind": payload.kind,
                            "pinned": payload.pinned,
                            "node_count": payload.node_count,
                            "created_at": payload.created_at,
                            "updated_at": payload.updated_at,
                        }))
                        .unwrap_or_default();
                        ct = encrypt_record(&data_keys.record_key, "whiteboard", &payload.id, &pointer_bytes)?;
                    } else {
                        continue;
                    }
                }
                let replaced_overflow_hash = cfg
                    .overflow_hashes
                    .get(&key)
                    .filter(|prev| new_overflow_hash.as_deref() != Some(prev.as_str()))
                    .cloned();
                let asset_refs = if cfg.r2_enabled {
                    Some(collect_whiteboard_asset_refs(
                        &payload.doc_json,
                        new_overflow_hash.as_deref(),
                        &mut wb_asset_sha_cache,
                    ))
                } else {
                    None
                };
                let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                pending.push(PendingMutation {
                    key,
                    entity_type: "whiteboard".into(),
                    entity_id: payload.id,
                    deleted: false,
                    updated_at: payload.updated_at,
                    ciphertext_b64: ct,
                    base_rev,
                    fingerprint: fp,
                    asset_refs,
                    new_overflow_hash,
                    replaced_overflow_hash,
                });
            }
        }

        if cfg.r2_enabled {
            let wb_assets = whiteboard::list_local_asset_ids().unwrap_or_default();
            for asset_id in wb_assets {
                let key = format!("whiteboard_asset_meta:{asset_id}");
                live_keys.insert(key.clone());
                let Ok(raw) = whiteboard::read_asset_raw_bytes(&asset_id) else {
                    continue;
                };
                if raw.is_empty() || raw.len() > 24 * 1024 * 1024 {
                    continue;
                }
                let sha_lower = sha256_hex(&raw);
                let mime = whiteboard::mime_for_asset_id(&asset_id).to_string();
                if !cfg.uploaded_assets.contains(&sha_lower) {
                    let exists = client
                        .head(format!("{base}/api/assets/{sha_lower}"))
                        .bearer_auth(&*auth_proof)
                        .send()
                        .await
                        .map(|r| r.status().is_success())
                        .unwrap_or(false);
                    if exists {
                        cfg.uploaded_assets.insert(sha_lower.clone());
                    } else {
                        let enc_blob = encrypt_asset(&data_keys.asset_key, &sha_lower, &raw)?;
                        let resp = client
                            .put(format!("{base}/api/assets/{sha_lower}"))
                            .bearer_auth(&*auth_proof)
                            .header("Content-Type", "application/octet-stream")
                            .header("X-Original-Mime", &mime)
                            .body(enc_blob)
                            .send()
                            .await
                            .map_err(|e| format!("上传白板附件到 R2 失败: {e}"))?;
                        let st = resp.status();
                        let text = resp.text().await.unwrap_or_default();
                        if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                            cfg.last_sync_error = Some(stop_msg.clone());
                            let _ = save_stored_config(&cfg);
                            let q = fetch_quota().await.ok();
                            return Ok(CloudSyncRunReport {
                                ok: false,
                                pulled: pulled_count,
                                pushed: pushed_count,
                                assets_uploaded,
                                assets_downloaded,
                                vault_synced: vault_unlocked,
                                stop_loss_tripped: true,
                                safety_guard_tripped: false,
                                safety_alert: None,
                                latest_rev: cfg.last_sync_rev,
                                message: stop_msg,
                                quota: q,
                                status: super::get_public_status(),
                            });
                        }
                        if st.is_success() {
                            cfg.uploaded_assets.insert(sha_lower.clone());
                            assets_uploaded += 1;
                        }
                    }
                }
                if cfg.uploaded_assets.contains(&sha_lower) {
                    let meta = SyncedWhiteboardAssetMeta {
                        asset_id: asset_id.clone(),
                        sha256: sha_lower,
                        mime,
                        size: raw.len(),
                    };
                    let json_bytes = serde_json::to_vec(&meta).unwrap_or_default();
                    let fp = sha256_hex(&json_bytes);
                    if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                        let ct = encrypt_record(
                            &data_keys.record_key,
                            "whiteboard_asset_meta",
                            &asset_id,
                            &json_bytes,
                        )?;
                        let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                        pending.push(PendingMutation {
                            key,
                            entity_type: "whiteboard_asset_meta".into(),
                            entity_id: asset_id,
                            deleted: false,
                            updated_at: now_unix_ms(),
                            ciphertext_b64: ct,
                            base_rev,
                            fingerprint: fp,
                            ..Default::default()
                        });
                    }
                }
            }
        }

        // 2c-wb-snap. Whiteboard Snapshots (bidirectional E2EE sync with R2 overflow >800KB)
        if let Ok(all_snaps) = whiteboard::list_all_snapshots_for_sync() {
            for snap in all_snaps {
                let key = format!("whiteboard_snapshot:{}", snap.id);
                live_keys.insert(key.clone());
                let Ok(json_bytes) = serde_json::to_vec(&snap) else {
                    continue;
                };
                let fp = sha256_hex(&json_bytes);
                if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                    let mut new_overflow_hash: Option<String> = None;
                    let mut ct = encrypt_record(
                        &data_keys.record_key,
                        "whiteboard_snapshot",
                        &snap.id,
                        &json_bytes,
                    )?;
                    if ct.len() > D1_MAX_CIPHERTEXT_CHARS {
                        if cfg.r2_enabled && json_bytes.len() <= 24 * 1024 * 1024 {
                            let blob_hash = sha256_hex(&json_bytes);
                            if !cfg.uploaded_assets.contains(&blob_hash) {
                                let enc_blob =
                                    encrypt_asset(&data_keys.asset_key, &blob_hash, &json_bytes)?;
                                let resp = client
                                    .put(format!("{base}/api/assets/{blob_hash}"))
                                    .bearer_auth(&*auth_proof)
                                    .header("Content-Type", "application/octet-stream")
                                    .header("X-Original-Mime", "application/json")
                                    .body(enc_blob)
                                    .send()
                                    .await
                                    .map_err(|e| format!("上传超大白板快照到 R2 失败: {e}"))?;
                                let st = resp.status();
                                let text = resp.text().await.unwrap_or_default();
                                if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                                    cfg.last_sync_error = Some(stop_msg.clone());
                                    let _ = save_stored_config(&cfg);
                                    let q = fetch_quota().await.ok();
                                    return Ok(CloudSyncRunReport {
                                        ok: false,
                                        pulled: pulled_count,
                                        pushed: pushed_count,
                                        assets_uploaded,
                                        assets_downloaded,
                                        vault_synced: vault_unlocked,
                                        stop_loss_tripped: true,
                                        safety_guard_tripped: false,
                                        safety_alert: None,
                                        latest_rev: cfg.last_sync_rev,
                                        message: stop_msg,
                                        quota: q,
                                        status: super::get_public_status(),
                                    });
                                }
                                if !st.is_success() {
                                    return Err(format!(
                                        "上传超大白板快照到 R2 失败（HTTP {}）",
                                        st.as_u16()
                                    ));
                                }
                                cfg.uploaded_assets.insert(blob_hash.clone());
                                assets_uploaded += 1;
                            }
                            new_overflow_hash = Some(blob_hash.clone());
                            let pointer_bytes = serde_json::to_vec(&json!({
                                "__r2_overflow_hash": blob_hash,
                                "__orig_bytes": json_bytes.len(),
                                "id": snap.id,
                                "board_id": snap.board_id,
                                "label": snap.label,
                                "node_count": snap.node_count,
                                "created_at": snap.created_at,
                            }))
                            .unwrap_or_default();
                            ct = encrypt_record(
                                &data_keys.record_key,
                                "whiteboard_snapshot",
                                &snap.id,
                                &pointer_bytes,
                            )?;
                        } else {
                            continue;
                        }
                    }
                    let replaced_overflow_hash = cfg
                        .overflow_hashes
                        .get(&key)
                        .filter(|prev| new_overflow_hash.as_deref() != Some(prev.as_str()))
                        .cloned();
                    let asset_refs = if cfg.r2_enabled {
                        Some(collect_whiteboard_asset_refs(
                            &snap.doc_json,
                            new_overflow_hash.as_deref(),
                            &mut wb_asset_sha_cache,
                        ))
                    } else {
                        None
                    };
                    let base_rev = cfg
                        .sync_cursors
                        .get(&key)
                        .copied()
                        .map(|r| r as i64)
                        .unwrap_or(-1);
                    pending.push(PendingMutation {
                        key,
                        entity_type: "whiteboard_snapshot".into(),
                        entity_id: snap.id,
                        deleted: false,
                        updated_at: snap.created_at.max(1),
                        ciphertext_b64: ct,
                        base_rev,
                        fingerprint: fp,
                        asset_refs,
                        new_overflow_hash,
                        replaced_overflow_hash,
                    });
                }
            }
        }
    }

    // 2d. Vault Items (ONLY when unlocked!)
    if vault_unlocked {
        if let Some(vpath) = vault_db_path() {
            if let Ok(vconn) = vault::open_existing(&vpath) {
                let items_res = vault_state.with_session(|session| {
                    let summaries = vault::list(&vconn, session)?;
                    let mut out = Vec::with_capacity(summaries.len());
                    for s in summaries {
                        if s.id.starts_with("test-") {
                            continue;
                        }
                        if let Ok(editable) = vault::editable(&vconn, session, &s.id) {
                            out.push(SyncedVaultPayload {
                                id: s.id,
                                input: editable,
                                updated_at: s.updated_at,
                                deleted_at: s.deleted_at,
                            });
                        }
                    }
                    Ok(out)
                });
                if let Ok(vp_list) = items_res {
                    for vp in vp_list {
                        let key = format!("vault_item:{}", vp.id);
                        live_keys.insert(key.clone());
                        let json_bytes = Zeroizing::new(serde_json::to_vec(&vp).unwrap_or_default());
                        let fp = sha256_hex(&json_bytes);
                        if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
                            let is_deleted = vp.deleted_at.is_some();
                            let ct = encrypt_record(
                                &data_keys.record_key,
                                "vault_item",
                                &vp.id,
                                &json_bytes,
                            )?;
                            let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                            pending.push(PendingMutation {
                                key,
                                entity_type: "vault_item".into(),
                                entity_id: vp.id,
                                deleted: is_deleted,
                                updated_at: (vp.updated_at as i64) * 1000,
                                ciphertext_b64: ct,
                                base_rev,
                                fingerprint: fp,
                                ..Default::default()
                            });
                        }
                    }
                }

                // 2d-layout. Vault Canvas Layout (item UUIDs + integer grid/canvas coords only; ZERO secrets)
                if let Ok(raw_layout) = vault::layout(&vconn) {
                    let non_test: Vec<LayoutEntry> = raw_layout
                        .into_iter()
                        .filter(|e| !e.id.starts_with("test-"))
                        .collect();
                    let entries = canonicalize_vault_layout_entries(&non_test);
                    if !entries.is_empty() {
                        let key = "vault_layout:default".to_string();
                        live_keys.insert(key.clone());
                        let fp = canonical_vault_layout_fingerprint(&entries);
                        if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str())
                        {
                            let updated_at = now_unix_secs();
                            let payload = SyncedVaultLayoutPayload {
                                entries,
                                updated_at,
                            };
                            let json_bytes = serde_json::to_vec(&payload)
                                .map_err(|e| format!("序列化密码库布局失败: {e}"))?;
                            let mut ct = encrypt_record(
                                &data_keys.record_key,
                                "vault_layout",
                                "default",
                                &json_bytes,
                            )?;
                            let mut new_overflow_hash: Option<String> = None;
                            let mut can_push = true;
                            if ct.len() > D1_MAX_CIPHERTEXT_CHARS {
                                if cfg.r2_enabled && json_bytes.len() <= 24 * 1024 * 1024 {
                                    let blob_hash = sha256_hex(&json_bytes);
                                    if !cfg.uploaded_assets.contains(&blob_hash) {
                                        let enc_blob = encrypt_asset(
                                            &data_keys.asset_key,
                                            &blob_hash,
                                            &json_bytes,
                                        )?;
                                        let resp = client
                                            .put(format!("{base}/api/assets/{blob_hash}"))
                                            .bearer_auth(&*auth_proof)
                                            .header("Content-Type", "application/octet-stream")
                                            .header("X-Original-Mime", "application/json")
                                            .body(enc_blob)
                                            .send()
                                            .await
                                            .map_err(|e| {
                                                format!("上传超大密码库布局到 R2 失败: {e}")
                                            })?;
                                        let st = resp.status();
                                        let text = resp.text().await.unwrap_or_default();
                                        if let Some(stop_msg) = check_stop_loss_error(st, &text) {
                                            cfg.last_sync_error = Some(stop_msg.clone());
                                            let _ = save_stored_config(&cfg);
                                            let q = fetch_quota().await.ok();
                                            return Ok(CloudSyncRunReport {
                                                ok: false,
                                                pulled: pulled_count,
                                                pushed: pushed_count,
                                                assets_uploaded,
                                                assets_downloaded,
                                                vault_synced: vault_unlocked,
                                                stop_loss_tripped: true,
                                                safety_guard_tripped: false,
                                                safety_alert: None,
                                                latest_rev: cfg.last_sync_rev,
                                                message: stop_msg,
                                                quota: q,
                                                status: super::get_public_status(),
                                            });
                                        }
                                        if !st.is_success() {
                                            return Err(format!(
                                                "上传超大密码库布局到 R2 失败（HTTP {}）",
                                                st.as_u16()
                                            ));
                                        }
                                        cfg.uploaded_assets.insert(blob_hash.clone());
                                        assets_uploaded += 1;
                                    }
                                    new_overflow_hash = Some(blob_hash.clone());
                                    let pointer_bytes = serde_json::to_vec(&json!({
                                        "__r2_overflow_hash": blob_hash,
                                        "__orig_bytes": json_bytes.len(),
                                        "updated_at": updated_at,
                                    }))
                                    .unwrap_or_default();
                                    ct = encrypt_record(
                                        &data_keys.record_key,
                                        "vault_layout",
                                        "default",
                                        &pointer_bytes,
                                    )?;
                                } else {
                                    can_push = false;
                                }
                            }
                            if can_push {
                                let replaced_overflow_hash = cfg
                                    .overflow_hashes
                                    .get(&key)
                                    .filter(|prev| new_overflow_hash.as_deref() != Some(prev.as_str()))
                                    .cloned();
                                let asset_refs = if cfg.r2_enabled {
                                    Some(new_overflow_hash.iter().cloned().collect())
                                } else {
                                    None
                                };
                                let base_rev = cfg
                                    .sync_cursors
                                    .get(&key)
                                    .copied()
                                    .map(|r| r as i64)
                                    .unwrap_or(-1);
                                pending.push(PendingMutation {
                                    key,
                                    entity_type: "vault_layout".into(),
                                    entity_id: "default".into(),
                                    deleted: false,
                                    updated_at: (updated_at as i64) * 1000,
                                    ciphertext_b64: ct,
                                    base_rev,
                                    fingerprint: fp,
                                    asset_refs,
                                    new_overflow_hash,
                                    replaced_overflow_hash,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 2e. Detect local deletions of previously synced records (or stray cloud records in local-authority mode)
    let mut push_del_notes = 0usize;
    let mut push_del_bookmarks = 0usize;
    let mut push_del_vault = 0usize;
    let mut push_del_whiteboards = 0usize;
    let mut push_del_samples: Vec<String> = Vec::new();
    let purged_trash_hashes = note_store::list_trashed_purge_hashes().unwrap_or_default();

    if opts.force_push_local_authority {
        for key in &remote_live_keys_for_override {
            if live_keys.contains(key) {
                continue;
            }
            let Some((etype, eid)) = key.split_once(':') else {
                continue;
            };
            if (etype == "vault_item" || etype == "vault_layout") && !vault_unlocked {
                continue;
            }
            if !matches!(
                etype,
                "note"
                    | "note_tags"
                    | "whiteboard"
                    | "whiteboard_snapshot"
                    | "bookmark_space"
                    | "bookmark_category"
                    | "bookmark_item"
                    | "vault_item"
                    | "vault_layout"
            ) {
                continue;
            }
            pending.push(PendingMutation {
                key: key.clone(),
                entity_type: etype.to_string(),
                entity_id: eid.to_string(),
                deleted: true,
                updated_at: now_unix_ms(),
                ciphertext_b64: String::new(),
                base_rev: -1,
                fingerprint: String::new(),
                asset_refs: Some(Vec::new()),
                new_overflow_hash: None,
                replaced_overflow_hash: cfg.overflow_hashes.get(key.as_str()).cloned(),
            });
        }
    } else {
        let previously_synced: Vec<(String, u64)> = cfg
            .sync_cursors
            .iter()
            .map(|(k, &v)| (k.clone(), v))
            .collect();
        for (key, rev) in previously_synced {
            if live_keys.contains(&key) {
                continue;
            }
            let Some((etype, eid)) = key.split_once(':') else {
                continue;
            };
            if (etype == "vault_item" || etype == "vault_layout") && !vault_unlocked {
                continue; // Do not treat locked vault items or layout as deleted!
            }
            if etype == "whiteboard" && eid == whiteboard::QUICK_STICKY_BOARD_ID {
                continue;
            }
            if (etype == "note_file_meta" || etype == "whiteboard_asset_meta") && !cfg.r2_enabled {
                continue;
            }
            if !matches!(
                etype,
                "note"
                    | "note_tags"
                    | "whiteboard"
                    | "whiteboard_snapshot"
                    | "bookmark_space"
                    | "bookmark_category"
                    | "bookmark_item"
                    | "vault_item"
                    | "vault_layout"
            ) {
                continue;
            }
            if cfg.sync_fingerprints.contains_key(&key) {
                let is_intentional_trash_purge =
                    etype == "note" && purged_trash_hashes.contains(eid);
                if !is_intentional_trash_purge {
                    match etype {
                        "note" => push_del_notes += 1,
                        "whiteboard" => push_del_whiteboards += 1,
                        "bookmark_item" => push_del_bookmarks += 1,
                        "vault_item" => push_del_vault += 1,
                        _ => {}
                    }
                    if !matches!(etype, "whiteboard_snapshot" | "note_tags" | "vault_layout") {
                        push_sample(&mut push_del_samples, format!("云端删除 {etype}:{eid}"));
                    }
                }
                pending.push(PendingMutation {
                    key: key.clone(),
                    entity_type: etype.to_string(),
                    entity_id: eid.to_string(),
                    deleted: true,
                    updated_at: now_unix_ms(),
                    ciphertext_b64: String::new(),
                    base_rev: rev as i64,
                    fingerprint: String::new(),
                    asset_refs: Some(Vec::new()),
                    new_overflow_hash: None,
                    replaced_overflow_hash: cfg.overflow_hashes.get(key.as_str()).cloned(),
                });
            }
        }
    }

    // Push Safety Guard check BEFORE pushing any mass deletions to cloud!
    if !opts.bypass_safety_guard && !opts.force_push_local_authority {
        let synced_total = cfg
            .sync_fingerprints
            .keys()
            .filter(|k| {
                k.starts_with("note:")
                    || k.starts_with("whiteboard:")
                    || k.starts_with("bookmark_item:")
                    || k.starts_with("vault_item:")
            })
            .count()
            .max(local_total_entities);
        if let Some(alert) = evaluate_push_guard(
            &cfg,
            push_del_notes,
            push_del_bookmarks,
            push_del_vault,
            push_del_whiteboards,
            synced_total,
            push_del_samples,
        ) {
            cfg.safety_guard_alert = Some(alert.clone());
            cfg.auto_sync_paused_kind = Some("safety_guard".into());
            cfg.auto_sync_paused_reason = Some(alert.summary.clone());
            cfg.last_sync_error = Some(alert.summary.clone());
            let _ = save_stored_config(&cfg);
            let ev_guard = make_ev(
                "error",
                "error",
                alert.title.clone(),
                0,
                pending.len(),
                100,
                pulled_count,
                0,
                assets_uploaded,
                assets_to_upload_total,
                alert.summary.clone(),
            );
            emit_sync_progress(app, &ev_guard);
            return Ok(CloudSyncRunReport {
                ok: false,
                pulled: pulled_count,
                pushed: 0,
                assets_uploaded,
                assets_downloaded,
                vault_synced: vault_unlocked,
                stop_loss_tripped: false,
                safety_guard_tripped: true,
                safety_alert: Some(alert.clone()),
                latest_rev: cfg.last_sync_rev,
                message: alert.summary,
                quota: pre_quota,
                status: super::get_public_status(),
            });
        }
    }

    // Push incremental changes in byte-capped batches (<=25 items AND <=650KB) to stay well within
    // Cloudflare Workers & D1 free-tier limits, piggybacking live job_progress onto /api/sync/push!
    let total_to_push = pending.len();
    let mut batches: Vec<Vec<&PendingMutation>> = Vec::new();
    let mut cur_batch: Vec<&PendingMutation> = Vec::new();
    let mut cur_bytes = 0usize;
    for m in &pending {
        let m_bytes = m.ciphertext_b64.len() + 256;
        if !cur_batch.is_empty()
            && (cur_batch.len() >= PUSH_BATCH_SIZE || cur_bytes + m_bytes > PUSH_BATCH_MAX_BYTES)
        {
            batches.push(cur_batch);
            cur_batch = Vec::new();
            cur_bytes = 0;
        }
        cur_bytes += m_bytes;
        cur_batch.push(m);
    }
    if !cur_batch.is_empty() {
        batches.push(cur_batch);
    }

    let mut processed_so_far = 0usize;
    let mut pushed_signal_domains: HashSet<&'static str> = HashSet::new();
    for (batch_idx, chunk) in batches.iter().enumerate() {
        let next_done = (processed_so_far + chunk.len()).min(total_to_push);
        let pct = if total_to_push > 0 {
            65 + ((next_done * 32) / total_to_push).min(32) as u8
        } else {
            95
        };
        let ev_push = make_ev(
            "running",
            "push",
            format!("正在增量推送密文 ({next_done} / {total_to_push})"),
            next_done,
            total_to_push,
            pct,
            pulled_count,
            pushed_count,
            assets_uploaded,
            assets_to_upload_total,
            format!("第 {}/{} 批 · 原子批量写入 D1", batch_idx + 1, batches.len()),
        );
        emit_sync_progress(app, &ev_push);

        let mut_json: Vec<Value> = chunk
            .iter()
            .map(|m| {
                let mut obj = json!({
                    "entity_type": m.entity_type,
                    "entity_id": m.entity_id,
                    "deleted": m.deleted,
                    "updated_at": m.updated_at,
                    "ciphertext_b64": m.ciphertext_b64,
                    "base_rev": m.base_rev,
                    "force": true,
                });
                if let Some(map) = obj.as_object_mut() {
                    if let Some(ref refs) = m.asset_refs {
                        map.insert("asset_refs".to_string(), json!(refs));
                    }
                    if let Some(ref old_ov) = m.replaced_overflow_hash {
                        map.insert("replaced_overflow_hash".to_string(), json!(old_ov));
                    }
                }
                obj
            })
            .collect();

        let resp = client
            .post(format!("{base}/api/sync/push"))
            .bearer_auth(&*auth_proof)
            .json(&json!({
                "mutations": mut_json,
                "job_progress": ev_push,
            }))
            .send()
            .await
            .map_err(|e| format!("推送本地增量失败: {e}"))?;
        let st = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if let Some(stop_msg) = check_stop_loss_error(st, &text) {
            cfg.last_sync_error = Some(stop_msg.clone());
            let _ = save_stored_config(&cfg);
            let ev_stop = make_ev(
                "error",
                "error",
                "已触发额度止损熔断".into(),
                pushed_count,
                total_to_push,
                100,
                pulled_count,
                pushed_count,
                assets_uploaded,
                assets_to_upload_total,
                stop_msg.clone(),
            );
            emit_sync_progress(app, &ev_stop);
            post_cloud_job_status(&client, &base, &auth_proof, &ev_stop).await;
            let q = fetch_quota().await.ok();
            return Ok(CloudSyncRunReport {
                ok: false,
                pulled: pulled_count,
                pushed: pushed_count,
                assets_uploaded,
                assets_downloaded,
                vault_synced: vault_unlocked,
                stop_loss_tripped: true,
                safety_guard_tripped: false,
                safety_alert: None,
                latest_rev: cfg.last_sync_rev,
                message: stop_msg,
                quota: q,
                status: super::get_public_status(),
            });
        }
        if !st.is_success() {
            let detail = serde_json::from_str::<Value>(&text)
                .ok()
                .and_then(|v| {
                    v.get("message")
                        .or_else(|| v.get("error"))
                        .and_then(Value::as_str)
                        .map(str::to_string)
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| text.chars().take(160).collect());
            return Err(format!("推送本地增量失败（HTTP {}: {detail}）", st.as_u16()));
        }

        let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if let Some(rev) = val.get("latest_rev").and_then(Value::as_u64) {
            if rev > cfg.last_sync_rev {
                cfg.last_sync_rev = rev;
            }
            if vault_unlocked && rev > cfg.vault_sync_rev {
                cfg.vault_sync_rev = rev;
            }
        }
        if let Some(applied) = val.get("applied").and_then(Value::as_array) {
            let mut cleared_purged_note_hashes: Vec<String> = Vec::new();
            for item in applied {
                let et = item.get("entity_type").and_then(Value::as_str).unwrap_or("");
                let eid = item.get("entity_id").and_then(Value::as_str).unwrap_or("");
                let r = item.get("rev").and_then(Value::as_u64).unwrap_or(cfg.last_sync_rev);
                let k = format!("{et}:{eid}");
                cfg.sync_cursors.insert(k.clone(), r);
                if let Some(pm) = chunk.iter().find(|m| m.key == k) {
                    if pm.deleted {
                        cfg.sync_fingerprints.remove(&k);
                        cfg.overflow_hashes.remove(&k);
                        if et == "note" && !eid.is_empty() {
                            cleared_purged_note_hashes.push(eid.to_string());
                        }
                    } else {
                        cfg.sync_fingerprints.insert(k.clone(), pm.fingerprint.clone());
                        if let Some(ref new_ov) = pm.new_overflow_hash {
                            cfg.overflow_hashes.insert(k.clone(), new_ov.clone());
                        } else {
                            cfg.overflow_hashes.remove(&k);
                        }
                    }
                    if let Some(ref old_ov) = pm.replaced_overflow_hash {
                        cfg.uploaded_assets.remove(old_ov);
                    }
                }
                if et.starts_with("bookmark_") {
                    pushed_signal_domains.insert("bookmark");
                } else if et == "vault_item" || et == "vault_layout" {
                    pushed_signal_domains.insert("vault");
                }
                pushed_count += 1;
            }
            if !cleared_purged_note_hashes.is_empty() {
                let _ = note_store::clear_trashed_purge_hashes(&cleared_purged_note_hashes);
            }
        }
        processed_so_far = next_done;
        // Resumable incremental checkpoint after every batch
        let _ = save_stored_config(&cfg);
    }

    if !pushed_signal_domains.is_empty() {
        let domains: Vec<&str> = pushed_signal_domains.into_iter().collect();
        let _ = app.emit_all(
            super::EVENT_SYNC_SIGNAL_PUSH,
            json!({ "domains": domains, "rev": cfg.last_sync_rev }),
        );
    }

    let now_ts = create_timestamp();
    let skip_note_hint = if skipped_oversized_notes > 0 {
        format!("（跳过 {skipped_oversized_notes} 篇超 1MB 笔记，需启用 R2 存储）")
    } else {
        String::new()
    };
    let summary = if vault_unlocked {
        format!(
            "同步完成：拉取 {pulled_count} 条，推送 {pushed_count} 条（含密码库）{}{skip_note_hint}",
            if assets_uploaded + assets_downloaded > 0 {
                format!("，附件 ↑{assets_uploaded} / ↓{assets_downloaded}")
            } else {
                String::new()
            }
        )
    } else {
        format!(
            "同步完成：拉取 {pulled_count} 条，推送 {pushed_count} 条（密码库未解锁，已跳过密码条目）{}{skip_note_hint}",
            if assets_uploaded + assets_downloaded > 0 {
                format!("，附件 ↑{assets_uploaded} / ↓{assets_downloaded}")
            } else {
                String::new()
            }
        )
    };

    cfg.last_sync_at = Some(now_ts);
    cfg.last_sync_error = None;
    cfg.safety_guard_alert = None;
    cfg.last_sync_summary = Some(summary.clone());
    save_stored_config(&cfg)?;

    let ev_done = make_ev(
        "done",
        "done",
        if opts.force_push_local_authority {
            "已以本地为准完成云端覆盖".into()
        } else if opts.force_pull_cloud_authority {
            "已以云端为准安全恢复本地数据".into()
        } else {
            "增量同步已完成".into()
        },
        total_to_push,
        total_to_push,
        100,
        pulled_count,
        pushed_count,
        assets_uploaded,
        assets_to_upload_total,
        summary.clone(),
    );
    emit_sync_progress(app, &ev_done);
    let had_traffic = pulled_count + pushed_count + assets_uploaded + assets_downloaded > 0
        || opts.force_push_local_authority
        || opts.force_pull_cloud_authority;
    if had_traffic {
        post_cloud_job_status(&client, &base, &auth_proof, &ev_done).await;
    }

    // Only refresh quota after actual sync traffic (saves 1 Worker request + D1 reads on every idle startup/no-op check)
    let mut post_quota = if had_traffic {
        fetch_quota().await.ok()
    } else {
        None
    };

    // One-time best-effort backfill of zero-knowledge R2 hash ref-counting index so Worker Cron auto-GC activates!
    // Guarded to run at most once per app session so a single locked-vault record can NEVER cause repeated full-DB pulls.
    if cfg.r2_enabled && !BACKFILL_ATTEMPTED_THIS_SESSION.load(std::sync::atomic::Ordering::Relaxed) {
        let needs_backfill = cfg.asset_refs_backfilled_version < 1
            || post_quota
                .as_ref()
                .and_then(|q| q.r2_auto_gc.as_ref())
                .is_some_and(|g| g.uncovered_count > 0);
        if needs_backfill {
            BACKFILL_ATTEMPTED_THIS_SESSION.store(true, std::sync::atomic::Ordering::Relaxed);
            if let Ok(complete) =
                backfill_cloud_asset_refs(&client, &base, &auth_proof, &data_keys, &mut cfg).await
            {
                if complete {
                    cfg.asset_refs_backfilled_version = 1;
                }
                let _ = save_stored_config(&cfg);
                if complete {
                    if let Ok(refreshed) = fetch_quota().await {
                        post_quota = Some(refreshed);
                    }
                }
            }
        }
    }

    Ok(CloudSyncRunReport {
        ok: true,
        pulled: pulled_count,
        pushed: pushed_count,
        assets_uploaded,
        assets_downloaded,
        vault_synced: vault_unlocked,
        stop_loss_tripped: post_quota.as_ref().is_some_and(|q| q.stop_loss_active),
        safety_guard_tripped: false,
        safety_alert: None,
        latest_rev: cfg.last_sync_rev,
        message: summary,
        quota: post_quota,
        status: super::get_public_status(),
    })
}

/// Immediately encrypts (`RCS1`) and uploads a single local whiteboard asset to Cloudflare R2
/// and publishes its `whiteboard_asset_meta` record so real-time Web/iPhone peers can display
/// dragged/pasted photos within ~500ms instead of waiting for the next background D1 sync cycle.
pub async fn sync_whiteboard_asset_upload_now(asset_id: &str) -> Result<SyncedWhiteboardAssetMeta, String> {
    let clean_id = asset_id.trim();
    if clean_id.is_empty() {
        return Err("无效附件 ID".to_string());
    }
    let mut cfg = load_stored_config();
    if !cfg.enabled || !cfg.sync_initialized {
        return Err("云端同步未开启".to_string());
    }
    if !cfg.r2_enabled {
        return Err("当前云端未开启 R2 附件存储".to_string());
    }
    let base = endpoint_base(&cfg)?;
    let (smk, salt, auth_proof) = decode_sync_keys(&cfg)?;
    let data_keys = derive_data_keys(&smk, &salt);
    let client = build_sync_client()?;

    let raw = whiteboard::read_asset_raw_bytes(clean_id)
        .map_err(|e| format!("LOCAL_ASSET_MISSING: {e}"))?;
    if raw.is_empty() || raw.len() > 24 * 1024 * 1024 {
        return Err("附件大小超出 24MB 限制或为空".to_string());
    }
    let sha_lower = sha256_hex(&raw);
    let mime = whiteboard::mime_for_asset_id(clean_id).to_string();

    if !cfg.uploaded_assets.contains(&sha_lower) {
        let head_ok = client
            .head(format!("{base}/api/assets/{sha_lower}"))
            .bearer_auth(&*auth_proof)
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false);
        if !head_ok {
            let enc_blob = encrypt_asset(&data_keys.asset_key, &sha_lower, &raw)?;
            let resp = client
                .put(format!("{base}/api/assets/{sha_lower}"))
                .bearer_auth(&*auth_proof)
                .header("Content-Type", "application/octet-stream")
                .header("X-Original-Mime", mime.as_str())
                .body(enc_blob)
                .send()
                .await
                .map_err(|e| format!("即时上传白板图片到 R2 失败: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("即时上传白板图片失败（HTTP {}）", resp.status().as_u16()));
            }
        }
        cfg.uploaded_assets.insert(sha_lower.clone());
    }

    let meta = SyncedWhiteboardAssetMeta {
        asset_id: clean_id.to_string(),
        sha256: sha_lower,
        mime,
        size: raw.len(),
    };

    // Best-effort publish `whiteboard_asset_meta` to D1 so future sessions/reloads also resolve it
    let key = format!("whiteboard_asset_meta:{clean_id}");
    if let Ok(json_bytes) = serde_json::to_vec(&meta) {
        let fp = sha256_hex(&json_bytes);
        if cfg.sync_fingerprints.get(&key).map(String::as_str) != Some(fp.as_str()) {
            if let Ok(ct) = encrypt_record(&data_keys.record_key, "whiteboard_asset_meta", clean_id, &json_bytes) {
                let base_rev = cfg.sync_cursors.get(&key).copied().map(|r| r as i64).unwrap_or(-1);
                let now_ms = chrono::Utc::now().timestamp_millis();
                if let Ok(resp) = client
                    .post(format!("{base}/api/sync/push"))
                    .bearer_auth(&*auth_proof)
                    .json(&json!({
                        "mutations": [{
                            "entity_type": "whiteboard_asset_meta",
                            "entity_id": clean_id,
                            "deleted": false,
                            "updated_at": now_ms,
                            "ciphertext_b64": ct,
                            "base_rev": base_rev,
                            "force": true,
                        }]
                    }))
                    .send()
                    .await
                {
                    if resp.status().is_success() {
                        if let Ok(val) = resp.json::<Value>().await {
                            if let Some(r) = val.get("applied").and_then(Value::as_array).and_then(|a| a.first()).and_then(|x| x.get("rev")).and_then(Value::as_u64) {
                                cfg.sync_cursors.insert(key.clone(), r);
                                if r > cfg.last_sync_rev {
                                    cfg.last_sync_rev = r;
                                }
                            }
                        }
                        cfg.sync_fingerprints.insert(key, fp);
                    }
                }
            }
        }
    }
    let _ = save_stored_config(&cfg);
    Ok(meta)
}

/// Immediately downloads and decrypts (`RCS1`) a single remote whiteboard asset from Cloudflare R2
/// into local `whiteboard_assets/` when a Web/iPhone peer inserts a photo in real-time collab.
pub async fn sync_whiteboard_asset_download_now(asset_id: &str, sha256: &str) -> Result<bool, String> {
    let clean_id = asset_id.trim();
    let sha_lower = sha256.trim().to_ascii_lowercase();
    if clean_id.is_empty() || sha_lower.len() < 16 {
        return Err("无效附件参数".to_string());
    }
    if whiteboard::read_asset_raw_bytes(clean_id).is_ok() {
        return Ok(false);
    }
    let cfg = load_stored_config();
    if !cfg.enabled || !cfg.sync_initialized || !cfg.r2_enabled {
        return Err("云端 R2 附件未启用".to_string());
    }
    let base = endpoint_base(&cfg)?;
    let (smk, salt, auth_proof) = decode_sync_keys(&cfg)?;
    let data_keys = derive_data_keys(&smk, &salt);
    let client = build_sync_client()?;

    let resp = client
        .get(format!("{base}/api/assets/{sha_lower}"))
        .bearer_auth(&*auth_proof)
        .send()
        .await
        .map_err(|e| format!("即时下载白板图片失败: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("即时下载白板图片失败（HTTP {}）", resp.status().as_u16()));
    }
    let enc_bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取白板图片密文失败: {e}"))?;
    let plain = decrypt_asset(&data_keys.asset_key, &sha_lower, &enc_bytes)?;
    whiteboard::write_synced_asset_raw_bytes(clean_id, &plain)?;
    Ok(true)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudR2CategoryStat {
    pub key: String,
    pub label: String,
    pub count: usize,
    pub bytes: u64,
    pub tone: String, // "active" | "warn" | "orphan"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudR2TopObject {
    pub sha256: String,
    pub size: u64,
    pub uploaded_ms: u64,
    pub category: String,
    pub detail: String,
    pub is_orphan: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudR2GcReport {
    pub total_r2_objects: usize,
    pub total_r2_bytes: u64,
    pub referenced_count: usize,
    pub orphan_count: usize,
    pub orphan_bytes: u64,
    pub deleted_count: usize,
    pub freed_bytes: u64,
    pub skipped_recent_count: usize,
    #[serde(default)]
    pub local_wb_assets_total: usize,
    #[serde(default)]
    pub local_wb_assets_bytes: u64,
    #[serde(default)]
    pub local_orphan_count: usize,
    #[serde(default)]
    pub local_orphan_bytes: u64,
    #[serde(default)]
    pub local_deleted_count: usize,
    #[serde(default)]
    pub local_freed_bytes: u64,
    #[serde(default)]
    pub breakdown: Vec<CloudR2CategoryStat>,
    #[serde(default)]
    pub top_objects: Vec<CloudR2TopObject>,
    #[serde(default)]
    pub snapshots_count: usize,
    #[serde(default)]
    pub snapshots_bytes: u64,
    #[serde(default)]
    pub index_r2_bytes: u64,
    pub dry_run: bool,
    pub message: String,
}

fn normalize_note_img_hash_candidate(raw: &str) -> Option<String> {
    let mut s = raw.trim();
    if s.starts_with('<') && s.ends_with('>') && s.len() > 2 {
        s = &s[1..s.len() - 1];
    }
    s = s.trim_matches('"').trim_matches('\'').trim();
    if s.is_empty() {
        return None;
    }
    let lower = s.to_ascii_lowercase();
    let stripped = if let Some(rest) = lower.strip_prefix("racoon-asset://localhost/note/") {
        rest
    } else if let Some(rest) = lower.strip_prefix("racoon-asset://localhost/note-thumb/") {
        rest
    } else if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("file://")
    {
        return None;
    } else {
        lower.trim_start_matches('/')
    };
    let clean = stripped
        .split(|c| c == '?' || c == '#' || c == ' ')
        .next()
        .unwrap_or("")
        .trim();
    if clean.len() >= 16 && clean.len() <= 128 && clean.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(clean.to_string())
    } else {
        None
    }
}

fn extract_note_image_hashes_from_content(content: &str, out: &mut HashSet<String>) {
    if content.is_empty() {
        return;
    }
    let bytes = content.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;
    while i < len {
        if bytes[i] == b'!' && i + 1 < len && bytes[i + 1] == b'[' {
            if let Some(close_bracket_rel) = content[i + 2..].find("](") {
                let target_start = i + 2 + close_bracket_rel + 2;
                if let Some(close_paren_rel) = content[target_start..].find(')') {
                    let raw_inner = content[target_start..target_start + close_paren_rel].trim();
                    let raw_target = if raw_inner.starts_with('<') {
                        raw_inner
                            .find('>')
                            .map(|gt| &raw_inner[..=gt])
                            .unwrap_or(raw_inner)
                    } else {
                        raw_inner.split_whitespace().next().unwrap_or("")
                    };
                    if let Some(h) = normalize_note_img_hash_candidate(raw_target) {
                        out.insert(h);
                    }
                    i = target_start + close_paren_rel + 1;
                    continue;
                }
            }
        }
        if bytes[i] == b'<'
            && i + 4 < len
            && bytes[i + 1..i + 4].eq_ignore_ascii_case(b"img")
            && (bytes[i + 4].is_ascii_whitespace() || bytes[i + 4] == b'/')
        {
            if let Some(close_gt_rel) = content[i..].find('>') {
                let tag = &content[i..i + close_gt_rel + 1];
                let tag_lower = tag.to_ascii_lowercase();
                if let Some(src_pos) = tag_lower.find("src=") {
                    let after_eq = tag[src_pos + 4..].trim_start();
                    let raw_target = if let Some(rest) = after_eq.strip_prefix('"') {
                        rest.split('"').next().unwrap_or("")
                    } else if let Some(rest) = after_eq.strip_prefix('\'') {
                        rest.split('\'').next().unwrap_or("")
                    } else {
                        after_eq
                            .split(|c: char| c.is_whitespace() || c == '>' || c == '/')
                            .next()
                            .unwrap_or("")
                    };
                    if let Some(h) = normalize_note_img_hash_candidate(raw_target) {
                        out.insert(h);
                    }
                }
                i += close_gt_rel + 1;
                continue;
            }
        }
        i += 1;
    }
}

#[derive(Debug, Clone, Deserialize)]
struct CloudR2AssetObject {
    sha256: String,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    uploaded_ms: u64,
}

const R2_GC_GRACE_MS: u64 = 10 * 60 * 1000;

fn collect_wb_asset_ids_recursive(val: &Value, out: &mut HashSet<String>) {
    match val {
        Value::Object(map) => {
            for (k, v) in map {
                if k == "assetId" || k == "asset_id" {
                    if let Some(aid) = v.as_str().map(str::trim).filter(|s| !s.is_empty()) {
                        out.insert(aid.to_string());
                    }
                } else {
                    collect_wb_asset_ids_recursive(v, out);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                collect_wb_asset_ids_recursive(item, out);
            }
        }
        _ => {}
    }
}

fn extract_whiteboard_asset_ids_from_doc_json(doc_json: &str, out: &mut HashSet<String>) {
    let Ok(val) = serde_json::from_str::<Value>(doc_json) else {
        return;
    };
    collect_wb_asset_ids_recursive(&val, out);
}

fn select_r2_orphan_objects(
    objects: &[CloudR2AssetObject],
    referenced_hashes: &HashSet<String>,
    now_ms: u64,
    grace_ms: u64,
) -> (Vec<CloudR2AssetObject>, usize) {
    let mut orphans = Vec::new();
    let mut skipped_recent = 0usize;
    for obj in objects {
        let sha = obj.sha256.trim().to_ascii_lowercase();
        if sha.is_empty() || referenced_hashes.contains(&sha) {
            continue;
        }
        if obj.uploaded_ms > 0 && now_ms.saturating_sub(obj.uploaded_ms) < grace_ms {
            skipped_recent += 1;
            continue;
        }
        orphans.push(CloudR2AssetObject {
            sha256: sha,
            size: obj.size,
            uploaded_ms: obj.uploaded_ms,
        });
    }
    (orphans, skipped_recent)
}

fn select_local_wb_orphan_files(
    files: &[(String, u64, u64)],
    active_wb_asset_ids: &HashSet<String>,
    now_ms: u64,
    grace_ms: u64,
) -> (Vec<(String, u64)>, usize) {
    let mut orphans = Vec::new();
    let mut skipped_recent = 0usize;
    for (asset_id, size_bytes, modified_ms) in files {
        let aid = asset_id.trim();
        if aid.is_empty() || active_wb_asset_ids.contains(aid) {
            continue;
        }
        if *modified_ms > 0 && now_ms.saturating_sub(*modified_ms) < grace_ms {
            skipped_recent += 1;
            continue;
        }
        orphans.push((aid.to_string(), *size_bytes));
    }
    (orphans, skipped_recent)
}

/// One-time zero-knowledge backfill of `sync_asset_refs` on the Cloudflare Worker for all active
/// cloud records (`note`, `whiteboard`, `whiteboard_snapshot`, `vault_layout`). Once 100% of live
/// records are covered, the Worker's daily Cron auto-GC activates autonomously without Desktop.
async fn backfill_cloud_asset_refs(
    client: &Client,
    base: &str,
    auth_proof: &str,
    data_keys: &super::crypto::DataKeys,
    cfg: &mut CloudSyncStoredConfig,
) -> Result<bool, String> {
    let mut wb_meta_sha_by_asset_id: HashMap<String, String> = HashMap::new();
    let mut pending_wb_docs: Vec<(String, String, String, Option<String>)> = Vec::new();
    let mut entries: Vec<Value> = Vec::new();
    let mut local_note_by_hash: HashMap<String, NoteDto> = HashMap::new();
    if let Ok(notes) = note_store::get_all_notes() {
        for n in notes {
            if let Some(h) = n.hash.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                local_note_by_hash.insert(h.to_string(), n);
            }
        }
    }

    let mut cursor: u64 = 0;
    loop {
        let resp = client
            .get(format!("{base}/api/sync/pull?since={cursor}&limit=200"))
            .bearer_auth(auth_proof)
            .send()
            .await
            .map_err(|e| format!("拉取云端引用回填失败: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("拉取云端引用回填失败（HTTP {}）", resp.status().as_u16()));
        }
        let body: PullResp = resp
            .json()
            .await
            .map_err(|e| format!("解析云端引用回填失败: {e}"))?;
        for rec in &body.records {
            if rec.deleted || rec.ciphertext_b64.trim().is_empty() {
                continue;
            }
            if !matches!(
                rec.entity_type.as_str(),
                "note" | "whiteboard" | "whiteboard_snapshot" | "vault_layout" | "whiteboard_asset_meta"
            ) {
                continue;
            }
            let Ok(plain) = decrypt_record(
                &data_keys.record_key,
                &rec.entity_type,
                &rec.entity_id,
                &rec.ciphertext_b64,
            ) else {
                // Skip undecryptable record -> Worker keeps coverage_complete=false for safety
                continue;
            };
            let val = serde_json::from_slice::<Value>(&plain).unwrap_or(Value::Null);
            let ov_hash = val
                .get("__r2_overflow_hash")
                .and_then(Value::as_str)
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| s.len() >= 16);
            if let Some(ref ov) = ov_hash {
                cfg.overflow_hashes
                    .insert(format!("{}:{}", rec.entity_type, rec.entity_id), ov.clone());
            }

            match rec.entity_type.as_str() {
                "whiteboard_asset_meta" => {
                    let aid = val
                        .get("asset_id")
                        .and_then(Value::as_str)
                        .unwrap_or(&rec.entity_id)
                        .trim()
                        .to_string();
                    let sha = val
                        .get("sha256")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_ascii_lowercase();
                    if !aid.is_empty() && !sha.is_empty() {
                        wb_meta_sha_by_asset_id.insert(aid, sha);
                    }
                }
                "note" => {
                    let mut refs: HashSet<String> = HashSet::new();
                    if let Some(ref ov) = ov_hash {
                        refs.insert(ov.clone());
                    }
                    if let Some(th) = val
                        .get("thumb_hash")
                        .and_then(Value::as_str)
                        .and_then(normalize_note_img_hash_candidate)
                    {
                        refs.insert(th);
                    }
                    if let Some(c) = val.get("content").and_then(Value::as_str) {
                        extract_note_image_hashes_from_content(c, &mut refs);
                    }
                    // For overflow notes whose body lives in R2, also scan the matching local note content
                    if let Some(local_n) = local_note_by_hash.get(&rec.entity_id) {
                        if let Some(th) = local_n
                            .thumb_hash
                            .as_deref()
                            .and_then(normalize_note_img_hash_candidate)
                        {
                            refs.insert(th);
                        }
                        extract_note_image_hashes_from_content(&local_n.content, &mut refs);
                    }
                    let mut list: Vec<String> = refs.into_iter().collect();
                    list.sort();
                    entries.push(json!({
                        "entity_type": "note",
                        "entity_id": rec.entity_id,
                        "asset_refs": list,
                    }));
                }
                "vault_layout" => {
                    let list: Vec<String> = ov_hash.into_iter().collect();
                    entries.push(json!({
                        "entity_type": "vault_layout",
                        "entity_id": rec.entity_id,
                        "asset_refs": list,
                    }));
                }
                "whiteboard" | "whiteboard_snapshot" => {
                    let mut doc_json = val
                        .get("doc_json")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if doc_json.is_empty() {
                        if let Some(ref ov) = ov_hash {
                            if let Ok(ov_resp) = client
                                .get(format!("{base}/api/assets/{ov}"))
                                .bearer_auth(auth_proof)
                                .send()
                                .await
                            {
                                if ov_resp.status().is_success() {
                                    if let Ok(enc) = ov_resp.bytes().await {
                                        if let Ok(dec) = decrypt_asset(&data_keys.asset_key, ov, &enc) {
                                            if let Ok(v2) = serde_json::from_slice::<Value>(&dec) {
                                                doc_json = v2
                                                    .get("doc_json")
                                                    .and_then(Value::as_str)
                                                    .unwrap_or("")
                                                    .to_string();
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    pending_wb_docs.push((rec.entity_type.clone(), rec.entity_id.clone(), doc_json, ov_hash));
                }
                _ => {}
            }
        }
        if !body.has_more || body.next_cursor <= cursor {
            break;
        }
        cursor = body.next_cursor;
    }

    for (etype, eid, doc_json, ov_hash) in pending_wb_docs {
        let mut refs: HashSet<String> = HashSet::new();
        if let Some(ov) = ov_hash {
            refs.insert(ov);
        }
        let mut aids: HashSet<String> = HashSet::new();
        extract_whiteboard_asset_ids_from_doc_json(&doc_json, &mut aids);
        for aid in aids {
            if let Some(sha) = wb_meta_sha_by_asset_id.get(&aid) {
                refs.insert(sha.clone());
            } else if let Ok(raw) = whiteboard::read_asset_raw_bytes(&aid) {
                if !raw.is_empty() {
                    refs.insert(sha256_hex(&raw));
                }
            }
        }
        let mut list: Vec<String> = refs.into_iter().collect();
        list.sort();
        entries.push(json!({
            "entity_type": etype,
            "entity_id": eid,
            "asset_refs": list,
        }));
    }

    let mut coverage_complete = false;
    for chunk in entries.chunks(200) {
        let resp = client
            .post(format!("{base}/api/assets/refs/sync"))
            .bearer_auth(auth_proof)
            .json(&json!({ "entries": chunk }))
            .send()
            .await
            .map_err(|e| format!("回填云端 R2 引用索引失败: {e}"))?;
        if resp.status() == reqwest::StatusCode::NOT_FOUND {
            // Older Worker version without /api/assets/refs/sync — silently defer until Worker is upgraded
            return Ok(false);
        }
        if !resp.status().is_success() {
            return Err(format!("回填云端 R2 引用索引失败（HTTP {}）", resp.status().as_u16()));
        }
        if let Ok(v) = resp.json::<Value>().await {
            coverage_complete = v.get("coverage_complete").and_then(Value::as_bool).unwrap_or(false);
        }
    }
    Ok(coverage_complete)
}

/// Scans Cloudflare R2 `assets/` objects (and local `whiteboard_assets/` disk cache) against ALL
/// active cloud + local references (note attachments, active whiteboard & snapshot image/sticky
/// assets, and active R2 overflow blobs), protecting anything modified/uploaded within 10 minutes.
/// When `dry_run == false`, deletes confirmed orphans from R2 (and local disk when `include_local`,
/// plus unreferenced zombie note images when `include_zombie_note_images`).
pub async fn gc_orphan_r2_assets(
    dry_run: bool,
    include_local: bool,
    include_zombie_note_images: bool,
) -> Result<CloudR2GcReport, String> {
    let mut cfg = load_stored_config();
    if !cfg.enabled || !cfg.sync_initialized {
        return Err("请先配置并解锁云端同步".to_string());
    }
    if !cfg.r2_enabled {
        return Err("当前云端部署未启用 R2 存储".to_string());
    }
    let base = endpoint_base(&cfg)?;
    let (smk, salt, auth_proof) = decode_sync_keys(&cfg)?;
    let data_keys = derive_data_keys(&smk, &salt);
    let client = build_sync_client()?;

    // 1. Collect all referenced SHA-256 hashes (cloud D1 active records UNION local stores)
    let mut referenced_hashes: HashSet<String> = HashSet::new();
    let mut active_wb_asset_ids: HashSet<String> = HashSet::new();
    let mut wb_meta_sha_by_asset_id: HashMap<String, String> = HashMap::new();
    // Diagnostic classification maps + local note_file id map for optional zombie cleanup
    let mut active_note_overflow_labels: HashMap<String, String> = HashMap::new();
    let mut active_other_overflow_labels: HashMap<String, String> = HashMap::new();
    let mut active_wb_asset_labels: HashMap<String, String> = HashMap::new();
    let mut note_file_labels: HashMap<String, String> = HashMap::new();
    let mut local_note_file_ids_by_hash: HashMap<String, Vec<i64>> = HashMap::new();
    let mut note_body_referenced_hashes: HashSet<String> = HashSet::new();
    let mut cloud_note_file_meta_hashes: HashSet<String> = HashSet::new();

    // 1a. Local notes (including Trash notes so Trash restore never loses images!), local note files,
    // local whiteboard docs, and local whiteboard snapshot docs
    if let Ok(local_notes) = note_store::get_all_notes() {
        for n in local_notes {
            if let Some(th) = n.thumb_hash.as_deref().and_then(normalize_note_img_hash_candidate) {
                note_body_referenced_hashes.insert(th);
            }
            extract_note_image_hashes_from_content(&n.content, &mut note_body_referenced_hashes);
        }
    }
    if let Ok(local_files) = note_store::get_all_file_summaries() {
        for f in local_files {
            let h = f.hash.trim().to_ascii_lowercase();
            if !h.is_empty() {
                if let Some(fid) = f.id {
                    local_note_file_ids_by_hash.entry(h.clone()).or_default().push(fid);
                }
                if !include_zombie_note_images {
                    referenced_hashes.insert(h.clone());
                }
                let label = if !f.name.trim().is_empty() {
                    f.name.trim().to_string()
                } else {
                    f.mime.trim().to_string()
                };
                note_file_labels.entry(h).or_insert(label);
            }
        }
    }
    if let Ok(local_wbs) = whiteboard::list_all_board_records() {
        for wb in local_wbs {
            extract_whiteboard_asset_ids_from_doc_json(&wb.doc_json, &mut active_wb_asset_ids);
        }
    }
    if let Ok(local_snap_docs) = whiteboard::list_all_snapshot_doc_jsons() {
        for doc_json in local_snap_docs {
            extract_whiteboard_asset_ids_from_doc_json(&doc_json, &mut active_wb_asset_ids);
        }
    }

    // 1b. Scan ALL non-deleted cloud D1 records (since=0) so assets created on iPhone/Web are protected too
    let mut cursor: u64 = 0;
    loop {
        let resp = client
            .get(format!("{base}/api/sync/pull?since={cursor}&limit=200"))
            .bearer_auth(&*auth_proof)
            .send()
            .await
            .map_err(|e| format!("拉取云端引用索引失败: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("拉取云端引用索引失败（HTTP {}）", resp.status().as_u16()));
        }
        let body: PullResp = resp
            .json()
            .await
            .map_err(|e| format!("解析云端引用索引失败: {e}"))?;
        for rec in &body.records {
            if rec.deleted || rec.ciphertext_b64.trim().is_empty() {
                continue;
            }
            let plain = match decrypt_record(
                &data_keys.record_key,
                &rec.entity_type,
                &rec.entity_id,
                &rec.ciphertext_b64,
            ) {
                Ok(p) => p,
                Err(_) => {
                    if matches!(
                        rec.entity_type.as_str(),
                        "note"
                            | "whiteboard"
                            | "whiteboard_snapshot"
                            | "note_file_meta"
                            | "whiteboard_asset_meta"
                            | "vault_layout"
                    ) {
                        return Err(format!(
                            "存在无法解密的云端记录 ({}:{})，为防止误删已中止扫描",
                            rec.entity_type, rec.entity_id
                        ));
                    }
                    continue;
                }
            };
            let val = serde_json::from_slice::<Value>(&plain).unwrap_or(Value::Null);
            // Protect any R2 overflow blob referenced by an active record
            let mut overflow_plain: Option<Vec<u8>> = None;
            if let Some(ov_hash) = val
                .get("__r2_overflow_hash")
                .and_then(Value::as_str)
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
            {
                referenced_hashes.insert(ov_hash.clone());
                let title_hint = val
                    .get("title")
                    .or_else(|| val.get("label"))
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&rec.entity_id);
                if rec.entity_type == "note" {
                    let trash_tag = if val.get("is_delete").and_then(Value::as_bool).unwrap_or(false) {
                        "（回收站）"
                    } else {
                        ""
                    };
                    active_note_overflow_labels
                        .insert(ov_hash.clone(), format!("超长笔记：{title_hint}{trash_tag}"));
                } else {
                    let kind_label = match rec.entity_type.as_str() {
                        "whiteboard" => "大白板",
                        "whiteboard_snapshot" => "白板快照",
                        "vault_layout" => "密码库布局",
                        other => other,
                    };
                    active_other_overflow_labels
                        .insert(ov_hash.clone(), format!("{kind_label}：{title_hint}"));
                }
                if rec.entity_type == "whiteboard" || rec.entity_type == "whiteboard_snapshot" {
                    let ov_resp = client
                        .get(format!("{base}/api/assets/{ov_hash}"))
                        .bearer_auth(&*auth_proof)
                        .send()
                        .await
                        .map_err(|e| format!("读取大白板 R2 引用失败，为防误删已中止: {e}"))?;
                    if !ov_resp.status().is_success() {
                        return Err(format!(
                            "大白板引用对象缺失 (HTTP {})，为防误删已中止扫描",
                            ov_resp.status().as_u16()
                        ));
                    }
                    let enc = ov_resp
                        .bytes()
                        .await
                        .map_err(|e| format!("读取大白板 R2 字节失败: {e}"))?;
                    let dec = decrypt_asset(&data_keys.asset_key, &ov_hash, &enc)
                        .map_err(|e| format!("解密大白板 R2 对象失败，为防误删已中止: {e}"))?;
                    overflow_plain = Some(dec);
                }
            }

            match rec.entity_type.as_str() {
                "note" => {
                    if let Some(th) = val
                        .get("thumb_hash")
                        .and_then(Value::as_str)
                        .and_then(normalize_note_img_hash_candidate)
                    {
                        note_body_referenced_hashes.insert(th);
                    }
                    if let Some(c) = val.get("content").and_then(Value::as_str) {
                        extract_note_image_hashes_from_content(c, &mut note_body_referenced_hashes);
                    }
                }
                "note_file_meta" => {
                    let h = val
                        .get("hash")
                        .and_then(Value::as_str)
                        .unwrap_or(&rec.entity_id)
                        .trim()
                        .to_ascii_lowercase();
                    if !h.is_empty() {
                        cloud_note_file_meta_hashes.insert(h.clone());
                        if !include_zombie_note_images {
                            referenced_hashes.insert(h.clone());
                        }
                        let name = val
                            .get("name")
                            .and_then(Value::as_str)
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .or_else(|| val.get("mime").and_then(Value::as_str))
                            .unwrap_or("笔记图片");
                        note_file_labels.entry(h).or_insert_with(|| name.to_string());
                    }
                }
                "whiteboard_asset_meta" => {
                    let aid = val
                        .get("asset_id")
                        .and_then(Value::as_str)
                        .unwrap_or(&rec.entity_id)
                        .trim()
                        .to_string();
                    let sha = val
                        .get("sha256")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_ascii_lowercase();
                    if !aid.is_empty() && !sha.is_empty() {
                        wb_meta_sha_by_asset_id.insert(aid, sha);
                    }
                }
                "whiteboard" | "whiteboard_snapshot" => {
                    let doc_holder = overflow_plain
                        .as_deref()
                        .and_then(|b| serde_json::from_slice::<Value>(b).ok())
                        .unwrap_or(val);
                    if let Some(doc_json) = doc_holder.get("doc_json").and_then(Value::as_str) {
                        extract_whiteboard_asset_ids_from_doc_json(doc_json, &mut active_wb_asset_ids);
                    }
                }
                _ => {}
            }
        }
        if !body.has_more || body.next_cursor <= cursor {
            break;
        }
        cursor = body.next_cursor;
    }

    // Resolve every active whiteboard asset_id -> SHA-256 hash (via cloud meta or local disk)
    for aid in &active_wb_asset_ids {
        if let Some(sha) = wb_meta_sha_by_asset_id.get(aid) {
            referenced_hashes.insert(sha.clone());
            active_wb_asset_labels.entry(sha.clone()).or_insert_with(|| format!("白板附件：{aid}"));
        } else if let Ok(raw) = whiteboard::read_asset_raw_bytes(aid) {
            if !raw.is_empty() {
                let sha = sha256_hex(&raw);
                referenced_hashes.insert(sha.clone());
                active_wb_asset_labels.entry(sha).or_insert_with(|| format!("白板附件：{aid}"));
            }
        }
    }

    // Always protect every note image actually referenced in ANY local or cloud note (including Trash)
    for h in &note_body_referenced_hashes {
        referenced_hashes.insert(h.clone());
    }

    // 2. List all R2 asset objects via GET /api/assets (paginated)
    let mut all_r2_objects: Vec<CloudR2AssetObject> = Vec::new();
    let mut list_cursor: Option<String> = None;
    loop {
        let mut query_params: Vec<(&str, String)> = vec![("limit", "500".to_string())];
        if let Some(ref c) = list_cursor {
            query_params.push(("cursor", c.clone()));
        }
        let resp = client
            .get(format!("{base}/api/assets"))
            .query(&query_params)
            .bearer_auth(&*auth_proof)
            .send()
            .await
            .map_err(|e| format!("枚举云端 R2 附件失败: {e}"))?;
        let st = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if st == reqwest::StatusCode::NOT_FOUND {
            return Err("云端 Worker 版本较旧，请先一键升级云端服务到 v2.22.0 后再清理 R2 孤儿附件".to_string());
        }
        if !st.is_success() {
            return Err(format!("枚举云端 R2 附件失败（HTTP {}）: {}", st.as_u16(), text.chars().take(160).collect::<String>()));
        }
        let parsed: Value = serde_json::from_str(&text)
            .map_err(|e| format!("解析云端 R2 附件列表失败: {e}"))?;
        if let Some(arr) = parsed.get("objects").and_then(Value::as_array) {
            for item in arr {
                if let Ok(obj) = serde_json::from_value::<CloudR2AssetObject>(item.clone()) {
                    all_r2_objects.push(obj);
                }
            }
        }
        let truncated = parsed.get("truncated").and_then(Value::as_bool).unwrap_or(false);
        let next_cur = parsed.get("cursor").and_then(Value::as_str).map(str::to_string);
        if !truncated || next_cur.is_none() {
            break;
        }
        list_cursor = next_cur;
    }

    let total_r2_objects = all_r2_objects.len();
    let total_r2_bytes: u64 = all_r2_objects.iter().map(|o| o.size).sum();
    let now_ms = create_timestamp() as u64;
    let (orphans, r2_skipped_recent) =
        select_r2_orphan_objects(&all_r2_objects, &referenced_hashes, now_ms, R2_GC_GRACE_MS);
    let orphan_count = orphans.len();
    let orphan_bytes: u64 = orphans.iter().map(|o| o.size).sum();

    // 2b. Read-only storage composition breakdown + Top 12 largest R2 objects + snapshot/index check
    let mut cat_note_ov = (0usize, 0u64);
    let mut cat_other_ov = (0usize, 0u64);
    let mut cat_wb_assets = (0usize, 0u64);
    let mut cat_note_img_active = (0usize, 0u64);
    let mut cat_note_img_zombie = (0usize, 0u64);
    let mut cat_orphan_large = (0usize, 0u64);
    let mut cat_orphan_small = (0usize, 0u64);
    let mut classified_objs: Vec<CloudR2TopObject> = Vec::with_capacity(all_r2_objects.len());

    for obj in &all_r2_objects {
        let h = obj.sha256.trim().to_ascii_lowercase();
        let (cat_label, detail, is_orphan) = if let Some(lbl) = active_note_overflow_labels.get(&h) {
            cat_note_ov.0 += 1;
            cat_note_ov.1 += obj.size;
            ("活跃超长笔记".to_string(), lbl.clone(), false)
        } else if let Some(lbl) = active_other_overflow_labels.get(&h) {
            cat_other_ov.0 += 1;
            cat_other_ov.1 += obj.size;
            ("活跃大白板/快照/布局".to_string(), lbl.clone(), false)
        } else if let Some(lbl) = active_wb_asset_labels.get(&h) {
            cat_wb_assets.0 += 1;
            cat_wb_assets.1 += obj.size;
            ("活跃白板附件".to_string(), lbl.clone(), false)
        } else if let Some(lbl) = note_file_labels.get(&h) {
            if note_body_referenced_hashes.contains(&h) {
                cat_note_img_active.0 += 1;
                cat_note_img_active.1 += obj.size;
                ("活跃笔记图片".to_string(), lbl.clone(), false)
            } else {
                cat_note_img_zombie.0 += 1;
                cat_note_img_zombie.1 += obj.size;
                (
                    "未被引用的笔记图片".to_string(),
                    format!("{lbl}（表内残留，正文未引用）"),
                    include_zombie_note_images,
                )
            }
        } else if obj.size >= 500 * 1024 {
            cat_orphan_large.0 += 1;
            cat_orphan_large.1 += obj.size;
            (
                "孤儿大对象".to_string(),
                "疑似历史编辑产生的过期超长笔记/大白板溢出副本".to_string(),
                true,
            )
        } else {
            cat_orphan_small.0 += 1;
            cat_orphan_small.1 += obj.size;
            ("孤儿小附件".to_string(), "未被任何笔记或白板引用".to_string(), true)
        };
        classified_objs.push(CloudR2TopObject {
            sha256: h,
            size: obj.size,
            uploaded_ms: obj.uploaded_ms,
            category: cat_label,
            detail,
            is_orphan,
        });
    }
    classified_objs.sort_by(|a, b| b.size.cmp(&a.size));
    classified_objs.truncate(12);

    let mut breakdown: Vec<CloudR2CategoryStat> = Vec::new();
    let push_cat = |list: &mut Vec<CloudR2CategoryStat>,
                    key: &str,
                    label: &str,
                    stat: (usize, u64),
                    tone: &str| {
        if stat.0 > 0 {
            list.push(CloudR2CategoryStat {
                key: key.to_string(),
                label: label.to_string(),
                count: stat.0,
                bytes: stat.1,
                tone: tone.to_string(),
            });
        }
    };
    push_cat(&mut breakdown, "orphan_large_overflow", "孤儿大对象（历史过期溢出副本）", cat_orphan_large, "orphan");
    push_cat(&mut breakdown, "orphan_small_assets", "孤儿小附件（已删白板图/语音等）", cat_orphan_small, "orphan");
    push_cat(&mut breakdown, "unreferenced_note_images", "未被正文引用的笔记图片（表内僵尸）", cat_note_img_zombie, "warn");
    push_cat(&mut breakdown, "active_note_overflow", "活跃超长笔记溢出块", cat_note_ov, "active");
    push_cat(&mut breakdown, "active_other_overflow", "活跃大白板 / 快照 / 布局溢出块", cat_other_ov, "active");
    push_cat(&mut breakdown, "active_note_images", "活跃笔记图片（正文实引）", cat_note_img_active, "active");
    push_cat(&mut breakdown, "active_wb_assets", "活跃白板附件（图片/语音）", cat_wb_assets, "active");
    breakdown.sort_by(|a, b| b.bytes.cmp(&a.bytes));

    // Also read cloud _snapshots/ total & D1 sync_assets_index reported bytes (read-only, best-effort)
    let mut snapshots_count = 0usize;
    let mut snapshots_bytes = 0u64;
    if let Ok(sresp) = client
        .get(format!("{base}/api/snapshots"))
        .bearer_auth(&*auth_proof)
        .send()
        .await
    {
        if sresp.status().is_success() {
            if let Ok(sv) = sresp.json::<Value>().await {
                snapshots_count = sv
                    .get("snapshots")
                    .and_then(Value::as_array)
                    .map(|a| a.len())
                    .unwrap_or(0);
                snapshots_bytes = sv
                    .get("total_bytes")
                    .and_then(Value::as_u64)
                    .unwrap_or(0);
            }
        }
    }
    let mut index_r2_bytes = 0u64;
    if let Ok(q) = fetch_quota().await {
        if let Some(m) = q.metrics.iter().find(|m| m.id == "r2_storage_bytes") {
            index_r2_bytes = m.used;
        }
    }

    // 3. Scan local `whiteboard_assets/` directory against the same active_wb_asset_ids & 10-min grace window
    let local_files_meta = whiteboard::list_local_asset_files_with_meta().unwrap_or_default();
    let local_wb_assets_total = local_files_meta.len();
    let local_wb_assets_bytes: u64 = local_files_meta.iter().map(|(_, sz, _)| *sz).sum();
    let (local_orphans, local_skipped_recent) = select_local_wb_orphan_files(
        &local_files_meta,
        &active_wb_asset_ids,
        now_ms,
        R2_GC_GRACE_MS,
    );
    let local_orphan_count = local_orphans.len();
    let local_orphan_bytes: u64 = local_orphans.iter().map(|(_, sz)| *sz).sum();
    let skipped_recent_count = r2_skipped_recent + local_skipped_recent;

    let mut deleted_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut deleted_zombie_hashes: Vec<String> = Vec::new();
    if !dry_run && !orphans.is_empty() {
        for chunk in orphans.chunks(100) {
            let hashes: Vec<String> = chunk.iter().map(|o| o.sha256.clone()).collect();
            let resp = client
                .post(format!("{base}/api/assets/gc"))
                .bearer_auth(&*auth_proof)
                .json(&json!({ "hashes": hashes }))
                .send()
                .await
                .map_err(|e| format!("清理云端 R2 孤儿附件失败: {e}"))?;
            let st = resp.status();
            let text = resp.text().await.unwrap_or_default();
            if !st.is_success() {
                return Err(format!("清理云端 R2 孤儿附件失败（HTTP {}）: {}", st.as_u16(), text.chars().take(160).collect::<String>()));
            }
            let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
            deleted_count += parsed.get("deleted_count").and_then(Value::as_u64).unwrap_or(hashes.len() as u64) as usize;
            freed_bytes += parsed.get("freed_bytes").and_then(Value::as_u64).unwrap_or_else(|| chunk.iter().map(|o| o.size).sum());
            for h in &hashes {
                cfg.uploaded_assets.remove(h);
                if include_zombie_note_images && note_file_labels.contains_key(h) && !note_body_referenced_hashes.contains(h) {
                    deleted_zombie_hashes.push(h.clone());
                }
            }
        }
        // When user explicitly cleaned zombie note images, also tombstone cloud `note_file_meta` & remove local `note_file`
        if !deleted_zombie_hashes.is_empty() {
            let mut meta_tombstones: Vec<Value> = Vec::new();
            for h in &deleted_zombie_hashes {
                if let Some(ids) = local_note_file_ids_by_hash.get(h) {
                    for &fid in ids {
                        let _ = note_store::delete_file(fid, true);
                    }
                }
                let mk = format!("note_file_meta:{h}");
                cfg.sync_fingerprints.remove(&mk);
                if cloud_note_file_meta_hashes.contains(h) {
                    meta_tombstones.push(json!({
                        "entity_type": "note_file_meta",
                        "entity_id": h,
                        "deleted": true,
                        "updated_at": now_unix_ms(),
                        "ciphertext_b64": "",
                        "base_rev": -1,
                        "force": true,
                    }));
                }
            }
            for chunk in meta_tombstones.chunks(50) {
                let _ = client
                    .post(format!("{base}/api/sync/push"))
                    .bearer_auth(&*auth_proof)
                    .json(&json!({ "mutations": chunk }))
                    .send()
                    .await;
            }
        }
        let _ = save_stored_config(&cfg);
    }

    // Best-effort backfill of Worker's zero-knowledge asset_refs table so daily cloud auto-GC activates immediately
    if cfg.asset_refs_backfilled_version < 1 {
        if let Ok(complete) =
            backfill_cloud_asset_refs(&client, &base, &auth_proof, &data_keys, &mut cfg).await
        {
            if complete {
                cfg.asset_refs_backfilled_version = 1;
                let _ = save_stored_config(&cfg);
            }
        }
    }

    let mut local_deleted_count = 0usize;
    let mut local_freed_bytes = 0u64;
    if !dry_run && include_local && !local_orphans.is_empty() {
        for (aid, _) in &local_orphans {
            if let Ok(freed) = whiteboard::delete_local_asset_file(aid) {
                local_deleted_count += 1;
                local_freed_bytes += freed;
            }
        }
    }

    let r2_orphan_mb = orphan_bytes as f64 / (1024.0 * 1024.0);
    let local_orphan_mb = local_orphan_bytes as f64 / (1024.0 * 1024.0);
    let r2_freed_mb = freed_bytes as f64 / (1024.0 * 1024.0);
    let local_freed_mb = local_freed_bytes as f64 / (1024.0 * 1024.0);

    let message = if dry_run {
        if orphan_count == 0 && local_orphan_count == 0 {
            format!(
                "扫描完成：云端共 {total_r2_objects} 个 R2 对象、本地共 {local_wb_assets_total} 个白板图片缓存，均未发现未引用孤儿附件。"
            )
        } else {
            let grace_note = if skipped_recent_count > 0 {
                format!("（已自动保护最近 10 分钟内的 {skipped_recent_count} 个对象）")
            } else {
                String::new()
            };
            format!(
                "扫描完成：云端 R2 发现 {orphan_count} 个孤儿附件（可释放 {r2_orphan_mb:.2} MB），本地白板缓存发现 {local_orphan_count} 个未引用文件（可释放 {local_orphan_mb:.2} MB）{grace_note}。"
            )
        }
    } else if deleted_count == 0 && local_deleted_count == 0 {
        if !include_local && local_orphan_count > 0 {
            format!(
                "云端 R2 无孤儿附件需要清理；本地仍有 {local_orphan_count} 个未引用白板缓存（{local_orphan_mb:.2} MB，已按选项保留）。"
            )
        } else {
            "没有需要清理的云端 R2 或本地白板孤儿附件。".to_string()
        }
    } else {
        let mut parts: Vec<String> = Vec::new();
        if deleted_count > 0 {
            parts.push(format!("云端 R2 {deleted_count} 个（释放 {r2_freed_mb:.2} MB）"));
        }
        if local_deleted_count > 0 {
            parts.push(format!(
                "Mac 本地白板缓存 {local_deleted_count} 个（释放 {local_freed_mb:.2} MB）"
            ));
        }
        let kept_note = if !include_local && local_orphan_count > 0 {
            format!("；本地 {local_orphan_count} 个未引用缓存已按选项保留")
        } else {
            String::new()
        };
        format!("已清理 {}{kept_note}。", parts.join("、"))
    };

    Ok(CloudR2GcReport {
        total_r2_objects,
        total_r2_bytes,
        referenced_count: referenced_hashes.len(),
        orphan_count,
        orphan_bytes,
        deleted_count,
        freed_bytes,
        skipped_recent_count,
        local_wb_assets_total,
        local_wb_assets_bytes,
        local_orphan_count,
        local_orphan_bytes,
        local_deleted_count,
        local_freed_bytes,
        breakdown,
        top_objects: classified_objs,
        snapshots_count,
        snapshots_bytes,
        index_r2_bytes,
        dry_run,
        message,
    })
}

#[cfg(test)]
mod safety_guard_tests {
    use super::*;

    fn default_guard_cfg() -> CloudSyncStoredConfig {
        CloudSyncStoredConfig {
            safety_guard_enabled: true,
            safety_max_delete_count: 10,
            safety_max_delete_pct: 20,
            safety_protect_shrink: true,
            safety_detect_cloud_reset: true,
            last_sync_rev: 120,
            ..Default::default()
        }
    }

    #[test]
    fn pull_guard_blocks_mass_delete_and_allows_small_normal_delete() {
        let cfg = default_guard_cfg();

        // Normal: 3 deleted out of 100 -> allowed
        let small = PullGuardImpact {
            notes_deleted: 2,
            bookmarks_deleted: 1,
            ..Default::default()
        };
        assert!(evaluate_pull_guard(&cfg, &small, 100).is_none());

        // Mass delete: 25 deleted out of 100 (25% >= 20% and >= 10) -> blocked
        let mass = PullGuardImpact {
            notes_deleted: 15,
            bookmarks_deleted: 10,
            ..Default::default()
        };
        let alert = evaluate_pull_guard(&cfg, &mass, 100).expect("must block mass pull delete");
        assert_eq!(alert.kind, "pull_mass_delete");
        assert_eq!(alert.affected_count, 25);

        // Small library wipe: 6 deleted out of 10 (60% >= 50%) -> blocked
        let small_wipe = PullGuardImpact {
            notes_deleted: 6,
            ..Default::default()
        };
        assert!(evaluate_pull_guard(&cfg, &small_wipe, 10).is_some());
    }

    #[test]
    fn pull_guard_blocks_note_content_wipe_and_cloud_reset() {
        let cfg = default_guard_cfg();
        let shrink = PullGuardImpact {
            notes_shrunk: 1,
            severe_empty_wipe: true,
            ..Default::default()
        };
        let alert = evaluate_pull_guard(&cfg, &shrink, 50).expect("must block severe empty wipe");
        assert_eq!(alert.kind, "pull_mass_shrink");

        let reset = evaluate_cloud_reset_guard(&cfg, 12, 80).expect("must detect cloud rollback");
        assert_eq!(reset.kind, "cloud_reset");
        assert!(evaluate_cloud_reset_guard(&cfg, 120, 80).is_none());
    }

    #[test]
    fn push_guard_blocks_accidental_mass_tombstone_push() {
        let cfg = default_guard_cfg();
        let alert = evaluate_push_guard(&cfg, 30, 5, 0, 0, 100, vec![])
            .expect("must block accidental mass push delete");
        assert_eq!(alert.kind, "push_mass_delete");
        assert_eq!(alert.affected_count, 35);
    }

    #[test]
    fn cloud_recovery_restores_mutated_hashes_preserves_edits_and_dedups_orphans() {
        let dir = std::env::temp_dir().join(format!(
            "racoon-cloud-recovery-{}",
            uuid::Uuid::new_v4()
        ));
        let _ = std::fs::create_dir_all(&dir);
        let db = dir.join("app.db");

        // 1. Identical active note whose hash was mutated locally
        let n1 = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("正常笔记".into()),
                content: "正文 1".into(),
                hash: Some("mutated-1".into()),
                is_delete: Some(false),
                create_date: Some(1_700_000_001_000),
                update_date: Some(1_700_000_001_500),
                ..Default::default()
            },
        )
        .unwrap();

        // 2. Trash note whose hash was mutated locally
        let n2 = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("回收站笔记".into()),
                content: "回收站内容".into(),
                hash: Some("mutated-2".into()),
                is_delete: Some(true),
                create_date: Some(1_700_000_002_000),
                update_date: Some(1_700_000_002_500),
                ..Default::default()
            },
        )
        .unwrap();

        // 3. Note whose hash was mutated AND whose content + title were edited locally AFTER last sync
        let n3 = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("改名后的笔记".into()),
                content: "10:30 之后用户新写的最新内容".into(),
                hash: Some("mutated-3".into()),
                is_delete: Some(false),
                create_date: Some(1_700_000_003_000),
                update_date: Some(1_700_000_999_000),
                ..Default::default()
            },
        )
        .unwrap();

        // 4. Duplicate pair left over from an earlier note:_index bounce (canonical H_old + mutated H_new)
        let n4_canon = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("已重复笔记".into()),
                content: "重复正文".into(),
                hash: Some("cloud-uuid-4".into()),
                is_delete: Some(false),
                create_date: Some(1_700_000_004_000),
                update_date: Some(1_700_000_004_500),
                ..Default::default()
            },
        )
        .unwrap();
        let _n4_dup = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("已重复笔记".into()),
                content: "重复正文".into(),
                hash: Some("mutated-4-dup".into()),
                is_delete: Some(false),
                create_date: Some(1_700_000_004_000),
                update_date: Some(1_700_000_004_500),
                ..Default::default()
            },
        )
        .unwrap();

        // 5. Genuinely brand-new local note created AFTER last sync (must stay untouched!)
        let n5_brand_new = note_store::add_note_at(
            &db,
            NoteDto {
                title: Some("全新新建笔记".into()),
                content: "刚写的新笔记".into(),
                hash: Some("brand-new-local-5".into()),
                is_delete: Some(false),
                create_date: Some(1_700_000_888_000),
                update_date: Some(1_700_000_888_000),
                ..Default::default()
            },
        )
        .unwrap();

        let mk_cloud = |hash: &str, title: &str, content: &str, is_delete: bool, cd: i64, ud: i64| {
            SyncedNotePayload {
                hash: hash.into(),
                title: title.into(),
                content: content.into(),
                desc: String::new(),
                thumb_url: None,
                thumb_hash: None,
                unread: 0,
                is_delete,
                create_date: cd,
                update_date: ud,
                last_visit_date: 0,
                yjs_state_b64: None,
            }
        };

        let mut cloud_live = HashMap::new();
        cloud_live.insert(
            "cloud-uuid-1".into(),
            mk_cloud("cloud-uuid-1", "正常笔记", "正文 1", false, 1_700_000_001_000, 1_700_000_001_500),
        );
        cloud_live.insert(
            "cloud-uuid-2".into(),
            mk_cloud("cloud-uuid-2", "回收站笔记", "回收站内容", true, 1_700_000_002_000, 1_700_000_002_500),
        );
        cloud_live.insert(
            "cloud-uuid-3".into(),
            mk_cloud("cloud-uuid-3", "旧标题", "旧正文", false, 1_700_000_003_000, 1_700_000_003_500),
        );
        cloud_live.insert(
            "cloud-uuid-4".into(),
            mk_cloud("cloud-uuid-4", "已重复笔记", "重复正文", false, 1_700_000_004_000, 1_700_000_004_500),
        );

        let all_before = note_store::get_all_notes_at(&db).unwrap();
        let mut local_by_hash: HashMap<String, NoteDto> = all_before
            .into_iter()
            .filter_map(|n| n.hash.clone().map(|h| (h, n)))
            .collect();

        // Pass A: restore mutated hashes in-place
        let restored = restore_mutated_note_hashes_for_cloud_recovery_at(
            &db,
            &cloud_live,
            &mut local_by_hash,
        );
        assert_eq!(restored, 3, "must restore n1, n2, n3 in-place");
        assert_eq!(local_by_hash.get("cloud-uuid-1").and_then(|n| n.id), n1.id);
        assert_eq!(local_by_hash.get("cloud-uuid-2").and_then(|n| n.id), n2.id);
        assert_eq!(local_by_hash.get("cloud-uuid-3").and_then(|n| n.id), n3.id);
        assert_eq!(
            local_by_hash.get("cloud-uuid-3").map(|n| n.content.as_str()),
            Some("10:30 之后用户新写的最新内容"),
            "newer post-incident edit must be preserved on restored row"
        );
        assert_eq!(
            local_by_hash.get("brand-new-local-5").and_then(|n| n.id),
            n5_brand_new.id,
            "brand-new local note must stay untouched"
        );

        // Pass B: remove exact byte-for-byte duplicate orphan (mutated-4-dup) while preserving canonical n4_canon
        let deduped = dedup_exact_orphan_notes_after_cloud_recovery_at(&db, &cloud_live);
        assert_eq!(deduped, 1, "must remove exact duplicate mutated-4-dup");

        let all_after = note_store::get_all_notes_at(&db).unwrap();
        assert_eq!(all_after.len(), 5, "should have 4 cloud notes + 1 brand-new note, ZERO duplicates");
        let hashes_after: HashSet<String> = all_after
            .iter()
            .filter_map(|n| n.hash.clone())
            .collect();
        assert!(hashes_after.contains("cloud-uuid-1"));
        assert!(hashes_after.contains("cloud-uuid-2"));
        assert!(hashes_after.contains("cloud-uuid-3"));
        assert!(hashes_after.contains("cloud-uuid-4"));
        assert!(hashes_after.contains("brand-new-local-5"));
        assert!(!hashes_after.contains("mutated-4-dup"));
        assert_eq!(
            all_after
                .iter()
                .find(|n| n.hash.as_deref() == Some("cloud-uuid-4"))
                .and_then(|n| n.id),
            n4_canon.id
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn r2_orphan_gc_filters_referenced_and_recent_objects() {
        let mut referenced = HashSet::new();
        referenced.insert("aaaa111122223333".to_string());
        let now_ms = 2_000_000_000_000u64;
        let objects = vec![
            CloudR2AssetObject {
                sha256: "AAAA111122223333".to_string(),
                size: 1024,
                uploaded_ms: now_ms - 86_400_000,
            },
            CloudR2AssetObject {
                sha256: "bbbb111122223333".to_string(),
                size: 2048,
                uploaded_ms: now_ms - 120_000, // 2 min ago -> protected by 10-min grace window
            },
            CloudR2AssetObject {
                sha256: "cccc111122223333".to_string(),
                size: 4096,
                uploaded_ms: now_ms - 3_600_000, // 1 hr ago -> true orphan
            },
        ];
        let (orphans, skipped_recent) =
            select_r2_orphan_objects(&objects, &referenced, now_ms, R2_GC_GRACE_MS);
        assert_eq!(skipped_recent, 1);
        assert_eq!(orphans.len(), 1);
        assert_eq!(orphans[0].sha256, "cccc111122223333");
        assert_eq!(orphans[0].size, 4096);

        let mut asset_ids = HashSet::new();
        extract_whiteboard_asset_ids_from_doc_json(
            r#"{"nodes":[{"type":"image","assetId":"img-1.png"},{"type":"sticky","images":[{"assetId":"sticky-2.webp"}],"data":{"assetId":"desktop-3.png","attachments":[{"assetId":"att-4.jpg"}],"voiceClips":[{"assetId":"voice-5.m4a"}]}}]}"#,
            &mut asset_ids,
        );
        assert!(asset_ids.contains("img-1.png"));
        assert!(asset_ids.contains("sticky-2.webp"));
        assert!(asset_ids.contains("desktop-3.png"));
        assert!(asset_ids.contains("att-4.jpg"));
        assert!(asset_ids.contains("voice-5.m4a"));
    }

    #[test]
    fn local_wb_orphan_selection_respects_active_refs_and_grace_window() {
        let mut active_wb_asset_ids = HashSet::new();
        // Reference from a board doc + reference from a snapshot doc
        extract_whiteboard_asset_ids_from_doc_json(
            r#"{"nodes":[{"type":"image","data":{"assetId":"board-active.png"}}]}"#,
            &mut active_wb_asset_ids,
        );
        extract_whiteboard_asset_ids_from_doc_json(
            r#"{"nodes":[{"type":"image","assetId":"snap-protected.webp"}]}"#,
            &mut active_wb_asset_ids,
        );

        let now_ms = 2_000_000_000_000u64;
        let files = vec![
            ("board-active.png".to_string(), 1000, now_ms - 86_400_000),
            ("snap-protected.webp".to_string(), 2000, now_ms - 86_400_000),
            // Recently modified (3 min ago) -> protected by 10-min grace window
            ("recent-unreferenced.png".to_string(), 3000, now_ms - 180_000),
            // Older than 10 min and unreferenced -> true local orphan
            ("stale-orphan.png".to_string(), 5500, now_ms - 3_600_000),
        ];

        let (orphans, skipped_recent) = select_local_wb_orphan_files(
            &files,
            &active_wb_asset_ids,
            now_ms,
            R2_GC_GRACE_MS,
        );
        assert_eq!(skipped_recent, 1);
        assert_eq!(orphans.len(), 1);
        assert_eq!(orphans[0].0, "stale-orphan.png");
        assert_eq!(orphans[0].1, 5500);
    }

    #[test]
    fn note_tags_fingerprint_is_deterministic_across_order_and_whitespace() {
        let fp1 = canonical_note_tags_fingerprint(
            "note-1",
            &["rust".into(), "sync".into(), "cloud".into()],
        );
        let fp2 = canonical_note_tags_fingerprint(
            " note-1 ",
            &[" cloud ".into(), "rust".into(), "sync".into(), "rust".into(), "".into()],
        );
        let fp3 = canonical_note_tags_fingerprint(
            "note-1",
            &["cloud".into(), "rust".into()],
        );
        assert_eq!(fp1, fp2);
        assert_ne!(fp1, fp3);
    }

    #[test]
    fn vault_layout_fingerprint_is_deterministic_across_order_and_zero_sign() {
        let a = vec![
            LayoutEntry {
                id: "item-b".into(),
                col: 1,
                row: 2,
                position: None,
            },
            LayoutEntry {
                id: "item-a".into(),
                col: 99,
                row: 99,
                position: Some(CanvasPosition {
                    x: -0.0,
                    y: 42.5,
                    z: 3,
                }),
            },
        ];
        let b = vec![
            LayoutEntry {
                id: "item-a".into(),
                col: 0,
                row: 0,
                position: Some(CanvasPosition {
                    x: 0.0,
                    y: 42.5,
                    z: 3,
                }),
            },
            LayoutEntry {
                id: "item-b".into(),
                col: 1,
                row: 2,
                position: None,
            },
        ];
        assert_eq!(
            canonical_vault_layout_fingerprint(&a),
            canonical_vault_layout_fingerprint(&b)
        );
    }

    #[test]
    fn vault_layout_reconcile_replaces_when_unmodified_and_merges_when_concurrent() {
        let e_a0 = LayoutEntry {
            id: "a".into(),
            col: 0,
            row: 0,
            position: None,
        };
        let e_b0 = LayoutEntry {
            id: "b".into(),
            col: 1,
            row: 0,
            position: None,
        };
        let e_a1 = LayoutEntry {
            id: "a".into(),
            col: 2,
            row: 1,
            position: None,
        };
        let e_c0 = LayoutEntry {
            id: "c".into(),
            col: 0,
            row: 1,
            position: None,
        };

        // 1. Fresh device (base_fp = None, local empty) -> clean replace with remote
        let fresh = reconcile_vault_layout(&[], &[e_b0.clone(), e_a0.clone()], None);
        assert!(fresh.changed);
        assert!(!fresh.needs_repush);
        assert!(fresh.removed_ids.is_empty());
        assert_eq!(fresh.upsert_entries, vec![e_a0.clone(), e_b0.clone()]);

        // 2. Identical local & remote -> no-op
        let base_fp = canonical_vault_layout_fingerprint(&[e_a0.clone(), e_b0.clone()]);
        let same = reconcile_vault_layout(
            &[e_b0.clone(), e_a0.clone()],
            &[e_a0.clone(), e_b0.clone()],
            Some(&base_fp),
        );
        assert!(!same.changed);
        assert!(!same.needs_repush);
        assert_eq!(same.resulting_fp, base_fp);

        // 3. Unmodified local since base_fp -> clean replace including removals
        let replaced = reconcile_vault_layout(
            &[e_a0.clone(), e_b0.clone()],
            &[e_a1.clone()],
            Some(&base_fp),
        );
        assert!(replaced.changed);
        assert!(!replaced.needs_repush);
        assert_eq!(replaced.removed_ids, vec!["b".to_string()]);
        assert_eq!(replaced.upsert_entries, vec![e_a1.clone()]);
        assert_eq!(
            replaced.resulting_fp,
            canonical_vault_layout_fingerprint(&[e_a1.clone()])
        );

        // 4. Both Macs edited offline -> keep local entries & add missing remote entries without wiping
        let merged = reconcile_vault_layout(
            &[e_a1.clone(), e_c0.clone()],
            &[e_a0.clone(), e_b0.clone()],
            Some(&base_fp),
        );
        assert!(merged.changed);
        assert!(merged.needs_repush);
        assert!(merged.removed_ids.is_empty());
        assert_eq!(merged.upsert_entries, vec![e_b0.clone()]);
        assert_eq!(
            merged.resulting_fp,
            canonical_vault_layout_fingerprint(&[e_a1.clone(), e_b0.clone(), e_c0.clone()])
        );
    }

    #[test]
    fn canonical_note_fingerprint_eliminates_false_conflicts_when_desktop_untouched() {
        // 1. PWA raw JSON vs Rust NoteDto with different unread / last_visit_date / desc / update_date / thumb_url
        let pwa_payload = SyncedNotePayload {
            hash: "note-abc".into(),
            title: "无标题笔记".into(),
            content: "第一行\r\n第二行".into(),
            desc: "第一行 第二行".into(),
            thumb_url: None,
            thumb_hash: None,
            unread: 0,
            is_delete: false,
            create_date: 1000,
            update_date: 2000,
            last_visit_date: 2000,
            yjs_state_b64: None,
        };
        let remote_fp = canonical_note_fingerprint(
            &pwa_payload.hash,
            &pwa_payload.title,
            &pwa_payload.content,
            pwa_payload.is_delete,
        );

        let desktop_dto = NoteDto {
            id: Some(42),
            hash: Some("note-abc".into()),
            title: Some("无标题笔记".into()),
            content: "第一行\n第二行".into(),
            desc: Some("本地不同摘要".into()),
            thumb_url: Some("".into()),
            thumb_hash: Some("".into()),
            unread: Some(1),
            is_delete: Some(false),
            create_date: Some(1000),
            update_date: Some(9999),
            last_visit_date: Some(8888),
            yjs_state_b64: Some("AQID".into()),
            ..Default::default()
        };
        let local_fp = note_local_fingerprint(&desktop_dto).unwrap();

        // Reading or metadata drift on Desktop MUST NOT mark note as locally modified!
        assert_eq!(remote_fp, local_fp);
        assert!(!is_note_locally_modified(
            Some(&remote_fp),
            Some(&local_fp),
            "无标题笔记",
            Some("无标题笔记"),
        ));

        // 2. WebSocket `note:_index` delivered remote rename 100ms BEFORE D1 pull -> NOT a local conflict!
        let after_ws_rename = NoteDto {
            title: Some("新标题".into()),
            ..desktop_dto.clone()
        };
        let ws_local_fp = note_local_fingerprint(&after_ws_rename).unwrap();
        assert!(!is_note_locally_modified(
            Some(&remote_fp),
            Some(&ws_local_fp),
            "新标题",
            Some("新标题"),
        ));

        // 3. Legacy pre-v2 raw-JSON fingerprint upgrades seamlessly without false conflict
        assert!(!is_note_locally_modified(
            Some("legacy-raw-sha256-hex"),
            Some(&local_fp),
            "无标题笔记",
            Some("远程修改标题"),
        ));

        // 4. Genuine local body edit on Desktop MUST STILL be detected!
        let edited_body = NoteDto {
            content: "桌面端真实修改了正文".into(),
            ..desktop_dto.clone()
        };
        let edited_body_fp = note_local_fingerprint(&edited_body).unwrap();
        assert!(is_note_locally_modified(
            Some(&remote_fp),
            Some(&edited_body_fp),
            "无标题笔记",
            Some("无标题笔记"),
        ));

        // 5. Genuine local rename to a DIFFERENT title than remote MUST STILL be detected!
        let edited_title = NoteDto {
            title: Some("桌面端单独改名".into()),
            ..desktop_dto
        };
        let edited_title_fp = note_local_fingerprint(&edited_title).unwrap();
        assert!(is_note_locally_modified(
            Some(&remote_fp),
            Some(&edited_title_fp),
            "桌面端单独改名",
            Some("手机端改的名字"),
        ));
    }

    /// Real full-stack integration test: executes REAL `engine.rs` (`setup_or_unlock_sync`,
    /// `sync_now_with_options`, `gc_orphan_r2_assets`, `fetch_quota`) + REAL SQLite `note_store`
    /// against the REAL `cloud/worker.mjs` HTTP server (`tests/e2e/worker-real-server.mjs`),
    /// using an isolated temp `RACOON_DATA_DIR`. Never touches real user data.
    #[tokio::test]
    #[ignore]
    async fn real_e2e_r2_auto_gc_with_worker() {
        let base = std::env::var("RACOON_E2E_WORKER_URL")
            .expect("Set RACOON_E2E_WORKER_URL=http://127.0.0.1:47989");
        let bootstrap_token = std::env::var("BOOTSTRAP_TOKEN")
            .unwrap_or_else(|_| "e2e-bootstrap-token-2026".to_string());
        let pass = std::env::var("RACOON_E2E_PASS")
            .unwrap_or_else(|_| "real-e2e-pass-2026".to_string());
        let _data_dir = std::env::var("RACOON_DATA_DIR")
            .expect("Must set isolated temp RACOON_DATA_DIR!");

        let app = tauri::test::mock_app();
        global_variable::init(app.config());
        crate::services::app_db::install_master_key(&[0x42u8; 32]);
        crate::model::config::create_table("config");
        let vault_state = VaultState::default();
        let http = Client::builder().no_proxy().build().unwrap();

        // 1. Configure & bootstrap sync through REAL `setup_or_unlock_sync`
        let mut cfg = CloudSyncStoredConfig::default();
        cfg.enabled = true;
        cfg.endpoint_url = base.clone();
        cfg.r2_enabled = true;
        cfg.bootstrap_token = bootstrap_token;
        save_stored_config(&cfg).expect("save initial cfg");

        setup_or_unlock_sync(&pass)
            .await
            .expect("setup_or_unlock_sync failed");

        let inspect = || async {
            http.get(format!("{base}/__test/inspect"))
                .send()
                .await
                .unwrap()
                .json::<Value>()
                .await
                .unwrap()
        };
        let backdate = |delta_ms: u64| {
            let hc = http.clone();
            let url = format!("{base}/__test/backdate");
            async move {
                let r = hc
                    .post(url)
                    .json(&json!({ "delta_ms": delta_ms }))
                    .send()
                    .await
                    .unwrap();
                assert!(r.status().is_success());
            }
        };
        let run_cron = || async {
            let r = http
                .post(format!("{base}/__test/cron"))
                .send()
                .await
                .unwrap();
            assert!(r.status().is_success());
        };

        // 2. Test A: Create a 1 MiB overflow note (>800KB D1 limit) and edit+sync it 5 consecutive times!
        let big_chunk = "Racoon 1MiB overflow stress line 0123456789 abcdefghij.\n";
        let base_big = big_chunk.repeat(18_000); // ~1.0 MiB
        let big_note = note_store::add_note(NoteDto {
            id: None,
            title: Some("stress-1mib-real".into()),
            content: format!("{base_big}\nedit=0"),
            content_length: None,
            content_hash: None,
            desc: None,
            hash: Some("note-real-overflow-1".into()),
            thumb_url: None,
            thumb_hash: None,
            unread: Some(0),
            is_delete: Some(false),
            create_date: Some(now_unix_ms()),
            update_date: Some(now_unix_ms()),
            last_visit_date: Some(now_unix_ms()),
            yjs_state_b64: None,
        })
        .expect("add 1MiB note");
        let big_id = big_note.id.unwrap();

        let rep0 = sync_now_with_options(&app.handle(), &vault_state, SyncOptions::default())
            .await
            .expect("sync #0");
        assert!(rep0.ok, "sync #0 failed: {}", rep0.message);
        let ins0 = inspect().await;
        assert_eq!(ins0["r2_assets"].as_array().unwrap().len(), 1, "Initial sync should have 1 overflow blob");
        let initial_bytes = ins0["r2_assets_bytes"].as_u64().unwrap();
        assert!(initial_bytes > 900_000, "Overflow blob should be ~1MB, got {initial_bytes}");

        for i in 1..=4 {
            // Simulate realistic >60s gap between edits so immediate replaced-overflow reclaim triggers!
            backdate(90_000).await;
            note_store::update_note(
                big_id,
                NotePatchDto {
                    content: Some(format!("{base_big}\nedit={i}")),
                    update_date: Some(now_unix_ms() + i * 1000),
                    ..Default::default()
                },
            )
            .expect("update 1MiB note");
            let rep = sync_now_with_options(&app.handle(), &vault_state, SyncOptions::default())
                .await
                .expect("sync edit");
            assert!(rep.ok, "sync #{i} failed: {}", rep.message);
        }

        let ins_after_5 = inspect().await;
        let assets_after_5 = ins_after_5["r2_assets"].as_array().unwrap();
        let bytes_after_5 = ins_after_5["r2_assets_bytes"].as_u64().unwrap();
        println!(
            "[RUST-E2E-A] After 5 consecutive 1MiB edits: R2 objects={}, total_bytes={} (would have been ~{} without auto-reclaim!)",
            assets_after_5.len(),
            bytes_after_5,
            initial_bytes * 5
        );
        assert_eq!(
            assets_after_5.len(),
            1,
            "After 5 edits of a 1MiB overflow note, R2 must still hold ONLY 1 object! Got: {:?}",
            assets_after_5
        );
        assert_eq!(
            ins_after_5["index_rows"].as_array().unwrap().len(),
            1,
            "sync_assets_index must also hold ONLY 1 row!"
        );

        // 3. Test B: Active note image, Trash note image, and Local Zombie note_file
        let make_png_b64 = |seed: u8| -> (String, String) {
            let mut raw = vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
            raw.extend(vec![seed; 4096]);
            let h = sha256_hex(&raw);
            let data_url = format!("data:image/png;base64,{}", BASE64.encode(&raw));
            (h, data_url)
        };
        let (h_active_img, b64_active) = make_png_b64(0x11);
        let (h_trash_img, b64_trash) = make_png_b64(0x22);
        let (h_zombie_img, b64_zombie) = make_png_b64(0x33);

        for (name, h, b64) in [
            ("active.png", &h_active_img, &b64_active),
            ("trash.png", &h_trash_img, &b64_trash),
            ("zombie.png", &h_zombie_img, &b64_zombie),
        ] {
            note_store::add_file(NoteFileDto {
                id: None,
                name: name.into(),
                mime: "image/png".into(),
                size: 4104,
                last_modified: now_unix_ms(),
                hash: h.clone(),
                url: None,
                base64: Some(b64.clone()),
                is_temp: Some(false),
                is_delete: Some(false),
                create_date: now_unix_ms(),
                update_date: now_unix_ms(),
            })
            .expect("add_file");
        }

        let active_note = note_store::add_note(NoteDto {
            id: None,
            title: Some("note-with-active-img".into()),
            content: format!("Hello\n\n![active]({h_active_img})\n"),
            content_length: None,
            content_hash: None,
            desc: None,
            hash: Some("note-active-img-1".into()),
            thumb_url: None,
            thumb_hash: Some(h_active_img.clone()),
            unread: Some(0),
            is_delete: Some(false),
            create_date: Some(now_unix_ms()),
            update_date: Some(now_unix_ms()),
            last_visit_date: Some(now_unix_ms()),
            yjs_state_b64: None,
        })
        .expect("add active note");
        let active_note_id = active_note.id.unwrap();

        note_store::add_note(NoteDto {
            id: None,
            title: Some("note-in-trash".into()),
            content: format!("Trashed\n\n![trash]({h_trash_img})\n"),
            content_length: None,
            content_hash: None,
            desc: None,
            hash: Some("note-trash-img-1".into()),
            thumb_url: None,
            thumb_hash: Some(h_trash_img.clone()),
            unread: Some(0),
            is_delete: Some(true),
            create_date: Some(now_unix_ms()),
            update_date: Some(now_unix_ms()),
            last_visit_date: Some(now_unix_ms()),
            yjs_state_b64: None,
        })
        .expect("add trash note");

        let rep_img = sync_now_with_options(&app.handle(), &vault_state, SyncOptions::default())
            .await
            .expect("sync images");
        assert!(rep_img.ok, "sync images failed: {}", rep_img.message);

        let ins_img = inspect().await;
        let r2_hashes: HashSet<String> = ins_img["r2_assets"]
            .as_array()
            .unwrap()
            .iter()
            .map(|o| o["hash"].as_str().unwrap().to_string())
            .collect();
        assert!(r2_hashes.contains(&h_active_img), "Active image must be uploaded");
        assert!(r2_hashes.contains(&h_trash_img), "Trash note image must be uploaded & protected");
        assert!(
            !r2_hashes.contains(&h_zombie_img),
            "Unreferenced local zombie note_file must NEVER be uploaded to R2!"
        );
        let q_after = fetch_quota().await.expect("fetch_quota");
        assert!(
            q_after.r2_auto_gc.as_ref().is_some_and(|g| g.coverage_complete),
            "r2_auto_gc coverage_complete must be true! Got: {:?}",
            q_after.r2_auto_gc
        );
        println!(
            "[RUST-E2E-B] Active+Trash images uploaded, local zombie skipped, coverage_complete=true (refs={})",
            q_after.r2_auto_gc.as_ref().unwrap().total_refs
        );

        // 4. Test C+D: Remove active image from note -> sync -> Cron deletes from R2 & tombstones note_file_meta -> Desktop re-syncs with ZERO ping-pong re-upload!
        note_store::update_note(
            active_note_id,
            NotePatchDto {
                content: Some("Image removed now!".into()),
                thumb_hash: Some(String::new()),
                update_date: Some(now_unix_ms() + 50_000),
                ..Default::default()
            },
        )
        .expect("remove image from note");

        let rep_rm = sync_now_with_options(&app.handle(), &vault_state, SyncOptions::default())
            .await
            .expect("sync after image removal");
        assert!(rep_rm.ok);

        // Backdate 20 min past grace window and fire REAL Cloudflare Worker Daily Cron `scheduled()`!
        backdate(20 * 60 * 1000).await;
        run_cron().await;

        let ins_cron = inspect().await;
        let hashes_after_cron: HashSet<String> = ins_cron["r2_assets"]
            .as_array()
            .unwrap()
            .iter()
            .map(|o| o["hash"].as_str().unwrap().to_string())
            .collect();
        assert!(
            !hashes_after_cron.contains(&h_active_img),
            "Removed image MUST be deleted from R2 by real Worker Cron!"
        );
        assert!(
            hashes_after_cron.contains(&h_trash_img),
            "Trash note image MUST survive Worker Cron!"
        );
        assert_eq!(
            hashes_after_cron.len(),
            2,
            "Only 1MiB overflow + Trash image should remain in R2! Got: {:?}",
            hashes_after_cron
        );
        assert!(
            ins_cron["r2_snapshots"].as_array().unwrap().len() >= 1,
            "Worker Cron should also have created daily snapshot"
        );

        // Now Desktop syncs AGAIN -> MUST NOT ping-pong re-upload the deleted image!
        let rep_no_pingpong =
            sync_now_with_options(&app.handle(), &vault_state, SyncOptions::default())
                .await
                .expect("re-sync after Cron");
        assert!(rep_no_pingpong.ok);
        assert_eq!(
            rep_no_pingpong.assets_uploaded, 0,
            "Desktop must NOT ping-pong re-upload Cron-deleted image!"
        );
        let ins_final = inspect().await;
        assert_eq!(
            ins_final["r2_assets"].as_array().unwrap().len(),
            2,
            "R2 object count must remain 2 after Desktop re-sync!"
        );

        // Verify Desktop manual scan breakdown matches real R2 bucket 100%
        let gc_rep = gc_orphan_r2_assets(true, false, false)
            .await
            .expect("gc_orphan_r2_assets dry_run");
        assert_eq!(gc_rep.total_r2_objects, 2);
        assert_eq!(gc_rep.orphan_count, 0);
        assert!(gc_rep.snapshots_count >= 1);
        println!(
            "[RUST-E2E-C+D] Real Worker Cron deleted removed image, preserved Trash+1MiB overflow, Desktop re-sync uploaded 0 (NO ping-pong!), dry_run breakdown={:?}",
            gc_rep.breakdown
        );
    }
}
