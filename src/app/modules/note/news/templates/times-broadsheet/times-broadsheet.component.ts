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
  ViewChild,
} from '@angular/core';
import { LocalNewsItem } from '../../news.api';
import {
  ArticlePlan,
  BROADSHEET_H,
  BROADSHEET_W,
  BroadsheetInputArticle,
  BroadsheetPagePlan,
  BroadsheetParagraph,
  loadBroadsheetImageRatios,
  paginateBroadsheet,
} from '../../engine/pretext-broadsheet.engine';
import { NewsTemplateContext } from '../news-template.types';
import { I18nService } from '../../../../../share/i18n';
import { Subscription } from 'rxjs';

@Component({
  selector: 'racoon-times-broadsheet',
  templateUrl: './times-broadsheet.component.html',
  styleUrls: ['./times-broadsheet.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimesBroadsheetTemplateComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() ctx!: NewsTemplateContext;

  @Output() openArticle = new EventEmitter<LocalNewsItem>();
  @Output() saveToNote = new EventEmitter<{ item: LocalNewsItem; event: MouseEvent }>();
  @Output() toggleDislike = new EventEmitter<{ item: LocalNewsItem; event: MouseEvent }>();
  @Output() submitDislike = new EventEmitter<{ item: LocalNewsItem; reason: string; event: MouseEvent }>();
  @Output() selectAll = new EventEmitter<void>();
  @Output() selectUnread = new EventEmitter<void>();
  @Output() selectTag = new EventEmitter<string>();

  @ViewChild('viewportEl', { static: true }) viewportEl?: ElementRef<HTMLElement>;

  readonly pageW = BROADSHEET_W;
  readonly pageH = BROADSHEET_H;
  paperScale = 1;
  pages: BroadsheetPagePlan[] = [];

  private ro: ResizeObserver | null = null;
  private layoutSeq = 0;
  private lastSignature = '';
  private localeSub?: Subscription;

  constructor(
    private hostRef: ElementRef<HTMLElement>,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.localeSub = this.i18n.locale$.subscribe(() => {
      if (!this.ctx) return;
      this.runLayoutNow();
      this.cdr.markForCheck();
    });
  }

  get stageWidth(): number {
    return Math.round(BROADSHEET_W * this.paperScale);
  }

  get stageHeight(): number {
    return Math.round(BROADSHEET_H * this.paperScale);
  }

  ngOnChanges(): void {
    const sig = this.computeItemsSignature();
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.scheduleRelayout();
    }
  }

  ngAfterViewInit(): void {
    this.updateScale();
    this.zone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        const target = this.viewportEl?.nativeElement || this.hostRef.nativeElement;
        this.ro = new ResizeObserver(() => {
          this.updateScale();
        });
        this.ro.observe(target);
      }
    });
    if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
      (document as any).fonts.ready.then(() => {
        this.zone.run(() => {
          this.runLayoutNow();
          this.cdr.markForCheck();
        });
      });
    }
  }

  ngOnDestroy(): void {
    this.localeSub?.unsubscribe();
    if (this.ro) {
      this.ro.disconnect();
      this.ro = null;
    }
  }

  private computeItemsSignature(): string {
    const list = this.ctx?.items || [];
    return list
      .map(
        (it) =>
          `${it.id}|${it.title}|${it.cover_local_key || ''}|${it.cover_status || ''}|${it.content_md?.length || 0}`,
      )
      .join(';;');
  }

  private updateScale(): void {
    const el = this.viewportEl?.nativeElement || this.hostRef.nativeElement;
    const avail = el.clientWidth;
    if (avail <= 120) return;
    const next = Math.min(1, Math.max(0.45, avail / BROADSHEET_W));
    if (Math.abs(next - this.paperScale) >= 0.002) {
      this.zone.run(() => {
        this.paperScale = next;
        this.cdr.markForCheck();
      });
    }
  }

  private buildInputArticles(): BroadsheetInputArticle[] {
    const list = (this.ctx?.items || []).slice(0, 60);
    return list.map((item, idx) => {
      const cleanDesc = (item.desc || '').replace(/\s+/g, ' ').trim();
      const hasBodyMd = Boolean(item.content_md && item.content_md.trim().length >= 80);

      let subtitle = '';
      if (cleanDesc.length > 0 && cleanDesc.length <= 72) {
        subtitle = cleanDesc;
      } else {
        const parts: string[] = [];
        if (item.source) parts.push(item.source);
        if (item.tags && item.tags.length > 0) parts.push(item.tags.slice(0, 3).join(' · '));
        const rel = this.ctx.formatRelativeTime(item.published_at || item.created_at);
        if (rel) parts.push(rel);
        subtitle = parts.join(' · ');
      }

      // Never duplicate desc as Paragraph 0 when content_md already has full body text
      const skipDesc = hasBodyMd || (cleanDesc.length > 0 && cleanDesc.length <= 72);
      const rawBlocks = this.ctx.getBlocks(item, 14000, 160, skipDesc);

      // Merge consecutive ultra-short non-heading fragments (< 42 chars) to keep broadsheet prose dense & flush
      const paragraphs: BroadsheetParagraph[] = [];
      for (const b of rawBlocks) {
        const text = b.text.trim();
        if (!text) continue;
        if (b.kind === 'heading') {
          paragraphs.push({ text, isHeading: true });
          continue;
        }
        const prev = paragraphs[paragraphs.length - 1];
        const isSourceFooter = /^来源[:：]/.test(text);
        if (
          prev &&
          !prev.isHeading &&
          !isSourceFooter &&
          prev.text.length < 44 &&
          text.length < 70
        ) {
          const joiner = /[。！？；.!?;]$/.test(prev.text) ? '' : '；';
          prev.text = `${prev.text}${joiner}${text}`;
        } else {
          paragraphs.push({ text, isHeading: false });
        }
      }

      if (paragraphs.length === 0 && cleanDesc) {
        paragraphs.push({ text: cleanDesc, isHeading: false });
      }
      if (paragraphs.length === 0) {
        paragraphs.push({ text: item.title, isHeading: false });
      }

      const imageSrc = this.ctx.getCoverUrl(item) || '';
      const credit = item.cover_ai
        ? this.i18n.t('news.broadsheet.aiCredit')
        : item.source
          ? this.i18n.t('news.broadsheet.photoCredit', { source: item.source })
          : '';
      const capText = cleanDesc
        ? cleanDesc.length > 36
          ? cleanDesc.slice(0, 35) + '…'
          : cleanDesc
        : item.title;
      const caption = imageSrc ? `${capText}${credit}` : '';

      const category =
        (item.tags && item.tags[0]) ||
        item.source ||
        this.i18n.t(idx === 0 ? 'news.waterfall.catLead' : 'news.waterfall.catGeneral');

      return {
        id: `${item.id}-${idx}`,
        priority: 1000 - idx,
        category: category.slice(0, 24),
        kind: 'article',
        title: (item.title || this.i18n.t('news.waterfall.untitled')).slice(0, 220),
        subtitle: subtitle.slice(0, 260),
        imageSrc,
        caption: caption.slice(0, 360),
        paragraphs,
        sourceRef: item,
      };
    });
  }

  private scheduleRelayout(): void {
    const seq = ++this.layoutSeq;
    const inputs = this.buildInputArticles();
    this.pages = paginateBroadsheet(inputs);
    this.cdr.markForCheck();

    if (inputs.some((a) => Boolean(a.imageSrc))) {
      void loadBroadsheetImageRatios(inputs).then((changed) => {
        if (seq !== this.layoutSeq || !changed) return;
        this.zone.run(() => {
          this.pages = paginateBroadsheet(this.buildInputArticles());
          this.cdr.markForCheck();
        });
      });
    }
  }

  private runLayoutNow(): void {
    const inputs = this.buildInputArticles();
    this.pages = paginateBroadsheet(inputs);
  }

  getSourceItem(plan: ArticlePlan): LocalNewsItem | null {
    return (plan.a.sourceRef as LocalNewsItem) || null;
  }

  formatPageNo(index: number): string {
    return String(index + 1).padStart(2, '0');
  }

  getLineTransform(width: number, maxW: number): string | null {
    return width > maxW && width > 0 ? `scaleX(${(maxW / width).toFixed(4)})` : null;
  }

  onOpenPlan(plan: ArticlePlan): void {
    const item = this.getSourceItem(plan);
    if (item) {
      this.openArticle.emit(item);
    }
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
}
