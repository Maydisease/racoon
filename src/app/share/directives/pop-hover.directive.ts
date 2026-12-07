import {Directive, Input, ElementRef, HostListener, OnDestroy, ComponentRef} from '@angular/core';
import {ConnectedPosition, Overlay, OverlayRef, OverlayPositionBuilder} from '@angular/cdk/overlay';
import {ComponentPortal} from '@angular/cdk/portal';
import {Subscription} from 'rxjs';
import {TooltipComponent} from "../components/tooltip/tooltip.component";

const TOOLTIP_POSITIONS: ConnectedPosition[] = [
  {originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 8},
  {originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -8},
  {originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8},
  {originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8},
  {originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8},
  {originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8},
];

@Directive({
  selector: '[popHover]'
})
export class PopHoverDirective implements OnDestroy {
  @Input('popHover') content?: string;
  private overlayRef?: OverlayRef;
  private positionSub?: Subscription;
  private rafId: number | null = null;

  constructor(
    private overlay: Overlay,
    private overlayPositionBuilder: OverlayPositionBuilder,
    private elementRef: ElementRef<HTMLElement>
  ) {
  }

  show() {
    this.close();

    const positionStrategy = this.overlayPositionBuilder
      .flexibleConnectedTo(this.elementRef)
      .withViewportMargin(8)
      .withPositions(TOOLTIP_POSITIONS);

    this.overlayRef = this.overlay.create({
      positionStrategy,
      hasBackdrop: false,
      scrollStrategy: this.overlay.scrollStrategies.reposition()
    });

    const tooltipPortal = new ComponentPortal(TooltipComponent);
    const tooltipRef: ComponentRef<TooltipComponent> = this.overlayRef.attach(tooltipPortal);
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
          tooltipRef.instance.arrowLeft = Math.max(11, Math.min(overlayRect.width - 11, Math.round(center)));
          tooltipRef.changeDetectorRef.detectChanges();
        }
      });
    });
  }

  @HostListener('mouseenter')
  handle() {
    if (!this.content) {
      return;
    }
    this.show();
  }

  @HostListener('mouseleave')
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
    }
  }

  @HostListener('mousedown')
  onMouseDown() {
    this.close();
  }

  @HostListener('click')
  click() {
    this.close();
  }

  ngOnDestroy() {
    this.close();
  }
}
