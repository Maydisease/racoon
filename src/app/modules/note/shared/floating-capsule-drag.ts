import {NgZone} from '@angular/core';
import {DockSnapZone} from '../note.service';

export interface SnapAnchor {
  readonly id: DockSnapZone;
  readonly rx: number;
  readonly ry: number;
}

export const CAPSULE_SNAP_ANCHORS: readonly SnapAnchor[] = [
  {id: 'top-left', rx: 0, ry: 0},
  {id: 'top-center', rx: 0.5, ry: 0},
  {id: 'top-right', rx: 1, ry: 0},
  {id: 'bottom-left', rx: 0, ry: 1},
  {id: 'bottom-center', rx: 0.5, ry: 1},
  {id: 'bottom-right', rx: 1, ry: 1},
];

export interface FloatingCapsuleElements {
  stage: HTMLElement;
  mover: HTMLElement;
  capsule: HTMLElement;
  handle: HTMLElement;
  ghost?: HTMLElement | null;
}

export interface FloatingCapsuleDragCallbacks {
  onDragStart?: () => void;
  onCommitPlacement: (rx: number, ry: number, snapZone: DockSnapZone | null) => void;
  onStateChange?: (dragging: boolean, snapping: boolean, landedPulse: boolean) => void;
  onClickWithoutDrag?: () => void;
}

export interface FloatingCapsuleDragOptions {
  /** Minimum pointer travel in px before entering drag mode (enables click + drag on collapsed orb). */
  dragThresholdPx?: number;
}

const SNAP_THRESHOLD_PX = 88;
const SNAP_DURATION_MS = 320;
const SNAP_EASING = 'cubic-bezier(0.2, 1.16, 0.32, 1)';

function findNearestAnchor(
  curLeft: number,
  curTop: number,
  availW: number,
  availH: number,
): { anchor: SnapAnchor; targetLeft: number; targetTop: number } | null {
  let best: { anchor: SnapAnchor; targetLeft: number; targetTop: number } | null = null;
  let bestDist = SNAP_THRESHOLD_PX;
  for (const anchor of CAPSULE_SNAP_ANCHORS) {
    const targetLeft = anchor.rx * availW;
    const targetTop = anchor.ry * availH;
    const dist = Math.hypot((curLeft - targetLeft) * 0.82, curTop - targetTop);
    if (dist <= bestDist) {
      bestDist = dist;
      best = {anchor, targetLeft, targetTop};
    }
  }
  return best;
}

/**
 * Shared 60/120fps GPU-composited drag + 6-point magnetic snap controller
 * for NoteFloatingDockComponent and NoteTabsComponent.
 *
 * Key WKWebView performance invariants:
 * - Zero Angular zone/CD runs during pointermove (ghost & mover updated directly in DOM).
 * - Coalesces 120-240Hz pointermove into a single rAF transform write per vsync.
 * - Uses pointer capture + fixed stage shield so underlying editor/images never hit-test or :hover recalc.
 * - Never mutates document.body styles (avoids full-document style recalc on start/end).
 * - Suspends expensive 24px backdrop-filter re-blur during active drag/snap via `.is-dragging`/`.is-snapping`.
 */
export class FloatingCapsuleDragController {
  private unbindActive?: () => void;
  private snapAnim: Animation | null = null;
  private pulseTimer: any = null;
  private activeEls: FloatingCapsuleElements | null = null;

  constructor(private readonly zone: NgZone) {}

  destroy(): void {
    this.cancelInFlight();
  }

  cancelInFlight(): void {
    this.unbindActive?.();
    this.unbindActive = undefined;
    if (this.snapAnim) {
      try {
        this.snapAnim.cancel();
      } catch {
        // ignore
      }
      this.snapAnim = null;
    }
    clearTimeout(this.pulseTimer);
    this.pulseTimer = null;
    if (this.activeEls) {
      this.clearDragClasses(this.activeEls);
      this.clearMoverLock(this.activeEls.mover);
      this.activeEls = null;
    }
  }

  private clearDragClasses(els: FloatingCapsuleElements): void {
    els.stage.classList.remove('is-capsule-dragging');
    els.mover.classList.remove('is-dragging', 'is-snapping');
    els.capsule.classList.remove('is-dragging', 'is-snapping', 'snap-landed');
    els.handle.classList.remove('active', 'snapping');
    els.ghost?.classList.remove('visible');
  }

  private clearMoverLock(mover: HTMLElement): void {
    mover.style.transition = '';
    mover.style.left = '';
    mover.style.top = '';
    mover.style.transform = '';
  }

  startDrag(
    event: PointerEvent,
    els: FloatingCapsuleElements,
    defaultAnchor: SnapAnchor,
    callbacks: FloatingCapsuleDragCallbacks,
    options?: FloatingCapsuleDragOptions,
  ): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const threshold = Math.max(0, options?.dragThresholdPx ?? 0);
    if (threshold > 0) {
      this.cancelInFlight();
      const pointerId = event.pointerId;
      const downX = event.clientX;
      const downY = event.clientY;
      this.zone.runOutsideAngular(() => {
        const cleanupPending = () => {
          window.removeEventListener('pointermove', onPendingMove, true);
          window.removeEventListener('pointerup', onPendingUp, true);
          window.removeEventListener('pointercancel', onPendingCancel, true);
          window.removeEventListener('blur', onPendingCancel);
          this.unbindActive = undefined;
        };
        const onPendingMove = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          if (Math.hypot(ev.clientX - downX, ev.clientY - downY) >= threshold) {
            cleanupPending();
            this.beginActiveDrag(ev, downX, downY, els, defaultAnchor, callbacks);
          }
        };
        const onPendingUp = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          cleanupPending();
          if (callbacks.onClickWithoutDrag) {
            this.zone.run(() => callbacks.onClickWithoutDrag!());
          }
        };
        const onPendingCancel = () => cleanupPending();

        window.addEventListener('pointermove', onPendingMove, true);
        window.addEventListener('pointerup', onPendingUp, true);
        window.addEventListener('pointercancel', onPendingCancel, true);
        window.addEventListener('blur', onPendingCancel);
        this.unbindActive = cleanupPending;
      });
      return;
    }

    this.beginActiveDrag(event, event.clientX, event.clientY, els, defaultAnchor, callbacks);
  }

  private beginActiveDrag(
    event: PointerEvent,
    originClientX: number,
    originClientY: number,
    els: FloatingCapsuleElements,
    defaultAnchor: SnapAnchor,
    callbacks: FloatingCapsuleDragCallbacks,
  ): void {
    this.cancelInFlight();
    this.activeEls = els;
    callbacks.onDragStart?.();

    const {stage, mover, capsule, handle, ghost} = els;
    const stageRect = stage.getBoundingClientRect();
    const moverRect = mover.getBoundingClientRect();
    const dockW = moverRect.width;
    const dockH = moverRect.height;
    const availW = Math.max(0, stageRect.width - dockW);
    const availH = Math.max(0, stageRect.height - dockH);

    let curLeft = Math.min(availW, Math.max(0, moverRect.left - stageRect.left));
    let curTop = Math.min(availH, Math.max(0, moverRect.top - stageRect.top));
    const grabOffsetX = originClientX - curLeft;
    const grabOffsetY = originClientY - curTop;
    const pointerId = event.pointerId;

    curLeft = Math.min(availW, Math.max(0, event.clientX - grabOffsetX));
    curTop = Math.min(availH, Math.max(0, event.clientY - grabOffsetY));

    // Lock mover into pixel-space translate3d mode outside Angular CD
    mover.style.transition = 'none';
    mover.style.left = '0px';
    mover.style.top = '0px';
    mover.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;

    let lastSnapId: DockSnapZone | null = null;
    if (ghost) {
      ghost.style.width = `${Math.round(dockW)}px`;
      ghost.style.height = `${Math.round(dockH)}px`;
      const initialSnap = findNearestAnchor(curLeft, curTop, availW, availH);
      if (initialSnap) {
        lastSnapId = initialSnap.anchor.id;
        ghost.style.transform = `translate3d(${Math.round(initialSnap.targetLeft)}px, ${Math.round(initialSnap.targetTop)}px, 0)`;
        ghost.classList.add('visible');
      } else {
        ghost.classList.remove('visible');
      }
    }

    stage.classList.add('is-capsule-dragging');
    mover.classList.add('is-dragging');
    capsule.classList.add('is-dragging');
    handle.classList.add('active');

    try {
      handle.setPointerCapture(pointerId);
    } catch {
      // ignore if capture unavailable
    }

    this.zone.run(() => callbacks.onStateChange?.(true, false, false));

    this.zone.runOutsideAngular(() => {
      let pendingX = event.clientX;
      let pendingY = event.clientY;
      let rafId = 0;

      const flushFrame = () => {
        rafId = 0;
        const nextLeft = Math.min(availW, Math.max(0, pendingX - grabOffsetX));
        const nextTop = Math.min(availH, Math.max(0, pendingY - grabOffsetY));
        curLeft = nextLeft;
        curTop = nextTop;
        mover.style.transform = `translate3d(${nextLeft}px, ${nextTop}px, 0)`;

        if (ghost) {
          const nearest = findNearestAnchor(nextLeft, nextTop, availW, availH);
          const nextId = nearest ? nearest.anchor.id : null;
          if (nextId !== lastSnapId) {
            lastSnapId = nextId;
            if (nearest) {
              ghost.style.transform = `translate3d(${Math.round(nearest.targetLeft)}px, ${Math.round(nearest.targetTop)}px, 0)`;
              ghost.classList.add('visible');
            } else {
              ghost.classList.remove('visible');
            }
          }
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        pendingX = ev.clientX;
        pendingY = ev.clientY;
        if (!rafId) {
          rafId = requestAnimationFrame(flushFrame);
        }
      };

      const cleanup = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onEnd, true);
        window.removeEventListener('pointercancel', onEnd, true);
        window.removeEventListener('blur', onBlur);
        try {
          if (handle.hasPointerCapture?.(pointerId)) {
            handle.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore
        }
        this.unbindActive = undefined;
      };

      const finish = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
          curLeft = Math.min(availW, Math.max(0, pendingX - grabOffsetX));
          curTop = Math.min(availH, Math.max(0, pendingY - grabOffsetY));
          mover.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;
        }
        cleanup();

        stage.classList.remove('is-capsule-dragging');
        mover.classList.remove('is-dragging');
        capsule.classList.remove('is-dragging');
        handle.classList.remove('active');
        ghost?.classList.remove('visible');

        const nearest = findNearestAnchor(curLeft, curTop, availW, availH);
        if (nearest) {
          this.animateSnapTo(
            els,
            curLeft,
            curTop,
            nearest.targetLeft,
            nearest.targetTop,
            nearest.anchor.rx,
            nearest.anchor.ry,
            nearest.anchor.id,
            callbacks,
          );
        } else {
          const rx = availW > 0 ? curLeft / availW : defaultAnchor.rx;
          const ry = availH > 0 ? curTop / availH : defaultAnchor.ry;
          this.clearMoverLock(mover);
          this.activeEls = null;
          this.zone.run(() => {
            callbacks.onStateChange?.(false, false, false);
            callbacks.onCommitPlacement(rx, ry, null);
          });
        }
      };

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        finish();
      };

      const onBlur = () => finish();

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onEnd, true);
      window.addEventListener('pointercancel', onEnd, true);
      window.addEventListener('blur', onBlur);
      this.unbindActive = cleanup;
    });
  }

  resetToAnchor(
    event: MouseEvent,
    els: FloatingCapsuleElements,
    anchor: SnapAnchor,
    callbacks: FloatingCapsuleDragCallbacks,
  ): void {
    event.preventDefault();
    event.stopPropagation();

    this.cancelInFlight();
    this.activeEls = els;

    const {stage, mover} = els;
    const stageRect = stage.getBoundingClientRect();
    const moverRect = mover.getBoundingClientRect();
    const availW = Math.max(0, stageRect.width - moverRect.width);
    const availH = Math.max(0, stageRect.height - moverRect.height);
    const curLeft = Math.min(availW, Math.max(0, moverRect.left - stageRect.left));
    const curTop = Math.min(availH, Math.max(0, moverRect.top - stageRect.top));
    const targetLeft = anchor.rx * availW;
    const targetTop = anchor.ry * availH;

    if (Math.hypot(curLeft - targetLeft, curTop - targetTop) < 4) {
      this.activeEls = null;
      callbacks.onCommitPlacement(anchor.rx, anchor.ry, anchor.id);
      return;
    }

    this.animateSnapTo(els, curLeft, curTop, targetLeft, targetTop, anchor.rx, anchor.ry, anchor.id, callbacks);
  }

  private animateSnapTo(
    els: FloatingCapsuleElements,
    fromLeft: number,
    fromTop: number,
    toLeft: number,
    toTop: number,
    rx: number,
    ry: number,
    snapZone: DockSnapZone,
    callbacks: FloatingCapsuleDragCallbacks,
  ): void {
    const {mover, capsule, handle} = els;
    mover.classList.add('is-snapping');
    capsule.classList.add('is-snapping');
    handle.classList.add('snapping');
    this.zone.run(() => callbacks.onStateChange?.(false, true, false));

    mover.style.transition = 'none';
    mover.style.left = '0px';
    mover.style.top = '0px';
    mover.style.transform = `translate3d(${toLeft}px, ${toTop}px, 0)`;

    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const completeSnap = () => {
      this.snapAnim = null;
      mover.classList.remove('is-snapping');
      capsule.classList.remove('is-snapping');
      handle.classList.remove('snapping');
      this.clearMoverLock(mover);
      this.activeEls = null;

      capsule.classList.add('snap-landed');
      this.zone.run(() => {
        callbacks.onStateChange?.(false, false, true);
        callbacks.onCommitPlacement(rx, ry, snapZone);
      });

      clearTimeout(this.pulseTimer);
      this.pulseTimer = setTimeout(() => {
        this.pulseTimer = null;
        capsule.classList.remove('snap-landed');
        this.zone.run(() => callbacks.onStateChange?.(false, false, false));
      }, 320);
    };

    if (reduced || typeof mover.animate !== 'function') {
      completeSnap();
      return;
    }

    this.zone.runOutsideAngular(() => {
      const anim = mover.animate(
        [
          {transform: `translate3d(${fromLeft}px, ${fromTop}px, 0)`},
          {transform: `translate3d(${toLeft}px, ${toTop}px, 0)`},
        ],
        {duration: SNAP_DURATION_MS, easing: SNAP_EASING, fill: 'none'},
      );
      this.snapAnim = anim;
      anim.onfinish = () => {
        if (this.snapAnim === anim) completeSnap();
      };
      anim.oncancel = () => {
        if (this.snapAnim === anim) this.snapAnim = null;
      };
    });
  }
}
