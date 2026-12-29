pub mod audit;
pub mod browser_bridge;
pub mod clipboard;
pub mod crypto;
pub mod deepseek;
pub mod error;
pub mod generator;
pub(crate) mod import_text;
pub mod quick_fill;
pub mod state;
pub mod totp;
pub mod touch_id;
pub mod types;

#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use data_encoding::BASE64;
use rusqlite::Connection;
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

use crate::model::vault as store;
use crate::model::vault::{ItemRow, KeySlot, SLOT_PASSWORD, SLOT_RECOVERY, SLOT_TOUCH_ID};
use crypto::{KdfParams, Key};
use error::{VaultError, VaultResult};
use types::{
    AuditReport, FieldView, ItemDetail, ItemInput, ItemPayload, ItemSummary, LayoutEntry, PasswordHistoryEntry, Settings, TotpCode,
    MAX_HISTORY, PAYLOAD_VERSION,
};

const META_FORMAT_VERSION: &str = "format_version";
const META_VAULT_ID: &str = "vault_id";
const META_SETTINGS: &str = "settings";
const META_TOUCH_ID_STATE: &str = "touch_id_domain_state";
const PARALLEL_MIN_ITEMS: usize = 2_000;
// The Touch ID secret is 256 random bits, so the slot needs no password stretching; a minimal KDF keeps the slot format shared.
const TOUCH_ID_KDF: KdfParams = KdfParams { m_kib: 8, t: 1, p: 1 };
const FORMAT_VERSION: &str = "1";
const MIN_MASTER_PASSWORD_CHARS: usize = 12;
const MAX_TITLE_CHARS: usize = 200;
const MAX_TEXT_BYTES: usize = 64 * 1024;
const MAX_LIST_LEN: usize = 50;
const BACKUP_KEEP: usize = 10;
const MAX_CELL: i64 = 1_000_000;
const MAX_CANVAS_COORDINATE: f64 = 1_000_000_000.0;
const MAX_CANVAS_LAYER: i64 = 9_007_199_254_740_991;
const TEST_ID_PREFIX: &str = "test-";
const TEST_TAG: &str = "测试数据";
const MAX_TEST_ITEMS: usize = 100_000;
const TEST_BRANDS: [&str; 12] = ["GitHub", "Google", "Notion", "Slack", "Figma", "Stripe", "微信", "支付宝", "淘宝", "哔哩哔哩", "AWS", "Cloudflare"];
const BACKUP_PREFIX: &str = "vault-";
const BACKUP_SUFFIX: &str = ".sqlite3";

pub struct Session {
    key: Key,
    vault_id: String,
}

impl Session {
    pub(crate) fn raw_key(&self) -> &[u8; 32] {
        &self.key
    }

    #[cfg(test)]
    pub fn for_tests(key: Key) -> Self {
        Self { key, vault_id: "test".to_string() }
    }
}

fn has_slot(path: &Path, kind: &str) -> VaultResult<bool> {
    Ok(path.exists() && store::keyslot_get(&store::open(path)?, kind)?.is_some())
}

pub fn is_initialized(path: &Path) -> VaultResult<bool> {
    has_slot(path, SLOT_PASSWORD)
}

pub fn has_recovery(path: &Path) -> VaultResult<bool> {
    has_slot(path, SLOT_RECOVERY)
}

pub fn has_touch_id(path: &Path) -> VaultResult<bool> {
    has_slot(path, SLOT_TOUCH_ID)
}

pub fn vault_id(path: &Path) -> VaultResult<String> {
    store::meta_get(&open_existing(path)?, META_VAULT_ID)?.ok_or(VaultError::Corrupted)
}

pub fn enable_touch_id(conn: &Connection, session: &Session, secret: &[u8], domain_state: &[u8], now: u64) -> VaultResult<()> {
    write_slot(conn, &session.vault_id, SLOT_TOUCH_ID, secret, &session.key, TOUCH_ID_KDF, now)?;
    store::meta_set(conn, META_TOUCH_ID_STATE, &BASE64.encode(domain_state))
}

pub fn disable_touch_id(conn: &Connection) -> VaultResult<()> {
    store::keyslot_delete(conn, SLOT_TOUCH_ID)?;
    store::meta_delete(conn, META_TOUCH_ID_STATE)
}

/// `Ok(None)` means the enrolled fingerprints changed since Touch ID was turned on; the slot is then removed.
pub fn unlock_touch_id(path: &Path, secret: &[u8], domain_state: &[u8]) -> VaultResult<Option<Session>> {
    let conn = open_existing(path)?;
    if store::meta_get(&conn, META_TOUCH_ID_STATE)?.as_deref() != Some(BASE64.encode(domain_state).as_str()) {
        disable_touch_id(&conn)?;
        return Ok(None);
    }
    open_slot(&conn, SLOT_TOUCH_ID, secret).map(Some).map_err(|err| match err {
        VaultError::WrongPassword => VaultError::Corrupted,
        other => other,
    })
}

fn validate_master_password(password: &str) -> VaultResult<()> {
    if password.chars().count() < MIN_MASTER_PASSWORD_CHARS {
        return Err(VaultError::invalid(crate::tr_fmt!(
            "主密码至少需要 {} 个字符",
            "主密碼至少需要 {} 個字元",
            "Master password must be at least {} characters",
            MIN_MASTER_PASSWORD_CHARS
        )));
    }
    if u8::from(zxcvbn::zxcvbn(password, &[]).score()) < 2 {
        return Err(VaultError::invalid(crate::tr!(
            "主密码过于常见或简单，请使用更复杂的短语或混合字符",
            "主密碼過於常見或簡單，請使用更複雜的短語或混合字元",
            "Master password is too common or weak. Use a stronger passphrase or mixed characters."
        )));
    }
    Ok(())
}

fn write_slot(conn: &Connection, vault_id: &str, kind: &str, secret: &[u8], key: &Key, kdf: KdfParams, now: u64) -> VaultResult<()> {
    let salt: [u8; crypto::SALT_LEN] = crypto::random_bytes();
    let wrapping_key = crypto::derive_key(secret, &salt, kdf)?;
    let (nonce, wrapped_key) = crypto::seal(&wrapping_key, &crypto::slot_aad(vault_id, kind), key.as_slice())?;
    store::keyslot_put(conn, &KeySlot { kind: kind.to_string(), kdf_params: kdf, salt: salt.to_vec(), nonce, wrapped_key }, now)
}

fn open_slot(conn: &Connection, kind: &str, secret: &[u8]) -> VaultResult<Session> {
    let slot = store::keyslot_get(conn, kind)?.ok_or(VaultError::NotInitialized)?;
    let vault_id = store::meta_get(conn, META_VAULT_ID)?.ok_or(VaultError::Corrupted)?;
    let wrapping_key = crypto::derive_key(secret, &slot.salt, slot.kdf_params)?;
    let unwrapped = crypto::open(&wrapping_key, &crypto::slot_aad(&vault_id, kind), &slot.nonce, &slot.wrapped_key)
        .ok_or(VaultError::WrongPassword)?;
    let mut key = Zeroizing::new([0u8; crypto::KEY_LEN]);
    if unwrapped.len() != key.len() {
        return Err(VaultError::Corrupted);
    }
    key.copy_from_slice(&unwrapped);
    Ok(Session { key, vault_id })
}

pub fn open_existing(path: &Path) -> VaultResult<Connection> {
    if !path.exists() {
        return Err(VaultError::NotInitialized);
    }
    store::open(path)
}

pub fn setup(path: &Path, master_password: &str, with_recovery: bool, kdf: KdfParams, now: u64) -> VaultResult<(Session, Option<Zeroizing<String>>)> {
    validate_master_password(master_password)?;
    let mut conn = store::open(path)?;
    if store::keyslot_get(&conn, SLOT_PASSWORD)?.is_some() {
        return Err(VaultError::AlreadyInitialized);
    }
    if store::has_data(&conn)? {
        return Err(VaultError::Corrupted);
    }
    let vault_id = Uuid::new_v4().to_string();
    let key = crypto::generate_key();
    let recovery_key = with_recovery.then(crypto::generate_recovery_key);

    let tx = conn.transaction()?;
    store::meta_set(&tx, META_FORMAT_VERSION, FORMAT_VERSION)?;
    store::meta_set(&tx, META_VAULT_ID, &vault_id)?;
    write_slot(&tx, &vault_id, SLOT_PASSWORD, master_password.as_bytes(), &key, kdf, now)?;
    if let Some(recovery_key) = &recovery_key {
        write_slot(&tx, &vault_id, SLOT_RECOVERY, crypto::normalize_recovery_key(recovery_key).as_bytes(), &key, kdf, now)?;
    }
    tx.commit()?;
    Ok((Session { key, vault_id }, recovery_key))
}

pub fn unlock(path: &Path, master_password: &str) -> VaultResult<Session> {
    open_slot(&open_existing(path)?, SLOT_PASSWORD, master_password.as_bytes())
}

pub fn change_master_password(path: &Path, current: &str, new: &str, kdf: KdfParams, now: u64) -> VaultResult<()> {
    let conn = open_existing(path)?;
    let session = open_slot(&conn, SLOT_PASSWORD, current.as_bytes())?;
    validate_master_password(new)?;
    write_slot(&conn, &session.vault_id, SLOT_PASSWORD, new.as_bytes(), &session.key, kdf, now)
}

pub fn recover(path: &Path, recovery_key: &str, new_master_password: &str, kdf: KdfParams, now: u64) -> VaultResult<Session> {
    let conn = open_existing(path)?;
    if store::keyslot_get(&conn, SLOT_PASSWORD)?.is_none() {
        return Err(VaultError::NotInitialized);
    }
    let session = open_slot(&conn, SLOT_RECOVERY, crypto::normalize_recovery_key(recovery_key).as_bytes()).map_err(|err| match err {
        VaultError::NotInitialized | VaultError::WrongPassword => VaultError::WrongRecoveryKey,
        other => other,
    })?;
    validate_master_password(new_master_password)?;
    write_slot(&conn, &session.vault_id, SLOT_PASSWORD, new_master_password.as_bytes(), &session.key, kdf, now)?;
    Ok(session)
}

pub fn create_recovery_key(path: &Path, master_password: &str, kdf: KdfParams, now: u64) -> VaultResult<Zeroizing<String>> {
    let conn = open_existing(path)?;
    let session = open_slot(&conn, SLOT_PASSWORD, master_password.as_bytes())?;
    let recovery_key = crypto::generate_recovery_key();
    write_slot(&conn, &session.vault_id, SLOT_RECOVERY, crypto::normalize_recovery_key(&recovery_key).as_bytes(), &session.key, kdf, now)?;
    Ok(recovery_key)
}

pub fn load_settings(path: &Path) -> VaultResult<Settings> {
    if !path.exists() {
        return Ok(Settings::default());
    }
    let stored = store::meta_get(&store::open(path)?, META_SETTINGS)?;
    Ok(stored.and_then(|json| serde_json::from_str::<Settings>(&json).ok()).filter(Settings::is_valid).unwrap_or_default())
}

pub fn save_settings(path: &Path, settings: Settings) -> VaultResult<()> {
    if !settings.is_valid() {
        return Err(VaultError::invalid(crate::tr!(
            "设置值超出允许范围",
            "設定值超出允許範圍",
            "Settings value is out of allowed range"
        )));
    }
    let json = serde_json::to_string(&settings).map_err(VaultError::internal)?;
    store::meta_set(&open_existing(path)?, META_SETTINGS, &json)
}

fn seal_item(session: &Session, id: &str, payload: &ItemPayload) -> VaultResult<(Vec<u8>, Vec<u8>)> {
    let plaintext = Zeroizing::new(serde_json::to_vec(payload).map_err(|_| VaultError::internal("payload encode failed"))?);
    crypto::seal(&session.key, &crypto::item_aad(&session.vault_id, id), &plaintext)
}

fn open_item(session: &Session, row: &ItemRow) -> VaultResult<ItemPayload> {
    let plaintext = crypto::open(&session.key, &crypto::item_aad(&session.vault_id, &row.id), &row.nonce, &row.ciphertext)
        .ok_or(VaultError::Corrupted)?;
    serde_json::from_slice(&plaintext).map_err(|_| VaultError::Corrupted)
}

fn load_item(conn: &Connection, session: &Session, id: &str) -> VaultResult<(ItemRow, ItemPayload)> {
    let row = store::item_get(conn, id)?;
    let payload = open_item(session, &row)?;
    Ok((row, payload))
}

fn host_of(url: &str) -> String {
    let url = url.trim();
    let with_scheme = if url.contains("://") { url.to_string() } else { format!("https://{url}") };
    url::Url::parse(&with_scheme)
        .ok()
        .and_then(|parsed| parsed.host_str().map(|host| host.trim_start_matches("www.").to_string()))
        .unwrap_or_default()
}

fn summarize(row: &ItemRow, payload: &ItemPayload) -> ItemSummary {
    ItemSummary {
        id: row.id.clone(),
        title: payload.title.clone(),
        username: payload.username.clone(),
        host: payload.urls.first().map(|url| host_of(url)).unwrap_or_default(),
        urls: payload.urls.clone(),
        fields: payload
            .fields
            .iter()
            .map(|field| FieldView { label: field.label.clone(), value: (!field.hidden).then(|| field.value.clone()), hidden: field.hidden })
            .collect(),
        tags: payload.tags.clone(),
        favorite: payload.favorite,
        has_password: !payload.password.is_empty(),
        has_totp: !payload.totp.is_empty(),
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
    }
}

fn par_map<T: Sync, R: Send>(items: &[T], f: impl Fn(&T) -> VaultResult<R> + Sync) -> VaultResult<Vec<R>> {
    let workers = std::thread::available_parallelism().map_or(1, |cores| cores.get()).min(items.len() / PARALLEL_MIN_ITEMS);
    if workers < 2 {
        return items.iter().map(f).collect();
    }
    let f = &f;
    std::thread::scope(|scope| {
        let handles: Vec<_> = items
            .chunks(items.len().div_ceil(workers))
            .map(|part| scope.spawn(move || part.iter().map(f).collect::<VaultResult<Vec<R>>>()))
            .collect();
        let mut mapped = Vec::with_capacity(items.len());
        for handle in handles {
            mapped.extend(handle.join().map_err(|_| VaultError::internal("vault worker panicked"))??);
        }
        Ok(mapped)
    })
}

pub fn list(conn: &Connection, session: &Session) -> VaultResult<Vec<ItemSummary>> {
    par_map(&store::items_all(conn)?, |row| Ok(summarize(row, &open_item(session, row)?)))
}

pub fn detail(conn: &Connection, session: &Session, id: &str) -> VaultResult<ItemDetail> {
    let (row, payload) = load_item(conn, session, id)?;
    Ok(ItemDetail {
        summary: summarize(&row, &payload),
        notes: payload.notes.clone(),
        password_strength: (!payload.password.is_empty()).then(|| generator::estimate_strength(&payload.password)),
        password_changed_at: payload.password_changed_at,
        history: payload.password_history.iter().map(|entry| entry.replaced_at).collect(),
    })
}

pub fn editable(conn: &Connection, session: &Session, id: &str) -> VaultResult<ItemInput> {
    let (row, payload) = load_item(conn, session, id)?;
    if row.deleted_at.is_some() {
        return Err(VaultError::invalid(crate::tr!(
            "回收站中的条目需先恢复才能编辑",
            "垃圾桶中的項目須先復原才能編輯",
            "Items in Trash must be restored before editing"
        )));
    }
    Ok(ItemInput {
        id: Some(row.id),
        title: payload.title.clone(),
        username: payload.username.clone(),
        password: payload.password.clone(),
        urls: payload.urls.clone(),
        notes: payload.notes.clone(),
        totp: payload.totp.clone(),
        fields: payload.fields.clone(),
        tags: payload.tags.clone(),
        favorite: payload.favorite,
    })
}

fn check_len(value: &str, what: &str) -> VaultResult<()> {
    if value.len() > MAX_TEXT_BYTES {
        return Err(VaultError::invalid(crate::tr_fmt!(
            "{}过长",
            "{}過長",
            "{} is too long",
            what
        )));
    }
    Ok(())
}

fn clean_list(values: &[String], what: &str) -> VaultResult<Vec<String>> {
    let mut cleaned: Vec<String> = Vec::new();
    for value in values.iter().map(|value| value.trim()).filter(|value| !value.is_empty()) {
        check_len(value, what)?;
        if !cleaned.iter().any(|existing| existing == value) {
            cleaned.push(value.to_string());
        }
    }
    if cleaned.len() > MAX_LIST_LEN {
        return Err(VaultError::invalid(crate::tr_fmt!(
            "{}数量过多",
            "{}數量過多",
            "Too many {}",
            what
        )));
    }
    Ok(cleaned)
}

fn trim_in_place(value: &mut String) {
    if value.trim().len() != value.len() {
        let trimmed = value.trim().to_string();
        assign(value, trimmed);
    }
}

fn assign(target: &mut String, value: String) {
    target.zeroize();
    *target = value;
}

pub fn save(conn: &Connection, session: &Session, input: ItemInput, now: u64) -> VaultResult<String> {
    save_record(conn, session, input, now, None).map(|(row, _)| row.id)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SyncUpsertOutcome {
    Applied,
    SkippedLocalNewer,
    ConflictCopyCreated,
}

fn payload_matches_input(p: &ItemPayload, inp: &ItemInput) -> bool {
    if p.title.trim() != inp.title.trim()
        || p.username.trim() != inp.username.trim()
        || p.password != inp.password
        || p.urls != inp.urls
        || p.notes != inp.notes
        || p.totp.trim() != inp.totp.trim()
        || p.tags != inp.tags
        || p.favorite != inp.favorite
        || p.fields.len() != inp.fields.len()
    {
        return false;
    }
    p.fields
        .iter()
        .zip(inp.fields.iter())
        .all(|(a, b)| a.label == b.label && a.value == b.value && a.hidden == b.hidden)
}

fn payload_to_conflict_input(p: &ItemPayload, suffix: &str) -> ItemInput {
    let mut title = crate::tr_fmt!(
        "{}（冲突副本 {}）",
        "{}（衝突副本 {}）",
        "{} (Conflict Copy {})",
        p.title.trim(),
        suffix
    );
    if title.chars().count() > MAX_TITLE_CHARS {
        title = title.chars().take(MAX_TITLE_CHARS).collect();
    }
    ItemInput {
        id: None,
        title,
        username: p.username.clone(),
        password: p.password.clone(),
        urls: p.urls.clone(),
        notes: p.notes.clone(),
        totp: p.totp.clone(),
        fields: p.fields.clone(),
        tags: p.tags.clone(),
        favorite: p.favorite,
    }
}

fn clone_input_as_conflict_copy(inp: &ItemInput, suffix: &str) -> ItemInput {
    let mut title = crate::tr_fmt!(
        "{}（冲突副本 {}）",
        "{}（衝突副本 {}）",
        "{} (Conflict Copy {})",
        inp.title.trim(),
        suffix
    );
    if title.chars().count() > MAX_TITLE_CHARS {
        title = title.chars().take(MAX_TITLE_CHARS).collect();
    }
    ItemInput {
        id: None,
        title,
        username: inp.username.clone(),
        password: inp.password.clone(),
        urls: inp.urls.clone(),
        notes: inp.notes.clone(),
        totp: inp.totp.clone(),
        fields: inp.fields.clone(),
        tags: inp.tags.clone(),
        favorite: inp.favorite,
    }
}

/// Normalizes real-world Unix timestamps into 13-digit milliseconds:
/// - `1e9..1e11` (10-digit Unix seconds, e.g. from legacy cloud pull or Web/PWA): multiplied by 1000.
/// - `>= 1e14` (16-digit accidental `ms * 1000` from older sync push): divided by 1000.
/// - `< 1e9` (0 or small synthetic test timestamps): left untouched.
pub fn normalize_timestamp_ms(ts: u64) -> u64 {
    if ts >= 1_000_000_000 && ts < 100_000_000_000 {
        ts.saturating_mul(1000)
    } else if ts >= 100_000_000_000_000 {
        ts / 1000
    } else {
        ts
    }
}

/// Applies an item pulled from E2EE cloud sync with strict timestamp & conflict-copy protection:
/// - Never lets an older remote record overwrite a newer local password.
/// - Modify wins over delete when local was edited more recently than remote deletion.
/// - When both sides modified the same item offline (`local_modified_since_base == true`) with
///   different content, keeps the newer version under `id` and saves the older version as a
///   separate conflict-copy item so zero passwords are ever lost.
pub fn upsert_synced_item(
    conn: &Connection,
    session: &Session,
    id: &str,
    mut input: ItemInput,
    remote_updated_at: u64,
    deleted: bool,
    local_modified_since_base: bool,
) -> VaultResult<SyncUpsertOutcome> {
    let remote_ts = normalize_timestamp_ms(remote_updated_at);
    let existing = load_item(conn, session, id).ok();
    if deleted {
        if let Some((row, _)) = existing {
            let local_ts = normalize_timestamp_ms(row.updated_at);
            // Modify wins over delete: keep locally modified newer entry!
            if local_modified_since_base && row.deleted_at.is_none() && local_ts > remote_ts {
                return Ok(SyncUpsertOutcome::SkippedLocalNewer);
            }
            let _ = trash(conn, id, remote_ts.max(1));
        }
        return Ok(SyncUpsertOutcome::Applied);
    }

    if let Some((row, payload)) = existing {
        let same_content = payload_matches_input(&payload, &input);
        if same_content && row.deleted_at.is_none() {
            return Ok(SyncUpsertOutcome::Applied);
        }

        let local_ts = normalize_timestamp_ms(row.updated_at);
        let suffix = Local::now().format("%m-%d %H:%M").to_string();
        if remote_ts >= local_ts {
            let mut created_conflict = false;
            if local_modified_since_base && !same_content && row.deleted_at.is_none() {
                let copy_input = payload_to_conflict_input(&payload, &suffix);
                let _ = save_record(conn, session, copy_input, local_ts.max(1), None);
                created_conflict = true;
            }
            let _ = restore(conn, id);
            input.id = Some(id.to_string());
            let _ = save_record(conn, session, input, remote_ts.max(1), None)?;
            return Ok(if created_conflict {
                SyncUpsertOutcome::ConflictCopyCreated
            } else {
                SyncUpsertOutcome::Applied
            });
        } else {
            // Remote is strictly older than local: NEVER overwrite local newer password!
            if local_modified_since_base && !same_content && row.deleted_at.is_none() {
                let copy_input = clone_input_as_conflict_copy(&input, &suffix);
                let _ = save_record(conn, session, copy_input, remote_ts.max(1), None);
            }
            return Ok(SyncUpsertOutcome::SkippedLocalNewer);
        }
    } else {
        input.id = None;
        let _ = save_record(conn, session, input, remote_ts.max(1), Some(id.to_string()))?;
        return Ok(SyncUpsertOutcome::Applied);
    }
}

pub fn import_draft(conn: &Connection, session: &Session, draft_id: &str, mut input: ItemInput, now: u64) -> VaultResult<ItemSummary> {
    let id = Uuid::parse_str(draft_id)
        .ok()
        .filter(|id| id.get_version_num() == 4)
        .ok_or_else(|| {
            VaultError::invalid(crate::tr!(
                "草稿编号无效",
                "草稿編號無效",
                "Invalid draft ID"
            ))
        })?
        .to_string();
    match load_item(conn, session, &id) {
        Ok((row, payload)) => return Ok(summarize(&row, &payload)),
        Err(VaultError::NotFound) => {},
        Err(err) => return Err(err),
    }
    input.id = None;
    let (row, payload) = save_record(conn, session, input, now, Some(id))?;
    Ok(summarize(&row, &payload))
}

fn save_record(conn: &Connection, session: &Session, mut input: ItemInput, now: u64, new_id: Option<String>) -> VaultResult<(ItemRow, ItemPayload)> {
    trim_in_place(&mut input.title);
    trim_in_place(&mut input.username);
    trim_in_place(&mut input.totp);
    if input.title.is_empty() {
        return Err(VaultError::invalid(crate::tr!(
            "标题不能为空",
            "標題不能為空",
            "Title cannot be empty"
        )));
    }
    if input.title.chars().count() > MAX_TITLE_CHARS {
        return Err(VaultError::invalid(crate::tr!(
            "标题过长",
            "標題過長",
            "Title is too long"
        )));
    }
    for (value, what) in [
        (&input.username, crate::tr!("用户名", "使用者名稱", "Username")),
        (&input.password, crate::tr!("密码", "密碼", "Password")),
        (&input.notes, crate::tr!("备注", "備註", "Notes")),
        (&input.totp, crate::tr!("两步验证密钥", "兩步驗證金鑰", "2FA secret")),
    ] {
        check_len(value, what)?;
    }
    if input.fields.len() > MAX_LIST_LEN {
        return Err(VaultError::invalid(crate::tr!(
            "自定义字段数量过多",
            "自訂欄位數量過多",
            "Too many custom fields"
        )));
    }
    for field in &input.fields {
        check_len(&field.label, crate::tr!("字段名", "欄位名稱", "Field name"))?;
        check_len(&field.value, crate::tr!("字段值", "欄位值", "Field value"))?;
    }
    let urls = clean_list(&input.urls, crate::tr!("网址", "網址", "URLs"))?;
    let tags = clean_list(&input.tags, crate::tr!("标签", "標籤", "tags"))?;
    if !input.totp.is_empty() {
        totp::parse(&input.totp)?;
    }

    let (id, mut payload, created_at) = match input.id.take() {
        Some(id) => {
            let (row, payload) = load_item(conn, session, &id)?;
            if row.deleted_at.is_some() {
                return Err(VaultError::invalid("回收站中的条目需先恢复才能编辑"));
            }
            (id, payload, row.created_at)
        }
        None => (new_id.unwrap_or_else(|| Uuid::new_v4().to_string()), ItemPayload::default(), now),
    };

    if payload.password != input.password {
        let previous = std::mem::take(&mut payload.password);
        if !previous.is_empty() {
            payload.password_history.insert(0, PasswordHistoryEntry { password: previous, replaced_at: now });
            payload.password_history.truncate(MAX_HISTORY);
        }
        payload.password = std::mem::take(&mut input.password);
        payload.password_changed_at = now;
    }
    payload.v = PAYLOAD_VERSION;
    assign(&mut payload.title, std::mem::take(&mut input.title));
    assign(&mut payload.username, std::mem::take(&mut input.username));
    assign(&mut payload.notes, std::mem::take(&mut input.notes));
    assign(&mut payload.totp, std::mem::take(&mut input.totp));
    payload.urls.zeroize();
    payload.urls = urls;
    payload.tags = tags;
    payload.favorite = input.favorite;
    payload.fields.zeroize();
    payload.fields = std::mem::take(&mut input.fields)
        .into_iter()
        .filter(|field| !(field.label.trim().is_empty() && field.value.is_empty()))
        .collect();

    let (nonce, ciphertext) = seal_item(session, &id, &payload)?;
    let row = ItemRow { id, nonce, ciphertext, created_at, updated_at: now, deleted_at: None };
    store::item_put(conn, &row)?;
    Ok((row, payload))
}

pub fn set_favorite(conn: &Connection, session: &Session, id: &str, favorite: bool) -> VaultResult<()> {
    let (row, mut payload) = load_item(conn, session, id)?;
    payload.favorite = favorite;
    let (nonce, ciphertext) = seal_item(session, id, &payload)?;
    store::item_put(conn, &ItemRow { nonce, ciphertext, ..row })
}

pub fn set_favorite_many(conn: &Connection, session: &Session, ids: &[String], favorite: bool) -> VaultResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }
    let tx = conn.unchecked_transaction()?;
    let mut changed = 0usize;
    for id in ids {
        let (row, mut payload) = match load_item(&tx, session, id) {
            Ok(loaded) if loaded.0.deleted_at.is_none() => loaded,
            Ok(_) | Err(VaultError::NotFound) => continue,
            Err(err) => return Err(err),
        };
        if payload.favorite != favorite {
            payload.favorite = favorite;
            let (nonce, ciphertext) = seal_item(session, id, &payload)?;
            store::item_put(&tx, &ItemRow { nonce, ciphertext, ..row })?;
            changed += 1;
        }
    }
    tx.commit()?;
    Ok(changed)
}

pub fn trash(conn: &Connection, id: &str, now: u64) -> VaultResult<()> {
    store::item_set_deleted(conn, id, Some(now))
}

pub fn trash_many(conn: &Connection, ids: &[String], now: u64) -> VaultResult<usize> {
    store::items_set_deleted(conn, ids, Some(now))
}

pub fn restore(conn: &Connection, id: &str) -> VaultResult<()> {
    store::item_set_deleted(conn, id, None)
}

pub fn restore_many(conn: &Connection, ids: &[String]) -> VaultResult<usize> {
    store::items_set_deleted(conn, ids, None)
}

pub fn delete_forever(conn: &Connection, id: &str) -> VaultResult<()> {
    store::item_delete_trashed(conn, id)
}

pub fn delete_forever_many(conn: &Connection, ids: &[String]) -> VaultResult<usize> {
    store::items_delete_trashed(conn, ids)
}

pub fn empty_trash(conn: &Connection) -> VaultResult<usize> {
    store::trash_empty(conn)
}

pub fn read_field(conn: &Connection, session: &Session, id: &str, field: &str, unix_secs: u64) -> VaultResult<(Zeroizing<String>, bool)> {
    let (_, payload) = load_item(conn, session, id)?;
    let (name, index) = match field.split_once(':') {
        Some((name, index)) => (name, index.parse::<usize>().ok()),
        None => (field, None),
    };
    let missing = || {
        VaultError::invalid(crate::tr!(
            "字段不存在",
            "欄位不存在",
            "Field does not exist"
        ))
    };
    let (value, sensitive) = match (name, index) {
        ("username", None) => (payload.username.clone(), false),
        ("password", None) => (payload.password.clone(), true),
        ("notes", None) => (payload.notes.clone(), true),
        ("totp_secret", None) => (payload.totp.clone(), true),
        ("totp", None) => (totp::current(&payload.totp, unix_secs)?.code, true),
        ("url", Some(index)) => (payload.urls.get(index).ok_or_else(missing)?.clone(), false),
        ("field", Some(index)) => {
            let field = payload.fields.get(index).ok_or_else(missing)?;
            (field.value.clone(), field.hidden)
        }
        ("history", Some(index)) => (payload.password_history.get(index).ok_or_else(missing)?.password.clone(), true),
        _ => return Err(missing()),
    };
    Ok((Zeroizing::new(value), sensitive))
}

pub fn totp_code(conn: &Connection, session: &Session, id: &str, unix_secs: u64) -> VaultResult<TotpCode> {
    let (_, payload) = load_item(conn, session, id)?;
    totp::current(&payload.totp, unix_secs)
}

pub fn audit(conn: &Connection, session: &Session, now: u64) -> VaultResult<AuditReport> {
    let mut items = Vec::new();
    for row in store::items_all(conn)?.into_iter().filter(|row| row.deleted_at.is_none()) {
        let payload = open_item(session, &row)?;
        items.push((row.id, payload));
    }
    Ok(audit::run(&items, now))
}

pub fn seed_test_items(conn: &Connection, session: &Session, count: usize, now: u64) -> VaultResult<usize> {
    if !(1..=MAX_TEST_ITEMS).contains(&count) {
        return Err(VaultError::invalid(crate::tr_fmt!(
            "数量需在 1 到 {} 之间",
            "數量須介於 1 到 {} 之間",
            "Count must be between 1 and {}",
            MAX_TEST_ITEMS
        )));
    }
    let options = generator::GeneratorOptions { length: 20, lowercase: true, uppercase: true, digits: true, symbols: true, exclude_ambiguous: true };
    let offset = store::items_count_with_prefix(conn, TEST_ID_PREFIX)?;
    let tx = conn.unchecked_transaction()?;
    for index in offset + 1..=offset + count {
        let mut payload = ItemPayload::default();
        payload.v = PAYLOAD_VERSION;
        payload.title = format!("{} {index}", TEST_BRANDS[index % TEST_BRANDS.len()]);
        payload.username = format!("user{index}@example.com");
        payload.password = generator::generate(&options)?.to_string();
        payload.urls = vec![format!("https://site{index}.example.com/login")];
        payload.tags = vec![TEST_TAG.to_string()];
        payload.favorite = index % 17 == 0;
        if index % 5 == 0 {
            payload.totp = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".to_string();
        }
        payload.password_changed_at = now;
        let id = format!("{TEST_ID_PREFIX}{}", Uuid::new_v4());
        let (nonce, ciphertext) = seal_item(session, &id, &payload)?;
        store::item_put(&tx, &ItemRow { id, nonce, ciphertext, created_at: now, updated_at: now, deleted_at: None })?;
    }
    tx.commit()?;
    Ok(count)
}

pub fn delete_test_items(conn: &Connection) -> VaultResult<usize> {
    store::items_delete_with_prefix(conn, TEST_ID_PREFIX)
}

pub fn layout(conn: &Connection) -> VaultResult<Vec<LayoutEntry>> {
    store::layout_all(conn)
}

pub fn set_layout(conn: &Connection, entries: &[LayoutEntry], removed: &[String]) -> VaultResult<()> {
    if entries.iter().any(|entry| match &entry.position {
        Some(position) => {
            !(-MAX_CANVAS_COORDINATE..=MAX_CANVAS_COORDINATE).contains(&position.x)
                || !(-MAX_CANVAS_COORDINATE..=MAX_CANVAS_COORDINATE).contains(&position.y)
                || !(0..=MAX_CANVAS_LAYER).contains(&position.z)
        }
        None => !(-MAX_CELL..=MAX_CELL).contains(&entry.col) || !(-MAX_CELL..=MAX_CELL).contains(&entry.row),
    }) {
        return Err(VaultError::invalid(crate::tr!(
            "卡片位置超出范围",
            "卡片位置超出範圍",
            "Card position is out of range"
        )));
    }
    store::layout_apply(conn, entries, removed)
}

fn list_backups(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| name.starts_with(BACKUP_PREFIX) && name.ends_with(BACKUP_SUFFIX))
        .collect();
    names.sort();
    names
}

pub fn backup(path: &Path, dir: &Path, now: DateTime<Local>) -> VaultResult<PathBuf> {
    let conn = open_existing(path)?;
    std::fs::create_dir_all(dir)?;
    store::restrict_permissions(dir);
    let dest = dir.join(format!("{BACKUP_PREFIX}{}{BACKUP_SUFFIX}", now.format("%Y%m%d-%H%M%S")));
    if dest.exists() {
        std::fs::remove_file(&dest)?;
    }
    store::snapshot_into(&conn, &dest)?;
    store::restrict_permissions(&dest);
    for stale in list_backups(dir).iter().rev().skip(BACKUP_KEEP) {
        let _ = std::fs::remove_file(dir.join(stale));
    }
    Ok(dest)
}

pub fn daily_backup(path: &Path, dir: &Path, now: DateTime<Local>) -> VaultResult<Option<PathBuf>> {
    let today = format!("{BACKUP_PREFIX}{}-", now.format("%Y%m%d"));
    if list_backups(dir).iter().any(|name| name.starts_with(&today)) {
        return Ok(None);
    }
    backup(path, dir, now).map(Some)
}
