import {HEIGHT, WIDTH} from './paint';

const STORAGE_PREFIX = 'racoon.proceduralStill.v1.';
const MAX_STILL_WIDTH = WIDTH / 2; // 793 (exact 1586:992)
const MAX_STILL_HEIGHT = HEIGHT / 2; // 496
const MAX_DATA_URL_LEN = 320_000;

interface StillEntry {
  source: HTMLCanvasElement | HTMLImageElement;
  quality: 'preview' | 'full';
}

const memoryCache = new Map<string, StillEntry>();
const pendingLoads = new Map<string, Promise<HTMLCanvasElement | HTMLImageElement | null>>();
const pendingSaves = new Set<string>();

function storageKey(key: string): string {
  return STORAGE_PREFIX + key;
}

function readStoredDataUrl(key: string): string | null {
  try {
    const raw = localStorage.getItem(storageKey(key));
    if (raw && raw.startsWith('data:image/')) return raw;
  } catch {
    // Ignore storage access failures in restricted WebViews.
  }
  return null;
}

function writeStoredDataUrl(key: string, dataUrl: string): void {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length > MAX_DATA_URL_LEN) return;
  try {
    localStorage.setItem(storageKey(key), dataUrl);
  } catch {
    // Quota exceeded or disabled storage — RAM cache still works.
  }
}

export function getProceduralStill(key: string): HTMLCanvasElement | HTMLImageElement | null {
  return memoryCache.get(key)?.source ?? null;
}

export function hasFullProceduralStill(key: string): boolean {
  return memoryCache.get(key)?.quality === 'full';
}

export function loadProceduralStill(key: string): Promise<HTMLCanvasElement | HTMLImageElement | null> {
  const existing = memoryCache.get(key);
  if (existing) return Promise.resolve(existing.source);
  const inflight = pendingLoads.get(key);
  if (inflight) return inflight;
  if (typeof Image === 'undefined') return Promise.resolve(null);
  const dataUrl = readStoredDataUrl(key);
  if (!dataUrl) return Promise.resolve(null);
  const promise = new Promise<HTMLCanvasElement | HTMLImageElement | null>(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      pendingLoads.delete(key);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        if (!memoryCache.has(key)) {
          memoryCache.set(key, {source: img, quality: 'preview'});
        }
        resolve(memoryCache.get(key)!.source);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      pendingLoads.delete(key);
      resolve(null);
    };
    img.src = dataUrl;
  });
  pendingLoads.set(key, promise);
  return promise;
}

export function warmProceduralStill(key: string): void {
  if (!key || memoryCache.has(key) || pendingLoads.has(key)) return;
  void loadProceduralStill(key);
}

/** Retain a compact copy of a runtime-painted procedural still in memory and
 * persist a compressed JPEG copy asynchronously so subsequent locks and cold
 * launches paint frame 0 immediately without waiting on full-res workers. */
export function saveProceduralStill(
  key: string,
  source: HTMLCanvasElement,
  quality: 'preview' | 'full',
): void {
  if (!key || !source.width || !source.height || typeof document === 'undefined') return;
  const current = memoryCache.get(key);
  if (current?.quality === 'full' && quality === 'preview') return;

  const targetW = Math.min(source.width, MAX_STILL_WIDTH);
  const targetH = Math.min(source.height, MAX_STILL_HEIGHT);
  const copy = document.createElement('canvas');
  copy.width = targetW;
  copy.height = targetH;
  const ctx = copy.getContext('2d', {alpha: false});
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, targetW, targetH);

  // Release any superseded canvas backing store.
  if (current && current.source instanceof HTMLCanvasElement && current.source !== copy) {
    current.source.width = current.source.height = 0;
  }
  memoryCache.set(key, {source: copy, quality});

  if (pendingSaves.has(key)) return;
  pendingSaves.add(key);
  const persist = () => {
    pendingSaves.delete(key);
    const latest = memoryCache.get(key);
    if (!latest || !(latest.source instanceof HTMLCanvasElement) || !latest.source.width) return;
    try {
      // JPEG is universally supported and compact (~70-140 KB at 793x496) in macOS WKWebView,
      // whereas image/webp silently falls back to uncompressed PNG on older WebKit.
      const dataUrl = latest.source.toDataURL('image/jpeg', 0.82);
      writeStoredDataUrl(key, dataUrl);
    } catch {
      // Ignore canvas serialization errors.
    }
  };
  // The 60fps lock animation keeps the main thread active, so use a short timer
  // rather than requestIdleCallback (which would wait for its timeout).
  setTimeout(persist, 80);
}

/** Paint a cached 1586:992 procedural still onto a target canvas using the exact
 * same framing and flexible middle-span stretch as stage.ts. */
export function drawProceduralStill(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement | HTMLImageElement,
  pixelWidth: number,
  pixelHeight: number,
  frame: readonly [number, number, number, number],
  centreStart: number,
  centreEnd: number,
  spanOffsetFn: (x: number, extra: number) => number,
): void {
  const srcW = source instanceof HTMLCanvasElement ? source.width : source.naturalWidth;
  const srcH = source instanceof HTMLCanvasElement ? source.height : source.naturalHeight;
  if (!srcW || !srcH || !pixelWidth || !pixelHeight) return;
  const [x, y, w, h] = frame;
  const zoom = pixelHeight / h;
  const extra = w + x * 2 - WIDTH;
  ctx.save();
  ctx.setTransform(zoom, 0, 0, zoom, -x * zoom, -y * zoom);
  if (Math.abs(extra) < 0.01) {
    ctx.drawImage(source, 0, 0, WIDTH, HEIGHT);
  } else {
    const sx = srcW / WIDTH;
    let a = 0;
    for (const limit of [centreStart, centreEnd, WIDTH]) {
      if (limit <= a) continue;
      const l = a + spanOffsetFn(a, extra);
      const r = limit + spanOffsetFn(limit, extra);
      ctx.drawImage(source, a * sx, 0, (limit - a) * sx, srcH, l, 0, r - l, HEIGHT);
      a = limit;
    }
  }
  ctx.restore();
}
