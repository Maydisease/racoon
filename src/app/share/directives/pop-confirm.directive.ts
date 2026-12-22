import {
  ApplicationRef,
  ComponentRef,
  Directive,
  ElementRef,
  EnvironmentInjector,
  EventEmitter,
  HostListener,
  Input,
  NgZone,
  OnDestroy,
  Output,
  createComponent,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {
  GlassConfirmPopoverComponent,
  GlassPopoverAnchorRect,
  GlassPopoverPlacement,
} from '../components/glassConfirmPopover/glass-confirm-popover.component';
import {I18nService} from '../i18n';

@Directive({
  selector: '[popConfirm]',
  exportAs: 'popConfirm',
})
export class PopConfirmDirective implements OnDestroy {
  @Input('popConfirm') content?: string;
  @Input() popConfirmMessage?: string;
  @Input() popConfirmOk?: string;
  @Input() popConfirmCancel?: string;
  @Input() popConfirmDanger = true;
  @Input() popConfirmPlacement: GlassPopoverPlacement = 'bottom';

  @Output('confirmHandle') confirmHandle = new EventEmitter<MouseEvent>();
  @Output('popConfirmOpen') openChange = new EventEmitter<boolean>();

  private popoverRef?: ComponentRef<GlassConfirmPopoverComponent>;
  private popoverSubs?: Subscription;
  private unbindScroll?: () => void;
  private suppressNextClick = false;

  constructor(
    private appRef: ApplicationRef,
    private envInjector: EnvironmentInjector,
    private elementRef: ElementRef<HTMLElement>,
    private zone: NgZone,
    private i18n: I18nService,
  ) {}

  show($event: MouseEvent): void {
    this.close();

    const hostEl = this.elementRef.nativeElement;
    const rect = hostEl.getBoundingClientRect();
    const anchorRect: GlassPopoverAnchorRect = {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };

    const {title, message} = this.resolveCopy(this.content || '', this.popConfirmMessage);

    const ref = createComponent(GlassConfirmPopoverComponent, {
      environmentInjector: this.envInjector,
    });
    this.popoverRef = ref;

    document.body.appendChild(ref.location.nativeElement);
    this.appRef.attachView(ref.hostView);

    ref.setInput('anchorRect', anchorRect);
    ref.setInput('preferredPlacement', this.popConfirmPlacement);
    ref.setInput('title', title);
    ref.setInput('message', message);
    ref.setInput('confirmText', this.popConfirmOk || this.i18n.t('common.confirm'));
    ref.setInput('cancelText', this.popConfirmCancel || this.i18n.t('common.cancel'));
    ref.setInput('danger', this.popConfirmDanger);
    ref.setInput('open', true);
    ref.changeDetectorRef.detectChanges();

    this.popoverSubs = new Subscription();
    this.popoverSubs.add(
      ref.instance.confirm.subscribe(() => {
        this.confirmHandle.emit($event);
        this.close();
      })
    );
    this.popoverSubs.add(
      ref.instance.cancel.subscribe(() => {
        this.close();
      })
    );

    this.bindAncestorScrollDismiss(hostEl);
    this.openChange.emit(true);
  }

  @HostListener('mousedown', ['$event'])
  onHostMouseDown($event: MouseEvent): void {
    if (this.popoverRef) {
      this.suppressNextClick = true;
      $event.stopPropagation();
    }
  }

  @HostListener('click', ['$event'])
  handle($event: MouseEvent): void {
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      $event.stopPropagation();
      return;
    }
    if (!this.content) {
      return;
    }
    $event.stopPropagation();
    this.show($event);
  }

  close(): void {
    this.unbindScroll?.();
    this.unbindScroll = undefined;
    this.popoverSubs?.unsubscribe();
    this.popoverSubs = undefined;

    if (this.popoverRef) {
      const ref = this.popoverRef;
      this.popoverRef = undefined;
      ref.setInput('open', false);
      this.appRef.detachView(ref.hostView);
      ref.destroy();
      this.openChange.emit(false);
    }
  }

  ngOnDestroy(): void {
    this.close();
  }

  private resolveCopy(raw: string, explicitMessage?: string): {title: string; message: string} {
    const trimmed = raw.trim();
    if (explicitMessage !== undefined) {
      return {title: trimmed, message: explicitMessage.trim()};
    }
    const nl = trimmed.indexOf('\n');
    if (nl > 0) {
      return {
        title: trimmed.slice(0, nl).trim(),
        message: trimmed.slice(nl + 1).trim(),
      };
    }
    // 自动把「主问句？补充说明。」拆成主标题 + 柔和副文案
    const qMatch = trimmed.match(/^(.+?[？?])\s*(.+)$/);
    if (qMatch && qMatch[2].trim().length > 0) {
      return {
        title: qMatch[1].trim(),
        message: qMatch[2].trim(),
      };
    }
    return {title: trimmed, message: ''};
  }

  private bindAncestorScrollDismiss(hostEl: HTMLElement): void {
    this.unbindScroll?.();
    this.zone.runOutsideAngular(() => {
      const onScroll = (ev: Event) => {
        const target = ev.target;
        if (target === document || (target instanceof Node && target.contains(hostEl))) {
          this.zone.run(() => this.close());
        }
      };
      window.addEventListener('scroll', onScroll, {capture: true, passive: true});
      this.unbindScroll = () => {
        window.removeEventListener('scroll', onScroll, {capture: true});
      };
    });
  }
}
