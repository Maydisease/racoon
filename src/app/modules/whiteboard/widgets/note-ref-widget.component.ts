import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import {db, NoteItem} from '../../../share/services/db.service';
import {I18nService} from '../../../share/i18n';
import {NoteRefNodeData, WhiteboardNode, WhiteboardNotePreviewRequest} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const MINI_PREVIEW_MAX_CHARS = 3600;

/**
 * 截取卡片微缩预览所需的安全 Markdown 头部片段：
 * - 避免超大笔记在白板小卡片中解析全量 DOM，保证画布始终 60fps；
 * - 落在换行边界并补齐未闭合代码围栏，保证高亮与排版完整。
 */
function buildBoundedPreviewMarkdown(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  if (text.length <= MINI_PREVIEW_MAX_CHARS) {
    return text;
  }
  let cut = text.slice(0, MINI_PREVIEW_MAX_CHARS);
  const lastNl = cut.lastIndexOf('\n');
  if (lastNl > MINI_PREVIEW_MAX_CHARS * 0.65) {
    cut = cut.slice(0, lastNl);
  }
  const fenceMatches = cut.match(/^[ \t]*(?:```|~~~)/gm);
  if (fenceMatches && fenceMatches.length % 2 === 1) {
    cut += '\n```';
  }
  return cut;
}

@Component({
  selector: 'wb-note-ref-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-note-card"
      [class.has-note]="hasLinkedNote"
      (dblclick)="onCardDoubleClick($event)"
    >
      @if (hasLinkedNote) {
        <!-- 无边框极简 A4 文档纸张：去除装饰外框、彩条与常驻按钮，让笔记排版自身即视觉主角 -->
        <div class="note-sheet-body">
          <div class="note-mini-zoom">
            <div class="note-sheet-title">{{ displayTitle }}</div>
            @if (previewMarkdown) {
              <markdown-component
                class="note-sheet-md"
                [markdown]="previewMarkdown"
                [noteId]="resolvedNoteId"
                [readonlyNote]="true"
                [hideDocHeader]="true"
                [compactPreview]="true"
                [isolatedPreview]="true"
                [active]="true"
              ></markdown-component>
            } @else if (loading) {
              <div class="note-sheet-placeholder">{{ 'whiteboard.noteRef.loading' | t }}</div>
            } @else {
              <div class="note-sheet-placeholder">{{ 'whiteboard.noteDrawer.emptyNote' | t }}</div>
            }
          </div>
          <div class="note-sheet-fade" aria-hidden="true"></div>
        </div>

        <!-- 仅悬停显现的悬浮极简操作胶囊（常态零干扰，不拦截拖拽与点选） -->
        <div class="note-hover-dock">
          <div
            class="note-hover-pill"
            (mousedown)="$event.stopPropagation()"
            (pointerdown)="$event.stopPropagation()"
            (dblclick)="$event.stopPropagation()"
          >
            <button
              type="button"
              class="note-pill-primary"
              [title]="'whiteboard.noteRef.readTip' | t"
              (click)="openInDrawer($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.5 3.5h4a1.8 1.8 0 0 1 1.5.8 1.8 1.8 0 0 1 1.5-.8h4v9h-4a1.8 1.8 0 0 0-1.5.8 1.8 1.8 0 0 0-1.5-.8h-4v-9Z"/>
                <path d="M8 4.3v9"/>
              </svg>
              <span>{{ 'whiteboard.noteRef.read' | t }}</span>
            </button>
            <span class="note-pill-sep"></span>
            <button
              type="button"
              class="note-pill-ico"
              [title]="'whiteboard.inspector.changeLinkedNote' | t"
              (click)="onPickNote($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 5.8h9.5m0 0-2.3-2.3M12.5 5.8l-2.3 2.3"/>
                <path d="M13 10.4H3.5m0 0 2.3-2.3M3.5 10.4l2.3 2.3"/>
              </svg>
            </button>
            <button
              type="button"
              class="note-pill-ico"
              [title]="'whiteboard.noteRef.openNoteTip' | t"
              (click)="onOpenNote($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.5 3h3.5v3.5M12.8 3.2 7.2 8.8"/>
                <path d="M11.8 9.2v2.6a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.4a1.2 1.2 0 0 1 1.2-1.2h2.6"/>
              </svg>
            </button>
          </div>
        </div>
      } @else {
        <div class="wb-note-empty">
          <button
            type="button"
            class="wb-note-pick-cta"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (click)="onPickNote($event)"
          >{{ 'whiteboard.noteRef.chooseNote' | t }}</button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-note-card {
        position: relative;
        width: 100%;
        height: 100%;
        border-radius: 10px;
        background: var(--rc-pane, #1F222A);
        border: 1px solid rgba(var(--rc-ink-rgb), .10);
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, .07),
          0 12px 30px rgba(var(--rc-shadow-rgb), calc(.38 * var(--rc-shadow-strength))),
          0 2px 6px rgba(var(--rc-shadow-rgb), calc(.24 * var(--rc-shadow-strength)));
        overflow: hidden;
        contain: strict;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
        user-select: none;
        -webkit-user-select: none;
        transition: border-color .16s ease, box-shadow .16s ease;
      }
      .wb-note-card:hover {
        border-color: rgba(var(--rc-ink-rgb), .18);
      }
      :host-context(.wb-node.is-resizing) .wb-note-card {
        box-shadow: none;
      }
      :host-context(.wb-node.is-resizing) .note-hover-dock {
        display: none !important;
      }
      .note-sheet-body {
        position: relative;
        flex: 1;
        min-height: 0;
        padding: 15px 16px 14px;
        box-sizing: border-box;
        overflow: hidden;
        pointer-events: none;
      }
      /* 使用原生 CSS zoom 替代 transform: scale()，在 WKWebView Retina 下保持矢量字形清晰不发糊 */
      .note-mini-zoom {
        zoom: 0.54;
        width: 100%;
        color: var(--rc-ink, #D7DFEC);
        pointer-events: none;
      }
      .note-sheet-title {
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
        font-size: 24px;
        font-weight: 700;
        line-height: 1.3;
        letter-spacing: -0.02em;
        color: var(--rc-text-primary);
        margin-bottom: 12px;
        padding-bottom: 10px;
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), .075);
        word-break: break-word;
      }
      .note-sheet-md {
        display: block;
        width: 100%;
        background: transparent;
      }
      .note-sheet-placeholder {
        font-size: 15px;
        color: rgba(var(--rc-dim-rgb, 154, 168, 190), .55);
        padding: 8px 0;
      }
      .note-sheet-fade {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 44px;
        background: linear-gradient(to bottom, rgba(31, 34, 42, 0) 0%, rgba(var(--rc-layer-rgb, 31, 34, 42), .88) 76%, var(--rc-pane, #1F222A) 100%);
        pointer-events: none;
      }
      .note-hover-dock {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        padding: 16px 10px 10px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        background: linear-gradient(to top, rgba(var(--rc-layer-rgb, 16, 18, 24), .72) 0%, rgba(var(--rc-layer-rgb, 16, 18, 24), .18) 58%, transparent 100%);
        opacity: 0;
        pointer-events: none;
        transition: opacity .15s ease;
      }
      .wb-note-card:hover .note-hover-dock {
        opacity: 1;
      }
      .note-hover-pill {
        pointer-events: auto;
        height: 28px;
        padding: 0 4px;
        border-radius: 999px;
        border: 1px solid rgba(var(--rc-ink-rgb), .16);
        background: rgba(var(--rc-layer-rgb, 20, 23, 31), .94);
        display: inline-flex;
        align-items: center;
        gap: 2px;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, .12), 0 8px 22px rgba(var(--rc-shadow-rgb), calc(.48 * var(--rc-shadow-strength)));
      }
      .note-pill-primary {
        height: 22px;
        padding: 0 9px;
        border-radius: 999px;
        border: none;
        background: rgba(var(--rc-ink-rgb), .12);
        color: var(--rc-text-primary);
        font-size: 11px;
        font-weight: 550;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        transition: background-color .14s ease, color .14s ease;
      }
      .note-pill-primary:hover {
        background: #F4F7FC;
        color: #14171F;
      }
      .note-pill-primary svg {
        width: 12px;
        height: 12px;
      }
      .note-pill-sep {
        width: 1px;
        height: 12px;
        margin: 0 2px;
        background: rgba(var(--rc-ink-rgb), .14);
      }
      .note-pill-ico {
        width: 22px;
        height: 22px;
        padding: 0;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: var(--rc-ink, #C7D2E2);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color .14s ease, color .14s ease;
      }
      .note-pill-ico:hover {
        background: rgba(var(--rc-ink-rgb), .14);
        color: var(--rc-ink, #FFFFFF);
      }
      .note-pill-ico svg {
        width: 12.5px;
        height: 12.5px;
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
        border-radius: 999px;
        border: 1px dashed rgba(var(--rc-ink-rgb), .24);
        background: rgba(var(--rc-ink-rgb), .05);
        color: var(--rc-ink, #DCE5F2);
        font-size: 12px;
        cursor: pointer;
      }
      .wb-note-pick-cta:hover {
        background: rgba(var(--rc-ink-rgb), .12);
        color: var(--rc-ink, #FFFFFF);
      }
    `,
  ],
})
export class NoteRefWidgetComponent implements WhiteboardWidgetComponent<NoteRefNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<NoteRefNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<NoteRefNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() openNote = new EventEmitter<{noteId: number; noteHash: string}>();
  @Output() openNoteDrawer = new EventEmitter<WhiteboardNotePreviewRequest>();
  @Output() pickNote = new EventEmitter<string>();

  loading = false;
  liveTitle = '';
  liveUpdatedAt = 0;
  resolvedNoteId = 0;
  resolvedNoteHash = '';
  previewMarkdown = '';

  private syncedKey = '';
  private loadSeq = 0;

  constructor(
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  get data(): NoteRefNodeData {
    return this.node.data;
  }

  get hasLinkedNote(): boolean {
    return Boolean(this.data?.noteId || this.data?.noteHash);
  }

  get displayTitle(): string {
    return this.liveTitle || this.data?.title || this.i18n.t('whiteboard.untitledNote');
  }

  ngOnChanges(_changes: SimpleChanges): void {
    const id = this.node?.data?.noteId || 0;
    const hash = (this.node?.data?.noteHash || '').trim();
    const key = `${id}::${hash}`;
    if (!id && !hash) {
      this.syncedKey = '';
      this.previewMarkdown = '';
      return;
    }
    if (key !== this.syncedKey) {
      this.syncedKey = key;
      this.resolvedNoteId = id;
      this.resolvedNoteHash = hash;
      if (!this.previewMarkdown && this.data?.excerpt) {
        this.previewMarkdown = this.data.excerpt;
      }
      void this.loadSingleNote(id, hash);
    }
  }

  private async loadSingleNote(noteId: number, noteHash: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.loading = true;
    this.cdr.markForCheck();

    try {
      let match: NoteItem | undefined = noteId ? await db.get('note', noteId) : undefined;
      if (!match && noteHash) {
        const summaries = await db.getAllNoteSummaries();
        const foundSummary = summaries.find((item) => item.hash === noteHash && !item.isDelete);
        if (foundSummary?.id) {
          match = await db.get('note', foundSummary.id);
        }
      }
      if (seq !== this.loadSeq) return;
      if (match) {
        this.resolvedNoteId = match.id || noteId;
        this.resolvedNoteHash = match.hash || noteHash;
        this.liveTitle = match.title || this.data.title;
        this.liveUpdatedAt = match.updateDate || match.createDate || this.data.updatedAt;
        this.previewMarkdown = buildBoundedPreviewMarkdown(match.content || '');
      } else if (this.data?.excerpt) {
        this.previewMarkdown = buildBoundedPreviewMarkdown(this.data.excerpt);
      }
    } catch {
      if (seq === this.loadSeq && this.data?.excerpt && !this.previewMarkdown) {
        this.previewMarkdown = buildBoundedPreviewMarkdown(this.data.excerpt);
      }
    } finally {
      if (seq === this.loadSeq) {
        this.loading = false;
        this.cdr.markForCheck();
      }
    }
  }

  onCardDoubleClick(event: MouseEvent): void {
    if (this.editing || !this.hasLinkedNote) return;
    event.stopPropagation();
    this.openInDrawer(event);
  }

  openInDrawer(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.hasLinkedNote) return;
    this.openNoteDrawer.emit({
      nodeId: this.node.id,
      noteId: this.resolvedNoteId || this.data.noteId,
      noteHash: this.resolvedNoteHash || this.data.noteHash || '',
      title: this.displayTitle,
    });
  }

  onOpenNote(event: MouseEvent): void {
    event.stopPropagation();
    const id = this.resolvedNoteId || this.data.noteId;
    if (!id) return;
    this.openNote.emit({noteId: id, noteHash: this.resolvedNoteHash || this.data.noteHash || ''});
  }

  onPickNote(event: MouseEvent): void {
    event.stopPropagation();
    this.pickNote.emit(this.node.id);
  }
}
