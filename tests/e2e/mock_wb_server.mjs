import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { webcrypto } from 'node:crypto';

const crypto = webcrypto;
const WEB_DIR = path.resolve(process.cwd(), 'cloud/web-shell');
const PORT = Number(process.env.MOCK_PORT || 47921);
const PASS = 'test-passphrase-2026';
const enc = new TextEncoder();

function b64(u8) { return Buffer.from(u8).toString('base64'); }
function hex(u8) { return Buffer.from(u8).toString('hex'); }

async function hkdf32(ikm, salt, info) {
  const baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) },
    baseKey, 256
  );
  return new Uint8Array(bits);
}

async function setupSeed() {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 10000;
  const pwKey = await crypto.subtle.importKey('raw', enc.encode(PASS), 'PBKDF2', false, ['deriveBits']);
  const pwSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, pwKey, 256
  ));
  const kekBytes = await hkdf32(pwSecret, salt, 'racoon-kek-v1');
  const authBytes = await hkdf32(pwSecret, salt, 'racoon-auth-v1');
  const authProof = hex(authBytes);

  const smk = crypto.getRandomValues(new Uint8Array(32));
  const kek = await crypto.subtle.importKey('raw', kekBytes, 'AES-GCM', false, ['encrypt']);
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedCt = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: wrapIv, additionalData: enc.encode('racoon-keyslot:v1:primary') },
    kek, smk
  ));
  const wrappedFull = new Uint8Array(12 + wrappedCt.length);
  wrappedFull.set(wrapIv, 0); wrappedFull.set(wrappedCt, 12);

  const recKeyBytes = await hkdf32(smk, salt, 'racoon-records-v1');
  const recordKey = await crypto.subtle.importKey('raw', recKeyBytes, 'AES-GCM', false, ['encrypt']);

  async function encRec(entityType, entityId, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aad = enc.encode(`racoon-e2ee:v1:${entityType}:${entityId}`);
    const ct = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      recordKey, enc.encode(JSON.stringify(obj))
    ));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv, 0); out.set(ct, 12);
    return b64(out);
  }

  const now = Date.now();
  const doc1 = {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'n_frame1', type: 'frame', x: 60, y: 60, width: 760, height: 420, zIndex: 1,
        data: { title: 'Agent 核心链路', tint: 'rgba(92, 184, 246, 0.06)', border: 'rgba(92, 184, 246, 0.32)', accent: '#5CB8F6' },
      },
      {
        id: 'n_s1', type: 'sticky', x: 100, y: 120, width: 220, height: 150, zIndex: 2,
        data: { text: '规划节点 Planner\n负责任务拆解与路由', color: 'amber', fontSize: 14, attachments: [], voiceClips: [] },
      },
      {
        id: 'n_sh1', type: 'shape', x: 420, y: 130, width: 200, height: 96, zIndex: 3,
        data: { shape: 'rounded', text: '工具执行引擎', fill: 'rgba(35, 42, 56, 0.78)', stroke: '#60A5FA', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EDF2FA' },
      },
      {
        id: 'n_chk1', type: 'checklist', x: 100, y: 310, width: 240, height: 130, zIndex: 4,
        data: {
          title: '上线检查清单', accent: '#34D399',
          items: [
            { id: 'c1', text: '桌面端手势对齐', done: true },
            { id: 'c2', text: '移动端单指点击选中', done: false },
          ],
        },
      },
      {
        id: 'n_md1', type: 'markdown', x: 420, y: 270, width: 260, height: 170, zIndex: 5,
        data: { title: '设计规范', markdown: '### Liquid Glass\n- 54px 底部悬浮球\n- 烟熏水晶斜角高光', accent: '#A78BFA' },
      },
    ],
    edges: [
      { id: 'e_init1', fromNodeId: 'n_s1', toNodeId: 'n_sh1', fromAnchor: 'right', toAnchor: 'left', style: 'curve', color: '#7FA6D8', strokeWidth: 2, dashed: false, arrowEnd: true, label: '派发' },
    ],
    strokes: [
      { id: 'st_init1', tool: 'pen', color: '#38BDF8', width: 3, opacity: 0.95, points: [{ x: 120, y: 510 }, { x: 240, y: 530 }, { x: 360, y: 505 }] },
    ],
  };

  const doc2 = {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'r1', type: 'shape', x: 80, y: 100, width: 190, height: 80, zIndex: 2, data: { shape: 'rounded', text: 'Query Rewrite', fill: 'rgba(35,42,56,0.75)', stroke: '#34D399', strokeWidth: 2, textColor: '#EDF2FA', fontSize: 14 } },
      { id: 'r2', type: 'shape', x: 350, y: 100, width: 190, height: 80, zIndex: 3, data: { shape: 'rounded', text: 'Hybrid Rerank', fill: 'rgba(35,42,56,0.75)', stroke: '#F472B6', strokeWidth: 2, textColor: '#EDF2FA', fontSize: 14 } },
    ],
    edges: [{ id: 're1', fromNodeId: 'r1', toNodeId: 'r2', fromAnchor: 'right', toAnchor: 'left', style: 'curve', color: '#34D399', strokeWidth: 2, arrowEnd: true }],
    strokes: [],
  };

  const qsDoc = {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'qs_n1', type: 'sticky', x: 100, y: 100, width: 220, height: 140, zIndex: 2, data: { text: '灵感便签 1：支持双指缩放与 8 向缩放手柄', color: 'mint', fontSize: 14 } },
    ],
    edges: [],
    strokes: [],
  };

  const wb1 = { id: 'wb_arch', title: 'Ziya 智能体架构图', kind: 'board', doc_json: JSON.stringify(doc1), node_count: doc1.nodes.length, pinned: false, folder_id: '', created_at: now - 3600_000, updated_at: now - 60_000 };
  const wb2 = { id: 'wb_rag', title: 'RAG 检索增强（高阶）', kind: 'board', doc_json: JSON.stringify(doc2), node_count: doc2.nodes.length, pinned: true, folder_id: '', created_at: now - 86400_000 * 2, updated_at: now - 86400_000 * 2 };
  const wbQs = { id: '__quick_sticky_board__', title: '快捷便签', kind: 'quick_sticky', doc_json: JSON.stringify(qsDoc), node_count: qsDoc.nodes.length, pinned: false, folder_id: '', created_at: now - 86400_000, updated_at: now - 120_000 };
  const note1 = { hash: 'note_demo_1', title: '欢迎使用 Racoon Cloud', desc: '测试笔记', content: '# 测试笔记\n\n一切正常', is_delete: false, create_date: now - 86400_000, update_date: now - 5000 };

  const records = [
    { entity_type: 'note', entity_id: note1.hash, rev: 1, deleted: false, updated_at: note1.update_date, ciphertext_b64: await encRec('note', note1.hash, note1) },
    { entity_type: 'whiteboard', entity_id: wb1.id, rev: 2, deleted: false, updated_at: wb1.updated_at, ciphertext_b64: await encRec('whiteboard', wb1.id, wb1) },
    { entity_type: 'whiteboard', entity_id: wb2.id, rev: 3, deleted: false, updated_at: wb2.updated_at, ciphertext_b64: await encRec('whiteboard', wb2.id, wb2) },
    { entity_type: 'whiteboard', entity_id: wbQs.id, rev: 4, deleted: false, updated_at: wbQs.updated_at, ciphertext_b64: await encRec('whiteboard', wbQs.id, wbQs) },
  ];

  return {
    authProof,
    salt_b64: b64(salt),
    iterations,
    wrapped_dek_b64: b64(wrappedFull),
    records,
    latestRev: 4,
    assets: new Map(),
    pushLog: [],
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const store = await setupSeed();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (p === '/__test_stats') {
    return sendJson(res, 200, {
      latestRev: store.latestRev,
      pushCount: store.pushLog.length,
      pushLog: store.pushLog,
      assetCount: store.assets.size,
      passphrase: PASS,
    });
  }
  if (p === '/api/health') {
    return sendJson(res, 200, { ok: true, version: '2.18.0', r2_enabled: true });
  }
  if (p === '/api/sync/bootstrap') {
    return sendJson(res, 200, {
      initialized: true,
      version: '2.18.0',
      r2_enabled: true,
      keyslot: {
        salt_b64: store.salt_b64,
        kdf_params: { iterations: store.iterations },
      },
      webauthn_enabled: false,
      webauthn_credentials: [],
    });
  }
  if (p === '/api/sync/unlock' && req.method === 'POST') {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${store.authProof}`) return sendJson(res, 401, { error: 'Invalid passphrase' });
    return sendJson(res, 200, {
      ok: true,
      version: '2.18.0',
      wrapped_dek_b64: store.wrapped_dek_b64,
      latest_rev: store.latestRev,
    });
  }
  if (p === '/api/sync/status') {
    return sendJson(res, 200, {
      ok: true,
      latest_rev: store.latestRev,
      server_time: Date.now(),
      online_clients: [{ id: 'mock-web', name: 'Test Browser', is_self: true }],
      self_client: { id: 'mock-web', name: 'Test Browser', is_self: true },
    });
  }
  if (p === '/api/sync/pull') {
    const since = Number(url.searchParams.get('since') || 0);
    const list = store.records.filter((r) => r.rev > since);
    return sendJson(res, 200, {
      ok: true,
      records: list,
      has_more: false,
      latest_rev: store.latestRev,
      next_cursor: store.latestRev,
    });
  }
  if (p === '/api/sync/push' && req.method === 'POST') {
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString('utf8'));
    const accepted = [];
    for (const m of body.mutations || []) {
      store.latestRev += 1;
      const rec = {
        entity_type: m.entity_type,
        entity_id: m.entity_id,
        rev: store.latestRev,
        deleted: Boolean(m.deleted),
        updated_at: m.updated_at || Date.now(),
        ciphertext_b64: m.ciphertext_b64 || '',
      };
      const idx = store.records.findIndex((r) => r.entity_type === rec.entity_type && r.entity_id === rec.entity_id);
      if (idx >= 0) store.records[idx] = rec;
      else store.records.push(rec);
      store.pushLog.push({ entity_type: rec.entity_type, entity_id: rec.entity_id, deleted: rec.deleted, rev: rec.rev });
      accepted.push({ entity_type: rec.entity_type, entity_id: rec.entity_id, rev: rec.rev });
    }
    return sendJson(res, 200, { ok: true, applied: accepted, conflicts: [], latest_rev: store.latestRev });
  }
  if (p === '/api/quota') {
    return sendJson(res, 200, { ok: true, limits: {}, usage: {}, r2_enabled: true });
  }
  if (p === '/api/snapshots') {
    return sendJson(res, 200, { ok: true, snapshots: [] });
  }
  if (p.startsWith('/api/assets/')) {
    const hash = p.slice('/api/assets/'.length).toLowerCase();
    if (req.method === 'PUT') {
      const buf = await readBody(req);
      store.assets.set(hash, buf);
      return sendJson(res, 200, { ok: true, hash, size: buf.length });
    }
    if (req.method === 'GET') {
      const buf = store.assets.get(hash);
      if (!buf) return sendJson(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end(buf);
    }
  }

  // Static files
  let rel = p === '/' ? '/index.html' : p;
  const full = path.join(WEB_DIR, rel.replace(/^\/+/, ''));
  if (full.startsWith(WEB_DIR) && fs.existsSync(full) && fs.statSync(full).isFile()) {
    const ext = path.extname(full);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(full));
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MOCK_READY http://127.0.0.1:${PORT}`);
});
