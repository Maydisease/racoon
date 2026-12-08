import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import * as Y from 'yjs';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { history, undo } from '@tiptap/pm/history';
import { Schema } from '@tiptap/pm/model';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'racoon-wysiwyg-collab-test-'));

try {
  fs.symlinkSync(path.resolve('node_modules'), path.join(tmpDir, 'node_modules'));
  const outJs = path.join(tmpDir, 'collab-bundle.mjs');
  esbuild.buildSync({
    entryPoints: [path.resolve('src/app/share/markdown-ast/wysiwyg-collab.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outJs,
    external: ['yjs', '@tiptap/*'],
  });

  const collab = await import(pathToFileURL(outJs).href);

  // 1. Multi-hunk diff & concurrent Yjs CRDT merge (WYSIWYG Peer A + Monaco Peer B)
  {
    const initial = [
      '# Meeting Notes',
      '',
      'Paragraph one alpha.',
      '',
      'Paragraph two beta.',
      '',
      'Paragraph three gamma.',
    ].join('\n');

    const docA = new Y.Doc();
    const docB = new Y.Doc();
    docA.getText('content').insert(0, initial);
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Peer A (WYSIWYG) edits paragraph 1 while offline/concurrent
    const nextA = initial.replace('alpha.', 'alpha [edited by WYSIWYG].');
    // Peer B (Monaco) edits paragraph 3 concurrently
    const nextB = initial.replace('gamma.', 'gamma [edited by Monaco].');

    collab.applyMultiHunkDiffToYText(docA.getText('content'), nextA, 'local-editor');
    collab.applyMultiHunkDiffToYText(docB.getText('content'), nextB, 'local-editor');

    // Sync bidirectionally
    const uA = Y.encodeStateAsUpdate(docA);
    const uB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, uB);
    Y.applyUpdate(docB, uA);

    const mergedA = docA.getText('content').toString();
    const mergedB = docB.getText('content').toString();
    assert.equal(mergedA, mergedB, 'Both CRDT peers must converge identically');
    assert(mergedA.includes('alpha [edited by WYSIWYG].'), 'WYSIWYG edit must survive');
    assert(mergedA.includes('gamma [edited by Monaco].'), 'Monaco edit must survive');

    // Also verify two disjoint edits in a SINGLE snapshot diff produce 2 separate ops
    const twoEdits = initial
      .replace('Meeting Notes', 'Design Spec')
      .replace('gamma.', 'delta.');
    const ops = collab.computeTextDiffOps(initial, twoEdits);
    assert.equal(ops.length, 2, 'Two disjoint line edits must produce 2 disjoint ops (not 1 giant replacement)');
    console.log('PASS 1: Multi-hunk LCS diff & concurrent Yjs CRDT convergence');
  }

  // 2. Three-way IME concurrent merge (local Chinese IME + concurrent remote edit above)
  {
    const base = '第一段原文\n\n第二段原文\n\n第三段：';
    const remote = '【远端补充】第一段原文\n\n第二段原文\n\n第三段：';
    const local = '第一段原文\n\n第二段原文\n\n第三段：你好世界';
    const merged = collab.threeWayMergeMarkdown(base, local, remote);
    assert.equal(
      merged,
      '【远端补充】第一段原文\n\n第二段原文\n\n第三段：你好世界',
      'IME 3-way merge must keep both remote prefix and local Chinese commit',
    );
    console.log('PASS 2: Concurrent IME 3-way merge');
  }

  // 3. Incremental ProseMirror patch preserves local caret position & undo stack
  {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        heading: {
          group: 'block',
          content: 'inline*',
          attrs: { level: { default: 1 } },
          toDOM: (n) => ['h' + n.attrs.level, 0],
        },
        paragraph: {
          group: 'block',
          content: 'inline*',
          toDOM: () => ['p', 0],
        },
        text: { group: 'inline' },
      },
      marks: {
        bold: { toDOM: () => ['strong', 0] },
      },
    });

    const md0 = '# Intro\n\nFirst paragraph.\n\nSecond paragraph.';
    const doc0 = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Intro' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'First paragraph.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second paragraph.' }] },
      ],
    });

    let state = EditorState.create({
      doc: doc0,
      plugins: [history()],
    });
    const fakeView = {
      get state() {
        return state;
      },
      dispatch(tr) {
        state = state.apply(tr);
      },
    };

    // Place local caret at end of "Second paragraph." and perform a local undoable edit
    const endPos = state.doc.content.size - 1;
    fakeView.dispatch(state.tr.setSelection(TextSelection.create(state.doc, endPos)));
    fakeView.dispatch(state.tr.insertText(' LOCAL'));
    assert(state.doc.textContent.endsWith('Second paragraph. LOCAL'));
    const textBeforeCaret = () => {
      const $p = state.selection.$from;
      return $p.parent.textContent.slice(0, $p.parentOffset);
    };
    assert.equal(textBeforeCaret(), 'Second paragraph. LOCAL');

    // Now remote peer inserts a brand new paragraph ABOVE "First paragraph."
    const mdRemote = '# Intro\n\nRemote banner inserted above!\n\nFirst paragraph.\n\nSecond paragraph. LOCAL';
    const res = collab.applyRemoteMarkdownPatch(fakeView, mdRemote);
    assert.equal(res.applied, true, 'Remote incremental patch must apply');
    assert(res.insertedRanges.length > 0, 'Remote patch must report inserted range for highlighter flash');
    assert.equal(
      textBeforeCaret(),
      'Second paragraph. LOCAL',
      'Local caret must stay locked onto "Second paragraph. LOCAL" after remote insertion above',
    );

    // Trigger local undo (⌘Z) -> must undo ONLY " LOCAL", keeping "Remote banner inserted above!"
    const didUndo = undo(state, (tr) => fakeView.dispatch(tr));
    assert.equal(didUndo, true, 'Local undo history must survive remote patch');
    assert(
      state.doc.textContent.includes('Remote banner inserted above!'),
      'Local undo must NOT revert remote peer edit',
    );
    assert(
      !state.doc.textContent.includes('LOCAL'),
      'Local undo must revert local edit',
    );
    console.log('PASS 3: Incremental PM patch preserves caret mapping & local undo history');
  }

  // 4. Bidirectional Markdown Offset <-> ProseMirror Position mapping
  {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        heading: { group: 'block', content: 'inline*', attrs: { level: { default: 1 } } },
        paragraph: { group: 'block', content: 'inline*' },
        text: { group: 'inline' },
      },
      marks: {
        bold: {},
      },
    });
    const md = '# Title\n\nHello **world** today';
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hello ' },
            { type: 'text', text: 'world', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' today' },
          ],
        },
      ],
    });
    const map = collab.buildMdPmOffsetMap(doc, md);
    // Locate "world" in markdown (md.indexOf('world') === 17)
    const mdWorldStart = md.indexOf('world');
    const pmWorldStart = collab.mdOffsetToPmPos(doc, map, mdWorldStart);
    const pmWorldMid = collab.mdOffsetToPmPos(doc, map, mdWorldStart + 2);
    assert.equal(pmWorldMid - pmWorldStart, 2, '2-char offset inside bold text must map to exact 2-pos PM delta');
    assert.equal(
      collab.pmPosToMdOffset(map, pmWorldMid),
      mdWorldStart + 2,
      'Round-trip pmPosToMdOffset must return exact Markdown offset inside **world**',
    );
    const lc = collab.mdOffsetToLineCol(md, mdWorldStart + 2);
    assert.deepEqual(lc, { line: 3, column: 11 }, 'Line/col calculation must match Monaco 1-based coordinates');
    console.log('PASS 4: Bidirectional Markdown offset <-> PM pos & line/col mapping');
  }

  console.log('ALL 4 WYSIWYG Collab Engine Tests PASSED!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
