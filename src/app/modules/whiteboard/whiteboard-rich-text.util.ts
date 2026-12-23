import {TextColorSpan} from './whiteboard.types';

export interface ColoredTextSegment {
  text: string;
  color: string;
}

export interface NodeTextColorInspection {
  isMixed: boolean;
  singleColor: string;
}

export function normalizeColorValue(color?: string | null): string {
  if (!color) return '';
  const trimmed = color.trim().toLowerCase();
  if (trimmed === 'transparent' || trimmed === 'none') return 'transparent';
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/.exec(trimmed);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (a <= 0.001) return 'transparent';
    if (a >= 0.999) {
      const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
      return `#${hex(r)}${hex(g)}${hex(b)}`;
    }
  }
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return trimmed;
}

export function colorsEqual(a?: string | null, b?: string | null): boolean {
  return normalizeColorValue(a) === normalizeColorValue(b);
}

export function parseCssColorRgb(color?: string | null): [number, number, number] | null {
  if (!color) return null;
  const norm = normalizeColorValue(color);
  if (!norm || norm === 'transparent') return null;
  const hexMatch = /^#([0-9a-f]{6})$/.exec(norm);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(norm);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  const bareTriplet = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$/.exec(color);
  if (bareTriplet) {
    return [Number(bareTriplet[1]), Number(bareTriplet[2]), Number(bareTriplet[3])];
  }
  return null;
}

export function relativeLuminance(rgb: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

export function contrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Clamps, deduplicates, merges adjacent spans with identical color,
 * and strips spans matching `baseColor`.
 */
export function normalizeTextSpans(
  text: string,
  spans?: TextColorSpan[] | null,
  baseColor?: string,
): TextColorSpan[] {
  const len = text.length;
  if (!len || !Array.isArray(spans) || spans.length === 0) return [];
  const normBase = normalizeColorValue(baseColor);

  // Per-character color map (nodes hold short/medium text; cap huge pastes cleanly)
  if (len <= 20000) {
    const charColors: (string | null)[] = new Array(len).fill(null);
    for (const sp of spans) {
      if (!sp || !sp.color) continue;
      const s = Math.max(0, Math.min(len, Math.floor(sp.start)));
      const e = Math.max(0, Math.min(len, Math.floor(sp.end)));
      if (e <= s) continue;
      const val = normalizeColorValue(sp.color) === normBase ? null : sp.color;
      for (let i = s; i < e; i++) charColors[i] = val;
    }
    const result: TextColorSpan[] = [];
    let i = 0;
    while (i < len) {
      const c = charColors[i];
      if (!c) {
        i++;
        continue;
      }
      const normC = normalizeColorValue(c);
      let j = i + 1;
      while (j < len && charColors[j] && normalizeColorValue(charColors[j]) === normC) {
        j++;
      }
      result.push({start: i, end: j, color: c});
      i = j;
    }
    return result;
  }

  return spans
    .filter((sp) => sp && sp.color && sp.end > sp.start)
    .map((sp) => ({
      start: Math.max(0, Math.min(len, Math.floor(sp.start))),
      end: Math.max(0, Math.min(len, Math.floor(sp.end))),
      color: sp.color,
    }))
    .filter((sp) => sp.end > sp.start && normalizeColorValue(sp.color) !== normBase)
    .sort((a, b) => a.start - b.start);
}

/**
 * Applies `newColor` to character range `[start, end)` and checks whether
 * all non-whitespace characters now share one uniform color.
 */
export function applyColorToRange(
  text: string,
  spans: TextColorSpan[] | undefined,
  baseColor: string,
  start: number,
  end: number,
  newColor: string,
): {baseColor: string; textSpans: TextColorSpan[]} {
  const len = text.length;
  const s = Math.max(0, Math.min(len, Math.floor(start)));
  const e = Math.max(0, Math.min(len, Math.floor(end)));
  if (e <= s) {
    return {baseColor, textSpans: normalizeTextSpans(text, spans, baseColor)};
  }

  const combined: TextColorSpan[] = [
    ...normalizeTextSpans(text, spans, baseColor),
    {start: s, end: e, color: newColor},
  ];
  const nextSpans = normalizeTextSpans(text, combined, baseColor);
  const inspected = inspectNodeTextColors(text, nextSpans, baseColor);
  if (!inspected.isMixed && colorsEqual(inspected.singleColor, newColor)) {
    return {baseColor: newColor, textSpans: []};
  }
  return {baseColor, textSpans: nextSpans};
}

export function buildTextSegments(
  text: string,
  spans: TextColorSpan[] | undefined,
  baseColor: string,
): ColoredTextSegment[] {
  if (!text) return [];
  const clean = normalizeTextSpans(text, spans, baseColor);
  if (!clean.length) return [{text, color: baseColor}];
  const segs: ColoredTextSegment[] = [];
  let cursor = 0;
  for (const sp of clean) {
    if (sp.start > cursor) {
      segs.push({text: text.slice(cursor, sp.start), color: baseColor});
    }
    segs.push({text: text.slice(sp.start, sp.end), color: sp.color});
    cursor = sp.end;
  }
  if (cursor < text.length) {
    segs.push({text: text.slice(cursor), color: baseColor});
  }
  return segs;
}

export function inspectRangeTextColors(
  text: string,
  spans: TextColorSpan[] | undefined,
  baseColor: string,
  rangeStart: number,
  rangeEnd: number,
): NodeTextColorInspection {
  const len = text.length;
  const s = Math.max(0, Math.min(len, Math.floor(rangeStart)));
  const e = Math.max(0, Math.min(len, Math.floor(rangeEnd)));
  if (!len || e <= s) {
    return {isMixed: false, singleColor: baseColor};
  }
  const segs = buildTextSegments(text, spans, baseColor);
  let pos = 0;
  let firstColor: string | null = null;
  let firstNorm: string | null = null;

  for (const seg of segs) {
    const segStart = pos;
    const segEnd = pos + seg.text.length;
    pos = segEnd;
    if (segEnd <= s || segStart >= e) continue;
    const slice = seg.text.slice(Math.max(0, s - segStart), Math.min(seg.text.length, e - segStart));
    if (!/\S/.test(slice)) continue;
    const norm = normalizeColorValue(seg.color);
    if (firstNorm === null) {
      firstNorm = norm;
      firstColor = seg.color;
    } else if (norm !== firstNorm) {
      return {isMixed: true, singleColor: baseColor};
    }
  }
  return {isMixed: false, singleColor: firstColor || baseColor};
}

export function inspectNodeTextColors(
  text: string,
  spans: TextColorSpan[] | undefined,
  baseColor: string,
): NodeTextColorInspection {
  return inspectRangeTextColors(text, spans, baseColor, 0, text.length);
}

/**
 * Serializes a contenteditable DOM subtree into plain text + normalized color spans.
 */
export function serializeRichTextDom(
  root: HTMLElement,
  baseColor: string,
): {text: string; textSpans: TextColorSpan[]} {
  let text = '';
  const rawSpans: TextColorSpan[] = [];
  const normBase = normalizeColorValue(baseColor);

  const walk = (node: Node, inheritedColor: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = (node.nodeValue || '').replace(/\u200B/g, '');
      if (!raw) return;
      const start = text.length;
      text += raw;
      if (inheritedColor && normalizeColorValue(inheritedColor) !== normBase) {
        rawSpans.push({start, end: text.length, color: inheritedColor});
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.dataset['sentinel'] === '1') return;

    const tag = el.tagName;
    if (tag === 'BR') {
      text += '\n';
      return;
    }

    const isBlock = (tag === 'DIV' || tag === 'P') && el !== root;
    if (isBlock && text.length > 0 && !text.endsWith('\n')) {
      text += '\n';
    }

    const ownColor = el.dataset['c'] || el.style?.color || inheritedColor;
    const beforeLen = text.length;
    for (const child of Array.from(el.childNodes)) {
      walk(child, ownColor);
    }
    // Empty block element (e.g. <div><br></div> where <br> was skipped or empty <div></div>)
    if (isBlock && text.length === beforeLen && el.childNodes.length === 0) {
      text += '\n';
    }
  };

  walk(root, baseColor);
  const textSpans = normalizeTextSpans(text, rawSpans, baseColor);
  return {text, textSpans};
}

/**
 * Computes the character offset inside `root` matching the same text mapping as `serializeRichTextDom`.
 */
function nodeOffsetToCharOffset(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  let offset = 0;
  let found = false;

  const walk = (node: Node) => {
    if (found) return;
    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        const raw = (node.nodeValue || '').slice(0, targetOffset).replace(/\u200B/g, '');
        offset += raw.length;
        found = true;
        return;
      }
      // Element node: walk first `targetOffset` children
      const kids = Array.from(node.childNodes);
      for (let i = 0; i < Math.min(targetOffset, kids.length); i++) {
        walk(kids[i]);
        if (found) return;
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      offset += (node.nodeValue || '').replace(/\u200B/g, '').length;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.dataset['sentinel'] === '1') return;
    const tag = el.tagName;
    if (tag === 'BR') {
      offset += 1;
      return;
    }
    const isBlock = (tag === 'DIV' || tag === 'P') && el !== root;
    if (isBlock && offset > 0) {
      offset += 1;
    }
    for (const child of Array.from(el.childNodes)) {
      walk(child);
      if (found) return;
    }
  };

  walk(root);
  return offset;
}

export function getSelectionCharRange(root: HTMLElement): {start: number; end: number} | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }
  const a = nodeOffsetToCharOffset(root, range.startContainer, range.startOffset);
  const b = nodeOffsetToCharOffset(root, range.endContainer, range.endOffset);
  return {start: Math.min(a, b), end: Math.max(a, b)};
}

function charOffsetToDomPoint(root: HTMLElement, target: number): {node: Node; offset: number} {
  let remaining = Math.max(0, target);
  let lastText: Text | null = null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cur = walker.nextNode() as Text | null;
  while (cur) {
    lastText = cur;
    const len = cur.nodeValue?.length ?? 0;
    if (remaining <= len) {
      return {node: cur, offset: remaining};
    }
    remaining -= len;
    cur = walker.nextNode() as Text | null;
  }

  if (lastText) {
    return {node: lastText, offset: lastText.nodeValue?.length ?? 0};
  }
  return {node: root, offset: 0};
}

export function setSelectionCharRange(root: HTMLElement, start: number, end: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const s = charOffsetToDomPoint(root, Math.min(start, end));
  const e = charOffsetToDomPoint(root, Math.max(start, end));
  const range = document.createRange();
  range.setStart(s.node, s.offset);
  range.setEnd(e.node, e.offset);
  sel.removeAllRanges();
  sel.addRange(range);
}
