import {Component, OnInit} from '@angular/core';
import {AppUpdaterService} from './app-updater.service';
import {APP_VERSION} from '../../../share/app-version';

@Component({
  selector: 'app-update-setting',
  template: `
    <div class="upd-wrap">
      <!-- 版本与更新主卡片 -->
      <section class="upd-card hero">
        <div class="upd-hero-top">
          <div class="upd-id">
            <div class="upd-badge">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M10 3.2v9.4M6.4 9.2 10 12.8l3.6-3.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M4.2 15.6h11.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
              </svg>
            </div>
            <div>
              <div class="upd-ver-row">
                <span class="upd-app-name">Racoon Desktop</span>
                <span class="upd-ver-pill">v{{ updater.config?.current_version || fallbackVersion }}</span>
                @if (updater.checkResult?.has_update) {
                  <span class="upd-new-pill">发现新版本 v{{ updater.checkResult?.latest_version }}</span>
                } @else if (updater.checkResult) {
                  <span class="upd-ok-pill">{{ updater.checkResult.status_hint }}</span>
                }
              </div>
              <div class="upd-meta">
                <span>{{ updater.config?.arch_label || 'macOS · Apple Silicon' }}</span>
                <span>·</span>
                <span>Ed25519 签名验证</span>
                <span>·</span>
                <span>GitHub Releases</span>
              </div>
            </div>
          </div>

          <div class="upd-hero-actions">
            @if (updater.checkResult?.has_update) {
              <button
                type="button"
                class="u-btn primary"
                [disabled]="updater.installing || !updater.checkResult?.can_self_install"
                (click)="updater.installUpdate()"
              >
                {{ updater.installing ? '正在升级…' : '立即下载并升级' }}
              </button>
              <button
                type="button"
                class="u-btn"
                [disabled]="updater.installing"
                (click)="openDmg()"
              >
                浏览器下载 DMG
              </button>
            }
            <button
              type="button"
              class="u-btn"
              [disabled]="updater.checking || updater.installing"
              (click)="updater.checkForUpdates(false)"
            >
              {{ updater.checking ? '检查中…' : '检查更新' }}
            </button>
          </div>
        </div>

        @if (updater.progress; as prog) {
          <div class="upd-progress">
            <div class="up-row">
              <span class="up-msg">{{ prog.message }}</span>
              <span class="up-stat">
                @if (prog.total_bytes > 0 && prog.phase === 'downloading') {
                  {{ formatBytes(prog.downloaded_bytes) }} / {{ formatBytes(prog.total_bytes) }}
                  @if (prog.speed_bps > 0) {
                    · {{ formatBytes(prog.speed_bps) }}/s
                  }
                }
                <strong>{{ prog.pct }}%</strong>
              </span>
            </div>
            <div class="up-track">
              <div class="up-fill" [style.width.%]="prog.pct"></div>
            </div>
          </div>
        }

        @if (updater.error) {
          <div class="upd-error">{{ updater.error }}</div>
        }

        @if (updater.checkResult?.has_update && !updater.checkResult?.can_self_install) {
          <div class="upd-dev-tip">
            当前运行的是本地开发二进制，不支持直接替换应用包；请安装正式打包的 <code>racoon.app</code> 后体验一键在线升级，或点击「浏览器下载 DMG」。
          </div>
        }

        @if (updater.checkResult?.has_update && updater.checkResult?.notes) {
          <div class="upd-notes">
            <div class="un-head">
              <span>v{{ updater.checkResult?.latest_version }} 更新日志</span>
              @if (updater.checkResult?.pub_date) {
                <span class="un-date">{{ formatDate(updater.checkResult!.pub_date) }}</span>
              }
            </div>
            <pre class="un-body">{{ updater.checkResult?.notes }}</pre>
          </div>
        }
      </section>

      <!-- 更新策略与镜像配置 -->
      <section class="upd-card">
        <div class="uc-title">更新策略与网络加速</div>

        <div class="uc-row">
          <div class="uc-text">
            <div class="uc-name">启动时自动检查更新</div>
            <div class="uc-desc">应用启动数秒后在后台静默检查是否有新版本，仅显示角标提示，不会强制打断或自动重启。</div>
          </div>
          <label class="u-switch">
            <input type="checkbox" [checked]="autoCheck" (change)="onToggleAutoCheck($event)" />
            <span class="u-slider"></span>
          </label>
        </div>

        <div class="uc-row col">
          <div class="uc-text">
            <div class="uc-name">GitHub 下载镜像前缀（可选）</div>
            <div class="uc-desc">如果直连 GitHub Releases 较慢，可填写加速前缀（失败时会自动回退直连 GitHub）。</div>
          </div>
          <div class="uc-mirror-box">
            <input
              type="text"
              class="u-inp"
              [(ngModel)]="mirrorPrefix"
              placeholder="留空则直连 GitHub，例如 https://ghfast.top/"
              (keydown.enter)="saveMirror()"
            />
            <button type="button" class="u-btn" [disabled]="updater.savingConfig" (click)="saveMirror()">
              {{ savedHint ? '已保存' : '保存' }}
            </button>
          </div>
          <div class="uc-presets">
            <button type="button" class="u-chip" [class.active]="!mirrorPrefix.trim()" (click)="applyMirrorPreset('')">直连 GitHub</button>
            <button type="button" class="u-chip" [class.active]="mirrorPrefix.trim() === 'https://ghfast.top/'" (click)="applyMirrorPreset('https://ghfast.top/')">ghfast.top</button>
            <button type="button" class="u-chip" [class.active]="mirrorPrefix.trim() === 'https://gh-proxy.com/'" (click)="applyMirrorPreset('https://gh-proxy.com/')">gh-proxy.com</button>
          </div>
        </div>

        <div class="uc-row">
          <div class="uc-text">
            <div class="uc-name">发布仓库与历史版本</div>
            <div class="uc-desc">
              {{ updater.config?.release_repo || 'Maydisease/racoon-releases' }} · 所有升级包均经过 SHA-256 与 Ed25519 双重校验
            </div>
          </div>
          <button type="button" class="u-btn" (click)="updater.openExternalUrl(updater.checkResult?.release_url || updater.config?.releases_page_url)">
            打开 Releases ↗
          </button>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .upd-wrap {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .upd-card {
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, .075);
      background: rgba(255, 255, 255, .024);
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .upd-hero-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .upd-id {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }
    .upd-badge {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: linear-gradient(135deg, rgba(59, 130, 246, .22), rgba(99, 102, 241, .16));
      border: 1px solid rgba(96, 165, 250, .32);
      color: #93C5FD;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      svg { width: 20px; height: 20px; }
    }
    .upd-ver-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }
    .upd-app-name {
      font-size: 15px;
      font-weight: 600;
      color: #F4F7FC;
    }
    .upd-ver-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      background: rgba(255, 255, 255, .07);
      border: 1px solid rgba(255, 255, 255, .1);
      color: #CBD5E1;
    }
    .upd-new-pill {
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: rgba(59, 130, 246, .2);
      border: 1px solid rgba(96, 165, 250, .42);
      color: #93C5FD;
    }
    .upd-ok-pill {
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      background: rgba(52, 211, 153, .14);
      border: 1px solid rgba(52, 211, 153, .3);
      color: #6EE7B7;
    }
    .upd-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: rgba(148, 163, 184, .82);
      flex-wrap: wrap;
    }
    .upd-hero-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .u-btn {
      height: 31px;
      padding: 0 13px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, .12);
      background: rgba(255, 255, 255, .055);
      color: #E2E8F0;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background .15s ease, border-color .15s ease;
      &:hover:not(:disabled) { background: rgba(255, 255, 255, .11); }
      &:disabled { opacity: .48; cursor: not-allowed; }
      &.primary {
        border-color: transparent;
        background: linear-gradient(135deg, #3B82F6 0%, #6366F1 100%);
        color: #FFF;
        font-weight: 600;
        &:hover:not(:disabled) { filter: brightness(1.08); }
      }
    }
    .upd-progress {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(59, 130, 246, .08);
      border: 1px solid rgba(96, 165, 250, .24);
    }
    .up-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 12px;
      color: #DBEAFE;
    }
    .up-stat {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: rgba(191, 219, 254, .88);
      font-variant-numeric: tabular-nums;
      strong { color: #93C5FD; }
    }
    .up-track {
      height: 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, .1);
      overflow: hidden;
    }
    .up-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #38BDF8 0%, #6366F1 100%);
      transition: width .16s ease-out;
    }
    .upd-error {
      padding: 9px 12px;
      border-radius: 8px;
      background: rgba(244, 63, 94, .12);
      border: 1px solid rgba(244, 63, 94, .32);
      color: #FDA4AF;
      font-size: 12px;
      line-height: 1.5;
    }
    .upd-dev-tip {
      padding: 9px 12px;
      border-radius: 8px;
      background: rgba(251, 191, 36, .1);
      border: 1px solid rgba(251, 191, 36, .28);
      color: #FDE68A;
      font-size: 12px;
      line-height: 1.55;
      code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    }
    .upd-notes {
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, .07);
      background: rgba(14, 16, 22, .55);
      padding: 12px 14px;
    }
    .un-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      color: #CBD5E1;
      margin-bottom: 8px;
    }
    .un-date {
      font-weight: 400;
      color: rgba(148, 163, 184, .75);
    }
    .un-body {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      font-family: inherit;
      font-size: 12.5px;
      line-height: 1.65;
      color: rgba(226, 232, 240, .86);
      max-height: 220px;
      overflow-y: auto;
    }
    .uc-title {
      font-size: 13px;
      font-weight: 600;
      color: #E2E8F0;
    }
    .uc-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-top: 12px;
      border-top: 1px solid rgba(255, 255, 255, .06);
      &.col {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
      }
    }
    .uc-name {
      font-size: 13px;
      font-weight: 500;
      color: #F1F5F9;
      margin-bottom: 3px;
    }
    .uc-desc {
      font-size: 12px;
      color: rgba(148, 163, 184, .82);
      line-height: 1.5;
    }
    .uc-mirror-box {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .u-inp {
      flex: 1;
      height: 32px;
      padding: 0 11px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, .11);
      background: rgba(12, 14, 20, .72);
      color: #E2E8F0;
      font-size: 12.5px;
      outline: none;
      &:focus { border-color: rgba(96, 165, 250, .55); }
    }
    .uc-presets {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .u-chip {
      height: 24px;
      padding: 0 9px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, .1);
      background: rgba(255, 255, 255, .04);
      color: #94A3B8;
      font-size: 11.5px;
      cursor: pointer;
      &:hover { color: #E2E8F0; background: rgba(255, 255, 255, .08); }
      &.active {
        border-color: rgba(96, 165, 250, .48);
        background: rgba(59, 130, 246, .18);
        color: #93C5FD;
      }
    }
    .u-switch {
      position: relative;
      display: inline-block;
      width: 38px;
      height: 22px;
      flex-shrink: 0;
      input { opacity: 0; width: 0; height: 0; }
    }
    .u-slider {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: rgba(255, 255, 255, .14);
      cursor: pointer;
      transition: background .18s ease;
      &::before {
        content: '';
        position: absolute;
        left: 2px;
        top: 2px;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: #FFF;
        transition: transform .18s ease;
      }
    }
    .u-switch input:checked + .u-slider {
      background: #3B82F6;
      &::before { transform: translateX(16px); }
    }
  `],
})
export class AppUpdateSettingComponent implements OnInit {
  public readonly fallbackVersion = APP_VERSION;
  public autoCheck = true;
  public mirrorPrefix = '';
  public savedHint = false;
  private saveHintTimer: any = null;

  constructor(public updater: AppUpdaterService) {}

  async ngOnInit(): Promise<void> {
    const cfg = await this.updater.loadConfig();
    if (cfg) {
      this.autoCheck = cfg.auto_check;
      this.mirrorPrefix = cfg.mirror_prefix || '';
    }
  }

  async onToggleAutoCheck(ev: Event): Promise<void> {
    this.autoCheck = !!(ev.target as HTMLInputElement).checked;
    await this.updater.saveConfig(this.autoCheck, this.mirrorPrefix);
  }

  async applyMirrorPreset(prefix: string): Promise<void> {
    this.mirrorPrefix = prefix;
    await this.saveMirror();
  }

  async saveMirror(): Promise<void> {
    await this.updater.saveConfig(this.autoCheck, this.mirrorPrefix);
    this.savedHint = true;
    clearTimeout(this.saveHintTimer);
    this.saveHintTimer = setTimeout(() => {
      this.savedHint = false;
    }, 1500);
  }

  openDmg(): void {
    const url = this.updater.checkResult?.dmg_url || this.updater.checkResult?.release_url;
    void this.updater.openExternalUrl(url);
  }

  formatBytes(n: number): string {
    if (!n || n <= 0) return '0 B';
    if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${n} B`;
  }

  formatDate(iso: string): string {
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  }
}
