import {Directive, ElementRef, EventEmitter, HostListener, NgZone, OnDestroy, Output} from '@angular/core';
import {i18nT} from '../../../../share/i18n';

@Directive({selector: '[markdown-tool]'})
export class markdownToolDirective implements OnDestroy {

  @Output('imgResizeEvent') imgResizeEvent = new EventEmitter<{ width: number; height: number; id: string }>();

  private activeContainer: HTMLElement | null = null;
  private sizeBadgeEl: HTMLElement | null = null;
  private overlayMaskEl: HTMLElement | null = null;
  private resizerEl: HTMLElement | null = null;

  private isDragging = false;
  private didResize = false;
  private startX = 0;
  private startY = 0;
  private startWidth = 0;
  private startHeight = 0;
  private aspectRatio = 1;
  private minWidth = 140;
  private maxWidth = 960;
  private currentWidth = 0;
  private currentHeight = 0;
  private imageId: string | null = null;

  private pendingClientX = 0;
  private pendingClientY = 0;
  private dragRafId = 0;

  constructor(
    public el: ElementRef<HTMLElement>,
    private zone: NgZone,
  ) {
  }

  ngOnDestroy() {
    this.exitResizeMode(false);
  }

  private createResizeHandleSvg(): string {
    return (
      `<svg viewBox="0 0 20 20" aria-hidden="true">` +
      `<path d="M15.4 8.6v4.6a2.2 2.2 0 0 1-2.2 2.2H8.6" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" opacity="0.52"/>` +
      `<path d="M5.4 5.4 13.6 13.6M13.6 9.6v4h-4M9.4 5.4h-4v4" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>` +
      `</svg>`
    );
  }

  private computeBounds(container: HTMLElement, img: HTMLImageElement | null): {
    startW: number;
    startH: number;
    ratio: number;
    minW: number;
    maxW: number;
  } {
    const imgRect = (img || container).getBoundingClientRect();
    const startW = Math.max(40, Math.round(imgRect.width || container.clientWidth || 320));
    const startH = Math.max(40, Math.round(imgRect.height || container.clientHeight || 200));

    const natW = img && img.naturalWidth > 0 ? img.naturalWidth : startW;
    const natH = img && img.naturalHeight > 0 ? img.naturalHeight : startH;
    const ratio = natW / Math.max(1, natH);

    // 最大可拖拽尺寸：以文章正文可用列宽为硬上限，避免图片溢出或与实际渲染宽度脱节
    const contentBody = container.closest('.content-body') as HTMLElement | null;
    const columnW = contentBody?.clientWidth
      ? Math.max(240, Math.floor(contentBody.clientWidth))
      : Math.max(startW, 880);
    // 极小图标适度限制最大放大倍数，常规图片与高清截图可平滑拖满整个阅读列宽
    const naturalCap = natW < 220 ? Math.max(260, Math.round(natW * 2.2)) : columnW;
    const maxW = Math.max(startW, Math.min(columnW, naturalCap));

    // 最小可拖拽尺寸：兼顾宽高比（宽 >= 140px 且高 >= 88px，同时不大于极小原图本身）
    const minByHeight = Math.round(88 * ratio);
    const desiredMinW = Math.max(140, Math.min(260, minByHeight));
    const minW = Math.min(maxW, Math.min(Math.max(80, natW), desiredMinW));

    return {startW, startH, ratio, minW, maxW};
  }

  private updateSizeBadge(w: number, h: number, limitState: 'none' | 'min' | 'max' = 'none') {
    if (!this.sizeBadgeEl) {
      return;
    }
    const suffix = limitState === 'min'
      ? i18nT('note.imgResize.min')
      : limitState === 'max'
        ? i18nT('note.imgResize.max')
        : '';
    this.sizeBadgeEl.textContent = `${w} × ${h} px${suffix}`;
    this.sizeBadgeEl.classList.toggle('is-at-limit', limitState !== 'none');
  }

  public enterResizeMode(container: HTMLElement) {
    if (this.activeContainer === container) {
      this.exitResizeMode(false);
      return;
    }
    this.exitResizeMode(false);

    const img = container.querySelector('img');
    const bounds = this.computeBounds(container, img);
    this.activeContainer = container;
    this.imageId = container.id || null;
    this.startWidth = bounds.startW;
    this.startHeight = bounds.startH;
    this.aspectRatio = bounds.ratio;
    this.minWidth = bounds.minW;
    this.maxWidth = bounds.maxW;
    this.currentWidth = bounds.startW;
    this.currentHeight = bounds.startH;
    this.didResize = false;

    container.classList.add('resizable');

    const mask = document.createElement('div');
    mask.className = 'md-pic-resize-mask';
    mask.setAttribute('aria-hidden', 'true');
    container.appendChild(mask);
    this.overlayMaskEl = mask;

    const badge = document.createElement('div');
    badge.className = 'md-pic-size-badge';
    container.appendChild(badge);
    this.sizeBadgeEl = badge;
    this.updateSizeBadge(this.currentWidth, this.currentHeight, 'none');

    const resizer = document.createElement('div');
    resizer.className = 'resizer';
    resizer.title = i18nT('note.imgResize.dragTitle');
    resizer.innerHTML = this.createResizeHandleSvg();
    container.appendChild(resizer);
    this.resizerEl = resizer;

    this.zone.runOutsideAngular(() => {
      resizer.addEventListener('mousedown', this.onResizerMouseDown);
      window.addEventListener('keydown', this.onWindowKeyDown, true);
    });
  }

  private onResizerMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 || !this.activeContainer) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const img = this.activeContainer.querySelector('img');
    const bounds = this.computeBounds(this.activeContainer, img);
    this.startWidth = bounds.startW;
    this.startHeight = bounds.startH;
    this.aspectRatio = bounds.ratio;
    this.minWidth = bounds.minW;
    this.maxWidth = bounds.maxW;
    this.currentWidth = bounds.startW;
    this.currentHeight = bounds.startH;

    this.isDragging = true;
    this.didResize = false;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.pendingClientX = e.clientX;
    this.pendingClientY = e.clientY;

    this.activeContainer.classList.add('is-dragging-size');
    this.el.nativeElement?.classList.add('disable-user-select');
    document.body.style.cursor = 'nwse-resize';

    window.addEventListener('mousemove', this.onDragMouseMove, {passive: true});
    window.addEventListener('mouseup', this.onDragMouseUp, true);
    window.addEventListener('blur', this.onDragWindowBlur);
  };

  private onDragMouseMove = (e: MouseEvent) => {
    if (!this.isDragging) {
      return;
    }
    this.pendingClientX = e.clientX;
    this.pendingClientY = e.clientY;
    if (!this.dragRafId) {
      this.dragRafId = requestAnimationFrame(this.flushDragFrame);
    }
  };

  private flushDragFrame = () => {
    this.dragRafId = 0;
    if (!this.isDragging || !this.activeContainer) {
      return;
    }

    const dx = this.pendingClientX - this.startX;
    const dy = this.pendingClientY - this.startY;
    const diag = Math.max(1, Math.hypot(this.startWidth, this.startHeight));
    const ux = this.startWidth / diag;
    const uy = this.startHeight / diag;

    // 沿图片自然对角线单位向量投影：无论斜拖、纯横拖还是纯竖拖都 1:1 丝滑跟手不卡滞
    const projectedDiagDelta = dx * ux + dy * uy;
    const scale = (diag + projectedDiagDelta) / diag;
    const rawW = this.startWidth * scale;

    let limitState: 'none' | 'min' | 'max' = 'none';
    let clampedW = rawW;
    if (rawW <= this.minWidth) {
      clampedW = this.minWidth;
      limitState = 'min';
    } else if (rawW >= this.maxWidth) {
      clampedW = this.maxWidth;
      limitState = 'max';
    }

    const nextW = Math.round(clampedW);
    const nextH = Math.max(1, Math.round(nextW / Math.max(0.05, this.aspectRatio)));

    if (nextW !== this.currentWidth || nextH !== this.currentHeight) {
      this.didResize = true;
      this.currentWidth = nextW;
      this.currentHeight = nextH;
      this.activeContainer.classList.add('is-sized');
      this.activeContainer.style.width = `${nextW}px`;
      this.activeContainer.style.maxWidth = '100%';
      this.activeContainer.style.maxHeight = '';
    }

    this.updateSizeBadge(this.currentWidth, this.currentHeight, limitState);
  };

  private onDragMouseUp = (e: MouseEvent) => {
    if (!this.isDragging) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (this.dragRafId) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = 0;
      this.flushDragFrame();
    }
    // 鼠标抬起结束拖拽后自动保存并退出尺寸调整模式
    this.exitResizeMode(true);
  };

  private onDragWindowBlur = () => {
    if (this.isDragging) {
      this.exitResizeMode(true);
    }
  };

  private onWindowKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.activeContainer) {
      e.preventDefault();
      e.stopPropagation();
      this.exitResizeMode(false);
    }
  };

  public exitResizeMode(commit: boolean) {
    if (this.dragRafId) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = 0;
    }

    window.removeEventListener('mousemove', this.onDragMouseMove);
    window.removeEventListener('mouseup', this.onDragMouseUp, true);
    window.removeEventListener('blur', this.onDragWindowBlur);
    window.removeEventListener('keydown', this.onWindowKeyDown, true);

    if (this.resizerEl) {
      this.resizerEl.removeEventListener('mousedown', this.onResizerMouseDown);
      this.resizerEl.remove();
      this.resizerEl = null;
    }
    if (this.overlayMaskEl) {
      this.overlayMaskEl.remove();
      this.overlayMaskEl = null;
    }
    if (this.sizeBadgeEl) {
      this.sizeBadgeEl.remove();
      this.sizeBadgeEl = null;
    }

    if (this.activeContainer) {
      this.activeContainer.classList.remove('resizable', 'is-dragging-size');
    }
    this.el.nativeElement?.classList.remove('disable-user-select');
    if (document.body.style.cursor === 'nwse-resize') {
      document.body.style.cursor = '';
    }

    const emitId = this.imageId;
    const emitW = this.currentWidth;
    const emitH = this.currentHeight;
    const shouldEmit = commit && this.didResize && !!emitId && emitW > 0 && emitH > 0;

    this.isDragging = false;
    this.didResize = false;
    this.activeContainer = null;
    this.imageId = null;

    if (shouldEmit && emitId) {
      this.zone.run(() => {
        this.imgResizeEvent.emit({width: emitW, height: emitH, id: emitId});
      });
    }
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent) {
    if (!this.activeContainer || this.isDragging) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    // 点击调整尺寸模式图片外部区域时自动退出该模式
    if (!this.activeContainer.contains(target)) {
      this.exitResizeMode(false);
    }
  }

  @HostListener('click', ['$event'])
  onHostClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }

    const resizeBtn = target.closest('.md-pic-btn-resize') as HTMLElement | null;
    if (resizeBtn) {
      event.preventDefault();
      event.stopPropagation();
      const container = resizeBtn.closest('.md-pic-container') as HTMLElement | null;
      if (container) {
        this.enterResizeMode(container);
      }
      return;
    }

    // 单击图片其它区域不再进入调整尺寸模式；若点击的是灯箱按钮则同步退出当前尺寸调整态
    if (target.closest('.md-pic-btn-lightbox')) {
      this.exitResizeMode(false);
    }
  }
}
