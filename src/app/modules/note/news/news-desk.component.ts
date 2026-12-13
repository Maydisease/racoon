import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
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
import { WaterfallOpenArticleEvent } from './templates/times-waterfall/times-waterfall.component';
import { PaperBurnTransitionComponent } from './transition/paper-burn-transition.component';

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
  @ViewChild('detailLayerRef') detailLayerRef?: ElementRef<HTMLElement>;
  @ViewChild('detailScrollRef') detailScrollRef?: ElementRef<HTMLElement>;
  @ViewChild('detailSheetPadRef') detailSheetPadRef?: ElementRef<HTMLElement>;
  @ViewChild('detailScrollRailRef') detailScrollRailRef?: ElementRef<HTMLElement>;
  @ViewChild('detailScrollThumbRef') detailScrollThumbRef?: ElementRef<HTMLElement>;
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
  toastText = '';

  readonly dislikeReasons = [
    { label: '太简略，缺少原文细节', value: '精编过于简略，丢失了原文的关键细节、数字或原话，后续请在合规范围内更忠实地保留原文信息脉络' },
    { label: 'AI 味太重 / 复读太多', value: '摘要与正文复读，或 AI 腔点评与八股套话过多；后续请克制加戏，忠实还原原文内容与细节' },
    { label: '不关注此话题', value: '不关注该话题，减少同类推送' },
    { label: '内容太水 / 广告感重', value: '内容质量不高或像水文/广告' },
    { label: '与近期报道重复', value: '与近期其他报道内容重复' },
  ];

  private subs = new Subscription();
  private toastTimer: any = null;
  private blockCache = new Map<string, NewsprintBlock[]>();
  private transitionSeq = 0;

  private scrollRailRaf = 0;
  private scrollIdleTimer: any = null;
  private detailScrollUnlisten: (() => void) | null = null;
  private detailResizeObserver: ResizeObserver | null = null;
  private isDraggingScroll = false;
  private dragStartY = 0;
  private dragStartScrollTop = 0;
  private dragMaxScroll = 0;
  private dragMaxThumbTop = 0;

  constructor(
    public newsService: NewsService,
    public shortcutService: ShortcutService,
    private sanitizer: DomSanitizer,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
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
      }),
    );
    this.subs.add(
      this.newsService.allTags$.subscribe((tags) => {
        this.allTags = tags;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.totalCount$.subscribe((n) => {
        this.totalCount = n;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.unreadCount$.subscribe((n) => {
        this.unreadCount = n;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.connection$.subscribe((st) => {
        this.connection = st;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.syncing$.subscribe((v) => {
        this.syncing = v;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.lastError$.subscribe((err) => {
        this.lastError = err;
        this.cdr.markForCheck();
      }),
    );
    this.subs.add(
      this.newsService.lastSyncSummary$.subscribe((msg) => {
        this.lastSyncSummary = msg;
        this.cdr.markForCheck();
      }),
    );

    void this.newsService.enterDesk();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.unbindDetailScrollRail();
    this.burnRef?.stop();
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
    const ts = item.published_at || item.created_at || Date.now();
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  get issueNumber(): string {
    const baseDate = this.getItemDayKey({ published_at: Date.now() } as LocalNewsItem).replace(/-/g, '');
    return `第 ${baseDate} 期`;
  }

  get mastheadDateLine(): string {
    const d = new Date();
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
      editionInfo: '第 1 版 要闻',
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
    if (mins < 1) return '刚刚';
    if (mins < 60) return `${mins}分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}小时前`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}天前`;
    const d = new Date(ts);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  formatFullTime(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  syncNow(): void {
    void this.newsService.syncNow(false);
  }

  openSettings(): void {
    void this.router.navigate(['/setting'], { queryParams: { tab: 'news' } });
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

  private bindDetailScrollRail(): void {
    this.unbindDetailScrollRail();
    const scrollEl = this.detailScrollRef?.nativeElement;
    const sheetEl = this.detailSheetPadRef?.nativeElement;
    if (!scrollEl) return;

    this.zone.runOutsideAngular(() => {
      const onScroll = () => {
        const railEl = this.detailScrollRailRef?.nativeElement;
        if (railEl) {
          railEl.classList.add('is-scrolling');
          if (this.scrollIdleTimer) clearTimeout(this.scrollIdleTimer);
          this.scrollIdleTimer = setTimeout(() => {
            railEl.classList.remove('is-scrolling');
          }, 720);
        }
        this.scheduleDetailScrollSync();
      };
      scrollEl.addEventListener('scroll', onScroll, { passive: true });
      this.detailScrollUnlisten = () => {
        scrollEl.removeEventListener('scroll', onScroll);
      };

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.scheduleDetailScrollSync());
        ro.observe(scrollEl);
        if (sheetEl) ro.observe(sheetEl);
        this.detailResizeObserver = ro;
      }
      this.scheduleDetailScrollSync();
    });
  }

  private unbindDetailScrollRail(): void {
    if (this.scrollRailRaf) {
      cancelAnimationFrame(this.scrollRailRaf);
      this.scrollRailRaf = 0;
    }
    if (this.scrollIdleTimer) {
      clearTimeout(this.scrollIdleTimer);
      this.scrollIdleTimer = null;
    }
    if (this.detailScrollUnlisten) {
      this.detailScrollUnlisten();
      this.detailScrollUnlisten = null;
    }
    if (this.detailResizeObserver) {
      this.detailResizeObserver.disconnect();
      this.detailResizeObserver = null;
    }
    this.isDraggingScroll = false;
  }

  private scheduleDetailScrollSync(): void {
    if (this.scrollRailRaf) return;
    this.scrollRailRaf = requestAnimationFrame(() => {
      this.scrollRailRaf = 0;
      this.syncDetailScrollThumb();
    });
  }

  syncDetailScrollThumb(): void {
    const scrollEl = this.detailScrollRef?.nativeElement;
    const railEl = this.detailScrollRailRef?.nativeElement;
    const thumbEl = this.detailScrollThumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;

    const clientH = scrollEl.clientHeight;
    const scrollH = scrollEl.scrollHeight;
    const maxScroll = scrollH - clientH;
    if (clientH <= 0 || maxScroll <= 2) {
      railEl.classList.remove('is-overflowing');
      return;
    }

    railEl.classList.add('is-overflowing');
    const padY = 12;
    const usableH = Math.max(48, railEl.clientHeight - padY * 2);
    const thumbH = Math.round(
      Math.max(52, Math.min(144, usableH * 0.24, (clientH / scrollH) * usableH)),
    );
    const maxThumbTop = Math.max(1, usableH - thumbH);
    const ratio = Math.max(0, Math.min(1, scrollEl.scrollTop / maxScroll));
    const thumbTop = Math.round(padY + ratio * maxThumbTop);

    thumbEl.style.height = `${thumbH}px`;
    thumbEl.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
  }

  onDetailScrollTrackPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    const scrollEl = this.detailScrollRef?.nativeElement;
    const railEl = this.detailScrollRailRef?.nativeElement;
    const thumbEl = this.detailScrollThumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;
    if (ev.target === thumbEl || thumbEl.contains(ev.target as Node)) return;

    ev.preventDefault();
    ev.stopPropagation();
    const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
    if (maxScroll <= 0) return;

    const railRect = railEl.getBoundingClientRect();
    const padY = 12;
    const thumbH = thumbEl.getBoundingClientRect().height || 56;
    const usableH = Math.max(1, railRect.height - padY * 2 - thumbH);
    const clickY = ev.clientY - railRect.top - padY - thumbH * 0.5;
    const ratio = Math.max(0, Math.min(1, clickY / usableH));
    scrollEl.scrollTo({ top: Math.round(ratio * maxScroll), behavior: 'smooth' });
  }

  onDetailScrollThumbPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    const scrollEl = this.detailScrollRef?.nativeElement;
    const railEl = this.detailScrollRailRef?.nativeElement;
    const thumbEl = this.detailScrollThumbRef?.nativeElement;
    if (!scrollEl || !railEl || !thumbEl) return;

    const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
    if (maxScroll <= 0) return;

    ev.preventDefault();
    ev.stopPropagation();

    const padY = 12;
    const thumbH = thumbEl.getBoundingClientRect().height || 56;
    this.isDraggingScroll = true;
    this.dragStartY = ev.clientY;
    this.dragStartScrollTop = scrollEl.scrollTop;
    this.dragMaxScroll = maxScroll;
    this.dragMaxThumbTop = Math.max(1, railEl.clientHeight - padY * 2 - thumbH);

    railEl.classList.add('is-dragging');
    try {
      thumbEl.setPointerCapture(ev.pointerId);
    } catch {
      // ignore
    }

    this.zone.runOutsideAngular(() => {
      const onMove = (moveEv: PointerEvent) => {
        if (!this.isDraggingScroll) return;
        const dy = moveEv.clientY - this.dragStartY;
        const nextTop = this.dragStartScrollTop + (dy / this.dragMaxThumbTop) * this.dragMaxScroll;
        scrollEl.scrollTop = Math.max(0, Math.min(this.dragMaxScroll, nextTop));
      };
      const onUp = (upEv: PointerEvent) => {
        this.isDraggingScroll = false;
        railEl.classList.remove('is-dragging');
        try {
          thumbEl.releasePointerCapture(upEv.pointerId);
        } catch {
          // ignore
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  private clearLayerClips(): void {
    const listEl = this.listLayerRef?.nativeElement;
    if (listEl) listEl.style.clipPath = '';
    const detailEl = this.detailLayerRef?.nativeElement;
    if (detailEl) detailEl.style.clipPath = '';
  }

  openArticle(ev: WaterfallOpenArticleEvent | LocalNewsItem): void {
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
        this.syncDetailScrollThumb();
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
    this.cdr.detectChanges();

    if (this.detailScrollRef?.nativeElement) {
      this.detailScrollRef.nativeElement.scrollTop = 0;
    }
    this.bindDetailScrollRail();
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
        this.syncDetailScrollThumb();
      },
    });
  }

  closeArticle(event?: MouseEvent): void {
    if (!this.renderedArticle && this.transitionPhase === 'idle') return;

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
        this.unbindDetailScrollRail();
        this.transitionPhase = 'idle';
        this.activeItem = null;
        this.renderedArticle = null;
        this.activeArticleHtml = '';
        this.cdr.detectChanges();
        this.clearTransitionInlineLayout();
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
    this.showToast('已隐藏，并同步负向偏好给 AI');
  }

  async saveToNote(item: LocalNewsItem, ev?: MouseEvent, openAfter = false): Promise<void> {
    ev?.stopPropagation();
    if (this.savingNoteId) return;
    this.savingNoteId = item.id;
    try {
      const id = await this.newsService.saveAsNote(item, openAfter);
      if (id !== null) {
        this.showToast(openAfter ? '已转存并打开笔记' : '已转存到本地笔记库');
      }
    } catch {
      this.showToast('转存笔记失败');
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

  @HostListener('document:keydown.escape')
  onEscape(): void {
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
