import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild
} from '@angular/core';
import {ConnectedPosition} from '@angular/cdk/overlay';
import {Subscription} from 'rxjs';
import {CONTENT_MODE, NoteService} from '../note.service';
import {SEARCH_MODE, SearchPanelService} from '../searchPanel/searchPanel.service';
import {FloatingCapsuleDragController} from '../shared/floating-capsule-drag';

@Component({
  selector: 'note-floating-dock',
  templateUrl: './floatingDock.component.html',
  styleUrls: ['./floatingDock.component.scss'],
})
export class NoteFloatingDockComponent implements OnInit, OnDestroy {

  @Input() clearOffset = false;
  @Input() disableEditButton = false;
  @Input() topEdgeRescueHovered = false;

  @ViewChild('searchInputElementRef') searchInputElementRef?: ElementRef<HTMLInputElement>;
  @ViewChild('dockStageRef') dockStageRef?: ElementRef<HTMLElement>;
  @ViewChild('dockMoverRef') dockMoverRef?: ElementRef<HTMLElement>;
  @ViewChild('capsuleRef', {read: ElementRef}) capsuleRef?: ElementRef<HTMLElement>;
  @ViewChild('dragHandleRef') dragHandleRef?: ElementRef<HTMLElement>;
  @ViewChild('snapGhostRef') snapGhostRef?: ElementRef<HTMLElement>;

  public isSearchExpanded = false;
  public isSearchFocused = false;
  public isDockHovered = false;
  public isDraggingDock = false;
  public isSnappingDock = false;
  public isSnapLandedPulse = false;

  private subs = new Subscription();
  private hoverLeaveTimer: any = null;
  private readonly dragController: FloatingCapsuleDragController;

  private static readonly DEFAULT_ANCHOR = {id: 'top-center' as const, rx: 0.5, ry: 0};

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
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {
    this.dragController = new FloatingCapsuleDragController(zone);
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

  ngOnInit() {
    this.subs.add(
      this.noteService.topBarAutoHideChangeEvent.subscribe(() => {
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
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.noteService.editorModeService.mode$.subscribe(() => {
        this.cdr.markForCheck();
      })
    );
  }

  ngOnDestroy() {
    clearTimeout(this.hoverLeaveTimer);
    this.dragController.destroy();
    this.subs.unsubscribe();
  }

  private getCapsuleElements() {
    const stage = this.dockStageRef?.nativeElement;
    const mover = this.dockMoverRef?.nativeElement;
    const capsule = this.capsuleRef?.nativeElement;
    const handle = this.dragHandleRef?.nativeElement;
    if (!stage || !mover || !capsule || !handle) return null;
    return {stage, mover, capsule, handle, ghost: this.snapGhostRef?.nativeElement ?? null};
  }

  onDragHandlePointerDown(event: PointerEvent) {
    const els = this.getCapsuleElements();
    if (!els) return;
    this.dragController.startDrag(event, els, NoteFloatingDockComponent.DEFAULT_ANCHOR, {
      onStateChange: (dragging, snapping, landedPulse) => {
        this.isDraggingDock = dragging;
        this.isSnappingDock = snapping;
        this.isSnapLandedPulse = landedPulse;
        this.cdr.markForCheck();
      },
      onCommitPlacement: (rx, ry, snapZone) => {
        this.noteService.setDockPlacement(rx, ry, snapZone);
        this.cdr.markForCheck();
      },
    });
  }

  resetDockToTopCenter(event: MouseEvent) {
    const els = this.getCapsuleElements();
    if (!els) {
      this.noteService.setDockPlacement(0.5, 0, 'top-center');
      return;
    }
    this.dragController.resetToAnchor(event, els, NoteFloatingDockComponent.DEFAULT_ANCHOR, {
      onStateChange: (dragging, snapping, landedPulse) => {
        this.isDraggingDock = dragging;
        this.isSnappingDock = snapping;
        this.isSnapLandedPulse = landedPulse;
        this.cdr.markForCheck();
      },
      onCommitPlacement: (rx, ry, snapZone) => {
        this.noteService.setDockPlacement(rx, ry, snapZone);
        this.cdr.markForCheck();
      },
    });
  }

  public closeTransientMenus(): boolean {
    return false;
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
