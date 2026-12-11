import { Injectable } from '@angular/core';
import { db, FileItem, ImageConfigItem } from '../../../share/services/db.service';
import type { RacoonImageAssetInfo } from '../../../share/markdown-ast';

const DIRECT_URL_RE = /^(https?:\/\/|data:|blob:|asset:\/\/|tauri:\/\/|racoon-asset:\/\/)/i;
const RACOON_ASSET_ORIGIN = 'racoon-asset://localhost';
const MAX_FALLBACK_BLOB_CACHE = 96;

/**
 * Single source of truth for ALL note images, sidebar thumbnails, and image dimension configs.
 *
 * Performance guarantees:
 * 1. In Tauri desktop (`racoon-asset://` protocol), returns zero-copy native URLs synchronously
 *    (0ms, zero Base64, zero JSON IPC, zero JS Blob heap, native WKWebView async decode + cancel).
 * 2. Sidebar thumbnails use `/note-thumb/<hash>` (downscaled 160px ~4KB thumbnails cached encrypted
 *    in Rust) instead of decoding 5MB camera originals into 40×40px boxes.
 * 3. `image_config` is loaded ONCE into O(1) indexed maps — NEVER `db.getAll('image_config')` per image.
 * 4. Browser/mock fallback coalesces all concurrent hashes in a microtask into ONE indexed
 *    `db.getFilesByHashes` query and respects `AbortSignal` on rapid note switches.
 * 5. NEVER calls `db.getAll('file')` on any note-render or note-switch path.
 */
@Injectable({ providedIn: 'root' })
export class NoteAssetService {
  /** Fallback Blob URL LRU cache (used only when `racoon-asset://` custom protocol is unavailable). */
  private blobUrlByHash = new Map<string, string>();
  private missingHashes = new Set<string>();

  /** Microtask batch queue for fallback `db.getFilesByHashes` coalescing. */
  private pendingHashes = new Set<string>();
  private pendingWaiters = new Map<string, Array<(url: string | null) => void>>();
  private batchFlushScheduled = false;

  /** Indexed `image_config` cache (loaded once, updated incrementally on resize). */
  private imageConfigsLoaded = false;
  private imageConfigsPromise: Promise<void> | null = null;
  private configByNoteAndHash = new Map<string, ImageConfigItem>();
  private configByHash = new Map<string, ImageConfigItem>();

  constructor() {
    db.onResetForLock(() => this.clearAll());
  }

  public isProtocolReady(): boolean {
    return db.isAssetProtocolAvailable();
  }

  public normalizeHash(raw: string | null | undefined): string {
    const s = (raw || '').trim();
    if (!s || DIRECT_URL_RE.test(s)) {
      return '';
    }
    return s.replace(/^\/+/, '').split(/[?#]/)[0].trim();
  }

  /**
   * Synchronous zero-copy URL for full-resolution note images.
   * Returns immediately when `racoon-asset://` is available or when already cached as a Blob URL.
   */
  public getImageUrlSync(rawSrc: string | null | undefined): string | null {
    const trimmed = (rawSrc || '').trim();
    if (!trimmed) return null;
    if (DIRECT_URL_RE.test(trimmed)) return trimmed;
    const hash = this.normalizeHash(trimmed);
    if (!hash) return null;
    if (this.isProtocolReady()) {
      return `${RACOON_ASSET_ORIGIN}/note/${encodeURIComponent(hash)}`;
    }
    return this.touchBlobLru(hash);
  }

  /**
   * Synchronous zero-copy URL for sidebar 40×40px thumbnails.
   * Uses Rust's downscaled `/note-thumb/<hash>` endpoint in Tauri desktop.
   */
  public getThumbUrlSync(hash: string | null | undefined): string | null {
    const clean = this.normalizeHash(hash);
    if (!clean) return null;
    if (this.isProtocolReady()) {
      return `${RACOON_ASSET_ORIGIN}/note-thumb/${encodeURIComponent(clean)}`;
    }
    return this.touchBlobLru(clean);
  }

  public registerLocalFile(file: FileItem | null | undefined): string {
    if (!file?.hash) return '';
    this.missingHashes.delete(file.hash);
    if (this.isProtocolReady()) {
      return `${RACOON_ASSET_ORIGIN}/note/${encodeURIComponent(file.hash)}`;
    }
    const existing = this.touchBlobLru(file.hash);
    if (existing) return existing;
    if (file.url) {
      this.putBlobLru(file.hash, file.url);
      return file.url;
    }
    if (file.data && file.data.size > 0) {
      const url = URL.createObjectURL(file.data);
      this.putBlobLru(file.hash, url);
      return url;
    }
    return '';
  }

  public normalizeConfigHash(raw: string | null | undefined): string {
    const s = (raw || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) {
      return '';
    }
    if (/^https?:\/\//i.test(s)) {
      try {
        return new URL(s).pathname.replace(/^\/+/, '').trim();
      } catch {
        return '';
      }
    }
    if (/^racoon-asset:\/\//i.test(s)) {
      try {
        const path = new URL(s).pathname.replace(/^\/+/, '');
        const parts = path.split('/');
        return decodeURIComponent(parts[parts.length - 1] || '').trim();
      } catch {
        return '';
      }
    }
    return this.normalizeHash(s);
  }

  public getImageConfigSync(noteId: number | undefined, rawSrc: string): ImageConfigItem | undefined {
    const hash = this.normalizeConfigHash(rawSrc);
    if (!hash) return undefined;
    if (noteId !== undefined) {
      const exact = this.configByNoteAndHash.get(`${noteId}:${hash}`);
      if (exact) return exact;
    }
    return this.configByHash.get(hash);
  }

  public getImageWidthSync(noteId: number | undefined, rawSrc: string): number | undefined {
    const cfg = this.getImageConfigSync(noteId, rawSrc);
    return cfg && typeof cfg.width === 'number' && cfg.width > 0 ? cfg.width : undefined;
  }

  public ensureImageConfigsLoaded(force = false): Promise<void> {
    if (this.imageConfigsLoaded && !force) {
      return Promise.resolve();
    }
    if (!this.imageConfigsPromise || force) {
      this.imageConfigsPromise = db
        .getAll('image_config')
        .then((list) => {
          this.configByNoteAndHash.clear();
          this.configByHash.clear();
          for (const item of list) {
            if (!item.hash) continue;
            this.configByNoteAndHash.set(`${item.noteId}:${item.hash}`, item);
            if (!this.configByHash.has(item.hash)) {
              this.configByHash.set(item.hash, item);
            }
          }
          this.imageConfigsLoaded = true;
        })
        .catch(() => {})
        .finally(() => {
          this.imageConfigsPromise = null;
        });
    }
    return this.imageConfigsPromise;
  }

  public updateImageConfigInMemory(noteId: number, hash: string, width: number, height: number): void {
    const clean = this.normalizeConfigHash(hash);
    if (!clean) return;
    const key = `${noteId}:${clean}`;
    const existing = this.configByNoteAndHash.get(key) || this.configByHash.get(clean);
    const next: ImageConfigItem = existing
      ? { ...existing, noteId, hash: clean, width, height }
      : { noteId, hash: clean, width, height, createDate: Date.now() };
    this.configByNoteAndHash.set(key, next);
    this.configByHash.set(clean, next);
  }

  /**
   * Persist resized image dimensions to `image_config` using the cached O(1) index
   * (zero `db.getAll('image_config')` scans in editor/preview hot paths).
   */
  public async saveImageConfig(
    noteId: number,
    rawSrc: string,
    width: number,
    height: number,
  ): Promise<string | null> {
    const clean = this.normalizeConfigHash(rawSrc);
    if (!clean || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      return null;
    }
    await this.ensureImageConfigsLoaded();
    const key = `${noteId}:${clean}`;
    const existing = this.configByNoteAndHash.get(key);
    this.updateImageConfigInMemory(noteId, clean, width, height);

    if (existing?.id !== undefined) {
      await db.update('image_config', existing.id, { width, height });
      return clean;
    }

    const created = await new Promise<ImageConfigItem | null>((resolve) => {
      db.add(
        'image_config',
        {
          noteId,
          hash: clean,
          width,
          height,
          createDate: Date.now(),
        },
        (saved) => resolve(saved || null),
      );
    });
    if (created) {
      this.configByNoteAndHash.set(key, created);
      this.configByHash.set(clean, created);
    }
    return clean;
  }

  /**
   * Synchronous fast-path for `RacoonImage` NodeView: returns immediately if URL is already known
   * AND image configs have been hydrated, avoiding any loading-placeholder layout flicker.
   */
  public resolveImageSync(rawSrc: string, noteId?: number): RacoonImageAssetInfo | null {
    const url = this.getImageUrlSync(rawSrc);
    if (!url) return null;
    if (!this.imageConfigsLoaded && !DIRECT_URL_RE.test(rawSrc)) {
      return null;
    }
    return {
      url,
      width: this.getImageWidthSync(noteId, rawSrc),
    };
  }

  /**
   * Async abortable image resolver for `RacoonImage` NodeView & fallback environments.
   * Aborts cleanly when `signal` fires on rapid note switch.
   */
  public async resolveImageAsync(
    rawSrc: string,
    noteId?: number,
    signal?: AbortSignal,
  ): Promise<RacoonImageAssetInfo | null> {
    if (!rawSrc || signal?.aborted) return null;
    if (DIRECT_URL_RE.test(rawSrc.trim())) {
      return { url: rawSrc.trim() };
    }
    const hash = this.normalizeHash(rawSrc);
    if (!hash) return null;

    if (!this.imageConfigsLoaded) {
      await this.ensureImageConfigsLoaded();
      if (signal?.aborted) return null;
    }

    const syncUrl = this.getImageUrlSync(hash);
    if (syncUrl) {
      return {
        url: syncUrl,
        width: this.getImageWidthSync(noteId, hash),
      };
    }

    if (this.missingHashes.has(hash)) {
      return { url: '', failed: true };
    }

    const url = await this.fetchHashCoalesced(hash, signal);
    if (signal?.aborted) return null;
    if (!url) {
      return { url: '', failed: true };
    }
    return {
      url,
      width: this.getImageWidthSync(noteId, hash),
    };
  }

  /** Clears negative cache entries after new files are uploaded or synced. */
  public notifyFilesChanged(): void {
    this.missingHashes.clear();
  }

  /** Clears all cached URLs & configs on app lock. */
  public clearAll(): void {
    for (const url of this.blobUrlByHash.values()) {
      if (url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      }
    }
    this.blobUrlByHash.clear();
    this.missingHashes.clear();
    this.configByNoteAndHash.clear();
    this.configByHash.clear();
    this.imageConfigsLoaded = false;
    this.imageConfigsPromise = null;
  }

  private fetchHashCoalesced(hash: string, signal?: AbortSignal): Promise<string | null> {
    if (signal?.aborted) {
      return Promise.resolve(null);
    }
    return new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (url: string | null) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        resolve(url);
      };
      const onAbort = () => finish(null);
      signal?.addEventListener('abort', onAbort, { once: true });

      const list = this.pendingWaiters.get(hash) || [];
      list.push(finish);
      this.pendingWaiters.set(hash, list);
      this.pendingHashes.add(hash);

      if (!this.batchFlushScheduled) {
        this.batchFlushScheduled = true;
        Promise.resolve().then(() => {
          void this.flushPendingBatch();
        });
      }
    });
  }

  private async flushPendingBatch(): Promise<void> {
    this.batchFlushScheduled = false;
    const hashes = new Set(this.pendingHashes);
    this.pendingHashes.clear();
    if (!hashes.size) return;

    const waitersSnapshot = new Map<string, Array<(url: string | null) => void>>();
    for (const h of hashes) {
      const list = this.pendingWaiters.get(h);
      if (list) {
        waitersSnapshot.set(h, list);
        this.pendingWaiters.delete(h);
      }
    }

    try {
      const files = await db.getFilesByHashes(hashes);
      const found = new Map<string, string>();
      for (const file of files) {
        if (!file.hash) continue;
        const url = this.registerLocalFile(file);
        if (url) {
          found.set(file.hash, url);
        }
      }
      for (const h of hashes) {
        const url = found.get(h) || null;
        if (!url) {
          this.missingHashes.add(h);
        }
        const waiters = waitersSnapshot.get(h);
        if (waiters) {
          for (const cb of waiters) {
            cb(url);
          }
        }
      }
    } catch {
      for (const h of hashes) {
        const waiters = waitersSnapshot.get(h);
        if (waiters) {
          for (const cb of waiters) {
            cb(null);
          }
        }
      }
    }
  }

  private touchBlobLru(hash: string): string | null {
    const hit = this.blobUrlByHash.get(hash);
    if (!hit) return null;
    this.blobUrlByHash.delete(hash);
    this.blobUrlByHash.set(hash, hit);
    return hit;
  }

  private putBlobLru(hash: string, url: string): void {
    if (this.blobUrlByHash.has(hash)) {
      const prev = this.blobUrlByHash.get(hash);
      if (prev && prev !== url && prev.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prev);
        } catch {}
      }
      this.blobUrlByHash.delete(hash);
    } else if (this.blobUrlByHash.size >= MAX_FALLBACK_BLOB_CACHE) {
      const oldestKey = this.blobUrlByHash.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestUrl = this.blobUrlByHash.get(oldestKey);
        this.blobUrlByHash.delete(oldestKey);
        if (oldestUrl && oldestUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(oldestUrl);
          } catch {}
        }
      }
    }
    this.blobUrlByHash.set(hash, url);
  }
}
