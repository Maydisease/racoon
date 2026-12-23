import {ThemeService} from '../../../../share/theme/theme.service';
import {
  AfterViewInit,
  ApplicationRef,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  createComponent,
  ElementRef,
  EnvironmentInjector,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  Renderer2,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import {CdkOverlayOrigin} from '@angular/cdk/overlay';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {Subscription} from 'rxjs';
import {MenuDataItem} from '../../../../share/components/contextMenu/contextMenu.component';
import {ImageLightboxService} from '../../../../share/components/imageLightbox/image-lightbox.service';
import {copyImageToNativeClipboard} from '../../../../share/utils/image-clipboard';
import {NoteActivationScheduler} from '../../shared/note-activation.scheduler';
import {
  CompactTocStore,
  getStreamSectionText,
  getTocItemAt,
  MarkdownReadStats,
  MarkdownService,
  MarkdownStreamSection,
  MarkdownTocItem,
  MarkdownTocList,
  PreparedMarkdownRender
} from "../../../../share/services/markdown.service";
import {DEFERRED_SLICE_CHARS, HighlightService, MAX_HIGHLIGHT_CHARS} from "../../../../share/services/highlight.service";
import {SEARCH_MODE, SearchPanelService} from "../../searchPanel/searchPanel.service";
import {NoteService} from "../../note.service";
import {db, NoteItem} from "../../../../share/services/db.service";
import {markdownToolDirective} from "./markdown.directive";
import {invoke} from "@tauri-apps/api/tauri";
import {open as openExternal} from "@tauri-apps/api/shell";
import {clipboard} from "@tauri-apps/api";
import {isEditableKeyboardEvent} from "../../../../share/utils/keyboard.util";
import {isConflictCopyTitle} from "../../../../share/utils/conflict-diff.util";
import {I18nService} from "../../../../share/i18n";
import {WysiwygEditorComponent} from "../wysiwyg/wysiwyg-editor.component";

export interface MarkdownReaderMeta {
  docKey: string;
  fileName: string;
  path?: string;
  dirPath?: string;
  sizeBytes?: number;
  modifiedMs?: number;
  isDiskFile: boolean;
  saving?: boolean;
}

const EMPTY_PLACEHOLDER = 'Start typing your journal entry...';
const FRAME_BUDGET_MS = 6.5;
const COLLAPSED_CODE_HEIGHT = 480;
const MAX_ANIMATED_CODE_HEIGHT = 2600;
const VIRTUAL_HYDRATE_ABOVE_PX = 1600;
const VIRTUAL_HYDRATE_BELOW_PX = 2400;
const VIRTUAL_FAST_LOOKAHEAD_PX = 4800;
const VIRTUAL_RECYCLE_DISTANCE_PX = 7000;
const VIRTUAL_MAX_HYDRATED_SLOTS = 12;
const VIRTUAL_HARD_MAX_HYDRATED_SLOTS = 20;
const VIRTUAL_HTML_CACHE_LIMIT = 28;
const MAX_LIVE_SECTION_EDITORS = 3;
const MAX_SECTION_WYSIWYG_CHARS = 120_000;
const SECTION_DEMOTE_DISTANCE_PX = 2400;
const MAX_VIRTUAL_MARKS_PER_SLOT = 1500;
export const SEARCH_OVERVIEW_BINS = 360;
const VSEARCH_SKIP_SELECTOR =
  '.doc-actions, .reader-readonly-badge, .code-copy-btn, .code-fold-bar, .hljs-line-numbers, .code-head-bar, .md-long-omitted';

export interface MarkdownSearchOverview {
  keyword: string;
  total: number;
  currentIndex: number;
  activeRatio: number;
  bins: Uint32Array;
  binFirstGlobalIdx: Int32Array;
  maxBinCount: number;
  version: number;
}

function stripHtmlCommentsFast(text: string): string {
  if (!text.includes('<!--')) {
    return text;
  }
  let out = '';
  let pos = 0;
  while (pos < text.length) {
    const open = text.indexOf('<!--', pos);
    if (open === -1) {
      out += text.slice(pos);
      break;
    }
    out += text.slice(pos, open);
    const close = text.indexOf('-->', open + 4);
    if (close === -1) {
      break;
    }
    pos = close + 3;
  }
  return out;
}

const RE_HEADING_QUOTE = /^[ \t]*(?:#{1,6}[ \t]+|>[ \t]*)+/gm;
const RE_MD_LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
const RE_INLINE_CODE = /`([^`\n]+)`/g;
const RE_BOLD = /\*\*([^*\n]+)\*\*/g;
const RE_STRIKE = /~~([^~\n]+)~~/g;
const RE_ITALIC = /\*([^*\n]+)\*/g;

function cleanProseChunkForSearch(chunk: string): string {
  let s = chunk.includes('<!--') ? stripHtmlCommentsFast(chunk) : chunk;
  if (s.includes('#') || s.includes('>')) {
    s = s.replace(RE_HEADING_QUOTE, '');
  }
  if (s.includes('](')) {
    s = s.replace(RE_MD_LINK, '$1');
  }
  if (s.includes('`')) {
    s = s.replace(RE_INLINE_CODE, '$1');
  }
  if (s.includes('*')) {
    s = s.replace(RE_BOLD, '$1').replace(RE_ITALIC, '$1');
  }
  if (s.includes('~')) {
    s = s.replace(RE_STRIKE, '$1');
  }
  return s;
}

/**
 * 极速围栏感知的 Markdown 可见纯文本提取（块级扫描，零逐行 split 数组分配）：
 * - 代码围栏内部：丢弃 ```lang 围栏行，其余代码文本 100% 原样保留；
 * - 围栏外部：整块去除 HTML 注释、标题 # 前缀、链接目标 (url) 与加粗/斜体/删除线/行内代码符号。
 */
function buildSearchablePlainLower(raw: string): string {
  if (!raw.includes('```') && !raw.includes('~~~')) {
    return cleanProseChunkForSearch(raw).toLowerCase();
  }
  let out = '';
  let pos = 0;
  const len = raw.length;

  while (pos < len) {
    const bt = raw.indexOf('```', pos);
    const tl = raw.indexOf('~~~', pos);
    let fenceIdx = -1;
    let fenceToken = '';
    if (bt !== -1 && (tl === -1 || bt < tl)) {
      fenceIdx = bt;
      fenceToken = '```';
    } else if (tl !== -1) {
      fenceIdx = tl;
      fenceToken = '~~~';
    }
    if (fenceIdx === -1) {
      out += cleanProseChunkForSearch(raw.slice(pos));
      break;
    }
    // 确保是行首围栏（前一个字符是 \n 或字符串起点，允许少量缩进）
    const lineStart = fenceIdx === 0 ? 0 : raw.lastIndexOf('\n', fenceIdx - 1) + 1;
    const prefix = raw.slice(lineStart, fenceIdx);
    if (prefix.trim().length > 0) {
      out += cleanProseChunkForSearch(raw.slice(pos, fenceIdx + 3));
      pos = fenceIdx + 3;
      continue;
    }
    if (lineStart > pos) {
      out += cleanProseChunkForSearch(raw.slice(pos, lineStart));
    }
    const openLineEnd = raw.indexOf('\n', fenceIdx + 3);
    if (openLineEnd === -1) {
      break;
    }
    const codeStart = openLineEnd + 1;
    let closeSearch = codeStart;
    let closeLineStart = -1;
    let afterClose = len;
    while (closeSearch < len) {
      const cIdx = raw.indexOf(fenceToken, closeSearch);
      if (cIdx === -1) {
        break;
      }
      const cLineStart = cIdx === 0 ? 0 : raw.lastIndexOf('\n', cIdx - 1) + 1;
      const cLineEnd = raw.indexOf('\n', cIdx + 3);
      const endPos = cLineEnd === -1 ? len : cLineEnd;
      if (
        raw.slice(cLineStart, cIdx).trim().length === 0 &&
        raw.slice(cIdx + 3, endPos).replace(/[`~]/g, '').trim().length === 0
      ) {
        closeLineStart = cLineStart;
        afterClose = cLineEnd === -1 ? len : cLineEnd + 1;
        break;
      }
      closeSearch = endPos + 1;
    }
    if (closeLineStart === -1) {
      out += raw.slice(codeStart);
      break;
    }
    out += raw.slice(codeStart, closeLineStart);
    pos = afterClose;
  }
  return out.toLowerCase();
}

function normalizeAnchorSlug(raw: string): string {
  return decodeURIComponent(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

interface VirtualSectionSlot {
  secIdx: number;
  section: MarkdownStreamSection;
  el: HTMLElement;
  hydrated: boolean;
  measuredHeight: number | null;
  estimatedHeight: number;
  highlightedSearchToken: number;
  searchMarks: HTMLElement[][];
}

interface VirtualSearchBucket {
  secIdx: number;
  count: number;
  prefixStart: number;
  reconciled: boolean;
}

interface LiveSectionEditorEntry {
  secIdx: number;
  compRef: ComponentRef<WysiwygEditorComponent>;
  subs: Subscription;
  lastUsedAt: number;
}

@Component({
  selector: 'markdown-component',
  templateUrl: 'markdown.component.html',
  styleUrls: ['./markdown.component.scss'],
})
export class MarkdownComponent implements OnInit, AfterViewInit, OnChanges, OnDestroy {

  @Input('markdown') markdown?: string;
  @Input('title') title?: string;
  @Input('noteId') noteId?: number;
  @Input('noteItem') noteItem?: NoteItem | null;
  @Input('readonlyNote') readonlyNote = false;
  @Input('active') active = true;
  @Input() paneFocused = true;
  @Input('readerMeta') readerMeta?: MarkdownReaderMeta | null;
  @Input('hideDocHeader') hideDocHeader = false;
  @Input('sectionEditEnabled') sectionEditEnabled = false;
  @Input('isolatedPreview') isolatedPreview = false;
  @Input('compactPreview') compactPreview = false;

  @Output() diffClick = new EventEmitter<CdkOverlayOrigin>();
  @Output() tocChange = new EventEmitter<MarkdownTocList>();
  @Output() titleRename = new EventEmitter<string>();
  @Output() jumpToEditLine = new EventEmitter<{ line: number; clientX: number; clientY: number }>();
  @Output() markdownMutate = new EventEmitter<string>();
  @Output() requestSwitchToSource = new EventEmitter<void>();
  @Output() saveToNoteClick = new EventEmitter<void>();
  @Output() revealInFinderClick = new EventEmitter<void>();
  @Output() reloadFileClick = new EventEmitter<void>();
  @Output() lightboxOpenChange = new EventEmitter<boolean>();
  @Output() searchOverviewChange = new EventEmitter<MarkdownSearchOverview | null>();

  @ViewChild('markdownMountRef', {static: true}) markdownMountRef?: ElementRef<HTMLElement>;
  @ViewChild('contentBodyRef', {static: true}) contentBodyRef?: ElementRef<HTMLDivElement>;
  @ViewChild('titleInputRef') titleInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('imgCtxTrigger') imgCtxTrigger?: CdkContextMenuTrigger;
  @ViewChild(markdownToolDirective) markdownTool?: markdownToolDirective;

  public displayedTitle = '';
  public isEditingTitle = false;
  public draftTitle = '';
  public isFullCopied = false;
  public imgToastText: string | null = null;
  public imgContextMenuData: MenuDataItem[] = [];
  public readStats: MarkdownReadStats | null = null;
  public tocItems: MarkdownTocList = [];
  public attrRenderEvent = 'empty';

  private renderToken = 0;
  private rafId = 0;
  private dirtyWhileInactive = false;
  private lastRenderedKey = '';
  private hasActiveMarks = false;
  private activePlan: PreparedMarkdownRender | null = null;
  private activeSliceIndex = 0;
  private virtualSlots: VirtualSectionSlot[] = [];
  private hydratedSlotSet = new Set<VirtualSectionSlot>();
  private virtualSlotHtmlCache = new Map<number, { html: string; hasDeferredCode: boolean; unresolvedLocalImg: boolean }>();
  private virtualHydratedCount = 0;
  private virtualCalibrated = false;
  private lastScrollViewTop = 0;
  private lastScrollSampleTs = 0;
  private scrollVelocityPxPerSec = 0;
  private scrollDirection: 1 | -1 = 1;
  private virtualRecycleTimer: any = null;
  private lastMeasuredBodyWidth = 0;
  private bodyResizeObserver?: ResizeObserver;
  private pendingSectionRefDefs = '';
  private pendingSectionImgIndex = 0;
  private sectionPumpRafId = 0;
  private fullCopyTimer: any = null;
  private imgToastTimer: any = null;
  private subs = new Subscription();
  private localAssetCache = new Map<string, string>();
  private isolatedMarkGroups: HTMLElement[][] = [];
  private isolatedMatchIndex = 0;
  private isolatedKeyword = '';

  // 超大文档 O(1) 虚拟全文搜索状态（按节分桶索引 + 仅当前/可见节轻量 DOM 高亮）
  private virtualSearchActive = false;
  private virtualSearchKeyword = '';
  private virtualSearchNeedle = '';
  private virtualSearchToken = 0;
  private virtualSearchBuckets: VirtualSearchBucket[] = [];
  private virtualSearchTotal = 0;
  private virtualSearchGlobalIndex = 0;
  private virtualSearchActiveSecIdx = -1;
  private virtualSearchCurrentMarkGroup: HTMLElement[] = [];
  private suppressInlineSearchHighlight = false;
  private deferredHighlightRafId = 0;
  private searchOverview: MarkdownSearchOverview | null = null;
  private searchOverviewVersion = 0;
  private domSearchMarkGroups: HTMLElement[][] = [];

  // 超大文档 O(1) 逻辑全选状态（避免 WebKit 对 1500万 px 容器做全 DOM 选区布局卡死）
  public isVirtualAllSelected = false;
  private unbindDocInteractions?: () => void;

  // 超大文档（> 160KB）视口按需透明 TipTap 池（最多常驻 3 个可见分节，零视觉缝隙，与常规 Block 模式交互完全一致）
  private liveSectionEditors = new Map<number, LiveSectionEditorEntry>();
  private sectionPromoteTimer: any = null;
  private lastScrollActivityTs = 0;

  constructor(
    protected readonly theme: ThemeService,
    public r2: Renderer2,
    public cdr: ChangeDetectorRef,
    private zone: NgZone,
    private appRef: ApplicationRef,
    private envInjector: EnvironmentInjector,
    public noteService: NoteService,
    public markdownService: MarkdownService,
    private highlightService: HighlightService,
    public searchPanelService: SearchPanelService,
    private activationScheduler: NoteActivationScheduler,
    private imageLightboxService: ImageLightboxService,
    private i18n: I18nService,
  ) {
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

  get isContentSearching(): boolean {
    if (!this.paneFocused || this.compactPreview || this.isolatedPreview) {
      return false;
    }
    if (this.readerMeta) {
      return !!this.isolatedKeyword.trim();
    }
    return this.searchPanelService.searchMode === SEARCH_MODE.CONTENT && !!this.searchPanelService.keyword.trim();
  }

  onLightboxOpenChange(open: boolean) {
    this.lightboxOpenChange.emit(open);
    if (!this.readerMeta && !this.isolatedPreview && !this.compactPreview) {
      this.noteService.setLightboxOpen(open);
    }
  }

  ngOnInit() {
    if (this.compactPreview) {
      return;
    }
    if (!this.isolatedPreview) {
      this.subs.add(
        this.searchPanelService.searchContentEvent.subscribe(() => {
          if (!this.paneFocused || !this.active || this.readerMeta) {
            return;
          }
          this.flushRemainingChunksSync();
          this.setSearchMark();
        })
      );
      this.subs.add(
        this.searchPanelService.searchModeEvent.subscribe(() => {
          if (!this.paneFocused || !this.active || this.readerMeta) {
            return;
          }
          this.setSearchMark();
        })
      );
      this.subs.add(
        this.searchPanelService.searchStepEvent.subscribe((delta) => {
          if (!this.paneFocused || !this.active || this.readerMeta) {
            return;
          }
          if (this.virtualSlots.length && this.virtualSearchActive) {
            const res = this.stepVirtualSearch(delta === -1 ? -1 : 1);
            this.searchPanelService.findKeywordMarkCount = res.total;
            this.searchPanelService.currentMatchIndex = res.currentIndex;
            this.cdr.markForCheck();
          } else if (this.domSearchMarkGroups.length) {
            const total = this.domSearchMarkGroups.length;
            const idx = Math.min(Math.max(0, this.searchPanelService.currentMatchIndex), total - 1);
            this.focusNonVirtualGroup(this.domSearchMarkGroups, idx);
            this.updateSearchOverviewActive(idx, this.computeMarkRatio(this.domSearchMarkGroups[idx]?.[0]), total);
            this.cdr.markForCheck();
          }
        })
      );
    }
    this.subs.add(
      this.noteService.immersiveSettingChangeEvent.subscribe(() => {
        this.cdr.markForCheck();
      })
    );
  }

  ngAfterViewInit() {
    if (this.dirtyWhileInactive && this.active) {
      this.dirtyWhileInactive = false;
      this.commitPreviewNow();
    }
    if (this.compactPreview) {
      return;
    }
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (bodyEl && typeof ResizeObserver !== 'undefined') {
      this.lastMeasuredBodyWidth = bodyEl.clientWidth;
      this.zone.runOutsideAngular(() => {
        this.bodyResizeObserver = new ResizeObserver(() => {
          const w = bodyEl.clientWidth;
          if (!w || !this.virtualSlots.length) {
            return;
          }
          if (Math.abs(w - this.lastMeasuredBodyWidth) >= 24) {
            this.lastMeasuredBodyWidth = w;
            this.recalibrateVirtualSlotsOnWidthChange();
          }
        });
        this.bodyResizeObserver.observe(bodyEl);
      });
    }
    this.bindVirtualSelectionGuards();
  }

  private isTopmostActiveMarkdown(): boolean {
    if (!this.paneFocused || !this.active || this.compactPreview || this.imageLightboxService.isOpen) {
      return false;
    }
    const overlayOpen = !!document.querySelector('.md-reader-overlay-host');
    if (overlayOpen && !this.readerMeta) {
      return false;
    }
    const mountEl = this.markdownMountRef?.nativeElement;
    if (!mountEl || mountEl.offsetParent === null) {
      return false;
    }
    return true;
  }

  private bindVirtualSelectionGuards() {
    this.zone.runOutsideAngular(() => {
      const onKeyDownCapture = (event: KeyboardEvent) => {
        if (!this.isTopmostActiveMarkdown()) {
          return;
        }
        const key = (event.key || '').toLowerCase();
        const mod = event.metaKey || event.ctrlKey;

        // 1. 拦截 ⌘A / Ctrl+A：大文档 O(1) 虚拟全选不卡死，普通文档限定仅选中正文不误选 UI 控件
        if (mod && !event.altKey && !event.shiftKey && key === 'a') {
          if (isEditableKeyboardEvent(event)) {
            return;
          }
          const hasPopup = !!document.querySelector('easy-dialog, context-menu, .cdk-overlay-pane, .img-lightbox-backdrop');
          if (hasPopup) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          this.handleSelectAllShortcut();
          return;
        }

        // 2. 虚拟全选状态下按 Esc 先取消全选
        if (key === 'escape' && this.isVirtualAllSelected) {
          event.preventDefault();
          event.stopPropagation();
          this.clearVirtualSelectAll();
        }
      };

      const onCopyCapture = (event: ClipboardEvent) => {
        if (!this.isVirtualAllSelected || !this.isTopmostActiveMarkdown()) {
          return;
        }
        const raw = this.markdown ?? '';
        if (!raw) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        let wrote = false;
        if (event.clipboardData) {
          try {
            event.clipboardData.setData('text/plain', raw);
            wrote = true;
          } catch {
            wrote = false;
          }
        }
        if (wrote) {
          this.showImageToast(this.i18n.t('note.doc.copiedFullDoc'));
        } else {
          void this.writeLargeTextToClipboard(raw).then((ok) => {
            this.showImageToast(this.i18n.t(ok ? 'note.doc.copiedFullDoc' : 'note.doc.copyFailed'));
          });
        }
      };

      const onPointerDown = () => {
        if (this.isVirtualAllSelected) {
          this.clearVirtualSelectAll();
        }
      };

      const onBodyMouseMove = (ev: MouseEvent) => {
        if (
          !this.sectionEditEnabled ||
          this.readonlyNote ||
          !this.active ||
          this.virtualSearchActive ||
          this.virtualSlots.length === 0
        ) {
          return;
        }
        if (performance.now() - this.lastScrollActivityTs < 220) {
          return;
        }
        if (ev.movementX === 0 && ev.movementY === 0) {
          return;
        }
        const target = ev.target as HTMLElement | null;
        if (!target || target.closest('.wysiwyg-scroller, .context-menu-container, .cdk-overlay-container, .rc-bubble-bar, .rc-slash-menu')) {
          return;
        }
        const slotEl = target.closest('.md-section-slot[data-sec-idx]') as HTMLElement | null;
        if (!slotEl || slotEl.classList.contains('is-editing-section')) {
          return;
        }
        const secIdx = Number(slotEl.getAttribute('data-sec-idx') || '-1');
        if (secIdx >= 0 && !this.liveSectionEditors.has(secIdx)) {
          this.promoteSectionSlotToWysiwyg(secIdx, { hoverCoords: { x: ev.clientX, y: ev.clientY } });
        }
      };

      const bodyEl = this.contentBodyRef?.nativeElement;
      window.addEventListener('keydown', onKeyDownCapture, true);
      document.addEventListener('copy', onCopyCapture, true);
      document.addEventListener('pointerdown', onPointerDown, true);
      bodyEl?.addEventListener('mousemove', onBodyMouseMove, { passive: true });
      this.unbindDocInteractions = () => {
        window.removeEventListener('keydown', onKeyDownCapture, true);
        document.removeEventListener('copy', onCopyCapture, true);
        document.removeEventListener('pointerdown', onPointerDown, true);
        bodyEl?.removeEventListener('mousemove', onBodyMouseMove);
      };
    });
  }

  public handleSelectAllShortcut(): void {
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      return;
    }
    if (this.virtualSlots.length > 0) {
      window.getSelection()?.removeAllRanges();
      this.isVirtualAllSelected = true;
      bodyEl.classList.add('is-virtual-all-selected');
      const totalChars = (this.markdown ?? '').length;
      const charLabel = this.i18n.current === 'en'
        ? this.i18n.t('note.doc.charsCount', {count: totalChars.toLocaleString('en-US')})
        : totalChars >= 10_000
          ? this.i18n.t('note.doc.charsWan', {count: (totalChars / 10_000).toFixed(1)})
          : this.i18n.t('note.doc.charsCount', {count: totalChars.toLocaleString('en-US')});
      this.showImageToast(this.i18n.t('note.doc.selectedAllToast', {chars: charLabel}));
      return;
    }

    // 普通文档：仅精准选中正文容器，避免把返回按钮、目录面板、隐藏路由一起全选
    const sel = window.getSelection();
    if (!sel) {
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(bodyEl);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  public clearVirtualSelectAll(): boolean {
    if (!this.isVirtualAllSelected) {
      return false;
    }
    this.isVirtualAllSelected = false;
    this.contentBodyRef?.nativeElement?.classList.remove('is-virtual-all-selected');
    return true;
  }

  private async writeLargeTextToClipboard(raw: string): Promise<boolean> {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(raw);
        return true;
      } catch {
        // fall through to Tauri native clipboard
      }
    }
    try {
      await clipboard.writeText(raw);
      return true;
    } catch {
      // Avoid freezing WebKit by inserting megabytes into a hidden DOM textarea
      if (raw.length > 512_000) {
        return false;
      }
      const ta = document.createElement('textarea');
      ta.value = raw;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    const t0 = performance.now();
    const leavingCurrentDoc =
      !this.active || Boolean(changes['noteId'] && !changes['noteId'].firstChange);
    if (changes['sectionEditEnabled']) {
      if (!this.sectionEditEnabled) {
        // Never waste CPU re-rendering static HTML for a 20MB note we are leaving!
        const td0 = performance.now();
        this.demoteAllSectionEditors(!leavingCurrentDoc);
        const td = performance.now() - td0;
        if (td >= 1) this.activationScheduler.addTraceSpan('mdDemote', td);
      } else if (this.active && this.virtualSlots.length > 0 && !this.virtualSearchActive) {
        this.scheduleViewportWysiwygPromotion(60);
      }
    }
    if (changes['readonlyNote'] && this.readonlyNote) {
      this.demoteAllSectionEditors(true);
    }
    if (changes['active'] && !this.active) {
      const td0 = performance.now();
      this.demoteAllSectionEditors(false);
      const td = performance.now() - td0;
      if (td >= 1) this.activationScheduler.addTraceSpan('mdDemote', td);
    }
    if (changes['noteId'] && !changes['noteId'].firstChange) {
      const td0 = performance.now();
      this.demoteAllSectionEditors(false);
      const td = performance.now() - td0;
      if (td >= 1) this.activationScheduler.addTraceSpan('mdDemote', td);
      this.closeLightbox();
    }
    if (changes['readerMeta'] && changes['readerMeta'].previousValue?.docKey !== changes['readerMeta'].currentValue?.docKey) {
      this.closeLightbox();
    }
    const contentChanged = !!(
      changes['markdown'] ||
      changes['title'] ||
      changes['noteId'] ||
      (changes['readerMeta'] && changes['readerMeta'].previousValue?.docKey !== changes['readerMeta'].currentValue?.docKey)
    );
    const becameActive = !!(changes['active'] && this.active && !changes['active'].firstChange);

    if (!this.active) {
      this.cancelProgressiveWork();
      // cancelProgressiveWork() 释放了虚拟分片与分段编辑器，必须同步失效渲染缓存键并标记脏态，
      // 否则再次切回同一篇超大文档时会误命中 lastRenderedKey 早退而显示空白。
      this.lastRenderedKey = '';
      this.dirtyWhileInactive = true;
      this.closeLightbox();
      const total = performance.now() - t0;
      if (total >= 1) this.activationScheduler.addTraceSpan('mdChanges', total);
      return;
    }

    if (contentChanged || (becameActive && this.dirtyWhileInactive)) {
      this.dirtyWhileInactive = false;
      const tc0 = performance.now();
      this.commitPreviewNow();
      this.activationScheduler.addTraceSpan('mdCommit', performance.now() - tc0);
    } else if ((becameActive || (changes['paneFocused'] && !this.paneFocused)) && !this.readerMeta) {
      this.setSearchMark();
    }
    const total = performance.now() - t0;
    if (total >= 1) this.activationScheduler.addTraceSpan('mdChanges', total);
  }

  ngOnDestroy() {
    this.commitActiveSectionEditorIfAny();
    this.cancelProgressiveWork();
    this.clearVirtualSelectAll();
    this.unbindDocInteractions?.();
    this.unbindDocInteractions = undefined;
    this.bodyResizeObserver?.disconnect();
    this.bodyResizeObserver = undefined;
    clearTimeout(this.fullCopyTimer);
    clearTimeout(this.imgToastTimer);
    this.closeImageContextMenu();
    this.closeLightbox();
    this.tocItems = [];
    this.markdown = '';
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (bodyEl) {
      bodyEl.textContent = '';
    }
    this.subs.unsubscribe();
  }

  private cancelProgressiveWork() {
    clearTimeout(this.sectionPromoteTimer);
    this.sectionPromoteTimer = null;
    clearTimeout(this.virtualRecycleTimer);
    this.virtualRecycleTimer = null;
    this.destroyAllLiveSectionEditorsOnly();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.sectionPumpRafId) {
      cancelAnimationFrame(this.sectionPumpRafId);
      this.sectionPumpRafId = 0;
    }
    this.activePlan = null;
    this.activeSliceIndex = 0;
    this.virtualSlots = [];
    this.hydratedSlotSet.clear();
    this.virtualSlotHtmlCache.clear();
    this.virtualHydratedCount = 0;
    this.virtualCalibrated = false;
    this.lastScrollViewTop = 0;
    this.lastScrollSampleTs = 0;
    this.scrollVelocityPxPerSec = 0;
    this.scrollDirection = 1;
    this.clearVirtualSelectAll();
    this.resetVirtualSearchState();
    this.pendingSectionRefDefs = '';
    this.pendingSectionImgIndex = 0;
  }

  private resetVirtualSearchState() {
    if (this.deferredHighlightRafId) {
      cancelAnimationFrame(this.deferredHighlightRafId);
      this.deferredHighlightRafId = 0;
    }
    this.virtualSearchActive = false;
    this.virtualSearchKeyword = '';
    this.virtualSearchNeedle = '';
    this.virtualSearchToken++;
    this.virtualSearchBuckets = [];
    this.virtualSearchTotal = 0;
    this.virtualSearchGlobalIndex = 0;
    this.virtualSearchActiveSecIdx = -1;
    this.virtualSearchCurrentMarkGroup = [];
    this.isolatedMarkGroups = [];
    this.domSearchMarkGroups = [];
    this.emitSearchOverview(null);
  }

  private emitSearchOverview(overview: MarkdownSearchOverview | null) {
    this.searchOverview = overview;
    this.searchOverviewChange.emit(overview);
  }

  private computeMarkRatio(markEl: HTMLElement | undefined | null): number {
    const scroller = this.getParentScroller();
    if (!scroller || !markEl) {
      return 0;
    }
    const totalH = Math.max(1, scroller.scrollHeight);
    const scrollerRect = scroller.getBoundingClientRect();
    const markRect = markEl.getBoundingClientRect();
    const absY = scroller.scrollTop + (markRect.top - scrollerRect.top) + markRect.height * 0.5;
    return Math.min(1, Math.max(0, absY / totalH));
  }

  private updateSearchOverviewActive(currentIndex: number, activeRatio: number, totalOverride?: number) {
    if (!this.searchOverview) {
      return;
    }
    const nextTotal = totalOverride !== undefined ? totalOverride : this.searchOverview.total;
    if (nextTotal <= 0) {
      this.emitSearchOverview(null);
      return;
    }
    this.emitSearchOverview({
      ...this.searchOverview,
      total: nextTotal,
      currentIndex: Math.min(Math.max(0, currentIndex), nextTotal - 1),
      activeRatio: Math.min(1, Math.max(0, activeRatio)),
      version: ++this.searchOverviewVersion,
    });
  }

  private buildDomMarksOverview(keyword: string, marks: HTMLElement[], activeIdx: number): MarkdownSearchOverview | null {
    if (!marks.length) {
      return null;
    }
    const bins = new Uint32Array(SEARCH_OVERVIEW_BINS);
    const binFirstGlobalIdx = new Int32Array(SEARCH_OVERVIEW_BINS);
    binFirstGlobalIdx.fill(-1);
    const scroller = this.getParentScroller();
    const totalH = Math.max(1, scroller?.scrollHeight || 1);
    const scrollerTop = scroller?.getBoundingClientRect().top || 0;
    const scrollTop = scroller?.scrollTop || 0;
    let maxBinCount = 1;
    let activeRatio = 0;

    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const rect = m.getBoundingClientRect();
      const ratio = scroller
        ? Math.min(0.9999, Math.max(0, (scrollTop + (rect.top - scrollerTop) + rect.height * 0.5) / totalH))
        : (marks.length > 1 ? i / (marks.length - 1) : 0);
      const bin = Math.min(SEARCH_OVERVIEW_BINS - 1, Math.max(0, (ratio * SEARCH_OVERVIEW_BINS) | 0));
      if (bins[bin] === 0) {
        binFirstGlobalIdx[bin] = i;
      }
      bins[bin]++;
      if (bins[bin] > maxBinCount) {
        maxBinCount = bins[bin];
      }
      if (i === activeIdx) {
        activeRatio = ratio;
      }
    }

    return {
      keyword,
      total: marks.length,
      currentIndex: activeIdx,
      activeRatio,
      bins,
      binFirstGlobalIdx,
      maxBinCount,
      version: ++this.searchOverviewVersion,
    };
  }

  private commitPreviewNow() {
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      this.dirtyWhileInactive = true;
      return;
    }

    const text = this.markdown ?? '';
    const nextTitle = this.title ?? '';
    const renderKey = `${this.noteId ?? 0}::${this.readerMeta?.docKey ?? ''}::${nextTitle}::${text.length}::${text.slice(0, 48)}::${text.slice(-48)}`;
    const hasUsableDom =
      bodyEl.childNodes.length > 0 &&
      (!this.activePlan?.remainingSections?.length || this.virtualSlots.length > 0);
    if (renderKey === this.lastRenderedKey && hasUsableDom) {
      return;
    }
    this.lastRenderedKey = renderKey;

    this.cancelProgressiveWork();
    const token = ++this.renderToken;
    this.attrRenderEvent = 'empty';
    this.hasActiveMarks = false;

    // 同一帧同步更新标题与首屏正文，彻底消除标题已变但正文仍显示上一篇的现象
    this.displayedTitle = nextTitle;
    this.isEditingTitle = false;

    if (!text) {
      this.readStats = null;
      this.tocItems = [];
      this.tocChange.emit([]);
      bodyEl.textContent = EMPTY_PLACEHOLDER;
      this.attrRenderEvent = 'done';
      return;
    }

    const plan = this.markdownService.prepareRenderSync(text, this.noteId);
    this.readStats = plan.readStats;
    this.tocItems = plan.tocItems;
    this.tocChange.emit(plan.tocItems);

    const allSections = plan.remainingSections;
    const hasVirtualSections = !!(allSections && allSections.length > 1);
    if (!plan.firstHtml && plan.remainingTokenSlices.length === 0 && !hasVirtualSections) {
      bodyEl.textContent = EMPTY_PLACEHOLDER;
      this.attrRenderEvent = 'done';
      return;
    }
    const cached = !plan.needsAssetHydration && !hasVirtualSections
      ? this.markdownService.getCachedRender(plan.cacheKey)
      : undefined;

    if (cached && !cached.hasDeferredCode && cached.restHtmls.length === 0) {
      this.readStats = cached.readStats;
      this.tocItems = cached.tocItems;
      this.tocChange.emit(cached.tocItems);
      bodyEl.innerHTML = cached.firstHtml;
      this.finishRenderCycle(token);
      return;
    }

    if (hasVirtualSections) {
      this.mountVirtualSectionSlots(bodyEl, allSections!, plan);
    } else if (plan.remainingTokenSlices.length === 0) {
      bodyEl.innerHTML = plan.firstHtml;
    } else {
      bodyEl.innerHTML = `<div class="md-chunk">${plan.firstHtml}</div>`;
    }

    if (plan.needsAssetHydration) {
      this.markdownService.ensureAssetsForContainer(bodyEl).then(() => {
        if (this.renderToken === token && this.contentBodyRef?.nativeElement) {
          this.markdownService.hydrateUnresolvedImagesInDom(this.contentBodyRef.nativeElement, this.noteId);
          void this.hydrateLocalDiskImages(this.contentBodyRef.nativeElement, token);
        }
      }).catch(() => {});
    } else if (this.readerMeta?.dirPath) {
      void this.hydrateLocalDiskImages(bodyEl, token);
    }

    if (plan.remainingTokenSlices.length === 0 && !plan.hasDeferredCode && !hasVirtualSections) {
      if (!plan.needsAssetHydration) {
        this.markdownService.setCachedRender(plan.cacheKey, {
          firstHtml: plan.firstHtml,
          restHtmls: [],
          hasDeferredCode: false,
          tocItems: plan.tocItems,
          readStats: plan.readStats,
        });
      }
      this.finishRenderCycle(token);
      return;
    }

    this.activePlan = plan;
    this.activeSliceIndex = 0;

    if (this.isContentSearching) {
      this.flushRemainingChunksSync();
      this.finishRenderCycle(token);
      return;
    }

    this.zone.runOutsideAngular(() => {
      if (plan.remainingTokenSlices.length > 0 || plan.hasDeferredCode) {
        this.rafId = requestAnimationFrame(() => this.pumpProgressiveWork(token, []));
      }
      if (hasVirtualSections) {
        this.scheduleViewportSectionPump(token);
      }
    });
  }

  private getParentScroller(): HTMLElement | null {
    return (this.markdownMountRef?.nativeElement.closest('.preview-container, .wr-content') as HTMLElement | null) ?? null;
  }

  private estimateSlotHeight(sec: MarkdownStreamSection, pxPerChar?: number): number {
    if (pxPerChar && Number.isFinite(pxPerChar) && pxPerChar > 0) {
      return Math.max(240, Math.round(Math.max(1, sec.charLen) * pxPerChar));
    }
    return Math.max(360, Math.round(sec.lineCount * 22 + sec.charLen * 0.18));
  }

  private mountVirtualSectionSlots(
    bodyEl: HTMLElement,
    sections: MarkdownStreamSection[],
    plan: PreparedMarkdownRender,
  ) {
    const firstHtml = plan.firstHtml;
    const refDefs = plan.sectionRefDefs || '';
    const nextImgIndex = plan.nextImgIndex;
    this.pendingSectionRefDefs = refDefs;
    this.pendingSectionImgIndex = nextImgIndex;
    this.virtualSlots = [];
    this.hydratedSlotSet.clear();
    this.virtualSlotHtmlCache.clear();
    this.virtualHydratedCount = 0;

    const curW = bodyEl.clientWidth || 0;
    const hasCalibratedRatio =
      !!(plan.calibratedPxPerChar && plan.calibratedPxPerChar > 0 && curW > 0 && plan.calibratedWidth && Math.abs(curW - plan.calibratedWidth) < 24);
    this.virtualCalibrated = hasCalibratedRatio;
    const presetPxPerChar = hasCalibratedRatio ? plan.calibratedPxPerChar : undefined;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < sections.length; i++) {
      const sec = sections[i];
      const slotEl = document.createElement('div');
      slotEl.className = 'md-section-slot';
      slotEl.setAttribute('data-sec-idx', String(i));
      const estH = this.estimateSlotHeight(sec, presetPxPerChar);
      const isFirst = i === 0;
      if (isFirst) {
        slotEl.innerHTML = firstHtml;
        slotEl.classList.add('is-hydrated');
        this.virtualHydratedCount = 1;
      } else {
        slotEl.style.height = `${estH}px`;
      }
      const slotObj: VirtualSectionSlot = {
        secIdx: i,
        section: sec,
        el: slotEl,
        hydrated: isFirst,
        measuredHeight: null,
        estimatedHeight: estH,
        highlightedSearchToken: 0,
        searchMarks: [],
      };
      if (isFirst) {
        this.hydratedSlotSet.add(slotObj);
      }
      this.virtualSlots.push(slotObj);
      frag.appendChild(slotEl);
    }

    bodyEl.textContent = '';
    bodyEl.appendChild(frag);
    if (!hasCalibratedRatio) {
      this.calibrateVirtualSlotsFromFirst(plan, curW);
    }
    if (this.sectionEditEnabled && !this.readonlyNote && !this.virtualSearchActive) {
      this.scheduleViewportWysiwygPromotion(60);
    }
  }

  private calibrateVirtualSlotsFromFirst(plan?: PreparedMarkdownRender, bodyWidth = 0) {
    if (this.virtualCalibrated || this.virtualSlots.length <= 1) {
      return;
    }
    const first = this.virtualSlots[0];
    const h0 = first.el.offsetHeight;
    if (h0 < 80) {
      return;
    }
    first.measuredHeight = h0;
    this.virtualCalibrated = true;
    const rawRatio = h0 / Math.max(1, first.section.charLen);
    let pxPerChar = Math.min(2.4, Math.max(0.06, rawRatio));
    // 防止 30MB~50MB 极端文档总高度突破 WebKit 32 位 LayoutUnit 上限 (~33.5M px)
    let remainingChars = 0;
    for (let i = 1; i < this.virtualSlots.length; i++) {
      remainingChars += Math.max(1, this.virtualSlots[i].section.charLen);
    }
    const maxSafeRemainingPx = 26_000_000;
    if (remainingChars * pxPerChar > maxSafeRemainingPx) {
      pxPerChar = Math.max(0.04, maxSafeRemainingPx / remainingChars);
    }
    if (plan) {
      plan.calibratedPxPerChar = pxPerChar;
      plan.calibratedWidth = bodyWidth || this.contentBodyRef?.nativeElement?.clientWidth || 0;
    }
    for (let i = 1; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      if (!slot.hydrated && slot.measuredHeight === null) {
        const est = this.estimateSlotHeight(slot.section, pxPerChar);
        slot.estimatedHeight = est;
        slot.el.style.height = `${est}px`;
      }
    }
  }

  private recalibrateVirtualSlotsOnWidthChange() {
    if (this.virtualSlots.length <= 1) {
      return;
    }
    let sampleChars = 0;
    let samplePx = 0;
    for (let i = 0; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      if (slot.hydrated) {
        const h = slot.el.offsetHeight;
        if (h >= 80) {
          slot.measuredHeight = h;
          samplePx += h;
          sampleChars += Math.max(1, slot.section.charLen);
        }
      }
    }
    if (!sampleChars || !samplePx) {
      return;
    }
    let pxPerChar = Math.min(2.4, Math.max(0.06, samplePx / sampleChars));
    let unhydratedChars = 0;
    for (let i = 0; i < this.virtualSlots.length; i++) {
      if (!this.virtualSlots[i].hydrated) {
        unhydratedChars += Math.max(1, this.virtualSlots[i].section.charLen);
      }
    }
    const maxSafePx = 26_000_000;
    if (unhydratedChars * pxPerChar > maxSafePx) {
      pxPerChar = Math.max(0.04, maxSafePx / unhydratedChars);
    }
    for (let i = 0; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      if (!slot.hydrated) {
        const est = this.estimateSlotHeight(slot.section, pxPerChar);
        slot.measuredHeight = null;
        slot.estimatedHeight = est;
        slot.el.style.height = `${est}px`;
      }
    }
  }

  private hydrateVirtualSlot(
    slot: VirtualSectionSlot,
    token: number,
    scroller: HTMLElement | null,
    viewTop: number,
  ): number {
    if (slot.hydrated || token !== this.renderToken) {
      return 0;
    }
    const prevH = slot.el.offsetHeight;
    const slotTop = slot.el.offsetTop;

    const cached = this.virtualSlotHtmlCache.get(slot.secIdx);
    let html: string;
    let hasDeferredCode: boolean;
    let unresolvedLocalImg: boolean;
    if (cached) {
      // LRU refresh: 回收后再次滚回时免重新运行 markdown-it 与 highlight.js
      this.virtualSlotHtmlCache.delete(slot.secIdx);
      this.virtualSlotHtmlCache.set(slot.secIdx, cached);
      html = cached.html;
      hasDeferredCode = cached.hasDeferredCode;
      unresolvedLocalImg = cached.unresolvedLocalImg;
    } else {
      const res = this.markdownService.renderStreamSectionSync(
        slot.section,
        this.markdown || '',
        this.pendingSectionRefDefs,
        this.pendingSectionImgIndex,
        this.noteId,
      );
      this.pendingSectionImgIndex = res.nextImgIndex;
      html = res.html;
      hasDeferredCode = res.hasDeferredCode;
      unresolvedLocalImg = res.unresolvedLocalImg;
      if (!unresolvedLocalImg && html.length <= 120_000) {
        if (this.virtualSlotHtmlCache.size >= VIRTUAL_HTML_CACHE_LIMIT) {
          const oldest = this.virtualSlotHtmlCache.keys().next().value;
          if (oldest !== undefined) {
            this.virtualSlotHtmlCache.delete(oldest);
          }
        }
        this.virtualSlotHtmlCache.set(slot.secIdx, {html, hasDeferredCode, unresolvedLocalImg});
      }
    }

    slot.el.innerHTML = html;
    slot.el.style.height = '';
    slot.el.classList.add('is-hydrated');
    slot.hydrated = true;
    this.hydratedSlotSet.add(slot);
    slot.highlightedSearchToken = 0;
    slot.searchMarks = [];
    this.virtualHydratedCount = this.hydratedSlotSet.size;

    if (this.virtualSearchActive && this.virtualSearchNeedle && !this.suppressInlineSearchHighlight) {
      this.ensureSlotHighlightedForVirtualSearch(slot);
    }

    const newH = slot.el.offsetHeight;
    slot.measuredHeight = newH;
    const delta = newH - prevH;

    // 仅当被水合的槽位完全位于当前视口上方时补偿 scrollTop，确保屏幕正文像素零跳动
    if (scroller && delta !== 0 && slotTop + prevH <= viewTop + 4) {
      scroller.scrollTop += delta;
    }

    if (unresolvedLocalImg) {
      this.markdownService.ensureAssetsForContainer(slot.el).then(() => {
        if (this.renderToken === token && slot.hydrated) {
          this.markdownService.hydrateUnresolvedImagesInDom(slot.el, this.noteId);
          void this.hydrateLocalDiskImages(slot.el, token);
        }
      }).catch(() => {});
    } else if (this.readerMeta?.dirPath) {
      void this.hydrateLocalDiskImages(slot.el, token);
    }

    if (hasDeferredCode && !this.rafId && this.activePlan) {
      this.rafId = requestAnimationFrame(() => this.pumpProgressiveWork(token, []));
    }

    return delta;
  }

  private scheduleDeferredVirtualRecycle(token: number) {
    clearTimeout(this.virtualRecycleTimer);
    this.zone.runOutsideAngular(() => {
      this.virtualRecycleTimer = setTimeout(() => {
        this.virtualRecycleTimer = null;
        if (token !== this.renderToken || !this.virtualSlots.length) {
          return;
        }
        const scroller = this.getParentScroller();
        const bodyEl = this.contentBodyRef?.nativeElement;
        if (!scroller || !bodyEl) {
          return;
        }
        const bodyRect = bodyEl.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const viewTop = scrollerRect.top - bodyRect.top;
        const viewBot = viewTop + scroller.clientHeight;
        this.recycleFarVirtualSlots(viewTop, viewBot, VIRTUAL_MAX_HYDRATED_SLOTS);
      }, 180);
    });
  }

  private recycleFarVirtualSlots(
    viewTop: number,
    viewBot: number,
    maxKeep = VIRTUAL_MAX_HYDRATED_SLOTS,
  ) {
    this.demoteFarSectionEditors(viewTop, viewBot);
    if (
      this.hydratedSlotSet.size <= maxKeep ||
      (this.hasActiveMarks && !this.virtualSearchActive) ||
      this.imageLightboxService.isOpen
    ) {
      return;
    }
    const keepTop = viewTop - VIRTUAL_RECYCLE_DISTANCE_PX;
    const keepBot = viewBot + VIRTUAL_RECYCLE_DISTANCE_PX;
    const sel = window.getSelection();
    const hasNativeSel = !!(sel && !sel.isCollapsed);
    const anchorNode = hasNativeSel ? sel!.anchorNode : null;
    const focusNode = hasNativeSel ? sel!.focusNode : null;

    // 仅遍历已水合集合（O(k), k <= 20），绝不每帧扫描数千个未水合占位槽
    const candidates: Array<{ slot: VirtualSectionSlot; dist: number; exactH: number }> = [];
    const viewMid = (viewTop + viewBot) * 0.5;
    for (const slot of this.hydratedSlotSet) {
      if (!slot.hydrated) {
        this.hydratedSlotSet.delete(slot);
        continue;
      }
      if (this.virtualSearchActive && slot.secIdx === this.virtualSearchActiveSecIdx) {
        continue;
      }
      if (this.liveSectionEditors.has(slot.secIdx)) {
        continue;
      }
      if (
        (anchorNode && slot.el.contains(anchorNode)) ||
        (focusNode && slot.el.contains(focusNode))
      ) {
        continue;
      }
      const top = slot.el.offsetTop;
      const h = slot.el.offsetHeight;
      if (top + h < keepTop || top > keepBot) {
        const dist = Math.abs(top + h * 0.5 - viewMid);
        candidates.push({slot, dist, exactH: Math.max(1, h)});
      }
    }
    if (!candidates.length) {
      this.virtualHydratedCount = this.hydratedSlotSet.size;
      return;
    }
    candidates.sort((a, b) => b.dist - a.dist);
    for (let i = 0; i < candidates.length; i++) {
      if (this.hydratedSlotSet.size <= maxKeep) {
        break;
      }
      const {slot, exactH} = candidates[i];
      // 用实测精确高度回收 DOM：scrollHeight 变化为 0.0px，滚动条纹丝不动
      slot.measuredHeight = exactH;
      slot.estimatedHeight = exactH;
      slot.el.style.height = `${exactH}px`;
      slot.el.innerHTML = '';
      slot.el.classList.remove('is-hydrated');
      slot.hydrated = false;
      slot.highlightedSearchToken = 0;
      slot.searchMarks = [];
      this.hydratedSlotSet.delete(slot);
    }
    this.virtualHydratedCount = this.hydratedSlotSet.size;
  }

  private findFirstSlotIndexAtY(targetY: number): number {
    let lo = 0;
    let hi = this.virtualSlots.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = this.virtualSlots[mid];
      const top = s.el.offsetTop;
      const bot = top + s.el.offsetHeight;
      if (bot < targetY) {
        lo = mid + 1;
      } else {
        ans = mid;
        hi = mid - 1;
      }
    }
    return ans;
  }

  private scheduleViewportSectionPump(token: number) {
    if (this.sectionPumpRafId || token !== this.renderToken) {
      return;
    }
    this.sectionPumpRafId = requestAnimationFrame(() => {
      this.sectionPumpRafId = 0;
      this.ensureSectionsForViewport(null, true);
    });
  }

  public get hasVirtualSections(): boolean {
    return this.virtualSlots.length > 0;
  }

  public ensureSectionsForViewport(scroller?: HTMLElement | null, fromPump = false) {
    if (!this.virtualSlots.length) {
      return;
    }
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      return;
    }
    this.calibrateVirtualSlotsFromFirst();

    const token = this.renderToken;
    const targetScroller = scroller || this.getParentScroller();
    if (!targetScroller) {
      return;
    }

    const now = performance.now();
    const bodyRect = bodyEl.getBoundingClientRect();
    const scrollerRect = targetScroller.getBoundingClientRect();
    let viewTop = scrollerRect.top - bodyRect.top;
    let viewBot = viewTop + targetScroller.clientHeight;

    // 追踪实时滚动方向与瞬时速度，为快速甩动/拖拽滚动条动态前瞻预渲染
    if (!fromPump && this.lastScrollSampleTs > 0) {
      const dt = Math.max(8, now - this.lastScrollSampleTs);
      const dy = viewTop - this.lastScrollViewTop;
      if (Math.abs(dy) >= 2) {
        this.scrollDirection = dy >= 0 ? 1 : -1;
        const instantVel = (Math.abs(dy) / dt) * 1000;
        this.scrollVelocityPxPerSec = this.scrollVelocityPxPerSec * 0.45 + instantVel * 0.55;
      } else if (dt > 120) {
        this.scrollVelocityPxPerSec = 0;
      }
    }
    if (!fromPump) {
      this.lastScrollViewTop = viewTop;
      this.lastScrollSampleTs = now;
    }

    const isFastScrolling = this.scrollVelocityPxPerSec > 1600;
    const aheadPx = isFastScrolling
      ? Math.min(VIRTUAL_FAST_LOOKAHEAD_PX, Math.round(VIRTUAL_HYDRATE_BELOW_PX + this.scrollVelocityPxPerSec * 0.35))
      : VIRTUAL_HYDRATE_BELOW_PX;

    // 下滑或停滚时绝不越过 viewTop 去补水合上方屏外槽位，彻底避免停滚后因上方高度差触发 scrollTop += delta 导致滚动条跳动
    const visTop = this.scrollDirection < 0 && !fromPump ? Math.max(0, viewTop - 240) : Math.max(0, viewTop);
    const visBot = viewBot + 360;
    const winTop = Math.max(0, viewTop - aheadPx);
    const winBot = viewBot + aheadPx;

    const deadline = now + (isFastScrolling ? 10 : 8);
    let hydratedExtra = 0;
    let needsMore = false;

    // 阶段 1（最高优先级）：先水合当前可见视口内所有槽位，绝不被屏外槽位挤占帧预算
    const visStart = this.findFirstSlotIndexAtY(visTop);
    for (let i = visStart; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      const sTop = slot.el.offsetTop;
      if (sTop > visBot) {
        break;
      }
      if (slot.hydrated) {
        continue;
      }
      const sH = slot.el.offsetHeight;
      // 下滑/停滚阶段跳过完全位于视口上方的槽位，避免无谓的 scrollTop 补偿跳动
      if ((this.scrollDirection >= 0 || fromPump) && sTop + sH <= viewTop + 2) {
        continue;
      }
      const delta = this.hydrateVirtualSlot(slot, token, targetScroller, viewTop);
      if (delta !== 0 && sTop + sH <= viewTop + 4) {
        viewTop += delta;
        viewBot += delta;
      }
    }

    // 阶段 2（单向前瞻）：仅沿当前滚动方向预渲染前方槽位；停滚后的泵帧只前瞻下方（零 scrollTop 变动），不再向视口上方补水合
    const maxExtraPerFrame = isFastScrolling ? 3 : 2;
    if (this.scrollDirection >= 0 || fromPump) {
      const aheadStart = this.findFirstSlotIndexAtY(Math.max(0, viewBot - 60));
      for (let i = aheadStart; i < this.virtualSlots.length; i++) {
        const slot = this.virtualSlots[i];
        const sTop = slot.el.offsetTop;
        if (sTop > winBot) {
          break;
        }
        if (slot.hydrated) {
          continue;
        }
        if (hydratedExtra >= maxExtraPerFrame || performance.now() >= deadline) {
          needsMore = true;
          break;
        }
        this.hydrateVirtualSlot(slot, token, targetScroller, viewTop);
        hydratedExtra++;
      }
    } else {
      const aheadTopIdx = this.findFirstSlotIndexAtY(winTop);
      for (let i = visStart - 1; i >= aheadTopIdx; i--) {
        const slot = this.virtualSlots[i];
        if (slot.hydrated) {
          continue;
        }
        if (hydratedExtra >= maxExtraPerFrame || performance.now() >= deadline) {
          break;
        }
        const sTop = slot.el.offsetTop;
        const sH = slot.el.offsetHeight;
        const delta = this.hydrateVirtualSlot(slot, token, targetScroller, viewTop);
        if (delta !== 0 && sTop + sH <= viewTop + 4) {
          viewTop += delta;
          viewBot += delta;
        }
        hydratedExtra++;
      }
    }

    if (!fromPump) {
      this.lastScrollActivityTs = performance.now();
    }
    if (isFastScrolling) {
      if (this.hydratedSlotSet.size > VIRTUAL_HARD_MAX_HYDRATED_SLOTS) {
        this.recycleFarVirtualSlots(viewTop, viewBot, VIRTUAL_HARD_MAX_HYDRATED_SLOTS);
      }
      this.scheduleDeferredVirtualRecycle(token);
    } else {
      this.recycleFarVirtualSlots(viewTop, viewBot, VIRTUAL_MAX_HYDRATED_SLOTS);
    }

    if (needsMore) {
      this.zone.runOutsideAngular(() => this.scheduleViewportSectionPump(token));
    }
  }

  private extractSearchProbeToken(needle: string): string {
    let best = '';
    let curStart = -1;
    for (let i = 0; i <= needle.length; i++) {
      const code = i < needle.length ? needle.charCodeAt(i) : 0;
      const isWord =
        (code >= 48 && code <= 57) ||
        (code >= 65 && code <= 90) ||
        (code >= 97 && code <= 122) ||
        code === 95 ||
        (code >= 0x4e00 && code <= 0x9fff);
      if (isWord) {
        if (curStart === -1) {
          curStart = i;
        }
      } else if (curStart !== -1) {
        if (i - curStart > best.length) {
          best = needle.slice(curStart, i);
        }
        curStart = -1;
      }
    }
    return best;
  }

  /**
   * 局部上下文过滤器（零字符串分配）：判断 text[pos..pos+needleLen] 是否处于不可见语法内
   * （围栏语言标识行 ```lang、Markdown 链接 URL ](url)、或行内 HTML 注释 <!--...-->）
   */
  private isHiddenMarkdownSyntaxHit(text: string, pos: number, needleLen: number, hasHtmlComment: boolean): boolean {
    const lineStart = pos === 0 ? 0 : text.lastIndexOf('\n', pos - 1) + 1;
    let firstNonWs = lineStart;
    while (firstNonWs < text.length) {
      const c = text.charCodeAt(firstNonWs);
      if (c !== 32 && c !== 9) {
        break;
      }
      firstNonWs++;
    }
    // 1. 跳过围栏标识行（如 ```typescript / ~~~sql）
    if (firstNonWs - lineStart <= 3 && firstNonWs + 2 < text.length) {
      const ch = text.charCodeAt(firstNonWs);
      if ((ch === 96 || ch === 126) && text.charCodeAt(firstNonWs + 1) === ch && text.charCodeAt(firstNonWs + 2) === ch) {
        return true;
      }
    }
    // 2. 跳过 Markdown 链接/图片目标括号内 ](https://...)
    const linkOpen = text.lastIndexOf('](', pos);
    if (linkOpen >= lineStart) {
      const lineEnd = text.indexOf('\n', pos);
      const boundEnd = lineEnd === -1 ? text.length : lineEnd;
      const closeParen = text.indexOf(')', linkOpen + 2);
      if (closeParen !== -1 && closeParen <= boundEnd && pos >= linkOpen + 2 && pos + needleLen <= closeParen) {
        return true;
      }
    }
    // 3. 跳过行内 HTML 注释 <!-- ... -->
    if (hasHtmlComment) {
      const openComment = text.lastIndexOf('<!--', pos);
      if (openComment !== -1) {
        const closeComment = text.indexOf('-->', openComment + 4);
        if (closeComment === -1 || pos < closeComment) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 零拷贝直扫单节（不调用 raw.toLowerCase()，直接原位 indexOf 或 /gi RegExp 扫描，搜索期净增堆内存接近 0 MB）；
   * 仅当原位直扫 0 命中且可能被行内 Markdown 语法（如 **粗体**、*斜体*）拆断时才回退到纯文本剥离扫描。
   */
  private scanVirtualSlotMatches(
    slot: VirtualSectionSlot,
    needle: string,
    directRegex: RegExp | null,
    probeRegex: RegExp | null,
    prefix2Regex: RegExp | null,
    probeToken: string,
    prefix2: string,
    slotBase: number,
    slotSpan: number,
    bins: Uint32Array,
    binFirstGlobalIdx: Int32Array,
    baseGlobalTotal: number,
    maxBinCountRef: { value: number },
  ): number {
    const raw = getStreamSectionText(slot.section, this.markdown || '');
    if (!raw) {
      return 0;
    }
    const rawLen = Math.max(1, raw.length);
    const needleLen = needle.length;
    const hasComment = raw.includes('<!--');

    let count = 0;
    if (directRegex) {
      directRegex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = directRegex.exec(raw)) !== null) {
        const p = m.index;
        if (!this.isHiddenMarkdownSyntaxHit(raw, p, needleLen, hasComment)) {
          const yRatio = slotBase + (p / rawLen) * slotSpan;
          const clamped = yRatio < 0 ? 0 : yRatio >= 0.9999 ? 0.9999 : yRatio;
          const bin = (clamped * SEARCH_OVERVIEW_BINS) | 0;
          if (bins[bin] === 0) {
            binFirstGlobalIdx[bin] = baseGlobalTotal + count;
          }
          const nextC = ++bins[bin];
          if (nextC > maxBinCountRef.value) {
            maxBinCountRef.value = nextC;
          }
          count++;
        }
      }
    } else {
      let p = 0;
      while ((p = raw.indexOf(needle, p)) !== -1) {
        if (!this.isHiddenMarkdownSyntaxHit(raw, p, needleLen, hasComment)) {
          const yRatio = slotBase + (p / rawLen) * slotSpan;
          const clamped = yRatio < 0 ? 0 : yRatio >= 0.9999 ? 0.9999 : yRatio;
          const bin = (clamped * SEARCH_OVERVIEW_BINS) | 0;
          if (bins[bin] === 0) {
            binFirstGlobalIdx[bin] = baseGlobalTotal + count;
          }
          const nextC = ++bins[bin];
          if (nextC > maxBinCountRef.value) {
            maxBinCountRef.value = nextC;
          }
          count++;
        }
        p += needleLen;
      }
    }

    if (count > 0) {
      return count;
    }

    // 仅当直接匹配为 0 且本节包含关键字核心词元（可能被 **bold** / `code` / [link](url) 语法打断）时，才对本 16 KB 小节做精确纯文本回退
    const hasInlineMd =
      raw.includes('*') || raw.includes('`') || raw.includes('](') || raw.includes('~');
    if (!hasInlineMd || needleLen < 2) {
      return 0;
    }
    const probeHit = probeRegex
      ? probeRegex.test(raw)
      : (probeToken.length >= 2 && raw.indexOf(probeToken) !== -1);
    const prefixHit = !probeHit && (prefix2Regex
      ? prefix2Regex.test(raw)
      : (prefix2.length >= 2 && raw.indexOf(prefix2) !== -1));
    if (!probeHit && !prefixHit) {
      return 0;
    }

    const hay = buildSearchablePlainLower(raw);
    const hayLen = Math.max(1, hay.length);
    let p = 0;
    while ((p = hay.indexOf(needle, p)) !== -1) {
      const yRatio = slotBase + (p / hayLen) * slotSpan;
      const clamped = yRatio < 0 ? 0 : yRatio >= 0.9999 ? 0.9999 : yRatio;
      const bin = (clamped * SEARCH_OVERVIEW_BINS) | 0;
      if (bins[bin] === 0) {
        binFirstGlobalIdx[bin] = baseGlobalTotal + count;
      }
      const nextC = ++bins[bin];
      if (nextC > maxBinCountRef.value) {
        maxBinCountRef.value = nextC;
      }
      count++;
      p += needleLen;
    }
    return count;
  }

  private unwrapSearchMarks(container: HTMLElement) {
    const marks = container.querySelectorAll<HTMLElement>('mark[data-vsearch]');
    if (!marks.length) {
      return;
    }
    const touchedParents = new Set<Node>();
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const parent = m.parentNode;
      if (!parent) {
        continue;
      }
      parent.replaceChild(document.createTextNode(m.textContent || ''), m);
      touchedParents.add(parent);
    }
    touchedParents.forEach((p) => p.normalize());
  }

  private clearSlotVirtualMarks(slot: VirtualSectionSlot) {
    if (!slot.hydrated || (!slot.searchMarks.length && slot.highlightedSearchToken === 0)) {
      slot.highlightedSearchToken = 0;
      slot.searchMarks = [];
      return;
    }
    this.unwrapSearchMarks(slot.el);
    slot.highlightedSearchToken = 0;
    slot.searchMarks = [];
  }

  private clearAllVirtualMarks() {
    for (let i = 0; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      if (slot.hydrated && (slot.highlightedSearchToken !== 0 || slot.searchMarks.length > 0)) {
        this.clearSlotVirtualMarks(slot);
      }
    }
    this.virtualSearchCurrentMarkGroup = [];
  }

  private highlightContainerCrossNode(
    container: HTMLElement,
    needle: string,
    maxGroups: number,
  ): HTMLElement[][] {
    const needleLen = needle.length;
    const groups: HTMLElement[][] = [];
    if (!needleLen) {
      return groups;
    }

    // 块内跨节点文本拼接（无缝命中 highlight.js 拆分的代码 token、粗体/斜体/行内代码等，同时跨段落/单元格隔离）
    const BLOCK_SELECTOR = 'p, li, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote, div';
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const segments: Array<{ node: Text; start: number; end: number }> = [];
    const parts: string[] = [];
    let offset = 0;
    let lastBlock: Element | null = null;
    let cur: Node | null;

    while ((cur = walker.nextNode())) {
      const textNode = cur as Text;
      const val = textNode.nodeValue;
      if (!val) {
        continue;
      }
      const parentEl = textNode.parentElement;
      if (!parentEl || parentEl.tagName === 'MARK' || parentEl.tagName === 'SCRIPT' || parentEl.tagName === 'STYLE') {
        continue;
      }
      if (parentEl.closest(VSEARCH_SKIP_SELECTOR)) {
        continue;
      }
      const blockEl = parentEl.closest(BLOCK_SELECTOR);
      if (lastBlock !== null && blockEl !== lastBlock) {
        parts.push('\u0000');
        offset += 1;
      }
      lastBlock = blockEl;
      const start = offset;
      const end = start + val.length;
      segments.push({node: textNode, start, end});
      parts.push(val);
      offset = end;
    }

    if (!segments.length) {
      return groups;
    }

    const fullLower = parts.join('').toLowerCase();
    const matchRanges: Array<{ start: number; end: number }> = [];
    let pos = fullLower.indexOf(needle);
    while (pos !== -1 && matchRanges.length < maxGroups) {
      matchRanges.push({start: pos, end: pos + needleLen});
      pos = fullLower.indexOf(needle, pos + needleLen);
    }

    if (!matchRanges.length) {
      return groups;
    }

    const nodeSlices = new Map<number, Array<{ start: number; end: number; groupIdx: number }>>();
    let segIdx = 0;
    for (let g = 0; g < matchRanges.length; g++) {
      groups.push([]);
      const m = matchRanges[g];
      while (segIdx < segments.length && segments[segIdx].end <= m.start) {
        segIdx++;
      }
      let k = segIdx;
      while (k < segments.length && segments[k].start < m.end) {
        const seg = segments[k];
        const s = Math.max(0, m.start - seg.start);
        const e = Math.min(seg.end - seg.start, m.end - seg.start);
        if (e > s) {
          let list = nodeSlices.get(k);
          if (!list) {
            list = [];
            nodeSlices.set(k, list);
          }
          list.push({start: s, end: e, groupIdx: g});
        }
        k++;
      }
    }

    nodeSlices.forEach((slices, idx) => {
      const seg = segments[idx];
      const parent = seg.node.parentNode;
      if (!parent) {
        return;
      }
      const val = seg.node.nodeValue || '';
      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (let j = 0; j < slices.length; j++) {
        const sl = slices[j];
        if (sl.start > cursor) {
          frag.appendChild(document.createTextNode(val.slice(cursor, sl.start)));
        }
        const mark = document.createElement('mark');
        mark.className = 'search-keyword-highlight';
        mark.setAttribute('data-vsearch', '1');
        mark.textContent = val.slice(sl.start, sl.end);
        frag.appendChild(mark);
        groups[sl.groupIdx].push(mark);
        cursor = sl.end;
      }
      if (cursor < val.length) {
        frag.appendChild(document.createTextNode(val.slice(cursor)));
      }
      parent.replaceChild(frag, seg.node);
    });

    return groups.filter((g) => g.length > 0);
  }

  private ensureSlotHighlightedForVirtualSearch(slot: VirtualSectionSlot): HTMLElement[][] {
    if (!slot.hydrated || !this.virtualSearchActive || !this.virtualSearchNeedle) {
      return [];
    }
    if (slot.highlightedSearchToken === this.virtualSearchToken) {
      return slot.searchMarks;
    }
    if (slot.highlightedSearchToken !== 0 || slot.searchMarks.length > 0) {
      this.clearSlotVirtualMarks(slot);
    }

    const needle = this.virtualSearchNeedle;
    const validGroups = this.highlightContainerCrossNode(slot.el, needle, MAX_VIRTUAL_MARKS_PER_SLOT);
    slot.highlightedSearchToken = this.virtualSearchToken;
    slot.searchMarks = validGroups;
    return validGroups;
  }

  private recomputeVirtualSearchPrefixes() {
    let total = 0;
    for (let i = 0; i < this.virtualSearchBuckets.length; i++) {
      const b = this.virtualSearchBuckets[i];
      b.prefixStart = total;
      total += b.count;
    }
    this.virtualSearchTotal = total;
  }

  private findBucketIndexForGlobal(globalIdx: number): number {
    let lo = 0;
    let hi = this.virtualSearchBuckets.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const b = this.virtualSearchBuckets[mid];
      if (b.prefixStart + b.count <= globalIdx) {
        lo = mid + 1;
      } else {
        ans = mid;
        hi = mid - 1;
      }
    }
    return ans;
  }

  private applyVirtualSearch(keyword: string): { total: number; currentIndex: number } {
    const trimmed = (keyword || '').trim();
    this.clearAllVirtualMarks();
    this.clearSearchAutoExpand();

    if (!trimmed) {
      this.resetVirtualSearchState();
      this.hasActiveMarks = false;
      this.cdr.markForCheck();
      if (this.sectionEditEnabled && !this.readonlyNote && this.virtualSlots.length > 0) {
        this.scheduleViewportWysiwygPromotion(80);
      }
      return {total: 0, currentIndex: 0};
    }

    // 进入虚拟搜索高亮前先温和退化在屏 TipTap 为静态 HTML（已改内容无损回写），保证 <mark> 高亮与小地图完整工作
    if (this.liveSectionEditors.size > 0) {
      this.demoteAllSectionEditors(true);
    }

    const needle = trimmed.toLowerCase();
    const buckets: VirtualSearchBucket[] = [];
    const bins = new Uint32Array(SEARCH_OVERVIEW_BINS);
    const binFirstGlobalIdx = new Int32Array(SEARCH_OVERVIEW_BINS);
    binFirstGlobalIdx.fill(-1);
    const maxBinCountRef = {value: 1};
    let total = 0;

    const scroller = this.getParentScroller();
    const bodyEl = this.contentBodyRef?.nativeElement;
    const totalScrollH = Math.max(1, scroller?.scrollHeight || bodyEl?.scrollHeight || 1);
    const bodyTopOffset = scroller && bodyEl
      ? Math.max(0, scroller.scrollTop + (bodyEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top))
      : 0;

    const probeToken = this.extractSearchProbeToken(needle);
    const prefix2 = needle.length >= 2 ? needle.slice(0, 2) : '';
    const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hasCaseSensitiveChars = needle.toUpperCase() !== needle;
    const directRegex = hasCaseSensitiveChars ? new RegExp(escapeRe(needle), 'gi') : null;
    const probeRegex = probeToken.length >= 2 && probeToken.toUpperCase() !== probeToken
      ? new RegExp(escapeRe(probeToken), 'i')
      : null;
    const prefix2Regex = prefix2.length >= 2 && prefix2.toUpperCase() !== prefix2
      ? new RegExp(escapeRe(prefix2), 'i')
      : null;

    for (let i = 0; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      const slotBase = (bodyTopOffset + slot.el.offsetTop) / totalScrollH;
      const slotSpan = slot.el.offsetHeight / totalScrollH;
      const count = this.scanVirtualSlotMatches(
        slot,
        needle,
        directRegex,
        probeRegex,
        prefix2Regex,
        probeToken,
        prefix2,
        slotBase,
        slotSpan,
        bins,
        binFirstGlobalIdx,
        total,
        maxBinCountRef,
      );
      if (count > 0) {
        buckets.push({
          secIdx: i,
          count,
          prefixStart: total,
          reconciled: false,
        });
        total += count;
      }
    }
    const maxBinCount = maxBinCountRef.value;

    this.virtualSearchToken++;
    this.virtualSearchActive = total > 0;
    this.virtualSearchKeyword = trimmed;
    this.virtualSearchNeedle = needle;
    this.virtualSearchBuckets = buckets;
    this.virtualSearchTotal = total;
    this.virtualSearchGlobalIndex = 0;
    this.virtualSearchActiveSecIdx = -1;
    this.virtualSearchCurrentMarkGroup = [];
    this.hasActiveMarks = total > 0;

    if (total === 0) {
      this.emitSearchOverview(null);
      this.cdr.markForCheck();
      return {total: 0, currentIndex: 0};
    }

    this.searchOverview = {
      keyword: trimmed,
      total,
      currentIndex: 0,
      activeRatio: 0,
      bins,
      binFirstGlobalIdx,
      maxBinCount,
      version: ++this.searchOverviewVersion,
    };

    // 优先定位到当前视口所在节或之后的第一个命中（贴合 VS Code / Chrome 体验，不打断阅读位置）
    let startGlobalIdx = 0;
    if (scroller && bodyEl && scroller.scrollTop > 120) {
      const viewTop = Math.max(0, scroller.getBoundingClientRect().top - bodyEl.getBoundingClientRect().top);
      const curSecIdx = this.findFirstSlotIndexAtY(viewTop);
      const nearBucket = buckets.find((b) => b.secIdx >= curSecIdx) || buckets[0];
      if (nearBucket) {
        startGlobalIdx = nearBucket.prefixStart;
        if (nearBucket.secIdx === curSecIdx) {
          const curSlot = this.virtualSlots[curSecIdx];
          if (curSlot.hydrated) {
            const groups = this.ensureSlotHighlightedForVirtualSearch(curSlot);
            this.reconcileBucketCount(nearBucket, groups.length);
            const scrollerTop = scroller.getBoundingClientRect().top + 24;
            const inViewIdx = groups.findIndex((g) => g[0].getBoundingClientRect().top >= scrollerTop);
            if (inViewIdx >= 0) {
              startGlobalIdx = nearBucket.prefixStart + inViewIdx;
            } else if (nearBucket.count > 0) {
              const nextGlobal = nearBucket.prefixStart + nearBucket.count;
              startGlobalIdx = nextGlobal < this.virtualSearchTotal ? nextGlobal : 0;
            }
          }
        }
      }
    }

    const res = this.focusVirtualSearchAt(startGlobalIdx, 1);
    this.cdr.markForCheck();
    return res;
  }

  private reconcileBucketCount(bucket: VirtualSearchBucket, actualDomCount: number) {
    if (bucket.reconciled) {
      return;
    }
    bucket.reconciled = true;
    if (bucket.count !== actualDomCount) {
      bucket.count = actualDomCount;
      this.recomputeVirtualSearchPrefixes();
    }
  }

  private stepVirtualSearch(delta: 1 | -1): { total: number; currentIndex: number } {
    if (!this.virtualSearchActive || this.virtualSearchTotal <= 0) {
      return {total: 0, currentIndex: 0};
    }
    const nextIdx = (this.virtualSearchGlobalIndex + delta + this.virtualSearchTotal) % this.virtualSearchTotal;
    return this.focusVirtualSearchAt(nextIdx, delta);
  }

  private focusVirtualSearchAt(targetGlobalIdx: number, direction: 1 | -1): { total: number; currentIndex: number } {
    if (!this.virtualSearchBuckets.length || this.virtualSearchTotal <= 0) {
      return {total: 0, currentIndex: 0};
    }

    const scroller = this.getParentScroller();
    let globalIdx = ((targetGlobalIdx % this.virtualSearchTotal) + this.virtualSearchTotal) % this.virtualSearchTotal;
    // 硬熔断保护：最多允许 4 次空结果冷分节探测（且总探测预算 <= 120ms），既不会因偶发 GC 误杀正常搜索，又彻底杜绝全量水合卡死
    const MAX_EMPTY_COLD_PROBES = 4;
    const probeDeadline = performance.now() + 120;
    let emptyColdProbes = 0;

    for (let attempt = 0; attempt < this.virtualSearchBuckets.length; attempt++) {
      if (this.virtualSearchTotal <= 0) {
        this.virtualSearchActive = false;
        this.hasActiveMarks = false;
        this.emitSearchOverview(null);
        return {total: 0, currentIndex: 0};
      }
      globalIdx = ((globalIdx % this.virtualSearchTotal) + this.virtualSearchTotal) % this.virtualSearchTotal;
      const bIdx = this.findBucketIndexForGlobal(globalIdx);
      const bucket = this.virtualSearchBuckets[bIdx];
      if (!bucket || bucket.count <= 0) {
        globalIdx = direction > 0 ? (bucket ? bucket.prefixStart : 0) : Math.max(0, globalIdx - 1);
        continue;
      }

      const localIdx = Math.max(0, globalIdx - bucket.prefixStart);
      const slot = this.virtualSlots[bucket.secIdx];
      if (!slot) {
        break;
      }

      let wasCold = false;
      if (!slot.hydrated) {
        if (emptyColdProbes >= MAX_EMPTY_COLD_PROBES || (emptyColdProbes >= 2 && performance.now() >= probeDeadline)) {
          this.virtualSearchActive = false;
          this.virtualSearchTotal = 0;
          this.hasActiveMarks = false;
          this.emitSearchOverview(null);
          return {total: 0, currentIndex: 0};
        }
        wasCold = true;
        this.hydrateVirtualSlot(slot, this.renderToken, null, 0);
      }
      const groups = this.ensureSlotHighlightedForVirtualSearch(slot);
      this.reconcileBucketCount(bucket, groups.length);

      if (groups.length === 0) {
        if (wasCold) {
          emptyColdProbes++;
        }
        if (this.virtualSearchTotal <= 0) {
          this.virtualSearchActive = false;
          this.hasActiveMarks = false;
          this.emitSearchOverview(null);
          return {total: 0, currentIndex: 0};
        }
        globalIdx = direction > 0 ? bucket.prefixStart : bucket.prefixStart - 1;
        continue;
      }

      const safeLocal = Math.min(localIdx, groups.length - 1);
      const activeGroup = groups[safeLocal];
      const activeMark = activeGroup[0];
      this.virtualSearchGlobalIndex = bucket.prefixStart + safeLocal;
      this.virtualSearchActiveSecIdx = bucket.secIdx;

      for (let i = 0; i < this.virtualSearchCurrentMarkGroup.length; i++) {
        this.virtualSearchCurrentMarkGroup[i].classList.remove('is-current', 'current-match');
      }
      for (let i = 0; i < activeGroup.length; i++) {
        activeGroup[i].classList.add('is-current', 'current-match');
      }
      this.virtualSearchCurrentMarkGroup = activeGroup;

      // 若命中位于折叠的超长代码块内，先展开再测坐标
      const collapsedCode = activeMark.closest('.racoon-code-render-container.is-collapsible.is-collapsed') as HTMLElement | null;
      if (collapsedCode) {
        const foldBar = collapsedCode.querySelector<HTMLElement>('.code-fold-bar');
        collapsedCode.setAttribute('data-search-expanded', 'true');
        this.setCodeContainerExpanded(collapsedCode, foldBar, true, false);
      }

      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        const markRect = activeMark.getBoundingClientRect();
        const targetTop = Math.max(
          0,
          scroller.scrollTop + (markRect.top - scrollerRect.top) - Math.round(scroller.clientHeight * 0.42),
        );
        const dist = Math.abs(targetTop - scroller.scrollTop);
        // 大跨度跳转仅同步水合当前目标槽位 + 瞬时定位，邻节延后到下一帧水合高亮，保证冷跳转 < 45ms
        scroller.scrollTop = targetTop;
        if (dist > 1400) {
          this.zone.runOutsideAngular(() => {
            this.scheduleViewportSectionPump(this.renderToken);
          });
        } else {
          this.suppressInlineSearchHighlight = true;
          this.ensureSectionsForViewport(scroller);
          this.suppressInlineSearchHighlight = false;
        }
      } else {
        activeMark.scrollIntoView({behavior: 'auto', block: 'center'});
      }

      // 下一帧为视口内其余已水合节补齐黄色高亮，不阻塞当前跳转首帧
      this.scheduleHighlightHydratedViewportSlots();
      this.updateSearchOverviewActive(
        this.virtualSearchGlobalIndex,
        this.computeMarkRatio(activeMark),
        this.virtualSearchTotal,
      );

      return {total: this.virtualSearchTotal, currentIndex: this.virtualSearchGlobalIndex};
    }

    return {total: this.virtualSearchTotal, currentIndex: this.virtualSearchGlobalIndex};
  }

  private scheduleHighlightHydratedViewportSlots() {
    if (this.deferredHighlightRafId || !this.virtualSearchActive || !this.virtualSearchNeedle) {
      return;
    }
    const token = this.virtualSearchToken;
    this.zone.runOutsideAngular(() => {
      this.deferredHighlightRafId = requestAnimationFrame(() => {
        this.deferredHighlightRafId = 0;
        if (token === this.virtualSearchToken) {
          this.highlightHydratedViewportSlots();
        }
      });
    });
  }

  private highlightHydratedViewportSlots() {
    if (!this.virtualSearchActive || !this.virtualSearchNeedle) {
      return;
    }
    for (let i = 0; i < this.virtualSlots.length; i++) {
      const s = this.virtualSlots[i];
      if (s.hydrated && s.highlightedSearchToken !== this.virtualSearchToken) {
        this.ensureSlotHighlightedForVirtualSearch(s);
      }
    }
  }

  private pumpProgressiveWork(token: number, renderedRestHtmls: string[]) {
    if (token !== this.renderToken) {
      return;
    }
    this.rafId = 0;
    const bodyEl = this.contentBodyRef?.nativeElement;
    const plan = this.activePlan;
    if (!bodyEl || !plan) {
      return;
    }

    const deadline = performance.now() + FRAME_BUDGET_MS;

    // 1. 先渐进完成首屏超长代码块的剩余语法高亮（保持每帧 < 7ms 丝滑不掉帧）
    const pendingTail = bodyEl.querySelector<HTMLElement>('.hljs-deferred-tail');
    if (pendingTail) {
      this.stepDeferredCodeHighlight(pendingTail, deadline);
    }

    // 2. 再按帧预算分批渲染后续 Markdown 区块
    while (
      !bodyEl.querySelector('.hljs-deferred-tail') &&
      this.activeSliceIndex < plan.remainingTokenSlices.length &&
      performance.now() < deadline
    ) {
      const slice = plan.remainingTokenSlices[this.activeSliceIndex++];
      const res = this.markdownService.renderTokenSliceSync(slice, plan.env, plan.nextImgIndex, plan.noteId);
      plan.nextImgIndex = res.nextImgIndex;
      if (res.unresolvedLocalImg) {
        plan.needsAssetHydration = true;
      }
      renderedRestHtmls.push(res.html);
      const chunkEl = document.createElement('div');
      chunkEl.className = 'md-chunk';
      chunkEl.innerHTML = res.html;
      bodyEl.appendChild(chunkEl);
    }

    const stillHasTail = !!bodyEl.querySelector('.hljs-deferred-tail');
    const stillHasSlices = this.activeSliceIndex < plan.remainingTokenSlices.length;

    if (stillHasTail || stillHasSlices) {
      this.rafId = requestAnimationFrame(() => this.pumpProgressiveWork(token, renderedRestHtmls));
      return;
    }

    if (plan.needsAssetHydration) {
      this.markdownService.ensureAssetsForContainer(bodyEl).then(() => {
        if (this.renderToken === token && this.contentBodyRef?.nativeElement) {
          this.markdownService.hydrateUnresolvedImagesInDom(this.contentBodyRef.nativeElement, this.noteId);
          void this.hydrateLocalDiskImages(this.contentBodyRef.nativeElement, token);
        }
      }).catch(() => {});
    } else if (this.readerMeta?.dirPath) {
      void this.hydrateLocalDiskImages(bodyEl, token);
    }

    this.activePlan = null;
    this.zone.run(() => {
      this.finishRenderCycle(token);
    });
  }

  private stepDeferredCodeHighlight(tailEl: HTMLElement, deadline: number) {
    const lang = tailEl.getAttribute('data-hljs-lang') || '';
    const parent = tailEl.parentNode;
    if (!lang || !parent) {
      tailEl.classList.remove('hljs-deferred-tail');
      return;
    }

    let highlightedSoFar = Number(tailEl.getAttribute('data-hljs-done') || '0');
    let remaining = tailEl.textContent || '';

    while (remaining.length > 0 && performance.now() < deadline) {
      if (highlightedSoFar >= MAX_HIGHLIGHT_CHARS) {
        tailEl.classList.remove('hljs-deferred-tail');
        tailEl.removeAttribute('data-hljs-lang');
        tailEl.removeAttribute('data-hljs-done');
        return;
      }
      let cut = remaining.length <= DEFERRED_SLICE_CHARS
        ? remaining.length
        : remaining.indexOf('\n', DEFERRED_SLICE_CHARS);
      if (cut === -1 || cut > DEFERRED_SLICE_CHARS + 2048) {
        cut = Math.min(remaining.length, DEFERRED_SLICE_CHARS);
      } else if (cut < remaining.length) {
        cut += 1;
      }

      const piece = remaining.slice(0, cut);
      remaining = remaining.slice(cut);
      highlightedSoFar += piece.length;

      const span = document.createElement('span');
      span.innerHTML = this.highlightService.highlightSnippet(piece, lang);
      parent.insertBefore(span, tailEl);
    }

    if (remaining.length === 0) {
      tailEl.remove();
    } else {
      tailEl.textContent = remaining;
      tailEl.setAttribute('data-hljs-done', String(highlightedSoFar));
    }
  }

  private flushRemainingChunksSync() {
    const bodyEl = this.contentBodyRef?.nativeElement;
    const plan = this.activePlan;
    if (!bodyEl || !plan) {
      return;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    while (this.activeSliceIndex < plan.remainingTokenSlices.length) {
      const slice = plan.remainingTokenSlices[this.activeSliceIndex++];
      const res = this.markdownService.renderTokenSliceSync(slice, plan.env, plan.nextImgIndex, plan.noteId);
      plan.nextImgIndex = res.nextImgIndex;
      if (res.unresolvedLocalImg) {
        plan.needsAssetHydration = true;
      }
      const chunkEl = document.createElement('div');
      chunkEl.className = 'md-chunk';
      chunkEl.innerHTML = res.html;
      bodyEl.appendChild(chunkEl);
    }
    this.markdownService.hydrateUnresolvedImagesInDom(bodyEl, this.noteId);
    if (this.readerMeta?.dirPath) {
      void this.hydrateLocalDiskImages(bodyEl, this.renderToken);
    }
    bodyEl.querySelectorAll<HTMLElement>('.hljs-deferred-tail').forEach((tailEl) => {
      this.stepDeferredCodeHighlight(tailEl, performance.now() + 50);
    });
    this.activePlan = null;
  }

  private finishRenderCycle(token: number) {
    if (token !== this.renderToken) {
      return;
    }
    this.attrRenderEvent = 'done';
    if (this.readerMeta) {
      if (this.isolatedKeyword.trim()) {
        void this.applyIsolatedSearch(this.isolatedKeyword);
      }
      return;
    }
    if (this.isContentSearching) {
      this.setSearchMark();
    } else if (this.paneFocused && this.searchPanelService.findKeywordMarkCount !== 0) {
      this.searchPanelService.findKeywordMarkCount = 0;
    }
  }

  private focusNonVirtualGroup(groups: HTMLElement[][], activeIdx: number) {
    for (let i = 0; i < groups.length; i++) {
      const isCur = i === activeIdx;
      const grp = groups[i];
      for (let j = 0; j < grp.length; j++) {
        grp[j].classList.toggle('current-match', isCur);
        grp[j].classList.toggle('is-current', isCur);
      }
    }
    const lead = groups[activeIdx]?.[0];
    if (!lead) {
      return;
    }
    const collapsedCode = lead.closest('.racoon-code-render-container.is-collapsible.is-collapsed') as HTMLElement | null;
    if (collapsedCode) {
      const foldBar = collapsedCode.querySelector<HTMLElement>('.code-fold-bar');
      collapsedCode.setAttribute('data-search-expanded', 'true');
      this.setCodeContainerExpanded(collapsedCode, foldBar, true, false);
    }
    const scroller = this.getParentScroller();
    if (scroller) {
      const scrollerRect = scroller.getBoundingClientRect();
      const markRect = lead.getBoundingClientRect();
      const targetTop = Math.max(
        0,
        scroller.scrollTop + (markRect.top - scrollerRect.top) - Math.round(scroller.clientHeight * 0.42),
      );
      scroller.scrollTop = targetTop;
    } else {
      lead.scrollIntoView({behavior: 'auto', block: 'center'});
    }
  }

  public applyIsolatedSearch(keyword: string): Promise<{ total: number; currentIndex: number }> {
    this.isolatedKeyword = keyword || '';
    const mountEl = this.markdownMountRef?.nativeElement;
    if (!mountEl) {
      this.isolatedMarkGroups = [];
      this.isolatedMatchIndex = 0;
      this.emitSearchOverview(null);
      return Promise.resolve({total: 0, currentIndex: 0});
    }

    // 超大文档虚拟化路径：纯内存全文分桶扫描 + 单节按需 DOM 高亮，20MiB < 100ms 检索 / < 60ms 跳转
    if (this.virtualSlots.length > 0) {
      return Promise.resolve(this.applyVirtualSearch(this.isolatedKeyword));
    }

    // 普通文档路径：全同步块内跨节点高亮（零 mark.js 异步竞态，完整支持代码块与加粗/斜体跨节点搜索）
    this.unwrapSearchMarks(mountEl);
    this.clearSearchAutoExpand();
    this.isolatedMarkGroups = [];
    this.isolatedMatchIndex = 0;

    const trimmed = this.isolatedKeyword.trim();
    if (!trimmed) {
      this.hasActiveMarks = false;
      this.emitSearchOverview(null);
      this.cdr.markForCheck();
      return Promise.resolve({total: 0, currentIndex: 0});
    }

    this.flushRemainingChunksSync();
    const groups = this.highlightContainerCrossNode(mountEl, trimmed.toLowerCase(), 12000);
    this.isolatedMarkGroups = groups;
    this.hasActiveMarks = groups.length > 0;

    if (!groups.length) {
      this.emitSearchOverview(null);
      this.cdr.markForCheck();
      return Promise.resolve({total: 0, currentIndex: 0});
    }

    const leads = groups.map((g) => g[0]);
    this.syncSearchAutoExpand(leads);

    // 优先定位到当前视口内的第一个匹配
    let startIdx = 0;
    const scroller = this.getParentScroller();
    if (scroller && scroller.scrollTop > 120) {
      const scrollerTop = scroller.getBoundingClientRect().top + 24;
      const inView = leads.findIndex((el) => el.getBoundingClientRect().top >= scrollerTop);
      if (inView >= 0) {
        startIdx = inView;
      }
    }

    this.isolatedMatchIndex = startIdx;
    this.focusNonVirtualGroup(groups, startIdx);
    this.emitSearchOverview(this.buildDomMarksOverview(trimmed, leads, startIdx));
    this.cdr.markForCheck();
    return Promise.resolve({total: groups.length, currentIndex: startIdx});
  }

  public stepIsolatedSearch(delta: 1 | -1): { total: number; currentIndex: number } {
    if (this.virtualSlots.length > 0) {
      return this.stepVirtualSearch(delta);
    }
    const total = this.isolatedMarkGroups.length;
    if (!total) {
      return {total: 0, currentIndex: 0};
    }
    this.isolatedMatchIndex = (this.isolatedMatchIndex + delta + total) % total;
    this.focusNonVirtualGroup(this.isolatedMarkGroups, this.isolatedMatchIndex);
    this.updateSearchOverviewActive(
      this.isolatedMatchIndex,
      this.computeMarkRatio(this.isolatedMarkGroups[this.isolatedMatchIndex]?.[0]),
      total,
    );
    return {total, currentIndex: this.isolatedMatchIndex};
  }

  public jumpToSearchMatch(globalIndex: number): { total: number; currentIndex: number } {
    if (this.virtualSlots.length > 0) {
      if (!this.virtualSearchActive || this.virtualSearchTotal <= 0) {
        return {total: 0, currentIndex: 0};
      }
      const res = this.focusVirtualSearchAt(globalIndex, 1);
      if (!this.readerMeta) {
        this.searchPanelService.findKeywordMarkCount = res.total;
        this.searchPanelService.currentMatchIndex = res.currentIndex;
      }
      this.cdr.markForCheck();
      return res;
    }

    const groups = this.readerMeta ? this.isolatedMarkGroups : this.domSearchMarkGroups;
    const total = groups.length;
    if (!total) {
      return {total: 0, currentIndex: 0};
    }
    const clamped = Math.min(Math.max(0, globalIndex), total - 1);
    if (this.readerMeta) {
      this.isolatedMatchIndex = clamped;
    } else {
      this.searchPanelService.currentMatchIndex = clamped;
    }
    this.focusNonVirtualGroup(groups, clamped);
    this.updateSearchOverviewActive(clamped, this.computeMarkRatio(groups[clamped]?.[0]), total);
    this.cdr.markForCheck();
    return {total, currentIndex: clamped};
  }

  private async hydrateLocalDiskImages(container: HTMLElement, token: number) {
    const baseDir = this.readerMeta?.dirPath;
    if (!baseDir) {
      return;
    }
    const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('img[data-raw-src]'));
    for (const img of imgs) {
      if (this.renderToken !== token) {
        return;
      }
      const rawSrc = img.getAttribute('data-raw-src') || '';
      if (!rawSrc || /^https?:\/\//i.test(rawSrc) || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) {
        continue;
      }
      if (img.src.startsWith('data:') || img.src.startsWith('blob:')) {
        continue;
      }
      const cacheKey = `${baseDir}::${rawSrc}`;
      const cached = this.localAssetCache.get(cacheKey);
      if (cached) {
        img.src = cached;
        continue;
      }
      try {
        const res = await invoke<{ data_url: string }>('md_reader_read_local_asset', {
          base_dir: baseDir,
          src: rawSrc,
        });
        if (res?.data_url && this.renderToken === token) {
          this.localAssetCache.set(cacheKey, res.data_url);
          img.src = res.data_url;
        }
      } catch {
        // Ignore missing local image files gracefully
      }
    }
  }

  public formatReaderSize(bytes?: number): string {
    if (!bytes || bytes <= 0) {
      return '';
    }
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  onSaveToNoteBtnClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.readerMeta?.saving) {
      this.saveToNoteClick.emit();
    }
  }

  onRevealInFinderBtnClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.revealInFinderClick.emit();
  }

  onReloadFileBtnClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.reloadFileClick.emit();
  }

  onDiffBtnClick(origin: CdkOverlayOrigin, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.diffClick.emit(origin);
  }

  get isConflictCopyNote(): boolean {
    return !this.readonlyNote && !!this.noteItem?.id && isConflictCopyTitle(this.noteItem?.title || this.title);
  }

  openConflictMergeWorkbench(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.noteItem?.id) return;
    this.noteService.requestOpenConflictMergeEvent.emit(this.noteItem);
  }

  startInlineTitleEdit(event: MouseEvent) {
    if (this.readonlyNote || !this.noteItem || event.altKey) {
      return;
    }
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) {
      return;
    }
    this.draftTitle = this.displayedTitle;
    this.isEditingTitle = true;
    this.cdr.detectChanges();
    setTimeout(() => {
      const input = this.titleInputRef?.nativeElement;
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);
  }

  onTitleInputKeydown(event: KeyboardEvent) {
    if (event.isComposing) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitTitleEdit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.isEditingTitle = false;
      this.draftTitle = this.displayedTitle;
    }
  }

  commitTitleEdit() {
    if (!this.isEditingTitle) {
      return;
    }
    this.isEditingTitle = false;
    const trimmed = (this.draftTitle || '').trim();
    if (!trimmed || trimmed === this.displayedTitle) {
      this.draftTitle = this.displayedTitle;
      return;
    }
    this.displayedTitle = trimmed;
    const text = this.markdown ?? '';
    this.lastRenderedKey = `${this.noteId ?? 0}::${trimmed}::${text.length}::${text.slice(0, 48)}::${text.slice(-48)}`;
    this.titleRename.emit(trimmed);
  }

  copyFullMarkdown(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const raw = this.markdown ?? '';
    if (!raw) {
      return;
    }
    const markDone = () => {
      clearTimeout(this.fullCopyTimer);
      this.isFullCopied = true;
      this.cdr.markForCheck();
      this.fullCopyTimer = setTimeout(() => {
        this.isFullCopied = false;
        this.cdr.markForCheck();
      }, 1600);
    };
    void this.writeLargeTextToClipboard(raw).then((ok) => {
      if (ok) {
        markDone();
      }
    });
  }

  onPreviewDblClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    if (target.closest('.md-pic-actions, .resizer')) {
      return;
    }
    const container = target.closest('.md-pic-container') as HTMLElement | null;
    if (container?.classList.contains('resizable')) {
      return;
    }
    const img = (target.tagName === 'IMG'
      ? target
      : container?.querySelector('img')) as HTMLImageElement | null;
    if (img && img.src) {
      event.preventDefault();
      event.stopPropagation();
      this.openLightbox(img);
    }
  }

  private openLightbox(clickedImg: HTMLImageElement) {
    this.flushRemainingChunksSync();

    const bodyEl = this.contentBodyRef?.nativeElement;
    const allImgs = Array.from(bodyEl?.querySelectorAll<HTMLImageElement>('img') ?? []).filter((el) => !!el.src);
    const images = allImgs.length
      ? allImgs.map((el) => ({
          src: el.src,
          alt: el.alt || '',
          naturalWidth: el.naturalWidth || 1200,
          naturalHeight: el.naturalHeight || 800,
        }))
      : [{
          src: clickedImg.src,
          alt: clickedImg.alt || '',
          naturalWidth: clickedImg.naturalWidth || 1200,
          naturalHeight: clickedImg.naturalHeight || 800,
        }];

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

  closeLightbox() {
    this.imageLightboxService.close(this);
  }

  onPreviewContextMenu(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    const containerEl = target.closest('.md-pic-container') as HTMLElement | null;
    const imgEl = (target.tagName === 'IMG' ? target : containerEl?.querySelector('img')) as HTMLImageElement | null;
    if (!imgEl || !imgEl.src) {
      return;
    }
    this.openImageContextMenu(event, {
      imgEl,
      containerEl,
      src: imgEl.src,
      alt: imgEl.alt || '',
    });
  }

  private openImageContextMenu(
    event: MouseEvent,
    meta: {
      imgEl: HTMLImageElement | null;
      containerEl: HTMLElement | null;
      src: string;
      alt: string;
    },
  ) {
    const items: MenuDataItem[] = [
      {
        label: this.i18n.t('note.doc.ctxCopyImg'),
        action: 'copy-image',
        iconName: 'copy',
        handle: () => {
          void this.copyInlineImageToClipboard(meta.src, meta.imgEl);
        },
      },
    ];

    if (meta.imgEl) {
      items.push({
        label: this.i18n.t('note.doc.ctxLightbox'),
        action: 'open-lightbox',
        iconName: 'search-content',
        handle: () => {
          if (meta.imgEl && meta.imgEl.src) {
            this.openLightbox(meta.imgEl);
          }
        },
      });
    }

    if (!this.readonlyNote && meta.containerEl) {
      items.push({
        label: this.i18n.t('note.doc.ctxResizeImg'),
        action: 'resize-image',
        iconName: 'resize',
        handle: () => {
          if (meta.containerEl && !this.readonlyNote) {
            this.markdownTool?.enterResizeMode(meta.containerEl);
          }
        },
      });
    }

    this.imgContextMenuData = items;
    this.cdr.detectChanges();
    this.imgCtxTrigger?._openOnContextMenu(event);
  }

  public closeImageContextMenu() {
    this.imgCtxTrigger?.close();
  }

  private async copyInlineImageToClipboard(src: string, imgEl: HTMLImageElement | null): Promise<boolean> {
    const ok = await copyImageToNativeClipboard(src, imgEl);
    this.showImageToast(this.i18n.t(ok ? 'note.doc.imgCopied' : 'note.doc.imgCopyFailed'));
    return ok;
  }

  private showImageToast(text: string) {
    clearTimeout(this.imgToastTimer);
    this.zone.run(() => {
      this.imgToastText = text;
      this.cdr.markForCheck();
    });
    this.imgToastTimer = setTimeout(() => {
      this.zone.run(() => {
        this.imgToastText = null;
        this.cdr.markForCheck();
      });
    }, 1600);
  }

  public scrollToTocHeading(tocId: number, scroller: HTMLElement) {
    this.flushRemainingChunksSync();
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      return;
    }
    const sectionIndex = this.tocItems instanceof CompactTocStore
      ? this.tocItems.getSectionIndex(tocId)
      : this.tocItems.find((t) => t.id === tocId)?.sectionIndex;
    if (this.virtualSlots.length > 0 && sectionIndex !== undefined) {
      const secIdx = Math.min(Math.max(0, sectionIndex), this.virtualSlots.length - 1);
      const targetSlot = this.virtualSlots[secIdx];
      if (!targetSlot.hydrated) {
        this.hydrateVirtualSlot(targetSlot, this.renderToken, null, 0);
      }
      if (secIdx + 1 < this.virtualSlots.length && !this.virtualSlots[secIdx + 1].hydrated) {
        this.hydrateVirtualSlot(this.virtualSlots[secIdx + 1], this.renderToken, null, 0);
      }
      let headingEl = targetSlot.el.querySelector<HTMLElement>(`[data-toc-id="${tocId}"]`);
      if (!headingEl && this.liveSectionEditors.has(secIdx)) {
        const localIdx = tocId - targetSlot.section.tocStartId;
        const pmHeadings = targetSlot.el.querySelectorAll<HTMLElement>(
          '.ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4',
        );
        if (localIdx >= 0 && localIdx < pmHeadings.length) {
          headingEl = pmHeadings[localIdx];
        }
      }
      const targetAnchor = headingEl || targetSlot.el;
      const scrollerRect = scroller.getBoundingClientRect();
      const targetRect = targetAnchor.getBoundingClientRect();
      const targetScrollTop = Math.max(0, scroller.scrollTop + (targetRect.top - scrollerRect.top) - 52);
      const jumpDist = Math.abs(targetScrollTop - scroller.scrollTop);
      if (jumpDist > 3600) {
        scroller.scrollTop = targetScrollTop;
        this.ensureSectionsForViewport(scroller);
        // 水合前后相邻槽位后再做一次 0 误差精校准
        const alignedRect = targetAnchor.getBoundingClientRect();
        const drift = alignedRect.top - scroller.getBoundingClientRect().top - 52;
        if (Math.abs(drift) > 2) {
          scroller.scrollTop = Math.max(0, scroller.scrollTop + drift);
        }
      } else {
        scroller.scrollTo({top: targetScrollTop, behavior: 'smooth'});
        this.ensureSectionsForViewport(scroller);
      }
      return;
    }

    const headingEl = bodyEl.querySelector<HTMLElement>(`[data-toc-id="${tocId}"]`);
    if (!headingEl) {
      return;
    }
    const chunk = headingEl.closest('.md-chunk') as HTMLElement | null;
    if (chunk) {
      chunk.style.setProperty('content-visibility', 'visible');
    }
    const scrollerRect = scroller.getBoundingClientRect();
    const targetRect = headingEl.getBoundingClientRect();
    const targetScrollTop = Math.max(0, scroller.scrollTop + (targetRect.top - scrollerRect.top) - 52);
    scroller.scrollTo({top: targetScrollTop, behavior: 'smooth'});
  }

  public getActiveTocId(scroller: HTMLElement): number {
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl || !this.tocItems.length) {
      return 0;
    }
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (maxScroll > 40 && scroller.scrollTop >= maxScroll - 4) {
      const lastItem = getTocItemAt(this.tocItems, this.tocItems.length - 1);
      return lastItem ? lastItem.id : Math.max(0, this.tocItems.length - 1);
    }
    const scrollerRect = scroller.getBoundingClientRect();
    const threshold = scrollerRect.top + 88;

    if (this.virtualSlots.length > 0) {
      const bodyRect = bodyEl.getBoundingClientRect();
      const viewTop = scrollerRect.top - bodyRect.top;
      const curIdx = this.findFirstSlotIndexAtY(Math.max(0, viewTop));
      const scanFrom = Math.max(0, curIdx - 1);
      const scanTo = Math.min(this.virtualSlots.length - 1, curIdx + 1);
      let foundId: number | null = null;
      for (let s = scanFrom; s <= scanTo; s++) {
        const slot = this.virtualSlots[s];
        if (!slot.hydrated) {
          continue;
        }
        if (this.liveSectionEditors.has(slot.secIdx)) {
          const pmHeadings = slot.el.querySelectorAll<HTMLElement>(
            '.ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4',
          );
          for (let i = 0; i < pmHeadings.length; i++) {
            const h = pmHeadings[i];
            if (h.getBoundingClientRect().top <= threshold) {
              foundId = Math.min(this.tocItems.length - 1, slot.section.tocStartId + i);
            } else {
              return foundId !== null ? foundId : slot.section.tocStartId;
            }
          }
          continue;
        }
        const headings = slot.el.querySelectorAll<HTMLElement>('[data-toc-id]');
        for (let i = 0; i < headings.length; i++) {
          const h = headings[i];
          if (h.getBoundingClientRect().top <= threshold) {
            foundId = Number(h.getAttribute('data-toc-id') || '0');
          } else {
            return foundId !== null ? foundId : slot.section.tocStartId;
          }
        }
      }
      if (foundId !== null) {
        return foundId;
      }
      const curSlot = this.virtualSlots[curIdx];
      return curSlot ? Math.min(curSlot.section.tocStartId, this.tocItems.length - 1) : 0;
    }

    const headings = bodyEl.querySelectorAll<HTMLElement>('[data-toc-id]');
    let activeId = getTocItemAt(this.tocItems, 0)?.id ?? 0;
    for (let i = 0; i < headings.length; i++) {
      const h = headings[i];
      if (h.getBoundingClientRect().top <= threshold) {
        activeId = Number(h.getAttribute('data-toc-id') || '0');
      } else {
        break;
      }
    }
    return activeId;
  }

  onPreviewClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }

    // 0. 文章图片右上角「打开灯箱」按钮点击入口
    const lightboxBtn = target.closest('.md-pic-btn-lightbox') as HTMLElement | null;
    if (lightboxBtn) {
      const img = lightboxBtn.closest('.md-pic-container')?.querySelector('img') as HTMLImageElement | null;
      if (img && img.src) {
        event.preventDefault();
        event.stopPropagation();
        this.openLightbox(img);
      }
      return;
    }

    // 0.5 外部链接使用系统默认浏览器打开，页内 #锚点走目录/虚拟节安全跳转（避免破坏 Angular Hash 路由）
    const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
    if (anchor) {
      const href = (anchor.getAttribute('href') || '').trim();
      if (/^https?:\/\//i.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        void openExternal(href).catch(() => {});
        return;
      }
      if (href.startsWith('#')) {
        event.preventDefault();
        event.stopPropagation();
        this.jumpToInternalAnchor(href);
        return;
      }
    }

    // 1. 预览态任务清单复选框直接点击切换并持久化落盘
    const taskCheckbox = target.closest('input.task-list-item-checkbox') as HTMLInputElement | null;
    if (taskCheckbox) {
      if (this.readonlyNote) {
        event.preventDefault();
        return;
      }
      event.stopPropagation();
      this.toggleTaskCheckboxInMarkdown(taskCheckbox);
      return;
    }

    // 2. 代码块一键复制
    const copyBtn = target.closest('.code-copy-btn') as HTMLElement | null;
    if (copyBtn) {
      event.preventDefault();
      event.stopPropagation();
      this.copyCodeContainer(copyBtn);
      return;
    }

    // 3. 代码块展开/收起
    const foldBar = target.closest('.code-fold-bar') as HTMLElement | null;
    if (foldBar) {
      event.preventDefault();
      event.stopPropagation();
      const container = foldBar.closest('.racoon-code-render-container.is-collapsible') as HTMLElement | null;
      if (container) {
        this.toggleCodeContainerManual(container, foldBar);
      }
      return;
    }

    // 3.5 超大文档按需分块 AST 所见即所得编辑（点击尚未升格的虚拟块时原地无缝升格并精准落光标）
    if (this.sectionEditEnabled && !this.readonlyNote && !event.altKey) {
      if (target.closest('.wysiwyg-scroller, .rc-bubble-bar, .rc-slash-menu, .context-menu-container, .cdk-overlay-container, .rc-blk-gutter, .rc-blk-badge')) {
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        const slotEl = target.closest('.md-section-slot[data-sec-idx]') as HTMLElement | null;
        if (slotEl) {
          const secIdx = Number(slotEl.getAttribute('data-sec-idx') || '-1');
          if (secIdx >= 0) {
            this.promoteSectionSlotToWysiwyg(secIdx, {
              focusCoords: { x: event.clientX, y: event.clientY },
            });
          }
          return;
        }
      }
    }

    // 4. 预览态 ⌥ + 点击任意段落/标题/列表/代码块 -> 直接跳转到编辑器对应源码行
    if (event.altKey && !this.readonlyNote) {
      const sourceBlock = target.closest('[data-source-line]') as HTMLElement | null;
      if (sourceBlock) {
        const line = Number(sourceBlock.getAttribute('data-source-line') || '1');
        event.preventDefault();
        event.stopPropagation();
        this.jumpToEditLine.emit({
          line: Math.max(1, line),
          clientX: event.clientX,
          clientY: event.clientY,
        });
      }
    }
  }

  private toggleTaskCheckboxInMarkdown(checkbox: HTMLInputElement) {
    const li = checkbox.closest('li[data-source-line]') as HTMLElement | null;
    const raw = this.markdown ?? '';
    if (!li || !raw) {
      return;
    }
    const sourceLine1Based = Number(li.getAttribute('data-source-line') || '0');
    if (sourceLine1Based <= 0) {
      return;
    }

    const lines = raw.split('\n');
    const taskPattern = /^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX](\])/;
    const candidateIndices = [sourceLine1Based - 1, sourceLine1Based, sourceLine1Based - 2];
    let matchedIdx = -1;
    for (const idx of candidateIndices) {
      if (idx >= 0 && idx < lines.length && taskPattern.test(lines[idx])) {
        matchedIdx = idx;
        break;
      }
    }
    if (matchedIdx === -1) {
      return;
    }

    const markChar = checkbox.checked ? 'x' : ' ';
    lines[matchedIdx] = lines[matchedIdx].replace(taskPattern, `$1${markChar}$2`);
    const nextMarkdown = lines.join('\n');

    li.classList.toggle('task-checked', checkbox.checked);
    const title = this.displayedTitle;
    this.lastRenderedKey =
      `${this.noteId ?? 0}::${this.readerMeta?.docKey ?? ''}::${title}::${nextMarkdown.length}::${nextMarkdown.slice(0, 48)}::${nextMarkdown.slice(-48)}`;
    this.markdownService.invalidateNoteRenderCache(this.noteId);
    this.markdownMutate.emit(nextMarkdown);
  }

  // ==================== 超大文档视口按需透明 TipTap 池（与常规 Block 模式 1:1 一致交互） ====================

  private scheduleViewportWysiwygPromotion(delayMs: number): void {
    clearTimeout(this.sectionPromoteTimer);
    if (!this.sectionEditEnabled || this.readonlyNote || !this.active || this.virtualSearchActive) {
      return;
    }
    const token = this.renderToken;
    this.zone.runOutsideAngular(() => {
      this.sectionPromoteTimer = setTimeout(() => {
        this.sectionPromoteTimer = null;
        if (
          token !== this.renderToken ||
          !this.sectionEditEnabled ||
          this.readonlyNote ||
          !this.active ||
          this.virtualSearchActive
        ) {
          return;
        }
        this.promoteVisibleSectionsToWysiwyg();
      }, delayMs);
    });
  }

  private promoteVisibleSectionsToWysiwyg(): void {
    if (!this.virtualSlots.length || !this.sectionEditEnabled || this.readonlyNote || this.virtualSearchActive) {
      return;
    }
    const bodyEl = this.contentBodyRef?.nativeElement;
    const scroller = this.getParentScroller();
    if (!bodyEl || !scroller) {
      return;
    }
    const bodyRect = bodyEl.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const viewTop = scrollerRect.top - bodyRect.top;
    const viewBot = viewTop + scroller.clientHeight;
    const startIdx = this.findFirstSlotIndexAtY(Math.max(0, viewTop - 80));

    let promoted = 0;
    for (let i = startIdx; i < this.virtualSlots.length; i++) {
      const slot = this.virtualSlots[i];
      const sTop = slot.el.offsetTop;
      const sH = slot.el.offsetHeight;
      if (sTop > viewBot + 80) {
        break;
      }
      if (sTop + sH < viewTop - 80) {
        continue;
      }
      if (!this.liveSectionEditors.has(slot.secIdx)) {
        this.promoteSectionSlotToWysiwyg(slot.secIdx);
        promoted++;
        if (promoted >= 2) {
          break;
        }
      }
    }
  }

  private captureSlotAnchor(
    slotEl: HTMLElement,
    anchorViewportY: number,
  ): { textKey: string; oldTop: number } | null {
    const children = slotEl.children;
    if (!children.length) {
      return null;
    }
    let bestEl: HTMLElement | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0) continue;
      const dist = anchorViewportY < r.top
        ? r.top - anchorViewportY
        : anchorViewportY > r.bottom
          ? anchorViewportY - r.bottom
          : 0;
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = el;
        if (dist === 0) break;
      }
    }
    if (!bestEl) {
      return null;
    }
    const textKey = (bestEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 44);
    if (!textKey) {
      return null;
    }
    return { textKey, oldTop: bestEl.getBoundingClientRect().top };
  }

  private compensateScrollFromAnchor(
    scroller: HTMLElement,
    mountHost: HTMLElement,
    anchor: { textKey: string; oldTop: number } | null,
    slotTop: number,
    prevH: number,
    newH: number,
    viewTop: number,
  ): void {
    if (anchor) {
      const pm = mountHost.querySelector('.ProseMirror');
      if (pm) {
        const kids = pm.children;
        for (let i = 0; i < kids.length; i++) {
          const el = kids[i];
          if (!(el instanceof HTMLElement)) continue;
          const tk = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 44);
          if (tk === anchor.textKey) {
            const diff = el.getBoundingClientRect().top - anchor.oldTop;
            if (Math.abs(diff) >= 0.5 && Math.abs(diff) < 3000) {
              scroller.scrollTop += diff;
            }
            return;
          }
        }
      }
    }
    const delta = newH - prevH;
    if (delta !== 0 && slotTop + prevH <= viewTop + 4) {
      scroller.scrollTop += delta;
    }
  }

  public promoteSectionSlotToWysiwyg(
    secIdx: number,
    opts?: {
      focusCoords?: { x: number; y: number };
      hoverCoords?: { x: number; y: number };
      focusEdge?: 'start' | 'end';
    },
  ): WysiwygEditorComponent | null {
    if (!this.sectionEditEnabled || this.readonlyNote || !this.active) {
      return null;
    }
    const existing = this.liveSectionEditors.get(secIdx);
    if (existing) {
      existing.lastUsedAt = performance.now();
      if (opts?.focusCoords) {
        existing.compRef.instance.focusAtCoords(opts.focusCoords.x, opts.focusCoords.y);
      } else if (opts?.focusEdge) {
        existing.compRef.instance.focusEdge(opts.focusEdge);
      } else if (opts?.hoverCoords) {
        existing.compRef.instance.hoverAtCoords(opts.hoverCoords.x, opts.hoverCoords.y);
      }
      return existing.compRef.instance;
    }

    const slot = this.virtualSlots[secIdx];
    if (!slot || slot.section.charLen > MAX_SECTION_WYSIWYG_CHARS) {
      return null;
    }

    const scroller = this.getParentScroller();
    const bodyEl = this.contentBodyRef?.nativeElement;
    const prevH = slot.el.offsetHeight;
    const slotTop = slot.el.offsetTop;
    const viewTop = scroller && bodyEl
      ? scroller.getBoundingClientRect().top - bodyEl.getBoundingClientRect().top
      : (scroller ? scroller.scrollTop : 0);
    const anchorViewportY =
      opts?.focusCoords?.y ??
      opts?.hoverCoords?.y ??
      (scroller ? scroller.getBoundingClientRect().top + 120 : 120);
    const anchor = scroller && slot.hydrated ? this.captureSlotAnchor(slot.el, anchorViewportY) : null;

    const sectionMd = getStreamSectionText(slot.section, this.markdown || '');
    const mountHost = document.createElement('div');
    mountHost.className = 'md-section-editor-mount';
    slot.el.innerHTML = '';
    slot.el.style.height = '';
    slot.el.classList.add('is-hydrated', 'is-editing-section');
    slot.el.appendChild(mountHost);
    if (!slot.hydrated) {
      slot.hydrated = true;
      this.hydratedSlotSet.add(slot);
      this.virtualHydratedCount = this.hydratedSlotSet.size;
    }

    const compRef = this.zone.run(() => {
      const ref = createComponent(WysiwygEditorComponent, {
        environmentInjector: this.envInjector,
        hostElement: mountHost,
      });
      ref.setInput('sectionMode', true);
      ref.setInput('active', true);
      ref.setInput('noteId', this.noteId);
      ref.setInput('markdown', sectionMd);
      ref.setInput('readonly', this.readonlyNote);
      ref.setInput('wide', this.noteService.readingWidth === 'wide');
      return ref;
    });

    const subs = new Subscription();
    subs.add(
      compRef.instance.markdownChange.subscribe((nextSectionMd: string) => {
        this.applySectionMarkdownPatch(secIdx, nextSectionMd);
      }),
    );
    subs.add(
      compRef.instance.switchToSource.subscribe(() => {
        this.flushAllLiveSectionEditors();
        this.requestSwitchToSource.emit();
      }),
    );
    subs.add(
      compRef.instance.edgeNavigate.subscribe((dir: 'prev' | 'next') => {
        const nextIdx = dir === 'prev' ? secIdx - 1 : secIdx + 1;
        if (nextIdx >= 0 && nextIdx < this.virtualSlots.length) {
          this.promoteSectionSlotToWysiwyg(nextIdx, {
            focusEdge: dir === 'prev' ? 'end' : 'start',
          });
        }
      }),
    );

    this.zone.run(() => {
      this.appRef.attachView(compRef.hostView);
      compRef.changeDetectorRef.detectChanges();
    });

    const entry: LiveSectionEditorEntry = {
      secIdx,
      compRef,
      subs,
      lastUsedAt: performance.now(),
    };
    this.liveSectionEditors.set(secIdx, entry);

    const newH = slot.el.offsetHeight;
    slot.measuredHeight = newH;
    if (scroller) {
      this.compensateScrollFromAnchor(scroller, mountHost, anchor, slotTop, prevH, newH, viewTop);
    }

    if (opts?.focusCoords) {
      compRef.instance.focusAtCoords(opts.focusCoords.x, opts.focusCoords.y);
    } else if (opts?.focusEdge) {
      compRef.instance.focusEdge(opts.focusEdge);
    } else if (opts?.hoverCoords) {
      compRef.instance.hoverAtCoords(opts.hoverCoords.x, opts.hoverCoords.y);
    }

    this.enforceLiveSectionPoolCap(secIdx);
    return compRef.instance;
  }

  private enforceLiveSectionPoolCap(keepSecIdx: number): void {
    if (this.liveSectionEditors.size <= MAX_LIVE_SECTION_EDITORS) {
      return;
    }
    const candidates: LiveSectionEditorEntry[] = [];
    this.liveSectionEditors.forEach((entry) => {
      if (entry.secIdx === keepSecIdx) return;
      if (entry.compRef.instance.isDraggingBlock) return;
      candidates.push(entry);
    });
    candidates.sort((a, b) => {
      const af = a.compRef.instance.hasEditorFocus ? 1 : 0;
      const bf = b.compRef.instance.hasEditorFocus ? 1 : 0;
      if (af !== bf) return af - bf;
      return Math.abs(b.secIdx - keepSecIdx) - Math.abs(a.secIdx - keepSecIdx);
    });
    while (this.liveSectionEditors.size > MAX_LIVE_SECTION_EDITORS && candidates.length > 0) {
      const victim = candidates.shift()!;
      this.demoteSectionEditor(victim.secIdx, false);
    }
  }

  private demoteFarSectionEditors(viewTop: number, viewBot: number): void {
    if (this.liveSectionEditors.size === 0) {
      return;
    }
    const keepTop = viewTop - SECTION_DEMOTE_DISTANCE_PX;
    const keepBot = viewBot + SECTION_DEMOTE_DISTANCE_PX;
    const toDemote: number[] = [];
    this.liveSectionEditors.forEach((entry, secIdx) => {
      if (entry.compRef.instance.isDraggingBlock) {
        return;
      }
      const slot = this.virtualSlots[secIdx];
      if (!slot) {
        toDemote.push(secIdx);
        return;
      }
      const top = slot.el.offsetTop;
      const h = slot.el.offsetHeight;
      if (top + h < keepTop || top > keepBot) {
        toDemote.push(secIdx);
      }
    });
    for (const idx of toDemote) {
      this.demoteSectionEditor(idx, false);
    }
  }

  private demoteSectionEditor(secIdx: number, rehydrateHtml: boolean): void {
    const entry = this.liveSectionEditors.get(secIdx);
    if (!entry) {
      return;
    }
    const flushed = entry.compRef.instance.flushPendingMarkdown();
    if (flushed !== null) {
      this.applySectionMarkdownPatch(secIdx, flushed);
    }

    const slot = this.virtualSlots[secIdx];
    const exactH = slot ? Math.max(1, slot.el.offsetHeight) : 0;

    entry.subs.unsubscribe();
    this.liveSectionEditors.delete(secIdx);
    try {
      this.appRef.detachView(entry.compRef.hostView);
      entry.compRef.destroy();
    } catch {}

    if (!slot || !slot.el) {
      return;
    }
    slot.el.classList.remove('is-editing-section');
    if (rehydrateHtml) {
      slot.hydrated = false;
      this.hydratedSlotSet.delete(slot);
      this.virtualHydratedCount = this.hydratedSlotSet.size;
      const scroller = this.getParentScroller();
      const viewTop = scroller ? scroller.scrollTop : 0;
      this.hydrateVirtualSlot(slot, this.renderToken, scroller, viewTop);
    } else {
      slot.measuredHeight = exactH;
      slot.estimatedHeight = exactH;
      slot.el.style.height = `${exactH}px`;
      slot.el.innerHTML = '';
      slot.el.classList.remove('is-hydrated');
      slot.hydrated = false;
      slot.highlightedSearchToken = 0;
      slot.searchMarks = [];
      this.hydratedSlotSet.delete(slot);
      this.virtualHydratedCount = this.hydratedSlotSet.size;
    }
  }

  private destroyAllLiveSectionEditorsOnly(): void {
    if (this.liveSectionEditors.size === 0) {
      return;
    }
    const entries = Array.from(this.liveSectionEditors.values());
    this.liveSectionEditors.clear();
    for (const entry of entries) {
      entry.subs.unsubscribe();
      try {
        this.appRef.detachView(entry.compRef.hostView);
        entry.compRef.destroy();
      } catch {}
    }
  }

  public flushAllLiveSectionEditors(): void {
    if (this.liveSectionEditors.size === 0) {
      return;
    }
    this.liveSectionEditors.forEach((entry, secIdx) => {
      const flushed = entry.compRef.instance.flushPendingMarkdown();
      if (flushed !== null) {
        this.applySectionMarkdownPatch(secIdx, flushed);
      }
    });
  }

  public demoteAllSectionEditors(rehydrateHtml: boolean): void {
    clearTimeout(this.sectionPromoteTimer);
    this.sectionPromoteTimer = null;
    if (this.liveSectionEditors.size === 0) {
      return;
    }
    const indices = Array.from(this.liveSectionEditors.keys());
    for (const secIdx of indices) {
      this.demoteSectionEditor(secIdx, rehydrateHtml);
    }
  }

  public commitActiveSectionEditorIfAny(): void {
    this.flushAllLiveSectionEditors();
  }

  private applySectionMarkdownPatch(secIdx: number, nextSectionMd: string): void {
    const slot = this.virtualSlots[secIdx];
    const full = this.markdown || '';
    if (!slot || slot.section.startOffset < 0 || slot.section.endOffset > full.length) {
      return;
    }
    const sec = slot.section;
    const origSlice = full.slice(sec.startOffset, sec.endOffset);
    // 保留原切片尾部换行结构，避免相邻虚拟块拼接时融合粘连
    const trailingMatch = origSlice.match(/\n+$/);
    const trailingNl = trailingMatch ? trailingMatch[0] : '';
    const trimmedNext = nextSectionMd.replace(/\n+$/, '');
    const patchedSlice = trimmedNext + trailingNl;
    if (patchedSlice === origSlice) {
      return;
    }

    const nextFull = full.slice(0, sec.startOffset) + patchedSlice + full.slice(sec.endOffset);
    const delta = patchedSlice.length - origSlice.length;
    sec.endOffset += delta;
    sec.charLen = patchedSlice.length;
    sec.text = undefined;
    for (let j = secIdx + 1; j < this.virtualSlots.length; j++) {
      this.virtualSlots[j].section.startOffset += delta;
      this.virtualSlots[j].section.endOffset += delta;
    }

    this.virtualSlotHtmlCache.delete(secIdx);
    this.markdown = nextFull;
    const title = this.displayedTitle;
    this.lastRenderedKey =
      `${this.noteId ?? 0}::${this.readerMeta?.docKey ?? ''}::${title}::${nextFull.length}::${nextFull.slice(0, 48)}::${nextFull.slice(-48)}`;
    this.markdownService.invalidateNoteRenderCache(this.noteId);
    this.markdownMutate.emit(nextFull);
  }

  private copyCodeContainer(copyBtn: HTMLElement) {
    const container = copyBtn.closest('.racoon-code-render-container');
    const pre = container?.querySelector<HTMLElement>('pre.container');
    const codeText = pre?.textContent ?? '';
    if (!codeText) {
      return;
    }
    const markCopied = () => {
      const prevTimer = (copyBtn as any).__copiedTimer;
      if (prevTimer) {
        clearTimeout(prevTimer);
      }
      copyBtn.classList.add('is-copied');
      (copyBtn as any).__copiedTimer = setTimeout(() => {
        copyBtn.classList.remove('is-copied');
      }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(codeText).then(markCopied).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = codeText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        markCopied();
      } catch {
      }
      ta.remove();
    }
  }

  private toggleCodeContainerManual(container: HTMLElement, foldBar: HTMLElement) {
    const currentlyCollapsed = container.classList.contains('is-collapsed');
    if (currentlyCollapsed) {
      container.setAttribute('data-user-expanded', 'true');
      this.setCodeContainerExpanded(container, foldBar, true, true);
      return;
    }

    container.setAttribute('data-user-expanded', 'false');
    container.setAttribute('data-search-expanded', 'false');

    const scroller = this.markdownMountRef?.nativeElement.closest('.preview-container') as HTMLElement | null;
    if (scroller) {
      const containerTop = container.getBoundingClientRect().top;
      const scrollerTop = scroller.getBoundingClientRect().top;
      // 若长代码块顶部已滚出可视区上方，收拢后将代码块顶部平滑锚定回视口顶部，防止页面跳丢阅读位置
      if (containerTop < scrollerTop) {
        this.setCodeContainerExpanded(container, foldBar, false, false);
        scroller.scrollTop += (containerTop - scrollerTop - 24);
        return;
      }
    }

    this.setCodeContainerExpanded(container, foldBar, false, true);
  }

  private setCodeContainerExpanded(
    container: HTMLElement,
    foldBar: HTMLElement | null,
    expand: boolean,
    animate: boolean,
  ) {
    const viewport = container.querySelector<HTMLElement>('.code-viewport');
    const pre = viewport?.querySelector<HTMLElement>('pre.container');
    if (!viewport || !pre) {
      container.classList.toggle('is-expanded', expand);
      container.classList.toggle('is-collapsed', !expand);
      foldBar?.setAttribute('aria-expanded', expand ? 'true' : 'false');
      return;
    }

    const prevTimer = (viewport as any).__foldTimer;
    if (prevTimer) {
      clearTimeout(prevTimer);
      (viewport as any).__foldTimer = 0;
    }

    const clearInlineTransition = () => {
      viewport.style.height = '';
      viewport.style.overflow = '';
      viewport.style.transition = '';
      pre.style.maxHeight = '';
    };

    if (!animate) {
      clearInlineTransition();
      container.classList.toggle('is-expanded', expand);
      container.classList.toggle('is-collapsed', !expand);
      foldBar?.setAttribute('aria-expanded', expand ? 'true' : 'false');
      return;
    }

    if (expand) {
      const startH = viewport.offsetHeight;
      clearInlineTransition();
      container.classList.remove('is-collapsed');
      container.classList.add('is-expanded');
      foldBar?.setAttribute('aria-expanded', 'true');
      const targetH = viewport.scrollHeight;
      if (targetH > startH && targetH <= MAX_ANIMATED_CODE_HEIGHT) {
        viewport.style.height = `${startH}px`;
        viewport.style.overflow = 'hidden';
        void viewport.offsetHeight;
        viewport.style.transition = 'height 220ms cubic-bezier(.22, 1, .36, 1)';
        viewport.style.height = `${targetH}px`;
        (viewport as any).__foldTimer = setTimeout(clearInlineTransition, 230);
      }
      return;
    }

    const startH = viewport.offsetHeight;
    if (startH > COLLAPSED_CODE_HEIGHT && startH <= MAX_ANIMATED_CODE_HEIGHT) {
      pre.style.maxHeight = 'none';
      viewport.style.height = `${startH}px`;
      viewport.style.overflow = 'hidden';
      void viewport.offsetHeight;
      container.classList.remove('is-expanded');
      container.classList.add('is-collapsed');
      foldBar?.setAttribute('aria-expanded', 'false');
      viewport.style.transition = 'height 200ms cubic-bezier(.22, 1, .36, 1)';
      viewport.style.height = `${COLLAPSED_CODE_HEIGHT}px`;
      (viewport as any).__foldTimer = setTimeout(clearInlineTransition, 210);
    } else {
      clearInlineTransition();
      container.classList.remove('is-expanded');
      container.classList.add('is-collapsed');
      foldBar?.setAttribute('aria-expanded', 'false');
    }
  }

  private syncSearchAutoExpand(matches: HTMLElement[]) {
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      return;
    }
    const matchCountByContainer = new Map<HTMLElement, number>();
    for (const matchEl of matches) {
      const container = matchEl.closest('.racoon-code-render-container.is-collapsible') as HTMLElement | null;
      if (container) {
        matchCountByContainer.set(container, (matchCountByContainer.get(container) ?? 0) + 1);
      }
    }

    bodyEl.querySelectorAll<HTMLElement>('.racoon-code-render-container.is-collapsible').forEach((container) => {
      const foldBar = container.querySelector<HTMLElement>('.code-fold-bar');
      const matchBadge = foldBar?.querySelector<HTMLElement>('.fold-match');
      const count = matchCountByContainer.get(container) ?? 0;
      const userExpanded = container.getAttribute('data-user-expanded') === 'true';
      const searchExpanded = count > 0;

      container.setAttribute('data-search-expanded', searchExpanded ? 'true' : 'false');
      if (foldBar && matchBadge) {
        if (count > 0) {
          foldBar.setAttribute('data-has-match', 'true');
          matchBadge.setAttribute('data-match', this.i18n.t('note.doc.matchBadge', {count}));
        } else {
          foldBar.removeAttribute('data-has-match');
          matchBadge.removeAttribute('data-match');
        }
      }

      const shouldExpand = userExpanded || searchExpanded;
      const isCurrentlyExpanded = container.classList.contains('is-expanded');
      if (shouldExpand !== isCurrentlyExpanded) {
        this.setCodeContainerExpanded(container, foldBar, shouldExpand, false);
      }
    });
  }

  private clearSearchAutoExpand() {
    const bodyEl = this.contentBodyRef?.nativeElement;
    if (!bodyEl) {
      return;
    }
    bodyEl.querySelectorAll<HTMLElement>('.racoon-code-render-container.is-collapsible').forEach((container) => {
      const foldBar = container.querySelector<HTMLElement>('.code-fold-bar');
      const matchBadge = foldBar?.querySelector<HTMLElement>('.fold-match');
      container.setAttribute('data-search-expanded', 'false');
      foldBar?.removeAttribute('data-has-match');
      matchBadge?.removeAttribute('data-match');

      const userExpanded = container.getAttribute('data-user-expanded') === 'true';
      const isCurrentlyExpanded = container.classList.contains('is-expanded');
      if (userExpanded !== isCurrentlyExpanded) {
        this.setCodeContainerExpanded(container, foldBar, userExpanded, false);
      }
    });
  }

  private jumpToInternalAnchor(href: string) {
    const scroller = this.getParentScroller();
    if (!scroller) {
      return;
    }
    const slug = normalizeAnchorSlug(href);
    if (!slug || slug === 'top' || slug === 'top-of-page' || slug === '文档开头') {
      scroller.scrollTop = 0;
      this.ensureSectionsForViewport(scroller);
      return;
    }
    let matchedId: number | null = null;
    const totalToc = this.tocItems.length;
    const numMatch = slug.match(/\d{3,}/);
    const numToken = numMatch ? numMatch[0] : '';
    let fallbackNumId: number | null = null;
    let fallbackSubId: number | null = null;

    for (let i = 0; i < totalToc; i++) {
      const t = getTocItemAt(this.tocItems, i);
      if (!t) {
        continue;
      }
      const norm = normalizeAnchorSlug(t.text);
      if (norm === slug) {
        matchedId = t.id;
        break;
      }
      if (fallbackNumId === null && numToken && t.text.includes(numToken)) {
        fallbackNumId = t.id;
      }
      if (fallbackSubId === null && norm.includes(slug)) {
        fallbackSubId = t.id;
      }
    }

    const finalId = matchedId ?? fallbackNumId ?? fallbackSubId;
    if (finalId !== null) {
      this.scrollToTocHeading(finalId, scroller);
    } else if (totalToc > 0 && (slug.includes('top') || slug.includes('start') || slug.includes('begin') || slug.includes('title'))) {
      this.scrollToTocHeading(getTocItemAt(this.tocItems, 0)?.id ?? 0, scroller);
    }
  }

  setSearchMark() {
    if (!this.paneFocused) {
      if (this.virtualSearchActive) this.applyVirtualSearch('');
      if (this.hasActiveMarks && this.markdownMountRef) {
        this.unwrapSearchMarks(this.markdownMountRef.nativeElement);
        this.domSearchMarkGroups = [];
        this.hasActiveMarks = false;
        this.emitSearchOverview(null);
      }
      return;
    }
    const mountEl = this.markdownMountRef?.nativeElement;
    if (!mountEl) {
      return;
    }

    if (this.virtualSlots.length > 0) {
      const active = this.searchPanelService.searchMode === SEARCH_MODE.CONTENT && !!this.searchPanelService.keyword.trim();
      const res = this.applyVirtualSearch(active ? this.searchPanelService.keyword : '');
      this.searchPanelService.findKeywordMarkCount = res.total;
      this.searchPanelService.currentMatchIndex = res.currentIndex;
      this.cdr.markForCheck();
      return;
    }

    this.unwrapSearchMarks(mountEl);
    this.clearSearchAutoExpand();
    this.domSearchMarkGroups = [];

    if (this.searchPanelService.searchMode !== SEARCH_MODE.CONTENT || !this.searchPanelService.keyword.trim()) {
      this.hasActiveMarks = false;
      this.searchPanelService.findKeywordMarkCount = 0;
      this.searchPanelService.currentMatchIndex = 0;
      this.emitSearchOverview(null);
      this.cdr.markForCheck();
      return;
    }

    const trimmed = this.searchPanelService.keyword.trim();
    const groups = this.highlightContainerCrossNode(mountEl, trimmed.toLowerCase(), 12000);
    this.domSearchMarkGroups = groups;
    this.hasActiveMarks = groups.length > 0;
    this.searchPanelService.findKeywordMarkCount = groups.length;
    this.searchPanelService.currentMatchIndex = 0;

    if (!groups.length) {
      this.emitSearchOverview(null);
      this.cdr.markForCheck();
      return;
    }

    const leads = groups.map((g) => g[0]);
    this.syncSearchAutoExpand(leads);
    this.focusNonVirtualGroup(groups, 0);
    this.emitSearchOverview(this.buildDomMarksOverview(trimmed, leads, 0));
    this.cdr.markForCheck();
  }

  async imgResizeEventHandle(value: { id: string, width: number, height: number }) {
    if (!value.id) {
      return;
    }

    const idStrList = value.id.split('-');
    const hash = idStrList.slice(3).join('-') || idStrList[idStrList.length - 1];
    if (this.noteId !== undefined) {
      this.markdownService.updateImageConfigInMemory(this.noteId, hash, value.width, value.height);
    }
    const list = await db.getAll('image_config');
    const existItem = list.find((item) => item.noteId === this.noteId && item.hash === hash);

    if (existItem) {
      await db.update('image_config', existItem.id!, {
        width: value.width,
        height: value.height
      });
      return;
    }

    db.add('image_config', {
      noteId: this.noteId!,
      width: value.width,
      height: value.height,
      hash: hash,
      createDate: Date.now()
    });
  }
}
