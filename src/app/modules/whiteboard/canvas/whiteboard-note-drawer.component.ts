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
import {I18nService} from '../../../share/i18n';
import {WhiteboardNotePreviewRequest} from '../whiteboard.types';

const STORAGE_DRAWER_WIDTH_KEY = 'racoon.wb.noteDrawerWidth';
const DEFAULT_DRAWER_WIDTH = 580;
const MIN_DRAWER_WIDTH = 380;

@Component({
  selector: 'wb-note-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      #drawerRef
      class="wb-note-drawer"
      [class.is-open]="isOpen"
      [class.is-resizing]="isResizing"
      [style.width.px]="drawerWidth"
      (pointerdown)="$event.stopPropagation()"
      (mousedown)="$event.stopPropagation()"
      (wheel)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
      (contextmenu)="$event.stopPropagation()"
      [attr.aria-label]="'whiteboard.noteDrawer.aria' | t"
    >
      <!-- 左侧拖拽调宽手柄（双击恢复默认宽度） -->
      <div
        class="note-resize-handle"
        [class.is-active]="isResizing"
        [attr.title]="'whiteboard.noteDrawer.resizeTip' | t"
        (pointerdown)="onResizePointerDown($event)"
        (dblclick)="resetDrawerWidth()"
      ></div>

      @if (renderedRequest) {
        <!-- 顶部紧凑切面玻璃工具栏 -->
        <header class="note-drawer-head">
          <div class="note-head-left">
            <span class="note-pill-tag">NOTE</span>
            <span class="note-doc-title" [title]="displayTitle">{{ displayTitle }}</span>
          </div>

          <div class="note-head-controls" cardSpotlightGroup>
            @if (note) {
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="default"
                size="xs"
                class="note-act-pill"
                [class.is-copied]="copied"
                [attr.title]="'whiteboard.noteDrawer.copyMdTip' | t"
                (click)="copyMarkdown()"
              >
                @if (copied) {
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3.2 8.4 6.5 11.7l6.3-6.5"/>
                  </svg>
                  <span>{{ 'common.copied' | t }}</span>
                } @else {
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.6"/>
                    <path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke-linecap="round"/>
                  </svg>
                  <span>{{ 'common.copy' | t }}</span>
                }
              </button>
            }

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="default"
              size="xs"
              class="note-icon-btn"
              [attr.title]="'whiteboard.noteDrawer.refreshTip' | t"
              (click)="reloadCurrent()"
              [attr.aria-label]="'common.refresh' | t"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M13 8a5 5 0 1 1-1.35-3.42M13 3.2v2.7h-2.7"/>
              </svg>
            </button>

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="primary"
              size="xs"
              class="note-act-pill"
              [attr.title]="'whiteboard.noteDrawer.openInNoteTip' | t"
              (click)="openInNoteModule()"
            >
              <span>{{ 'whiteboard.noteDrawer.openInNote' | t }}</span>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.5 3h3.5v3.5M12.8 3.2 7.2 8.8"/>
                <path d="M11.8 9.2v2.6a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.4a1.2 1.2 0 0 1 1.2-1.2h2.6"/>
              </svg>
            </button>

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="subtle"
              size="xs"
              class="note-icon-btn close"
              [attr.title]="'whiteboard.noteDrawer.closeTip' | t"
              (click)="close.emit()"
              [attr.aria-label]="'whiteboard.noteDrawer.closeAria' | t"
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
              <span>{{ 'whiteboard.noteDrawer.loading' | t }}</span>
            </div>
          } @else if (errorMsg) {
            <div class="note-state is-error">
              <span>{{ errorMsg }}</span>
              <button type="button" racoonGlass variant="button" tone="danger" size="sm" (click)="reloadCurrent()">{{ 'common.retry' | t }}</button>
            </div>
          } @else if (note) {
            <article class="note-drawer-article">
              <div class="note-article-head">
                <h1 class="note-article-title">{{ note.title || ('whiteboard.untitledNote' | t) }}</h1>
                <div class="note-article-meta">
                  @if (note.id) {
                    <span class="meta-chip">ID #{{ note.id }}</span>
                  }
                  @if (note.updateDate) {
                    <span class="meta-dot"></span>
                    <span>{{ 'whiteboard.noteDrawer.updatedAt' | t:{time: formatDateTime(note.updateDate)} }}</span>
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
                [title]="note.title || ('whiteboard.untitledNote' | t)"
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
        background: var(--rc-pane, #1C1F27);
        border-left: 1px solid rgba(var(--rc-ink-rgb), 0.09);
        box-shadow: -20px 0 52px rgba(var(--rc-shadow-rgb), calc(0.56 * var(--rc-shadow-strength)));
        display: flex;
        flex-direction: column;
        contain: layout style;
        transform: translate3d(104%, 0, 0);
        opacity: 0;
        pointer-events: none;
        will-change: transform, opacity;
        transition:
          transform 260ms cubic-bezier(0.32, 0.72, 0, 1),
          opacity 210ms ease;

        &.is-open {
          transform: translate3d(0, 0, 0);
          opacity: 1;
          pointer-events: auto;
          transition:
            transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
            opacity 180ms ease;
        }

        &.is-resizing {
          transition: none;
          user-select: none;
          -webkit-user-select: none;

          .note-drawer-viewport {
            pointer-events: none;
          }
        }
      }

      .note-resize-handle {
        position: absolute;
        top: 0;
        bottom: 0;
        left: -5px;
        width: 11px;
        z-index: 8;
        cursor: col-resize;
        touch-action: none;

        &::before {
          content: "";
          position: absolute;
          top: 0;
          bottom: 0;
          left: 4.5px;
          width: 1.5px;
          opacity: 0;
          background: linear-gradient(
            180deg,
            transparent 0%,
            rgba(var(--rc-dim-rgb, 226, 238, 255), 0.42) 30%,
            rgba(255, 255, 255, 0.65) 50%,
            rgba(var(--rc-dim-rgb, 226, 238, 255), 0.42) 70%,
            transparent 100%
          );
          transition: opacity 0.16s ease;
        }

        &::after {
          content: "";
          position: absolute;
          top: 50%;
          left: 3.5px;
          width: 3px;
          height: 36px;
          border-radius: 999px;
          transform: translateY(-50%);
          background: rgba(var(--rc-dim-rgb, 186, 204, 232), 0.28);
          transition: background-color 0.16s ease, height 0.18s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.16s ease;
        }

        &:hover::before,
        &.is-active::before {
          opacity: 1;
        }

        &:hover::after,
        &.is-active::after {
          height: 58px;
          background: rgba(240, 246, 255, 0.88);
          box-shadow: 0 0 12px rgba(186, 214, 255, 0.48);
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
        background: var(--rc-pane, #1C2028);
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.075);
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
        color: var(--rc-ink, #E8EEF8);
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
        height: 30px;
        min-height: 30px;
        --rg-px: 10px;
        font-size: 11.5px;
        gap: 5px;

        svg {
          width: 13px;
          height: 13px;
          display: block;
        }

        &.is-copied {
          color: var(--rc-positive, #6EE7B7);
        }
      }

      .note-icon-btn {
        width: 30px;
        height: 30px;
        min-height: 30px;
        --rg-px: 0px;
        color: var(--rc-ink, #CBD5E1);

        svg {
          width: 14px;
          height: 14px;
          display: block;
        }

        &.close:hover {
          color: var(--rc-negative, #FCA5A5);
        }
      }

      .note-drawer-viewport {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 24px 28px 56px;
        box-sizing: border-box;
        background: var(--rc-pane, #20232B);
      }

      .note-drawer-article {
        max-width: 780px;
        margin: 0 auto;
      }

      .note-article-head {
        margin-bottom: 20px;
        padding-bottom: 16px;
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.07);
      }

      .note-article-title {
        margin: 0 0 10px;
        font-size: 24px;
        font-weight: 700;
        line-height: 1.3;
        letter-spacing: -0.02em;
        color: var(--rc-text-primary);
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
        color: var(--rc-muted, #7E8A9E);
      }

      .meta-chip {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        color: var(--rc-muted, #9AA8BE);
      }

      .meta-dot {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.42);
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
        color: var(--rc-muted, #8D9BB0);

        &.is-error {
          color: var(--rc-negative, #FCA5A5);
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
        color: var(--rc-ink, #FECACA);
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

  @ViewChild('drawerRef') drawerRef?: ElementRef<HTMLElement>;
  @ViewChild('viewportRef') viewportRef?: ElementRef<HTMLElement>;

  drawerWidth = DEFAULT_DRAWER_WIDTH;
  isOpen = false;
  renderedRequest: WhiteboardNotePreviewRequest | null = null;
  isResizing = false;
  loading = false;
  errorMsg = '';
  note: NoteItem | null = null;
  copied = false;

  private loadSeq = 0;
  private copiedTimer: any = null;
  private closeTeardownTimer: any = null;
  private resizeCleanup: (() => void) | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private i18n: I18nService,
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
    return this.note?.title || this.renderedRequest?.title || this.request?.title || this.i18n.t('whiteboard.noteDrawer.fallbackTitle');
  }

  get charCountLabel(): string {
    const len = (this.note?.content || '').trim().length;
    if (!len) return this.i18n.t('whiteboard.noteDrawer.emptyNote');
    if (this.i18n.locale() === 'en') {
      if (len >= 1000) return this.i18n.t('whiteboard.noteDrawer.charCountTenK', {count: (len / 1000).toFixed(1)});
      return this.i18n.t('whiteboard.noteDrawer.charCountShort', {count: len.toLocaleString('en-US')});
    }
    if (len >= 10_000) return this.i18n.t('whiteboard.noteDrawer.charCountTenK', {count: (len / 10_000).toFixed(1)});
    return this.i18n.t('whiteboard.noteDrawer.charCountShort', {count: len.toLocaleString('en-US')});
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['request']) {
      if (!this.request) {
        if (!this.isOpen && !this.renderedRequest) {
          return;
        }
        // 先触发收拢滑出动画，保留内容完整直至动画结束后再释放 DOM
        this.isOpen = false;
        clearTimeout(this.closeTeardownTimer);
        this.closeTeardownTimer = setTimeout(() => {
          this.closeTeardownTimer = null;
          if (!this.isOpen) {
            this.loadSeq++;
            this.renderedRequest = null;
            this.loading = false;
            this.errorMsg = '';
            this.note = null;
            this.copied = false;
            this.cdr.markForCheck();
          }
        }, 290);
        return;
      }
      clearTimeout(this.closeTeardownTimer);
      this.closeTeardownTimer = null;
      this.renderedRequest = this.request;
      this.isOpen = true;
      void this.loadNote(this.request);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.copiedTimer);
    clearTimeout(this.closeTeardownTimer);
    this.closeTeardownTimer = null;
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
        this.errorMsg = this.i18n.t('whiteboard.noteDrawer.notFound');
      } else {
        this.note = found;
        const vp = this.viewportRef?.nativeElement;
        if (vp) vp.scrollTop = 0;
      }
    } catch (err: any) {
      if (seq !== this.loadSeq) return;
      this.note = null;
      this.errorMsg = err?.message || this.i18n.t('whiteboard.noteDrawer.loadFailed');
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

  resetDrawerWidth(): void {
    const nextW = Math.min(Math.round(window.innerWidth * 0.48), DEFAULT_DRAWER_WIDTH);
    if (nextW === this.drawerWidth) return;
    this.drawerWidth = nextW;
    try {
      localStorage.setItem(STORAGE_DRAWER_WIDTH_KEY, String(nextW));
    } catch {}
    this.cdr.markForCheck();
  }

  onResizePointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.resizeCleanup?.();

    const handleEl = event.currentTarget as HTMLElement | null;
    const drawerEl = this.drawerRef?.nativeElement;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startWidth = this.drawerWidth;
    const maxW = Math.max(MIN_DRAWER_WIDTH, Math.round(window.innerWidth * 0.78));

    try {
      handleEl?.setPointerCapture?.(pointerId);
    } catch {}

    this.isResizing = true;
    drawerEl?.classList.add('is-resizing');
    handleEl?.classList.add('is-active');

    let currentW = startWidth;
    let latestClientX = startX;
    let rafId = 0;

    const applyFrame = () => {
      rafId = 0;
      const next = Math.max(MIN_DRAWER_WIDTH, Math.min(maxW, Math.round(startWidth + (startX - latestClientX))));
      if (next === currentW) return;
      currentW = next;
      if (drawerEl) {
        drawerEl.style.width = `${next}px`;
      }
    };

    this.zone.runOutsideAngular(() => {
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        latestClientX = ev.clientX;
        if (!rafId) {
          rafId = requestAnimationFrame(applyFrame);
        }
      };
      const onUp = (ev?: PointerEvent) => {
        if (ev && ev.pointerId !== pointerId) return;
        cleanup();
        try {
          if (handleEl?.hasPointerCapture?.(pointerId)) {
            handleEl.releasePointerCapture(pointerId);
          }
        } catch {}
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
          applyFrame();
        }
        drawerEl?.classList.remove('is-resizing');
        handleEl?.classList.remove('is-active');
        this.drawerWidth = currentW;
        try {
          localStorage.setItem(STORAGE_DRAWER_WIDTH_KEY, String(currentW));
        } catch {
          // ignore
        }
        this.zone.run(() => {
          this.isResizing = false;
          this.cdr.markForCheck();
        });
      };
      const cleanup = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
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
