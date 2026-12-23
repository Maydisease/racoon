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
        [class.is-selected]="selected"
        [class.is-editing]="editing"
        [style.border-color]="selected || editing ? null : data.border"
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
      bottom: calc(100% + 9px);
      left: 2px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 26px;
      padding: 0 11px 0 9px;
      border-radius: 9px;
      background: var(--rc-pane, #22252E);
      border: 1px solid rgba(var(--rc-dim-rgb, 148, 163, 184), .32);
      box-shadow: 0 3px 10px rgba(var(--rc-shadow-rgb), calc(.22 * var(--rc-shadow-strength)));
      max-width: calc(100% - 4px);
      box-sizing: border-box;
      transition: border-color .15s ease, box-shadow .15s ease;

      &.is-selected {
        border-color: rgba(96, 165, 250, .82);
        box-shadow:
          0 0 0 2.5px rgba(96, 165, 250, .14),
          0 3px 10px rgba(var(--rc-shadow-rgb), calc(.22 * var(--rc-shadow-strength)));
      }

      &.is-editing {
        border-color: #60A5FA;
        box-shadow:
          0 0 0 3px rgba(96, 165, 250, .2),
          0 4px 12px rgba(var(--rc-shadow-rgb), calc(.24 * var(--rc-shadow-strength)));
      }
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
      width: 168px;
      max-width: 100%;
      background: transparent;
      border: none;
      padding: 0;
      color: var(--rc-ink, #E7EEF8);
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.3;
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
