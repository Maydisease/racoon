import {i18nT, TranslationKey} from '../i18n';

export type LineDiffKind = 'add' | 'del' | 'ctx';

export interface LineDiffRow {
  kind: LineDiffKind;
  text: string;
}

export interface LineDiffResult {
  added: number;
  removed: number;
  lines: LineDiffRow[];
  truncated: boolean;
}

export interface InlineDiffSegment {
  text: string;
  changed: boolean;
}

export type StructuredHunkKind = 'equal' | 'replace' | 'delete' | 'insert';

export type HunkResolution =
  | 'pending'
  | 'left'
  | 'right'
  | 'both_lr'
  | 'both_rl'
  | 'ignored'
  | 'custom';

export interface StructuredDiffHunk {
  id: number;
  changeIndex: number;
  kind: StructuredHunkKind;
  leftStart: number;
  leftLines: string[];
  rightStart: number;
  rightLines: string[];
  leftInline: InlineDiffSegment[][];
  rightInline: InlineDiffSegment[][];
}

export interface StructuredDiffResult {
  hunks: StructuredDiffHunk[];
  totalChanges: number;
  addedLines: number;
  removedLines: number;
  modifiedHunks: number;
  leftTotalLines: number;
  rightTotalLines: number;
}

export interface WhiteboardDiffNodeSummary {
  id: string;
  kindLabel: string;
  label: string;
  detail: string;
}

export interface WhiteboardDiffResult {
  addedNodes: WhiteboardDiffNodeSummary[];
  removedNodes: WhiteboardDiffNodeSummary[];
  changedNodes: WhiteboardDiffNodeSummary[];
  edgeDelta: number;
  strokeDelta: number;
  edgesChanged: boolean;
  strokesChanged: boolean;
  origNodeCount: number;
  copyNodeCount: number;
  origEdgeCount: number;
  copyEdgeCount: number;
  origStrokeCount: number;
  copyStrokeCount: number;
  totalChanges: number;
}

const MAX_DIFF_LINES = 300;
const CONFLICT_TITLE_RE = /[（(](?:冲突副本|衝突副本|Conflict Copy)/i;
const CONFLICT_SUFFIX_RE = /\s*[（(](?:冲突副本|衝突副本|Conflict Copy)[^）)]*[）)]\s*$/i;

const NODE_KIND_LABEL_KEYS: Record<string, TranslationKey> = {
  sticky: 'common.diff.node.sticky',
  text: 'common.diff.node.text',
  shape: 'common.diff.node.shape',
  image: 'common.diff.node.image',
  frame: 'common.diff.node.frame',
  markdown: 'common.diff.node.markdown',
  code: 'common.diff.node.code',
  checklist: 'common.diff.node.checklist',
  link: 'common.diff.node.link',
  note_ref: 'common.diff.node.noteRef',
  file: 'common.diff.node.file',
  map: 'common.diff.node.map',
  table: 'common.diff.node.table',
  timeline: 'common.diff.node.timeline',
  embed: 'common.diff.node.embed',
};

export function isConflictCopyTitle(title: string | null | undefined): boolean {
  return CONFLICT_TITLE_RE.test(String(title || ''));
}

export function stripConflictCopySuffix(title: string | null | undefined): string {
  let s = String(title || '').trim();
  if (!s) return '';
  let prev = '';
  while (s !== prev) {
    prev = s;
    s = s.replace(CONFLICT_SUFFIX_RE, '').trim();
  }
  return s;
}

function normalizeTitleKey(title: string | null | undefined): string {
  const s = String(title || '').trim().toLowerCase();
  if (
    !s ||
    s === '无标题笔记' ||
    s === '未命名笔记' ||
    s === '無標題筆記' ||
    s === '未命名筆記' ||
    s === 'untitled note' ||
    s === 'untitled'
  ) {
    return '__untitled__';
  }
  return s;
}

export function findBestOriginalMatch<T>(
  conflictItem: T,
  candidates: readonly T[],
  options: {
    getTitle: (item: T) => string | null | undefined;
    getId: (item: T) => string | number | undefined;
    getUpdatedAt: (item: T) => number;
    allowPrefixFallback?: boolean;
  },
): T | null {
  const baseTitle = stripConflictCopySuffix(options.getTitle(conflictItem));
  const baseLower = baseTitle.toLowerCase();
  const baseNorm = normalizeTitleKey(baseTitle);
  if (!baseTitle && baseNorm !== '__untitled__') return null;

  const conflictId = options.getId(conflictItem);
  const eligible = candidates.filter((item) => {
    const id = options.getId(item);
    if (conflictId !== undefined && id === conflictId) return false;
    return !isConflictCopyTitle(options.getTitle(item));
  });
  if (!eligible.length) return null;

  const byRecent = (a: T, b: T) => (options.getUpdatedAt(b) || 0) - (options.getUpdatedAt(a) || 0);

  // 1. Exact title match (most recently updated first)
  const exact = eligible
    .filter((item) => String(options.getTitle(item) || '').trim() === baseTitle)
    .sort(byRecent);
  if (exact.length > 0) return exact[0];

  // 2. Case-insensitive or equivalent untitled match ("无标题笔记" <-> "未命名笔记" <-> "")
  const ciExact = eligible
    .filter((item) => normalizeTitleKey(options.getTitle(item)) === baseNorm)
    .sort(byRecent);
  if (ciExact.length > 0) return ciExact[0];

  if (!options.allowPrefixFallback || !baseLower) return null;

  // 3. Best prefix / containment fallback
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const item of eligible) {
    const t = String(options.getTitle(item) || '').trim().toLowerCase();
    if (!t) continue;
    if (t.startsWith(baseLower) || baseLower.startsWith(t)) {
      const lenDiff = Math.abs(t.length - baseLower.length);
      const score = 1000 - lenDiff * 10 + (options.getUpdatedAt(item) || 0) / 1e13;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
  }
  return best;
}

function splitNormalizedLines(text: string | null | undefined): string[] {
  const norm = String(text || '').replace(/\r\n/g, '\n');
  if (norm.length === 0) return [];
  return norm.split('\n');
}

export function computeLineDiff(origText: string, copyText: string): LineDiffResult {
  const rawA = splitNormalizedLines(origText);
  const rawB = splitNormalizedLines(copyText);
  const truncated = rawA.length > MAX_DIFF_LINES || rawB.length > MAX_DIFF_LINES;
  const a = rawA.slice(0, MAX_DIFF_LINES);
  const b = rawB.slice(0, MAX_DIFF_LINES);

  const n = a.length;
  const m = b.length;
  const dp: Int32Array[] = Array.from({length: n + 1}, () => new Int32Array(m + 1));

  for (let i = n - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        row[j] = nextRow[j + 1] + 1;
      } else {
        const down = nextRow[j];
        const right = row[j + 1];
        row[j] = down >= right ? down : right;
      }
    }
  }

  const full: LineDiffRow[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < n && j < m) {
    if (a[i] === b[j]) {
      full.push({kind: 'ctx', text: a[i]});
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      full.push({kind: 'del', text: a[i]});
      removed++;
      i++;
    } else {
      full.push({kind: 'add', text: b[j]});
      added++;
      j++;
    }
  }
  while (i < n) {
    full.push({kind: 'del', text: a[i++]});
    removed++;
  }
  while (j < m) {
    full.push({kind: 'add', text: b[j++]});
    added++;
  }

  // Keep changed lines plus 1 line of surrounding context
  const lines: LineDiffRow[] = [];
  for (let k = 0; k < full.length; k++) {
    const nearChange =
      full[k].kind !== 'ctx' ||
      (k > 0 && full[k - 1].kind !== 'ctx') ||
      (k + 1 < full.length && full[k + 1].kind !== 'ctx');
    if (nearChange) {
      lines.push(full[k]);
    }
  }

  return {added, removed, lines, truncated};
}

function normalizeLineForCompare(line: string, ignoreWhitespace: boolean): string {
  if (!ignoreWhitespace) return line;
  return line.replace(/\s+/g, ' ').trim();
}

function tokenizeInline(line: string): string[] {
  if (!line) return [];
  const tokens = line.match(/[A-Za-z0-9_]+|\s+|[\u4e00-\u9fff]|[^\sA-Za-z0-9_\u4e00-\u9fff]/g);
  return tokens || [line];
}

function mergeInlineSegments(segs: InlineDiffSegment[]): InlineDiffSegment[] {
  const out: InlineDiffSegment[] = [];
  for (const s of segs) {
    if (!s.text) continue;
    const last = out[out.length - 1];
    if (last && last.changed === s.changed) {
      last.text += s.text;
    } else {
      out.push({text: s.text, changed: s.changed});
    }
  }
  return out;
}

export function computeInlineWordDiff(
  leftLine: string,
  rightLine: string,
  ignoreWhitespace = false,
): { left: InlineDiffSegment[]; right: InlineDiffSegment[] } {
  if (leftLine === rightLine) {
    return {
      left: leftLine ? [{text: leftLine, changed: false}] : [],
      right: rightLine ? [{text: rightLine, changed: false}] : [],
    };
  }
  if (!leftLine) {
    return {left: [], right: [{text: rightLine, changed: true}]};
  }
  if (!rightLine) {
    return {left: [{text: leftLine, changed: true}], right: []};
  }

  const a = tokenizeInline(leftLine);
  const b = tokenizeInline(rightLine);

  // Common prefix / suffix fast trim
  let p = 0;
  while (
    p < a.length &&
    p < b.length &&
    (a[p] === b[p] || (ignoreWhitespace && /^\s+$/.test(a[p]) && /^\s+$/.test(b[p])))
  ) {
    p++;
  }
  let s = 0;
  while (
    s < a.length - p &&
    s < b.length - p &&
    (a[a.length - 1 - s] === b[b.length - 1 - s] ||
      (ignoreWhitespace && /^\s+$/.test(a[a.length - 1 - s]) && /^\s+$/.test(b[b.length - 1 - s])))
  ) {
    s++;
  }

  const midA = a.slice(p, a.length - s);
  const midB = b.slice(p, b.length - s);
  const leftSegs: InlineDiffSegment[] = [];
  const rightSegs: InlineDiffSegment[] = [];

  if (p > 0) {
    const preL = a.slice(0, p).join('');
    const preR = b.slice(0, p).join('');
    leftSegs.push({text: preL, changed: false});
    rightSegs.push({text: preR, changed: false});
  }

  if (midA.length === 0 || midB.length === 0 || midA.length * midB.length > 65000) {
    if (midA.length > 0) leftSegs.push({text: midA.join(''), changed: true});
    if (midB.length > 0) rightSegs.push({text: midB.join(''), changed: true});
  } else {
    const n = midA.length;
    const m = midB.length;
    const dp: Int32Array[] = Array.from({length: n + 1}, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      const row = dp[i];
      const next = dp[i + 1];
      for (let j = m - 1; j >= 0; j--) {
        const eq =
          midA[i] === midB[j] ||
          (ignoreWhitespace && /^\s+$/.test(midA[i]) && /^\s+$/.test(midB[j]));
        row[j] = eq ? next[j + 1] + 1 : Math.max(next[j], row[j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      const eq =
        midA[i] === midB[j] ||
        (ignoreWhitespace && /^\s+$/.test(midA[i]) && /^\s+$/.test(midB[j]));
      if (eq) {
        leftSegs.push({text: midA[i], changed: false});
        rightSegs.push({text: midB[j], changed: false});
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        leftSegs.push({text: midA[i++], changed: true});
      } else {
        rightSegs.push({text: midB[j++], changed: true});
      }
    }
    while (i < n) leftSegs.push({text: midA[i++], changed: true});
    while (j < m) rightSegs.push({text: midB[j++], changed: true});
  }

  if (s > 0) {
    leftSegs.push({text: a.slice(a.length - s).join(''), changed: false});
    rightSegs.push({text: b.slice(b.length - s).join(''), changed: false});
  }

  return {
    left: mergeInlineSegments(leftSegs),
    right: mergeInlineSegments(rightSegs),
  };
}

interface RawOp {
  kind: 'eq' | 'del' | 'add';
  leftIdx: number;
  rightIdx: number;
}

function diffLineIndices(
  leftKeys: string[],
  rightKeys: string[],
  leftOffset: number,
  rightOffset: number,
): RawOp[] {
  let p = 0;
  while (p < leftKeys.length && p < rightKeys.length && leftKeys[p] === rightKeys[p]) {
    p++;
  }
  let s = 0;
  while (
    s < leftKeys.length - p &&
    s < rightKeys.length - p &&
    leftKeys[leftKeys.length - 1 - s] === rightKeys[rightKeys.length - 1 - s]
  ) {
    s++;
  }

  const ops: RawOp[] = [];
  for (let k = 0; k < p; k++) {
    ops.push({kind: 'eq', leftIdx: leftOffset + k, rightIdx: rightOffset + k});
  }

  const midL = leftKeys.slice(p, leftKeys.length - s);
  const midR = rightKeys.slice(p, rightKeys.length - s);
  const n = midL.length;
  const m = midR.length;

  if (n > 0 && m > 0) {
    // Use patience-style unique-line anchors when middle matrix is large
    if (n * m > 1_200_000) {
      const leftPos = new Map<string, number>();
      const rightPos = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        const k = midL[i];
        leftPos.set(k, leftPos.has(k) ? -1 : i);
      }
      for (let j = 0; j < m; j++) {
        const k = midR[j];
        rightPos.set(k, rightPos.has(k) ? -1 : j);
      }
      const pairs: Array<[number, number]> = [];
      for (let i = 0; i < n; i++) {
        const k = midL[i];
        if (leftPos.get(k) === i) {
          const rj = rightPos.get(k);
          if (rj !== undefined && rj >= 0) {
            pairs.push([i, rj]);
          }
        }
      }
      // Longest increasing subsequence on right index
      const anchors: Array<[number, number]> = [];
      if (pairs.length > 0) {
        const tails: number[] = [];
        const prevIdx = new Int32Array(pairs.length).fill(-1);
        for (let idx = 0; idx < pairs.length; idx++) {
          const val = pairs[idx][1];
          let lo = 0;
          let hi = tails.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (pairs[tails[mid]][1] < val) lo = mid + 1;
            else hi = mid;
          }
          if (lo > 0) prevIdx[idx] = tails[lo - 1];
          tails[lo] = idx;
        }
        let cur = tails[tails.length - 1];
        while (cur !== -1) {
          anchors.push(pairs[cur]);
          cur = prevIdx[cur];
        }
        anchors.reverse();
      }

      if (anchors.length > 0) {
        let prevL = 0;
        let prevR = 0;
        for (const [al, ar] of anchors) {
          if (al > prevL || ar > prevR) {
            ops.push(
              ...diffLineIndices(
                midL.slice(prevL, al),
                midR.slice(prevR, ar),
                leftOffset + p + prevL,
                rightOffset + p + prevR,
              ),
            );
          }
          ops.push({kind: 'eq', leftIdx: leftOffset + p + al, rightIdx: rightOffset + p + ar});
          prevL = al + 1;
          prevR = ar + 1;
        }
        if (prevL < n || prevR < m) {
          ops.push(
            ...diffLineIndices(
              midL.slice(prevL),
              midR.slice(prevR),
              leftOffset + p + prevL,
              rightOffset + p + prevR,
            ),
          );
        }
      } else {
        for (let i = 0; i < n; i++) ops.push({kind: 'del', leftIdx: leftOffset + p + i, rightIdx: -1});
        for (let j = 0; j < m; j++) ops.push({kind: 'add', leftIdx: -1, rightIdx: rightOffset + p + j});
      }
    } else {
      const dp: Int32Array[] = Array.from({length: n + 1}, () => new Int32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        const row = dp[i];
        const next = dp[i + 1];
        for (let j = m - 1; j >= 0; j--) {
          row[j] = midL[i] === midR[j] ? next[j + 1] + 1 : Math.max(next[j], row[j + 1]);
        }
      }
      let i = 0;
      let j = 0;
      while (i < n && j < m) {
        if (midL[i] === midR[j]) {
          ops.push({kind: 'eq', leftIdx: leftOffset + p + i, rightIdx: rightOffset + p + j});
          i++;
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          ops.push({kind: 'del', leftIdx: leftOffset + p + i, rightIdx: -1});
          i++;
        } else {
          ops.push({kind: 'add', leftIdx: -1, rightIdx: rightOffset + p + j});
          j++;
        }
      }
      while (i < n) ops.push({kind: 'del', leftIdx: leftOffset + p + i++, rightIdx: -1});
      while (j < m) ops.push({kind: 'add', leftIdx: -1, rightIdx: rightOffset + p + j++});
    }
  } else {
    for (let i = 0; i < n; i++) ops.push({kind: 'del', leftIdx: leftOffset + p + i, rightIdx: -1});
    for (let j = 0; j < m; j++) ops.push({kind: 'add', leftIdx: -1, rightIdx: rightOffset + p + j});
  }

  for (let k = 0; k < s; k++) {
    ops.push({
      kind: 'eq',
      leftIdx: leftOffset + leftKeys.length - s + k,
      rightIdx: rightOffset + rightKeys.length - s + k,
    });
  }
  return ops;
}

export function computeStructuredDiff(
  origText: string,
  copyText: string,
  options?: { ignoreWhitespace?: boolean },
): StructuredDiffResult {
  const ignoreWhitespace = Boolean(options?.ignoreWhitespace);
  const leftRaw = splitNormalizedLines(origText);
  const rightRaw = splitNormalizedLines(copyText);
  const leftKeys = leftRaw.map((l) => normalizeLineForCompare(l, ignoreWhitespace));
  const rightKeys = rightRaw.map((l) => normalizeLineForCompare(l, ignoreWhitespace));

  const ops = diffLineIndices(leftKeys, rightKeys, 0, 0);
  const hunks: StructuredDiffHunk[] = [];
  let hunkId = 0;
  let changeIndex = 0;
  let addedLines = 0;
  let removedLines = 0;
  let modifiedHunks = 0;

  let idx = 0;
  let curLeft = 0;
  let curRight = 0;

  while (idx < ops.length) {
    if (ops[idx].kind === 'eq') {
      const startL = curLeft;
      const startR = curRight;
      const lLines: string[] = [];
      const rLines: string[] = [];
      while (idx < ops.length && ops[idx].kind === 'eq') {
        lLines.push(leftRaw[ops[idx].leftIdx]);
        rLines.push(rightRaw[ops[idx].rightIdx]);
        curLeft++;
        curRight++;
        idx++;
      }
      hunks.push({
        id: hunkId++,
        changeIndex: -1,
        kind: 'equal',
        leftStart: startL,
        leftLines: lLines,
        rightStart: startR,
        rightLines: rLines,
        leftInline: lLines.map((t) => (t ? [{text: t, changed: false}] : [])),
        rightInline: rLines.map((t) => (t ? [{text: t, changed: false}] : [])),
      });
    } else {
      const startL = curLeft;
      const startR = curRight;
      const lLines: string[] = [];
      const rLines: string[] = [];
      while (idx < ops.length && ops[idx].kind !== 'eq') {
        if (ops[idx].kind === 'del') {
          lLines.push(leftRaw[ops[idx].leftIdx]);
          curLeft++;
          removedLines++;
        } else {
          rLines.push(rightRaw[ops[idx].rightIdx]);
          curRight++;
          addedLines++;
        }
        idx++;
      }
      const kind: StructuredHunkKind =
        lLines.length > 0 && rLines.length > 0
          ? 'replace'
          : lLines.length > 0
            ? 'delete'
            : 'insert';
      if (kind === 'replace') modifiedHunks++;

      const leftInline: InlineDiffSegment[][] = [];
      const rightInline: InlineDiffSegment[][] = [];

      if (kind === 'replace') {
        const pairCount = Math.min(lLines.length, rLines.length);
        for (let k = 0; k < pairCount; k++) {
          const inline = computeInlineWordDiff(lLines[k], rLines[k], ignoreWhitespace);
          leftInline.push(inline.left);
          rightInline.push(inline.right);
        }
        for (let k = pairCount; k < lLines.length; k++) {
          leftInline.push(lLines[k] ? [{text: lLines[k], changed: true}] : []);
        }
        for (let k = pairCount; k < rLines.length; k++) {
          rightInline.push(rLines[k] ? [{text: rLines[k], changed: true}] : []);
        }
      } else if (kind === 'delete') {
        for (const t of lLines) leftInline.push(t ? [{text: t, changed: true}] : []);
      } else {
        for (const t of rLines) rightInline.push(t ? [{text: t, changed: true}] : []);
      }

      hunks.push({
        id: hunkId++,
        changeIndex: changeIndex++,
        kind,
        leftStart: startL,
        leftLines: lLines,
        rightStart: startR,
        rightLines: rLines,
        leftInline,
        rightInline,
      });
    }
  }

  return {
    hunks,
    totalChanges: changeIndex,
    addedLines,
    removedLines,
    modifiedHunks,
    leftTotalLines: leftRaw.length,
    rightTotalLines: rightRaw.length,
  };
}

export function resolveHunkLines(
  hunk: StructuredDiffHunk,
  resolution: HunkResolution | undefined,
  customText?: string,
): string[] {
  if (hunk.kind === 'equal') {
    return hunk.leftLines;
  }
  switch (resolution || 'pending') {
    case 'left':
      return hunk.leftLines;
    case 'right':
      return hunk.rightLines;
    case 'both_lr':
      return [...hunk.leftLines, ...hunk.rightLines];
    case 'both_rl':
      return [...hunk.rightLines, ...hunk.leftLines];
    case 'ignored':
      return [];
    case 'custom':
      return splitNormalizedLines(customText ?? '');
    case 'pending':
    default:
      return hunk.leftLines;
  }
}

export function nextResolutionOnAccept(
  current: HunkResolution | undefined,
  side: 'left' | 'right',
  hunk: StructuredDiffHunk,
): HunkResolution {
  const cur = current || 'pending';
  if (side === 'left') {
    if (cur === 'right' && hunk.leftLines.length > 0 && hunk.rightLines.length > 0) {
      return 'both_rl';
    }
    return 'left';
  }
  if (cur === 'left' && hunk.leftLines.length > 0 && hunk.rightLines.length > 0) {
    return 'both_lr';
  }
  return 'right';
}

export function buildMergedTextFromHunks(
  hunks: readonly StructuredDiffHunk[],
  resolutions: ReadonlyMap<number, HunkResolution>,
  customTexts?: ReadonlyMap<number, string>,
): string {
  const out: string[] = [];
  for (const h of hunks) {
    const lines = resolveHunkLines(h, resolutions.get(h.id), customTexts?.get(h.id));
    for (const ln of lines) out.push(ln);
  }
  return out.join('\n');
}

interface RawBoardDoc {
  nodes: any[];
  edges: any[];
  strokes: any[];
}

function parseRawBoardDoc(raw: string | null | undefined): RawBoardDoc {
  if (!raw) {
    return {nodes: [], edges: [], strokes: []};
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      nodes: Array.isArray(parsed?.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed?.edges) ? parsed.edges : [],
      strokes: Array.isArray(parsed?.strokes) ? parsed.strokes : [],
    };
  } catch {
    return {nodes: [], edges: [], strokes: []};
  }
}

function getNodeKindLabel(type: unknown): string {
  const key = String(type || '');
  const labelKey = NODE_KIND_LABEL_KEYS[key];
  return labelKey ? i18nT(labelKey) : key || i18nT('common.diff.node.fallback');
}

function extractNodeLabel(node: any, kindLabel: string): string {
  if (!node || typeof node !== 'object') return i18nT('common.diff.node.unnamed');
  const d = node.data || {};
  const candidates = [
    d.title,
    d.text,
    d.name,
    d.markdown,
    d.code,
    d.excerpt,
    d.note,
    d.url,
    d.description,
  ];
  for (const c of candidates) {
    const clean = String(c || '').replace(/\s+/g, ' ').trim();
    if (clean) {
      return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
    }
  }
  if (Array.isArray(d.items) && d.items.length > 0) {
    const first = String(d.items[0]?.text || d.items[0]?.title || '').replace(/\s+/g, ' ').trim();
    if (first) {
      const head = first.length > 32 ? `${first.slice(0, 32)}…` : first;
      return d.items.length > 1
        ? i18nT('common.diff.node.itemsMore', {head, count: d.items.length})
        : head;
    }
  }
  const suffix = String(node.id || '').slice(-4);
  return suffix ? `${kindLabel} #${suffix}` : kindLabel;
}

export function computeWhiteboardDiff(
  origDocJson: string | null | undefined,
  copyDocJson: string | null | undefined,
): WhiteboardDiffResult {
  const orig = parseRawBoardDoc(origDocJson);
  const copy = parseRawBoardDoc(copyDocJson);

  const origMap = new Map<string, any>();
  for (const n of orig.nodes) {
    if (n && n.id != null) {
      origMap.set(String(n.id), n);
    }
  }
  const copyMap = new Map<string, any>();
  for (const n of copy.nodes) {
    if (n && n.id != null) {
      copyMap.set(String(n.id), n);
    }
  }

  const addedNodes: WhiteboardDiffNodeSummary[] = [];
  const removedNodes: WhiteboardDiffNodeSummary[] = [];
  const changedNodes: WhiteboardDiffNodeSummary[] = [];

  for (const cn of copy.nodes) {
    const id = String(cn?.id ?? '');
    if (!id || origMap.has(id)) continue;
    const kindLabel = getNodeKindLabel(cn.type);
    addedNodes.push({
      id,
      kindLabel,
      label: extractNodeLabel(cn, kindLabel),
      detail: '',
    });
  }

  for (const on of orig.nodes) {
    const id = String(on?.id ?? '');
    if (!id) continue;
    const cn = copyMap.get(id);
    if (!cn) {
      const kindLabel = getNodeKindLabel(on.type);
      removedNodes.push({
        id,
        kindLabel,
        label: extractNodeLabel(on, kindLabel),
        detail: '',
      });
      continue;
    }

    const reasons: string[] = [];
    if (on.type !== cn.type) {
      reasons.push(i18nT('common.diff.reason.typeChanged'));
    }
    const dx = Math.abs(Number(cn.x || 0) - Number(on.x || 0));
    const dy = Math.abs(Number(cn.y || 0) - Number(on.y || 0));
    if (dx > 2 || dy > 2) {
      reasons.push(i18nT('common.diff.reason.moved'));
    }
    const dw = Math.abs(Number(cn.width || 0) - Number(on.width || 0));
    const dh = Math.abs(Number(cn.height || 0) - Number(on.height || 0));
    if (dw > 2 || dh > 2) {
      reasons.push(i18nT('common.diff.reason.resized'));
    }
    let dataDiff = false;
    try {
      dataDiff = JSON.stringify(on.data || {}) !== JSON.stringify(cn.data || {});
    } catch {
      dataDiff = true;
    }
    if (dataDiff) {
      reasons.push(i18nT('common.diff.reason.contentUpdated'));
    }
    if (Boolean(on.locked) !== Boolean(cn.locked)) {
      reasons.push(i18nT(cn.locked ? 'common.diff.reason.locked' : 'common.diff.reason.unlocked'));
    }

    if (reasons.length > 0) {
      const kindLabel = getNodeKindLabel(cn.type);
      changedNodes.push({
        id,
        kindLabel,
        label: extractNodeLabel(cn, kindLabel),
        detail: reasons.join(' · '),
      });
    }
  }

  const edgeDelta = copy.edges.length - orig.edges.length;
  const strokeDelta = copy.strokes.length - orig.strokes.length;

  let edgesChanged = edgeDelta !== 0;
  if (!edgesChanged) {
    try {
      edgesChanged = JSON.stringify(orig.edges) !== JSON.stringify(copy.edges);
    } catch {
      edgesChanged = true;
    }
  }

  let strokesChanged = strokeDelta !== 0;
  if (!strokesChanged) {
    try {
      strokesChanged = JSON.stringify(orig.strokes) !== JSON.stringify(copy.strokes);
    } catch {
      strokesChanged = true;
    }
  }

  const totalChanges =
    addedNodes.length +
    removedNodes.length +
    changedNodes.length +
    (edgesChanged ? 1 : 0) +
    (strokesChanged ? 1 : 0);

  return {
    addedNodes,
    removedNodes,
    changedNodes,
    edgeDelta,
    strokeDelta,
    edgesChanged,
    strokesChanged,
    origNodeCount: orig.nodes.length,
    copyNodeCount: copy.nodes.length,
    origEdgeCount: orig.edges.length,
    copyEdgeCount: copy.edges.length,
    origStrokeCount: orig.strokes.length,
    copyStrokeCount: copy.strokes.length,
    totalChanges,
  };
}
