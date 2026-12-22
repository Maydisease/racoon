import {Directive, inject, Input, NgZone, OnDestroy, TemplateRef, ViewContainerRef} from '@angular/core';

/** Keep one glass surface per selected row until it finishes fading out. */
@Directive({selector: '[noteSelection]', standalone: true})
export class NoteSelectionDirective implements OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly container = inject(ViewContainerRef);
  private readonly template = inject(TemplateRef<unknown>);
  private surface?: HTMLElement;
  private animation?: Animation;
  private from = 0;
  private to = 0;

  @Input() set noteSelection(active: boolean) {
    if (!this.surface) {
      if (!active) return;
      this.surface = this.container.createEmbeddedView(this.template).rootNodes[0] as HTMLElement;
    }

    // A quick return to this row continues from its current opacity, without a layout read.
    const target = active ? 1 : 0;
    const progress = this.animation?.effect?.getComputedTiming().progress ?? 0;
    this.from += (this.to - this.from) * progress;
    this.to = target;
    this.animation?.cancel();
    const duration = (active ? 130 : 190) * Math.abs(target - this.from);
    if (duration < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.finish(active);
      return;
    }
    const animation = this.surface.animate([{opacity: this.from}, {opacity: target}], {
      duration, easing: 'ease-out', fill: 'both',
    });
    this.animation = animation;
    animation.onfinish = () => {
      if (animation === this.animation) this.finish(active);
    };
  }

  private finish(active: boolean) {
    this.animation?.cancel();
    this.animation = undefined;
    this.from = active ? 1 : 0;
    if (!active) {
      // WebKit's finish event may run outside Angular. Flush the removal in this turn.
      this.surface = undefined;
      this.zone.run(() => this.container.clear());
    }
  }

  ngOnDestroy() {
    this.animation?.cancel();
    this.animation = undefined;
  }
}
