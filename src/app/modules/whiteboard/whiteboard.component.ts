import {ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {Subscription} from 'rxjs';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {confirm as tauriConfirmDialog, open as tauriOpenDialog} from '@tauri-apps/api/dialog';
import {MenuDataItem} from '../../share/components/contextMenu/contextMenu.component';
import {I18nService} from '../../share/i18n';
import {WhiteboardApi} from './whiteboard.api';
import {SidebarLayoutService} from '../../share/services/sidebar-layout.service';
import {BoardCollabPeerView, WhiteboardCollabService} from './whiteboard-collab.service';
import {WhiteboardExportService} from './whiteboard-export.service';
import {WhiteboardCanvasComponent} from './canvas/whiteboard-canvas.component';
import {
  WHITEBOARD_TEMPLATES,
  WhiteboardTemplatePreset,
  buildDocFromTemplate,
} from './whiteboard-templates';
import {
  QUICK_STICKY_BOARD_ID,
  WhiteboardDoc,
  WhiteboardRecord,
  WhiteboardSearchHit,
  WhiteboardSummary,
  WhiteboardViewport,
  createEmptyDoc,
} from './whiteboard.types';
import {
  computeWhiteboardDiff,
  findBestOriginalMatch,
  isConflictCopyTitle,
  WhiteboardDiffNodeSummary,
  WhiteboardDiffResult,
} from '../../share/utils/conflict-diff.util';

type GalleryCategory = 'all' | 'recent' | 'favorites';
type GalleryLayout = 'grid' | 'list';

interface WhiteboardConflictNodeRow {
  kind: 'added' | 'changed' | 'removed';
  badgeKey: string;
  item: WhiteboardDiffNodeSummary;
}

interface BoardTimeGroup {
  key: string;
  label: string;
  boards: WhiteboardSummary[];
}

interface MorphTargetMetrics {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  cardRadiusCss: string;
}

const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MORPH_ENTER_DURATION_MS = 340;
const MORPH_EXIT_DURATION_MS = 320;
const MORPH_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

@Component({
  selector: 'app-whiteboard',
  templateUrl: './whiteboard.component.html',
  styleUrls: ['./whiteboard.component.scss'],
  providers: [WhiteboardCollabService],
})
export class WhiteboardComponent implements OnInit, OnDestroy {
  @ViewChild('sidebarCtxAnchor', {static: true}) sidebarCtxAnchor!: ElementRef<HTMLDivElement>;
  @ViewChild('sidebarCtxTrigger', {static: true}) sidebarCtxTrigger!: CdkContextMenuTrigger;
  @ViewChild('shellRef') shellRef?: ElementRef<HTMLDivElement>;
  @ViewChild('galleryLayoutRef') galleryLayoutRef?: ElementRef<HTMLDivElement>;
  @ViewChild('galleryScrollRef') galleryScrollRef?: ElementRef<HTMLDivElement>;
  @ViewChild('morphScrimRef') morphScrimRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasMainRef') canvasMainRef?: ElementRef<HTMLElement>;
  @ViewChild('topPillRef') topPillRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasStageWrapRef') canvasStageWrapRef?: ElementRef<HTMLDivElement>;
  @ViewChild('gallerySearchInputRef') gallerySearchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('canvasGlobalSearchInputRef') canvasGlobalSearchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild(WhiteboardCanvasComponent) canvasComp?: WhiteboardCanvasComponent;

  readonly quickStickyBoardId = QUICK_STICKY_BOARD_ID;
  readonly templates = WHITEBOARD_TEMPLATES;
  readonly isConflictCopyTitle = isConflictCopyTitle;
  templatePickerOpen = false;
  creatingTemplate = false;

  conflictDiffOpen = false;
  conflictDiffLoading = false;
  conflictDiffResolving = false;
  conflictDiffError = '';
  conflictDiffCopy: WhiteboardRecord | null = null;
  conflictDiffOrig: WhiteboardRecord | null = null;
  conflictDiffResult: WhiteboardDiffResult | null = null;
  conflictDiffRows: WhiteboardConflictNodeRow[] = [];
  private conflictDiffReqSeq = 0;

  private _viewMode: 'gallery' | 'canvas' = 'gallery';
  get viewMode(): 'gallery' | 'canvas' {
    return this._viewMode;
  }
  set viewMode(value: 'gallery' | 'canvas') {
    if (this._viewMode === value) return;
    this._viewMode = value;
    this.sidebarLayout.setModuleAvailable('whiteboard', value === 'gallery');
  }
  transitionPhase: 'idle' | 'entering' | 'exiting' = 'idle';
  galleryCategory: GalleryCategory = 'recent';
  galleryLayout: GalleryLayout = 'grid';
  get sidebarOpen(): boolean {
    return !this.sidebarLayout.isCollapsed;
  }
  private sidebarSub?: Subscription;

  collapseSidebar(): void {
    this.sidebarLayout.collapse();
  }

  boards: WhiteboardSummary[] = [];
  searchQuery = '';
  globalSearchOpen = false;
  canvasGlobalSearchOpen = false;
  globalSearchLoading = false;
  globalSearchHits: WhiteboardSearchHit[] = [];
  canvasPresenting = false;
  loading = true;
  galleryReady = false;

  activeBoardId = '';
  activeTitle = '';
  activePinned = false;
  activeDoc: WhiteboardDoc = createEmptyDoc();
  activeViewport: WhiteboardViewport = {x: 420, y: 280, zoom: 1};

  renamingBoardId: string | null = null;
  renameDraft = '';
  editingHeaderTitle = false;
  headerTitleDraft = '';

  saveState: 'saved' | 'saving' | 'dirty' = 'saved';
  collabPeers: BoardCollabPeerView[] = [];
  collabSynced = false;
  sidebarMenuData: MenuDataItem[] = [];
  gcMessage = '';
  gcRunning = false;
  quickStickyShortcutBadge = '⌥⇧N';

  private saveTimer: any = null;
  private thumbTimer: any = null;
  private gcTimer: any = null;
  private globalSearchTimer: any = null;
  private globalSearchSeq = 0;
  private dirty = false;
  private thumbnailDirty = false;
  private thumbHydrating = new Set<string>();
  private unlistenQuickSticky?: UnlistenFn;
  private unlistenCloudWhiteboards?: UnlistenFn;
  private querySub?: Subscription;
  private savedGalleryScrollTop = 0;
  private transitionToken = 0;
  private activeMorphAnims: Animation[] = [];
  private activeMorphFinishTimer: any = null;
  private activeMorphPrepRaf = 0;
  private mountRaf1 = 0;
  private mountRaf2 = 0;
  private bgInitTimer: any = null;
  private destroyed = false;

  get showGalleryLayer(): boolean {
    return this.viewMode === 'gallery' || this.transitionPhase !== 'idle';
  }

  get showCanvasLayer(): boolean {
    return this.viewMode === 'canvas' || this.transitionPhase !== 'idle';
  }

  constructor(
    private api: WhiteboardApi,
    private collab: WhiteboardCollabService,
    private exportService: WhiteboardExportService,
    private cdr: ChangeDetectorRef,
    private router: Router,
    private route: ActivatedRoute,
    private zone: NgZone,
    public sidebarLayout: SidebarLayoutService,
    private i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.sidebarLayout.setModuleAvailable('whiteboard', this.viewMode === 'gallery');
    this.sidebarSub = this.sidebarLayout.collapsed$.subscribe(() => {
      this.cdr.markForCheck();
    });
    if (this.api.cachedQuickStickyShortcut !== null) {
      this.quickStickyShortcutBadge = this.api.cachedQuickStickyShortcut;
    }
    this.querySub = this.route.queryParamMap.subscribe((params) => {
      if (params.get('open') === 'quick_sticky') {
        const previewAssetId = params.get('previewAssetId') || undefined;
        const previewName = params.get('previewName') || undefined;
        void this.openQuickStickyBoard(previewAssetId, previewName);
      }
    });
    listen('WHITEBOARD_QUICK_STICKY_UPDATED', () => {
      this.zone.run(() => {
        void this.handleQuickStickyUpdated();
      });
    })
      .then((unlisten) => {
        if (this.destroyed) {
          unlisten();
          return;
        }
        this.unlistenQuickSticky = unlisten;
      })
      .catch(() => {});
    listen('CLOUD_SYNC_WHITEBOARDS_CHANGED', () => {
      this.zone.run(() => {
        void this.handleCloudWhiteboardsUpdated();
      });
    })
      .then((unlisten) => {
        if (this.destroyed) {
          unlisten();
          return;
        }
        this.unlistenCloudWhiteboards = unlisten;
      })
      .catch(() => {});

    // Paint the gallery sidebar & toolbar immediately, then mount board cards & background jobs asynchronously.
    this.zone.runOutsideAngular(() => {
      this.mountRaf1 = requestAnimationFrame(() => {
        this.mountRaf1 = 0;
        if (this.destroyed) return;
        this.mountRaf2 = requestAnimationFrame(() => {
          this.mountRaf2 = 0;
          if (this.destroyed) return;
          void this.api.setDisplayRefresh(true).catch(() => {});
          this.zone.run(() => {
            const cached = this.api.cachedBoards;
            if (cached) {
              this.boards = cached;
              if (this.recentCount === 0 && this.normalBoards.length > 0) {
                this.galleryCategory = 'all';
              }
              this.loading = false;
              this.galleryReady = true;
              this.cdr.markForCheck();
              void this.loadBoardList(true);
            } else {
              void this.loadBoardList(false);
            }
          });
          this.bgInitTimer = setTimeout(() => {
            this.bgInitTimer = null;
            if (this.destroyed) return;
            if (this.api.cachedQuickStickyShortcut === null) {
              void this.loadQuickStickyShortcut();
            }
            if (!this.api.ocrIndexed) {
              this.api.ocrIndexed = true;
              void this.api.indexMissingOcr(12).catch(() => {});
            }
            void this.collab.startIndex((deletedBoardId) => {
              void this.handleRemoteCollabIndex(deletedBoardId);
            });
            if (this.viewMode === 'gallery' && this.normalBoards.length > 0) {
              void this.hydrateMissingThumbnails(this.normalBoards);
            }
          }, 420);
        });
      });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.boards.length > 0) {
      this.api.cachedBoards = this.boards;
    }
    if (this.mountRaf1) {
      cancelAnimationFrame(this.mountRaf1);
      this.mountRaf1 = 0;
    }
    if (this.mountRaf2) {
      cancelAnimationFrame(this.mountRaf2);
      this.mountRaf2 = 0;
    }
    if (this.bgInitTimer) {
      clearTimeout(this.bgInitTimer);
      this.bgInitTimer = null;
    }
    this.collab.leaveBoard();
    this.collab.stopIndex();
    this.zone.runOutsideAngular(() => {
      void this.api.setDisplayRefresh(false).catch(() => {});
    });
    this.cancelHeroMorph();
    this.sidebarSub?.unsubscribe();
    this.sidebarLayout.setModuleAvailable('whiteboard', false);
    this.querySub?.unsubscribe();
    this.unlistenQuickSticky?.();
    this.unlistenCloudWhiteboards?.();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.thumbTimer) {
      clearTimeout(this.thumbTimer);
      this.thumbTimer = null;
    }
    if (this.gcTimer) {
      clearTimeout(this.gcTimer);
      this.gcTimer = null;
    }
    if (this.globalSearchTimer) {
      clearTimeout(this.globalSearchTimer);
      this.globalSearchTimer = null;
    }
    if ((this.dirty || this.thumbnailDirty) && this.activeBoardId) {
      void this.flushSave(true);
    }
  }

  // ==================== Gallery Categories & Time Grouping ====================

  private get normalBoards(): WhiteboardSummary[] {
    return this.boards.filter((b) => b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky');
  }

  get quickStickyBoard(): WhiteboardSummary | undefined {
    return this.boards.find((b) => b.id === QUICK_STICKY_BOARD_ID || b.kind === 'quick_sticky');
  }

  get quickStickyCount(): number {
    return this.quickStickyBoard?.node_count ?? 0;
  }

  get isQuickStickyBoard(): boolean {
    return this.activeBoardId === QUICK_STICKY_BOARD_ID;
  }

  get allCount(): number {
    return this.normalBoards.length;
  }

  get recentCount(): number {
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    return this.normalBoards.filter((b) => (b.updated_at || b.created_at) >= cutoff).length;
  }

  get favoritesCount(): number {
    return this.normalBoards.filter((b) => b.pinned).length;
  }

  get categoryTitle(): string {
    switch (this.galleryCategory) {
      case 'recent': return this.i18n.t('whiteboard.gallery.recent');
      case 'favorites': return this.i18n.t('whiteboard.gallery.favorites');
      default: return this.i18n.t('whiteboard.gallery.allBoards');
    }
  }

  get categoryAccent(): string {
    switch (this.galleryCategory) {
      case 'recent': return '#F59E0B';
      case 'favorites': return '#F43F5E';
      default: return '#3B82F6';
    }
  }

  get visibleBoards(): WhiteboardSummary[] {
    const now = Date.now();
    const q = this.searchQuery.trim().toLowerCase();
    let list = this.normalBoards;

    if (this.galleryCategory === 'recent') {
      list = list.filter((b) => now - (b.updated_at || b.created_at) <= RECENT_WINDOW_MS);
    } else if (this.galleryCategory === 'favorites') {
      list = list.filter((b) => b.pinned);
    }

    if (q) {
      list = list.filter((b) => b.title.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => (b.updated_at || b.created_at) - (a.updated_at || a.created_at));
  }

  get groupedBoards(): BoardTimeGroup[] {
    const list = this.visibleBoards;
    if (!list.length) return [];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 7 * 86_400_000;
    const thirtyDaysAgo = startOfToday - 30 * 86_400_000;

    const groups = new Map<string, BoardTimeGroup>();
    const addToGroup = (key: string, label: string, b: WhiteboardSummary) => {
      let g = groups.get(key);
      if (!g) {
        g = {key, label, boards: []};
        groups.set(key, g);
      }
      g.boards.push(b);
    };

    for (const b of list) {
      const ts = b.updated_at || b.created_at || 0;
      if (ts >= startOfToday) {
        addToGroup('today', this.i18n.t('whiteboard.gallery.groupToday'), b);
      } else if (ts >= sevenDaysAgo) {
        addToGroup('7d', this.i18n.t('whiteboard.gallery.group7d'), b);
      } else if (ts >= thirtyDaysAgo) {
        addToGroup('30d', this.i18n.t('whiteboard.gallery.group30d'), b);
      } else {
        const yr = new Date(ts).getFullYear();
        addToGroup(`year-${yr}`, this.i18n.t('whiteboard.gallery.groupYear', {year: yr}), b);
      }
    }

    return Array.from(groups.values());
  }

  // ==================== Load & Hydrate Thumbnails ====================

  private boardsFingerprint(list: ReadonlyArray<WhiteboardSummary>): string {
    let out = String(list.length);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      out += `|${b.id}:${b.title}:${b.pinned ? 1 : 0}:${b.node_count}:${b.updated_at}:${b.thumbnail?.length || 0}`;
    }
    return out;
  }

  private async loadBoardList(silent = false): Promise<void> {
    if (!silent) {
      this.loading = true;
    }
    try {
      // 自动幂等迁移旧版「流程图」模块中的未迁移图表（每个会话仅检查一次，避免切入白板重复阻塞）
      if (!this.api.flowchartsMigrated) {
        this.api.flowchartsMigrated = true;
        try {
          const report = await this.api.migrateFlowcharts(false);
          if (report.migratedCount > 0) {
            this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.migratedFlowcharts', {count: report.migratedCount}));
          }
        } catch {
          // ignore in non-tauri test environments
        }
      }

      let list = await this.api.list();
      if (this.destroyed) return;
      const hasNormal = list.some((b) => b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky');
      if (!hasNormal) {
        await this.createWelcomeBoard();
        if (this.destroyed) return;
        list = await this.api.list();
      }
      if (this.destroyed) return;
      this.api.cachedBoards = list;
      if (!silent || this.boardsFingerprint(this.boards) !== this.boardsFingerprint(list)) {
        this.boards = list;
        if (this.recentCount === 0 && this.normalBoards.length > 0) {
          this.galleryCategory = 'all';
        }
      }
    } catch (err) {
      console.error('[Whiteboard] init failed:', err);
    } finally {
      if (!this.destroyed) {
        this.loading = false;
        this.galleryReady = true;
        this.cdr.markForCheck();
      }
    }
  }

  private async loadQuickStickyShortcut(): Promise<void> {
    try {
      const cfg = await this.api.getQuickStickyShortcut();
      const badge = cfg.enabled ? this.formatShortcutBadge(cfg.shortcut) : '';
      this.api.cachedQuickStickyShortcut = badge;
      if (!this.destroyed) {
        this.quickStickyShortcutBadge = badge;
        this.cdr.markForCheck();
      }
    } catch {
      // ignore in non-tauri test environments
    }
  }

  private formatShortcutBadge(acc: string): string {
    return acc
      .split('+')
      .map((part) => {
        const up = part.trim().toUpperCase();
        if (up === 'OPTION' || up === 'ALT') return '⌥';
        if (up === 'SHIFT') return '⇧';
        if (up === 'COMMAND' || up === 'CMD' || up === 'SUPER') return '⌘';
        if (up === 'CONTROL' || up === 'CTRL') return '⌃';
        if (up === 'SPACE') return 'Space';
        return part.trim().toUpperCase();
      })
      .join('');
  }

  private async handleQuickStickyUpdated(): Promise<void> {
    try {
      this.boards = await this.api.list();
      if (this.viewMode === 'canvas' && this.activeBoardId === QUICK_STICKY_BOARD_ID && !this.dirty) {
        const record = await this.api.getQuickStickyBoard();
        this.activeDoc = this.parseDocJson(record.doc_json);
      }
    } catch {
      // ignore
    } finally {
      this.cdr.markForCheck();
    }
  }

  private lastLocalEditAt = 0;
  private activeBoardUpdatedAt = 0;

  private async handleCloudWhiteboardsUpdated(): Promise<void> {
    try {
      this.boards = await this.api.list();
      const recentlyEdited = Date.now() - this.lastLocalEditAt < 15_000;
      const hasLiveCollab = this.collab.hasActiveSession(this.activeBoardId);
      if (
        this.viewMode === 'canvas' &&
        this.activeBoardId &&
        !this.dirty &&
        !this.collabSynced &&
        !hasLiveCollab &&
        !recentlyEdited
      ) {
        const record = await this.api.get(this.activeBoardId);
        if ((record.updated_at || 0) > this.activeBoardUpdatedAt) {
          this.activeTitle = record.title;
          this.activeDoc = this.parseDocJson(record.doc_json);
          this.activeBoardUpdatedAt = record.updated_at || Date.now();
        }
      } else if (this.viewMode === 'gallery') {
        void this.hydrateMissingThumbnails(this.boards);
      }
    } catch {
      // ignore
    } finally {
      this.cdr.markForCheck();
    }
  }

  private async handleRemoteCollabIndex(deletedBoardId: string | null): Promise<void> {
    try {
      this.boards = await this.api.list();
      if (deletedBoardId && this.activeBoardId === deletedBoardId) {
        this.collab.leaveBoard();
        this.collabPeers = [];
        this.collabSynced = false;
        this.dirty = false;
        this.activeBoardId = '';
        this.viewMode = 'gallery';
        this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.remoteDeleted'));
      } else if (this.viewMode === 'canvas' && this.activeBoardId) {
        const summary = this.boards.find((b) => b.id === this.activeBoardId);
        if (summary) {
          this.activeTitle = summary.title;
          this.activePinned = summary.pinned;
        }
      } else if (this.viewMode === 'gallery') {
        void this.hydrateMissingThumbnails(this.boards);
      }
    } catch {
      // ignore
    } finally {
      this.cdr.markForCheck();
    }
  }

  private startActiveBoardCollab(): void {
    this.collabPeers = [];
    this.collabSynced = false;
    if (!this.activeBoardId) {
      this.collab.leaveBoard();
      return;
    }
    const boardId = this.activeBoardId;
    const summary = this.boards.find((b) => b.id === boardId);
    this.activeBoardUpdatedAt = summary?.updated_at || 0;
    void this.collab.joinBoard(boardId, this.activeDoc, this.activeTitle, {
      onRemoteDoc: (nextDoc, nextTitle) => {
        if (this.activeBoardId !== boardId) return;
        this.activeDoc = nextDoc;
        if (nextTitle && nextTitle !== this.activeTitle) {
          this.activeTitle = nextTitle;
        }
        const now = Date.now();
        this.thumbnailDirty = true;
        this.updateLocalBoardSummary(boardId, {
          title: this.activeTitle,
          node_count: nextDoc.nodes.length,
          updated_at: now,
        });
        // Persist merged collab state locally without triggering a redundant D1 push storm
        void this.api.applyCollabUpsert({
          id: boardId,
          title: this.activeTitle,
          pinned: this.activePinned,
          node_count: nextDoc.nodes.length,
          viewport_json: JSON.stringify(this.activeViewport),
          doc_json: JSON.stringify(nextDoc),
          updated_at: now,
        }).catch(() => {});
        this.cdr.markForCheck();
      },
      onPeersChange: (peers) => {
        if (this.activeBoardId !== boardId) return;
        this.collabPeers = peers;
        this.cdr.markForCheck();
      },
      onSyncedChange: (synced) => {
        if (this.activeBoardId !== boardId) return;
        this.collabSynced = synced;
        this.cdr.markForCheck();
      },
    }, this.activeBoardUpdatedAt);
  }

  onCanvasCursorMove(ev: {x: number; y: number; editing: boolean; tool: string; selectedIds: string[]}): void {
    this.collab.sendCursor(ev.x, ev.y, ev.editing, ev.tool, ev.selectedIds);
  }

  get collabPeerLabel(): string {
    if (this.collabPeers.length === 0) return '';
    if (this.collabPeers.length === 1) {
      const p = this.collabPeers[0];
      return this.i18n.t(
        p.status === 'typing' ? 'whiteboard.collab.oneEditing' : 'whiteboard.collab.oneCollab',
        {name: p.deviceName},
      );
    }
    return this.i18n.t('whiteboard.collab.multiCollab', {count: this.collabPeers.length + 1});
  }

  async openQuickStickyBoard(
    previewAssetId?: string,
    previewName?: string,
    event?: MouseEvent,
  ): Promise<void> {
    if ((this.dirty || this.thumbnailDirty) && this.activeBoardId && this.activeBoardId !== QUICK_STICKY_BOARD_ID) {
      await this.flushSave(true);
    }
    const shouldAnimate = this.viewMode === 'gallery' && !previewAssetId;
    const origin = shouldAnimate
      ? this.measureMorphTarget(QUICK_STICKY_BOARD_ID, event)
      : null;
    if (shouldAnimate) {
      this.savedGalleryScrollTop = this.galleryScrollRef?.nativeElement?.scrollTop ?? 0;
    }

    try {
      const record = await this.api.getQuickStickyBoard();
      this.boards = await this.api.list();
      this.applyBoardRecord(record);

      if (origin) {
        this.cancelHeroMorph();
        this.transitionPhase = 'entering';
        this.viewMode = 'canvas';
        this.cdr.detectChanges();
        this.scheduleEnterHeroMorph(origin);
      } else {
        this.cancelHeroMorph();
        this.viewMode = 'canvas';
        this.cdr.detectChanges();
        if (previewAssetId) {
          if (this.canvasComp) {
            void this.canvasComp.openImageLightboxByAssetId(previewAssetId, previewName);
          } else {
            setTimeout(() => {
              void this.canvasComp?.openImageLightboxByAssetId(previewAssetId, previewName);
            }, 0);
          }
        }
      }
    } catch (err) {
      console.error('[Whiteboard] open quick sticky board failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  async spawnQuickSticky(): Promise<void> {
    try {
      await this.api.spawnQuickSticky();
    } catch (err) {
      console.error('[Whiteboard] spawn quick sticky failed:', err);
    }
  }

  private async hydrateMissingThumbnails(list: WhiteboardSummary[]): Promise<void> {
    const richThumbMigrated = (() => {
      try {
        return localStorage.getItem('racoon_wb_rich_thumb_v5') === '1';
      } catch {
        return true;
      }
    })();
    let completedRichMigrationScan = !richThumbMigrated;

    for (const b of list) {
      if (this.destroyed || this.viewMode !== 'gallery') {
        completedRichMigrationScan = false;
        return;
      }
      if (this.thumbHydrating.has(b.id)) continue;

      const missingThumb = !b.thumbnail && b.node_count > 0;
      const possiblyStaleEmptyThumb = Boolean(b.thumbnail) && b.node_count === 0;
      const needsRichMigrationCheck = !richThumbMigrated && Boolean(b.thumbnail) && b.node_count > 0;
      if (!missingThumb && !possiblyStaleEmptyThumb && !needsRichMigrationCheck) {
        continue;
      }

      this.thumbHydrating.add(b.id);
      try {
        const record = await this.api.get(b.id);
        if (this.destroyed || this.viewMode !== 'gallery') {
          completedRichMigrationScan = false;
          return;
        }
        if (needsRichMigrationCheck && !missingThumb && !possiblyStaleEmptyThumb) {
          const raw = record.doc_json || '';
          const hasPdf = raw.includes('"file"') && /pdf/i.test(raw);
          const hasNoteRef = raw.includes('"note_ref"');
          const hasSticky = raw.includes('"sticky"');
          if (!hasPdf && !hasNoteRef && !hasSticky) {
            continue;
          }
        }
        const doc = this.parseDocJson(record.doc_json);

        // If board is genuinely empty (0 nodes & 0 strokes), clear stale non-empty thumbnail
        if (possiblyStaleEmptyThumb) {
          const isEmpty = doc.nodes.length === 0 && (doc.strokes?.length || 0) === 0;
          if (!isEmpty) {
            // Board has strokes without nodes; keep/refresh its real thumbnail
            const thumb = await this.exportService.renderThumbnail(doc);
            if (this.viewMode !== 'gallery') return;
            if (thumb && thumb !== b.thumbnail) {
              await this.api.save(record.id, record.title, record.viewport_json, record.doc_json, doc.nodes.length, thumb);
              this.updateLocalBoardSummary(b.id, {thumbnail: thumb});
              this.cdr.markForCheck();
            }
          } else {
            // Save empty string so empty boards cleanly display the empty dot-grid state
            await this.api.save(record.id, record.title, record.viewport_json, record.doc_json, 0, '');
            this.updateLocalBoardSummary(b.id, {thumbnail: ''});
            this.cdr.markForCheck();
          }
          continue;
        }

        const thumb = await this.exportService.renderThumbnail(doc);
        if (this.viewMode !== 'gallery') {
          completedRichMigrationScan = false;
          return;
        }
        if (thumb && thumb !== b.thumbnail) {
          await this.api.save(
            record.id,
            record.title,
            record.viewport_json,
            record.doc_json,
            doc.nodes.length,
            thumb,
          );
          this.updateLocalBoardSummary(b.id, {thumbnail: thumb});
          this.cdr.markForCheck();
        }
      } catch {
        // ignore
      } finally {
        this.thumbHydrating.delete(b.id);
      }
    }

    if (completedRichMigrationScan) {
      try {
        localStorage.setItem('racoon_wb_rich_thumb_v5', '1');
      } catch {
        // ignore storage restrictions
      }
    }
  }

  private async createWelcomeBoard() {
    const welcomeDoc: WhiteboardDoc = {
      version: 1,
      settings: {showGrid: true},
      strokes: [],
      nodes: [
        {
          id: 'welcome-sticky',
          type: 'sticky',
          x: -290,
          y: -120,
          width: 240,
          height: 220,
          zIndex: 11,
          data: {
            color: 'amber',
            fontSize: 15,
            text: this.i18n.t('whiteboard.welcome.stickyText'),
          },
        },
        {
          id: 'welcome-md',
          type: 'markdown',
          x: 20,
          y: -135,
          width: 330,
          height: 250,
          zIndex: 12,
          data: {
            title: this.i18n.t('whiteboard.welcome.mdTitle'),
            accent: '#5CB8F6',
            markdown: this.i18n.t('whiteboard.welcome.mdBody'),
          },
        },
      ],
      edges: [
        {
          id: 'welcome-edge',
          fromNodeId: 'welcome-sticky',
          fromAnchor: 'right',
          toNodeId: 'welcome-md',
          toAnchor: 'left',
          style: 'curve',
          color: '#7FA6D8',
          strokeWidth: 2,
          dashed: false,
          arrowEnd: true,
          label: this.i18n.t('whiteboard.welcome.edgeLabel'),
        },
      ],
    };
    const record = await this.api.create(this.i18n.t('whiteboard.welcome.boardTitle'));
    const viewportJson = JSON.stringify({x: 460, y: 310, zoom: 1});
    const docJson = JSON.stringify(welcomeDoc);
    const thumb = await this.exportService.renderThumbnail(welcomeDoc);
    await this.api.save(
      record.id,
      record.title,
      viewportJson,
      docJson,
      welcomeDoc.nodes.length,
      thumb,
    );
  }

  private parseDocJson(raw: string): WhiteboardDoc {
    try {
      const parsed = JSON.parse(raw);
      const rawNodes = Array.isArray(parsed?.nodes) ? parsed.nodes : [];
      const nodes = rawNodes.map((n: any) => {
        if (n?.type === 'note_ref' && n.width === 320 && n.height === 210) {
          return {...n, width: 280, height: 396};
        }
        return n;
      });
      return {
        version: parsed?.version ?? 1,
        nodes,
        edges: Array.isArray(parsed?.edges) ? parsed.edges : [],
        strokes: Array.isArray(parsed?.strokes) ? parsed.strokes : [],
        settings: {showGrid: parsed?.settings?.showGrid ?? true},
      };
    } catch {
      return createEmptyDoc();
    }
  }

  // ==================== Navigation: Gallery <-> Canvas (Real Live Canvas Zoom) ====================

  private cancelHeroMorph(): void {
    this.transitionToken++;
    if (this.activeMorphPrepRaf) {
      cancelAnimationFrame(this.activeMorphPrepRaf);
      this.activeMorphPrepRaf = 0;
    }
    if (this.activeMorphFinishTimer) {
      clearTimeout(this.activeMorphFinishTimer);
      this.activeMorphFinishTimer = null;
    }
    for (const anim of this.activeMorphAnims) {
      try {
        anim.cancel();
      } catch {
      }
    }
    this.activeMorphAnims = [];
    this.resetMorphInlineStyles();
    this.transitionPhase = 'idle';
  }

  private getCanvasHudElements(): HTMLElement[] {
    const mainEl = this.canvasMainRef?.nativeElement;
    if (!mainEl) return [];
    const selector =
      '.wb-top-pill, .wb-top-right, .wb-dock, .wb-zoom-pill, .wb-inspector, .wb-multi-bar, .wb-draw-bar, .wb-search-pill, wb-minimap';
    return Array.from(mainEl.querySelectorAll<HTMLElement>(selector));
  }

  private resetMorphInlineStyles(): void {
    const mainEl = this.canvasMainRef?.nativeElement;
    if (mainEl) {
      mainEl.classList.remove('is-morph-preparing');
      mainEl.style.transform = '';
      mainEl.style.borderRadius = '';
      mainEl.style.boxShadow = '';
      mainEl.style.opacity = '';
    }
    const galleryEl = this.galleryLayoutRef?.nativeElement;
    if (galleryEl) {
      galleryEl.style.transform = '';
    }
    const scrimEl = this.morphScrimRef?.nativeElement;
    if (scrimEl) {
      scrimEl.style.opacity = '';
    }
    for (const hud of this.getCanvasHudElements()) {
      hud.style.opacity = '';
      hud.style.transform = '';
    }
  }

  /**
   * Waits one animation frame after mounting `<wb-canvas>` so the dot-grid canvas and DOM nodes
   * have painted their real 1:1 Retina content before the zoom-in animation begins.
   */
  private scheduleEnterHeroMorph(origin: MorphTargetMetrics): void {
    const token = ++this.transitionToken;
    const mainEl = this.canvasMainRef?.nativeElement;
    if (mainEl) {
      mainEl.classList.add('is-morph-preparing');
    }
    this.zone.runOutsideAngular(() => {
      this.activeMorphPrepRaf = requestAnimationFrame(() => {
        this.activeMorphPrepRaf = 0;
        if (token !== this.transitionToken) return;
        mainEl?.classList.remove('is-morph-preparing');
        this.runHeroMorphAnimation('enter', origin);
      });
    });
  }

  private findMorphTargetElement(boardId: string, sourceEvent?: MouseEvent): HTMLElement | null {
    if (sourceEvent?.currentTarget instanceof HTMLElement) {
      const host = sourceEvent.currentTarget;
      return (
        host.querySelector<HTMLElement>('.wb-card-preview') ||
        host.querySelector<HTMLElement>('.wb-list-thumb-wrap') ||
        host
      );
    }
    const shell = this.shellRef?.nativeElement;
    if (!shell) return null;
    const candidates = shell.querySelectorAll<HTMLElement>('[data-board-id]');
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.getAttribute('data-board-id') === boardId) {
        return (
          el.querySelector<HTMLElement>('.wb-card-preview') ||
          el.querySelector<HTMLElement>('.wb-list-thumb-wrap') ||
          el
        );
      }
    }
    return null;
  }

  private measureMorphTarget(
    boardId: string,
    sourceEvent?: MouseEvent,
    ensureVisible = false,
  ): MorphTargetMetrics | null {
    const shellEl = this.shellRef?.nativeElement;
    if (!shellEl) return null;
    const targetEl = this.findMorphTargetElement(boardId, sourceEvent);
    if (!targetEl) return null;

    if (ensureVisible) {
      const scrollEl = this.galleryScrollRef?.nativeElement;
      if (scrollEl && scrollEl.contains(targetEl)) {
        const sRect = scrollEl.getBoundingClientRect();
        const tRect = targetEl.getBoundingClientRect();
        if (tRect.top < sRect.top + 8 || tRect.bottom > sRect.bottom - 8) {
          targetEl.scrollIntoView({block: 'nearest'});
        }
      }
    }

    const shellRect = shellEl.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    if (shellRect.width < 40 || shellRect.height < 40 || targetRect.width < 12 || targetRect.height < 12) {
      return null;
    }

    const sx = Math.max(0.04, Math.min(1, targetRect.width / shellRect.width));
    const sy = Math.max(0.04, Math.min(1, targetRect.height / shellRect.height));
    const dx = targetRect.left - shellRect.left;
    const dy = targetRect.top - shellRect.top;

    // Compensate border-radius for scale so corners stay optically crisp at card size
    const isCardPreview = targetEl.classList.contains('wb-card-preview');
    const isListThumb = targetEl.classList.contains('wb-list-thumb-wrap');
    const baseRadius = isCardPreview ? 13 : isListThumb ? 7 : 9;
    const rx = Math.round(baseRadius / sx);
    const ry = Math.round(baseRadius / sy);
    const cardRadiusCss = isCardPreview
      ? `${rx}px ${rx}px 0px 0px / ${ry}px ${ry}px 0px 0px`
      : `${rx}px ${rx}px ${rx}px ${rx}px / ${ry}px ${ry}px ${ry}px ${ry}px`;

    return {dx, dy, sx, sy, cardRadiusCss};
  }

  private runHeroMorphAnimation(
    direction: 'enter' | 'exit',
    metrics: MorphTargetMetrics | null,
    onDone?: () => void,
  ): void {
    const token = ++this.transitionToken;
    const mainEl = this.canvasMainRef?.nativeElement;
    if (!mainEl || typeof mainEl.animate !== 'function') {
      this.transitionPhase = 'idle';
      if (direction === 'exit') {
        this.viewMode = 'gallery';
      }
      onDone?.();
      this.cdr.markForCheck();
      return;
    }

    const galleryEl = this.galleryLayoutRef?.nativeElement;
    const scrimEl = this.morphScrimRef?.nativeElement;
    const hudEls = this.getCanvasHudElements();

    const duration = direction === 'enter' ? MORPH_ENTER_DURATION_MS : MORPH_EXIT_DURATION_MS;
    const anims: Animation[] = [];

    this.zone.runOutsideAngular(() => {
      if (metrics) {
        const cardTransform = `translate3d(${metrics.dx.toFixed(2)}px, ${metrics.dy.toFixed(2)}px, 0) scale(${metrics.sx.toFixed(5)}, ${metrics.sy.toFixed(5)})`;
        const fullTransform = 'translate3d(0px, 0px, 0) scale(1, 1)';
        const fullRadiusCss = '0px 0px 0px 0px / 0px 0px 0px 0px';
        const cardShadow = '0 22px 64px rgba(0, 0, 0, 0.54)';
        const fullShadow = '0 0 0 rgba(0, 0, 0, 0)';

        if (direction === 'enter') {
          // Pure real live canvas expanding from exact card rect -> full screen (zero upscaled thumbnail ghost!)
          anims.push(
            mainEl.animate(
              [
                {
                  transform: cardTransform,
                  borderRadius: metrics.cardRadiusCss,
                  boxShadow: cardShadow,
                  opacity: 0,
                  offset: 0,
                },
                {
                  opacity: 1,
                  offset: 0.16,
                },
                {
                  transform: fullTransform,
                  borderRadius: fullRadiusCss,
                  boxShadow: fullShadow,
                  opacity: 1,
                  offset: 1,
                },
              ],
              {duration, easing: MORPH_EASE, fill: 'both'},
            ),
          );
          for (const hud of hudEls) {
            anims.push(
              hud.animate(
                [
                  {opacity: 0, offset: 0},
                  {opacity: 0, offset: 0.56},
                  {opacity: 1, offset: 1},
                ],
                {duration, easing: 'ease-out', fill: 'both'},
              ),
            );
          }
          if (scrimEl) {
            anims.push(
              scrimEl.animate([{opacity: 0}, {opacity: 1}], {
                duration,
                easing: 'ease-out',
                fill: 'both',
              }),
            );
          }
          if (galleryEl) {
            anims.push(
              galleryEl.animate([{transform: 'scale(1)'}, {transform: 'scale(0.985)'}], {
                duration,
                easing: MORPH_EASE,
                fill: 'both',
              }),
            );
          }
        } else {
          // Pure real live canvas shrinking smoothly into exact card rect, melting into the card only at native card size
          anims.push(
            mainEl.animate(
              [
                {
                  transform: fullTransform,
                  borderRadius: fullRadiusCss,
                  boxShadow: fullShadow,
                  opacity: 1,
                  offset: 0,
                },
                {
                  opacity: 1,
                  offset: 0.78,
                },
                {
                  transform: cardTransform,
                  borderRadius: metrics.cardRadiusCss,
                  boxShadow: cardShadow,
                  opacity: 0,
                  offset: 1,
                },
              ],
              {duration, easing: MORPH_EASE, fill: 'both'},
            ),
          );
          for (const hud of hudEls) {
            anims.push(
              hud.animate(
                [
                  {opacity: 1, offset: 0},
                  {opacity: 0, offset: 0.24},
                  {opacity: 0, offset: 1},
                ],
                {duration, easing: 'ease-out', fill: 'both'},
              ),
            );
          }
          if (scrimEl) {
            anims.push(
              scrimEl.animate([{opacity: 1}, {opacity: 0}], {
                duration,
                easing: 'ease-out',
                fill: 'both',
              }),
            );
          }
          if (galleryEl) {
            anims.push(
              galleryEl.animate([{transform: 'scale(0.985)'}, {transform: 'scale(1)'}], {
                duration,
                easing: MORPH_EASE,
                fill: 'both',
              }),
            );
          }
        }
      } else {
        const fbDur = 220;
        if (direction === 'enter') {
          anims.push(
            mainEl.animate(
              [
                {opacity: 0, transform: 'scale(0.95)'},
                {opacity: 1, transform: 'scale(1)'},
              ],
              {duration: fbDur, easing: MORPH_EASE, fill: 'both'},
            ),
          );
          if (scrimEl) {
            anims.push(scrimEl.animate([{opacity: 0}, {opacity: 1}], {duration: fbDur, fill: 'both'}));
          }
        } else {
          anims.push(
            mainEl.animate(
              [
                {opacity: 1, transform: 'scale(1)'},
                {opacity: 0, transform: 'scale(0.94)'},
              ],
              {duration: fbDur, easing: MORPH_EASE, fill: 'both'},
            ),
          );
          if (scrimEl) {
            anims.push(scrimEl.animate([{opacity: 1}, {opacity: 0}], {duration: fbDur, fill: 'both'}));
          }
        }
      }

      this.activeMorphAnims = anims;

      const finish = () => {
        if (token !== this.transitionToken) return;
        if (this.activeMorphFinishTimer) {
          clearTimeout(this.activeMorphFinishTimer);
          this.activeMorphFinishTimer = null;
        }
        for (const a of this.activeMorphAnims) {
          try {
            a.cancel();
          } catch {
          }
        }
        this.activeMorphAnims = [];
        this.resetMorphInlineStyles();
        this.zone.run(() => {
          if (direction === 'exit') {
            this.viewMode = 'gallery';
          }
          this.transitionPhase = 'idle';
          this.cdr.detectChanges();
          onDone?.();
        });
      };

      const lead = anims[0];
      if (lead) {
        lead.onfinish = finish;
      }
      this.activeMorphFinishTimer = setTimeout(finish, (metrics ? duration : 220) + 90);
    });
  }

  async openBoard(id: string, event?: MouseEvent): Promise<void> {
    if (this.renamingBoardId === id) return;
    if (this.transitionPhase !== 'idle') return;
    this.sidebarCtxTrigger?.close();
    if ((this.dirty || this.thumbnailDirty) && this.activeBoardId && this.activeBoardId !== id) {
      await this.flushSave(true);
    }

    const origin = this.viewMode === 'gallery' ? this.measureMorphTarget(id, event) : null;
    if (this.viewMode === 'gallery') {
      this.savedGalleryScrollTop = this.galleryScrollRef?.nativeElement?.scrollTop ?? 0;
    }

    try {
      const record = await this.api.get(id);
      this.applyBoardRecord(record);

      if (origin) {
        this.transitionPhase = 'entering';
        this.viewMode = 'canvas';
        this.cdr.detectChanges();
        this.scheduleEnterHeroMorph(origin);
      } else {
        this.viewMode = 'canvas';
        this.cdr.markForCheck();
      }
    } catch (err) {
      console.error('[Whiteboard] open board failed:', err);
      this.cdr.markForCheck();
    }
  }

  async backToGallery(): Promise<void> {
    if (this.transitionPhase === 'exiting') return;
    if (this.transitionPhase === 'entering') {
      this.cancelHeroMorph();
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.thumbTimer) {
      clearTimeout(this.thumbTimer);
      this.thumbTimer = null;
    }

    const closingBoardId = this.activeBoardId;
    const isQuickSticky = closingBoardId === QUICK_STICKY_BOARD_ID;
    const existingBoard = this.boards.find((b) => b.id === closingBoardId);
    const isBoardEmpty =
      this.activeDoc.nodes.length === 0 && (this.activeDoc.strokes?.length || 0) === 0;
    const hasRichPreviewNodes = this.activeDoc.nodes.some(
      (n) =>
        n.type === 'note_ref' ||
        (n.type === 'file' &&
          !n.data?.isDir &&
          ((n.data?.ext || '').trim().toLowerCase() === 'pdf' ||
            /\.pdf$/i.test(n.data?.name || ''))),
    );
    const prevThumb = existingBoard?.thumbnail || '';
    const shouldCheckThumb = Boolean(
      closingBoardId &&
        (this.dirty ||
          this.thumbnailDirty ||
          hasRichPreviewNodes ||
          (!isBoardEmpty && !prevThumb) ||
          (isBoardEmpty && Boolean(prevThumb))),
    );

    let freshThumb = prevThumb;
    let shouldPersist = Boolean(
      closingBoardId &&
        (this.dirty ||
          this.thumbnailDirty ||
          (!isBoardEmpty && !prevThumb) ||
          (isBoardEmpty && Boolean(prevThumb))),
    );
    if (shouldCheckThumb) {
      if (isBoardEmpty) {
        freshThumb = '';
      } else {
        try {
          freshThumb = await this.exportService.renderThumbnail(this.activeDoc);
        } catch {
          // keep existing thumb
        }
      }
      if (freshThumb !== prevThumb) {
        shouldPersist = true;
      }
      if (shouldPersist && existingBoard) {
        this.updateLocalBoardSummary(closingBoardId, {
          title: this.activeTitle || existingBoard.title,
          node_count: this.activeDoc.nodes.length,
          thumbnail: freshThumb,
          updated_at: Date.now(),
        });
      }
    }

    const saveTask = shouldPersist
      ? this.saveWithFreshThumbnail(freshThumb)
      : Promise.resolve();

    this.collab.leaveBoard();
    this.collabPeers = [];
    this.collabSynced = false;
    this.editingHeaderTitle = false;
    this.transitionPhase = 'exiting';
    this.cdr.detectChanges();

    const scrollEl = this.galleryScrollRef?.nativeElement;
    if (scrollEl) {
      scrollEl.scrollTop = this.savedGalleryScrollTop;
    }

    const target = closingBoardId
      ? this.measureMorphTarget(closingBoardId, undefined, !isQuickSticky)
      : null;

    this.runHeroMorphAnimation('exit', target, () => {
      void saveTask.then(async () => {
        try {
          this.boards = await this.api.list();
        } catch {
          // keep optimistic list
        }
        this.cdr.markForCheck();
      });
    });
  }

  private applyBoardRecord(record: {
    id: string;
    title: string;
    pinned: boolean;
    viewport_json: string;
    doc_json: string;
  }): void {
    this.activeBoardId = record.id;
    this.activeTitle = record.title;
    this.activePinned = record.pinned;
    this.editingHeaderTitle = false;
    this.activeDoc = this.parseDocJson(record.doc_json);

    try {
      const parsedVp = JSON.parse(record.viewport_json);
      this.activeViewport = {
        x: typeof parsedVp?.x === 'number' ? parsedVp.x : 420,
        y: typeof parsedVp?.y === 'number' ? parsedVp.y : 280,
        zoom: typeof parsedVp?.zoom === 'number' ? parsedVp.zoom : 1,
      };
    } catch {
      this.activeViewport = {x: 420, y: 280, zoom: 1};
    }

    this.dirty = false;
    this.thumbnailDirty = false;
    this.saveState = 'saved';
    this.startActiveBoardCollab();
  }

  async createNewBoard(): Promise<void> {
    if ((this.dirty || this.thumbnailDirty) && this.activeBoardId) {
      await this.flushSave(true);
    }
    try {
      const record = await this.api.create(this.i18n.t('whiteboard.untitled'));
      this.boards = await this.api.list();
      this.applyBoardRecord(record);
      this.viewMode = 'canvas';
      const now = Date.now();
      this.collab.publishIndexEvent({
        id: record.id,
        op: 'upsert',
        title: record.title,
        kind: record.kind || 'board',
        pinned: record.pinned,
        node_count: record.node_count,
        viewport_json: record.viewport_json,
        doc_json: record.doc_json,
        created_at: record.created_at,
        updated_at: record.updated_at || now,
        ts: now,
      });
      this.cdr.markForCheck();
    } catch (err) {
      console.error('[Whiteboard] create board failed:', err);
    }
  }

  // ==================== Auto-Save & Thumbnail Refresh ====================

  onDocChange(nextDoc: WhiteboardDoc): void {
    this.activeDoc = nextDoc;
    this.lastLocalEditAt = Date.now();
    this.activeBoardUpdatedAt = this.lastLocalEditAt;
    this.thumbnailDirty = true;
    this.updateLocalBoardSummary(this.activeBoardId, {node_count: nextDoc.nodes.length});
    // Push immediately to Yjs collab so rapid Draw -> Undo never suffers 70ms throttle races!
    this.collab.pushLocalDoc(nextDoc, this.activeTitle, true);
    this.scheduleSave();
    this.scheduleThumbnailRefresh();
  }

  onViewportChange(nextVp: WhiteboardViewport): void {
    this.activeViewport = nextVp;
    this.scheduleSave();
  }

  private scheduleSave(): void {
    this.dirty = true;
    this.saveState = 'dirty';
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    const delay = this.activeDoc.nodes.length > 500 ? 1500 : 450;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushSave(false);
    }, delay);
  }

  private scheduleThumbnailRefresh(): void {
    if (this.thumbTimer) {
      clearTimeout(this.thumbTimer);
    }
    const delay = this.activeDoc.nodes.length > 500 ? 3500 : 1800;
    this.thumbTimer = setTimeout(() => {
      this.thumbTimer = null;
      if (this.thumbnailDirty && this.activeBoardId && this.viewMode === 'canvas') {
        void this.saveWithFreshThumbnail();
      }
    }, delay);
  }

  private async flushSave(includeThumbnail: boolean): Promise<void> {
    if (!this.activeBoardId) return;
    if (!this.dirty && !(includeThumbnail && this.thumbnailDirty)) return;
    const id = this.activeBoardId;
    const title = this.activeTitle || this.i18n.t('whiteboard.untitled');
    const vpJson = JSON.stringify(this.activeViewport);
    const docJson = JSON.stringify(this.activeDoc);
    const nodeCount = this.activeDoc.nodes.length;
    const isBoardEmpty =
      nodeCount === 0 && (this.activeDoc.strokes?.length || 0) === 0;
    const shouldRenderThumb = includeThumbnail || (isBoardEmpty && this.thumbnailDirty);

    this.dirty = false;
    if (shouldRenderThumb) {
      this.thumbnailDirty = false;
    }
    this.saveState = 'saving';
    try {
      const thumb = shouldRenderThumb
        ? (isBoardEmpty ? '' : await this.exportService.renderThumbnail(this.activeDoc))
        : undefined;
      const saved = await this.api.save(id, title, vpJson, docJson, nodeCount, thumb);
      this.updateLocalBoardSummary(id, {
        title: saved.title,
        node_count: saved.node_count,
        thumbnail: saved.thumbnail,
        updated_at: saved.updated_at,
      });
      this.collab.publishIndexEvent({
        id,
        op: 'upsert',
        title: saved.title,
        kind: saved.kind || 'board',
        pinned: saved.pinned,
        node_count: saved.node_count,
        thumbnail: saved.thumbnail && saved.thumbnail.length <= 60_000 ? saved.thumbnail : undefined,
        viewport_json: vpJson,
        doc_json: docJson.length <= 200_000 ? docJson : undefined,
        created_at: saved.created_at,
        updated_at: saved.updated_at,
        ts: Date.now(),
      });
      this.saveState = this.dirty ? 'dirty' : 'saved';
    } catch (err) {
      console.error('[Whiteboard] save failed:', err);
      this.dirty = true;
      if (shouldRenderThumb) this.thumbnailDirty = true;
      this.saveState = 'dirty';
    } finally {
      this.cdr.markForCheck();
    }
  }

  private async saveWithFreshThumbnail(preRenderedThumb?: string): Promise<void> {
    if (!this.activeBoardId) return;
    if (this.thumbTimer) {
      clearTimeout(this.thumbTimer);
      this.thumbTimer = null;
    }
    const id = this.activeBoardId;
    const title = this.activeTitle || this.i18n.t('whiteboard.untitled');
    const vpJson = JSON.stringify(this.activeViewport);
    const docJson = JSON.stringify(this.activeDoc);
    const nodeCount = this.activeDoc.nodes.length;
    const isBoardEmpty =
      nodeCount === 0 && (this.activeDoc.strokes?.length || 0) === 0;
    this.dirty = false;
    this.thumbnailDirty = false;
    this.saveState = 'saving';
    try {
      const thumb =
        preRenderedThumb !== undefined
          ? preRenderedThumb
          : (isBoardEmpty ? '' : await this.exportService.renderThumbnail(this.activeDoc));
      const saved = await this.api.save(id, title, vpJson, docJson, nodeCount, thumb);
      this.updateLocalBoardSummary(id, {
        title: saved.title,
        node_count: saved.node_count,
        thumbnail: saved.thumbnail,
        updated_at: saved.updated_at,
      });
      this.collab.publishIndexEvent({
        id,
        op: 'upsert',
        title: saved.title,
        kind: saved.kind || 'board',
        pinned: saved.pinned,
        node_count: saved.node_count,
        thumbnail: saved.thumbnail && saved.thumbnail.length <= 60_000 ? saved.thumbnail : undefined,
        viewport_json: vpJson,
        doc_json: docJson.length <= 200_000 ? docJson : undefined,
        created_at: saved.created_at,
        updated_at: saved.updated_at,
        ts: Date.now(),
      });
      this.saveState = this.dirty ? 'dirty' : 'saved';
    } catch (err) {
      console.error('[Whiteboard] save thumbnail failed:', err);
      this.thumbnailDirty = true;
    } finally {
      this.cdr.markForCheck();
    }
  }

  private updateLocalBoardSummary(id: string, patch: Partial<WhiteboardSummary>): void {
    this.boards = this.boards.map((b) => (b.id === id ? {...b, ...patch} : b));
  }

  // ==================== Title Rename, Favorite, Duplicate, Delete ====================

  startHeaderTitleEdit(): void {
    if (!this.activeBoardId) return;
    this.headerTitleDraft = this.activeTitle;
    this.editingHeaderTitle = true;
  }

  async commitHeaderTitleEdit(): Promise<void> {
    if (!this.editingHeaderTitle) return;
    this.editingHeaderTitle = false;
    const next = this.headerTitleDraft.trim() || this.i18n.t('whiteboard.untitled');
    if (next === this.activeTitle || !this.activeBoardId) return;
    this.activeTitle = next;
    try {
      await this.api.rename(this.activeBoardId, next);
      this.boards = await this.api.list();
      this.collab.pushLocalDoc(this.activeDoc, next, true);
      const now = Date.now();
      this.collab.publishIndexEvent({id: this.activeBoardId, op: 'rename', title: next, updated_at: now, ts: now});
    } catch (err) {
      console.error('[Whiteboard] rename failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  async toggleActiveFavorite(): Promise<void> {
    if (!this.activeBoardId) return;
    const next = !this.activePinned;
    this.activePinned = next;
    try {
      await this.api.setPinned(this.activeBoardId, next);
      this.updateLocalBoardSummary(this.activeBoardId, {pinned: next});
      const now = Date.now();
      this.collab.publishIndexEvent({id: this.activeBoardId, op: 'pin', pinned: next, updated_at: now, ts: now});
    } catch (err) {
      console.error('[Whiteboard] toggle favorite failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  startRenameBoard(board: WhiteboardSummary, event?: MouseEvent): void {
    event?.stopPropagation();
    this.renamingBoardId = board.id;
    this.renameDraft = board.title;
  }

  async commitRenameBoard(board: WhiteboardSummary): Promise<void> {
    if (this.renamingBoardId !== board.id) return;
    this.renamingBoardId = null;
    const next = this.renameDraft.trim() || this.i18n.t('whiteboard.untitled');
    if (next === board.title) return;
    try {
      await this.api.rename(board.id, next);
      if (board.id === this.activeBoardId) {
        this.activeTitle = next;
        this.collab.pushLocalDoc(this.activeDoc, next, true);
      }
      this.boards = await this.api.list();
      const now = Date.now();
      this.collab.publishIndexEvent({id: board.id, op: 'rename', title: next, updated_at: now, ts: now});
    } catch (err) {
      console.error('[Whiteboard] rename board failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  async togglePinBoard(board: WhiteboardSummary, event?: MouseEvent): Promise<void> {
    event?.stopPropagation();
    try {
      await this.api.setPinned(board.id, !board.pinned);
      if (board.id === this.activeBoardId) {
        this.activePinned = !board.pinned;
      }
      this.boards = await this.api.list();
      const now = Date.now();
      this.collab.publishIndexEvent({id: board.id, op: 'pin', pinned: !board.pinned, updated_at: now, ts: now});
    } catch (err) {
      console.error('[Whiteboard] pin board failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  async duplicateBoard(board: WhiteboardSummary): Promise<void> {
    if (board.id === this.activeBoardId && (this.dirty || this.thumbnailDirty)) {
      await this.flushSave(true);
    }
    try {
      const dup = await this.api.duplicate(board.id);
      this.boards = await this.api.list();
      const now = Date.now();
      this.collab.publishIndexEvent({
        id: dup.id,
        op: 'upsert',
        title: dup.title,
        kind: dup.kind || 'board',
        pinned: dup.pinned,
        node_count: dup.node_count,
        viewport_json: dup.viewport_json,
        doc_json: dup.doc_json.length <= 200_000 ? dup.doc_json : undefined,
        created_at: dup.created_at,
        updated_at: dup.updated_at || now,
        ts: now,
      });
    } catch (err) {
      console.error('[Whiteboard] duplicate board failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  async deleteBoard(board: WhiteboardSummary): Promise<void> {
    try {
      await this.api.delete(board.id);
      this.boards = await this.api.list();
      const now = Date.now();
      this.collab.publishIndexEvent({id: board.id, op: 'delete', updated_at: now, ts: now});
      if (board.id === this.activeBoardId) {
        this.collab.leaveBoard();
        this.collabPeers = [];
        this.collabSynced = false;
        this.dirty = false;
        this.activeBoardId = '';
        this.viewMode = 'gallery';
      }
    } catch (err) {
      console.error('[Whiteboard] delete board failed:', err);
    } finally {
      this.cdr.markForCheck();
    }
  }

  onBoardContextMenu(event: MouseEvent, board: WhiteboardSummary): void {
    event.preventDefault();
    event.stopPropagation();
    this.sidebarMenuData = [
      {
        label: this.i18n.t('whiteboard.gallery.ctx.open'),
        action: 'open',
        iconName: 'preview',
        handle: () => void this.openBoard(board.id),
      },
      ...(isConflictCopyTitle(board.title)
        ? [
            {
              label: this.i18n.t('whiteboard.gallery.ctx.conflictDiff'),
              action: 'conflict-diff',
              iconName: 'preview',
              handle: () => void this.openConflictDiff(board),
            },
          ]
        : []),
      {
        label: this.i18n.t(board.pinned ? 'whiteboard.gallery.removeFavorite' : 'whiteboard.gallery.addFavorite'),
        action: 'pin',
        iconName: 'star',
        handle: () => void this.togglePinBoard(board),
      },
      {
        label: this.i18n.t('whiteboard.gallery.ctx.rename'),
        action: 'rename',
        iconName: 'edit',
        handle: () => this.startRenameBoard(board),
      },
      {
        label: this.i18n.t('whiteboard.gallery.ctx.duplicate'),
        action: 'duplicate',
        iconName: 'copy',
        handle: () => void this.duplicateBoard(board),
      },
      {
        label: this.i18n.t('whiteboard.gallery.ctx.delete'),
        action: 'delete',
        iconName: 'delete',
        danger: true,
        divider: true,
        handle: () => void this.deleteBoard(board),
      },
    ];
    const anchor = this.sidebarCtxAnchor.nativeElement;
    anchor.style.left = `${event.clientX}px`;
    anchor.style.top = `${event.clientY}px`;
    this.sidebarCtxTrigger?._openOnContextMenu(event);
  }

  formatBoardDate(ms: number): string {
    if (!ms) return '';
    const d = new Date(ms);
    const yy = String(d.getFullYear()).slice(-2);
    const mm = d.getMonth() + 1;
    const dd = d.getDate();
    const h24 = d.getHours();
    const period = this.i18n.t(h24 < 12 ? 'whiteboard.gallery.am' : 'whiteboard.gallery.pm');
    const h12 = h24 % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, '0');
    return this.i18n.t('whiteboard.gallery.dateFormat', {
      month: mm,
      day: dd,
      year: yy,
      period,
      hour: h12,
      minute: min,
    });
  }

  async onOpenNote(payload: {noteId: number; noteHash: string}): Promise<void> {
    if ((this.dirty || this.thumbnailDirty) && this.activeBoardId) {
      await this.flushSave(true);
    }
    if (payload.noteId) {
      void this.router.navigate(['/note', payload.noteId]);
    }
  }

  migratingFlowcharts = false;

  private showFooterNotice(msg: string): void {
    this.gcMessage = msg;
    if (this.gcTimer) clearTimeout(this.gcTimer);
    this.gcTimer = setTimeout(() => {
      this.gcMessage = '';
      this.cdr.markForCheck();
    }, 4200);
    this.cdr.markForCheck();
  }

  async syncLegacyFlowcharts(): Promise<void> {
    if (this.migratingFlowcharts) return;
    this.migratingFlowcharts = true;
    this.cdr.markForCheck();
    try {
      let report = await this.api.migrateFlowcharts(false);
      if (report.totalFlowcharts === 0) {
        this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.noLegacyFlowcharts'));
        return;
      }
      if (report.migratedCount === 0) {
        const overwrite = await tauriConfirmDialog(
          this.i18n.t('whiteboard.gallery.notice.legacyConfirmBody', {count: report.totalFlowcharts}),
          this.i18n.t('whiteboard.gallery.notice.legacyConfirmTitle'),
        );
        if (!overwrite) {
          this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.legacyReady', {count: report.totalFlowcharts}));
          return;
        }
        report = await this.api.migrateFlowcharts(true);
      }
      this.boards = await this.api.list();
      this.thumbHydrating.clear();
      void this.hydrateMissingThumbnails(this.normalBoards);
      const touched = report.migratedCount + report.updatedCount;
      this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.legacySynced', {count: touched}));
    } catch (err) {
      console.error('[Whiteboard] migrate flowcharts failed:', err);
      this.showFooterNotice(this.i18n.t('whiteboard.gallery.notice.legacyFailed'));
    } finally {
      this.migratingFlowcharts = false;
      this.cdr.markForCheck();
    }
  }

  async cleanOrphanAssets(): Promise<void> {
    if (this.gcRunning) return;
    if (this.dirty && this.activeBoardId) {
      await this.flushSave(false);
    }
    this.gcRunning = true;
    try {
      const res = await this.api.gcAssets();
      if (res.removed === 0) {
        this.gcMessage = this.i18n.t('whiteboard.gallery.notice.gcNone', {scanned: res.scanned});
      } else {
        const kb = res.freed_bytes / 1024;
        const sizeStr = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
        this.gcMessage = this.i18n.t('whiteboard.gallery.notice.gcDone', {removed: res.removed, size: sizeStr});
      }
      if (this.gcTimer) clearTimeout(this.gcTimer);
      this.gcTimer = setTimeout(() => {
        this.gcMessage = '';
        this.cdr.markForCheck();
      }, 3600);
    } catch (err) {
      console.error('[Whiteboard] gc assets failed:', err);
      this.gcMessage = this.i18n.t('whiteboard.gallery.notice.gcFailed');
    } finally {
      this.gcRunning = false;
      this.cdr.markForCheck();
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    let changed = false;
    if (this.globalSearchOpen) {
      this.globalSearchOpen = false;
      changed = true;
    }
    if (this.canvasGlobalSearchOpen) {
      this.canvasGlobalSearchOpen = false;
      changed = true;
    }
    if (changed) {
      this.cdr.markForCheck();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.altKey) return;
    if (document.querySelector('.md-reader-overlay-host, easy-dialog')) return;

    const mod = event.metaKey !== event.ctrlKey;
    const isF = event.code === 'KeyF' || (event.key || '').toLowerCase() === 'f';
    if (!mod || !isF) return;

    if (this.viewMode === 'gallery') {
      if (this.templatePickerOpen || this.conflictDiffOpen) return;
      event.preventDefault();
      event.stopPropagation();
      this.focusGallerySearch();
      return;
    }

    if (this.viewMode === 'canvas') {
      if (event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        this.openCanvasGlobalSearch();
      } else if (this.canvasGlobalSearchOpen) {
        this.canvasGlobalSearchOpen = false;
        this.cdr.markForCheck();
      }
    }
  }

  @HostListener('window:keydown.escape')
  onGlobalEscape(): void {
    if (this.conflictDiffOpen) {
      if (!this.conflictDiffResolving) {
        this.closeConflictDiff();
      }
    } else if (this.canvasGlobalSearchOpen) {
      this.canvasGlobalSearchOpen = false;
      this.cdr.markForCheck();
    } else if (this.templatePickerOpen) {
      this.templatePickerOpen = false;
      this.cdr.markForCheck();
    } else if (this.globalSearchOpen) {
      this.globalSearchOpen = false;
      this.cdr.markForCheck();
    }
  }

  focusGallerySearch(): void {
    if (this.searchQuery.trim()) {
      this.globalSearchOpen = true;
    }
    this.cdr.detectChanges();
    const input = this.gallerySearchInputRef?.nativeElement;
    if (input) {
      input.focus();
      if (input.value) {
        input.select();
      }
    }
  }

  openCanvasGlobalSearch(): void {
    this.canvasComp?.closeSearch();
    this.canvasGlobalSearchOpen = true;
    if (this.searchQuery.trim() && !this.globalSearchHits.length && !this.globalSearchLoading) {
      this.onGlobalSearchInput(this.searchQuery);
    }
    this.cdr.detectChanges();
    setTimeout(() => {
      const input = this.canvasGlobalSearchInputRef?.nativeElement;
      if (input) {
        input.focus();
        if (input.value) {
          input.select();
        }
      }
    });
  }

  closeCanvasGlobalSearch(): void {
    this.canvasGlobalSearchOpen = false;
    this.cdr.markForCheck();
  }

  onCanvasGlobalSearchEnter(): void {
    if (this.globalSearchHits.length > 0) {
      void this.openSearchHit(this.globalSearchHits[0]);
    }
  }

  onGlobalSearchInput(val: string): void {
    this.searchQuery = val;
    const q = val.trim();
    if (this.globalSearchTimer) {
      clearTimeout(this.globalSearchTimer);
      this.globalSearchTimer = null;
    }
    if (!q) {
      this.globalSearchHits = [];
      this.globalSearchLoading = false;
      this.globalSearchOpen = false;
      this.cdr.markForCheck();
      return;
    }
    this.globalSearchOpen = true;
    this.globalSearchLoading = true;
    this.cdr.markForCheck();
    const seq = ++this.globalSearchSeq;
    this.globalSearchTimer = setTimeout(() => {
      this.globalSearchTimer = null;
      this.api
        .searchGlobal(q)
        .then((hits) => {
          if (seq !== this.globalSearchSeq) return;
          this.globalSearchHits = hits;
          this.globalSearchLoading = false;
          this.cdr.markForCheck();
        })
        .catch(() => {
          if (seq !== this.globalSearchSeq) return;
          this.globalSearchHits = [];
          this.globalSearchLoading = false;
          this.cdr.markForCheck();
        });
    }, 150);
  }

  clearGlobalSearch(): void {
    this.searchQuery = '';
    this.globalSearchHits = [];
    this.globalSearchOpen = false;
    this.globalSearchLoading = false;
    this.cdr.markForCheck();
  }

  getHitTypeLabel(type: string): string {
    switch (type) {
      case 'sticky': return this.i18n.t('whiteboard.widgetType.sticky');
      case 'markdown': return 'Markdown';
      case 'code': return this.i18n.t('whiteboard.widgetType.code');
      case 'checklist': return this.i18n.t('whiteboard.widgetType.checklist');
      case 'link': return this.i18n.t('whiteboard.widgetType.link');
      case 'frame': return this.i18n.t('whiteboard.widgetType.frameShort');
      case 'note_ref': return this.i18n.t('whiteboard.widgetType.note_ref');
      case 'shape': return this.i18n.t('whiteboard.widgetType.shape');
      case 'text': return this.i18n.t('whiteboard.widgetType.text');
      case 'image': return this.i18n.t('whiteboard.widgetType.image');
      case 'file': return this.i18n.t('whiteboard.widgetType.file');
      case 'map': return this.i18n.t('whiteboard.widgetType.map');
      case 'table': return this.i18n.t('whiteboard.widgetType.table');
      case 'timeline': return this.i18n.t('whiteboard.widgetType.timeline');
      case 'embed': return this.i18n.t('whiteboard.widgetType.embed');
      default: return this.i18n.t('whiteboard.widgetType.card');
    }
  }

  async openSearchHit(hit: WhiteboardSearchHit): Promise<void> {
    this.globalSearchOpen = false;
    this.canvasGlobalSearchOpen = false;
    if (hit.isQuickSticky || hit.boardId === QUICK_STICKY_BOARD_ID) {
      await this.openQuickStickyBoard();
    } else {
      await this.openBoard(hit.boardId);
    }
    if (hit.nodeId) {
      const targetId = hit.nodeId;
      setTimeout(() => {
        this.canvasComp?.focusNodeById(targetId);
      }, 380);
    }
  }

  async refreshBoardListSilent(): Promise<void> {
    try {
      this.boards = await this.api.list();
      this.cdr.markForCheck();
    } catch {
      // ignore
    }
  }

  onBoardRestored(record: WhiteboardRecord): void {
    this.applyBoardRecord(record);
    this.thumbnailDirty = true;
    void this.saveWithFreshThumbnail();
    this.cdr.markForCheck();
  }

  async importBoardPackage(): Promise<void> {
    try {
      const selected = await tauriOpenDialog({
        multiple: false,
        filters: [{name: this.i18n.t('whiteboard.gallery.packageFilter'), extensions: ['racoon-board', 'json']}],
      });
      if (!selected || Array.isArray(selected)) return;
      const record = await this.api.importPackage(selected);
      this.boards = await this.api.list();
      this.applyBoardRecord(record);
      this.viewMode = 'canvas';
      this.cdr.markForCheck();
    } catch (err) {
      console.error('[Whiteboard] import package failed:', err);
    }
  }

  openTemplatePicker(): void {
    this.templatePickerOpen = true;
    this.cdr.markForCheck();
  }

  async createBoardFromTemplate(tpl: WhiteboardTemplatePreset): Promise<void> {
    if (this.creatingTemplate) return;
    this.creatingTemplate = true;
    this.cdr.markForCheck();
    try {
      if ((this.dirty || this.thumbnailDirty) && this.activeBoardId) {
        await this.flushSave(true);
      }
      const created = await this.api.create(tpl.name);
      const doc = buildDocFromTemplate(tpl);
      const vp: WhiteboardViewport = {x: 640, y: 390, zoom: 0.85};
      let thumb = '';
      try {
        thumb = await this.exportService.renderThumbnail(doc);
      } catch {
        // ignore thumbnail render errors
      }
      const vpJson = JSON.stringify(vp);
      const docJson = JSON.stringify(doc);
      const saved = await this.api.save(
        created.id,
        tpl.name,
        vpJson,
        docJson,
        doc.nodes.length,
        thumb || undefined,
      );
      this.boards = await this.api.list();
      this.templatePickerOpen = false;
      this.applyBoardRecord({
        ...saved,
        viewport_json: vpJson,
        doc_json: docJson,
      });
      this.viewMode = 'canvas';
      this.cdr.markForCheck();
      setTimeout(() => {
        this.canvasComp?.fitView();
      }, 120);
    } catch (err) {
      console.error('[Whiteboard] create from template failed:', err);
    } finally {
      this.creatingTemplate = false;
      this.cdr.markForCheck();
    }
  }

  formatConflictDelta(delta: number, changed: boolean): string {
    if (delta > 0) return `+${delta}`;
    if (delta < 0) return String(delta);
    return changed ? this.i18n.t('whiteboard.conflict.adjusted') : '0';
  }

  async openConflictDiff(board: WhiteboardSummary): Promise<void> {
    if (!board?.id) return;
    const seq = ++this.conflictDiffReqSeq;
    this.conflictDiffOpen = true;
    this.conflictDiffLoading = true;
    this.conflictDiffResolving = false;
    this.conflictDiffError = '';
    this.conflictDiffCopy = null;
    this.conflictDiffOrig = null;
    this.conflictDiffResult = null;
    this.conflictDiffRows = [];
    this.cdr.markForCheck();

    try {
      const matchedOrig = findBestOriginalMatch(board, this.normalBoards, {
        getTitle: (b) => b.title,
        getId: (b) => b.id,
        getUpdatedAt: (b) => b.updated_at || b.created_at || 0,
        allowPrefixFallback: true,
      });

      const [copyBoard, origBoard] = await Promise.all([
        this.api.get(board.id),
        matchedOrig ? this.api.get(matchedOrig.id).catch(() => null) : Promise.resolve(null),
      ]);

      if (seq !== this.conflictDiffReqSeq || !this.conflictDiffOpen) {
        return;
      }

      const diff = computeWhiteboardDiff(origBoard?.doc_json ?? null, copyBoard.doc_json);
      const rows: WhiteboardConflictNodeRow[] = [
        ...diff.addedNodes.map((item): WhiteboardConflictNodeRow => ({kind: 'added', badgeKey: 'whiteboard.conflict.badgeAdded', item})),
        ...diff.changedNodes.map((item): WhiteboardConflictNodeRow => ({kind: 'changed', badgeKey: 'whiteboard.conflict.badgeChanged', item})),
        ...diff.removedNodes.map((item): WhiteboardConflictNodeRow => ({kind: 'removed', badgeKey: 'whiteboard.conflict.badgeRemoved', item})),
      ];

      this.conflictDiffCopy = copyBoard;
      this.conflictDiffOrig = origBoard;
      this.conflictDiffResult = diff;
      this.conflictDiffRows = rows;
    } catch (err: any) {
      if (seq !== this.conflictDiffReqSeq || !this.conflictDiffOpen) {
        return;
      }
      this.conflictDiffError = err?.message || this.i18n.t('whiteboard.conflict.loadFailed');
    } finally {
      if (seq === this.conflictDiffReqSeq) {
        this.conflictDiffLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  closeConflictDiff(): void {
    if (this.conflictDiffResolving) return;
    this.conflictDiffReqSeq++;
    this.conflictDiffOpen = false;
    this.conflictDiffLoading = false;
    this.conflictDiffError = '';
    this.conflictDiffCopy = null;
    this.conflictDiffOrig = null;
    this.conflictDiffResult = null;
    this.conflictDiffRows = [];
    this.cdr.markForCheck();
  }

  async resolveConflictKeepOriginal(): Promise<void> {
    if (this.conflictDiffResolving || !this.conflictDiffCopy) return;
    const conflictId = this.conflictDiffCopy.id;
    this.conflictDiffResolving = true;
    this.conflictDiffError = '';
    this.cdr.markForCheck();

    try {
      await this.api.delete(conflictId);
      const now = Date.now();
      this.collab.publishIndexEvent({id: conflictId, op: 'delete', updated_at: now, ts: now});
      if (this.activeBoardId === conflictId) {
        this.collab.leaveBoard();
        this.collabPeers = [];
        this.collabSynced = false;
        this.dirty = false;
        this.activeBoardId = '';
        this.viewMode = 'gallery';
      }
      this.boards = await this.api.list();
      this.conflictDiffOpen = false;
      this.conflictDiffCopy = null;
      this.conflictDiffOrig = null;
      this.conflictDiffResult = null;
      this.conflictDiffRows = [];
      this.showFooterNotice(this.i18n.t('whiteboard.conflict.keepOriginalDone'));
    } catch (err: any) {
      this.conflictDiffError = err?.message || this.i18n.t('whiteboard.conflict.deleteCopyFailed');
    } finally {
      this.conflictDiffResolving = false;
      this.cdr.markForCheck();
    }
  }

  async resolveConflictOverwriteOriginal(): Promise<void> {
    if (this.conflictDiffResolving || !this.conflictDiffCopy || !this.conflictDiffOrig) return;
    const copyBoard = this.conflictDiffCopy;
    const origBoard = this.conflictDiffOrig;
    this.conflictDiffResolving = true;
    this.conflictDiffError = '';
    this.cdr.markForCheck();

    try {
      const doc = this.parseDocJson(copyBoard.doc_json);
      const docJson = copyBoard.doc_json || JSON.stringify(doc);
      const viewportJson =
        copyBoard.viewport_json || origBoard.viewport_json || JSON.stringify({x: 420, y: 280, zoom: 1});
      let thumb = copyBoard.thumbnail || '';
      if (!thumb && (doc.nodes.length > 0 || (doc.strokes?.length || 0) > 0)) {
        try {
          thumb = await this.exportService.renderThumbnail(doc);
        } catch {
          // ignore thumbnail render failures
        }
      }
      if (!thumb) {
        thumb = origBoard.thumbnail || '';
      }

      const savedOrig = await this.api.save(
        origBoard.id,
        origBoard.title,
        viewportJson,
        docJson,
        doc.nodes.length,
        thumb,
      );
      const now = Date.now();
      this.collab.publishIndexEvent({
        id: origBoard.id,
        op: 'upsert',
        title: origBoard.title,
        kind: origBoard.kind || 'board',
        pinned: origBoard.pinned,
        node_count: doc.nodes.length,
        thumbnail: thumb && thumb.length <= 60_000 ? thumb : undefined,
        viewport_json: viewportJson,
        doc_json: docJson.length <= 200_000 ? docJson : undefined,
        created_at: origBoard.created_at,
        updated_at: savedOrig.updated_at || now,
        ts: now,
      });

      await this.api.delete(copyBoard.id);
      this.collab.publishIndexEvent({id: copyBoard.id, op: 'delete', updated_at: now, ts: now});

      if (this.activeBoardId === copyBoard.id) {
        this.collab.leaveBoard();
        this.collabPeers = [];
        this.collabSynced = false;
        this.dirty = false;
        this.activeBoardId = '';
        this.viewMode = 'gallery';
      } else if (this.activeBoardId === origBoard.id) {
        this.activeDoc = doc;
        this.collab.pushLocalDoc(doc, this.activeTitle, true);
      }

      this.boards = await this.api.list();
      void this.hydrateMissingThumbnails(this.normalBoards);
      this.conflictDiffOpen = false;
      this.conflictDiffCopy = null;
      this.conflictDiffOrig = null;
      this.conflictDiffResult = null;
      this.conflictDiffRows = [];
      this.showFooterNotice(this.i18n.t('whiteboard.conflict.overwriteDone'));
    } catch (err: any) {
      this.conflictDiffError = err?.message || this.i18n.t('whiteboard.conflict.overwriteFailed');
    } finally {
      this.conflictDiffResolving = false;
      this.cdr.markForCheck();
    }
  }

  trackByBoardId(_index: number, item: WhiteboardSummary): string {
    return item.id;
  }
}
