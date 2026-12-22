import {Component, EventEmitter, OnInit, Output} from '@angular/core';
import {db, NoteItem} from '../../../share/services/db.service';
import {I18nService} from '../../../share/i18n';

export interface PickedNotePayload {
  noteId: number;
  noteHash: string;
  title: string;
  excerpt: string;
  updatedAt: number;
}

@Component({
  selector: 'wb-note-picker',
  template: `
    <div class="wb-np-backdrop" (pointerdown)="$event.stopPropagation()" (click)="cancel.emit()">
      <div class="wb-np-dialog" (click)="$event.stopPropagation()">
        <div class="wb-np-header">
          <span class="wb-np-title">{{ 'whiteboard.notePicker.title' | t }}</span>
          <button type="button" class="wb-np-close" (click)="cancel.emit()">×</button>
        </div>

        <div class="wb-np-search-wrap">
          <input
            class="wb-np-search"
            type="text"
            [placeholder]="'whiteboard.notePicker.searchPlaceholder' | t"
            [(ngModel)]="query"
            autofocus
            (keydown.escape)="cancel.emit()"
          />
        </div>

        <div class="wb-np-list">
          @if (loading) {
            <div class="wb-np-empty">{{ 'whiteboard.notePicker.loading' | t }}</div>
          } @else {
            @for (n of filteredNotes; track n.id) {
              <button type="button" class="wb-np-item" (click)="choose(n)">
                <div class="wb-np-item-top">
                  <span class="wb-np-item-title">{{ n.title || ('whiteboard.untitledNote' | t) }}</span>
                  <span class="wb-np-item-date">{{ formatDate(n.updateDate || n.createDate || 0) }}</span>
                </div>
                <div class="wb-np-item-excerpt">{{ extractExcerpt(n.content) }}</div>
              </button>
            } @empty {
              <div class="wb-np-empty">{{ 'whiteboard.notePicker.empty' | t }}</div>
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .wb-np-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(var(--rc-layer-rgb, 10, 12, 16), .64);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9998;
    }
    .wb-np-dialog {
      width: 520px;
      max-width: calc(100vw - 48px);
      max-height: 70vh;
      display: flex;
      flex-direction: column;
      border-radius: 16px;
      background: var(--rc-pane, #21242C);
      border: 1px solid rgba(var(--rc-ink-rgb), .13);
      box-shadow: 0 24px 64px rgba(var(--rc-shadow-rgb), calc(.58 * var(--rc-shadow-strength)));
      overflow: hidden;
    }
    .wb-np-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 13px 16px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .08);
    }
    .wb-np-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--rc-ink, #F0F4FA);
    }
    .wb-np-close {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: var(--rc-muted, #94A3B8);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), .1);
        color: var(--rc-ink, #F8FAFC);
      }
    }
    .wb-np-search-wrap {
      padding: 12px 16px 8px;
    }
    .wb-np-search {
      width: 100%;
      height: 36px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid rgba(var(--rc-ink-rgb), .12);
      background: rgba(var(--rc-layer-rgb, 14, 16, 22), .65);
      color: var(--rc-ink, #EEF3FA);
      font-size: 13px;
      outline: none;
      box-sizing: border-box;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        border-color: rgba(243, 154, 86, .58);
      }
    }
    .wb-np-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 4px 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .wb-np-item {
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid transparent;
      background: transparent;
      cursor: pointer;
      transition: background .13s ease, border-color .13s ease;

      &:hover {
        background: rgba(243, 154, 86, .11);
        border-color: rgba(243, 154, 86, .28);
      }
    }
    .wb-np-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 4px;
    }
    .wb-np-item-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-ink, #EDF2FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-np-item-date {
      flex-shrink: 0;
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), .52);
    }
    .wb-np-item-excerpt {
      font-size: 12px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), .68);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-np-empty {
      padding: 36px 16px;
      text-align: center;
      font-size: 13px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), .5);
    }
  `],
})
export class WhiteboardNotePickerComponent implements OnInit {
  @Output() selectNote = new EventEmitter<PickedNotePayload>();
  @Output() cancel = new EventEmitter<void>();

  notes: NoteItem[] = [];
  query = '';
  loading = true;

  constructor(private i18n: I18nService) {}

  async ngOnInit(): Promise<void> {
    try {
      const all = (await db.getAll('note')) as NoteItem[];
      this.notes = all
        .filter((n) => !n.isDelete && n.id !== undefined)
        .sort((a, b) => (b.updateDate || b.createDate || 0) - (a.updateDate || a.createDate || 0));
    } catch (err) {
      console.error('[WhiteboardNotePicker] load notes failed:', err);
    } finally {
      this.loading = false;
    }
  }

  get filteredNotes(): NoteItem[] {
    const q = this.query.trim().toLowerCase();
    if (!q) return this.notes.slice(0, 80);
    return this.notes
      .filter(
        (n) =>
          (n.title || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q),
      )
      .slice(0, 80);
  }

  choose(n: NoteItem): void {
    if (!n.id) return;
    this.selectNote.emit({
      noteId: n.id,
      noteHash: n.hash || '',
      title: n.title || this.i18n.t('whiteboard.untitledNote'),
      excerpt: this.extractExcerpt(n.content, 240),
      updatedAt: n.updateDate || n.createDate || Date.now(),
    });
  }

  extractExcerpt(content?: string, maxLen = 96): string {
    const clean = (content || '')
      .replace(/```[\s\S]*?```/g, this.i18n.t('whiteboard.notePicker.codeTag'))
      .replace(/!\[[^\]]*\]\([^)]*\)/g, this.i18n.t('whiteboard.notePicker.imageTag'))
      .replace(/[#>*`_-]{1,3}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return this.i18n.t('whiteboard.notePicker.emptyNote');
    return clean.length > maxLen ? clean.slice(0, maxLen) + '…' : clean;
  }

  formatDate(ts: number): string {
    if (!ts) return '';
    const d = new Date(ts);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }
}
