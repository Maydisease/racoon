import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { BLOCK_DRAG_ANIM_KEY, BlockDragAnimEntry } from '../../../../share/markdown-ast';
import { i18nT } from '../../../../share/i18n';

export type BlockTone =
  | 'heading'
  | 'text'
  | 'list'
  | 'todo'
  | 'quote'
  | 'code'
  | 'table'
  | 'media'
  | 'meta';

export interface HoveredBlockInfo {
  pos: number;
  end: number;
  depth: number;
  node: PmNode;
  nodeType: string;
  parentPos: number;
  parentType: string;
  badge: string;
  tone: BlockTone;
  previewText: string;
  dom: HTMLElement;
  canTurnInto: boolean;
  /**
   * True for self-framed Markdown components that already render their own visual card/border
   * (Table, CodeBlock, Image, Blockquote, RawHTML, RawMarkdown):
   * hover outline hugs the component flush (0px padding) with matching border-radius and hides the badge.
   */
  flushFrame: boolean;
  /** CSS border-radius matching the component's own corners when flushFrame is true. */
  frameRadius: string;
}

export interface BlockDropTarget {
  insertPos: number;
  parentPos: number;
  parentType: string;
  depth: number;
  y: number;
  left: number;
  width: number;
  /** Index among direct siblings of parentPos (0..childCount); present when same-container live reorder applies. */
  siblingIndex?: number;
  /** True when dropping here leaves the block in its original position. */
  isNoOp?: boolean;
}

export interface DragSiblingMetric {
  pos: number;
  end: number;
  index: number;
  dom: HTMLElement;
  top: number;
  bottom: number;
  height: number;
}

export interface DragSessionSnapshot {
  sourceIndex: number;
  siblings: DragSiblingMetric[];
  targets: BlockDropTarget[];
  stepDown: number;
  stepUp: number;
  sourceHeight: number;
  sourceTop: number;
  sourceDom: HTMLElement | null;
}

export type TurnIntoKind =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'ordered'
  | 'todo'
  | 'quote'
  | 'code';

const LIST_WRAPPER_TYPES = new Set(['bulletList', 'orderedList', 'taskList']);
const LIST_ITEM_TYPES = new Set(['listItem', 'taskItem']);
const TURNABLE_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'taskItem',
]);

export function getBlockBadgeLabel(node: PmNode, parentType: string): string {
  switch (node.type.name) {
    case 'heading': {
      const lvl = Math.min(6, Math.max(1, Number(node.attrs?.['level']) || 1));
      return `H${lvl}`;
    }
    case 'paragraph': {
      if (node.childCount === 1 && node.firstChild?.type.name === 'racoonImage') {
        return 'Image';
      }
      if (node.childCount > 0) {
        let hasImage = false;
        let hasText = false;
        node.forEach((child) => {
          if (child.type.name === 'racoonImage') hasImage = true;
          else if (child.isText && child.text?.trim()) hasText = true;
          else if (!child.isText) hasText = true;
        });
        if (hasImage && !hasText) return 'Image';
      }
      return 'P';
    }
    case 'blockquote':
      return 'Quote';
    case 'codeBlock':
      return 'Code';
    case 'table':
      return 'Table';
    case 'horizontalRule':
      return 'Divider';
    case 'rawHtmlBlock':
      return node.attrs?.['isComment'] ? 'Comment' : 'HTML';
    case 'rawMarkdownBlock':
      return 'Raw';
    case 'taskItem':
      return 'Todo';
    case 'listItem':
      return parentType === 'orderedList' ? 'Number' : 'Bullet';
    case 'bulletList':
      return 'Bullet';
    case 'orderedList':
      return 'Number';
    case 'taskList':
      return 'Todo';
    default:
      return 'Block';
  }
}

function getBlockPreviewText(node: PmNode, badge: string): string {
  const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
  if (!txt) return badge;
  return txt.length > 28 ? `${txt.slice(0, 28)}…` : txt;
}

export function resolveBlockWrapperDom(view: EditorView, pos: number): HTMLElement | null {
  try {
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement) {
      return dom;
    }
  } catch {}
  return null;
}

function getBlockFrameMeta(nodeType: string, badge: string): { flushFrame: boolean; frameRadius: string } {
  if (badge === 'Image') {
    return { flushFrame: true, frameRadius: '8px' };
  }
  switch (nodeType) {
    case 'table':
      return { flushFrame: true, frameRadius: '8px' };
    case 'codeBlock':
      return { flushFrame: true, frameRadius: '12px' };
    case 'blockquote':
      return { flushFrame: true, frameRadius: '0 8px 8px 0' };
    case 'rawHtmlBlock':
      return { flushFrame: true, frameRadius: '6px' };
    case 'rawMarkdownBlock':
      return { flushFrame: true, frameRadius: '8px' };
    default:
      return { flushFrame: false, frameRadius: '0' };
  }
}

function resolveBlockDom(view: EditorView, pos: number, badge?: string): HTMLElement | null {
  const dom = resolveBlockWrapperDom(view, pos);
  if (!dom) return null;
  if (dom.classList.contains('tableWrapper')) {
    const inner = dom.querySelector('table');
    return inner instanceof HTMLElement ? inner : dom;
  }
  if (badge === 'Image') {
    const wraps = dom.querySelectorAll('.rc-pm-img-wrap');
    if (wraps.length === 1) {
      const wrap = wraps[0] as HTMLElement;
      const img = wrap.querySelector('img.rc-pm-img') as HTMLElement | null;
      return img && img.getBoundingClientRect().width > 0 ? img : wrap;
    }
  }
  return dom;
}

export function getBlockTone(nodeType: string, badge: string): BlockTone {
  if (badge === 'Image') return 'media';
  switch (nodeType) {
    case 'heading':
      return 'heading';
    case 'paragraph':
      return 'text';
    case 'blockquote':
      return 'quote';
    case 'codeBlock':
      return 'code';
    case 'table':
      return 'table';
    case 'taskItem':
    case 'taskList':
      return 'todo';
    case 'listItem':
    case 'bulletList':
    case 'orderedList':
      return 'list';
    default:
      return 'meta';
  }
}

function buildBlockInfo(
  view: EditorView,
  pos: number,
  depth: number,
  node: PmNode,
  parentPos: number,
  parentType: string,
): HoveredBlockInfo | null {
  const badge = getBlockBadgeLabel(node, parentType);
  const dom = resolveBlockDom(view, pos, badge);
  if (!dom) return null;
  const { flushFrame, frameRadius } = getBlockFrameMeta(node.type.name, badge);
  return {
    pos,
    end: pos + node.nodeSize,
    depth,
    node,
    nodeType: node.type.name,
    parentPos,
    parentType,
    badge,
    tone: getBlockTone(node.type.name, badge),
    previewText: getBlockPreviewText(node, badge),
    dom,
    canTurnInto: TURNABLE_TYPES.has(node.type.name),
    flushFrame,
    frameRadius,
  };
}

/**
 * Resolves the inspectable block (`HoveredBlockInfo`) containing a given ProseMirror
 * document position (shared by local selection/image inspection and remote collab peer
 * active-block frames).
 */
export function resolveBlockInfoAtPos(
  view: EditorView,
  targetPos: number,
): HoveredBlockInfo | null {
  const { doc } = view.state;
  const docSize = doc.content.size;
  if (docSize <= 0) return null;
  const safePos = Math.max(0, Math.min(docSize, Math.round(targetPos)));
  let $pos;
  try {
    $pos = doc.resolve(safePos);
  } catch {
    return null;
  }

  for (let d = $pos.depth; d >= 1; d--) {
    const n = $pos.node(d);
    if (n.type.name === 'listItem' || n.type.name === 'taskItem') {
      const pos = $pos.before(d);
      const parentPos = d > 1 ? $pos.before(d - 1) : 0;
      const parentType = $pos.node(d - 1).type.name;
      return buildBlockInfo(view, pos, d, n, parentPos, parentType);
    }
  }

  if ($pos.depth >= 1) {
    const n = $pos.node(1);
    const t = n.type.name;
    if (t !== 'bulletList' && t !== 'orderedList' && t !== 'taskList') {
      return buildBlockInfo(view, $pos.before(1), 1, n, 0, 'doc');
    }
  }
  return null;
}

export interface BlockVisualRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/**
 * Computes the exact on-screen visual bounding box of a block (shared by both
 * hover hit-testing and overlay frame rendering):
 * - Narrow tables use the rendered <table> width intersected with .tableWrapper (never full-width wrapper).
 * - Image blocks use the tight <img> / .rc-pm-img-wrap union (never the full-width <p> container).
 */
export function getBlockVisualRect(
  info: Pick<HoveredBlockInfo, 'nodeType' | 'badge' | 'dom'>,
): BlockVisualRect {
  if (info.badge === 'Image' && info.dom.tagName === 'P') {
    const wraps = info.dom.querySelectorAll('.rc-pm-img-wrap');
    if (wraps.length > 0) {
      let minT = Infinity;
      let minL = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      wraps.forEach((w) => {
        const el = (w.querySelector('img.rc-pm-img') as HTMLElement | null) || (w as HTMLElement);
        const er = el.getBoundingClientRect();
        const wr = er.width > 0 ? er : w.getBoundingClientRect();
        if (wr.top < minT) minT = wr.top;
        if (wr.left < minL) minL = wr.left;
        if (wr.right > maxR) maxR = wr.right;
        if (wr.bottom > maxB) maxB = wr.bottom;
      });
      if (minT < Infinity) {
        return { top: minT, left: minL, right: maxR, bottom: maxB };
      }
    }
  }

  const r = info.dom.getBoundingClientRect();
  let left = r.left;
  let right = r.right;
  if (info.nodeType === 'table') {
    const wrapper = info.dom.closest('.tableWrapper') as HTMLElement | null;
    if (wrapper) {
      const wr = wrapper.getBoundingClientRect();
      left = Math.max(left, wr.left);
      right = Math.min(right, wr.right);
    }
  }
  return { top: r.top, left, right, bottom: r.bottom };
}

/**
 * Returns true iff pointer (clientX, clientY) actually lies inside the block's
 * visual frame or its immediate interactive gutter/handles.
 * Prevents hovering blank space to the right of narrow tables, images, or outside
 * the prose column from falsely activating block hover frames.
 */
export function isPointWithinBlockHoverZone(
  info: Pick<HoveredBlockInfo, 'nodeType' | 'parentType' | 'badge' | 'dom' | 'flushFrame'>,
  clientX: number,
  clientY: number,
): boolean {
  const vis = getBlockVisualRect(info);
  if (vis.right <= vis.left || vis.bottom <= vis.top) {
    return false;
  }

  let padLeft = 0;
  let padRight = 0;
  let padTop = 0;
  let padBottom = 0;
  if (!info.flushFrame) {
    padLeft = 14;
    if (info.nodeType === 'listItem') {
      padLeft = info.parentType === 'orderedList' ? 36 : 30;
    } else if (info.nodeType === 'taskItem') {
      padLeft = 12;
    }
    padRight = 14;
    padTop = info.nodeType === 'horizontalRule' ? 10 : 6;
    padBottom = info.nodeType === 'horizontalRule' ? 10 : 6;
  }

  // Left gutter (+ / ⋮⋮ / 🗑) extends ~46px left of the hover border (+ 8px breathing room)
  const hitLeft = vis.left - padLeft - 54;

  // Right boundary strictly hugs the block's visual right edge.
  // Tables get a small extra zone ONLY at the top-right corner for the 24x24 grid resizer button.
  let hitRight = vis.right + (info.flushFrame ? 4 : padRight);
  if (info.nodeType === 'table' && clientY >= vis.top - 12 && clientY <= vis.top + 36) {
    hitRight = vis.right + 36;
  }

  if (clientX < hitLeft || clientX > hitRight) {
    return false;
  }

  let hitTop = vis.top - padTop - 4;
  // Allow reaching the top-aligned left gutter (+ / ⋮⋮) and top-left block badge (19px above outline top)
  if (clientX <= vis.left - padLeft + 96) {
    hitTop = Math.min(hitTop, vis.top - padTop - 22);
  }
  if (info.nodeType === 'table' && clientX >= vis.left - 16 && clientX <= vis.right + 36) {
    // Allow reaching the top column "..." handle right above the table header
    hitTop = Math.min(hitTop, vis.top - 22);
  }
  const hitBottom = vis.bottom + padBottom + 4;

  return clientY >= hitTop && clientY <= hitBottom;
}

/**
 * Resolves the Notion-level addressable block under pointer (clientX, clientY).
 * - Individual bullet / ordered / task items (including nested items) are addressable blocks.
 * - Top-level paragraphs, headings, quotes, code blocks, tables, images, dividers are addressable blocks.
 * - Pointer coordinates in the left gutter are automatically projected into the prose column.
 * - Strictly enforces horizontal & vertical visual bounds so blank space right of tables/images never activates hover.
 */
export function resolveHoveredBlock(
  view: EditorView,
  clientX: number,
  clientY: number,
): HoveredBlockInfo | null {
  const pmRect = view.dom.getBoundingClientRect();
  if (
    clientY < pmRect.top - 22 ||
    clientY > pmRect.bottom + 12 ||
    clientX < pmRect.left - 66 ||
    clientX > pmRect.right + 38
  ) {
    return null;
  }

  // Clamp probeX inside the ProseMirror content area so hovering in the left gutter still probes the row's block,
  // while isPointWithinBlockHoverZone strictly verifies actual (clientX, clientY) against the block's visual bounds.
  const probeX = Math.max(pmRect.left + 16, Math.min(pmRect.right - 16, clientX));

  let resolvedPos: number | null = null;
  try {
    const coords = view.posAtCoords({ left: probeX, top: clientY });
    if (coords) {
      resolvedPos = coords.inside >= 0 ? coords.inside : coords.pos;
    }
  } catch {}

  if (resolvedPos !== null && resolvedPos >= 0 && resolvedPos <= view.state.doc.content.size) {
    const $pos = view.state.doc.resolve(resolvedPos);

    // 1. Check deepest listItem / taskItem (Notion treats every list item as an individual block)
    for (let d = $pos.depth; d >= 1; d--) {
      const n = $pos.node(d);
      if (LIST_ITEM_TYPES.has(n.type.name)) {
        const blockPos = $pos.before(d);
        const parentPos = d > 1 ? $pos.before(d - 1) : 0;
        const parentType = $pos.node(d - 1).type.name;
        const info = buildBlockInfo(view, blockPos, d, n, parentPos, parentType);
        if (info && isPointWithinBlockHoverZone(info, clientX, clientY)) return info;
      }
    }

    // 2. Otherwise select the depth-1 top-level block
    if ($pos.depth >= 1) {
      const n = $pos.node(1);
      if (!LIST_WRAPPER_TYPES.has(n.type.name)) {
        const blockPos = $pos.before(1);
        const info = buildBlockInfo(view, blockPos, 1, n, 0, 'doc');
        if (info && isPointWithinBlockHoverZone(info, clientX, clientY)) return info;
      }
    }

    // 3. Atom node right at $pos (e.g. horizontalRule / rawHtmlBlock / rawMarkdownBlock)
    const nodeAfter = $pos.nodeAfter;
    if (nodeAfter && $pos.depth === 0) {
      const info = buildBlockInfo(view, resolvedPos, 1, nodeAfter, 0, 'doc');
      if (info && isPointWithinBlockHoverZone(info, clientX, clientY)) return info;
    }
  }

  // 4. Fallback: visual bounding-rect scan (handles margins between blocks, <hr>, code headers)
  const doc = view.state.doc;
  let best: HoveredBlockInfo | null = null;
  let bestDist = Infinity;

  const visitChildren = (parent: PmNode, parentContentStart: number, parentPos: number, depth: number) => {
    let offset = parentContentStart;
    for (let i = 0; i < parent.childCount; i++) {
      const child = parent.child(i);
      const childPos = offset;
      offset += child.nodeSize;

      if (LIST_WRAPPER_TYPES.has(child.type.name)) {
        visitChildren(child, childPos + 1, childPos, depth + 1);
        continue;
      }

      const info = buildBlockInfo(view, childPos, depth, child, parentPos, parent.type.name);
      if (!info) continue;
      const r = getBlockVisualRect(info);

      // If this listItem contains nested lists and pointer is inside a nested list, descend first
      if (LIST_ITEM_TYPES.has(child.type.name) && clientY >= r.top - 4 && clientY <= r.bottom + 4) {
        let nestedFound = false;
        let innerOff = childPos + 1;
        for (let j = 0; j < child.childCount; j++) {
          const grand = child.child(j);
          const grandPos = innerOff;
          innerOff += grand.nodeSize;
          if (LIST_WRAPPER_TYPES.has(grand.type.name)) {
            const grandDom = resolveBlockDom(view, grandPos);
            if (grandDom) {
              const gr = grandDom.getBoundingClientRect();
              if (clientY >= gr.top - 2 && clientY <= gr.bottom + 2) {
                visitChildren(grand, grandPos + 1, grandPos, depth + 2);
                nestedFound = true;
              }
            }
          }
        }
        if (nestedFound && best) continue;
      }

      if (!isPointWithinBlockHoverZone(info, clientX, clientY)) {
        continue;
      }

      const dist = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      if (dist <= 16 && dist < bestDist) {
        best = info;
        bestDist = dist;
      }
    }
  };

  visitChildren(doc, 0, 0, 1);
  return best;
}

/**
 * Collects all valid horizontal drop indicator slots for the dragged block.
 * Includes the block's original slot marked `isNoOp: true` so dragging back to the
 * starting position smoothly restores sibling displacement without creating an edit.
 */
export function collectDropTargets(
  view: EditorView,
  dragBlock: HoveredBlockInfo,
  pageRect: DOMRect,
): BlockDropTarget[] {
  const targets: BlockDropTarget[] = [];
  const doc = view.state.doc;
  const isDraggingListItem = LIST_ITEM_TYPES.has(dragBlock.nodeType);

  const pushTopLevelSlot = (
    insertPos: number,
    y: number,
    left: number,
    width: number,
    siblingIndex: number,
  ) => {
    const isSameParent = dragBlock.depth === 1;
    const isNoOp = isSameParent && (insertPos === dragBlock.pos || insertPos === dragBlock.end);
    targets.push({
      insertPos,
      parentPos: 0,
      parentType: 'doc',
      depth: 1,
      y,
      left,
      width,
      siblingIndex: isSameParent ? siblingIndex : undefined,
      isNoOp,
    });
  };

  const pushListSlots = (listNode: PmNode, listPos: number, listDepth: number) => {
    const isSameParent = dragBlock.parentPos === listPos && dragBlock.depth === listDepth + 1;
    let offset = listPos + 1;
    for (let i = 0; i < listNode.childCount; i++) {
      const item = listNode.child(i);
      const itemPos = offset;
      const itemEnd = itemPos + item.nodeSize;
      offset = itemEnd;

      // Never allow dropping a list item inside its own descendants
      if (itemPos > dragBlock.pos && itemPos < dragBlock.end) {
        continue;
      }

      const dom = resolveBlockDom(view, itemPos);
      if (dom) {
        const r = dom.getBoundingClientRect();
        const left = r.left - pageRect.left;
        const width = r.width;
        const isNoOpTop = isSameParent && (itemPos === dragBlock.pos || itemPos === dragBlock.end);
        targets.push({
          insertPos: itemPos,
          parentPos: listPos,
          parentType: listNode.type.name,
          depth: listDepth + 1,
          y: r.top - pageRect.top - 2,
          left,
          width,
          siblingIndex: isSameParent ? i : undefined,
          isNoOp: isNoOpTop,
        });
        if (i === listNode.childCount - 1) {
          const isNoOpEnd = isSameParent && itemEnd === dragBlock.end;
          targets.push({
            insertPos: itemEnd,
            parentPos: listPos,
            parentType: listNode.type.name,
            depth: listDepth + 1,
            y: r.bottom - pageRect.top + 2,
            left,
            width,
            siblingIndex: isSameParent ? i + 1 : undefined,
            isNoOp: isNoOpEnd,
          });
        }
      }

      // Skip recursing into nested lists inside the dragged item itself
      if (itemPos === dragBlock.pos) {
        continue;
      }

      // Recurse into nested lists inside this item
      let innerOff = itemPos + 1;
      for (let j = 0; j < item.childCount; j++) {
        const sub = item.child(j);
        const subPos = innerOff;
        innerOff += sub.nodeSize;
        if (LIST_WRAPPER_TYPES.has(sub.type.name)) {
          pushListSlots(sub, subPos, listDepth + 2);
        }
      }
    }
  };

  let offset = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const child = doc.child(i);
    const childPos = offset;
    const childEnd = childPos + child.nodeSize;
    offset = childEnd;

    const dom = resolveBlockDom(view, childPos);
    if (dom) {
      const r = dom.getBoundingClientRect();
      const left = r.left - pageRect.left;
      const width = r.width;
      pushTopLevelSlot(childPos, r.top - pageRect.top - 4, left, width, i);
      if (i === doc.childCount - 1) {
        pushTopLevelSlot(childEnd, r.bottom - pageRect.top + 4, left, width, i + 1);
      }
    }

    if (isDraggingListItem && LIST_WRAPPER_TYPES.has(child.type.name)) {
      pushListSlots(child, childPos, 1);
    }
  }

  return targets;
}

/**
 * Captures unshifted page-relative metrics for the drag source and its direct siblings
 * ONCE at drag start so live CSS transform displacement never disturbs hit-testing.
 */
export function createDragSessionSnapshot(
  view: EditorView,
  dragBlock: HoveredBlockInfo,
  pageRect: DOMRect,
): DragSessionSnapshot {
  const { doc } = view.state;
  const parent = dragBlock.depth === 1 ? doc : doc.nodeAt(dragBlock.parentPos);
  const siblings: DragSiblingMetric[] = [];
  let sourceIndex = -1;

  if (parent) {
    let offset = dragBlock.depth === 1 ? 0 : dragBlock.parentPos + 1;
    for (let i = 0; i < parent.childCount; i++) {
      const child = parent.child(i);
      const childPos = offset;
      const childEnd = childPos + child.nodeSize;
      offset = childEnd;

      const dom = resolveBlockWrapperDom(view, childPos);
      if (dom) {
        const r = dom.getBoundingClientRect();
        siblings.push({
          pos: childPos,
          end: childEnd,
          index: i,
          dom,
          top: r.top - pageRect.top,
          bottom: r.bottom - pageRect.top,
          height: r.height,
        });
        if (childPos === dragBlock.pos) {
          sourceIndex = siblings.length - 1;
        }
      }
    }
  }

  const sourceMetric = sourceIndex >= 0 ? siblings[sourceIndex] : null;
  const sourceHeight = sourceMetric ? sourceMetric.height : dragBlock.dom.getBoundingClientRect().height;
  const sourceTop = sourceMetric ? sourceMetric.top : dragBlock.dom.getBoundingClientRect().top - pageRect.top;
  const stepDown =
    sourceIndex >= 0 && sourceIndex + 1 < siblings.length
      ? siblings[sourceIndex + 1].top - siblings[sourceIndex].top
      : sourceHeight;
  const stepUp =
    sourceIndex > 0
      ? siblings[sourceIndex].bottom - siblings[sourceIndex - 1].bottom
      : sourceHeight;

  const targets = collectDropTargets(view, dragBlock, pageRect);

  return {
    sourceIndex,
    siblings,
    targets,
    stepDown,
    stepUp,
    sourceHeight,
    sourceTop,
    sourceDom: sourceMetric ? sourceMetric.dom : resolveBlockWrapperDom(view, dragBlock.pos),
  };
}

export interface LiveDisplacementResult {
  isSameContainerLive: boolean;
  sourceDy: number;
  siblingOffsets: Map<HTMLElement, number>;
}

/**
 * Computes exact GPU translateY offsets for the source block and its siblings during
 * same-container drag reordering so neighboring blocks smoothly part to open the drop slot.
 */
export function computeLiveSiblingOffsets(
  snapshot: DragSessionSnapshot,
  dragBlock: HoveredBlockInfo,
  target: BlockDropTarget | null,
): LiveDisplacementResult {
  const siblingOffsets = new Map<HTMLElement, number>();
  const isSameContainer =
    !!target &&
    target.parentPos === dragBlock.parentPos &&
    target.depth === dragBlock.depth &&
    target.siblingIndex !== undefined &&
    snapshot.sourceIndex >= 0;

  if (!isSameContainer || !target || target.siblingIndex === undefined) {
    return { isSameContainerLive: false, sourceDy: 0, siblingOffsets };
  }

  const s = snapshot.sourceIndex;
  const t = target.siblingIndex;

  if (target.isNoOp || t === s || t === s + 1) {
    return { isSameContainerLive: true, sourceDy: 0, siblingOffsets };
  }

  if (t > s + 1) {
    const endIdx = Math.min(snapshot.siblings.length - 1, t - 1);
    for (let i = s + 1; i <= endIdx; i++) {
      siblingOffsets.set(snapshot.siblings[i].dom, -snapshot.stepDown);
    }
    const last = snapshot.siblings[endIdx];
    const sourceDy = last ? last.bottom - snapshot.sourceHeight - snapshot.sourceTop : 0;
    return { isSameContainerLive: true, sourceDy, siblingOffsets };
  }

  // Moving UP: t < s
  const startIdx = Math.max(0, t);
  for (let i = startIdx; i < s; i++) {
    siblingOffsets.set(snapshot.siblings[i].dom, snapshot.stepUp);
  }
  const first = snapshot.siblings[startIdx];
  const sourceDy = first ? first.top - snapshot.sourceTop : 0;
  return { isSameContainerLive: true, sourceDy, siblingOffsets };
}

/**
 * Captures current on-screen viewport `top` coordinates of all top-level and list-item blocks
 * (including any active mid-flight CSS transform) for seamless FLIP drop settlement.
 */
export function captureBlockFlipRects(view: EditorView): Map<HTMLElement, number> {
  const map = new Map<HTMLElement, number>();
  const root = view.dom;
  const children = root.children;
  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    if (el instanceof HTMLElement) {
      map.set(el, el.getBoundingClientRect().top);
      if (el.tagName === 'UL' || el.tagName === 'OL') {
        const items = el.querySelectorAll('li');
        for (let j = 0; j < items.length; j++) {
          const li = items[j];
          if (li instanceof HTMLElement) {
            map.set(li, li.getBoundingClientRect().top);
          }
        }
      }
    }
  }
  return map;
}

export function setBlockDragDecorations(
  view: EditorView,
  entries: BlockDragAnimEntry[] | null,
): void {
  try {
    view.dispatch(view.state.tr.setMeta(BLOCK_DRAG_ANIM_KEY, { entries }));
  } catch {}
}

export function buildLiveDragDecorationEntries(
  snapshot: DragSessionSnapshot,
  sourceDy: number,
  siblingOffsets: Map<HTMLElement, number>,
): BlockDragAnimEntry[] {
  const entries: BlockDragAnimEntry[] = [];
  for (const s of snapshot.siblings) {
    if (s.index === snapshot.sourceIndex) {
      const ty = sourceDy !== 0 ? `translate3d(0, ${sourceDy.toFixed(2)}px, 0)` : 'translate3d(0, 0, 0)';
      entries.push({
        from: s.pos,
        to: s.end,
        className: 'rc-pm-drag-src',
        style: `transform: ${ty};`,
      });
    } else {
      const dy = siblingOffsets.get(s.dom) ?? 0;
      const ty = dy !== 0 ? `translate3d(0, ${dy.toFixed(2)}px, 0)` : 'translate3d(0, 0, 0)';
      entries.push({
        from: s.pos,
        to: s.end,
        className: 'rc-pm-drag-sibling',
        style: `transform: ${ty};`,
      });
    }
  }
  return entries;
}

/**
 * Animates surviving siblings and the newly landed block from their pre-drop visual Y
 * positions into their final DOM layout positions using ProseMirror node decorations
 * (immune to DOMObserver resets) and clears to DecorationSet.empty once settled.
 */
export function runDropFlipSettle(
  view: EditorView,
  beforeRects: Map<HTMLElement, number>,
  insertedPos: number | null,
  movedBeforeTop: number | null,
  startMovedOpacity?: number,
): () => void {
  const durationMs = 220;
  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const startEntries: BlockDragAnimEntry[] = [];
  const endEntries: BlockDragAnimEntry[] = [];
  const seenPos = new Set<number>();

  const inspectBlock = (pos: number, node: PmNode) => {
    if (seenPos.has(pos)) return;
    seenPos.add(pos);
    const el = resolveBlockWrapperDom(view, pos);
    if (!el || !el.isConnected) return;
    const end = pos + node.nodeSize;
    const isMoved = insertedPos !== null && pos === insertedPos;

    if (isMoved) {
      const newTop = el.getBoundingClientRect().top;
      const dy = movedBeforeTop !== null ? movedBeforeTop - newTop : 0;
      const needsMove = Math.abs(dy) >= 0.5 && Math.abs(dy) < 1600;
      const needsFade = typeof startMovedOpacity === 'number' && startMovedOpacity < 0.99;
      if (needsMove || needsFade) {
        const startParts = ['transition: none', `will-change: ${needsFade ? 'transform, opacity' : 'transform'}`];
        if (needsMove) startParts.push(`transform: translate3d(0, ${dy.toFixed(2)}px, 0)`);
        if (needsFade) startParts.push(`opacity: ${startMovedOpacity}`);
        startEntries.push({ from: pos, to: end, style: `${startParts.join('; ')};` });

        const endParts = [
          `transition: transform ${durationMs}ms ${easing}, opacity 180ms ease`,
          `will-change: ${needsFade ? 'transform, opacity' : 'transform'}`,
          'transform: translate3d(0, 0, 0)',
        ];
        if (needsFade) endParts.push('opacity: 1');
        endEntries.push({ from: pos, to: end, style: `${endParts.join('; ')};` });
      }
      return;
    }

    const oldTop = beforeRects.get(el);
    if (oldTop === undefined) return;
    const newTop = el.getBoundingClientRect().top;
    const dy = oldTop - newTop;
    if (Math.abs(dy) >= 0.5 && Math.abs(dy) < 1600) {
      startEntries.push({
        from: pos,
        to: end,
        style: `transition: none; will-change: transform; transform: translate3d(0, ${dy.toFixed(2)}px, 0);`,
      });
      endEntries.push({
        from: pos,
        to: end,
        style: `transition: transform ${durationMs}ms ${easing}; will-change: transform; transform: translate3d(0, 0, 0);`,
      });
    }
  };

  const walkListItems = (listNode: PmNode, listPos: number) => {
    let off = listPos + 1;
    for (let i = 0; i < listNode.childCount; i++) {
      const item = listNode.child(i);
      const itemPos = off;
      off += item.nodeSize;
      inspectBlock(itemPos, item);

      let inner = itemPos + 1;
      for (let j = 0; j < item.childCount; j++) {
        const sub = item.child(j);
        const subPos = inner;
        inner += sub.nodeSize;
        if (LIST_WRAPPER_TYPES.has(sub.type.name)) {
          walkListItems(sub, subPos);
        }
      }
    }
  };

  const doc = view.state.doc;
  let offset = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const child = doc.child(i);
    const childPos = offset;
    offset += child.nodeSize;
    inspectBlock(childPos, child);
    if (LIST_WRAPPER_TYPES.has(child.type.name)) {
      walkListItems(child, childPos);
    }
  }

  if (startEntries.length === 0) {
    return () => {};
  }

  setBlockDragDecorations(view, startEntries);
  // Force a single synchronous reflow so WKWebView commits the inverted start frame
  void view.dom.offsetHeight;
  setBlockDragDecorations(view, endEntries);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(timer);
    setBlockDragDecorations(view, null);
  };

  const timer = setTimeout(cleanup, durationMs + 50);
  return cleanup;
}

export function findNearestDropTarget(
  targets: BlockDropTarget[],
  pointerYInPage: number,
): BlockDropTarget | null {
  let best: BlockDropTarget | null = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const d = Math.abs(t.y - pointerYInPage);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

function adaptNodeForTarget(
  view: EditorView,
  dragBlock: HoveredBlockInfo,
  targetParentType: string,
): PmNode {
  const schema = view.state.schema;
  const node = dragBlock.node;

  // Moving a list item to top-level doc: wrap in its original list container type
  if (targetParentType === 'doc' && LIST_ITEM_TYPES.has(node.type.name)) {
    const wrapperType = schema.nodes[dragBlock.parentType] || schema.nodes['bulletList'];
    if (wrapperType) {
      return wrapperType.create(null, node);
    }
  }

  // Moving listItem <-> taskItem between bullet/ordered list and taskList
  if (targetParentType === 'taskList' && node.type.name === 'listItem') {
    const taskItemType = schema.nodes['taskItem'];
    if (taskItemType) {
      return taskItemType.create({ checked: false }, node.content);
    }
  }
  if ((targetParentType === 'bulletList' || targetParentType === 'orderedList') && node.type.name === 'taskItem') {
    const listItemType = schema.nodes['listItem'];
    if (listItemType) {
      return listItemType.create(null, node.content);
    }
  }

  return node;
}

/**
 * Executes a single atomic ProseMirror transaction moving dragBlock to target.
 * Returns the inserted document position on success (or null if no-op/failed).
 * Supports Cmd+Z single-step undo and cleanly prunes empty parent lists.
 */
export function moveBlockAtomically(
  view: EditorView,
  dragBlock: HoveredBlockInfo,
  target: BlockDropTarget,
  scrollIntoView = false,
): number | null {
  if (target.isNoOp || (target.insertPos >= dragBlock.pos && target.insertPos <= dragBlock.end)) {
    return null;
  }

  const { state } = view;
  const nodeToInsert = adaptNodeForTarget(view, dragBlock, target.parentType);
  const tr = state.tr;

  // Determine exact deletion range: if removing the sole child of a list wrapper, remove the empty wrapper too
  let deleteFrom = dragBlock.pos;
  let deleteTo = dragBlock.end;
  if (dragBlock.depth > 1 && LIST_WRAPPER_TYPES.has(dragBlock.parentType)) {
    const parentNode = state.doc.nodeAt(dragBlock.parentPos);
    if (parentNode && parentNode.childCount === 1) {
      // Only remove parent list if target is outside this parent list
      const parentEnd = dragBlock.parentPos + parentNode.nodeSize;
      if (target.insertPos <= dragBlock.parentPos || target.insertPos >= parentEnd) {
        deleteFrom = dragBlock.parentPos;
        deleteTo = parentEnd;
      }
    }
  }

  tr.delete(deleteFrom, deleteTo);
  const mappedInsertPos = tr.mapping.map(target.insertPos);
  try {
    tr.insert(mappedInsertPos, nodeToInsert);
    view.dispatch(scrollIntoView ? tr.scrollIntoView() : tr);
    return mappedInsertPos;
  } catch {
    return null;
  }
}

export function moveBlockByStep(
  view: EditorView,
  block: HoveredBlockInfo,
  direction: -1 | 1,
): number | null {
  const { doc } = view.state;
  const parent = block.depth === 1 ? doc : doc.nodeAt(block.parentPos);
  if (!parent) return null;

  const baseOffset = block.depth === 1 ? 0 : block.parentPos + 1;
  let curIndex = -1;
  const spans: Array<{ pos: number; end: number }> = [];
  let off = baseOffset;
  for (let i = 0; i < parent.childCount; i++) {
    const child = parent.child(i);
    const s = off;
    const e = s + child.nodeSize;
    spans.push({ pos: s, end: e });
    if (s === block.pos) curIndex = i;
    off = e;
  }

  if (curIndex === -1) return null;
  const targetIndex = curIndex + direction;
  if (targetIndex < 0 || targetIndex >= spans.length) return null;

  const insertPos = direction < 0 ? spans[targetIndex].pos : spans[targetIndex].end;
  return moveBlockAtomically(
    view,
    block,
    {
      insertPos,
      parentPos: block.parentPos,
      parentType: block.parentType,
      depth: block.depth,
      y: 0,
      left: 0,
      width: 0,
    },
    true,
  );
}

export function duplicateBlockAtomically(view: EditorView, block: HoveredBlockInfo): boolean {
  try {
    const tr = view.state.tr.insert(block.end, block.node.copy(block.node.content));
    view.dispatch(tr.scrollIntoView());
    return true;
  } catch {
    return false;
  }
}

export function deleteBlockAtomically(view: EditorView, block: HoveredBlockInfo): boolean {
  const { state } = view;
  let from = block.pos;
  let to = block.end;
  if (block.depth > 1 && LIST_WRAPPER_TYPES.has(block.parentType)) {
    const parent = state.doc.nodeAt(block.parentPos);
    if (parent && parent.childCount === 1) {
      from = block.parentPos;
      to = block.parentPos + parent.nodeSize;
    }
  }
  const tr = state.tr.delete(from, to);
  view.dispatch(tr);
  return true;
}

export function insertBlockAfter(editor: Editor, block: HoveredBlockInfo): boolean {
  const { state, view } = editor;
  const schema = state.schema;
  const para = schema.nodes['paragraph']?.create();
  if (!para) return false;

  let newNode: PmNode = para;
  let cursorOffset = 1;

  if (block.nodeType === 'taskItem' && schema.nodes['taskItem']) {
    newNode = schema.nodes['taskItem'].create({ checked: false }, para);
    cursorOffset = 2;
  } else if (block.nodeType === 'listItem' && schema.nodes['listItem']) {
    newNode = schema.nodes['listItem'].create(null, para);
    cursorOffset = 2;
  }

  try {
    const tr = state.tr.insert(block.end, newNode);
    view.dispatch(tr);
    const targetCursorPos = Math.min(view.state.doc.content.size - 1, block.end + cursorOffset);
    editor.chain().focus().setTextSelection(targetCursorPos).run();
    return true;
  } catch {
    return false;
  }
}

export function turnBlockInto(editor: Editor, block: HoveredBlockInfo, kind: TurnIntoKind): void {
  const safeInside = Math.min(
    editor.state.doc.content.size - 1,
    block.pos + (LIST_ITEM_TYPES.has(block.nodeType) ? 2 : 1),
  );
  const chain = editor.chain().focus().setTextSelection(safeInside);

  // If currently inside a list and turning into a non-list block, lift out first
  const liftIfNeeded = (c: any) => {
    if (block.nodeType === 'taskItem') {
      return c.toggleTaskList();
    }
    if (block.nodeType === 'listItem') {
      return block.parentType === 'orderedList' ? c.toggleOrderedList() : c.toggleBulletList();
    }
    return c;
  };

  switch (kind) {
    case 'p':
      liftIfNeeded(chain).setParagraph().run();
      break;
    case 'h1':
      liftIfNeeded(chain).setHeading({ level: 1 }).run();
      break;
    case 'h2':
      liftIfNeeded(chain).setHeading({ level: 2 }).run();
      break;
    case 'h3':
      liftIfNeeded(chain).setHeading({ level: 3 }).run();
      break;
    case 'bullet':
      if (block.nodeType === 'taskItem') chain.toggleTaskList().toggleBulletList().run();
      else if (block.nodeType === 'listItem' && block.parentType === 'orderedList') chain.toggleBulletList().run();
      else if (block.nodeType !== 'listItem') chain.toggleBulletList().run();
      break;
    case 'ordered':
      if (block.nodeType === 'taskItem') chain.toggleTaskList().toggleOrderedList().run();
      else if (block.nodeType === 'listItem' && block.parentType === 'bulletList') chain.toggleOrderedList().run();
      else if (block.nodeType !== 'listItem') chain.toggleOrderedList().run();
      break;
    case 'todo':
      if (block.nodeType === 'listItem') liftIfNeeded(chain).toggleTaskList().run();
      else if (block.nodeType !== 'taskItem') chain.toggleTaskList().run();
      break;
    case 'quote':
      liftIfNeeded(chain).toggleBlockquote().run();
      break;
    case 'code':
      liftIfNeeded(chain).toggleCodeBlock().run();
      break;
  }
}

/**
 * 判断块是否为空白块（决定点击删除按钮时是“直接删除”还是“弹出毛玻璃二次确认”）：
 * - horizontalRule（分割线）不含用户输入正文，视作可直接删除
 * - image（图片）本身即有效内容，永远返回 false（需二次确认）
 * - rawHtmlBlock / rawMarkdownBlock 按 raw 属性判空
 * - 段落、标题、代码块、引用、列表项、表格：无非空白文本且不含图片等内联原子节点才视为空白
 */
export function isBlockNodeEmpty(node: PmNode | null | undefined): boolean {
  if (!node) return true;
  if (node.type.name === 'horizontalRule') return true;
  if (node.type.name === 'image') return false;
  if (node.type.name === 'rawHtmlBlock' || node.type.name === 'rawMarkdownBlock') {
    return String(node.attrs?.['raw'] || '').trim().length === 0;
  }
  if (node.textContent.trim().length > 0) {
    return false;
  }
  let hasInlineAtom = false;
  node.descendants((child) => {
    if (hasInlineAtom) return false;
    if (child.isAtom && !child.isText && child.type.name !== 'hardBreak') {
      hasInlineAtom = true;
      return false;
    }
    return true;
  });
  return !hasInlineAtom;
}

export function getBlockDeleteConfirmTitle(block: HoveredBlockInfo): string {
  switch (block.nodeType) {
    case 'table':
      return i18nT('note.block.confirm.table');
    case 'codeBlock':
      return i18nT('note.block.confirm.code');
    case 'blockquote':
      return i18nT('note.block.confirm.quote');
    case 'heading':
      return i18nT('note.block.confirm.heading');
    case 'listItem':
      return i18nT('note.block.confirm.listItem');
    case 'taskItem':
      return i18nT('note.block.confirm.taskItem');
    case 'rawHtmlBlock':
      return i18nT('note.block.confirm.html');
    case 'rawMarkdownBlock':
      return i18nT('note.block.confirm.markdown');
    default:
      if (block.badge === 'Image') {
        return i18nT('note.block.confirm.image');
      }
      return i18nT('note.block.confirm.paragraph');
  }
}
