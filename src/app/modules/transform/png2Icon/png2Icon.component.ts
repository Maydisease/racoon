import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {Invoke} from "../../../share/services/invokeInterface.service";
import {I18nService} from "../../../share/i18n";
import {
  LIQUID_GLASS_DEFAULTS,
  LiquidGlassItem,
  LiquidGlassStageRenderer,
  MACOS26_WALLPAPERS,
  MacOsWallpaperScene,
} from './liquid-glass-engine';

interface FilePreviewInfo {
  type: string;
  size: number;
  url: string;
}

export interface IconSlotItem {
  size: number;
  type: string;
  blob: Blob | null;
  is2x: boolean;
  url: string;
}

type ScaleTab = '1x' | '2x';
type SurfaceTheme = 'checker' | 'dark' | 'light';

const createDefaultDataList = (): IconSlotItem[] => [
  {size: 16, type: '', url: '', is2x: false, blob: null},
  {size: 32, type: '', url: '', is2x: false, blob: null},
  {size: 64, type: '', url: '', is2x: false, blob: null},
  {size: 128, type: '', url: '', is2x: false, blob: null},
  {size: 256, type: '', url: '', is2x: false, blob: null},
  {size: 512, type: '', url: '', is2x: false, blob: null},
];

const createDefaultDataList2x = (): IconSlotItem[] => [
  {size: 16, type: '', url: '', is2x: true, blob: null},
  {size: 32, type: '', url: '', is2x: true, blob: null},
  {size: 64, type: '', url: '', is2x: true, blob: null},
  {size: 128, type: '', url: '', is2x: true, blob: null},
  {size: 256, type: '', url: '', is2x: true, blob: null},
  {size: 512, type: '', url: '', is2x: true, blob: null},
];

/** Display size in the left vertical specimen rail.
 *  16–128 actual px stay strict 1:1; oversized 256/512/1024 step up cleanly within the vertical rail. */
const RAIL_DISPLAY_MAP: Record<number, number> = {
  16: 16,
  32: 32,
  64: 64,
  128: 128,
  256: 144,
  512: 160,
  1024: 172,
};

const STAGE_MAX_FIT_PX = 180;

@Component({
  selector: '',
  templateUrl: 'png2Icon.component.html',
  styleUrls: ['./png2Icon.component.scss'],
})
export class Png2IconComponent implements OnInit, OnDestroy {
  @ViewChild('fileInputRef') fileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('lgDesktopRef') lgDesktopRef?: ElementRef<HTMLDivElement>;
  @ViewChild('lgSkyRef') lgSkyRef?: ElementRef<HTMLDivElement>;
  @ViewChild('lgDockRef') lgDockRef?: ElementRef<HTMLElement>;

  public readonly wallpapers: MacOsWallpaperScene[] = MACOS26_WALLPAPERS;
  public activeWallpaperIndex = 0;
  public menuClockText = '';

  public outputAddress = '';
  public outputDate?: number;
  public sourceNotice = '';
  public errorMessage = '';
  public sourceAppName = 'Racoon';
  public isSelectedFile = false;
  public isConverting = false;
  public transformDone = false;
  public isDragOver = false;
  public has2xAssets = false;

  public activeScale: ScaleTab = '1x';
  public selectedSize = 512;
  public surfaceTheme: SurfaceTheme = 'checker';
  public microZoom: 1 | 2 | 4 = 1;
  public actualSizeLightboxOpen = false;

  private dragDepth = 0;
  private glassRenderer = new LiquidGlassStageRenderer({...LIQUID_GLASS_DEFAULTS});
  private wallImgCache = new Map<number, HTMLImageElement>();
  private currentWallImg: HTMLImageElement | null = null;
  private glassRafId = 0;
  private skyResizeObserver: ResizeObserver | null = null;
  private observedSkyEl: HTMLElement | null = null;
  private clockTimer: any = null;
  private localeSub?: Subscription;
  private loadedMeta: {fileName: string; width: number; height: number; cropped: boolean; is2x: boolean} | null = null;
  private errorSpec:
    | {kind: 'unsupported'; fileName: string}
    | {kind: 'readFailed'; fileName: string}
    | {kind: 'tooSmall'; width: number; height: number}
    | {kind: 'convertFailed'; raw?: string}
    | {kind: 'noResources'}
    | null = null;
  private destroyed = false;

  public dataList: IconSlotItem[] = createDefaultDataList();
  public dataList2x: IconSlotItem[] = createDefaultDataList2x();

  constructor(
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private readonly i18n: I18nService,
  ) {}

  private mountRaf1 = 0;
  private mountRaf2 = 0;

  ngOnInit() {
    this.updateClock();
    this.clockTimer = setInterval(() => this.updateClock(), 15000);
    this.localeSub = this.i18n.locale$.subscribe(() => {
      this.updateClock();
      this.refreshLocalizedStatus();
      this.cdr.markForCheck();
    });
    // Defer WebGL wallpaper scene loading until after Transform module paints its entry frame.
    this.zone.runOutsideAngular(() => {
      this.mountRaf1 = requestAnimationFrame(() => {
        this.mountRaf1 = 0;
        if (this.destroyed) return;
        this.mountRaf2 = requestAnimationFrame(() => {
          this.mountRaf2 = 0;
          if (this.destroyed) return;
          this.zone.run(() => {
            this.loadWallpaper(this.activeWallpaperIndex);
          });
        });
      });
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    if (this.mountRaf1) {
      cancelAnimationFrame(this.mountRaf1);
      this.mountRaf1 = 0;
    }
    if (this.mountRaf2) {
      cancelAnimationFrame(this.mountRaf2);
      this.mountRaf2 = 0;
    }
    this.localeSub?.unsubscribe();
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.glassRafId) {
      cancelAnimationFrame(this.glassRafId);
      this.glassRafId = 0;
    }
    this.skyResizeObserver?.disconnect();
    this.skyResizeObserver = null;
    this.observedSkyEl = null;
    this.glassRenderer.destroy();
  }

  get activeWallpaper(): MacOsWallpaperScene {
    return this.wallpapers[this.activeWallpaperIndex] || this.wallpapers[0];
  }

  get activeList(): IconSlotItem[] {
    return this.activeScale === '2x' ? this.dataList2x : this.dataList;
  }

  get activeSlot(): IconSlotItem {
    const list = this.activeList;
    return list.find((it) => it.size === this.selectedSize) || list[list.length - 1];
  }

  /** Crisp icon URL picked by target display size for realistic macOS 26 scene rendering */
  getSceneIconUrl(targetPx: number): string {
    const findUrl = (list: IconSlotItem[], size: number) =>
      list.find((it) => it.size === size)?.url || '';
    if (targetPx <= 16) {
      return findUrl(this.dataList2x, 16) || findUrl(this.dataList, 32) || findUrl(this.dataList, 16);
    }
    if (targetPx <= 36) {
      return findUrl(this.dataList2x, 32) || findUrl(this.dataList, 64) || findUrl(this.dataList, 32);
    }
    if (targetPx <= 64) {
      return findUrl(this.dataList2x, 64) || findUrl(this.dataList, 128) || findUrl(this.dataList, 64);
    }
    return findUrl(this.dataList2x, 128) || findUrl(this.dataList, 256) || findUrl(this.dataList, 512);
  }

  get isLightScene(): boolean {
    return this.surfaceTheme === 'light';
  }

  getActualPx(item: IconSlotItem): number {
    return item.is2x ? item.size * 2 : item.size;
  }

  getSlotLabel(item: IconSlotItem): string {
    return `${item.size}×${item.size}${item.is2x ? '@2x' : ''}`;
  }

  getRailDisplaySize(item: IconSlotItem): number {
    const px = this.getActualPx(item);
    return RAIL_DISPLAY_MAP[px] ?? Math.min(px, 172);
  }

  getRailScalePercent(item: IconSlotItem): number {
    const px = this.getActualPx(item);
    const disp = this.getRailDisplaySize(item);
    return Math.round((disp / px) * 100);
  }

  getCheckerTilePx(displaySize: number): number {
    if (displaySize <= 20) return 4;
    if (displaySize <= 48) return 6;
    if (displaySize <= 128) return 8;
    return 10;
  }

  get stageActualPx(): number {
    return this.getActualPx(this.activeSlot);
  }

  get stageIsOversized(): boolean {
    return this.stageActualPx > STAGE_MAX_FIT_PX;
  }

  get stageCanMicroZoom(): boolean {
    return this.stageActualPx <= 64;
  }

  get stageRenderPx(): number {
    const px = this.stageActualPx;
    if (px > STAGE_MAX_FIT_PX) {
      return STAGE_MAX_FIT_PX;
    }
    if (px <= 64) {
      return Math.min(px * this.microZoom, STAGE_MAX_FIT_PX);
    }
    return px;
  }

  get stageScalePercent(): number {
    return Math.round((this.stageRenderPx / this.stageActualPx) * 100);
  }

  isSceneMatched(scene: 'dock' | 'finder-grid' | 'finder-list' | 'spotlight' | 'switcher' | 'notify'): boolean {
    if (!this.isSelectedFile) return false;
    const s = this.selectedSize;
    switch (scene) {
      case 'finder-list':
        return s === 16;
      case 'spotlight':
      case 'notify':
        return s === 32;
      case 'dock':
      case 'finder-grid':
      case 'switcher':
        return s === 64 || s === 128;
      default:
        return false;
    }
  }

  private updateClock() {
    const n = new Date();
    const datePart = new Intl.DateTimeFormat(this.i18n.intlLocale(), {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
    }).format(n);
    this.menuClockText = `${datePart}  ${n.toTimeString().slice(0, 5)}`;
  }

  private refreshLocalizedStatus() {
    if (this.errorSpec) {
      this.errorMessage = this.formatErrorSpec(this.errorSpec);
    }
    if (this.loadedMeta) {
      this.sourceNotice = this.formatLoadedNotice(this.loadedMeta);
    }
  }

  private formatErrorSpec(spec: NonNullable<Png2IconComponent['errorSpec']>): string {
    switch (spec.kind) {
      case 'unsupported':
        return this.i18n.t('transform.png2Icon.errUnsupportedFormat', {
          name: spec.fileName || this.i18n.t('transform.png2Icon.unknownFile'),
        });
      case 'readFailed':
        return this.i18n.t('transform.png2Icon.errReadFailed', {
          name: spec.fileName || this.i18n.t('transform.png2Icon.unknownFile'),
        });
      case 'tooSmall':
        return this.i18n.t('transform.png2Icon.errTooSmall', {
          width: spec.width,
          height: spec.height,
        });
      case 'convertFailed':
        return spec.raw || this.i18n.t('transform.png2Icon.errConvertFailed');
      case 'noResources':
        return this.i18n.t('transform.png2Icon.errNoResources');
    }
  }

  private formatLoadedNotice(meta: NonNullable<Png2IconComponent['loadedMeta']>): string {
    const scale = this.i18n.t(meta.is2x ? 'transform.png2Icon.scale1x2x' : 'transform.png2Icon.scale1xOnly');
    return this.i18n.t(
      meta.cropped ? 'transform.png2Icon.loadedNoticeCropped' : 'transform.png2Icon.loadedNotice',
      {
        name: meta.fileName || this.i18n.t('transform.png2Icon.defaultImageName'),
        width: meta.width,
        height: meta.height,
        scale,
      },
    );
  }

  selectWallpaper(index: number) {
    if (index < 0 || index >= this.wallpapers.length) return;
    this.activeWallpaperIndex = index;
    this.cdr.detectChanges();
    this.loadWallpaper(index);
  }

  private loadWallpaper(index: number) {
    const wp = this.wallpapers[index];
    if (!wp) return;
    const cached = this.wallImgCache.get(index);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      this.currentWallImg = cached;
      this.scheduleGlassPaint(true);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (this.destroyed) return;
      this.wallImgCache.set(index, img);
      if (index === this.activeWallpaperIndex) {
        this.currentWallImg = img;
        this.scheduleGlassPaint(true);
      }
    };
    img.src = wp.src;
  }

  private ensureSkyObserver() {
    const sky = this.lgSkyRef?.nativeElement;
    if (!sky || sky === this.observedSkyEl) return;
    this.skyResizeObserver?.disconnect();
    this.observedSkyEl = sky;
    this.zone.runOutsideAngular(() => {
      this.skyResizeObserver = new ResizeObserver(() => {
        this.scheduleGlassPaint(false);
      });
      this.skyResizeObserver.observe(sky);
    });
  }

  private scheduleGlassPaint(invalidate = false) {
    if (this.destroyed || !this.isSelectedFile) return;
    if (invalidate) {
      this.glassRenderer.invalidate();
    }
    if (this.glassRafId) return;
    this.zone.runOutsideAngular(() => {
      this.glassRafId = requestAnimationFrame(() => {
        this.glassRafId = 0;
        if (this.destroyed || !this.isSelectedFile) return;
        this.ensureSkyObserver();
        const desktop = this.lgDesktopRef?.nativeElement;
        const sky = this.lgSkyRef?.nativeElement;
        if (!desktop || !sky || !this.currentWallImg) return;
        const items: LiquidGlassItem[] = [];
        desktop.querySelectorAll<HTMLElement>('.lg-glass').forEach((el) => {
          const canvas = el.querySelector<HTMLCanvasElement>(':scope > canvas');
          if (!canvas) return;
          items.push({
            el,
            canvas,
            kind: el.tagName === 'ARTICLE' ? 'card' : 'bar',
          });
        });
        if (items.length) {
          this.glassRenderer.render(sky, this.currentWallImg, items, false);
        }
      });
    });
  }

  onGlassPointerMove(event: PointerEvent) {
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty('--px', event.clientX - box.left + 'px');
    el.style.setProperty('--py', event.clientY - box.top + 'px');
  }

  onGlassPointerLeave(event: PointerEvent) {
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    el.style.setProperty('--px', '-300px');
  }

  /** Verbatim Gaussian Dock magnification from Liquid-Glass.html */
  onDockPointerMove(event: PointerEvent) {
    this.onGlassPointerMove(event);
    const dock = this.lgDockRef?.nativeElement;
    if (!dock) return;
    const icons = Array.from(dock.querySelectorAll<HTMLButtonElement>('button'));
    if (!icons.length) return;
    const w = icons[0].offsetWidth;
    if (!w) return;
    const zooms = icons.map((b) => {
      const r = b.getBoundingClientRect();
      return 0.38 * Math.exp(-Math.pow((r.left + r.width / 2 - event.clientX) / (0.98 * w), 2));
    });
    let shift = -zooms.reduce((s, z) => s + z * w, 0) / 2;
    icons.forEach((b, i) => {
      const extra = zooms[i] * w;
      b.style.transform = `translateX(${shift + extra * 0.5}px) scale(${1 + zooms[i]})`;
      shift += extra;
    });
  }

  onDockPointerLeave(event: PointerEvent) {
    this.onGlassPointerLeave(event);
    const dock = this.lgDockRef?.nativeElement;
    if (!dock) return;
    dock.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.style.transform = '';
    });
  }

  setScaleTab(scale: ScaleTab) {
    if (this.activeScale === scale) return;
    this.activeScale = scale;
    this.microZoom = 1;
    this.cdr.markForCheck();
  }

  selectSlot(item: IconSlotItem) {
    this.selectedSize = item.size;
    this.microZoom = 1;
    this.cdr.markForCheck();
  }

  setSurfaceTheme(theme: SurfaceTheme) {
    this.surfaceTheme = theme;
    this.cdr.markForCheck();
  }

  setMicroZoom(zoom: 1 | 2 | 4) {
    this.microZoom = zoom;
    this.cdr.markForCheck();
  }

  openActualSizeLightbox() {
    if (!this.activeSlot.url) return;
    this.actualSizeLightboxOpen = true;
    this.cdr.markForCheck();
  }

  closeActualSizeLightbox() {
    if (!this.actualSizeLightboxOpen) return;
    this.actualSizeLightboxOpen = false;
    this.cdr.markForCheck();
  }

  triggerFilePick() {
    this.fileInputRef?.nativeElement?.click();
  }

  @HostListener('window:keydown.escape')
  onEscapeKey() {
    if (this.actualSizeLightboxOpen) {
      this.closeActualSizeLightbox();
    }
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.scheduleGlassPaint(false);
  }

  onDragEnter(event: DragEvent) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragDepth++;
    this.isDragOver = true;
  }

  onDragOver(event: DragEvent) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent) {
    if (this.dragDepth > 0) this.dragDepth--;
    const host = event.currentTarget as Element | null;
    const related = event.relatedTarget as Node | null;
    if (this.dragDepth <= 0 || !related || (host && !host.contains(related))) {
      this.dragDepth = 0;
      this.isDragOver = false;
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  onWindowDragReset() {
    this.dragDepth = 0;
    this.isDragOver = false;
  }

  async onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.dragDepth = 0;
    this.isDragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      await this.processImageFile(file);
    }
  }

  async uploadFileHandle(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (file) {
      await this.processImageFile(file);
    }
    input.value = '';
  }

  private async processImageFile(file: File) {
    this.transformDone = false;
    this.errorSpec = null;
    this.errorMessage = '';
    this.loadedMeta = null;
    this.sourceNotice = '';
    this.outputAddress = '';
    this.outputDate = undefined;
    if (!file) return;

    const isImage =
      (file.type && file.type.indexOf('image/') === 0) ||
      /\.(png|jpe?g|webp)$/i.test(file.name || '');
    if (!isImage) {
      this.errorSpec = {kind: 'unsupported', fileName: file.name || ''};
      this.errorMessage = this.formatErrorSpec(this.errorSpec);
      this.cdr.markForCheck();
      return;
    }

    let parsed: {
      isSizeValid: boolean;
      is2x: boolean;
      cropped: boolean;
      width: number;
      height: number;
      img: HTMLImageElement;
    };
    try {
      parsed = await this.createImageContext(file);
    } catch {
      this.errorSpec = {kind: 'readFailed', fileName: file.name || ''};
      this.errorMessage = this.formatErrorSpec(this.errorSpec);
      this.cdr.markForCheck();
      return;
    }

    const {img, is2x, isSizeValid, cropped, width, height} = parsed;

    if (!isSizeValid) {
      this.errorSpec = {kind: 'tooSmall', width, height};
      this.errorMessage = this.formatErrorSpec(this.errorSpec);
      this.cdr.markForCheck();
      return;
    }

    const nextList = createDefaultDataList();
    const nextList2x = createDefaultDataList2x();
    const sourceList: { size: number; obj: FilePreviewInfo }[] = [];

    for (const item of [16, 32, 64, 128, 256, 512, is2x ? 1024 : null]) {
      if (item) {
        const previewInfo = await this.resizeImage(img, item);
        sourceList.push({size: item, obj: previewInfo});
      }
    }

    if (is2x) {
      nextList2x.forEach((item) => {
        const sourceItem = sourceList.find((_item) => _item.size === item.size * 2);
        if (sourceItem) {
          item.type = sourceItem.obj.type;
          item.url = sourceItem.obj.url;
        }
      });
    }

    nextList.forEach((item) => {
      const sourceItem = sourceList.find((_item) => _item.size === item.size);
      if (sourceItem) {
        item.type = sourceItem.obj.type;
        item.url = sourceItem.obj.url;
      }
    });

    const baseName = (file.name || '').replace(/\.[^.]+$/, '').trim();
    this.sourceAppName = baseName ? baseName.slice(0, 18) : 'Racoon';
    this.dataList = nextList;
    this.dataList2x = nextList2x;
    this.has2xAssets = is2x;
    if (!is2x && this.activeScale === '2x') {
      this.activeScale = '1x';
    }
    this.selectedSize = 512;
    this.microZoom = 1;
    this.isSelectedFile = true;
    this.loadedMeta = {fileName: file.name || '', width, height, cropped, is2x};
    this.sourceNotice = this.formatLoadedNotice(this.loadedMeta);
    this.cdr.detectChanges();
    this.scheduleGlassPaint(true);
  }

  resetInitState() {
    this.dataList = createDefaultDataList();
    this.dataList2x = createDefaultDataList2x();
    this.has2xAssets = false;
    this.isSelectedFile = false;
    this.actualSizeLightboxOpen = false;
    this.observedSkyEl = null;
    this.skyResizeObserver?.disconnect();
  }

  createImageContext(file: File): Promise<{
    isSizeValid: boolean;
    is2x: boolean;
    cropped: boolean;
    width: number;
    height: number;
    img: HTMLImageElement;
  }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('FileReader failed'));
      reader.onload = (event) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image decode failed'));
        img.onload = () => {
          const width = img.naturalWidth || img.width;
          const height = img.naturalHeight || img.height;
          const minSide = Math.min(width, height);
          const maxSide = Math.max(width, height);
          const cropped = width !== height;
          const isSizeValid = minSide >= 512;
          const is2x = minSide >= 1024 || (maxSide >= 1024 && minSide >= 1000);

          resolve({img, is2x, isSizeValid, cropped, width, height});
        };
        if (event.target?.result) {
          img.src = event.target.result as string;
        } else {
          reject(new Error('Empty file data'));
        }
      };
      reader.readAsDataURL(file);
    });
  }

  resizeImage(img: HTMLImageElement, size: number): Promise<FilePreviewInfo> {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }

      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const side = Math.min(w, h);
      const sx = Math.floor((w - side) / 2);
      const sy = Math.floor((h - side) / 2);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

      resolve({
        url: canvas.toDataURL('image/png'),
        size,
        type: 'image/png',
      });
    });
  }

  submitHandle() {
    if (!this.isSelectedFile || this.isConverting) {
      return;
    }

    this.isConverting = true;
    let submitList: any[] = [];
    [...this.dataList2x, ...this.dataList].forEach((item) => {
      const label = `${item.size}x${item.size}${item.is2x ? '@2x' : ''}`;
      const base64 = item.url.replace('data:image/png;base64,', '');

      submitList.push({
        label,
        filename: `${label}.${item.type.replace('image/', '')}`,
        file_type: item.type,
        file_base64: base64,
      });
    });

    submitList = submitList.filter((item) => item.file_base64);

    if (submitList.length > 0) {
      Invoke.send<any, any>('easy_util_for_icons_ctrl', submitList).then((response) => {
        const [err, data] = response;
        this.isConverting = false;
        if (err || !data?.path) {
          this.errorSpec = {kind: 'convertFailed', raw: typeof err === 'string' ? err : undefined};
          this.errorMessage = this.formatErrorSpec(this.errorSpec);
          this.cdr.markForCheck();
          return;
        }
        this.outputAddress = data.path;
        this.outputDate = Date.now();
        this.loadedMeta = null;
        this.sourceNotice = '';
        this.errorSpec = null;
        this.errorMessage = '';
        this.resetInitState();
        this.transformDone = true;
        this.cdr.markForCheck();
      });
    } else {
      this.errorSpec = {kind: 'noResources'};
      this.errorMessage = this.formatErrorSpec(this.errorSpec);
      this.isConverting = false;
      this.cdr.markForCheck();
    }
  }

  openOutputFolder() {
    if (!this.outputAddress) {
      return;
    }
    Invoke.send('easy_util_for_open_folder_ctl', {path: this.outputAddress});
  }
}
