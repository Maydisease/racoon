import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {NoteItem} from '../../../share/services/db.service';
import {I18nService} from '../../../share/i18n';
import {
  buildMergedTextFromHunks,
  computeStructuredDiff,
  HunkResolution,
  InlineDiffSegment,
  nextResolutionOnAccept,
  resolveHunkLines,
  stripConflictCopySuffix,
  StructuredDiffHunk,
  StructuredDiffResult,
} from '../../../share/utils/conflict-diff.util';

export type ConflictMergeViewMode = 'three-pane' | 'two-pane';

export interface ConflictMergeResolvePayload {
  action: 'apply_merge' | 'keep_orig' | 'promote_copy';
  mergedContent: string;
  targetOrig: NoteItem | null;
  copyNote: NoteItem;
}

export interface ConnectorRibbon {
  hunkId: number;
  changeIndex: number;
  path: string;
  colorClass: string;
  isActive: boolean;
  isResolved: boolean;
  btnY: number;
  visible: boolean;
  canAccept: boolean;
  canIgnore: boolean;
  acceptLabel: string;
  acceptTitle: string;
}

export interface RulerTick {
  hunkId: number;
  changeIndex: number;
  topPct: number;
  heightPct: number;
  colorClass: string;
  isActive: boolean;
}

interface MergeHistorySnapshot {
  resolutions: Array<[number, HunkResolution]>;
  customTexts: Array<[number, string]>;
  freeEditMode: boolean;
  freeEditText: string;
}

@Component({
  selector: 'note-conflict-merge',
  templateUrl: './note-conflict-merge.component.html',
  styleUrls: ['./note-conflict-merge.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteConflictMergeComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() open = false;
  @Input() loading = false;
  @Input() resolving = false;
  @Input() errorMessage = '';
  @Input() copyNote: NoteItem | null = null;
  @Input() origNote: NoteItem | null = null;
  @Input() candidateOriginals: NoteItem[] = [];

  @Output() closeRequest = new EventEmitter<void>();
  @Output() selectOriginalRequest = new EventEmitter<number>();
  @Output() resolveRequest = new EventEmitter<ConflictMergeResolvePayload>();

  @ViewChild('leftScrollRef') leftScrollRef?: ElementRef<HTMLDivElement>;
  @ViewChild('centerScrollRef') centerScrollRef?: ElementRef<HTMLDivElement>;
  @ViewChild('rightScrollRef') rightScrollRef?: ElementRef<HTMLDivElement>;
  @ViewChild('leftGutterRef') leftGutterRef?: ElementRef<HTMLDivElement>;
  @ViewChild('rightGutterRef') rightGutterRef?: ElementRef<HTMLDivElement>;

  public viewMode: ConflictMergeViewMode = 'three-pane';
  public ignoreWhitespace = false;
  public wordWrap = true;
  public freeEditMode = false;
  public freeEditText = '';

  public diffResult: StructuredDiffResult = {
    hunks: [],
    totalChanges: 0,
    addedLines: 0,
    removedLines: 0,
    modifiedHunks: 0,
    leftTotalLines: 0,
    rightTotalLines: 0,
  };

  public resolutions = new Map<number, HunkResolution>();
  public customTexts = new Map<number, string>();
  public editingHunkId: number | null = null;
  public editingHunkDraft = '';

  public activeChangeIndex = 0;
  public leftRibbons: ConnectorRibbon[] = [];
  public rightRibbons: ConnectorRibbon[] = [];
  public rulerTicks: RulerTick[] = [];
  public leftGutterHeight = 400;
  public rightGutterHeight = 400;

  public origPickerOpen = false;
  public origPickerQuery = '';

  private undoStack: MergeHistorySnapshot[] = [];
  private redoStack: MergeHistorySnapshot[] = [];
  private syncScrollLock: 'left' | 'center' | 'right' | null = null;
  private syncScrollUnlockTimer: any = null;
  private ribbonRafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    const contentChanged =
      changes['copyNote'] ||
      changes['origNote'] ||
      (changes['open'] && this.open);

    if (changes['open'] && !this.open) {
      this.origPickerOpen = false;
      this.editingHunkId = null;
      this.cancelScheduledRibbonRedraw();
      return;
    }

    if (contentChanged && this.open && !this.loading) {
      this.rebuildDiff(true);
    } else if (changes['loading'] && !this.loading && this.open) {
      this.rebuildDiff(true);
    }
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleRibbonRedraw();
      });
    }
    this.scheduleRibbonRedraw();
  }

  ngOnDestroy(): void {
    this.cancelScheduledRibbonRedraw();
    if (this.syncScrollUnlockTimer) {
      clearTimeout(this.syncScrollUnlockTimer);
      this.syncScrollUnlockTimer = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  @HostListener('window:resize')
  public onWindowResize(): void {
    if (this.open) {
      this.scheduleRibbonRedraw();
    }
  }

  @HostListener('window:keydown', ['$event'])
  public onWindowKeydown(ev: KeyboardEvent): void {
    if (!this.open) return;

    if (ev.key === 'Escape') {
      if (this.origPickerOpen) {
        ev.preventDefault();
        this.origPickerOpen = false;
        this.cdr.markForCheck();
        return;
      }
      if (this.editingHunkId !== null) {
        ev.preventDefault();
        this.cancelInlineHunkEdit();
        return;
      }
      if (!this.resolving) {
        ev.preventDefault();
        this.closeRequest.emit();
      }
      return;
    }

    // Undo / Redo hunk decisions when not inside textarea/input
    const tag = (ev.target as HTMLElement | null)?.tagName;
    const isTyping = tag === 'TEXTAREA' || tag === 'INPUT';

    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !isTyping) {
      ev.preventDefault();
      if (ev.shiftKey) {
        this.redoDecision();
      } else {
        this.undoDecision();
      }
      return;
    }

    if (ev.key === 'F7' || (ev.altKey && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp'))) {
      ev.preventDefault();
      const goPrev = (ev.key === 'F7' && ev.shiftKey) || (ev.altKey && ev.key === 'ArrowUp');
      this.jumpChange(goPrev ? -1 : 1);
    }
  }

  public get changeHunks(): StructuredDiffHunk[] {
    return this.diffResult.hunks.filter((h) => h.kind !== 'equal');
  }

  public get unresolvedCount(): number {
    let count = 0;
    for (const h of this.diffResult.hunks) {
      if (h.kind !== 'equal' && (this.resolutions.get(h.id) || 'pending') === 'pending') {
        count++;
      }
    }
    return count;
  }

  public get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public get currentMergedText(): string {
    if (this.freeEditMode) {
      return this.freeEditText;
    }
    return buildMergedTextFromHunks(this.diffResult.hunks, this.resolutions, this.customTexts);
  }

  public get mergedLineCount(): number {
    const txt = this.currentMergedText;
    if (!txt) return 0;
    return txt.replace(/\r\n/g, '\n').split('\n').length;
  }

  public get mergedCharCount(): number {
    return this.currentMergedText.length;
  }

  public get isIdenticalContent(): boolean {
    return Boolean(this.origNote && this.diffResult.totalChanges === 0);
  }

  public get promotedTitlePreview(): string {
    const clean = stripConflictCopySuffix(this.copyNote?.title || '');
    return clean || this.i18n.t('note.unnamed');
  }

  public get filteredCandidateOriginals(): NoteItem[] {
    const q = this.origPickerQuery.trim().toLowerCase();
    const list = this.candidateOriginals || [];
    if (!q) return list.slice(0, 80);
    return list
      .filter((n) => {
        const t = String(n.title || this.i18n.t('note.untitled')).toLowerCase();
        const d = String(n.desc || '').toLowerCase();
        return t.includes(q) || d.includes(q);
      })
      .slice(0, 80);
  }

  public setViewMode(mode: ConflictMergeViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    if (mode === 'two-pane') {
      this.editingHunkId = null;
    }
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public toggleIgnoreWhitespace(): void {
    this.ignoreWhitespace = !this.ignoreWhitespace;
    this.rebuildDiff(true);
  }

  public toggleWordWrap(): void {
    this.wordWrap = !this.wordWrap;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public toggleFreeEditMode(): void {
    this.pushUndoSnapshot();
    if (!this.freeEditMode) {
      this.editingHunkId = null;
      this.freeEditText = buildMergedTextFromHunks(
        this.diffResult.hunks,
        this.resolutions,
        this.customTexts,
      );
      this.freeEditMode = true;
    } else {
      this.freeEditMode = false;
    }
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public onFreeEditInput(val: string): void {
    this.freeEditText = val;
    this.cdr.markForCheck();
  }

  public toggleOrigPicker(ev: MouseEvent): void {
    ev.stopPropagation();
    this.origPickerOpen = !this.origPickerOpen;
    if (this.origPickerOpen) {
      this.origPickerQuery = '';
    }
    this.cdr.markForCheck();
  }

  public pickOriginalCandidate(note: NoteItem): void {
    this.origPickerOpen = false;
    if (!note?.id || note.id === this.origNote?.id) {
      this.cdr.markForCheck();
      return;
    }
    this.selectOriginalRequest.emit(note.id);
    this.cdr.markForCheck();
  }

  public getHunkResolution(hunkId: number): HunkResolution {
    return this.resolutions.get(hunkId) || 'pending';
  }

  public getCenterLinesForHunk(hunk: StructuredDiffHunk): string[] {
    return resolveHunkLines(hunk, this.resolutions.get(hunk.id), this.customTexts.get(hunk.id));
  }

  public getCenterLineStart(hunkIndex: number): number {
    let start = 0;
    for (let i = 0; i < hunkIndex; i++) {
      const h = this.diffResult.hunks[i];
      start += this.getCenterLinesForHunk(h).length;
    }
    return start;
  }

  public getResolutionBadgeLabel(hunk: StructuredDiffHunk): string {
    const res = this.getHunkResolution(hunk.id);
    switch (res) {
      case 'left':
        return this.i18n.t('note.merge.badge.left');
      case 'right':
        return this.i18n.t('note.merge.badge.right');
      case 'both_lr':
        return this.i18n.t('note.merge.badge.bothLr');
      case 'both_rl':
        return this.i18n.t('note.merge.badge.bothRl');
      case 'ignored':
        return this.i18n.t('note.merge.badge.ignored');
      case 'custom':
        return this.i18n.t('note.merge.badge.custom');
      case 'pending':
      default:
        return hunk.kind === 'insert'
          ? this.i18n.t('note.merge.badge.insert')
          : hunk.kind === 'delete'
            ? this.i18n.t('note.merge.badge.delete')
            : this.i18n.t('note.merge.badge.pending');
    }
  }

  public acceptHunkSide(hunk: StructuredDiffHunk, side: 'left' | 'right', ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (hunk.kind === 'equal') return;
    this.exitFreeEditIfNeeded();
    this.pushUndoSnapshot();
    const cur = this.resolutions.get(hunk.id);
    const next = nextResolutionOnAccept(cur, side, hunk);
    this.resolutions.set(hunk.id, next);
    if (this.editingHunkId === hunk.id) {
      this.editingHunkId = null;
    }
    this.activeChangeIndex = hunk.changeIndex;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public ignoreHunk(hunk: StructuredDiffHunk, ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (hunk.kind === 'equal') return;
    this.exitFreeEditIfNeeded();
    this.pushUndoSnapshot();
    this.resolutions.set(hunk.id, 'ignored');
    if (this.editingHunkId === hunk.id) {
      this.editingHunkId = null;
    }
    this.activeChangeIndex = hunk.changeIndex;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public resetHunk(hunk: StructuredDiffHunk, ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (hunk.kind === 'equal') return;
    this.exitFreeEditIfNeeded();
    this.pushUndoSnapshot();
    this.resolutions.set(hunk.id, 'pending');
    this.customTexts.delete(hunk.id);
    if (this.editingHunkId === hunk.id) {
      this.editingHunkId = null;
    }
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public startInlineHunkEdit(hunk: StructuredDiffHunk, ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (hunk.kind === 'equal') return;
    this.exitFreeEditIfNeeded();
    this.editingHunkId = hunk.id;
    this.editingHunkDraft = this.getCenterLinesForHunk(hunk).join('\n');
    this.activeChangeIndex = hunk.changeIndex;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public saveInlineHunkEdit(hunk: StructuredDiffHunk): void {
    this.pushUndoSnapshot();
    this.customTexts.set(hunk.id, this.editingHunkDraft);
    this.resolutions.set(hunk.id, 'custom');
    this.editingHunkId = null;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public cancelInlineHunkEdit(): void {
    this.editingHunkId = null;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  public applyAllSide(side: 'left' | 'right'): void {
    this.exitFreeEditIfNeeded();
    this.pushUndoSnapshot();
    for (const h of this.diffResult.hunks) {
      if (h.kind !== 'equal') {
        this.resolutions.set(h.id, side);
        this.customTexts.delete(h.id);
      }
    }
    this.editingHunkId = null;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  /**
   * WebStorm "Apply Non-Conflicting Changes" (Magic Wand):
   * - Pure additions in incoming copy -> accept right
   * - Pure deletions only in original -> keep left (safe non-destructive) or let replace hunks stay pending
   */
  public applyNonConflictingChanges(): void {
    this.exitFreeEditIfNeeded();
    this.pushUndoSnapshot();
    for (const h of this.diffResult.hunks) {
      if (h.kind === 'equal') continue;
      const cur = this.resolutions.get(h.id) || 'pending';
      if (cur !== 'pending') continue;
      if (h.kind === 'insert') {
        this.resolutions.set(h.id, 'right');
      } else if (h.kind === 'delete') {
        this.resolutions.set(h.id, 'left');
      }
    }
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
    this.scrollToFirstPendingOrChange();
  }

  public undoDecision(): void {
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.redoStack.push(this.captureSnapshot());
    this.restoreSnapshot(snap);
  }

  public redoDecision(): void {
    const snap = this.redoStack.pop();
    if (!snap) return;
    this.undoStack.push(this.captureSnapshot());
    this.restoreSnapshot(snap);
  }

  public jumpChange(delta: number): void {
    const total = this.diffResult.totalChanges;
    if (total === 0) return;
    let next = this.activeChangeIndex + delta;
    if (next < 0) next = total - 1;
    if (next >= total) next = 0;
    this.jumpToChangeIndex(next);
  }

  public jumpToChangeIndex(changeIndex: number): void {
    const hunk = this.diffResult.hunks.find((h) => h.changeIndex === changeIndex);
    if (!hunk) return;
    this.activeChangeIndex = changeIndex;
    this.cdr.markForCheck();
    this.scrollPaneToHunk(this.leftScrollRef?.nativeElement, hunk.id);
    this.scrollPaneToHunk(this.centerScrollRef?.nativeElement, hunk.id);
    this.scrollPaneToHunk(this.rightScrollRef?.nativeElement, hunk.id);
    this.scheduleRibbonRedraw();
  }

  public onPaneScroll(source: 'left' | 'center' | 'right'): void {
    if (this.syncScrollLock && this.syncScrollLock !== source) {
      this.scheduleRibbonRedraw();
      return;
    }
    this.syncScrollLock = source;
    if (this.syncScrollUnlockTimer) {
      clearTimeout(this.syncScrollUnlockTimer);
    }
    this.syncScrollUnlockTimer = setTimeout(() => {
      this.syncScrollLock = null;
    }, 60);

    const srcEl =
      source === 'left'
        ? this.leftScrollRef?.nativeElement
        : source === 'center'
          ? this.centerScrollRef?.nativeElement
          : this.rightScrollRef?.nativeElement;

    if (srcEl) {
      const maxScroll = Math.max(1, srcEl.scrollHeight - srcEl.clientHeight);
      const ratio = srcEl.scrollTop / maxScroll;
      const targets = [
        source !== 'left' ? this.leftScrollRef?.nativeElement : undefined,
        source !== 'center' && this.viewMode === 'three-pane'
          ? this.centerScrollRef?.nativeElement
          : undefined,
        source !== 'right' ? this.rightScrollRef?.nativeElement : undefined,
      ];
      for (const t of targets) {
        if (!t) continue;
        const tMax = Math.max(0, t.scrollHeight - t.clientHeight);
        t.scrollTop = Math.round(ratio * tMax);
      }
    }

    this.scheduleRibbonRedraw();
  }

  public onApplyMerge(): void {
    if (!this.copyNote || this.resolving) return;
    this.resolveRequest.emit({
      action: 'apply_merge',
      mergedContent: this.currentMergedText,
      targetOrig: this.origNote,
      copyNote: this.copyNote,
    });
  }

  public onKeepOrigOnly(): void {
    if (!this.copyNote || this.resolving) return;
    this.resolveRequest.emit({
      action: 'keep_orig',
      mergedContent: this.origNote?.content || '',
      targetOrig: this.origNote,
      copyNote: this.copyNote,
    });
  }

  public onPromoteCopy(): void {
    if (!this.copyNote || this.resolving) return;
    this.resolveRequest.emit({
      action: 'promote_copy',
      mergedContent: this.copyNote.content || '',
      targetOrig: this.origNote,
      copyNote: this.copyNote,
    });
  }

  public formatDate(ms?: number): string {
    if (!ms) return '—';
    const d = new Date(ms);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${mi}`;
  }

  public trackByHunk(_index: number, hunk: StructuredDiffHunk): number {
    return hunk.id;
  }

  public trackByIdx(index: number): number {
    return index;
  }

  public getRibbonByHunkId(ribbons: ConnectorRibbon[], hunkId: number): ConnectorRibbon | undefined {
    return ribbons.find((r) => r.hunkId === hunkId);
  }

  public onRibbonAccept(ribbon: ConnectorRibbon, side: 'left' | 'right', ev: MouseEvent): void {
    const hunk = this.diffResult.hunks.find((h) => h.id === ribbon.hunkId);
    if (hunk) {
      this.acceptHunkSide(hunk, side, ev);
    }
  }

  public onRibbonIgnore(ribbon: ConnectorRibbon, ev: MouseEvent): void {
    const hunk = this.diffResult.hunks.find((h) => h.id === ribbon.hunkId);
    if (hunk) {
      this.ignoreHunk(hunk, ev);
    }
  }

  public renderSegments(segs: InlineDiffSegment[] | undefined, fallbackText: string): InlineDiffSegment[] {
    if (segs && segs.length > 0) return segs;
    return fallbackText ? [{text: fallbackText, changed: false}] : [];
  }

  private rebuildDiff(resetState: boolean): void {
    const origContent = this.origNote?.content || '';
    const copyContent = this.copyNote?.content || '';
    this.diffResult = computeStructuredDiff(origContent, copyContent, {
      ignoreWhitespace: this.ignoreWhitespace,
    });

    if (resetState) {
      this.resolutions.clear();
      this.customTexts.clear();
      this.undoStack = [];
      this.redoStack = [];
      this.editingHunkId = null;
      this.freeEditMode = false;
      this.freeEditText = '';
      this.activeChangeIndex = 0;

      // If no original exists, default to copy content in center
      if (!this.origNote) {
        for (const h of this.diffResult.hunks) {
          if (h.kind !== 'equal') {
            this.resolutions.set(h.id, 'right');
          }
        }
      }
    }

    this.cdr.markForCheck();
    setTimeout(() => {
      this.attachResizeObservers();
      this.recomputeRibbonsAndRuler();
      if (this.diffResult.totalChanges > 0) {
        this.jumpToChangeIndex(0);
      }
    }, 30);
  }

  private attachResizeObservers(): void {
    if (!this.resizeObserver) return;
    this.resizeObserver.disconnect();
    const els = [
      this.leftScrollRef?.nativeElement,
      this.centerScrollRef?.nativeElement,
      this.rightScrollRef?.nativeElement,
    ];
    for (const el of els) {
      if (el) this.resizeObserver.observe(el);
    }
  }

  private scrollToFirstPendingOrChange(): void {
    const pending = this.diffResult.hunks.find(
      (h) => h.kind !== 'equal' && (this.resolutions.get(h.id) || 'pending') === 'pending',
    );
    if (pending) {
      this.jumpToChangeIndex(pending.changeIndex);
    }
  }

  private scrollPaneToHunk(paneEl: HTMLElement | undefined, hunkId: number): void {
    if (!paneEl) return;
    const target = paneEl.querySelector<HTMLElement>(`[data-hunk-id="${hunkId}"]`);
    if (!target) return;
    const paneRect = paneEl.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const currentOffset = targetRect.top - paneRect.top + paneEl.scrollTop;
    const desiredTop = Math.max(0, currentOffset - paneEl.clientHeight * 0.28);
    paneEl.scrollTop = desiredTop;
  }

  private exitFreeEditIfNeeded(): void {
    if (this.freeEditMode) {
      this.freeEditMode = false;
    }
  }

  private captureSnapshot(): MergeHistorySnapshot {
    return {
      resolutions: Array.from(this.resolutions.entries()),
      customTexts: Array.from(this.customTexts.entries()),
      freeEditMode: this.freeEditMode,
      freeEditText: this.freeEditText,
    };
  }

  private pushUndoSnapshot(): void {
    this.undoStack.push(this.captureSnapshot());
    if (this.undoStack.length > 50) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private restoreSnapshot(snap: MergeHistorySnapshot): void {
    this.resolutions = new Map(snap.resolutions);
    this.customTexts = new Map(snap.customTexts);
    this.freeEditMode = snap.freeEditMode;
    this.freeEditText = snap.freeEditText;
    this.editingHunkId = null;
    this.cdr.markForCheck();
    this.scheduleRibbonRedraw();
  }

  private scheduleRibbonRedraw(): void {
    if (this.ribbonRafId !== null) return;
    this.ribbonRafId = requestAnimationFrame(() => {
      this.ribbonRafId = null;
      this.recomputeRibbonsAndRuler();
    });
  }

  private cancelScheduledRibbonRedraw(): void {
    if (this.ribbonRafId !== null) {
      cancelAnimationFrame(this.ribbonRafId);
      this.ribbonRafId = null;
    }
  }

  private recomputeRibbonsAndRuler(): void {
    if (!this.open) return;
    const leftPane = this.leftScrollRef?.nativeElement;
    const centerPane = this.centerScrollRef?.nativeElement;
    const rightPane = this.rightScrollRef?.nativeElement;
    const leftGutter = this.leftGutterRef?.nativeElement;
    const rightGutter = this.rightGutterRef?.nativeElement;

    if (!leftPane || !rightPane) return;

    const changes = this.changeHunks;
    const isThreePane = this.viewMode === 'three-pane' && !!centerPane && !this.freeEditMode;

    // 1. Left gutter ribbons: Left -> Center (3-pane) OR Left -> Right (2-pane)
    if (leftGutter) {
      const targetPane = isThreePane ? centerPane! : rightPane;
      const gRect = leftGutter.getBoundingClientRect();
      this.leftGutterHeight = Math.max(120, Math.round(gRect.height));
      const gW = Math.max(36, gRect.width);
      this.leftRibbons = this.buildRibbonsBetween(
        changes,
        leftPane,
        targetPane,
        gRect,
        gW,
        'left',
        isThreePane,
      );
    } else {
      this.leftRibbons = [];
    }

    // 2. Right gutter ribbons: Center -> Right (only in 3-pane block mode)
    if (isThreePane && rightGutter && centerPane) {
      const gRect = rightGutter.getBoundingClientRect();
      this.rightGutterHeight = Math.max(120, Math.round(gRect.height));
      const gW = Math.max(36, gRect.width);
      this.rightRibbons = this.buildRibbonsBetween(
        changes,
        centerPane,
        rightPane,
        gRect,
        gW,
        'right',
        true,
      );
    } else {
      this.rightRibbons = [];
    }

    // 3. Overview ruler ticks on rightmost edge
    const totalScroll = Math.max(1, rightPane.scrollHeight);
    const paneRect = rightPane.getBoundingClientRect();
    const ticks: RulerTick[] = [];
    for (const h of changes) {
      const el = rightPane.querySelector<HTMLElement>(`[data-hunk-id="${h.id}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const absTop = r.top - paneRect.top + rightPane.scrollTop;
      const topPct = Math.max(0, Math.min(98.5, (absTop / totalScroll) * 100));
      const heightPct = Math.max(1.2, Math.min(100 - topPct, (Math.max(r.height, 8) / totalScroll) * 100));
      const res = this.getHunkResolution(h.id);
      const colorClass =
        res !== 'pending'
          ? 'is-resolved'
          : h.kind === 'insert'
            ? 'is-insert'
            : h.kind === 'delete'
              ? 'is-delete'
              : 'is-conflict';
      ticks.push({
        hunkId: h.id,
        changeIndex: h.changeIndex,
        topPct,
        heightPct,
        colorClass,
        isActive: h.changeIndex === this.activeChangeIndex,
      });
    }
    this.rulerTicks = ticks;
    this.cdr.markForCheck();
  }

  private buildRibbonsBetween(
    changes: StructuredDiffHunk[],
    paneA: HTMLElement,
    paneB: HTMLElement,
    gutterRect: DOMRect,
    gutterW: number,
    gutterRole: 'left' | 'right',
    showMergeButtons: boolean,
  ): ConnectorRibbon[] {
    const ribbons: ConnectorRibbon[] = [];
    const gH = gutterRect.height;
    const c1 = gutterW * 0.42;
    const c2 = gutterW * 0.58;

    for (const h of changes) {
      const elA = paneA.querySelector<HTMLElement>(`[data-hunk-id="${h.id}"]`);
      const elB = paneB.querySelector<HTMLElement>(`[data-hunk-id="${h.id}"]`);
      if (!elA || !elB) continue;

      const rA = elA.getBoundingClientRect();
      const rB = elB.getBoundingClientRect();

      let y1Top = rA.top - gutterRect.top;
      let y1Bot = rA.bottom - gutterRect.top;
      let y2Top = rB.top - gutterRect.top;
      let y2Bot = rB.bottom - gutterRect.top;

      // Give 0-height placeholder anchors a crisp 3px band like JetBrains Diff
      if (y1Bot - y1Top < 3) {
        const mid = (y1Top + y1Bot) / 2;
        y1Top = mid - 1.5;
        y1Bot = mid + 1.5;
      }
      if (y2Bot - y2Top < 3) {
        const mid = (y2Top + y2Bot) / 2;
        y2Top = mid - 1.5;
        y2Bot = mid + 1.5;
      }

      const completelyOutside =
        (y1Bot < -20 && y2Bot < -20) || (y1Top > gH + 20 && y2Top > gH + 20);
      if (completelyOutside) continue;

      const path =
        `M 0 ${y1Top.toFixed(1)} ` +
        `C ${c1.toFixed(1)} ${y1Top.toFixed(1)}, ${c2.toFixed(1)} ${y2Top.toFixed(1)}, ${gutterW.toFixed(1)} ${y2Top.toFixed(1)} ` +
        `L ${gutterW.toFixed(1)} ${y2Bot.toFixed(1)} ` +
        `C ${c2.toFixed(1)} ${y2Bot.toFixed(1)}, ${c1.toFixed(1)} ${y1Bot.toFixed(1)}, 0 ${y1Bot.toFixed(1)} Z`;

      const res = this.getHunkResolution(h.id);
      const isResolved = res !== 'pending';
      const colorClass = isResolved
        ? 'is-resolved'
        : h.kind === 'insert'
          ? 'is-insert'
          : h.kind === 'delete'
            ? 'is-delete'
            : 'is-conflict';

      const rawBtnY = gutterRole === 'left' ? (y1Top + y1Bot) / 2 : (y2Top + y2Bot) / 2;
      const btnY = Math.max(14, Math.min(gH - 14, rawBtnY));
      const visible = rawBtnY >= -8 && rawBtnY <= gH + 8;

      const hasSideLines = gutterRole === 'left' ? h.leftLines.length > 0 : h.rightLines.length > 0;
      const canAccept = showMergeButtons && (hasSideLines || h.kind !== 'equal');
      const isAppendLeft =
        gutterRole === 'left' && res === 'right' && h.leftLines.length > 0 && h.rightLines.length > 0;
      const isAppendRight =
        gutterRole === 'right' && res === 'left' && h.leftLines.length > 0 && h.rightLines.length > 0;

      const acceptLabel = gutterRole === 'left' ? '»' : '«';
      const acceptTitle =
        gutterRole === 'left'
          ? isAppendLeft
            ? this.i18n.t('note.merge.ribbon.appendLeft')
            : h.leftLines.length === 0
              ? this.i18n.t('note.merge.ribbon.keepLeftEmpty')
              : this.i18n.t('note.merge.ribbon.acceptLeft')
          : isAppendRight
            ? this.i18n.t('note.merge.ribbon.appendRight')
            : h.rightLines.length === 0
              ? this.i18n.t('note.merge.ribbon.keepRightEmpty')
              : this.i18n.t('note.merge.ribbon.acceptRight');

      ribbons.push({
        hunkId: h.id,
        changeIndex: h.changeIndex,
        path,
        colorClass,
        isActive: h.changeIndex === this.activeChangeIndex,
        isResolved,
        btnY,
        visible,
        canAccept,
        canIgnore: showMergeButtons,
        acceptLabel,
        acceptTitle,
      });
    }
    return ribbons;
  }
}
