import {ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnDestroy, inject} from '@angular/core';
import {createGlassBackdrop} from '../../../share/components/liquidGlass/liquid-glass-renderer';
import {SNOW_CARD} from './snow-card-glass';

const KEEP_WARM_MS = 60_000;
const DEFAULT_SCENE_URL = 'assets/themes/snow/snow-landscape.svg';
const svgTextCache = new Map<string, Promise<string>>();

function fetchSvg(url: string): Promise<string> {
  let cached = svgTextCache.get(url);
  if (!cached) {
    cached = fetch(url).then(r => r.ok ? r.text() : '').catch(() => '');
    svgTextCache.set(url, cached);
  }
  return cached;
}

// Reuse one detached illustration and its two blur passes on a quick return.
// Never keep a component, card, foreground canvas or event handler here.
class SnowSurface {
  private static spare?: SnowSurface;
  private expiry = 0;
  readonly canvas = document.createElement('canvas');
  readonly wall = document.createElement('canvas');
  sceneUrl = DEFAULT_SCENE_URL;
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

  resize(image: ImageBitmap, width: number, height: number, dpr: number, sceneUrl: string) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.sceneUrl = sceneUrl;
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
    this.gpu.invalidateBackdrop();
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
  private scene = this.zone.runOutsideAngular(() => SnowSurface.take());
  private buffer = new Float32Array(64 * 7);
  private opacity = 0;
  private length = 0;
  private zoom = 1;
  private timer = 0;
  private revision = 0;
  private width = 0;
  private height = 0;
  private dpr = 0;
  private revealed = false;
  private failed = false;
  private activeUrl = DEFAULT_SCENE_URL;
  onReady?: () => void;

  constructor() {
    this.host.style.visibility = 'hidden';
    this.host.append(this.scene.wall, this.scene.canvas);
  }

  @Input() set sceneUrl(url: string | undefined) {
    const next = (url || '').trim() || DEFAULT_SCENE_URL;
    if (next === this.activeUrl) return;
    this.activeUrl = next;
    if (this.failed) {
      // The failed surface released its WebGL context. A new illustration can
      // use the GPU again, but the detached canvas cannot be reused.
      this.scene = this.zone.runOutsideAngular(() => new SnowSurface());
      this.host.append(this.scene.wall, this.scene.canvas);
      this.host.style.background = '';
      this.failed = false;
    }
    if (this.width > 0 && this.height > 0 && this.dpr > 0) {
      const revision = ++this.revision;
      clearTimeout(this.timer);
      this.zone.runOutsideAngular(() => {
        void this.resize(revision);
      });
    }
  }

  isReadyFor(width: number, height: number, dpr: number): boolean {
    if (this.failed) return true;
    const scene = this.scene;
    return Boolean(
      scene.gpu &&
      scene.width === width &&
      scene.height === height &&
      scene.dpr === dpr &&
      scene.sceneUrl === this.activeUrl,
    );
  }

  @Input() set tintOpacity(opacity: number) {
    this.opacity = opacity;
    if (this.revealed) this.present();
  }

  // Only geometry and RGB cross this boundary. The texture is made from the SVG alone.
  begin(width: number, height: number, zoom: number, dpr: number) {
    this.length = 0;
    this.zoom = zoom;
    // sceneUrl already schedules a new raster for the current viewport. While it
    // decodes, scene.sceneUrl still points at the previous bitmap. Restarting on
    // every pan or tile frame can prevent a detailed illustration ever finishing.
    if (width === this.width && height === this.height && this.dpr === dpr) return;
    const sameScene = this.scene.sceneUrl === this.activeUrl;
    const hadSize = this.width > 0;
    this.dpr = dpr;
    this.width = width;
    this.height = height;
    if (this.failed) return;
    const scene = this.scene;
    const revision = ++this.revision;
    clearTimeout(this.timer);
    if (scene.gpu && scene.width === width && scene.height === height && scene.dpr === dpr && sameScene) return;
    // Debounce only live window drag-resizes; initial entry or theme switch must rasterize immediately so
    // stale landscape geometry never flashes on screen.
    const delay = hadSize && this.revealed && scene.gpu && sameScene ? 120 : 0;
    this.zone.runOutsideAngular(() => {
      if (delay === 0) {
        void this.resize(revision);
      } else {
        this.timer = window.setTimeout(() => void this.resize(revision), delay);
      }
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
    const url = this.activeUrl;
    try {
      const svg = await fetchSvg(url);
      if (this.revision !== revision) return;
      if (!svg) throw new Error('empty svg');
      const {width, height, dpr} = this;
      const pxW = Math.ceil(width * dpr);
      const pxH = Math.ceil(height * dpr);
      // Explicit intrinsic dimensions keep the SVG's nested, aspect-fitted elements in
      // place. A percentage-only SVG falls back to a 300x150 viewport in WebKit.
      const image = new Image();
      const sized = svg.includes('width="100%" height="100%"')
        ? svg.replace('width="100%" height="100%"', `width="${pxW}" height="${pxH}"`)
        : svg.replace(/<svg\b([^>]*)>/, `<svg$1 width="${pxW}" height="${pxH}">`);
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
      await image.decode();
      if (this.revision !== revision) return;
      const bitmap = await createImageBitmap(image);
      if (this.revision !== revision) return bitmap.close();
      this.scene.resize(bitmap, width, height, dpr, url);
      if (this.length > 0) {
        this.present();
      }
      this.onReady?.();
    } catch {
      if (this.revision !== revision) return;
      this.showFallback();
      this.onReady?.();
    }
  }

  private showFallback() {
    this.failed = true;
    // A cached bitmap may still depict the previous theme.
    this.scene.wall.remove();
    this.scene.destroy();
    this.host.style.background = `url("${this.activeUrl}") center/100% 100% no-repeat`;
    this.revealed = true;
    this.host.style.visibility = '';
  }

  present() {
    if (this.failed) return;
    const {gpu, wall} = this.scene;
    if (!gpu || !this.width || !this.height) return;
    if (!this.revealed && !this.isReadyFor(this.width, this.height, this.dpr)) return;
    try {
      // Always map card rectangles against the live viewport dimensions so the WebGL
      // refraction backdrop stays pixel-locked to foreground cards even during resize.
      gpu.drawBackdrop(wall, this.width, this.height, this.buffer.subarray(0, this.length),
        SNOW_CARD.radius * this.zoom, SNOW_CARD.blur, SNOW_CARD.bend, this.opacity);
      if (!this.revealed) {
        this.revealed = true;
        this.host.style.visibility = '';
      }
    } catch {
      this.showFallback();
    }
  }

  ngOnDestroy() {
    this.revision++;
    this.onReady = undefined;
    clearTimeout(this.timer);
    this.zone.runOutsideAngular(() => this.scene.release());
  }
}
