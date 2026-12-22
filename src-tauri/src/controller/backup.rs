use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::services::backup::{
    self, BackupConfig, BackupCreateResult, BackupExportReport, BackupOverview,
    BackupRestoreReport, BackupSnapshotSummary, BackupVerifyReport, EVENT_BACKUP_UPDATED,
};
use crate::services::cloud_sync::{
    self,
    engine::{CloudSyncRunReport, SyncOptions},
    scheduler, EVENT_NOTES_CHANGED, EVENT_SYNC_STATUS_CHANGED,
};
use crate::services::vault::state::VaultState;

#[derive(Debug, Clone, Serialize)]
pub struct BackupRestoreResponse {
    pub restore: BackupRestoreReport,
    pub cloud_override_report: Option<CloudSyncRunReport>,
    pub cloud_paused_notice: Option<String>,
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_get_overview() -> Result<BackupOverview, String> {
    tokio::task::spawn_blocking(backup::get_overview)
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "读取备份概览失败: {}",
                "讀取備份概覽失敗: {}",
                "Failed to load backup overview: {}",
                e
            )
        })?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_save_config(config: BackupConfig) -> Result<BackupOverview, String> {
    tokio::task::spawn_blocking(move || {
        backup::save_config(&config)?;
        backup::get_overview()
    })
    .await
    .map_err(|e| {
        crate::tr_fmt!(
            "保存备份配置失败: {}",
            "儲存備份設定失敗: {}",
            "Failed to save backup settings: {}",
            e
        )
    })?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_create_now(
    app: AppHandle,
    note: Option<String>,
) -> Result<BackupCreateResult, String> {
    let label = note.unwrap_or_default();
    let res = tokio::task::spawn_blocking(move || backup::create_manual_snapshot_dedup(&label))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "创建完整备份失败: {}",
                "建立完整備份失敗: {}",
                "Failed to create full backup: {}",
                e
            )
        })??;
    if res.created {
        let _ = app.emit_all(EVENT_BACKUP_UPDATED, &res.snapshot);
    }
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_verify_snapshot(snapshot_id: String) -> Result<BackupVerifyReport, String> {
    tokio::task::spawn_blocking(move || backup::verify_snapshot(&snapshot_id))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "校验备份失败: {}",
                "驗證備份失敗: {}",
                "Failed to verify backup: {}",
                e
            )
        })?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_restore_snapshot(
    app: AppHandle,
    vault_state: State<'_, VaultState>,
    snapshot_id: String,
    create_safety_backup: bool,
    override_cloud: bool,
) -> Result<BackupRestoreResponse, String> {
    // Capture current cloud transport credentials & backup settings before overwriting DB
    let live_cloud_cfg = cloud_sync::load_stored_config();
    let live_backup_cfg = backup::load_config();
    let had_saved_cloud = !live_cloud_cfg.endpoint_url.trim().is_empty();
    let had_active_cloud = live_cloud_cfg.enabled && had_saved_cloud && live_cloud_cfg.sync_initialized;

    // Pause background auto-sync during file replacement so nothing races with restore
    scheduler::reset_runtime_state();

    let sid = snapshot_id.clone();
    let restore = tokio::task::spawn_blocking(move || {
        backup::restore_snapshot(&sid, create_safety_backup)
    })
    .await
    .map_err(|e| {
        crate::tr_fmt!(
            "恢复备份失败: {}",
            "還原備份失敗: {}",
            "Failed to restore backup: {}",
            e
        )
    })??;

    // Preserve active backup config & live cloud connection credentials (endpoint/token/mTLS/SMK)
    // so restoring an older snapshot doesn't break Cloudflare connectivity or backup path!
    let _ = backup::save_config(&live_backup_cfg);
    if had_saved_cloud {
        let mut merged = cloud_sync::load_stored_config();
        merged.enabled = live_cloud_cfg.enabled;
        merged.endpoint_url = live_cloud_cfg.endpoint_url;
        merged.account_id = live_cloud_cfg.account_id;
        merged.account_name = live_cloud_cfg.account_name;
        merged.worker_name = live_cloud_cfg.worker_name;
        merged.d1_database_id = live_cloud_cfg.d1_database_id;
        merged.d1_database_name = live_cloud_cfg.d1_database_name;
        merged.r2_enabled = live_cloud_cfg.r2_enabled;
        merged.r2_bucket_name = live_cloud_cfg.r2_bucket_name;
        merged.custom_domain = live_cloud_cfg.custom_domain;
        merged.zone_id = live_cloud_cfg.zone_id;
        merged.zone_name = live_cloud_cfg.zone_name;
        merged.bootstrap_token = live_cloud_cfg.bootstrap_token;
        merged.saved_cf_token = live_cloud_cfg.saved_cf_token;
        merged.deployed_version = live_cloud_cfg.deployed_version;
        merged.sync_initialized = live_cloud_cfg.sync_initialized;
        merged.sync_salt_b64 = live_cloud_cfg.sync_salt_b64;
        merged.sync_master_key_b64 = live_cloud_cfg.sync_master_key_b64;
        merged.sync_auth_proof_hex = live_cloud_cfg.sync_auth_proof_hex;
        merged.mtls_desktop_pem_b64 = live_cloud_cfg.mtls_desktop_pem_b64;
        merged.mtls_desktop_serial = live_cloud_cfg.mtls_desktop_serial;
        merged.mtls_desktop_cf_id = live_cloud_cfg.mtls_desktop_cf_id;
        merged.safety_guard_enabled = live_cloud_cfg.safety_guard_enabled;
        merged.safety_max_delete_count = live_cloud_cfg.safety_max_delete_count;
        merged.safety_max_delete_pct = live_cloud_cfg.safety_max_delete_pct;
        merged.safety_protect_shrink = live_cloud_cfg.safety_protect_shrink;
        merged.safety_detect_cloud_reset = live_cloud_cfg.safety_detect_cloud_reset;
        if had_active_cloud && !override_cloud {
            merged.auto_sync_paused_kind = Some("restore_guard".into());
            merged.auto_sync_paused_reason = Some(
                crate::tr!(
                    "已从本地快照恢复数据：为防止云端旧记录立即覆盖刚恢复的内容，后台自动同步已自动暂停。确认数据无误后，可在云同步页选择「以本地覆盖云端」或恢复同步。",
                    "已從本機快照還原資料：為防止雲端舊記錄立即覆蓋剛還原的內容，背景自動同步已自動暫停。確認資料無誤後，可在雲端同步頁選擇「以本機覆蓋雲端」或恢復同步。",
                    "Data restored from local snapshot: background auto-sync has been automatically paused to prevent older cloud records from overwriting your restored data. Once verified, choose \"Override Cloud with Local\" or resume sync in Cloud Sync settings."
                )
                .to_string(),
            );
        }
        let _ = cloud_sync::save_stored_config(&merged);
    }

    let mut cloud_override_report: Option<CloudSyncRunReport> = None;
    let mut cloud_paused_notice: Option<String> = None;

    if had_active_cloud {
        if override_cloud {
            let rep = scheduler::run_sync_with_options(
                &app,
                &vault_state,
                true,
                SyncOptions {
                    bypass_safety_guard: true,
                    force_push_local_authority: true,
                    force_pull_cloud_authority: false,
                },
            )
            .await?;
            cloud_override_report = Some(rep);
        } else {
            cloud_paused_notice = Some(
                crate::tr!(
                    "已暂时暂停后台云同步，防止云端脏数据立刻把刚恢复的本地数据盖掉。",
                    "已暫時暫停背景雲端同步，防止雲端舊資料立刻覆蓋剛還原的本機資料。",
                    "Background cloud sync has been temporarily paused to prevent stale cloud data from overwriting the newly restored local data."
                )
                .to_string(),
            );
        }
    }

    let _ = app.emit_all(EVENT_BACKUP_UPDATED, &restore);
    let _ = app.emit_all(EVENT_NOTES_CHANGED, serde_json::json!({ "restored": true }));
    let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &cloud_sync::get_public_status());

    Ok(BackupRestoreResponse {
        restore,
        cloud_override_report,
        cloud_paused_notice,
    })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_delete_snapshot(
    app: AppHandle,
    snapshot_id: String,
) -> Result<usize, String> {
    let gc = tokio::task::spawn_blocking(move || backup::delete_snapshot(&snapshot_id))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "删除快照失败: {}",
                "刪除快照失敗: {}",
                "Failed to delete snapshot: {}",
                e
            )
        })??;
    let _ = app.emit_all(EVENT_BACKUP_UPDATED, serde_json::json!({ "deleted": true }));
    Ok(gc)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_export_bundle(
    snapshot_id: String,
    dest_path: String,
) -> Result<BackupExportReport, String> {
    let dest = PathBuf::from(dest_path);
    tokio::task::spawn_blocking(move || backup::export_snapshot_bundle(&snapshot_id, &dest))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "导出备份包失败: {}",
                "匯出備份包失敗: {}",
                "Failed to export backup bundle: {}",
                e
            )
        })?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn backup_import_bundle(
    app: AppHandle,
    src_path: String,
) -> Result<BackupSnapshotSummary, String> {
    let src = PathBuf::from(src_path);
    let snap = tokio::task::spawn_blocking(move || backup::import_snapshot_bundle(&src))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "导入备份包失败: {}",
                "匯入備份包失敗: {}",
                "Failed to import backup bundle: {}",
                e
            )
        })??;
    let _ = app.emit_all(EVENT_BACKUP_UPDATED, &snap);
    Ok(snap)
}

#[tauri::command(rename_all = "snake_case")]
pub fn backup_open_dir() -> Result<String, String> {
    backup::open_backup_dir_in_finder()
}

#[tauri::command(rename_all = "snake_case")]
pub fn backup_delete_legacy_bin(filename: String) -> Result<(), String> {
    backup::delete_legacy_bin(&filename)
}
