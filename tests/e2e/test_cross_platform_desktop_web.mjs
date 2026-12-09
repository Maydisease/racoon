// True Cross-Platform Desktop-Stack (node_modules/yjs@13.6.33 + Desktop CollabSession protocol + Desktop WhiteboardCollabService CRDT)
// <-> Real Mock Cloudflare Worker (HELLO snapshot_b64/updates_b64 + D1 Push/Pull)
// <-> Real Web Chrome Browser (index.html + yjs.bundle.js + collab-core.js + whiteboard-web.js)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, webcrypto } from 'node:crypto';
import * as Y from '../../node_modules/yjs/dist/yjs.mjs';

const crypto = webcrypto;
const WEB_DIR = path.resolve(process.cwd(), 'cloud/web-shell');
const PORT = Number(process.env.MOCK_PORT || 47945);
const PASS = 'test-passphrase-2026';
const te = new TextEncoder();
const td = new TextDecoder();

function u8ToB64(u8) { return Buffer.from(u8).toString('base64'); }
function b64ToU8(s) { return new Uint8Array(Buffer.from(s, 'base64')); }
function hex(u8) { return Buffer.from(u8).toString('hex'); }

async function hkdf32(ikm, salt, info) {
  const baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode(info) }, baseKey, 256);
  return new Uint8Array(bits);
}

// Exact Desktop collab-crypto.ts encrypt/decrypt
async function encryptCollabFrame(key, roomId, frameType, plaintext) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, plaintext));
  const out = new Uint8Array(2 + 12 + ct.length);
  out[0] = 0x01; out[1] = frameType; out.set(nonce, 2); out.set(ct, 14);
  return out;
}
async function decryptCollabFrame(key, roomId, frameBytes) {
  const frameType = frameBytes[1];
  const nonce = frameBytes.subarray(2, 14);
  const ct = frameBytes.subarray(14);
  const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, ct));
  return { frameType, plaintext: pt };
}

// Exact Desktop whiteboard-collab.service.ts CRDT helpers
function sortByIdStable(arr) {
  return (Array.isArray(arr) ? arr : []).filter((it) => it && it.id).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function seedWhiteboardYDoc(yDoc, wbDoc, title) {
  const yN = yDoc.getMap('nodes'), yE = yDoc.getMap('edges'), yS = yDoc.getMap('strokes'), yM = yDoc.getMap('meta');
  for (const n of sortByIdStable(wbDoc.nodes)) yN.set(n.id, JSON.stringify(n));
  for (const e of sortByIdStable(wbDoc.edges)) yE.set(e.id, JSON.stringify(e));
  for (const s of sortByIdStable(wbDoc.strokes)) yS.set(s.id, JSON.stringify(s));
  yM.set('v', 1);
  if (title) yM.set('title', title);
  yM.set('showGrid', wbDoc.settings?.showGrid !== false);
}
function mergeLocalIntoYDoc(yDoc, localDoc, localTitle, overwriteExisting, origin = 'local-wb') {
  yDoc.transact(() => {
    const mergeMap = (yMap, items) => {
      for (const it of Array.isArray(items) ? items : []) {
        if (!it || !it.id) continue;
        if (overwriteExisting || !yMap.has(it.id)) {
          const s = JSON.stringify(it);
          if (yMap.get(it.id) !== s) yMap.set(it.id, s);
        }
      }
    };
    mergeMap(yDoc.getMap('nodes'), localDoc.nodes);
    mergeMap(yDoc.getMap('edges'), localDoc.edges);
    mergeMap(yDoc.getMap('strokes'), localDoc.strokes);
    const yM = yDoc.getMap('meta');
    if (yM.get('v') !== 1) yM.set('v', 1);
    if (localTitle && (overwriteExisting || !yM.get('title'))) yM.set('title', localTitle);
  }, origin);
}
function readWhiteboardDocFromYDoc(yDoc) {
  const yN = yDoc.getMap('nodes'), yE = yDoc.getMap('edges'), yS = yDoc.getMap('strokes'), yM = yDoc.getMap('meta');
  const nodes = []; yN.forEach((r) => { try { const o = JSON.parse(r); if (o?.id) nodes.push(o); } catch {} });
  const edges = []; yE.forEach((r) => { try { const o = JSON.parse(r); if (o?.id) edges.push(o); } catch {} });
  const strokes = []; yS.forEach((r) => { try { const o = JSON.parse(r); if (o?.id) strokes.push(o); } catch {} });
  return { title: String(yM.get('title') || ''), doc: { version: 1, nodes, edges, strokes, settings: { showGrid: yM.get('showGrid') !== false } } };
}

// Pure-node RFC 6455 helpers (Worker DO format: HELLO carries snapshot_b64 + updates_b64!)
function wsEncodeFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf);
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[0] = 0x80 | opcode; header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([header, payload]);
}
function makeControlFrame(frameType, obj) {
  const json = Buffer.from(JSON.stringify(obj), 'utf8');
  const out = Buffer.alloc(2 + json.length);
  out[0] = 0x01; out[1] = frameType; json.copy(out, 2);
  return out;
}

const salt = crypto.getRandomValues(new Uint8Array(16));
const iterations = 600000;
const pwKey = await crypto.subtle.importKey('raw', te.encode(PASS), 'PBKDF2', false, ['deriveBits']);
const pwSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, pwKey, 256));
const kekBytes = await hkdf32(pwSecret, salt, 'racoon-kek-v1');
const authProof = hex(await hkdf32(pwSecret, salt, 'racoon-auth-v1'));
const smk = crypto.getRandomValues(new Uint8Array(32));
const kek = await crypto.subtle.importKey('raw', kekBytes, 'AES-GCM', false, ['encrypt']);
const wrapIv = crypto.getRandomValues(new Uint8Array(12));
const wrapCt = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv, additionalData: te.encode('racoon-keyslot:v1:primary') }, kek, smk));
const wrappedFull = new Uint8Array(12 + wrapCt.length); wrappedFull.set(wrapIv, 0); wrappedFull.set(wrapCt, 12);

const recKeyBytes = await hkdf32(smk, salt, 'racoon-records-v1');
const recordKey = await crypto.subtle.importKey('raw', recKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
const assetKeyBytes = await hkdf32(smk, salt, 'racoon-assets-v1');
const assetKey = await crypto.subtle.importKey('raw', assetKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
const collabKeyBytes = await hkdf32(smk, salt, 'racoon-collab-v1');
const collabKey = await crypto.subtle.importKey('raw', collabKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

async function encryptAssetBlob(hash, rawBytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = te.encode(`racoon-asset:v1:${hash.toLowerCase()}`);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, assetKey, rawBytes));
  const out = new Uint8Array(4 + 12 + ct.length);
  out.set(te.encode('RCS1'), 0); out.set(iv, 4); out.set(ct, 16);
  return out;
}

async function encRec(entityType, entityId, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = te.encode(`racoon-e2ee:v1:${entityType}:${entityId}`);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, recordKey, te.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return u8ToB64(out);
}

async function decRec(entityType, entityId, b64) {
  const raw = b64ToU8(b64);
  const iv = raw.subarray(0, 12);
  const ct = raw.subarray(12);
  const aad = te.encode(`racoon-e2ee:v1:${entityType}:${entityId}`);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, recordKey, ct);
  return JSON.parse(td.decode(pt));
}

// Simulated real Desktop Client joined directly to the SAME Durable Object rooms via exact Desktop CollabSession logic!
const rooms = new Map();
function getRoom(roomId) {
  let r = rooms.get(roomId);
  if (!r) { r = { clients: new Set(), snapshot: null, updates: [] }; rooms.set(roomId, r); }
  return r;
}

const desktopState = {
  indexDoc: new Y.Doc(),
  indexEvents: [],
  boardId: null,
  boardDoc: null,
  boardPeers: new Map(),
  boardClient: null,
};

function broadcastFrom(room, sender, frameBuf) {
  for (const c of room.clients) {
    if (c === sender) continue;
    c.deliver(frameBuf);
  }
}

// Attach Desktop to board:_index immediately!
{
  const room = getRoom('board:_index');
  const peerId = 'desktop-mac-real';
  const yEvents = desktopState.indexDoc.getMap('events');
  yEvents.observe((ev) => {
    if (ev.transaction.origin === 'local-wb-index') return;
    ev.changes.keys.forEach((ch, key) => {
      if (ch.action === 'add' || ch.action === 'update') {
        const val = yEvents.get(key);
        if (val && val.id) desktopState.indexEvents.push(val);
      }
    });
  });
  const desktopIdxClient = {
    peerId,
    deliver: async (bytes) => {
      if (bytes[0] !== 0x01 || bytes[1] >= 0x10) return;
      try {
        const dec = await decryptCollabFrame(collabKey, 'board:_index', bytes);
        if (dec.frameType === 0x01 || dec.frameType === 0x02) {
          Y.applyUpdate(desktopState.indexDoc, dec.plaintext, 'remote');
        }
      } catch {}
    },
  };
  room.clients.add(desktopIdxClient);
}

async function desktopJoinBoard(boardId, initialDoc, initialTitle) {
  if (desktopState.boardClient && desktopState.boardId) {
    getRoom(`board:${desktopState.boardId}`).clients.delete(desktopState.boardClient);
  }
  const roomId = `board:${boardId}`;
  const room = getRoom(roomId);
  const yDoc = new Y.Doc();
  const peerId = 'desktop-mac-real';
  desktopState.boardId = boardId;
  desktopState.boardDoc = yDoc;
  desktopState.boardPeers.clear();

  const sendToRoom = async (frameType, plaintext) => {
    const frame = await encryptCollabFrame(collabKey, roomId, frameType, plaintext);
    if (frameType === 0x01) room.updates.push(Buffer.from(frame));
    else if (frameType === 0x02) { room.snapshot = Buffer.from(frame); room.updates = []; }
    broadcastFrom(room, desktopClient, Buffer.from(frame));
  };

  yDoc.on('update', (upd, origin) => {
    if (origin === 'remote' || origin === 'remote-init' || origin === 'seed-init') return;
    void sendToRoom(0x01, upd);
  });

  const desktopClient = {
    peerId,
    deliver: async (bytes) => {
      if (bytes[0] !== 0x01 || bytes[1] >= 0x10) return;
      try {
        const dec = await decryptCollabFrame(collabKey, roomId, bytes);
        if (dec.frameType === 0x01 || dec.frameType === 0x02) {
          Y.applyUpdate(yDoc, dec.plaintext, 'remote');
        } else if (dec.frameType === 0x03) {
          const info = JSON.parse(td.decode(dec.plaintext));
          if (info?.peerId && info.peerId !== peerId) {
            desktopState.boardPeers.set(info.peerId, info);
          }
        } else if (dec.frameType === 0x04) {
          const diff = Y.encodeStateAsUpdate(yDoc, dec.plaintext);
          if (diff.byteLength > 2) await sendToRoom(0x01, diff);
          await desktopSendCursor(320, 210, false);
        }
      } catch {}
    },
  };
  desktopState.boardClient = desktopClient;
  room.clients.add(desktopClient);

  // Replay room snapshot + updates (exact worker.mjs HELLO behavior!)
  let hasRemote = false;
  if (room.snapshot) {
    const d = await decryptCollabFrame(collabKey, roomId, room.snapshot);
    Y.applyUpdate(yDoc, d.plaintext, 'remote-init');
    hasRemote = true;
  }
  for (const u of room.updates) {
    const d = await decryptCollabFrame(collabKey, roomId, u);
    Y.applyUpdate(yDoc, d.plaintext, 'remote-init');
    hasRemote = true;
  }
  if (!hasRemote) {
    const seedDoc = new Y.Doc(); seedDoc.clientID = 1;
    seedWhiteboardYDoc(seedDoc, initialDoc, initialTitle);
    const su = Y.encodeStateAsUpdate(seedDoc); seedDoc.destroy();
    Y.applyUpdate(yDoc, su, 'seed-init');
    await sendToRoom(0x02, su);
  } else if (initialDoc) {
    mergeLocalIntoYDoc(yDoc, initialDoc, initialTitle, false, 'local-wb');
  }
  await sendToRoom(0x04, Y.encodeStateVector(yDoc));
  await desktopSendCursor(320, 210, false);
}

async function desktopSendCursor(x, y, editing = false) {
  if (!desktopState.boardId || !desktopState.boardClient) return;
  const roomId = `board:${desktopState.boardId}`;
  const room = getRoom(roomId);
  const payload = te.encode(JSON.stringify({
    peerId: 'desktop-mac-real',
    deviceName: 'Mac 桌面端',
    deviceKind: 'desktop',
    color: '#A78BFA',
    status: editing ? 'typing' : 'viewing',
    line: 0, column: 0,
    meta: { x, y, tool: 'pen', selectedIds: [] },
    ts: Date.now(),
  }));
  const frame = await encryptCollabFrame(collabKey, roomId, 0x03, payload);
  broadcastFrom(room, desktopState.boardClient, Buffer.from(frame));
}

const store = {
  records: [],
  latestRev: 1,
  pushLog: [],
  assets: new Map(),
};
store.records.push({
  entity_type: 'note', entity_id: 'note_1', rev: 1, deleted: false, updated_at: Date.now(),
  ciphertext_b64: await encRec('note', 'note_1', { hash: 'note_1', title: 'Demo', content: 'Hi', is_delete: false, create_date: Date.now(), update_date: Date.now() }),
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
function readBody(req) { return new Promise((r) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => r(Buffer.concat(c))); }); }
function sendJson(res, st, obj) { res.writeHead(st, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (p === '/__desktop/state') {
    const docSnap = desktopState.boardDoc ? readWhiteboardDocFromYDoc(desktopState.boardDoc) : null;
    return sendJson(res, 200, {
      indexEvents: desktopState.indexEvents,
      boardId: desktopState.boardId,
      boardDoc: docSnap?.doc || null,
      boardTitle: docSnap?.title || '',
      peers: Array.from(desktopState.boardPeers.values()),
      pushCount: store.pushLog.length,
    });
  }
  if (p === '/__desktop/join_board' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req)).toString('utf8'));
    await desktopJoinBoard(b.boardId, b.initialDoc || { version: 1, nodes: [], edges: [], strokes: [], settings: { showGrid: true } }, b.title || '');
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/__desktop/mutate' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req)).toString('utf8'));
    if (!desktopState.boardDoc) return sendJson(res, 400, { error: 'Not joined' });
    mergeLocalIntoYDoc(desktopState.boardDoc, b.doc, b.title || '', true, 'local-wb');
    await desktopSendCursor(b.cursorX || 260, b.cursorY || 180, true);
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/__desktop/drop_image_start' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req)).toString('utf8'));
    if (!desktopState.boardDoc) return sendJson(res, 400, { error: 'Not joined' });
    const aid = b.assetId || 'wb_asset_demo_chart.svg';
    mergeLocalIntoYDoc(desktopState.boardDoc, {
      version: 1,
      nodes: [{ id: b.nodeId || 'n_img1', type: 'image', x: 80, y: 240, width: 320, height: 200, zIndex: 9, data: { assetId: aid, name: 'chart.svg', naturalWidth: 320, naturalHeight: 200, rounded: true, shadow: true } }],
      edges: [], strokes: [], settings: { showGrid: true },
    }, '', true, 'local-wb');
    const yAssets = desktopState.boardDoc.getMap('assets');
    desktopState.boardDoc.transact(() => {
      yAssets.set(aid, JSON.stringify({ asset_id: aid, state: 'uploading', ts: Date.now() }));
    }, 'local-wb-asset');
    return sendJson(res, 200, { ok: true, assetId: aid });
  }
  if (p === '/__desktop/drop_image_finish' && req.method === 'POST') {
    const b = JSON.parse((await readBody(req)).toString('utf8'));
    if (!desktopState.boardDoc) return sendJson(res, 400, { error: 'Not joined' });
    const aid = b.assetId || 'wb_asset_demo_chart.svg';
    // Valid crisp SVG chart image encrypted as RCS1 blob and stored in mock R2!
    const svgStr = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><rect width="320" height="200" rx="12" fill="#F8FAFC"/><rect x="24" y="110" width="36" height="62" rx="6" fill="#3B82F6"/><rect x="76" y="70" width="36" height="102" rx="6" fill="#6366F1"/><rect x="128" y="45" width="36" height="127" rx="6" fill="#8B5CF6"/><rect x="180" y="85" width="36" height="87" rx="6" fill="#10B981"/><rect x="232" y="34" width="36" height="138" rx="6" fill="#0EA5E9"/><text x="24" y="28" fill="#0F172A" font-size="14" font-family="sans-serif" font-weight="bold">Benchmark Sync Live</text></svg>';
    const rawBytes = te.encode(svgStr);
    const sha256 = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', rawBytes)));
    const encBlob = await encryptAssetBlob(sha256, rawBytes);
    store.assets.set(sha256, Buffer.from(encBlob));
    const yAssets = desktopState.boardDoc.getMap('assets');
    desktopState.boardDoc.transact(() => {
      yAssets.set(aid, JSON.stringify({ asset_id: aid, sha256, mime: 'image/svg+xml', size: rawBytes.byteLength, state: 'ready', ts: Date.now() }));
    }, 'local-wb-asset');
    return sendJson(res, 200, { ok: true, assetId: aid, sha256 });
  }
  if (p.startsWith('/api/assets/')) {
    const hash = p.slice('/api/assets/'.length).toLowerCase();
    if (req.method === 'GET') {
      const buf = store.assets.get(hash);
      if (!buf) return sendJson(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end(buf);
    }
    if (req.method === 'PUT') {
      const buf = await readBody(req);
      store.assets.set(hash, buf);
      return sendJson(res, 200, { ok: true, hash, size: buf.length });
    }
  }
  if (p === '/__desktop/d1_push_stale' && req.method === 'POST') {
    // Simulates Desktop pushing a D1 snapshot while Web is live in collab room!
    const b = JSON.parse((await readBody(req)).toString('utf8'));
    store.latestRev += 1;
    const rec = {
      entity_type: 'whiteboard', entity_id: b.id, rev: store.latestRev, deleted: false, updated_at: Date.now(),
      ciphertext_b64: await encRec('whiteboard', b.id, b),
    };
    const idx = store.records.findIndex((r) => r.entity_type === 'whiteboard' && r.entity_id === b.id);
    if (idx >= 0) store.records[idx] = rec; else store.records.push(rec);
    return sendJson(res, 200, { ok: true, rev: store.latestRev });
  }

  if (p === '/api/health') return sendJson(res, 200, { ok: true, version: '2.20.0', r2_enabled: true, collab_enabled: true });
  if (p === '/api/sync/bootstrap') return sendJson(res, 200, { initialized: true, version: '2.20.0', r2_enabled: true, collab_enabled: true, keyslot: { salt_b64: u8ToB64(salt), kdf_params: { iterations } }, webauthn_enabled: false, webauthn_credentials: [] });
  if (p === '/api/sync/unlock' && req.method === 'POST') {
    if ((req.headers.authorization || '') !== `Bearer ${authProof}`) return sendJson(res, 401, { error: 'Invalid passphrase' });
    return sendJson(res, 200, { ok: true, version: '2.20.0', wrapped_dek_b64: u8ToB64(wrappedFull), latest_rev: store.latestRev });
  }
  if (p === '/api/sync/status') {
    let cname = req.headers['x-racoon-client-name'] || 'iPhone Safari';
    try { cname = decodeURIComponent(String(cname)); } catch {}
    return sendJson(res, 200, { ok: true, latest_rev: store.latestRev, server_time: Date.now(), online_clients: [{ id: 'web-1', name: cname, is_self: true }], self_client: { id: 'web-1', name: cname, is_self: true } });
  }
  if (p === '/api/sync/pull') {
    const since = Number(url.searchParams.get('since') || 0);
    return sendJson(res, 200, { ok: true, records: store.records.filter((r) => r.rev > since), has_more: false, latest_rev: store.latestRev, next_cursor: store.latestRev });
  }
  if (p === '/api/sync/push' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString('utf8'));
    const applied = [];
    const conflicts = [];
    const strictConflicts = process.env.ENABLE_STRICT_CONFLICTS === '1';
    for (const m of body.mutations || []) {
      const idx = store.records.findIndex((r) => r.entity_type === m.entity_type && r.entity_id === m.entity_id);
      if (strictConflicts && !m.force && idx >= 0 && Number(m.base_rev) !== store.records[idx].rev) {
        store.conflictCount = (store.conflictCount || 0) + 1;
        conflicts.push({
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          server_rev: store.records[idx].rev,
          deleted: Boolean(store.records[idx].deleted),
          ciphertext_b64: store.records[idx].ciphertext_b64 || '',
        });
        continue;
      }
      store.latestRev += 1;
      const rec = { entity_type: m.entity_type, entity_id: m.entity_id, rev: store.latestRev, deleted: Boolean(m.deleted), updated_at: m.updated_at || Date.now(), ciphertext_b64: m.ciphertext_b64 || '' };
      if (idx >= 0) store.records[idx] = rec; else store.records.push(rec);
      store.pushLog.push({ entity_type: rec.entity_type, entity_id: rec.entity_id, rev: rec.rev, base_rev: m.base_rev, force: Boolean(m.force) });
      applied.push({ entity_type: rec.entity_type, entity_id: rec.entity_id, rev: rec.rev });
    }
    return sendJson(res, 200, { ok: true, applied, conflicts, latest_rev: store.latestRev });
  }
  if (p === '/test/sync-stats' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      latest_rev: store.latestRev,
      conflict_count: store.conflictCount || 0,
      push_log: store.pushLog,
    });
  }
  if (p === '/test/note-plain' && req.method === 'GET') {
    const hash = url.searchParams.get('hash') || '';
    const rec = store.records.find((r) => r.entity_type === 'note' && r.entity_id === hash);
    if (!rec || !rec.ciphertext_b64) return sendJson(res, 404, { error: 'not found' });
    const obj = await decRec('note', hash, rec.ciphertext_b64);
    return sendJson(res, 200, { ok: true, rev: rec.rev, note: obj });
  }
  if (p === '/test/inject-remote-note' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString('utf8'));
    const hash = String(body.hash || '');
    const now = Number(body.update_date || Date.now());
    const obj = {
      hash,
      title: String(body.title || '无标题笔记'),
      content: String(body.content || ''),
      desc: String(body.content || '').replace(/\s+/g, ' ').slice(0, 120),
      is_delete: false,
      create_date: Number(body.create_date || now),
      update_date: now,
      last_visit_date: now,
      yjs_state_b64: String(body.yjs_state_b64 || ''),
      __writer_session: String(body.__writer_session || 'remote-desktop-mac'),
    };
    store.latestRev += 1;
    const rec = {
      entity_type: 'note',
      entity_id: hash,
      rev: store.latestRev,
      deleted: false,
      updated_at: now,
      ciphertext_b64: await encRec('note', hash, obj),
    };
    const idx = store.records.findIndex((r) => r.entity_type === 'note' && r.entity_id === hash);
    if (idx >= 0) store.records[idx] = rec; else store.records.push(rec);
    return sendJson(res, 200, { ok: true, rev: store.latestRev });
  }
  if (p === '/test/seed-colored-bookmarks' && req.method === 'POST') {
    const now = Date.now();
    store.latestRev += 1;
    store.records.push({
      entity_type: 'bookmark_category', entity_id: 'cat-colored-sky', rev: store.latestRev, deleted: false, updated_at: now,
      ciphertext_b64: await encRec('bookmark_category', 'cat-colored-sky', { id: 'cat-colored-sky', name: '常用开发', color: 'sky', sortOrder: 0 }),
    });
    store.latestRev += 1;
    store.records.push({
      entity_type: 'bookmark_item', entity_id: 'bm-colored-1', rev: store.latestRev, deleted: false, updated_at: now,
      ciphertext_b64: await encRec('bookmark_item', 'bm-colored-1', { id: 'bm-colored-1', categoryId: 'cat-colored-sky', title: 'Cloudflare', url: 'https://cloudflare.com', pinned: true, sortOrder: 0 }),
    });
    return sendJson(res, 200, { ok: true, latest_rev: store.latestRev });
  }
  if (p === '/test/seed-overflow-20mib' && req.method === 'POST') {
    const now = Date.now();
    const block = '## Stress Section\n\nLorem ipsum dolor sit amet, consectetur adipiscing elit. 0123456789 abcdefghij.\n\n```ts\nconst x = 42;\n```\n\n';
    const targetBytes = 20 * 1024 * 1024;
    const reps = Math.ceil(targetBytes / Buffer.byteLength(block, 'utf8'));
    const hugeContent = block.repeat(reps);
    const fullNote = {
      hash: 'note-stress-20mib',
      title: 'markdown-stress-20MiB',
      desc: '',
      content: hugeContent,
      create_date: now,
      update_date: now,
      is_delete: false,
    };
    const rawBytes = te.encode(JSON.stringify(fullNote));
    const sha256 = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', rawBytes)));
    const encBlob = await encryptAssetBlob(sha256, rawBytes);
    store.assets.set(sha256, Buffer.from(encBlob));
    store.latestRev += 1;
    store.records.push({
      entity_type: 'note',
      entity_id: 'note-stress-20mib',
      rev: store.latestRev,
      deleted: false,
      updated_at: now,
      ciphertext_b64: await encRec('note', 'note-stress-20mib', {
        hash: 'note-stress-20mib',
        title: 'markdown-stress-20MiB',
        desc: '点击按需从 R2 加密桶加载完整内容…',
        content: '',
        create_date: now,
        update_date: now,
        is_delete: false,
        __r2_overflow_hash: sha256,
        __orig_bytes: rawBytes.byteLength,
      }),
    });
    return sendJson(res, 200, { ok: true, hash: 'note-stress-20mib', sha256, orig_bytes: rawBytes.byteLength, latest_rev: store.latestRev });
  }
  if (p === '/api/quota') return sendJson(res, 200, { ok: true, limits: {}, usage: {}, r2_enabled: true });
  if (p === '/api/passkeys') return sendJson(res, 200, { ok: true, passkeys: [] });
  if (p === '/api/snapshots') return sendJson(res, 200, { ok: true, snapshots: [] });

  let rel = p === '/' ? '/index.html' : p;
  const full = path.join(WEB_DIR, rel.replace(/^\/+/, ''));
  if (full.startsWith(WEB_DIR) && fs.existsSync(full) && fs.statSync(full).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(full));
  }
  res.writeHead(404); res.end('Not found');
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (!url.pathname.startsWith('/api/collab/room/')) return socket.destroy();
  if ((url.searchParams.get('auth') || '') !== authProof) return socket.destroy();
  const roomId = decodeURIComponent(url.pathname.slice('/api/collab/room/'.length));
  const peerId = url.searchParams.get('peer') || `web-${Math.random().toString(36).slice(2, 8)}`;
  const key = req.headers['sec-websocket-key'];
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);

  const room = getRoom(roomId);
  const client = {
    peerId,
    deliver: (buf) => { if (!socket.destroyed && socket.writable) socket.write(wsEncodeFrame(0x02, buf)); },
  };
  room.clients.add(client);

  // EXACT worker.mjs HELLO format with snapshot_b64 & updates_b64!!
  client.deliver(makeControlFrame(0x10, {
    type: 'hello',
    room_id: roomId,
    peer_id: peerId,
    peer_count: room.clients.size,
    latest_seq: room.updates.length,
    snapshot_b64: room.snapshot ? u8ToB64(room.snapshot) : null,
    updates_b64: room.updates.map((u) => u8ToB64(u)),
  }));

  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mlen = masked ? 4 : 0;
      if (buf.length < off + mlen + len) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const payload = Buffer.from(buf.subarray(off + mlen, off + mlen + len));
      buf = buf.subarray(off + mlen + len);
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      if (opcode === 0x08) { socket.end(); return; }
      if (opcode === 0x09) { socket.write(wsEncodeFrame(0x0a, payload)); continue; }
      if (opcode !== 0x02 || payload.length < 2 || payload[0] !== 0x01) continue;
      const ft = payload[1];
      if (ft === 0x01) room.updates.push(Buffer.from(payload));
      else if (ft === 0x02) { room.snapshot = Buffer.from(payload); room.updates = []; }
      broadcastFrom(room, client, payload);
    }
  });
  const cleanup = () => {
    if (!room.clients.delete(client)) return;
    const left = makeControlFrame(0x11, { type: 'peer_left', peer_id: peerId, peer_count: room.clients.size });
    broadcastFrom(room, client, left);
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, '127.0.0.1', () => console.log(`XPLAT_READY http://127.0.0.1:${PORT}`));
