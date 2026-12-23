import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import {TextColorSpan, TextNodeData, WhiteboardNode} from '../whiteboard.types';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-text-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-text-box"
      [class.is-editing]="editing"
      [style.background]="resolvedBg"
      [style.border-color]="resolvedBorder"
      [style.justify-content]="verticalAlignCss"
    >
      <wb-rich-text
        class="text-rich"
        [nodeId]="node.id"
        [text]="node.data.text || ''"
        [textSpans]="node.data.textSpans"
        [baseColor]="node.data.color || 'var(--rc-ink, #EDF2FA)'"
        [editing]="editing"
        [fontSize]="node.data.fontSize || 18"
        [fontWeight]="node.data.fontWeight === 'bold' ? 700 : 450"
        [lineHeight]="1.45"
        [textAlign]="node.data.align || 'left'"
        [placeholder]="'whiteboard.text.placeholder' | t"
        [emptyHint]="'whiteboard.text.emptyHint' | t"
        [scrollMoreHint]="'whiteboard.scrollToLoadMore' | t"
        (richChange)="onRichChange($event)"
        (editingChange)="editingChange.emit($event)"
      ></wb-rich-text>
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
        /* Always reserve 1.5px border width so toggling border to 'none' never shifts content */
        border: 1.5px solid transparent;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        transition: background-color .14s ease, border-color .14s ease;
      }
      .wb-text-box.is-editing {
        background: rgba(255, 255, 255, .04);
      }
      .text-rich {
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
      }
    `,
  ],
})
export class TextWidgetComponent implements WhiteboardWidgetComponent<TextNodeData> {
  @Input() node!: WhiteboardNode<TextNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<TextNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  constructor(public i18n: I18nService) {}

  get resolvedBg(): string | null {
    const f = this.node?.data?.fill;
    if (f && f !== 'transparent') return f;
    return this.editing ? 'rgba(255, 255, 255, .04)' : 'transparent';
  }

  get resolvedBorder(): string {
    const s = this.node?.data?.stroke;
    return s && s !== 'transparent' ? s : 'transparent';
  }

  get verticalAlignCss(): string {
    switch (this.node?.data?.verticalAlign) {
      case 'middle': return 'center';
      case 'bottom': return 'flex-end';
      default: return 'flex-start';
    }
  }

  onRichChange(payload: {text: string; textSpans: TextColorSpan[]}): void {
    this.dataChange.emit({text: payload.text, textSpans: payload.textSpans});
  }
}
