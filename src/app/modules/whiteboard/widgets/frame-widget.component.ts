import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {FrameNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-frame-widget',
  template: `
    <div
      class="wb-frame"
      [style.background]="data.tint"
      [style.border-color]="data.border"
    >
      <div
        class="wb-frame-header"
        [style.border-color]="data.border"
        [attr.title]="'whiteboard.frame.headerTip' | t"
      >
        <span class="wb-frame-dot" [style.background]="data.accent || '#94A3B8'"></span>
        @if (editing) {
          <input
            #titleInput
            class="wb-frame-input"
            [value]="data.title"
            [placeholder]="'whiteboard.frame.placeholder' | t"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (input)="onTitleInput($event)"
            (blur)="editingChange.emit(false)"
            (keydown.enter)="editingChange.emit(false)"
            (keydown.escape)="editingChange.emit(false)"
          />
        } @else {
          <span class="wb-frame-title">{{ data.title || ('whiteboard.untitledFrame' | t) }}</span>
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-frame {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 18px;
      border: 1.5px dashed rgba(var(--rc-dim-rgb, 148, 163, 184), .32);
      box-sizing: border-box;
      transition: background .15s ease, border-color .15s ease;
    }
    .wb-frame-header {
      position: absolute;
      top: -14px;
      left: 14px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 3px 11px 3px 9px;
      border-radius: 9px;
      background: var(--rc-pane, #22252E);
      border: 1px solid rgba(var(--rc-dim-rgb, 148, 163, 184), .32);
      box-shadow: 0 4px 12px rgba(var(--rc-shadow-rgb), calc(.32 * var(--rc-shadow-strength)));
      max-width: calc(100% - 28px);
    }
    .wb-frame-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .wb-frame-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--rc-ink, #E7EEF8);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-frame-input {
      width: 160px;
      background: rgba(var(--rc-ink-rgb), .07);
      border: 1px solid rgba(var(--rc-ink-rgb), .18);
      border-radius: 5px;
      padding: 1px 6px;
      color: var(--rc-text-primary);
      font-size: 12.5px;
      font-weight: 600;
      outline: none;
      user-select: text;
      -webkit-user-select: text;
    }
  `],
})
export class FrameWidgetComponent implements WhiteboardWidgetComponent<FrameNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<FrameNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<FrameNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('titleInput') titleInput?: ElementRef<HTMLInputElement>;

  get data(): FrameNodeData {
    return this.node.data;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['editing']?.currentValue === true) {
      setTimeout(() => {
        const el = this.titleInput?.nativeElement;
        if (el) {
          el.focus();
          el.select();
        }
      });
    }
  }

  onTitleInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.dataChange.emit({title: val});
  }
}
