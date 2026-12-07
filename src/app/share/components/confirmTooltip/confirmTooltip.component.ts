import {Component, EventEmitter, Input, OnInit, Output} from '@angular/core';
import {BUTTON_SIZE} from "../button/button.component";

@Component({
  templateUrl: 'confirmTooltip.component.html',
  styleUrls: ['./confirmTooltip.component.scss']
})
export class ConfirmTooltipComponent implements OnInit {

  @Output('onConfirm') public onConfirm = new EventEmitter();
  @Output('onCancel') public onCancel = new EventEmitter();
  @Input('text') text?: string = '';
  @Input() placement: 'top' | 'bottom' = 'bottom';
  @Input() arrowLeft: number | null = null;
  public contentList: string[] = [];

  ngOnInit() {
  }

  protected readonly BUTTON_SIZE = BUTTON_SIZE;
}
