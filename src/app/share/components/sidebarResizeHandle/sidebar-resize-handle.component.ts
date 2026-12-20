import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {ResizableSidebarModule, SidebarLayoutService} from '../../services/sidebar-layout.service';

const PROXIMITY_REACH = 136;

/**
 * 60fps 侧边栏拖拽调宽 & 过窄自动吸附收缩手柄（全程脱离 Angular CD + 纯 GPU 合成器光影）。
 *
 * 光学反馈（与笔记列表卡片 1px 切面光影同源，0 渐变重绘）：
 * - 鼠标靠近分隔线 ±136px 内（无论来自左侧栏或右侧正文）：1px 竖线在光标 Y 坐标附近局部亮起并向两端平滑衰减。
 * - 向左侧栏墙壁扩散光晕（srh-wall-wash）+ 贴近液态粘附弯月面（srh-meniscus）：仅向左侧扩散，越贴近线越收拢并粘附在墙壁边缘。
 * - 全程仅更新固定尺寸图层的 GPU `transform` + `opacity`，远离或静息时 0 rAF / 0 CPU。
 *
 * 拖拽手感：
 * - 正常区间 [minWidth, maxWidth]：1:1 跟手写入目标元素 CSS 变量 `--sb-w`。
 * - 阻尼缓冲区间 (collapseThreshold, minWidth)：橡皮筋阻力，松手平滑回弹至 minWidth。
 * - 吸附收起区间 <= collapseThreshold：触发 `data-collapse-armed="1"` 与左导航栏下推预览，松手自动收起。
 * - 双击分隔线：平滑恢复该模块默认宽度。
 */
@Component({
  selector: 'sidebar-resize-handle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #glowRail class="srh-glow-rail" aria-hidden="true">
      <span #wallWash class="srh-wall-wash"></span>
      <span #meniscus class="srh-meniscus"></span>
    </div>
    <div #lineRail class="srh-line-rail" aria-hidden="true">
      <span #lineBeam class="srh-line-beam"></span>
      <span class="srh-line-armed"></span>
    </div>
  `,
  styles: [`
    :host {
      position: absolute;
      top: 0;
      right: -4px;
      bottom: 0;
      width: 9px;
      z-index: 32;
      cursor: col-resize;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      overflow: visible;
    }

    :host(.is-hidden) {
      pointer-events: none;
      opacity: 0;
    }

    /* 仅向左侧栏墙壁扩散的光晕裁剪槽（right: 5px 紧贴 1px 边线左侧，绝不向右溢出正文） */
    .srh-glow-rail {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 5px;
      width: 62px;
      overflow: hidden;
      pointer-events: none;
      contain: layout style;
      opacity: 0;
      transition: opacity .22s ease;
    }

    /* 1px 竖向切面受光裁剪槽 */
    .srh-line-rail {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 4px;
      width: 2px;
      overflow: hidden;
      pointer-events: none;
      contain: layout style;
      opacity: 0;
      transition: opacity .22s ease;
    }

    :host([data-prox-lit="1"]) .srh-glow-rail,
    :host([data-prox-lit="1"]) .srh-line-rail,
    :host([data-dragging="1"]) .srh-glow-rail,
    :host([data-dragging="1"]) .srh-line-rail {
      opacity: 1;
      transition: opacity .12s ease;
    }

    /* 底层：柔和宽域向左墙壁漫散射光晕（预渲染固定尺寸，纯 GPU transform/opacity） */
    .srh-wall-wash {
      position: absolute;
      top: -148px;
      right: 0;
      width: 62px;
      height: 296px;
      transform-origin: 100% 50%;
      will-change: transform, opacity;
      opacity: 0;
      transform: translate3d(0, -999px, 0) scale(.5, .75);
      background: radial-gradient(
        ellipse 100% 50% at 100% 50%,
        rgba(var(--rc-dim-rgb, 214, 232, 255), .145) 0%,
        rgba(176, 206, 248, .068) 36%,
        rgba(138, 174, 226, .020) 68%,
        transparent 100%
      );
    }

    /* 近壁粘附层：越贴近线越收拢亮起，形成液态光晕吸附在墙壁边缘的张力感 */
    .srh-meniscus {
      position: absolute;
      top: -90px;
      right: 0;
      width: 20px;
      height: 180px;
      transform-origin: 100% 50%;
      will-change: transform, opacity;
      opacity: 0;
      transform: translate3d(0, -999px, 0) scale(.3, .5);
      background: radial-gradient(
        ellipse 100% 50% at 100% 50%,
        rgba(var(--rc-dim-rgb, 255, 252, 246), .28) 0%,
        rgba(var(--rc-dim-rgb, 202, 224, 255), .125) 40%,
        rgba(156, 192, 244, .028) 76%,
        transparent 100%
      );
    }

    /* 1px 局部受光边线：围绕光标 Y 坐标亮起并向两端平滑衰减 */
    .srh-line-beam {
      position: absolute;
      top: -135px;
      left: 0;
      width: 1.5px;
      height: 270px;
      transform-origin: 50% 50%;
      will-change: transform, opacity;
      opacity: 0;
      transform: translate3d(0, -999px, 0) scaleY(.65);
      background: linear-gradient(
        180deg,
        transparent 0%,
        rgba(176, 204, 244, .12) 16%,
        rgba(var(--rc-dim-rgb, 214, 232, 255), .44) 36%,
        rgba(255, 252, 245, .86) 50%,
        rgba(var(--rc-dim-rgb, 214, 232, 255), .44) 64%,
        rgba(176, 204, 244, .12) 84%,
        transparent 100%
      );
    }

    /* 拖过收起阈值时的松手吸附提示线 */
    .srh-line-armed {
      position: absolute;
      inset: 0;
      width: 2px;
      border-radius: 999px;
      opacity: 0;
      background: linear-gradient(
        180deg,
        rgba(125, 211, 252, .32) 0%,
        rgba(125, 211, 252, .88) 50%,
        rgba(125, 211, 252, .32) 100%
      );
      box-shadow: 0 0 10px rgba(56, 189, 248, .5);
      transition: opacity .16s ease;
    }

    :host([data-collapse-armed="1"]) .srh-line-armed {
      opacity: 1;
    }
  `],
})
export class SidebarResizeHandleComponent implements OnInit, OnDestroy {
  @Input({required: true}) module!: ResizableSidebarModule;
  @Input({required: true}) targetEl!: HTMLElement;

  @ViewChild('wallWash', {static: true}) private wallWashRef!: ElementRef<HTMLElement>;
  @ViewChild('meniscus', {static: true}) private meniscusRef!: ElementRef<HTMLElement>;
  @ViewChild('lineBeam', {static: true}) private lineBeamRef!: ElementRef<HTMLElement>;

  private readonly hostEl = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly sidebarLayout = inject(SidebarLayoutService);

  private readonly abort = new AbortController();
  private resizeObserver?: ResizeObserver;
  private collapsedSub?: Subscription;

  // Drag state
  private dragRafId = 0;
  private activePointerId: number | null = null;
  private startX = 0;
  private startWidth = 0;
  private latestClientX = 0;
  private latestClientY = 0;
  private armed = false;

  // Proximity optical state (cached geometry, zero layout reads during mouse move)
  private proxRafId = 0;
  private metricsDirty = true;
  private lineX = 0;
  private lineTop = 0;
  private lineHeight = 0;
  private pendingProxX = 0;
  private pendingProxY = 0;
  private isProxLit = false;
  private lastAppliedX = NaN;
  private lastAppliedY = NaN;
  private settleMetricsTimer: number | null = null;

  ngOnInit(): void {
    this.applySavedWidth();

    this.collapsedSub = this.sidebarLayout.collapsed$.subscribe((collapsed) => {
      this.metricsDirty = true;
      if (collapsed) {
        this.clearProximityLight();
      } else {
        this.scheduleMetricsRefreshAfterTransition();
      }
    });

    this.zone.runOutsideAngular(() => {
      const sig = this.abort.signal;
      this.hostEl.addEventListener('pointerdown', this.onPointerDown, {signal: sig});
      this.hostEl.addEventListener('dblclick', this.onDoubleClick, {signal: sig});
      window.addEventListener('pointermove', this.onGlobalPointerMove, {passive: true, signal: sig});
      window.addEventListener('resize', this.markMetricsDirty, {passive: true, signal: sig});
      window.addEventListener('blur', this.onGlobalPointerLeave, {passive: true, signal: sig});
      document.documentElement.addEventListener('mouseleave', this.onGlobalPointerLeave, {passive: true, signal: sig});

      if (this.targetEl && typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          this.metricsDirty = true;
        });
        this.resizeObserver.observe(this.targetEl);
      }
    });
  }

  ngOnDestroy(): void {
    this.abort.abort();
    this.collapsedSub?.unsubscribe();
    this.resizeObserver?.disconnect();
    if (this.settleMetricsTimer !== null) {
      clearTimeout(this.settleMetricsTimer);
      this.settleMetricsTimer = null;
    }
    if (this.proxRafId) {
      cancelAnimationFrame(this.proxRafId);
      this.proxRafId = 0;
    }
    this.cleanupDrag(false);
  }

  private applySavedWidth(): void {
    if (!this.targetEl || !this.module) return;
    const w = this.sidebarLayout.getWidth(this.module);
    this.targetEl.style.setProperty('--sb-w', `${w}px`);
    this.targetEl.style.setProperty('--sb-inner-w', `${w}px`);
    this.targetEl.style.setProperty('--sb-slide-x', '0px');
    this.metricsDirty = true;
  }

  private readonly markMetricsDirty = (): void => {
    this.metricsDirty = true;
  };

  private scheduleMetricsRefreshAfterTransition(): void {
    if (this.settleMetricsTimer !== null) clearTimeout(this.settleMetricsTimer);
    this.settleMetricsTimer = window.setTimeout(() => {
      this.settleMetricsTimer = null;
      this.metricsDirty = true;
    }, 300);
  }

  private ensureMetrics(): void {
    if (!this.metricsDirty) return;
    const r = this.hostEl.getBoundingClientRect();
    this.lineX = r.left + r.width * 0.5;
    this.lineTop = r.top;
    this.lineHeight = r.height;
    this.metricsDirty = false;
  }

  private readonly onGlobalPointerMove = (ev: PointerEvent): void => {
    if (ev.pointerType === 'touch' || this.activePointerId !== null) return;
    if (this.sidebarLayout.isCollapsed) {
      if (this.isProxLit) this.clearProximityLight();
      return;
    }
    this.ensureMetrics();
    if (this.lineHeight <= 0) return;

    const dx = Math.abs(ev.clientX - this.lineX);
    const inY = ev.clientY >= this.lineTop - 64 && ev.clientY <= this.lineTop + this.lineHeight + 64;
    if (dx > PROXIMITY_REACH || !inY) {
      if (this.isProxLit) this.clearProximityLight();
      return;
    }

    this.pendingProxX = ev.clientX;
    this.pendingProxY = ev.clientY;
    if (this.proxRafId) return;
    this.proxRafId = requestAnimationFrame(this.applyProximityFrame);
  };

  private readonly onGlobalPointerLeave = (): void => {
    if (this.activePointerId !== null) return;
    this.clearProximityLight();
  };

  private readonly applyProximityFrame = (): void => {
    this.proxRafId = 0;
    if (this.activePointerId !== null || this.sidebarLayout.isCollapsed) return;

    const x = this.pendingProxX;
    const y = this.pendingProxY;
    if (Math.abs(x - this.lastAppliedX) < 0.4 && Math.abs(y - this.lastAppliedY) < 0.4 && this.isProxLit) {
      return;
    }
    this.lastAppliedX = x;
    this.lastAppliedY = y;

    const dx = Math.abs(x - this.lineX);
    if (dx > PROXIMITY_REACH) {
      this.clearProximityLight();
      return;
    }

    const prox = Math.max(0, Math.min(1, 1 - dx / PROXIMITY_REACH));
    const localY = Math.max(0, Math.min(this.lineHeight, y - this.lineTop));
    this.renderOpticalLayers(localY, prox, false);
  };

  private renderOpticalLayers(localY: number, prox: number, dragging: boolean): void {
    const qy = Math.round(localY * 2) * 0.5;
    const boost = dragging ? 1.08 : 1.0;

    // 1. 1px 局部受光边线（向两端平滑衰减）
    const lineOp = Math.min(1, Math.pow(prox, 1.5) * 0.96 * boost);
    const lineSy = 0.58 + 0.46 * prox + (dragging ? 0.08 : 0);

    // 2. 向左侧栏墙壁柔和漫散射光晕（随靠近逐渐舒展变亮）
    const washOp = Math.min(1, Math.pow(prox, 1.8) * 0.92 * boost);
    const washSx = 0.42 + 0.60 * Math.pow(prox, 0.85);
    const washSy = 0.70 + 0.34 * prox;

    // 3. 贴壁液态粘附弯月面（prox^2.8 在临近墙壁 ~35px 内迅速凝聚粘附）
    const adhere = Math.pow(prox, 2.8);
    const menOp = Math.min(1, adhere * 1.0 * boost);
    const menSx = 0.26 + 0.78 * Math.pow(prox, 1.55);
    const menSy = 0.46 + 0.66 * Math.pow(prox, 1.15);

    const washEl = this.wallWashRef.nativeElement;
    const menEl = this.meniscusRef.nativeElement;
    const beamEl = this.lineBeamRef.nativeElement;

    washEl.style.opacity = washOp.toFixed(3);
    washEl.style.transform = `translate3d(0,${qy}px,0) scale(${washSx.toFixed(3)},${washSy.toFixed(3)})`;

    menEl.style.opacity = menOp.toFixed(3);
    menEl.style.transform = `translate3d(0,${qy}px,0) scale(${menSx.toFixed(3)},${menSy.toFixed(3)})`;

    beamEl.style.opacity = lineOp.toFixed(3);
    beamEl.style.transform = `translate3d(0,${qy}px,0) scaleY(${lineSy.toFixed(3)})`;

    if (!this.isProxLit) {
      this.isProxLit = true;
      this.hostEl.dataset['proxLit'] = '1';
    }
  }

  private clearProximityLight(): void {
    if (this.proxRafId) {
      cancelAnimationFrame(this.proxRafId);
      this.proxRafId = 0;
    }
    this.lastAppliedX = NaN;
    this.lastAppliedY = NaN;
    if (!this.isProxLit) return;
    this.isProxLit = false;
    this.hostEl.removeAttribute('data-prox-lit');
  }

  private readonly onDoubleClick = (ev: MouseEvent): void => {
    ev.preventDefault();
    ev.stopPropagation();
    if (!this.targetEl || !this.module) return;
    this.zone.run(() => {
      const nextW = this.sidebarLayout.resetWidth(this.module);
      this.targetEl.style.setProperty('--sb-w', `${nextW}px`);
      this.targetEl.style.setProperty('--sb-inner-w', `${nextW}px`);
      this.targetEl.style.setProperty('--sb-slide-x', '0px');
    });
    this.metricsDirty = true;
    this.scheduleMetricsRefreshAfterTransition();
  };

  private readonly onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0 || !this.targetEl || !this.module) return;
    ev.preventDefault();
    ev.stopPropagation();

    if (this.proxRafId) {
      cancelAnimationFrame(this.proxRafId);
      this.proxRafId = 0;
    }
    this.ensureMetrics();

    this.activePointerId = ev.pointerId;
    this.startX = ev.clientX;
    this.latestClientX = ev.clientX;
    this.latestClientY = ev.clientY;
    this.startWidth = this.sidebarLayout.getWidth(this.module);
    this.armed = false;

    try {
      this.hostEl.setPointerCapture(ev.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    this.hostEl.dataset['dragging'] = '1';
    this.targetEl.classList.add('is-sidebar-resizing');
    this.sidebarLayout.setResizing(this.module, true, this.startWidth);

    const localY = Math.max(0, Math.min(this.lineHeight || window.innerHeight, ev.clientY - this.lineTop));
    this.renderOpticalLayers(localY, 1, true);

    window.addEventListener('pointermove', this.onDragPointerMove, {passive: true});
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
  };

  private readonly onDragPointerMove = (ev: PointerEvent): void => {
    if (this.activePointerId !== ev.pointerId) return;
    this.latestClientX = ev.clientX;
    this.latestClientY = ev.clientY;
    if (this.dragRafId) return;
    this.dragRafId = requestAnimationFrame(this.applyDragFrame);
  };

  private readonly applyDragFrame = (): void => {
    this.dragRafId = 0;
    if (this.activePointerId === null || !this.targetEl) return;

    const spec = this.sidebarLayout.getSpec(this.module);
    const rawW = this.startWidth + (this.latestClientX - this.startX);

    let displayW: number;
    let nextArmed = false;

    if (rawW >= spec.minWidth) {
      displayW = Math.round(Math.min(spec.maxWidth, rawW));
    } else if (rawW > spec.collapseThreshold) {
      displayW = Math.round(spec.minWidth - (spec.minWidth - rawW) * 0.42);
    } else {
      nextArmed = true;
      const resistBase = spec.minWidth - (spec.minWidth - spec.collapseThreshold) * 0.42;
      displayW = Math.round(Math.max(88, resistBase - (spec.collapseThreshold - rawW) * 0.16));
    }

    const innerW = Math.max(spec.minWidth, displayW);
    const slideX = displayW < spec.minWidth ? displayW - spec.minWidth : 0;

    this.targetEl.style.setProperty('--sb-w', `${displayW}px`);
    this.targetEl.style.setProperty('--sb-inner-w', `${innerW}px`);
    this.targetEl.style.setProperty('--sb-slide-x', `${slideX}px`);
    if (this.module === 'note') {
      this.sidebarLayout.syncNoteOffsetVar(displayW);
    }

    const localY = Math.max(0, Math.min(this.lineHeight || window.innerHeight, this.latestClientY - this.lineTop));
    this.renderOpticalLayers(localY, 1, true);

    if (nextArmed !== this.armed) {
      this.armed = nextArmed;
      if (nextArmed) {
        this.hostEl.dataset['collapseArmed'] = '1';
        this.targetEl.dataset['collapseArmed'] = '1';
      } else {
        this.hostEl.removeAttribute('data-collapse-armed');
        this.targetEl.removeAttribute('data-collapse-armed');
      }
      this.zone.run(() => this.sidebarLayout.setCollapsePreview(nextArmed));
    }
  };

  private readonly onPointerUp = (ev: PointerEvent): void => {
    if (this.activePointerId !== ev.pointerId) return;
    this.latestClientX = ev.clientX;
    this.latestClientY = ev.clientY;
    this.cleanupDrag(true);
  };

  private readonly onWindowBlur = (): void => {
    if (this.activePointerId !== null) {
      this.cleanupDrag(false);
    }
  };

  private cleanupDrag(commit: boolean): void {
    const pointerId = this.activePointerId;
    if (pointerId === null) return;
    this.activePointerId = null;

    if (this.dragRafId) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = 0;
    }

    window.removeEventListener('pointermove', this.onDragPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('blur', this.onWindowBlur);

    try {
      if (this.hostEl.hasPointerCapture(pointerId)) {
        this.hostEl.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore
    }

    const spec = this.sidebarLayout.getSpec(this.module);
    const rawW = this.startWidth + (this.latestClientX - this.startX);
    const shouldCollapse = commit && rawW <= spec.collapseThreshold;

    this.hostEl.removeAttribute('data-dragging');
    this.hostEl.removeAttribute('data-collapse-armed');
    if (this.targetEl) {
      this.targetEl.removeAttribute('data-collapse-armed');
      this.targetEl.classList.remove('is-sidebar-resizing');
    }

    this.armed = false;
    this.metricsDirty = true;
    this.scheduleMetricsRefreshAfterTransition();

    if (shouldCollapse) {
      this.clearProximityLight();
    }

    this.zone.run(() => {
      this.sidebarLayout.setCollapsePreview(false);
      if (shouldCollapse) {
        const restoreW = Math.max(spec.minWidth, this.startWidth);
        this.sidebarLayout.setWidth(this.module, restoreW);
        if (this.targetEl) {
          this.targetEl.style.setProperty('--sb-w', `${restoreW}px`);
          this.targetEl.style.setProperty('--sb-inner-w', `${restoreW}px`);
          this.targetEl.style.setProperty('--sb-slide-x', '0px');
        }
        this.sidebarLayout.collapse();
      } else {
        const finalW = commit
          ? this.sidebarLayout.setWidth(this.module, rawW)
          : this.sidebarLayout.getWidth(this.module);
        if (this.targetEl) {
          this.targetEl.style.setProperty('--sb-w', `${finalW}px`);
          this.targetEl.style.setProperty('--sb-inner-w', `${finalW}px`);
          this.targetEl.style.setProperty('--sb-slide-x', '0px');
        }
      }
      this.sidebarLayout.setResizing(this.module, false);
    });
  }
}
