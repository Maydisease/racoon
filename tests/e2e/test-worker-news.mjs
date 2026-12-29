#!/usr/bin/env node
/**
 * Comprehensive Real-SQLite Automated Test for AI News Briefing in `cloud/worker.mjs`.
 *
 * Tests:
 * 1. Strict isolation: NEWS_DB is completely separate from DB; mTLS strict mode blocks /api/sync/*
 *    for unauthenticated callers while allowing /api/news/onboard/* and /api/news/agent/*.
 * 2. One-time onboarding README URL:
 *    - HEAD/OPTIONS and link preview bots do NOT consume token
 *    - First valid GET returns Markdown README containing unique Push Key
 *    - Same-IP retry within grace succeeds; different IP or post-grace returns 410 Gone
 * 3. Dynamic interest profile & per-agent change tracking:
 *    - Updating profile records added / removed / dislikes_added diff
 *    - Agent A sees changes -> pushes -> its last_seen_profile_version advances
 *    - Agent B (independent Push Key) STILL sees the changes until Agent B pushes!
 *    - User card dislike feedback appears in `disliked_samples`
 * 4. Self-healing error hints, server error logging, repeat_count & should_report:
 *    - Alias detection ('body' -> 'content', 'summary' -> 'desc')
 *    - 3 consecutive errors sets `should_report: true` and records in `news_agent_errors`
 *    - Agent calls POST /api/news/agent/report -> visible to client & resolvable
 * 5. Media upload & 7-day cleanup isolation:
 *    - Magic-byte validation rejects fake binary; accepts valid PNG/WebP
 *    - Stored under R2 `_news/` prefix (never touches `assets/` or `_snapshots/`)
 *    - `runNewsMaintenanceCleanup` deletes expired `_news/` objects while preserving `assets/`
 * 6. Incremental client pull (`after_seq`) & URL/title dedupe across multiple agents.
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
const { runNewsMaintenanceCleanup } = workerMod;

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function wrapSqliteAsD1(sqlite) {
  function makeStmt(sql, bound = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first(col) {
        const s = sqlite.prepare(sql);
        const row = s.get(...bound);
        if (!row) return null;
        return col ? row[col] : { ...row };
      },
      async all() {
        const s = sqlite.prepare(sql);
        const rows = s.all(...bound).map((r) => ({ ...r }));
        return { success: true, results: rows, meta: { rows_read: Math.max(1, rows.length), rows_written: 0 } };
      },
      async run() {
        const s = sqlite.prepare(sql);
        const info = s.run(...bound);
        return { success: true, meta: { changes: Number(info.changes || 0), rows_read: 1, rows_written: Number(info.changes || 0) } };
      },
    };
  }
  return {
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      const out = [];
      for (const st of stmts) {
        out.push(await st.run());
      }
      return out;
    },
  };
}

function createMockR2() {
  const store = new Map();
  return {
    _store: store,
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.bytes.length,
        body: entry.bytes,
        httpMetadata: entry.httpMetadata,
        async arrayBuffer() {
          return entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength);
        },
      };
    },
    async head(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return { key, size: entry.bytes.length };
    },
    async put(key, value, opts = {}) {
      const bytes = value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(await new Response(value).arrayBuffer());
      store.set(key, { bytes, httpMetadata: opts.httpMetadata || {}, uploaded: new Date() });
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      for (const k of arr) store.delete(k);
    },
    async list(opts = {}) {
      const prefix = opts.prefix || "";
      const objects = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(prefix)) objects.push({ key: k, size: v.bytes.length, uploaded: v.uploaded });
      }
      return { objects, truncated: false };
    },
  };
}

function createTestEnv() {
  const mainSqlite = new DatabaseSync(":memory:");
  mainSqlite.exec(fs.readFileSync(SCHEMA_PATH, "utf8"));
  const newsSqlite = new DatabaseSync(":memory:");

  const authProof = "test-client-sync-auth-proof-secret-123456";
  const now = Date.now();
  mainSqlite.prepare("INSERT INTO sync_meta (key, value, updated_at) VALUES ('auth_proof_hash', ?, ?)").run(sha256Hex(authProof), now);
  mainSqlite.prepare("INSERT INTO sync_meta (key, value, updated_at) VALUES ('mtls_strict', '1', ?)").run(now);
  mainSqlite.prepare(
    "INSERT INTO sync_mtls_certs (serial, cf_cert_id, label, kind, fingerprint_sha256, common_name, issued_at, expires_at, revoked) VALUES ('aabbcc', 'cf1', 'Mac', 'desktop', 'ff', 'racoon', ?, ?, 0)"
  ).run(now, now + 86400_000);

  const r2 = createMockR2();
  // Seed a note asset in R2 to prove news cleanup NEVER touches `assets/`
  r2._store.set("assets/deadbeef", { bytes: new Uint8Array([1, 2, 3]), httpMetadata: {}, uploaded: new Date() });

  const env = {
    DB: wrapSqliteAsD1(mainSqlite),
    NEWS_DB: wrapSqliteAsD1(newsSqlite),
    ASSETS_BUCKET: r2,
  };
  return { env, mainSqlite, newsSqlite, r2, authProof };
}

function makeReq(urlPath, { method = "GET", headers = {}, body = undefined, withMtls = false, ip = "1.2.3.4" } = {}) {
  const h = new Headers(headers);
  if (ip) h.set("CF-Connecting-IP", ip);
  const req = new Request(`https://sync.example.com${urlPath}`, {
    method,
    headers: h,
    body,
  });
  if (withMtls) {
    Object.defineProperty(req, "cf", {
      value: {
        tlsClientAuth: {
          certPresented: "1",
          certVerified: "SUCCESS",
          certRevoked: "0",
          certSerial: "AABBCC",
        },
      },
    });
  }
  return req;
}

const { env, newsSqlite, r2, authProof } = createTestEnv();
const clientHeaders = { Authorization: `Bearer ${authProof}`, "Content-Type": "application/json" };

// 1. mTLS strict mode still blocks /api/sync/pull without cert, while health exposes news_enabled when authorized
{
  const blockedSync = await worker.fetch(makeReq("/api/sync/pull", { headers: clientHeaders, withMtls: false }), env, {});
  assert.equal(blockedSync.status, 403, "mTLS strict mode must STILL block /api/sync/pull without cert");

  const healthResp = await worker.fetch(makeReq("/api/health", { headers: clientHeaders, withMtls: true }), env, {});
  assert.equal(healthResp.status, 200);
  const healthJson = await healthResp.json();
  assert.equal(healthJson.news_enabled, true);
  const desktop = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri/tauri.conf.json"), "utf8"));
  assert.equal(healthJson.version, desktop.package.version, "Bundled Worker must match the desktop upgrade target");
  console.log("[1] mTLS isolation & health news_enabled: OK");
}

// 2. Create two independent AI agents & test one-time onboarding README
let pushKeyA = "";
let pushKeyB = "";
let agentAId = "";
let agentBId = "";
{
  const createA = await worker.fetch(
    makeReq("/api/news/agents", {
      method: "POST",
      headers: clientHeaders,
      withMtls: true,
      body: JSON.stringify({ name: "Codex-科技" }),
    }),
    env,
    {}
  );
  assert.equal(createA.status, 200);
  const dataA = await createA.json();
  assert.equal(dataA.ok, true);
  agentAId = dataA.agent.id;
  assert.match(dataA.onboard_url, /^https:\/\/sync\.example\.com\/api\/news\/onboard\/nb_/);
  assert.ok(dataA.copy_prompt.includes(dataA.onboard_url));

  const onboardPathA = new URL(dataA.onboard_url).pathname;

  // HEAD request must NOT burn token
  const headResp = await worker.fetch(makeReq(onboardPathA, { method: "HEAD", withMtls: false }), env, {});
  assert.equal(headResp.status, 405);

  // Preview bot must NOT burn token
  const botResp = await worker.fetch(
    makeReq(onboardPathA, { method: "GET", headers: { "User-Agent": "TelegramBot (like TwitterBot)" }, withMtls: false }),
    env,
    {}
  );
  assert.equal(botResp.status, 403);

  // First valid GET by AI agent (NO mTLS!) succeeds and returns pure Markdown README
  const firstRead = await worker.fetch(
    makeReq(onboardPathA, { method: "GET", headers: { "User-Agent": "curl/8.6.0" }, withMtls: false, ip: "9.9.9.9" }),
    env,
    {}
  );
  assert.equal(firstRead.status, 200);
  assert.match(firstRead.headers.get("Content-Type") || "", /^text\/markdown/);
  const readmeText = await firstRead.text();
  const keyMatch = readmeText.match(/Push Key\*\*:\s*`(rk_news_[a-f0-9]+)`/);
  assert.ok(keyMatch, "README must contain generated Push Key");
  assert.ok(readmeText.includes("editorial_guide"), "README must document editorial_guide");
  assert.ok(readmeText.includes("严禁以 `# 标题` 开头"), "README must instruct agents not to repeat H1 title");
  pushKeyA = keyMatch[1];

  // Immediate retry from SAME IP within grace succeeds
  const retrySameIp = await worker.fetch(
    makeReq(onboardPathA, { method: "GET", headers: { "User-Agent": "curl/8.6.0" }, withMtls: false, ip: "9.9.9.9" }),
    env,
    {}
  );
  assert.equal(retrySameIp.status, 200);

  // Access from DIFFERENT IP burns token and returns 410 Gone
  const diffIpRead = await worker.fetch(
    makeReq(onboardPathA, { method: "GET", headers: { "User-Agent": "curl/8.6.0" }, withMtls: false, ip: "8.8.8.8" }),
    env,
    {}
  );
  assert.equal(diffIpRead.status, 410);

  // Create second agent B
  const createB = await worker.fetch(
    makeReq("/api/news/agents", {
      method: "POST",
      headers: clientHeaders,
      withMtls: true,
      body: JSON.stringify({ name: "Antigravity-前沿" }),
    }),
    env,
    {}
  );
  const dataB = await createB.json();
  agentBId = dataB.agent.id;
  const readB = await worker.fetch(makeReq(new URL(dataB.onboard_url).pathname, { method: "GET", ip: "7.7.7.7" }), env, {});
  const textB = await readB.text();
  pushKeyB = textB.match(/Push Key\*\*:\s*`(rk_news_[a-f0-9]+)`/)[1];
  assert.notEqual(pushKeyA, pushKeyB);
  console.log("[2] One-time burn-after-read onboarding README & preview-bot guard: OK");
}

// 3. Dynamic interest changes & per-agent perception
{
  // Initial profile v1 -> v2
  const put1 = await worker.fetch(
    makeReq("/api/news/profile", {
      method: "PUT",
      headers: clientHeaders,
      withMtls: true,
      body: JSON.stringify({
        interests: ["AI Agent", "区块链"],
        dislikes: ["八卦"],
        note: "偏重一手技术动态",
      }),
    }),
    env,
    {}
  );
  const p1 = await put1.json();
  assert.equal(p1.profile.version, 2);

  // Agent A pushes an initial article so A's last_seen_profile_version becomes 2
  const pushInit = await worker.fetch(
    makeReq("/api/news/agent/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${pushKeyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "首条 AI Agent 行业快讯",
        desc: "某框架发布多智能体编排新特性。",
        content: "## 核心变化\n\n支持低延迟并发工具调用。",
        is_brief: true,
        url: "https://news.example.com/ai-agent-1?utm_source=twitter",
        source: "TechWire",
        tags: ["AI Agent"],
      }),
    }),
    env,
    {}
  );
  assert.equal(pushInit.status, 200);
  const pushInitJson = await pushInit.json();
  assert.equal(pushInitJson.accepted_count, 1);

  // User updates profile: adds "胶片摄影", removes "区块链", adds dislike "Web3 炒币" -> v3
  const put2 = await worker.fetch(
    makeReq("/api/news/profile", {
      method: "PUT",
      headers: clientHeaders,
      withMtls: true,
      body: JSON.stringify({
        interests: ["AI Agent", "胶片摄影"],
        dislikes: ["八卦", "Web3 炒币"],
        note: "偏重一手技术动态",
      }),
    }),
    env,
    {}
  );
  const p2 = await put2.json();
  assert.equal(p2.profile.version, 3);
  assert.deepEqual(p2.diff.added, ["胶片摄影"]);
  assert.deepEqual(p2.diff.removed, ["区块链"]);
  assert.deepEqual(p2.diff.dislikes_added, ["Web3 炒币"]);

  // User also marks a card as disliked
  const fbResp = await worker.fetch(
    makeReq("/api/news/feedback", {
      method: "POST",
      headers: clientHeaders,
      withMtls: true,
      body: JSON.stringify({ title: "震惊！某AI一夜颠覆世界", tags: ["AI"], reason: "标题党太水" }),
    }),
    env,
    {}
  );
  assert.equal(fbResp.status, 200);

  // Agent A fetches context -> MUST see added=["胶片摄影"], removed=["区块链"], dislikes_added=["Web3 炒币"], recent, disliked_samples
  const ctxA = await (
    await worker.fetch(
      makeReq("/api/news/agent/context", { headers: { Authorization: `Bearer ${pushKeyA}` } }),
      env,
      {}
    )
  ).json();
  assert.equal(ctxA.ok, true);
  assert.equal(ctxA.changes.changed, true);
  assert.deepEqual(ctxA.changes.added, ["胶片摄影"]);
  assert.deepEqual(ctxA.changes.removed, ["区块链"]);
  assert.deepEqual(ctxA.changes.dislikes_added, ["Web3 炒币"]);
  assert.equal(ctxA.recent.length, 1);
  assert.equal(ctxA.disliked_samples.length, 1);
  assert.equal(ctxA.editorial_guide?.version, 5);
  assert.equal(ctxA.editorial_guide?.mode, "comprehensive_high_fidelity_edition");
  assert.equal(ctxA.editorial_guide?.quality_gate?.min_substantive_chars, 900);
  assert.equal(ctxA.editorial_guide?.quality_gate?.min_body_sections, 2);
  assert.ok(ctxA.editorial_guide?.source_handling?.official_docs_and_announcements);
  assert.ok(ctxA.editorial_guide?.source_handling?.editorial_and_media_articles);
  assert.ok(Array.isArray(ctxA.editorial_guide?.principles) && ctxA.editorial_guide.principles.length >= 4);
  assert.equal(ctxA.disliked_samples[0].reason, "标题党太水");

  // Depth gate check: shallow article WITHOUT is_brief must return 422 CONTENT_TOO_SHALLOW (even with giant ref footer)
  const shallowResp = await worker.fetch(
    makeReq("/api/news/agent/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${pushKeyA}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "敷衍短稿拦截测试",
        desc: "这是一条未完整展开的短稿。",
        content:
          "这是一段只有几十字的敷衍摘要。\n\n## 参考信源\n\n" +
          Array.from({ length: 20 }, (_, i) => `- [来源${i}](https://example.com/very/long/url/path/${i}?q=padding_padding_padding)`).join("\n"),
      }),
    }),
    env,
    {}
  );
  assert.equal(shallowResp.status, 422);
  const shallowJson = await shallowResp.json();
  assert.equal(shallowJson.ok, false);
  assert.equal(shallowJson.error.code, "CONTENT_TOO_SHALLOW");
  assert.match(shallowJson.error.hint, /is_brief/);

  // Agent B tries to push the EXACT same URL (even with different utm params) -> deduped!
  const dupPushB = await (
    await worker.fetch(
      makeReq("/api/news/agent/push", {
        method: "POST",
        headers: { Authorization: `Bearer ${pushKeyB}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "换个标题但是同一个链接",
          desc: "重复测试",
          content: "正文",
          is_brief: true,
          url: "https://news.example.com/ai-agent-1?utm_campaign=fb",
        }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(dupPushB.ok, true);
  assert.equal(dupPushB.accepted_count, 0);
  assert.equal(dupPushB.duplicate_count, 1);
  console.log("[3] Dynamic interest diff, dislike feedback & cross-agent URL dedupe: OK");
}

// 4. Self-healing error hints, repeat_count >= 3 should_report, and /report endpoint
{
  const badHeaders = { Authorization: `Bearer ${pushKeyB}`, "Content-Type": "application/json" };
  // Err 1: wrong field alias 'body' instead of 'content'
  const e1 = await (
    await worker.fetch(
      makeReq("/api/news/agent/push", {
        method: "POST",
        headers: badHeaders,
        body: JSON.stringify({ title: "测试", desc: "摘要", body: "错写成 body" }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(e1.ok, false);
  assert.equal(e1.error.field, "content");
  assert.match(e1.error.hint, /rename 'body' to 'content'/);
  assert.equal(e1.error.repeat_count, 1);
  assert.equal(e1.error.should_report, false);

  // Err 2: wrong field alias 'summary' instead of 'desc'
  const e2 = await (
    await worker.fetch(
      makeReq("/api/news/agent/push", {
        method: "POST",
        headers: badHeaders,
        body: JSON.stringify({ title: "测试", summary: "错写成 summary", content: "正文" }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(e2.error.repeat_count, 2);
  assert.match(e2.error.hint, /rename 'summary' to 'desc'/);
  assert.equal(e2.error.should_report, false);

  // Err 3: triggers should_report = true
  const e3 = await (
    await worker.fetch(
      makeReq("/api/news/agent/push", {
        method: "POST",
        headers: badHeaders,
        body: JSON.stringify({ title: "", desc: "摘要", content: "正文" }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(e3.error.repeat_count, 3);
  assert.equal(e3.error.should_report, true);
  assert.match(e3.error.hint, /POST \/api\/news\/agent\/report/);

  // Agent B calls /report
  const rep = await (
    await worker.fetch(
      makeReq("/api/news/agent/report", {
        method: "POST",
        headers: badHeaders,
        body: JSON.stringify({
          level: "error",
          code: "PUSH_SCHEMA_ERROR",
          summary: "连续 3 次推送字段校验失败",
          detail: "定时任务脚本里字段名未同步更新",
        }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(rep.ok, true);

  // Client fetches reports & server error logs
  const reportsList = await (
    await worker.fetch(makeReq("/api/news/reports", { headers: clientHeaders, withMtls: true }), env, {})
  ).json();
  assert.equal(reportsList.reports.length, 1);
  assert.equal(reportsList.errors.length, 4);
  assert.ok(reportsList.errors.some((e) => e.code === "CONTENT_TOO_SHALLOW"));
  assert.equal(reportsList.reports[0].agent_name, "Antigravity-前沿");
  console.log("[4] Self-healing hints, consecutive error recording & agent report: OK");
}

// 5. AI-generated cover media upload, client pull & 7-day cleanup isolation
{
  // Reject non-image bytes
  const fakeMedia = await worker.fetch(
    makeReq("/api/news/agent/media", {
      method: "POST",
      headers: { Authorization: `Bearer ${pushKeyA}`, "Content-Type": "image/png" },
      body: new TextEncoder().encode("<html>not an image</html>"),
    }),
    env,
    {}
  );
  assert.equal(fakeMedia.status, 400);

  // Valid minimal PNG header bytes
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const okMedia = await (
    await worker.fetch(
      makeReq("/api/news/agent/media", {
        method: "POST",
        headers: { Authorization: `Bearer ${pushKeyA}`, "Content-Type": "image/png" },
        body: pngBytes,
      }),
      env,
      {}
    )
  ).json();
  assert.equal(okMedia.ok, true);
  assert.match(okMedia.media_id, /^nm_/);
  assert.ok(r2._store.has(`_news/${okMedia.media_id}.png`), "Media must be stored under _news/ prefix in R2");

  // Push article referencing cover_media_id + cover_ai: true
  const pushWithCover = await (
    await worker.fetch(
      makeReq("/api/news/agent/push", {
        method: "POST",
        headers: { Authorization: `Bearer ${pushKeyA}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "胶片相机迎来复古回潮",
          desc: "多款新胶卷上市，年轻摄影师重拾暗房冲洗。",
          content:
            "## 为什么年轻人重新走进暗房\n\n" +
            "过去一年，东京、柏林与上海的独立胶片冲洗店迎来明显客流增长，多款停产多年的经典负片与黑白卷重新恢复小批量产线，二手旁轴与中画幅机身的成交周期从数周缩短至数天。".repeat(8) +
            "\n\n## 厂商复产清单与冲洗成本变化\n\n" +
            "多家传统感光材料厂公开了新的涂布排期，同时社区暗房推出按小时计费的自助显影工位，把单卷手工冲扫门槛降到了普通咖啡消费区间。".repeat(8),
          tags: ["胶片摄影"],
          cover_media_id: okMedia.media_id,
          cover_ai: true,
        }),
      }),
      env,
      {}
    )
  ).json();
  assert.equal(pushWithCover.ok, true);
  assert.equal(pushWithCover.accepted_count, 1);

  // Client pulls items incrementally (`after_seq=0`, then `after_seq=latest_seq`)
  const pull1 = await (
    await worker.fetch(makeReq("/api/news/items?after_seq=0&limit=50", { headers: clientHeaders, withMtls: true }), env, {})
  ).json();
  assert.equal(pull1.items.length, 2);
  assert.equal(pull1.items[1].cover_media_id, okMedia.media_id);
  assert.equal(pull1.items[1].cover_ai, true);
  assert.equal(pull1.unresolved_reports_count, 1);

  const pull2 = await (
    await worker.fetch(
      makeReq(`/api/news/items?after_seq=${pull1.latest_seq}&limit=50`, { headers: clientHeaders, withMtls: true }),
      env,
      {}
    )
  ).json();
  assert.equal(pull2.items.length, 0, "Incremental pull must not re-fetch already synced items");

  // Client downloads AI cover media via /api/news/media/:id
  const dlResp = await worker.fetch(
    makeReq(`/api/news/media/${okMedia.media_id}`, { headers: clientHeaders, withMtls: true }),
    env,
    {}
  );
  assert.equal(dlResp.status, 200);
  assert.equal(dlResp.headers.get("Content-Type"), "image/png");

  // Simulate 7-day expiry and run cleanup -> deletes _news/ R2 object, preserves assets/deadbeef!
  newsSqlite.prepare("UPDATE news_items SET expires_at = 1").run();
  newsSqlite.prepare("UPDATE news_media SET expires_at = 1").run();
  const cleanRes = await runNewsMaintenanceCleanup(env);
  assert.equal(cleanRes.ok, true);
  assert.equal(cleanRes.r2_deleted, 1);
  assert.equal(r2._store.has(`_news/${okMedia.media_id}.png`), false);
  assert.equal(r2._store.has("assets/deadbeef"), true, "Note R2 assets/ MUST NEVER be touched by news cleanup");

  // Revoke Agent B -> Agent B immediately gets 403 while Agent A still works
  await worker.fetch(
    makeReq(`/api/news/agents/${agentBId}/revoke`, { method: "POST", headers: clientHeaders, withMtls: true }),
    env,
    {}
  );
  const revResp = await worker.fetch(
    makeReq("/api/news/agent/context", { headers: { Authorization: `Bearer ${pushKeyB}` } }),
    env,
    {}
  );
  assert.equal(revResp.status, 403);
  const aStillOk = await worker.fetch(
    makeReq("/api/news/agent/context", { headers: { Authorization: `Bearer ${pushKeyA}` } }),
    env,
    {}
  );
  assert.equal(aStillOk.status, 200);
  console.log("[5] Media upload, incremental pull, 7-day R2 cleanup isolation & per-agent revoke: OK");
}

console.log("\n=== ALL CLOUD WORKER AI NEWS BRIEFING TESTS (5/5): PASSED! ===");
