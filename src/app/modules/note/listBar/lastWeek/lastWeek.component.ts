import {ThemeService} from '../../../../share/theme/theme.service';
import {Component, OnDestroy, OnInit} from '@angular/core';
import {db, NoteItem} from "../../../../share/services/db.service";
import {isAfter, isBefore, subDays} from 'date-fns';
import {ActivatedRoute, NavigationEnd, Route, Router} from "@angular/router";
import {Subscription} from "rxjs";
import {MenuDataItem} from "../../../../share/components/contextMenu/contextMenu.component";
import {NoteTabsService} from '../../tabs/note-tabs.service';
import {NoteService} from "../../note.service";
import {ListBarService} from "../listBar.service";
import {markStartup} from "../../../../share/utils/startup-trace";
import {I18nService} from "../../../../share/i18n";

interface LastWeekNodeItem extends NoteItem {
  count?: number;
}

@Component({
  selector: 'app-last-week',
  templateUrl: 'lastWeek.component.html',
  styleUrls: ['./lastWeek.component.scss']
})

export class LastWeekComponent implements OnInit, OnDestroy {

  public contextSelectedNoteItem: null | NoteItem = null;
  public lastWeekNoteList: LastWeekNodeItem[] = [];
  public openState = false;

  constructor(
    public readonly theme: ThemeService,
    public route: Router,
    public noteService: NoteService,
    public tabs: NoteTabsService,
    public listBarService: ListBarService,
    private i18n: I18nService,
  ) {
  }

  checkLastWeek(timestamp: number) {
    const now = new Date();
    const oneWeekAgo = subDays(now, 7);
    const dateToCheck = new Date(timestamp);
    return isAfter(dateToCheck, oneWeekAgo) && isBefore(dateToCheck, now);
  }

  async initData() {
    const startMs = performance.now();
    const usedCache = this.noteService.noteList.length > 0;
    markStartup('fe.last_week_start', {usedCache});
    const [noteList, visitsList] = await Promise.all([
      usedCache ? Promise.resolve(this.noteService.noteList) : db.getAllNoteSummaries(),
      db.getAll('note_visits'),
    ]);
    const noteByHash = new Map<string, NoteItem>();
    for (const item of noteList) {
      if (item.hash && !item.isDelete) {
        noteByHash.set(item.hash, item);
      }
    }
    const lastWeekNodeList: LastWeekNodeItem[] = [];
    visitsList.sort((aItem, bItem) => bItem.count - aItem.count);
    for (const visit of visitsList) {
      if (!visit.nodeHash || !visit.updateDate) {
        continue;
      }
      const findNote = noteByHash.get(visit.nodeHash);
      if (findNote && this.checkLastWeek(visit.updateDate)) {
        lastWeekNodeList.push({...findNote, count: visit.count});
        if (lastWeekNodeList.length >= 4) {
          break;
        }
      }
    }
    this.lastWeekNoteList = lastWeekNodeList;
    markStartup('fe.last_week_done', {
      usedCache,
      noteCount: noteList.length,
      visitCount: visitsList.length,
      durationMs: Math.round((performance.now() - startMs) * 100) / 100,
    });
  }

  get contextMenuConfig(): MenuDataItem[] {
    return [
      {
        label: this.i18n.t(this.tabs.atLimit ? 'note.tab.limit' : 'note.tab.openSplit'),
        iconName: 'layout',
        action: 'SPLIT_TAB',
        disabled: !this.tabs.canSplit(this.contextSelectedNoteItem?.id),
        handle: () => this.contextSelectedNoteItem && this.tabs.split(this.contextSelectedNoteItem),
      },
      {
        label: this.i18n.t('note.menu.findNote'),
        iconName: "reload",
        action: "FIND_NOTE",
        handle: async () => {
          if (this.contextSelectedNoteItem) {
            this.route.navigate(['/note', this.contextSelectedNoteItem.id], {
              queryParams: {
                isContentPreview: 1
              }
            }).then(() => {
              if (!this.contextSelectedNoteItem) {
                return;
              }
              this.listBarService.jumpNoteDetail(this.contextSelectedNoteItem.id!, true)
            })
          }
        }
      },
    ];
  }

  public routerEventSubRef?: Subscription;
  private lastNavUrl = '';

  ngOnInit() {
    this.lastNavUrl = this.route.url;
    this.routerEventSubRef = this.route.events.subscribe((event) => {
      if (event instanceof NavigationEnd && event.urlAfterRedirects !== this.lastNavUrl) {
        this.lastNavUrl = event.urlAfterRedirects;
        setTimeout(() => {
          this.initData();
        }, 100);
      }
    });
    this.initData();
  }

  ngOnDestroy() {
    this.routerEventSubRef?.unsubscribe();
  }

  onNotePointerDown(event: PointerEvent, note: NoteItem) {
    if (!note.id) return;
    this.tabs.beginDrag(event, {id: note.id, title: note.title || '', source: 'list'});
  }

  noteListItemContextMenuHandle(note: NoteItem) {
    setTimeout(() => {
      this.contextSelectedNoteItem = note;
    }, 60)
  }

  listMousemoveHandle($event: MouseEvent) {
    $event.stopPropagation();
    $event.preventDefault();
  }

  menuPanelCloseEventHandle() {

  }


}
