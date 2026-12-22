import { NgZone } from '@angular/core';
import { i18nT } from '../../../share/i18n';

export interface NoteImageResizeCommit {
  rawSrc: string;
  width: number;
  height: number;
}

export interface NoteImageResizeControllerOptions {
  getHostElement: () => HTMLElement | null;
  zone: NgZone;
  onCommit: (payload: NoteImageResizeCommit) => void;
  onActiveChange?: (active: boolean) => void;
}

/**
 * 1:1 复刻阅读模式 `markdownToolDirective` 的图片尺寸精调交互控制器：
 * - 点击右上角「调整图片尺寸」按钮进入调整态：显示蓝色边界蒙版、左上角实时 W×H 像素浮标、右下角可拖拽句柄；
 * - 拖拽沿图片自然对角线单位向量 1:1 投影，rAF 60fps 平滑缩放，受正文列宽与最小/最大边界约束；
 * - 松手自动保存并退出；点击图片外部区域或按 Esc 退出（拖拽中按 Esc 自动还原）。
 */
export class NoteImageResizeController {
  private activeContainer: HTMLElement | null = null;
  private activeRawSrc = '';
  private sizeBadgeEl: HTMLElement | null = null;
  private overlayMaskEl: HTMLElement | null = null;
  private resizerEl: HTMLElement | null = null;

  private isDragging = false;
  private didResize = false;
  private hadPriorSizedClass = false;
  private priorInlineWidth = '';
  private priorInlineMaxWidth = '';
  private startX = 0;
  private startY = 0;
  private startWidth = 0;
  private startHeight = 0;
  private aspectRatio = 1;
  private minWidth = 140;
  private maxWidth = 960;
  private currentWidth = 0;
  private currentHeight = 0;

  private pendingClientX = 0;
  private pendingClientY = 0;
  private dragRafId = 0;

  constructor(private readonly opts: NoteImageResizeControllerOptions) {}

  public get isActive(): boolean {
    return this.activeContainer !== null;
  }

  public destroy(): void {
    this.exit(false);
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

    const columnEl = (container.closest('.ProseMirror') ||
      container.closest('.wysiwyg-editor-host') ||
      container.closest('.content-body')) as HTMLElement | null;
    const columnW = columnEl?.clientWidth
      ? Math.max(240, Math.floor(columnEl.clientWidth))
      : Math.max(startW, 880);
    const naturalCap = natW < 220 ? Math.max(260, Math.round(natW * 2.2)) : columnW;
    const maxW = Math.max(startW, Math.min(columnW, naturalCap));

    const minByHeight = Math.round(88 * ratio);
    const desiredMinW = Math.max(140, Math.min(260, minByHeight));
    const minW = Math.min(maxW, Math.min(Math.max(80, natW), desiredMinW));

    return { startW, startH, ratio, minW, maxW };
  }

  private updateSizeBadge(w: number, h: number, limitState: 'none' | 'min' | 'max' = 'none'): void {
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

  public enter(container: HTMLElement, rawSrc: string): void {
    if (this.activeContainer === container) {
      this.exit(false);
      return;
    }
    this.exit(false);

    const img = container.querySelector('img');
    const bounds = this.computeBounds(container, img);
    this.activeContainer = container;
    this.activeRawSrc = rawSrc || '';
    this.hadPriorSizedClass = container.classList.contains('is-sized');
    this.priorInlineWidth = container.style.width || '';
    this.priorInlineMaxWidth = container.style.maxWidth || '';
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
    mask.className = 'rc-pic-resize-mask';
    mask.setAttribute('aria-hidden', 'true');
    container.appendChild(mask);
    this.overlayMaskEl = mask;

    const badge = document.createElement('div');
    badge.className = 'rc-pic-size-badge';
    container.appendChild(badge);
    this.sizeBadgeEl = badge;
    this.updateSizeBadge(this.currentWidth, this.currentHeight, 'none');

    const resizer = document.createElement('div');
    resizer.className = 'rc-pic-resizer';
    resizer.title = i18nT('note.imgResize.dragTitle');
    resizer.innerHTML = this.createResizeHandleSvg();
    container.appendChild(resizer);
    this.resizerEl = resizer;

    this.opts.zone.runOutsideAngular(() => {
      resizer.addEventListener('mousedown', this.onResizerMouseDown);
      document.addEventListener('mousedown', this.onDocumentMouseDown, true);
      window.addEventListener('keydown', this.onWindowKeyDown, true);
    });

    this.opts.onActiveChange?.(true);
  }

  private onResizerMouseDown = (e: MouseEvent): void => {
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
    this.opts.getHostElement()?.classList.add('disable-user-select');
    document.body.style.cursor = 'nwse-resize';

    window.addEventListener('mousemove', this.onDragMouseMove, { passive: true });
    window.addEventListener('mouseup', this.onDragMouseUp, true);
    window.addEventListener('blur', this.onDragWindowBlur);
  };

  private onDragMouseMove = (e: MouseEvent): void => {
    if (!this.isDragging) {
      return;
    }
    this.pendingClientX = e.clientX;
    this.pendingClientY = e.clientY;
    if (!this.dragRafId) {
      this.dragRafId = requestAnimationFrame(this.flushDragFrame);
    }
  };

  private flushDragFrame = (): void => {
    this.dragRafId = 0;
    if (!this.isDragging || !this.activeContainer) {
      return;
    }

    const dx = this.pendingClientX - this.startX;
    const dy = this.pendingClientY - this.startY;
    const diag = Math.max(1, Math.hypot(this.startWidth, this.startHeight));
    const ux = this.startWidth / diag;
    const uy = this.startHeight / diag;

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
    }

    this.updateSizeBadge(this.currentWidth, this.currentHeight, limitState);
  };

  private onDragMouseUp = (e: MouseEvent): void => {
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
    this.exit(true);
  };

  private onDragWindowBlur = (): void => {
    if (this.isDragging) {
      this.exit(true);
    }
  };

  private onWindowKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.activeContainer) {
      e.preventDefault();
      e.stopPropagation();
      this.exit(false, true);
    }
  };

  private onDocumentMouseDown = (event: MouseEvent): void => {
    if (!this.activeContainer || this.isDragging) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    if (!this.activeContainer.contains(target)) {
      this.exit(false);
    }
  };

  public exit(commit: boolean, revertIfUncommitted = false): void {
    const wasActive = this.activeContainer !== null;

    if (this.dragRafId) {
      cancelAnimationFrame(this.dragRafId);
      this.dragRafId = 0;
    }

    window.removeEventListener('mousemove', this.onDragMouseMove);
    window.removeEventListener('mouseup', this.onDragMouseUp, true);
    window.removeEventListener('blur', this.onDragWindowBlur);
    window.removeEventListener('keydown', this.onWindowKeyDown, true);
    document.removeEventListener('mousedown', this.onDocumentMouseDown, true);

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
      if (!commit && revertIfUncommitted && this.didResize) {
        this.activeContainer.classList.toggle('is-sized', this.hadPriorSizedClass);
        this.activeContainer.style.width = this.priorInlineWidth;
        this.activeContainer.style.maxWidth = this.priorInlineMaxWidth;
      }
      this.activeContainer.classList.remove('resizable', 'is-dragging-size');
    }
    this.opts.getHostElement()?.classList.remove('disable-user-select');
    if (document.body.style.cursor === 'nwse-resize') {
      document.body.style.cursor = '';
    }

    const emitSrc = this.activeRawSrc;
    const emitW = this.currentWidth;
    const emitH = this.currentHeight;
    const shouldEmit = commit && this.didResize && !!emitSrc && emitW > 0 && emitH > 0;

    this.isDragging = false;
    this.didResize = false;
    this.activeContainer = null;
    this.activeRawSrc = '';

    if (wasActive) {
      this.opts.onActiveChange?.(false);
    }

    if (shouldEmit) {
      this.opts.zone.run(() => {
        this.opts.onCommit({ rawSrc: emitSrc, width: emitW, height: emitH });
      });
    }
  }
}
