//! Resilient Background Auto-Sync Scheduler for Racoon Cloud.
//!
//! Designed specifically for offline-first desktop safety and Cloudflare Free-Tier frugality:
//! 1. Single-flight mutual exclusion: never runs two sync jobs concurrently; changes made while
//!    a sync is running are coalesced into one trailing debounced pass.
//! 2. Local write debouncing (8 seconds): rapid edits collapse into a single minimal delta push.
//! 3. Ultra-lightweight remote watcher (every 120s): calls `GET /api/sync/status` (0 D1 writes!)
//!    and ONLY runs a full delta sync when `cloud.latest_rev > local.last_sync_rev`.
//! 4. Failure classification & protection:
//!    - Manual cloud shutdown / Worker deleted / 404 / 401 / 409 -> immediately auto-pauses
//!      background sync with a clear diagnostic message (0 wasted retries, local app 100% unaffected).
//!    - Free-tier stop-loss (HTTP 429 `quota_stop_loss`) -> immediately auto-pauses until user
//!      resumes or next UTC day.
//!    - Transient network / proxy / timeout / 5xx errors -> exponential backoff
//!      (30s -> 60s -> 120s -> 300s -> 900s), auto-pausing after 5 consecutive failures so an
//!      offline Mac never spins or drains battery.
//! 5. Zero data loss across offline windows: because sync uses content SHA-256 fingerprints +
//!    monotonic server `rev`, any changes accumulated while offline or paused are reconciled
//!    automatically the moment sync resumes.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use lazy_static::lazy_static;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use super::{
    desktop_client_identity,
    engine::{self, CloudSyncRunReport},
    load_stored_config, save_stored_config, CloudPresenceSnapshot, CloudSyncPublicStatus,
    BUNDLED_CLOUD_VERSION, EVENT_PRESENCE_CHANGED, EVENT_SYNC_STATUS_CHANGED,
};
use crate::services::vault::state::VaultState;

const DEBOUNCE_SECS: u64 = 8;
const POLL_INTERVAL_SECS: u64 = 120;
const STARTUP_DELAY_SECS: u64 = 6;
const MAX_CONSECUTIVE_TRANSIENT_FAILURES: u32 = 5;
const BACKOFF_SCHEDULE_SECS: [u64; 5] = [30, 60, 120, 300, 900];

#[derive(Default)]
struct RuntimeInner {
    in_flight: bool,
    pending_local_change: bool,
    debounce_deadline: Option<Instant>,
    consecutive_failures: u32,
    next_allowed_at: Option<Instant>,
    last_remote_probe: Option<Instant>,
    last_cloud_converged: bool,
    started: bool,
}

lazy_static! {
    static ref RUNTIME: Mutex<RuntimeInner> = Mutex::new(RuntimeInner::default());
}

#[derive(Debug, Clone, Copy)]
pub struct RuntimeSnapshot {
    pub in_flight: bool,
    pub consecutive_failures: u32,
    pub next_retry_in_secs: Option<u64>,
}

pub fn runtime_snapshot() -> RuntimeSnapshot {
    let inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
    let now = Instant::now();
    let next_retry = inner
        .next_allowed_at
        .and_then(|at| at.checked_duration_since(now))
        .map(|d| d.as_secs().max(1));
    RuntimeSnapshot {
        in_flight: inner.in_flight,
        consecutive_failures: inner.consecutive_failures,
        next_retry_in_secs: next_retry,
    }
}

pub fn reset_runtime_state() {
    let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
    inner.pending_local_change = false;
    inner.debounce_deadline = None;
    inner.consecutive_failures = 0;
    inner.next_allowed_at = None;
    inner.last_cloud_converged = false;
}

/// Called by local write controllers (Note / Bookmark / Vault save or unlock).
/// Always marks local data mutation for stability-driven auto-backup (works even in local-only
/// no-cloud mode), and schedules debounced delta sync when cloud sync is active.
pub fn notify_local_change() {
    crate::services::backup::mark_local_data_mutated();

    let cfg = load_stored_config();
    if !cfg.enabled
        || cfg.endpoint_url.trim().is_empty()
        || !cfg.sync_initialized
        || !cfg.auto_sync_enabled
        || cfg.auto_sync_paused_reason.is_some()
    {
        return;
    }
    let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
    inner.pending_local_change = true;
    inner.last_cloud_converged = false;
    inner.debounce_deadline = Some(Instant::now() + Duration::from_secs(DEBOUNCE_SECS));
}

pub fn set_cloud_enabled(app: &AppHandle, enabled: bool) -> Result<CloudSyncPublicStatus, String> {
    let mut cfg = load_stored_config();
    cfg.enabled = enabled;
    if !enabled {
        reset_runtime_state();
        super::collab::leave_all_rooms();
    } else if !cfg.endpoint_url.trim().is_empty()
        && cfg.sync_initialized
        && cfg.auto_sync_enabled
        && cfg.auto_sync_paused_reason.is_none()
    {
        let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
        inner.consecutive_failures = 0;
        inner.next_allowed_at = None;
        inner.pending_local_change = true;
        inner.debounce_deadline = Some(Instant::now() + Duration::from_secs(2));
    }
    save_stored_config(&cfg)?;
    let status = super::get_public_status();
    let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &status);
    if !enabled {
        let _ = app.emit_all(EVENT_PRESENCE_CHANGED, &CloudPresenceSnapshot::default());
    }
    Ok(status)
}

pub fn set_auto_sync_enabled(app: &AppHandle, enabled: bool) -> Result<CloudSyncPublicStatus, String> {
    let mut cfg = load_stored_config();
    cfg.auto_sync_enabled = enabled;
    if enabled {
        // Re-enabling clears any previous auto-pause and backoff so user can recover cleanly
        cfg.auto_sync_paused_reason = None;
        cfg.auto_sync_paused_kind = None;
        cfg.last_sync_error = None;
        let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
        inner.consecutive_failures = 0;
        inner.next_allowed_at = None;
        inner.pending_local_change = true;
        inner.debounce_deadline = Some(Instant::now() + Duration::from_secs(2));
    } else {
        reset_runtime_state();
    }
    save_stored_config(&cfg)?;
    let status = super::get_public_status();
    let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &status);
    Ok(status)
}

pub fn resume_auto_sync(app: &AppHandle) -> Result<CloudSyncPublicStatus, String> {
    set_auto_sync_enabled(app, true)
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum FailureClass {
    CloudGone,
    AuthFailed,
    StopLoss,
    VaultLocked,
    TransientNetwork,
}

fn classify_error(err: &str) -> FailureClass {
    let lower = err.to_ascii_lowercase();
    if lower.contains("已锁定")
        || lower.contains("已鎖定")
        || lower.contains("vault locked")
        || lower.contains("app is locked")
    {
        return FailureClass::VaultLocked;
    }
    if lower.contains("止损熔断")
        || lower.contains("止損熔斷")
        || lower.contains("stop-loss")
        || lower.contains("quota_stop_loss")
        || lower.contains("http 429")
    {
        return FailureClass::StopLoss;
    }
    if lower.contains("http 401")
        || lower.contains("invalid sync credentials")
        || lower.contains("主密码不正确")
        || lower.contains("主密碼不正確")
        || lower.contains("incorrect cloud sync master password")
    {
        return FailureClass::AuthFailed;
    }
    if lower.contains("http 404")
        || lower.contains("http 409")
        || lower.contains("not_initialized")
        || lower.contains("dns error")
        || lower.contains("failed to lookup address")
        || lower.contains("no such host")
        || lower.contains("worker")
        || lower.contains("d1 database binding")
    {
        return FailureClass::CloudGone;
    }
    FailureClass::TransientNetwork
}

fn friendly_pause_message(kind: &FailureClass, raw: &str) -> (String, String) {
    match kind {
        FailureClass::CloudGone => (
            "cloud_gone".into(),
            crate::tr_fmt!(
                "检测到云端节点已关闭、未初始化或被删除，已自动暂停后台同步（本地数据完全不受影响）：{}",
                "偵測到雲端節點已關閉、未初始化或已刪除，已自動暫停背景同步（本機資料完全不受影響）：{}",
                "Detected that the cloud endpoint is shut down, uninitialized, or deleted. Background sync has been automatically paused (your local data is unaffected): {}",
                raw
            ),
        ),
        FailureClass::AuthFailed => (
            "auth_failed".into(),
            crate::tr!(
                "云端密钥校验未通过（可能云端已被重置或更换了同步密码），已自动暂停后台同步，请检查配置后恢复",
                "雲端金鑰驗證未通過（可能雲端已重設或更換同步密碼），已自動暫停背景同步，請檢查設定後恢復",
                "Cloud key verification failed (the cloud may have been reset or the sync password changed). Background sync has been automatically paused; please check your settings before resuming"
            )
            .into(),
        ),
        FailureClass::StopLoss => (
            "stop_loss".into(),
            raw.to_string(),
        ),
        FailureClass::VaultLocked => (
            "vault_locked".into(),
            raw.to_string(),
        ),
        FailureClass::TransientNetwork => (
            "network_backoff".into(),
            crate::tr_fmt!(
                "连续多次无法连接云端节点（网络断开或代理异常），已自动休眠后台同步以节省资源；恢复网络后可一键重启同步（最近错误：{}）",
                "連續多次無法連線雲端節點（網路中斷或代理異常），已自動休眠背景同步以節省資源；網路恢復後可一鍵重新啟動同步（最近錯誤：{}）",
                "Repeatedly failed to reach the cloud endpoint (network offline or proxy error). Background sync has been put to sleep to save resources; resume sync once your connection is restored (last error: {})",
                raw
            ),
        ),
    }
}

/// Runs a single-flight sync (used by both manual "Sync Now" and background auto-sync).
pub async fn run_sync_exclusive(
    app: &AppHandle,
    vault_state: &VaultState,
    manual: bool,
) -> Result<CloudSyncRunReport, String> {
    run_sync_with_options(app, vault_state, manual, engine::SyncOptions::default()).await
}

pub async fn run_sync_with_options(
    app: &AppHandle,
    vault_state: &VaultState,
    manual: bool,
    opts: engine::SyncOptions,
) -> Result<CloudSyncRunReport, String> {
    // Acquire single-flight lock
    {
        let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
        if inner.in_flight {
            if !manual {
                return Err(crate::tr!(
                    "同步任务正在执行中",
                    "同步任務正在執行中",
                    "A sync task is already in progress"
                )
                .to_string());
            }
            return Err(crate::tr!(
                "已有同步任务正在运行中，请等待当前进度完成",
                "已有同步任務正在執行中，請等待目前進度完成",
                "A sync task is already running; please wait for it to finish"
            )
            .to_string());
        }
        inner.in_flight = true;
        inner.pending_local_change = false;
        inner.debounce_deadline = None;
        if manual {
            // Manual click resets transient backoff and attempts recovery immediately
            inner.consecutive_failures = 0;
            inner.next_allowed_at = None;
        }
    }

    let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &super::get_public_status());

    let mut result = engine::sync_now_with_options(app, vault_state, opts).await;

    // Release single-flight lock and update failure/backoff/pause state
    match &mut result {
        Ok(report) if report.ok => {
            let mut cfg = load_stored_config();
            if cfg.auto_sync_paused_reason.is_some()
                || cfg.last_sync_error.is_some()
                || cfg.safety_guard_alert.is_some()
            {
                cfg.auto_sync_paused_reason = None;
                cfg.auto_sync_paused_kind = None;
                cfg.last_sync_error = None;
                cfg.safety_guard_alert = None;
                let _ = save_stored_config(&cfg);
            }
            let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
            inner.in_flight = false;
            inner.consecutive_failures = 0;
            inner.next_allowed_at = None;
            inner.last_remote_probe = Some(Instant::now());
            inner.last_cloud_converged = !inner.pending_local_change;
            drop(inner);
            // Refresh returned report.status AFTER clearing pause/alert state & releasing in_flight
            report.status = super::get_public_status();
            if report.pulled > 0 {
                crate::services::backup::mark_local_data_mutated();
            }
        }
        Ok(report) if report.safety_guard_tripped => {
            // Engine already persisted safety_guard_alert & paused state; just release flight lock.
            let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
            inner.in_flight = false;
            inner.pending_local_change = false;
            inner.debounce_deadline = None;
        }
        Ok(report) if report.stop_loss_tripped => {
            let mut cfg = load_stored_config();
            cfg.auto_sync_paused_kind = Some("stop_loss".into());
            cfg.auto_sync_paused_reason = Some(report.message.clone());
            cfg.last_sync_error = Some(report.message.clone());
            let _ = save_stored_config(&cfg);
            let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
            inner.in_flight = false;
            inner.pending_local_change = false;
            inner.debounce_deadline = None;
        }
        Ok(report) => {
            record_failure(&report.message, manual);
        }
        Err(err) => {
            record_failure(err, manual);
        }
    }

    let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &super::get_public_status());
    result
}

fn record_failure(err: &str, manual: bool) {
    let class = classify_error(err);
    if class == FailureClass::VaultLocked {
        // Vault locked mid-sync: quietly release in_flight without poisoning backoff/pause state
        // or writing to the now-locked SQLCipher database; next unlock will resume cleanly.
        let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
        inner.in_flight = false;
        inner.pending_local_change = false;
        inner.debounce_deadline = None;
        return;
    }

    let mut cfg = load_stored_config();
    cfg.last_sync_error = Some(err.to_string());

    let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
    inner.in_flight = false;

    match class {
        FailureClass::VaultLocked => unreachable!(),
        FailureClass::CloudGone | FailureClass::AuthFailed | FailureClass::StopLoss => {
            let (kind, msg) = friendly_pause_message(&class, err);
            cfg.auto_sync_paused_kind = Some(kind);
            cfg.auto_sync_paused_reason = Some(msg);
            inner.pending_local_change = false;
            inner.debounce_deadline = None;
            inner.next_allowed_at = None;
        }
        FailureClass::TransientNetwork => {
            inner.consecutive_failures = inner.consecutive_failures.saturating_add(1);
            if !manual && inner.consecutive_failures >= MAX_CONSECUTIVE_TRANSIENT_FAILURES {
                let (kind, msg) = friendly_pause_message(&class, err);
                cfg.auto_sync_paused_kind = Some(kind);
                cfg.auto_sync_paused_reason = Some(msg);
                inner.pending_local_change = false;
                inner.debounce_deadline = None;
                inner.next_allowed_at = None;
            } else {
                let idx = (inner.consecutive_failures.saturating_sub(1) as usize)
                    .min(BACKOFF_SCHEDULE_SECS.len() - 1);
                let delay = BACKOFF_SCHEDULE_SECS[idx];
                inner.next_allowed_at = Some(Instant::now() + Duration::from_secs(delay));
            }
        }
    }

    let _ = save_stored_config(&cfg);
}

/// Lightweight remote revision & online presence probe (`GET /api/sync/status`).
/// Reports this macOS Desktop client's identity (device name, version, UA) and returns
/// the latest cloud revision + active online clients across all devices.
pub async fn fetch_remote_presence(app: Option<&AppHandle>) -> Result<Option<CloudPresenceSnapshot>, String> {
    let cfg = load_stored_config();
    let base = cfg.endpoint_url.trim().trim_end_matches('/');
    if !cfg.enabled || base.is_empty() || !cfg.sync_initialized || cfg.sync_auth_proof_hex.is_empty() {
        return Ok(None);
    }
    let ident = desktop_client_identity();
    let client = super::mtls::build_cloud_http_client(10, &ident.user_agent)?;

    let resp = client
        .get(format!("{base}/api/sync/status"))
        .bearer_auth(&cfg.sync_auth_proof_hex)
        .header("X-Racoon-Client-Id", &ident.id)
        .header("X-Racoon-Client-Kind", "desktop")
        .header("X-Racoon-Client-Name", &ident.encoded_name)
        .header("X-Racoon-Client-Version", BUNDLED_CLOUD_VERSION)
        .header("X-Racoon-Task", "desktop:presence_poll")
        .send()
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "云端探活失败: {}",
                "雲端連線探測失敗: {}",
                "Cloud health probe failed: {}",
                e
            )
        })?;
    let st = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !st.is_success() {
        return Err(crate::tr_fmt!(
            "云端探活返回 HTTP {}",
            "雲端連線探測回傳 HTTP {}",
            "Cloud health probe returned HTTP {}",
            st.as_u16()
        ));
    }
    let snap: CloudPresenceSnapshot = serde_json::from_str(&text).unwrap_or_else(|_| {
        let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        CloudPresenceSnapshot {
            ok: true,
            latest_rev: val.get("latest_rev").and_then(Value::as_u64).unwrap_or(0),
            server_time: val.get("server_time").and_then(Value::as_i64).unwrap_or(0),
            online_clients: Vec::new(),
        }
    });
    if let Some(handle) = app {
        let _ = handle.emit_all(EVENT_PRESENCE_CHANGED, &snap);
    }
    Ok(Some(snap))
}

/// Spawns the single background auto-sync loop once on app startup.
pub fn spawn_background_scheduler(app: AppHandle) {
    {
        let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
        if inner.started {
            return;
        }
        inner.started = true;
    }

    tauri::async_runtime::spawn(async move {
        // Gentle startup delay so app launches instantaneously with zero startup contention
        tokio::time::sleep(Duration::from_secs(STARTUP_DELAY_SECS)).await;

        // Trigger one initial check on startup if auto-sync is active
        {
            let cfg = load_stored_config();
            if cfg.enabled
                && !cfg.endpoint_url.trim().is_empty()
                && cfg.sync_initialized
                && cfg.auto_sync_enabled
                && cfg.auto_sync_paused_reason.is_none()
            {
                let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
                inner.pending_local_change = true;
                inner.debounce_deadline = Some(Instant::now());
            }
        }

        let mut ticker = tokio::time::interval(Duration::from_secs(2));
        let mut last_stability_check: Option<Instant> = None;
        let loop_started_at = Instant::now();
        loop {
            ticker.tick().await;

            let cfg = load_stored_config();
            let cloud_active = cfg.enabled
                && !cfg.endpoint_url.trim().is_empty()
                && cfg.sync_initialized
                && cfg.auto_sync_enabled
                && cfg.auto_sync_paused_reason.is_none();

            // Unified Stability-Driven Auto-Backup Coordinator:
            // Works identically in Local-Only (no cloud) and Cloud-Connected modes!
            let check_due = last_stability_check
                .map_or(true, |last| last.elapsed() >= Duration::from_secs(15));
            if check_due && crate::services::app_db::is_key_installed() {
                last_stability_check = Some(Instant::now());
                let quiet_elapsed = crate::services::backup::local_quiet_elapsed();
                let quiet_ok = match quiet_elapsed {
                    Some(d) => d >= Duration::from_secs(60),
                    None => loop_started_at.elapsed() >= Duration::from_secs(20),
                };
                if quiet_ok {
                    let (can_backup, trigger_note) = if !cloud_active {
                        // Local-only / cloud-paused / cloud-disconnected: local quietness IS stability!
                        (
                            true,
                            crate::tr!(
                                "本地稳定自动快照",
                                "本機穩定自動快照",
                                "Local stable auto-snapshot"
                            ),
                        )
                    } else {
                        let inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
                        let converged = !inner.in_flight
                            && !inner.pending_local_change
                            && cfg.safety_guard_alert.is_none()
                            && inner.last_cloud_converged;
                        // Offline resilience: if cloud has been failing while user edits locally,
                        // fall back to local-stable backup once quiet >= 5 minutes so data is never unprotected.
                        let offline_fallback = !inner.in_flight
                            && inner.consecutive_failures > 0
                            && quiet_elapsed.is_some_and(|d| d >= Duration::from_secs(300));
                        if converged {
                            (
                                true,
                                crate::tr!(
                                    "多端一致稳定快照",
                                    "多端一致穩定快照",
                                    "Multi-device converged snapshot"
                                ),
                            )
                        } else if offline_fallback {
                            (
                                true,
                                crate::tr!(
                                    "离线本地稳定快照",
                                    "離線本機穩定快照",
                                    "Offline local stable snapshot"
                                ),
                            )
                        } else {
                            (false, "")
                        }
                    };
                    if can_backup {
                        let app_bk = app.clone();
                        let note_str = trigger_note.to_string();
                        tauri::async_runtime::spawn(async move {
                            if let Ok(Ok(Some(snap))) = tokio::task::spawn_blocking(move || {
                                crate::services::backup::run_stable_auto_backup_if_changed(
                                    &note_str, false,
                                )
                            })
                            .await
                            {
                                let _ = app_bk
                                    .emit_all(crate::services::backup::EVENT_BACKUP_UPDATED, &snap);
                            }
                        });
                    }
                }
            }

            if !cloud_active {
                continue;
            }

            let now = Instant::now();
            let (should_run_local, should_probe_remote) = {
                let inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
                if inner.in_flight {
                    continue;
                }
                if let Some(allowed) = inner.next_allowed_at {
                    if now < allowed {
                        continue;
                    }
                }
                let local_due = inner.pending_local_change
                    && inner.debounce_deadline.is_some_and(|d| now >= d);
                let remote_due = inner
                    .last_remote_probe
                    .map_or(true, |last| now.duration_since(last) >= Duration::from_secs(POLL_INTERVAL_SECS));
                (local_due, !local_due && remote_due)
            };

            if should_run_local {
                let vault_state = app.state::<VaultState>();
                let _ = run_sync_exclusive(&app, &vault_state, false).await;
                continue;
            }

            if should_probe_remote {
                {
                    let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
                    inner.last_remote_probe = Some(Instant::now());
                }
                match fetch_remote_presence(Some(&app)).await {
                    Ok(Some(snap)) => {
                        let remote_rev = snap.latest_rev;
                        let vault_state = app.state::<VaultState>();
                        let vault_needs_catchup =
                            vault_state.is_unlocked() && cfg.vault_sync_rev < remote_rev;
                        let cloud_rolled_back =
                            cfg.last_sync_rev > 0 && remote_rev < cfg.last_sync_rev;
                        if remote_rev > cfg.last_sync_rev || vault_needs_catchup || cloud_rolled_back {
                            let _ = run_sync_exclusive(&app, &vault_state, false).await;
                        } else {
                            // Remote healthy and converged: mark converged & clear transient backoff
                            let mut inner = RUNTIME.lock().unwrap_or_else(|p| p.into_inner());
                            inner.last_cloud_converged = !inner.pending_local_change;
                            if inner.consecutive_failures > 0 {
                                inner.consecutive_failures = 0;
                                inner.next_allowed_at = None;
                            }
                        }
                    }
                    Ok(None) => {}
                    Err(err) => {
                        record_failure(&err, false);
                        let _ = app.emit_all(EVENT_SYNC_STATUS_CHANGED, &super::get_public_status());
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_fatal_and_transient_errors_accurately() {
        assert_eq!(
            classify_error("已触发免费额度止损熔断（21% ≥ 20%）"),
            FailureClass::StopLoss
        );
        assert_eq!(classify_error("拉取云端增量失败（HTTP 401）"), FailureClass::AuthFailed);
        assert_eq!(classify_error("云端探活返回 HTTP 404"), FailureClass::CloudGone);
        assert_eq!(classify_error("云端探活返回 HTTP 409"), FailureClass::CloudGone);
        assert_eq!(
            classify_error("dns error: failed to lookup address information"),
            FailureClass::CloudGone
        );
        assert_eq!(
            classify_error("拉取云端增量失败: operation timed out"),
            FailureClass::TransientNetwork
        );
        assert_eq!(
            classify_error("密码库在同步期间已锁定，已中止推送以防误删云端数据"),
            FailureClass::VaultLocked
        );
    }
}
