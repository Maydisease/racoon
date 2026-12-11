import { invoke } from '@tauri-apps/api/tauri';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { open as openExternalShell } from '@tauri-apps/api/shell';

export const EVENT_DEPLOY_PROGRESS = 'CLOUD_SYNC_DEPLOY_PROGRESS';
export const EVENT_SYNC_PROGRESS = 'CLOUD_SYNC_RUN_PROGRESS';
export const EVENT_SYNC_STATUS_CHANGED = 'CLOUD_SYNC_STATUS_CHANGED';
export const EVENT_PRESENCE_CHANGED = 'CLOUD_SYNC_PRESENCE_CHANGED';

export interface CloudOnlineClient {
  id: string;
  kind: 'desktop' | 'pwa' | 'web' | string;
  name: string;
  version: string;
  ip: string;
  ua: string;
  location: string;
  isp: string;
  colo: string;
  mtls_verified?: boolean;
  cert_serial?: string;
  cert_cn?: string;
  cert_sha1?: string;
  last_seen: number;
  is_self: boolean;
}

export interface CloudPresenceSnapshot {
  ok: boolean;
  latest_rev: number;
  server_time: number;
  online_clients: CloudOnlineClient[];
}

export interface CloudMtlsCurrentInfo {
  presented: boolean;
  verified: boolean;
  revoked: boolean;
  serial: string;
  cn: string;
  sha1: string;
  not_after: string;
}

export interface CloudMtlsCertRecord {
  serial: string;
  cf_cert_id: string;
  label: string;
  kind: 'desktop' | 'mobile' | string;
  fingerprint_sha256: string;
  common_name: string;
  issued_at: number;
  claimed_at?: number;
  expires_at: number;
  revoked: boolean;
  revoked_at: number;
  last_seen_at: number;
  last_ip: string;
  last_ua: string;
}

export interface CloudMtlsState {
  ok: boolean;
  custom_domain: string | null;
  zone_id: string | null;
  hostname_mtls_enabled: boolean;
  hostname_check_error: string | null;
  strict_mode: boolean;
  has_desktop_cert: boolean;
  desktop_cert_serial: string | null;
  current_mtls: CloudMtlsCurrentInfo;
  certs: CloudMtlsCertRecord[];
  token_template_url: string;
  touch_id_available?: boolean;
}

export interface CloudMtlsIssueResult {
  serial: string;
  cf_cert_id: string;
  label: string;
  claim_url: string;
  pin: string;
  expires_at: number;
  state: CloudMtlsState;
}

export interface CloudSyncProgressEvent {
  job_id: string;
  device: string;
  state: 'running' | 'done' | 'error';
  phase: 'quota' | 'pull' | 'scan' | 'assets' | 'push' | 'done' | 'error';
  label: string;
  current: number;
  total: number;
  pct: number;
  pulled: number;
  pushed: number;
  assets_done: number;
  assets_total: number;
  detail: string;
}

export interface SyncSafetyAlert {
  kind: 'pull_mass_delete' | 'pull_mass_shrink' | 'push_mass_delete' | 'cloud_reset' | string;
  direction: 'pull' | 'push' | 'cloud_reset' | string;
  triggered_at: number;
  title: string;
  summary: string;
  affected_count: number;
  local_total: number;
  pct: number;
  notes_deleted: number;
  notes_shrunk: number;
  bookmarks_deleted: number;
  vault_deleted: number;
  sample_items: string[];
}

export interface CloudR2CategoryStat {
  key: string;
  label: string;
  count: number;
  bytes: number;
  tone: 'active' | 'warn' | 'orphan' | string;
}

export interface CloudR2TopObject {
  sha256: string;
  size: number;
  uploaded_ms: number;
  category: string;
  detail: string;
  is_orphan: boolean;
}

export interface CloudR2GcReport {
  total_r2_objects: number;
  total_r2_bytes: number;
  referenced_count: number;
  orphan_count: number;
  orphan_bytes: number;
  deleted_count: number;
  freed_bytes: number;
  skipped_recent_count: number;
  local_wb_assets_total: number;
  local_wb_assets_bytes: number;
  local_orphan_count: number;
  local_orphan_bytes: number;
  local_deleted_count: number;
  local_freed_bytes: number;
  breakdown?: CloudR2CategoryStat[];
  top_objects?: CloudR2TopObject[];
  snapshots_count?: number;
  snapshots_bytes?: number;
  index_r2_bytes?: number;
  dry_run: boolean;
  message: string;
}

export interface CloudSyncPublicStatus {
  configured: boolean;
  enabled: boolean;
  endpoint_url: string;
  account_id: string;
  account_name: string;
  worker_name: string;
  d1_database_id: string;
  r2_enabled: boolean;
  r2_bucket_name: string;
  custom_domain: string | null;
  zone_id: string | null;
  zone_name: string | null;
  has_saved_token: boolean;
  saved_token_hint: string | null;
  deployed_version: string;
  bundled_version: string;
  last_deployed_at: number | null;
  last_sync_at: number | null;
  last_sync_rev: number;
  sync_initialized: boolean;
  quota_warn_pct: number;
  quota_stop_pct: number;
  quota_hard_stop: boolean;
  auto_sync_enabled: boolean;
  auto_sync_paused_reason: string | null;
  auto_sync_paused_kind: 'cloud_gone' | 'auth_failed' | 'stop_loss' | 'network_backoff' | 'safety_guard' | 'restore_guard' | null;
  sync_in_flight: boolean;
  consecutive_failures: number;
  next_retry_in_secs: number | null;
  last_sync_error: string | null;
  last_sync_summary: string | null;
  has_desktop_mtls_cert?: boolean;
  desktop_mtls_serial?: string | null;
  token_template_url: string;
  safety_guard_enabled?: boolean;
  safety_max_delete_count?: number;
  safety_max_delete_pct?: number;
  safety_protect_shrink?: boolean;
  safety_detect_cloud_reset?: boolean;
  safety_guard_alert?: SyncSafetyAlert | null;
}

export interface CfAccountInfo {
  id: string;
  name: string;
}

export interface CfZoneInfo {
  id: string;
  name: string;
  status: string;
}

export interface PreflightCheckItem {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error';
  required: boolean;
  detail: string;
  missing_permission: string | null;
  action_url: string | null;
  action_label: string | null;
}

export interface ExistingDeploymentInfo {
  worker_exists: boolean;
  d1_exists: boolean;
  d1_id: string | null;
  r2_exists: boolean;
  custom_hostnames: string[];
  workers_dev_url: string | null;
  recommended_url: string | null;
}

export interface CloudPreflightReport {
  token_valid: boolean;
  token_kind: 'account' | 'user' | 'unknown';
  token_expires_on: string | null;
  token_error: string | null;
  accounts: CfAccountInfo[];
  selected_account_id: string | null;
  selected_account_name: string | null;
  workers_subdomain: string | null;
  zones: CfZoneInfo[];
  r2_ready: boolean;
  r2_not_enabled: boolean;
  custom_domain_ready: boolean;
  analytics_ready?: boolean;
  can_deploy: boolean;
  checks: PreflightCheckItem[];
  existing: ExistingDeploymentInfo;
}

export interface SubdomainCheckResult {
  fqdn: string;
  status: 'available' | 'reusable' | 'conflict' | 'invalid' | 'error';
  detail: string;
  existing_record_types: string[];
}

export interface CloudDeployRequest {
  token: string | null;
  account_id: string;
  account_name: string;
  domain_mode: 'custom' | 'workers_dev';
  zone_id: string | null;
  zone_name: string | null;
  subdomain: string | null;
  workers_subdomain: string | null;
  use_r2: boolean;
  save_token: boolean;
}

export interface CloudDeployStepEvent {
  step: number;
  total: number;
  id: string;
  label: string;
  status: 'running' | 'done' | 'skipped' | 'error';
  detail: string;
}

export interface CloudDeployResult {
  endpoint_url: string;
  worker_name: string;
  d1_database_id: string;
  r2_enabled: boolean;
  health_ok: boolean;
  health_note: string;
  status: CloudSyncPublicStatus;
}

export interface CloudHealthReport {
  ok: boolean;
  endpoint_url: string;
  version: string | null;
  has_r2: boolean;
  initialized: boolean;
  latest_rev: number;
  message: string;
}

export interface CloudQuotaPolicy {
  warn_pct: number;
  stop_pct: number;
  hard_stop: boolean;
}

export interface CloudQuotaMetric {
  id: string;
  label: string;
  period: 'daily' | 'monthly' | 'total';
  unit: 'count' | 'bytes';
  used: number;
  limit: number;
  pct: number;
  status: 'ok' | 'warn' | 'stopped';
}

export interface CloudQuotaTripped {
  id: string;
  label: string;
  pct: number;
}

export interface CloudR2AutoGcStatus {
  coverage_complete: boolean;
  uncovered_count: number;
  tracked_entities: number;
  total_refs: number;
  pending_replaced_overflows: number;
  last_run_at: number;
  last_deleted: number;
  last_freed_bytes: number;
}

export interface CloudQuotaCalibration {
  source: 'cloudflare_official' | 'worker_local' | string;
  calibrated_at: number | null;
  day_matched: boolean;
  month_matched: boolean;
}

export interface CloudQuotaActorSource {
  task: string;
  count: number;
}

export interface CloudQuotaActorItem {
  actor_id: string;
  label: string;
  group: string;
  requests: number;
  sql_queries: number;
  rows_read: number;
  rows_written: number;
  r2_class_a: number;
  r2_class_b: number;
  last_at: number;
  sources: CloudQuotaActorSource[];
}

export interface CloudQuotaActorBreakdown {
  day_utc: string;
  registered_count: number;
  items: CloudQuotaActorItem[];
}

export interface CloudQuotaSnapshot {
  ok: boolean;
  day_utc: string;
  month_utc: string;
  policy: CloudQuotaPolicy;
  has_r2: boolean;
  record_count: number;
  asset_count: number;
  r2_snapshots_count?: number;
  r2_snapshots_bytes?: number;
  r2_auto_gc?: CloudR2AutoGcStatus | null;
  calibration?: CloudQuotaCalibration | null;
  analytics_permission_missing?: boolean;
  max_pct: number;
  warn_active: boolean;
  stop_loss_active: boolean;
  tripped_metrics: CloudQuotaTripped[];
  metrics: CloudQuotaMetric[];
  actor_breakdown?: CloudQuotaActorBreakdown | null;
}

export interface CloudSyncRunReport {
  ok: boolean;
  pulled: number;
  pushed: number;
  assets_uploaded: number;
  assets_downloaded: number;
  vault_synced: boolean;
  stop_loss_tripped: boolean;
  safety_guard_tripped?: boolean;
  safety_alert?: SyncSafetyAlert | null;
  latest_rev: number;
  message: string;
  quota: CloudQuotaSnapshot | null;
  status: CloudSyncPublicStatus;
}

export interface CloudR2SnapshotCounts {
  note: number;
  whiteboard: number;
  bookmark: number;
  vault: number;
  other: number;
  total_active: number;
  total_rows: number;
}

export interface CloudR2SnapshotSummary {
  id: string;
  kind: string;
  note: string;
  day_utc: string;
  created_at: number;
  latest_rev: number;
  state_hash: string;
  record_count: number;
  active_count: number;
  size_bytes: number;
  counts: CloudR2SnapshotCounts;
}

export interface CloudR2SnapshotsOverview {
  ok: boolean;
  r2_enabled: boolean;
  retention_days: number;
  last_auto_day: string;
  snapshots: CloudR2SnapshotSummary[];
  total_bytes: number;
}

export interface CloudR2SnapshotCreateResult {
  ok: boolean;
  created: boolean;
  duplicate: boolean;
  skipped: boolean;
  snapshot: CloudR2SnapshotSummary | null;
  message: string;
}

export interface CloudR2SnapshotRestoreResult {
  ok: boolean;
  snapshot_id: string;
  safety_snapshot_id: string | null;
  restored_records: number;
  tombstoned_records: number;
  latest_rev: number;
  message: string;
}

export const CloudSyncApi = {
  getStatus(): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_get_status');
  },

  preflight(token: string | null, accountId: string | null = null): Promise<CloudPreflightReport> {
    return invoke<CloudPreflightReport>('cloud_sync_preflight', {
      token,
      account_id: accountId,
    });
  },

  checkSubdomain(
    token: string | null,
    accountId: string,
    zoneId: string,
    zoneName: string,
    subdomain: string,
  ): Promise<SubdomainCheckResult> {
    return invoke<SubdomainCheckResult>('cloud_sync_check_subdomain', {
      token,
      account_id: accountId,
      zone_id: zoneId,
      zone_name: zoneName,
      subdomain,
    });
  },

  deploy(req: CloudDeployRequest): Promise<CloudDeployResult> {
    return invoke<CloudDeployResult>('cloud_sync_deploy', { req });
  },

  checkHealth(endpointUrl: string): Promise<CloudHealthReport> {
    return invoke<CloudHealthReport>('cloud_sync_check_health', {
      endpoint_url: endpointUrl,
    });
  },

  connectExisting(
    endpointUrl: string,
    accountId: string | null = null,
    accountName: string | null = null,
    tokenToSave: string | null = null,
  ): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_connect_existing', {
      endpoint_url: endpointUrl,
      account_id: accountId,
      account_name: accountName,
      token_to_save: tokenToSave,
    });
  },

  disconnect(): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_disconnect');
  },

  setupEncryption(passphrase: string): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_setup_encryption', {
      passphrase,
    });
  },

  syncNow(): Promise<CloudSyncRunReport> {
    return invoke<CloudSyncRunReport>('cloud_sync_now');
  },

  setCloudEnabled(enabled: boolean): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_set_enabled', { enabled });
  },

  setAutoSync(enabled: boolean): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_set_auto_sync', { enabled });
  },

  resumeAutoSync(): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_resume_auto_sync');
  },

  setSafetyPolicy(
    enabled: boolean,
    maxDeleteCount: number,
    maxDeletePct: number,
    protectShrink: boolean,
    detectCloudReset: boolean,
  ): Promise<CloudSyncPublicStatus> {
    return invoke<CloudSyncPublicStatus>('cloud_sync_set_safety_policy', {
      enabled,
      max_delete_count: maxDeleteCount,
      max_delete_pct: maxDeletePct,
      protect_shrink: protectShrink,
      detect_cloud_reset: detectCloudReset,
    });
  },

  resolveSafetyAlert(
    action: 'approve_once' | 'override_cloud' | 'restore_from_cloud' | 'dismiss',
  ): Promise<CloudSyncRunReport> {
    return invoke<CloudSyncRunReport>('cloud_sync_resolve_safety_alert', { action });
  },

  listR2Snapshots(): Promise<CloudR2SnapshotsOverview> {
    return invoke<CloudR2SnapshotsOverview>('cloud_sync_list_r2_snapshots');
  },

  createR2Snapshot(note?: string | null): Promise<CloudR2SnapshotCreateResult> {
    return invoke<CloudR2SnapshotCreateResult>('cloud_sync_create_r2_snapshot', {
      note: note ?? null,
    });
  },

  restoreR2Snapshot(snapshotId: string, createSafetySnapshot = true): Promise<CloudR2SnapshotRestoreResult> {
    return invoke<CloudR2SnapshotRestoreResult>('cloud_sync_restore_r2_snapshot', {
      snapshot_id: snapshotId,
      create_safety_snapshot: createSafetySnapshot,
    });
  },

  deleteR2Snapshot(snapshotId: string): Promise<void> {
    return invoke<void>('cloud_sync_delete_r2_snapshot', {
      snapshot_id: snapshotId,
    });
  },

  getQuota(forceCalibrate = false): Promise<CloudQuotaSnapshot> {
    return invoke<CloudQuotaSnapshot>('cloud_sync_get_quota', {
      force_calibrate: forceCalibrate,
    });
  },

  setQuotaPolicy(warnPct: number, stopPct: number, hardStop: boolean): Promise<CloudQuotaSnapshot> {
    return invoke<CloudQuotaSnapshot>('cloud_sync_set_quota_policy', {
      warn_pct: warnPct,
      stop_pct: stopPct,
      hard_stop: hardStop,
    });
  },

  getPresence(): Promise<CloudPresenceSnapshot> {
    return invoke<CloudPresenceSnapshot>('cloud_sync_get_presence');
  },

  mtlsGetState(): Promise<CloudMtlsState> {
    return invoke<CloudMtlsState>('cloud_sync_mtls_get_state');
  },

  mtlsEnableHostname(): Promise<CloudMtlsState> {
    return invoke<CloudMtlsState>('cloud_sync_mtls_enable_hostname');
  },

  mtlsIssueDesktop(validityDays = 1095): Promise<CloudMtlsState> {
    return invoke<CloudMtlsState>('cloud_sync_mtls_issue_desktop', {
      validity_days: validityDays,
    });
  },

  mtlsIssueDevice(label: string, validityDays = 1095): Promise<CloudMtlsIssueResult> {
    return invoke<CloudMtlsIssueResult>('cloud_sync_mtls_issue_device', {
      label,
      validity_days: validityDays,
    });
  },

  mtlsRevokeCert(serial: string, cfCertId: string): Promise<CloudMtlsState> {
    return invoke<CloudMtlsState>('cloud_sync_mtls_revoke_cert', {
      serial,
      cf_cert_id: cfCertId,
    });
  },

  mtlsSetStrict(strictMode: boolean): Promise<CloudMtlsState> {
    return invoke<CloudMtlsState>('cloud_sync_mtls_set_strict', {
      strict_mode: strictMode,
    });
  },

  gcOrphanAssets(dryRun = true, includeLocal = true, includeZombieNoteImages = false): Promise<CloudR2GcReport> {
    return invoke<CloudR2GcReport>('cloud_sync_gc_orphan_assets', {
      dry_run: dryRun,
      include_local: includeLocal,
      include_zombie_note_images: includeZombieNoteImages,
    });
  },

  onDeployProgress(cb: (ev: CloudDeployStepEvent) => void): Promise<UnlistenFn> {
    return listen<CloudDeployStepEvent>(EVENT_DEPLOY_PROGRESS, (event) => {
      if (event.payload) {
        cb(event.payload);
      }
    });
  },

  onSyncProgress(cb: (ev: CloudSyncProgressEvent) => void): Promise<UnlistenFn> {
    return listen<CloudSyncProgressEvent>(EVENT_SYNC_PROGRESS, (event) => {
      if (event.payload) {
        cb(event.payload);
      }
    });
  },

  onSyncStatusChanged(cb: (st: CloudSyncPublicStatus) => void): Promise<UnlistenFn> {
    return listen<CloudSyncPublicStatus>(EVENT_SYNC_STATUS_CHANGED, (event) => {
      if (event.payload) {
        cb(event.payload);
      }
    });
  },

  onPresenceChanged(cb: (snap: CloudPresenceSnapshot) => void): Promise<UnlistenFn> {
    return listen<CloudPresenceSnapshot>(EVENT_PRESENCE_CHANGED, (event) => {
      if (event.payload) {
        cb(event.payload);
      }
    });
  },

  async openExternal(url: string): Promise<void> {
    if (!url) return;
    await openExternalShell(url);
  },
};
