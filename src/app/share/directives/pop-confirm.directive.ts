import {Directive, Input, ElementRef, HostListener, OnDestroy, ComponentRef, EventEmitter, Output} from '@angular/core';
import {ConnectedPosition, Overlay, OverlayRef, OverlayPositionBuilder} from '@angular/cdk/overlay';
import {ComponentPortal} from '@angular/cdk/portal';
import {Subscription} from 'rxjs';
import {ConfirmTooltipComponent} from "../components/confirmTooltip/confirmTooltip.component";

const CONFIRM_POSITIONS: ConnectedPosition[] = [
  {originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 8},
  {originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -8},
  {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8},
  {originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8},
  {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8},
  {originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8},
];

@Directive({
  selector: '[popConfirm]',
  exportAs: 'popConfirm'
})
export class PopConfirmDirective implements OnDestroy {
  @Input('popConfirm') content?: string;
  @Output('confirmHandle') confirmHandle = new EventEmitter<MouseEvent>();
  @Output('popConfirmOpen') openChange = new EventEmitter<boolean>();
  private overlayRef?: OverlayRef;
  private positionSub?: Subscription;
  private rafId: number | null = null;

  constructor(
    private overlay: Overlay,
    private overlayPositionBuilder: OverlayPositionBuilder,
    private elementRef: ElementRef<HTMLElement>
  ) {
  }

  show($event: MouseEvent) {
    this.close();

    const positionStrategy = this.overlayPositionBuilder
      .flexibleConnectedTo(this.elementRef)
      .withViewportMargin(8)
      .withPositions(CONFIRM_POSITIONS);

    this.overlayRef = this.overlay.create({
      positionStrategy,
      hasBackdrop: false,
      scrollStrategy: this.overlay.scrollStrategies.reposition()
    });

    const confirmTooltipPortal = new ComponentPortal(ConfirmTooltipComponent);
    const tooltipRef: ComponentRef<ConfirmTooltipComponent> = this.overlayRef.attach(confirmTooltipPortal);
    tooltipRef.instance.text = this.content;

    this.positionSub = positionStrategy.positionChanges.subscribe((change) => {
      tooltipRef.instance.placement = change.connectionPair.overlayY === 'bottom' ? 'top' : 'bottom';
      tooltipRef.changeDetectorRef.detectChanges();
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
      }
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        if (!this.overlayRef) {
          return;
        }
        const originRect = this.elementRef.nativeElement.getBoundingClientRect();
        const overlayRect = this.overlayRef.overlayElement.getBoundingClientRect();
        if (overlayRect.width > 0) {
          const center = originRect.left + originRect.width / 2 - overlayRect.left;
          tooltipRef.instance.arrowLeft = Math.max(14, Math.min(overlayRect.width - 14, Math.round(center)));
          tooltipRef.changeDetectorRef.detectChanges();
        }
      });
    });

    tooltipRef.instance.onConfirm.subscribe(() => {
      this.confirmHandle.emit($event);
      this.close();
    });
    tooltipRef.instance.onCancel.subscribe(() => {
      this.close();
    });
    this.openChange.emit(true);
  }

  @HostListener('click', ['$event'])
  handle($event: MouseEvent) {
    if (!this.content) {
      return;
    }
    this.show($event);
  }

  close() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.positionSub?.unsubscribe();
    this.positionSub = undefined;
    if (this.overlayRef) {
      this.overlayRef.dispose();
      this.overlayRef = undefined;
      this.openChange.emit(false);
    }
  }

  ngOnDestroy() {
    this.close();
  }
}
