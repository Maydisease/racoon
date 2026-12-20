import {ThemeService} from '../../theme/theme.service';
import {Subscription} from 'rxjs';
import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Injectable, Input,
  NgZone, OnChanges, OnDestroy, ViewChild, inject,
} from '@angular/core';
import {createGlass, GlassKind} from './liquid-glass-renderer';

/** Provide once on a feature container. All its surfaces share a single GPU context. */
@Injectable()
export class LiquidGlassScene implements OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly engine = this.zone.runOutsideAngular(() => createGlass());
  readonly set = this.engine.set;
  readonly get = this.engine.get;
  readonly setRenderer = this.engine.setRenderer;
  readonly getRenderer = this.engine.getRenderer;
  private readonly theme = inject(ThemeService);
  private palette?: Subscription;
  readonly color = this.engine.color;
  readonly solidPane = this.engine.solidPane;

  bindSurface(dark: string) {
    this.palette?.unsubscribe();
    this.palette = this.theme.theme$.subscribe(theme => {
      const surface = theme.id === 'snow' ? '#fbfdfc' : dark;
      this.zone.runOutsideAngular(() => this.engine.color(surface));
    });
  }
  readonly image = this.engine.image;
  readonly refresh = this.engine.refresh;

  mount(host: HTMLElement, canvas: HTMLCanvasElement, kind: GlassKind) {
    return this.zone.runOutsideAngular(() => this.engine.mount(host, canvas, kind));
  }

  ngOnDestroy(): void {
    this.palette?.unsubscribe();
    this.engine.destroy();
  }
}

@Component({
  selector: 'racoon-liquid-glass',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<canvas #pixels aria-hidden="true"></canvas><div class="glass-content"><ng-content></ng-content></div>',
  host: {'[attr.data-lg-kind]': 'kind'},
  styleUrls: ['./liquid-glass.component.scss'],
})
export class LiquidGlassComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() kind: GlassKind = 'card';
  @ViewChild('pixels') private pixels?: ElementRef<HTMLCanvasElement>;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly scene = inject(LiquidGlassScene);
  private detach?: () => void;

  ngAfterViewInit(): void {
    this.attach();
  }

  ngOnChanges(): void {
    if (this.detach) this.attach();
  }

  private attach(): void {
    this.detach?.();
    if (this.pixels) this.detach = this.scene.mount(this.host.nativeElement, this.pixels.nativeElement, this.kind);
  }

  ngOnDestroy(): void {
    this.detach?.();
  }
}
