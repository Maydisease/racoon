import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  SimpleChanges,
} from '@angular/core';
import { NewsprintBlock } from '../news-markdown.util';
import {
  EditorialObstacle,
  flowEditorialBalanced,
  flowEditorialStory,
  RenderedTextLine,
} from './pretext-editorial.engine';

export type PretextPhotoLayout = 'none' | 'center-4col' | 'center-3col' | 'top-right-2col' | 'right-side';

export interface PlacedPhotoBox {
  x: number;
  y: number;
  width: number;
  imgHeight: number;
  totalHeight: number;
  src: string;
  caption: string;
  credit: string;
}

const DEFAULT_BODY_FONT_FAMILY = '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
const DEFAULT_HEADING_FONT_FAMILY = '"PingFang SC", "Hiragino Sans GB", "STHeiti", sans-serif';

@Component({
  selector: 'racoon-pretext-flow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ptf-stage" [style.height.px]="renderedHeight">
      <!-- Obstacle: positioned photo and caption (text flows around via Pretext) -->
      <figure
        *ngIf="placedPhoto as ph"
        class="ptf-photo"
        [style.left.px]="ph.x"
        [style.top.px]="ph.y"
        [style.width.px]="ph.width"
      >
        <img
          [src]="ph.src"
          [alt]="ph.caption || ('news.flow.photoAlt' | t)"
          [style.height.px]="ph.imgHeight"
          decoding="async"
          loading="lazy"
        />
        <figcaption>
          <span class="ptf-cap-txt">{{ ph.caption }}</span>
          <span class="ptf-cap-credit" *ngIf="ph.credit">{{ ph.credit }}</span>
        </figcaption>
      </figure>

      <!-- Pretext-computed editorial text lines (zero transform, selectable, pixel-aligned) -->
      <span
        *ngFor="let ln of renderedLines"
        class="ptf-line"
        [class.is-heading]="ln.kind === 'heading'"
        [class.is-turn]="ln.kind === 'turn'"
        [style.left.px]="ln.x"
        [style.top.px]="ln.y"
        [style.width.px]="ln.slotWidth"
        [style.font-size.px]="ln.kind === 'heading' ? headingFontSize : (ln.kind === 'turn' ? 9.5 : fontSize)"
        [style.line-height.px]="ln.kind === 'heading' ? headingLineHeight : lineHeight"
        [style.letter-spacing.px]="ln.letterSpacingPx"
      >{{ ln.text }}</span>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        min-width: 0;
      }

      .ptf-stage {
        position: relative;
        width: 100%;
        min-height: 20px;
      }

      .ptf-photo {
        position: absolute;
        margin: 0;
        display: flex;
        flex-direction: column;
        z-index: 2;
      }

      .ptf-photo img {
        width: 100%;
        object-fit: cover;
        display: block;
        border: 1px solid rgba(0, 0, 0, 0.18);
        box-sizing: border-box;
      }

      .ptf-photo figcaption {
        display: flex;
        justify-content: space-between;
        gap: 6px;
        padding-top: 3px;
        font-family: "PingFang SC", "Hiragino Sans GB", "STHeiti", sans-serif;
        font-size: 9px;
        line-height: 13px;
        color: #55534d;
        overflow: hidden;
      }

      .ptf-cap-txt {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ptf-cap-credit {
        white-space: nowrap;
        flex-shrink: 0;
        opacity: 0.85;
      }

      .ptf-line {
        position: absolute;
        white-space: pre;
        font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
        color: #232323;
        pointer-events: auto;
        overflow: hidden;
      }

      .ptf-line.is-heading {
        font-family: "PingFang SC", "Hiragino Sans GB", "STHeiti", sans-serif;
        font-weight: 800;
        color: #111111;
        text-align: center;
      }

      .ptf-line.is-turn {
        font-family: "PingFang SC", "Hiragino Sans GB", "STHeiti", sans-serif;
        font-weight: 700;
        color: #55534d;
        text-align: right;
      }
    `,
  ],
})
export class PretextFlowComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() blocks: NewsprintBlock[] = [];
  @Input() columns = 3;
  @Input() columnGap = 13;
  @Input() fontSize = 10.5;
  @Input() lineHeight = 16;
  @Input() headingFontSize = 10.5;
  @Input() headingLineHeight = 17;
  @Input() indentPx = 21;
  @Input() minHeight = 72;
  @Input() maxHeight = 360;
  @Input() fixedHeight = false;
  @Input() turnLabel = '';

  @Input() photoSrc: string | null = null;
  @Input() photoCaption = '';
  @Input() photoCredit = '';
  @Input() photoLayout: PretextPhotoLayout = 'none';
  @Input() photoAspect = 1.6; // width / height

  renderedLines: RenderedTextLine[] = [];
  renderedHeight = 80;
  placedPhoto: PlacedPhotoBox | null = null;

  private containerWidth = 0;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;

  constructor(
    private hostRef: ElementRef<HTMLElement>,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {}

  ngAfterViewInit(): void {
    this.containerWidth = Math.floor(this.hostRef.nativeElement.getBoundingClientRect().width);
    this.recompute();

    this.zone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver((entries) => {
          const w = Math.floor(entries[0]?.contentRect?.width ?? 0);
          if (w > 40 && Math.abs(w - this.containerWidth) >= 2) {
            this.containerWidth = w;
            if (this.rafId) cancelAnimationFrame(this.rafId);
            this.rafId = requestAnimationFrame(() => {
              this.rafId = 0;
              this.zone.run(() => this.recompute());
            });
          }
        });
        this.resizeObserver.observe(this.hostRef.nativeElement);
      }
    });
  }

  ngOnChanges(_changes: SimpleChanges): void {
    if (this.containerWidth > 40) {
      this.recompute();
    }
  }

  ngOnDestroy(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private recompute(): void {
    const W = this.containerWidth;
    if (W < 80) return;

    const effectiveCols = W < 210 ? 1 : W < 300 ? Math.min(2, this.columns) : this.columns;
    const colGap = this.columnGap;
    const colW = (W - colGap * (effectiveCols - 1)) / effectiveCols;

    const obstacles: EditorialObstacle[] = [];
    let photoBox: PlacedPhotoBox | null = null;
    const captionH = 18;

    if (this.photoSrc && this.photoLayout !== 'none' && effectiveCols >= 2) {
      if (this.photoLayout === 'center-4col' && effectiveCols >= 4) {
        // EXACT Times Daily 4-column Lead & Right-Top layout:
        // Photo spans exact Columns 2 + 3; text flows down Col 1 -> under photo in Col 2 -> under photo in Col 3 -> down Col 4!
        const px = Math.round(colW + colGap);
        const pw = Math.round(colW * 2 + colGap);
        const imgH = Math.round(pw / this.photoAspect);
        const totalH = imgH + captionH;
        photoBox = {
          x: px,
          y: 0,
          width: pw,
          imgHeight: imgH,
          totalHeight: totalH,
          src: this.photoSrc,
          caption: this.photoCaption,
          credit: this.photoCredit,
        };
        obstacles.push({ id: 'photo', x: px, y: 0, width: pw, height: totalH, padX: 2, padY: 6 });
      } else if (this.photoLayout === 'center-3col' && effectiveCols >= 3) {
        // EXACT Times Daily 3-column Tech Frontier layout:
        // Photo occupies exact Column 2; text flows down Col 1 -> under photo in Col 2 (if room) -> down Col 3!
        const px = Math.round(colW + colGap);
        const pw = Math.round(colW);
        const imgH = Math.round(pw / Math.max(1.25, this.photoAspect * 0.85));
        const totalH = imgH + captionH;
        photoBox = {
          x: px,
          y: 0,
          width: pw,
          imgHeight: imgH,
          totalHeight: totalH,
          src: this.photoSrc,
          caption: this.photoCaption,
          credit: this.photoCredit,
        };
        obstacles.push({ id: 'photo', x: px, y: 0, width: pw, height: totalH, padX: 2, padY: 6 });
      } else if (this.photoLayout === 'top-right-2col' && effectiveCols >= 3) {
        // Photo spans Columns 2 + 3 at top
        const px = Math.round(colW + colGap);
        const pw = Math.round(W - px);
        const imgH = Math.round(pw / Math.max(1.75, this.photoAspect));
        const totalH = imgH + captionH;
        photoBox = {
          x: px,
          y: 0,
          width: pw,
          imgHeight: imgH,
          totalHeight: totalH,
          src: this.photoSrc,
          caption: this.photoCaption,
          credit: this.photoCredit,
        };
        obstacles.push({ id: 'photo', x: px, y: 0, width: pw, height: totalH, padX: 2, padY: 6 });
      } else if (this.photoLayout === 'right-side') {
        // EXACT Times Daily bottom-left "文化生活" layout: photo occupies rightmost column cleanly!
        const pw = Math.round(colW);
        const px = Math.round(W - pw);
        const imgH = Math.round(pw / 1.25);
        const totalH = imgH + captionH;
        photoBox = {
          x: px,
          y: 0,
          width: pw,
          imgHeight: imgH,
          totalHeight: totalH,
          src: this.photoSrc,
          caption: this.photoCaption,
          credit: this.photoCredit,
        };
        obstacles.push({ id: 'photo', x: px, y: 0, width: pw, height: totalH, padX: 2, padY: 6 });
      } else {
        // Narrow fallback: place photo in right column top
        const px = Math.round(colW + colGap);
        const pw = Math.round(W - px);
        const imgH = Math.round(pw / this.photoAspect);
        const totalH = imgH + captionH;
        photoBox = {
          x: px,
          y: 0,
          width: pw,
          imgHeight: imgH,
          totalHeight: totalH,
          src: this.photoSrc,
          caption: this.photoCaption,
          credit: this.photoCredit,
        };
        obstacles.push({ id: 'photo', x: px, y: 0, width: pw, height: totalH, padX: 2, padY: 6 });
      }
    }

    const bodyFont = `400 ${this.fontSize}px ${DEFAULT_BODY_FONT_FAMILY}`;
    const headingFont = `800 ${this.headingFontSize}px ${DEFAULT_HEADING_FONT_FAMILY}`;

    const baseOpts = {
      width: W,
      columns: effectiveCols,
      columnGap: colGap,
      blocks: this.blocks || [],
      bodyFont,
      headingFont,
      lineHeight: this.lineHeight,
      headingLineHeight: this.headingLineHeight,
      indentPx: this.indentPx,
      obstacles,
      turnLabel: this.turnLabel || undefined,
    };

    const res = this.fixedHeight
      ? flowEditorialStory({ ...baseOpts, height: this.maxHeight })
      : flowEditorialBalanced({
          ...baseOpts,
          minHeight: this.minHeight,
          maxHeight: this.maxHeight,
        });

    this.placedPhoto = photoBox;
    this.renderedLines = res.lines;
    this.renderedHeight = Math.max(this.lineHeight * 2, res.height + 2);
    this.cdr.markForCheck();
  }
}
