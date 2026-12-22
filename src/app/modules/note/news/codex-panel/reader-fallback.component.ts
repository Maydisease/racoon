import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnDestroy, ViewChild,
} from '@angular/core';
import { ReaderEngraving, stage } from './reader-engraving';
import { Point, Prop, ReaderMotion } from './reader-motion';
import { TPipe } from '../../../../share/i18n';

@Component({
  selector: 'racoon-reader-fallback',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <img #texture src="assets/news-reader.webp" alt="" draggable="false" decoding="async">
    <canvas #drawing tabindex="0" role="button" [attr.aria-label]="'news.companion.reader2dAria' | t"
      [attr.aria-description]="'news.companion.reader2dDesc' | t"></canvas>
  `,
  styles: [`
    :host { display: block; position: absolute; inset: 0; margin: auto; aspect-ratio: 2; width: 100%; user-select: none; -webkit-user-select: none; }
    img { display: block; width: 100%; pointer-events: none; }
    canvas {
      position: absolute;
      left: ${stage.x / 1774 * 100}%;
      top: ${stage.y / 887 * 100}%;
      width: ${stage.width / 1774 * 100}%;
      height: ${stage.height / 887 * 100}%;
      touch-action: none;
      -webkit-tap-highlight-color: transparent;
    }
    canvas:focus-visible { outline: 1px dashed #746958; outline-offset: -6px; }
  `],
})
export class ReaderFallbackComponent implements AfterViewInit, OnDestroy {
  @ViewChild('texture') private texture!: ElementRef<HTMLImageElement>;
  @ViewChild('drawing') private drawing!: ElementRef<HTMLCanvasElement>;
  @Input() set open(value: boolean) {
    this.panelOpen = value;
    this.zone.runOutsideAngular(this.sync);
  }

  private readonly motion = new ReaderMotion();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly events = new AbortController();
  private scene?: ReaderEngraving;
  private visibility?: IntersectionObserver;
  private occlusion?: MutationObserver;
  private panelOpen = false;
  private inView = false;
  private running = false;
  private frame = 0;
  private last = 0;
  private pointer?: number;
  private rub?: Point;
  private lastPat = -3;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const canvas = this.drawing.nativeElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // 固定高分辨率画布，拖分割杆时只缩放合成层，不分配新缓冲区。
      canvas.width = 860;
      canvas.height = Math.round(canvas.width * stage.height / stage.width);
      const image = this.texture.nativeElement;
      const options = { signal: this.events.signal };
      const ready = () => {
        this.scene = new ReaderEngraving(ctx, image);
        this.scene.draw(this.motion);
        image.style.visibility = 'hidden';
        this.sync();
      };
      if (image.complete && image.naturalWidth) ready();
      else image.addEventListener('load', ready, options);
      this.visibility = new IntersectionObserver(([entry]) => {
        this.inView = entry.isIntersecting;
        this.sync();
      });
      this.visibility.observe(canvas);
      this.occlusion = new MutationObserver(this.sync);
      for (const ancestor of [canvas.closest('.window'), canvas.closest('.paper-stage')]) {
        if (ancestor) this.occlusion.observe(ancestor, { attributeFilter: ['class', 'inert'] });
      }
      document.addEventListener('visibilitychange', this.sync, options);
      this.reduced.addEventListener('change', this.sync, options);
      canvas.addEventListener('pointerdown', this.down, options);
      canvas.addEventListener('pointermove', this.move, options);
      canvas.addEventListener('pointerleave', () => this.rub = undefined, options);
      canvas.addEventListener('pointerup', this.up, options);
      canvas.addEventListener('pointercancel', this.up, options);
      canvas.addEventListener('lostpointercapture', this.up, options);
      window.addEventListener('blur', () => this.cancel(), options);
      canvas.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          this.tap('paper', {x: 900, y: 700});
        }
      }, options);
    });
  }

  ngOnDestroy(): void {
    this.events.abort();
    this.visibility?.disconnect();
    this.occlusion?.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.running = false;
  }

  private sync = () => {
    if (!this.scene || this.events.signal.aborted) return;
    this.running = this.panelOpen && this.inView && !document.hidden &&
      !this.drawing.nativeElement.closest('[inert], .is-sizing, .is-opening-reader');
    if (!this.running) {
      this.cancel();
      this.rub = undefined;
      cancelAnimationFrame(this.frame);
      this.frame = this.last = 0;
    } else {
      this.wake();
    }
  };

  private wake() {
    if (this.running && !this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const quiet = this.reduced.matches;
    const elapsed = this.last ? now - this.last : 17;
    if (this.motion.active || elapsed > 30 || !this.last) {
      this.last = now;
      this.motion.advance(Math.min(elapsed, 64) / 1000, quiet);
      this.scene!.draw(this.motion);
    }
    if (!quiet || this.motion.active) this.wake();
    else this.last = 0;
  };

  private point(e: PointerEvent) {
    const rect = this.drawing.nativeElement.getBoundingClientRect();
    return {
      x: stage.x + (e.clientX - rect.left) / rect.width * stage.width,
      y: stage.y + (e.clientY - rect.top) / rect.height * stage.height,
    };
  }

  private tap(prop: Prop, at: Point) {
    this.motion.press(prop, at);
    this.motion.release();
    this.wake();
  }

  private down = (e: PointerEvent) => {
    if (!this.running || !e.isPrimary || e.button !== 0) return;
    const at = this.point(e), prop = this.scene?.target(at);
    if (!prop) return;
    e.preventDefault();
    const canvas = this.drawing.nativeElement;
    canvas.setPointerCapture(e.pointerId);
    this.pointer = e.pointerId;
    this.rub = undefined;
    canvas.style.cursor = prop === 'paper' || prop === 'tea' ? 'grabbing' : 'pointer';
    if (prop === 'head') this.lastPat = this.motion.time;
    this.motion.press(prop, at);
    this.wake();
  };

  private move = (e: PointerEvent) => {
    if (!this.running || !e.isPrimary) return;
    const at = this.point(e);
    if (this.pointer === e.pointerId) {
      this.motion.move(at);
      this.wake();
      return;
    }
    const prop = this.scene?.target(at);
    this.drawing.nativeElement.style.cursor = prop === 'paper' || prop === 'tea' ? 'grab' : prop ? 'pointer' : '';
    if (!this.reduced.matches) this.motion.look(at);
    if (!this.reduced.matches && prop === 'head' && at.y < 260) {
      this.rub ??= at;
      if (Math.abs(at.x - this.rub.x) > 164 && this.motion.time - this.lastPat > 2) {
        this.lastPat = this.motion.time;
        this.tap('head', at);
      }
    } else this.rub = undefined;
  };

  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    if (e.type === 'pointerup') this.motion.move(this.point(e));
    this.cancel(e.type !== 'pointerup');
  };

  private cancel(cancelled = true) {
    if (this.pointer == null) return;
    const canvas = this.drawing.nativeElement;
    const id = this.pointer;
    this.pointer = undefined;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.style.cursor = '';
    this.motion.release(cancelled);
    this.wake();
  }
}
