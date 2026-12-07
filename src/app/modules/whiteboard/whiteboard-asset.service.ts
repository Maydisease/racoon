import {Injectable} from '@angular/core';
import {Subject} from 'rxjs';
import {WhiteboardApi} from './whiteboard.api';
import {Invoke} from '../../share/services/invokeInterface.service';

const DISPLAY_MAX_EDGE = 1440;

export type AssetSyncState = 'uploading' | 'downloading' | 'ready' | 'error';

@Injectable({providedIn: 'root'})
export class WhiteboardAssetService {
  public readonly assetReady$ = new Subject<string>();
  public readonly assetState$ = new Subject<{assetId: string; state: AssetSyncState}>();
  private syncStates = new Map<string, AssetSyncState>();
  private urlCache = new Map<string, string>();
  private displayUrlCache = new Map<string, string>();
  private inflight = new Map<string, Promise<string>>();
  private displayInflight = new Map<string, Promise<string>>();
  private downscaleChain: Promise<void> = Promise.resolve();

  constructor(private api: WhiteboardApi) {}

  getSyncState(assetId: string): AssetSyncState | undefined {
    return this.syncStates.get((assetId || '').trim());
  }

  setSyncState(assetId: string, state: AssetSyncState): void {
    const clean = (assetId || '').trim();
    if (!clean) return;
    if (this.syncStates.get(clean) === state) return;
    this.syncStates.set(clean, state);
    this.assetState$.next({assetId: clean, state});
  }

  notifyAssetReady(assetId: string): void {
    const clean = (assetId || '').trim();
    if (!clean) return;
    this.syncStates.set(clean, 'ready');
    this.urlCache.delete(clean);
    this.displayUrlCache.delete(clean);
    this.assetState$.next({assetId: clean, state: 'ready'});
    this.assetReady$.next(clean);
  }

  async saveBlob(blob: Blob, fallbackName = 'screenshot.png'): Promise<{
    assetId: string;
    url: string;
    naturalWidth: number;
    naturalHeight: number;
    name: string;
  }> {
    const ext = this.extFromBlob(blob, fallbackName);
    const dataUrl = await this.blobToDataUrl(blob);
    const base64 = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : dataUrl;
    const meta = await this.api.saveAsset(base64, ext);

    let url = this.urlCache.get(meta.asset_id);
    if (!url) {
      url = URL.createObjectURL(blob);
      this.urlCache.set(meta.asset_id, url);
    }

    const dims = await this.measureImage(url);
    return {
      assetId: meta.asset_id,
      url,
      naturalWidth: dims.width,
      naturalHeight: dims.height,
      name: fallbackName,
    };
  }

  getCachedUrl(assetId: string): string | null {
    return this.urlCache.get(assetId) ?? null;
  }

  getCachedDisplayUrl(assetId: string): string | null {
    return this.displayUrlCache.get(assetId) ?? null;
  }

  async resolveUrl(assetId: string): Promise<string> {
    const existing = this.urlCache.get(assetId);
    if (existing) {
      return existing;
    }
    let pending = this.inflight.get(assetId);
    if (!pending) {
      pending = this.api
        .readAsset(assetId)
        .then(async (res) => {
          const blob = await this.base64ToBlobAsync(res.base64, res.mime);
          const url = URL.createObjectURL(blob);
          this.urlCache.set(assetId, url);
          return url;
        })
        .finally(() => {
          this.inflight.delete(assetId);
        });
      this.inflight.set(assetId, pending);
    }
    return pending;
  }

  /**
   * Returns a Retina-sharp display proxy URL (capped at 1920px longest edge) for canvas cards.
   * Prevents 4K/6K/8K photos from allocating 40–100 MB raw RGBA GPU textures while keeping
   * full original resolution intact for fullscreen preview, PNG export, and clipboard copy!
   */
  async resolveDisplayUrl(assetId: string, naturalWidth?: number, naturalHeight?: number): Promise<string> {
    const existing = this.displayUrlCache.get(assetId);
    if (existing) {
      return existing;
    }
    let pending = this.displayInflight.get(assetId);
    if (!pending) {
      pending = this.resolveUrl(assetId)
        .then(async (origUrl) => {
          if (
            naturalWidth &&
            naturalHeight &&
            Math.max(naturalWidth, naturalHeight) <= DISPLAY_MAX_EDGE
          ) {
            this.displayUrlCache.set(assetId, origUrl);
            return origUrl;
          }
          const downscaled = await this.downscaleIfNeeded(origUrl, DISPLAY_MAX_EDGE);
          this.displayUrlCache.set(assetId, downscaled);
          return downscaled;
        })
        .finally(() => {
          this.displayInflight.delete(assetId);
        });
      this.displayInflight.set(assetId, pending);
    }
    return pending;
  }

  async copyAssetImageToClipboard(assetId: string): Promise<boolean> {
    try {
      const res = await this.api.readAsset(assetId);
      let pngBase64 = res.base64;
      if (res.mime !== 'image/png') {
        const url = await this.resolveUrl(assetId);
        pngBase64 = await this.convertUrlToPngBase64(url);
      }
      const [err] = await Invoke.send<any, any>('easy_util_copy_image_ctrl', {base64: pngBase64});
      return !err;
    } catch {
      return false;
    }
  }

  private downscaleIfNeeded(url: string, maxEdge: number): Promise<string> {
    // Serialize proxy generation 1-at-a-time with a frame breather so multiple 4K/6K images
    // entering the viewport never stack decode/encode work onto the same animation frame!
    return new Promise((resolve) => {
      this.downscaleChain = this.downscaleChain
        .then(() => new Promise<void>((r) => setTimeout(r, 16)))
        .then(
          () =>
            new Promise<void>((done) => {
              const img = new Image();
              img.decoding = 'async';
              img.onload = () => {
                const w = img.naturalWidth || 0;
                const h = img.naturalHeight || 0;
                const longest = Math.max(w, h);
                if (!longest || longest <= maxEdge) {
                  resolve(url);
                  done();
                  return;
                }
                const scale = maxEdge / longest;
                const tw = Math.max(1, Math.round(w * scale));
                const th = Math.max(1, Math.round(h * scale));
                const canvas = document.createElement('canvas');
                canvas.width = tw;
                canvas.height = th;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                  resolve(url);
                  done();
                  return;
                }
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'medium';
                ctx.drawImage(img, 0, 0, tw, th);
                canvas.toBlob(
                  (blob) => {
                    resolve(blob ? URL.createObjectURL(blob) : url);
                    done();
                  },
                  'image/jpeg',
                  0.88,
                );
              };
              img.onerror = () => {
                resolve(url);
                done();
              };
              img.src = url;
            }),
        );
    });
  }

  private async base64ToBlobAsync(base64: string, mime: string): Promise<Blob> {
    try {
      const res = await fetch(`data:${mime};base64,${base64}`);
      return await res.blob();
    } catch {
      return this.base64ToBlob(base64, mime);
    }
  }

  private extFromBlob(blob: Blob, name: string): string {
    if (blob.type) {
      const sub = blob.type.split('/')[1]?.toLowerCase() || '';
      if (sub.includes('jpeg') || sub.includes('jpg')) return 'jpg';
      if (sub.includes('webp')) return 'webp';
      if (sub.includes('gif')) return 'gif';
      if (sub.includes('svg')) return 'svg';
      if (sub.includes('png')) return 'png';
    }
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot + 1).toLowerCase() : 'png';
  }

  private blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(blob);
    });
  }

  private base64ToBlob(base64: string, mime: string): Blob {
    const bin = atob(base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      arr[i] = bin.charCodeAt(i);
    }
    return new Blob([arr], {type: mime});
  }

  private measureImage(url: string): Promise<{width: number; height: number}> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          width: img.naturalWidth || 480,
          height: img.naturalHeight || 320,
        });
      };
      img.onerror = () => resolve({width: 480, height: 320});
      img.src = url;
    });
  }

  private convertUrlToPngBase64(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 1;
        canvas.height = img.naturalHeight || img.height || 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        resolve(dataUrl.split('base64,')[1] || '');
      };
      img.onerror = () => reject(new Error('image decode failed'));
      img.src = url;
    });
  }
}
