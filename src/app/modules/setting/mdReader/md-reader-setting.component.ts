import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {MdDefaultAppStatus, NoteReaderService} from '../../note/reader/note-reader.service';
import {I18nService} from '../../../share/i18n';

@Component({
  selector: 'app-md-reader-setting',
  template: `
    @if (loading && !status) {
      <racoon-loader mode="page" [label]="'setting.mdReader.loading' | t" />
    } @else {
    <div class="mdr-card">
      <div class="mdr-head">
        <div>
          <div class="mdr-title">{{ 'setting.mdReader.title' | t }}</div>
          <div class="mdr-sub">
            {{ 'setting.mdReader.sub' | t }}
          </div>
        </div>
        <span class="mdr-status-pill" [class.ok]="status?.is_default">
          <i class="dot"></i>
          <span>{{ (status?.is_default ? 'setting.mdReader.isDefault' : 'setting.mdReader.notDefault') | t }}</span>
        </span>
      </div>

      <div class="mdr-meta-box" *ngIf="status">
        <div class="mdr-meta-row">
          <span class="label">{{ 'setting.mdReader.currentHandler' | t }}</span>
          <span class="value mono">{{ status.current_handler || ('setting.mdReader.unspecified' | t) }}</span>
        </div>
        <div class="mdr-meta-row">
          <span class="label">{{ 'setting.mdReader.bundleId' | t }}</span>
          <span class="value mono">{{ status.bundle_id }}</span>
        </div>
        <div class="mdr-meta-row" *ngIf="!status.is_bundled_app">
          <span class="label">{{ 'setting.mdReader.runtimeEnv' | t }}</span>
          <span class="value warn">{{ 'setting.mdReader.devModeWarn' | t }}</span>
        </div>
      </div>

      <div class="mdr-actions" cardSpotlightGroup>
        <button data-setting="setting.mdReader.setDefault"
          type="button"
          racoonGlass
          variant="button"
          tone="primary"
          [disabled]="busy"
          [busy]="busy"
          (click)="setAsDefault()"
        >
          {{ (status?.is_default ? 'setting.mdReader.reapplyDefault' : 'setting.mdReader.setDefault') | t }}
        </button>

        <button data-setting="setting.mdReader.openLocal"
          type="button"
          racoonGlass
          variant="button"
          tone="default"
          (click)="openLocalMarkdown()"
        >
          {{ 'setting.mdReader.openLocal' | t }}
        </button>

        <button data-setting="setting.mdReader.refreshStatus"
          type="button"
          racoonGlass
          variant="button"
          tone="subtle"
          [disabled]="loading"
          [busy]="loading"
          (click)="refreshStatus()"
        >
          {{ 'setting.mdReader.refreshStatus' | t }}
        </button>
      </div>

      @if (feedback) {
        <div class="mdr-msg" [class.error]="isError">{{ feedback }}</div>
      }

      <div class="mdr-tips">
        <div class="tip-title">{{ 'setting.mdReader.tipsTitle' | t }}</div>
        <div>{{ 'setting.mdReader.tipDrag' | t }}</div>
        <div>{{ 'setting.mdReader.tipDoubleClick1' | t }}<code>yarn tauri-build</code>{{ 'setting.mdReader.tipDoubleClick2' | t }}<code>racoon.app</code>{{ 'setting.mdReader.tipDoubleClick3' | t }}</div>
        <div>{{ 'setting.mdReader.tipSave1' | t }}<code>⌘ + S</code>{{ 'setting.mdReader.tipSave2' | t }}</div>
      </div>
    </div>
    }
  `,
  styles: [`
    .mdr-card {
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

    .mdr-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .mdr-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--rc-text-primary);
      margin-bottom: 5px;
    }

    .mdr-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.68);
    }

    .mdr-status-pill {
      flex-shrink: 0;
      height: 26px;
      padding: 0 10px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--rc-ink, #CBD5E1);
      background: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.12);
      border: 1px solid rgba(var(--rc-dim-rgb, 148, 163, 184), 0.24);

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #94A3B8;
      }

      &.ok {
        color: var(--rc-positive, #86EFAC);
        background: rgba(34, 197, 94, 0.14);
        border-color: rgba(74, 222, 128, 0.34);

        .dot {
          background: #4ADE80;
        }
      }
    }

    .mdr-meta-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), 0.48);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.07);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mdr-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 12.5px;

      .label {
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.84);
      }

      .value {
        color: var(--rc-ink, #E2E8F0);

        &.mono {
          font-family: ui-monospace, "SF Mono", Menlo, monospace;
          font-size: 12px;
          color: var(--rc-link, #93C5FD);
        }

        &.warn {
          color: var(--rc-warning, #FCD34D);
        }
      }
    }

    .mdr-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .mdr-msg {
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 12.5px;
      background: rgba(34, 197, 94, 0.12);
      border: 1px solid rgba(74, 222, 128, 0.28);
      color: var(--rc-positive, #BBF7D0);

      &.error {
        background: rgba(239, 68, 68, 0.12);
        border-color: rgba(248, 113, 113, 0.34);
        color: var(--rc-ink, #FECACA);
      }
    }

    .mdr-tips {
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(var(--rc-ink-rgb), 0.025);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.06);
      font-size: 12px;
      line-height: 1.7;
      color: rgba(var(--rc-dim-rgb, 186, 198, 216), 0.78);
      display: flex;
      flex-direction: column;
      gap: 4px;

      .tip-title {
        font-weight: 600;
        color: var(--rc-ink, #CBD5E1);
        margin-bottom: 2px;
      }

      code {
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(var(--rc-ink-rgb), 0.08);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11.5px;
        color: var(--rc-link, #93C5FD);
      }
    }
  `],
})
export class MdReaderSettingComponent implements OnInit {
  public status: MdDefaultAppStatus | null = null;
  public loading = false;
  public busy = false;
  public feedback = '';
  public isError = false;

  constructor(
    private readerService: NoteReaderService,
    private cdr: ChangeDetectorRef,
    private readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    void this.refreshStatus();
  }

  async refreshStatus(): Promise<void> {
    this.loading = true;
    this.cdr.markForCheck();
    try {
      this.status = await this.readerService.getDefaultAppStatus();
    } catch {
      this.status = null;
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async setAsDefault(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.feedback = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      const next = await this.readerService.setAsDefaultApp();
      this.status = next;
      this.feedback =
        next.message ||
        this.i18n.t(
          next.is_default ? 'setting.mdReader.setSuccess' : 'setting.mdReader.setSubmitted',
        );
      this.isError = false;
    } catch (err: any) {
      this.feedback = typeof err === 'string' ? err : this.i18n.t('setting.mdReader.setFailed');
      this.isError = true;
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  openLocalMarkdown(): void {
    void this.readerService.openLocalFilePicker();
  }
}
