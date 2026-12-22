import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import {
  TimelineItem,
  TimelineItemStatus,
  TimelineNodeData,
  WhiteboardNode,
} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';
import {I18nService} from '../../../share/i18n';

const ITEM_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4'];
const STATUS_CYCLE: TimelineItemStatus[] = ['todo', 'doing', 'done'];
const STATUS_KEYS: Record<TimelineItemStatus, string> = {
  todo: 'whiteboard.timeline.status.todo',
  doing: 'whiteboard.timeline.status.doing',
  done: 'whiteboard.timeline.status.done',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

@Component({
  selector: 'wb-timeline-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-tl-card"
      [class.is-editing]="editing"
      [class.is-horizontal]="isHorizontal"
    >
      <!-- Whisper-thin top progress hairline -->
      <div class="wb-tl-prog">
        <div
          class="wb-tl-prog-fill"
          [style.width.%]="progressPercent"
          [style.background]="data.accent || '#3B82F6'"
        ></div>
      </div>

      <!-- Hover-Revealed Frameless Floating Capsule -->
      <div
        class="wb-tl-float"
        (pointerdown)="$event.stopPropagation()"
        (mousedown)="$event.stopPropagation()"
      >
        <button
          type="button"
          class="wb-tl-fbtn"
          [title]="'whiteboard.timeline.addNodeTip' | t"
          (click)="addItem($event)"
        >
          <span>{{ 'whiteboard.timeline.addNode' | t }}</span>
        </button>
        <button
          type="button"
          class="wb-tl-fbtn"
          [title]="(isHorizontal ? 'whiteboard.inspector.switchVerticalTimeline' : 'whiteboard.inspector.switchHorizontalTimeline') | t"
          (click)="toggleOrientation($event)"
        >
          <span>{{ (isHorizontal ? 'whiteboard.timeline.vertical' : 'whiteboard.timeline.horizontal') | t }}</span>
        </button>
        <button
          type="button"
          class="wb-tl-fmode"
          [class.active]="editing"
          (click)="toggleEdit($event)"
        >
          {{ (editing ? 'common.done' : 'common.edit') | t }}
        </button>
      </div>

      <!-- Minimalist Inline Title -->
      @if (editing || data.title) {
        <div class="wb-tl-title-bar">
          @if (editing) {
            <input
              type="text"
              class="wb-tl-title-input"
              [value]="data.title || ''"
              [placeholder]="'whiteboard.timeline.titlePlaceholder' | t"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (input)="onTitleInput($event)"
              (keydown.escape)="editingChange.emit(false)"
            />
          } @else {
            <span class="wb-tl-title-text">{{ data.title }}</span>
            <span class="wb-tl-count">{{ doneCount }}/{{ items.length }}</span>
          }
        </div>
      }

      <!-- Timeline Track Viewport -->
      <div class="wb-tl-viewport" (wheel)="onScrollWheel($event)">
        <div class="wb-tl-track" [class.horizontal]="isHorizontal">
          @for (item of items; track item.id; let i = $index; let last = $last) {
            <div class="wb-tl-node" [class.is-done]="item.status === 'done'" [class.is-doing]="item.status === 'doing'">
              <!-- Spine & Status Dot -->
              <div class="wb-tl-axis">
                <button
                  type="button"
                  class="wb-tl-dot"
                  [class.done]="item.status === 'done'"
                  [class.doing]="item.status === 'doing'"
                  [style.--dot-c]="item.color || data.accent || '#3B82F6'"
                  [attr.title]="'whiteboard.timeline.cycleStatusTip' | t:{status: statusLabel(item.status)}"
                  (pointerdown)="$event.stopPropagation()"
                  (mousedown)="$event.stopPropagation()"
                  (click)="cycleStatus(item.id, $event)"
                >
                  @if (item.status === 'done') {
                    <svg viewBox="0 0 12 12" fill="none" stroke="#0F141C" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M2.5 6.2 5 8.7 9.5 3.6"/>
                    </svg>
                  } @else if (item.status === 'doing') {
                    <span class="wb-tl-dot-core"></span>
                  }
                </button>
                @if (!last) {
                  <div class="wb-tl-line" [class.done]="item.status === 'done'"></div>
                }
              </div>

              <!-- Content -->
              <div class="wb-tl-content">
                <div class="wb-tl-row-top">
                  @if (editing) {
                    <input
                      type="text"
                      class="wb-tl-date-input"
                      [value]="item.date"
                      [placeholder]="'whiteboard.timeline.datePlaceholder' | t"
                      (pointerdown)="$event.stopPropagation()"
                      (mousedown)="$event.stopPropagation()"
                      (input)="updateItem(item.id, {date: $any($event.target).value})"
                      (keydown.escape)="editingChange.emit(false)"
                    />
                    <div
                      class="wb-tl-item-acts"
                      (pointerdown)="$event.stopPropagation()"
                      (mousedown)="$event.stopPropagation()"
                    >
                      <button type="button" class="wb-tl-ibtn" [title]="'whiteboard.timeline.changeColorTip' | t" (click)="cycleItemColor(item.id, $event)">
                        <span class="wb-tl-color-dot" [style.background]="item.color || '#3B82F6'"></span>
                      </button>
                      @if (i > 0) {
                        <button type="button" class="wb-tl-ibtn" [title]="'whiteboard.timeline.moveBackTip' | t" (click)="moveItem(i, -1, $event)">
                          {{ isHorizontal ? '←' : '↑' }}
                        </button>
                      }
                      @if (!last) {
                        <button type="button" class="wb-tl-ibtn" [title]="'whiteboard.timeline.moveForwardTip' | t" (click)="moveItem(i, 1, $event)">
                          {{ isHorizontal ? '→' : '↓' }}
                        </button>
                      }
                      <button type="button" class="wb-tl-ibtn danger" [title]="'common.delete' | t" (click)="deleteItem(item.id, $event)">×</button>
                    </div>
                  } @else {
                    <span class="wb-tl-date" [style.color]="item.color || data.accent || '#60A5FA'">
                      {{ item.date || ('whiteboard.timeline.phaseIndexed' | t:{index: i + 1}) }}
                    </span>
                    @if (item.status === 'doing') {
                      <span class="wb-tl-pill">{{ 'whiteboard.timeline.status.doing' | t }}</span>
                    }
                  }
                </div>

                @if (editing) {
                  <input
                    type="text"
                    class="wb-tl-name-input"
                    [value]="item.title"
                    [placeholder]="'whiteboard.timeline.nodeTitlePlaceholder' | t"
                    (pointerdown)="$event.stopPropagation()"
                    (mousedown)="$event.stopPropagation()"
                    (input)="updateItem(item.id, {title: $any($event.target).value})"
                    (keydown.escape)="editingChange.emit(false)"
                  />
                  <input
                    type="text"
                    class="wb-tl-detail-input"
                    [value]="item.detail || ''"
                    [placeholder]="'whiteboard.timeline.nodeDetailPlaceholder' | t"
                    (pointerdown)="$event.stopPropagation()"
                    (mousedown)="$event.stopPropagation()"
                    (input)="updateItem(item.id, {detail: $any($event.target).value})"
                    (keydown.escape)="editingChange.emit(false)"
                  />
                } @else {
                  <div class="wb-tl-name">{{ item.title || ('whiteboard.untitledNode' | t) }}</div>
                  @if (item.detail) {
                    <div class="wb-tl-detail">{{ item.detail }}</div>
                  }
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-tl-card {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: rgba(var(--rc-layer-rgb, 25, 29, 37), 0.94);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength))), 0 0 0 1px rgba(255, 255, 255, 0.07);
      overflow: hidden;
      box-sizing: border-box;
      transition: box-shadow 0.18s ease;

      &.is-editing {
        box-shadow: 0 14px 34px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))), 0 0 0 1.5px rgba(96, 165, 250, 0.52);
      }

      &:hover .wb-tl-float,
      &.is-editing .wb-tl-float {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
    }
    .wb-tl-prog {
      height: 2px;
      width: 100%;
      background: rgba(var(--rc-ink-rgb), 0.05);
      flex-shrink: 0;
    }
    .wb-tl-prog-fill {
      height: 100%;
      transition: width 0.25s ease;
    }
    .wb-tl-float {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 15;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px 4px;
      border-radius: 9px;
      background: rgba(var(--rc-layer-rgb, 18, 22, 30), 0.84);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.12);
      box-shadow: 0 6px 18px rgba(var(--rc-shadow-rgb), calc(0.34 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      opacity: 0;
      transform: translateY(-4px);
      pointer-events: none;
      transition: opacity 0.16s ease, transform 0.16s ease;
    }
    .wb-tl-fbtn {
      height: 23px;
      padding: 0 7px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 214, 224, 240), 0.84);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.12);
        color: var(--rc-ink, #FFFFFF);
      }
    }
    .wb-tl-fmode {
      height: 23px;
      padding: 0 9px;
      border: none;
      border-radius: 6px;
      background: rgba(var(--rc-ink-rgb), 0.12);
      color: var(--rc-text-primary);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.2);
      }
      &.active {
        background: #3B82F6;
        color: #FFFFFF;
      }
    }
    .wb-tl-title-bar {
      padding: 10px 14px 4px;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .wb-tl-title-text {
      flex: 1;
      min-width: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--rc-ink, #EEF3FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-tl-count {
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.56);
    }
    .wb-tl-title-input {
      width: calc(100% - 148px);
      min-width: 100px;
      background: transparent;
      border: none;
      border-radius: 5px;
      padding: 2px 5px;
      margin-left: -5px;
      color: var(--rc-text-primary);
      font-size: 13px;
      font-weight: 600;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        background: rgba(var(--rc-ink-rgb), 0.07);
      }
    }
    .wb-tl-viewport {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding: 10px 14px 12px;

      &::-webkit-scrollbar {
        width: 5px;
        height: 5px;
      }
      &::-webkit-scrollbar-track {
        background: transparent;
      }
      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: rgba(var(--rc-ink-rgb), 0.16);
      }
    }

    /* Vertical Track */
    .wb-tl-track {
      display: flex;
      flex-direction: column;
    }
    .wb-tl-node {
      display: flex;
      gap: 11px;
      min-height: 52px;

      &.is-done .wb-tl-name {
        color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.56);
      }
    }
    .wb-tl-axis {
      display: flex;
      flex-direction: column;
      align-items: center;
      flex-shrink: 0;
      padding-top: 2px;
    }
    .wb-tl-dot {
      width: 15px;
      height: 15px;
      padding: 0;
      border-radius: 50%;
      border: 2px solid var(--dot-c, #3B82F6);
      background: var(--rc-pane, rgba(25, 29, 37, 1));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: transform 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;

      &:hover {
        transform: scale(1.15);
      }

      &.done {
        background: var(--dot-c, #10B981);
        border-color: var(--dot-c, #10B981);
      }

      &.doing {
        box-shadow: 0 0 0 3.5px color-mix(in srgb, var(--dot-c, #3B82F6) 28%, transparent);
      }

      svg {
        width: 9.5px;
        height: 9.5px;
      }
    }
    .wb-tl-dot-core {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--dot-c, #3B82F6);
    }
    .wb-tl-line {
      width: 1.5px;
      flex: 1;
      min-height: 22px;
      margin: 4px 0;
      background: rgba(var(--rc-ink-rgb), 0.12);

      &.done {
        background: rgba(74, 210, 162, 0.45);
      }
    }
    .wb-tl-content {
      flex: 1;
      min-width: 0;
      padding-bottom: 14px;
    }
    .wb-tl-row-top {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 2px;
    }
    .wb-tl-date {
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
    }
    .wb-tl-pill {
      padding: 0 5px;
      height: 16px;
      line-height: 16px;
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.22);
      color: var(--rc-link, #93C5FD);
      font-size: 9.5px;
      font-weight: 500;
    }
    .wb-tl-name {
      font-size: 13px;
      font-weight: 500;
      color: var(--rc-ink, #EEF3FA);
      line-height: 1.4;
      word-break: break-word;
    }
    .wb-tl-detail {
      margin-top: 2px;
      font-size: 11.5px;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.65);
      line-height: 1.45;
      word-break: break-word;
    }

    /* Horizontal Track */
    .wb-tl-track.horizontal {
      flex-direction: row;
      align-items: flex-start;
      min-width: max-content;
      padding-top: 6px;

      .wb-tl-node {
        flex-direction: column;
        gap: 10px;
        width: 164px;
        min-height: 0;
        flex-shrink: 0;
      }

      .wb-tl-axis {
        flex-direction: row;
        width: 100%;
        padding-top: 0;
      }

      .wb-tl-line {
        height: 1.5px;
        width: auto;
        min-height: 0;
        flex: 1;
        margin: 0 6px;
      }

      .wb-tl-content {
        padding-right: 12px;
        padding-bottom: 4px;
      }
    }

    /* Inline Inputs */
    .wb-tl-date-input,
    .wb-tl-name-input,
    .wb-tl-detail-input {
      width: 100%;
      box-sizing: border-box;
      border: none;
      border-radius: 4px;
      padding: 2px 5px;
      margin-left: -5px;
      background: transparent;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        background: rgba(var(--rc-ink-rgb), 0.08);
      }
    }
    .wb-tl-date-input {
      flex: 1;
      min-width: 50px;
      font-size: 11px;
      font-weight: 600;
      color: var(--rc-link, #93C5FD);
    }
    .wb-tl-name-input {
      font-size: 13px;
      font-weight: 500;
      color: var(--rc-text-primary);
    }
    .wb-tl-detail-input {
      margin-top: 1px;
      font-size: 11.5px;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.72);
    }
    .wb-tl-item-acts {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .wb-tl-ibtn {
      width: 18px;
      height: 18px;
      padding: 0;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.62);
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.1);
        color: var(--rc-ink, #FFFFFF);
      }
      &.danger:hover {
        background: rgba(244, 63, 94, 0.2);
        color: var(--rc-negative, #FDA4AF);
      }
    }
    .wb-tl-color-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  `],
})
export class TimelineWidgetComponent implements WhiteboardWidgetComponent<TimelineNodeData> {
  @Input() node!: WhiteboardNode<TimelineNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<TimelineNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  constructor(private i18n: I18nService) {}

  get data(): TimelineNodeData {
    return this.node?.data || ({} as TimelineNodeData);
  }

  get items(): TimelineItem[] {
    return Array.isArray(this.data.items) ? this.data.items : [];
  }

  get isHorizontal(): boolean {
    return this.data.orientation === 'horizontal';
  }

  get doneCount(): number {
    return this.items.filter((i) => i.status === 'done').length;
  }

  get progressPercent(): number {
    if (!this.items.length) return 0;
    return Math.round((this.doneCount / this.items.length) * 100);
  }

  statusLabel(status: TimelineItemStatus): string {
    return this.i18n.t(STATUS_KEYS[status] || 'whiteboard.timeline.status.todo');
  }

  onScrollWheel(event: WheelEvent): void {
    if (!this.editing) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
      event.stopPropagation();
    }
  }

  toggleEdit(event: MouseEvent): void {
    event.stopPropagation();
    this.editingChange.emit(!this.editing);
  }

  onTitleInput(event: Event): void {
    this.dataChange.emit({title: (event.target as HTMLInputElement).value});
  }

  toggleOrientation(event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({
      orientation: this.isHorizontal ? 'vertical' : 'horizontal',
    });
  }

  addItem(event: MouseEvent): void {
    event.stopPropagation();
    const idx = this.items.length;
    const item: TimelineItem = {
      id: makeId('tl'),
      date: this.i18n.t('whiteboard.timeline.phaseIndexed', {index: idx + 1}),
      title: this.i18n.t('whiteboard.timeline.newNodeTitle'),
      detail: '',
      status: 'todo',
      color: ITEM_COLORS[idx % ITEM_COLORS.length],
    };
    this.dataChange.emit({items: [...this.items, item]});
  }

  updateItem(id: string, patch: Partial<TimelineItem>): void {
    this.dataChange.emit({
      items: this.items.map((it) => (it.id === id ? {...it, ...patch} : it)),
    });
  }

  cycleStatus(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const cur = this.items.find((it) => it.id === id);
    if (!cur) return;
    const nextStatus = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur.status) + 1) % STATUS_CYCLE.length];
    this.updateItem(id, {status: nextStatus});
  }

  cycleItemColor(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const cur = this.items.find((it) => it.id === id);
    if (!cur) return;
    const idx = ITEM_COLORS.indexOf(cur.color);
    const nextColor = ITEM_COLORS[(idx + 1) % ITEM_COLORS.length];
    this.updateItem(id, {color: nextColor});
  }

  moveItem(index: number, delta: number, event: MouseEvent): void {
    event.stopPropagation();
    const target = index + delta;
    if (target < 0 || target >= this.items.length) return;
    const next = [...this.items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    this.dataChange.emit({items: next});
  }

  deleteItem(id: string, event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({items: this.items.filter((it) => it.id !== id)});
  }
}
