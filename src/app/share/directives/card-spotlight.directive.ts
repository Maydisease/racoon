import {Directive, ElementRef, Input, NgZone, OnDestroy, inject} from '@angular/core';

const LIGHT_REACH = 260;

@Directive({selector: '[cardSpotlightGroup]'})
export class CardSpotlightGroupDirective implements OnDestroy {
  @Input() spotlightRow?: string;
  @Input() set spotlightDisabled(value: boolean) {
    this.disabled = value;
    if (value) this.clear();
  }

  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly visibleCards = new Set<HTMLElement>();
  private readonly events = new AbortController();
  private readonly visibility: IntersectionObserver;
  private readonly resize: ResizeObserver;
  private litCards = new Set<HTMLElement>();
  private litRow: HTMLElement | null = null;
  private pointer: {x: number; y: number} | null = null;
  private frame: number | null = null;
  private disabled = false;

  constructor(zone: NgZone) {
    this.visibility = zone.runOutsideAngular(() => new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target as HTMLElement;
        if (entry.isIntersecting && this.host.contains(card)) this.visibleCards.add(card);
        else this.visibleCards.delete(card);
      }
      this.schedule();
    }, {root: this.host}));

    this.resize = zone.runOutsideAngular(() => {
      const options = {passive: true, signal: this.events.signal};
      this.host.addEventListener('pointerenter', this.move, options);
      this.host.addEventListener('pointermove', this.move, options);
      this.host.addEventListener('pointerleave', this.clear, options);
      this.host.addEventListener('pointercancel', this.clear, options);
      this.host.addEventListener('scroll', this.schedule, options);
      window.addEventListener('blur', this.clear, options);
      const resize = new ResizeObserver(this.schedule);
      resize.observe(this.host);
      return resize;
    });
  }

  observe(card: HTMLElement): void {
    this.visibility.observe(card);
  }

  unobserve(card: HTMLElement): void {
    this.visibility.unobserve(card);
    this.visibleCards.delete(card);
    if (this.litCards.delete(card)) card.removeAttribute('data-lit');
    if (this.litRow && card.contains(this.litRow)) {
      this.litRow.removeAttribute('data-row-lit');
      this.litRow = null;
    }
    // Filtering can move the remaining cards under a stationary pointer.
    this.schedule();
  }

  private readonly move = (event: PointerEvent): void => {
    if (this.disabled || event.pointerType === 'touch') return;
    this.pointer = {x: event.clientX, y: event.clientY};
    this.schedule();
  };

  private readonly schedule = (): void => {
    if (!this.pointer || this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (this.pointer) this.illuminate(this.pointer.x, this.pointer.y);
    });
  };

  private illuminate(x: number, y: number): void {
    // Read the visible geometry together before changing any card styles.
    const bounds = Array.from(this.visibleCards, card => ({card, rect: card.getBoundingClientRect()}));
    const row = this.spotlightRow ? document.elementFromPoint(x, y)?.closest<HTMLElement>(this.spotlightRow) : null;
    const nextRow = row && this.host.contains(row) ? row : null;
    const rowRect = nextRow?.getBoundingClientRect();
    const nextLit = new Set<HTMLElement>();

    for (const {card, rect} of bounds) {
      const dx = Math.max(rect.left - x, x - rect.right, 0);
      const dy = Math.max(rect.top - y, y - rect.bottom, 0);
      if (dx * dx + dy * dy > LIGHT_REACH * LIGHT_REACH) continue;
      card.style.setProperty('--mx', `${(x - rect.left).toFixed(1)}px`);
      card.style.setProperty('--my', `${(y - rect.top).toFixed(1)}px`);
      const state = dx === 0 && dy === 0 ? 'hover' : 'near';
      if (card.dataset['lit'] !== state) card.dataset['lit'] = state;
      nextLit.add(card);
    }
    for (const card of this.litCards) {
      if (!nextLit.has(card)) card.removeAttribute('data-lit');
    }
    this.litCards = nextLit;

    if (this.litRow !== nextRow) {
      this.litRow?.removeAttribute('data-row-lit');
      nextRow?.setAttribute('data-row-lit', '1');
      this.litRow = nextRow;
    }
    if (nextRow && rowRect) {
      nextRow.style.setProperty('--rx', `${(x - rowRect.left).toFixed(1)}px`);
      nextRow.style.setProperty('--ry', `${(y - rowRect.top).toFixed(1)}px`);
    }
  }

  private readonly clear = (): void => {
    this.pointer = null;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    for (const card of this.litCards) card.removeAttribute('data-lit');
    this.litCards.clear();
    this.litRow?.removeAttribute('data-row-lit');
    this.litRow = null;
  };

  ngOnDestroy(): void {
    this.events.abort();
    this.visibility.disconnect();
    this.resize.disconnect();
    this.clear();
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
