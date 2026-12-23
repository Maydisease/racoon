import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Injectable,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Optional,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {Subject} from 'rxjs';
import {TextColorSpan} from '../whiteboard.types';
import {
  buildTextSegments,
  ColoredTextSegment,
  getSelectionCharRange,
  normalizeTextSpans,
  serializeRichTextDom,
  setSelectionCharRange,
} from '../whiteboard-rich-text.util';

export interface ActiveNodeTextSelection {
  nodeId: string;
  start: number;
  end: number;
}

@Injectable()
export class WhiteboardTextSelectionService {
  current: ActiveNodeTextSelection | null = null;
  readonly changed$ = new Subject<ActiveNodeTextSelection | null>();

  set(sel: ActiveNodeTextSelection | null): void {
    const prev = this.current;
    if (
      prev?.nodeId === sel?.nodeId &&
      prev?.start === sel?.start &&
      prev?.end === sel?.end
    ) {
      return;
    }
    this.current = sel;
    this.changed$.next(sel);
  }

  getForNode(nodeId: string): ActiveNodeTextSelection | null {
    return this.current && this.current.nodeId === nodeId ? this.current : null;
  }

  clear(nodeId?: string): void {
    if (!this.current) return;
    if (nodeId && this.current.nodeId !== nodeId) return;
    this.current = null;
    this.changed$.next(null);
  }
}

@Component({
  selector: 'wb-rich-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (editing) {
      <div
        #editableRef
        class="wb-rt-editor"
        contenteditable="true"
        spellcheck="false"
        [attr.data-placeholder]="placeholder"
        [style.font-size.px]="fontSize"
        [style.font-weight]="fontWeight"
        [style.line-height]="lineHeight"
        [style.letter-spacing]="letterSpacing"
        [style.text-align]="textAlign"
        [style.color]="baseColor"
        (mousedown)="$event.stopPropagation()"
        (pointerdown)="$event.stopPropagation()"
        (wheel)="$event.stopPropagation()"
        (compositionstart)="onCompositionStart()"
        (compositionend)="onCompositionEnd()"
        (input)="onInput($event)"
        (keydown)="onKeyDown($event)"
        (paste)="onPaste($event)"
        (blur)="onBlur()"
      ></div>
    } @else {
      <div
        class="wb-rt-view"
        [class.is-empty]="!text"
        [style.font-size.px]="fontSize"
        [style.font-weight]="fontWeight"
        [style.line-height]="lineHeight"
        [style.letter-spacing]="letterSpacing"
        [style.text-align]="textAlign"
        [style.color]="baseColor"
        (scroll)="onViewScroll($event)"
      >
        @if (text) {
          @for (seg of viewSegments; track $index) {<span [style.color]="seg.color">{{ seg.text }}</span>}@if (truncatedHint) {<span class="wb-rt-more">{{ truncatedHint }}</span>}
        } @else {
          {{ emptyHint }}
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        max-height: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .wb-rt-view,
      .wb-rt-editor {
        width: 100%;
        max-height: 100%;
        overflow-y: auto;
        margin: 0;
        padding: var(--wb-rt-pad, 0);
        border: none;
        box-sizing: border-box;
        background: transparent;
        font-family: inherit;
        white-space: pre-wrap;
        word-break: break-word;
        scrollbar-width: none;
      }
      .wb-rt-view::-webkit-scrollbar,
      .wb-rt-editor::-webkit-scrollbar {
        display: none;
      }
      .wb-rt-editor {
        outline: none;
        cursor: text;
        user-select: text;
        -webkit-user-select: text;
      }
      .wb-rt-editor:empty::before {
        content: attr(data-placeholder);
        opacity: .4;
        pointer-events: none;
      }
      .wb-rt-view.is-empty {
        opacity: .4;
      }
      .wb-rt-more {
        display: block;
        opacity: .6;
      }
    `,
  ],
})
export class WbRichTextComponent implements OnChanges, OnDestroy {
  @Input() nodeId = '';
  @Input() text = '';
  @Input() textSpans?: TextColorSpan[];
  @Input() baseColor = '#EDF2FA';
  @Input() editing = false;
  @Input() fontSize = 15;
  @Input() fontWeight: string | number = 500;
  @Input() lineHeight: string | number = 1.4;
  @Input() letterSpacing = 'normal';
  @Input() textAlign: 'left' | 'center' | 'right' = 'left';
  @Input() placeholder = '';
  @Input() emptyHint = '';
  @Input() previewChunk = 9000;
  @Input() scrollMoreHint = '';

  @Output() richChange = new EventEmitter<{text: string; textSpans: TextColorSpan[]}>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() imagePaste = new EventEmitter<ClipboardEvent>();

  @ViewChild('editableRef') editableRef?: ElementRef<HTMLDivElement>;

  viewSegments: ColoredTextSegment[] = [];
  truncatedHint = '';

  private previewLimit = 9000;
  private lastTextRef = '';
  private isComposing = false;
  private lastSyncedKey = '';
  private unbindSel?: () => void;

  constructor(
    private zone: NgZone,
    @Optional() private selectionService?: WhiteboardTextSelectionService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (this.text !== this.lastTextRef) {
      this.lastTextRef = this.text;
      if (this.text.length <= this.previewChunk) {
        this.previewLimit = this.previewChunk;
      }
    }
    this.rebuildViewSegments();

    if (changes['editing']) {
      if (this.editing) {
        this.lastSyncedKey = '';
        setTimeout(() => {
          const el = this.editableRef?.nativeElement;
          if (!el) return;
          this.renderDomFromModel(el, false);
          el.focus();
          setSelectionCharRange(el, this.text.length, this.text.length);
          this.bindSelectionTracking();
          this.reportSelection();
        });
      } else {
        this.unbindSelectionTracking();
        this.selectionService?.clear(this.nodeId);
        this.lastSyncedKey = '';
      }
      return;
    }

    if (this.editing && (changes['text'] || changes['textSpans'] || changes['baseColor'])) {
      const incomingKey = this.makeStateKey(this.text, this.textSpans, this.baseColor);
      if (incomingKey !== this.lastSyncedKey) {
        const el = this.editableRef?.nativeElement;
        if (el) {
          this.renderDomFromModel(el, true);
        }
      }
    }
  }

  ngOnDestroy(): void {
    this.unbindSelectionTracking();
    this.selectionService?.clear(this.nodeId);
  }

  private rebuildViewSegments(): void {
    const raw = this.text || '';
    if (!raw) {
      this.viewSegments = [];
      this.truncatedHint = '';
      return;
    }
    if (raw.length <= this.previewLimit) {
      this.viewSegments = buildTextSegments(raw, this.textSpans, this.baseColor);
      this.truncatedHint = '';
    } else {
      const slice = raw.slice(0, this.previewLimit);
      this.viewSegments = buildTextSegments(slice, this.textSpans, this.baseColor);
      this.truncatedHint = this.scrollMoreHint ? '\n' + this.scrollMoreHint : '';
    }
  }

  private makeStateKey(text: string, spans: TextColorSpan[] | undefined, baseColor: string): string {
    const clean = normalizeTextSpans(text, spans, baseColor);
    const sp = clean.map((s) => `${s.start}:${s.end}:${s.color}`).join('|');
    return `${baseColor}\u0000${text}\u0000${sp}`;
  }

  private renderDomFromModel(el: HTMLDivElement, preserveSelection: boolean): void {
    const saved = preserveSelection ? getSelectionCharRange(el) : null;
    const raw = this.text || '';
    const segs = buildTextSegments(raw, this.textSpans, this.baseColor);
    const frag = document.createDocumentFragment();
    for (const seg of segs) {
      const span = document.createElement('span');
      span.style.color = seg.color;
      span.dataset['c'] = seg.color;
      span.textContent = seg.text;
      frag.appendChild(span);
    }
    if (raw.endsWith('\n')) {
      const br = document.createElement('br');
      br.dataset['sentinel'] = '1';
      frag.appendChild(br);
    }
    el.innerHTML = '';
    el.appendChild(frag);
    this.lastSyncedKey = this.makeStateKey(raw, this.textSpans, this.baseColor);

    if (saved) {
      const clampedStart = Math.max(0, Math.min(raw.length, saved.start));
      const clampedEnd = Math.max(0, Math.min(raw.length, saved.end));
      setSelectionCharRange(el, clampedStart, clampedEnd);
      this.reportSelection();
    }
  }

  private bindSelectionTracking(): void {
    this.unbindSelectionTracking();
    this.zone.runOutsideAngular(() => {
      const onSel = () => this.reportSelection();
      document.addEventListener('selectionchange', onSel);
      this.unbindSel = () => document.removeEventListener('selectionchange', onSel);
    });
  }

  private unbindSelectionTracking(): void {
    this.unbindSel?.();
    this.unbindSel = undefined;
  }

  private reportSelection(): void {
    if (!this.editing || !this.selectionService) return;
    const el = this.editableRef?.nativeElement;
    if (!el) return;
    const range = getSelectionCharRange(el);
    if (!range) return;
    this.zone.run(() => {
      this.selectionService?.set({
        nodeId: this.nodeId,
        start: range.start,
        end: range.end,
      });
    });
  }

  onCompositionStart(): void {
    this.isComposing = true;
  }

  onCompositionEnd(): void {
    this.isComposing = false;
    this.emitFromDom();
  }

  onInput(event: Event): void {
    if (this.isComposing || (event as InputEvent).isComposing) return;
    this.emitFromDom();
  }

  private emitFromDom(): void {
    const el = this.editableRef?.nativeElement;
    if (!el) return;
    const {text, textSpans} = serializeRichTextDom(el, this.baseColor);
    this.lastSyncedKey = this.makeStateKey(text, textSpans, this.baseColor);
    this.richChange.emit({text, textSpans});
    this.reportSelection();
  }

  onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (this.isComposing || event.isComposing) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      this.editingChange.emit(false);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (document.queryCommandSupported?.('insertText')) {
        document.execCommand('insertText', false, '\n');
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          const tn = document.createTextNode('\n');
          range.insertNode(tn);
          range.setStartAfter(tn);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      // Ensure a trailing empty newline is visibly rendered by WebKit
      const el = this.editableRef?.nativeElement;
      if (el) {
        const cur = serializeRichTextDom(el, this.baseColor);
        const existingSentinel = el.querySelector('br[data-sentinel="1"]');
        if (cur.text.endsWith('\n') && !existingSentinel) {
          const br = document.createElement('br');
          br.dataset['sentinel'] = '1';
          el.appendChild(br);
        }
      }
      this.emitFromDom();
    }
  }

  onPaste(event: ClipboardEvent): void {
    const items = event.clipboardData?.items;
    if (items) {
      const hasImage = Array.from(items).some(
        (it) => it.kind === 'file' && it.type.startsWith('image/'),
      );
      if (hasImage) {
        this.imagePaste.emit(event);
        return;
      }
    }
    const plain = event.clipboardData?.getData('text/plain');
    if (plain === undefined || plain === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (document.queryCommandSupported?.('insertText')) {
      document.execCommand('insertText', false, plain);
    } else {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const tn = document.createTextNode(plain);
        range.insertNode(tn);
        range.setStartAfter(tn);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    this.emitFromDom();
  }

  onBlur(): void {
    this.editingChange.emit(false);
  }

  onViewScroll(event: Event): void {
    if (!this.text || this.text.length <= this.previewLimit) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 140) {
      this.previewLimit += 16000;
      this.rebuildViewSegments();
    }
  }
}
