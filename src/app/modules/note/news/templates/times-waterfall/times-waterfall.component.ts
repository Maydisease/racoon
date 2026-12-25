import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { LocalNewsItem } from '../../news.api';
import {
  DEFAULT_WATERFALL_TYPOGRAPHY,
  WaterfallInputArticle,
  WaterfallLayoutResult,
  WaterfallPlacedCard,
  WaterfallTrackPreference,
  WaterfallTypography,
  computeWaterfallLayout,
  loadWaterfallImageRatios,
} from '../../engine/pretext-waterfall.engine';
import { NewsTemplateContext } from '../news-template.types';
import { getIntlLocale, I18nService } from '../../../../../share/i18n';
import { Subscription } from 'rxjs';

export interface WaterfallOpenArticleEvent {
  item: LocalNewsItem;
  clientX?: number;
  clientY?: number;
}

const FUTURE_SKEW_MS = 10 * 60 * 1000;

/**
 * Matches Rust `list_local_items_conn` ordering: prefer `published_at`, but clamp
 * bogus future timestamps (> `created_at + 10m`) back to `created_at`.
 */
export function getEffectiveNewsTimestamp(
  item: Pick<LocalNewsItem, 'published_at' | 'created_at'>,
): number {
  const pub = Number(item.published_at || 0);
  const created = Number(item.created_at || 0);
  if (pub > 0 && Number.isFinite(pub) && (created <= 0 || pub <= created + FUTURE_SKEW_MS)) {
    return pub;
  }
  if (created > 0 && Number.isFinite(created)) {
    return created;
  }
  return pub > 0 && Number.isFinite(pub) ? pub : 0;
}

@Component({
  selector: 'racoon-times-waterfall',
  templateUrl: './times-waterfall.component.html',
  styleUrls: ['./times-waterfall.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimesWaterfallTemplateComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() ctx!: NewsTemplateContext;
  @Input() trackPreference: WaterfallTrackPreference = 0;
  @Input() fullMode = false;

  @Output() openArticle = new EventEmitter<WaterfallOpenArticleEvent>();
  @Output() saveToNote = new EventEmitter<{ item: LocalNewsItem; event: MouseEvent }>();
  @Output() toggleDislike = new EventEmitter<{ item: LocalNewsItem; event: MouseEvent }>();
  @Output() submitDislike = new EventEmitter<{
    item: LocalNewsItem;
    reason: string;
    event: MouseEvent;
  }>();
  @Output() metricsChange = new EventEmitter<string>();

  @ViewChild('pagesEl', { static: true }) pagesEl?: ElementRef<HTMLElement>;
  @ViewChild('flowEl', { static: true }) flowEl?: ElementRef<HTMLElement>;

  readonly typography: WaterfallTypography = DEFAULT_WATERFALL_TYPOGRAPHY;

  layout: WaterfallLayoutResult = {
    columns: 3,
    gutter: 42,
    widths: [],
    xs: [],
    rails: [],
    cards: [],
    flowHeight: 0,
    metricsLabel: '',
  };

  private readonly INITIAL_BATCH = 12;
  private readonly BATCH_STEP = 28;
  private readonly MAX_ITEMS = 100;

  private ro: ResizeObserver | null = null;
  private resizeRaf = 0;
  private measureRaf = 0;
  private expandRaf = 0;
  private layoutSeq = 0;
  private lastContentSignature = '';
  private lastFlowWidth = -1;
  private measuredHeights = new Map<string, number>();
  private measurePass = 0;
  private sortedSource: LocalNewsItem[] = [];
  private cachedInputs: WaterfallInputArticle[] = [];
  private renderLimit = this.INITIAL_BATCH;
  private viewInitialized = false;
  private destroyed = false;
  private localeSub?: Subscription;

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.localeSub = this.i18n.locale$.subscribe(() => {
      if (this.destroyed || !this.viewInitialized || !this.ctx) return;
      this.measuredHeights.clear();
      this.measurePass = 0;
      this.sortedSource = [];
      this.cachedInputs = [];
      this.renderLimit = this.INITIAL_BATCH;
      this.startIncrementalRender();
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewInitialized) return;
    const contentSig = this.computeContentSignature();
    const contentChanged = contentSig !== this.lastContentSignature;
    const modeChanged = Boolean(changes['trackPreference'] || changes['fullMode']);

    if (contentChanged) {
      this.lastContentSignature = contentSig;
      this.measuredHeights.clear();
      this.sortedSource = [];
      this.cachedInputs = [];
      this.measurePass = 0;
      this.renderLimit = this.INITIAL_BATCH;
      this.startIncrementalRender();
      return;
    }

    if (modeChanged) {
      this.measurePass = 0;
      this.cachedInputs = [];
      this.syncBuiltInputs(this.renderLimit);
      this.runLayoutNow();
      this.scheduleMeasurePass();
    }
  }

  ngAfterViewInit(): void {
    this.viewInitialized = true;
    this.lastContentSignature = this.computeContentSignature();
    this.sortedSource = [];
    this.cachedInputs = [];
    this.renderLimit = this.INITIAL_BATCH;
    this.startIncrementalRender();
    this.cdr.detectChanges();

    this.zone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        const target = this.flowEl?.nativeElement || this.pagesEl?.nativeElement;
        if (target) {
          this.ro = new ResizeObserver(() => {
            const w = this.getAvailableFlowWidth();
            if (Math.abs(w - this.lastFlowWidth) >= 2) {
              if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
              this.resizeRaf = requestAnimationFrame(() => {
                this.resizeRaf = 0;
                if (this.destroyed) return;
                this.zone.run(() => {
                  this.measurePass = 0;
                  this.runLayoutNow();
                  this.scheduleMeasurePass();
                });
              });
            }
          });
          this.ro.observe(target);
        }
      }
    });

    const fonts = typeof document !== 'undefined' ? (document as any).fonts : null;
    if (fonts?.ready && fonts.status !== 'loaded') {
      fonts.ready.then(() => {
        if (this.destroyed) return;
        this.zone.run(() => {
          this.measuredHeights.clear();
          this.measurePass = 0;
          this.runLayoutNow();
          this.scheduleMeasurePass();
        });
      });
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.localeSub?.unsubscribe();
    if (this.ro) {
      this.ro.disconnect();
      this.ro = null;
    }
    if (this.resizeRaf) {
      cancelAnimationFrame(this.resizeRaf);
      this.resizeRaf = 0;
    }
    if (this.measureRaf) {
      cancelAnimationFrame(this.measureRaf);
      this.measureRaf = 0;
    }
    if (this.expandRaf) {
      cancelAnimationFrame(this.expandRaf);
      this.expandRaf = 0;
    }
  }

  trackCard = (_index: number, card: WaterfallPlacedCard): string => card.id;

  getSourceItem(card: WaterfallPlacedCard): LocalNewsItem | null {
    return (card.article.sourceRef as LocalNewsItem) || null;
  }

  onOpenCard(card: WaterfallPlacedCard, event?: MouseEvent): void {
    event?.stopPropagation();
    const item = this.getSourceItem(card);
    if (item) {
      this.openArticle.emit({
        item,
        clientX: event?.clientX,
        clientY: event?.clientY,
      });
    }
  }

  onCardClick(card: WaterfallPlacedCard, event: MouseEvent): void {
    if (typeof window !== 'undefined') {
      const sel = window.getSelection?.();
      if (sel && sel.toString().trim().length > 0) return;
    }
    this.onOpenCard(card, event);
  }

  onSaveClick(item: LocalNewsItem, event: MouseEvent): void {
    event.stopPropagation();
    this.saveToNote.emit({ item, event });
  }

  onToggleDislikeClick(item: LocalNewsItem, event: MouseEvent): void {
    event.stopPropagation();
    this.toggleDislike.emit({ item, event });
  }

  onSubmitDislikeClick(item: LocalNewsItem, reason: string, event: MouseEvent): void {
    event.stopPropagation();
    this.submitDislike.emit({ item, reason, event });
  }

  onImageSettled(): void {
    if (this.destroyed) return;
    this.scheduleMeasurePass();
  }

  private getAvailableFlowWidth(): number {
    const flowW = this.flowEl?.nativeElement?.clientWidth || 0;
    if (flowW >= 220) return flowW;
    const pagesW = this.pagesEl?.nativeElement?.clientWidth || 0;
    if (pagesW >= 260) {
      const sheetW = Math.min(1408, pagesW);
      const pad = pagesW <= 530 ? 18 : pagesW <= 790 ? 22 : pagesW <= 1170 ? 31 : 44;
      return Math.max(260, sheetW - pad * 2);
    }
    return 1120;
  }

  private computeContentSignature(): string {
    const list = this.ctx?.items || [];
    return list
      .map(
        (it) =>
          `${it.id}|${it.title}|${it.agent_name || ''}|${it.published_at || 0}|${it.created_at || 0}|${it.cover_local_key || ''}|${it.cover_status || ''}|${it.content_md?.length || 0}`,
      )
      .join(';;');
  }

  private getSortedSource(): LocalNewsItem[] {
    const raw = this.ctx?.items || [];
    if (this.sortedSource.length === raw.length && raw.length > 0) {
      return this.sortedSource;
    }
    this.sortedSource = raw.slice().sort((a, b) => {
      const diff = getEffectiveNewsTimestamp(b) - getEffectiveNewsTimestamp(a);
      if (diff !== 0) return diff;
      return (b.seq || 0) - (a.seq || 0);
    });
    return this.sortedSource;
  }

  private syncBuiltInputs(targetLimit: number): WaterfallInputArticle[] {
    const source = this.getSortedSource();
    const cap = Math.min(source.length, this.MAX_ITEMS, targetLimit);
    if (this.cachedInputs.length >= cap) {
      return this.cachedInputs.slice(0, cap);
    }
    const startIdx = this.cachedInputs.length;
    const added = this.buildInputSlice(source, startIdx, cap);
    this.cachedInputs.push(...added);
    return this.cachedInputs;
  }

  private buildInputSlice(
    source: ReadonlyArray<LocalNewsItem>,
    startIdx: number,
    endIdx: number,
  ): WaterfallInputArticle[] {
    const out: WaterfallInputArticle[] = [];
    for (let idx = startIdx; idx < endIdx; idx++) {
      const item = source[idx];
      const cleanDesc = (item.desc || '').replace(/\s+/g, ' ').trim();
      const hasBodyMd = Boolean(item.content_md && item.content_md.trim().length >= 80);

      let subtitle = '';
      let usedDescAsSubtitle = false;
      if (hasBodyMd && cleanDesc.length > 0) {
        subtitle = cleanDesc;
        usedDescAsSubtitle = true;
      } else {
        const parts: string[] = [];
        if (item.source) parts.push(item.source);
        if (item.tags && item.tags.length > 1) parts.push(item.tags.slice(1, 3).join(' · '));
        const rel = this.ctx.formatRelativeTime(getEffectiveNewsTimestamp(item));
        if (rel) parts.push(rel);
        subtitle = parts.join(' · ');
      }

      const skipDesc = usedDescAsSubtitle;
      const rawBlocks = this.ctx.getBlocks(item, 14000, 160, skipDesc);

      // In excerpt mode prefer flowing editorial prose paragraphs so the first 4-7 lines read cleanly
      const proseBlocks = rawBlocks.filter((b) => b.kind === 'para');
      const selectedBlocks =
        !this.fullMode && proseBlocks.length > 0 ? proseBlocks : rawBlocks;

      const paragraphs: string[] = [];
      for (const b of selectedBlocks) {
        const text = b.text.trim();
        if (!text) continue;
        const prev = paragraphs[paragraphs.length - 1];
        const isSourceFooter = /^来源[:：]/.test(text);
        if (
          prev &&
          b.kind === 'para' &&
          !isSourceFooter &&
          prev.length < 32 &&
          text.length < 56
        ) {
          const joiner = /[。！？；.!?;]$/.test(prev) ? '' : '；';
          paragraphs[paragraphs.length - 1] = `${prev}${joiner}${text}`;
        } else {
          paragraphs.push(text);
        }
      }

      if (paragraphs.length === 0 && cleanDesc) {
        paragraphs.push(cleanDesc);
      }

      const imageSrc = this.ctx.getCoverUrl(item) || '';
      let caption = '';
      if (imageSrc) {
        if (item.cover_ai) {
          caption = item.source
            ? this.i18n.t('news.waterfall.aiCaptionWithSource', { source: item.source })
            : this.i18n.t('news.waterfall.aiCaption');
        } else if (item.source) {
          caption = this.i18n.t('news.waterfall.photoSource', { source: item.source });
        } else if (!usedDescAsSubtitle && cleanDesc) {
          caption = cleanDesc.length > 48 ? `${cleanDesc.slice(0, 47)}…` : cleanDesc;
        }
      }

      const category =
        (item.tags && item.tags[0]) ||
        item.source ||
        this.i18n.t(idx === 0 ? 'news.waterfall.catLead' : 'news.waterfall.catGeneral');
      const eventTs = getEffectiveNewsTimestamp(item);
      const timeLabel = this.formatShortNewsTime(eventTs);
      const agentLabel = (item.agent_name || '').trim() || this.i18n.t('news.detail.defaultAgent');

      out.push({
        id: `${item.id}-${idx}`,
        priority: 10000 - idx,
        category: category.slice(0, 28),
        timeLabel,
        agentLabel: agentLabel.slice(0, 32),
        kind: 'article',
        title: (item.title || this.i18n.t('news.waterfall.untitled')).trim().slice(0, 240),
        subtitle: subtitle.slice(0, 300),
        subtitleKind: usedDescAsSubtitle ? 'summary' : 'meta',
        imageSrc,
        caption: caption.slice(0, 400),
        paragraphs,
        sourceRef: item,
      });
    }
    return out;
  }

  private startIncrementalRender(): void {
    if (this.expandRaf) {
      cancelAnimationFrame(this.expandRaf);
      this.expandRaf = 0;
    }
    const seq = ++this.layoutSeq;
    const total = Math.min((this.ctx?.items || []).length, this.MAX_ITEMS);
    this.renderLimit = Math.min(total, this.INITIAL_BATCH);
    const initialSlice = this.syncBuiltInputs(this.renderLimit);
    this.runLayoutNow();
    this.scheduleMeasurePass();
    this.hydrateImagesFor(initialSlice, seq);

    if (this.renderLimit < total) {
      this.scheduleNextBatch(seq, total);
    }
  }

  private scheduleNextBatch(seq: number, total: number): void {
    this.zone.runOutsideAngular(() => {
      this.expandRaf = requestAnimationFrame(() => {
        this.expandRaf = 0;
        if (this.destroyed || seq !== this.layoutSeq) return;
        const prevLen = this.cachedInputs.length;
        this.renderLimit = Math.min(total, this.renderLimit + this.BATCH_STEP);
        const allBuilt = this.syncBuiltInputs(this.renderLimit);
        const newlyAdded = allBuilt.slice(prevLen);
        this.zone.run(() => {
          this.measurePass = 0;
          this.runLayoutNow();
          this.scheduleMeasurePass();
        });
        this.hydrateImagesFor(newlyAdded, seq);
        if (this.renderLimit < total) {
          this.scheduleNextBatch(seq, total);
        }
      });
    });
  }

  private hydrateImagesFor(articles: ReadonlyArray<WaterfallInputArticle>, seq: number): void {
    if (!articles.some((a) => Boolean(a.imageSrc))) return;
    void loadWaterfallImageRatios(articles).then((changed) => {
      if (this.destroyed || seq !== this.layoutSeq || !changed) return;
      this.zone.run(() => {
        this.measuredHeights.clear();
        this.measurePass = 0;
        this.runLayoutNow();
        this.scheduleMeasurePass();
      });
    });
  }

  private formatShortNewsTime(ts: number): string {
    if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    if (this.i18n.current === 'en') {
      const md = new Intl.DateTimeFormat(getIntlLocale(), { month: 'short', day: 'numeric' }).format(d);
      return `${md} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private runLayoutNow(): void {
    const flowW = this.getAvailableFlowWidth();
    this.lastFlowWidth = flowW;
    this.layout = computeWaterfallLayout(this.cachedInputs, flowW, {
      trackPreference: this.trackPreference,
      fullMode: this.fullMode,
      typography: this.typography,
      measuredHeights: this.measuredHeights,
    });
    this.metricsChange.emit(this.layout.metricsLabel);
    this.cdr.markForCheck();
  }

  private scheduleMeasurePass(): void {
    if (this.destroyed || !this.flowEl?.nativeElement) return;
    if (this.measureRaf) {
      cancelAnimationFrame(this.measureRaf);
    }
    this.zone.runOutsideAngular(() => {
      this.measureRaf = requestAnimationFrame(() => {
        this.measureRaf = 0;
        if (this.destroyed) return;
        this.measureAndCalibrate();
      });
    });
  }

  private measureAndCalibrate(): void {
    const flowEl = this.flowEl?.nativeElement;
    if (!flowEl || this.layout.cards.length === 0) return;

    const nodes = flowEl.querySelectorAll<HTMLElement>('.news-item[data-measure-key]');
    if (!nodes.length) return;

    let changed = false;
    nodes.forEach((node) => {
      const key = node.dataset['measureKey'];
      if (!key) return;
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 0 && this.measuredHeights.get(key) !== h) {
        this.measuredHeights.set(key, h);
        changed = true;
      }
    });

    if (changed && this.measurePass < 3) {
      this.measurePass++;
      this.zone.run(() => {
        this.runLayoutNow();
        this.scheduleMeasurePass();
      });
    }
  }
}
