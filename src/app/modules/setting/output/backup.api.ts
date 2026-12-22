import { invoke } from '@tauri-apps/api/tauri';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog, save as saveDialog } from '@tauri-apps/api/dialog';
import { CloudSyncRunReport } from '../cloudSync/cloud-sync.api';
import { i18nT } from '../../../share/i18n';

export const EVENT_BACKUP_UPDATED = 'FULL_BACKUP_UPDATED';

export interface BackupConfig {
  auto_enabled: boolean;
  custom_dir: string | null;
  keep_daily: number;
  keep_weekly: number;
  keep_monthly: number;
  last_auto_backup_at: number | null;
}

export interface BackupStats {
  note_count: number;
  note_asset_count: number;
  note_asset_bytes: number;
  whiteboard_count: number;
  whiteboard_asset_count: number;
  whiteboard_asset_bytes: number;
  bookmark_count: number;
  bookmark_space_count: number;
  vault_item_count: number;
  db_bytes: number;
  vault_bytes: number;
  total_logical_bytes: number;
}

export interface BackupSnapshotSummary {
  id: string;
  created_at: number;
  kind: 'manual' | 'auto_daily' | 'pre_restore' | 'pre_sync' | 'imported' | string;
  note: string;
  app_version: string;
  encrypted: boolean;
  stats: BackupStats;
  logical_bytes: number;
  own_disk_bytes: number;
  has_vault: boolean;
  tier_tags: string[];
}

export interface BackupCreateResult {
  created: boolean;
  snapshot: BackupSnapshotSummary;
  message: string;
}

export interface LegacyBinFile {
  filename: string;
  size: number;
  modified_at: number;
}

export interface BackupOverview {
  config: BackupConfig;
  effective_backup_dir: string;
  default_backup_dir: string;
  live_stats: BackupStats;
  snapshots: BackupSnapshotSummary[];
  total_backup_disk_bytes: number;
  total_logical_bytes: number;
  dedup_saved_bytes: number;
  blob_count: number;
  legacy_bin_files: LegacyBinFile[];
  legacy_bin_total_bytes: number;
}

export interface BackupVerifyReport {
  ok: boolean;
  snapshot_id: string;
  checked_files: number;
  checked_blobs: number;
  db_integrity_ok: boolean;
  vault_integrity_ok: boolean;
  message: string;
}

export interface BackupRestoreReport {
  ok: boolean;
  snapshot_id: string;
  safety_backup_id: string | null;
  restored_notes: number;
  restored_whiteboards: number;
  restored_bookmarks: number;
  restored_vault_items: number;
  restored_assets: number;
  message: string;
}

export interface BackupRestoreResponse {
  restore: BackupRestoreReport;
  cloud_override_report: CloudSyncRunReport | null;
  cloud_paused_notice: string | null;
}

export interface BackupExportReport {
  ok: boolean;
  snapshot_id: string;
  dest_path: string;
  bundle_bytes: number;
  file_count: number;
}

export const BackupApi = {
  getOverview(): Promise<BackupOverview> {
    return invoke<BackupOverview>('backup_get_overview');
  },

  saveConfig(config: BackupConfig): Promise<BackupOverview> {
    return invoke<BackupOverview>('backup_save_config', { config });
  },

  createNow(note: string | null = null): Promise<BackupCreateResult> {
    return invoke<BackupCreateResult>('backup_create_now', { note });
  },

  verifySnapshot(snapshotId: string): Promise<BackupVerifyReport> {
    return invoke<BackupVerifyReport>('backup_verify_snapshot', { snapshot_id: snapshotId });
  },

  restoreSnapshot(
    snapshotId: string,
    createSafetyBackup: boolean,
    overrideCloud: boolean,
  ): Promise<BackupRestoreResponse> {
    return invoke<BackupRestoreResponse>('backup_restore_snapshot', {
      snapshot_id: snapshotId,
      create_safety_backup: createSafetyBackup,
      override_cloud: overrideCloud,
    });
  },

  deleteSnapshot(snapshotId: string): Promise<number> {
    return invoke<number>('backup_delete_snapshot', { snapshot_id: snapshotId });
  },

  exportBundle(snapshotId: string, destPath: string): Promise<BackupExportReport> {
    return invoke<BackupExportReport>('backup_export_bundle', {
      snapshot_id: snapshotId,
      dest_path: destPath,
    });
  },

  importBundle(srcPath: string): Promise<BackupSnapshotSummary> {
    return invoke<BackupSnapshotSummary>('backup_import_bundle', { src_path: srcPath });
  },

  openDir(): Promise<string> {
    return invoke<string>('backup_open_dir');
  },

  deleteLegacyBin(filename: string): Promise<void> {
    return invoke<void>('backup_delete_legacy_bin', { filename });
  },

  onUpdated(cb: () => void): Promise<UnlistenFn> {
    return listen(EVENT_BACKUP_UPDATED, () => cb());
  },

  async pickBackupDirectory(defaultPath?: string): Promise<string | null> {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      defaultPath: defaultPath || undefined,
      title: i18nT('setting.backup.dialog.pickDir'),
    });
    return typeof selected === 'string' && selected.trim() ? selected.trim() : null;
  },

  async pickExportDestination(defaultName: string): Promise<string | null> {
    const dest = await saveDialog({
      defaultPath: defaultName,
      title: i18nT('setting.backup.dialog.exportTitle'),
      filters: [{ name: i18nT('setting.backup.dialog.filterName'), extensions: ['racoonbak'] }],
    });
    return typeof dest === 'string' && dest.trim() ? dest.trim() : null;
  },

  async pickImportBundle(): Promise<string | null> {
    const selected = await openDialog({
      directory: false,
      multiple: false,
      title: i18nT('setting.backup.dialog.importTitle'),
      filters: [{ name: i18nT('setting.backup.dialog.filterName'), extensions: ['racoonbak'] }],
    });
    return typeof selected === 'string' && selected.trim() ? selected.trim() : null;
  },
};
