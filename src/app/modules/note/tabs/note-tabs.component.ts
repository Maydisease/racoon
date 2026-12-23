import {AfterViewInit, Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, ViewChild} from '@angular/core';
import {Subscription} from 'rxjs';
import {MenuDataItem} from '../../../share/components/contextMenu/contextMenu.component';
import {I18nService} from '../../../share/i18n';
import {hasBlockingOverlay, isEditableKeyboardEvent} from '../../../share/utils/keyboard.util';
import {NoteService} from '../note.service';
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
  @Output() createNote = new EventEmitter<void>();
  @ViewChild('strip') strip!: ElementRef<HTMLElement>;
  @ViewChild('search') search?: ElementRef<HTMLInputElement>;
  picker?: Picker;
  choices: Choice[] = [];
  selected = 0;
  private frame = 0;
  private subscriptions = new Subscription();

  constructor(public tabs: NoteTabsService, private notes: NoteService, private zone: NgZone, private i18n: I18nService) {}

  ngAfterViewInit() {
    this.tabs.registerStrip(this.strip.nativeElement);
    this.subscriptions.add(this.tabs.showLimit.subscribe(() => this.show('split')));
    this.subscriptions.add(this.tabs.reveal.subscribe(() => {
      this.picker = undefined;
      this.revealActive();
    }));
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
    this.subscriptions.unsubscribe();
  }

  private revealActive() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.strip.nativeElement.querySelector<HTMLElement>('.tab.selected, .daily')?.scrollIntoView({
        block: 'nearest', inline: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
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
