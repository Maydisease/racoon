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
    var webContentCpuPct: Double = 0
}

// Samples RSS (MB) and CPU (%) of this harness process plus its WebKit helper processes.
func sampleProcessTree(rootPid: pid_t) -> ProcessStats {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/bin/ps")
    task.arguments = ["-eo", "pid=,ppid=,%cpu=,rss=,comm="]
    let pipe = Pipe()
    task.standardOutput = pipe
    task.standardError = FileHandle.nullDevice
    do {
        try task.run()
    } catch {
        return ProcessStats()
    }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard let text = String(data: data, encoding: .utf8) else { return ProcessStats() }

    struct ProcRow {
        let pid: Int32
        let ppid: Int32
        let cpu: Double
        let rssKB: Double
        let comm: String
    }

    var rows: [ProcRow] = []
    for line in text.split(separator: "\n") {
        let parts = line.split(maxSplits: 4, omittingEmptySubsequences: true, whereSeparator: { $0 == " " || $0 == "\t" })
        if parts.count < 5 { continue }
        guard let pid = Int32(parts[0]),
              let ppid = Int32(parts[1]),
              let cpu = Double(parts[2]),
              let rss = Double(parts[3]) else { continue }
        rows.append(ProcRow(pid: pid, ppid: ppid, cpu: cpu, rssKB: rss, comm: String(parts[4])))
    }

    // Collect rootPid and descendants + any WebKit.WebContent / WebKit.GPU spawned by launchd for this session
    // On macOS, WKWebView XPC services (WebContent / GPU) often have ppid == 1, so we match by parent OR
    // take delta against pre-launch baseline passed in, OR inspect via `pgrep`/exact child matching.
    var pids = Set<Int32>([rootPid])
    var changed = true
    while changed {
        changed = false
        for r in rows where pids.contains(r.ppid) && !pids.contains(r.pid) {
            pids.insert(r.pid)
            changed = true
        }
    }

    var stats = ProcessStats()
    for r in rows where pids.contains(r.pid) {
        stats.totalRssMB += r.rssKB / 1024.0
        stats.totalCpuPct += r.cpu
        if r.comm.contains("WebContent") || r.comm.contains("GPU") {
            stats.webContentRssMB += r.rssKB / 1024.0
            stats.webContentCpuPct += r.cpu
        }
    }
    return stats
}

// Find WKWebView WebContent/GPU XPC PIDs owned by our process via `lsof` / `ps` fallback:
// On macOS, `ps -ax -o pid=,ppid=,%cpu=,rss=,args=` shows `wb-bench-webkit` or newly spawned WebContent PIDs.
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
        if comm.contains("WebContent") || comm.contains("GPU") {
            stats.webContentRssMB += rssMB
            stats.webContentCpuPct += cpu
        }
    }
    return stats
}

let bootstrapJS = #"""
(() => {
  const MODE = '__MODE__';
  const COUNT = __COUNT__;
  const now = Date.now();

  // 1x1 tiny PNG for synthetic image nodes (no disk I/O needed)
  const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0h4KRIyZ02u2VZlmVZlmVZlmVZ1h8+xAABq92u6QAAAABJRU5ErkJggg==';

  function buildBoardDoc(mode, count) {
    const nodes = [];
    const edges = [];
    const strokes = [];
    const stickyColors = ['amber', 'rose', 'mint', 'sky', 'violet', 'slate'];
    const shapes = ['rounded', 'rect', 'ellipse', 'diamond', 'pill'];
    const langs = ['typescript', 'rust', 'python', 'go', 'sql'];
    const cols = Math.ceil(Math.sqrt(count));
    const cellW = 300;
    const cellH = 260;

    // Put a hero single-drag node right at world (0, 0) and a 25-node group/frame right nearby at (340, -140)
    nodes.push({
      id: 'hero-single',
      type: 'sticky',
      x: -112,
      y: -106,
      width: 224,
      height: 212,
      zIndex: 20,
      data: { color: 'amber', fontSize: 15, text: '压测单元素拖拽目标 #0' },
    });

    // A frame containing 25 children right next to center
    nodes.push({
      id: 'hero-frame',
      type: 'frame',
      x: 180,
      y: -260,
      width: 720,
      height: 520,
      zIndex: 1,
      data: {
        title: '压测整组拖拽分区 (25 元素)',
        tint: 'rgba(92, 184, 246, 0.07)',
        border: 'rgba(92, 184, 246, 0.34)',
        accent: '#5CB8F6',
      },
    });
    for (let i = 0; i < 25; i++) {
      const gx = i % 5;
      const gy = Math.floor(i / 5);
      nodes.push({
        id: 'frame-child-' + i,
        type: i % 2 === 0 ? 'sticky' : 'shape',
        x: 204 + gx * 136,
        y: -224 + gy * 94,
        width: 120,
        height: 80,
        zIndex: 21 + i,
        groupId: 'hero-group',
        data: i % 2 === 0
          ? { color: stickyColors[i % stickyColors.length], fontSize: 13, text: '组内项 ' + (i + 1) }
          : { shape: shapes[i % shapes.length], text: '节点 ' + (i + 1), fill: 'rgba(56,139,253,0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 13, textColor: '#EEF4FC' },
      });
    }

    const remaining = Math.max(0, count - nodes.length);
    for (let i = 0; i < remaining; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      // Offset grid so it surrounds center nicely without overlapping hero nodes
      const x = (col - Math.floor(cols / 2)) * cellW + (col >= Math.floor(cols / 2) ? 1050 : -380);
      const y = (row - Math.floor(cols / 2)) * cellH;
      const id = 'n-' + i;

      if (mode === 'homo') {
        nodes.push({
          id,
          type: 'sticky',
          x,
          y,
          width: 224,
          height: 212,
          zIndex: 50 + (i % 500),
          data: {
            color: stickyColors[i % stickyColors.length],
            fontSize: 15,
            text: '同类型便签 #' + (i + 1) + '\n性能基准测试卡片',
          },
        });
      } else {
        const kind = i % 10;
        if (kind === 0) {
          nodes.push({ id, type: 'sticky', x, y, width: 224, height: 212, zIndex: 50 + (i % 500), data: { color: stickyColors[i % 6], fontSize: 15, text: '便签 #' + i + '\n异构压测内容' } });
        } else if (kind === 1) {
          nodes.push({ id, type: 'text', x, y, width: 240, height: 64, zIndex: 50 + (i % 500), data: { text: '标题文本 #' + i, fontSize: 20, fontWeight: 'bold', color: '#EDF2FA', align: 'left' } });
        } else if (kind === 2) {
          nodes.push({ id, type: 'shape', x, y, width: 200, height: 126, zIndex: 50 + (i % 500), data: { shape: shapes[i % 5], text: '形状 #' + i, fill: 'rgba(56,139,253,0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: i % 2 ? 'dashed' : 'solid', fontSize: 14, textColor: '#EEF4FC' } });
        } else if (kind === 3) {
          nodes.push({ id, type: 'frame', x, y, width: 270, height: 220, zIndex: 2, data: { title: '分区 #' + i, tint: 'rgba(148,163,184,0.06)', border: 'rgba(148,163,184,0.32)', accent: '#94A3B8' } });
        } else if (kind === 4) {
          nodes.push({ id, type: 'image', x, y, width: 240, height: 170, zIndex: 50 + (i % 500), data: { assetId: 'bench-img.png', name: '截图_' + i + '.png', naturalWidth: 240, naturalHeight: 170, rounded: true, shadow: true } });
        } else if (kind === 5) {
          nodes.push({ id, type: 'markdown', x, y, width: 260, height: 210, zIndex: 50 + (i % 500), data: { title: 'MD 卡片 #' + i, accent: '#5CB8F6', markdown: '### 卡片 ' + i + '\n\n- 要点一\n- **要点二** `code`' } });
        } else if (kind === 6) {
          nodes.push({ id, type: 'link', x, y, width: 250, height: 132, zIndex: 50 + (i % 500), data: { url: 'https://example.com/' + i, title: '书签 #' + i, note: '压测链接摘要', accent: '#4AD2A2' } });
        } else if (kind === 7) {
          nodes.push({ id, type: 'note_ref', x, y, width: 250, height: 180, zIndex: 50 + (i % 500), data: { noteId: 0, noteHash: '', title: '引用笔记 #' + i, excerpt: '笔记摘要正文片段 ' + i, updatedAt: now, accent: '#F39A56' } });
        } else if (kind === 8) {
          nodes.push({ id, type: 'checklist', x, y, width: 240, height: 190, zIndex: 50 + (i % 500), data: { title: '待办 #' + i, accent: '#4AD2A2', items: [{ id: 'a' + i, text: '任务 A', done: true }, { id: 'b' + i, text: '任务 B', done: false }] } });
        } else {
          nodes.push({ id, type: 'code', x, y, width: 260, height: 190, zIndex: 50 + (i % 500), data: { title: '代码 #' + i, language: langs[i % 5], code: 'const x = ' + i + ';\nconsole.log(x);', accent: '#A78BFA' } });
        }
      }
    }

    // Add 1500 edges connecting adjacent grid nodes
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

    // Add 600 freehand/highlighter strokes
    const strokeCount = mode === 'hetero' ? 1000 : 500;
    for (let s = 0; s < strokeCount; s++) {
      const sx = ((s % 40) - 20) * 320;
      const sy = (Math.floor(s / 40) - 12) * 280;
      const pts = [];
      for (let p = 0; p < 14; p++) {
        pts.push({ x: sx + p * 14, y: sy + Math.sin(p * 0.6) * 22 });
      }
      strokes.push({
        id: 'st-' + s,
        tool: s % 3 === 0 ? 'highlighter' : 'pen',
        color: s % 3 === 0 ? '#F59E0B' : '#F43F5E',
        width: s % 3 === 0 ? 20 : 3,
        opacity: s % 3 === 0 ? 0.36 : 1,
        points: pts,
      });
    }

    return { version: 1, nodes, edges, strokes, settings: { showGrid: true } };
  }

  const doc = buildBoardDoc(MODE, COUNT);
  const boardRecord = {
    id: 'bench-board-1',
    title: '压测白板 ' + MODE + ' ' + COUNT,
    pinned: true,
    node_count: doc.nodes.length,
    thumbnail: '',
    viewport_json: JSON.stringify({ x: 520, y: 420, zoom: 1 }),
    doc_json: JSON.stringify(doc),
    created_at: now,
    updated_at: now,
  };

  let eventId = 0;
  window.__TAURI_METADATA__ = { __windows: [{ label: 'MAIN' }], __currentWindow: { label: 'MAIN' } };
  const commands = {
    whiteboard_list: () => [{
      id: boardRecord.id,
      title: boardRecord.title,
      pinned: boardRecord.pinned,
      node_count: boardRecord.node_count,
      thumbnail: boardRecord.thumbnail,
      created_at: boardRecord.created_at,
      updated_at: boardRecord.updated_at,
    }],
    whiteboard_get: () => boardRecord,
    whiteboard_create: () => boardRecord,
    whiteboard_save: (args) => {
      boardRecord.title = args.title || boardRecord.title;
      boardRecord.node_count = args.node_count ?? boardRecord.node_count;
      boardRecord.updated_at = Date.now();
      return {
        id: boardRecord.id,
        title: boardRecord.title,
        pinned: boardRecord.pinned,
        node_count: boardRecord.node_count,
        thumbnail: args.thumbnail || boardRecord.thumbnail,
        created_at: boardRecord.created_at,
        updated_at: boardRecord.updated_at,
      };
    },
    whiteboard_rename: () => boardRecord,
    whiteboard_set_pinned: () => boardRecord,
    whiteboard_duplicate: () => boardRecord,
    whiteboard_delete: () => null,
    whiteboard_save_asset: () => ({ asset_id: 'bench-img.png', mime: 'image/png', byte_size: 128 }),
    whiteboard_read_asset: () => ({ asset_id: 'bench-img.png', mime: 'image/png', base64: TINY_PNG_B64 }),
    whiteboard_gc_assets: () => ({ scanned: 1, removed: 0, freed_bytes: 0 }),
  };

  window.__TAURI_IPC__ = (message) => {
    const { cmd, callback, error, ...args } = message;
    Promise.resolve()
      .then(() => {
        if (cmd === 'tauri') return ++eventId;
        if (cmd in commands) return commands[cmd](args);
        return JSON.stringify({ code: 1, message: '', data: [] });
      })
      .then(
        (res) => window['_' + callback]?.(res),
        (err) => window['_' + error]?.(String(err))
      );
  };

  window.__WB_BENCH_RUN__ = async () => {
    const native = window.webkit.messageHandlers.bench;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const nextFrames = (n = 2) => new Promise((resolve) => {
      let left = n;
      const tick = () => { if (--left <= 0) resolve(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });

    async function measureFrames(actionFn) {
      const dts = [];
      let running = true;
      let last = performance.now();
      const loop = (nowTs) => {
        if (!running) return;
        const dt = nowTs - last;
        last = nowTs;
        if (dt > 0 && dt < 10000) dts.push(dt);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      const t0 = performance.now();
      await actionFn();
      await nextFrames(2);
      const totalMs = performance.now() - t0;
      running = false;
      if (!dts.length) {
        return { frames: 0, totalMs: +totalMs.toFixed(1), avgFps: 0, avgFrameMs: 0, p95FrameMs: 0, maxFrameMs: 0, jankFrames: 0 };
      }
      const sorted = [...dts].sort((a, b) => a - b);
      const sum = dts.reduce((a, b) => a + b, 0);
      const avgFrameMs = sum / dts.length;
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const max = sorted[sorted.length - 1];
      const jank = dts.filter((d) => d > 20).length;
      return {
        frames: dts.length,
        totalMs: +totalMs.toFixed(1),
        avgFps: +(1000 / avgFrameMs).toFixed(1),
        avgFrameMs: +avgFrameMs.toFixed(2),
        p95FrameMs: +p95.toFixed(2),
        maxFrameMs: +max.toFixed(2),
        jankFrames: jank,
      };
    }

    const report = { mode: MODE, count: COUNT, scenarios: {} };

    // Wait for gallery card to appear
    for (let i = 0; i < 100; i++) {
      if (document.querySelector('.wb-card')) break;
      await sleep(100);
    }
    const card = document.querySelector('.wb-card');
    if (!card) {
      native.postMessage({ type: 'result', body: JSON.stringify({ error: 'no wb-card found' }) });
      return;
    }

    // 1. Open board & measure initial load + first paint
    native.postMessage({ type: 'phase', body: 'load' });
    const tLoadStart = performance.now();
    card.click();
    for (let i = 0; i < 600; i++) {
      if (document.querySelector('.wb-stage')) break;
      await sleep(50);
    }
    await nextFrames(4);
    const loadMs = performance.now() - tLoadStart;
    const stage = document.querySelector('.wb-stage');
    const domNodesAtLoad = document.querySelectorAll('.wb-world .wb-node').length;
    const svgPathsAtLoad = document.querySelectorAll('.wb-world path').length;
    report.scenarios.load = {
      loadMs: +loadMs.toFixed(1),
      domNodes: domNodesAtLoad,
      svgPaths: svgPathsAtLoad,
      totalDomElements: document.querySelectorAll('*').length,
    };
    await sleep(350);

    const rect = stage.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    // 2. Panning 60 frames (simulated continuous trackpad wheel)
    native.postMessage({ type: 'phase', body: 'pan' });
    report.scenarios.pan = await measureFrames(async () => {
      for (let i = 0; i < 60; i++) {
        stage.dispatchEvent(new WheelEvent('wheel', {
          deltaX: i < 30 ? 36 : -36,
          deltaY: i < 30 ? 22 : -22,
          clientX: cx,
          clientY: cy,
          bubbles: true,
          cancelable: true,
        }));
        await nextFrames(1);
      }
    });
    report.scenarios.pan.domNodes = document.querySelectorAll('.wb-world .wb-node').length;
    await sleep(250);

    // 3. Zooming 50 frames (100% -> zoom out to ~22% -> back to 100%)
    native.postMessage({ type: 'phase', body: 'zoom' });
    report.scenarios.zoom = await measureFrames(async () => {
      for (let i = 0; i < 50; i++) {
        stage.dispatchEvent(new WheelEvent('wheel', {
          deltaY: i < 25 ? 8 : -8,
          ctrlKey: true,
          clientX: cx,
          clientY: cy,
          bubbles: true,
          cancelable: true,
        }));
        await nextFrames(1);
      }
    });
    report.scenarios.zoom.domNodes = document.querySelectorAll('.wb-world .wb-node').length;
    await sleep(250);

    // 4. Single-node drag 50 frames (hero-single at world 0,0 -> screen ~(520,420) relative to stage)
    native.postMessage({ type: 'phase', body: 'single_drag' });
    const stageRect = stage.getBoundingClientRect();
    const singleStartX = stageRect.left + 520;
    const singleStartY = stageRect.top + 420;
    const singleTarget = document.elementFromPoint(singleStartX, singleStartY) || stage;
    report.scenarios.single_drag = await measureFrames(async () => {
      singleTarget.dispatchEvent(new PointerEvent('pointerdown', { clientX: singleStartX, clientY: singleStartY, button: 0, buttons: 1, bubbles: true, cancelable: true }));
      for (let i = 1; i <= 50; i++) {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: singleStartX + i * 3, clientY: singleStartY + Math.sin(i * 0.2) * 30, button: 0, buttons: 1, bubbles: true }));
        await nextFrames(1);
      }
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: singleStartX + 150, clientY: singleStartY, button: 0, bubbles: true }));
    });
    await sleep(250);

    // 5. Group / Frame drag 50 frames (hero-frame top-left header area at world (220, -240) -> stage (740, 180))
    native.postMessage({ type: 'phase', body: 'group_drag' });
    const grpStartX = stageRect.left + 740;
    const grpStartY = stageRect.top + 180;
    const grpTarget = document.elementFromPoint(grpStartX, grpStartY) || stage;
    report.scenarios.group_drag = await measureFrames(async () => {
      grpTarget.dispatchEvent(new PointerEvent('pointerdown', { clientX: grpStartX, clientY: grpStartY, button: 0, buttons: 1, bubbles: true, cancelable: true }));
      for (let i = 1; i <= 50; i++) {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: grpStartX + i * 2.5, clientY: grpStartY + i * 1.2, button: 0, buttons: 1, bubbles: true }));
        await nextFrames(1);
      }
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: grpStartX + 125, clientY: grpStartY + 60, button: 0, bubbles: true }));
    });
    await sleep(250);

    // 6. Freehand Pen & Highlighter drawing + Eraser sweep (80 frames)
    native.postMessage({ type: 'phase', body: 'draw_pen' });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    await nextFrames(2);
    report.scenarios.draw_pen = await measureFrames(async () => {
      const startX = stageRect.left + 320;
      const startY = stageRect.top + 320;
      stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: startX, clientY: startY, button: 0, buttons: 1, bubbles: true, cancelable: true }));
      for (let i = 1; i <= 60; i++) {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: startX + i * 7, clientY: startY + Math.sin(i * 0.25) * 48, button: 0, buttons: 1, bubbles: true }));
        await nextFrames(1);
      }
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: startX + 420, clientY: startY, button: 0, bubbles: true }));
    });
    // Exit pen tool
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    await sleep(250);

    // 7. N-step Undo / Redo stress (30 rapid drag/pen mutations -> 30 Undo -> 30 Redo)
    native.postMessage({ type: 'phase', body: 'undo_redo' });
    const STEPS = 30;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    await nextFrames(1);
    const tMutStart = performance.now();
    for (let s = 0; s < STEPS; s++) {
      const bx = stageRect.left + 260 + (s % 10) * 30;
      const by = stageRect.top + 520 + Math.floor(s / 10) * 24;
      stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: bx, clientY: by, button: 0, buttons: 1, bubbles: true, cancelable: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: bx + 45, clientY: by + 12, button: 0, buttons: 1, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: bx + 45, clientY: by + 12, button: 0, bubbles: true }));
    }
    await nextFrames(2);
    const mutTotalMs = performance.now() - tMutStart;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    await nextFrames(1);

    const tUndoStart = performance.now();
    for (let s = 0; s < STEPS; s++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    }
    await nextFrames(2);
    const undoTotalMs = performance.now() - tUndoStart;

    const tRedoStart = performance.now();
    for (let s = 0; s < STEPS; s++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    }
    await nextFrames(2);
    const redoTotalMs = performance.now() - tRedoStart;

    report.scenarios.undo_redo = {
      steps: STEPS,
      mutateTotalMs: +mutTotalMs.toFixed(1),
      mutatePerStepMs: +(mutTotalMs / STEPS).toFixed(2),
      undoTotalMs: +undoTotalMs.toFixed(1),
      undoPerStepMs: +(undoTotalMs / STEPS).toFixed(2),
      redoTotalMs: +redoTotalMs.toFixed(1),
      redoPerStepMs: +(redoTotalMs / STEPS).toFixed(2),
    };

    native.postMessage({ type: 'result', body: JSON.stringify(report) });
  };

  window.addEventListener('error', (e) => {
    window.webkit?.messageHandlers?.bench?.postMessage({ type: 'log', body: 'ERR: ' + String(e.message) });
  });
})();
"""#

final class BenchApp: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var preExistingHelpers = Set<Int32>()
    private var trackedPids = Set<Int32>()
    private var currentPhase = "boot"
    private var phaseStats: [String: (peakRss: Double, sumRss: Double, peakCpu: Double, sumCpu: Double, samples: Int)] = [:]
    private var bgSampler: DispatchSourceTimer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        preExistingHelpers = listWebKitHelperPids()
        trackedPids.insert(getpid())

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        let src = bootstrapJS
            .replacingOccurrences(of: "__MODE__", with: option("mode", "homo"))
            .replacingOccurrences(of: "__COUNT__", with: option("count", "10000"))
        cfg.userContentController.addUserScript(WKUserScript(source: src, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "bench")

        let rect = NSRect(x: 40, y: 40, width: 1440, height: 900)
        window = NSWindow(contentRect: rect, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        window.title = "Whiteboard Stress Benchmark"
        window.setFrame(rect, display: true)
        webView = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        window.contentView!.addSubview(webView)
        window.orderFrontRegardless()

        let url = option("url", "http://127.0.0.1:47921/#/whiteboard")
        webView.load(URLRequest(url: URL(string: url)!))

        // Sample OS-level CPU & RSS on a background queue so we never block the WKWebView main thread!
        let samplerQueue = DispatchQueue(label: "wb.bench.sampler", qos: .utility)
        let timer = DispatchSource.makeTimerSource(queue: samplerQueue)
        timer.schedule(deadline: .now() + 0.2, repeating: 0.2)
        timer.setEventHandler { [weak self] in
            guard let self = self else { return }
            let nowHelpers = listWebKitHelperPids()
            let newHelpers = nowHelpers.subtracting(self.preExistingHelpers)
            self.trackedPids.formUnion(newHelpers)
            let st = samplePids(self.trackedPids)
            let phase = self.currentPhase
            DispatchQueue.main.async {
                var entry = self.phaseStats[phase] ?? (0, 0, 0, 0, 0)
                entry.peakRss = max(entry.peakRss, st.totalRssMB)
                entry.sumRss += st.totalRssMB
                entry.peakCpu = max(entry.peakCpu, st.totalCpuPct)
                entry.sumCpu += st.totalCpuPct
                entry.samples += 1
                self.phaseStats[phase] = entry
            }
        }
        timer.resume()
        self.bgSampler = timer

        // Kick off benchmark after Angular boots
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
            self.webView.evaluateJavaScript("window.__WB_BENCH_RUN__ && window.__WB_BENCH_RUN__()", completionHandler: nil)
        }

        let timeout = Double(option("timeout", "240")) ?? 240
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
            print("{\"error\":\"timeout\",\"phase\":\"\(self.currentPhase)\"}")
            exit(2)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let payload = message.body as? [String: Any],
              let type = payload["type"] as? String,
              let body = payload["body"] as? String else { return }
        if type == "phase" {
            currentPhase = body
            return
        }
        if type == "log" {
            FileHandle.standardError.write(Data((body + "\n").utf8))
            return
        }
        if type == "result" {
            bgSampler?.cancel()
            // Merge OS CPU/RSS metrics into JSON report
            if let data = body.data(using: .utf8),
               var json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                var osMetrics: [String: Any] = [:]
                for (phase, s) in phaseStats {
                    let n = Double(max(1, s.samples))
                    osMetrics[phase] = [
                        "peakRssMB": (s.peakRss * 10).rounded() / 10,
                        "avgRssMB": ((s.sumRss / n) * 10).rounded() / 10,
                        "peakCpuPct": (s.peakCpu * 10).rounded() / 10,
                        "avgCpuPct": ((s.sumCpu / n) * 10).rounded() / 10,
                    ]
                }
                json["os"] = osMetrics
                if let out = try? JSONSerialization.data(withJSONObject: json, options: [.prettyPrinted]),
                   let str = String(data: out, encoding: .utf8) {
                    print(str)
                    exit(0)
                }
            }
            print(body)
            exit(0)
        }
    }
}

let app = NSApplication.shared
let delegate = BenchApp()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
