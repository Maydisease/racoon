import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges} from '@angular/core';
import {db, NoteItem} from '../../../share/services/db.service';
import {NoteRefNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-note-ref-widget',
  template: `
    <div class="wb-note-card">
      <div class="wb-note-head" [style.border-top-color]="data.accent || '#F39A56'">
        <span class="wb-note-badge">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
            <rect x="3" y="2.2" width="10" height="11.6" rx="1.8"/>
            <path d="M5.5 6h5M5.5 8.8h5M5.5 11.4h3"/>
          </svg>
          笔记引用
        </span>
        <div class="wb-note-actions">
          <button
            type="button"
            class="wb-note-btn"
            title="更换关联笔记"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (click)="onPickNote($event)"
          >更换</button>
          @if (data.noteId) {
            <button
              type="button"
              class="wb-note-btn primary"
              title="跳转到原笔记"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (click)="onOpenNote($event)"
            >打开 ↗</button>
          }
        </div>
      </div>

      @if (data.noteId) {
        <div class="wb-note-body" (wheel)="onBodyWheel($event)">
          <div class="wb-note-title">{{ liveTitle || data.title || '未命名笔记' }}</div>
          <div class="wb-note-excerpt">{{ liveExcerpt || data.excerpt || '（空白笔记）' }}</div>
        </div>
        <div class="wb-note-foot">
          <span>ID #{{ data.noteId }}</span>
          <span>{{ formatDate(liveUpdatedAt || data.updatedAt) }}</span>
        </div>
      } @else {
        <div class="wb-note-empty">
          <button
            type="button"
            class="wb-note-pick-cta"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (click)="onPickNote($event)"
          >从笔记库选择一篇笔记…</button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-note-card {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: linear-gradient(180deg, #272629 0%, #1F2026 100%);
      border: 1px solid rgba(243, 154, 86, .24);
      box-shadow: 0 12px 30px rgba(0, 0, 0, .38), inset 0 1px 0 rgba(255, 255, 255, .06);
      overflow: hidden;
      box-sizing: border-box;
    }
    .wb-note-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 11px;
      border-top: 3px solid #F39A56;
      border-bottom: 1px solid rgba(255, 255, 255, .07);
      background: rgba(243, 154, 86, .06);
      flex-shrink: 0;
    }
    .wb-note-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 600;
      color: #F7BE8B;

      svg {
        width: 13px;
        height: 13px;
      }
    }
    .wb-note-actions {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .wb-note-btn {
      height: 22px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, .1);
      background: rgba(255, 255, 255, .05);
      color: #CBD5E1;
      font-size: 11px;
      cursor: pointer;

      &:hover {
        background: rgba(255, 255, 255, .13);
        color: #F8FAFC;
      }

      &.primary {
        border-color: rgba(243, 154, 86, .38);
        background: rgba(243, 154, 86, .16);
        color: #FDD8B8;
      }

      &.primary:hover {
        background: rgba(243, 154, 86, .28);
      }
    }
    .wb-note-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 11px 14px 8px;
    }
    .wb-note-title {
      font-size: 14.5px;
      font-weight: 650;
      color: #F4F7FC;
      line-height: 1.38;
      margin-bottom: 7px;
      word-break: break-word;
    }
    .wb-note-excerpt {
      font-size: 12.5px;
      color: rgba(209, 219, 234, .76);
      line-height: 1.62;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .wb-note-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 14px 8px;
      border-top: 1px solid rgba(255, 255, 255, .05);
      font-size: 11px;
      color: rgba(186, 198, 218, .48);
      flex-shrink: 0;
    }
    .wb-note-empty {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .wb-note-pick-cta {
      height: 32px;
      padding: 0 14px;
      border-radius: 9px;
      border: 1px dashed rgba(243, 154, 86, .45);
      background: rgba(243, 154, 86, .1);
      color: #FDD8B8;
      font-size: 12.5px;
      cursor: pointer;

      &:hover {
        background: rgba(243, 154, 86, .2);
      }
    }
  `],
})
export class NoteRefWidgetComponent implements WhiteboardWidgetComponent<NoteRefNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<NoteRefNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<NoteRefNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() openNote = new EventEmitter<{noteId: number; noteHash: string}>();
  @Output() pickNote = new EventEmitter<string>();

  liveTitle = '';
  liveExcerpt = '';
  liveUpdatedAt = 0;
  private syncedNoteId = 0;

  get data(): NoteRefNodeData {
    return this.node.data;
  }

  ngOnChanges(_changes: SimpleChanges): void {
    const id = this.node?.data?.noteId || 0;
    if (id && id !== this.syncedNoteId) {
      this.syncedNoteId = id;
      void this.syncFromIndexedDb(id);
    }
  }

  private async syncFromIndexedDb(noteId: number): Promise<void> {
    try {
      const notes = (await db.getAll('note')) as NoteItem[];
      const match =
        notes.find((n) => n.id === noteId) ??
        (this.data.noteHash ? notes.find((n) => n.hash === this.data.noteHash) : undefined);
      if (!match) return;
      this.liveTitle = match.title || this.data.title;
      const clean = (match.content || '')
        .replace(/```[\s\S]*?```/g, '[代码块]')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片]')
        .replace(/[#>*`_-]{1,3}/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      this.liveExcerpt = clean.slice(0, 260) + (clean.length > 260 ? '…' : '');
      this.liveUpdatedAt = match.updateDate || match.createDate || this.data.updatedAt;
    } catch {
      // Keep snapshot data on error
    }
  }

  onOpenNote(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.data.noteId) return;
    this.openNote.emit({noteId: this.data.noteId, noteHash: this.data.noteHash || ''});
  }

  onPickNote(event: MouseEvent): void {
    event.stopPropagation();
    this.pickNote.emit(this.node.id);
  }

  onBodyWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    const el = event.currentTarget as HTMLElement | null;
    if (el && el.scrollHeight > el.clientHeight + 2) {
      event.stopPropagation();
    }
  }

  formatDate(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }
}
