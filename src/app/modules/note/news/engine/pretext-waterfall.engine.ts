import {
  LayoutCursor,
  PreparedTextWithSegments,
  layoutNextLine,
  prepareWithSegments,
  setLocale,
} from '@chenglou/pretext';
import { i18nT } from '../../../../share/i18n';

try {
  setLocale('zh-CN');
} catch {
  // Ignore if locale initialization unavailable
}

export const WATERFALL_YAHEI =
  '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", sans-serif';
export const WATERFALL_SANS = WATERFALL_YAHEI;
export const WATERFALL_SERIF =
  '"Songti SC", "Noto Serif CJK SC", "SimSun", serif';

export type WaterfallTrackPreference = 0 | 2 | 3 | 4;

export interface WaterfallTypography {
  body: {
    fontSizePx: number;
    fontWeight: number;
    lineHeight: number;
    paragraphGapEm: number;
    letterSpacingPx: number;
    firstLineIndentEm: number;
  };
  heading: {
    sizeScale: number;
    leadWeight: number;
    otherWeight: number;
    lineHeight: number;
    letterSpacingPx: number;
    subtitleWeight: number;
    subtitleLineHeight: number;
    bodyGapPx: number;
  };
}

export const DEFAULT_WATERFALL_TYPOGRAPHY: Readonly<WaterfallTypography> = Object.freeze({
  body: Object.freeze({
    fontSizePx: 16,
    fontWeight: 400,
    lineHeight: 1.65,
    paragraphGapEm: 0.55,
    letterSpacingPx: 0,
    firstLineIndentEm: 0,
  }),
  heading: Object.freeze({
    sizeScale: 1,
    leadWeight: 700,
    otherWeight: 700,
    lineHeight: 1.26,
    letterSpacingPx: 0,
    subtitleWeight: 500,
    subtitleLineHeight: 1.32,
    bodyGapPx: 12,
  }),
});

export interface WaterfallInputArticle {
  id: string;
  priority: number;
  category: string;
  timeLabel?: string;
  agentLabel?: string;
  kind: 'article' | 'briefs';
  title: string;
  subtitle: string;
  subtitleKind?: 'summary' | 'meta';
  imageSrc: string;
  caption: string;
  paragraphs: string[];
  sourceRef?: any;
}

export interface WaterfallExcerptParagraph {
  text: string;
  truncated: boolean;
}

export interface WaterfallPlacedCard {
  id: string;
  article: WaterfallInputArticle;
  isLead: boolean;
  isBriefs: boolean;
  column: number;
  x: number;
  y: number;
  width: number;
  isNext: boolean;
  titlePx: number;
  titleWeight: number;
  photoAspect: number | null;
  excerptParagraphs: WaterfallExcerptParagraph[];
  estimatedHeight: number;
  measureKey: string;
}

export interface WaterfallLayoutResult {
  columns: number;
  gutter: number;
  widths: number[];
  xs: number[];
  rails: number[];
  cards: WaterfallPlacedCard[];
  flowHeight: number;
  metricsLabel: string;
}

export interface WaterfallLayoutOptions {
  trackPreference: WaterfallTrackPreference;
  fullMode: boolean;
  typography?: WaterfallTypography;
  measuredHeights?: ReadonlyMap<string, number>;
  keepColumns?: ReadonlyMap<string, number> | null;
}

const WATERFALL_VERTICAL_GAP = 23;
const WATERFALL_NEXT_PAD_TOP = 21;

const imageRatios = new Map<string, number>();
const prepCache = new Map<string, PreparedTextWithSegments>();
const MAX_PREP_CACHE = 4000;

const GRAPHEME_SEG: { segment(s: string): Iterable<{ segment: string }> } | null =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new (Intl as any).Segmenter('zh-CN', { granularity: 'grapheme' })
    : null;

const WORD_SEG: {
  segment(s: string): Iterable<{ index: number; segment: string; isWordLike?: boolean }>;
} | null =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new (Intl as any).Segmenter('zh-CN', { granularity: 'word' })
    : null;

function countGlyphs(s: string): number {
  if (!s) return 0;
  if (!GRAPHEME_SEG) return Array.from(s).length;
  let n = 0;
  for (const _ of GRAPHEME_SEG.segment(s)) n++;
  return n;
}

function sameCursor(a?: LayoutCursor, b?: LayoutCursor): boolean {
  return Boolean(
    a && b && a.segmentIndex === b.segmentIndex && a.graphemeIndex === b.graphemeIndex,
  );
}

function getPrepared(
  text: string,
  font: string,
  letterSpacing: number,
): PreparedTextWithSegments {
  const key = `${font}\u0000${letterSpacing}\u0000${text}`;
  const hit = prepCache.get(key);
  if (hit) return hit;
  if (prepCache.size >= MAX_PREP_CACHE) {
    prepCache.clear();
  }
  const prep = prepareWithSegments(text, font, { letterSpacing });
  prepCache.set(key, prep);
  return prep;
}

function countWrappedLines(
  text: string,
  width: number,
  font: string,
  letterSpacing = 0,
  maxLines = 40,
): number {
  if (!text || width <= 8) return 0;
  const prep = getPrepared(text, font, letterSpacing);
  let cursor: LayoutCursor | undefined;
  let count = 0;
  while (count < maxLines) {
    const next = layoutNextLine(prep, Math.max(8, width), cursor);
    if (!next || sameCursor(next.end, cursor)) break;
    count++;
    cursor = next.end;
  }
  return Math.max(1, count);
}

export function getWaterfallImageRatio(src: string): number {
  if (!src) return 0;
  return imageRatios.get(src) || 0;
}

export async function loadWaterfallImageRatios(
  articles: ReadonlyArray<WaterfallInputArticle>,
): Promise<boolean> {
  const srcs = Array.from(new Set(articles.map((a) => a.imageSrc).filter(Boolean)));
  let changed = false;
  await Promise.all(
    srcs.map(
      (src) =>
        new Promise<void>((resolve) => {
          if (imageRatios.has(src)) {
            resolve();
            return;
          }
          if (typeof Image === 'undefined') {
            imageRatios.set(src, 1.5);
            changed = true;
            resolve();
            return;
          }
          const img = new Image();
          const timer = setTimeout(() => {
            if (!imageRatios.has(src)) {
              imageRatios.set(src, 0);
              changed = true;
            }
            resolve();
          }, 2500);
          img.onload = () => {
            clearTimeout(timer);
            const r =
              img.naturalWidth && img.naturalHeight
                ? img.naturalWidth / img.naturalHeight
                : 1.5;
            imageRatios.set(src, r);
            changed = true;
            resolve();
          };
          img.onerror = () => {
            clearTimeout(timer);
            imageRatios.set(src, 0);
            changed = true;
            resolve();
          };
          img.src = src;
        }),
    ),
  );
  return changed;
}

/**
 * Exact Pretext smart excerpt truncation from `时代日报 · 瀑布流版` (v1.4.0).
 * Fits up to `limit` lines using `@chenglou/pretext`, backs up to word boundary
 * and nearby Chinese clause punctuation on the final truncated line, and flags
 * the paragraph to render an inline clickable `...` button.
 */
export function buildWaterfallExcerpt(
  article: WaterfallInputArticle,
  width: number,
  limit: number,
  fullMode: boolean,
  typography: WaterfallTypography = DEFAULT_WATERFALL_TYPOGRAPHY,
): { paragraphs: WaterfallExcerptParagraph[]; lineCount: number } {
  const b = typography.body;
  const face = `${b.fontWeight} ${b.fontSizePx}px ${WATERFALL_YAHEI}`;
  const lineWidth = Math.max(40, width - (article.kind === 'briefs' ? 14 : 0));
  const out: WaterfallExcerptParagraph[] = [];
  let left = limit;
  let totalLines = 0;

  for (let i = 0; i < article.paragraphs.length; i++) {
    const text = article.paragraphs[i];
    if (!text) continue;
    let shown = text;
    let cut = false;

    if (!fullMode && article.kind !== 'briefs') {
      if (left <= 0) break;
      const prep = getPrepared(text, face, b.letterSpacingPx);
      let cursor: LayoutCursor | undefined;
      let used = 0;
      let offset = 0;

      for (let line = 0; line < left; line++) {
        const free = Math.max(
          24,
          lineWidth - 1 - (line === 0 ? b.firstLineIndentEm * b.fontSizePx : 0),
        );
        const start = cursor;
        const next = layoutNextLine(prep, free, cursor);
        if (!next || sameCursor(next.end, cursor)) break;
        used++;
        cursor = next.end;

        const hasMoreInPara = Boolean(layoutNextLine(prep, free, cursor));
        if (line === left - 1 && (hasMoreInPara || i + 1 < article.paragraphs.length)) {
          const last = layoutNextLine(prep, Math.max(20, free - b.fontSizePx * 1.6), start);
          let edge = offset + (last?.text.trimEnd().length || 0);
          if (WORD_SEG) {
            for (const token of WORD_SEG.segment(text)) {
              if (token.index >= edge) break;
              if (
                token.isWordLike &&
                token.index + token.segment.length > edge &&
                token.index > offset
              ) {
                edge = token.index;
              }
            }
          }
          const prefix = text.slice(0, edge);
          const stop = Math.max(
            prefix.lastIndexOf('，'),
            prefix.lastIndexOf('。'),
            prefix.lastIndexOf('；'),
          );
          if (stop > offset + 3 && edge - stop <= 6) {
            edge = stop;
          }
          shown = text
            .slice(0, edge)
            .trimEnd()
            .replace(/[。，、；：,.!?！？“（《]+$/u, '');
          cut = true;
          break;
        }

        const pos = text.indexOf(next.text, offset);
        offset = Math.max(pos, offset) + next.text.length;
        while (offset < text.length && /\s/.test(text[offset])) {
          offset++;
        }
      }

      left -= used;
      totalLines += Math.max(1, used);
    } else {
      totalLines += countWrappedLines(text, lineWidth - 1, face, b.letterSpacingPx, 120);
    }

    out.push({ text: shown, truncated: cut });
    if (cut) break;
  }

  return { paragraphs: out, lineCount: totalLines };
}

function estimateCardHeight(
  article: WaterfallInputArticle,
  isLead: boolean,
  isNext: boolean,
  width: number,
  titlePx: number,
  titleWeight: number,
  photoAspect: number | null,
  excerptParagraphs: WaterfallExcerptParagraph[],
  bodyLines: number,
  typography: WaterfallTypography,
): number {
  const b = typography.body;
  const h = typography.heading;
  let total = isNext ? WATERFALL_NEXT_PAD_TOP + 1 : 0;

  // .desk: 14px * 1.4 = 19.6px + margin-bottom 8px
  total += 28;

  // .head (clamped to max 2 lines)
  if (article.title) {
    const titleFont = `${titleWeight} ${titlePx}px ${WATERFALL_YAHEI}`;
    const tLines = Math.min(2, countWrappedLines(article.title, width, titleFont, h.letterSpacingPx, 4));
    total += tLines * titlePx * h.lineHeight;
  }

  // .standfirst / .byline-meta (clamped to max 2 lines)
  if (article.subtitle) {
    const isMeta = article.subtitleKind === 'meta';
    const subPx = isMeta ? 12 : 13.5;
    const subLh = isMeta ? 1.45 : 1.5;
    const subFont = `${isMeta ? 400 : h.subtitleWeight} ${subPx}px ${WATERFALL_YAHEI}`;
    const sLines = Math.min(2, countWrappedLines(article.subtitle, width - (isMeta ? 0 : 24), subFont, 0, 4));
    total += (isMeta ? 8 : 24) + sLines * subPx * subLh;
  }

  // .photo
  if (photoAspect) {
    total += h.bodyGapPx + width / photoAspect;
    if (article.caption) {
      const capFont = `400 12px ${WATERFALL_SANS}`;
      const cLines = countWrappedLines(article.caption, width, capFont, 0, 4);
      total += 6 + cLines * 18;
    }
  }

  // .copy
  if (excerptParagraphs.length > 0) {
    const paraGap = b.paragraphGapEm * b.fontSizePx;
    const briefsExtra = article.kind === 'briefs' ? (excerptParagraphs.length - 1) * 10 : 0;
    total +=
      h.bodyGapPx +
      bodyLines * b.fontSizePx * b.lineHeight +
      Math.max(0, excerptParagraphs.length - 1) * paraGap +
      briefsExtra;
  }

  return Math.ceil(total);
}

/**
 * Computes responsive newspaper waterfall / masonry layout matching `时代日报 · 瀑布流版`.
 * Uses shortest-column greedy placement, wide-lead 3-column proportion (39.9% / 30.05% / 30.05%),
 * vertical column rails, and Pretext smart excerpt truncation.
 */
export function computeWaterfallLayout(
  inputArticles: ReadonlyArray<WaterfallInputArticle>,
  flowWidth: number,
  options: WaterfallLayoutOptions,
): WaterfallLayoutResult {
  const W = Math.max(260, Math.floor(flowWidth));
  const articles = inputArticles.slice().sort((a, b) => b.priority - a.priority);
  const typography = options.typography || DEFAULT_WATERFALL_TYPOGRAPHY;

  if (!articles.length) {
    return {
      columns: 1,
      gutter: 32,
      widths: [W],
      xs: [0],
      rails: [],
      cards: [],
      flowHeight: 0,
      metricsLabel: i18nT('news.waterfall.metricsEmpty'),
    };
  }

  const capacity = W < 625 ? 1 : W < 940 ? 2 : W < 1170 ? 3 : 4;
  const automatic = articles.length === 4 ? 2 : 3;
  const requested = options.trackPreference || automatic;
  const n = Math.min(Math.max(1, articles.length), capacity, requested);
  const wide = n === 3 && W >= 1110 && articles.length > 4;
  const gutter = n === 4 ? 32 : W > 1000 ? 42 : 32;
  const space = Math.max(180, W - gutter * (n - 1));

  const widths = Array.from({ length: n }, (_, k) =>
    wide ? Math.floor(space * (k === 0 ? 0.399 : 0.3005)) : Math.floor(space / n),
  );
  widths[n - 1] += space - widths.reduce((sum, x) => sum + x, 0);
  if (n === 1 && articles.length === 1) {
    widths[0] = Math.min(760, W);
  }

  const xs: number[] = [Math.round((W - widths[0]) / 2) * (n === 1 ? 1 : 0)];
  const rails: number[] = [];
  for (let k = 1; k < n; k++) {
    xs[k] = xs[k - 1] + widths[k - 1] + gutter;
    rails.push(xs[k] - gutter / 2);
  }

  const heights = Array<number>(n).fill(0);
  const cards: WaterfallPlacedCard[] = [];
  const h = typography.heading;

  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    const keptCol = options.keepColumns?.get(a.id);
    const k =
      keptCol !== undefined && keptCol >= 0 && keptCol < n
        ? keptCol
        : heights.indexOf(Math.min(...heights));

    const y = heights[k];
    const width = widths[k];
    const isLead = i === 0;
    const isNext = y > 0;

    const titlePx = Math.round(21 * h.sizeScale);
    const titleWeight = h.otherWeight;

    const ratio = getWaterfallImageRatio(a.imageSrc);
    const photoAspect =
      ratio > 0 ? Math.max(1.1, Math.min(2.2, ratio * (isLead ? 1 : 1.13))) : null;

    const lineLimit = isLead ? 6 : photoAspect ? 4 : 7;
    const excerptRes =
      a.paragraphs.length > 0
        ? buildWaterfallExcerpt(a, width, lineLimit, options.fullMode, typography)
        : { paragraphs: [], lineCount: 0 };

    const measureKey = `${a.id}|${width}|${options.fullMode ? 1 : 0}|${isNext ? 1 : 0}|${photoAspect ? photoAspect.toFixed(3) : '0'}`;
    const measured = options.measuredHeights?.get(measureKey);
    const cardHeight =
      measured !== undefined && measured > 0
        ? measured
        : estimateCardHeight(
            a,
            isLead,
            isNext,
            width,
            titlePx,
            titleWeight,
            photoAspect,
            excerptRes.paragraphs,
            excerptRes.lineCount,
            typography,
          );

    heights[k] = y + cardHeight + WATERFALL_VERTICAL_GAP;

    cards.push({
      id: a.id,
      article: a,
      isLead,
      isBriefs: a.kind === 'briefs',
      column: k,
      x: xs[k],
      y,
      width,
      isNext,
      titlePx,
      titleWeight,
      photoAspect,
      excerptParagraphs: excerptRes.paragraphs,
      estimatedHeight: cardHeight,
      measureKey,
    });
  }

  const flowHeight = Math.max(0, Math.max(...heights) - WATERFALL_VERTICAL_GAP);
  return {
    columns: n,
    gutter,
    widths,
    xs,
    rails,
    cards,
    flowHeight,
    metricsLabel: i18nT('news.waterfall.metrics', { count: articles.length, cols: n }),
  };
}
