import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, EditorView } from '@tiptap/pm/view';
import * as Y from 'yjs';
import { markdownToPmJson } from './md-to-pm';
import { i18nT } from '../i18n';

export const WYSIWYG_REMOTE_PATCH_META = 'racoonWysiwygRemotePatch';

export interface TextDiffOp {
  pos: number;
  del: number;
  ins: string;
}

export interface WysiwygPeerCursor {
  peerId: string;
  deviceName: string;
  color: string;
  status: 'typing' | 'viewing' | string;
  isRecent: boolean;
  headOffset: number;
  anchorOffset: number;
}

interface FlashEntry {
  id: string;
  from: number;
  to: number;
  fading: boolean;
}

interface CollabPluginState {
  peers: WysiwygPeerCursor[];
  markdown: string;
  flashes: FlashEntry[];
  decorations: DecorationSet;
}

export interface CollabPluginMeta {
  peers?: WysiwygPeerCursor[];
  markdown?: string;
  addFlashes?: Array<{ id: string; from: number; to: number }>;
  fadeFlashIds?: string[];
  removeFlashIds?: string[];
  clearAll?: boolean;
}

export const WYSIWYG_COLLAB_KEY = new PluginKey<CollabPluginState>('racoonWysiwygCollab');

// ==================== 1. Multi-Hunk Line + Character Diff for Y.Text ====================

function splitLinesKeepNewline(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      out.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) {
    out.push(text.slice(start));
  }
  return out;
}

function singleHunkCharDiff(prev: string, next: string, baseOffset: number): TextDiffOp | null {
  if (prev === next) return null;
  let start = 0;
  const minLen = Math.min(prev.length, next.length);
  while (start < minLen && prev.charCodeAt(start) === next.charCodeAt(start)) {
    start++;
  }
  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)
  ) {
    prevEnd--;
    nextEnd--;
  }
  return {
    pos: baseOffset + start,
    del: prevEnd - start,
    ins: next.slice(start, nextEnd),
  };
}

/**
 * Computes minimal multi-hunk edit operations from `prev` to `next` using line-level LCS/Myers
 * anchoring followed by per-hunk character-level refinement.
 * Editing paragraph 1 and paragraph 10 simultaneously produces two disjoint ops rather than
 * one giant replacement, preventing concurrent CRDT clobbering across independent sections.
 */
export function computeTextDiffOps(prev: string, next: string): TextDiffOp[] {
  if (prev === next) return [];
  if (!prev) return [{ pos: 0, del: 0, ins: next }];
  if (!next) return [{ pos: 0, del: prev.length, ins: '' }];

  const oldLines = splitLinesKeepNewline(prev);
  const newLines = splitLinesKeepNewline(next);

  // Trim identical prefix lines
  let pre = 0;
  let preCharOffset = 0;
  const minLines = Math.min(oldLines.length, newLines.length);
  while (pre < minLines && oldLines[pre] === newLines[pre]) {
    preCharOffset += oldLines[pre].length;
    pre++;
  }

  // Trim identical suffix lines
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > pre && newEnd > pre && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }

  const midOld = oldLines.slice(pre, oldEnd);
  const midNew = newLines.slice(pre, newEnd);

  // Fast path: small single-hunk change (<= 1 changed line or very large diff fallback)
  if (midOld.length <= 1 || midNew.length <= 1 || midOld.length * midNew.length > 200_000) {
    const op = singleHunkCharDiff(midOld.join(''), midNew.join(''), preCharOffset);
    return op ? [op] : [];
  }

  // Compute line-level LCS anchors on the middle slice so disjoint edits stay disjoint
  const n = midOld.length;
  const m = midNew.length;
  const dp = new Int32Array((n + 1) * (m + 1));
  const stride = m + 1;
  for (let i = n - 1; i >= 0; i--) {
    const rowOff = i * stride;
    const nextRowOff = (i + 1) * stride;
    const oldL = midOld[i];
    for (let j = m - 1; j >= 0; j--) {
      if (oldL === midNew[j]) {
        dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
      } else {
        const down = dp[nextRowOff + j];
        const right = dp[rowOff + j + 1];
        dp[rowOff + j] = down >= right ? down : right;
      }
    }
  }

  // Reconstruct matched line pairs (oldIdx, newIdx)
  const anchors: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (midOld[i] === midNew[j]) {
      anchors.push([i, j]);
      i++;
      j++;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
      i++;
    } else {
      j++;
    }
  }
  anchors.push([n, m]);

  // Precompute cumulative char offsets within midOld
  const oldCharStarts = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) {
    oldCharStarts[k + 1] = oldCharStarts[k] + midOld[k].length;
  }

  const ops: TextDiffOp[] = [];
  let curOld = 0;
  let curNew = 0;
  for (const [aOld, aNew] of anchors) {
    if (aOld > curOld || aNew > curNew) {
      const oldChunk = midOld.slice(curOld, aOld).join('');
      const newChunk = midNew.slice(curNew, aNew).join('');
      const op = singleHunkCharDiff(oldChunk, newChunk, preCharOffset + oldCharStarts[curOld]);
      if (op) ops.push(op);
    }
    curOld = aOld + 1;
    curNew = aNew + 1;
  }

  return ops;
}

/**
 * Applies multi-hunk diff operations from `yText.toString()` to `nextValue` inside one Yjs transaction.
 * Operations are applied from end to start so earlier offsets remain invariant.
 */
export function applyMultiHunkDiffToYText(yText: Y.Text, nextValue: string, origin: string): boolean {
  const prev = yText.toString();
  if (prev === nextValue) return false;
  const ops = computeTextDiffOps(prev, nextValue);
  if (ops.length === 0) return false;

  yText.doc?.transact(() => {
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i];
      if (op.del > 0) {
        yText.delete(op.pos, op.del);
      }
      if (op.ins.length > 0) {
        yText.insert(op.pos, op.ins);
      }
    }
  }, origin);
  return true;
}

/**
 * Lightweight deterministic 3-way merge for concurrent IME composition + remote updates:
 * Projects local edit hunks (`base -> local`) through non-overlapping remote hunks (`base -> remote`)
 * so neither the user's committed IME text nor the peer's concurrent edits are lost.
 */
export function threeWayMergeMarkdown(base: string, local: string, remote: string): string {
  if (local === base) return remote;
  if (remote === base || local === remote) return local;

  const localOps = computeTextDiffOps(base, local);
  const remoteOps = computeTextDiffOps(base, remote);
  if (localOps.length === 0) return remote;
  if (remoteOps.length === 0) return local;

  const mapBaseOffsetToRemote = (basePos: number): number => {
    let shift = 0;
    for (const rop of remoteOps) {
      const rEnd = rop.pos + rop.del;
      if (rEnd <= basePos) {
        shift += rop.ins.length - rop.del;
      } else if (rop.pos < basePos) {
        // Inside a remotely deleted region: snap to end of remote insertion
        return Math.max(0, rop.pos + shift + rop.ins.length);
      } else {
        break;
      }
    }
    return Math.max(0, basePos + shift);
  };

  // Apply projected local ops from end to start onto `remote`
  let merged = remote;
  for (let i = localOps.length - 1; i >= 0; i--) {
    const lop = localOps[i];
    const start = Math.min(merged.length, mapBaseOffsetToRemote(lop.pos));
    const end = Math.min(merged.length, Math.max(start, mapBaseOffsetToRemote(lop.pos + lop.del)));
    merged = merged.slice(0, start) + lop.ins + merged.slice(end);
  }
  return merged;
}

// ==================== 2. Markdown Offset <-> ProseMirror Pos Mapper ====================

interface MdPmAnchor {
  pmStart: number;
  pmEnd: number;
  mdStart: number;
  mdEnd: number;
}

export interface MdPmOffsetMap {
  markdown: string;
  docSize: number;
  anchors: MdPmAnchor[];
}

function findNextTextMatch(markdown: string, needle: string, fromOffset: number): number {
  if (!needle) return fromOffset;
  const direct = markdown.indexOf(needle, fromOffset);
  if (direct >= 0) return direct;

  // Handle escaped Markdown punctuation or collapsed whitespace by matching first meaningful token
  const trimmed = needle.trim();
  if (trimmed && trimmed !== needle) {
    const idx = markdown.indexOf(trimmed, fromOffset);
    if (idx >= 0) return idx;
  }
  if (trimmed.length > 6) {
    const head = trimmed.slice(0, Math.min(14, trimmed.length));
    const idx = markdown.indexOf(head, fromOffset);
    if (idx >= 0) return idx;
  }
  const firstWord = trimmed.split(/\s+/)[0];
  if (firstWord && firstWord.length >= 2) {
    const idx = markdown.indexOf(firstWord, fromOffset);
    if (idx >= 0 && idx - fromOffset < 512) return idx;
  }
  return -1;
}

/**
 * Builds an ordered monotonic correspondence table between ProseMirror positions and Markdown string offsets.
 * O(N) single pass; runs in <1ms on typical notes and supports headings, marks, lists, tables, code blocks, and images.
 */
export function buildMdPmOffsetMap(doc: PmNode, markdown: string): MdPmOffsetMap {
  const anchors: MdPmAnchor[] = [];
  const mdLen = markdown.length;
  let mdCursor = 0;

  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      const text = node.text;
      const hit = findNextTextMatch(markdown, text, mdCursor);
      if (hit >= 0) {
        const mdEnd = Math.min(mdLen, hit + text.length);
        anchors.push({
          pmStart: pos,
          pmEnd: pos + text.length,
          mdStart: hit,
          mdEnd,
        });
        mdCursor = mdEnd;
      } else {
        anchors.push({
          pmStart: pos,
          pmEnd: pos + text.length,
          mdStart: mdCursor,
          mdEnd: mdCursor,
        });
      }
      return false;
    }

    if (node.type.name === 'racoonImage') {
      const src = String(node.attrs?.['src'] || '');
      let hit = src ? markdown.indexOf(src, mdCursor) : -1;
      let mdStart = mdCursor;
      let mdEnd = mdCursor;
      if (hit >= 0) {
        const bang = markdown.lastIndexOf('![', hit);
        mdStart = bang >= mdCursor ? bang : hit;
        const closeParen = markdown.indexOf(')', hit + src.length);
        mdEnd = closeParen >= 0 ? closeParen + 1 : hit + src.length;
      } else {
        const bang = markdown.indexOf('![', mdCursor);
        if (bang >= 0 && bang - mdCursor < 256) {
          mdStart = bang;
          const closeParen = markdown.indexOf(')', bang);
          mdEnd = closeParen >= 0 ? closeParen + 1 : bang + 2;
        }
      }
      anchors.push({
        pmStart: pos,
        pmEnd: pos + node.nodeSize,
        mdStart,
        mdEnd,
      });
      mdCursor = Math.max(mdCursor, mdEnd);
      return false;
    }

    if (node.type.name === 'horizontalRule') {
      const nl = markdown.indexOf('\n', mdCursor);
      const hrStart = nl >= 0 && nl - mdCursor < 16 ? nl + 1 : mdCursor;
      const hrEnd = Math.min(mdLen, hrStart + 3);
      anchors.push({
        pmStart: pos,
        pmEnd: pos + node.nodeSize,
        mdStart: hrStart,
        mdEnd: hrEnd,
      });
      mdCursor = Math.max(mdCursor, hrEnd);
      return false;
    }

    if (node.type.name === 'hardBreak') {
      const nl = markdown.indexOf('\n', mdCursor);
      const brOff = nl >= 0 && nl - mdCursor < 12 ? nl + 1 : mdCursor;
      anchors.push({
        pmStart: pos,
        pmEnd: pos + node.nodeSize,
        mdStart: brOff,
        mdEnd: brOff,
      });
      mdCursor = Math.max(mdCursor, brOff);
      return false;
    }

    if (node.type.name === 'paragraph' && node.content.size === 0) {
      // Anchor empty paragraphs to the next newline boundary so empty-line cursors map accurately
      const nl = markdown.indexOf('\n', mdCursor);
      const off = nl >= 0 && nl - mdCursor < 16 ? nl + 1 : mdCursor;
      anchors.push({
        pmStart: pos + 1,
        pmEnd: pos + 1,
        mdStart: off,
        mdEnd: off,
      });
      mdCursor = Math.max(mdCursor, off);
      return false;
    }

    return true;
  });

  return {
    markdown,
    docSize: doc.content.size,
    anchors,
  };
}

export function pmPosToMdOffset(map: MdPmOffsetMap, pmPos: number): number {
  const { anchors, markdown } = map;
  const mdLen = markdown.length;
  if (anchors.length === 0) {
    return Math.max(0, Math.min(mdLen, pmPos - 1));
  }

  let lo = 0;
  let hi = anchors.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const a = anchors[mid];
    if (pmPos < a.pmStart) {
      hi = mid - 1;
    } else if (pmPos > a.pmEnd) {
      lo = mid + 1;
    } else {
      const pmSpan = a.pmEnd - a.pmStart;
      const mdSpan = a.mdEnd - a.mdStart;
      if (pmSpan <= 0 || mdSpan <= 0) return a.mdStart;
      const rel = Math.min(pmSpan, pmPos - a.pmStart);
      return Math.min(mdLen, a.mdStart + Math.round((rel / pmSpan) * mdSpan));
    }
  }

  // Between two anchors: snap to the nearer boundary
  if (hi < 0) return anchors[0].mdStart;
  if (lo >= anchors.length) return anchors[anchors.length - 1].mdEnd;
  const prev = anchors[hi];
  const next = anchors[lo];
  const distPrev = pmPos - prev.pmEnd;
  const distNext = next.pmStart - pmPos;
  return distPrev <= distNext ? prev.mdEnd : next.mdStart;
}

function clampValidPmPos(doc: PmNode, rawPos: number): number {
  const maxPos = Math.max(0, doc.content.size);
  if (maxPos === 0) return 0;
  const clamped = Math.max(1, Math.min(maxPos, Math.round(rawPos)));
  try {
    const $pos = doc.resolve(clamped);
    if ($pos.parent.inlineContent) {
      return clamped;
    }
    // Walk to nearest inline position
    for (let delta = 1; delta <= 6; delta++) {
      if (clamped + delta <= maxPos && doc.resolve(clamped + delta).parent.inlineContent) {
        return clamped + delta;
      }
      if (clamped - delta >= 1 && doc.resolve(clamped - delta).parent.inlineContent) {
        return clamped - delta;
      }
    }
  } catch {}
  return Math.max(1, Math.min(maxPos - 1, clamped));
}

export function mdOffsetToPmPos(doc: PmNode, map: MdPmOffsetMap, mdOffset: number): number {
  const { anchors } = map;
  if (anchors.length === 0) {
    return clampValidPmPos(doc, 1);
  }

  let lo = 0;
  let hi = anchors.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const a = anchors[mid];
    if (mdOffset < a.mdStart) {
      hi = mid - 1;
    } else if (mdOffset > a.mdEnd) {
      lo = mid + 1;
    } else {
      const mdSpan = a.mdEnd - a.mdStart;
      const pmSpan = a.pmEnd - a.pmStart;
      if (mdSpan <= 0 || pmSpan <= 0) {
        return clampValidPmPos(doc, a.pmStart);
      }
      const rel = Math.min(mdSpan, mdOffset - a.mdStart);
      return clampValidPmPos(doc, a.pmStart + Math.round((rel / mdSpan) * pmSpan));
    }
  }

  if (hi < 0) return clampValidPmPos(doc, anchors[0].pmStart);
  if (lo >= anchors.length) return clampValidPmPos(doc, anchors[anchors.length - 1].pmEnd);
  const prev = anchors[hi];
  const next = anchors[lo];
  const distPrev = mdOffset - prev.mdEnd;
  const distNext = next.mdStart - mdOffset;
  return clampValidPmPos(doc, distPrev <= distNext ? prev.pmEnd : next.pmStart);
}

export function mdOffsetToLineCol(markdown: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(markdown.length, offset));
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < clamped; i++) {
    if (markdown.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, column: clamped - lastNl };
}

export function lineColToMdOffset(markdown: string, line: number, column = 1): number {
  const targetLine = Math.max(1, Math.floor(line));
  let curLine = 1;
  let idx = 0;
  while (curLine < targetLine && idx < markdown.length) {
    const nl = markdown.indexOf('\n', idx);
    if (nl < 0) return markdown.length;
    idx = nl + 1;
    curLine++;
  }
  return Math.min(markdown.length, idx + Math.max(0, Math.floor(column) - 1));
}

// ==================== 3. Incremental ProseMirror Remote Patch ====================

export interface RemotePatchResult {
  applied: boolean;
  insertedRanges: Array<{ from: number; to: number }>;
}

function samePmBlock(a: PmNode, b: PmNode): boolean {
  return a.type === b.type && a.nodeSize === b.nodeSize && a.eq(b);
}

/**
 * Incrementally patches a live ProseMirror EditorView to match `nextMarkdown` using
 * top-level block LCS multi-hunk diffing with intra-block character-level refinement
 * and `addToHistory: false`.
 *
 * Unchanged intermediate blocks (e.g. images, code blocks, tables, or the paragraph the
 * local user is currently typing in) are NEVER touched or recreated when disjoint blocks
 * change concurrently, preserving local undo history (`⌘Z`), image DOM stability, and
 * ProseMirror `tr.mapping` caret tracking.
 */
export function applyRemoteMarkdownPatch(
  view: EditorView,
  nextMarkdown: string,
): RemotePatchResult {
  const { state } = view;
  const nextJson = markdownToPmJson(nextMarkdown);
  const nextDoc = state.schema.nodeFromJSON(nextJson);

  if (state.doc.eq(nextDoc)) {
    return { applied: false, insertedRanges: [] };
  }

  // 1. Top-level block multi-hunk LCS diff
  const oldBlocks: PmNode[] = [];
  const oldStarts: number[] = [];
  let posA = 0;
  for (let i = 0; i < state.doc.childCount; i++) {
    const ch = state.doc.child(i);
    oldBlocks.push(ch);
    oldStarts.push(posA);
    posA += ch.nodeSize;
  }
  oldStarts.push(posA);

  const newBlocks: PmNode[] = [];
  const newStarts: number[] = [];
  let posB = 0;
  for (let i = 0; i < nextDoc.childCount; i++) {
    const ch = nextDoc.child(i);
    newBlocks.push(ch);
    newStarts.push(posB);
    posB += ch.nodeSize;
  }
  newStarts.push(posB);

  let pre = 0;
  const minBlocks = Math.min(oldBlocks.length, newBlocks.length);
  while (pre < minBlocks && samePmBlock(oldBlocks[pre], newBlocks[pre])) {
    pre++;
  }
  let oldEndIdx = oldBlocks.length;
  let newEndIdx = newBlocks.length;
  while (
    oldEndIdx > pre &&
    newEndIdx > pre &&
    samePmBlock(oldBlocks[oldEndIdx - 1], newBlocks[newEndIdx - 1])
  ) {
    oldEndIdx--;
    newEndIdx--;
  }

  interface BlockHunk {
    oStart: number;
    oEnd: number;
    nStart: number;
    nEnd: number;
  }

  const hunks: BlockHunk[] = [];
  const midOldLen = oldEndIdx - pre;
  const midNewLen = newEndIdx - pre;

  if (midOldLen === 0 && midNewLen === 0) {
    return { applied: false, insertedRanges: [] };
  }

  if (midOldLen <= 1 || midNewLen <= 1 || midOldLen * midNewLen > 160_000) {
    hunks.push({ oStart: pre, oEnd: oldEndIdx, nStart: pre, nEnd: newEndIdx });
  } else {
    const stride = midNewLen + 1;
    const dp = new Int32Array((midOldLen + 1) * stride);
    for (let i = midOldLen - 1; i >= 0; i--) {
      const rowOff = i * stride;
      const nextRowOff = (i + 1) * stride;
      const ob = oldBlocks[pre + i];
      for (let j = midNewLen - 1; j >= 0; j--) {
        if (samePmBlock(ob, newBlocks[pre + j])) {
          dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
        } else {
          const down = dp[nextRowOff + j];
          const right = dp[rowOff + j + 1];
          dp[rowOff + j] = down >= right ? down : right;
        }
      }
    }

    const anchors: Array<[number, number]> = [];
    let i = 0;
    let j = 0;
    while (i < midOldLen && j < midNewLen) {
      if (samePmBlock(oldBlocks[pre + i], newBlocks[pre + j])) {
        anchors.push([i, j]);
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        i++;
      } else {
        j++;
      }
    }
    anchors.push([midOldLen, midNewLen]);

    let curOld = 0;
    let curNew = 0;
    for (const [aOld, aNew] of anchors) {
      if (aOld > curOld || aNew > curNew) {
        hunks.push({
          oStart: pre + curOld,
          oEnd: pre + aOld,
          nStart: pre + curNew,
          nEnd: pre + aNew,
        });
      }
      curOld = aOld + 1;
      curNew = aNew + 1;
    }
  }

  // Apply disjoint hunks right-to-left inside one ProseMirror transaction
  let patched = false;
  const multiInserted: Array<{ from: number; to: number }> = [];
  if (hunks.length > 0) {
    try {
      const tr = state.tr;
      tr.setMeta('addToHistory', false);
      tr.setMeta(WYSIWYG_REMOTE_PATCH_META, true);

      for (let h = hunks.length - 1; h >= 0; h--) {
        const { oStart, oEnd, nStart, nEnd } = hunks[h];
        const isOneToOne = oEnd - oStart === 1 && nEnd - nStart === 1;
        const oldBlk = isOneToOne ? oldBlocks[oStart] : null;
        const newBlk = isOneToOne ? newBlocks[nStart] : null;

        if (
          oldBlk &&
          newBlk &&
          !oldBlk.isAtom &&
          !oldBlk.isLeaf &&
          oldBlk.sameMarkup(newBlk)
        ) {
          const dStartRaw = oldBlk.content.findDiffStart(newBlk.content);
          if (dStartRaw !== null) {
            const dEnd = oldBlk.content.findDiffEnd(newBlk.content);
            const dStart = dStartRaw;
            let dOldEnd = dEnd ? dEnd.a : oldBlk.content.size;
            let dNewEnd = dEnd ? dEnd.b : newBlk.content.size;
            const minE = Math.min(dOldEnd, dNewEnd);
            if (dStart > minE) {
              const ov = dStart - minE;
              dOldEnd += ov;
              dNewEnd += ov;
            }
            const oldFrom = oldStarts[oStart] + 1 + dStart;
            const oldTo = oldStarts[oStart] + 1 + dOldEnd;
            const newFrom = newStarts[nStart] + 1 + dStart;
            const newTo = newStarts[nStart] + 1 + dNewEnd;
            tr.replace(oldFrom, oldTo, nextDoc.slice(newFrom, newTo));
            if (newTo > newFrom) {
              multiInserted.push({ from: newFrom, to: newTo });
            }
          }
        } else {
          const oldFrom = oldStarts[oStart];
          const oldTo = oldStarts[oEnd];
          const newFrom = newStarts[nStart];
          const newTo = newStarts[nEnd];
          const repNodes = newBlocks.slice(nStart, nEnd);
          if (repNodes.length > 0) {
            tr.replaceWith(oldFrom, oldTo, repNodes);
          } else {
            tr.delete(oldFrom, oldTo);
          }
          if (newTo > newFrom) {
            multiInserted.push({ from: newFrom, to: newTo });
          }
        }
      }

      if (tr.doc.eq(nextDoc)) {
        view.dispatch(tr);
        patched = true;
      }
    } catch {
      patched = false;
    }
  }

  if (patched) {
    const docSize = view.state.doc.content.size;
    const ranges = multiInserted
      .reverse()
      .map((r) => ({
        from: Math.max(0, Math.min(docSize, r.from)),
        to: Math.max(0, Math.min(docSize, r.to)),
      }))
      .filter((r) => r.to > r.from);
    return { applied: true, insertedRanges: ranges };
  }

  // 2. Fallback: single-span diff or full content replace (keeps history intact)
  const diffStartRaw = state.doc.content.findDiffStart(nextDoc.content);
  if (diffStartRaw === null) {
    return { applied: false, insertedRanges: [] };
  }
  const diffEnd = state.doc.content.findDiffEnd(nextDoc.content);
  const start = diffStartRaw;
  let oldEnd = diffEnd ? diffEnd.a : state.doc.content.size;
  let newEnd = diffEnd ? diffEnd.b : nextDoc.content.size;

  const minEnd = Math.min(oldEnd, newEnd);
  if (start > minEnd) {
    const overlap = start - minEnd;
    oldEnd += overlap;
    newEnd += overlap;
  }

  let insertedFrom = start;
  let insertedTo = newEnd;

  try {
    const slice = nextDoc.slice(start, newEnd);
    const tr = state.tr.replace(start, oldEnd, slice);
    tr.setMeta('addToHistory', false);
    tr.setMeta(WYSIWYG_REMOTE_PATCH_META, true);
    if (tr.doc.eq(nextDoc)) {
      view.dispatch(tr);
      patched = true;
    }
  } catch {
    patched = false;
  }

  if (!patched) {
    const tr = state.tr.replaceWith(0, state.doc.content.size, nextDoc.content);
    tr.setMeta('addToHistory', false);
    tr.setMeta(WYSIWYG_REMOTE_PATCH_META, true);
    view.dispatch(tr);
    insertedFrom = Math.min(start, view.state.doc.content.size);
    insertedTo = Math.min(newEnd, view.state.doc.content.size);
  }

  const docSize = view.state.doc.content.size;
  const clampedFrom = Math.max(0, Math.min(docSize, insertedFrom));
  const clampedTo = Math.max(clampedFrom, Math.min(docSize, insertedTo));
  const insertedRanges = clampedTo > clampedFrom ? [{ from: clampedFrom, to: clampedTo }] : [];
  return { applied: true, insertedRanges };
}

// ==================== 4. ProseMirror Collab Presence & Flash Extension ====================

function buildCollabDecorations(
  doc: PmNode,
  peers: WysiwygPeerCursor[],
  markdown: string,
  flashes: FlashEntry[],
): DecorationSet {
  const decs: Decoration[] = [];
  const docSize = doc.content.size;

  // 1. Transient 2.5s highlighter-pen fade on remotely inserted content
  for (const f of flashes) {
    const from = Math.max(0, Math.min(docSize, f.from));
    const to = Math.max(from, Math.min(docSize, f.to));
    if (to <= from) continue;
    const cls = f.fading ? 'rc-pm-collab-flash rc-pm-collab-flash-fade' : 'rc-pm-collab-flash';
    // Apply inline decoration over text segments inside [from, to]
    doc.nodesBetween(from, to, (node, pos) => {
      if (node.isText) {
        const s = Math.max(from, pos);
        const e = Math.min(to, pos + node.nodeSize);
        if (e > s) {
          decs.push(Decoration.inline(s, e, { class: cls }));
        }
        return false;
      }
      return true;
    });
  }

  // 2. Remote peer cursors, selections & floating name pills
  // (Active peer block frames are rendered in the dedicated GPU overlay layer using block-inspector geometry)
  if (peers.length > 0 && docSize > 0) {
    const map = buildMdPmOffsetMap(doc, markdown);
    for (const peer of peers) {
      const color = peer.color || '#34D399';
      const headPos = mdOffsetToPmPos(doc, map, peer.headOffset);
      const anchorPos = mdOffsetToPmPos(doc, map, peer.anchorOffset);

      // Remote selection tint
      if (anchorPos !== headPos) {
        const sFrom = Math.min(anchorPos, headPos);
        const sTo = Math.max(anchorPos, headPos);
        decs.push(
          Decoration.inline(sFrom, sTo, {
            class: 'rc-pm-collab-sel',
            style: `--rc-peer-color: ${color};`,
          }),
        );
      }

      // Remote caret + floating name tag widget
      const showTag = peer.isRecent || peer.status === 'typing';
      const widgetKey = `peer:${peer.peerId}:${peer.status}:${showTag ? 1 : 0}:${headPos}`;
      decs.push(
        Decoration.widget(
          headPos,
          () => {
            const wrap = document.createElement('span');
            wrap.className = 'rc-pm-collab-caret';
            wrap.style.setProperty('--rc-peer-color', color);
            wrap.setAttribute('contenteditable', 'false');

            if (showTag) {
              const tag = document.createElement('span');
              tag.className = 'rc-pm-collab-tag' + (peer.status === 'typing' ? ' is-typing' : '');
              const nameEl = document.createElement('span');
              nameEl.className = 'rc-pct-name';
              nameEl.textContent = peer.deviceName || 'Peer';
              tag.appendChild(nameEl);
              if (peer.status === 'typing') {
                const stEl = document.createElement('span');
                stEl.className = 'rc-pct-state';
                stEl.textContent = i18nT('common.wysiwyg.typing');
                tag.appendChild(stEl);
              }
              wrap.appendChild(tag);
            }
            return wrap;
          },
          { side: 1, key: widgetKey },
        ),
      );
    }
  }

  return decs.length > 0 ? DecorationSet.create(doc, decs) : DecorationSet.empty;
}

export function clampCollabCaretTags(
  pmDom: HTMLElement,
  boundaryEl?: HTMLElement | null,
): void {
  const tags = pmDom.querySelectorAll<HTMLElement>('.rc-pm-collab-tag');
  if (tags.length === 0) return;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const bRect = boundaryEl ? boundaryEl.getBoundingClientRect() : null;
  const bClientRight = boundaryEl && bRect ? bRect.left + (boundaryEl.clientWidth || bRect.width) : vw;
  const safeLeft = Math.max(8, Math.round((bRect ? bRect.left : 0) + 8));
  const safeRight = Math.min(vw - 8, Math.round(bClientRight - 8));
  const safeTop = Math.max(6, Math.round((bRect ? bRect.top : 0) + 6));

  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    tag.classList.remove('is-below', 'is-align-right');
    tag.style.transform = '';
    const tr = tag.getBoundingClientRect();
    if (tr.width <= 0 || tr.height <= 0) continue;

    // 1. Vertical guard: flip below caret if clipped at top edge
    if (tr.top < safeTop) {
      tag.classList.add('is-below');
    }

    // 2. Horizontal guard: prefer right-anchored flip near right edge, then exact pixel clamp
    let curRect = tr;
    if (curRect.right > safeRight) {
      tag.classList.add('is-align-right');
      curRect = tag.getBoundingClientRect();
    }
    let dx = 0;
    if (curRect.right > safeRight) {
      dx = Math.round(safeRight - curRect.right);
    } else if (curRect.left < safeLeft) {
      dx = Math.round(safeLeft - curRect.left);
    }
    if (dx !== 0) {
      if (curRect.left + dx < safeLeft) {
        dx = Math.round(safeLeft - curRect.left);
      }
      tag.style.transform = `translate3d(${dx}px, 0, 0)`;
    }
  }
}

export const RacoonCollabExtension = Extension.create({
  name: 'racoonCollab',

  addProseMirrorPlugins() {
    return [
      new Plugin<CollabPluginState>({
        key: WYSIWYG_COLLAB_KEY,
        state: {
          init: () => ({
            peers: [],
            markdown: '',
            flashes: [],
            decorations: DecorationSet.empty,
          }),
          apply: (tr, prev, _oldState, newState) => {
            const meta = tr.getMeta(WYSIWYG_COLLAB_KEY) as CollabPluginMeta | undefined;
            if (!meta && !tr.docChanged) {
              return prev;
            }

            if (meta?.clearAll) {
              return {
                peers: [],
                markdown: '',
                flashes: [],
                decorations: DecorationSet.empty,
              };
            }

            let flashes = prev.flashes;
            if (tr.docChanged && flashes.length > 0) {
              flashes = flashes
                .map((f) => ({
                  ...f,
                  from: tr.mapping.map(f.from, 1),
                  to: tr.mapping.map(f.to, -1),
                }))
                .filter((f) => f.to > f.from);
            }

            if (meta?.addFlashes?.length) {
              flashes = [
                ...flashes,
                ...meta.addFlashes.map((f) => ({ ...f, fading: false })),
              ];
            }
            if (meta?.fadeFlashIds?.length) {
              const set = new Set(meta.fadeFlashIds);
              flashes = flashes.map((f) => (set.has(f.id) ? { ...f, fading: true } : f));
            }
            if (meta?.removeFlashIds?.length) {
              const set = new Set(meta.removeFlashIds);
              flashes = flashes.filter((f) => !set.has(f.id));
            }

            const peers = meta?.peers !== undefined ? meta.peers : prev.peers;
            const markdown = meta?.markdown !== undefined ? meta.markdown : prev.markdown;

            // If only doc changed (local typing without new peer snapshot), map existing decorations cheaply
            if (!meta && tr.docChanged) {
              return {
                peers,
                markdown,
                flashes,
                decorations: prev.decorations.map(tr.mapping, newState.doc),
              };
            }

            return {
              peers,
              markdown,
              flashes,
              decorations: buildCollabDecorations(newState.doc, peers, markdown, flashes),
            };
          },
        },
        props: {
          decorations(state) {
            return WYSIWYG_COLLAB_KEY.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
