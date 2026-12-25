import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {CONTENT_MODE, NoteService} from "./note.service";
import {Router} from "@angular/router";
import {SEARCH_MODE, SearchPanelService} from "./searchPanel/searchPanel.service";
import {ImagePanelMangeService} from "./imagePanelManage/imagePanelMange.service";
import {SHORTCUT_KEY, WindowShortcutService} from "../../share/services/windowShortcut.service";
import {ListBarComponent} from "./listBar/listBar.component";
import {NoteFloatingDockComponent} from "./floatingDock/floatingDock.component";
import {debounceTime, Subscription} from "rxjs";
import {RouteGuardService} from "../../share/services/routeGuard.service";
import {AppService, MODULE_BAR_STATUS} from "../../app.service";
import {LIST_BAR_STATUS, LIST_DATA_TYPE, ListBarService} from "./listBar/listBar.service";
import {FormControl, FormGroup, NonNullableFormBuilder, Validators} from "@angular/forms";
import {markStartup} from "../../share/utils/startup-trace";
import {NoteTabsService} from './tabs/note-tabs.service';
import {NoteIndexCollabService} from "./shared/note-index-collab.service";

@Component({
  selector: 'note',
  providers: [NoteTabsService],
  templateUrl: 'note.component.html',
  styleUrls: ['./note.component.scss'],
})

export class NoteComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild('listBarRef') listBarRef!: ListBarComponent;
  @ViewChild('floatingDockRef') floatingDockRef?: NoteFloatingDockComponent;
  @ViewChild('mainContainerRef') mainContainerRef?: ElementRef<HTMLElement>;
  @ViewChild('dragGhostRef') dragGhostRef?: ElementRef<HTMLElement>;

  public disableEditButton = false;
  public isTopZoneHovered = false;
  public isBottomZoneHovered = false;
  private subs = new Subscription();
  private unbindMainPointer?: () => void;
  private unbindSearchShortcut?: () => void;

  validateForm: FormGroup<{
    userName: FormControl<string>;
    password: FormControl<string>;
    remember: FormControl<boolean>;
  }> = this.fb.group({
    userName: ['', [Validators.required]],
    password: ['', [Validators.required]],
    remember: [true]
  });

  constructor(
    public noteService: NoteService,
    public tabs: NoteTabsService,
    public router: Router,
    public cdr: ChangeDetectorRef,
    public routeGuardService: RouteGuardService,
    public searchPanelService: SearchPanelService,
    public imagePanelMangeService: ImagePanelMangeService,
    public windowShortcutService: WindowShortcutService,
    public appService: AppService,
    public listBarService: ListBarService,
    private zone: NgZone,
    private fb: NonNullableFormBuilder,
    private noteIndexCollab: NoteIndexCollabService,
  ) {
  }

  get isAuditRoute(): boolean {
    return this.router.url.startsWith('/note/audit');
  }

  get showTabBar(): boolean {
    return !this.isAuditRoute && !this.tabs.inTrash && !this.noteService.isZenMode;
  }

  get isNoteDetailRoute(): boolean {
    const path = this.router.url.split('?')[0];
    return path.startsWith('/note/') && path.length > '/note/'.length && !this.isAuditRoute;
  }

  get isLayoutFullscreenStatus() {
    return (
      this.noteService.isZenMode ||
      (
        this.appService.isOpenModuleBar === MODULE_BAR_STATUS.CLOSE &&
        this.listBarService.isOpenListBar === LIST_BAR_STATUS.CLOSE
      )
    );
  }

  setEditButtonStatus() {
    const hash = new URL(location.href).hash;
    const matchResult = hash.match(/^#\/note\/(\d+)\??/) || hash.match(/^#\/note\/lastWeek_(\d+)\??/);
    this.disableEditButton = !(matchResult && matchResult[1]) || this.listBarService.activeTab === LIST_DATA_TYPE.DEL;
  }

  ngOnInit() {
    markStartup('fe.note_comp_ng_on_init');
    void this.noteIndexCollab.start();
    this.setEditButtonStatus();
    this.subs.add(
      this.routeGuardService.globalRouteMatch.pipe(debounceTime(60)).subscribe(() => {
        this.setEditButtonStatus();
      })
    );

    this.subs.add(
      this.noteService.zenModeChangeEvent.subscribe((zen) => {
        this.appService.changeModuleBarStatus(zen ? MODULE_BAR_STATUS.CLOSE : MODULE_BAR_STATUS.OPEN);
        this.listBarService.changeListBarStatus(zen ? LIST_BAR_STATUS.CLOSE : LIST_BAR_STATUS.OPEN);
        this.cdr.markForCheck();
      })
    );

    this.subs.add(
      this.noteService.topBarAutoHideChangeEvent.subscribe(() => {
        this.cdr.markForCheck();
      })
    );

    this.subs.add(
      this.windowShortcutService.listenEvent.subscribe((key) => {
        if (key === SHORTCUT_KEY.TAB) {
          const activeElement = document.activeElement;
          if (activeElement && activeElement.id === "navTopBarSearchElement") {
            if (this.searchPanelService.searchMode === SEARCH_MODE.GLOBAL) {
              this.searchPanelService.searchMode = SEARCH_MODE.CONTENT;
            } else {
              this.searchPanelService.searchMode = SEARCH_MODE.GLOBAL;
            }
            this.searchPanelService.searchModeEvent.emit();
          }
        }
        if (key === SHORTCUT_KEY.COMMAND_E) {
          if (!this.disableEditButton) {
            this.noteService.changeContentPreviewModeHandle();
          }
        }
        if (key === SHORTCUT_KEY.CTRL_N) {
          this.addNoteFromTopBar();
        }
        if (key === SHORTCUT_KEY.COMMAND_BACKSLASH) {
          this.noteService.toggleZenMode();
        }
        if (key === SHORTCUT_KEY.ESCAPE) {
          if (this.floatingDockRef?.closeTransientMenus()) {
            return;
          }
          if (this.noteService.isZenMode) {
            this.noteService.toggleZenMode(false);
          }
        }
      })
    );

    // 统一捕获 ⌘F（本文搜索）/ ⇧⌘F（全局搜索），包括编辑态 Monaco 内也能直接响应
    this.zone.runOutsideAngular(() => {
      const onSearchKeyDown = (event: KeyboardEvent) => {
        if (event.isComposing || event.altKey) return;
        const mod = event.metaKey !== event.ctrlKey;
        if (!mod) return;
        // ⌘⇧M：在所见即所得（写作）与 Monaco（源码）之间一键切换
        if (event.shiftKey && (event.code === 'KeyM' || (event.key || '').toLowerCase() === 'm')) {
          if (this.disableEditButton) return;
          if (document.querySelector('.md-reader-overlay-host, easy-dialog, .img-lightbox-backdrop')) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          this.zone.run(() => {
            this.noteService.toggleWysiwygSourceMode();
          });
          return;
        }
        const isF = event.code === 'KeyF' || (event.key || '').toLowerCase() === 'f';
        if (!isF) return;
        if (document.querySelector('.md-reader-overlay-host')) return;
        if (document.querySelector('easy-dialog, .img-lightbox-backdrop')) return;

        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;

        const targetMode = event.shiftKey
          ? SEARCH_MODE.GLOBAL
          : (this.isNoteDetailRoute ? SEARCH_MODE.CONTENT : SEARCH_MODE.GLOBAL);

        this.zone.run(() => {
          this.floatingDockRef?.focusSearchFromShortcut(targetMode);
        });
      };
      window.addEventListener('keydown', onSearchKeyDown, true);
      this.unbindSearchShortcut = () => {
        window.removeEventListener('keydown', onSearchKeyDown, true);
      };
    });
  }

  ngAfterViewInit() {
    markStartup('fe.note_comp_ng_after_view_init');
    this.tabs.registerGhost(this.dragGhostRef?.nativeElement);
    const mainEl = this.mainContainerRef?.nativeElement;
    if (!mainEl) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      const onMove = (event: MouseEvent) => {
        if (event.buttons !== 0) return;
        const winH = window.innerHeight;
        let changed = false;

        if (event.clientY <= 12 && !this.isTopZoneHovered) {
          this.isTopZoneHovered = true;
          changed = true;
        } else if (this.isTopZoneHovered && event.clientY > 68) {
          this.isTopZoneHovered = false;
          changed = true;
        }

        if (event.clientY >= winH - 12 && !this.isBottomZoneHovered) {
          this.isBottomZoneHovered = true;
          changed = true;
        } else if (this.isBottomZoneHovered && event.clientY < winH - 68) {
          this.isBottomZoneHovered = false;
          changed = true;
        }

        if (changed) {
          this.zone.run(() => this.cdr.markForCheck());
        }
      };
      const onLeave = () => {
        if (this.isTopZoneHovered || this.isBottomZoneHovered) {
          this.zone.run(() => {
            this.isTopZoneHovered = false;
            this.isBottomZoneHovered = false;
            this.cdr.markForCheck();
          });
        }
      };
      mainEl.addEventListener('mousemove', onMove, {passive: true});
      mainEl.addEventListener('mouseleave', onLeave, {passive: true});
      this.unbindMainPointer = () => {
        mainEl.removeEventListener('mousemove', onMove);
        mainEl.removeEventListener('mouseleave', onLeave);
      };
    });
  }

  ngOnDestroy() {
    this.tabs.registerGhost(undefined);
    this.noteIndexCollab.stop();
    this.unbindMainPointer?.();
    this.unbindSearchShortcut?.();
    if (this.noteService.isZenMode) {
      this.noteService.isZenMode = false;
      this.noteService.isZenDrawerPeeking = false;
      this.appService.changeModuleBarStatus(MODULE_BAR_STATUS.OPEN);
      this.listBarService.changeListBarStatus(LIST_BAR_STATUS.OPEN);
    }
    this.subs.unsubscribe();
  }

  addNoteFromTopBar() {
    if (this.noteService.isZenMode) {
      this.noteService.openZenDrawerPeek();
    }
    this.listBarRef?.addNoteHandle();
  }

  protected readonly CONTENT_MODE = CONTENT_MODE;
  protected readonly SEARCH_MODE = SEARCH_MODE;
}
