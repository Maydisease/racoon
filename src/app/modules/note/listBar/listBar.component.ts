import {ThemeService} from '../../../share/theme/theme.service';
import {ChangeDetectorRef, Component, ElementRef, HostListener, Injectable, OnDestroy, OnInit, QueryList, ViewChild, ViewChildren} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {DAILY_TAB_ID, NoteTabsService} from '../tabs/note-tabs.service';
import {NoteService} from "../note.service";
import {db, ImageConfigItem, NoteItem} from "../../../share/services/db.service";
import {MenuDataItem} from "../../../share/components/contextMenu/contextMenu.component";
import {LIST_BAR_STATUS, LIST_DATA_TYPE, ListBarService} from "./listBar.service";
import {ActivatedRoute, Router} from "@angular/router";
import {dialog} from "@tauri-apps/api";
import {v4} from 'uuid';
import {HashUtil} from "../../../share/utils/hash.util";
import {AsyncNoteToMainThreadService} from "../../../share/services/asyncNoteToMainThread.service";
import {Subscription} from "rxjs";
import {AppService} from "../../../app.service";
import {hasBlockingOverlay, isEditableKeyboardEvent} from "../../../share/utils/keyboard.util";
import {NoteAuditService} from "../audit/note-audit.service";
import {NoteIndexCollabService} from "../shared/note-index-collab.service";
import {SidebarLayoutService} from "../../../share/services/sidebar-layout.service";
import {MarkdownService} from "../../../share/services/markdown.service";
import {advanceOfflineNoteYjsState} from "../../../share/services/collab";
import {
  findBestOriginalMatch,
  isConflictCopyTitle,
  stripConflictCopySuffix,
} from "../../../share/utils/conflict-diff.util";
import {ConflictMergeResolvePayload} from "../conflictMerge/note-conflict-merge.component";
import {AiGateService} from "../../../share/services/ai-gate.service";
import {I18nService} from "../../../share/i18n";

interface TabListItem {
  label: string;
  value: LIST_DATA_TYPE;
  showCount: boolean;
  handle: (type: LIST_DATA_TYPE) => void
}

// 两个列表共用一个场景。只在切换主题时更新采样面，切换笔记无需重新取色。
@Injectable()
class NoteSelectionGlassScene extends LiquidGlassScene {
  constructor(themes: ThemeService) {
    super();
    this.set({blur: 64, bend: 120, tint: 0, width: 2, angle: 323});
    themes.theme$.pipe(takeUntilDestroyed()).subscribe(theme => {
      const dark = theme.scheme === 'dark';
      this.color(dark ? theme.glassSurfaceColor ?? theme.windowBg : '#ffffff');
      this.set({rim: dark ? 46 : 200});
    });
    this.setRenderer('webgl');
  }
}

@Component({
  selector: 'list-bar',
  providers: [{provide: LiquidGlassScene, useClass: NoteSelectionGlassScene}],
  templateUrl: 'listBar.component.html',
  styleUrls: ['./listBar.component.scss']
})

export class ListBarComponent implements OnInit, OnDestroy {

  @ViewChild('addNameWrapInputRef') addNameWrapInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('listCtxTrigger') listCtxTrigger?: CdkContextMenuTrigger;
  @ViewChild('noteListWrap') noteListWrap?: ElementRef<HTMLElement>;
  @ViewChildren('noteItemRef') noteItemRef?: QueryList<ElementRef>;

  public readonly DAILY_TAB_ID = DAILY_TAB_ID;
  public locatedNoteId: number | null = null;
  public dailyContextMenuOpen = false;
  private locateRafId = 0;
  private locatePulseTimer: any = null;

  private initialRenderLimit = 24;
  private fullListExpanded = false;
  private expandTimer: any = null;
  private cachedSourceList: NoteItem[] | null = null;
  private cachedInitialSlice: NoteItem[] = [];

  get visibleNoteList(): NoteItem[] {
    const list = this.noteService.noteList;
    if (this.fullListExpanded || list.length <= this.initialRenderLimit) {
      return list;
    }
    if (this.cachedSourceList !== list) {
      this.cachedSourceList = list;
      this.cachedInitialSlice = list.slice(0, this.initialRenderLimit);
    }
    return this.cachedInitialSlice;
  }

  public contextSelectedNoteItem: NoteItem | null = null;
  public addNameMode = false;
  public renameTempNoteId: null | number = null;
  public renameTempNoteTitle: null | string = null;
  public titleModifyHash: null | string = null;

  public readonly isConflictCopyTitle = isConflictCopyTitle;
  private lastTrashBadgeText = '1';

  get isTrashTab(): boolean {
    return this.listBarService.activeTab === LIST_DATA_TYPE.DEL;
  }

  get trashCount(): number {
    return this.listBarService.getDataTypeCount(LIST_DATA_TYPE.DEL);
  }

  get trashBadgeText(): string {
    const count = this.trashCount;
    if (count > 0) {
      this.lastTrashBadgeText = count > 99 ? '99+' : String(count);
    }
    return this.lastTrashBadgeText;
  }

  get headerActionMode(): 'add' | 'dedup' | 'none' {
    if (!this.isTrashTab) {
      return 'add';
    }
    return this.trashCount > 1 ? 'dedup' : 'none';
  }
  public noteConflictModalOpen = false;
  public noteConflictLoading = false;
  public noteConflictResolving = false;
  public noteConflictError = '';
  public noteConflictCopy: NoteItem | null = null;
  public noteConflictOrig: NoteItem | null = null;
  public noteConflictCandidates: NoteItem[] = [];
  private noteConflictReqSeq = 0;

  onDrawerMouseEnter() {
    if (this.noteService.isZenMode) {
      this.noteService.openZenDrawerPeek();
    }
  }

  onDrawerMouseLeave() {
    if (this.noteService.isZenMode && !this.addNameMode && !this.contextSelectedNoteItem && !this.dailyContextMenuOpen && !this.noteConflictModalOpen) {
      this.noteService.scheduleCloseZenDrawerPeek(220);
    }
  }

  public tabsList = [
    {
      label: "Note",
      value: LIST_DATA_TYPE.ALL,
      showCount: false,
      handle: () => {
        this.listBarService.getNoteList();
        this.router.navigate(['/note'])
      }
    },
    {
      label: "Trash",
      value: LIST_DATA_TYPE.DEL,
      showCount: true,
      handle: (value: LIST_DATA_TYPE) => {
        this.listBarService.getNoteList();
        this.router.navigate(['/note'])
      }
    },
  ]

  get dailyContextMenuConfig(): MenuDataItem[] {
    if (this.tabs.panes.length > 1 && this.tabs.isInPanes(DAILY_TAB_ID)) {
      return [
        {
          label: this.i18n.t('note.menu.locateDailyPane'),
          iconName: 'edit-tool-max-screen',
          action: 'LOCATE_DAILY_SPLIT',
          handle: () => this.tabs.locateSplitPane(DAILY_TAB_ID),
        },
        {
          label: this.i18n.t('note.tab.closePane'),
          iconName: 'close',
          action: 'CLOSE_DAILY_SPLIT',
          handle: () => {
            const dailyPane = this.tabs.panes.find((p) => p.tab.daily);
            if (dailyPane) {
              this.tabs.close(dailyPane.tab);
            }
          },
        },
      ];
    }
    return [
      {
        label: this.i18n.t(this.tabs.atLimit ? 'note.tab.limit' : 'note.tab.openSplit'),
        iconName: 'layout',
        action: 'SPLIT_DAILY',
        disabled: !this.tabs.canSplit(DAILY_TAB_ID),
        handle: () => this.tabs.split(
          {id: DAILY_TAB_ID, title: this.i18n.t('note.sidebar.dailyLink')},
          'right',
          undefined,
          'list',
        ),
      },
    ];
  }

  get noteListContextMenuConfig(): MenuDataItem[] {
    return [
      {
        label: this.i18n.t('note.tab.open'),
        iconName: 'plus',
        action: 'OPEN_TAB',
        handle: () => this.contextSelectedNoteItem && this.tabs.open(this.contextSelectedNoteItem),
      },
      {
        label: this.i18n.t(this.tabs.atLimit ? 'note.tab.limit' : 'note.tab.openSplit'),
        iconName: 'layout',
        action: 'SPLIT_TAB',
        disabled: !this.tabs.canSplit(this.contextSelectedNoteItem?.id),
        handle: () => this.contextSelectedNoteItem && this.tabs.split(this.contextSelectedNoteItem),
      },
      {
        divider: true,
        label: this.i18n.t('note.menu.moveToTrash'),
        iconName: "delete",
        action: "DELETE_NOTE",
        handle: async () => {
          if (!this.contextSelectedNoteItem?.id) return;
          await this.moveNoteToTrash(this.contextSelectedNoteItem.id);
        }
      },
      {
        label: this.i18n.t('note.menu.editTitle'),
        iconName: "edit-1",
        action: "EDIT_TITLE",
        handle: async () => {
          this.openRenameTempState();
        }
      },
    ];
  }

  get deleteNoteListContextMenuConfig(): MenuDataItem[] {
    return [
      {
        label: this.i18n.t('note.menu.restore'),
        iconName: "reload",
        action: "RESTORE_NOTE",
        handle: async () => {
          const noteId = this.contextSelectedNoteItem!.id!;
          const restoredNote = await db.get('note', noteId);
          await db.update('note', noteId, {
            isDelete: false,
          });
          if (restoredNote) {
            void this.noteAuditService.recordNoteFeedback(restoredNote, 'restored');
            this.noteIndexCollab.publishRestore({ ...restoredNote, isDelete: false, updateDate: Date.now() });
          }
          this.listBarService.getNoteList();
        }
      },
      {
        label: this.i18n.t('note.menu.deletePerm'),
        iconName: "delete",
        action: "DELETE_NOTE",
        handle: async () => {
          if (!this.contextSelectedNoteItem?.id) return;
          await this.permanentlyDeleteNote(this.contextSelectedNoteItem.id);
        }
      },
    ];
  }

  private async moveNoteToTrash(noteId: number) {
    const targetNote = await db.get('note', noteId);
    if (targetNote) {
      void this.noteAuditService.recordNoteFeedback(targetNote, 'deleted');
      if (targetNote.hash) {
        this.noteIndexCollab.publishTrash(targetNote.hash, targetNote.title);
      }
    }
    this.noteService.deleteNoteItemEvent.emit(noteId);
    await db.delete('note', noteId);
    this.appService.unreadEvent.emit();
    await this.listBarService.getNoteList();
  }

  private async permanentlyDeleteNote(noteId: number) {
    const confirm = await dialog.confirm(
      this.i18n.t('note.confirm.deletePermMsg'),
      this.i18n.t('note.confirm.tipsTitle'),
    );
    if (!confirm) {
      return;
    }
    const noteItem = this.noteService.noteList.find((item) => item.id === noteId);
    await db.delete('note', noteId, true);
    if (noteItem) {
      this.asyncNoteToMainThreadService.delete(noteItem.hash!);
      if (noteItem.hash) {
        this.noteIndexCollab.publishPurge(noteItem.hash);
      }
    }
    // 删掉node的浏览记录
    await this.noteService.deleteNodeVisitByNoteId(noteId);
    const imageConfigList = await db.getAll('image_config');
    for (let i = 0; i < imageConfigList.length; i++) {
      const item = imageConfigList[i];
      if (item.noteId === noteId && item.id) {
        await db.delete('image_config', item.id, true);
      }
    }

    this.noteService.deleteNoteItemEvent.emit(noteId);
    this.appService.unreadEvent.emit();
    await this.listBarService.getNoteList();
  }

  onNoteItemKeyDown(event: KeyboardEvent, item: NoteItem) {
    if (event.key !== 'Backspace' && event.key !== 'Delete') {
      return;
    }
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.repeat ||
      this.addNameMode ||
      this.noteConflictModalOpen ||
      isEditableKeyboardEvent(event) ||
      hasBlockingOverlay()
    ) {
      return;
    }
    if (!item.id) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (this.listBarService.activeTab === LIST_DATA_TYPE.DEL) {
      void this.permanentlyDeleteNote(item.id);
    } else {
      void this.moveNoteToTrash(item.id);
    }
  }

  get noteItemContextMenus() {
    return this.listBarService.activeTab === LIST_DATA_TYPE.DEL ? this.deleteNoteListContextMenuConfig : this.noteListContextMenuConfig
  }

  get isAuditRoute(): boolean {
    return this.router.url.startsWith('/note/audit');
  }

  public auditScanning = false;
  public auditScanDone = 0;
  public auditScanTotal = 0;
  public auditCurrentTitle = '';
  public auditCleanupCount = 0;
  public auditReviewCount = 0;
  public auditProtectedCount = 0;
  public auditScannedCount = 0;
  public auditUnscannedCount = 0;
  public auditTotalCount = 0;
  public auditWorkerRunning = false;
  public auditWorkerTask = '';
  public auditDockHovered = false;
  private auditDockLeaveTimer: any = null;
  private lastNonAuditUrl: string | null = null;
  private suppressAuditHoverUntil = 0;
  private auditExitWaitTileLeave = false;

  get auditDockExpanded(): boolean {
    return this.isAuditRoute || this.auditDockHovered;
  }

  onAuditTileEnter() {
    if (Date.now() < this.suppressAuditHoverUntil) {
      this.auditExitWaitTileLeave = true;
      return;
    }
    if (this.auditExitWaitTileLeave) {
      return;
    }
    this.onAuditDockEnter();
  }

  onAuditTileLeave() {
    this.auditExitWaitTileLeave = false;
    this.onAuditDockLeave();
  }

  onAuditCardEnter() {
    if (Date.now() < this.suppressAuditHoverUntil || this.auditExitWaitTileLeave) {
      return;
    }
    this.onAuditDockEnter();
  }

  onAuditDockEnter() {
    if (this.locateRafId) {
      cancelAnimationFrame(this.locateRafId);
      this.locateRafId = 0;
    }
    if (this.locatePulseTimer) {
      clearTimeout(this.locatePulseTimer);
      this.locatePulseTimer = null;
    }
    if (this.auditDockLeaveTimer) {
      clearTimeout(this.auditDockLeaveTimer);
      this.auditDockLeaveTimer = null;
    }
    if (!this.auditDockHovered) {
      this.auditDockHovered = true;
      this.cdr.markForCheck();
    }
  }

  onAuditDockLeave() {
    if (this.locateRafId) {
      cancelAnimationFrame(this.locateRafId);
      this.locateRafId = 0;
    }
    if (this.locatePulseTimer) {
      clearTimeout(this.locatePulseTimer);
      this.locatePulseTimer = null;
    }
    if (this.auditDockLeaveTimer) {
      clearTimeout(this.auditDockLeaveTimer);
      this.auditDockLeaveTimer = null;
    }
    if (this.isAuditRoute) {
      this.auditDockHovered = false;
      return;
    }
    this.auditDockLeaveTimer = setTimeout(() => {
      this.auditDockLeaveTimer = null;
      if (!this.isAuditRoute && this.auditDockHovered) {
        this.auditDockHovered = false;
        this.cdr.markForCheck();
      }
    }, 130);
  }

  get auditScanPercent(): number {
    if (this.auditScanTotal <= 0) return 0;
    return Math.min(100, Math.round((this.auditScanDone / this.auditScanTotal) * 100));
  }

  get auditDisplayPercent(): number {
    if (this.auditScanning) {
      return this.auditScanPercent;
    }
    if (this.auditTotalCount <= 0) return 0;
    return Math.min(100, Math.round((this.auditScannedCount / this.auditTotalCount) * 100));
  }

  async openAuditTab() {
    if (this.isAuditRoute) {
      if (this.locateRafId) {
      cancelAnimationFrame(this.locateRafId);
      this.locateRafId = 0;
    }
    if (this.locatePulseTimer) {
      clearTimeout(this.locatePulseTimer);
      this.locatePulseTimer = null;
    }
    if (this.auditDockLeaveTimer) {
        clearTimeout(this.auditDockLeaveTimer);
        this.auditDockLeaveTimer = null;
      }
      this.auditDockHovered = false;
      this.suppressAuditHoverUntil = Date.now() + 380;
      this.auditExitWaitTileLeave = false;
      this.cdr.markForCheck();
      const targetUrl =
        this.lastNonAuditUrl &&
        this.lastNonAuditUrl.startsWith('/note') &&
        !this.lastNonAuditUrl.startsWith('/note/audit')
          ? this.lastNonAuditUrl
          : null;
      if (targetUrl) {
        void this.router.navigateByUrl(targetUrl);
      } else {
        void this.router.navigate(['/note']);
      }
      return;
    }
    const ok = await this.aiGate.ensureEnabled(this.i18n.t('note.auditDock.gateFeature'));
    if (!ok) {
      return;
    }
    if (this.router.url.startsWith('/note') && !this.router.url.startsWith('/note/audit')) {
      this.lastNonAuditUrl = this.router.url;
    }
    void this.router.navigate(['/note/audit']);
  }

  async quickStartAuditScan(event: MouseEvent) {
    event.stopPropagation();
    const ok = await this.aiGate.ensureEnabled(this.i18n.t('note.auditDock.gateFeature'));
    if (!ok) {
      return;
    }
    void this.noteAuditService.startScan({force: false});
  }

  stopAuditScan(event: MouseEvent) {
    event.stopPropagation();
    void this.noteAuditService.cancelScan();
  }

  changeTabTypeHandle(item: TabListItem) {

    if (!this.isAuditRoute && this.listBarService.activeTab === item.value) {
      return;
    }

    this.listBarService.activeTab = item.value;
    item.handle(item.value);
  }

  openRenameTempState(id = this.contextSelectedNoteItem!.id!, title = this.contextSelectedNoteItem!.title!) {
    this.renameTempNoteId = id;
    this.renameTempNoteTitle = title;
    this.addNameMode = true;
    const element = this.addNameWrapInputRef?.nativeElement as HTMLInputElement;
    element.value = title;
    this.titleModifyHash = title;
    element.focus();
  }


  public readonly initialSidebarWidth: string;

  constructor(
    public readonly theme: ThemeService,
    public router: Router,
    public appService: AppService,
    public activeRoute: ActivatedRoute,
    public noteService: NoteService,
    public tabs: NoteTabsService,
    public listBarService: ListBarService,
    public asyncNoteToMainThreadService: AsyncNoteToMainThreadService,
    private noteAuditService: NoteAuditService,
    private aiGate: AiGateService,
    private noteIndexCollab: NoteIndexCollabService,
    private markdownService: MarkdownService,
    private cdr: ChangeDetectorRef,
    public sidebarLayout: SidebarLayoutService,
    private i18n: I18nService,
  ) {
    this.initialSidebarWidth = `${this.sidebarLayout.getWidth('note')}px`;
  }

  addNameSubmitHandle() {
    if (!this.addNameWrapInputRef) {
      return;
    }
    this.addNameWrapInputRef.nativeElement.blur();
  }

  public addNoteHandle() {

    if (this.listBarService.activeTab === LIST_DATA_TYPE.DEL) {
      this.changeTabTypeHandle(this.tabsList[0]);
    }

    this.renameTempNoteId = null;
    this.renameTempNoteTitle = null;
    this.addNameWrapInputRef!.nativeElement.value = '';

    if (this.addNameMode) {
      this.addNameMode = false;
      return;
    } else {
      this.addNameMode = true;
    }

    if (this.addNameWrapInputRef) {
      setTimeout(() => {
        this.addNameWrapInputRef!.nativeElement.focus();
      }, 100)
    }

  }

  addNameUpdateHandle($event: Event) {

    if (!this.addNameWrapInputRef) {
      return;
    }

    const value = this.addNameWrapInputRef.nativeElement.value;
    this.addNameMode = false;
    this.contextSelectedNoteItem = null;

    if (value && value.length > 0) {
      const time = new Date().getTime();
      db.createTable(() => {

        // 编辑模式
        if (this.renameTempNoteId) {

          // 未做任何修改时，跳出
          if (this.titleModifyHash === value) {
            return;
          }

          const renamedId = this.renameTempNoteId;
          db.update('note', renamedId, {
            title: value,
            updateDate: time,
          }).then(async (response) => {
            this.noteService.noteTitleUpdatedEvent.emit({id: renamedId, title: value, updateDate: time});
            const noteList = await this.listBarService.getNoteList();
            const noteItem = noteList.noteList.find((item) => item.id === (response as NoteItem).id);
            if (noteItem) {
              this.asyncNoteToMainThreadService.update(noteItem);
              this.noteIndexCollab.publishUpsert(noteItem, false);
            }
            this.addNameWrapInputRef!.nativeElement.value = '';
            this.renameTempNoteId = null;
            this.renameTempNoteTitle = null;
          })
          return;
        }

        // 添加模式
        db.add('note', {
          title: value,
          content: '',
          createDate: time,
          updateDate: time,
          contentHash: '',
          hash: HashUtil.create(),
          // hash: UUID(),
        }, async (response) => {
          this.asyncNoteToMainThreadService.add(response);
          if (response) {
            this.noteIndexCollab.publishUpsert(response, true);
          }
          const {firstNoteItem} = await this.listBarService.getNoteList();
          this.addNameWrapInputRef!.nativeElement.value = '';
          if (firstNoteItem && firstNoteItem.id) {
            this.router.navigate(['/note', firstNoteItem.id], {
              state: {
                isContentEdit: true
              },
              queryParams: {
                isContentPreview: 1
              }
            })
          }
        });
      })
    } else {
      this.renameTempNoteId = null;
      this.renameTempNoteTitle = null;
    }

  }


  nodeListChangeEventSubscribe: Subscription | undefined;
  private auditSubs = new Subscription();
  private auditInitTimer: any = null;

  ngOnInit() {
    db.createTable(async () => {
      await this.listBarService.getNoteList();
      if (!this.fullListExpanded && this.noteService.noteList.length > this.initialRenderLimit) {
        this.expandTimer = setTimeout(() => {
          this.fullListExpanded = true;
          this.cdr.markForCheck();
        }, 48);
      }
    });
    this.nodeListChangeEventSubscribe = this.noteService.nodeListChangeEvent.subscribe(() => {
      this.fullListExpanded = true;
      this.listBarService.getNoteList();
    });
    this.auditSubs.add(
      this.noteAuditService.scanning$.subscribe((s) => {
        this.auditScanning = s;
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.noteAuditService.scanProgress$.subscribe((p) => {
        this.auditScanDone = p?.done || 0;
        this.auditScanTotal = p?.total || 0;
        this.auditCurrentTitle = p?.currentTitle || '';
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.noteAuditService.entries$.subscribe((list) => {
        let cleanup = 0;
        let review = 0;
        let prot = 0;
        let unscanned = 0;
        for (const e of list) {
          if (e.tier === 'cleanup') cleanup++;
          else if (e.tier === 'review') review++;
          else if (e.tier === 'protected') prot++;
          else if (e.tier === 'unscanned') unscanned++;
        }
        this.auditTotalCount = list.length;
        this.auditCleanupCount = cleanup;
        this.auditReviewCount = review;
        this.auditProtectedCount = prot;
        this.auditUnscannedCount = unscanned;
        this.auditScannedCount = Math.max(0, list.length - unscanned);
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.noteAuditService.workerStatus$.subscribe((st) => {
        this.auditWorkerRunning = !!st?.running;
        this.auditWorkerTask = st?.currentTask || '';
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.noteService.requestOpenConflictMergeEvent.subscribe((note) => {
        if (note?.id) {
          void this.openNoteConflictDiff(note);
        }
      })
    );
    this.sidebarLayout.setModuleAvailable('note', !this.noteService.isZenMode);
    this.auditSubs.add(
      this.noteService.zenModeChangeEvent.subscribe((zen) => {
        this.sidebarLayout.setModuleAvailable('note', !zen);
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.sidebarLayout.collapsed$.subscribe(() => {
        this.cdr.markForCheck();
      })
    );
    this.auditSubs.add(
      this.tabs.revealSidebar.subscribe(({id, pulse}) => {
        this.scrollNoteIntoView(id, pulse);
      })
    );
    this.auditSubs.add(
      this.listBarService.goToNoteItemEvent.subscribe((id) => {
        if (id) this.scrollNoteIntoView(id, true);
      })
    );
    this.auditInitTimer = setTimeout(() => {
      void this.noteAuditService.ensureInitialized();
    }, 650);
  }

  ngOnDestroy() {
    if (this.expandTimer) {
      clearTimeout(this.expandTimer);
      this.expandTimer = null;
    }
    if (this.auditInitTimer) {
      clearTimeout(this.auditInitTimer);
      this.auditInitTimer = null;
    }
    if (this.locateRafId) {
      cancelAnimationFrame(this.locateRafId);
      this.locateRafId = 0;
    }
    if (this.locatePulseTimer) {
      clearTimeout(this.locatePulseTimer);
      this.locatePulseTimer = null;
    }
    if (this.auditDockLeaveTimer) {
      clearTimeout(this.auditDockLeaveTimer);
      this.auditDockLeaveTimer = null;
    }
    this.sidebarLayout.setModuleAvailable('note', false);
    this.auditSubs.unsubscribe();
    this.nodeListChangeEventSubscribe?.unsubscribe();
  }

  menuPanelCloseEventHandle() {
    setTimeout(() => {
      if (!this.addNameMode) {
        this.contextSelectedNoteItem = null;
      }
    }, 0)
  }

  noteListItemContextMenuHandle(item: NoteItem, event: MouseEvent) {
    this.contextSelectedNoteItem = item;
    this.cdr.detectChanges();
    this.listCtxTrigger?._openOnContextMenu(event);
  }

  getCurrentTime() {
    return Date.now()
  }

  trackByNoteId(_index: number, item: NoteItem) {
    return item.id;
  }

  onDailyLinkPointerDown(event: PointerEvent) {
    if (this.listBarService.activeTab === LIST_DATA_TYPE.DEL || this.addNameMode) {
      return;
    }
    this.tabs.beginDrag(event, {
      id: DAILY_TAB_ID,
      title: this.i18n.t('note.sidebar.dailyLink'),
      source: 'list',
    });
  }

  onDailyLinkClick(event: MouseEvent) {
    if (event.shiftKey && this.tabs.canSplit(DAILY_TAB_ID)) {
      event.preventDefault();
      event.stopPropagation();
      this.tabs.split(
        {id: DAILY_TAB_ID, title: this.i18n.t('note.sidebar.dailyLink')},
        'right',
        undefined,
        'list',
      );
    }
  }

  onNoteItemPointerDown(event: PointerEvent, item: NoteItem) {
    if (!item.id || this.listBarService.activeTab === LIST_DATA_TYPE.DEL || this.addNameMode) {
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('.conflict-diff-pill')) {
      return;
    }
    this.tabs.beginDrag(event, {id: item.id, title: item.title || '', source: 'list'});
  }

  private scrollNoteIntoView(noteId: number, pulse = true) {
    if (!noteId || this.listBarService.activeTab === LIST_DATA_TYPE.DEL) return;
    if (!this.fullListExpanded) {
      this.fullListExpanded = true;
      this.cdr.detectChanges();
    }
    if (this.locateRafId) {
      cancelAnimationFrame(this.locateRafId);
      this.locateRafId = 0;
    }
    this.locateRafId = requestAnimationFrame(() => {
      this.locateRafId = 0;
      const wrap = this.noteListWrap?.nativeElement;
      const el = document.getElementById('listBarDateItemId_' + noteId);
      if (!wrap || !el) return;
      const wrapRect = wrap.getBoundingClientRect();
      const itemRect = el.getBoundingClientRect();
      const visibleTop = wrapRect.top + 38;
      const visibleBottom = wrapRect.bottom - 12;
      if (itemRect.top < visibleTop || itemRect.bottom > visibleBottom) {
        const delta = itemRect.top - (wrapRect.top + Math.max(46, wrapRect.height * 0.34));
        const nextTop = Math.max(0, wrap.scrollTop + delta);
        const behavior: ScrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
        wrap.scrollTo({top: nextTop, behavior});
      }
      if (pulse) {
        if (this.locatePulseTimer) {
          clearTimeout(this.locatePulseTimer);
          this.locatePulseTimer = null;
        }
        this.locatedNoteId = null;
        this.cdr.detectChanges();
        this.locateRafId = requestAnimationFrame(() => {
          this.locateRafId = 0;
          this.locatedNoteId = noteId;
          this.cdr.markForCheck();
          this.locatePulseTimer = setTimeout(() => {
            this.locatedNoteId = null;
            this.locatePulseTimer = null;
            this.cdr.markForCheck();
          }, 560);
        });
      }
    });
  }

  noteItemClickHandle(item: NoteItem, event: MouseEvent) {
    this.auditDockHovered = false;
    this.tabs.openFromList(item, event);
  }

  async cleanTrashHandle() {
    let getNoteList = await this.listBarService.getNoteList();
    const deleteList = getNoteList.noteList.filter((note) => {
      return note.isDelete
    });

    const deleteNotePromiseTask: Promise<unknown>[] = [];

    deleteList.forEach((note) => {
      if (note.id) {
        if (note.hash) {
          this.noteIndexCollab.publishPurge(note.hash);
          this.asyncNoteToMainThreadService.delete(note.hash);
        }
        deleteNotePromiseTask.push(db.delete('note', note.id, true));
      }
    });

    Promise.all(deleteNotePromiseTask).then(() => {
      deleteList.forEach((note) => {
        if (note.id) {
          this.noteService.deleteNoteItemEvent.emit(note.id);
        }
      });
      this.appService.unreadEvent.emit();
      this.listBarService.getNoteList();
    })
  }

  async dedupTrashHandle() {
    const res = await db.dedupTrashNotes();
    if (!res || res.removedCount <= 0) {
      return;
    }
    for (const hash of res.removedHashes) {
      this.noteIndexCollab.publishPurge(hash);
      this.asyncNoteToMainThreadService.delete(hash);
    }
    for (const id of res.removedIds) {
      this.noteService.deleteNoteItemEvent.emit(id);
    }
    this.appService.unreadEvent.emit();
    await this.listBarService.getNoteList();
  }

  public async openNoteConflictDiff(note: NoteItem) {
    if (!note?.id) return;
    const seq = ++this.noteConflictReqSeq;
    this.noteConflictModalOpen = true;
    this.noteConflictLoading = true;
    this.noteConflictResolving = false;
    this.noteConflictError = '';
    this.noteConflictCopy = note;
    this.noteConflictOrig = null;
    this.noteConflictCandidates = [];
    this.cdr.markForCheck();

    try {
      const [loadedCopy, allSummaries] = await Promise.all([
        db.get('note', note.id),
        db.getAllNoteSummaries(),
      ]);
      const fullCopy = loadedCopy || note;
      const nonDeleted = allSummaries.filter((n) => !n.isDelete);
      const baseTitle = stripConflictCopySuffix(fullCopy.title || '').toLowerCase();

      const candidates = nonDeleted
        .filter((n) => n.id !== fullCopy.id && !isConflictCopyTitle(n.title))
        .sort((a, b) => {
          const aMatch = String(a.title || '').trim().toLowerCase() === baseTitle ? 1 : 0;
          const bMatch = String(b.title || '').trim().toLowerCase() === baseTitle ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
          return (b.updateDate || b.createDate || 0) - (a.updateDate || a.createDate || 0);
        });

      const matchedOrigSummary = findBestOriginalMatch(fullCopy, nonDeleted, {
        getTitle: (n) => n.title,
        getId: (n) => n.id,
        getUpdatedAt: (n) => n.updateDate || n.createDate || 0,
        allowPrefixFallback: false,
      });

      let fullOrig: NoteItem | null = null;
      if (matchedOrigSummary?.id) {
        fullOrig = (await db.get('note', matchedOrigSummary.id)) || matchedOrigSummary;
      }

      if (seq !== this.noteConflictReqSeq || !this.noteConflictModalOpen) {
        return;
      }

      this.noteConflictCopy = fullCopy;
      this.noteConflictOrig = fullOrig;
      this.noteConflictCandidates = candidates;
    } catch (err: any) {
      if (seq !== this.noteConflictReqSeq || !this.noteConflictModalOpen) {
        return;
      }
      this.noteConflictError = err?.message || this.i18n.t('note.conflict.loadErr');
    } finally {
      if (seq === this.noteConflictReqSeq) {
        this.noteConflictLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public async onSelectConflictOriginal(origId: number) {
    if (!origId || !this.noteConflictModalOpen) return;
    const seq = ++this.noteConflictReqSeq;
    this.noteConflictLoading = true;
    this.noteConflictError = '';
    this.cdr.markForCheck();
    try {
      const fullOrig = await db.get('note', origId);
      if (seq !== this.noteConflictReqSeq || !this.noteConflictModalOpen) {
        return;
      }
      if (fullOrig) {
        this.noteConflictOrig = fullOrig;
      }
    } catch (err: any) {
      if (seq === this.noteConflictReqSeq) {
        this.noteConflictError = err?.message || this.i18n.t('note.conflict.switchOrigErr');
      }
    } finally {
      if (seq === this.noteConflictReqSeq) {
        this.noteConflictLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public closeNoteConflictDiff() {
    if (this.noteConflictResolving) return;
    this.noteConflictReqSeq++;
    this.noteConflictModalOpen = false;
    this.noteConflictLoading = false;
    this.noteConflictError = '';
    this.noteConflictCopy = null;
    this.noteConflictOrig = null;
    this.noteConflictCandidates = [];
    this.cdr.markForCheck();
  }

  public async onResolveConflictMerge(req: ConflictMergeResolvePayload) {
    if (this.noteConflictResolving || !req?.copyNote?.id) {
      return;
    }
    const copyNote = req.copyNote;
    const origNote = req.targetOrig;

    this.noteConflictResolving = true;
    this.noteConflictError = '';
    this.cdr.markForCheck();

    try {
      const now = Date.now();
      if (req.action === 'promote_copy') {
        const cleanTitle = stripConflictCopySuffix(copyNote.title || '') || this.i18n.t('note.unnamed');
        const content = copyNote.content || '';
        const yjsStateB64 = advanceOfflineNoteYjsState(
          copyNote.yjsStateB64,
          copyNote.title || '',
          content,
          cleanTitle,
          content,
        );
        const payload: Partial<NoteItem> = {
          title: cleanTitle,
          updateDate: now,
          yjsStateB64,
        };
        if (!copyNote.hash || !copyNote.hash.trim()) {
          payload.hash = HashUtil.create();
        }
        await db.update('note', copyNote.id!, payload);
        const updatedCopy: NoteItem = {
          ...copyNote,
          ...payload,
          title: cleanTitle,
        };
        this.asyncNoteToMainThreadService.update(updatedCopy);
        await this.noteService.setByIdNoteItem(copyNote.id!, payload);
        this.noteService.noteTitleUpdatedEvent.emit({
          id: copyNote.id!,
          title: cleanTitle,
          updateDate: now,
        });
        this.noteIndexCollab.publishUpsert(updatedCopy, true);

        this.noteConflictModalOpen = false;
        this.noteConflictCopy = null;
        this.noteConflictOrig = null;
        this.noteConflictCandidates = [];
        return;
      }

      if (req.action === 'apply_merge' && origNote?.id) {
        const content = req.mergedContent ?? '';
        const {desc, thumbHash} = await this.markdownService.getInfo(content);
        const curTitle = origNote.title || '';
        const prevContent = origNote.content || '';
        const yjsStateB64 = advanceOfflineNoteYjsState(
          origNote.yjsStateB64,
          curTitle,
          prevContent,
          curTitle,
          content,
        );

        const payload: Partial<NoteItem> = {
          content,
          contentHash: HashUtil.get(content),
          desc: desc || '',
          thumbHash: thumbHash || '',
          updateDate: now,
          yjsStateB64,
        };
        if (!origNote.hash || !origNote.hash.trim()) {
          payload.hash = HashUtil.create();
        }

        await db.update('note', origNote.id, payload);
        const updatedOrig: NoteItem = {
          ...origNote,
          ...payload,
          content,
        };
        this.asyncNoteToMainThreadService.update(updatedOrig);
        await this.noteService.setByIdNoteItem(origNote.id, payload);
        this.noteIndexCollab.publishUpsert(updatedOrig, true);
      }

      await this.moveNoteToTrash(copyNote.id!);

      this.noteConflictModalOpen = false;
      this.noteConflictCopy = null;
      this.noteConflictOrig = null;
      this.noteConflictCandidates = [];

      if (req.action === 'apply_merge' && origNote?.id) {
        const currentPath = this.router.url.split('?')[0];
        if (currentPath === `/note/${origNote.id}`) {
          await this.router.navigate(['/note'], {skipLocationChange: true});
        }
        await this.router.navigate(['/note', origNote.id], {
          queryParams: {isContentPreview: 1},
        });
      }
    } catch (err: any) {
      this.noteConflictError = err?.message || this.i18n.t('note.conflict.resolveErr');
    } finally {
      this.noteConflictResolving = false;
      this.cdr.markForCheck();
    }
  }

  protected readonly LIST_BAR_STATUS = LIST_BAR_STATUS;
  protected readonly LIST_DATA_TYPE = LIST_DATA_TYPE;
}
