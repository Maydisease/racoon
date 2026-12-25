import {ChangeDetectorRef, Component, OnDestroy, OnInit} from '@angular/core';
import {NavigationEnd, Router} from '@angular/router';
import {Subscription, filter} from 'rxjs';
import {LiquidGlassScene} from '../../share/components/liquidGlass/liquid-glass.component';
import {SidebarLayoutService} from '../../share/services/sidebar-layout.service';
import {TranslationKey} from '../../share/i18n';

export interface TransformNavItem {
  labelKey: TranslationKey;
  descKey: TranslationKey;
  value: string;
  icon: 'icon' | 'image' | 'json' | 'diff' | 'base64' | 'url' | 'hash' | 'aes' | 'sm2' | 'sm3' | 'sm4' | 'totp';
}

export interface TransformNavGroup {
  titleKey: TranslationKey;
  items: TransformNavItem[];
}

@Component({
  selector: '',
  providers: [LiquidGlassScene],
  templateUrl: 'transform.component.html',
  styleUrls: ['./transform.component.scss'],
})
export class TransformComponent implements OnInit, OnDestroy {
  public readonly navGroups: TransformNavGroup[] = [
    {
      titleKey: 'transform.group.imageAndFormat',
      items: [
        {labelKey: 'transform.tool.png2Icon.title', descKey: 'transform.tool.png2Icon.desc', value: 'png2Icon', icon: 'icon'},
        {labelKey: 'transform.tool.image2Base64.title', descKey: 'transform.tool.image2Base64.desc', value: 'image2Base64', icon: 'image'},
        {labelKey: 'transform.tool.formatJson.title', descKey: 'transform.tool.formatJson.desc', value: 'formatJson', icon: 'json'},
        {labelKey: 'transform.tool.textDiff.title', descKey: 'transform.tool.textDiff.desc', value: 'textDiff', icon: 'diff'},
      ],
    },
    {
      titleKey: 'transform.group.textCodec',
      items: [
        {labelKey: 'transform.tool.text2Base64.title', descKey: 'transform.tool.text2Base64.desc', value: 'text2Base64', icon: 'base64'},
        {labelKey: 'transform.tool.urlEncode.title', descKey: 'transform.tool.urlEncode.desc', value: 'urlEncode', icon: 'url'},
        {labelKey: 'transform.tool.text2Md5.title', descKey: 'transform.tool.text2Md5.desc', value: 'text2Md5', icon: 'hash'},
      ],
    },
    {
      titleKey: 'transform.group.cryptoSecurity',
      items: [
        {labelKey: 'transform.tool.aes.title', descKey: 'transform.tool.aes.desc', value: 'aes', icon: 'aes'},
        {labelKey: 'transform.tool.sm2.title', descKey: 'transform.tool.sm2.desc', value: 'sm2', icon: 'sm2'},
        {labelKey: 'transform.tool.sm3.title', descKey: 'transform.tool.sm3.desc', value: 'sm3', icon: 'sm3'},
        {labelKey: 'transform.tool.sm4.title', descKey: 'transform.tool.sm4.desc', value: 'sm4', icon: 'sm4'},
        {labelKey: 'transform.tool.totp.title', descKey: 'transform.tool.totp.desc', value: 'totp', icon: 'totp'},
      ],
    },
  ];

  public activePath = 'png2Icon';
  public readonly initialSidebarWidth: string;
  private subs = new Subscription();

  constructor(
    public sidebarLayout: SidebarLayoutService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    glass: LiquidGlassScene,
  ) {
    this.initialSidebarWidth = `${this.sidebarLayout.getWidth('transform')}px`;
    glass.bindSurface('#1B1D22');
    // The solid workspace needs a much lighter touch than the wallpaper preset.
    glass.set({tint: 7, rim: 9, width: 4, angle: 325});
    glass.setRenderer('webgl');
  }

  ngOnInit(): void {
    this.syncActivePath();
    this.sidebarLayout.setModuleAvailable('transform', true);
    this.subs.add(
      this.sidebarLayout.collapsed$.subscribe(() => {
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.router.events
        .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
        .subscribe(() => {
          this.syncActivePath();
          this.cdr.markForCheck();
        })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.sidebarLayout.setModuleAvailable('transform', false);
  }

  private syncActivePath(): void {
    const clean = (this.router.url || '').split('?')[0].split('#')[0];
    const seg = clean.split('/').filter(Boolean).pop() || 'png2Icon';
    this.activePath = seg === 'transform' ? 'png2Icon' : seg;
  }
}
