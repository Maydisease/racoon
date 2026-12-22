import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {shell} from '@tauri-apps/api';
import {AmapService} from '../../whiteboard/amap.service';
import {I18nService} from '../../../share/i18n';

@Component({
  selector: 'app-amap-setting',
  template: `
    @if (initializing) {
      <racoon-loader mode="page" [label]="'setting.amap.loading' | t" />
    } @else {
    <div class="amap-set-card">
      <div class="amap-set-head">
        <div>
          <div class="amap-set-title">{{ 'setting.amap.title' | t }}</div>
          <div class="amap-set-sub">
            {{ 'setting.amap.sub' | t }}
          </div>
        </div>
        <button data-setting="setting.amap.openConsole" type="button" racoonGlass variant="button" tone="subtle" size="sm" (click)="openConsole()">
          {{ 'setting.amap.openConsole' | t }}
        </button>
      </div>

      <div class="amap-guide">
        <div>{{ 'setting.amap.guide1' | t }}</div>
        <div>{{ 'setting.amap.guide2Prefix' | t }}<strong>{{ 'setting.amap.guide2Strong' | t }}</strong>{{ 'setting.amap.guide2Suffix' | t }}</div>
        <div>{{ 'setting.amap.guide3Prefix' | t }}<strong>Key</strong>{{ 'setting.amap.guide3And' | t }}<strong>{{ 'setting.amap.guide3Secret' | t }}</strong>{{ 'setting.amap.guide3Suffix' | t }}</div>
      </div>

      <div data-setting="setting.amap.keyLabel" class="amap-field">
        <label class="amap-label">{{ 'setting.amap.keyLabel' | t }}</label>
        <input
          type="text"
          class="amap-input"
          [placeholder]="'setting.amap.keyPlaceholder' | t"
          [(ngModel)]="key"
        />
      </div>

      <div data-setting="setting.amap.secretLabel" class="amap-field">
        <label class="amap-label">{{ 'setting.amap.secretLabel' | t }}</label>
        <input
          type="text"
          class="amap-input"
          [placeholder]="'setting.amap.secretPlaceholder' | t"
          [(ngModel)]="securityJsCode"
        />
      </div>

      <div class="amap-actions" cardSpotlightGroup>
        <button
          type="button"
          racoonGlass
          variant="button"
          tone="primary"
          [disabled]="saving"
          [busy]="saving"
          (click)="save()"
        >
          {{ 'setting.amap.save' | t }}
        </button>
        <button data-setting="setting.amap.testSdk"
          type="button"
          racoonGlass
          variant="button"
          tone="default"
          [disabled]="testing || !key.trim()"
          [busy]="testing"
          (click)="testConnection()"
        >
          {{ 'setting.amap.testSdk' | t }}
        </button>
      </div>

      @if (message) {
        <div class="amap-msg" [class.error]="isError">{{ message }}</div>
      }
    </div>
    }
  `,
  styles: [`
    .amap-set-card {
      width: 100%;
      box-sizing: border-box;
      padding: 20px 22px;
      border-radius: 14px;
      background: var(--rc-settings-card, rgba(var(--rc-ink-rgb), 0.035));
      box-shadow: var(--rc-settings-shadow, none);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.09);
      display: flex;
      flex-direction: column;
      gap: 16px;
      color: var(--rc-ink, #E2E8F0);
    }
    .amap-set-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    .amap-set-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--rc-text-primary);
      margin-bottom: 5px;
    }
    .amap-set-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.68);
    }
    .amap-guide {
      padding: 11px 14px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), 0.48);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.07);
      font-size: 12px;
      line-height: 1.7;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.78);

      strong {
        color: var(--rc-link, #93C5FD);
        font-weight: 600;
      }
    }
    .amap-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .amap-label {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--rc-ink, #D7E0EE);
    }
    .amap-input {
      height: 36px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.13);
      background: rgba(var(--rc-layer-rgb, 13, 15, 20), 0.58);
      color: var(--rc-text-primary);
      font-size: 13px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      outline: none;
      box-sizing: border-box;

      &:focus {
        border-color: #60A5FA;
      }
    }
    .amap-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-top: 2px;
    }
    .amap-msg {
      font-size: 12px;
      color: var(--rc-positive, #6EE7B7);

      &.error {
        color: var(--rc-negative, #FDA4AF);
      }
    }
  `],
})
export class AmapSettingComponent implements OnInit {
  key = '';
  securityJsCode = '';
  initializing = true;
  saving = false;
  testing = false;
  message = '';
  isError = false;

  constructor(
    private amapService: AmapService,
    private cdr: ChangeDetectorRef,
    private readonly i18n: I18nService,
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      const cfg = await this.amapService.ensureConfig();
      this.key = cfg.key;
      this.securityJsCode = cfg.securityJsCode;
    } catch (err) {
      this.message = String(err || this.i18n.t('setting.amap.loadFailed'));
      this.isError = true;
    } finally {
      this.initializing = false;
      this.cdr.markForCheck();
    }
  }

  openConsole(): void {
    void shell.open('https://console.amap.com/dev/key/app').catch(() => {
      window.open('https://console.amap.com/dev/key/app', '_blank', 'noopener,noreferrer');
    });
  }

  async save(): Promise<void> {
    this.saving = true;
    this.message = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      await this.amapService.saveConfig(this.key, this.securityJsCode);
      this.message = this.i18n.t(this.key.trim() ? 'setting.amap.saved' : 'setting.amap.cleared');
      this.isError = false;
    } catch (err: any) {
      this.message = String(err?.message || err || this.i18n.t('setting.amap.saveFailed'));
      this.isError = true;
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  async testConnection(): Promise<void> {
    this.testing = true;
    this.message = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      await this.amapService.saveConfig(this.key, this.securityJsCode);
      await this.amapService.probeSdk();
      this.message = this.i18n.t('setting.amap.sdkOk');
      this.isError = false;
    } catch (err: any) {
      this.message = String(err?.message || err || this.i18n.t('setting.amap.sdkFailed'));
      this.isError = true;
    } finally {
      this.testing = false;
      this.cdr.markForCheck();
    }
  }
}
