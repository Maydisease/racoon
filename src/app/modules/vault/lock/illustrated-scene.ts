import type {LoadLockMotion, LockMotion, LockSurface, PanelBounds} from '../../../share/theme/lock-motion';
import {centreEnd, centreStart, framing, spanOffset} from '../../../share/theme/scenery/stage';
import {drawProceduralStill, getProceduralStill, loadProceduralStill} from '../../../share/theme/scenery/still-cache';

async function decodeLayer(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.decoding = 'async';
  image.alt = '';
  image.draggable = false;
  image.src = url;
  await image.decode();
  return image;
}

/** One player per lock surface. The existing lock timer owns the clock. */
export class IllustratedScene {
  readonly fps = 60;
  private seconds = 0;
  private started = false;
  private disposed = false;
  private fill = false;
  private background?: HTMLImageElement;
  private images: HTMLImageElement[] = [];
  private motion?: LockMotion;
  private surface?: {node: HTMLCanvasElement; renderer: LockSurface};
  private surfaceLoad?: AbortController;
  private stillNode?: HTMLCanvasElement;
  private stillRequested = false;
  private failed = false;
  private software = false;
  private targetPanel?: PanelBounds;
  private panel?: PanelBounds;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly load: LoadLockMotion,
    private readonly folder: string,
    readonly procedural = false,
    private readonly cacheKey = '',
  ) {}

  get ready(): boolean { return !!this.motion || !!this.surface; }
  get unavailable(): boolean { return this.failed; }

  setPanel(top: number, bottom: number, left: number, snap = false): void {
    this.targetPanel = {top, bottom, left};
    // A paused scene has no next animation frame to finish a camera move.
    if (!this.panel || snap) this.panel = {top, bottom, left};
  }

  // Decode offscreen. Until every layer is ready the original complete
  // illustration stays visible, including on a missing chunk or image.
  async prepare(resume: () => void): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      const {motion} = await this.load();
      if (this.disposed) return;
      const files = 'background' in motion ? [motion.background, ...motion.layers] : motion.layers;
      const decoded = await Promise.all(files.map(file => decodeLayer(this.folder + file)));
      if (this.disposed) return;
      if ('createSurface' in motion) {
        // Retain Angular's scoped positioning without reusing the 2D context.
        const node = this.canvas.cloneNode(false) as HTMLCanvasElement;
        node.className = 'lock-scene motion-surface';
        node.dataset['scene'] = this.procedural ? 'procedural' : 'illustration';
        this.surfaceLoad = new AbortController();
        const signal = this.surfaceLoad.signal;
        const renderer = await motion.createSurface(node, decoded, signal, this.software, this.cacheKey || undefined);
        try {
          // A restored surface may be several minutes into the film. Wait for
          // the matching drawings before replacing a paused frame.
          if (this.seconds && !signal.aborted) await renderer.prepareAt?.(this.seconds);
        } catch (error) {
          renderer.destroy();
          throw error;
        }
        if (this.disposed || signal.aborted) {
          renderer.destroy();
          return;
        }
        this.surface = {node, renderer};
        node.addEventListener('webglcontextlost', () => {
          if (this.disposed || this.surface?.node !== node) return;
          if (this.procedural) {
            this.retryInCanvas(resume);
            return;
          }
          this.failed = true;
          this.showPoster();
          resume();
        }, {once: true});
      } else {
        const [background, ...images] = decoded;
        background.className = 'lock-forest motion-background';
        this.background = background;
        this.images = images;
        this.motion = motion;
      }
    } catch {
      if (this.disposed) return;
      if (this.procedural && !this.software && this.surfaceLoad) {
        this.retryInCanvas(resume);
        return;
      }
      this.failed = true;
      resume();
      return;
    }
    resume();
  }

  // A procedural scene cannot fall back to a poster. Rebuild the exact same
  // geometry on a new 2D surface if the graphics context fails or disappears.
  private retryInCanvas(resume: () => void) {
    this.surfaceLoad?.abort();
    // Keep the current beat, including when reduced motion froze the scene
    // in the middle of a gesture. A lost context isn't a new login.
    this.surface?.node.remove();
    this.surface?.renderer.destroy();
    this.surface = undefined;
    this.software = true;
    this.started = false;
    void this.prepare(resume);
  }

  scale(width: number, height: number): number {
    return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3_200_000 / Math.max(1, width * height)));
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, dt: number) {
    if (this.failed) return;
    if (this.surface) {
      const {node, renderer} = this.surface;
      this.seconds += dt;
      if (this.panel && this.targetPanel) {
        const f = dt > 0 ? 1 - Math.exp(-dt*8) : 0;
        this.panel.top += (this.targetPanel.top-this.panel.top)*f;
        this.panel.bottom += (this.targetPanel.bottom-this.panel.bottom)*f;
        this.panel.left += (this.targetPanel.left-this.panel.left)*f;
      }
      renderer.draw(this.seconds, this.canvas.width, this.canvas.height, this.panel);
      renderer.drawOverlay?.(ctx, this.seconds);
      if (!node.parentNode) {
        if (this.stillNode) node.dataset['fromStill'] = '1';
        this.canvas.before(node);
        this.clearStill();
      }
      return;
    }
    if (this.procedural) {
      this.paintStill();
      return; // Preserve the cached still or last complete frame during boot/recovery.
    }
    ctx.clearRect(0, 0, width, height);
    const {motion, background} = this;
    if (!motion || !background) return;
    // Mount the clean plate and its moving subjects in the same paint.
    if (!background.parentNode) {
      this.canvas.before(background);
      this.fill = getComputedStyle(background).objectFit === 'fill';
    }
    this.seconds += dt;
    const sx = width / motion.width;
    const sy = height / motion.height;
    ctx.save();
    if (this.fill) {
      ctx.scale(sx, sy);
    } else {
      const cover = Math.max(sx, sy);
      ctx.translate((width - motion.width * cover) / 2, (height - motion.height * cover) / 2);
      ctx.scale(cover, cover);
    }
    motion.draw(ctx, this.seconds, this.images);
    ctx.restore();
  }

  private paintStill(): void {
    if (!this.cacheKey || this.disposed || this.surface) return;
    const w = this.canvas.width, h = this.canvas.height;
    if (!w || !h) return;
    const source = getProceduralStill(this.cacheKey);
    if (!source) {
      if (!this.stillRequested) {
        this.stillRequested = true;
        void loadProceduralStill(this.cacheKey).then(loaded => {
          if (loaded && !this.disposed && !this.surface) this.paintStill();
        });
      }
      return;
    }
    if (!this.stillNode) {
      const node = this.canvas.cloneNode(false) as HTMLCanvasElement;
      node.className = 'lock-scene procedural-still';
      node.dataset['scene'] = 'procedural-still';
      this.stillNode = node;
    }
    if (this.stillNode.width !== w) this.stillNode.width = w;
    if (this.stillNode.height !== h) this.stillNode.height = h;
    const ctx = this.stillNode.getContext('2d', {alpha: false});
    if (!ctx) return;
    drawProceduralStill(ctx, source, w, h, framing(w, h), centreStart, centreEnd, spanOffset);
    if (!this.stillNode.parentNode && this.canvas.parentNode) {
      this.canvas.before(this.stillNode);
    }
  }

  private clearStill(): void {
    if (!this.stillNode) return;
    this.stillNode.remove();
    this.stillNode.width = this.stillNode.height = 0;
    this.stillNode = undefined;
  }

  showPoster() {
    this.clearStill();
    this.surface?.node.remove();
    this.background?.remove();
    this.seconds = 0;
  }

  destroy() {
    this.disposed = true;
    if (this.surface?.renderer.drawOverlay) {
      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.resetTransform();
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.restore();
      }
    }
    this.surfaceLoad?.abort();
    this.showPoster();
    this.surface?.renderer.destroy();
    this.surface = undefined;
    this.background = undefined;
    this.motion = undefined;
    this.images = [];
  }
}
