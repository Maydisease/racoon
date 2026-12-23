import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import {ShapeNodeData, TextColorSpan, WhiteboardNode} from '../whiteboard.types';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-shape-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-shape">
      <svg
        class="shape-svg"
        [class.no-shadow]="isNoSurface"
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
            [attr.fill]="resolvedFill"
            [attr.stroke]="resolvedStroke"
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
            [attr.fill]="resolvedFill"
            [attr.stroke]="resolvedStroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <ellipse
            *ngSwitchCase="'ellipse'"
            [attr.cx]="svgW / 2"
            [attr.cy]="svgH / 2"
            [attr.rx]="innerW / 2"
            [attr.ry]="innerH / 2"
            [attr.fill]="resolvedFill"
            [attr.stroke]="resolvedStroke"
            [attr.stroke-width]="sw"
            [attr.stroke-dasharray]="dashArray"
          />
          <polygon
            *ngSwitchCase="'diamond'"
            [attr.points]="diamondPoints"
            stroke-linejoin="round"
            [attr.fill]="resolvedFill"
            [attr.stroke]="resolvedStroke"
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
            [attr.fill]="resolvedFill"
            [attr.stroke]="resolvedStroke"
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
        <wb-rich-text
          class="shape-rich-text"
          [nodeId]="node.id"
          [text]="node.data.text || ''"
          [textSpans]="node.data.textSpans"
          [baseColor]="node.data.textColor || '#EDF2FA'"
          [editing]="editing"
          [fontSize]="node.data.fontSize || 15"
          [fontWeight]="500"
          [lineHeight]="isCompact ? 1.24 : 1.4"
          [textAlign]="node.data.textAlign || 'center'"
          [placeholder]="'whiteboard.shape.placeholder' | t"
          [emptyHint]="''"
          [scrollMoreHint]="'whiteboard.scrollToLoadMore' | t"
          (richChange)="onRichChange($event)"
          (editingChange)="editingChange.emit($event)"
        ></wb-rich-text>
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
      .shape-svg.no-shadow {
        filter: none;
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
      .shape-rich-text {
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
      }
    `,
  ],
})
export class ShapeWidgetComponent implements WhiteboardWidgetComponent<ShapeNodeData> {
  @Input() node!: WhiteboardNode<ShapeNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<ShapeNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  constructor(public i18n: I18nService) {}

  get svgW(): number {
    return Math.max(20, Math.round(this.node?.width || 180));
  }
  get svgH(): number {
    return Math.max(20, Math.round(this.node?.height || 100));
  }
  get isCompact(): boolean {
    return this.node?.data?.shape !== 'diamond' && (this.svgH <= 84 || this.svgW <= 144);
  }
  // Always keep strokeWidth & pad reserved even when stroke === 'transparent' (no border)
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
  get resolvedFill(): string {
    const f = this.node?.data?.fill;
    return !f || f === 'transparent' ? 'none' : f;
  }
  get resolvedStroke(): string {
    const s = this.node?.data?.stroke;
    return !s || s === 'transparent' ? 'transparent' : s;
  }
  get isNoSurface(): boolean {
    return this.resolvedFill === 'none' && this.resolvedStroke === 'transparent';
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

  onRichChange(payload: {text: string; textSpans: TextColorSpan[]}): void {
    this.dataChange.emit({text: payload.text, textSpans: payload.textSpans});
  }
}
