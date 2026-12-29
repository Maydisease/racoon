import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from '@angular/core';

@Component({
  selector: 'racoon-news-scrollbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #railRef
      class="nr-scroll-rail"
      aria-hidden="true"
      (pointerdown)="onTrackPointerDown($event)"
    >
      <div class="nr-scroll-track"></div>
      <div
        #thumbRef
        class="nr-scroll-thumb"
        (pointerdown)="onThumbPointerDown($event)"
      >
        <span class="nr-scroll-thumb-core"></span>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 0;
        width: 20px;
        z-index: 18;
        pointer-events: none;
        display: block;
      }

      /* 右侧贴边报纸朱砂印泥书签滚动条（呼应左侧朱红印章与丝线，贯穿整张纸面） */
      .nr-scroll-rail {
        position: relative;
        width: 100%;
        height: 100%;
        opacity: 0;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 0.22s ease;
      }

      .nr-scroll-rail.is-overflowing {
        opacity: 1;
        pointer-events: auto;
      }

      .nr-scroll-rail:hover .nr-scroll-track,
      .nr-scroll-rail.is-scrolling .nr-scroll-track,
      .nr-scroll-rail.is-dragging .nr-scroll-track {
        opacity: 0.95;
      }

      .nr-scroll-rail:hover .nr-scroll-thumb,
      .nr-scroll-rail.is-scrolling .nr-scroll-thumb,
      .nr-scroll-rail.is-dragging .nr-scroll-thumb {
        opacity: 1;
      }

      .nr-scroll-rail:hover .nr-scroll-thumb-core,
      .nr-scroll-rail.is-scrolling .nr-scroll-thumb-core,
      .nr-scroll-rail.is-dragging .nr-scroll-thumb-core {
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--ribbon-red, #942a2b) 88%, #fff 12%) 0%,
          var(--ribbon-red, #942a2b) 52%,
          color-mix(in srgb, var(--ribbon-red, #942a2b) 82%, #000 18%) 100%
        );
      }

      .nr-scroll-track {
        position: absolute;
        top: 10px;
        bottom: 10px;
        right: 7px;
        width: 2px;
        background: linear-gradient(
          180deg,
          transparent 0%,
          rgba(130, 118, 102, 0.24) 4%,
          rgba(130, 118, 102, 0.24) 96%,
          transparent 100%
        );
        opacity: 0.72;
        pointer-events: none;
        transition: opacity 0.2s ease;
      }

      .nr-scroll-track::before,
      .nr-scroll-track::after {
        content: "";
        position: absolute;
        left: -1px;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: color-mix(in srgb, var(--ribbon-red, #942a2b) 48%, transparent);
      }

      .nr-scroll-track::before {
        top: 2px;
      }

      .nr-scroll-track::after {
        bottom: 2px;
      }

      .nr-scroll-thumb {
        position: absolute;
        top: 0;
        right: 0;
        width: 16px;
        height: 64px;
        padding: 0 4px;
        box-sizing: border-box;
        border: none;
        background: transparent;
        mix-blend-mode: multiply;
        opacity: 0.8;
        cursor: grab;
        will-change: transform;
        transition: opacity 0.18s ease;
      }

      :host-context([data-scheme="dark"]) .nr-scroll-thumb {
        mix-blend-mode: normal;
        opacity: 0.86;
      }

      .nr-scroll-thumb:active {
        cursor: grabbing;
      }

      .nr-scroll-thumb-core {
        position: relative;
        display: block;
        width: 100%;
        height: 100%;
        border-radius: 2px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--ribbon-red, #942a2b) 90%, #fff 10%) 0%,
          var(--ribbon-red, #942a2b) 55%,
          color-mix(in srgb, var(--ribbon-red, #942a2b) 86%, #000 14%) 100%
        );
      }

      /* 呼应左侧书签吊坠的微小穿线孔眼 */
      .nr-scroll-thumb-core::before {
        content: "";
        position: absolute;
        top: 5px;
        left: 50%;
        width: 3px;
        height: 3px;
        margin-left: -1.5px;
        border-radius: 50%;
        background: var(--paper-bg, #f7f5ed);
        opacity: 0.9;
      }

      /* 呼应传统印章底边细线刻痕 */
      .nr-scroll-thumb-core::after {
        content: "";
        position: absolute;
        bottom: 5px;
        left: 1.5px;
        right: 1.5px;
        height: 1px;
        background: rgba(247, 245, 237, 0.48);
      }
    `,
  ],
})
export class NewsScrollbarComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly PAD_Y = 12;

  @Input() scrollContainer: HTMLElement | null = null;
  @Input() contentElement: HTMLElement | null = null;

  @ViewChild('railRef', { static: true }) railRef!: ElementRef<HTMLElement>;
  @ViewChild('thumbRef', { static: true }) thumbRef!: ElementRef<HTMLElement>;

  private viewReady = false;
  private rafId = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private unlistenScroll: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private cleanupDrag: (() => void) | null = null;
  private isDragging = false;
  private dragStartY = 0;
  private dragStartScrollTop = 0;
  private dragMaxScroll = 0;
  private dragMaxThumbTop = 0;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.bind();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) return;
    if (changes['scrollContainer'] || changes['contentElement']) {
      this.bind();
    }
  }

  ngOnDestroy(): void {
    this.unbind();
  }

  sync(): void {
    if (!this.viewReady) return;
    this.syncThumb();
  }

  scheduleSync(): void {
    if (!this.viewReady || this.rafId) return;
    this.zone.runOutsideAngular(() => {
      if (this.rafId) return;
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        this.syncThumb();
      });
    });
  }

  onTrackPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    const scrollEl = this.scrollContainer;
    const railEl = this.railRef?.nativeElement;
    const thumbEl = this.thumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;
    if (ev.target === thumbEl || thumbEl.contains(ev.target as Node)) return;

    ev.preventDefault();
    ev.stopPropagation();
    const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
    if (maxScroll <= 0) return;

    const railRect = railEl.getBoundingClientRect();
    const thumbH = thumbEl.getBoundingClientRect().height || 56;
    const usableH = Math.max(1, railRect.height - this.PAD_Y * 2 - thumbH);
    const clickY = ev.clientY - railRect.top - this.PAD_Y - thumbH * 0.5;
    const ratio = Math.max(0, Math.min(1, clickY / usableH));
    scrollEl.scrollTo({ top: Math.round(ratio * maxScroll), behavior: 'smooth' });
  }

  onThumbPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    const scrollEl = this.scrollContainer;
    const railEl = this.railRef?.nativeElement;
    const thumbEl = this.thumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;

    const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
    if (maxScroll <= 0) return;

    ev.preventDefault();
    ev.stopPropagation();

    if (this.cleanupDrag) {
      this.cleanupDrag();
    }

    const thumbH = thumbEl.getBoundingClientRect().height || 56;
    this.isDragging = true;
    this.dragStartY = ev.clientY;
    this.dragStartScrollTop = scrollEl.scrollTop;
    this.dragMaxScroll = maxScroll;
    this.dragMaxThumbTop = Math.max(1, railEl.clientHeight - this.PAD_Y * 2 - thumbH);

    railEl.classList.add('is-dragging');
    try {
      thumbEl.setPointerCapture(ev.pointerId);
    } catch {
      // ignore
    }

    this.zone.runOutsideAngular(() => {
      const onMove = (moveEv: PointerEvent) => {
        if (!this.isDragging) return;
        const dy = moveEv.clientY - this.dragStartY;
        const nextTop = this.dragStartScrollTop + (dy / this.dragMaxThumbTop) * this.dragMaxScroll;
        scrollEl.scrollTop = Math.max(0, Math.min(this.dragMaxScroll, nextTop));
      };
      const finishDrag = (upEv?: PointerEvent) => {
        this.isDragging = false;
        railEl.classList.remove('is-dragging');
        if (upEv) {
          try {
            thumbEl.releasePointerCapture(upEv.pointerId);
          } catch {
            // ignore
          }
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        this.cleanupDrag = null;
      };
      const onUp = (upEv: PointerEvent) => finishDrag(upEv);
      this.cleanupDrag = () => finishDrag();

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  private bind(): void {
    this.unbind();
    const scrollEl = this.scrollContainer;
    if (!scrollEl) return;

    this.zone.runOutsideAngular(() => {
      const onScroll = () => {
        const railEl = this.railRef?.nativeElement;
        if (railEl) {
          railEl.classList.add('is-scrolling');
          if (this.idleTimer) clearTimeout(this.idleTimer);
          this.idleTimer = setTimeout(() => {
            railEl.classList.remove('is-scrolling');
          }, 720);
        }
        this.scheduleSync();
      };
      scrollEl.addEventListener('scroll', onScroll, { passive: true });
      this.unlistenScroll = () => {
        scrollEl.removeEventListener('scroll', onScroll);
      };

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.scheduleSync());
        const observed = new Set<Element>([scrollEl]);
        if (this.contentElement) {
          observed.add(this.contentElement);
        }
        for (let i = 0; i < scrollEl.children.length; i++) {
          observed.add(scrollEl.children[i]);
        }
        observed.forEach((el) => ro.observe(el));
        this.resizeObserver = ro;
      }

      this.scheduleSync();
    });
  }

  private unbind(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.unlistenScroll) {
      this.unlistenScroll();
      this.unlistenScroll = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.cleanupDrag) {
      this.cleanupDrag();
    }
    this.isDragging = false;
  }

  private syncThumb(): void {
    const scrollEl = this.scrollContainer;
    const railEl = this.railRef?.nativeElement;
    const thumbEl = this.thumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;

    const clientH = scrollEl.clientHeight;
    const scrollH = scrollEl.scrollHeight;
    const maxScroll = scrollH - clientH;
    if (clientH <= 0 || maxScroll <= 2) {
      railEl.classList.remove('is-overflowing');
      return;
    }

    railEl.classList.add('is-overflowing');
    const usableH = Math.max(48, railEl.clientHeight - this.PAD_Y * 2);
    const thumbH = Math.round(
      Math.max(52, Math.min(144, usableH * 0.24, (clientH / scrollH) * usableH)),
    );
    const maxThumbTop = Math.max(1, usableH - thumbH);
    const ratio = Math.max(0, Math.min(1, scrollEl.scrollTop / maxScroll));
    const thumbTop = Math.round(this.PAD_Y + ratio * maxThumbTop);

    thumbEl.style.height = `${thumbH}px`;
    thumbEl.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
  }
}
