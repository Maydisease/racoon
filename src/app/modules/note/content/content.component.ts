import {editorTheme} from '../../../share/theme/monaco-theme';
import {AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, SkipSelf, ViewChild} from '@angular/core';
import type * as monaco from "monaco-editor";
import {NgZone} from '@angular/core';
import {ChangeDetectorRef} from '@angular/core';
import {loadMonaco, MonacoNamespace} from "../../../share/utils/monaco-loader";
import {NoteTab, NoteTabsService} from "../tabs/note-tabs.service";
import {CdkOverlayOrigin} from "@angular/cdk/overlay";
import {CONTENT_MODE, ModeSwitchOrigin, ModeSwitchPayload, NoteService} from "../note.service";
import {db, NoteItem} from "../../../share/services/db.service";
import {getTocTickAt, MarkdownService, MarkdownTocItem, MarkdownTocList} from "../../../share/services/markdown.service";
import {EditorService} from "../../../share/services/editor.service";
import {SEARCH_MODE, SearchPanelService} from "../searchPanel/searchPanel.service";
import {ImagePanelMangeService} from "../imagePanelManage/imagePanelMange.service";
import {EditorToolService} from "../editorTools/editorTool.service";
import {DiffContentPanelComponent, DiffContentTargetData} from "./diffContentPanel/diffContentPanel.component";
import {MenuDataItem} from "../../../share/components/contextMenu/contextMenu.component";
import {MarkdownComponent, MarkdownSearchOverview} from "./markdown/markdown.component";
import {WysiwygEditorComponent} from "./wysiwyg/wysiwyg-editor.component";
import {SearchMinimapComponent} from "../shared/search-minimap/search-minimap.component";
import {DocLoadingMaskComponent} from "../shared/doc-loading-mask/doc-loading-mask.component";
import {HashUtil} from "../../../share/utils/hash.util";
import {Invoke} from "../../../share/services/invokeInterface.service";
import {AsyncNoteToMainThreadService} from "../../../share/services/asyncNoteToMainThread.service";
import {NoteReaderService} from "../reader/note-reader.service";
import {Subscription} from "rxjs";
import {listen, TauriEvent, UnlistenFn} from "@tauri-apps/api/event";
import {advanceOfflineNoteYjsState, CollabManagerService, CollabStatusSnapshot} from "../../../share/services/collab";
import {NoteCollabAdapter, NoteCollabPeerView} from "../shared/note-collab.adapter";
import {NoteIndexCollabService} from "../shared/note-index-collab.service";
import {NoteActivationScheduler} from "../shared/note-activation.scheduler";
import {NoteAssetService} from "../shared/note-asset.service";
import {I18nService} from "../../../share/i18n";

type IOverlayWidget = monaco.editor.IOverlayWidget;
type IContentWidget = monaco.editor.IContentWidget;
type EditorInst = monaco.editor.IStandaloneCodeEditor;
type IModelDeltaDecoration = monaco.editor.IModelDeltaDecoration;
type IEditorDecorationsCollection = monaco.editor.IEditorDecorationsCollection;

/** 整篇 TipTap 所见即所得阈值（与 LARGE_DOC_THRESHOLD 160KB 对齐）；超过此阈值自动走虚拟分块按需 AST 编辑 */
export const WYSIWYG_FULL_DOC_MAX_CHARS = 160_000;

@Component({
  selector: 'note-content',
  providers: [NoteActivationScheduler, EditorService, EditorToolService],
  templateUrl: 'content.component.html',
  styleUrls: ['./content.component.scss'],
})

export class ContentComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @Input({required: true}) tab!: NoteTab;
  @Input() focused = true;
  public mode = CONTENT_MODE.IS_PREVIEW;
  protected loadedTab?: NoteTab;
  private destroyed = false;

  public editor?: EditorInst;
  public noteItem: null | NoteItem = null;
  public title?: string;
  public unListenRef?: UnlistenFn;
  public isOpenDiffContentPanel = false;
  public activeDiffOrigin?: CdkOverlayOrigin;
  public diffList: DiffContentTargetData = [];
  public isOpenImageGalleryPanel = false;
  public activeImageGalleryOrigin?: CdkOverlayOrigin;

  // Monaco 源码模式空行引导提示 & "/" / "、" 共享毛玻璃块插入菜单
  public monacoSlashVisible = false;
  public monacoSlashX = 0;
  public monacoSlashY = 0;
  public monacoSlashSelectedIndex = 0;
  public monacoSlashMenuData: MenuDataItem[] = [];
  private monacoSlashFiltered: Array<{
    id: string;
    label: string;
    keywords: string;
    iconName: string;
    shortcut?: string;
    divider?: boolean;
    run: () => void;
  }> = [];
  private monacoSlashTriggerRange: { lineNumber: number; startColumn: number; endColumn: number } | null = null;
  private monacoEmptyHintWidget: IContentWidget | null = null;
  private monacoEmptyHintDom: HTMLElement | null = null;
  private monacoEmptyHintLine = 0;
  private unbindMonacoSlashListeners?: () => void;
  @ViewChild('monacoImageInputRef') monacoImageInputRef?: ElementRef<HTMLInputElement>;
  public tocItems: MarkdownTocList = [];
  public visibleTocTicks: MarkdownTocItem[] = [];
  public visibleTocPanelItems: MarkdownTocItem[] = [];
  public activeTocId = 0;
  public activeTickIndex = 0;
  public isTocOpen = false;
  public isTocVirtualized = false;
  public tocVirtualTotalHeight = 0;
  public tocVirtualOffsetY = 0;
  public isScrolledDown = false;
  public isEditorScrolledDown = false;
  public hasMoreBelow = false;
  public showReadingProgress = false;
  public readingPercent = 0;
  public readingPercentLabel = '0%';
  public searchOverview: MarkdownSearchOverview | null = null;
  public currentScrollRatio = 0;
  public currentViewportRatio = 0.08;
  private tocVirtualStart = -1;
  private tocVirtualEnd = -1;
  private lastScrollRatio = 0;
  @ViewChild('tocListRef') tocListRef?: ElementRef<HTMLElement>;
  @ViewChild('searchMinimapRef') searchMinimapRef?: SearchMinimapComponent;
  @ViewChild('tocRailTrackRef') tocRailTrackRef?: ElementRef<HTMLElement>;
  @ViewChild('tocRailFillRef') tocRailFillRef?: ElementRef<HTMLElement>;
  @ViewChild('tocRailDotRef') tocRailDotRef?: ElementRef<HTMLElement>;
  public isApertureRunning = false;
  public deferEditReveal = false;
  public suppressIrisTransition = true;

  public placeholderWidget: null | IOverlayWidget = null;
  public decorationsCollection: null | IEditorDecorationsCollection = null;
  @ViewChild('contentStageRef') contentStageRef?: ElementRef<HTMLElement>;
  @ViewChild('editorWrapperRef') editorWrapperRef?: ElementRef<HTMLElement>;
  @ViewChild('editorContainer') editorContainer?: ElementRef;
  @ViewChild('previewContainerRef') previewContainerRef?: ElementRef<HTMLElement>;
  @ViewChild('progressTrackRef') progressTrackRef?: ElementRef<HTMLElement>;
  @ViewChild('progressBarRef') progressBarRef?: ElementRef<HTMLElement>;
  @ViewChild('progressTipRef') progressTipRef?: ElementRef<HTMLElement>;
  @ViewChild('markdownCompRef') markdownCompRef?: MarkdownComponent;
  @ViewChild('wysiwygEditorRef') wysiwygEditorRef?: WysiwygEditorComponent;
  @ViewChild('diffContentPanelRef') diffContentPanelRef?: DiffContentPanelComponent;
  @ViewChild('contentDocMaskRef', {static: true}) contentDocMaskRef?: DocLoadingMaskComponent;

  constructor(
    private tabs: NoteTabsService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    @SkipSelf() switchMonitor: NoteActivationScheduler,
    public noteService: NoteService,
    public markdownService: MarkdownService,
    public editorService: EditorService,
    public editorToolService: EditorToolService,
    public searchPanelService: SearchPanelService,
    public imagePanelManageService: ImagePanelMangeService,
    public asyncNoteToMainThreadService: AsyncNoteToMainThreadService,
    private readerService: NoteReaderService,
    private collabManager: CollabManagerService,
    private noteIndexCollab: NoteIndexCollabService,
    private activationScheduler: NoteActivationScheduler,
    private noteAssetService: NoteAssetService,
    private i18n: I18nService,
  ) {
    db.setSwitchGuardChecker(() => switchMonitor.isInsideSwitchGuardWindow());
  }

  public collabPeers: NoteCollabPeerView[] = [];
  public collabStatus: CollabStatusSnapshot | null = null;
  private noteCollab: NoteCollabAdapter | null = null;
  private collabStartTimer: any = null;
  public wysiwygEverMounted = false;

  get isTrashNote(): boolean {
    return !!(this.loadedTab ?? this.tab).trash;
  }

  get isFullDocWysiwygActive(): boolean {
    if (this.isTrashNote || !this.noteItem) return false;
    if (this.mode !== CONTENT_MODE.IS_WYSIWYG) return false;
    return (this.noteItem.content?.length ?? 0) <= WYSIWYG_FULL_DOC_MAX_CHARS;
  }

  get isLargeDocSectionWysiwyg(): boolean {
    if (this.isTrashNote || !this.noteItem) return false;
    if (this.mode !== CONTENT_MODE.IS_WYSIWYG) return false;
    return (this.noteItem.content?.length ?? 0) > WYSIWYG_FULL_DOC_MAX_CHARS;
  }

  get largeDocSizeLabel(): string {
    const len = this.noteItem?.content?.length ?? 0;
    if (len >= 1_000_000) {
      return `${(len / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.round(len / 1024)} KB`;
  }

  private subs = new Subscription();
  private monacoApi?: MonacoNamespace;
  private editorCreatingPromise: Promise<void> | null = null;
  private editorSyncedNoteId: number | null = null;
  private editorSyncedContent: string | null = null;
  private editorSearchMatches: monaco.editor.FindMatch[] = [];
  private pendingJumpLine: number | null = null;
  private saveDebounceTimer: any = null;
  private loadSeq = 0;
  private activeMaskOwned = false;
  private deferredMaskTimer: any = null;
  private scrollRafId = 0;
  private scrollUiSettleTimer: any = null;
  private lastScrollUiSyncTs = 0;
  private lastScrollTop = 0;
  private scrollDirAccum = 0;
  private editorLastScrollTop = 0;
  private editorScrollAccum = 0;
  private unbindPreviewScroll?: () => void;
  private unbindEditorPaste?: () => void;
  private rippleSeq = 0;
  private rippleCleanupTimer: any = null;
  private idleWarmupTimer: any = null;
  private layoutSettleTimer: any = null;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['tab'] && !changes['tab'].firstChange) {
      void this.updateRouterInit(this.tab.id);
    }
    if (changes['focused'] && !changes['focused'].firstChange) {
      if (!this.focused) {
        this.closeMonacoSlashMenu();
        this.isOpenDiffContentPanel = this.isOpenImageGalleryPanel = false;
        const active = document.activeElement;
        if (active instanceof HTMLElement && this.contentStageRef?.nativeElement.contains(active)) active.blur();
      } else if (this.loadedTab === this.tab && this.searchPanelService.searchMode === SEARCH_MODE.CONTENT) {
        // Wait until child inputs have switched focus before updating the shared dock.
        this.activationScheduler.runInteractive('pane-search', () => {
          if (!this.focused || this.loadedTab !== this.tab) return;
          this.zone.run(() => {
            if (this.mode === CONTENT_MODE.IS_PREVIEW || this.isLargeDocSectionWysiwyg) {
              this.markdownCompRef?.setSearchMark();
            } else {
              this.setEditorSearchKeyword();
            }
          });
        });
      }
    }
  }

  private rememberPosition() {
    if (!this.loadedTab) return;
    this.loadedTab.scrollTop = this.mode === CONTENT_MODE.IS_EDIT ? this.editor?.getScrollTop()
      : this.isFullDocWysiwygActive ? this.wysiwygEditorRef?.scrollerRef?.nativeElement.scrollTop
      : this.previewContainerRef?.nativeElement.scrollTop;
  }

  ngOnInit() {
    this.subs.add(this.tabs.leaving.subscribe(tab => {
      if (this.loadedTab !== tab) return;
      this.rememberPosition();
      this.flushWysiwygIfDirty();
      this.flushPendingEditorSave();
    }));
    void this.updateRouterInit(this.tab.id);

    // 侧栏重命名当前已打开笔记时同步标题
    this.subs.add(
      this.noteService.noteTitleUpdatedEvent.subscribe(({id, title, updateDate}) => {
        if (this.noteItem && this.noteItem.id === id) {
          this.noteItem.title = title;
          this.noteItem.updateDate = updateDate;
          this.title = title;
          this.noteCollab?.applyLocalTitle(title);
          this.cdr.markForCheck();
        }
      })
    );

    // 预览 / 编辑模式切换事件（带水波纹蒙版扩散过渡）
    this.subs.add(
      this.noteService.contentModeChangeEvent.subscribe((payload) => {
        if (!this.focused) return;
        this.tab.mode = this.noteService.isContentPreviewMode;
        if (this.loadedTab !== this.tab) return;
        this.mode = this.tab.mode;
        this.noteService.setTopBarAutoHidden(false);
        this.closeMonacoSlashMenu();
        this.isOpenImageGalleryPanel = false;
        this.runModeRippleTransition(payload);
      })
    );

    this.subs.add(
      this.noteService.requestOpenDiffEvent.subscribe((origin: CdkOverlayOrigin) => {
        if (!this.focused) return;
        this.openDiffFromOrigin(origin);
        this.cdr.markForCheck();
      })
    );

    this.subs.add(
      this.noteService.requestOpenImageGalleryEvent.subscribe((origin?: CdkOverlayOrigin) => {
        if (!this.focused) return;
        this.openImageGalleryFromOrigin(origin);
        this.cdr.markForCheck();
      })
    );

    let prevLightboxOpen = this.noteService.isImageLightboxOpen;
    this.subs.add(
      this.noteService.immersiveSettingChangeEvent.subscribe(() => {
        const curLightboxOpen = this.noteService.isImageLightboxOpen;
        const onlyLightboxChanged = curLightboxOpen !== prevLightboxOpen;
        prevLightboxOpen = curLightboxOpen;
        this.cdr.markForCheck();
        // 全局灯箱为全屏 fixed 覆盖层，开关不会改变编辑器尺寸，跳过同步 reflow 与 Monaco layout
        if (!onlyLightboxChanged) {
          this.scheduleEditorLayoutSettle();
        }
      })
    );

    this.subs.add(
      this.noteService.zenModeChangeEvent.subscribe(() => {
        this.scheduleEditorLayoutSettle();
      })
    );

    // 搜索事件，设置高亮关键字
    this.subs.add(
      this.searchPanelService.searchContentEvent.subscribe(() => {
        this.setEditorSearchKeyword(this.searchPanelService.keyword, true);
      })
    );

    // 搜索上下跳转事件
    this.subs.add(
      this.searchPanelService.searchStepEvent.subscribe(() => {
        if (!this.focused) return;
        this.stepEditorSearchMatch();
      })
    );

    // 搜索模式发生了变更
    this.subs.add(
      this.searchPanelService.searchModeEvent.subscribe(() => {
        if (this.searchPanelService.searchMode === SEARCH_MODE.GLOBAL) {
          this.unsetEditorSearchKeyword();
        }
      })
    );
  }

  async updateRouterInit(id: number) {
    // Tier 0 (frame 0): immediately abort all pending tasks/timers/asset fetches from the previous note
    const token = this.activationScheduler.activate(id);
    this.cancelActiveRipple();
    clearTimeout(this.idleWarmupTimer);
    clearTimeout(this.deferredMaskTimer);
    clearTimeout(this.collabStartTimer);
    this.collabStartTimer = null;
    this.deferredMaskTimer = null;
    this.suppressIrisTransition = true;
    this.deferEditReveal = false;

    // 切换笔记前先落盘上一篇尚未防抖完成的编辑内容
    const tFlush0 = performance.now();
    if (this.noteItem && this.noteItem.id !== id) {
      this.flushWysiwygIfDirty();
      this.flushPendingEditorSave();
    }
    const flushMs = performance.now() - tFlush0;
    if (flushMs >= 0.5) {
      this.activationScheduler.addTraceSpan('flushPrev', flushMs, token.epoch);
    }

    const seq = ++this.loadSeq;
    const saving = this.noteService.pendingNoteSaves.get(id);
    if (saving) {
      await saving;
      if (token.isStale()) return;
    }
    const summaryItem = this.noteService.getByIdNoteItem(id);
    const knownLength = summaryItem?.contentLength ?? summaryItem?.content?.length ?? 0;
    const previewTitle = (summaryItem?.title || '').trim();
    this.activationScheduler.updateTraceMeta({ title: previewTitle, bytes: knownLength }, token.epoch);

    let noteItem = summaryItem;
    let hitRecentCache = false;
    if (noteItem && noteItem.__contentDeferred) {
      const freshCached = db.getCachedNoteIfFresh(id, noteItem);
      if (freshCached) {
        noteItem = freshCached;
        hitRecentCache = true;
      }
    }

    // 无论是否命中缓存，连续高频点切（<140ms）先走统一稳定窗口合并，避免在 20MB 与含图笔记间反复同步拆装 DOM/ProseMirror！
    if (token.isRapid && !this.markdownService.isLargeDocument(knownLength)) {
      const tSettle0 = performance.now();
      const settled = await this.activationScheduler.waitUntilSettled(token, 75);
      if (!settled || seq !== this.loadSeq) {
        return;
      }
      this.activationScheduler.addTraceSpan('settleWait', performance.now() - tSettle0, token.epoch);
    } else if (token.isRapid && hitRecentCache && this.markdownService.isLargeDocument(knownLength)) {
      const tSettle0 = performance.now();
      const settled = await this.activationScheduler.waitUntilSettled(token, 75);
      if (!settled || seq !== this.loadSeq) {
        return;
      }
      this.activationScheduler.addTraceSpan('settleWait', performance.now() - tSettle0, token.epoch);
    }

    const willNeedMask =
      (!noteItem || noteItem.__contentDeferred)
        ? this.markdownService.isLargeDocument(knownLength)
        : (this.markdownService.isLargeDocument(noteItem.content?.length) &&
          !this.markdownService.hasCachedLargePlan(noteItem.content, noteItem.id));

    if (!willNeedMask && this.activeMaskOwned) {
      this.activeMaskOwned = false;
      this.contentDocMaskRef?.hide(0);
    }
    let maskShown = false;

    const showLoadingMask = () => {
      if (maskShown || seq !== this.loadSeq || token.isStale()) {
        return;
      }
      maskShown = true;
      this.activeMaskOwned = true;
      this.contentDocMaskRef?.show(
        previewTitle || this.i18n.t('note.singleNote'),
        this.i18n.t('note.mask.parsingLarge'),
      );
    };

    if (!noteItem || noteItem.__contentDeferred) {
      if (this.markdownService.isLargeDocument(knownLength)) {
        // 已知是超大文档且尚未在本地缓存：
        // 1) 点击当帧立刻仅在右侧正文区域展示加载动画，左侧列表完全稳定不闪动；
        // 2) 短暂等待 95ms 稳定窗口：高频连续点切时直接取消，根本不触发 20MB IPC 阻塞主线程！
        showLoadingMask();
        await this.readerService.waitForMaskPaint();
        if (seq !== this.loadSeq || token.isStale()) {
          return;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 95));
        if (seq !== this.loadSeq || token.isStale()) {
          return;
        }
      } else {
        // 普通文档完全无感切换；仅当磁盘/DB 读取超过 75ms 时才优雅淡入局部加载动画
        this.deferredMaskTimer = setTimeout(() => {
          this.deferredMaskTimer = null;
          showLoadingMask();
        }, 75);
      }

      const tDb0 = performance.now();
      try {
        noteItem = await db.get('note', id);
      } finally {
        clearTimeout(this.deferredMaskTimer);
        this.deferredMaskTimer = null;
      }
      this.activationScheduler.addTraceSpan('dbGet', performance.now() - tDb0, token.epoch);
      this.activationScheduler.updateTraceMeta({ dbSource: 'ipc' }, token.epoch);

      if (seq !== this.loadSeq || token.isStale() || !noteItem) {
        if (!noteItem && !token.isStale() && !this.tab.trash) this.tabs.close(this.tab, false);
        if (maskShown && seq === this.loadSeq) {
          this.activeMaskOwned = false;
          this.contentDocMaskRef?.hide(0);
        }
        return;
      }
    } else {
      this.activationScheduler.updateTraceMeta({ dbSource: hitRecentCache ? 'cache' : 'mem' }, token.epoch);
    }

    if (noteItem.isDelete && !this.tab.trash) {
      this.tabs.close(this.tab, false);
      return;
    }
    const contentLen = noteItem.content?.length ?? 0;
    this.activationScheduler.updateTraceMeta({
      title: (noteItem.title || previewTitle).trim(),
      bytes: contentLen,
    }, token.epoch);

    // 预热图片尺寸配置一次（非阻塞，全局 O(1) 缓存）
    void this.noteAssetService.ensureImageConfigsLoaded();

    // Tier 2: 停留 450ms 后单次记账访问次数（由 NoteActivationScheduler 统一托管与自动取消）
    this.activationScheduler.runWhenSettled('visit-count', 450, () => {
      void this.noteService.updateNodeVisitCount(id);
    }, token);

    const needsHeavyParse =
      this.markdownService.isLargeDocument(contentLen) &&
      !this.markdownService.hasCachedLargePlan(noteItem.content, noteItem.id);
    if (needsHeavyParse && !maskShown) {
      showLoadingMask();
      await this.readerService.waitForMaskPaint();
      if (seq !== this.loadSeq || token.isStale()) {
        return;
      }
    }

    this.loadedTab = this.tab;
    this.tab.title = noteItem.title || '';
    this.noteItem = noteItem;
    this.title = noteItem.title;
    this.searchOverview = null;

    this.mode = this.isTrashNote ? CONTENT_MODE.IS_PREVIEW : this.tab.mode;
    if (this.focused) this.noteService.isContentPreviewMode = this.mode;

    if (this.isFullDocWysiwygActive) {
      this.wysiwygEverMounted = true;
    }

    const tCdr0 = performance.now();
    this.updateStageMaxRadius();
    this.initPreviewContainerScrollPos();
    this.cdr.detectChanges();
    const tCdrEnd = performance.now();
    this.activationScheduler.addTraceSpan('cdrSync', tCdrEnd - tCdr0, token.epoch);
    this.activationScheduler.schedulePaintTraceFlush(token, tCdrEnd);

    if (this.mode === CONTENT_MODE.IS_EDIT) {
      void this.syncEditorWithCurrentNote(false).then(() => {
        if (!token.isStale()) this.editor?.setScrollTop(this.tab.scrollTop ?? 0);
      });
    } else {
      // 预览态不再后台预加载 Monaco，彻底避免仅阅读时白白占用 60~300MB 内存；
      // 若之前曾编辑过超大文档，切换回预览其他笔记时立即释放旧大文档的 Monaco 模型
      this.releaseHugeEditorModelIfNeeded();
      if (this.tab.scrollTop) {
        const scroller = this.isFullDocWysiwygActive ? this.wysiwygEditorRef?.scrollerRef : this.previewContainerRef;
        if (scroller) scroller.nativeElement.scrollTop = this.tab.scrollTop;
      }
      if (this.focused && this.isFullDocWysiwygActive) this.setEditorSearchKeyword();
    }

    // Tier 2: 延迟 180ms 建立协同房间，高频点切列表时由统一调度器自动跳过中间笔记的 Yjs/WebSocket 创建与销毁
    const collabTarget = noteItem;
    this.activationScheduler.runWhenSettled('yjs-collab', 180, () => {
      if (seq === this.loadSeq && this.noteItem?.id === collabTarget.id) {
        this.startNoteCollab(collabTarget);
      }
    }, token);

    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        if (seq === this.loadSeq) {
          this.suppressIrisTransition = false;
        }
        if (maskShown) {
          requestAnimationFrame(() => {
            if (seq === this.loadSeq) {
              this.activeMaskOwned = false;
              this.contentDocMaskRef?.hide(160);
            }
          });
        }
      });
    });
  }

  private releaseHugeEditorModelIfNeeded(thresholdChars = 160_000) {
    if (!this.editor) {
      return;
    }
    const curLen = this.editorSyncedContent?.length ?? this.editor.getModel()?.getValueLength() ?? 0;
    if (curLen <= thresholdChars) {
      return;
    }
    this.unsetEditorSearchKeyword();
    this.editorSyncedNoteId = null;
    this.editorSyncedContent = null;
    const oldModel = this.editor.getModel();
    if (this.monacoApi) {
      const emptyModel = this.monacoApi.editor.createModel('', 'markdown');
      this.editor.setModel(emptyModel);
      oldModel?.dispose();
    } else {
      this.editor.setValue('');
    }
  }

  private updateStageMaxRadius() {
    const stageEl = this.contentStageRef?.nativeElement;
    if (!stageEl) {
      return;
    }
    const w = stageEl.clientWidth || window.innerWidth;
    const h = stageEl.clientHeight || window.innerHeight;
    const maxRadius = Math.ceil(Math.hypot(w, h)) + 8;
    stageEl.style.setProperty('--aperture-max-r', `${maxRadius}px`);
  }

  private scheduleEditorLayoutSettle() {
    this.updateStageMaxRadius();
    this.resizeEditorLayout();
    clearTimeout(this.layoutSettleTimer);
    this.zone.runOutsideAngular(() => {
      this.layoutSettleTimer = setTimeout(() => {
        this.layoutSettleTimer = null;
        this.updateStageMaxRadius();
        this.editor?.layout();
      }, 270);
    });
  }

  private cancelActiveRipple() {
    this.rippleSeq++;
    if (this.rippleCleanupTimer) {
      clearTimeout(this.rippleCleanupTimer);
      this.rippleCleanupTimer = null;
    }
    this.isApertureRunning = false;
    this.deferEditReveal = false;
  }

  private async runModeRippleTransition(payload?: ModeSwitchPayload) {
    clearTimeout(this.idleWarmupTimer);
    const nextMode = this.mode;
    const prevMode = payload?.prevMode ?? (nextMode === CONTENT_MODE.IS_EDIT ? CONTENT_MODE.IS_PREVIEW : CONTENT_MODE.IS_EDIT);

    if (!this.noteItem || prevMode === nextMode) {
      return;
    }

    if (this.isTrashNote && nextMode !== CONTENT_MODE.IS_PREVIEW) {
      this.mode = CONTENT_MODE.IS_PREVIEW;
      this.cdr.detectChanges();
      return;
    }

    if (prevMode === CONTENT_MODE.IS_WYSIWYG) {
      this.flushWysiwygIfDirty();
    }

    this.cancelActiveRipple();
    const seq = this.rippleSeq;
    this.suppressIrisTransition = false;
    this.updateStageMaxRadius();

    if (nextMode === CONTENT_MODE.IS_WYSIWYG) {
      if (this.isFullDocWysiwygActive) {
        this.wysiwygEverMounted = true;
      }
      this.deferEditReveal = false;
      this.isApertureRunning = false;
      this.flushPendingEditorSave();
      this.releaseHugeEditorModelIfNeeded();
      this.noteCollab?.notifyModeChange(true);
      this.cdr.detectChanges();
      if (this.isFullDocWysiwygActive && this.collabPeers.length > 0) {
        this.syncCollabPeersToWysiwyg(this.collabPeers);
      }
      if (this.isFullDocWysiwygActive && this.searchPanelService.keyword && this.searchPanelService.searchMode === SEARCH_MODE.CONTENT) {
        this.wysiwygEditorRef?.setSearchKeyword(this.searchPanelService.keyword, false);
      }
      return;
    }

    if (nextMode === CONTENT_MODE.IS_EDIT) {
      this.editorLastScrollTop = this.editor?.getScrollTop() ?? 0;
      this.editorScrollAccum = 0;
      this.isEditorScrolledDown = this.editorLastScrollTop > 18;

      const desired = this.noteItem.content ?? '';
      const needsSync =
        !this.editor ||
        this.editorSyncedNoteId !== this.noteItem.id ||
        this.editorSyncedContent !== desired ||
        this.pendingJumpLine !== null;

      if (needsSync) {
        // 首次冷启动或带行号跳转时：先保持 0px 遮罩完成排版定位，下一帧立即从左上角满帧展开
        this.deferEditReveal = true;
        this.isApertureRunning = true;
        this.cdr.detectChanges();
        await this.syncEditorWithCurrentNote(false);
        if (seq !== this.rippleSeq) {
          return;
        }
        this.noteCollab?.notifyModeChange(true);
        requestAnimationFrame(() => {
          if (seq !== this.rippleSeq) {
            return;
          }
          this.deferEditReveal = false;
          this.cdr.detectChanges();
          this.scheduleApertureSettle(seq, 390, true);
        });
      } else {
        // 常规已预热路径（99% 场景）：零 JS 排版开销，点击同一帧直接触发 CSS 硬件遮罩从左上角 (0,0) 向右下角丝滑扩散
        this.deferEditReveal = false;
        this.isApertureRunning = true;
        if (this.editor && this.monacoApi) {
          this.noteCollab?.attachMonaco(this.editor, this.monacoApi);
        }
        this.noteCollab?.notifyModeChange(true);
        this.cdr.markForCheck();
        this.scheduleApertureSettle(seq, 390, true);
      }
    } else {
      // 切回预览：从右下角向左上角 (0,0) 顺滑收拢闭合
      this.deferEditReveal = false;
      this.isApertureRunning = true;
      this.flushWysiwygIfDirty();
    this.flushPendingEditorSave();
      this.noteCollab?.notifyModeChange(false);
      this.cdr.markForCheck();
      this.scheduleApertureSettle(seq, 350, false);
    }
  }

  private scheduleApertureSettle(seq: number, delayMs: number, focusEditorAtEnd: boolean) {
    this.zone.runOutsideAngular(() => {
      this.rippleCleanupTimer = setTimeout(() => {
        if (seq !== this.rippleSeq) {
          return;
        }
        this.rippleCleanupTimer = null;
        this.zone.run(() => {
          this.isApertureRunning = false;
          if (focusEditorAtEnd && this.focused && this.mode === CONTENT_MODE.IS_EDIT) {
            this.editor?.focus();
          } else if (!focusEditorAtEnd && this.mode === CONTENT_MODE.IS_PREVIEW) {
            this.releaseHugeEditorModelIfNeeded();
            this.syncScrollMetrics();
          }
          this.cdr.markForCheck();
        });
      }, delayMs);
    });
  }

  private syncEditorWithCurrentNote(focusEditor: boolean): Promise<void> {
    if (!this.noteItem) {
      return Promise.resolve();
    }
    const applyAfterReady = () => {
      if (this.editor && this.monacoApi) {
        this.noteCollab?.attachMonaco(this.editor, this.monacoApi);
      }
      this.setEditorSearchKeyword(this.searchPanelService.keyword, false);
      this.editor?.layout();
      if (this.pendingJumpLine !== null && this.editor) {
        const targetLine = this.pendingJumpLine;
        this.pendingJumpLine = null;
        const model = this.editor.getModel();
        if (model) {
          const lineNumber = Math.min(Math.max(1, targetLine), model.getLineCount());
          const maxCol = model.getLineMaxColumn(lineNumber);
          this.editor.setPosition({lineNumber, column: maxCol});
          this.editor.revealLineInCenter(lineNumber, this.monacoApi?.editor.ScrollType.Immediate ?? 1);
          if (focusEditor && this.focused) {
            this.editor.focus();
          }
          return;
        }
      }
      if (focusEditor && this.focused) {
        this.editor?.focus();
      }
    };
    if (!this.editor) {
      return new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          this.createEditor().then(() => {
            applyAfterReady();
            resolve();
          });
        });
      });
    }
    const desired = this.noteItem.content ?? '';
    if (this.editorSyncedNoteId !== this.noteItem.id || this.editorSyncedContent !== desired) {
      this.editorSyncedNoteId = this.noteItem.id ?? null;
      this.editorSyncedContent = desired;
      this.editor.setValue(desired);
      this.closeMonacoSlashMenu();
      this.updateMonacoEmptyLineHint();
    }
    applyAfterReady();
    return Promise.resolve();
  }

  initPreviewContainerScrollPos() {
    this.lastScrollTop = 0;
    this.lastScrollRatio = 0;
    this.scrollDirAccum = 0;
    this.isScrolledDown = false;
    this.showReadingProgress = false;
    this.readingPercent = 0;
    this.readingPercentLabel = '0%';
    this.tocVirtualStart = -1;
    this.tocVirtualEnd = -1;
    this.tocVirtualOffsetY = 0;
    this.activeTocId = 0;
    this.activeTickIndex = 0;
    this.applyProgressVisuals(0, 0);
    if (this.tocListRef?.nativeElement) {
      this.tocListRef.nativeElement.scrollTop = 0;
    }
    if (this.previewContainerRef) {
      const previewContainerEle = this.previewContainerRef.nativeElement;
      previewContainerEle.scrollTop = 0;
      this.zone.runOutsideAngular(() => {
        requestAnimationFrame(() => this.syncScrollMetrics());
      });
    }
  }

  private applyProgressVisuals(ratio: number, scrollTop: number) {
    const trackEl = this.progressTrackRef?.nativeElement;
    const barEl = this.progressBarRef?.nativeElement;
    const tipEl = this.progressTipRef?.nativeElement;
    const hasProgress = scrollTop > 6 && ratio > 0;

    if (barEl) {
      const trackW = trackEl?.clientWidth || window.innerWidth || 1280;
      const barPx = hasProgress ? Math.max(36, ratio * trackW) : 0;
      const visualRatio = trackW > 0 ? Math.min(1, barPx / trackW) : ratio;
      barEl.style.transform = `scaleX(${visualRatio.toFixed(4)})`;
      if (tipEl) {
        const tipX = Math.max(0, Math.min(trackW - 24, barPx - 24));
        tipEl.style.transform = `translate3d(${tipX.toFixed(1)}px, 0, 0)`;
        tipEl.style.opacity = hasProgress ? '1' : '0';
      }
    }

    const railTrack = this.tocRailTrackRef?.nativeElement;
    const railFill = this.tocRailFillRef?.nativeElement;
    const railDot = this.tocRailDotRef?.nativeElement;
    if (railFill) {
      const railRatio = hasProgress ? Math.max(0.015, ratio) : ratio;
      railFill.style.transform = `scaleY(${railRatio.toFixed(4)})`;
    }
    if (railDot && railTrack) {
      const railH = railTrack.clientHeight || 200;
      const dotY = Math.max(0, Math.min(railH - 6, ratio * (railH - 6)));
      railDot.style.transform = `translate3d(0, ${dotY.toFixed(1)}px, 0)`;
    }
  }

  ngAfterViewInit() {
    this.updateStageMaxRadius();
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      const findInnerVerticalScroller = (target: EventTarget | null, dy: number): HTMLElement | null => {
        let el = target instanceof HTMLElement ? target : null;
        while (el && el !== scroller) {
          if (el.scrollHeight > el.clientHeight + 2) {
            const ovY = getComputedStyle(el).overflowY;
            if (ovY === 'auto' || ovY === 'scroll' || ovY === 'overlay') {
              if ((dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) || (dy < 0 && el.scrollTop > 1)) {
                return el;
              }
            }
          }
          el = el.parentElement;
        }
        return null;
      };
      let lastWheelSyncTop = -1;
      const onWheel = (event: WheelEvent) => {
        // WKWebView 的异步溢出滚动（ScrollingTreeOverflowScrollingNodeMac）在超大虚拟文档快速滚轮/触控板甩动时，
        // GPU 合成器会抢先移动旧瓦片导致底部出现整条未绘制截断区（甚至把表格拦腰切开）。
        // 仅在大文档虚拟分节模式下改为非被动同步滚轮：同帧更新 scrollTop 并即时水合视口，
        // 让 WebKit 在绘制完成后原子提交帧，彻底消除底部留白与截断。
        if (!this.markdownCompRef?.hasVirtualSections) {
          return;
        }
        if (event.ctrlKey || event.metaKey || event.deltaY === 0) {
          return;
        }
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
          return;
        }
        let dy = event.deltaY;
        if (event.deltaMode === 1) {
          dy *= 32;
        } else if (event.deltaMode === 2) {
          dy *= scroller.clientHeight || 600;
        }
        if (findInnerVerticalScroller(event.target, dy)) {
          return;
        }
        event.preventDefault();
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const nextTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + dy));
        if (nextTop !== scroller.scrollTop) {
          scroller.scrollTop = nextTop;
          this.markdownCompRef.ensureSectionsForViewport(scroller);
          lastWheelSyncTop = scroller.scrollTop;
          if (!this.scrollRafId) {
            this.scrollRafId = requestAnimationFrame(() => {
              this.scrollRafId = 0;
              this.syncScrollMetrics(true);
            });
          }
        }
      };
      const onScroll = () => {
        // 跳过由同步 onWheel 刚刚水合过的同位置 scroll 回声，避免干扰速度估算或重复触发水合
        if (lastWheelSyncTop >= 0 && Math.abs(scroller.scrollTop - lastWheelSyncTop) < 1) {
          lastWheelSyncTop = -1;
        } else {
          lastWheelSyncTop = -1;
          this.markdownCompRef?.ensureSectionsForViewport(scroller);
        }
        if (this.scrollRafId) {
          return;
        }
        this.scrollRafId = requestAnimationFrame(() => {
          this.scrollRafId = 0;
          this.syncScrollMetrics(true);
        });
      };
      const onWinResize = () => {
        this.editor?.layout();
      };
      scroller.addEventListener('wheel', onWheel, {passive: false});
      scroller.addEventListener('scroll', onScroll, {passive: true});
      window.addEventListener('resize', onWinResize, {passive: true});
      this.unbindPreviewScroll = () => {
        scroller.removeEventListener('wheel', onWheel);
        scroller.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onWinResize);
      };
      requestAnimationFrame(() => {
        this.suppressIrisTransition = false;
        this.syncScrollMetrics();
      });
    });
  }

  private syncScrollMetrics(skipHydrate = false, forceUiSync = false) {
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller) {
      return;
    }
    if (!skipHydrate) {
      this.markdownCompRef?.ensureSectionsForViewport(scroller);
    }
    const scrollTop = Math.max(0, scroller.scrollTop);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    const viewportRatio = scroller.scrollHeight > 0 ? Math.min(1, scroller.clientHeight / scroller.scrollHeight) : 1;
    this.lastScrollRatio = ratio;
    this.currentScrollRatio = ratio;
    this.currentViewportRatio = viewportRatio;
    this.searchMinimapRef?.updateViewportMetrics(ratio, viewportRatio);

    this.applyProgressVisuals(ratio, scrollTop);

    const delta = scrollTop - this.lastScrollTop;
    this.lastScrollTop = scrollTop;

    const now = performance.now();
    // 高速滚动期间跳过 getActiveTocId DOM 扫描与每帧全应用 Angular 脏检查（进度条已由上方 GPU transform 60fps 同步），
    // 节流至 >=120ms 且停滚 130ms 后补齐最终状态，彻底释放主线程给 WKWebView 瓦片光栅化
    if (!forceUiSync && (Math.abs(delta) > 90 || now - this.lastScrollUiSyncTs < 120)) {
      clearTimeout(this.scrollUiSettleTimer);
      this.scrollUiSettleTimer = setTimeout(() => {
        this.scrollUiSettleTimer = null;
        this.syncScrollMetrics(true, true);
      }, 130);
      return;
    }
    clearTimeout(this.scrollUiSettleTimer);
    this.scrollUiSettleTimer = null;
    this.lastScrollUiSyncTs = now;

    let nextAutoHide = this.noteService.isTopBarAutoHidden;
    if (scrollTop <= 48) {
      this.scrollDirAccum = 0;
      nextAutoHide = false;
    } else if (delta > 0) {
      this.scrollDirAccum = Math.max(0, this.scrollDirAccum) + delta;
      if (scrollTop > 88 && this.scrollDirAccum > 28) {
        nextAutoHide = true;
      }
    } else if (delta < 0) {
      this.scrollDirAccum = Math.min(0, this.scrollDirAccum) + delta;
      if (this.scrollDirAccum < -22) {
        nextAutoHide = false;
      }
    }

    const nextScrolledDown = scrollTop > 18;
    const nextHasMoreBelow = maxScroll > 24 && scrollTop < maxScroll - 24;
    const nextShowProgress = maxScroll > 60 && scrollTop > 6;
    const nextPercent = Math.round(ratio * 100);
    const nextPercentLabel =
      scrollTop <= 0 || ratio <= 0
        ? '0%'
        : ratio >= 0.9995
          ? '100%'
          : ratio * 100 < 10 || this.tocItems.length > 500
            ? `${Math.max(0.1, Math.round(ratio * 1000) / 10).toFixed(1)}%`
            : `${nextPercent}%`;
    const nextActiveTocId = this.tocItems.length >= 2 && this.markdownCompRef
      ? this.markdownCompRef.getActiveTocId(scroller)
      : 0;

    const stateChanged =
      nextAutoHide !== this.noteService.isTopBarAutoHidden ||
      nextScrolledDown !== this.isScrolledDown ||
      nextHasMoreBelow !== this.hasMoreBelow ||
      nextShowProgress !== this.showReadingProgress ||
      nextActiveTocId !== this.activeTocId ||
      nextPercentLabel !== this.readingPercentLabel;

    this.readingPercent = nextPercent;

    if (stateChanged) {
      this.zone.run(() => {
        if (this.focused) this.noteService.setTopBarAutoHidden(nextAutoHide);
        this.isScrolledDown = nextScrolledDown;
        this.hasMoreBelow = nextHasMoreBelow;
        this.showReadingProgress = nextShowProgress;
        this.readingPercentLabel = nextPercentLabel;
        this.activeTocId = nextActiveTocId;
        this.syncActiveTickIndex();
        this.cdr.markForCheck();
      });
    }
  }

  public trackTocItem(_index: number, item: MarkdownTocItem): number {
    return item.id;
  }

  onTocChange(items: MarkdownTocList) {
    this.tocItems = items;
    if (items.length <= 28) {
      this.visibleTocTicks = items.slice(0, items.length);
    } else {
      const sampled: MarkdownTocItem[] = [];
      const last = items.length - 1;
      for (let i = 0; i < 28; i++) {
        const tick = getTocTickAt(items, Math.round((i * last) / 27));
        if (tick) {
          sampled.push(tick);
        }
      }
      this.visibleTocTicks = sampled;
    }
    this.isTocVirtualized = items.length > 120;
    this.tocVirtualTotalHeight = this.isTocVirtualized ? items.length * 31 : 0;
    this.tocVirtualStart = -1;
    this.tocVirtualEnd = -1;
    this.tocVirtualOffsetY = 0;
    this.activeTocId = 0;
    this.syncActiveTickIndex();
    if (!this.isTocVirtualized) {
      this.visibleTocPanelItems = items.slice(0, items.length);
    } else {
      this.updateTocVirtualSlice(0, true);
    }
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
  }

  private syncActiveTickIndex() {
    const total = this.tocItems.length;
    if (!total) {
      this.activeTickIndex = 0;
      return;
    }
    const clampedId = Math.min(Math.max(0, this.activeTocId), total - 1);
    if (total <= 28) {
      this.activeTickIndex = clampedId;
    } else {
      const tocRatio = total > 1 ? clampedId / (total - 1) : 0;
      const blendedRatio = this.lastScrollRatio > 0 ? this.lastScrollRatio : tocRatio;
      this.activeTickIndex = Math.min(27, Math.max(0, Math.round(blendedRatio * 27)));
    }
  }

  private updateTocVirtualSlice(scrollTop: number, force = false) {
    const total = this.tocItems.length;
    if (!this.isTocVirtualized) {
      if (force || this.visibleTocPanelItems.length !== total) {
        this.visibleTocPanelItems = this.tocItems.slice(0, total);
      }
      return;
    }
    const rowH = 31;
    const overscan = 8;
    const listH = this.tocListRef?.nativeElement?.clientHeight || 390;
    const clampedTop = Math.max(0, Math.min(Math.max(0, this.tocVirtualTotalHeight - listH), scrollTop));
    const start = Math.max(0, Math.floor(clampedTop / rowH) - overscan);
    const visibleCount = Math.ceil(listH / rowH) + overscan * 2;
    const end = Math.min(total, start + visibleCount);
    if (!force && start === this.tocVirtualStart && end === this.tocVirtualEnd) {
      return;
    }
    this.tocVirtualStart = start;
    this.tocVirtualEnd = end;
    this.tocVirtualOffsetY = start * rowH;
    this.visibleTocPanelItems = this.tocItems.slice(start, end);
  }

  onTocListScroll() {
    if (!this.isTocVirtualized) {
      return;
    }
    const listEl = this.tocListRef?.nativeElement;
    if (listEl) {
      this.updateTocVirtualSlice(listEl.scrollTop);
    }
  }

  onTocEnter() {
    this.isTocOpen = true;
    this.syncActiveTickIndex();
    this.centerTocListOnActive();
  }

  private centerTocListOnActive() {
    const listEl = this.tocListRef?.nativeElement;
    if (this.isTocVirtualized) {
      const rowH = 31;
      const listH = listEl?.clientHeight || 390;
      const activeIdx = Math.min(Math.max(0, this.activeTocId), Math.max(0, this.tocItems.length - 1));
      const targetTop = Math.max(
        0,
        Math.min(
          Math.max(0, this.tocVirtualTotalHeight - listH),
          Math.round(activeIdx * rowH - listH / 2 + rowH / 2),
        ),
      );
      this.updateTocVirtualSlice(targetTop, true);
      this.cdr.detectChanges();
      if (listEl) {
        listEl.scrollTop = targetTop;
      }
      return;
    }
    this.cdr.detectChanges();
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        const el = this.tocListRef?.nativeElement;
        const activeBtn = el?.querySelector<HTMLElement>('.toc-item.active');
        if (el && activeBtn) {
          el.scrollTop = Math.max(0, activeBtn.offsetTop - el.clientHeight / 2 + activeBtn.offsetHeight / 2);
        }
      });
    });
  }

  jumpTocList(mode: 'top' | 'current' | 'bottom', event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const listEl = this.tocListRef?.nativeElement;
    if (!listEl || !this.tocItems.length) {
      return;
    }
    if (mode === 'current') {
      this.centerTocListOnActive();
      return;
    }
    const targetTop = mode === 'top' ? 0 : Math.max(0, this.tocVirtualTotalHeight - (listEl.clientHeight || 390));
    if (this.isTocVirtualized) {
      this.updateTocVirtualSlice(targetTop, true);
      this.cdr.detectChanges();
    }
    listEl.scrollTop = targetTop;
  }

  onTocLeave() {
    this.isTocOpen = false;
  }

  onSearchOverviewChange(overview: MarkdownSearchOverview | null) {
    this.searchOverview = overview;
    this.cdr.markForCheck();
  }

  onMinimapJumpToMatch(globalIdx: number) {
    if (!this.markdownCompRef) {
      return;
    }
    this.markdownCompRef.jumpToSearchMatch(globalIdx);
    this.syncScrollMetrics(true);
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
    this.cdr.markForCheck();
  }

  onMinimapScrubToRatio(ratio: number) {
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller) {
      return;
    }
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.round(Math.min(1, Math.max(0, ratio)) * maxScroll);
    this.syncScrollMetrics();
  }

  jumpToHeading(tocId: number) {
    if (this.isFullDocWysiwygActive && this.wysiwygEditorRef) {
      this.activeTocId = tocId;
      this.wysiwygEditorRef.jumpToHeadingIndex(tocId);
      this.syncActiveTickIndex();
      this.cdr.markForCheck();
      return;
    }
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller || !this.markdownCompRef) {
      return;
    }
    this.activeTocId = tocId;
    this.markdownCompRef.scrollToTocHeading(tocId, scroller);
    this.syncScrollMetrics();
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
  }

  // 首先，创建一个用于覆盖层的函数
  createOverlayWidget(editor: EditorInst, text: string) {
    let overlayWidget = {
      getId: function () {
        return 'my.overlay.widget';
      },
      getDomNode: function () {
        let domNode = document.createElement('div');
        domNode.textContent = text;
        domNode.style.color = '#999'; // 设置为你想要的颜色
        domNode.style.position = 'absolute';
        domNode.style.top = '160px'; // 根据需要调整位置
        domNode.style.left = '70px'; // 根据需要调整位置
        domNode.style.right = 'none'; // 根据需要调整位置
        domNode.style.paddingTop = '20px'; // 根据需要调整位置
        domNode.style.pointerEvents = 'none'; // 根据需要调整位置
        return domNode;
      },
      getPosition: () => {
        return {
          preference: this.monacoApi?.editor.OverlayWidgetPositionPreference.TOP_CENTER ?? 1
        };
      }
    };
    editor.addOverlayWidget(overlayWidget);
    return overlayWidget;
  }


  unsetEditorSearchKeyword() {
    this.editorSearchMatches = [];
    if (this.editor && this.decorationsCollection) {
      this.decorationsCollection.clear();
    }
  }

  setEditorSearchKeyword(searchKeyword: string = this.searchPanelService.keyword, revealMatch = false) {
    if (!this.focused) return;
    this.unsetEditorSearchKeyword();
    if (this.isFullDocWysiwygActive && this.searchPanelService.searchMode === SEARCH_MODE.CONTENT) {
      this.wysiwygEditorRef?.setSearchKeyword(searchKeyword, revealMatch);
      this.cdr.markForCheck();
      return;
    }
    if (
      !(this.mode === CONTENT_MODE.IS_EDIT &&
        this.searchPanelService.searchMode === SEARCH_MODE.CONTENT)
    ) {
      return;
    }

    if (searchKeyword === "") {
      this.searchPanelService.findKeywordMarkCount = 0;
      this.searchPanelService.currentMatchIndex = 0;
      this.cdr.markForCheck();
      return;
    }

    if (!this.editor) {
      return;
    }

    const model = this.editor.getModel();
    if (!model) {
      return;
    }
    const matches = model.findMatches(searchKeyword, false, false, false, null, false);
    this.editorSearchMatches = matches;
    this.searchPanelService.findKeywordMarkCount = matches.length;
    if (matches.length === 0 || this.searchPanelService.currentMatchIndex >= matches.length || this.searchPanelService.currentMatchIndex < 0) {
      this.searchPanelService.currentMatchIndex = 0;
    }
    this.applyEditorMatchDecorations(revealMatch);
    this.cdr.markForCheck();
  }

  private applyEditorMatchDecorations(revealActive: boolean) {
    if (!this.editor) {
      return;
    }
    const activeIdx = this.searchPanelService.currentMatchIndex;
    const overviewLane = this.monacoApi?.editor.OverviewRulerLane.Full ?? 7;
    const decorations: IModelDeltaDecoration[] = this.editorSearchMatches.map((match, idx) => {
      const isCur = idx === activeIdx;
      return {
        range: match.range,
        options: {
          className: isCur
            ? 'search-keyword-highlight search-keyword-highlight-current'
            : 'search-keyword-highlight',
          overviewRuler: {
            color: isCur ? '#FFF0C2' : 'rgba(255, 174, 53, 0.82)',
            position: overviewLane,
          },
        },
      };
    });

    if (this.decorationsCollection) {
      this.decorationsCollection.set(decorations);
    } else {
      this.decorationsCollection = this.editor.createDecorationsCollection(decorations);
    }

    if (revealActive && this.editorSearchMatches.length > 0) {
      const target = this.editorSearchMatches[activeIdx] || this.editorSearchMatches[0];
      if (target) {
        this.editor.revealRangeInCenter(target.range, this.monacoApi?.editor.ScrollType.Smooth ?? 0);
      }
    }
  }

  private stepEditorSearchMatch() {
    if (this.isFullDocWysiwygActive && this.searchPanelService.searchMode === SEARCH_MODE.CONTENT) {
      this.wysiwygEditorRef?.jumpToSearchIndex(this.searchPanelService.currentMatchIndex);
      this.cdr.markForCheck();
      return;
    }
    if (
      !(this.mode === CONTENT_MODE.IS_EDIT &&
        this.searchPanelService.searchMode === SEARCH_MODE.CONTENT &&
        this.editor &&
        this.editorSearchMatches.length > 0)
    ) {
      return;
    }
    this.applyEditorMatchDecorations(true);
    this.cdr.markForCheck();
  }

  resizeEditorLayout() {
    requestAnimationFrame(() => {
      this.editor && this.editor.layout();
    });
  }

  async createEditor() {
    if (!this.editorContainer) {
      return;
    }

    if (this.editor) {
      const desired = this.noteItem?.content ?? '';
      this.editorSyncedNoteId = this.noteItem?.id ?? null;
      this.editorSyncedContent = desired;
      this.editor.setValue(desired);
      this.closeMonacoSlashMenu();
      this.updateMonacoEmptyLineHint();
      return;
    }

    if (this.editorCreatingPromise) {
      return this.editorCreatingPromise;
    }

    this.editorCreatingPromise = (async () => {
      const monaco = await loadMonaco();
      this.monacoApi = monaco;
      if (this.destroyed || !this.editorContainer || this.editor) {
        return;
      }

      (monaco.languages as any).typescript?.typescriptDefaults?.setDiagnosticsOptions({
        noSemanticValidation: true,
        noSyntaxValidation: true
      });

      (monaco.languages as any).typescript?.javascriptDefaults?.setDiagnosticsOptions({
        noSemanticValidation: true,
        noSyntaxValidation: true,
      });

      (monaco.languages as any).css?.scssDefaults?.setOptions({
        validate: false
      });

      (monaco.languages as any).css?.lessDefaults?.setOptions({
        validate: false
      });

      monaco.editor.defineTheme('myCustomTheme', {
        base: 'vs-dark',
        inherit: true,
        rules: [],
        colors: {
          'editor.background': '#15171E',
          'editor.lineHighlightBackground': '#1D202A',
          'editor.lineHighlightBorder': '#00000000',
          'editorLineNumber.foreground': '#465063',
          'editorLineNumber.activeForeground': '#8FA3BE',
          'editorWhitespace.foreground': '#323846',
          'scrollbarSlider.background': '#FFFFFF14',
          'scrollbarSlider.hoverBackground': '#FFFFFF24',
          'scrollbarSlider.activeBackground': '#FFFFFF30',
        }
      });

      const initialContent = this.noteItem?.content ?? '';
      this.editorSyncedNoteId = this.noteItem?.id ?? null;
      this.editorSyncedContent = initialContent;

      this.editor = monaco.editor.create(this.editorContainer.nativeElement, {
        value: initialContent,
        language: 'markdown',
        theme: editorTheme(monaco, 'myCustomTheme'),
        dragAndDrop: true,
        wordWrap: "on",
        renderWhitespace: 'none',
        renderLineHighlight: 'line',
        renderFinalNewline: 'dimmed',
        minimap: {enabled: false},
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollBeyondLastLine: false,
        glyphMargin: false,
        folding: false,
        lineNumbersMinChars: 3,
        lineDecorationsWidth: 8,
        fontSize: 15,
        lineHeight: 27,
        automaticLayout: true,
        dropIntoEditor: {
          enabled: true
        },
        padding: {
          top: 72,
          bottom: 120,
        },
        unicodeHighlight: {
          ambiguousCharacters: false,
        },
      });

      this.zone.runOutsideAngular(() => {
        this.editor!.onDidScrollChange((e) => {
          if (this.mode !== CONTENT_MODE.IS_EDIT) {
            return;
          }
          const top = Math.max(0, e.scrollTop);
          const delta = top - this.editorLastScrollTop;
          this.editorLastScrollTop = top;

          let nextAutoHide = this.noteService.isTopBarAutoHidden;
          if (top <= 42) {
            this.editorScrollAccum = 0;
            nextAutoHide = false;
          } else if (delta > 0) {
            this.editorScrollAccum = Math.max(0, this.editorScrollAccum) + delta;
            if (top > 76 && this.editorScrollAccum > 24) {
              nextAutoHide = true;
            }
          } else if (delta < 0) {
            this.editorScrollAccum = Math.min(0, this.editorScrollAccum) + delta;
            if (this.editorScrollAccum < -18) {
              nextAutoHide = false;
            }
          }

          const nextScrolled = top > 18;
          if (nextAutoHide !== this.noteService.isTopBarAutoHidden || nextScrolled !== this.isEditorScrolledDown) {
            this.zone.run(() => {
              this.isEditorScrolledDown = nextScrolled;
              if (this.focused) this.noteService.setTopBarAutoHidden(nextAutoHide);
              this.cdr.markForCheck();
            });
          }
        });
      });

      this.editorToolService.loadActions(this.editor, monaco);

      this.editorService.editorInst = this.editor;
      this.initMonacoEmptyLineHintWidget(this.editor, monaco);
      this.updateMonacoEmptyLineHint();

      this.editor.onDidChangeCursorPosition(() => {
        this.updateMonacoEmptyLineHint();
        this.updateMonacoSlashMenu();
      });
      this.editor.onDidFocusEditorText(() => {
        this.updateMonacoEmptyLineHint();
      });
      this.editor.onDidBlurEditorText(() => {
        this.updateMonacoEmptyLineHint();
        setTimeout(() => {
          if (this.monacoSlashVisible && !this.editor?.hasTextFocus()) {
            this.zone.run(() => this.closeMonacoSlashMenu());
          }
        }, 120);
      });
      this.editor.onDidScrollChange(() => {
        if (this.monacoSlashVisible) {
          this.zone.run(() => this.closeMonacoSlashMenu());
        }
      });

      this.editor.onDidChangeModelContent((event) => {
        const model = this.editor!.getModel();
        const currentValue = model ? model.getValue() : '';
        this.updateMonacoEmptyLineHint();
        this.updateMonacoSlashMenu();

        if (!event.isFlush && this.noteItem) {
          const fromRemote = Boolean(this.noteCollab?.isApplyingRemote);
          this.noteItem.content = currentValue;
          this.editorSyncedNoteId = this.noteItem.id ?? null;
          this.editorSyncedContent = currentValue;
          if (!fromRemote) {
            this.noteCollab?.handleLocalMonacoChange(event);
          }
          this.scheduleEditorSave(this.noteItem, currentValue);
          this.setEditorSearchKeyword(this.searchPanelService.keyword, false);
        }
      });

      const domNode = this.editor.getDomNode();

      // 捕获阶段拦截 ↑/↓/Enter/Esc，驱动 Monaco "/" / "、" 块菜单选择，避免插入多余换行
      const onMonacoSlashKeyDown = (ev: KeyboardEvent) => {
        if (!this.monacoSlashVisible || ev.isComposing) return;
        const n = this.monacoSlashFiltered.length;
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          ev.stopPropagation();
          this.zone.run(() => {
            if (n > 0) this.monacoSlashSelectedIndex = (this.monacoSlashSelectedIndex + 1) % n;
            this.cdr.markForCheck();
          });
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          ev.stopPropagation();
          this.zone.run(() => {
            if (n > 0) this.monacoSlashSelectedIndex = (this.monacoSlashSelectedIndex - 1 + n) % n;
            this.cdr.markForCheck();
          });
        } else if (ev.key === 'Enter' || ev.key === 'Tab') {
          const chosen = this.monacoSlashFiltered[this.monacoSlashSelectedIndex];
          if (chosen) {
            ev.preventDefault();
            ev.stopPropagation();
            this.zone.run(() => this.executeMonacoSlashItem(chosen));
          }
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          this.zone.run(() => this.closeMonacoSlashMenu());
        }
      };
      const onWinMouseDownForMonacoSlash = (ev: MouseEvent) => {
        if (!this.monacoSlashVisible) return;
        const target = ev.target as HTMLElement | null;
        if (target?.closest('.rc-monaco-slash-host')) return;
        this.zone.run(() => this.closeMonacoSlashMenu());
      };
      domNode!.addEventListener('keydown', onMonacoSlashKeyDown, true);
      window.addEventListener('mousedown', onWinMouseDownForMonacoSlash, { passive: true });
      this.unbindMonacoSlashListeners = () => {
        domNode?.removeEventListener('keydown', onMonacoSlashKeyDown, true);
        window.removeEventListener('mousedown', onWinMouseDownForMonacoSlash);
      };

      const onEditorPaste = async (ev: ClipboardEvent) => {
        const items = ev.clipboardData?.items;
        if (!items || !items.length) {
          return;
        }
        const imageFiles: File[] = [];
        const stamp = Date.now();
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const rawFile = item.getAsFile();
            if (!rawFile) {
              continue;
            }
            const ext = (rawFile.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
            const namedFile = (!rawFile.name || rawFile.name === 'image.png')
              ? new File([rawFile], `paste-${stamp}${imageFiles.length > 0 ? '-' + (imageFiles.length + 1) : ''}.${ext}`, {type: rawFile.type})
              : rawFile;
            imageFiles.push(namedFile);
          }
        }
        if (!imageFiles.length) {
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        const savedFiles = await this.imagePanelManageService.uploadImageFiles(imageFiles);
        if (savedFiles.length) {
          this.editorService.fileListToInsertImageList(savedFiles);
          this.editor?.focus();
        }
      };
      domNode!.addEventListener('paste', onEditorPaste, true);
      this.unbindEditorPaste = () => domNode?.removeEventListener('paste', onEditorPaste, true);

      domNode!.ondrop = async (ev) => {
        ev.stopPropagation();
        ev.preventDefault();

        const dragData = ev.dataTransfer?.getData('txt');

        if (dragData) {
          let data: any = {};
          try {
            data = JSON.parse(dragData);
          } catch (err) {
            console.log('err', err)
          }

          if (data['name'] && data['hash']) {
            this.editorService.insertImage(data['hash'], data['name']);
            this.editor?.updateOptions({readOnly: true});
            setTimeout(() => {
              this.editor?.updateOptions({readOnly: false});
            }, 100)
          }
        }


        if (ev.dataTransfer && ev.dataTransfer?.files && ev.dataTransfer.files.length > 0) {
          if (this.readerService.hasMarkdownFile(ev.dataTransfer.files)) {
            this.zone.run(() => {
              void this.readerService.openFromDroppedFiles(ev.dataTransfer!.files);
            });
            return;
          }
          this.editorService.fileListToInsertImageList(await this.imagePanelManageService.uploadFileHandle(ev.dataTransfer?.files));
        }
      }

      const unlisten = await listen(TauriEvent.WINDOW_RESIZED, () => {
        this.updateStageMaxRadius();
        this.resizeEditorLayout();
      });
      if (this.destroyed) unlisten();
      else this.unListenRef = unlisten;
    })();

    try {
      await this.editorCreatingPromise;
    } finally {
      this.editorCreatingPromise = null;
    }
  }

  async onInlineTitleRename(newTitle: string) {
    if (this.isTrashNote || !this.noteItem?.id) {
      return;
    }
    const trimmed = newTitle.trim();
    if (!trimmed || trimmed === this.noteItem.title) {
      return;
    }
    const id = this.noteItem.id;
    const renamed = this.noteItem;
    const prevTitle = this.noteItem.title || '';
    const curContent = this.noteItem.content || '';
    const now = Date.now();
    this.title = trimmed;
    this.noteItem.title = trimmed;
    this.noteItem.updateDate = now;
    this.noteCollab?.applyLocalTitle(trimmed);
    const yjsStateB64 =
      this.noteCollab?.exportYjsStateB64() ||
      (curContent.length > 2_000_000
        ? this.noteItem.yjsStateB64
        : advanceOfflineNoteYjsState(
            this.noteItem.yjsStateB64,
            prevTitle,
            curContent,
            trimmed,
            curContent,
          ));
    this.noteItem.yjsStateB64 = yjsStateB64;
    await db.update('note', id, {title: trimmed, updateDate: now, yjsStateB64});
    await this.noteService.setByIdNoteItem(id, {title: trimmed, updateDate: now, yjsStateB64});
    this.noteService.noteTitleUpdatedEvent.emit({id, title: trimmed, updateDate: now});
    this.asyncNoteToMainThreadService.update(renamed);
    this.noteIndexCollab.publishUpsert(renamed, false);
    this.cdr.markForCheck();
  }

  onPreviewMarkdownMutate(nextMarkdown: string) {
    if (this.isTrashNote || !this.noteItem) {
      return;
    }
    this.noteItem.content = nextMarkdown;
    this.noteCollab?.applyLocalContentSnapshot(nextMarkdown);
    if (this.editor && this.editorSyncedNoteId === this.noteItem.id) {
      if (nextMarkdown.length > WYSIWYG_FULL_DOC_MAX_CHARS) {
        // 超大文档延迟同步到 Monaco，避免在所见即所得编辑时触发 20MB 源码模型重建
        this.editorSyncedContent = null;
      } else {
        this.editorSyncedContent = nextMarkdown;
        this.editor.setValue(nextMarkdown);
      }
    }
    this.scheduleEditorSave(this.noteItem, nextMarkdown);
  }

  onWysiwygMarkdownChange(nextMarkdown: string) {
    if (this.isTrashNote || !this.noteItem) {
      return;
    }
    this.noteItem.content = nextMarkdown;
    this.noteCollab?.applyLocalContentSnapshot(nextMarkdown);
    if (this.editor && this.editorSyncedNoteId === this.noteItem.id) {
      this.editorSyncedContent = nextMarkdown;
      this.editor.setValue(nextMarkdown);
    }
    this.scheduleEditorSave(this.noteItem, nextMarkdown);
  }

  private flushWysiwygIfDirty() {
    if (!this.noteItem || this.isTrashNote) return;
    // Also commit any active on-demand large-doc section editor before switching
    this.markdownCompRef?.commitActiveSectionEditorIfAny();
    const flushed = this.wysiwygEditorRef?.flushPendingMarkdown();
    if (flushed !== null && flushed !== undefined && flushed !== this.noteItem.content) {
      this.noteItem.content = flushed;
      this.noteCollab?.applyLocalContentSnapshot(flushed);
      if (this.editor && this.editorSyncedNoteId === this.noteItem.id) {
        this.editorSyncedContent = flushed;
        this.editor.setValue(flushed);
      }
      this.scheduleEditorSave(this.noteItem, flushed);
    }
  }

  onWysiwygScrollState(ev: { scrollTop: number; maxScroll: number }) {
    const nextScrolled = ev.scrollTop > 18;
    const nextAutoHide = ev.scrollTop > 88;
    if (nextScrolled !== this.isEditorScrolledDown || nextAutoHide !== this.noteService.isTopBarAutoHidden) {
      this.zone.run(() => {
        this.isEditorScrolledDown = nextScrolled;
        if (this.focused) this.noteService.setTopBarAutoHidden(nextAutoHide);
        this.cdr.markForCheck();
      });
    }
  }

  switchToSourceMode() {
    if (this.isTrashNote) return;
    this.noteService.changeContentPreviewModeHandle(CONTENT_MODE.IS_EDIT);
  }

  onJumpToEditLine(payload: { line: number; clientX: number; clientY: number }) {
    if (this.isTrashNote || !this.noteItem) {
      return;
    }
    this.pendingJumpLine = Math.max(1, Math.floor(payload.line));
    if (this.mode === CONTENT_MODE.IS_EDIT) {
      this.syncEditorWithCurrentNote(true);
    } else {
      this.noteService.changeContentPreviewModeHandle(CONTENT_MODE.IS_EDIT, {
        clientX: payload.clientX,
        clientY: payload.clientY,
      });
    }
  }

  async generateTags(note_hash: string, content: string) {

    const payload = {
      note_hash,
      content: this.markdownService.getPlaintext(`${content}`).replace(/#/g, '')
    }

    Invoke.send<any, any>('note_tags_generate_tags', payload).then((response) => {
      const [err, data] = response;
    });
  }


  generateTagsTimer: any = null;
  private pendingSaveTarget: { note: NoteItem; content: string } | null = null;

  private scheduleEditorSave(note: NoteItem, content: string) {
    this.pendingSaveTarget = {note, content};
    clearTimeout(this.saveDebounceTimer);
    const delayMs = content.length > 500_000 ? 1200 : 200;
    this.saveDebounceTimer = setTimeout(() => {
      this.flushPendingEditorSave();
    }, delayMs);
  }

  private flushPendingEditorSave() {
    clearTimeout(this.saveDebounceTimer);
    this.saveDebounceTimer = null;
    const pending = this.pendingSaveTarget;
    if (!pending) {
      return;
    }
    this.pendingSaveTarget = null;
    const id = pending.note.id!;
    const saves = this.noteService.pendingNoteSaves;
    const previous = saves.get(id);
    const save = () => this.persistNoteContent(pending.note, pending.content);
    const current = (previous ? previous.then(save, save) : save()).finally(() => {
      if (saves.get(id) === current) saves.delete(id);
    });
    saves.set(id, current);
  }

  async persistNoteContent(targetNote: NoteItem, content: string, explicitYjsStateB64?: string) {
    const {desc, thumbHash} = await this.markdownService.getInfo(content);
    const curTitle = targetNote.title || '';
    const prevContent = targetNote.content || '';
    const activeCollabYjs =
      this.noteCollab && this.noteCollab.noteHash === (targetNote.hash || '').trim()
        ? this.noteCollab.exportYjsStateB64()
        : null;
    const yjsStateB64 =
      explicitYjsStateB64 ||
      activeCollabYjs ||
      (content.length > 2_000_000
        ? targetNote.yjsStateB64
        : advanceOfflineNoteYjsState(
            targetNote.yjsStateB64,
            curTitle,
            prevContent,
            curTitle,
            content,
          ));

    const payload: NoteItem = {
      content,
      contentHash: HashUtil.get(content),
      desc,
      thumbHash,
      updateDate: Date.now(),
      yjsStateB64,
    };

    if (!targetNote.hash || !targetNote.hash.trim()) {
      payload.hash = HashUtil.create();
    }

    await db.update('note', targetNote.id!, payload);
    this.asyncNoteToMainThreadService.update({
      ...targetNote,
      ...payload
    });
    await this.noteService.setByIdNoteItem(targetNote.id!, payload);
    // A prior write may finish after a newer keystroke in this same pane.
    if (targetNote.content !== content) return;
    targetNote.desc = desc;
    targetNote.thumbHash = thumbHash;
    targetNote.yjsStateB64 = yjsStateB64;
    if (payload.hash) {
      targetNote.hash = payload.hash;
    }

    clearTimeout(this.generateTagsTimer);
    this.generateTagsTimer = setTimeout(() => {
      if (targetNote.hash && content) {
        const tagSample = content.length > 500_000 ? content.slice(0, 8192) : content;
        this.generateTags(targetNote.hash, tagSample);
      }
    }, 600);
  }

  private stopNoteCollab(): void {
    this.noteCollab?.destroy();
    this.noteCollab = null;
    this.collabPeers = [];
    this.collabStatus = null;
    this.wysiwygEditorRef?.setCollabPeers([], '');
  }

  private startNoteCollab(note: NoteItem): void {
    const hash = (note.hash || '').trim();
    if (this.isTrashNote || !hash || (note.content?.length || 0) > 2_000_000) {
      this.stopNoteCollab();
      return;
    }
    if (this.noteCollab?.noteHash === hash) {
      if (this.editor && this.monacoApi) {
        this.noteCollab.attachMonaco(this.editor, this.monacoApi);
      }
      return;
    }

    this.stopNoteCollab();
    const adapter = new NoteCollabAdapter(
      this.collabManager,
      hash,
      note.title || '',
      note.content || '',
      {
        onStatusChange: (status) => {
          this.zone.run(() => {
            this.collabStatus = status;
            this.cdr.markForCheck();
          });
        },
        onPeersChange: (peers) => {
          this.zone.run(() => {
            this.collabPeers = peers;
            this.syncCollabPeersToWysiwyg(peers);
            this.cdr.markForCheck();
          });
        },
        onRemoteContent: (nextContent) => {
          this.zone.run(() => {
            if (!this.noteItem || this.noteItem.hash !== hash) return;
            this.noteItem.content = nextContent;
            this.editorSyncedContent = nextContent;
            if (this.isFullDocWysiwygActive) {
              this.wysiwygEditorRef?.applyRemoteMarkdown(nextContent);
            }
            this.scheduleEditorSave(this.noteItem, nextContent);
            this.cdr.markForCheck();
          });
        },
        onRemoteTitle: (nextTitle) => {
          this.zone.run(() => {
            if (!this.noteItem || this.noteItem.hash !== hash || !this.noteItem.id) return;
            const trimmed = nextTitle.trim();
            if (!trimmed || trimmed === this.noteItem.title) return;
            const now = Date.now();
            this.title = trimmed;
            this.noteItem.title = trimmed;
            this.noteItem.updateDate = now;
            const yjsStateB64 = this.noteCollab?.exportYjsStateB64() || undefined;
            if (yjsStateB64) {
              this.noteItem.yjsStateB64 = yjsStateB64;
            }
            void db.update('note', this.noteItem.id, { title: trimmed, updateDate: now, ...(yjsStateB64 ? { yjsStateB64 } : {}) });
            void this.noteService.setByIdNoteItem(this.noteItem.id, { title: trimmed, updateDate: now, ...(yjsStateB64 ? { yjsStateB64 } : {}) });
            this.noteService.noteTitleUpdatedEvent.emit({ id: this.noteItem.id, title: trimmed, updateDate: now });
            this.asyncNoteToMainThreadService.update(this.noteItem);
            this.cdr.markForCheck();
          });
        },
        onPersistNeeded: (_t, content, yjsStateB64) => {
          this.zone.run(() => {
            if (this.noteItem && this.noteItem.hash === hash) {
              if (yjsStateB64) {
                this.noteItem.yjsStateB64 = yjsStateB64;
              }
              this.scheduleEditorSave(this.noteItem, content);
            }
          });
        },
      },
      note.yjsStateB64,
    );

    this.noteCollab = adapter;
    if (this.editor && this.monacoApi) {
      adapter.attachMonaco(this.editor, this.monacoApi);
    }
    void adapter.start();
  }

  public onWysiwygCollabCursor(ev: {
    headOffset: number;
    anchorOffset: number;
    status: 'typing' | 'viewing';
  }): void {
    if (this.isTrashNote || !this.noteItem) return;
    this.noteCollab?.updateExternalCursor(ev.headOffset, ev.anchorOffset, ev.status);
  }

  private syncCollabPeersToWysiwyg(peers: NoteCollabPeerView[]): void {
    if (!this.isFullDocWysiwygActive || !this.wysiwygEditorRef) return;
    const md = this.noteCollab?.getCurrentContent() ?? this.noteItem?.content ?? '';
    this.wysiwygEditorRef.setCollabPeers(
      peers.map((p) => ({
        peerId: p.peerId,
        deviceName: p.deviceName,
        color: p.color,
        status: p.status,
        isRecent: p.isRecent,
        headOffset: p.offset,
        anchorOffset: p.anchorOffset,
      })),
      md,
    );
  }

  public jumpToCollabPeer(peer: NoteCollabPeerView): void {
    if (!this.noteItem || this.isTrashNote) return;
    if (this.isFullDocWysiwygActive && this.wysiwygEditorRef) {
      this.wysiwygEditorRef.revealCollabPeerOffset(peer.offset);
      return;
    }
    if (this.mode !== CONTENT_MODE.IS_EDIT) {
      this.pendingJumpLine = Math.max(1, peer.line);
      this.noteService.changeContentPreviewModeHandle(CONTENT_MODE.IS_EDIT);
    } else {
      this.noteCollab?.revealPeer(peer.peerId);
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.loadSeq++;
    this.rememberPosition();
    this.activationScheduler.cancelAll();
    clearTimeout(this.collabStartTimer);
    this.collabStartTimer = null;
    this.stopNoteCollab();
    this.cancelActiveRipple();
    clearTimeout(this.idleWarmupTimer);
    clearTimeout(this.layoutSettleTimer);
    clearTimeout(this.deferredMaskTimer);
    this.deferredMaskTimer = null;
    if (this.activeMaskOwned) {
      this.activeMaskOwned = false;
      this.contentDocMaskRef?.hide(0);
    }
    this.flushWysiwygIfDirty();
    this.flushPendingEditorSave();
    clearTimeout(this.generateTagsTimer);
    if (this.scrollRafId) {
      cancelAnimationFrame(this.scrollRafId);
      this.scrollRafId = 0;
    }
    clearTimeout(this.scrollUiSettleTimer);
    this.scrollUiSettleTimer = null;
    this.unbindPreviewScroll?.();
    this.unbindEditorPaste?.();
    this.unbindMonacoSlashListeners?.();
    if (this.editor && this.monacoEmptyHintWidget) {
      this.editor.removeContentWidget(this.monacoEmptyHintWidget);
    }
    this.monacoEmptyHintWidget = null;
    this.monacoEmptyHintDom = null;
    this.monacoEmptyHintLine = 0;
    this.subs.unsubscribe();
    this.unsetEditorSearchKeyword();
    this.unListenRef && this.unListenRef();
    const editorModel = this.editor?.getModel();
    this.editor?.dispose();
    editorModel?.dispose();
    this.editor = undefined;
    this.editorSyncedNoteId = null;
    this.editorSyncedContent = null;
    this.noteItem = null;
  }

  openDiffFromOrigin(origin: CdkOverlayOrigin) {
    this.activeDiffOrigin = origin;
    this.isOpenImageGalleryPanel = false;
    if (this.isOpenDiffContentPanel) {
      return;
    }
    this.isOpenDiffContentPanel = true;
  }

  openImageGalleryFromOrigin(origin?: CdkOverlayOrigin) {
    if (origin) {
      this.activeImageGalleryOrigin = origin;
    }
    this.isOpenDiffContentPanel = false;
    this.isOpenImageGalleryPanel = !this.isOpenImageGalleryPanel;
  }

  // ==================== Monaco 源码模式：空行轻提示 + "/" / "、" 共享毛玻璃块插入菜单 ====================

  private getAllMonacoSlashItems() {
    return [
      { id: 'h1', label: this.i18n.t('note.slash.h1'), keywords: 'h1 heading 标题 一级 bt', iconName: 'heading-1', shortcut: '#', run: () => this.insertMonacoSnippet('# ') },
      { id: 'h2', label: this.i18n.t('note.slash.h2'), keywords: 'h2 heading 标题 二级 bt', iconName: 'heading-2', shortcut: '##', run: () => this.insertMonacoSnippet('## ') },
      { id: 'h3', label: this.i18n.t('note.slash.h3'), keywords: 'h3 heading 标题 三级 bt', iconName: 'heading-3', shortcut: '###', run: () => this.insertMonacoSnippet('### ') },
      { id: 'todo', label: this.i18n.t('note.slash.todo'), keywords: 'todo task check 待办 清单 任务 db', iconName: 'todo', shortcut: '[]', divider: true, run: () => this.insertMonacoSnippet('- [ ] ') },
      { id: 'ul', label: this.i18n.t('note.slash.ul'), keywords: 'ul bullet list 列表 无序 lb', iconName: 'list-ul', shortcut: '-', run: () => this.insertMonacoSnippet('- ') },
      { id: 'ol', label: this.i18n.t('note.slash.ol'), keywords: 'ol ordered list 列表 有序 lb', iconName: 'list-ol', shortcut: '1.', run: () => this.insertMonacoSnippet('1. ') },
      { id: 'image', label: this.i18n.t('note.slash.image'), keywords: 'img image photo pic 图片 照片 tp', iconName: 'image', shortcut: '![]()', divider: true, run: () => this.openMonacoImageFilePicker() },
      { id: 'gallery', label: this.i18n.t('note.slash.gallery'), keywords: 'gallery library asset 图库 资源库 tk', iconName: 'layout', run: () => this.openImageGalleryFromOrigin() },
      {
        id: 'table',
        label: this.i18n.t('note.slash.table'),
        keywords: 'table bg 表格',
        iconName: 'table',
        shortcut: '| |',
        run: () => this.insertMonacoSnippet(this.i18n.t('note.slash.tableSnippet'), 2, 2),
      },
      {
        id: 'code',
        label: this.i18n.t('note.slash.code'),
        keywords: 'code block dm 代码',
        iconName: 'code',
        shortcut: '```',
        run: () => this.insertMonacoSnippet('```\n\n```', 1, 0),
      },
      { id: 'quote', label: this.i18n.t('note.slash.quote'), keywords: 'quote blockquote yy 引用', iconName: 'quote', shortcut: '>', run: () => this.insertMonacoSnippet('> ') },
      { id: 'hr', label: this.i18n.t('note.slash.hr'), keywords: 'hr divider line 分割线 fgx', iconName: 'divider', shortcut: '---', run: () => this.insertMonacoSnippet('---\n') },
    ];
  }

  private initMonacoEmptyLineHintWidget(ed: EditorInst, monacoApi: MonacoNamespace): void {
    const dom = document.createElement('div');
    dom.className = 'rc-monaco-empty-hint';
    this.monacoEmptyHintDom = dom;
    const widget: IContentWidget = {
      getId: () => 'rc.monaco.empty.hint',
      getDomNode: () => dom,
      getPosition: () => {
        if (this.monacoEmptyHintLine <= 0) {
          return null;
        }
        return {
          position: { lineNumber: this.monacoEmptyHintLine, column: 1 },
          preference: [monacoApi.editor.ContentWidgetPositionPreference.EXACT],
        };
      },
      allowEditorOverflow: false,
      suppressMouseDown: false,
    };
    this.monacoEmptyHintWidget = widget;
    ed.addContentWidget(widget);
  }

  private updateMonacoEmptyLineHint(): void {
    const ed = this.editor;
    const widget = this.monacoEmptyHintWidget;
    const dom = this.monacoEmptyHintDom;
    if (!ed || !widget || !dom) return;
    const model = ed.getModel();
    if (!model) {
      if (this.monacoEmptyHintLine !== 0) {
        this.monacoEmptyHintLine = 0;
        dom.textContent = '';
        ed.layoutContentWidget(widget);
      }
      return;
    }

    const isDocEmpty = model.getValueLength() === 0;
    const hasFocus = ed.hasTextFocus();
    const sel = ed.getSelection();
    const pos = ed.getPosition();

    const shouldShow =
      !!pos &&
      model.getLineContent(pos.lineNumber).length === 0 &&
      (isDocEmpty || (hasFocus && !!sel && sel.isEmpty()));

    if (!shouldShow || !pos) {
      if (this.monacoEmptyHintLine !== 0) {
        this.monacoEmptyHintLine = 0;
        dom.textContent = '';
        ed.layoutContentWidget(widget);
      }
      return;
    }

    const hintText = isDocEmpty
      ? this.i18n.t('note.doc.emptyPlaceholder')
      : this.i18n.t('note.doc.monacoSlashHint');

    if (this.monacoEmptyHintLine !== pos.lineNumber || dom.textContent !== hintText) {
      this.monacoEmptyHintLine = pos.lineNumber;
      dom.textContent = hintText;
      ed.layoutContentWidget(widget);
    }
  }

  private closeMonacoSlashMenu(): void {
    if (!this.monacoSlashVisible) return;
    this.monacoSlashVisible = false;
    this.monacoSlashTriggerRange = null;
    this.cdr.markForCheck();
  }

  private updateMonacoSlashMenu(): void {
    const ed = this.editor;
    if (
      !ed ||
      this.isTrashNote ||
      this.mode !== CONTENT_MODE.IS_EDIT ||
      !ed.hasTextFocus()
    ) {
      if (this.monacoSlashVisible) {
        this.zone.run(() => this.closeMonacoSlashMenu());
      }
      return;
    }

    const model = ed.getModel();
    const sel = ed.getSelection();
    const pos = ed.getPosition();
    if (!model || !sel || !sel.isEmpty() || !pos) {
      if (this.monacoSlashVisible) {
        this.zone.run(() => this.closeMonacoSlashMenu());
      }
      return;
    }

    const textBefore = model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
    const match = textBefore.match(/(?:^|\s)[/、]([^\s/、]{0,20})$/);
    if (!match) {
      if (this.monacoSlashVisible) {
        this.zone.run(() => this.closeMonacoSlashMenu());
      }
      return;
    }

    const query = (match[1] || '').toLowerCase();
    const allItems = this.getAllMonacoSlashItems();
    const filtered = query
      ? allItems.filter(
          (item) =>
            item.label.toLowerCase().includes(query) ||
            item.keywords.toLowerCase().includes(query) ||
            item.id.includes(query),
        )
      : allItems;

    if (filtered.length === 0) {
      if (this.monacoSlashVisible) {
        this.zone.run(() => this.closeMonacoSlashMenu());
      }
      return;
    }

    const triggerStartColumn = pos.column - match[1].length - 1;
    let sx = this.monacoSlashX;
    let sy = this.monacoSlashY;
    const domNode = ed.getDomNode();
    const visPos = ed.getScrolledVisiblePosition(pos);
    if (domNode && visPos) {
      const rect = domNode.getBoundingClientRect();
      const menuWidth = 220;
      const menuHeight = 328;
      sx = Math.max(16, Math.min(window.innerWidth - menuWidth - 16, rect.left + visPos.left));
      sy = rect.top + visPos.top + visPos.height + 6;
      if (sy + menuHeight > window.innerHeight - 12) {
        sy = Math.max(54, rect.top + visPos.top - menuHeight - 6);
      }
    }

    this.zone.run(() => {
      this.monacoSlashTriggerRange = {
        lineNumber: pos.lineNumber,
        startColumn: triggerStartColumn,
        endColumn: pos.column,
      };
      this.monacoSlashFiltered = filtered;
      this.monacoSlashMenuData = filtered.map((item, idx) => ({
        label: item.label,
        action: `monaco_slash_${item.id}`,
        iconName: item.iconName,
        shortcut: item.shortcut,
        divider: !query && idx > 0 ? Boolean(item.divider) : false,
        handle: () => this.executeMonacoSlashItem(item),
      }));
      this.monacoSlashSelectedIndex = Math.min(this.monacoSlashSelectedIndex, filtered.length - 1);
      this.monacoSlashX = sx;
      this.monacoSlashY = sy;
      this.monacoSlashVisible = true;
      this.cdr.markForCheck();
    });
  }

  private executeMonacoSlashItem(item: { run: () => void }): void {
    const ed = this.editor;
    const monacoApi = this.monacoApi;
    const trigger = this.monacoSlashTriggerRange;
    this.monacoSlashVisible = false;
    this.monacoSlashTriggerRange = null;
    if (ed && monacoApi && trigger) {
      ed.executeEdits('monaco-slash-clear', [
        {
          range: new monacoApi.Range(
            trigger.lineNumber,
            trigger.startColumn,
            trigger.lineNumber,
            trigger.endColumn,
          ),
          text: '',
        },
      ]);
    }
    item.run();
    this.cdr.markForCheck();
  }

  private insertMonacoSnippet(text: string, cursorLineOffset?: number, cursorColOffset?: number): void {
    const ed = this.editor;
    const monacoApi = this.monacoApi;
    if (!ed || !monacoApi) return;
    const pos = ed.getPosition();
    if (!pos) return;
    ed.executeEdits('monaco-slash-insert', [
      {
        range: new monacoApi.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
        text,
        forceMoveMarkers: true,
      },
    ]);
    if (cursorLineOffset !== undefined) {
      const targetLine = pos.lineNumber + cursorLineOffset;
      const targetCol = cursorLineOffset === 0
        ? pos.column + (cursorColOffset ?? 0)
        : 1 + (cursorColOffset ?? 0);
      ed.setPosition({ lineNumber: targetLine, column: targetCol });
    }
    ed.focus();
  }

  public openMonacoImageFilePicker(): void {
    const input = this.monacoImageInputRef?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  public async onMonacoImageFileInputChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files).filter((f) => f.type.startsWith('image/')) : [];
    if (input) input.value = '';
    if (!files.length) return;
    const savedFiles = await this.imagePanelManageService.uploadImageFiles(files);
    if (savedFiles.length) {
      this.noteAssetService.notifyFilesChanged();
      savedFiles.forEach((f) => this.noteAssetService.registerLocalFile(f));
      this.editorService.fileListToInsertImageList(savedFiles);
      this.editor?.focus();
    }
  }

  async searchDiffHandle() {
    if (this.isOpenDiffContentPanel) {
      return;
    }
    this.isOpenDiffContentPanel = true;
  }

  protected readonly CONTENT_MODE = CONTENT_MODE;
}
