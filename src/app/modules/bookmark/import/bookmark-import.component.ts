import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnDestroy,
  QueryList,
  ViewChild,
  ViewChildren,
} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {v4 as uuid} from 'uuid';
import {
  BOOKMARK_COLOR_OPTIONS,
  BookmarkApi,
  BookmarkDraft,
  BookmarkItem,
  BookmarkReviewRange,
} from '../bookmark.api';
import {BookmarkService} from '../bookmark.service';
import {AiGateService} from '../../../share/services/ai-gate.service';
import {I18nService} from '../../../share/i18n';

const MAX_SOURCE_BYTES = 512 * 1024;
const UTF8_SAFE_CHAR_LIMIT = Math.floor(MAX_SOURCE_BYTES / 3);
const EMPTY_IDS = new Set<string>();
const AVATAR_COLORS = ['#3B82F6', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#6366F1', '#EF4444'];

export type BmNoticeTone = 'warn' | 'error' | 'ok' | 'info';
export type BmNoticeAction = 'settings' | 'clear' | 'unlock';

export interface BmImportNotice {
  tone: BmNoticeTone;
  text: string;
  action?: BmNoticeAction;
  actionLabel?: string;
}

export interface BmReviewSpot extends BookmarkReviewRange {
  startLine: number;
  endLine: number;
}

interface BmImportRun {
  id: string;
  revision: number;
  started: boolean;
  done: boolean;
  review: number | null;
  draftIds: Set<string>;
}

function normalizeUrlKey(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port ? `:${parsed.port}` : '';
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${port}${path}${parsed.search}`;
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/#.*$/, '')
      .replace(/\/+$/, '');
  }
}

@Component({
  selector: 'bookmark-import',
  templateUrl: './bookmark-import.component.html',
  styleUrls: ['./bookmark-import.component.scss'],
})
export class BookmarkImportComponent implements OnDestroy {
  @Input({required: true}) dock!: HTMLButtonElement;
  @ViewChild('sourceInput', {static: true}) private sourceInput!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('glass', {static: true}) private glass!: ElementRef<HTMLElement>;
  @ViewChild('panelContent', {static: true}) private panelContent!: ElementRef<HTMLElement>;
  @ViewChild('panelScroll', {static: true}) private panelScroll!: ElementRef<HTMLElement>;
  @ViewChild('collapseButton', {static: true}) private collapseButton!: ElementRef<HTMLButtonElement>;
  @ViewChildren('draftCard') private cards!: QueryList<ElementRef<HTMLElement>>;

  readonly NEW_CAT_PREFIX = '__new__:';

  open = false;
  moving = false;
  text = '';
  overLimit = false;
  engineConfigured: boolean | null = null;
  engineIsCodex = false;
  engineIsLocal = false;
  engineHostLabel = '';

  drafts: BookmarkDraft[] = [];
  organizing = false;
  stopping = false;
  scanned = 0;
  generated = 0;
  reviews: BmReviewSpot[] = [];
  importingId: string | null = null;
  importingAll = false;
  notice: BmImportNotice | null = null;
  waited = 0;
  received = 0;
  rechecking = false;

  private run: BmImportRun | null = null;
  private destroyed = false;
  private dockAnimations: Animation[] = [];
  private waitTimer: ReturnType<typeof setInterval> | null = null;
  private unlistenProgress: UnlistenFn | null = null;
  private draftCategoryChoices = new Map<string, string>();

  private itemsRef: BookmarkItem[] | null = null;
  private draftsRef: BookmarkDraft[] | null = null;
  private liveUrlKeys = new Set<string>();
  private cachedExistingIds = EMPTY_IDS;

  constructor(
    public service: BookmarkService,
    private api: BookmarkApi,
    private aiGate: AiGateService,
    private i18n: I18nService,
    private changes: ChangeDetectorRef,
    private zone: NgZone,
  ) {
    listen<{job_id: string; generated: number}>('BOOKMARK_IMPORT_PROGRESS', ({payload}) => {
      if (payload.job_id === this.run?.id) {
        this.zone.run(() => {
          this.received = payload.generated;
        });
      }
    })
      .then(unlisten => {
        if (this.destroyed) {
          unlisten();
        } else {
          this.unlistenProgress = unlisten;
        }
      })
      .catch(() => {});
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.unlistenProgress?.();
    this.stopWaiting();
    void this.releaseRun();
    this.dockAnimations.forEach(a => a.cancel());
    this.text = '';
    this.drafts = [];
  }

  get busy(): boolean {
    return this.organizing || this.stopping || this.importingId !== null || this.importingAll;
  }

  get paused(): boolean {
    return !!this.run && !this.run.done && !this.organizing;
  }

  get showProgress(): boolean {
    return this.organizing || this.paused;
  }

  get existingDraftIds(): Set<string> {
    if (!this.drafts.length) {
      return EMPTY_IDS;
    }
    const items = this.service.items;
    if (items !== this.itemsRef) {
      this.itemsRef = items;
      this.draftsRef = null;
      this.liveUrlKeys.clear();
      for (const item of items) {
        const key = normalizeUrlKey(item.url || item.normalizedUrl);
        if (key) this.liveUrlKeys.add(key);
      }
    }
    if (this.drafts !== this.draftsRef) {
      this.draftsRef = this.drafts;
      const matched = new Set<string>();
      for (const draft of this.drafts) {
        const key = normalizeUrlKey(draft.item.url);
        if (key && this.liveUrlKeys.has(key)) {
          matched.add(draft.id);
        }
      }
      this.cachedExistingIds = matched;
    }
    return this.cachedExistingIds;
  }

  get progressSummary(): string {
    if (this.paused) {
      return this.generated
        ? this.i18n.t('bookmark.textImport.progressPausedCount', {scanned: this.scanned, generated: this.generated})
        : this.i18n.t('bookmark.textImport.progressPaused', {scanned: this.scanned});
    }
    if (this.rechecking && this.reviews.length) {
      if (this.waited > 0) {
        return this.received
          ? this.i18n.t('bookmark.textImport.progressRecheckingWaitChars', {waited: this.waited, received: this.received})
          : this.i18n.t('bookmark.textImport.progressRecheckingWait', {waited: this.waited});
      }
      return this.i18n.t('bookmark.textImport.progressRechecking');
    }
    let out = this.i18n.t('bookmark.textImport.progressBase', {scanned: this.scanned, generated: this.generated});
    if (this.reviews.length) {
      out += this.i18n.t('bookmark.textImport.progressReviewsPart', {reviews: this.reviews.length});
    }
    if (this.waited > 0) {
      out += this.i18n.t(
        this.rechecking ? 'bookmark.textImport.progressRecheckPart' : 'bookmark.textImport.progressWaitPart',
        {waited: this.waited},
      );
      if (this.received) {
        out += this.i18n.t('bookmark.textImport.progressCharsPart', {received: this.received});
      }
    }
    return out;
  }

  openAiSettings(): void {
    this.aiGate.openAiSettings();
  }

  async togglePanel(programmatic = false): Promise<void> {
    if (this.importingId !== null || this.importingAll) {
      return;
    }
    if (this.moving) {
      if (!programmatic) return;
      this.dockAnimations.forEach(a => a.cancel());
      this.dockAnimations = [];
      this.moving = false;
    }
    const opening = !this.open;
    if (opening && !programmatic) {
      const ok = await this.aiGate.ensureEnabled(this.i18n.t('bookmark.textImport.aiFeatureName'));
      if (!ok || this.destroyed || this.open || this.moving) {
        return;
      }
    }
    if (opening) {
      void this.refreshEngineInfo();
    }

    const shell = this.glass.nativeElement;
    const content = this.panelContent.nativeElement;
    const full = shell.getBoundingClientRect();
    const icon = this.dock.getBoundingClientRect();
    const move = !matchMedia('(prefers-reduced-motion: reduce)').matches && full.width > 0 && full.height > 0;
    this.open = opening;
    this.moving = move;
    this.changes.detectChanges();

    const animations = move
      ? [
          shell.animate(
            opening
              ? [
                  {
                    transform: `translate3d(${icon.left - full.left}px, ${icon.top - full.top}px, 0) scale(${icon.width / full.width}, ${icon.height / full.height})`,
                    borderRadius: '50%',
                    opacity: 0.65,
                  },
                  {transform: 'none', borderRadius: '26px', opacity: 1},
                ]
              : [
                  {transform: 'none', borderRadius: '26px', opacity: 1},
                  {transform: 'none', borderRadius: '26px', opacity: 1, offset: 0.12},
                  {
                    transform: `translate3d(${icon.left - full.left}px, ${icon.top - full.top}px, 0) scale(${icon.width / full.width}, ${icon.height / full.height})`,
                    borderRadius: '50%',
                    opacity: 0.65,
                  },
                ],
            {
              duration: opening ? 470 : 440,
              easing: opening ? 'cubic-bezier(.22,.72,.25,1)' : 'cubic-bezier(.35,.04,.24,1)',
              fill: 'both',
            },
          ),
          content.animate(
            opening
              ? [
                  {opacity: 0, transform: 'translateY(-8px)'},
                  {offset: 0.62, opacity: 0, transform: 'translateY(-8px)'},
                  {opacity: 1, transform: 'none'},
                ]
              : [
                  {opacity: 1, transform: 'none'},
                  {offset: 0.33, opacity: 0, transform: 'translateY(-8px)'},
                  {opacity: 0, transform: 'translateY(-8px)'},
                ],
            {duration: opening ? 470 : 440, fill: 'both'},
          ),
          this.dock.animate(
            opening
              ? [{opacity: 1}, {offset: 0.23, opacity: 0}, {opacity: 0}]
              : [{opacity: 0}, {offset: 0.73, opacity: 0}, {opacity: 1}],
            {duration: opening ? 470 : 440, fill: 'both'},
          ),
        ]
      : null;

    if (animations) {
      this.dockAnimations = animations;
      try {
        await Promise.all(animations.map(a => a.finished));
      } catch {
        // Cancelled mid-flight
      }
      if (this.destroyed || this.dockAnimations !== animations) {
        return;
      }
      this.moving = false;
      this.changes.detectChanges();
      animations.forEach(a => a.cancel());
      this.dockAnimations = [];
    }

    if (!programmatic) {
      const target = opening ? this.sourceInput.nativeElement : this.dock;
      requestAnimationFrame(() => target.focus({preventScroll: true}));
    }
  }

  onTextEdit(value: string): void {
    const over =
      value.length > UTF8_SAFE_CHAR_LIMIT &&
      new TextEncoder().encode(value).length > MAX_SOURCE_BYTES;
    this.overLimit = over;
    if (over) {
      this.notice = {
        tone: 'warn',
        text: this.i18n.t('bookmark.textImport.overLimit'),
        action: 'clear',
        actionLabel: this.i18n.t('common.clear'),
      };
      return;
    }
    if (!this.organizing && !this.paused && !this.reviews.length) {
      this.notice = null;
      this.scanned = 0;
    }
  }

  runNoticeAction(action: BmNoticeAction): void {
    switch (action) {
      case 'settings':
        this.openAiSettings();
        break;
      case 'clear':
        this.text = '';
        this.overLimit = false;
        this.notice = null;
        this.scanned = 0;
        requestAnimationFrame(() => this.sourceInput.nativeElement.focus());
        break;
      case 'unlock':
        void this.stop();
        break;
    }
  }

  async organize(): Promise<void> {
    if (this.busy || this.overLimit || !this.text.trim() || (this.run?.done && this.reviews.length > 0)) {
      return;
    }
    const aiReady = await this.aiGate.ensureEnabled(this.i18n.t('bookmark.textImport.aiFeatureName'));
    if (!aiReady || this.destroyed) {
      return;
    }
    await this.refreshEngineInfo();

    if (this.paused && this.run) {
      await this.process(this.run, false);
      return;
    }

    this.stopping = true;
    await this.releaseRun();
    this.stopping = false;
    if (this.destroyed) return;

    this.scanned = 0;
    this.generated = 0;
    this.reviews = [];
    const run: BmImportRun = {
      id: uuid(),
      revision: 0,
      started: false,
      done: false,
      review: null,
      draftIds: new Set(),
    };
    this.run = run;
    await this.process(run, false);
  }

  async reviewSource(review: BmReviewSpot): Promise<void> {
    if (this.busy || !this.run?.done) return;
    this.run.review = review.id;
    this.run.done = false;
    await this.process(this.run, true);
  }

  selectSource(review: BmReviewSpot): void {
    const input = this.sourceInput.nativeElement;
    input.blur();
    input.setSelectionRange(review.start, review.end);
    input.focus();
  }

  async stop(): Promise<void> {
    if (this.stopping) return;
    const wasReviewOnly = !this.organizing && !this.paused && this.reviews.length > 0;
    const count = this.generated;
    this.stopping = true;
    await this.releaseRun();
    if (!this.destroyed) {
      this.organizing = false;
      this.stopping = false;
      this.scanned = 0;
      this.reviews = [];
      if (wasReviewOnly) {
        this.notice = null;
        requestAnimationFrame(() => this.sourceInput.nativeElement.focus());
      } else {
        this.notice = {
          tone: 'info',
          text:
            count > 0
              ? this.i18n.t('bookmark.textImport.stoppedWithDrafts', {count})
              : this.i18n.t('bookmark.textImport.stopped'),
        };
      }
    }
  }

  reviewLineLabel(review: BmReviewSpot): string {
    return review.startLine === review.endLine
      ? this.i18n.t('bookmark.textImport.lineSingle', {line: review.startLine})
      : this.i18n.t('bookmark.textImport.lineRange', {start: review.startLine, end: review.endLine});
  }

  avatarInitial(seed: string): string {
    const clean = (seed || '').trim();
    if (!clean) return 'B';
    return clean.charAt(0).toUpperCase();
  }

  cardAccent(seed: string): string {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  hostLabel(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return url;
    }
  }

  suggestedNewCategoryName(draft: BookmarkDraft): string | null {
    const name = (draft.item.category || '').trim();
    if (!name) return null;
    const matched = this.findCategoryByName(name);
    return matched ? null : name;
  }

  getDraftCategoryChoice(draft: BookmarkDraft): string {
    const existingChoice = this.draftCategoryChoices.get(draft.id);
    if (existingChoice) {
      if (
        existingChoice.startsWith(this.NEW_CAT_PREFIX) ||
        this.service.categories.some(c => c.id === existingChoice)
      ) {
        return existingChoice;
      }
    }
    const suggested = (draft.item.category || '').trim();
    if (suggested) {
      const matched = this.findCategoryByName(suggested);
      if (matched) return matched.id;
      return `${this.NEW_CAT_PREFIX}${suggested}`;
    }
    return this.defaultCategoryId();
  }

  setDraftCategoryChoice(draftId: string, value: string): void {
    this.draftCategoryChoices.set(draftId, value);
  }

  async saveDraft(draft: BookmarkDraft): Promise<void> {
    if (this.busy || this.service.loading) return;
    if (this.notice?.tone === 'error') {
      this.notice = null;
    }
    this.importingId = draft.id;
    try {
      const categoryId = await this.resolveOrCreateCategory(draft);
      if (!categoryId || this.destroyed) return;
      const created = await this.service.createItem({
        categoryId,
        url: draft.item.url,
        title: draft.item.title,
        description: draft.item.description,
        note: draft.item.note,
        autoFetchMeta: true,
      });
      if (created && !this.destroyed) {
        this.removeDraft(draft.id, !matchMedia('(prefers-reduced-motion: reduce)').matches);
        this.service.showToast(
          this.i18n.t('bookmark.textImport.savedOne', {title: created.title}),
          'success',
        );
      }
    } catch (err) {
      this.setErrorNotice(this.errMessage(err), false);
    } finally {
      this.importingId = null;
    }
  }

  async saveAllDrafts(): Promise<void> {
    if (this.busy || this.service.loading || !this.drafts.length) return;
    if (this.notice?.tone === 'error') {
      this.notice = null;
    }
    this.importingAll = true;
    const existing = this.existingDraftIds;
    const nonDups = this.drafts.filter(d => !existing.has(d.id));
    const targets = nonDups.length ? nonDups : [...this.drafts];
    let saved = 0;
    try {
      for (const draft of targets) {
        if (this.destroyed) break;
        const categoryId = await this.resolveOrCreateCategory(draft);
        if (!categoryId) continue;
        const created = await this.service.createItem({
          categoryId,
          url: draft.item.url,
          title: draft.item.title,
          description: draft.item.description,
          note: draft.item.note,
          autoFetchMeta: true,
        });
        if (created && !this.destroyed) {
          saved++;
          this.removeDraft(draft.id, false);
        }
      }
      if (saved > 0 && !this.destroyed) {
        this.service.showToast(
          this.i18n.t('bookmark.textImport.savedBatch', {count: saved}),
          'success',
          2800,
        );
      }
    } catch (err) {
      this.setErrorNotice(this.errMessage(err), false);
    } finally {
      this.importingAll = false;
    }
  }

  discard(id: string): void {
    this.draftCategoryChoices.delete(id);
    this.removeDraft(id, !matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  private findCategoryByName(name: string) {
    const target = name.trim().toLowerCase();
    return this.service.categories.find(c => c.name.trim().toLowerCase() === target) || null;
  }

  private defaultCategoryId(): string {
    const inbox = this.service.categories.find(c => c.isInbox);
    if (inbox) return inbox.id;
    return this.service.categories[0]?.id || '';
  }

  private async resolveOrCreateCategory(draft: BookmarkDraft): Promise<string | null> {
    const choice = this.getDraftCategoryChoice(draft);
    if (choice.startsWith(this.NEW_CAT_PREFIX)) {
      const name = choice.slice(this.NEW_CAT_PREFIX.length).trim();
      const existing = this.findCategoryByName(name);
      if (existing) return existing.id;
      const colorIdx = this.service.categories.length % BOOKMARK_COLOR_OPTIONS.length;
      const color = BOOKMARK_COLOR_OPTIONS[colorIdx]?.key || 'sky';
      const created = await this.service.createCategory(name, color, 'bookmark', this.service.activeSpaceId || '');
      return created ? created.id : this.defaultCategoryId() || null;
    }
    if (choice) return choice;
    return this.defaultCategoryId() || null;
  }

  private async refreshEngineInfo(): Promise<void> {
    try {
      const info = await this.api.getTextImportEngineInfo();
      if (!this.destroyed) {
        this.engineConfigured = info.configured;
        this.engineIsCodex = info.isCodex;
        this.engineIsLocal = info.isLocal;
        this.engineHostLabel = info.isCodex ? '' : info.hostLabel;
      }
    } catch {
      // Non-Tauri browser preview fallback
    }
  }

  private isCurrent(run: BmImportRun): boolean {
    return !this.destroyed && this.run === run;
  }

  private async releaseRun(): Promise<void> {
    const run = this.run;
    this.run = null;
    if (run) {
      await this.api.cancelTextImport(run.id).catch(() => {});
    }
  }

  private startWaiting(): void {
    this.stopWaiting();
    const started = Date.now();
    this.waited = 0;
    this.received = 0;
    this.waitTimer = setInterval(() => {
      this.waited = Math.floor((Date.now() - started) / 1000);
    }, 1000);
  }

  private stopWaiting(): void {
    if (this.waitTimer !== null) {
      clearInterval(this.waitTimer);
      this.waitTimer = null;
    }
    this.waited = 0;
  }

  private async process(run: BmImportRun, isRecheck: boolean): Promise<void> {
    const prevReviews = this.reviews.length;
    const prevGenerated = this.generated;
    let skippedQueueDups = 0;
    this.notice = null;
    this.organizing = true;
    this.rechecking = isRecheck;

    try {
      if (!run.started) {
        const catNames = this.service.categories.map(c => c.name);
        await this.api.startTextImport(run.id, this.text, catNames);
        if (!this.isCurrent(run)) return;
        run.started = true;
        this.engineConfigured = true;
      }

      while (this.isCurrent(run) && !run.done) {
        this.startWaiting();
        const result = await this.api.advanceTextImport(run.id, run.revision, run.review);
        if (!this.isCurrent(run)) return;

        const fresh = result.drafts.filter(d => !run.draftIds.has(d.id));
        fresh.forEach(d => run.draftIds.add(d.id));
        const earlier = this.drafts.filter(d => !run.draftIds.has(d.id));
        const earlierUrlKeys = new Set(earlier.map(d => normalizeUrlKey(d.item.url)));
        const added = fresh.filter(d => {
          const key = normalizeUrlKey(d.item.url);
          return !!key && !earlierUrlKeys.has(key);
        });
        skippedQueueDups += fresh.length - added.length;
        if (added.length) {
          const current = this.drafts.filter(d => run.draftIds.has(d.id));
          this.drafts = [...earlier, ...[...current, ...added].sort((a, b) => a.sourceStart - b.sourceStart)];
          this.generated += added.length;
        }
        const scanned = Math.floor((result.scannedBytes * 100) / Math.max(1, result.totalBytes));
        this.rechecking = !result.done && (isRecheck || scanned >= 100 || (!fresh.length && scanned === this.scanned));
        this.scanned = scanned;
        this.reviews = result.reviews.map(r => this.toReviewSpot(r));
        run.revision = result.revision;
        run.review = null;
        run.done = result.done;
      }

      if (!this.isCurrent(run) || !run.done) return;

      if (!this.reviews.length) {
        await this.releaseRun();
        this.scanned = 0;
        this.organizing = false;
        if (this.generated > 0) {
          this.text = '';
          this.overLimit = false;
          this.notice = {
            tone: 'ok',
            text: this.i18n.t(
              isRecheck ? 'bookmark.textImport.recheckDone' : 'bookmark.textImport.extractDone',
              {count: this.generated},
            ),
          };
        } else if (skippedQueueDups > 0) {
          this.notice = {
            tone: 'info',
            text: this.i18n.t('bookmark.textImport.allInQueue', {count: skippedQueueDups}),
            action: 'clear',
            actionLabel: this.i18n.t('common.clear'),
          };
        } else {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('bookmark.textImport.noneFound'),
            action: 'clear',
            actionLabel: this.i18n.t('common.clear'),
          };
        }
      } else {
        this.organizing = false;
        if (isRecheck && this.reviews.length >= prevReviews && this.generated === prevGenerated) {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('bookmark.textImport.recheckStillFailed'),
            action: 'unlock',
            actionLabel: this.i18n.t('bookmark.textImport.reEdit'),
          };
        } else if (isRecheck && this.reviews.length < prevReviews) {
          const delta = this.generated - prevGenerated;
          this.notice = {
            tone: 'warn',
            text:
              delta > 0
                ? this.i18n.t('bookmark.textImport.recheckRecovered', {delta, remaining: this.reviews.length})
                : this.i18n.t('bookmark.textImport.recheckNoValid', {remaining: this.reviews.length}),
            action: 'unlock',
            actionLabel: this.i18n.t('common.done'),
          };
        } else if (this.generated === 0) {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('bookmark.textImport.extractNoneWithReviews', {count: this.reviews.length}),
            action: 'unlock',
            actionLabel: this.i18n.t('bookmark.textImport.reEdit'),
          };
        } else {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('bookmark.textImport.extractPartialWithReviews', {
              generated: this.generated,
              reviews: this.reviews.length,
            }),
            action: 'unlock',
            actionLabel: this.i18n.t('common.done'),
          };
        }
      }
    } catch (err) {
      if (this.isCurrent(run)) {
        const message = this.errMessage(err);
        const hasProgress =
          run.revision > 0 && (this.scanned > 0 || this.generated > 0 || this.reviews.length > 0);
        if (!hasProgress) {
          await this.releaseRun();
          this.scanned = 0;
          this.reviews = [];
          this.organizing = false;
          this.setErrorNotice(message, false);
        } else {
          this.organizing = false;
          this.setErrorNotice(message, true);
        }
      }
    } finally {
      this.stopWaiting();
      this.rechecking = false;
      if (this.isCurrent(run)) {
        this.organizing = false;
      }
    }
  }

  private toReviewSpot(review: BookmarkReviewRange): BmReviewSpot {
    const start = Math.max(0, Math.min(review.start, this.text.length));
    let end = Math.max(start, Math.min(review.end, this.text.length));
    while (end > start && (this.text[end - 1] === '\n' || this.text[end - 1] === '\r')) {
      end--;
    }
    let startLine = 1;
    for (let i = 0; i < start; i++) {
      if (this.text.charCodeAt(i) === 10) startLine++;
    }
    let endLine = startLine;
    for (let i = start; i < end; i++) {
      if (this.text.charCodeAt(i) === 10) endLine++;
    }
    return {id: review.id, start, end, startLine, endLine};
  }

  private removeDraft(id: string, animate: boolean): void {
    const before = new Map(this.cards.map(({nativeElement}) => [nativeElement, nativeElement.getBoundingClientRect().top]));
    this.drafts = this.drafts.filter(d => d.id !== id);
    this.draftCategoryChoices.delete(id);
    if (!animate) return;
    this.changes.detectChanges();
    this.cards.forEach(({nativeElement}) => {
      const oldTop = before.get(nativeElement);
      if (oldTop === undefined) return;
      const delta = oldTop - nativeElement.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) {
        nativeElement.animate(
          [{transform: `translateY(${delta}px)`}, {transform: 'none'}],
          {duration: 330, easing: 'cubic-bezier(.22,.72,.23,1)'},
        );
      }
    });
  }

  private errMessage(err: unknown): string {
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && 'message' in err) {
      return String((err as any).message);
    }
    return this.i18n.t('common.operationFailedRetry');
  }

  private setErrorNotice(message: string, pausedWithProgress: boolean): void {
    if (/未开启|未就绪|尚未配置|API Key|Codex/i.test(message)) {
      this.engineConfigured = false;
    }
    const needsSettings = /API Key|API 地址|API URL|模型|model|配置|config|设置|setting|AI 助手|Codex|额度|quota/i.test(
      message,
    );
    const text = pausedWithProgress
      ? this.i18n.t('bookmark.textImport.errorPausedWithProgress', {message})
      : message;
    this.notice = needsSettings
      ? {tone: 'error', text, action: 'settings', actionLabel: this.i18n.t('bookmark.textImport.goToSettings')}
      : {tone: 'error', text};
  }
}
