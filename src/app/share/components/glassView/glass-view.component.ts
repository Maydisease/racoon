import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostBinding,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  inject,
} from '@angular/core';
import {CommonModule} from '@angular/common';
import {CardSpotlightGroupDirective} from '../../directives/card-spotlight.directive';

export type GlassViewVariant = 'capsule' | 'orb' | 'card' | 'pill' | 'ghost' | 'button';
export type GlassSpotlightTone = 'normal' | 'subtle';
export type GlassButtonTone = 'default' | 'primary' | 'subtle' | 'ghost' | 'danger';
export type GlassButtonSize = 'xs' | 'sm' | 'md' | 'lg';

/**
 * Racoon 基础液态玻璃视图（三层夹心物理结构：玻璃基板 → 克制夹层光晕 → 上层内容与 1px 动态受光边框）。
 *
 * 用法示例：
 * - 独立悬浮胶囊：`<racoon-glass variant="capsule" [frosted]="true">...</racoon-glass>`
 * - 圆形玻璃按钮：`<button type="button" racoonGlass variant="orb" [interactive]="true" [active]="on">...</button>`
 * - 统一液态玻璃按钮：`<button type="button" racoonGlass variant="button" tone="primary" size="md">保存</button>`
 * - 分段选项胶囊：`<racoon-glass variant="capsule" cardSpotlightGroup><button type="button" racoonGlass variant="button" tone="ghost" size="sm" spotlightTone="subtle" [active]="sel">选项</button></racoon-glass>`
 * - 导航列表项（外层包 `cardSpotlightGroup` 自动邻近溢光）：
 *   `<button type="button" racoonGlass variant="ghost" [interactive]="true" [active]="sel" [indicator]="true">...</button>`
 *
 * 性能约束：
 * - 切勿在 `[frosted]="true"` 元素内部再嵌套 `[frosted]="true"`（WebKit/Chromium 会截断背景模糊）。
 * - 若父级存在 `cardSpotlightGroup`，自动接入群体邻近溢光；否则自动退化为单元素 rAF 探照灯。
 */
@Component({
  selector: 'racoon-glass, [racoonGlass]',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (indicator) {
      <span class="rg-indicator" aria-hidden="true"></span>
    }
    <ng-template #projected><ng-content></ng-content></ng-template>
    @if (variant === 'button') {
      <span class="rg-btn-label"><ng-container *ngTemplateOutlet="projected"></ng-container></span>
    } @else {
      <ng-container *ngTemplateOutlet="projected"></ng-container>
    }
  `,
  styleUrls: ['./glass-view.component.scss'],
})
export class GlassViewComponent implements OnInit, OnChanges, OnDestroy {
  @Input() variant: GlassViewVariant = 'card';
  @Input() tone: GlassButtonTone = 'default';
  @Input() size: GlassButtonSize = 'md';
  @Input() frosted = false;
  @Input() spotlight = true;
  @Input() spotlightTone: GlassSpotlightTone = 'normal';
  @Input() active = false;
  @Input() indicator = false;
  @Input() interactive = false;
  @Input() radius?: string;
  @Input() borderReach?: number;
  @Input() surfaceReach?: number;

  private readonly hostEl = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly group = inject(CardSpotlightGroupDirective, {optional: true, skipSelf: true});

  private observedInGroup = false;
  private standaloneAbort: AbortController | null = null;
  private activeScrollBound = false;
  private hostRect: DOMRect | null = null;
  private lastPackedCoord = NaN;
  private rafId = 0;
  private pendingPt: {x: number; y: number} | null = null;

  @HostBinding('class.rg-capsule') get isCapsule(): boolean { return this.variant === 'capsule'; }
  @HostBinding('class.rg-orb') get isOrb(): boolean { return this.variant === 'orb'; }
  @HostBinding('class.rg-card') get isCard(): boolean { return this.variant === 'card'; }
  @HostBinding('class.rg-pill') get isPill(): boolean { return this.variant === 'pill'; }
  @HostBinding('class.rg-ghost') get isGhost(): boolean { return this.variant === 'ghost'; }
  @HostBinding('class.rg-button') get isButton(): boolean { return this.variant === 'button'; }
  @HostBinding('class.rg-tone-default') get isToneDefault(): boolean { return this.variant === 'button' && this.tone === 'default'; }
  @HostBinding('class.rg-tone-primary') get isTonePrimary(): boolean { return this.variant === 'button' && this.tone === 'primary'; }
  @HostBinding('class.rg-tone-subtle') get isToneSubtle(): boolean { return this.variant === 'button' && this.tone === 'subtle'; }
  @HostBinding('class.rg-tone-ghost') get isToneGhost(): boolean { return this.variant === 'button' && this.tone === 'ghost'; }
  @HostBinding('class.rg-tone-danger') get isToneDanger(): boolean { return this.variant === 'button' && this.tone === 'danger'; }
  @HostBinding('class.rg-size-xs') get isSizeXs(): boolean { return this.variant === 'button' && this.size === 'xs'; }
  @HostBinding('class.rg-size-sm') get isSizeSm(): boolean { return this.variant === 'button' && this.size === 'sm'; }
  @HostBinding('class.rg-size-md') get isSizeMd(): boolean { return this.variant === 'button' && this.size === 'md'; }
  @HostBinding('class.rg-size-lg') get isSizeLg(): boolean { return this.variant === 'button' && this.size === 'lg'; }
  @HostBinding('class.rg-frosted') get isFrosted(): boolean { return this.frosted; }
  @HostBinding('class.rg-spotlight') get hasSpotlight(): boolean { return this.spotlight; }
  @HostBinding('class.rg-spot-subtle') get isSubtleSpot(): boolean { return this.spotlightTone === 'subtle'; }
  @HostBinding('class.rg-active') get isActive(): boolean { return this.active; }
  @HostBinding('class.rg-interactive') get isInteractive(): boolean { return this.interactive || this.variant === 'button'; }
  @HostBinding('style.border-radius') get customRadius(): string | null { return this.radius ?? null; }
  @HostBinding('style.--rg-border-reach') get borderReachCss(): string | null {
    return this.borderReach != null ? `${this.borderReach}px` : null;
  }
  @HostBinding('style.--rg-surface-reach') get surfaceReachCss(): string | null {
    return this.surfaceReach != null ? `${this.surfaceReach}px` : null;
  }

  ngOnInit(): void {
    this.syncSpotlightBinding();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['spotlight'] && !changes['spotlight'].firstChange) {
      this.syncSpotlightBinding();
    }
  }

  ngOnDestroy(): void {
    this.teardownSpotlight();
  }

  private syncSpotlightBinding(): void {
    this.teardownSpotlight();
    if (!this.spotlight) return;

    if (this.group) {
      this.group.observe(this.hostEl);
      this.observedInGroup = true;
      return;
    }

    // Standalone single-element rAF spotlight (zero Angular CD ticks, cached host rect)
    this.zone.runOutsideAngular(() => {
      const ac = new AbortController();
      this.standaloneAbort = ac;
      const opts = {passive: true, signal: ac.signal};

      const invalidateRect = (ev?: Event) => {
        if (ev) {
          const t = ev.target;
          if (t !== document && t !== this.hostEl && !(t instanceof Node && t.contains(this.hostEl))) return;
        }
        this.hostRect = null;
      };

      const onEnter = (ev: PointerEvent) => {
        if (ev.pointerType === 'touch') return;
        this.hostRect = null;
        if (!this.activeScrollBound) {
          this.activeScrollBound = true;
          window.addEventListener('scroll', invalidateRect, {capture: true, passive: true});
        }
        onMove(ev);
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerType === 'touch') return;
        this.pendingPt = {x: ev.clientX, y: ev.clientY};
        if (this.rafId) return;
        this.rafId = requestAnimationFrame(() => {
          this.rafId = 0;
          const pt = this.pendingPt;
          if (!pt) return;
          const rect = this.hostRect ?? (this.hostRect = this.hostEl.getBoundingClientRect());
          const mx2 = Math.round((pt.x - rect.left) * 2);
          const my2 = Math.round((pt.y - rect.top) * 2);
          const packed = (mx2 + 16384) * 65536 + (my2 + 16384);
          if (this.lastPackedCoord !== packed) {
            this.lastPackedCoord = packed;
            this.hostEl.style.setProperty('--mx', `${mx2 * 0.5}px`);
            this.hostEl.style.setProperty('--my', `${my2 * 0.5}px`);
          }
          if (this.hostEl.dataset['lit'] !== 'hover') {
            this.hostEl.dataset['lit'] = 'hover';
          }
          if (this.hostEl.dataset['textLit'] !== '1') {
            this.hostEl.dataset['textLit'] = '1';
          }
        });
      };

      const onLeave = () => {
        this.pendingPt = null;
        this.hostRect = null;
        this.lastPackedCoord = NaN;
        if (this.activeScrollBound) {
          this.activeScrollBound = false;
          window.removeEventListener('scroll', invalidateRect, {capture: true});
        }
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
        this.hostEl.removeAttribute('data-lit');
        this.hostEl.removeAttribute('data-text-lit');
      };

      this.hostEl.addEventListener('pointerenter', onEnter, opts);
      this.hostEl.addEventListener('pointermove', onMove, opts);
      this.hostEl.addEventListener('pointerleave', onLeave, opts);
      this.hostEl.addEventListener('pointercancel', onLeave, opts);
      window.addEventListener('resize', () => { this.hostRect = null; }, opts);
      window.addEventListener('blur', onLeave, opts);
      ac.signal.addEventListener('abort', () => {
        if (this.activeScrollBound) {
          this.activeScrollBound = false;
          window.removeEventListener('scroll', invalidateRect, {capture: true});
        }
      }, {once: true});
    });
  }

  private teardownSpotlight(): void {
    if (this.observedInGroup && this.group) {
      this.group.unobserve(this.hostEl);
      this.observedInGroup = false;
    }
    if (this.standaloneAbort) {
      this.standaloneAbort.abort();
      this.standaloneAbort = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.pendingPt = null;
    this.hostRect = null;
    this.lastPackedCoord = NaN;
    this.hostEl.removeAttribute('data-lit');
    this.hostEl.removeAttribute('data-text-lit');
  }
}
