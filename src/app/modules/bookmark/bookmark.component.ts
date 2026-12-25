import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {CdkDragDrop} from '@angular/cdk/drag-drop';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {VaultService} from '../vault/vault.service';
import {MenuDataItem} from '../../share/components/contextMenu/contextMenu.component';
import {
  BOOKMARK_COLOR_OPTIONS,
  BOOKMARK_ICON_OPTIONS,
  BookmarkCategory,
  BookmarkColorKey,
  BookmarkIconKey,
  BookmarkImportReport,
  BookmarkItem,
  BookmarkSpace,
  ChromeProfileInfo,
} from './bookmark.api';
import {BookmarkService} from './bookmark.service';
import {I18nService} from '../../share/i18n';

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export interface CategoryDragState {
  cat: BookmarkCategory;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  x: number;
  y: number;
  settling: boolean;
  initialOrder: string[];
  liveOrder: string[];
}

@Component({
  selector: 'app-bookmark',
  templateUrl: './bookmark.component.html',
  styleUrls: ['./bookmark.component.scss'],
})
export class BookmarkComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('searchInput') searchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('boardWrap') boardWrapRef?: ElementRef<HTMLElement>;
  @ViewChild('floatingCard') floatingCardRef?: ElementRef<HTMLElement>;

  readonly colorOptions = BOOKMARK_COLOR_OPTIONS;
  readonly iconOptions = BOOKMARK_ICON_OPTIONS;
  readonly collapsedLimit = 8;

  masonryColumnCount = 4;
  boardReady = false;
  private categoryLimit = 12;
  private mountRaf1 = 0;
  private mountRaf2 = 0;
  private expandRaf = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;
  private cachedMasonryKey = '';
  private cachedMasonryColumns: BookmarkCategory[][] = [];
  private isItemDragging = false;

  get sortMode(): 'manual' | 'recent' | 'frequent' {
    return this.service.sortMode;
  }
  set sortMode(v: 'manual' | 'recent' | 'frequent') {
    this.service.sortMode = v;
  }

  get onlyPinned(): boolean {
    return this.service.onlyPinned;
  }
  set onlyPinned(v: boolean) {
    this.service.onlyPinned = v;
    this.cachedMasonryKey = '';
  }

  get hideEmptyCategories(): boolean {
    return this.service.hideEmptyCategories;
  }
  set hideEmptyCategories(v: boolean) {
    this.service.hideEmptyCategories = v;
    this.cachedMasonryKey = '';
  }

  /** Active floating toolbar dropdown popover */
  openDropdown: 'view' | 'filter' | 'create' | null = null;
  closingDropdown: 'view' | 'filter' | 'create' | null = null;
  private closeDropdownTimer: any = null;

  /** Categories that have expanded beyond `collapsedLimit` (persisted on service across module switches) */
  get expandedCategoryIds(): Set<string> {
    return this.service.expandedCategoryIds;
  }

  /** Inline quick-add per category card */
  quickAddCategoryId: string | null = null;
  quickAddUrl = '';
  quickAddSubmitting = false;

  /** Real physical category card pointer-drag state */
  catDrag: CategoryDragState | null = null;
  private pendingCatDrag: {
    cat: BookmarkCategory;
    cardEl: HTMLElement;
    startX: number;
    startY: number;
    pointerId: number;
  } | null = null;
  private dragPointerX = 0;
  private dragPointerY = 0;
  private dragPrevX = 0;
  private dragTilt = 0;
  private dragStartedAt = 0;
  private dragRafId: number | null = null;
  private dragLastSwapAt = 0;
  private dragLastSwapX = 0;
  private dragLastSwapY = 0;
  private dragHasSwapped = false;
  private dragSettleTimer: any = null;
  private boundPointerMove: ((e: PointerEvent) => void) | null = null;
  private boundPointerUp: (() => void) | null = null;

  /** Context menu state */
  ctxMenuData: MenuDataItem[] = [];

  /** Category modal */
  categoryModalOpen = false;
  editingCategoryId: string | null = null;
  catFormName = '';
  catFormColor: BookmarkColorKey | string = 'sky';
  catFormIcon: BookmarkIconKey | string = 'bookmark';
  catFormSpaceId = '';
  catFormPinned = false;

  /** Delete category modal */
  deleteCategoryTarget: BookmarkCategory | null = null;
  deleteCategoryMoveToId = '';

  /** Item modal */
  itemModalOpen = false;
  editingItemId: string | null = null;
  itemFormCategoryId = '';
  itemFormUrl = '';
  itemFormTitle = '';
  itemFormNote = '';
  itemFormDescription = '';
  itemFormFavicon = '';
  itemFormPinned = false;
  itemFormShowDesc = false;
  itemMetaLoading = false;

  /** Space modal */
  spaceModalOpen = false;
  editingSpaceId: string | null = null;
  spaceFormName = '';
  spaceFormColor: BookmarkColorKey | string = 'sky';

  /** Chrome sync & import/export modal */
  syncModalOpen = false;
  syncModalTab: 'chrome' | 'html' = 'chrome';
  chromeProfiles: ChromeProfileInfo[] = [];
  chromeLoading = false;
  chromeSyncingDir: string | null = null;
  syncTargetSpaceId = '';
  lastImportReport: BookmarkImportReport | null = null;
  htmlImportText = '';
  htmlImporting = false;

  constructor(
    public service: BookmarkService,
    public i18n: I18nService,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef,
    vault: VaultService,
  ) {
    // Synchronously compute exact column count BEFORE first render so entering
    // from another module never flashes 4 cols -> 6 cols.
    this.masonryColumnCount = this.computeColumnCount(this.measureInitialBoardWidth());
    // 锁定仍会清除书签缓存。路由保留后需要在重新解锁时主动装载，并恢复原滚动位置。
    let scrollTop: number | undefined;
    vault.unlockedChange.pipe(takeUntilDestroyed()).subscribe(unlocked => {
      const board = this.boardWrapRef?.nativeElement;
      if (!board) return;
      if (!unlocked) {
        scrollTop ??= board.scrollTop;
        this.cachedMasonryKey = '';
      } else if (scrollTop !== undefined) {
        const top = scrollTop;
        scrollTop = undefined;
        void this.service.ensureLoaded().then(() => requestAnimationFrame(() => {
          if (board.isConnected && vault.status?.unlocked) board.scrollTop = top;
        }));
      }
    });
  }

  ngOnInit(): void {
    // Paint the floating toolbar & backdrop first, then mount category cards incrementally.
    this.ngZone.runOutsideAngular(() => {
      this.mountRaf1 = requestAnimationFrame(() => {
        this.mountRaf1 = 0;
        if (this.destroyed) return;
        this.mountRaf2 = requestAnimationFrame(() => {
          this.mountRaf2 = 0;
          if (this.destroyed) return;
          this.ngZone.run(() => {
            this.boardReady = true;
            this.cachedMasonryKey = '';
            this.cdr.markForCheck();
            void this.service.ensureLoaded().then(() => {
              if (this.destroyed) return;
              this.scheduleExpandCategories();
            });
            if (this.service.loaded) {
              this.scheduleExpandCategories();
            }
          });
        });
      });
    });
  }

  private scheduleExpandCategories(): void {
    if (this.destroyed || this.categoryLimit === Number.MAX_SAFE_INTEGER) return;
    if (this.expandRaf) return;
    this.ngZone.runOutsideAngular(() => {
      this.expandRaf = requestAnimationFrame(() => {
        this.expandRaf = 0;
        if (this.destroyed) return;
        this.ngZone.run(() => {
          this.categoryLimit = Number.MAX_SAFE_INTEGER;
          this.cachedMasonryKey = '';
          this.cdr.markForCheck();
          const el = this.boardWrapRef?.nativeElement;
          if (el && this.service.lastScrollTop > 0) {
            requestAnimationFrame(() => {
              if (!this.destroyed && el.isConnected) {
                el.scrollTop = this.service.lastScrollTop;
              }
            });
          }
        });
      });
    });
  }

  ngAfterViewInit(): void {
    const el = this.boardWrapRef?.nativeElement;
    if (el) {
      if (typeof ResizeObserver !== 'undefined') {
        this.ngZone.runOutsideAngular(() => {
          this.resizeObserver = new ResizeObserver(() => {
            const w = el.clientWidth;
            if (w < 120) return;
            this.service.lastMeasuredBoardWidth = w;
            const next = this.computeColumnCount(w);
            if (next !== this.masonryColumnCount) {
              this.ngZone.run(() => {
                this.masonryColumnCount = next;
                this.cachedMasonryKey = '';
              });
            }
          });
          this.resizeObserver.observe(el);
        });
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.mountRaf1) {
      cancelAnimationFrame(this.mountRaf1);
      this.mountRaf1 = 0;
    }
    if (this.mountRaf2) {
      cancelAnimationFrame(this.mountRaf2);
      this.mountRaf2 = 0;
    }
    if (this.expandRaf) {
      cancelAnimationFrame(this.expandRaf);
      this.expandRaf = 0;
    }
    const el = this.boardWrapRef?.nativeElement;
    if (el) {
      this.service.lastScrollTop = el.scrollTop;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.teardownCategoryDragListeners();
    if (this.dragRafId !== null) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = null;
    }
    if (this.dragSettleTimer) {
      clearTimeout(this.dragSettleTimer);
      this.dragSettleTimer = null;
    }
    if (this.closeDropdownTimer) {
      clearTimeout(this.closeDropdownTimer);
      this.closeDropdownTimer = null;
    }
  }

  private measureInitialBoardWidth(): number {
    if (typeof window === 'undefined') return 1200;
    const rail = typeof document !== 'undefined'
      ? (document.querySelector('.module-bar') as HTMLElement | null)
      : null;
    const railWidth = rail ? rail.getBoundingClientRect().width : 0;
    const estimated = Math.max(0, window.innerWidth - railWidth);
    const cached = this.service.lastMeasuredBoardWidth;
    if (cached > 0 && Math.abs(cached - estimated) <= 20) {
      return cached;
    }
    return estimated || 1200;
  }

  private computeColumnCount(containerWidth: number): number {
    const inner = Math.max(0, containerWidth - 32);
    const minColWidth = 300;
    const gap = 10;
    return Math.max(1, Math.min(5, Math.floor((inner + gap) / (minColWidth + gap))));
  }

  private estimateCategoryWeight(cat: BookmarkCategory): number {
    const count = this.getFilteredItemsForCategory(cat.id).length;
    const expanded = this.isSearching || this.expandedCategoryIds.has(cat.id);
    const shown = cat.collapsed ? 0 : expanded ? count : Math.min(count, this.collapsedLimit);
    const hasOverflow = !cat.collapsed && !expanded && count > this.collapsedLimit;
    return cat.collapsed
      ? 46
      : 48 + shown * 44 + (hasOverflow ? 26 : 0) + 10;
  }

  get masonryColumns(): BookmarkCategory[][] {
    let cats = this.visibleCategories;
    if (!this.isSearching && !this.catDrag && cats.length > this.categoryLimit) {
      cats = cats.slice(0, this.categoryLimit);
    }
    if (this.catDrag) {
      const byId = new Map(cats.map(c => [c.id, c]));
      const ordered = this.catDrag.liveOrder
        .map(id => byId.get(id))
        .filter((c): c is BookmarkCategory => !!c);
      if (ordered.length === cats.length) {
        cats = ordered;
      }
    }
    const cols = Math.max(1, this.masonryColumnCount);
    if (this.isItemDragging && this.cachedMasonryColumns.length === cols) {
      return this.cachedMasonryColumns;
    }

    const parts: string[] = [String(cols), String(this.categoryLimit), this.catDrag ? this.catDrag.cat.id : ''];
    const weights: number[] = [];
    for (const cat of cats) {
      const est = this.estimateCategoryWeight(cat);
      weights.push(est);
      parts.push(`${cat.id}:${est}`);
    }
    const key = parts.join('|');
    if (key === this.cachedMasonryKey && this.cachedMasonryColumns.length === cols) {
      return this.cachedMasonryColumns;
    }

    const buckets: BookmarkCategory[][] = Array.from({length: cols}, () => []);
    const heights: number[] = new Array(cols).fill(0);

    for (let i = 0; i < cats.length; i++) {
      let minCol = 0;
      for (let c = 1; c < cols; c++) {
        if (heights[c] < heights[minCol]) {
          minCol = c;
        }
      }
      buckets[minCol].push(cats[i]);
      heights[minCol] += weights[i];
    }

    this.cachedMasonryKey = key;
    this.cachedMasonryColumns = buckets;
    return buckets;
  }

  onItemDragStarted(): void {
    this.isItemDragging = true;
  }

  onItemDragEnded(): void {
    this.isItemDragging = false;
    this.cachedMasonryKey = '';
  }

  // ==================== Global Keyboard Shortcuts ====================

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const isEditable =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (
      !e.isComposing &&
      e.metaKey !== e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey &&
      !this.hasOpenModal &&
      (e.code === 'KeyF' || e.key.toLowerCase() === 'f')
    ) {
      e.preventDefault();
      this.closeDropdown();
      this.focusSearch();
      return;
    }

    if (!isEditable && e.key === '/' && !this.hasOpenModal) {
      e.preventDefault();
      this.focusSearch();
      return;
    }

    if (e.key === 'Escape' && !this.hasOpenModal) {
      if (this.catDrag && !this.catDrag.settling) {
        this.cancelCategoryDrag();
      } else if (this.openDropdown) {
        this.closeDropdown();
      } else if (this.quickAddCategoryId) {
        this.cancelQuickAdd();
      } else if (this.service.searchQuery) {
        this.service.searchQuery = '';
      }
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    if (!this.openDropdown) return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest('.bm-dd-anchor')) {
      this.closeDropdown();
    }
  }

  toggleDropdown(name: 'view' | 'filter' | 'create', e: MouseEvent): void {
    e.stopPropagation();
    if (this.openDropdown === name) {
      this.closeDropdown();
      return;
    }
    if (this.closeDropdownTimer) {
      clearTimeout(this.closeDropdownTimer);
      this.closeDropdownTimer = null;
    }
    this.closingDropdown = null;
    this.openDropdown = name;
  }

  closeDropdown(): void {
    if (!this.openDropdown) return;
    const prev = this.openDropdown;
    this.openDropdown = null;
    this.closingDropdown = prev;
    if (this.closeDropdownTimer) {
      clearTimeout(this.closeDropdownTimer);
    }
    this.closeDropdownTimer = setTimeout(() => {
      if (this.closingDropdown === prev) {
        this.closingDropdown = null;
      }
      this.closeDropdownTimer = null;
    }, 150);
  }

  isDropdownVisible(name: 'view' | 'filter' | 'create'): boolean {
    return this.openDropdown === name || this.closingDropdown === name;
  }

  get activeSpace(): BookmarkSpace | null {
    if (!this.service.activeSpaceId) return null;
    return this.service.spaces.find(s => s.id === this.service.activeSpaceId) || null;
  }

  get hasActiveFilterOrSort(): boolean {
    return this.onlyPinned || this.hideEmptyCategories || this.sortMode !== 'manual';
  }

  openQuickCreateItem(): void {
    this.closeDropdown();
    const catId = this.getDefaultQuickCategoryId();
    if (!catId) {
      this.openCreateCategoryModal();
      return;
    }
    this.openCreateItemModal(catId);
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(e: ClipboardEvent): void {
    if (this.hasOpenModal) return;
    const target = e.target as HTMLElement | null;
    const isEditable =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);
    if (isEditable) return;

    const text = e.clipboardData?.getData('text/plain')?.trim() || '';
    if (!/^https?:\/\/\S+$/i.test(text)) return;

    e.preventDefault();
    const defaultCat = this.getDefaultQuickCategoryId();
    if (!defaultCat) return;
    this.openCreateItemModal(defaultCat, text);
  }

  get hasOpenModal(): boolean {
    return (
      this.categoryModalOpen ||
      !!this.deleteCategoryTarget ||
      this.itemModalOpen ||
      this.spaceModalOpen ||
      this.syncModalOpen
    );
  }

  focusSearch(): void {
    const el = this.searchInputRef?.nativeElement;
    if (el) {
      el.focus();
      el.select();
    }
  }

  // ==================== Computed Views ====================

  get normalizedQuery(): string {
    return this.service.searchQuery.trim().toLowerCase();
  }

  get isSearching(): boolean {
    return this.normalizedQuery.length > 0;
  }

  get scopedCategories(): BookmarkCategory[] {
    if (!this.service.activeSpaceId) {
      return this.service.categories;
    }
    return this.service.categories.filter(c => c.spaceId === this.service.activeSpaceId);
  }

  get visibleCategories(): BookmarkCategory[] {
    const q = this.normalizedQuery;
    return this.scopedCategories.filter(cat => {
      const items = this.getFilteredItemsForCategory(cat.id);
      if (this.hideEmptyCategories && !q && !this.onlyPinned && items.length === 0 && this.quickAddCategoryId !== cat.id) {
        return false;
      }
      if (!q && !this.onlyPinned) {
        return true;
      }
      if (this.onlyPinned) {
        return cat.pinned || items.length > 0;
      }
      return cat.name.toLowerCase().includes(q) || items.length > 0;
    });
  }

  get totalVisibleItemsCount(): number {
    let total = 0;
    for (const cat of this.visibleCategories) {
      total += this.getFilteredItemsForCategory(cat.id).length;
    }
    return total;
  }

  getAllItemsForCategory(categoryId: string): BookmarkItem[] {
    const list = this.service.items.filter(i => i.categoryId === categoryId);
    if (this.sortMode === 'frequent') {
      return [...list].sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          b.visitCount - a.visitCount ||
          b.lastVisitedAt - a.lastVisitedAt ||
          a.sortOrder - b.sortOrder,
      );
    }
    if (this.sortMode === 'recent') {
      return [...list].sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          b.createdAt - a.createdAt ||
          a.sortOrder - b.sortOrder,
      );
    }
    return list;
  }

  getFilteredItemsForCategory(categoryId: string): BookmarkItem[] {
    const q = this.normalizedQuery;
    let list = this.getAllItemsForCategory(categoryId);
    if (this.onlyPinned) {
      list = list.filter(i => i.pinned);
    }
    if (!q) {
      return list;
    }
    const cat = this.service.categories.find(c => c.id === categoryId);
    const catMatches = !!cat && cat.name.toLowerCase().includes(q);
    const matched = list.filter(
      i =>
        i.title.toLowerCase().includes(q) ||
        i.url.toLowerCase().includes(q) ||
        i.note.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q),
    );
    return matched.length > 0 ? matched : catMatches ? list : [];
  }

  getDisplayedItems(categoryId: string): BookmarkItem[] {
    const list = this.getFilteredItemsForCategory(categoryId);
    if (this.isSearching || this.expandedCategoryIds.has(categoryId)) {
      return list;
    }
    return list.slice(0, this.collapsedLimit);
  }

  getHiddenItemsCount(categoryId: string): number {
    if (this.isSearching || this.expandedCategoryIds.has(categoryId)) {
      return 0;
    }
    const total = this.getFilteredItemsForCategory(categoryId).length;
    return Math.max(0, total - this.collapsedLimit);
  }

  toggleExpandCategory(categoryId: string): void {
    if (this.expandedCategoryIds.has(categoryId)) {
      this.expandedCategoryIds.delete(categoryId);
    } else {
      this.expandedCategoryIds.add(categoryId);
    }
  }

  getSpaceCategoryCount(spaceId: string): number {
    if (!spaceId) return this.service.categories.length;
    return this.service.categories.filter(c => c.spaceId === spaceId).length;
  }

  getSpaceName(spaceId: string): string {
    if (!spaceId) return '';
    return this.service.spaces.find(s => s.id === spaceId)?.name || '';
  }

  getColorHex(color: string): string {
    return this.colorOptions.find(c => c.key === color)?.hex || '#38BDF8';
  }

  extractDomain(rawUrl: string): string {
    try {
      const u = new URL(rawUrl);
      return u.hostname.replace(/^www\./, '');
    } catch {
      return rawUrl;
    }
  }

  getDomainInitial(item: BookmarkItem): string {
    const domain = this.extractDomain(item.url);
    const ch = (domain || item.title || 'B').trim().charAt(0).toUpperCase();
    return ch || 'B';
  }

  highlightSegments(text: string): HighlightSegment[] {
    const q = this.normalizedQuery;
    if (!q || !text) {
      return [{text: text || '', match: false}];
    }
    const lower = text.toLowerCase();
    const parts: HighlightSegment[] = [];
    let cursor = 0;
    while (cursor < text.length) {
      const idx = lower.indexOf(q, cursor);
      if (idx === -1) {
        parts.push({text: text.slice(cursor), match: false});
        break;
      }
      if (idx > cursor) {
        parts.push({text: text.slice(cursor, idx), match: false});
      }
      parts.push({text: text.slice(idx, idx + q.length), match: true});
      cursor = idx + q.length;
    }
    return parts;
  }

  trackById(_idx: number, item: { id: string }): string {
    return item.id;
  }

  // ==================== Inline Quick Add ====================

  startQuickAdd(categoryId: string): void {
    this.quickAddCategoryId = categoryId;
    this.quickAddUrl = '';
    setTimeout(() => {
      const input = document.getElementById(`bm-quick-input-${categoryId}`) as HTMLInputElement | null;
      input?.focus();
    }, 20);
  }

  cancelQuickAdd(): void {
    this.quickAddCategoryId = null;
    this.quickAddUrl = '';
  }

  onQuickAddBlur(): void {
    if (!this.quickAddUrl.trim() && !this.quickAddSubmitting) {
      this.cancelQuickAdd();
    }
  }

  async submitQuickAdd(categoryId: string): Promise<void> {
    const raw = this.quickAddUrl.trim();
    if (!raw || this.quickAddSubmitting) return;
    this.quickAddSubmitting = true;
    const created = await this.service.createItem({
      categoryId,
      url: raw,
      autoFetchMeta: true,
    });
    this.quickAddSubmitting = false;
    if (created) {
      this.quickAddUrl = '';
      this.quickAddCategoryId = null;
      this.service.showToast(this.i18n.t('bookmark.toast.savedFetchingMeta'), 'success');
    }
  }

  onHeaderAddClick(cat: BookmarkCategory, e: MouseEvent): void {
    e.stopPropagation();
    if (cat.collapsed) {
      this.openCreateItemModal(cat.id);
      return;
    }
    this.startQuickAdd(cat.id);
  }

  private getDefaultQuickCategoryId(): string {
    const visible = this.visibleCategories;
    const inbox = visible.find(c => c.isInbox) || this.service.categories.find(c => c.isInbox);
    return inbox?.id || visible[0]?.id || this.service.categories[0]?.id || '';
  }

  // ==================== Drag & Drop (Items across cards + Categories on grid) ====================

  onItemDrop(event: CdkDragDrop<string>): void {
    const item = event.item.data as BookmarkItem | undefined;
    if (!item) return;
    const targetCategoryId = event.container.data;
    const sameContainer = event.previousContainer === event.container;
    if (sameContainer && event.previousIndex === event.currentIndex) {
      return;
    }
    if (this.sortMode !== 'manual') {
      this.sortMode = 'manual';
    }
    void this.service.moveItem(item.id, targetCategoryId, event.currentIndex);
  }

  // ==================== Real Physical Category Card Drag & FLIP ====================

  onCategoryHeaderPointerDown(e: PointerEvent, cat: BookmarkCategory): void {
    if (e.button !== 0 || this.isSearching || this.catDrag) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a')) return;
    const cardEl = target?.closest('.bm-card') as HTMLElement | null;
    if (!cardEl) return;

    this.closeDropdown();
    this.pendingCatDrag = {
      cat,
      cardEl,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
    };
    this.dragPointerX = e.clientX;
    this.dragPointerY = e.clientY;
    this.installCategoryDragListeners();
  }

  private installCategoryDragListeners(): void {
    this.teardownCategoryDragListeners();
    this.ngZone.runOutsideAngular(() => {
      this.boundPointerMove = (ev: PointerEvent) => this.handleCategoryPointerMove(ev);
      this.boundPointerUp = () => this.handleCategoryPointerUp();
      window.addEventListener('pointermove', this.boundPointerMove, {passive: false});
      window.addEventListener('pointerup', this.boundPointerUp);
      window.addEventListener('pointercancel', this.boundPointerUp);
      window.addEventListener('blur', this.boundPointerUp);
    });
  }

  private teardownCategoryDragListeners(): void {
    if (this.boundPointerMove) {
      window.removeEventListener('pointermove', this.boundPointerMove);
      this.boundPointerMove = null;
    }
    if (this.boundPointerUp) {
      window.removeEventListener('pointerup', this.boundPointerUp);
      window.removeEventListener('pointercancel', this.boundPointerUp);
      window.removeEventListener('blur', this.boundPointerUp);
      this.boundPointerUp = null;
    }
  }

  private handleCategoryPointerMove(ev: PointerEvent): void {
    this.dragPointerX = ev.clientX;
    this.dragPointerY = ev.clientY;

    if (this.pendingCatDrag) {
      const dx = ev.clientX - this.pendingCatDrag.startX;
      const dy = ev.clientY - this.pendingCatDrag.startY;
      if (Math.hypot(dx, dy) < 4) {
        return;
      }
      ev.preventDefault();
      window.getSelection()?.removeAllRanges();
      const pending = this.pendingCatDrag;
      this.pendingCatDrag = null;
      const rect = pending.cardEl.getBoundingClientRect();
      const initialOrder = this.visibleCategories.map(c => c.id);
      this.dragPrevX = ev.clientX;
      this.dragTilt = 0;
      this.dragStartedAt = performance.now();
      this.dragLastSwapAt = 0;
      this.dragHasSwapped = false;
      this.ngZone.run(() => {
        this.catDrag = {
          cat: pending.cat,
          width: rect.width,
          height: rect.height,
          offsetX: pending.startX - rect.left,
          offsetY: pending.startY - rect.top,
          x: ev.clientX - (pending.startX - rect.left),
          y: ev.clientY - (pending.startY - rect.top),
          settling: false,
          initialOrder,
          liveOrder: [...initialOrder],
        };
        this.cachedMasonryKey = '';
        this.cdr.detectChanges();
      });
      this.startCategoryDragFrameLoop();
      return;
    }

    if (this.catDrag && !this.catDrag.settling) {
      ev.preventDefault();
    }
  }

  private startCategoryDragFrameLoop(): void {
    if (this.dragRafId !== null) {
      cancelAnimationFrame(this.dragRafId);
    }
    const tick = (now: number) => {
      if (!this.catDrag || this.catDrag.settling) {
        this.dragRafId = null;
        return;
      }

      const x = this.dragPointerX - this.catDrag.offsetX;
      const y = this.dragPointerY - this.catDrag.offsetY;
      this.catDrag.x = x;
      this.catDrag.y = y;

      // Smooth pickup lift (1.0 -> 1.022 over 110ms) + velocity-damped micro-tilt
      const liftT = Math.min(1, Math.max(0, (now - this.dragStartedAt) / 110));
      const easedLift = 1 - Math.pow(1 - liftT, 3);
      const scale = 1 + 0.022 * easedLift;

      const vx = this.dragPointerX - this.dragPrevX;
      this.dragPrevX = this.dragPointerX;
      const targetTilt = Math.max(-2.2, Math.min(2.2, vx * 0.09));
      this.dragTilt += (targetTilt - this.dragTilt) * 0.22;
      if (Math.abs(this.dragTilt) < 0.015 && Math.abs(vx) < 0.1) {
        this.dragTilt = 0;
      }

      const floatingEl = this.floatingCardRef?.nativeElement;
      if (floatingEl) {
        floatingEl.style.transform =
          `translate3d(${x}px, ${y}px, 0) scale(${scale.toFixed(4)}) rotate(${this.dragTilt.toFixed(3)}deg)`;
      }

      // Smooth edge auto-scroll when dragging near top/bottom of board
      const wrap = this.boardWrapRef?.nativeElement;
      if (wrap) {
        const wr = wrap.getBoundingClientRect();
        const topZone = wr.top + 88;
        const bottomZone = wr.bottom - 76;
        if (this.dragPointerY < topZone && wrap.scrollTop > 0) {
          const ratio = Math.min(1, (topZone - this.dragPointerY) / 88);
          wrap.scrollTop -= Math.ceil(4 + ratio * 14);
        } else if (
          this.dragPointerY > bottomZone &&
          wrap.scrollTop < wrap.scrollHeight - wrap.clientHeight
        ) {
          const ratio = Math.min(1, (this.dragPointerY - bottomZone) / 76);
          wrap.scrollTop += Math.ceil(4 + ratio * 14);
        }
      }

      this.maybeSwapCategorySlot(now);
      this.dragRafId = requestAnimationFrame(tick);
    };
    this.ngZone.runOutsideAngular(() => {
      this.dragRafId = requestAnimationFrame(tick);
    });
  }

  private maybeSwapCategorySlot(now: number): void {
    const drag = this.catDrag;
    const wrap = this.boardWrapRef?.nativeElement;
    if (!drag || drag.settling || !wrap) return;

    if (now - this.dragLastSwapAt < 180) return;

    const px = this.dragPointerX;
    const py = this.dragPointerY;
    if (
      this.dragHasSwapped &&
      Math.hypot(px - this.dragLastSwapX, py - this.dragLastSwapY) < 12
    ) {
      return;
    }

    const placeholder = wrap.querySelector('.bm-card-slot-placeholder') as HTMLElement | null;
    if (placeholder) {
      const pr = placeholder.getBoundingClientRect();
      if (
        px >= pr.left - 4 &&
        px <= pr.right + 4 &&
        py >= pr.top - 4 &&
        py <= pr.bottom + 4
      ) {
        return; // Cursor is already inside the target slot
      }
    }

    const cols = Array.from(wrap.querySelectorAll('.bm-masonry-col')) as HTMLElement[];
    if (!cols.length) return;

    // Pick column under pointer (or nearest horizontally)
    let targetColIdx = 0;
    let targetColRect = cols[0].getBoundingClientRect();
    let bestDist = Infinity;
    for (let i = 0; i < cols.length; i++) {
      const r = cols[i].getBoundingClientRect();
      const dist = px < r.left ? r.left - px : px > r.right ? px - r.right : 0;
      if (dist < bestDist) {
        bestDist = dist;
        targetColIdx = i;
        targetColRect = r;
      }
    }

    const order = drag.liveOrder;
    const currentIdx = order.indexOf(drag.cat.id);
    if (currentIdx === -1) return;

    const catById = new Map(this.visibleCategories.map(c => [c.id, c]));
    const estWeightById = new Map<string, number>();
    const visualHeightById = new Map<string, number>();
    for (const id of order) {
      const cat = catById.get(id);
      if (cat) {
        const est = this.estimateCategoryWeight(cat);
        estWeightById.set(id, est);
        visualHeightById.set(id, est);
      }
    }
    wrap.querySelectorAll('.bm-card[data-cat-id]').forEach(node => {
      const el = node as HTMLElement;
      const id = el.getAttribute('data-cat-id');
      if (id && el.offsetHeight > 0) {
        visualHeightById.set(id, el.offsetHeight + 6);
      }
    });
    visualHeightById.set(drag.cat.id, drag.height + 6);

    const without = order.filter(id => id !== drag.cat.id);
    const pinnedCount = without.filter(id => catById.get(id)?.pinned).length;
    const minK = drag.cat.pinned ? 0 : pinnedCount;
    const maxK = drag.cat.pinned ? pinnedCount : without.length;
    const colCount = cols.length;
    const desiredTopY = Math.max(0, py - targetColRect.top - drag.offsetY);

    const scoreCandidate = (k: number): number => {
      const estHeights = new Array<number>(colCount).fill(0);
      const visHeights = new Array<number>(colCount).fill(0);
      let placedCol = 0;
      let placedY = 0;

      for (let step = 0; step <= without.length; step++) {
        const id = step < k ? without[step] : step === k ? drag.cat.id : without[step - 1];
        let minCol = 0;
        for (let c = 1; c < colCount; c++) {
          if (estHeights[c] < estHeights[minCol]) {
            minCol = c;
          }
        }
        if (id === drag.cat.id) {
          placedCol = minCol;
          placedY = visHeights[minCol];
          break;
        }
        estHeights[minCol] += estWeightById.get(id) ?? 100;
        visHeights[minCol] += visualHeightById.get(id) ?? 100;
      }

      return (
        Math.abs(placedCol - targetColIdx) * 10000 +
        Math.abs(placedY - desiredTopY) +
        Math.abs(k - currentIdx) * 0.4
      );
    };

    const currentScore = scoreCandidate(currentIdx);
    let bestK = currentIdx;
    let bestScore = currentScore;

    for (let k = minK; k <= maxK; k++) {
      if (k === currentIdx) continue;
      const sc = scoreCandidate(k);
      if (sc < bestScore) {
        bestScore = sc;
        bestK = k;
      }
    }

    if (bestK === currentIdx || bestScore + 18 >= currentScore) return;

    const nextOrder = [...without];
    nextOrder.splice(bestK, 0, drag.cat.id);
    this.dragLastSwapAt = now;
    this.dragLastSwapX = px;
    this.dragLastSwapY = py;
    this.dragHasSwapped = true;
    this.applyFlipCategoryOrder(nextOrder);
  }

  private applyFlipCategoryOrder(nextOrder: string[]): void {
    const wrap = this.boardWrapRef?.nativeElement;
    if (!wrap || !this.catDrag) return;

    // FIRST: measure all sibling cards before reorder
    const firstRects = new Map<string, DOMRect>();
    wrap.querySelectorAll('.bm-card[data-cat-id]').forEach(node => {
      const el = node as HTMLElement;
      const id = el.getAttribute('data-cat-id');
      if (id) firstRects.set(id, el.getBoundingClientRect());
    });

    this.ngZone.run(() => {
      if (!this.catDrag) return;
      this.catDrag.liveOrder = nextOrder;
      this.cachedMasonryKey = '';
      this.cdr.detectChanges();
    });

    // LAST -> INVERT -> PLAY
    const animated: HTMLElement[] = [];
    wrap.querySelectorAll('.bm-card[data-cat-id]').forEach(node => {
      const el = node as HTMLElement;
      const id = el.getAttribute('data-cat-id');
      if (!id) return;
      const first = firstRects.get(id);
      if (!first) return;
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        el.style.transition = 'none';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        animated.push(el);
      }
    });

    if (animated.length) {
      // Force single layout flush before playing smooth FLIP glide
      void wrap.offsetHeight;
      for (const el of animated) {
        el.style.transition = 'transform 220ms cubic-bezier(.2, .9, .2, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
        const cleanup = () => {
          el.style.transition = '';
          el.style.transform = '';
        };
        el.addEventListener('transitionend', cleanup, {once: true});
        setTimeout(cleanup, 260);
      }
    }
  }

  private handleCategoryPointerUp(): void {
    this.teardownCategoryDragListeners();
    if (this.pendingCatDrag) {
      this.pendingCatDrag = null;
      return;
    }
    if (!this.catDrag || this.catDrag.settling) return;
    this.settleCategoryDrag(false);
  }

  private cancelCategoryDrag(): void {
    this.teardownCategoryDragListeners();
    if (!this.catDrag || this.catDrag.settling) return;
    this.applyFlipCategoryOrder([...this.catDrag.initialOrder]);
    this.settleCategoryDrag(true);
  }

  private settleCategoryDrag(cancelled: boolean): void {
    if (!this.catDrag) return;
    if (this.dragRafId !== null) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = null;
    }

    const finalOrder = cancelled ? [...this.catDrag.initialOrder] : [...this.catDrag.liveOrder];
    const changed =
      !cancelled &&
      finalOrder.some((id, idx) => id !== this.catDrag!.initialOrder[idx]);

    this.ngZone.run(() => {
      if (!this.catDrag) return;
      this.catDrag.settling = true;
      this.cdr.detectChanges();
    });

    const wrap = this.boardWrapRef?.nativeElement;
    const placeholder = wrap?.querySelector('.bm-card-slot-placeholder') as HTMLElement | null;
    const floatingEl = this.floatingCardRef?.nativeElement;

    if (placeholder && floatingEl) {
      const dest = placeholder.getBoundingClientRect();
      floatingEl.style.transition =
        'transform 190ms cubic-bezier(.2, .9, .2, 1), box-shadow 190ms ease, border-color 190ms ease, background 190ms ease';
      floatingEl.style.transform = `translate3d(${dest.left}px, ${dest.top}px, 0) scale(1) rotate(0deg)`;
    }

    if (this.dragSettleTimer) {
      clearTimeout(this.dragSettleTimer);
    }
    this.dragSettleTimer = setTimeout(() => {
      this.dragSettleTimer = null;
      this.ngZone.run(() => {
        this.catDrag = null;
        this.cachedMasonryKey = '';
        if (changed) {
          void this.service.reorderCategories(finalOrder);
        }
        this.cdr.detectChanges();
      });
    }, 195);
  }

  // ==================== Context Menus ====================

  prepareSpaceMenu(space: BookmarkSpace): void {
    this.ctxMenuData = [
      {
        label: this.i18n.t('bookmark.ctx.renameGroup'),
        action: 'rename-space',
        handle: () => this.openEditSpaceModal(space),
      },
      {
        label: this.i18n.t('bookmark.ctx.deleteGroup'),
        action: 'delete-space',
        danger: true,
        divider: true,
        handle: () => void this.service.deleteSpace(space.id),
      },
    ];
  }

  prepareCategoryMenu(cat: BookmarkCategory): void {
    this.ctxMenuData = [
      {
        label: this.i18n.t('bookmark.ctx.addLinkHere'),
        action: 'add-item',
        handle: () => this.openCreateItemModal(cat.id),
      },
      {
        label: this.i18n.t('bookmark.card.editCategory'),
        action: 'edit-cat',
        handle: () => this.openEditCategoryModal(cat),
      },
      {
        label: this.i18n.t(cat.pinned ? 'bookmark.ctx.unpinCategory' : 'bookmark.ctx.pinCategory'),
        action: 'pin-cat',
        handle: () =>
          void this.service.updateCategory({id: cat.id, pinned: !cat.pinned}, true),
      },
      {
        label: this.i18n.t(cat.collapsed ? 'bookmark.ctx.expandCard' : 'bookmark.ctx.collapseCard'),
        action: 'collapse-cat',
        handle: () =>
          void this.service.updateCategory({id: cat.id, collapsed: !cat.collapsed}, true),
      },
      {
        label: this.i18n.t('bookmark.catModal.deleteCategory'),
        action: 'delete-cat',
        danger: true,
        divider: true,
        handle: () => this.openDeleteCategoryModal(cat),
      },
    ];
  }

  prepareItemMenu(item: BookmarkItem): void {
    this.ctxMenuData = [
      {
        label: this.i18n.t('bookmark.ctx.openInBrowser'),
        action: 'open',
        handle: () => void this.service.openItem(item),
      },
      {
        label: this.i18n.t('bookmark.ctx.copyUrl'),
        action: 'copy-url',
        handle: () => void this.service.copyText(item.url, this.i18n.t('bookmark.toast.copiedUrl')),
      },
      {
        label: this.i18n.t('bookmark.ctx.copyMarkdown'),
        action: 'copy-md',
        handle: () =>
          void this.service.copyText(`[${item.title}](${item.url})`, this.i18n.t('bookmark.toast.copiedMarkdown')),
      },
      {
        label: this.i18n.t(item.pinned ? 'bookmark.ctx.unpinLink' : 'bookmark.ctx.pinLink'),
        action: 'pin-item',
        divider: true,
        handle: () =>
          void this.service.updateItem({id: item.id, pinned: !item.pinned}, true),
      },
      {
        label: this.i18n.t('bookmark.ctx.refreshMeta'),
        action: 'refresh-meta',
        handle: () => {
          this.service.showToast(this.i18n.t('bookmark.toast.fetchingMeta'), 'info', 1600);
          void this.service.refreshItemMetaInBackground(item.id, item.url, true);
        },
      },
      {
        label: this.i18n.t('bookmark.ctx.editBookmark'),
        action: 'edit-item',
        handle: () => this.openEditItemModal(item),
      },
      {
        label: this.i18n.t('bookmark.ctx.deleteBookmark'),
        action: 'delete-item',
        danger: true,
        divider: true,
        handle: () => void this.service.deleteItem(item.id),
      },
    ];
  }

  // ==================== Space Modal ====================

  openCreateSpaceModal(): void {
    this.editingSpaceId = null;
    this.spaceFormName = '';
    this.spaceFormColor = 'sky';
    this.spaceModalOpen = true;
  }

  openEditSpaceModal(space: BookmarkSpace): void {
    this.editingSpaceId = space.id;
    this.spaceFormName = space.name;
    this.spaceFormColor = space.color || 'sky';
    this.spaceModalOpen = true;
  }

  async saveSpaceModal(): Promise<void> {
    const name = this.spaceFormName.trim();
    if (!name) return;
    if (this.editingSpaceId) {
      const ok = await this.service.updateSpace(this.editingSpaceId, name, this.spaceFormColor);
      if (ok) this.spaceModalOpen = false;
    } else {
      const created = await this.service.createSpace(name, this.spaceFormColor);
      if (created) this.spaceModalOpen = false;
    }
  }

  // ==================== Category Modal ====================

  openCreateCategoryModal(): void {
    this.editingCategoryId = null;
    this.catFormName = '';
    const nextColor =
      this.colorOptions[this.service.categories.length % this.colorOptions.length].key;
    this.catFormColor = nextColor;
    this.catFormIcon = 'bookmark';
    this.catFormSpaceId = this.service.activeSpaceId;
    this.catFormPinned = false;
    this.categoryModalOpen = true;
  }

  openEditCategoryModal(cat: BookmarkCategory): void {
    this.editingCategoryId = cat.id;
    this.catFormName = cat.name;
    this.catFormColor = cat.color || 'sky';
    this.catFormIcon = cat.icon || 'bookmark';
    this.catFormSpaceId = cat.spaceId || '';
    this.catFormPinned = cat.pinned;
    this.categoryModalOpen = true;
  }

  async saveCategoryModal(): Promise<void> {
    const name = this.catFormName.trim();
    if (!name) return;
    if (this.editingCategoryId) {
      const updated = await this.service.updateCategory({
        id: this.editingCategoryId,
        name,
        color: this.catFormColor,
        icon: this.catFormIcon,
        spaceId: this.catFormSpaceId,
        pinned: this.catFormPinned,
      });
      if (updated) this.categoryModalOpen = false;
    } else {
      const created = await this.service.createCategory(
        name,
        this.catFormColor,
        this.catFormIcon,
        this.catFormSpaceId,
      );
      if (created) {
        if (this.catFormPinned) {
          await this.service.updateCategory({id: created.id, pinned: true}, true);
        }
        this.categoryModalOpen = false;
      }
    }
  }

  openDeleteCategoryModal(cat: BookmarkCategory): void {
    const count = this.getAllItemsForCategory(cat.id).length;
    if (count === 0) {
      void this.service.deleteCategory(cat.id);
      return;
    }
    this.deleteCategoryTarget = cat;
    const fallback = this.service.categories.find(c => c.id !== cat.id && c.isInbox)
      || this.service.categories.find(c => c.id !== cat.id);
    this.deleteCategoryMoveToId = fallback?.id || '';
  }

  deleteEditingCategory(): void {
    if (!this.editingCategoryId) return;
    const cat = this.service.categories.find(c => c.id === this.editingCategoryId);
    this.categoryModalOpen = false;
    if (cat) {
      this.openDeleteCategoryModal(cat);
    }
  }

  get deleteCategoryItemCount(): number {
    if (!this.deleteCategoryTarget) return 0;
    return this.getAllItemsForCategory(this.deleteCategoryTarget.id).length;
  }

  get otherCategoriesForMove(): BookmarkCategory[] {
    if (!this.deleteCategoryTarget) return [];
    return this.service.categories.filter(c => c.id !== this.deleteCategoryTarget!.id);
  }

  async confirmDeleteCategory(): Promise<void> {
    if (!this.deleteCategoryTarget) return;
    const targetId = this.deleteCategoryTarget.id;
    const moveTo = this.deleteCategoryMoveToId || undefined;
    const ok = await this.service.deleteCategory(targetId, moveTo);
    if (ok) {
      this.deleteCategoryTarget = null;
    }
  }

  // ==================== Item Modal ====================

  openCreateItemModal(categoryId: string, presetUrl = ''): void {
    this.editingItemId = null;
    this.itemFormCategoryId = categoryId || this.getDefaultQuickCategoryId();
    this.itemFormUrl = presetUrl;
    this.itemFormTitle = '';
    this.itemFormNote = '';
    this.itemFormDescription = '';
    this.itemFormFavicon = '';
    this.itemFormPinned = false;
    this.itemFormShowDesc = false;
    this.itemMetaLoading = false;
    this.itemModalOpen = true;
    if (presetUrl) {
      void this.fetchItemFormMeta();
    }
  }

  openEditItemModal(item: BookmarkItem): void {
    this.editingItemId = item.id;
    this.itemFormCategoryId = item.categoryId;
    this.itemFormUrl = item.url;
    this.itemFormTitle = item.title;
    this.itemFormNote = item.note;
    this.itemFormDescription = item.description;
    this.itemFormFavicon = item.favicon;
    this.itemFormPinned = item.pinned;
    this.itemFormShowDesc = !!item.description?.trim();
    this.itemMetaLoading = false;
    this.itemModalOpen = true;
  }

  async fetchItemFormMeta(): Promise<void> {
    const raw = this.itemFormUrl.trim();
    if (!raw || this.itemMetaLoading) return;
    this.itemMetaLoading = true;
    try {
      const meta = await this.service.fetchMeta(raw);
      if (meta.title && !this.itemFormTitle.trim()) {
        this.itemFormTitle = meta.title;
      }
      if (meta.description && !this.itemFormDescription.trim()) {
        this.itemFormDescription = meta.description;
      }
      if (meta.favicon) {
        this.itemFormFavicon = meta.favicon;
      }
    } catch (err) {
      this.service.showToast(typeof err === 'string' ? err : this.i18n.t('bookmark.toast.fetchMetaFailed'), 'error');
    } finally {
      this.itemMetaLoading = false;
    }
  }

  async saveItemModal(): Promise<void> {
    const url = this.itemFormUrl.trim();
    if (!url || !this.itemFormCategoryId) return;

    if (this.editingItemId) {
      const updated = await this.service.updateItem({
        id: this.editingItemId,
        categoryId: this.itemFormCategoryId,
        url,
        title: this.itemFormTitle.trim() || undefined,
        description: this.itemFormDescription.trim(),
        note: this.itemFormNote.trim(),
        favicon: this.itemFormFavicon,
        pinned: this.itemFormPinned,
      });
      if (updated) this.itemModalOpen = false;
    } else {
      const created = await this.service.createItem({
        categoryId: this.itemFormCategoryId,
        url,
        title: this.itemFormTitle.trim() || undefined,
        description: this.itemFormDescription.trim(),
        note: this.itemFormNote.trim(),
        favicon: this.itemFormFavicon,
        autoFetchMeta: !this.itemFormTitle.trim() || !this.itemFormFavicon,
      });
      if (created) {
        if (this.itemFormPinned) {
          await this.service.updateItem({id: created.id, pinned: true}, true);
        }
        this.itemModalOpen = false;
      }
    }
  }

  // ==================== Chrome Sync & Import / Export Modal ====================

  async openSyncModal(tab: 'chrome' | 'html' = 'chrome'): Promise<void> {
    this.syncModalTab = tab;
    this.syncTargetSpaceId = this.service.activeSpaceId;
    this.lastImportReport = null;
    this.htmlImportText = '';
    this.syncModalOpen = true;
    await this.loadChromeProfiles();
  }

  async loadChromeProfiles(): Promise<void> {
    this.chromeLoading = true;
    try {
      this.chromeProfiles = await this.service.listChromeProfiles();
    } catch {
      this.chromeProfiles = [];
    } finally {
      this.chromeLoading = false;
    }
  }

  async syncChromeProfile(profile: ChromeProfileInfo): Promise<void> {
    if (this.chromeSyncingDir) return;
    this.chromeSyncingDir = profile.profileDir;
    const report = await this.service.syncChromeProfile(
      profile.profileDir,
      this.syncTargetSpaceId,
    );
    this.chromeSyncingDir = null;
    if (report) {
      this.lastImportReport = report;
    }
  }

  onHtmlFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.htmlImportText = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsText(file);
    input.value = '';
  }

  async runHtmlImport(): Promise<void> {
    const html = this.htmlImportText.trim();
    if (!html || this.htmlImporting) return;
    this.htmlImporting = true;
    const report = await this.service.importHtml(html, this.syncTargetSpaceId);
    this.htmlImporting = false;
    if (report) {
      this.lastImportReport = report;
      this.htmlImportText = '';
    }
  }

  async runHtmlExport(): Promise<void> {
    const html = await this.service.exportHtml();
    if (!html) return;
    const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    a.href = url;
    a.download = `racoon-bookmarks-${stamp}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.service.showToast(this.i18n.t('bookmark.toast.exportedHtml'), 'success');
  }
}
