import {Component, OnInit} from '@angular/core';
import {AppUpdaterService} from '../updater/app-updater.service';
import {APP_VERSION} from '../../../share/app-version';

@Component({
  selector: 'app-about-setting',
  template: `
    <div class="ab-page">
      <!-- 顶部品牌主视觉 -->
      <header class="ab-hero">
        <div class="ab-icon-stage">
          <div class="ab-icon-glow" aria-hidden="true"></div>
          <img class="ab-icon" src="assets/app-icon.png" alt="Racoon" draggable="false" />
        </div>

        <div class="ab-title-row">
          <h1 class="ab-wordmark">Racoon</h1>
          <button
            type="button"
            class="ab-ver-badge"
            [title]="'点击复制版本号 v' + displayVersion"
            (click)="copyText('v' + displayVersion, 'ver')"
          >
            <span>v{{ displayVersion }}</span>
            @if (copiedKey === 'ver') {
              <span class="ab-copied-dot">已复制</span>
            }
          </button>
        </div>

        <p class="ab-tagline">本地优先、端到端加密的个人知识、白板与密码工作台</p>

        <div class="ab-actions">
          @if (updater.checkResult?.has_update) {
            <button
              type="button"
              class="ab-btn primary"
              [disabled]="updater.installing"
              (click)="onUpgradeAction()"
            >
              {{ updater.installing ? '正在升级…' : ('升级至 v' + updater.checkResult?.latest_version) }}
            </button>
          } @else {
            <button
              type="button"
              class="ab-btn"
              [disabled]="updater.checking || updater.installing"
              (click)="updater.checkForUpdates(false)"
            >
              <svg class="ab-btn-ico" [class.spin]="updater.checking" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M13.2 8a5.2 5.2 0 1 1-1.35-3.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>
                <path d="M13.2 2.9v2.2h-2.2" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span>{{ updater.checking ? '检查中…' : '检查更新' }}</span>
            </button>
          }

          <button type="button" class="ab-btn" (click)="copyDiagnostics()">
            <svg class="ab-btn-ico" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="5.4" y="5.4" width="7.8" height="7.8" rx="1.6" stroke="currentColor" stroke-width="1.3"/>
              <path d="M10.6 5.4V4.2A1.4 1.4 0 0 0 9.2 2.8H4.2A1.4 1.4 0 0 0 2.8 4.2v5a1.4 1.4 0 0 0 1.4 1.4h1.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
            </svg>
            <span>{{ copiedKey === 'diag' ? '已复制信息 ✓' : '复制版本信息' }}</span>
          </button>

          <button
            type="button"
            class="ab-btn ghost"
            (click)="updater.openExternalUrl(updater.checkResult?.release_url || updater.config?.releases_page_url || 'https://github.com/Maydisease/racoon-releases/releases')"
          >
            <span>发布记录</span>
            <span class="ab-ext" aria-hidden="true">↗</span>
          </button>
        </div>

        @if (!updater.checking && updater.checkResult && !updater.checkResult.has_update && !updater.error) {
          <div class="ab-status-note ok">
            <span class="ab-dot"></span>
            <span>{{ updater.checkResult.status_hint || '当前已是最新版本' }}</span>
          </div>
        }

        @if (updater.error) {
          <div class="ab-status-note err">{{ updater.error }}</div>
        }

        @if (updater.progress; as prog) {
          <div class="ab-inline-prog">
            <div class="ab-prog-meta">
              <span>{{ prog.message }}</span>
              <strong>{{ prog.pct }}%</strong>
            </div>
            <div class="ab-prog-track">
              <div class="ab-prog-fill" [style.width.%]="prog.pct"></div>
            </div>
          </div>
        }
        @if (updater.checkResult?.has_update && updater.checkResult?.notes) {
          <div class="ab-release-notes">
            <div class="ab-rn-head">v{{ updater.checkResult?.latest_version }} 更新内容</div>
            <pre class="ab-rn-body">{{ updater.checkResult?.notes }}</pre>
          </div>
        }
      </header>

      <!-- 无外边框规格信息表：版本与发布 -->
      <section class="ab-section">
        <div class="ab-sec-head">
          <span class="ab-sec-title">版本与发布</span>
          <button
            type="button"
            class="ab-sec-link"
            [attr.aria-expanded]="updatePrefsOpen"
            (click)="updatePrefsOpen = !updatePrefsOpen"
          >
            {{ updatePrefsOpen ? '收起更新选项' : '更新选项 ▾' }}
          </button>
        </div>

        @if (updatePrefsOpen) {
          <div class="ab-prefs-drawer">
            <div class="ab-pref-row">
              <div class="ab-pref-text">
                <div class="ab-pref-name">启动时自动检查更新</div>
                <div class="ab-pref-desc">后台静默检查新版本，仅显示角标提醒。</div>
              </div>
              <label class="ab-switch">
                <input type="checkbox" [checked]="autoCheck" (change)="onToggleAutoCheck($event)" />
                <span class="ab-slider"></span>
              </label>
            </div>

            <div class="ab-pref-row col">
              <div class="ab-pref-text">
                <div class="ab-pref-name">GitHub 下载镜像（可选）</div>
                <div class="ab-pref-desc">直连较慢时可填加速前缀，失败自动回退直连。</div>
              </div>
              <div class="ab-mirror-row">
                <input
                  type="text"
                  class="ab-mirror-inp"
                  [(ngModel)]="mirrorPrefix"
                  placeholder="留空则直连 GitHub"
                  (keydown.enter)="saveMirror()"
                />
                <button type="button" class="ab-btn sm" [disabled]="updater.savingConfig" (click)="saveMirror()">
                  {{ mirrorSavedHint ? '已保存' : '保存' }}
                </button>
              </div>
              <div class="ab-mirror-chips">
                <button type="button" class="ab-chip" [class.active]="!mirrorPrefix.trim()" (click)="applyMirrorPreset('')">直连</button>
                <button type="button" class="ab-chip" [class.active]="mirrorPrefix.trim() === 'https://ghfast.top/'" (click)="applyMirrorPreset('https://ghfast.top/')">ghfast.top</button>
                <button type="button" class="ab-chip" [class.active]="mirrorPrefix.trim() === 'https://gh-proxy.com/'" (click)="applyMirrorPreset('https://gh-proxy.com/')">gh-proxy.com</button>
              </div>
            </div>
          </div>
        }
        <table class="ab-table" aria-label="版本与发布信息">
          <tbody>
            <tr>
              <th>应用版本</th>
              <td>
                <span class="ab-mono ab-strong">v{{ displayVersion }}</span>
                @if (updater.checkResult?.has_update) {
                  <span class="ab-tag blue">可升级 v{{ updater.checkResult?.latest_version }}</span>
                } @else {
                  <span class="ab-tag">{{ buildProfileLabel }}</span>
                }
              </td>
            </tr>
            <tr>
              <th>构建编号</th>
              <td>
                <span class="ab-mono">{{ updater.config?.build_number || '—' }}</span>
              </td>
            </tr>
            <tr>
              <th>代码提交</th>
              <td>
                <span class="ab-mono">{{ updater.config?.git_commit || '—' }}</span>
                @if (updater.config?.build_date) {
                  <span class="ab-sep">·</span>
                  <span class="ab-muted ab-mono">{{ updater.config?.build_date }}</span>
                }
              </td>
            </tr>
            <tr>
              <th>更新通道</th>
              <td>
                <span>GitHub Releases</span>
                <span class="ab-sep">·</span>
                <span class="ab-muted">Ed25519 + SHA-256 签名校验</span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- 无外边框规格信息表：运行环境与安全 -->
      <section class="ab-section">
        <div class="ab-sec-head">
          <span class="ab-sec-title">运行环境与安全</span>
        </div>
        <table class="ab-table" aria-label="运行环境与安全信息">
          <tbody>
            <tr>
              <th>运行平台</th>
              <td>
                <span>{{ platformSummary }}</span>
              </td>
            </tr>
            <tr>
              <th>应用标识</th>
              <td>
                <span class="ab-mono">{{ updater.config?.bundle_identifier || 'com.medivh-racoon.dev' }}</span>
              </td>
            </tr>
            <tr>
              <th>内核架构</th>
              <td>
                <span>Tauri</span>
                <span class="ab-sep">·</span>
                <span>Rust</span>
                <span class="ab-sep">·</span>
                <span>Angular 17</span>
                <span class="ab-sep">·</span>
                <span>SQLCipher</span>
              </td>
            </tr>
            <tr>
              <th>加密体系</th>
              <td>
                <span class="ab-mono ab-muted-bright">Argon2id · XChaCha20-Poly1305 · AES-256-GCM</span>
              </td>
            </tr>
            @if (updater.config?.data_dir) {
              <tr>
                <th>数据目录</th>
                <td>
                  <button
                    type="button"
                    class="ab-path-btn"
                    [title]="updater.config!.data_dir + '（点击复制路径）'"
                    (click)="copyText(updater.config!.data_dir, 'dir')"
                  >
                    <span class="ab-path-text ab-mono">{{ shortDataDir }}</span>
                    <span class="ab-path-copy">{{ copiedKey === 'dir' ? '已复制' : '复制' }}</span>
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </section>

      <!-- 底部品牌版权注脚 -->
      <footer class="ab-footer">
        <span>Copyright © 2026 Racoon. All rights reserved.</span>
        <span class="ab-foot-sep">·</span>
        <span>Local-First · Zero-Knowledge Privacy</span>
      </footer>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ab-page {
      width: 100%;
      max-width: 640px;
      margin: 0 auto;
      padding: 8px 0 28px;
      display: flex;
      flex-direction: column;
      gap: 32px;
      color: #E2E8F0;
    }

    /* ==================== 顶部品牌主视觉 ==================== */
    .ab-hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 10px 0 4px;
    }

    .ab-icon-stage {
      position: relative;
      width: 92px;
      height: 92px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 14px;
    }

    .ab-icon-glow {
      position: absolute;
      inset: -36px;
      border-radius: 50%;
      background:
        radial-gradient(circle at 46% 44%, rgba(251, 146, 60, .17) 0%, rgba(251, 146, 60, 0) 56%),
        radial-gradient(circle at 58% 60%, rgba(96, 165, 250, .15) 0%, rgba(96, 165, 250, 0) 64%);
      pointer-events: none;
    }

    .ab-icon {
      position: relative;
      width: 84px;
      height: 84px;
      object-fit: contain;
      user-select: none;
      filter: drop-shadow(0 12px 24px rgba(0, 0, 0, .48));
    }

    .ab-title-row {
      display: inline-flex;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 8px;
    }

    .ab-wordmark {
      margin: 0;
      font-size: 27px;
      font-weight: 650;
      letter-spacing: -0.028em;
      color: #F8FAFC;
      line-height: 1.15;
    }

    .ab-ver-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 23px;
      padding: 0 9px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, .11);
      background: rgba(255, 255, 255, .055);
      color: #CBD5E1;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      font-weight: 550;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      outline: none;
      transform: translateY(-2px);
      transition: background .15s ease, border-color .15s ease, color .15s ease;

      &:hover {
        background: rgba(255, 255, 255, .1);
        border-color: rgba(255, 255, 255, .2);
        color: #F8FAFC;
      }
    }

    .ab-copied-dot {
      font-family: inherit;
      font-size: 10.5px;
      color: #6EE7B7;
    }

    .ab-tagline {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.55;
      color: rgba(148, 163, 184, .86);
      letter-spacing: .01em;
    }

    .ab-actions {
      margin-top: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      flex-wrap: wrap;
    }

    .ab-btn {
      height: 32px;
      padding: 0 14px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, .11);
      background: rgba(255, 255, 255, .048);
      color: #E2E8F0;
      font-size: 12.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      outline: none;
      transition: background .15s ease, border-color .15s ease, color .15s ease, filter .15s ease;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, .095);
        border-color: rgba(255, 255, 255, .18);
        color: #FFFFFF;
      }

      &:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      &.primary {
        border-color: transparent;
        background: linear-gradient(135deg, #3B82F6 0%, #6366F1 100%);
        color: #FFFFFF;
        font-weight: 600;
        box-shadow: 0 4px 14px rgba(59, 130, 246, .28);

        &:hover:not(:disabled) {
          filter: brightness(1.08);
        }
      }

      &.ghost {
        border-color: transparent;
        background: transparent;
        color: rgba(148, 163, 184, .88);

        &:hover:not(:disabled) {
          background: rgba(255, 255, 255, .055);
          color: #F1F5F9;
        }
      }
    }

    .ab-btn-ico {
      width: 13.5px;
      height: 13.5px;
      flex-shrink: 0;
      opacity: .85;

      &.spin {
        animation: ab-spin 1s linear infinite;
      }
    }

    @keyframes ab-spin {
      to { transform: rotate(360deg); }
    }

    .ab-ext {
      font-size: 11.5px;
      opacity: .7;
    }

    .ab-status-note {
      margin-top: 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;

      &.ok {
        color: #6EE7B7;
      }

      &.err {
        color: #FDA4AF;
      }
    }

    .ab-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #34D399;
      box-shadow: 0 0 6px rgba(52, 211, 153, .55);
    }

    .ab-inline-prog {
      margin-top: 14px;
      width: 100%;
      max-width: 380px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ab-prog-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #BFDBFE;
      font-variant-numeric: tabular-nums;
    }

    .ab-prog-track {
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, .1);
      overflow: hidden;
    }

    .ab-prog-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #38BDF8 0%, #6366F1 100%);
      transition: width .16s ease-out;
    }

    /* ==================== 无外边框信息表格 ==================== */
    .ab-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .ab-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px;
    }

    .ab-sec-title {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
      color: rgba(148, 163, 184, .64);
    }

    .ab-sec-link {
      border: none;
      background: transparent;
      padding: 2px 4px;
      font-size: 12px;
      color: rgba(147, 197, 253, .82);
      cursor: pointer;
      outline: none;
      transition: color .15s ease;

      &:hover {
        color: #BFDBFE;
      }
    }

    .ab-table {
      width: 100%;
      border-collapse: collapse;
      border-spacing: 0;
      border-top: 1px solid rgba(255, 255, 255, .075);
      border-bottom: 1px solid rgba(255, 255, 255, .075);
      background: transparent;

      tr {
        border-bottom: 1px solid rgba(255, 255, 255, .052);
        transition: background .14s ease;

        &:last-child {
          border-bottom: none;
        }

        &:hover {
          background: rgba(255, 255, 255, .022);
        }
      }

      th,
      td {
        padding: 12.5px 4px;
        font-size: 13px;
        line-height: 1.45;
        vertical-align: middle;
        border-left: none;
        border-right: none;
      }

      th {
        width: 148px;
        text-align: left;
        font-weight: 450;
        color: rgba(148, 163, 184, .78);
        white-space: nowrap;
      }

      td {
        text-align: right;
        color: #E2E8F0;
      }
    }

    .ab-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 12.5px;
    }

    .ab-strong {
      font-weight: 600;
      color: #F8FAFC;
    }

    .ab-muted {
      color: rgba(148, 163, 184, .82);
    }

    .ab-muted-bright {
      color: rgba(203, 213, 225, .88);
    }

    .ab-sep {
      display: inline-block;
      margin: 0 7px;
      color: rgba(148, 163, 184, .54);
    }

    .ab-tag {
      display: inline-flex;
      align-items: center;
      margin-left: 8px;
      padding: 1px 8px;
      height: 20px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 500;
      background: rgba(255, 255, 255, .06);
      color: rgba(203, 213, 225, .85);
      vertical-align: middle;

      &.blue {
        background: rgba(59, 130, 246, .2);
        color: #93C5FD;
      }
    }

    .ab-path-btn {
      max-width: 440px;
      border: none;
      background: transparent;
      padding: 2px 0;
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      color: rgba(203, 213, 225, .84);
      cursor: pointer;
      outline: none;

      &:hover {
        color: #F8FAFC;

        .ab-path-copy {
          opacity: 1;
          color: #93C5FD;
        }
      }
    }

    .ab-path-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: right;
    }

    .ab-path-copy {
      flex-shrink: 0;
      font-size: 11.5px;
      color: rgba(148, 163, 184, .75);
      opacity: .72;
      transition: opacity .15s ease, color .15s ease;
    }

    /* ==================== 底部版权注脚 ==================== */
    .ab-footer {
      margin-top: 2px;
      padding-top: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 11.5px;
      color: rgba(148, 163, 184, .52);
      letter-spacing: .015em;
      user-select: none;
    }

    .ab-foot-sep {
      opacity: .45;
    }

    /* ==================== 可选更新日志 & 折叠更新选项 ==================== */
    .ab-release-notes {
      width: 100%;
      max-width: 520px;
      margin-top: 14px;
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(255, 255, 255, .028);
      border: 1px solid rgba(255, 255, 255, .07);
      text-align: left;
    }
    .ab-rn-head {
      font-size: 12px;
      font-weight: 600;
      color: #CBD5E1;
      margin-bottom: 6px;
    }
    .ab-rn-body {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      font-family: inherit;
      font-size: 12px;
      line-height: 1.6;
      color: #94A3B8;
      max-height: 180px;
      overflow-y: auto;
    }

    .ab-prefs-drawer {
      margin-bottom: 14px;
      padding: 14px 16px;
      border-radius: 10px;
      background: rgba(255, 255, 255, .024);
      border: 1px solid rgba(255, 255, 255, .07);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .ab-pref-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .ab-pref-row.col {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding-top: 12px;
      border-top: 1px solid rgba(255, 255, 255, .06);
    }
    .ab-pref-name {
      font-size: 12.8px;
      font-weight: 500;
      color: #E2E8F0;
    }
    .ab-pref-desc {
      margin-top: 2px;
      font-size: 11.5px;
      color: rgba(148, 163, 184, .75);
    }
    .ab-switch {
      position: relative;
      display: inline-block;
      width: 36px;
      height: 20px;
      flex-shrink: 0;
      cursor: pointer;
    }
    .ab-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }
    .ab-slider {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: rgba(148, 163, 184, .28);
      transition: background .18s ease;
    }
    .ab-slider::before {
      content: '';
      position: absolute;
      left: 2px;
      top: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #F8FAFC;
      transition: transform .18s ease;
    }
    .ab-switch input:checked + .ab-slider {
      background: #2563EB;
    }
    .ab-switch input:checked + .ab-slider::before {
      transform: translateX(16px);
    }
    .ab-mirror-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ab-mirror-inp {
      flex: 1;
      height: 30px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, .09);
      background: rgba(0, 0, 0, .24);
      color: #E2E8F0;
      font-size: 12px;
      outline: none;
    }
    .ab-mirror-inp:focus {
      border-color: rgba(59, 130, 246, .5);
    }
    .ab-btn.sm {
      height: 30px;
      padding: 0 12px;
      font-size: 12px;
    }
    .ab-mirror-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .ab-chip {
      height: 24px;
      padding: 0 9px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, .08);
      background: rgba(255, 255, 255, .03);
      color: #94A3B8;
      font-size: 11.5px;
      cursor: pointer;
    }
    .ab-chip.active,
    .ab-chip:hover {
      border-color: rgba(59, 130, 246, .45);
      background: rgba(59, 130, 246, .14);
      color: #DBEAFE;
    }
  `],
})
export class AppAboutSettingComponent implements OnInit {
  public copiedKey: '' | 'ver' | 'diag' | 'dir' = '';
  public updatePrefsOpen = false;
  public autoCheck = true;
  public mirrorPrefix = '';
  public mirrorSavedHint = false;
  private copyTimer: any = null;
  private savedTimer: any = null;

  constructor(public updater: AppUpdaterService) {}

  get displayVersion(): string {
    return this.updater.config?.current_version || APP_VERSION;
  }

  get buildProfileLabel(): string {
    return this.updater.config?.build_profile === 'Debug' ? '开发构建' : '正式版';
  }

  get platformSummary(): string {
    const cfg = this.updater.config;
    if (!cfg) return 'macOS · Apple Silicon (arm64)';
    const archPart = cfg.platform === 'darwin-aarch64'
      ? 'Apple Silicon (arm64)'
      : cfg.platform === 'darwin-x86_64'
        ? 'Intel (x64)'
        : cfg.arch_label;
    return cfg.os_version ? `${cfg.os_version} · ${archPart}` : cfg.arch_label;
  }

  get shortDataDir(): string {
    const raw = this.updater.config?.data_dir || '';
    if (raw.length <= 52) return raw;
    const parts = raw.split('/');
    if (parts.length >= 5) {
      return `${parts[0]}/${parts[1]}/…/${parts.slice(-3).join('/')}`;
    }
    return `${raw.slice(0, 18)}…${raw.slice(-30)}`;
  }

  async ngOnInit(): Promise<void> {
    const cfg = this.updater.config || (await this.updater.loadConfig());
    if (cfg) {
      this.autoCheck = cfg.auto_check;
      this.mirrorPrefix = cfg.mirror_prefix || '';
    }
    if (!this.updater.installing) {
      void this.updater.checkForUpdates(false);
    }
  }

  onUpgradeAction(): void {
    if (this.updater.checkResult?.can_self_install) {
      void this.updater.installUpdate();
    } else {
      const url =
        this.updater.checkResult?.dmg_url ||
        this.updater.checkResult?.release_url ||
        this.updater.config?.releases_page_url ||
        'https://github.com/Maydisease/racoon-releases/releases';
      void this.updater.openExternalUrl(url);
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
    this.mirrorSavedHint = true;
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => {
      this.mirrorSavedHint = false;
    }, 1800);
  }

  copyDiagnostics(): void {
    const cfg = this.updater.config;
    const lines = [
      `Racoon Desktop v${this.displayVersion}`,
      `Build: ${cfg?.build_number || 'unknown'} (${cfg?.build_profile || 'Release'})`,
      `Commit: ${cfg?.git_commit || 'unknown'}${cfg?.build_date ? ' (' + cfg.build_date + ')' : ''}`,
      `Platform: ${this.platformSummary}`,
      `Identifier: ${cfg?.bundle_identifier || 'com.medivh-racoon.dev'}`,
    ];
    void this.copyText(lines.join('\n'), 'diag');
  }

  async copyText(text: string, key: 'ver' | 'diag' | 'dir'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    this.copiedKey = key;
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copiedKey = '';
    }, 1800);
  }
}
