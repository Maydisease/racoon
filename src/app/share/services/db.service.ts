import {invoke} from '@tauri-apps/api/tauri';
import {i18nT} from '../i18n';
import {markStartup} from '../utils/startup-trace';

export interface NoteItem {
  id?: number;
  title?: string;
  content: string;
  contentLength?: number;
  contentHash?: string;
  desc?: string;
  hash?: string;
  thumbUrl?: string;
  thumbHash?: string;
  unread?: number;
  isDelete?: boolean;
  createDate?: number;
  updateDate?: number;
  lastVisitDate?: number;
  /** 离线持久化 Yjs CRDT 状态向量（Base64），用于断网双端并发修改的无感段落级合并 */
  yjsStateB64?: string;
  /** 仅内存态标记：列表摘要已剥离大正文，真正打开该笔记时按 id 按需加载完整 content */
  __contentDeferred?: boolean;
}

export interface NoteSearchHit {
  id: number;
  title: string;
  snippet: string;
  matchCount: number;
  titleMatched: boolean;
  updateDate: number;
  createDate: number;
}

export interface NoteSearchResponse {
  totalNotes: number;
  totalMatches: number;
  hits: NoteSearchHit[];
}

export interface NoteVisits {
  id?: number;
  nodeHash?: string;
  count: number;
  updateDate?: number;
}

export interface FileData {
  base64: string;
  type: string;
  name: string;
  size: number;
  lastModified: number;
}

export interface FileItem {
  id?: number;
  name: string;
  data: File;
  fileData?: FileData;
  url?: string;
  hash: string;
  isTemp?: boolean;
  isDelete?: boolean;
  createDate: number;
  updateDate: number;
}

export interface ImageConfigItem {
  id?: number;
  noteId: number;
  hash: string;
  createDate: number;
  width: number;
  height: number;
}

interface TableMap {
  note: NoteItem;
  file: FileItem;
  note_visits: NoteVisits;
  image_config: ImageConfigItem;
}

interface NoteStoreStatus {
  migrated: boolean;
  noteCount: number;
  fileCount: number;
  imageConfigCount: number;
  visitCount: number;
  assetProtocolEnabled?: boolean;
}

interface NoteFileDto {
  id?: number;
  name: string;
  mime: string;
  size: number;
  lastModified: number;
  hash: string;
  url?: string;
  base64?: string;
  isTemp?: boolean;
  isDelete?: boolean;
  createDate: number;
  updateDate: number;
}

const tables = ['note', 'file', 'image_config', 'note_visits'] as const;
type Table = typeof tables[number];

function hasTauriIpc(): boolean {
  return typeof window !== 'undefined' && !!(window as any).__TAURI_IPC__;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error(i18nT('common.readFileFailed')));
    reader.readAsDataURL(blob);
  });
}

function base64ToFile(base64: string, name: string, mime: string, lastModified: number): File {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const bin = atob(clean);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], name || 'file', {
    type: mime || 'application/octet-stream',
    lastModified: lastModified || Date.now(),
  });
}

function openLegacyIndexedDbIfPresent(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let createdFresh = false;
    const req = indexedDB.open('NOTE_TABLE', 14);
    req.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if ((event as IDBVersionChangeEvent).oldVersion === 0) {
        createdFresh = true;
      }
      tables.forEach((tableName) => {
        if (!db.objectStoreNames.contains(tableName)) {
          db.createObjectStore(tableName, {keyPath: 'id', autoIncrement: true});
        }
      });
    };
    req.onsuccess = () => {
      const db = req.result;
      if (createdFresh) {
        db.close();
        try {
          indexedDB.deleteDatabase('NOTE_TABLE');
        } catch {}
        resolve(null);
        return;
      }
      resolve(db);
    };
    req.onerror = () => resolve(null);
  });
}

function readAllFromLegacyIdb<T>(database: IDBDatabase, storeName: Table): Promise<T[]> {
  return new Promise((resolve, reject) => {
    if (!database.objectStoreNames.contains(storeName)) {
      resolve([]);
      return;
    }
    const tx = database.transaction([storeName], 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result ?? []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

function deleteLegacyIndexedDb(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    try {
      const req = indexedDB.deleteDatabase('NOTE_TABLE');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

export class DbService {
  public db: IDBDatabase | undefined = undefined;
  public isCreateTablesDone = false;
  public tables = tables;
  public tableCreateCount = 0;

  private rustReady = false;
  private assetProtocolEnabled = false;
  private switchGuardChecker: (() => boolean) | null = null;
  private lockListeners = new Set<() => void>();
  private readyPromise: Promise<void> | null = null;
  private noteSummariesCache: NoteItem[] | null = null;
  private noteSummariesInFlight: Promise<NoteItem[]> | null = null;
  private fileSummariesCache: FileItem[] | null = null;
  private fileSummariesInFlight: Promise<FileItem[]> | null = null;
  private recentFullNoteCache = new Map<number, NoteItem>();
  private static readonly MAX_RECENT_FULL_NOTE_CACHE = 3;
  private fileObjectCache = new Map<string, File>();
  private static readonly MAX_FILE_OBJECT_CACHE = 24;

  private putRecentFullNote(note: NoteItem | null | undefined): void {
    if (!note || !note.id || note.__contentDeferred) {
      return;
    }
    const id = note.id;
    if (this.recentFullNoteCache.has(id)) {
      this.recentFullNoteCache.delete(id);
    } else if (this.recentFullNoteCache.size >= DbService.MAX_RECENT_FULL_NOTE_CACHE) {
      const oldest = this.recentFullNoteCache.keys().next().value;
      if (oldest !== undefined) {
        this.recentFullNoteCache.delete(oldest);
      }
    }
    this.recentFullNoteCache.set(id, {...note, __contentDeferred: false});
  }

  /**
   * 命中近期已打开笔记的内存缓存（严格核对 contentHash / updateDate / contentLength，
   * 仅当完全未变更时直接复用，彻底避免高频切换 20MB 笔记时反复触发 20MB Tauri IPC evaluateJavaScript 卡顿）。
   */
  public getCachedNoteIfFresh(id: number, summary?: NoteItem | null): NoteItem | null {
    const cached = this.recentFullNoteCache.get(id);
    if (!cached || !summary) {
      return null;
    }
    if (summary.contentHash && cached.contentHash && summary.contentHash !== cached.contentHash) {
      this.recentFullNoteCache.delete(id);
      return null;
    }
    if (
      summary.updateDate !== undefined &&
      cached.updateDate !== undefined &&
      summary.updateDate !== cached.updateDate
    ) {
      this.recentFullNoteCache.delete(id);
      return null;
    }
    if (
      summary.contentLength !== undefined &&
      cached.content.length !== summary.contentLength
    ) {
      this.recentFullNoteCache.delete(id);
      return null;
    }
    // Refresh LRU order
    this.recentFullNoteCache.delete(id);
    this.recentFullNoteCache.set(id, cached);
    return {
      ...cached,
      ...summary,
      content: cached.content,
      contentLength: cached.content.length,
      __contentDeferred: false,
    };
  }

  private invalidateTableCache(tableName: Table) {
    if (tableName === 'note') {
      this.noteSummariesCache = null;
      this.noteSummariesInFlight = null;
    } else if (tableName === 'file') {
      this.fileObjectCache.clear();
      this.fileSummariesCache = null;
      this.fileSummariesInFlight = null;
    }
  }

  /** Clear all in-memory caches and readiness state on app lock/unlock transitions. */
  public resetForLock(): void {
    this.rustReady = false;
    this.assetProtocolEnabled = false;
    this.isCreateTablesDone = false;
    this.readyPromise = null;
    this.noteSummariesCache = null;
    this.noteSummariesInFlight = null;
    this.fileSummariesCache = null;
    this.fileSummariesInFlight = null;
    this.recentFullNoteCache.clear();
    this.fileObjectCache.clear();
    this.lockListeners.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }

  public onResetForLock(listener: () => void): () => void {
    this.lockListeners.add(listener);
    return () => this.lockListeners.delete(listener);
  }

  /** True when running inside Tauri with the zero-copy `racoon-asset://` URI scheme registered. */
  public isAssetProtocolAvailable(): boolean {
    return this.assetProtocolEnabled && hasTauriIpc();
  }

  /** Registers NoteActivationScheduler's switch-window checker for dev-mode anti-regression guards. */
  public setSwitchGuardChecker(checker: (() => boolean) | null): void {
    this.switchGuardChecker = checker;
  }

  private dtoToFileItem(dto: NoteFileDto): FileItem {
    const cacheKey = `${dto.id ?? ''}:${dto.updateDate}:${dto.hash}:${dto.size}`;
    let fileObj = this.fileObjectCache.get(cacheKey);
    if (fileObj) {
      // Refresh LRU order
      this.fileObjectCache.delete(cacheKey);
      this.fileObjectCache.set(cacheKey, fileObj);
    } else {
      if (dto.base64) {
        fileObj = base64ToFile(dto.base64, dto.name, dto.mime, dto.lastModified);
      } else {
        fileObj = new File([], dto.name || 'file', {
          type: dto.mime || 'application/octet-stream',
          lastModified: dto.lastModified || dto.updateDate || Date.now(),
        });
      }
      if (this.fileObjectCache.size >= DbService.MAX_FILE_OBJECT_CACHE) {
        const oldestKey = this.fileObjectCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.fileObjectCache.delete(oldestKey);
        }
      }
      this.fileObjectCache.set(cacheKey, fileObj);
    }
    return {
      id: dto.id,
      name: dto.name,
      data: fileObj,
      fileData: {
        name: dto.name,
        size: dto.size,
        type: dto.mime,
        lastModified: dto.lastModified,
        base64: dto.base64 || '',
      },
      url: dto.url || undefined,
      hash: dto.hash,
      isTemp: dto.isTemp,
      isDelete: dto.isDelete,
      createDate: dto.createDate,
      updateDate: dto.updateDate,
    };
  }

  private async fileItemToDto(item: Partial<FileItem>): Promise<NoteFileDto> {
    let base64: string | undefined;
    let mime = item.fileData?.type || 'application/octet-stream';
    let size = item.fileData?.size || 0;
    let lastModified = item.fileData?.lastModified || item.updateDate || Date.now();
    let name = item.name || item.fileData?.name || '';

    if (item.data instanceof Blob) {
      mime = item.data.type || mime;
      size = item.data.size;
      if (item.data instanceof File) {
        name = name || item.data.name;
        lastModified = item.data.lastModified || lastModified;
      }
      if (item.data.size > 0) {
        base64 = await blobToBase64(item.data);
      }
    } else if (item.fileData?.base64) {
      base64 = item.fileData.base64;
    }

    return {
      id: item.id,
      name,
      mime,
      size,
      lastModified,
      hash: item.hash || '',
      url: item.url,
      base64,
      isTemp: item.isTemp,
      isDelete: item.isDelete,
      createDate: item.createDate || Date.now(),
      updateDate: item.updateDate || Date.now(),
    };
  }

  private async ensureRustNoteStoreReady(): Promise<void> {
    const start = performance.now();
    markStartup('fe.note_store_ready_start');
    const status = await invoke<NoteStoreStatus>('note_store_status');
    this.assetProtocolEnabled = Boolean(status?.assetProtocolEnabled);
    if (status.migrated) {
      this.rustReady = true;
      this.isCreateTablesDone = true;
      markStartup('fe.note_store_ready_done', {
        migrated: true,
        noteCount: status.noteCount,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
      return;
    }

    // One-time verified migration from legacy WebView IndexedDB -> Rust SQLite + note_assets/
    const legacyDb = await openLegacyIndexedDbIfPresent();
    if (!legacyDb) {
      await invoke<NoteStoreStatus>('note_store_migrate_commit', {
        expected_notes: status.noteCount,
        expected_files: status.fileCount,
        expected_configs: status.imageConfigCount,
        expected_visits: status.visitCount,
      });
      this.rustReady = true;
      this.isCreateTablesDone = true;
      return;
    }

    try {
      const [notes, files, configs, visits] = await Promise.all([
        readAllFromLegacyIdb<NoteItem>(legacyDb, 'note'),
        readAllFromLegacyIdb<FileItem>(legacyDb, 'file'),
        readAllFromLegacyIdb<ImageConfigItem>(legacyDb, 'image_config'),
        readAllFromLegacyIdb<NoteVisits>(legacyDb, 'note_visits'),
      ]);

      const totalLegacy = notes.length + files.length + configs.length + visits.length;
      if (totalLegacy === 0) {
        legacyDb.close();
        await invoke<NoteStoreStatus>('note_store_migrate_commit', {
          expected_notes: status.noteCount,
          expected_files: status.fileCount,
          expected_configs: status.imageConfigCount,
          expected_visits: status.visitCount,
        });
        await deleteLegacyIndexedDb();
        this.rustReady = true;
        this.isCreateTablesDone = true;
        return;
      }

      await invoke('note_store_migrate_begin');

      // Migrate notes in chunks of 40 so huge notes never hit IPC memory spikes
      const NOTE_BATCH = 40;
      for (let i = 0; i < notes.length; i += NOTE_BATCH) {
        const chunk = notes.slice(i, i + NOTE_BATCH).map((n) => ({
          id: n.id,
          title: n.title ?? '',
          content: n.content ?? '',
          contentHash: n.contentHash ?? '',
          desc: n.desc ?? '',
          hash: n.hash ?? '',
          thumbUrl: n.thumbUrl ?? '',
          thumbHash: n.thumbHash ?? '',
          unread: n.unread ?? 0,
          isDelete: !!n.isDelete,
          createDate: n.createDate ?? 0,
          updateDate: n.updateDate ?? 0,
          lastVisitDate: n.lastVisitDate ?? 0,
        }));
        await invoke<number>('note_store_migrate_notes', {notes: chunk});
      }

      // Migrate files one-by-one into note_assets/
      for (const f of files) {
        const dto = await this.fileItemToDto(f);
        await invoke<string>('note_store_migrate_file', {file: dto});
      }

      if (configs.length > 0) {
        const cfgPayload = configs.map((c) => ({
          id: c.id,
          noteId: c.noteId,
          hash: c.hash || '',
          createDate: c.createDate || 0,
          width: c.width || 0,
          height: c.height || 0,
        }));
        await invoke<number>('note_store_migrate_image_configs', {configs: cfgPayload});
      }

      if (visits.length > 0) {
        const visitPayload = visits.map((v) => ({
          id: v.id,
          nodeHash: v.nodeHash ?? '',
          count: v.count ?? 0,
          updateDate: v.updateDate ?? 0,
        }));
        await invoke<number>('note_store_migrate_visits', {visits: visitPayload});
      }

      // Commit verifies exact row counts + disk assets before marking migrated
      await invoke<NoteStoreStatus>('note_store_migrate_commit', {
        expected_notes: notes.length,
        expected_files: files.length,
        expected_configs: configs.length,
        expected_visits: visits.length,
      });

      // Only delete legacy plaintext IndexedDB AFTER Rust commit & count verification succeeded
      legacyDb.close();
      await deleteLegacyIndexedDb();
      this.rustReady = true;
      this.isCreateTablesDone = true;
      markStartup('fe.note_store_migrated', {
        notes: notes.length,
        files: files.length,
        configs: configs.length,
        visits: visits.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
    } catch (err) {
      try {
        legacyDb.close();
      } catch {}
      throw err;
    }
  }

  private openBrowserFallbackIdb(): Promise<IDBDatabase> {
    if (this.db) {
      return Promise.resolve(this.db);
    }
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('NOTE_TABLE', 14);
      request.onupgradeneeded = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        this.tables.forEach((tableName) => {
          if (!this.db!.objectStoreNames.contains(tableName)) {
            this.db!.createObjectStore(tableName, {keyPath: 'id', autoIncrement: true});
          }
        });
      };
      request.onsuccess = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        this.isCreateTablesDone = true;
        resolve(this.db);
      };
      request.onerror = () => reject(request.error);
    });
  }

  ready(): Promise<void> {
    if (hasTauriIpc()) {
      if (this.rustReady) {
        return Promise.resolve();
      }
      if (!this.readyPromise) {
        this.readyPromise = this.ensureRustNoteStoreReady().catch((err) => {
          this.readyPromise = null;
          throw err;
        });
      }
      return this.readyPromise;
    }

    if (this.db) {
      return Promise.resolve();
    }
    if (!this.readyPromise) {
      this.readyPromise = this.openBrowserFallbackIdb()
        .then(() => undefined)
        .catch((err) => {
          this.readyPromise = null;
          throw err;
        });
    }
    return this.readyPromise;
  }

  createTable(callback?: () => void) {
    this.ready()
      .then(() => {
        this.isCreateTablesDone = true;
        callback && callback();
      })
      .catch(() => {
        // Keep silent if app is currently locked; caller will retry after unlock
      });
  }

  async get<K extends keyof TableMap>(tableName: K, id: number): Promise<TableMap[K] | undefined> {
    await this.ready();
    if (!hasTauriIpc()) {
      return new Promise((resolve, reject) => {
        const tx = this.db!.transaction([tableName], 'readonly');
        const req = tx.objectStore(tableName).get(id);
        req.onsuccess = () => resolve(req.result as TableMap[K] | undefined);
        req.onerror = () => reject(req.error);
      });
    }

    switch (tableName) {
      case 'note': {
        const row = await invoke<NoteItem | null>('note_store_get_note', {id});
        if (row) {
          this.putRecentFullNote(row);
        }
        return (row ?? undefined) as TableMap[K] | undefined;
      }
      case 'file': {
        const row = await invoke<NoteFileDto | null>('note_store_get_file', {id});
        return (row ? this.dtoToFileItem(row) : undefined) as TableMap[K] | undefined;
      }
      case 'image_config': {
        const row = await invoke<ImageConfigItem | null>('note_store_get_image_config', {id});
        return (row ?? undefined) as TableMap[K] | undefined;
      }
      case 'note_visits': {
        const row = await invoke<NoteVisits | null>('note_store_get_visit', {id});
        return (row ?? undefined) as TableMap[K] | undefined;
      }
      default:
        return undefined;
    }
  }

  add<K extends keyof TableMap>(
    tableName: K,
    payload: TableMap[K],
    callback?: (params: TableMap[K]) => void,
  ) {
    this.invalidateTableCache(tableName);
    void (async () => {
      await this.ready();
      if (!hasTauriIpc()) {
        const tx = this.db!.transaction([tableName], 'readwrite');
        const req = tx.objectStore(tableName).add(payload);
        req.onsuccess = (event) => {
          this.invalidateTableCache(tableName);
          const id = (event.target as IDBRequest).result;
          callback && callback({...payload, id});
        };
        return;
      }

      let created: TableMap[K];
      switch (tableName) {
        case 'note': {
          const n = payload as NoteItem;
          created = (await invoke<NoteItem>('note_store_add_note', {
            payload: {
              id: n.id,
              title: n.title ?? '',
              content: n.content ?? '',
              contentHash: n.contentHash ?? '',
              desc: n.desc ?? '',
              hash: n.hash ?? '',
              thumbUrl: n.thumbUrl ?? '',
              thumbHash: n.thumbHash ?? '',
              unread: n.unread ?? 0,
              isDelete: !!n.isDelete,
              createDate: n.createDate,
              updateDate: n.updateDate,
              lastVisitDate: n.lastVisitDate,
            },
          })) as TableMap[K];
          break;
        }
        case 'file': {
          const dto = await this.fileItemToDto(payload as FileItem);
          const saved = await invoke<NoteFileDto>('note_store_add_file', {payload: dto});
          created = this.dtoToFileItem(saved) as TableMap[K];
          break;
        }
        case 'image_config': {
          created = (await invoke<ImageConfigItem>('note_store_add_image_config', {
            payload,
          })) as TableMap[K];
          break;
        }
        case 'note_visits': {
          created = (await invoke<NoteVisits>('note_store_add_visit', {
            payload,
          })) as TableMap[K];
          break;
        }
      }
      this.invalidateTableCache(tableName);
      callback && callback(created!);
    })();
  }

  async delete<K extends keyof TableMap>(
    tableName: K,
    id: number,
    isTrue: boolean = false,
  ): Promise<any> {
    this.invalidateTableCache(tableName);
    await this.ready();
    if (!hasTauriIpc()) {
      return new Promise((resolve) => {
        if (!this.db) return resolve(false);
        const tx = this.db.transaction([tableName], 'readwrite');
        const store = tx.objectStore(tableName);
        if (isTrue) {
          const req = store.delete(id);
          req.onsuccess = () => {
            this.invalidateTableCache(tableName);
            resolve(true);
          };
          return;
        }
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const data = {...getReq.result, isDelete: true};
          const putReq = store.put(data);
          putReq.onsuccess = () => {
            this.invalidateTableCache(tableName);
            resolve(void 0);
          };
        };
      });
    }

    switch (tableName) {
      case 'note':
        this.recentFullNoteCache.delete(id);
        await invoke<boolean>('note_store_delete_note', {id, hard: isTrue});
        break;
      case 'file':
        await invoke<boolean>('note_store_delete_file', {id, hard: isTrue});
        break;
      case 'image_config':
        await invoke<boolean>('note_store_delete_image_config', {id});
        break;
      case 'note_visits':
        await invoke<boolean>('note_store_delete_visit', {id});
        break;
    }
    this.invalidateTableCache(tableName);
    return isTrue ? true : undefined;
  }

  async dedupTrashNotes(): Promise<{ removedCount: number; removedIds: number[]; removedHashes: string[] }> {
    await this.ready();
    if (!hasTauriIpc()) {
      return { removedCount: 0, removedIds: [], removedHashes: [] };
    }
    const res = await invoke<{ removedCount: number; removedIds: number[]; removedHashes: string[] }>(
      'note_store_dedup_trash',
    );
    if (res?.removedIds?.length) {
      for (const id of res.removedIds) {
        this.recentFullNoteCache.delete(id);
      }
      this.invalidateTableCache('note');
      this.invalidateTableCache('image_config');
      this.invalidateTableCache('note_visits');
    }
    return res || { removedCount: 0, removedIds: [], removedHashes: [] };
  }

  async update<K extends keyof TableMap>(
    tableName: K,
    id: number,
    payload: Partial<TableMap[K]>,
  ): Promise<any> {
    this.invalidateTableCache(tableName);
    await this.ready();
    if (!hasTauriIpc()) {
      return new Promise((resolve) => {
        if (!this.db) return resolve(undefined);
        const tx = this.db.transaction([tableName], 'readwrite');
        const store = tx.objectStore(tableName);
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const data = {...getReq.result, ...payload};
          const putReq = store.put(data);
          putReq.onsuccess = () => {
            this.invalidateTableCache(tableName);
            resolve({...payload, id});
          };
        };
      });
    }

    switch (tableName) {
      case 'note': {
        const patch = payload as Partial<NoteItem>;
        const cached = this.recentFullNoteCache.get(id);
        if (cached) {
          if (patch.content !== undefined || patch.yjsStateB64 !== undefined) {
            this.recentFullNoteCache.set(id, {
              ...cached,
              ...patch,
              content: patch.content !== undefined ? patch.content : cached.content,
              contentLength: patch.content !== undefined ? patch.content.length : cached.content.length,
              __contentDeferred: false,
            });
          } else {
            // 纯元数据更新（如 lastVisitDate / unread / title）：原位合并，保留已缓存的正文
            this.recentFullNoteCache.set(id, {...cached, ...patch});
          }
        }
        await invoke<NoteItem>('note_store_update_note', {id, patch: payload});
        break;
      }
      case 'file': {
        const f = payload as Partial<FileItem>;
        const patch: Record<string, any> = {};
        if (f.name !== undefined) patch['name'] = f.name;
        if (f.hash !== undefined) patch['hash'] = f.hash;
        if (f.url !== undefined) patch['url'] = f.url;
        if (f.isTemp !== undefined) patch['isTemp'] = f.isTemp;
        if (f.isDelete !== undefined) patch['isDelete'] = f.isDelete;
        if (f.updateDate !== undefined) patch['updateDate'] = f.updateDate;
        if (f.data instanceof Blob) {
          patch['mime'] = f.data.type || 'application/octet-stream';
          patch['size'] = f.data.size;
          patch['base64'] = f.data.size > 0 ? await blobToBase64(f.data) : '';
        }
        await invoke<NoteFileDto>('note_store_update_file', {id, patch});
        break;
      }
      case 'image_config':
        await invoke<ImageConfigItem>('note_store_update_image_config', {id, patch: payload});
        break;
      case 'note_visits':
        await invoke<NoteVisits>('note_store_update_visit', {id, patch: payload});
        break;
    }
    this.invalidateTableCache(tableName);
    return {...payload, id};
  }

  async find<K extends keyof TableMap>(
    tableName: K,
    condition: (item: TableMap[K]) => boolean,
  ): Promise<TableMap[K][]> {
    const all = await this.getAll(tableName);
    return all.filter(condition);
  }

  /**
   * 体检/AI 清理专用的截断正文读取（每篇最多 10KB 头+尾，永不把 20MB 正文与 Yjs 搬进 WebView 主线程）。
   */
  async getNoteAuditInputs(): Promise<NoteItem[]> {
    await this.ready();
    if (hasTauriIpc()) {
      return await invoke<NoteItem[]>('note_store_get_note_audit_inputs');
    }
    return await this.getAllNoteSummaries();
  }

  /**
   * 仅读取笔记轻量元数据摘要（SQL 层直接不查 content 列，绝不把几十 MB 的大文档正文装入内存）。
   */
  getAllNoteSummaries(): Promise<NoteItem[]> {
    if (this.noteSummariesCache) {
      return Promise.resolve(this.noteSummariesCache.map((row) => ({...row})));
    }
    if (this.noteSummariesInFlight) {
      return this.noteSummariesInFlight.then((rows) => rows.map((row) => ({...row})));
    }

    const promise = (async () => {
      await this.ready();
      if (!hasTauriIpc()) {
        return new Promise<NoteItem[]>((resolve, reject) => {
          const tx = this.db!.transaction(['note'], 'readonly');
          const req = tx.objectStore('note').openCursor();
          const rows: NoteItem[] = [];
          req.onsuccess = () => {
            const cursor = req.result;
            if (cursor) {
              const v = cursor.value as NoteItem;
              rows.push({
                id: v.id,
                title: v.title,
                content: '',
                contentLength: v.content?.length || 0,
                contentHash: v.contentHash,
                desc: v.desc,
                hash: v.hash,
                thumbUrl: v.thumbUrl,
                thumbHash: v.thumbHash,
                unread: v.unread,
                isDelete: v.isDelete,
                createDate: v.createDate,
                updateDate: v.updateDate,
                lastVisitDate: v.lastVisitDate,
                __contentDeferred: true,
              });
              cursor.continue();
            } else {
              this.noteSummariesCache = rows;
              resolve(rows);
            }
          };
          req.onerror = () => reject(req.error);
        });
      }

      const raw = await invoke<NoteItem[]>('note_store_get_note_summaries');
      const rows = raw.map((v) => ({
        ...v,
        content: '',
        __contentDeferred: true,
      }));
      this.noteSummariesCache = rows;
      return rows;
    })().finally(() => {
      this.noteSummariesInFlight = null;
    });

    this.noteSummariesInFlight = promise;
    return promise.then((rows) => rows.map((row) => ({...row})));
  }

  /**
   * 高性能全文检索：在 Tauri 端走 Rust 内存缓存索引（异步线程执行，毫秒级返回摘要片段，
   * 不再把全量笔记正文 JSON 搬运到前端）。
   */
  async searchNotes(query: string, limit = 80): Promise<NoteSearchResponse> {
    const trimmed = (query || '').trim();
    if (!trimmed) {
      return {totalNotes: 0, totalMatches: 0, hits: []};
    }

    await this.ready();
    if (hasTauriIpc()) {
      return await invoke<NoteSearchResponse>('note_store_search_notes', {
        query: trimmed,
        limit,
      });
    }

    // 非 Tauri 浏览器环境降级
    const all = await this.getAll('note');
    const terms = Array.from(new Set(trimmed.toLowerCase().split(/\s+/).filter(Boolean)));
    let totalNotes = 0;
    let totalMatches = 0;
    const hits: NoteSearchHit[] = [];

    for (const item of all) {
      if (item.isDelete || item.id === undefined) {
        continue;
      }
      const title = item.title || '';
      const plain = (item.content || '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/[#*`~>]+/g, ' ').replace(/\s+/g, ' ').trim();
      const titleLower = title.toLowerCase();
      const plainLower = plain.toLowerCase();
      let matched = true;
      let titleMatched = false;
      let matchCount = 0;

      for (const term of terms) {
        const inTitle = titleLower.includes(term);
        const inBody = plainLower.includes(term);
        if (!inTitle && !inBody) {
          matched = false;
          break;
        }
        if (inTitle) {
          titleMatched = true;
          matchCount += titleLower.split(term).length - 1;
        }
        if (inBody) {
          matchCount += plainLower.split(term).length - 1;
        }
      }
      if (!matched) {
        continue;
      }
      totalNotes += 1;
      totalMatches += matchCount;
      if (hits.length < limit) {
        let firstPos = -1;
        for (const term of terms) {
          const idx = plainLower.indexOf(term);
          if (idx >= 0 && (firstPos < 0 || idx < firstPos)) {
            firstPos = idx;
          }
        }
        const start = firstPos > 24 ? firstPos - 24 : 0;
        const end = Math.min(plain.length, (firstPos >= 0 ? firstPos : 0) + 180);
        const snippet = `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
        hits.push({
          id: item.id,
          title,
          snippet,
          matchCount,
          titleMatched,
          updateDate: item.updateDate || 0,
          createDate: item.createDate || 0,
        });
      }
    }

    return {totalNotes, totalMatches, hits};
  }

  async forEachRecord<K extends keyof TableMap>(
    tableName: K,
    visitor: (row: TableMap[K]) => void,
  ): Promise<void> {
    const all = await this.getAll(tableName);
    for (const row of all) {
      visitor(row);
    }
  }

  getCachedFileSummariesSync(): FileItem[] | null {
    return this.fileSummariesCache ? this.fileSummariesCache.map((row) => ({...row})) : null;
  }

  /**
   * 仅读取图片库轻量元数据摘要（SQL 层直接不读磁盘文件与 Base64，毫秒级返回，
   * 缩略图与原图统一走 `racoon-asset://localhost/note-thumb/<hash>` 零拷贝协议）。
   */
  getAllFileSummaries(): Promise<FileItem[]> {
    if (this.fileSummariesCache) {
      return Promise.resolve(this.fileSummariesCache.map((row) => ({...row})));
    }
    if (this.fileSummariesInFlight) {
      return this.fileSummariesInFlight.then((rows) => rows.map((row) => ({...row})));
    }

    const promise = (async () => {
      await this.ready();
      if (!hasTauriIpc()) {
        const rows = await this.getAll('file');
        const sorted = [...rows].sort((a, b) => (b.createDate || 0) - (a.createDate || 0));
        this.fileSummariesCache = sorted;
        return sorted;
      }
      const list = await invoke<NoteFileDto[]>('note_store_get_all_file_summaries');
      const rows = list.map((dto) => this.dtoToFileItem(dto));
      this.fileSummariesCache = rows;
      return rows;
    })().finally(() => {
      this.fileSummariesInFlight = null;
    });

    this.fileSummariesInFlight = promise;
    return promise.then((rows) => rows.map((row) => ({...row})));
  }

  async getFilesByHashes(hashes: Set<string>): Promise<FileItem[]> {
    if (!hashes.size) {
      return [];
    }
    await this.ready();
    if (!hasTauriIpc()) {
      const matched: FileItem[] = [];
      await this.forEachRecord('file', (file) => {
        if (file.hash && hashes.has(file.hash)) {
          matched.push(file);
        }
      });
      return matched;
    }

    const list = await invoke<NoteFileDto[]>('note_store_get_all_files', {
      hashes: Array.from(hashes),
    });
    return list.map((dto) => this.dtoToFileItem(dto));
  }

  async getAll<K extends keyof TableMap>(tableName: K): Promise<TableMap[K][]> {
    if (tableName === 'file' || tableName === 'note') {
      const duringSwitch = Boolean(this.switchGuardChecker?.());
      const stackTop = (new Error('NoteSwitchGuard').stack || '')
        .split('\n')
        .slice(1, 5)
        .map((s) => s.trim())
        .join(' <- ');
      if (duringSwitch) {
        console.warn(
          `[NoteSwitchGuard] Forbidden full-table scan db.getAll('${tableName}') triggered during active note switch! ${stackTop}`,
        );
      }
      if (hasTauriIpc()) {
        void invoke('note_switch_trace_log_ctrl', {
          line: `[db-full-scan] table=${tableName} duringSwitch=${duringSwitch} caller=${stackTop}`,
        }).catch(() => {});
      }
    }
    await this.ready();
    if (!hasTauriIpc()) {
      return new Promise<TableMap[K][]>((resolve, reject) => {
        const tx = this.db!.transaction([tableName], 'readonly');
        const req = tx.objectStore(tableName).getAll();
        req.onsuccess = () => resolve((req.result ?? []) as TableMap[K][]);
        req.onerror = () => reject(req.error);
      });
    }

    switch (tableName) {
      case 'note':
        return (await invoke<NoteItem[]>('note_store_get_all_notes')) as TableMap[K][];
      case 'file': {
        const list = await invoke<NoteFileDto[]>('note_store_get_all_files', {hashes: null});
        return list.map((dto) => this.dtoToFileItem(dto)) as TableMap[K][];
      }
      case 'image_config':
        return (await invoke<ImageConfigItem[]>(
          'note_store_get_all_image_configs',
        )) as TableMap[K][];
      case 'note_visits':
        return (await invoke<NoteVisits[]>('note_store_get_all_visits')) as TableMap[K][];
      default:
        return [];
    }
  }
}

const db = new DbService();
export {db};
