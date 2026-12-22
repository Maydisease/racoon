import { Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { UnlistenFn } from '@tauri-apps/api/event';
import {
  BackupApi,
  BackupConfig,
  BackupOverview,
  BackupSnapshotSummary,
} from './backup.api';
import {
  CloudR2SnapshotsOverview,
  CloudR2SnapshotSummary,
  CloudSyncApi,
  CloudSyncPublicStatus,
  SyncSafetyAlert,
} from '../cloudSync/cloud-sync.api';
import { I18nService } from '../../../share/i18n';

export interface UnifiedBackupItem {
  key: string;
  createdAtMs: number;
  kind: string;
  badgeLabelKey: string;
  badgeClass: string;
  note: string;
  stats: {
    note: number;
    whiteboard: number;
    bookmark: number;
    vault: number;
    assets: number | null;
  };
  logicalBytes: number | null;
  localSnap: BackupSnapshotSummary | null;
  cloudSnap: CloudR2SnapshotSummary | null;
}

const MERGE_WINDOW_MS = 3 * 60 * 1000;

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
  public resolvingAlert: 'approve_once' | 'override_cloud' | 'dismiss' | null = null;

  public bannerOk = '';
  public bannerError = '';

  public exportingKey = '';
  public confirmDeleteKey = '';
  public deletingKey = '';

  public restoreTarget: UnifiedBackupItem | null = null;
  public restoreCreateSafety = true;
  public restoring = false;
  public restoreError = '';
  public lastRestoreCompleted = false;

  public showLegacyBins = false;
  public deletingLegacyName = '';

  public readonly snapshotPreviewLimit = 5;
  public showAllSnapshots = false;

  private r2Snapshots: CloudR2SnapshotsOverview | null = null;
  private cachedUnified: UnifiedBackupItem[] = [];

  private unlistenBackup: UnlistenFn | null = null;
  private unlistenSyncStatus: UnlistenFn | null = null;

  constructor(
    private zone: NgZone,
    private readonly i18n: I18nService,
  ) {}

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
            void this.refreshR2SnapshotsSilent();
          } else if (!this.cloudR2SnapshotsReady) {
            this.r2Snapshots = null;
            this.rebuildUnifiedSnapshots();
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

  get unifiedSnapshots(): UnifiedBackupItem[] {
    return this.cachedUnified;
  }

  get visibleSnapshots(): UnifiedBackupItem[] {
    const all = this.cachedUnified;
    return this.showAllSnapshots ? all : all.slice(0, this.snapshotPreviewLimit);
  }

  get hiddenSnapshotCount(): number {
    return Math.max(0, this.cachedUnified.length - this.snapshotPreviewLimit);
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
        this.r2Snapshots = await CloudSyncApi.listR2Snapshots().catch(() => this.r2Snapshots);
      } else {
        this.r2Snapshots = null;
      }
      this.rebuildUnifiedSnapshots();
    } catch (err) {
      this.loadError = this.formatError(err);
    } finally {
      this.loading = false;
    }
  }

  async refreshOverviewSilent(): Promise<void> {
    try {
      this.overview = await BackupApi.getOverview();
      this.rebuildUnifiedSnapshots();
    } catch {
      // ignore transient background refresh failure
    }
  }

  private async refreshR2SnapshotsSilent(): Promise<void> {
    if (!this.cloudR2SnapshotsReady) return;
    try {
      this.r2Snapshots = await CloudSyncApi.listR2Snapshots();
      this.rebuildUnifiedSnapshots();
    } catch {
      // keep existing list when offline
    }
  }

  async createBackupNow(): Promise<void> {
    if (this.creatingBackup) return;
    this.creatingBackup = true;
    this.bannerOk = '';
    this.bannerError = '';
    try {
      const res = await BackupApi.createNow(null);
      // Silently mirror a backup point in cloud R2 when cloud sync is active (best-effort)
      if (this.cloudR2SnapshotsReady) {
        await CloudSyncApi.createR2Snapshot('手动备份').catch(() => null);
      }
      await Promise.all([
        this.refreshOverviewSilent(),
        this.cloudR2SnapshotsReady ? this.refreshR2SnapshotsSilent() : Promise.resolve(),
      ]);
      this.bannerOk =
        res.message ||
        this.i18n.t(res.created ? 'setting.backup.msg.created' : 'setting.backup.msg.duplicate');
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
      this.rebuildUnifiedSnapshots();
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
      this.rebuildUnifiedSnapshots();
      this.bannerOk = this.i18n.t('setting.backup.msg.dirUpdated');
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
      this.rebuildUnifiedSnapshots();
      this.bannerOk = this.i18n.t('setting.backup.msg.dirReset');
    } catch (err) {
      this.bannerError = this.formatError(err);
    }
  }

  async resolveSafetyAlert(action: 'approve_once' | 'override_cloud' | 'dismiss'): Promise<void> {
    if (this.resolvingAlert) return;
    this.resolvingAlert = action;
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
      this.resolvingAlert = null;
    }
  }

  async exportBackup(item: UnifiedBackupItem): Promise<void> {
    const snap = item.localSnap;
    if (!snap || this.exportingKey) return;
    this.bannerError = '';
    this.bannerOk = '';
    try {
      const dest = await BackupApi.pickExportDestination(`${snap.id}.racoonbak`);
      if (!dest) return;
      this.exportingKey = item.key;
      const rep = await BackupApi.exportBundle(snap.id, dest);
      this.bannerOk = this.i18n.t('setting.backup.msg.exported', {size: this.formatBytes(rep.bundle_bytes)});
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.exportingKey = '';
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
      this.bannerOk = this.i18n.t('setting.backup.msg.imported');
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.importingBundle = false;
    }
  }

  openRestoreModal(item: UnifiedBackupItem): void {
    this.restoreTarget = item;
    this.restoreCreateSafety = true;
    this.restoreError = '';
  }

  closeRestoreModal(): void {
    if (this.restoring) return;
    this.restoreTarget = null;
    this.restoreError = '';
  }

  async confirmRestore(): Promise<void> {
    const target = this.restoreTarget;
    if (!target || this.restoring) return;
    this.restoring = true;
    this.restoreError = '';
    this.bannerOk = '';
    this.bannerError = '';
    try {
      if (target.localSnap) {
        // Restore full local backup (including attachments) and automatically sync to cloud when enabled
        await BackupApi.restoreSnapshot(
          target.localSnap.id,
          this.restoreCreateSafety,
          this.cloudConfiguredAndReady,
        );
      } else if (target.cloudSnap) {
        // Restore cloud backup point and immediately pull & apply to this Mac atomically
        await CloudSyncApi.restoreR2Snapshot(
          target.cloudSnap.id,
          this.restoreCreateSafety,
        );
      } else {
        throw new Error(this.i18n.t('setting.backup.err.invalidRecord'));
      }
      this.lastRestoreCompleted = true;
      this.restoreTarget = null;
      await this.refreshAll();
      this.bannerOk = this.i18n.t('setting.backup.msg.restored');
    } catch (err) {
      this.restoreError = this.formatError(err);
    } finally {
      this.restoring = false;
    }
  }

  reloadWindow(): void {
    window.location.reload();
  }

  async deleteBackup(item: UnifiedBackupItem): Promise<void> {
    if (this.deletingKey) return;
    this.deletingKey = item.key;
    this.bannerError = '';
    try {
      const tasks: Array<Promise<unknown>> = [];
      if (item.localSnap) {
        tasks.push(BackupApi.deleteSnapshot(item.localSnap.id));
      }
      if (item.cloudSnap) {
        tasks.push(CloudSyncApi.deleteR2Snapshot(item.cloudSnap.id));
      }
      await Promise.all(tasks);
      this.confirmDeleteKey = '';
      await Promise.all([
        this.refreshOverviewSilent(),
        item.cloudSnap ? this.refreshR2SnapshotsSilent() : Promise.resolve(),
      ]);
    } catch (err) {
      this.bannerError = this.formatError(err);
    } finally {
      this.deletingKey = '';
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

  private toMs(ts: number | null | undefined): number {
    const n = Number(ts || 0);
    if (!n) return 0;
    return n > 1e12 ? n : n * 1000;
  }

  private isR2PreUpgrade(snap: CloudR2SnapshotSummary): boolean {
    return (
      snap.kind === 'pre_upgrade' ||
      (snap.kind === 'manual' && Boolean(snap.note?.startsWith('升级前保护快照')))
    );
  }

  private cleanUnifiedNote(kind: string, rawNote: string | null | undefined): string {
    const note = (rawNote || '').trim();
    if (!note) return '';
    if (
      kind === 'auto_stable' ||
      kind === 'auto_daily' ||
      note === '手动备份' ||
      note === '手动云端快照' ||
      note === '每日定时密文快照' ||
      note === '每日自动密文快照' ||
      note.startsWith('恢复云端快照 ') ||
      note.startsWith('恢复备份 ')
    ) {
      return '';
    }
    if (note.startsWith('升级前保护快照')) {
      return note.replace(/^升级前保护快照\s*/, '').trim();
    }
    return note;
  }

  private rebuildUnifiedSnapshots(): void {
    const localList = this.overview?.snapshots || [];
    const cloudList = this.r2Snapshots?.snapshots || [];

    const items: UnifiedBackupItem[] = localList.map((snap) => ({
      key: `local:${snap.id}`,
      createdAtMs: this.toMs(snap.created_at),
      kind: snap.kind,
      badgeLabelKey: this.kindLabelKey(snap.kind),
      badgeClass: this.kindBadgeClass(snap.kind),
      note: this.cleanUnifiedNote(snap.kind, snap.note),
      stats: {
        note: snap.stats.note_count,
        whiteboard: snap.stats.whiteboard_count,
        bookmark: snap.stats.bookmark_count,
        vault: snap.stats.vault_item_count,
        assets: (snap.stats.note_asset_count || 0) + (snap.stats.whiteboard_asset_count || 0),
      },
      logicalBytes: snap.logical_bytes,
      localSnap: snap,
      cloudSnap: null,
    }));

    // Merge cloud backup points into the same unified timeline, deduplicating paired points within 3 minutes
    for (const csnap of cloudList) {
      const cMs = this.toMs(csnap.created_at);
      const effectiveKind = this.isR2PreUpgrade(csnap) ? 'pre_upgrade' : csnap.kind;
      let bestMatch: UnifiedBackupItem | null = null;
      let bestDelta = Infinity;
      for (const item of items) {
        if (item.cloudSnap) continue;
        const delta = Math.abs(item.createdAtMs - cMs);
        if (delta <= MERGE_WINDOW_MS && delta < bestDelta) {
          bestDelta = delta;
          bestMatch = item;
        }
      }
      if (bestMatch) {
        bestMatch.cloudSnap = csnap;
        if (!bestMatch.note) {
          bestMatch.note = this.cleanUnifiedNote(effectiveKind, csnap.note);
        }
      } else {
        items.push({
          key: `cloud:${csnap.id}`,
          createdAtMs: cMs,
          kind: effectiveKind,
          badgeLabelKey: this.kindLabelKey(effectiveKind),
          badgeClass: this.kindBadgeClass(effectiveKind),
          note: this.cleanUnifiedNote(effectiveKind, csnap.note),
          stats: {
            note: csnap.counts.note,
            whiteboard: csnap.counts.whiteboard,
            bookmark: csnap.counts.bookmark,
            vault: csnap.counts.vault,
            assets: null,
          },
          logicalBytes: null,
          localSnap: null,
          cloudSnap: csnap,
        });
      }
    }

    items.sort((a, b) => b.createdAtMs - a.createdAtMs);
    this.cachedUnified = items;
  }

  kindLabelKey(kind: string): string {
    switch (kind) {
      case 'manual':
        return 'setting.backup.kind.manual';
      case 'auto_stable':
      case 'auto_daily':
        return 'setting.backup.kind.auto';
      case 'pre_upgrade':
        return 'setting.backup.kind.preUpgrade';
      case 'pre_restore':
        return 'setting.backup.kind.preRestore';
      case 'pre_sync':
        return 'setting.backup.kind.preSync';
      case 'imported':
        return 'setting.backup.kind.imported';
      default:
        return 'setting.backup.kind.default';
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
    return String(err || this.i18n.t('setting.backup.err.opFailed'));
  }
}
