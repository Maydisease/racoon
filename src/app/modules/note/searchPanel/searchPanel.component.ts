import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import {db, NoteSearchHit} from '../../../share/services/db.service';
import {Router} from '@angular/router';
import {SEARCH_MODE, SearchPanelService} from './searchPanel.service';
import {ListBarService} from '../listBar/listBar.service';
import {NoteService} from '../note.service';
import {I18nService} from '../../../share/i18n';

interface HighlightSegment {
  text: string;
  hit: boolean;
}

interface SearchViewHit extends NoteSearchHit {
  titleSegments: HighlightSegment[];
  snippetSegments: HighlightSegment[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildHighlightSegments(text: string, terms: string[]): HighlightSegment[] {
  if (!text) {
    return [];
  }
  if (!terms.length) {
    return [{text, hit: false}];
  }
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${sorted.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);
  const termSet = new Set(sorted.map((t) => t.toLowerCase()));
  const segments: HighlightSegment[] = [];
  for (const part of parts) {
    if (!part) {
      continue;
    }
    segments.push({
      text: part,
      hit: termSet.has(part.toLowerCase()),
    });
  }
  return segments;
}

@Component({
  selector: 'search-panel',
  templateUrl: 'searchPanel.component.html',
  styleUrls: ['./searchPanel.component.scss'],
})
export class SearchPanelComponent implements OnChanges, OnDestroy {
  @Input('keyword') keyword = '';
  @Output('closePanelEvent') closePanelEvent = new EventEmitter();

  public hitList: SearchViewHit[] = [];
  public totalNotes = 0;
  public totalMatches = 0;
  public isSearching = false;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;
  private destroyed = false;

  constructor(
    public noteService: NoteService,
    public listBarService: ListBarService,
    public searchPanelService: SearchPanelService,
    public cdr: ChangeDetectorRef,
    public router: Router,
    private i18n: I18nService,
  ) {}

  ngOnChanges(changes: SimpleChanges) {
    if (changes['keyword']) {
      const next = (changes['keyword'].currentValue ?? '') as string;
      const immediate = changes['keyword'].firstChange && next.trim().length > 0;
      this.scheduleSearch(next, immediate ? 0 : 60);
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.clearSearchTimer();
  }

  private clearSearchTimer() {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }

  private scheduleSearch(rawKeyword: string, delayMs: number) {
    this.clearSearchTimer();
    const trimmed = (rawKeyword || '').trim();
    if (!trimmed) {
      this.searchSeq += 1;
      this.hitList = [];
      this.totalNotes = 0;
      this.totalMatches = 0;
      this.isSearching = false;
      this.searchPanelService.findKeywordMarkCount = 0;
      this.cdr.markForCheck();
      return;
    }

    if (delayMs <= 0) {
      void this.executeSearch(trimmed);
      return;
    }

    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.executeSearch(trimmed);
    }, delayMs);
  }

  private async executeSearch(trimmed: string) {
    const seq = ++this.searchSeq;
    this.isSearching = true;
    try {
      const res = await db.searchNotes(trimmed, 80);
      if (this.destroyed || seq !== this.searchSeq) {
        return;
      }
      const terms = Array.from(new Set(trimmed.toLowerCase().split(/\s+/).filter(Boolean)));
      this.totalNotes = res.totalNotes;
      this.totalMatches = res.totalMatches;
      this.searchPanelService.findKeywordMarkCount = res.totalMatches;
      this.hitList = res.hits.map((hit) => ({
        ...hit,
        titleSegments: buildHighlightSegments(hit.title || this.i18n.t('note.unnamed'), terms),
        snippetSegments: buildHighlightSegments(hit.snippet || '', terms),
      }));
    } catch {
      if (this.destroyed || seq !== this.searchSeq) {
        return;
      }
      this.hitList = [];
      this.totalNotes = 0;
      this.totalMatches = 0;
      this.searchPanelService.findKeywordMarkCount = 0;
    } finally {
      if (!this.destroyed && seq === this.searchSeq) {
        this.isSearching = false;
        this.cdr.markForCheck();
      }
    }
  }

  public trackByHitId(_index: number, item: SearchViewHit): number {
    return item.id;
  }

  selectedSearchItemHandle(hit: SearchViewHit) {
    this.listBarService.jumpNoteDetail(hit.id, true).then(() => {
      this.searchPanelService.isOpenSearchPanel = false;
      this.searchPanelService.searchMode = SEARCH_MODE.CONTENT;
      this.closePanelEvent.emit();
      this.searchPanelService.searchContentEvent.emit();
      this.noteService.updateNoteVisitDate(hit.id);
    });
  }
}
