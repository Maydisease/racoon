import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {clipboard} from '@tauri-apps/api';
import {db, NoteItem} from '../../../share/services/db.service';
import {WhiteboardNotePreviewRequest} from '../whiteboard.types';

const STORAGE_DRAWER_WIDTH_KEY = 'racoon.wb.noteDrawerWidth';
const DEFAULT_DRAWER_WIDTH = 580;
const MIN_DRAWER_WIDTH = 380;

@Component({
  selector: 'wb-note-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      class="wb-note-drawer"
      [class.is-open]="!!request"
      [class.is-resizing]="isResizing"
      [style.width.px]="drawerWidth"
      (pointerdown)="$event.stopPropagation()"
      (mousedown)="$event.stopPropagation()"
      (wheel)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
      (contextmenu)="$event.stopPropagation()"
      aria-label="笔记预览抽屉"
    >
      <!-- 左侧拖拽调宽手柄 -->
      <div
        class="note-resize-handle"
        title="拖动调节预览抽屉宽度"
        (pointerdown)="onResizePointerDown($event)"
      ></div>

      @if (request) {
        <!-- 顶部紧凑毛玻璃工具栏 -->
        <header class="note-drawer-head">
          <div class="note-head-left">
            <span class="note-pill-tag">NOTE</span>
            <span class="note-doc-title" [title]="displayTitle">{{ displayTitle }}</span>
          </div>

          <div class="note-head-controls">
            @if (note) {
              <button
                type="button"
                class="note-act-pill"
                [class.is-copied]="copied"
                title="复制整篇 Markdown 原文"
                (click)="copyMarkdown()"
              >
                @if (copied) {
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3.2 8.4 6.5 11.7l6.3-6.5"/>
                  </svg>
                  <span>已复制</span>
                } @else {
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.6"/>
                    <path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke-linecap="round"/>
                  </svg>
                  <span>复制</span>
                }
              </button>
            }

            <button
              type="button"
              class="note-icon-btn"
              title="刷新笔记最新内容"
              (click)="reloadCurrent()"
              aria-label="刷新"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M13 8a5 5 0 1 1-1.35-3.42M13 3.2v2.7h-2.7"/>
              </svg>
            </button>

            <button
              type="button"
              class="note-act-pill primary"
              title="前往笔记模块打开并编辑"
              (click)="openInNoteModule()"
            >
              <span>原笔记</span>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.5 3h3.5v3.5M12.8 3.2 7.2 8.8"/>
                <path d="M11.8 9.2v2.6a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.4a1.2 1.2 0 0 1 1.2-1.2h2.6"/>
              </svg>
            </button>

            <button
              type="button"
              class="note-icon-btn close"
              title="关闭预览 (Esc)"
              (click)="close.emit()"
              aria-label="关闭预览"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M4 4l8 8M12 4l-8 8"/>
              </svg>
            </button>
          </div>
        </header>

        <!-- 复用 Note 模块官方 MarkdownComponent，保持 100% 一致的渲染、代码高亮、图片与灯箱体验 -->
        <div #viewportRef class="note-drawer-viewport">
          @if (loading) {
            <div class="note-state">
              <div class="note-spinner"></div>
              <span>正在加载笔记…</span>
            </div>
          } @else if (errorMsg) {
            <div class="note-state is-error">
              <span>{{ errorMsg }}</span>
              <button type="button" class="note-retry-btn" (click)="reloadCurrent()">重试</button>
            </div>
          } @else if (note) {
            <article class="note-drawer-article">
              <div class="note-article-head">
                <h1 class="note-article-title">{{ note.title || '未命名笔记' }}</h1>
                <div class="note-article-meta">
                  @if (note.id) {
                    <span class="meta-chip">ID #{{ note.id }}</span>
                  }
                  @if (note.updateDate) {
                    <span class="meta-dot"></span>
                    <span>更新于 {{ formatDateTime(note.updateDate) }}</span>
                  }
                  @if (charCountLabel) {
                    <span class="meta-dot"></span>
                    <span>{{ charCountLabel }}</span>
                  }
                </div>
              </div>

              <markdown-component
                class="note-drawer-md"
                [markdown]="note.content || ''"
                [title]="note.title || '未命名笔记'"
                [noteId]="note.id"
                [noteItem]="note"
                [readonlyNote]="true"
                [hideDocHeader]="true"
                [isolatedPreview]="true"
                [active]="true"
              ></markdown-component>
            </article>
          }
        </div>
      }
    </aside>
  `,
  styles: [
    `
      .wb-note-drawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        z-index: 9400;
        background: #20232B;
        border-left: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: -18px 0 48px rgba(0, 0, 0, 0.56);
        display: flex;
        flex-direction: column;
        transform: translate3d(104%, 0, 0);
        opacity: 0;
        pointer-events: none;
        will-change: transform, opacity;
        transition:
          transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
          opacity 180ms ease;

        &.is-open {
          transform: translate3d(0, 0, 0);
          opacity: 1;
          pointer-events: auto;
        }

        &.is-resizing {
          transition: none;
          user-select: none;
          -webkit-user-select: none;
        }
      }

      .note-resize-handle {
        position: absolute;
        top: 0;
        bottom: 0;
        left: -4px;
        width: 9px;
        z-index: 8;
        cursor: col-resize;

        &::after {
          content: "";
          position: absolute;
          top: 50%;
          left: 3px;
          width: 3px;
          height: 36px;
          border-radius: 999px;
          transform: translateY(-50%);
          background: rgba(148, 163, 184, 0.25);
          transition: background-color 0.14s ease, height 0.14s ease;
        }

        &:hover::after {
          height: 54px;
          background: rgba(243, 154, 86, 0.85);
        }
      }

      .note-drawer-head {
        height: 48px;
        flex-shrink: 0;
        padding: 0 12px 0 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: rgba(22, 25, 33, 0.94);
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        user-select: none;
        -webkit-user-select: none;
      }

      .note-head-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
      }

      .note-pill-tag {
        flex-shrink: 0;
        height: 18px;
        padding: 0 6px;
        border-radius: 5px;
        background: rgba(243, 154, 86, 0.92);
        color: #1A1008;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 9px;
        font-weight: 800;
        line-height: 18px;
        letter-spacing: 0.04em;
      }

      .note-doc-title {
        font-size: 13px;
        font-weight: 600;
        color: #E8EEF8;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .note-head-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .note-act-pill {
        height: 26px;
        padding: 0 9px;
        border-radius: 7px;
        border: 1px solid rgba(255, 255, 255, 0.11);
        background: rgba(255, 255, 255, 0.06);
        color: #DCE5F2;
        font-size: 11.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;

        svg {
          width: 13px;
          height: 13px;
        }

        &:hover {
          background: rgba(255, 255, 255, 0.13);
          color: #FFFFFF;
        }

        &.is-copied {
          border-color: rgba(52, 211, 153, 0.45);
          background: rgba(52, 211, 153, 0.16);
          color: #6EE7B7;
        }

        &.primary {
          border-color: rgba(243, 154, 86, 0.42);
          background: rgba(243, 154, 86, 0.16);
          color: #FDD8B8;

          &:hover {
            background: rgba(243, 154, 86, 0.28);
            color: #FFF4EA;
          }
        }
      }

      .note-icon-btn {
        width: 26px;
        height: 26px;
        padding: 0;
        border-radius: 7px;
        border: 1px solid transparent;
        background: transparent;
        color: #9AA8BE;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 0.14s ease, color 0.14s ease;

        svg {
          width: 14px;
          height: 14px;
        }

        &:hover {
          background: rgba(255, 255, 255, 0.09);
          color: #F4F7FC;
        }

        &.close:hover {
          background: rgba(248, 113, 113, 0.18);
          color: #FCA5A5;
        }
      }

      .note-drawer-viewport {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 24px 28px 56px;
        box-sizing: border-box;
        background: #20232B;
      }

      .note-drawer-article {
        max-width: 780px;
        margin: 0 auto;
      }

      .note-article-head {
        margin-bottom: 20px;
        padding-bottom: 16px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.07);
      }

      .note-article-title {
        margin: 0 0 10px;
        font-size: 24px;
        font-weight: 700;
        line-height: 1.3;
        letter-spacing: -0.02em;
        color: #F4F7FC;
        word-break: break-word;
        user-select: text;
        -webkit-user-select: text;
      }

      .note-article-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 12px;
        color: #7E8A9E;
      }

      .meta-chip {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        color: #9AA8BE;
      }

      .meta-dot {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: rgba(148, 163, 184, 0.42);
      }

      .note-drawer-md {
        display: block;
        width: 100%;
      }

      .note-state {
        height: 220px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        font-size: 13px;
        color: #8D9BB0;

        &.is-error {
          color: #FCA5A5;
        }
      }

      .note-spinner {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid rgba(243, 154, 86, 0.24);
        border-top-color: #F39A56;
        animation: noteSpin 0.75s linear infinite;
      }

      @keyframes noteSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .note-retry-btn {
        height: 28px;
        padding: 0 14px;
        border-radius: 7px;
        border: 1px solid rgba(248, 113, 113, 0.38);
        background: rgba(248, 113, 113, 0.14);
        color: #FECACA;
        font-size: 12px;
        cursor: pointer;

        &:hover {
          background: rgba(248, 113, 113, 0.26);
        }
      }
    `,
  ],
})
export class WhiteboardNoteDrawerComponent implements OnChanges, OnDestroy {
  @Input() request: WhiteboardNotePreviewRequest | null = null;
  @Output() close = new EventEmitter<void>();
  @Output() openFullNote = new EventEmitter<{noteId: number; noteHash: string}>();

  @ViewChild('viewportRef') viewportRef?: ElementRef<HTMLElement>;

  drawerWidth = DEFAULT_DRAWER_WIDTH;
  isResizing = false;
  loading = false;
  errorMsg = '';
  note: NoteItem | null = null;
  copied = false;

  private loadSeq = 0;
  private copiedTimer: any = null;
  private resizeCleanup: (() => void) | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {
    try {
      const saved = Number(localStorage.getItem(STORAGE_DRAWER_WIDTH_KEY) || 0);
      if (Number.isFinite(saved) && saved >= MIN_DRAWER_WIDTH) {
        this.drawerWidth = Math.min(Math.round(window.innerWidth * 0.78), saved);
      }
    } catch {
      // ignore storage errors
    }
  }

  get displayTitle(): string {
    return this.note?.title || this.request?.title || '笔记预览';
  }

  get charCountLabel(): string {
    const len = (this.note?.content || '').trim().length;
    if (!len) return '空白笔记';
    if (len >= 10_000) return `${(len / 10_000).toFixed(1)} 万字`;
    return `${len.toLocaleString('en-US')} 字`;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['request']) {
      if (!this.request) {
        this.loadSeq++;
        this.loading = false;
        this.errorMsg = '';
        this.note = null;
        this.copied = false;
        return;
      }
      void this.loadNote(this.request);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.copiedTimer);
    this.resizeCleanup?.();
  }

  reloadCurrent(): void {
    if (!this.request) return;
    void this.loadNote(this.request);
  }

  private async loadNote(req: WhiteboardNotePreviewRequest): Promise<void> {
    const seq = ++this.loadSeq;
    this.loading = true;
    this.errorMsg = '';
    this.copied = false;
    this.cdr.markForCheck();

    try {
      let found: NoteItem | undefined = req.noteId ? await db.get('note', req.noteId) : undefined;
      if (!found && req.noteHash) {
        const summaries = await db.getAllNoteSummaries();
        const match = summaries.find((item) => item.hash === req.noteHash && !item.isDelete);
        if (match?.id) {
          found = await db.get('note', match.id);
        }
      }
      if (seq !== this.loadSeq) return;
      if (!found) {
        this.note = null;
        this.errorMsg = '未找到该引用笔记，可能已被删除或移除';
      } else {
        this.note = found;
        const vp = this.viewportRef?.nativeElement;
        if (vp) vp.scrollTop = 0;
      }
    } catch (err: any) {
      if (seq !== this.loadSeq) return;
      this.note = null;
      this.errorMsg = err?.message || '加载笔记失败';
    } finally {
      if (seq === this.loadSeq) {
        this.loading = false;
        this.cdr.markForCheck();
      }
    }
  }

  async copyMarkdown(): Promise<void> {
    if (!this.note) return;
    try {
      await clipboard.writeText(this.note.content || '');
      this.copied = true;
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => {
        this.copied = false;
        this.cdr.markForCheck();
      }, 1800);
      this.cdr.markForCheck();
    } catch {
      // ignore clipboard errors
    }
  }

  openInNoteModule(): void {
    if (!this.request) return;
    const noteId = this.note?.id || this.request.noteId;
    const noteHash = this.note?.hash || this.request.noteHash || '';
    if (!noteId) return;
    this.openFullNote.emit({noteId, noteHash});
  }

  onResizePointerDown(event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = this.drawerWidth;
    const maxW = Math.max(MIN_DRAWER_WIDTH, Math.round(window.innerWidth * 0.78));
    this.isResizing = true;
    this.cdr.markForCheck();

    this.resizeCleanup?.();
    this.zone.runOutsideAngular(() => {
      const onMove = (ev: PointerEvent) => {
        const next = Math.max(MIN_DRAWER_WIDTH, Math.min(maxW, Math.round(startWidth + (startX - ev.clientX))));
        if (next !== this.drawerWidth) {
          this.drawerWidth = next;
          this.zone.run(() => this.cdr.markForCheck());
        }
      };
      const onUp = () => {
        cleanup();
        try {
          localStorage.setItem(STORAGE_DRAWER_WIDTH_KEY, String(this.drawerWidth));
        } catch {
          // ignore
        }
        this.zone.run(() => {
          this.isResizing = false;
          this.cdr.markForCheck();
        });
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        this.resizeCleanup = null;
      };
      window.addEventListener('pointermove', onMove, {passive: true});
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      this.resizeCleanup = cleanup;
    });
  }

  formatDateTime(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}
