import {ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnDestroy, inject} from '@angular/core';
import {createGlassBackdrop} from '../../../share/components/liquidGlass/liquid-glass-renderer';
import {SNOW_CARD} from './snow-card-glass';

const KEEP_WARM_MS = 60_000;
const SCENE_URL = 'assets/themes/snow/snow-landscape.svg';

// Reuse one detached illustration and its two blur passes on a quick return.
// Never keep a component, card, foreground canvas or event handler here.
class SnowSurface {
  private static spare?: SnowSurface;
  private expiry = 0;
  readonly canvas = document.createElement('canvas');
  readonly svg = fetch(SCENE_URL).then(r => r.ok ? r.text() : '').catch(() => '');
  readonly wall = document.createElement('canvas');
  width = 0;
  height = 0;
  dpr = 0;
  gpu?: ReturnType<typeof createGlassBackdrop>;

  static take() {
    const surface = this.spare ?? new SnowSurface();
    this.spare = undefined;
    clearTimeout(surface.expiry);
    return surface;
  }

  constructor() {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    this.wall.style.cssText = this.canvas.style.cssText;
  }

  resize(image: ImageBitmap, width: number, height: number, dpr: number) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.wall.width = image.width;
    this.wall.height = image.height;
    const target = this.wall.getContext('bitmaprenderer');
    if (target) {
      target.transferFromImageBitmap(image);
    } else {
      this.wall.getContext('2d')!.drawImage(image, 0, 0);
      image.close();
    }

    this.canvas.width = Math.ceil(width * 1.25);
    this.canvas.height = Math.ceil(height * 1.25);
    this.gpu ??= createGlassBackdrop(this.canvas, () => this.destroy());
  }

  release() {
    this.canvas.remove();
    this.wall.remove();
    if (!this.gpu) return;
    this.gpu.clearBackdrop();
    SnowSurface.spare?.destroy();
    SnowSurface.spare = this;
    this.expiry = window.setTimeout(() => this.destroy(), KEEP_WARM_MS);
  }

  destroy() {
    if (SnowSurface.spare === this) SnowSurface.spare = undefined;
    clearTimeout(this.expiry);
    this.gpu?.destroy();
    this.gpu = undefined;
    this.canvas.remove();
    if (!this.wall.isConnected) this.wall.width = 0;
  }
}

@Component({
  selector: 'vault-snow-landscape',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {'aria-hidden': 'true'},
})
export class SnowLandscapeComponent implements OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly scene = this.zone.runOutsideAngular(() => SnowSurface.take());
  private buffer = new Float32Array(64 * 7);
  private opacity = 0;
  private length = 0;
  private zoom = 1;
  private timer = 0;
  private revision = 0;
  private width = 0;
  private height = 0;
  private dpr = 0;

  constructor() {
    this.host.append(this.scene.wall, this.scene.canvas);
  }

  @Input() set tintOpacity(opacity: number) {
    this.opacity = opacity;
    this.present();
  }

  // Only geometry and RGB cross this boundary. The texture is made from the SVG alone.
  begin(width: number, height: number, zoom: number, dpr: number) {
    this.length = 0;
    this.zoom = zoom;
    if (width === this.width && height === this.height && this.dpr === dpr) return;
    this.dpr = dpr;
    this.width = width;
    this.height = height;
    const scene = this.scene;
    const revision = ++this.revision;
    clearTimeout(this.timer);
    if (scene.gpu && scene.width === width && scene.height === height && scene.dpr === dpr) return;
    this.zone.runOutsideAngular(() => {
      this.timer = window.setTimeout(() => this.resize(revision), scene.gpu ? 120 : 0);
    });
  }

  add(x: number, y: number, width: number, height: number, tint: {r: number; g: number; b: number}) {
    if (this.length === this.buffer.length) {
      const next = new Float32Array(this.length * 2);
      next.set(this.buffer);
      this.buffer = next;
    }
    this.buffer[this.length++] = x;
    this.buffer[this.length++] = y;
    this.buffer[this.length++] = width;
    this.buffer[this.length++] = height;
    this.buffer[this.length++] = tint.r;
    this.buffer[this.length++] = tint.g;
    this.buffer[this.length++] = tint.b;
  }

  private async resize(revision: number) {
    try {
      const svg = await this.scene.svg;
      if (this.revision !== revision) return;
      const {width, height, dpr} = this;
      // Explicit intrinsic dimensions keep the SVG's nested, aspect-fitted trees in
      // place. A percentage-only SVG falls back to a 300x150 viewport in WebKit.
      const image = new Image();
      const sized = svg.replace('width="100%" height="100%"',
        `width="${Math.ceil(width * dpr)}" height="${Math.ceil(height * dpr)}"`);
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
      await image.decode();
      if (this.revision !== revision) return;
      const bitmap = await createImageBitmap(image);
      if (this.revision !== revision) return bitmap.close();
      // Keep the first foreground paint independent of the synchronous
      // WebGL texture upload. Let WebKit finish rasterising the SVG first.
      if (!this.scene.gpu) {
        await new Promise(requestAnimationFrame);
        if (this.revision !== revision) return bitmap.close();
      }
      this.scene.resize(bitmap, width, height, dpr);
      this.present();
    } catch {
      if (this.revision !== revision) return;
      this.scene.destroy();
      // Keep the vector illustration visible on WebViews without ImageBitmap.
      if (!this.scene.width) {
        this.scene.wall.remove();
        this.host.style.background = `url("${SCENE_URL}") center/100% 100% no-repeat`;
      }
    }
  }

  present() {
    const {gpu, wall, width, height} = this.scene;
    if (!gpu || !this.width) return;
    try {
      gpu.drawBackdrop(wall, width, height, this.buffer.subarray(0, this.length),
        SNOW_CARD.radius * this.zoom, SNOW_CARD.blur, SNOW_CARD.bend, this.opacity);
    } catch {
      this.scene.destroy();
    }
  }

  ngOnDestroy() {
    this.revision++;
    clearTimeout(this.timer);
    this.zone.runOutsideAngular(() => this.scene.release());
  }
}
