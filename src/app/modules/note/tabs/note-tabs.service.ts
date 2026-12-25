import {Injectable, NgZone, OnDestroy} from '@angular/core';
import {NavigationEnd, Router} from '@angular/router';
import {Subject, Subscription} from 'rxjs';
import {NoteItem} from '../../../share/services/db.service';
import {LIST_DATA_TYPE, ListBarService} from '../listBar/listBar.service';
import {CONTENT_MODE, NoteService} from '../note.service';
import {NoteActivationScheduler} from '../shared/note-activation.scheduler';

export const DAILY_TAB_ID = -1;

export interface NoteTab {
  id: number;
  title: string;
  mode: CONTENT_MODE;
  scrollTop?: number;
  group?: number;
  trash?: boolean;
  daily?: boolean;
}

export interface NotePane {
  key: number;
  tab: NoteTab;
}

export interface DragPayload {
  id: number;
  title: string;
  source: 'tab' | 'list';
  tab?: NoteTab;
}

export interface TabDropSlot {
  tabId: number;
  after: boolean;
}

export interface PaneDropState {
  insertIndex: number;
  isReorder: boolean;
  fromIndex: number;
  slotX: number;
  slotWidth: number;
  partGap: number;
  colWidths: number[];
  draggedWidth: number;
  side: 'left' | 'right';
}

export type ActiveChangeSource = 'list' | 'tab' | 'pane' | 'route';

/** Session-only tab metadata. Only the current group mounts editors and joins rooms. */
@Injectable()
export class NoteTabsService implements OnDestroy {
  readonly maxColumns = 10;
  readonly minColumnWidth = 540;
  readonly dailyMinWidth = 760;
  readonly dailyCompanionMinWidth = 1080;
  readonly dailyTab: NoteTab = {
    id: DAILY_TAB_ID,
    title: '',
    mode: CONTENT_MODE.IS_PREVIEW,
    daily: true,
  };
  dailyInDetail = false;
  dailyCompanionOpen = false;
  tabs: NoteTab[] = [];
  panes: NotePane[] = [];
  active?: NoteTab;
  dragging?: DragPayload;
  tabDrop?: TabDropSlot;
  tabDropAtEnd = false;
  paneDrop?: PaneDropState;
  dropOnEmptyStage = false;
  readonly showLimit = new Subject<void>();
  readonly leaving = new Subject<NoteTab>();
  readonly reveal = new Subject<NoteTab>();
  readonly revealDailyCompanion = new Subject<void>();
  readonly revealSidebar = new Subject<{id: number; pulse: boolean}>();
  readonly locatePane = new Subject<number>();
  readonly closed: NoteTab[] = [];
  private nextGroup = 0;
  private nextKey = 0;
  private pendingSource: ActiveChangeSource = 'route';
  private ghostEl?: HTMLElement;
  private stripEl?: HTMLElement;
  private cancelActiveDrag?: () => void;
  private subscriptions = new Subscription();

  constructor(private router: Router, private notes: NoteService, private list: ListBarService,
              private activationScheduler: NoteActivationScheduler, private zone: NgZone) {
    this.subscriptions.add(router.events.subscribe(event => {
      if (event instanceof NavigationEnd) this.syncRoute();
    }));
    this.subscriptions.add(notes.noteTitleUpdatedEvent.subscribe(({id, title}) => {
      for (const tab of [...this.tabs, ...this.closed]) {
        if (tab.id === id) tab.title = title;
      }
    }));
    this.subscriptions.add(notes.deleteNoteItemEvent.subscribe(id => {
      const tab = this.find(id);
      if (tab) this.close(tab, false);
      if (this.active?.trash && this.active.id === id) void this.router.navigate(['/note']);
      const index = this.closed.findIndex(t => t.id === id);
      if (index >= 0) this.closed.splice(index, 1);
    }));
    this.syncRoute();
  }

  ngOnDestroy() {
    this.cancelActiveDrag?.();
    this.subscriptions.unsubscribe();
    this.leaving.complete();
    this.showLimit.complete();
    this.reveal.complete();
    this.revealDailyCompanion.complete();
    this.revealSidebar.complete();
    this.locatePane.complete();
  }

  registerGhost(el?: HTMLElement) { this.ghostEl = el; }
  registerStrip(el?: HTMLElement) { this.stripEl = el; }

  get inTrash() { return this.list.activeTab === LIST_DATA_TYPE.DEL; }
  get atLimit() { return this.panes.length >= this.maxColumns; }
  get isDailyInTabs() { return this.tabs.includes(this.dailyTab); }

  columnMinWidth(tab?: NoteTab): number {
    if (tab?.daily) {
      return this.dailyCompanionOpen ? this.dailyCompanionMinWidth : this.dailyMinWidth;
    }
    return this.minColumnWidth;
  }

  setDailyLayoutState(inDetail: boolean, companionOpen: boolean) {
    const openedCompanion = companionOpen && !this.dailyCompanionOpen;
    this.dailyInDetail = inDetail;
    this.dailyCompanionOpen = companionOpen;
    if (openedCompanion && this.panes.length > 1 && this.isInPanes(DAILY_TAB_ID)) {
      this.revealDailyCompanion.next();
    }
  }

  find(id: number) { return this.tabs.find(t => t.id === id); }
  isInPanes(id?: number) { return !!id && this.panes.some(p => p.tab.id === id); }

  private syncRoute() {
    if (/^\/note\/audit(?:\?|$|\/)/.test(this.router.url)) {
      this.display(undefined);
      return;
    }
    const match = /^\/note\/(?:lastWeek_)?(\d+)(?:\?|$)/.exec(this.router.url);
    const id = Number(match?.[1]);
    if (!id) {
      if (this.inTrash) {
        this.display({
          id: DAILY_TAB_ID,
          title: '',
          mode: CONTENT_MODE.IS_PREVIEW,
          daily: true,
          trash: true,
        });
      } else {
        this.display(this.dailyTab);
      }
      return;
    }
    if (this.inTrash) {
      this.display({id, title: '', mode: CONTENT_MODE.IS_PREVIEW, trash: true});
      return;
    }
    const tab = this.ensure(id);
    if (!this.notes.editorModeService.isBlockMode) {
      const queryMode = this.router.parseUrl(this.router.url).queryParams['isContentPreview'];
      if (history.state?.isContentEdit || queryMode === '0') tab.mode = CONTENT_MODE.IS_EDIT;
      else if (queryMode === '2') tab.mode = CONTENT_MODE.IS_WYSIWYG;
    }
    if (tab !== this.active) {
      this.display(tab);
      void this.notes.updateNoteVisitDate(id);
    }
  }

  private ensure(id: number, title?: string) {
    if (id === DAILY_TAB_ID) {
      if (!this.tabs.includes(this.dailyTab)) {
        this.tabs.unshift(this.dailyTab);
      }
      return this.dailyTab;
    }
    const existing = this.find(id);
    if (existing) {
      if (title && !existing.title) existing.title = title;
      return existing;
    }
    const tab: NoteTab = {
      id, title: title || this.notes.getByIdNoteItem(id)?.title || '',
      mode: this.notes.editorModeService.isBlockMode ? CONTENT_MODE.IS_WYSIWYG : CONTENT_MODE.IS_PREVIEW,
    };
    this.tabs.push(tab);
    const index = this.closed.findIndex(t => t.id === id);
    if (index >= 0) this.closed.splice(index, 1);
    return tab;
  }

  private display(active?: NoteTab) {
    const source = this.pendingSource;
    this.pendingSource = 'route';
    let visible: NoteTab[];
    if (!active) {
      visible = [];
    } else if (active.group) {
      visible = this.tabs.filter(t => t.group === active.group);
      if (!visible.includes(active)) {
        active.group = undefined;
        visible = [active];
      }
    } else {
      visible = [active];
    }
    // Keep live editors when changing focus or order. Reuse vacated slots on normal
    // tab switches, retaining the scheduler's rapid-click window and warm editor.
    const spare = this.panes.filter(p => !visible.includes(p.tab));
    for (const pane of spare) {
      if (!pane.tab.daily) this.leaving.next(pane.tab);
    }
    const reusable = spare.filter(p => !p.tab.daily);
    this.panes = visible.map(tab => this.panes.find(p => p.tab === tab) ||
      {key: (tab.daily ? undefined : reusable.shift()?.key) ?? ++this.nextKey, tab});
    const prevActive = this.active;
    this.active = active;
    if (active) {
      this.notes.setTopBarAutoHidden(false);
      if (!active.daily) {
        this.notes.isContentPreviewMode = active.mode;
      }
      this.reveal.next(active);
      if (source !== 'list' && !active.trash && !active.daily && prevActive?.id !== active.id) {
        this.revealSidebar.next({id: active.id, pulse: source === 'tab' || source === 'pane'});
      }
    }
  }

  select(tab: NoteTab, source: ActiveChangeSource = 'tab') {
    if (tab === this.active) {
      this.reveal.next(tab);
      if (source === 'tab' && !tab.trash && !tab.daily) {
        this.revealSidebar.next({id: tab.id, pulse: true});
      }
      return;
    }
    this.pendingSource = source;
    if (tab.daily) {
      void this.router.navigate(['/note']);
      return;
    }
    void this.router.navigate(['/note', tab.id], {queryParams: {isContentPreview: 1}});
  }

  open(item: Pick<NoteItem, 'id' | 'title'>, background = false, source: ActiveChangeSource = 'tab') {
    if (!item.id) return;
    const tab = this.ensure(item.id, item.title);
    if (!background) this.select(tab, source);
  }

  openFromList(item: NoteItem, event: MouseEvent, fromWeek = false) {
    if (!item.id || event.button > 1) return;
    if (!this.inTrash && (event.metaKey || event.ctrlKey || event.button === 1)) {
      this.open(item, !event.shiftKey, 'list');
      return;
    }
    this.activationScheduler.markListItemClick(item.id, item.title || '');
    if (!this.inTrash && event.shiftKey && this.active && !this.panes.some(p => p.tab.id === item.id)) {
      if (this.atLimit) this.showLimit.next();
      else this.split(item, 'right', undefined, 'list');
    } else if (this.inTrash || fromWeek) {
      this.pendingSource = fromWeek ? 'tab' : 'list';
      void this.router.navigate(['/note', fromWeek ? 'lastWeek_' + item.id : item.id], {queryParams: {isContentPreview: 1}});
    } else {
      this.open(item, false, 'list');
    }
  }

  canSplit(id?: number) {
    return !!id && !!this.active && !this.inTrash && !this.atLimit && !this.panes.some(p => p.tab.id === id);
  }

  splitPartnerFor(tab: NoteTab): NoteTab | undefined {
    const idx = this.tabs.indexOf(tab);
    if (idx < 0 || this.tabs.length < 2) return undefined;
    const prev = this.tabs[idx - 1];
    const next = this.tabs[idx + 1];
    if (prev?.group) return prev;
    if (next?.group) return next;
    return prev ?? next;
  }

  isReorderDrop(dragged: DragPayload, target: NoteTab): boolean {
    return this.panes.length > 1 && this.panes.some(p => p.tab.id === dragged.id) && dragged.id !== target.id;
  }

  canDropOnPane(dragged: DragPayload, target: NoteTab): boolean {
    if (this.inTrash) return false;
    const inPanes = this.panes.some(p => p.tab.id === dragged.id);
    if (!inPanes) return !this.atLimit;
    if (this.panes.length === 1) {
      if (dragged.source !== 'tab' || dragged.id !== target.id || this.tabs.length < 2) return false;
      const partner = this.splitPartnerFor(target);
      if (!partner) return false;
      if (partner.group && this.tabs.filter(t => t.group === partner.group).length >= this.maxColumns) {
        return false;
      }
      return true;
    }
    return dragged.id !== target.id;
  }

  split(
    item: Pick<NoteItem, 'id' | 'title'>,
    side: 'left' | 'right' = 'right',
    anchorTab?: NoteTab,
    source: ActiveChangeSource = 'tab',
  ) {
    const anchor = anchorTab || this.active;
    if (!anchor || !item.id || !this.canSplit(item.id)) return;
    const tab = this.ensure(item.id, item.title);
    this.ungroup(tab);
    if (anchor.daily && !this.tabs.includes(this.dailyTab)) {
      this.tabs.unshift(this.dailyTab);
    }
    if (tab.daily && !this.tabs.includes(this.dailyTab)) {
      this.tabs.unshift(this.dailyTab);
    }
    anchor.group ??= ++this.nextGroup;
    tab.group = anchor.group;
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    const anchorIdx = this.tabs.indexOf(anchor);
    if (anchorIdx >= 0) {
      this.tabs.splice(anchorIdx + (side === 'right' ? 1 : 0), 0, tab);
    } else {
      this.tabs.push(tab);
    }
    this.select(tab, source);
  }

  computePaneDrop(x: number, colsEl: HTMLElement, payload: DragPayload): PaneDropState | undefined {
    if (this.inTrash) return undefined;
    const cols = Array.from(colsEl.querySelectorAll<HTMLElement>(':scope > .column[data-note-id]'));
    const n = cols.length;
    if (!n || n !== this.panes.length) return undefined;

    const fromIndex = this.panes.findIndex(p => p.tab.id === payload.id);
    const inPanes = fromIndex >= 0;

    if (!inPanes && this.atLimit) return undefined;
    if (inPanes && n === 1) {
      if (payload.source !== 'tab' || this.tabs.length < 2) return undefined;
      const partner = this.splitPartnerFor(this.panes[0].tab);
      if (!partner) return undefined;
      if (partner.group && this.tabs.filter(t => t.group === partner.group).length >= this.maxColumns) {
        return undefined;
      }
    }

    const colsRect = colsEl.getBoundingClientRect();
    const relX = Math.max(0, x - colsRect.left + colsEl.scrollLeft);

    if (inPanes && n >= 2) {
      let rawIdx = n;
      for (let i = 0; i < n; i++) {
        if (relX < cols[i].offsetLeft + cols[i].offsetWidth / 2) {
          rawIdx = i;
          break;
        }
      }
      const finalIdx = rawIdx > fromIndex ? rawIdx - 1 : rawIdx;
      const draggedWidth = cols[fromIndex].offsetWidth;
      let slotX: number;
      if (finalIdx < fromIndex) {
        slotX = cols[finalIdx].offsetLeft + 8;
      } else if (finalIdx > fromIndex) {
        slotX = cols[finalIdx].offsetLeft + cols[finalIdx].offsetWidth - draggedWidth + 8;
      } else {
        slotX = cols[fromIndex].offsetLeft + 8;
      }
      return {
        insertIndex: finalIdx,
        isReorder: true,
        fromIndex,
        slotX,
        slotWidth: Math.max(120, draggedWidth - 16),
        partGap: 0,
        colWidths: [],
        draggedWidth,
        side: finalIdx < fromIndex ? 'left' : 'right',
      };
    }

    // Per-column minimum-aware parting for 1 -> 2, 2 -> 3, ..., 9 -> 10 splits:
    // Notes default to 540px while Racoon Daily reserves wider breathing room
    // (760px normal, 1160px with AI Companion open) so side-by-side layout never collapses.
    const incomingMin = payload.id === DAILY_TAB_ID ? this.dailyMinWidth : this.minColumnWidth;
    const baseMins = this.panes.map(p => this.columnMinWidth(p.tab));
    const sumMin = incomingMin + baseMins.reduce((acc, w) => acc + w, 0);
    const avail = colsEl.clientWidth;
    const extra = avail > sumMin ? Math.floor((avail - sumMin) / (n + 1)) : 0;
    const colWidths = baseMins.map(w => w + extra);
    const partGap = incomingMin + extra;

    // When a single wide Daily+Companion column exceeds the viewport minus preview space,
    // keep it safely above the 816px side-by-side container query while leaving the right drop slot visible.
    if (n === 1 && this.panes[0].tab.daily && colWidths[0] > avail - 260 && avail >= 760) {
      const floor = this.dailyCompanionOpen ? Math.min(864, avail - 220) : Math.min(720, avail - 240);
      colWidths[0] = Math.max(floor, avail - 280);
    }

    let insertIndex = n;
    if (n === 1) {
      insertIndex = relX < avail / 2 ? 0 : 1;
    } else {
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const boundary = acc + colWidths[i] * (i === 0 ? 0.5 : 0.65);
        if (relX < boundary) {
          insertIndex = i;
          break;
        }
        acc += colWidths[i];
      }
    }

    const pad = 10;
    let slotOrigin = 0;
    for (let i = 0; i < insertIndex; i++) slotOrigin += colWidths[i];
    const slotX = slotOrigin + pad;
    let slotWidth = Math.max(120, partGap - pad * 2);
    if (n === 1 && insertIndex === 1 && colsEl.scrollLeft < 2 && slotX + slotWidth > avail - pad) {
      slotWidth = Math.max(160, avail - slotX - pad);
    }
    return {
      insertIndex,
      isReorder: false,
      fromIndex: -1,
      slotX,
      slotWidth,
      partGap,
      colWidths,
      draggedWidth: 0,
      side: insertIndex === 0 ? 'left' : 'right',
    };
  }

  commitPaneDrop(dragged: DragPayload, drop: PaneDropState) {
    const n = this.panes.length;
    if (!n) return;
    if (drop.isReorder) {
      if (drop.insertIndex === drop.fromIndex) return;
      const draggedTab = dragged.tab || this.find(dragged.id);
      const targetTab = this.panes[drop.insertIndex]?.tab;
      if (draggedTab && targetTab) {
        this.move(draggedTab, targetTab, drop.insertIndex > drop.fromIndex);
      }
      return;
    }
    if (n === 1) {
      this.dropOnPane(dragged, this.panes[0].tab.id, drop.side);
      return;
    }
    const source: ActiveChangeSource = dragged.source === 'list' ? 'list' : 'tab';
    if (drop.insertIndex <= 0) {
      this.split({id: dragged.id, title: dragged.title}, 'left', this.panes[0].tab, source);
    } else {
      const anchor = this.panes[Math.min(n - 1, drop.insertIndex - 1)].tab;
      this.split({id: dragged.id, title: dragged.title}, 'right', anchor, source);
    }
  }

  dropOnPane(dragged: DragPayload, targetTabId: number, side: 'left' | 'right') {
    const target = this.panes.find(p => p.tab.id === targetTabId)?.tab || this.find(targetTabId);
    if (!target || !this.canDropOnPane(dragged, target)) return;
    const inPanes = this.panes.some(p => p.tab.id === dragged.id);
    if (!inPanes) {
      this.split({id: dragged.id, title: dragged.title}, side, target, dragged.source === 'list' ? 'list' : 'tab');
      return;
    }
    if (this.panes.length === 1) {
      const draggedTab = dragged.tab || this.find(dragged.id);
      if (!draggedTab) return;
      const partner = this.splitPartnerFor(draggedTab);
      if (!partner) return;
      const existingGroup = partner.group;
      const members = existingGroup ? this.tabs.filter(t => t.group === existingGroup) : [partner];
      if (members.length >= this.maxColumns) {
        this.showLimit.next();
        return;
      }
      const group = existingGroup ?? ++this.nextGroup;
      partner.group = group;
      draggedTab.group = group;
      const edge = side === 'right' ? members[members.length - 1] : members[0];
      this.tabs.splice(this.tabs.indexOf(draggedTab), 1);
      this.tabs.splice(this.tabs.indexOf(edge) + (side === 'right' ? 1 : 0), 0, draggedTab);
      this.pendingSource = 'tab';
      this.display(draggedTab);
      return;
    }
    const draggedTab = dragged.tab || this.find(dragged.id);
    if (draggedTab) this.move(draggedTab, target, side === 'right');
  }

  dropOnTabBar(dragged: DragPayload, slot?: TabDropSlot, atEnd = false) {
    if (dragged.source === 'tab' && dragged.tab && slot) {
      const target = this.find(slot.tabId);
      if (target) this.move(dragged.tab, target, slot.after);
      return;
    }
    if (dragged.source === 'list') {
      if (dragged.id === DAILY_TAB_ID) {
        this.select(this.dailyTab, 'list');
        return;
      }
      const tab = this.ensure(dragged.id, dragged.title);
      if (slot) {
        const target = this.find(slot.tabId);
        if (target && target !== tab) {
          this.tabs.splice(this.tabs.indexOf(tab), 1);
          this.tabs.splice(this.tabs.indexOf(target) + Number(slot.after), 0, tab);
        }
      } else if (atEnd) {
        this.tabs.splice(this.tabs.indexOf(tab), 1);
        this.tabs.push(tab);
      }
      this.select(tab, 'list');
    }
  }

  locateSplitPane(id: number) {
    const tab = this.panes.find(p => p.tab.id === id)?.tab || this.find(id);
    if (!tab || !this.isInPanes(id)) return;
    if (tab !== this.active) {
      this.select(tab, 'list');
    }
    this.locatePane.next(id);
  }

  beginDrag(e: PointerEvent, payload: DragPayload) {
    if (e.button !== 0 || !e.isPrimary || this.inTrash) return;
    this.cancelActiveDrag?.();
    const sourceEl = e.currentTarget as HTMLElement | null;
    const threshold = payload.source === 'list' ? 7 : 5;
    let zenTucked = false;

    // Notes already open in the right-hand workspace cannot be dragged from the sidebar again.
    // If the user tries to drag one, smoothly scroll to it on the right and flash it twice.
    if (payload.source === 'list' && this.isInPanes(payload.id)) {
      this.zone.runOutsideAngular(() => {
        const preventSelect = (ev: Event) => { ev.preventDefault(); };
        let triggered = false;
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', cleanup);
          window.removeEventListener('blur', cleanup);
          window.removeEventListener('selectstart', preventSelect, true);
          window.removeEventListener('dragstart', preventSelect, true);
          this.cancelActiveDrag = undefined;
        };
        const onMove = (ev: PointerEvent) => {
          if (ev.pointerId !== e.pointerId || triggered) return;
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < threshold) return;
          triggered = true;
          ev.preventDefault();
          window.getSelection()?.removeAllRanges();
          const stopClick = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation(); };
          window.addEventListener('click', stopClick, {capture: true, once: true});
          setTimeout(() => window.removeEventListener('click', stopClick, true), 400);
          this.zone.run(() => this.locateSplitPane(payload.id));
          cleanup();
        };
        const onUp = (ev: PointerEvent) => {
          if (ev.pointerId !== e.pointerId) return;
          cleanup();
        };
        this.cancelActiveDrag = cleanup;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', cleanup);
        window.addEventListener('blur', cleanup);
        window.addEventListener('selectstart', preventSelect, true);
        window.addEventListener('dragstart', preventSelect, true);
      });
      return;
    }

    this.zone.runOutsideAngular(() => {
      const preventSelect = (ev: Event) => { ev.preventDefault(); };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const {clientX: x, clientY: y} = ev;
        if (!this.dragging) {
          if (Math.hypot(x - e.clientX, y - e.clientY) < threshold) return;
          try { sourceEl?.setPointerCapture(e.pointerId); } catch {}
          document.body.classList.add('rc-note-dragging');
          window.getSelection()?.removeAllRanges();
          this.zone.run(() => this.dragging = payload);
          if (this.ghostEl) {
            this.ghostEl.style.display = 'inline-flex';
            this.ghostEl.style.transform = `translate3d(${x + 12}px, ${y + 12}px, 0)`;
          }
        }
        ev.preventDefault();
        if (this.ghostEl) {
          this.ghostEl.style.transform = `translate3d(${x + 12}px, ${y + 12}px, 0)`;
        }

        // In Zen mode, tuck drawer away once user drags out into the main workspace.
        if (payload.source === 'list' && this.notes.isZenMode && !zenTucked && sourceEl) {
          const sidebarRect = sourceEl.closest('.list-bar')?.getBoundingClientRect();
          if (sidebarRect && x > sidebarRect.right + 14) {
            zenTucked = true;
            this.zone.run(() => this.notes.scheduleCloseZenDrawerPeek(40));
          }
        }

        const hit = document.elementFromPoint(x, y);
        const tabEl = hit?.closest<HTMLElement>('[data-tab-id]');
        const stripHit = hit?.closest<HTMLElement>('note-tabs .tab-bar');
        let tabDrop: TabDropSlot | undefined;
        let tabDropAtEnd = false;
        let paneDrop: PaneDropState | undefined;
        let dropOnEmptyStage = false;

        if (tabEl) {
          const tabId = Number(tabEl.dataset['tabId']);
          if (this.find(tabId) && (payload.source === 'list' || tabId !== payload.id)) {
            const rect = tabEl.getBoundingClientRect();
            tabDrop = {tabId, after: x > rect.left + rect.width / 2};
          }
          const strip = this.stripEl || tabEl.closest<HTMLElement>('.strip');
          if (strip) {
            const bounds = strip.getBoundingClientRect();
            if (x > bounds.right - 26) strip.scrollLeft += 16;
            else if (x < bounds.left + 26) strip.scrollLeft -= 16;
          }
        } else if (stripHit && payload.source === 'list' && this.tabs.length > 0) {
          tabDropAtEnd = true;
        } else {
          const colsEl = hit?.closest<HTMLElement>('note-panes .columns');
          if (colsEl) {
            paneDrop = this.computePaneDrop(x, colsEl, payload);
            if (paneDrop && colsEl.scrollWidth > colsEl.clientWidth) {
              const cb = colsEl.getBoundingClientRect();
              if (x > cb.right - 48) colsEl.scrollLeft += 18;
              else if (x < cb.left + 48) colsEl.scrollLeft -= 18;
            }
          } else if (
            payload.source === 'list' &&
            !this.panes.length &&
            hit?.closest('.main') &&
            !hit?.closest('list-bar') &&
            !hit?.closest('note-tabs')
          ) {
            dropOnEmptyStage = true;
          }
        }

        const prevTab = this.tabDrop;
        const tabChanged = prevTab?.tabId !== tabDrop?.tabId || prevTab?.after !== tabDrop?.after;
        const prevPane = this.paneDrop;
        const paneChanged =
          prevPane?.insertIndex !== paneDrop?.insertIndex ||
          prevPane?.isReorder !== paneDrop?.isReorder ||
          prevPane?.fromIndex !== paneDrop?.fromIndex ||
          prevPane?.slotX !== paneDrop?.slotX ||
          prevPane?.slotWidth !== paneDrop?.slotWidth ||
          prevPane?.side !== paneDrop?.side;
        if (
          tabChanged ||
          tabDropAtEnd !== this.tabDropAtEnd ||
          paneChanged ||
          dropOnEmptyStage !== this.dropOnEmptyStage
        ) {
          this.zone.run(() => {
            this.tabDrop = tabDrop;
            this.tabDropAtEnd = tabDropAtEnd;
            this.paneDrop = paneDrop;
            this.dropOnEmptyStage = dropOnEmptyStage;
          });
        }
      };

      const cancel = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('blur', cancel);
        window.removeEventListener('keydown', escape, true);
        window.removeEventListener('selectstart', preventSelect, true);
        window.removeEventListener('dragstart', preventSelect, true);
        document.body.classList.remove('rc-note-dragging');
        this.cancelActiveDrag = undefined;
        if (this.ghostEl) this.ghostEl.style.display = 'none';
        if (this.dragging) {
          this.zone.run(() => {
            this.dragging = undefined;
            this.tabDrop = undefined;
            this.tabDropAtEnd = false;
            this.paneDrop = undefined;
            this.dropOnEmptyStage = false;
          });
        }
      };

      const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };

      const up = (event: PointerEvent) => {
        if (event.pointerId !== e.pointerId) return;
        if (this.dragging) {
          const stopClick = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation(); };
          window.addEventListener('click', stopClick, {capture: true, once: true});
          setTimeout(() => window.removeEventListener('click', stopClick, true), 0);
          const tabDrop = this.tabDrop;
          const tabDropAtEnd = this.tabDropAtEnd;
          const paneDrop = this.paneDrop;
          const dropOnEmptyStage = this.dropOnEmptyStage;
          this.zone.run(() => {
            if (tabDrop || tabDropAtEnd) {
              this.dropOnTabBar(payload, tabDrop, tabDropAtEnd);
            } else if (paneDrop) {
              this.commitPaneDrop(payload, paneDrop);
            } else if (dropOnEmptyStage) {
              this.open({id: payload.id, title: payload.title}, false, 'list');
            }
          });
        }
        cancel();
      };

      this.cancelActiveDrag = cancel;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('blur', cancel);
      window.addEventListener('keydown', escape, true);
      window.addEventListener('selectstart', preventSelect, true);
      window.addEventListener('dragstart', preventSelect, true);
    });
  }

  private pruneUngroupedDaily() {
    if (!this.dailyTab.group) {
      const idx = this.tabs.indexOf(this.dailyTab);
      if (idx >= 0) this.tabs.splice(idx, 1);
    }
  }

  private ungroup(tab: NoteTab) {
    const group = tab.group;
    if (!group) return;
    tab.group = undefined;
    if (this.dailyTab.group === group && !this.tabs.includes(this.dailyTab)) {
      this.dailyTab.group = undefined;
    }
    const remaining = this.tabs.filter(t => t.group === group);
    if (remaining.length === 1) remaining[0].group = undefined;
    this.pruneUngroupedDaily();
  }

  separate(tab: NoteTab) {
    if (!tab.group) return;
    const group = tab.group;
    for (const t of this.tabs) if (t.group === group) t.group = undefined;
    if (this.dailyTab.group === group) this.dailyTab.group = undefined;
    this.pruneUngroupedDaily();
    this.pendingSource = 'tab';
    this.display(this.active);
  }

  move(tab: NoteTab, target: NoteTab, after: boolean) {
    if (tab === target) return;
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    this.tabs.splice(this.tabs.indexOf(target) + Number(after), 0, tab);
    this.pendingSource = 'tab';
    this.display(this.active);
  }

  close(tab: NoteTab, remember = true) {
    const pos = this.tabs.indexOf(tab);
    const neighbors = this.panes.map(p => p.tab);
    const inGroup = neighbors.indexOf(tab);
    if (pos < 0 && inGroup < 0) return;
    this.ungroup(tab);
    const curPos = this.tabs.indexOf(tab);
    if (curPos >= 0) this.tabs.splice(curPos, 1);
    if (remember && !tab.daily) {
      this.closed.push(tab);
      if (this.closed.length > 25) this.closed.shift();
    }
    if (this.active === tab) {
      const next = neighbors[inGroup + 1] || neighbors[inGroup - 1] || this.tabs[pos] || this.tabs[pos - 1];
      if (next) this.select(next, 'tab');
      else void this.router.navigate(['/note']);
    } else if (inGroup >= 0) {
      this.pendingSource = 'tab';
      this.display(this.active);
    }
  }

  closeOthers(tab: NoteTab, rightOnly: boolean) {
    const pos = this.tabs.indexOf(tab);
    if (pos < 0) return;
    const removed = this.tabs.filter((t, i) => t !== tab && (!rightOnly || i > pos));
    for (const t of removed) this.ungroup(t);
    const restorable = removed.filter(t => !t.daily);
    this.closed.push(...restorable);
    this.closed.splice(0, Math.max(0, this.closed.length - 25));
    this.tabs = this.tabs.filter(t => !removed.includes(t));
    this.pruneUngroupedDaily();
    if (this.active && removed.includes(this.active)) this.select(tab, 'tab');
    else {
      this.pendingSource = 'tab';
      this.display(this.active);
    }
  }

  reopen() {
    const tab = this.closed.pop();
    if (!tab) return;
    this.tabs.push(tab);
    this.select(tab, 'tab');
  }
}
