use tauri::{AppHandle, Manager, State};

use crate::services::cloud_sync::{
    self,
    cloudflare::{
        self, CloudDeployRequest, CloudDeployResult, CloudHealthReport, CloudPreflightReport,
        SubdomainCheckResult,
    },
    collab::{self, CollabContextInfo},
    engine::{self, CloudQuotaSnapshot, CloudSyncRunReport},
    mtls::{self, CloudMtlsIssueResult, CloudMtlsState},
    scheduler, CloudPresenceSnapshot, CloudSyncPublicStatus,
};
use crate::services::vault::state::VaultState;

fn resolve_token(passed: Option<String>) -> Result<String, String> {
    if let Some(tok) = passed.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return Ok(tok);
    }
    cloud_sync::saved_cf_token().map(|z| z.to_string()).ok_or_else(|| {
        crate::tr!(
            "请输入 Cloudflare API 令牌",
            "請輸入 Cloudflare API 權杖",
            "Please enter your Cloudflare API token"
        )
        .to_string()
    })
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_get_status() -> Result<CloudSyncPublicStatus, String> {
    Ok(cloud_sync::get_public_status())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_preflight(
    token: Option<String>,
    account_id: Option<String>,
) -> Result<CloudPreflightReport, String> {
    let tok = resolve_token(token)?;
    cloudflare::preflight_token(&tok, account_id.as_deref()).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_check_subdomain(
    token: Option<String>,
    account_id: String,
    zone_id: String,
    zone_name: String,
    subdomain: String,
) -> Result<SubdomainCheckResult, String> {
    let tok = resolve_token(token)?;
    cloudflare::check_subdomain_availability(&tok, &account_id, &zone_id, &zone_name, &subdomain)
        .await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_deploy(
    app: AppHandle,
    req: CloudDeployRequest,
) -> Result<CloudDeployResult, String> {
    cloudflare::deploy_one_click(&app, req).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_check_health(endpoint_url: String) -> Result<CloudHealthReport, String> {
    cloudflare::check_endpoint_health(&endpoint_url).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_connect_existing(
    endpoint_url: String,
    account_id: Option<String>,
    account_name: Option<String>,
    token_to_save: Option<String>,
) -> Result<CloudSyncPublicStatus, String> {
    cloudflare::connect_existing_endpoint(&endpoint_url, account_id, account_name, token_to_save)
        .await
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_disconnect() -> Result<CloudSyncPublicStatus, String> {
    cloud_sync::clear_stored_config()?;
    Ok(cloud_sync::get_public_status())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_setup_encryption(
    passphrase: String,
) -> Result<CloudSyncPublicStatus, String> {
    engine::setup_or_unlock_sync(&passphrase).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_now(
    app: AppHandle,
    vault_state: State<'_, VaultState>,
) -> Result<CloudSyncRunReport, String> {
    scheduler::run_sync_exclusive(&app, &vault_state, true).await
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_set_enabled(
    app: AppHandle,
    enabled: bool,
) -> Result<CloudSyncPublicStatus, String> {
    scheduler::set_cloud_enabled(&app, enabled)
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_set_auto_sync(
    app: AppHandle,
    enabled: bool,
) -> Result<CloudSyncPublicStatus, String> {
    scheduler::set_auto_sync_enabled(&app, enabled)
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_resume_auto_sync(app: AppHandle) -> Result<CloudSyncPublicStatus, String> {
    scheduler::resume_auto_sync(&app)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_get_quota(
    force_calibrate: Option<bool>,
) -> Result<CloudQuotaSnapshot, String> {
    engine::fetch_quota_with_options(force_calibrate.unwrap_or(false)).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_set_quota_policy(
    warn_pct: u8,
    stop_pct: u8,
    hard_stop: bool,
) -> Result<CloudQuotaSnapshot, String> {
    engine::update_quota_policy(warn_pct, stop_pct, hard_stop).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_get_presence(app: AppHandle) -> Result<CloudPresenceSnapshot, String> {
    match scheduler::fetch_remote_presence(Some(&app)).await? {
        Some(snap) => Ok(snap),
        None => Ok(CloudPresenceSnapshot::default()),
    }
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_get_state() -> Result<CloudMtlsState, String> {
    mtls::get_mtls_state().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_enable_hostname() -> Result<CloudMtlsState, String> {
    mtls::enable_mtls_and_setup_desktop().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_issue_desktop(validity_days: Option<u32>) -> Result<CloudMtlsState, String> {
    mtls::issue_desktop_cert(validity_days.unwrap_or(1095)).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_issue_device(
    label: String,
    validity_days: Option<u32>,
) -> Result<CloudMtlsIssueResult, String> {
    mtls::issue_device_cert(label, validity_days.unwrap_or(1095)).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_revoke_cert(
    serial: String,
    cf_cert_id: String,
) -> Result<CloudMtlsState, String> {
    mtls::revoke_cert(serial, cf_cert_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_mtls_set_strict(strict_mode: bool) -> Result<CloudMtlsState, String> {
    mtls::set_strict_mode(strict_mode).await
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_collab_get_context() -> Result<CollabContextInfo, String> {
    Ok(collab::get_collab_context())
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_collab_join(
    app: AppHandle,
    room_id: String,
    peer_id: String,
) -> Result<(), String> {
    collab::join_room(app, room_id, peer_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_collab_send(room_id: String, data_b64: String) -> Result<(), String> {
    collab::send_frame(&room_id, &data_b64)
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_collab_leave(room_id: String) -> Result<(), String> {
    collab::leave_room(&room_id);
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_set_safety_policy(
    app: AppHandle,
    enabled: bool,
    max_delete_count: usize,
    max_delete_pct: u8,
    protect_shrink: bool,
    detect_cloud_reset: bool,
) -> Result<CloudSyncPublicStatus, String> {
    let status = cloud_sync::update_safety_policy(
        enabled,
        max_delete_count,
        max_delete_pct,
        protect_shrink,
        detect_cloud_reset,
    )?;
    let _ = app.emit_all(cloud_sync::EVENT_SYNC_STATUS_CHANGED, &status);
    Ok(status)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_resolve_safety_alert(
    app: AppHandle,
    vault_state: State<'_, VaultState>,
    action: String,
) -> Result<CloudSyncRunReport, String> {
    match action.trim() {
        "approve_once" => {
            scheduler::run_sync_with_options(
                &app,
                &vault_state,
                true,
                engine::SyncOptions {
                    bypass_safety_guard: true,
                    force_push_local_authority: false,
                    force_pull_cloud_authority: false,
                },
            )
            .await
        }
        "override_cloud" => {
            scheduler::run_sync_with_options(
                &app,
                &vault_state,
                true,
                engine::SyncOptions {
                    bypass_safety_guard: true,
                    force_push_local_authority: true,
                    force_pull_cloud_authority: false,
                },
            )
            .await
        }
        "restore_from_cloud" => {
            scheduler::run_sync_with_options(
                &app,
                &vault_state,
                true,
                engine::SyncOptions {
                    bypass_safety_guard: false,
                    force_push_local_authority: false,
                    force_pull_cloud_authority: true,
                },
            )
            .await
        }
        "dismiss" => {
            let mut cfg = cloud_sync::load_stored_config();
            cfg.safety_guard_alert = None;
            cloud_sync::save_stored_config(&cfg)?;
            let status = cloud_sync::get_public_status();
            let _ = app.emit_all(cloud_sync::EVENT_SYNC_STATUS_CHANGED, &status);
            Ok(CloudSyncRunReport {
                ok: true,
                pulled: 0,
                pushed: 0,
                assets_uploaded: 0,
                assets_downloaded: 0,
                vault_synced: false,
                stop_loss_tripped: false,
                safety_guard_tripped: false,
                safety_alert: None,
                latest_rev: status.last_sync_rev,
                message: crate::tr!(
                    "已关闭安全警报（后台自动同步保持暂停，确认无误后可手动恢复）",
                    "已關閉安全警報（背景自動同步維持暫停，確認無誤後可手動恢復）",
                    "Safety alert dismissed (background auto-sync remains paused; resume manually once verified)"
                )
                .to_string(),
                quota: None,
                status,
            })
        }
        other => Err(crate::tr_fmt!(
            "未知的安全警报处理动作: {}",
            "未知的安全警報處理動作: {}",
            "Unknown safety alert action: {}",
            other
        )),
    }
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_list_r2_snapshots() -> Result<engine::CloudR2SnapshotsOverview, String> {
    engine::list_cloud_r2_snapshots().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_create_r2_snapshot(
    note: Option<String>,
) -> Result<engine::CloudR2SnapshotCreateResult, String> {
    engine::create_cloud_r2_snapshot(note).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_restore_r2_snapshot(
    app: AppHandle,
    vault_state: State<'_, VaultState>,
    snapshot_id: String,
    create_safety_snapshot: Option<bool>,
) -> Result<engine::CloudR2SnapshotRestoreResult, String> {
    let want_safety = create_safety_snapshot.unwrap_or(true);
    if want_safety {
        let note = format!("恢复备份 {} 前自动保护", snapshot_id);
        let _ = tokio::task::spawn_blocking(move || {
            crate::services::backup::create_snapshot("pre_restore", &note)
        })
        .await;
    }

    let mut res = engine::restore_cloud_r2_snapshot(&snapshot_id, want_safety).await?;

    let sync_rep = scheduler::run_sync_with_options(
        &app,
        &vault_state,
        true,
        engine::SyncOptions {
            bypass_safety_guard: true,
            force_push_local_authority: false,
            force_pull_cloud_authority: false,
        },
    )
    .await;

    match sync_rep {
        Ok(rep) if rep.ok => {
            res.message = crate::tr!("数据恢复完成", "資料還原完成", "Data restore complete").to_string();
        }
        Ok(rep) => {
            return Err(crate::tr_fmt!(
                "恢复后同步本地数据未完成: {}",
                "還原後同步本機資料未完成: {}",
                "Local data sync after restore did not complete: {}",
                rep.message
            ));
        }
        Err(err) => {
            return Err(crate::tr_fmt!(
                "恢复后同步本地数据失败: {}",
                "還原後同步本機資料失敗: {}",
                "Failed to sync local data after restore: {}",
                err
            ));
        }
    }

    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_delete_r2_snapshot(snapshot_id: String) -> Result<(), String> {
    engine::delete_cloud_r2_snapshot(&snapshot_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn cloud_sync_gc_orphan_assets(
    dry_run: Option<bool>,
    include_local: Option<bool>,
    include_zombie_note_images: Option<bool>,
) -> Result<engine::CloudR2GcReport, String> {
    engine::gc_orphan_r2_assets(
        dry_run.unwrap_or(true),
        include_local.unwrap_or(true),
        include_zombie_note_images.unwrap_or(false),
    )
    .await
}

#[tauri::command(rename_all = "snake_case")]
pub fn cloud_sync_submit_yjs_merge(
    req_id: String,
    ok: bool,
    merged_title: String,
    merged_content: String,
    merged_state_b64: String,
) -> Result<(), String> {
    engine::submit_yjs_merge_response(
        &req_id,
        engine::YjsMergeResponse {
            ok,
            merged_title,
            merged_content,
            merged_state_b64,
        },
    );
    Ok(())
}
