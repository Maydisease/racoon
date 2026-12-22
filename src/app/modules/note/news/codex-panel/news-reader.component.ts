import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef,
  Input, NgZone, OnDestroy, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { ReaderFallbackComponent } from './reader-fallback.component';
import type { ReaderScene } from './reader/scene';
import { TPipe } from '../../../../share/i18n';

@Component({
  selector: 'racoon-news-reader',
  standalone: true,
  imports: [ReaderFallbackComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The renderer creates its own compositor layers. All styles are scoped to this host.
  encapsulation: ViewEncapsulation.None,
  template: `
    @if (fallback) {
      @defer (on immediate) {
        <racoon-reader-fallback [open]="panelOpen" />
      }
    } @else {
      <img #poster class="reader-poster" hidden alt="" draggable="false" decoding="async">
      <div #landscape class="reader-landscape" aria-hidden="true">
        <canvas class="reader-sun"></canvas>
        <canvas class="reader-hills"></canvas>
        <canvas class="reader-birds"></canvas>
      </div>
      <div class="reader-figure">
        <canvas #drawing class="reader-scene" tabindex="0" role="button" [attr.aria-label]="'news.companion.reader3dAria' | t"
          [attr.aria-description]="'news.companion.reader3dDesc' | t"></canvas>
      </div>
    }
  `,
  styleUrls: ['./news-reader.component.scss'],
})
export class NewsReaderComponent implements AfterViewInit, OnDestroy {
  @ViewChild('poster') private poster!: ElementRef<HTMLImageElement>;
  @ViewChild('landscape') private landscape!: ElementRef<HTMLElement>;
  @ViewChild('drawing') private drawing!: ElementRef<HTMLCanvasElement>;
  @Input() set open(value: boolean) {
    this.panelOpen = value;
    this.zone.runOutsideAngular(this.sync);
  }

  protected panelOpen = false;
  protected fallback = false;
  private inView = false;
  private scene?: ReaderScene;
  private loading?: AbortController;
  private readonly events = new AbortController();
  private visibility?: IntersectionObserver;
  private occlusion?: MutationObserver;

  constructor(
    private zone: NgZone,
    private changes: ChangeDetectorRef,
    private host: ElementRef<HTMLElement>,
  ) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const canvas = this.drawing.nativeElement;
      this.visibility = new IntersectionObserver(entries => {
        this.inView = entries[entries.length - 1].isIntersecting;
        this.sync();
      });
      this.visibility.observe(this.host.nativeElement);
      this.occlusion = new MutationObserver(this.sync);
      for (const ancestor of ['.window', '.paper-stage', '.reader-slot']) {
        const parent = canvas.closest(ancestor);
        if (parent) this.occlusion.observe(parent, { attributeFilter: ['class', 'inert'] });
      }
      document.addEventListener('visibilitychange', this.sync, { signal: this.events.signal });
      // Keep the illustration visible while WebKit restores a lost GPU context.
      canvas.addEventListener('webglcontextlost', () => this.showPoster(true), { signal: this.events.signal });
      canvas.addEventListener('webglcontextrestored', () => this.showPoster(false), { signal: this.events.signal });
    });
  }

  ngOnDestroy(): void {
    this.disconnect();
    this.scene?.dispose();
    this.scene = undefined;
  }

  private disconnect(): void {
    this.events.abort();
    this.loading?.abort();
    this.visibility?.disconnect();
    this.occlusion?.disconnect();
  }

  private showPoster(visible: boolean): void {
    this.poster.nativeElement.hidden = !visible;
    this.landscape.nativeElement.hidden = visible;
  }

  private sync = () => {
    if (this.events.signal.aborted) return;
    // NewsDesk only removes is-opening-reader once the actual width/transform
    // transitions finish. This also gates a cached scene on a fast reopen.
    const host = this.host.nativeElement;
    const active = this.panelOpen && this.inView && !document.hidden &&
      !host.closest('[inert], .is-sizing, .is-opening-reader');
    if (this.scene) {
      this.scene.setActive(active);
    } else if (!active) {
      this.loading?.abort();
      this.loading = undefined;
      host.classList.remove('reader-loading');
      host.removeAttribute('aria-busy');
    } else if (!this.loading) {
      const controller = new AbortController();
      this.loading = controller;
      // Present the last layout frame before importing Three.js or decoding any assets.
      const frame = requestAnimationFrame(() => void this.mount(controller.signal));
      controller.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
    }
  };

  private async mount(signal: AbortSignal): Promise<void> {
    const host = this.host.nativeElement;
    try {
      host.setAttribute('aria-busy', 'true');
      const { createReader, prepareLandscape } = await import('./reader/scene');
      if (signal.aborted) return;
      const landscape = this.landscape.nativeElement;
      prepareLandscape(landscape);
      host.classList.add('reader-loading');
      this.poster.nativeElement.src = 'assets/news-reader/first-frame.webp';
      const scene = await createReader(this.drawing.nativeElement, signal);
      if (signal.aborted) {
        scene.dispose();
        return;
      }
      this.scene = scene;
      this.loading = undefined;
      this.showPoster(false);
      host.classList.replace('reader-loading', 'reader-ready');
      host.removeAttribute('aria-busy');
    } catch (error) {
      if (signal.aborted) return;
      this.disconnect();
      host.classList.remove('reader-loading');
      host.removeAttribute('aria-busy');
      console.warn('[NewsReader] 立体画面不可用，已切换到平面伴读。', error);
      this.zone.run(() => {
        this.fallback = true;
        this.changes.markForCheck();
      });
    }
  }
}
