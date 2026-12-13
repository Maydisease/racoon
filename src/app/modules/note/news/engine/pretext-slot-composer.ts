import {
  layout,
  layoutNextLine,
  LayoutCursor,
  prepare,
  PreparedTextWithSegments,
  prepareWithSegments,
  setLocale,
} from '@chenglou/pretext';

try {
  setLocale('zh-CN');
} catch {
  // Safe fallback
}

export const NEWSPRINT_COPY_FONT =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Heiti SC", sans-serif';
export const NEWSPRINT_SERIF_FONT =
  '"Songti SC", "Noto Serif CJK SC", "SimSun", Georgia, serif';

export const NEWSPRINT_X_SCALE = 8 / 9;
export const NEWSPRINT_LINE_HEIGHT = 15.45;
export const NEWSPRINT_LETTER_SPACING = -0.16;

export interface EditorialInputBlock {
  kind: 'heading' | 'para';
  text: string;
}

export interface SlotSpec {
  w: number;
  h: number;
  xScale?: number;
}

export interface ComposedSlotLine {
  text: string;
  indent: number;
  letterSpacingPx: number;
  isLast: boolean;
  isHeading?: boolean;
}

export interface ComposedArticlePlan {
  slots: ComposedSlotLine[][];
  fontSize: number;
  lineHeight: number;
  complete: boolean;
  totalLines: number;
}

const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new (Intl as any).Segmenter('zh-CN', { granularity: 'grapheme' })
    : null;

export function countGraphemes(text: string): number {
  if (!text) return 0;
  if (graphemeSegmenter) {
    let n = 0;
    for (const _ of graphemeSegmenter.segment(text)) n++;
    return n;
  }
  return Array.from(text).length;
}

const preparedSlotCache = new Map<string, PreparedTextWithSegments>();
const MAX_CACHE = 1200;

function getPreparedText(
  text: string,
  fontSize: number,
  weight = 500,
  letterSpacing = NEWSPRINT_LETTER_SPACING,
): PreparedTextWithSegments {
  const key = `${weight}|${fontSize}|${letterSpacing}|${text}`;
  const hit = preparedSlotCache.get(key);
  if (hit) return hit;
  if (preparedSlotCache.size >= MAX_CACHE) {
    const first = preparedSlotCache.keys().next().value;
    if (first) preparedSlotCache.delete(first);
  }
  const p = prepareWithSegments(text, `${weight} ${fontSize}px ${NEWSPRINT_COPY_FONT}`, {
    letterSpacing,
  });
  preparedSlotCache.set(key, p);
  return p;
}

interface PreparedBlockItem {
  kind: 'heading' | 'para';
  prepared: PreparedTextWithSegments;
}

function planBlocksAcrossSlots(
  blocks: PreparedBlockItem[],
  slots: SlotSpec[],
  fontSize: number,
  lineHeight: number,
  slotLineCaps?: number[],
): ComposedArticlePlan {
  let blockIdx = 0;
  let cursor: LayoutCursor | undefined = undefined;
  let isFirstLine = true;
  let totalLines = 0;

  const slotLines: ComposedSlotLine[][] = slots.map((slot, slotIdx) => {
    const lines: ComposedSlotLine[] = [];
    const xScale = slot.xScale ?? NEWSPRINT_X_SCALE;
    const innerWidth = slot.w / xScale;
    const maxCap = Math.max(1, Math.floor((slot.h + 0.01) / lineHeight));
    const capacity = slotLineCaps ? Math.min(maxCap, Math.max(1, slotLineCaps[slotIdx] ?? maxCap)) : maxCap;

    while (lines.length < capacity && blockIdx < blocks.length) {
      const current = blocks[blockIdx];

      // Prevent widow subheading at the very last line of a non-final slot
      if (
        current.kind === 'heading' &&
        isFirstLine &&
        lines.length >= capacity - 1 &&
        slotIdx < slots.length - 1
      ) {
        break;
      }

      if (current.kind === 'heading') {
        const availWidth = Math.max(40, innerWidth - 1);
        const line = layoutNextLine(current.prepared, availWidth, cursor);
        if (!line) {
          blockIdx++;
          cursor = undefined;
          isFirstLine = true;
          continue;
        }
        if (
          cursor &&
          line.end.segmentIndex === cursor.segmentIndex &&
          line.end.graphemeIndex === cursor.graphemeIndex
        ) {
          blockIdx++;
          cursor = undefined;
          isFirstLine = true;
          continue;
        }
        const nextPeek = layoutNextLine(current.prepared, availWidth, line.end);
        const isLast = nextPeek === null;
        lines.push({
          text: line.text.trimEnd(),
          indent: 0,
          letterSpacingPx: -0.1,
          isLast: true,
          isHeading: true,
        });
        totalLines++;
        if (isLast) {
          blockIdx++;
          cursor = undefined;
          isFirstLine = true;
        } else {
          cursor = line.end;
          isFirstLine = false;
        }
        continue;
      }

      const indent = isFirstLine ? fontSize * 2 : 0;
      const availWidth = Math.max(40, innerWidth - indent - 0.7);
      const line = layoutNextLine(current.prepared, availWidth, cursor);
      if (!line) {
        blockIdx++;
        cursor = undefined;
        isFirstLine = true;
        continue;
      }
      if (
        cursor &&
        line.end.segmentIndex === cursor.segmentIndex &&
        line.end.graphemeIndex === cursor.graphemeIndex
      ) {
        blockIdx++;
        cursor = undefined;
        isFirstLine = true;
        continue;
      }

      const nextPeek = layoutNextLine(current.prepared, innerWidth - 0.7, line.end);
      const isLast = nextPeek === null;
      const cleanText = line.text.trimEnd();
      const gaps = Math.max(1, countGraphemes(cleanText) - 1);
      const rawExtra = (innerWidth - indent - line.width - 0.8) / gaps;
      const isTooShort = line.width < availWidth * 0.66;
      const maxExtra = gaps <= 5 ? 1.1 : 2.7;
      const extra = isLast || isTooShort ? 0 : Math.max(0, Math.min(maxExtra, rawExtra));

      lines.push({
        text: cleanText,
        indent,
        letterSpacingPx: Math.round((NEWSPRINT_LETTER_SPACING + extra) * 1000) / 1000,
        isLast,
        isHeading: false,
      });
      totalLines++;

      if (isLast) {
        blockIdx++;
        cursor = undefined;
        isFirstLine = true;
      } else {
        cursor = line.end;
        isFirstLine = false;
      }
    }

    return lines;
  });

  return {
    slots: slotLines,
    fontSize,
    lineHeight,
    complete: blockIdx === blocks.length,
    totalLines,
  };
}

function buildPreparedBlocks(
  input: Array<string | EditorialInputBlock>,
  fontSize: number,
): PreparedBlockItem[] {
  const out: PreparedBlockItem[] = [];
  for (const item of input) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) {
        out.push({ kind: 'para', prepared: getPreparedText(text, fontSize, 500) });
      }
    } else {
      const text = item.text.trim();
      if (text) {
        out.push({
          kind: item.kind,
          prepared: getPreparedText(
            text,
            fontSize,
            item.kind === 'heading' ? 750 : 500,
            item.kind === 'heading' ? -0.1 : NEWSPRINT_LETTER_SPACING,
          ),
        });
      }
    }
  }
  return out;
}

function computeBalancedCaps(slots: SlotSpec[], totalLines: number, lineHeight: number): number[] {
  const maxCaps = slots.map((s) => Math.max(1, Math.floor((s.h + 0.01) / lineHeight)));
  const sumCap = maxCaps.reduce((a, b) => a + b, 0);
  if (totalLines >= sumCap || slots.length <= 1) return maxCaps;

  const ratio = totalLines / sumCap;
  const caps = maxCaps.map((c) => Math.min(c, Math.max(1, Math.round(c * ratio))));

  // Ensure total budget covers all lines with +1 slack per slot for widow/indent shifts
  let allocated = caps.reduce((a, b) => a + b, 0);
  const targetTotal = Math.min(sumCap, totalLines + Math.min(2, slots.length - 1));
  while (allocated < targetTotal) {
    let bestIdx = -1;
    let bestSlack = -1;
    for (let i = 0; i < caps.length; i++) {
      const slack = maxCaps[i] - caps[i];
      if (slack > 0 && maxCaps[i] / (caps[i] + 1) > bestSlack) {
        bestSlack = maxCaps[i] / (caps[i] + 1);
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    caps[bestIdx]++;
    allocated++;
  }
  return caps;
}

export interface ComposeOptions {
  maxSizeTenth?: number;
  minSizeTenth?: number;
  lineHeight?: number;
  /** Balance shorter articles proportionally across slots so no right columns sit completely empty */
  balance?: boolean;
  /** Gently enlarge font/leading up to 14.6px when an article fills < 58% of slot capacity */
  allowUpscale?: boolean;
}

/**
 * Composes an article across fixed CSS Grid slots using `@chenglou/pretext` 1.0.0:
 * - Dense broadsheet articles stay at exact 13.1px / 15.45px (matching classic Chinese print density).
 * - Extra-long articles step down smoothly to 11.4px, truncating gracefully with `…` if still over capacity.
 * - Shorter real-world AI articles can proportionally balance across slots (and gently upscale up to 14.6px)
 *   so the fixed 1408×1056 broadsheet never has awkward empty right columns.
 */
export function composeArticleIntoSlots(
  input: Array<string | EditorialInputBlock>,
  slots: SlotSpec[],
  options?: ComposeOptions,
): ComposedArticlePlan {
  const hasContent = input.some((x) => (typeof x === 'string' ? x.trim().length > 0 : x.text.trim().length > 0));
  const baseLh = options?.lineHeight ?? NEWSPRINT_LINE_HEIGHT;
  if (!hasContent || slots.length === 0) {
    return {
      slots: slots.map(() => []),
      fontSize: 13.1,
      lineHeight: baseLh,
      complete: true,
      totalLines: 0,
    };
  }

  const maxTenth = options?.maxSizeTenth ?? 131;
  const minTenth = options?.minSizeTenth ?? 114;
  const shouldBalance = options?.balance ?? true;
  const allowUpscale = options?.allowUpscale ?? true;

  // Step 1: Try preferred 13.1px (or maxTenth) first
  const preferredSize = maxTenth / 10;
  const prefBlocks = buildPreparedBlocks(input, preferredSize);
  const prefPlan = planBlocksAcrossSlots(prefBlocks, slots, preferredSize, baseLh);

  if (prefPlan.complete) {
    const sumCap = slots.reduce((acc, s) => acc + Math.max(1, Math.floor((s.h + 0.01) / baseLh)), 0);
    const fillRatio = sumCap > 0 ? prefPlan.totalLines / sumCap : 1;

    let chosenPlan = prefPlan;
    let chosenBlocks = prefBlocks;

    // If article is quite short (< 56% of slot capacity), gently upscale for balanced print density
    if (allowUpscale && fillRatio < 0.56) {
      const upscaleSteps = [
        { fontSize: 13.8, lineHeight: 16.8 },
        { fontSize: 14.4, lineHeight: 18.0 },
        { fontSize: 14.8, lineHeight: 19.0 },
      ];
      for (const step of upscaleSteps) {
        const upBlocks = buildPreparedBlocks(input, step.fontSize);
        const upPlan = planBlocksAcrossSlots(upBlocks, slots, step.fontSize, step.lineHeight);
        const upCap = slots.reduce(
          (acc, s) => acc + Math.max(1, Math.floor((s.h + 0.01) / step.lineHeight)),
          0,
        );
        if (upPlan.complete && upPlan.totalLines <= upCap * 0.94) {
          chosenPlan = upPlan;
          chosenBlocks = upBlocks;
          if (upPlan.totalLines >= upCap * 0.62) break;
        } else {
          break;
        }
      }
    }

    // Balance lines proportionally across slots whenever the last slot would otherwise be empty or sparse
    if (shouldBalance && slots.length > 1) {
      const lastSlotLines = chosenPlan.slots[chosenPlan.slots.length - 1]?.length ?? 0;
      const sumChosenCap = slots.reduce(
        (acc, s) => acc + Math.max(1, Math.floor((s.h + 0.01) / chosenPlan.lineHeight)),
        0,
      );
      if (lastSlotLines === 0 || chosenPlan.totalLines < sumChosenCap * 0.85) {
        const caps = computeBalancedCaps(slots, chosenPlan.totalLines, chosenPlan.lineHeight);
        const balanced = planBlocksAcrossSlots(
          chosenBlocks,
          slots,
          chosenPlan.fontSize,
          chosenPlan.lineHeight,
          caps,
        );
        if (balanced.complete) {
          return balanced;
        }
      }
    }

    return chosenPlan;
  }

  // Step 2: Dense/long article — step down by 0.1px until it fits completely
  let lastPlan: ComposedArticlePlan = prefPlan;
  for (let tenth = maxTenth - 1; tenth >= minTenth; tenth--) {
    const size = tenth / 10;
    const blocks = buildPreparedBlocks(input, size);
    const plan = planBlocksAcrossSlots(blocks, slots, size, baseLh);
    lastPlan = plan;
    if (plan.complete) {
      return plan;
    }
  }

  // Step 3: Exceeds slot capacity even at min font size -> cleanly mark continuation on last rendered line
  if (!lastPlan.complete) {
    for (let si = lastPlan.slots.length - 1; si >= 0; si--) {
      const lines = lastPlan.slots[si];
      if (lines.length > 0) {
        const tail = lines[lines.length - 1];
        const trimmed = tail.text.replace(/[，。；：、,.!?\s]+$/u, '');
        tail.text = trimmed.length > 2 ? trimmed.slice(0, -1) + '…' : trimmed + '…';
        tail.isLast = true;
        tail.letterSpacingPx = NEWSPRINT_LETTER_SPACING;
        break;
      }
    }
  }
  return lastPlan;
}

export interface FittedHeadline {
  fontSize: number;
  lineCount: number;
}

/**
 * Fits a broadsheet headline into exact pixel width via Pretext zero-reflow measurement.
 */
export function fitSingleLineTitle(
  text: string,
  maxWidth: number,
  fontFamily: string,
  weight: number,
  candidatesPx: number[],
  letterSpacing = -0.6,
): FittedHeadline {
  const fallback = { fontSize: candidatesPx[candidatesPx.length - 1] ?? 24, lineCount: 1 };
  if (!text || maxWidth <= 60) return { fontSize: candidatesPx[0] ?? 28, lineCount: 1 };

  for (const size of candidatesPx) {
    try {
      const prep = prepare(text, `${weight} ${size}px ${fontFamily}`, { letterSpacing });
      const res = layout(prep, maxWidth, size * 1.2);
      if (res.lineCount <= 1) {
        return { fontSize: size, lineCount: 1 };
      }
    } catch {
      return { fontSize: size, lineCount: 1 };
    }
  }

  // Didn't fit on 1 line even at smallest candidate: report actual lineCount at smallest size
  try {
    const minSize = fallback.fontSize;
    const prep = prepare(text, `${weight} ${minSize}px ${fontFamily}`, { letterSpacing });
    const res = layout(prep, maxWidth, minSize * 1.2);
    return { fontSize: minSize, lineCount: Math.min(2, Math.max(1, res.lineCount)) };
  } catch {
    return fallback;
  }
}
