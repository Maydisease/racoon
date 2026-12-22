import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import {
  TableColumnDef,
  TableColumnType,
  TableNodeData,
  TableRowItem,
  WhiteboardNode,
} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';
import {getIntlLocale, I18nService} from '../../../share/i18n';

interface TagPreset {
  labelKey: string;
  aliases: string[];
  bg: string;
  color: string;
}

const TAG_PRESETS: TagPreset[] = [
  {labelKey: 'whiteboard.table.tag.todo', aliases: ['待开始', '待開始', 'To Do'], bg: 'rgba(148, 163, 184, 0.18)', color: '#CBD5E1'},
  {labelKey: 'whiteboard.table.tag.doing', aliases: ['进行中', '進行中', 'In Progress'], bg: 'rgba(59, 130, 246, 0.22)', color: '#93C5FD'},
  {labelKey: 'whiteboard.table.tag.done', aliases: ['已完成', 'Done'], bg: 'rgba(16, 185, 129, 0.22)', color: '#6EE7B7'},
  {labelKey: 'whiteboard.table.tag.high', aliases: ['高优', '高優', 'High'], bg: 'rgba(245, 158, 11, 0.22)', color: '#FCD34D'},
  {labelKey: 'whiteboard.table.tag.blocked', aliases: ['阻塞', 'Blocked'], bg: 'rgba(244, 63, 94, 0.22)', color: '#FDA4AF'},
];

const COL_TYPE_ORDER: TableColumnType[] = ['text', 'number', 'tag', 'check'];
const COL_TYPE_KEYS: Record<TableColumnType, string> = {
  text: 'whiteboard.table.colType.text',
  number: 'whiteboard.table.colType.number',
  tag: 'whiteboard.table.colType.tag',
  check: 'whiteboard.table.colType.check',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

@Component({
  selector: 'wb-table-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-tbl-card" [class.is-editing]="editing">
      <!-- Hover-Revealed Frameless Floating Capsule -->
      <div
        class="wb-tbl-float"
        (pointerdown)="$event.stopPropagation()"
        (mousedown)="$event.stopPropagation()"
      >
        <button
          type="button"
          class="wb-tbl-fbtn"
          [title]="'whiteboard.table.addColTip' | t"
          (click)="addColumn($event)"
        >
          <span>{{ 'whiteboard.table.addCol' | t }}</span>
        </button>
        <button
          type="button"
          class="wb-tbl-fbtn"
          [title]="'whiteboard.table.addRowTip' | t"
          (click)="addRow($event)"
        >
          <span>{{ 'whiteboard.table.addRow' | t }}</span>
        </button>
        <button
          type="button"
          class="wb-tbl-fbtn"
          [class.active]="data.showSummary !== false"
          [title]="'whiteboard.table.toggleSummaryTip' | t"
          (click)="toggleSummary($event)"
        >
          <span>Σ</span>
        </button>
        <button
          type="button"
          class="wb-tbl-fmode"
          [class.active]="editing"
          (click)="toggleEdit($event)"
        >
          {{ (editing ? 'common.done' : 'common.edit') | t }}
        </button>
      </div>

      <!-- Subtle Minimalist Inline Title Row (blends right into table surface) -->
      @if (editing || data.title) {
        <div class="wb-tbl-title-bar">
          @if (editing) {
            <input
              type="text"
              class="wb-tbl-title-input"
              [value]="data.title || ''"
              [placeholder]="'whiteboard.table.titlePlaceholder' | t"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (input)="onTitleInput($event)"
              (keydown.escape)="editingChange.emit(false)"
            />
          } @else {
            <span class="wb-tbl-title-text">{{ data.title }}</span>
          }
        </div>
      }

      <!-- Table Scroll Viewport -->
      <div
        class="wb-tbl-scroll"
        (wheel)="onScrollWheel($event)"
      >
        <table class="wb-tbl">
          <thead>
            <tr>
              @for (col of columns; track col.id; let ci = $index) {
                <th [class.is-num]="col.type === 'number'" [class.is-check]="col.type === 'check'">
                  <div class="wb-tbl-th-inner">
                    @if (editing) {
                      <input
                        type="text"
                        class="wb-tbl-th-input"
                        [value]="col.name"
                        [placeholder]="'whiteboard.table.colNamePlaceholder' | t"
                        (pointerdown)="$event.stopPropagation()"
                        (mousedown)="$event.stopPropagation()"
                        (input)="renameColumn(col.id, $any($event.target).value)"
                        (keydown.escape)="editingChange.emit(false)"
                      />
                      <button
                        type="button"
                        class="wb-tbl-type-chip"
                        [title]="'whiteboard.table.switchColTypeTip' | t:{type: typeLabel(col.type)}"
                        (pointerdown)="$event.stopPropagation()"
                        (mousedown)="$event.stopPropagation()"
                        (click)="cycleColumnType(col.id, $event)"
                      >
                        {{ typeLabel(col.type) }}
                      </button>
                      @if (columns.length > 1) {
                        <button
                          type="button"
                          class="wb-tbl-col-del"
                          [title]="'whiteboard.table.deleteColTip' | t"
                          (pointerdown)="$event.stopPropagation()"
                          (mousedown)="$event.stopPropagation()"
                          (click)="deleteColumn(col.id, $event)"
                        >×</button>
                      }
                    } @else {
                      <span class="wb-tbl-th-label">{{ col.name || ('whiteboard.table.colIndexed' | t:{index: ci + 1}) }}</span>
                    }
                  </div>
                </th>
              }
              @if (editing) {
                <th class="wb-tbl-act-col"></th>
              }
            </tr>
          </thead>

          <tbody>
            @for (row of rows; track row.id; let ri = $index) {
              <tr>
                @for (col of columns; track col.id; let ci = $index) {
                  <td
                    [class.is-num]="col.type === 'number'"
                    [class.is-check]="col.type === 'check'"
                    [class.is-tag]="col.type === 'tag'"
                  >
                    @switch (col.type) {
                      @case ('check') {
                        <button
                          type="button"
                          class="wb-tbl-check"
                          [class.checked]="isChecked(row, col.id)"
                          [style.border-color]="isChecked(row, col.id) ? (data.accent || '#4AD2A2') : ''"
                          [style.background]="isChecked(row, col.id) ? (data.accent || '#4AD2A2') : ''"
                          (pointerdown)="$event.stopPropagation()"
                          (mousedown)="$event.stopPropagation()"
                          (click)="toggleCheckCell(row.id, col.id, $event)"
                        >
                          @if (isChecked(row, col.id)) {
                            <svg viewBox="0 0 12 12" fill="none" stroke="#11161C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                              <path d="M2.5 6.2 5 8.7 9.5 3.6"/>
                            </svg>
                          }
                        </button>
                      }

                      @case ('tag') {
                        <button
                          type="button"
                          class="wb-tbl-tag"
                          [style.background]="tagStyle(row.cells[col.id]).bg"
                          [style.color]="tagStyle(row.cells[col.id]).color"
                          [title]="'whiteboard.table.cycleTagTip' | t"
                          (pointerdown)="$event.stopPropagation()"
                          (mousedown)="$event.stopPropagation()"
                          (click)="cycleTagCell(row.id, col.id, $event)"
                        >
                          {{ row.cells[col.id] || ('whiteboard.table.tag.todo' | t) }}
                        </button>
                      }

                      @default {
                        @if (editing) {
                          <input
                            type="text"
                            class="wb-tbl-cell-input"
                            [class.is-num]="col.type === 'number'"
                            [value]="row.cells[col.id] || ''"
                            [placeholder]="col.type === 'number' ? '0' : ''"
                            (pointerdown)="$event.stopPropagation()"
                            (mousedown)="$event.stopPropagation()"
                            (input)="updateCell(row.id, col.id, $any($event.target).value)"
                            (paste)="onCellPaste(ri, ci, $event)"
                            (keydown.escape)="editingChange.emit(false)"
                          />
                        } @else {
                          <span class="wb-tbl-cell-text" [class.is-num]="col.type === 'number'">
                            {{ row.cells[col.id] || '' }}
                          </span>
                        }
                      }
                    }
                  </td>
                }

                @if (editing) {
                  <td class="wb-tbl-act-col">
                    <button
                      type="button"
                      class="wb-tbl-row-del"
                      [title]="'whiteboard.table.deleteRowTip' | t"
                      (pointerdown)="$event.stopPropagation()"
                      (mousedown)="$event.stopPropagation()"
                      (click)="deleteRow(row.id, $event)"
                    >×</button>
                  </td>
                }
              </tr>
            }
          </tbody>

          @if (showSummaryFooter) {
            <tfoot>
              <tr>
                @for (col of columns; track col.id; let ci = $index) {
                  <td [class.is-num]="col.type === 'number'" [class.is-check]="col.type === 'check'">
                    @if (col.type === 'number') {
                      <span class="wb-tbl-sum-val">{{ formatColumnSum(col.id) }}</span>
                    } @else if (col.type === 'check') {
                      <span class="wb-tbl-sum-muted">{{ countColumnChecked(col.id) }}/{{ rows.length }}</span>
                    } @else if (ci === 0) {
                      <span class="wb-tbl-sum-muted">{{ 'whiteboard.table.totalRows' | t:{count: rows.length} }}</span>
                    }
                  </td>
                }
                @if (editing) {
                  <td class="wb-tbl-act-col"></td>
                }
              </tr>
            </tfoot>
          }
        </table>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-tbl-card {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: rgba(var(--rc-layer-rgb, 26, 30, 38), 0.94);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength))), 0 0 0 1px rgba(255, 255, 255, 0.07);
      overflow: hidden;
      box-sizing: border-box;
      transition: box-shadow 0.18s ease;

      &.is-editing {
        box-shadow: 0 14px 34px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))), 0 0 0 1.5px rgba(96, 165, 250, 0.52);
      }

      &:hover .wb-tbl-float,
      &.is-editing .wb-tbl-float {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
    }
    .wb-tbl-float {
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
    .wb-tbl-fbtn {
      height: 23px;
      padding: 0 7px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 214, 224, 240), 0.84);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.12);
        color: var(--rc-ink, #FFFFFF);
      }

      &.active {
        background: rgba(96, 165, 250, 0.24);
        color: var(--rc-link, #93C5FD);
      }
    }
    .wb-tbl-fmode {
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
    .wb-tbl-title-bar {
      padding: 11px 14px 4px;
      flex-shrink: 0;
    }
    .wb-tbl-title-text {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--rc-ink, #EEF3FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-tbl-title-input {
      width: calc(100% - 148px);
      min-width: 110px;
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
    .wb-tbl-scroll {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding: 4px 0 6px;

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
    .wb-tbl {
      width: 100%;
      border-collapse: collapse;
      table-layout: auto;
      font-size: 12.5px;
      color: var(--rc-ink, #DCE5F2);
    }
    .wb-tbl thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: rgba(var(--rc-layer-rgb, 26, 30, 38), 0.96);
      padding: 7px 11px;
      text-align: left;
      font-size: 11.5px;
      font-weight: 600;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.72);
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.09);
      white-space: nowrap;

      &.is-num {
        text-align: right;
      }
      &.is-check {
        text-align: center;
        width: 52px;
      }
    }
    .wb-tbl-th-inner {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .wb-tbl thead th.is-num .wb-tbl-th-inner {
      justify-content: flex-end;
    }
    .wb-tbl thead th.is-check .wb-tbl-th-inner {
      justify-content: center;
    }
    .wb-tbl-th-label {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wb-tbl-th-input {
      width: 100%;
      min-width: 44px;
      background: transparent;
      border: none;
      border-radius: 4px;
      padding: 2px 4px;
      margin: -2px -4px;
      color: var(--rc-ink, #E2E8F0);
      font-size: 11.5px;
      font-weight: 600;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        background: rgba(var(--rc-ink-rgb), 0.08);
      }
    }
    .wb-tbl-type-chip {
      flex-shrink: 0;
      height: 17px;
      padding: 0 4px;
      border-radius: 4px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-ink-rgb), 0.06);
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.78);
      font-size: 9.5px;
      cursor: pointer;

      &:hover {
        background: rgba(96, 165, 250, 0.24);
        color: var(--rc-link, #93C5FD);
      }
    }
    .wb-tbl-col-del,
    .wb-tbl-row-del {
      width: 18px;
      height: 18px;
      padding: 0;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.45);
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
      flex-shrink: 0;

      &:hover {
        background: rgba(244, 63, 94, 0.2);
        color: var(--rc-negative, #FDA4AF);
      }
    }
    .wb-tbl tbody tr {
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.05);
      transition: background 0.1s ease;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.03);
      }
    }
    .wb-tbl tbody td {
      padding: 6px 11px;
      vertical-align: middle;

      &.is-num {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      &.is-check {
        text-align: center;
      }
    }
    .wb-tbl-act-col {
      width: 26px;
      padding: 4px 6px 4px 0 !important;
      text-align: center;
    }
    .wb-tbl-cell-text {
      display: block;
      min-height: 18px;
      line-height: 1.45;
      color: var(--rc-ink, #DCE5F2);
      word-break: break-word;

      &.is-num {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 12px;
        color: var(--rc-ink, #E2ECFA);
      }
    }
    .wb-tbl-cell-input {
      width: 100%;
      min-width: 40px;
      box-sizing: border-box;
      border: none;
      border-radius: 4px;
      padding: 2px 4px;
      margin: -2px -4px;
      background: transparent;
      color: var(--rc-ink, #F1F5F9);
      font-size: 12.5px;
      line-height: 1.4;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &.is-num {
        text-align: right;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 12px;
      }

      &:focus {
        background: rgba(var(--rc-ink-rgb), 0.08);
      }
    }
    .wb-tbl-check {
      width: 16px;
      height: 16px;
      padding: 0;
      border-radius: 4.5px;
      border: 1.5px solid rgba(var(--rc-dim-rgb, 203, 213, 225), 0.42);
      background: transparent;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      svg {
        width: 10.5px;
        height: 10.5px;
      }
    }
    .wb-tbl-tag {
      display: inline-flex;
      align-items: center;
      height: 21px;
      padding: 0 8px;
      border: none;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
      transition: filter 0.12s ease;

      &:hover {
        filter: brightness(1.12);
      }
    }
    .wb-tbl tfoot td {
      padding: 7px 11px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), 0.09);
      background: rgba(var(--rc-ink-rgb), 0.02);
      font-size: 11.5px;

      &.is-num {
        text-align: right;
      }
      &.is-check {
        text-align: center;
      }
    }
    .wb-tbl-sum-val {
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      font-weight: 600;
      color: var(--rc-link, #93C5FD);
      font-variant-numeric: tabular-nums;
    }
    .wb-tbl-sum-muted {
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.56);
      font-variant-numeric: tabular-nums;
    }
  `],
})
export class TableWidgetComponent implements WhiteboardWidgetComponent<TableNodeData> {
  @Input() node!: WhiteboardNode<TableNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<TableNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  constructor(private i18n: I18nService) {}

  get data(): TableNodeData {
    return this.node?.data || ({} as TableNodeData);
  }

  get columns(): TableColumnDef[] {
    return Array.isArray(this.data.columns) ? this.data.columns : [];
  }

  get rows(): TableRowItem[] {
    return Array.isArray(this.data.rows) ? this.data.rows : [];
  }

  get showSummaryFooter(): boolean {
    return this.data.showSummary !== false && this.rows.length > 0;
  }

  typeLabel(t: TableColumnType): string {
    return this.i18n.t(COL_TYPE_KEYS[t] || 'whiteboard.table.colType.text');
  }

  tagStyle(val?: string): TagPreset {
    const clean = (val || '').trim();
    const found = TAG_PRESETS.find((p) => p.aliases.includes(clean));
    if (found) return found;
    if (!clean) return TAG_PRESETS[0];
    let hash = 0;
    for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) | 0;
    return TAG_PRESETS[Math.abs(hash) % TAG_PRESETS.length];
  }

  isChecked(row: TableRowItem, colId: string): boolean {
    const v = (row.cells?.[colId] || '').toLowerCase();
    return v === '1' || v === 'true' || v === 'yes' || v === '✓';
  }

  formatColumnSum(colId: string): string {
    let sum = 0;
    for (const r of this.rows) {
      const raw = String(r.cells?.[colId] || '').replace(/[,¥$￥\s]/g, '');
      const num = parseFloat(raw);
      if (Number.isFinite(num)) sum += num;
    }
    const rounded = Math.round(sum * 100) / 100;
    return rounded.toLocaleString(getIntlLocale());
  }

  countColumnChecked(colId: string): number {
    return this.rows.filter((r) => this.isChecked(r, colId)).length;
  }

  onScrollWheel(event: WheelEvent): void {
    if (!this.editing) return;
    const el = event.currentTarget as HTMLElement;
    const canScrollY = el.scrollHeight > el.clientHeight + 1;
    const canScrollX = el.scrollWidth > el.clientWidth + 1;
    if (canScrollY || canScrollX) {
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

  toggleSummary(event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({showSummary: this.data.showSummary === false});
  }

  addColumn(event: MouseEvent): void {
    event.stopPropagation();
    const col: TableColumnDef = {
      id: makeId('col'),
      name: this.i18n.t('whiteboard.table.colIndexed', {index: this.columns.length + 1}),
      type: 'text',
    };
    this.dataChange.emit({columns: [...this.columns, col]});
  }

  renameColumn(colId: string, name: string): void {
    this.dataChange.emit({
      columns: this.columns.map((c) => (c.id === colId ? {...c, name} : c)),
    });
  }

  cycleColumnType(colId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({
      columns: this.columns.map((c) => {
        if (c.id !== colId) return c;
        const idx = COL_TYPE_ORDER.indexOf(c.type);
        const nextType = COL_TYPE_ORDER[(idx + 1) % COL_TYPE_ORDER.length];
        return {...c, type: nextType};
      }),
    });
  }

  deleteColumn(colId: string, event: MouseEvent): void {
    event.stopPropagation();
    if (this.columns.length <= 1) return;
    const nextCols = this.columns.filter((c) => c.id !== colId);
    const nextRows = this.rows.map((r) => {
      const cells = {...r.cells};
      delete cells[colId];
      return {...r, cells};
    });
    this.dataChange.emit({columns: nextCols, rows: nextRows});
  }

  addRow(event: MouseEvent): void {
    event.stopPropagation();
    const cells: Record<string, string> = {};
    for (const c of this.columns) {
      cells[c.id] = c.type === 'tag' ? this.i18n.t(TAG_PRESETS[0].labelKey) : '';
    }
    this.dataChange.emit({
      rows: [...this.rows, {id: makeId('row'), cells}],
    });
  }

  deleteRow(rowId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.dataChange.emit({rows: this.rows.filter((r) => r.id !== rowId)});
  }

  updateCell(rowId: string, colId: string, val: string): void {
    this.dataChange.emit({
      rows: this.rows.map((r) =>
        r.id === rowId ? {...r, cells: {...r.cells, [colId]: val}} : r,
      ),
    });
  }

  toggleCheckCell(rowId: string, colId: string, event: MouseEvent): void {
    event.stopPropagation();
    const row = this.rows.find((r) => r.id === rowId);
    if (!row) return;
    this.updateCell(rowId, colId, this.isChecked(row, colId) ? '' : '1');
  }

  cycleTagCell(rowId: string, colId: string, event: MouseEvent): void {
    event.stopPropagation();
    const row = this.rows.find((r) => r.id === rowId);
    if (!row) return;
    const cur = (row.cells?.[colId] || '').trim();
    const idx = TAG_PRESETS.findIndex((p) => p.aliases.includes(cur));
    const next = TAG_PRESETS[(idx + 1) % TAG_PRESETS.length];
    this.updateCell(rowId, colId, this.i18n.t(next.labelKey));
  }

  /** Supports pasting multi-row/column TSV directly from Excel, Numbers, Feishu or Notion */
  onCellPaste(startRow: number, startCol: number, event: ClipboardEvent): void {
    const raw = event.clipboardData?.getData('text/plain') || '';
    if (!raw.includes('\t') && !raw.includes('\n')) return;

    const lines = raw
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, i, arr) => i < arr.length - 1 || line.length > 0);
    if (lines.length <= 1 && !lines[0]?.includes('\t')) return;

    event.preventDefault();
    event.stopPropagation();

    const grid = lines.map((line) => line.split('\t'));
    const maxColsNeeded = Math.max(...grid.map((g) => g.length)) + startCol;

    const nextCols = [...this.columns];
    while (nextCols.length < maxColsNeeded) {
      nextCols.push({
        id: makeId('col'),
        name: this.i18n.t('whiteboard.table.colIndexed', {index: nextCols.length + 1}),
        type: 'text',
      });
    }

    const nextRows = this.rows.map((r) => ({...r, cells: {...r.cells}}));
    const maxRowsNeeded = startRow + grid.length;
    while (nextRows.length < maxRowsNeeded) {
      nextRows.push({id: makeId('row'), cells: {}});
    }

    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r].length; c++) {
        const colDef = nextCols[startCol + c];
        if (colDef) {
          nextRows[startRow + r].cells[colDef.id] = grid[r][c].trim();
        }
      }
    }

    this.dataChange.emit({columns: nextCols, rows: nextRows});
  }
}
