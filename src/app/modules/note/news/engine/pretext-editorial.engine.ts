import {
  layout,
  layoutNextLine,
  LayoutCursor,
  prepare,
  PreparedTextWithSegments,
  prepareWithSegments,
  setLocale,
  WordBreakMode,
} from '@chenglou/pretext';
import { NewsprintBlock } from '../news-markdown.util';

// Configure CJK-aware locale once at module load
try {
  setLocale('zh-CN');
} catch {
  // Safe fallback if Intl/locale unavailable
}

export interface EditorialObstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  padX?: number;
  padY?: number;
}

export interface RenderedTextLine {
  kind: 'heading' | 'para' | 'turn';
  text: string;
  x: number;
  y: number;
  width: number;
  slotWidth: number;
  justify: boolean;
  /** Extra letter-spacing (px) computed mathematically for clean CJK/mixed justification without ugly gaps */
  letterSpacingPx: number;
}

export interface EditorialFlowOptions {
  width: number;
  height: number;
  columns: number;
  columnGap: number;
  blocks: NewsprintBlock[];
  bodyFont: string;
  headingFont: string;
  lineHeight: number;
  headingLineHeight?: number;
  paraGap?: number;
  headingTopGap?: number;
  headingBottomGap?: number;
  indentPx?: number;
  obstacles?: EditorialObstacle[];
  turnLabel?: string;
}

export interface EditorialFlowResult {
  lines: RenderedTextLine[];
  height: number;
  truncated: boolean;
  columnsUsed: number;
}

const preparedCache = new Map<string, PreparedTextWithSegments>();
const MAX_PREPARED_CACHE = 800;

function getPrepared(text: string, font: string, wordBreak: WordBreakMode = 'normal'): PreparedTextWithSegments {
  const key = `${wordBreak}|${font}|${text}`;
  const hit = preparedCache.get(key);
  if (hit) return hit;
  if (preparedCache.size >= MAX_PREPARED_CACHE) {
    const firstKey = preparedCache.keys().next().value;
    if (firstKey) preparedCache.delete(firstKey);
  }
  const p = prepareWithSegments(text, font, { whiteSpace: 'normal', wordBreak });
  preparedCache.set(key, p);
  return p;
}

interface HorizontalSpan {
  left: number;
  width: number;
}

/**
 * Computes the widest usable horizontal span inside a column band [colLeft, colRight]
 * at vertical slice [y, y + bandH], subtracting any overlapping obstacles.
 */
function findUsableSpan(
  colLeft: number,
  colRight: number,
  y: number,
  bandH: number,
  obstacles: EditorialObstacle[],
): { span: HorizontalSpan | null; skipToY: number | null } {
  let intervals: Array<[number, number]> = [[colLeft, colRight]];
  let maxBlockerBottom = 0;

  for (const ob of obstacles) {
    const padX = ob.padX ?? 6;
    const padY = ob.padY ?? 4;
    const obTop = ob.y - padY;
    const obBottom = ob.y + ob.height + padY;
    if (y + bandH <= obTop || y >= obBottom) continue;

    const obLeft = ob.x - padX;
    const obRight = ob.x + ob.width + padX;
    if (obRight <= colLeft || obLeft >= colRight) continue;

    if (obBottom > maxBlockerBottom) maxBlockerBottom = obBottom;

    const next: Array<[number, number]> = [];
    for (const [a, b] of intervals) {
      if (obRight <= a || obLeft >= b) {
        next.push([a, b]);
      } else {
        if (obLeft > a) next.push([a, obLeft]);
        if (obRight < b) next.push([obRight, b]);
      }
    }
    intervals = next;
  }

  let best: HorizontalSpan | null = null;
  for (const [a, b] of intervals) {
    const w = b - a;
    if (w >= 54 && (!best || w > best.width)) {
      best = { left: a, width: w };
    }
  }

  if (best) {
    return { span: best, skipToY: null };
  }
  return { span: null, skipToY: maxBlockerBottom > y ? maxBlockerBottom : y + bandH };
}

/**
 * Computes gentle mathematical character tracking to align full lines cleanly
 * without ever stretching short lines or Latin URLs into ugly sparse gaps.
 */
function computeJustifyTracking(text: string, measuredWidth: number, slotWidth: number, isLastLine: boolean): { justify: boolean; letterSpacingPx: number } {
  if (isLastLine) return { justify: false, letterSpacingPx: 0 };
  const gap = slotWidth - measuredWidth;
  if (gap <= 0.4 || measuredWidth < slotWidth * 0.78) {
    return { justify: false, letterSpacingPx: 0 };
  }
  const chars = Array.from(text.trim());
  if (chars.length < 6) return { justify: false, letterSpacingPx: 0 };
  const perChar = gap / (chars.length - 1);
  // Cap per-char tracking so lines never look stretched!
  if (perChar > 1.35) {
    return { justify: false, letterSpacingPx: 0 };
  }
  return { justify: true, letterSpacingPx: Math.round(perChar * 100) / 100 };
}

/**
 * Core zero-reflow Pretext multi-column editorial flow engine.
 * Flows structured blocks (bold subheadings + indented body paragraphs) across `columns`,
 * automatically wrapping around arbitrary `obstacles` (photos, pull quotes, callouts),
 * preventing orphan subheadings, and cleanly appending `turnLabel` when finished or truncated.
 */
export function flowEditorialStory(opts: EditorialFlowOptions): EditorialFlowResult {
  const width = Math.max(120, Math.floor(opts.width));
  const maxHeight = Math.max(opts.lineHeight * 2, Math.floor(opts.height));
  const columns = Math.max(1, Math.min(6, opts.columns));
  const colGap = opts.columnGap;
  const colWidth = (width - colGap * (columns - 1)) / columns;
  const lineHeight = opts.lineHeight;
  const headingLineHeight = opts.headingLineHeight ?? lineHeight + 1;
  const paraGap = opts.paraGap ?? 3;
  const headingTopGap = opts.headingTopGap ?? 5;
  const headingBottomGap = opts.headingBottomGap ?? 2;
  const indentPx = opts.indentPx ?? 21;
  const obstacles = opts.obstacles ?? [];

  if (colWidth < 56 || opts.blocks.length === 0) {
    return { lines: [], height: 0, truncated: false, columnsUsed: 0 };
  }

  const lines: RenderedTextLine[] = [];
  let col = 0;
  let y = 0;
  let maxYUsed = 0;
  let truncated = false;

  const advanceSlot = (neededH: number): HorizontalSpan | null => {
    while (col < columns) {
      const colLeft = col * (colWidth + colGap);
      const colRight = colLeft + colWidth;
      if (y + neededH > maxHeight) {
        col += 1;
        y = 0;
        continue;
      }
      const { span, skipToY } = findUsableSpan(colLeft, colRight, y, neededH, obstacles);
      if (span) {
        return span;
      }
      y = Math.ceil(skipToY ?? y + neededH);
    }
    return null;
  };

  const reserveBottomForTurn = opts.turnLabel ? lineHeight + 2 : 0;

  for (let bi = 0; bi < opts.blocks.length; bi++) {
    const block = opts.blocks[bi];

    if (block.kind === 'heading') {
      if (y > 0) y += headingTopGap;
      // Anti-orphan check: require at least heading + 1 body line in the same column
      const minNeeded = headingLineHeight + headingBottomGap + lineHeight;
      const checkSpan = advanceSlot(minNeeded);
      if (!checkSpan) {
        truncated = true;
        break;
      }
      const prepH = getPrepared(block.text, opts.headingFont, 'normal');
      let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 };
      let hLines = 0;
      while (hLines < 2) {
        const span = advanceSlot(headingLineHeight);
        if (!span) {
          truncated = true;
          break;
        }
        const next = layoutNextLine(prepH, span.width, cursor);
        if (!next) break;
        lines.push({
          kind: 'heading',
          text: next.text.trim(),
          x: Math.round(span.left * 10) / 10,
          y: Math.round(y * 10) / 10,
          width: Math.round(next.width * 10) / 10,
          slotWidth: Math.round(span.width * 10) / 10,
          justify: false,
          letterSpacingPx: 0,
        });
        y += headingLineHeight;
        if (y > maxYUsed) maxYUsed = y;
        cursor = next.end;
        hLines += 1;
      }
      if (truncated) break;
      y += headingBottomGap;
      continue;
    }

    // Body paragraph
    const prepNormal = getPrepared(block.text, opts.bodyFont, 'normal');
    let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 };
    let isFirstLineOfPara = true;

    while (true) {
      const isLastCol = col === columns - 1;
      const effectiveNeeded = isLastCol && reserveBottomForTurn > 0 && y + lineHeight + reserveBottomForTurn > maxHeight
        ? lineHeight + reserveBottomForTurn
        : lineHeight;

      const span = advanceSlot(effectiveNeeded);
      if (!span) {
        truncated = true;
        break;
      }

      const indent = isFirstLineOfPara && span.width > indentPx + 42 ? indentPx : 0;
      const availW = span.width - indent;
      const line = layoutNextLine(prepNormal, availW, cursor);
      if (!line) break;

      // Peek whether another line follows in this paragraph
      const peek = layoutNextLine(prepNormal, span.width, line.end);
      const isLastLineOfPara = peek === null;

      // If an unbreakable long URL/token overflows availW significantly, clip cleanly without stretching
      const cleanText = line.text.trimEnd();
      const { justify, letterSpacingPx } = computeJustifyTracking(
        cleanText,
        line.width,
        availW,
        isLastLineOfPara,
      );

      lines.push({
        kind: 'para',
        text: cleanText,
        x: Math.round((span.left + indent) * 10) / 10,
        y: Math.round(y * 10) / 10,
        width: Math.round(line.width * 10) / 10,
        slotWidth: Math.round(availW * 10) / 10,
        justify,
        letterSpacingPx,
      });

      y += lineHeight;
      if (y > maxYUsed) maxYUsed = y;
      cursor = line.end;
      isFirstLineOfPara = false;
      if (isLastLineOfPara) break;
    }

    if (truncated) break;
    y += paraGap;
  }

  // Place crisp right-aligned turn marker e.g. "（下转全文）"
  if (opts.turnLabel && lines.length > 0) {
    const targetCol = Math.min(columns - 1, col);
    const colLeft = targetCol * (colWidth + colGap);
    const colRight = colLeft + colWidth;
    let turnY = col < columns ? y : Math.max(0, maxHeight - lineHeight);
    if (turnY + lineHeight > maxHeight) {
      turnY = Math.max(0, maxHeight - lineHeight);
    }
    const { span } = findUsableSpan(colLeft, colRight, turnY, lineHeight, obstacles);
    if (span) {
      lines.push({
        kind: 'turn',
        text: opts.turnLabel,
        x: Math.round(span.left * 10) / 10,
        y: Math.round(turnY * 10) / 10,
        width: Math.round(span.width * 10) / 10,
        slotWidth: Math.round(span.width * 10) / 10,
        justify: false,
        letterSpacingPx: 0,
      });
      if (turnY + lineHeight > maxYUsed) maxYUsed = turnY + lineHeight;
    }
  }

  // Account for obstacle bottoms in total used height
  for (const ob of obstacles) {
    const obBottom = ob.y + ob.height;
    if (obBottom > maxYUsed) maxYUsed = obBottom;
  }

  return {
    lines,
    height: Math.ceil(Math.min(maxHeight, maxYUsed)),
    truncated,
    columnsUsed: Math.min(columns, col + 1),
  };
}

/**
 * Binary-searches the tightest balanced height so multi-column prose fills ALL columns evenly
 * (zero trailing blank column, zero wasted void) while respecting obstacles and `[minHeight, maxHeight]`.
 */
export function flowEditorialBalanced(
  opts: Omit<EditorialFlowOptions, 'height'> & { minHeight?: number; maxHeight: number },
): EditorialFlowResult {
  const obstacles = opts.obstacles ?? [];
  let minObstacleH = 0;
  for (const ob of obstacles) {
    const b = ob.y + ob.height + (ob.padY ?? 4);
    if (b > minObstacleH) minObstacleH = b;
  }
  const loInit = Math.max(opts.minHeight ?? opts.lineHeight * 3, minObstacleH);
  const hiInit = Math.max(loInit, opts.maxHeight);

  // First check if it even fits inside maxHeight
  const atMax = flowEditorialStory({ ...opts, height: hiInit });
  if (atMax.truncated || hiInit - loInit <= opts.lineHeight) {
    return { ...atMax, height: Math.max(atMax.height, Math.ceil(minObstacleH)) };
  }

  let lo = loInit;
  let hi = hiInit;
  let best = atMax;

  for (let step = 0; step < 9; step++) {
    const mid = Math.floor((lo + hi) / 2);
    const res = flowEditorialStory({ ...opts, height: mid });
    if (!res.truncated) {
      best = res;
      hi = mid;
    } else {
      lo = mid + 1;
    }
    if (hi - lo <= opts.lineHeight) break;
  }

  return {
    ...best,
    height: Math.max(best.height, Math.ceil(minObstacleH)),
  };
}

/**
 * Fits a bold newspaper headline cleanly onto `targetLines` (typically 1 line!) by stepping down font size
 * using Pretext's zero-reflow `prepare` + `layout`.
 */
export function fitHeadlineFontSize(
  title: string,
  maxWidth: number,
  fontFamily: string,
  candidatesPx: number[],
  maxLines = 1,
): number {
  if (!title || maxWidth <= 60 || candidatesPx.length === 0) {
    return candidatesPx[0] ?? 22;
  }
  for (const size of candidatesPx) {
    const font = `900 ${size}px ${fontFamily}`;
    try {
      const prep = prepare(title, font);
      const res = layout(prep, maxWidth, size * 1.2);
      if (res.lineCount <= maxLines) {
        return size;
      }
    } catch {
      return size;
    }
  }
  return candidatesPx[candidatesPx.length - 1];
}
