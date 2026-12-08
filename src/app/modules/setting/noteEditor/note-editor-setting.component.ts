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
          <div class="nes-title">笔记编辑器模式</div>
          <div class="nes-sub">
            切换所有笔记默认使用的编辑范式：选择「Block 所见即所得」让写作与阅读合二为一，或切回「传统 Monaco 编辑器」沿用经典双态。
          </div>
        </div>
        <span class="nes-status-pill" [class.is-block]="mode === 'block'">
          <i class="dot"></i>
          <span>{{ mode === 'block' ? '当前：Block 所见即所得' : '当前：传统 Monaco 编辑器' }}</span>
        </span>
      </div>

      <!-- 快捷切换开关栏 -->
      <div class="nes-switch-row" (click)="toggleMode()">
        <div class="nes-switch-meta">
          <div class="nes-switch-title">启用 Block 所见即所得模式</div>
          <div class="nes-switch-desc">
            {{ mode === 'block'
              ? '已开启：打开笔记直接进入阅读写作一体的块级编辑态，顶栏隐藏多余模式切换按钮'
              : '已关闭：使用传统 Monaco 源码编辑 + 阅读预览双态分离模式（按 ⌘E 切换编辑与阅读）' }}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          class="nes-toggle"
          [class.checked]="mode === 'block'"
          [attr.aria-checked]="mode === 'block'"
          (click)="$event.stopPropagation(); toggleMode()"
          aria-label="切换 Block 所见即所得模式"
        >
          <span class="nes-toggle-thumb"></span>
        </button>
      </div>

      <!-- 双模式可视化选择卡 -->
      <div class="nes-grid">
        <button
          type="button"
          class="nes-mode-card"
          [class.active]="mode === 'block'"
          (click)="selectMode('block')"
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
                  Block 所见即所得
                  <span class="nes-rec-tag">推荐</span>
                </div>
                <div class="nes-card-tagline">写作与阅读一体 · Notion 级块编辑</div>
              </div>
            </div>
            <span class="nes-radio" [class.checked]="mode === 'block'"></span>
          </div>

          <div class="nes-preview is-block-preview" aria-hidden="true">
            <div class="pv-block-row">
              <span class="pv-grip">⋮⋮</span>
              <div class="pv-block-box">
                <span class="pv-badge">H2</span>
                <span class="pv-line w-lg"></span>
              </div>
            </div>
            <div class="pv-line w-md dim"></div>
            <div class="pv-line w-sm dim"></div>
          </div>

          <ul class="nes-points">
            <li>点开笔记即刻阅读与写作一体，告别反复切换预览</li>
            <li>彩色 2px 直角块检视框、极简角标与左侧拖拽重排</li>
            <li>顶栏隐藏模式切换滑块，回归极简纯净悬浮胶囊（超长文档自动按需分块 AST）</li>
          </ul>
        </button>

        <button
          type="button"
          class="nes-mode-card"
          [class.active]="mode === 'monaco'"
          (click)="selectMode('monaco')"
        >
          <div class="nes-card-top">
            <div class="nes-card-heading">
              <span class="nes-card-ico is-monaco">
                <svg viewBox="0 0 16 16" fill="none">
                  <path d="M5.5 4.2 2.2 8l3.3 3.8M10.5 4.2 13.8 8l-3.3 3.8M9 3.2 7 12.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </span>
              <div>
                <div class="nes-card-name">传统 Monaco 编辑器</div>
                <div class="nes-card-tagline">经典双态分离 · 代码级 Markdown 源码</div>
              </div>
            </div>
            <span class="nes-radio" [class.checked]="mode === 'monaco'"></span>
          </div>

          <div class="nes-preview is-monaco-preview" aria-hidden="true">
            <div class="pv-code-line"><span class="ln">1</span><span class="tk-h">## 架构设计</span></div>
            <div class="pv-code-line"><span class="ln">2</span><span class="tk-txt">- 保持纯净源码与多光标编辑</span></div>
            <div class="pv-code-line"><span class="ln">3</span><span class="tk-code">\`⌘E\` 随时切换阅读预览</span></div>
          </div>

          <ul class="nes-points">
            <li>沿用经典「阅读预览 + Monaco 源码」双态工作流</li>
            <li>支持多光标、正则替换、行号定位与原始语法编写</li>
            <li>顶栏回归 <code>编辑 / 阅读</code> 滑块，零 AST 解析开销</li>
          </ul>
        </button>
      </div>

      <div class="nes-footnote">
        <span>说明：两种模式底层共享完全相同的纯 Markdown 存储，切换即时生效且无需重启，不产生任何格式改写或存储膨胀。</span>
      </div>
    </div>
  `,
  styles: [`
    .nes-card {
      width: 100%;
      box-sizing: border-box;
      padding: 20px 22px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid rgba(255, 255, 255, 0.09);
      display: flex;
      flex-direction: column;
      gap: 16px;
      color: #E2E8F0;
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
      color: #F4F7FC;
      margin-bottom: 5px;
    }

    .nes-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(203, 213, 225, 0.68);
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
      color: #CBD5E1;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid rgba(148, 163, 184, 0.24);
      white-space: nowrap;

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #94A3B8;
      }

      &.is-block {
        color: #93C5FD;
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
      background: rgba(15, 19, 27, 0.52);
      border: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      cursor: pointer;
      transition: border-color .15s ease, background-color .15s ease;

      &:hover {
        border-color: rgba(96, 165, 250, 0.3);
        background: rgba(15, 19, 27, 0.68);
      }
    }

    .nes-switch-title {
      font-size: 13.5px;
      font-weight: 600;
      color: #F1F5F9;
      margin-bottom: 3px;
    }

    .nes-switch-desc {
      font-size: 12px;
      color: rgba(148, 163, 184, 0.85);
      line-height: 1.45;
    }

    .nes-toggle {
      position: relative;
      flex-shrink: 0;
      width: 44px;
      height: 24px;
      padding: 0;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.14);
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
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.38);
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
      border: 1.5px solid rgba(255, 255, 255, 0.08);
      background: rgba(16, 20, 28, 0.52);
      color: #E2E8F0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      cursor: pointer;
      outline: none;
      transition: border-color .16s ease, background-color .16s ease, box-shadow .16s ease;

      &:hover {
        border-color: rgba(148, 163, 184, 0.28);
        background: rgba(20, 25, 36, 0.68);
      }

      &.active {
        border-color: rgba(96, 165, 250, 0.72);
        background: rgba(30, 44, 68, 0.32);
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
        color: #93C5FD;
      }

      &.is-monaco {
        background: rgba(148, 163, 184, 0.14);
        border: 1px solid rgba(148, 163, 184, 0.28);
        color: #CBD5E1;
      }
    }

    .nes-card-name {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 600;
      color: #F4F7FC;
    }

    .nes-rec-tag {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      color: #93C5FD;
      background: rgba(59, 130, 246, 0.2);
      border: 1px solid rgba(96, 165, 250, 0.35);
    }

    .nes-card-tagline {
      margin-top: 2px;
      font-size: 11.5px;
      color: rgba(148, 163, 184, 0.78);
    }

    .nes-radio {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      flex-shrink: 0;
      margin-top: 2px;
      border: 1.5px solid rgba(148, 163, 184, 0.42);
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
      background: #1B1E26;
      border: 1px solid rgba(255, 255, 255, 0.06);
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
      color: #64748B;
      letter-spacing: -1px;
    }

    .pv-block-box {
      position: relative;
      flex: 1;
      height: 22px;
      padding: 0 8px;
      border: 2px solid #60A5FA;
      background: #252B38;
      display: flex;
      align-items: center;
      box-shadow: 0 6px 14px rgba(0, 0, 0, 0.45);
    }

    .pv-badge {
      position: absolute;
      top: -12px;
      left: -2px;
      height: 11px;
      padding: 0 4px;
      background: #60A5FA;
      color: #08111F;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-size: 8px;
      font-weight: 700;
      line-height: 11px;
    }

    .pv-line {
      height: 5px;
      border-radius: 2px;
      background: #CBD5E1;

      &.w-lg { width: 68%; }
      &.w-md { width: 82%; margin-left: 16px; }
      &.w-sm { width: 54%; margin-left: 16px; }
      &.dim { background: rgba(148, 163, 184, 0.3); }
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
        color: #4B5568;
      }

      .tk-h { color: #79C0FF; font-weight: 600; }
      .tk-txt { color: #94A3B8; }
      .tk-code { color: #A5D6FF; }
    }

    .nes-points {
      margin: 0;
      padding-left: 15px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12px;
      line-height: 1.5;
      color: rgba(203, 213, 225, 0.78);

      code {
        padding: 1px 5px;
        border-radius: 4px;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        color: #93C5FD;
        background: rgba(96, 165, 250, 0.12);
      }
    }

    .nes-footnote {
      padding: 10px 13px;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.025);
      border: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 12px;
      line-height: 1.55;
      color: rgba(148, 163, 184, 0.84);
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
  private sub?: Subscription;

  constructor(
    private editorModeService: NoteEditorModeService,
    private cdr: ChangeDetectorRef,
  ) {
    this.mode = this.editorModeService.mode;
  }

  ngOnInit(): void {
    this.sub = this.editorModeService.mode$.subscribe((m) => {
      this.mode = m;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  public selectMode(next: NoteEditorEngineMode): void {
    this.editorModeService.setMode(next);
  }

  public toggleMode(): void {
    this.editorModeService.setMode(this.mode === 'block' ? 'monaco' : 'block');
  }
}
