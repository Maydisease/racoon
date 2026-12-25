import {MainModuleId} from '../services/module-nav-order.service';

export interface RailMotionElements {
  container: HTMLElement;
  carrier: HTMLElement;
  pill: HTMLElement;
  ring: HTMLElement;
  sheen: HTMLElement;
}

const PILL_HEIGHT = 17;

function readTranslateY(el: HTMLElement, fallback: number): number {
  try {
    const raw = getComputedStyle(el).transform;
    if (!raw || raw === 'none') return fallback;
    const m = new DOMMatrixReadOnly(raw);
    return Number.isFinite(m.m42) ? m.m42 : fallback;
  } catch {
    return fallback;
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function cancelAnim(anim: Animation | null): null {
  if (anim) {
    try {
      anim.cancel();
    } catch {
      // ignore already-finished animations
    }
  }
  return null;
}

/**
 * Pure GPU-composited (WAAPI transform + opacity only) active-module indicator choreography
 * for the left navigation rail:
 * - Single shared physical carrier tile with distance-scaled squash-and-stretch spring flight
 * - Elastic liquid-ink left pill with organic follow-through and mid-flight elongation
 * - One-shot arrival halo ring + diagonal specular sheen
 * - Per-module icon micro-signature on arrival
 *
 * Guarantees 0% idle CPU (no rAF loops, no infinite CSS animations, no retained WAAPI fill layers)
 * and zero double-active ghost backgrounds during module switches.
 */
export class RailActiveMotionController {
  private els: RailMotionElements | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private activeId: MainModuleId | null = null;
  private visible = false;
  private carrierY = 0;
  private pillY = 0;

  private carrierAnim: Animation | null = null;
  private pillAnim: Animation | null = null;
  private ringAnim: Animation | null = null;
  private sheenAnim: Animation | null = null;
  private iconAnim: Animation | null = null;

  attach(els: RailMotionElements): void {
    this.detach();
    this.els = els;
    this.visible = false;
    els.carrier.style.opacity = '0';
    els.pill.style.opacity = '0';

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.activeId) {
          this.syncPosition(this.activeId, false);
        }
      });
      this.resizeObserver.observe(els.container);
    }
  }

  detach(): void {
    this.cancelAll();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.els = null;
    this.visible = false;
  }

  cancelAll(): void {
    this.carrierAnim = cancelAnim(this.carrierAnim);
    this.pillAnim = cancelAnim(this.pillAnim);
    this.ringAnim = cancelAnim(this.ringAnim);
    this.sheenAnim = cancelAnim(this.sheenAnim);
    this.iconAnim = cancelAnim(this.iconAnim);
  }

  /**
   * Move or snap the active indicator to `modId`, or hide it cleanly when navigating
   * to a route outside the main rail group (e.g. `/setting`).
   */
  syncPosition(modId: MainModuleId | null, animate: boolean, pulseIfSame = false): void {
    const prevId = this.activeId;
    this.activeId = modId;
    const els = this.els;
    if (!els) return;

    if (!modId) {
      this.hide(animate);
      return;
    }

    const item = els.container.querySelector<HTMLElement>(`.item[data-mod-id="${modId}"]`);
    if (!item || item.offsetHeight <= 0) {
      this.hide(false);
      return;
    }

    const toCarrierY = item.offsetTop;
    const toPillY = item.offsetTop + (item.offsetHeight - PILL_HEIGHT) * 0.5;
    const toneClass = Array.from(item.classList).find((c) => c.startsWith('tone-')) || '';
    this.applyToneClass(els.carrier, toneClass);
    this.applyToneClass(els.pill, toneClass);

    const reduced = prefersReducedMotion();

    // First appearance (initial load or returning from /setting)
    if (!this.visible) {
      this.cancelAll();
      this.visible = true;
      this.carrierY = toCarrierY;
      this.pillY = toPillY;
      els.carrier.style.transform = `translate3d(0, ${toCarrierY}px, 0)`;
      els.pill.style.transform = `translate3d(0, ${toPillY}px, 0)`;
      els.carrier.style.opacity = '1';
      els.pill.style.opacity = '1';

      if (animate && !reduced) {
        this.playPopIn(els, toCarrierY, toPillY);
        this.playArrivalAccents(els, item, modId, 1, 70);
      }
      return;
    }

    // Already on this module (e.g. resize, reorder settle, or re-click)
    if (prevId === modId) {
      if (!animate || Math.abs(toCarrierY - this.carrierY) > 0.5) {
        this.cancelAll();
        this.carrierY = toCarrierY;
        this.pillY = toPillY;
        els.carrier.style.transform = `translate3d(0, ${toCarrierY}px, 0)`;
        els.pill.style.transform = `translate3d(0, ${toPillY}px, 0)`;
        els.carrier.style.opacity = '1';
        els.pill.style.opacity = '1';
      }
      if (pulseIfSame && !reduced) {
        this.playArrivalAccents(els, item, modId, 1, 0);
      }
      return;
    }

    // Interruptible mid-flight retargeting: sample live visual Y before cancelling prior WAAPI
    const fromCarrierY = this.carrierAnim ? readTranslateY(els.carrier, this.carrierY) : this.carrierY;
    const fromPillY = this.pillAnim ? readTranslateY(els.pill, this.pillY) : this.pillY;

    this.cancelAll();
    this.carrierY = toCarrierY;
    this.pillY = toPillY;
    els.carrier.style.transform = `translate3d(0, ${toCarrierY}px, 0)`;
    els.pill.style.transform = `translate3d(0, ${toPillY}px, 0)`;
    els.carrier.style.opacity = '1';
    els.pill.style.opacity = '1';

    const delta = toCarrierY - fromCarrierY;
    const dist = Math.abs(delta);
    if (!animate || reduced || dist < 1) {
      return;
    }

    const dir = delta >= 0 ? 1 : -1;
    const pitch = Math.max(40, item.offsetHeight + 8);
    const slots = Math.min(4.5, dist / pitch);

    // 1. Carrier tile: volume-preserving squash & stretch + springy overshoot
    const stretchY = 1 + 0.065 + slots * 0.028;
    const squashX = 1 / Math.sqrt(stretchY);
    const landSquashY = 1 - (0.042 + slots * 0.011);
    const landSquashX = 1 / Math.sqrt(landSquashY);
    const overshoot = dir * (2.4 + slots * 0.65);
    const carrierDur = Math.round(310 + Math.min(dist, 240) * 0.28);

    this.carrierAnim = els.carrier.animate(
      [
        {
          offset: 0,
          transform: `translate3d(0, ${fromCarrierY}px, 0) scale(1, 1)`,
          easing: 'cubic-bezier(0.28, 0.0, 0.35, 1.0)',
        },
        {
          offset: 0.18,
          transform: `translate3d(0, ${fromCarrierY + delta * 0.22}px, 0) scale(${squashX.toFixed(4)}, ${stretchY.toFixed(4)})`,
          easing: 'cubic-bezier(0.16, 0.88, 0.26, 1.0)',
        },
        {
          offset: 0.52,
          transform: `translate3d(0, ${toCarrierY + overshoot}px, 0) scale(${landSquashX.toFixed(4)}, ${landSquashY.toFixed(4)})`,
          easing: 'cubic-bezier(0.32, 0.0, 0.42, 1.0)',
        },
        {
          offset: 0.77,
          transform: `translate3d(0, ${toCarrierY - overshoot * 0.22}px, 0) scale(${(1 - (landSquashX - 1) * 0.28).toFixed(4)}, ${(1 + (1 - landSquashY) * 0.26).toFixed(4)})`,
          easing: 'cubic-bezier(0.25, 0.1, 0.25, 1.0)',
        },
        {
          offset: 1,
          transform: `translate3d(0, ${toCarrierY}px, 0) scale(1, 1)`,
        },
      ],
      {duration: carrierDur, fill: 'none'},
    );
    this.carrierAnim.onfinish = () => {
      this.carrierAnim = null;
    };

    // 2. Left liquid-ink pill: organic 8% lag + dramatic mid-flight elongation + crisp snap
    const pillDelta = toPillY - fromPillY;
    const pillStretchY = 1.48 + slots * 0.42;
    const pillThinX = Math.max(0.74, 1 - slots * 0.055);
    const pillOvershoot = dir * (2.2 + slots * 0.45);
    const pillDur = carrierDur + 48;

    this.pillAnim = els.pill.animate(
      [
        {
          offset: 0,
          transform: `translate3d(0, ${fromPillY}px, 0) scale(1, 1)`,
          easing: 'cubic-bezier(0.4, 0.0, 0.6, 1.0)',
        },
        {
          offset: 0.08,
          transform: `translate3d(0, ${fromPillY + pillDelta * 0.03}px, 0) scale(0.92, 1.18)`,
          easing: 'cubic-bezier(0.22, 0.68, 0.22, 1.0)',
        },
        {
          offset: 0.34,
          transform: `translate3d(0, ${fromPillY + pillDelta * 0.56}px, 0) scale(${pillThinX.toFixed(3)}, ${pillStretchY.toFixed(3)})`,
          easing: 'cubic-bezier(0.18, 0.9, 0.28, 1.0)',
        },
        {
          offset: 0.62,
          transform: `translate3d(0, ${toPillY + pillOvershoot}px, 0) scale(1.16, 0.78)`,
          easing: 'cubic-bezier(0.32, 0.0, 0.4, 1.0)',
        },
        {
          offset: 0.82,
          transform: `translate3d(0, ${toPillY - pillOvershoot * 0.25}px, 0) scale(0.96, 1.08)`,
          easing: 'cubic-bezier(0.25, 0.1, 0.25, 1.0)',
        },
        {
          offset: 1,
          transform: `translate3d(0, ${toPillY}px, 0) scale(1, 1)`,
        },
      ],
      {duration: pillDur, fill: 'none'},
    );
    this.pillAnim.onfinish = () => {
      this.pillAnim = null;
    };

    // 3. Arrival halo ring + diagonal sheen + per-icon micro-signature timed to impact
    const impactDelay = Math.round(carrierDur * 0.36);
    this.playArrivalAccents(els, item, modId, dir, impactDelay);
  }

  private hide(animate: boolean): void {
    const els = this.els;
    if (!els || !this.visible) return;
    this.visible = false;
    this.cancelAll();

    const y = this.carrierY;
    const py = this.pillY;
    els.carrier.style.opacity = '0';
    els.pill.style.opacity = '0';

    if (!animate || prefersReducedMotion()) return;

    this.carrierAnim = els.carrier.animate(
      [
        {transform: `translate3d(0, ${y}px, 0) scale(1, 1)`, opacity: 1},
        {transform: `translate3d(0, ${y}px, 0) scale(0.84, 0.84)`, opacity: 0},
      ],
      {duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'none'},
    );
    this.carrierAnim.onfinish = () => {
      this.carrierAnim = null;
    };

    this.pillAnim = els.pill.animate(
      [
        {transform: `translate3d(0, ${py}px, 0) scale(1, 1)`, opacity: 1},
        {transform: `translate3d(0, ${py}px, 0) scale(0.7, 0.35)`, opacity: 0},
      ],
      {duration: 130, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'none'},
    );
    this.pillAnim.onfinish = () => {
      this.pillAnim = null;
    };
  }

  private playPopIn(els: RailMotionElements, toY: number, toPillY: number): void {
    this.carrierAnim = els.carrier.animate(
      [
        {offset: 0, transform: `translate3d(0, ${toY}px, 0) scale(0.82, 0.82)`, opacity: 0},
        {offset: 0.58, transform: `translate3d(0, ${toY}px, 0) scale(1.05, 1.05)`, opacity: 1},
        {offset: 0.82, transform: `translate3d(0, ${toY}px, 0) scale(0.985, 0.985)`, opacity: 1},
        {offset: 1, transform: `translate3d(0, ${toY}px, 0) scale(1, 1)`, opacity: 1},
      ],
      {duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none'},
    );
    this.carrierAnim.onfinish = () => {
      this.carrierAnim = null;
    };

    this.pillAnim = els.pill.animate(
      [
        {offset: 0, transform: `translate3d(0, ${toPillY}px, 0) scale(0.7, 0.3)`, opacity: 0},
        {offset: 0.62, transform: `translate3d(0, ${toPillY}px, 0) scale(1.1, 1.15)`, opacity: 1},
        {offset: 1, transform: `translate3d(0, ${toPillY}px, 0) scale(1, 1)`, opacity: 1},
      ],
      {duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none'},
    );
    this.pillAnim.onfinish = () => {
      this.pillAnim = null;
    };
  }

  private playArrivalAccents(
    els: RailMotionElements,
    item: HTMLElement,
    modId: MainModuleId,
    dir: number,
    delayMs: number,
  ): void {
    // Concentric arrival ring pulse
    this.ringAnim = cancelAnim(this.ringAnim);
    this.ringAnim = els.ring.animate(
      [
        {offset: 0, transform: 'scale(0.95)', opacity: 0},
        {offset: 0.2, transform: 'scale(1.02)', opacity: 0.42},
        {offset: 1, transform: 'scale(1.22)', opacity: 0},
      ],
      {duration: 340, delay: delayMs, easing: 'cubic-bezier(0.18, 0.84, 0.32, 1)', fill: 'none'},
    );
    this.ringAnim.onfinish = () => {
      this.ringAnim = null;
    };

    // Crisp single-pass diagonal specular glint across the carrier face
    this.sheenAnim = cancelAnim(this.sheenAnim);
    this.sheenAnim = els.sheen.animate(
      [
        {offset: 0, transform: 'translate3d(-135%, 0, 0) rotate(22deg)', opacity: 0},
        {offset: 0.25, opacity: 0.9},
        {offset: 0.78, opacity: 0.75},
        {offset: 1, transform: 'translate3d(135%, 0, 0) rotate(22deg)', opacity: 0},
      ],
      {duration: 360, delay: Math.max(0, delayMs - 15), easing: 'cubic-bezier(0.25, 0.85, 0.35, 1)', fill: 'none'},
    );
    this.sheenAnim.onfinish = () => {
      this.sheenAnim = null;
    };

    // Per-module icon micro-signature on the arriving SVG
    const svg = item.querySelector<SVGElement>('.rail-svg');
    if (!svg) return;
    this.iconAnim = cancelAnim(this.iconAnim);
    this.iconAnim = svg.animate(this.iconKeyframes(modId, dir), {
      duration: 390,
      delay: Math.max(0, delayMs - 25),
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none',
    });
    this.iconAnim.onfinish = () => {
      this.iconAnim = null;
    };
  }

  private iconKeyframes(modId: MainModuleId, dir: number): Keyframe[] {
    switch (modId) {
      case 'note':
        // Gentle notebook cover lift-and-settle
        return [
          {offset: 0, transform: `translate3d(0, ${dir * 1.5}px, 0) scale(0.92)`},
          {offset: 0.38, transform: 'translate3d(0, -1.8px, 0) rotate(-6deg) scale(1.09)'},
          {offset: 0.7, transform: 'translate3d(0, 0.4px, 0) rotate(2.4deg) scale(0.985)'},
          {offset: 1, transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1)'},
        ];
      case 'vault':
        // Confident shield lock-in snap
        return [
          {offset: 0, transform: 'scale(0.88)'},
          {offset: 0.36, transform: 'translate3d(0, -1px, 0) scale(1.12)'},
          {offset: 0.66, transform: 'scale(0.96)'},
          {offset: 0.84, transform: 'scale(1.025)'},
          {offset: 1, transform: 'scale(1)'},
        ];
      case 'whiteboard':
        // Playful easel hop + artistic tilt
        return [
          {offset: 0, transform: `translate3d(0, ${dir * 2}px, 0) scale(0.90)`},
          {offset: 0.38, transform: 'translate3d(0, -2.4px, 0) rotate(5deg) scale(1.08)'},
          {offset: 0.72, transform: 'translate3d(0, 0.5px, 0) rotate(-2.4deg) scale(0.985)'},
          {offset: 1, transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1)'},
        ];
      case 'bookmark':
        // Ribbon tuck-and-pop
        return [
          {offset: 0, transform: 'translate3d(0, 1.8px, 0) scale(1.07, 0.89)'},
          {offset: 0.4, transform: 'translate3d(0, -2.4px, 0) scale(0.94, 1.10)'},
          {offset: 0.72, transform: 'translate3d(0, 0.6px, 0) scale(1.025, 0.975)'},
          {offset: 1, transform: 'translate3d(0, 0, 0) scale(1, 1)'},
        ];
      case 'transform':
        // Crisp mechanical code-switch twist
        return [
          {offset: 0, transform: `scale(0.90) rotate(${dir * 6}deg)`},
          {offset: 0.4, transform: `scale(1.09) rotate(${-dir * 9}deg)`},
          {offset: 0.72, transform: `scale(0.98) rotate(${dir * 3}deg)`},
          {offset: 1, transform: 'scale(1) rotate(0deg)'},
        ];
      default:
        return [
          {offset: 0, transform: 'scale(0.90)'},
          {offset: 0.42, transform: 'scale(1.09)'},
          {offset: 0.74, transform: 'scale(0.98)'},
          {offset: 1, transform: 'scale(1)'},
        ];
    }
  }

  private applyToneClass(el: HTMLElement, nextTone: string): void {
    for (const cls of Array.from(el.classList)) {
      if (cls.startsWith('tone-') && cls !== nextTone) {
        el.classList.remove(cls);
      }
    }
    if (nextTone && !el.classList.contains(nextTone)) {
      el.classList.add(nextTone);
    }
  }
}
