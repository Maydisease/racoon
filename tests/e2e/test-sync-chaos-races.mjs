#!/usr/bin/env node
/**
 * Sync & Collab Chaos / Stress / Boundary / Race-Condition Unit & Integration Suite
 *
 * Loads the REAL production cloud/web-shell/yjs.bundle.js, collab-core.js, and offline-sync.js
 * inside an isolated VM realm against a programmable Chaos Server (simulating 5G latency spikes,
 * out-of-order HTTP responses, transient 502/503/network drops, offline/online flapping,
 * divergent Yjs clientIDs, live collab Y.Doc updates, and 100-op randomized multi-device fuzzing).
 *
 * Run: node tests/e2e/test-sync-chaos-races.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_SHELL_DIR = path.resolve(__dirname, '../../cloud/web-shell');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Deterministic PRNG (Mulberry32) so chaos fuzz runs are 100% reproducible
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadRealWebShellRealm() {
  const storage = new Map();
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    TextEncoder,
    TextDecoder,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    crypto: crypto.webcrypto,
    navigator: { onLine: true },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(WEB_SHELL_DIR, 'yjs.bundle.js'), 'utf8'), sandbox, { filename: 'yjs.bundle.js' });
  vm.runInContext(fs.readFileSync(path.join(WEB_SHELL_DIR, 'collab-core.js'), 'utf8'), sandbox, { filename: 'collab-core.js' });
  vm.runInContext(fs.readFileSync(path.join(WEB_SHELL_DIR, 'offline-sync.js'), 'utf8'), sandbox, { filename: 'offline-sync.js' });
  return sandbox;
}

class ChaosSyncServer {
  constructor() {
    this.rev = 0;
    this.store = new Map(); // key -> { rev, ciphertext_b64, deleted, updated_at, asset_refs }
    this.pushLog = [];
    this.conflictCount = 0;
    this.latencyFn = () => 12;
    this.errorFn = () => null;
    this.inFlight = 0;
    this.maxConcurrentInFlight = 0;
  }

  async handlePush(opts) {
    const body = JSON.parse(opts.body);
    const m = body.mutations[0];
    const key = `${m.entity_type}:${m.entity_id}`;
    const startTs = Date.now();
    this.inFlight += 1;
    if (this.inFlight > this.maxConcurrentInFlight) this.maxConcurrentInFlight = this.inFlight;
    try {
      const err = this.errorFn(m, this.pushLog.length);
      const waitMs = this.latencyFn(m, this.pushLog.length);
      if (waitMs > 0) await delay(waitMs);
      if (err) throw err;

      this.pushLog.push({
        key,
        entity_id: m.entity_id,
        base_rev: m.base_rev,
        force: m.force,
        deleted: m.deleted,
        updated_at: m.updated_at,
        asset_refs: m.asset_refs || null,
        startedAt: startTs,
        finishedAt: Date.now(),
      });

      const cur = this.store.get(key);
      if (!m.force && cur && m.base_rev !== cur.rev) {
        this.conflictCount += 1;
        return {
          applied: [],
          conflicts: [{
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            server_rev: cur.rev,
            deleted: cur.deleted,
            ciphertext_b64: cur.ciphertext_b64,
          }],
          latest_rev: this.rev,
        };
      }

      this.rev += 1;
      this.store.set(key, {
        rev: this.rev,
        ciphertext_b64: m.ciphertext_b64,
        deleted: Boolean(m.deleted),
        updated_at: m.updated_at,
        asset_refs: m.asset_refs || null,
      });
      return {
        applied: [{ entity_type: m.entity_type, entity_id: m.entity_id, rev: this.rev }],
        conflicts: [],
        latest_rev: this.rev,
      };
    } finally {
      this.inFlight -= 1;
    }
  }

  getRecord(key) {
    return this.store.get(key) || null;
  }

  getDecoded(key) {
    const rec = this.store.get(key);
    if (!rec || !rec.ciphertext_b64) return null;
    return JSON.parse(Buffer.from(rec.ciphertext_b64, 'base64').toString('utf8'));
  }

  seedRemote(key, obj, deleted = false) {
    this.rev += 1;
    const ciphertext_b64 = deleted ? '' : Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
    this.store.set(key, {
      rev: this.rev,
      ciphertext_b64,
      deleted,
      updated_at: Number(obj?.update_date || Date.now()),
      asset_refs: null,
    });
    return this.rev;
  }
}

function createHarness(server, opts = {}) {
  const sb = loadRealWebShellRealm();
  const state = {
    authProof: 'proof-1',
    saltB64: 'salt-1',
    latestRev: 0,
    outboxCount: 0,
    activeNoteHash: opts.activeNoteHash || null,
    cursorMap: new Map(),
    notes: new Map(),
  };
  const outbox = new Map();
  const toasts = [];
  const mergeEvents = [];
  const idbCache = {
    putOutbox: async (it) => outbox.set(it.k, it),
    getOutbox: async () => Array.from(outbox.values()),
    deleteOutbox: async (k) => outbox.delete(k),
    countOutbox: async () => outbox.size,
    putRecordsAndRev: async () => {},
  };
  const encryptRecord = async (_t, _id, obj) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
  const decryptRecord = async (_t, _id, b64) => JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));

  const editor = {
    title: '无标题笔记',
    content: '',
    editGen: 0,
    collabDoc: null, // Optional live Y.Doc simulating webCollab.session.doc
  };

  const ctrl = sb.RacoonOfflineSyncFactory.createController({
    $: () => null,
    state,
    idbCache,
    apiFetch: async (url, fetchOpts) => {
      assert.equal(url, '/api/sync/push');
      return server.handlePush(fetchOpts);
    },
    encryptRecord,
    decryptRecord,
    setCloudOnlineState: () => {},
    updateMobileHeader: () => {},
    showToast: (msg) => toasts.push(msg),
    publishWebSyncSignal: () => {},
    refreshQuota: () => {},
    refreshCacheStats: () => {},
    setActiveNoteContent: (txt) => { editor.content = txt; },
    applyMergedNoteToEditor: (payload) => {
      mergeEvents.push(payload);
      if (state.activeNoteHash !== payload.entityId) return false;
      // Live collab Y.Doc path (mirrors app.js Case 2)
      if (editor.collabDoc && payload.remoteYjsB64) {
        const beforeC = editor.collabDoc.getText('content').toString();
        const beforeT = editor.collabDoc.getText('title').toString();
        sb.Y.applyUpdate(editor.collabDoc, sb.RacoonCollab.b64ToU8(payload.remoteYjsB64), 'remote-merge');
        const afterC = editor.collabDoc.getText('content').toString();
        const afterT = editor.collabDoc.getText('title').toString();
        editor.content = afterC;
        editor.title = afterT || editor.title;
        return afterC !== beforeC || afterT !== beforeT;
      }
      // Offline / disconnected editGen-aware merge path (mirrors app.js Case 3)
      const userTypedMore = payload.editGen != null && editor.editGen !== payload.editGen;
      if (userTypedMore && payload.remoteYjsB64 && payload.localSnapYjsB64) {
        const liveLocalYjs = sb.RacoonCollab.advanceOfflineNoteYjsState(
          payload.localSnapYjsB64, payload.localSnapTitle, payload.localSnapContent, editor.title, editor.content
        );
        const reMerged = sb.RacoonCollab.mergeOfflineNoteYjsStates(liveLocalYjs, payload.remoteYjsB64);
        if (reMerged) {
          editor.content = reMerged.content;
          editor.title = reMerged.title || editor.title;
          return true;
        }
      }
      const changed = payload.content !== editor.content || payload.title !== editor.title;
      editor.content = payload.content;
      editor.title = payload.title;
      return changed;
    },
    syncFromCloud: async () => {},
    reconnectCollabOnResume: () => {},
  });

  return { sb, state, outbox, toasts, mergeEvents, editor, ctrl };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

async function main() {
  console.log('Running Sync & Collab Chaos / Boundary / Race Suite...');

  // 1. 5G High-Latency Burst Right After createNewNote (20 overlapping pushes)
  await test('1. 5G burst (20 rapid overlapping pushes right after createNewNote -> 0 self-conflicts)', async () => {
    const server = new ChaosSyncServer();
    const rng = makeRng(101);
    server.latencyFn = () => 8 + Math.floor(rng() * 25);
    const h = createHarness(server, { activeNoteHash: 'n-burst' });

    const chars = Array.from('如何拿到完整测试结果并防止回退跳动！');
    let yjs = '';
    let prev = '';
    const pushes = [];
    // Initial empty createNewNote push (no yjs)
    pushes.push(h.ctrl.pushMutation('note', 'n-burst', { hash: 'n-burst', title: '无标题笔记', content: '', update_date: 1000 }, false, { editGen: 0 }));

    let acc = '';
    for (let i = 0; i < chars.length; i++) {
      acc += chars[i];
      yjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState(yjs, '无标题笔记', prev, '无标题笔记', acc);
      prev = acc;
      h.editor.content = acc;
      h.editor.editGen = i + 1;
      pushes.push(h.ctrl.pushMutation(
        'note', 'n-burst',
        { hash: 'n-burst', title: '无标题笔记', content: acc, update_date: 1001 + i, yjs_state_b64: yjs },
        false,
        { editGen: i + 1 }
      ));
    }
    await Promise.all(pushes);

    assert.equal(server.conflictCount, 0, 'Zero self-conflicts expected');
    const revs = server.pushLog.map((p) => p.base_rev);
    assert.equal(revs[0], -1);
    for (let i = 1; i < revs.length; i++) {
      assert.equal(revs[i], i, `base_rev[${i}] should strictly advance`);
    }
    assert.equal(server.getDecoded('note:n-burst').content, chars.join(''));
    assert.equal(h.toasts.length, 0);
    assert.equal(h.mergeEvents.length, 0);
  });

  // 2. Multi-entity inverted RTT (per-entity serialization without cross-entity head-of-line blocking)
  await test('2. Multi-entity inverted RTT: same-note serialized, different notes run concurrently', async () => {
    const server = new ChaosSyncServer();
    // Note A is slow (60ms), Note B is fast (5ms)
    server.latencyFn = (m) => (m.entity_id === 'note-A' ? 60 : 5);
    const h = createHarness(server);

    const pA1 = h.ctrl.pushMutation('note', 'note-A', { hash: 'note-A', title: 'A', content: 'A1', update_date: 100 }, false);
    const pA2 = h.ctrl.pushMutation('note', 'note-A', { hash: 'note-A', title: 'A', content: 'A2', update_date: 200 }, false);
    const pB1 = h.ctrl.pushMutation('note', 'note-B', { hash: 'note-B', title: 'B', content: 'B1', update_date: 150 }, false);
    const pB2 = h.ctrl.pushMutation('note', 'note-B', { hash: 'note-B', title: 'B', content: 'B2', update_date: 250 }, false);
    await Promise.all([pA1, pA2, pB1, pB2]);

    assert.ok(server.maxConcurrentInFlight >= 2, 'Different entities should push in parallel');
    assert.equal(server.conflictCount, 0);
    assert.equal(server.getDecoded('note:note-A').content, 'A2');
    assert.equal(server.getDecoded('note:note-B').content, 'B2');
    // Note B must finish before Note A's second push finishes (proving no global lock bottleneck)
    const noteBFinish = server.pushLog.filter((p) => p.entity_id === 'note-B').map((p) => p.finishedAt);
    const noteAFinish = server.pushLog.filter((p) => p.entity_id === 'note-A').map((p) => p.finishedAt);
    assert.ok(noteBFinish[1] < noteAFinish[1], 'Fast note-B must not be blocked behind slow note-A');
  });

  // 3. Same-session older conflict with divergent Yjs clientIDs (exact 如何拿到拿到 repro)
  await test('3. Same-session older conflict with divergent Yjs clientIDs -> 0 text duplication, 0 toast', async () => {
    const server = new ChaosSyncServer();
    const h = createHarness(server, { activeNoteHash: 'n-dup' });
    const mySess = h.ctrl.getWriterSessionId();

    const doc1 = new h.sb.Y.Doc();
    doc1.clientID = 111111;
    doc1.getText('title').insert(0, '无标题笔记');
    doc1.getText('content').insert(0, '如何拿到');
    const r1 = server.seedRemote('note:n-dup', {
      hash: 'n-dup', title: '无标题笔记', content: '如何拿到', update_date: 2000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(doc1),
      __writer_session: mySess,
    });
    h.state.cursorMap.set('note:n-dup', r1 - 1); // Force conflict

    const doc2 = new h.sb.Y.Doc();
    doc2.clientID = 222222;
    doc2.getText('title').insert(0, '无标题笔记');
    doc2.getText('content').insert(0, '如何拿到结果');
    await h.ctrl.pushMutation('note', 'n-dup', {
      hash: 'n-dup', title: '无标题笔记', content: '如何拿到结果', update_date: 2500,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(doc2),
    }, false, { editGen: 3 });

    assert.equal(server.getDecoded('note:n-dup').content, '如何拿到结果');
    assert.equal(h.toasts.length, 0);
    assert.equal(h.mergeEvents.length, 0);
  });

  // 4. Same-session newer conflict (stale retry arrives after newer push)
  await test('4. Same-session newer server state -> stale retry never reverts server or editor', async () => {
    const server = new ChaosSyncServer();
    const h = createHarness(server, { activeNoteHash: 'n-stale' });
    const mySess = h.ctrl.getWriterSessionId();

    const docNew = new h.sb.Y.Doc();
    docNew.clientID = 333331;
    docNew.getText('content').insert(0, '最新已落库正文');
    const rNew = server.seedRemote('note:n-stale', {
      hash: 'n-stale', title: '无标题笔记', content: '最新已落库正文', update_date: 9000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(docNew),
      __writer_session: mySess,
    });
    h.state.cursorMap.set('note:n-stale', rNew - 1);

    const docOld = new h.sb.Y.Doc();
    docOld.clientID = 333332;
    docOld.getText('content').insert(0, '过时旧正文');
    await h.ctrl.pushMutation('note', 'n-stale', {
      hash: 'n-stale', title: '无标题笔记', content: '过时旧正文', update_date: 4000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(docOld),
    }, false, { editGen: 2 });

    assert.equal(server.getDecoded('note:n-stale').content, '最新已落库正文');
    assert.equal(h.state.cursorMap.get('note:n-stale'), rNew);
    assert.equal(h.toasts.length, 0);
  });

  // 5. Identical-text remote conflict -> no bogus merge toast & no text duplication
  await test('5. Identical-text remote conflict from another device -> silent convergence, 0 toast', async () => {
    const server = new ChaosSyncServer();
    const h = createHarness(server, { activeNoteHash: 'n-ident' });

    const docR = new h.sb.Y.Doc();
    docR.clientID = 444441;
    docR.getText('title').insert(0, '共同标题');
    docR.getText('content').insert(0, '一模一样的内容');
    const r1 = server.seedRemote('note:n-ident', {
      hash: 'n-ident', title: '共同标题', content: '一模一样的内容', update_date: 3000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(docR),
      __writer_session: 'other-mac',
    });
    h.state.cursorMap.set('note:n-ident', r1 - 1);

    const docL = new h.sb.Y.Doc();
    docL.clientID = 444442;
    docL.getText('title').insert(0, '共同标题');
    docL.getText('content').insert(0, '一模一样的内容');
    await h.ctrl.pushMutation('note', 'n-ident', {
      hash: 'n-ident', title: '共同标题', content: '一模一样的内容', update_date: 3100,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(docL),
    }, false, { editGen: 1 });

    assert.equal(server.getDecoded('note:n-ident').content, '一模一样的内容');
    assert.equal(h.toasts.length, 0);
  });

  // 6. Genuine remote conflict while user keeps typing during RTT (offline/disconnected path)
  await test('6. Genuine remote conflict + live typing during RTT (offline path) -> lossless merge', async () => {
    const server = new ChaosSyncServer();
    server.latencyFn = () => 40;
    const h = createHarness(server, { activeNoteHash: 'n-real-off' });

    const baseYjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState('', '周报', '第一行\n', '周报', '第一行\n');
    const macDoc = new h.sb.Y.Doc();
    macDoc.clientID = 555551;
    h.sb.Y.applyUpdate(macDoc, h.sb.RacoonCollab.b64ToU8(baseYjs));
    macDoc.getText('content').insert(0, '[Mac新增] ');
    const rMac = server.seedRemote('note:n-real-off', {
      hash: 'n-real-off', title: '周报', content: macDoc.getText('content').toString(), update_date: 5000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(macDoc),
      __writer_session: 'mac-desktop',
    });
    h.state.cursorMap.set('note:n-real-off', rMac - 1);

    const snapContent = '第一行\n手机第一句';
    const snapYjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState(baseYjs, '周报', '第一行\n', '周报', snapContent);
    h.editor.title = '周报';
    h.editor.content = snapContent;
    h.editor.editGen = 10;

    const p = h.ctrl.pushMutation('note', 'n-real-off', {
      hash: 'n-real-off', title: '周报', content: snapContent, update_date: 5100, yjs_state_b64: snapYjs,
    }, false, { editGen: 10 });

    // User keeps typing mid-RTT!
    await delay(10);
    h.editor.editGen = 11;
    h.editor.content = '第一行\n手机第一句+继续打字不丢失';

    await p;

    assert.equal(h.toasts.length, 1);
    assert.equal(h.toasts[0], '已自动合并多端离线修改');
    assert.ok(h.editor.content.includes('[Mac新增] '), `Missing Mac edit: ${h.editor.content}`);
    assert.ok(h.editor.content.includes('手机第一句+继续打字不丢失'), `Lost RTT keystrokes: ${h.editor.content}`);
  });

  // 7. Genuine remote conflict with live webCollab Y.Doc active
  await test('7. Genuine remote conflict with live webCollab Y.Doc -> Y.applyUpdate preserves live RTT typing', async () => {
    const server = new ChaosSyncServer();
    server.latencyFn = () => 40;
    const h = createHarness(server, { activeNoteHash: 'n-real-collab' });

    const baseYjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState('', '计划', 'Base\n', '计划', 'Base\n');
    const macDoc = new h.sb.Y.Doc();
    macDoc.clientID = 666661;
    h.sb.Y.applyUpdate(macDoc, h.sb.RacoonCollab.b64ToU8(baseYjs));
    macDoc.getText('content').insert(0, 'MacHeader\n');
    const rMac = server.seedRemote('note:n-real-collab', {
      hash: 'n-real-collab', title: '计划', content: macDoc.getText('content').toString(), update_date: 6000,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(macDoc),
      __writer_session: 'mac-desktop',
    });
    h.state.cursorMap.set('note:n-real-collab', rMac - 1);

    // Live mobile collab Y.Doc starts from base and adds MobileLine1
    const liveDoc = new h.sb.Y.Doc();
    liveDoc.clientID = 666662;
    h.sb.Y.applyUpdate(liveDoc, h.sb.RacoonCollab.b64ToU8(baseYjs));
    liveDoc.getText('content').insert(liveDoc.getText('content').length, 'MobileLine1');
    h.editor.collabDoc = liveDoc;
    h.editor.content = liveDoc.getText('content').toString();
    h.editor.title = '计划';
    h.editor.editGen = 20;

    const p = h.ctrl.pushMutation('note', 'n-real-collab', {
      hash: 'n-real-collab',
      title: '计划',
      content: liveDoc.getText('content').toString(),
      update_date: 6100,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(liveDoc),
    }, false, { editGen: 20 });

    // During RTT, user types into liveDoc!
    await delay(10);
    liveDoc.getText('content').insert(liveDoc.getText('content').length, '+LiveRTT');
    h.editor.content = liveDoc.getText('content').toString();
    h.editor.editGen = 21;

    await p;

    assert.equal(h.toasts.length, 1);
    assert.equal(h.toasts[0], '已自动合并多端离线修改');
    const finalLive = liveDoc.getText('content').toString();
    assert.ok(finalLive.includes('MacHeader\n'), `Missing remote MacHeader: ${finalLive}`);
    assert.ok(finalLive.includes('MobileLine1+LiveRTT'), `Lost live RTT edits: ${finalLive}`);
  });

  // 8. Offline -> Flapping 502/503 -> Reconnect flushOfflineOutbox racing with live pushMutation
  await test('8. Flapping 502/network errors + reconnect flushOfflineOutbox racing with live push', async () => {
    const server = new ChaosSyncServer();
    let failMode = true;
    server.errorFn = () => (failMode ? new Error('HTTP 502 Bad Gateway') : null);
    server.latencyFn = () => 15;
    const h = createHarness(server, { activeNoteHash: 'n-flap' });

    const y1 = h.sb.RacoonCollab.advanceOfflineNoteYjsState('', 'T', '', 'T', '离线草稿1');
    await h.ctrl.pushMutation('note', 'n-flap', { hash: 'n-flap', title: 'T', content: '离线草稿1', update_date: 1000, yjs_state_b64: y1 }, false);
    assert.equal(h.outbox.size, 1, 'Failed 502 push must enqueue into offline outbox');

    // Network comes back: flushOfflineOutbox AND a new live push race simultaneously!
    failMode = false;
    const y2 = h.sb.RacoonCollab.advanceOfflineNoteYjsState(y1, 'T', '离线草稿1', 'T', '离线草稿1+恢复后新字');
    const [flushed] = await Promise.all([
      h.ctrl.flushOfflineOutbox(true),
      h.ctrl.pushMutation('note', 'n-flap', { hash: 'n-flap', title: 'T', content: '离线草稿1+恢复后新字', update_date: 2000, yjs_state_b64: y2 }, false),
    ]);

    assert.ok(flushed === 0 || flushed === 1, `flushed should be 0 (superseded by live push) or 1, got ${flushed}`);
    assert.equal(h.outbox.size, 0, 'Outbox must drain completely');
    assert.equal(server.conflictCount, 0, 'Serialized outbox + live push must produce 0 self-conflicts');
    assert.equal(server.getDecoded('note:n-flap').content, '离线草稿1+恢复后新字');
  });

  // 9. Offline outbox flush vs concurrent remote device edit -> lossless CRDT merge
  await test('9. Offline outbox flush against concurrent remote Desktop edit -> lossless Yjs merge', async () => {
    const server = new ChaosSyncServer();
    const h = createHarness(server, { activeNoteHash: 'n-outbox-merge' });

    // Initial synced base
    const baseYjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState('', '协作', 'Intro\n', '协作', 'Intro\n');
    const baseRev = server.seedRemote('note:n-outbox-merge', {
      hash: 'n-outbox-merge', title: '协作', content: 'Intro\n', update_date: 1000,
      yjs_state_b64: baseYjs, __writer_session: 'init',
    });
    h.state.cursorMap.set('note:n-outbox-merge', baseRev);

    // Mobile goes offline and edits
    h.sb.navigator.onLine = false;
    const mobYjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState(baseYjs, '协作', 'Intro\n', '协作', 'Intro\nMobileOffline');
    h.editor.title = '协作';
    h.editor.content = 'Intro\nMobileOffline';
    await h.ctrl.pushMutation('note', 'n-outbox-merge', {
      hash: 'n-outbox-merge', title: '协作', content: 'Intro\nMobileOffline', update_date: 2000, yjs_state_b64: mobYjs,
    }, false);
    assert.equal(h.outbox.size, 1);

    // Meanwhile Desktop edits online
    const deskDoc = new h.sb.Y.Doc();
    deskDoc.clientID = 777771;
    h.sb.Y.applyUpdate(deskDoc, h.sb.RacoonCollab.b64ToU8(baseYjs));
    deskDoc.getText('content').insert(0, 'DesktopOnline\n');
    server.seedRemote('note:n-outbox-merge', {
      hash: 'n-outbox-merge', title: '协作', content: deskDoc.getText('content').toString(), update_date: 2500,
      yjs_state_b64: h.sb.RacoonCollab.exportDocStateB64(deskDoc), __writer_session: 'desktop-mac',
    });

    // Mobile comes back online and flushes outbox
    h.sb.navigator.onLine = true;
    const flushed = await h.ctrl.flushOfflineOutbox(true);
    assert.equal(flushed, 1);
    assert.equal(h.outbox.size, 0);
    const mergedText = server.getDecoded('note:n-outbox-merge').content;
    assert.ok(mergedText.includes('DesktopOnline\n'), `Missing Desktop edit: ${mergedText}`);
    assert.ok(mergedText.includes('MobileOffline'), `Missing Mobile offline edit: ${mergedText}`);
    assert.ok(h.editor.content.includes('DesktopOnline\n') && h.editor.content.includes('MobileOffline'));
  });

  // 10. Boundary inputs: empty, emoji/surrogates, IME transitions, delete-all -> retype, Markdown/images, delete race
  await test('10. Boundary inputs (empty, emoji, IME, delete-all->retype, image asset_refs, delete race)', async () => {
    const server = new ChaosSyncServer();
    server.latencyFn = () => 8;
    const h = createHarness(server, { activeNoteHash: 'n-bound' });

    const imgHash = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const seq = [
      { title: '无标题笔记', content: '' },
      { title: '无标题笔记', content: 'n' },
      { title: '无标题笔记', content: 'ni' },
      { title: '无标题笔记', content: '你好 🚀👨‍👩‍👧‍👦' },
      { title: '无标题笔记', content: '' }, // delete-all
      { title: '新标题✨', content: `| 列1 | 列2 |\n|---|---|\n| A | B |\n\n![图](${imgHash})` },
    ];
    let yjs = '';
    let prevT = '无标题笔记';
    let prevC = '';
    const pushes = [];
    for (let i = 0; i < seq.length; i++) {
      const { title, content } = seq[i];
      yjs = h.sb.RacoonCollab.advanceOfflineNoteYjsState(yjs, prevT, prevC, title, content);
      prevT = title;
      prevC = content;
      pushes.push(h.ctrl.pushMutation('note', 'n-bound', {
        hash: 'n-bound', title, content, update_date: 1000 + i, yjs_state_b64: yjs,
      }, false, { editGen: i }));
    }
    await Promise.all(pushes);
    assert.equal(server.conflictCount, 0);
    assert.equal(server.getDecoded('note:n-bound').title, '新标题✨');
    assert.ok(server.getDecoded('note:n-bound').content.includes(imgHash));
    assert.deepEqual(server.getRecord('note:n-bound').asset_refs, [imgHash], 'asset_refs extracted accurately');

    // Delete racing right after edit
    await Promise.all([
      h.ctrl.pushMutation('note', 'n-bound', { hash: 'n-bound', title: '新标题✨', content: '临删前编辑', update_date: 2000, yjs_state_b64: yjs }, false),
      h.ctrl.pushMutation('note', 'n-bound', null, true),
    ]);
    assert.equal(server.getRecord('note:n-bound').deleted, true, 'Final serialized delete must win cleanly');
    assert.equal(server.conflictCount, 0);
  });

  // 11. Deterministic 100-op Multi-Device Chaos Fuzz Stress Test (Mobile + Mac)
  await test('11. Deterministic 100-op Multi-Device Chaos Fuzz (Mobile + Mac random RTT, flaps & edits)', async () => {
    const server = new ChaosSyncServer();
    const rng = makeRng(20261209);
    server.latencyFn = () => 1 + Math.floor(rng() * 14);
    const mobile = createHarness(server, { activeNoteHash: 'n-fuzz' });
    const mac = createHarness(server, { activeNoteHash: 'n-fuzz' });

    const baseYjs = mobile.sb.RacoonCollab.advanceOfflineNoteYjsState('', 'Fuzz', 'START\n', 'Fuzz', 'START\n');
    const initRev = server.seedRemote('note:n-fuzz', {
      hash: 'n-fuzz', title: 'Fuzz', content: 'START\n', update_date: 100, yjs_state_b64: baseYjs, __writer_session: 'seed',
    });
    mobile.state.cursorMap.set('note:n-fuzz', initRev);
    mac.state.cursorMap.set('note:n-fuzz', initRev);

    const mobileDoc = new mobile.sb.Y.Doc();
    mobileDoc.clientID = 800001;
    mobile.sb.Y.applyUpdate(mobileDoc, mobile.sb.RacoonCollab.b64ToU8(baseYjs));
    mobile.editor.collabDoc = mobileDoc;
    mobile.editor.content = 'START\n';

    const macDoc = new mac.sb.Y.Doc();
    macDoc.clientID = 800002;
    mac.sb.Y.applyUpdate(macDoc, mac.sb.RacoonCollab.b64ToU8(baseYjs));
    mac.editor.collabDoc = macDoc;
    mac.editor.content = 'START\n';

    const committedTokens = [];
    const tasks = [];
    let ts = 200;

    for (let step = 0; step < 100; step++) {
      ts += 5;
      const isMobile = rng() < 0.65;
      const dev = isMobile ? mobile : mac;
      const doc = isMobile ? mobileDoc : macDoc;
      const token = `${isMobile ? 'M' : 'D'}${step};`;
      committedTokens.push(token);

      // Append unique token to this device's Y.Doc
      doc.getText('content').insert(doc.getText('content').length, token);
      dev.editor.content = doc.getText('content').toString();
      dev.editor.editGen += 1;

      const snapshot = {
        hash: 'n-fuzz',
        title: 'Fuzz',
        content: doc.getText('content').toString(),
        update_date: ts,
        yjs_state_b64: dev.sb.RacoonCollab.exportDocStateB64(doc),
      };
      // Occasionally simulate short offline drop on mobile
      if (isMobile && step % 17 === 0) {
        dev.sb.navigator.onLine = false;
        tasks.push(dev.ctrl.pushMutation('note', 'n-fuzz', snapshot, false, { editGen: dev.editor.editGen }));
        dev.sb.navigator.onLine = true;
      } else {
        tasks.push(dev.ctrl.pushMutation('note', 'n-fuzz', snapshot, false, { editGen: dev.editor.editGen }));
      }
      if (step % 7 === 0) await delay(2);
    }

    await Promise.all(tasks);
    // Final outbox flush & final sync push from both devices to verify full convergence
    mobile.sb.navigator.onLine = true;
    await mobile.ctrl.flushOfflineOutbox(true);
    await mac.ctrl.flushOfflineOutbox(true);

    // Final reconcile push from both devices so server + both Y.Docs converge 100%
    for (const [dev, doc] of [[mobile, mobileDoc], [mac, macDoc], [mobile, mobileDoc]]) {
      ts += 10;
      await dev.ctrl.pushMutation('note', 'n-fuzz', {
        hash: 'n-fuzz',
        title: 'Fuzz',
        content: doc.getText('content').toString(),
        update_date: ts,
        yjs_state_b64: dev.sb.RacoonCollab.exportDocStateB64(doc),
      }, false, { editGen: dev.editor.editGen });
    }

    const finalServer = server.getDecoded('note:n-fuzz').content;
    const finalMobile = mobileDoc.getText('content').toString();
    const finalMac = macDoc.getText('content').toString();

    assert.equal(finalMobile, finalServer, 'Mobile must converge with server');
    assert.equal(finalMac, finalServer, 'Mac must converge with server');
    for (const tok of committedTokens) {
      const occurrences = finalServer.split(tok).length - 1;
      assert.equal(occurrences, 1, `Token ${tok} must appear EXACTLY ONCE (found ${occurrences}, no loss and no duplication!)`);
    }
  });

  // 12. Stale outbox entry is automatically cleared when a newer live push succeeds first
  await test('12. Live push success clears stale outbox entry so old snapshot never replays later', async () => {
    const server = new ChaosSyncServer();
    const h = createHarness(server, { activeNoteHash: 'n-clear' });

    h.sb.navigator.onLine = false;
    await h.ctrl.pushMutation('note', 'n-clear', { hash: 'n-clear', title: 'T', content: '旧离线内容', update_date: 1000 }, false);
    assert.equal(h.outbox.size, 1);

    h.sb.navigator.onLine = true;
    await h.ctrl.pushMutation('note', 'n-clear', { hash: 'n-clear', title: 'T', content: '最新在线内容', update_date: 2000 }, false);
    assert.equal(h.outbox.size, 0, 'Stale outbox entry must be deleted after live push succeeds');

    const flushed = await h.ctrl.flushOfflineOutbox(true);
    assert.equal(flushed, 0);
    assert.equal(server.getDecoded('note:n-clear').content, '最新在线内容');
  });

  console.log(`\nALL ${passed} Sync & Collab Chaos / Boundary / Race Tests PASSED!`);
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
