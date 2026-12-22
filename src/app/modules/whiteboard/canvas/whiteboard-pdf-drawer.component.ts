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
import {WhiteboardApi} from '../whiteboard.api';
import {I18nService} from '../../../share/i18n';
import {
  PdfDocumentMeta,
  PdfOutlineEntry,
  WhiteboardPdfOpenRequest,
} from '../whiteboard.types';

interface VirtualPageSlot {
  page: number;
  top: number;
  height: number;
  width: number;
  src: string;
}

const STORAGE_DRAWER_WIDTH_KEY = 'racoon.wb.pdfDrawerWidth';
const DEFAULT_DRAWER_WIDTH = 560;
const MIN_DRAWER_WIDTH = 380;
const PAGE_GAP = 16;
const STAGE_PAD_TOP = 18;
const STAGE_PAD_BOTTOM = 42;
const STAGE_PAD_X = 24;

@Component({
  selector: 'wb-pdf-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      #drawerRef
      class="wb-pdf-drawer"
      [class.is-open]="isOpen"
      [class.is-resizing]="isResizing"
      [style.width.px]="drawerWidth"
      (pointerdown)="$event.stopPropagation()"
      (mousedown)="$event.stopPropagation()"
      (wheel)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
      (contextmenu)="$event.stopPropagation()"
      [attr.aria-label]="'whiteboard.pdfDrawer.aria' | t"
    >
      <!-- 左侧拖拽调宽手柄（双击恢复默认宽度） -->
      <div
        class="pdf-resize-handle"
        [class.is-active]="isResizing"
        [attr.title]="'whiteboard.pdfDrawer.resizeTip' | t"
        (pointerdown)="onResizePointerDown($event)"
        (dblclick)="resetDrawerWidth()"
      ></div>

      @if (renderedRequest; as activeReq) {
        <!-- 顶部紧凑切面玻璃工具栏 -->
        <header class="pdf-drawer-head">
          <div class="pdf-head-left">
            <span class="pdf-pill-tag">PDF</span>
            <span class="pdf-doc-title" [title]="activeReq.name">{{ activeReq.name }}</span>
          </div>

          <div class="pdf-head-controls" cardSpotlightGroup>
            @if (outline.length > 0) {
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="default"
                size="xs"
                class="pdf-icon-btn"
                [active]="outlineOpen"
                [attr.title]="'whiteboard.pdfDrawer.outline' | t"
                (click)="outlineOpen = !outlineOpen"
                [attr.aria-label]="'whiteboard.pdfDrawer.outline' | t"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
                  <path d="M2.5 4h11M2.5 8h8M2.5 12h9.5"/>
                </svg>
              </button>
            }

            <racoon-glass variant="capsule" class="pdf-pager" cardSpotlightGroup *ngIf="pageCount > 0">
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="ghost"
                size="xs"
                spotlightTone="subtle"
                class="pdf-mini-btn"
                [disabled]="currentPage <= 1"
                [attr.title]="'whiteboard.pdfDrawer.prevPage' | t"
                (click)="stepPage(-1)"
                [attr.aria-label]="'whiteboard.pdfDrawer.prevPage' | t"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M10 3.5 5.5 8 10 12.5"/>
                </svg>
              </button>
              <input
                type="text"
                class="pdf-page-input"
                inputmode="numeric"
                [value]="pageInputText"
                (focus)="onPageInputFocus($event)"
                (input)="pageInputText = $any($event.target).value"
                (keydown.enter)="commitPageInput($event)"
                (blur)="commitPageInput()"
                [attr.aria-label]="'whiteboard.pdfDrawer.currentPageAria' | t"
              />
              <span class="pdf-page-total">/ {{ pageCount }}</span>
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="ghost"
                size="xs"
                spotlightTone="subtle"
                class="pdf-mini-btn"
                [disabled]="currentPage >= pageCount"
                [attr.title]="'whiteboard.pdfDrawer.nextPage' | t"
                (click)="stepPage(1)"
                [attr.aria-label]="'whiteboard.pdfDrawer.nextPage' | t"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 3.5 10.5 8 6 12.5"/>
                </svg>
              </button>
            </racoon-glass>

            <racoon-glass variant="capsule" class="pdf-zoom-grp" cardSpotlightGroup>
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="ghost"
                size="xs"
                spotlightTone="subtle"
                class="pdf-mini-btn"
                [attr.title]="'whiteboard.pdfDrawer.zoomOut' | t"
                (click)="adjustZoom(-0.15)"
                [attr.aria-label]="'whiteboard.pdfDrawer.zoomOut' | t"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round">
                  <path d="M3.5 8h9"/>
                </svg>
              </button>
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="ghost"
                size="xs"
                spotlightTone="subtle"
                class="pdf-zoom-val"
                [attr.title]="'whiteboard.pdfDrawer.resetZoomTip' | t"
                (click)="resetZoom()"
              >{{ zoomPercent }}%</button>
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="ghost"
                size="xs"
                spotlightTone="subtle"
                class="pdf-mini-btn"
                [attr.title]="'whiteboard.pdfDrawer.zoomIn' | t"
                (click)="adjustZoom(0.15)"
                [attr.aria-label]="'whiteboard.pdfDrawer.zoomIn' | t"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round">
                  <path d="M8 3.5v9M3.5 8h9"/>
                </svg>
              </button>
            </racoon-glass>

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="default"
              size="xs"
              class="pdf-icon-btn"
              [attr.title]="'whiteboard.pdfDrawer.quicklookTip' | t"
              (click)="openQuickLook()"
              [attr.aria-label]="'whiteboard.pdfDrawer.quicklookTip' | t"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35">
                <path d="M1.5 8s2.5-4.2 6.5-4.2S14.5 8 14.5 8s-2.5 4.2-6.5 4.2S1.5 8 1.5 8Z"/>
                <circle cx="8" cy="8" r="1.85"/>
              </svg>
            </button>

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="default"
              size="xs"
              class="pdf-icon-btn"
              [attr.title]="'whiteboard.pdfDrawer.openExternalTip' | t"
              (click)="openExternal()"
              [attr.aria-label]="'whiteboard.pdfDrawer.openExternalAria' | t"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.4 8.6"/>
              </svg>
            </button>

            <button
              type="button"
              racoonGlass
              variant="button"
              tone="subtle"
              size="xs"
              class="pdf-icon-btn close"
              [attr.title]="'whiteboard.pdfDrawer.closeTip' | t"
              (click)="close.emit()"
              [attr.aria-label]="'whiteboard.pdfDrawer.closeAria' | t"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M4 4l8 8M12 4l-8 8"/>
              </svg>
            </button>
          </div>
        </header>

        <!-- 目录浮层 -->
        @if (outlineOpen && outline.length > 0) {
          <div class="pdf-outline-popover">
            <div class="pdf-outline-head">
              <span>{{ 'whiteboard.pdfDrawer.outlineTitle' | t }}</span>
              <span class="pdf-outline-cnt">{{ 'whiteboard.itemCount' | t:{count: outline.length} }}</span>
            </div>
            <div class="pdf-outline-list">
              @for (item of outline; track $index) {
                <button
                  type="button"
                  class="pdf-outline-item"
                  [class.active]="item.page === currentPage"
                  [style.padding-left.px]="12 + item.depth * 14"
                  (click)="jumpToOutline(item)"
                >
                  <span class="pdf-outline-title">{{ item.title }}</span>
                  <span class="pdf-outline-pg">{{ item.page }}</span>
                </button>
              }
            </div>
          </div>
        }

        <!-- 虚拟化高性能页面视口：整本百页 PDF 仅挂载当前可见的 3~5 个 DOM 节点 -->
        <div #viewportRef class="pdf-viewport">
          @if (loading) {
            <div class="pdf-state">
              <div class="pdf-spinner"></div>
              <span>{{ 'whiteboard.pdfDrawer.loading' | t }}</span>
            </div>
          } @else if (errorMsg) {
            <div class="pdf-state is-error">
              <span>{{ errorMsg }}</span>
              <button type="button" racoonGlass variant="button" tone="danger" size="sm" (click)="reloadCurrent()">{{ 'common.retry' | t }}</button>
            </div>
          } @else if (pageCount === 0) {
            <div class="pdf-state">
              <span>{{ 'whiteboard.pdfDrawer.empty' | t }}</span>
            </div>
          } @else {
            <div #spacerRef class="pdf-canvas-spacer" [style.height.px]="totalHeight" [style.min-width.px]="contentMinWidth">
              @for (slot of visibleSlots; track slot.page) {
                <div
                  class="pdf-page-slot"
                  [style.width.px]="slot.width"
                  [style.height.px]="slot.height"
                  [style.transform]="'translate3d(-50%, ' + slot.top + 'px, 0)'"
                >
                  <img
                    class="pdf-page-img"
                    [src]="slot.src"
                    [alt]="'whiteboard.pdfDrawer.pageAlt' | t:{page: slot.page}"
                    decoding="async"
                    loading="eager"
                    draggable="false"
                    (load)="onPageImgLoaded(slot.page)"
                  />
                  <span class="pdf-page-num">{{ slot.page }} / {{ pageCount }}</span>
                </div>
              }
            </div>
          }
        </div>
      }
    </aside>
  `,
  styles: [
    `
      .wb-pdf-drawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        z-index: 9400;
        background: var(--rc-pane, #181B22);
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

          .pdf-viewport {
            pointer-events: none;
            overflow: hidden;
          }
        }
      }

      .pdf-resize-handle {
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

      .pdf-drawer-head {
        flex-shrink: 0;
        height: 48px;
        padding: 0 12px 0 14px;
        box-sizing: border-box;
        background: var(--rc-pane, #1C2028);
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.075);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .pdf-head-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
      }

      .pdf-pill-tag {
        flex-shrink: 0;
        height: 18px;
        padding: 0 6px;
        border-radius: 4px;
        background: rgba(248, 113, 113, 0.18);
        border: 1px solid rgba(248, 113, 113, 0.36);
        color: var(--rc-negative, #FCA5A5);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.04em;
        line-height: 16px;
      }

      .pdf-doc-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--rc-ink, #F1F5F9);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .pdf-head-controls {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 5px;
      }

      .pdf-pager,
      .pdf-zoom-grp {
        display: inline-flex;
        align-items: center;
        height: 30px;
        padding: 3px;
        box-sizing: border-box;
        gap: 2px;
      }

      .pdf-mini-btn {
        width: 24px;
        height: 24px;
        min-height: 24px;
        --rg-px: 0px;
        color: var(--rc-ink, #CBD5E1);

        svg {
          width: 13px;
          height: 13px;
          display: block;
        }

        &:disabled {
          opacity: 0.3;
          cursor: not-allowed;
        }
      }

      .pdf-page-input {
        width: 32px;
        height: 22px;
        padding: 0 2px;
        border: 1px solid rgba(var(--rc-ink-rgb), 0.08);
        border-radius: 6px;
        background: rgba(var(--rc-ink-rgb), 0.05);
        color: var(--rc-ink, #F8FAFC);
        text-align: center;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        outline: none;
        transition: border-color 0.14s ease, background-color 0.14s ease;

        &:focus {
          border-color: rgba(110, 174, 255, 0.55);
          background: rgba(var(--rc-ink-rgb), 0.08);
        }
      }

      .pdf-page-total {
        padding: 0 4px 0 2px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.85);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .pdf-zoom-val {
        min-width: 42px;
        height: 24px;
        min-height: 24px;
        --rg-px: 5px;
        color: var(--rc-ink, #E2E8F0);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
      }

      .pdf-icon-btn {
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

      .pdf-outline-popover {
        position: absolute;
        top: 54px;
        right: 12px;
        width: 268px;
        max-height: 62vh;
        z-index: 12;
        border-radius: 11px;
        background: rgba(var(--rc-layer-rgb, 22, 26, 36), 0.97);
        border: 1px solid rgba(var(--rc-ink-rgb), 0.12);
        box-shadow: 0 18px 42px rgba(var(--rc-shadow-rgb), calc(0.6 * var(--rc-shadow-strength)));
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }

      .pdf-outline-head {
        padding: 9px 12px;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--rc-ink, #CBD5E1);
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.08);
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .pdf-outline-cnt {
        font-size: 10.5px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.78);
      }

      .pdf-outline-list {
        overflow-y: auto;
        padding: 5px 0;
      }

      .pdf-outline-item {
        width: 100%;
        padding: 6px 12px;
        border: none;
        background: transparent;
        color: var(--rc-ink, #CBD5E1);
        font-size: 12px;
        text-align: left;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        cursor: pointer;

        &:hover {
          background: rgba(var(--rc-ink-rgb), 0.06);
          color: var(--rc-ink, #FFF);
        }

        &.active {
          background: rgba(248, 113, 113, 0.14);
          color: var(--rc-negative, #FCA5A5);
        }
      }

      .pdf-outline-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .pdf-outline-pg {
        flex-shrink: 0;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10.5px;
        opacity: 0.7;
      }

      .pdf-viewport {
        flex: 1;
        min-height: 0;
        overflow: auto;
        position: relative;
        background: var(--rc-recessed, #10131A);
        contain: strict;
      }

      .pdf-canvas-spacer {
        position: relative;
        width: 100%;
        margin: 0 auto;
      }

      .pdf-page-slot {
        position: absolute;
        top: 0;
        left: 50%;
        border-radius: 5px;
        background: var(--rc-pane, #1D222E);
        box-shadow: 0 10px 30px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))), 0 0 0 1px rgba(255, 255, 255, 0.06);
        overflow: hidden;
        will-change: transform;
      }

      .pdf-page-img {
        width: 100%;
        height: 100%;
        display: block;
        object-fit: contain;
        background: #FFFFFF;
        user-select: none;
        -webkit-user-drag: none;
      }

      .pdf-page-num {
        position: absolute;
        right: 8px;
        bottom: 7px;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(var(--rc-layer-rgb, 15, 19, 27), 0.72);
        color: rgba(var(--rc-dim-rgb, 226, 232, 240), 0.9);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10px;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
      }

      .pdf-state {
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.85);
        font-size: 13px;

        &.is-error {
          color: var(--rc-negative, #FCA5A5);
        }
      }

      .pdf-spinner {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid rgba(248, 113, 113, 0.25);
        border-top-color: #F87171;
        animation: wbPdfSpin 0.7s linear infinite;
      }

      @keyframes wbPdfSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .pdf-retry-btn {
        height: 28px;
        padding: 0 12px;
        border-radius: 7px;
        border: 1px solid rgba(248, 113, 113, 0.4);
        background: rgba(248, 113, 113, 0.14);
        color: var(--rc-ink, #FECACA);
        font-size: 12px;
        cursor: pointer;
      }
    `,
  ],
})
export class WhiteboardPdfDrawerComponent implements OnChanges, OnDestroy {
  @Input() request: WhiteboardPdfOpenRequest | null = null;
  @Output() close = new EventEmitter<void>();
  @Output() pageChange = new EventEmitter<{nodeId: string; page: number; pageCount: number}>();

  @ViewChild('drawerRef') drawerRef?: ElementRef<HTMLElement>;
  @ViewChild('viewportRef') viewportRef?: ElementRef<HTMLElement>;
  @ViewChild('spacerRef') spacerRef?: ElementRef<HTMLElement>;

  public drawerWidth = DEFAULT_DRAWER_WIDTH;
  public isOpen = false;
  public renderedRequest: WhiteboardPdfOpenRequest | null = null;
  public isResizing = false;
  public loading = false;
  public errorMsg = '';
  public pageCount = 0;
  public currentPage = 1;
  public pageInputText = '1';
  public zoomScale = 1;
  public outline: PdfOutlineEntry[] = [];
  public outlineOpen = false;
  public totalHeight = 0;
  public contentMinWidth = 0;
  public visibleSlots: VirtualPageSlot[] = [];

  private meta: PdfDocumentMeta | null = null;
  private pageTops: number[] = [];
  private pageHeights: number[] = [];
  private pageWidths: number[] = [];
  private loadSeq = 0;
  private scrollRaf = 0;
  private prefetchTimer: any = null;
  private closeTeardownTimer: any = null;
  private unbindScroll?: () => void;
  private unbindResizeDrag?: () => void;
  private resizeObserver?: ResizeObserver;
  private lastPrefetchedKey = '';
  private lastSlotKey = '';
  private currentSourceKey = '';

  constructor(
    private api: WhiteboardApi,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.drawerWidth = this.readSavedWidth();
  }

  get zoomPercent(): number {
    return Math.round(this.zoomScale * 100);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['request']) {
      const req = this.request;
      if (!req) {
        if (!this.isOpen && !this.renderedRequest) {
          return;
        }
        // 先触发收拢滑出动画，保留内容完整直至动画结束后再释放 DOM
        this.isOpen = false;
        this.outlineOpen = false;
        clearTimeout(this.closeTeardownTimer);
        this.closeTeardownTimer = setTimeout(() => {
          this.closeTeardownTimer = null;
          if (!this.isOpen) {
            this.renderedRequest = null;
            this.teardownSession();
            this.cdr.markForCheck();
          }
        }, 290);
        return;
      }
      clearTimeout(this.closeTeardownTimer);
      this.closeTeardownTimer = null;
      this.renderedRequest = req;
      this.isOpen = true;
      const nextKey = `${req.nodeId}::${req.assetId || ''}::${req.path || ''}`;
      if (nextKey !== this.currentSourceKey) {
        this.currentSourceKey = nextKey;
        this.zoomScale = 1;
        this.outlineOpen = false;
        void this.loadDocument(req);
      } else if (req.page && req.page !== this.currentPage) {
        this.scrollToPage(req.page);
      }
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.closeTeardownTimer);
    this.closeTeardownTimer = null;
    this.teardownSession();
    this.unbindResizeDrag?.();
    this.unbindResizeDrag = undefined;
  }

  private readSavedWidth(): number {
    try {
      const raw = Number(localStorage.getItem(STORAGE_DRAWER_WIDTH_KEY));
      if (Number.isFinite(raw) && raw >= MIN_DRAWER_WIDTH) {
        return Math.min(Math.round(window.innerWidth * 0.78), Math.round(raw));
      }
    } catch {}
    return Math.min(Math.round((typeof window !== 'undefined' ? window.innerWidth : 1280) * 0.48), DEFAULT_DRAWER_WIDTH);
  }

  private teardownSession(): void {
    this.loadSeq++;
    this.currentSourceKey = '';
    this.lastPrefetchedKey = '';
    this.lastSlotKey = '';
    this.meta = null;
    this.pageCount = 0;
    this.outline = [];
    this.outlineOpen = false;
    this.visibleSlots = [];
    this.totalHeight = 0;
    this.errorMsg = '';
    this.loading = false;
    clearTimeout(this.prefetchTimer);
    this.prefetchTimer = null;
    if (this.scrollRaf) {
      cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = 0;
    }
    this.unbindScroll?.();
    this.unbindScroll = undefined;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  reloadCurrent(): void {
    if (this.request) {
      void this.loadDocument(this.request);
    }
  }

  private async loadDocument(req: WhiteboardPdfOpenRequest): Promise<void> {
    const seq = ++this.loadSeq;
    this.loading = true;
    this.errorMsg = '';
    this.meta = null;
    this.pageCount = 0;
    this.outline = [];
    this.visibleSlots = [];
    this.totalHeight = 0;
    this.lastPrefetchedKey = '';
    this.lastSlotKey = '';
    this.cdr.markForCheck();

    try {
      const meta = await this.api.inspectPdf(req.assetId, req.path);
      if (seq !== this.loadSeq) return;
      this.meta = meta;
      this.pageCount = meta.pageCount || 0;
      this.outline = Array.isArray(meta.outline) ? meta.outline : [];
      this.currentPage = Math.max(1, Math.min(Math.max(1, this.pageCount), req.page || 1));
      this.pageInputText = String(this.currentPage);
      this.loading = false;
      this.cdr.detectChanges();

      this.bindViewportListeners();
      this.recomputeLayout();
      if (this.currentPage > 1) {
        this.scrollToPage(this.currentPage, false);
      } else {
        this.updateVisibleWindow();
      }
      this.pageChange.emit({
        nodeId: req.nodeId,
        page: this.currentPage,
        pageCount: this.pageCount,
      });
    } catch (err) {
      if (seq !== this.loadSeq) return;
      this.loading = false;
      this.errorMsg = typeof err === 'string' ? err : this.i18n.t('whiteboard.pdfDrawer.parseFailed');
      this.cdr.markForCheck();
    }
  }

  private bindViewportListeners(): void {
    this.unbindScroll?.();
    this.unbindScroll = undefined;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;

    const el = this.viewportRef?.nativeElement;
    if (!el) return;

    this.zone.runOutsideAngular(() => {
      const onScroll = () => {
        if (this.scrollRaf) return;
        this.scrollRaf = requestAnimationFrame(() => {
          this.scrollRaf = 0;
          this.updateVisibleWindow();
        });
      };

      const onWheel = (ev: WheelEvent) => {
        ev.stopPropagation();
        if (ev.ctrlKey || ev.metaKey) {
          ev.preventDefault();
          const delta = ev.deltaY < 0 ? 0.1 : -0.1;
          this.zone.run(() => this.adjustZoom(delta));
        }
      };

      el.addEventListener('scroll', onScroll, {passive: true});
      el.addEventListener('wheel', onWheel, {passive: false});
      this.unbindScroll = () => {
        el.removeEventListener('scroll', onScroll);
        el.removeEventListener('wheel', onWheel);
      };

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          if (this.isResizing) return;
          this.recomputeLayout(true);
        });
        this.resizeObserver.observe(el);
      }
    });
  }

  private getTargetRenderWidth(displayWidthCss: number): number {
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const desired = Math.round(displayWidthCss * dpr);
    // Match Rust's exact quantization buckets so cache hit rate stays ~100%
    if (desired <= 600) return 560;
    if (desired <= 960) return 920;
    if (desired <= 1360) return 1320;
    if (desired <= 1840) return 1800;
    return 2360;
  }

  private recomputeLayout(preservePage = false, explicitScrollRatio?: number): void {
    const meta = this.meta;
    const el = this.viewportRef?.nativeElement;
    if (!meta || !meta.pages.length || !el) return;

    const anchorPage = preservePage ? this.currentPage : 1;
    const vw = Math.max(280, (el.clientWidth || this.drawerWidth) - STAGE_PAD_X * 2);
    const basePageWidth = Math.round(vw * this.zoomScale);

    const tops: number[] = new Array(meta.pages.length);
    const heights: number[] = new Array(meta.pages.length);
    const widths: number[] = new Array(meta.pages.length);

    let y = STAGE_PAD_TOP;
    let maxW = basePageWidth;
    for (let i = 0; i < meta.pages.length; i++) {
      const dim = meta.pages[i];
      const aspect = dim.w > 0 ? dim.h / dim.w : 1.4142;
      const w = basePageWidth;
      const h = Math.max(120, Math.round(w * aspect));
      tops[i] = y;
      widths[i] = w;
      heights[i] = h;
      if (w > maxW) maxW = w;
      y += h + PAGE_GAP;
    }

    this.pageTops = tops;
    this.pageWidths = widths;
    this.pageHeights = heights;
    this.totalHeight = y + STAGE_PAD_BOTTOM;
    this.contentMinWidth = maxW + STAGE_PAD_X * 2;
    this.lastSlotKey = '';

    if (typeof explicitScrollRatio === 'number' && Number.isFinite(explicitScrollRatio)) {
      el.scrollTop = Math.max(0, Math.round(this.totalHeight * explicitScrollRatio));
    } else if (preservePage && anchorPage > 1 && anchorPage <= tops.length) {
      el.scrollTop = Math.max(0, tops[anchorPage - 1] - STAGE_PAD_TOP);
    }
    this.updateVisibleWindow();
  }

  private findFirstVisibleIndex(scrollTop: number): number {
    const n = this.pageTops.length;
    if (n === 0) return 0;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.pageTops[mid] + this.pageHeights[mid] < scrollTop) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  private updateVisibleWindow(): void {
    const req = this.request;
    const el = this.viewportRef?.nativeElement;
    const n = this.pageTops.length;
    if (!req || !el || n === 0) return;

    const scrollTop = el.scrollTop;
    const viewH = el.clientHeight || 680;
    const viewBottom = scrollTop + viewH;

    const first = this.findFirstVisibleIndex(scrollTop);
    let last = first;
    while (last + 1 < n && this.pageTops[last + 1] <= viewBottom) {
      last++;
    }

    // Center-line active page tracking
    const midY = scrollTop + viewH * 0.4;
    let activeIdx = first;
    for (let i = first; i <= last; i++) {
      if (this.pageTops[i] <= midY && this.pageTops[i] + this.pageHeights[i] >= midY) {
        activeIdx = i;
        break;
      }
    }
    const nextPage = activeIdx + 1;

    // Virtual window: 1 page overscan above + 2 pages below (~4–5 DOM nodes total)
    const startIdx = Math.max(0, first - 1);
    const endIdx = Math.min(n - 1, last + 2);
    const renderW = this.getTargetRenderWidth(this.pageWidths[first] || 500);
    const pageChanged = nextPage !== this.currentPage;
    const slotKey = `${this.currentSourceKey}:${startIdx}:${endIdx}:${renderW}:${this.pageWidths[first] || 0}`;

    // Background prefetch next pages on Rust worker threads so scrolling hits RAM in 0.02ms
    const prefetchPages: number[] = [];
    const pfEnd = Math.min(n - 1, last + 3);
    for (let i = startIdx; i <= pfEnd; i++) {
      prefetchPages.push(i + 1);
    }
    const pfKey = `${this.currentSourceKey}:${renderW}:${prefetchPages.join(',')}`;
    if (pfKey !== this.lastPrefetchedKey) {
      this.lastPrefetchedKey = pfKey;
      clearTimeout(this.prefetchTimer);
      this.prefetchTimer = setTimeout(() => {
        if (!this.request) return;
        void this.api.prefetchPdfPages(req.assetId, req.path, prefetchPages, renderW).catch(() => {});
      }, 40);
    }

    // Zero-CD fast path: skip Angular zone re-entry completely while scrolling within the same window
    if (slotKey === this.lastSlotKey && !pageChanged) {
      return;
    }

    const slotsChanged = slotKey !== this.lastSlotKey;
    let nextSlots = this.visibleSlots;
    if (slotsChanged) {
      this.lastSlotKey = slotKey;
      nextSlots = [];
      for (let i = startIdx; i <= endIdx; i++) {
        const p = i + 1;
        nextSlots.push({
          page: p,
          top: this.pageTops[i],
          height: this.pageHeights[i],
          width: this.pageWidths[i],
          src: this.api.buildPdfPageUrl(req.assetId, req.path, p, renderW),
        });
      }
    }

    this.zone.run(() => {
      if (slotsChanged) {
        this.visibleSlots = nextSlots;
      }
      if (pageChanged) {
        this.currentPage = nextPage;
        this.pageInputText = String(nextPage);
        this.pageChange.emit({
          nodeId: req.nodeId,
          page: nextPage,
          pageCount: this.pageCount,
        });
      }
      this.cdr.markForCheck();
    });
  }

  onPageImgLoaded(_page: number): void {
    // Kept lightweight intentionally — no per-page reflow
  }

  stepPage(delta: number): void {
    if (this.pageCount <= 0) return;
    const target = Math.max(1, Math.min(this.pageCount, this.currentPage + delta));
    this.scrollToPage(target, true);
  }

  scrollToPage(page: number, smooth = false): void {
    const el = this.viewportRef?.nativeElement;
    if (!el || !this.pageTops.length) return;
    const clamped = Math.max(1, Math.min(this.pageTops.length, Math.round(page)));
    const top = Math.max(0, this.pageTops[clamped - 1] - STAGE_PAD_TOP);
    this.currentPage = clamped;
    this.pageInputText = String(clamped);
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({top, behavior: smooth ? 'smooth' : 'auto'});
    } else {
      el.scrollTop = top;
    }
    this.updateVisibleWindow();
    if (this.request) {
      this.pageChange.emit({
        nodeId: this.request.nodeId,
        page: clamped,
        pageCount: this.pageCount,
      });
    }
    this.cdr.markForCheck();
  }

  jumpToOutline(item: PdfOutlineEntry): void {
    this.outlineOpen = false;
    this.scrollToPage(item.page, false);
  }

  onPageInputFocus(ev: FocusEvent): void {
    (ev.target as HTMLInputElement | null)?.select();
  }

  commitPageInput(ev?: Event): void {
    ev?.preventDefault();
    const num = Number(this.pageInputText.trim());
    if (Number.isFinite(num) && num >= 1 && num <= this.pageCount) {
      this.scrollToPage(num, false);
    } else {
      this.pageInputText = String(this.currentPage);
      this.cdr.markForCheck();
    }
  }

  adjustZoom(delta: number): void {
    const next = Math.max(0.6, Math.min(2.4, Math.round((this.zoomScale + delta) * 100) / 100));
    if (Math.abs(next - this.zoomScale) < 0.005) return;
    this.zoomScale = next;
    this.recomputeLayout(true);
    this.cdr.markForCheck();
  }

  resetZoom(): void {
    if (Math.abs(this.zoomScale - 1) < 0.005) return;
    this.zoomScale = 1;
    this.recomputeLayout(true);
    this.cdr.markForCheck();
  }

  async openQuickLook(): Promise<void> {
    if (!this.request) return;
    try {
      if (this.request.path) {
        await this.api.quicklookFile(this.request.path);
      } else if (this.request.assetId) {
        await this.api.quicklookAsset(this.request.assetId, this.request.name);
      }
    } catch {}
  }

  async openExternal(): Promise<void> {
    if (!this.request) return;
    try {
      if (this.request.path) {
        await this.api.openLocalFile(this.request.path, false);
      } else if (this.request.assetId) {
        await this.api.openAsset(this.request.assetId, this.request.name, false);
      }
    } catch {}
  }

  resetDrawerWidth(): void {
    const nextW = Math.min(Math.round(window.innerWidth * 0.48), DEFAULT_DRAWER_WIDTH);
    if (nextW === this.drawerWidth) return;
    this.drawerWidth = nextW;
    try {
      localStorage.setItem(STORAGE_DRAWER_WIDTH_KEY, String(nextW));
    } catch {}
    this.cdr.markForCheck();
    requestAnimationFrame(() => this.recomputeLayout(true));
  }

  onResizePointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.unbindResizeDrag?.();
    this.unbindResizeDrag = undefined;

    const handleEl = event.currentTarget as HTMLElement | null;
    const drawerEl = this.drawerRef?.nativeElement;
    const vpEl = this.viewportRef?.nativeElement;
    const spacerEl = this.spacerRef?.nativeElement;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startW = this.drawerWidth;
    const maxW = Math.max(MIN_DRAWER_WIDTH + 80, Math.round(window.innerWidth * 0.78));
    const startVpW = vpEl ? vpEl.clientWidth : startW;
    const startScrollTop = vpEl ? vpEl.scrollTop : 0;
    const scrollRatio = this.totalHeight > 0 ? startScrollTop / this.totalHeight : 0;

    try {
      handleEl?.setPointerCapture?.(pointerId);
    } catch {}

    // 拖拽期间彻底锁定内部虚拟画布的布局宽度，用纯 GPU scale 实现 60fps 实时等比预览，
    // 0 次 ResizeObserver 重算、0 次 Angular CD、0 次 PDFium 重复渲染
    if (spacerEl && startVpW > 0) {
      spacerEl.style.width = `${startVpW}px`;
      spacerEl.style.transformOrigin = '0 0';
      spacerEl.style.willChange = 'transform';
    }

    this.isResizing = true;
    drawerEl?.classList.add('is-resizing');
    handleEl?.classList.add('is-active');
    clearTimeout(this.prefetchTimer);
    this.prefetchTimer = null;

    let currentW = startW;
    let latestClientX = startX;
    let rafId = 0;

    const applyFrame = () => {
      rafId = 0;
      const nextW = Math.max(MIN_DRAWER_WIDTH, Math.min(maxW, Math.round(startW + (startX - latestClientX))));
      if (nextW === currentW) return;
      currentW = nextW;
      if (drawerEl) {
        drawerEl.style.width = `${nextW}px`;
      }
      if (spacerEl && startVpW > 0) {
        const nextVpW = Math.max(240, startVpW + (nextW - startW));
        const scale = Math.max(
          0.45,
          Math.min(2.2, (nextVpW - STAGE_PAD_X * 2) / Math.max(200, startVpW - STAGE_PAD_X * 2)),
        );
        const tx = (nextVpW - startVpW * scale) * 0.5;
        const ty = startScrollTop * (1 - scale);
        spacerEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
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
        this.unbindResizeDrag?.();
        this.unbindResizeDrag = undefined;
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

        if (spacerEl) {
          spacerEl.style.width = '';
          spacerEl.style.transform = '';
          spacerEl.style.transformOrigin = '';
          spacerEl.style.willChange = '';
        }
        drawerEl?.classList.remove('is-resizing');
        handleEl?.classList.remove('is-active');

        const widthChanged = currentW !== startW;
        this.drawerWidth = currentW;
        try {
          localStorage.setItem(STORAGE_DRAWER_WIDTH_KEY, String(currentW));
        } catch {}

        this.zone.run(() => {
          this.isResizing = false;
          if (widthChanged) {
            this.recomputeLayout(true, scrollRatio);
          }
          this.cdr.detectChanges();
        });
      };

      window.addEventListener('pointermove', onMove, {passive: true});
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      this.unbindResizeDrag = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
    });
  }
}
