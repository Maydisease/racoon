import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { UnlistenFn } from '@tauri-apps/api/event';
import {
  BackupApi,
  BackupConfig,
  BackupOverview,
  BackupRestoreResponse,
  BackupSnapshotSummary,
} from './backup.api';
import {
  CloudR2SnapshotsOverview,
  CloudR2SnapshotSummary,
  CloudSyncApi,
  CloudSyncPublicStatus,
  SyncSafetyAlert,
} from '../cloudSync/cloud-sync.api';

@Component({
  selector: 'app-output',
  templateUrl: './output.component.html',
  styleUrls: ['./output.component.scss'],
})
export class OutputComponent implements OnInit, OnDestroy {
  public loading = true;
  public overview: BackupOverview | null = null;
  public cloudStatus: CloudSyncPublicStatus | null = null;
  public loadError = '';

  public creatingBackup = false;
  public importingBundle = false;
  public togglingAuto = false;
  public togglingGuard = false;
  public resolvingAlert = false;

  public bannerOk = '';
  public bannerError = '';

  public exportingId = '';
  public confirmDeleteId = '';
  public deletingId = '';

  public restoreTarget: BackupSnapshotSummary | null = null;
  public restoreCreateSafety = true;
  public restoreOverrideCloud = true;
  public restoring = false;
  public restoreError = '';
  public lastRestoreResp: BackupRestoreResponse | null = null;

  public showLegacyBins = false;
  public deletingLegacyName = '';

  public readonly snapshotPreviewLimit = 5;
  public showAllLocalSnapshots = false;
  public showAllR2Snapshots = false;

  public r2Snapshots: CloudR2SnapshotsOverview | null = null;
  public r2Loading = false;
  public r2Error = '';
  public r2Creating = false;
  public r2ConfirmDeleteId = '';
  public r2DeletingId = '';
  public r2ConfirmRestoreId = '';
  public r2RestoringId = '';

  private unlistenBackup: UnlistenFn | null = null;
  private unlistenSyncStatus: UnlistenFn | null = null;

  constructor(private zone: NgZone) {}

  async ngOnInit(): Promise<void> {
    await this.refreshAll();
    try {
      this.unlistenBackup = await BackupApi.onUpdated(() => {
        this.zone.run(() => {
          void this.refreshOverviewSilent();
        });
      });
      this.unlistenSyncStatus = await CloudSyncApi.onSyncStatusChanged((st) => {
        this.zone.run(() => {
          const prevReady = this.cloudR2SnapshotsReady;
          this.cloudStatus = st;
          if (this.cloudR2SnapshotsReady && !prevReady) {
            void this.refreshR2Snapshots();
          } else if (!this.cloudR2SnapshotsReady) {
            this.r2Snapshots = null;
            this.r2Error = '';
          }
        });
      });
    } catch {
      // Ignore outside Tauri runtime
    }
  }

  ngOnDestroy(): void {
    if (this.unlistenBackup) {
      this.unlistenBackup();
      this.unlistenBackup = null;
    }
    if (this.unlistenSyncStatus) {
      this.unlistenSyncStatus();
      this.unlistenSyncStatus = null;
    }
  }

  get autoEnabled(): boolean {
    return this.overview?.config.auto_enabled !== false;
  }

  get guardEnabled(): boolean {
    return this.cloudStatus?.safety_guard_enabled !== false;
  }

  get cloudEnabled(): boolean {
    return Boolean(this.cloudStatus?.enabled);
  }

  get activeSafetyAlert(): SyncSafetyAlert | null {
    if (!this.cloudEnabled) return null;
    return this.cloudStatus?.safety_guard_alert || null;
  }

  get cloudConfiguredAndReady(): boolean {
    return Boolean(
      this.cloudStatus?.enabled &&
      this.cloudStatus?.configured &&
      this.cloudStatus?.sync_initialized,
    );
  }

  get cloudR2SnapshotsReady(): boolean {
    return Boolean(this.cloudConfiguredAndReady && this.cloudStatus?.r2_enabled);
  }

  get totalLiveAssets(): number {
    const st = this.overview?.live_stats;
    if (!st) return 0;
    return (st.note_asset_count || 0) + (st.whiteboard_asset_count || 0);
  }

  async refreshAll(): Promise<void> {
    this.loading = true;
    this.loadError = '';
    try {
      const [ov, cs] = await Promise.all([
        BackupApi.getOverview(),
        CloudSyncApi.getStatus().catch(() => null),
      ]);
      this.overview = ov;
      if (cs) {
        this.cloudStatus = cs;
      }
      if (this.cloudR2SnapshotsReady) {
        void this.refreshR2Snapshots();
      } else {
        this.r2Snapshots = null;
        this.r2Error = '';
      }
    } catch (err) {
      this.loadError = this.formatError(err);
    } finally {
      this.loading = false;
    }
  }

  async refreshOverviewSilent(): Promise<void> {
    try {
      this.overview = await BackupApi.getOverview();
    } catch {
      // ignore transient background refresh failure
    }
  }

  async createBackupNow(): Promise<void> {
    if (this.creatingBackup) return;
    this.creatingBackup = true;
    this.bannerOk = '';
    this.bannerError = '';
    try {
      const res = await BackupApi.createNow(null);
      if (res.created) {
        await this.refreshOverviewSilent();
      }
      this.bannerOk = res.message || (res.created ? '已完成完整备份' : '已有相同备份，无需重复备份');
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.creatingBackup = false;
    }
  }

  async toggleAutoBackup(): Promise<void> {
    if (!this.overview || this.togglingAuto) return;
    this.togglingAuto = true;
    this.bannerError = '';
    try {
      const nextCfg: BackupConfig = {
        ...this.overview.config,
        auto_enabled: !this.autoEnabled,
      };
      this.overview = await BackupApi.saveConfig(nextCfg);
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.togglingAuto = false;
    }
  }

  async toggleSafetyGuard(): Promise<void> {
    if (this.togglingGuard) return;
    this.togglingGuard = true;
    this.bannerError = '';
    try {
      const cs = this.cloudStatus;
      this.cloudStatus = await CloudSyncApi.setSafetyPolicy(
        !this.guardEnabled,
        cs?.safety_max_delete_count || 10,
        cs?.safety_max_delete_pct || 20,
        cs?.safety_protect_shrink !== false,
        cs?.safety_detect_cloud_reset !== false,
      );
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.togglingGuard = false;
    }
  }

  async openBackupDir(): Promise<void> {
    this.bannerError = '';
    try {
      await BackupApi.openDir();
    } catch (err) {
      this.bannerError = this.formatError(err);
    }
  }

  async chooseCustomBackupDir(): Promise<void> {
    if (!this.overview) return;
    this.bannerError = '';
    try {
      const picked = await BackupApi.pickBackupDirectory(this.overview.effective_backup_dir);
      if (!picked) return;
      const nextCfg: BackupConfig = {
        ...this.overview.config,
        custom_dir: picked,
      };
      this.overview = await BackupApi.saveConfig(nextCfg);
      this.bannerOk = '备份位置已更新';
    } catch (err) {
      this.bannerError = this.formatError(err);
    }
  }

  async resetBackupDirToDefault(): Promise<void> {
    if (!this.overview) return;
    this.bannerError = '';
    try {
      const nextCfg: BackupConfig = {
        ...this.overview.config,
        custom_dir: null,
      };
      this.overview = await BackupApi.saveConfig(nextCfg);
      this.bannerOk = '已恢复默认备份位置';
    } catch (err) {
      this.bannerError = this.formatError(err);
    }
  }

  async resolveSafetyAlert(action: 'approve_once' | 'override_cloud' | 'dismiss'): Promise<void> {
    if (this.resolvingAlert) return;
    this.resolvingAlert = true;
    this.bannerError = '';
    this.bannerOk = '';
    try {
      const rep = await CloudSyncApi.resolveSafetyAlert(action);
      this.cloudStatus = rep.status;
      await this.refreshOverviewSilent();
      if (rep.ok) {
        this.bannerOk = rep.message;
      } else {
        this.bannerError = rep.message;
      }
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.resolvingAlert = false;
    }
  }

  async exportSnapshot(snap: BackupSnapshotSummary): Promise<void> {
    if (this.exportingId) return;
    this.bannerError = '';
    this.bannerOk = '';
    try {
      const dest = await BackupApi.pickExportDestination(`${snap.id}.racoonbak`);
      if (!dest) return;
      this.exportingId = snap.id;
      const rep = await BackupApi.exportBundle(snap.id, dest);
      this.bannerOk = `已导出备份包（${this.formatBytes(rep.bundle_bytes)}）`;
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.exportingId = '';
    }
  }

  async importBundle(): Promise<void> {
    if (this.importingBundle) return;
    this.bannerError = '';
    this.bannerOk = '';
    try {
      const src = await BackupApi.pickImportBundle();
      if (!src) return;
      this.importingBundle = true;
      await BackupApi.importBundle(src);
      await this.refreshOverviewSilent();
      this.bannerOk = '备份包已导入，可在下方列表中点击「恢复」使用';
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.importingBundle = false;
    }
  }

  openRestoreModal(snap: BackupSnapshotSummary): void {
    this.restoreTarget = snap;
    this.restoreCreateSafety = true;
    this.restoreOverrideCloud = this.cloudConfiguredAndReady;
    this.restoreError = '';
  }

  closeRestoreModal(): void {
    if (this.restoring) return;
    this.restoreTarget = null;
    this.restoreError = '';
  }

  async confirmRestore(): Promise<void> {
    if (!this.restoreTarget || this.restoring) return;
    this.restoring = true;
    this.restoreError = '';
    this.bannerOk = '';
    this.bannerError = '';
    try {
      const resp = await BackupApi.restoreSnapshot(
        this.restoreTarget.id,
        this.restoreCreateSafety,
        this.cloudConfiguredAndReady && this.restoreOverrideCloud,
      );
      this.lastRestoreResp = resp;
      this.restoreTarget = null;
      await this.refreshAll();
      this.bannerOk = resp.cloud_override_report?.ok
        ? '已恢复数据并覆盖云端'
        : '数据恢复完成';
    } catch (err) {
      this.restoreError = this.formatError(err);
    } finally {
      this.restoring = false;
    }
  }

  reloadWindow(): void {
    window.location.reload();
  }

  async deleteSnapshot(snap: BackupSnapshotSummary): Promise<void> {
    if (this.deletingId) return;
    this.deletingId = snap.id;
    this.bannerError = '';
    try {
      await BackupApi.deleteSnapshot(snap.id);
      this.confirmDeleteId = '';
      await this.refreshOverviewSilent();
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.deletingId = '';
    }
  }

  async deleteLegacyBin(filename: string): Promise<void> {
    if (this.deletingLegacyName) return;
    this.deletingLegacyName = filename;
    this.bannerError = '';
    try {
      await BackupApi.deleteLegacyBin(filename);
      await this.refreshOverviewSilent();
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.deletingLegacyName = '';
    }
  }

  async refreshR2Snapshots(): Promise<void> {
    if (!this.cloudR2SnapshotsReady || this.r2Loading) return;
    this.r2Loading = true;
    this.r2Error = '';
    try {
      this.r2Snapshots = await CloudSyncApi.listR2Snapshots();
    } catch (err) {
      this.r2Error = this.formatError(err);
    } finally {
      this.r2Loading = false;
    }
  }

  async createR2SnapshotNow(): Promise<void> {
    if (!this.cloudR2SnapshotsReady || this.r2Creating) return;
    this.r2Creating = true;
    this.bannerOk = '';
    this.bannerError = '';
    this.r2Error = '';
    try {
      const res = await CloudSyncApi.createR2Snapshot('手动云端快照');
      if (res.created) {
        await this.refreshR2Snapshots();
      }
      this.bannerOk = res.message || (res.created ? '已创建云端密文快照' : '云端已有相同快照');
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.r2Creating = false;
    }
  }

  async restoreR2Snapshot(snap: CloudR2SnapshotSummary): Promise<void> {
    if (this.r2RestoringId) return;
    this.r2RestoringId = snap.id;
    this.r2ConfirmRestoreId = '';
    this.bannerOk = '';
    this.bannerError = '';
    try {
      const res = await CloudSyncApi.restoreR2Snapshot(snap.id, true);
      await this.refreshR2Snapshots();
      this.bannerOk = `${res.message}。下次同步将拉取恢复后的云端数据。`;
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.r2RestoringId = '';
    }
  }

  async deleteR2Snapshot(snap: CloudR2SnapshotSummary): Promise<void> {
    if (this.r2DeletingId) return;
    this.r2DeletingId = snap.id;
    this.bannerError = '';
    try {
      await CloudSyncApi.deleteR2Snapshot(snap.id);
      this.r2ConfirmDeleteId = '';
      await this.refreshR2Snapshots();
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.r2DeletingId = '';
    }
  }

  get visibleLocalSnapshots(): BackupSnapshotSummary[] {
    const all = this.overview?.snapshots || [];
    return this.showAllLocalSnapshots ? all : all.slice(0, this.snapshotPreviewLimit);
  }

  get hiddenLocalSnapshotCount(): number {
    const total = this.overview?.snapshots?.length || 0;
    return Math.max(0, total - this.snapshotPreviewLimit);
  }

  get visibleR2Snapshots(): CloudR2SnapshotSummary[] {
    const all = this.r2Snapshots?.snapshots || [];
    return this.showAllR2Snapshots ? all : all.slice(0, this.snapshotPreviewLimit);
  }

  get hiddenR2SnapshotCount(): number {
    const total = this.r2Snapshots?.snapshots?.length || 0;
    return Math.max(0, total - this.snapshotPreviewLimit);
  }

  isR2PreUpgrade(snap: CloudR2SnapshotSummary): boolean {
    return (
      snap.kind === 'pre_upgrade' ||
      (snap.kind === 'manual' && Boolean(snap.note?.startsWith('升级前保护快照')))
    );
  }

  r2KindLabel(snap: CloudR2SnapshotSummary): string {
    if (this.isR2PreUpgrade(snap)) return '升级前';
    return this.kindLabel(snap.kind);
  }

  r2KindBadgeClass(snap: CloudR2SnapshotSummary): string {
    if (this.isR2PreUpgrade(snap)) return 'warn';
    return this.kindBadgeClass(snap.kind);
  }

  displayR2SnapNote(snap: CloudR2SnapshotSummary): string {
    const note = (snap.note || '').trim();
    if (!note) return '';
    if (
      snap.kind === 'auto_daily' ||
      note === '手动云端快照' ||
      note === '每日定时密文快照' ||
      note === '每日自动密文快照'
    ) {
      return '';
    }
    return note;
  }

  kindLabel(kind: string): string {
    switch (kind) {
      case 'manual':
        return '手动';
      case 'auto_stable':
      case 'auto_daily':
        return '自动';
      case 'pre_upgrade':
        return '升级前';
      case 'pre_restore':
        return '恢复前';
      case 'pre_sync':
        return '同步前';
      case 'imported':
        return '导入';
      default:
        return '快照';
    }
  }

  kindBadgeClass(kind: string): string {
    switch (kind) {
      case 'manual':
        return 'blue';
      case 'auto_stable':
      case 'auto_daily':
        return 'ok';
      case 'pre_upgrade':
      case 'pre_restore':
      case 'pre_sync':
        return 'warn';
      case 'imported':
        return 'cyan';
      default:
        return 'neutral';
    }
  }

  displaySnapNote(snap: BackupSnapshotSummary): string {
    if (!snap.note) return '';
    if (snap.kind === 'auto_stable' || snap.kind === 'auto_daily') {
      return '';
    }
    return snap.note;
  }

  formatBytes(bytes: number | null | undefined): string {
    const n = Number(bytes || 0);
    if (n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  formatTime(ts: number | null | undefined): string {
    if (!ts) return '—';
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '—';
    const pad = (v: number) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private formatError(err: unknown): string {
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && 'message' in err) {
      return String((err as { message: unknown }).message);
    }
    return String(err || '操作失败');
  }
}
