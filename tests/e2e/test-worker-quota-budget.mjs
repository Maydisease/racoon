#!/usr/bin/env node
/**
 * Automated Real-SQLite Quota & Query-Plan Budget Test for `cloud/worker.mjs`.
 *
 * Loads the REAL production `cloud/worker.mjs` against a REAL in-memory SQLite DB
 * (`node:sqlite` DatabaseSync) seeded to realistic production scale:
 *   - 910 `sync_records_v2` rows
 *   -  85 `sync_assets_index` rows (~109 MB)
 *   - 470 `sync_asset_ref_entities` rows
 *   - 200 `sync_asset_refs` rows
 *   -   3 `sync_mtls_certs` rows (with mTLS strict mode enabled!)
 *
 * Instruments EVERY SQL query with `EXPLAIN QUERY PLAN` to count exact Cloudflare D1
 * billed rows_read (charging full table row count for any `SCAN <table>`!), rows_written,
 * DDL calls, Worker requests, and R2 Class A / Class B operations.
 *
 * Fails loudly if any steady-state endpoint triggers a full-table scan, DDL statement,
 * unexpected R2 op, or exceeds strict per-scenario budgets.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const WORKER_PATH = path.join(ROOT, "cloud/worker.mjs");
const SCHEMA_PATH = path.join(ROOT, "cloud/schema.sql");

// Provide minimal Cloudflare WebSocketPair stub for collab upgrade tests
if (typeof globalThis.WebSocketPair === "undefined") {
  globalThis.WebSocketPair = class WebSocketPair {
    constructor() {
      const mk = () => ({ accept() {}, send() {}, close() {} });
      this[0] = mk();
      this[1] = mk();
    }
  };
}

const workerMod = await import(pathToFileURL(WORKER_PATH).href);
const worker = workerMod.default;
const { DB_ACTORS, withActor, dbFirst, resetActorUsageBufferForTest } = workerMod;

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function createInstrumentedEnv() {
  const db = new DatabaseSync(":memory:");
  const schemaSql = fs.readFileSync(SCHEMA_PATH, "utf8");
  db.exec(schemaSql);

  // Additional tables created by worker ensureQuotaTables / ensureMtlsTables
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_auth_guard (
      guard_key TEXT PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_passkeys (
      cred_id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      public_key_spki_b64 TEXT NOT NULL,
      prf_salt_b64 TEXT NOT NULL,
      wrapped_secret_b64 TEXT NOT NULL,
      sign_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sync_webauthn_challenges (
      challenge_b64u TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_asset_refs (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      asset_hash TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (entity_type, entity_id, asset_hash)
    );
    CREATE INDEX IF NOT EXISTS idx_sync_asset_refs_hash ON sync_asset_refs (asset_hash);
    CREATE TABLE IF NOT EXISTS sync_asset_ref_entities (
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (entity_type, entity_id)
    );
    CREATE TABLE IF NOT EXISTS sync_replaced_overflows (
      hash TEXT PRIMARY KEY,
      replaced_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_collab_tickets (
      ticket TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_mtls_certs (
      serial TEXT PRIMARY KEY,
      cf_cert_id TEXT NOT NULL,
      label TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'mobile',
      fingerprint_sha256 TEXT NOT NULL DEFAULT '',
      common_name TEXT NOT NULL DEFAULT '',
      issued_at INTEGER NOT NULL,
      claimed_at INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL DEFAULT 0,
      revoked INTEGER NOT NULL DEFAULT 0,
      revoked_at INTEGER NOT NULL DEFAULT 0,
      last_seen_at INTEGER NOT NULL DEFAULT 0,
      last_ip TEXT NOT NULL DEFAULT '',
      last_ua TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS sync_mtls_claims (
      token TEXT PRIMARY KEY,
      serial TEXT NOT NULL,
      label TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      mobileconfig_b64 TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  const stats = {
    reset() {
      this.workerRequests = 0;
      this.sqlCount = 0;
      this.ddlCount = 0;
      this.fullScanTables = [];
      this.d1RowsRead = 0;
      this.d1RowsWritten = 0;
      this.r2ClassA = 0;
      this.r2ClassB = 0;
      this.queries = [];
    },
  };
  stats.reset();

  function tableRowCount(tbl) {
    try {
      const r = db.prepare(`SELECT COUNT(*) AS c FROM "${tbl.replace(/"/g, "")}"`).get();
      return Number(r?.c || 0);
    } catch {
      return 0;
    }
  }

  function convertD1Params(sql, bindings) {
    // Convert SQLite numbered ?1, ?2 to positional ? matching node:sqlite
    // node:sqlite supports ?1, ?2 directly when bound in order! Let's verify.
    return { sql, params: bindings };
  }

  function estimateQueryCost(sql, bindings, returnedCount, changesCount) {
    const trimmed = sql.trim();
    const upper = trimmed.toUpperCase();
    stats.sqlCount += 1;

    if (upper.startsWith("CREATE ") || upper.startsWith("ALTER ") || upper.startsWith("DROP ")) {
      stats.ddlCount += 1;
      const ddlCost = 15; // sqlite_master catalog scan
      stats.d1RowsRead += ddlCost;
      stats.queries.push({ sql: trimmed.slice(0, 90), rowsRead: ddlCost, rowsWritten: 0, plan: ["DDL"] });
      return { rowsRead: ddlCost, rowsWritten: 0 };
    }

    let planLines = [];
    try {
      const pStmt = db.prepare(`EXPLAIN QUERY PLAN ${trimmed}`);
      const pRows = pStmt.all(...bindings);
      planLines = pRows.map((r) => String(r.detail || ""));
    } catch {
      planLines = [];
    }

    let rowsRead = 0;
    let outerRows = 1;
    for (const line of planLines) {
      const scanMatch = line.match(/\bSCAN\s+([a-zA-Z0-9_]+)/);
      if (scanMatch) {
        const tbl = scanMatch[1];
        const cnt = Math.max(1, tableRowCount(tbl));
        rowsRead += cnt;
        outerRows = Math.max(outerRows, cnt);
        if (cnt > 20) {
          stats.fullScanTables.push(`${tbl}(${cnt})`);
        }
        continue;
      }
      const searchMatch = line.match(/\bSEARCH\s+([a-zA-Z0-9_]+)/);
      if (searchMatch) {
        const tbl = searchMatch[1];
        const isCorrelated = /CORRELATED|NOT EXISTS/i.test(trimmed) && outerRows > 1;
        if (isCorrelated) {
          rowsRead += outerRows;
        } else {
          // Conservative D1 billing: PK/index probe reads at least matched rows (min 1 if non-empty)
          const tblCnt = tableRowCount(tbl);
          if (upper.startsWith("SELECT COUNT(")) {
            rowsRead += tblCnt;
          } else {
            rowsRead += Math.max(tblCnt > 0 ? 1 : 0, returnedCount);
          }
        }
      }
    }

    // Special case: COUNT(*) with no WHERE using covering index still scans all index entries in D1
    if (upper.startsWith("SELECT COUNT(") && !upper.includes("WHERE")) {
      const m = trimmed.match(/FROM\s+([a-zA-Z0-9_]+)/i);
      if (m) {
        const cnt = tableRowCount(m[1]);
        rowsRead = Math.max(rowsRead, cnt);
        if (cnt > 20 && !stats.fullScanTables.includes(`${m[1]}(${cnt})`)) {
          stats.fullScanTables.push(`${m[1]}(${cnt})`);
        }
      }
    }

    const rowsWritten =
      upper.startsWith("INSERT ") || upper.startsWith("UPDATE ") || upper.startsWith("DELETE ")
        ? Math.max(0, Number(changesCount || 0))
        : 0;

    stats.d1RowsRead += rowsRead;
    stats.d1RowsWritten += rowsWritten;
    stats.queries.push({
      sql: trimmed.replace(/\s+/g, " ").slice(0, 100),
      rowsRead,
      rowsWritten,
      plan: planLines,
    });
    return { rowsRead, rowsWritten };
  }

  function makePrepared(sql, bindings = []) {
    return {
      _sql: sql,
      _bindings: bindings,
      bind(...args) {
        return makePrepared(sql, args);
      },
      async first(col) {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...bindings);
        estimateQueryCost(sql, bindings, rows.length, 0);
        const row = rows[0] ?? null;
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all() {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...bindings);
        const { rowsRead } = estimateQueryCost(sql, bindings, rows.length, 0);
        return { results: rows, success: true, meta: { rows_read: rowsRead, rows_written: 0 } };
      },
      async run() {
        const stmt = db.prepare(sql);
        const res = stmt.run(...bindings);
        const changes = Number(res?.changes || 0);
        const { rowsRead, rowsWritten } = estimateQueryCost(sql, bindings, 0, changes);
        return { success: true, meta: { changes, rows_read: rowsRead, rows_written: rowsWritten } };
      },
    };
  }

  const D1 = {
    prepare(sql) {
      return makePrepared(sql, []);
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) {
        const upper = s._sql.trim().toUpperCase();
        if (upper.startsWith("SELECT")) {
          out.push(await s.all());
        } else {
          out.push(await s.run());
        }
      }
      return out;
    },
  };

  const r2Store = new Map();
  const R2 = {
    async get(key) {
      stats.r2ClassB += 1;
      const entry = r2Store.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.bytes.byteLength,
        httpEtag: "etag-1",
        httpMetadata: entry.httpMetadata || {},
        body: entry.bytes,
        async json() {
          return JSON.parse(new TextDecoder().decode(entry.bytes));
        },
        async arrayBuffer() {
          return entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength);
        },
      };
    },
    async head(key) {
      stats.r2ClassB += 1;
      const entry = r2Store.get(key);
      if (!entry) return null;
      return { key, size: entry.bytes.byteLength, httpEtag: "etag-1" };
    },
    async put(key, data, opts = {}) {
      stats.r2ClassA += 1;
      const bytes =
        data instanceof Uint8Array
          ? data
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : new TextEncoder().encode(String(data));
      r2Store.set(key, { bytes, uploaded: new Date(), httpMetadata: opts.httpMetadata || {} });
      return { key, size: bytes.byteLength };
    },
    async list({ prefix = "", limit = 500 } = {}) {
      stats.r2ClassA += 1;
      const objects = [];
      for (const [key, val] of r2Store.entries()) {
        if (key.startsWith(prefix)) {
          objects.push({ key, size: val.bytes.byteLength, uploaded: val.uploaded });
          if (objects.length >= limit) break;
        }
      }
      return { objects, truncated: false, cursor: null };
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      stats.r2ClassA += 1;
      for (const k of arr) r2Store.delete(k);
    },
  };

  const COLLAB_ROOM = {
    idFromName(name) {
      return name;
    },
    get() {
      return {
        async fetch() {
          return new Response(null, { status: 200 });
        },
      };
    },
  };

  return { db, r2Store, stats, env: { DB: D1, ASSETS_BUCKET: R2, COLLAB_ROOM, BOOTSTRAP_TOKEN: "test-bootstrap-token-1234567890" } };
}

function seedProductionScaleData(db, r2Store) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const month = new Date(now).toISOString().slice(0, 7);
  const authProof = "a".repeat(64);
  const authProofHash = sha256Hex(authProof);
  const desktopSerial = "1a2b3c4d5e6f";

  db.exec("BEGIN");
  const insRec = db.prepare(
    "INSERT INTO sync_records_v2 (entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64) VALUES (?, ?, ?, 0, ?, ?)"
  );
  let rev = 1;
  // 450 notes + 20 whiteboards + 200 vault_items + 140 bookmark_items + 100 note_file_meta = 910 records
  for (let i = 0; i < 450; i++) insRec.run("note", `note-${i}`, rev++, now, "x".repeat(3200));
  for (let i = 0; i < 20; i++) insRec.run("whiteboard", `wb-${i}`, rev++, now, "w".repeat(8000));
  for (let i = 0; i < 200; i++) insRec.run("vault_item", `vault-${i}`, rev++, now, "v".repeat(600));
  for (let i = 0; i < 140; i++) insRec.run("bookmark_item", `bm-${i}`, rev++, now, "b".repeat(400));
  for (let i = 0; i < 100; i++) insRec.run("note_file_meta", `file-${i}`, rev++, now, "f".repeat(250));

  const insAsset = db.prepare(
    "INSERT INTO sync_assets_index (hash, size_bytes, mime, created_at) VALUES (?, ?, 'image/png', ?)"
  );
  for (let i = 0; i < 85; i++) {
    const h = sha256Hex(`asset-${i}`);
    insAsset.run(h, 1_345_000, now - 86400_000);
    r2Store.set(`assets/${h}`, { bytes: new Uint8Array(64), uploaded: new Date(now - 86400_000), httpMetadata: {} });
  }

  const insEnt = db.prepare("INSERT INTO sync_asset_ref_entities (entity_type, entity_id, updated_at) VALUES (?, ?, ?)");
  for (let i = 0; i < 450; i++) insEnt.run("note", `note-${i}`, now);
  for (let i = 0; i < 20; i++) insEnt.run("whiteboard", `wb-${i}`, now);

  const insRef = db.prepare("INSERT INTO sync_asset_refs (entity_type, entity_id, asset_hash, updated_at) VALUES (?, ?, ?, ?)");
  for (let i = 0; i < 200; i++) {
    insRef.run("note", `note-${i}`, sha256Hex(`asset-${i % 85}`), now);
  }

  const insCert = db.prepare(
    `INSERT INTO sync_mtls_certs (serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, claimed_at, expires_at, revoked, revoked_at, last_seen_at, last_ip, last_ua)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, '127.0.0.1', 'RacoonDesktop')`
  );
  insCert.run(desktopSerial, "cf-1", "MacBook Pro", "desktop", "deadbeef".repeat(8), "mac", now - 86400_000, now - 86400_000, now + 365 * 86400_000, now - 10_000);
  insCert.run("2b3c4d5e6f70", "cf-2", "iPhone", "mobile", "cafebabe".repeat(8), "iphone", now - 86400_000, now - 86400_000, now + 365 * 86400_000, now - 60_000);
  insCert.run("3c4d5e6f7081", "cf-3", "iPad", "mobile", "feedface".repeat(8), "ipad", now - 86400_000, now - 86400_000, now + 365 * 86400_000, now - 120_000);

  db.prepare("INSERT INTO sync_usage_daily (day, worker_requests, d1_rows_read, d1_rows_written, updated_at) VALUES (?, 120, 4200, 95, ?)").run(day, now);
  db.prepare("INSERT INTO sync_usage_monthly (month, r2_class_a, r2_class_b, updated_at) VALUES (?, 419, 440, ?)").run(month, now);

  const setMeta = db.prepare("INSERT INTO sync_meta (key, value, updated_at) VALUES (?, ?, ?)");
  setMeta.run("auth_proof_hash", authProofHash, now);
  setMeta.run("latest_rev", "2205", now);
  setMeta.run("mtls_strict", "1", now);
  setMeta.run("quota_warn_pct", "20", now);
  setMeta.run("quota_stop_pct", "60", now);
  setMeta.run("quota_hard_stop", "1", now);
  setMeta.run(
    "quota_storage_summary",
    JSON.stringify({ d1_bytes: 3_890_000, record_count: 910, r2_bytes: 114_325_000, asset_count: 85, updated_at: now - 3600_000 }),
    now
  );
  setMeta.run(
    "r2_auto_gc_summary",
    JSON.stringify({
      coverage_complete: true,
      uncovered_count: 0,
      tracked_entities: 470,
      total_refs: 200,
      pending_replaced_overflows: 0,
      last_run_at: now - 3600_000,
      last_deleted: 0,
      last_freed_bytes: 0,
      cached_at: now - 3600_000,
    }),
    now
  );
  setMeta.run(
    "online_clients",
    JSON.stringify([
      {
        id: `cert-${desktopSerial}`,
        kind: "desktop",
        name: "MacBook Pro",
        version: "2.40.0",
        ip: "127.0.0.1",
        ua: "RacoonDesktop/2.40.0",
        location: "",
        isp: "",
        colo: "",
        mtls_verified: true,
        cert_serial: desktopSerial,
        cert_cn: "MacBook Pro",
        cert_sha1: "aa".repeat(20),
        last_seen: now - 10_000,
      },
    ]),
    now
  );
  setMeta.run(
    "quota_official_anchor",
    JSON.stringify({
      day,
      month,
      calibrated_at: now - 600_000,
      official: {
        workers_daily_requests: 966,
        d1_daily_rows_written: 934,
        d1_daily_rows_read: 1209842,
        d1_storage_bytes: 3_890_000,
        r2_storage_bytes: 114_368_000,
        r2_monthly_class_a: 419,
        r2_monthly_class_b: 440,
      },
      baseline_local: {
        workers_daily_requests: 120,
        d1_daily_rows_written: 95,
        d1_daily_rows_read: 4200,
        d1_storage_bytes: 3_890_000,
        r2_storage_bytes: 114_325_000,
        r2_monthly_class_a: 419,
        r2_monthly_class_b: 440,
      },
    }),
    now
  );
  db.exec("COMMIT");

  return { authProof, desktopSerial };
}

function makeReq(urlPath, { method = "GET", authProof, desktopSerial, body, extraHeaders = {} }) {
  const headers = new Headers({
    "CF-Connecting-IP": "127.0.0.1",
    "User-Agent": "RacoonDesktop/2.40.0",
    "X-Racoon-Client-Kind": "desktop",
    "X-Racoon-Client-Name": encodeURIComponent("MacBook Pro"),
    "X-Racoon-Client-Version": "2.40.0",
    ...extraHeaders,
  });
  if (authProof) headers.set("Authorization", `Bearer ${authProof}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const req = new Request(`https://racoon.example.com${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  Object.defineProperty(req, "cf", {
    value: {
      tlsClientAuth: {
        certPresented: "1",
        certVerified: "SUCCESS",
        certRevoked: "0",
        certSerial: desktopSerial,
        certSubjectDN: "CN=MacBook Pro",
        certFingerprintSHA1: "aa".repeat(20),
        certFingerprintSHA256: "deadbeef".repeat(8),
      },
    },
  });
  return req;
}

async function callWorker(ctx, label, urlPath, opts) {
  ctx.stats.reset();
  const req = makeReq(urlPath, opts);
  const bgPromises = [];
  const resp = await worker.fetch(req, ctx.env, { waitUntil: (p) => bgPromises.push(p) });
  await Promise.all(bgPromises);
  let json = null;
  try {
    json = await resp.clone().json();
  } catch {}
  return {
    label,
    status: resp.status,
    json,
    sqlCount: ctx.stats.sqlCount,
    ddlCount: ctx.stats.ddlCount,
    fullScans: [...ctx.stats.fullScanTables],
    rowsRead: ctx.stats.d1RowsRead,
    rowsWritten: ctx.stats.d1RowsWritten,
    r2ClassA: ctx.stats.r2ClassA,
    r2ClassB: ctx.stats.r2ClassB,
    queries: [...ctx.stats.queries],
  };
}

// ==================== RUN BENCHMARK SUITE ====================
resetActorUsageBufferForTest();
const ctx = createInstrumentedEnv();
const { authProof, desktopSerial } = seedProductionScaleData(ctx.db, ctx.r2Store);
const authOpts = { authProof, desktopSerial };

// 0. Real-Name Actor Enforcement Gate ("用量实名制" 硬拦截验证)
await assert.rejects(
  () => dbFirst(ctx.env, null, "SELECT 1"),
  /DB_ACTOR_REQUIRED/,
  "Missing actor must be rejected at lowest DB layer"
);
await assert.rejects(
  () => dbFirst(ctx.env, "unregistered_task_xyz", "SELECT 1"),
  /DB_ACTOR_REQUIRED/,
  "Unregistered actor string must be rejected at lowest DB layer"
);
assert.throws(
  () => withActor(ctx.env, { id: "sync_pull", label: "forged" }),
  /DB_ACTOR_REQUIRED/,
  "Forged actor object not from DB_ACTORS registry must be rejected"
);
const validProbe = await dbFirst(ctx.env, DB_ACTORS.HEALTH_PROBE, "SELECT value FROM sync_meta WHERE key = ?1", ["latest_rev"]);
assert.equal(validProbe?.value, "2205", "Registered DB_ACTORS constant must succeed");
resetActorUsageBufferForTest();

const results = [];

// 1. Cold-isolate idle startup sync check: GET /api/sync/pull?since=2205&limit=200
results.push(
  await callWorker(ctx, "1. Startup idle pull (since=2205)", "/api/sync/pull?since=2205&limit=200", {
    ...authOpts,
    extraHeaders: { "X-Racoon-Task": "desktop:delta_sync_pull" },
  })
);

// 2. Background presence poll: GET /api/sync/status
results.push(
  await callWorker(ctx, "2. Idle presence poll (/api/sync/status)", "/api/sync/status", {
    ...authOpts,
    extraHeaders: { "X-Racoon-Task": "desktop:presence_poll" },
  })
);

// 3. Collab WS upgrade (note:_index)
results.push(
  await callWorker(ctx, "3. Collab WS connect (note:_index)", "/api/collab/room/note:_index?peer=desktop-1", {
    ...authOpts,
    extraHeaders: {
      "X-Racoon-Task": "desktop:collab_ws",
      Upgrade: "websocket",
      Connection: "Upgrade",
      "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
      "Sec-WebSocket-Version": "13",
    },
  })
);

// 4. Open Settings -> Cloud Sync: POST /api/quota/calibrate (official GraphQL anchor)
results.push(
  await callWorker(ctx, "4. Settings quota calibrate (/api/quota/calibrate)", "/api/quota/calibrate", {
    ...authOpts,
    method: "POST",
    extraHeaders: { "X-Racoon-Task": "desktop:settings_quota_open" },
    body: {
      workers_daily_requests: 970,
      d1_daily_rows_written: 935,
      d1_daily_rows_read: 1209900,
      d1_storage_bytes: 3_890_000,
      r2_storage_bytes: 114_368_000,
      r2_monthly_class_a: 419,
      r2_monthly_class_b: 440,
    },
  })
);

// 5. Open Settings -> Cloud Sync: GET /api/mtls/status
results.push(
  await callWorker(ctx, "5. Settings mTLS status (/api/mtls/status)", "/api/mtls/status", authOpts)
);

// 6. Quota read within cooldown: GET /api/quota
results.push(
  await callWorker(ctx, "6. Quota read (/api/quota)", "/api/quota", authOpts)
);

// 7. Health check: GET /api/health
results.push(
  await callWorker(ctx, "7. Health probe (/api/health)", "/api/health", authOpts)
);

console.log("\n=== Racoon Cloud Worker Real-SQLite Quota Budget Report (910 records / 85 assets / mTLS strict) ===\n");
console.log(
  "Scenario".padEnd(52) +
    "HTTP".padEnd(6) +
    "SQL".padEnd(5) +
    "DDL".padEnd(5) +
    "D1 Read".padEnd(10) +
    "D1 Write".padEnd(10) +
    "R2 A/B".padEnd(8) +
    "Full Scans"
);
console.log("-".repeat(110));

let restartTotalRead = 0;
let restartTotalWrite = 0;
let restartTotalR2 = 0;
let restartTotalDdl = 0;

for (const r of results) {
  console.log(
    r.label.padEnd(52) +
      String(r.status).padEnd(6) +
      String(r.sqlCount).padEnd(5) +
      String(r.ddlCount).padEnd(5) +
      String(r.rowsRead).padEnd(10) +
      String(r.rowsWritten).padEnd(10) +
      `${r.r2ClassA}/${r.r2ClassB}`.padEnd(8) +
      (r.fullScans.length ? r.fullScans.join(", ") : "NONE")
  );
  if (r.fullScans.length > 0 || r.ddlCount > 0) {
    console.log("   Queries:", r.queries);
  }
  restartTotalRead += r.rowsRead;
  restartTotalWrite += r.rowsWritten;
  restartTotalR2 += r.r2ClassA + r.r2ClassB;
  restartTotalDdl += r.ddlCount;
}

console.log("-".repeat(110));
console.log(
  "TOTAL across all 7 scenarios".padEnd(52) +
    "".padEnd(6) +
    "".padEnd(5) +
    String(restartTotalDdl).padEnd(5) +
    String(restartTotalRead).padEnd(10) +
    String(restartTotalWrite).padEnd(10) +
    `${restartTotalR2}`
);

// ==================== STRICT ASSERTIONS ====================
for (const r of results) {
  assert.equal(r.status, 200, `${r.label} expected HTTP 200, got ${r.status}`);
  assert.equal(r.ddlCount, 0, `${r.label} must run 0 DDL queries on existing DB, ran ${r.ddlCount}`);
  assert.deepEqual(r.fullScans, [], `${r.label} triggered forbidden full-table scan: ${r.fullScans.join(", ")}`);
  assert.equal(r.r2ClassA, 0, `${r.label} must trigger 0 R2 Class A ops`);
  assert.equal(r.r2ClassB, 0, `${r.label} must trigger 0 R2 Class B ops`);
}

// Per-endpoint strict budgets
assert.ok(results[0].rowsRead <= 18, `Idle pull D1 read too high: ${results[0].rowsRead}`);
assert.equal(results[0].rowsWritten, 0, `Idle pull must do 0 D1 writes, did ${results[0].rowsWritten}`);

assert.ok(results[1].rowsRead <= 10, `Idle presence poll D1 read too high: ${results[1].rowsRead}`);
assert.equal(results[1].rowsWritten, 0, `Idle presence poll (within 3m) must do 0 D1 writes, did ${results[1].rowsWritten}`);
assert.equal(results[1].json.self_client.name, "MacBook Pro", "Presence must resolve mTLS cert label via preloadedCertRow");

assert.ok(results[2].rowsRead <= 18, `Collab WS upgrade D1 read too high: ${results[2].rowsRead}`);
assert.equal(results[2].rowsWritten, 0, `Collab WS upgrade must do 0 D1 writes`);

assert.ok(results[3].rowsRead <= 18, `Quota calibrate D1 read too high: ${results[3].rowsRead}`);
assert.equal(results[3].rowsWritten, 1, `Quota calibrate should do exactly 1 D1 write (anchor), did ${results[3].rowsWritten}`);
assert.equal(results[3].json.r2_auto_gc?.coverage_complete, true, "Calibrate response must include cached r2_auto_gc without extra scan");
assert.equal(results[3].json.calibration?.source, "cloudflare_official");

assert.ok(results[4].rowsRead <= 10, `mTLS status D1 read too high: ${results[4].rowsRead}`);
assert.equal(results[4].rowsWritten, 0, `mTLS status must do 0 D1 writes`);

assert.ok(results[5].rowsRead <= 18, `GET /api/quota D1 read too high: ${results[5].rowsRead}`);
assert.equal(results[5].rowsWritten, 0, `GET /api/quota must do 0 D1 writes`);
assert.equal(results[5].json.r2_auto_gc?.coverage_complete, true, "GET /api/quota must include cached r2_auto_gc");

assert.ok(results[6].rowsRead <= 20, `GET /api/health D1 read too high: ${results[6].rowsRead}`);
assert.equal(results[6].rowsWritten, 0, `GET /api/health must do 0 D1 writes`);

// Total across a full restart + opening Settings + health check MUST be < 100 D1 rows (down from ~3,020!)
assert.ok(restartTotalRead <= 95, `Combined 7-endpoint D1 reads exceeded budget: ${restartTotalRead}`);
assert.ok(restartTotalWrite <= 1, `Combined 7-endpoint D1 writes exceeded budget: ${restartTotalWrite}`);

// Verify stop-loss circuit breaker STILL trips accurately when official calibrated usage >= stop_pct!
const tripRes = await callWorker(ctx, "8. Stop-loss trip calibration (65% >= 60%)", "/api/quota/calibrate", {
  ...authOpts,
  method: "POST",
  body: {
    workers_daily_requests: 65_000,
    d1_daily_rows_written: 935,
    d1_daily_rows_read: 1209900,
    d1_storage_bytes: 3_890_000,
    r2_storage_bytes: 114_368_000,
    r2_monthly_class_a: 419,
    r2_monthly_class_b: 440,
  },
});
assert.equal(tripRes.status, 200);
assert.equal(tripRes.json.stop_loss_active, true, "Calibrated 65% must activate stop_loss_active");

const blockedPull = await callWorker(ctx, "9. Blocked pull under stop-loss", "/api/sync/pull?since=2205", authOpts);
assert.equal(blockedPull.status, 429, "Pull must be blocked with HTTP 429 when stop_loss_active");
assert.equal(blockedPull.json.error, "quota_stop_loss");

// Reset anchor back to safe level and simulate 1 hour of idle desktop running (30 x 120s polls)
await callWorker(ctx, "10. Restore safe anchor", "/api/quota/calibrate", {
  ...authOpts,
  method: "POST",
  body: {
    workers_daily_requests: 970,
    d1_daily_rows_written: 935,
    d1_daily_rows_read: 1209900,
    d1_storage_bytes: 3_890_000,
    r2_storage_bytes: 114_368_000,
    r2_monthly_class_a: 419,
    r2_monthly_class_b: 440,
  },
});

let hourReqs = 0;
let hourRead = 0;
let hourWrite = 0;
let hourR2 = 0;
for (let i = 0; i < 30; i++) {
  const poll = await callWorker(ctx, `idle-poll-${i}`, "/api/sync/status", authOpts);
  assert.equal(poll.status, 200);
  assert.deepEqual(poll.fullScans, []);
  hourReqs += 1;
  hourRead += poll.rowsRead;
  hourWrite += poll.rowsWritten;
  hourR2 += poll.r2ClassA + poll.r2ClassB;
}
console.log(
  `\n1-Hour Idle Desktop Polling (30 x 120s /api/sync/status): ${hourReqs} reqs, ${hourRead} D1 rows read, ${hourWrite} D1 writes, ${hourR2} R2 ops`
);
assert.ok(hourRead <= 180, `1-hour idle D1 reads exceeded budget: ${hourRead}`);
assert.equal(hourR2, 0, "1-hour idle polling must trigger 0 R2 ops");

// Verify Real-Name Actor Breakdown returned in GET /api/quota!
const bdRes = await callWorker(ctx, "11. Inspect actor_breakdown (/api/quota)", "/api/quota", authOpts);
assert.equal(bdRes.status, 200);
const ab = bdRes.json?.actor_breakdown;
assert.ok(ab && Array.isArray(ab.items) && ab.items.length >= 6, `Expected rich actor_breakdown, got: ${JSON.stringify(ab)}`);
assert.equal(ab.registered_count, Object.keys(DB_ACTORS).length);

const byId = new Map(ab.items.map((x) => [x.actor_id, x]));
assert.ok(byId.get("sync_pull")?.requests >= 1, "sync_pull must be attributed");
assert.ok(byId.get("sync_pull")?.sources?.some((s) => s.task === "desktop:delta_sync_pull"), "sync_pull must preserve X-Racoon-Task source");
assert.ok(byId.get("sync_status")?.requests >= 31, "sync_status must reflect all 31 polls");
assert.ok(byId.get("mtls_gate")?.sql_queries >= 35, "mtls_gate must attribute all cert checks");
assert.ok(byId.get("quota_calibrate")?.rows_written >= 1, "quota_calibrate must attribute anchor writes");

console.log("\n=== Real-Name Actor Breakdown (GET /api/quota -> actor_breakdown) ===");
for (const it of ab.items) {
  const srcs = (it.sources || []).map((s) => `${s.task}×${s.count}`).join(", ");
  console.log(
    `  ${it.label.padEnd(14)} (${it.actor_id.padEnd(16)}) req=${String(it.requests).padEnd(3)} sql=${String(it.sql_queries).padEnd(3)} read=${String(it.rows_read).padEnd(4)} write=${String(it.rows_written).padEnd(3)} r2=${it.r2_class_a}/${it.r2_class_b}${srcs ? `  [${srcs}]` : ""}`
  );
}

console.log("\n✅ ALL REAL-NAME ATTRIBUTION, QUOTA BUDGET, 1-HOUR IDLE & STOP-LOSS ASSERTIONS PASSED!");
