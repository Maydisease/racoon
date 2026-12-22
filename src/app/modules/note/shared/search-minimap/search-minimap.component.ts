import {
  AfterViewInit,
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
import {MarkdownSearchOverview, SEARCH_OVERVIEW_BINS} from '../../content/markdown/markdown.component';
import {I18nService} from '../../../../share/i18n';

@Component({
  selector: 'search-minimap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #hostRef
      class="search-minimap-host"
      [class.is-active]="!!(overview && overview.total > 0)"
      [class.is-dragging]="isDragging"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (pointerleave)="onPointerLeave()"
    >
      <canvas #canvasRef class="search-minimap-canvas"></canvas>
      <div
        class="search-minimap-tooltip"
        *ngIf="tooltipVisible && overview && overview.total > 0"
        [class.is-match]="tooltipHasMatch"
        [style.transform]="'translate3d(0,' + tooltipY + 'px,0)'"
      >
        <span class="smt-dot"></span>
        <span class="smt-text">{{ tooltipText }}</span>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: contents;
    }

    .search-minimap-host {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 0;
      width: 16px;
      z-index: 22;
      opacity: 0;
      pointer-events: none;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      background: rgba(var(--rc-layer-rgb, 12, 15, 22), .74);
      border-left: 1px solid rgba(var(--rc-ink-rgb), .12);
      transition: opacity .16s ease, background-color .16s ease, border-color .16s ease;

      &.is-active {
        opacity: 1;
        pointer-events: auto;
      }

      &:hover,
      &.is-dragging {
        background: rgba(var(--rc-layer-rgb, 12, 15, 22), .88);
        border-left-color: rgba(255, 174, 53, .34);
      }

      &.is-dragging {
        cursor: grabbing;
      }
    }

    .search-minimap-canvas {
      display: block;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    .search-minimap-tooltip {
      position: absolute;
      right: 20px;
      top: -12px;
      height: 24px;
      padding: 0 9px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      pointer-events: none;
      background: rgba(var(--rc-layer-rgb, 17, 20, 28), .92);
      backdrop-filter: blur(16px) saturate(150%);
      -webkit-backdrop-filter: blur(16px) saturate(150%);
      border: 1px solid rgba(var(--rc-ink-rgb), .12);
      box-shadow: 0 8px 24px rgba(var(--rc-shadow-rgb), calc(.44 * var(--rc-shadow-strength)));
      font-family: ui-monospace, "SF Mono", Menlo, -apple-system, sans-serif;
      font-size: 11px;
      color: var(--rc-ink, #CBD5E1);
      will-change: transform;

      .smt-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #94A3B8;
        flex-shrink: 0;
      }

      &.is-match {
        border-color: rgba(255, 174, 53, .38);
        color: var(--rc-warning, #FFE4B5);

        .smt-dot {
          background: #FFAE35;
          box-shadow: 0 0 6px rgba(255, 174, 53, .85);
        }
      }
    }
  `],
})
export class SearchMinimapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() overview: MarkdownSearchOverview | null = null;
  @Input() scrollRatio = 0;
  @Input() viewportRatio = 0.08;

  @Output() jumpToMatch = new EventEmitter<number>();
  @Output() scrubToRatio = new EventEmitter<number>();

  @ViewChild('hostRef', {static: true}) hostRef?: ElementRef<HTMLElement>;
  @ViewChild('canvasRef', {static: true}) canvasRef?: ElementRef<HTMLCanvasElement>;

  public isDragging = false;
  public tooltipVisible = false;
  public tooltipHasMatch = false;
  public tooltipText = '';
  public tooltipY = 0;

  private isHovered = false;
  private hoverY: number | null = null;
  private dragStartY = 0;
  private didDrag = false;
  private activePointerId: number | null = null;
  private currentScrollRatio = 0;
  private currentViewportRatio = 0.08;
  private resizeObserver?: ResizeObserver;
  private drawRafId = 0;

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  ngAfterViewInit(): void {
    this.currentScrollRatio = this.scrollRatio;
    this.currentViewportRatio = this.viewportRatio;
    const hostEl = this.hostRef?.nativeElement;
    if (hostEl && typeof ResizeObserver !== 'undefined') {
      this.zone.runOutsideAngular(() => {
        this.resizeObserver = new ResizeObserver(() => this.scheduleDraw());
        this.resizeObserver.observe(hostEl);
      });
    }
    this.scheduleDraw();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['scrollRatio']) {
      this.currentScrollRatio = this.scrollRatio;
    }
    if (changes['viewportRatio']) {
      this.currentViewportRatio = this.viewportRatio;
    }
    if (changes['overview'] && (!this.overview || this.overview.total <= 0)) {
      this.tooltipVisible = false;
      this.isDragging = false;
      this.hoverY = null;
    }
    this.scheduleDraw();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    if (this.drawRafId) {
      cancelAnimationFrame(this.drawRafId);
      this.drawRafId = 0;
    }
  }

  /** 供父组件在 scroll rAF 中绕过 Angular 变更检测直接以 60fps 刷新滚动滑块位置 */
  public updateViewportMetrics(scrollRatio: number, viewportRatio: number): void {
    const clampedScroll = Math.min(1, Math.max(0, scrollRatio));
    const clampedView = Math.min(1, Math.max(0.002, viewportRatio));
    if (
      Math.abs(clampedScroll - this.currentScrollRatio) < 0.0002 &&
      Math.abs(clampedView - this.currentViewportRatio) < 0.002
    ) {
      return;
    }
    this.currentScrollRatio = clampedScroll;
    this.currentViewportRatio = clampedView;
    if (this.overview && this.overview.total > 0) {
      this.scheduleDraw();
    }
  }

  private scheduleDraw(): void {
    if (this.drawRafId) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.drawRafId = requestAnimationFrame(() => {
        this.drawRafId = 0;
        this.drawCanvas();
      });
    });
  }

  private drawCanvas(): void {
    const hostEl = this.hostRef?.nativeElement;
    const canvas = this.canvasRef?.nativeElement;
    if (!hostEl || !canvas) {
      return;
    }
    const ov = this.overview;
    if (!ov || ov.total <= 0) {
      // 未激活搜索时将 canvas 尺寸收回 1x1，彻底释放 Retina 离屏显存
      if (canvas.width !== 1 || canvas.height !== 1) {
        canvas.width = 1;
        canvas.height = 1;
      }
      return;
    }

    const w = hostEl.clientWidth;
    const h = hostEl.clientHeight;
    if (w <= 0 || h <= 0) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. 关键字匹配热力 / 刻度标记（留出上下 12px 安全边距，避免被 macOS 窗口圆角裁切）
    const padY = 12;
    const thumbPadY = 8;
    const bins = ov.bins;
    const binCount = bins.length;
    let nonEmpty = 0;
    for (let i = 0; i < binCount; i++) {
      if (bins[i] > 0) {
        nonEmpty++;
      }
    }
    const isDense = nonEmpty > 120;
    const maxLog = Math.log1p(Math.max(1, ov.maxBinCount));
    const usableH = Math.max(4, h - padY * 2);
    const barH = isDense ? Math.max(1.5, usableH / binCount) : 3;
    const barW = isDense ? Math.max(5, w - 8) : Math.max(8, w - 4);
    const barX = (w - barW) * 0.5;

    for (let i = 0; i < binCount; i++) {
      const c = bins[i];
      if (c === 0) {
        continue;
      }
      const norm = Math.log1p(c) / maxLog;
      const alpha = isDense ? 0.24 + 0.36 * norm : 0.84 + 0.16 * norm;
      const y = padY + (i / binCount) * usableH;
      ctx.fillStyle = isDense
        ? `rgba(255, 174, 53, ${alpha.toFixed(3)})`
        : `rgba(255, 184, 77, ${alpha.toFixed(3)})`;
      ctx.fillRect(barX, Math.round(y), barW, barH);
    }

    // 2. 半透明滚动视口滑块叠在背景刻度之上（VS Code 原生层级，密集命中下依然清晰可读）
    const thumbRangeH = Math.max(28, h - thumbPadY * 2);
    const thumbH = Math.max(28, Math.min(thumbRangeH * 0.45, Math.round(this.currentViewportRatio * thumbRangeH)));
    const thumbY = thumbPadY + Math.round(this.currentScrollRatio * Math.max(0, thumbRangeH - thumbH));
    ctx.fillStyle = this.isDragging
      ? 'rgba(203, 213, 225, 0.38)'
      : this.isHovered
        ? 'rgba(148, 163, 184, 0.30)'
        : 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(1, thumbY, w - 2, thumbH);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
    ctx.fillRect(1, thumbY, w - 2, 1);
    ctx.fillRect(1, thumbY + thumbH - 1, w - 2, 1);

    // 3. 当前命中高亮条（最顶层发光橙金标记，安全避开窗口圆角，在稀疏或 5 万命中里均一眼定位）
    const activeY = Math.max(padY, Math.min(h - padY - 3, Math.round(padY + ov.activeRatio * usableH)));
    ctx.fillStyle = 'rgba(255, 174, 53, 0.56)';
    ctx.fillRect(0, Math.max(0, activeY - 2), w, 7);
    ctx.fillStyle = '#FFF0C2';
    ctx.fillRect(1, activeY, w - 2, 3);
    ctx.fillStyle = '#FFAE35';
    ctx.fillRect(0, Math.max(0, activeY - 1), 2, 5);

    // 4. 悬停定位准星细线
    if (this.hoverY !== null && !this.isDragging) {
      const hy = Math.max(thumbPadY, Math.min(h - thumbPadY, Math.round(this.hoverY)));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.fillRect(0, hy, w, 1);
    }
  }

  private getPointerRatio(clientY: number): { ratio: number; localY: number; height: number } {
    const hostEl = this.hostRef?.nativeElement;
    if (!hostEl) {
      return {ratio: 0, localY: 0, height: 1};
    }
    const rect = hostEl.getBoundingClientRect();
    const h = Math.max(1, rect.height);
    const localY = Math.min(h, Math.max(0, clientY - rect.top));
    const padY = 12;
    const ratio = Math.min(1, Math.max(0, (localY - padY) / Math.max(1, h - padY * 2)));
    return {ratio, localY, height: h};
  }

  private findNearestMatchInRange(ratio: number, maxBinDelta: number): { globalIdx: number; bin: number } | null {
    const ov = this.overview;
    if (!ov || ov.total <= 0) {
      return null;
    }
    const centerBin = Math.min(SEARCH_OVERVIEW_BINS - 1, Math.max(0, Math.floor(ratio * SEARCH_OVERVIEW_BINS)));
    if (ov.binFirstGlobalIdx[centerBin] >= 0) {
      return {globalIdx: ov.binFirstGlobalIdx[centerBin], bin: centerBin};
    }
    for (let d = 1; d <= maxBinDelta; d++) {
      const up = centerBin - d;
      if (up >= 0 && ov.binFirstGlobalIdx[up] >= 0) {
        return {globalIdx: ov.binFirstGlobalIdx[up], bin: up};
      }
      const dn = centerBin + d;
      if (dn < SEARCH_OVERVIEW_BINS && ov.binFirstGlobalIdx[dn] >= 0) {
        return {globalIdx: ov.binFirstGlobalIdx[dn], bin: dn};
      }
    }
    return null;
  }

  private updateHoverTooltip(clientY: number): void {
    const ov = this.overview;
    if (!ov || ov.total <= 0) {
      this.tooltipVisible = false;
      return;
    }
    const {ratio, localY, height} = this.getPointerRatio(clientY);
    this.hoverY = localY;
    const clampedY = Math.max(16, Math.min(height - 16, Math.round(localY)));
    const pctStr = ratio <= 0.0005 ? '0%' : ratio >= 0.9995 ? '100%' : `${(ratio * 100).toFixed(1)}%`;
    const binRadius = Math.max(3, Math.ceil((8 / Math.max(1, height)) * SEARCH_OVERVIEW_BINS));
    const nearest = this.findNearestMatchInRange(ratio, binRadius);

    this.tooltipVisible = true;
    this.tooltipY = clampedY;
    if (nearest) {
      this.tooltipHasMatch = true;
      this.tooltipText = this.i18n.t('note.minimap.matchTip', {
        index: (nearest.globalIdx + 1).toLocaleString('en-US'),
        total: ov.total.toLocaleString('en-US'),
        pct: pctStr,
      });
    } else {
      this.tooltipHasMatch = false;
      this.tooltipText = this.i18n.t('note.minimap.scrubTip', {pct: pctStr});
    }
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !this.overview || this.overview.total <= 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const hostEl = this.hostRef?.nativeElement;
    this.activePointerId = event.pointerId;
    this.dragStartY = event.clientY;
    this.didDrag = false;
    this.isDragging = true;
    try {
      hostEl?.setPointerCapture(event.pointerId);
    } catch {
      // ignore if unsupported
    }
    this.updateHoverTooltip(event.clientY);
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.overview || this.overview.total <= 0) {
      return;
    }
    this.isHovered = true;
    if (this.isDragging && this.activePointerId === event.pointerId) {
      if (Math.abs(event.clientY - this.dragStartY) >= 3) {
        this.didDrag = true;
      }
      const {ratio} = this.getPointerRatio(event.clientY);
      this.currentScrollRatio = ratio;
      this.updateHoverTooltip(event.clientY);
      if (this.didDrag) {
        this.scrubToRatio.emit(ratio);
      }
      return;
    }
    this.updateHoverTooltip(event.clientY);
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.isDragging || this.activePointerId !== event.pointerId) {
      return;
    }
    const hostEl = this.hostRef?.nativeElement;
    try {
      hostEl?.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const wasDrag = this.didDrag;
    this.isDragging = false;
    this.didDrag = false;
    this.activePointerId = null;

    if (!wasDrag && this.overview && this.overview.total > 0) {
      const {ratio, height} = this.getPointerRatio(event.clientY);
      const binRadius = Math.max(4, Math.ceil((10 / Math.max(1, height)) * SEARCH_OVERVIEW_BINS));
      const nearest = this.findNearestMatchInRange(ratio, binRadius);
      if (nearest) {
        this.jumpToMatch.emit(nearest.globalIdx);
      } else {
        this.scrubToRatio.emit(ratio);
      }
    }
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  onPointerLeave(): void {
    if (this.isDragging) {
      return;
    }
    this.isHovered = false;
    this.hoverY = null;
    this.tooltipVisible = false;
    this.cdr.markForCheck();
    this.scheduleDraw();
  }
}
