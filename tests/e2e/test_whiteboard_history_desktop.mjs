#!/usr/bin/env node
/**
 * Strict Desktop Whiteboard Diff-Based Undo/Redo & Yjs Collab Sync Unit Test.
 * Transpiles & executes the real `src/app/modules/whiteboard/whiteboard-history.ts` via TypeScript + real Yjs!
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const Y = require('yjs');

// Transpile real Desktop whiteboard-history.ts in-memory
const tsSrc = fs.readFileSync('src/app/modules/whiteboard/whiteboard-history.ts', 'utf8');
const jsOut = ts.transpileModule(tsSrc, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const mod = { exports: {} };
new Function('exports', 'module', 'require', jsOut)(mod.exports, mod, require);
const { computeWhiteboardHistoryDelta, applyWhiteboardHistoryDelta } = mod.exports;

const mkStroke = (id, x = 10) => ({
  id, tool: 'pen', color: '#F59E0B', width: 3, opacity: 1,
  points: [{ x, y: 10 }, { x: x + 40, y: 50 }],
});
const mkNode = (id, x = 100, text = 'Hi') => ({
  id, type: 'sticky', x, y: 100, width: 200, height: 140, zIndex: 10,
  data: { text, color: 'amber' },
});
const mkDoc = (nodes = [], edges = [], strokes = []) => ({
  version: 1, nodes, edges, strokes, settings: { showGrid: true },
});

// 1. Existing board -> draw 3 strokes -> undo 2 -> redo 1 -> undo 2
{
  let doc = mkDoc([mkNode('n0')], [], [mkStroke('s_existing')]);
  const undoStack = [];
  const redoStack = [];
  const commit = (next) => {
    const d = computeWhiteboardHistoryDelta(doc, next);
    if (d) { undoStack.push(d); redoStack.length = 0; }
    doc = next;
  };
  const undo = () => {
    const d = undoStack.pop();
    if (!d) return;
    redoStack.push(d);
    doc = applyWhiteboardHistoryDelta(doc, d, 'undo');
  };
  const redo = () => {
    const d = redoStack.pop();
    if (!d) return;
    undoStack.push(d);
    doc = applyWhiteboardHistoryDelta(doc, d, 'redo');
  };

  commit({ ...doc, strokes: [...doc.strokes, mkStroke('s1', 20)] });
  commit({ ...doc, strokes: [...doc.strokes, mkStroke('s2', 40)] });
  commit({ ...doc, strokes: [...doc.strokes, mkStroke('s3', 60)] });
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing', 's1', 's2', 's3']);

  undo();
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing', 's1', 's2']);
  undo();
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing', 's1']);
  redo();
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing', 's1', 's2']);
  undo();
  undo();
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing']);
  // Extra undo on empty stack is safe no-op
  undo();
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_existing']);
  console.log('[PASS] [Desktop-History] 1. Existing board draw -> undo -> redo -> undo exact stroke IDs');
}

// 2. Concurrent remote peer stroke arrives BETWEEN local draws -> local Undo MUST NOT wipe remote stroke!
{
  let doc = mkDoc([mkNode('n0')], [], [mkStroke('s_init')]);
  const undoStack = [];
  const redoStack = [];
  const commitLocal = (next) => {
    const d = computeWhiteboardHistoryDelta(doc, next);
    assert.ok(d, 'Expected non-null delta');
    undoStack.push(d);
    redoStack.length = 0;
    doc = next;
  };

  commitLocal({ ...doc, strokes: [...doc.strokes, mkStroke('s_local_1')] });
  // Remote PWA peer adds s_remote_pwa and n_remote_pwa directly to live doc (not pushed to local undoStack!)
  doc = {
    ...doc,
    nodes: [...doc.nodes, mkNode('n_remote_pwa', 400, 'From iPhone')],
    strokes: [...doc.strokes, mkStroke('s_remote_pwa', 200)],
  };
  commitLocal({ ...doc, strokes: [...doc.strokes, mkStroke('s_local_2')] });
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_init', 's_local_1', 's_remote_pwa', 's_local_2']);

  // Undo local stroke 2
  const d2 = undoStack.pop(); redoStack.push(d2);
  doc = applyWhiteboardHistoryDelta(doc, d2, 'undo');
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_init', 's_local_1', 's_remote_pwa']);
  assert.equal(doc.nodes.length, 2, 'Remote node must survive undo #1');

  // Undo local stroke 1 -> MUST preserve s_remote_pwa & n_remote_pwa!
  const d1 = undoStack.pop(); redoStack.push(d1);
  doc = applyWhiteboardHistoryDelta(doc, d1, 'undo');
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_init', 's_remote_pwa']);
  assert.deepEqual(doc.nodes.map((n) => n.id), ['n0', 'n_remote_pwa']);

  // Redo local stroke 1 -> adds ONLY s_local_1 back without duplicating s_remote_pwa
  const r1 = redoStack.pop(); undoStack.push(r1);
  doc = applyWhiteboardHistoryDelta(doc, r1, 'redo');
  assert.deepEqual(doc.strokes.map((s) => s.id), ['s_init', 's_remote_pwa', 's_local_1']);
  console.log('[PASS] [Desktop-History] 2. Local Undo/Redo preserves concurrent remote peer strokes & nodes');
}

// 3. No-op mutation returns null delta (never pollutes undoStack) & Eraser undo restores exact removed strokes
{
  let doc = mkDoc([mkNode('n1', 100)], [], [mkStroke('s1'), mkStroke('s2'), mkStroke('s3')]);
  assert.equal(computeWhiteboardHistoryDelta(doc, { ...doc, strokes: doc.strokes.slice() }), null);

  // Erase s2
  const erasedDoc = { ...doc, strokes: doc.strokes.filter((s) => s.id !== 's2') };
  const eraseDelta = computeWhiteboardHistoryDelta(doc, erasedDoc);
  assert.ok(eraseDelta?.strokes);
  assert.deepEqual(eraseDelta.strokes.removed.map((s) => s.id), ['s2']);

  // Remote peer adds s4 while s2 is erased
  let live = { ...erasedDoc, strokes: [...erasedDoc.strokes, mkStroke('s4')] };
  // Undo erase -> restores s2 while keeping s4!
  live = applyWhiteboardHistoryDelta(live, eraseDelta, 'undo');
  assert.deepEqual(live.strokes.map((s) => s.id).sort(), ['s1', 's2', 's3', 's4']);
  // Redo erase -> removes ONLY s2, keeps s4!
  live = applyWhiteboardHistoryDelta(live, eraseDelta, 'redo');
  assert.deepEqual(live.strokes.map((s) => s.id).sort(), ['s1', 's3', 's4']);
  console.log('[PASS] [Desktop-History] 3. No-op guard & Eraser Undo/Redo with concurrent strokes');
}

// 4. Deep-clone isolation: mutating node/stroke after recording delta NEVER corrupts undo history
{
  const n1 = mkNode('n1', 100, 'Original');
  const before = mkDoc([n1], [], []);
  const n1Moved = { ...n1, x: 250, data: { ...n1.data, text: 'Edited' } };
  const after = mkDoc([n1Moved], [], []);
  const delta = computeWhiteboardHistoryDelta(before, after);
  // Mutate original objects post-facto
  n1.x = 9999;
  n1Moved.data.text = 'CORRUPTED';
  const undone = applyWhiteboardHistoryDelta(after, delta, 'undo');
  assert.equal(undone.nodes[0].x, 100);
  assert.equal(undone.nodes[0].data.text, 'Original');
  const redone = applyWhiteboardHistoryDelta(undone, delta, 'redo');
  assert.equal(redone.nodes[0].x, 250);
  assert.equal(redone.nodes[0].data.text, 'Edited');
  console.log('[PASS] [Desktop-History] 4. Deep-clone isolation against post-facto object mutation');
}

// 5. Real Yjs CRDT verification: Desktop Undo deletion propagates cleanly & NEVER resurrects on peer reconnect HELLO!
{
  const roomDoc = new Y.Doc();
  roomDoc.getMap('strokes').set('s_existing', JSON.stringify(mkStroke('s_existing')));
  roomDoc.getMap('strokes').set('s_old_stale', JSON.stringify(mkStroke('s_old_stale')));
  roomDoc.getMap('meta').set('updatedAt', 1000);

  // Desktop opens board (has s_existing in SQLite, s_old_stale was undone earlier), draws s1 & s2, then undoes s2 BEFORE onReady
  const desktopYDoc = new Y.Doc();
  Y.applyUpdate(desktopYDoc, Y.encodeStateAsUpdate(roomDoc), 'remote-init');
  // Simulate pre-ready pending deletion of s_old_stale + authoritative solo sync (updatedAt 2000 > 1000)
  desktopYDoc.transact(() => {
    const m = desktopYDoc.getMap('strokes');
    m.set('s1', JSON.stringify(mkStroke('s1')));
    m.delete('s_old_stale');
    desktopYDoc.getMap('meta').set('updatedAt', 2000);
  }, 'local-wb');

  // Now simulate server re-sending old HELLO snapshot during a reconnect!
  Y.applyUpdate(desktopYDoc, Y.encodeStateAsUpdate(roomDoc), 'remote-init');
  assert.deepEqual(Array.from(desktopYDoc.getMap('strokes').keys()).sort(), ['s1', 's_existing']);
  console.log('[PASS] [Desktop-History] 5. Yjs CRDT DeleteSet blocks resurrection on reconnect HELLO');
}

console.log('\n=== DESKTOP WHITEBOARD HISTORY & YJS UNDO/REDO TESTS (5/5): PASSED! ===');
