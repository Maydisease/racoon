import {ChangeDetectorRef, Component, OnDestroy, OnInit} from '@angular/core';
import {NavigationEnd, Router} from '@angular/router';
import {Subscription, filter} from 'rxjs';
import {LiquidGlassScene} from '../../share/components/liquidGlass/liquid-glass.component';
import {SidebarLayoutService} from '../../share/services/sidebar-layout.service';

export interface TransformNavItem {
  label: string;
  value: string;
  icon: 'icon' | 'image' | 'json' | 'diff' | 'base64' | 'url' | 'hash' | 'aes' | 'sm2' | 'sm3' | 'sm4' | 'totp';
}

export interface TransformNavGroup {
  title: string;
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
      title: '图像与格式',
      items: [
        {label: 'PNG To Icon', value: 'png2Icon', icon: 'icon'},
        {label: 'Image To Base64', value: 'image2Base64', icon: 'image'},
        {label: 'Format JSON', value: 'formatJson', icon: 'json'},
        {label: 'Text Diff', value: 'textDiff', icon: 'diff'},
      ],
    },
    {
      title: '文本编解码',
      items: [
        {label: 'Text To Base64', value: 'text2Base64', icon: 'base64'},
        {label: 'URL Encode', value: 'urlEncode', icon: 'url'},
        {label: 'Text To MD5', value: 'text2Md5', icon: 'hash'},
      ],
    },
    {
      title: '加解密与安全',
      items: [
        {label: 'Text To AES', value: 'aes', icon: 'aes'},
        {label: 'Text To SM2 (RSA)', value: 'sm2', icon: 'sm2'},
        {label: 'Text To SM3 (Hash)', value: 'sm3', icon: 'sm3'},
        {label: 'Text To SM4 (AES)', value: 'sm4', icon: 'sm4'},
        {label: '2FA (TOTP)', value: 'totp', icon: 'totp'},
      ],
    },
  ];

  public activePath = 'png2Icon';
  private subs = new Subscription();

  constructor(
    public sidebarLayout: SidebarLayoutService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    glass: LiquidGlassScene,
  ) {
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
