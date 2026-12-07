import Cocoa
import WebKit

func option(_ name: String, _ fallback: String) -> String {
    let args = CommandLine.arguments
    guard let idx = args.firstIndex(of: "--" + name), idx + 1 < args.count else { return fallback }
    return args[idx + 1]
}

struct ProcessStats {
    var totalRssMB: Double = 0
    var totalCpuPct: Double = 0
    var webContentRssMB: Double = 0
    var gpuRssMB: Double = 0
    var webContentCpuPct: Double = 0
    var gpuCpuPct: Double = 0
}

func listWebKitHelperPids() -> Set<Int32> {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/bin/ps")
    task.arguments = ["-ax", "-o", "pid=,comm="]
    let pipe = Pipe()
    task.standardOutput = pipe
    task.standardError = FileHandle.nullDevice
    do { try task.run() } catch { return [] }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard let text = String(data: data, encoding: .utf8) else { return [] }
    var out = Set<Int32>()
    for line in text.split(separator: "\n") {
        let parts = line.split(maxSplits: 1, omittingEmptySubsequences: true, whereSeparator: { $0 == " " || $0 == "\t" })
        if parts.count == 2, let pid = Int32(parts[0]) {
            let comm = String(parts[1])
            if comm.contains("com.apple.WebKit.WebContent") || comm.contains("com.apple.WebKit.GPU") {
                out.insert(pid)
            }
        }
    }
    return out
}

func samplePids(_ targetPids: Set<Int32>) -> ProcessStats {
    if targetPids.isEmpty { return ProcessStats() }
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/bin/ps")
    task.arguments = ["-p", targetPids.map(String.init).joined(separator: ","), "-o", "pid=,%cpu=,rss=,comm="]
    let pipe = Pipe()
    task.standardOutput = pipe
    task.standardError = FileHandle.nullDevice
    do { try task.run() } catch { return ProcessStats() }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard let text = String(data: data, encoding: .utf8) else { return ProcessStats() }
    var stats = ProcessStats()
    for line in text.split(separator: "\n") {
        let parts = line.split(maxSplits: 3, omittingEmptySubsequences: true, whereSeparator: { $0 == " " || $0 == "\t" })
        if parts.count < 4 { continue }
        let cpu = Double(parts[1]) ?? 0
        let rssMB = (Double(parts[2]) ?? 0) / 1024.0
        let comm = String(parts[3])
        stats.totalRssMB += rssMB
        stats.totalCpuPct += cpu
        if comm.contains("WebContent") {
            stats.webContentRssMB += rssMB
            stats.webContentCpuPct += cpu
        } else if comm.contains("GPU") {
            stats.gpuRssMB += rssMB
            stats.gpuCpuPct += cpu
        }
    }
    return stats
}

let bootstrapJS = #"""
(() => {
  const BRIDGE = '__BRIDGE__';
  const MODE = '__MODE__';
  const COUNT = __COUNT__;
  const native = window.webkit.messageHandlers.bench;
  const realFetch = window.fetch.bind(window);
  let eventId = 0;

  window.__TAURI_METADATA__ = { __windows: [{ label: 'MAIN' }], __currentWindow: { label: 'MAIN' } };

  const ipcTimings = {};
  window.__WB_IPC_TIMINGS__ = ipcTimings;

  window.__TAURI_IPC__ = (message) => {
    const { cmd, callback, error, ...args } = message;
    if (cmd === 'tauri') {
      Promise.resolve(++eventId).then((res) => window['_' + callback]?.(res));
      return;
    }
    if (cmd.startsWith('whiteboard_') && BRIDGE) {
      const t0 = performance.now();
      realFetch(BRIDGE, {
        method: 'POST',
        body: JSON.stringify({ cmd, args }),
      })
        .then((r) => r.json())
        .then((reply) => {
          const wallMs = +(performance.now() - t0).toFixed(1);
          if (!ipcTimings[cmd]) ipcTimings[cmd] = [];
          ipcTimings[cmd].push({ wallMs, rustMs: reply.rustMs ?? null });
          if ('ok' in reply) window['_' + callback]?.(reply.ok);
          else window['_' + error]?.(String(reply.err));
        })
        .catch((err) => window['_' + error]?.(String(err)));
      return;
    }
    Promise.resolve(JSON.stringify({ code: 1, message: '', data: [] }))
      .then((res) => window['_' + callback]?.(res));
  };

  // Frame timing collector driven directly from native AppKit input phases
  let rAFActive = false;
  let frameDts = [];
  let lastTs = 0;
  function rAFLoop(ts) {
    if (!rAFActive) return;
    if (lastTs > 0) {
      const dt = ts - lastTs;
      if (dt > 0 && dt < 10000) frameDts.push(dt);
    }
    lastTs = ts;
    requestAnimationFrame(rAFLoop);
  }

  window.__WB_GUI_START_MEASURE__ = () => {
    frameDts = [];
    lastTs = 0;
    rAFActive = true;
    requestAnimationFrame(rAFLoop);
    return 'started';
  };

  window.__WB_GUI_STOP_MEASURE__ = () => {
    rAFActive = false;
    const dts = frameDts.slice();
    const domNodes = document.querySelectorAll('.wb-world .wb-node').length;
    const totalDom = document.querySelectorAll('*').length;
    if (!dts.length) {
      return JSON.stringify({
        frames: 0, avgFps: 0, avgFrameMs: 0, p95FrameMs: 0, maxFrameMs: 0,
        jankGt20: 0, jankGt33: 0, domNodes, totalDom, focused: document.hasFocus(), dpr: devicePixelRatio,
      });
    }
    const sorted = [...dts].sort((a, b) => a - b);
    const sum = dts.reduce((a, b) => a + b, 0);
    const avgMs = sum / dts.length;
    return JSON.stringify({
      frames: dts.length,
      avgFps: +(1000 / avgMs).toFixed(1),
      avgFrameMs: +avgMs.toFixed(2),
      p50FrameMs: +sorted[Math.floor(sorted.length * 0.5)].toFixed(2),
      p95FrameMs: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2),
      maxFrameMs: +sorted[sorted.length - 1].toFixed(2),
      jankGt20: dts.filter((d) => d > 20).length,
      jankGt33: dts.filter((d) => d > 33.3).length,
      domNodes,
      totalDom,
      focused: document.hasFocus(),
      dpr: devicePixelRatio,
      viewport: [Math.round(window.innerWidth), Math.round(window.innerHeight)],
    });
  };

  window.__WB_GUI_PROBE_STAGE__ = () => {
    const stage = document.querySelector('.wb-stage');
    if (!stage) return JSON.stringify({ ready: false });
    const r = stage.getBoundingClientRect();
    const heroSingle = document.querySelector('.wb-node[data-node-id="hero-single"]');
    const heroFrame = document.querySelector('.wb-node[data-node-id="hero-frame"]');
    const sr = heroSingle ? heroSingle.getBoundingClientRect() : null;
    const fr = heroFrame ? heroFrame.getBoundingClientRect() : null;
    const penBtn = document.querySelector('.wb-dock button[data-tip*="手绘批注"]');
    const pr = penBtn ? penBtn.getBoundingClientRect() : null;
    const seHandle = document.querySelector('.wb-node[data-node-id="hero-single"] .wb-resize-handle.handle-se');
    const hr = seHandle ? seHandle.getBoundingClientRect() : null;
    return JSON.stringify({
      ready: true,
      focused: document.hasFocus(),
      dpr: devicePixelRatio,
      stage: { x: r.left, y: r.top, w: r.width, h: r.height },
      single: sr ? { x: sr.left + Math.min(sr.width / 2, 180), y: sr.top + Math.min(sr.height / 2, 120), left: sr.left, top: sr.top, w: sr.width, h: sr.height } : null,
      singleSeHandle: hr ? { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 } : null,
      frame: fr ? { x: fr.left + 44, y: fr.top + 14, left: fr.left, top: fr.top } : null,
      penBtn: pr ? { x: pr.left + pr.width / 2, y: pr.top + pr.height / 2 } : null,
      domNodes: document.querySelectorAll('.wb-world .wb-node').length,
      totalDom: document.querySelectorAll('*').length,
      imgLoaded: Array.from(document.querySelectorAll('.wb-image-el')).filter((img) => img.complete && img.naturalWidth > 0).length,
    });
  };

  window.__WB_GUI_SEED_BOARD__ = async () => {
    const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAW0lEQVR4nO3PMQ0AAAjDsO0f2jPwBB1E05p76d2qAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIC/w4t4gABq0p6SwAAAABJRU5ErkJggg==';
    const callBridge = async (cmd, args) => {
      const r = await realFetch(BRIDGE, { method: 'POST', body: JSON.stringify({ cmd, args }) });
      const j = await r.json();
      if ('err' in j) throw new Error(String(j.err));
      return j;
    };

    if (MODE === 'heavy') {
      // Generate REAL high-res 4K (3840x2160) & 6K (5760x3240) rich textured images and persist via Rust SQLite/asset store
      const makeHiResAsset = async (w, h, seed) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, `hsl(${(seed * 53) % 360}, 48%, 16%)`);
        g.addColorStop(0.5, `hsl(${(seed * 53 + 90) % 360}, 52%, 22%)`);
        g.addColorStop(1, `hsl(${(seed * 53 + 180) % 360}, 45%, 14%)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // High-frequency detail so JPEG/PNG is realistically large (multi-MB) and non-trivial to decode/scale
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = `hsla(${(seed * 41 + i * 17) % 360}, 70%, 58%, 0.22)`;
          const rx = ((i * 997 + seed * 313) % w);
          const ry = ((i * 613 + seed * 577) % h);
          const rw = 40 + ((i * 37) % 320);
          const rh = 30 + ((i * 53) % 240);
          ctx.fillRect(rx, ry, rw, rh);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = 'bold 140px -apple-system, sans-serif';
        ctx.fillText(`MEGA IMAGE #${seed + 1} (${w}x${h})`, 140, 260);
        const dataUrl = c.toDataURL('image/jpeg', 0.92);
        const b64 = dataUrl.split('base64,')[1] || '';
        const res = await callBridge('whiteboard_save_asset', { base64: b64, ext: 'jpg' });
        return { assetId: res.ok.asset_id, w, h, bytes: Math.round((b64.length * 3) / 4) };
      };

      const makeHugeLog = (lines) => {
        const out = [];
        for (let i = 0; i < lines; i++) {
          out.push(
            `{"elapsed_ms":${1200 + i * 17},"step":"调用工具 query_asset_service_list 获取 IP 10.12.${i % 255}.${(i * 7) % 255} 的资产端口与进程拓扑详情","payload":{"run_id":"run_id_c5d5ccaf","seq":${i},"type":"tool_result","nodes":["gateway","auth-svc","worker-${i % 16}"],"timestamp":"2026-11-27T14:${String(i % 60).padStart(2, '0')}:${String((i * 3) % 60).padStart(2, '0')}.234567+08:00"}}`
          );
        }
        return out.join('\n');
      };

      const makeHugeCode = (blocks) => {
        const out = [];
        for (let i = 0; i < blocks; i++) {
          out.push(
`export class PipelineWorker${i}<T extends Record<string, unknown>> {
  private readonly cache = new Map<string, { payload: T; expiresAt: number; retries: number }>();
  constructor(private readonly endpoint: string, private readonly timeoutMs = ${3000 + i * 10}) {}
  async dispatch(batch: ReadonlyArray<T>, signal?: AbortSignal): Promise<{ accepted: number; latencyMs: number }> {
    const started = performance.now();
    let accepted = 0;
    for (const item of batch) {
      if (signal?.aborted) throw new Error('PipelineWorker${i} aborted at ' + accepted);
      const key = JSON.stringify(item).slice(0, 64);
      const hit = this.cache.get(key);
      if (!hit || hit.expiresAt < Date.now()) {
        this.cache.set(key, { payload: item, expiresAt: Date.now() + this.timeoutMs, retries: 0 });
        accepted++;
      }
    }
    return { accepted, latencyMs: +(performance.now() - started).toFixed(2) };
  }
}`
          );
        }
        return out.join('\n\n');
      };

      const makeHugeMarkdown = (sections) => {
        const out = ['# 超大架构设计文档（压力测试）\n\n> 包含大量标题、表格、嵌套列表与语法高亮代码块。\n'];
        for (let i = 0; i < sections; i++) {
          out.push(
`## 第 ${i + 1} 章：分布式白板渲染管线与内存策略
- **视口裁剪**：保留 240px 挂载边界与 400px 迟滞卸载边界，避免边界抖动。
- **异步解码**：对 \`3840x2160\` 与 \`5760x3240\` 超清图像执行解码隔离，防止主线程阻塞。

| 模块 | 节点类型 | 数据规模 | 目标帧率 | 备注 |
| --- | --- | --- | --- | --- |
| Sticky | 便签日志 | 120 KB JSON | 60 FPS | 滚动与缩放无丢帧 |
| Code | 高亮代码 | 3,000 行 TS | 60 FPS | 语法高亮缓存复用 |
| Image | 4K/6K 大图 | 33–74 MB RGBA | 60 FPS | GPU 纹理平滑缩放 |

\`\`\`typescript
interface RenderBudget${i} { frameBudgetMs: 16.67; maxDomNodes: 140; chunkSize: 4; }
const budget${i}: RenderBudget${i} = { frameBudgetMs: 16.67, maxDomNodes: 140, chunkSize: 4 };
\`\`\`
`
          );
        }
        return out.join('\n');
      };

      const hiResAssets = [];
      let totalAssetBytes = 0;
      for (let i = 0; i < 6; i++) {
        const w = i < 2 ? 5760 : 3840;
        const h = i < 2 ? 3240 : 2160;
        const a = await makeHiResAsset(w, h, i);
        hiResAssets.push(a);
        totalAssetBytes += a.bytes;
      }

      const nodes = [];
      const edges = [];
      const strokes = [];
      const now = Date.now();

      // 1. Hero giant sticky (like user's screenshot: 1180x620px with ~100KB dense JSON logs!)
      nodes.push({
        id: 'hero-single',
        type: 'sticky',
        x: -640,
        y: -310,
        width: 820,
        height: 520,
        zIndex: 30,
        data: { color: 'sky', fontSize: 12, textAlign: 'left', verticalAlign: 'top', text: makeHugeLog(380) },
      });

      // 2. Hero 6K mega image right next to it
      nodes.push({
        id: 'hero-img-6k',
        type: 'image',
        x: 240,
        y: -310,
        width: 520,
        height: 300,
        zIndex: 31,
        data: {
          assetId: hiResAssets[0].assetId,
          name: 'ultra_6k_architecture.jpg',
          naturalWidth: hiResAssets[0].w,
          naturalHeight: hiResAssets[0].h,
          rounded: true,
          shadow: true,
        },
      });

      // 3. Hero giant syntax-highlighted code card (~115KB / ~2,400 lines TS)
      nodes.push({
        id: 'hero-code-huge',
        type: 'code',
        x: 240,
        y: 20,
        width: 520,
        height: 320,
        zIndex: 32,
        data: {
          title: 'MegaPipelineWorker.ts (2,400 lines)',
          language: 'typescript',
          code: makeHugeCode(140),
          accent: '#A78BFA',
        },
      });

      // 4. Hero giant Markdown card (~85KB rich markdown with tables + code blocks)
      nodes.push({
        id: 'hero-md-huge',
        type: 'markdown',
        x: -640,
        y: 250,
        width: 820,
        height: 360,
        zIndex: 33,
        data: {
          title: '超大架构设计文档 (85 KB Markdown)',
          accent: '#5CB8F6',
          markdown: makeHugeMarkdown(75),
        },
      });

      // 5. Hero Frame containing heavy mega-content children (for group drag + live edges!)
      nodes.push({
        id: 'hero-frame',
        type: 'frame',
        x: 840,
        y: -340,
        width: 920,
        height: 760,
        zIndex: 2,
        data: {
          title: '超大内容分组区域（6K图片 + 大代码 + 大日志 + 250项清单）',
          tint: 'rgba(92, 184, 246, 0.08)',
          border: 'rgba(92, 184, 246, 0.38)',
          accent: '#5CB8F6',
        },
      });
      nodes.push({
        id: 'frame-heavy-img',
        type: 'image',
        x: 870,
        y: -290,
        width: 420,
        height: 250,
        zIndex: 40,
        groupId: 'hero-heavy-grp',
        data: { assetId: hiResAssets[1].assetId, name: 'group_6k_photo.jpg', naturalWidth: hiResAssets[1].w, naturalHeight: hiResAssets[1].h, rounded: true, shadow: true },
      });
      nodes.push({
        id: 'frame-heavy-code',
        type: 'code',
        x: 1310,
        y: -290,
        width: 420,
        height: 250,
        zIndex: 41,
        groupId: 'hero-heavy-grp',
        data: { title: 'GroupMegaEngine.ts', language: 'typescript', code: makeHugeCode(90), accent: '#A78BFA' },
      });
      nodes.push({
        id: 'frame-heavy-log',
        type: 'shape',
        x: 870,
        y: -10,
        width: 420,
        height: 390,
        zIndex: 42,
        groupId: 'hero-heavy-grp',
        data: { shape: 'rounded', text: makeHugeLog(220), fill: 'rgba(56,139,253,0.18)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 12, textColor: '#EEF4FC', textAlign: 'left', verticalAlign: 'top' },
      });
      const hugeChecklist = [];
      for (let i = 0; i < 220; i++) {
        hugeChecklist.push({ id: 'hc-' + i, text: `超大清单压测任务 #${i + 1} — 验证长列表渲染、缩放与滚动性能`, done: i % 3 === 0 });
      }
      nodes.push({
        id: 'frame-heavy-checklist',
        type: 'checklist',
        x: 1310,
        y: -10,
        width: 420,
        height: 390,
        zIndex: 43,
        groupId: 'hero-heavy-grp',
        data: { title: '220 项超大待办清单', accent: '#4AD2A2', items: hugeChecklist },
      });

      // 6. Surrounding ring of 24 MORE mega-content cards (so panning / fast-scroll constantly crosses heavy mount/unmount boundaries!)
      for (let i = 0; i < 24; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const bx = -1800 + col * 920;
        const by = (row < 2 ? -1450 + row * 520 : 760 + (row - 2) * 520);
        const kind = i % 4;
        const id = 'mega-ring-' + i;
        if (kind === 0) {
          const a = hiResAssets[2 + (i % 4)];
          nodes.push({
            id, type: 'image', x: bx, y: by, width: 640, height: 380, zIndex: 60 + i,
            data: { assetId: a.assetId, name: `4k_ring_${i}.jpg`, naturalWidth: a.w, naturalHeight: a.h, rounded: true, shadow: true },
          });
        } else if (kind === 1) {
          nodes.push({
            id, type: 'code', x: bx, y: by, width: 680, height: 400, zIndex: 60 + i,
            data: { title: `RingService_${i}.ts (1,500 lines)`, language: 'typescript', code: makeHugeCode(90), accent: '#A78BFA' },
          });
        } else if (kind === 2) {
          nodes.push({
            id, type: 'markdown', x: bx, y: by, width: 680, height: 400, zIndex: 60 + i,
            data: { title: `超大文档 #${i}`, accent: '#5CB8F6', markdown: makeHugeMarkdown(55) },
          });
        } else {
          nodes.push({
            id, type: 'sticky', x: bx, y: by, width: 720, height: 420, zIndex: 60 + i,
            data: { color: ['amber', 'sky', 'slate', 'violet'][i % 4], fontSize: 12, textAlign: 'left', verticalAlign: 'top', text: makeHugeLog(280) },
          });
        }
      }

      // Connect hero mega nodes & frame with live bezier edges!
      const edgePairs = [
        ['hero-single', 'right', 'hero-img-6k', 'left', '日志 -> 6K 图'],
        ['hero-single', 'right', 'hero-code-huge', 'left', '日志 -> 大代码'],
        ['hero-single', 'bottom', 'hero-md-huge', 'top', '关联文档'],
        ['hero-img-6k', 'right', 'frame-heavy-img', 'left', '跨区引用'],
        ['hero-code-huge', 'right', 'frame-heavy-log', 'left', '执行链路'],
        ['frame-heavy-img', 'bottom', 'frame-heavy-log', 'top', ''],
        ['frame-heavy-code', 'bottom', 'frame-heavy-checklist', 'top', ''],
      ];
      edgePairs.forEach(([from, fa, to, ta, label], idx) => {
        edges.push({
          id: 'he-' + idx,
          fromNodeId: from,
          fromAnchor: fa,
          toNodeId: to,
          toAnchor: ta,
          style: 'curve',
          color: '#7FA6D8',
          strokeWidth: 2,
          dashed: false,
          arrowEnd: true,
          label,
        });
      });

      const docObj = { version: 1, nodes, edges, strokes, settings: { showGrid: true } };
      const docJson = JSON.stringify(docObj);
      const created = await callBridge('whiteboard_create', { title: '真机压测 超大内容节点 (' + nodes.length + ' 巨型卡片)' });
      const tSave = performance.now();
      const saveRes = await callBridge('whiteboard_save', {
        id: created.ok.id,
        title: created.ok.title,
        viewport_json: JSON.stringify({ x: 700, y: 400, zoom: 0.72 }),
        doc_json: docJson,
        node_count: nodes.length,
        thumbnail: '',
      });
      const saveWallMs = +(performance.now() - tSave).toFixed(1);
      return JSON.stringify({
        boardId: created.ok.id,
        nodeCount: nodes.length,
        docBytes: docJson.length,
        totalHiResAssetBytes: totalAssetBytes,
        hiResAssetCount: hiResAssets.length,
        seedSaveWallMs: saveWallMs,
        seedSaveRustMs: saveRes.rustMs ?? null,
      });
    }

    const assetReply = await callBridge('whiteboard_save_asset', { base64: TINY_PNG_B64, ext: 'png' });
    const assetId = assetReply.ok.asset_id;

    const nodes = [];
    const edges = [];
    const strokes = [];
    const stickyColors = ['amber', 'rose', 'mint', 'sky', 'violet', 'slate'];
    const shapes = ['rounded', 'rect', 'ellipse', 'diamond', 'pill'];
    const langs = ['typescript', 'rust', 'python', 'go', 'sql'];
    const cols = Math.ceil(Math.sqrt(COUNT));
    const cellW = 300;
    const cellH = 260;
    const now = Date.now();

    // Hero single card at world (0,0)
    nodes.push({
      id: 'hero-single',
      type: 'sticky',
      x: -112,
      y: -106,
      width: 224,
      height: 212,
      zIndex: 25,
      data: { color: 'amber', fontSize: 15, text: '真机 GUI 单元素拖拽目标\n10,000 元素画布' },
    });

    // Hero Frame containing 25 grouped children
    nodes.push({
      id: 'hero-frame',
      type: 'frame',
      x: 170,
      y: -250,
      width: 720,
      height: 500,
      zIndex: 1,
      data: {
        title: '真机 GUI 整组拖拽分区 (25 元素)',
        tint: 'rgba(92, 184, 246, 0.08)',
        border: 'rgba(92, 184, 246, 0.38)',
        accent: '#5CB8F6',
      },
    });
    for (let i = 0; i < 25; i++) {
      const gx = i % 5;
      const gy = Math.floor(i / 5);
      nodes.push({
        id: 'frame-child-' + i,
        type: i % 2 === 0 ? 'sticky' : 'shape',
        x: 194 + gx * 136,
        y: -214 + gy * 90,
        width: 120,
        height: 76,
        zIndex: 26 + i,
        groupId: 'hero-group',
        data: i % 2 === 0
          ? { color: stickyColors[i % 6], fontSize: 13, text: '组内项 ' + (i + 1) }
          : { shape: shapes[i % 5], text: '节点 ' + (i + 1), fill: 'rgba(56,139,253,0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 13, textColor: '#EEF4FC' },
      });
    }

    const remaining = Math.max(0, COUNT - nodes.length);
    for (let i = 0; i < remaining; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - Math.floor(cols / 2)) * cellW + (col >= Math.floor(cols / 2) ? 1020 : -360);
      const y = (row - Math.floor(cols / 2)) * cellH;
      const id = 'n-' + i;
      if (MODE === 'homo') {
        nodes.push({
          id, type: 'sticky', x, y, width: 224, height: 212, zIndex: 60 + (i % 500),
          data: { color: stickyColors[i % 6], fontSize: 15, text: '便签 #' + (i + 1) + '\n真机压测卡片' },
        });
      } else {
        const k = i % 10;
        if (k === 0) nodes.push({ id, type: 'sticky', x, y, width: 224, height: 212, zIndex: 60 + (i % 500), data: { color: stickyColors[i % 6], fontSize: 15, text: '便签 #' + i } });
        else if (k === 1) nodes.push({ id, type: 'text', x, y, width: 240, height: 64, zIndex: 60 + (i % 500), data: { text: '标题 #' + i, fontSize: 20, fontWeight: 'bold', color: '#EDF2FA', align: 'left' } });
        else if (k === 2) nodes.push({ id, type: 'shape', x, y, width: 200, height: 126, zIndex: 60 + (i % 500), data: { shape: shapes[i % 5], text: '形状 #' + i, fill: 'rgba(56,139,253,0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: i % 2 ? 'dashed' : 'solid', fontSize: 14, textColor: '#EEF4FC' } });
        else if (k === 3) nodes.push({ id, type: 'frame', x, y, width: 270, height: 220, zIndex: 2, data: { title: '分区 #' + i, tint: 'rgba(148,163,184,0.06)', border: 'rgba(148,163,184,0.32)', accent: '#94A3B8' } });
        else if (k === 4) nodes.push({ id, type: 'image', x, y, width: 240, height: 170, zIndex: 60 + (i % 500), data: { assetId, name: '截图_' + i + '.png', naturalWidth: 240, naturalHeight: 170, rounded: true, shadow: true } });
        else if (k === 5) nodes.push({ id, type: 'markdown', x, y, width: 260, height: 210, zIndex: 60 + (i % 500), data: { title: 'MD #' + i, accent: '#5CB8F6', markdown: '### 节点 ' + i + '\n- **真机压测**' } });
        else if (k === 6) nodes.push({ id, type: 'link', x, y, width: 250, height: 132, zIndex: 60 + (i % 500), data: { url: 'https://example.com/' + i, title: '书签 #' + i, note: '摘要', accent: '#4AD2A2' } });
        else if (k === 7) nodes.push({ id, type: 'note_ref', x, y, width: 250, height: 180, zIndex: 60 + (i % 500), data: { noteId: 0, noteHash: '', title: '笔记 #' + i, excerpt: '引用正文 ' + i, updatedAt: now, accent: '#F39A56' } });
        else if (k === 8) nodes.push({ id, type: 'checklist', x, y, width: 240, height: 190, zIndex: 60 + (i % 500), data: { title: '待办 #' + i, accent: '#4AD2A2', items: [{ id: 'a' + i, text: '项 A', done: true }, { id: 'b' + i, text: '项 B', done: false }] } });
        else nodes.push({ id, type: 'code', x, y, width: 260, height: 190, zIndex: 60 + (i % 500), data: { title: '代码 #' + i, language: langs[i % 5], code: 'const v = ' + i + ';', accent: '#A78BFA' } });
      }
    }

    const edgeCount = Math.min(1500, Math.floor(remaining / 2));
    for (let i = 0; i < edgeCount; i++) {
      edges.push({
        id: 'e-' + i,
        fromNodeId: 'n-' + (i * 2),
        fromAnchor: 'right',
        toNodeId: 'n-' + (i * 2 + 1),
        toAnchor: 'left',
        style: i % 3 === 0 ? 'curve' : i % 3 === 1 ? 'straight' : 'orthogonal',
        color: '#7FA6D8',
        strokeWidth: 2,
        dashed: i % 5 === 0,
        arrowEnd: true,
        label: i % 10 === 0 ? '关联 ' + i : '',
      });
    }

    const strokeCount = MODE === 'hetero' ? 1000 : 500;
    for (let s = 0; s < strokeCount; s++) {
      const sx = ((s % 40) - 20) * 320;
      const sy = (Math.floor(s / 40) - 12) * 280;
      const pts = [];
      for (let p = 0; p < 14; p++) pts.push({ x: sx + p * 14, y: sy + Math.sin(p * 0.6) * 22 });
      strokes.push({
        id: 'st-' + s,
        tool: s % 3 === 0 ? 'highlighter' : 'pen',
        color: s % 3 === 0 ? '#F59E0B' : '#F43F5E',
        width: s % 3 === 0 ? 20 : 3,
        opacity: s % 3 === 0 ? 0.36 : 1,
        points: pts,
      });
    }

    const docObj = { version: 1, nodes, edges, strokes, settings: { showGrid: true } };
    const docJson = JSON.stringify(docObj);
    const created = await callBridge('whiteboard_create', { title: '真机压测 ' + MODE + ' ' + COUNT });
    const tSave = performance.now();
    const saveRes = await callBridge('whiteboard_save', {
      id: created.ok.id,
      title: created.ok.title,
      viewport_json: JSON.stringify({ x: 520, y: 420, zoom: 1 }),
      doc_json: docJson,
      node_count: nodes.length,
      thumbnail: '',
    });
    const saveWallMs = +(performance.now() - tSave).toFixed(1);
    return JSON.stringify({
      boardId: created.ok.id,
      docBytes: docJson.length,
      seedSaveWallMs: saveWallMs,
      seedSaveRustMs: saveRes.rustMs ?? null,
    });
  };

  window.__WB_GUI_RUN_UNDO_REDO__ = async () => {
    const stage = document.querySelector('.wb-stage');
    const r = stage.getBoundingClientRect();
    const STEPS = 30;
    const nextFrames = (n = 2) => new Promise((res) => {
      let left = n;
      const t = () => (--left <= 0 ? res() : requestAnimationFrame(t));
      requestAnimationFrame(t);
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    await nextFrames(1);
    const tMut = performance.now();
    for (let s = 0; s < STEPS; s++) {
      const bx = r.left + 240 + (s % 10) * 32;
      const by = r.top + 560 + Math.floor(s / 10) * 20;
      stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: bx, clientY: by, button: 0, buttons: 1, bubbles: true, cancelable: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: bx + 40, clientY: by + 10, button: 0, buttons: 1, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: bx + 40, clientY: by + 10, button: 0, bubbles: true }));
    }
    await nextFrames(2);
    const mutMs = performance.now() - tMut;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    await nextFrames(1);

    const tUndo = performance.now();
    for (let s = 0; s < STEPS; s++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    }
    await nextFrames(2);
    const undoMs = performance.now() - tUndo;

    const tRedo = performance.now();
    for (let s = 0; s < STEPS; s++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    }
    await nextFrames(2);
    const redoMs = performance.now() - tRedo;

    return JSON.stringify({
      steps: STEPS,
      mutateTotalMs: +mutMs.toFixed(1),
      mutatePerStepMs: +(mutMs / STEPS).toFixed(2),
      undoTotalMs: +undoMs.toFixed(1),
      undoPerStepMs: +(undoMs / STEPS).toFixed(2),
      redoTotalMs: +redoMs.toFixed(1),
      redoPerStepMs: +(redoMs / STEPS).toFixed(2),
    });
  };

  window.addEventListener('error', (e) => {
    native.postMessage({ type: 'log', body: 'JS_ERR: ' + String(e.message) });
  });
})();
"""#

final class RealGuiBench: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var preExistingHelpers = Set<Int32>()
    private var trackedPids = Set<Int32>()
    private var currentPhase = "boot"
    private var phaseStats: [String: (peakRss: Double, sumRss: Double, peakCpu: Double, sumCpu: Double, peakWebRss: Double, peakGpuRss: Double, samples: Int)] = [:]
    private var bgSampler: DispatchSourceTimer?
    private var report: [String: Any] = [:]
    private var scenarios: [String: Any] = [:]
    private var captureDir = ""
    private var mode = "hetero"
    private var count = 10000

    func applicationDidFinishLaunching(_ notification: Notification) {
        mode = option("mode", "hetero")
        count = Int(option("count", "10000")) ?? 10000
        captureDir = option("capture-dir", "")
        let requestedScale = CGFloat(Double(option("scale", "2")) ?? 2)
        let screen = NSScreen.screens.first(where: { $0.backingScaleFactor == requestedScale }) ?? NSScreen.main ?? NSScreen.screens[0]

        preExistingHelpers = listWebKitHelperPids()
        trackedPids.insert(getpid())

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        let src = bootstrapJS
            .replacingOccurrences(of: "__BRIDGE__", with: option("bridge", "http://127.0.0.1:47813"))
            .replacingOccurrences(of: "__MODE__", with: mode)
            .replacingOccurrences(of: "__COUNT__", with: String(count))
        cfg.userContentController.addUserScript(WKUserScript(source: src, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "bench")

        let vf = screen.visibleFrame
        let w = min(1440.0, Double(vf.width))
        let h = min(900.0, Double(vf.height))
        let frame = NSRect(x: vf.minX + 20, y: vf.maxY - h - 20, width: w, height: h)
        window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        window.title = "Whiteboard Real-Device GUI Benchmark (\(mode) \(count))"
        window.setFrame(frame, display: true)
        webView = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        window.contentView!.addSubview(webView)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
        NSApp.activate(ignoringOtherApps: true)

        report["mode"] = mode
        report["count"] = count
        report["screenScale"] = Double(screen.backingScaleFactor)
        report["windowSize"] = [Int(w), Int(h)]

        // Background OS sampler (never blocks main thread)
        let q = DispatchQueue(label: "wb.gui.sampler", qos: .utility)
        let timer = DispatchSource.makeTimerSource(queue: q)
        timer.schedule(deadline: .now() + 0.2, repeating: 0.2)
        timer.setEventHandler { [weak self] in
            guard let self = self else { return }
            let newHelpers = listWebKitHelperPids().subtracting(self.preExistingHelpers)
            self.trackedPids.formUnion(newHelpers)
            let st = samplePids(self.trackedPids)
            let p = self.currentPhase
            DispatchQueue.main.async {
                var e = self.phaseStats[p] ?? (0, 0, 0, 0, 0, 0, 0)
                e.peakRss = max(e.peakRss, st.totalRssMB)
                e.sumRss += st.totalRssMB
                e.peakCpu = max(e.peakCpu, st.totalCpuPct)
                e.sumCpu += st.totalCpuPct
                e.peakWebRss = max(e.peakWebRss, st.webContentRssMB)
                e.peakGpuRss = max(e.peakGpuRss, st.gpuRssMB)
                e.samples += 1
                self.phaseStats[p] = e
            }
        }
        timer.resume()
        bgSampler = timer

        // 1. Load blank host page first or directly seed SQLite via Rust bridge, then navigate to #/whiteboard
        let baseUrl = option("url", "http://127.0.0.1:47921")
        webView.load(URLRequest(url: URL(string: baseUrl + "/#/setting")!))

        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) {
            self.startRealGuiPipeline(baseUrl: baseUrl)
        }

        let timeout = Double(option("timeout", "180")) ?? 180
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
            print("{\"error\":\"timeout\",\"phase\":\"\(self.currentPhase)\"}")
            exit(2)
        }
    }

    private func evalJSON(_ js: String, completion: @escaping ([String: Any]?) -> Void) {
        webView.evaluateJavaScript(js) { res, err in
            if let err = err {
                FileHandle.standardError.write(Data("EVAL_ERR: \(err)\n".utf8))
                completion(nil)
                return
            }
            if let str = res as? String, let data = str.data(using: .utf8),
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                completion(obj)
            } else {
                completion(nil)
            }
        }
    }

    private func asyncEvalJSON(_ js: String, completion: @escaping ([String: Any]?) -> Void) {
        webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let val):
                if let str = val as? String, let data = str.data(using: .utf8),
                   let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    completion(obj)
                } else {
                    completion(nil)
                }
            case .failure(let err):
                FileHandle.standardError.write(Data("ASYNC_EVAL_ERR: \(err)\n".utf8))
                completion(nil)
            }
        }
    }

    private func logErr(_ msg: String) {
        FileHandle.standardError.write(Data((msg + "\n").utf8))
    }

    private func startRealGuiPipeline(baseUrl: String) {
        currentPhase = "seed_sqlite"
        logErr("PHASE: seed_sqlite")
        asyncEvalJSON("return await window.__WB_GUI_SEED_BOARD__();") { seedInfo in
            self.scenarios["seed_sqlite"] = seedInfo ?? [:]
            self.logErr("SEED_DONE: \(seedInfo ?? [:])")
            // Navigate to real Whiteboard Gallery via real UI click on the Whiteboard sidebar icon
            self.currentPhase = "load_from_sqlite"
            let tLoad = Date()
            self.clickWhiteboardNavAndWait(startedAt: tLoad)
        }
    }

    private func clickWhiteboardNavAndWait(startedAt: Date) {
        webView.evaluateJavaScript("(() => { const el = document.querySelector('.item.tone-whiteboard'); if (!el) return null; el.click(); return 'clicked'; })()") { res, _ in
            if (res as? String) == "clicked" {
                self.logErr("PHASE: clicked_whiteboard_nav")
                self.waitForCardAndClick(startedAt: startedAt)
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                    self.clickWhiteboardNavAndWait(startedAt: startedAt)
                }
            }
        }
    }

    private func waitForCardAndClick(startedAt: Date) {
        webView.evaluateJavaScript("(() => { const c = document.querySelector('.wb-card'); if (!c) return null; const r = c.getBoundingClientRect(); return JSON.stringify({x: r.left + r.width/2, y: r.top + r.height/2, cls: document.elementFromPoint(r.left + r.width/2, r.top + r.height/2)?.className || ''}); })()") { res, _ in
            if let str = res as? String, let data = str.data(using: .utf8),
               let pt = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let cx = pt["x"] as? Double, let cy = pt["y"] as? Double {
                self.logErr("PHASE: click_gallery_card at (\(Int(cx)), \(Int(cy))) hit=\(pt["cls"] ?? "")")
                let tClick = Date()
                // Real native AppKit mouse click on the gallery card!
                self.nativeClick(pageX: cx, pageY: cy)
                self.waitForStageReady(clickTime: tClick, attempts: 0)
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                    self.waitForCardAndClick(startedAt: startedAt)
                }
            }
        }
    }

    private func waitForStageReady(clickTime: Date, attempts: Int) {
        evalJSON("window.__WB_GUI_PROBE_STAGE__()") { info in
            let domNodes = info?["domNodes"] as? Int ?? 0
            let minNodes = self.mode == "heavy" ? 6 : 10
            let imgReady = self.mode != "heavy" || ((info?["imgLoaded"] as? Int ?? 0) >= 1)
            if let info = info,
               (info["ready"] as? Bool) == true,
               info["single"] is [String: Any],
               info["frame"] is [String: Any],
               domNodes >= minNodes,
               imgReady {
                let loadMs = (Date().timeIntervalSince(clickTime) * 1000.0 * 10).rounded() / 10
                self.logErr("PHASE: stage_ready loadMs=\(loadMs) domNodes=\(domNodes)")
                var loadEntry = info
                loadEntry["loadMs"] = loadMs
                self.scenarios["load_from_sqlite"] = loadEntry
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                    if !self.captureDir.isEmpty {
                        self.captureWindowServer(to: "\(self.captureDir)/gui-\(self.mode)-1-loaded.png")
                    }
                    self.runNativeScrollPan(stageInfo: info)
                }
            } else {
                if attempts == 25 || attempts == 55 {
                    self.logErr("WAIT_STAGE attempt=\(attempts) info=\(info ?? [:])")
                    // Retry click if still on gallery (e.g. first event only focused WKWebView)
                    if (info?["ready"] as? Bool) != true {
                        self.webView.evaluateJavaScript("(() => { const c = document.querySelector('.wb-card'); if (c) c.click(); return Boolean(c); })()") { r, _ in
                            self.logErr("RETRY_CARD_CLICK: \(r ?? "nil")")
                        }
                    }
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                    self.waitForStageReady(clickTime: clickTime, attempts: attempts + 1)
                }
            }
        }
    }

    // 1. REAL AppKit scrollWheel: (120 native pixel-scroll events, ~2s)
    private func runNativeScrollPan(stageInfo: [String: Any]) {
        currentPhase = "native_pan"
        let st = stageInfo["stage"] as? [String: Double] ?? ["x": 84, "y": 0, "w": 1356, "h": 900]
        let cx = (st["x"] ?? 84) + (st["w"] ?? 1200) / 2
        let cy = (st["y"] ?? 0) + (st["h"] ?? 800) / 2
        webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

        let steps = 120
        for i in 0..<steps {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                let dx: Int32 = i < 60 ? -24 : 24
                let dy: Int32 = i < 60 ? -15 : 15
                self.sendNativeScroll(dx: dx, dy: dy, pageX: cx, pageY: cy)
            }
        }

        DispatchQueue.main.asyncAfter(deadline: .now() + Double(steps) * 0.016 + 0.25) {
            self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                self.scenarios["native_pan"] = metrics ?? [:]
                self.runNativeFastScroll(cx: cx, cy: cy)
            }
        }
    }

    // 1B. REAL AppKit high-speed smooth inertial scroll (极速平滑滚动: up to 220px/frame, ~12,000px sweep & return!)
    private func runNativeFastScroll(cx: Double, cy: Double) {
        currentPhase = "native_fast_scroll"
        webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

        // Symmetric velocity profile (80 frames out + 80 frames exact reverse back to origin)
        // Peak velocity ~220 px/frame (~13,750 px/sec) sweeping across ~11,000 px of 10,000 cards!
        let half = 80
        let total = half * 2
        for i in 0..<total {
            let phase = i < half ? Double(i) / Double(half) : Double(i - half) / Double(half)
            let speed = sin(phase * Double.pi) // smooth acceleration & inertial deceleration
            let magX = Int32((40.0 + 180.0 * speed).rounded())
            let magY = Int32((24.0 + 116.0 * speed).rounded())
            let dx: Int32 = i < half ? -magX : magX
            let dy: Int32 = i < half ? -magY : magY
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                self.sendNativeScroll(dx: dx, dy: dy, pageX: cx, pageY: cy)
            }
        }

        DispatchQueue.main.asyncAfter(deadline: .now() + Double(total) * 0.016 + 0.35) {
            self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                self.scenarios["native_fast_scroll"] = metrics ?? [:]
                self.runNativePinchZoom(cx: cx, cy: cy)
            }
        }
    }

    // 2. REAL AppKit magnifyWithEvent: (pinch out to ~22% Canvas LOD -> capture -> pinch back to 100%)
    private func runNativePinchZoom(cx: Double, cy: Double) {
        currentPhase = "native_pinch"
        webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

        // Phase A: Pinch out (-1.45 total magnification over 54 steps -> ~23% zoom Canvas 2D LOD!)
        let outSteps = 54
        let totalMag = 1.45
        for step in 0...(outSteps + 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(step) * 0.016) {
                let phaseVal: Int64 = step == 0 ? 1 : (step == outSteps + 1 ? 4 : 2)
                let delta: Double = (step == 0 || step == outSteps + 1) ? 0 : (-totalMag / Double(outSteps))
                self.sendNativePinch(magnification: delta, phase: phaseVal, pageX: cx, pageY: cy)
            }
        }

        let midDelay = Double(outSteps + 2) * 0.016 + 0.25
        DispatchQueue.main.asyncAfter(deadline: .now() + midDelay) {
            if !self.captureDir.isEmpty {
                self.captureWindowServer(to: "\(self.captureDir)/gui-\(self.mode)-2-pinch-lod.png")
            }
            // Phase B: Pinch back in (+1.45 over 54 steps -> ~100%, or in heavy mode +2.10 -> ~240% then settle & back!)
            let inMag = self.mode == "heavy" ? 2.15 : totalMag
            for step in 0...(outSteps + 1) {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(step) * 0.016) {
                    let phaseVal: Int64 = step == 0 ? 1 : (step == outSteps + 1 ? 4 : 2)
                    let delta: Double = (step == 0 || step == outSteps + 1) ? 0 : (inMag / Double(outSteps))
                    self.sendNativePinch(magnification: delta, phase: phaseVal, pageX: cx, pageY: cy)
                }
            }
            if self.mode == "heavy" {
                let zoomInDone = Double(outSteps + 2) * 0.016 + 0.35
                DispatchQueue.main.asyncAfter(deadline: .now() + zoomInDone) {
                    if !self.captureDir.isEmpty {
                        self.captureWindowServer(to: "\(self.captureDir)/gui-\(self.mode)-2b-pinch-zoomin.png")
                    }
                    // Pinch back down (-0.70 over 30 steps) so hero-single & hero-frame are both visible for drag/resize tests
                    let backSteps = 30
                    for step in 0...(backSteps + 1) {
                        DispatchQueue.main.asyncAfter(deadline: .now() + Double(step) * 0.016) {
                            let phaseVal: Int64 = step == 0 ? 1 : (step == backSteps + 1 ? 4 : 2)
                            let delta: Double = (step == 0 || step == backSteps + 1) ? 0 : (-0.70 / Double(backSteps))
                            self.sendNativePinch(magnification: delta, phase: phaseVal, pageX: cx, pageY: cy)
                        }
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + Double(backSteps + 2) * 0.016 + 0.45) {
                        self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                            self.scenarios["native_pinch"] = metrics ?? [:]
                            self.runNativeSingleDrag()
                        }
                    }
                }
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(outSteps + 2) * 0.016 + 0.50) {
                    self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                        self.scenarios["native_pinch"] = metrics ?? [:]
                        self.runNativeSingleDrag()
                    }
                }
            }
        }
    }

    // 3. REAL AppKit mouseDown -> mouseDragged -> mouseUp on hero-single
    private func runNativeSingleDrag() {
        evalJSON("window.__WB_GUI_PROBE_STAGE__()") { info in
            guard let single = info?["single"] as? [String: Double],
                  let sx = single["x"], let sy = single["y"],
                  let startLeft = single["left"], let startTop = single["top"] else {
                self.scenarios["native_single_drag"] = ["error": "hero-single not found"]
                self.runNativeGroupDrag()
                return
            }
            self.currentPhase = "native_single_drag"
            self.webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

            let steps = 80
            self.sendNativeMouse(.leftMouseDown, pageX: sx, pageY: sy)
            for i in 1...steps {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                    let nx = sx - Double(i) * 2.2
                    let ny = sy + sin(Double(i) * 0.16) * 42.0
                    self.sendNativeMouse(.leftMouseDragged, pageX: nx, pageY: ny)
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(steps + 1) * 0.016) {
                self.sendNativeMouse(.leftMouseUp, pageX: sx - Double(steps) * 2.2, pageY: sy)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                        self.evalJSON("window.__WB_GUI_PROBE_STAGE__()") { afterInfo in
                            var m = metrics ?? [:]
                            if let afterSingle = afterInfo?["single"] as? [String: Double],
                               let endLeft = afterSingle["left"], let endTop = afterSingle["top"] {
                                m["dragDeltaPx"] = [((endLeft - startLeft) * 10).rounded() / 10, ((endTop - startTop) * 10).rounded() / 10]
                            }
                            self.scenarios["native_single_drag"] = m
                            if self.mode == "heavy" {
                                self.runNativeNodeResize()
                            } else {
                                self.runNativeGroupDrag()
                            }
                        }
                    }
                }
            }
        }
    }

    // 3B. Heavy-mode REAL AppKit resize handle drag on giant 100KB JSON sticky card!
    private func runNativeNodeResize() {
        evalJSON("window.__WB_GUI_PROBE_STAGE__()") { info in
            guard let handle = info?["singleSeHandle"] as? [String: Double],
                  let hx = handle["x"], let hy = handle["y"] else {
                self.scenarios["native_heavy_resize"] = ["error": "se handle not found"]
                self.runNativeGroupDrag()
                return
            }
            self.currentPhase = "native_heavy_resize"
            self.webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

            let steps = 60
            self.sendNativeMouse(.leftMouseDown, pageX: hx, pageY: hy)
            for i in 1...steps {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                    let nx = hx + sin(Double(i) * 0.12) * 140.0
                    let ny = hy + sin(Double(i) * 0.12) * 90.0
                    self.sendNativeMouse(.leftMouseDragged, pageX: nx, pageY: ny)
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(steps + 1) * 0.016) {
                self.sendNativeMouse(.leftMouseUp, pageX: hx + 40.0, pageY: hy + 20.0)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                        self.scenarios["native_heavy_resize"] = metrics ?? [:]
                        self.runNativeGroupDrag()
                    }
                }
            }
        }
    }

    // 4. REAL AppKit mouseDown -> mouseDragged -> mouseUp on hero-frame (25-node group!)
    private func runNativeGroupDrag() {
        evalJSON("window.__WB_GUI_PROBE_STAGE__()") { info in
            guard let frame = info?["frame"] as? [String: Double],
                  let fx = frame["x"], let fy = frame["y"],
                  let startLeft = frame["left"], let startTop = frame["top"] else {
                self.scenarios["native_group_drag"] = ["error": "hero-frame not found"]
                self.runNativePenDraw()
                return
            }
            self.currentPhase = "native_group_drag"
            self.webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)

            let steps = 80
            self.sendNativeMouse(.leftMouseDown, pageX: fx, pageY: fy)
            for i in 1...steps {
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                    let nx = fx + Double(i) * 1.8
                    let ny = fy + Double(i) * 1.1
                    self.sendNativeMouse(.leftMouseDragged, pageX: nx, pageY: ny)
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(steps + 1) * 0.016) {
                self.sendNativeMouse(.leftMouseUp, pageX: fx + Double(steps) * 1.8, pageY: fy + Double(steps) * 1.1)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                        self.evalJSON("window.__WB_GUI_PROBE_STAGE__()") { afterInfo in
                            var m = metrics ?? [:]
                            if let afterFrame = afterInfo?["frame"] as? [String: Double],
                               let endLeft = afterFrame["left"], let endTop = afterFrame["top"] {
                                m["dragDeltaPx"] = [((endLeft - startLeft) * 10).rounded() / 10, ((endTop - startTop) * 10).rounded() / 10]
                            }
                            self.scenarios["native_group_drag"] = m
                            self.runNativePenDraw()
                        }
                    }
                }
            }
        }
    }

    // 5. REAL AppKit mouse click Pen button -> mouseDragged smooth annotation curve over cards!
    private func runNativePenDraw() {
        evalJSON("window.__WB_GUI_PROBE_STAGE__()") { info in
            guard let pen = info?["penBtn"] as? [String: Double],
                  let px = pen["x"], let py = pen["y"],
                  let st = info?["stage"] as? [String: Double] else {
                self.scenarios["native_pen_draw"] = ["error": "pen button not found"]
                self.runUndoRedoAndFinish()
                return
            }
            // Click real Pen button on bottom dock
            self.nativeClick(pageX: px, pageY: py)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                self.currentPhase = "native_pen_draw"
                self.webView.evaluateJavaScript("window.__WB_GUI_START_MEASURE__()", completionHandler: nil)
                let startX = (st["x"] ?? 84) + 260
                let startY = (st["y"] ?? 0) + 340
                let steps = 90
                self.sendNativeMouse(.leftMouseDown, pageX: startX, pageY: startY)
                for i in 1...steps {
                    DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.016) {
                        let nx = startX + Double(i) * 6.5
                        let ny = startY + sin(Double(i) * 0.22) * 58.0
                        self.sendNativeMouse(.leftMouseDragged, pageX: nx, pageY: ny)
                    }
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(steps + 1) * 0.016) {
                    self.sendNativeMouse(.leftMouseUp, pageX: startX + Double(steps) * 6.5, pageY: startY)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                        self.evalJSON("window.__WB_GUI_STOP_MEASURE__()") { metrics in
                            self.scenarios["native_pen_draw"] = metrics ?? [:]
                            if !self.captureDir.isEmpty {
                                self.captureWindowServer(to: "\(self.captureDir)/gui-\(self.mode)-3-after-drag-pen.png")
                            }
                            self.runUndoRedoAndFinish()
                        }
                    }
                }
            }
        }
    }

    // 6. 30-step Undo/Redo + wait for real Rust SQLite auto-save roundtrip!
    private func runUndoRedoAndFinish() {
        currentPhase = "undo_redo_and_save"
        asyncEvalJSON("return await window.__WB_GUI_RUN_UNDO_REDO__();") { ur in
            self.scenarios["undo_redo"] = ur ?? [:]
            // Wait 1.8s so real debounced whiteboard_save flushes to real SQLite over Rust IPC!
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.9) {
                self.evalJSON("JSON.stringify(window.__WB_IPC_TIMINGS__ || {})") { ipcStats in
                    self.bgSampler?.cancel()
                    self.report["scenarios"] = self.scenarios
                    self.report["rustIpc"] = ipcStats ?? [:]
                    var osOut: [String: Any] = [:]
                    for (phase, s) in self.phaseStats {
                        let n = Double(max(1, s.samples))
                        osOut[phase] = [
                            "peakRssMB": (s.peakRss * 10).rounded() / 10,
                            "avgRssMB": ((s.sumRss / n) * 10).rounded() / 10,
                            "peakWebContentRssMB": (s.peakWebRss * 10).rounded() / 10,
                            "peakGpuRssMB": (s.peakGpuRss * 10).rounded() / 10,
                            "peakCpuPct": (s.peakCpu * 10).rounded() / 10,
                            "avgCpuPct": ((s.sumCpu / n) * 10).rounded() / 10,
                        ]
                    }
                    self.report["os"] = osOut
                    if let data = try? JSONSerialization.data(withJSONObject: self.report, options: [.prettyPrinted]),
                       let str = String(data: data, encoding: .utf8) {
                        print(str)
                    }
                    exit(0)
                }
            }
        }
    }

    // ==================== Native AppKit Event Injection ====================

    private func pageToWindow(_ pageX: Double, _ pageY: Double) -> NSPoint {
        let inView = NSPoint(x: pageX, y: webView.isFlipped ? pageY : Double(webView.bounds.height) - pageY)
        return webView.convert(inView, to: nil)
    }

    private func nativeClick(pageX: Double, pageY: Double) {
        sendNativeMouse(.leftMouseDown, pageX: pageX, pageY: pageY)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) {
            self.sendNativeMouse(.leftMouseUp, pageX: pageX, pageY: pageY)
        }
    }

    private func sendNativeMouse(_ type: NSEvent.EventType, pageX: Double, pageY: Double) {
        let pt = pageToWindow(pageX, pageY)
        guard let ev = NSEvent.mouseEvent(
            with: type,
            location: pt,
            modifierFlags: [],
            timestamp: ProcessInfo.processInfo.systemUptime,
            windowNumber: window.windowNumber,
            context: nil,
            eventNumber: 0,
            clickCount: 1,
            pressure: type == .leftMouseUp ? 0 : 1
        ) else { return }
        switch type {
        case .leftMouseDown: webView.mouseDown(with: ev)
        case .leftMouseDragged: webView.mouseDragged(with: ev)
        case .leftMouseUp: webView.mouseUp(with: ev)
        default: break
        }
    }

    private func sendNativeScroll(dx: Int32, dy: Int32, pageX: Double, pageY: Double) {
        let pt = pageToWindow(pageX, pageY)
        guard let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) else { return }
        event.location = CGPoint(x: pt.x, y: NSScreen.screens[0].frame.height - pt.y)
        if let native = NSEvent(cgEvent: event) {
            webView.scrollWheel(with: native)
        }
    }

    private func sendNativePinch(magnification: Double, phase: Int64, pageX: Double, pageY: Double) {
        let pt = pageToWindow(pageX, pageY)
        guard let event = CGEvent(source: nil) else { return }
        event.type = CGEventType(rawValue: 29)!
        event.setIntegerValueField(CGEventField(rawValue: 110)!, value: 8)
        event.setIntegerValueField(CGEventField(rawValue: 132)!, value: phase)
        event.setDoubleValueField(CGEventField(rawValue: 113)!, value: magnification)
        event.location = CGPoint(x: pt.x, y: NSScreen.screens[0].frame.height - pt.y)
        if let native = NSEvent(cgEvent: event), native.type == .magnify {
            webView.magnify(with: native)
        }
    }

    // Real WindowServer GPU-composited screenshot (exact same technique as vault-bench-webkit.swift)
    private func captureWindowServer(to path: String) {
        typealias CreateImage = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
        guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage") else { return }
        let createImage = unsafeBitCast(symbol, to: CreateImage.self)
        guard let image = createImage(.null, 1 << 3, UInt32(window.windowNumber), 1 | (1 << 3))?.takeRetainedValue() else { return }
        let titleBar = Int((window.frame.height - window.contentLayoutRect.height) * window.backingScaleFactor)
        let content = image.cropping(to: CGRect(x: 0, y: titleBar, width: image.width, height: image.height - titleBar)) ?? image
        DispatchQueue.global(qos: .utility).async {
            if let png = NSBitmapImageRep(cgImage: content).representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: path))
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if let payload = message.body as? [String: Any], let body = payload["body"] as? String {
            FileHandle.standardError.write(Data((body + "\n").utf8))
        }
    }
}

let app = NSApplication.shared
let bench = RealGuiBench()
app.setActivationPolicy(.regular)
app.delegate = bench
app.run()
