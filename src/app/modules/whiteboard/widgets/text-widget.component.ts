import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {TextNodeData, WhiteboardNode} from '../whiteboard.types';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const TEXT_PREVIEW_CHUNK = 9000;

@Component({
  selector: 'wb-text-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-text-box" [class.is-editing]="editing" [style.justify-content]="verticalAlignCss">
      <div
        *ngIf="editing; else viewTpl"
        class="text-edit-wrap"
        [style.font-size.px]="node.data.fontSize || 18"
        [style.font-weight]="node.data.fontWeight === 'bold' ? 700 : 450"
      >
        <div
          class="text-mirror"
          aria-hidden="true"
          [style.text-align]="node.data.align || 'left'"
        >{{ (node.data.text || '') + '\u200B' }}</div>
        <textarea
          #editorRef
          class="text-editor"
          rows="1"
          [style.font-size.px]="node.data.fontSize || 18"
          [style.font-weight]="node.data.fontWeight === 'bold' ? 700 : 450"
          [style.color]="node.data.color || 'var(--rc-ink, #EDF2FA)'"
          [style.text-align]="node.data.align || 'left'"
          [value]="node.data.text || ''"
          [placeholder]="'whiteboard.text.placeholder' | t"
          (mousedown)="$event.stopPropagation()"
          (pointerdown)="$event.stopPropagation()"
          (wheel)="$event.stopPropagation()"
          (input)="onInput($event)"
          (keydown)="onKeyDown($event)"
          (blur)="editingChange.emit(false)"
        ></textarea>
      </div>
      <ng-template #viewTpl>
        <div
          class="text-view"
          [class.empty]="!node.data.text"
          [style.font-size.px]="node.data.fontSize || 18"
          [style.font-weight]="node.data.fontWeight === 'bold' ? 700 : 450"
          [style.color]="node.data.color || 'var(--rc-ink, #EDF2FA)'"
          [style.text-align]="node.data.align || 'left'"
          (scroll)="onViewScroll($event)"
        >{{ displayText }}</div>
      </ng-template>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-text-box {
        width: 100%;
        height: 100%;
        padding: 8px 10px;
        box-sizing: border-box;
        border-radius: 8px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        transition: background-color .14s ease;
      }
      .wb-text-box.is-editing {
        background: rgba(255, 255, 255, .04);
      }
      .text-edit-wrap {
        display: grid;
        width: 100%;
        max-height: 100%;
      }
      .text-view,
      .text-mirror,
      .text-editor {
        width: 100%;
        margin: 0;
        padding: 0;
        border: none;
        box-sizing: border-box;
        background: transparent;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
        line-height: 1.45;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .text-view {
        max-height: 100%;
        overflow-y: auto;
      }
      .text-mirror,
      .text-editor {
        grid-area: 1 / 1;
      }
      .text-mirror {
        visibility: hidden;
        pointer-events: none;
        overflow: hidden;
      }
      .text-editor {
        height: 100%;
        overflow-y: auto;
        outline: none;
        resize: none;
      }
      .text-view.empty {
        opacity: .4;
      }
    `,
  ],
})
export class TextWidgetComponent implements WhiteboardWidgetComponent<TextNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<TextNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<TextNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('editorRef') editorRef?: ElementRef<HTMLTextAreaElement>;

  private previewLimit = TEXT_PREVIEW_CHUNK;
  private lastTextRef = '';

  constructor(private i18n: I18nService) {}

  get displayText(): string {
    const raw = this.node?.data?.text;
    if (!raw) return this.i18n.t('whiteboard.text.emptyHint');
    if (raw.length <= this.previewLimit) return raw;
    return raw.slice(0, this.previewLimit) + '\n' + this.i18n.t('whiteboard.scrollToLoadMore');
  }

  get verticalAlignCss(): string {
    switch (this.node?.data?.verticalAlign) {
      case 'middle': return 'center';
      case 'bottom': return 'flex-end';
      default: return 'flex-start';
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    const text = this.node?.data?.text ?? '';
    if (text !== this.lastTextRef) {
      this.lastTextRef = text;
      if (text.length <= TEXT_PREVIEW_CHUNK) {
        this.previewLimit = TEXT_PREVIEW_CHUNK;
      }
    }
    if (changes['editing']?.currentValue === true) {
      setTimeout(() => {
        const el = this.editorRef?.nativeElement;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
  }

  onViewScroll(event: Event): void {
    const raw = this.node?.data?.text;
    if (!raw || raw.length <= this.previewLimit) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 140) {
      this.previewLimit += 16000;
    }
  }

  onInput(event: Event) {
    this.dataChange.emit({text: (event.target as HTMLTextAreaElement).value});
  }

  onKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      this.editingChange.emit(false);
    }
  }
}
