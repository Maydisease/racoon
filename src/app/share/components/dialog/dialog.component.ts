import {Component, EventEmitter, HostListener, Input, Output} from '@angular/core';

@Component({
  selector: 'easy-dialog',
  templateUrl: 'dialog.component.html',
  styleUrls: ['./dialog.component.scss']
})
export class DialogComponent {

  @Input('title') title = '';
  @Input('width') width = 560;
  @Input('dismissible') dismissible = true;
  @Output('closeEvent') closeEvent = new EventEmitter<void>();

  private pressedOnMask = false;

  @HostListener('document:keydown.escape')
  escapeHandle() {
    if (this.dismissible) {
      this.closeEvent.emit();
    }
  }

  maskDownHandle($event: MouseEvent) {
    this.pressedOnMask = $event.target === $event.currentTarget;
  }

  maskUpHandle($event: MouseEvent) {
    if (this.dismissible && this.pressedOnMask && $event.target === $event.currentTarget) {
      this.closeEvent.emit();
    }
    this.pressedOnMask = false;
  }
}
