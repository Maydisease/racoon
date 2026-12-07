import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  Output,
  ViewChild
} from '@angular/core';
import {CdkOverlayOrigin, ConnectedPosition} from '@angular/cdk/overlay';
import {Subscription} from 'rxjs';
import {Router} from '@angular/router';
import {CONTENT_MODE, DockSnapZone, NoteService} from '../note.service';
import {SEARCH_MODE, SearchPanelService} from '../searchPanel/searchPanel.service';
import {ImagePanelMangeService} from '../imagePanelManage/imagePanelMange.service';
import {EditorService} from '../../../share/services/editor.service';
import {NoteAuditService} from '../audit/note-audit.service';

@Component({
  selector: 'note-floating-dock',
  templateUrl: './floatingDock.component.html',
  styleUrls: ['./floatingDock.component.scss'],
})
export class NoteFloatingDockComponent implements OnInit, AfterViewInit, OnDestroy {

  @Input() clearOffset = false;
  @Input() disableEditButton = false;
  @Input() topEdgeRescueHovered = false;

  @Output() addNote = new EventEmitter<void>();

  @ViewChild('searchInputElementRef') searchInputElementRef?: ElementRef<HTMLInputElement>;
  @ViewChild('editOrbAnchorRef') editOrbAnchorRef?: ElementRef<HTMLElement>;
  @ViewChild('dockStageRef') dockStageRef?: ElementRef<HTMLElement>;
  @ViewChild('dockMoverRef') dockMoverRef?: ElementRef<HTMLElement>;
  @ViewChild('snapGhostRef') snapGhostRef?: ElementRef<HTMLElement>;

  public isOpenOrbImagePanel = false;
  public isSearchExpanded = false;
  public isSearchFocused = false;
  public isDockHovered = false;
  public isOrbHovered = false;
  public isEditMenuOpen = false;
  public isHeadingSubOpen = false;
  public isDraggingDock = false;
  public isSnappingDock = false;
  public isSnapLandedPulse = false;
  public pendingSnapZone: DockSnapZone | null = null;

  private subs = new Subscription();
  private hoverLeaveTimer: any = null;
  private snapFinishTimer: any = null;
  private snapPulseTimer: any = null;
  private unbindDocPointerDown?: () => void;
  private unbindActiveDrag?: () => void;

  private static readonly SNAP_ANCHORS: ReadonlyArray<{ id: DockSnapZone; rx: number; ry: number }> = [
    {id: 'top-center', rx: 0.5, ry: 0},
    {id: 'top-left', rx: 0, ry: 0},
    {id: 'top-right', rx: 1, ry: 0},
    {id: 'bottom-left', rx: 0, ry: 1},
    {id: 'bottom-center', rx: 0.5, ry: 1},
    {id: 'bottom-right', rx: 1, ry: 1},
  ];

  private static readonly TOP_HALF_SEARCH_POSITIONS: ConnectedPosition[] = [
    {originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 10},
    {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 10},
    {originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 10},
    {originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -10},
  ];

  private static readonly BOTTOM_HALF_SEARCH_POSITIONS: ConnectedPosition[] = [
    {originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -10},
    {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -10},
    {originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -10},
    {originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 10},
  ];

  constructor(
    public noteService: NoteService,
    public searchPanelService: SearchPanelService,
    public imagePanelMangeService: ImagePanelMangeService,
    public editorService: EditorService,
    public noteAuditService: NoteAuditService,
    private router: Router,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {
  }

  openAuditWorkbench(): void {
    void this.router.navigate(['/note/audit']);
  }

  get hasPinnedDockPopup(): boolean {
    return (
      this.isSearchFocused ||
      !!this.searchPanelService.keyword ||
      this.searchPanelService.isOpenSearchPanel
    );
  }

  get isSearchOpen(): boolean {
    return (
      this.isSearchExpanded ||
      this.isSearchFocused ||
      !!this.searchPanelService.keyword ||
      this.searchPanelService.isOpenSearchPanel
    );
  }

  get isDockBottomHalf(): boolean {
    return this.noteService.isDockInBottomHalf;
  }

  get searchOverlayPositions(): ConnectedPosition[] {
    return this.isDockBottomHalf
      ? NoteFloatingDockComponent.BOTTOM_HALF_SEARCH_POSITIONS
      : NoteFloatingDockComponent.TOP_HALF_SEARCH_POSITIONS;
  }

  /**
   * 浮动胶囊显隐：
   * 图片灯箱打开期间强制隐藏，退出灯箱后恢复；平时下滑向最近屏幕边缘隐去，上滑或移至边缘热区时浮现。
   */
  get isCapsuleHidden(): boolean {
    if (this.noteService.isImageLightboxOpen) {
      return true;
    }
    if (
      this.isDraggingDock ||
      this.isSnappingDock ||
      this.hasPinnedDockPopup ||
      this.isDockHovered ||
      this.topEdgeRescueHovered
    ) {
      return false;
    }
    return this.noteService.isTopBarAutoHidden;
  }

  /**
   * 左上角独立圆玻璃编辑按钮显隐：
   * 图片灯箱打开期间同样隐藏；仅在编辑模式下展示，随上下滚动显隐。
   */
  get isEditOrbHidden(): boolean {
    if (this.noteService.isImageLightboxOpen) {
      return true;
    }
    if (this.isEditMenuOpen || this.isOpenOrbImagePanel || this.isOrbHovered || this.topEdgeRescueHovered) {
      return false;
    }
    return this.noteService.isTopBarAutoHidden;
  }

  ngOnInit() {
    this.subs.add(
      this.noteService.topBarAutoHideChangeEvent.subscribe(() => {
        if (this.noteService.isTopBarAutoHidden && this.isEditMenuOpen) {
          this.closeEditMenu();
        }
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.noteService.immersiveSettingChangeEvent.subscribe(() => {
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.noteService.contentModeChangeEvent.subscribe(() => {
        if (this.noteService.isContentPreviewMode !== CONTENT_MODE.IS_EDIT) {
          this.closeEditMenu();
          this.isOpenOrbImagePanel = false;
        }
        this.cdr.markForCheck();
      })
    );
  }

  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => {
      const onDocPointerDown = (event: MouseEvent) => {
        if (!this.isEditMenuOpen) {
          return;
        }
        const anchorEl = this.editOrbAnchorRef?.nativeElement;
        const target = event.target as Node | null;
        if (anchorEl && target && anchorEl.contains(target)) {
          return;
        }
        this.zone.run(() => {
          this.closeEditMenu();
          this.cdr.markForCheck();
        });
      };
      document.addEventListener('mousedown', onDocPointerDown, true);
      this.unbindDocPointerDown = () => document.removeEventListener('mousedown', onDocPointerDown, true);
    });
  }

  ngOnDestroy() {
    clearTimeout(this.hoverLeaveTimer);
    clearTimeout(this.snapFinishTimer);
    clearTimeout(this.snapPulseTimer);
    this.unbindActiveDrag?.();
    this.unbindDocPointerDown?.();
    this.subs.unsubscribe();
  }

  private findNearestSnapAnchor(
    curLeft: number,
    curTop: number,
    availW: number,
    availH: number
  ): { anchor: { id: DockSnapZone; rx: number; ry: number }; targetLeft: number; targetTop: number } | null {
    const threshold = 88;
    let best: { anchor: { id: DockSnapZone; rx: number; ry: number }; targetLeft: number; targetTop: number } | null = null;
    let bestDist = threshold;

    for (const anchor of NoteFloatingDockComponent.SNAP_ANCHORS) {
      const targetLeft = anchor.rx * availW;
      const targetTop = anchor.ry * availH;
      const dist = Math.hypot((curLeft - targetLeft) * 0.82, curTop - targetTop);
      if (dist <= bestDist) {
        bestDist = dist;
        best = {anchor, targetLeft, targetTop};
      }
    }
    return best;
  }

  private clearMoverPixelLock() {
    const moverEl = this.dockMoverRef?.nativeElement;
    if (!moverEl) {
      return;
    }
    moverEl.style.transition = '';
    moverEl.style.left = '';
    moverEl.style.top = '';
    moverEl.style.transform = '';
  }

  onDragHandleMouseDown(event: MouseEvent) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const stageEl = this.dockStageRef?.nativeElement;
    const moverEl = this.dockMoverRef?.nativeElement;
    const ghostEl = this.snapGhostRef?.nativeElement;
    if (!stageEl || !moverEl) {
      return;
    }

    clearTimeout(this.snapFinishTimer);
    clearTimeout(this.snapPulseTimer);
    this.unbindActiveDrag?.();
    this.isSnappingDock = false;
    this.isSnapLandedPulse = false;

    const stageRect = stageEl.getBoundingClientRect();
    const moverRect = moverEl.getBoundingClientRect();
    const dockW = moverRect.width;
    const dockH = moverRect.height;
    const availW = Math.max(0, stageRect.width - dockW);
    const availH = Math.max(0, stageRect.height - dockH);

    let curLeft = Math.min(availW, Math.max(0, moverRect.left - stageRect.left));
    let curTop = Math.min(availH, Math.max(0, moverRect.top - stageRect.top));
    const grabOffsetX = event.clientX - curLeft;
    const grabOffsetY = event.clientY - curTop;

    // 切换为像素级 1:1 GPU 跟随模式（拖拽途中完全自由无磁吸拉扯）
    moverEl.style.transition = 'none';
    moverEl.style.left = '0px';
    moverEl.style.top = '0px';
    moverEl.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;

    if (ghostEl) {
      ghostEl.style.width = `${Math.round(dockW)}px`;
      ghostEl.style.height = `${Math.round(dockH)}px`;
      const initialSnap = this.findNearestSnapAnchor(curLeft, curTop, availW, availH);
      if (initialSnap) {
        ghostEl.style.transform = `translate3d(${Math.round(initialSnap.targetLeft)}px, ${Math.round(initialSnap.targetTop)}px, 0)`;
      }
      this.pendingSnapZone = initialSnap ? initialSnap.anchor.id : null;
    } else {
      this.pendingSnapZone = null;
    }

    this.isDraggingDock = true;
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
    this.cdr.detectChanges();

    this.zone.runOutsideAngular(() => {
      const onMove = (ev: MouseEvent) => {
        curLeft = Math.min(availW, Math.max(0, ev.clientX - grabOffsetX));
        curTop = Math.min(availH, Math.max(0, ev.clientY - grabOffsetY));
        moverEl.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;

        const nearest = this.findNearestSnapAnchor(curLeft, curTop, availW, availH);
        const nextZone = nearest ? nearest.anchor.id : null;
        if (nearest && ghostEl) {
          ghostEl.style.transform = `translate3d(${Math.round(nearest.targetLeft)}px, ${Math.round(nearest.targetTop)}px, 0)`;
        }
        if (nextZone !== this.pendingSnapZone) {
          this.zone.run(() => {
            this.pendingSnapZone = nextZone;
            this.cdr.markForCheck();
          });
        }
      };

      const cleanupListeners = () => {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('mouseup', onUp, true);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        this.unbindActiveDrag = undefined;
      };

      const onUp = () => {
        cleanupListeners();
        const nearest = this.findNearestSnapAnchor(curLeft, curTop, availW, availH);

        this.zone.run(() => {
          this.isDraggingDock = false;
          this.pendingSnapZone = null;

          if (nearest) {
            // 松手后靠近六大锚点之一 -> 启动二次弹性磁吸归位动画
            this.isSnappingDock = true;
            this.cdr.detectChanges();

            moverEl.style.transition = 'none';
            moverEl.style.left = '0px';
            moverEl.style.top = '0px';
            moverEl.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;

            this.zone.runOutsideAngular(() => {
              requestAnimationFrame(() => {
                moverEl.style.transition = 'transform 360ms cubic-bezier(0.2, 1.18, 0.32, 1)';
                moverEl.style.transform = `translate3d(${nearest.targetLeft}px, ${nearest.targetTop}px, 0)`;

                this.snapFinishTimer = setTimeout(() => {
                  this.snapFinishTimer = null;
                  this.zone.run(() => {
                    this.clearMoverPixelLock();
                    this.isSnappingDock = false;
                    this.isSnapLandedPulse = true;
                    this.noteService.setDockPlacement(nearest.anchor.rx, nearest.anchor.ry, nearest.anchor.id);
                    this.cdr.markForCheck();

                    this.snapPulseTimer = setTimeout(() => {
                      this.isSnapLandedPulse = false;
                      this.cdr.markForCheck();
                    }, 360);
                  });
                }, 370);
              });
            });
          } else {
            // 未靠近磁吸点 -> 原地柔和落定并记录精确相对比例坐标
            const rx = availW > 0 ? curLeft / availW : 0.5;
            const ry = availH > 0 ? curTop / availH : 0;
            this.clearMoverPixelLock();
            this.noteService.setDockPlacement(rx, ry, null);
            this.cdr.markForCheck();
          }
        });
      };

      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
      this.unbindActiveDrag = cleanupListeners;
    });
  }

  resetDockToTopCenter(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const stageEl = this.dockStageRef?.nativeElement;
    const moverEl = this.dockMoverRef?.nativeElement;
    if (!stageEl || !moverEl) {
      this.noteService.setDockPlacement(0.5, 0, 'top-center');
      return;
    }
    const stageRect = stageEl.getBoundingClientRect();
    const moverRect = moverEl.getBoundingClientRect();
    const availW = Math.max(0, stageRect.width - moverRect.width);
    const curLeft = Math.max(0, moverRect.left - stageRect.left);
    const curTop = Math.max(0, moverRect.top - stageRect.top);
    const targetLeft = 0.5 * availW;

    if (Math.hypot(curLeft - targetLeft, curTop) < 4) {
      this.noteService.setDockPlacement(0.5, 0, 'top-center');
      return;
    }

    clearTimeout(this.snapFinishTimer);
    clearTimeout(this.snapPulseTimer);
    this.isSnappingDock = true;
    this.cdr.detectChanges();

    moverEl.style.transition = 'none';
    moverEl.style.left = '0px';
    moverEl.style.top = '0px';
    moverEl.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0)`;

    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        moverEl.style.transition = 'transform 380ms cubic-bezier(0.2, 1.16, 0.32, 1)';
        moverEl.style.transform = `translate3d(${targetLeft}px, 0px, 0)`;

        this.snapFinishTimer = setTimeout(() => {
          this.snapFinishTimer = null;
          this.zone.run(() => {
            this.clearMoverPixelLock();
            this.isSnappingDock = false;
            this.isSnapLandedPulse = true;
            this.noteService.setDockPlacement(0.5, 0, 'top-center');
            this.cdr.markForCheck();

            this.snapPulseTimer = setTimeout(() => {
              this.isSnapLandedPulse = false;
              this.cdr.markForCheck();
            }, 360);
          });
        }, 390);
      });
    });
  }

  public closeTransientMenus(): boolean {
    if (this.isEditMenuOpen) {
      this.closeEditMenu();
      this.cdr.markForCheck();
      return true;
    }
    return false;
  }

  toggleEditMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isEditMenuOpen = !this.isEditMenuOpen;
    if (!this.isEditMenuOpen) {
      this.isHeadingSubOpen = false;
    }
  }

  closeEditMenu() {
    this.isEditMenuOpen = false;
    this.isHeadingSubOpen = false;
  }

  toggleHeadingSub(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isHeadingSubOpen = !this.isHeadingSubOpen;
  }

  runHeadingAction(level: number, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.editorService.insertHeadingText(level);
    this.editorService.editorInst?.focus();
    this.closeEditMenu();
  }

  runEditorAction(type: 'bold' | 'italic' | 'strike' | 'link' | 'table', event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    switch (type) {
      case 'bold':
        this.editorService.insertBoldText();
        break;
      case 'italic':
        this.editorService.insertItalicText();
        break;
      case 'strike':
        this.editorService.insertStrikethroughText();
        break;
      case 'link':
        this.editorService.insertLinkText();
        break;
      case 'table':
        this.editorService.insertTable();
        break;
    }
    this.editorService.editorInst?.focus();
    this.closeEditMenu();
  }

  openOrbImageManager(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.closeEditMenu();
    this.isOpenOrbImagePanel = !this.isOpenOrbImagePanel;
  }

  triggerEditDiff(origin: CdkOverlayOrigin, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.closeEditMenu();
    this.noteService.requestOpenDiffEvent.emit(origin);
  }

  public focusSearchFromShortcut(mode?: SEARCH_MODE) {
    this.noteService.setTopBarAutoHidden(false);
    if (mode !== undefined && this.searchPanelService.searchMode !== mode) {
      this.searchPanelService.changeSearchModeHandle(mode);
    } else if (mode === SEARCH_MODE.GLOBAL && this.searchPanelService.keyword) {
      this.searchPanelService.isOpenSearchPanel = true;
    }
    this.isSearchExpanded = true;
    this.cdr.detectChanges();
    setTimeout(() => {
      const input = this.searchInputElementRef?.nativeElement;
      if (input) {
        input.focus();
        if (input.value) {
          input.select();
        }
      }
    }, 10);
  }

  openSearchInline() {
    this.isSearchExpanded = true;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.searchInputElementRef?.nativeElement?.focus();
    }, 10);
  }

  onSearchFocus(event: FocusEvent) {
    this.isSearchFocused = true;
    this.isSearchExpanded = true;
    this.searchPanelService.focusHandle(event);
  }

  onSearchBlur() {
    this.isSearchFocused = false;
    setTimeout(() => {
      if (!this.isSearchFocused && !this.searchPanelService.keyword && !this.searchPanelService.isOpenSearchPanel) {
        this.isSearchExpanded = false;
        this.cdr.markForCheck();
      }
    }, 160);
  }

  changeSearchModeHandle() {
    this.searchPanelService.changeSearchModeHandle();
    this.searchInputElementRef?.nativeElement?.focus();
  }

  onSearchInputKeydown(event: KeyboardEvent) {
    if (event.isComposing) {
      return;
    }
    if (event.key === 'Enter' && this.searchPanelService.searchMode === SEARCH_MODE.CONTENT) {
      event.preventDefault();
      this.searchPanelService.stepMatch(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.searchPanelService.clearSearchKeyword();
      if (this.searchInputElementRef?.nativeElement) {
        this.searchInputElementRef.nativeElement.value = '';
        this.searchInputElementRef.nativeElement.blur();
      }
      this.isSearchExpanded = false;
    }
  }

  stepSearchMatch(delta: 1 | -1) {
    this.searchPanelService.stepMatch(delta);
    this.searchInputElementRef?.nativeElement?.focus();
  }

  clearOrCloseSearch() {
    const input = this.searchInputElementRef?.nativeElement;
    if (input && input.value) {
      input.value = '';
      this.searchPanelService.clearSearchKeyword();
      input.focus();
      return;
    }
    this.searchPanelService.clearSearchKeyword();
    this.isSearchExpanded = false;
  }

  switchMode(mode: CONTENT_MODE, event?: MouseEvent) {
    if (this.disableEditButton) {
      return;
    }
    if (this.noteService.isContentPreviewMode !== mode) {
      let origin: { clientX: number; clientY: number } | undefined;
      if (event) {
        if (event.clientX > 0 || event.clientY > 0) {
          origin = {clientX: event.clientX, clientY: event.clientY};
        } else {
          const btn = event.currentTarget as HTMLElement | null;
          if (btn) {
            const rect = btn.getBoundingClientRect();
            origin = {clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2};
          }
        }
      }
      this.noteService.changeContentPreviewModeHandle(mode, origin);
    }
  }

  onDockEnter() {
    clearTimeout(this.hoverLeaveTimer);
    this.isDockHovered = true;
  }

  onDockLeave() {
    clearTimeout(this.hoverLeaveTimer);
    this.hoverLeaveTimer = setTimeout(() => {
      this.isDockHovered = false;
      this.cdr.markForCheck();
    }, 160);
  }

  protected readonly CONTENT_MODE = CONTENT_MODE;
  protected readonly SEARCH_MODE = SEARCH_MODE;
}
