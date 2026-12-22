import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {WhiteboardApi} from '../../whiteboard/whiteboard.api';
import {I18nService} from '../../../share/i18n';

@Component({
  selector: 'app-quick-sticky-setting',
  template: `
    @if (initializing) {
      <racoon-loader mode="page" [label]="'setting.quickSticky.loading' | t" />
    } @else {
    <div class="qs-set-card">
      <div data-setting="setting.quickSticky.title" class="qs-set-head">
        <div>
          <div class="qs-set-title">{{ 'setting.quickSticky.title' | t }}</div>
          <div class="qs-set-sub">
            {{ 'setting.quickSticky.sub' | t }}
          </div>
        </div>
        <label class="qs-switch">
          <input type="checkbox" [checked]="enabled" [disabled]="saving" (change)="onToggleEnabled($event)" />
          <span class="qs-switch-track"></span>
        </label>
      </div>

      <div data-setting="setting.quickSticky.shortcutLabel" class="qs-set-row">
        <div class="qs-set-label">{{ 'setting.quickSticky.shortcutLabel' | t }} @if (saving) { <racoon-loader [label]="'setting.quickSticky.savingShortcut' | t" /> }</div>
        <div class="qs-set-controls" cardSpotlightGroup>
          <button
            type="button"
            class="qs-recorder"
            [class.recording]="recording"
            [disabled]="!enabled || saving"
            (click)="startRecording()"
            (keydown)="onRecordKeyDown($event)"
            (blur)="recording = false"
          >
            @if (recording) {
              <span class="qs-rec-hint">{{ 'setting.quickSticky.recordHint' | t }}</span>
            } @else {
              <span class="qs-rec-val">{{ displayShortcut }}</span>
              <span class="qs-rec-raw">{{ shortcut }}</span>
            }
          </button>

          <button
            type="button"
            racoonGlass
            variant="button"
            tone="subtle"
            [disabled]="saving"
            (click)="resetDefault()"
          >{{ 'setting.quickSticky.resetDefault' | t }}</button>

          <button data-setting="setting.quickSticky.testSpawn"
            type="button"
            racoonGlass
            variant="button"
            tone="primary"
            [busy]="spawning" [disabled]="spawning"
            (click)="testSpawn()"
          >{{ 'setting.quickSticky.testSpawn' | t }}</button>
        </div>
      </div>

      @if (message) {
        <div class="qs-set-msg" [class.error]="isError">{{ message }}</div>
      }
    </div>
    }
  `,
  styles: [`
    .qs-set-card {
      width: 100%;
      box-sizing: border-box;
      padding: 20px 22px;
      border-radius: 14px;
      background: var(--rc-settings-card, rgba(var(--rc-ink-rgb), 0.035));
      box-shadow: var(--rc-settings-shadow, none);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.09);
      display: flex;
      flex-direction: column;
      gap: 18px;
      color: var(--rc-ink, #E2E8F0);
    }

    .qs-set-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .qs-set-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--rc-text-primary);
      margin-bottom: 5px;
    }

    .qs-set-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.68);
    }

    .qs-switch {
      position: relative;
      display: inline-flex;
      flex-shrink: 0;
      cursor: pointer;

      input {
        opacity: 0;
        width: 0;
        height: 0;
      }

      .qs-switch-track {
        width: 40px;
        height: 22px;
        border-radius: 999px;
        background: rgba(var(--rc-ink-rgb), 0.16);
        transition: background 0.18s ease;
        position: relative;

        &::after {
          content: '';
          position: absolute;
          top: 2px;
          left: 2px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #FFFFFF;
          box-shadow: 0 2px 5px rgba(var(--rc-shadow-rgb), calc(0.35 * var(--rc-shadow-strength)));
          transition: transform 0.18s ease;
        }
      }

      input:checked + .qs-switch-track {
        background: #EAB308;

        &::after {
          transform: translateX(18px);
        }
      }
    }

    .qs-set-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      padding-top: 14px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), 0.07);
    }

    .qs-set-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--rc-ink, #D7E0EE);
    }

    .qs-set-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .qs-recorder {
      min-width: 186px;
      height: 34px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-layer-rgb, 13, 15, 20), 0.55);
      color: var(--rc-text-primary);
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;

      &:hover:not(:disabled) {
        border-color: rgba(245, 198, 86, 0.48);
      }

      &.recording {
        border-color: #F5C656;
        box-shadow: 0 0 0 3px rgba(245, 198, 86, 0.18);
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    }

    .qs-rec-hint {
      font-size: 12px;
      color: var(--rc-warning, #F6CF72);
    }

    .qs-rec-val {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--rc-warning, #FCE8B2);
    }

    .qs-rec-raw {
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), 0.55);
    }

    .qs-set-msg {
      font-size: 12px;
      color: var(--rc-positive, #6EE7B7);

      &.error {
        color: var(--rc-negative, #FDA4AF);
      }
    }
  `],
})
export class QuickStickySettingComponent implements OnInit {
  enabled = true;
  shortcut = 'Option+Shift+N';
  recording = false;
  saving = false;
  initializing = true;
  spawning = false;
  message = '';
  isError = false;

  constructor(
    private api: WhiteboardApi,
    private cdr: ChangeDetectorRef,
    private readonly i18n: I18nService,
  ) {}

  get displayShortcut(): string {
    return this.shortcut
      .split('+')
      .map((part) => {
        const up = part.trim().toUpperCase();
        if (up === 'OPTION' || up === 'ALT') return '⌥';
        if (up === 'SHIFT') return '⇧';
        if (up === 'COMMAND' || up === 'CMD' || up === 'SUPER') return '⌘';
        if (up === 'CONTROL' || up === 'CTRL') return '⌃';
        if (up === 'SPACE') return 'Space';
        return part.trim().toUpperCase();
      })
      .join(' ');
  }

  async ngOnInit(): Promise<void> {
    try {
      const cfg = await this.api.getQuickStickyShortcut();
      this.enabled = cfg.enabled;
      this.shortcut = cfg.shortcut || 'Option+Shift+N';
    } catch {
      // keep defaults
    } finally {
      this.initializing = false;
      this.cdr.markForCheck();
    }
  }

  async onToggleEnabled(event: Event): Promise<void> {
    const next = (event.target as HTMLInputElement).checked;
    await this.applyShortcut(next, this.shortcut);
  }

  startRecording(): void {
    if (!this.enabled) return;
    this.recording = true;
    this.message = '';
    this.isError = false;
  }

  onRecordKeyDown(event: KeyboardEvent): void {
    if (!this.recording) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      this.recording = false;
      return;
    }

    // Ignore pure modifier presses
    if (['Meta', 'Alt', 'Control', 'Shift'].includes(event.key)) {
      return;
    }

    const mods: string[] = [];
    if (event.ctrlKey) mods.push('Control');
    if (event.altKey) mods.push('Option');
    if (event.shiftKey) mods.push('Shift');
    if (event.metaKey) mods.push('Command');

    if (!mods.some((m) => m === 'Option' || m === 'Command' || m === 'Control')) {
      this.message = this.i18n.t('setting.quickSticky.needModifier');
      this.isError = true;
      return;
    }

    const mainKey = this.codeToAcceleratorKey(event.code, event.key);
    if (!mainKey) {
      this.message = this.i18n.t('setting.quickSticky.unsupportedKey');
      this.isError = true;
      return;
    }

    this.recording = false;
    const nextAcc = [...mods, mainKey].join('+');
    void this.applyShortcut(this.enabled, nextAcc);
  }

  private codeToAcceleratorKey(code: string, key: string): string | null {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^F([1-9]|1[0-2])$/.test(code)) return code;
    if (code === 'Space') return 'Space';
    if (code === 'Minus') return '-';
    if (code === 'Equal') return '=';
    if (code === 'BracketLeft') return '[';
    if (code === 'BracketRight') return ']';
    if (code === 'Backquote') return '`';
    if (key.length === 1 && /^[a-zA-Z0-9]$/.test(key)) return key.toUpperCase();
    return null;
  }

  async resetDefault(): Promise<void> {
    this.recording = false;
    await this.applyShortcut(true, 'Option+Shift+N');
  }

  async testSpawn(): Promise<void> {
    this.spawning = true;
    try {
      await this.api.spawnQuickSticky();
    } catch (err) {
      this.message = this.i18n.t('setting.quickSticky.spawnFailed', {err: String(err)});
      this.isError = true;
    } finally {
      this.spawning = false;
      this.cdr.markForCheck();
    }
  }

  private async applyShortcut(enabled: boolean, shortcut: string): Promise<void> {
    this.saving = true;
    this.message = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      const saved = await this.api.setQuickStickyShortcut(enabled, shortcut);
      this.enabled = saved.enabled;
      this.shortcut = saved.shortcut;
      this.message = enabled
        ? this.i18n.t('setting.quickSticky.enabledMsg', {shortcut: this.displayShortcut})
        : this.i18n.t('setting.quickSticky.disabledMsg');
      this.isError = false;
    } catch (err) {
      this.message = String(err || this.i18n.t('setting.quickSticky.saveFailed'));
      this.isError = true;
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }
}
