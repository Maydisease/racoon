import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export type TableAlign = 'left' | 'center' | 'right' | null;

export interface ActiveTableContext {
  tablePos: number;
  tableEnd: number;
  tableNode: PmNode;
  tableDom: HTMLTableElement;
  wrapperDom: HTMLElement;
  rowCount: number;
  colCount: number;
  rowIndex: number;
  colIndex: number;
  cellDom: HTMLTableCellElement;
  colAlign: TableAlign;
}

export interface TableOverlayGeometry {
  tableTop: number;
  tableLeft: number;
  tableWidth: number;
  tableHeight: number;
  rowTop: number;
  rowHeight: number;
  rowHandleTop: number;
  rowHandleLeft: number;
  colLeft: number;
  colWidth: number;
  colHandleTop: number;
  colHandleLeft: number;
  gridBtnTop: number;
  gridBtnLeft: number;
}

export interface TableContentBounds {
  rowCount: number;
  colCount: number;
  minRows: number;
  minCols: number;
  hasAnyContent: boolean;
  occupiedMask: boolean[][];
}

export interface TableAxisSlot {
  targetIndex: number;
  linePos: number; // Y (relative to pageEl) for rows, X (relative to pageEl) for cols
  isNoOp: boolean;
}

function normalizeAlign(raw: unknown): TableAlign {
  if (raw === 'left' || raw === 'center' || raw === 'right') {
    return raw;
  }
  return null;
}

function findTablePosForDom(view: EditorView, tableDom: HTMLTableElement): number | null {
  try {
    const pos = view.posAtDOM(tableDom, 0);
    if (pos >= 0 && pos <= view.state.doc.content.size) {
      const $pos = view.state.doc.resolve(pos);
      for (let d = $pos.depth; d >= 1; d--) {
        if ($pos.node(d).type.name === 'table') {
          return $pos.before(d);
        }
      }
      if ($pos.nodeAfter?.type.name === 'table') {
        return pos;
      }
    }
  } catch {}

  // Fallback: match against top-level table nodes
  let found: number | null = null;
  view.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name === 'table') {
      const dom = view.nodeDOM(pos);
      if (dom === tableDom || (dom instanceof HTMLElement && dom.contains(tableDom))) {
        found = pos;
        return false;
      }
    }
    return node.type.name !== 'table';
  });
  return found;
}

function buildTableContext(
  view: EditorView,
  tablePos: number,
  tableDom: HTMLTableElement,
  rowIndex: number,
  colIndex: number,
): ActiveTableContext | null {
  const tableNode = view.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return null;

  const rowCount = tableNode.childCount;
  const colCount = rowCount > 0 ? tableNode.child(0).childCount : 0;
  if (rowCount === 0 || colCount === 0) return null;

  const safeRow = Math.max(0, Math.min(rowCount - 1, rowIndex));
  const safeCol = Math.max(0, Math.min(colCount - 1, colIndex));
  const trDom = tableDom.rows[safeRow];
  const cellDom = trDom?.cells[safeCol] as HTMLTableCellElement | undefined;
  if (!cellDom) return null;

  const wrapperDom = (tableDom.closest('.tableWrapper') as HTMLElement | null) || tableDom;
  const headerCell = tableNode.child(0).childCount > safeCol ? tableNode.child(0).child(safeCol) : null;
  const activeCell = tableNode.child(safeRow).childCount > safeCol ? tableNode.child(safeRow).child(safeCol) : null;
  const colAlign = normalizeAlign(activeCell?.attrs?.['align'] ?? headerCell?.attrs?.['align'] ?? null);

  return {
    tablePos,
    tableEnd: tablePos + tableNode.nodeSize,
    tableNode,
    tableDom,
    wrapperDom,
    rowCount,
    colCount,
    rowIndex: safeRow,
    colIndex: safeCol,
    cellDom,
    colAlign,
  };
}

/**
 * Strictly checks whether pointer (clientX, clientY) is inside a table's visible bounds
 * or its immediate handle zones (left row "...", top col "...", and ONLY the top-right
 * corner where the 24x24 grid-resizer button sits). Blank space to the right of the table
 * below the top-right button returns false.
 */
export function isPointInTableControlZone(
  tableDom: HTMLTableElement,
  clientX: number,
  clientY: number,
): boolean {
  const r = tableDom.getBoundingClientRect();
  let visLeft = r.left;
  let visRight = r.right;
  const wrapper = tableDom.closest('.tableWrapper') as HTMLElement | null;
  if (wrapper) {
    const wr = wrapper.getBoundingClientRect();
    visLeft = Math.max(visLeft, wr.left);
    visRight = Math.min(visRight, wr.right);
  }
  if (visRight <= visLeft || r.bottom <= r.top) {
    return false;
  }
  if (clientY < r.top - 22 || clientY > r.bottom + 4) {
    return false;
  }
  const rightAllow = clientY >= r.top - 12 && clientY <= r.top + 36 ? 36 : 4;
  return clientX >= visLeft - 16 && clientX <= visRight + rightAllow;
}

/**
 * Resolves the hovered table and active (rowIndex, colIndex) cell from pointer coordinates.
 * Strictly ignores coordinates landing on any other sibling block (e.g. a code block or paragraph
 * directly below the table) so adjacent blocks never have overlapping mouse/hover states.
 */
export function resolveTableContextAt(
  view: EditorView,
  clientX: number,
  clientY: number,
  expectedTablePos?: number,
): ActiveTableContext | null {
  const elAt = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  const cellEl = elAt?.closest('td, th') as HTMLTableCellElement | null;
  if (cellEl && view.dom.contains(cellEl)) {
    const tableDom = cellEl.closest('table') as HTMLTableElement | null;
    const trEl = cellEl.closest('tr') as HTMLTableRowElement | null;
    if (tableDom && trEl) {
      const tablePos = findTablePosForDom(view, tableDom);
      if (tablePos !== null && (expectedTablePos === undefined || tablePos === expectedTablePos)) {
        return buildTableContext(view, tablePos, tableDom, trEl.rowIndex, cellEl.cellIndex);
      }
    }
  }

  // If pointer is directly inside a non-table sibling block inside ProseMirror, never steal hover for a nearby table
  if (elAt && view.dom.contains(elAt)) {
    const insideTable = elAt.closest('table, .tableWrapper');
    if (!insideTable) {
      const otherBlock = elAt.closest(
        '.rc-pm-code-wrap, pre, p, h1, h2, h3, h4, h5, h6, blockquote, ul, ol, hr, .rc-raw-html-block, .rc-raw-md-block',
      );
      if (otherBlock && view.dom.contains(otherBlock)) {
        return null;
      }
    }
  }

  // Pointer is inside the table's immediate frame margin or handle zone (not on another block)
  const tables = view.dom.querySelectorAll('table');
  for (let i = 0; i < tables.length; i++) {
    const tableDom = tables[i] as HTMLTableElement;
    if (isPointInTableControlZone(tableDom, clientX, clientY)) {
      const tablePos = findTablePosForDom(view, tableDom);
      if (tablePos === null || (expectedTablePos !== undefined && tablePos !== expectedTablePos)) {
        continue;
      }

      let bestRow = 0;
      let bestRowDist = Infinity;
      for (let ri = 0; ri < tableDom.rows.length; ri++) {
        const rr = tableDom.rows[ri].getBoundingClientRect();
        const d = clientY < rr.top ? rr.top - clientY : clientY > rr.bottom ? clientY - rr.bottom : 0;
        if (d < bestRowDist) {
          bestRowDist = d;
          bestRow = ri;
        }
      }

      const row = tableDom.rows[bestRow];
      let bestCol = 0;
      let bestColDist = Infinity;
      if (row) {
        for (let ci = 0; ci < row.cells.length; ci++) {
          const cr = row.cells[ci].getBoundingClientRect();
          const d = clientX < cr.left ? cr.left - clientX : clientX > cr.right ? clientX - cr.right : 0;
          if (d < bestColDist) {
            bestColDist = d;
            bestCol = ci;
          }
        }
      }
      return buildTableContext(view, tablePos, tableDom, bestRow, bestCol);
    }
  }

  return null;
}

/**
 * Resolves the active table & cell from the current ProseMirror text selection.
 */
export function resolveTableContextFromSelection(view: EditorView): ActiveTableContext | null {
  const { $from } = view.state.selection;
  let tableDepth = -1;
  let rowDepth = -1;
  let cellDepth = -1;
  for (let d = $from.depth; d >= 1; d--) {
    const name = $from.node(d).type.name;
    if (cellDepth === -1 && (name === 'tableCell' || name === 'tableHeader')) cellDepth = d;
    else if (rowDepth === -1 && name === 'tableRow') rowDepth = d;
    else if (tableDepth === -1 && name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0 || rowDepth < 0 || cellDepth < 0) return null;

  const tablePos = $from.before(tableDepth);
  const rowIndex = $from.index(tableDepth);
  const colIndex = $from.index(rowDepth);
  const dom = view.nodeDOM(tablePos);
  const tableDom =
    dom instanceof HTMLTableElement
      ? dom
      : dom instanceof HTMLElement
        ? (dom.querySelector('table') as HTMLTableElement | null)
        : null;
  if (!tableDom) return null;

  return buildTableContext(view, tablePos, tableDom, rowIndex, colIndex);
}

/**
 * Computes zero-overlap page-relative coordinates for Notion-style table controls:
 * - Row handle (⋮) straddling the left border of `<table>` inside the rose-pink block frame
 * - Col handle (⋯) straddling the top border of `<table>` below the `Table` badge
 * - Right "+" Add Column strip just outside the right edge of the block frame
 * - Bottom "+" Add Row strip just below the bottom edge of the block frame
 */
export function computeTableOverlayGeometry(
  ctx: ActiveTableContext,
  pageEl: HTMLElement,
): TableOverlayGeometry | null {
  const pageRect = pageEl.getBoundingClientRect();
  const tableRect = ctx.tableDom.getBoundingClientRect();
  const wrapRect = ctx.wrapperDom.getBoundingClientRect();
  const rowEl = ctx.tableDom.rows[ctx.rowIndex];
  if (!rowEl) return null;

  const rowRect = rowEl.getBoundingClientRect();
  const cellRect = ctx.cellDom.getBoundingClientRect();

  // Clip horizontal coordinates to the visible wrapper viewport when a wide table scrolls horizontally
  const visLeftAbs = Math.max(tableRect.left, wrapRect.left);
  const visRightAbs = Math.min(tableRect.right, wrapRect.right);

  const tableTop = Math.round(tableRect.top - pageRect.top);
  const tableLeft = Math.round(visLeftAbs - pageRect.left);
  const tableRight = Math.round(visRightAbs - pageRect.left);
  const tableBottom = Math.round(tableRect.bottom - pageRect.top);
  const tableWidth = Math.max(40, tableRight - tableLeft);
  const tableHeight = Math.max(24, tableBottom - tableTop);

  const rowTop = Math.round(rowRect.top - pageRect.top);
  const rowBottom = Math.round(rowRect.bottom - pageRect.top);
  const rowHeight = Math.max(16, rowBottom - rowTop);

  const colLeftAbs = Math.max(cellRect.left, visLeftAbs);
  const colRightAbs = Math.min(cellRect.right, visRightAbs);
  const colLeft = Math.round(colLeftAbs - pageRect.left);
  const colRight = Math.round(colRightAbs - pageRect.left);
  const colWidth = Math.max(20, colRight - colLeft);

  // Dead-center straddling the table's flush left & top borders
  const rowHandleLeft = tableLeft - 7;
  const rowHandleTop = Math.round(rowTop + rowHeight / 2 - 13);

  const colHandleLeft = Math.round(colLeft + colWidth / 2 - 14);
  const colHandleTop = tableTop - 7;

  // Top-right grid dimension resizer trigger: sits neatly outside top-right corner (falls back above corner on full-width tables)
  const hasRightRoom = pageRect.width - tableRight >= 30;
  const gridBtnLeft = hasRightRoom ? tableRight + 6 : Math.max(tableLeft, tableRight - 22);
  const gridBtnTop = hasRightRoom ? tableTop : tableTop - 28;

  return {
    tableTop,
    tableLeft,
    tableWidth,
    tableHeight,
    rowTop,
    rowHeight,
    rowHandleTop,
    rowHandleLeft,
    colLeft,
    colWidth,
    colHandleTop,
    colHandleLeft,
    gridBtnTop,
    gridBtnLeft,
  };
}

/**
 * Collects vertical drop slots between data rows (row 0 is GFM header and stays pinned).
 */
export function collectTableRowDragSlots(
  tableDom: HTMLTableElement,
  sourceRow: number,
  pageRect: DOMRect,
): TableAxisSlot[] {
  const slots: TableAxisSlot[] = [];
  const total = tableDom.rows.length;
  for (let i = 1; i < total; i++) {
    const r = tableDom.rows[i].getBoundingClientRect();
    slots.push({
      targetIndex: i,
      linePos: Math.round(r.top - pageRect.top),
      isNoOp: i === sourceRow || i === sourceRow + 1,
    });
    if (i === total - 1) {
      slots.push({
        targetIndex: total,
        linePos: Math.round(r.bottom - pageRect.top),
        isNoOp: sourceRow === total - 1,
      });
    }
  }
  return slots;
}

/**
 * Collects horizontal drop slots between columns (0..colCount).
 */
export function collectTableColDragSlots(
  tableDom: HTMLTableElement,
  sourceCol: number,
  pageRect: DOMRect,
): TableAxisSlot[] {
  const slots: TableAxisSlot[] = [];
  const firstRow = tableDom.rows[0];
  if (!firstRow) return slots;
  const total = firstRow.cells.length;
  for (let i = 0; i < total; i++) {
    const r = firstRow.cells[i].getBoundingClientRect();
    slots.push({
      targetIndex: i,
      linePos: Math.round(r.left - pageRect.left),
      isNoOp: i === sourceCol || i === sourceCol + 1,
    });
    if (i === total - 1) {
      slots.push({
        targetIndex: total,
        linePos: Math.round(r.right - pageRect.left),
        isNoOp: sourceCol === total - 1,
      });
    }
  }
  return slots;
}

export function findNearestTableSlot(slots: TableAxisSlot[], coordInPage: number): TableAxisSlot | null {
  let best: TableAxisSlot | null = null;
  let bestDist = Infinity;
  for (const s of slots) {
    const d = Math.abs(s.linePos - coordInPage);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

// ==================== Atomic Single-Step ProseMirror Table Mutations ====================

function createEmptyCell(view: EditorView, isHeader: boolean, align: TableAlign): PmNode {
  const { schema } = view.state;
  const cellType = isHeader ? schema.nodes['tableHeader'] : schema.nodes['tableCell'];
  const para = schema.nodes['paragraph'].create();
  return cellType.create({ align }, para);
}

function getColumnAligns(tableNode: PmNode): TableAlign[] {
  const aligns: TableAlign[] = [];
  if (tableNode.childCount === 0) return aligns;
  const firstRow = tableNode.child(0);
  for (let c = 0; c < firstRow.childCount; c++) {
    aligns.push(normalizeAlign(firstRow.child(c).attrs?.['align']));
  }
  return aligns;
}

function findCellContentPos(tableNode: PmNode, tablePos: number, rowIdx: number, colIdx: number): number | null {
  if (rowIdx < 0 || rowIdx >= tableNode.childCount) return null;
  let offset = tablePos + 1;
  for (let r = 0; r < tableNode.childCount; r++) {
    const row = tableNode.child(r);
    if (r === rowIdx) {
      let cellOff = offset + 1;
      const safeCol = Math.max(0, Math.min(row.childCount - 1, colIdx));
      for (let c = 0; c < row.childCount; c++) {
        const cell = row.child(c);
        if (c === safeCol) {
          // +1 enters cell, +1 enters first paragraph inside cell
          return cellOff + 2;
        }
        cellOff += cell.nodeSize;
      }
    }
    offset += row.nodeSize;
  }
  return null;
}

function replaceTableAtomically(
  editor: Editor,
  tablePos: number,
  buildNextRows: (rows: PmNode[], aligns: TableAlign[], view: EditorView) => PmNode[] | null,
  focusCell?: { row: number; col: number },
): boolean {
  const { view } = editor;
  const tableNode = view.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;

  const rows: PmNode[] = [];
  tableNode.forEach((r) => rows.push(r));
  const aligns = getColumnAligns(tableNode);
  const nextRows = buildNextRows(rows, aligns, view);

  const tr = view.state.tr;
  const tableEnd = tablePos + tableNode.nodeSize;

  if (!nextRows || nextRows.length === 0 || nextRows[0].childCount === 0) {
    tr.delete(tablePos, tableEnd);
    view.dispatch(tr);
    return true;
  }

  const nextTable = tableNode.type.create(tableNode.attrs, nextRows);
  tr.replaceWith(tablePos, tableEnd, nextTable);

  if (focusCell) {
    const targetPos = findCellContentPos(
      nextTable,
      tablePos,
      Math.max(0, Math.min(nextTable.childCount - 1, focusCell.row)),
      Math.max(0, Math.min(nextTable.child(0).childCount - 1, focusCell.col)),
    );
    if (targetPos !== null && targetPos <= tr.doc.content.size) {
      try {
        tr.setSelection(TextSelection.near(tr.doc.resolve(targetPos)));
      } catch {}
    }
  }

  view.dispatch(tr);
  if (focusCell) {
    view.focus();
  }
  return true;
}

export function insertTableRowAt(
  editor: Editor,
  tablePos: number,
  insertIndex: number,
  focusCol = 0,
): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, aligns, view) => {
      const colCount = rows[0]?.childCount ?? 0;
      if (colCount === 0) return rows;
      // Keep GFM header row at index 0
      const safeIdx = Math.max(1, Math.min(rows.length, insertIndex));
      const cells: PmNode[] = [];
      for (let c = 0; c < colCount; c++) {
        cells.push(createEmptyCell(view, false, aligns[c] ?? null));
      }
      const newRow = view.state.schema.nodes['tableRow'].create(null, cells);
      const next = [...rows];
      next.splice(safeIdx, 0, newRow);
      return next;
    },
    { row: Math.max(1, insertIndex), col: focusCol },
  );
}

export function duplicateTableRowAt(editor: Editor, tablePos: number, rowIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, _aligns, view) => {
      if (rowIndex < 0 || rowIndex >= rows.length) return rows;
      const srcRow = rows[rowIndex];
      const cellType = view.state.schema.nodes['tableCell'];
      const clonedCells: PmNode[] = [];
      srcRow.forEach((cell) => {
        // Duplicated row below header is always a data row (`tableCell`)
        clonedCells.push(cellType.create({ ...cell.attrs }, cell.content));
      });
      const dupRow = srcRow.type.create(srcRow.attrs, clonedCells);
      const next = [...rows];
      next.splice(rowIndex + 1, 0, dupRow);
      return next;
    },
    { row: rowIndex + 1, col: 0 },
  );
}

export function clearTableRowAt(editor: Editor, tablePos: number, rowIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, aligns, view) => {
      if (rowIndex < 0 || rowIndex >= rows.length) return rows;
      const srcRow = rows[rowIndex];
      const isHeader = rowIndex === 0;
      const cleared: PmNode[] = [];
      for (let c = 0; c < srcRow.childCount; c++) {
        cleared.push(createEmptyCell(view, isHeader, aligns[c] ?? normalizeAlign(srcRow.child(c).attrs?.['align'])));
      }
      const next = [...rows];
      next[rowIndex] = srcRow.type.create(srcRow.attrs, cleared);
      return next;
    },
    { row: rowIndex, col: 0 },
  );
}

export function deleteTableRowAt(editor: Editor, tablePos: number, rowIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, _aligns, view) => {
      if (rows.length <= 1) return null;
      if (rowIndex < 0 || rowIndex >= rows.length) return rows;
      const next = [...rows];
      next.splice(rowIndex, 1);
      // If header row 0 was deleted, promote new row 0 cells to tableHeader so GFM stays valid
      if (rowIndex === 0 && next.length > 0) {
        const headerType = view.state.schema.nodes['tableHeader'];
        const promoted: PmNode[] = [];
        next[0].forEach((cell) => {
          promoted.push(headerType.create({ ...cell.attrs }, cell.content));
        });
        next[0] = next[0].type.create(next[0].attrs, promoted);
      }
      return next;
    },
    { row: Math.max(0, rowIndex - 1), col: 0 },
  );
}

export function moveTableRowAt(
  editor: Editor,
  tablePos: number,
  fromRow: number,
  targetInsertIndex: number,
): boolean {
  if (fromRow < 1) return false;
  let finalIdx = targetInsertIndex > fromRow ? targetInsertIndex - 1 : targetInsertIndex;
  finalIdx = Math.max(1, finalIdx);
  if (finalIdx === fromRow) return false;

  return replaceTableAtomically(
    editor,
    tablePos,
    (rows) => {
      if (fromRow >= rows.length) return rows;
      const clampedTarget = Math.max(1, Math.min(rows.length - 1, finalIdx));
      if (clampedTarget === fromRow) return rows;
      const next = [...rows];
      const [moved] = next.splice(fromRow, 1);
      next.splice(clampedTarget, 0, moved);
      return next;
    },
    { row: finalIdx, col: 0 },
  );
}

export function insertTableColumnAt(
  editor: Editor,
  tablePos: number,
  insertIndex: number,
  focusRow = 0,
): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, _aligns, view) => {
      if (rows.length === 0) return rows;
      const colCount = rows[0].childCount;
      const safeIdx = Math.max(0, Math.min(colCount, insertIndex));
      return rows.map((row, rIdx) => {
        const cells: PmNode[] = [];
        row.forEach((c) => cells.push(c));
        cells.splice(safeIdx, 0, createEmptyCell(view, rIdx === 0, null));
        return row.type.create(row.attrs, cells);
      });
    },
    { row: focusRow, col: insertIndex },
  );
}

export function duplicateTableColumnAt(editor: Editor, tablePos: number, colIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows) => {
      if (rows.length === 0) return rows;
      return rows.map((row) => {
        const cells: PmNode[] = [];
        row.forEach((c) => cells.push(c));
        if (colIndex >= 0 && colIndex < cells.length) {
          const src = cells[colIndex];
          cells.splice(colIndex + 1, 0, src.type.create({ ...src.attrs }, src.content));
        }
        return row.type.create(row.attrs, cells);
      });
    },
    { row: 0, col: colIndex + 1 },
  );
}

export function setTableColumnAlignAt(
  editor: Editor,
  tablePos: number,
  colIndex: number,
  align: TableAlign,
): boolean {
  return replaceTableAtomically(editor, tablePos, (rows) => {
    return rows.map((row) => {
      const cells: PmNode[] = [];
      row.forEach((c, _offset, idx) => {
        if (idx === colIndex) {
          cells.push(c.type.create({ ...c.attrs, align }, c.content));
        } else {
          cells.push(c);
        }
      });
      return row.type.create(row.attrs, cells);
    });
  });
}

export function clearTableColumnAt(editor: Editor, tablePos: number, colIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, aligns, view) => {
      return rows.map((row, rIdx) => {
        const cells: PmNode[] = [];
        row.forEach((c, _offset, idx) => {
          if (idx === colIndex) {
            cells.push(createEmptyCell(view, rIdx === 0, aligns[colIndex] ?? normalizeAlign(c.attrs?.['align'])));
          } else {
            cells.push(c);
          }
        });
        return row.type.create(row.attrs, cells);
      });
    },
    { row: 0, col: colIndex },
  );
}

export function deleteTableColumnAt(editor: Editor, tablePos: number, colIndex: number): boolean {
  return replaceTableAtomically(
    editor,
    tablePos,
    (rows) => {
      if (rows.length === 0 || rows[0].childCount <= 1) return null;
      return rows.map((row) => {
        const cells: PmNode[] = [];
        row.forEach((c, _offset, idx) => {
          if (idx !== colIndex) cells.push(c);
        });
        return row.type.create(row.attrs, cells);
      });
    },
    { row: 0, col: Math.max(0, colIndex - 1) },
  );
}

export function moveTableColumnAt(
  editor: Editor,
  tablePos: number,
  fromCol: number,
  targetInsertIndex: number,
): boolean {
  let finalIdx = targetInsertIndex > fromCol ? targetInsertIndex - 1 : targetInsertIndex;
  finalIdx = Math.max(0, finalIdx);
  if (finalIdx === fromCol) return false;

  return replaceTableAtomically(
    editor,
    tablePos,
    (rows) => {
      if (rows.length === 0) return rows;
      const colCount = rows[0].childCount;
      const clampedTarget = Math.max(0, Math.min(colCount - 1, finalIdx));
      if (fromCol < 0 || fromCol >= colCount || clampedTarget === fromCol) return rows;
      return rows.map((row) => {
        const cells: PmNode[] = [];
        row.forEach((c) => cells.push(c));
        const [moved] = cells.splice(fromCol, 1);
        cells.splice(clampedTarget, 0, moved);
        return row.type.create(row.attrs, cells);
      });
    },
    { row: 0, col: finalIdx },
  );
}

function isCellNonEmpty(cell: PmNode): boolean {
  if (cell.textContent.trim().length > 0) {
    return true;
  }
  let hasInlineAtom = false;
  cell.descendants((node) => {
    if (hasInlineAtom) return false;
    if (node.isAtom && !node.isText && node.type.name !== 'hardBreak') {
      hasInlineAtom = true;
      return false;
    }
    return true;
  });
  return hasInlineAtom;
}

/**
 * 分析表格内所有单元格的内容占用情况，计算“冻住有内容区域”的最小安全行列下界：
 * - minRows：至少 2（GFM 表格需保留表头 + 至少 1 行数据），且不得小于最后一个非空行号
 * - minCols：至少 1，且不得小于最后一个非空列号
 */
export function analyzeTableContentBounds(tableNode: PmNode): TableContentBounds {
  const rowCount = tableNode.childCount;
  const colCount = rowCount > 0 ? tableNode.child(0).childCount : 0;
  const occupiedMask: boolean[][] = [];
  let maxOccupiedRow = 0;
  let maxOccupiedCol = 0;

  for (let r = 0; r < rowCount; r++) {
    const row = tableNode.child(r);
    const maskRow: boolean[] = [];
    for (let c = 0; c < colCount; c++) {
      const cell = c < row.childCount ? row.child(c) : null;
      const occupied = cell ? isCellNonEmpty(cell) : false;
      maskRow.push(occupied);
      if (occupied) {
        if (r + 1 > maxOccupiedRow) maxOccupiedRow = r + 1;
        if (c + 1 > maxOccupiedCol) maxOccupiedCol = c + 1;
      }
    }
    occupiedMask.push(maskRow);
  }

  return {
    rowCount,
    colCount,
    minRows: Math.max(2, maxOccupiedRow),
    minCols: Math.max(1, maxOccupiedCol),
    hasAnyContent: maxOccupiedRow > 0 || maxOccupiedCol > 0,
    occupiedMask,
  };
}

/**
 * 按目标行列数原子调整表格尺寸：
 * - 内部二次校验内容占用下界（minRows / minCols），绝不裁切任何包含内容的单元格
 * - 扩展时自动继承各列对齐属性并补齐表头/数据空单元格
 */
export function resizeTableDimensionsAt(
  editor: Editor,
  tablePos: number,
  targetRows: number,
  targetCols: number,
): boolean {
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;
  const bounds = analyzeTableContentBounds(tableNode);
  const safeRows = Math.max(bounds.minRows, Math.min(20, Math.round(targetRows)));
  const safeCols = Math.max(bounds.minCols, Math.min(20, Math.round(targetCols)));
  if (safeRows === bounds.rowCount && safeCols === bounds.colCount) {
    return false;
  }

  return replaceTableAtomically(
    editor,
    tablePos,
    (rows, aligns, view) => {
      if (rows.length === 0) return rows;
      const rowType = rows[0].type;
      const nextRows: PmNode[] = [];
      for (let r = 0; r < safeRows; r++) {
        const isHeader = r === 0;
        if (r < rows.length) {
          const existingRow = rows[r];
          const cells: PmNode[] = [];
          for (let c = 0; c < safeCols; c++) {
            if (c < existingRow.childCount) {
              cells.push(existingRow.child(c));
            } else {
              cells.push(createEmptyCell(view, isHeader, aligns[c] ?? null));
            }
          }
          nextRows.push(existingRow.type.create(existingRow.attrs, cells));
        } else {
          const cells: PmNode[] = [];
          for (let c = 0; c < safeCols; c++) {
            cells.push(createEmptyCell(view, false, aligns[c] ?? null));
          }
          nextRows.push(rowType.create(null, cells));
        }
      }
      return nextRows;
    },
    { row: 0, col: 0 },
  );
}
