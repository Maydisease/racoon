import {AfterViewInit, Directive, ElementRef, inject, Input, NgZone, OnDestroy} from '@angular/core';
import type {LoadLockMotion} from '../../../share/theme/lock-motion';
import {HEIGHT, WIDTH} from '../../../share/theme/scenery/paint';
import {getProceduralStill, loadProceduralStill} from '../../../share/theme/scenery/still-cache';

// Serialize uncached procedural preview renders so opening Appearance never
// launches competing OffscreenCanvas workers on the same frame as the tab paint.
let previewQueue: Promise<void> = Promise.resolve();

function enqueuePreview(task: () => Promise<void>): Promise<void> {
  const next = previewQueue.then(task, task);
  previewQueue = next.catch(() => {});
  return next;
}

function drawStill(canvas: HTMLCanvasElement, source: HTMLCanvasElement | HTMLImageElement): void {
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) return;
  canvas.width = WIDTH / 2;
  canvas.height = HEIGHT / 2;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
}

/** The gallery only needs a still. It never instantiates a lock player or
 * starts a frame loop, and a hidden gallery does not start any painters. */
@Directive({selector: 'canvas[scenePreview]', standalone: true})
export class ScenePreviewDirective implements AfterViewInit, OnDestroy {
  @Input({required: true}) scenePreview!: LoadLockMotion;
  @Input() scenePreviewKey?: string;
  private readonly canvas = inject<ElementRef<HTMLCanvasElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly controller = new AbortController();
  private observer?: IntersectionObserver;
  private deferTimer: ReturnType<typeof setTimeout> | null = null;
  private deferRaf1 = 0;
  private deferRaf2 = 0;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      // Fast path 1: synchronous RAM hit — zero dynamic imports, zero workers.
      if (this.scenePreviewKey) {
        const cached = getProceduralStill(this.scenePreviewKey);
        if (cached) {
          drawStill(this.canvas, cached);
          return;
        }
      }
      this.observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        this.observer?.disconnect();
        void this.paint();
      }, {rootMargin: '140px'});
      this.observer.observe(this.canvas);
    });
  }

  private waitAfterFirstPaint(): Promise<void> {
    const {signal} = this.controller;
    return new Promise(resolve => {
      if (signal.aborted) { resolve(); return; }
      const done = () => {
        signal.removeEventListener('abort', done);
        resolve();
      };
      signal.addEventListener('abort', done, {once: true});
      this.deferRaf1 = requestAnimationFrame(() => {
        this.deferRaf1 = 0;
        if (signal.aborted) return;
        this.deferRaf2 = requestAnimationFrame(() => {
          this.deferRaf2 = 0;
          if (signal.aborted) return;
          this.deferTimer = setTimeout(() => {
            this.deferTimer = null;
            done();
          }, 90);
        });
      });
    });
  }

  private async paint(): Promise<void> {
    const {signal} = this.controller;
    try {
      // Fast path 2: persisted localStorage still (~3ms decode) — zero chunk load, zero workers.
      if (this.scenePreviewKey) {
        const cached = await loadProceduralStill(this.scenePreviewKey);
        if (signal.aborted) return;
        if (cached) {
          drawStill(this.canvas, cached);
          return;
        }
      }
      // Cold miss: let the Appearance tab paint at 60fps first, then render thumbnails serially.
      await this.waitAfterFirstPaint();
      if (signal.aborted) return;
      await enqueuePreview(async () => {
        if (signal.aborted) return;
        const {motion} = await this.scenePreview();
        if (!signal.aborted && 'paintPreview' in motion) {
          await motion.paintPreview?.(this.canvas, signal, this.scenePreviewKey);
        }
      });
    } catch {
      // A missing optional chunk must leave the theme's CSS swatch usable.
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    if (this.deferRaf1) cancelAnimationFrame(this.deferRaf1);
    if (this.deferRaf2) cancelAnimationFrame(this.deferRaf2);
    if (this.deferTimer) clearTimeout(this.deferTimer);
    this.controller.abort();
  }
}
