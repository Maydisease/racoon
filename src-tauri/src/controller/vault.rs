use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::Local;
use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};
use zeroize::Zeroizing;

use crate::config::global_variable;
use crate::model::vault as store;
use crate::services::vault::crypto::{self, KdfParams};
use crate::services::vault::error::{VaultError, VaultResult};
use crate::services::vault::generator::{self, GeneratorOptions};
use crate::services::vault::import_text::Batch;
use crate::services::vault::browser_bridge::{self, BrowserBridgeState, ChromeExtStatus};
use crate::services::vault::quick_fill::{self, FillMode, QuickFillConfig, QuickFillGlassStyle, QuickFillItem, QuickFillState, TargetAppContext};
use crate::services::vault::state::VaultState;
use crate::services::vault::types::{AuditReport, ItemDetail, ItemInput, ItemSummary, LayoutEntry, Settings, Strength, TotpCode, VaultStatus};
use crate::services::cloud_sync::scheduler::notify_local_change;
use crate::services::vault::{self, clipboard, deepseek, touch_id, Session};
use crate::utils::date::create_timestamp;
use std::sync::atomic::Ordering;

const VAULT_FILE: &str = "vault.sqlite3";
const BACKUP_DIR: &str = "vault_backups";
const EVENT_IMPORT_PROGRESS: &str = "VAULT_IMPORT_PROGRESS";

#[derive(Serialize)]
pub struct SetupResult {
    recovery_key: Option<String>,
}

#[derive(Serialize)]
pub struct CopyResult {
    clear_after_secs: Option<u64>,
}

#[derive(Serialize)]
pub struct GeneratedPassword {
    password: String,
    strength: Strength,
}

fn app_dir() -> VaultResult<PathBuf> {
    global_variable::get("PATH_APP_DIR")
        .filter(|dir| !dir.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| VaultError::internal("application data directory is not initialised"))
}

fn vault_path() -> VaultResult<PathBuf> {
    Ok(app_dir()?.join(VAULT_FILE))
}

fn backup_dir() -> VaultResult<PathBuf> {
    Ok(app_dir()?.join(BACKUP_DIR))
}

fn unix_secs() -> u64 {
    create_timestamp() / 1000
}

fn settings(state: &VaultState) -> Settings {
    state.cached_settings().unwrap_or_else(|| {
        let loaded = vault_path().and_then(|path| vault::load_settings(&path)).unwrap_or_default();
        state.cache_settings(loaded);
        loaded
    })
}

fn with_vault<T>(state: &VaultState, f: impl FnOnce(&Connection, &Session) -> VaultResult<T>) -> VaultResult<T> {
    let path = vault_path()?;
    state.with_session(|session| f(&vault::open_existing(&path)?, session))
}

fn run_daily_backup(path: &Path) {
    if let Ok(dir) = backup_dir() {
        let _ = vault::daily_backup(path, &dir, Local::now());
    }
}

fn copy_to_clipboard<R: Runtime>(app: &AppHandle<R>, text: &str, sensitive: bool) -> VaultResult<CopyResult> {
    let state = app.state::<VaultState>();
    let change_count = clipboard::write(text, sensitive).ok_or_else(|| VaultError::internal("clipboard write failed"))?;
    if !sensitive {
        return Ok(CopyResult { clear_after_secs: None });
    }
    let clear_after_secs = settings(&state).clipboard_clear_secs;
    state.mark_clipboard(change_count);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(clear_after_secs));
        app.state::<VaultState>().clear_clipboard_if_marked(change_count);
    });
    Ok(CopyResult { clear_after_secs: Some(clear_after_secs) })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_status(state: State<'_, VaultState>) -> VaultResult<VaultStatus> {
    let path = vault_path()?;
    let settings = settings(&state);
    let initialized = vault::is_initialized(&path)?;
    if !initialized {
        state.lock();
    }
    let session_id = state.session_id();
    Ok(VaultStatus {
        initialized,
        unlocked: session_id.is_some(),
        session_id,
        has_recovery: vault::has_recovery(&path)?,
        touch_id_available: touch_id::available(),
        touch_id_enabled: initialized && vault::has_touch_id(&path)?,
        auto_lock_secs: settings.auto_lock_secs,
        clipboard_clear_secs: settings.clipboard_clear_secs,
        retry_after_secs: state.retry_after_secs(),
    })
}

fn finalize_app_unlock<R: Runtime>(app: &AppHandle<R>, state: &VaultState) -> VaultResult<()> {
    if let Err(err) = crate::services::app_db::ensure_encrypted_storage_migrated() {
        state.lock();
        return Err(VaultError::internal(err));
    }
    global_variable::init_config();
    crate::services::quick_sticky::sync_shortcut_file_from_db();
    let _ = app.emit_all(quick_fill::EVENT_VAULT_UNLOCKED, ());
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_setup<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>, master_password: String, with_recovery: bool) -> VaultResult<SetupResult> {
    let master_password = Zeroizing::new(master_password);
    let (session, recovery_key) = vault::setup(&vault_path()?, &master_password, with_recovery, KdfParams::DEFAULT, create_timestamp())?;
    state.set_session(session);
    finalize_app_unlock(&app, &state)?;
    Ok(SetupResult { recovery_key: recovery_key.map(|key| key.to_string()) })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_unlock<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>, master_password: String) -> VaultResult<()> {
    let master_password = Zeroizing::new(master_password);
    let path = vault_path()?;
    state.unlock_with(|| vault::unlock(&path, &master_password))?;
    finalize_app_unlock(&app, &state)?;
    let _ = with_vault(&state, |conn, session| {
        deepseek::sync_legacy_to_global(conn, session);
        Ok(())
    });
    run_daily_backup(&path);
    notify_local_change();
    Ok(())
}

async fn authenticate(reason: &'static str) -> VaultResult<Vec<u8>> {
    tauri::async_runtime::spawn_blocking(move || touch_id::authenticate(reason)).await.map_err(VaultError::internal)?
}

async fn authenticate_owned(reason: String) -> VaultResult<Vec<u8>> {
    tauri::async_runtime::spawn_blocking(move || touch_id::authenticate(&reason)).await.map_err(VaultError::internal)?
}

fn touch_id_expired(path: &Path, vault_id: &str, message: &str) -> VaultError {
    if let Ok(conn) = vault::open_existing(path) {
        let _ = vault::disable_touch_id(&conn);
    }
    touch_id::delete_secret(vault_id);
    VaultError::TouchIdUnavailable(message.to_string())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_unlock_touch_id<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>) -> VaultResult<()> {
    let path = vault_path()?;
    if !vault::has_touch_id(&path)? {
        return Err(VaultError::TouchIdUnavailable(
            crate::tr!(
                "尚未开启 Touch ID 解锁",
                "尚未開啟 Touch ID 解鎖",
                "Touch ID unlock is not enabled"
            )
            .into(),
        ));
    }
    if let Some(qf) = app.try_state::<QuickFillState>() {
        qf.authenticating.store(true, Ordering::SeqCst);
    }
    let auth_res = authenticate(crate::tr!(
        "解锁 Racoon 密码库",
        "解鎖 Racoon 密碼庫",
        "Unlock Racoon Vault"
    ))
    .await;
    if let Some(qf) = app.try_state::<QuickFillState>() {
        qf.authenticating.store(false, Ordering::SeqCst);
        qf.mark_auth_ended();
    }
    let domain_state = auth_res?;
    let vault_id = vault::vault_id(&path)?;
    let secret = touch_id::load_secret(&vault_id).ok_or_else(|| {
        touch_id_expired(
            &path,
            &vault_id,
            crate::tr!(
                "Touch ID 解锁已失效，请用主密码解锁后在设置里重新开启",
                "Touch ID 解鎖已失效，請用主密碼解鎖後在設定裡重新開啟",
                "Touch ID unlock has expired. Unlock with your master password and re-enable it in Settings."
            ),
        )
    })?;
    let mut expired = false;
    state
        .unlock_with(|| match vault::unlock_touch_id(&path, &secret, &domain_state)? {
            Some(session) => Ok(session),
            None => {
                expired = true;
                Err(VaultError::Locked)
            }
        })
        .map_err(|err| {
            if expired {
                touch_id_expired(
                    &path,
                    &vault_id,
                    crate::tr!(
                        "这台 Mac 的指纹有变动，请用主密码解锁后在设置里重新开启 Touch ID",
                        "這台 Mac 的指紋有變動，請用主密碼解鎖後在設定裡重新開啟 Touch ID",
                        "Fingerprints on this Mac changed. Unlock with your master password and re-enable Touch ID in Settings."
                    ),
                )
            } else {
                err
            }
        })?;
    if let Some(qf) = app.try_state::<QuickFillState>() {
        qf.mark_touch_id_verified();
    }
    finalize_app_unlock(&app, &state)?;
    let _ = with_vault(&state, |conn, session| {
        deepseek::sync_legacy_to_global(conn, session);
        Ok(())
    });
    run_daily_backup(&path);
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_enable_touch_id(state: State<'_, VaultState>) -> VaultResult<()> {
    let path = vault_path()?;
    state.with_session(|_| Ok(()))?;
    let domain_state = authenticate(crate::tr!(
        "开启 Touch ID 解锁密码库",
        "開啟 Touch ID 解鎖密碼庫",
        "Enable Touch ID to unlock Vault"
    ))
    .await?;
    let vault_id = vault::vault_id(&path)?;
    let secret = Zeroizing::new(crypto::random_bytes::<{ crypto::KEY_LEN }>());
    touch_id::store_secret(&vault_id, secret.as_slice())?;
    with_vault(&state, |conn, session| vault::enable_touch_id(conn, session, secret.as_slice(), &domain_state, create_timestamp())).map_err(|err| {
        touch_id::delete_secret(&vault_id);
        err
    })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_disable_touch_id(state: State<'_, VaultState>) -> VaultResult<()> {
    let path = vault_path()?;
    let vault_id = vault::vault_id(&path)?;
    with_vault(&state, |conn, _| vault::disable_touch_id(conn))?;
    touch_id::delete_secret(&vault_id);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_recover<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>, recovery_key: String, new_master_password: String) -> VaultResult<()> {
    let recovery_key = Zeroizing::new(recovery_key);
    let new_master_password = Zeroizing::new(new_master_password);
    let path = vault_path()?;
    state.unlock_with(|| vault::recover(&path, &recovery_key, &new_master_password, KdfParams::DEFAULT, create_timestamp()))?;
    finalize_app_unlock(&app, &state)?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_lock<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, VaultState>,
) -> VaultResult<()> {
    state.lock();
    if let Some(qf) = app.try_state::<QuickFillState>() {
        qf.clear_touch_id_grace();
        let _ = qf.cancel_pending_pick(None);
    }
    for (label, win) in app.windows() {
        if label.starts_with("quick-sticky-") {
            let _ = win.close();
        } else if label == quick_fill::QUICK_FILL_WINDOW_LABEL {
            let _ = win.hide();
        }
    }
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_touch(state: State<'_, VaultState>) -> VaultResult<()> {
    state.touch();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_change_master_password(state: State<'_, VaultState>, current_password: String, new_password: String) -> VaultResult<()> {
    let current_password = Zeroizing::new(current_password);
    let new_password = Zeroizing::new(new_password);
    let path = vault_path()?;
    state.with_session(|_| vault::change_master_password(&path, &current_password, &new_password, KdfParams::DEFAULT, create_timestamp()))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_create_recovery_key(state: State<'_, VaultState>, master_password: String) -> VaultResult<String> {
    let master_password = Zeroizing::new(master_password);
    let path = vault_path()?;
    state
        .with_session(|_| vault::create_recovery_key(&path, &master_password, KdfParams::DEFAULT, create_timestamp()))
        .map(|key| key.to_string())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_update_settings(state: State<'_, VaultState>, auto_lock_secs: u64, clipboard_clear_secs: u64) -> VaultResult<()> {
    let settings = Settings { auto_lock_secs, clipboard_clear_secs };
    let path = vault_path()?;
    state.with_session(|_| vault::save_settings(&path, settings))?;
    state.cache_settings(settings);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_list(state: State<'_, VaultState>) -> VaultResult<Vec<ItemSummary>> {
    with_vault(&state, vault::list)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_get_item(state: State<'_, VaultState>, id: String) -> VaultResult<ItemDetail> {
    with_vault(&state, |conn, session| vault::detail(conn, session, &id))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_get_item_for_edit(state: State<'_, VaultState>, id: String) -> VaultResult<ItemInput> {
    with_vault(&state, |conn, session| vault::editable(conn, session, &id))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_save_item(state: State<'_, VaultState>, item: ItemInput) -> VaultResult<String> {
    let id = with_vault(&state, |conn, session| vault::save(conn, session, item, create_timestamp()))?;
    notify_local_change();
    Ok(id)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_deepseek_settings(state: State<'_, VaultState>) -> VaultResult<deepseek::Settings> {
    with_vault(&state, deepseek::settings)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_deepseek_save_settings(
    state: State<'_, VaultState>,
    base_url: String,
    model: String,
    api_key: String,
    system_prompt: String,
) -> VaultResult<deepseek::Settings> {
    let api_key = Zeroizing::new(api_key);
    with_vault(&state, |conn, session| deepseek::save_settings(conn, session, base_url, model, api_key, system_prompt))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_start_import(
    state: State<'_, VaultState>,
    session_id: String,
    job_id: String,
    text: String,
    remote_consent_origin: Option<String>,
) -> VaultResult<()> {
    let path = vault_path()?;
    state.start_import(&session_id, &job_id, Zeroizing::new(text), |session| {
        let provider = deepseek::Provider::configured(&vault::open_existing(&path)?, session)?;
        provider.verify_remote_consent(remote_consent_origin.as_deref())?;
        Ok(provider)
    })
}

#[derive(Clone, Serialize)]
struct ImportProgress<'a> {
    job_id: &'a str,
    generated: usize,
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_advance_import<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, VaultState>,
    session_id: String,
    job_id: String,
    revision: u32,
    review: Option<usize>,
    remote_consent_origin: Option<String>,
) -> VaultResult<Batch> {
    let path = vault_path()?;
    // Only a character count leaves Rust, never the generated text.
    let progress = |generated: usize| {
        let _ = app.emit_all(EVENT_IMPORT_PROGRESS, ImportProgress { job_id: &job_id, generated });
    };
    state
        .advance_import(
            &session_id,
            &job_id,
            revision,
            review,
            |session| {
                let provider = deepseek::Provider::configured(&vault::open_existing(&path)?, session)?;
                provider.verify_remote_consent(remote_consent_origin.as_deref())?;
                Ok(provider)
            },
            &progress,
        )
        .await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_cancel_import(state: State<'_, VaultState>, session_id: String, job_id: String) -> VaultResult<()> {
    state.cancel_import(&session_id, &job_id);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_import_draft(
    state: State<'_, VaultState>,
    session_id: String,
    draft_id: String,
    item: ItemInput,
) -> VaultResult<ItemSummary> {
    let path = vault_path()?;
    state.with_import_session(&session_id, |session| {
        vault::import_draft(&vault::open_existing(&path)?, session, &draft_id, item, create_timestamp())
    })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_set_favorite(state: State<'_, VaultState>, id: String, favorite: bool) -> VaultResult<()> {
    with_vault(&state, |conn, session| vault::set_favorite(conn, session, &id, favorite))?;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_set_favorite_items(state: State<'_, VaultState>, ids: Vec<String>, favorite: bool) -> VaultResult<usize> {
    let n = with_vault(&state, |conn, session| vault::set_favorite_many(conn, session, &ids, favorite))?;
    notify_local_change();
    Ok(n)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_trash_item(state: State<'_, VaultState>, id: String) -> VaultResult<()> {
    with_vault(&state, |conn, _| vault::trash(conn, &id, create_timestamp()))?;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_trash_items(state: State<'_, VaultState>, ids: Vec<String>) -> VaultResult<usize> {
    let n = with_vault(&state, |conn, _| vault::trash_many(conn, &ids, create_timestamp()))?;
    notify_local_change();
    Ok(n)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_restore_item(state: State<'_, VaultState>, id: String) -> VaultResult<()> {
    with_vault(&state, |conn, _| vault::restore(conn, &id))?;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_restore_items(state: State<'_, VaultState>, ids: Vec<String>) -> VaultResult<usize> {
    let n = with_vault(&state, |conn, _| vault::restore_many(conn, &ids))?;
    notify_local_change();
    Ok(n)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_delete_item(state: State<'_, VaultState>, id: String) -> VaultResult<()> {
    with_vault(&state, |conn, _| vault::delete_forever(conn, &id))?;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_delete_items(state: State<'_, VaultState>, ids: Vec<String>) -> VaultResult<usize> {
    with_vault(&state, |conn, _| vault::delete_forever_many(conn, &ids))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_empty_trash(state: State<'_, VaultState>) -> VaultResult<usize> {
    with_vault(&state, |conn, _| vault::empty_trash(conn))
}

fn require_dev_build() -> VaultResult<()> {
    if cfg!(debug_assertions) {
        Ok(())
    } else {
        Err(VaultError::invalid(crate::tr!(
            "测试数据只能在开发构建中使用",
            "測試資料只能在開發建置中使用",
            "Test data is only available in development builds"
        )))
    }
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_seed_test_items(state: State<'_, VaultState>, count: usize) -> VaultResult<usize> {
    require_dev_build()?;
    with_vault(&state, |conn, session| vault::seed_test_items(conn, session, count, create_timestamp()))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_delete_test_items(state: State<'_, VaultState>) -> VaultResult<usize> {
    require_dev_build()?;
    with_vault(&state, |conn, _| vault::delete_test_items(conn))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_get_layout(state: State<'_, VaultState>) -> VaultResult<Vec<LayoutEntry>> {
    with_vault(&state, |conn, _| vault::layout(conn))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_set_layout(state: State<'_, VaultState>, entries: Vec<LayoutEntry>, removed: Vec<String>) -> VaultResult<()> {
    with_vault(&state, |conn, _| vault::set_layout(conn, &entries, &removed))?;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_reveal(state: State<'_, VaultState>, id: String, field: String) -> VaultResult<String> {
    with_vault(&state, |conn, session| vault::read_field(conn, session, &id, &field, unix_secs())).map(|(value, _)| value.to_string())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_copy<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>, id: String, field: String) -> VaultResult<CopyResult> {
    let (value, sensitive) = with_vault(&state, |conn, session| vault::read_field(conn, session, &id, &field, unix_secs()))?;
    copy_to_clipboard(&app, &value, sensitive)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_copy_text<R: Runtime>(app: AppHandle<R>, state: State<'_, VaultState>, text: String, sensitive: bool) -> VaultResult<CopyResult> {
    let text = Zeroizing::new(text);
    state.with_session(|_| Ok(()))?;
    copy_to_clipboard(&app, &text, sensitive)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_totp(state: State<'_, VaultState>, id: String) -> VaultResult<TotpCode> {
    with_vault(&state, |conn, session| vault::totp_code(conn, session, &id, unix_secs()))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_generate_password(options: GeneratorOptions) -> VaultResult<GeneratedPassword> {
    let password = generator::generate(&options)?;
    Ok(GeneratedPassword { strength: generator::estimate_strength(&password), password: password.to_string() })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_password_strength(password: String) -> VaultResult<Strength> {
    let password = Zeroizing::new(password);
    Ok(generator::estimate_strength(&password))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_audit(state: State<'_, VaultState>) -> VaultResult<AuditReport> {
    with_vault(&state, |conn, session| vault::audit(conn, session, create_timestamp()))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_backup_now(state: State<'_, VaultState>) -> VaultResult<String> {
    let path = vault_path()?;
    let dir = backup_dir()?;
    let backup = state.with_session(|_| vault::backup(&path, &dir, Local::now()))?;
    Ok(backup.to_string_lossy().into_owned())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_open_backup_dir(state: State<'_, VaultState>) -> VaultResult<()> {
    let dir = backup_dir()?;
    state.with_session(|_| Ok(std::fs::create_dir_all(&dir)?))?;
    store::restrict_permissions(&dir);
    std::process::Command::new("open").arg(&dir).spawn()?;
    Ok(())
}

// ==================== Quick-Fill (Spotlight Auto-Type + Touch ID) ====================

#[derive(Serialize)]
pub struct QuickFillContextPayload {
    pub status: VaultStatus,
    pub mode: String,
    pub input_kind: String,
    pub target: Option<TargetAppContext>,
    pub accessibility_trusted: bool,
    pub require_touch_id_on_fill: bool,
    pub auto_submit: bool,
    pub shortcut: String,
    pub glass: QuickFillGlassStyle,
    pub open_seq: u64,
    pub anchor_u: f64,
    pub from_top: bool,
    pub items: Vec<QuickFillItem>,
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_get_config() -> VaultResult<QuickFillConfig> {
    Ok(quick_fill::load_config())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_set_config(
    app: AppHandle,
    config: QuickFillConfig,
) -> VaultResult<QuickFillConfig> {
    quick_fill::update_config(&app, config).map_err(VaultError::invalid)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_update_glass(
    app: AppHandle,
    glass: QuickFillGlassStyle,
) -> VaultResult<QuickFillGlassStyle> {
    quick_fill::update_glass_style(&app, glass).map_err(VaultError::invalid)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_toggle_preview(app: AppHandle) -> VaultResult<bool> {
    quick_fill::toggle_glass_preview_window(&app).map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_replay_animation(app: AppHandle) -> VaultResult<bool> {
    quick_fill::replay_preview_animation(&app).map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_capture_snapshot(app: AppHandle) -> VaultResult<String> {
    quick_fill::capture_window_snapshot(&app)
        .await
        .map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_set_warp_mode(
    app: AppHandle,
    warping: bool,
    alpha: Option<f64>,
    activate: Option<bool>,
) -> VaultResult<()> {
    quick_fill::set_window_warp_mode(
        &app,
        warping,
        alpha.unwrap_or(1.0),
        activate.unwrap_or(false),
    );
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_finish_close(
    app: AppHandle,
    close_seq: u64,
) -> VaultResult<()> {
    quick_fill::finish_animated_close(&app, close_seq);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_check_accessibility() -> VaultResult<bool> {
    Ok(quick_fill::is_accessibility_trusted())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_request_accessibility() -> VaultResult<bool> {
    Ok(quick_fill::request_accessibility_permission())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_open(app: AppHandle) -> VaultResult<()> {
    quick_fill::open_quick_fill_window(&app).map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_dismiss(
    app: AppHandle,
    restore_focus: Option<bool>,
) -> VaultResult<()> {
    quick_fill::hide_quick_fill_window(&app, restore_focus.unwrap_or(true));
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_resize(app: AppHandle, height: f64) -> VaultResult<()> {
    quick_fill::resize_quick_fill_window(&app, height);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_get_context(
    state: State<'_, VaultState>,
    qf: State<'_, QuickFillState>,
) -> VaultResult<QuickFillContextPayload> {
    let path = vault_path()?;
    let settings = settings(&state);
    let initialized = vault::is_initialized(&path)?;
    if !initialized {
        state.lock();
    }
    let session_id = state.session_id();
    let unlocked = session_id.is_some();
    let status = VaultStatus {
        initialized,
        unlocked,
        session_id,
        has_recovery: vault::has_recovery(&path)?,
        touch_id_available: touch_id::available(),
        touch_id_enabled: initialized && vault::has_touch_id(&path)?,
        auto_lock_secs: settings.auto_lock_secs,
        clipboard_clear_secs: settings.clipboard_clear_secs,
        retry_after_secs: state.retry_after_secs(),
    };
    let pick_meta = qf.active_pick_meta();
    let (mode, input_kind) = match &pick_meta {
        Some((_, _, _, kind)) => ("browser".to_string(), kind.clone()),
        None if qf.preview_pinned.load(Ordering::SeqCst) => ("preview".to_string(), "user_pass".to_string()),
        None => ("desktop".to_string(), "user_pass".to_string()),
    };
    let target = qf.get_target();
    let cfg = quick_fill::load_config();
    let items = if unlocked {
        let summaries = with_vault(&state, |conn, session| vault::list(conn, session))?;
        quick_fill::rank_items_for_context(&summaries, target.as_ref())
    } else {
        Vec::new()
    };

    let (anchor_u, from_top) = qf.get_anchor_meta();
    let open_seq = qf.current_session_seq();

    Ok(QuickFillContextPayload {
        status,
        mode,
        input_kind,
        target,
        accessibility_trusted: quick_fill::is_accessibility_trusted(),
        require_touch_id_on_fill: cfg.require_touch_id_on_fill,
        auto_submit: cfg.auto_submit,
        shortcut: cfg.shortcut,
        glass: cfg.glass,
        open_seq,
        anchor_u,
        from_top,
        items,
    })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_quick_fill_execute(
    app: AppHandle,
    state: State<'_, VaultState>,
    qf: State<'_, QuickFillState>,
    id: String,
    mode: String,
    auto_submit_override: Option<bool>,
) -> VaultResult<()> {
    let fill_mode = FillMode::parse(&mode).ok_or_else(|| {
        VaultError::invalid(crate::tr!(
            "无效的填充模式",
            "無效的填入模式",
            "Invalid fill mode"
        ))
    })?;

    let is_browser = qf.is_browser_mode();
    if !is_browser && !quick_fill::is_accessibility_trusted() {
        return Err(VaultError::invalid(crate::tr!(
            "尚未开启 macOS「辅助功能」权限，请先点击授权后再自动填充",
            "尚未開啟 macOS「輔助使用」權限，請先點擊授權後再自動填入",
            "macOS Accessibility permission is not enabled. Grant permission first to auto-fill."
        )));
    }

    // Validate item & read title first (without leaking secrets outside Rust).
    let item_title = with_vault(&state, |conn, session| {
        let detail = vault::detail(conn, session, &id)?;
        Ok(detail.summary.title)
    })?;

    let cfg = quick_fill::load_config();
    let need_touch_id = cfg.require_touch_id_on_fill
        && touch_id::available()
        && !qf.has_recent_touch_id();

    if need_touch_id {
        qf.authenticating.store(true, Ordering::SeqCst);
        let site = qf
            .get_target()
            .and_then(|t| t.page_host)
            .unwrap_or_else(|| crate::tr!("当前应用", "目前應用程式", "Current App").to_string());
        let reason = crate::tr_fmt!(
            "使用 Touch ID 为「{}」填入「{}」",
            "使用 Touch ID 為「{}」填入「{}」",
            "Use Touch ID to fill \"{1}\" for \"{0}\"",
            site,
            item_title
        );
        let auth_res = authenticate_owned(reason).await;
        qf.authenticating.store(false, Ordering::SeqCst);
        qf.mark_auth_ended();
        let _ = auth_res?;
        qf.mark_touch_id_verified();
    }

    if is_browser {
        let (username, password, totp) = with_vault(&state, |conn, session| {
            let user = match fill_mode {
                FillMode::UserPass | FillMode::UsernameOnly => {
                    vault::read_field(conn, session, &id, "username", unix_secs())?.0
                }
                _ => Zeroizing::new(String::new()),
            };
            let pass = match fill_mode {
                FillMode::UserPass | FillMode::PasswordOnly => {
                    vault::read_field(conn, session, &id, "password", unix_secs())?.0
                }
                _ => Zeroizing::new(String::new()),
            };
            let code = match fill_mode {
                FillMode::TotpOnly => vault::read_field(conn, session, &id, "totp", unix_secs())?.0,
                _ => Zeroizing::new(String::new()),
            };
            Ok((user, pass, code))
        })?;
        quick_fill::finish_browser_pick(
            &app,
            quick_fill::BrowserPickOutcome::Filled {
                mode,
                username,
                password,
                totp,
            },
        );
        return Ok(());
    }

    let target = qf.get_target().ok_or_else(|| {
        VaultError::invalid(crate::tr!(
            "未检测到目标应用窗口，请先切到浏览器或应用输入框再按快捷键唤出",
            "未偵測到目標應用程式視窗，請先切到瀏覽器或應用程式輸入框再按快捷鍵喚出",
            "No target app window detected. Focus a browser or app input field first and invoke Quick Fill with the shortcut."
        ))
    })?;

    let (username, secret) = with_vault(&state, |conn, session| {
        let user = vault::read_field(conn, session, &id, "username", unix_secs())?.0;
        let sec = match fill_mode {
            FillMode::UserPass | FillMode::PasswordOnly => {
                vault::read_field(conn, session, &id, "password", unix_secs())?.0
            }
            FillMode::TotpOnly => {
                vault::read_field(conn, session, &id, "totp", unix_secs())?.0
            }
            FillMode::UsernameOnly => Zeroizing::new(String::new()),
        };
        Ok((user, sec))
    })?;

    let auto_submit = auto_submit_override.unwrap_or(cfg.auto_submit);
    let target_pid = target.pid;
    let app_for_type = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        quick_fill::perform_auto_type(&app_for_type, target_pid, fill_mode, username, secret, auto_submit)
    })
    .await
    .map_err(VaultError::internal)?
    .map_err(VaultError::invalid)
}

// ==================== Chrome Extension Bridge & One-Click Installer ====================

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_chrome_ext_status(
    bridge: State<'_, BrowserBridgeState>,
) -> VaultResult<ChromeExtStatus> {
    browser_bridge::get_extension_status(&bridge).map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_chrome_ext_install(
    bridge: State<'_, BrowserBridgeState>,
) -> VaultResult<ChromeExtStatus> {
    browser_bridge::run_one_click_install(&bridge).map_err(VaultError::internal)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn vault_chrome_ext_reveal_dir(
    bridge: State<'_, BrowserBridgeState>,
) -> VaultResult<()> {
    browser_bridge::reveal_extension_dir(&bridge).map_err(VaultError::internal)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use serde_json::{json, Value};
    use tauri::api::ipc::CallbackFn;
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
    use tauri::{InvokePayload, Window};

    use super::*;

    const SUMMARY_KEYS: [&str; 13] =
        ["id", "title", "username", "host", "urls", "fields", "tags", "favorite", "has_password", "has_totp", "created_at", "updated_at", "deleted_at"];

    macro_rules! all_handlers {
        () => {
            tauri::generate_handler![
                vault_status,
                vault_setup,
                vault_unlock,
                vault_unlock_touch_id,
                vault_enable_touch_id,
                vault_disable_touch_id,
                vault_recover,
                vault_lock,
                vault_touch,
                vault_change_master_password,
                vault_create_recovery_key,
                vault_update_settings,
                vault_list,
                vault_get_item,
                vault_get_item_for_edit,
                vault_save_item,
                vault_deepseek_settings,
                vault_deepseek_save_settings,
                vault_start_import,
                vault_advance_import,
                vault_cancel_import,
                vault_import_draft,
                vault_set_favorite,
                vault_set_favorite_items,
                vault_trash_item,
                vault_trash_items,
                vault_restore_item,
                vault_restore_items,
                vault_delete_item,
                vault_delete_items,
                vault_empty_trash,
                vault_get_layout,
                vault_set_layout,
                vault_seed_test_items,
                vault_delete_test_items,
                vault_reveal,
                vault_copy,
                vault_copy_text,
                vault_totp,
                vault_generate_password,
                vault_password_strength,
                vault_audit,
                vault_backup_now,
                vault_open_backup_dir,
            ]
        };
    }

    fn invoke(window: &Window<MockRuntime>, cmd: &str, args: Value) -> Result<Value, Value> {
        get_ipc_response(
            window,
            InvokePayload {
                cmd: cmd.into(),
                tauri_module: None,
                callback: CallbackFn(0),
                error: CallbackFn(1),
                inner: args,
                invoke_key: Some(INVOKE_KEY.into()),
            },
        )
    }

    fn keys(value: &Value) -> BTreeSet<String> {
        value.as_object().unwrap_or_else(|| panic!("expected an object, got {value}")).keys().cloned().collect()
    }

    fn expect_keys(value: &Value, expected: &[&str]) {
        assert_eq!(keys(value), expected.iter().map(|key| key.to_string()).collect::<BTreeSet<_>>());
    }

    fn expect_error(result: Result<Value, Value>, code: &str) -> Value {
        let error = result.expect_err("command should fail");
        expect_keys(&error, &["code", "message", "retry_after_secs"]);
        assert_eq!(error["code"], code, "{error}");
        assert!(!error["message"].as_str().unwrap().is_empty());
        error
    }

    #[test]
    #[ignore = "shows the real system Touch ID prompt; run with: cargo test --locked touch_id_prompt_probe -- --ignored --nocapture"]
    fn touch_id_prompt_probe() {
        let dir = std::env::temp_dir().join(format!("racoon-vault-touch-id-probe-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        *global_variable::PATH_APP_DIR.lock().unwrap() = dir.to_string_lossy().into_owned();
        let app = mock_builder()
            .manage(VaultState::default())
            .invoke_handler(tauri::generate_handler![vault_setup, vault_enable_touch_id, vault_disable_touch_id])
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = app.get_window("main").unwrap();
        invoke(&window, "vault_setup", json!({"master_password": "correct horse battery staple", "with_recovery": false})).unwrap();

        let (sender, receiver) = std::sync::mpsc::channel();
        let prompt_window = window.clone();
        std::thread::spawn(move || {
            let _ = sender.send(invoke(&prompt_window, "vault_enable_touch_id", json!({})));
        });
        match receiver.recv_timeout(Duration::from_secs(12)) {
            Ok(result) => {
                println!("PROBE: vault_enable_touch_id returned {result:?}");
                let _ = invoke(&window, "vault_disable_touch_id", json!({}));
            }
            Err(_) => println!("PROBE: still waiting after 12 s, so the system prompt is on screen"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore = "serves the real vault commands over HTTP so the real frontend can run against them in WKWebView; see AGENTS.md"]
    fn ipc_bridge_for_webkit() {
        use std::io::{Read, Write};
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use std::time::Instant;

        let dir = std::env::temp_dir().join(format!("racoon-vault-bridge-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        *global_variable::PATH_APP_DIR.lock().unwrap() = dir.to_string_lossy().into_owned();
        let app = mock_builder().manage(VaultState::default()).invoke_handler(all_handlers!()).build(mock_context(noop_assets())).unwrap();
        let window = app.get_window("main").unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:47812").unwrap();
        let serial = Arc::new(AtomicUsize::new(10));
        let started = Instant::now();
        println!("BRIDGE listening on 127.0.0.1:47812");

        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut request = Vec::new();
            let mut chunk = [0u8; 16 * 1024];
            let body = loop {
                let read = stream.read(&mut chunk).unwrap_or(0);
                request.extend_from_slice(&chunk[..read]);
                let header_end = request.windows(4).position(|window| window == b"\r\n\r\n");
                if let Some(header_end) = header_end {
                    let head = String::from_utf8_lossy(&request[..header_end]).to_lowercase();
                    let length = head.lines().find_map(|line| line.strip_prefix("content-length:")).and_then(|value| value.trim().parse::<usize>().ok()).unwrap_or(0);
                    if request.len() >= header_end + 4 + length {
                        break request[header_end + 4..header_end + 4 + length].to_vec();
                    }
                }
                if read == 0 {
                    break Vec::new();
                }
            };
            let request: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let cmd = request["cmd"].as_str().unwrap_or_default().to_string();
            let respond = |mut stream: std::net::TcpStream, body: String| {
                let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = stream.write_all(body.as_bytes());
            };
            if cmd == "__shutdown" {
                respond(stream, json!({"ok": null}).to_string());
                break;
            }
            let window = window.clone();
            let id = serial.fetch_add(2, Ordering::SeqCst);
            std::thread::spawn(move || {
                let called = started.elapsed().as_millis();
                let result: Result<Value, Value> = get_ipc_response(
                    &window,
                    InvokePayload {
                        cmd: cmd.clone(),
                        tauri_module: None,
                        callback: CallbackFn(id),
                        error: CallbackFn(id + 1),
                        inner: request["args"].clone(),
                        invoke_key: Some(INVOKE_KEY.into()),
                    },
                );
                let outcome = match &result {
                    Ok(_) => "ok".to_string(),
                    Err(error) => format!("error {}", error["code"]),
                };
                println!("BRIDGE t+{called} ms {cmd} -> {outcome} after {} ms", started.elapsed().as_millis() - called);
                respond(stream, match result {
                    Ok(value) => json!({"ok": value}),
                    Err(error) => json!({"err": error}),
                }.to_string());
            });
        }

        if let Ok(vault_id) = vault_path().and_then(|path| vault::vault_id(&path)) {
            touch_id::delete_secret(&vault_id);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn frontend_payloads_round_trip_through_tauri_ipc() {
        let dir = std::env::temp_dir().join(format!("racoon-vault-ipc-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        *global_variable::PATH_APP_DIR.lock().unwrap() = dir.to_string_lossy().into_owned();

        let app = mock_builder()
            .manage(VaultState::default())
            .invoke_handler(all_handlers!())
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = app.get_window("main").unwrap();
        let call = |cmd: &str, args: Value| invoke(&window, cmd, args);
        let master = "correct horse battery staple";

        let mut status = call("vault_status", json!({})).unwrap();
        expect_keys(&status, &["initialized", "unlocked", "session_id", "has_recovery", "touch_id_available", "touch_id_enabled", "auto_lock_secs", "clipboard_clear_secs", "retry_after_secs"]);
        assert!(status["touch_id_available"].is_boolean());
        status.as_object_mut().unwrap().remove("touch_id_available");
        assert_eq!(status, json!({"initialized": false, "unlocked": false, "session_id": null, "has_recovery": false, "touch_id_enabled": false, "auto_lock_secs": 300, "clipboard_clear_secs": 30, "retry_after_secs": 0}));

        let options = json!({"length": 20, "lowercase": true, "uppercase": true, "digits": true, "symbols": true, "exclude_ambiguous": true});
        let generated = call("vault_generate_password", json!({"options": options})).unwrap();
        expect_keys(&generated, &["password", "strength"]);
        expect_keys(&generated["strength"], &["score", "crack_time"]);
        assert_eq!(generated["password"].as_str().unwrap().chars().count(), 20);
        expect_keys(&call("vault_password_strength", json!({"password": "password1"})).unwrap(), &["score", "crack_time"]);
        expect_error(call("vault_generate_password", json!({"options": {"length": 4, "lowercase": true, "uppercase": true, "digits": true, "symbols": true, "exclude_ambiguous": true}})), "invalid");

        expect_error(call("vault_list", json!({})), "locked");
        expect_error(call("vault_unlock", json!({"master_password": master})), "not_initialized");
        assert!(call("vault_setup", json!({"masterPassword": master, "withRecovery": true})).is_err(), "camelCase arguments must be rejected");
        expect_error(call("vault_setup", json!({"master_password": "short", "with_recovery": true})), "invalid");

        let setup = call("vault_setup", json!({"master_password": master, "with_recovery": true})).unwrap();
        expect_keys(&setup, &["recovery_key"]);
        let recovery_key = setup["recovery_key"].as_str().unwrap().to_string();
        assert_eq!(recovery_key.len(), 39);
        expect_error(call("vault_setup", json!({"master_password": master, "with_recovery": false})), "already_initialized");
        let status = call("vault_status", json!({})).unwrap();
        assert_eq!((&status["initialized"], &status["unlocked"], &status["has_recovery"]), (&json!(true), &json!(true), &json!(true)));
        assert_eq!(status["touch_id_enabled"], json!(false));
        assert_eq!(call("vault_disable_touch_id", json!({})).unwrap(), Value::Null);
        assert_eq!(call("vault_unlock_touch_id", json!({})).unwrap_err()["code"], json!("touch_id_unavailable"));

        let item = json!({
            "id": null,
            "title": "GitHub",
            "username": "octocat",
            "password": "password1",
            "urls": ["https://github.com/login", ""],
            "notes": "line one\nline two",
            "totp": "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
            "fields": [{"label": "PIN", "value": "4321", "hidden": true}, {"label": "Plan", "value": "Pro", "hidden": false}],
            "tags": ["dev"],
            "favorite": false,
        });
        let id = call("vault_save_item", json!({"item": item})).unwrap().as_str().unwrap().to_string();
        expect_error(call("vault_save_item", json!({"item": {"id": null, "title": "  ", "username": "", "password": "", "urls": [], "notes": "", "totp": "", "fields": [], "tags": [], "favorite": false}})), "invalid");

        let list = call("vault_list", json!({})).unwrap();
        assert_eq!(list.as_array().unwrap().len(), 1);
        expect_keys(&list[0], &SUMMARY_KEYS);
        assert_eq!(list[0]["urls"], json!(["https://github.com/login"]));
        assert_eq!(list[0]["fields"], json!([{"label": "PIN", "value": null, "hidden": true}, {"label": "Plan", "value": "Pro", "hidden": false}]));
        for secret in ["password1", "4321", "GEZDGNBVGY3TQOJQ", "line one"] {
            assert!(!list.to_string().contains(secret), "list must not expose {secret}");
        }
        assert_eq!((&list[0]["host"], &list[0]["has_totp"], &list[0]["deleted_at"]), (&json!("github.com"), &json!(true), &Value::Null));

        let detail = call("vault_get_item", json!({"id": id})).unwrap();
        let mut detail_keys = SUMMARY_KEYS.to_vec();
        detail_keys.extend(["notes", "password_strength", "password_changed_at", "history"]);
        expect_keys(&detail, &detail_keys);
        expect_keys(&detail["fields"][0], &["label", "value", "hidden"]);
        assert_eq!(detail["fields"], json!([{"label": "PIN", "value": null, "hidden": true}, {"label": "Plan", "value": "Pro", "hidden": false}]));
        expect_keys(&detail["password_strength"], &["score", "crack_time"]);
        assert_eq!(detail["history"], json!([]));
        assert!(!detail.to_string().contains("password1") && !detail.to_string().contains("4321"));
        expect_error(call("vault_get_item", json!({"id": "missing"})), "not_found");

        let mut editable = call("vault_get_item_for_edit", json!({"id": id})).unwrap();
        expect_keys(&editable, &["id", "title", "username", "password", "urls", "notes", "totp", "fields", "tags", "favorite"]);
        assert_eq!((&editable["id"], &editable["password"], &editable["urls"]), (&json!(id), &json!("password1"), &json!(["https://github.com/login"])));
        editable["password"] = json!("kT9#vLq2!xZr8@mWp4$dNs7^");
        assert_eq!(call("vault_save_item", json!({"item": editable})).unwrap(), json!(id));
        let history = call("vault_get_item", json!({"id": id})).unwrap()["history"].clone();
        assert_eq!(history.as_array().unwrap().len(), 1);
        assert!(history[0].is_u64());

        assert_eq!(call("vault_reveal", json!({"id": id, "field": "password"})).unwrap(), json!("kT9#vLq2!xZr8@mWp4$dNs7^"));
        assert_eq!(call("vault_reveal", json!({"id": id, "field": "field:0"})).unwrap(), json!("4321"));
        assert_eq!(call("vault_reveal", json!({"id": id, "field": "history:0"})).unwrap(), json!("password1"));
        expect_error(call("vault_reveal", json!({"id": id, "field": "field:7"})), "invalid");

        let totp = call("vault_totp", json!({"id": id})).unwrap();
        expect_keys(&totp, &["code", "period", "remaining"]);
        assert_eq!((totp["code"].as_str().unwrap().len(), &totp["period"]), (6, &json!(30)));

        assert_eq!(call("vault_seed_test_items", json!({"count": 10})).unwrap(), json!(10));
        assert_eq!(call("vault_list", json!({})).unwrap().as_array().unwrap().len(), 11);
        expect_error(call("vault_seed_test_items", json!({"count": 0})), "invalid");
        assert_eq!(call("vault_delete_test_items", json!({})).unwrap(), json!(10));
        assert_eq!(call("vault_list", json!({})).unwrap().as_array().unwrap().len(), 1);

        assert_eq!(call("vault_get_layout", json!({})).unwrap(), json!([]));
        assert_eq!(call("vault_set_layout", json!({"entries": [{"id": id, "col": 2, "row": -1}, {"id": "gone", "col": 0, "row": 0}], "removed": []})).unwrap(), Value::Null);
        assert_eq!(call("vault_set_layout", json!({"entries": [], "removed": ["gone"]})).unwrap(), Value::Null);
        assert_eq!(call("vault_get_layout", json!({})).unwrap(), json!([{"id": id, "col": 2, "row": -1}]));
        expect_error(call("vault_set_layout", json!({"entries": [{"id": id, "col": 99_000_000, "row": 0}], "removed": []})), "invalid");
        let point = json!({"x": -127.5, "y": 432.25, "z": 16});
        assert_eq!(call("vault_set_layout", json!({"entries": [{"id": id, "position": point}], "removed": []})).unwrap(), Value::Null);
        assert_eq!(call("vault_get_layout", json!({})).unwrap(), json!([{"id": id, "col": 0, "row": 0, "position": point}]));
        expect_error(call("vault_set_layout", json!({"entries": [{"id": id, "position": {"x": 1_000_000_001, "y": 0, "z": 3}}], "removed": []})), "invalid");

        assert_eq!(call("vault_set_favorite", json!({"id": id, "favorite": true})).unwrap(), Value::Null);
        assert_eq!(call("vault_list", json!({})).unwrap()[0]["favorite"], json!(true));

        let weak = call("vault_save_item", json!({"item": {"id": null, "title": "Weak", "username": "", "password": "password1", "urls": [], "notes": "", "totp": "", "fields": [], "tags": [], "favorite": false}})).unwrap();
        let audit = call("vault_audit", json!({})).unwrap();
        expect_keys(&audit, &["total", "weak", "reused", "old"]);
        assert_eq!((&audit["total"], audit["weak"].as_array().unwrap().len()), (&json!(2), 1));
        expect_keys(&audit["weak"][0], &["id", "title", "username", "score", "password_changed_at"]);
        assert_eq!(audit["reused"], json!([]));

        assert_eq!(call("vault_trash_item", json!({"id": weak})).unwrap(), Value::Null);
        assert!(call("vault_list", json!({})).unwrap().as_array().unwrap().iter().any(|entry| entry["deleted_at"].is_u64()));
        assert_eq!(call("vault_restore_item", json!({"id": weak})).unwrap(), Value::Null);
        expect_error(call("vault_delete_item", json!({"id": weak})), "not_found");
        assert_eq!(call("vault_set_favorite_items", json!({"ids": [id.clone(), weak.clone()], "favorite": false})).unwrap(), json!(1));
        assert_eq!(call("vault_set_favorite_items", json!({"ids": [id.clone()], "favorite": true})).unwrap(), json!(1));
        assert_eq!(call("vault_trash_items", json!({"ids": [weak.clone()]})).unwrap(), json!(1));
        assert_eq!(call("vault_restore_items", json!({"ids": [weak.clone()]})).unwrap(), json!(1));
        assert_eq!(call("vault_trash_items", json!({"ids": [weak.clone()]})).unwrap(), json!(1));
        assert_eq!(call("vault_delete_items", json!({"ids": [weak.clone()]})).unwrap(), json!(1));
        assert_eq!(call("vault_empty_trash", json!({})).unwrap(), json!(0));

        let draft_id = uuid::Uuid::new_v4().to_string();
        let import_session = call("vault_status", json!({})).unwrap()["session_id"].clone();
        let draft = json!({
            "session_id": import_session, "draft_id": draft_id, "item": {
            "id": id, "title": "Imported account", "password": "draft-password",
            "fields": [
                {"label": "PIN", "value": "draft-pin", "hidden": true},
                {"label": "IP 地址", "value": "192.0.2.42", "hidden": false},
            ],
        }});
        let imported = call("vault_import_draft", draft.clone()).unwrap();
        expect_keys(&imported, &SUMMARY_KEYS);
        assert_eq!(imported["id"], draft_id);
        assert_eq!(imported["fields"][0]["value"], Value::Null);
        assert_eq!(imported["fields"][1], json!({"label": "IP 地址", "value": "192.0.2.42", "hidden": false}));
        assert_eq!(imported["has_password"], true);
        assert_eq!(call("vault_import_draft", draft).unwrap(), imported);
        assert_eq!(call("vault_list", json!({})).unwrap().as_array().unwrap().len(), 2);

        let ds_initial = call("vault_deepseek_settings", json!({})).unwrap();
        expect_keys(&ds_initial, &["base_url", "model", "system_prompt", "configured"]);
        assert_eq!(ds_initial["configured"], json!(false));
        let ds_saved = call("vault_deepseek_save_settings", json!({
            "base_url": "https://example.test/v1/",
            "model": "deepseek-v4-flash",
            "api_key": "sk-ipc-test-secret",
            "system_prompt": "",
        })).unwrap();
        assert_eq!((&ds_saved["configured"], &ds_saved["base_url"]), (&json!(true), &json!("https://example.test/v1")));
        assert!(!ds_saved.to_string().contains("sk-ipc-test-secret"));
        let ds_updated = call("vault_deepseek_save_settings", json!({
            "base_url": "https://example.test/v1",
            "model": "deepseek-chat",
            "api_key": "",
            "system_prompt": "custom prompt",
        })).unwrap();
        assert_eq!((&ds_updated["configured"], &ds_updated["model"]), (&json!(true), &json!("deepseek-chat")));

        let consent_job_id = uuid::Uuid::new_v4().to_string();
        expect_error(call("vault_start_import", json!({
            "session_id": import_session,
            "job_id": consent_job_id,
            "text": "github user pass",
        })), "invalid");
        expect_error(call("vault_start_import", json!({
            "session_id": import_session,
            "job_id": consent_job_id,
            "text": "github user pass",
            "remote_consent_origin": "https://wrong.example.test",
        })), "invalid");
        assert_eq!(call("vault_start_import", json!({
            "session_id": import_session,
            "job_id": consent_job_id,
            "text": "github user pass",
            "remote_consent_origin": "https://example.test",
        })).unwrap(), Value::Null);
        assert_eq!(call("vault_cancel_import", json!({
            "session_id": import_session,
            "job_id": consent_job_id,
        })).unwrap(), Value::Null);

        assert_eq!(call("vault_update_settings", json!({"auto_lock_secs": 900, "clipboard_clear_secs": 60})).unwrap(), Value::Null);
        expect_error(call("vault_update_settings", json!({"auto_lock_secs": 1, "clipboard_clear_secs": 60})), "invalid");
        let status = call("vault_status", json!({})).unwrap();
        assert_eq!((&status["auto_lock_secs"], &status["clipboard_clear_secs"]), (&json!(900), &json!(60)));

        let backup = call("vault_backup_now", json!({})).unwrap();
        assert!(std::path::Path::new(backup.as_str().unwrap()).is_file());

        expect_error(call("vault_change_master_password", json!({"current_password": "wrong password", "new_password": "a brand new master"})), "wrong_password");
        assert_eq!(call("vault_change_master_password", json!({"current_password": master, "new_password": "a brand new master"})).unwrap(), Value::Null);
        let rotated_key = call("vault_create_recovery_key", json!({"master_password": "a brand new master"})).unwrap();
        assert_eq!(rotated_key.as_str().unwrap().len(), 39);
        assert_ne!(rotated_key.as_str().unwrap(), recovery_key);

        assert_eq!(call("vault_touch", json!({})).unwrap(), Value::Null);
        assert_eq!(call("vault_lock", json!({})).unwrap(), Value::Null);
        assert_eq!(call("vault_status", json!({})).unwrap()["unlocked"], json!(false));
        for (cmd, args) in [
            ("vault_list", json!({})),
            ("vault_deepseek_settings", json!({})),
            ("vault_deepseek_save_settings", json!({"base_url": "https://example.test/v1", "model": "deepseek-v4-flash", "api_key": "test-only", "system_prompt": "test prompt"})),
            ("vault_start_import", json!({"session_id": "test", "job_id": draft_id, "text": "test-only"})),
            ("vault_advance_import", json!({"session_id": "test", "job_id": draft_id, "revision": 0})),
            ("vault_import_draft", json!({"session_id": "test", "draft_id": draft_id, "item": {"title": "test-only"}})),
            ("vault_set_favorite_items", json!({"ids": [id.clone()], "favorite": true})),
            ("vault_trash_items", json!({"ids": [id.clone()]})),
            ("vault_restore_items", json!({"ids": [id.clone()]})),
            ("vault_delete_items", json!({"ids": [id.clone()]})),
            ("vault_get_item", json!({"id": id})),
            ("vault_reveal", json!({"id": id, "field": "password"})),
            ("vault_copy", json!({"id": id, "field": "password"})),
            ("vault_copy_text", json!({"text": "x", "sensitive": true})),
            ("vault_audit", json!({})),
            ("vault_get_layout", json!({})),
            ("vault_set_layout", json!({"entries": [], "removed": []})),
            ("vault_backup_now", json!({})),
            ("vault_open_backup_dir", json!({})),
            ("vault_change_master_password", json!({"current_password": "a brand new master", "new_password": "another new master"})),
        ] {
            expect_error(call(cmd, args), "locked");
        }

        let wrong = expect_error(call("vault_unlock", json!({"master_password": master})), "wrong_password");
        assert_eq!(wrong["retry_after_secs"], Value::Null);
        expect_error(call("vault_recover", json!({"recovery_key": recovery_key, "new_master_password": "recovered master"})), "wrong_recovery_key");
        assert_eq!(call("vault_unlock", json!({"master_password": "a brand new master"})).unwrap(), Value::Null);
        assert_eq!(call("vault_reveal", json!({"id": id, "field": "password"})).unwrap(), json!("kT9#vLq2!xZr8@mWp4$dNs7^"));
        call("vault_lock", json!({})).unwrap();
        assert_eq!(call("vault_recover", json!({"recovery_key": rotated_key, "new_master_password": "recovered master"})).unwrap(), Value::Null);
        assert_eq!(call("vault_status", json!({})).unwrap()["unlocked"], json!(true));
        assert_eq!(call("vault_list", json!({})).unwrap().as_array().unwrap().len(), 2);
        assert_eq!(call("vault_reveal", json!({"id": draft_id, "field": "password"})).unwrap(), json!("draft-password"));
        assert_eq!(call("vault_deepseek_settings", json!({})).unwrap()["configured"], json!(true));

        call("vault_lock", json!({})).unwrap();
        for _ in 0..3 {
            expect_error(call("vault_unlock", json!({"master_password": "definitely wrong"})), "wrong_password");
        }
        let throttled = expect_error(call("vault_unlock", json!({"master_password": "recovered master"})), "throttled");
        assert!(throttled["retry_after_secs"].as_u64().is_some_and(|secs| (1..=5).contains(&secs)), "{throttled}");
        assert!(call("vault_status", json!({})).unwrap()["retry_after_secs"].as_u64().unwrap() >= 1);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
