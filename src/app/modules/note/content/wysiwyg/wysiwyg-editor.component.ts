import {ThemeService} from '../../../../share/theme/theme.service';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { CdkContextMenuTrigger } from '@angular/cdk/menu';
import { CdkOverlayOrigin } from '@angular/cdk/overlay';
import { open as openExternal } from '@tauri-apps/api/shell';
import { MenuDataItem } from '../../../../share/components/contextMenu/contextMenu.component';
import { GlassPopoverAnchorRect } from '../../../../share/components/glassConfirmPopover/glass-confirm-popover.component';
import {
  ImageLightboxService,
  LightboxImageItem,
} from '../../../../share/components/imageLightbox/image-lightbox.service';
import {
  applyRemoteMarkdownPatch,
  buildMdPmOffsetMap,
  clampCollabCaretTags,
  createRacoonTipTapExtensions,
  EPHEMERAL_TRAILING_PARAGRAPH_META,
  extractTocFromPmJson,
  focusOrInsertEphemeralTrailingParagraph,
  isSelectionInTrailingEmptyParagraph,
  markdownToPmJson,
  mdOffsetToPmPos,
  MdPmOffsetMap,
  pmJsonToMarkdown,
  PmJsonNode,
  pmPosToMdOffset,
  RacoonImageAssetInfo,
  revertEphemeralTrailingParagraphIfEmpty,
  SEARCH_HIGHLIGHT_KEY,
  threeWayMergeMarkdown,
  trimTrailingEmptyParagraphs,
  WYSIWYG_COLLAB_KEY,
  WYSIWYG_REMOTE_PATCH_META,
  WysiwygPeerCursor,
} from '../../../../share/markdown-ast';
import { db, FileItem, NoteItem } from '../../../../share/services/db.service';
import { EditorService, RichEditorCommandTarget } from '../../../../share/services/editor.service';
import { computeReadStats, MarkdownReadStats, MarkdownService, MarkdownTocItem } from '../../../../share/services/markdown.service';
import { I18nService } from '../../../../share/i18n';
import { ImagePanelMangeService } from '../../imagePanelManage/imagePanelMange.service';
import { NoteService } from '../../note.service';
import { SearchPanelService } from '../../searchPanel/searchPanel.service';
import { NoteActivationScheduler } from '../../shared/note-activation.scheduler';
import { NoteAssetService } from '../../shared/note-asset.service';
import { NoteImageResizeController } from '../../shared/note-image-resize.controller';
import {
  BlockDropTarget,
  buildLiveDragDecorationEntries,
  captureBlockFlipRects,
  computeLiveSiblingOffsets,
  createDragSessionSnapshot,
  deleteBlockAtomically,
  DragSessionSnapshot,
  duplicateBlockAtomically,
  findNearestDropTarget,
  getBlockDeleteConfirmTitle,
  getBlockVisualRect,
  HoveredBlockInfo,
  insertBlockAfter,
  isBlockNodeEmpty,
  moveBlockAtomically,
  resolveBlockInfoAtPos,
  moveBlockByStep,
  resolveBlockWrapperDom,
  resolveHoveredBlock,
  runDropFlipSettle,
  setBlockDragDecorations,
  turnBlockInto,
  TurnIntoKind,
} from './block-inspector.util';
import {
  ActiveTableContext,
  analyzeTableContentBounds,
  clearTableColumnAt,
  clearTableRowAt,
  collectTableColDragSlots,
  collectTableRowDragSlots,
  computeTableOverlayGeometry,
  deleteTableColumnAt,
  deleteTableRowAt,
  duplicateTableColumnAt,
  duplicateTableRowAt,
  findNearestTableSlot,
  insertTableColumnAt,
  insertTableRowAt,
  isPointInTableControlZone,
  moveTableColumnAt,
  moveTableRowAt,
  resizeTableDimensionsAt,
  resolveTableContextAt,
  resolveTableContextFromSelection,
  setTableColumnAlignAt,
  TableAlign,
  TableAxisSlot,
  TableOverlayGeometry,
} from './table-controls.util';

export interface SlashCommandItem {
  id: string;
  label: string;
  desc: string;
  keywords: string;
  iconName: string;
  shortcut?: string;
  divider?: boolean;
  run: () => void;
}

interface CachedWysiwygAst {
  doc: PmJsonNode;
  toc: MarkdownTocItem[];
  stats: MarkdownReadStats;
}

const WYSIWYG_AST_CACHE_LIMIT = 24;
const wysiwygAstCache = new Map<string, CachedWysiwygAst>();

function computeFastMdCacheKey(noteId: number | undefined, md: string): string {
  const len = md.length;
  const head = md.slice(0, 64);
  const mid = len > 256 ? md.slice(len >> 1, (len >> 1) + 64) : '';
  const tail = len > 128 ? md.slice(-64) : '';
  const sample = `${head}|${mid}|${tail}`;
  let h = 2166136261;
  for (let i = 0; i < sample.length; i++) {
    h ^= sample.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${noteId ?? 0}:${len}:${h >>> 0}`;
}

function getOrBuildCachedAst(noteId: number | undefined, md: string): CachedWysiwygAst {
  const key = computeFastMdCacheKey(noteId, md);
  const hit = wysiwygAstCache.get(key);
  if (hit) {
    wysiwygAstCache.delete(key);
    wysiwygAstCache.set(key, hit);
    return hit;
  }
  const doc = markdownToPmJson(md);
  const toc = extractTocFromPmJson(doc);
  const stats = computeReadStats(md);
  const entry: CachedWysiwygAst = { doc, toc, stats };
  if (wysiwygAstCache.size >= WYSIWYG_AST_CACHE_LIMIT) {
    const oldest = wysiwygAstCache.keys().next().value;
    if (oldest !== undefined) {
      wysiwygAstCache.delete(oldest);
    }
  }
  wysiwygAstCache.set(key, entry);
  return entry;
}

function peekCachedAst(noteId: number | undefined, md: string): CachedWysiwygAst | undefined {
  return wysiwygAstCache.get(computeFastMdCacheKey(noteId, md));
}

@Component({
  selector: 'wysiwyg-editor',
  templateUrl: './wysiwyg-editor.component.html',
  styleUrls: ['./wysiwyg-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WysiwygEditorComponent implements AfterViewInit, OnChanges, OnDestroy, RichEditorCommandTarget {
  @Input() markdown = '';
  @Input() title = '';
  @Input() noteId?: number;
  @Input() noteItem?: NoteItem | null;
  @Input() readonly = false;
  @Input() active = false;
  @Input() paneFocused = true;
  @Input() wide = false;
  @Input() sectionMode = false;
  @Input() sectionLabel = '';

  @HostBinding('class.is-section-host')
  get isSectionHost(): boolean {
    return this.sectionMode;
  }

  @Output() markdownChange = new EventEmitter<string>();
  @Output() titleRename = new EventEmitter<string>();
  @Output() diffClick = new EventEmitter<CdkOverlayOrigin>();
  @Output() tocChange = new EventEmitter<MarkdownTocItem[]>();
  @Output() imageClick = new EventEmitter<{ src: string; alt: string; url: string }>();
  @Output() sectionDone = new EventEmitter<void>();
  @Output() switchToSource = new EventEmitter<void>();
  @Output() scrollStateChange = new EventEmitter<{ scrollTop: number; maxScroll: number }>();
  @Output() edgeNavigate = new EventEmitter<'prev' | 'next'>();
  @Output() collabCursorChange = new EventEmitter<{
    headOffset: number;
    anchorOffset: number;
    status: 'typing' | 'viewing';
  }>();

  @ViewChild('editorHostRef') editorHostRef?: ElementRef<HTMLElement>;
  @ViewChild('scrollerRef') scrollerRef?: ElementRef<HTMLElement>;
  @ViewChild('pageRef') pageRef?: ElementRef<HTMLElement>;
  @ViewChild('linkInputRef') linkInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('titleInputRef') titleInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('dragGhostRef') dragGhostRef?: ElementRef<HTMLElement>;
  @ViewChild('glassCtxTrigger') glassCtxTrigger?: CdkContextMenuTrigger;
  @ViewChild('slashMenuRef') slashMenuRef?: ElementRef<HTMLElement>;
  @ViewChild('imageFileInputRef') imageFileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('tableGridCanvasRef') tableGridCanvasRef?: ElementRef<HTMLElement>;

  public isEditorFocused = false;
  public isImageResizing = false;
  private ephemeralTrailingActive = false;
  private trailingRevealTimer: any = null;
  private readonly imageResizeController: NoteImageResizeController;

  public get showTrailingHint(): boolean {
    if (this.readonly || this.sectionMode || this.isEditorFocused || !this.editor || this.editor.isDestroyed) {
      return false;
    }
    const doc = this.editor.state.doc;
    const isBlankSinglePara =
      doc.childCount === 1 &&
      doc.firstChild?.type.name === 'paragraph' &&
      doc.firstChild.content.size === 0;
    return !isBlankSinglePara;
  }

  // Shared macOS frosted-glass context menu state (used for Table row/col/cell & Block menus)
  public glassMenuData: MenuDataItem[] = [];
  private activeGlassMenuKey = '';
  private badgeWasMenuOpenOnDown = false;
  private glassMenuOpenSeq = 0;
  private glassMenuOpenTimer: any = null;

  public editor: Editor | null = null;
  public editableTitle = '';
  public isEditingTitle = false;
  public readStats: MarkdownReadStats | null = null;
  public isFullCopied = false;
  private fullCopyTimer: any = null;

  // Bubble selection toolbar state
  public bubbleVisible = false;
  public bubbleX = 0;
  public bubbleY = 0;
  public bubbleLinkOpen = false;
  public bubbleLinkValue = '';
  private isPointerSelecting = false;
  public activeMarks = {
    bold: false,
    italic: false,
    strike: false,
    code: false,
    link: false,
    headingLevel: 0,
  };

  // Notion-style Table Controls (Row/Col 3-dot handles, Axis highlight, Drag reorder & Glass Menu)
  public activeTableCtx: ActiveTableContext | null = null;
  public tableGeom: TableOverlayGeometry | null = null;
  public isTableCtrlHovered = false;
  public tableHighlightAxis: 'row' | 'col' | null = null;
  public tableMenuMode: 'row' | 'col' | 'cell' | null = null;
  public tableMenuCtx: ActiveTableContext | null = null;
  public tableDragAxis: 'row' | 'col' | null = null;
  public tableDragLinePos = 0;
  public tableDragHasValidDrop = false;
  private cleanupTableDrag: (() => void) | null = null;

  // Frosted-glass 10×10 interactive Table Grid Dimension Resizer state
  public tableGridOpen = false;
  public tableGridX = 0;
  public tableGridY = 0;
  public tableGridRows = 10;
  public tableGridCols = 10;
  public tableGridRowIndices: number[] = Array.from({ length: 10 }, (_, i) => i + 1);
  public tableGridColIndices: number[] = Array.from({ length: 10 }, (_, i) => i + 1);
  public tableGridOrigRows = 3;
  public tableGridOrigCols = 3;
  public tableGridDraftRows = 3;
  public tableGridDraftCols = 3;
  public tableGridMinRows = 2;
  public tableGridMinCols = 1;
  public tableGridHasContent = false;
  public tableGridDragging = false;
  public tableGridClamped = false;
  private tableGridOccupiedMask: boolean[][] = [];
  private tableGridTargetPos = -1;
  private cleanupTableGridDrag: (() => void) | null = null;

  public get tableGridDeltaLabel(): string {
    const dr = this.tableGridDraftRows - this.tableGridOrigRows;
    const dc = this.tableGridDraftCols - this.tableGridOrigCols;
    if (dr === 0 && dc === 0) return '';
    const parts: string[] = [];
    if (dr !== 0) parts.push(this.i18n.t('note.table.deltaRows', {delta: `${dr > 0 ? '+' : ''}${dr}`}));
    if (dc !== 0) parts.push(this.i18n.t('note.table.deltaCols', {delta: `${dc > 0 ? '+' : ''}${dc}`}));
    return parts.join(' ');
  }

  // Slash / Block picker menu state (rendered via shared macOS glass <context-menu>)
  public slashVisible = false;
  public slashOpenedByButton = false;
  public slashX = 0;
  public slashY = 0;
  public slashSelectedIndex = 0;
  public filteredSlashItems: SlashCommandItem[] = [];
  public slashMenuData: MenuDataItem[] = [];
  private slashTriggerFrom = -1;
  private slashQuery = '';

  // Persistent subtle "+" button on focused empty paragraph
  public emptyLinePlusVisible = false;
  public emptyLinePlusTop = 0;
  public emptyLinePlusLeft = 0;
  private focusedEmptyLinePos = -1;

  public get isHoveredOnFocusedEmptyLine(): boolean {
    return this.focusedEmptyLinePos >= 0 && this.hoveredBlock?.pos === this.focusedEmptyLinePos;
  }

  // Notion-style Block Inspector Overlay, Gutter Handle, Drag & Glass Block Menu state
  public hoveredBlock: HoveredBlockInfo | null = null;
  public blockOutlineTop = 0;
  public blockOutlineLeft = 0;
  public blockOutlineWidth = 0;
  public blockOutlineHeight = 0;
  public blockHandleTop = 0;
  public blockHandleLeft = 0;
  public blockGutterCompact = false;
  public isGutterHovered = false;
  public blockMenuVisible = false;
  public blockMenuTarget: HoveredBlockInfo | null = null;
  public blockDeleteConfirmOpen = false;
  public blockDeleteConfirmX = 0;
  public blockDeleteConfirmY = 0;
  public blockDeleteConfirmAnchor: GlassPopoverAnchorRect | null = null;
  public blockDeleteConfirmTitle = '';
  public blockDeleteConfirmTarget: HoveredBlockInfo | null = null;
  public isDraggingBlock = false;
  public dragSourceBlock: HoveredBlockInfo | null = null;
  public activeDropTarget: BlockDropTarget | null = null;
  public dragGhostX = 0;
  public dragGhostY = 0;
  public dragSourceOffsetY = 0;
  public dragLiveSameContainer = false;
  private typingHidden = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private hoverRafId = 0;
  private overlaySyncRafId = 0;
  private dragAutoScrollRaf = 0;
  private layoutResizeObserver: ResizeObserver | null = null;
  private pendingRemoteMarkdown: string | null = null;
  private cachedOffsetMap: { doc: unknown; md: string; map: MdPmOffsetMap } | null = null;
  private collabCursorTimer: any = null;
  private collabFlashTimers = new Set<ReturnType<typeof setTimeout>>();
  private collabFlashSeq = 0;
  private latestCollabPeers: WysiwygPeerCursor[] = [];
  private latestCollabMarkdown = '';
  public peerBlockOutlines: Array<{
    peerId: string;
    color: string;
    typing: boolean;
    flush: boolean;
    top: number;
    left: number;
    width: number;
    height: number;
    radius: string;
  }> = [];
  private observedHoverDom: HTMLElement | null = null;
  private cleanupActiveDrag: (() => void) | null = null;
  private cleanupDropFlip: (() => void) | null = null;

  // Font-size-matched custom caret (fixes WKWebView 29px line-height caret)
  public customCaretVisible = false;
  public customCaretBlinking = false;
  public customCaretLeft = 0;
  public customCaretTop = 0;
  public customCaretHeight = 20;
  private caretBlinkTimer: any = null;
  private caretRafId = 0;

  private get allSlashItems(): SlashCommandItem[] {
    return this.buildSlashItems();
  }
  private dirty = false;
  private hydrating = false;
  private isComposing = false;
  private lastEmittedMarkdown = '';
  private loadedMarkdown = '';
  private loadedNoteId?: number;
  private pendingHydrateWhileInactive = false;
  private hydrateSeq = 0;
  private hydrateTimer: any = null;
  private hydrateRafId = 0;
  private lastNoteSwitchTs = 0;
  private emitTimer: any = null;
  private tocTimer: any = null;
  private scrollRafId = 0;
  private unbindDomListeners: Array<() => void> = [];
  private searchKeyword = '';
  private searchActiveIdx = 0;

  constructor(
    protected readonly theme: ThemeService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private editorService: EditorService,
    private noteService: NoteService,
    private imagePanelManageService: ImagePanelMangeService,
    private searchPanelService: SearchPanelService,
    private activationScheduler: NoteActivationScheduler,
    private noteAssetService: NoteAssetService,
    private markdownService: MarkdownService,
    private imageLightboxService: ImageLightboxService,
    private i18n: I18nService,
  ) {
    this.blockDeleteConfirmTitle = this.i18n.t('note.block.confirm.generic');
    this.filteredSlashItems = [...this.allSlashItems];
    this.imageResizeController = new NoteImageResizeController({
      getHostElement: () => this.scrollerRef?.nativeElement || null,
      zone: this.zone,
      onActiveChange: (active) => {
        this.zone.run(() => {
          this.isImageResizing = active;
          if (!active) {
            this.scheduleOverlayGeometrySync();
          }
          this.cdr.markForCheck();
        });
      },
      onCommit: ({ rawSrc, width, height }) => {
        void this.handleImageResizeCommit(rawSrc, width, height);
      },
    });
  }

  ngAfterViewInit(): void {
    this.editableTitle = this.title || '';
    this.initEditor();
    if (this.active) {
      this.registerAsActiveRichEditor();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['title']) {
      this.editableTitle = this.title || '';
    }
    if (changes['readonly'] && this.editor) {
      this.editor.setEditable(!this.readonly);
    }

    if (changes['paneFocused'] && !this.paneFocused && this.searchKeyword) {
      this.setSearchKeyword('');
    }
    const activeChanged = Boolean(changes['active']);
    const noteChanged = Boolean(changes['noteId'] && !changes['noteId'].firstChange);
    const mdChanged = Boolean(changes['markdown'] && !changes['markdown'].firstChange);

    if (activeChanged) {
      if (this.active) {
        this.registerAsActiveRichEditor();
        if (this.searchKeyword) {
          this.setSearchKeyword(this.searchKeyword, false);
        }
      } else {
        this.unregisterAsActiveRichEditor();
        this.clearTrailingRevealAnimation();
        this.revertEphemeralTrailingIfNeeded();
        this.isEditorFocused = false;
        this.hideFloatingMenus();
        this.hideCustomCaret();
        this.cancelScheduledHydration();
        this.imageResizeController.exit(false);
        this.imageLightboxService.close(this);
      }
    }

    if (changes['wide'] && !changes['wide'].firstChange) {
      this.scheduleOverlayGeometrySync();
    }

    if (!this.editor) {
      return;
    }

    const incoming = this.markdown ?? '';

    // Never waste CPU parsing or mutating ProseMirror DOM while hidden (e.g. viewing 20MB doc or Monaco)
    if (!this.active) {
      if (noteChanged || mdChanged) {
        this.pendingHydrateWhileInactive = true;
      }
      return;
    }

    // Unified single hydration path: eliminates the previous double remark-parse + setContent on note switch
    if (noteChanged || (activeChanged && this.pendingHydrateWhileInactive)) {
      this.pendingHydrateWhileInactive = false;
      this.ephemeralTrailingActive = false;
      this.dirty = false;
      this.lastEmittedMarkdown = '';
      this.imageResizeController.exit(false);
      this.imageLightboxService.close(this);
      if (noteChanged || incoming !== this.loadedMarkdown || this.noteId !== this.loadedNoteId) {
        this.scheduleNoteSwitchHydration(incoming);
      }
      return;
    }

    if (mdChanged || (activeChanged && incoming !== this.loadedMarkdown && incoming !== this.lastEmittedMarkdown)) {
      if (incoming !== this.lastEmittedMarkdown && incoming !== this.loadedMarkdown && !this.isComposing) {
        this.hydrateMarkdownNow(incoming, false);
      }
    }
  }

  ngOnDestroy(): void {
    if (!this.sectionMode && this.dirty) {
      const markdown = this.flushPendingMarkdown();
      if (markdown !== null) this.markdownChange.emit(markdown);
    }
    this.clearTrailingRevealAnimation();
    this.revertEphemeralTrailingIfNeeded();
    this.imageResizeController.destroy();
    this.imageLightboxService.close(this);
    this.cancelScheduledHydration();
    clearTimeout(this.emitTimer);
    clearTimeout(this.tocTimer);
    clearTimeout(this.fullCopyTimer);
    if (this.scrollRafId) {
      cancelAnimationFrame(this.scrollRafId);
      this.scrollRafId = 0;
    }
    if (this.hoverRafId) {
      cancelAnimationFrame(this.hoverRafId);
      this.hoverRafId = 0;
    }
    if (this.overlaySyncRafId) {
      cancelAnimationFrame(this.overlaySyncRafId);
      this.overlaySyncRafId = 0;
    }
    this.layoutResizeObserver?.disconnect();
    this.layoutResizeObserver = null;
    this.observedHoverDom = null;
    this.cleanupTableGridDrag?.();
    this.cleanupTableGridDrag = null;
    if (this.dragAutoScrollRaf) {
      cancelAnimationFrame(this.dragAutoScrollRaf);
      this.dragAutoScrollRaf = 0;
    }
    if (this.caretRafId) {
      cancelAnimationFrame(this.caretRafId);
      this.caretRafId = 0;
    }
    clearTimeout(this.caretBlinkTimer);
    clearTimeout(this.glassMenuOpenTimer);
    this.glassMenuOpenTimer = null;
    if (this.glassCtxTrigger?.isOpen()) {
      this.glassCtxTrigger.close();
    }
    this.cleanupActiveDrag?.();
    this.cleanupActiveDrag = null;
    this.cleanupTableDrag?.();
    this.cleanupTableDrag = null;
    this.cleanupDropFlip?.();
    this.cleanupDropFlip = null;
    this.unregisterAsActiveRichEditor();
    this.clearCollabFlashTimers();
    clearTimeout(this.collabCursorTimer);
    this.collabCursorTimer = null;
    this.unbindDomListeners.forEach((fn) => fn());
    this.unbindDomListeners = [];
    this.editor?.destroy();
    this.editor = null;
  }

  private registerAsActiveRichEditor(): void {
    if (!this.readonly) {
      this.editorService.activeRichEditor = this;
    }
  }

  private unregisterAsActiveRichEditor(): void {
    if (this.editorService.activeRichEditor === this) {
      this.editorService.activeRichEditor = null;
    }
  }

  public get isDirty(): boolean {
    return this.dirty;
  }

  public get hasEditorFocus(): boolean {
    return Boolean(this.editor?.isFocused);
  }

  public focusAtCoords(clientX: number, clientY: number): void {
    const ed = this.editor;
    if (!ed || this.readonly) return;
    try {
      const hit = ed.view.posAtCoords({ left: clientX, top: clientY });
      if (hit && typeof hit.pos === 'number') {
        ed.chain().focus().setTextSelection(hit.pos).run();
        this.scheduleCustomCaretUpdate(true);
        return;
      }
    } catch {}
    ed.commands.focus();
    this.scheduleCustomCaretUpdate(true);
  }

  public focusEdge(edge: 'start' | 'end'): void {
    const ed = this.editor;
    if (!ed || this.readonly) return;
    ed.commands.focus(edge);
    this.scheduleCustomCaretUpdate(true);
  }

  public hoverAtCoords(clientX: number, clientY: number): void {
    this.typingHidden = false;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.updateHoveredBlockAt(clientX, clientY);
  }

  public clearHoverState(): void {
    if (this.hoveredBlock || this.blockMenuVisible || this.tableMenuMode || this.isGutterHovered) {
      this.zone.run(() => {
        this.hoveredBlock = null;
        this.closeGlassMenu();
        this.isGutterHovered = false;
        this.cdr.markForCheck();
      });
    }
  }

  private getEffectiveScrollerEl(): HTMLElement | null {
    const own = this.scrollerRef?.nativeElement ?? null;
    if (!this.sectionMode) {
      return own;
    }
    return (own?.closest('.preview-container, .wr-content') as HTMLElement | null) ?? own;
  }

  /**
   * Dirty-Guarded flush: returns serialized Markdown ONLY when user actually modified the AST.
   * Pure reading/scrolling returns null so original Markdown stays byte-for-byte untouched.
   */
  public flushPendingMarkdown(): string | null {
    clearTimeout(this.emitTimer);
    this.emitTimer = null;
    this.revertEphemeralTrailingIfNeeded();
    if (!this.dirty || !this.editor) {
      return null;
    }
    const md = pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode);
    this.lastEmittedMarkdown = md;
    this.loadedMarkdown = md;
    this.dirty = false;
    return md;
  }

  public applyRemoteMarkdown(nextMarkdown: string): void {
    if (!this.editor) return;
    if (this.isComposing) {
      // Queue remote updates during IME composition so Chinese/Japanese input is never disrupted or dropped
      this.pendingRemoteMarkdown = nextMarkdown;
      return;
    }
    if (nextMarkdown === this.loadedMarkdown || (!this.dirty && nextMarkdown === this.lastEmittedMarkdown)) {
      return;
    }

    const preserveEphemeralTail =
      !this.readonly &&
      this.ephemeralTrailingActive &&
      Boolean(this.editor.isFocused) &&
      isSelectionInTrailingEmptyParagraph(this.editor);

    this.hydrating = true;
    try {
      if (this.ephemeralTrailingActive) {
        this.ephemeralTrailingActive = false;
        trimTrailingEmptyParagraphs(this.editor);
      }

      let targetMd = nextMarkdown;
      let needsPushMerged = false;
      if (this.dirty) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
        const localMd = pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode);
        targetMd = threeWayMergeMarkdown(this.loadedMarkdown, localMd, nextMarkdown);
        needsPushMerged = targetMd !== nextMarkdown;
      }

      const result = applyRemoteMarkdownPatch(this.editor.view, targetMd);
      this.loadedMarkdown = targetMd;
      this.lastEmittedMarkdown = targetMd;
      this.dirty = false;
      this.cachedOffsetMap = null;
      this.latestCollabMarkdown = targetMd;

      if (preserveEphemeralTail && !this.editor.isDestroyed && this.editor.isFocused) {
        const restored = focusOrInsertEphemeralTrailingParagraph(this.editor);
        if (restored.createdEphemeral) {
          this.ephemeralTrailingActive = true;
        }
      }

      if (result.applied && result.insertedRanges.length > 0) {
        this.flashCollabRemoteInserts(result.insertedRanges);
      }
      if (this.latestCollabPeers.length > 0) {
        this.dispatchCollabPeersToPm(this.latestCollabPeers, targetMd);
      }
      if (!this.sectionMode) {
        this.readStats = computeReadStats(targetMd);
        this.scheduleTocEmit();
      }
      this.updateFocusedEmptyLinePlus();
      this.scheduleCustomCaretUpdate(false);
      this.scheduleOverlayGeometrySync();
      this.cdr.markForCheck();

      if (needsPushMerged) {
        const mergedSnapshot = targetMd;
        queueMicrotask(() => {
          if (!this.editor || this.isComposing) return;
          const latestMd = this.dirty
            ? pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode)
            : mergedSnapshot;
          this.loadedMarkdown = latestMd;
          this.lastEmittedMarkdown = latestMd;
          this.latestCollabMarkdown = latestMd;
          this.dirty = false;
          this.zone.run(() => {
            if (!this.sectionMode) {
              this.readStats = computeReadStats(latestMd);
            }
            this.markdownChange.emit(latestMd);
            this.cdr.markForCheck();
          });
        });
      }
    } finally {
      this.hydrating = false;
    }
  }

  public setCollabPeers(peers: WysiwygPeerCursor[], markdown: string): void {
    this.latestCollabPeers = peers;
    this.latestCollabMarkdown = markdown || this.loadedMarkdown || '';
    if (!this.editor) return;
    this.dispatchCollabPeersToPm(peers, this.latestCollabMarkdown);
  }

  public revealCollabPeerOffset(mdOffset: number): void {
    const ed = this.editor;
    if (!ed) return;
    const md = this.latestCollabMarkdown || this.loadedMarkdown || '';
    const map = this.getOrBuildOffsetMap(md);
    const pmPos = mdOffsetToPmPos(ed.state.doc, map, mdOffset);
    try {
      const coords = ed.view.coordsAtPos(pmPos);
      const scroller = this.getEffectiveScrollerEl();
      if (scroller && coords) {
        const sr = scroller.getBoundingClientRect();
        const targetTop = scroller.scrollTop + (coords.top - sr.top) - sr.height * 0.36;
        scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    } catch {}
  }

  private dispatchCollabPeersToPm(peers: WysiwygPeerCursor[], markdown: string): void {
    const ed = this.editor;
    if (!ed) return;
    try {
      const tr = ed.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, {
        peers,
        markdown,
      });
      ed.view.dispatch(tr);
    } catch {}
    this.scheduleOverlayGeometrySync();
  }

  public trackPeerOutline(_index: number, item: { peerId: string }): string {
    return item.peerId;
  }

  private syncPeerBlockOutlines(pageEl: HTMLElement): boolean {
    const ed = this.editor;
    if (!ed || this.latestCollabPeers.length === 0) {
      if (this.peerBlockOutlines.length > 0) {
        this.peerBlockOutlines = [];
        return true;
      }
      return false;
    }

    const pageRect = pageEl.getBoundingClientRect();
    const md = this.latestCollabMarkdown || this.loadedMarkdown || '';
    const map = this.getOrBuildOffsetMap(md);
    const next: typeof this.peerBlockOutlines = [];

    for (const peer of this.latestCollabPeers) {
      const pmPos = mdOffsetToPmPos(ed.state.doc, map, peer.headOffset);
      const info = resolveBlockInfoAtPos(ed.view, pmPos);
      if (!info || !info.dom.isConnected) continue;

      const vis = getBlockVisualRect(info);
      if (vis.right <= vis.left || vis.bottom <= vis.top) continue;

      let padLeft = 0;
      let padRight = 0;
      let padTop = 0;
      let padBottom = 0;
      if (!info.flushFrame) {
        padLeft = 14;
        if (info.nodeType === 'listItem') {
          padLeft = info.parentType === 'orderedList' ? 36 : 30;
        } else if (info.nodeType === 'taskItem') {
          padLeft = 12;
        }
        padRight = 14;
        padTop = info.nodeType === 'horizontalRule' ? 10 : 6;
        padBottom = info.nodeType === 'horizontalRule' ? 10 : 6;
      }

      const top = Math.round(vis.top - pageRect.top - padTop);
      const left = Math.round(vis.left - pageRect.left - padLeft);
      const right = Math.round(vis.right - pageRect.left + padRight);
      const bottom = Math.round(vis.bottom - pageRect.top + padBottom);
      const width = Math.max(8, right - left);
      const height = Math.max(8, bottom - top);

      let radius = info.frameRadius || '8px';
      if (info.flushFrame) {
        const cr = getComputedStyle(info.dom).borderRadius;
        if (cr && cr !== '0px') radius = cr;
      }

      next.push({
        peerId: peer.peerId,
        color: peer.color || '#34D399',
        typing: peer.status === 'typing',
        flush: info.flushFrame,
        top,
        left,
        width,
        height,
        radius,
      });
    }

    clampCollabCaretTags(ed.view.dom, this.getEffectiveScrollerEl());

    const prev = this.peerBlockOutlines;
    let changed = prev.length !== next.length;
    if (!changed) {
      for (let i = 0; i < next.length; i++) {
        const a = prev[i];
        const b = next[i];
        if (
          a.peerId !== b.peerId ||
          a.color !== b.color ||
          a.typing !== b.typing ||
          a.flush !== b.flush ||
          a.top !== b.top ||
          a.left !== b.left ||
          a.width !== b.width ||
          a.height !== b.height ||
          a.radius !== b.radius
        ) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      this.peerBlockOutlines = next;
    }
    return changed;
  }

  private flashCollabRemoteInserts(ranges: Array<{ from: number; to: number }>): void {
    const ed = this.editor;
    if (!ed || ranges.length === 0) return;
    const entries = ranges.map((r) => ({
      id: `fl-${++this.collabFlashSeq}`,
      from: r.from,
      to: r.to,
    }));
    const ids = entries.map((e) => e.id);
    try {
      ed.view.dispatch(ed.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { addFlashes: entries }));
    } catch {
      return;
    }
    const fadeTimer = setTimeout(() => {
      this.collabFlashTimers.delete(fadeTimer);
      if (!this.editor) return;
      try {
        this.editor.view.dispatch(
          this.editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { fadeFlashIds: ids }),
        );
      } catch {}
    }, 1900);
    const clearTimer = setTimeout(() => {
      this.collabFlashTimers.delete(clearTimer);
      if (!this.editor) return;
      try {
        this.editor.view.dispatch(
          this.editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { removeFlashIds: ids }),
        );
      } catch {}
    }, 2800);
    this.collabFlashTimers.add(fadeTimer);
    this.collabFlashTimers.add(clearTimer);
  }

  private clearCollabFlashTimers(): void {
    for (const t of this.collabFlashTimers) {
      clearTimeout(t);
    }
    this.collabFlashTimers.clear();
  }

  private getOrBuildOffsetMap(overrideMd?: string): MdPmOffsetMap {
    const ed = this.editor!;
    const doc = ed.state.doc;
    const md =
      overrideMd !== undefined
        ? overrideMd
        : this.dirty
          ? pmJsonToMarkdown(ed.getJSON() as PmJsonNode)
          : this.loadedMarkdown;
    if (this.cachedOffsetMap && this.cachedOffsetMap.doc === doc && this.cachedOffsetMap.md === md) {
      return this.cachedOffsetMap.map;
    }
    const map = buildMdPmOffsetMap(doc, md);
    this.cachedOffsetMap = { doc, md, map };
    return map;
  }

  private scheduleCollabCursorEmit(status: 'typing' | 'viewing'): void {
    if (this.sectionMode || this.readonly || !this.editor || this.hydrating) return;
    clearTimeout(this.collabCursorTimer);
    this.collabCursorTimer = setTimeout(() => {
      this.collabCursorTimer = null;
      const ed = this.editor;
      if (!ed || this.hydrating || this.isComposing) return;
      const sel = ed.state.selection;
      const map = this.getOrBuildOffsetMap();
      const headOffset = pmPosToMdOffset(map, sel.head);
      const anchorOffset = pmPosToMdOffset(map, sel.anchor);
      this.collabCursorChange.emit({ headOffset, anchorOffset, status });
    }, status === 'typing' ? 40 : 75);
  }

  public jumpToHeadingIndex(headingIdx: number): void {
    const host = this.editorHostRef?.nativeElement;
    if (!host) return;
    const headings = host.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const target = headings[headingIdx] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  public setSearchKeyword(keyword: string, resetIndex = false): number {
    this.searchKeyword = (keyword || '').trim();
    if (resetIndex) {
      this.searchActiveIdx = 0;
    }

    if (!this.editor) {
      return 0;
    }
    const tr = this.editor.view.state.tr.setMeta(SEARCH_HIGHLIGHT_KEY, {
      keyword: this.searchKeyword,
      activeIndex: this.searchActiveIdx,
    });
    this.editor.view.dispatch(tr);
    const pluginState = SEARCH_HIGHLIGHT_KEY.getState(this.editor.view.state);
    const count = pluginState?.ranges.length ?? 0;
    if (!this.paneFocused) return count;
    this.searchPanelService.findKeywordMarkCount = count;
    if (count === 0) {
      this.searchPanelService.currentMatchIndex = 0;
    } else {
      this.searchActiveIdx = ((this.searchActiveIdx % count) + count) % count;
      this.searchPanelService.currentMatchIndex = this.searchActiveIdx;
      if (resetIndex) {
        this.scrollActiveSearchHitIntoView();
      }
    }
    return count;
  }

  public stepSearchMatch(delta: number): void {
    if (!this.editor) return;
    const pluginState = SEARCH_HIGHLIGHT_KEY.getState(this.editor.view.state);
    const total = pluginState?.ranges.length ?? 0;
    if (total === 0) return;
    this.searchActiveIdx = ((this.searchActiveIdx + delta) % total + total) % total;
    const tr = this.editor.view.state.tr.setMeta(SEARCH_HIGHLIGHT_KEY, {
      keyword: this.searchKeyword,
      activeIndex: this.searchActiveIdx,
    });
    this.editor.view.dispatch(tr);
    this.searchPanelService.currentMatchIndex = this.searchActiveIdx;
    this.scrollActiveSearchHitIntoView();
  }

  public jumpToSearchIndex(index: number): void {
    if (!this.editor) return;
    const pluginState = SEARCH_HIGHLIGHT_KEY.getState(this.editor.view.state);
    const total = pluginState?.ranges.length ?? 0;
    if (total === 0) return;
    this.searchActiveIdx = ((index % total) + total) % total;
    const tr = this.editor.view.state.tr.setMeta(SEARCH_HIGHLIGHT_KEY, {
      keyword: this.searchKeyword,
      activeIndex: this.searchActiveIdx,
    });
    this.editor.view.dispatch(tr);
    this.scrollActiveSearchHitIntoView();
  }

  private scrollActiveSearchHitIntoView(): void {
    requestAnimationFrame(() => {
      const activeHit = this.editorHostRef?.nativeElement.querySelector('.rc-wysiwyg-hit.is-active') as HTMLElement | null;
      activeHit?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // ==================== RichEditorCommandTarget (driven by left floating typography orb) ====================

  public focus(): void {
    this.editor?.commands.focus();
  }

  public insertText(content: string): void {
    this.editor?.chain().focus().insertContent(content).run();
  }

  public toggleHeading(level: number): void {
    const lv = Math.min(6, Math.max(1, level)) as 1 | 2 | 3 | 4 | 5 | 6;
    this.editor?.chain().focus().toggleHeading({ level: lv }).run();
  }

  public toggleBold(): void {
    this.editor?.chain().focus().toggleBold().run();
  }

  public toggleItalic(): void {
    this.editor?.chain().focus().toggleItalic().run();
  }

  public toggleStrike(): void {
    this.editor?.chain().focus().toggleStrike().run();
  }

  public toggleCode(): void {
    this.editor?.chain().focus().toggleCode().run();
  }

  public insertLink(title = '', url = ''): void {
    if (!this.editor) return;
    if (url) {
      const { empty } = this.editor.state.selection;
      if (empty) {
        const label = title || url;
        this.editor.chain().focus().insertContent({
          type: 'text',
          text: label,
          marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
        }).run();
      } else {
        this.editor.chain().focus().setLink({ href: url, target: '_blank' }).run();
      }
      return;
    }
    this.openBubbleLinkEditor();
  }

  public insertTable(): void {
    this.editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }

  public insertImage(src: string, alt = ''): void {
    if (!this.editor || !src) return;
    this.ephemeralTrailingActive = false;
    this.editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'paragraph',
          content: [{ type: 'racoonImage', attrs: { src, alt: alt || 'image', title: null } }],
        },
        { type: 'paragraph' },
      ])
      .run();
  }

  public insertImageFiles(files: FileItem[]): void {
    if (!this.editor || !files.length) return;
    const nodes: Array<Record<string, unknown>> = files
      .filter((f) => Boolean(f.hash))
      .map((f) => ({
        type: 'paragraph',
        content: [
          {
            type: 'racoonImage',
            attrs: { src: f.hash, alt: f.name || 'image', title: null },
          },
        ],
      }));
    if (nodes.length > 0) {
      this.ephemeralTrailingActive = false;
      // Leave a ready-to-type trailing paragraph right below the inserted image(s)
      nodes.push({ type: 'paragraph' });
      this.editor.chain().focus().insertContent(nodes).run();
    }
  }

  public onLightboxOpenChange(open: boolean): void {
    this.noteService.setLightboxOpen(open);
    this.cdr.markForCheck();
  }

  public openImageLightbox(clickedImg: HTMLImageElement): void {
    this.imageResizeController.exit(false);
    if (!clickedImg?.src) return;
    const hostEl = this.editorHostRef?.nativeElement;
    const allImgs = hostEl
      ? Array.from(hostEl.querySelectorAll<HTMLImageElement>('img.rc-pm-img')).filter((img) => Boolean(img.src))
      : [];
    const images: LightboxImageItem[] =
      allImgs.length > 0
        ? allImgs.map((img) => ({
            src: img.src,
            alt: img.alt || '',
            naturalWidth: img.naturalWidth || 1200,
            naturalHeight: img.naturalHeight || 800,
          }))
        : [
            {
              src: clickedImg.src,
              alt: clickedImg.alt || '',
              naturalWidth: clickedImg.naturalWidth || 1200,
              naturalHeight: clickedImg.naturalHeight || 800,
            },
          ];
    let idx = allImgs.indexOf(clickedImg);
    if (idx < 0) {
      idx = images.findIndex((item) => item.src === clickedImg.src);
    }
    const toRect = (el: HTMLImageElement | undefined) => {
      if (!el || !el.isConnected) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    };
    this.imageLightboxService.open(images, Math.max(0, idx), {
      owner: this,
      singleImageHint: this.i18n.t('note.doc.singleImgHint'),
      sourceRect: toRect(clickedImg),
      getSourceRect: (i) => toRect(allImgs[i] || (i === 0 ? clickedImg : undefined)),
      onOpenChange: (open) => this.onLightboxOpenChange(open),
    });
  }

  private async handleImageResizeCommit(rawSrc: string, width: number, height: number): Promise<void> {
    if (this.noteId === undefined || !rawSrc) {
      return;
    }
    try {
      const savedHash = await this.noteAssetService.saveImageConfig(this.noteId, rawSrc, width, height);
      if (savedHash) {
        this.markdownService.updateImageConfigInMemory(this.noteId, savedHash, width, height);
      }
    } catch {
    }
  }

  public onTrailingHintClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.focusOrCreateTrailingLine();
  }

  private focusOrCreateTrailingLine(): void {
    if (this.readonly || !this.editor || this.editor.isDestroyed) return;
    const res = focusOrInsertEphemeralTrailingParagraph(this.editor);
    if (res.focused) {
      if (res.createdEphemeral) {
        this.ephemeralTrailingActive = true;
      }
      this.triggerTrailingRevealAnimation();
      this.zone.run(() => {
        this.isEditorFocused = true;
        this.cdr.markForCheck();
      });
      this.scheduleCustomCaretUpdate(true);
      this.updateFocusedEmptyLinePlus();
    }
  }

  private triggerTrailingRevealAnimation(): void {
    if (!this.editor || this.editor.isDestroyed) return;
    clearTimeout(this.trailingRevealTimer);
    const pmEl = this.editor.view.dom;
    pmEl.classList.remove('is-trailing-reveal');
    void pmEl.offsetWidth;
    pmEl.classList.add('is-trailing-reveal');
    this.trailingRevealTimer = setTimeout(() => {
      this.trailingRevealTimer = null;
      if (!this.editor?.isDestroyed) {
        this.editor?.view.dom.classList.remove('is-trailing-reveal');
      }
    }, 520);
  }

  private clearTrailingRevealAnimation(): void {
    clearTimeout(this.trailingRevealTimer);
    this.trailingRevealTimer = null;
    if (!this.editor?.isDestroyed) {
      this.editor?.view.dom.classList.remove('is-trailing-reveal');
    }
  }

  private revertEphemeralTrailingIfNeeded(): void {
    if (!this.ephemeralTrailingActive || !this.editor || this.editor.isDestroyed) {
      this.ephemeralTrailingActive = false;
      return;
    }
    this.ephemeralTrailingActive = false;
    revertEphemeralTrailingParagraphIfEmpty(this.editor);
  }

  private cleanupTrailingEmptyParagraphsOnBlur(): void {
    this.ephemeralTrailingActive = false;
    if (this.readonly || this.sectionMode || !this.editor || this.editor.isDestroyed) return;
    const trimmed = trimTrailingEmptyParagraphs(this.editor);
    if (!trimmed) return;
    this.hoveredBlock = null;
    const cleanMd = pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode);
    if (cleanMd === this.loadedMarkdown && cleanMd === this.lastEmittedMarkdown) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
      this.dirty = false;
    } else if (cleanMd !== this.lastEmittedMarkdown) {
      this.dirty = true;
      this.scheduleMarkdownEmit();
    }
  }

  public formatReadStats(stats: MarkdownReadStats): string {
    const raw = (stats.countLabel || '').trim();
    const approx = /^[约約~]/.test(raw);
    const count = raw.replace(/^[约約~]\s*/, '').replace(/\s*(字|words?)$/i, '').trim();
    return this.i18n.t(approx ? 'note.doc.readStatsApprox' : 'note.doc.readStats', {
      count,
      minutes: stats.readMinutes,
    });
  }

  // ==================== Core TipTap Lifecycle ====================

  private initEditor(): void {
    const host = this.editorHostRef?.nativeElement;
    if (!host) return;

    const initialMd = this.markdown ?? '';
    const cachedInitial = this.sectionMode
      ? { doc: markdownToPmJson(initialMd), toc: [] as MarkdownTocItem[], stats: null as MarkdownReadStats | null }
      : getOrBuildCachedAst(this.noteId, initialMd);
    const initialDoc = cachedInitial.doc;
    this.loadedMarkdown = initialMd;
    this.loadedNoteId = this.noteId;
    this.lastEmittedMarkdown = initialMd;
    this.dirty = false;

    this.zone.runOutsideAngular(() => {
      this.editor = new Editor({
        element: host,
        editable: !this.readonly,
        content: initialDoc,
        extensions: createRacoonTipTapExtensions({
          placeholder: this.sectionMode
            ? this.i18n.t('note.doc.sectionPlaceholder')
            : this.i18n.t('note.doc.emptyPlaceholder'),
          imageHandlers: {
            resolveImageSync: (src) => this.noteAssetService.resolveImageSync(src, this.noteId),
            resolveImage: (src) =>
              this.noteAssetService.resolveImageAsync(
                src,
                this.noteId,
                this.activationScheduler.activeToken?.signal,
              ),
            zoomTrigger: 'button',
            enableResize: true,
            onImageClick: (src, alt, imgEl) => {
              this.zone.run(() => {
                this.openImageLightbox(imgEl);
                this.imageClick.emit({ src, alt, url: imgEl.src || src });
              });
            },
            onImageResizeStart: (src, _imgEl, wrapEl) => {
              if (this.readonly) return;
              this.imageResizeController.enter(wrapEl, src);
            },
            onImageSelect: (pos) => {
              if (!this.editor || this.editor.isDestroyed || pos < 0) return;
              const scroller = this.getEffectiveScrollerEl();
              const savedTop = scroller ? scroller.scrollTop : null;
              const savedLeft = scroller ? scroller.scrollLeft : null;
              const restoreScroll = () => {
                if (!scroller || savedTop === null) return;
                if (scroller.scrollTop !== savedTop) scroller.scrollTop = savedTop;
                if (savedLeft !== null && scroller.scrollLeft !== savedLeft) scroller.scrollLeft = savedLeft;
              };
              try {
                const { state, view } = this.editor;
                const safePos = Math.max(0, Math.min(pos, state.doc.content.size - 1));
                if (state.selection instanceof NodeSelection && state.selection.from === safePos && view.hasFocus()) {
                  return;
                }
                const tr = state.tr.setSelection(NodeSelection.create(state.doc, safePos));
                view.dispatch(tr);
                view.focus();
                restoreScroll();
                Promise.resolve().then(restoreScroll);
                requestAnimationFrame(restoreScroll);
              } catch {}
            },
          },
        }),
        editorProps: {
          handleKeyDown: (_view, event) => this.handleEditorKeyDown(event),
          handleClick: (_view, _pos, event) => this.handleEditorClick(event),
          handlePaste: (_view, event) => this.handleEditorPaste(event),
          handleDrop: (_view, event) => this.handleEditorDrop(event),
        },
        onFocus: () => {
          this.registerAsActiveRichEditor();
          if (!this.isEditorFocused) {
            this.zone.run(() => {
              this.isEditorFocused = true;
              this.cdr.markForCheck();
            });
          }
          this.scheduleCustomCaretUpdate(true);
          this.updateFocusedEmptyLinePlus();
        },
        onBlur: ({ event }) => {
          this.hideCustomCaret();
          this.isPointerSelecting = false;
          const related = event?.relatedTarget as HTMLElement | null;
          const keepTrailingForMenu = Boolean(related?.closest('.rc-slash-menu, .rc-empty-line-add, .rc-bubble-bar'));
          if (!keepTrailingForMenu) {
            this.clearTrailingRevealAnimation();
            this.cleanupTrailingEmptyParagraphsOnBlur();
          }
          if (this.isEditorFocused) {
            this.zone.run(() => {
              this.isEditorFocused = false;
              this.cdr.markForCheck();
            });
          }
          if (!this.bubbleLinkOpen && !related?.closest('.rc-bubble-bar') && this.bubbleVisible) {
            this.zone.run(() => {
              this.bubbleVisible = false;
              this.cdr.markForCheck();
            });
          }
          if (!related?.closest('.rc-slash-menu, .rc-empty-line-add')) {
            if (this.emptyLinePlusVisible || this.slashVisible) {
              this.zone.run(() => {
                this.emptyLinePlusVisible = false;
                this.focusedEmptyLinePos = -1;
                this.slashVisible = false;
                this.slashOpenedByButton = false;
                this.cdr.markForCheck();
              });
            }
          }
        },
        onUpdate: ({ transaction }) => {
          if (this.hydrating || !transaction.docChanged || transaction.getMeta(WYSIWYG_REMOTE_PATCH_META)) return;
          const ephemeralMeta = transaction.getMeta(EPHEMERAL_TRAILING_PARAGRAPH_META);
          if (ephemeralMeta) {
            if (ephemeralMeta === 'insert') {
              this.ephemeralTrailingActive = true;
            }
            this.updateFocusedEmptyLinePlus();
            this.scheduleCustomCaretUpdate(true);
            this.scheduleOverlayGeometrySync();
            this.zone.run(() => this.cdr.markForCheck());
            return;
          }
          if (this.ephemeralTrailingActive) {
            this.ephemeralTrailingActive = false;
          }
          this.clearTrailingRevealAnimation();
          this.dirty = true;
          this.cachedOffsetMap = null;
          this.updateSlashMenuState();
          this.updateFocusedEmptyLinePlus();
          if (this.bubbleVisible) {
            this.updateFloatingToolbars();
          }
          this.scheduleCustomCaretUpdate(true);
          this.syncTableControlsFromSelection();
          this.scheduleOverlayGeometrySync();
          if (!this.isComposing) {
            this.scheduleMarkdownEmit();
            this.scheduleCollabCursorEmit('typing');
          }
          if (!this.sectionMode) {
            this.scheduleTocEmit();
          }
        },
        onSelectionUpdate: () => {
          if (this.ephemeralTrailingActive && !isSelectionInTrailingEmptyParagraph(this.editor)) {
            this.revertEphemeralTrailingIfNeeded();
          }
          this.updateFloatingToolbars();
          this.updateSlashMenuState();
          this.updateFocusedEmptyLinePlus();
          this.scheduleCustomCaretUpdate(true);
          this.syncTableControlsFromSelection();
          this.scheduleOverlayGeometrySync();
          const inEphemeralTail =
            this.ephemeralTrailingActive && isSelectionInTrailingEmptyParagraph(this.editor);
          if (!this.hydrating && this.editor?.isFocused && !inEphemeralTail) {
            this.scheduleCollabCursorEmit('viewing');
          }
        },
      });

      const pmDom = this.editor.view.dom;
      const onCompStart = () => {
        this.isComposing = true;
        this.hideCustomCaret();
        if (this.bubbleVisible && !this.bubbleLinkOpen) {
          this.zone.run(() => {
            this.bubbleVisible = false;
            this.cdr.markForCheck();
          });
        }
      };
      const onCompUpdate = () => {
        this.scheduleOverlayGeometrySync();
      };
      const onCompEnd = () => {
        this.isComposing = false;
        this.scheduleCustomCaretUpdate(true);
        this.scheduleOverlayGeometrySync();
        if (this.pendingRemoteMarkdown !== null) {
          const queued = this.pendingRemoteMarkdown;
          this.pendingRemoteMarkdown = null;
          if (this.dirty && this.editor) {
            const localMd = pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode);
            const merged = threeWayMergeMarkdown(this.loadedMarkdown, localMd, queued);
            this.applyRemoteMarkdown(merged);
            this.dirty = false;
            this.zone.run(() => {
              this.markdownChange.emit(merged);
              this.cdr.markForCheck();
            });
            this.scheduleCollabCursorEmit('typing');
          } else {
            this.applyRemoteMarkdown(queued);
          }
          return;
        }
        if (this.dirty) {
          this.scheduleMarkdownEmit();
          this.scheduleCollabCursorEmit('typing');
        }
      };
      const onMediaLoad = (ev: Event) => {
        const target = ev.target as HTMLElement | null;
        if (target && target.tagName === 'IMG') {
          this.scheduleOverlayGeometrySync();
        }
      };
      const onPmMouseDown = (ev: MouseEvent) => {
        if (ev.button !== 0 || this.readonly) return;
        this.isPointerSelecting = true;
        if (this.bubbleVisible && !this.bubbleLinkOpen) {
          this.zone.run(() => {
            this.bubbleVisible = false;
            this.cdr.markForCheck();
          });
        }
      };
      const onWinMouseUp = () => {
        if (!this.isPointerSelecting) return;
        this.isPointerSelecting = false;
        requestAnimationFrame(() => this.updateFloatingToolbars());
      };
      const onWinMouseDownOutside = (ev: MouseEvent) => {
        const target = ev.target as HTMLElement | null;
        if (this.slashVisible && !target?.closest('.rc-slash-menu, .rc-empty-line-add, .rc-blk-add')) {
          this.zone.run(() => {
            this.slashVisible = false;
            this.slashOpenedByButton = false;
            this.cdr.markForCheck();
          });
        }
        if (this.tableGridOpen && !this.tableGridDragging && !target?.closest('.rc-tbl-grid-popover, .rc-tbl-grid-btn')) {
          this.zone.run(() => this.closeTableGridPopover());
        }
      };
      const onWinResize = () => {
        if (this.customCaretVisible) {
          this.scheduleCustomCaretUpdate(false);
        }
        this.scheduleOverlayGeometrySync();
      };
      const onInnerScroll = () => {
        if (this.customCaretVisible) {
          this.scheduleCustomCaretUpdate(false);
        }
        this.scheduleOverlayGeometrySync();
      };
      const onContextMenu = (ev: MouseEvent) => {
        if (this.readonly || !this.editor) return;
        const target = ev.target as HTMLElement | null;
        if (!target?.closest('td, th')) return;
        const ctx = resolveTableContextAt(this.editor.view, ev.clientX, ev.clientY);
        const pageElNow = this.pageRef?.nativeElement;
        if (!ctx || !pageElNow) return;
        ev.preventDefault();
        ev.stopPropagation();
        const geom = computeTableOverlayGeometry(ctx, pageElNow);
        this.zone.run(() => {
          this.activeTableCtx = ctx;
          this.tableGeom = geom;
          this.openTableMenuAt('cell', ctx, ev.clientX, ev.clientY, { sourceEvent: ev });
        });
      };
      pmDom.addEventListener('compositionstart', onCompStart);
      pmDom.addEventListener('compositionupdate', onCompUpdate);
      pmDom.addEventListener('compositionend', onCompEnd);
      pmDom.addEventListener('load', onMediaLoad, true);
      pmDom.addEventListener('mousedown', onPmMouseDown);
      pmDom.addEventListener('scroll', onInnerScroll, { capture: true, passive: true });
      pmDom.addEventListener('contextmenu', onContextMenu);
      window.addEventListener('mouseup', onWinMouseUp, { passive: true });
      window.addEventListener('mousedown', onWinMouseDownOutside, { passive: true });
      window.addEventListener('resize', onWinResize, { passive: true });
      this.unbindDomListeners.push(() => {
        pmDom.removeEventListener('compositionstart', onCompStart);
        pmDom.removeEventListener('compositionupdate', onCompUpdate);
        pmDom.removeEventListener('compositionend', onCompEnd);
        pmDom.removeEventListener('load', onMediaLoad, true);
        pmDom.removeEventListener('mousedown', onPmMouseDown);
        pmDom.removeEventListener('scroll', onInnerScroll, true);
        pmDom.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('mouseup', onWinMouseUp);
        window.removeEventListener('mousedown', onWinMouseDownOutside);
        window.removeEventListener('resize', onWinResize);
      });

      const pageElForResize = this.pageRef?.nativeElement;
      if (pageElForResize && typeof ResizeObserver !== 'undefined') {
        this.layoutResizeObserver = new ResizeObserver(() => {
          this.scheduleOverlayGeometrySync();
        });
        this.layoutResizeObserver.observe(pageElForResize);
      }

      const scroller = this.getEffectiveScrollerEl();
      if (scroller) {
        const onScroll = () => {
          if (this.scrollRafId) return;
          this.scrollRafId = requestAnimationFrame(() => {
            this.scrollRafId = 0;
            this.updateFloatingToolbars();
            if (this.blockMenuVisible || this.tableMenuMode || this.glassCtxTrigger?.isOpen() || this.slashVisible || this.tableGridOpen || this.blockDeleteConfirmOpen) {
              this.zone.run(() => {
                this.closeGlassMenu();
                this.closeTableGridPopover();
                this.closeBlockDeleteConfirm();
                this.slashVisible = false;
                this.slashOpenedByButton = false;
                this.cdr.markForCheck();
              });
            }
            if (this.activeTableCtx) {
              this.refreshActiveTableGeometry();
            }
            if (!this.sectionMode) {
              const scrollTop = Math.max(0, scroller.scrollTop);
              const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
              this.scrollStateChange.emit({ scrollTop, maxScroll });
            }
          });
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        this.unbindDomListeners.push(() => scroller.removeEventListener('scroll', onScroll));
      }

      const pageEl = this.pageRef?.nativeElement;
      const hoverHost = this.sectionMode ? (scroller || pageEl) : pageEl;
      if (pageEl && hoverHost) {
        const onPageMouseMove = (ev: MouseEvent) => {
          if (this.readonly || this.isDraggingBlock || this.blockMenuVisible || this.tableDragAxis || this.tableMenuMode) return;
          const evTarget = ev.target as HTMLElement | null;
          if (evTarget?.closest('.rc-tbl-handle, .rc-blk-gutter, .rc-blk-badge')) {
            if (this.hoverRafId) {
              cancelAnimationFrame(this.hoverRafId);
              this.hoverRafId = 0;
            }
            return;
          }
          if (this.sectionMode) {
            const pr = pageEl.getBoundingClientRect();
            if (ev.clientY < pr.top - 10 || ev.clientY > pr.bottom + 10) {
              if ((this.hoveredBlock && !this.isGutterHovered) || (this.activeTableCtx && !this.isTableCtrlHovered)) {
                this.zone.run(() => {
                  if (!this.isGutterHovered) this.hoveredBlock = null;
                  if (!this.isTableCtrlHovered) {
                    const selTbl = this.editor ? resolveTableContextFromSelection(this.editor.view) : null;
                    this.activeTableCtx = selTbl;
                    this.tableGeom = selTbl ? computeTableOverlayGeometry(selTbl, pageEl) : null;
                  }
                  this.cdr.markForCheck();
                });
              }
              return;
            }
          }
          if (this.typingHidden) {
            if (Math.hypot(ev.clientX - this.lastPointerX, ev.clientY - this.lastPointerY) < 4) {
              return;
            }
            this.typingHidden = false;
          }
          this.lastPointerX = ev.clientX;
          this.lastPointerY = ev.clientY;
          if (this.isGutterHovered || this.isTableCtrlHovered) return;
          if (this.hoverRafId) return;
          this.hoverRafId = requestAnimationFrame(() => {
            this.hoverRafId = 0;
            this.updateHoveredBlockAt(this.lastPointerX, this.lastPointerY);
          });
        };
        const onPageMouseLeave = () => {
          if (this.isDraggingBlock || this.blockMenuVisible || this.isGutterHovered || this.isTableCtrlHovered || this.tableMenuMode || this.tableDragAxis) return;
          if (this.hoveredBlock || this.activeTableCtx) {
            this.zone.run(() => {
              this.hoveredBlock = null;
              const selTbl = this.editor ? resolveTableContextFromSelection(this.editor.view) : null;
              this.activeTableCtx = selTbl;
              this.tableGeom = selTbl ? computeTableOverlayGeometry(selTbl, pageEl) : null;
              this.cdr.markForCheck();
            });
          }
        };
        hoverHost.addEventListener('mousemove', onPageMouseMove, { passive: true });
        hoverHost.addEventListener('mouseleave', onPageMouseLeave);
        this.unbindDomListeners.push(() => {
          hoverHost.removeEventListener('mousemove', onPageMouseMove);
          hoverHost.removeEventListener('mouseleave', onPageMouseLeave);
        });
      }
    });

    if (!this.sectionMode) {
      this.readStats = cachedInitial.stats;
      this.tocChange.emit(cachedInitial.toc);
      this.cdr.markForCheck();
    }
  }

  private cancelScheduledHydration(): void {
    this.hydrateSeq++;
    if (this.hydrateTimer) {
      clearTimeout(this.hydrateTimer);
      this.hydrateTimer = null;
    }
    if (this.hydrateRafId) {
      cancelAnimationFrame(this.hydrateRafId);
      this.hydrateRafId = 0;
    }
  }

  /**
   * Paint-first note switching:
   * 1) Immediately clears transient overlays/caret and paints the clicked sidebar row + new title on frame 0.
   * 2) Normal click: hydrates ProseMirror on the very next animation frame (~8ms; <2ms on LRU AST cache hit).
   * 3) Rapid machine-gun clicking (<130ms apart): coalesces intermediate notes via a 55ms settle window so
   *    intermediate remark-parse / ProseMirror.setContent / lowlight work is 100% skipped.
   */
  /**
   * 同步同一帧提交标题、元信息与 ProseMirror 正文，彻底消除“新笔记标题先渲染出来，下方仍残留上一篇图片/正文，
   * 随后突然被替换”的割裂暂存感。
   * 连续高频点切（<140ms）已在 ContentComponent.updateRouterInit 中通过 NoteActivationScheduler.waitUntilSettled(75ms)
   * 完成统一防抖合并；进入此处时该笔记已是稳定目标，直接同帧落地即可。
   */
  private scheduleNoteSwitchHydration(md: string): void {
    this.cancelScheduledHydration();
    const now = performance.now();
    this.lastNoteSwitchTs = now;

    this.hideFloatingMenus();
    this.hideCustomCaret();
    this.pendingRemoteMarkdown = null;
    this.cachedOffsetMap = null;
    this.latestCollabPeers = [];
    this.peerBlockOutlines = [];
    this.clearCollabFlashTimers();
    if (this.editor) {
      try {
        this.editor.view.dispatch(this.editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { clearAll: true }));
      } catch {}
    }
    if (this.scrollerRef?.nativeElement) {
      this.scrollerRef.nativeElement.scrollTop = 0;
    }

    if (!this.editor || !this.active) {
      return;
    }
    this.hydrateMarkdownNow(md, true, true);
  }

  private hydrateMarkdownNow(md: string, clearDirty = true, deferParentOutputs = false): void {
    if (!this.editor) return;
    this.hydrating = true;
    const t0 = performance.now();
    try {
      const parsed = this.sectionMode
        ? { doc: markdownToPmJson(md), toc: [] as MarkdownTocItem[], stats: null as MarkdownReadStats | null }
        : getOrBuildCachedAst(this.noteId, md);
      const tAst = performance.now();
      this.zone.runOutsideAngular(() => {
        this.editor?.commands.setContent(parsed.doc, false);
      });
      const tPm = performance.now();
      if (!this.sectionMode) {
        this.activationScheduler.addTraceSpan('wysAst', tAst - t0);
        this.activationScheduler.addTraceSpan('wysPmSet', tPm - tAst);
      }
      this.loadedMarkdown = md;
      this.loadedNoteId = this.noteId;
      this.lastEmittedMarkdown = md;
      if (clearDirty) {
        this.dirty = false;
      }
      if (!this.sectionMode) {
        this.readStats = parsed.stats;
        if (deferParentOutputs) {
          const toc = parsed.toc;
          const targetNoteId = this.noteId;
          queueMicrotask(() => {
            if (this.noteId === targetNoteId) {
              this.zone.run(() => {
                this.tocChange.emit(toc);
                this.cdr.markForCheck();
              });
            }
          });
        } else {
          this.zone.run(() => {
            this.tocChange.emit(parsed.toc);
            this.cdr.markForCheck();
          });
        }
      }
      if (this.searchKeyword) {
        this.setSearchKeyword(this.searchKeyword, false);
      }
    } finally {
      this.hydrating = false;
    }
  }

  private scheduleMarkdownEmit(): void {
    clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      if (!this.editor || !this.dirty || this.isComposing) return;
      const md = pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode);
      this.lastEmittedMarkdown = md;
      this.loadedMarkdown = md;
      this.dirty = false;
      this.zone.run(() => {
        if (!this.sectionMode) {
          this.readStats = computeReadStats(md);
        }
        this.markdownChange.emit(md);
        this.cdr.markForCheck();
      });
    }, this.sectionMode ? 240 : 120);
  }

  private scheduleTocEmit(): void {
    clearTimeout(this.tocTimer);
    this.tocTimer = setTimeout(() => {
      this.tocTimer = null;
      if (!this.editor) return;
      const toc = extractTocFromPmJson(this.editor.getJSON() as PmJsonNode);
      this.zone.run(() => this.tocChange.emit(toc));
    }, 260);
  }

  // ==================== Image Resolution & Paste / Drop ====================

  private handleEditorPaste(event: ClipboardEvent): boolean {
    const items = event.clipboardData?.items;
    if (!items || !items.length) return false;
    const imageFiles: File[] = [];
    const stamp = Date.now();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const raw = item.getAsFile();
        if (!raw) continue;
        const ext = (raw.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const named = (!raw.name || raw.name === 'image.png')
          ? new File([raw], `paste-${stamp}${imageFiles.length ? '-' + (imageFiles.length + 1) : ''}.${ext}`, { type: raw.type })
          : raw;
        imageFiles.push(named);
      }
    }
    if (imageFiles.length === 0) return false;
    event.preventDefault();
    this.uploadAndInsertImages(imageFiles);
    return true;
  }

  private handleEditorDrop(event: DragEvent): boolean {
    const files = event.dataTransfer?.files;
    if (!files || !files.length) return false;
    const images: File[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (
        f.type.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(f.name || '')
      ) {
        images.push(f);
      }
    }
    if (images.length === 0) return false;
    event.preventDefault();
    event.stopPropagation();
    this.uploadAndInsertImages(images);
    return true;
  }

  private async uploadAndInsertImages(files: File[]): Promise<void> {
    const uploaded = await this.imagePanelManageService.uploadImageFiles(files);
    if (uploaded.length > 0) {
      this.noteAssetService.notifyFilesChanged();
      uploaded.forEach((f) => this.noteAssetService.registerLocalFile(f));
      this.zone.run(() => {
        this.insertImageFiles(uploaded);
      });
    }
  }

  private handleEditorClick(event: MouseEvent): boolean {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
    if (anchor && (event.metaKey || event.ctrlKey)) {
      const href = anchor.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        event.preventDefault();
        openExternal(href).catch(() => {});
        return true;
      }
    }
    return false;
  }

  private handleEditorKeyDown(event: KeyboardEvent): boolean {
    if (this.tableGridOpen && event.key === 'Escape') {
      event.preventDefault();
      this.zone.run(() => this.closeTableGridPopover());
      return true;
    }

    if (
      event.key === 'Escape' &&
      !this.slashVisible &&
      this.ephemeralTrailingActive &&
      isSelectionInTrailingEmptyParagraph(this.editor)
    ) {
      event.preventDefault();
      this.revertEphemeralTrailingIfNeeded();
      this.editor?.commands.blur();
      return true;
    }

    if (this.slashVisible) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.zone.run(() => {
          const n = this.filteredSlashItems.length;
          if (n > 0) this.slashSelectedIndex = (this.slashSelectedIndex + 1) % n;
          this.cdr.markForCheck();
          this.scrollActiveSlashItemIntoView();
        });
        return true;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.zone.run(() => {
          const n = this.filteredSlashItems.length;
          if (n > 0) this.slashSelectedIndex = (this.slashSelectedIndex - 1 + n) % n;
          this.cdr.markForCheck();
          this.scrollActiveSlashItemIntoView();
        });
        return true;
      }
      if (event.key === 'Enter') {
        const chosen = this.filteredSlashItems[this.slashSelectedIndex];
        if (chosen) {
          event.preventDefault();
          this.zone.run(() => this.executeSlashItem(chosen));
          return true;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.zone.run(() => {
          this.slashVisible = false;
          this.slashOpenedByButton = false;
          this.cdr.markForCheck();
        });
        return true;
      }
    }

    if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      const isModifierOnly = event.key === 'Shift' || event.key === 'Meta' || event.key === 'Control' || event.key === 'Alt';
      if (!isModifierOnly && (this.hoveredBlock || this.blockMenuVisible || this.tableMenuMode)) {
        this.typingHidden = true;
        this.zone.run(() => {
          this.hoveredBlock = null;
          this.closeGlassMenu();
          this.isGutterHovered = false;
          this.cdr.markForCheck();
        });
      }
    }

    // Seamless cross-section keyboard navigation in virtualized large documents
    if (this.sectionMode && this.editor && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const { selection, doc } = this.editor.state;
      if (selection.empty) {
        if (event.key === 'ArrowUp' && selection.from <= 2) {
          event.preventDefault();
          this.zone.run(() => this.edgeNavigate.emit('prev'));
          return true;
        }
        if (event.key === 'ArrowDown' && selection.to >= doc.content.size - 2) {
          event.preventDefault();
          this.zone.run(() => this.edgeNavigate.emit('next'));
          return true;
        }
      }
    }

    // Standard Racoon editor shortcuts inside TipTap
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      if (event.key >= '1' && event.key <= '6') {
        event.preventDefault();
        this.toggleHeading(Number(event.key));
        return true;
      }
      if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        this.zone.run(() => this.openBubbleLinkEditor());
        return true;
      }
    }
    return false;
  }

  // ==================== Floating Bubble Menu, Table Bar & Slash Menu ====================

  private hideFloatingMenus(): void {
    this.bubbleVisible = false;
    this.bubbleLinkOpen = false;
    this.slashVisible = false;
    this.slashOpenedByButton = false;
    this.closeTableGridPopover();
    this.closeBlockDeleteConfirm();
    this.emptyLinePlusVisible = false;
    this.focusedEmptyLinePos = -1;
    this.closeGlassMenu();
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    this.activeTableCtx = null;
    this.tableGeom = null;
    this.isTableCtrlHovered = false;
    this.cdr.markForCheck();
  }

  private closeGlassMenu(): void {
    clearTimeout(this.glassMenuOpenTimer);
    this.glassMenuOpenTimer = null;
    this.glassMenuOpenSeq++;
    if (this.glassCtxTrigger?.isOpen()) {
      this.glassCtxTrigger.close();
    }
    this.activeGlassMenuKey = '';
    this.blockMenuVisible = false;
    this.blockMenuTarget = null;
    this.tableMenuMode = null;
    this.tableMenuCtx = null;
    this.tableHighlightAxis = null;
  }

  public onGlassMenuClosed(): void {
    if (this.glassCtxTrigger?.isOpen()) {
      return;
    }
    const seqAtClose = this.glassMenuOpenSeq;
    Promise.resolve().then(() => {
      if (seqAtClose !== this.glassMenuOpenSeq || this.glassCtxTrigger?.isOpen()) {
        return;
      }
      this.zone.run(() => {
        this.activeGlassMenuKey = '';
        this.blockMenuVisible = false;
        this.blockMenuTarget = null;
        this.tableMenuMode = null;
        this.tableMenuCtx = null;
        if (!this.isTableCtrlHovered && !this.tableDragAxis) {
          this.tableHighlightAxis = null;
        }
        this.cdr.markForCheck();
      });
    });
  }

  private isGlassMenuCurrentlyOpen(menuKey: string): boolean {
    return this.activeGlassMenuKey === menuKey && Boolean(this.glassCtxTrigger?.isOpen());
  }

  private openGlassMenuAt(
    menuKey: string,
    items: MenuDataItem[],
    x: number,
    y: number,
    options?: { deferClick?: boolean; sourceEvent?: MouseEvent },
  ): void {
    clearTimeout(this.glassMenuOpenTimer);
    this.glassMenuOpenTimer = null;
    const seq = ++this.glassMenuOpenSeq;
    if (this.glassCtxTrigger?.isOpen()) {
      this.glassCtxTrigger.close();
    }
    this.activeGlassMenuKey = menuKey;
    this.glassMenuData = items;
    this.bubbleVisible = false;
    this.slashVisible = false;
    this.closeTableGridPopover();
    this.closeBlockDeleteConfirm();
    this.cdr.detectChanges();

    const triggerOpen = () => {
      if (seq !== this.glassMenuOpenSeq || !this.glassCtxTrigger) return;
      const rx = Math.max(8, Math.round(x));
      const ry = Math.max(8, Math.round(y));
      const synth = new MouseEvent('contextmenu', {
        clientX: rx,
        clientY: ry,
        button: 2,
        ctrlKey: Boolean(options?.sourceEvent?.ctrlKey),
        bubbles: false,
        cancelable: true,
      });
      this.glassCtxTrigger._openOnContextMenu(synth);
      this.cdr.markForCheck();
    };

    if (options?.deferClick) {
      this.glassMenuOpenTimer = setTimeout(() => {
        this.glassMenuOpenTimer = null;
        this.zone.run(triggerOpen);
      }, 0);
    } else {
      triggerOpen();
    }
  }

  private getSelectionViewportRect(ed: Editor, from: number, to: number): { left: number; right: number; top: number; bottom: number } | null {
    // 优先用真实 DOM Range 外接框，多行跨段划选时水平居中与上下边界都精准无偏移
    try {
      const domSel = window.getSelection();
      if (domSel && domSel.rangeCount > 0 && !domSel.isCollapsed) {
        const range = domSel.getRangeAt(0);
        if (ed.view.dom.contains(range.commonAncestorContainer)) {
          const r = range.getBoundingClientRect();
          if (r.width > 0 || r.height > 0) {
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          }
        }
      }
    } catch {}
    try {
      const startCoords = ed.view.coordsAtPos(from);
      const endCoords = ed.view.coordsAtPos(to);
      return {
        left: Math.min(startCoords.left, endCoords.left),
        right: Math.max(startCoords.right, endCoords.right),
        top: Math.min(startCoords.top, endCoords.top),
        bottom: Math.max(startCoords.bottom, endCoords.bottom),
      };
    } catch {
      return null;
    }
  }

  private updateFloatingToolbars(): void {
    const ed = this.editor;
    if (!ed || this.readonly) {
      if (this.bubbleVisible || this.tableMenuMode) {
        this.zone.run(() => this.hideFloatingMenus());
      }
      return;
    }

    const sel = ed.state.selection;
    const { from, to, empty } = sel;
    const isTextSelection = sel instanceof TextSelection;
    const inCode = ed.isActive('codeBlock');
    const suppressForInteraction =
      this.isPointerSelecting ||
      this.isComposing ||
      this.isDraggingBlock ||
      Boolean(this.tableDragAxis) ||
      Boolean(this.glassCtxTrigger?.isOpen());

    let nextBubble = false;
    let bx = this.bubbleX;
    let by = this.bubbleY;

    // 严格限定：仅当在可格式化正文内真正划选了非空文字（TextSelection）且未处于拖拽/右键菜单中时展示
    if (isTextSelection && !empty && !inCode && !suppressForInteraction && ed.view.hasFocus()) {
      const selectedText = ed.state.doc.textBetween(from, to, ' ');
      if (selectedText.trim().length > 0) {
        const rect = this.getSelectionViewportRect(ed, from, to);
        if (rect) {
          const scroller = this.getEffectiveScrollerEl();
          const scrollerRect = scroller?.getBoundingClientRect();
          const outOfView = scrollerRect
            ? (rect.bottom < scrollerRect.top + 8 || rect.top > scrollerRect.bottom - 8)
            : (rect.bottom < 0 || rect.top > window.innerHeight);

          if (!outOfView) {
            const barHeight = 36;
            const gap = 10;
            const minTop = Math.max(54, scrollerRect ? scrollerRect.top + 8 : 54);
            const maxBottom = Math.min(window.innerHeight - 12, scrollerRect ? scrollerRect.bottom - 8 : window.innerHeight - 12);
            const midX = (rect.left + rect.right) / 2;
            const preferredTop = rect.top - barHeight - gap;
            const flippedBottom = rect.bottom + gap;

            bx = Math.max(150, Math.min(window.innerWidth - 150, midX));
            by = preferredTop >= minTop
              ? preferredTop
              : Math.min(maxBottom - barHeight, flippedBottom);
            nextBubble = true;
          }
        }
      }
    }

    const headingLevel = [1, 2, 3, 4, 5, 6].find((lv) => ed.isActive('heading', { level: lv })) || 0;

    this.zone.run(() => {
      this.bubbleVisible = nextBubble || this.bubbleLinkOpen;
      this.bubbleX = bx;
      this.bubbleY = by;
      if (!nextBubble && !this.bubbleLinkOpen) {
        this.bubbleLinkOpen = false;
      }
      this.activeMarks = {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        strike: ed.isActive('strike'),
        code: ed.isActive('code'),
        link: ed.isActive('link'),
        headingLevel,
      };
      this.cdr.markForCheck();
    });
  }

  public openBubbleLinkEditor(): void {
    if (!this.editor) return;
    const prevHref = String(this.editor.getAttributes('link')['href'] || '');
    const { from, to } = this.editor.state.selection;
    try {
      const c1 = this.editor.view.coordsAtPos(from);
      const c2 = this.editor.view.coordsAtPos(to);
      this.bubbleX = Math.max(170, Math.min(window.innerWidth - 170, (c1.left + c2.right) / 2));
      this.bubbleY = Math.max(54, Math.min(c1.top, c2.top) - 46);
    } catch {}
    this.bubbleVisible = true;
    this.bubbleLinkOpen = true;
    this.bubbleLinkValue = prevHref || 'https://';
    this.cdr.markForCheck();
    setTimeout(() => {
      const inp = this.linkInputRef?.nativeElement;
      if (inp) {
        inp.focus();
        inp.select();
      }
    }, 20);
  }

  public applyBubbleLink(): void {
    const url = this.bubbleLinkValue.trim();
    this.bubbleLinkOpen = false;
    if (!this.editor) return;
    if (!url || url === 'https://') {
      this.editor.chain().focus().unsetLink().run();
    } else {
      const { empty } = this.editor.state.selection;
      if (empty) {
        this.editor.chain().focus().insertContent({
          type: 'text',
          text: url,
          marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
        }).run();
      } else {
        this.editor.chain().focus().setLink({ href: url, target: '_blank' }).run();
      }
    }
    this.bubbleVisible = false;
    this.cdr.markForCheck();
  }

  public cancelBubbleLink(): void {
    this.bubbleLinkOpen = false;
    this.bubbleVisible = false;
    this.editor?.commands.focus();
    this.cdr.markForCheck();
  }

  public cycleBubbleHeading(): void {
    const cur = this.activeMarks.headingLevel;
    if (cur === 0) this.toggleHeading(1);
    else if (cur === 1) this.toggleHeading(2);
    else if (cur === 2) this.toggleHeading(3);
    else this.editor?.chain().focus().setParagraph().run();
  }

  // ==================== Notion-Style Table Controls (Edge +, Row/Col Handles, Drag & Menu) ====================

  private syncTableControlsFromSelection(): void {
    if (!this.editor || this.readonly || this.tableDragAxis) return;
    const pageEl = this.pageRef?.nativeElement;
    if (!pageEl) return;
    // Never show table controls while the user is actively hovering a different non-table block
    if (this.hoveredBlock && this.hoveredBlock.nodeType !== 'table' && !this.isTableCtrlHovered && !this.tableMenuMode && !this.tableGridOpen) {
      if (this.activeTableCtx) {
        this.zone.run(() => {
          this.activeTableCtx = null;
          this.tableGeom = null;
          this.cdr.markForCheck();
        });
      }
      return;
    }
    const selCtx = resolveTableContextFromSelection(this.editor.view);
    if (selCtx) {
      const geom = computeTableOverlayGeometry(selCtx, pageEl);
      this.zone.run(() => {
        this.activeTableCtx = selCtx;
        this.tableGeom = geom;
        this.cdr.markForCheck();
      });
    } else if (!this.isTableCtrlHovered && !this.tableMenuMode && !this.tableGridOpen && this.activeTableCtx) {
      const hoverCtx = resolveTableContextAt(this.editor.view, this.lastPointerX, this.lastPointerY);
      const geom = hoverCtx ? computeTableOverlayGeometry(hoverCtx, pageEl) : null;
      this.zone.run(() => {
        this.activeTableCtx = hoverCtx;
        this.tableGeom = geom;
        this.cdr.markForCheck();
      });
    }
  }

  private refreshActiveTableGeometry(): void {
    if (!this.editor || !this.activeTableCtx) return;
    const pageEl = this.pageRef?.nativeElement;
    if (!pageEl) return;
    const ctx =
      resolveTableContextFromSelection(this.editor.view) ||
      resolveTableContextAt(this.editor.view, this.lastPointerX, this.lastPointerY);
    const geom = ctx ? computeTableOverlayGeometry(ctx, pageEl) : null;
    this.zone.run(() => {
      this.activeTableCtx = ctx;
      this.tableGeom = geom;
      if (this.hoveredBlock?.nodeType === 'table') {
        const refreshed = resolveHoveredBlock(this.editor!.view, this.lastPointerX, this.lastPointerY);
        if (refreshed && refreshed.nodeType === 'table') {
          this.hoveredBlock = refreshed;
          this.syncBlockOverlayBox(refreshed, pageEl);
        }
      }
      this.cdr.markForCheck();
    });
  }

  private resyncTableAfterMutation(tablePos: number, nextRow: number, nextCol: number): void {
    requestAnimationFrame(() => {
      if (!this.editor) return;
      const pageEl = this.pageRef?.nativeElement;
      if (!pageEl) return;
      const selCtx = resolveTableContextFromSelection(this.editor.view);
      let ctx = selCtx;
      if (!ctx) {
        const dom = this.editor.view.nodeDOM(tablePos);
        const tableDom =
          dom instanceof HTMLTableElement
            ? dom
            : dom instanceof HTMLElement
              ? (dom.querySelector('table') as HTMLTableElement | null)
              : null;
        if (tableDom) {
          const r = tableDom.getBoundingClientRect();
          ctx = resolveTableContextAt(this.editor.view, r.left + 12, r.top + 12);
          if (ctx) {
            ctx = {
              ...ctx,
              rowIndex: Math.max(0, Math.min(ctx.rowCount - 1, nextRow)),
              colIndex: Math.max(0, Math.min(ctx.colCount - 1, nextCol)),
            };
            const rowEl = tableDom.rows[ctx.rowIndex];
            const cellDom = rowEl?.cells[ctx.colIndex] as HTMLTableCellElement | undefined;
            if (cellDom) {
              ctx = { ...ctx, cellDom };
            }
          }
        }
      }
      const geom = ctx ? computeTableOverlayGeometry(ctx, pageEl) : null;
      this.zone.run(() => {
        this.activeTableCtx = ctx;
        this.tableGeom = geom;
        if (ctx && this.hoveredBlock?.nodeType === 'table') {
          const tVis = getBlockVisualRect({ nodeType: 'table', badge: 'Table', dom: ctx.tableDom });
          const refreshedBlk = resolveHoveredBlock(this.editor!.view, tVis.left + 12, tVis.top + 12);
          if (refreshedBlk && refreshedBlk.nodeType === 'table') {
            this.hoveredBlock = refreshedBlk;
            this.syncBlockOverlayBox(refreshedBlk, pageEl);
          }
        } else if (!ctx && this.hoveredBlock?.nodeType === 'table') {
          this.hoveredBlock = null;
          this.syncObservedHoverDom(null);
        }
        this.cdr.markForCheck();
      });
    });
  }

  public onTableCtrlMouseEnter(axis?: 'row' | 'col'): void {
    if (this.hoverRafId) {
      cancelAnimationFrame(this.hoverRafId);
      this.hoverRafId = 0;
    }
    this.isTableCtrlHovered = true;
    if (axis) {
      this.tableHighlightAxis = axis;
    }
    this.cdr.markForCheck();
  }

  public onTableCtrlMouseLeave(axis?: 'row' | 'col'): void {
    this.isTableCtrlHovered = false;
    if (axis && !this.tableMenuMode && !this.tableDragAxis) {
      this.tableHighlightAxis = null;
    }
    this.cdr.markForCheck();
  }

  public onTableAxisHandleContextMenu(axis: 'row' | 'col', event: MouseEvent): void {
    if (!this.editor || !this.activeTableCtx || this.readonly) return;
    event.preventDefault();
    event.stopPropagation();
    const handleRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const mx = axis === 'row' ? handleRect.right + 6 : handleRect.left;
    const my = axis === 'row' ? handleRect.top : handleRect.bottom + 6;
    this.openTableMenuAt(axis, this.activeTableCtx, mx, my, { sourceEvent: event });
  }

  private buildTableGlassMenuItems(mode: 'row' | 'col' | 'cell', ctx: ActiveTableContext): MenuDataItem[] {
    const items: MenuDataItem[] = [];
    if (mode === 'row') {
      if (ctx.rowIndex > 0) {
        items.push({
          label: this.i18n.t('note.table.menu.insertRowAbove'),
          action: 'insert-row-above',
          iconName: 'arrow-up',
          handle: () => this.onTableMenuAction('insertRowAbove', ctx),
        });
      }
      items.push({
        label: this.i18n.t('note.table.menu.insertRowBelow'),
        action: 'insert-row-below',
        iconName: 'arrow-down',
        handle: () => this.onTableMenuAction('insertRowBelow', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.duplicateRow'),
        action: 'duplicate-row',
        iconName: 'copy',
        divider: true,
        handle: () => this.onTableMenuAction('duplicateRow', ctx),
      });
      if (ctx.rowIndex > 1) {
        items.push({
          label: this.i18n.t('note.table.menu.moveRowUp'),
          action: 'move-row-up',
          iconName: 'arrow-up',
          handle: () => this.onTableMenuAction('moveRowUp', ctx),
        });
      }
      if (ctx.rowIndex >= 1 && ctx.rowIndex < ctx.rowCount - 1) {
        items.push({
          label: this.i18n.t('note.table.menu.moveRowDown'),
          action: 'move-row-down',
          iconName: 'arrow-down',
          handle: () => this.onTableMenuAction('moveRowDown', ctx),
        });
      }
      items.push({
        label: this.i18n.t('note.table.menu.clearRow'),
        action: 'clear-row',
        iconName: 'clear',
        divider: true,
        handle: () => this.onTableMenuAction('clearRow', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.deleteRow'),
        action: 'delete-row',
        iconName: 'delete',
        danger: true,
        handle: () => this.onTableMenuAction('deleteRow', ctx),
      });
      return items;
    }

    if (mode === 'col') {
      items.push({
        label: this.i18n.t('note.table.menu.insertColLeft'),
        action: 'insert-col-left',
        iconName: 'arrow-left',
        handle: () => this.onTableMenuAction('insertColLeft', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.insertColRight'),
        action: 'insert-col-right',
        iconName: 'arrow-right',
        handle: () => this.onTableMenuAction('insertColRight', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.duplicateCol'),
        action: 'duplicate-col',
        iconName: 'copy',
        divider: true,
        handle: () => this.onTableMenuAction('duplicateCol', ctx),
      });
      if (ctx.colIndex > 0) {
        items.push({
          label: this.i18n.t('note.table.menu.moveColLeft'),
          action: 'move-col-left',
          iconName: 'arrow-left',
          handle: () => this.onTableMenuAction('moveColLeft', ctx),
        });
      }
      if (ctx.colIndex < ctx.colCount - 1) {
        items.push({
          label: this.i18n.t('note.table.menu.moveColRight'),
          action: 'move-col-right',
          iconName: 'arrow-right',
          handle: () => this.onTableMenuAction('moveColRight', ctx),
        });
      }
      items.push({
        label: this.i18n.t('note.table.menu.alignLeft'),
        action: 'align-left',
        iconName: 'align-left',
        divider: true,
        checked: !ctx.colAlign || ctx.colAlign === 'left',
        handle: () => this.onTableMenuAction('alignLeft', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.alignCenter'),
        action: 'align-center',
        iconName: 'align-center',
        checked: ctx.colAlign === 'center',
        handle: () => this.onTableMenuAction('alignCenter', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.alignRight'),
        action: 'align-right',
        iconName: 'align-right',
        checked: ctx.colAlign === 'right',
        handle: () => this.onTableMenuAction('alignRight', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.clearCol'),
        action: 'clear-col',
        iconName: 'clear',
        divider: true,
        handle: () => this.onTableMenuAction('clearCol', ctx),
      });
      items.push({
        label: this.i18n.t('note.table.menu.deleteCol'),
        action: 'delete-col',
        iconName: 'delete',
        danger: true,
        handle: () => this.onTableMenuAction('deleteCol', ctx),
      });
      return items;
    }

    // Cell right-click menu
    if (ctx.rowIndex > 0) {
      items.push({
        label: this.i18n.t('note.table.menu.insertRowAbove'),
        action: 'insert-row-above',
        iconName: 'arrow-up',
        handle: () => this.onTableMenuAction('insertRowAbove', ctx),
      });
    }
    items.push({
      label: this.i18n.t('note.table.menu.insertRowBelow'),
      action: 'insert-row-below',
      iconName: 'arrow-down',
      handle: () => this.onTableMenuAction('insertRowBelow', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.insertColLeft'),
      action: 'insert-col-left',
      iconName: 'arrow-left',
      divider: true,
      handle: () => this.onTableMenuAction('insertColLeft', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.insertColRight'),
      action: 'insert-col-right',
      iconName: 'arrow-right',
      handle: () => this.onTableMenuAction('insertColRight', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.alignLeft'),
      action: 'align-left',
      iconName: 'align-left',
      divider: true,
      checked: !ctx.colAlign || ctx.colAlign === 'left',
      handle: () => this.onTableMenuAction('alignLeft', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.alignCenter'),
      action: 'align-center',
      iconName: 'align-center',
      checked: ctx.colAlign === 'center',
      handle: () => this.onTableMenuAction('alignCenter', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.alignRight'),
      action: 'align-right',
      iconName: 'align-right',
      checked: ctx.colAlign === 'right',
      handle: () => this.onTableMenuAction('alignRight', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.deleteRow'),
      action: 'delete-row',
      iconName: 'delete',
      danger: true,
      divider: true,
      handle: () => this.onTableMenuAction('deleteRow', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.deleteCol'),
      action: 'delete-col',
      iconName: 'delete',
      danger: true,
      handle: () => this.onTableMenuAction('deleteCol', ctx),
    });
    items.push({
      label: this.i18n.t('note.table.menu.deleteTable'),
      action: 'delete-table',
      iconName: 'close',
      danger: true,
      handle: () => this.onTableMenuAction('deleteTable', ctx),
    });
    return items;
  }

  private openTableMenuAt(
    mode: 'row' | 'col' | 'cell',
    ctx: ActiveTableContext,
    x: number,
    y: number,
    options?: { deferClick?: boolean; sourceEvent?: MouseEvent },
  ): void {
    const menuKey =
      mode === 'row'
        ? `table:row:${ctx.tablePos}:${ctx.rowIndex}`
        : mode === 'col'
          ? `table:col:${ctx.tablePos}:${ctx.colIndex}`
          : `table:cell:${ctx.tablePos}:${ctx.rowIndex}:${ctx.colIndex}`;
    const items = this.buildTableGlassMenuItems(mode, ctx);
    this.zone.run(() => {
      this.tableMenuMode = mode;
      this.tableMenuCtx = ctx;
      this.tableHighlightAxis = mode === 'cell' ? null : mode;
      this.blockMenuVisible = false;
      this.blockMenuTarget = null;
      this.openGlassMenuAt(menuKey, items, x, y, options);
    });
  }

  public onTableAxisHandleMouseDown(axis: 'row' | 'col', event: MouseEvent): void {
    if (event.button !== 0 || !this.editor || !this.activeTableCtx || this.readonly) return;
    event.preventDefault();
    event.stopPropagation();

    const editor = this.editor;
    const pageEl = this.pageRef?.nativeElement;
    if (!pageEl) return;

    const ctx = this.activeTableCtx;
    const menuKey =
      axis === 'row'
        ? `table:row:${ctx.tablePos}:${ctx.rowIndex}`
        : `table:col:${ctx.tablePos}:${ctx.colIndex}`;
    const wasSameMenuOpen = this.isGlassMenuCurrentlyOpen(menuKey);
    const handleRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const canDrag = axis === 'col' ? ctx.colCount > 1 : ctx.rowIndex >= 1 && ctx.rowCount > 2;
    let dragging = false;
    let slots: TableAxisSlot[] = [];
    let chosenSlot: TableAxisSlot | null = null;

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('keydown', onKey, true);
      document.body.style.cursor = '';
      this.cleanupTableDrag = null;
    };

    const cancel = () => {
      cleanup();
      this.zone.run(() => {
        this.tableDragAxis = null;
        this.tableDragHasValidDrop = false;
        this.tableHighlightAxis = null;
        this.isTableCtrlHovered = false;
        this.cdr.markForCheck();
      });
    };

    const onKey = (ke: KeyboardEvent) => {
      if (ke.key === 'Escape') {
        ke.preventDefault();
        cancel();
      }
    };

    const onMove = (me: MouseEvent) => {
      if (!canDrag) return;
      if (!dragging) {
        if (Math.hypot(me.clientX - startX, me.clientY - startY) < 6) return;
        dragging = true;
        document.body.style.cursor = 'grabbing';
        const pageRect = pageEl.getBoundingClientRect();
        slots =
          axis === 'row'
            ? collectTableRowDragSlots(ctx.tableDom, ctx.rowIndex, pageRect)
            : collectTableColDragSlots(ctx.tableDom, ctx.colIndex, pageRect);
        this.zone.run(() => {
          this.closeGlassMenu();
          this.tableDragAxis = axis;
          this.tableHighlightAxis = axis;
          this.tableDragHasValidDrop = false;
          this.cdr.markForCheck();
        });
      }

      const pageRect = pageEl.getBoundingClientRect();
      const coord = axis === 'row' ? me.clientY - pageRect.top : me.clientX - pageRect.left;
      const nearest = findNearestTableSlot(slots, coord);
      if (nearest !== chosenSlot) {
        chosenSlot = nearest;
        this.zone.run(() => {
          this.tableDragLinePos = nearest ? nearest.linePos : 0;
          this.tableDragHasValidDrop = Boolean(nearest && !nearest.isNoOp);
          this.cdr.markForCheck();
        });
      }
    };

    const onUp = () => {
      cleanup();
      if (!dragging) {
        this.zone.run(() => {
          if (wasSameMenuOpen) {
            this.closeGlassMenu();
            this.cdr.detectChanges();
          } else {
            const mx = axis === 'row' ? handleRect.right + 6 : handleRect.left;
            const my = axis === 'row' ? handleRect.top : handleRect.bottom + 6;
            this.openTableMenuAt(axis, ctx, mx, my, { deferClick: true });
          }
        });
        return;
      }

      let moved = false;
      let nextRow = ctx.rowIndex;
      let nextCol = ctx.colIndex;
      if (chosenSlot && !chosenSlot.isNoOp) {
        if (axis === 'row') {
          moved = moveTableRowAt(editor, ctx.tablePos, ctx.rowIndex, chosenSlot.targetIndex);
          nextRow = chosenSlot.targetIndex > ctx.rowIndex ? chosenSlot.targetIndex - 1 : chosenSlot.targetIndex;
        } else {
          moved = moveTableColumnAt(editor, ctx.tablePos, ctx.colIndex, chosenSlot.targetIndex);
          nextCol = chosenSlot.targetIndex > ctx.colIndex ? chosenSlot.targetIndex - 1 : chosenSlot.targetIndex;
        }
      }

      this.zone.run(() => {
        this.tableDragAxis = null;
        this.tableDragHasValidDrop = false;
        this.tableHighlightAxis = null;
        this.isTableCtrlHovered = false;
        this.cdr.markForCheck();
      });

      if (moved) {
        this.resyncTableAfterMutation(ctx.tablePos, nextRow, nextCol);
      }
    };

    this.cleanupTableDrag = cleanup;
    this.zone.runOutsideAngular(() => {
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
      window.addEventListener('keydown', onKey, true);
    });
  }

  public onTableMenuAction(
    action:
      | 'insertRowAbove'
      | 'insertRowBelow'
      | 'duplicateRow'
      | 'clearRow'
      | 'deleteRow'
      | 'moveRowUp'
      | 'moveRowDown'
      | 'insertColLeft'
      | 'insertColRight'
      | 'duplicateCol'
      | 'clearCol'
      | 'deleteCol'
      | 'moveColLeft'
      | 'moveColRight'
      | 'alignLeft'
      | 'alignCenter'
      | 'alignRight'
      | 'deleteTable',
    explicitCtx?: ActiveTableContext | null,
  ): void {
    const ed = this.editor;
    const ctx = explicitCtx || this.tableMenuCtx || this.activeTableCtx;
    this.closeGlassMenu();
    this.isTableCtrlHovered = false;
    if (!ed || !ctx) {
      this.cdr.markForCheck();
      return;
    }

    let nextRow = ctx.rowIndex;
    let nextCol = ctx.colIndex;
    switch (action) {
      case 'insertRowAbove':
        insertTableRowAt(ed, ctx.tablePos, Math.max(1, ctx.rowIndex), ctx.colIndex);
        nextRow = Math.max(1, ctx.rowIndex);
        break;
      case 'insertRowBelow':
        insertTableRowAt(ed, ctx.tablePos, ctx.rowIndex + 1, ctx.colIndex);
        nextRow = ctx.rowIndex + 1;
        break;
      case 'duplicateRow':
        duplicateTableRowAt(ed, ctx.tablePos, ctx.rowIndex);
        nextRow = ctx.rowIndex + 1;
        break;
      case 'clearRow':
        clearTableRowAt(ed, ctx.tablePos, ctx.rowIndex);
        break;
      case 'deleteRow':
        deleteTableRowAt(ed, ctx.tablePos, ctx.rowIndex);
        nextRow = Math.max(0, ctx.rowIndex - 1);
        break;
      case 'moveRowUp':
        if (ctx.rowIndex > 1) {
          moveTableRowAt(ed, ctx.tablePos, ctx.rowIndex, ctx.rowIndex - 1);
          nextRow = ctx.rowIndex - 1;
        }
        break;
      case 'moveRowDown':
        if (ctx.rowIndex >= 1 && ctx.rowIndex < ctx.rowCount - 1) {
          moveTableRowAt(ed, ctx.tablePos, ctx.rowIndex, ctx.rowIndex + 2);
          nextRow = ctx.rowIndex + 1;
        }
        break;
      case 'insertColLeft':
        insertTableColumnAt(ed, ctx.tablePos, ctx.colIndex, ctx.rowIndex);
        break;
      case 'insertColRight':
        insertTableColumnAt(ed, ctx.tablePos, ctx.colIndex + 1, ctx.rowIndex);
        nextCol = ctx.colIndex + 1;
        break;
      case 'duplicateCol':
        duplicateTableColumnAt(ed, ctx.tablePos, ctx.colIndex);
        nextCol = ctx.colIndex + 1;
        break;
      case 'clearCol':
        clearTableColumnAt(ed, ctx.tablePos, ctx.colIndex);
        break;
      case 'deleteCol':
        deleteTableColumnAt(ed, ctx.tablePos, ctx.colIndex);
        nextCol = Math.max(0, ctx.colIndex - 1);
        break;
      case 'moveColLeft':
        if (ctx.colIndex > 0) {
          moveTableColumnAt(ed, ctx.tablePos, ctx.colIndex, ctx.colIndex - 1);
          nextCol = ctx.colIndex - 1;
        }
        break;
      case 'moveColRight':
        if (ctx.colIndex < ctx.colCount - 1) {
          moveTableColumnAt(ed, ctx.tablePos, ctx.colIndex, ctx.colIndex + 2);
          nextCol = ctx.colIndex + 1;
        }
        break;
      case 'alignLeft':
        setTableColumnAlignAt(ed, ctx.tablePos, ctx.colIndex, 'left');
        break;
      case 'alignCenter':
        setTableColumnAlignAt(ed, ctx.tablePos, ctx.colIndex, 'center');
        break;
      case 'alignRight':
        setTableColumnAlignAt(ed, ctx.tablePos, ctx.colIndex, 'right');
        break;
      case 'deleteTable': {
        const node = ed.state.doc.nodeAt(ctx.tablePos);
        if (node && node.type.name === 'table') {
          ed.view.dispatch(ed.state.tr.delete(ctx.tablePos, ctx.tablePos + node.nodeSize));
        }
        this.activeTableCtx = null;
        this.tableGeom = null;
        this.hoveredBlock = null;
        this.cdr.markForCheck();
        return;
      }
    }

    this.cdr.markForCheck();
    this.resyncTableAfterMutation(ctx.tablePos, nextRow, nextCol);
  }

  // ==================== 表格 10×10 毛玻璃网格维度调节浮层（有内容冻结保护） ====================

  public isTableGridCellOccupied(r: number, c: number): boolean {
    const row = this.tableGridOccupiedMask[r - 1];
    return Boolean(row && row[c - 1]);
  }

  private syncTableGridStateFromTable(tablePos: number): boolean {
    if (!this.editor) return false;
    const node = this.editor.state.doc.nodeAt(tablePos);
    if (!node || node.type.name !== 'table') return false;
    const bounds = analyzeTableContentBounds(node);
    const gridRows = Math.min(16, Math.max(10, bounds.rowCount + 2));
    const gridCols = Math.min(16, Math.max(10, bounds.colCount + 2));
    this.tableGridTargetPos = tablePos;
    this.tableGridRows = gridRows;
    this.tableGridCols = gridCols;
    this.tableGridRowIndices = Array.from({ length: gridRows }, (_, i) => i + 1);
    this.tableGridColIndices = Array.from({ length: gridCols }, (_, i) => i + 1);
    this.tableGridOrigRows = bounds.rowCount;
    this.tableGridOrigCols = bounds.colCount;
    this.tableGridDraftRows = bounds.rowCount;
    this.tableGridDraftCols = bounds.colCount;
    this.tableGridMinRows = bounds.minRows;
    this.tableGridMinCols = bounds.minCols;
    this.tableGridHasContent = bounds.hasAnyContent;
    this.tableGridOccupiedMask = bounds.occupiedMask;
    this.tableGridClamped = false;
    return true;
  }

  public toggleTableGridPopover(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.readonly || !this.editor || !this.activeTableCtx) return;

    if (this.tableGridOpen && this.tableGridTargetPos === this.activeTableCtx.tablePos) {
      this.closeTableGridPopover();
      return;
    }

    if (!this.syncTableGridStateFromTable(this.activeTableCtx.tablePos)) {
      return;
    }

    this.closeGlassMenu();
    this.bubbleVisible = false;
    this.slashVisible = false;

    const btnEl = event.currentTarget as HTMLElement | null;
    const btnRect = btnEl?.getBoundingClientRect();
    const popW = this.tableGridCols * 21 - 3 + 22;
    const popH = this.tableGridRows * 21 - 3 + 52;
    let px = btnRect ? btnRect.right + 8 : 200;
    let py = btnRect ? btnRect.top : 120;
    if (px + popW > window.innerWidth - 14) {
      px = btnRect ? Math.max(14, btnRect.left - popW - 8) : Math.max(14, window.innerWidth - popW - 14);
    }
    if (py + popH > window.innerHeight - 14) {
      py = Math.max(54, window.innerHeight - popH - 14);
    }

    this.tableGridX = Math.round(px);
    this.tableGridY = Math.round(py);
    this.tableGridOpen = true;
    this.cdr.markForCheck();
  }

  public closeTableGridPopover(): void {
    this.cleanupTableGridDrag?.();
    this.cleanupTableGridDrag = null;
    if (!this.tableGridOpen && !this.tableGridDragging) return;
    this.tableGridOpen = false;
    this.tableGridDragging = false;
    this.tableGridClamped = false;
    this.tableGridTargetPos = -1;
    this.cdr.markForCheck();
  }

  public onTableGridCellClick(r: number, c: number): void {
    if (this.tableGridDragging || !this.editor || this.tableGridTargetPos < 0) return;
    const nextRows = Math.max(this.tableGridMinRows, Math.min(this.tableGridRows, r));
    const nextCols = Math.max(this.tableGridMinCols, Math.min(this.tableGridCols, c));
    if (r < this.tableGridMinRows || c < this.tableGridMinCols) {
      this.tableGridClamped = true;
      this.cdr.markForCheck();
      setTimeout(() => {
        this.tableGridClamped = false;
        this.cdr.markForCheck();
      }, 420);
    }
    this.commitTableGridResize(nextRows, nextCols, true);
  }

  public onTableGridKnobMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || !this.tableGridOpen || !this.editor) return;
    event.preventDefault();
    event.stopPropagation();

    const canvasEl = this.tableGridCanvasRef?.nativeElement;
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const step = 21; // 18px cell + 3px gap

    this.tableGridDragging = true;
    this.tableGridClamped = false;
    this.cdr.markForCheck();

    const onMove = (ev: MouseEvent) => {
      const rawCols = Math.max(1, Math.min(this.tableGridCols, Math.ceil((ev.clientX - rect.left + 3) / step)));
      const rawRows = Math.max(1, Math.min(this.tableGridRows, Math.ceil((ev.clientY - rect.top + 3) / step)));
      const clamped =
        this.tableGridHasContent &&
        (rawRows < this.tableGridMinRows || rawCols < this.tableGridMinCols);
      const nextRows = Math.max(this.tableGridMinRows, rawRows);
      const nextCols = Math.max(this.tableGridMinCols, rawCols);

      if (
        nextRows !== this.tableGridDraftRows ||
        nextCols !== this.tableGridDraftCols ||
        clamped !== this.tableGridClamped
      ) {
        this.zone.run(() => {
          this.tableGridDraftRows = nextRows;
          this.tableGridDraftCols = nextCols;
          this.tableGridClamped = clamped;
          this.cdr.markForCheck();
        });
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.cleanupTableGridDrag = null;
    };

    const onUp = () => {
      cleanup();
      this.zone.run(() => {
        const finalRows = this.tableGridDraftRows;
        const finalCols = this.tableGridDraftCols;
        this.tableGridDragging = false;
        this.tableGridClamped = false;
        this.commitTableGridResize(finalRows, finalCols, false);
      });
    };

    this.cleanupTableGridDrag = cleanup;
    this.zone.runOutsideAngular(() => {
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  private commitTableGridResize(targetRows: number, targetCols: number, closeAfter: boolean): void {
    const ed = this.editor;
    const tablePos = this.tableGridTargetPos;
    if (!ed || tablePos < 0) return;

    const changed = resizeTableDimensionsAt(ed, tablePos, targetRows, targetCols);
    if (changed) {
      this.syncTableGridStateFromTable(tablePos);
      this.resyncTableAfterMutation(tablePos, 0, 0);
    }
    if (closeAfter) {
      this.closeTableGridPopover();
    } else {
      this.cdr.markForCheck();
    }
  }

  // Slash / Block picker menu (backed by shared macOS glass <context-menu>)
  private buildSlashItems(): SlashCommandItem[] {
    return [
      { id: 'h1', label: this.i18n.t('note.slash.h1'), desc: this.i18n.t('note.slash.h1Desc'), keywords: 'h1 heading 标题 一级 bt', iconName: 'heading-1', shortcut: '#', run: () => this.toggleHeading(1) },
      { id: 'h2', label: this.i18n.t('note.slash.h2'), desc: this.i18n.t('note.slash.h2Desc'), keywords: 'h2 heading 标题 二级 bt', iconName: 'heading-2', shortcut: '##', run: () => this.toggleHeading(2) },
      { id: 'h3', label: this.i18n.t('note.slash.h3'), desc: this.i18n.t('note.slash.h3Desc'), keywords: 'h3 heading 标题 三级 bt', iconName: 'heading-3', shortcut: '###', run: () => this.toggleHeading(3) },
      { id: 'todo', label: this.i18n.t('note.slash.todo'), desc: this.i18n.t('note.slash.todoDesc'), keywords: 'todo task check 待办 清单 任务 db', iconName: 'todo', shortcut: '[]', divider: true, run: () => this.editor?.chain().focus().toggleTaskList().run() },
      { id: 'ul', label: this.i18n.t('note.slash.ul'), desc: this.i18n.t('note.slash.ulDesc'), keywords: 'ul bullet list 列表 无序 lb', iconName: 'list-ul', shortcut: '-', run: () => this.editor?.chain().focus().toggleBulletList().run() },
      { id: 'ol', label: this.i18n.t('note.slash.ol'), desc: this.i18n.t('note.slash.olDesc'), keywords: 'ol ordered list 列表 有序 lb', iconName: 'list-ol', shortcut: '1.', run: () => this.editor?.chain().focus().toggleOrderedList().run() },
      { id: 'image', label: this.i18n.t('note.slash.image'), desc: this.i18n.t('note.slash.imageDesc'), keywords: 'img image photo pic 图片 照片 tp', iconName: 'image', shortcut: '![]()', divider: true, run: () => this.openImageFilePicker() },
      { id: 'gallery', label: this.i18n.t('note.slash.gallery'), desc: this.i18n.t('note.slash.galleryDesc'), keywords: 'gallery library asset 图库 资源库 tk', iconName: 'layout', run: () => this.noteService.requestOpenImageGalleryEvent.emit() },
      { id: 'table', label: this.i18n.t('note.slash.table'), desc: this.i18n.t('note.slash.tableDesc'), keywords: 'table bg 表格', iconName: 'table', shortcut: '| |', run: () => this.insertTable() },
      { id: 'code', label: this.i18n.t('note.slash.code'), desc: this.i18n.t('note.slash.codeDesc'), keywords: 'code block dm 代码', iconName: 'code', shortcut: '```', run: () => this.editor?.chain().focus().toggleCodeBlock().run() },
      { id: 'quote', label: this.i18n.t('note.slash.quote'), desc: this.i18n.t('note.slash.quoteDesc'), keywords: 'quote blockquote yy 引用', iconName: 'quote', shortcut: '>', run: () => this.editor?.chain().focus().toggleBlockquote().run() },
      { id: 'hr', label: this.i18n.t('note.slash.hr'), desc: this.i18n.t('note.slash.hrDesc'), keywords: 'hr divider line 分割线 fgx', iconName: 'divider', shortcut: '---', run: () => this.editor?.chain().focus().setHorizontalRule().run() },
    ];
  }

  private buildSlashMenuData(items: SlashCommandItem[], preserveDividers: boolean): MenuDataItem[] {
    return items.map((item, idx) => ({
      label: item.label,
      action: `slash_${item.id}`,
      iconName: item.iconName,
      shortcut: item.shortcut,
      divider: preserveDividers && idx > 0 ? Boolean(item.divider) : false,
      handle: () => this.executeSlashItem(item),
    }));
  }

  public openImageGalleryFromHeader(origin: CdkOverlayOrigin, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.noteService.requestOpenImageGalleryEvent.emit(origin);
  }

  public openImageFilePicker(): void {
    const input = this.imageFileInputRef?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  public onImageFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files).filter((f) => f.type.startsWith('image/')) : [];
    if (input) input.value = '';
    if (files.length > 0) {
      void this.uploadAndInsertImages(files);
    }
  }

  private scrollActiveSlashItemIntoView(): void {
    requestAnimationFrame(() => {
      const host = this.slashMenuRef?.nativeElement;
      if (!host) return;
      const items = host.querySelectorAll<HTMLElement>('.menu-item');
      items[this.slashSelectedIndex]?.scrollIntoView({ block: 'nearest' });
    });
  }

  private positionSlashMenuAtCaret(anchorEl?: HTMLElement | null): { x: number; y: number } {
    const ed = this.editor;
    const menuWidth = 220;
    const menuHeight = 304;
    let sx = this.slashX;
    let sy = this.slashY;
    try {
      const rect = anchorEl ? anchorEl.getBoundingClientRect() : null;
      const coords = ed ? ed.view.coordsAtPos(ed.state.selection.from) : null;
      const baseLeft = coords ? coords.left : (rect ? rect.right + 8 : 120);
      const baseBottom = coords ? coords.bottom : (rect ? rect.bottom : 140);
      const baseTop = coords ? coords.top : (rect ? rect.top : 120);
      sx = Math.max(16, Math.min(window.innerWidth - menuWidth - 16, baseLeft));
      sy = baseBottom + 6;
      if (sy + menuHeight > window.innerHeight - 12) {
        sy = Math.max(54, baseTop - menuHeight - 6);
      }
    } catch {}
    return { x: sx, y: sy };
  }

  public openBlockPickerAtCaret(anchorEl?: HTMLElement | null): void {
    const ed = this.editor;
    if (!ed || this.readonly || ed.isActive('codeBlock')) return;
    const { x, y } = this.positionSlashMenuAtCaret(anchorEl);
    this.zone.run(() => {
      this.closeGlassMenu();
      this.bubbleVisible = false;
      this.slashTriggerFrom = -1;
      this.slashQuery = '';
      this.slashOpenedByButton = true;
      this.filteredSlashItems = [...this.allSlashItems];
      this.slashMenuData = this.buildSlashMenuData(this.filteredSlashItems, true);
      this.slashSelectedIndex = 0;
      this.slashX = x;
      this.slashY = y;
      this.slashVisible = true;
      this.cdr.markForCheck();
    });
  }

  public onEmptyLineAddClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.editor || this.readonly) return;
    if (this.slashVisible && this.slashOpenedByButton) {
      this.slashVisible = false;
      this.slashOpenedByButton = false;
      this.cdr.markForCheck();
      return;
    }
    this.editor.commands.focus();
    this.openBlockPickerAtCaret(event.currentTarget as HTMLElement | null);
  }

  private updateFocusedEmptyLinePlus(): void {
    const ed = this.editor;
    if (!ed || this.readonly || !ed.view.hasFocus() || this.isDraggingBlock || this.tableDragAxis) {
      if (this.emptyLinePlusVisible) {
        this.zone.run(() => {
          this.emptyLinePlusVisible = false;
          this.focusedEmptyLinePos = -1;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const sel = ed.state.selection;
    if (!(sel instanceof TextSelection) || !sel.empty) {
      if (this.emptyLinePlusVisible) {
        this.zone.run(() => {
          this.emptyLinePlusVisible = false;
          this.focusedEmptyLinePos = -1;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const $from = ed.state.doc.resolve(sel.from);
    const isTopEmptyPara =
      $from.depth === 1 &&
      $from.parent.type.name === 'paragraph' &&
      $from.parent.content.size === 0;

    if (!isTopEmptyPara) {
      if (this.emptyLinePlusVisible) {
        this.zone.run(() => {
          this.emptyLinePlusVisible = false;
          this.focusedEmptyLinePos = -1;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const nodePos = $from.before(1);
    const dom = ed.view.nodeDOM(nodePos) as HTMLElement | null;
    const pageEl = this.pageRef?.nativeElement;
    if (!dom || !pageEl || !(dom instanceof HTMLElement)) {
      return;
    }

    const pRect = dom.getBoundingClientRect();
    const pageRect = pageEl.getBoundingClientRect();
    if (pRect.height <= 0) {
      return;
    }
    const nextTop = pRect.top - pageRect.top + Math.max(0, (pRect.height - 22) / 2);
    const nextLeft = Math.max(4, pRect.left - pageRect.left - 30);

    if (
      !this.emptyLinePlusVisible ||
      this.focusedEmptyLinePos !== nodePos ||
      Math.abs(this.emptyLinePlusTop - nextTop) > 0.5 ||
      Math.abs(this.emptyLinePlusLeft - nextLeft) > 0.5
    ) {
      this.zone.run(() => {
        this.emptyLinePlusVisible = true;
        this.emptyLinePlusTop = nextTop;
        this.emptyLinePlusLeft = nextLeft;
        this.focusedEmptyLinePos = nodePos;
        this.cdr.markForCheck();
      });
    }
  }

  private updateSlashMenuState(): void {
    const ed = this.editor;
    if (!ed || this.readonly || ed.isActive('codeBlock')) {
      if (this.slashVisible) {
        this.zone.run(() => {
          this.slashVisible = false;
          this.slashOpenedByButton = false;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const { from, empty } = ed.state.selection;
    if (!empty) {
      if (this.slashVisible) {
        this.zone.run(() => {
          this.slashVisible = false;
          this.slashOpenedByButton = false;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const $from = ed.state.doc.resolve(from);
    const parentTextBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
    // 同时支持英文 "/" 与中文输入法下的 "、" 快捷唤起块插入菜单
    const match = parentTextBefore.match(/(?:^|\s)[/、]([^\s/、]{0,20})$/);
    if (!match) {
      if (this.slashOpenedByButton && this.slashVisible && $from.parent.content.size === 0) {
        return;
      }
      if (this.slashVisible) {
        this.zone.run(() => {
          this.slashVisible = false;
          this.slashOpenedByButton = false;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const query = (match[1] || '').toLowerCase();
    const slashOffsetInParent = parentTextBefore.length - match[1].length - 1;
    const triggerFrom = from - ($from.parentOffset - slashOffsetInParent);
    const filtered = query
      ? this.allSlashItems.filter(
          (item) =>
            item.label.toLowerCase().includes(query) ||
            item.keywords.toLowerCase().includes(query) ||
            item.id.includes(query),
        )
      : this.allSlashItems;

    if (filtered.length === 0) {
      if (this.slashVisible) {
        this.zone.run(() => {
          this.slashVisible = false;
          this.slashOpenedByButton = false;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const { x: sx, y: sy } = this.positionSlashMenuAtCaret();

    this.zone.run(() => {
      this.slashTriggerFrom = triggerFrom;
      this.slashQuery = query;
      this.slashOpenedByButton = false;
      this.filteredSlashItems = filtered;
      this.slashMenuData = this.buildSlashMenuData(filtered, !query);
      this.slashSelectedIndex = Math.min(this.slashSelectedIndex, filtered.length - 1);
      this.slashX = sx;
      this.slashY = sy;
      this.slashVisible = true;
      this.cdr.markForCheck();
    });
  }

  public executeSlashItem(item: SlashCommandItem): void {
    const ed = this.editor;
    this.slashVisible = false;
    this.slashOpenedByButton = false;
    if (!ed) return;
    if (this.slashTriggerFrom >= 0) {
      const to = ed.state.selection.from;
      if (to >= this.slashTriggerFrom) {
        ed.chain().focus().deleteRange({ from: this.slashTriggerFrom, to }).run();
      }
    }
    this.slashTriggerFrom = -1;
    item.run();
    this.cdr.markForCheck();
  }

  public startInlineTitleEdit(event: MouseEvent): void {
    if (this.readonly) return;
    event.stopPropagation();
    this.isEditingTitle = true;
    this.cdr.markForCheck();
    requestAnimationFrame(() => {
      const el = this.titleInputRef?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    });
  }

  public commitTitleEdit(): void {
    if (!this.isEditingTitle) return;
    this.isEditingTitle = false;
    const next = this.editableTitle.trim();
    if (next && next !== (this.title || '').trim()) {
      this.titleRename.emit(next);
    } else if (!next) {
      this.editableTitle = this.title || '';
    }
    this.cdr.markForCheck();
  }

  public onTitleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitTitleEdit();
      // TipTap's focus command schedules a frame which can steal focus back
      // from the next tab when Enter is immediately followed by Ctrl+Tab.
      if (this.editor) {
        const view = this.editor.view;
        view.dispatch(view.state.tr.setSelection(TextSelection.atStart(view.state.doc)));
        view.focus();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editableTitle = this.title || '';
      this.isEditingTitle = false;
      this.cdr.markForCheck();
    }
  }

  public copyFullMarkdown(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const md = this.editor && this.dirty
      ? pmJsonToMarkdown(this.editor.getJSON() as PmJsonNode)
      : (this.loadedMarkdown || this.markdown || '');
    navigator.clipboard?.writeText(md).then(() => {
      this.isFullCopied = true;
      clearTimeout(this.fullCopyTimer);
      this.fullCopyTimer = setTimeout(() => {
        this.isFullCopied = false;
        this.cdr.markForCheck();
      }, 1600);
      this.cdr.markForCheck();
    }).catch(() => {});
  }

  // ==================== Notion Block Inspector, Gutter Handle & Drag Reordering ====================

  private updateHoveredBlockAt(clientX: number, clientY: number): void {
    if (
      !this.editor ||
      this.readonly ||
      this.isDraggingBlock ||
      this.blockMenuVisible ||
      this.blockDeleteConfirmOpen ||
      this.tableDragAxis ||
      this.tableMenuMode ||
      this.tableGridOpen ||
      this.isGutterHovered ||
      this.isTableCtrlHovered
    ) {
      return;
    }
    const pageEl = this.pageRef?.nativeElement;
    if (!pageEl) return;

    // If pointer is currently over any table control or inside the active table's frame/+ bar zone
    // (before entering another sibling block), keep ownership on the table so ProseMirror's posAtCoords
    // never prematurely jumps to the block below while the user reaches for the bottom "+" bar!
    const elUnder = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    if (elUnder?.closest('.rc-tbl-handle, .rc-tbl-grid-btn, .rc-tbl-grid-popover, .rc-blk-gutter, .rc-blk-badge')) {
      return;
    }

    const activeTbl = this.activeTableCtx;
    if (activeTbl && activeTbl.tableDom.isConnected) {
      const inTableControlZone = isPointInTableControlZone(activeTbl.tableDom, clientX, clientY);
      const inOtherBlock =
        !!elUnder &&
        this.editor.view.dom.contains(elUnder) &&
        !elUnder.closest('table, .tableWrapper') &&
        !!elUnder.closest(
          '.rc-pm-code-wrap, pre, p, h1, h2, h3, h4, h5, h6, blockquote, ul, ol, hr, .rc-raw-html-block, .rc-raw-md-block',
        );
      if (inTableControlZone && !inOtherBlock) {
        const refreshedTbl = resolveTableContextAt(this.editor.view, clientX, clientY, activeTbl.tablePos);
        if (refreshedTbl) {
          const refreshedGeom = computeTableOverlayGeometry(refreshedTbl, pageEl);
          const sameCell =
            refreshedTbl.tablePos === activeTbl.tablePos &&
            refreshedTbl.rowIndex === activeTbl.rowIndex &&
            refreshedTbl.colIndex === activeTbl.colIndex;
          const tVis = getBlockVisualRect({ nodeType: 'table', badge: 'Table', dom: refreshedTbl.tableDom });
          const tblBlk = resolveHoveredBlock(this.editor.view, tVis.left + 12, tVis.top + 12);
          const outlineChanged = tblBlk ? this.syncBlockOverlayBox(tblBlk, pageEl) : false;
          if (!sameCell || outlineChanged || !this.hoveredBlock || this.hoveredBlock.nodeType !== 'table') {
            this.zone.run(() => {
              if (tblBlk) this.hoveredBlock = tblBlk;
              this.syncObservedHoverDom(this.hoveredBlock?.dom ?? null);
              this.activeTableCtx = refreshedTbl;
              this.tableGeom = refreshedGeom;
              this.cdr.markForCheck();
            });
          }
          return;
        }
      }
    }

    let info = resolveHoveredBlock(this.editor.view, clientX, clientY);
    let nextTbl: ActiveTableContext | null = null;

    if (info && info.nodeType === 'table') {
      // Strictly bind table controls to the hovered table only
      nextTbl = resolveTableContextAt(this.editor.view, clientX, clientY, info.pos);
    } else if (!info) {
      // Pointer may be in the table's handle zone (left/top "..." or top-right grid button)
      nextTbl = resolveTableContextAt(this.editor.view, clientX, clientY);
      if (nextTbl) {
        const tVis = getBlockVisualRect({ nodeType: 'table', badge: 'Table', dom: nextTbl.tableDom });
        info = resolveHoveredBlock(this.editor.view, tVis.left + 12, tVis.top + 12);
      } else if (this.typingHidden) {
        nextTbl = resolveTableContextFromSelection(this.editor.view);
      }
    }
    // When info is a non-table block (e.g. Code / P / Heading), nextTbl stays null -> zero dual-block UI overlap!

    const prevTbl = this.activeTableCtx;
    const tblChanged =
      (nextTbl?.tablePos ?? -1) !== (prevTbl?.tablePos ?? -1) ||
      (nextTbl?.rowIndex ?? -1) !== (prevTbl?.rowIndex ?? -1) ||
      (nextTbl?.colIndex ?? -1) !== (prevTbl?.colIndex ?? -1) ||
      (nextTbl?.colAlign ?? null) !== (prevTbl?.colAlign ?? null);
    const nextTblGeom = nextTbl ? computeTableOverlayGeometry(nextTbl, pageEl) : null;

    if (!info) {
      if (this.hoveredBlock || tblChanged) {
        this.zone.run(() => {
          this.hoveredBlock = null;
          this.syncObservedHoverDom(null);
          this.activeTableCtx = nextTbl;
          this.tableGeom = nextTblGeom;
          this.cdr.markForCheck();
        });
      }
      return;
    }

    const nextInfo = info;
    const prev = this.hoveredBlock;
    const sameBlock = prev && prev.pos === nextInfo.pos && prev.nodeType === nextInfo.nodeType && prev.badge === nextInfo.badge;
    const geomChanged = this.syncBlockOverlayBox(nextInfo, pageEl);
    if (!sameBlock || geomChanged || tblChanged) {
      this.zone.run(() => {
        this.hoveredBlock = nextInfo;
        this.syncObservedHoverDom(nextInfo.dom);
        this.activeTableCtx = nextTbl;
        this.tableGeom = nextTblGeom;
        this.cdr.markForCheck();
      });
    }
  }

  private syncObservedHoverDom(dom: HTMLElement | null): void {
    const ro = this.layoutResizeObserver;
    if (!ro) return;
    if (this.observedHoverDom === dom) return;
    if (this.observedHoverDom) {
      try {
        ro.unobserve(this.observedHoverDom);
      } catch {}
      this.observedHoverDom = null;
    }
    if (dom && dom.isConnected) {
      try {
        ro.observe(dom);
        this.observedHoverDom = dom;
      } catch {}
    }
  }

  /**
   * 统一驱动所有悬浮框与控件的几何自适配（单帧 rAF 合并）：
   * 覆盖所有块类型（段落、标题、表格、代码块、图片、引用、列表、待办、HTML/MD 原文块）在
   * 打字、中文输入法组合、粘贴、撤销/重做、表格扩缩/列操作、图片加载/缩放、版心宽窄切换、
   * 窗口缩放、表格内部横向滚动等一切尺寸变更后的实时贴合，彻底杜绝内容“逃出”悬浮边框。
   */
  private scheduleOverlayGeometrySync(): void {
    if (this.overlaySyncRafId || !this.editor || this.isDraggingBlock || this.tableDragAxis) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.overlaySyncRafId = requestAnimationFrame(() => {
        this.overlaySyncRafId = 0;
        this.syncAllActiveOverlaysGeometry();
      });
    });
  }

  private syncAllActiveOverlaysGeometry(): void {
    const ed = this.editor;
    const pageEl = this.pageRef?.nativeElement;
    if (!ed || !pageEl || this.isDraggingBlock || this.tableDragAxis) {
      return;
    }

    let dirty = false;

    // 1. 同步表格悬浮控件（行/列三点手柄、轴高亮、右上角网格按钮）
    if (this.activeTableCtx) {
      let nextCtx = resolveTableContextFromSelection(ed.view);
      if (!nextCtx || nextCtx.tablePos !== this.activeTableCtx.tablePos) {
        const tablePos = this.activeTableCtx.tablePos;
        const dom = tablePos <= ed.state.doc.content.size ? ed.view.nodeDOM(tablePos) : null;
        const tableDom =
          dom instanceof HTMLTableElement
            ? dom
            : dom instanceof HTMLElement
              ? (dom.querySelector('table') as HTMLTableElement | null)
              : null;
        if (tableDom && tableDom.isConnected) {
          const tr = tableDom.getBoundingClientRect();
          const probed = resolveTableContextAt(ed.view, this.lastPointerX, this.lastPointerY, tablePos)
            || resolveTableContextAt(ed.view, tr.left + 12, tr.top + 12, tablePos);
          if (probed) {
            nextCtx = probed;
          }
        }
      }

      if (nextCtx) {
        const nextGeom = computeTableOverlayGeometry(nextCtx, pageEl);
        const prevGeom = this.tableGeom;
        const geomDiff =
          !prevGeom ||
          !nextGeom ||
          prevGeom.tableTop !== nextGeom.tableTop ||
          prevGeom.tableLeft !== nextGeom.tableLeft ||
          prevGeom.tableWidth !== nextGeom.tableWidth ||
          prevGeom.tableHeight !== nextGeom.tableHeight ||
          prevGeom.rowHandleTop !== nextGeom.rowHandleTop ||
          prevGeom.colHandleLeft !== nextGeom.colHandleLeft ||
          prevGeom.gridBtnLeft !== nextGeom.gridBtnLeft ||
          prevGeom.gridBtnTop !== nextGeom.gridBtnTop;
        if (geomDiff || nextCtx !== this.activeTableCtx) {
          this.activeTableCtx = nextCtx;
          this.tableGeom = nextGeom;
          dirty = true;
        }
      } else if (!this.tableMenuMode && !this.tableGridOpen) {
        this.activeTableCtx = null;
        this.tableGeom = null;
        dirty = true;
      }
    }

    // 2. 同步当前悬浮块结构框（覆盖所有 Markdown 块类型，自动修复 ProseMirror 替换 DOM 后的断联引用）
    if (this.hoveredBlock) {
      let blk = this.hoveredBlock;
      if (blk.nodeType === 'table' && this.activeTableCtx?.tableDom.isConnected) {
        if (blk.dom !== this.activeTableCtx.tableDom || blk.pos !== this.activeTableCtx.tablePos) {
          blk = {
            ...blk,
            pos: this.activeTableCtx.tablePos,
            end: this.activeTableCtx.tableEnd,
            dom: this.activeTableCtx.tableDom,
          };
          this.hoveredBlock = blk;
          dirty = true;
        }
      } else if (!blk.dom.isConnected) {
        // 节点被事务替换（如撤销、类型转换、列删除等）时按位置重新绑定真实 DOM
        const safePos = Math.min(blk.pos, Math.max(0, ed.state.doc.content.size - 1));
        const liveNode = ed.state.doc.nodeAt(safePos);
        const liveDom = liveNode ? resolveBlockWrapperDom(ed.view, safePos) : null;
        if (liveNode && liveDom && liveDom.isConnected) {
          blk = {
            ...blk,
            pos: safePos,
            end: safePos + liveNode.nodeSize,
            dom: liveDom,
          };
          this.hoveredBlock = blk;
          dirty = true;
        } else {
          this.hoveredBlock = null;
          this.syncObservedHoverDom(null);
          dirty = true;
        }
      }

      if (this.hoveredBlock) {
        this.syncObservedHoverDom(this.hoveredBlock.dom);
        if (this.syncBlockOverlayBox(this.hoveredBlock, pageEl)) {
          dirty = true;
        }
      }
    } else {
      this.syncObservedHoverDom(null);
    }

    // 3. 同步空行 "+" 入口与自定义光标
    if (this.emptyLinePlusVisible) {
      this.updateFocusedEmptyLinePlus();
    }

    // 4. 同步远程协作者激活块边框与防截断光标姓名牌
    if (this.syncPeerBlockOutlines(pageEl)) {
      dirty = true;
    }

    if (dirty) {
      this.zone.run(() => this.cdr.markForCheck());
    }
  }

  public get tableAxisHighlightRadius(): string {
    const ctx = this.activeTableCtx;
    if (!ctx || !this.tableHighlightAxis) return '0';
    if (this.tableHighlightAxis === 'row') {
      const first = ctx.rowIndex === 0;
      const last = ctx.rowIndex === ctx.rowCount - 1;
      if (first && last) return '8px';
      if (first) return '8px 8px 0 0';
      if (last) return '0 0 8px 8px';
      return '0';
    }
    const first = ctx.colIndex === 0;
    const last = ctx.colIndex === ctx.colCount - 1;
    if (first && last) return '8px';
    if (first) return '8px 0 0 8px';
    if (last) return '0 8px 8px 0';
    return '0';
  }

  private syncBlockOverlayBox(info: HoveredBlockInfo, pageEl: HTMLElement): boolean {
    const pageRect = pageEl.getBoundingClientRect();
    const { top: visTop, left: visLeft, right: visRight, bottom: visBottom } = getBlockVisualRect(info);

    let padLeft = 0;
    let padRight = 0;
    let padTop = 0;
    let padBottom = 0;
    if (!info.flushFrame) {
      padLeft = 14;
      if (info.nodeType === 'listItem') {
        padLeft = info.parentType === 'orderedList' ? 36 : 30;
      } else if (info.nodeType === 'taskItem') {
        padLeft = 12;
      }
      padRight = 14;
      padTop = info.nodeType === 'horizontalRule' ? 10 : 6;
      padBottom = info.nodeType === 'horizontalRule' ? 10 : 6;
    }

    const nextTop = Math.round(visTop - pageRect.top - padTop);
    const nextLeft = Math.round(visLeft - pageRect.left - padLeft);
    const nextRight = Math.round(visRight - pageRect.left + padRight);
    const nextBottom = Math.round(visBottom - pageRect.top + padBottom);
    const nextWidth = Math.max(8, nextRight - nextLeft);
    const nextHeight = Math.max(8, nextBottom - nextTop);
    const visHeight = Math.max(1, visBottom - visTop);

    // Keep the gap between the left + / ⋮⋮ handle and the visible hover border identical across all blocks
    const scrollerRect = this.getEffectiveScrollerEl()?.getBoundingClientRect();
    const minLeftInPage = scrollerRect
      ? Math.round(scrollerRect.left - pageRect.left + 6)
      : 4;
    const fullGutterOffset = 46; // 38px (18px + 2px + 18px) + 8px breathing gap before border
    const compactGutterOffset = 26; // 18px (⋮⋮ only) + 8px breathing gap before border
    const nextCompact = nextLeft - fullGutterOffset < minLeftInPage;
    const nextHandleLeft = nextCompact
      ? Math.max(minLeftInPage, nextLeft - compactGutterOffset)
      : nextLeft - fullGutterOffset;

    // Top-align the left gutter (+ / ⋮⋮ / 🗑) with the top edge of the right-side block badge (blockOutlineTop - 19)
    const nextHandleTop = nextTop - 19;

    const changed =
      nextTop !== this.blockOutlineTop ||
      nextLeft !== this.blockOutlineLeft ||
      nextWidth !== this.blockOutlineWidth ||
      nextHeight !== this.blockOutlineHeight ||
      nextHandleTop !== this.blockHandleTop ||
      nextHandleLeft !== this.blockHandleLeft ||
      nextCompact !== this.blockGutterCompact;

    this.blockOutlineTop = nextTop;
    this.blockOutlineLeft = nextLeft;
    this.blockOutlineWidth = nextWidth;
    this.blockOutlineHeight = nextHeight;
    this.blockHandleTop = nextHandleTop;
    this.blockHandleLeft = nextHandleLeft;
    this.blockGutterCompact = nextCompact;
    return changed;
  }

  public onGutterMouseEnter(): void {
    if (!this.isGutterHovered) {
      this.isGutterHovered = true;
      this.cdr.markForCheck();
    }
  }

  public onGutterMouseLeave(): void {
    if (this.isGutterHovered) {
      this.isGutterHovered = false;
      this.cdr.markForCheck();
    }
  }

  public onBlockBadgeMouseDown(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.badgeWasMenuOpenOnDown = Boolean(
      this.hoveredBlock && this.isGlassMenuCurrentlyOpen(`block:${this.hoveredBlock.pos}`),
    );
  }

  public toggleBlockMenuFromBadge(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const wasOpen = this.badgeWasMenuOpenOnDown;
    this.badgeWasMenuOpenOnDown = false;
    if (!this.hoveredBlock) return;
    const menuKey = `block:${this.hoveredBlock.pos}`;
    if (wasOpen || this.isGlassMenuCurrentlyOpen(menuKey)) {
      this.closeGlassMenu();
      this.cdr.markForCheck();
      return;
    }
    const targetRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.openBlockMenuAt(this.hoveredBlock, targetRect.left, targetRect.bottom + 6);
  }

  private buildBlockGlassMenuItems(block: HoveredBlockInfo): MenuDataItem[] {
    const items: MenuDataItem[] = [
      {
        label: this.i18n.t('note.block.menu.moveUp'),
        action: 'block-move-up',
        iconName: 'arrow-up',
        handle: () => this.onBlockMoveStep(-1, block),
      },
      {
        label: this.i18n.t('note.block.menu.moveDown'),
        action: 'block-move-down',
        iconName: 'arrow-down',
        handle: () => this.onBlockMoveStep(1, block),
      },
      {
        label: this.i18n.t('note.block.menu.duplicate'),
        action: 'block-duplicate',
        iconName: 'copy',
        divider: true,
        handle: () => this.onBlockDuplicate(block),
      },
      {
        label: this.i18n.t('note.block.menu.copyMd'),
        action: 'block-copy-md',
        iconName: 'edit',
        handle: () => this.onBlockCopyMarkdown(block),
      },
    ];

    if (block.canTurnInto) {
      const turnTargets: Array<{ kind: TurnIntoKind; badge: string; label: string }> = [
        { kind: 'p', badge: 'P', label: this.i18n.t('note.block.menu.toP') },
        { kind: 'h1', badge: 'H1', label: this.i18n.t('note.block.menu.toH1') },
        { kind: 'h2', badge: 'H2', label: this.i18n.t('note.block.menu.toH2') },
        { kind: 'h3', badge: 'H3', label: this.i18n.t('note.block.menu.toH3') },
        { kind: 'bullet', badge: 'Bullet', label: this.i18n.t('note.block.menu.toBullet') },
        { kind: 'ordered', badge: 'Number', label: this.i18n.t('note.block.menu.toOrdered') },
        { kind: 'todo', badge: 'Todo', label: this.i18n.t('note.block.menu.toTodo') },
        { kind: 'quote', badge: 'Quote', label: this.i18n.t('note.block.menu.toQuote') },
        { kind: 'code', badge: 'Code', label: this.i18n.t('note.block.menu.toCode') },
      ];
      turnTargets.forEach((t, idx) => {
        items.push({
          label: t.label,
          action: `turn-into-${t.kind}`,
          iconName: 'transform',
          divider: idx === 0,
          checked: block.badge === t.badge,
          handle: () => this.onBlockTurnInto(t.kind, block),
        });
      });
    }

    items.push({
      label: this.i18n.t('note.block.menu.delete'),
      action: 'block-delete',
      iconName: 'delete',
      danger: true,
      divider: true,
      handle: () => this.onBlockDelete(block),
    });
    return items;
  }

  private openBlockMenuAt(
    block: HoveredBlockInfo,
    x: number,
    y: number,
    options?: { deferClick?: boolean; sourceEvent?: MouseEvent },
  ): void {
    const menuKey = `block:${block.pos}`;
    const items = this.buildBlockGlassMenuItems(block);
    this.zone.run(() => {
      this.blockMenuTarget = block;
      this.blockMenuVisible = true;
      this.tableMenuMode = null;
      this.tableMenuCtx = null;
      this.tableHighlightAxis = null;
      this.openGlassMenuAt(menuKey, items, x, y, options);
    });
  }

  public onQuickAddBlockBelow(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.editor || !this.hoveredBlock) return;

    const targetBlock = this.hoveredBlock;
    const node = this.editor.state.doc.nodeAt(targetBlock.pos);
    const isAlreadyEmptyPara =
      node?.type.name === 'paragraph' && node.content.size === 0;

    let ok = false;
    if (isAlreadyEmptyPara) {
      const posInside = Math.min(this.editor.state.doc.content.size - 1, targetBlock.pos + 1);
      this.editor.chain().focus().setTextSelection(posInside).run();
      ok = true;
    } else {
      ok = insertBlockAfter(this.editor, targetBlock);
    }

    if (ok) {
      this.typingHidden = true;
      this.hoveredBlock = null;
      this.isGutterHovered = false;
      this.closeGlassMenu();
      this.closeBlockDeleteConfirm();
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        this.updateFocusedEmptyLinePlus();
        this.openBlockPickerAtCaret();
      });
    }
  }

  public onQuickDeleteBlock(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.editor || !this.hoveredBlock || this.readonly) return;

    const target = this.hoveredBlock;
    const node = this.editor.state.doc.nodeAt(target.pos);

    if (isBlockNodeEmpty(node)) {
      this.closeBlockDeleteConfirm();
      this.closeGlassMenu();
      this.closeTableGridPopover();
      deleteBlockAtomically(this.editor.view, target);
      if (target.nodeType === 'table') {
        this.activeTableCtx = null;
        this.tableGeom = null;
      }
      this.hoveredBlock = null;
      this.isGutterHovered = false;
      this.cdr.markForCheck();
      return;
    }

    // 含内容块：在点击处弹出轻量毛玻璃二次确认气泡（无遮罩）
    if (this.blockDeleteConfirmOpen && this.blockDeleteConfirmTarget?.pos === target.pos) {
      this.closeBlockDeleteConfirm();
      return;
    }
    this.closeGlassMenu();
    this.closeTableGridPopover();
    this.bubbleVisible = false;
    this.slashVisible = false;

    const btnEl = event.currentTarget as HTMLElement | null;
    const rect = btnEl?.getBoundingClientRect();
    this.blockDeleteConfirmTarget = target;
    this.blockDeleteConfirmTitle = getBlockDeleteConfirmTitle(target);
    this.blockDeleteConfirmAnchor = rect
      ? {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        }
      : null;
    this.blockDeleteConfirmX = rect ? Math.round(rect.right) : Math.round(event.clientX);
    this.blockDeleteConfirmY = rect ? Math.round(rect.top + rect.height / 2) : Math.round(event.clientY);
    this.blockDeleteConfirmOpen = true;
    this.cdr.markForCheck();
  }

  public confirmDeleteBlock(): void {
    const target = this.blockDeleteConfirmTarget;
    this.closeBlockDeleteConfirm();
    if (!this.editor || !target || this.readonly) return;
    deleteBlockAtomically(this.editor.view, target);
    if (target.nodeType === 'table') {
      this.activeTableCtx = null;
      this.tableGeom = null;
    }
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    this.cdr.markForCheck();
  }

  public closeBlockDeleteConfirm(): void {
    if (!this.blockDeleteConfirmOpen && !this.blockDeleteConfirmTarget) return;
    this.blockDeleteConfirmOpen = false;
    this.blockDeleteConfirmTarget = null;
    this.blockDeleteConfirmAnchor = null;
    this.cdr.markForCheck();
  }

  public onDragHandleMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || !this.editor || !this.hoveredBlock || this.readonly) return;
    event.preventDefault();
    event.stopPropagation();

    const editor = this.editor;
    const pageEl = this.pageRef?.nativeElement;
    const scrollerEl = this.getEffectiveScrollerEl();
    if (!pageEl) return;

    const sourceBlock = this.hoveredBlock;
    const wasSameMenuOpen = this.isGlassMenuCurrentlyOpen(`block:${sourceBlock.pos}`);
    const handleBtnRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    let snapshot: DragSessionSnapshot | null = null;
    let lastTargetKey = '';
    let currentClientY = startY;

    const stopAutoScroll = () => {
      if (this.dragAutoScrollRaf) {
        cancelAnimationFrame(this.dragAutoScrollRaf);
        this.dragAutoScrollRaf = 0;
      }
    };

    const stripDragDomStylesNow = () => {
      setBlockDragDecorations(editor.view, null);
    };

    const animateDragDomReturn = () => {
      if (!snapshot) {
        setBlockDragDecorations(editor.view, null);
        return;
      }
      const returnEntries = snapshot.siblings.map((s) => ({
        from: s.pos,
        to: s.end,
        className: 'rc-pm-drag-sibling',
        style: 'transform: translate3d(0, 0, 0); opacity: 1;',
      }));
      setBlockDragDecorations(editor.view, returnEntries);
      let cleaned = false;
      const finish = () => {
        if (cleaned) return;
        cleaned = true;
        clearTimeout(timer);
        setBlockDragDecorations(editor.view, null);
      };
      const timer = setTimeout(finish, 240);
      this.cleanupDropFlip?.();
      this.cleanupDropFlip = finish;
    };

    const applyLiveDisplacement = (target: BlockDropTarget | null) => {
      if (!snapshot) return { isSameContainerLive: false, sourceDy: 0 };
      const disp = computeLiveSiblingOffsets(snapshot, sourceBlock, target);
      const entries = buildLiveDragDecorationEntries(snapshot, disp.sourceDy, disp.siblingOffsets);
      setBlockDragDecorations(editor.view, entries);
      return disp;
    };

    const updateDragAt = (clientX: number, clientY: number, forceSync = false) => {
      const gx = Math.round(clientX + 14);
      const gy = Math.round(clientY - 14);
      const ghostEl = this.dragGhostRef?.nativeElement;
      if (ghostEl) {
        ghostEl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
      }

      if (!snapshot) return;
      const pageRect = pageEl.getBoundingClientRect();
      const pointerYInPage = clientY - pageRect.top;
      const nearest = findNearestDropTarget(snapshot.targets, pointerYInPage);
      const nextKey = nearest
        ? `${nearest.parentPos}:${nearest.insertPos}:${nearest.depth}:${nearest.isNoOp ? 1 : 0}`
        : 'none';

      if (forceSync || nextKey !== lastTargetKey) {
        lastTargetKey = nextKey;
        const disp = applyLiveDisplacement(nearest);
        this.zone.run(() => {
          this.dragGhostX = gx;
          this.dragGhostY = gy;
          this.activeDropTarget = nearest;
          this.dragSourceOffsetY = Math.round(disp.sourceDy);
          this.dragLiveSameContainer = disp.isSameContainerLive;
          this.cdr.markForCheck();
        });
      }
    };

    const tickAutoScroll = () => {
      if (!dragging || !scrollerEl) {
        this.dragAutoScrollRaf = 0;
        return;
      }
      const sr = scrollerEl.getBoundingClientRect();
      const edge = 64;
      let delta = 0;
      if (currentClientY < sr.top + edge) {
        delta = -Math.ceil(((sr.top + edge - currentClientY) / edge) * 14);
      } else if (currentClientY > sr.bottom - edge) {
        delta = Math.ceil(((currentClientY - (sr.bottom - edge)) / edge) * 14);
      }
      if (delta !== 0) {
        scrollerEl.scrollTop += delta;
        updateDragAt(this.lastPointerX, currentClientY);
      }
      this.dragAutoScrollRaf = requestAnimationFrame(tickAutoScroll);
    };

    const cleanup = (stripDomImmediately = true) => {
      stopAutoScroll();
      window.removeEventListener('mousemove', onWinMove, true);
      window.removeEventListener('mouseup', onWinUp, true);
      window.removeEventListener('keydown', onWinKeyDown, true);
      document.body.style.cursor = '';
      if (stripDomImmediately) {
        stripDragDomStylesNow();
      }
      this.cleanupActiveDrag = null;
    };

    const cancelDrag = () => {
      animateDragDomReturn();
      cleanup(false);
      this.zone.run(() => {
        this.isDraggingBlock = false;
        this.dragSourceBlock = null;
        this.activeDropTarget = null;
        this.dragSourceOffsetY = 0;
        this.dragLiveSameContainer = false;
        this.isGutterHovered = false;
        this.cdr.markForCheck();
      });
    };

    const onWinKeyDown = (ke: KeyboardEvent) => {
      if (ke.key === 'Escape') {
        ke.preventDefault();
        cancelDrag();
      }
    };

    const onWinMove = (me: MouseEvent) => {
      this.lastPointerX = me.clientX;
      this.lastPointerY = me.clientY;
      currentClientY = me.clientY;

      if (!dragging) {
        if (Math.hypot(me.clientX - startX, me.clientY - startY) < 4) return;
        dragging = true;
        this.cleanupDropFlip?.();
        this.cleanupDropFlip = null;
        document.body.style.cursor = 'grabbing';
        this.hideCustomCaret();

        // Snapshot unshifted layout rects ONCE at drag start (prevents jitter & keeps mousemove reflow-free)
        snapshot = createDragSessionSnapshot(editor.view, sourceBlock, pageEl.getBoundingClientRect());
        setBlockDragDecorations(
          editor.view,
          buildLiveDragDecorationEntries(snapshot, 0, new Map()),
        );

        this.zone.run(() => {
          this.closeGlassMenu();
          this.isDraggingBlock = true;
          this.dragSourceBlock = sourceBlock;
          this.dragGhostX = Math.round(me.clientX + 14);
          this.dragGhostY = Math.round(me.clientY - 14);
          this.dragSourceOffsetY = 0;
          this.dragLiveSameContainer = true;
          this.cdr.markForCheck();
        });
        if (!this.dragAutoScrollRaf) {
          this.dragAutoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }
        updateDragAt(me.clientX, me.clientY, true);
        return;
      }

      updateDragAt(me.clientX, me.clientY);
    };

    const onWinUp = () => {
      const chosenTarget = this.activeDropTarget;

      if (!dragging) {
        cleanup(true);
        // Short click on ⋮⋮ toggles the Notion-style Block Action Menu
        this.zone.run(() => {
          if (wasSameMenuOpen) {
            this.closeGlassMenu();
            this.cdr.markForCheck();
          } else {
            this.openBlockMenuAt(sourceBlock, handleBtnRect.left, handleBtnRect.bottom + 6, { deferClick: true });
          }
        });
        return;
      }

      if (chosenTarget && !chosenTarget.isNoOp) {
        // Capture live on-screen rects (including mid-flight CSS transforms) BEFORE resetting styles
        const beforeRects = captureBlockFlipRects(editor.view);
        const movedBeforeTop = snapshot?.sourceDom
          ? snapshot.sourceDom.getBoundingClientRect().top
          : null;
        cleanup(true);
        const insertedPos = moveBlockAtomically(editor.view, sourceBlock, chosenTarget, false);
        if (insertedPos !== null) {
          this.cleanupDropFlip?.();
          this.cleanupDropFlip = runDropFlipSettle(
            editor.view,
            beforeRects,
            insertedPos,
            movedBeforeTop,
            0.44,
          );
        }
      } else {
        animateDragDomReturn();
        cleanup(false);
      }

      this.zone.run(() => {
        this.isDraggingBlock = false;
        this.dragSourceBlock = null;
        this.activeDropTarget = null;
        this.dragSourceOffsetY = 0;
        this.dragLiveSameContainer = false;
        this.hoveredBlock = null;
        this.isGutterHovered = false;
        this.cdr.markForCheck();
      });
    };

    this.cleanupActiveDrag = () => cleanup(true);
    this.zone.runOutsideAngular(() => {
      window.addEventListener('mousemove', onWinMove, true);
      window.addEventListener('mouseup', onWinUp, true);
      window.addEventListener('keydown', onWinKeyDown, true);
    });
  }

  public onBlockTurnInto(kind: TurnIntoKind, explicitTarget?: HoveredBlockInfo | null): void {
    const target = explicitTarget || this.blockMenuTarget;
    if (!this.editor || !target) return;
    this.closeGlassMenu();
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    turnBlockInto(this.editor, target, kind);
    this.cdr.markForCheck();
  }

  public onBlockMoveStep(direction: -1 | 1, explicitTarget?: HoveredBlockInfo | null): void {
    const target = explicitTarget || this.blockMenuTarget;
    if (!this.editor || !target) return;
    this.closeGlassMenu();
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    const beforeRects = captureBlockFlipRects(this.editor.view);
    const srcWrapper = resolveBlockWrapperDom(this.editor.view, target.pos);
    const movedBeforeTop = srcWrapper ? srcWrapper.getBoundingClientRect().top : null;
    const insertedPos = moveBlockByStep(this.editor.view, target, direction);
    if (insertedPos !== null) {
      this.cleanupDropFlip?.();
      this.cleanupDropFlip = runDropFlipSettle(
        this.editor.view,
        beforeRects,
        insertedPos,
        movedBeforeTop,
      );
    }
    this.cdr.markForCheck();
  }

  public onBlockDuplicate(explicitTarget?: HoveredBlockInfo | null): void {
    const target = explicitTarget || this.blockMenuTarget;
    if (!this.editor || !target) return;
    this.closeGlassMenu();
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    duplicateBlockAtomically(this.editor.view, target);
    this.cdr.markForCheck();
  }

  public onBlockCopyMarkdown(explicitTarget?: HoveredBlockInfo | null): void {
    const target = explicitTarget || this.blockMenuTarget;
    if (!target) return;
    const nodeJson = target.node.toJSON() as PmJsonNode;
    let docContent: PmJsonNode[] = [nodeJson];
    if (target.nodeType === 'taskItem') {
      docContent = [{ type: 'taskList', content: [nodeJson] }];
    } else if (target.nodeType === 'listItem') {
      const wrapper = target.parentType === 'orderedList' ? 'orderedList' : 'bulletList';
      docContent = [{ type: wrapper, content: [nodeJson] }];
    }
    const md = pmJsonToMarkdown({ type: 'doc', content: docContent });
    navigator.clipboard?.writeText(md).catch(() => {});
    this.closeGlassMenu();
    this.cdr.markForCheck();
  }

  public onBlockDelete(explicitTarget?: HoveredBlockInfo | null): void {
    const target = explicitTarget || this.blockMenuTarget;
    if (!this.editor || !target) return;
    this.closeGlassMenu();
    this.hoveredBlock = null;
    this.isGutterHovered = false;
    deleteBlockAtomically(this.editor.view, target);
    this.cdr.markForCheck();
  }

  // ==================== Font-Size-Matched Custom Caret ====================

  private hideCustomCaret(): void {
    clearTimeout(this.caretBlinkTimer);
    this.caretBlinkTimer = null;
    if (this.caretRafId) {
      cancelAnimationFrame(this.caretRafId);
      this.caretRafId = 0;
    }
    if (this.customCaretVisible || this.customCaretBlinking) {
      this.zone.run(() => {
        this.customCaretVisible = false;
        this.customCaretBlinking = false;
        this.cdr.markForCheck();
      });
    }
  }

  private scheduleCustomCaretUpdate(resetBlink: boolean): void {
    if (this.caretRafId) {
      cancelAnimationFrame(this.caretRafId);
    }
    this.caretRafId = requestAnimationFrame(() => {
      this.caretRafId = 0;
      this.updateCustomCaretNow(resetBlink);
    });
  }

  private updateCustomCaretNow(resetBlink: boolean): void {
    const ed = this.editor;
    const pageEl = this.pageRef?.nativeElement;
    if (!ed || !pageEl || this.readonly || this.isComposing || this.isDraggingBlock || !ed.view.hasFocus()) {
      this.hideCustomCaret();
      return;
    }

    const { selection } = ed.state;
    if (!selection.empty || 'node' in selection || !selection.$from.parent.inlineContent) {
      this.hideCustomCaret();
      return;
    }

    let coords: { left: number; right: number; top: number; bottom: number };
    try {
      coords = ed.view.coordsAtPos(selection.from);
    } catch {
      this.hideCustomCaret();
      return;
    }

    const pageRect = pageEl.getBoundingClientRect();
    let fontSize = 16;
    let centerY = (coords.top + coords.bottom) / 2;

    try {
      const domAt = ed.view.domAtPos(selection.from);
      const node = domAt.node;
      const el = node instanceof Element ? node : node.parentElement;

      if (el) {
        // Hide if cursor inside horizontally scrolled code block is clipped outside its visible box
        const codePre = el.closest('pre.rc-pm-code-pre');
        if (codePre) {
          const preRect = codePre.getBoundingClientRect();
          if (coords.left < preRect.left - 1 || coords.left > preRect.right + 1) {
            this.hideCustomCaret();
            return;
          }
        }
        fontSize = parseFloat(getComputedStyle(el).fontSize) || 16;
      }

      // Use adjacent single-character glyph rect for exact optical vertical alignment on CJK / Latin / headings
      if (node.nodeType === Node.TEXT_NODE && node.textContent && node.textContent.length > 0) {
        const len = node.textContent.length;
        const off = domAt.offset;
        const candidates: Array<[number, number]> = [];
        if (off > 0) candidates.push([off - 1, off]);
        if (off < len) candidates.push([off, off + 1]);
        for (const [s, e] of candidates) {
          const range = document.createRange();
          range.setStart(node, s);
          range.setEnd(node, e);
          const cr = range.getBoundingClientRect();
          if (
            cr.height > 4 &&
            cr.height < fontSize * 2.4 &&
            cr.top >= coords.top - 4 &&
            cr.bottom <= coords.bottom + 4
          ) {
            centerY = (cr.top + cr.bottom) / 2;
            break;
          }
        }
      }
    } catch {}

    const nextHeight = Math.max(14, Math.round(fontSize * 1.24));
    const nextTop = Math.round(centerY - pageRect.top - nextHeight / 2);
    const nextLeft = Math.max(0, Math.round(coords.left - pageRect.left));

    this.zone.run(() => {
      this.customCaretVisible = true;
      this.customCaretLeft = nextLeft;
      this.customCaretTop = nextTop;
      this.customCaretHeight = nextHeight;
      if (resetBlink) {
        this.customCaretBlinking = false;
        clearTimeout(this.caretBlinkTimer);
        this.caretBlinkTimer = setTimeout(() => {
          this.caretBlinkTimer = null;
          if (this.customCaretVisible) {
            this.zone.run(() => {
              this.customCaretBlinking = true;
              this.cdr.markForCheck();
            });
          }
        }, 460);
      }
      this.cdr.markForCheck();
    });
  }

  public finishSectionEdit(): void {
    const flushed = this.flushPendingMarkdown();
    if (flushed !== null) {
      this.markdownChange.emit(flushed);
    }
    this.sectionDone.emit();
  }
}
