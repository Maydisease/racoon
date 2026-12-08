#!/usr/bin/env node
/**
 * Real local Cloudflare Worker runner executing the ACTUAL `cloud/worker.mjs`
 * (`worker.fetch` + `worker.scheduled`) + real `cloud/web-shell/*` static files,
 * backed by Node 22 built-in SQLite (`node:sqlite`) as D1 and in-memory R2.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../cloud/worker.mjs';

const PORT = Number(process.env.WORKER_E2E_PORT || 47989);
const WEB_DIR = path.resolve(process.cwd(), 'cloud/web-shell');
const BOOTSTRAP_TOKEN = process.env.BOOTSTRAP_TOKEN || 'e2e-bootstrap-token-2026';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function createD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  function makeStmt(sql, params = []) {
    return {
      bind(...args) { return makeStmt(sql, args); },
      async first() {
        const row = db.prepare(sql).get(...params);
        return row === undefined ? null : row;
      },
      async all() {
        const results = db.prepare(sql).all(...params);
        return { results, meta: { rows_read: results.length, rows_written: 0 } };
      },
      async run() {
        const info = db.prepare(sql).run(...params);
        return { success: true, meta: { rows_written: Number(info.changes || 0) } };
      },
      _execSync() {
        const stmt = db.prepare(sql);
        if (sql.trim().toUpperCase().startsWith('SELECT')) {
          const results = stmt.all(...params);
          return { results, meta: { rows_read: results.length, rows_written: 0 } };
        }
        const info = stmt.run(...params);
        return { results: [], meta: { rows_written: Number(info.changes || 0) } };
      },
    };
  }
  return {
    _db: db,
    prepare(sql) { return makeStmt(sql, []); },
    async batch(stmts) { return stmts.map((s) => s._execSync()); },
  };
}

function createR2() {
  const store = new Map();
  return {
    _store: store,
    async put(key, body, opts = {}) {
      const u8 = body instanceof Uint8Array
        ? new Uint8Array(body)
        : body instanceof ArrayBuffer
          ? new Uint8Array(body)
          : new TextEncoder().encode(String(body));
      store.set(key, { bytes: u8, uploaded: new Date(), httpMetadata: opts.httpMetadata || {} });
    },
    async get(key) {
      const it = store.get(key);
      if (!it) return null;
      return {
        key,
        size: it.bytes.byteLength,
        uploaded: it.uploaded,
        httpMetadata: it.httpMetadata,
        body: it.bytes,
        async text() { return new TextDecoder().decode(it.bytes); },
        async json() { return JSON.parse(new TextDecoder().decode(it.bytes)); },
        async arrayBuffer() { return it.bytes.buffer.slice(it.bytes.byteOffset, it.bytes.byteOffset + it.bytes.byteLength); },
      };
    },
    async head(key) {
      const it = store.get(key);
      if (!it) return null;
      return { key, size: it.bytes.byteLength, uploaded: it.uploaded, httpEtag: `"${key}"` };
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      for (const k of arr) store.delete(k);
    },
    async list({ prefix = '', limit = 500 } = {}) {
      const objects = [];
      for (const [key, it] of store.entries()) {
        if (key.startsWith(prefix)) {
          objects.push({ key, size: it.bytes.byteLength, uploaded: it.uploaded });
          if (objects.length >= limit) break;
        }
      }
      return { objects, truncated: false, cursor: undefined };
    },
  };
}

const DB = createD1();
const ASSETS_BUCKET = createR2();
const ASSETS = {
  async fetch(request) {
    const u = new URL(request.url);
    const rel = u.pathname === '/' ? '/index.html' : u.pathname;
    const full = path.join(WEB_DIR, rel.replace(/^\/+/, ''));
    if (full.startsWith(WEB_DIR) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      const ext = path.extname(full).toLowerCase();
      return new Response(fs.readFileSync(full), {
        status: 200,
        headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' },
      });
    }
    return new Response('Not Found', { status: 404 });
  },
};
const env = { DB, ASSETS_BUCKET, ASSETS, BOOTSTRAP_TOKEN };

function readReqBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const bodyBuf = (req.method === 'GET' || req.method === 'HEAD') ? null : await readReqBody(req);

    // Test-only harness controls
    if (url.pathname === '/__test/backdate' && req.method === 'POST') {
      const b = JSON.parse(bodyBuf.toString('utf8') || '{}');
      const deltaMs = Number(b.delta_ms || 20 * 60 * 1000);
      const onlyHashes = Array.isArray(b.hashes) ? new Set(b.hashes.map((s) => String(s).toLowerCase())) : null;
      for (const [k, it] of ASSETS_BUCKET._store.entries()) {
        if (!k.startsWith('assets/')) continue;
        const h = k.slice('assets/'.length).toLowerCase();
        if (onlyHashes && !onlyHashes.has(h)) continue;
        const nextMs = Math.max(1000, it.uploaded.getTime() - deltaMs);
        it.uploaded = new Date(nextMs);
        try { DB._db.prepare('UPDATE sync_assets_index SET created_at = ? WHERE hash = ?').run(nextMs, h); } catch {}
      }
      try {
        const rows = DB._db.prepare('SELECT hash, replaced_at FROM sync_replaced_overflows').all();
        for (const r of rows) {
          if (onlyHashes && !onlyHashes.has(String(r.hash).toLowerCase())) continue;
          DB._db.prepare('UPDATE sync_replaced_overflows SET replaced_at = ? WHERE hash = ?')
            .run(Math.max(1000, Number(r.replaced_at) - deltaMs), r.hash);
        }
      } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (url.pathname === '/__test/cron' && req.method === 'POST') {
      const bg = [];
      const ctx = { waitUntil(p) { bg.push(Promise.resolve(p)); } };
      await worker.scheduled({ scheduledTime: Date.now(), cron: '0 3 * * *' }, env, ctx);
      await Promise.all(bg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (url.pathname === '/__test/inspect' && req.method === 'GET') {
      const r2Assets = [];
      const r2Snapshots = [];
      for (const [k, it] of ASSETS_BUCKET._store.entries()) {
        if (k.startsWith('assets/')) r2Assets.push({ hash: k.slice('assets/'.length), size: it.bytes.byteLength, uploaded_ms: it.uploaded.getTime() });
        else if (k.startsWith('_snapshots/')) r2Snapshots.push({ key: k, size: it.bytes.byteLength });
      }
      const safeAll = (sql) => { try { return DB._db.prepare(sql).all(); } catch { return []; } };
      const data = {
        ok: true,
        r2_assets: r2Assets,
        r2_assets_bytes: r2Assets.reduce((a, x) => a + x.size, 0),
        r2_snapshots: r2Snapshots,
        index_rows: safeAll('SELECT hash, size_bytes FROM sync_assets_index'),
        ref_rows: safeAll('SELECT entity_type, entity_id, asset_hash FROM sync_asset_refs'),
        ref_entities: safeAll('SELECT entity_type, entity_id FROM sync_asset_ref_entities'),
        replaced_queue: safeAll('SELECT hash, replaced_at FROM sync_replaced_overflows'),
        note_file_metas: safeAll("SELECT entity_id, deleted FROM sync_records_v2 WHERE entity_type = 'note_file_meta'"),
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(data));
    }

    // Forward directly into REAL cloud/worker.mjs!
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) headers.set(k, v.join(', '));
      else headers.set(k, v);
    }
    const request = new Request(url.toString(), {
      method: req.method,
      headers,
      body: bodyBuf && bodyBuf.length > 0 ? bodyBuf : undefined,
    });
    const bg = [];
    const ctx = { waitUntil(p) { bg.push(Promise.resolve(p)); } };
    const resp = await worker.fetch(request, env, ctx);
    // Await waitUntil tasks deterministically so E2E assertions see settled background work immediately
    await Promise.all(bg);

    const respHeaders = {};
    resp.headers.forEach((v, k) => { respHeaders[k] = v; });
    const outBuf = Buffer.from(await resp.arrayBuffer());
    res.writeHead(resp.status, respHeaders);
    res.end(outBuf);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`REAL_WORKER_READY http://127.0.0.1:${PORT}`);
});
