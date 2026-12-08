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

export type GlassPopoverPlacement = 'right' | 'left' | 'bottom' | 'top';

export interface GlassPopoverAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

let nextPopoverUid = 1;

@Component({
  selector: 'glass-confirm-popover',
  templateUrl: './glass-confirm-popover.component.html',
  styleUrls: ['./glass-confirm-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlassConfirmPopoverComponent implements OnChanges, OnDestroy {
  @Input() open = false;
  @Input() x = 0;
  @Input() y = 0;
  @Input() anchorRect: GlassPopoverAnchorRect | null = null;
  @Input() preferredPlacement: GlassPopoverPlacement = 'right';
  @Input() title = '确认执行此操作？';
  @Input() message = '';
  @Input() confirmText = '确认';
  @Input() cancelText = '取消';
  @Input() danger = true;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('popoverRef') popoverRef?: ElementRef<HTMLElement>;
  @ViewChild('glassRef') glassRef?: ElementRef<HTMLElement>;

  public readonly shadowFilterId: string;
  public readonly innerClipId: string;

  public posX = 0;
  public posY = 0;
  public resolvedPlacement: GlassPopoverPlacement = 'right';
  public beakOffset = 28;
  public transformOrigin = 'left center';

  public svgLeft = -8;
  public svgTop = 0;
  public svgW = 228;
  public svgH = 96;
  public shapePath = '';
  public shapeReady = false;

  private readonly beakDepth = 8;
  private readonly beakHalf = 8.5;
  private readonly cornerRadius = 13.5;
  private readonly anchorGap = 4;

  private unbindListeners?: () => void;
  private resizeObserver?: ResizeObserver;
  private rafAdjust = 0;
  private lastMeasuredW = 0;
  private lastMeasuredH = 0;

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {
    const uid = nextPopoverUid++;
    this.shadowFilterId = `gcp-sh-${uid}`;
    this.innerClipId = `gcp-in-${uid}`;
  }

  ngOnChanges(changes: SimpleChanges): void {
    const geomChanged = !!(
      changes['x'] ||
      changes['y'] ||
      changes['anchorRect'] ||
      changes['preferredPlacement'] ||
      changes['title'] ||
      changes['message'] ||
      changes['confirmText'] ||
      changes['cancelText']
    );

    if (changes['open']) {
      if (this.open) {
        this.shapeReady = false;
        this.lastMeasuredW = 0;
        this.lastMeasuredH = 0;
        this.layoutPopover(220, 96);
        this.bindGlobalDismiss();
        this.schedulePreciseMeasure(true);
      } else {
        this.shapeReady = false;
        this.unbindGlobalDismiss();
      }
    } else if (this.open && geomChanged) {
      this.schedulePreciseMeasure(true);
    }
  }

  ngOnDestroy(): void {
    this.unbindGlobalDismiss();
  }

  public onConfirmClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.confirm.emit();
  }

  public onCancelClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.cancel.emit();
  }

  private getEffectiveAnchor(): GlassPopoverAnchorRect {
    if (this.anchorRect) {
      return this.anchorRect;
    }
    return {
      left: this.x,
      right: this.x,
      top: this.y,
      bottom: this.y,
      width: 0,
      height: 0,
    };
  }

  private layoutPopover(cardW: number, cardH: number): void {
    const pad = 12;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const anchor = this.getEffectiveAnchor();
    const anchorCx = anchor.left + anchor.width / 2;
    const anchorCy = anchor.top + anchor.height / 2;
    const offset = this.beakDepth + this.anchorGap;

    let placement: GlassPopoverPlacement = this.preferredPlacement;
    if (placement === 'right' && anchor.right + offset + cardW > vw - pad && anchor.left - offset - cardW >= pad) {
      placement = 'left';
    } else if (placement === 'left' && anchor.left - offset - cardW < pad && anchor.right + offset + cardW <= vw - pad) {
      placement = 'right';
    } else if (placement === 'bottom' && anchor.bottom + offset + cardH > vh - pad && anchor.top - offset - cardH >= pad) {
      placement = 'top';
    } else if (placement === 'top' && anchor.top - offset - cardH < pad && anchor.bottom + offset + cardH <= vh - pad) {
      placement = 'bottom';
    }

    const minAxisMargin = this.cornerRadius + this.beakHalf + 1;
    let nextX = 0;
    let nextY = 0;
    let beak = 28;

    if (placement === 'right') {
      nextX = Math.max(pad + this.beakDepth, Math.min(vw - cardW - pad, Math.round(anchor.right + offset)));
      const idealY = Math.round(anchorCy - Math.min(34, cardH * 0.34));
      nextY = Math.max(pad, Math.min(vh - cardH - pad, idealY));
      const minB = Math.min(minAxisMargin, cardH / 2);
      beak = Math.round(Math.max(minB, Math.min(cardH - minB, anchorCy - nextY)));
      this.transformOrigin = `-${this.beakDepth}px ${beak}px`;
    } else if (placement === 'left') {
      nextX = Math.max(pad, Math.min(vw - cardW - pad - this.beakDepth, Math.round(anchor.left - offset - cardW)));
      const idealY = Math.round(anchorCy - Math.min(34, cardH * 0.34));
      nextY = Math.max(pad, Math.min(vh - cardH - pad, idealY));
      const minB = Math.min(minAxisMargin, cardH / 2);
      beak = Math.round(Math.max(minB, Math.min(cardH - minB, anchorCy - nextY)));
      this.transformOrigin = `${cardW + this.beakDepth}px ${beak}px`;
    } else if (placement === 'bottom') {
      const idealX = Math.round(anchorCx - cardW / 2);
      nextX = Math.max(pad, Math.min(vw - cardW - pad, idealX));
      nextY = Math.max(pad + this.beakDepth, Math.min(vh - cardH - pad, Math.round(anchor.bottom + offset)));
      const minB = Math.min(minAxisMargin, cardW / 2);
      beak = Math.round(Math.max(minB, Math.min(cardW - minB, anchorCx - nextX)));
      this.transformOrigin = `${beak}px -${this.beakDepth}px`;
    } else {
      const idealX = Math.round(anchorCx - cardW / 2);
      nextX = Math.max(pad, Math.min(vw - cardW - pad, idealX));
      nextY = Math.max(pad, Math.min(vh - cardH - pad - this.beakDepth, Math.round(anchor.top - offset - cardH)));
      const minB = Math.min(minAxisMargin, cardW / 2);
      beak = Math.round(Math.max(minB, Math.min(cardW - minB, anchorCx - nextX)));
      this.transformOrigin = `${beak}px ${cardH + this.beakDepth}px`;
    }

    this.resolvedPlacement = placement;
    this.posX = nextX;
    this.posY = nextY;
    this.beakOffset = beak;
    this.updateUnifiedShape(cardW, cardH, placement, beak);
  }

  private updateUnifiedShape(W: number, H: number, placement: GlassPopoverPlacement, beak: number): void {
    const B = this.beakDepth;
    const R = this.cornerRadius;
    const half = this.beakHalf;

    let d = '';
    if (placement === 'right') {
      // Beak on left edge protruding left into [-B, 0]
      this.svgLeft = -B;
      this.svgTop = 0;
      this.svgW = W + B;
      this.svgH = H;
      const x0 = B;
      const x1 = B + W;
      const by = Math.max(R + half + 1, Math.min(H - R - half - 1, beak));
      const topJoin = by - half;
      const botJoin = by + half;
      const tipX = 0.8;
      d = [
        `M ${x0 + R} 0`,
        `L ${x1 - R} 0`,
        `A ${R} ${R} 0 0 1 ${x1} ${R}`,
        `L ${x1} ${H - R}`,
        `A ${R} ${R} 0 0 1 ${x1 - R} ${H}`,
        `L ${x0 + R} ${H}`,
        `A ${R} ${R} 0 0 1 ${x0} ${H - R}`,
        `L ${x0} ${botJoin}`,
        `C ${x0} ${botJoin - 2.6}, ${tipX + 2.4} ${by + 2.8}, ${tipX} ${by + 1.1}`,
        `Q ${tipX - 0.8} ${by}, ${tipX} ${by - 1.1}`,
        `C ${tipX + 2.4} ${by - 2.8}, ${x0} ${topJoin + 2.6}, ${x0} ${topJoin}`,
        `L ${x0} ${R}`,
        `A ${R} ${R} 0 0 1 ${x0 + R} 0`,
        'Z',
      ].join(' ');
    } else if (placement === 'left') {
      // Beak on right edge protruding right into [W, W + B]
      this.svgLeft = 0;
      this.svgTop = 0;
      this.svgW = W + B;
      this.svgH = H;
      const x0 = 0;
      const x1 = W;
      const by = Math.max(R + half + 1, Math.min(H - R - half - 1, beak));
      const topJoin = by - half;
      const botJoin = by + half;
      const tipX = W + B - 0.8;
      d = [
        `M ${x0 + R} 0`,
        `L ${x1 - R} 0`,
        `A ${R} ${R} 0 0 1 ${x1} ${R}`,
        `L ${x1} ${topJoin}`,
        `C ${x1} ${topJoin + 2.6}, ${tipX - 2.4} ${by - 2.8}, ${tipX} ${by - 1.1}`,
        `Q ${tipX + 0.8} ${by}, ${tipX} ${by + 1.1}`,
        `C ${tipX - 2.4} ${by + 2.8}, ${x1} ${botJoin - 2.6}, ${x1} ${botJoin}`,
        `L ${x1} ${H - R}`,
        `A ${R} ${R} 0 0 1 ${x1 - R} ${H}`,
        `L ${x0 + R} ${H}`,
        `A ${R} ${R} 0 0 1 ${x0} ${H - R}`,
        `L ${x0} ${R}`,
        `A ${R} ${R} 0 0 1 ${x0 + R} 0`,
        'Z',
      ].join(' ');
    } else if (placement === 'bottom') {
      // Beak on top edge protruding up into [-B, 0]
      this.svgLeft = 0;
      this.svgTop = -B;
      this.svgW = W;
      this.svgH = H + B;
      const y0 = B;
      const y1 = B + H;
      const bx = Math.max(R + half + 1, Math.min(W - R - half - 1, beak));
      const leftJoin = bx - half;
      const rightJoin = bx + half;
      const tipY = 0.8;
      d = [
        `M ${R} ${y0}`,
        `L ${leftJoin} ${y0}`,
        `C ${leftJoin + 2.6} ${y0}, ${bx - 2.8} ${tipY + 2.4}, ${bx - 1.1} ${tipY}`,
        `Q ${bx} ${tipY - 0.8}, ${bx + 1.1} ${tipY}`,
        `C ${bx + 2.8} ${tipY + 2.4}, ${rightJoin - 2.6} ${y0}, ${rightJoin} ${y0}`,
        `L ${W - R} ${y0}`,
        `A ${R} ${R} 0 0 1 ${W} ${y0 + R}`,
        `L ${W} ${y1 - R}`,
        `A ${R} ${R} 0 0 1 ${W - R} ${y1}`,
        `L ${R} ${y1}`,
        `A ${R} ${R} 0 0 1 0 ${y1 - R}`,
        `L 0 ${y0 + R}`,
        `A ${R} ${R} 0 0 1 ${R} ${y0}`,
        'Z',
      ].join(' ');
    } else {
      // placement === 'top': beak on bottom edge protruding down into [H, H + B]
      this.svgLeft = 0;
      this.svgTop = 0;
      this.svgW = W;
      this.svgH = H + B;
      const y0 = 0;
      const y1 = H;
      const bx = Math.max(R + half + 1, Math.min(W - R - half - 1, beak));
      const leftJoin = bx - half;
      const rightJoin = bx + half;
      const tipY = H + B - 0.8;
      d = [
        `M ${R} ${y0}`,
        `L ${W - R} ${y0}`,
        `A ${R} ${R} 0 0 1 ${W} ${y0 + R}`,
        `L ${W} ${y1 - R}`,
        `A ${R} ${R} 0 0 1 ${W - R} ${y1}`,
        `L ${rightJoin} ${y1}`,
        `C ${rightJoin - 2.6} ${y1}, ${bx + 2.8} ${tipY - 2.4}, ${bx + 1.1} ${tipY}`,
        `Q ${bx} ${tipY + 0.8}, ${bx - 1.1} ${tipY}`,
        `C ${bx - 2.8} ${tipY - 2.4}, ${leftJoin + 2.6} ${y1}, ${leftJoin} ${y1}`,
        `L ${R} ${y1}`,
        `A ${R} ${R} 0 0 1 0 ${y1 - R}`,
        `L 0 ${y0 + R}`,
        `A ${R} ${R} 0 0 1 ${R} ${y0}`,
        'Z',
      ].join(' ');
    }

    this.shapePath = d;
    this.applyGlassClipPath(d);
  }

  private applyGlassClipPath(d: string): void {
    const glassEl = this.glassRef?.nativeElement;
    if (!glassEl || !d) return;
    const clipVal = `path('${d}')`;
    glassEl.style.clipPath = clipVal;
    (glassEl.style as unknown as { webkitClipPath?: string }).webkitClipPath = clipVal;
  }

  private measureAndSync(force = false): void {
    const el = this.popoverRef?.nativeElement;
    if (!el || !this.open) return;
    // Use offsetWidth/offsetHeight so CSS scale(.94) pop-in animation never distorts layout size
    const w = Math.ceil(el.offsetWidth);
    const h = Math.ceil(el.offsetHeight);
    if (w <= 0 || h <= 0) return;
    if (!force && this.shapeReady && w === this.lastMeasuredW && h === this.lastMeasuredH) {
      this.applyGlassClipPath(this.shapePath);
      return;
    }
    this.lastMeasuredW = w;
    this.lastMeasuredH = h;
    this.layoutPopover(w, h);
    this.shapeReady = true;
    this.cdr.detectChanges();
    this.applyGlassClipPath(this.shapePath);
  }

  private schedulePreciseMeasure(force = false): void {
    if (this.rafAdjust) {
      cancelAnimationFrame(this.rafAdjust);
      this.rafAdjust = 0;
    }
    // Microtask runs right after Angular inserts #popoverRef, before browser paints frame 1
    Promise.resolve().then(() => {
      if (!this.open) return;
      this.zone.run(() => {
        this.measureAndSync(force);
        this.observePopoverSize();
      });
    });
    // Fallback rAF in case fonts/layout settle on next frame
    this.rafAdjust = requestAnimationFrame(() => {
      this.rafAdjust = 0;
      if (!this.open) return;
      this.zone.run(() => this.measureAndSync(false));
    });
  }

  private observePopoverSize(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    const el = this.popoverRef?.nativeElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.zone.runOutsideAngular(() => {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.open) return;
        this.zone.run(() => this.measureAndSync());
      });
      this.resizeObserver.observe(el);
    });
  }

  private bindGlobalDismiss(): void {
    this.unbindGlobalDismiss();
    this.zone.runOutsideAngular(() => {
      let armed = false;
      const armTimer = setTimeout(() => {
        armed = true;
      }, 0);

      const onMouseDown = (ev: MouseEvent) => {
        if (!armed || !this.open) return;
        const el = this.popoverRef?.nativeElement;
        const target = ev.target as Node | null;
        if (el && target && el.contains(target)) {
          return;
        }
        this.zone.run(() => this.cancel.emit());
      };

      const onKeyDown = (ev: KeyboardEvent) => {
        if (!this.open) return;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          this.zone.run(() => this.cancel.emit());
        }
      };

      window.addEventListener('mousedown', onMouseDown, true);
      window.addEventListener('keydown', onKeyDown, true);
      this.unbindListeners = () => {
        clearTimeout(armTimer);
        window.removeEventListener('mousedown', onMouseDown, true);
        window.removeEventListener('keydown', onKeyDown, true);
      };
    });
  }

  private unbindGlobalDismiss(): void {
    if (this.rafAdjust) {
      cancelAnimationFrame(this.rafAdjust);
      this.rafAdjust = 0;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.unbindListeners?.();
    this.unbindListeners = undefined;
  }
}
