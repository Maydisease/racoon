import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'racoon-table-ctrl-test-'));

try {
  execFileSync(
    path.resolve('node_modules/.bin/tsc'),
    [
      'src/app/modules/note/content/wysiwyg/table-controls.util.ts',
      '--outDir', tmpDir,
      '--module', 'ES2022',
      '--target', 'ES2022',
      '--moduleResolution', 'node',
      '--esModuleInterop',
      '--skipLibCheck',
      '--strict',
    ],
    { stdio: 'inherit' },
  );

  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.symlinkSync(path.resolve('node_modules'), path.join(tmpDir, 'node_modules'));

  const util = await import(
    pathToFileURL(path.join(tmpDir, 'table-controls.util.js')).href
  );

  const schema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'inline*' },
      text: { group: 'inline' },
      table: { group: 'block', content: 'tableRow+' },
      tableRow: { content: '(tableHeader | tableCell)+' },
      tableHeader: {
        content: 'paragraph+',
        attrs: { align: { default: null } },
      },
      tableCell: {
        content: 'paragraph+',
        attrs: { align: { default: null } },
      },
    },
  });

  function makeCell(isHeader, text, align = null) {
    const p = text ? schema.nodes.paragraph.create(null, schema.text(text)) : schema.nodes.paragraph.create();
    return (isHeader ? schema.nodes.tableHeader : schema.nodes.tableCell).create({ align }, [p]);
  }

  function createTableHarness(matrix) {
    const rows = matrix.map((rowVals, rIdx) =>
      schema.nodes.tableRow.create(
        null,
        rowVals.map((val) => makeCell(rIdx === 0, val)),
      ),
    );
    const doc = schema.nodes.doc.create(null, [schema.nodes.table.create(null, rows)]);
    let state = EditorState.create({ doc, schema });
    const view = {
      get state() {
        return state;
      },
      dispatch(tr) {
        state = state.apply(tr);
      },
      focus() {},
    };
    const editor = {
      view,
      get state() {
        return state;
      },
    };
    const snapshot = () => {
      const tbl = state.doc.child(0);
      const text = [];
      const aligns = [];
      for (let r = 0; r < tbl.childCount; r++) {
        const row = tbl.child(r);
        const rTxt = [];
        const rAlign = [];
        for (let c = 0; c < row.childCount; c++) {
          const cell = row.child(c);
          rTxt.push(cell.textContent);
          rAlign.push(cell.attrs.align);
        }
        text.push(rTxt);
        aligns.push(rAlign);
      }
      return { text, aligns, rowCount: tbl.childCount, colCount: tbl.child(0).childCount, tbl };
    };
    return { editor, snapshot };
  }

  // 1. Align column 0, 3, and 6 (regression test for ProseMirror Node.forEach (c, offset, idx) bug!)
  {
    const { editor, snapshot } = createTableHarness([
      ['H0', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
      ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
      ['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
    ]);
    assert.equal(util.setTableColumnAlignAt(editor, 0, 6, 'center'), true);
    assert.equal(util.setTableColumnAlignAt(editor, 0, 3, 'right'), true);
    assert.equal(util.setTableColumnAlignAt(editor, 0, 0, 'left'), true);
    const s = snapshot();
    for (let r = 0; r < 3; r++) {
      assert.equal(s.aligns[r][0], 'left', `row ${r} col 0 must be left`);
      assert.equal(s.aligns[r][3], 'right', `row ${r} col 3 must be right`);
      assert.equal(s.aligns[r][6], 'center', `row ${r} col 6 must be center`);
      assert.equal(s.aligns[r][1], null, `row ${r} col 1 must remain untouched`);
    }
  }

  // 2. Clear column 6 (rightmost) & column 2 without touching neighbors
  {
    const { editor, snapshot } = createTableHarness([
      ['H0', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
      ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
      ['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
    ]);
    assert.equal(util.clearTableColumnAt(editor, 0, 6), true);
    assert.equal(util.clearTableColumnAt(editor, 0, 2), true);
    const s = snapshot();
    assert.deepEqual(s.text, [
      ['H0', 'H1', '', 'H3', 'H4', 'H5', ''],
      ['A0', 'A1', '', 'A3', 'A4', 'A5', ''],
      ['B0', 'B1', '', 'B3', 'B4', 'B5', ''],
    ]);
  }

  // 3. Delete column 6 (rightmost) & column 2
  {
    const { editor, snapshot } = createTableHarness([
      ['H0', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
      ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
    ]);
    assert.equal(util.deleteTableColumnAt(editor, 0, 6), true);
    assert.equal(snapshot().colCount, 6);
    assert.equal(util.deleteTableColumnAt(editor, 0, 2), true);
    assert.deepEqual(snapshot().text, [
      ['H0', 'H1', 'H3', 'H4', 'H5'],
      ['A0', 'A1', 'A3', 'A4', 'A5'],
    ]);
  }

  // 4. Insert / duplicate / move columns & rows
  {
    const { editor, snapshot } = createTableHarness([
      ['H0', 'H1', 'H2'],
      ['R1C0', 'R1C1', 'R1C2'],
      ['R2C0', 'R2C1', 'R2C2'],
    ]);
    assert.equal(util.insertTableColumnAt(editor, 0, 1, 0), true);
    assert.equal(snapshot().colCount, 4);
    assert.equal(util.duplicateTableColumnAt(editor, 0, 0), true);
    assert.equal(snapshot().colCount, 5);
    assert.equal(util.insertTableRowAt(editor, 0, 2, 0), true);
    assert.equal(snapshot().rowCount, 4);
    assert.equal(util.clearTableRowAt(editor, 0, 1), true);
    assert.deepEqual(snapshot().text[1], ['', '', '', '', '']);
    assert.equal(util.deleteTableRowAt(editor, 0, 1), true);
    assert.equal(snapshot().rowCount, 3);
  }

  // 5. Frozen content floor + resizeTableDimensionsAt
  {
    const { editor, snapshot } = createTableHarness([
      ['H0', 'H1', '', ''],
      ['', '', '', ''],
      ['', 'DATA', '', ''],
      ['', '', '', ''],
    ]);
    const bounds = util.analyzeTableContentBounds(snapshot().tbl);
    assert.equal(bounds.minRows, 3, 'row 3 contains DATA -> minRows must freeze at 3');
    assert.equal(bounds.minCols, 2, 'col 2 contains DATA -> minCols must freeze at 2');
    assert.equal(bounds.hasAnyContent, true);

    // Attempt to shrink to 1x1 -> MUST clamp to 3x2 without losing DATA
    assert.equal(util.resizeTableDimensionsAt(editor, 0, 1, 1), true);
    const afterShrink = snapshot();
    assert.equal(afterShrink.rowCount, 3);
    assert.equal(afterShrink.colCount, 2);
    assert.equal(afterShrink.text[2][1], 'DATA');

    // Expand to 5x6
    assert.equal(util.resizeTableDimensionsAt(editor, 0, 5, 6), true);
    const afterGrow = snapshot();
    assert.equal(afterGrow.rowCount, 5);
    assert.equal(afterGrow.colCount, 6);
    assert.equal(afterGrow.text[2][1], 'DATA');
  }

  console.log('ALL 5 Table Controls & Frozen-Resize ProseMirror Tests PASSED!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
