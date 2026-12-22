import {
  layoutNextLine,
  LayoutCursor,
  PreparedTextWithSegments,
  prepareWithSegments,
  setLocale,
} from '@chenglou/pretext';
import { i18nT } from '../../../../share/i18n';

try {
  setLocale('zh-CN');
} catch {
  // Ignore if locale init unavailable
}

export const BROADSHEET_W = 1408;
export const BROADSHEET_H = 1056;
export const BROADSHEET_PAGE = { x: 44, y: 216, w: 1320, h: 795 };
export const BROADSHEET_GAP = 34;
export const BROADSHEET_ROWGAP = 20;

export const BROADSHEET_SANS =
  '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
export const BROADSHEET_SERIF =
  '"Songti SC", "Noto Serif CJK SC", "SimSun", serif';

export interface BroadsheetParagraph {
  text: string;
  isHeading?: boolean;
}

export interface BroadsheetInputArticle {
  id: string;
  priority: number;
  category: string;
  kind: 'article' | 'briefs';
  title: string;
  subtitle: string;
  imageSrc: string;
  caption: string;
  paragraphs: BroadsheetParagraph[];
  sourceRef?: any;
}

export interface WrappedLine {
  text: string;
  width: number;
}

export interface HeadingLayout {
  catH: number;
  category: string;
  title: string;
  titleY: number;
  titleLines: WrappedLine[];
  ts: number;
  th: number;
  family: string;
  subY: number;
  ss: number;
  subtitleLines: WrappedLine[];
  bodyY: number;
  headX?: number;
  headW?: number;
  catFontSize: number;
}

export interface PhotoLayout {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  capLines: WrappedLine[];
  ch: number;
  start: number;
  span: number;
}

export interface FlowSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PositionedLine {
  text: string;
  width: number;
  x: number;
  y: number;
  w: number;
  size: number;
  lineHeight: number;
  final: boolean;
  first: boolean;
  pi: number;
  brief: boolean;
  isHeading: boolean;
  letterSpacingPx: number;
  wordSpacingPx: number;
  scaleX: number;
}

export interface FlowState {
  pi: number;
  cursor?: LayoutCursor;
}

export interface FlowResult {
  lines: PositionedLine[];
  counts: number[];
  end: FlowState;
  complete: boolean;
  raggedPenalty: number;
}

export type BoxRole = 'lead' | 'side' | 'lower';

export interface ArticleBox {
  a: BroadsheetInputArticle;
  x: number;
  y: number;
  w: number;
  h: number;
  role: BoxRole;
}

export interface ArticlePlan extends FlowResult {
  a: BroadsheetInputArticle;
  x: number;
  y: number;
  w: number;
  h: number;
  role: BoxRole;
  continued: boolean;
  hd: HeadingLayout;
  photo: PhotoLayout | null;
  slots: FlowSlot[];
  size: number;
  lh: number;
  score: number;
  fullness: number;
  endY: number;
}

export interface RuleSegment {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BroadsheetPagePlan {
  rows: ArticleBox[][];
  plans: ArticlePlan[];
  score: number;
  vrules: RuleSegment[];
  hrules: RuleSegment[];
}

const SEG =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new (Intl as any).Segmenter('zh-CN', { granularity: 'grapheme' })
    : null;

export function countGlyphs(s: string): number {
  if (!s) return 0;
  if (SEG) {
    let n = 0;
    for (const _ of SEG.segment(s)) n++;
    return n;
  }
  return Array.from(s).length;
}

/**
 * Inserts zero-width break opportunities inside long Latin URLs / dotted paths /
 * identifiers (length >= 10) so narrow broadsheet columns never abandon a half-line
 * before `gemini.admin.google.com` or similar long ASCII tokens.
 */
function insertSoftBreaksForLongTokens(text: string): string {
  return text.replace(/[A-Za-z0-9._/:@#-]{10,}/g, (tok) => {
    // Prefer breaking after punctuation delimiters in URLs/domains/paths
    if (/[./:_@-]/.test(tok)) {
      return tok.replace(/([./:_@-])/g, '$1\u200B');
    }
    return tok;
  });
}

function measureLatinDensity(a: BroadsheetInputArticle): { ratio: number; hasLongToken: boolean } {
  let total = 0;
  let latin = 0;
  let hasLongToken = false;
  for (const p of a.paragraphs) {
    total += p.text.length;
    const matches = p.text.match(/[A-Za-z0-9._/:@-]+/g);
    if (matches) {
      for (const m of matches) {
        latin += m.length;
        if (m.length >= 9) hasLongToken = true;
      }
    }
  }
  return { ratio: total > 0 ? latin / total : 0, hasLongToken };
}

const imageRatios = new Map<string, number>();

export async function loadBroadsheetImageRatios(
  articles: BroadsheetInputArticle[],
): Promise<boolean> {
  const srcs = Array.from(
    new Set(articles.map((a) => a.imageSrc).filter((s) => Boolean(s))),
  );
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
              imageRatios.set(src, 1.5);
              changed = true;
            }
            resolve();
          }, 1800);
          img.onload = () => {
            clearTimeout(timer);
            const r = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1.5;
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

function cursorKey(c?: LayoutCursor): string {
  return c ? `${c.segmentIndex}:${c.graphemeIndex}` : 'start';
}

function isStart(c?: LayoutCursor): boolean {
  return !c || (c.segmentIndex === 0 && c.graphemeIndex === 0);
}

function sameCursor(a?: LayoutCursor, b?: LayoutCursor): boolean {
  return Boolean(
    a && b && a.segmentIndex === b.segmentIndex && a.graphemeIndex === b.graphemeIndex,
  );
}

function makeFont(size: number, weight = 400, family = BROADSHEET_SANS): string {
  return `${weight} ${size}px ${family}`;
}

export function paginateBroadsheet(
  articles: BroadsheetInputArticle[],
): BroadsheetPagePlan[] {
  if (!articles.length) return [];

  const prepCache = new Map<string, PreparedTextWithSegments>();
  const articleCache = new Map<string, ArticlePlan | null>();

  const prepareText = (text: string, f: string): PreparedTextWithSegments => {
    const key = `${f}\u0000${text}`;
    let hit = prepCache.get(key);
    if (!hit) {
      hit = prepareWithSegments(text, f);
      prepCache.set(key, hit);
    }
    return hit;
  };

  const nextLine = (
    prep: PreparedTextWithSegments,
    w: number,
    c?: LayoutCursor,
  ) => {
    const line = layoutNextLine(prep, Math.max(4, w), c);
    if (line && sameCursor(line.end, c)) {
      return null;
    }
    return line;
  };

  const wrap = (
    text: string,
    w: number,
    size: number,
    weight = 400,
    family = BROADSHEET_SANS,
  ): WrappedLine[] => {
    if (!text) return [];
    const p = prepareText(text, makeFont(size, weight, family));
    let cursor: LayoutCursor | undefined;
    const lines: WrappedLine[] = [];
    for (let i = 0; i < 4000; i++) {
      const line = nextLine(p, w - 1, cursor);
      if (!line) break;
      lines.push({ text: line.text, width: line.width });
      cursor = line.end;
    }
    return lines;
  };

  const computeHeading = (
    a: BroadsheetInputArticle,
    w: number,
    h: number,
    role: BoxRole,
    continued: boolean,
  ): HeadingLayout => {
    const lower = role === 'lower';
    const lead = role === 'lead';
    let y = 0;
    let catH = lead ? 0 : 30;
    if (continued) catH = 30;

    const title = a.title + (continued ? i18nT('news.broadsheet.continuedSuffix') : '');
    const family = lead ? BROADSHEET_SERIF : BROADSHEET_SANS;
    let ts = lead ? 46 : lower ? 32 : w < 330 ? 27 : 32;
    const max = ts;
    const min = lead ? 25 : 20;
    const singleMin = lead ? 34 : lower ? 25 : 22;

    let titleLines: WrappedLine[] = [];
    let one = false;
    for (let sz = max; sz >= singleMin; sz--) {
      const ls = wrap(title, w, sz, 800, family);
      if (ls.length === 1) {
        ts = sz;
        titleLines = ls;
        one = true;
        break;
      }
    }

    if (!one) {
      let best: { sz: number; ls: WrappedLine[]; score: number } | null = null;
      for (let sz = max; sz >= min; sz--) {
        for (const factor of [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58]) {
          const ls = wrap(title, w * factor, sz, 800, family);
          if (ls.length > (lead ? 2 : 3) || ls.length * sz * 1.14 > Math.min(h * 0.38, 150)) {
            continue;
          }
          const widths = ls.map((l) => l.width);
          const maxW = Math.max(1, ...widths);
          const balance = Math.min(...widths) / maxW;
          const score = balance * 0.45 + (sz / max) * 0.35 + factor * 0.08 - (ls.length - 1) * 0.1;
          if (!best || score > best.score) {
            best = { sz, ls, score };
          }
        }
      }
      if (best) {
        ts = best.sz;
        titleLines = best.ls;
      } else {
        ts = min;
        titleLines = wrap(title, w, ts, 800, family);
      }
    }

    const th = Math.ceil(ts * 1.14) * Math.max(1, titleLines.length);
    y = catH + (catH ? 8 : 0);
    const titleY = y;
    y += th;

    let ss = lead ? 20 : lower ? 17.5 : 15.5;
    let subtitleLines: WrappedLine[] = [];
    if (!continued && a.subtitle) {
      for (; ss > 13; ss--) {
        subtitleLines = wrap(a.subtitle, w, ss, 500);
        if (subtitleLines.length <= 2) break;
      }
      subtitleLines = wrap(a.subtitle, w, ss, 500);
    }

    const subY = y + (subtitleLines.length ? 5 : 0);
    y = subY + Math.ceil(ss * 1.25) * subtitleLines.length + 14;
    const category = continued ? i18nT('news.broadsheet.continuedCat', { cat: a.category }) : a.category;
    const catFontSize = Math.min(20, (w - 22) / Math.max(1, countGlyphs(category)));

    return {
      catH,
      category,
      title,
      titleY,
      titleLines,
      ts,
      th,
      family,
      subY,
      ss,
      subtitleLines,
      bodyY: y,
      catFontSize,
    };
  };

  const flow = (
    a: BroadsheetInputArticle,
    slots: FlowSlot[],
    size: number,
    lineHeight: number,
    state?: FlowState,
    limitDepth = Infinity,
  ): FlowResult => {
    let pi = state?.pi || 0;
    let cursor = state?.cursor;
    const lines: PositionedLine[] = [];
    const counts: number[] = [];
    const bodyFont = makeFont(size, 400);
    const brief = a.kind === 'briefs';
    let raggedPenalty = 0;

    for (let si = 0; si < slots.length; si++) {
      const s = slots[si];
      let count = 0;
      let curY = s.y;
      const maxY = Math.min(s.y + s.h, limitDepth) + 0.01;

      while (curY + lineHeight <= maxY && pi < a.paragraphs.length) {
        const para = a.paragraphs[pi];
        const isHead = Boolean(para.isHeading);
        const first = isStart(cursor);

        // Centered single-line broadsheet subheading (matches classic print subheads, zero ragged hole)
        if (isHead) {
          const topPad = count > 0 ? Math.round(lineHeight * 0.34) : 0;
          const botPad = Math.round(lineHeight * 0.16);
          const neededH = topPad + lineHeight + botPad;
          // Never leave an orphan subheading at the bottom of a column without room for >= 1 body line after it
          if (curY + neededH + lineHeight > maxY && si < slots.length - 1) {
            break;
          }
          if (curY + neededH > maxY) {
            break;
          }

          let hSize = size;
          let headLine: WrappedLine | null = null;
          for (let trySz = size; trySz >= Math.max(11.5, size - 2.5); trySz -= 0.5) {
            const pHead = prepareText(para.text, makeFont(trySz, 750));
            const firstL = nextLine(pHead, s.w - 4, undefined);
            if (firstL && nextLine(pHead, s.w - 4, firstL.end) === null) {
              hSize = trySz;
              headLine = { text: firstL.text.trim(), width: firstL.width };
              break;
            }
          }
          if (!headLine) {
            // Force single centered line with mild horizontal condensation so subheading never splits awkwardly
            const pHead = prepareText(para.text, makeFont(Math.max(11.5, size - 2), 750));
            const fullL = nextLine(pHead, s.w * 2.2, undefined);
            hSize = Math.max(11.5, size - 2);
            headLine = fullL
              ? { text: fullL.text.trim(), width: fullL.width }
              : { text: para.text, width: s.w };
          }

          const availW = s.w - 4;
          const scaleX = headLine.width > availW ? availW / headLine.width : 1;
          const renderedW = Math.min(availW, headLine.width * scaleX);
          const centerX = s.x + Math.max(0, (s.w - renderedW) / 2);

          lines.push({
            text: headLine.text,
            width: headLine.width,
            x: Math.round(centerX * 10) / 10,
            y: Math.round((curY + topPad) * 10) / 10,
            w: availW,
            size: hSize,
            lineHeight,
            final: true,
            first: true,
            pi,
            brief: false,
            isHeading: true,
            letterSpacingPx: 0,
            wordSpacingPx: 0,
            scaleX: Math.round(scaleX * 10000) / 10000,
          });
          curY += neededH;
          count++;
          pi++;
          cursor = undefined;
          continue;
        }

        const safeText = insertSoftBreaksForLongTokens(para.text);
        const p = prepareText(safeText, bodyFont);
        const indent = first ? (brief ? size : 2 * size) : 0;
        const avail = s.w - indent - 1.4;
        const line = nextLine(p, avail, cursor);
        if (!line) {
          pi++;
          cursor = undefined;
          continue;
        }

        const peek = nextLine(p, s.w - 1.4, line.end);
        let final = peek === null;
        let lineText = line.text;
        let lineWidth = line.width;
        let nextCursor: LayoutCursor | undefined = line.end;

        // Widow rescue: if the very next (final) line of this paragraph is only 1-3 short chars
        // (e.g. "样。" / "码。" / "Luna。") and fits with mild condensation (<= 1.11x avail), pull it up!
        if (!final && peek && nextLine(p, s.w - 1.4, peek.end) === null) {
          const tailClean = peek.text.replace(/\u200B/g, '').trim();
          if (countGlyphs(tailClean) <= 3 && lineWidth + peek.width <= avail * 1.11) {
            lineText = lineText + peek.text;
            lineWidth = lineWidth + peek.width;
            final = true;
            nextCursor = undefined;
          }
        }

        const displayText = lineText.replace(/\u200B/g, '').trimEnd();
        const glyphCount = countGlyphs(displayText);
        const slack = avail - lineWidth - 0.3;
        let extraLetter = 0;
        let extraWord = 0;

        if (!final && !brief && slack > 0) {
          const gaps = Math.max(1, glyphCount - 1);
          const spaceMatches = displayText.match(/ /g);
          const spaceCount = spaceMatches ? spaceMatches.length : 0;

          if (slack <= avail * 0.28) {
            // Smooth flush-right justification: absorb part of slack in spaces if mixed Latin, rest in char gaps
            let rem = slack;
            if (spaceCount > 0 && slack > gaps * 1.4) {
              const perSpace = Math.min(4.2, (slack * 0.45) / spaceCount);
              extraWord = perSpace;
              rem = Math.max(0, slack - perSpace * spaceCount);
            }
            extraLetter = Math.min(2.6, rem / gaps);
          } else {
            // Very short line before a wide unbroken Latin word: distribute gently + penalize this column width in scorer
            if (spaceCount > 0) {
              extraWord = Math.min(5.0, (slack * 0.5) / spaceCount);
            }
            const rem = Math.max(0, slack - extraWord * spaceCount);
            extraLetter = Math.min(2.2, rem / gaps);
            raggedPenalty += (slack / avail) * 0.035;
          }
        }

        const scaleX = lineWidth > avail ? avail / lineWidth : 1;

        lines.push({
          text: displayText,
          width: lineWidth,
          x: s.x + indent,
          y: Math.round(curY * 10) / 10,
          w: avail,
          size,
          lineHeight,
          final,
          first,
          pi,
          brief,
          isHeading: false,
          letterSpacingPx: Math.round(extraLetter * 1000) / 1000,
          wordSpacingPx: Math.round(extraWord * 1000) / 1000,
          scaleX: Math.round(scaleX * 10000) / 10000,
        });
        curY += lineHeight;
        count++;

        if (final) {
          pi++;
          cursor = undefined;
        } else {
          cursor = nextCursor;
        }
      }
      counts.push(count);
    }

    return {
      lines,
      counts,
      end: { pi, cursor },
      complete: pi >= a.paragraphs.length,
      raggedPenalty,
    };
  };

  const layoutArticle = (
    a: BroadsheetInputArticle,
    w: number,
    h: number,
    role: BoxRole,
    state: FlowState = { pi: 0, cursor: undefined },
  ): ArticlePlan | null => {
    const continued = state.pi > 0 || !isStart(state.cursor);
    const cacheKey = [a.id, w, h, role, state.pi, cursorKey(state.cursor)].join('|');
    if (articleCache.has(cacheKey)) {
      return articleCache.get(cacheKey) || null;
    }

    const hd = computeHeading(a, w, h, role, continued);
    const avail = h - hd.bodyY;
    if (avail < 22) {
      articleCache.set(cacheKey, null);
      return null;
    }

    const src = continued ? '' : a.imageSrc;
    const ratio = src ? (imageRatios.get(src) ?? 1.5) : 0;
    const brief = a.kind === 'briefs';
    const lead = role === 'lead';
    const lower = role === 'lower';
    const latinStats = measureLatinDensity(a);
    // Mixed CJK + English/URL tech articles read far cleaner in ~245px columns than cramped 200px columns
    const idealColW = latinStats.ratio > 0.14 || latinStats.hasLongToken ? 245 : 210;

    const gutter = 20;
    const baseCols = Math.max(1, Math.min(5, Math.round((w + gutter) / idealColW)));
    const colOptionSet = new Set<number>([baseCols]);
    if (w > 600 && baseCols > 2) colOptionSet.add(baseCols - 1);
    if (w > 1050 && baseCols > 3) colOptionSet.add(baseCols - 2);
    if (w > 820 && baseCols < 5 && !latinStats.hasLongToken) colOptionSet.add(baseCols + 1);
    const colOptions = brief
      ? [Math.max(1, Math.round(w / 280))]
      : Array.from(colOptionSet);

    let best: ArticlePlan | null = null;

    for (const n of colOptions) {
      const cw = (w - (n - 1) * gutter) / n;
      let photoOptions: Array<PhotoLayout | null> = [null];
      if (src && ratio > 0) {
        photoOptions = [];
        for (const span of n >= 3 ? [1, 2] : [1]) {
          const pw = span * cw + (span - 1) * gutter;
          const start = lead && n >= 3 ? Math.floor((n - span) / 2) : lower ? 0 : n - span;
          const capLines = wrap(a.caption, pw, 12, 400);
          const ch = capLines.length * 16 + (capLines.length ? 5 : 0);
          const natural = pw / ratio;
          const maxH = Math.max(35, avail - (n === 1 ? 75 : 0) - ch - 10);
          const choices = [
            Math.min(maxH, natural),
            Math.min(maxH, natural * 1.12),
            Math.min(maxH, natural * 0.82),
            Math.min(maxH, avail * 0.91 - ch),
          ];
          const uniqueHeights = Array.from(new Set(choices.map((v) => Math.max(30, Math.round(v)))));
          for (const ph of uniqueHeights) {
            if (ph + ch + 8 <= avail) {
              photoOptions.push({
                src,
                x: start * (cw + gutter),
                y: hd.bodyY,
                w: pw,
                h: ph,
                capLines,
                ch,
                start,
                span,
              });
            }
          }
        }
        if (!photoOptions.length) photoOptions = [null];
      }

      for (const photo of photoOptions) {
        const slots: FlowSlot[] = Array.from({ length: n }, (_, i) => {
          const top = photo && i >= photo.start && i < photo.start + photo.span ? photo.h + photo.ch + 8 : 0;
          return {
            x: i * (cw + gutter),
            y: hd.bodyY + top,
            w: cw,
            h: Math.max(0, avail - top),
          };
        });

        for (const size of brief ? [15, 16, 14, 13] : [14.8, 16, 16.8, 13.6, 12.7]) {
          const lh = brief ? size * 1.55 : size * (size >= 16 ? 1.28 : 1.22);
          const result = flow(a, slots, size, lh, state);
          const area = w * avail;
          const photoArea = photo ? photo.w * (photo.h + photo.ch + 6) : 0;
          const used = result.lines.reduce(
            (sum, l) => sum + (l.final ? Math.min(l.w, l.width) + size * 2 : l.w) * lh,
            0,
          );
          const fullness = Math.min(1, (used + photoArea) / Math.max(1, area));
          const unusedCols = slots.filter((s, i) => s.h > lh * 2 && result.counts[i] === 0).length;
          const endY = result.lines.length ? Math.max(...result.lines.map((l) => l.y + lh)) : hd.bodyY;
          const sizeCost = Math.abs(size - 14.8) * 0.028;
          const cropCost = photo
            ? Math.abs(Math.log(photo.w / photo.h / ratio)) * 0.15 +
              (lead && w > 700 && photo.w < w * 0.35 ? 0.07 : 0)
            : src && ratio > 0
              ? 0.45
              : 0;
          const colCost = (Math.abs(cw - idealColW) / Math.max(idealColW, cw)) * 0.11;
          const score =
            fullness -
            sizeCost -
            cropCost -
            colCost -
            unusedCols * 0.055 -
            result.raggedPenalty -
            (result.complete ? 0 : 1.6);

          const plan: ArticlePlan = {
            a,
            x: 0,
            y: 0,
            w,
            h,
            role,
            continued,
            hd,
            photo,
            slots,
            size,
            lh,
            ...result,
            score,
            fullness,
            endY,
          };

          const progress =
            plan.end.pi * 1e7 +
            (plan.end.cursor?.segmentIndex || 0) * 1000 +
            (plan.end.cursor?.graphemeIndex || 0);
          const bestProgress = best
            ? best.end.pi * 1e7 +
              (best.end.cursor?.segmentIndex || 0) * 1000 +
              (best.end.cursor?.graphemeIndex || 0)
            : -1;

          if (
            !best ||
            (plan.complete && !best.complete) ||
            (plan.complete === best.complete &&
              (plan.complete
                ? plan.score > best.score
                : progress > bestProgress || (progress === bestProgress && plan.score > best.score)))
          ) {
            best = plan;
          }
        }
      }
    }

    // Wide lower stories may use a left photo spanning the headline zone
    if (lower && w >= 650 && src && ratio > 0 && !brief) {
      for (const fraction of [0.28, 0.31, 0.34]) {
        const pw = Math.round(w * fraction);
        const headX = pw + gutter;
        const headW = w - headX;
        const lhHead = computeHeading(a, headW, h, role, continued);
        lhHead.headX = headX;
        lhHead.headW = headW;
        if (lhHead.bodyY >= h - 24) continue;
        const capLines = wrap(a.caption, pw, 12, 400);
        const ch = capLines.length * 16 + (capLines.length ? 5 : 0);
        const photoY = 38;
        const ph = Math.min(Math.round(pw / ratio), h - photoY - ch - 3);
        if (ph < 70) continue;
        const photo: PhotoLayout = { src, x: 0, y: photoY, w: pw, h: ph, capLines, ch, start: 0, span: 1 };
        const rightN = Math.max(2, Math.round((headW + gutter) / idealColW));
        const cw = (headW - (rightN - 1) * gutter) / rightN;
        const leftY = photoY + ph + ch + 8;
        const slots: FlowSlot[] = [
          { x: 0, y: leftY, w: pw, h: Math.max(0, h - leftY) },
          ...Array.from({ length: rightN }, (_, i) => ({
            x: headX + i * (cw + gutter),
            y: lhHead.bodyY,
            w: cw,
            h: h - lhHead.bodyY,
          })),
        ];

        for (const size of [14.8, 16, 13.6, 12.7]) {
          const lh = size * 1.22;
          const result = flow(a, slots, size, lh, state);
          if (!result.complete) continue;
          const area = w * (h - photoY) - headW * (lhHead.bodyY - photoY);
          const used = result.lines.reduce(
            (sum, l) => sum + (l.final ? Math.min(l.w, l.width) + size * 2 : l.w) * lh,
            0,
          );
          const fullness = Math.min(1, (used + pw * (ph + ch + 6)) / Math.max(1, area));
          const score =
            fullness -
            Math.abs(size - 14.8) * 0.028 -
            Math.abs(Math.log(pw / ph / ratio)) * 0.15 -
            (Math.abs(cw - idealColW) / Math.max(idealColW, cw)) * 0.11 -
            result.raggedPenalty +
            0.055;
          const plan: ArticlePlan = {
            a,
            x: 0,
            y: 0,
            w,
            h,
            role,
            continued,
            hd: lhHead,
            photo,
            slots,
            size,
            lh,
            ...result,
            score,
            fullness,
            endY: result.lines.length ? Math.max(...result.lines.map((l) => l.y + lh)) : lhHead.bodyY,
          };
          if (!best || !best.complete || score > best.score) {
            best = plan;
          }
        }
      }
    }

    // Balance the bottom of occupied columns for shorter articles with spare vertical room
    if (best?.complete && best.fullness < 0.9 && best.slots.length > 1) {
      let lo = best.hd.bodyY;
      let hi = h;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        const r = flow(a, best.slots, best.size, best.lh, state, mid);
        if (r.complete) hi = mid;
        else lo = mid;
      }
      const r = flow(a, best.slots, best.size, best.lh, state, hi + 0.5);
      if (r.complete) {
        best = { ...best, ...r };
      }
    }

    articleCache.set(cacheKey, best);
    return best;
  };

  const rowWidths = (rowArticles: BroadsheetInputArticle[]): number[][] => {
    if (rowArticles.length === 1) return [[12]];
    if (rowArticles.length === 2) {
      if (rowArticles[1].kind === 'briefs') return [[10, 2], [9, 3]];
      return [[8, 4], [7, 5], [6, 6]];
    }
    return rowArticles[2].kind === 'briefs'
      ? [[5, 5, 2], [6, 4, 2], [5, 4, 3]]
      : [[5, 4, 3], [4, 4, 4]];
  };

  const candidateShapes = (group: BroadsheetInputArticle[]): ArticleBox[][][] => {
    const n = group.length;
    const shapes: ArticleBox[][][] = [];
    const structures =
      n === 1
        ? [[1]]
        : n === 2
          ? [[2], [1, 1]]
          : n === 3
            ? [[2, 1], [1, 2], [3]]
            : n === 4
              ? [[2, 2], [1, 3], [3, 1]]
              : n === 5
                ? [[2, 3], [3, 2]]
                : [[3, 3]];

    for (const structure of structures) {
      let offset = 0;
      const opts = structure.map((k) => {
        const v = rowWidths(group.slice(offset, offset + k));
        offset += k;
        return v;
      });
      const combos: number[][][] = opts.reduce<number[][][]>(
        (acc, choices) => acc.flatMap((x) => choices.map((v) => [...x, v])),
        [[]],
      );
      const fracs = structure.length === 1 ? [1] : [0.48, 0.56, 0.63, 0.69];

      for (const spans of combos) {
        for (const frac of fracs) {
          let y = BROADSHEET_PAGE.y;
          let i = 0;
          const rows: ArticleBox[][] = [];
          const rowH =
            structure.length === 1
              ? BROADSHEET_PAGE.h
              : Math.round((BROADSHEET_PAGE.h - BROADSHEET_ROWGAP) * frac);

          for (let r = 0; r < structure.length; r++) {
            const h = r === 0 ? rowH : BROADSHEET_PAGE.h - BROADSHEET_ROWGAP - rowH;
            let x = BROADSHEET_PAGE.x;
            const usable = BROADSHEET_PAGE.w - (structure[r] - 1) * BROADSHEET_GAP;
            const row: ArticleBox[] = [];
            for (let k = 0; k < structure[r]; k++) {
              const w =
                k === structure[r] - 1
                  ? BROADSHEET_PAGE.x + BROADSHEET_PAGE.w - x
                  : Math.round((usable * spans[r][k]) / 12);
              const role: BoxRole = r > 0 ? 'lower' : i === 0 ? 'lead' : 'side';
              row.push({ a: group[i++], x, y, w, h, role });
              x += w + BROADSHEET_GAP;
            }
            rows.push(row);
            y += h + BROADSHEET_ROWGAP;
          }
          shapes.push(rows);
        }
      }
    }
    return shapes;
  };

  const buildRules = (rows: ArticleBox[][]): { vrules: RuleSegment[]; hrules: RuleSegment[] } => {
    const vrules: RuleSegment[] = [];
    const hrules: RuleSegment[] = [];
    for (const row of rows) {
      for (let i = 1; i < row.length; i++) {
        const b = row[i];
        vrules.push({ x: b.x - BROADSHEET_GAP / 2, y: b.y, w: 1, h: b.h });
      }
    }
    if (rows.length > 1) {
      const row = rows[1];
      hrules.push({
        x: BROADSHEET_PAGE.x,
        y: row[0].y - BROADSHEET_ROWGAP / 2,
        w: BROADSHEET_PAGE.w,
        h: 1,
      });
    }
    return { vrules, hrules };
  };

  const choosePage = (
    group: BroadsheetInputArticle[],
    state: FlowState | null,
  ): BroadsheetPagePlan | null => {
    let best: BroadsheetPagePlan | null = null;

    for (const rows of candidateShapes(group)) {
      let score = 0;
      const plans: ArticlePlan[] = [];
      let valid = true;

      for (const row of rows) {
        for (const box of row) {
          const p = layoutArticle(
            box.a,
            box.w,
            box.h,
            box.role,
            state && box.a === group[0] ? state : undefined,
          );
          if (!p?.complete) {
            valid = false;
            break;
          }
          plans.push({ ...p, x: box.x, y: box.y });
          score += (p.score * box.w * box.h) / (BROADSHEET_PAGE.w * BROADSHEET_PAGE.h);
        }
        if (!valid) break;
      }

      if (!valid) continue;

      if (rows[0].length === 2 && rows[0][0].w > rows[0][1].w) {
        score += 0.028 + Math.min(0.055, (rows[0][0].w / (BROADSHEET_PAGE.w - BROADSHEET_GAP) - 0.5) * 0.34);
      }
      if (rows.length === 2 && rows[0].length === 2 && rows[1].length === 2) {
        score += 0.035 - Math.abs(rows[0][0].h / (BROADSHEET_PAGE.h - BROADSHEET_ROWGAP) - 0.63) * 0.23;
        if (rows[1][1].a.kind === 'briefs' && rows[1][1].w < 260) {
          score += 0.025;
        }
      }
      if (rows[0].length === 1 && group.length > 1) {
        score -= 0.025;
      }

      if (!best || score > best.score) {
        best = { rows, plans, score, ...buildRules(rows) };
      }
    }
    return best;
  };

  const ordered = articles.slice().sort((a, b) => b.priority - a.priority);
  const pages: BroadsheetPagePlan[] = [];
  let i = 0;
  let state: FlowState | null = null;

  while (i < ordered.length && pages.length < 40) {
    let choice: BroadsheetPagePlan | null = null;
    let count = 0;
    for (let n = Math.min(6, ordered.length - i); n >= 1; n--) {
      choice = choosePage(ordered.slice(i, i + n), state);
      if (choice) {
        count = n;
        break;
      }
    }
    if (choice) {
      pages.push(choice);
      i += count;
      state = null;
      continue;
    }

    const a = ordered[i];
    const p = layoutArticle(a, BROADSHEET_PAGE.w, BROADSHEET_PAGE.h, 'lead', state || undefined);
    if (
      !p ||
      (!p.complete &&
        (!p.lines.length || ((state?.pi || 0) === p.end.pi && sameCursor(state?.cursor, p.end.cursor))))
    ) {
      i++;
      state = null;
      continue;
    }

    const rows: ArticleBox[][] = [[{ a, ...BROADSHEET_PAGE, role: 'lead' }]];
    pages.push({
      rows,
      plans: [{ ...p, x: BROADSHEET_PAGE.x, y: BROADSHEET_PAGE.y }],
      score: p.score,
      ...buildRules(rows),
    });

    if (p.complete) {
      i++;
      state = null;
    } else {
      state = p.end;
    }
  }

  return pages;
}
