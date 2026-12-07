import {
  WhiteboardDoc,
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardStroke,
} from './whiteboard.types';

export type WhiteboardSettings = WhiteboardDoc['settings'];

export interface HistoryMapDiff<T extends { id: string }> {
  added: T[];
  removed: T[];
  updated: Array<{ before: T; after: T }>;
}

export interface WhiteboardHistoryDelta {
  nodes?: HistoryMapDiff<WhiteboardNode>;
  edges?: HistoryMapDiff<WhiteboardEdge>;
  strokes?: HistoryMapDiff<WhiteboardStroke>;
  settingsBefore?: WhiteboardSettings;
  settingsAfter?: WhiteboardSettings;
}

export interface WhiteboardSnapshotLike {
  nodes: WhiteboardNode[];
  edges: WhiteboardEdge[];
  strokes: WhiteboardStroke[];
  settings?: WhiteboardSettings;
}

function cloneItem<T>(item: T): T {
  return JSON.parse(JSON.stringify(item));
}

function computeMapDiff<T extends { id: string }>(
  beforeArr: T[] | undefined,
  afterArr: T[] | undefined,
): HistoryMapDiff<T> | undefined {
  const beforeList = Array.isArray(beforeArr) ? beforeArr : [];
  const afterList = Array.isArray(afterArr) ? afterArr : [];
  if (beforeList === afterList) return undefined;

  const beforeMap = new Map<string, T>();
  for (let i = 0; i < beforeList.length; i++) {
    const it = beforeList[i];
    if (it && it.id) beforeMap.set(it.id, it);
  }
  const afterMap = new Map<string, T>();
  for (let i = 0; i < afterList.length; i++) {
    const it = afterList[i];
    if (it && it.id) afterMap.set(it.id, it);
  }

  const added: T[] = [];
  const removed: T[] = [];
  const updated: Array<{ before: T; after: T }> = [];

  for (const [id, afterItem] of afterMap.entries()) {
    const beforeItem = beforeMap.get(id);
    if (!beforeItem) {
      added.push(cloneItem(afterItem));
    } else if (beforeItem !== afterItem && JSON.stringify(beforeItem) !== JSON.stringify(afterItem)) {
      updated.push({ before: cloneItem(beforeItem), after: cloneItem(afterItem) });
    }
  }
  for (const [id, beforeItem] of beforeMap.entries()) {
    if (!afterMap.has(id)) {
      removed.push(cloneItem(beforeItem));
    }
  }

  if (added.length === 0 && removed.length === 0 && updated.length === 0) {
    return undefined;
  }
  return { added, removed, updated };
}

function applyMapDiff<T extends { id: string }>(
  currentArr: T[] | undefined,
  diff: HistoryMapDiff<T> | undefined,
  direction: 'undo' | 'redo',
): T[] {
  const base = Array.isArray(currentArr) ? currentArr : [];
  if (!diff) return base;

  const toRemove = new Set<string>(
    (direction === 'undo' ? diff.added : diff.removed).map((x) => x.id),
  );
  const toRestore = direction === 'undo' ? diff.removed : diff.added;
  const toUpdate = new Map<string, T>();
  for (let i = 0; i < diff.updated.length; i++) {
    const pair = diff.updated[i];
    const target = direction === 'undo' ? pair.before : pair.after;
    toUpdate.set(target.id, cloneItem(target));
  }

  const next: T[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < base.length; i++) {
    const cur = base[i];
    if (!cur || !cur.id || toRemove.has(cur.id)) continue;
    const replacement = toUpdate.get(cur.id);
    const val = replacement ? replacement : cur;
    next.push(val);
    seen.add(cur.id);
  }

  // Re-insert restored items if not already present (idempotent against remote merges)
  for (let i = 0; i < toRestore.length; i++) {
    const item = toRestore[i];
    if (!item || !item.id || seen.has(item.id)) continue;
    next.push(cloneItem(item));
    seen.add(item.id);
  }
  return next;
}

/**
 * Computes a minimal, collaborative-safe delta between two board states.
 * Returns null if nothing actually changed (prevents no-op entries polluting undoStack).
 */
export function computeWhiteboardHistoryDelta(
  before: WhiteboardSnapshotLike,
  after: WhiteboardSnapshotLike,
): WhiteboardHistoryDelta | null {
  const nodes = computeMapDiff(before.nodes, after.nodes);
  const edges = computeMapDiff(before.edges, after.edges);
  const strokes = computeMapDiff(before.strokes, after.strokes);
  const sb = before.settings;
  const sa = after.settings;
  const settingsChanged =
    Boolean(sb && sa) && JSON.stringify(sb) !== JSON.stringify(sa);

  if (!nodes && !edges && !strokes && !settingsChanged) {
    return null;
  }

  const delta: WhiteboardHistoryDelta = {};
  if (nodes) delta.nodes = nodes;
  if (edges) delta.edges = edges;
  if (strokes) delta.strokes = strokes;
  if (settingsChanged && sb && sa) {
    delta.settingsBefore = cloneItem(sb);
    delta.settingsAfter = cloneItem(sa);
  }
  return delta;
}

/**
 * Applies a recorded local delta onto the CURRENT live document without clobbering
 * unrelated remote peer edits or resurrecting previously deleted items.
 */
export function applyWhiteboardHistoryDelta(
  current: WhiteboardDoc,
  delta: WhiteboardHistoryDelta,
  direction: 'undo' | 'redo',
): WhiteboardDoc {
  const nextNodes = delta.nodes ? applyMapDiff(current.nodes, delta.nodes, direction) : current.nodes;
  const nextEdges = delta.edges ? applyMapDiff(current.edges, delta.edges, direction) : current.edges;
  const nextStrokes = delta.strokes
    ? applyMapDiff(current.strokes || [], delta.strokes, direction)
    : current.strokes || [];
  const nextSettings =
    delta.settingsBefore && delta.settingsAfter
      ? cloneItem(direction === 'undo' ? delta.settingsBefore : delta.settingsAfter)
      : current.settings;

  return {
    ...current,
    nodes: nextNodes,
    edges: nextEdges,
    strokes: nextStrokes,
    settings: nextSettings,
  };
}
