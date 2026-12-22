import {Injectable, NgZone} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {BehaviorSubject, Subject} from 'rxjs';
import {db, NoteItem, NoteVisits} from '../../../share/services/db.service';
import {I18nService} from '../../../share/i18n';
import {
  createDefaultAuditSettings,
  createEmptyHabitProfile,
  extractContentTraits,
  HabitLogRecord,
  HabitProfile,
  HabitWorkerStatus,
  NoteAuditFeedbackRecord,
  NoteAuditProgressPayload,
  NoteAuditResultRecord,
  NoteAuditScanScope,
  NoteAuditScoredEntry,
  NoteAuditSettings,
  NoteAuditTier,
  NoteAuditWeights,
  NoteLlmConfigInput,
  NoteLlmConfigView,
  trimmedLengthFast,
} from './note-audit.types';

const FAST_HASH_FULL_LIMIT = 65_536;
const TRIGRAM_SOURCE_LIMIT = 8_192;
const AUDIT_IPC_MAX_CHARS = 12_000;

function fnv1aChunk(h: number, chunk: string): number {
  for (let i = 0; i < chunk.length; i++) {
    h ^= chunk.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h;
}

function computeFastHash(title: string, content: string): string {
  const t = title || '';
  const c = content || '';
  const totalLen = t.length + 5 + c.length;
  let h1 = 0x811c9dc5;
  if (c.length <= FAST_HASH_FULL_LIMIT) {
    h1 = fnv1aChunk(h1, t);
    h1 = fnv1aChunk(h1, '\n---\n');
    h1 = fnv1aChunk(h1, c);
    return `${totalLen}_${(h1 >>> 0).toString(16)}`;
  }
  // 超大文档 O(1) 抽样指纹（头 32KB + 中 16KB + 尾 16KB + 精确总长度），避免遍历 20MB 字符串阻塞主线程
  const midStart = Math.max(0, Math.floor(c.length / 2) - 8192);
  h1 = fnv1aChunk(h1, t);
  h1 = fnv1aChunk(h1, '\n---\n');
  h1 = fnv1aChunk(h1, c.slice(0, 32_768));
  h1 = fnv1aChunk(h1, c.slice(midStart, midStart + 16_384));
  h1 = fnv1aChunk(h1, c.slice(-16_384));
  return `${totalLen}_${(h1 >>> 0).toString(16)}`;
}

function buildAuditIpcContent(content: string): string {
  const c = content || '';
  if (c.length <= AUDIT_IPC_MAX_CHARS) return c;
  const head = c.slice(0, 8000);
  const tail = c.slice(-2000);
  return `${head}\n\n...[超大文档共 ${c.length} 字，中间已省略]...\n\n${tail}`;
}

function buildCharTrigrams(title: string, content: string): Set<string> {
  // 务必先截取前 8KB 再做大小写与正则清洗，防止 20MB 超大文档触发主线程卡死
  const rawHead = `${title || ''}${content ? content.slice(0, TRIGRAM_SOURCE_LIMIT) : ''}`;
  const clean = rawHead
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[\s#*_`>\-\[\]().,!?;:'"《》【】，。！？、]/g, '');
  const set = new Set<string>();
  if (clean.length < 18) {
    return set;
  }
  const sample = clean.slice(0, 600);
  for (let i = 0; i <= sample.length - 3; i += 2) {
    set.add(sample.slice(i, i + 3));
  }
  return set;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const g of small) {
    if (big.has(g)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function calcActivityScore(visitCount: number, updateDate: number, createDate: number): number {
  const now = Date.now();
  const refTime = Math.max(updateDate || 0, createDate || 0);
  const ageDays = refTime > 0 ? Math.max(0, (now - refTime) / 86_400_000) : 365;
  // 访问热度贡献 0~55
  const visitPart = Math.min(55, Math.round(Math.log2(Math.max(0, visitCount) + 1) * 16));
  // 新近度贡献 0~45（近 7 天满分，半年后逐步衰减）
  let recencyPart = 45;
  if (ageDays > 7) {
    recencyPart = Math.max(6, Math.round(45 * Math.exp(-(ageDays - 7) / 140)));
  }
  return Math.max(5, Math.min(100, visitPart + recencyPart));
}

@Injectable({providedIn: 'root'})
export class NoteAuditService {
  public readonly settings$ = new BehaviorSubject<NoteAuditSettings>(createDefaultAuditSettings());
  public readonly entries$ = new BehaviorSubject<NoteAuditScoredEntry[]>([]);
  public readonly habitProfile$ = new BehaviorSubject<HabitProfile>(
    createEmptyHabitProfile(createDefaultAuditSettings().weights)
  );
  public readonly feedback$ = new BehaviorSubject<NoteAuditFeedbackRecord[]>([]);
  public readonly habitLogs$ = new BehaviorSubject<HabitLogRecord[]>([]);
  public readonly workerStatus$ = new BehaviorSubject<HabitWorkerStatus>({
    running: false,
    pendingCount: 0,
    currentTask: null,
  });
  public readonly llmConfigured$ = new BehaviorSubject<boolean>(false);
  public readonly llmModel$ = new BehaviorSubject<string>('');
  public readonly scanning$ = new BehaviorSubject<boolean>(false);
  public readonly scanProgress$ = new BehaviorSubject<NoteAuditProgressPayload | null>(null);
  public readonly failedHashes$ = new BehaviorSubject<string[]>([]);
  public readonly scanStartedAt$ = new BehaviorSubject<number | null>(null);
  public readonly lastScanError$ = new BehaviorSubject<string | null>(null);
  public readonly openDrawer$ = new Subject<void>();

  private resultsByHash = new Map<string, NoteAuditResultRecord>();
  private unlistenProgress?: UnlistenFn;
  private unlistenHabitStatus?: UnlistenFn;
  private initialized = false;
  private contentEntriesLoaded = false;
  private saveSettingsTimer: any = null;

  constructor(
    private zone: NgZone,
    private i18n: I18nService,
  ) {
    this.i18n.locale$.subscribe(() => {
      if (this.entries$.value.length > 0) {
        this.recomputeScoresInMemory();
      }
    });
    this.i18n.rustSynced$.subscribe(() => {
      if (this.initialized) {
        void this.refreshState();
      }
    });
  }

  get settings(): NoteAuditSettings {
    return this.settings$.value;
  }

  get cleanupCount(): number {
    return this.entries$.value.filter((e) => e.tier === 'cleanup').length;
  }

  async ensureInitialized(options?: { includeContent?: boolean }): Promise<void> {
    const wantContent = Boolean(options?.includeContent);
    if (!this.unlistenProgress) {
      this.unlistenProgress = await listen<NoteAuditProgressPayload>(
        'NOTE_AUDIT_PROGRESS',
        (ev) => {
          const payload = ev.payload;
          this.zone.run(() => {
            if (payload.record) {
              this.resultsByHash.set(payload.record.noteHash, payload.record);
              const prevFailed = this.failedHashes$.value;
              if (prevFailed.includes(payload.record.noteHash)) {
                this.failedHashes$.next(prevFailed.filter((h) => h !== payload.record!.noteHash));
              }
              this.applySingleRecordInMemory(payload.record);
            } else if (payload.error) {
              this.lastScanError$.next(payload.error);
              if (payload.noteHash && !this.failedHashes$.value.includes(payload.noteHash)) {
                this.failedHashes$.next([...this.failedHashes$.value, payload.noteHash]);
              }
            }
            this.scanProgress$.next(payload);
            if (payload.finished) {
              this.scanning$.next(false);
            }
          });
        }
      );
    }
    if (!this.unlistenHabitStatus) {
      this.unlistenHabitStatus = await listen<{
        running: boolean;
        pendingCount: number;
        currentTask?: string | null;
        updated?: boolean;
      }>('NOTE_AUDIT_HABIT_STATUS', (ev) => {
        const p = ev.payload;
        this.zone.run(() => {
          this.workerStatus$.next({
            running: !!p?.running,
            pendingCount: p?.pendingCount || 0,
            currentTask: p?.currentTask || null,
          });
          if (p?.updated) {
            void this.refreshState({ includeContent: this.contentEntriesLoaded });
          }
        });
      });
    }
    if (!this.initialized) {
      this.initialized = true;
      await this.refreshState({ includeContent: wantContent });
    } else if (wantContent && !this.contentEntriesLoaded) {
      await this.recomputeEntries({ includeContent: true });
    }
  }

  async refreshState(options?: { includeContent?: boolean }): Promise<void> {
    try {
      const bundle = await invoke<any>('note_audit_get_state');
      this.applyBundle(bundle);
      const includeContent = options?.includeContent ?? this.contentEntriesLoaded;
      await this.recomputeEntries({ includeContent });
    } catch {
      // ignore on early boot
    }
  }

  private applyBundle(bundle: any): void {
    if (!bundle) return;
    if (bundle.settings) {
      this.settings$.next(bundle.settings);
    }
    this.llmConfigured$.next(!!bundle.llmConfigured);
    this.llmModel$.next(bundle.llmModel || '');
    this.resultsByHash.clear();
    for (const r of (bundle.results || []) as NoteAuditResultRecord[]) {
      this.resultsByHash.set(r.noteHash, r);
    }
    if (bundle.feedback) {
      this.feedback$.next(bundle.feedback);
    }
    if (bundle.habitProfile) {
      this.habitProfile$.next(bundle.habitProfile);
    }
    if (bundle.habitLogs) {
      this.habitLogs$.next(bundle.habitLogs);
    }
    if (bundle.workerStatus) {
      this.workerStatus$.next(bundle.workerStatus);
    }
  }

  /**
   * 拖动滑杆或切换开关后立即 0ms 本地重算所有笔记分数，防抖落盘 Rust SQLite。
   */
  updateSettingsLive(next: NoteAuditSettings, immediateSave = false): void {
    const clamped: NoteAuditSettings = {
      ...next,
      cleanupThreshold: Math.max(15, Math.min(75, Math.round(next.cleanupThreshold))),
      keepThreshold: Math.max(
        Math.min(90, Math.round(next.cleanupThreshold) + 10),
        Math.min(92, Math.round(next.keepThreshold))
      ),
      weights: {
        irreplaceability: Math.max(0, Math.min(100, Math.round(next.weights.irreplaceability))),
        reusability: Math.max(0, Math.min(100, Math.round(next.weights.reusability))),
        signal: Math.max(0, Math.min(100, Math.round(next.weights.signal))),
        longevity: Math.max(0, Math.min(100, Math.round(next.weights.longevity))),
        redundancy: Math.max(0, Math.min(100, Math.round(next.weights.redundancy))),
        activity: Math.max(0, Math.min(100, Math.round(next.weights.activity))),
      },
    };
    this.settings$.next(clamped);
    // 0ms 即时重算当前列表分数
    this.recomputeScoresInMemory();

    clearTimeout(this.saveSettingsTimer);
    const persist = async () => {
      try {
        const bundle = await invoke<any>('note_audit_save_settings', {settings: clamped});
        this.applyBundle(bundle);
        this.recomputeScoresInMemory();
      } catch {
        // ignore
      }
    };
    if (immediateSave) {
      void persist();
    } else {
      this.saveSettingsTimer = setTimeout(() => void persist(), 260);
    }
  }

  async getLlmConfig(): Promise<NoteLlmConfigView> {
    return invoke<NoteLlmConfigView>('note_audit_get_llm_config');
  }

  async saveLlmConfig(input: NoteLlmConfigInput): Promise<NoteLlmConfigView> {
    const view = await invoke<NoteLlmConfigView>('note_audit_save_llm_config', {input});
    await this.refreshState();
    return view;
  }

  async testLlmConfig(input: NoteLlmConfigInput): Promise<string> {
    return invoke<string>('note_audit_test_llm', {input});
  }

  async startScan(
    options: {force?: boolean; scope?: NoteAuditScanScope; onlyNoteHashes?: string[]} = {}
  ): Promise<void> {
    await this.ensureInitialized({ includeContent: true });
    // 先刷新一次内存基线与去重表（走截断摘要接口，永不拉 20MB 全文进 WebView），后续扫描期间每条推送仅走 O(1) 内存更新
    await this.recomputeEntries({ includeContent: true });

    const now = Date.now();
    const scope = options.scope || 'all';
    const hashFilter = options.onlyNoteHashes ? new Set(options.onlyNoteHashes) : null;

    const targetEntries = this.entries$.value.filter((entry) => {
      if (hashFilter && !hashFilter.has(entry.noteHash)) {
        return false;
      }
      if (!hashFilter) {
        if (scope === 'stale_30d') {
          const refTime = Math.max(entry.updateDate || 0, entry.createDate || 0);
          if (refTime > 0 && now - refTime < 30 * 86_400_000) {
            return false;
          }
        } else if (scope === 'short_200') {
          if (entry.charCount > 200) {
            return false;
          }
        }
      }
      return true;
    });

    const items = targetEntries.map((e) => ({
      noteId: e.noteId,
      noteHash: e.noteHash,
      contentHash: computeFastHash(e.title, e.content),
      title: e.title,
      content: buildAuditIpcContent(e.content),
      visitCount: e.visitCount,
      updateDate: e.updateDate,
      createDate: e.createDate,
    }));

    if (!hashFilter) {
      this.failedHashes$.next([]);
    } else {
      this.failedHashes$.next(this.failedHashes$.value.filter((h) => !hashFilter.has(h)));
    }
    this.lastScanError$.next(null);
    this.scanStartedAt$.next(Date.now());
    this.scanning$.next(true);
    this.scanProgress$.next({
      done: 0,
      total: items.length,
      currentTitle: this.i18n.t('note.audit.preparingQueue'),
      noteHash: null,
      record: null,
      error: null,
      finished: false,
      cancelled: false,
      skippedCached: 0,
      localFastCount: 0,
      llmCount: 0,
      failedCount: 0,
      stage: 'local_fast',
    });

    try {
      await invoke('note_audit_start_scan', {
        items,
        force: !!options.force,
      });
    } catch (err: any) {
      const msg = String(err?.message || err || this.i18n.t('note.audit.startScanFailed'));
      this.scanning$.next(false);
      this.lastScanError$.next(msg);
      this.scanProgress$.next({
        done: 0,
        total: items.length,
        currentTitle: '',
        noteHash: null,
        record: null,
        error: msg,
        finished: true,
        cancelled: false,
        stage: 'done',
      });
    }
  }

  async cancelScan(): Promise<void> {
    try {
      await invoke('note_audit_cancel_scan');
    } catch {
      // ignore
    }
    this.scanning$.next(false);
  }

  async setNoteProtected(entry: NoteAuditScoredEntry, protectedFlag: boolean): Promise<void> {
    const bundle = await invoke<any>('note_audit_set_protected', {
      note_hash: entry.noteHash,
      note_id: entry.noteId,
      protected: protectedFlag,
      title_hint: entry.title,
      char_count: entry.charCount,
      activity: entry.activityScore,
      redundancy: entry.redundancyScore,
      raw_content: buildAuditIpcContent(entry.content),
    });
    this.applyBundle(bundle);
    this.recomputeScoresInMemory();
  }

  async triggerHabitSynthesis(): Promise<void> {
    const bundle = await invoke<any>('note_audit_trigger_habit_synthesis');
    this.applyBundle(bundle);
  }

  async recordNoteFeedback(
    note: NoteItem,
    action: 'deleted' | 'protected' | 'restored'
  ): Promise<void> {
    try {
      await this.ensureInitialized();
      if (!this.settings$.value.enableHabitLearning) {
        return;
      }
      const hash = this.noteKey(note);
      const existing = this.entries$.value.find((e) => e.noteHash === hash);
      const res = existing?.result || this.resultsByHash.get(hash) || null;
      const content = note.content || '';
      const contentHead = content.slice(0, 8000);
      const hasCode =
        res?.hasCodeSnippet ??
        (/```/.test(contentHead) || /\b(docker|kubectl|ssh|curl|git|SELECT\s+.+\s+FROM)\b/i.test(contentHead));
      const alreadyAudited = !!res && (res.analyzedBy === 'llm' || res.analyzedBy === 'local_secret');

      const bundle = await invoke<any>('note_audit_record_feedback', {
        input: {
          noteHash: hash,
          titleHint: (note.title || this.i18n.t('note.unnamedShort')).slice(0, 48),
          category: res?.category || (trimmedLengthFast(content) < 10 ? 'junk' : 'draft'),
          action,
          charCount: trimmedLengthFast(content),
          hasCode,
          irreplaceability: res?.irreplaceability ?? 45,
          reusability: res?.reusability ?? 45,
          signal: res?.signal ?? (trimmedLengthFast(content) < 10 ? 10 : 45),
          longevity: res?.longevity ?? 45,
          redundancy: existing?.redundancyScore ?? 70,
          activity: existing?.activityScore ?? calcActivityScore(0, note.updateDate || 0, note.createDate || 0),
          verdictHint: res?.verdict || (action === 'deleted' ? this.i18n.t('note.audit.feedbackDeleted') : this.i18n.t('note.audit.feedbackRestored')),
          rawContent: content.slice(0, 4000),
          alreadyAudited,
        },
      });
      this.applyBundle(bundle);
      this.recomputeScoresInMemory();
    } catch {
      // feedback recording should never block normal note ops
    }
  }

  async deleteFeedback(id: number): Promise<void> {
    const bundle = await invoke<any>('note_audit_delete_feedback', {id});
    this.applyBundle(bundle);
    this.recomputeScoresInMemory();
  }

  async clearFeedback(): Promise<void> {
    const bundle = await invoke<any>('note_audit_clear_feedback');
    this.applyBundle(bundle);
    this.recomputeScoresInMemory();
  }

  async toggleMutedTrait(traitKey: string, muted: boolean): Promise<void> {
    const bundle = await invoke<any>('note_audit_toggle_muted_trait', {
      trait_key: traitKey,
      muted,
    });
    this.applyBundle(bundle);
    this.recomputeScoresInMemory();
  }

  private noteKey(n: NoteItem): string {
    return n.hash || `id_${n.id}`;
  }

  async recomputeEntries(options?: { includeContent?: boolean }): Promise<void> {
    const includeContent = Boolean(options?.includeContent);
    const [notes, visits] = await Promise.all([
      includeContent ? db.getNoteAuditInputs() : db.getAllNoteSummaries(),
      db.getAll('note_visits'),
    ]);
    if (includeContent) {
      this.contentEntriesLoaded = true;
    }
    const visitMap = new Map<string, number>();
    for (const v of visits as NoteVisits[]) {
      if (v.nodeHash) {
        visitMap.set(v.nodeHash, (visitMap.get(v.nodeHash) || 0) + (v.count || 0));
      }
    }

    const activeNotes = (notes as NoteItem[]).filter((n) => !n.isDelete && n.id != null);

    // 仅在体检工作台/扫描模式加载了截断正文时执行 O(N^2) 重复度计算；侧栏状态卡片走零开销摘要模式！
    const dupInfo = new Map<string, {score: number; ofTitle?: string; ofHash?: string}>();
    if (includeContent) {
      const trigrams = activeNotes.map((n) => ({
        hash: this.noteKey(n),
        title: n.title || this.i18n.t('note.unnamed'),
        len: n.contentLength ?? trimmedLengthFast(n.content),
        grams: buildCharTrigrams(n.title || '', n.content || ''),
      }));

      for (let i = 0; i < trigrams.length; i++) {
        const cur = trigrams[i];
        let maxSim = 0;
        let dupTitle: string | undefined;
        let dupHash: string | undefined;
        if (cur.grams.size >= 8) {
          for (let j = 0; j < trigrams.length; j++) {
            if (i === j) continue;
            const other = trigrams[j];
            if (other.grams.size < 8) continue;
            // 优先让篇幅更短或更早的那一篇承担“重复副本”扣分
            const sim = jaccardSimilarity(cur.grams, other.grams);
            if (sim > maxSim && (other.len >= cur.len || sim >= 0.88)) {
              maxSim = sim;
              dupTitle = other.title;
              dupHash = other.hash;
            }
          }
        }
        if (maxSim >= 0.42) {
          const uniqueness = Math.max(10, Math.round((1 - maxSim) * 100));
          dupInfo.set(cur.hash, {score: uniqueness, ofTitle: dupTitle, ofHash: dupHash});
        } else {
          dupInfo.set(cur.hash, {score: 92});
        }
      }
    }

    const prevScannedAt = new Map<string, number | undefined>();
    for (const prev of this.entries$.value) {
      if (prev.justScannedAt) {
        prevScannedAt.set(prev.noteHash, prev.justScannedAt);
      }
    }

    const entries: NoteAuditScoredEntry[] = activeNotes.map((n) => {
      const hash = this.noteKey(n);
      const title = n.title || this.i18n.t('note.unnamed');
      const content = n.content || '';
      const cHash = includeContent ? computeFastHash(title, content) : '';
      const result = this.resultsByHash.get(hash) || null;
      const visitCount = visitMap.get(hash) || 0;
      const activityScore = calcActivityScore(visitCount, n.updateDate || 0, n.createDate || 0);
      const dup = dupInfo.get(hash) || {score: 92};
      const base: NoteAuditScoredEntry = {
        noteId: n.id!,
        noteHash: hash,
        title,
        content,
        desc: n.desc || '',
        charCount: includeContent ? (n.contentLength ?? trimmedLengthFast(content)) : (n.contentLength ?? (n.desc || '').length),
        visitCount,
        updateDate: n.updateDate || 0,
        createDate: n.createDate || 0,
        result,
        stale: includeContent ? (!!result && result.contentHash !== '' && result.contentHash !== cHash) : false,
        activityScore,
        redundancyScore: dup.score,
        duplicateOfTitle: dup.ofTitle,
        duplicateOfHash: dup.ofHash,
        traits: extractContentTraits(title, includeContent ? content : (n.desc || '')),
        traitDelta: 0,
        categoryDelta: 0,
        habitDelta: 0,
        finalScore: 0,
        tier: 'unscanned',
        justScannedAt: prevScannedAt.get(hash),
      };
      return this.scoreEntry(base);
    });

    this.entries$.next(entries);
  }

  /**
   * 扫描推送单条结果时的 O(1) 内存增量更新，避免每扫 1 篇都重读 IndexedDB 与 O(N^2) 去重。
   */
  private applySingleRecordInMemory(record: NoteAuditResultRecord): void {
    const current = this.entries$.value;
    const idx = current.findIndex((e) => e.noteHash === record.noteHash);
    if (idx < 0) {
      void this.recomputeEntries({ includeContent: this.contentEntriesLoaded });
      return;
    }
    const target = current[idx];
    const cHash = computeFastHash(target.title, target.content);
    const updated = this.scoreEntry({
      ...target,
      result: record,
      stale: record.contentHash !== '' && record.contentHash !== cHash,
      justScannedAt: Date.now(),
    });
    const next = current.slice();
    next[idx] = updated;
    this.entries$.next(next);
  }

  /**
   * 本地立即移除已移入回收站的条目，消除交互等待感。
   */
  public removeEntriesLocally(hashes: Set<string>): void {
    const next = this.entries$.value.filter((e) => !hashes.has(e.noteHash));
    this.entries$.next(next);
  }

  /**
   * 从回收站撤销恢复一篇笔记，并同步反馈给习惯引擎。
   */
  public async restoreNoteFromTrash(noteId: number): Promise<void> {
    const note = await db.get('note', noteId);
    await db.update('note', noteId, {isDelete: false});
    if (note) {
      void this.recordNoteFeedback(note as NoteItem, 'restored');
    }
    await this.recomputeEntries({ includeContent: this.contentEntriesLoaded });
  }

  private recomputeScoresInMemory(): void {
    const current = this.entries$.value;
    if (!current.length) return;
    const next = current.map((e) => {
      const latestResult = this.resultsByHash.get(e.noteHash) ?? e.result;
      return this.scoreEntry({...e, result: latestResult});
    });
    this.entries$.next(next);
  }

  /**
   * 融合显性滑杆权重与 6 维隐性清理习惯，得到最终参与文章评定的生效权重。
   */
  public getEffectiveWeights(
    settings: NoteAuditSettings = this.settings$.value,
    habit: HabitProfile = this.habitProfile$.value
  ): NoteAuditWeights {
    const manual = settings.weights;
    if (!settings.enableHabitLearning || !habit || habit.confidence <= 0) {
      return {...manual};
    }
    const alpha = Math.max(0, Math.min(0.45, habit.confidence / 100));
    const h = habit.dimensionScores || manual;
    const blend = (m: number, hb: number) =>
      Math.max(0, Math.min(100, Math.round(m * (1 - alpha) + hb * alpha)));
    return {
      irreplaceability: blend(manual.irreplaceability, h.irreplaceability),
      reusability: blend(manual.reusability, h.reusability),
      signal: blend(manual.signal, h.signal),
      longevity: blend(manual.longevity, h.longevity),
      redundancy: blend(manual.redundancy, h.redundancy),
      activity: blend(manual.activity, h.activity),
    };
  }

  private scoreEntry(entry: NoteAuditScoredEntry): NoteAuditScoredEntry {
    const res = entry.result;
    if (!res) {
      return {
        ...entry,
        traitDelta: 0,
        categoryDelta: 0,
        habitDelta: 0,
        finalScore: 0,
        tier: 'unscanned',
        protectionReason: undefined,
      };
    }

    const settings = this.settings$.value;
    const habitProfile = this.habitProfile$.value;
    const w = this.getEffectiveWeights(settings, habitProfile);
    const sumW =
      w.irreplaceability +
      w.reusability +
      w.signal +
      w.longevity +
      w.redundancy +
      w.activity;

    const weightedRaw =
      sumW > 0
        ? (res.irreplaceability * w.irreplaceability +
            res.reusability * w.reusability +
            res.signal * w.signal +
            res.longevity * w.longevity +
            entry.redundancyScore * w.redundancy +
            entry.activityScore * w.activity) /
          sumW
        : (res.irreplaceability + res.reusability + res.signal + res.longevity) / 4;

    let categoryDelta = 0;
    let traitDelta = 0;
    let habitDelta = 0;
    if (settings.enableHabitLearning) {
      const traitBiasMap = habitProfile.traitBias || {};
      let rawTraitSum = 0;
      for (const tk of entry.traits || []) {
        rawTraitSum += traitBiasMap[tk] || 0;
      }
      traitDelta = Math.max(-14, Math.min(16, rawTraitSum));
      categoryDelta = habitProfile.categoryBias?.[res.category] || 0;

      // 防止粗粒度分类负偏置误伤结构化速查表/命令手册/图文指南
      const isCheatsheetOrGuide =
        (entry.traits || []).some(
          (tk) => tk === 'structured_table' || tk === 'command_cheatsheet' || tk === 'visual_guide'
        ) &&
        res.signal >= 70 &&
        res.reusability >= 55;
      if ((traitDelta > 0 || isCheatsheetOrGuide) && categoryDelta < 0) {
        categoryDelta = 0;
      }
      habitDelta = Math.max(-16, Math.min(18, categoryDelta + traitDelta));
    }

    let score = Math.max(0, Math.min(100, Math.round(weightedRaw + habitDelta)));
    let tier: NoteAuditTier;
    let protectionReason: string | undefined;

    // 1. 用户手动豁免保护（最高优先级）
    if (res.protectedByUser) {
      score = Math.max(score, 95);
      tier = 'protected';
      protectionReason = this.i18n.t('note.audit.protectManualReason');
    }
    // 2. Hard protection for credentials and sensitive assets
    else if (
      settings.protectCredentials &&
      (res.isSensitive || res.localSecretDetected || res.category === 'credential')
    ) {
      score = Math.max(score, 92);
      tier = 'protected';
      protectionReason = res.localSecretDetected
        ? this.i18n.t('note.audit.protectSecretReason')
        : this.i18n.t('note.audit.protectSensitiveReason');
    } else {
      // 3. 短代码/命令行片段保底（不因字数短被误判）
      if (
        settings.protectShortSnippets &&
        (res.hasCodeSnippet || res.category === 'snippet') &&
        res.irreplaceability >= 60
      ) {
        score = Math.max(score, Math.max(settings.keepThreshold, 70));
      }
      // 4. 极高不可替代性保底（防止写得很乱但救命的个人经验掉进垃圾箱）
      if (res.irreplaceability >= 85 && res.category !== 'junk') {
        score = Math.max(score, Math.max(settings.keepThreshold + 4, 74));
      }

      if (score < settings.cleanupThreshold) {
        tier = 'cleanup';
      } else if (score < settings.keepThreshold) {
        tier = 'review';
      } else {
        tier = 'keep';
      }
    }

    return {
      ...entry,
      traitDelta,
      categoryDelta,
      habitDelta,
      finalScore: score,
      tier,
      protectionReason,
    };
  }
}
