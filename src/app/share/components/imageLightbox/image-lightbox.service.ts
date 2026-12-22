import {Injectable, OnDestroy} from '@angular/core';
import {NavigationStart, Router} from '@angular/router';
import {BehaviorSubject, Observable, Subscription} from 'rxjs';
import {filter} from 'rxjs/operators';
import {i18nT} from '../../i18n';

export interface LightboxImageItem {
  src: string;
  alt?: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface LightboxSourceRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LightboxOpenOptions {
  /** 调用方身份标识：用于防止非活跃组件误关闭/误清缓存他人打开的灯箱 */
  owner?: object;
  /** 动态提供左侧避让偏移量（如笔记侧栏、白板侧栏宽度） */
  leftOffsetProvider?: () => number;
  /** 单图模式下翻页提示文案 */
  singleImageHint?: string;
  /** 打开时的源图屏幕坐标（用于苹果照片级 FLIP 原位展开动效） */
  sourceRect?: LightboxSourceRect | null;
  /** 按当前图索引动态查询源图屏幕坐标（用于切图或关闭时丝滑飞回原位） */
  getSourceRect?: (index: number) => LightboxSourceRect | null;
  /** 灯箱开关状态回调（仅针对本次打开会话） */
  onOpenChange?: (open: boolean) => void;
}

export interface ImageLightboxHost {
  readonly isOpen: boolean;
  leftOffsetProvider?: () => number;
  singleImageHint: string;
  open(
    images: LightboxImageItem[],
    initialIndex?: number,
    transition?: {
      sourceRect?: LightboxSourceRect | null;
      getSourceRect?: (index: number) => LightboxSourceRect | null;
    },
  ): void;
  close(immediate?: boolean): void;
  updateLeftOffset(): void;
  clearOptimizedCache(): void;
}


@Injectable({providedIn: 'root'})
export class ImageLightboxService implements OnDestroy {
  private host: ImageLightboxHost | null = null;
  private activeOwner: object | null = null;
  private activeOnOpenChange?: (open: boolean) => void;
  private openSubject = new BehaviorSubject<boolean>(false);
  private routerSub: Subscription;

  public readonly open$: Observable<boolean> = this.openSubject.asObservable();

  constructor(router: Router) {
    this.routerSub = router.events
      .pipe(filter((ev): ev is NavigationStart => ev instanceof NavigationStart))
      .subscribe(() => {
        if (this.isOpen) {
          this.close(undefined, true);
        }
      });
  }

  ngOnDestroy(): void {
    this.routerSub.unsubscribe();
  }

  public get isOpen(): boolean {
    return !!(this.host?.isOpen || this.openSubject.value);
  }

  public isOpenFor(owner: object): boolean {
    return this.isOpen && this.activeOwner === owner;
  }

  public registerHost(host: ImageLightboxHost): void {
    this.host = host;
  }

  public unregisterHost(host: ImageLightboxHost): void {
    if (this.host !== host) {
      return;
    }
    this.host = null;
    if (this.openSubject.value) {
      this.handleHostOpenChange(false);
    } else {
      this.activeOwner = null;
      this.activeOnOpenChange = undefined;
    }
  }

  public open(
    images: LightboxImageItem[],
    initialIndex = 0,
    options: LightboxOpenOptions = {},
  ): void {
    if (!this.host) {
      return;
    }
    const valid = images.filter((item) => !!item?.src);
    if (!valid.length) {
      return;
    }

    // 若之前已打开旧会话，先立刻干净收口并通知旧调用方关闭
    if (this.host.isOpen) {
      this.host.close(true);
    }

    this.activeOwner = options.owner ?? null;
    this.activeOnOpenChange = options.onOpenChange;
    this.host.leftOffsetProvider = options.leftOffsetProvider;
    this.host.singleImageHint = options.singleImageHint || i18nT('common.lightbox.singleImageHint');
    this.host.open(valid, initialIndex, {
      sourceRect: options.sourceRect ?? null,
      getSourceRect: options.getSourceRect,
    });
  }

  public close(owner?: object, immediate = false): void {
    if (owner !== undefined && this.activeOwner !== owner) {
      return;
    }
    if (this.host?.isOpen) {
      this.host.close(immediate || owner !== undefined);
      return;
    }
    if (this.openSubject.value) {
      this.handleHostOpenChange(false);
    }
  }

  public updateLeftOffset(owner?: object): void {
    if (!this.host || !this.host.isOpen) {
      return;
    }
    if (owner !== undefined && this.activeOwner !== owner) {
      return;
    }
    this.host.updateLeftOffset();
  }

  public clearOptimizedCache(owner?: object): void {
    if (!this.host) {
      return;
    }
    // 防止后台非活跃组件切笔记时误清正在展示中的灯箱图片缓存
    if (this.host.isOpen && owner !== undefined && this.activeOwner !== owner) {
      return;
    }
    this.host.clearOptimizedCache();
  }

  public handleHostOpenChange(open: boolean): void {
    const prevCallback = this.activeOnOpenChange;
    if (this.openSubject.value !== open) {
      this.openSubject.next(open);
    }
    if (!open) {
      this.activeOwner = null;
      this.activeOnOpenChange = undefined;
    }
    if (prevCallback) {
      try {
        prevCallback(open);
      } catch {
      }
    }
  }
}
