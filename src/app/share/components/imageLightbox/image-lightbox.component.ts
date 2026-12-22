import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  Optional,
  Output,
  ViewChild,
} from '@angular/core';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {invoke} from '@tauri-apps/api/tauri';
import {MenuDataItem} from '../contextMenu/contextMenu.component';
import {copyImageToNativeClipboard} from '../../utils/image-clipboard';
import {
  ImageLightboxHost,
  ImageLightboxService,
  LightboxImageItem,
  LightboxSourceRect,
} from './image-lightbox.service';
import {I18nService} from '../../i18n';
import {db} from '../../services/db.service';

export {LightboxImageItem, LightboxSourceRect} from './image-lightbox.service';

const MAX_OPTIMIZED_URL_CACHE = 20;
const MAX_OCR_CACHE = 32;

interface OcrTextBlock {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  angleDeg: number;
}

interface OcrResult {
  blocks: OcrTextBlock[];
  elapsedMs: number;
}

interface RenderedOcrBlock extends OcrTextBlock {
  fontSizePx: number;
  scaleXTransform: string;
  boxTransform: string;
}

const OCR_MAX_EDGE = 2200;
const OCR_FONT_STACK = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif';

@Component({
  selector: 'app-image-lightbox',
  templateUrl: './image-lightbox.component.html',
  styleUrls: ['./image-lightbox.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageLightboxComponent implements OnInit, OnDestroy, ImageLightboxHost {
  @Input() globalHost = false;
  @Input() leftOffsetProvider?: () => number;
  @Input() singleImageHint = '';

  @Output() openChange = new EventEmitter<boolean>();

  @ViewChild('lightboxBackdropRef') lightboxBackdropRef?: ElementRef<HTMLElement>;
  @ViewChild('lightboxStageRef') lightboxStageRef?: ElementRef<HTMLElement>;
  @ViewChild('leavingStageRef') leavingStageRef?: ElementRef<HTMLElement>;
  @ViewChild('lightboxImgRef') lightboxImgRef?: ElementRef<HTMLImageElement>;
  @ViewChild('lbCtxTrigger') lbCtxTrigger?: CdkContextMenuTrigger;

  public lightboxSrc: string | null = null;
  public lightboxDisplaySrc: string | null = null;
  public leavingSlideSrc: string | null = null;
  public lightboxAlt = '';
  public lightboxImages: Array<{ src: string; alt: string }> = [];
  public lightboxIndex = 0;
  public lightboxLeftPx = 0;
  public lightboxScale = 1;
  public lightboxScalePercent = 100;
  public lightboxX = 0;
  public lightboxY = 0;
  public lightboxRotation = 0;
  public isLightboxDragging = false;
  public isLightboxImageCopied = false;
  public isLightboxClosing = false;
  public ctxMenuData: MenuDataItem[] = [];
  public toastText: string | null = null;

  // macOS Vision Live Text OCR state
  public readonly isTauriOcrSupported =
    typeof window !== 'undefined' && Boolean((window as any).__TAURI_IPC__);
  public ocrEnabled = true;
  public ocrHighlightVisible = false;
  public ocrPulseActive = false;
  public ocrStatus: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  public ocrBlocks: OcrTextBlock[] = [];
  public ocrRenderedBlocks: RenderedOcrBlock[] = [];

  private lightboxNatW = 1200;
  private lightboxNatH = 800;
  private lightboxUiRaf = 0;
  private leavingSlideTimer: any = null;
  private lbCopyTimer: any = null;
  private toastTimer: any = null;
  private ocrDebounceTimer: any = null;
  private ocrPulseTimer: any = null;
  private ocrRequestSeq = 0;
  private ocrCache = new Map<string, OcrTextBlock[]>();
  private measureCanvasCtx: CanvasRenderingContext2D | null = null;
  private imgResizeObserver?: ResizeObserver;
  private slideTransitionUntil = 0;
  private openTransitionUntil = 0;
  private activeStageAnim?: Animation;
  private activeStageOpacityAnim?: Animation;
  private activeLeavingAnim?: Animation;
  private activeCounterAnim?: Animation;
  private activeOverlayAnims: Animation[] = [];
  private closeAnimTimer: any = null;
  private closeAnimSeq = 0;
  private openAnimSeq = 0;
  private openAnimRaf = 0;
  private openAnimRaf2 = 0;
  private openAnimLaunched = false;
  private cleanupOpenImageWait?: () => void;
  private downsampleDeferTimer: any = null;
  private sourceRectProvider?: (index: number) => LightboxSourceRect | null;
  private initialSourceRect: LightboxSourceRect | null = null;
  private optimizedLightboxUrls = new Map<string, string>();
  private unbindLockReset?: () => void;
  private unbindLightboxKey?: () => void;
  private unbindLightboxGestures?: () => void;
  private unbindLightboxDrag?: () => void;

  constructor(
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private i18n: I18nService,
    @Optional() private lightboxService?: ImageLightboxService,
  ) {}

  ngOnInit(): void {
    if (this.globalHost) {
      this.lightboxService?.registerHost(this);
    }
    this.unbindLockReset = db.onResetForLock(() => this.clearOptimizedCache());
  }

  get isOpen(): boolean {
    return !!this.lightboxSrc;
  }

  get effectiveSingleImageHint(): string {
    return this.singleImageHint || this.i18n.t('common.lightbox.singleImageHint');
  }

  get ocrButtonTitle(): string {
    if (this.ocrStatus === 'loading') {
      return this.i18n.t('common.lightbox.ocrScanning');
    }
    if (this.ocrStatus === 'done') {
      if (!this.ocrBlocks.length) {
        return this.i18n.t('common.lightbox.ocrNone');
      }
      if (!this.ocrEnabled) {
        return this.i18n.t('common.lightbox.ocrPaused', {count: this.ocrBlocks.length});
      }
      return this.ocrHighlightVisible
        ? this.i18n.t('common.lightbox.ocrHighlighted', {count: this.ocrBlocks.length})
        : this.i18n.t('common.lightbox.ocrDetected', {count: this.ocrBlocks.length});
    }
    return this.i18n.t('common.lightbox.ocrTooltip');
  }

  ngOnDestroy(): void {
    clearTimeout(this.lbCopyTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.ocrDebounceTimer);
    clearTimeout(this.ocrPulseTimer);
    this.unbindLockReset?.();
    this.unbindLockReset = undefined;
    this.imgResizeObserver?.disconnect();
    this.close(true);
    this.clearOptimizedCache();
    if (this.globalHost) {
      this.lightboxService?.unregisterHost(this);
    }
  }

  private getOptimizedUrl(rawSrc: string): string | null {
    const hit = this.optimizedLightboxUrls.get(rawSrc);
    if (!hit) {
      return null;
    }
    // LRU touch
    this.optimizedLightboxUrls.delete(rawSrc);
    this.optimizedLightboxUrls.set(rawSrc, hit);
    return hit;
  }

  private putOptimizedUrl(rawSrc: string, blobUrl: string): void {
    const prev = this.optimizedLightboxUrls.get(rawSrc);
    if (prev && prev !== blobUrl) {
      try {
        URL.revokeObjectURL(prev);
      } catch {
      }
      this.optimizedLightboxUrls.delete(rawSrc);
    }
    this.optimizedLightboxUrls.set(rawSrc, blobUrl);
    while (this.optimizedLightboxUrls.size > MAX_OPTIMIZED_URL_CACHE) {
      const oldestKey = this.optimizedLightboxUrls.keys().next().value as string | undefined;
      if (!oldestKey) break;
      if (oldestKey === this.lightboxSrc) {
        // Never evict the currently displayed image
        const cur = this.optimizedLightboxUrls.get(oldestKey)!;
        this.optimizedLightboxUrls.delete(oldestKey);
        this.optimizedLightboxUrls.set(oldestKey, cur);
        break;
      }
      const oldestUrl = this.optimizedLightboxUrls.get(oldestKey);
      this.optimizedLightboxUrls.delete(oldestKey);
      if (oldestUrl) {
        try {
          URL.revokeObjectURL(oldestUrl);
        } catch {
        }
      }
    }
  }

  private putOcrCache(rawSrc: string, blocks: OcrTextBlock[]): void {
    if (this.ocrCache.has(rawSrc)) {
      this.ocrCache.delete(rawSrc);
    }
    this.ocrCache.set(rawSrc, blocks);
    while (this.ocrCache.size > MAX_OCR_CACHE) {
      const oldestKey = this.ocrCache.keys().next().value as string | undefined;
      if (!oldestKey) break;
      this.ocrCache.delete(oldestKey);
    }
  }

  public clearOptimizedCache(): void {
    this.optimizedLightboxUrls.forEach((blobUrl) => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
      }
    });
    this.optimizedLightboxUrls.clear();
    this.ocrCache.clear();
  }

  public updateLeftOffset(): void {
    if (this.leftOffsetProvider) {
      try {
        this.lightboxLeftPx = Math.max(0, Math.round(this.leftOffsetProvider()));
      } catch {
        this.lightboxLeftPx = 0;
      }
    } else {
      this.lightboxLeftPx = 0;
    }
    this.cdr.markForCheck();
  }

  public open(
    images: LightboxImageItem[],
    initialIndex = 0,
    transition?: {
      sourceRect?: LightboxSourceRect | null;
      getSourceRect?: (index: number) => LightboxSourceRect | null;
    },
  ): void {
    const valid = images.filter((item) => !!item?.src);
    if (!valid.length) {
      return;
    }
    this.close(true);

    this.lightboxImages = valid.map((item) => ({
      src: item.src,
      alt: item.alt || '',
    }));

    const clampedIndex = Math.max(0, Math.min(valid.length - 1, initialIndex));
    const initial = valid[clampedIndex];
    this.lightboxIndex = clampedIndex;
    this.lightboxNatW = initial.naturalWidth || 1200;
    this.lightboxNatH = initial.naturalHeight || 800;
    this.sourceRectProvider = transition?.getSourceRect;
    this.initialSourceRect = this.sanitizeSourceRect(
      transition?.sourceRect ?? this.querySourceRect(clampedIndex),
    );
    this.isLightboxClosing = false;

    this.updateLeftOffset();
    this.emitOpenChange(true);
    this.loadLightboxSlide(this.lightboxIndex, 0);
    this.cdr.detectChanges();
    this.applyLightboxTransform(false);
    this.playOpenTransition(this.initialSourceRect);
    this.observeImageBoxResize();

    this.bindLightboxListeners();
  }

  public close(immediate = false): void {
    const wasOpen = !!this.lightboxSrc;
    if (!wasOpen) {
      this.finalizeClose(false);
      return;
    }
    if (immediate) {
      this.finalizeClose(true);
      return;
    }
    if (this.isLightboxClosing) {
      return;
    }

    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const stageEl = this.lightboxStageRef?.nativeElement;
    if (!this.openAnimLaunched || !backdropEl || !stageEl || typeof stageEl.animate !== 'function') {
      this.finalizeClose(true);
      return;
    }

    this.isLightboxClosing = true;
    const closeSeq = ++this.closeAnimSeq;
    this.cancelPendingOpenTransition();
    clearTimeout(this.downsampleDeferTimer);
    this.downsampleDeferTimer = null;
    clearTimeout(this.leavingSlideTimer);
    this.leavingSlideTimer = null;
    clearTimeout(this.ocrDebounceTimer);
    this.ocrDebounceTimer = null;
    clearTimeout(this.ocrPulseTimer);
    this.ocrPulseTimer = null;
    this.ocrRequestSeq++;
    this.imgResizeObserver?.disconnect();
    this.imgResizeObserver = undefined;
    if (this.lightboxUiRaf) {
      cancelAnimationFrame(this.lightboxUiRaf);
      this.lightboxUiRaf = 0;
    }
    this.unbindLightboxKey?.();
    this.unbindLightboxKey = undefined;
    this.unbindLightboxGestures?.();
    this.unbindLightboxGestures = undefined;
    this.unbindLightboxDrag?.();
    this.unbindLightboxDrag = undefined;
    this.isLightboxDragging = false;
    this.lbCtxTrigger?.close();
    this.leavingSlideSrc = null;
    window.getSelection()?.removeAllRanges();
    this.cancelOverlayAnimations();
    this.cancelSlideAnimations();
    this.cdr.detectChanges();

    const durationMs = 230;
    const curve = 'cubic-bezier(0.32, 0.72, 0, 1)';
    const effScale = this.lightboxScale * this.computeRotationFitScale(this.lightboxRotation);
    const currentTransform =
      `translate3d(${this.lightboxX.toFixed(2)}px, ${this.lightboxY.toFixed(2)}px, 0) scale(${effScale.toFixed(4)}) rotate(${this.lightboxRotation.toFixed(2)}deg)`;

    const canFlyBack =
      Math.abs(((this.lightboxRotation % 360) + 360) % 360) < 1 &&
      this.lightboxScale <= 1.35;
    const targetSrcRect = canFlyBack
      ? this.sanitizeSourceRect(this.querySourceRect(this.lightboxIndex))
      : null;
    const flip = targetSrcRect ? this.computeFlipDelta(targetSrcRect) : null;

    this.zone.runOutsideAngular(() => {
      const toolbarEl = backdropEl.querySelector<HTMLElement>('.img-lightbox-toolbar');
      const navBtns = Array.from(backdropEl.querySelectorAll<HTMLElement>('.lb-nav-btn'));
      const ocrLayerEl = backdropEl.querySelector<HTMLElement>('.lb-ocr-layer');

      if (toolbarEl && typeof toolbarEl.animate === 'function') {
        const anim = toolbarEl.animate(
          [
            { opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' },
            { opacity: 0, transform: 'translate3d(-50%, 10px, 0) scale(0.95)' },
          ],
          { duration: 140, easing: curve, fill: 'forwards' },
        );
        this.activeOverlayAnims.push(anim);
      }

      for (const btn of navBtns) {
        if (typeof btn.animate !== 'function') continue;
        const startOp = Number(getComputedStyle(btn).opacity || 1);
        const anim = btn.animate(
          [{ opacity: startOp }, { opacity: 0 }],
          { duration: 120, easing: curve, fill: 'forwards' },
        );
        this.activeOverlayAnims.push(anim);
      }

      if (ocrLayerEl && typeof ocrLayerEl.animate === 'function') {
        const anim = ocrLayerEl.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: 100, easing: 'ease-out', fill: 'forwards' },
        );
        this.activeOverlayAnims.push(anim);
      }

      if (typeof backdropEl.animate === 'function') {
        const bgAnim = backdropEl.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: durationMs, easing: curve, fill: 'forwards' },
        );
        this.activeOverlayAnims.push(bgAnim);
      }

      stageEl.style.transition = 'none';
      const targetTransform = flip
        ? `translate3d(${flip.dx.toFixed(2)}px, ${flip.dy.toFixed(2)}px, 0) scale(${flip.scale.toFixed(4)}) rotate(0deg)`
        : `translate3d(${this.lightboxX.toFixed(2)}px, ${(this.lightboxY + 14).toFixed(2)}px, 0) scale(${(effScale * 0.90).toFixed(4)}) rotate(${this.lightboxRotation.toFixed(2)}deg)`;

      let completed = false;
      const done = () => {
        if (completed || closeSeq !== this.closeAnimSeq) return;
        completed = true;
        clearTimeout(this.closeAnimTimer);
        this.closeAnimTimer = null;
        this.zone.run(() => this.finalizeClose(true));
      };

      const stageAnim = stageEl.animate(
        [
          { transform: currentTransform },
          { transform: targetTransform },
        ],
        {
          duration: durationMs,
          easing: curve,
          fill: 'forwards',
        },
      );
      const stageOpAnim = stageEl.animate(
        flip
          ? [
              { opacity: 1, offset: 0 },
              { opacity: 0.92, offset: 0.62 },
              { opacity: 0, offset: 1 },
            ]
          : [
              { opacity: 1 },
              { opacity: 0 },
            ],
        {
          duration: durationMs,
          easing: 'ease-out',
          fill: 'forwards',
        },
      );
      this.activeStageAnim = stageAnim;
      this.activeStageOpacityAnim = stageOpAnim;
      stageAnim.onfinish = done;
      stageAnim.oncancel = () => {
        // 若仍在同一次关闭会话中却被外部意外取消动画，绝不能只清 timer 留下透明僵尸遮罩，必须兜底完成关闭
        if (closeSeq === this.closeAnimSeq && this.isLightboxClosing) {
          done();
        }
      };
      this.closeAnimTimer = setTimeout(done, durationMs + 70);
    });
  }

  private finalizeClose(emitClose: boolean): void {
    const hadSrc = !!this.lightboxSrc;
    this.closeAnimSeq++;
    this.cancelPendingOpenTransition();
    clearTimeout(this.downsampleDeferTimer);
    this.downsampleDeferTimer = null;
    clearTimeout(this.closeAnimTimer);
    this.closeAnimTimer = null;
    this.openTransitionUntil = 0;
    clearTimeout(this.leavingSlideTimer);
    this.leavingSlideTimer = null;
    clearTimeout(this.ocrDebounceTimer);
    this.ocrDebounceTimer = null;
    clearTimeout(this.ocrPulseTimer);
    this.ocrPulseTimer = null;
    this.ocrRequestSeq++;
    this.imgResizeObserver?.disconnect();
    this.imgResizeObserver = undefined;
    this.cancelOverlayAnimations();
    this.cancelSlideAnimations();
    this.slideTransitionUntil = 0;
    if (this.lightboxUiRaf) {
      cancelAnimationFrame(this.lightboxUiRaf);
      this.lightboxUiRaf = 0;
    }
    this.unbindLightboxKey?.();
    this.unbindLightboxKey = undefined;
    this.unbindLightboxGestures?.();
    this.unbindLightboxGestures = undefined;
    this.unbindLightboxDrag?.();
    this.unbindLightboxDrag = undefined;
    this.isLightboxDragging = false;
    this.isLightboxImageCopied = false;
    this.isLightboxClosing = false;
    this.lbCtxTrigger?.close();
    this.leavingSlideSrc = null;
    this.lightboxSrc = null;
    this.lightboxDisplaySrc = null;
    this.sourceRectProvider = undefined;
    this.initialSourceRect = null;
    this.ocrBlocks = [];
    this.ocrRenderedBlocks = [];
    this.ocrStatus = 'idle';
    this.ocrHighlightVisible = false;
    this.ocrPulseActive = false;
    window.getSelection()?.removeAllRanges();
    if (emitClose) {
      this.emitOpenChange(false);
    }
    if (hadSrc) {
      try {
        this.cdr.detectChanges();
      } catch {
        this.cdr.markForCheck();
      }
    } else {
      this.cdr.markForCheck();
    }
  }

  private querySourceRect(index: number): LightboxSourceRect | null {
    if (!this.sourceRectProvider) {
      return null;
    }
    try {
      return this.sourceRectProvider(index);
    } catch {
      return null;
    }
  }

  private sanitizeSourceRect(rect: LightboxSourceRect | null | undefined): LightboxSourceRect | null {
    if (!rect || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
      return null;
    }
    if (rect.width < 16 || rect.height < 16) {
      return null;
    }
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    if (rect.left + rect.width < -20 || rect.left > vw + 20 || rect.top + rect.height < -20 || rect.top > vh + 20) {
      return null;
    }
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  private computeFlipDelta(sourceRect: LightboxSourceRect): { dx: number; dy: number; scale: number } | null {
    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const imgEl = this.lightboxImgRef?.nativeElement;
    if (!backdropEl) {
      return null;
    }
    const bRect = backdropEl.getBoundingClientRect();
    const backdropW = bRect.width || Math.max(640, window.innerWidth - this.lightboxLeftPx);
    const backdropH = bRect.height || window.innerHeight;

    let tgtW = 0;
    let tgtH = 0;
    let tgtCenterX = bRect.left + backdropW / 2;
    let tgtCenterY = bRect.top + backdropH / 2;

    if (imgEl) {
      const r = imgEl.getBoundingClientRect();
      if (r.width >= 24 && r.height >= 24) {
        tgtW = r.width;
        tgtH = r.height;
        tgtCenterX = r.left + r.width / 2;
        tgtCenterY = r.top + r.height / 2;
      }
    }

    if (tgtW < 24 || tgtH < 24) {
      const natW = Math.max(1, this.lightboxNatW || sourceRect.width);
      const natH = Math.max(1, this.lightboxNatH || sourceRect.height);
      const maxW = Math.max(200, backdropW - 152);
      const maxH = Math.max(160, backdropH - 136);
      const fit = Math.min(1, maxW / natW, maxH / natH);
      tgtW = Math.max(40, natW * fit);
      tgtH = Math.max(40, natH * fit);
    }

    const srcCenterX = sourceRect.left + sourceRect.width / 2;
    const srcCenterY = sourceRect.top + sourceRect.height / 2;
    const dx = srcCenterX - tgtCenterX;
    const dy = srcCenterY - tgtCenterY;
    const rawScale = Math.min(sourceRect.width / tgtW, sourceRect.height / tgtH);
    const scale = Math.max(0.18, Math.min(1.65, rawScale));
    return { dx, dy, scale };
  }

  private cancelPendingOpenTransition(): void {
    this.openAnimSeq++;
    this.openAnimLaunched = false;
    if (this.openAnimRaf) {
      cancelAnimationFrame(this.openAnimRaf);
      this.openAnimRaf = 0;
    }
    if (this.openAnimRaf2) {
      cancelAnimationFrame(this.openAnimRaf2);
      this.openAnimRaf2 = 0;
    }
    if (this.cleanupOpenImageWait) {
      this.cleanupOpenImageWait();
      this.cleanupOpenImageWait = undefined;
    }
  }

  private waitForImageDecoded(img: HTMLImageElement, onReady: () => void): () => void {
    let finished = false;
    let fallbackTimer: any = null;
    let detachLoad: (() => void) | null = null;

    const done = () => {
      if (finished) return;
      finished = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      detachLoad?.();
      detachLoad = null;
      onReady();
    };

    const decodeAndFinish = () => {
      if (finished) return;
      if (typeof img.decode === 'function') {
        img.decode().then(done, done);
      } else {
        done();
      }
    };

    // 仅在坏链或极端异常时兜底；正常 12MP 冷图（100–280ms）必须完整等加载+解码完成后再启动动画时钟
    fallbackTimer = setTimeout(done, 1200);

    if (img.complete && img.naturalWidth > 0) {
      // decoding="async" 下即使 complete === true，WKWebView 目标分辨率 GPU 位图仍可能未就绪，必须显式 decode()
      decodeAndFinish();
    } else {
      const onLoadOrError = () => {
        detachLoad?.();
        detachLoad = null;
        decodeAndFinish();
      };
      img.addEventListener('load', onLoadOrError, { once: true });
      img.addEventListener('error', onLoadOrError, { once: true });
      detachLoad = () => {
        img.removeEventListener('load', onLoadOrError);
        img.removeEventListener('error', onLoadOrError);
      };
    }

    return () => {
      finished = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      detachLoad?.();
      detachLoad = null;
    };
  }

  private playOpenTransition(sourceRect: LightboxSourceRect | null): void {
    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const stageEl = this.lightboxStageRef?.nativeElement;
    if (!backdropEl || !stageEl || typeof stageEl.animate !== 'function') {
      this.openAnimLaunched = true;
      return;
    }

    this.cancelPendingOpenTransition();
    this.cancelOverlayAnimations();
    this.cancelSlideAnimations();

    const seq = this.openAnimSeq;
    const imgEl = this.lightboxImgRef?.nativeElement || null;
    const toolbarEl = backdropEl.querySelector<HTMLElement>('.img-lightbox-toolbar');
    const prevBtn = backdropEl.querySelector<HTMLElement>('.lb-nav-btn.prev');
    const nextBtn = backdropEl.querySelector<HTMLElement>('.lb-nav-btn.next');

    // 等待冷图加载与 GPU 位图解码期间保持完全透明，不提前启动动画时钟、不闪现空白/终态
    backdropEl.style.opacity = '0';
    stageEl.style.transition = 'none';
    stageEl.style.opacity = '0';
    if (toolbarEl) toolbarEl.style.opacity = '0';
    if (prevBtn) prevBtn.style.opacity = '0';
    if (nextBtn) nextBtn.style.opacity = '0';

    const openTransformCurve = 'cubic-bezier(0.16, 1, 0.3, 1)';
    const openUiCurve = 'cubic-bezier(0.22, 1, 0.36, 1)';
    // 保护窗口覆盖等待解码期，避免 onLightboxImgLoad / 降采样或双击复位在入场前介入
    this.openTransitionUntil = performance.now() + 1800;

    const launchTwoFrameGpuFlip = () => {
      if (seq !== this.openAnimSeq || this.isLightboxClosing || !this.lightboxSrc) {
        return;
      }
      // 第 1 帧：基于已解码且完成排版的真实目标盒计算 FLIP，并把层放到起点且用 opacity:0.001
      // 强制 WKWebView / CoreAnimation 在动画时钟 t=0 前把 12MP 纹理与 CABackdropLayer 上传进 VRAM
      this.openAnimRaf = requestAnimationFrame(() => {
        this.openAnimRaf = 0;
        if (seq !== this.openAnimSeq || this.isLightboxClosing || !this.lightboxSrc) {
          return;
        }
        stageEl.style.transition = 'none';
        stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
        const flip = sourceRect ? this.computeFlipDelta(sourceRect) : null;

        let startDx = 0;
        let startDy = 18;
        let startScale = 0.88;
        let startOpacity = 0;

        if (flip) {
          startDx = flip.dx;
          startDy = flip.dy;
          // 即使原图在文内已经接近视口大小，也保留柔和的呼吸感升起，避免视觉上像硬切
          const nearFullSize = flip.scale > 0.90 && Math.hypot(flip.dx, flip.dy) < 96;
          startScale = nearFullSize ? Math.min(flip.scale, 0.86) : flip.scale;
          startOpacity = nearFullSize ? 0.35 : 0.62;
        }

        const startTransform =
          `translate3d(${startDx.toFixed(2)}px, ${startDy.toFixed(2)}px, 0) scale(${startScale.toFixed(4)}) rotate(0deg)`;

        backdropEl.style.opacity = '0.001';
        stageEl.style.opacity = '1';
        stageEl.style.transform = startTransform;
        void stageEl.offsetWidth;

        // 第 2 帧：纹理与背景模糊层已在 VRAM 就绪，从 t=0 同步启动平滑 2-keyframe WAAPI 动画
        this.openAnimRaf2 = requestAnimationFrame(() => {
          this.openAnimRaf2 = 0;
          if (seq !== this.openAnimSeq || this.isLightboxClosing || !this.lightboxSrc) {
            return;
          }
          this.openAnimLaunched = true;
          const stageDuration = flip ? 380 : 300;
          this.openTransitionUntil = performance.now() + stageDuration + 50;

          backdropEl.style.opacity = '1';
          stageEl.style.transition = 'none';
          stageEl.style.opacity = '1';
          stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
          if (toolbarEl) toolbarEl.style.opacity = '';
          if (prevBtn) prevBtn.style.opacity = '';
          if (nextBtn) nextBtn.style.opacity = '';
          void stageEl.offsetWidth;

          if (typeof backdropEl.animate === 'function') {
            const bgAnim = backdropEl.animate(
              [{ opacity: 0.001 }, { opacity: 1 }],
              { duration: 280, easing: openUiCurve },
            );
            this.activeOverlayAnims.push(bgAnim);
          }

          // 使用单段 2-keyframe 平滑曲线驱动 transform，彻底避免多段 keyframe 分段 easing 导致首帧瞬跳
          const stageAnim = stageEl.animate(
            [
              { transform: startTransform },
              { transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)' },
            ],
            {
              duration: stageDuration,
              easing: openTransformCurve,
            },
          );
          const stageOpAnim = stageEl.animate(
            [
              { opacity: startOpacity },
              { opacity: 1 },
            ],
            {
              duration: flip ? 170 : 210,
              easing: openUiCurve,
            },
          );
          this.activeStageAnim = stageAnim;
          this.activeStageOpacityAnim = stageOpAnim;
          stageAnim.onfinish = () => {
            if (this.activeStageAnim === stageAnim) {
              this.activeStageAnim = undefined;
            }
          };
          stageOpAnim.onfinish = () => {
            if (this.activeStageOpacityAnim === stageOpAnim) {
              this.activeStageOpacityAnim = undefined;
            }
          };

          if (toolbarEl && typeof toolbarEl.animate === 'function') {
            const tbAnim = toolbarEl.animate(
              [
                { opacity: 0, transform: 'translate3d(-50%, 14px, 0) scale(0.95)' },
                { opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' },
              ],
              {
                duration: 280,
                delay: 60,
                easing: openUiCurve,
                fill: 'backwards',
              },
            );
            this.activeOverlayAnims.push(tbAnim);
          }

          const targetNavOpacity = this.lightboxImages.length > 1 ? 1 : 0.22;
          if (prevBtn && typeof prevBtn.animate === 'function') {
            const anim = prevBtn.animate(
              [
                { opacity: 0, transform: 'translate3d(-10px, -50%, 0)' },
                { opacity: targetNavOpacity, transform: 'translate3d(0, -50%, 0)' },
              ],
              { duration: 250, delay: 80, easing: openUiCurve, fill: 'backwards' },
            );
            this.activeOverlayAnims.push(anim);
          }
          if (nextBtn && typeof nextBtn.animate === 'function') {
            const anim = nextBtn.animate(
              [
                { opacity: 0, transform: 'translate3d(10px, -50%, 0)' },
                { opacity: targetNavOpacity, transform: 'translate3d(0, -50%, 0)' },
              ],
              { duration: 250, delay: 80, easing: openUiCurve, fill: 'backwards' },
            );
            this.activeOverlayAnims.push(anim);
          }
        });
      });
    };

    this.zone.runOutsideAngular(() => {
      if (imgEl) {
        this.cleanupOpenImageWait = this.waitForImageDecoded(imgEl, () => {
          this.cleanupOpenImageWait = undefined;
          launchTwoFrameGpuFlip();
        });
      } else {
        launchTwoFrameGpuFlip();
      }
    });
  }

  private cancelOverlayAnimations(): void {
    if (!this.activeOverlayAnims.length) {
      return;
    }
    for (const anim of this.activeOverlayAnims) {
      try {
        anim.cancel();
      } catch {
      }
    }
    this.activeOverlayAnims = [];
  }

  private emitOpenChange(open: boolean): void {
    if (this.globalHost) {
      this.lightboxService?.handleHostOpenChange(open);
    }
    this.openChange.emit(open);
  }

  private cancelSlideAnimations(): void {
    if (this.activeStageAnim) {
      try {
        this.activeStageAnim.cancel();
      } catch {
      }
      this.activeStageAnim = undefined;
    }
    if (this.activeStageOpacityAnim) {
      try {
        this.activeStageOpacityAnim.cancel();
      } catch {
      }
      this.activeStageOpacityAnim = undefined;
    }
    if (this.activeLeavingAnim) {
      try {
        this.activeLeavingAnim.cancel();
      } catch {
      }
      this.activeLeavingAnim = undefined;
    }
    if (this.activeCounterAnim) {
      try {
        this.activeCounterAnim.cancel();
      } catch {
      }
      this.activeCounterAnim = undefined;
    }
  }

  private loadLightboxSlide(index: number, slideDir: -1 | 0 | 1, axis: 'x' | 'y' = 'x'): void {
    const item = this.lightboxImages[index];
    if (!item) {
      return;
    }

    const prevRenderedSrc = slideDir !== 0 ? (this.lightboxDisplaySrc || this.lightboxSrc) : null;
    const prevEffectiveScale = this.lightboxScale * this.computeRotationFitScale(this.lightboxRotation);
    const prevTransform =
      `translate3d(${this.lightboxX.toFixed(2)}px, ${this.lightboxY.toFixed(2)}px, 0) scale(${prevEffectiveScale.toFixed(4)}) rotate(${this.lightboxRotation.toFixed(2)}deg)`;

    clearTimeout(this.leavingSlideTimer);
    if (slideDir !== 0) {
      this.cancelPendingOpenTransition();
      this.openAnimLaunched = true;
      const bd = this.lightboxBackdropRef?.nativeElement;
      if (bd) bd.style.opacity = '1';
    }
    this.cancelSlideAnimations();
    this.leavingSlideSrc = prevRenderedSrc;

    this.lightboxScale = 1;
    this.lightboxScalePercent = 100;
    this.lightboxX = 0;
    this.lightboxY = 0;
    this.lightboxRotation = 0;
    this.lightboxSrc = item.src;
    this.lightboxAlt = item.alt;
    this.lightboxDisplaySrc = this.getOptimizedUrl(item.src);
    this.scheduleOcrForCurrentSlide(slideDir === 0 ? 560 : 260);

    if (slideDir === 0) {
      this.slideTransitionUntil = 0;
      const stageEl = this.lightboxStageRef?.nativeElement;
      if (stageEl) {
        stageEl.style.transition = 'none';
        stageEl.style.opacity = '1';
        stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
      }
      this.cdr.markForCheck();
      return;
    }

    const durationMs = 380;
    this.slideTransitionUntil = performance.now() + durationMs + 25;
    this.cdr.detectChanges();

    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const stageEl = this.lightboxStageRef?.nativeElement;
    const leavingEl = this.leavingStageRef?.nativeElement;
    const counterEl = backdropEl?.querySelector<HTMLElement>('.lb-counter') || null;
    const backdropW = backdropEl?.clientWidth || Math.max(640, window.innerWidth - this.lightboxLeftPx);
    const backdropH = backdropEl?.clientHeight || window.innerHeight;
    const travelX = Math.round(Math.max(480, backdropW * 0.78));
    const travelY = Math.round(Math.max(380, backdropH * 0.76));

    const enterX = axis === 'x' ? slideDir * travelX : 0;
    const enterY = axis === 'y' ? slideDir * travelY : 0;
    const exitX = axis === 'x' ? -slideDir * travelX : 0;
    const exitY = axis === 'y' ? -slideDir * travelY : 0;
    const curve = 'cubic-bezier(0.22, 1, 0.36, 1)';

    this.zone.runOutsideAngular(() => {
      if (leavingEl) {
        leavingEl.style.transition = 'none';
        leavingEl.style.opacity = '0';
        leavingEl.style.transform = `translate3d(${exitX}px, ${exitY}px, 0) scale(0.9) rotate(0deg)`;
        if (typeof leavingEl.animate === 'function') {
          this.activeLeavingAnim = leavingEl.animate(
            [
              {
                opacity: 1,
                transform: prevTransform,
              },
              {
                opacity: 0,
                transform: `translate3d(${exitX}px, ${exitY}px, 0) scale(0.9) rotate(0deg)`,
              },
            ],
            {
              duration: durationMs,
              easing: curve,
            }
          );
        }
      }

      if (stageEl) {
        stageEl.style.transition = 'none';
        stageEl.style.opacity = '1';
        stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
        if (typeof stageEl.animate === 'function') {
          this.activeStageAnim = stageEl.animate(
            [
              {
                opacity: 0,
                transform: `translate3d(${enterX}px, ${enterY}px, 0) scale(0.92) rotate(0deg)`,
              },
              {
                opacity: 0.72,
                offset: 0.36,
              },
              {
                opacity: 1,
                transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
              },
            ],
            {
              duration: durationMs,
              easing: curve,
            }
          );
        }
      }

      if (counterEl && typeof counterEl.animate === 'function') {
        this.activeCounterAnim = counterEl.animate(
          [
            {opacity: 0.35, transform: `translate3d(${slideDir * 7}px, 0, 0)`},
            {opacity: 1, transform: 'translate3d(0, 0, 0)'},
          ],
          {duration: 240, easing: curve}
        );
      }

      this.leavingSlideTimer = setTimeout(() => {
        this.leavingSlideTimer = null;
        this.activeStageAnim = undefined;
        this.activeLeavingAnim = undefined;
        this.activeCounterAnim = undefined;
        if (this.leavingSlideSrc) {
          this.zone.run(() => {
            this.leavingSlideSrc = null;
            this.cdr.markForCheck();
          });
        }
      }, durationMs + 24);
    });
  }

  private bindLightboxListeners(): void {
    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    if (!backdropEl) {
      return;
    }

    this.zone.runOutsideAngular(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => {
            if (this.lbCtxTrigger?.isOpen()) {
              this.lbCtxTrigger.close();
            } else {
              this.close();
            }
            this.cdr.markForCheck();
          });
          return;
        }
        if ((e.metaKey || e.ctrlKey) && (e.key === 'c' || e.key === 'C')) {
          const selectedText = this.getSelectedOcrText();
          if (selectedText) {
            e.preventDefault();
            e.stopPropagation();
            this.zone.run(() => void this.copyPlainTextWithToast(selectedText, this.i18n.t('common.lightbox.copiedSelectedText')));
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => void this.copyCurrentLightboxImage());
          return;
        }
        if (e.key === 'ArrowLeft' && this.lightboxImages.length > 1) {
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => this.stepLightboxImage(-1));
          return;
        }
        if (e.key === 'ArrowRight' && this.lightboxImages.length > 1) {
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => this.stepLightboxImage(1));
          return;
        }
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => this.rotateLightbox(90));
          return;
        }
        if (e.key === 'l' || e.key === 'L') {
          e.preventDefault();
          e.stopPropagation();
          this.zone.run(() => this.rotateLightbox(-90));
        }
      };

      let trackpadBurstUntil = 0;
      let activeGestureStreams = 0;
      let gestureCooldownUntil = 0;
      let gestureStaleTimer: any = null;

      // macOS 原生级 1:1 跟手胶片滑动 + 临界点磁吸归位状态机
      // 相位码（来自 Rust NSEvent 监听）：1=手指接触滑动中, 2=手指抬起松手, 3=惯性中, 4=惯性结束
      let hasNativePhase = false;
      let fingerTouching = false;
      let ignoringMomentum = false;
      let momentumLockUntil = 0;
      let swipeDragActive = false;
      let swipeAxis: 'x' | 'y' | null = null;
      let swipeRawOffset = 0;
      let swipeVisualOffset = 0;
      let swipeVelocity = 0;
      let lastWheelAt = 0;
      let lastCommittedSign = 0;
      let fallbackSettleTimer: any = null;
      let touchSafetyTimer: any = null;

      const getPageSpan = (axis: 'x' | 'y'): number => {
        const w = backdropEl.clientWidth || Math.max(640, window.innerWidth - this.lightboxLeftPx);
        const h = backdropEl.clientHeight || window.innerHeight;
        return axis === 'x'
          ? Math.max(500, Math.round(w * 0.86))
          : Math.max(400, Math.round(h * 0.84));
      };

      const renderInteractiveSwipeFrame = () => {
        const axis = swipeAxis || 'x';
        const len = this.lightboxImages.length;
        if (len <= 1) {
          return;
        }
        const pageSpan = getPageSpan(axis);
        const absRaw = Math.abs(swipeRawOffset);
        const freeZone = pageSpan * 0.92;
        const dampedAbs = absRaw <= freeZone
          ? absRaw
          : freeZone + (absRaw - freeZone) * 0.24;
        swipeVisualOffset = Math.sign(swipeRawOffset) * Math.min(pageSpan * 1.04, dampedAbs);

        const stepDir: 1 | -1 = swipeVisualOffset <= 0 ? 1 : -1;
        const neighborIdx = (this.lightboxIndex + stepDir + len) % len;
        const neighborItem = this.lightboxImages[neighborIdx];
        const neighborSrc = this.getOptimizedUrl(neighborItem.src) || neighborItem.src;

        if (this.leavingSlideSrc !== neighborSrc) {
          clearTimeout(this.leavingSlideTimer);
          this.leavingSlideTimer = null;
          this.cancelSlideAnimations();
          this.leavingSlideSrc = neighborSrc;
          this.cdr.detectChanges();
        }

        const progress = Math.min(1, Math.abs(swipeVisualOffset) / pageSpan);
        const curScale = 1 - 0.08 * progress;
        const curOpacity = 1 - 0.36 * progress;
        const neighborPos = stepDir * pageSpan + swipeVisualOffset;
        const neighborScale = 0.92 + 0.08 * progress;
        const neighborOpacity = 0.54 + 0.46 * progress;

        const tx = axis === 'x' ? swipeVisualOffset : 0;
        const ty = axis === 'y' ? swipeVisualOffset : 0;
        const nx = axis === 'x' ? neighborPos : 0;
        const ny = axis === 'y' ? neighborPos : 0;

        const stageEl = this.lightboxStageRef?.nativeElement;
        const leavingEl = this.leavingStageRef?.nativeElement;
        if (stageEl) {
          stageEl.style.transition = 'none';
          stageEl.style.opacity = curOpacity.toFixed(3);
          stageEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${curScale.toFixed(4)}) rotate(0deg)`;
        }
        if (leavingEl) {
          leavingEl.style.transition = 'none';
          leavingEl.style.opacity = neighborOpacity.toFixed(3);
          leavingEl.style.transform = `translate3d(${nx.toFixed(2)}px, ${ny.toFixed(2)}px, 0) scale(${neighborScale.toFixed(4)}) rotate(0deg)`;
        }
      };

      const settleInteractiveSwipe = () => {
        clearTimeout(fallbackSettleTimer);
        fallbackSettleTimer = null;
        clearTimeout(touchSafetyTimer);
        touchSafetyTimer = null;
        if (!swipeDragActive) {
          return;
        }
        const axis = swipeAxis || 'x';
        const offset = swipeVisualOffset;
        const now = performance.now();
        const releaseVel = now - lastWheelAt > 65 ? 0 : swipeVelocity;

        swipeDragActive = false;
        swipeAxis = null;
        swipeRawOffset = 0;
        swipeVisualOffset = 0;
        swipeVelocity = 0;

        const len = this.lightboxImages.length;
        if (len <= 1 || Math.abs(offset) < 0.5) {
          this.applyLightboxTransform(false);
          if (this.leavingSlideSrc) {
            this.zone.run(() => {
              this.leavingSlideSrc = null;
              this.cdr.markForCheck();
            });
          }
          return;
        }

        const pageSpan = getPageSpan(axis);
        const snapThreshold = Math.min(200, Math.max(115, Math.round(pageSpan * 0.22)));
        const sameDirFlick =
          Math.abs(releaseVel) >= 0.55 &&
          Math.abs(offset) >= 48 &&
          Math.sign(releaseVel) === Math.sign(offset);
        const shouldCommit = Math.abs(offset) >= snapThreshold || sameDirFlick;

        const stepDir: 1 | -1 = offset < 0 ? 1 : -1;
        const progress = Math.min(1, Math.abs(offset) / pageSpan);
        const curScale = 1 - 0.08 * progress;
        const curOpacity = 1 - 0.36 * progress;
        const neighborPos = stepDir * pageSpan + offset;
        const neighborScale = 0.92 + 0.08 * progress;
        const neighborOpacity = 0.54 + 0.46 * progress;

        const tx = axis === 'x' ? offset : 0;
        const ty = axis === 'y' ? offset : 0;
        const nx = axis === 'x' ? neighborPos : 0;
        const ny = axis === 'y' ? neighborPos : 0;

        if (shouldCommit) {
          lastCommittedSign = -Math.sign(offset);
          const prevCurSrc = this.lightboxDisplaySrc || this.lightboxSrc;
          const nextIdx = (this.lightboxIndex + stepDir + len) % len;
          const nextItem = this.lightboxImages[nextIdx];
          const remainingRatio = Math.max(0.28, 1 - progress);
          const settleMs = Math.round(Math.min(330, Math.max(185, 310 * remainingRatio)));
          const snapCurve = 'cubic-bezier(0.18, 0.96, 0.28, 1)';

          clearTimeout(this.leavingSlideTimer);
          this.cancelSlideAnimations();

          this.zone.run(() => {
            this.lightboxIndex = nextIdx;
            this.leavingSlideSrc = prevCurSrc;
            this.lightboxScale = 1;
            this.lightboxScalePercent = 100;
            this.lightboxX = 0;
            this.lightboxY = 0;
            this.lightboxRotation = 0;
            this.lightboxSrc = nextItem.src;
            this.lightboxAlt = nextItem.alt;
            this.lightboxDisplaySrc = this.getOptimizedUrl(nextItem.src);
            this.slideTransitionUntil = performance.now() + settleMs + 25;
            this.scheduleOcrForCurrentSlide(220);
            this.cdr.detectChanges();
          });

          const stageEl = this.lightboxStageRef?.nativeElement;
          const leavingEl = this.leavingStageRef?.nativeElement;
          const counterEl = backdropEl.querySelector<HTMLElement>('.lb-counter');
          const exitX = axis === 'x' ? -stepDir * pageSpan : 0;
          const exitY = axis === 'y' ? -stepDir * pageSpan : 0;

          if (leavingEl) {
            leavingEl.style.transition = 'none';
            leavingEl.style.opacity = '0';
            leavingEl.style.transform = `translate3d(${exitX}px, ${exitY}px, 0) scale(0.9) rotate(0deg)`;
            if (typeof leavingEl.animate === 'function') {
              this.activeLeavingAnim = leavingEl.animate(
                [
                  {
                    opacity: curOpacity,
                    transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${curScale.toFixed(4)}) rotate(0deg)`,
                  },
                  {
                    opacity: 0,
                    transform: `translate3d(${exitX}px, ${exitY}px, 0) scale(0.9) rotate(0deg)`,
                  },
                ],
                {duration: settleMs, easing: snapCurve}
              );
            }
          }

          if (stageEl) {
            stageEl.style.transition = 'none';
            stageEl.style.opacity = '1';
            stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
            if (typeof stageEl.animate === 'function') {
              this.activeStageAnim = stageEl.animate(
                [
                  {
                    opacity: neighborOpacity,
                    transform: `translate3d(${nx.toFixed(2)}px, ${ny.toFixed(2)}px, 0) scale(${neighborScale.toFixed(4)}) rotate(0deg)`,
                  },
                  {
                    opacity: 1,
                    transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
                  },
                ],
                {duration: settleMs, easing: snapCurve}
              );
            }
          }

          if (counterEl && typeof counterEl.animate === 'function') {
            this.activeCounterAnim = counterEl.animate(
              [
                {opacity: 0.4, transform: `translate3d(${stepDir * 6}px, 0, 0)`},
                {opacity: 1, transform: 'translate3d(0, 0, 0)'},
              ],
              {duration: 210, easing: snapCurve}
            );
          }

          this.leavingSlideTimer = setTimeout(() => {
            this.leavingSlideTimer = null;
            this.activeStageAnim = undefined;
            this.activeLeavingAnim = undefined;
            this.activeCounterAnim = undefined;
            if (this.leavingSlideSrc) {
              this.zone.run(() => {
                this.leavingSlideSrc = null;
                this.cdr.markForCheck();
              });
            }
          }, settleMs + 24);
        } else {
          const springMs = 250;
          const springCurve = 'cubic-bezier(0.22, 1.06, 0.36, 1)';
          const backNeighborX = axis === 'x' ? stepDir * pageSpan : 0;
          const backNeighborY = axis === 'y' ? stepDir * pageSpan : 0;

          clearTimeout(this.leavingSlideTimer);
          this.cancelSlideAnimations();
          this.slideTransitionUntil = performance.now() + springMs + 20;

          const stageEl = this.lightboxStageRef?.nativeElement;
          const leavingEl = this.leavingStageRef?.nativeElement;
          if (stageEl) {
            stageEl.style.transition = 'none';
            stageEl.style.opacity = '1';
            stageEl.style.transform = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
            if (typeof stageEl.animate === 'function') {
              this.activeStageAnim = stageEl.animate(
                [
                  {
                    opacity: curOpacity,
                    transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${curScale.toFixed(4)}) rotate(0deg)`,
                  },
                  {
                    opacity: 1,
                    transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
                  },
                ],
                {duration: springMs, easing: springCurve}
              );
            }
          }
          if (leavingEl) {
            leavingEl.style.transition = 'none';
            leavingEl.style.opacity = '0';
            leavingEl.style.transform = `translate3d(${backNeighborX}px, ${backNeighborY}px, 0) scale(0.92) rotate(0deg)`;
            if (typeof leavingEl.animate === 'function') {
              this.activeLeavingAnim = leavingEl.animate(
                [
                  {
                    opacity: neighborOpacity,
                    transform: `translate3d(${nx.toFixed(2)}px, ${ny.toFixed(2)}px, 0) scale(${neighborScale.toFixed(4)}) rotate(0deg)`,
                  },
                  {
                    opacity: 0,
                    transform: `translate3d(${backNeighborX}px, ${backNeighborY}px, 0) scale(0.92) rotate(0deg)`,
                  },
                ],
                {duration: springMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'}
              );
            }
          }

          this.leavingSlideTimer = setTimeout(() => {
            this.leavingSlideTimer = null;
            this.activeStageAnim = undefined;
            this.activeLeavingAnim = undefined;
            if (this.leavingSlideSrc) {
              this.zone.run(() => {
                this.leavingSlideSrc = null;
                this.cdr.markForCheck();
              });
            }
          }, springMs + 20);
        }
      };

      (window as any).__racoonScrollPhase = (phaseCode: number) => {
        hasNativePhase = true;
        if (phaseCode === 1) {
          fingerTouching = true;
          ignoringMomentum = false;
          clearTimeout(fallbackSettleTimer);
          fallbackSettleTimer = null;
        } else if (phaseCode === 2) {
          fingerTouching = false;
          ignoringMomentum = true;
          settleInteractiveSwipe();
        } else if (phaseCode === 3) {
          fingerTouching = false;
          ignoringMomentum = true;
          if (swipeDragActive) {
            settleInteractiveSwipe();
          }
        } else if (phaseCode === 4) {
          fingerTouching = false;
          ignoringMomentum = false;
        }
      };

      const onWheel = (ev: WheelEvent) => {
        ev.preventDefault();
        ev.stopPropagation();

        const now = performance.now();
        if (activeGestureStreams > 0 || now < gestureCooldownUntil) {
          return;
        }

        if (ev.ctrlKey || ev.metaKey) {
          if (swipeDragActive) {
            settleInteractiveSwipe();
          }
          const unit = ev.deltaMode === 1 ? 0.05 : 0.002;
          const factor = Math.pow(2, -ev.deltaY * unit * (ev.ctrlKey ? 8 : 1.5));
          this.zoomLightboxAround(ev.clientX, ev.clientY, this.lightboxScale * factor, false);
          return;
        }

        const absX = Math.abs(ev.deltaX);
        const absY = Math.abs(ev.deltaY);
        const wheelDeltaY = (ev as any).wheelDeltaY as number | undefined;
        const wdyAbs = Math.abs(wheelDeltaY ?? 0);
        const invertedFromDevice = (ev as any).webkitDirectionInvertedFromDevice === true;

        const inTrackpadBurst = now < trackpadBurstUntil;
        const isDiscreteMouseWheel =
          !inTrackpadBurst &&
          !invertedFromDevice &&
          absX === 0 &&
          (ev.deltaMode !== 0 || (wdyAbs >= 120 && wdyAbs % 120 === 0 && absY >= 24));

        if (!isDiscreteMouseWheel) {
          trackpadBurstUntil = now + 240;
        }

        if (isDiscreteMouseWheel) {
          if (swipeDragActive) {
            settleInteractiveSwipe();
          }
          if (absY > 0) {
            const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
            this.zoomLightboxAround(ev.clientX, ev.clientY, this.lightboxScale * factor, true);
          }
          return;
        }

        if (this.lightboxScale > 1.03) {
          this.lightboxX -= ev.deltaX;
          this.lightboxY -= ev.deltaY;
          this.applyLightboxTransform(false);
          return;
        }

        if (this.lightboxImages.length <= 1) {
          return;
        }

        if (hasNativePhase && !fingerTouching) {
          return;
        }

        const candidateAxis: 'x' | 'y' = swipeAxis || (absX >= absY ? 'x' : 'y');
        const primaryDelta = candidateAxis === 'x' ? ev.deltaX : ev.deltaY;
        const primaryAbs = Math.abs(primaryDelta);
        if (primaryAbs < 0.25 && Math.max(absX, absY) < 0.25) {
          return;
        }

        const dt = Math.max(4, now - lastWheelAt);
        if (!hasNativePhase && ignoringMomentum) {
          const isQuietGap = now - lastWheelAt > 120;
          const isDirectionFlip =
            now > momentumLockUntil &&
            lastCommittedSign !== 0 &&
            Math.sign(primaryDelta) !== lastCommittedSign &&
            primaryAbs > 8;
          if (isQuietGap || isDirectionFlip) {
            ignoringMomentum = false;
          } else {
            lastWheelAt = now;
            return;
          }
        }

        lastWheelAt = now;

        if (!swipeDragActive) {
          clearTimeout(this.leavingSlideTimer);
          this.leavingSlideTimer = null;
          this.cancelSlideAnimations();
          this.slideTransitionUntil = 0;

          swipeDragActive = true;
          swipeAxis = Math.max(absX, absY) >= 2.5 ? (absX >= absY ? 'x' : 'y') : null;
          swipeRawOffset = 0;
          swipeVisualOffset = 0;
          swipeVelocity = 0;
        } else if (!swipeAxis && Math.max(absX, absY) >= 3) {
          swipeAxis = absX >= absY ? 'x' : 'y';
        }

        const activeDelta = (swipeAxis || candidateAxis) === 'x' ? ev.deltaX : ev.deltaY;
        const movePx = -activeDelta;
        swipeRawOffset += movePx;
        const instVel = movePx / Math.min(40, dt);
        swipeVelocity = swipeVelocity * 0.48 + instVel * 0.52;

        renderInteractiveSwipeFrame();

        if (hasNativePhase) {
          clearTimeout(touchSafetyTimer);
          touchSafetyTimer = setTimeout(() => {
            if (swipeDragActive) {
              fingerTouching = false;
              settleInteractiveSwipe();
            }
          }, 1500);
        } else {
          clearTimeout(fallbackSettleTimer);
          fallbackSettleTimer = setTimeout(() => {
            if (swipeDragActive) {
              ignoringMomentum = true;
              momentumLockUntil = performance.now() + 320;
              settleInteractiveSwipe();
            }
          }, 105);
        }
      };

      let hasNativePinch = false;
      let nativeMagnifyActive = false;
      let nativeRotateActive = false;
      let gestureActive = false;
      let lastEvScale = 1;
      let lastEvRot = 0;
      let gestureScaleAccumLog = 0;
      let twistBaseSnapped = 0;
      let rawTwistAccum = 0;
      let twistUnlocked = false;
      let twistDeadzoneUsed = 5.5;
      let twistSnappedForSession = true;

      const abortActiveSwipeIfAny = () => {
        if (!swipeDragActive) {
          return;
        }
        clearTimeout(fallbackSettleTimer);
        fallbackSettleTimer = null;
        clearTimeout(touchSafetyTimer);
        touchSafetyTimer = null;
        swipeDragActive = false;
        swipeAxis = null;
        swipeRawOffset = 0;
        swipeVisualOffset = 0;
        swipeVelocity = 0;
        this.applyLightboxTransform(false);
        if (this.leavingSlideSrc) {
          this.zone.run(() => {
            this.leavingSlideSrc = null;
            this.cdr.markForCheck();
          });
        }
      };

      const finishTwistSnapIfNeeded = () => {
        if (!twistUnlocked || twistSnappedForSession) {
          return;
        }
        twistSnappedForSession = true;
        twistUnlocked = false;
        const deltaDeg = this.lightboxRotation - twistBaseSnapped;
        let targetSteps = Math.round(deltaDeg / 90);
        if (targetSteps === 0 && Math.abs(deltaDeg) >= 14) {
          targetSteps = deltaDeg > 0 ? 1 : -1;
        }
        this.lightboxRotation = twistBaseSnapped + targetSteps * 90;
        if (this.lightboxScale <= 1.02) {
          this.lightboxX = 0;
          this.lightboxY = 0;
        }
        this.applyLightboxTransform(true, 280);
      };

      const settleScaleLanding = () => {
        if (this.lightboxScale >= 0.93 && this.lightboxScale <= 1.06) {
          this.lightboxScale = 1;
          this.lightboxX = 0;
          this.lightboxY = 0;
          this.applyLightboxTransform(true, 190);
        } else if (this.lightboxScale < 0.93) {
          this.lightboxX = 0;
          this.lightboxY = 0;
          this.applyLightboxTransform(true, 180);
        }
        this.scheduleScaleBadgeSync();
      };

      const finishGestureSession = () => {
        gestureActive = false;
        nativeMagnifyActive = false;
        nativeRotateActive = false;
        activeGestureStreams = 0;
        lastEvScale = 1;
        lastEvRot = 0;
        gestureCooldownUntil = performance.now() + 180;
        finishTwistSnapIfNeeded();
        settleScaleLanding();
      };

      const armGestureWatchdog = () => {
        clearTimeout(gestureStaleTimer);
        gestureStaleTimer = setTimeout(() => {
          if (gestureActive || nativeMagnifyActive || nativeRotateActive) {
            finishGestureSession();
          }
        }, 3000);
      };

      (window as any).__racoonPinchGesture = (
        kind: number,
        phaseCode: number,
        delta: number,
        cx: number,
        cy: number
      ) => {
        hasNativePinch = true;
        gestureCooldownUntil = performance.now() + 180;

        if (kind === 1) {
          if (phaseCode === 1) {
            abortActiveSwipeIfAny();
            nativeMagnifyActive = true;
            gestureScaleAccumLog = 0;
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            armGestureWatchdog();
          }
          if (phaseCode !== 2 && Math.abs(delta) > 0.00005) {
            abortActiveSwipeIfAny();
            nativeMagnifyActive = true;
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            armGestureWatchdog();
            const clampedDelta = Math.max(-0.28, Math.min(0.28, delta));
            const factor = Math.exp(clampedDelta * 0.95);
            gestureScaleAccumLog += Math.abs(clampedDelta * 0.95);
            this.zoomLightboxAround(cx, cy, this.lightboxScale * factor, false);
          }
          if (phaseCode === 2) {
            nativeMagnifyActive = false;
            gestureScaleAccumLog = 0;
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            if (activeGestureStreams === 0) {
              clearTimeout(gestureStaleTimer);
            } else {
              armGestureWatchdog();
            }
            settleScaleLanding();
          }
          return;
        }

        if (kind === 2) {
          if (phaseCode === 1) {
            abortActiveSwipeIfAny();
            nativeRotateActive = true;
            if (!nativeMagnifyActive) {
              gestureScaleAccumLog = 0;
            }
            twistBaseSnapped = Math.round(this.lightboxRotation / 90) * 90;
            rawTwistAccum = 0;
            twistUnlocked = false;
            twistDeadzoneUsed = 4.5;
            twistSnappedForSession = false;
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            armGestureWatchdog();
          }
          if (phaseCode !== 2 && Math.abs(delta) > 0.001) {
            abortActiveSwipeIfAny();
            if (!nativeRotateActive) {
              nativeRotateActive = true;
              if (!nativeMagnifyActive) {
                gestureScaleAccumLog = 0;
              }
              twistBaseSnapped = Math.round(this.lightboxRotation / 90) * 90;
              rawTwistAccum = 0;
              twistUnlocked = false;
              twistSnappedForSession = false;
            }
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            armGestureWatchdog();
            rawTwistAccum += delta;
            const deadzone = nativeMagnifyActive || gestureScaleAccumLog > 0.09 ? 12.0 : 4.5;
            if (!twistUnlocked && Math.abs(rawTwistAccum) > deadzone) {
              twistUnlocked = true;
              twistDeadzoneUsed = deadzone;
              twistSnappedForSession = false;
            }
            if (twistUnlocked) {
              const smoothTwist = rawTwistAccum - Math.sign(rawTwistAccum) * twistDeadzoneUsed;
              this.lightboxRotation = twistBaseSnapped + smoothTwist;
              this.applyLightboxTransform(false);
            }
          }
          if (phaseCode === 2) {
            nativeRotateActive = false;
            activeGestureStreams = (nativeMagnifyActive ? 1 : 0) + (nativeRotateActive ? 1 : 0);
            if (activeGestureStreams === 0) {
              clearTimeout(gestureStaleTimer);
            } else {
              armGestureWatchdog();
            }
            finishTwistSnapIfNeeded();
          }
        }
      };

      const onGestureStart = (ev: any) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (hasNativePinch) {
          return;
        }
        abortActiveSwipeIfAny();
        const evScale = typeof ev.scale === 'number' && ev.scale > 0 ? ev.scale : 1;
        const evRot = typeof ev.rotation === 'number' ? ev.rotation : 0;
        if (!gestureActive) {
          gestureActive = true;
          activeGestureStreams = 1;
          lastEvScale = evScale;
          lastEvRot = evRot;
          gestureScaleAccumLog = 0;
          twistBaseSnapped = Math.round(this.lightboxRotation / 90) * 90;
          rawTwistAccum = 0;
          twistUnlocked = false;
          twistDeadzoneUsed = 5.5;
          twistSnappedForSession = false;
        } else {
          lastEvScale = evScale;
          lastEvRot = evRot;
        }
        gestureCooldownUntil = performance.now() + 180;
        armGestureWatchdog();
      };

      const onGestureChange = (ev: any) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (hasNativePinch) {
          return;
        }
        gestureCooldownUntil = performance.now() + 180;
        armGestureWatchdog();

        const evScale = typeof ev.scale === 'number' && ev.scale > 0 ? ev.scale : lastEvScale;
        const evRot = typeof ev.rotation === 'number' ? ev.rotation : lastEvRot;
        const cx = typeof ev.clientX === 'number' ? ev.clientX : window.innerWidth / 2;
        const cy = typeof ev.clientY === 'number' ? ev.clientY : window.innerHeight / 2;

        if (!gestureActive) {
          gestureActive = true;
          activeGestureStreams = 1;
          lastEvScale = evScale;
          lastEvRot = evRot;
          gestureScaleAccumLog = 0;
          twistBaseSnapped = Math.round(this.lightboxRotation / 90) * 90;
          rawTwistAccum = 0;
          twistUnlocked = false;
          twistSnappedForSession = false;
          return;
        }

        const rawRatio = evScale / lastEvScale;
        lastEvScale = evScale;
        if (Math.abs(rawRatio - 1) > 0.0002) {
          const safeRatio = Math.min(1.24, Math.max(0.80, rawRatio));
          const tunedRatio = Math.pow(safeRatio, 0.86);
          gestureScaleAccumLog += Math.abs(Math.log(tunedRatio));
          this.zoomLightboxAround(cx, cy, this.lightboxScale * tunedRatio, false);
        }

        const dRot = evRot - lastEvRot;
        lastEvRot = evRot;
        if (Math.abs(dRot) > 0.001) {
          rawTwistAccum += dRot;
          const deadzone = gestureScaleAccumLog > 0.09 ? 11.0 : 5.5;
          if (!twistUnlocked && Math.abs(rawTwistAccum) > deadzone) {
            twistUnlocked = true;
            twistDeadzoneUsed = deadzone;
            twistSnappedForSession = false;
          }
          if (twistUnlocked) {
            const smoothTwist = rawTwistAccum - Math.sign(rawTwistAccum) * twistDeadzoneUsed;
            this.lightboxRotation = twistBaseSnapped + smoothTwist;
            this.applyLightboxTransform(false);
          }
        }
      };

      const onGestureEnd = (ev: any) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (hasNativePinch) {
          return;
        }
        clearTimeout(gestureStaleTimer);
        finishGestureSession();
      };

      const onResize = () => {
        this.updateLeftOffset();
        this.applyLightboxTransform(false);
        this.zone.run(() => this.cdr.markForCheck());
      };

      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('resize', onResize, {passive: true});
      backdropEl.addEventListener('wheel', onWheel, {passive: false});
      backdropEl.addEventListener('gesturestart', onGestureStart as EventListener, {passive: false});
      backdropEl.addEventListener('gesturechange', onGestureChange as EventListener, {passive: false});
      backdropEl.addEventListener('gestureend', onGestureEnd as EventListener, {passive: false});

      this.unbindLightboxKey = () => window.removeEventListener('keydown', onKeyDown, true);
      this.unbindLightboxGestures = () => {
        clearTimeout(fallbackSettleTimer);
        clearTimeout(touchSafetyTimer);
        clearTimeout(gestureStaleTimer);
        if ((window as any).__racoonScrollPhase) {
          delete (window as any).__racoonScrollPhase;
        }
        if ((window as any).__racoonPinchGesture) {
          delete (window as any).__racoonPinchGesture;
        }
        window.removeEventListener('resize', onResize);
        backdropEl.removeEventListener('wheel', onWheel);
        backdropEl.removeEventListener('gesturestart', onGestureStart as EventListener);
        backdropEl.removeEventListener('gesturechange', onGestureChange as EventListener);
        backdropEl.removeEventListener('gestureend', onGestureEnd as EventListener);
      };
    });
  }

  onLightboxImgLoad(event: Event): void {
    const imgEl = event.target as HTMLImageElement | null;
    if (!imgEl || !this.lightboxSrc) {
      return;
    }
    const isAnimating =
      performance.now() < this.slideTransitionUntil ||
      performance.now() < this.openTransitionUntil;

    if (this.lightboxDisplaySrc && imgEl.src === this.lightboxDisplaySrc) {
      if (!isAnimating && Math.abs(this.lightboxRotation) > 0.01) {
        this.applyLightboxTransform(false);
      }
      this.layoutOcrBlocks();
      return;
    }
    this.lightboxNatW = imgEl.naturalWidth || 1200;
    this.lightboxNatH = imgEl.naturalHeight || 800;
    if (!isAnimating && Math.abs(this.lightboxRotation) > 0.01) {
      this.applyLightboxTransform(false);
    }
    this.layoutOcrBlocks();

    const rawSrc = this.lightboxSrc;
    if (Math.max(this.lightboxNatW, this.lightboxNatH) > 3072 && !this.optimizedLightboxUrls.has(rawSrc)) {
      const scheduleDownsample = () => {
        if (!this.openAnimLaunched) {
          this.downsampleDeferTimer = setTimeout(scheduleDownsample, 160);
          return;
        }
        const remaining = Math.round(this.openTransitionUntil - performance.now());
        if (remaining > 0) {
          this.downsampleDeferTimer = setTimeout(scheduleDownsample, remaining + 60);
          return;
        }
        this.downsampleDeferTimer = null;
        if (this.lightboxSrc === rawSrc && !this.isLightboxClosing && !this.optimizedLightboxUrls.has(rawSrc)) {
          this.prepareDownsampledGpuTexture(rawSrc, imgEl);
        }
      };
      clearTimeout(this.downsampleDeferTimer);
      this.downsampleDeferTimer = setTimeout(scheduleDownsample, 220);
    }
  }

  private prepareDownsampledGpuTexture(rawSrc: string, imgEl: HTMLImageElement): void {
    const natW = imgEl.naturalWidth;
    const natH = imgEl.naturalHeight;
    const maxEdge = 2400;
    const ratio = maxEdge / Math.max(natW, natH);
    if (!(ratio > 0 && ratio < 1)) {
      return;
    }
    const targetW = Math.max(1, Math.round(natW * ratio));
    const targetH = Math.max(1, Math.round(natH * ratio));

    this.zone.runOutsideAngular(async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        if (typeof createImageBitmap === 'function') {
          const bmp = await createImageBitmap(imgEl);
          ctx.drawImage(bmp, 0, 0, targetW, targetH);
          bmp.close();
        } else {
          ctx.drawImage(imgEl, 0, 0, targetW, targetH);
        }

        // JPEG 编码在 WKWebView 主线程耗时仅为 WebP 的一半且画质肉眼无损（仅当源图明确为 PNG/WebP 透明图时保留 WebP）
        const lower = rawSrc.toLowerCase();
        const preferWebp = lower.endsWith('.png') || lower.endsWith('.webp') || lower.startsWith('data:image/png');
        const mime = preferWebp ? 'image/webp' : 'image/jpeg';
        const quality = preferWebp ? 0.90 : 0.91;

        canvas.toBlob((blob) => {
          canvas.width = 0;
          canvas.height = 0;
          if (!blob) {
            return;
          }
          const blobUrl = URL.createObjectURL(blob);
          this.putOptimizedUrl(rawSrc, blobUrl);
          if (this.lightboxSrc === rawSrc) {
            this.zone.run(() => {
              this.lightboxDisplaySrc = blobUrl;
              this.cdr.markForCheck();
            });
          }
        }, mime, quality);
      } catch {
      }
    });
  }

  private computeRotationFitScale(deg: number): number {
    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const stageW = Math.max(320, (backdropEl?.clientWidth || window.innerWidth) - 160);
    const stageH = Math.max(240, (backdropEl?.clientHeight || window.innerHeight) - 136);
    const natW = Math.max(1, this.lightboxNatW);
    const natH = Math.max(1, this.lightboxNatH);

    const baseFit = Math.min(1, stageW / natW, stageH / natH);
    const w0 = natW * baseFit;
    const h0 = natH * baseFit;
    const quarterTurnFit = Math.min(1, stageW / Math.max(1, h0), stageH / Math.max(1, w0));

    const rad = (deg * Math.PI) / 180;
    const sin2 = Math.pow(Math.sin(rad), 2);
    return 1 + (quarterTurnFit - 1) * sin2;
  }

  private applyLightboxTransform(animate: boolean, durationMs = 280): void {
    if (this.isLightboxClosing) {
      return;
    }
    const stageEl = this.lightboxStageRef?.nativeElement;
    if (!stageEl) {
      return;
    }
    this.cancelSlideAnimations();
    this.slideTransitionUntil = 0;
    const rotFit = this.computeRotationFitScale(this.lightboxRotation);
    const effectiveScale = this.lightboxScale * rotFit;
    stageEl.style.opacity = '1';
    stageEl.style.transition = animate
      ? `transform ${durationMs}ms cubic-bezier(0.22, 1.04, 0.34, 1), opacity 200ms ease`
      : 'none';
    stageEl.style.transform =
      `translate3d(${this.lightboxX.toFixed(2)}px, ${this.lightboxY.toFixed(2)}px, 0) scale(${effectiveScale.toFixed(4)}) rotate(${this.lightboxRotation.toFixed(2)}deg)`;
  }

  private scheduleScaleBadgeSync(): void {
    if (this.lightboxUiRaf) {
      return;
    }
    this.lightboxUiRaf = requestAnimationFrame(() => {
      this.lightboxUiRaf = 0;
      const nextPct = Math.round(this.lightboxScale * 100);
      if (nextPct !== this.lightboxScalePercent) {
        this.zone.run(() => {
          this.lightboxScalePercent = nextPct;
          this.cdr.markForCheck();
        });
      }
    });
  }

  private zoomLightboxAround(clientX: number, clientY: number, nextScale: number, animate: boolean): void {
    const clamped = Math.min(6, Math.max(0.35, nextScale));
    const prevScale = this.lightboxScale;
    if (Math.abs(clamped - prevScale) < 0.0001) {
      return;
    }

    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    if (backdropEl && clamped > 1) {
      const rect = backdropEl.getBoundingClientRect();
      const px = clientX - (rect.left + rect.width / 2);
      const py = clientY - (rect.top + rect.height / 2);
      const ratio = clamped / prevScale;
      const anchorX = px - (px - this.lightboxX) * ratio;
      const anchorY = py - (py - this.lightboxY) * ratio;
      if (clamped < prevScale && prevScale > 1) {
        const remain = Math.max(0, Math.min(1, (clamped - 1) / (prevScale - 1)));
        const blend = Math.sqrt(remain);
        this.lightboxX = anchorX * blend;
        this.lightboxY = anchorY * blend;
      } else {
        this.lightboxX = anchorX;
        this.lightboxY = anchorY;
      }
    } else if (clamped <= 1) {
      this.lightboxX = 0;
      this.lightboxY = 0;
    }

    this.lightboxScale = clamped;
    this.applyLightboxTransform(animate, 180);
    this.scheduleScaleBadgeSync();
  }

  private setLightboxScaleInternal(nextScale: number, animate: boolean): void {
    const backdropEl = this.lightboxBackdropRef?.nativeElement;
    const rect = backdropEl?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    this.zoomLightboxAround(cx, cy, nextScale, animate);
  }

  onLightboxContextMenu(event: MouseEvent): void {
    if (!this.lightboxSrc || this.isLightboxClosing) {
      return;
    }
    event.stopPropagation();
    const src = this.lightboxSrc;
    const imgEl = this.lightboxImgRef?.nativeElement || null;
    const selectedText = this.getSelectedOcrText();
    const items: MenuDataItem[] = [];

    if (selectedText) {
      items.push({
        label: this.i18n.t('common.lightbox.copySelectedText'),
        action: 'copy-ocr-selected',
        iconName: 'copy',
        handle: () => {
          void this.copyPlainTextWithToast(selectedText, this.i18n.t('common.lightbox.copiedSelectedText'));
        },
      });
    }

    if (this.ocrBlocks.length > 0) {
      items.push({
        label: this.i18n.t('common.lightbox.copyAllText', {count: this.ocrBlocks.length}),
        action: 'copy-ocr-all',
        iconName: 'edit',
        handle: () => {
          const allText = this.ocrBlocks.map((b) => b.text).join('\n');
          void this.copyPlainTextWithToast(allText, this.i18n.t('common.lightbox.copiedAllText'));
        },
      });
      items.push({
        label: this.i18n.t(this.ocrEnabled ? 'common.lightbox.disableOcr' : 'common.lightbox.enableOcr'),
        action: 'toggle-ocr-enable',
        iconName: 'search-content',
        handle: () => {
          this.ocrEnabled = !this.ocrEnabled;
          if (!this.ocrEnabled) {
            this.ocrHighlightVisible = false;
            window.getSelection()?.removeAllRanges();
          }
          this.cdr.markForCheck();
        },
      });
    }

    items.push({
      label: this.i18n.t('common.lightbox.copyImage'),
      action: 'copy-image',
      iconName: 'copy',
      divider: items.length > 0,
      handle: () => {
        void this.copyImageWithToast(src, imgEl);
      },
    });

    this.ctxMenuData = items;
    this.cdr.detectChanges();
    this.lbCtxTrigger?._openOnContextMenu(event);
  }

  // ==================== macOS Vision Live Text OCR ====================

  trackByOcrBlock(index: number, item: RenderedOcrBlock): string {
    return `${index}-${item.x.toFixed(4)}-${item.y.toFixed(4)}`;
  }

  onOcrTextMouseDown(event: MouseEvent): void {
    // Allow native browser drag-selection on recognized text without initiating image pan drag
    if (event.button === 0) {
      event.stopPropagation();
    }
  }

  toggleOcrHighlight(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.lightboxSrc) return;
    if (this.ocrStatus === 'idle' || this.ocrStatus === 'error') {
      this.ocrEnabled = true;
      this.ocrHighlightVisible = true;
      this.scheduleOcrForCurrentSlide(0);
      return;
    }
    if (!this.ocrBlocks.length) {
      this.showToast(this.i18n.t('common.lightbox.noTextDetected'));
      return;
    }
    if (!this.ocrEnabled) {
      this.ocrEnabled = true;
      this.ocrHighlightVisible = true;
      this.layoutOcrBlocks();
    } else {
      this.ocrHighlightVisible = !this.ocrHighlightVisible;
    }
    this.cdr.markForCheck();
  }

  private observeImageBoxResize(): void {
    this.imgResizeObserver?.disconnect();
    const imgEl = this.lightboxImgRef?.nativeElement;
    if (!imgEl || typeof ResizeObserver === 'undefined') return;
    this.imgResizeObserver = new ResizeObserver(() => {
      if (this.ocrBlocks.length) {
        this.zone.run(() => {
          this.layoutOcrBlocks();
          this.cdr.markForCheck();
        });
      }
    });
    this.imgResizeObserver.observe(imgEl);
  }

  private scheduleOcrForCurrentSlide(delayMs: number): void {
    clearTimeout(this.ocrDebounceTimer);
    clearTimeout(this.ocrPulseTimer);
    this.ocrPulseActive = false;
    this.ocrHighlightVisible = false;
    window.getSelection()?.removeAllRanges();

    const rawSrc = this.lightboxSrc;
    if (!this.isTauriOcrSupported || !rawSrc) {
      this.ocrBlocks = [];
      this.ocrRenderedBlocks = [];
      this.ocrStatus = 'idle';
      this.cdr.markForCheck();
      return;
    }

    const cached = this.ocrCache.get(rawSrc);
    if (cached) {
      this.ocrBlocks = cached;
      this.ocrStatus = 'done';
      this.layoutOcrBlocks();
      this.cdr.markForCheck();
      return;
    }

    this.ocrBlocks = [];
    this.ocrRenderedBlocks = [];
    this.ocrStatus = 'loading';
    this.cdr.markForCheck();

    const seq = ++this.ocrRequestSeq;
    this.ocrDebounceTimer = setTimeout(() => {
      this.ocrDebounceTimer = null;
      void this.runVisionOcrForSrc(rawSrc, seq);
    }, delayMs);
  }

  private async runVisionOcrForSrc(rawSrc: string, seq: number): Promise<void> {
    try {
      const base64 = await this.encodeImageForOcr(rawSrc);
      if (seq !== this.ocrRequestSeq || this.lightboxSrc !== rawSrc) return;
      const res = await invoke<OcrResult>('ocr_image_text', {base64});
      if (seq !== this.ocrRequestSeq || this.lightboxSrc !== rawSrc) return;

      const blocks = Array.isArray(res?.blocks) ? res.blocks : [];
      this.putOcrCache(rawSrc, blocks);
      this.zone.run(() => {
        this.ocrBlocks = blocks;
        this.ocrStatus = 'done';
        this.layoutOcrBlocks();
        if (blocks.length > 0 && this.ocrEnabled) {
          this.ocrPulseActive = true;
          clearTimeout(this.ocrPulseTimer);
          this.ocrPulseTimer = setTimeout(() => {
            this.ocrPulseActive = false;
            this.cdr.markForCheck();
          }, 720);
        }
        this.cdr.markForCheck();
      });
    } catch (err) {
      console.error('[ImageLightbox] Vision OCR failed:', err);
      if (seq !== this.ocrRequestSeq || this.lightboxSrc !== rawSrc) return;
      this.zone.run(() => {
        this.ocrBlocks = [];
        this.ocrRenderedBlocks = [];
        this.ocrStatus = 'error';
        this.cdr.markForCheck();
      });
    }
  }

  private async encodeImageForOcr(rawSrc: string): Promise<string> {
    const fastSrc = this.getOptimizedUrl(rawSrc) || rawSrc;
    const resp = await fetch(fastSrc);
    const blob = await resp.blob();
    const longest = Math.max(this.lightboxNatW || 0, this.lightboxNatH || 0);

    // 若已命中降采样缓存（<= 2400px）或本身为常规截图（<= 2200px），直接发送字节，免二次 canvas 编码
    if (
      (fastSrc !== rawSrc && blob.size <= 4 * 1024 * 1024) ||
      (longest > 0 && longest <= OCR_MAX_EDGE && blob.size <= 4 * 1024 * 1024)
    ) {
      return this.blobToBase64Raw(blob);
    }

    // For huge 4K/6K/8K photos, cap longest edge to 2200px JPEG so Vision finishes in ~80ms
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('image load failed'));
        el.src = url;
      });
      const w = img.naturalWidth || 1;
      const h = img.naturalHeight || 1;
      const maxDim = Math.max(w, h);
      if (maxDim <= OCR_MAX_EDGE) {
        return this.blobToBase64Raw(blob);
      }
      const ratio = OCR_MAX_EDGE / maxDim;
      const tw = Math.max(1, Math.round(w * ratio));
      const th = Math.max(1, Math.round(h * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) return this.blobToBase64Raw(blob);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, tw, th);
      const jpegBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9),
      );
      canvas.width = 0;
      canvas.height = 0;
      return this.blobToBase64Raw(jpegBlob || blob);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private blobToBase64Raw(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        resolve(str.includes('base64,') ? str.split('base64,')[1] : str);
      };
      reader.onerror = () => reject(reader.error || new Error('read failed'));
      reader.readAsDataURL(blob);
    });
  }

  private layoutOcrBlocks(): void {
    if (!this.ocrBlocks.length) {
      this.ocrRenderedBlocks = [];
      return;
    }
    const imgEl = this.lightboxImgRef?.nativeElement;
    const imgW = imgEl?.clientWidth || 0;
    const imgH = imgEl?.clientHeight || 0;
    if (imgW < 20 || imgH < 20) {
      return;
    }

    if (!this.measureCanvasCtx) {
      const c = document.createElement('canvas');
      this.measureCanvasCtx = c.getContext('2d');
    }
    const ctx = this.measureCanvasCtx;

    this.ocrRenderedBlocks = this.ocrBlocks.map((b) => {
      const boxW = Math.max(4, b.width * imgW);
      const boxH = Math.max(6, b.height * imgH);
      const fontSizePx = Math.max(7, boxH * 0.88);
      let scaleX = 1;
      if (ctx) {
        ctx.font = `${fontSizePx.toFixed(2)}px ${OCR_FONT_STACK}`;
        const measured = ctx.measureText(b.text).width;
        if (measured > 0.5) {
          scaleX = Math.max(0.35, Math.min(2.6, boxW / measured));
        }
      }
      return {
        ...b,
        fontSizePx,
        scaleXTransform: `scaleX(${scaleX.toFixed(4)})`,
        boxTransform: Math.abs(b.angleDeg) >= 2.5 ? `rotate(${b.angleDeg.toFixed(2)}deg)` : '',
      };
    });
  }

  private getSelectedOcrText(): string {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return '';
    const text = sel.toString();
    if (!text.trim()) return '';
    const backdrop = this.lightboxBackdropRef?.nativeElement;
    if (backdrop && sel.anchorNode && !backdrop.contains(sel.anchorNode)) {
      return '';
    }
    return text;
  }

  private async copyPlainTextWithToast(text: string, toastMsg: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(toastMsg);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        this.showToast(toastMsg);
      } catch {
        this.showToast(this.i18n.t('common.lightbox.copyTextFailed'));
      }
    }
  }

  async copyCurrentLightboxImage(event?: Event): Promise<void> {
    event?.stopPropagation();
    if (!this.lightboxSrc) {
      return;
    }
    const ok = await this.copyImageWithToast(this.lightboxSrc, this.lightboxImgRef?.nativeElement || null);
    if (ok) {
      clearTimeout(this.lbCopyTimer);
      this.isLightboxImageCopied = true;
      this.cdr.markForCheck();
      this.lbCopyTimer = setTimeout(() => {
        this.isLightboxImageCopied = false;
        this.cdr.markForCheck();
      }, 1600);
    }
  }

  private async copyImageWithToast(src: string, imgEl: HTMLImageElement | null): Promise<boolean> {
    const ok = await copyImageToNativeClipboard(src, imgEl);
    this.showToast(this.i18n.t(ok ? 'common.lightbox.copiedImage' : 'common.lightbox.copyImageFailed'));
    return ok;
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.zone.run(() => {
      this.toastText = text;
      this.cdr.markForCheck();
    });
    this.toastTimer = setTimeout(() => {
      this.zone.run(() => {
        this.toastText = null;
        this.cdr.markForCheck();
      });
    }, 1600);
  }

  stepLightboxImage(delta: 1 | -1, event?: Event, axis: 'x' | 'y' = 'x'): void {
    event?.stopPropagation();
    if (this.isLightboxClosing || this.lightboxImages.length <= 1) {
      return;
    }
    this.lightboxIndex = (this.lightboxIndex + delta + this.lightboxImages.length) % this.lightboxImages.length;
    this.loadLightboxSlide(this.lightboxIndex, delta, axis);
  }

  zoomLightboxByFactor(factor: number): void {
    if (this.isLightboxClosing) {
      return;
    }
    this.setLightboxScaleInternal(this.lightboxScale * factor, true);
    this.lightboxScalePercent = Math.round(this.lightboxScale * 100);
  }

  rotateLightbox(deltaDeg: 90 | -90): void {
    if (this.isLightboxClosing) {
      return;
    }
    const snappedBase = Math.round(this.lightboxRotation / 90) * 90;
    this.lightboxRotation = snappedBase + deltaDeg;
    this.applyLightboxTransform(true, 300);
  }

  resetLightboxZoom(event: MouseEvent): void {
    event.stopPropagation();
    if (performance.now() < this.openTransitionUntil || this.isLightboxClosing) {
      return;
    }
    this.lightboxScale = 1;
    this.lightboxScalePercent = 100;
    this.lightboxX = 0;
    this.lightboxY = 0;
    this.lightboxRotation = Math.round(this.lightboxRotation / 360) * 360;
    this.applyLightboxTransform(true, 260);
  }

  onLightboxMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || this.isLightboxClosing || !this.lightboxSrc) {
      return;
    }
    window.getSelection()?.removeAllRanges();
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX - this.lightboxX;
    const startY = event.clientY - this.lightboxY;
    this.isLightboxDragging = true;

    this.zone.runOutsideAngular(() => {
      const onMove = (ev: MouseEvent) => {
        this.lightboxX = ev.clientX - startX;
        this.lightboxY = ev.clientY - startY;
        this.applyLightboxTransform(false);
      };
      const onUp = () => {
        this.zone.run(() => {
          this.isLightboxDragging = false;
          this.cdr.markForCheck();
        });
        this.unbindLightboxDrag?.();
        this.unbindLightboxDrag = undefined;
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      this.unbindLightboxDrag = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
    });
  }
}
