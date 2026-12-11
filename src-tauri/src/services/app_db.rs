use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hmac::{Hmac, Mac};
use lazy_static::lazy_static;
use rand::rngs::OsRng;
use rand::RngCore;
use rusqlite::Connection;
use sha2::Sha256;
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use zeroize::Zeroizing;

use crate::config::global_variable;

type HmacSha256 = Hmac<Sha256>;

const SQLITE_PLAINTEXT_HEADER: &[u8; 16] = b"SQLite format 3\0";
const ASSET_MAGIC: &[u8; 4] = b"RCNE";
const ASSET_VERSION: u8 = 1;
const ASSET_NONCE_LEN: usize = 24;
const ASSET_HEADER_LEN: usize = 4 + 1 + ASSET_NONCE_LEN;
const ASSET_TAG_LEN: usize = 16;
const ASSET_AAD: &[u8] = b"racoon-asset-v1";

struct AppKeyPair {
    db_key: Zeroizing<[u8; 32]>,
    asset_key: Zeroizing<[u8; 32]>,
}

lazy_static! {
    static ref APP_KEYS: Mutex<Option<AppKeyPair>> = Mutex::new(None);
    static ref MIGRATION_LOCK: Mutex<()> = Mutex::new(());
}

fn derive_subkey(master_key: &[u8; 32], domain: &[u8]) -> Zeroizing<[u8; 32]> {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(master_key)
        .expect("HMAC-SHA256 accepts any key length");
    mac.update(domain);
    let result = mac.finalize().into_bytes();
    let mut out = Zeroizing::new([0u8; 32]);
    out.copy_from_slice(&result[..32]);
    out
}

/// Install domain-separated app database & asset subkeys derived from the unlocked Vault master key.
pub fn install_master_key(master_key: &[u8; 32]) {
    let pair = AppKeyPair {
        db_key: derive_subkey(master_key, b"racoon-app-sqlcipher-v1"),
        asset_key: derive_subkey(master_key, b"racoon-app-assets-v1"),
    };
    let mut guard = APP_KEYS.lock().unwrap_or_else(|p| p.into_inner());
    *guard = Some(pair);
}

/// Zeroize and drop all app subkeys immediately on lock or exit.
pub fn clear_master_key() {
    let mut guard = APP_KEYS.lock().unwrap_or_else(|p| p.into_inner());
    *guard = None;
    crate::model::note_store::clear_asset_caches();
    crate::services::pdf_render::clear_caches();
}

pub fn is_key_installed() -> bool {
    APP_KEYS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .is_some()
}

pub fn current_db_key_hex() -> Option<Zeroizing<String>> {
    let guard = APP_KEYS.lock().unwrap_or_else(|p| p.into_inner());
    guard.as_ref().map(|p| Zeroizing::new(hex::encode(&*p.db_key)))
}

pub fn current_asset_key() -> Option<Zeroizing<[u8; 32]>> {
    let guard = APP_KEYS.lock().unwrap_or_else(|p| p.into_inner());
    guard.as_ref().map(|p| p.asset_key.clone())
}

pub fn app_dir() -> Result<PathBuf, String> {
    global_variable::get("PATH_APP_DIR")
        .filter(|p| !p.trim().is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| "PATH_APP_DIR 未初始化".to_string())
}

pub fn default_db_path() -> Result<PathBuf, String> {
    if let Some(p) = global_variable::get("PATH_DB_SAVE_PATH").filter(|p| !p.trim().is_empty()) {
        return Ok(PathBuf::from(p));
    }
    Ok(app_dir()?.join("database.sqlite3"))
}

pub fn note_assets_dir() -> Result<PathBuf, String> {
    Ok(app_dir()?.join("note_assets"))
}

pub fn note_thumbs_dir() -> Result<PathBuf, String> {
    Ok(app_dir()?.join("note_thumbs"))
}

pub fn whiteboard_assets_dir() -> Result<PathBuf, String> {
    Ok(app_dir()?.join("whiteboard_assets"))
}

pub fn migrations_backup_dir() -> Result<PathBuf, String> {
    Ok(app_dir()?.join("migrations_backup"))
}

fn is_app_managed_db(db_path: &Path) -> bool {
    default_db_path()
        .map(|default| default == db_path)
        .unwrap_or(false)
}

fn is_app_managed_asset_dir(dir: &Path) -> bool {
    note_assets_dir().map(|d| d == dir).unwrap_or(false)
        || note_thumbs_dir().map(|d| d == dir).unwrap_or(false)
        || whiteboard_assets_dir().map(|d| d == dir).unwrap_or(false)
}

fn validate_raw_hex_key(key_hex: &str) -> Result<(), String> {
    if key_hex.len() != 64 || !key_hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("数据库密钥格式无效".to_string());
    }
    Ok(())
}

fn apply_sqlcipher_key(conn: &Connection, key_hex: &str) -> Result<(), String> {
    validate_raw_hex_key(key_hex)?;
    conn.execute_batch(&format!("PRAGMA key = \"x'{}'\";", key_hex))
        .map_err(|e| format!("设置数据库密钥失败: {}", e))?;
    // Verify the key can actually read the database header/schema (empty new DB returns 0).
    let _: i64 = conn
        .query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0))
        .map_err(|e| format!("数据库密钥校验失败: {}", e))?;
    Ok(())
}

/// Open a SQLCipher-encrypted database at an explicit path with a raw 64-hex-char key.
pub fn open_encrypted_db_at(db_path: &Path, key_hex: &str) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建数据目录失败: {}", e))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("打开数据库失败: {}", e))?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    apply_sqlcipher_key(&conn, key_hex)?;
    let _ = conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    Ok(conn)
}

/// Central SQLite opener for `database.sqlite3`.
/// Applies SQLCipher encryption transparently using the unlocked app master subkey.
pub fn open_app_db() -> Result<Connection, String> {
    let path = default_db_path()?;
    open_app_db_at(&path)
}

/// Opens `db_path`. When `db_path` is the app's real `database.sqlite3`, requires the app to be
/// unlocked and applies the SQLCipher key. When tests pass isolated temp DB paths, opens directly
/// so parallel unit tests stay isolated from global unlock state.
pub fn open_app_db_at(db_path: &Path) -> Result<Connection, String> {
    if is_app_managed_db(db_path) {
        let key_hex = current_db_key_hex()
            .ok_or_else(|| "应用已锁定，请先解锁后再访问数据".to_string())?;
        return open_encrypted_db_at(db_path, &key_hex);
    }

    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建数据目录失败: {}", e))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("打开数据库失败: {}", e))?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    let _ = conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    Ok(conn)
}

// ==================== Asset AEAD Encryption (XChaCha20-Poly1305) ====================

pub fn is_encrypted_asset_bytes(data: &[u8]) -> bool {
    data.len() >= ASSET_HEADER_LEN + ASSET_TAG_LEN
        && &data[..4] == ASSET_MAGIC
        && data[4] == ASSET_VERSION
}

pub fn encrypt_asset_bytes_with_key(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = XChaCha20Poly1305::new(key.as_slice().into());
    let mut nonce_bytes = [0u8; ASSET_NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            XNonce::from_slice(&nonce_bytes),
            Payload {
                msg: plaintext,
                aad: ASSET_AAD,
            },
        )
        .map_err(|_| "附件加密失败".to_string())?;

    let mut out = Vec::with_capacity(ASSET_HEADER_LEN + ciphertext.len());
    out.extend_from_slice(ASSET_MAGIC);
    out.push(ASSET_VERSION);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_asset_bytes_with_key(key: &[u8; 32], data: &[u8]) -> Result<Vec<u8>, String> {
    if !is_encrypted_asset_bytes(data) {
        return Err("无效的加密附件格式".to_string());
    }
    let cipher = XChaCha20Poly1305::new(key.as_slice().into());
    let nonce = XNonce::from_slice(&data[5..5 + ASSET_NONCE_LEN]);
    let ciphertext = &data[ASSET_HEADER_LEN..];
    cipher
        .decrypt(
            nonce,
            Payload {
                msg: ciphertext,
                aad: ASSET_AAD,
            },
        )
        .map_err(|_| "附件解密失败：密钥不匹配或文件已损坏".to_string())
}

pub fn sanitize_asset_filename(name: &str) -> Result<String, String> {
    let clean: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if clean.is_empty() || clean.starts_with('.') || clean.contains("..") {
        return Err("非法附件文件名".to_string());
    }
    Ok(clean)
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建附件目录失败: {}", e))?;
    }
    let file_name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("asset");
    let tmp = target.with_file_name(format!(".{}.{}.tmp", file_name, uuid::Uuid::new_v4()));
    fs::write(&tmp, bytes).map_err(|e| format!("写入附件临时文件失败: {}", e))?;
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("落盘附件文件失败: {}", e)
    })
}

/// Write asset bytes into `dir/<file_name>`.
/// Encrypts transparently with XChaCha20-Poly1305 when writing into app-managed asset dirs.
pub fn write_asset_bytes(dir: &Path, file_name: &str, bytes: &[u8]) -> Result<(), String> {
    let clean = sanitize_asset_filename(file_name)?;
    let target = dir.join(&clean);
    if is_app_managed_asset_dir(dir) {
        let key = current_asset_key()
            .ok_or_else(|| "应用已锁定，请先解锁后再保存附件".to_string())?;
        let encrypted = encrypt_asset_bytes_with_key(&key, bytes)?;
        return write_atomic(&target, &encrypted);
    }
    write_atomic(&target, bytes)
}

/// Read asset bytes from `dir/<file_name>`.
/// Decrypts transparently when reading from app-managed asset dirs.
pub fn read_asset_bytes(dir: &Path, file_name: &str) -> Result<Vec<u8>, String> {
    let clean = sanitize_asset_filename(file_name)?;
    let target = dir.join(&clean);
    let raw = fs::read(&target).map_err(|e| format!("读取附件文件失败: {}", e))?;
    if is_app_managed_asset_dir(dir) {
        let key = current_asset_key()
            .ok_or_else(|| "应用已锁定，请先解锁后再读取附件".to_string())?;
        if is_encrypted_asset_bytes(&raw) {
            return decrypt_asset_bytes_with_key(&key, &raw);
        }
        // Fallback if a legacy file hasn't been encrypted yet.
        return Ok(raw);
    }
    Ok(raw)
}

pub fn asset_exists(dir: &Path, file_name: &str) -> bool {
    sanitize_asset_filename(file_name)
        .map(|clean| dir.join(clean).exists())
        .unwrap_or(false)
}

pub fn delete_asset_file(dir: &Path, file_name: &str) {
    if let Ok(clean) = sanitize_asset_filename(file_name) {
        let _ = fs::remove_file(dir.join(clean));
    }
}

// ==================== Atomic Plaintext -> SQLCipher & Asset Migration ====================

pub fn is_plaintext_sqlite_file(db_path: &Path) -> Result<bool, String> {
    if !db_path.exists() {
        return Ok(false);
    }
    let meta = fs::metadata(db_path).map_err(|e| format!("读取数据库元信息失败: {}", e))?;
    if meta.len() < SQLITE_PLAINTEXT_HEADER.len() as u64 {
        return Ok(false);
    }
    let mut f = fs::File::open(db_path).map_err(|e| format!("打开数据库文件失败: {}", e))?;
    let mut buf = [0u8; 16];
    f.read_exact(&mut buf)
        .map_err(|e| format!("读取数据库头部失败: {}", e))?;
    Ok(&buf == SQLITE_PLAINTEXT_HEADER)
}

fn collect_table_row_counts(conn: &Connection) -> Result<BTreeMap<String, i64>, String> {
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC")
        .map_err(|e| format!("读取表列表失败: {}", e))?;
    let table_names: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("遍历表列表失败: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    let mut counts = BTreeMap::new();
    for table in table_names {
        let quoted = table.replace('"', "\"\"");
        let sql = format!("SELECT COUNT(*) FROM \"{}\"", quoted);
        let cnt: i64 = conn
            .query_row(&sql, [], |r| r.get(0))
            .map_err(|e| format!("统计表 {} 行数失败: {}", table, e))?;
        counts.insert(table, cnt);
    }
    Ok(counts)
}

pub fn remove_sqlite_sidecars(db_path: &Path) {
    let base = db_path.to_string_lossy();
    let _ = fs::remove_file(format!("{}-wal", base));
    let _ = fs::remove_file(format!("{}-shm", base));
}

/// Migrate a plaintext `database.sqlite3` to SQLCipher 4 in place with:
/// 1. WAL checkpoint
/// 2. Encrypted safety backup (`migrations_backup/pre_sqlcipher_<ts>.sqlite3.enc`) — zero plaintext left behind
/// 3. `sqlcipher_export` into a temporary file
/// 4. Full verification (header is not plaintext + every table row count matches + `PRAGMA integrity_check`)
/// 5. Atomic rename + cleanup of old plaintext WAL/SHM sidecars
pub fn migrate_db_to_sqlcipher_at(
    db_path: &Path,
    backup_dir: &Path,
    db_key_hex: &str,
    asset_key: &[u8; 32],
) -> Result<bool, String> {
    validate_raw_hex_key(db_key_hex)?;

    if !db_path.exists() {
        return Ok(false);
    }
    let meta = fs::metadata(db_path).map_err(|e| format!("读取数据库元信息失败: {}", e))?;
    if meta.len() == 0 {
        return Ok(false);
    }

    if !is_plaintext_sqlite_file(db_path)? {
        // Already encrypted — verify it opens cleanly with our derived key.
        let conn = open_encrypted_db_at(db_path, db_key_hex)?;
        drop(conn);
        return Ok(false);
    }

    // 1. Open plaintext DB, fold WAL into main DB file, and record table counts.
    let expected_counts = {
        let plain = Connection::open(db_path)
            .map_err(|e| format!("打开旧版明文数据库失败: {}", e))?;
        let _ = plain.busy_timeout(std::time::Duration::from_secs(10));
        let _ = plain.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        collect_table_row_counts(&plain)?
    };

    // 2. Write an AEAD-encrypted safety backup (so rollback is possible while leaving zero plaintext on disk).
    fs::create_dir_all(backup_dir).map_err(|e| format!("创建迁移备份目录失败: {}", e))?;
    let raw_plain_db = fs::read(db_path).map_err(|e| format!("读取旧版数据库备份失败: {}", e))?;
    let encrypted_backup = encrypt_asset_bytes_with_key(asset_key, &raw_plain_db)?;
    // Quick sanity check that the encrypted backup decrypts cleanly before touching original DB.
    let check_plain = decrypt_asset_bytes_with_key(asset_key, &encrypted_backup)?;
    if check_plain.len() != raw_plain_db.len() {
        return Err("加密备份校验失败，已中止迁移".to_string());
    }
    drop(check_plain);
    drop(raw_plain_db);
    let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let backup_path = backup_dir.join(format!("pre_sqlcipher_{}.sqlite3.enc", ts));
    write_atomic(&backup_path, &encrypted_backup)?;

    // 3. Export plaintext DB -> temp SQLCipher encrypted DB.
    let tmp_enc_path = db_path.with_file_name(format!(
        ".database.sqlcipher.{}.tmp",
        uuid::Uuid::new_v4()
    ));
    let _ = fs::remove_file(&tmp_enc_path);
    remove_sqlite_sidecars(&tmp_enc_path);

    let export_result = (|| -> Result<(), String> {
        let plain = Connection::open(db_path)
            .map_err(|e| format!("重开明文数据库进行加密导出失败: {}", e))?;
        let _ = plain.busy_timeout(std::time::Duration::from_secs(10));
        let escaped_tmp = tmp_enc_path.to_string_lossy().replace('\'', "''");
        let attach_sql = format!(
            "ATTACH DATABASE '{}' AS encrypted KEY \"x'{}'\";",
            escaped_tmp, db_key_hex
        );
        plain
            .execute_batch(&attach_sql)
            .map_err(|e| format!("附加加密目标库失败: {}", e))?;
        plain
            .query_row("SELECT sqlcipher_export('encrypted')", [], |_| Ok(()))
            .map_err(|e| format!("执行 sqlcipher_export 失败: {}", e))?;
        plain
            .execute_batch("DETACH DATABASE encrypted;")
            .map_err(|e| format!("分离加密目标库失败: {}", e))?;
        Ok(())
    })();

    if let Err(err) = export_result {
        let _ = fs::remove_file(&tmp_enc_path);
        remove_sqlite_sidecars(&tmp_enc_path);
        return Err(err);
    }

    // 4. Verify the exported SQLCipher DB before replacing the original.
    let verify_result = (|| -> Result<(), String> {
        if is_plaintext_sqlite_file(&tmp_enc_path)? {
            return Err("导出后的数据库仍为明文格式，已中止替换".to_string());
        }
        let enc_conn = open_encrypted_db_at(&tmp_enc_path, db_key_hex)?;
        let integrity: String = enc_conn
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(|e| format!("加密数据库完整性校验失败: {}", e))?;
        if integrity != "ok" {
            return Err(format!("加密数据库完整性校验异常: {}", integrity));
        }
        let actual_counts = collect_table_row_counts(&enc_conn)?;
        if actual_counts != expected_counts {
            return Err(format!(
                "加密数据库表行数校验不一致（原 {:?}，新 {:?}），已中止替换",
                expected_counts, actual_counts
            ));
        }
        let _ = enc_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        Ok(())
    })();

    if let Err(err) = verify_result {
        let _ = fs::remove_file(&tmp_enc_path);
        remove_sqlite_sidecars(&tmp_enc_path);
        return Err(err);
    }
    remove_sqlite_sidecars(&tmp_enc_path);

    // 5. Atomic swap over `database.sqlite3` and purge old plaintext WAL/SHM files.
    fs::rename(&tmp_enc_path, db_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_enc_path);
        format!("原子替换加密数据库失败: {}", e)
    })?;
    remove_sqlite_sidecars(db_path);

    Ok(true)
}

/// Encrypt all remaining plaintext files inside an asset directory (`whiteboard_assets/` or `note_assets/`).
pub fn encrypt_assets_dir_at(dir: &Path, asset_key: &[u8; 32]) -> Result<usize, String> {
    if !dir.exists() {
        return Ok(0);
    }
    let entries = fs::read_dir(dir).map_err(|e| format!("扫描附件目录失败: {}", e))?;
    let mut migrated = 0usize;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name.ends_with(".tmp") {
            continue;
        }
        let raw = fs::read(&path).map_err(|e| format!("读取待加密附件 {} 失败: {}", name, e))?;
        if is_encrypted_asset_bytes(&raw) {
            continue;
        }
        let encrypted = encrypt_asset_bytes_with_key(asset_key, &raw)?;
        let verify = decrypt_asset_bytes_with_key(asset_key, &encrypted)?;
        if verify != raw {
            return Err(format!("附件 {} 加密校验不一致", name));
        }
        write_atomic(&path, &encrypted)?;
        migrated += 1;
    }
    Ok(migrated)
}

/// Encrypt any leftover plaintext `.sqlite3` backup files in `migrations_backup/` into `.sqlite3.enc`
/// and remove the plaintext originals so no unencrypted DB copy remains on disk.
pub fn encrypt_plaintext_backups_at(backup_dir: &Path, asset_key: &[u8; 32]) -> Result<usize, String> {
    if !backup_dir.exists() {
        return Ok(0);
    }
    let entries = fs::read_dir(backup_dir).map_err(|e| format!("扫描备份目录失败: {}", e))?;
    let mut converted = 0usize;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') || !name.ends_with(".sqlite3") {
            continue;
        }
        let raw = fs::read(&path).map_err(|e| format!("读取明文备份 {} 失败: {}", name, e))?;
        let encrypted = encrypt_asset_bytes_with_key(asset_key, &raw)?;
        let enc_path = backup_dir.join(format!("{}.enc", name));
        write_atomic(&enc_path, &encrypted)?;
        let _ = fs::remove_file(&path);
        converted += 1;
    }
    Ok(converted)
}

/// Ensures the real app storage (`database.sqlite3`, `whiteboard_assets/`, `note_assets/`,
/// and `migrations_backup/`) is fully encrypted under the currently installed unlock keys.
/// Idempotent and thread-safe; invoked immediately after unlocking or setting up the master password.
pub fn ensure_encrypted_storage_migrated() -> Result<(), String> {
    let _guard = MIGRATION_LOCK.lock().unwrap_or_else(|p| p.into_inner());

    let Ok(db_path) = default_db_path() else {
        return Ok(());
    };
    let Ok(backup_dir) = migrations_backup_dir() else {
        return Ok(());
    };
    let Some(db_key_hex) = current_db_key_hex() else {
        return Err("应用尚未解锁，无法执行加密迁移".to_string());
    };
    let Some(asset_key) = current_asset_key() else {
        return Err("应用尚未解锁，无法执行附件加密迁移".to_string());
    };

    migrate_db_to_sqlcipher_at(&db_path, &backup_dir, &db_key_hex, &asset_key)?;
    if let Ok(wb_dir) = whiteboard_assets_dir() {
        encrypt_assets_dir_at(&wb_dir, &asset_key)?;
    }
    if let Ok(note_dir) = note_assets_dir() {
        encrypt_assets_dir_at(&note_dir, &asset_key)?;
    }
    encrypt_plaintext_backups_at(&backup_dir, &asset_key)?;
    Ok(())
}

/// Hot-snapshot `src_db` (SQLCipher encrypted or plaintext test DB) to `dest_db` cleanly
/// while the application is running (safe under WAL mode, guarantees encrypted output when
/// source is SQLCipher-encrypted).
pub fn snapshot_app_db_to(src_db: &Path, dest_db: &Path) -> Result<bool, String> {
    if !src_db.exists() {
        return Err(format!("主数据库不存在: {}", src_db.display()));
    }
    if let Some(parent) = dest_db.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建快照目录失败: {e}"))?;
    }
    let _ = fs::remove_file(dest_db);
    remove_sqlite_sidecars(dest_db);

    let is_plain = is_plaintext_sqlite_file(src_db)?;
    if !is_plain {
        let db_key_hex = current_db_key_hex()
            .ok_or_else(|| "应用尚未解锁，无法备份加密数据库".to_string())?;
        let conn = open_encrypted_db_at(src_db, &db_key_hex)?;
        let _ = conn.busy_timeout(std::time::Duration::from_secs(10));
        let escaped = dest_db.to_string_lossy().replace('\'', "''");
        let attach_sql = format!(
            "ATTACH DATABASE '{}' AS bk KEY \"x'{}'\";",
            escaped,
            &*db_key_hex
        );
        conn.execute_batch(&attach_sql)
            .map_err(|e| format!("附加备份目标数据库失败: {e}"))?;
        let export_res = conn.query_row("SELECT sqlcipher_export('bk')", [], |_| Ok(()));
        let _ = conn.execute_batch("DETACH DATABASE bk;");
        export_res.map_err(|e| format!("导出加密数据库快照失败: {e}"))?;
        remove_sqlite_sidecars(dest_db);
        if is_plaintext_sqlite_file(dest_db)? {
            let _ = fs::remove_file(dest_db);
            return Err("安全校验失败：数据库快照意外为明文，已中止备份".to_string());
        }
        Ok(true)
    } else {
        let conn = Connection::open(src_db).map_err(|e| format!("打开数据库失败: {e}"))?;
        let _ = conn.busy_timeout(std::time::Duration::from_secs(10));
        let dest_str = dest_db
            .to_str()
            .ok_or_else(|| "快照路径不是有效的 UTF-8".to_string())?;
        conn.execute("VACUUM INTO ?1", rusqlite::params![dest_str])
            .map_err(|e| format!("导出数据库快照失败: {e}"))?;
        remove_sqlite_sidecars(dest_db);
        Ok(false)
    }
}

/// Verifies a `database.sqlite3` snapshot file can be opened and passes `PRAGMA integrity_check`.
pub fn verify_app_db_snapshot(snapshot_db: &Path) -> Result<(), String> {
    if !snapshot_db.exists() {
        return Err("备份中缺少 database.sqlite3".to_string());
    }
    let is_plain = is_plaintext_sqlite_file(snapshot_db)?;
    let conn = if !is_plain {
        let db_key_hex = current_db_key_hex()
            .ok_or_else(|| "应用尚未解锁，无法校验加密数据库快照".to_string())?;
        open_encrypted_db_at(snapshot_db, &db_key_hex).map_err(|_| {
            "无法使用当前主密码打开该备份的加密数据库（可能是用另一套主密码创建的备份）".to_string()
        })?
    } else {
        Connection::open(snapshot_db).map_err(|e| format!("打开备份数据库失败: {e}"))?
    };
    let integrity: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| format!("数据库完整性校验失败: {e}"))?;
    if integrity != "ok" {
        return Err(format!("数据库完整性校验异常: {integrity}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;

    fn test_keys() -> (Zeroizing<String>, Zeroizing<[u8; 32]>) {
        let master = [0x42u8; 32];
        let db_key = derive_subkey(&master, b"racoon-app-sqlcipher-v1");
        let asset_key = derive_subkey(&master, b"racoon-app-assets-v1");
        (Zeroizing::new(hex::encode(&*db_key)), asset_key)
    }

    #[test]
    fn migrate_plaintext_db_to_sqlcipher_preserves_data_and_blocks_plain_open() {
        let root = std::env::temp_dir().join(format!("racoon-sqlcipher-mig-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let db_path = root.join("database.sqlite3");
        let backup_dir = root.join("migrations_backup");
        let (db_key_hex, asset_key) = test_keys();

        // Create a plaintext SQLite database with multiple tables + WAL mode.
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute_batch(
                "PRAGMA journal_mode = WAL;
                 CREATE TABLE note (id INTEGER PRIMARY KEY, title TEXT, content TEXT);
                 CREATE TABLE whiteboard (id TEXT PRIMARY KEY, doc_json TEXT);",
            )
            .unwrap();
            conn.execute(
                "INSERT INTO note (title, content) VALUES (?1, ?2)",
                params!["机密笔记", "这是绝对不能被其他 Agent 读到的正文内容"],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO whiteboard (id, doc_json) VALUES (?1, ?2)",
                params!["wb-1", "{\"nodes\":[{\"text\":\"架构图秘密\"}]}"],
            )
            .unwrap();
        }
        assert!(is_plaintext_sqlite_file(&db_path).unwrap());

        // Migrate to SQLCipher.
        let migrated = migrate_db_to_sqlcipher_at(&db_path, &backup_dir, &db_key_hex, &asset_key)
            .expect("migration should succeed");
        assert!(migrated);
        assert!(!is_plaintext_sqlite_file(&db_path).unwrap());

        // Raw file must NOT contain plaintext strings.
        let raw_bytes = fs::read(&db_path).unwrap();
        let raw_lossy = String::from_utf8_lossy(&raw_bytes);
        assert!(!raw_lossy.contains("机密笔记"));
        assert!(!raw_lossy.contains("架构图秘密"));

        // Opening WITHOUT key must fail.
        {
            let plain = Connection::open(&db_path).unwrap();
            let err = plain.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get::<_, i64>(0));
            assert!(err.is_err(), "plain open without SQLCipher key must fail");
        }

        // System sqlite3 CLI (what external tools / other AI agents use) must reject the file.
        if let Ok(out) = std::process::Command::new("sqlite3")
            .arg(&db_path)
            .arg("SELECT * FROM note;")
            .output()
        {
            assert!(!out.status.success(), "system sqlite3 must fail to open encrypted DB");
            let stderr = String::from_utf8_lossy(&out.stderr).to_lowercase();
            assert!(
                stderr.contains("not a database") || stderr.contains("encrypted"),
                "unexpected sqlite3 stderr: {stderr}"
            );
        }

        // Opening with WRONG key must fail.
        let wrong_hex = "ff".repeat(32);
        assert!(open_encrypted_db_at(&db_path, &wrong_hex).is_err());

        // Opening with RIGHT key must read all rows identically.
        {
            let enc = open_encrypted_db_at(&db_path, &db_key_hex).unwrap();
            let title: String = enc
                .query_row("SELECT title FROM note WHERE id = 1", [], |r| r.get(0))
                .unwrap();
            let doc: String = enc
                .query_row("SELECT doc_json FROM whiteboard WHERE id = 'wb-1'", [], |r| r.get(0))
                .unwrap();
            assert_eq!(title, "机密笔记");
            assert!(doc.contains("架构图秘密"));
        }

        // Encrypted safety backup must exist and have ZERO plaintext backups.
        let backups: Vec<PathBuf> = fs::read_dir(&backup_dir)
            .unwrap()
            .filter_map(|e| e.ok().map(|x| x.path()))
            .collect();
        assert_eq!(backups.len(), 1);
        assert!(backups[0].to_string_lossy().ends_with(".sqlite3.enc"));
        let backup_raw = fs::read(&backups[0]).unwrap();
        assert!(is_encrypted_asset_bytes(&backup_raw));
        let restored = decrypt_asset_bytes_with_key(&asset_key, &backup_raw).unwrap();
        assert_eq!(&restored[..16], SQLITE_PLAINTEXT_HEADER);

        // Second migration call must be idempotent (returns Ok(false)).
        let second = migrate_db_to_sqlcipher_at(&db_path, &backup_dir, &db_key_hex, &asset_key)
            .expect("idempotent re-run should succeed");
        assert!(!second);

        // Wrong key on already-encrypted DB must return Err without touching file.
        assert!(migrate_db_to_sqlcipher_at(&db_path, &backup_dir, &wrong_hex, &asset_key).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn encrypt_assets_dir_round_trip_and_tamper_detection() {
        let root = std::env::temp_dir().join(format!("racoon-asset-enc-{}", uuid::Uuid::new_v4()));
        let dir = root.join("whiteboard_assets");
        fs::create_dir_all(&dir).unwrap();
        let (_, asset_key) = test_keys();

        let original_png = b"\x89PNG\r\n\x1a\nFAKE_SECRET_SCREENSHOT_PAYLOAD_1234567890".to_vec();
        let asset_path = dir.join("abc123.png");
        fs::write(&asset_path, &original_png).unwrap();

        let count = encrypt_assets_dir_at(&dir, &asset_key).unwrap();
        assert_eq!(count, 1);

        let on_disk = fs::read(&asset_path).unwrap();
        assert!(is_encrypted_asset_bytes(&on_disk));
        assert!(!on_disk.windows(6).any(|w| w == b"SECRET"));

        // Re-running must skip already-encrypted files.
        assert_eq!(encrypt_assets_dir_at(&dir, &asset_key).unwrap(), 0);

        // Decrypt with right key matches byte-for-byte.
        let decrypted = decrypt_asset_bytes_with_key(&asset_key, &on_disk).unwrap();
        assert_eq!(decrypted, original_png);

        // Wrong key fails.
        let wrong_key = [0x99u8; 32];
        assert!(decrypt_asset_bytes_with_key(&wrong_key, &on_disk).is_err());

        // Tampered ciphertext fails Poly1305 verification.
        let mut tampered = on_disk.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0x01;
        assert!(decrypt_asset_bytes_with_key(&asset_key, &tampered).is_err());

        let _ = fs::remove_dir_all(&root);
    }
}
