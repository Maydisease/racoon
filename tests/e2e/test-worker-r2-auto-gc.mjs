#!/usr/bin/env node
/**
 * End-to-end verification of cloud/worker.mjs Zero-Knowledge R2 Reference Counting,
 * Immediate Replaced-Overflow Reclaim, Daily Cloud Auto-GC, and Snapshot-Restore Safety Gate.
 * Uses Node 22 built-in SQLite (`node:sqlite`) as an authentic D1 shim + in-memory R2 bucket.
 */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';
import worker from '../../cloud/worker.mjs';

const crypto = webcrypto;

function createD1Shim() {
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
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        const stmt = db.prepare(sql);
        const row = stmt.get(...params);
        return row === undefined ? null : row;
      },
      async all() {
        const stmt = db.prepare(sql);
        const results = stmt.all(...params);
        return { results, meta: { rows_read: results.length, rows_written: 0 } };
      },
      async run() {
        const stmt = db.prepare(sql);
        const info = stmt.run(...params);
        return { success: true, meta: { rows_written: Number(info.changes || 0) } };
      },
      _execSync() {
        const stmt = db.prepare(sql);
        const upper = sql.trim().toUpperCase();
        if (upper.startsWith('SELECT')) {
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
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      return stmts.map((s) => s._execSync());
    },
  };
}

function createR2Shim() {
  const store = new Map(); // key -> { bytes: Uint8Array, uploaded: Date, httpMetadata }
  return {
    _store: store,
    async put(key, body, opts = {}) {
      const u8 = body instanceof Uint8Array
        ? new Uint8Array(body)
        : body instanceof ArrayBuffer
          ? new Uint8Array(body)
          : new TextEncoder().encode(String(body));
      store.set(key, {
        bytes: u8,
        uploaded: opts._uploaded || new Date(),
        httpMetadata: opts.httpMetadata || {},
      });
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

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function req(env, method, path, body, authProof, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  if (authProof) headers.set('Authorization', `Bearer ${authProof}`);
  let payload = undefined;
  if (body instanceof Uint8Array) {
    headers.set('Content-Type', 'application/octet-stream');
    payload = body;
  } else if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }
  const request = new Request(`https://sync.example.com${path}`, { method, headers, body: payload });
  const bgPromises = [];
  const ctx = { waitUntil(p) { bgPromises.push(Promise.resolve(p)); } };
  const resp = await worker.fetch(request, env, ctx);
  await Promise.all(bgPromises);
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: resp.status, json, text };
}

async function main() {
  const DB = createD1Shim();
  const ASSETS_BUCKET = createR2Shim();
  const BOOTSTRAP_TOKEN = 'test-bootstrap-token-2026';
  const AUTH_PROOF = await sha256Hex('test-auth-proof');
  const env = { DB, ASSETS_BUCKET, BOOTSTRAP_TOKEN };

  // 0. Bootstrap sync keyslot
  const boot = await req(env, 'POST', '/api/sync/bootstrap', {
    salt_b64: Buffer.from('0123456789abcdef0123456789abcdef').toString('base64'),
    wrapped_dek_b64: 'd3JhcHBlZF9kZWs=',
    auth_proof: AUTH_PROOF,
    kdf: 'pbkdf2-sha256',
    kdf_params: { iterations: 600000 },
  }, null, { 'X-Bootstrap-Token': BOOTSTRAP_TOKEN });
  assert.equal(boot.status, 200, `Bootstrap failed: ${boot.text}`);

  const hLegacyImg = await sha256Hex('legacy-note-img');
  const hOldOverflow = await sha256Hex('old-20mb-overflow-v1');
  const hNewOverflow = await sha256Hex('new-20mb-overflow-v2');
  const hStaleOrphan = await sha256Hex('stale-orphan-img');
  const hFreshOrphan = await sha256Hex('fresh-in-flight-img');
  const hRemovedImg = await sha256Hex('removed-from-note-img');

  // Upload assets to R2
  for (const [h, sz] of [
    [hLegacyImg, 4096],
    [hOldOverflow, 20480],
    [hNewOverflow, 20480],
    [hStaleOrphan, 8192],
    [hFreshOrphan, 4096],
    [hRemovedImg, 6144],
  ]) {
    const putRes = await req(env, 'PUT', `/api/assets/${h}`, new Uint8Array(sz), AUTH_PROOF);
    assert.equal(putRes.status, 200, `PUT ${h} failed: ${putRes.text}`);
  }

  // Backdate old assets by 30 minutes (leaving hFreshOrphan as brand-new < 10 min)
  const thirtyMinAgo = Date.now() - 30 * 60 * 1000;
  for (const h of [hLegacyImg, hOldOverflow, hStaleOrphan, hRemovedImg]) {
    ASSETS_BUCKET._store.get(`assets/${h}`).uploaded = new Date(thirtyMinAgo);
    DB._db.prepare('UPDATE sync_assets_index SET created_at = ? WHERE hash = ?').run(thirtyMinAgo, h);
  }

  // 1. Push a LEGACY note (NO asset_refs field!) + note_file_meta for hRemovedImg
  const pLegacy = await req(env, 'POST', '/api/sync/push', {
    mutations: [
      { entity_type: 'note', entity_id: 'note-legacy-1', deleted: false, ciphertext_b64: 'Y2lwaGVyMQ==', force: true },
      { entity_type: 'note_file_meta', entity_id: hRemovedImg, deleted: false, ciphertext_b64: 'bWV0YQ==', force: true },
    ],
  }, AUTH_PROOF);
  assert.equal(pLegacy.status, 200);

  // Run cloud auto-GC BEFORE backfill -> MUST NOT do full sweep (coverage incomplete!)
  const gcBefore = await req(env, 'POST', '/api/assets/gc/auto', {}, AUTH_PROOF);
  assert.equal(gcBefore.status, 200);
  assert.equal(gcBefore.json.full_sweep, false, 'Must skip full sweep when legacy records lack asset_refs');
  assert.equal(gcBefore.json.deleted_count, 0);
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hLegacyImg}`), 'Legacy image must be protected');
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hStaleOrphan}`), 'Stale orphan waits until full coverage');
  console.log('[1] Pre-backfill safety gate (0 false deletes when uncovered > 0): OK');

  // 2. Push an overflow note edit replacing hOldOverflow -> hNewOverflow (EVEN before full backfill!)
  const pOv1 = await req(env, 'POST', '/api/sync/push', {
    mutations: [{
      entity_type: 'note',
      entity_id: 'note-20mb',
      deleted: false,
      ciphertext_b64: 'cG9pbnRlcl92MQ==',
      force: true,
      asset_refs: [hOldOverflow, hRemovedImg],
    }],
  }, AUTH_PROOF);
  assert.equal(pOv1.status, 200);
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hOldOverflow}`));

  const pOv2 = await req(env, 'POST', '/api/sync/push', {
    mutations: [{
      entity_type: 'note',
      entity_id: 'note-20mb',
      deleted: false,
      ciphertext_b64: 'cG9pbnRlcl92Mg==',
      force: true,
      asset_refs: [hNewOverflow],
      replaced_overflow_hash: hOldOverflow,
    }],
  }, AUTH_PROOF);
  assert.equal(pOv2.status, 200);
  assert.equal(ASSETS_BUCKET._store.has(`assets/${hOldOverflow}`), false, 'Replaced old overflow blob must be reclaimed immediately!');
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hNewOverflow}`), 'New overflow blob must remain intact');
  console.log('[2] Immediate replaced-overflow blob reclaim on push: OK');

  // 3. Backfill legacy note's asset_refs -> coverage_complete becomes true!
  const bf = await req(env, 'POST', '/api/assets/refs/sync', {
    entries: [{ entity_type: 'note', entity_id: 'note-legacy-1', asset_refs: [hLegacyImg] }],
  }, AUTH_PROOF);
  assert.equal(bf.status, 200);
  assert.equal(bf.json.coverage_complete, true, `Expected full coverage: ${JSON.stringify(bf.json)}`);
  assert.equal(bf.json.uncovered_count, 0);
  console.log('[3] Zero-knowledge asset_refs backfill & 100% coverage activation: OK');

  // 4. Trigger full Cloud Auto-GC (same path as daily Cron `scheduled`)
  const gcFull = await req(env, 'POST', '/api/assets/gc/auto', {}, AUTH_PROOF);
  assert.equal(gcFull.status, 200);
  assert.equal(gcFull.json.full_sweep, true);
  assert.equal(gcFull.json.deleted_count, 2, `Should delete hStaleOrphan + hRemovedImg, got: ${JSON.stringify(gcFull.json)}`);
  assert.equal(gcFull.json.tombstoned_meta, 1, 'Should tombstone removed note_file_meta');
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hLegacyImg}`), 'Active legacy img kept');
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hNewOverflow}`), 'Active overflow kept');
  assert.ok(ASSETS_BUCKET._store.has(`assets/${hFreshOrphan}`), 'Fresh <10m upload protected by grace window');
  assert.equal(ASSETS_BUCKET._store.has(`assets/${hStaleOrphan}`), false, 'Stale orphan deleted');
  assert.equal(ASSETS_BUCKET._store.has(`assets/${hRemovedImg}`), false, 'Removed note image deleted');

  // Verify quota reports r2_auto_gc status & accurate remaining r2_storage_bytes
  const qRes = await req(env, 'GET', '/api/quota', undefined, AUTH_PROOF);
  assert.equal(qRes.status, 200);
  assert.equal(qRes.json.r2_auto_gc.coverage_complete, true);
  assert.equal(qRes.json.r2_auto_gc.last_deleted, 2);
  const r2Metric = qRes.json.metrics.find((m) => m.id === 'r2_storage_bytes');
  const snapBytes = Number(qRes.json.r2_snapshots_bytes || 0);
  assert.equal(r2Metric.used, 4096 + 20480 + 4096 + snapBytes, 'sync_assets_index + snapshots must match remaining live R2 bytes');
  console.log('[4] Full Cloud Auto-GC sweep, grace window, note_file_meta tombstone & quota sync: OK');

  // 5. Snapshot create + restore must safely pause cloud auto-GC until clients backfill restored state
  const snapCreate = await req(env, 'POST', '/api/snapshots', { note: 'pre-restore test' }, AUTH_PROOF);
  assert.equal(snapCreate.status, 200);
  const snapId = snapCreate.json.snapshot.id;
  const snapRestore = await req(env, 'POST', '/api/snapshots/restore', { id: snapId, create_safety_snapshot: false }, AUTH_PROOF);
  assert.equal(snapRestore.status, 200);
  const statusAfterRestore = await req(env, 'GET', '/api/assets/refs/status', undefined, AUTH_PROOF);
  assert.equal(statusAfterRestore.json.coverage_complete, false, 'Snapshot restore must pause auto-GC until ref backfill');
  console.log('[5] Snapshot restore safety pause on cloud auto-GC: OK');

  console.log('\n=== ALL CLOUD ZERO-KNOWLEDGE R2 AUTO-GC TESTS (5/5): PASSED! ===');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
