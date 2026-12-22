import {Injectable, NgZone, OnDestroy} from '@angular/core';
import {event as tauriEvent, shell} from '@tauri-apps/api';
import {UnlistenFn} from '@tauri-apps/api/event';
import {
  BookmarkApi,
  BookmarkBoard,
  BookmarkCategory,
  BookmarkImportReport,
  BookmarkItem,
  BookmarkSpace,
  ChromeProfileInfo,
  FaviconBatchEvent,
  FaviconDoneEvent,
} from './bookmark.api';
import {I18nService} from '../../share/i18n';

@Injectable({providedIn: 'root'})
export class BookmarkService implements OnDestroy {
  spaces: BookmarkSpace[] = [];
  categories: BookmarkCategory[] = [];
  items: BookmarkItem[] = [];

  loading = false;
  showLoadingSpinner = false;
  loaded = false;
  loadError = '';
  private loadInFlight: Promise<void> | null = null;
  private loadingSpinnerTimer: any = null;

  activeSpaceId = ''; // '' means 全部
  searchQuery = '';
  sortMode: 'manual' | 'recent' | 'frequent' = 'manual';
  onlyPinned = false;
  hideEmptyCategories = false;
  expandedCategoryIds = new Set<string>();
  lastMeasuredBoardWidth = 0;
  lastScrollTop = 0;

  /** IDs currently fetching title/favicon in background */
  fetchingItemIds = new Set<string>();

  /** Silent background favicon queue status (non-intrusive) */
  faviconQueueRunning = false;
  faviconQueueDone = 0;
  faviconQueueTotal = 0;

  toast: { text: string; tone: 'info' | 'success' | 'error' } | null = null;
  private toastTimer: any = null;
  private unlistenBatch: UnlistenFn | null = null;
  private unlistenDone: UnlistenFn | null = null;
  private unlistenCloudSync: UnlistenFn | null = null;
  private listenersReady = false;

  constructor(
    private api: BookmarkApi,
    private ngZone: NgZone,
    private i18n: I18nService,
  ) {
    tauriEvent.listen('CLOUD_SYNC_BOOKMARKS_CHANGED', () => {
      this.ngZone.run(() => {
        if (this.loaded) {
          void this.loadBoard(true);
        }
      });
    }).then((unlisten) => {
      this.unlistenCloudSync = unlisten;
    }).catch(() => {});
  }

  ngOnDestroy(): void {
    this.unlistenBatch?.();
    this.unlistenDone?.();
    this.unlistenCloudSync?.();
    this.unlistenBatch = null;
    this.unlistenDone = null;
    this.unlistenCloudSync = null;
    this.listenersReady = false;
    if (this.loadingSpinnerTimer) {
      clearTimeout(this.loadingSpinnerTimer);
      this.loadingSpinnerTimer = null;
    }
  }

  public resetForLock(): void {
    this.spaces = [];
    this.categories = [];
    this.items = [];
    this.loaded = false;
    this.loading = false;
    this.showLoadingSpinner = false;
    this.loadError = '';
    this.loadInFlight = null;
  }

  private async ensureFaviconListeners(): Promise<void> {
    if (this.listenersReady) return;
    this.listenersReady = true;
    try {
      this.unlistenBatch = await tauriEvent.listen<FaviconBatchEvent>(
        'BOOKMARK_FAVICON_UPDATED',
        ev => {
          const payload = ev.payload;
          if (!payload || !payload.favicon || !payload.itemIds?.length) return;
          const idSet = new Set(payload.itemIds);
          this.ngZone.run(() => {
            if (payload.totalOrigins > 0) {
              this.faviconQueueTotal = payload.totalOrigins;
              this.faviconQueueDone = Math.max(this.faviconQueueDone, payload.doneOrigins);
            }
            let changed = false;
            const next = this.items.map(it => {
              if (idSet.has(it.id) && !it.favicon) {
                changed = true;
                return {...it, favicon: payload.favicon};
              }
              return it;
            });
            if (changed) {
              this.items = next;
            }
          });
        },
      );

      this.unlistenDone = await tauriEvent.listen<FaviconDoneEvent>(
        'BOOKMARK_FAVICON_DONE',
        () => {
          this.ngZone.run(() => {
            this.faviconQueueRunning = false;
            this.faviconQueueDone = this.faviconQueueTotal;
          });
        },
      );
    } catch {
      this.listenersReady = false;
    }
  }

  async startFaviconQueue(forceRetry = false, notify = false): Promise<void> {
    await this.ensureFaviconListeners();
    try {
      const res = await this.api.startFaviconQueue(forceRetry);
      if (res.started || res.alreadyRunning) {
        this.faviconQueueRunning = true;
        this.faviconQueueDone = 0;
        this.faviconQueueTotal = res.totalOrigins;
        if (notify) {
          this.showToast(this.i18n.t('bookmark.toast.faviconQueueStarted', {count: res.totalOrigins}), 'info', 2600);
        }
      } else if (notify) {
        this.showToast(
          res.propagatedItems > 0
            ? this.i18n.t('bookmark.toast.faviconPropagated', {count: res.propagatedItems})
            : this.i18n.t('bookmark.toast.faviconUpToDate'),
          'success',
        );
      }
    } catch {
      // Silent failure in background mode
    }
  }

  showToast(text: string, tone: 'info' | 'success' | 'error' = 'info', durationMs = 2400): void {
    this.toast = {text, tone};
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.toastTimer = null;
    }, durationMs);
  }

  private errMsg(err: unknown): string {
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && 'message' in err) {
      return String((err as any).message);
    }
    return this.i18n.t('common.operationFailedRetry');
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (this.loadInFlight) return this.loadInFlight;
    return this.loadBoard(false);
  }

  async loadBoard(silent = false): Promise<void> {
    if (this.loadInFlight) {
      return this.loadInFlight;
    }
    if (!silent) {
      this.loading = true;
      this.showLoadingSpinner = false;
      if (this.loadingSpinnerTimer) {
        clearTimeout(this.loadingSpinnerTimer);
      }
      this.loadingSpinnerTimer = setTimeout(() => {
        if (this.loading && !this.loaded) {
          this.showLoadingSpinner = true;
        }
        this.loadingSpinnerTimer = null;
      }, 180);
    }
    this.loadError = '';
    const task = (async () => {
      try {
        const board: BookmarkBoard = await this.api.getBoard();
        this.spaces = board.spaces;
        this.categories = board.categories;
        this.items = board.items;
        this.loaded = true;
        if (this.activeSpaceId && !this.spaces.some(s => s.id === this.activeSpaceId)) {
          this.activeSpaceId = '';
        }
        if (this.items.some(i => !i.favicon)) {
          void this.startFaviconQueue(false, false);
        }
      } catch (err) {
        this.loadError = this.errMsg(err);
      } finally {
        this.loading = false;
        this.showLoadingSpinner = false;
        if (this.loadingSpinnerTimer) {
          clearTimeout(this.loadingSpinnerTimer);
          this.loadingSpinnerTimer = null;
        }
        this.loadInFlight = null;
      }
    })();
    this.loadInFlight = task;
    return task;
  }

  // ==================== Spaces ====================

  async createSpace(name: string, color = 'sky'): Promise<BookmarkSpace | null> {
    try {
      const created = await this.api.createSpace(name, color);
      this.spaces = [...this.spaces, created];
      this.activeSpaceId = created.id;
      this.showToast(this.i18n.t('bookmark.toast.spaceCreated', {name: created.name}), 'success');
      return created;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  async updateSpace(id: string, name: string, color?: string): Promise<boolean> {
    try {
      const updated = await this.api.updateSpace(id, name, color);
      this.spaces = this.spaces.map(s => (s.id === id ? updated : s));
      this.showToast(this.i18n.t('bookmark.toast.spaceUpdated', {name: updated.name}), 'success');
      return true;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return false;
    }
  }

  async deleteSpace(id: string): Promise<boolean> {
    try {
      await this.api.deleteSpace(id);
      this.spaces = this.spaces.filter(s => s.id !== id);
      this.categories = this.categories.map(c => (c.spaceId === id ? {...c, spaceId: ''} : c));
      if (this.activeSpaceId === id) {
        this.activeSpaceId = '';
      }
      this.showToast(this.i18n.t('bookmark.toast.spaceDeleted'), 'success');
      return true;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return false;
    }
  }

  // ==================== Categories ====================

  async createCategory(
    name: string,
    color: string,
    icon: string,
    spaceId = '',
  ): Promise<BookmarkCategory | null> {
    try {
      const created = await this.api.createCategory(name, color, icon, spaceId);
      this.categories = this.sortCategories([...this.categories, created]);
      this.showToast(this.i18n.t('bookmark.toast.categoryCreated', {name: created.name}), 'success');
      return created;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  async updateCategory(params: {
    id: string;
    name?: string;
    color?: string;
    icon?: string;
    spaceId?: string;
    pinned?: boolean;
    collapsed?: boolean;
  }, silent = false): Promise<BookmarkCategory | null> {
    try {
      const updated = await this.api.updateCategory(params);
      this.categories = this.sortCategories(
        this.categories.map(c => (c.id === params.id ? updated : c)),
      );
      if (!silent) {
        this.showToast(this.i18n.t('bookmark.toast.categoryUpdated', {name: updated.name}), 'success');
      }
      return updated;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  async deleteCategory(id: string, moveToCategoryId?: string): Promise<boolean> {
    try {
      await this.api.deleteCategory(id, moveToCategoryId);
      await this.loadBoard(true);
      this.showToast(
        this.i18n.t(moveToCategoryId ? 'bookmark.toast.categoryDeletedMoved' : 'bookmark.toast.categoryDeleted'),
        'success',
      );
      return true;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return false;
    }
  }

  async reorderCategories(orderedVisibleIds: string[]): Promise<void> {
    // Merge reordered visible subset back into full category ordering cleanly
    const visibleSet = new Set(orderedVisibleIds);
    const orderedVisibleMap = new Map(orderedVisibleIds.map((id, idx) => [id, idx]));
    const fullIds: string[] = [];
    let visibleCursor = 0;
    for (const cat of this.categories) {
      if (visibleSet.has(cat.id)) {
        fullIds.push(orderedVisibleIds[visibleCursor++]);
      } else {
        fullIds.push(cat.id);
      }
    }
    const catById = new Map(this.categories.map(c => [c.id, c]));
    this.categories = fullIds
      .map((id, idx) => {
        const c = catById.get(id);
        return c ? {...c, sortOrder: idx} : null;
      })
      .filter((c): c is BookmarkCategory => !!c);

    // Keep pinned ordering consistent if user dragged across pinned boundary
    void orderedVisibleMap;
    try {
      await this.api.reorderCategories(fullIds);
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      await this.loadBoard(true);
    }
  }

  // ==================== Items ====================

  async createItem(params: {
    categoryId: string;
    url: string;
    title?: string;
    description?: string;
    note?: string;
    favicon?: string;
    autoFetchMeta?: boolean;
  }): Promise<BookmarkItem | null> {
    try {
      const created = await this.api.createItem(params);
      this.items = this.sortItems([...this.items, created]);
      const shouldFetch = params.autoFetchMeta !== false;
      const hadCustomTitle = !!(params.title && params.title.trim().length > 0);
      if (shouldFetch && (!hadCustomTitle || !created.favicon)) {
        void this.refreshItemMetaInBackground(created.id, created.url, !hadCustomTitle);
      }
      return created;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  async refreshItemMetaInBackground(
    id: string,
    url: string,
    overwriteTitle: boolean,
  ): Promise<void> {
    this.fetchingItemIds.add(id);
    try {
      const updated = await this.api.refreshItemMeta(id, url, overwriteTitle);
      this.items = this.items.map(i => (i.id === id ? updated : i));
    } catch {
      // Quietly ignore metadata fetch failures (e.g. offline or blocked site)
    } finally {
      this.fetchingItemIds.delete(id);
    }
  }

  async updateItem(params: {
    id: string;
    categoryId?: string;
    url?: string;
    title?: string;
    description?: string;
    note?: string;
    favicon?: string;
    pinned?: boolean;
  }, silent = false): Promise<BookmarkItem | null> {
    try {
      const updated = await this.api.updateItem(params);
      this.items = this.sortItems(this.items.map(i => (i.id === params.id ? updated : i)));
      if (!silent) {
        this.showToast(this.i18n.t('bookmark.toast.itemSaved'), 'success');
      }
      return updated;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  async deleteItem(id: string): Promise<boolean> {
    const prev = this.items;
    this.items = this.items.filter(i => i.id !== id);
    try {
      await this.api.deleteItem(id);
      this.showToast(this.i18n.t('bookmark.toast.itemDeleted'), 'success');
      return true;
    } catch (err) {
      this.items = prev;
      this.showToast(this.errMsg(err), 'error');
      return false;
    }
  }

  async moveItem(itemId: string, targetCategoryId: string, targetIndex: number): Promise<void> {
    const item = this.items.find(i => i.id === itemId);
    if (!item) return;

    const prevItems = this.items;
    const otherItems = this.items.filter(i => i.id !== itemId);
    const targetSiblings = otherItems
      .filter(i => i.categoryId === targetCategoryId)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);

    const moved: BookmarkItem = {...item, categoryId: targetCategoryId};
    const clampedIdx = Math.max(0, Math.min(targetIndex, targetSiblings.length));
    targetSiblings.splice(clampedIdx, 0, moved);
    const updatedTarget = targetSiblings.map((it, idx) => ({...it, sortOrder: idx}));

    const rest = otherItems.filter(i => i.categoryId !== targetCategoryId);
    this.items = this.sortItems([...rest, ...updatedTarget]);

    try {
      await this.api.moveItem(itemId, targetCategoryId, clampedIdx);
    } catch (err) {
      this.items = prevItems;
      this.showToast(this.errMsg(err), 'error');
    }
  }

  async openItem(item: BookmarkItem): Promise<void> {
    try {
      const cleanUrl = (item.url || '').trim();
      if (!/^https?:\/\//i.test(cleanUrl)) {
        this.showToast(this.i18n.t('bookmark.toast.httpOnly'), 'error');
        return;
      }
      await shell.open(cleanUrl);
      const updated = await this.api.recordVisit(item.id);
      this.items = this.items.map(i => (i.id === item.id ? updated : i));
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
    }
  }

  async copyText(text: string, label?: string): Promise<void> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      this.showToast(label || this.i18n.t('bookmark.toast.copiedToClipboard'), 'success');
    } catch {
      this.showToast(this.i18n.t('common.copyFailed'), 'error');
    }
  }

  fetchMeta(url: string) {
    return this.api.fetchMeta(url);
  }

  // ==================== Chrome Sync & Import / Export ====================

  listChromeProfiles(): Promise<ChromeProfileInfo[]> {
    return this.api.listChromeProfiles();
  }

  async syncChromeProfile(
    profileDir: string,
    spaceId = '',
  ): Promise<BookmarkImportReport | null> {
    try {
      const report = await this.api.syncChromeProfile(profileDir, spaceId);
      await this.loadBoard(true);
      this.showToast(
        this.i18n.t('bookmark.toast.syncDone', {added: report.addedItems, updated: report.updatedItems}),
        'success',
        3400,
      );
      return report;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error', 3400);
      return null;
    }
  }

  async importHtml(html: string, spaceId = ''): Promise<BookmarkImportReport | null> {
    try {
      const report = await this.api.importHtml(html, spaceId);
      await this.loadBoard(true);
      this.showToast(
        this.i18n.t('bookmark.toast.importDone', {
          categories: report.addedCategories,
          items: report.addedItems,
        }),
        'success',
        3400,
      );
      return report;
    } catch (err) {
      this.showToast(this.errMsg(err), 'error', 3400);
      return null;
    }
  }

  async exportHtml(): Promise<string | null> {
    try {
      return await this.api.exportHtml();
    } catch (err) {
      this.showToast(this.errMsg(err), 'error');
      return null;
    }
  }

  // ==================== Helpers ====================

  private sortCategories(list: BookmarkCategory[]): BookmarkCategory[] {
    return [...list].sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        a.sortOrder - b.sortOrder ||
        a.createdAt - b.createdAt,
    );
  }

  private sortItems(list: BookmarkItem[]): BookmarkItem[] {
    return [...list].sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        a.sortOrder - b.sortOrder ||
        b.createdAt - a.createdAt,
    );
  }
}
