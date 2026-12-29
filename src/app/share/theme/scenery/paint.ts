/** Shared design space for the painted scenes. No image files, fonts or DOM
 * access in a painter. They also run in a dedicated OffscreenCanvas worker. */
export const WIDTH = 1586;
export const HEIGHT = 992;
export type Brush = CanvasRenderingContext2D;
type Bounds = readonly [number, number, number, number];
export type Painter = ((brush: Brush) => void) & {bounds?: Bounds; density?: number};
export type Cel = ImageBitmap | HTMLCanvasElement;

/** The same paper coordinate system on a smaller backing store. Reserve
 * texels for the strokes visible at the closest point of the camera move. */
export function crop(paint: Painter, bounds: Bounds, density = 1): Painter {
  return Object.assign((ctx: Brush) => paint(ctx), {bounds,density});
}

export function boundsOf(paint: Painter): Bounds {
  return paint.bounds ?? [0,0,WIDTH,HEIGHT];
}

function dimensions(paint: Painter, scale: number): [number,number] {
  const [, , w, h] = boundsOf(paint);
  const ratio = scale < 1 ? scale : Math.min(scale*(paint.density ?? 1), 3800/Math.max(w,h));
  return [Math.ceil(w*ratio),Math.ceil(h*ratio)];
}

export function randomStream(seed: number): () => number {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function paintLayer(surface: HTMLCanvasElement | OffscreenCanvas, paint: Painter, background = false) {
  const ctx = surface.getContext('2d', {willReadFrequently: background}) as Brush | null;
  if (!ctx) throw new Error('No painting surface');
  const [x,y,w,h] = boundsOf(paint);
  ctx.scale(surface.width / w, surface.height / h);
  ctx.translate(-x,-y);
  paint(ctx);
}

/** A plate worker is short-lived. A named job only paints the current
 * location, so a ten-minute story never holds its whole set in memory. */
interface PaintJob {
  scale: number;
  key: string;
  indices?: readonly number[];
  background?: boolean;
}

export function paintInWorker(source: readonly Painter[] | ((key: string) => readonly Painter[])) {
  if (typeof self.addEventListener === 'function') {
    self.addEventListener('unhandledrejection', () => {
      try { self.postMessage(null); } catch {}
    });
  }
  self.onmessage = ({data}: MessageEvent<number | PaintJob>) => {
    const produced: ImageBitmap[] = [];
    try {
      const scale = typeof data==='number' ? data : data.scale;
      const painters = typeof source==='function' ? source(typeof data==='number' ? '' : data.key) : source;
      const selected = typeof data==='number' || !data.indices ? painters : data.indices.map(i => painters[i]);
      const background = typeof data!=='number' && data.background;
      for (const paint of selected) {
        const surface = new OffscreenCanvas(...dimensions(paint,scale));
        // WKWebView shares the GPU command queue with the visible frame.
        // Rasterise the thousands of paths of a future scene on the CPU,
        // then upload each finished plate once for fast repeated blits.
        try {
          paintLayer(surface, paint, background);
          if (background) {
            const fast = new OffscreenCanvas(surface.width, surface.height);
            const ctx = fast.getContext('2d');
            if (ctx) {
              ctx.globalCompositeOperation = 'copy';
              ctx.drawImage(surface, 0, 0);
              surface.width = 0;
              produced.push(fast.transferToImageBitmap());
              continue;
            }
          }
          produced.push(surface.transferToImageBitmap());
        } catch (err) {
          surface.width = surface.height = 0;
          throw err;
        }
      }
      self.postMessage(produced, {transfer: produced});
    } catch {
      for (const bm of produced) {
        try { bm.close(); } catch {}
      }
      // Older WebKit builds expose OffscreenCanvas but lack some 2D methods.
      self.postMessage(null);
    }
  };
}

// Chromium can lose the GPU backing of a transferred OffscreenCanvas when
// its worker terminates. A first blit succeeds but a second frame, resize or
// restore then draws transparent pixels. Keep the producer until the last
// consumer has released its bitmap, including plates reused by the next cue.
const producers = new WeakMap<ImageBitmap, () => void>();

export function releaseLayers(layers: readonly Cel[]) {
  for (const layer of layers) {
    if ('close' in layer) {
      layer.close();
      producers.get(layer)?.();
      producers.delete(layer);
    } else layer.width = layer.height = 0;
  }
}

function requestLayers(makeWorker: () => Worker, job: number | PaintJob, signal: AbortSignal) {
  return new Promise<ImageBitmap[] | null>(resolve => {
    const worker = makeWorker();
    const finish = (result: ImageBitmap[] | null) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      if (result?.length) {
        let remaining = result.length;
        const release = () => { if (--remaining === 0) worker.terminate(); };
        for (const bitmap of result) producers.set(bitmap, release);
      } else worker.terminate();
      resolve(result);
    };
    const cancel = () => finish(null);
    // Some embedded WebViews do not dispatch an error if a worker fails
    // during startup. The foreground renderer can still draw the scene.
    const timeout = setTimeout(cancel, typeof job !== 'number' && job.background ? 30000 : 4500);
    signal.addEventListener('abort', cancel, {once: true});
    worker.onmessage = event => finish(event.data);
    worker.onerror = event => {
      event.preventDefault();
      cancel();
    };
    worker.onmessageerror = cancel;
    try {
      worker.postMessage(job);
    } catch {
      cancel();
    }
  });
}

export async function paintLayers(
  painters: readonly Painter[], makeWorker: () => Worker, scale: number, signal: AbortSignal, key?: string,
  indices?: readonly number[], background = false,
): Promise<Cel[]> {
  signal.throwIfAborted();
  const selected = key && indices ? indices.map(i => painters[i]) : painters;
  if (!selected.length) return [];
  if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
    // Split full-resolution 6-layer foreground lock scenes across two parallel workers;
    // keep small preview thumbnails (scale < 1) on a single worker to avoid GPU contention.
    if (!key && !indices && !background && scale >= 1 && selected.length === 6) {
      const slices: readonly (readonly number[])[] = [[0, 5], [1, 2, 3, 4]];
      const parts = await Promise.all(
        slices.map(slice =>
          requestLayers(makeWorker, {scale, key: '', indices: slice, background: false}, signal).catch(() => null),
        ),
      );
      if (!signal.aborted && parts.every((part, i) => part?.length === slices[i].length)) {
        const ordered = new Array<Cel>(selected.length);
        slices.forEach((slice, si) => {
          slice.forEach((targetIndex, j) => {
            ordered[targetIndex] = parts[si]![j];
          });
        });
        return ordered;
      }
      for (const part of parts) {
        if (part) releaseLayers(part);
      }
    } else {
      const layers = await requestLayers(makeWorker, key ? {scale,key,indices,background} : scale, signal).catch(() => null);
      if (layers?.length === selected.length && !signal.aborted) return layers;
      if (layers) releaseLayers(layers);
    }
  }
  // The same geometry works in WebViews without worker or transferable canvas
  // support. Yield between planes so the password field remains interactive.
  const result: HTMLCanvasElement[] = [];
  try {
    for (const paint of selected) {
      signal.throwIfAborted();
      await new Promise(resolve => setTimeout(resolve));
      signal.throwIfAborted();
      const surface = document.createElement('canvas');
      [surface.width,surface.height] = dimensions(paint,scale);
      result.push(surface);
      paintLayer(surface, paint);
    }
    return result;
  } catch (error) {
    releaseLayers(result);
    throw error;
  }
}
