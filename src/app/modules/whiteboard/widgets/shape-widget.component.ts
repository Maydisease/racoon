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
import {ShapeNodeData, WhiteboardNode} from '../whiteboard.types';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const SHAPE_PREVIEW_CHUNK = 9000;

@Component({
  selector: 'wb-shape-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-shape">
      <svg
        class="shape-svg"
        [attr.viewBox]="'0 0 ' + svgW + ' ' + svgH"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <ng-container [ngSwitch]="node.data.shape">
          <rect
            *ngSwitchCase="'rect'"
            [attr.x]="pad"
            [attr.y]="pad"
            [attr.width]="innerW"
            [attr.height]="innerH"
            rx="3"
            [attr.fill]="node.data.fill"
            [attr.stroke]="node.data.stroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <rect
            *ngSwitchCase="'pill'"
            [attr.x]="pad"
            [attr.y]="pad"
            [attr.width]="innerW"
            [attr.height]="innerH"
            [attr.rx]="pillR"
            [attr.fill]="node.data.fill"
            [attr.stroke]="node.data.stroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <ellipse
            *ngSwitchCase="'ellipse'"
            [attr.cx]="svgW / 2"
            [attr.cy]="svgH / 2"
            [attr.rx]="innerW / 2"
            [attr.ry]="innerH / 2"
            [attr.fill]="node.data.fill"
            [attr.stroke]="node.data.stroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <polygon
            *ngSwitchCase="'diamond'"
            [attr.points]="diamondPoints"
            stroke-linejoin="round"
            [attr.fill]="node.data.fill"
            [attr.stroke]="node.data.stroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <rect
            *ngSwitchDefault
            [attr.x]="pad"
            [attr.y]="pad"
            [attr.width]="innerW"
            [attr.height]="innerH"
            rx="16"
            [attr.fill]="node.data.fill"
            [attr.stroke]="node.data.stroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
        </ng-container>
      </svg>

      <div
        class="shape-content"
        [class.compact]="isCompact"
        [class.diamond-pad]="node.data.shape === 'diamond'"
        [style.align-items]="verticalAlignCss"
      >
        <div
          *ngIf="editing; else viewTpl"
          class="shape-edit-wrap"
          [style.font-size.px]="node.data.fontSize || 15"
        >
          <div
            class="shape-mirror"
            aria-hidden="true"
            [style.text-align]="node.data.textAlign || 'center'"
          >{{ (node.data.text || '') + '\u200B' }}</div>
          <textarea
            #editorRef
            class="shape-editor"
            rows="1"
            [style.font-size.px]="node.data.fontSize || 15"
            [style.color]="node.data.textColor || '#EDF2FA'"
            [style.text-align]="node.data.textAlign || 'center'"
            [value]="node.data.text || ''"
            [placeholder]="'whiteboard.shape.placeholder' | t"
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
            class="shape-label"
            [style.font-size.px]="node.data.fontSize || 15"
            [style.color]="node.data.textColor || '#EDF2FA'"
            [style.text-align]="node.data.textAlign || 'center'"
            (scroll)="onViewScroll($event)"
          >{{ displayText }}</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-shape {
        position: relative;
        width: 100%;
        height: 100%;
        contain: layout style;
      }
      .shape-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        overflow: visible;
        filter: drop-shadow(0 8px 20px rgba(0, 0, 0, .24));
      }
      .shape-content {
        position: absolute;
        inset: 10px 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .shape-content.compact {
        inset: 4px 7px;
      }
      .shape-content.diamond-pad {
        inset: 22% 20%;
      }
      .shape-edit-wrap {
        display: grid;
        width: 100%;
        max-height: 100%;
      }
      .shape-label {
        max-height: 100%;
        overflow-y: auto;
        scrollbar-width: none;
        &::-webkit-scrollbar {
          display: none;
        }
      }
      .shape-content.compact .shape-label,
      .shape-content.compact .shape-mirror,
      .shape-content.compact .shape-editor {
        line-height: 1.24;
      }
      .shape-label,
      .shape-mirror,
      .shape-editor {
        width: 100%;
        margin: 0;
        padding: 0;
        border: none;
        box-sizing: border-box;
        text-align: center;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        font-weight: 500;
        line-height: 1.4;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .shape-mirror,
      .shape-editor {
        grid-area: 1 / 1;
      }
      .shape-mirror {
        visibility: hidden;
        pointer-events: none;
        overflow: hidden;
      }
      .shape-editor {
        height: 100%;
        overflow-y: auto;
        outline: none;
        resize: none;
        background: transparent;
      }
    `,
  ],
})
export class ShapeWidgetComponent implements WhiteboardWidgetComponent<ShapeNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<ShapeNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<ShapeNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('editorRef') editorRef?: ElementRef<HTMLTextAreaElement>;

  private previewLimit = SHAPE_PREVIEW_CHUNK;
  private lastTextRef = '';

  constructor(private i18n: I18nService) {}

  get displayText(): string {
    const raw = this.node?.data?.text || '';
    if (raw.length <= this.previewLimit) return raw;
    return raw.slice(0, this.previewLimit) + '\n' + this.i18n.t('whiteboard.scrollToLoadMore');
  }

  get svgW(): number {
    return Math.max(20, Math.round(this.node?.width || 180));
  }
  get svgH(): number {
    return Math.max(20, Math.round(this.node?.height || 100));
  }
  get isCompact(): boolean {
    return this.node?.data?.shape !== 'diamond' && (this.svgH <= 84 || this.svgW <= 144);
  }
  get sw(): number {
    return Math.max(1, this.node?.data?.strokeWidth ?? 2);
  }
  get pad(): number {
    return this.sw / 2 + 1;
  }
  get innerW(): number {
    return Math.max(4, this.svgW - this.pad * 2);
  }
  get innerH(): number {
    return Math.max(4, this.svgH - this.pad * 2);
  }
  get pillR(): number {
    return Math.min(this.innerW, this.innerH) / 2;
  }
  get dashArray(): string | null {
    return this.node?.data?.strokeStyle === 'dashed' ? '7 5' : null;
  }
  get verticalAlignCss(): string {
    switch (this.node?.data?.verticalAlign) {
      case 'top': return 'flex-start';
      case 'bottom': return 'flex-end';
      default: return 'center';
    }
  }
  get diamondPoints(): string {
    const cx = this.svgW / 2;
    const cy = this.svgH / 2;
    const p = this.pad + 1;
    return `${cx},${p} ${this.svgW - p},${cy} ${cx},${this.svgH - p} ${p},${cy}`;
  }

  ngOnChanges(changes: SimpleChanges) {
    const text = this.node?.data?.text ?? '';
    if (text !== this.lastTextRef) {
      this.lastTextRef = text;
      if (text.length <= SHAPE_PREVIEW_CHUNK) {
        this.previewLimit = SHAPE_PREVIEW_CHUNK;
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
