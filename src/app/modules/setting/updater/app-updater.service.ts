import {Injectable, NgZone} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {open as openExternal} from '@tauri-apps/api/shell';
import {i18nT} from '../../../share/i18n';

export interface UpdaterConfigView {
  current_version: string;
  build_number: string;
  git_commit: string;
  build_date: string;
  build_profile: string;
  os_version: string;
  bundle_identifier: string;
  data_dir: string;
  platform: string;
  arch_label: string;
  release_repo: string;
  releases_page_url: string;
  can_self_install: boolean;
  running_app_path: string | null;
  auto_check: boolean;
  mirror_prefix: string;
  skipped_version: string;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  is_skipped: boolean;
  pub_date: string;
  notes: string;
  release_url: string;
  download_url: string;
  dmg_url: string | null;
  sha256: string;
  size: number;
  platform: string;
  can_self_install: boolean;
  running_app_path: string | null;
  status_hint: string;
}

export interface UpdateProgressEvent {
  phase: 'checking' | 'downloading' | 'verifying' | 'extracting' | 'installing' | 'restarting' | 'error' | string;
  pct: number;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  message: string;
}

@Injectable({providedIn: 'root'})
export class AppUpdaterService {
  public config: UpdaterConfigView | null = null;
  public checkResult: UpdateCheckResult | null = null;
  public progress: UpdateProgressEvent | null = null;
  public checking = false;
  public installing = false;
  public savingConfig = false;
  public error = '';
  public lastCheckedAt: number | null = null;

  private unlistenProgress: UnlistenFn | null = null;
  private startupScheduled = false;

  constructor(private zone: NgZone) {}

  get hasAvailableUpdate(): boolean {
    return !!(this.checkResult?.has_update && !this.checkResult?.is_skipped);
  }

  private async ensureProgressListener(): Promise<void> {
    if (this.unlistenProgress) return;
    try {
      this.unlistenProgress = await listen<UpdateProgressEvent>('APP_UPDATE_PROGRESS', (ev) => {
        this.zone.run(() => {
          this.progress = ev.payload;
        });
      });
    } catch {
      // outside Tauri runtime
    }
  }

  async loadConfig(): Promise<UpdaterConfigView | null> {
    try {
      const cfg = await invoke<UpdaterConfigView>('app_update_get_config');
      this.config = cfg;
      return cfg;
    } catch {
      return null;
    }
  }

  scheduleStartupSilentCheck(): void {
    if (this.startupScheduled) return;
    this.startupScheduled = true;
    void this.ensureProgressListener();
    void this.loadConfig().then((cfg) => {
      if (cfg?.auto_check) {
        setTimeout(() => {
          void this.checkForUpdates(true);
        }, 4500);
      }
    });
  }

  async checkForUpdates(silent = false): Promise<UpdateCheckResult | null> {
    if (this.checking || this.installing) return this.checkResult;
    await this.ensureProgressListener();
    this.checking = true;
    if (!silent) {
      this.error = '';
    }
    try {
      const res = await invoke<UpdateCheckResult>('app_update_check');
      this.checkResult = res;
      this.lastCheckedAt = Date.now();
      return res;
    } catch (e: any) {
      if (!silent) {
        this.error = typeof e === 'string' ? e : (e?.message || i18nT('setting.updater.checkFailed'));
      }
      return null;
    } finally {
      this.checking = false;
    }
  }

  async installUpdate(): Promise<void> {
    if (this.installing) return;
    await this.ensureProgressListener();
    this.installing = true;
    this.error = '';
    this.progress = {
      phase: 'checking',
      pct: 2,
      downloaded_bytes: 0,
      total_bytes: this.checkResult?.size || 0,
      speed_bps: 0,
      message: i18nT('setting.updater.preparingDownload'),
    };
    try {
      await invoke<void>('app_update_install');
    } catch (e: any) {
      this.error = typeof e === 'string' ? e : (e?.message || i18nT('setting.updater.installFailed'));
      this.installing = false;
      this.progress = null;
    }
  }

  async saveConfig(autoCheck: boolean, mirrorPrefix: string, skippedVersion?: string): Promise<void> {
    this.savingConfig = true;
    this.error = '';
    try {
      const next = await invoke<UpdaterConfigView>('app_update_save_config', {
        auto_check: autoCheck,
        mirror_prefix: mirrorPrefix.trim(),
        skipped_version: skippedVersion ?? null,
      });
      this.config = next;
      if (this.checkResult && skippedVersion !== undefined) {
        this.checkResult = {
          ...this.checkResult,
          is_skipped: this.checkResult.has_update && !!next.skipped_version && next.skipped_version === this.checkResult.latest_version,
        };
      }
    } catch (e: any) {
      this.error = typeof e === 'string' ? e : (e?.message || i18nT('setting.updater.saveConfigFailed'));
    } finally {
      this.savingConfig = false;
    }
  }

  async openExternalUrl(url: string | null | undefined): Promise<void> {
    if (!url) return;
    try {
      await openExternal(url);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }
}
