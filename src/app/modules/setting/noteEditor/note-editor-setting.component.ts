import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  NoteEditorEngineMode,
  NoteEditorModeService,
} from '../../../share/services/note-editor-mode.service';

@Component({
  selector: 'app-note-editor-setting',
  template: `
    <div class="nes-card">
      <div class="nes-head">
        <div>
          <div class="nes-title">{{ 'setting.noteEditor.title' | t }}</div>
          <div class="nes-sub">
            {{ 'setting.noteEditor.sub' | t }}
          </div>
        </div>
        <span class="nes-status-pill" [class.is-block]="mode === 'block'">
          <i class="dot"></i>
          <span>{{ (mode === 'block' ? 'setting.noteEditor.currentBlock' : 'setting.noteEditor.currentMonaco') | t }}</span>
        </span>
      </div>

      <!-- 快捷切换开关栏 -->
      <div data-setting="setting.noteEditor.enableBlockTitle" class="nes-switch-row" (click)="toggleMode()">
        <div class="nes-switch-meta">
          <div class="nes-switch-title">{{ 'setting.noteEditor.enableBlockTitle' | t }}</div>
          <div class="nes-switch-desc">
            {{ (mode === 'block' ? 'setting.noteEditor.enableBlockOnDesc' : 'setting.noteEditor.enableBlockOffDesc') | t }}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          class="nes-toggle"
          [class.checked]="mode === 'block'"
          [attr.aria-checked]="mode === 'block'"
          (click)="$event.stopPropagation(); toggleMode()"
          [attr.aria-label]="'setting.noteEditor.toggleAria' | t"
        >
          <span class="nes-toggle-thumb"></span>
        </button>
      </div>

      <!-- 双模式可视化选择卡 -->
      <div class="nes-grid" role="radiogroup" [attr.aria-label]="'setting.noteEditor.radioGroupAria' | t">
        <div
          role="radio"
          tabindex="0"
          class="nes-mode-card"
          [class.active]="mode === 'block'"
          [attr.aria-checked]="mode === 'block'"
          (click)="selectMode('block')"
          (keydown.enter)="selectMode('block')"
          (keydown.space)="$event.preventDefault(); selectMode('block')"
        >
          <div class="nes-card-top">
            <div class="nes-card-heading">
              <span class="nes-card-ico is-block">
                <svg viewBox="0 0 16 16" fill="none">
                  <path d="M8 2.2 9.4 6l3.8 1.4-3.8 1.4L8 12.6 6.6 8.8 2.8 7.4 6.6 6 8 2.2Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
                </svg>
              </span>
              <div>
                <div class="nes-card-name">
                  {{ 'setting.noteEditor.blockName' | t }}
                  <span class="nes-rec-tag">{{ 'setting.noteEditor.recommended' | t }}</span>
                </div>
                <div class="nes-card-tagline">{{ 'setting.noteEditor.blockTagline' | t }}</div>
              </div>
            </div>
            <span class="nes-radio" [class.checked]="mode === 'block'"></span>
          </div>

          <div class="nes-preview is-block-preview" aria-hidden="true">
            <div class="pv-block-row">
              <span class="pv-grip">⋮⋮</span>
              <div class="pv-block-box">
                <span
                  class="pv-block-frame"
                  [class.is-light-ink]="outlineOpacity <= 52"
                  [style.--pv-tone-pct.%]="outlineOpacity"
                >
                  <span class="pv-badge">H2</span>
                </span>
                <span class="pv-line w-lg"></span>
              </div>
            </div>
            <div class="pv-line w-md dim"></div>
            <div class="pv-line w-sm dim"></div>
          </div>

          <ul class="nes-points">
            <li>{{ 'setting.noteEditor.blockPoint1' | t }}</li>
            <li>{{ 'setting.noteEditor.blockPoint2' | t }}</li>
          </ul>

          <!-- 极简单行显色强度滑动杆（位于所见即所得卡片内部底部） -->
          <div data-setting="setting.noteEditor.outlineOpacity"
            class="nes-inline-tone"
            (click)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (keydown)="$event.stopPropagation()"
          >
            <span class="nes-inline-tone-label">{{ 'setting.noteEditor.outlineOpacity' | t }}</span>
            <input
              type="range"
              class="nes-slider"
              min="0"
              max="100"
              step="1"
              [value]="outlineOpacity"
              [style.--slider-pct.%]="outlineOpacity"
              (input)="onOpacitySliderInput($event)"
              [attr.aria-label]="'setting.noteEditor.outlineOpacityAria' | t"
            />
            <span class="nes-inline-tone-val">{{ outlineOpacity }}%</span>
          </div>
        </div>

        <div data-setting="setting.noteEditor.monacoName"
          role="radio"
          tabindex="0"
          class="nes-mode-card"
          [class.active]="mode === 'monaco'"
          [attr.aria-checked]="mode === 'monaco'"
          (click)="selectMode('monaco')"
          (keydown.enter)="selectMode('monaco')"
          (keydown.space)="$event.preventDefault(); selectMode('monaco')"
        >
          <div class="nes-card-top">
            <div class="nes-card-heading">
              <span class="nes-card-ico is-monaco">
                <svg viewBox="0 0 16 16" fill="none">
                  <path d="M5.5 4.2 2.2 8l3.3 3.8M10.5 4.2 13.8 8l-3.3 3.8M9 3.2 7 12.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </span>
              <div>
                <div class="nes-card-name">{{ 'setting.noteEditor.monacoName' | t }}</div>
                <div class="nes-card-tagline">{{ 'setting.noteEditor.monacoTagline' | t }}</div>
              </div>
            </div>
            <span class="nes-radio" [class.checked]="mode === 'monaco'"></span>
          </div>

          <div class="nes-preview is-monaco-preview" aria-hidden="true">
            <div class="pv-code-line"><span class="ln">1</span><span class="tk-h">{{ 'setting.noteEditor.previewHeading' | t }}</span></div>
            <div class="pv-code-line"><span class="ln">2</span><span class="tk-txt">{{ 'setting.noteEditor.previewLine2' | t }}</span></div>
            <div class="pv-code-line"><span class="ln">3</span><span class="tk-code">{{ 'setting.noteEditor.previewLine3' | t }}</span></div>
          </div>

          <ul class="nes-points">
            <li>{{ 'setting.noteEditor.monacoPoint1' | t }}</li>
            <li>{{ 'setting.noteEditor.monacoPoint2' | t }}</li>
          </ul>
        </div>
      </div>

      <div class="nes-footnote">
        <span>{{ 'setting.noteEditor.footnote' | t }}</span>
      </div>
    </div>
  `,
  styles: [`
    .nes-card {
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

    .nes-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .nes-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--rc-text-primary);
      margin-bottom: 5px;
    }

    .nes-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.68);
    }

    .nes-status-pill {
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
      white-space: nowrap;

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #94A3B8;
      }

      &.is-block {
        color: var(--rc-link, #93C5FD);
        background: rgba(59, 130, 246, 0.14);
        border-color: rgba(96, 165, 250, 0.36);

        .dot {
          background: #60A5FA;
          box-shadow: 0 0 8px rgba(96, 165, 250, 0.7);
        }
      }
    }

    .nes-switch-row {
      padding: 13px 16px;
      border-radius: 11px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), 0.52);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      cursor: pointer;
      transition: border-color .15s ease, background-color .15s ease;

      &:hover {
        border-color: rgba(96, 165, 250, 0.3);
        background: rgba(var(--rc-layer-rgb, 15, 19, 27), 0.68);
      }
    }

    .nes-switch-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-ink, #F1F5F9);
      margin-bottom: 3px;
    }

    .nes-switch-desc {
      font-size: 12px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.85);
      line-height: 1.45;
    }

    .nes-toggle {
      position: relative;
      flex-shrink: 0;
      width: 44px;
      height: 24px;
      padding: 0;
      border-radius: 999px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(100, 116, 139, 0.32);
      cursor: pointer;
      outline: none;
      transition: background-color .18s ease, border-color .18s ease;

      .nes-toggle-thumb {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: #E2E8F0;
        box-shadow: 0 2px 6px rgba(var(--rc-shadow-rgb), calc(0.38 * var(--rc-shadow-strength)));
        transition: transform .2s cubic-bezier(.22, 1, .36, 1), background-color .18s ease;
      }

      &.checked {
        background: #3B82F6;
        border-color: rgba(147, 197, 253, 0.55);

        .nes-toggle-thumb {
          transform: translateX(20px);
          background: #FFFFFF;
        }
      }
    }

    .nes-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .nes-mode-card {
      text-align: left;
      padding: 15px 16px;
      border-radius: 12px;
      border: 1.5px solid rgba(var(--rc-ink-rgb), 0.08);
      background: rgba(var(--rc-layer-rgb, 16, 20, 28), 0.52);
      color: var(--rc-ink, #E2E8F0);
      display: flex;
      flex-direction: column;
      gap: 12px;
      cursor: pointer;
      outline: none;
      transition: border-color .16s ease, background-color .16s ease, box-shadow .16s ease;

      &:hover {
        border-color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.28);
        background: rgba(var(--rc-layer-rgb, 20, 25, 36), 0.68);
      }

      &.active {
        border-color: rgba(96, 165, 250, 0.72);
        background: rgba(var(--rc-layer-rgb, 30, 44, 68), 0.32);
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.14);
      }
    }

    .nes-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }

    .nes-card-heading {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .nes-card-ico {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;

      svg {
        width: 16px;
        height: 16px;
      }

      &.is-block {
        background: rgba(96, 165, 250, 0.16);
        border: 1px solid rgba(96, 165, 250, 0.34);
        color: var(--rc-link, #93C5FD);
      }

      &.is-monaco {
        background: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.14);
        border: 1px solid rgba(var(--rc-dim-rgb, 148, 163, 184), 0.28);
        color: var(--rc-ink, #CBD5E1);
      }
    }

    .nes-card-name {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-text-primary);
    }

    .nes-rec-tag {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      color: var(--rc-link, #93C5FD);
      background: rgba(59, 130, 246, 0.2);
      border: 1px solid rgba(96, 165, 250, 0.35);
    }

    .nes-card-tagline {
      margin-top: 2px;
      font-size: 11.5px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.78);
    }

    .nes-radio {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      flex-shrink: 0;
      margin-top: 2px;
      border: 1.5px solid rgba(var(--rc-dim-rgb, 148, 163, 184), 0.42);
      box-sizing: border-box;
      position: relative;

      &.checked {
        border-color: #60A5FA;
        background: #3B82F6;

        &::after {
          content: "";
          position: absolute;
          inset: 3.5px;
          border-radius: 50%;
          background: #FFFFFF;
        }
      }
    }

    .nes-preview {
      height: 76px;
      padding: 11px 12px;
      box-sizing: border-box;
      border-radius: 8px;
      background: var(--rc-pane, #1B1E26);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.06);
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 7px;
    }

    .pv-block-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .pv-grip {
      font-size: 10px;
      color: var(--rc-subtle, #64748B);
      letter-spacing: -1px;
    }

    .pv-block-box {
      position: relative;
      flex: 1;
      height: 22px;
      padding: 0 8px;
      display: flex;
      align-items: center;
    }

    .pv-block-frame {
      position: absolute;
      inset: 0;
      border: 2px solid color-mix(in srgb, #60A5FA var(--pv-tone-pct, 100%), var(--rc-line, #353C4C));
      background: color-mix(in srgb, var(--rc-raised, #252B38) var(--pv-tone-pct, 100%), var(--rc-pane, #232732));
      box-shadow: 0 6px 14px rgba(var(--rc-shadow-rgb), calc(0.45 * var(--rc-shadow-strength)));
      pointer-events: none;
      transition: border-color .1s ease, background-color .1s ease;

      &.is-light-ink .pv-badge {
        color: color-mix(in srgb, var(--rc-link, #60A5FA) 24%, var(--rc-ink, #E2E8F0));
      }
    }

    .pv-badge {
      position: absolute;
      top: -12px;
      left: -2px;
      height: 11px;
      padding: 0 4px;
      background: color-mix(in srgb, #60A5FA var(--pv-tone-pct, 100%), var(--rc-raised, #353C4C));
      color: #08111F;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-size: 8px;
      font-weight: 700;
      line-height: 11px;
      transition: background-color .1s ease, color .1s ease;
    }

    // 线性图标的浅色主题使用深色强调色。滑块只淡化选框，保留小号 H2 的反差。
    :host-context([data-scheme="light"][data-icon-pack="line"]) .pv-block-frame .pv-badge {
      --frame: var(--rc-accent);
      color: var(--rc-raised);
    }

    .pv-line {
      position: relative;
      z-index: 1;
      height: 5px;
      border-radius: 2px;
      background: #CBD5E1;

      &.w-lg { width: 68%; }
      &.w-md { width: 82%; margin-left: 16px; }
      &.w-sm { width: 54%; margin-left: 16px; }
      &.dim { background: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.3); }
    }

    .pv-code-line {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-size: 10.5px;
      line-height: 1.25;

      .ln {
        width: 10px;
        text-align: right;
        color: var(--rc-subtle, #4B5568);
      }

      .tk-h { color: var(--rc-link, #79C0FF); font-weight: 600; }
      .tk-txt { color: var(--rc-muted, #94A3B8); }
      .tk-code { color: var(--rc-link, #A5D6FF); }
    }

    .nes-points {
      margin: 0;
      padding-left: 15px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12px;
      line-height: 1.5;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.78);

      code {
        padding: 1px 5px;
        border-radius: 4px;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        color: var(--rc-link, #93C5FD);
        background: rgba(96, 165, 250, 0.12);
      }
    }

    .nes-inline-tone {
      margin-top: auto;
      padding-top: 11px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), 0.07);
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: default;
    }

    .nes-inline-tone-label {
      flex-shrink: 0;
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.78);
      user-select: none;
      -webkit-user-select: none;
    }

    .nes-inline-tone-val {
      flex-shrink: 0;
      min-width: 32px;
      text-align: right;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.88);
      user-select: none;
      -webkit-user-select: none;
    }

    .nes-slider {
      -webkit-appearance: none;
      appearance: none;
      flex: 1;
      min-width: 0;
      height: 4px;
      border-radius: 999px;
      outline: none;
      cursor: pointer;
      background: linear-gradient(
        90deg,
        #3B82F6 0%,
        #60A5FA var(--slider-pct, 100%),
        rgba(var(--rc-dim-rgb, 148, 163, 184), 0.22) var(--slider-pct, 100%),
        rgba(var(--rc-dim-rgb, 148, 163, 184), 0.22) 100%
      );

      &::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #F8FAFC;
        border: 2px solid #60A5FA;
        box-shadow: 0 1px 6px rgba(var(--rc-shadow-rgb), calc(0.45 * var(--rc-shadow-strength)));
        cursor: grab;
        transition: transform .12s ease, box-shadow .12s ease;
      }

      &::-webkit-slider-thumb:hover {
        transform: scale(1.1);
        box-shadow: 0 2px 8px rgba(var(--rc-shadow-rgb), calc(0.5 * var(--rc-shadow-strength))), 0 0 0 3px rgba(96, 165, 250, 0.24);
      }

      &::-webkit-slider-thumb:active {
        cursor: grabbing;
        transform: scale(1.04);
      }
    }

    .nes-footnote {
      padding: 10px 13px;
      border-radius: 9px;
      background: rgba(var(--rc-ink-rgb), 0.025);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.06);
      font-size: 12px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.84);
    }

    @media (max-width: 720px) {
      .nes-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class NoteEditorSettingComponent implements OnInit, OnDestroy {
  public mode: NoteEditorEngineMode = 'block';
  public outlineOpacity = 100;
  private subs = new Subscription();

  constructor(
    private editorModeService: NoteEditorModeService,
    private cdr: ChangeDetectorRef,
  ) {
    this.mode = this.editorModeService.mode;
    this.outlineOpacity = this.editorModeService.blockOutlineOpacity;
  }

  ngOnInit(): void {
    this.subs.add(
      this.editorModeService.mode$.subscribe((m) => {
        this.mode = m;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.editorModeService.blockOutlineOpacity$.subscribe((val) => {
        this.outlineOpacity = val;
        this.cdr.markForCheck();
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  public selectMode(next: NoteEditorEngineMode): void {
    this.editorModeService.setMode(next);
  }

  public toggleMode(): void {
    this.editorModeService.setMode(this.mode === 'block' ? 'monaco' : 'block');
  }

  public onOpacitySliderInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (!input) return;
    this.setOutlineOpacity(Number(input.value));
  }

  public setOutlineOpacity(percent: number): void {
    this.editorModeService.setBlockOutlineOpacity(percent);
  }
}
