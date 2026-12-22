import {ChangeDetectorRef, Component, ElementRef, Input, NgZone, OnDestroy, QueryList, ViewChild, ViewChildren} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {dialog} from '@tauri-apps/api';
import {v4 as uuid} from 'uuid';
import {ImportDraft, ImportReview, ItemInput, ItemSummary, toVaultError, VaultApi} from '../vault.api';
import {VaultCanvasComponent} from '../canvas/canvas.component';
import {VaultService} from '../vault.service';
import {avatarInitial, cardColor} from '../vault.util';
import {AiGateService} from '../../../share/services/ai-gate.service';
import {I18nService} from '../../../share/i18n';

const CODEX_CANONICAL_ORIGIN = 'https://codex.openai.com';

const MAX_SOURCE_BYTES = 512 * 1024;
const UTF8_SAFE_CHAR_LIMIT = Math.floor(MAX_SOURCE_BYTES / 3);
const EMPTY_IDS = new Set<string>();

export type NoticeTone = 'warn' | 'error' | 'ok' | 'info';
export type NoticeAction = 'settings' | 'clear' | 'unlock';

export interface ImportNotice {
  tone: NoticeTone;
  text: string;
  action?: NoticeAction;
  actionLabel?: string;
}

export interface ReviewSpot extends ImportReview {
  startLine: number;
  endLine: number;
}

interface SelectionStats {
  passwords: number;
  totp: number;
  favorites: number;
  withUrl: number;
  allFavorite: boolean;
  tags: { name: string, count: number }[];
}

interface ImportRun {
  id: string;
  sessionId: string;
  revision: number;
  started: boolean;
  done: boolean;
  review: number | null;
  draftIds: Set<string>;
  remoteConsentOrigin: string | null;
}

function normalizeUrlKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return '';
  }
  return trimmed.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
}

function extractHostKey(raw?: string): string {
  if (!raw) {
    return '';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

@Component({
  selector: 'vault-import',
  templateUrl: './import.component.html',
  styleUrls: ['./import.component.scss'],
})
export class VaultImportComponent implements OnDestroy {
  @Input({required: true}) canvas!: VaultCanvasComponent;
  @Input({required: true}) dock!: HTMLButtonElement;
  @ViewChild('sourceInput', {static: true}) private sourceInput!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('glass', {static: true}) private glass!: ElementRef<HTMLElement>;
  @ViewChild('panelContent', {static: true}) private panelContent!: ElementRef<HTMLElement>;
  @ViewChild('panelScroll', {static: true}) private panelScroll!: ElementRef<HTMLElement>;
  @ViewChild('collapseButton', {static: true}) private collapseButton!: ElementRef<HTMLButtonElement>;
  @ViewChildren('draftCard') private cards!: QueryList<ElementRef<HTMLElement>>;

  readonly avatarInitial = avatarInitial;
  readonly cardColor = cardColor;
  readonly mask = '••••••••';

  open = false;
  moving = false;
  text = '';
  overLimit = false;
  apiConfigured: boolean | null = null;
  apiBaseUrl = '';
  apiIsLocal = false;
  drafts: ImportDraft[] = [];
  organizing = false;
  stopping = false;
  scanned = 0;
  generated = 0;
  reviews: ReviewSpot[] = [];
  importingId: string | null = null;
  notice: ImportNotice | null = null;
  revealedId: string | null = null;
  // Each batch is a single model request, so show how long the current one has taken and how
  // many characters the model has produced (only the count is sent, never the text).
  waited = 0;
  received = 0;
  rechecking = false;

  private run: ImportRun | null = null;
  private destroyed = false;
  private flight: Animation | null = null;
  private dockAnimations: Animation[] = [];
  private waitTimer: ReturnType<typeof setInterval> | null = null;
  private unlistenProgress: UnlistenFn | null = null;
  private autoOpenedForSelection = false;
  private statsKey: ItemSummary[] | null = null;
  private cachedStats: SelectionStats = {passwords: 0, totp: 0, favorites: 0, withUrl: 0, allFavorite: false, tags: []};
  private vaultItemsRef: ItemSummary[] | null = null;
  private draftsRef: ImportDraft[] | null = null;
  private liveAccountKeys = new Set<string>();
  private liveBookmarkUrls = new Set<string>();
  private cachedExistingIds = EMPTY_IDS;

  constructor(
    public vault: VaultService,
    private aiGate: AiGateService,
    private i18n: I18nService,
    private host: ElementRef<HTMLElement>,
    private changes: ChangeDetectorRef,
    private zone: NgZone,
  ) {
    listen<{ job_id: string, generated: number }>('VAULT_IMPORT_PROGRESS', ({payload}) => {
      if (payload.job_id === this.run?.id) {
        this.zone.run(() => this.received = payload.generated);
      }
    }).then((unlisten) => {
      if (this.destroyed) {
        unlisten();
      } else {
        this.unlistenProgress = unlisten;
      }
    }).catch(() => {
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.unlistenProgress?.();
    this.stopWaiting();
    void this.releaseRun();
    this.flight?.cancel();
    this.dockAnimations.forEach(animation => animation.cancel());
    this.text = '';
    this.drafts = [];
  }

  get busy() {
    return this.organizing || this.stopping || this.importingId !== null;
  }

  get left() {
    return this.host.nativeElement.getBoundingClientRect().left;
  }

  get selectionMode(): boolean {
    return this.canvas.selectedItems.length > 0;
  }

  get selectedCount(): number {
    return this.canvas.selectedItems.length;
  }

  get selectionShare(): number {
    const total = this.vault.visibleItems.length;
    return total > 0 ? Math.min(100, Math.round(this.selectedCount * 100 / total)) : 0;
  }

  get selectionStats(): SelectionStats {
    const items = this.canvas.selectedItems;
    if (items === this.statsKey) {
      return this.cachedStats;
    }
    let passwords = 0;
    let totp = 0;
    let favorites = 0;
    let withUrl = 0;
    const tagCounts = new Map<string, number>();
    for (const item of items) {
      if (item.has_password) {
        passwords++;
      }
      if (item.has_totp) {
        totp++;
      }
      if (item.favorite) {
        favorites++;
      }
      if (item.urls.length > 0) {
        withUrl++;
      }
      for (const tag of item.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    const tags = [...tagCounts.entries()]
      .map(([name, count]) => ({name, count}))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    this.statsKey = items;
    this.cachedStats = {
      passwords,
      totp,
      favorites,
      withUrl,
      allFavorite: items.length > 0 && favorites === items.length,
      tags,
    };
    return this.cachedStats;
  }

  get existingDraftIds(): Set<string> {
    if (!this.drafts.length) {
      return EMPTY_IDS;
    }
    const items = this.vault.items;
    if (items !== this.vaultItemsRef) {
      this.vaultItemsRef = items;
      this.draftsRef = null;
      this.rebuildLiveIndex(items);
    }
    if (this.drafts !== this.draftsRef) {
      this.draftsRef = this.drafts;
      const matched = new Set<string>();
      for (const draft of this.drafts) {
        if (this.matchesLiveVault(draft.item)) {
          matched.add(draft.id);
        }
      }
      this.cachedExistingIds = matched;
    }
    return this.cachedExistingIds;
  }

  revealSelectionPanel() {
    if (!this.open && this.importingId === null) {
      this.autoOpenedForSelection = true;
      void this.togglePanel(true);
    }
  }

  onSelectionCleared() {
    if (this.autoOpenedForSelection) {
      this.autoOpenedForSelection = false;
      if (this.open && this.importingId === null) {
        void this.togglePanel(true);
      }
    } else if (this.open && this.apiConfigured === null) {
      void this.refreshApiConfig();
    }
  }

  async togglePanel(programmatic = false) {
    if (this.importingId !== null) {
      return;
    }
    if (this.moving) {
      if (!programmatic) {
        return;
      }
      this.dockAnimations.forEach(animation => animation.cancel());
      this.dockAnimations = [];
      this.moving = false;
    }
    if (!programmatic) {
      this.autoOpenedForSelection = false;
    }
    const opening = !this.open;
    if (opening && !programmatic && !this.selectionMode) {
      const ok = await this.aiGate.ensureEnabled(this.i18n.t('vault.import.aiFeatureName'));
      if (!ok || this.destroyed || this.open || this.moving) {
        return;
      }
    }
    if (opening) {
      void this.refreshApiConfig();
    }
    const shell = this.glass.nativeElement;
    const content = this.panelContent.nativeElement;
    const full = shell.getBoundingClientRect();
    const icon = this.dock.getBoundingClientRect();
    const move = !matchMedia('(prefers-reduced-motion: reduce)').matches && full.width > 0 && full.height > 0;
    this.open = opening;
    this.moving = move;
    this.revealedId = null;
    this.changes.detectChanges();
    const animations = move ? [
      shell.animate(
        opening
          ? [{
              transform: `translate3d(${icon.left - full.left}px, ${icon.top - full.top}px, 0) scale(${icon.width / full.width}, ${icon.height / full.height})`,
              borderRadius: '50%',
              opacity: .65,
            }, {transform: 'none', borderRadius: '26px', opacity: 1}]
          : [{transform: 'none', borderRadius: '26px', opacity: 1}, {transform: 'none', borderRadius: '26px', opacity: 1, offset: .12}, {
              transform: `translate3d(${icon.left - full.left}px, ${icon.top - full.top}px, 0) scale(${icon.width / full.width}, ${icon.height / full.height})`,
              borderRadius: '50%',
              opacity: .65,
            }],
        {duration: opening ? 470 : 440, easing: opening ? 'cubic-bezier(.22,.72,.25,1)' : 'cubic-bezier(.35,.04,.24,1)', fill: 'both'},
      ),
      content.animate(
        opening
          ? [{opacity: 0, transform: 'translateY(-8px)'}, {offset: .62, opacity: 0, transform: 'translateY(-8px)'}, {opacity: 1, transform: 'none'}]
          : [{opacity: 1, transform: 'none'}, {offset: .33, opacity: 0, transform: 'translateY(-8px)'}, {opacity: 0, transform: 'translateY(-8px)'}],
        {duration: opening ? 470 : 440, fill: 'both'},
      ),
      this.dock.animate(
        opening
          ? [{opacity: 1}, {offset: .23, opacity: 0}, {opacity: 0}]
          : [{opacity: 0}, {offset: .73, opacity: 0}, {opacity: 1}],
        {duration: opening ? 470 : 440, fill: 'both'},
      ),
    ] : null;
    if (animations) {
      this.dockAnimations = animations;
      try {
        await Promise.all(animations.map(animation => animation.finished));
      } catch {
        // Destroying the view or reversing mid-flight cancels its animations.
      }
      if (this.destroyed || this.dockAnimations !== animations) {
        return;
      }
      this.moving = false;
      this.changes.detectChanges();
      animations.forEach(animation => animation.cancel());
      this.dockAnimations = [];
    }
    if (!programmatic) {
      const focus = opening ? this.collapseButton.nativeElement : this.dock;
      requestAnimationFrame(() => focus.focus({preventScroll: true}));
    }
  }

  get paused() {
    return !!this.run && !this.run.done && !this.organizing;
  }

  get showProgress() {
    return this.organizing || this.paused;
  }

  noticeIcon(tone: NoticeTone): string {
    switch (tone) {
      case 'error':
        return 'circle-alert';
      case 'warn':
        return 'alert';
      case 'ok':
        return 'check';
      default:
        return 'info';
    }
  }

  onTextEdit(value: string) {
    const over = value.length > UTF8_SAFE_CHAR_LIMIT
      && new TextEncoder().encode(value).length > MAX_SOURCE_BYTES;
    this.overLimit = over;
    if (over) {
      this.notice = {
        tone: 'warn',
        text: this.i18n.t('vault.import.overLimit'),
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

  runNoticeAction(action: NoticeAction) {
    switch (action) {
      case 'settings':
        this.vault.openImportSettings();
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

  async organize() {
    if (this.busy || this.overLimit || !this.text.trim() || (this.run?.done && this.reviews.length > 0)) {
      return;
    }
    const aiReady = await this.aiGate.ensureEnabled(this.i18n.t('vault.import.aiFeatureName'));
    if (!aiReady || this.destroyed) {
      return;
    }
    if (this.paused && this.run) {
      const consent = await this.confirmRemoteImportIfNeeded(this.run.remoteConsentOrigin);
      if (!consent.allowed || !this.run) {
        return;
      }
      this.run.remoteConsentOrigin = consent.consentOrigin;
      await this.process(this.run, false);
      return;
    }

    const sessionId = this.vault.status?.session_id;
    if (!sessionId) {
      return;
    }

    // Explicit second confirmation before sending plaintext credentials to any remote (non-loopback) AI endpoint.
    const consent = await this.confirmRemoteImportIfNeeded();
    if (!consent.allowed) {
      return;
    }

    this.stopping = true;
    await this.releaseRun();
    this.stopping = false;
    if (this.destroyed || this.vault.status?.session_id !== sessionId) {
      return;
    }

    this.scanned = 0;
    this.generated = 0;
    this.reviews = [];
    const run: ImportRun = {
      id: uuid(),
      sessionId,
      revision: 0,
      started: false,
      done: false,
      review: null,
      draftIds: new Set(),
      remoteConsentOrigin: consent.consentOrigin,
    };
    this.run = run;
    await this.process(run, false);
  }

  async reviewSource(review: ReviewSpot) {
    if (this.busy || !this.run?.done) {
      return;
    }
    const consent = await this.confirmRemoteImportIfNeeded(this.run.remoteConsentOrigin);
    if (!consent.allowed || !this.run) {
      return;
    }
    this.run.remoteConsentOrigin = consent.consentOrigin;
    this.run.review = review.id;
    this.run.done = false;
    await this.process(this.run, true);
  }

  selectSource(review: ReviewSpot) {
    const input = this.sourceInput.nativeElement;
    input.blur();
    input.setSelectionRange(review.start, review.end);
    input.focus();
  }

  async stop() {
    if (this.stopping) {
      return;
    }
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
          text: count > 0
            ? this.i18n.t('vault.import.stoppedWithDrafts', {count})
            : this.i18n.t('vault.import.stopped'),
        };
      }
    }
  }

  private isLoopbackUrl(raw: string): boolean {
    try {
      const host = new URL(raw.trim()).hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
      return false;
    }
  }

  get isCodexProvider(): boolean {
    return this.apiBaseUrl.trim() === CODEX_CANONICAL_ORIGIN;
  }

  get apiHostLabel(): string {
    if (this.isCodexProvider) {
      return this.i18n.t('vault.import.codexHostShort');
    }
    try {
      return new URL(this.apiBaseUrl.trim()).host;
    } catch {
      return this.apiBaseUrl.trim();
    }
  }

  get progressSummary(): string {
    if (this.paused) {
      return this.generated
        ? this.i18n.t('vault.import.progressPausedCount', {scanned: this.scanned, generated: this.generated})
        : this.i18n.t('vault.import.progressPaused', {scanned: this.scanned});
    }
    if (this.rechecking && this.reviews.length) {
      if (this.waited > 0) {
        return this.received
          ? this.i18n.t('vault.import.progressRecheckingWaitChars', {waited: this.waited, received: this.received})
          : this.i18n.t('vault.import.progressRecheckingWait', {waited: this.waited});
      }
      return this.i18n.t('vault.import.progressRechecking');
    }
    let out = this.i18n.t('vault.import.progressBase', {scanned: this.scanned, generated: this.generated});
    if (this.reviews.length) {
      out += this.i18n.t('vault.import.progressReviewsPart', {reviews: this.reviews.length});
    }
    if (this.waited > 0) {
      out += this.i18n.t(this.rechecking ? 'vault.import.progressRecheckPart' : 'vault.import.progressWaitPart', {waited: this.waited});
      if (this.received) {
        out += this.i18n.t('vault.import.progressCharsPart', {received: this.received});
      }
    }
    return out;
  }

  reviewLineLabel(review: ReviewSpot): string {
    return review.startLine === review.endLine
      ? this.i18n.t('vault.import.lineSingle', {line: review.startLine})
      : this.i18n.t('vault.import.lineRange', {start: review.startLine, end: review.endLine});
  }

  private async confirmRemoteImportIfNeeded(
    existingConsentOrigin?: string | null,
  ): Promise<{ allowed: boolean; consentOrigin: string | null }> {
    try {
      const settings = await VaultApi.deepSeekSettings();
      if (!this.destroyed) {
        this.apiConfigured = settings.configured;
        this.apiBaseUrl = settings.base_url || '';
        this.apiIsLocal = this.isLoopbackUrl(this.apiBaseUrl);
      }
      if (!settings.configured) {
        return {allowed: true, consentOrigin: null};
      }
      if (this.isLoopbackUrl(settings.base_url || '')) {
        return {allowed: true, consentOrigin: null};
      }
      const parsed = new URL(settings.base_url.trim());
      const origin = parsed.origin;
      if (existingConsentOrigin && existingConsentOrigin === origin) {
        return {allowed: true, consentOrigin: origin};
      }
      const isCodex = origin === CODEX_CANONICAL_ORIGIN;
      const model = settings.model || this.i18n.t(isCodex ? 'vault.import.codexDefaultModel' : 'vault.import.unspecifiedModel');
      const body = isCodex
        ? this.i18n.t('vault.import.confirmCodexBody', {model})
        : this.i18n.t('vault.import.confirmRemoteBody', {
            host: parsed.host || settings.base_url,
            model,
          });
      const confirmed = await dialog.confirm(body, {
        title: this.i18n.t('vault.import.confirmTitle'),
        type: 'warning',
        okLabel: this.i18n.t('vault.import.confirmSend'),
        cancelLabel: this.i18n.t('common.cancel'),
      });
      return confirmed
        ? {allowed: true, consentOrigin: origin}
        : {allowed: false, consentOrigin: null};
    } catch {
      // Fail-closed: never send plaintext vault text when settings or confirmation dialog fail.
      if (!this.destroyed) {
        this.notice = {
          tone: 'error',
          text: this.i18n.t('vault.import.consentAborted'),
        };
      }
      return {allowed: false, consentOrigin: null};
    }
  }

  private async refreshApiConfig() {
    try {
      const settings = await VaultApi.deepSeekSettings();
      if (!this.destroyed) {
        this.apiConfigured = settings.configured;
        this.apiBaseUrl = settings.base_url || '';
        this.apiIsLocal = this.isLoopbackUrl(this.apiBaseUrl);
      }
    } catch {
      // Session lock or read errors are handled when invoking import commands.
    }
  }

  private isCurrent(run: ImportRun) {
    return !this.destroyed && this.run === run && this.vault.status?.session_id === run.sessionId;
  }

  private async releaseRun() {
    const run = this.run;
    this.run = null;
    if (run) {
      await VaultApi.cancelImport(run.sessionId, run.id).catch(() => {});
    }
  }

  private startWaiting() {
    this.stopWaiting();
    const started = Date.now();
    this.waited = 0;
    this.received = 0;
    this.waitTimer = setInterval(() => this.waited = Math.floor((Date.now() - started) / 1000), 1000);
  }

  private stopWaiting() {
    if (this.waitTimer !== null) {
      clearInterval(this.waitTimer);
      this.waitTimer = null;
    }
    this.waited = 0;
  }

  private async process(run: ImportRun, isRecheck: boolean) {
    const prevReviews = this.reviews.length;
    const prevGenerated = this.generated;
    let skippedQueueDups = 0;
    this.notice = null;
    this.organizing = true;
    this.rechecking = isRecheck;
    try {
      if (!run.started) {
        await VaultApi.startImport(run.sessionId, run.id, this.text, run.remoteConsentOrigin);
        if (!this.isCurrent(run)) {
          return;
        }
        run.started = true;
        this.apiConfigured = true;
      }
      while (this.isCurrent(run) && !run.done) {
        this.startWaiting();
        const result = await VaultApi.advanceImport(
          run.sessionId,
          run.id,
          run.revision,
          run.review,
          run.remoteConsentOrigin,
        );
        if (!this.isCurrent(run)) {
          return;
        }
        const fresh = result.drafts.filter(draft => !run.draftIds.has(draft.id));
        fresh.forEach(draft => run.draftIds.add(draft.id));
        const earlier = this.drafts.filter(draft => !run.draftIds.has(draft.id));
        const added = fresh.filter(draft => !earlier.some(prev => this.sameDraft(prev.item, draft.item)));
        skippedQueueDups += fresh.length - added.length;
        if (added.length) {
          const current = this.drafts.filter(draft => run.draftIds.has(draft.id));
          this.drafts = [...earlier, ...[...current, ...added].sort((a, b) => a.source_start - b.source_start)];
          this.generated += added.length;
        }
        const scanned = Math.floor(result.scanned_bytes * 100 / Math.max(1, result.total_bytes));
        // The backend re-asks with more context when it could not match the answer to the source;
        // that pass does not advance the scan position.
        this.rechecking = !result.done && (isRecheck || scanned >= 100 || (!fresh.length && scanned === this.scanned));
        this.scanned = scanned;
        this.reviews = result.reviews.map(review => this.toReviewSpot(review));
        run.revision = result.revision;
        run.review = null;
        run.done = result.done;
      }
      if (!this.isCurrent(run) || !run.done) {
        return;
      }
      if (!this.reviews.length) {
        await this.releaseRun();
        this.scanned = 0;
        this.organizing = false;
        if (this.generated > 0) {
          this.text = '';
          this.overLimit = false;
          this.notice = {
            tone: 'ok',
            text: this.i18n.t(isRecheck ? 'vault.import.recheckDone' : 'vault.import.extractDone', {count: this.generated}),
          };
        } else if (skippedQueueDups > 0) {
          this.notice = {
            tone: 'info',
            text: this.i18n.t('vault.import.allInQueue', {count: skippedQueueDups}),
            action: 'clear',
            actionLabel: this.i18n.t('common.clear'),
          };
        } else {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('vault.import.noneFound'),
            action: 'clear',
            actionLabel: this.i18n.t('common.clear'),
          };
        }
      } else {
        this.organizing = false;
        if (isRecheck && this.reviews.length >= prevReviews && this.generated === prevGenerated) {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('vault.import.recheckStillFailed'),
            action: 'unlock',
            actionLabel: this.i18n.t('vault.import.reEdit'),
          };
        } else if (isRecheck && this.reviews.length < prevReviews) {
          const delta = this.generated - prevGenerated;
          this.notice = {
            tone: 'warn',
            text: delta > 0
              ? this.i18n.t('vault.import.recheckRecovered', {delta, remaining: this.reviews.length})
              : this.i18n.t('vault.import.recheckNoValid', {remaining: this.reviews.length}),
            action: 'unlock',
            actionLabel: this.i18n.t('common.done'),
          };
        } else if (this.generated === 0) {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('vault.import.extractNoneWithReviews', {count: this.reviews.length}),
            action: 'unlock',
            actionLabel: this.i18n.t('vault.import.reEdit'),
          };
        } else {
          this.notice = {
            tone: 'warn',
            text: this.i18n.t('vault.import.extractPartialWithReviews', {generated: this.generated, reviews: this.reviews.length}),
            action: 'unlock',
            actionLabel: this.i18n.t('common.done'),
          };
        }
      }
    } catch (err) {
      if (this.isCurrent(run)) {
        const error = toVaultError(err);
        if (error.code === 'locked') {
          this.vault.handleLocked(this.i18n.t('vault.service.locked'));
          return;
        }
        const hasProgress = run.revision > 0 && (this.scanned > 0 || this.generated > 0 || this.reviews.length > 0);
        if (error.code === 'import_expired' || !hasProgress) {
          await this.releaseRun();
          this.scanned = 0;
          this.reviews = [];
          this.organizing = false;
          this.setErrorNotice(error.message, false);
        } else {
          this.organizing = false;
          this.setErrorNotice(error.message, true);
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

  async saveDraft(draft: ImportDraft, card: HTMLElement) {
    if (this.busy || this.vault.loading) {
      return;
    }
    if (this.notice?.tone === 'error') {
      this.notice = null;
    }
    this.importingId = draft.id;
    try {
      const item = await this.vault.importDraft(draft);
      if (this.destroyed || !item) {
        return;
      }
      const source = card.getBoundingClientRect();
      const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const arrival = this.canvas.beginArrival(item.id, animate && source.height > 0);
      this.removeDraft(draft.id, animate);
      try {
        if (arrival) {
          await this.fly(source, arrival);
        }
      } finally {
        if (!this.destroyed) {
          this.canvas.finishArrival(item.id, animate);
        }
      }
    } catch (err) {
      this.showError(err, true);
    } finally {
      this.importingId = null;
    }
  }

  discard(id: string) {
    this.removeDraft(id, !matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  hasHiddenFields(item: ItemInput) {
    return !!item.totp || item.fields.some(field => field.hidden);
  }

  private toReviewSpot(review: ImportReview): ReviewSpot {
    const start = Math.max(0, Math.min(review.start, this.text.length));
    let end = Math.max(start, Math.min(review.end, this.text.length));
    while (end > start && (this.text[end - 1] === '\n' || this.text[end - 1] === '\r')) {
      end--;
    }
    let startLine = 1;
    for (let i = 0; i < start; i++) {
      if (this.text.charCodeAt(i) === 10) {
        startLine++;
      }
    }
    let endLine = startLine;
    for (let i = start; i < end; i++) {
      if (this.text.charCodeAt(i) === 10) {
        endLine++;
      }
    }
    return {id: review.id, start, end, startLine, endLine};
  }

  private sameDraft(a: ItemInput, b: ItemInput): boolean {
    const norm = (value: string) => value.trim().toLowerCase();
    if (a.username || a.password || a.totp || b.username || b.password || b.totp) {
      return norm(a.title) === norm(b.title)
        && norm(a.username) === norm(b.username)
        && a.password === b.password
        && a.totp === b.totp;
    }
    return norm(a.title) === norm(b.title)
      && a.urls.length === b.urls.length
      && a.urls.every((url, i) => normalizeUrlKey(url) === normalizeUrlKey(b.urls[i]))
      && a.fields.length === b.fields.length
      && a.fields.every((field, i) => field.label === b.fields[i].label && field.value === b.fields[i].value);
  }

  private rebuildLiveIndex(items: ItemSummary[]) {
    this.liveAccountKeys.clear();
    this.liveBookmarkUrls.clear();
    for (const entry of items) {
      if (entry.deleted_at !== null) {
        continue;
      }
      const user = entry.username.trim().toLowerCase();
      if (user) {
        const title = entry.title.trim().toLowerCase();
        if (title) {
          this.liveAccountKeys.add(`t:${title}\0${user}`);
        }
        const host = entry.host.trim().toLowerCase();
        if (host) {
          this.liveAccountKeys.add(`h:${host}\0${user}`);
        }
      } else if (!entry.has_password && !entry.has_totp && entry.urls.length > 0) {
        for (const url of entry.urls) {
          const key = normalizeUrlKey(url);
          if (key) {
            this.liveBookmarkUrls.add(key);
          }
        }
      }
    }
  }

  private matchesLiveVault(item: ItemInput): boolean {
    const user = item.username.trim().toLowerCase();
    if (user) {
      const title = item.title.trim().toLowerCase();
      if (title && this.liveAccountKeys.has(`t:${title}\0${user}`)) {
        return true;
      }
      const host = extractHostKey(item.urls[0]);
      return !!host && this.liveAccountKeys.has(`h:${host}\0${user}`);
    }
    if (!item.password && !item.totp && item.urls.length > 0) {
      return item.urls.some(url => {
        const key = normalizeUrlKey(url);
        return !!key && this.liveBookmarkUrls.has(key);
      });
    }
    return false;
  }

  private removeDraft(id: string, animate: boolean) {
    const before = new Map(this.cards.map(({nativeElement}) => [nativeElement, nativeElement.getBoundingClientRect().top]));
    this.drafts = this.drafts.filter((draft) => draft.id !== id);
    if (this.revealedId === id) {
      this.revealedId = null;
    }
    if (!animate) {
      return;
    }
    this.changes.detectChanges();
    this.cards.forEach(({nativeElement}) => {
      const oldTop = before.get(nativeElement);
      if (oldTop === undefined) {
        return;
      }
      const delta = oldTop - nativeElement.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) {
        nativeElement.animate([{transform: `translateY(${delta}px)`}, {transform: 'none'}],
          {duration: 330, easing: 'cubic-bezier(.22,.72,.23,1)'});
      }
    });
  }

  private async fly(source: DOMRect, {rect, art}: {rect: DOMRect, art: HTMLCanvasElement}) {
    const dx = source.left - rect.left;
    const dy = source.top - rect.top;
    const sx = source.width / rect.width;
    const sy = source.height / rect.height;
    const lift = Math.min(42, Math.max(15, Math.abs(dx) * .08));
    art.className = 'draft-flight';
    Object.assign(art.style, {
      position: 'fixed', zIndex: '40', pointerEvents: 'none', transformOrigin: '0 0',
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    });
    art.setAttribute('aria-hidden', 'true');
    this.host.nativeElement.appendChild(art);
    try {
      this.flight = art.animate([
        {transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, filter: 'drop-shadow(0 5px 11px #0006)'},
        {transform: `translate(${dx * .48}px, ${dy * .48 - lift}px) scale(${(1 + sx) / 2}, ${(1 + sy) / 2})`,
          filter: 'drop-shadow(0 16px 22px #0007)', offset: .48},
        {transform: 'none', filter: 'drop-shadow(0 0 0 transparent)'},
      ], {duration: 520, easing: 'cubic-bezier(.24,.65,.26,1)', fill: 'both'});
      await this.flight.finished;
    } catch {
      // The panel can be destroyed while the animation is running.
    } finally {
      this.flight = null;
      requestAnimationFrame(() => art.remove());
    }
  }

  private setErrorNotice(message: string, pausedWithProgress: boolean) {
    if (/尚未配置 API Key|API Key not configured/i.test(message)) {
      this.apiConfigured = false;
    }
    const needsSettings = /API Key|API 地址|API URL|模型|model|配置|config|设置|setting|余额|balance|配额|quota/i.test(message);
    const text = pausedWithProgress
      ? this.i18n.t('vault.import.errorPausedWithProgress', {message})
      : message;
    this.notice = needsSettings
      ? {tone: 'error', text, action: 'settings', actionLabel: this.i18n.t('vault.import.goToSettings')}
      : {tone: 'error', text};
  }

  private showError(err: unknown, scrollToTop = false) {
    if (!this.destroyed) {
      const error = toVaultError(err);
      if (error.code === 'locked') {
        this.vault.handleLocked(this.i18n.t('vault.service.locked'));
        return;
      }
      this.setErrorNotice(error.message, false);
      if (scrollToTop) {
        this.panelScroll.nativeElement.scrollTo({top: 0, behavior: 'smooth'});
      }
    }
  }
}
