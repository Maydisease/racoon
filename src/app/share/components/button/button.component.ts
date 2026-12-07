import {Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges} from '@angular/core';

enum TYPE {
  normal = "normal",
  danger = "danger",
  primary = "primary",
}

type ButtonType = "normal" | "danger" | "primary";


export enum BUTTON_SIZE {
  small = "small",
  medium = "medium",
  large = "large"
}

@Component({
  selector: 'easy-button',
  templateUrl: 'button.component.html',
  styleUrls: ['./button.component.scss'],
})

export class ButtonComponent implements OnInit, OnChanges {

  @Input('iconType') iconType?: string;
  @Input('size') size: BUTTON_SIZE = BUTTON_SIZE.large;
  @Input('padding') padding: number = 10;
  @Input('type') type: ButtonType = TYPE.normal;
  @Input('disable') disable = false;
  @Input('secTip') secTip?: string;
  @Output('onConfirm') onConfirm = new EventEmitter();

  public isLoading = false;

  get $padding() {
    return {
      [BUTTON_SIZE.small]: 6,
      [BUTTON_SIZE.medium]: 8,
      [BUTTON_SIZE.large]: 10,
    }[this.size]
  }

  get $classNames() {
    return {[this.size]: true, 'label': true}
  }

  constructor() {
  }

  ngOnInit() {
  }

  ngOnChanges(changes: SimpleChanges) {
  }

  confirmHandle($event: MouseEvent) {

    if (this.disable) {
      return;
    }

    this.onConfirm && this.onConfirm.emit($event);
  }

  clickHandle() {

    if (this.disable) {
      return;
    }

    if (!this.secTip) {
      this.onConfirm && this.onConfirm.emit();
    }
  }

  emptyHandle() {
  }

  protected readonly TYPE = TYPE;
}
