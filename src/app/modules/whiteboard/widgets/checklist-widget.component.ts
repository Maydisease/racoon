import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {ChecklistItem, ChecklistNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-checklist-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-cl-card">
      <div class="wb-cl-head" [style.border-top-color]="data.accent || '#4AD2A2'">
        @if (editing) {
          <input
            class="wb-cl-title-input"
            [value]="data.title"
            [placeholder]="'whiteboard.checklist.titlePlaceholder' | t"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (input)="onTitleInput($event)"
            (keydown.escape)="editingChange.emit(false)"
          />
        } @else {
          <span class="wb-cl-title">{{ data.title || ('whiteboard.widgetType.checklist' | t) }}</span>
        }
        <span class="wb-cl-progress">{{ doneCount }}/{{ items.length }}</span>
      </div>

      <div class="wb-cl-bar">
        <div
          class="wb-cl-bar-fill"
          [style.width.%]="progressPercent"
          [style.background]="data.accent || '#4AD2A2'"
        ></div>
      </div>

      <div class="wb-cl-list" (wheel)="onListWheel($event)" (scroll)="onListScroll($event)">
        @for (item of visibleItems; track item.id) {
          <div class="wb-cl-row" [class.done]="item.done">
            <button
              type="button"
              class="wb-cl-check"
              [class.checked]="item.done"
              [style.border-color]="item.done ? (data.accent || '#4AD2A2') : ''"
              [style.background]="item.done ? (data.accent || '#4AD2A2') : ''"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (click)="toggleItem(item, $event)"
            >
              @if (item.done) {
                <svg viewBox="0 0 12 12" fill="none" stroke="#11161C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M2.5 6.2 5 8.7 9.5 3.6"/>
                </svg>
              }
            </button>
            <input
              class="wb-cl-item-input"
              [value]="item.text"
              [placeholder]="'whiteboard.checklist.itemPlaceholder' | t"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (input)="onItemText(item, $event)"
              (keydown.enter)="addItemAfter(item, $event)"
            />
            <button
              type="button"
              class="wb-cl-del"
              [title]="'whiteboard.checklist.deleteItem' | t"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (click)="removeItem(item, $event)"
            >×</button>
          </div>
        }
        @if (items.length > visibleLimit) {
          <button
            type="button"
            class="wb-cl-more"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (click)="loadMoreItems($event)"
          >{{ 'whiteboard.checklist.loadMore' | t:{shown: visibleLimit, total: items.length} }}</button>
        }
      </div>

      <button
        type="button"
        class="wb-cl-add"
        (pointerdown)="$event.stopPropagation()"
        (mousedown)="$event.stopPropagation()"
        (click)="addItem($event)"
      >
        {{ 'whiteboard.checklist.addItem' | t }}
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-cl-card {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: linear-gradient(180deg, var(--rc-pane, #242830) 0%, var(--rc-pane, #1E2128) 100%);
      border: 1px solid rgba(var(--rc-ink-rgb), .11);
      box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(.38 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .06);
      overflow: hidden;
      box-sizing: border-box;
    }
    .wb-cl-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 13px 8px;
      border-top: 3px solid #4AD2A2;
      flex-shrink: 0;
    }
    .wb-cl-title {
      flex: 1;
      min-width: 0;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-ink, #EEF3FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-cl-title-input {
      flex: 1;
      min-width: 0;
      background: rgba(var(--rc-ink-rgb), .07);
      border: 1px solid rgba(var(--rc-ink-rgb), .16);
      border-radius: 5px;
      padding: 2px 7px;
      color: var(--rc-text-primary);
      font-size: 13px;
      font-weight: 600;
      outline: none;
      user-select: text;
      -webkit-user-select: text;
    }
    .wb-cl-progress {
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), .72);
      flex-shrink: 0;
    }
    .wb-cl-bar {
      height: 2.5px;
      margin: 0 13px 6px;
      border-radius: 99px;
      background: rgba(var(--rc-ink-rgb), .08);
      overflow: hidden;
      flex-shrink: 0;
    }
    .wb-cl-bar-fill {
      height: 100%;
      border-radius: 99px;
      transition: width .2s ease;
    }
    .wb-cl-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      contain: strict;
      padding: 4px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .wb-cl-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 5px;
      border-radius: 7px;
      content-visibility: auto;
      contain-intrinsic-size: auto 30px;

      &:hover {
        background: rgba(var(--rc-ink-rgb), .04);
      }
      &:hover .wb-cl-del {
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .75);
      }
      &.done .wb-cl-item-input {
        text-decoration: line-through;
        color: rgba(var(--rc-dim-rgb, 186, 198, 218), .48);
      }
    }
    .wb-cl-check {
      width: 16px;
      height: 16px;
      border-radius: 5px;
      border: 1.5px solid rgba(var(--rc-dim-rgb, 203, 213, 225), .42);
      background: transparent;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;

      svg {
        width: 11px;
        height: 11px;
      }
    }
    .wb-cl-item-input {
      flex: 1;
      min-width: 0;
      background: transparent;
      border: none;
      outline: none;
      color: var(--rc-ink, #DCE5F2);
      font-size: 13px;
      line-height: 1.4;
      user-select: text;
      -webkit-user-select: text;
    }
    /* Do NOT transition opacity/transform inside .wb-world: WKWebView transiently promotes .wb-world
       to a GPU layer for the transition duration and blurs all canvas text until demotion. */
    .wb-cl-del {
      width: 18px;
      height: 18px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: transparent;
      font-size: 14px;
      line-height: 1;
      cursor: pointer;
      transition: color .12s ease, background .12s ease;

      &:hover {
        background: rgba(244, 63, 94, .18);
        color: var(--rc-negative, #FDA4AF);
      }
    }
    .wb-cl-more {
      margin: 4px 2px 6px;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid rgba(74, 210, 162, .28);
      background: rgba(74, 210, 162, .1);
      color: var(--rc-positive, #9EEFD1);
      font-size: 11.5px;
      cursor: pointer;

      &:hover {
        background: rgba(74, 210, 162, .18);
      }
    }
    .wb-cl-add {
      height: 30px;
      border: none;
      border-top: 1px solid rgba(var(--rc-ink-rgb), .06);
      background: rgba(var(--rc-ink-rgb), .02);
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), .72);
      font-size: 12px;
      cursor: pointer;
      flex-shrink: 0;
      transition: background .14s ease, color .14s ease;

      &:hover {
        background: var(--rc-hover);
        color: var(--rc-ink, #EFF4FB);
      }
    }
  `],
})
export class ChecklistWidgetComponent implements WhiteboardWidgetComponent<ChecklistNodeData> {
  @Input() node!: WhiteboardNode<ChecklistNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<ChecklistNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  visibleLimit = 40;

  get data(): ChecklistNodeData {
    return this.node.data;
  }

  get items(): ChecklistItem[] {
    return Array.isArray(this.data?.items) ? this.data.items : [];
  }

  get visibleItems(): ChecklistItem[] {
    const all = this.items;
    return all.length > this.visibleLimit ? all.slice(0, this.visibleLimit) : all;
  }

  onListScroll(event: Event): void {
    if (this.items.length <= this.visibleLimit) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      this.visibleLimit += 40;
    }
  }

  loadMoreItems(event: MouseEvent): void {
    event.stopPropagation();
    this.visibleLimit += 80;
  }

  get doneCount(): number {
    return this.items.filter((i) => i.done).length;
  }

  get progressPercent(): number {
    if (!this.items.length) return 0;
    return Math.round((this.doneCount / this.items.length) * 100);
  }

  onTitleInput(event: Event): void {
    this.dataChange.emit({title: (event.target as HTMLInputElement).value});
  }

  toggleItem(item: ChecklistItem, event: MouseEvent): void {
    event.stopPropagation();
    const items = this.items.map((i) => (i.id === item.id ? {...i, done: !i.done} : i));
    this.dataChange.emit({items});
  }

  onItemText(item: ChecklistItem, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    const items = this.items.map((i) => (i.id === item.id ? {...i, text} : i));
    this.dataChange.emit({items});
  }

  addItem(event: MouseEvent): void {
    event.stopPropagation();
    const id = `ci-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    this.dataChange.emit({items: [...this.items, {id, text: '', done: false}]});
  }

  addItemAfter(item: ChecklistItem, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const idx = this.items.findIndex((i) => i.id === item.id);
    const id = `ci-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const next = [...this.items];
    next.splice(idx + 1, 0, {id, text: '', done: false});
    this.dataChange.emit({items: next});
  }

  removeItem(item: ChecklistItem, event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({items: this.items.filter((i) => i.id !== item.id)});
  }

  onListWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    const el = event.currentTarget as HTMLElement | null;
    if (el && el.scrollHeight > el.clientHeight + 2) {
      event.stopPropagation();
    }
  }
}
