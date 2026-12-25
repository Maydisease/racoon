import {EventEmitter, Injectable, NgZone} from '@angular/core';
import {Router} from '@angular/router';
import {shell} from '@tauri-apps/api';
import {listen} from '@tauri-apps/api/event';
import {GeneratorOptions, ImportDraft, ItemDetail, ItemInput, ItemSummary, LayoutEntry, toVaultError, VaultApi, VaultError, VaultStatus} from "./vault.api";
import {compareText} from "./vault.util";
import {db} from "../../share/services/db.service";
import {I18nService} from "../../share/i18n";
import {BookmarkService} from "../bookmark/bookmark.service";

export type VaultView = 'items' | 'audit';
export type VaultCategory = 'all' | 'favorites' | 'totp' | 'trash';
export interface VaultPoint {
  x: number;
  y: number;
}

export interface VaultViewport {
  x: number;
  y: number;
  k: number;
}

export type VaultFilter = { kind: VaultCategory } | { kind: 'tag', tag: string };

const ACTIVITY_EVENTS = ['keydown', 'mousedown', 'mousemove', 'wheel'];
const TOUCH_INTERVAL_MS = 10_000;
const TOAST_MS = 2600;

function emptyCounts(): Record<VaultCategory, number> {
  return {all: 0, favorites: 0, totp: 0, trash: 0};
}

@Injectable({providedIn: 'root'})
export class VaultService {

  readonly desktopGate = typeof window !== 'undefined' && !!(window as any).__TAURI_IPC__;
  public status: VaultStatus | null = null;
  public loadError = '';
  public loading = false;
  public unlocking = false;
  public items: ItemSummary[] = [];
  public visibleItems: ItemSummary[] = [];
  public tags: { name: string, count: number }[] = [];
  public counts = emptyCounts();
  public filter: VaultFilter = {kind: 'all'};
  public search = '';
  public view: VaultView = 'items';
  public selectedId: string | null = null;
  public detail: ItemDetail | null = null;
  public editing: ItemInput | null = null;
  public pendingRecoveryKey: string | null = null;
  public settingsAnchor: 'import' | null = null;
  public toast = '';
  public focusEvent = new EventEmitter<string>();
  public unlockedChange = new EventEmitter<boolean>();
  public revealChange = new EventEmitter<boolean>();
  public layout = new Map<string, LayoutEntry>();
  public placeHint: { id: string, point: VaultPoint } | null = null;
  public canvasView: VaultViewport | null = null;
  public generatorOptions: GeneratorOptions = {
    length: 20,
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
    exclude_ambiguous: true,
  };

  private haystacks = new Map<string, string>();
  private createAt: VaultPoint | null = null;
  private toastTimer: any = null;
  private unlockRevealWatchdog: any = null;
  private localUnlockInFlight = 0;
  private lastTouch = 0;
  private tracking = false;
  private sessionVersion = 0;
  private resumeDetailId: string | null = null;
  private loadingItems: Promise<void> | null = null;
  private layoutWrites = Promise.resolve();
  private layoutVersion = 0;

  private readonly activityHandler = () => {
    const now = Date.now();
    if (now - this.lastTouch < TOUCH_INTERVAL_MS) {
      return;
    }
    this.lastTouch = now;
    VaultApi.touch().catch(() => {
    });
  };

  constructor(
    private zone: NgZone,
    private router: Router,
    private bookmarkService: BookmarkService,
    private i18n: I18nService,
  ) {
    listen<string>('VAULT_LOCKED', ({payload}) => {
      this.zone.run(() => {
        if (this.status?.session_id === payload) {
          this.handleLocked(this.i18n.t('vault.service.autoLocked'));
        }
      });
    }).catch(() => {
    });
    listen('VAULT_UNLOCKED', () => {
      this.zone.run(() => {
        // Ignore self-emitted VAULT_UNLOCKED while this window is actively running
        // unlock()/unlockTouchId()/recover(); otherwise refreshStatus() can destroy
        // <vault-lock> before `unlocking = true` is set, leaving a zombie lock overlay.
        if (!this.status?.unlocked && this.localUnlockInFlight === 0) {
          void this.refreshStatus(false);
        }
      });
    }).catch(() => {
    });
    listen('CLOUD_SYNC_VAULT_CHANGED', () => {
      this.zone.run(() => {
        if (this.status?.unlocked) {
          void this.loadItems();
        }
      });
    }).catch(() => {
    });
  }

  async refreshStatus(ensureVaultItems = false) {
    let nextStatus: VaultStatus;
    try {
      nextStatus = await VaultApi.status();
    } catch (err) {
      this.zone.run(() => {
        this.loadError = toVaultError(err).message;
      });
      return;
    }
    this.zone.run(() => {
      const wasUnlocked = Boolean(this.status?.unlocked);
      this.status = nextStatus;
      this.loadError = '';
      if (!this.status.unlocked) {
        this.clearSession();
        return;
      }
      this.startTracking();
      if (!wasUnlocked) {
        this.unlockedChange.emit(true);
      }
    });
    if (!this.status?.unlocked) {
      return;
    }
    if ((ensureVaultItems || this.router.url.startsWith('/vault')) && !this.items.length) {
      await this.loadItems();
    }
  }

  async setup(masterPassword: string, withRecovery: boolean) {
    const result = await VaultApi.setup(masterPassword, withRecovery);
    this.pendingRecoveryKey = result.recovery_key;
    await this.refreshStatus();
  }

  async unlock(masterPassword: string, enableTouchId = false, reveal = false) {
    this.localUnlockInFlight++;
    try {
      await VaultApi.unlock(masterPassword);
      const enabling = enableTouchId ? this.enableTouchId() : null;
      if (reveal) {
        this.beginUnlockReveal();
        await this.activateUnlockedSession();
        void enabling;
        return;
      }
      await this.refreshStatus();
      await enabling;
    } finally {
      this.localUnlockInFlight = Math.max(0, this.localUnlockInFlight - 1);
    }
  }

  async unlockTouchId(reveal = false) {
    this.localUnlockInFlight++;
    try {
      await VaultApi.unlockTouchId();
      if (reveal) {
        this.beginUnlockReveal();
        await this.activateUnlockedSession();
        return;
      }
      await this.refreshStatus();
    } finally {
      this.localUnlockInFlight = Math.max(0, this.localUnlockInFlight - 1);
    }
  }

  private beginUnlockReveal() {
    if (this.status?.unlocked) {
      this.finishUnlockReveal();
      return;
    }
    this.zone.run(() => {
      this.unlocking = true;
      this.revealChange.emit(true);
    });
    clearTimeout(this.unlockRevealWatchdog);
    // Hard failsafe: dissolve animation is <=750ms; never allow a stuck lock overlay past 1500ms.
    this.unlockRevealWatchdog = setTimeout(() => {
      this.unlockRevealWatchdog = null;
      if (this.unlocking) {
        this.finishUnlockReveal();
      }
    }, 1500);
  }

  finishUnlockReveal() {
    clearTimeout(this.unlockRevealWatchdog);
    this.unlockRevealWatchdog = null;
    if (!this.unlocking) {
      return;
    }
    this.zone.run(() => {
      this.unlocking = false;
      this.revealChange.emit(false);
    });
  }

  private async activateUnlockedSession() {
    let nextStatus: VaultStatus;
    try {
      nextStatus = await VaultApi.status();
    } catch (err) {
      this.finishUnlockReveal();
      this.zone.run(() => {
        this.loadError = toVaultError(err).message;
      });
      return;
    }
    this.zone.run(() => {
      const wasUnlocked = Boolean(this.status?.unlocked);
      this.status = nextStatus;
      this.loadError = '';
      if (!this.status.unlocked) {
        this.clearSession();
        return;
      }
      this.startTracking();
      if (!wasUnlocked) {
        this.unlockedChange.emit(true);
      }
    });
    if (this.status?.unlocked && this.router.url.startsWith('/vault') && !this.items.length) {
      void this.loadItems();
    }
  }

  async enableTouchId() {
    try {
      await VaultApi.enableTouchId();
      if (this.status) {
        this.status = {...this.status, touch_id_enabled: true};
      }
      this.notify(this.i18n.t('vault.service.touchIdEnabledNext'));
    } catch (err) {
      const error = toVaultError(err);
      if (error.code === 'locked') {
        this.handleLocked(this.i18n.t('vault.service.lockedTouchIdNotEnabled'));
      } else if (error.code !== 'touch_id_cancelled') {
        this.fail(error);
      }
    }
  }

  async recover(recoveryKey: string, newMasterPassword: string, reveal = false) {
    this.localUnlockInFlight++;
    try {
      await VaultApi.recover(recoveryKey, newMasterPassword);
      if (reveal) {
        this.beginUnlockReveal();
        await this.activateUnlockedSession();
        return;
      }
      await this.refreshStatus();
    } finally {
      this.localUnlockInFlight = Math.max(0, this.localUnlockInFlight - 1);
    }
  }

  async lock() {
    try {
      await VaultApi.lock();
    } finally {
      this.handleLocked();
    }
  }

  handleLocked(message = '') {
    this.clearSession();
    db.resetForLock();
    this.bookmarkService.resetForLock();
    if (this.status) {
      this.status = {...this.status, unlocked: false, session_id: null};
    }
    this.unlockedChange.emit(false);
    if (message) {
      this.notify(message);
    }
  }

  fail(err: unknown): VaultError {
    const error = toVaultError(err);
    if (error.code === 'locked') {
      this.handleLocked(this.i18n.t('vault.service.locked'));
    } else {
      this.notify(error.message);
      if (error.code === 'not_initialized') {
        this.refreshStatus();
      }
    }
    return error;
  }

  notify(message: string) {
    clearTimeout(this.toastTimer);
    this.toast = message;
    this.toastTimer = setTimeout(() => this.toast = '', TOAST_MS);
  }

  async loadItems() {
    const session = this.sessionVersion;
    const layoutVersion = this.layoutVersion;
    this.loading = !this.items.length;
    const load = Promise.all([VaultApi.list(), this.layoutWrites.then(() => VaultApi.getLayout())]).then(([items, layout]) => {
      if (session !== this.sessionVersion) {
        return;
      }
      this.items = items.sort((a, b) => compareText(a.title, b.title));
      if (layoutVersion === this.layoutVersion) {
        this.layout = new Map(layout.map((entry) => [entry.id, entry]));
      }
      this.haystacks = new Map(this.items.map((item) => [item.id, this.searchText(item)]));
      if (this.selectedId && !this.items.some((item) => item.id === this.selectedId)) {
        this.closeDetail();
      }
      this.recompute();
      const resumeId = this.resumeDetailId;
      this.resumeDetailId = null;
      if (resumeId && !this.selectedId && !this.editing && this.router.url.split('?')[0] === '/vault'
        && this.items.some(item => item.id === resumeId)) {
        void this.select(resumeId);
      }
    });
    this.loadingItems = load;
    try {
      await load;
    } finally {
      if (this.loadingItems === load) {
        this.loadingItems = null;
        this.loading = false;
      }
    }
  }

  async importDraft(draft: ImportDraft): Promise<ItemSummary | null> {
    const session = this.sessionVersion;
    const sessionId = this.status?.session_id;
    if (!sessionId) {
      return null;
    }
    const item = await VaultApi.importDraft(sessionId, draft);
    // An earlier list request may have read the database before the import committed.
    while (session === this.sessionVersion && this.loadingItems) {
      await this.loadingItems.catch(() => {});
    }
    if (session !== this.sessionVersion) {
      return null;
    }
    this.items = [...this.items.filter((entry) => entry.id !== item.id), item].sort((a, b) => compareText(a.title, b.title));
    this.haystacks.set(item.id, this.searchText(item));
    this.recompute();
    return item;
  }

  private searchText(item: ItemSummary): string {
    const fields = item.fields.map((field) => `${field.label}\n${field.value ?? ''}`);
    return [item.title, item.username, ...item.urls, ...item.tags, ...fields].join('\n').toLowerCase();
  }

  setFilter(filter: VaultFilter) {
    this.filter = filter;
    this.view = 'items';
    this.refilter();
  }

  setSearch(keyword: string) {
    this.search = keyword;
    this.refilter();
  }

  setView(view: VaultView) {
    this.view = view;
    this.editing = null;
  }

  openImportSettings() {
    void this.router.navigate(['/setting'], {queryParams: {tab: 'llm'}});
  }

  async select(id: string) {
    const session = this.sessionVersion;
    this.editing = null;
    this.selectedId = id;
    try {
      const detail = await VaultApi.getItem(id);
      if (session === this.sessionVersion && this.selectedId === id) {
        this.detail = detail;
      }
    } catch (err) {
      if (session === this.sessionVersion) this.fail(err);
    }
  }

  async openItem(id: string) {
    this.search = '';
    this.setFilter({kind: 'all'});
    await this.select(id);
    setTimeout(() => this.focusEvent.emit(id));
  }

  saveLayout(entries: LayoutEntry[], removed: string[]) {
    this.layoutVersion++;
    removed.forEach(id => this.layout.delete(id));
    entries.forEach(entry => this.layout.set(entry.id, entry));
    const session = this.sessionVersion;
    this.layoutWrites = this.layoutWrites.then(async () => {
      if (session === this.sessionVersion) {
        await VaultApi.setLayout(entries, removed);
      }
    }).catch(err => {
      if (session === this.sessionVersion) {
        this.fail(err);
      }
    });
  }

  startCreate(point: VaultPoint | null = null) {
    this.createAt = point;
    this.view = 'items';
    this.editing = {
      id: null,
      title: '',
      username: '',
      password: '',
      urls: [''],
      notes: '',
      totp: '',
      fields: [],
      tags: this.filter.kind === 'tag' ? [this.filter.tag] : [],
      favorite: this.filter.kind === 'favorites',
    };
  }

  async startEdit(id: string) {
    const session = this.sessionVersion;
    try {
      const editing = await VaultApi.getItemForEdit(id);
      if (session === this.sessionVersion) this.editing = editing;
    } catch (err) {
      if (session === this.sessionVersion) this.fail(err);
    }
  }

  cancelEdit() {
    this.editing = null;
  }

  async saveItem(input: ItemInput) {
    const id = await VaultApi.saveItem(input);
    const reopenDetail = this.selectedId === id;
    if (!input.id && this.createAt) {
      this.placeHint = {id, point: this.createAt};
    }
    this.createAt = null;
    this.editing = null;
    await this.loadItems();
    if (reopenDetail) {
      await this.select(id);
    }
    this.notify(this.i18n.t('common.saved'));
    this.focusEvent.emit(id);
  }

  closeDetail() {
    this.selectedId = null;
    this.detail = null;
  }

  async setFavorite(id: string, favorite: boolean) {
    await this.mutate(() => VaultApi.setFavorite(id, favorite), true);
  }

  async setFavoriteMany(ids: string[], favorite: boolean) {
    if (!ids.length) {
      return;
    }
    await this.mutate(
      () => VaultApi.setFavoriteItems(ids, favorite),
      true,
      this.i18n.t(favorite ? 'vault.service.favoritedMany' : 'vault.service.unfavoritedMany', {count: ids.length}),
    );
  }

  async trash(id: string) {
    await this.mutate(() => VaultApi.trashItem(id), false, this.i18n.t('vault.service.trashed'));
  }

  async trashMany(ids: string[]) {
    if (!ids.length) {
      return;
    }
    await this.mutate(() => VaultApi.trashItems(ids), false, this.i18n.t('vault.service.trashedMany', {count: ids.length}));
  }

  async restore(id: string) {
    await this.mutate(() => VaultApi.restoreItem(id), false, this.i18n.t('vault.service.restored'));
  }

  async restoreMany(ids: string[]) {
    if (!ids.length) {
      return;
    }
    await this.mutate(() => VaultApi.restoreItems(ids), false, this.i18n.t('vault.service.restoredMany', {count: ids.length}));
  }

  async deleteForever(id: string) {
    await this.mutate(() => VaultApi.deleteItem(id), false, this.i18n.t('vault.service.deletedForever'));
  }

  async deleteForeverMany(ids: string[]) {
    if (!ids.length) {
      return;
    }
    await this.mutate(() => VaultApi.deleteItems(ids), false, this.i18n.t('vault.service.deletedForeverMany', {count: ids.length}));
  }

  async emptyTrash() {
    await this.mutate(() => VaultApi.emptyTrash(), false, this.i18n.t('vault.service.trashEmptied'));
  }

  async copy(id: string, field: string, label: string) {
    await this.copyWith(() => VaultApi.copy(id, field), label);
  }

  openUrl(url: string) {
    const target = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
    if (/^https?:\/\//i.test(target)) {
      shell.open(target).catch((err) => this.fail(err));
    } else {
      this.notify(this.i18n.t('vault.service.httpOnlyUrl'));
    }
  }

  async copyText(text: string, label: string, sensitive: boolean) {
    await this.copyWith(() => VaultApi.copyText(text, sensitive), label);
  }

  private async copyWith(action: () => Promise<{ clear_after_secs: number | null }>, label: string) {
    try {
      const result = await action();
      this.notify(
        result.clear_after_secs
          ? this.i18n.t('vault.service.copiedWithClear', {label, seconds: result.clear_after_secs})
          : this.i18n.t('vault.service.copied', {label}),
      );
    } catch (err) {
      this.fail(err);
    }
  }

  private async mutate(action: () => Promise<unknown>, keepSelection: boolean, message = '') {
    try {
      await action();
      const selected = this.selectedId;
      if (!keepSelection) {
        this.selectedId = null;
        this.detail = null;
      }
      await this.loadItems();
      if (keepSelection && selected) {
        await this.select(selected);
      }
      if (message) {
        this.notify(message);
      }
    } catch (err) {
      this.fail(err);
    }
  }

  private matchesFilter(item: ItemSummary): boolean {
    const filter = this.filter;
    if (filter.kind === 'trash') {
      return item.deleted_at !== null;
    }
    if (item.deleted_at !== null) {
      return false;
    }
    switch (filter.kind) {
      case 'favorites':
        return item.favorite;
      case 'totp':
        return item.has_totp;
      case 'tag':
        return item.tags.includes(filter.tag);
      default:
        return true;
    }
  }

  private recompute() {
    const live = this.items.filter((item) => item.deleted_at === null);
    this.counts = {
      all: live.length,
      favorites: live.filter((item) => item.favorite).length,
      totp: live.filter((item) => item.has_totp).length,
      trash: this.items.length - live.length,
    };

    const tagCounts = new Map<string, number>();
    live.forEach((item) => item.tags.forEach((tag) => tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)));
    this.tags = [...tagCounts].map(([name, count]) => ({name, count})).sort((a, b) => compareText(a.name, b.name));
    if (this.filter.kind === 'tag' && !tagCounts.has(this.filter.tag)) {
      this.filter = {kind: 'all'};
    }

    this.refilter();
  }

  private refilter() {
    const keyword = this.search.trim().toLowerCase();
    this.visibleItems = this.items.filter((item) => this.matchesFilter(item) && (!keyword || this.haystacks.get(item.id)!.includes(keyword)));
  }

  private clearSession() {
    clearTimeout(this.unlockRevealWatchdog);
    this.unlockRevealWatchdog = null;
    this.sessionVersion++;
    this.loadingItems = null;
    this.loading = false;
    this.unlocking = false;
    this.stopTracking();
    this.items = [];
    this.haystacks.clear();
    this.layout.clear();
    this.placeHint = null;
    this.createAt = null;
    this.visibleItems = [];
    this.tags = [];
    this.counts = emptyCounts();
    // 只保留当前密码库页面的位置。条目内容与编辑明文照常销毁，解锁后凭 ID 重新读取。
    if (this.desktopGate && this.router.url.split('?')[0] === '/vault') {
      this.resumeDetailId ??= this.selectedId;
    } else {
      this.resumeDetailId = null;
      this.canvasView = null;
      this.filter = {kind: 'all'};
      this.search = '';
      this.view = 'items';
    }
    this.selectedId = null;
    this.detail = null;
    this.editing = null;
    this.pendingRecoveryKey = null;
    this.settingsAnchor = null;
  }

  private startTracking() {
    if (this.tracking) {
      return;
    }
    this.tracking = true;
    this.zone.runOutsideAngular(() => {
      ACTIVITY_EVENTS.forEach((name) => document.addEventListener(name, this.activityHandler, {capture: true, passive: true}));
    });
  }

  private stopTracking() {
    if (!this.tracking) {
      return;
    }
    this.tracking = false;
    ACTIVITY_EVENTS.forEach((name) => document.removeEventListener(name, this.activityHandler, {capture: true}));
  }
}
