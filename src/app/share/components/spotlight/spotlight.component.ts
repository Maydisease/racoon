import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  NgZone,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {db, NoteItem} from '../../services/db.service';
import {LIST_DATA_TYPE, ListBarService} from '../../../modules/note/listBar/listBar.service';
import {WhiteboardApi} from '../../../modules/whiteboard/whiteboard.api';
import {QUICK_STICKY_BOARD_ID, WhiteboardSummary} from '../../../modules/whiteboard/whiteboard.types';
import {BookmarkService} from '../../../modules/bookmark/bookmark.service';
import {BookmarkItem} from '../../../modules/bookmark/bookmark.api';
import {Subscription} from 'rxjs';
import {VaultService} from '../../../modules/vault/vault.service';
import {ItemSummary} from '../../../modules/vault/vault.api';
import {I18nService, i18nT, TranslationKey} from '../../i18n';

export type SpotlightCategory = 'all' | 'note' | 'whiteboard' | 'bookmark' | 'vault';

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export interface SpotlightWhiteboardTarget {
  id: string;
  isQuickSticky: boolean;
}

export interface SpotlightResult {
  key: string;
  module: Exclude<SpotlightCategory, 'all'>;
  title: string;
  subtitle: string;
  meta: string;
  badge?: string;
  pinned?: boolean;
  hasTotp?: boolean;
  favicon?: string;
  score: number;
  updatedAt: number;
  titleSegments: HighlightSegment[];
  subtitleSegments: HighlightSegment[];
  note?: NoteItem;
  board?: WhiteboardSummary;
  bookmark?: BookmarkItem;
  vaultItem?: ItemSummary;
}

interface CategoryPill {
  id: SpotlightCategory;
  labelKey: TranslationKey;
}

interface MatchEval {
  score: number;
  fuzzyTitleIndices?: number[];
}

const MAX_RESULTS_ALL = 36;
const MAX_RESULTS_SINGLE = 48;
const MAX_RECENT_PER_MODULE = 3;
const FUZZY_SCAN_CAP = 5000;

function hasTauriIpc(): boolean {
  return typeof window !== 'undefined' && !!(window as any).__TAURI_IPC__;
}

function extractHost(url: string): string {
  if (!url) return '';
  try {
    const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
    return new URL(normalized).hostname.replace(/^www\./i, '');
  } catch {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || url;
  }
}

function formatRelativeTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  // Normalize seconds vs milliseconds timestamps (Vault uses unix secs or ms)
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return i18nT('spotlight.time.justNow');
  if (diffSec < 3600) return i18nT('spotlight.time.minutesAgo', {count: Math.floor(diffSec / 60)});
  if (diffSec < 86400) return i18nT('spotlight.time.hoursAgo', {count: Math.floor(diffSec / 3600)});
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return i18nT('spotlight.time.daysAgo', {count: days});
  const d = new Date(ms);
  const nowYear = new Date().getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() === nowYear ? `${mm}-${dd}` : `${d.getFullYear()}-${mm}-${dd}`;
}

function normalizeTimestampMs(ts?: number): number {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 0;
  return ts < 1e12 ? ts * 1000 : ts;
}

function fuzzyMatchIndices(textLower: string, query: string): { score: number; indices: number[] } | null {
  if (!query || query.length > textLower.length) return null;
  const indices: number[] = [];
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  let prevIdx = -2;

  for (let ti = 0; ti < textLower.length && qi < query.length; ti++) {
    if (textLower.charCodeAt(ti) === query.charCodeAt(qi)) {
      indices.push(ti);
      if (ti === prevIdx + 1) {
        consecutive++;
        score += 14 + consecutive * 4;
      } else {
        consecutive = 0;
        const atBoundary =
          ti === 0 ||
          textLower[ti - 1] === ' ' ||
          textLower[ti - 1] === '-' ||
          textLower[ti - 1] === '_' ||
          textLower[ti - 1] === '/' ||
          textLower[ti - 1] === '.';
        score += atBoundary ? 10 : 3;
      }
      prevIdx = ti;
      qi++;
    }
  }
  if (qi < query.length) return null;
  // Penalize overly sparse matches over very long strings
  const span = indices[indices.length - 1] - indices[0] + 1;
  const density = query.length / Math.max(1, span);
  if (query.length >= 3 && density < 0.28) {
    return null;
  }
  return {score: 260 + Math.min(180, score) + Math.round(density * 60), indices};
}

function evaluateMatch(
  title: string,
  secondaryParts: string[],
  q: string,
  terms: string[],
  allowFuzzy: boolean,
): MatchEval | null {
  const titleLower = title.toLowerCase();

  // 1. Direct full-query hit in title
  if (titleLower === q) {
    return {score: 1000};
  }
  const fullIdx = titleLower.indexOf(q);
  if (fullIdx === 0) {
    return {score: 860 - Math.min(60, titleLower.length - q.length)};
  }
  if (fullIdx > 0) {
    return {score: 700 - Math.min(80, fullIdx * 2)};
  }

  // 2. Multi-term match across title and/or secondary fields
  let secondaryJoined: string | null = null;
  const getSecondary = () => {
    if (secondaryJoined === null) {
      secondaryJoined = secondaryParts.filter(Boolean).join('\n').toLowerCase();
    }
    return secondaryJoined;
  };

  if (terms.length > 1) {
    let titleHits = 0;
    let allMatched = true;
    for (let i = 0; i < terms.length; i++) {
      const t = terms[i];
      if (titleLower.includes(t)) {
        titleHits++;
      } else if (!getSecondary().includes(t)) {
        allMatched = false;
        break;
      }
    }
    if (allMatched) {
      return {score: titleHits === terms.length ? 560 : 340 + titleHits * 45};
    }
  }

  // 3. Direct full-query hit in secondary fields
  const sec = getSecondary();
  const secIdx = sec.indexOf(q);
  if (secIdx >= 0) {
    return {score: 420 - Math.min(80, Math.floor(secIdx / 4))};
  }

  // 4. Fuzzy subsequence match in title (single compact query)
  if (allowFuzzy && terms.length === 1 && q.length >= 2 && q.length <= 24) {
    const fuzzy = fuzzyMatchIndices(titleLower, q);
    if (fuzzy) {
      return {score: fuzzy.score, fuzzyTitleIndices: fuzzy.indices};
    }
  }

  return null;
}

function buildHighlights(
  text: string,
  terms: string[],
  fuzzyIndices?: number[],
): HighlightSegment[] {
  if (!text) return [];
  if (!terms.length && (!fuzzyIndices || !fuzzyIndices.length)) {
    return [{text, match: false}];
  }

  const len = text.length;
  const marks = new Uint8Array(len);
  let hasAny = false;

  if (terms.length) {
    const lower = text.toLowerCase();
    for (let ti = 0; ti < terms.length; ti++) {
      const term = terms[ti];
      if (!term) continue;
      let start = 0;
      while (start < len) {
        const idx = lower.indexOf(term, start);
        if (idx < 0) break;
        for (let k = idx; k < idx + term.length && k < len; k++) {
          marks[k] = 1;
        }
        hasAny = true;
        start = idx + term.length;
      }
    }
  }

  if (!hasAny && fuzzyIndices && fuzzyIndices.length) {
    for (let i = 0; i < fuzzyIndices.length; i++) {
      const idx = fuzzyIndices[i];
      if (idx >= 0 && idx < len) {
        marks[idx] = 1;
        hasAny = true;
      }
    }
  }

  if (!hasAny) {
    return [{text, match: false}];
  }

  const segments: HighlightSegment[] = [];
  let curMatch = marks[0] === 1;
  let segStart = 0;
  for (let i = 1; i < len; i++) {
    const m = marks[i] === 1;
    if (m !== curMatch) {
      segments.push({text: text.slice(segStart, i), match: curMatch});
      segStart = i;
      curMatch = m;
    }
  }
  segments.push({text: text.slice(segStart), match: curMatch});
  return segments;
}

@Component({
  selector: 'app-spotlight',
  templateUrl: './spotlight.component.html',
  styleUrls: ['./spotlight.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpotlightComponent implements OnInit, AfterViewInit, OnDestroy {
  @Output() close = new EventEmitter<void>();
  @Output() openWhiteboard = new EventEmitter<SpotlightWhiteboardTarget>();

  @ViewChild('searchInput') searchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('resultsList') resultsListRef?: ElementRef<HTMLDivElement>;

  readonly categories: CategoryPill[] = [
    {id: 'all', labelKey: 'common.all'},
    {id: 'note', labelKey: 'nav.note'},
    {id: 'whiteboard', labelKey: 'nav.whiteboard'},
    {id: 'bookmark', labelKey: 'nav.bookmark'},
    {id: 'vault', labelKey: 'nav.vault'},
  ];

  query = '';
  activeCategory: SpotlightCategory = 'all';
  activeIndex = 0;
  results: SpotlightResult[] = [];
  counts: Record<SpotlightCategory, number> = {
    all: 0,
    note: 0,
    whiteboard: 0,
    bookmark: 0,
    vault: 0,
  };

  loadingSources = {
    note: false,
    whiteboard: false,
    bookmark: false,
    vault: false,
  };

  private notes: NoteItem[] = [];
  private boards: WhiteboardSummary[] = [];
  private bookmarkCatMap = new Map<string, string>();
  private debounceTimer: any = null;
  private destroyed = false;
  private suppressMouseSelect = false;
  private localeSub?: Subscription;

  constructor(
    private router: Router,
    private listBarService: ListBarService,
    private whiteboardApi: WhiteboardApi,
    private bookmarkService: BookmarkService,
    private vault: VaultService,
    private i18n: I18nService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  get activeResult(): SpotlightResult | null {
    return this.results[this.activeIndex] ?? null;
  }

  get isSearching(): boolean {
    return this.query.trim().length > 0;
  }

  get isAnyLoading(): boolean {
    return (
      this.loadingSources.note ||
      this.loadingSources.whiteboard ||
      this.loadingSources.bookmark ||
      this.loadingSources.vault
    );
  }

  get otherCategoryMatchCount(): number {
    if (this.activeCategory === 'all') return 0;
    return Math.max(0, this.counts.all - this.counts[this.activeCategory]);
  }

  ngOnInit(): void {
    this.hydrateAllSources();
    this.computeResults();
    this.localeSub = this.i18n.locale$.subscribe(() => {
      if (!this.destroyed) {
        this.computeResults();
      }
    });
  }

  ngAfterViewInit(): void {
    this.focusInput();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.localeSub?.unsubscribe();
    this.localeSub = undefined;
    clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    this.notes = [];
    this.boards = [];
    this.bookmarkCatMap.clear();
    this.results = [];
  }

  private focusInput(): void {
    setTimeout(() => {
      const el = this.searchInputRef?.nativeElement;
      if (el) {
        el.focus({preventScroll: true});
      }
    }, 0);
  }

  private hydrateAllSources(): void {
    // 1. Notes (lightweight summaries only, never loads full content blobs)
    this.loadingSources.note = true;
    db.getAllNoteSummaries()
      .then((rows) => {
        if (this.destroyed) return;
        this.notes = rows.filter((n) => !n.isDelete && n.id !== undefined);
        this.loadingSources.note = false;
        this.computeResults();
      })
      .catch(() => {
        if (this.destroyed) return;
        this.loadingSources.note = false;
        this.cdr.markForCheck();
      });

    // 2. Whiteboards
    if (hasTauriIpc()) {
      this.loadingSources.whiteboard = true;
      this.whiteboardApi
        .list()
        .then((list) => {
          if (this.destroyed) return;
          this.boards = Array.isArray(list) ? list : [];
          this.loadingSources.whiteboard = false;
          this.computeResults();
        })
        .catch(() => {
          if (this.destroyed) return;
          this.loadingSources.whiteboard = false;
          this.cdr.markForCheck();
        });
    }

    // 3. Bookmarks
    this.rebuildBookmarkCategories();
    if (!this.bookmarkService.loaded && hasTauriIpc()) {
      this.loadingSources.bookmark = true;
      this.bookmarkService
        .ensureLoaded()
        .then(() => {
          if (this.destroyed) return;
          this.rebuildBookmarkCategories();
          this.loadingSources.bookmark = false;
          this.computeResults();
        })
        .catch(() => {
          if (this.destroyed) return;
          this.loadingSources.bookmark = false;
          this.cdr.markForCheck();
        });
    }

    // 4. Vault (summaries ONLY — never fetches/displays passwords, TOTP, or secrets)
    if (this.vault.status?.unlocked && this.vault.items.length === 0 && !this.vault.loading) {
      this.loadingSources.vault = true;
      this.vault
        .loadItems()
        .then(() => {
          if (this.destroyed) return;
          this.loadingSources.vault = false;
          this.computeResults();
        })
        .catch(() => {
          if (this.destroyed) return;
          this.loadingSources.vault = false;
          this.cdr.markForCheck();
        });
    }
  }

  private rebuildBookmarkCategories(): void {
    this.bookmarkCatMap.clear();
    for (const cat of this.bookmarkService.categories) {
      this.bookmarkCatMap.set(cat.id, cat.name);
    }
  }

  onQueryInput(value: string): void {
    this.query = value;
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.activeIndex = 0;
      this.computeResults();
      this.scrollActiveIntoView();
    }, 12);
  }

  clearQuery(): void {
    clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    this.query = '';
    this.activeIndex = 0;
    this.computeResults();
    this.focusInput();
  }

  selectCategory(cat: SpotlightCategory): void {
    if (this.activeCategory === cat) {
      this.focusInput();
      return;
    }
    this.activeCategory = cat;
    this.activeIndex = 0;
    this.computeResults();
    this.scrollActiveIntoView();
    this.focusInput();
  }

  cycleCategory(dir: 1 | -1): void {
    const idx = this.categories.findIndex((c) => c.id === this.activeCategory);
    const next = (idx + dir + this.categories.length) % this.categories.length;
    this.selectCategory(this.categories[next].id);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    const key = event.key;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close.emit();
      return;
    }
    if (key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      this.cycleCategory(event.shiftKey ? -1 : 1);
      return;
    }
    if (key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (this.results.length > 0) {
        this.suppressMouseSelect = true;
        this.activeIndex = (this.activeIndex + 1) % this.results.length;
        this.cdr.markForCheck();
        this.scrollActiveIntoView();
      }
      return;
    }
    if (key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (this.results.length > 0) {
        this.suppressMouseSelect = true;
        this.activeIndex = (this.activeIndex - 1 + this.results.length) % this.results.length;
        this.cdr.markForCheck();
        this.scrollActiveIntoView();
      }
      return;
    }
    if (key === 'Enter') {
      const target = this.activeResult;
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      const secondary = event.metaKey || event.ctrlKey;
      this.activateResult(target, secondary);
    }
  }

  onListMouseMove(): void {
    this.suppressMouseSelect = false;
  }

  onRowMouseEnter(index: number): void {
    if (this.suppressMouseSelect || this.activeIndex === index) return;
    this.activeIndex = index;
    this.cdr.markForCheck();
  }

  onBackdropClick(): void {
    this.close.emit();
  }

  onRowClick(item: SpotlightResult, event: MouseEvent): void {
    event.stopPropagation();
    const secondary = event.metaKey || event.ctrlKey;
    this.activateResult(item, secondary);
  }

  onLocateBookmarkClick(item: SpotlightResult, event: MouseEvent): void {
    event.stopPropagation();
    this.activateResult(item, true);
  }

  onFaviconError(item: SpotlightResult): void {
    item.favicon = undefined;
    this.cdr.markForCheck();
  }

  formatCount(count: number): string {
    return count > 999 ? '999+' : String(count);
  }

  moduleLabel(mod: Exclude<SpotlightCategory, 'all'>): string {
    switch (mod) {
      case 'note':
        return this.i18n.t('nav.note');
      case 'whiteboard':
        return this.i18n.t('nav.whiteboard');
      case 'bookmark':
        return this.i18n.t('nav.bookmark');
      case 'vault':
        return this.i18n.t('nav.vault');
    }
  }

  private scrollActiveIntoView(): void {
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        const listEl = this.resultsListRef?.nativeElement;
        if (!listEl) return;
        const activeEl = listEl.querySelector<HTMLElement>(`[data-sp-idx="${this.activeIndex}"]`);
        activeEl?.scrollIntoView({block: 'nearest'});
      });
    });
  }

  private computeResults(): void {
    const raw = this.query.trim();
    const q = raw.toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const cat = this.activeCategory;

    if (!q) {
      this.computeDefaultSuggestions(cat);
      this.cdr.markForCheck();
      return;
    }

    const noteMatches = this.searchNotes(q, terms);
    const boardMatches = this.searchWhiteboards(q, terms);
    const bookmarkMatches = this.searchBookmarks(q, terms);
    const vaultMatches = this.searchVault(q, terms);

    this.counts = {
      note: noteMatches.total,
      whiteboard: boardMatches.total,
      bookmark: bookmarkMatches.total,
      vault: vaultMatches.total,
      all: noteMatches.total + boardMatches.total + bookmarkMatches.total + vaultMatches.total,
    };

    let merged: SpotlightResult[];
    if (cat === 'note') {
      merged = noteMatches.top;
    } else if (cat === 'whiteboard') {
      merged = boardMatches.top;
    } else if (cat === 'bookmark') {
      merged = bookmarkMatches.top;
    } else if (cat === 'vault') {
      merged = vaultMatches.top;
    } else {
      merged = [
        ...noteMatches.top,
        ...boardMatches.top,
        ...bookmarkMatches.top,
        ...vaultMatches.top,
      ]
        .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
        .slice(0, MAX_RESULTS_ALL);
    }

    this.results = merged;
    if (this.activeIndex >= this.results.length) {
      this.activeIndex = 0;
    }
    this.cdr.markForCheck();
  }

  private computeDefaultSuggestions(cat: SpotlightCategory): void {
    const liveVault = this.getLiveVaultItems();
    const bookmarkItems = this.bookmarkService.items;

    this.counts = {
      note: this.notes.length,
      whiteboard: this.boards.length,
      bookmark: bookmarkItems.length,
      vault: liveVault.length,
      all: this.notes.length + this.boards.length + bookmarkItems.length + liveVault.length,
    };

    const perLimit = cat === 'all' ? MAX_RECENT_PER_MODULE : 24;
    const out: SpotlightResult[] = [];

    if (cat === 'all' || cat === 'note') {
      const topNotes = this.pickTopK(
        this.notes,
        perLimit,
        (n) => normalizeTimestampMs(n.updateDate || n.lastVisitDate || n.createDate),
      );
      for (const n of topNotes) {
        out.push(this.toNoteResult(n, 0, []));
      }
    }

    if (cat === 'all' || cat === 'whiteboard') {
      const topBoards = this.pickTopK(
        this.boards,
        perLimit,
        (b) => (b.pinned ? 1e15 : 0) + normalizeTimestampMs(b.updated_at || b.created_at),
      );
      for (const b of topBoards) {
        out.push(this.toBoardResult(b, 0, []));
      }
    }

    if (cat === 'all' || cat === 'bookmark') {
      const topBookmarks = this.pickTopK(
        bookmarkItems,
        perLimit,
        (b) =>
          (b.pinned ? 1e15 : 0) +
          (b.visitCount || 0) * 1e9 +
          normalizeTimestampMs(b.lastVisitedAt || b.updatedAt || b.createdAt),
      );
      for (const bm of topBookmarks) {
        out.push(this.toBookmarkResult(bm, 0, []));
      }
    }

    if (cat === 'all' || cat === 'vault') {
      const topVault = this.pickTopK(
        liveVault,
        perLimit,
        (v) => (v.favorite ? 1e15 : 0) + normalizeTimestampMs(v.updated_at || v.created_at),
      );
      for (const v of topVault) {
        out.push(this.toVaultResult(v, 0, []));
      }
    }

    this.results = out;
    if (this.activeIndex >= this.results.length) {
      this.activeIndex = 0;
    }
  }

  /** Selects top-K items by numeric rank without sorting large arrays (e.g. 100k vault entries). */
  private pickTopK<T>(items: T[], k: number, rankFn: (item: T) => number): T[] {
    if (items.length <= k) {
      return [...items].sort((a, b) => rankFn(b) - rankFn(a));
    }
    const best: {item: T; rank: number}[] = [];
    let minIdx = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const rank = rankFn(item);
      if (best.length < k) {
        best.push({item, rank});
        if (best.length === k) {
          minIdx = this.findMinRankIdx(best);
        }
      } else if (rank > best[minIdx].rank) {
        best[minIdx] = {item, rank};
        minIdx = this.findMinRankIdx(best);
      }
    }
    best.sort((a, b) => b.rank - a.rank);
    return best.map((e) => e.item);
  }

  private findMinRankIdx<T>(arr: {item: T; rank: number}[]): number {
    let minIdx = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i].rank < arr[minIdx].rank) {
        minIdx = i;
      }
    }
    return minIdx;
  }

  private getLiveVaultItems(): ItemSummary[] {
    if (hasTauriIpc() && !this.vault.status?.unlocked) {
      return [];
    }
    return this.vault.items.filter((i) => i.deleted_at === null);
  }

  private searchNotes(q: string, terms: string[]): {total: number; top: SpotlightResult[]} {
    const cap = this.activeCategory === 'note' ? MAX_RESULTS_SINGLE : 16;
    const allowFuzzy = this.notes.length <= FUZZY_SCAN_CAP;
    let total = 0;
    const picked: {item: NoteItem; evalRes: MatchEval; updatedAt: number}[] = [];
    let minIdx = 0;

    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      const title = n.title || this.i18n.t('spotlight.untitledNote');
      const rawTags = Array.isArray((n as any).tags) ? ((n as any).tags as string[]) : [];
      const evalRes = evaluateMatch(title, [n.desc || '', ...rawTags], q, terms, allowFuzzy);
      if (!evalRes) continue;
      total++;
      const updatedAt = normalizeTimestampMs(n.updateDate || n.lastVisitDate || n.createDate);
      if (picked.length < cap) {
        picked.push({item: n, evalRes, updatedAt});
        if (picked.length === cap) {
          minIdx = this.findMinCandidateIdx(picked);
        }
      } else if (
        evalRes.score > picked[minIdx].evalRes.score ||
        (evalRes.score === picked[minIdx].evalRes.score && updatedAt > picked[minIdx].updatedAt)
      ) {
        picked[minIdx] = {item: n, evalRes, updatedAt};
        minIdx = this.findMinCandidateIdx(picked);
      }
    }

    picked.sort((a, b) => b.evalRes.score - a.evalRes.score || b.updatedAt - a.updatedAt);
    return {
      total,
      top: picked.map((p) => this.toNoteResult(p.item, p.evalRes.score, terms, p.evalRes.fuzzyTitleIndices)),
    };
  }

  private searchWhiteboards(q: string, terms: string[]): {total: number; top: SpotlightResult[]} {
    const cap = this.activeCategory === 'whiteboard' ? MAX_RESULTS_SINGLE : 16;
    const allowFuzzy = this.boards.length <= FUZZY_SCAN_CAP;
    let total = 0;
    const picked: {item: WhiteboardSummary; evalRes: MatchEval; updatedAt: number}[] = [];

    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i];
      const isSticky = b.id === QUICK_STICKY_BOARD_ID || b.kind === 'quick_sticky';
      const title = b.title || this.i18n.t(isSticky ? 'spotlight.stickyBoard' : 'spotlight.untitledBoard');
      const kindLabel = isSticky ? '便签白板 便籤白板 quick_sticky 便签墙 sticky' : '白板 看板 whiteboard board';
      const evalRes = evaluateMatch(title, [kindLabel, b.kind || ''], q, terms, allowFuzzy);
      if (!evalRes) continue;
      total++;
      if (b.pinned) {
        evalRes.score += 18;
      }
      const updatedAt = normalizeTimestampMs(b.updated_at || b.created_at);
      picked.push({item: b, evalRes, updatedAt});
    }

    picked.sort((a, b) => b.evalRes.score - a.evalRes.score || b.updatedAt - a.updatedAt);
    return {
      total,
      top: picked
        .slice(0, cap)
        .map((p) => this.toBoardResult(p.item, p.evalRes.score, terms, p.evalRes.fuzzyTitleIndices)),
    };
  }

  private searchBookmarks(q: string, terms: string[]): {total: number; top: SpotlightResult[]} {
    const items = this.bookmarkService.items;
    const cap = this.activeCategory === 'bookmark' ? MAX_RESULTS_SINGLE : 16;
    const allowFuzzy = items.length <= FUZZY_SCAN_CAP;
    let total = 0;
    const picked: {item: BookmarkItem; evalRes: MatchEval; updatedAt: number}[] = [];
    let minIdx = 0;

    for (let i = 0; i < items.length; i++) {
      const bm = items[i];
      const title = bm.title || extractHost(bm.url) || bm.url;
      const catName = this.bookmarkCatMap.get(bm.categoryId) || '';
      const evalRes = evaluateMatch(
        title,
        [bm.url || '', bm.description || '', catName],
        q,
        terms,
        allowFuzzy,
      );
      if (!evalRes) continue;
      total++;
      if (bm.pinned) {
        evalRes.score += 20;
      }
      const updatedAt = normalizeTimestampMs(bm.lastVisitedAt || bm.updatedAt || bm.createdAt);
      if (picked.length < cap) {
        picked.push({item: bm, evalRes, updatedAt});
        if (picked.length === cap) {
          minIdx = this.findMinCandidateIdx(picked);
        }
      } else if (
        evalRes.score > picked[minIdx].evalRes.score ||
        (evalRes.score === picked[minIdx].evalRes.score && updatedAt > picked[minIdx].updatedAt)
      ) {
        picked[minIdx] = {item: bm, evalRes, updatedAt};
        minIdx = this.findMinCandidateIdx(picked);
      }
    }

    picked.sort((a, b) => b.evalRes.score - a.evalRes.score || b.updatedAt - a.updatedAt);
    return {
      total,
      top: picked.map((p) => this.toBookmarkResult(p.item, p.evalRes.score, terms, p.evalRes.fuzzyTitleIndices)),
    };
  }

  /**
   * Vault search: strictly inspects non-secret summary fields ONLY
   * (`title`, `username`, `urls`, `tags`). Never fetches or logs secrets.
   */
  private searchVault(q: string, terms: string[]): {total: number; top: SpotlightResult[]} {
    const items = this.getLiveVaultItems();
    if (!items.length) {
      return {total: 0, top: []};
    }
    const cap = this.activeCategory === 'vault' ? MAX_RESULTS_SINGLE : 16;
    const allowFuzzy = items.length <= FUZZY_SCAN_CAP;
    let total = 0;
    const picked: {item: ItemSummary; evalRes: MatchEval; updatedAt: number}[] = [];
    let minIdx = 0;

    for (let i = 0; i < items.length; i++) {
      const v = items[i];
      const title = v.title || this.i18n.t('spotlight.untitledVaultItem');
      const evalRes = evaluateMatch(
        title,
        [v.username || '', ...(v.urls || []), ...(v.tags || [])],
        q,
        terms,
        allowFuzzy,
      );
      if (!evalRes) continue;
      total++;
      if (v.favorite) {
        evalRes.score += 20;
      }
      const updatedAt = normalizeTimestampMs(v.updated_at || v.created_at);
      if (picked.length < cap) {
        picked.push({item: v, evalRes, updatedAt});
        if (picked.length === cap) {
          minIdx = this.findMinCandidateIdx(picked);
        }
      } else if (
        evalRes.score > picked[minIdx].evalRes.score ||
        (evalRes.score === picked[minIdx].evalRes.score && updatedAt > picked[minIdx].updatedAt)
      ) {
        picked[minIdx] = {item: v, evalRes, updatedAt};
        minIdx = this.findMinCandidateIdx(picked);
      }
    }

    picked.sort((a, b) => b.evalRes.score - a.evalRes.score || b.updatedAt - a.updatedAt);
    return {
      total,
      top: picked.map((p) => this.toVaultResult(p.item, p.evalRes.score, terms, p.evalRes.fuzzyTitleIndices)),
    };
  }

  private findMinCandidateIdx<T>(
    arr: {item: T; evalRes: MatchEval; updatedAt: number}[],
  ): number {
    let minIdx = 0;
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i];
      const b = arr[minIdx];
      if (
        a.evalRes.score < b.evalRes.score ||
        (a.evalRes.score === b.evalRes.score && a.updatedAt < b.updatedAt)
      ) {
        minIdx = i;
      }
    }
    return minIdx;
  }

  private toNoteResult(
    n: NoteItem,
    score: number,
    terms: string[],
    fuzzyIndices?: number[],
  ): SpotlightResult {
    const title = n.title || this.i18n.t('spotlight.untitledNote');
    const desc = (n.desc || '').replace(/\s+/g, ' ').trim();
    const fallbackSub = this.i18n.t('spotlight.noteDocFallback');
    const updatedAt = normalizeTimestampMs(n.updateDate || n.lastVisitDate || n.createDate);
    return {
      key: `note:${n.id}`,
      module: 'note',
      title,
      subtitle: desc || fallbackSub,
      meta: formatRelativeTime(updatedAt),
      badge: n.unread === 1 ? this.i18n.t('spotlight.unreadBadge') : undefined,
      score,
      updatedAt,
      titleSegments: buildHighlights(title, terms, fuzzyIndices),
      subtitleSegments: buildHighlights(desc || fallbackSub, terms),
      note: n,
    };
  }

  private toBoardResult(
    b: WhiteboardSummary,
    score: number,
    terms: string[],
    fuzzyIndices?: number[],
  ): SpotlightResult {
    const isSticky = b.id === QUICK_STICKY_BOARD_ID || b.kind === 'quick_sticky';
    const title = b.title || this.i18n.t(isSticky ? 'spotlight.stickyBoard' : 'spotlight.untitledBoard');
    const nodeDesc = this.i18n.t('spotlight.boardCardCount', {count: b.node_count || 0});
    const subtitle = this.i18n.t(isSticky ? 'spotlight.stickyBoardSub' : 'spotlight.canvasBoardSub', {nodes: nodeDesc});
    const updatedAt = normalizeTimestampMs(b.updated_at || b.created_at);
    return {
      key: `wb:${b.id}`,
      module: 'whiteboard',
      title,
      subtitle,
      meta: formatRelativeTime(updatedAt),
      badge: isSticky ? this.i18n.t('spotlight.stickyBadge') : undefined,
      pinned: b.pinned,
      score,
      updatedAt,
      titleSegments: buildHighlights(title, terms, fuzzyIndices),
      subtitleSegments: buildHighlights(subtitle, terms),
      board: b,
    };
  }

  private toBookmarkResult(
    bm: BookmarkItem,
    score: number,
    terms: string[],
    fuzzyIndices?: number[],
  ): SpotlightResult {
    const host = extractHost(bm.url);
    const title = bm.title || host || bm.url;
    const catName = this.bookmarkCatMap.get(bm.categoryId) || '';
    const subtitle = bm.description
      ? `${host} · ${bm.description}`
      : bm.url;
    const updatedAt = normalizeTimestampMs(bm.lastVisitedAt || bm.updatedAt || bm.createdAt);
    return {
      key: `bm:${bm.id}`,
      module: 'bookmark',
      title,
      subtitle,
      meta: catName || host,
      pinned: bm.pinned,
      favicon: bm.favicon || undefined,
      score,
      updatedAt,
      titleSegments: buildHighlights(title, terms, fuzzyIndices),
      subtitleSegments: buildHighlights(subtitle, terms),
      bookmark: bm,
    };
  }

  private toVaultResult(
    v: ItemSummary,
    score: number,
    terms: string[],
    fuzzyIndices?: number[],
  ): SpotlightResult {
    const title = v.title || this.i18n.t('spotlight.untitledVaultItem');
    const parts: string[] = [];
    if (v.username) {
      parts.push(v.username);
    }
    const primaryHost = v.host || (v.urls?.length ? extractHost(v.urls[0]) : '');
    if (primaryHost) {
      parts.push(primaryHost);
    }
    const subtitle = parts.join(' · ') || this.i18n.t('spotlight.vaultItemFallback');
    const tagPreview = v.tags?.length ? v.tags.slice(0, 2).map((t) => `#${t}`).join(' ') : '';
    const updatedAt = normalizeTimestampMs(v.updated_at || v.created_at);
    return {
      key: `vault:${v.id}`,
      module: 'vault',
      title,
      subtitle,
      meta: tagPreview || formatRelativeTime(updatedAt),
      badge: v.has_totp ? '2FA' : undefined,
      pinned: v.favorite,
      hasTotp: v.has_totp,
      score,
      updatedAt,
      titleSegments: buildHighlights(title, terms, fuzzyIndices),
      subtitleSegments: buildHighlights(subtitle, terms),
      vaultItem: v,
    };
  }

  private activateResult(item: SpotlightResult, secondary: boolean): void {
    this.close.emit();

    switch (item.module) {
      case 'note': {
        const noteId = item.note?.id;
        if (noteId === undefined) return;
        if (this.listBarService.activeTab === LIST_DATA_TYPE.DEL) {
          this.listBarService.activeTab = LIST_DATA_TYPE.ALL;
          void this.listBarService.getNoteList();
        }
        void this.router
          .navigate(['/note', noteId], {queryParams: {isContentPreview: 1}})
          .then(() => {
            setTimeout(() => this.listBarService.goToNoteItemElementPos(noteId), 60);
          });
        break;
      }

      case 'whiteboard': {
        const board = item.board;
        if (!board) return;
        const isQuickSticky = board.id === QUICK_STICKY_BOARD_ID || board.kind === 'quick_sticky';
        this.openWhiteboard.emit({id: board.id, isQuickSticky});
        break;
      }

      case 'bookmark': {
        const bm = item.bookmark;
        if (!bm) return;
        if (secondary) {
          this.bookmarkService.activeSpaceId = '';
          this.bookmarkService.onlyPinned = false;
          this.bookmarkService.searchQuery = bm.title || bm.url;
          void this.router.navigate(['/bookmark']);
        } else {
          if (hasTauriIpc()) {
            void this.bookmarkService.openItem(bm);
          } else if (/^https?:\/\//i.test((bm.url || '').trim())) {
            window.open(bm.url, '_blank', 'noopener,noreferrer');
          }
        }
        break;
      }

      case 'vault': {
        const v = item.vaultItem;
        if (!v) return;
        const alreadyOnVault = this.router.url.startsWith('/vault');
        this.vault.setView('items');
        this.vault.closeDetail();
        this.vault.setSearch('');
        this.vault.setFilter({kind: 'all'});
        this.vault.selectedId = v.id;
        void this.router.navigate(['/vault']).then(() => {
          const emitFocus = () => this.vault.focusEvent.emit(v.id);
          if (alreadyOnVault && !this.vault.loading) {
            setTimeout(emitFocus, 30);
          } else {
            // Allow VaultCanvasComponent ngAfterViewInit & initial relayout to settle
            setTimeout(emitFocus, 150);
          }
        });
        break;
      }
    }
  }
}
