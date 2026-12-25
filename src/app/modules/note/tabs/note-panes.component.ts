import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, ViewChild} from '@angular/core';
import {Subscription} from 'rxjs';
import {DAILY_TAB_ID, NoteTab, NoteTabsService} from './note-tabs.service';

@Component({
  selector: 'note-panes',
  template: `
    <div class="columns" #columns [class.split]="tabs.panes.length > 1"
         [class.is-parting]="!!tabs.paneDrop"
         [class.is-inserting]="!!tabs.paneDrop && !tabs.paneDrop.isReorder"
         [style.--column-min.px]="tabs.minColumnWidth"
         [style.--part-col.px]="tabs.paneDrop && !tabs.paneDrop.isReorder ? tabs.paneDrop.partGap : null">
      @for (pane of tabs.panes; track pane.key; let i = $index) {
        <section class="column" [class.current]="tabs.active === pane.tab"
                 [class.is-daily]="!!pane.tab.daily"
                 [class.has-companion]="!!pane.tab.daily && tabs.dailyCompanionOpen"
                 [class.is-drag-origin]="tabs.paneDrop?.isReorder && tabs.paneDrop?.fromIndex === i"
                 [style.--col-min.px]="tabs.columnMinWidth(pane.tab)"
                 [style.--part-w.px]="columnPartWidth(i)"
                 [style.transform]="columnTransform(i)"
                 [attr.data-note-id]="pane.tab.id"
                 [attr.aria-label]="pane.tab.daily ? ('note.sidebar.dailyLink' | t) : pane.tab.title"
                 (pointerdown)="focusPane(pane.tab)" (focusin)="focusPane(pane.tab)">
          @if (pane.tab.daily) {
            <racoon-news-desk></racoon-news-desk>
          } @else {
            <note-content [tab]="pane.tab" [focused]="tabs.active === pane.tab"></note-content>
          }
          @if (tabs.panes.length > 1 && !tabs.dragging && !pane.tab.daily) {
            <button
              type="button"
              class="pane-close-btn"
              racoonGlass
              variant="orb"
              [frosted]="true"
              [spotlight]="false"
              [popHover]="'note.tab.closePane' | t"
              [attr.aria-label]="'note.tab.closePane' | t"
              (mousedown)="$event.preventDefault(); $event.stopPropagation()"
              (pointerdown)="$event.stopPropagation()"
              (focusin)="$event.stopPropagation()"
              (click)="closePane(pane.tab, $event)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"/>
              </svg>
            </button>
          }
          @if (flashingPaneId === pane.tab.id) {
            <div class="locate-flash-veil" aria-hidden="true"></div>
          }
          @if (i > 0) {
            <div class="divider" (pointerdown)="resize($event)" (dblclick)="equalize()"></div>
          }
        </section>
      }
      @if (tabs.dragging && tabs.paneDrop; as drop) {
        <div class="drop-slot"
             [class.is-narrow]="drop.slotWidth < 220"
             [class.is-origin]="drop.isReorder && drop.insertIndex === drop.fromIndex"
             [style.width.px]="drop.slotWidth"
             [style.transform]="'translate3d(' + drop.slotX + 'px, 0, 0)'">
          <div class="drop-card">
            <span class="drop-glyph" [class.is-right]="drop.side === 'right'" aria-hidden="true">
              <svg viewBox="0 0 28 22">
                <rect class="frame" x="1" y="1" width="26" height="20" rx="4.5"/>
                <rect class="fill" x="3.5" y="3.5" width="9.5" height="15" rx="2.5"/>
                <line class="sep" x1="14" y1="3.5" x2="14" y2="18.5"/>
              </svg>
            </span>
            <div class="drop-copy">
              <span class="drop-title">{{ dropLabelKey(drop) | t }}</span>
              <span class="drop-note">{{ tabs.dragging?.title || ('note.untitled' | t) }}</span>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styleUrls: ['./note-panes.component.scss'],
})
export class NotePanesComponent implements AfterViewInit, OnDestroy {
  @ViewChild('columns', {static: true}) columns!: ElementRef<HTMLElement>;
  flashingPaneId: number | null = null;
  private subscriptions = new Subscription();
  private frame = 0;
  private flashRaf = 0;
  private flashDelayTimer: any = null;
  private flashTimer: any = null;
  private locatingUntil = 0;
  private pointerTarget?: NoteTab;
  private stopResize?: () => void;

  constructor(public tabs: NoteTabsService, private zone: NgZone, private cdr: ChangeDetectorRef) {}

  columnPartWidth(index: number): number | null {
    const drop = this.tabs.paneDrop;
    if (!drop || drop.isReorder) return null;
    return drop.colWidths[index] ?? drop.partGap;
  }

  columnTransform(index: number): string | null {
    const drop = this.tabs.paneDrop;
    if (!drop) return null;
    if (drop.isReorder) {
      if (index === drop.fromIndex) return 'scale(0.982)';
      if (drop.insertIndex < drop.fromIndex && index >= drop.insertIndex && index < drop.fromIndex) {
        return `translate3d(${drop.draggedWidth}px, 0, 0)`;
      }
      if (drop.insertIndex > drop.fromIndex && index > drop.fromIndex && index <= drop.insertIndex) {
        return `translate3d(${-drop.draggedWidth}px, 0, 0)`;
      }
      return 'translate3d(0, 0, 0)';
    }
    // Parting: columns before insertIndex stay in place, columns at/after slide right by +partGap.
    return index >= drop.insertIndex
      ? `translate3d(${drop.partGap}px, 0, 0)`
      : 'translate3d(0, 0, 0)';
  }

  dropLabelKey(drop: {isReorder: boolean; side: 'left' | 'right'}): string {
    if (drop.isReorder) {
      return drop.side === 'left' ? 'note.tab.moveLeft' : 'note.tab.moveRight';
    }
    if (this.tabs.panes.length > 1) {
      return 'note.tab.insertHere';
    }
    return drop.side === 'left' ? 'note.tab.leftDrop' : 'note.tab.openSplit';
  }

  ngAfterViewInit() {
    this.subscriptions.add(this.tabs.reveal.subscribe(tab => {
      // Never move the text under the pointer while starting a selection.
      if (tab !== this.pointerTarget) this.revealActive();
      this.pointerTarget = undefined;
    }));
    this.subscriptions.add(this.tabs.revealDailyCompanion.subscribe(() => {
      this.cdr.detectChanges();
      this.revealColumn(DAILY_TAB_ID, 'end');
    }));
    this.subscriptions.add(this.tabs.locatePane.subscribe(id => {
      this.scrollAndFlashPane(id);
    }));
    this.revealActive();
  }

  private revealColumn(noteId: number, align: 'start' | 'end' = 'start') {
    if (Date.now() < this.locatingUntil) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const row = this.columns.nativeElement;
      const col = row.querySelector<HTMLElement>(`.column[data-note-id="${noteId}"]`);
      if (!col || row.scrollWidth <= row.clientWidth) return;
      const start = col.offsetLeft;
      const end = Math.max(0, start + col.offsetWidth - row.clientWidth);
      const left = col.offsetWidth > row.clientWidth
        ? (align === 'end' ? end : start)
        : Math.min(start, Math.max(row.scrollLeft, end));
      if (Math.abs(left - row.scrollLeft) > 1) {
        row.scrollTo({left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      }
    });
  }

  private scrollAndFlashPane(noteId: number) {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.flashRaf);
    if (this.flashDelayTimer) {
      clearTimeout(this.flashDelayTimer);
      this.flashDelayTimer = null;
    }
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.flashingPaneId = null;
    this.cdr.detectChanges();

    const row = this.columns.nativeElement;
    const col = row.querySelector<HTMLElement>(`.column[data-note-id="${noteId}"]`);
    let needsScroll = false;
    if (col && row.scrollWidth > row.clientWidth) {
      const targetLeft = Math.max(
        0,
        Math.min(
          row.scrollWidth - row.clientWidth,
          col.offsetLeft - (row.clientWidth - col.offsetWidth) / 2,
        ),
      );
      if (Math.abs(targetLeft - row.scrollLeft) > 2) {
        needsScroll = Math.abs(targetLeft - row.scrollLeft) > 24;
        this.locatingUntil = Date.now() + 650;
        row.scrollTo({
          left: targetLeft,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
      }
    }

    const startFlash = () => {
      this.flashRaf = requestAnimationFrame(() => {
        this.flashRaf = 0;
        this.flashingPaneId = noteId;
        this.cdr.markForCheck();
        this.flashTimer = setTimeout(() => {
          this.flashingPaneId = null;
          this.flashTimer = null;
          this.cdr.markForCheck();
        }, 920);
      });
    };

    if (needsScroll) {
      this.flashDelayTimer = setTimeout(() => {
        this.flashDelayTimer = null;
        startFlash();
      }, 180);
    } else {
      startFlash();
    }
  }

  focusPane(tab: NoteTab) {
    if (tab === this.tabs.active || this.pointerTarget === tab) return;
    this.pointerTarget = tab;
    this.tabs.select(tab, 'pane');
  }

  closePane(tab: NoteTab, event: MouseEvent) {
    event.stopPropagation();
    this.tabs.close(tab);
  }

  private revealActive() {
    if (Date.now() < this.locatingUntil) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const row = this.columns.nativeElement;
      const current = row.querySelector<HTMLElement>('.current');
      if (!current) return;
      const start = current.offsetLeft;
      const end = start + current.offsetWidth - row.clientWidth;
      const left = Math.min(start, Math.max(row.scrollLeft, end));
      if (Math.abs(left - row.scrollLeft) > 1) {
        row.scrollTo({left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      }
    });
  }

  equalize() {
    for (const col of Array.from(this.columns.nativeElement.querySelectorAll<HTMLElement>(':scope > .column'))) {
      col.style.removeProperty('flex-grow');
    }
  }

  resize(event: PointerEvent) {
    event.stopPropagation();
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    const right = handle.parentElement!;
    const left = right.previousElementSibling as HTMLElement;
    const leftId = Number(left.dataset['noteId']);
    const rightId = Number(right.dataset['noteId']);
    const leftPane = this.tabs.panes.find(p => p.tab.id === leftId);
    const rightPane = this.tabs.panes.find(p => p.tab.id === rightId);
    const leftMin = this.tabs.columnMinWidth(leftPane?.tab);
    const rightMin = this.tabs.columnMinWidth(rightPane?.tab);
    const a = left.offsetWidth;
    const b = right.offsetWidth;
    if (a + b <= leftMin + rightMin) return;
    this.stopResize?.();
    const all = Array.from(this.columns.nativeElement.querySelectorAll<HTMLElement>(':scope > .column'));
    const widths = all.map(el => el.getBoundingClientRect().width);
    all.forEach((el, i) => el.style.flexGrow = String(widths[i]));
    this.zone.runOutsideAngular(() => {
      const move = (e: PointerEvent) => {
        const dx = Math.max(leftMin - a, Math.min(b - rightMin, e.clientX - event.clientX));
        left.style.flexGrow = String(a + dx);
        right.style.flexGrow = String(b - dx);
      };
      const stop = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('lostpointercapture', stop);
        this.stopResize = undefined;
      };
      handle.setPointerCapture(event.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('lostpointercapture', stop);
      this.stopResize = stop;
    });
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.flashRaf);
    if (this.flashDelayTimer) {
      clearTimeout(this.flashDelayTimer);
      this.flashDelayTimer = null;
    }
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.stopResize?.();
    this.subscriptions.unsubscribe();
  }
}
