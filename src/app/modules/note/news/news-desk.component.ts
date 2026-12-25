import {ThemeService} from '../../../share/theme/theme.service';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  Optional,
  ViewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { open as openExternal } from '@tauri-apps/api/shell';
import { Subscription } from 'rxjs';
import { ShortcutService } from '../../../configs/shortcut.config';
import { LocalNewsItem, NewsConnectionStatus } from './news.api';
import {
  extractBroadsheetBlocks,
  isValidExternalHttpUrl,
  NewsprintBlock,
  renderSafeNewsMarkdown,
} from './news-markdown.util';
import { NewsService } from './news.service';
import {
  NEWS_TEMPLATES,
  NewsTemplateContext,
  NewsTemplateId,
} from './templates/news-template.types';
import {
  getEffectiveNewsTimestamp,
  WaterfallOpenArticleEvent,
} from './templates/times-waterfall/times-waterfall.component';
import { PaperBurnTransitionComponent } from './transition/paper-burn-transition.component';
import { NewsScrollbarComponent } from './news-scrollbar.component';
import { NewsCodexPanelComponent } from './codex-panel/news-codex-panel.component';
import { AiGateService } from '../../../share/services/ai-gate.service';
import { getIntlLocale, I18nService } from '../../../share/i18n';
import { NoteTabsService } from '../tabs/note-tabs.service';

export type NewsTransitionPhase = 'idle' | 'to-detail' | 'to-list';

@Component({
  selector: 'racoon-news-desk',
  templateUrl: './news-desk.component.html',
  styleUrls: ['./news-desk.component.scss'],
})
export class NewsDeskComponent implements OnInit, OnDestroy {
  private readonly LIST_MAX_WIDTH = 1408;
  private readonly DETAIL_MAX_WIDTH = 940;

  @ViewChild('paperStageRef', { static: true }) paperStageRef!: ElementRef<HTMLElement>;
  @ViewChild('paperFrameRef', { static: true }) paperFrameRef!: ElementRef<HTMLElement>;
  @ViewChild('listLayerRef', { static: true }) listLayerRef!: ElementRef<HTMLElement>;
  @ViewChild('listScrollbarRef') listScrollbarRef?: NewsScrollbarComponent;
  @ViewChild('readerSlot', { static: true }) readerSlot!: ElementRef<HTMLElement>;
  @ViewChild('readerGrip', { static: true }) readerGrip!: ElementRef<HTMLElement>;
  @ViewChild('readerPage', { read: ElementRef }) readerPage?: ElementRef<HTMLElement>;
  @ViewChild('readerTab') readerTab?: ElementRef<HTMLButtonElement>;
  @ViewChild(NewsCodexPanelComponent) reader?: NewsCodexPanelComponent;
  @ViewChild('detailHead') set detailHead(ref: ElementRef<HTMLElement> | undefined) {
    this.headObserver?.disconnect();
    if (!ref) return;
    this.headObserver = new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize[0].blockSize;
      const slotStyle = this.readerSlot.nativeElement.style;
      if (slotStyle.getPropertyValue('--masthead-height') !== `${height}px`) {
        slotStyle.setProperty('--masthead-height', `${height}px`);
      }
      const scroll = this.detailScrollRef?.nativeElement;
      const anchor = this.readingAnchor;
      if (scroll && anchor && scroll.contains(anchor.range.startContainer)) {
        scroll.scrollTop += anchor.range.getBoundingClientRect().top - anchor.top;
      }
    });
    this.headObserver.observe(ref.nativeElement, { box: 'border-box' });
  }
  @ViewChild('detailLayerRef') detailLayerRef?: ElementRef<HTMLElement>;
  @ViewChild('detailScrollRef') detailScrollRef?: ElementRef<HTMLElement>;
  @ViewChild('detailScrollbarRef') detailScrollbarRef?: NewsScrollbarComponent;
  @ViewChild('burnRef', { static: true }) burnRef!: PaperBurnTransitionComponent;
  @ViewChild('burnRef', { static: true, read: ElementRef }) burnHostRef!: ElementRef<HTMLElement>;

  items: LocalNewsItem[] = [];
  allTags: string[] = [];
  totalCount = 0;
  unreadCount = 0;
  connection: NewsConnectionStatus | null = null;
  syncing = false;
  lastError = '';
  lastSyncSummary = '';

  readonly templates = NEWS_TEMPLATES;
  activeTemplateId: NewsTemplateId = 'times-waterfall';

  activeItem: LocalNewsItem | null = null;
  renderedArticle: LocalNewsItem | null = null;
  activeArticleHtml: SafeHtml = '';
  transitionPhase: NewsTransitionPhase = 'idle';

  savingNoteId: string | null = null;
  dislikeMenuId: string | null = null;
  showShortcutsModal = false;
  codexPanelOpen = false;
  codexMounted = false;
  waterfallReady = false;
  deskLoading = true;
  passage?: { text: string; x: number; y: number };
  toastText = '';

  get isSplitPane(): boolean {
    return !!this.noteTabs && this.noteTabs.panes.length > 1;
  }

  closeSplitPane(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.noteTabs) return;
    const dailyPane = this.noteTabs.panes.find((p) => p.tab.daily);
    if (dailyPane) {
      this.noteTabs.close(dailyPane.tab);
    }
  }

  get dislikeReasons(): ReadonlyArray<{ label: string; value: string }> {
    return [
      { label: this.i18n.t('news.dislike.tooBrief'), value: '精编过于简略，丢失了原文的关键细节、数字或原话，后续请在合规范围内更忠实地保留原文信息脉络' },
      { label: this.i18n.t('news.dislike.aiTone'), value: '摘要与正文复读，或 AI 腔点评与八股套话过多；后续请克制加戏，忠实还原原文内容与细节' },
      { label: this.i18n.t('news.dislike.offTopic'), value: '不关注该话题，减少同类推送' },
      { label: this.i18n.t('news.dislike.lowQuality'), value: '内容质量不高或像水文/广告' },
      { label: this.i18n.t('news.dislike.duplicate'), value: '与近期其他报道内容重复' },
    ];
  }

  private subs = new Subscription();
  private toastTimer: any = null;
  private mountRaf1 = 0;
  private mountRaf2 = 0;
  private destroyed = false;
  private blockCache = new Map<string, NewsprintBlock[]>();
  private transitionSeq = 0;
  private headObserver?: ResizeObserver;
  private readingAnchor?: { range: Range; top: number };
  private readerSlide = 0;
  private endReaderResize?: () => void;

  constructor(
    public readonly theme: ThemeService,
    public newsService: NewsService,
    public shortcutService: ShortcutService,
    private aiGate: AiGateService,
    private sanitizer: DomSanitizer,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private i18n: I18nService,
    @Optional() private noteTabs?: NoteTabsService,
  ) {}

  ngOnInit(): void {
    this.newsService.selectedTag = null;
    this.newsService.unreadOnly = false;

    this.subs.add(
      this.newsService.items$.subscribe((list) => {
        this.items = list;
        this.blockCache.clear();
        if (this.activeItem) {
          const updated = list.find((x) => x.id === this.activeItem!.id);
          if (updated) {
            this.activeItem = updated;
            if (this.renderedArticle?.id === updated.id) {
              this.renderedArticle = updated;
            }
          }
        }
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.allTags$.subscribe((tags) => {
        this.allTags = tags;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.totalCount$.subscribe((n) => {
        this.totalCount = n;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.unreadCount$.subscribe((n) => {
        this.unreadCount = n;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.connection$.subscribe((st) => {
        this.connection = st;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.syncing$.subscribe((v) => {
        this.syncing = v;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.lastError$.subscribe((err) => {
        this.lastError = err;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );
    this.subs.add(
      this.newsService.lastSyncSummary$.subscribe((msg) => {
        this.lastSyncSummary = msg;
        this.cdr.markForCheck();
        this.listScrollbarRef?.scheduleSync();
      }),
    );

    this.subs.add(
      this.i18n.locale$.subscribe(() => {
        this.cdr.markForCheck();
      }),
    );

    // Defer waterfall mounting and SQLite fetch until after the Note module shell paints,
    // keeping Vault -> Note switching instantaneous while showing the raccoon loader if needed.
    this.zone.runOutsideAngular(() => {
      this.mountRaf1 = requestAnimationFrame(() => {
        this.mountRaf1 = 0;
        if (this.destroyed) return;
        this.mountRaf2 = requestAnimationFrame(() => {
          this.mountRaf2 = 0;
          if (this.destroyed) return;
          this.zone.run(() => {
            if (this.items.length > 0) {
              this.waterfallReady = true;
              this.deskLoading = false;
              this.cdr.markForCheck();
            }
            void this.newsService.enterDesk().finally(() => {
              if (this.destroyed) return;
              this.waterfallReady = true;
              this.deskLoading = false;
              this.cdr.markForCheck();
              this.listScrollbarRef?.scheduleSync();
            });
          });
        });
      });
    });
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
    this.endReaderResize?.();
    this.headObserver?.disconnect();
    this.subs.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.burnRef?.stop();
    this.noteTabs?.setDailyLayoutState(false, false);
  }

  private syncSplitLayoutState(companionOpen = this.codexPanelOpen): void {
    const inDetail = this.activeItem !== null || this.transitionPhase === 'to-detail';
    this.noteTabs?.setDailyLayoutState(inDetail, inDetail && companionOpen);
  }

  get isDetailResting(): boolean {
    return this.transitionPhase === 'idle' && this.activeItem !== null;
  }

  get isListResting(): boolean {
    return this.transitionPhase === 'idle' && this.activeItem === null;
  }

  get isDetailNarrow(): boolean {
    return this.isDetailResting || this.transitionPhase === 'to-detail';
  }

  formatFolioNum(n: number): string {
    if (!Number.isFinite(n) || n <= 0) return '00';
    return String(n).padStart(2, '0');
  }

  getItemDayKey(item: LocalNewsItem): string {
    const ts = getEffectiveNewsTimestamp(item) || Date.now();
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  getItemEffectiveTime(item: LocalNewsItem | null | undefined): number {
    if (!item) return 0;
    return getEffectiveNewsTimestamp(item);
  }

  get issueNumber(): string {
    const baseDate = this.getItemDayKey({ published_at: Date.now() } as LocalNewsItem).replace(/-/g, '');
    return this.i18n.t('news.issue.number', { date: baseDate });
  }

  get mastheadDateLine(): string {
    const d = new Date();
    const loc = this.i18n.current;
    if (loc === 'en') {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(d);
    }
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
  }

  get templateContext(): NewsTemplateContext {
    return {
      items: this.items,
      allTags: this.allTags,
      selectedTag: null,
      unreadOnly: false,
      totalCount: this.totalCount,
      unreadCount: this.unreadCount,
      issueNumber: this.issueNumber,
      dateLine: this.mastheadDateLine,
      editionInfo: this.i18n.t('news.issue.editionInfo'),
      dislikeMenuId: this.dislikeMenuId,
      dislikeReasons: this.dislikeReasons,
      getCoverUrl: (item) => this.getCoverUrl(item),
      getBlocks: (item, maxChars = 1400, maxBlocks = 18, skipDesc = false) =>
        this.getBlocks(item, maxChars, maxBlocks, skipDesc),
      formatRelativeTime: (ts) => this.formatRelativeTime(ts),
    };
  }

  get activeIndex(): number {
    if (!this.renderedArticle) return -1;
    return this.items.findIndex((x) => x.id === this.renderedArticle!.id);
  }

  getCoverUrl(item: LocalNewsItem): string | null {
    return this.newsService.getCoverUrl(item);
  }

  getBlocks(item: LocalNewsItem, maxChars = 1400, maxBlocks = 18, skipDesc = false): NewsprintBlock[] {
    const key = `${item.id}:${maxChars}:${maxBlocks}:${skipDesc ? 1 : 0}`;
    const hit = this.blockCache.get(key);
    if (hit) return hit;
    const blocks = extractBroadsheetBlocks(
      item.desc,
      item.content_md,
      maxChars,
      maxBlocks,
      item.title,
      skipDesc,
    );
    this.blockCache.set(key, blocks);
    return blocks;
  }

  formatRelativeTime(ts: number): string {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return this.i18n.t('news.time.justNow');
    if (mins < 60) return this.i18n.t('news.time.minsAgo', { n: mins });
    const hours = Math.floor(mins / 60);
    if (hours < 24) return this.i18n.t('news.time.hoursAgo', { n: hours });
    const days = Math.floor(hours / 24);
    if (days < 7) return this.i18n.t('news.time.daysAgo', { n: days });
    const d = new Date(ts);
    if (this.i18n.current === 'en') {
      return new Intl.DateTimeFormat(getIntlLocale(), { month: 'short', day: 'numeric' }).format(d);
    }
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  formatFullTime(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    if (this.i18n.current === 'en') {
      const md = new Intl.DateTimeFormat(getIntlLocale(), { month: 'short', day: 'numeric' }).format(d);
      return `${md}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  syncNow(): void {
    void this.newsService.syncNow(false);
  }

  openSettings(): void {
    void this.router.navigate(['/setting'], { queryParams: { tab: 'news' } });
  }

  async toggleCodexPanel(): Promise<void> {
    if (!this.isDetailResting) return;
    if (!this.codexPanelOpen) {
      const ok = await this.aiGate.ensureEnabled(this.i18n.t('news.companion.title'));
      if (!ok || !this.isDetailResting) return;
    }
    this.endReaderResize?.();
    this.passage = undefined;
    const willOpen = !this.codexPanelOpen;
    if (willOpen) {
      // Expand Daily split column immediately so @container news-stage (>= 816px) holds from frame 0.
      this.syncSplitLayoutState(true);
    }
    this.pinReadingPosition();
    this.codexMounted = true;
    this.codexPanelOpen = willOpen;
    if (!this.codexPanelOpen) this.readerTab?.nativeElement.focus({ preventScroll: true });
    this.detailScrollbarRef?.scheduleSync();
    this.cdr.markForCheck();
  }

  private readerBounds() {
    const page = this.readerPage?.nativeElement;
    if (!page || !this.codexPanelOpen || !this.readerGrip.nativeElement.offsetWidth) return;
    const stage = this.paperStageRef.nativeElement;
    const style = getComputedStyle(page);
    const min = parseFloat(style.minWidth);
    const max = parseFloat(style.maxWidth);
    const edge = parseFloat(getComputedStyle(stage).paddingLeft);
    const gap = parseFloat(style.getPropertyValue('--reader-gap'));
    // 此宽度下两页正好铺满桌布。初始窗口已经较窄时，先保留原有的详情宽度。
    const flush = Math.max(min + edge * 2, stage.clientWidth - gap - this.DETAIL_MAX_WIDTH);
    return { min, max, flush, edge, gap, page, width: page.getBoundingClientRect().width };
  }

  private setReaderWidth(width: number, bounds: { min: number; max: number }): void {
    const { min, max } = bounds;
    const next = Math.min(max, Math.max(min, width));
    const style = this.paperStageRef.nativeElement.style;
    if (next <= min) style.removeProperty('--reader-preferred');
    else style.setProperty('--reader-preferred', `${next}px`);
    const grip = this.readerGrip.nativeElement;
    grip.setAttribute('aria-valuenow', String(Math.round((next - min) * 100 / (max - min))));
    grip.setAttribute('aria-valuetext', this.i18n.t('news.detail.resizeValueText', { px: Math.round(next) }));
  }

  beginReaderResize(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || this.endReaderResize) return;
    const bounds = this.readerBounds();
    if (!bounds || this.readerSlot.nativeElement.getAnimations().length) return;
    event.preventDefault();
    this.passage = undefined;
    const grip = this.readerGrip.nativeElement;
    const stage = this.paperStageRef.nativeElement;
    const { pointerId, clientX } = event;
    const { width, flush, page, min, max, edge, gap } = bounds;
    const slot = this.readerSlot.nativeElement;
    const paper = this.paperFrameRef.nativeElement;
    // 以分割杆到舞台右边的距离为坐标。居中区移动 1px 获得 2px，贴边后获得 1px。
    const reach = width + Math.max(0, flush - width) / 2;
    this.zone.runOutsideAngular(() => {
      grip.setPointerCapture(pointerId);
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const unpin = this.pinReaderPages();
      stage.classList.add('is-sizing');
      let frame = 0;
      let x = clientX;
      let last = width;
      const resolveWidth = () => {
        const distance = reach + clientX - x;
        return Math.min(max, Math.max(min, distance + Math.min(0, distance - flush)));
      };
      const draw = () => {
        frame = 0;
        const next = resolveWidth();
        if (last === next) return;
        last = next;
        // 避免逐帧更新舞台的继承变量，触发隐藏的整版瀑布流和正文重新计算样式。
        slot.style.width = `${next + gap}px`;
        page.style.width = `${next}px`;
        paper.style.marginLeft = slot.style.marginRight = `${Math.max(-edge, (min - next) / 2)}px`;
      };
      const finish = () => {
        controller.abort();
        if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
        cancelAnimationFrame(frame);
        this.setReaderWidth(resolveWidth(), bounds);
        slot.style.width = page.style.width = '';
        paper.style.marginLeft = slot.style.marginRight = '';
        this.reader?.autoResizeComposer();
        unpin();
        stage.classList.remove('is-sizing');
        this.endReaderResize = undefined;
      };
      this.endReaderResize = finish;
      grip.addEventListener('pointermove', move => {
        if (move.pointerId !== pointerId) return;
        x = move.clientX;
        if (!frame) frame = requestAnimationFrame(draw);
      }, options);
      grip.addEventListener('pointerup', up => {
        if (up.pointerId !== pointerId) return;
        x = up.clientX;
        finish();
      }, options);
      grip.addEventListener('pointercancel', finish, options);
      grip.addEventListener('lostpointercapture', finish, options);
      window.addEventListener('blur', finish, options);
      window.addEventListener('resize', finish, options);
    });
  }

  // 在浏览器完成换行、绘制前恢复两边各自正在读的文字。对话原本在末尾时保持贴底。
  private pinReaderPages(): () => void {
    const anchors: Array<() => void> = [];
    const restore = () => anchors.forEach(pin => pin());
    const observer = new ResizeObserver(restore);
    const chat = this.reader?.scrollElement;
    for (const el of [this.detailScrollRef?.nativeElement, chat]) {
      if (!el) continue;
      if (el === chat && el.scrollHeight - el.clientHeight - el.scrollTop < 2) {
        anchors.push(() => { el.scrollTop = el.scrollHeight; });
      } else if (el.scrollTop > 0) {
        const rect = el.getBoundingClientRect();
        const range = document.caretRangeFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height * .42);
        if (!range || !el.contains(range.startContainer)) continue;
        // 空白段落的折叠 Range 可能没有几何信息，此时以附近的文本行为准。
        if (!range.getClientRects().length) {
          const line = document.caretRangeFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height * .42 + 20);
          if (!line || !el.contains(line.startContainer) || !line.getClientRects().length) continue;
          range.setStart(line.startContainer, line.startOffset);
          range.collapse(true);
        }
        const top = range.getBoundingClientRect().top;
        anchors.push(() => {
          if (!el.contains(range.startContainer)) return;
          const delta = range.getBoundingClientRect().top - top;
          el.scrollTop = Math.round(el.scrollTop + delta);
        });
      }
      observer.observe(el);
    }
    return () => {
      observer.disconnect();
      restore();
      // 聊天内容正好铺满时，scrollTop 可能一直为 0，浏览器不会发出 scroll 事件。
      this.reader?.updateScrollState();
    };
  }

  resizeReaderByKey(event: KeyboardEvent): void {
    const bounds = this.readerBounds();
    if (!bounds || this.endReaderResize) return;
    const step = event.shiftKey ? 64 : 16;
    const widths: Record<string, number> = {
      ArrowLeft: bounds.width + step, ArrowRight: bounds.width - step,
      Home: bounds.min, End: bounds.max,
    };
    if (!(event.key in widths)) return;
    event.preventDefault();
    event.stopPropagation();
    this.applyReaderWidth(widths[event.key], bounds);
  }

  resetReaderWidth(): void {
    this.applyReaderWidth(0);
  }

  private applyReaderWidth(width: number, bounds = this.readerBounds()): void {
    if (!bounds || this.endReaderResize) return;
    const unpin = this.pinReaderPages();
    const stage = this.paperStageRef.nativeElement;
    stage.classList.add('is-sizing');
    this.setReaderWidth(width, bounds);
    this.reader?.autoResizeComposer();
    unpin();
    stage.classList.remove('is-sizing');
  }

  @HostListener('document:mouseup', ['$event'])
  onPassageSelection(event: MouseEvent): void {
    const target = event.target;
    if (!this.isDetailResting || !(target instanceof Element) || target.closest('.nr-ask-selection')) return;
    this.passage = undefined;
    const source = target.closest('.nr-body, .nr-deck');
    const sheet = source?.closest('.nr-sheet-inner');
    if (event.button !== 0 || !source || !sheet || !this.detailScrollRef?.nativeElement.contains(sheet)) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const text = selection.toString().trim();
    if (!text || !source.contains(range.commonAncestorContainer)) return;
    const box = sheet.getBoundingClientRect();
    const rect = range.getBoundingClientRect();
    const top = this.readerTab?.nativeElement.closest('header')?.getBoundingClientRect().bottom ?? 0;
    this.passage = {
      text,
      x: Math.max(48, Math.min(box.width - 48, event.clientX - box.left)),
      y: (rect.top > top + 44 ? rect.top - 40 : rect.bottom + 7) - box.top,
    };
  }

  async askAboutPassage(): Promise<void> {
    const text = this.passage?.text;
    if (!text) return;
    this.passage = undefined;
    window.getSelection()?.removeAllRanges();
    if (!this.codexPanelOpen) {
      await this.toggleCodexPanel();
      if (!this.codexPanelOpen) return;
      this.cdr.detectChanges();
    }
    this.reader?.setExcerpt(text);
  }

  // 纸张变窄会让正文重新折行。仅在抽页动画期间锚定报头下方的文字。
  private pinReadingPosition(): void {
    const stage = this.paperStageRef.nativeElement;
    const slide = ++this.readerSlide;
    stage.classList.toggle('is-opening-reader', !this.codexPanelOpen);
    this.readingAnchor = undefined;
    const scroll = this.detailScrollRef?.nativeElement;
    if (scroll?.scrollTop) {
      const rect = scroll.getBoundingClientRect();
      const range = document.caretRangeFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height * .42);
      if (range && scroll.contains(range.startContainer)) {
        this.readingAnchor = { range, top: range.getBoundingClientRect().top };
      }
    }
    requestAnimationFrame(async () => {
      const moving = this.readerSlot.nativeElement.getAnimations();
      await Promise.allSettled(moving.map((animation) => animation.finished));
      if (this.readerSlide !== slide) return;
      stage.classList.remove('is-opening-reader');
      this.readingAnchor = undefined;
      if (!this.codexPanelOpen) {
        this.syncSplitLayoutState(false);
      }
    });
  }

  private resolveTargetOrigin(
    targetEl: HTMLElement | undefined | null,
    clientX?: number,
    clientY?: number,
    fallback: 'center' | 'top-left' = 'center',
  ): { x: number; y: number } {
    const rect = (targetEl || this.paperFrameRef?.nativeElement)?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: 400, y: 280 };
    }
    if (typeof clientX === 'number' && typeof clientY === 'number' && (clientX !== 0 || clientY !== 0)) {
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      if (localY < 0 && fallback === 'top-left') {
        return {
          x: Math.max(36, Math.min(rect.width - 36, localX)),
          y: 18,
        };
      }
      return {
        x: Math.max(0, Math.min(rect.width, localX)),
        y: Math.max(0, Math.min(rect.height, localY)),
      };
    }
    if (fallback === 'top-left') {
      return { x: Math.min(160, rect.width * 0.15), y: 24 };
    }
    return { x: rect.width * 0.5, y: rect.height * 0.42 };
  }

  private getStageAvailableWidth(): number {
    const stageEl = this.paperStageRef?.nativeElement;
    if (!stageEl) return this.LIST_MAX_WIDTH;
    const style = window.getComputedStyle(stageEl);
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;
    return Math.max(320, Math.round(stageEl.clientWidth - padL - padR));
  }

  private lockCenteredWidth(el: HTMLElement | undefined | null, widthPx: number): void {
    if (!el) return;
    el.style.width = `${widthPx}px`;
    el.style.left = '50%';
    el.style.right = 'auto';
    el.style.marginLeft = `${-Math.round(widthPx / 2)}px`;
  }

  private clearCenteredWidth(el: HTMLElement | undefined | null): void {
    if (!el) return;
    el.style.width = '';
    el.style.left = '';
    el.style.right = '';
    el.style.marginLeft = '';
  }

  private clearTransitionInlineLayout(): void {
    const frameEl = this.paperFrameRef?.nativeElement;
    if (frameEl) {
      frameEl.style.transition = '';
      frameEl.style.maxWidth = '';
    }
    this.clearCenteredWidth(this.listLayerRef?.nativeElement);
    this.clearCenteredWidth(this.detailLayerRef?.nativeElement);
    this.clearCenteredWidth(this.burnHostRef?.nativeElement);
  }

  private clearLayerClips(): void {
    const listEl = this.listLayerRef?.nativeElement;
    if (listEl) listEl.style.clipPath = '';
    const detailEl = this.detailLayerRef?.nativeElement;
    if (detailEl) detailEl.style.clipPath = '';
  }

  openArticle(ev: WaterfallOpenArticleEvent | LocalNewsItem): void {
    this.readingAnchor = undefined;
    this.passage = undefined;
    const item = 'item' in ev ? ev.item : ev;
    const clientX = 'item' in ev ? ev.clientX : undefined;
    const clientY = 'item' in ev ? ev.clientY : undefined;

    const alreadyInDetail = this.activeItem !== null && this.transitionPhase === 'idle';
    this.dislikeMenuId = null;

    if (!item.is_read) {
      void this.newsService.markRead(item, true);
    }

    if (alreadyInDetail) {
      this.activeItem = item;
      this.renderedArticle = item;
      this.activeArticleHtml = this.sanitizer.bypassSecurityTrustHtml(
        renderSafeNewsMarkdown(item.content_md || '', { title: item.title, desc: item.desc }),
      );
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        if (this.detailScrollRef?.nativeElement) {
          this.detailScrollRef.nativeElement.scrollTop = 0;
        }
        this.detailScrollbarRef?.sync();
      });
      return;
    }

    const seq = ++this.transitionSeq;
    this.burnRef?.stop();
    this.clearLayerClips();

    const frameEl = this.paperFrameRef.nativeElement;
    const listEl = this.listLayerRef.nativeElement;
    const burnEl = this.burnHostRef.nativeElement;
    const availW = this.getStageAvailableWidth();
    const startW = Math.round(frameEl.getBoundingClientRect().width) || Math.min(availW, this.LIST_MAX_WIDTH);
    const wideW = Math.min(availW, this.LIST_MAX_WIDTH);
    const narrowW = Math.min(availW, this.DETAIL_MAX_WIDTH);

    // 1. Freeze frame at exact starting pixel width and lock list width (zero Pretext relayout while shrinking)
    frameEl.style.transition = 'none';
    frameEl.style.maxWidth = `${startW}px`;
    this.lockCenteredWidth(listEl, wideW);

    this.activeItem = item;
    this.renderedArticle = item;
    this.activeArticleHtml = this.sanitizer.bypassSecurityTrustHtml(
      renderSafeNewsMarkdown(item.content_md || '', { title: item.title, desc: item.desc }),
    );
    this.transitionPhase = 'to-detail';
    this.syncSplitLayoutState(this.codexPanelOpen);
    this.cdr.detectChanges();

    if (this.detailScrollRef?.nativeElement) {
      this.detailScrollRef.nativeElement.scrollTop = 0;
    }
    this.detailScrollbarRef?.scheduleSync();
    const detailEl = this.detailLayerRef?.nativeElement;
    if (!detailEl || !this.burnRef) {
      this.clearTransitionInlineLayout();
      this.transitionPhase = 'idle';
      this.cdr.markForCheck();
      return;
    }

    // 2. Lock incoming detail & WebGL burn overlay to the exact same wideW centered frame as listEl
    //    (nr-detail-paper stays max-width: 940px centered inside detailEl -> zero text rewrap, zero straight seam!)
    this.lockCenteredWidth(detailEl, wideW);
    this.lockCenteredWidth(burnEl, wideW);
    void frameEl.offsetWidth;

    // 3. Kick off smooth paper fold-in from startW -> narrowW in choreography with paper-ink dissolve
    frameEl.style.transition = '';
    frameEl.style.maxWidth = `${narrowW}px`;

    const origin = this.resolveTargetOrigin(detailEl, clientX, clientY, 'center');
    this.burnRef.play({
      originX: origin.x,
      originY: origin.y,
      durationMs: 640,
      onFrame: (_p, clipPolygon) => {
        if (seq !== this.transitionSeq) return;
        detailEl.style.clipPath = clipPolygon;
      },
      onComplete: () => {
        if (seq !== this.transitionSeq) return;
        detailEl.style.clipPath = '';
        this.transitionPhase = 'idle';
        this.cdr.detectChanges();
        this.clearTransitionInlineLayout();
        this.detailScrollbarRef?.sync();
      },
    });
  }

  closeArticle(event?: MouseEvent): void {
    if (!this.renderedArticle && this.transitionPhase === 'idle') return;
    this.endReaderResize?.();
    this.codexPanelOpen = false;
    this.readingAnchor = undefined;
    this.passage = undefined;

    const seq = ++this.transitionSeq;
    this.burnRef?.stop();
    this.clearLayerClips();
    this.dislikeMenuId = null;

    const frameEl = this.paperFrameRef.nativeElement;
    const listEl = this.listLayerRef?.nativeElement;
    const detailEl = this.detailLayerRef?.nativeElement;
    const burnEl = this.burnHostRef?.nativeElement;
    if (!listEl || !this.burnRef || !this.renderedArticle) {
      this.clearTransitionInlineLayout();
      this.transitionPhase = 'idle';
      this.activeItem = null;
      this.renderedArticle = null;
      this.activeArticleHtml = '';
      this.syncSplitLayoutState(false);
      this.cdr.markForCheck();
      return;
    }

    const availW = this.getStageAvailableWidth();
    const startW = Math.round(frameEl.getBoundingClientRect().width) || Math.min(availW, this.DETAIL_MAX_WIDTH);
    const wideW = Math.min(availW, this.LIST_MAX_WIDTH);

    // 1. Lock detailEl, listEl & WebGL canvas to the same centered wideW box (nr-detail-paper stays 940px centered)
    frameEl.style.transition = 'none';
    frameEl.style.maxWidth = `${startW}px`;
    this.lockCenteredWidth(detailEl, wideW);
    this.lockCenteredWidth(listEl, wideW);
    this.lockCenteredWidth(burnEl, wideW);

    this.transitionPhase = 'to-list';
    this.cdr.detectChanges();
    void frameEl.offsetWidth;

    // 2. Smoothly unfold paper back to broadsheet width alongside organic ink dissolve
    frameEl.style.transition = '';
    frameEl.style.maxWidth = `${wideW}px`;

    const origin = this.resolveTargetOrigin(
      listEl,
      event?.clientX,
      event?.clientY,
      event ? 'top-left' : 'center',
    );
    this.burnRef.play({
      originX: origin.x,
      originY: origin.y,
      durationMs: 620,
      onFrame: (_p, clipPolygon) => {
        if (seq !== this.transitionSeq) return;
        listEl.style.clipPath = clipPolygon;
      },
      onComplete: () => {
        if (seq !== this.transitionSeq) return;
        listEl.style.clipPath = '';
        this.transitionPhase = 'idle';
        this.activeItem = null;
        this.renderedArticle = null;
        this.activeArticleHtml = '';
        this.syncSplitLayoutState(false);
        this.cdr.detectChanges();
        this.clearTransitionInlineLayout();
        this.listScrollbarRef?.sync();
      },
    });
  }

  /**
   * Visual verification hook: freeze mid-transition paper-ink dissolve at a given progress.
   */
  previewBurnFrame(
    direction: 'to-detail' | 'to-list',
    progress: number,
    originX?: number,
    originY?: number,
  ): void {
    const rect = this.paperFrameRef.nativeElement.getBoundingClientRect();
    const ox = originX ?? rect.width * 0.36;
    const oy = originY ?? rect.height * 0.42;

    if (direction === 'to-detail') {
      if (!this.renderedArticle && this.items.length > 0) {
        const first = this.items[0];
        this.activeItem = first;
        this.renderedArticle = first;
        this.activeArticleHtml = this.sanitizer.bypassSecurityTrustHtml(
          renderSafeNewsMarkdown(first.content_md || '', { title: first.title, desc: first.desc }),
        );
      }
      this.transitionPhase = 'to-detail';
      this.cdr.detectChanges();
      const detailEl = this.detailLayerRef?.nativeElement;
      if (detailEl) {
        this.burnRef.renderStaticFrame(ox, oy, progress, 2.7, (_p, poly) => {
          detailEl.style.clipPath = poly;
        });
      }
    } else {
      this.transitionPhase = 'to-list';
      this.cdr.detectChanges();
      const listEl = this.listLayerRef.nativeElement;
      this.burnRef.renderStaticFrame(ox, oy, progress, 4.1, (_p, poly) => {
        listEl.style.clipPath = poly;
      });
    }
  }

  stepArticle(delta: number): void {
    const idx = this.activeIndex;
    if (idx < 0) return;
    const target = this.items[idx + delta];
    if (target) {
      this.openArticle(target);
    }
  }

  toggleDislikeMenu(item: LocalNewsItem, ev: MouseEvent): void {
    ev.stopPropagation();
    this.dislikeMenuId = this.dislikeMenuId === item.id ? null : item.id;
    this.cdr.markForCheck();
  }

  async submitDislike(item: LocalNewsItem, reason: string, ev: MouseEvent): Promise<void> {
    ev.stopPropagation();
    this.dislikeMenuId = null;
    const wasActive = this.activeItem?.id === item.id;
    await this.newsService.dislikeItem(item, reason);
    if (wasActive) {
      this.closeArticle(ev);
    }
    this.showToast(this.i18n.t('news.toast.disliked'));
  }

  async saveToNote(item: LocalNewsItem, ev?: MouseEvent, openAfter = false): Promise<void> {
    ev?.stopPropagation();
    if (this.savingNoteId) return;
    this.savingNoteId = item.id;
    try {
      const id = await this.newsService.saveAsNote(item, openAfter);
      if (id !== null) {
        this.showToast(this.i18n.t(openAfter ? 'news.toast.savedAndOpened' : 'news.toast.savedToNotes'));
      }
    } catch {
      this.showToast(this.i18n.t('news.toast.saveFailed'));
    } finally {
      this.savingNoteId = null;
      this.cdr.markForCheck();
    }
  }

  openSourceUrl(url: string, ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (!isValidExternalHttpUrl(url)) return;
    void openExternal(url.trim());
  }

  onArticleBodyClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement | null;
    const anchor = target?.closest('a') as HTMLAnchorElement | null;
    if (!anchor) return;
    ev.preventDefault();
    const href = anchor.getAttribute('data-external-href') || anchor.getAttribute('href') || '';
    if (isValidExternalHttpUrl(href)) {
      void openExternal(href);
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.dislikeMenuId) {
      this.dislikeMenuId = null;
      this.cdr.markForCheck();
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (event.isComposing || event.defaultPrevented) return;
    if (this.passage) {
      this.passage = undefined;
      return;
    }
    if (this.showShortcutsModal) {
      this.showShortcutsModal = false;
      this.cdr.markForCheck();
      return;
    }
    if (this.dislikeMenuId) {
      this.dislikeMenuId = null;
      this.cdr.markForCheck();
      return;
    }
    if (this.noteTabs && this.noteTabs.panes.length > 1 && !this.noteTabs.active?.daily) {
      return;
    }
    if (this.codexPanelOpen) {
      void this.toggleCodexPanel();
      return;
    }
    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLTextAreaElement || activeEl instanceof HTMLInputElement) {
      activeEl.blur();
      return;
    }
    if (this.activeItem || this.transitionPhase === 'to-detail') {
      this.closeArticle();
    }
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastText = '';
      this.cdr.markForCheck();
    }, 2600);
    this.cdr.markForCheck();
  }
}
