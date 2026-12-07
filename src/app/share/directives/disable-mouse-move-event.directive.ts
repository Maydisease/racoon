import {Directive, ElementRef, HostListener} from "@angular/core";
import {Overlay, OverlayPositionBuilder} from "@angular/cdk/overlay";

@Directive({selector: '[disable-mouse-move-event]'})
export class DisableMouseMoveEventDirective {
  constructor(
    private overlay: Overlay,
    private overlayPositionBuilder: OverlayPositionBuilder,
    private elementRef: ElementRef
  ) {
  }


  @HostListener('mousemove', ['$event'])
  handle($event: MouseEvent) {
    $event.stopPropagation();
    $event.preventDefault();
  }
}
