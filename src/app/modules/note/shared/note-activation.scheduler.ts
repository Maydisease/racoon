import { Injectable, isDevMode, NgZone, Optional, SkipSelf } from '@angular/core';
import { invoke } from '@tauri-apps/api/tauri';

export interface NoteActivationToken {
  readonly noteId: number;
  readonly epoch: number;
  readonly isRapid: boolean;
  readonly activatedAt: number;
  readonly signal: AbortSignal;
  isStale(): boolean;
}

export interface NoteSwitchMetric {
  noteId: number;
  epoch: number;
  phase: 'frame0' | 'interactive' | 'settled';
  label: string;
  durationMs: number;
  isRapid: boolean;
}

export interface NoteSwitchTraceRecord {
  epoch: number;
  noteId: number;
  title: string;
  bytes: number;
  isRapid: boolean;
  clickTs: number;
  routerTs: number;
  dbSource: 'cache' | 'ipc' | 'mem' | 'skipped';
  spans: Record<string, number>;
  notes: string[];
  flushed: boolean;
}

/**
 * Centralized, cancellable note-switching lifecycle scheduler.
 *
 * Architectural contract for all Note module features (editor, WYSIWYG, preview,
 * media assets, Yjs collab, visit tracking, AI panels, backlinks, etc.):
 * - Tier 0 (`activate`): synchronous, <= 4ms (sidebar highlight + abort prior note)
 * - Tier 1 (`runInteractive` / `waitUntilSettled`): next rAF on normal click;
 *   automatically coalesced behind a 75ms settle window during rapid clicking (<140ms)
 * - Tier 2 (`runWhenSettled`): secondary/background work deferred until user rests
 *
 * Every timer, rAF, and AbortSignal registered on an activation is automatically
 * cancelled the moment the user clicks another note.
 */
@Injectable({ providedIn: 'root' })
export class NoteActivationScheduler {
  private static readonly RAPID_CLICK_WINDOW_MS = 140;
  private static readonly DEFAULT_RAPID_SETTLE_MS = 75;
  private static readonly SWITCH_GUARD_WINDOW_MS = 320;
  private static readonly INTERACTIVE_BUDGET_WARN_MS = 48;

  private epoch = 0;
  private lastActivateTs = 0;
  private switchGuardUntil = 0;
  private currentController: AbortController | null = null;
  private currentToken: NoteActivationToken | null = null;
  private activeTimers = new Set<ReturnType<typeof setTimeout>>();
  private activeRafs = new Set<number>();

  /** Rolling ring buffer of recent switch timings (inspectable by E2E tests / DevTools). */
  public readonly recentMetrics: NoteSwitchMetric[] = [];
  public readonly recentSwitchTraces: string[] = [];

  private pendingClick: { noteId: number; title: string; ts: number } | null = null;
  private activeTrace: NoteSwitchTraceRecord | null = null;

  constructor(private zone: NgZone, @Optional() @SkipSelf() private parent?: NoteActivationScheduler) {}

  /** Records the exact timestamp when the user clicks a sidebar item (before Angular Router runs). */
  public markListItemClick(noteId: number, title = ''): void {
    this.pendingClick = { noteId, title, ts: performance.now() };
  }

  /** Adds or accumulates a sub-phase timing span (in ms) on the current active note switch trace. */
  public addTraceSpan(name: string, durationMs: number, epoch?: number): void {
    const tr = this.activeTrace;
    if (!tr) return;
    if (epoch !== undefined && tr.epoch !== epoch) return;
    tr.spans[name] = Math.round(((tr.spans[name] || 0) + durationMs) * 10) / 10;
  }

  /** Attaches metadata (title, size, dbSource, notes) to the current active switch trace. */
  public updateTraceMeta(
    patch: { title?: string; bytes?: number; dbSource?: NoteSwitchTraceRecord['dbSource']; note?: string },
    epoch?: number,
  ): void {
    const tr = this.activeTrace;
    if (!tr) return;
    if (epoch !== undefined && tr.epoch !== epoch) return;
    if (patch.title !== undefined) tr.title = patch.title;
    if (patch.bytes !== undefined) tr.bytes = patch.bytes;
    if (patch.dbSource !== undefined) tr.dbSource = patch.dbSource;
    if (patch.note) tr.notes.push(patch.note);
  }

  /**
   * Measures the real WKWebView paint latency (raf1 + raf2) after synchronous DOM/CDR updates
   * and emits a compact 1-line trace to `/tmp/racoon-note-switch.log` + console.
   */
  public schedulePaintTraceFlush(token: NoteActivationToken, commitDoneTs = performance.now()): void {
    const tr = this.activeTrace;
    if (!tr || tr.epoch !== token.epoch || tr.flushed) return;
    this.zone.runOutsideAngular(() => {
      const raf1 = requestAnimationFrame(() => {
        this.activeRafs.delete(raf1);
        const t1 = performance.now();
        tr.spans['raf1'] = Math.round((t1 - commitDoneTs) * 10) / 10;
        const raf2 = requestAnimationFrame(() => {
          this.activeRafs.delete(raf2);
          const t2 = performance.now();
          tr.spans['raf2'] = Math.round((t2 - t1) * 10) / 10;
          this.flushTraceRecord(tr, t2, false);
        });
        this.activeRafs.add(raf2);
      });
      this.activeRafs.add(raf1);
    });
  }

  private flushTraceRecord(tr: NoteSwitchTraceRecord, endTs: number, superseded: boolean): void {
    if (tr.flushed) return;
    tr.flushed = true;
    const totalMs = Math.round((endTs - tr.clickTs) * 10) / 10;
    const clickToRouter = Math.round((tr.routerTs - tr.clickTs) * 10) / 10;
    const kb = tr.bytes >= 1024 ? `${Math.round(tr.bytes / 1024)}KB` : `${tr.bytes}B`;
    const spanStr = Object.entries(tr.spans)
      .map(([k, v]) => `${k}=${v}ms`)
      .join(' ');
    const noteStr = tr.notes.length ? ` | ${tr.notes.join(',')}` : '';
    const status = superseded ? 'SUPERSEDED' : totalMs >= 80 ? 'SLOW' : 'OK';
    const safeTitle = (tr.title || 'untitled').replace(/[\r\n]/g, ' ').slice(0, 28);
    const line =
      `[switch #${tr.epoch}] ${status} id=${tr.noteId} "${safeTitle}" (${kb}) rapid=${tr.isRapid} db=${tr.dbSource} | ` +
      `total=${totalMs}ms click->router=${clickToRouter}ms ${spanStr}${noteStr}`;

    this.recentSwitchTraces.push(line);
    if (this.recentSwitchTraces.length > 80) {
      this.recentSwitchTraces.splice(0, this.recentSwitchTraces.length - 80);
    }
    if (status === 'SLOW') {
      console.warn(line);
    } else if (isDevMode()) {
      console.debug(line);
    }
    if (typeof window !== 'undefined' && (window as any).__TAURI_IPC__) {
      void invoke('note_switch_trace_log_ctrl', { line }).catch(() => {});
    }
  }

  public get activeToken(): NoteActivationToken | null {
    return this.currentToken;
  }

  public get activeEpoch(): number {
    return this.epoch;
  }

  public isInsideSwitchGuardWindow(): boolean {
    return performance.now() <= this.switchGuardUntil;
  }

  /**
   * Begins a new note activation epoch.
   * Immediately cancels every pending timer, rAF, and AbortSignal from the previous note.
   */
  public activate(noteId: number): NoteActivationToken {
    const now = performance.now();
    if (this.activeTrace && !this.activeTrace.flushed) {
      this.flushTraceRecord(this.activeTrace, now, true);
    }
    this.cancelPendingHandles();
    const isRapid = this.lastActivateTs > 0 && now - this.lastActivateTs < NoteActivationScheduler.RAPID_CLICK_WINDOW_MS;
    this.lastActivateTs = now;
    this.switchGuardUntil = now + NoteActivationScheduler.SWITCH_GUARD_WINDOW_MS;

    // Each pane owns cancellation. The sidebar click and DB switch guard are shared.
    if (this.parent) {
      this.parent.switchGuardUntil = this.switchGuardUntil;
      if (this.parent.pendingClick?.noteId === noteId) {
        this.pendingClick = this.parent.pendingClick;
        this.parent.pendingClick = null;
      }
    }
    const myEpoch = ++this.epoch;
    const controller = new AbortController();
    this.currentController = controller;

    const matchedClick =
      this.pendingClick && this.pendingClick.noteId === noteId && now - this.pendingClick.ts < 2000
        ? this.pendingClick
        : null;
    this.pendingClick = null;
    this.activeTrace = {
      epoch: myEpoch,
      noteId,
      title: matchedClick?.title || '',
      bytes: 0,
      isRapid,
      clickTs: matchedClick ? matchedClick.ts : now,
      routerTs: now,
      dbSource: 'skipped',
      spans: {},
      notes: [],
      flushed: false,
    };

    const token: NoteActivationToken = {
      noteId,
      epoch: myEpoch,
      isRapid,
      activatedAt: now,
      signal: controller.signal,
      isStale: () => myEpoch !== this.epoch || controller.signal.aborted,
    };
    this.currentToken = token;
    return token;
  }

  /** Cancels all pending work (e.g. when leaving the Note route or locking the app). */
  public cancelAll(): void {
    this.epoch++;
    this.cancelPendingHandles();
    this.currentToken = null;
  }

  /**
   * During rapid clicking (<140ms between clicks), coalesces behind a short settle window
   * so intermediate notes skipped by the user never even hit SQLite/IPC or AST parsing.
   * On normal single clicks, resolves `true` immediately (0ms added latency).
   */
  public waitUntilSettled(
    token: NoteActivationToken,
    rapidDelayMs = NoteActivationScheduler.DEFAULT_RAPID_SETTLE_MS,
  ): Promise<boolean> {
    if (token.isStale()) {
      return Promise.resolve(false);
    }
    if (!token.isRapid || rapidDelayMs <= 0) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      let finished = false;
      const done = (ok: boolean) => {
        if (finished) return;
        finished = true;
        token.signal.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const onAbort = () => done(false);
      token.signal.addEventListener('abort', onAbort, { once: true });

      this.zone.runOutsideAngular(() => {
        const timer = setTimeout(() => {
          this.activeTimers.delete(timer);
          done(!token.isStale());
        }, rapidDelayMs);
        this.activeTimers.add(timer);
      });
    });
  }

  /**
   * Tier 1: Schedules primary interactive rendering (e.g. ProseMirror hydration, Markdown paint).
   * Runs on the next rAF for normal clicks, or after `rapidDelayMs + rAF` during rapid clicking.
   */
  public runInteractive(
    label: string,
    fn: (token: NoteActivationToken) => void | Promise<void>,
    opts?: { token?: NoteActivationToken | null; rapidDelayMs?: number },
  ): void {
    const token = opts?.token ?? this.currentToken;
    if (!token || token.isStale()) {
      return;
    }
    const rapidDelayMs = opts?.rapidDelayMs ?? NoteActivationScheduler.DEFAULT_RAPID_SETTLE_MS;

    const invokeInRaf = () => {
      if (token.isStale()) return;
      const rafId = requestAnimationFrame(() => {
        this.activeRafs.delete(rafId);
        if (token.isStale()) return;
        this.executeGuarded(token, 'interactive', label, fn);
      });
      this.activeRafs.add(rafId);
    };

    this.zone.runOutsideAngular(() => {
      if (token.isRapid && rapidDelayMs > 0) {
        const timer = setTimeout(() => {
          this.activeTimers.delete(timer);
          invokeInRaf();
        }, rapidDelayMs);
        this.activeTimers.add(timer);
      } else {
        invokeInRaf();
      }
    });
  }

  /**
   * Tier 2: Schedules secondary / background enrichment work (collab room, visit tracking,
   * cache pruning, future backlinks/AI panels) that must ONLY run once the user settles.
   */
  public runWhenSettled(
    label: string,
    delayMs: number,
    fn: (token: NoteActivationToken) => void | Promise<void>,
    explicitToken?: NoteActivationToken | null,
  ): void {
    const token = explicitToken ?? this.currentToken;
    if (!token || token.isStale()) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      const timer = setTimeout(() => {
        this.activeTimers.delete(timer);
        if (token.isStale()) return;
        this.executeGuarded(token, 'settled', label, fn);
      }, Math.max(0, delayMs));
      this.activeTimers.add(timer);
    });
  }

  private executeGuarded(
    token: NoteActivationToken,
    phase: 'interactive' | 'settled',
    label: string,
    fn: (token: NoteActivationToken) => void | Promise<void>,
  ): void {
    const start = performance.now();
    try {
      const result = fn(token);
      const syncMs = performance.now() - start;
      this.recordMetric(token, phase, label, syncMs);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    } catch (err) {
      if (isDevMode()) {
        console.error(`[NoteSwitchGuard] task "${label}" failed:`, err);
      }
    }
  }

  private recordMetric(
    token: NoteActivationToken,
    phase: NoteSwitchMetric['phase'],
    label: string,
    durationMs: number,
  ): void {
    const rounded = Math.round(durationMs * 100) / 100;
    this.recentMetrics.push({
      noteId: token.noteId,
      epoch: token.epoch,
      phase,
      label,
      durationMs: rounded,
      isRapid: token.isRapid,
    });
    if (this.recentMetrics.length > 60) {
      this.recentMetrics.splice(0, this.recentMetrics.length - 60);
    }
    if (
      isDevMode() &&
      phase === 'interactive' &&
      durationMs > NoteActivationScheduler.INTERACTIVE_BUDGET_WARN_MS
    ) {
      console.warn(
        `[NoteSwitchGuard] Interactive task "${label}" took ${rounded}ms (> ${NoteActivationScheduler.INTERACTIVE_BUDGET_WARN_MS}ms budget) on note #${token.noteId}`,
      );
    }
  }

  private cancelPendingHandles(): void {
    if (this.currentController) {
      try {
        this.currentController.abort();
      } catch {}
      this.currentController = null;
    }
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
    for (const rafId of this.activeRafs) {
      cancelAnimationFrame(rafId);
    }
    this.activeRafs.clear();
  }
}
