import {Directive, ElementRef, Input, NgZone, OnDestroy, inject} from '@angular/core';

const DEFAULT_LIGHT_REACH = 260;
const DEFAULT_TEXT_LIGHT_REACH = 124;
const SCROLL_SETTLE_MS = 110;

@Directive({selector: '[cardSpotlightGroup]'})
export class CardSpotlightGroupDirective implements OnDestroy {
  @Input() spotlightRow?: string;
  @Input() spotlightReach = DEFAULT_LIGHT_REACH;
  @Input() spotlightTextReach = DEFAULT_TEXT_LIGHT_REACH;
  @Input() set spotlightDisabled(value: boolean) {
    this.disabled = value;
    if (value) this.clear();
  }

  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly visibleCards = new Set<HTMLElement>();
  private readonly rectCache = new Map<HTMLElement, DOMRect>();
  private readonly lastCoords = new WeakMap<HTMLElement, number>();
  private readonly events = new AbortController();
  private readonly visibility: IntersectionObserver;
  private readonly resize: ResizeObserver;

  private litCards = new Set<HTMLElement>();
  private nextLit = new Set<HTMLElement>();
  private textLitCards = new Set<HTMLElement>();
  private nextTextLit = new Set<HTMLElement>();
  private litRow: HTMLElement | null = null;

  private pointer: {x: number; y: number} | null = null;
  private lastPointerX = NaN;
  private lastPointerY = NaN;
  private frame: number | null = null;
  private scrollTimer: number | null = null;
  private rectsDirty = true;
  private scrolling = false;
  private activeScrollBound = false;
  private disabled = false;

  constructor() {
    this.visibility = this.zone.runOutsideAngular(() => new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target as HTMLElement;
        if (entry.isIntersecting && this.host.contains(card)) this.visibleCards.add(card);
        else {
          this.visibleCards.delete(card);
          this.rectCache.delete(card);
        }
      }
      this.rectsDirty = true;
      if (!this.scrolling) this.schedule();
    }, {root: this.host}));

    this.resize = this.zone.runOutsideAngular(() => {
      const options = {passive: true, signal: this.events.signal};
      this.host.addEventListener('pointerenter', this.enter, options);
      this.host.addEventListener('pointermove', this.move, options);
      this.host.addEventListener('pointerdown', this.markDirty, options);
      this.host.addEventListener('pointerleave', this.clear, options);
      this.host.addEventListener('pointercancel', this.clear, options);
      window.addEventListener('resize', this.markDirty, options);
      window.addEventListener('blur', this.clear, options);
      const resize = new ResizeObserver(this.onResize);
      resize.observe(this.host);
      return resize;
    });
  }

  observe(card: HTMLElement): void {
    this.visibility.observe(card);
    this.rectsDirty = true;
  }

  unobserve(card: HTMLElement): void {
    this.visibility.unobserve(card);
    this.visibleCards.delete(card);
    this.rectCache.delete(card);
    this.lastCoords.delete(card);
    if (this.litCards.delete(card)) card.removeAttribute('data-lit');
    if (this.textLitCards.delete(card)) card.removeAttribute('data-text-lit');
    if (this.litRow && card.contains(this.litRow)) {
      this.litRow.removeAttribute('data-row-lit');
      this.litRow = null;
    }
    this.rectsDirty = true;
    // Filtering can move the remaining cards under a stationary pointer.
    if (!this.scrolling) this.schedule();
  }

  private readonly markDirty = (): void => {
    this.rectsDirty = true;
  };

  private readonly onResize = (): void => {
    this.rectsDirty = true;
    if (!this.scrolling) this.schedule();
  };

  private readonly enter = (event: PointerEvent): void => {
    if (this.disabled || event.pointerType === 'touch') return;
    this.rectsDirty = true;
    this.attachActiveScroll();
    this.pointer = {x: event.clientX, y: event.clientY};
    if (!this.scrolling) this.schedule();
  };

  private readonly move = (event: PointerEvent): void => {
    if (this.disabled || event.pointerType === 'touch') return;
    if (!this.activeScrollBound) {
      this.rectsDirty = true;
      this.attachActiveScroll();
    }
    this.pointer = {x: event.clientX, y: event.clientY};
    if (!this.scrolling) this.schedule();
  };

  private readonly onActiveScroll = (event: Event): void => {
    const target = event.target;
    if (target !== document && target !== this.host && !(target instanceof Node && target.contains(this.host))) {
      return;
    }
    this.rectsDirty = true;
    if (!this.scrolling) {
      this.scrolling = true;
      if (this.frame !== null) {
        cancelAnimationFrame(this.frame);
        this.frame = null;
      }
      this.clearLitVisuals();
    }
    if (this.scrollTimer !== null) clearTimeout(this.scrollTimer);
    this.scrollTimer = window.setTimeout(() => {
      this.scrollTimer = null;
      this.scrolling = false;
      this.rectsDirty = true;
      if (this.pointer && !this.disabled) this.schedule();
    }, SCROLL_SETTLE_MS);
  };

  private attachActiveScroll(): void {
    if (this.activeScrollBound) return;
    this.activeScrollBound = true;
    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.onActiveScroll, {capture: true, passive: true});
    });
  }

  private detachActiveScroll(): void {
    if (!this.activeScrollBound) return;
    this.activeScrollBound = false;
    window.removeEventListener('scroll', this.onActiveScroll, {capture: true});
  }

  private readonly schedule = (): void => {
    if (!this.pointer || this.scrolling || this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (this.pointer && !this.scrolling) this.illuminate(this.pointer.x, this.pointer.y);
    });
  };

  private illuminate(x: number, y: number): void {
    if (document.documentElement.classList.contains('no-spotlight')) {
      this.clearLitVisuals();
      return;
    }
    if (!this.rectsDirty && this.lastPointerX === x && this.lastPointerY === y) return;
    this.lastPointerX = x;
    this.lastPointerY = y;

    // Batch-read visible geometry only when invalidated (scroll / resize / list change).
    if (this.rectsDirty) {
      this.rectCache.clear();
      for (const card of this.visibleCards) {
        this.rectCache.set(card, card.getBoundingClientRect());
      }
      this.rectsDirty = false;
    }

    const row = this.spotlightRow ? document.elementFromPoint(x, y)?.closest<HTMLElement>(this.spotlightRow) : null;
    const nextRow = row && this.host.contains(row) ? row : null;
    const rowRect = nextRow?.getBoundingClientRect();

    const nextLit = this.nextLit;
    const nextTextLit = this.nextTextLit;
    nextLit.clear();
    nextTextLit.clear();

    const lightSq = this.spotlightReach * this.spotlightReach;
    const textSq = this.spotlightTextReach * this.spotlightTextReach;

    for (const [card, rect] of this.rectCache) {
      const dx = Math.max(rect.left - x, x - rect.right, 0);
      const dy = Math.max(rect.top - y, y - rect.bottom, 0);
      const distSq = dx * dx + dy * dy;
      if (distSq > lightSq) continue;

      const mx2 = Math.round((x - rect.left) * 2);
      const my2 = Math.round((y - rect.top) * 2);
      const packed = (mx2 + 16384) * 65536 + (my2 + 16384);
      if (this.lastCoords.get(card) !== packed) {
        this.lastCoords.set(card, packed);
        card.style.setProperty('--mx', `${mx2 * 0.5}px`);
        card.style.setProperty('--my', `${my2 * 0.5}px`);
      }

      const state = distSq === 0 ? 'hover' : 'near';
      if (card.dataset['lit'] !== state) card.dataset['lit'] = state;
      nextLit.add(card);

      if (distSq <= textSq) {
        if (card.dataset['textLit'] !== '1') card.dataset['textLit'] = '1';
        nextTextLit.add(card);
      }
    }

    for (const card of this.litCards) {
      if (!nextLit.has(card)) {
        card.removeAttribute('data-lit');
        this.lastCoords.delete(card);
      }
    }
    for (const card of this.textLitCards) {
      if (!nextTextLit.has(card)) card.removeAttribute('data-text-lit');
    }

    // Swap pre-allocated Sets (zero GC per frame).
    this.nextLit = this.litCards;
    this.litCards = nextLit;
    this.nextTextLit = this.textLitCards;
    this.textLitCards = nextTextLit;

    if (this.litRow !== nextRow) {
      this.litRow?.removeAttribute('data-row-lit');
      nextRow?.setAttribute('data-row-lit', '1');
      this.litRow = nextRow;
    }
    if (nextRow && rowRect) {
      nextRow.style.setProperty('--rx', `${Math.round((x - rowRect.left) * 2) * 0.5}px`);
      nextRow.style.setProperty('--ry', `${Math.round((y - rowRect.top) * 2) * 0.5}px`);
    }
  }

  private clearLitVisuals(): void {
    for (const card of this.litCards) {
      card.removeAttribute('data-lit');
      this.lastCoords.delete(card);
    }
    this.litCards.clear();
    for (const card of this.textLitCards) card.removeAttribute('data-text-lit');
    this.textLitCards.clear();
    this.litRow?.removeAttribute('data-row-lit');
    this.litRow = null;
    this.lastPointerX = NaN;
    this.lastPointerY = NaN;
  }

  private readonly clear = (): void => {
    this.pointer = null;
    this.scrolling = false;
    this.rectsDirty = true;
    this.detachActiveScroll();
    if (this.scrollTimer !== null) {
      clearTimeout(this.scrollTimer);
      this.scrollTimer = null;
    }
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.clearLitVisuals();
  };

  ngOnDestroy(): void {
    this.events.abort();
    this.visibility.disconnect();
    this.resize.disconnect();
    this.clear();
    this.rectCache.clear();
    this.visibleCards.clear();
  }
}

@Directive({selector: '[spotlightCard]'})
export class SpotlightCardDirective implements OnDestroy {
  private readonly card = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly group = inject(CardSpotlightGroupDirective);

  constructor() {
    this.group.observe(this.card);
  }

  ngOnDestroy(): void {
    this.group.unobserve(this.card);
  }
}
