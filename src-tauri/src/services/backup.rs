//! Full-Scope Encrypted Backup & Disaster Recovery Service for Racoon v3.
//!
//! Captures 100% of user data without exposing plaintext on disk:
//! - Notes (`database.sqlite3` + `note_assets/` encrypted images/attachments)
//! - Whiteboards (`database.sqlite3` + `whiteboard_assets/` encrypted images/attachments)
//! - Bookmarks (`database.sqlite3`: spaces, categories, items, favicon cache)
//! - Password Vault (`vault.sqlite3` via hot `VACUUM INTO`, preserving Argon2id + XChaCha20-Poly1305)
//! - App configuration (`config` table + `quick_sticky_shortcut.json` + `vault_quick_fill.json`)
//!
//! Storage design:
//! - `<backup_dir>/blobs/<sha256>` stores content-addressed encrypted attachments once across
//!   all snapshots (70%+ disk savings & sub-second incremental snapshots).
//! - `<backup_dir>/snapshots/<id>/` stores `manifest.json`, `database.sqlite3`, `vault.sqlite3`,
//!   and `extras/`.
//! - Portable single-file `.racoonbak` bundles (`RCNB` v1 streaming binary archive with per-file
//!   and trailing SHA-256 verification) for USB / iCloud / NAS / Mac-to-Mac transfer.
//! - GFS multi-generation retention (`keep_daily` + `keep_weekly` + `keep_monthly`) for automatic
//!   snapshots; manual & imported snapshots are never auto-deleted.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use chrono::{Datelike, Local, TimeZone};
use lazy_static::lazy_static;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::config::global_variable;
use crate::model::{config as config_model, note_store};
use crate::services::app_db;
use crate::services::cloud_sync::BUNDLED_CLOUD_VERSION;

pub const CONFIG_KEY_BACKUP: &str = "FULL_BACKUP_CONFIG";
pub const EVENT_BACKUP_UPDATED: &str = "FULL_BACKUP_UPDATED";
const SETTINGS_MIRROR_FILE: &str = "backup_settings.json";
const EXTRA_FILES: [&str; 2] = ["quick_sticky_shortcut.json", "vault_quick_fill.json"];
const BUNDLE_MAGIC: &[u8; 4] = b"RCNB";
const BUNDLE_VERSION: u16 = 1;
const MAX_PRE_SAFETY_KEEP: usize = 6;
const IO_BUF_SIZE: usize = 64 * 1024;
const AUTO_BACKUP_MIN_COOLDOWN_MS: u64 = 30 * 60 * 1000; // 30 minutes between routine auto snapshots
const MIN_RECENT_AUTO_KEEP: usize = 10;

lazy_static! {
    static ref BACKUP_OP_LOCK: Mutex<()> = Mutex::new(());
    static ref LAST_LOCAL_MUTATION: Mutex<Option<Instant>> = Mutex::new(None);
}

/// Called by local write paths (notes, whiteboards, bookmarks, vault, sync pulls) regardless of
/// whether cloud sync is enabled, so stability-based auto-backup works seamlessly in local-only
/// AND cloud-connected modes.
pub fn mark_local_data_mutated() {
    let mut g = LAST_LOCAL_MUTATION.lock().unwrap_or_else(|p| p.into_inner());
    *g = Some(Instant::now());
}

pub fn local_quiet_elapsed() -> Option<Duration> {
    let g = LAST_LOCAL_MUTATION.lock().unwrap_or_else(|p| p.into_inner());
    g.map(|t| t.elapsed())
}

fn default_true() -> bool {
    true
}
fn default_keep_daily() -> usize {
    7
}
fn default_keep_weekly() -> usize {
    4
}
fn default_keep_monthly() -> usize {
    3
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct BackupConfig {
    #[serde(default = "default_true")]
    pub auto_enabled: bool,
    pub custom_dir: Option<String>,
    #[serde(default = "default_keep_daily")]
    pub keep_daily: usize,
    #[serde(default = "default_keep_weekly")]
    pub keep_weekly: usize,
    #[serde(default = "default_keep_monthly")]
    pub keep_monthly: usize,
    pub last_auto_backup_at: Option<u64>,
}

impl Default for BackupConfig {
    fn default() -> Self {
        Self {
            auto_enabled: true,
            custom_dir: None,
            keep_daily: default_keep_daily(),
            keep_weekly: default_keep_weekly(),
            keep_monthly: default_keep_monthly(),
            last_auto_backup_at: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct BackupStats {
    pub note_count: usize,
    pub note_asset_count: usize,
    pub note_asset_bytes: u64,
    pub whiteboard_count: usize,
    pub whiteboard_asset_count: usize,
    pub whiteboard_asset_bytes: u64,
    pub bookmark_count: usize,
    pub bookmark_space_count: usize,
    pub vault_item_count: usize,
    pub db_bytes: u64,
    pub vault_bytes: u64,
    pub total_logical_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestFileEntry {
    pub rel_path: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestAssetRef {
    pub name: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct BackupManifest {
    pub format_version: u32,
    pub id: String,
    pub created_at: u64,
    /// "manual" | "auto_stable" | "auto_daily" | "pre_restore" | "pre_sync" | "imported"
    pub kind: String,
    pub note: String,
    pub app_version: String,
    pub encrypted: bool,
    pub state_digest: String,
    pub stats: BackupStats,
    pub db_file: Option<ManifestFileEntry>,
    pub vault_file: Option<ManifestFileEntry>,
    pub extra_files: Vec<ManifestFileEntry>,
    pub note_assets: Vec<ManifestAssetRef>,
    pub whiteboard_assets: Vec<ManifestAssetRef>,
}

impl Default for BackupManifest {
    fn default() -> Self {
        Self {
            format_version: 1,
            id: String::new(),
            created_at: 0,
            kind: "manual".to_string(),
            note: String::new(),
            app_version: BUNDLED_CLOUD_VERSION.to_string(),
            encrypted: true,
            state_digest: String::new(),
            stats: BackupStats::default(),
            db_file: None,
            vault_file: None,
            extra_files: Vec::new(),
            note_assets: Vec::new(),
            whiteboard_assets: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupSnapshotSummary {
    pub id: String,
    pub created_at: u64,
    pub kind: String,
    pub note: String,
    pub app_version: String,
    pub encrypted: bool,
    pub stats: BackupStats,
    pub logical_bytes: u64,
    pub own_disk_bytes: u64,
    pub has_vault: bool,
    pub tier_tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupCreateResult {
    pub created: bool,
    pub snapshot: BackupSnapshotSummary,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LegacyBinFile {
    pub filename: String,
    pub size: u64,
    pub modified_at: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupOverview {
    pub config: BackupConfig,
    pub effective_backup_dir: String,
    pub default_backup_dir: String,
    pub live_stats: BackupStats,
    pub snapshots: Vec<BackupSnapshotSummary>,
    pub total_backup_disk_bytes: u64,
    pub total_logical_bytes: u64,
    pub dedup_saved_bytes: u64,
    pub blob_count: usize,
    pub legacy_bin_files: Vec<LegacyBinFile>,
    pub legacy_bin_total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupVerifyReport {
    pub ok: bool,
    pub snapshot_id: String,
    pub checked_files: usize,
    pub checked_blobs: usize,
    pub db_integrity_ok: bool,
    pub vault_integrity_ok: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupRestoreReport {
    pub ok: bool,
    pub snapshot_id: String,
    pub safety_backup_id: Option<String>,
    pub restored_notes: usize,
    pub restored_whiteboards: usize,
    pub restored_bookmarks: usize,
    pub restored_vault_items: usize,
    pub restored_assets: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupExportReport {
    pub ok: bool,
    pub snapshot_id: String,
    pub dest_path: String,
    pub bundle_bytes: u64,
    pub file_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BundleFileIndexEntry {
    /// Archive-internal path: "database.sqlite3", "vault.sqlite3", "extras/<name>",
    /// "note_assets/<name>", "whiteboard_assets/<name>"
    rel_path: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BundleHeader {
    manifest: BackupManifest,
    entries: Vec<BundleFileIndexEntry>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn restrict_dir_perms(path: &Path) {
    let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o700));
}

fn restrict_file_perms(path: &Path) {
    let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
}

fn is_safe_single_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
}

fn is_valid_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn hash_file_sha256(path: &Path) -> Result<(String, u64), String> {
    let f = File::open(path).map_err(|e| {
        crate::tr_fmt!(
            "读取文件失败 ({}): {}",
            "讀取檔案失敗 ({}): {}",
            "Failed to read file ({}): {}",
            path.display(),
            e
        )
    })?;
    let mut reader = BufReader::with_capacity(IO_BUF_SIZE, f);
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; IO_BUF_SIZE];
    let mut total = 0u64;
    loop {
        let n = reader.read(&mut buf).map_err(|e| {
            crate::tr_fmt!(
                "计算文件校验和失败 ({}): {}",
                "計算檔案校驗和失敗 ({}): {}",
                "Failed to compute file checksum ({}): {}",
                path.display(),
                e
            )
        })?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        total += n as u64;
    }
    Ok((hex::encode(hasher.finalize()), total))
}

fn write_atomic_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建目录失败: {}",
                "建立目錄失敗: {}",
                "Failed to create directory: {}",
                e
            )
        })?;
    }
    let tmp = path.with_file_name(format!(
        ".{}.{}.tmp",
        path.file_name().and_then(|s| s.to_str()).unwrap_or("file"),
        uuid::Uuid::new_v4()
    ));
    {
        let mut f = File::create(&tmp).map_err(|e| {
            crate::tr_fmt!(
                "写入临时文件失败: {}",
                "寫入暫存檔案失敗: {}",
                "Failed to create temporary file: {}",
                e
            )
        })?;
        f.write_all(bytes).map_err(|e| {
            crate::tr_fmt!(
                "写入数据失败: {}",
                "寫入資料失敗: {}",
                "Failed to write data: {}",
                e
            )
        })?;
        let _ = f.sync_all();
    }
    restrict_file_perms(&tmp);
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        crate::tr_fmt!(
            "原子替换文件失败: {}",
            "原子取代檔案失敗: {}",
            "Failed to atomically replace file: {}",
            e
        )
    })?;
    Ok(())
}

fn copy_file_atomic(src: &Path, dest: &Path) -> Result<u64, String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建目标目录失败: {}",
                "建立目標目錄失敗: {}",
                "Failed to create target directory: {}",
                e
            )
        })?;
    }
    let tmp = dest.with_file_name(format!(
        ".{}.{}.tmp",
        dest.file_name().and_then(|s| s.to_str()).unwrap_or("copy"),
        uuid::Uuid::new_v4()
    ));
    let copied = fs::copy(src, &tmp).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        crate::tr_fmt!(
            "复制文件失败 ({}): {}",
            "複製檔案失敗 ({}): {}",
            "Failed to copy file ({}): {}",
            src.display(),
            e
        )
    })?;
    restrict_file_perms(&tmp);
    fs::rename(&tmp, dest).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        crate::tr_fmt!(
            "替换目标文件失败: {}",
            "取代目標檔案失敗: {}",
            "Failed to replace target file: {}",
            e
        )
    })?;
    Ok(copied)
}

pub fn default_backup_dir_for(app_dir: &Path) -> PathBuf {
    app_dir.join("backups")
}

pub fn default_backup_dir() -> Result<PathBuf, String> {
    Ok(default_backup_dir_for(&app_db::app_dir()?))
}

fn mirror_settings_path(app_dir: &Path) -> PathBuf {
    app_dir.join(SETTINGS_MIRROR_FILE)
}

pub fn load_config_at(app_dir: &Path) -> BackupConfig {
    // Prefer DB config table when unlocked, fall back to mirror JSON in app_dir.
    let from_db = config_model::get_config_item_by_key(CONFIG_KEY_BACKUP)
        .and_then(|raw| serde_json::from_str::<BackupConfig>(&raw).ok());
    let mut cfg = from_db
        .or_else(|| {
            fs::read_to_string(mirror_settings_path(app_dir))
                .ok()
                .and_then(|raw| serde_json::from_str::<BackupConfig>(&raw).ok())
        })
        .unwrap_or_default();
    sanitize_config(&mut cfg);
    cfg
}

pub fn load_config() -> BackupConfig {
    match app_db::app_dir() {
        Ok(dir) => load_config_at(&dir),
        Err(_) => BackupConfig::default(),
    }
}

fn sanitize_config(cfg: &mut BackupConfig) {
    cfg.keep_daily = cfg.keep_daily.clamp(1, 90);
    cfg.keep_weekly = cfg.keep_weekly.clamp(0, 52);
    cfg.keep_monthly = cfg.keep_monthly.clamp(0, 24);
    cfg.custom_dir = cfg
        .custom_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
}

pub fn save_config_at(app_dir: &Path, cfg: &BackupConfig) -> Result<BackupConfig, String> {
    let mut clean = cfg.clone();
    sanitize_config(&mut clean);
    if let Some(ref custom) = clean.custom_dir {
        let p = PathBuf::from(custom);
        if !p.is_absolute() {
            return Err(crate::tr!(
                "自定义备份目录必须是绝对路径",
                "自訂備份目錄必須是絕對路徑",
                "Custom backup directory must be an absolute path"
            )
            .to_string());
        }
        fs::create_dir_all(&p).map_err(|e| {
            crate::tr_fmt!(
                "无法创建或访问备份目录: {}",
                "無法建立或存取備份目錄: {}",
                "Unable to create or access backup directory: {}",
                e
            )
        })?;
    }
    let raw = serde_json::to_string_pretty(&clean).map_err(|e| {
        crate::tr_fmt!(
            "序列化备份配置失败: {}",
            "序列化備份設定失敗: {}",
            "Failed to serialize backup settings: {}",
            e
        )
    })?;
    write_atomic_bytes(&mirror_settings_path(app_dir), raw.as_bytes())?;
    // Persist into DB config table if app is unlocked
    if app_db::is_key_installed() {
        if config_model::exist_config_item_by_key(CONFIG_KEY_BACKUP) {
            config_model::update_config(CONFIG_KEY_BACKUP, &raw);
        } else {
            config_model::add_config(CONFIG_KEY_BACKUP, &raw);
        }
    }
    Ok(clean)
}

pub fn save_config(cfg: &BackupConfig) -> Result<BackupConfig, String> {
    let dir = app_db::app_dir()?;
    save_config_at(&dir, cfg)
}

pub fn resolve_backup_dir(app_dir: &Path, cfg: &BackupConfig) -> PathBuf {
    cfg.custom_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| default_backup_dir_for(app_dir))
}

fn count_table(conn: &Connection, sql: &str) -> usize {
    conn.query_row(sql, [], |r| r.get::<_, i64>(0))
        .map(|v| v.max(0) as usize)
        .unwrap_or(0)
}

fn dir_files_stats(dir: &Path) -> (usize, u64) {
    if !dir.exists() {
        return (0, 0);
    }
    let mut count = 0usize;
    let mut bytes = 0u64;
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                count += 1;
                bytes += meta.len();
            }
        }
    }
    (count, bytes)
}

fn dir_total_bytes(dir: &Path) -> u64 {
    if !dir.exists() {
        return 0;
    }
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total += dir_total_bytes(&p);
            } else if let Ok(meta) = entry.metadata() {
                total += meta.len();
            }
        }
    }
    total
}

fn query_triplet(conn: &Connection, sql: &str) -> (i64, i64, i64) {
    conn.query_row(sql, [], |r| {
        Ok((
            r.get::<_, i64>(0).unwrap_or(0),
            r.get::<_, i64>(1).unwrap_or(0),
            r.get::<_, i64>(2).unwrap_or(0),
        ))
    })
    .unwrap_or((0, 0, 0))
}

fn hash_dir_listing(hasher: &mut Sha256, label: &str, dir: &Path) {
    hasher.update(label.as_bytes());
    if !dir.exists() {
        hasher.update(b":missing;");
        return;
    }
    let mut entries: Vec<(String, u64)> = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_file() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            let len = e.metadata().map(|m| m.len()).unwrap_or(0);
            entries.push((name.to_string(), len));
        }
    }
    entries.sort_by(|a, b| a.0.cmp(&b.0));
    for (name, len) in entries {
        hasher.update(name.as_bytes());
        hasher.update(b"=");
        hasher.update(len.to_le_bytes());
        hasher.update(b",");
    }
    hasher.update(b";");
}

/// Computes a fast, millisecond-level content digest of all user data across Notes, Whiteboards,
/// Bookmarks, Vault, attachments, and extras. Intentionally excludes volatile sync/backup cursor
/// metadata so untouched libraries never trigger duplicate backups.
pub fn compute_live_state_digest_at(app_dir: &Path, db_path: &Path) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"racoon-state-digest-v1|");

    if db_path.exists() {
        if let Ok(conn) = app_db::open_app_db_at(db_path) {
            let note_agg = query_triplet(
                &conn,
                "SELECT count(*), COALESCE(MAX(update_date), 0), COALESCE(SUM(length(COALESCE(title,'')) + length(COALESCE(content,'')) + COALESCE(is_delete,0)*7), 0) FROM note",
            );
            let wb_agg = query_triplet(
                &conn,
                "SELECT count(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(length(COALESCE(title,'')) + length(COALESCE(doc_json,''))), 0) FROM whiteboard",
            );
            let bm_sp_agg = query_triplet(
                &conn,
                "SELECT count(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(length(COALESCE(name,''))), 0) FROM bookmark_spaces",
            );
            let bm_cat_agg = query_triplet(
                &conn,
                "SELECT count(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(length(COALESCE(name,''))), 0) FROM bookmark_categories",
            );
            let bm_item_agg = query_triplet(
                &conn,
                "SELECT count(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(length(COALESCE(title,'')) + length(COALESCE(url,'')) + length(COALESCE(note,''))), 0) FROM bookmark_items",
            );
            let line = format!(
                "n:{:?}|w:{:?}|bs:{:?}|bc:{:?}|bi:{:?}|",
                note_agg, wb_agg, bm_sp_agg, bm_cat_agg, bm_item_agg
            );
            hasher.update(line.as_bytes());
        }
    }

    let vault_path = app_dir.join("vault.sqlite3");
    if vault_path.exists() {
        if let Ok(vconn) = Connection::open(&vault_path) {
            let v_agg = query_triplet(
                &vconn,
                "SELECT count(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(COALESCE(deleted_at, 0) + length(COALESCE(ciphertext, x''))), 0) FROM vault_item",
            );
            hasher.update(format!("v:{:?}|", v_agg).as_bytes());
        } else if let Ok(meta) = fs::metadata(&vault_path) {
            hasher.update(format!("vf:{}|", meta.len()).as_bytes());
        }
    }

    hash_dir_listing(&mut hasher, "na", &app_dir.join("note_assets"));
    hash_dir_listing(&mut hasher, "wa", &app_dir.join("whiteboard_assets"));

    for fname in EXTRA_FILES {
        let p = app_dir.join(fname);
        if let Ok(bytes) = fs::read(&p) {
            hasher.update(fname.as_bytes());
            hasher.update(&bytes);
        }
    }

    hex::encode(hasher.finalize())
}

/// Collect live module counts and storage metrics across Notes, Whiteboards, Bookmarks, and Vault.
pub fn collect_live_stats_at(app_dir: &Path, db_path: &Path) -> BackupStats {
    let mut stats = BackupStats::default();

    if db_path.exists() {
        stats.db_bytes = fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
        if let Ok(conn) = app_db::open_app_db_at(db_path) {
            stats.note_count = count_table(&conn, "SELECT count(*) FROM note WHERE COALESCE(is_delete, 0) = 0");
            stats.whiteboard_count = count_table(&conn, "SELECT count(*) FROM whiteboard");
            stats.bookmark_count = count_table(&conn, "SELECT count(*) FROM bookmark_items");
            stats.bookmark_space_count = count_table(&conn, "SELECT count(*) FROM bookmark_spaces");
        }
    }

    let (na_cnt, na_bytes) = dir_files_stats(&app_dir.join("note_assets"));
    stats.note_asset_count = na_cnt;
    stats.note_asset_bytes = na_bytes;

    let (wa_cnt, wa_bytes) = dir_files_stats(&app_dir.join("whiteboard_assets"));
    stats.whiteboard_asset_count = wa_cnt;
    stats.whiteboard_asset_bytes = wa_bytes;

    let vault_path = app_dir.join("vault.sqlite3");
    if vault_path.exists() {
        stats.vault_bytes = fs::metadata(&vault_path).map(|m| m.len()).unwrap_or(0);
        if let Ok(vconn) = Connection::open(&vault_path) {
            stats.vault_item_count =
                count_table(&vconn, "SELECT count(*) FROM vault_item WHERE deleted_at IS NULL");
        }
    }

    stats.total_logical_bytes = stats.db_bytes
        + stats.vault_bytes
        + stats.note_asset_bytes
        + stats.whiteboard_asset_bytes;
    stats
}

fn snapshot_vault_db(src_vault: &Path, dest_vault: &Path) -> Result<(), String> {
    if let Some(parent) = dest_vault.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建密码库快照目录失败: {}",
                "建立密碼庫快照目錄失敗: {}",
                "Failed to create vault snapshot directory: {}",
                e
            )
        })?;
    }
    let _ = fs::remove_file(dest_vault);
    app_db::remove_sqlite_sidecars(dest_vault);
    let conn = Connection::open(src_vault).map_err(|e| {
        crate::tr_fmt!(
            "打开密码库失败: {}",
            "開啟密碼庫失敗: {}",
            "Failed to open password vault: {}",
            e
        )
    })?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(10));
    let dest_str = dest_vault.to_str().ok_or_else(|| {
        crate::tr!(
            "密码库快照路径无效",
            "密碼庫快照路徑無效",
            "Invalid vault snapshot path"
        )
        .to_string()
    })?;
    conn.execute("VACUUM INTO ?1", params![dest_str]).map_err(|e| {
        crate::tr_fmt!(
            "导出密码库快照失败: {}",
            "匯出密碼庫快照失敗: {}",
            "Failed to export vault snapshot: {}",
            e
        )
    })?;
    app_db::remove_sqlite_sidecars(dest_vault);
    restrict_file_perms(dest_vault);
    Ok(())
}

fn verify_vault_db(vault_db: &Path) -> Result<(), String> {
    let conn = Connection::open(vault_db).map_err(|e| {
        crate::tr_fmt!(
            "打开密码库备份失败: {}",
            "開啟密碼庫備份失敗: {}",
            "Failed to open vault backup: {}",
            e
        )
    })?;
    let integrity: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| {
            crate::tr_fmt!(
                "密码库完整性校验失败: {}",
                "密碼庫完整性驗證失敗: {}",
                "Vault integrity check failed: {}",
                e
            )
        })?;
    if integrity != "ok" {
        return Err(crate::tr_fmt!(
            "密码库完整性校验异常: {}",
            "密碼庫完整性驗證異常: {}",
            "Vault integrity check returned error: {}",
            integrity
        ));
    }
    Ok(())
}

fn store_dedup_asset(src_file: &Path, blobs_dir: &Path) -> Result<(String, u64), String> {
    let (sha, size) = hash_file_sha256(src_file)?;
    let blob_path = blobs_dir.join(&sha);
    if !blob_path.exists() {
        copy_file_atomic(src_file, &blob_path)?;
    }
    Ok((sha, size))
}

fn backup_assets_dir(src_dir: &Path, blobs_dir: &Path) -> Result<Vec<ManifestAssetRef>, String> {
    if !src_dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    let entries = fs::read_dir(src_dir).map_err(|e| {
        crate::tr_fmt!(
            "扫描附件目录失败: {}",
            "掃描附件目錄失敗: {}",
            "Failed to scan attachments directory: {}",
            e
        )
    })?;
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !is_safe_single_name(name) {
            continue;
        }
        let (sha256, size) = store_dedup_asset(&p, blobs_dir)?;
        out.push(ManifestAssetRef {
            name: name.to_string(),
            size,
            sha256,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

fn load_all_manifests(backup_dir: &Path) -> Vec<(PathBuf, BackupManifest)> {
    let snaps_dir = backup_dir.join("snapshots");
    if !snaps_dir.exists() {
        return Vec::new();
    }
    let mut list = Vec::new();
    if let Ok(entries) = fs::read_dir(&snaps_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_dir() {
                continue;
            }
            let manifest_path = p.join("manifest.json");
            if let Ok(raw) = fs::read_to_string(&manifest_path) {
                if let Ok(m) = serde_json::from_str::<BackupManifest>(&raw) {
                    if !m.id.is_empty() {
                        list.push((p, m));
                    }
                }
            }
        }
    }
    list.sort_by(|a, b| b.1.created_at.cmp(&a.1.created_at));
    list
}

/// Computes retention for automatic snapshots (`auto_stable` / legacy `auto_daily`):
/// - Always keeps the most recent `max(keep_daily, 10)` distinct-change snapshots so low-frequency
///   home-PC users who open the app once every 15 days never lose their recent version history.
/// - Also preserves weekly and monthly long-term anchors.
/// - Manual and imported snapshots are NEVER pruned.
fn compute_gfs_retention(
    manifests: &[BackupManifest],
    cfg: &BackupConfig,
) -> (HashSet<String>, HashMap<String, Vec<String>>) {
    let mut autos: Vec<&BackupManifest> = manifests
        .iter()
        .filter(|m| m.kind == "auto_stable" || m.kind == "auto_daily")
        .collect();
    autos.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    let mut keep_ids: HashSet<String> = HashSet::new();
    let mut tags: HashMap<String, Vec<String>> = HashMap::new();

    let keep_recent = cfg.keep_daily.max(MIN_RECENT_AUTO_KEEP);
    let mut daily_buckets: HashSet<String> = HashSet::new();
    let mut weekly_buckets: HashSet<String> = HashSet::new();
    let mut monthly_buckets: HashSet<String> = HashSet::new();

    for (idx, m) in autos.into_iter().enumerate() {
        let dt = Local
            .timestamp_millis_opt(m.created_at as i64)
            .single()
            .unwrap_or_else(Local::now);
        let day_key = dt.format("%Y-%m-%d").to_string();
        let iso = dt.iso_week();
        let week_key = format!("{:04}-W{:02}", iso.year(), iso.week());
        let month_key = dt.format("%Y-%m").to_string();

        if idx < keep_recent {
            keep_ids.insert(m.id.clone());
        }
        if daily_buckets.len() < cfg.keep_daily && daily_buckets.insert(day_key) {
            keep_ids.insert(m.id.clone());
            tags.entry(m.id.clone())
                .or_default()
                .push(crate::tr!("日备", "日備", "Daily").to_string());
        }
        if cfg.keep_weekly > 0
            && weekly_buckets.len() < cfg.keep_weekly
            && weekly_buckets.insert(week_key)
        {
            keep_ids.insert(m.id.clone());
            tags.entry(m.id.clone())
                .or_default()
                .push(crate::tr!("周备", "週備", "Weekly").to_string());
        }
        if cfg.keep_monthly > 0
            && monthly_buckets.len() < cfg.keep_monthly
            && monthly_buckets.insert(month_key)
        {
            keep_ids.insert(m.id.clone());
            tags.entry(m.id.clone())
                .or_default()
                .push(crate::tr!("月备", "月備", "Monthly").to_string());
        }
    }

    (keep_ids, tags)
}

/// Garbage-collects unreferenced content-addressed blobs in `<backup_dir>/blobs/`.
pub fn gc_unreferenced_blobs(backup_dir: &Path) -> usize {
    let blobs_dir = backup_dir.join("blobs");
    if !blobs_dir.exists() {
        return 0;
    }
    let manifests = load_all_manifests(backup_dir);
    let mut referenced: HashSet<String> = HashSet::new();
    for (_, m) in &manifests {
        for a in &m.note_assets {
            referenced.insert(a.sha256.clone());
        }
        for a in &m.whiteboard_assets {
            referenced.insert(a.sha256.clone());
        }
    }
    let mut removed = 0usize;
    if let Ok(entries) = fs::read_dir(&blobs_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if !referenced.contains(name) && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

fn prune_snapshots_at(backup_dir: &Path, cfg: &BackupConfig) -> usize {
    let all = load_all_manifests(backup_dir);
    let manifests_only: Vec<BackupManifest> = all.iter().map(|(_, m)| m.clone()).collect();
    let (keep_auto, _) = compute_gfs_retention(&manifests_only, cfg);

    let mut pre_safety_seen = 0usize;
    let mut removed = 0usize;

    for (path, m) in &all {
        let should_delete = match m.kind.as_str() {
            "auto_stable" | "auto_daily" => !keep_auto.contains(&m.id),
            "pre_restore" | "pre_sync" => {
                pre_safety_seen += 1;
                pre_safety_seen > MAX_PRE_SAFETY_KEEP
            }
            _ => false, // manual & imported are NEVER auto-pruned
        };
        if should_delete && fs::remove_dir_all(path).is_ok() {
            removed += 1;
        }
    }
    if removed > 0 {
        gc_unreferenced_blobs(backup_dir);
    }
    removed
}

fn list_legacy_bin_files(app_dir: &Path) -> Vec<LegacyBinFile> {
    let out_dir = global_variable::get("PATH_DATA_OUTPUT")
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| app_dir.join("output"));
    if !out_dir.exists() {
        return Vec::new();
    }
    let mut items = Vec::new();
    if let Ok(entries) = fs::read_dir(&out_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if !name.ends_with(".bin") {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                let modified_at = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                items.push(LegacyBinFile {
                    filename: name.to_string(),
                    size: meta.len(),
                    modified_at,
                });
            }
        }
    }
    items.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    items
}

pub fn create_snapshot_at(
    app_dir: &Path,
    db_path: &Path,
    backup_dir: &Path,
    kind: &str,
    note: &str,
    cfg: &BackupConfig,
) -> Result<BackupSnapshotSummary, String> {
    let _guard = BACKUP_OP_LOCK.lock().unwrap_or_else(|p| p.into_inner());

    let snaps_dir = backup_dir.join("snapshots");
    let blobs_dir = backup_dir.join("blobs");
    fs::create_dir_all(&snaps_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建快照目录失败: {}",
            "建立快照目錄失敗: {}",
            "Failed to create snapshots directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&blobs_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建附件去重池失败: {}",
            "建立附件去重池失敗: {}",
            "Failed to create attachment blob pool: {}",
            e
        )
    })?;
    restrict_dir_perms(backup_dir);
    restrict_dir_perms(&snaps_dir);
    restrict_dir_perms(&blobs_dir);

    let created_at = now_ms();
    let ts_label = Local::now().format("%Y%m%d-%H%M%S");
    let short_uid = &uuid::Uuid::new_v4().simple().to_string()[..6];
    let id = format!("bk-{ts_label}-{short_uid}");
    let stage_dir = snaps_dir.join(format!(".staging-{id}"));
    let final_dir = snaps_dir.join(&id);
    fs::create_dir_all(&stage_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建暂存目录失败: {}",
            "建立暫存目錄失敗: {}",
            "Failed to create staging directory: {}",
            e
        )
    })?;
    restrict_dir_perms(&stage_dir);

    let build_res: Result<BackupManifest, String> = (|| {
        let stats = collect_live_stats_at(app_dir, db_path);

        // 1. Hot-snapshot database.sqlite3 (preserving SQLCipher encryption)
        let db_dest = stage_dir.join("database.sqlite3");
        let db_encrypted = app_db::snapshot_app_db_to(db_path, &db_dest)?;
        restrict_file_perms(&db_dest);
        let (db_sha, db_size) = hash_file_sha256(&db_dest)?;
        let db_file = Some(ManifestFileEntry {
            rel_path: "database.sqlite3".to_string(),
            size: db_size,
            sha256: db_sha,
        });

        // 2. Hot-snapshot vault.sqlite3 (if initialized)
        let vault_src = app_dir.join("vault.sqlite3");
        let vault_file = if vault_src.exists() {
            let vault_dest = stage_dir.join("vault.sqlite3");
            snapshot_vault_db(&vault_src, &vault_dest)?;
            let (v_sha, v_size) = hash_file_sha256(&vault_dest)?;
            Some(ManifestFileEntry {
                rel_path: "vault.sqlite3".to_string(),
                size: v_size,
                sha256: v_sha,
            })
        } else {
            None
        };

        // 3. Copy lightweight extra JSON configs
        let mut extra_files = Vec::new();
        let extras_dir = stage_dir.join("extras");
        for fname in EXTRA_FILES {
            let src = app_dir.join(fname);
            if src.is_file() {
                fs::create_dir_all(&extras_dir).map_err(|e| {
                    crate::tr_fmt!(
                        "创建配置备份目录失败: {}",
                        "建立設定備份目錄失敗: {}",
                        "Failed to create config backup directory: {}",
                        e
                    )
                })?;
                let dest = extras_dir.join(fname);
                copy_file_atomic(&src, &dest)?;
                let (sha, size) = hash_file_sha256(&dest)?;
                extra_files.push(ManifestFileEntry {
                    rel_path: format!("extras/{fname}"),
                    size,
                    sha256: sha,
                });
            }
        }

        // 4. Content-addressed deduplicated backup of note_assets/ and whiteboard_assets/
        let note_assets = backup_assets_dir(&app_dir.join("note_assets"), &blobs_dir)?;
        let whiteboard_assets = backup_assets_dir(&app_dir.join("whiteboard_assets"), &blobs_dir)?;

        let mut final_stats = stats;
        final_stats.db_bytes = db_size;
        final_stats.vault_bytes = vault_file.as_ref().map(|v| v.size).unwrap_or(0);
        final_stats.note_asset_count = note_assets.len();
        final_stats.note_asset_bytes = note_assets.iter().map(|a| a.size).sum();
        final_stats.whiteboard_asset_count = whiteboard_assets.len();
        final_stats.whiteboard_asset_bytes = whiteboard_assets.iter().map(|a| a.size).sum();
        final_stats.total_logical_bytes = final_stats.db_bytes
            + final_stats.vault_bytes
            + final_stats.note_asset_bytes
            + final_stats.whiteboard_asset_bytes;

        let state_digest = compute_live_state_digest_at(app_dir, db_path);

        let manifest = BackupManifest {
            format_version: 1,
            id: id.clone(),
            created_at,
            kind: kind.to_string(),
            note: note.trim().chars().take(120).collect(),
            app_version: BUNDLED_CLOUD_VERSION.to_string(),
            encrypted: db_encrypted,
            state_digest,
            stats: final_stats,
            db_file,
            vault_file,
            extra_files,
            note_assets,
            whiteboard_assets,
        };

        let raw_manifest = serde_json::to_string_pretty(&manifest).map_err(|e| {
            crate::tr_fmt!(
                "序列化备份清单失败: {}",
                "序列化備份清單失敗: {}",
                "Failed to serialize backup manifest: {}",
                e
            )
        })?;
        write_atomic_bytes(&stage_dir.join("manifest.json"), raw_manifest.as_bytes())?;
        Ok(manifest)
    })();

    let manifest = match build_res {
        Ok(m) => m,
        Err(e) => {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err(e);
        }
    };

    fs::rename(&stage_dir, &final_dir).map_err(|e| {
        let _ = fs::remove_dir_all(&stage_dir);
        crate::tr_fmt!(
            "提交备份快照失败: {}",
            "提交備份快照失敗: {}",
            "Failed to finalize backup snapshot: {}",
            e
        )
    })?;

    if matches!(kind, "auto_stable" | "auto_daily" | "pre_restore" | "pre_sync") {
        prune_snapshots_at(backup_dir, cfg);
    }

    let own_disk_bytes = dir_total_bytes(&final_dir);
    Ok(BackupSnapshotSummary {
        id: manifest.id,
        created_at: manifest.created_at,
        kind: manifest.kind,
        note: manifest.note,
        app_version: manifest.app_version,
        encrypted: manifest.encrypted,
        logical_bytes: manifest.stats.total_logical_bytes,
        stats: manifest.stats,
        own_disk_bytes,
        has_vault: manifest.vault_file.is_some(),
        tier_tags: Vec::new(),
    })
}

pub fn create_snapshot(kind: &str, note: &str) -> Result<BackupSnapshotSummary, String> {
    let app_dir = app_db::app_dir()?;
    let db_path = app_db::default_db_path()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    create_snapshot_at(&app_dir, &db_path, &backup_dir, kind, note, &cfg)
}

pub fn get_overview_at(app_dir: &Path, db_path: &Path) -> BackupOverview {
    let cfg = load_config_at(app_dir);
    let default_dir = default_backup_dir_for(app_dir);
    let effective_dir = resolve_backup_dir(app_dir, &cfg);
    let live_stats = collect_live_stats_at(app_dir, db_path);

    let all = load_all_manifests(&effective_dir);
    let manifests_only: Vec<BackupManifest> = all.iter().map(|(_, m)| m.clone()).collect();
    let (_, tier_tags_map) = compute_gfs_retention(&manifests_only, &cfg);

    let mut snapshots = Vec::with_capacity(all.len());
    let mut total_logical = 0u64;
    let mut total_snaps_own = 0u64;

    for (path, m) in all {
        let own = dir_total_bytes(&path);
        total_snaps_own += own;
        total_logical += m.stats.total_logical_bytes;
        let tags = tier_tags_map.get(&m.id).cloned().unwrap_or_default();
        snapshots.push(BackupSnapshotSummary {
            id: m.id,
            created_at: m.created_at,
            kind: m.kind,
            note: m.note,
            app_version: m.app_version,
            encrypted: m.encrypted,
            logical_bytes: m.stats.total_logical_bytes,
            stats: m.stats,
            own_disk_bytes: own,
            has_vault: m.vault_file.is_some(),
            tier_tags: tags,
        });
    }

    let (blob_count, blobs_disk) = dir_files_stats(&effective_dir.join("blobs"));
    let total_backup_disk = total_snaps_own + blobs_disk;
    let dedup_saved = total_logical.saturating_sub(total_backup_disk);

    let legacy_bin_files = list_legacy_bin_files(app_dir);
    let legacy_bin_total_bytes = legacy_bin_files.iter().map(|f| f.size).sum();

    BackupOverview {
        config: cfg,
        effective_backup_dir: effective_dir.to_string_lossy().to_string(),
        default_backup_dir: default_dir.to_string_lossy().to_string(),
        live_stats,
        snapshots,
        total_backup_disk_bytes: total_backup_disk,
        total_logical_bytes: total_logical,
        dedup_saved_bytes: dedup_saved,
        blob_count,
        legacy_bin_files,
        legacy_bin_total_bytes,
    }
}

pub fn get_overview() -> Result<BackupOverview, String> {
    let app_dir = app_db::app_dir()?;
    let db_path = app_db::default_db_path()?;
    Ok(get_overview_at(&app_dir, &db_path))
}

fn validate_manifest_paths(manifest: &BackupManifest) -> Result<(), String> {
    if let Some(ref db) = manifest.db_file {
        if db.rel_path != "database.sqlite3" || !is_valid_sha256_hex(&db.sha256) {
            return Err(crate::tr!(
                "备份清单中的主数据库路径或校验和无效",
                "備份清單中的主資料庫路徑或校驗和無效",
                "Invalid main database path or checksum in backup manifest"
            )
            .to_string());
        }
    }
    if let Some(ref vf) = manifest.vault_file {
        if vf.rel_path != "vault.sqlite3" || !is_valid_sha256_hex(&vf.sha256) {
            return Err(crate::tr!(
                "备份清单中的密码库路径或校验和无效",
                "備份清單中的密碼庫路徑或校驗和無效",
                "Invalid vault path or checksum in backup manifest"
            )
            .to_string());
        }
    }
    for ef in &manifest.extra_files {
        let Some(name) = ef.rel_path.strip_prefix("extras/") else {
            return Err(crate::tr_fmt!(
                "备份清单包含非法附加文件路径: {}",
                "備份清單包含非法附加檔案路徑: {}",
                "Backup manifest contains invalid extra file path: {}",
                ef.rel_path
            ));
        };
        if !is_safe_single_name(name)
            || !EXTRA_FILES.contains(&name)
            || !is_valid_sha256_hex(&ef.sha256)
        {
            return Err(crate::tr_fmt!(
                "备份清单包含未授权附加文件: {}",
                "備份清單包含未授權附加檔案: {}",
                "Backup manifest contains unauthorized extra file: {}",
                ef.rel_path
            ));
        }
    }
    for a in manifest
        .note_assets
        .iter()
        .chain(manifest.whiteboard_assets.iter())
    {
        if !is_safe_single_name(&a.name) || !is_valid_sha256_hex(&a.sha256) {
            return Err(crate::tr_fmt!(
                "备份清单包含非法资产条目: {}",
                "備份清單包含非法資產項目: {}",
                "Backup manifest contains invalid asset entry: {}",
                a.name
            ));
        }
    }
    Ok(())
}

fn load_snapshot_manifest(backup_dir: &Path, snapshot_id: &str) -> Result<(PathBuf, BackupManifest), String> {
    if !is_safe_single_name(snapshot_id) {
        return Err(crate::tr!("无效的快照 ID", "無效的快照 ID", "Invalid snapshot ID").to_string());
    }
    let snap_dir = backup_dir.join("snapshots").join(snapshot_id);
    let manifest_path = snap_dir.join("manifest.json");
    if !manifest_path.is_file() {
        return Err(crate::tr_fmt!(
            "未找到备份快照「{}」",
            "找不到備份快照「{}」",
            "Backup snapshot \"{}\" not found",
            snapshot_id
        ));
    }
    let raw = fs::read_to_string(&manifest_path).map_err(|e| {
        crate::tr_fmt!(
            "读取快照清单失败: {}",
            "讀取快照清單失敗: {}",
            "Failed to read snapshot manifest: {}",
            e
        )
    })?;
    let manifest: BackupManifest = serde_json::from_str(&raw).map_err(|e| {
        crate::tr_fmt!(
            "解析快照清单失败: {}",
            "解析快照清單失敗: {}",
            "Failed to parse snapshot manifest: {}",
            e
        )
    })?;
    validate_manifest_paths(&manifest)?;
    Ok((snap_dir, manifest))
}

pub fn verify_snapshot_at(backup_dir: &Path, snapshot_id: &str) -> Result<BackupVerifyReport, String> {
    let (snap_dir, manifest) = load_snapshot_manifest(backup_dir, snapshot_id)?;
    let blobs_dir = backup_dir.join("blobs");

    let mut checked_files = 0usize;
    let mut checked_blobs = 0usize;

    // 1. Verify database.sqlite3 hash + integrity
    let db_entry = manifest.db_file.as_ref().ok_or_else(|| {
        crate::tr!(
            "备份清单缺少主数据库记录",
            "備份清單缺少主資料庫記錄",
            "Backup manifest is missing main database entry"
        )
        .to_string()
    })?;
    let db_path = snap_dir.join(&db_entry.rel_path);
    let (sha, size) = hash_file_sha256(&db_path)?;
    if sha != db_entry.sha256 || size != db_entry.size {
        return Err(crate::tr!(
            "主数据库 database.sqlite3 校验和不匹配，备份文件可能已损坏",
            "主資料庫 database.sqlite3 校驗和不符，備份檔案可能已損毀",
            "Main database (database.sqlite3) checksum mismatch; backup may be corrupted"
        )
        .to_string());
    }
    app_db::verify_app_db_snapshot(&db_path)?;
    checked_files += 1;

    // 2. Verify vault.sqlite3 if present
    let mut vault_ok = true;
    if let Some(ref v_entry) = manifest.vault_file {
        let v_path = snap_dir.join(&v_entry.rel_path);
        let (v_sha, v_size) = hash_file_sha256(&v_path)?;
        if v_sha != v_entry.sha256 || v_size != v_entry.size {
            return Err(crate::tr!(
                "密码库 vault.sqlite3 校验和不匹配，备份文件可能已损坏",
                "密碼庫 vault.sqlite3 校驗和不符，備份檔案可能已損毀",
                "Vault (vault.sqlite3) checksum mismatch; backup may be corrupted"
            )
            .to_string());
        }
        verify_vault_db(&v_path)?;
        checked_files += 1;
    } else {
        vault_ok = false;
    }

    // 3. Verify extra files
    for ex in &manifest.extra_files {
        let p = snap_dir.join(&ex.rel_path);
        let (e_sha, e_size) = hash_file_sha256(&p)?;
        if e_sha != ex.sha256 || e_size != ex.size {
            return Err(crate::tr_fmt!(
                "配置文件 {} 校验和不匹配",
                "設定檔 {} 校驗和不符",
                "Config file {} checksum mismatch",
                ex.rel_path
            ));
        }
        checked_files += 1;
    }

    // 4. Verify every referenced dedup blob (avoid hashing duplicate sha twice)
    let mut verified_shas: HashSet<&str> = HashSet::new();
    for asset in manifest
        .note_assets
        .iter()
        .chain(manifest.whiteboard_assets.iter())
    {
        if !is_valid_sha256_hex(&asset.sha256) {
            return Err(crate::tr_fmt!(
                "附件 {} 的校验格式非法",
                "附件 {} 的校驗格式非法",
                "Invalid checksum format for attachment {}",
                asset.name
            ));
        }
        if verified_shas.insert(asset.sha256.as_str()) {
            let blob_path = blobs_dir.join(&asset.sha256);
            if !blob_path.is_file() {
                return Err(crate::tr_fmt!(
                    "缺失附件数据块（{}），无法完整恢复",
                    "缺少附件資料區塊（{}），無法完整還原",
                    "Missing attachment blob ({}); unable to perform full restore",
                    asset.name
                ));
            }
            let (b_sha, b_size) = hash_file_sha256(&blob_path)?;
            if b_sha != asset.sha256 || b_size != asset.size {
                return Err(crate::tr_fmt!(
                    "附件数据块 {} 校验和不匹配，文件可能损坏",
                    "附件資料區塊 {} 校驗和不符，檔案可能已損毀",
                    "Attachment blob {} checksum mismatch; file may be corrupted",
                    asset.name
                ));
            }
            checked_blobs += 1;
        }
    }

    Ok(BackupVerifyReport {
        ok: true,
        snapshot_id: snapshot_id.to_string(),
        checked_files,
        checked_blobs,
        db_integrity_ok: true,
        vault_integrity_ok: vault_ok,
        message: crate::tr_fmt!(
            "校验全部通过（已核验 {} 个核心库/配置文件、{} 个加密附件块，SQLite 完整性正常）",
            "驗證全部通過（已核驗 {} 個核心資料庫／設定檔、{} 個加密附件區塊，SQLite 完整性正常）",
            "Verification passed ({} core DB/config files and {} encrypted attachment blobs checked; SQLite integrity OK)",
            checked_files,
            checked_blobs
        ),
    })
}

pub fn verify_snapshot(snapshot_id: &str) -> Result<BackupVerifyReport, String> {
    let app_dir = app_db::app_dir()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    verify_snapshot_at(&backup_dir, snapshot_id)
}

fn restore_assets_dir_atomic(
    target_dir: &Path,
    assets: &[ManifestAssetRef],
    blobs_dir: &Path,
) -> Result<usize, String> {
    let parent = target_dir.parent().ok_or_else(|| {
        crate::tr!(
            "附件目标父目录无效",
            "附件目標父目錄無效",
            "Invalid attachment target parent directory"
        )
        .to_string()
    })?;
    let dir_name = target_dir
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| {
            crate::tr!(
                "附件目录名无效",
                "附件目錄名稱無效",
                "Invalid attachment directory name"
            )
            .to_string()
        })?;
    let uid = uuid::Uuid::new_v4().simple().to_string();
    let stage_dir = parent.join(format!(".{dir_name}.restore.{uid}"));
    let old_dir = parent.join(format!(".{dir_name}.prev.{uid}"));

    fs::create_dir_all(&stage_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建恢复暂存目录失败: {}",
            "建立還原暫存目錄失敗: {}",
            "Failed to create restore staging directory: {}",
            e
        )
    })?;
    restrict_dir_perms(&stage_dir);

    for asset in assets {
        if !is_safe_single_name(&asset.name) {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err(crate::tr_fmt!(
                "非法的附件文件名: {}",
                "非法的附件檔案名稱: {}",
                "Invalid attachment filename: {}",
                asset.name
            ));
        }
        let blob_path = blobs_dir.join(&asset.sha256);
        let dest = stage_dir.join(&asset.name);
        if let Err(e) = fs::copy(&blob_path, &dest) {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err(crate::tr_fmt!(
                "恢复附件 {} 失败: {}",
                "還原附件 {} 失敗: {}",
                "Failed to restore attachment {}: {}",
                asset.name,
                e
            ));
        }
        restrict_file_perms(&dest);
    }

    let had_target = target_dir.exists();
    if had_target {
        fs::rename(target_dir, &old_dir).map_err(|e| {
            let _ = fs::remove_dir_all(&stage_dir);
            crate::tr_fmt!(
                "切换旧附件目录失败: {}",
                "切換舊附件目錄失敗: {}",
                "Failed to rotate previous attachment directory: {}",
                e
            )
        })?;
    }
    if let Err(e) = fs::rename(&stage_dir, target_dir) {
        if had_target {
            let _ = fs::rename(&old_dir, target_dir);
        }
        let _ = fs::remove_dir_all(&stage_dir);
        return Err(crate::tr_fmt!(
            "替换附件目录失败: {}",
            "取代附件目錄失敗: {}",
            "Failed to swap attachment directory: {}",
            e
        ));
    }
    if had_target {
        let _ = fs::remove_dir_all(&old_dir);
    }
    Ok(assets.len())
}

/// Restores a verified snapshot to `app_dir` / `db_path`.
/// Automatically takes a `pre_restore` safety backup of current live data first!
pub fn restore_snapshot_at(
    app_dir: &Path,
    db_path: &Path,
    backup_dir: &Path,
    snapshot_id: &str,
    create_safety_backup: bool,
) -> Result<BackupRestoreReport, String> {
    // 1. Full integrity verification BEFORE touching anything
    verify_snapshot_at(backup_dir, snapshot_id)?;

    // 2. Capture a safety snapshot of current live state before overwriting
    let cfg = load_config_at(app_dir);
    let safety_backup_id = if create_safety_backup && db_path.exists() {
        let safety_note = crate::tr_fmt!(
            "恢复「{}」前自动保护快照",
            "還原「{}」前自動保護快照",
            "Auto-protection snapshot before restoring \"{}\"",
            snapshot_id
        );
        let snap = create_snapshot_at(
            app_dir,
            db_path,
            backup_dir,
            "pre_restore",
            &safety_note,
            &cfg,
        )?;
        Some(snap.id)
    } else {
        None
    };

    let _guard = BACKUP_OP_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let (snap_dir, manifest) = load_snapshot_manifest(backup_dir, snapshot_id)?;
    let blobs_dir = backup_dir.join("blobs");

    // 3. Replace database.sqlite3 atomically and remove stale WAL/SHM sidecars
    let db_entry = manifest.db_file.as_ref().ok_or_else(|| {
        crate::tr!(
            "备份中缺少主数据库",
            "備份中缺少主資料庫",
            "Main database is missing from backup"
        )
        .to_string()
    })?;
    let src_db = snap_dir.join(&db_entry.rel_path);
    app_db::remove_sqlite_sidecars(db_path);
    copy_file_atomic(&src_db, db_path)?;
    app_db::remove_sqlite_sidecars(db_path);
    note_store::invalidate_search_cache(db_path);

    // 4. Replace vault.sqlite3 if snapshot contains it
    if let Some(ref v_entry) = manifest.vault_file {
        let vault_dest = app_dir.join("vault.sqlite3");
        let src_vault = snap_dir.join(&v_entry.rel_path);
        app_db::remove_sqlite_sidecars(&vault_dest);
        copy_file_atomic(&src_vault, &vault_dest)?;
        app_db::remove_sqlite_sidecars(&vault_dest);
    }

    // 5. Restore note_assets/ and whiteboard_assets/ atomically
    let n_restored = restore_assets_dir_atomic(
        &app_dir.join("note_assets"),
        &manifest.note_assets,
        &blobs_dir,
    )?;
    let w_restored = restore_assets_dir_atomic(
        &app_dir.join("whiteboard_assets"),
        &manifest.whiteboard_assets,
        &blobs_dir,
    )?;

    // 6. Restore extra JSON files
    for ex in &manifest.extra_files {
        let fname = ex.rel_path.strip_prefix("extras/").unwrap_or(&ex.rel_path);
        if is_safe_single_name(fname) && EXTRA_FILES.contains(&fname) {
            let src = snap_dir.join(&ex.rel_path);
            let dest = app_dir.join(fname);
            let _ = copy_file_atomic(&src, &dest);
        }
    }

    Ok(BackupRestoreReport {
        ok: true,
        snapshot_id: snapshot_id.to_string(),
        safety_backup_id,
        restored_notes: manifest.stats.note_count,
        restored_whiteboards: manifest.stats.whiteboard_count,
        restored_bookmarks: manifest.stats.bookmark_count,
        restored_vault_items: manifest.stats.vault_item_count,
        restored_assets: n_restored + w_restored,
        message: crate::tr_fmt!(
            "已完整恢复快照「{}」（{} 篇笔记、{} 块白板、{} 条书签、{} 条密码、{} 个附件）",
            "已完整還原快照「{}」（{} 篇筆記、{} 塊白板、{} 筆書籤、{} 筆密碼、{} 個附件）",
            "Fully restored snapshot \"{}\" ({} notes, {} whiteboards, {} bookmarks, {} vault items, {} attachments)",
            snapshot_id,
            manifest.stats.note_count,
            manifest.stats.whiteboard_count,
            manifest.stats.bookmark_count,
            manifest.stats.vault_item_count,
            n_restored + w_restored
        ),
    })
}

pub fn restore_snapshot(snapshot_id: &str, create_safety_backup: bool) -> Result<BackupRestoreReport, String> {
    let app_dir = app_db::app_dir()?;
    let db_path = app_db::default_db_path()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    restore_snapshot_at(&app_dir, &db_path, &backup_dir, snapshot_id, create_safety_backup)
}

pub fn delete_snapshot_at(backup_dir: &Path, snapshot_id: &str) -> Result<usize, String> {
    let _guard = BACKUP_OP_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let (snap_dir, _) = load_snapshot_manifest(backup_dir, snapshot_id)?;
    fs::remove_dir_all(&snap_dir).map_err(|e| {
        crate::tr_fmt!(
            "删除快照失败: {}",
            "刪除快照失敗: {}",
            "Failed to delete snapshot: {}",
            e
        )
    })?;
    let gc_removed = gc_unreferenced_blobs(backup_dir);
    Ok(gc_removed)
}

pub fn delete_snapshot(snapshot_id: &str) -> Result<usize, String> {
    let app_dir = app_db::app_dir()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    delete_snapshot_at(&backup_dir, snapshot_id)
}

/// Streams a snapshot + all its deduplicated blobs into a single portable `.racoonbak` file (`RCNB` v1).
pub fn export_snapshot_bundle_at(
    backup_dir: &Path,
    snapshot_id: &str,
    dest_path: &Path,
) -> Result<BackupExportReport, String> {
    verify_snapshot_at(backup_dir, snapshot_id)?;
    let (snap_dir, manifest) = load_snapshot_manifest(backup_dir, snapshot_id)?;
    let blobs_dir = backup_dir.join("blobs");

    let mut entries: Vec<(BundleFileIndexEntry, PathBuf)> = Vec::new();
    if let Some(ref db_e) = manifest.db_file {
        entries.push((
            BundleFileIndexEntry {
                rel_path: db_e.rel_path.clone(),
                size: db_e.size,
                sha256: db_e.sha256.clone(),
            },
            snap_dir.join(&db_e.rel_path),
        ));
    }
    if let Some(ref v_e) = manifest.vault_file {
        entries.push((
            BundleFileIndexEntry {
                rel_path: v_e.rel_path.clone(),
                size: v_e.size,
                sha256: v_e.sha256.clone(),
            },
            snap_dir.join(&v_e.rel_path),
        ));
    }
    for ex in &manifest.extra_files {
        entries.push((
            BundleFileIndexEntry {
                rel_path: ex.rel_path.clone(),
                size: ex.size,
                sha256: ex.sha256.clone(),
            },
            snap_dir.join(&ex.rel_path),
        ));
    }
    for na in &manifest.note_assets {
        entries.push((
            BundleFileIndexEntry {
                rel_path: format!("note_assets/{}", na.name),
                size: na.size,
                sha256: na.sha256.clone(),
            },
            blobs_dir.join(&na.sha256),
        ));
    }
    for wa in &manifest.whiteboard_assets {
        entries.push((
            BundleFileIndexEntry {
                rel_path: format!("whiteboard_assets/{}", wa.name),
                size: wa.size,
                sha256: wa.sha256.clone(),
            },
            blobs_dir.join(&wa.sha256),
        ));
    }

    let header = BundleHeader {
        manifest,
        entries: entries.iter().map(|(e, _)| e.clone()).collect(),
    };
    let header_bytes = serde_json::to_vec(&header).map_err(|e| {
        crate::tr_fmt!(
            "序列化备份包头失败: {}",
            "序列化備份包檔頭失敗: {}",
            "Failed to serialize backup bundle header: {}",
            e
        )
    })?;
    let header_len: u32 = header_bytes.len().try_into().map_err(|_| {
        crate::tr!(
            "备份包索引过大",
            "備份包索引過大",
            "Backup bundle index is too large"
        )
        .to_string()
    })?;

    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建导出目录失败: {}",
                "建立匯出目錄失敗: {}",
                "Failed to create export directory: {}",
                e
            )
        })?;
    }
    let tmp = dest_path.with_file_name(format!(
        ".{}.{}.tmp",
        dest_path.file_name().and_then(|s| s.to_str()).unwrap_or("bundle"),
        uuid::Uuid::new_v4()
    ));

    let write_res: Result<u64, String> = (|| {
        let out_f = File::create(&tmp).map_err(|e| {
            crate::tr_fmt!(
                "创建导出文件失败: {}",
                "建立匯出檔案失敗: {}",
                "Failed to create export file: {}",
                e
            )
        })?;
        let mut writer = BufWriter::with_capacity(IO_BUF_SIZE, out_f);
        let mut total_hasher = Sha256::new();
        let mut total_bytes = 0u64;

        let mut write_hashed = |data: &[u8]| -> Result<(), String> {
            writer.write_all(data).map_err(|e| {
                crate::tr_fmt!(
                    "写入导出包失败: {}",
                    "寫入匯出包失敗: {}",
                    "Failed to write export bundle: {}",
                    e
                )
            })?;
            total_hasher.update(data);
            total_bytes += data.len() as u64;
            Ok(())
        };

        write_hashed(BUNDLE_MAGIC)?;
        write_hashed(&BUNDLE_VERSION.to_le_bytes())?;
        write_hashed(&header_len.to_le_bytes())?;
        write_hashed(&header_bytes)?;

        let mut buf = vec![0u8; IO_BUF_SIZE];
        for (entry, src_path) in &entries {
            let mut rf = BufReader::with_capacity(
                IO_BUF_SIZE,
                File::open(src_path).map_err(|e| {
                    crate::tr_fmt!(
                        "读取备份文件失败 ({}): {}",
                        "讀取備份檔案失敗 ({}): {}",
                        "Failed to read backup file ({}): {}",
                        entry.rel_path,
                        e
                    )
                })?,
            );
            let mut written_for_entry = 0u64;
            loop {
                let n = rf.read(&mut buf).map_err(|e| {
                    crate::tr_fmt!(
                        "读取备份数据失败: {}",
                        "讀取備份資料失敗: {}",
                        "Failed to read backup data: {}",
                        e
                    )
                })?;
                if n == 0 {
                    break;
                }
                write_hashed(&buf[..n])?;
                written_for_entry += n as u64;
            }
            if written_for_entry != entry.size {
                return Err(crate::tr_fmt!(
                    "文件 {} 大小与清单不一致",
                    "檔案 {} 大小與清單不一致",
                    "File {} size does not match manifest",
                    entry.rel_path
                ));
            }
        }

        let trailer = total_hasher.finalize();
        writer.write_all(&trailer).map_err(|e| {
            crate::tr_fmt!(
                "写入导出包校验尾失败: {}",
                "寫入匯出包校驗尾失敗: {}",
                "Failed to write bundle checksum trailer: {}",
                e
            )
        })?;
        writer.flush().map_err(|e| {
            crate::tr_fmt!(
                "刷新导出包失败: {}",
                "重新整理匯出包失敗: {}",
                "Failed to flush export bundle: {}",
                e
            )
        })?;
        total_bytes += trailer.len() as u64;
        Ok(total_bytes)
    })();

    let bundle_bytes = match write_res {
        Ok(b) => b,
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }
    };
    restrict_file_perms(&tmp);
    fs::rename(&tmp, dest_path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        crate::tr_fmt!(
            "保存导出包失败: {}",
            "儲存匯出包失敗: {}",
            "Failed to save export bundle: {}",
            e
        )
    })?;

    Ok(BackupExportReport {
        ok: true,
        snapshot_id: snapshot_id.to_string(),
        dest_path: dest_path.to_string_lossy().to_string(),
        bundle_bytes,
        file_count: entries.len(),
    })
}

pub fn export_snapshot_bundle(snapshot_id: &str, dest_path: &Path) -> Result<BackupExportReport, String> {
    let app_dir = app_db::app_dir()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    export_snapshot_bundle_at(&backup_dir, snapshot_id, dest_path)
}

/// Validates and imports a portable `.racoonbak` file into `<backup_dir>/snapshots/` + `blobs/`
/// without modifying live data (user can then inspect and click Restore).
pub fn import_snapshot_bundle_at(
    backup_dir: &Path,
    src_path: &Path,
) -> Result<BackupSnapshotSummary, String> {
    let _guard = BACKUP_OP_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    if !src_path.is_file() {
        return Err(crate::tr!(
            "所选备份包文件不存在",
            "所選備份包檔案不存在",
            "Selected backup bundle file does not exist"
        )
        .to_string());
    }
    let total_file_len = fs::metadata(src_path)
        .map_err(|e| {
            crate::tr_fmt!(
                "读取备份包元信息失败: {}",
                "讀取備份包中繼資料失敗: {}",
                "Failed to read backup bundle metadata: {}",
                e
            )
        })?
        .len();
    if total_file_len < 4 + 2 + 4 + 32 {
        return Err(crate::tr!(
            "该文件不是有效的 Racoon 完整备份包 (.racoonbak)",
            "此檔案不是有效的 Racoon 完整備份包 (.racoonbak)",
            "Not a valid Racoon full backup bundle (.racoonbak)"
        )
        .to_string());
    }

    let f = File::open(src_path).map_err(|e| {
        crate::tr_fmt!(
            "打开备份包失败: {}",
            "開啟備份包失敗: {}",
            "Failed to open backup bundle: {}",
            e
        )
    })?;
    let mut reader = BufReader::with_capacity(IO_BUF_SIZE, f);
    let mut archive_hasher = Sha256::new();

    fn read_exact_hashed<R: Read>(
        reader: &mut R,
        hasher: &mut Sha256,
        dst: &mut [u8],
    ) -> Result<(), String> {
        reader.read_exact(dst).map_err(|e| {
            crate::tr_fmt!(
                "读取备份包内容失败（文件可能不完整）: {}",
                "讀取備份包內容失敗（檔案可能不完整）: {}",
                "Failed to read backup bundle contents (file may be incomplete): {}",
                e
            )
        })?;
        hasher.update(dst);
        Ok(())
    }

    let mut magic = [0u8; 4];
    read_exact_hashed(&mut reader, &mut archive_hasher, &mut magic)?;
    if &magic != BUNDLE_MAGIC {
        return Err(crate::tr!(
            "文件格式不匹配：仅支持新版完整备份包 (.racoonbak)",
            "檔案格式不符：僅支援新版完整備份包 (.racoonbak)",
            "Format mismatch: only .racoonbak full backup bundles are supported"
        )
        .to_string());
    }
    let mut ver_bytes = [0u8; 2];
    read_exact_hashed(&mut reader, &mut archive_hasher, &mut ver_bytes)?;
    let ver = u16::from_le_bytes(ver_bytes);
    if ver != BUNDLE_VERSION {
        return Err(crate::tr_fmt!(
            "不支持的备份包版本 v{}",
            "不支援的備份包版本 v{}",
            "Unsupported backup bundle version v{}",
            ver
        ));
    }
    let mut hlen_bytes = [0u8; 4];
    read_exact_hashed(&mut reader, &mut archive_hasher, &mut hlen_bytes)?;
    let header_len = u32::from_le_bytes(hlen_bytes) as usize;
    if header_len == 0 || header_len > 32 * 1024 * 1024 {
        return Err(crate::tr!(
            "备份包索引长度异常",
            "備份包索引長度異常",
            "Invalid backup bundle header length"
        )
        .to_string());
    }
    let mut header_bytes = vec![0u8; header_len];
    read_exact_hashed(&mut reader, &mut archive_hasher, &mut header_bytes)?;
    let header: BundleHeader = serde_json::from_slice(&header_bytes).map_err(|e| {
        crate::tr_fmt!(
            "解析备份包清单失败: {}",
            "解析備份包清單失敗: {}",
            "Failed to parse backup bundle manifest: {}",
            e
        )
    })?;

    let snaps_dir = backup_dir.join("snapshots");
    let blobs_dir = backup_dir.join("blobs");
    fs::create_dir_all(&snaps_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建快照目录失败: {}",
            "建立快照目錄失敗: {}",
            "Failed to create snapshots directory: {}",
            e
        )
    })?;
    fs::create_dir_all(&blobs_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建附件去重池失败: {}",
            "建立附件去重池失敗: {}",
            "Failed to create attachment blob pool: {}",
            e
        )
    })?;
    restrict_dir_perms(&snaps_dir);
    restrict_dir_perms(&blobs_dir);

    let ts_label = Local::now().format("%Y%m%d-%H%M%S");
    let short_uid = &uuid::Uuid::new_v4().simple().to_string()[..6];
    let new_id = format!("imp-{ts_label}-{short_uid}");
    let stage_dir = snaps_dir.join(format!(".import-{new_id}"));
    let final_dir = snaps_dir.join(&new_id);
    fs::create_dir_all(&stage_dir).map_err(|e| {
        crate::tr_fmt!(
            "创建导入暂存目录失败: {}",
            "建立匯入暫存目錄失敗: {}",
            "Failed to create import staging directory: {}",
            e
        )
    })?;
    restrict_dir_perms(&stage_dir);

    let unpack_res: Result<BackupManifest, String> = (|| {
        let mut buf = vec![0u8; IO_BUF_SIZE];
        for entry in &header.entries {
            if !is_valid_sha256_hex(&entry.sha256) {
                return Err(crate::tr_fmt!(
                    "备份包内文件 {} 校验格式非法",
                    "備份包內檔案 {} 校驗格式非法",
                    "Invalid checksum format for bundled file {}",
                    entry.rel_path
                ));
            }
            let (dest_path, skip_if_exists) = if entry.rel_path == "database.sqlite3"
                || entry.rel_path == "vault.sqlite3"
            {
                (stage_dir.join(&entry.rel_path), false)
            } else if let Some(fname) = entry.rel_path.strip_prefix("extras/") {
                if !is_safe_single_name(fname) || !EXTRA_FILES.contains(&fname) {
                    return Err(crate::tr_fmt!(
                        "非法的配置文件路径: {}",
                        "非法的設定檔路徑: {}",
                        "Invalid config file path: {}",
                        entry.rel_path
                    ));
                }
                let p = stage_dir.join("extras").join(fname);
                if let Some(par) = p.parent() {
                    fs::create_dir_all(par).map_err(|e| {
                        crate::tr_fmt!(
                            "创建目录失败: {}",
                            "建立目錄失敗: {}",
                            "Failed to create directory: {}",
                            e
                        )
                    })?;
                }
                (p, false)
            } else if let Some(aname) = entry
                .rel_path
                .strip_prefix("note_assets/")
                .or_else(|| entry.rel_path.strip_prefix("whiteboard_assets/"))
            {
                if !is_safe_single_name(aname) {
                    return Err(crate::tr_fmt!(
                        "非法的附件名: {}",
                        "非法的附件名稱: {}",
                        "Invalid attachment name: {}",
                        entry.rel_path
                    ));
                }
                (blobs_dir.join(&entry.sha256), true)
            } else {
                return Err(crate::tr_fmt!(
                    "备份包包含未知路径: {}",
                    "備份包包含未知路徑: {}",
                    "Backup bundle contains unknown path: {}",
                    entry.rel_path
                ));
            };

            let mut entry_hasher = Sha256::new();
            let tmp_dest = if skip_if_exists && dest_path.exists() {
                None
            } else {
                Some(dest_path.with_file_name(format!(
                    ".imp.{}.tmp",
                    uuid::Uuid::new_v4().simple()
                )))
            };
            let mut out_writer = match tmp_dest {
                Some(ref tp) => Some(BufWriter::with_capacity(
                    IO_BUF_SIZE,
                    File::create(tp).map_err(|e| {
                        crate::tr_fmt!(
                            "解包写入失败: {}",
                            "解包寫入失敗: {}",
                            "Failed to create unpacked file: {}",
                            e
                        )
                    })?,
                )),
                None => None,
            };

            let mut remaining = entry.size;
            while remaining > 0 {
                let to_read = (remaining as usize).min(buf.len());
                read_exact_hashed(&mut reader, &mut archive_hasher, &mut buf[..to_read])?;
                entry_hasher.update(&buf[..to_read]);
                if let Some(ref mut w) = out_writer {
                    w.write_all(&buf[..to_read]).map_err(|e| {
                        crate::tr_fmt!(
                            "写入解包文件失败: {}",
                            "寫入解包檔案失敗: {}",
                            "Failed to write unpacked file: {}",
                            e
                        )
                    })?;
                }
                remaining -= to_read as u64;
            }
            if let Some(mut w) = out_writer {
                w.flush().map_err(|e| {
                    crate::tr_fmt!(
                        "刷新解包文件失败: {}",
                        "重新整理解包檔案失敗: {}",
                        "Failed to flush unpacked file: {}",
                        e
                    )
                })?;
            }

            let actual_sha = hex::encode(entry_hasher.finalize());
            if actual_sha != entry.sha256 {
                if let Some(ref tp) = tmp_dest {
                    let _ = fs::remove_file(tp);
                }
                return Err(crate::tr_fmt!(
                    "文件 {} 校验失败，备份包已损坏",
                    "檔案 {} 驗證失敗，備份包已損毀",
                    "Checksum mismatch for {}; backup bundle is corrupted",
                    entry.rel_path
                ));
            }

            if let Some(tp) = tmp_dest {
                restrict_file_perms(&tp);
                if skip_if_exists && dest_path.exists() {
                    let _ = fs::remove_file(&tp);
                } else {
                    fs::rename(&tp, &dest_path).map_err(|e| {
                        let _ = fs::remove_file(&tp);
                        crate::tr_fmt!(
                            "提交解包文件失败: {}",
                            "提交解包檔案失敗: {}",
                            "Failed to commit unpacked file: {}",
                            e
                        )
                    })?;
                }
            }
        }

        // Verify trailing archive-wide SHA-256
        let mut expected_trailer = [0u8; 32];
        reader.read_exact(&mut expected_trailer).map_err(|_| {
            crate::tr!(
                "备份包缺少完整校验尾，文件可能被截断",
                "備份包缺少完整校驗尾，檔案可能已遭截斷",
                "Backup bundle is missing checksum trailer; file may be truncated"
            )
            .to_string()
        })?;
        let actual_trailer = archive_hasher.finalize();
        if actual_trailer.as_slice() != expected_trailer.as_slice() {
            return Err(crate::tr!(
                "备份包整体 SHA-256 校验失败，文件可能已损坏或被篡改",
                "備份包整體 SHA-256 驗證失敗，檔案可能已損毀或遭竄改",
                "Backup bundle SHA-256 verification failed; file may be corrupted or tampered with"
            )
            .to_string());
        }

        let mut imported_manifest = header.manifest;
        validate_manifest_paths(&imported_manifest)?;
        let orig_note = imported_manifest.note.trim().to_string();
        let src_name = src_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_else(|| crate::tr!("外部备份包", "外部備份包", "External Bundle"));
        imported_manifest.id = new_id.clone();
        imported_manifest.kind = "imported".to_string();
        imported_manifest.note = if orig_note.is_empty() {
            crate::tr_fmt!(
                "从 {} 导入",
                "從 {} 匯入",
                "Imported from {}",
                src_name
            )
        } else {
            crate::tr_fmt!("导入 · {}", "匯入 · {}", "Imported · {}", orig_note)
        };
        let raw_manifest = serde_json::to_string_pretty(&imported_manifest).map_err(|e| {
            crate::tr_fmt!(
                "写入导入清单失败: {}",
                "寫入匯入清單失敗: {}",
                "Failed to serialize imported manifest: {}",
                e
            )
        })?;
        write_atomic_bytes(&stage_dir.join("manifest.json"), raw_manifest.as_bytes())?;
        Ok(imported_manifest)
    })();

    let manifest = match unpack_res {
        Ok(m) => m,
        Err(e) => {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err(e);
        }
    };

    fs::rename(&stage_dir, &final_dir).map_err(|e| {
        let _ = fs::remove_dir_all(&stage_dir);
        crate::tr_fmt!(
            "完成导入快照失败: {}",
            "完成匯入快照失敗: {}",
            "Failed to finalize imported snapshot: {}",
            e
        )
    })?;

    // Verify imported snapshot is readable & intact
    if let Err(e) = verify_snapshot_at(backup_dir, &new_id) {
        let _ = fs::remove_dir_all(&final_dir);
        gc_unreferenced_blobs(backup_dir);
        return Err(e);
    }

    let own_disk_bytes = dir_total_bytes(&final_dir);
    Ok(BackupSnapshotSummary {
        id: manifest.id,
        created_at: manifest.created_at,
        kind: manifest.kind,
        note: manifest.note,
        app_version: manifest.app_version,
        encrypted: manifest.encrypted,
        logical_bytes: manifest.stats.total_logical_bytes,
        stats: manifest.stats,
        own_disk_bytes,
        has_vault: manifest.vault_file.is_some(),
        tier_tags: Vec::new(),
    })
}

pub fn import_snapshot_bundle(src_path: &Path) -> Result<BackupSnapshotSummary, String> {
    let app_dir = app_db::app_dir()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    import_snapshot_bundle_at(&backup_dir, src_path)
}

fn manifest_to_summary(path: &Path, m: &BackupManifest) -> BackupSnapshotSummary {
    BackupSnapshotSummary {
        id: m.id.clone(),
        created_at: m.created_at,
        kind: m.kind.clone(),
        note: m.note.clone(),
        app_version: m.app_version.clone(),
        encrypted: m.encrypted,
        logical_bytes: m.stats.total_logical_bytes,
        stats: m.stats.clone(),
        own_disk_bytes: dir_total_bytes(path),
        has_vault: m.vault_file.is_some(),
        tier_tags: Vec::new(),
    }
}

fn format_local_ts(ms: u64) -> String {
    Local
        .timestamp_millis_opt(ms as i64)
        .single()
        .map(|dt| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| crate::tr!("已有时间", "已有時間", "previous timestamp").to_string())
}

fn local_day_key(ms: u64) -> String {
    Local
        .timestamp_millis_opt(ms as i64)
        .single()
        .map(|dt| dt.format("%Y-%m-%d").to_string())
        .unwrap_or_default()
}

fn find_matching_digest<'a>(
    existing: &'a [(PathBuf, BackupManifest)],
    live_digest: &str,
) -> Option<&'a (PathBuf, BackupManifest)> {
    if live_digest.is_empty() {
        return None;
    }
    existing
        .iter()
        .find(|(_, m)| !m.state_digest.is_empty() && m.state_digest == live_digest)
}

/// Manual backup with global content-digest deduplication:
/// If ANY existing snapshot (auto or manual, same day or earlier day) already has the exact same
/// live state digest, returns `created = false` with a clear notice instead of duplicating.
pub fn create_manual_snapshot_dedup_at(
    app_dir: &Path,
    db_path: &Path,
    backup_dir: &Path,
    note: &str,
    cfg: &BackupConfig,
) -> Result<BackupCreateResult, String> {
    let live_digest = compute_live_state_digest_at(app_dir, db_path);
    let existing = load_all_manifests(backup_dir);
    if let Some((path, dup)) = find_matching_digest(&existing, &live_digest) {
        return Ok(BackupCreateResult {
            created: false,
            snapshot: manifest_to_summary(path, dup),
            message: crate::tr_fmt!(
                "已有完全相同的备份（{}），无需重复备份",
                "已有完全相同的備份（{}），無需重複備份",
                "An identical backup already exists ({}); no duplicate backup needed",
                format_local_ts(dup.created_at)
            ),
        });
    }
    let snap = create_snapshot_at(app_dir, db_path, backup_dir, "manual", note, cfg)?;
    Ok(BackupCreateResult {
        created: true,
        snapshot: snap,
        message: crate::tr!("已完成完整备份", "已完成完整備份", "Full backup complete").to_string(),
    })
}

pub fn create_manual_snapshot_dedup(note: &str) -> Result<BackupCreateResult, String> {
    let app_dir = app_db::app_dir()?;
    let db_path = app_db::default_db_path()?;
    let cfg = load_config_at(&app_dir);
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    create_manual_snapshot_dedup_at(&app_dir, &db_path, &backup_dir, note, &cfg)
}

/// Change-driven, stability-triggered automatic backup (at most 1 auto snapshot per active day):
/// - Checks ALL existing snapshots (auto or manual, across days): if an identical state already
///   exists, skips completely (zero duplicate backups!).
/// - When today's data changes and stabilizes (or on app exit), creates the fresh snapshot first
///   and then atomically replaces any earlier auto snapshot from the same calendar day so the
///   history stays strictly 1 clean entry per active day representing that day's latest state.
pub fn run_stable_auto_backup_if_changed_at(
    app_dir: &Path,
    db_path: &Path,
    backup_dir: &Path,
    cfg: &BackupConfig,
    trigger_note: &str,
    bypass_cooldown: bool,
) -> Result<Option<BackupSnapshotSummary>, String> {
    if !cfg.auto_enabled || !db_path.exists() {
        return Ok(None);
    }

    let live_digest = compute_live_state_digest_at(app_dir, db_path);
    let existing = load_all_manifests(backup_dir);

    // Never duplicate across any existing snapshot (same day or across days, auto or manual)
    if find_matching_digest(&existing, &live_digest).is_some() {
        return Ok(None);
    }

    if !bypass_cooldown {
        let now = now_ms();
        let latest_auto_at = existing
            .iter()
            .find(|(_, m)| m.kind == "auto_stable" || m.kind == "auto_daily")
            .map(|(_, m)| m.created_at)
            .unwrap_or(0);
        if latest_auto_at > 0 && now.saturating_sub(latest_auto_at) < AUTO_BACKUP_MIN_COOLDOWN_MS {
            return Ok(None);
        }
    }

    let today_key = Local::now().format("%Y-%m-%d").to_string();
    let older_today_auto_dirs: Vec<PathBuf> = existing
        .iter()
        .filter(|(_, m)| {
            (m.kind == "auto_stable" || m.kind == "auto_daily")
                && local_day_key(m.created_at) == today_key
        })
        .map(|(p, _)| p.clone())
        .collect();

    // Commit the new snapshot FIRST so an interruption never leaves today without a backup
    let snap = create_snapshot_at(
        app_dir,
        db_path,
        backup_dir,
        "auto_stable",
        trigger_note,
        cfg,
    )?;

    // Replace earlier auto snapshot(s) from the same day and reclaim orphaned blobs
    if !older_today_auto_dirs.is_empty() {
        let _guard = BACKUP_OP_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let mut removed = false;
        for old_dir in older_today_auto_dirs {
            if fs::remove_dir_all(&old_dir).is_ok() {
                removed = true;
            }
        }
        if removed {
            gc_unreferenced_blobs(backup_dir);
        }
    }

    Ok(Some(snap))
}

/// Invoked by the background stability coordinator (both local-only and cloud-converged)
/// and on graceful app exit (`bypass_cooldown = true`).
pub fn run_stable_auto_backup_if_changed(
    trigger_note: &str,
    bypass_cooldown: bool,
) -> Result<Option<BackupSnapshotSummary>, String> {
    if !app_db::is_key_installed() {
        return Ok(None);
    }
    let app_dir = app_db::app_dir()?;
    let db_path = app_db::default_db_path()?;
    if !db_path.exists() {
        return Ok(None);
    }
    let mut cfg = load_config_at(&app_dir);
    if !cfg.auto_enabled {
        return Ok(None);
    }
    let backup_dir = resolve_backup_dir(&app_dir, &cfg);
    let res = run_stable_auto_backup_if_changed_at(
        &app_dir,
        &db_path,
        &backup_dir,
        &cfg,
        trigger_note,
        bypass_cooldown,
    )?;
    if let Some(ref snap) = res {
        cfg.last_auto_backup_at = Some(snap.created_at);
        let _ = save_config_at(&app_dir, &cfg);
    }
    Ok(res)
}

pub fn delete_legacy_bin(filename: &str) -> Result<(), String> {
    if !is_safe_single_name(filename) || !filename.ends_with(".bin") {
        return Err(crate::tr!(
            "无效的旧版备份文件名",
            "無效的舊版備份檔案名稱",
            "Invalid legacy backup filename"
        )
        .to_string());
    }
    let app_dir = app_db::app_dir()?;
    let out_dir = global_variable::get("PATH_DATA_OUTPUT")
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| app_dir.join("output"));
    let target = out_dir.join(filename);
    if !target.is_file() {
        return Err(crate::tr!(
            "旧版备份文件不存在",
            "舊版備份檔案不存在",
            "Legacy backup file does not exist"
        )
        .to_string());
    }
    fs::remove_file(&target).map_err(|e| {
        crate::tr_fmt!(
            "删除旧版备份文件失败: {}",
            "刪除舊版備份檔案失敗: {}",
            "Failed to delete legacy backup file: {}",
            e
        )
    })?;
    Ok(())
}

pub fn open_backup_dir_in_finder() -> Result<String, String> {
    let app_dir = app_db::app_dir()?;
    let cfg = load_config_at(&app_dir);
    let dir = resolve_backup_dir(&app_dir, &cfg);
    fs::create_dir_all(&dir).map_err(|e| {
        crate::tr_fmt!(
            "创建备份目录失败: {}",
            "建立備份目錄失敗: {}",
            "Failed to create backup directory: {}",
            e
        )
    })?;
    std::process::Command::new("open")
        .arg(&dir)
        .spawn()
        .map_err(|e| {
            crate::tr_fmt!(
                "打开 Finder 失败: {}",
                "開啟 Finder 失敗: {}",
                "Failed to open Finder: {}",
                e
            )
        })?;
    Ok(dir.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn make_test_env() -> (PathBuf, PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!("racoon-backup-test-{}", uuid::Uuid::new_v4()));
        let app_dir = root.join("app");
        let backup_dir = root.join("backups");
        fs::create_dir_all(app_dir.join("note_assets")).unwrap();
        fs::create_dir_all(app_dir.join("whiteboard_assets")).unwrap();
        fs::create_dir_all(&backup_dir).unwrap();

        let db_path = app_dir.join("database.sqlite3");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE note (id INTEGER PRIMARY KEY, title TEXT, content TEXT, is_delete INTEGER DEFAULT 0, update_date INTEGER DEFAULT 1000);
             CREATE TABLE whiteboard (id TEXT PRIMARY KEY, title TEXT, doc_json TEXT DEFAULT '{}', updated_at INTEGER DEFAULT 1000);
             CREATE TABLE bookmark_spaces (id TEXT PRIMARY KEY, name TEXT, updated_at INTEGER DEFAULT 1000);
             CREATE TABLE bookmark_categories (id TEXT PRIMARY KEY, name TEXT, updated_at INTEGER DEFAULT 1000);
             CREATE TABLE bookmark_items (id TEXT PRIMARY KEY, title TEXT, url TEXT DEFAULT '', note TEXT DEFAULT '', updated_at INTEGER DEFAULT 1000);
             INSERT INTO note (title, content, is_delete, update_date) VALUES ('架构设计', '核心正文内容', 0, 1000), ('回收站', '已删', 1, 1000);
             INSERT INTO whiteboard (id, title, doc_json, updated_at) VALUES ('wb-1', '主白板', '{\"nodes\":1}', 1000);
             INSERT INTO bookmark_spaces (id, name, updated_at) VALUES ('sp-1', '默认', 1000);
             INSERT INTO bookmark_items (id, title, url, note, updated_at) VALUES ('bm-1', 'GitHub', 'https://github.com', '', 1000), ('bm-2', 'Cloudflare', 'https://cloudflare.com', '', 1000);",
        )
        .unwrap();

        let vault_path = app_dir.join("vault.sqlite3");
        let vconn = Connection::open(&vault_path).unwrap();
        vconn
            .execute_batch(
                "CREATE TABLE vault_item (id TEXT PRIMARY KEY, updated_at INTEGER DEFAULT 1000, deleted_at INTEGER, ciphertext BLOB DEFAULT x'0102');
                 INSERT INTO vault_item (id, updated_at, deleted_at) VALUES ('v1', 1000, NULL), ('v2', 1000, NULL), ('v3', 1000, 12345);",
            )
            .unwrap();

        fs::write(app_dir.join("note_assets/img1.rcne"), b"ENCRYPTED_NOTE_IMG_1").unwrap();
        fs::write(app_dir.join("whiteboard_assets/wb1.rcne"), b"ENCRYPTED_WB_IMG_1").unwrap();
        fs::write(app_dir.join("quick_sticky_shortcut.json"), b"{\"shortcut\":\"Alt+Space\"}").unwrap();

        (root, app_dir, db_path)
    }

    #[test]
    fn full_backup_dedup_verify_restore_and_bundle_round_trip() {
        let (root, app_dir, db_path) = make_test_env();
        let backup_dir = root.join("backups");
        let cfg = BackupConfig::default();

        // 1. Create first snapshot
        let s1 = create_snapshot_at(&app_dir, &db_path, &backup_dir, "manual", "初始完整快照", &cfg).unwrap();
        assert_eq!(s1.stats.note_count, 1);
        assert_eq!(s1.stats.whiteboard_count, 1);
        assert_eq!(s1.stats.bookmark_count, 2);
        assert_eq!(s1.stats.vault_item_count, 2);
        assert_eq!(s1.stats.note_asset_count, 1);
        assert_eq!(s1.stats.whiteboard_asset_count, 1);
        assert!(s1.has_vault);

        // Verify snapshot passes
        let vr = verify_snapshot_at(&backup_dir, &s1.id).unwrap();
        assert!(vr.ok);
        assert_eq!(vr.checked_blobs, 2);

        // 2. Create second snapshot without changing assets -> blobs deduplicated (still 2 blobs)
        let s2 = create_snapshot_at(&app_dir, &db_path, &backup_dir, "manual", "第二次快照", &cfg).unwrap();
        let ov = get_overview_at(&app_dir, &db_path);
        assert_eq!(ov.live_stats.note_count, 1);
        let (blob_cnt, _) = dir_files_stats(&backup_dir.join("blobs"));
        assert_eq!(blob_cnt, 2, "unchanged assets must be deduplicated");

        // 3. Export portable .racoonbak bundle and import into a fresh backup dir
        let bundle_path = root.join("portable.racoonbak");
        let exp = export_snapshot_bundle_at(&backup_dir, &s1.id, &bundle_path).unwrap();
        assert!(exp.ok);
        assert_eq!(exp.file_count, 5); // db + vault + 1 extra + 1 note asset + 1 wb asset

        let backup_dir_2 = root.join("backups_imported");
        let imp = import_snapshot_bundle_at(&backup_dir_2, &bundle_path).unwrap();
        assert_eq!(imp.kind, "imported");
        assert_eq!(imp.stats.bookmark_count, 2);

        // Tampered bundle must fail import
        let mut bad_bytes = fs::read(&bundle_path).unwrap();
        let mid = bad_bytes.len() - 40;
        bad_bytes[mid] ^= 0xFF;
        let bad_bundle = root.join("tampered.racoonbak");
        fs::write(&bad_bundle, &bad_bytes).unwrap();
        assert!(import_snapshot_bundle_at(&backup_dir_2, &bad_bundle).is_err());

        // 4. Simulate disaster: wipe live note, bookmark, vault, and assets
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute("DELETE FROM note", []).unwrap();
            conn.execute("DELETE FROM bookmark_items", []).unwrap();
        }
        fs::remove_file(app_dir.join("note_assets/img1.rcne")).unwrap();
        fs::write(app_dir.join("note_assets/junk.rcne"), b"JUNK").unwrap();

        // 5. Restore from s1 (auto-creates a pre_restore safety snapshot too!)
        let rep = restore_snapshot_at(&app_dir, &db_path, &backup_dir, &s1.id, true).unwrap();
        assert!(rep.ok);
        assert!(rep.safety_backup_id.is_some());
        assert_eq!(rep.restored_assets, 2);

        // Confirm live data is completely back and junk asset is gone
        let restored_stats = collect_live_stats_at(&app_dir, &db_path);
        assert_eq!(restored_stats.note_count, 1);
        assert_eq!(restored_stats.bookmark_count, 2);
        assert_eq!(restored_stats.vault_item_count, 2);
        assert_eq!(
            fs::read(app_dir.join("note_assets/img1.rcne")).unwrap(),
            b"ENCRYPTED_NOTE_IMG_1"
        );
        assert!(!app_dir.join("note_assets/junk.rcne").exists());

        // 6. Delete snapshots and verify blob GC reclaims unreferenced blobs
        delete_snapshot_at(&backup_dir, &s1.id).unwrap();
        delete_snapshot_at(&backup_dir, &s2.id).unwrap();
        if let Some(sb) = rep.safety_backup_id {
            delete_snapshot_at(&backup_dir, &sb).unwrap();
        }
        let (blob_cnt_after, _) = dir_files_stats(&backup_dir.join("blobs"));
        assert_eq!(blob_cnt_after, 0, "GC must remove all orphaned blobs");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn gfs_retention_keeps_recent_ten_plus_weekly_monthly_for_low_frequency_users() {
        let cfg = BackupConfig {
            auto_enabled: true,
            custom_dir: None,
            keep_daily: 7,
            keep_weekly: 2,
            keep_monthly: 2,
            last_auto_backup_at: None,
        };
        let mk = |id: &str, kind: &str, y: i32, m: u32, d: u32| BackupManifest {
            id: id.to_string(),
            kind: kind.to_string(),
            created_at: Local.with_ymd_and_hms(y, m, d, 10, 0, 0).unwrap().timestamp_millis() as u64,
            ..Default::default()
        };
        // 12 auto snapshots spread across several months (simulating low-frequency home PC)
        let list = vec![
            mk("a1", "auto_stable", 2026, 12, 20),
            mk("a2", "auto_stable", 2026, 12, 18),
            mk("a3", "auto_stable", 2026, 12, 15),
            mk("a4", "auto_stable", 2026, 12, 12),
            mk("a5", "auto_stable", 2026, 12, 10),
            mk("a6", "auto_stable", 2026, 12, 8),
            mk("a7", "auto_stable", 2026, 12, 6),
            mk("a8", "auto_stable", 2026, 12, 4),
            mk("a9", "auto_stable", 2026, 12, 2),
            mk("a10", "auto_stable", 2026, 12, 1),
            mk("old_same_month", "auto_stable", 2026, 11, 20), // kept as 2nd monthly anchor
            mk("very_old", "auto_stable", 2026, 9, 10),        // 3rd month -> pruned
            mk("man1", "manual", 2025, 1, 1),
        ];
        let (keep, _) = compute_gfs_retention(&list, &cfg);
        for i in 1..=10 {
            assert!(keep.contains(&format!("a{i}")), "must keep recent 10 distinct auto snapshots");
        }
        assert!(keep.contains("old_same_month"), "must keep 2nd monthly anchor");
        assert!(!keep.contains("very_old"), "must prune beyond monthly retention");
    }

    #[test]
    fn stable_auto_backup_skips_unchanged_and_captures_changes_with_cooldown() {
        let (root, app_dir, db_path) = make_test_env();
        let backup_dir = root.join("backups");
        let cfg = BackupConfig::default();

        // First stable check -> creates initial auto_stable snapshot
        let first = run_stable_auto_backup_if_changed_at(
            &app_dir,
            &db_path,
            &backup_dir,
            &cfg,
            "本地稳定自动快照",
            false,
        )
        .unwrap();
        assert!(first.is_some());

        // Second check with ZERO data changes -> skips even if bypass_cooldown is true!
        let unchanged = run_stable_auto_backup_if_changed_at(
            &app_dir,
            &db_path,
            &backup_dir,
            &cfg,
            "退出前自动补备",
            true,
        )
        .unwrap();
        assert!(unchanged.is_none(), "must NOT create duplicate backup when nothing changed");

        // Modify a note -> routine check respects 30-min cooldown, exit hook (bypass_cooldown=true) captures it!
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute(
                "UPDATE note SET content = '修改后的最新内容', update_date = 2000 WHERE id = 1",
                [],
            )
            .unwrap();
        }
        let cooled = run_stable_auto_backup_if_changed_at(
            &app_dir,
            &db_path,
            &backup_dir,
            &cfg,
            "本地稳定自动快照",
            false,
        )
        .unwrap();
        assert!(cooled.is_none(), "routine auto backup must respect cooldown");

        let on_exit = run_stable_auto_backup_if_changed_at(
            &app_dir,
            &db_path,
            &backup_dir,
            &cfg,
            "退出前自动补备",
            true,
        )
        .unwrap();
        assert!(on_exit.is_some(), "exit backup must capture pending changes immediately");

        // Same-day auto update must replace today's earlier auto snapshot (strictly 1 auto snapshot for today!)
        let snaps_after = load_all_manifests(&backup_dir);
        let auto_count = snaps_after
            .iter()
            .filter(|(_, m)| m.kind == "auto_stable" || m.kind == "auto_daily")
            .count();
        assert_eq!(auto_count, 1, "same-day auto backup must update in-place to keep at most 1 per day");

        // Manual backup on unchanged data must NOT create a duplicate and must notify the user!
        let dup_manual =
            create_manual_snapshot_dedup_at(&app_dir, &db_path, &backup_dir, "", &cfg).unwrap();
        assert!(!dup_manual.created, "manual backup must skip when identical backup already exists");
        assert!(dup_manual.message.contains("相同"));
        assert_eq!(load_all_manifests(&backup_dir).len(), 1);

        let _ = fs::remove_dir_all(&root);
    }
}
