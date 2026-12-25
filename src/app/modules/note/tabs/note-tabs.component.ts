import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, ViewChild} from '@angular/core';
import {ConnectedPosition} from '@angular/cdk/overlay';
import {Subscription} from 'rxjs';
import {MenuDataItem} from '../../../share/components/contextMenu/contextMenu.component';
import {I18nService} from '../../../share/i18n';
import {hasBlockingOverlay, isEditableKeyboardEvent} from '../../../share/utils/keyboard.util';
import {NoteService} from '../note.service';
import {FloatingCapsuleDragController} from '../shared/floating-capsule-drag';
import {DAILY_TAB_ID, NoteTab, NoteTabsService} from './note-tabs.service';

type Picker = 'open' | 'split' | 'list';
type Choice = Pick<NoteTab, 'id' | 'title'>;

@Component({
  selector: 'note-tabs',
  templateUrl: './note-tabs.component.html',
  styleUrls: ['./note-tabs.component.scss'],
})
export class NoteTabsComponent implements AfterViewInit, OnDestroy {
  @Input() clearOffset = false;
  @Input() topEdgeRescueHovered = false;
  @Output() createNote = new EventEmitter<void>();
  @ViewChild('strip') strip!: ElementRef<HTMLElement>;
  @ViewChild('search') search?: ElementRef<HTMLInputElement>;
  @ViewChild('stageRef') stageRef?: ElementRef<HTMLElement>;
  @ViewChild('moverRef') moverRef?: ElementRef<HTMLElement>;
  @ViewChild('capsuleRef', {read: ElementRef}) capsuleRef?: ElementRef<HTMLElement>;
  @ViewChild('dragHandleRef') dragHandleRef?: ElementRef<HTMLElement>;
  @ViewChild('orbHandleRef') orbHandleRef?: ElementRef<HTMLElement>;
  @ViewChild('snapGhostRef') snapGhostRef?: ElementRef<HTMLElement>;

  picker?: Picker;
  choices: Choice[] = [];
  selected = 0;

  isCapsuleHovered = false;
  isDraggingCapsule = false;
  isSnappingCapsule = false;
  isSnapLandedPulse = false;
  isMorphing = false;
  isOrbMenuOpen = false;

  private frame = 0;
  private subscriptions = new Subscription();
  private hoverLeaveTimer: any = null;
  private orbMenuOpenTimer: any = null;
  private orbMenuCloseTimer: any = null;
  private morphTimer: any = null;
  private morphTransitionCleanup?: () => void;
  private readonly dragController: FloatingCapsuleDragController;

  private static readonly DEFAULT_ANCHOR = {id: 'top-left' as const, rx: 0, ry: 0};

  private static readonly TOP_HALF_PICKER_POSITIONS: ConnectedPosition[] = [
    {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8},
    {originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8},
    {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8},
  ];

  private static readonly BOTTOM_HALF_PICKER_POSITIONS: ConnectedPosition[] = [
    {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8},
    {originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8},
    {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8},
  ];

  constructor(
    public tabs: NoteTabsService,
    public notes: NoteService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.dragController = new FloatingCapsuleDragController(zone);
  }

  get isTabsBottomHalf(): boolean {
    return this.notes.isTabsInBottomHalf;
  }

  get isCollapsed(): boolean {
    return this.notes.tabsCollapsed;
  }

  get orbBadgeLabel(): string {
    const count = this.tabs.tabs.length;
    if (count <= 0) return '';
    return count > 99 ? '99+' : String(count);
  }

  get hasOrbMenuItems(): boolean {
    return this.tabs.tabs.length > 0 || !!(this.tabs.active?.daily && !this.tabs.isDailyInTabs);
  }

  /** 默认紧邻悬浮球右侧展开；若悬浮球停靠在屏幕最右侧（放不下右侧菜单）则自动翻转至左侧。 */
  get isOrbMenuFlippedLeft(): boolean {
    const stageEl = this.stageRef?.nativeElement;
    const moverEl = this.moverRef?.nativeElement;
    if (stageEl && moverEl) {
      const stageRect = stageEl.getBoundingClientRect();
      const moverRect = moverEl.getBoundingClientRect();
      if (stageRect.width > 0) {
        return stageRect.right - moverRect.right < 268;
      }
    }
    return this.effectiveRx > 0.68;
  }

  /**
   * 浣熊日报页左上角固定展示报头日期且无居中工具胶囊；
   * 若用户停留在默认左上锚点，日报视图下自动居中停靠以避开日期文字，切回笔记或手动拖拽后恢复用户锚点。
   */
  get effectiveRx(): number {
    if (
      this.notes.tabsPlacement.snapZone === 'top-left' &&
      this.tabs.active?.daily &&
      this.tabs.panes.length <= 1
    ) {
      return 0.5;
    }
    return this.notes.tabsPlacement.rx;
  }

  get pickerOverlayPositions(): ConnectedPosition[] {
    return this.isTabsBottomHalf
      ? NoteTabsComponent.BOTTOM_HALF_PICKER_POSITIONS
      : NoteTabsComponent.TOP_HALF_PICKER_POSITIONS;
  }

  /**
   * 浮动标签胶囊显隐逻辑与 note-floating-dock 保持一致：
   * 灯箱开启时强制隐藏；拖拽胶囊、拖拽分屏、打开下拉选择器、悬停胶囊或触碰边缘热区时保持可见；
   * 平时向下滚动阅读时向最近屏幕边缘轻柔隐去。
   */
  get isCapsuleHidden(): boolean {
    if (this.notes.isImageLightboxOpen) {
      return true;
    }
    if (
      this.isDraggingCapsule ||
      this.isSnappingCapsule ||
      this.isMorphing ||
      this.isOrbMenuOpen ||
      !!this.picker ||
      !!this.tabs.dragging ||
      this.isCapsuleHovered ||
      this.topEdgeRescueHovered
    ) {
      return false;
    }
    return this.notes.isTopBarAutoHidden;
  }

  ngAfterViewInit() {
    this.tabs.registerStrip(this.strip.nativeElement);
    this.subscriptions.add(this.tabs.showLimit.subscribe(() => this.show('split')));
    this.subscriptions.add(this.tabs.reveal.subscribe(() => {
      this.picker = undefined;
      this.revealActive();
      this.cdr.markForCheck();
    }));
    this.subscriptions.add(this.notes.topBarAutoHideChangeEvent.subscribe(() => this.cdr.markForCheck()));
    this.subscriptions.add(this.notes.immersiveSettingChangeEvent.subscribe(() => this.cdr.markForCheck()));
    this.revealActive();
    this.zone.runOutsideAngular(() => {
      const strip = this.strip.nativeElement;
      const wheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || strip.scrollWidth <= strip.clientWidth) return;
        e.preventDefault();
        strip.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 24 : 1);
      };
      strip.addEventListener('wheel', wheel, {passive: false});
      window.addEventListener('keydown', this.shortcut, true);
      this.subscriptions.add(() => {
        strip.removeEventListener('wheel', wheel);
        window.removeEventListener('keydown', this.shortcut, true);
      });
    });
  }

  ngOnDestroy() {
    this.tabs.registerStrip(undefined);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.hoverLeaveTimer);
    this.clearOrbMenuTimers();
    this.cancelMorph();
    this.dragController.destroy();
    this.subscriptions.unsubscribe();
  }

  private clearOrbMenuTimers() {
    clearTimeout(this.orbMenuOpenTimer);
    clearTimeout(this.orbMenuCloseTimer);
    this.orbMenuOpenTimer = null;
    this.orbMenuCloseTimer = null;
  }

  onOrbEnter() {
    if (!this.isCollapsed || this.isDraggingCapsule || this.isSnappingCapsule || !this.hasOrbMenuItems) {
      return;
    }
    clearTimeout(this.orbMenuCloseTimer);
    this.orbMenuCloseTimer = null;
    if (this.isMorphing || this.isOrbMenuOpen) return;
    clearTimeout(this.orbMenuOpenTimer);
    this.orbMenuOpenTimer = setTimeout(() => {
      this.orbMenuOpenTimer = null;
      if (this.isCollapsed && !this.isDraggingCapsule && !this.isSnappingCapsule && !this.isMorphing && this.hasOrbMenuItems) {
        this.isOrbMenuOpen = true;
        this.cdr.markForCheck();
      }
    }, 85);
  }

  onOrbLeave() {
    this.scheduleCloseOrbMenu();
  }

  onOrbMenuEnter() {
    clearTimeout(this.orbMenuCloseTimer);
    this.orbMenuCloseTimer = null;
    clearTimeout(this.hoverLeaveTimer);
    this.isCapsuleHovered = true;
  }

  onOrbMenuLeave() {
    this.scheduleCloseOrbMenu();
  }

  private scheduleCloseOrbMenu() {
    clearTimeout(this.orbMenuOpenTimer);
    this.orbMenuOpenTimer = null;
    clearTimeout(this.orbMenuCloseTimer);
    this.orbMenuCloseTimer = setTimeout(() => {
      this.orbMenuCloseTimer = null;
      if (this.isOrbMenuOpen) {
        this.isOrbMenuOpen = false;
        this.cdr.markForCheck();
      }
    }, 170);
  }

  closeOrbMenu() {
    this.clearOrbMenuTimers();
    if (this.isOrbMenuOpen) {
      this.isOrbMenuOpen = false;
      this.cdr.markForCheck();
    }
  }

  selectTabFromOrbMenu(tab: NoteTab, event: MouseEvent) {
    this.clickTab(tab, event);
    this.cdr.markForCheck();
  }

  onCapsuleEnter() {
    clearTimeout(this.hoverLeaveTimer);
    this.isCapsuleHovered = true;
  }

  onCapsuleLeave() {
    clearTimeout(this.hoverLeaveTimer);
    this.hoverLeaveTimer = setTimeout(() => {
      this.isCapsuleHovered = false;
      this.cdr.markForCheck();
    }, 160);
  }

  private cancelMorph() {
    clearTimeout(this.morphTimer);
    this.morphTimer = null;
    this.morphTransitionCleanup?.();
    this.morphTransitionCleanup = undefined;
    const capsule = this.capsuleRef?.nativeElement;
    if (capsule) {
      capsule.style.transition = '';
      capsule.style.width = '';
      capsule.style.removeProperty('--morph-body-w');
    }
    this.isMorphing = false;
  }

  toggleCollapsed(next: boolean) {
    if (this.notes.tabsCollapsed === next) return;
    this.picker = undefined;
    this.closeOrbMenu();
    this.dragController.cancelInFlight();
    this.cancelMorph();

    const capsule = this.capsuleRef?.nativeElement;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!capsule || reduced) {
      this.notes.setTabsCollapsed(next);
      this.cdr.markForCheck();
      if (!next) this.revealActive();
      return;
    }

    const finishMorph = () => {
      this.morphTransitionCleanup?.();
      this.morphTransitionCleanup = undefined;
      clearTimeout(this.morphTimer);
      this.morphTimer = null;
      capsule.style.transition = '';
      capsule.style.width = '';
      capsule.style.removeProperty('--morph-body-w');
      capsule.scrollLeft = 0;
      this.zone.run(() => {
        this.isMorphing = false;
        this.cdr.markForCheck();
        if (!next) {
          this.revealActive();
        } else if (capsule.matches(':hover') && this.hasOrbMenuItems) {
          this.onOrbEnter();
        }
      });
    };

    const bindEnd = () => {
      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === capsule && ev.propertyName === 'width') {
          finishMorph();
        }
      };
      capsule.addEventListener('transitionend', onEnd);
      this.morphTransitionCleanup = () => capsule.removeEventListener('transitionend', onEnd);
      this.morphTimer = setTimeout(finishMorph, 310);
    };

    if (next) {
      capsule.scrollLeft = 0;
      const fromW = Math.max(36, Math.round(capsule.getBoundingClientRect().width));
      capsule.style.setProperty('--morph-body-w', `${Math.max(30, fromW - 6)}px`);
      capsule.style.transition = 'none';
      capsule.style.width = `${fromW}px`;
      this.notes.setTabsCollapsed(true);
      this.isMorphing = true;
      this.cdr.detectChanges();
      void capsule.offsetWidth;

      this.zone.runOutsideAngular(() => {
        capsule.style.transition = '';
        capsule.style.width = '36px';
        bindEnd();
      });
    } else {
      capsule.style.transition = 'none';
      capsule.style.width = '';
      capsule.style.removeProperty('--morph-body-w');
      this.notes.setTabsCollapsed(false);
      this.cdr.detectChanges();

      const stageW = this.stageRef?.nativeElement.getBoundingClientRect().width || window.innerWidth;
      const toW = Math.min(Math.round(stageW), Math.max(36, Math.round(capsule.getBoundingClientRect().width)));

      capsule.style.setProperty('--morph-body-w', `${Math.max(30, toW - 6)}px`);
      capsule.style.width = '36px';
      void capsule.offsetWidth;
      this.isMorphing = true;
      this.cdr.detectChanges();

      this.zone.runOutsideAngular(() => {
        capsule.style.transition = '';
        capsule.style.width = `${toW}px`;
        bindEnd();
      });
    }
  }

  private getCapsuleElements(handleOverride?: HTMLElement | null) {
    const stage = this.stageRef?.nativeElement;
    const mover = this.moverRef?.nativeElement;
    const capsule = this.capsuleRef?.nativeElement;
    const handle = handleOverride ?? this.dragHandleRef?.nativeElement;
    if (!stage || !mover || !capsule || !handle) return null;
    return {stage, mover, capsule, handle, ghost: this.snapGhostRef?.nativeElement ?? null};
  }

  onOrbPointerDown(event: PointerEvent) {
    if (!this.isCollapsed) return;
    const els = this.getCapsuleElements(this.orbHandleRef?.nativeElement);
    if (!els) return;
    this.dragController.startDrag(
      event,
      els,
      NoteTabsComponent.DEFAULT_ANCHOR,
      {
        onDragStart: () => {
          this.picker = undefined;
          this.closeOrbMenu();
        },
        onStateChange: (dragging, snapping, landedPulse) => {
          this.isDraggingCapsule = dragging;
          this.isSnappingCapsule = snapping;
          this.isSnapLandedPulse = landedPulse;
          this.cdr.markForCheck();
        },
        onCommitPlacement: (rx, ry, snapZone) => {
          this.notes.setTabsPlacement(rx, ry, snapZone);
          this.cdr.markForCheck();
        },
        onClickWithoutDrag: () => {
          this.toggleCollapsed(false);
        },
      },
      {dragThresholdPx: 5},
    );
  }

  onDragHandlePointerDown(event: PointerEvent) {
    const els = this.getCapsuleElements();
    if (!els) return;
    this.dragController.startDrag(event, els, NoteTabsComponent.DEFAULT_ANCHOR, {
      onDragStart: () => {
        this.picker = undefined;
      },
      onStateChange: (dragging, snapping, landedPulse) => {
        this.isDraggingCapsule = dragging;
        this.isSnappingCapsule = snapping;
        this.isSnapLandedPulse = landedPulse;
        this.cdr.markForCheck();
      },
      onCommitPlacement: (rx, ry, snapZone) => {
        this.notes.setTabsPlacement(rx, ry, snapZone);
        this.cdr.markForCheck();
      },
    });
  }

  resetCapsuleToTopLeft(event: MouseEvent) {
    const els = this.getCapsuleElements();
    if (!els) {
      this.notes.setTabsPlacement(0, 0, 'top-left');
      return;
    }
    this.dragController.resetToAnchor(event, els, NoteTabsComponent.DEFAULT_ANCHOR, {
      onStateChange: (dragging, snapping, landedPulse) => {
        this.isDraggingCapsule = dragging;
        this.isSnappingCapsule = snapping;
        this.isSnapLandedPulse = landedPulse;
        this.cdr.markForCheck();
      },
      onCommitPlacement: (rx, ry, snapZone) => {
        this.notes.setTabsPlacement(rx, ry, snapZone);
        this.cdr.markForCheck();
      },
    });
  }

  private revealActive() {
    cancelAnimationFrame(this.frame);
    if (this.isCollapsed || this.isMorphing) return;
    this.frame = requestAnimationFrame(() => {
      if (this.isCollapsed || this.isMorphing) return;
      const strip = this.strip?.nativeElement;
      if (!strip) return;
      const target = strip.querySelector<HTMLElement>('.tab.selected, .daily');
      if (!target) return;
      // Scroll ONLY the inner .strip container directly — never call scrollIntoView(),
      // which in WebKit also scrolls overflow:hidden ancestors (like .floating-tabs-capsule)
      // and pushes .orb-trigger out of view.
      const stripRect = strip.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      let nextLeft = strip.scrollLeft;
      if (targetRect.left < stripRect.left) {
        nextLeft -= stripRect.left - targetRect.left + 8;
      } else if (targetRect.right > stripRect.right) {
        nextLeft += targetRect.right - stripRect.right + 8;
      } else {
        return;
      }
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      strip.scrollTo({left: Math.max(0, nextLeft), behavior: reduced ? 'auto' : 'smooth'});
    });
  }

  private shortcut = (e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented || (!e.metaKey && !e.ctrlKey) || hasBlockingOverlay()) return;
    const active = this.tabs.active;
    const all = this.tabs.tabs;
    let action: (() => void) | undefined;
    if (e.altKey) {
      if (e.metaKey && e.code === 'KeyN' && active) action = () => this.show('split');
      else if (e.metaKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        action = () => this.step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    } else if (e.ctrlKey && e.key === 'Tab') {
      action = () => this.step(e.shiftKey ? -1 : 1);
    } else if (e.code === 'KeyT') {
      action = () => e.shiftKey ? this.tabs.reopen() : this.show('open');
    } else if (e.code === 'KeyW' && !e.shiftKey && active) {
      action = () => this.tabs.close(active);
    } else if (!e.shiftKey && /^[1-9]$/.test(e.key) && !isEditableKeyboardEvent(e)) {
      const tab = all[e.key === '9' ? all.length - 1 : Number(e.key) - 1];
      if (tab) action = () => this.tabs.select(tab);
    }
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    this.zone.run(action);
  };

  step(direction: number, focus = false) {
    const all = this.tabs.tabs;
    if (!all.length) return;
    const current = this.tabs.active ? all.indexOf(this.tabs.active) : direction > 0 ? -1 : 0;
    const next = (current + direction + all.length) % all.length;
    this.tabs.select(all[next]);
    if (focus) this.strip.nativeElement.querySelectorAll<HTMLElement>('.label')[next]?.focus();
  }

  clickTab(tab: NoteTab, e: MouseEvent) {
    if (e.shiftKey && this.tabs.active && !this.tabs.panes.some(p => p.tab === tab)) {
      if (this.tabs.atLimit) this.show('split');
      else this.tabs.split(tab);
    } else this.tabs.select(tab);
  }

  menu(tab: NoteTab): MenuDataItem[] {
    const item = (action: string, handle: () => void, disabled = false): MenuDataItem =>
      ({action, label: this.i18n.t('note.tab.' + action), handle, disabled});
    const entries: MenuDataItem[] = [];
    if (tab === this.tabs.active) {
      entries.push(item(this.tabs.atLimit ? 'limit' : 'addSplit', () => this.show('split'), this.tabs.atLimit));
    } else if (this.tabs.active && !this.tabs.panes.some(p => p.tab === tab)) {
      entries.push(item(this.tabs.atLimit ? 'limit' : 'withCurrent', () => this.tabs.split(tab), this.tabs.atLimit));
    }
    if (tab.group) entries.push(item('separate', () => this.tabs.separate(tab)));
    entries.push({...item('close', () => this.tabs.close(tab)), divider: !!entries.length, shortcut: '⌘W'});
    entries.push(item('others', () => this.tabs.closeOthers(tab, false), this.tabs.tabs.length < 2));
    entries.push(item('right', () => this.tabs.closeOthers(tab, true), this.tabs.tabs.at(-1) === tab));
    entries.push({...item('reopen', () => this.tabs.reopen(), !this.tabs.closed.length), divider: true, shortcut: '⇧⌘T'});
    return entries;
  }

  show(mode: Picker) {
    this.notes.setTopBarAutoHidden(false);
    if (this.isCollapsed) {
      this.toggleCollapsed(false);
    }
    this.picker = mode;
    this.filter('');
    requestAnimationFrame(() => this.search?.nativeElement.focus());
  }

  filter(text: string) {
    const keyword = text.trim().toLowerCase();
    this.selected = 0;
    this.choices = [];
    const seen = new Set<number>();
    const add = (id: number, title: string) => {
      if (seen.has(id) || (keyword && !title.toLowerCase().includes(keyword))) return;
      if (this.picker === 'split' && !this.tabs.canSplit(id)) return;
      seen.add(id);
      this.choices.push({id, title});
    };
    for (const tab of this.tabs.tabs) {
      add(tab.id, tab.daily ? this.i18n.t('note.sidebar.dailyLink') : tab.title);
    }
    if (this.picker === 'split' && this.tabs.canSplit(DAILY_TAB_ID)) {
      add(DAILY_TAB_ID, this.i18n.t('note.sidebar.dailyLink'));
    }
    if (this.picker !== 'list' && !(this.picker === 'split' && this.tabs.atLimit)) {
      for (const note of this.notes.noteList) {
        if (this.choices.length >= 80) break;
        if (note.id && !note.isDelete) add(note.id, note.title || '');
      }
    }
  }

  pickerKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Escape') this.picker = undefined;
    else if (e.key === 'Enter' && this.choices[this.selected]) this.choose(this.choices[this.selected]);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && this.choices.length) {
      this.selected = (this.selected + (e.key === 'ArrowDown' ? 1 : -1) + this.choices.length) % this.choices.length;
      const list = this.search?.nativeElement.parentElement?.querySelector('.choices');
      list?.children[this.selected]?.scrollIntoView({block: 'nearest'});
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  choose(choice: Choice) {
    if (this.picker === 'split') this.tabs.split(choice);
    else this.tabs.open(choice);
    this.picker = undefined;
  }

  startDrag(e: PointerEvent, tab: NoteTab) {
    if ((e.target as HTMLElement).closest('.close')) return;
    const title = tab.daily ? this.i18n.t('note.sidebar.dailyLink') : tab.title;
    this.tabs.beginDrag(e, {id: tab.id, title, source: 'tab', tab});
  }
}
