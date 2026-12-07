import {invoke} from '@tauri-apps/api/tauri';

export interface StartupMark {
  name: string;
  epochMs: number;
  perfMs: number;
  detail?: Record<string, any>;
}

const marks: StartupMark[] = [];
const longTasks: Array<{ startPerfMs: number; durationMs: number }> = [];
const milestoneDone = new Set<string>();
const afterFirstPaintCallbacks: Array<() => void> = [];
let firstNoteListPainted = false;
let reported = false;
let pendingFlushReason: string | null = null;
let safetyTimer: any = null;

export function runAfterFirstNoteListPaint(cb: () => void, fallbackMs = 500) {
  if (firstNoteListPainted) {
    setTimeout(cb, 0);
    return;
  }
  let fired = false;
  const invokeOnce = () => {
    if (fired) {
      return;
    }
    fired = true;
    cb();
  };
  afterFirstPaintCallbacks.push(invokeOnce);
  setTimeout(invokeOnce, fallbackMs);
}

(window as any).__racoonFlushStartupTrace = () => {
  if (pendingFlushReason && !reported) {
    flushStartupTrace(pendingFlushReason);
  }
};

const REQUIRED_MILESTONES = [
  'fe.bootstrap_done',
  'fe.note_list_done',
  'fe.unread_count_done',
  'fe.last_week_done',
  'fe.note_batch_sync_ipc_done',
];

function nowEpochMs(): number {
  return performance.timeOrigin + performance.now();
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function initStartupTraceObserver() {
  try {
    if (typeof PerformanceObserver !== 'undefined') {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          longTasks.push({
            startPerfMs: round2(entry.startTime),
            durationMs: round2(entry.duration),
          });
        }
      });
      obs.observe({entryTypes: ['longtask']});
    }
  } catch {
    // WKWebView may not support longtask observer; ignore cleanly.
  }

  // Fallback rAF frame-gap detector for first 5s to catch main-thread stalls > 50ms
  let lastRaf = performance.now();
  const startRaf = lastRaf;
  const tick = (now: number) => {
    const gap = now - lastRaf;
    if (gap > 50 && now - startRaf < 8000) {
      marks.push({
        name: 'fe.raf_stall',
        epochMs: performance.timeOrigin + now,
        perfMs: round2(now),
        detail: {gapMs: round2(gap), fromPerfMs: round2(lastRaf)},
      });
    }
    lastRaf = now;
    if (!reported && now - startRaf < 8000) {
      requestAnimationFrame(tick);
    }
  };
  requestAnimationFrame(tick);

  safetyTimer = setTimeout(() => {
    if (!reported) {
      flushStartupTrace('timeout_fallback');
    }
  }, 9000);
}

export function markStartup(name: string, detail?: Record<string, any>) {
  const perfMs = performance.now();
  marks.push({
    name,
    epochMs: performance.timeOrigin + perfMs,
    perfMs: round2(perfMs),
    detail,
  });

  if (REQUIRED_MILESTONES.includes(name)) {
    milestoneDone.add(name);
    if (name === 'fe.note_list_done') {
      requestAnimationFrame(() => {
        const rafMs = performance.now();
        marks.push({
          name: 'fe.first_note_list_paint_raf',
          epochMs: performance.timeOrigin + rafMs,
          perfMs: round2(rafMs),
        });
        firstNoteListPainted = true;
        if (afterFirstPaintCallbacks.length) {
          const cbs = afterFirstPaintCallbacks.splice(0, afterFirstPaintCallbacks.length);
          setTimeout(() => {
            for (const cb of cbs) {
              cb();
            }
          }, 0);
        }
      });
    }
    if (!reported && REQUIRED_MILESTONES.every((m) => milestoneDone.has(m))) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          flushStartupTrace('all_milestones_settled');
        });
      });
    }
  }
}

export function flushStartupTrace(reason: string) {
  if (reported) {
    return;
  }

  // Only incur IPC serialization when Rust launched with RACOON_STARTUP_TRACE enabled
  if (!(window as any).__RACOON_STARTUP_TRACE__) {
    pendingFlushReason = reason;
    return;
  }
  reported = true;
  pendingFlushReason = null;
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }

  const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const nav = navEntries[0]
    ? {
        fetchStart: round2(navEntries[0].fetchStart),
        responseStart: round2(navEntries[0].responseStart),
        responseEnd: round2(navEntries[0].responseEnd),
        domInteractive: round2(navEntries[0].domInteractive),
        domContentLoadedEventStart: round2(navEntries[0].domContentLoadedEventStart),
        domContentLoadedEventEnd: round2(navEntries[0].domContentLoadedEventEnd),
        domComplete: round2(navEntries[0].domComplete),
        loadEventStart: round2(navEntries[0].loadEventStart),
        loadEventEnd: round2(navEntries[0].loadEventEnd),
      }
    : null;

  const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((r) => ({
    name: r.name.replace(/^tauri:\/\/localhost\//, ''),
    initiatorType: r.initiatorType,
    startTime: round2(r.startTime),
    responseEnd: round2(r.responseEnd),
    duration: round2(r.duration),
    transferSize: r.transferSize,
    encodedBodySize: r.encodedBodySize,
    decodedBodySize: r.decodedBodySize,
  }));

  const paints = performance.getEntriesByType('paint').map((p) => ({
    name: p.name,
    startTime: round2(p.startTime),
    epochMs: performance.timeOrigin + p.startTime,
  }));

  const report = {
    reason,
    href: location.href,
    timeOrigin: performance.timeOrigin,
    settledEpochMs: nowEpochMs(),
    settledPerfMs: round2(performance.now()),
    missingMilestones: REQUIRED_MILESTONES.filter((m) => !milestoneDone.has(m)),
    navigation: nav,
    paints,
    resources,
    longTasks,
    marks,
  };

  invoke('startup_trace_report_ctrl', {
    payload: JSON.stringify(report),
    autoExit: true,
  }).catch(() => {});
}
