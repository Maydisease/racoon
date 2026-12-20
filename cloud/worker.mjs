// Racoon Cloud Zero-Knowledge E2EE Sync Worker + Hard Free-Tier Quota Circuit Breaker
// Runs on the user's own Cloudflare Workers + D1 + (optional) R2 + Static Assets.
// Zero external dependencies. Server stores ONLY encrypted ciphertext and hashed auth_proof.

const API_VERSION = "2.44.0";
const R2_SNAPSHOT_INDEX_KEY = "_snapshots/index.json";
const R2_SNAPSHOT_RETENTION_DAYS = 30;
const R2_SNAPSHOT_MIN_AUTO_KEEP = 10;
const R2_SNAPSHOT_MAX_PRE_RESTORE = 6;
const R2_SNAPSHOT_MAX_PRE_UPGRADE = 3;
const R2_LAZY_SNAPSHOT_INTERVAL_MS = 26 * 60 * 60 * 1000;
const R2_AUTO_GC_GRACE_MS = 10 * 60 * 1000;
const R2_REPLACED_OVERFLOW_GRACE_MS = 60 * 1000;
const R2_AUTO_GC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const ASSET_REF_ENTITY_TYPES = new Set([
  "note",
  "whiteboard",
  "whiteboard_snapshot",
  "vault_layout",
]);
const COLLAB_PROTOCOL_VERSION = 0x01;
const COLLAB_FRAME_DOC_UPDATE = 0x01;
const COLLAB_FRAME_DOC_SNAPSHOT = 0x02;
const COLLAB_FRAME_AWARENESS = 0x03;
const COLLAB_FRAME_SYNC_REQ = 0x04;
const COLLAB_FRAME_SERVER_HELLO = 0x10;
const COLLAB_FRAME_SERVER_PEER_LEFT = 0x11;
const COLLAB_FRAME_SERVER_ACK = 0x12;
const COLLAB_MAX_FRAME_BYTES = 512 * 1024;
const COLLAB_MIN_ENCRYPTED_FRAME_BYTES = 2 + 12 + 16 + 1; // ver + type + 12B IV + 16B GCM tag + >=1B payload
const COLLAB_MAX_LOG_ROWS = 400;
const COLLAB_MAX_SOCKETS = 32;
const COLLAB_MAX_HELLO_BYTES = 700 * 1024; // Stay safely under Cloudflare 1 MiB WS frame limit
const COLLAB_TICKET_TTL_MS = 30_000;
const SYNC_JOB_STALE_MS = 45_000;
const PRESENCE_TTL_MS = 300_000;        // 5 minutes online window (covers 120s desktop probe + 60s web poll)
const PRESENCE_WRITE_MIN_MS = 180_000;  // Throttle D1 presence writes to ~1/3min/client to protect free tier
const PRESENCE_MAX_CLIENTS = 16;
const MTLS_CLAIM_MAX_ATTEMPTS = 5;
const MTLS_CLAIM_MAX_TTL_MS = 15 * 60 * 1000;
const AUTH_MAX_FAILS = 5;
const AUTH_GLOBAL_MAX_FAILS = 25;
const AUTH_LOCKOUT_MS = 15 * 60 * 1000;
const MIN_PBKDF2_ITERS = 600_000;
const MAX_PBKDF2_ITERS = 5_000_000;
const WEBAUTHN_CHALLENGE_TTL_MS = 3 * 60 * 1000;
const MAX_PUSH_BATCH = 200;
const MAX_PULL_LIMIT = 500;
const MAX_PULL_BYTES = 1_400_000; // ~1.4MB soft response cap so each streaming page returns fast
const MAX_ASSET_BYTES = 25 * 1024 * 1024; // 25 MiB per encrypted RCNE/asset blob

// Official Cloudflare Free-Tier Limits (strictly enforced to guarantee $0 billing)
const FREE_LIMITS = {
  workers_daily_requests: 100_000,               // 100k requests / UTC day
  d1_daily_rows_read:     5_000_000,             // 5M rows read / UTC day
  d1_daily_rows_written:  100_000,               // 100k rows written / UTC day
  d1_storage_bytes:       500 * 1024 * 1024,     // 500 MB per D1 database on Free Plan
  r2_storage_bytes:       10 * 1024 * 1024 * 1024,// 10 GB total across account
  r2_monthly_class_a:     1_000_000,             // 1M Class A ops (PUT/LIST) / UTC month
  r2_monthly_class_b:     10_000_000,            // 10M Class B ops (GET/HEAD) / UTC month
};

const DEFAULT_WARN_PCT = 20;
const DEFAULT_STOP_PCT = 60;

// ==================== REAL-NAME DB / R2 USAGE ATTRIBUTION ("用量实名制") ====================
// Single source of truth for EVERY task allowed to query D1 or access R2.
// Any new task or background job MUST register an entry here; unregistered calls throw at runtime.
export const DB_ACTORS = Object.freeze({
  MTLS_GATE:        Object.freeze({ id: "mtls_gate",        label: "mTLS 证书门禁",       group: "auth" }),
  AUTH_GUARD:       Object.freeze({ id: "auth_guard",       label: "认证与防爆破校验",     group: "auth" }),
  SYNC_PULL:        Object.freeze({ id: "sync_pull",        label: "增量拉取同步",         group: "sync" }),
  SYNC_PUSH:        Object.freeze({ id: "sync_push",        label: "增量推送同步",         group: "sync" }),
  SYNC_STATUS:      Object.freeze({ id: "sync_status",      label: "在线状态与进度心跳",   group: "sync" }),
  SYNC_BOOTSTRAP:   Object.freeze({ id: "sync_bootstrap",   label: "密钥槽初始化与解锁",   group: "sync" }),
  QUOTA_CHECK:      Object.freeze({ id: "quota_check",      label: "额度查询与止损检查",   group: "quota" }),
  QUOTA_CALIBRATE:  Object.freeze({ id: "quota_calibrate",  label: "官方用量校准",         group: "quota" }),
  QUOTA_POLICY:     Object.freeze({ id: "quota_policy",     label: "止损阈值配置",         group: "quota" }),
  HEALTH_PROBE:     Object.freeze({ id: "health_probe",     label: "服务健康探活",         group: "system" }),
  COLLAB_TICKET:    Object.freeze({ id: "collab_ticket",    label: "协同门票签发",         group: "collab" }),
  COLLAB_CONNECT:   Object.freeze({ id: "collab_connect",   label: "实时协同建连",         group: "collab" }),
  ASSET_TRANSFER:   Object.freeze({ id: "asset_transfer",   label: "R2 附件读写",          group: "r2" }),
  ASSET_LIST:       Object.freeze({ id: "asset_list",       label: "R2 附件列举",          group: "r2" }),
  ASSET_GC_MANUAL:  Object.freeze({ id: "asset_gc_manual",  label: "手动清理孤儿附件",     group: "r2" }),
  ASSET_REFS_SYNC:  Object.freeze({ id: "asset_refs_sync",  label: "附件引用索引补齐",     group: "r2" }),
  ASSET_AUTO_GC:    Object.freeze({ id: "asset_auto_gc",    label: "自动清理孤儿附件",     group: "cron" }),
  SNAPSHOT_LIST:    Object.freeze({ id: "snapshot_list",    label: "查看云端快照列表",     group: "backup" }),
  SNAPSHOT_CREATE:  Object.freeze({ id: "snapshot_create",  label: "创建云端密文快照",     group: "backup" }),
  SNAPSHOT_RESTORE: Object.freeze({ id: "snapshot_restore", label: "恢复云端密文快照",     group: "backup" }),
  SNAPSHOT_DELETE:  Object.freeze({ id: "snapshot_delete",  label: "删除云端密文快照",     group: "backup" }),
  MTLS_ADMIN:       Object.freeze({ id: "mtls_admin",       label: "设备证书管理",         group: "auth" }),
  MTLS_CLAIM:       Object.freeze({ id: "mtls_claim",       label: "扫码领取设备证书",     group: "auth" }),
  PASSKEY_AUTH:     Object.freeze({ id: "passkey_auth",     label: "生物识别通行密钥",     group: "auth" }),
  CRON_MAINTENANCE:   Object.freeze({ id: "cron_maintenance",   label: "每日定时巡检与维护",   group: "cron" }),
  SCHEMA_INIT:        Object.freeze({ id: "schema_init",        label: "建表与迁移检查",       group: "system" }),
  USAGE_ACCOUNTING:   Object.freeze({ id: "usage_accounting",   label: "用量统计落盘",         group: "system" }),
  NEWS_ONBOARD:       Object.freeze({ id: "news_onboard",       label: "AI 新闻入职说明领取",  group: "news" }),
  NEWS_AGENT_CONTEXT: Object.freeze({ id: "news_agent_context", label: "AI 拉取兴趣与防重列表", group: "news" }),
  NEWS_AGENT_PUSH:    Object.freeze({ id: "news_agent_push",    label: "AI 投递新闻条目",      group: "news" }),
  NEWS_AGENT_MEDIA:   Object.freeze({ id: "news_agent_media",   label: "AI 上传新闻封面图",    group: "news" }),
  NEWS_AGENT_REPORT:  Object.freeze({ id: "news_agent_report",  label: "AI 故障与异常汇报",    group: "news" }),
  NEWS_CLIENT_SYNC:   Object.freeze({ id: "news_client_sync",   label: "桌面端增量拉取新闻",   group: "news" }),
  NEWS_ADMIN:         Object.freeze({ id: "news_admin",         label: "新闻兴趣与订阅源管理", group: "news" }),
});

const DB_ACTOR_BY_ID = new Map(Object.values(DB_ACTORS).map((a) => [a.id, a]));
const ACTOR_FLUSH_ROWS_READ_THRESHOLD = 300;
const ACTOR_FLUSH_ROWS_WRITTEN_THRESHOLD = 10;
const ACTOR_FLUSH_REQUESTS_THRESHOLD = 20;

// In-isolate accumulator for zero-write-overhead idle metering; piggybacked into D1 on real writes / calibrate / cron.
let actorDeltaDay = "";
const actorDeltaMap = new Map();
let actorDeltaDirtySummary = { requests: 0, rows_read: 0, rows_written: 0, r2_ops: 0 };

export function resetActorUsageBufferForTest() {
  actorDeltaDay = "";
  actorDeltaMap.clear();
  actorDeltaDirtySummary = { requests: 0, rows_read: 0, rows_written: 0, r2_ops: 0 };
}

export function resolveValidActor(actor) {
  if (actor && typeof actor === "object" && typeof actor.id === "string") {
    const registered = DB_ACTOR_BY_ID.get(actor.id);
    if (registered && registered === actor) return registered;
  }
  if (typeof actor === "string") {
    const registered = DB_ACTOR_BY_ID.get(actor);
    if (registered) return registered;
  }
  throw new Error(
    `[DB_ACTOR_REQUIRED] Unregistered or missing DB actor: ${String(actor?.id ?? actor ?? "")}. Register it in DB_ACTORS first.`
  );
}

function sanitizeClientTask(raw) {
  const s = String(raw || "").trim().replace(/[^a-zA-Z0-9._:/-]/g, "").slice(0, 64);
  return s || "";
}

function getOrInitActorDelta(actorObj, nowMs = Date.now()) {
  const day = utcDayStr(nowMs);
  if (actorDeltaDay !== day) {
    actorDeltaDay = day;
    actorDeltaMap.clear();
    actorDeltaDirtySummary = { requests: 0, rows_read: 0, rows_written: 0, r2_ops: 0 };
  }
  let entry = actorDeltaMap.get(actorObj.id);
  if (!entry) {
    entry = {
      requests: 0,
      sql_queries: 0,
      rows_read: 0,
      rows_written: 0,
      r2_class_a: 0,
      r2_class_b: 0,
      last_at: nowMs,
      sources: {},
    };
    actorDeltaMap.set(actorObj.id, entry);
  }
  entry.last_at = Math.max(entry.last_at || 0, nowMs);
  return entry;
}

function recordActorRequest(actor, clientTask = "") {
  const valid = resolveValidActor(actor);
  const entry = getOrInitActorDelta(valid);
  entry.requests += 1;
  actorDeltaDirtySummary.requests += 1;
  const cleanTask = sanitizeClientTask(clientTask);
  if (cleanTask) {
    entry.sources[cleanTask] = (entry.sources[cleanTask] || 0) + 1;
  }
}

function recordActorDbMetrics(actor, sqlQueries, rowsRead, rowsWritten, clientTask = "") {
  const valid = resolveValidActor(actor);
  if (valid.id === DB_ACTORS.USAGE_ACCOUNTING.id) return;
  const entry = getOrInitActorDelta(valid);
  const q = Math.max(0, Number(sqlQueries) || 0);
  const rr = Math.max(0, Math.round(Number(rowsRead) || 0));
  const rw = Math.max(0, Math.round(Number(rowsWritten) || 0));
  entry.sql_queries += q;
  entry.rows_read += rr;
  entry.rows_written += rw;
  actorDeltaDirtySummary.rows_read += rr;
  actorDeltaDirtySummary.rows_written += rw;
  const cleanTask = sanitizeClientTask(clientTask);
  if (cleanTask && !entry.sources[cleanTask]) {
    entry.sources[cleanTask] = 1;
  }
}

function recordActorR2Metrics(actor, classA, classB, clientTask = "") {
  const valid = resolveValidActor(actor);
  const entry = getOrInitActorDelta(valid);
  const a = Math.max(0, Number(classA) || 0);
  const b = Math.max(0, Number(classB) || 0);
  entry.r2_class_a += a;
  entry.r2_class_b += b;
  actorDeltaDirtySummary.r2_ops += a + b;
  const cleanTask = sanitizeClientTask(clientTask);
  if (cleanTask && !entry.sources[cleanTask]) {
    entry.sources[cleanTask] = 1;
  }
}

function wrapMeteredDb(rawDb, actor, clientTask = "") {
  if (!rawDb) return rawDb;
  const validActor = resolveValidActor(actor);
  const baseDb = rawDb.__rawDb || rawDb;

  function wrapStmt(rawStmt, sql) {
    return {
      _rawStmt: rawStmt,
      _sql: sql,
      bind(...args) {
        return wrapStmt(rawStmt.bind(...args), sql);
      },
      async first(colName) {
        // Use .all() underneath so Cloudflare D1 returns exact meta.rows_read & meta.rows_written
        if (typeof rawStmt.all === "function") {
          const res = await rawStmt.all();
          const rows = Array.isArray(res?.results) ? res.results : [];
          const rr = res?.meta?.rows_read !== undefined ? Number(res.meta.rows_read) : rows.length;
          const rw = res?.meta?.rows_written !== undefined ? Number(res.meta.rows_written) : 0;
          recordActorDbMetrics(validActor, 1, rr, rw, clientTask);
          const row = rows[0] ?? null;
          if (!row) return null;
          return colName !== undefined ? row[colName] : row;
        }
        const row = await rawStmt.first(colName);
        recordActorDbMetrics(validActor, 1, row ? 1 : 0, 0, clientTask);
        return row;
      },
      async all() {
        const res = await rawStmt.all();
        const rows = Array.isArray(res?.results) ? res.results : [];
        const rr = res?.meta?.rows_read !== undefined ? Number(res.meta.rows_read) : rows.length;
        const rw = res?.meta?.rows_written !== undefined ? Number(res.meta.rows_written) : 0;
        recordActorDbMetrics(validActor, 1, rr, rw, clientTask);
        return res;
      },
      async run() {
        const res = await rawStmt.run();
        const rr = res?.meta?.rows_read !== undefined ? Number(res.meta.rows_read) : 0;
        const rw = res?.meta?.rows_written !== undefined
          ? Number(res.meta.rows_written)
          : Number(res?.meta?.changes || 0);
        recordActorDbMetrics(validActor, 1, rr, rw, clientTask);
        return res;
      },
    };
  }

  return {
    __rawDb: baseDb,
    __actor: validActor,
    prepare(sql) {
      return wrapStmt(baseDb.prepare(sql), sql);
    },
    async batch(stmts) {
      const list = Array.isArray(stmts) ? stmts : [];
      const rawStmts = list.map((s) => (s && s._rawStmt ? s._rawStmt : s));
      const resList = await baseDb.batch(rawStmts);
      let rr = 0;
      let rw = 0;
      for (const r of resList || []) {
        if (r?.meta?.rows_read !== undefined) rr += Number(r.meta.rows_read);
        else if (Array.isArray(r?.results)) rr += r.results.length;
        if (r?.meta?.rows_written !== undefined) rw += Number(r.meta.rows_written);
        else if (r?.meta?.changes !== undefined) rw += Number(r.meta.changes);
      }
      recordActorDbMetrics(validActor, list.length, rr, rw, clientTask);
      return resList;
    },
  };
}

function wrapMeteredR2(rawR2, actor, clientTask = "") {
  if (!rawR2) return rawR2;
  const validActor = resolveValidActor(actor);
  const baseR2 = rawR2.__rawR2 || rawR2;
  return {
    __rawR2: baseR2,
    __actor: validActor,
    async get(key, opts) {
      recordActorR2Metrics(validActor, 0, 1, clientTask);
      return await baseR2.get(key, opts);
    },
    async head(key) {
      recordActorR2Metrics(validActor, 0, 1, clientTask);
      return await baseR2.head(key);
    },
    async put(key, value, opts) {
      recordActorR2Metrics(validActor, 1, 0, clientTask);
      return await baseR2.put(key, value, opts);
    },
    async list(opts) {
      recordActorR2Metrics(validActor, 1, 0, clientTask);
      return await baseR2.list(opts);
    },
    async delete(keys) {
      recordActorR2Metrics(validActor, 1, 0, clientTask);
      return await baseR2.delete(keys);
    },
  };
}

// Creates a concurrency-safe scoped env bound to a registered DB_ACTORS constant.
export function withActor(env, actor, clientTask = undefined) {
  const validActor = resolveValidActor(actor);
  const task = clientTask !== undefined ? sanitizeClientTask(clientTask) : (env?.__clientTask || "");
  const baseDb = env?.__rawDb || env?.DB?.__rawDb || env?.DB || null;
  const baseNewsDb = env?.__rawNewsDb || env?.NEWS_DB?.__rawDb || env?.NEWS_DB || null;
  const baseR2 = env?.__rawR2 || env?.ASSETS_BUCKET?.__rawR2 || env?.ASSETS_BUCKET || null;
  return {
    ...env,
    __rawDb: baseDb,
    __rawNewsDb: baseNewsDb,
    __rawR2: baseR2,
    __actor: validActor,
    __clientTask: task,
    DB: baseDb ? wrapMeteredDb(baseDb, validActor, task) : env?.DB,
    NEWS_DB: baseNewsDb ? wrapMeteredDb(baseNewsDb, validActor, task) : env?.NEWS_DB,
    ASSETS_BUCKET: baseR2 ? wrapMeteredR2(baseR2, validActor, task) : env?.ASSETS_BUCKET,
  };
}

// Explicit lowest-layer DB functions requiring a registered DB_ACTORS constant on every call.
export async function dbFirst(env, actor, sql, binds = [], colName = undefined) {
  const scoped = withActor(env, actor);
  let stmt = scoped.DB.prepare(sql);
  if (Array.isArray(binds) && binds.length > 0) stmt = stmt.bind(...binds);
  return await stmt.first(colName);
}

export async function dbAll(env, actor, sql, binds = []) {
  const scoped = withActor(env, actor);
  let stmt = scoped.DB.prepare(sql);
  if (Array.isArray(binds) && binds.length > 0) stmt = stmt.bind(...binds);
  return await stmt.all();
}

export async function dbRun(env, actor, sql, binds = []) {
  const scoped = withActor(env, actor);
  let stmt = scoped.DB.prepare(sql);
  if (Array.isArray(binds) && binds.length > 0) stmt = stmt.bind(...binds);
  return await stmt.run();
}

export async function dbBatch(env, actor, statements) {
  const scoped = withActor(env, actor);
  const prepared = (statements || []).map((item) => {
    if (item && typeof item.sql === "string") {
      let s = scoped.DB.prepare(item.sql);
      if (Array.isArray(item.binds) && item.binds.length > 0) s = s.bind(...item.binds);
      return s;
    }
    return item;
  });
  return await scoped.DB.batch(prepared);
}

function mergeActorMaps(day, persistedObj, deltaMap, deltaDay) {
  const merged = {};
  const baseActors =
    persistedObj && persistedObj.day === day && persistedObj.actors && typeof persistedObj.actors === "object"
      ? persistedObj.actors
      : {};
  for (const [id, v] of Object.entries(baseActors)) {
    if (!v || typeof v !== "object") continue;
    merged[id] = {
      requests: Math.max(0, Number(v.requests || 0)),
      sql_queries: Math.max(0, Number(v.sql_queries || 0)),
      rows_read: Math.max(0, Number(v.rows_read || 0)),
      rows_written: Math.max(0, Number(v.rows_written || 0)),
      r2_class_a: Math.max(0, Number(v.r2_class_a || 0)),
      r2_class_b: Math.max(0, Number(v.r2_class_b || 0)),
      last_at: Math.max(0, Number(v.last_at || 0)),
      sources: v.sources && typeof v.sources === "object" ? { ...v.sources } : {},
    };
  }
  if (deltaDay === day && deltaMap && deltaMap.size > 0) {
    for (const [id, d] of deltaMap.entries()) {
      const cur = merged[id] || {
        requests: 0,
        sql_queries: 0,
        rows_read: 0,
        rows_written: 0,
        r2_class_a: 0,
        r2_class_b: 0,
        last_at: 0,
        sources: {},
      };
      cur.requests += Number(d.requests || 0);
      cur.sql_queries += Number(d.sql_queries || 0);
      cur.rows_read += Number(d.rows_read || 0);
      cur.rows_written += Number(d.rows_written || 0);
      cur.r2_class_a += Number(d.r2_class_a || 0);
      cur.r2_class_b += Number(d.r2_class_b || 0);
      cur.last_at = Math.max(cur.last_at, Number(d.last_at || 0));
      for (const [src, cnt] of Object.entries(d.sources || {})) {
        cur.sources[src] = (cur.sources[src] || 0) + Number(cnt || 0);
      }
      // Keep at most 8 top sources per actor to bound JSON size
      const srcEntries = Object.entries(cur.sources)
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .slice(0, 8);
      cur.sources = Object.fromEntries(srcEntries);
      merged[id] = cur;
    }
  }
  return merged;
}

function buildActorBreakdownResponse(day, persistedObj) {
  const merged = mergeActorMaps(day, persistedObj, actorDeltaMap, actorDeltaDay);
  const items = [];
  for (const [actorId, stats] of Object.entries(merged)) {
    const def = DB_ACTOR_BY_ID.get(actorId);
    const totalActivity =
      stats.requests + stats.sql_queries + stats.rows_read + stats.rows_written + stats.r2_class_a + stats.r2_class_b;
    if (totalActivity <= 0) continue;
    const sources = Object.entries(stats.sources || {})
      .map(([task, count]) => ({ task, count: Number(count || 0) }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    items.push({
      actor_id: actorId,
      label: def?.label || actorId,
      group: def?.group || "other",
      requests: stats.requests,
      sql_queries: stats.sql_queries,
      rows_read: stats.rows_read,
      rows_written: stats.rows_written,
      r2_class_a: stats.r2_class_a,
      r2_class_b: stats.r2_class_b,
      last_at: stats.last_at,
      sources,
    });
  }
  items.sort((a, b) => {
    const scoreA = a.rows_read + a.rows_written * 10 + (a.r2_class_a + a.r2_class_b) * 100 + a.requests;
    const scoreB = b.rows_read + b.rows_written * 10 + (b.r2_class_a + b.r2_class_b) * 100 + b.requests;
    return scoreB - scoreA || b.last_at - a.last_at;
  });
  return {
    day_utc: day,
    registered_count: DB_ACTOR_BY_ID.size,
    items,
  };
}

function shouldAutoFlushActorBuffer() {
  if (actorDeltaMap.size === 0) return false;
  return (
    actorDeltaDirtySummary.rows_read >= ACTOR_FLUSH_ROWS_READ_THRESHOLD ||
    actorDeltaDirtySummary.rows_written >= ACTOR_FLUSH_ROWS_WRITTEN_THRESHOLD ||
    actorDeltaDirtySummary.r2_ops >= 1 ||
    actorDeltaDirtySummary.requests >= ACTOR_FLUSH_REQUESTS_THRESHOLD
  );
}

async function flushActorUsageBuffer(env, preloadedPersisted = undefined) {
  if (!env?.DB || actorDeltaMap.size === 0) return null;
  const now = Date.now();
  const day = actorDeltaDay || utcDayStr(now);
  // Snapshot and clear immediately so concurrent requests don't double-count
  const snapshotMap = new Map();
  for (const [k, v] of actorDeltaMap.entries()) {
    snapshotMap.set(k, { ...v, sources: { ...v.sources } });
  }
  actorDeltaMap.clear();
  actorDeltaDirtySummary = { requests: 0, rows_read: 0, rows_written: 0, r2_ops: 0 };

  try {
    const acctEnv = withActor(env, DB_ACTORS.USAGE_ACCOUNTING);
    let persisted = preloadedPersisted;
    if (persisted === undefined) {
      const row = await acctEnv.DB.prepare("SELECT value FROM sync_meta WHERE key = 'quota_actor_daily'").first();
      if (row?.value) {
        try { persisted = JSON.parse(row.value); } catch { persisted = null; }
      }
    }
    const mergedActors = mergeActorMaps(day, persisted, snapshotMap, day);
    const payload = { day, updated_at: now, actors: mergedActors };
    await acctEnv.DB.prepare(
      "INSERT INTO sync_meta (key, value, updated_at) VALUES ('quota_actor_daily', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).bind(JSON.stringify(payload), now).run();
    return payload;
  } catch {
    // Non-fatal: put snapshot back if transient failure
    for (const [k, v] of snapshotMap.entries()) {
      const existing = actorDeltaMap.get(k);
      if (!existing) {
        actorDeltaMap.set(k, v);
      } else {
        existing.requests += v.requests;
        existing.sql_queries += v.sql_queries;
        existing.rows_read += v.rows_read;
        existing.rows_written += v.rows_written;
        existing.r2_class_a += v.r2_class_a;
        existing.r2_class_b += v.r2_class_b;
      }
    }
    return null;
  }
}

const ALLOWED_ENTITY_TYPES = new Set([
  "vault_item",
  "vault_layout",
  "note",
  "note_tags",
  "note_file_meta",
  "note_image_config",
  "whiteboard",
  "whiteboard_asset_meta",
  "whiteboard_snapshot",
  "bookmark_space",
  "bookmark_category",
  "bookmark_item",
  "setting",
]);

const SECURITY_HEADERS_BASE = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

const MTLS_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

function buildWebCsp(host = "") {
  const safeHost = String(host || "").trim();
  const wsOrigin = safeHost && /^[a-zA-Z0-9.:-]+$/.test(safeHost) ? ` wss://${safeHost}` : "";
  return `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; connect-src 'self'${wsOrigin}; font-src 'self' data:; manifest-src 'self'; worker-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
}

function safeDecodeUriParam(raw) {
  try {
    return decodeURIComponent(String(raw ?? ""));
  } catch {
    return null;
  }
}

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...SECURITY_HEADERS_BASE,
      ...extraHeaders,
    },
  });
}

function withWebSecurityHeaders(resp, pathname = "", host = "") {
  const headers = new Headers(resp.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS_BASE)) {
    headers.set(k, v);
  }
  headers.set("Content-Security-Policy", buildWebCsp(host));
  const ct = (headers.get("Content-Type") || "").toLowerCase();
  if (pathname === "/sw.js") {
    headers.set("Content-Type", "application/javascript; charset=utf-8");
    headers.set("Cache-Control", "no-cache");
    headers.set("Service-Worker-Allowed", "/");
  } else if (pathname === "/manifest.webmanifest") {
    headers.set("Content-Type", "application/manifest+json; charset=utf-8");
    headers.set("Cache-Control", "no-cache");
  } else if (
    pathname === "/monaco-md.bundle.js" ||
    pathname === "/monaco-md.bundle.css" ||
    pathname === "/yjs.bundle.js"
  ) {
    headers.set("Cache-Control", "private, max-age=2592000");
  } else if (ct.includes("text/html") || ct.includes("javascript") || ct.includes("text/css")) {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

function errorResp(message, status = 400, extra = {}) {
  return jsonResp({ ok: false, error: message, ...extra }, status);
}

function utcDayStr(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10); // YYYY-MM-DD
}

function utcMonthStr(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 7); // YYYY-MM
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function extractBearer(request) {
  const h = request.headers.get("Authorization") || "";
  if (!h.toLowerCase().startsWith("bearer ")) return "";
  return h.slice(7).trim();
}

let quotaTablesReady = false;

async function ensureQuotaTables(rawEnv) {
  if (quotaTablesReady || !rawEnv?.DB) return;
  const env = withActor(rawEnv, DB_ACTORS.SCHEMA_INIT);
  try {
    await env.DB.batch([
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_keyslots_v2 (
          slot_id TEXT PRIMARY KEY,
          kdf TEXT NOT NULL,
          kdf_params_json TEXT NOT NULL,
          salt_b64 TEXT NOT NULL,
          wrapped_dek_b64 TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_records_v2 (
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          rev INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          ciphertext_b64 TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id)
        )`
      ),
      env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_sync_records_v2_rev ON sync_records_v2 (rev)`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_usage_daily (
          day TEXT PRIMARY KEY,
          worker_requests INTEGER NOT NULL DEFAULT 0,
          d1_rows_read INTEGER NOT NULL DEFAULT 0,
          d1_rows_written INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_usage_monthly (
          month TEXT PRIMARY KEY,
          r2_class_a INTEGER NOT NULL DEFAULT 0,
          r2_class_b INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_assets_index (
          hash TEXT PRIMARY KEY,
          size_bytes INTEGER NOT NULL,
          mime TEXT NOT NULL DEFAULT 'application/octet-stream',
          created_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_auth_guard (
          guard_key TEXT PRIMARY KEY,
          fail_count INTEGER NOT NULL DEFAULT 0,
          locked_until INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_passkeys (
          cred_id TEXT PRIMARY KEY,
          label TEXT NOT NULL,
          public_key_spki_b64 TEXT NOT NULL,
          prf_salt_b64 TEXT NOT NULL,
          wrapped_secret_b64 TEXT NOT NULL,
          sign_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          last_used_at INTEGER NOT NULL DEFAULT 0
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_webauthn_challenges (
          challenge_b64u TEXT PRIMARY KEY,
          purpose TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_asset_refs (
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          asset_hash TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (entity_type, entity_id, asset_hash)
        )`
      ),
      env.DB.prepare(
        `CREATE INDEX IF NOT EXISTS idx_sync_asset_refs_hash ON sync_asset_refs (asset_hash)`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_asset_ref_entities (
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (entity_type, entity_id)
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_replaced_overflows (
          hash TEXT PRIMARY KEY,
          replaced_at INTEGER NOT NULL
        )`
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS sync_collab_tickets (
          ticket TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        )`
      ),
    ]);
    quotaTablesReady = true;
  } catch {
    // Already exists
    quotaTablesReady = true;
  }
}

function normalizeAssetHash(raw) {
  const s = String(raw || "").trim().toLowerCase();
  return /^[a-f0-9]{16,128}$/.test(s) ? s : "";
}

function normalizeAssetRefList(arr) {
  if (!Array.isArray(arr)) return null;
  const set = new Set();
  for (const item of arr) {
    const h = normalizeAssetHash(item);
    if (h) {
      set.add(h);
      if (set.size >= 2000) break;
    }
  }
  return Array.from(set);
}

async function getAssetRefCoverageStatus(env) {
  const empty = {
    coverage_complete: false,
    uncovered_count: 0,
    tracked_entities: 0,
    total_refs: 0,
    pending_replaced_overflows: 0,
    last_run_at: 0,
    last_deleted: 0,
    last_freed_bytes: 0,
  };
  if (!env.DB) return empty;
  try {
    const [uncovRow, trackedRow, refsRow, pendingRow, metaRes] = await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM sync_records_v2 r
         WHERE r.deleted = 0
           AND r.entity_type IN ('note', 'whiteboard', 'whiteboard_snapshot', 'vault_layout')
           AND NOT EXISTS (
             SELECT 1 FROM sync_asset_ref_entities e
             WHERE e.entity_type = r.entity_type AND e.entity_id = r.entity_id
           )`
      ).first(),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM sync_asset_ref_entities").first(),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM sync_asset_refs").first(),
      env.DB.prepare("SELECT COUNT(*) AS cnt FROM sync_replaced_overflows").first(),
      env.DB.prepare(
        "SELECT key, value FROM sync_meta WHERE key IN ('r2_last_auto_gc_at', 'r2_last_auto_gc_deleted', 'r2_last_auto_gc_freed_bytes')"
      ).all(),
    ]);
    const uncovered = Number(uncovRow?.cnt || 0);
    const tracked = Number(trackedRow?.cnt || 0);
    const totalRefs = Number(refsRow?.cnt || 0);
    const pendingOv = Number(pendingRow?.cnt || 0);
    let lastRunAt = 0;
    let lastDeleted = 0;
    let lastFreed = 0;
    for (const row of metaRes?.results || []) {
      if (row.key === "r2_last_auto_gc_at") lastRunAt = Number(row.value || 0);
      else if (row.key === "r2_last_auto_gc_deleted") lastDeleted = Number(row.value || 0);
      else if (row.key === "r2_last_auto_gc_freed_bytes") lastFreed = Number(row.value || 0);
    }
    return {
      coverage_complete: uncovered === 0 && tracked > 0,
      uncovered_count: uncovered,
      tracked_entities: tracked,
      total_refs: totalRefs,
      pending_replaced_overflows: pendingOv,
      last_run_at: lastRunAt,
      last_deleted: lastDeleted,
      last_freed_bytes: lastFreed,
    };
  } catch {
    return empty;
  }
}

async function applyEntityAssetRefsBatch(env, entries, now) {
  if (!env.DB || !entries || entries.length === 0) {
    return { rowsRead: 0, rowsWritten: 0, replacedCandidates: [] };
  }
  const writeStmts = [];
  const replacedCandidates = [];
  let rowsRead = 0;

  for (const item of entries) {
    if (!ASSET_REF_ENTITY_TYPES.has(item.entityType)) continue;
    if (item.deleted) {
      writeStmts.push(
        env.DB.prepare("DELETE FROM sync_asset_refs WHERE entity_type = ?1 AND entity_id = ?2")
          .bind(item.entityType, item.entityId),
        env.DB.prepare("DELETE FROM sync_asset_ref_entities WHERE entity_type = ?1 AND entity_id = ?2")
          .bind(item.entityType, item.entityId)
      );
      if (item.replacedOverflowHash) {
        writeStmts.push(
          env.DB.prepare(
            "INSERT INTO sync_replaced_overflows (hash, replaced_at) VALUES (?1, ?2) ON CONFLICT(hash) DO UPDATE SET replaced_at = excluded.replaced_at"
          ).bind(item.replacedOverflowHash, now)
        );
        replacedCandidates.push(item.replacedOverflowHash);
      }
      continue;
    }

    if (item.replacedOverflowHash) {
      const stillReferenced = Array.isArray(item.assetRefs) && item.assetRefs.includes(item.replacedOverflowHash);
      if (!stillReferenced) {
        writeStmts.push(
          env.DB.prepare(
            "INSERT INTO sync_replaced_overflows (hash, replaced_at) VALUES (?1, ?2) ON CONFLICT(hash) DO UPDATE SET replaced_at = excluded.replaced_at"
          ).bind(item.replacedOverflowHash, now)
        );
        replacedCandidates.push(item.replacedOverflowHash);
      }
    }

    if (!Array.isArray(item.assetRefs)) continue;

    // Diff existing refs vs incoming refs so repeated text edits with unchanged images do ZERO D1 writes!
    const [existingRefsRes, trackedRow] = await Promise.all([
      env.DB.prepare("SELECT asset_hash FROM sync_asset_refs WHERE entity_type = ?1 AND entity_id = ?2")
        .bind(item.entityType, item.entityId)
        .all(),
      env.DB.prepare("SELECT 1 AS ok FROM sync_asset_ref_entities WHERE entity_type = ?1 AND entity_id = ?2")
        .bind(item.entityType, item.entityId)
        .first(),
    ]);
    const oldSet = new Set((existingRefsRes?.results || []).map((r) => String(r.asset_hash || "")));
    rowsRead += Math.max(1, oldSet.size) + 1;
    const newSet = new Set(item.assetRefs);

    const toRemove = [];
    for (const h of oldSet) {
      if (!newSet.has(h)) toRemove.push(h);
    }
    const toAdd = [];
    for (const h of newSet) {
      if (!oldSet.has(h)) toAdd.push(h);
    }

    if (toRemove.length === 0 && toAdd.length === 0 && trackedRow) {
      continue;
    }

    for (const h of toRemove) {
      writeStmts.push(
        env.DB.prepare(
          "DELETE FROM sync_asset_refs WHERE entity_type = ?1 AND entity_id = ?2 AND asset_hash = ?3"
        ).bind(item.entityType, item.entityId, h)
      );
    }
    for (const h of toAdd) {
      writeStmts.push(
        env.DB.prepare(
          `INSERT INTO sync_asset_refs (entity_type, entity_id, asset_hash, updated_at)
           VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT(entity_type, entity_id, asset_hash) DO UPDATE SET updated_at = excluded.updated_at`
        ).bind(item.entityType, item.entityId, h, now)
      );
      // If a previously replaced hash somehow becomes referenced again, unqueue it immediately
      writeStmts.push(
        env.DB.prepare("DELETE FROM sync_replaced_overflows WHERE hash = ?1").bind(h)
      );
    }
    writeStmts.push(
      env.DB.prepare(
        `INSERT INTO sync_asset_ref_entities (entity_type, entity_id, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(entity_type, entity_id) DO UPDATE SET updated_at = excluded.updated_at`
      ).bind(item.entityType, item.entityId, now)
    );
  }

  let rowsWritten = 0;
  const CHUNK = 80;
  for (let i = 0; i < writeStmts.length; i += CHUNK) {
    const batchRes = await env.DB.batch(writeStmts.slice(i, i + CHUNK));
    for (const r of batchRes || []) {
      rowsWritten += Number(r?.meta?.rows_written || 1);
    }
  }
  return { rowsRead, rowsWritten, replacedCandidates };
}

async function reclaimReplacedOverflows(env, extraHashes = []) {
  if (!env.DB || !env.ASSETS_BUCKET) return { deletedCount: 0, freedBytes: 0 };
  await ensureQuotaTables(env);
  const now = Date.now();
  const rowsRes = await env.DB.prepare(
    "SELECT hash, replaced_at FROM sync_replaced_overflows LIMIT 100"
  ).all();
  const candidates = new Map();
  for (const r of rowsRes?.results || []) {
    const h = normalizeAssetHash(r.hash);
    if (h) candidates.set(h, Number(r.replaced_at || 0));
  }
  for (const raw of extraHashes || []) {
    const h = normalizeAssetHash(raw);
    if (h && !candidates.has(h)) candidates.set(h, now);
  }
  if (candidates.size === 0) return { deletedCount: 0, freedBytes: 0 };

  const toDelete = [];
  const toUnqueueOnly = [];
  let freedBytes = 0;

  for (const [h, replacedAt] of candidates.entries()) {
    const refRow = await env.DB.prepare(
      "SELECT 1 AS ok FROM sync_asset_refs WHERE asset_hash = ?1 LIMIT 1"
    ).bind(h).first();
    if (refRow) {
      toUnqueueOnly.push(h);
      continue;
    }
    const idxRow = await env.DB.prepare(
      "SELECT size_bytes, created_at FROM sync_assets_index WHERE hash = ?1"
    ).bind(h).first();
    const createdAt = Number(idxRow?.created_at || 0);
    // Allow immediate reclaim if the replaced blob itself is older than 60s, or if replaced > 60s ago
    const oldEnough =
      (createdAt > 0 && now - createdAt >= R2_REPLACED_OVERFLOW_GRACE_MS) ||
      (replacedAt > 0 && now - replacedAt >= R2_REPLACED_OVERFLOW_GRACE_MS);
    if (!oldEnough) continue;

    let sizeBytes = Number(idxRow?.size_bytes || 0);
    if (sizeBytes <= 0) {
      try {
        const head = await env.ASSETS_BUCKET.head(`assets/${h}`);
        if (head && Number(head.size) > 0) sizeBytes = Number(head.size);
      } catch {}
    }
    toDelete.push(h);
    freedBytes += sizeBytes;
  }

  if (toDelete.length > 0) {
    for (let i = 0; i < toDelete.length; i += 100) {
      const slice = toDelete.slice(i, i + 100);
      await env.ASSETS_BUCKET.delete(slice.map((h) => `assets/${h}`));
    }
  }

  const cleanupStmts = [];
  for (const h of toDelete) {
    cleanupStmts.push(
      env.DB.prepare("DELETE FROM sync_assets_index WHERE hash = ?1").bind(h),
      env.DB.prepare("DELETE FROM sync_replaced_overflows WHERE hash = ?1").bind(h)
    );
  }
  for (const h of toUnqueueOnly) {
    cleanupStmts.push(
      env.DB.prepare("DELETE FROM sync_replaced_overflows WHERE hash = ?1").bind(h)
    );
  }
  for (let i = 0; i < cleanupStmts.length; i += 80) {
    await env.DB.batch(cleanupStmts.slice(i, i + 80));
  }
  return { deletedCount: toDelete.length, freedBytes };
}

async function runCloudAutoR2Gc(rawEnv, opts = {}) {
  if (!rawEnv?.DB || !rawEnv?.ASSETS_BUCKET) {
    return { ok: false, skipped: true, reason: "R2 not enabled", deleted_count: 0, freed_bytes: 0 };
  }
  const env = withActor(rawEnv, DB_ACTORS.ASSET_AUTO_GC);
  await ensureQuotaTables(env);
  const now = Date.now();
  const parsedGrace = Number(opts.graceMs);
  const graceMs = Number.isFinite(parsedGrace)
    ? Math.max(R2_AUTO_GC_GRACE_MS, parsedGrace)
    : R2_AUTO_GC_GRACE_MS;

  // Phase 1: Always reclaim explicitly replaced overflow blobs (safe even before full backfill!)
  const ovRes = await reclaimReplacedOverflows(env);
  let totalDeleted = ovRes.deletedCount;
  let totalFreed = ovRes.freedBytes;

  // Phase 2: Full zero-knowledge orphan sweep ONLY when 100% of live ref-bearing D1 records are covered!
  const cov = await getAssetRefCoverageStatus(env);
  if (!cov.coverage_complete) {
    if (totalDeleted > 0) {
      await setMeta(env, "r2_last_auto_gc_at", String(now));
      await setMeta(env, "r2_last_auto_gc_deleted", String(totalDeleted));
      await setMeta(env, "r2_last_auto_gc_freed_bytes", String(totalFreed));
    }
    return {
      ok: true,
      full_sweep: false,
      coverage: cov,
      deleted_count: totalDeleted,
      freed_bytes: totalFreed,
      tombstoned_meta: 0,
      reconciled_index: 0,
    };
  }

  const refRows = await env.DB.prepare("SELECT DISTINCT asset_hash FROM sync_asset_refs").all();
  const activeRefs = new Set((refRows?.results || []).map((r) => String(r.asset_hash || "").toLowerCase()));

  // Paginate R2 assets/ (cap at 5000 objects per scheduled run to stay well within Worker limits)
  const r2Objects = [];
  let cursor = undefined;
  let truncatedAll = false;
  for (let page = 0; page < 10; page++) {
    const listed = await env.ASSETS_BUCKET.list({ prefix: "assets/", cursor, limit: 500 });
    for (const obj of listed.objects || []) {
      const key = String(obj.key || "");
      if (!key.startsWith("assets/")) continue;
      const sha256 = normalizeAssetHash(key.slice("assets/".length));
      if (!sha256) continue;
      const uploadedMs = obj.uploaded instanceof Date
        ? obj.uploaded.getTime()
        : Number(new Date(obj.uploaded || 0).getTime() || 0);
      r2Objects.push({ sha256, size: Number(obj.size || 0), uploadedMs });
    }
    if (!listed.truncated || !listed.cursor) {
      truncatedAll = false;
      break;
    }
    truncatedAll = true;
    cursor = listed.cursor;
  }

  const orphanObjects = [];
  const liveR2Map = new Map();
  for (const o of r2Objects) {
    if (activeRefs.has(o.sha256)) {
      liveR2Map.set(o.sha256, o);
    } else if (o.uploadedMs > 0 && now - o.uploadedMs < graceMs) {
      // Respect 10-min grace window for concurrent uploads
      liveR2Map.set(o.sha256, o);
    } else {
      orphanObjects.push(o);
    }
  }

  // Delete confirmed orphans in batches of 100
  if (orphanObjects.length > 0) {
    for (let i = 0; i < orphanObjects.length; i += 100) {
      const chunk = orphanObjects.slice(i, i + 100);
      await env.ASSETS_BUCKET.delete(chunk.map((o) => `assets/${o.sha256}`));
      const delStmts = chunk.map((o) =>
        env.DB.prepare("DELETE FROM sync_assets_index WHERE hash = ?1").bind(o.sha256)
      );
      await env.DB.batch(delStmts);
      totalDeleted += chunk.length;
      for (const o of chunk) totalFreed += o.size;
    }
  }

  // Tombstone cloud note_file_meta rows whose R2 objects were just deleted so clients stop re-protecting them
  let tombstonedMeta = 0;
  if (orphanObjects.length > 0) {
    const revStr = await getMeta(env, "latest_rev");
    let currentRev = Number(revStr || "0") || 0;
    const metaStmts = [];
    for (const o of orphanObjects) {
      const existing = await env.DB.prepare(
        "SELECT deleted FROM sync_records_v2 WHERE entity_type = 'note_file_meta' AND entity_id = ?1"
      ).bind(o.sha256).first();
      if (existing && Number(existing.deleted) === 0) {
        currentRev += 1;
        tombstonedMeta += 1;
        metaStmts.push(
          env.DB.prepare(
            "UPDATE sync_records_v2 SET rev = ?1, deleted = 1, updated_at = ?2, ciphertext_b64 = '' WHERE entity_type = 'note_file_meta' AND entity_id = ?3"
          ).bind(currentRev, now, o.sha256)
        );
      }
    }
    if (tombstonedMeta > 0) {
      metaStmts.push(
        env.DB.prepare(
          "INSERT INTO sync_meta (key, value, updated_at) VALUES ('latest_rev', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
        ).bind(String(currentRev), now)
      );
      for (let i = 0; i < metaStmts.length; i += 80) {
        await env.DB.batch(metaStmts.slice(i, i + 80));
      }
    }
  }

  // Self-heal sync_assets_index drift against live R2 objects (only when full list completed)
  let reconciledIndex = 0;
  if (!truncatedAll) {
    const idxRes = await env.DB.prepare("SELECT hash, size_bytes FROM sync_assets_index").all();
    const idxMap = new Map();
    for (const r of idxRes?.results || []) {
      idxMap.set(String(r.hash || "").toLowerCase(), Number(r.size_bytes || 0));
    }
    const fixStmts = [];
    for (const [h, obj] of liveR2Map.entries()) {
      if (!idxMap.has(h) || idxMap.get(h) !== obj.size) {
        fixStmts.push(
          env.DB.prepare(
            `INSERT INTO sync_assets_index (hash, size_bytes, mime, created_at)
             VALUES (?1, ?2, 'application/octet-stream', ?3)
             ON CONFLICT(hash) DO UPDATE SET size_bytes = excluded.size_bytes`
          ).bind(h, obj.size, obj.uploadedMs || now)
        );
      }
    }
    for (const h of idxMap.keys()) {
      if (!liveR2Map.has(h)) {
        fixStmts.push(env.DB.prepare("DELETE FROM sync_assets_index WHERE hash = ?1").bind(h));
      }
    }
    reconciledIndex = fixStmts.length;
    for (let i = 0; i < fixStmts.length; i += 80) {
      await env.DB.batch(fixStmts.slice(i, i + 80));
    }
  }

  if (totalDeleted > 0) {
    await setMeta(env, "r2_last_auto_gc_at", String(now));
    await setMeta(env, "r2_last_auto_gc_deleted", String(totalDeleted));
    await setMeta(env, "r2_last_auto_gc_freed_bytes", String(totalFreed));
  }
  const updatedCov = {
    ...cov,
    pending_replaced_overflows: Math.max(0, Number(cov.pending_replaced_overflows || 0) - ovRes.deletedCount),
    last_run_at: now,
    last_deleted: totalDeleted,
    last_freed_bytes: totalFreed,
    cached_at: now,
  };
  await setMeta(env, "r2_auto_gc_summary", JSON.stringify(updatedCov)).catch(() => {});
  if (totalDeleted > 0 || reconciledIndex > 0) {
    await refreshQuotaStorageSummaryCache(env).catch(() => {});
  }

  return {
    ok: true,
    full_sweep: true,
    coverage: updatedCov,
    deleted_count: totalDeleted,
    freed_bytes: totalFreed,
    tombstoned_meta: tombstonedMeta,
    reconciled_index: reconciledIndex,
  };
}

async function maybeRunLazyDailyR2Gc(env) {
  if (!env.DB || !env.ASSETS_BUCKET) return;
  try {
    const lastStr = await getMeta(env, "r2_last_auto_gc_at");
    const lastAt = Number(lastStr || "0") || 0;
    if (Date.now() - lastAt < R2_AUTO_GC_INTERVAL_MS) return;
    await runCloudAutoR2Gc(env);
  } catch {
    // Non-fatal background maintenance
  }
}

// Short-lived Worker isolate micro-cache for immutable/rarely-changing auth/mTLS flags
// (invalidated immediately in setMeta when modified; saves 2 D1 reads on every warm request)
const META_HOT_CACHE = new Map();
const META_HOT_CACHE_TTL_MS = 30_000;
const META_HOT_CACHE_KEYS = new Set(["auth_proof_hash", "mtls_strict"]);

async function getMeta(env, key) {
  if (META_HOT_CACHE_KEYS.has(key)) {
    const hit = META_HOT_CACHE.get(key);
    if (hit && Date.now() - hit.ts < META_HOT_CACHE_TTL_MS) {
      return hit.val;
    }
  }
  const row = await env.DB.prepare("SELECT value FROM sync_meta WHERE key = ?1")
    .bind(key)
    .first();
  const val = row ? row.value : null;
  if (META_HOT_CACHE_KEYS.has(key)) {
    META_HOT_CACHE.set(key, { val, ts: Date.now() });
  }
  return val;
}

async function setMeta(env, key, value) {
  const now = Date.now();
  const strVal = String(value);
  await env.DB.prepare(
    "INSERT INTO sync_meta (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  )
    .bind(key, strVal, now)
    .run();
  if (META_HOT_CACHE_KEYS.has(key)) {
    META_HOT_CACHE.set(key, { val: strVal, ts: now });
  }
}

async function getQuotaPolicy(env) {
  let warnPct = DEFAULT_WARN_PCT;
  let stopPct = DEFAULT_STOP_PCT;
  let hardStop = true;
  if (!env.DB) {
    return { warn_pct: warnPct, stop_pct: stopPct, hard_stop: hardStop };
  }
  try {
    const { results } = await env.DB.prepare(
      "SELECT key, value FROM sync_meta WHERE key IN ('quota_warn_pct', 'quota_stop_pct', 'quota_hard_stop')"
    ).all();
    for (const row of results || []) {
      if (row.key === "quota_warn_pct") {
        const n = Number(row.value);
        if (Number.isFinite(n) && n >= 1 && n <= 95) warnPct = Math.round(n);
      } else if (row.key === "quota_stop_pct") {
        const n = Number(row.value);
        if (Number.isFinite(n) && n >= 5 && n <= 95) stopPct = Math.round(n);
      } else if (row.key === "quota_hard_stop") {
        hardStop = row.value !== "0" && row.value !== "false";
      }
    }
  } catch {
    // defaults
  }
  if (warnPct > stopPct) warnPct = stopPct;
  return { warn_pct: warnPct, stop_pct: stopPct, hard_stop: hardStop };
}

function makeMetric(id, label, period, unit, used, limit, warnPct, stopPct) {
  const safeUsed = Math.max(0, Number(used) || 0);
  const pct = limit > 0 ? Math.min(100, Number(((safeUsed / limit) * 100).toFixed(2))) : 0;
  let status = "ok";
  if (pct >= stopPct) status = "stopped";
  else if (pct >= warnPct) status = "warn";
  return {
    id,
    label,
    period, // "daily" | "monthly" | "total"
    unit,   // "count" | "bytes"
    used: safeUsed,
    limit,
    pct,
    status,
  };
}

function mergeOfficialCounter(officialVal, baselineLocal, currentLocal, samePeriod) {
  if (!samePeriod || officialVal === null || officialVal === undefined) {
    return currentLocal;
  }
  const off = Number(officialVal);
  if (!Number.isFinite(off) || off < 0) return currentLocal;
  const base = Math.max(0, Number(baselineLocal) || 0);
  const delta = Math.max(0, currentLocal - base);
  return Math.max(currentLocal, Math.round(off + delta));
}

function mergeOfficialGauge(officialVal, baselineLocal, currentLocal) {
  if (officialVal === null || officialVal === undefined) {
    return currentLocal;
  }
  const off = Number(officialVal);
  if (!Number.isFinite(off) || off < 0) return currentLocal;
  const base = Math.max(0, Number(baselineLocal) || 0);
  const netDelta = currentLocal - base;
  return Math.max(currentLocal, Math.max(0, Math.round(off + netDelta)));
}

const QUOTA_STORAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const R2_AUTO_GC_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function refreshQuotaStorageSummaryCache(env) {
  if (!env.DB) return null;
  const [d1Stat, assetStat] = await Promise.all([
    env.DB.prepare(
      "SELECT COALESCE(SUM(LENGTH(ciphertext_b64) + LENGTH(entity_id) + 128), 0) AS bytes, COUNT(*) AS cnt FROM sync_records_v2"
    ).first(),
    env.DB.prepare(
      "SELECT COALESCE(SUM(size_bytes), 0) AS bytes, COUNT(*) AS cnt FROM sync_assets_index"
    ).first(),
  ]);
  const summary = {
    d1_bytes: Number(d1Stat?.bytes || 0),
    record_count: Number(d1Stat?.cnt || 0),
    r2_bytes: Number(assetStat?.bytes || 0),
    asset_count: Number(assetStat?.cnt || 0),
    updated_at: Date.now(),
  };
  try {
    await setMeta(env, "quota_storage_summary", JSON.stringify(summary));
  } catch {}
  return summary;
}

async function bumpCachedR2StorageBytes(env, deltaBytes, deltaCount = null) {
  if (!env.DB || !Number.isFinite(deltaBytes) || (deltaBytes === 0 && !deltaCount)) return;
  try {
    const rawStr = await getMeta(env, "quota_storage_summary");
    if (!rawStr) return;
    const parsed = JSON.parse(rawStr);
    parsed.r2_bytes = Math.max(0, Math.round(Number(parsed.r2_bytes || 0) + deltaBytes));
    const cntDelta = deltaCount !== null ? Number(deltaCount) : (deltaBytes > 0 ? 1 : -1);
    parsed.asset_count = Math.max(0, Math.round(Number(parsed.asset_count || 0) + cntDelta));
    parsed.updated_at = Date.now();
    await setMeta(env, "quota_storage_summary", JSON.stringify(parsed));
  } catch {}
}

async function bumpCachedD1StorageBytes(env, deltaBytes) {
  if (!env.DB || !Number.isFinite(deltaBytes) || deltaBytes === 0) return;
  try {
    const rawStr = await getMeta(env, "quota_storage_summary");
    if (!rawStr) return;
    const parsed = JSON.parse(rawStr);
    parsed.d1_bytes = Math.max(0, Math.round(Number(parsed.d1_bytes || 0) + deltaBytes));
    parsed.updated_at = Date.now();
    await setMeta(env, "quota_storage_summary", JSON.stringify(parsed));
  } catch {}
}

async function readLocalRawQuotaCounters(env, day, month, lightweight = false) {
  let workerReq = 0;
  let d1Read = 0;
  let d1Write = 0;
  let d1Bytes = 0;
  let recordCount = 0;
  let r2ClassA = 0;
  let r2ClassB = 0;
  let r2Bytes = 0;
  let assetCount = 0;
  let r2SnapshotsCount = 0;
  let r2SnapshotsBytes = 0;
  let r2AutoGc = null;
  let anchorRaw = null;
  let actorDailyRaw = null;
  let policy = {
    warn_pct: DEFAULT_WARN_PCT,
    stop_pct: DEFAULT_STOP_PCT,
    hard_stop: true,
  };

  if (env.DB) {
    try {
      // Single indexed PK lookup for all quota meta keys (avoids 6 separate D1 queries)
      const [dailyRow, monthlyRow, metaRes] = await Promise.all([
        env.DB.prepare(
          "SELECT worker_requests, d1_rows_read, d1_rows_written FROM sync_usage_daily WHERE day = ?1"
        )
          .bind(day)
          .first(),
        env.DB.prepare(
          "SELECT r2_class_a, r2_class_b FROM sync_usage_monthly WHERE month = ?1"
        )
          .bind(month)
          .first(),
        env.DB.prepare(
          `SELECT key, value FROM sync_meta WHERE key IN (
            'quota_warn_pct',
            'quota_stop_pct',
            'quota_hard_stop',
            'quota_official_anchor',
            'quota_storage_summary',
            'r2_snapshots_summary',
            'r2_auto_gc_summary',
            'quota_actor_daily'
          )`
        ).all(),
      ]);

      if (dailyRow) {
        workerReq = Number(dailyRow.worker_requests || 0);
        d1Read = Number(dailyRow.d1_rows_read || 0);
        d1Write = Number(dailyRow.d1_rows_written || 0);
      }
      if (monthlyRow) {
        r2ClassA = Number(monthlyRow.r2_class_a || 0);
        r2ClassB = Number(monthlyRow.r2_class_b || 0);
      }

      let cachedStorage = null;
      let cachedAutoGc = null;
      for (const row of metaRes?.results || []) {
        if (row.key === "quota_warn_pct") {
          const n = Number(row.value);
          if (Number.isFinite(n) && n >= 1 && n <= 95) policy.warn_pct = Math.round(n);
        } else if (row.key === "quota_stop_pct") {
          const n = Number(row.value);
          if (Number.isFinite(n) && n >= 5 && n <= 95) policy.stop_pct = Math.round(n);
        } else if (row.key === "quota_hard_stop") {
          policy.hard_stop = row.value !== "0" && row.value !== "false";
        } else if (row.key === "quota_official_anchor" && row.value) {
          try {
            anchorRaw = JSON.parse(row.value);
          } catch {}
        } else if (row.key === "quota_storage_summary" && row.value) {
          try {
            cachedStorage = JSON.parse(row.value);
          } catch {}
        } else if (row.key === "r2_snapshots_summary" && row.value) {
          try {
            const parsed = JSON.parse(row.value);
            r2SnapshotsCount = Number(parsed?.count || 0);
            r2SnapshotsBytes = Number(parsed?.bytes || 0);
          } catch {}
        } else if (row.key === "r2_auto_gc_summary" && row.value) {
          try {
            cachedAutoGc = JSON.parse(row.value);
          } catch {}
        } else if (row.key === "quota_actor_daily" && row.value) {
          try {
            actorDailyRaw = JSON.parse(row.value);
          } catch {}
        }
      }
      if (policy.warn_pct > policy.stop_pct) policy.warn_pct = policy.stop_pct;

      const cacheFresh =
        cachedStorage &&
        Number.isFinite(Number(cachedStorage.updated_at)) &&
        Date.now() - Number(cachedStorage.updated_at) < QUOTA_STORAGE_CACHE_TTL_MS;

      if (cacheFresh) {
        // Reuse cached storage summary for 24h (0 full-table scans on stop-loss, /api/quota & /api/quota/calibrate!)
        d1Bytes = Number(cachedStorage.d1_bytes || 0);
        recordCount = Number(cachedStorage.record_count || 0);
        r2Bytes = Number(cachedStorage.r2_bytes || 0);
        assetCount = Number(cachedStorage.asset_count || 0);
      } else {
        const refreshed = await refreshQuotaStorageSummaryCache(env);
        if (refreshed) {
          d1Bytes = refreshed.d1_bytes;
          recordCount = refreshed.record_count;
          r2Bytes = refreshed.r2_bytes;
          assetCount = refreshed.asset_count;
        }
      }

      // Always expose cached R2 ref-coverage summary at 0 extra D1 cost; only run full NOT EXISTS scan
      // when explicitly requested (!lightweight) AND cache is absent or >24h stale.
      if (env.ASSETS_BUCKET) {
        const gcCacheFresh =
          cachedAutoGc &&
          Number.isFinite(Number(cachedAutoGc.cached_at)) &&
          Date.now() - Number(cachedAutoGc.cached_at) < R2_AUTO_GC_CACHE_TTL_MS;
        if (gcCacheFresh) {
          r2AutoGc = cachedAutoGc;
        } else if (cachedAutoGc && lightweight) {
          r2AutoGc = cachedAutoGc;
        } else if (!lightweight) {
          try {
            const cov = await getAssetRefCoverageStatus(env);
            r2AutoGc = cov;
            await setMeta(
              env,
              "r2_auto_gc_summary",
              JSON.stringify({ ...cov, cached_at: Date.now() })
            ).catch(() => {});
          } catch {}
        }
      }
    } catch {
      await ensureQuotaTables(env);
    }
  }

  return {
    policy,
    workerReq,
    d1Read,
    d1Write,
    d1Bytes,
    recordCount,
    r2ClassA,
    r2ClassB,
    r2Bytes,
    assetCount,
    r2SnapshotsCount,
    r2SnapshotsBytes,
    r2TotalBytes: r2Bytes + r2SnapshotsBytes,
    r2AutoGc,
    anchor: anchorRaw,
    actorDaily: actorDailyRaw,
  };
}

function buildQuotaSnapshotFromRaw(env, day, month, raw, projected = {}) {
  const policy = raw.policy;
  const anchor = raw.anchor && typeof raw.anchor === "object" ? raw.anchor : null;
  const off = anchor?.official && typeof anchor.official === "object" ? anchor.official : null;
  const base = anchor?.baseline_local && typeof anchor.baseline_local === "object" ? anchor.baseline_local : null;
  const sameDay = Boolean(anchor && anchor.day === day);
  const sameMonth = Boolean(anchor && anchor.month === month);
  const hasAnchor = Boolean(anchor && off && Number(anchor.calibrated_at || 0) > 0);

  const effWorkerReq = mergeOfficialCounter(
    off?.workers_daily_requests,
    base?.workers_daily_requests,
    raw.workerReq,
    sameDay
  );
  const effD1Write = mergeOfficialCounter(
    off?.d1_daily_rows_written,
    base?.d1_daily_rows_written,
    raw.d1Write,
    sameDay
  );
  const effD1Read = mergeOfficialCounter(
    off?.d1_daily_rows_read,
    base?.d1_daily_rows_read,
    raw.d1Read,
    sameDay
  );
  const effD1Bytes = mergeOfficialGauge(
    off?.d1_storage_bytes,
    base?.d1_storage_bytes,
    raw.d1Bytes
  );
  const effR2Bytes = mergeOfficialGauge(
    off?.r2_storage_bytes,
    base?.r2_storage_bytes,
    raw.r2TotalBytes
  );
  const effR2ClassA = mergeOfficialCounter(
    off?.r2_monthly_class_a,
    base?.r2_monthly_class_a,
    raw.r2ClassA,
    sameMonth
  );
  const effR2ClassB = mergeOfficialCounter(
    off?.r2_monthly_class_b,
    base?.r2_monthly_class_b,
    raw.r2ClassB,
    sameMonth
  );

  const metrics = [
    makeMetric(
      "workers_daily_requests",
      "Workers 每日请求数",
      "daily",
      "count",
      effWorkerReq + (projected.worker_requests || 0),
      FREE_LIMITS.workers_daily_requests,
      policy.warn_pct,
      policy.stop_pct
    ),
    makeMetric(
      "d1_daily_rows_written",
      "D1 每日写入行数",
      "daily",
      "count",
      effD1Write + (projected.d1_rows_written || 0),
      FREE_LIMITS.d1_daily_rows_written,
      policy.warn_pct,
      policy.stop_pct
    ),
    makeMetric(
      "d1_daily_rows_read",
      "D1 每日读取行数",
      "daily",
      "count",
      effD1Read + (projected.d1_rows_read || 0),
      FREE_LIMITS.d1_daily_rows_read,
      policy.warn_pct,
      policy.stop_pct
    ),
    makeMetric(
      "d1_storage_bytes",
      "D1 单库存储容量",
      "total",
      "bytes",
      effD1Bytes + (projected.d1_storage_bytes || 0),
      FREE_LIMITS.d1_storage_bytes,
      policy.warn_pct,
      policy.stop_pct
    ),
  ];

  if (env.ASSETS_BUCKET) {
    metrics.push(
      makeMetric(
        "r2_storage_bytes",
        "R2 全账号存储容量",
        "total",
        "bytes",
        effR2Bytes + (projected.r2_storage_bytes || 0),
        FREE_LIMITS.r2_storage_bytes,
        policy.warn_pct,
        policy.stop_pct
      ),
      makeMetric(
        "r2_monthly_class_a",
        "R2 本月写入操作 (Class A)",
        "monthly",
        "count",
        effR2ClassA + (projected.r2_class_a || 0),
        FREE_LIMITS.r2_monthly_class_a,
        policy.warn_pct,
        policy.stop_pct
      ),
      makeMetric(
        "r2_monthly_class_b",
        "R2 本月读取操作 (Class B)",
        "monthly",
        "count",
        effR2ClassB + (projected.r2_class_b || 0),
        FREE_LIMITS.r2_monthly_class_b,
        policy.warn_pct,
        policy.stop_pct
      )
    );
  }

  const maxPct = metrics.reduce((m, item) => Math.max(m, item.pct), 0);
  const tripped = metrics.filter((m) => m.pct >= policy.stop_pct);
  const warned = metrics.filter((m) => m.pct >= policy.warn_pct && m.pct < policy.stop_pct);
  const stopLossActive = policy.hard_stop && tripped.length > 0;

  return {
    ok: true,
    day_utc: day,
    month_utc: month,
    policy,
    has_r2: Boolean(env.ASSETS_BUCKET),
    record_count: raw.recordCount,
    asset_count: raw.assetCount,
    r2_snapshots_count: raw.r2SnapshotsCount,
    r2_snapshots_bytes: raw.r2SnapshotsBytes,
    r2_auto_gc: raw.r2AutoGc,
    calibration: {
      source: hasAnchor ? "cloudflare_official" : "worker_local",
      calibrated_at: hasAnchor ? Number(anchor.calibrated_at) : null,
      day_matched: sameDay,
      month_matched: sameMonth,
    },
    max_pct: Number(maxPct.toFixed(2)),
    warn_active: warned.length > 0 || tripped.length > 0,
    stop_loss_active: stopLossActive,
    tripped_metrics: tripped.map((m) => ({ id: m.id, label: m.label, pct: m.pct })),
    metrics,
    actor_breakdown: buildActorBreakdownResponse(day, raw.actorDaily),
  };
}

async function getQuotaSnapshot(env, projected = {}, options = {}) {
  const now = Date.now();
  const day = utcDayStr(now);
  const month = utcMonthStr(now);
  const lightweight = Boolean(options?.lightweight);
  const raw = await readLocalRawQuotaCounters(env, day, month, lightweight);
  return buildQuotaSnapshotFromRaw(env, day, month, raw, projected);
}

async function recordUsage(rawEnv, delta = {}) {
  if (!rawEnv?.DB) return;
  const env = withActor(rawEnv, DB_ACTORS.USAGE_ACCOUNTING);
  const now = Date.now();
  const day = utcDayStr(now);
  const month = utcMonthStr(now);
  const wReq = Math.max(0, Math.round(delta.worker_requests || 1));
  const dRead = Math.max(0, Math.round(delta.d1_rows_read || 0));
  const dWrite = Math.max(0, Math.round(delta.d1_rows_written || 0));
  const rA = Math.max(0, Math.round(delta.r2_class_a || 0));
  const rB = Math.max(0, Math.round(delta.r2_class_b || 0));

  try {
    const stmts = [
      env.DB.prepare(
        `INSERT INTO sync_usage_daily (day, worker_requests, d1_rows_read, d1_rows_written, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(day) DO UPDATE SET
           worker_requests = worker_requests + excluded.worker_requests,
           d1_rows_read = d1_rows_read + excluded.d1_rows_read,
           d1_rows_written = d1_rows_written + excluded.d1_rows_written,
           updated_at = excluded.updated_at`
      ).bind(day, wReq, dRead, dWrite, now),
    ];
    if (rA > 0 || rB > 0) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO sync_usage_monthly (month, r2_class_a, r2_class_b, updated_at)
           VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT(month) DO UPDATE SET
             r2_class_a = r2_class_a + excluded.r2_class_a,
             r2_class_b = r2_class_b + excluded.r2_class_b,
             updated_at = excluded.updated_at`
        ).bind(month, rA, rB, now)
      );
    }
    await env.DB.batch(stmts);
    if (shouldAutoFlushActorBuffer()) {
      await flushActorUsageBuffer(env);
    }
  } catch {
    // Non-fatal: ensure tables exist for next request
    await ensureQuotaTables(env);
  }
}

async function enforceQuotaStopLoss(rawEnv, projected = {}) {
  const env = withActor(rawEnv, DB_ACTORS.QUOTA_CHECK);
  const snap = await getQuotaSnapshot(env, projected, { lightweight: true });
  if (snap.stop_loss_active) {
    const top = snap.tripped_metrics[0];
    const msg = `已触发 Cloudflare 免费额度止损熔断（${top.label} 已达 ${top.pct}% ≥ 止损阈值 ${snap.policy.stop_pct}%），已自动暂停同步以防产生费用`;
    return errorResp("quota_stop_loss", 429, {
      message: msg,
      quota: snap,
    });
  }
  return null;
}

function b64ToBytes(b64) {
  const clean = String(b64 || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const bin = atob(clean + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function bytesToB64Url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomB64Url(len = 32) {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return bytesToB64Url(b);
}

function randomB64(len = 32) {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return bytesToB64(b);
}

// Converts ASN.1 DER ECDSA P-256 signature (from WebAuthn) into 64-byte IEEE P1363 (r || s) for WebCrypto.
function derSigToP1363(der) {
  if (!(der instanceof Uint8Array) || der.length < 8 || der[0] !== 0x30) return null;
  let pos = 2;
  if (der[1] & 0x80) {
    const lenBytes = der[1] & 0x7f;
    pos = 2 + lenBytes;
  }
  if (pos >= der.length || der[pos] !== 0x02) return null;
  pos += 1;
  const rLen = der[pos++];
  if (pos + rLen > der.length) return null;
  let r = der.subarray(pos, pos + rLen);
  pos += rLen;
  if (pos >= der.length || der[pos] !== 0x02) return null;
  pos += 1;
  const sLen = der[pos++];
  if (pos + sLen > der.length) return null;
  let s = der.subarray(pos, pos + sLen);

  while (r.length > 0 && r[0] === 0x00) r = r.subarray(1);
  while (s.length > 0 && s[0] === 0x00) s = s.subarray(1);
  if (r.length > 32 || s.length > 32) return null;

  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

async function getGuardKey(request) {
  const ip = (request.headers.get("CF-Connecting-IP") || "").trim() || "unknown";
  const h = await sha256Hex(`ip:${ip}`);
  return `ip_${h.slice(0, 24)}`;
}

async function checkAuthLockoutState(request, env) {
  if (!env.DB) return { resp: null, hadRows: false };
  const now = Date.now();
  const ipKey = await getGuardKey(request);
  const queryLockout = async () => {
    const { results } = await env.DB.prepare(
      "SELECT guard_key, fail_count, locked_until FROM sync_auth_guard WHERE guard_key IN (?1, 'global')"
    )
      .bind(ipKey)
      .all();
    const rows = results || [];
    for (const row of rows) {
      const until = Number(row.locked_until || 0);
      if (until > now) {
        const waitSec = Math.max(1, Math.ceil((until - now) / 1000));
        return {
          hadRows: true,
          resp: errorResp("auth_locked", 429, {
            message: `连续验证失败次数过多，账户保护锁已生效，请 ${Math.ceil(waitSec / 60)} 分钟后再试`,
            retry_after_sec: waitSec,
            locked_until: until,
          }),
        };
      }
    }
    return { resp: null, hadRows: rows.length > 0 };
  };
  try {
    return await queryLockout();
  } catch {
    try {
      await ensureQuotaTables(env);
      return await queryLockout();
    } catch {
      return {
        hadRows: false,
        resp: errorResp("Authentication guard temporarily unavailable", 503),
      };
    }
  }
}

async function checkAuthLockout(request, env) {
  const st = await checkAuthLockoutState(request, env);
  return st.resp;
}

async function bumpGuardBucket(env, key, maxFails, now) {
  const windowResetCutoff = now - AUTH_LOCKOUT_MS;
  const row = await env.DB.prepare(
    `INSERT INTO sync_auth_guard (guard_key, fail_count, locked_until, updated_at)
     VALUES (?1, 1, CASE WHEN 1 >= ?4 THEN ?2 + ?5 ELSE 0 END, ?2)
     ON CONFLICT(guard_key) DO UPDATE SET
       fail_count = CASE
         WHEN sync_auth_guard.locked_until > ?2 THEN sync_auth_guard.fail_count + 1
         WHEN sync_auth_guard.updated_at < ?3 THEN 1
         ELSE sync_auth_guard.fail_count + 1
       END,
       locked_until = CASE
         WHEN (
           CASE
             WHEN sync_auth_guard.locked_until > ?2 THEN sync_auth_guard.fail_count + 1
             WHEN sync_auth_guard.updated_at < ?3 THEN 1
             ELSE sync_auth_guard.fail_count + 1
           END
         ) >= ?4 THEN ?2 + ?5
         ELSE 0
       END,
       updated_at = ?2
     RETURNING fail_count, locked_until`
  )
    .bind(key, now, windowResetCutoff, maxFails, AUTH_LOCKOUT_MS)
    .first();
  const next = Number(row?.fail_count || 1);
  const lockUntil = Number(row?.locked_until || 0);
  return { fail_count: next, locked_until: lockUntil };
}

async function recordAuthFailure(request, env) {
  if (!env.DB) return { remaining: AUTH_MAX_FAILS, locked_until: 0 };
  const now = Date.now();
  const ipKey = await getGuardKey(request);
  try {
    await ensureQuotaTables(env);
    const [ipRes, globalRes] = await Promise.all([
      bumpGuardBucket(env, ipKey, AUTH_MAX_FAILS, now),
      bumpGuardBucket(env, "global", AUTH_GLOBAL_MAX_FAILS, now),
    ]);
    const lockUntil = Math.max(ipRes.locked_until, globalRes.locked_until);
    return {
      fail_count: ipRes.fail_count,
      remaining: Math.max(0, AUTH_MAX_FAILS - ipRes.fail_count),
      locked_until: lockUntil,
    };
  } catch {
    return { remaining: 0, locked_until: now + 60_000 };
  }
}

async function clearAuthFailure(request, env) {
  if (!env.DB) return;
  const ipKey = await getGuardKey(request);
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sync_auth_guard WHERE guard_key = ?1").bind(ipKey),
      env.DB.prepare("DELETE FROM sync_auth_guard WHERE guard_key = 'global'"),
    ]);
  } catch {}
}

async function verifyBootstrapToken(request, rawEnv) {
  const env = withActor(rawEnv, DB_ACTORS.AUTH_GUARD);
  const lockState = await checkAuthLockoutState(request, env);
  if (lockState.resp) return { ok: false, resp: lockState.resp };
  const expectedBootstrap = (env.BOOTSTRAP_TOKEN || "").trim();
  if (!expectedBootstrap || expectedBootstrap.length < 16) {
    return {
      ok: false,
      resp: errorResp("Server BOOTSTRAP_TOKEN is not configured; refusing unprotected administrative access", 503),
    };
  }
  const supplied = (request.headers.get("X-Bootstrap-Token") || "").trim();
  if (!supplied || !constantTimeEqual(expectedBootstrap, supplied)) {
    const f = await recordAuthFailure(request, env);
    if (f.locked_until > 0) {
      return {
        ok: false,
        resp: errorResp("auth_locked", 429, {
          message: "连续验证失败次数过多，已触发 15 分钟防爆破保护锁",
          retry_after_sec: Math.ceil(AUTH_LOCKOUT_MS / 1000),
          locked_until: f.locked_until,
        }),
      };
    }
    return { ok: false, resp: errorResp("Invalid bootstrap token", 403) };
  }
  if (lockState.hadRows) {
    await clearAuthFailure(request, env);
  }
  return { ok: true };
}

async function requireAuth(request, rawEnv, trackFailures = true) {
  const env = withActor(rawEnv, DB_ACTORS.AUTH_GUARD);
  const lockState = await checkAuthLockoutState(request, env);
  if (lockState.resp) return { ok: false, resp: lockState.resp };
  const storedHash = await getMeta(env, "auth_proof_hash");
  if (!storedHash) {
    return { ok: false, resp: errorResp("Sync vault is not initialized yet", 409) };
  }
  const bearer = extractBearer(request);
  if (!bearer) {
    return { ok: false, resp: errorResp("Missing Authorization bearer token", 401) };
  }
  const presentedHash = await sha256Hex(bearer);
  if (!constantTimeEqual(storedHash, presentedHash)) {
    if (trackFailures) {
      const f = await recordAuthFailure(request, env);
      if (f.locked_until > 0) {
        return {
          ok: false,
          resp: errorResp("auth_locked", 429, {
            message: "连续 5 次验证失败，已触发 15 分钟防爆破保护锁",
            retry_after_sec: Math.ceil(AUTH_LOCKOUT_MS / 1000),
            locked_until: f.locked_until,
          }),
        };
      }
      return {
        ok: false,
        resp: errorResp("Invalid sync credentials", 401, {
          message: `主密码不正确（剩余 ${f.remaining} 次尝试机会）`,
          remaining: f.remaining,
        }),
      };
    }
    return { ok: false, resp: errorResp("Invalid sync credentials", 401) };
  }
  // Only issue D1 DELETE writes when sync_auth_guard actually had failure rows
  if (lockState.hadRows) {
    await clearAuthFailure(request, env);
  }
  return { ok: true };
}

async function getActiveSyncJob(env) {
  if (!env.DB) return null;
  try {
    const raw = await getMeta(env, "active_sync_job");
    if (!raw) return null;
    const job = JSON.parse(raw);
    if (!job || typeof job !== "object") return null;
    const age = Date.now() - Number(job.updated_at || 0);
    if (job.state === "running" && age > SYNC_JOB_STALE_MS) {
      return { ...job, state: "stale" };
    }
    return job;
  } catch {
    return null;
  }
}

async function saveActiveSyncJob(env, payload) {
  if (!env.DB || !payload || typeof payload !== "object") return null;
  const now = Date.now();
  const job = {
    job_id: String(payload.job_id || ""),
    device: String(payload.device || "macOS 桌面端").slice(0, 64),
    state: String(payload.state || "running"), // "running" | "done" | "error"
    phase: String(payload.phase || "sync"),
    label: String(payload.label || "").slice(0, 140),
    current: Math.max(0, Number(payload.current) || 0),
    total: Math.max(0, Number(payload.total) || 0),
    pct: Math.max(0, Math.min(100, Math.round(Number(payload.pct) || 0))),
    pulled: Math.max(0, Number(payload.pulled) || 0),
    pushed: Math.max(0, Number(payload.pushed) || 0),
    assets_done: Math.max(0, Number(payload.assets_done) || 0),
    assets_total: Math.max(0, Number(payload.assets_total) || 0),
    updated_at: now,
  };
  await setMeta(env, "active_sync_job", JSON.stringify(job));
  return job;
}

function safeDecodeHeader(val) {
  if (!val) return "";
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function summarizeUaClient(ua, kind) {
  const s = String(ua || "");
  if (kind === "desktop" || /RacoonDesktop|RacoonCloudSync/i.test(s)) {
    const ver = s.match(/macOS\s+([\d._]+)/i)?.[1]?.replace(/_/g, ".");
    return ver ? `macOS ${ver} · 桌面端` : "macOS 桌面端";
  }
  let os = "未知系统";
  if (/iPhone/i.test(s)) {
    const v = s.match(/iPhone OS\s+([\d_]+)/i)?.[1]?.replace(/_/g, ".");
    os = v ? `iPhone · iOS ${v}` : "iPhone";
  } else if (/iPad/i.test(s)) {
    os = "iPad";
  } else if (/Android/i.test(s)) {
    const v = s.match(/Android\s+([\d.]+)/i)?.[1];
    os = v ? `Android ${v}` : "Android";
  } else if (/Macintosh|Mac OS X/i.test(s)) {
    os = "macOS";
  } else if (/Windows/i.test(s)) {
    os = "Windows";
  } else if (/Linux/i.test(s)) {
    os = "Linux";
  }
  let app = kind === "pwa" ? "PWA" : "浏览器";
  if (kind === "pwa") {
    app = "主屏幕 PWA";
  } else if (/Edg\//i.test(s)) {
    app = "Edge";
  } else if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) {
    app = "Chrome";
  } else if (/Firefox\//i.test(s)) {
    app = "Firefox";
  } else if (/Safari\//i.test(s)) {
    app = "Safari";
  }
  return `${os} · ${app}`;
}

// ==================== mTLS CLIENT CERTIFICATE IDENTITY & ONE-TIME PIN CLAIM ====================
let mtlsTablesReady = false;

async function ensureMtlsTables(rawEnv) {
  if (mtlsTablesReady || !rawEnv?.DB) return;
  const env = withActor(rawEnv, DB_ACTORS.SCHEMA_INIT);
  try {
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS sync_mtls_certs (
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
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS sync_mtls_claims (
        token TEXT PRIMARY KEY,
        serial TEXT NOT NULL,
        label TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        mobileconfig_b64 TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`),
    ]);
    // Idempotent schema migration for existing v2.14.0-v2.14.2 D1 tables
    await env.DB.prepare("ALTER TABLE sync_mtls_certs ADD COLUMN claimed_at INTEGER NOT NULL DEFAULT 0").run().catch(() => {});
    mtlsTablesReady = true;
  } catch {
    // Retry on next request
  }
}

function normalizeCertSerial(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const cleaned = s.replace(/^0x/i, "").replace(/[:\s-]/g, "");
    if (!cleaned) return "";
    // Cloudflare API returns decimal serials; request.cf.tlsClientAuth.certSerial is usually hex
    if (/^[0-9]+$/.test(cleaned) && cleaned.length > 16 && !/^0/.test(cleaned)) {
      return BigInt(cleaned).toString(16).toLowerCase();
    }
    if (/^[0-9a-fA-F]+$/.test(cleaned)) {
      return BigInt("0x" + cleaned).toString(16).toLowerCase();
    }
    return cleaned.toLowerCase();
  } catch {
    return s.toLowerCase();
  }
}

function readMtlsInfo(request) {
  const t = request.cf && request.cf.tlsClientAuth;
  if (!t || String(t.certPresented) !== "1") {
    return {
      presented: false,
      verified: false,
      revoked: false,
      serial: "",
      serial_raw: "",
      cn: "",
      subject_dn: "",
      sha1: "",
      sha256: "",
      not_after: "",
    };
  }
  const verified = String(t.certVerified || "").toUpperCase() === "SUCCESS";
  const revoked = String(t.certRevoked || "0") === "1";
  const serialRaw = String(t.certSerial || "").trim();
  const serial = normalizeCertSerial(serialRaw);
  const subjectDn = String(t.certSubjectDN || "").trim();
  const cnMatch = subjectDn.match(/(?:^|,)\s*CN=([^,]+)/i);
  const cn = cnMatch ? cnMatch[1].trim() : "";
  return {
    presented: true,
    verified,
    revoked,
    serial,
    serial_raw: serialRaw,
    cn,
    subject_dn: subjectDn,
    sha1: String(t.certFingerprintSHA1 || "").trim().toLowerCase(),
    sha256: String(t.certFingerprintSHA256 || "").trim().toLowerCase().replace(/:/g, ""),
    not_after: String(t.certNotAfter || "").trim(),
  };
}

async function lookupMtlsCert(env, mtls) {
  if (!env.DB || !mtls) return null;
  const serialNorm = String(mtls.serial || "").trim();
  const sha256Norm = String(mtls.sha256 || "").trim().toLowerCase().replace(/:/g, "");
  const rawHexAlt = (() => {
    const cleaned = String(mtls.serial_raw || "").trim().replace(/^0x/i, "").replace(/[:\s-]/g, "");
    if (!cleaned || !/^[0-9a-fA-F]+$/.test(cleaned)) return "";
    try { return BigInt("0x" + cleaned).toString(16).toLowerCase(); } catch { return ""; }
  })();
  if (!serialNorm && !sha256Norm && !rawHexAlt) return null;
  const doLookup = async () => {
    // Primary key lookup by serial FIRST (O(1) PK read, avoids full-table scan on fingerprint function)
    const candidates = Array.from(new Set([serialNorm, rawHexAlt].filter(Boolean)));
    for (const s of candidates) {
      const row = await env.DB.prepare(
        "SELECT serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, expires_at, revoked, revoked_at, last_seen_at, last_ip, last_ua FROM sync_mtls_certs WHERE serial = ?1 LIMIT 1"
      ).bind(s).first();
      if (row) return row;
    }
    if (sha256Norm) {
      const byFp = await env.DB.prepare(
        "SELECT serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, expires_at, revoked, revoked_at, last_seen_at, last_ip, last_ua FROM sync_mtls_certs WHERE REPLACE(LOWER(fingerprint_sha256), ':', '') = ?1 LIMIT 1"
      ).bind(sha256Norm).first();
      if (byFp) return byFp;
    }
    return null;
  };
  try {
    return await doLookup();
  } catch {
    try {
      await ensureMtlsTables(env);
      return await doLookup();
    } catch {
      return null;
    }
  }
}

function escClaimHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderMtlsBlockHtml(reason) {
  return new Response(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>需要设备双向证书 · Racoon Cloud</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100dvh;background:#090B10;color:#F3F4F6;font-family:-apple-system,"SF Pro Text","PingFang SC",sans-serif;display:grid;place-items:center;padding:24px}
  .box{width:100%;max-width:380px;padding:28px 24px;border-radius:20px;background:rgba(28,28,32,.92);border:1px solid rgba(255,255,255,.1);text-align:center}
  .ico{width:52px;height:52px;margin:0 auto 16px;border-radius:15px;background:rgba(255,69,58,.14);color:#FF453A;display:grid;place-items:center;font-size:24px}
  h1{font-size:18px;font-weight:700;margin-bottom:8px}
  p{font-size:13.5px;line-height:1.6;color:#9CA3AF}
</style></head><body>
<div class="box"><div class="ico">🔒</div><h1>需要受信任的设备证书</h1><p>${escClaimHtml(reason)}</p></div>
</body></html>`, {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": MTLS_PAGE_CSP,
      ...SECURITY_HEADERS_BASE,
    },
  });
}

function renderMtlsClaimPage({ token, label, expiresAt, errorMsg, expired }) {
  const remSec = Math.max(0, Math.ceil((Number(expiresAt || 0) - Date.now()) / 1000));
  const remMin = `${Math.floor(remSec / 60)} 分 ${String(remSec % 60).padStart(2, "0")} 秒`;
  const bodyHtml = expired
    ? `<div class="ico err">✕</div>
       <h1>领证链接已失效</h1>
       <p class="sub">${escClaimHtml(errorMsg || "该一次性二维码已过期或已被领取，请返回 Mac 桌面端重新签发。")}</p>`
    : `<div class="ico">🔐</div>
       <h1>安装设备双向证书</h1>
       <p class="sub">为设备 <strong>${escClaimHtml(label)}</strong> 签发专属 mTLS 客户端证书</p>
       <div class="meta">剩余有效时间约 ${escClaimHtml(remMin)} · 仅可下载 1 次</div>
       ${errorMsg ? `<div class="alert">${escClaimHtml(errorMsg)}</div>` : ""}
       <form method="POST" action="/api/mtls/claim/${encodeURIComponent(token)}" autocomplete="off">
         <label class="lbl" for="pinInp">请输入桌面端显示的 6 位提取码</label>
         <input id="pinInp" name="pin" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="000000" required autofocus />
         <button type="submit" class="btn">验证并下载描述文件</button>
       </form>
       <div class="steps">
         <div><strong>iPhone 安装步骤：</strong></div>
         <div>1. 输入 6 位提取码点击下载，弹窗点击「允许」</div>
         <div>2. 打开系统「设置 → 已下载描述文件」点右上角安装</div>
         <div>3. 输入 iPhone 锁屏密码完成安装，打开主屏幕 App 即可自动生效</div>
       </div>`;

  return new Response(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>安装设备证书 · Racoon Cloud</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100dvh;background:radial-gradient(120% 80% at 50% 0%,#1E1912 0%,#0B0D12 58%,#06070A 100%);color:#F5F5F7;font-family:-apple-system,"SF Pro Text","PingFang SC",sans-serif;display:grid;place-items:center;padding:20px}
  .card{width:100%;max-width:400px;padding:28px 22px;border-radius:22px;background:rgba(28,28,32,.92);border:1px solid rgba(255,255,255,.11);box-shadow:0 24px 60px rgba(0,0,0,.55)}
  .ico{width:54px;height:54px;margin:0 auto 14px;border-radius:16px;background:rgba(48,209,88,.16);color:#30D158;display:grid;place-items:center;font-size:25px}
  .ico.err{background:rgba(255,69,58,.16);color:#FF453A}
  h1{font-size:20px;font-weight:700;text-align:center;margin-bottom:6px;letter-spacing:-.02em}
  .sub{font-size:13.5px;color:#9CA3AF;text-align:center;line-height:1.55}
  .sub strong{color:#F9FAFB}
  .meta{margin:12px auto 18px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.06);font-size:12px;color:#93C5FD;text-align:center;width:fit-content}
  .alert{margin:0 0 14px;padding:10px 12px;border-radius:11px;background:rgba(255,69,58,.15);border:1px solid rgba(255,69,58,.35);color:#FCA5A5;font-size:12.5px;text-align:center}
  form{display:flex;flex-direction:column;gap:12px}
  .lbl{font-size:12.5px;color:#D1D5DB;text-align:center}
  input{width:100%;height:52px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#FFF;font-size:26px;font-weight:700;letter-spacing:.35em;text-align:center;font-family:ui-monospace,"SF Mono",Menlo,monospace;outline:none}
  input:focus{border-color:#0A84FF;box-shadow:0 0 0 3px rgba(10,132,255,.22)}
  .btn{height:48px;border:none;border-radius:13px;background:#0A84FF;color:#FFF;font-size:16px;font-weight:600;cursor:pointer}
  .btn:active{opacity:.82}
  .steps{margin-top:18px;padding:12px 14px;border-radius:13px;background:rgba(255,255,255,.04);font-size:12px;line-height:1.65;color:#9CA3AF;display:flex;flex-direction:column;gap:3px}
  .steps strong{color:#E5E7EB}
</style></head><body><div class="card">${bodyHtml}</div></body></html>`, {
    status: expired ? 410 : 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": MTLS_PAGE_CSP,
      ...SECURITY_HEADERS_BASE,
    },
  });
}

async function enforceMtlsGate(request, rawEnv, pathname) {
  if (!rawEnv?.DB) return { blocked: null, certRow: null };
  const env = withActor(rawEnv, DB_ACTORS.MTLS_GATE);

  const mtls = readMtlsInfo(request);
  const certRow = mtls.presented ? await lookupMtlsCert(env, mtls) : null;
  const revokedInDb = Boolean(certRow && Number(certRow.revoked) === 1);
  const now = Date.now();
  const expiredInDb = Boolean(certRow && Number(certRow.expires_at || 0) > 0 && Number(certRow.expires_at) <= now);

  // ALWAYS block explicitly revoked certificates first (even on exempted claim/policy routes)
  if (mtls.presented && (mtls.revoked || revokedInDb)) {
    if (pathname.startsWith("/api/")) {
      return { blocked: errorResp("该设备客户端证书已被吊销，请重新签发", 403), certRow };
    }
    return { blocked: renderMtlsBlockHtml("当前设备的客户端证书已被桌面端吊销，无法继续访问。"), certRow };
  }

  // Allow one-time certificate claim flow (public PIN-protected download for newly issued devices)
  // and isolated AI news onboarding / agent push endpoints (protected by high-entropy token / per-agent Push Key)
  if (
    pathname.startsWith("/mtls/claim/") ||
    pathname.startsWith("/api/mtls/claim/") ||
    pathname.startsWith("/api/news/onboard/") ||
    pathname.startsWith("/api/news/agent/")
  ) {
    return { blocked: null, certRow };
  }

  // Record verified mTLS handshake activity (throttled to 1 D1 write/3min/cert) even on `/` or `/api/health`
  if (mtls.presented && mtls.verified && !mtls.revoked && certRow && !expiredInDb) {
    if ((now - Number(certRow.last_seen_at || 0)) >= PRESENCE_WRITE_MIN_MS) {
      const ip = (request.headers.get("CF-Connecting-IP") || "").trim().slice(0, 64);
      const ua = (request.headers.get("User-Agent") || "").trim().slice(0, 280);
      await env.DB.prepare(
        "UPDATE sync_mtls_certs SET last_seen_at = ?1, last_ip = ?2, last_ua = ?3 WHERE serial = ?4"
      ).bind(now, ip, ua, certRow.serial).run().catch(() => {});
    }
  }

  const strictFlag = await getMeta(env, "mtls_strict");
  if (strictFlag !== "1") return { blocked: null, certRow };

  // In strict mode, require a verified, allowlisted, non-revoked, non-expired client certificate in sync_mtls_certs
  const hasTrustedCert = Boolean(mtls.presented && mtls.verified && certRow && !revokedInDb && !expiredInDb);
  if (hasTrustedCert) return { blocked: null, certRow };

  // Emergency break-glass for PUT /api/mtls/policy ONLY when out-of-band BOOTSTRAP_TOKEN is also presented
  if (pathname === "/api/mtls/policy" && request.method === "PUT") {
    const bootCheck = await verifyBootstrapToken(request, env);
    if (bootCheck.ok) return { blocked: null, certRow };
    return { blocked: errorResp("已开启 mTLS 严格门禁：修改策略需要有效受信任客户端证书或应急 BOOTSTRAP_TOKEN", 403), certRow };
  }

  if (pathname.startsWith("/api/")) {
    return { blocked: errorResp("已开启 mTLS 严格门禁：当前客户端未携带已授权的有效双向证书", 403), certRow };
  }
  return {
    blocked: renderMtlsBlockHtml("云端已开启 mTLS 严格门禁，仅允许安装了受信任客户端证书的设备访问。请在 Mac 桌面端签发二维码证书后扫码安装。"),
    certRow,
  };
}

async function handleGetMtlsClaimPage(env, token) {
  await ensureMtlsTables(env);
  const now = Date.now();
  await env.DB.prepare("DELETE FROM sync_mtls_claims WHERE expires_at < ?1").bind(now).run().catch(() => {});
  const row = await env.DB.prepare(
    "SELECT token, label, expires_at, attempts FROM sync_mtls_claims WHERE token = ?1 LIMIT 1"
  ).bind(token).first();
  if (!row || Number(row.expires_at) < now || Number(row.attempts) >= MTLS_CLAIM_MAX_ATTEMPTS) {
    return renderMtlsClaimPage({ token, label: "", expiresAt: 0, expired: true });
  }
  return renderMtlsClaimPage({ token, label: row.label, expiresAt: row.expires_at, expired: false });
}

function timingSafeEqualHex(a, b) {
  const sa = String(a || "").toLowerCase();
  const sb = String(b || "").toLowerCase();
  if (sa.length === 0 || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

async function handlePostMtlsClaimDownload(request, env, token) {
  await ensureMtlsTables(env);
  const locked = await checkAuthLockout(request, env);
  if (locked) {
    return renderMtlsClaimPage({
      token, label: "", expiresAt: 0, expired: true,
      errorMsg: "当前 IP 尝试次数过多，请稍后再试。",
    });
  }
  const now = Date.now();
  await env.DB.prepare("DELETE FROM sync_mtls_claims WHERE expires_at < ?1").bind(now).run().catch(() => {});

  // Atomically consume an attempt slot BEFORE verifying PIN to prevent concurrent brute-force TOCTOU races
  const row = await env.DB.prepare(
    `UPDATE sync_mtls_claims
     SET attempts = attempts + 1
     WHERE token = ?1 AND expires_at >= ?2 AND attempts < ?3
     RETURNING token, serial, label, pin_hash, mobileconfig_b64, attempts, expires_at`
  ).bind(token, now, MTLS_CLAIM_MAX_ATTEMPTS).first();

  if (!row) {
    return renderMtlsClaimPage({ token, label: "", expiresAt: 0, expired: true });
  }

  let pin = "";
  const ct = (request.headers.get("Content-Type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    const body = await request.json().catch(() => ({}));
    pin = String(body?.pin || "").trim();
  } else {
    const formText = await request.text();
    const params = new URLSearchParams(formText);
    pin = String(params.get("pin") || "").trim();
  }

  const candidateHash = await sha256Hex(`${token}:${pin}`);
  if (!pin || !timingSafeEqualHex(candidateHash, String(row.pin_hash || ""))) {
    const usedAttempts = Number(row.attempts || MTLS_CLAIM_MAX_ATTEMPTS);
    await recordAuthFailure(request, env);
    if (usedAttempts >= MTLS_CLAIM_MAX_ATTEMPTS) {
      await env.DB.prepare("DELETE FROM sync_mtls_claims WHERE token = ?1").bind(token).run().catch(() => {});
      return renderMtlsClaimPage({
        token, label: row.label, expiresAt: 0, expired: true,
        errorMsg: "提取码连续错误次数过多，该领证链接已自动销毁，请在桌面端重新签发。",
      });
    }
    return renderMtlsClaimPage({
      token, label: row.label, expiresAt: row.expires_at, expired: false,
      errorMsg: `提取码不正确，还可重试 ${MTLS_CLAIM_MAX_ATTEMPTS - usedAttempts} 次`,
    });
  }

  // Atomically burn on first successful verification (prevents concurrent multi-download!)
  const burned = await env.DB.prepare(
    "DELETE FROM sync_mtls_claims WHERE token = ?1 RETURNING serial, label, mobileconfig_b64"
  ).bind(token).first();
  if (!burned) {
    return renderMtlsClaimPage({ token, label: "", expiresAt: 0, expired: true });
  }
  await env.DB.prepare("UPDATE sync_mtls_certs SET claimed_at = ?1 WHERE serial = ?2")
    .bind(now, burned.serial).run().catch(() => {});
  await clearAuthFailure(request, env);

  const binStr = atob(String(burned.mobileconfig_b64 || ""));
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  const safeFile = String(burned.label || "racoon-device").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").slice(0, 40) || "racoon-device";

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/x-apple-aspen-config",
      "Content-Disposition": `attachment; filename="racoon-${safeFile}.mobileconfig"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function handleGetMtlsStatus(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  const strictFlag = await getMeta(env, "mtls_strict");
  const mtls = readMtlsInfo(request);
  let results = [];
  const queryCerts = () =>
    env.DB.prepare(
      "SELECT serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, claimed_at, expires_at, revoked, revoked_at, last_seen_at, last_ip, last_ua FROM sync_mtls_certs ORDER BY revoked ASC, issued_at DESC"
    ).all();
  try {
    results = (await queryCerts())?.results || [];
  } catch {
    await ensureMtlsTables(env);
    results = (await queryCerts())?.results || [];
  }
  return jsonResp({
    ok: true,
    strict_mode: strictFlag === "1",
    current_mtls: mtls,
    certs: (results || []).map((r) => ({
      serial: r.serial,
      cf_cert_id: r.cf_cert_id,
      label: r.label,
      kind: r.kind,
      fingerprint_sha256: r.fingerprint_sha256,
      common_name: r.common_name,
      issued_at: Number(r.issued_at || 0),
      claimed_at: Number(r.claimed_at || 0),
      expires_at: Number(r.expires_at || 0),
      revoked: Number(r.revoked || 0) === 1,
      revoked_at: Number(r.revoked_at || 0),
      last_seen_at: Number(r.last_seen_at || 0),
      last_ip: r.last_ip || "",
      last_ua: r.last_ua || "",
    })),
  });
}

async function handlePutMtlsPolicy(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await ensureMtlsTables(env);
  let body;
  try { body = await request.json(); } catch { return errorResp("Invalid JSON body", 400); }
  const strict = Boolean(body?.strict_mode);
  if (strict) {
    const cntRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM sync_mtls_certs WHERE revoked = 0").first();
    if (!cntRow || Number(cntRow.cnt || 0) === 0) {
      return errorResp("开启严格门禁前，请至少先为当前设备签发 1 张有效客户端证书", 400);
    }
  }
  await setMeta(env, "mtls_strict", strict ? "1" : "0");
  return jsonResp({ ok: true, strict_mode: strict });
}

async function handleRegisterMtlsCert(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await ensureMtlsTables(env);
  let body;
  try { body = await request.json(); } catch { return errorResp("Invalid JSON body", 400); }

  const serial = normalizeCertSerial(body?.serial);
  const cfCertId = String(body?.cf_cert_id || "").trim();
  const label = String(body?.label || "").trim().slice(0, 72);
  const kind = String(body?.kind || "mobile").trim().slice(0, 24);
  const fp256 = String(body?.fingerprint_sha256 || "").trim().toLowerCase().slice(0, 128);
  const cn = String(body?.common_name || "").trim().slice(0, 128);
  const expiresAt = Number(body?.expires_at || 0);
  if (!serial || !cfCertId || !label) {
    return errorResp("Missing required certificate fields", 400);
  }

  const now = Date.now();
  const claimedAt = kind === "desktop" ? now : 0;
  await env.DB.prepare(
    `INSERT INTO sync_mtls_certs (serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, claimed_at, expires_at, revoked, revoked_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0)
     ON CONFLICT(serial) DO UPDATE SET cf_cert_id = excluded.cf_cert_id, label = excluded.label, kind = excluded.kind, fingerprint_sha256 = excluded.fingerprint_sha256, common_name = excluded.common_name, expires_at = excluded.expires_at, revoked = 0, revoked_at = 0`
  ).bind(serial, cfCertId, label, kind, fp256, cn, now, claimedAt, expiresAt).run();

  if (body?.claim && typeof body.claim === "object") {
    const token = String(body.claim.token || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
    const pinHash = String(body.claim.pin_hash || "").trim().toLowerCase();
    const mcB64 = String(body.claim.mobileconfig_b64 || "").trim();
    const rawExp = Number(body.claim.expires_at || (now + 180_000));
    const claimExp = Math.min(Math.max(now + 60_000, Number.isFinite(rawExp) ? rawExp : now + 180_000), now + MTLS_CLAIM_MAX_TTL_MS);
    if (token.length >= 16 && /^[a-f0-9]{64}$/.test(pinHash) && mcB64.length > 0 && mcB64.length < 200_000) {
      await env.DB.prepare("DELETE FROM sync_mtls_claims WHERE expires_at < ?1").bind(now).run().catch(() => {});
      await env.DB.prepare(
        `INSERT INTO sync_mtls_claims (token, serial, label, pin_hash, mobileconfig_b64, attempts, expires_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)`
      ).bind(token, serial, label, pinHash, mcB64, claimExp, now).run();
    }
  }

  return jsonResp({ ok: true, serial });
}

async function handleRevokeMtlsCert(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await ensureMtlsTables(env);
  let body;
  try { body = await request.json(); } catch { return errorResp("Invalid JSON body", 400); }
  const serial = normalizeCertSerial(body?.serial);
  if (!serial) return errorResp("Missing certificate serial", 400);

  const now = Date.now();
  await env.DB.prepare("UPDATE sync_mtls_certs SET revoked = 1, revoked_at = ?1 WHERE serial = ?2").bind(now, serial).run();
  await env.DB.prepare("DELETE FROM sync_mtls_claims WHERE serial = ?1").bind(serial).run().catch(() => {});

  // Immediately kick this certificate out of online_clients cache
  try {
    const raw = await getMeta(env, "online_clients");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((c) => c && c.cert_serial !== serial && c.id !== `cert-${serial}`);
        if (filtered.length !== parsed.length) {
          await setMeta(env, "online_clients", JSON.stringify(filtered));
        }
      }
    }
  } catch {}

  return jsonResp({ ok: true, serial });
}

async function buildClientPresenceEntry(request, env, preloadedCertRow = undefined) {
  const ip = (request.headers.get("CF-Connecting-IP")
    || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim()
    || "unknown").slice(0, 64);
  const ua = (request.headers.get("User-Agent") || "").trim().slice(0, 280);
  const rawKind = (request.headers.get("X-Racoon-Client-Kind") || "").trim().toLowerCase();
  const kind = rawKind === "desktop" || rawKind === "pwa" || rawKind === "web"
    ? rawKind
    : (/RacoonDesktop|RacoonCloudSync/i.test(ua) ? "desktop" : "web");
  const rawName = safeDecodeHeader(request.headers.get("X-Racoon-Client-Name") || "").trim();
  const version = (request.headers.get("X-Racoon-Client-Version") || "").trim().slice(0, 24);

  const mtls = readMtlsInfo(request);
  const certRow = preloadedCertRow !== undefined
    ? preloadedCertRow
    : (mtls.verified && !mtls.revoked && mtls.presented ? await lookupMtlsCert(env, mtls) : null);
  const mtlsVerified = Boolean(mtls.verified && !mtls.revoked && !(certRow && Number(certRow.revoked) === 1));
  const certLabel = certRow?.label || mtls.cn || "";

  let id = "";
  if (mtlsVerified && mtls.serial) {
    id = `cert-${mtls.serial.slice(0, 48)}`;
  } else {
    id = (request.headers.get("X-Racoon-Client-Id") || "").trim().replace(/[^a-zA-Z0-9._:-]/g, "").slice(0, 64);
    if (!id) {
      const hashHex = await sha256Hex(`${kind}|${ip}|${ua}`);
      id = `${kind}-${hashHex.slice(0, 12)}`;
    }
  }

  const name = (certLabel || rawName || summarizeUaClient(ua, kind)).slice(0, 72);

  const cf = request.cf || {};
  const locParts = [cf.country, cf.region, cf.city]
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean);
  const dedupLoc = locParts.filter((v, idx) => idx === 0 || v.toLowerCase() !== locParts[idx - 1].toLowerCase());
  const location = dedupLoc.join(" · ").slice(0, 80);
  const isp = (typeof cf.asOrganization === "string" ? cf.asOrganization.trim() : "").slice(0, 64);
  const colo = (typeof cf.colo === "string" ? cf.colo.trim() : "").slice(0, 16);

  return {
    id,
    kind,
    name,
    version,
    ip,
    ua,
    location,
    isp,
    colo,
    mtls_verified: mtlsVerified,
    cert_serial: mtlsVerified ? mtls.serial : "",
    cert_cn: mtlsVerified ? (certLabel || mtls.cn) : "",
    cert_sha1: mtlsVerified ? mtls.sha1 : "",
    last_seen: Date.now(),
  };
}

async function touchAndListOnlineClients(request, env, removeOnly = false, preloadedOnlineRaw = undefined, preloadedCertRow = undefined) {
  const now = Date.now();
  const selfEntry = await buildClientPresenceEntry(request, env, preloadedCertRow);
  let stored = [];
  try {
    const raw = preloadedOnlineRaw !== undefined ? preloadedOnlineRaw : await getMeta(env, "online_clients");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) stored = parsed;
    }
  } catch {
    stored = [];
  }

  const active = stored.filter(
    (c) => c && typeof c === "object" && typeof c.id === "string" && (now - Number(c.last_seen || 0)) <= PRESENCE_TTL_MS
  );
  const prunedExpired = active.length !== stored.length;
  const idx = active.findIndex((c) => c.id === selfEntry.id);
  let shouldWrite = prunedExpired;

  if (removeOnly) {
    if (idx >= 0) {
      active.splice(idx, 1);
      shouldWrite = true;
    }
  } else if (idx >= 0) {
    const prev = active[idx];
    const metaChanged =
      prev.ip !== selfEntry.ip ||
      prev.ua !== selfEntry.ua ||
      prev.name !== selfEntry.name ||
      prev.kind !== selfEntry.kind ||
      prev.version !== selfEntry.version ||
      prev.location !== selfEntry.location ||
      prev.isp !== selfEntry.isp ||
      prev.colo !== selfEntry.colo ||
      Boolean(prev.mtls_verified) !== Boolean(selfEntry.mtls_verified) ||
      (prev.cert_serial || "") !== (selfEntry.cert_serial || "");
    const staleForWrite = (now - Number(prev.last_seen || 0)) >= PRESENCE_WRITE_MIN_MS;
    active[idx] = selfEntry;
    if (metaChanged || staleForWrite) {
      shouldWrite = true;
    }
  } else {
    active.push(selfEntry);
    shouldWrite = true;
  }

  active.sort((a, b) => Number(b.last_seen || 0) - Number(a.last_seen || 0));
  const capped = active.slice(0, PRESENCE_MAX_CLIENTS);

  if (shouldWrite) {
    try {
      await setMeta(env, "online_clients", JSON.stringify(capped));
      if (!removeOnly && selfEntry.mtls_verified && selfEntry.cert_serial) {
        await ensureMtlsTables(env);
        await env.DB.prepare(
          "UPDATE sync_mtls_certs SET last_seen_at = ?1, last_ip = ?2, last_ua = ?3 WHERE serial = ?4"
        ).bind(now, selfEntry.ip, selfEntry.ua, selfEntry.cert_serial).run();
      }
    } catch {
      // Non-fatal
    }
  }

  const list = capped
    .map((c) => ({ ...c, is_self: c.id === selfEntry.id }))
    .sort((a, b) => {
      if (a.is_self !== b.is_self) return a.is_self ? -1 : 1;
      if ((a.kind === "desktop") !== (b.kind === "desktop")) return a.kind === "desktop" ? -1 : 1;
      return Number(b.last_seen || 0) - Number(a.last_seen || 0);
    });

  return { selfClient: { ...selfEntry, is_self: true }, onlineClients: list };
}

async function handleGetSyncStatus(request, env, preloadedCertRow = undefined) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  // Single batched PK lookup instead of 3 separate sync_meta queries
  let latestRev = 0;
  let activeJob = null;
  let onlineRaw = null;
  if (env.DB) {
    try {
      const { results } = await env.DB.prepare(
        "SELECT key, value FROM sync_meta WHERE key IN ('latest_rev', 'active_sync_job', 'online_clients')"
      ).all();
      for (const row of results || []) {
        if (row.key === "latest_rev") {
          latestRev = Number(row.value) || 0;
        } else if (row.key === "active_sync_job" && row.value) {
          try {
            const job = JSON.parse(row.value);
            if (job && typeof job === "object") {
              const age = Date.now() - Number(job.updated_at || 0);
              activeJob = job.state === "running" && age > SYNC_JOB_STALE_MS
                ? { ...job, state: "stale" }
                : job;
            }
          } catch {}
        } else if (row.key === "online_clients") {
          onlineRaw = row.value || null;
        }
      }
    } catch {}
  }

  const { selfClient, onlineClients } = await touchAndListOnlineClients(request, env, false, onlineRaw, preloadedCertRow);
  return jsonResp({
    ok: true,
    latest_rev: latestRev,
    active_job: activeJob,
    self_client: selfClient,
    online_clients: onlineClients,
    collab_enabled: Boolean(env.COLLAB_ROOM),
    server_time: Date.now(),
  });
}

async function handleLeavePresence(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await touchAndListOnlineClients(request, env, true);
  return jsonResp({ ok: true });
}

async function handlePostSyncStatus(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const job = await saveActiveSyncJob(env, body);
  return jsonResp({ ok: true, active_job: job });
}

async function isHealthAuthorized(request, rawEnv) {
  if (!rawEnv?.DB) return false;
  const env = withActor(rawEnv, DB_ACTORS.AUTH_GUARD);
  const bearer = extractBearer(request);
  const suppliedBootstrap = (request.headers.get("X-Bootstrap-Token") || "").trim();
  if (!bearer && !suppliedBootstrap) return false;

  const lockState = await checkAuthLockoutState(request, env);
  if (lockState.resp) return false;

  try {
    const storedHash = await getMeta(env, "auth_proof_hash");
    if (storedHash && bearer) {
      const h = await sha256Hex(bearer);
      if (constantTimeEqual(storedHash, h)) {
        if (lockState.hadRows) {
          await clearAuthFailure(request, env);
        }
        return true;
      }
    }
    const expectedBootstrap = (env.BOOTSTRAP_TOKEN || "").trim();
    if (expectedBootstrap && expectedBootstrap.length >= 16 && suppliedBootstrap) {
      if (constantTimeEqual(expectedBootstrap, suppliedBootstrap)) {
        if (lockState.hadRows) {
          await clearAuthFailure(request, env);
        }
        return true;
      }
    }
    await recordAuthFailure(request, env);
  } catch {}
  return false;
}

async function handleHealth(request, env) {
  const hasDb = Boolean(env.DB);
  const hasR2 = Boolean(env.ASSETS_BUCKET);
  let initialized = false;

  if (hasDb) {
    try {
      const authHash = await getMeta(env, "auth_proof_hash");
      initialized = Boolean(authHash);
    } catch {}
  }

  // Stealth Mode: Unauthenticated callers receive ZERO version, rev, quota, or device info!
  const authorized = await isHealthAuthorized(request, env);
  if (!authorized) {
    return jsonResp({
      ok: true,
      initialized,
    });
  }

  let latestRev = 0;
  let quotaSummary = null;
  let activeSync = null;
  if (hasDb) {
    try {
      const revStr = await getMeta(env, "latest_rev");
      latestRev = revStr ? Number(revStr) || 0 : 0;
      const snap = await getQuotaSnapshot(env, {}, { lightweight: true });
      quotaSummary = {
        max_pct: snap.max_pct,
        warn_pct: snap.policy.warn_pct,
        stop_pct: snap.policy.stop_pct,
        warn_active: snap.warn_active,
        stop_loss_active: snap.stop_loss_active,
      };
      const job = await getActiveSyncJob(env);
      if (job && job.state === "running") {
        activeSync = {
          running: true,
          device: job.device,
          label: job.label,
          pct: job.pct,
        };
      }
    } catch {}
  }

  return jsonResp({
    ok: true,
    service: "racoon-cloud",
    version: API_VERSION,
    has_db: hasDb,
    has_r2: hasR2,
    news_enabled: Boolean(env.NEWS_DB),
    collab_enabled: Boolean(env.COLLAB_ROOM),
    initialized,
    latest_rev: latestRev,
    quota_summary: quotaSummary,
    active_sync: activeSync,
    server_time: Date.now(),
  });
}

async function handleGetQuota(request, env) {
  const initialized = Boolean(await getMeta(env, "auth_proof_hash"));
  if (initialized) {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.resp;
  } else {
    const boot = await verifyBootstrapToken(request, env);
    if (!boot.ok) return boot.resp;
  }
  const snap = await getQuotaSnapshot(env);
  return jsonResp(snap);
}

async function handleCalibrateQuota(request, env) {
  const initialized = Boolean(await getMeta(env, "auth_proof_hash"));
  if (initialized) {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.resp;
  } else {
    const boot = await verifyBootstrapToken(request, env);
    if (!boot.ok) return boot.resp;
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }

  const cleanOptNum = (v) => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  };

  const now = Date.now();
  const day = utcDayStr(now);
  const month = utcMonthStr(now);
  const raw = await readLocalRawQuotaCounters(env, day, month, true);

  const anchor = {
    day,
    month,
    calibrated_at: now,
    official: {
      workers_daily_requests: cleanOptNum(body.workers_daily_requests),
      d1_daily_rows_written: cleanOptNum(body.d1_daily_rows_written),
      d1_daily_rows_read: cleanOptNum(body.d1_daily_rows_read),
      d1_storage_bytes: cleanOptNum(body.d1_storage_bytes),
      r2_storage_bytes: cleanOptNum(body.r2_storage_bytes),
      r2_monthly_class_a: cleanOptNum(body.r2_monthly_class_a),
      r2_monthly_class_b: cleanOptNum(body.r2_monthly_class_b),
    },
    baseline_local: {
      workers_daily_requests: raw.workerReq,
      d1_daily_rows_written: raw.d1Write,
      d1_daily_rows_read: raw.d1Read,
      d1_storage_bytes: raw.d1Bytes,
      r2_storage_bytes: raw.r2TotalBytes,
      r2_monthly_class_a: raw.r2ClassA,
      r2_monthly_class_b: raw.r2ClassB,
    },
  };

  await setMeta(env, "quota_official_anchor", JSON.stringify(anchor));
  raw.anchor = anchor;
  const snap = buildQuotaSnapshotFromRaw(env, day, month, raw, {});
  return jsonResp(snap);
}

async function handlePutQuota(request, env) {
  const initialized = Boolean(await getMeta(env, "auth_proof_hash"));
  if (initialized) {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.resp;
  } else {
    const boot = await verifyBootstrapToken(request, env);
    if (!boot.ok) return boot.resp;
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }

  const warnPct = Math.round(Number(body.warn_pct ?? DEFAULT_WARN_PCT));
  const stopPct = Math.round(Number(body.stop_pct ?? DEFAULT_STOP_PCT));
  const hardStop = body.hard_stop !== false;

  if (!Number.isFinite(warnPct) || warnPct < 1 || warnPct > 95) {
    return errorResp("warn_pct 必须在 1%–95% 之间", 400);
  }
  if (!Number.isFinite(stopPct) || stopPct < 5 || stopPct > 95) {
    return errorResp("stop_pct 必须在 5%–95% 之间", 400);
  }
  if (warnPct > stopPct) {
    return errorResp("预警阈值不能高于止损熔断阈值", 400);
  }

  await setMeta(env, "quota_warn_pct", warnPct);
  await setMeta(env, "quota_stop_pct", stopPct);
  await setMeta(env, "quota_hard_stop", hardStop ? "1" : "0");

  const snap = await getQuotaSnapshot(env, {}, { lightweight: true });
  return jsonResp(snap);
}

async function handleGetBootstrap(env) {
  const authHash = await getMeta(env, "auth_proof_hash");
  if (!authHash) {
    return jsonResp({ ok: true, initialized: false, keyslot: null, passkey_enabled: false });
  }
  await ensureQuotaTables(env);
  const slot = await env.DB.prepare(
    "SELECT slot_id, kdf, kdf_params_json, salt_b64, created_at, updated_at FROM sync_keyslots_v2 WHERE slot_id = 'primary'"
  ).first();
  let passkeyCount = 0;
  try {
    const pkRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM sync_passkeys").first();
    passkeyCount = Number(pkRow?.cnt || 0);
  } catch {}

  // SECURITY: NEVER expose wrapped_dek_b64 unauthenticated!
  // Prevents offline GPU dictionary attacks on the master password.
  return jsonResp({
    ok: true,
    initialized: true,
    passkey_enabled: passkeyCount > 0,
    keyslot: slot
      ? {
          slot_id: slot.slot_id,
          kdf: slot.kdf,
          kdf_params: JSON.parse(slot.kdf_params_json || "{}"),
          salt_b64: slot.salt_b64,
          created_at: slot.created_at,
          updated_at: slot.updated_at,
        }
      : null,
  });
}

async function handleUnlockKeyslot(request, env) {
  const auth = await requireAuth(request, env, true);
  if (!auth.ok) return auth.resp;

  const slot = await env.DB.prepare(
    "SELECT wrapped_dek_b64, salt_b64, kdf, kdf_params_json FROM sync_keyslots_v2 WHERE slot_id = 'primary'"
  ).first();
  if (!slot || !slot.wrapped_dek_b64) {
    return errorResp("Primary keyslot missing", 404);
  }
  const revStr = await getMeta(env, "latest_rev");
  return jsonResp({
    ok: true,
    wrapped_dek_b64: slot.wrapped_dek_b64,
    salt_b64: slot.salt_b64,
    version: API_VERSION,
    has_r2: Boolean(env.ASSETS_BUCKET),
    latest_rev: revStr ? Number(revStr) || 0 : 0,
  });
}

// ==================== WEBAUTHN PASSKEY + PRF (Face ID / Touch ID Zero-Knowledge) ====================

async function getOrCreateVaultPrfSalt(env) {
  const existing = await getMeta(env, "passkey_prf_salt_b64");
  if (existing && existing.length >= 32) return existing;
  const fresh = randomB64(32);
  await setMeta(env, "passkey_prf_salt_b64", fresh);
  return fresh;
}

async function issueWebAuthnChallenge(env, purpose) {
  await ensureQuotaTables(env);
  const now = Date.now();
  const ch = randomB64Url(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sync_webauthn_challenges WHERE expires_at < ?1").bind(now),
    env.DB.prepare(
      "DELETE FROM sync_webauthn_challenges WHERE challenge_b64u NOT IN (SELECT challenge_b64u FROM sync_webauthn_challenges ORDER BY expires_at DESC LIMIT 63)"
    ),
    env.DB.prepare(
      "INSERT INTO sync_webauthn_challenges (challenge_b64u, purpose, expires_at) VALUES (?1, ?2, ?3)"
    ).bind(ch, purpose, now + WEBAUTHN_CHALLENGE_TTL_MS),
  ]);
  return ch;
}

async function consumeWebAuthnChallenge(env, challengeB64u, expectedPurpose) {
  if (!challengeB64u) return false;
  const now = Date.now();
  // Atomic single-statement DELETE ... RETURNING prevents concurrent TOCTOU challenge replay
  const row = await env.DB.prepare(
    "DELETE FROM sync_webauthn_challenges WHERE challenge_b64u = ?1 AND purpose = ?2 AND expires_at >= ?3 RETURNING challenge_b64u"
  )
    .bind(challengeB64u, expectedPurpose, now)
    .first();
  return Boolean(row && row.challenge_b64u);
}

async function handleListPasskeys(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await ensureQuotaTables(env);
  const { results } = await env.DB.prepare(
    "SELECT cred_id, label, created_at, last_used_at FROM sync_passkeys ORDER BY created_at DESC"
  ).all();
  return jsonResp({ ok: true, passkeys: results || [] });
}

async function handleDeletePasskey(request, env, credId) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!credId) return errorResp("Missing cred_id", 400);
  await ensureQuotaTables(env);
  await env.DB.prepare("DELETE FROM sync_passkeys WHERE cred_id = ?1").bind(credId).run();
  return jsonResp({ ok: true, deleted: credId });
}

async function handlePasskeyRegisterOptions(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  const challenge = await issueWebAuthnChallenge(env, "register");
  const prfSalt = await getOrCreateVaultPrfSalt(env);
  const { results } = await env.DB.prepare("SELECT cred_id FROM sync_passkeys").all();
  return jsonResp({
    ok: true,
    challenge_b64u: challenge,
    prf_salt_b64: prfSalt,
    exclude_credentials: (results || []).map((r) => r.cred_id),
  });
}

async function handlePasskeyRegisterVerify(request, env, reqUrl) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const {
    cred_id,
    label,
    spki_b64,
    prf_salt_b64,
    wrapped_secret_b64,
    challenge_b64u,
    client_data_b64,
    authenticator_data_b64,
  } = body || {};
  if (
    !cred_id ||
    !spki_b64 ||
    !prf_salt_b64 ||
    !wrapped_secret_b64 ||
    !challenge_b64u ||
    !client_data_b64 ||
    !authenticator_data_b64
  ) {
    return errorResp("Missing passkey registration fields", 400);
  }

  let clientDataBytes, authDataBytes;
  try {
    clientDataBytes = b64ToBytes(client_data_b64);
    authDataBytes = b64ToBytes(authenticator_data_b64);
  } catch {
    return errorResp("Malformed Base64 in passkey registration", 400);
  }

  let clientData;
  try {
    clientData = JSON.parse(new TextDecoder().decode(clientDataBytes));
  } catch {
    return errorResp("Invalid clientDataJSON", 400);
  }
  if (clientData.type !== "webauthn.create") {
    return errorResp("Invalid WebAuthn registration ceremony type", 400);
  }
  if (reqUrl && clientData.origin !== reqUrl.origin) {
    return errorResp("WebAuthn registration origin mismatch", 400);
  }
  if (String(clientData.challenge || "") !== String(challenge_b64u)) {
    return errorResp("WebAuthn registration challenge mismatch", 400);
  }

  // Verify authenticatorData rpIdHash + UP/UV flags
  if (authDataBytes.length < 37) {
    return errorResp("Invalid authenticatorData length", 400);
  }
  if (reqUrl) {
    const expectedRpHash = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(reqUrl.hostname))
    );
    let rpDiff = 0;
    for (let i = 0; i < 32; i++) rpDiff |= authDataBytes[i] ^ expectedRpHash[i];
    if (rpDiff !== 0) {
      return errorResp("WebAuthn registration RP ID mismatch", 400);
    }
  }
  const regFlags = authDataBytes[32];
  if ((regFlags & 0x01) === 0 || (regFlags & 0x04) === 0) {
    return errorResp("通行密钥注册未通过生物识别用户核验（UP/UV）", 400);
  }

  const validChallenge = await consumeWebAuthnChallenge(env, String(challenge_b64u), "register");
  if (!validChallenge) {
    return errorResp("Passkey registration challenge expired or invalid", 400);
  }

  const expectedPrfSalt = await getOrCreateVaultPrfSalt(env);
  if (!constantTimeEqual(String(prf_salt_b64), expectedPrfSalt)) {
    return errorResp("Passkey PRF salt mismatch", 400);
  }

  // Validate SPKI is a genuine ECDSA P-256 public key before storing
  try {
    const spkiBytes = b64ToBytes(spki_b64);
    await crypto.subtle.importKey("spki", spkiBytes, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  } catch {
    return errorResp("仅支持标准 ECDSA P-256 平台通行密钥（iOS Face ID / Touch ID / Chrome）", 400);
  }

  const now = Date.now();
  const cleanLabel = String(label || "生物识别设备").slice(0, 64);
  try {
    await env.DB.prepare(
      `INSERT INTO sync_passkeys (cred_id, label, public_key_spki_b64, prf_salt_b64, wrapped_secret_b64, sign_count, created_at, last_used_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?6)`
    )
      .bind(String(cred_id), cleanLabel, String(spki_b64), expectedPrfSalt, String(wrapped_secret_b64), now)
      .run();
  } catch {
    return errorResp("该通行密钥已存在，请先撤销旧密钥再重新绑定", 409);
  }

  return jsonResp({ ok: true, cred_id: String(cred_id), label: cleanLabel });
}

async function handlePasskeyAuthOptions(request, env) {
  const locked = await checkAuthLockout(request, env);
  if (locked) return locked;
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, d1_rows_written: 2 });
  if (blocked) return blocked;
  await ensureQuotaTables(env);
  const [pkRes, metaSalt] = await Promise.all([
    env.DB.prepare("SELECT cred_id, prf_salt_b64 FROM sync_passkeys").all(),
    getMeta(env, "passkey_prf_salt_b64"),
  ]);
  const results = pkRes?.results || [];
  if (!results.length) {
    return errorResp("尚未绑定 Face ID / 通行密钥", 404);
  }
  const challenge = await issueWebAuthnChallenge(env, "auth");
  const prfSalt = metaSalt || results[0].prf_salt_b64;
  return jsonResp({
    ok: true,
    challenge_b64u: challenge,
    prf_salt_b64: prfSalt,
    allow_credentials: results.map((r) => r.cred_id),
  });
}

async function handlePasskeyAuthVerify(request, env, reqUrl) {
  const locked = await checkAuthLockout(request, env);
  if (locked) return locked;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const { cred_id, authenticator_data_b64, client_data_b64, signature_b64 } = body || {};
  if (!cred_id || !authenticator_data_b64 || !client_data_b64 || !signature_b64) {
    return errorResp("Missing WebAuthn assertion payload", 400);
  }

  await ensureQuotaTables(env);
  const pk = await env.DB.prepare(
    "SELECT cred_id, public_key_spki_b64, prf_salt_b64, wrapped_secret_b64, sign_count FROM sync_passkeys WHERE cred_id = ?1"
  )
    .bind(String(cred_id))
    .first();
  if (!pk) {
    await recordAuthFailure(request, env);
    return errorResp("该通行密钥已失效或已被撤销，请改用主密码登录", 401);
  }

  let clientDataBytes, authDataBytes, sigDerBytes;
  try {
    clientDataBytes = b64ToBytes(client_data_b64);
    authDataBytes = b64ToBytes(authenticator_data_b64);
    sigDerBytes = b64ToBytes(signature_b64);
  } catch {
    return errorResp("Malformed Base64 in WebAuthn assertion", 400);
  }

  // 1. Verify clientDataJSON (type, origin, one-time challenge)
  let clientData;
  try {
    clientData = JSON.parse(new TextDecoder().decode(clientDataBytes));
  } catch {
    return errorResp("Invalid clientDataJSON", 400);
  }
  if (clientData.type !== "webauthn.get") {
    await recordAuthFailure(request, env);
    return errorResp("Invalid WebAuthn ceremony type", 401);
  }
  if (clientData.origin !== reqUrl.origin) {
    await recordAuthFailure(request, env);
    return errorResp("WebAuthn origin mismatch", 401);
  }
  const okCh = await consumeWebAuthnChallenge(env, String(clientData.challenge || ""), "auth");
  if (!okCh) {
    await recordAuthFailure(request, env);
    return errorResp("验证会话已过期，请重新触发 Face ID", 401);
  }

  // 2. Verify authenticatorData (rpIdHash === SHA-256(hostname), UP + UV flags set)
  if (authDataBytes.length < 37) {
    await recordAuthFailure(request, env);
    return errorResp("Invalid authenticatorData length", 401);
  }
  const expectedRpHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(reqUrl.hostname))
  );
  let rpDiff = 0;
  for (let i = 0; i < 32; i++) rpDiff |= authDataBytes[i] ^ expectedRpHash[i];
  if (rpDiff !== 0) {
    await recordAuthFailure(request, env);
    return errorResp("RP ID mismatch", 401);
  }
  const flags = authDataBytes[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    await recordAuthFailure(request, env);
    return errorResp("未通过生物识别用户核验（UV）", 401);
  }

  // 3. Verify ECDSA P-256 signature over (authenticatorData || SHA-256(clientDataJSON))
  const sigP1363 = derSigToP1363(sigDerBytes);
  if (!sigP1363) {
    await recordAuthFailure(request, env);
    return errorResp("Invalid ECDSA DER signature", 401);
  }
  const clientHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataBytes));
  const signedPayload = new Uint8Array(authDataBytes.length + 32);
  signedPayload.set(authDataBytes, 0);
  signedPayload.set(clientHash, authDataBytes.length);

  let verified = false;
  try {
    const pubKey = await crypto.subtle.importKey(
      "spki",
      b64ToBytes(pk.public_key_spki_b64),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    verified = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pubKey,
      sigP1363,
      signedPayload
    );
  } catch {
    verified = false;
  }
  if (!verified) {
    await recordAuthFailure(request, env);
    return errorResp("通行密钥签名校验失败", 401);
  }

  const newSignCount =
    ((authDataBytes[33] << 24) | (authDataBytes[34] << 16) | (authDataBytes[35] << 8) | authDataBytes[36]) >>> 0;
  const storedSignCount = Number(pk.sign_count || 0);
  if (storedSignCount > 0 && newSignCount > 0 && newSignCount <= storedSignCount) {
    await recordAuthFailure(request, env);
    return errorResp("检测到疑似克隆通行密钥（计数器异常），已拒绝登录", 401);
  }
  await clearAuthFailure(request, env);
  await env.DB.prepare(
    "UPDATE sync_passkeys SET last_used_at = ?1, sign_count = ?2 WHERE cred_id = ?3"
  )
    .bind(Date.now(), Math.max(storedSignCount, newSignCount), pk.cred_id)
    .run();

  const revStr = await getMeta(env, "latest_rev");
  return jsonResp({
    ok: true,
    wrapped_secret_b64: pk.wrapped_secret_b64,
    prf_salt_b64: pk.prf_salt_b64,
    version: API_VERSION,
    has_r2: Boolean(env.ASSETS_BUCKET),
    latest_rev: revStr ? Number(revStr) || 0 : 0,
  });
}

async function handlePostBootstrap(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }

  const existingHash = await getMeta(env, "auth_proof_hash");
  if (existingHash) {
    const auth = await requireAuth(request, env);
    if (!auth.ok) return auth.resp;
  } else {
    const boot = await verifyBootstrapToken(request, env);
    if (!boot.ok) return boot.resp;
  }

  const { auth_proof, kdf, kdf_params, salt_b64, wrapped_dek_b64 } = body || {};
  if (!auth_proof || typeof auth_proof !== "string" || auth_proof.length < 32) {
    return errorResp("Missing or weak auth_proof", 400);
  }
  if (!salt_b64 || !wrapped_dek_b64) {
    return errorResp("Missing salt_b64 or wrapped_dek_b64", 400);
  }
  const kdfName = String(kdf || "pbkdf2-sha256");
  if (kdfName !== "pbkdf2-sha256") {
    return errorResp("Unsupported KDF algorithm", 400);
  }
  const iterations = Number(kdf_params?.iterations ?? MIN_PBKDF2_ITERS);
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERS || iterations > MAX_PBKDF2_ITERS) {
    return errorResp(`Invalid KDF iterations (must be ${MIN_PBKDF2_ITERS}–${MAX_PBKDF2_ITERS})`, 400);
  }
  let saltBytes;
  try {
    saltBytes = b64ToBytes(salt_b64);
  } catch {
    return errorResp("Malformed salt_b64", 400);
  }
  if (saltBytes.length < 16 || saltBytes.length > 64) {
    return errorResp("Invalid salt length (must be 16–64 bytes)", 400);
  }

  const now = Date.now();
  const proofHash = await sha256Hex(auth_proof);
  await ensureQuotaTables(env);
  await setMeta(env, "auth_proof_hash", proofHash);
  const existingRev = await getMeta(env, "latest_rev");
  if (!existingRev) {
    await setMeta(env, "latest_rev", "0");
  }

  await env.DB.prepare(
    `INSERT INTO sync_keyslots_v2 (slot_id, kdf, kdf_params_json, salt_b64, wrapped_dek_b64, created_at, updated_at)
     VALUES ('primary', ?1, ?2, ?3, ?4, ?5, ?5)
     ON CONFLICT(slot_id) DO UPDATE SET
       kdf = excluded.kdf,
       kdf_params_json = excluded.kdf_params_json,
       salt_b64 = excluded.salt_b64,
       wrapped_dek_b64 = excluded.wrapped_dek_b64,
       updated_at = excluded.updated_at`
  )
    .bind(
      kdfName,
      JSON.stringify({ iterations }),
      String(salt_b64),
      String(wrapped_dek_b64),
      now
    )
    .run();

  await recordUsage(env, { worker_requests: 1, d1_rows_read: 4, d1_rows_written: 3 });

  return jsonResp({
    ok: true,
    initialized: true,
    updated_at: now,
  });
}

async function handlePull(request, env, url) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1 });
  if (blocked) return blocked;

  const since = Math.max(0, Number(url.searchParams.get("since") || 0) || 0);
  const revStrPre = await getMeta(env, "latest_rev");
  const latestRevPre = revStrPre ? Number(revStrPre) || 0 : 0;
  if (since > 0 && since >= latestRevPre) {
    // 0-change short-circuit: skip D1 usage write (official Cloudflare Analytics tracks all requests!)
    return jsonResp({
      ok: true,
      latest_rev: latestRevPre,
      next_cursor: since,
      has_more: false,
      records: [],
    });
  }

  const limit = Math.min(
    MAX_PULL_LIMIT,
    Math.max(1, Number(url.searchParams.get("limit") || 200) || 200)
  );
  const entityType = url.searchParams.get("type");
  const excludeParam = url.searchParams.get("exclude") || "";
  const excludeTypes = excludeParam
    .split(",")
    .map((s) => s.trim())
    .filter((s) => ALLOWED_ENTITY_TYPES.has(s));

  let rowsRead = 3;
  let queryRes;
  if (entityType && ALLOWED_ENTITY_TYPES.has(entityType)) {
    queryRes = await env.DB.prepare(
      `SELECT entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64
       FROM sync_records_v2
       WHERE rev > ?1 AND entity_type = ?2
       ORDER BY rev ASC
       LIMIT ?3`
    )
      .bind(since, entityType, limit + 1)
      .all();
  } else if (excludeTypes.length === 1) {
    queryRes = await env.DB.prepare(
      `SELECT entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64
       FROM sync_records_v2
       WHERE rev > ?1 AND entity_type != ?2
       ORDER BY rev ASC
       LIMIT ?3`
    )
      .bind(since, excludeTypes[0], limit + 1)
      .all();
  } else {
    queryRes = await env.DB.prepare(
      `SELECT entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64
       FROM sync_records_v2
       WHERE rev > ?1
       ORDER BY rev ASC
       LIMIT ?2`
    )
      .bind(since, limit + 1)
      .all();
  }

  const results = queryRes.results || [];
  rowsRead += Number(queryRes.meta?.rows_read || results.length + 1);

  // Enforce both item limit AND ~1.4MB byte cap so streaming pages stay crisp over any network
  const records = [];
  let bytesSoFar = 0;
  let hitByteCap = false;
  const maxItems = Math.min(results.length, limit);
  for (let i = 0; i < maxItems; i++) {
    const r = results[i];
    const sz = (r.ciphertext_b64 ? r.ciphertext_b64.length : 0) + 160;
    if (records.length > 0 && bytesSoFar + sz > MAX_PULL_BYTES) {
      hitByteCap = true;
      break;
    }
    records.push(r);
    bytesSoFar += sz;
  }

  const hasMore = hitByteCap || results.length > limit;
  const revStr = await getMeta(env, "latest_rev");
  const latestRev = revStr ? Number(revStr) || 0 : 0;
  const nextCursor = records.length > 0 ? records[records.length - 1].rev : since;

  await recordUsage(env, { worker_requests: 1, d1_rows_read: rowsRead, d1_rows_written: 1 });

  return jsonResp({
    ok: true,
    latest_rev: latestRev,
    next_cursor: nextCursor,
    has_more: hasMore,
    records: records.map((r) => ({
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      rev: r.rev,
      deleted: Boolean(r.deleted),
      updated_at: r.updated_at,
      ciphertext_b64: r.ciphertext_b64,
    })),
  });
}

async function handlePush(request, env, ctx) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }

  const mutations = Array.isArray(body?.mutations) ? body.mutations : [];
  if (mutations.length === 0) {
    const revStr = await getMeta(env, "latest_rev");
    return jsonResp({
      ok: true,
      latest_rev: revStr ? Number(revStr) || 0 : 0,
      applied: [],
      conflicts: [],
    });
  }
  if (mutations.length > MAX_PUSH_BATCH) {
    return errorResp(`Too many mutations in one batch (max ${MAX_PUSH_BATCH})`, 413);
  }

  // Project storage & write rows before committing so we NEVER cross the stop-loss threshold
  let projectedBytes = 0;
  for (const m of mutations) {
    projectedBytes += (typeof m?.ciphertext_b64 === "string" ? m.ciphertext_b64.length : 0) + 160;
  }
  const blocked = await enforceQuotaStopLoss(env, {
    worker_requests: 1,
    d1_rows_written: mutations.length + 2,
    d1_storage_bytes: projectedBytes,
  });
  if (blocked) return blocked;

  const revStr = await getMeta(env, "latest_rev");
  let currentRev = revStr ? Number(revStr) || 0 : 0;

  const applied = [];
  const conflicts = [];
  const now = Date.now();
  let rowsRead = 3;

  // Validate all mutations first, and only query existing rows for non-force optimistic locks
  const validated = [];
  const checkIndices = [];
  const checkStmts = [];

  for (let i = 0; i < mutations.length; i++) {
    const m = mutations[i];
    const entityType = String(m?.entity_type || "");
    const entityId = String(m?.entity_id || "");
    if (!ALLOWED_ENTITY_TYPES.has(entityType) || !entityId || entityId.length > 256) {
      return errorResp(`Invalid entity_type or entity_id: ${entityType}/${entityId}`, 400);
    }
    const baseRev = Number(m?.base_rev ?? -1);
    const force = Boolean(m?.force);
    const deleted = m?.deleted ? 1 : 0;
    const ciphertext = typeof m?.ciphertext_b64 === "string" ? m.ciphertext_b64 : "";
    if (!deleted && !ciphertext) {
      return errorResp(`Missing ciphertext_b64 for ${entityType}/${entityId}`, 400);
    }
    if (ciphertext.length > 980_000) {
      return errorResp(`Single record exceeds Cloudflare D1 1MB row limit (${entityType}/${entityId})`, 413);
    }
    const assetRefs = normalizeAssetRefList(m?.asset_refs);
    const replacedOverflowHash = normalizeAssetHash(m?.replaced_overflow_hash);
    validated.push({
      entityType,
      entityId,
      baseRev,
      force,
      deleted,
      ciphertext,
      updatedAt: Number(m?.updated_at) || now,
      assetRefs,
      replacedOverflowHash,
    });
    if (!force && baseRev >= 0) {
      checkIndices.push(i);
      checkStmts.push(
        env.DB.prepare(
          "SELECT rev, deleted, updated_at, ciphertext_b64 FROM sync_records_v2 WHERE entity_type = ?1 AND entity_id = ?2"
        ).bind(entityType, entityId)
      );
    }
  }

  const existingByIdx = new Map();
  if (checkStmts.length > 0) {
    const checkResults = await env.DB.batch(checkStmts);
    rowsRead += checkStmts.length;
    for (let k = 0; k < checkIndices.length; k++) {
      const firstRow = checkResults[k]?.results?.[0] || null;
      existingByIdx.set(checkIndices[k], firstRow);
    }
  }

  // Build ONE atomic D1 batch for all writes (1 subrequest instead of 100+!)
  const writeStmts = [];
  const appliedRefItems = [];
  for (let i = 0; i < validated.length; i++) {
    const item = validated[i];
    if (!item.force && item.baseRev >= 0) {
      const existing = existingByIdx.get(i);
      const serverRev = existing ? Number(existing.rev) : 0;
      if (serverRev > item.baseRev) {
        conflicts.push({
          entity_type: item.entityType,
          entity_id: item.entityId,
          server_rev: serverRev,
          deleted: Boolean(existing.deleted),
          updated_at: existing.updated_at,
          ciphertext_b64: existing.ciphertext_b64,
        });
        continue;
      }
    }

    currentRev += 1;
    writeStmts.push(
      env.DB.prepare(
        `INSERT INTO sync_records_v2 (entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(entity_type, entity_id) DO UPDATE SET
           rev = excluded.rev,
           deleted = excluded.deleted,
           updated_at = excluded.updated_at,
           ciphertext_b64 = excluded.ciphertext_b64`
      ).bind(item.entityType, item.entityId, currentRev, item.deleted, item.updatedAt, item.ciphertext)
    );

    applied.push({
      entity_type: item.entityType,
      entity_id: item.entityId,
      rev: currentRev,
    });
    if (ASSET_REF_ENTITY_TYPES.has(item.entityType)) {
      appliedRefItems.push(item);
    }
  }

  if (applied.length > 0) {
    writeStmts.push(
      env.DB.prepare(
        "INSERT INTO sync_meta (key, value, updated_at) VALUES ('latest_rev', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
      ).bind(String(currentRev), now)
    );
  }

  if (body?.job_progress && typeof body.job_progress === "object") {
    const jp = body.job_progress;
    const jobJson = JSON.stringify({
      job_id: String(jp.job_id || ""),
      device: String(jp.device || "macOS 桌面端").slice(0, 64),
      state: String(jp.state || "running"),
      phase: String(jp.phase || "push"),
      label: String(jp.label || "").slice(0, 140),
      current: Math.max(0, Number(jp.current) || 0),
      total: Math.max(0, Number(jp.total) || 0),
      pct: Math.max(0, Math.min(100, Math.round(Number(jp.pct) || 0))),
      pulled: Math.max(0, Number(jp.pulled) || 0),
      pushed: Math.max(0, Number(jp.pushed) || 0),
      assets_done: Math.max(0, Number(jp.assets_done) || 0),
      assets_total: Math.max(0, Number(jp.assets_total) || 0),
      updated_at: now,
    });
    writeStmts.push(
      env.DB.prepare(
        "INSERT INTO sync_meta (key, value, updated_at) VALUES ('active_sync_job', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
      ).bind(jobJson, now)
    );
  }

  let rowsWritten = 0;
  if (writeStmts.length > 0) {
    const batchRes = await env.DB.batch(writeStmts);
    for (const r of batchRes || []) {
      rowsWritten += Number(r?.meta?.rows_written || 1);
    }
  }

  let refSyncRes = { rowsRead: 0, rowsWritten: 0, replacedCandidates: [] };
  if (appliedRefItems.length > 0 && env.ASSETS_BUCKET) {
    try {
      refSyncRes = await applyEntityAssetRefsBatch(env, appliedRefItems, now);
    } catch {
      // Non-fatal: ref table can always be backfilled
    }
    const hadUntrackedRefItem = appliedRefItems.some((it) => !it.deleted && !Array.isArray(it.assetRefs));
    if (refSyncRes.rowsWritten > 0 || hadUntrackedRefItem) {
      await env.DB.prepare("DELETE FROM sync_meta WHERE key = 'r2_auto_gc_summary'").run().catch(() => {});
    }
  }
  if (applied.length > 0 && projectedBytes > 0) {
    await bumpCachedD1StorageBytes(env, projectedBytes);
  }

  await recordUsage(env, {
    worker_requests: 1,
    d1_rows_read: rowsRead + refSyncRes.rowsRead,
    d1_rows_written: rowsWritten + refSyncRes.rowsWritten + 1,
  });

  if (applied.length > 0 && env.ASSETS_BUCKET) {
    const bgWork = async () => {
      if (refSyncRes.replacedCandidates.length > 0) {
        try {
          await reclaimReplacedOverflows(env, refSyncRes.replacedCandidates);
        } catch {}
      }
      await maybeRunLazyDailyR2Snapshot(env);
      await maybeRunLazyDailyR2Gc(env);
    };
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(bgWork());
    } else {
      await bgWork();
    }
  }

  return jsonResp({
    ok: true,
    latest_rev: currentRev,
    applied,
    conflicts,
  });
}

// ==================== R2 DAILY ENCRYPTED CLOUD SNAPSHOTS ====================
// Stores 100% zero-knowledge encrypted D1 snapshots in R2 (_snapshots/) as a 30-day rolling
// disaster recovery net (protects users who edit on mobile PWA while desktop is powered off).

function isValidR2SnapshotId(id) {
  return typeof id === "string" && /^snap-[0-9A-Za-z_-]{6,64}$/.test(id);
}

async function loadR2SnapshotIndex(env) {
  if (!env.ASSETS_BUCKET) {
    return { version: 1, last_auto_day: "", snapshots: [] };
  }
  try {
    const obj = await env.ASSETS_BUCKET.get(R2_SNAPSHOT_INDEX_KEY);
    if (!obj) return { version: 1, last_auto_day: "", snapshots: [] };
    const parsed = await obj.json();
    if (parsed && Array.isArray(parsed.snapshots)) {
      return {
        version: 1,
        last_auto_day: String(parsed.last_auto_day || ""),
        snapshots: parsed.snapshots,
      };
    }
  } catch {}
  return { version: 1, last_auto_day: "", snapshots: [] };
}

async function saveR2SnapshotIndex(env, indexObj) {
  const bytes = new TextEncoder().encode(JSON.stringify(indexObj));
  await env.ASSETS_BUCKET.put(R2_SNAPSHOT_INDEX_KEY, bytes, {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
  try {
    const list = Array.isArray(indexObj?.snapshots) ? indexObj.snapshots : [];
    const totalBytes = list.reduce((acc, s) => acc + Number(s?.size_bytes || 0), 0);
    await setMeta(env, "r2_snapshots_summary", JSON.stringify({ count: list.length, bytes: totalBytes }));
  } catch {}
  return bytes.byteLength;
}

async function createR2CloudSnapshot(rawEnv, kind = "auto_daily", note = "") {
  if (!rawEnv?.DB) return { ok: false, error: "D1 database binding (DB) is missing" };
  if (!rawEnv?.ASSETS_BUCKET) {
    return { ok: false, error: "R2 storage is not enabled on this deployment" };
  }
  const env = withActor(rawEnv, DB_ACTORS.SNAPSHOT_CREATE);

  await ensureQuotaTables(env);
  const now = Date.now();
  const dayUtc = utcDayStr(now);

  const [revStr, keyslotRes, recRes] = await Promise.all([
    getMeta(env, "latest_rev"),
    env.DB.prepare(
      "SELECT slot_id, kdf, kdf_params_json, salt_b64, wrapped_dek_b64, created_at, updated_at FROM sync_keyslots_v2 ORDER BY slot_id ASC"
    ).all(),
    env.DB.prepare(
      "SELECT entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64 FROM sync_records_v2 ORDER BY entity_type ASC, entity_id ASC"
    ).all(),
  ]);

  const latestRev = Number(revStr || 0);
  const keyslots = Array.isArray(keyslotRes?.results) ? keyslotRes.results : [];
  const records = Array.isArray(recRes?.results)
    ? recRes.results.map((r) => ({
        entity_type: String(r.entity_type || ""),
        entity_id: String(r.entity_id || ""),
        rev: Number(r.rev || 0),
        deleted: Number(r.deleted || 0) ? 1 : 0,
        updated_at: Number(r.updated_at || 0),
        ciphertext_b64: String(r.ciphertext_b64 || ""),
      }))
    : [];

  if (records.length === 0) {
    return {
      ok: true,
      created: false,
      skipped: true,
      snapshot: null,
      message: "云端尚无同步数据，无需创建快照",
    };
  }

  const counts = {
    note: 0,
    whiteboard: 0,
    bookmark: 0,
    vault: 0,
    other: 0,
    total_active: 0,
    total_rows: records.length,
  };
  let hashMaterial = `racoon-r2-snap-v1|`;
  for (const r of records) {
    hashMaterial += `${r.entity_type}:${r.entity_id}:${r.deleted}:${r.updated_at}:${r.ciphertext_b64.length}:${r.ciphertext_b64.slice(0, 32)}:${r.ciphertext_b64.slice(-16)}|`;
    if (!r.deleted) {
      counts.total_active += 1;
      if (r.entity_type === "note") counts.note += 1;
      else if (r.entity_type === "whiteboard") counts.whiteboard += 1;
      else if (r.entity_type === "bookmark_item") counts.bookmark += 1;
      else if (r.entity_type === "vault_item") counts.vault += 1;
      else counts.other += 1;
    }
  }
  const stateHash = await sha256Hex(hashMaterial);

  const index = await loadR2SnapshotIndex(env);

  // Global content-digest deduplication (same-day and cross-day, auto and manual)
  if (kind !== "pre_restore") {
    const existing = index.snapshots.find((s) => s && s.state_hash === stateHash);
    if (existing) {
      if (kind === "auto_daily") {
        await setMeta(env, "r2_last_snapshot_day", dayUtc);
        await setMeta(env, "r2_last_snapshot_at", String(now));
      }
      // Still trim excess count-capped pre_upgrade (>3) snapshots even when content is unchanged
      const sortedExisting = index.snapshots
        .filter(Boolean)
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
      let preUpSeen = 0;
      const keptExisting = [];
      const dropKeys = [];
      for (const item of sortedExisting) {
        const isPreUp =
          item.kind === "pre_upgrade" ||
          (item.kind === "manual" && typeof item.note === "string" && item.note.startsWith("升级前保护快照"));
        if (isPreUp) {
          preUpSeen += 1;
          if (preUpSeen <= R2_SNAPSHOT_MAX_PRE_UPGRADE) keptExisting.push(item);
          else dropKeys.push(`_snapshots/${item.id}.json`);
        } else {
          keptExisting.push(item);
        }
      }
      if (dropKeys.length > 0) {
        for (const k of dropKeys) {
          try { await env.ASSETS_BUCKET.delete(k); } catch {}
        }
        await saveR2SnapshotIndex(env, {
          version: 1,
          last_auto_day: kind === "auto_daily" ? dayUtc : index.last_auto_day,
          snapshots: keptExisting,
        });
      }
      await recordUsage(env, {
        worker_requests: 1,
        d1_rows_read: records.length + keyslots.length + 2,
        d1_rows_written: kind === "auto_daily" ? 1 : 0,
        r2_class_b: 1,
      });
      return {
        ok: true,
        created: false,
        duplicate: true,
        snapshot: existing,
        message: `云端已有完全相同的快照（${existing.day_utc}），无需重复创建`,
      };
    }
  }

  const randHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const snapId = `snap-${dayUtc.replace(/-/g, "")}-${now}-${randHex}`;
  const objKey = `_snapshots/${snapId}.json`;

  const payload = {
    format_version: 1,
    id: snapId,
    kind,
    note: String(note || ""),
    day_utc: dayUtc,
    created_at: now,
    latest_rev: latestRev,
    state_hash: stateHash,
    counts,
    keyslots,
    records,
  };
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));

  await env.ASSETS_BUCKET.put(objKey, payloadBytes, {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });

  const summary = {
    id: snapId,
    kind,
    note: String(note || ""),
    day_utc: dayUtc,
    created_at: now,
    latest_rev: latestRev,
    state_hash: stateHash,
    record_count: records.length,
    active_count: counts.total_active,
    size_bytes: payloadBytes.byteLength,
    counts,
  };

  let nextList = [summary, ...index.snapshots.filter((s) => s && s.id !== snapId)];
  const toDeleteKeys = [];

  // Same-day auto replacement: keep at most 1 auto_daily snapshot per UTC day
  if (kind === "auto_daily") {
    const kept = [];
    for (const item of nextList) {
      if (item.id !== snapId && item.kind === "auto_daily" && item.day_utc === dayUtc) {
        toDeleteKeys.push(`_snapshots/${item.id}.json`);
      } else {
        kept.push(item);
      }
    }
    nextList = kept;
  }

  // Sort newest-first before applying count-based & rolling retention rules
  nextList.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));

  // Rolling 30-day retention for auto_daily (always keep at least 10 most recent auto_daily),
  // count-based retention for pre_restore (latest 6) and pre_upgrade (latest 3).
  const cutoffMs = now - R2_SNAPSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  let autoSeen = 0;
  let preSeen = 0;
  let preUpgradeSeen = 0;
  const prunedList = [];
  for (const item of nextList) {
    const isPreUpgrade =
      item.kind === "pre_upgrade" ||
      (item.kind === "manual" && typeof item.note === "string" && item.note.startsWith("升级前保护快照"));
    if (item.kind === "auto_daily") {
      autoSeen += 1;
      if (autoSeen <= R2_SNAPSHOT_MIN_AUTO_KEEP || Number(item.created_at || 0) >= cutoffMs) {
        prunedList.push(item);
      } else {
        toDeleteKeys.push(`_snapshots/${item.id}.json`);
      }
    } else if (item.kind === "pre_restore") {
      preSeen += 1;
      if (preSeen <= R2_SNAPSHOT_MAX_PRE_RESTORE) {
        prunedList.push(item);
      } else {
        toDeleteKeys.push(`_snapshots/${item.id}.json`);
      }
    } else if (isPreUpgrade) {
      preUpgradeSeen += 1;
      if (preUpgradeSeen <= R2_SNAPSHOT_MAX_PRE_UPGRADE) {
        prunedList.push(item);
      } else {
        toDeleteKeys.push(`_snapshots/${item.id}.json`);
      }
    } else {
      // User-triggered manual snapshots are never auto-pruned
      prunedList.push(item);
    }
  }

  prunedList.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));

  for (const k of toDeleteKeys) {
    try {
      await env.ASSETS_BUCKET.delete(k);
    } catch {}
  }

  await saveR2SnapshotIndex(env, {
    version: 1,
    last_auto_day: kind === "auto_daily" ? dayUtc : index.last_auto_day,
    snapshots: prunedList,
  });

  if (kind === "auto_daily") {
    await setMeta(env, "r2_last_snapshot_day", dayUtc);
    await setMeta(env, "r2_last_snapshot_at", String(now));
  }

  await recordUsage(env, {
    worker_requests: 1,
    d1_rows_read: records.length + keyslots.length + 2,
    d1_rows_written: kind === "auto_daily" ? 1 : 0,
    r2_class_a: 2 + toDeleteKeys.length,
    r2_class_b: 1,
  });

  return {
    ok: true,
    created: true,
    duplicate: false,
    snapshot: summary,
    message: "已创建云端密文快照",
  };
}

async function maybeRunLazyDailyR2Snapshot(env) {
  try {
    if (!env.DB || !env.ASSETS_BUCKET) return;
    const now = Date.now();
    // Only act as a true fallback if the daily Cron (19:15 UTC / 03:15 UTC+8) missed a run (>26h ago),
    // preventing a second same-local-day auto snapshot from firing right after 00:00 UTC (08:00 UTC+8).
    const lastAt = Number((await getMeta(env, "r2_last_snapshot_at")) || "0") || 0;
    if (lastAt > 0 && now - lastAt < R2_LAZY_SNAPSHOT_INTERVAL_MS) return;
    const today = utcDayStr();
    const lastDay = await getMeta(env, "r2_last_snapshot_day");
    if (lastDay === today) return;
    if (lastAt === 0) {
      const idx = await loadR2SnapshotIndex(env);
      const latestAuto = (idx.snapshots || [])
        .filter((s) => s && s.kind === "auto_daily")
        .reduce((max, s) => Math.max(max, Number(s.created_at || 0)), 0);
      if (latestAuto > 0 && now - latestAuto < R2_LAZY_SNAPSHOT_INTERVAL_MS) {
        await setMeta(env, "r2_last_snapshot_at", String(latestAuto));
        return;
      }
    }
    await createR2CloudSnapshot(env, "auto_daily", "每日自动密文快照");
  } catch {
    // Non-blocking background safeguard
  }
}

async function handleListR2Snapshots(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return jsonResp({
      ok: true,
      r2_enabled: false,
      retention_days: R2_SNAPSHOT_RETENTION_DAYS,
      snapshots: [],
      total_bytes: 0,
    });
  }
  const index = await loadR2SnapshotIndex(env);
  const snapshots = (index.snapshots || [])
    .slice()
    .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
  const totalBytes = snapshots.reduce((acc, s) => acc + Number(s.size_bytes || 0), 0);
  await recordUsage(env, { worker_requests: 1, d1_rows_read: 1, r2_class_b: 1 });
  return jsonResp({
    ok: true,
    r2_enabled: true,
    retention_days: R2_SNAPSHOT_RETENTION_DAYS,
    last_auto_day: index.last_auto_day || "",
    snapshots,
    total_bytes: totalBytes,
  });
}

async function handleCreateR2Snapshot(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("当前云端未开启 R2 存储，无法创建云端快照", 501);
  }
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, r2_class_a: 2 });
  if (blocked) return blocked;

  let body = {};
  try {
    body = await request.json();
  } catch {}
  const note = typeof body?.note === "string" ? body.note.slice(0, 120) : "手动云端快照";
  const reqKind =
    body?.kind === "pre_upgrade" || note.startsWith("升级前保护快照")
      ? "pre_upgrade"
      : "manual";
  const res = await createR2CloudSnapshot(env, reqKind, note);
  if (!res.ok) return errorResp(res.error || "创建云端快照失败", 500);
  return jsonResp(res);
}

async function handleRestoreR2Snapshot(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("当前云端未开启 R2 存储", 501);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const snapId = String(body?.id || "").trim();
  if (!isValidR2SnapshotId(snapId)) {
    return errorResp("无效的云端快照 ID", 400);
  }

  const obj = await env.ASSETS_BUCKET.get(`_snapshots/${snapId}.json`);
  if (!obj) {
    return errorResp("指定的云端快照不存在或已被清理", 404);
  }
  let snap;
  try {
    snap = await obj.json();
  } catch {
    return errorResp("云端快照内容损坏，无法解析", 500);
  }
  if (!snap || !Array.isArray(snap.records)) {
    return errorResp("云端快照格式无效", 500);
  }

  // Always take a pre_restore safety snapshot in R2 before mutating D1
  let safetySnapshotId = null;
  if (body?.create_safety_snapshot !== false) {
    const safetyRes = await createR2CloudSnapshot(
      env,
      "pre_restore",
      `恢复云端快照 ${snapId} 前自动保护`
    );
    if (safetyRes.ok && safetyRes.snapshot) {
      safetySnapshotId = safetyRes.snapshot.id;
    }
  }

  await ensureQuotaTables(env);
  const now = Date.now();
  let currentRev = Number((await getMeta(env, "latest_rev")) || 0);

  // Determine which live D1 rows are absent from the snapshot so we tombstone them cleanly
  // with strictly monotonic rev (never decrementing latest_rev!)
  const liveRes = await env.DB.prepare(
    "SELECT entity_type, entity_id, deleted FROM sync_records_v2"
  ).all();
  const snapKeySet = new Set(
    snap.records.map((r) => `${String(r.entity_type)}:${String(r.entity_id)}`)
  );
  const toTombstone = [];
  for (const row of liveRes?.results || []) {
    const k = `${row.entity_type}:${row.entity_id}`;
    if (!snapKeySet.has(k) && !Number(row.deleted || 0)) {
      toTombstone.push({ entity_type: String(row.entity_type), entity_id: String(row.entity_id) });
    }
  }

  const stmts = [];
  let restoredCount = 0;
  let tombstonedCount = 0;

  for (const r of snap.records) {
    const et = String(r.entity_type || "");
    const eid = String(r.entity_id || "");
    if (!ALLOWED_ENTITY_TYPES.has(et) || !eid) continue;
    currentRev += 1;
    restoredCount += 1;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO sync_records_v2 (entity_type, entity_id, rev, deleted, updated_at, ciphertext_b64)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(entity_type, entity_id) DO UPDATE SET
           rev = excluded.rev,
           deleted = excluded.deleted,
           updated_at = excluded.updated_at,
           ciphertext_b64 = excluded.ciphertext_b64`
      ).bind(
        et,
        eid,
        currentRev,
        Number(r.deleted || 0) ? 1 : 0,
        Number(r.updated_at || now),
        String(r.ciphertext_b64 || "")
      )
    );
  }

  for (const t of toTombstone) {
    currentRev += 1;
    tombstonedCount += 1;
    stmts.push(
      env.DB.prepare(
        `UPDATE sync_records_v2 SET rev = ?1, deleted = 1, updated_at = ?2, ciphertext_b64 = ''
         WHERE entity_type = ?3 AND entity_id = ?4`
      ).bind(currentRev, now, t.entity_type, t.entity_id)
    );
  }

  stmts.push(
    env.DB.prepare(
      "INSERT INTO sync_meta (key, value, updated_at) VALUES ('latest_rev', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).bind(String(currentRev), now)
  );

  // Batch in chunks of 100 to stay safely within D1 batch limits
  const CHUNK = 100;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    await env.DB.batch(stmts.slice(i, i + CHUNK));
  }

  // Pause full cloud auto-GC after snapshot restore until clients backfill restored records' asset_refs
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sync_asset_refs"),
      env.DB.prepare("DELETE FROM sync_asset_ref_entities"),
      env.DB.prepare("DELETE FROM sync_replaced_overflows"),
      env.DB.prepare("DELETE FROM sync_meta WHERE key IN ('quota_storage_summary', 'r2_auto_gc_summary')"),
    ]);
  } catch {}

  await recordUsage(env, {
    worker_requests: 1,
    d1_rows_read: (liveRes?.results || []).length + 2,
    d1_rows_written: stmts.length,
    r2_class_b: 1,
  });

  return jsonResp({
    ok: true,
    snapshot_id: snapId,
    safety_snapshot_id: safetySnapshotId,
    restored_records: restoredCount,
    tombstoned_records: tombstonedCount,
    latest_rev: currentRev,
    message: `已将云端 D1 恢复至快照「${snap.day_utc || snapId}」（恢复 ${restoredCount} 条密文记录，新版本 rev=${currentRev}）`,
  });
}

async function handleDeleteR2Snapshot(request, env, snapId) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("当前云端未开启 R2 存储", 501);
  }
  if (!isValidR2SnapshotId(snapId)) {
    return errorResp("无效的云端快照 ID", 400);
  }
  const index = await loadR2SnapshotIndex(env);
  const next = index.snapshots.filter((s) => s && s.id !== snapId);
  try {
    await env.ASSETS_BUCKET.delete(`_snapshots/${snapId}.json`);
  } catch {}
  await saveR2SnapshotIndex(env, {
    version: 1,
    last_auto_day: index.last_auto_day || "",
    snapshots: next,
  });
  await recordUsage(env, { worker_requests: 1, r2_class_a: 2, r2_class_b: 1 });
  return jsonResp({ ok: true, deleted_id: snapId });
}

async function handleAsset(request, env, hash) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;

  if (!env.ASSETS_BUCKET) {
    return errorResp("R2 storage is not enabled on this deployment", 501);
  }
  if (!/^[a-f0-9]{16,128}$/i.test(hash)) {
    return errorResp("Invalid asset hash", 400);
  }
  const key = `assets/${hash.toLowerCase()}`;

  if (request.method === "HEAD") {
    const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, r2_class_b: 1 });
    if (blocked) return blocked;
    const obj = await env.ASSETS_BUCKET.head(key);
    await recordUsage(env, { worker_requests: 1, d1_rows_read: 2, d1_rows_written: 1, r2_class_b: 1 });
    if (!obj) return new Response(null, { status: 404 });
    return new Response(null, {
      status: 200,
      headers: {
        "Content-Length": String(obj.size),
        "ETag": obj.httpEtag || "",
      },
    });
  }

  if (request.method === "GET") {
    const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, r2_class_b: 1 });
    if (blocked) return blocked;
    const obj = await env.ASSETS_BUCKET.get(key);
    await recordUsage(env, { worker_requests: 1, d1_rows_read: 2, d1_rows_written: 1, r2_class_b: 1 });
    if (!obj) return errorResp("Asset not found", 404);
    return new Response(obj.body, {
      status: 200,
      headers: {
        "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (request.method === "PUT") {
    const contentLen = Number(request.headers.get("Content-Length") || 0);
    if (contentLen > MAX_ASSET_BYTES) {
      return errorResp("Asset exceeds 25MB limit", 413);
    }
    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_ASSET_BYTES) {
      return errorResp("Invalid asset size", 413);
    }

    const blocked = await enforceQuotaStopLoss(env, {
      worker_requests: 1,
      r2_class_a: 1,
      r2_storage_bytes: buf.byteLength,
    });
    if (blocked) return blocked;

    const mime = request.headers.get("X-Original-Mime") || "application/octet-stream";
    await env.ASSETS_BUCKET.put(key, buf, {
      httpMetadata: {
        contentType: "application/octet-stream",
      },
    });

    await ensureQuotaTables(env);
    await env.DB.prepare(
      `INSERT INTO sync_assets_index (hash, size_bytes, mime, created_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(hash) DO UPDATE SET size_bytes = excluded.size_bytes, mime = excluded.mime`
    )
      .bind(hash.toLowerCase(), buf.byteLength, mime, Date.now())
      .run();

    await recordUsage(env, {
      worker_requests: 1,
      d1_rows_read: 2,
      d1_rows_written: 2,
      r2_class_a: 1,
    });
    await bumpCachedR2StorageBytes(env, buf.byteLength);

    return jsonResp({ ok: true, hash: hash.toLowerCase(), size: buf.byteLength });
  }

  return errorResp("Method not allowed", 405);
}

async function handleListAssets(request, env, url) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("R2 storage is not enabled on this deployment", 501);
  }
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, r2_class_a: 1 });
  if (blocked) return blocked;

  const cursor = url.searchParams.get("cursor") || undefined;
  const limitRaw = Number(url.searchParams.get("limit") || 500);
  const limit = Math.max(1, Math.min(1000, Number.isFinite(limitRaw) ? limitRaw : 500));
  const listed = await env.ASSETS_BUCKET.list({
    prefix: "assets/",
    cursor,
    limit,
  });
  const objects = [];
  for (const obj of listed.objects || []) {
    const key = String(obj.key || "");
    if (!key.startsWith("assets/")) continue;
    const sha256 = key.slice("assets/".length).toLowerCase();
    if (!/^[a-f0-9]{16,128}$/.test(sha256)) continue;
    const uploadedMs = obj.uploaded instanceof Date
      ? obj.uploaded.getTime()
      : Number(new Date(obj.uploaded || 0).getTime() || 0);
    objects.push({
      sha256,
      size: Number(obj.size || 0),
      uploaded_ms: uploadedMs,
    });
  }
  await recordUsage(env, { worker_requests: 1, r2_class_a: 1 });
  return jsonResp({
    ok: true,
    objects,
    truncated: Boolean(listed.truncated),
    cursor: listed.truncated ? (listed.cursor || null) : null,
  });
}

async function handleGcAssets(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("R2 storage is not enabled on this deployment", 501);
  }
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1 });
  if (blocked) return blocked;
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const rawHashes = Array.isArray(body?.hashes) ? body.hashes : [];
  if (rawHashes.length > 200) {
    return errorResp("Too many hashes per batch (max 200)", 400);
  }
  const cleanSet = new Set();
  for (const h of rawHashes) {
    const s = String(h || "").trim().toLowerCase();
    if (/^[a-f0-9]{16,128}$/.test(s)) cleanSet.add(s);
  }
  const hashes = Array.from(cleanSet);
  if (hashes.length === 0) {
    return jsonResp({ ok: true, deleted_count: 0, freed_bytes: 0 });
  }

  await ensureQuotaTables(env);
  let freedBytes = 0;
  const keys = [];
  for (const h of hashes) {
    const key = `assets/${h}`;
    keys.push(key);
    try {
      const row = await env.DB.prepare("SELECT size_bytes FROM sync_assets_index WHERE hash = ?1")
        .bind(h)
        .first();
      if (row && Number(row.size_bytes) > 0) {
        freedBytes += Number(row.size_bytes);
      } else {
        const head = await env.ASSETS_BUCKET.head(key);
        if (head && Number(head.size) > 0) freedBytes += Number(head.size);
      }
    } catch {}
  }

  await env.ASSETS_BUCKET.delete(keys);
  for (const h of hashes) {
    try {
      await env.DB.prepare("DELETE FROM sync_assets_index WHERE hash = ?1").bind(h).run();
    } catch {}
  }
  await recordUsage(env, {
    worker_requests: 1,
    d1_rows_read: hashes.length,
    d1_rows_written: hashes.length,
  });
  await bumpCachedR2StorageBytes(env, -freedBytes, -hashes.length);
  return jsonResp({
    ok: true,
    deleted_count: hashes.length,
    freed_bytes: freedBytes,
  });
}

async function handleGetAssetRefStatus(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  await ensureQuotaTables(env);
  const status = await getAssetRefCoverageStatus(env);
  return jsonResp({ ok: true, ...status });
}

async function handleSyncAssetRefs(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("R2 storage is not enabled on this deployment", 501);
  }
  await ensureQuotaTables(env);
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const rawEntries = Array.isArray(body?.entries) ? body.entries : [];
  if (rawEntries.length > 500) {
    return errorResp("Too many entries per batch (max 500)", 400);
  }
  const now = Date.now();
  const normalized = [];
  let totalRefsInBatch = 0;
  for (const e of rawEntries) {
    const entityType = String(e?.entity_type || "");
    const entityId = String(e?.entity_id || "");
    if (!ASSET_REF_ENTITY_TYPES.has(entityType) || !entityId || entityId.length > 256) continue;
    const refs = normalizeAssetRefList(e?.asset_refs) || [];
    totalRefsInBatch += refs.length;
    if (totalRefsInBatch > 20_000) {
      return errorResp("Too many total asset_refs in single batch (max 20000)", 400);
    }
    normalized.push({
      entityType,
      entityId,
      deleted: Boolean(e?.deleted),
      assetRefs: refs,
      replacedOverflowHash: normalizeAssetHash(e?.replaced_overflow_hash),
    });
  }
  const blocked = await enforceQuotaStopLoss(env, {
    worker_requests: 1,
    d1_rows_written: normalized.length * 2 + totalRefsInBatch,
  });
  if (blocked) return blocked;
  const res = await applyEntityAssetRefsBatch(env, normalized, now);
  if (res.replacedCandidates.length > 0) {
    try {
      await reclaimReplacedOverflows(env, res.replacedCandidates);
    } catch {}
  }
  await recordUsage(env, {
    worker_requests: 1,
    d1_rows_read: res.rowsRead + 4,
    d1_rows_written: res.rowsWritten,
  });
  const cov = await getAssetRefCoverageStatus(env);
  await setMeta(
    env,
    "r2_auto_gc_summary",
    JSON.stringify({ ...cov, cached_at: Date.now() })
  ).catch(() => {});
  return jsonResp({
    ok: true,
    processed: normalized.length,
    ...cov,
  });
}

async function handleRunAutoGc(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.ASSETS_BUCKET) {
    return errorResp("R2 storage is not enabled on this deployment", 501);
  }
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const res = await runCloudAutoR2Gc(env, {
    graceMs: body?.grace_ms,
  });
  return jsonResp(res);
}

function encodeCollabControlFrame(frameType, payloadObj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
  const out = new Uint8Array(2 + jsonBytes.length);
  out[0] = COLLAB_PROTOCOL_VERSION;
  out[1] = frameType;
  out.set(jsonBytes, 2);
  return out;
}

function toUint8(val) {
  if (!val) return null;
  if (val instanceof Uint8Array) return val;
  if (val instanceof ArrayBuffer) return new Uint8Array(val);
  if (ArrayBuffer.isView(val)) return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
  return null;
}

async function handleIssueCollabTicket(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth.ok) return auth.resp;
  if (!env.COLLAB_ROOM) {
    return errorResp("实时协同 Durable Object 尚未启用，请重新一键升级部署 Worker", 501);
  }
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1, d1_rows_written: 2 });
  if (blocked) return blocked;
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const roomId = String(body?.room_id || "").trim();
  if (!/^[a-z0-9_-]{1,32}:[a-zA-Z0-9._-]{1,128}$/.test(roomId)) {
    return errorResp("Invalid collab room id", 400);
  }
  await ensureQuotaTables(env);
  const now = Date.now();
  const ticket = randomB64Url(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sync_collab_tickets WHERE expires_at < ?1").bind(now),
    env.DB.prepare(
      "INSERT INTO sync_collab_tickets (ticket, room_id, expires_at) VALUES (?1, ?2, ?3)"
    ).bind(ticket, roomId, now + COLLAB_TICKET_TTL_MS),
  ]);
  return jsonResp({ ok: true, ticket, expires_in_ms: COLLAB_TICKET_TTL_MS });
}

async function requireCollabAuth(request, env, url, roomId) {
  // 1. Preferred browser path: short-lived single-use ticket (?ticket=...) bound to roomId
  const ticket = String(url.searchParams.get("ticket") || "").trim();
  if (ticket) {
    const locked = await checkAuthLockout(request, env);
    if (locked) return { ok: false, resp: locked };
    await ensureQuotaTables(env);
    const now = Date.now();
    const row = await env.DB.prepare(
      "DELETE FROM sync_collab_tickets WHERE ticket = ?1 AND room_id = ?2 AND expires_at >= ?3 RETURNING ticket"
    )
      .bind(ticket, roomId, now)
      .first();
    if (!row || !row.ticket) {
      await recordAuthFailure(request, env);
      return { ok: false, resp: errorResp("Invalid or expired collab ticket", 401) };
    }
    await clearAuthFailure(request, env);
    return { ok: true };
  }

  // 2. Desktop native client path: Authorization: Bearer <auth_proof> header (NEVER URL ?auth=)
  return await requireAuth(request, env, true);
}

async function handleCollabRoomUpgrade(request, env, url, rawRoomId) {
  const decodedRoom = safeDecodeUriParam(rawRoomId);
  if (decodedRoom === null) {
    return errorResp("Malformed collab room id", 400);
  }
  const roomId = decodedRoom.trim();
  if (!/^[a-z0-9_-]{1,32}:[a-zA-Z0-9._-]{1,128}$/.test(roomId)) {
    return errorResp("Invalid collab room id", 400);
  }
  const auth = await requireCollabAuth(request, env, url, roomId);
  if (!auth.ok) return auth.resp;
  if (!env.COLLAB_ROOM) {
    return errorResp("实时协同 Durable Object 尚未启用，请重新一键升级部署 Worker 至 v2.15.0", 501);
  }
  const blocked = await enforceQuotaStopLoss(env, { worker_requests: 1 });
  if (blocked) return blocked;
  const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
  if (upgrade !== "websocket") {
    return errorResp("Expected WebSocket upgrade", 426);
  }
  const rawPeer = String(url.searchParams.get("peer") || "").trim().replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64);
  const peerId = rawPeer || `peer-${randomB64Url(9)}`;
  const stub = env.COLLAB_ROOM.get(env.COLLAB_ROOM.idFromName(roomId));
  const internalUrl = new URL("https://collab-room.internal/ws");
  internalUrl.searchParams.set("room", roomId);
  internalUrl.searchParams.set("peer", peerId);
  // Only forward safe WebSocket handshake headers — strip Authorization / Cookie / X-Bootstrap-Token
  const safeHeaders = new Headers();
  for (const hName of ["Upgrade", "Connection", "Sec-WebSocket-Key", "Sec-WebSocket-Version", "Sec-WebSocket-Protocol"]) {
    const val = request.headers.get(hName);
    if (val) safeHeaders.set(hName, val);
  }
  const forwarded = new Request(internalUrl.toString(), {
    method: "GET",
    headers: safeHeaders,
  });
  return stub.fetch(forwarded);
}

/**
 * Generic Zero-Knowledge Encrypted Collaboration Room (Cloudflare SQLite Durable Object).
 * Module-agnostic: serves Note, Whiteboard, Bookmark, Vault, or any future `<module>:<entity_id>` room.
 * Only inspects the 2-byte frame header; never sees plaintext content or awareness data.
 */
export class CollabRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sqlReady = false;
  }

  ensureSql() {
    if (this.sqlReady) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS collab_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        snapshot BLOB,
        snapshot_seq INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS collab_updates (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        payload BLOB NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
    this.sqlReady = true;
  }

  broadcast(senderWs, frameBytes) {
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      if (ws === senderWs) continue;
      try {
        ws.send(frameBytes);
      } catch {
        try { ws.close(1011, "send failed"); } catch {}
      }
    }
  }

  async fetch(request) {
    const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
    if (upgrade !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    this.ensureSql();
    if (this.ctx.getWebSockets().length >= COLLAB_MAX_SOCKETS) {
      return new Response("Too many concurrent sockets in collab room", { status: 429 });
    }
    const u = new URL(request.url);
    const roomId = u.searchParams.get("room") || "";
    const peerId = u.searchParams.get("peer") || `peer-${Date.now()}`;

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Cloudflare Hibernation API: zero idle GB-second cost while sockets wait for messages
    this.ctx.acceptWebSocket(server, [peerId]);

    // Load latest encrypted snapshot + tail encrypted updates bounded safely under 1 MiB WS frame limit
    let snapshotB64 = null;
    let latestSeq = 0;
    const updatesB64 = [];
    let helloBudget = COLLAB_MAX_HELLO_BYTES;
    try {
      const stateRows = this.ctx.storage.sql
        .exec("SELECT snapshot, snapshot_seq FROM collab_state WHERE id = 1")
        .toArray();
      if (stateRows.length > 0) {
        const snapBytes = toUint8(stateRows[0].snapshot);
        if (snapBytes && snapBytes.byteLength >= COLLAB_MIN_ENCRYPTED_FRAME_BYTES) {
          const b64 = bytesToB64(snapBytes);
          if (b64.length <= helloBudget) {
            snapshotB64 = b64;
            helloBudget -= b64.length;
          }
        }
        latestSeq = Number(stateRows[0].snapshot_seq || 0);
      }
      const updRows = this.ctx.storage.sql
        .exec("SELECT seq, payload FROM collab_updates ORDER BY seq DESC LIMIT 500")
        .toArray();
      const selected = [];
      for (const r of updRows) {
        const s = Number(r.seq || 0);
        if (s > latestSeq) latestSeq = s;
        const b = toUint8(r.payload);
        if (!b || b.byteLength < COLLAB_MIN_ENCRYPTED_FRAME_BYTES) continue;
        const b64Len = Math.ceil(b.byteLength / 3) * 4 + 4;
        if (b64Len > helloBudget) break;
        helloBudget -= b64Len;
        selected.push(bytesToB64(b));
      }
      selected.reverse();
      updatesB64.push(...selected);
    } catch {}

    const peerCount = this.ctx.getWebSockets().length;
    const helloFrame = encodeCollabControlFrame(COLLAB_FRAME_SERVER_HELLO, {
      type: "hello",
      room_id: roomId,
      peer_id: peerId,
      peer_count: peerCount,
      latest_seq: latestSeq,
      snapshot_b64: snapshotB64,
      updates_b64: updatesB64,
    });
    try {
      server.send(helloFrame);
    } catch {}

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const bytes = toUint8(message);
    if (!bytes || bytes.byteLength < 2 || bytes.byteLength > COLLAB_MAX_FRAME_BYTES) {
      return;
    }
    if (bytes[0] !== COLLAB_PROTOCOL_VERSION) {
      return;
    }
    const frameType = bytes[1];

    if (frameType === COLLAB_FRAME_AWARENESS || frameType === COLLAB_FRAME_SYNC_REQ) {
      // Pure ephemeral broadcast — 0 SQLite writes!
      this.broadcast(ws, bytes);
      return;
    }

    this.ensureSql();
    const now = Date.now();

    if (frameType === COLLAB_FRAME_DOC_UPDATE) {
      if (bytes.byteLength < COLLAB_MIN_ENCRYPTED_FRAME_BYTES) return;
      let seq = 0;
      try {
        this.ctx.storage.sql.exec(
          "INSERT INTO collab_updates (payload, created_at) VALUES (?, ?)",
          bytes,
          now
        );
        const idRows = this.ctx.storage.sql.exec("SELECT last_insert_rowid() AS seq").toArray();
        seq = Number(idRows[0]?.seq || 0);
        // Safety cap if clients haven't compacted recently
        const cntRows = this.ctx.storage.sql.exec("SELECT COUNT(*) AS cnt FROM collab_updates").toArray();
        if (Number(cntRows[0]?.cnt || 0) > COLLAB_MAX_LOG_ROWS) {
          this.ctx.storage.sql.exec(
            "DELETE FROM collab_updates WHERE seq NOT IN (SELECT seq FROM collab_updates ORDER BY seq DESC LIMIT ?)",
            COLLAB_MAX_LOG_ROWS
          );
        }
      } catch {}

      this.broadcast(ws, bytes);
      try {
        ws.send(encodeCollabControlFrame(COLLAB_FRAME_SERVER_ACK, {
          type: "ack",
          seq,
          peer_count: this.ctx.getWebSockets().length,
        }));
      } catch {}
      return;
    }

    if (frameType === COLLAB_FRAME_DOC_SNAPSHOT) {
      // Reject tiny/corrupted frames that could wipe valid history
      if (bytes.byteLength < COLLAB_MIN_ENCRYPTED_FRAME_BYTES) return;
      let latestSeq = 0;
      try {
        const maxRows = this.ctx.storage.sql.exec("SELECT COALESCE(MAX(seq), 0) AS m FROM collab_updates").toArray();
        const stRows = this.ctx.storage.sql.exec("SELECT snapshot_seq FROM collab_state WHERE id = 1").toArray();
        latestSeq = Math.max(Number(maxRows[0]?.m || 0), Number(stRows[0]?.snapshot_seq || 0));
        this.ctx.storage.sql.exec(
          `INSERT INTO collab_state (id, snapshot, snapshot_seq, updated_at)
           VALUES (1, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             snapshot = excluded.snapshot,
             snapshot_seq = excluded.snapshot_seq,
             updated_at = excluded.updated_at`,
          bytes,
          latestSeq,
          now
        );
        // Preserve concurrent updates from the last 5 seconds so fast multi-peer edits aren't lost during compaction
        const safeCutoff = now - 5000;
        if (latestSeq > 0) {
          this.ctx.storage.sql.exec(
            "DELETE FROM collab_updates WHERE seq <= ? AND created_at < ?",
            latestSeq,
            safeCutoff
          );
        }
      } catch {}

      this.broadcast(ws, bytes);
      try {
        ws.send(encodeCollabControlFrame(COLLAB_FRAME_SERVER_ACK, {
          type: "ack",
          seq: latestSeq,
          compacted: true,
          peer_count: this.ctx.getWebSockets().length,
        }));
      } catch {}
    }
  }

  async webSocketClose(ws) {
    this.notifyPeerLeft(ws);
  }

  async webSocketError(ws) {
    this.notifyPeerLeft(ws);
  }

  notifyPeerLeft(ws) {
    let peerId = "";
    try {
      const tags = this.ctx.getTags(ws);
      peerId = (tags && tags[0]) || "";
    } catch {}
    const remaining = Math.max(0, this.ctx.getWebSockets().filter((s) => s !== ws).length);
    const frame = encodeCollabControlFrame(COLLAB_FRAME_SERVER_PEER_LEFT, {
      type: "peer_left",
      peer_id: peerId,
      peer_count: remaining,
    });
    this.broadcast(ws, frame);
  }
}

// ==================== AI NEWS BRIEFING MODULE (ISOLATED NEWS_DB + _news/ R2) ====================
const NEWS_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const NEWS_ONBOARD_TTL_MS = 15 * 60 * 1000;
const NEWS_ONBOARD_GRACE_MS = 60 * 1000;
const NEWS_MAX_PUSH_BATCH = 10;
const NEWS_MAX_TITLE_CHARS = 120;
const NEWS_MAX_DESC_CHARS = 240;
const NEWS_MAX_CONTENT_BYTES = 64 * 1024;
const NEWS_MAX_MEDIA_R2_BYTES = 2 * 1024 * 1024;
const NEWS_MAX_MEDIA_D1_BYTES = 300 * 1024;
const NEWS_AGENT_HOURLY_PUSH_LIMIT = 30;
const NEWS_AGENT_DAILY_PUSH_LIMIT = 100;
const NEWS_AGENT_HOURLY_MEDIA_LIMIT = 30;
const NEWS_AGENT_HOURLY_REPORT_LIMIT = 5;
const NEWS_RECENT_CONTEXT_LIMIT = 150;
const NEWS_CHANGE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const NEWS_REPEAT_REPORT_THRESHOLD = 3;

const NEWS_PREVIEW_BOT_RE =
  /(Slackbot|TelegramBot|Twitterbot|facebookexternalhit|Discordbot|WhatsApp|LinkedInBot|MicroMessenger|WeChat|DingTalk|Lark|Feishu|Applebot|Google-InspectionTool|Bytespider)/i;

const initializedNewsDbs = new WeakSet();

function getRawNewsDb(env) {
  return env?.__rawNewsDb || env?.NEWS_DB?.__rawDb || env?.NEWS_DB || null;
}

function newsRandomHex(byteLen = 24) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeJsonParseArray(raw) {
  if (!raw || typeof raw !== "string") return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function sanitizeNewsTagList(arr, maxItems = 50, maxLen = 40) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const clean = item.trim().replace(/\s+/g, " ").slice(0, maxLen);
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeNewsUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    u.hash = "";
    const dropParams = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "spm", "ref", "from", "share_token"];
    for (const p of dropParams) u.searchParams.delete(p);
    u.hostname = u.hostname.toLowerCase();
    let s = u.toString();
    if (s.endsWith("/") && u.pathname.length > 1) s = s.slice(0, -1);
    return s.slice(0, 1024);
  } catch {
    return "";
  }
}

function normalizeNewsTitleForDedupe(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .slice(0, 120);
}

function detectImageMagic(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { mime: "image/gif", ext: "gif" };
  }
  return null;
}

function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensureNewsTables(rawEnv) {
  const rawDb = getRawNewsDb(rawEnv);
  if (!rawDb || initializedNewsDbs.has(rawDb)) return;
  const env = withActor(rawEnv, DB_ACTORS.SCHEMA_INIT);
  await env.NEWS_DB.batch([
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version INTEGER NOT NULL DEFAULT 1,
        interests_json TEXT NOT NULL DEFAULT '[]',
        dislikes_json TEXT NOT NULL DEFAULT '[]',
        style_note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL DEFAULT 0
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_profile_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_version INTEGER NOT NULL,
        to_version INTEGER NOT NULL,
        added_json TEXT NOT NULL DEFAULT '[]',
        removed_json TEXT NOT NULL DEFAULT '[]',
        dislikes_added_json TEXT NOT NULL DEFAULT '[]',
        dislikes_removed_json TEXT NOT NULL DEFAULT '[]',
        note_changed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_changes_ver ON news_profile_changes (to_version)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_changes_at ON news_profile_changes (created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        key_prefix TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        revoked INTEGER NOT NULL DEFAULT 0,
        last_seen_profile_version INTEGER NOT NULL DEFAULT 0,
        push_count INTEGER NOT NULL DEFAULT 0,
        consecutive_errors INTEGER NOT NULL DEFAULT 0,
        last_error_code TEXT NOT NULL DEFAULT '',
        last_error_at INTEGER NOT NULL DEFAULT 0,
        last_push_at INTEGER NOT NULL DEFAULT 0,
        last_context_at INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_onboard_tokens (
        token_hash TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        push_key_plain TEXT NOT NULL DEFAULT '',
        consumed_at INTEGER NOT NULL DEFAULT 0,
        first_ip TEXT NOT NULL DEFAULT '',
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_onboard_exp ON news_onboard_tokens (expires_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_items (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        desc TEXT NOT NULL,
        content_md TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        url_hash TEXT NOT NULL DEFAULT '',
        title_hash TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        cover_url TEXT NOT NULL DEFAULT '',
        cover_media_id TEXT NOT NULL DEFAULT '',
        cover_ai INTEGER NOT NULL DEFAULT 0,
        published_at INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_items_exp ON news_items (expires_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_items_url ON news_items (url_hash, expires_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_items_title ON news_items (title_hash, expires_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_items_agent_time ON news_items (agent_id, created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_media (
        media_id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        mime TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage TEXT NOT NULL,
        r2_key TEXT NOT NULL DEFAULT '',
        data_b64 TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_media_exp ON news_media (expires_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_media_agent_time ON news_media (agent_id, created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_feedback (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        reason TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_feedback_at ON news_feedback (created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_agent_errors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL DEFAULT '',
        endpoint TEXT NOT NULL,
        code TEXT NOT NULL,
        field TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_errors_agent_time ON news_agent_errors (agent_id, created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE TABLE IF NOT EXISTS news_agent_reports (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL DEFAULT '',
        level TEXT NOT NULL DEFAULT 'warn',
        code TEXT NOT NULL DEFAULT 'GENERAL',
        summary TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        resolved INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_reports_agent_time ON news_agent_reports (agent_id, created_at)`
    ),
    env.NEWS_DB.prepare(
      `CREATE INDEX IF NOT EXISTS idx_news_reports_exp ON news_agent_reports (expires_at)`
    ),
  ]);
  initializedNewsDbs.add(rawDb);
}

async function getOrInitNewsProfile(env) {
  const row = await env.NEWS_DB.prepare(
    "SELECT version, interests_json, dislikes_json, style_note, updated_at FROM news_profile WHERE id = 1 LIMIT 1"
  ).first();
  if (row) {
    return {
      version: Number(row.version || 1),
      interests: safeJsonParseArray(row.interests_json),
      dislikes: safeJsonParseArray(row.dislikes_json),
      note: String(row.style_note || ""),
      updated_at: Number(row.updated_at || 0),
    };
  }
  const now = Date.now();
  await env.NEWS_DB.prepare(
    "INSERT OR IGNORE INTO news_profile (id, version, interests_json, dislikes_json, style_note, updated_at) VALUES (1, 1, '[]', '[]', '', ?1)"
  ).bind(now).run();
  return { version: 1, interests: [], dislikes: [], note: "", updated_at: now };
}

async function requireNewsClientAuth(request, env) {
  const bearer = extractBearer(request);
  const standaloneKey = String(env.NEWS_CLIENT_KEY || "").trim();
  if (standaloneKey && bearer && constantTimeEqual(standaloneKey, bearer)) {
    return { ok: true };
  }
  if (!env.DB) {
    return { ok: false, resp: errorResp("News client authentication requires Cloud Sync DB or NEWS_CLIENT_KEY", 401) };
  }
  return await requireAuth(request, env);
}

async function requireNewsAgentAuth(request, env) {
  const bearer = extractBearer(request) || String(request.headers.get("X-News-Key") || "").trim();
  if (!bearer) {
    return {
      ok: false,
      resp: jsonResp(
        {
          ok: false,
          error: {
            code: "MISSING_API_KEY",
            field: "Authorization",
            message: "Missing agent Push Key.",
            hint: "Send header 'Authorization: Bearer <push_key>' (or 'X-News-Key: <push_key>').",
            repeat_count: 0,
            should_report: false,
          },
        },
        401
      ),
    };
  }
  const keyHash = await sha256Hex(bearer);
  const agent = await env.NEWS_DB.prepare(
    "SELECT id, name, key_prefix, enabled, revoked, last_seen_profile_version, push_count, consecutive_errors FROM news_agents WHERE key_hash = ?1 LIMIT 1"
  ).bind(keyHash).first();
  if (!agent) {
    return {
      ok: false,
      resp: jsonResp(
        {
          ok: false,
          error: {
            code: "INVALID_API_KEY",
            field: "Authorization",
            message: "Push Key is invalid or does not exist.",
            hint: "Check the Push Key from your onboarding README or ask the user to issue a new onboarding link in Racoon.",
            repeat_count: 0,
            should_report: false,
          },
        },
        401
      ),
    };
  }
  if (Number(agent.revoked) === 1 || Number(agent.enabled) === 0) {
    return {
      ok: false,
      resp: jsonResp(
        {
          ok: false,
          error: {
            code: "AGENT_REVOKED",
            field: "Authorization",
            message: `Agent '${agent.name}' has been revoked or disabled by the user.`,
            hint: "Stop this scheduled task and ask the user if they want to re-authorize a new Push Key.",
            repeat_count: Number(agent.consecutive_errors || 0),
            should_report: false,
          },
        },
        403
      ),
    };
  }
  return { ok: true, agent };
}

async function recordAndBuildNewsAgentError(env, agent, endpoint, status, code, field, message, hint) {
  const now = Date.now();
  const nextCount = Number(agent.consecutive_errors || 0) + 1;
  try {
    await env.NEWS_DB.batch([
      env.NEWS_DB.prepare(
        `INSERT INTO news_agent_errors (agent_id, agent_name, endpoint, code, field, message, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      ).bind(agent.id, agent.name, endpoint, code, field || "", String(message || "").slice(0, 500), now),
      env.NEWS_DB.prepare(
        `UPDATE news_agents SET consecutive_errors = ?1, last_error_code = ?2, last_error_at = ?3 WHERE id = ?4`
      ).bind(nextCount, code, now, agent.id),
    ]);
  } catch {}
  const shouldReport = nextCount >= NEWS_REPEAT_REPORT_THRESHOLD;
  const finalHint = shouldReport
    ? `${hint} You have failed ${nextCount} times in a row — stop retrying and call POST /api/news/agent/report to notify the user.`
    : hint;
  return jsonResp(
    {
      ok: false,
      error: {
        code,
        field: field || null,
        message,
        hint: finalHint,
        repeat_count: nextCount,
        should_report: shouldReport,
        report_endpoint: "/api/news/agent/report",
      },
    },
    status
  );
}

const NEWS_MIN_SUBSTANTIVE_CHARS = 900;
const NEWS_MIN_BODY_SECTIONS = 2;

const NEWS_EDITORIAL_GUIDE = Object.freeze({
  version: 5,
  mode: "comprehensive_high_fidelity_edition",
  language: "zh-CN",
  max_content_bytes: NEWS_MAX_CONTENT_BYTES,
  quality_gate: {
    min_substantive_chars: NEWS_MIN_SUBSTANTIVE_CHARS,
    min_body_sections: NEWS_MIN_BODY_SECTIONS,
    brief_escape_field: "is_brief",
    enforcement: "POST /api/news/agent/push 会对正文实质字数（不含文末参考信源与 URL）和正文 ## 分节数做服务端校验，不达标会返回 422 CONTENT_TOO_SHALLOW 要求补全；仅当原文自身确实是极简短公告时才允许传 is_brief: true 放行。",
  },
  precedence: "profile.note > disliked_samples > editorial_guide",
  editorial_role:
    "忠实、详尽、克制的报社深度编译与编辑（不做敷衍摘要机，也不做爱说教的评论员）。目标是让读者在详情页里就能一次读透原文的全部实质信息，而不必被迫跳回原网页补课。",
  field_roles: {
    title: "18–32 字新闻主标，直给核心事实或主题，禁止标题党或空泛概括。",
    desc: "60–100 字精炼导语（严控 ≤100 字以防首页两行截断），只概括「核心事件/主题 + 为什么值得读」，把详尽内容留给正文。",
    content:
      "不缩水的详尽编译正文（Markdown，接口上限 64 KB，不设人为字数上限，服务端要求常规稿件实质内容 ≥900 字且至少包含 2 个正文 ## 小节）。严禁以 # 一级标题重复 title，严禁首段复述 desc；原文是更新日志、技术文档、深度报道、长文或专访时，必须先完整读完原网页再按原文脉络详尽展开（1,500–6,000+ 字完全欢迎），绝不为了省事或靠搜索片段拼成几百字短稿。",
  },
  source_handling: {
    official_docs_and_announcements:
      "官方公告、开发者文档、Changelog / Deprecations、开源发布、论文、财报、政策文件：属于公开事实与技术规范，必须完整读取原文页面后用清晰中文高完整度保留全部核心章节：工作机制与完整调用流程、参数/型号/替代对照表、关键 API/JSON/代码示例、兼容范围、定价或配额、错误处理与迁移注意事项、以及边界限制与例外规则，不做无谓删减。",
    editorial_and_media_articles:
      "商业媒体报道、人物专访、专栏长文：严禁逐段照搬原文或绕过付费墙抓取付费全文（付费稿仅基于公开可见部分梳理并注明）；但请先完整通读原文，再逐节详尽还原完整事实链、具体案例、时间线、数据与论据，并按适当引用原则保留 2–5 处最具代表性的当事人原话或核心观点（> 引用块，注明说话人与出处），切忌把 5000 字长文压成 500 字梗概。",
  },
  principles: [
    "先完整读原网页再动笔：禁止仅凭搜索引擎返回的两三段摘要拼稿；若目标页面被封锁无法读到完整正文，应换一个能完整读取的一手/权威来源，或调用 /report 汇报。",
    "逐篇写透、逐篇推送：每次任务宁可精选 1–3 篇真正写透并逐条调用 /push，避免在单次输出里硬塞多篇互相挤压篇幅。",
    "信息零缩水优先：凡是原文中有实质价值的清单、对比、规则、协议/接口示例、时间线、案例、反面意见或边界限制，都应尽量完整保留。",
    "克制去 AI 味：除非原文自身在讨论影响或展望，否则不要硬加「背景与实际影响」「短期/中期建议」等 AI 腔点评；小标题顺着原文逻辑自然拟定，不套千篇一律的固定八股小标题。",
    "一手溯源：遇到二手周报或聚合转述时，尽量顺手查证并补齐一手原始出处；文末用可点击 Markdown 链接列表列出全部参考信源并标明（一手原文 / 媒体报道）。",
  ],
  avoid: [
    "严禁只靠搜索摘要拼凑几百字无分节短稿（会被服务端 422 CONTENT_TOO_SHALLOW 拒收）",
    "严禁为了控制篇幅而把技术文档/更新日志里的协议示例、代码块、完整清单、限制与注意事项删掉",
    "严禁逐段照搬商业媒体原文或绕过付费墙搬运付费全文",
    "严禁在 content 首行重复 # title，或首段复述 desc，或把 desc 写超 100 字导致截断",
    "严禁套用千篇一律的八股小标题或硬凑无意义表格",
    "严禁出现重复标点（如：：）或未清理的 HTML/抓取残留",
    "严禁把网页小图标、黑底代码/终端截屏、模糊二维码填进 cover_url（无高质量横图时留空，或用 AI 生成横版报纸编辑插画）",
  ],
});

function buildNewsOnboardingMarkdown(origin, agentName, pushKey) {
  const base = origin.replace(/\/+$/, "");
  return `# Racoon AI 新闻简报 · Agent 接入说明书

> 推送源名称：**${agentName}**
> 本链接为一次性阅后即焚文档，请妥善将下方 **Push Key** 与 **接口地址** 保存到你的定时任务配置中。

## 1. 认证凭据（仅本次展示）

- **Base URL**: \`${base}\`
- **Push Key**: \`${pushKey}\`
- **认证头**: \`Authorization: Bearer ${pushKey}\`

---

## 2. 核心定时任务铁律（务必遵守）

1. **严禁把用户当前兴趣标签硬编码进定时任务！** 用户的兴趣会随时增删变化。每次定时执行必须先调用 \`GET /api/news/agent/context\` 获取最新画像与 \`editorial_guide\`。
2. **敏锐响应兴趣变化与反馈**：重点检查返回体中的 \`changes\` 与 \`disliked_samples\`：
   - \`changes.added\`：用户刚新增的兴趣 → **优先搜索并补齐近期重要动态**；
   - \`changes.removed\` 与 \`profile.dislikes\`：用户已取消或明确讨厌的主题 → **立即停止采集**；
   - \`disliked_samples\`：用户最近在桌面点掉的“不感兴趣 / 反馈”样本 → **主动避开同类题材、水文风格、过度精简或 AI 腔套话**。
   - **规则优先级**：\`profile.note\`（用户自定义偏好） > \`disliked_samples\` > \`editorial_guide\`。
3. **跨 AI 防重**：采集与筛选前先对照 \`recent\`（近 7 天所有 AI 已推送的文章列表）。不仅比对 \`url\`，也要按**同一新闻事件语义去重**，不要把同一件事换个标题重复推送。
4. **不缩水的高保真详尽编译规范（同样随 \`/context\` 的 \`editorial_guide\` 实时下发，通吃任意题材）**：
   - **目标与篇幅（服务端硬校验）**：先完整读取原网页再动笔（禁止仅靠搜索片段拼稿），逐篇写透、逐篇调用 \`/push\`。接口支持最高 **64 KB**，**服务端会对常规稿件校验实质正文 ≥ 900 字且至少包含 2 个正文 \`##\` 小节**（不含文末参考链接），过短或无分节会返回 \`422 CONTENT_TOO_SHALLOW\` 要求补全；只有当原文自身确实是极简短公告时才允许传 \`"is_brief": true\` 放行。原文是技术文档、更新日志、深度报道或长文时，请完整展开（1,500–6,000+ 字完全欢迎），绝不删减协议示例、代码块、清单、时间线、案例或边界限制。
   - **分信源把握合规尺度**：
     - **官方公告 / 开发者文档 / Changelog / 开源发布 / 论文 / 财报 / 政策文件**：属于公开事实与技术规范，用清晰中文高完整度保留全部重要条目、完整时间表、对照表、接口字段与迁移注意事项，不做无谓删减；
     - **商业媒体报道 / 专访 / 专栏长文**：严禁逐段照搬原文或绕过付费墙搬运付费全文（付费稿仅基于公开可见信息梳理并注明）；但应逐节详尽还原完整事实链、案例、数据与论据，并按适当引用原则保留 **2–5 处**当事人原话或核心观点（\`>\` 引用块注明说话人与出处）。
   - **三段分工与去 AI 味**：\`title\`（18–32 字直给核心）→ \`desc\`（**60–100 字精炼导语**，防首页两行截断）→ \`content\`（**严禁以 \`# 标题\` 开头，严禁首段复述 \`desc\`**）。小标题随原文逻辑自然拟定，不套固定八股小标题、不硬凑表格、不硬加原文没有的 AI 腔点评；遇到二手周报尽量补查一手链接，文末用可点击 Markdown 链接列出参考信源并注明（一手原文 / 媒体报道），避免 \`：：\` 等毛刺。
5. **封面图策略**：
   - 优先使用原文真实清晰横图（官方主视觉/高质量编辑图），填入 \`cover_url\`（\`cover_ai: false\`）；**严禁拿网站小图标、黑底文字/终端截屏或低清二维码凑数**；
   - 如果原文无合适配图且你具备生图能力，请生成一张**横版报纸/编辑插画风格配图（16:9 或 4:3，建议压缩为 WebP/JPEG）**，先调用 \`POST /api/news/agent/media\` 上传拿到 \`media_id\`，再填入 \`cover_media_id\` 并设置 \`cover_ai: true\`；
   - 若无合适配图也无生图能力，留空即可，**严禁编造虚假图片 URL**。
6. **容错与故障汇报**：推送报错时请按响应的 \`error.hint\` 修正字段后重试；若连续失败（\`should_report: true\`）或遇到外部站点封锁/无新内容等异常，请停止重试并调用 \`POST /api/news/agent/report\` 向用户汇报原因。

---

## 3. 接口清单（仅 4 个极简接口）

### (1) 拉取上下文：最新兴趣 + 兴趣变化 + 精编规范 + 近 7 天防重列表
\`GET ${base}/api/news/agent/context\`
Header: \`Authorization: Bearer ${pushKey}\`

返回示例：
\`\`\`json
{
  "ok": true,
  "profile": { "version": 5, "interests": ["AI Agent", "胶片摄影"], "dislikes": ["炒币"], "note": "偏重一手信息" },
  "changes": { "changed": true, "added": ["胶片摄影"], "removed": ["Web3"], "dislikes_added": ["炒币"], "summary": "..." },
  "editorial_guide": { "version": 5, "mode": "comprehensive_high_fidelity_edition", "quality_gate": { "min_substantive_chars": 900, "min_body_sections": 2 }, "source_handling": { "...": "..." } },
  "disliked_samples": [{ "title": "...", "tags": ["AI"], "reason": "太简略，缺少原文细节" }],
  "recent": [{ "title": "...", "desc": "...", "url": "https://...", "tags": ["AI"], "at": "2026-12-10T08:00:00Z" }]
}
\`\`\`

### (2) 可选：上传 AI 生成的封面图
\`POST ${base}/api/news/agent/media\`
Headers:
- \`Authorization: Bearer ${pushKey}\`
- \`Content-Type: image/webp\`（支持 \`image/webp\`、\`image/jpeg\`、\`image/png\`，单张 ≤ 2 MB）

Body: 图片原始二进制内容。返回 \`{ "ok": true, "media_id": "nm_xxx" }\`。

### (3) 投递新闻（支持单条对象或 \`{ "items": [...] }\` 批量，最多 10 条）
\`POST ${base}/api/news/agent/push\`
Headers:
- \`Authorization: Bearer ${pushKey}\`
- \`Content-Type: application/json\`

**必填仅 3 个字段**（\`title\`、\`desc\`、\`content\`），其余均可选：
\`\`\`json
{
  "title": "标题（必填，建议 18–32 字，≤120字）",
  "desc": "精炼导语（必填，建议 60–100 字，只讲核心事件/主题与为何值得读，≤240字）",
  "content": "详尽高保真编译 Markdown 正文（必填，≤64KB；常规稿件实质内容须 ≥900 字且至少含 2 个正文 ## 小节；严禁以 # 标题开头或首段复述 desc，尽量完整保留原文各节实质细节、表格/代码示例、规则与 2–5 处 > 原话引用，请勿嵌入原始 script/HTML）",
  "is_brief": false,
  "url": "https://原文链接（强烈建议，用于去重与一键回源）",
  "source": "来源媒体名",
  "tags": ["AI Agent"],
  "cover_url": "https://原文高质量横版配图（可选，勿用小图标或黑底截屏）",
  "cover_media_id": "nm_xxx（可选，AI 生图上传返回的 ID）",
  "cover_ai": false,
  "published_at": "2026-12-11T08:00:00Z"
}
\`\`\`
限流：每小时 ≤ 30 条，每天 ≤ 100 条；所有条目云端保留 7 天。

### (4) 多轮出错或采集受阻时向用户汇报
\`POST ${base}/api/news/agent/report\`
Headers:
- \`Authorization: Bearer ${pushKey}\`
- \`Content-Type: application/json\`

\`\`\`json
{
  "level": "warn",
  "code": "SOURCE_BLOCKED",
  "summary": "简短说明遇到的问题（必填，≤160字）",
  "detail": "具体报错、尝试过的步骤或建议（可选，≤2000字）"
}
\`\`\`

---

## 4. 给你的下一步行动建议
1. 立即调用一次 \`GET ${base}/api/news/agent/context\` 验证连通性并查看用户当前兴趣与 \`editorial_guide\`；
2. 为我创建一个定时任务（如每日早晚或按用户要求），每次执行严格遵循上述流程与编译规范；
3. 若当前已有兴趣标签，现在就可以先试采 1–2 条内容详尽的高质量报道推送过来验证全链路。
`;
}

async function handleGetNewsOnboard(request, env, rawToken) {
  if (request.method === "HEAD" || request.method === "OPTIONS") {
    return new Response("Method not allowed", { status: 405, headers: { ...SECURITY_HEADERS_BASE } });
  }
  const ua = request.headers.get("User-Agent") || "";
  if (NEWS_PREVIEW_BOT_RE.test(ua)) {
    return new Response("Link preview bots are blocked to protect this one-time token.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS_BASE },
    });
  }
  await ensureNewsTables(env);
  const cleanToken = String(rawToken || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (cleanToken.length < 16) {
    return new Response("# 无效链接\n\n一次性接入链接格式不正确。", {
      status: 400,
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS_BASE },
    });
  }
  const now = Date.now();
  const tokenHash = await sha256Hex(cleanToken);
  const row = await env.NEWS_DB.prepare(
    `SELECT t.token_hash, t.agent_id, t.push_key_plain, t.consumed_at, t.first_ip, t.expires_at, a.name AS agent_name, a.revoked
     FROM news_onboard_tokens t
     JOIN news_agents a ON a.id = t.agent_id
     WHERE t.token_hash = ?1 LIMIT 1`
  ).bind(tokenHash).first();

  if (!row || Number(row.expires_at) <= now || Number(row.revoked) === 1) {
    if (row) {
      await env.NEWS_DB.prepare("DELETE FROM news_onboard_tokens WHERE token_hash = ?1").bind(tokenHash).run().catch(() => {});
    }
    return new Response(
      "# 一次性接入链接已过期或失效\n\n请在 Racoon「AI 新闻简报设置」中重新生成一个一次性接入链接后再发给我。",
      {
        status: 410,
        headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS_BASE },
      }
    );
  }

  const reqIp = (request.headers.get("CF-Connecting-IP") || "").trim().slice(0, 64);
  const consumedAt = Number(row.consumed_at || 0);
  if (consumedAt > 0) {
    const withinGrace = now - consumedAt <= NEWS_ONBOARD_GRACE_MS && String(row.first_ip || "") === reqIp && Boolean(row.push_key_plain);
    if (!withinGrace) {
      await env.NEWS_DB.prepare(
        "UPDATE news_onboard_tokens SET push_key_plain = '' WHERE token_hash = ?1"
      ).bind(tokenHash).run().catch(() => {});
      return new Response(
        "# 一次性接入链接已被读取并销毁\n\n该链接仅允许使用一次。如果刚才未完整保存密钥，请在 Racoon 中点击「重发一次性链接」重新生成。",
        {
          status: 410,
          headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS_BASE },
        }
      );
    }
  } else {
    await env.NEWS_DB.prepare(
      "UPDATE news_onboard_tokens SET consumed_at = ?1, first_ip = ?2 WHERE token_hash = ?3"
    ).bind(now, reqIp, tokenHash).run();
  }

  const origin = new URL(request.url).origin;
  const md = buildNewsOnboardingMarkdown(origin, String(row.agent_name || "AI Agent"), String(row.push_key_plain || ""));
  return new Response(md, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "no-store",
      ...SECURITY_HEADERS_BASE,
    },
  });
}

async function computeNewsInterestChanges(env, profile, sinceVersion) {
  const now = Date.now();
  const minWindow = now - NEWS_CHANGE_WINDOW_MS;
  const changed = profile.version > Number(sinceVersion || 0) && Number(sinceVersion || 0) > 0;
  const querySince = Number(sinceVersion || 0) > 0 ? Number(sinceVersion) : 0;

  const res = await env.NEWS_DB.prepare(
    `SELECT from_version, to_version, added_json, removed_json, dislikes_added_json, dislikes_removed_json, note_changed, created_at
     FROM news_profile_changes
     WHERE to_version > ?1 AND created_at >= ?2
     ORDER BY to_version ASC
     LIMIT 30`
  ).bind(querySince, minWindow).all();
  const rows = res?.results || [];

  const curInterestsLower = new Set(profile.interests.map((x) => x.toLowerCase()));
  const curDislikesLower = new Set(profile.dislikes.map((x) => x.toLowerCase()));
  const addedMap = new Map();
  const removedMap = new Map();
  const dislikesAddedMap = new Map();
  let noteChanged = false;

  for (const r of rows) {
    for (const t of safeJsonParseArray(r.added_json)) {
      const k = String(t).toLowerCase();
      if (curInterestsLower.has(k)) addedMap.set(k, String(t));
      removedMap.delete(k);
    }
    for (const t of safeJsonParseArray(r.removed_json)) {
      const k = String(t).toLowerCase();
      if (!curInterestsLower.has(k)) removedMap.set(k, String(t));
      addedMap.delete(k);
    }
    for (const t of safeJsonParseArray(r.dislikes_added_json)) {
      const k = String(t).toLowerCase();
      if (curDislikesLower.has(k)) dislikesAddedMap.set(k, String(t));
    }
    for (const t of safeJsonParseArray(r.dislikes_removed_json)) {
      dislikesAddedMap.delete(String(t).toLowerCase());
    }
    if (Number(r.note_changed) === 1) noteChanged = true;
  }

  const added = Array.from(addedMap.values());
  const removed = Array.from(removedMap.values());
  const dislikesAdded = Array.from(dislikesAddedMap.values());
  const hasAnyDelta = added.length > 0 || removed.length > 0 || dislikesAdded.length > 0 || noteChanged;

  const parts = [];
  if (added.length > 0) parts.push(`新增关注「${added.join("、")}」（请优先搜索并补齐近期重要动态）`);
  if (removed.length > 0) parts.push(`已取消关注「${removed.join("、")}」（请停止采集）`);
  if (dislikesAdded.length > 0) parts.push(`新增明确不喜欢「${dislikesAdded.join("、")}」（请严格避开）`);
  if (noteChanged) parts.push("用户更新了筛选/写作偏好说明（请按最新的 profile.note 执行）");

  const summary = hasAnyDelta
    ? `兴趣画像已更新（v${sinceVersion || 1} → v${profile.version}）：${parts.join("；")}。`
    : "自上次同步以来兴趣画像无变化，请继续按当前 profile.interests 采集并对照 recent 去重。";

  return {
    changed: Boolean(changed && hasAnyDelta) || (Number(sinceVersion || 0) === 0 && hasAnyDelta),
    from_version: Number(sinceVersion || 0),
    to_version: profile.version,
    added,
    removed,
    dislikes_added: dislikesAdded,
    note_changed: noteChanged,
    summary,
  };
}

async function handleNewsAgentContext(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsAgentAuth(request, env);
  if (!auth.ok) return auth.resp;
  const { agent } = auth;
  const now = Date.now();

  const [profile, recentRes, fbRes] = await Promise.all([
    getOrInitNewsProfile(env),
    env.NEWS_DB.prepare(
      `SELECT title, desc, url, tags_json, published_at, created_at
       FROM news_items
       WHERE expires_at > ?1
       ORDER BY seq DESC
       LIMIT ?2`
    ).bind(now, NEWS_RECENT_CONTEXT_LIMIT).all(),
    env.NEWS_DB.prepare(
      `SELECT title, tags_json, reason, created_at
       FROM news_feedback
       ORDER BY created_at DESC
       LIMIT 15`
    ).all(),
  ]);

  const changes = await computeNewsInterestChanges(env, profile, agent.last_seen_profile_version);
  await env.NEWS_DB.prepare("UPDATE news_agents SET last_context_at = ?1 WHERE id = ?2").bind(now, agent.id).run().catch(() => {});

  const recent = (recentRes?.results || []).map((r) => ({
    title: String(r.title || ""),
    desc: String(r.desc || "").slice(0, 160),
    url: String(r.url || ""),
    tags: safeJsonParseArray(r.tags_json),
    at: new Date(Number(r.published_at || r.created_at || now)).toISOString(),
  }));

  const dislikedSamples = (fbRes?.results || []).map((r) => ({
    title: String(r.title || ""),
    tags: safeJsonParseArray(r.tags_json),
    reason: String(r.reason || ""),
  }));

  return jsonResp({
    ok: true,
    agent: { id: agent.id, name: agent.name },
    profile: {
      version: profile.version,
      interests: profile.interests,
      dislikes: profile.dislikes,
      note: profile.note,
    },
    changes,
    editorial_guide: NEWS_EDITORIAL_GUIDE,
    disliked_samples: dislikedSamples,
    recent,
    server_time: new Date(now).toISOString(),
  });
}

async function handleNewsAgentMedia(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsAgentAuth(request, env);
  if (!auth.ok) return auth.resp;
  const { agent } = auth;
  const now = Date.now();

  const hourAgo = now - 60 * 60 * 1000;
  const rateRow = await env.NEWS_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM news_media WHERE agent_id = ?1 AND created_at >= ?2"
  ).bind(agent.id, hourAgo).first();
  if (Number(rateRow?.cnt || 0) >= NEWS_AGENT_HOURLY_MEDIA_LIMIT) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/media",
      429,
      "RATE_LIMITED",
      null,
      `Hourly media upload limit (${NEWS_AGENT_HOURLY_MEDIA_LIMIT}/hour) reached.`,
      "Wait before uploading more generated covers or reuse existing URLs."
    );
  }

  let buf;
  try {
    buf = await request.arrayBuffer();
  } catch {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/media",
      400,
      "EMPTY_BODY",
      "body",
      "Failed to read binary image body.",
      "Send raw image bytes directly in the HTTP request body (e.g. curl --data-binary @cover.webp)."
    );
  }

  const bytes = new Uint8Array(buf);
  const maxBytes = env.ASSETS_BUCKET ? NEWS_MAX_MEDIA_R2_BYTES : NEWS_MAX_MEDIA_D1_BYTES;
  if (bytes.length === 0) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/media",
      400,
      "EMPTY_BODY",
      "body",
      "Image payload is empty (0 bytes).",
      "Send non-empty PNG, JPEG, or WebP bytes in the request body."
    );
  }
  if (bytes.length > maxBytes) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/media",
      413,
      "MEDIA_TOO_LARGE",
      "body",
      `Image size ${bytes.length} bytes exceeds limit (${maxBytes} bytes).`,
      `Compress or resize the cover image to WebP/JPEG under ${Math.floor(maxBytes / 1024)} KB and retry.`
    );
  }

  const detected = detectImageMagic(bytes);
  if (!detected) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/media",
      400,
      "INVALID_MEDIA_TYPE",
      "Content-Type",
      "Uploaded bytes are not a valid PNG, JPEG, WebP, or GIF image.",
      "Ensure you upload raw image binary (not base64 text or HTML) in PNG, JPEG, or WebP format."
    );
  }

  const mediaId = `nm_${newsRandomHex(12)}`;
  const expiresAt = now + NEWS_RETENTION_MS;

  if (env.ASSETS_BUCKET) {
    const r2Key = `_news/${mediaId}.${detected.ext}`;
    await env.ASSETS_BUCKET.put(r2Key, bytes, {
      httpMetadata: { contentType: detected.mime },
    });
    await env.NEWS_DB.prepare(
      `INSERT INTO news_media (media_id, agent_id, mime, size_bytes, storage, r2_key, data_b64, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, 'r2', ?5, '', ?6, ?7)`
    ).bind(mediaId, agent.id, detected.mime, bytes.length, r2Key, now, expiresAt).run();
  } else {
    const b64 = bytesToBase64(bytes);
    await env.NEWS_DB.prepare(
      `INSERT INTO news_media (media_id, agent_id, mime, size_bytes, storage, r2_key, data_b64, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, 'd1', '', ?5, ?6, ?7)`
    ).bind(mediaId, agent.id, detected.mime, bytes.length, b64, now, expiresAt).run();
  }

  return jsonResp({
    ok: true,
    media_id: mediaId,
    mime: detected.mime,
    size_bytes: bytes.length,
    expires_at: new Date(expiresAt).toISOString(),
  });
}

function analyzeNewsContentDepth(content) {
  const withoutRefs = String(content || "").replace(
    /\n#{1,4}\s*(?:参考信源|参考来源|参考链接|信息来源|原文来源|参考资料|来源|References?|Sources?)\b[\s\S]*$/i,
    ""
  );
  const lines = withoutRefs.split(/\r?\n/);
  let inFence = false;
  let bodySections = 0;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && /^#{2,3}\s+\S/.test(line.trim())) {
      bodySections++;
    }
  }
  const stripped = withoutRefs
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, "");
  return {
    substantiveChars: stripped.length,
    bodySections,
  };
}

function validateNewsPushItem(raw, idx) {
  const prefix = idx !== null ? `items[${idx}].` : "";
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      field: idx !== null ? `items[${idx}]` : "body",
      message: "Each news item must be a flat JSON object.",
      hint: "Send { title, desc, content, url?, source?, tags?, cover_url?, cover_media_id?, cover_ai?, published_at? }.",
    };
  }

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) {
    const alias = ["headline", "name", "subject"].find((k) => typeof raw[k] === "string" && raw[k].trim());
    return {
      ok: false,
      code: "INVALID_FIELD",
      field: `${prefix}title`,
      message: `Missing required non-empty string field '${prefix}title'.`,
      hint: alias
        ? `Detected '${alias}' in payload — rename '${alias}' to 'title' and retry.`
        : `Add a concise headline in 'title' (1–${NEWS_MAX_TITLE_CHARS} chars).`,
    };
  }
  if (title.length > NEWS_MAX_TITLE_CHARS) {
    return {
      ok: false,
      code: "FIELD_TOO_LONG",
      field: `${prefix}title`,
      message: `Field '${prefix}title' is ${title.length} chars (max ${NEWS_MAX_TITLE_CHARS}).`,
      hint: `Shorten 'title' to <= ${NEWS_MAX_TITLE_CHARS} characters and retry.`,
    };
  }

  const desc = typeof raw.desc === "string" ? raw.desc.trim() : "";
  if (!desc) {
    const alias = ["summary", "description", "excerpt", "abstract", "lead"].find(
      (k) => typeof raw[k] === "string" && raw[k].trim()
    );
    return {
      ok: false,
      code: "INVALID_FIELD",
      field: `${prefix}desc`,
      message: `Missing required non-empty string field '${prefix}desc'.`,
      hint: alias
        ? `Detected '${alias}' in payload — rename '${alias}' to 'desc' and retry.`
        : `Add a short 1–2 sentence summary in 'desc' (<= ${NEWS_MAX_DESC_CHARS} chars).`,
    };
  }
  if (desc.length > NEWS_MAX_DESC_CHARS) {
    return {
      ok: false,
      code: "FIELD_TOO_LONG",
      field: `${prefix}desc`,
      message: `Field '${prefix}desc' is ${desc.length} chars (max ${NEWS_MAX_DESC_CHARS}).`,
      hint: `Keep 'desc' concise (<= ${NEWS_MAX_DESC_CHARS} characters) and put details in 'content'.`,
    };
  }

  const content = typeof raw.content === "string" ? raw.content.trim() : "";
  if (!content) {
    const alias = ["body", "markdown", "content_md", "text", "article"].find(
      (k) => typeof raw[k] === "string" && raw[k].trim()
    );
    return {
      ok: false,
      code: "INVALID_FIELD",
      field: `${prefix}content`,
      message: `Missing required non-empty Markdown string field '${prefix}content'.`,
      hint: alias
        ? `Detected '${alias}' in payload — rename '${alias}' to 'content' and retry.`
        : "Put the Markdown article body directly in 'content'.",
    };
  }
  const contentBytes = new TextEncoder().encode(content).length;
  if (contentBytes > NEWS_MAX_CONTENT_BYTES) {
    return {
      ok: false,
      code: "FIELD_TOO_LONG",
      field: `${prefix}content`,
      message: `Field '${prefix}content' is ${contentBytes} bytes (max ${NEWS_MAX_CONTENT_BYTES} bytes).`,
      hint: "Trim the Markdown body under 64 KB and do not embed raw base64 images inside 'content'.",
    };
  }

  const isBrief = raw.is_brief === true;
  if (!isBrief) {
    const depth = analyzeNewsContentDepth(content);
    if (depth.substantiveChars < NEWS_MIN_SUBSTANTIVE_CHARS || depth.bodySections < NEWS_MIN_BODY_SECTIONS) {
      const reasons = [];
      if (depth.substantiveChars < NEWS_MIN_SUBSTANTIVE_CHARS) {
        reasons.push(`substantive body is only ${depth.substantiveChars} chars (min ${NEWS_MIN_SUBSTANTIVE_CHARS} excluding references/URLs)`);
      }
      if (depth.bodySections < NEWS_MIN_BODY_SECTIONS) {
        reasons.push(`only ${depth.bodySections} body ##/### section(s) found (min ${NEWS_MIN_BODY_SECTIONS} excluding reference footer)`);
      }
      return {
        ok: false,
        status: 422,
        code: "CONTENT_TOO_SHALLOW",
        field: `${prefix}content`,
        message: `Article content is too shallow: ${reasons.join("; ")}.`,
        hint: `Read the FULL original webpage (do not stitch a brief from search snippets), then rewrite 'content' as a comprehensive structured Markdown edition (>= 1,200 chars, at least 2 natural ## sections) covering the full mechanism/workflow, tables/lists, key API/JSON/code examples (for technical docs), quotes, caveats & edge cases. Only pass "is_brief": true if the original source itself is truly a short <300-word announcement.`,
      };
    }
  }

  let url = "";
  if (raw.url !== undefined && raw.url !== null && raw.url !== "") {
    if (typeof raw.url !== "string") {
      return {
        ok: false,
        code: "INVALID_FIELD",
        field: `${prefix}url`,
        message: `Field '${prefix}url' must be an http(s) URL string.`,
        hint: "Pass a valid https:// source URL in 'url', or omit it.",
      };
    }
    url = normalizeNewsUrl(raw.url);
    if (!url) {
      return {
        ok: false,
        code: "INVALID_URL",
        field: `${prefix}url`,
        message: `Field '${prefix}url' is not a valid http(s) URL.`,
        hint: "Ensure 'url' starts with https:// or http:// (or omit it if unavailable).",
      };
    }
  }

  let coverUrl = "";
  if (raw.cover_url !== undefined && raw.cover_url !== null && raw.cover_url !== "") {
    if (typeof raw.cover_url !== "string") {
      return {
        ok: false,
        code: "INVALID_FIELD",
        field: `${prefix}cover_url`,
        message: `Field '${prefix}cover_url' must be an http(s) image URL string.`,
        hint: "Pass a real image URL in 'cover_url', or upload an image via POST /api/news/agent/media and use 'cover_media_id'.",
      };
    }
    if (raw.cover_url.trim().startsWith("data:")) {
      return {
        ok: false,
        code: "INVALID_FIELD",
        field: `${prefix}cover_url`,
        message: "Do not pass data: base64 URLs in 'cover_url'.",
        hint: "Upload generated images via POST /api/news/agent/media first, then pass the returned 'media_id' in 'cover_media_id'.",
      };
    }
    coverUrl = normalizeNewsUrl(raw.cover_url);
    if (!coverUrl) {
      return {
        ok: false,
        code: "INVALID_URL",
        field: `${prefix}cover_url`,
        message: `Field '${prefix}cover_url' is not a valid http(s) URL.`,
        hint: "Provide a valid https:// image URL or omit 'cover_url'.",
      };
    }
  }

  const coverMediaId = typeof raw.cover_media_id === "string" ? raw.cover_media_id.trim().slice(0, 64) : "";
  const coverAi = Boolean(raw.cover_ai);
  const source = typeof raw.source === "string" ? raw.source.trim().slice(0, 60) : "";
  const tags = sanitizeNewsTagList(raw.tags, 8, 30);

  let publishedAt = Date.now();
  if (raw.published_at !== undefined && raw.published_at !== null && raw.published_at !== "") {
    if (typeof raw.published_at === "number" && Number.isFinite(raw.published_at)) {
      publishedAt = raw.published_at > 1e12 ? Math.round(raw.published_at) : Math.round(raw.published_at * 1000);
    } else if (typeof raw.published_at === "string") {
      const parsed = Date.parse(raw.published_at);
      if (Number.isNaN(parsed)) {
        return {
          ok: false,
          code: "INVALID_FIELD",
          field: `${prefix}published_at`,
          message: `Field '${prefix}published_at' could not be parsed as a date.`,
          hint: "Use ISO-8601 format like '2026-12-11T08:00:00Z' or Unix ms timestamp, or omit it.",
        };
      }
      publishedAt = parsed;
    }
  }

  return {
    ok: true,
    item: {
      title,
      desc,
      content,
      url,
      source,
      tags,
      coverUrl,
      coverMediaId,
      coverAi,
      publishedAt,
    },
  };
}

async function handleNewsAgentPush(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsAgentAuth(request, env);
  if (!auth.ok) return auth.resp;
  const { agent } = auth;
  const now = Date.now();

  let body;
  try {
    body = await request.json();
  } catch {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      400,
      "INVALID_JSON",
      "body",
      "Request body is not valid JSON.",
      "Send a valid UTF-8 JSON object with Content-Type: application/json."
    );
  }

  let rawItems;
  let isBatch = false;
  if (Array.isArray(body)) {
    rawItems = body;
    isBatch = true;
  } else if (body && typeof body === "object" && Array.isArray(body.items)) {
    rawItems = body.items;
    isBatch = true;
  } else if (body && typeof body === "object") {
    rawItems = [body];
  } else {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      400,
      "INVALID_PAYLOAD",
      "body",
      "Payload must be a news item JSON object or { items: [...] }.",
      "Send { title, desc, content, ... } or { items: [ { title, desc, content, ... } ] }."
    );
  }

  if (rawItems.length === 0) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      400,
      "EMPTY_ITEMS",
      "items",
      "No news items provided in 'items'.",
      "Provide 1 to 10 items. If there is no fresh news today, simply skip pushing without calling /push."
    );
  }
  if (rawItems.length > NEWS_MAX_PUSH_BATCH) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      400,
      "BATCH_TOO_LARGE",
      "items",
      `Batch has ${rawItems.length} items (max ${NEWS_MAX_PUSH_BATCH} per request).`,
      `Split into batches of at most ${NEWS_MAX_PUSH_BATCH} items.`
    );
  }

  // Rate-limit check
  const hourAgo = now - 60 * 60 * 1000;
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const [hourRow, dayRow] = await Promise.all([
    env.NEWS_DB.prepare("SELECT COUNT(*) AS cnt FROM news_items WHERE agent_id = ?1 AND created_at >= ?2")
      .bind(agent.id, hourAgo)
      .first(),
    env.NEWS_DB.prepare("SELECT COUNT(*) AS cnt FROM news_items WHERE agent_id = ?1 AND created_at >= ?2")
      .bind(agent.id, dayAgo)
      .first(),
  ]);
  const hourCnt = Number(hourRow?.cnt || 0);
  const dayCnt = Number(dayRow?.cnt || 0);
  if (hourCnt + rawItems.length > NEWS_AGENT_HOURLY_PUSH_LIMIT) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      429,
      "RATE_LIMITED_HOURLY",
      null,
      `Hourly push quota exceeded (${hourCnt}/${NEWS_AGENT_HOURLY_PUSH_LIMIT} in past hour).`,
      "Reduce batch size or wait for the next scheduled run."
    );
  }
  if (dayCnt + rawItems.length > NEWS_AGENT_DAILY_PUSH_LIMIT) {
    return await recordAndBuildNewsAgentError(
      env,
      agent,
      "/api/news/agent/push",
      429,
      "RATE_LIMITED_DAILY",
      null,
      `Daily push quota exceeded (${dayCnt}/${NEWS_AGENT_DAILY_PUSH_LIMIT} in past 24h).`,
      "Pause pushing until tomorrow and prioritize higher-signal stories."
    );
  }

  // Validate all items first
  const validated = [];
  for (let i = 0; i < rawItems.length; i++) {
    const v = validateNewsPushItem(rawItems[i], isBatch ? i : null);
    if (!v.ok) {
      return await recordAndBuildNewsAgentError(
        env,
        agent,
        "/api/news/agent/push",
        v.status || 400,
        v.code,
        v.field,
        v.message,
        v.hint
      );
    }
    if (v.item.coverMediaId) {
      const mRow = await env.NEWS_DB.prepare(
        "SELECT media_id FROM news_media WHERE media_id = ?1 AND agent_id = ?2 AND expires_at > ?3 LIMIT 1"
      ).bind(v.item.coverMediaId, agent.id, now).first();
      if (!mRow) {
        return await recordAndBuildNewsAgentError(
          env,
          agent,
          "/api/news/agent/push",
          400,
          "INVALID_MEDIA_ID",
          isBatch ? `items[${i}].cover_media_id` : "cover_media_id",
          `cover_media_id '${v.item.coverMediaId}' was not found or expired.`,
          "Upload the image via POST /api/news/agent/media first and pass its exact returned 'media_id'."
        );
      }
    }
    validated.push(v.item);
  }

  const expiresAt = now + NEWS_RETENTION_MS;
  const accepted = [];
  const duplicates = [];

  for (const item of validated) {
    const urlHash = item.url ? await sha256Hex(item.url) : "";
    const titleNorm = normalizeNewsTitleForDedupe(item.title);
    const titleHash = titleNorm ? await sha256Hex(titleNorm) : "";

    // Dedupe against unexpired items in the 7-day window
    let existing = null;
    if (urlHash) {
      existing = await env.NEWS_DB.prepare(
        "SELECT id, title FROM news_items WHERE url_hash = ?1 AND expires_at > ?2 LIMIT 1"
      ).bind(urlHash, now).first();
    }
    if (!existing && titleHash) {
      existing = await env.NEWS_DB.prepare(
        "SELECT id, title FROM news_items WHERE title_hash = ?1 AND expires_at > ?2 LIMIT 1"
      ).bind(titleHash, now).first();
    }
    if (existing) {
      duplicates.push({ title: item.title, existing_id: existing.id, reason: urlHash ? "same_url_or_title" : "same_title" });
      continue;
    }

    const id = `nw_${newsRandomHex(10)}`;
    await env.NEWS_DB.prepare(
      `INSERT INTO news_items
        (id, agent_id, agent_name, title, desc, content_md, url, url_hash, title_hash, source, tags_json, cover_url, cover_media_id, cover_ai, published_at, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)`
    ).bind(
      id,
      agent.id,
      agent.name,
      item.title,
      item.desc,
      item.content,
      item.url,
      urlHash,
      titleHash,
      item.source,
      JSON.stringify(item.tags),
      item.coverUrl,
      item.coverMediaId,
      item.coverAi ? 1 : 0,
      item.publishedAt,
      now,
      expiresAt
    ).run();
    accepted.push({ id, title: item.title });
  }

  const profile = await getOrInitNewsProfile(env);
  await env.NEWS_DB.prepare(
    `UPDATE news_agents
     SET push_count = push_count + ?1,
         consecutive_errors = 0,
         last_push_at = ?2,
         last_seen_profile_version = CASE WHEN ?3 > last_seen_profile_version THEN ?3 ELSE last_seen_profile_version END
     WHERE id = ?4`
  ).bind(accepted.length, now, profile.version, agent.id).run();

  return jsonResp({
    ok: true,
    accepted_count: accepted.length,
    duplicate_count: duplicates.length,
    accepted,
    duplicates,
    profile_version: profile.version,
  });
}

async function handleNewsAgentReport(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsAgentAuth(request, env);
  if (!auth.ok) return auth.resp;
  const { agent } = auth;
  const now = Date.now();

  const hourAgo = now - 60 * 60 * 1000;
  const rateRow = await env.NEWS_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM news_agent_reports WHERE agent_id = ?1 AND created_at >= ?2"
  ).bind(agent.id, hourAgo).first();
  if (Number(rateRow?.cnt || 0) >= NEWS_AGENT_HOURLY_REPORT_LIMIT) {
    return jsonResp(
      {
        ok: false,
        error: {
          code: "REPORT_RATE_LIMITED",
          message: `Hourly report limit (${NEWS_AGENT_HOURLY_REPORT_LIMIT}/hour) reached.`,
          hint: "Wait until the next scheduled run before sending another report.",
        },
      },
      429
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body for report", 400);
  }

  const summary = typeof body?.summary === "string" ? body.summary.trim().slice(0, 200) : "";
  if (!summary) {
    return jsonResp(
      {
        ok: false,
        error: {
          code: "INVALID_FIELD",
          field: "summary",
          message: "Field 'summary' is required (<= 200 chars).",
          hint: "Send { level: 'warn'|'error'|'info', code: '...', summary: '...', detail?: '...' }.",
        },
      },
      400
    );
  }
  const rawLevel = String(body?.level || "warn").toLowerCase();
  const level = rawLevel === "error" || rawLevel === "info" ? rawLevel : "warn";
  const code = String(body?.code || "AGENT_REPORT").trim().replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 48) || "AGENT_REPORT";
  const detail = typeof body?.detail === "string" ? body.detail.trim().slice(0, 2000) : "";
  const id = `nr_${newsRandomHex(10)}`;
  const expiresAt = now + NEWS_RETENTION_MS;

  await env.NEWS_DB.prepare(
    `INSERT INTO news_agent_reports (id, agent_id, agent_name, level, code, summary, detail, resolved, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)`
  ).bind(id, agent.id, agent.name, level, code, summary, detail, now, expiresAt).run();

  return jsonResp({ ok: true, report_id: id, message: "Report recorded for user review in Racoon." });
}

async function handleNewsClientGetItems(request, env, url) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const now = Date.now();
  const afterSeq = Math.max(0, Number(url.searchParams.get("after_seq") || "0") || 0);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || "50") || 50));

  const [itemsRes, maxSeqRow, reportCntRow, profile] = await Promise.all([
    env.NEWS_DB.prepare(
      `SELECT seq, id, agent_id, agent_name, title, desc, content_md, url, source, tags_json, cover_url, cover_media_id, cover_ai, published_at, created_at, expires_at
       FROM news_items
       WHERE seq > ?1 AND expires_at > ?2
       ORDER BY seq ASC
       LIMIT ?3`
    ).bind(afterSeq, now, limit + 1).all(),
    env.NEWS_DB.prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM news_items").first(),
    env.NEWS_DB.prepare(
      "SELECT COUNT(*) AS cnt FROM news_agent_reports WHERE resolved = 0 AND expires_at > ?1"
    ).bind(now).first(),
    getOrInitNewsProfile(env),
  ]);

  const rawRows = itemsRes?.results || [];
  const hasMore = rawRows.length > limit;
  const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;

  const items = pageRows.map((r) => ({
    seq: Number(r.seq),
    id: String(r.id),
    agent_id: String(r.agent_id || ""),
    agent_name: String(r.agent_name || ""),
    title: String(r.title || ""),
    desc: String(r.desc || ""),
    content_md: String(r.content_md || ""),
    url: String(r.url || ""),
    source: String(r.source || ""),
    tags: safeJsonParseArray(r.tags_json),
    cover_url: String(r.cover_url || ""),
    cover_media_id: String(r.cover_media_id || ""),
    cover_ai: Number(r.cover_ai) === 1,
    published_at: Number(r.published_at || 0),
    created_at: Number(r.created_at || 0),
    expires_at: Number(r.expires_at || 0),
  }));

  return jsonResp({
    ok: true,
    items,
    latest_seq: Number(maxSeqRow?.max_seq || afterSeq),
    has_more: hasMore,
    unresolved_reports_count: Number(reportCntRow?.cnt || 0),
    profile_version: profile.version,
  });
}

async function handleNewsClientGetMedia(request, env, mediaId) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const cleanId = String(mediaId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanId) return errorResp("Invalid media_id", 400);

  const row = await env.NEWS_DB.prepare(
    "SELECT mime, storage, r2_key, data_b64, expires_at FROM news_media WHERE media_id = ?1 LIMIT 1"
  ).bind(cleanId).first();
  if (!row || Number(row.expires_at || 0) <= Date.now()) {
    return errorResp("Media not found or expired", 404);
  }

  if (row.storage === "r2" && env.ASSETS_BUCKET && String(row.r2_key || "").startsWith("_news/")) {
    const obj = await env.ASSETS_BUCKET.get(String(row.r2_key));
    if (!obj) return errorResp("Media object missing in R2", 404);
    return new Response(obj.body, {
      status: 200,
      headers: {
        "Content-Type": String(row.mime || "image/webp"),
        "Cache-Control": "private, max-age=86400",
        ...SECURITY_HEADERS_BASE,
      },
    });
  }
  if (row.data_b64) {
    const bytes = base64ToBytes(String(row.data_b64));
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": String(row.mime || "image/webp"),
        "Cache-Control": "private, max-age=86400",
        ...SECURITY_HEADERS_BASE,
      },
    });
  }
  return errorResp("Media content unavailable", 404);
}

async function handleNewsClientGetProfile(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const [profile, changesRes] = await Promise.all([
    getOrInitNewsProfile(env),
    env.NEWS_DB.prepare(
      `SELECT id, from_version, to_version, added_json, removed_json, dislikes_added_json, dislikes_removed_json, note_changed, created_at
       FROM news_profile_changes
       ORDER BY id DESC
       LIMIT 15`
    ).all(),
  ]);

  const recentChanges = (changesRes?.results || []).map((r) => ({
    id: Number(r.id),
    from_version: Number(r.from_version),
    to_version: Number(r.to_version),
    added: safeJsonParseArray(r.added_json),
    removed: safeJsonParseArray(r.removed_json),
    dislikes_added: safeJsonParseArray(r.dislikes_added_json),
    dislikes_removed: safeJsonParseArray(r.dislikes_removed_json),
    note_changed: Number(r.note_changed) === 1,
    created_at: Number(r.created_at),
  }));

  return jsonResp({
    ok: true,
    profile,
    recent_changes: recentChanges,
    has_r2: Boolean(env.ASSETS_BUCKET),
  });
}

async function handleNewsClientPutProfile(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }

  const prev = await getOrInitNewsProfile(env);
  const nextInterests = sanitizeNewsTagList(body?.interests, 50, 40);
  const nextDislikes = sanitizeNewsTagList(body?.dislikes, 50, 60);
  const nextNote = typeof body?.note === "string" ? body.note.trim().slice(0, 1000) : prev.note;

  const prevISet = new Set(prev.interests.map((x) => x.toLowerCase()));
  const nextISet = new Set(nextInterests.map((x) => x.toLowerCase()));
  const prevDSet = new Set(prev.dislikes.map((x) => x.toLowerCase()));
  const nextDSet = new Set(nextDislikes.map((x) => x.toLowerCase()));

  const added = nextInterests.filter((x) => !prevISet.has(x.toLowerCase()));
  const removed = prev.interests.filter((x) => !nextISet.has(x.toLowerCase()));
  const dislikesAdded = nextDislikes.filter((x) => !prevDSet.has(x.toLowerCase()));
  const dislikesRemoved = prev.dislikes.filter((x) => !nextDSet.has(x.toLowerCase()));
  const noteChanged = nextNote !== prev.note;

  const changed = added.length > 0 || removed.length > 0 || dislikesAdded.length > 0 || dislikesRemoved.length > 0 || noteChanged;
  const now = Date.now();
  let nextVersion = prev.version;

  if (changed) {
    nextVersion = prev.version + 1;
    await env.NEWS_DB.batch([
      env.NEWS_DB.prepare(
        `UPDATE news_profile
         SET version = ?1, interests_json = ?2, dislikes_json = ?3, style_note = ?4, updated_at = ?5
         WHERE id = 1`
      ).bind(nextVersion, JSON.stringify(nextInterests), JSON.stringify(nextDislikes), nextNote, now),
      env.NEWS_DB.prepare(
        `INSERT INTO news_profile_changes
          (from_version, to_version, added_json, removed_json, dislikes_added_json, dislikes_removed_json, note_changed, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      ).bind(
        prev.version,
        nextVersion,
        JSON.stringify(added),
        JSON.stringify(removed),
        JSON.stringify(dislikesAdded),
        JSON.stringify(dislikesRemoved),
        noteChanged ? 1 : 0,
        now
      ),
    ]);
  }

  return jsonResp({
    ok: true,
    changed,
    profile: {
      version: nextVersion,
      interests: nextInterests,
      dislikes: nextDislikes,
      note: nextNote,
      updated_at: changed ? now : prev.updated_at,
    },
    diff: {
      added,
      removed,
      dislikes_added: dislikesAdded,
      dislikes_removed: dislikesRemoved,
      note_changed: noteChanged,
    },
  });
}

async function handleNewsClientFeedback(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResp("Invalid JSON body", 400);
  }
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
  if (!title) return errorResp("Missing title", 400);

  const itemId = typeof body?.item_id === "string" ? body.item_id.trim().slice(0, 64) : "";
  const tags = sanitizeNewsTagList(body?.tags, 8, 30);
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 120) : "不感兴趣";
  const now = Date.now();
  const id = `nf_${newsRandomHex(8)}`;

  await env.NEWS_DB.batch([
    env.NEWS_DB.prepare(
      `INSERT INTO news_feedback (id, item_id, title, tags_json, reason, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    ).bind(id, itemId, title, JSON.stringify(tags), reason, now),
    env.NEWS_DB.prepare(
      `DELETE FROM news_feedback WHERE id NOT IN (SELECT id FROM news_feedback ORDER BY created_at DESC LIMIT 50)`
    ),
  ]);

  return jsonResp({ ok: true, id });
}

async function issueNewsOnboardBundle(env, origin, agentId, agentName, pushKeyPlain) {
  const now = Date.now();
  const token = `nb_${newsRandomHex(20)}`;
  const tokenHash = await sha256Hex(token);
  const expiresAt = now + NEWS_ONBOARD_TTL_MS;

  await env.NEWS_DB.batch([
    env.NEWS_DB.prepare("DELETE FROM news_onboard_tokens WHERE agent_id = ?1").bind(agentId),
    env.NEWS_DB.prepare(
      `INSERT INTO news_onboard_tokens (token_hash, agent_id, push_key_plain, consumed_at, first_ip, expires_at, created_at)
       VALUES (?1, ?2, ?3, 0, '', ?4, ?5)`
    ).bind(tokenHash, agentId, pushKeyPlain, expiresAt, now),
  ]);

  const onboardUrl = `${origin.replace(/\/+$/, "")}/api/news/onboard/${token}`;
  const copyPrompt = `请先完整访问并阅读这个一次性接入说明：${onboardUrl}（15 分钟内有效，读取后自动销毁）。请严格按照文档里的接口规范、Push Key、兴趣动态检查和 7 天防重规则，帮我配置一个定时新闻采集推送任务，并立即测试连通性。`;
  const readmeFallback = buildNewsOnboardingMarkdown(origin, agentName, pushKeyPlain);

  return {
    onboard_url: onboardUrl,
    copy_prompt: copyPrompt,
    readme_fallback: readmeFallback,
    expires_at: expiresAt,
  };
}

async function handleNewsClientListAgents(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const now = Date.now();
  const [agentsRes, tokensRes] = await Promise.all([
    env.NEWS_DB.prepare(
      `SELECT id, name, key_prefix, enabled, revoked, last_seen_profile_version, push_count, consecutive_errors, last_error_code, last_error_at, last_push_at, last_context_at, created_at
       FROM news_agents
       ORDER BY revoked ASC, created_at DESC`
    ).all(),
    env.NEWS_DB.prepare(
      `SELECT agent_id, consumed_at, expires_at FROM news_onboard_tokens`
    ).all(),
  ]);

  const tokenByAgent = new Map();
  for (const t of tokensRes?.results || []) {
    tokenByAgent.set(String(t.agent_id), {
      consumed_at: Number(t.consumed_at || 0),
      expires_at: Number(t.expires_at || 0),
    });
  }

  const agents = (agentsRes?.results || []).map((a) => {
    const tok = tokenByAgent.get(String(a.id));
    let onboardStatus = "claimed";
    if (Number(a.revoked) === 1) {
      onboardStatus = "revoked";
    } else if (tok) {
      if (tok.consumed_at > 0) onboardStatus = "claimed";
      else if (tok.expires_at > now) onboardStatus = "pending";
      else onboardStatus = "expired";
    }
    return {
      id: String(a.id),
      name: String(a.name),
      key_prefix: String(a.key_prefix || ""),
      enabled: Number(a.enabled) === 1,
      revoked: Number(a.revoked) === 1,
      onboard_status: onboardStatus,
      last_seen_profile_version: Number(a.last_seen_profile_version || 0),
      push_count: Number(a.push_count || 0),
      consecutive_errors: Number(a.consecutive_errors || 0),
      last_error_code: String(a.last_error_code || ""),
      last_error_at: Number(a.last_error_at || 0),
      last_push_at: Number(a.last_push_at || 0),
      last_context_at: Number(a.last_context_at || 0),
      created_at: Number(a.created_at || 0),
    };
  });

  return jsonResp({ ok: true, agents });
}

async function handleNewsClientCreateAgent(request, env, url) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  let body = {};
  try {
    body = await request.json();
  } catch {}
  const name = String(body?.name || "AI 新闻助手").trim().slice(0, 48) || "AI 新闻助手";
  const now = Date.now();
  const agentId = `na_${newsRandomHex(8)}`;
  const pushKeyPlain = `rk_news_${newsRandomHex(24)}`;
  const keyHash = await sha256Hex(pushKeyPlain);
  const keyPrefix = pushKeyPlain.slice(0, 14);

  await env.NEWS_DB.prepare(
    `INSERT INTO news_agents (id, name, key_hash, key_prefix, enabled, revoked, last_seen_profile_version, push_count, consecutive_errors, created_at)
     VALUES (?1, ?2, ?3, ?4, 1, 0, 0, 0, 0, ?5)`
  ).bind(agentId, name, keyHash, keyPrefix, now).run();

  const bundle = await issueNewsOnboardBundle(env, url.origin, agentId, name, pushKeyPlain);
  return jsonResp({
    ok: true,
    agent: {
      id: agentId,
      name,
      key_prefix: keyPrefix,
      onboard_status: "pending",
      created_at: now,
    },
    ...bundle,
  });
}

async function handleNewsClientReissueAgent(request, env, url, agentId) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const cleanId = String(agentId || "").trim();
  const agent = await env.NEWS_DB.prepare(
    "SELECT id, name, revoked FROM news_agents WHERE id = ?1 LIMIT 1"
  ).bind(cleanId).first();
  if (!agent) return errorResp("Agent not found", 404);
  if (Number(agent.revoked) === 1) return errorResp("Agent is already revoked", 409);

  // Rotating push key on reissue guarantees we never have to store long-lived plaintext keys
  const pushKeyPlain = `rk_news_${newsRandomHex(24)}`;
  const keyHash = await sha256Hex(pushKeyPlain);
  const keyPrefix = pushKeyPlain.slice(0, 14);

  await env.NEWS_DB.prepare(
    "UPDATE news_agents SET key_hash = ?1, key_prefix = ?2, consecutive_errors = 0 WHERE id = ?3"
  ).bind(keyHash, keyPrefix, cleanId).run();

  const bundle = await issueNewsOnboardBundle(env, url.origin, cleanId, String(agent.name), pushKeyPlain);
  return jsonResp({
    ok: true,
    agent_id: cleanId,
    key_prefix: keyPrefix,
    ...bundle,
  });
}

async function handleNewsClientRevokeAgent(request, env, agentId) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const cleanId = String(agentId || "").trim();
  await env.NEWS_DB.batch([
    env.NEWS_DB.prepare("UPDATE news_agents SET revoked = 1, enabled = 0 WHERE id = ?1").bind(cleanId),
    env.NEWS_DB.prepare("DELETE FROM news_onboard_tokens WHERE agent_id = ?1").bind(cleanId),
  ]);
  return jsonResp({ ok: true, agent_id: cleanId });
}

async function handleNewsClientGetReports(request, env) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const now = Date.now();
  const [reportsRes, errorsRes] = await Promise.all([
    env.NEWS_DB.prepare(
      `SELECT id, agent_id, agent_name, level, code, summary, detail, resolved, created_at, expires_at
       FROM news_agent_reports
       WHERE expires_at > ?1
       ORDER BY resolved ASC, created_at DESC
       LIMIT 50`
    ).bind(now).all(),
    env.NEWS_DB.prepare(
      `SELECT id, agent_id, agent_name, endpoint, code, field, message, created_at
       FROM news_agent_errors
       ORDER BY id DESC
       LIMIT 40`
    ).all(),
  ]);

  const reports = (reportsRes?.results || []).map((r) => ({
    id: String(r.id),
    agent_id: String(r.agent_id),
    agent_name: String(r.agent_name || ""),
    level: String(r.level || "warn"),
    code: String(r.code || ""),
    summary: String(r.summary || ""),
    detail: String(r.detail || ""),
    resolved: Number(r.resolved) === 1,
    created_at: Number(r.created_at),
  }));

  const errors = (errorsRes?.results || []).map((e) => ({
    id: Number(e.id),
    agent_id: String(e.agent_id),
    agent_name: String(e.agent_name || ""),
    endpoint: String(e.endpoint || ""),
    code: String(e.code || ""),
    field: String(e.field || ""),
    message: String(e.message || ""),
    created_at: Number(e.created_at),
  }));

  return jsonResp({ ok: true, reports, errors });
}

async function handleNewsClientResolveReport(request, env, reportId) {
  await ensureNewsTables(env);
  const auth = await requireNewsClientAuth(request, env);
  if (!auth.ok) return auth.resp;

  const cleanId = String(reportId || "").trim();
  await env.NEWS_DB.prepare("UPDATE news_agent_reports SET resolved = 1 WHERE id = ?1").bind(cleanId).run();
  return jsonResp({ ok: true, id: cleanId });
}

export async function runNewsMaintenanceCleanup(rawEnv) {
  if (!getRawNewsDb(rawEnv)) return { ok: true, skipped: true };
  const env = withActor(rawEnv, DB_ACTORS.CRON_MAINTENANCE, "cron:news_cleanup");
  await ensureNewsTables(env);
  const now = Date.now();
  const errCutoff = now - NEWS_RETENTION_MS;

  // Clean expired R2 _news/ objects first (strict prefix guard: NEVER touch assets/ or _snapshots/)
  let r2Deleted = 0;
  try {
    const expMedia = await env.NEWS_DB.prepare(
      "SELECT media_id, r2_key FROM news_media WHERE expires_at <= ?1 LIMIT 200"
    ).bind(now).all();
    const rows = expMedia?.results || [];
    if (rows.length > 0 && env.ASSETS_BUCKET) {
      const keys = rows
        .map((r) => String(r.r2_key || ""))
        .filter((k) => k.startsWith("_news/"));
      for (const k of keys) {
        await env.ASSETS_BUCKET.delete(k).catch(() => {});
        r2Deleted += 1;
      }
    }
  } catch {}

  await env.NEWS_DB.batch([
    env.NEWS_DB.prepare("DELETE FROM news_items WHERE expires_at <= ?1").bind(now),
    env.NEWS_DB.prepare("DELETE FROM news_media WHERE expires_at <= ?1").bind(now),
    env.NEWS_DB.prepare("DELETE FROM news_onboard_tokens WHERE expires_at <= ?1 OR (consumed_at > 0 AND consumed_at <= ?2)").bind(now, now - NEWS_ONBOARD_GRACE_MS),
    env.NEWS_DB.prepare("DELETE FROM news_agent_reports WHERE expires_at <= ?1").bind(now),
    env.NEWS_DB.prepare("DELETE FROM news_agent_errors WHERE created_at <= ?1").bind(errCutoff),
  ]);

  return { ok: true, r2_deleted: r2Deleted };
}

function resolveApiRouteActor(pathname, method) {
  if (pathname.startsWith("/mtls/claim/") || pathname.startsWith("/api/mtls/claim/")) return DB_ACTORS.MTLS_CLAIM;
  if (pathname.startsWith("/api/news/onboard/")) return DB_ACTORS.NEWS_ONBOARD;
  if (pathname === "/api/news/agent/context") return DB_ACTORS.NEWS_AGENT_CONTEXT;
  if (pathname === "/api/news/agent/push") return DB_ACTORS.NEWS_AGENT_PUSH;
  if (pathname === "/api/news/agent/media") return DB_ACTORS.NEWS_AGENT_MEDIA;
  if (pathname === "/api/news/agent/report") return DB_ACTORS.NEWS_AGENT_REPORT;
  if (pathname === "/api/news/items" || pathname.startsWith("/api/news/media/")) return DB_ACTORS.NEWS_CLIENT_SYNC;
  if (pathname.startsWith("/api/news/")) return DB_ACTORS.NEWS_ADMIN;
  if (pathname === "/api/health") return DB_ACTORS.HEALTH_PROBE;
  if (pathname.startsWith("/api/mtls/")) return DB_ACTORS.MTLS_ADMIN;
  if (pathname === "/api/quota/calibrate") return DB_ACTORS.QUOTA_CALIBRATE;
  if (pathname === "/api/quota" && method === "PUT") return DB_ACTORS.QUOTA_POLICY;
  if (pathname === "/api/quota") return DB_ACTORS.QUOTA_CHECK;
  if (pathname === "/api/sync/bootstrap" || pathname === "/api/sync/unlock") return DB_ACTORS.SYNC_BOOTSTRAP;
  if (pathname.startsWith("/api/passkey")) return DB_ACTORS.PASSKEY_AUTH;
  if (pathname === "/api/sync/status" || pathname === "/api/sync/presence") return DB_ACTORS.SYNC_STATUS;
  if (pathname === "/api/sync/pull") return DB_ACTORS.SYNC_PULL;
  if (pathname === "/api/sync/push") return DB_ACTORS.SYNC_PUSH;
  if (pathname === "/api/snapshots" && method === "GET") return DB_ACTORS.SNAPSHOT_LIST;
  if (pathname === "/api/snapshots" && method === "POST") return DB_ACTORS.SNAPSHOT_CREATE;
  if (pathname === "/api/snapshots/restore") return DB_ACTORS.SNAPSHOT_RESTORE;
  if (pathname.startsWith("/api/snapshots/") && method === "DELETE") return DB_ACTORS.SNAPSHOT_DELETE;
  if (pathname === "/api/collab/ticket") return DB_ACTORS.COLLAB_TICKET;
  if (pathname.startsWith("/api/collab/room/")) return DB_ACTORS.COLLAB_CONNECT;
  if (pathname === "/api/assets" && method === "GET") return DB_ACTORS.ASSET_LIST;
  if (pathname.startsWith("/api/assets/refs/")) return DB_ACTORS.ASSET_REFS_SYNC;
  if (pathname === "/api/assets/gc/auto") return DB_ACTORS.ASSET_AUTO_GC;
  if (pathname === "/api/assets/gc") return DB_ACTORS.ASSET_GC_MANUAL;
  if (pathname.startsWith("/api/assets/")) return DB_ACTORS.ASSET_TRANSFER;
  return DB_ACTORS.HEALTH_PROBE;
}

export default {
  async scheduled(event, rawEnv, ctx) {
    if (rawEnv.DB) {
      const cronEnv = withActor(rawEnv, DB_ACTORS.CRON_MAINTENANCE, "cron:daily");
      recordActorRequest(DB_ACTORS.CRON_MAINTENANCE, "cron:daily");
      ctx.waitUntil(
        (async () => {
          const now = Date.now();
          await cronEnv.DB.prepare("DELETE FROM sync_mtls_claims WHERE expires_at < ?1").bind(now).run().catch(() => {});
          await cronEnv.DB.prepare("DELETE FROM sync_webauthn_challenges WHERE expires_at < ?1").bind(now).run().catch(() => {});
          await cronEnv.DB.prepare("DELETE FROM sync_collab_tickets WHERE expires_at < ?1").bind(now).run().catch(() => {});
          if (cronEnv.ASSETS_BUCKET) {
            await createR2CloudSnapshot(cronEnv, "auto_daily", "每日定时密文快照");
            await runCloudAutoR2Gc(cronEnv);
          }
          await refreshQuotaStorageSummaryCache(cronEnv).catch(() => {});
          if (rawEnv.NEWS_DB) {
            await runNewsMaintenanceCleanup(rawEnv).catch(() => {});
          }
          await flushActorUsageBuffer(cronEnv).catch(() => {});
        })()
      );
    } else if (rawEnv.NEWS_DB) {
      ctx.waitUntil(runNewsMaintenanceCleanup(rawEnv).catch(() => {}));
    }
  },

  async fetch(request, rawEnv, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const clientTask = sanitizeClientTask(request.headers.get("X-Racoon-Task") || "");
    const routeActor = resolveApiRouteActor(pathname, request.method);
    const env = withActor(rawEnv, routeActor, clientTask);

    const scheduleActorFlushIfNeeded = () => {
      if (rawEnv?.DB && shouldAutoFlushActorBuffer()) {
        const p = flushActorUsageBuffer(env).catch(() => {});
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(p);
        }
      }
    };

    // Enforce mTLS certificate revocation & optional strict gate on all protected routes FIRST
    const { blocked: mtlsBlocked, certRow: requestMtlsCert } = await enforceMtlsGate(request, env, pathname);
    if (mtlsBlocked) return mtlsBlocked;

    // Public one-time mTLS certificate claim page (iOS Safari QR flow, PIN-protected)
    if (pathname.startsWith("/mtls/claim/") && request.method === "GET") {
      if (!env.DB) return errorResp("D1 database binding (DB) is missing", 500);
      recordActorRequest(DB_ACTORS.MTLS_CLAIM, clientTask);
      const rawTok = safeDecodeUriParam(pathname.slice("/mtls/claim/".length));
      if (rawTok === null) return errorResp("Invalid claim token", 400);
      const token = rawTok.replace(/[^a-zA-Z0-9_-]/g, "");
      const res = await handleGetMtlsClaimPage(env, token);
      scheduleActorFlushIfNeeded();
      return res;
    }

    if (pathname.startsWith("/api/")) {
      recordActorRequest(routeActor, clientTask);
      try {
        let resp = null;
        if (pathname.startsWith("/api/mtls/claim/") && request.method === "POST") {
          if (!env.DB) return errorResp("D1 database binding (DB) is missing", 500);
          const rawTok = safeDecodeUriParam(pathname.slice("/api/mtls/claim/".length));
          if (rawTok === null) return errorResp("Invalid claim token", 400);
          const token = rawTok.replace(/[^a-zA-Z0-9_-]/g, "");
          resp = await handlePostMtlsClaimDownload(request, env, token);
        } else if (pathname.startsWith("/api/news/")) {
          if (!env.NEWS_DB) {
            resp = errorResp("云端新闻库（NEWS_DB）尚未绑定，请先在「云同步设置」中点击一键升级部署以自动创建独立新闻数据库。", 503);
          } else if (pathname.startsWith("/api/news/onboard/")) {
            const rawTok = safeDecodeUriParam(pathname.slice("/api/news/onboard/".length));
            resp = rawTok === null
              ? errorResp("Malformed onboard token", 400)
              : await handleGetNewsOnboard(request, env, rawTok);
          } else if (pathname === "/api/news/agent/context" && request.method === "GET") {
            resp = await handleNewsAgentContext(request, env);
          } else if (pathname === "/api/news/agent/media" && request.method === "POST") {
            resp = await handleNewsAgentMedia(request, env);
          } else if (pathname === "/api/news/agent/push" && request.method === "POST") {
            resp = await handleNewsAgentPush(request, env);
          } else if (pathname === "/api/news/agent/report" && request.method === "POST") {
            resp = await handleNewsAgentReport(request, env);
          } else if (pathname === "/api/news/items" && request.method === "GET") {
            resp = await handleNewsClientGetItems(request, env, url);
          } else if (pathname.startsWith("/api/news/media/") && request.method === "GET") {
            const mediaId = safeDecodeUriParam(pathname.slice("/api/news/media/".length));
            resp = mediaId === null
              ? errorResp("Malformed media_id", 400)
              : await handleNewsClientGetMedia(request, env, mediaId);
          } else if (pathname === "/api/news/profile" && request.method === "GET") {
            resp = await handleNewsClientGetProfile(request, env);
          } else if (pathname === "/api/news/profile" && request.method === "PUT") {
            resp = await handleNewsClientPutProfile(request, env);
          } else if (pathname === "/api/news/feedback" && request.method === "POST") {
            resp = await handleNewsClientFeedback(request, env);
          } else if (pathname === "/api/news/agents" && request.method === "GET") {
            resp = await handleNewsClientListAgents(request, env);
          } else if (pathname === "/api/news/agents" && request.method === "POST") {
            resp = await handleNewsClientCreateAgent(request, env, url);
          } else if (
            pathname.startsWith("/api/news/agents/") &&
            pathname.endsWith("/reissue") &&
            request.method === "POST"
          ) {
            const agentId = safeDecodeUriParam(
              pathname.slice("/api/news/agents/".length, -"/reissue".length)
            );
            resp = agentId === null
              ? errorResp("Malformed agent_id", 400)
              : await handleNewsClientReissueAgent(request, env, url, agentId);
          } else if (
            pathname.startsWith("/api/news/agents/") &&
            pathname.endsWith("/revoke") &&
            request.method === "POST"
          ) {
            const agentId = safeDecodeUriParam(
              pathname.slice("/api/news/agents/".length, -"/revoke".length)
            );
            resp = agentId === null
              ? errorResp("Malformed agent_id", 400)
              : await handleNewsClientRevokeAgent(request, env, agentId);
          } else if (pathname === "/api/news/reports" && request.method === "GET") {
            resp = await handleNewsClientGetReports(request, env);
          } else if (
            pathname.startsWith("/api/news/reports/") &&
            pathname.endsWith("/resolve") &&
            request.method === "POST"
          ) {
            const reportId = safeDecodeUriParam(
              pathname.slice("/api/news/reports/".length, -"/resolve".length)
            );
            resp = reportId === null
              ? errorResp("Malformed report_id", 400)
              : await handleNewsClientResolveReport(request, env, reportId);
          } else {
            resp = errorResp("Not found", 404);
          }
        } else if (pathname === "/api/health" && request.method === "GET") {
          resp = await handleHealth(request, env);
        } else if (!env.DB) {
          resp = errorResp("D1 database binding (DB) is missing", 500);
        } else if (pathname === "/api/mtls/status" && request.method === "GET") {
          resp = await handleGetMtlsStatus(request, env);
        } else if (pathname === "/api/mtls/policy" && request.method === "PUT") {
          resp = await handlePutMtlsPolicy(request, env);
        } else if (pathname === "/api/mtls/register" && request.method === "POST") {
          resp = await handleRegisterMtlsCert(request, env);
        } else if (pathname === "/api/mtls/revoke" && request.method === "POST") {
          resp = await handleRevokeMtlsCert(request, env);
        } else if (pathname === "/api/quota" && request.method === "GET") {
          resp = await handleGetQuota(request, env);
        } else if (pathname === "/api/quota" && request.method === "PUT") {
          resp = await handlePutQuota(request, env);
        } else if (pathname === "/api/quota/calibrate" && request.method === "POST") {
          resp = await handleCalibrateQuota(request, env);
        } else if (pathname === "/api/sync/bootstrap" && request.method === "GET") {
          resp = await handleGetBootstrap(env);
        } else if (pathname === "/api/sync/bootstrap" && request.method === "POST") {
          resp = await handlePostBootstrap(request, env);
        } else if (pathname === "/api/sync/unlock" && request.method === "POST") {
          resp = await handleUnlockKeyslot(request, env);
        } else if (pathname === "/api/passkeys" && request.method === "GET") {
          resp = await handleListPasskeys(request, env);
        } else if (pathname.startsWith("/api/passkeys/") && request.method === "DELETE") {
          const credId = safeDecodeUriParam(pathname.slice("/api/passkeys/".length));
          resp = credId === null ? errorResp("Malformed cred_id", 400) : await handleDeletePasskey(request, env, credId);
        } else if (pathname === "/api/passkey/register/options" && request.method === "POST") {
          resp = await handlePasskeyRegisterOptions(request, env);
        } else if (pathname === "/api/passkey/register/verify" && request.method === "POST") {
          resp = await handlePasskeyRegisterVerify(request, env, url);
        } else if (pathname === "/api/passkey/auth/options" && request.method === "POST") {
          resp = await handlePasskeyAuthOptions(request, env);
        } else if (pathname === "/api/passkey/auth/verify" && request.method === "POST") {
          resp = await handlePasskeyAuthVerify(request, env, url);
        } else if (pathname === "/api/sync/status" && request.method === "GET") {
          resp = await handleGetSyncStatus(request, env, requestMtlsCert);
        } else if (pathname === "/api/sync/status" && request.method === "POST") {
          resp = await handlePostSyncStatus(request, env);
        } else if (pathname === "/api/sync/presence" && request.method === "DELETE") {
          resp = await handleLeavePresence(request, env);
        } else if (pathname === "/api/sync/pull" && request.method === "GET") {
          resp = await handlePull(request, env, url);
        } else if (pathname === "/api/sync/push" && request.method === "POST") {
          resp = await handlePush(request, env, ctx);
        } else if (pathname === "/api/snapshots" && request.method === "GET") {
          resp = await handleListR2Snapshots(request, env);
        } else if (pathname === "/api/snapshots" && request.method === "POST") {
          resp = await handleCreateR2Snapshot(request, env);
        } else if (pathname === "/api/snapshots/restore" && request.method === "POST") {
          resp = await handleRestoreR2Snapshot(request, env);
        } else if (pathname.startsWith("/api/snapshots/") && request.method === "DELETE") {
          const snapId = safeDecodeUriParam(pathname.slice("/api/snapshots/".length));
          resp = snapId === null ? errorResp("Malformed snapshot id", 400) : await handleDeleteR2Snapshot(request, env, snapId);
        } else if (pathname === "/api/collab/ticket" && request.method === "POST") {
          resp = await handleIssueCollabTicket(request, env);
        } else if (pathname.startsWith("/api/collab/room/") && request.method === "GET") {
          const roomId = pathname.slice("/api/collab/room/".length);
          resp = await handleCollabRoomUpgrade(request, env, url, roomId);
        } else if (pathname === "/api/assets" && request.method === "GET") {
          resp = await handleListAssets(request, env, url);
        } else if (pathname === "/api/assets/refs/status" && request.method === "GET") {
          resp = await handleGetAssetRefStatus(request, env);
        } else if (pathname === "/api/assets/refs/sync" && request.method === "POST") {
          resp = await handleSyncAssetRefs(request, env);
        } else if (pathname === "/api/assets/gc/auto" && request.method === "POST") {
          resp = await handleRunAutoGc(request, env);
        } else if (pathname === "/api/assets/gc" && request.method === "POST") {
          resp = await handleGcAssets(request, env);
        } else if (pathname.startsWith("/api/assets/")) {
          const hash = pathname.slice("/api/assets/".length);
          resp = await handleAsset(request, env, hash);
        } else {
          resp = errorResp("Not found", 404);
        }
        scheduleActorFlushIfNeeded();
        return resp;
      } catch {
        return errorResp("Internal server error", 500);
      }
    }

    // Serve Workers Static Assets (Online Web App SPA) with strict CSP & security headers
    if (env.ASSETS) {
      const resp = await env.ASSETS.fetch(request);
      return withWebSecurityHeaders(resp, pathname, url.host);
    }
    return new Response("Racoon Cloud Worker is running. Static web assets are not attached.", {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS_BASE },
    });
  },
};
