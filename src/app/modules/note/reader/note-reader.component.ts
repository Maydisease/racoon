import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {NoteService} from '../note.service';
import {getTocTickAt, MarkdownTocItem, MarkdownTocList} from '../../../share/services/markdown.service';
import {MarkdownComponent, MarkdownReaderMeta, MarkdownSearchOverview} from '../content/markdown/markdown.component';
import {SearchMinimapComponent} from '../shared/search-minimap/search-minimap.component';
import {NoteReaderService, ReaderDocument} from './note-reader.service';
import {isEditableKeyboardEvent} from '../../../share/utils/keyboard.util';

const TOC_VIRTUAL_THRESHOLD = 120;
const TOC_ROW_HEIGHT = 31;
const TOC_OVERSCAN = 8;

@Component({
  selector: 'note-reader',
  templateUrl: './note-reader.component.html',
  styleUrls: ['./note-reader.component.scss'],
})
export class NoteReaderComponent implements OnInit, AfterViewInit, OnDestroy {

  @Input() isFullscreen = false;

  @ViewChild('overlayHostRef') overlayHostRef?: ElementRef<HTMLElement>;
  @ViewChild('previewContainerRef') previewContainerRef?: ElementRef<HTMLElement>;
  @ViewChild('progressTrackRef') progressTrackRef?: ElementRef<HTMLElement>;
  @ViewChild('progressBarRef') progressBarRef?: ElementRef<HTMLElement>;
  @ViewChild('progressTipRef') progressTipRef?: ElementRef<HTMLElement>;
  @ViewChild('tocRailTrackRef') tocRailTrackRef?: ElementRef<HTMLElement>;
  @ViewChild('tocRailFillRef') tocRailFillRef?: ElementRef<HTMLElement>;
  @ViewChild('tocRailDotRef') tocRailDotRef?: ElementRef<HTMLElement>;
  @ViewChild('tocListRef') tocListRef?: ElementRef<HTMLElement>;
  @ViewChild('searchMinimapRef') searchMinimapRef?: SearchMinimapComponent;
  @ViewChild('markdownCompRef') markdownCompRef?: MarkdownComponent;
  @ViewChild('readerSearchInputRef') readerSearchInputRef?: ElementRef<HTMLInputElement>;

  public docs: ReaderDocument[] = [];
  public activeDoc: ReaderDocument | null = null;
  public readerMeta: MarkdownReaderMeta | null = null;
  public isSaving = false;
  public returnLabelKey = 'note.reader.backApp';

  public tocItems: MarkdownTocList = [];
  public visibleTocTicks: MarkdownTocItem[] = [];
  public visibleTocPanelItems: MarkdownTocItem[] = [];
  public isTocVirtualized = false;
  public tocVirtualTotalHeight = 0;
  public tocVirtualOffsetY = 0;
  public activeTocId = 0;
  public activeTickIndex = 0;
  public isTocOpen = false;
  public isScrolledDown = false;
  public hasMoreBelow = false;
  public showReadingProgress = false;
  public readingPercent = 0;
  public readingPercentLabel = '0%';
  private tocVirtualStart = -1;
  private tocVirtualEnd = -1;
  private lastScrollRatio = 0;

  // 完全隔离的阅读器局部状态（绝不污染底层页面的 NoteService / SearchPanelService）
  public isDockAutoHidden = false;
  public isDockHovered = false;
  public isBottomEdgeRescueHovered = false;
  public isLightboxOpen = false;

  // 阅读器独立本文搜索状态
  public isSearchOpen = false;
  public isSearchPending = false;
  public searchKeyword = '';
  public searchTotal = 0;
  public searchCurrentIndex = 0;
  public searchOverview: MarkdownSearchOverview | null = null;
  public currentScrollRatio = 0;
  public currentViewportRatio = 0.08;

  private subs = new Subscription();
  private scrollRafId = 0;
  private scrollUiSettleTimer: any = null;
  private lastScrollUiSyncTs = 0;
  private lastScrollTop = 0;
  private scrollDirAccum = 0;
  private unbindPreviewScroll?: () => void;
  private unbindPointerMove?: () => void;
  private dockHoverTimer: any = null;
  private searchDebounceTimer: any = null;
  private searchFocusTimer: any = null;
  private isSearchComposing = false;
  private searchSeq = 0;
  private lastActiveDocKey = '';

  constructor(
    public noteService: NoteService,
    public readerService: NoteReaderService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {}

  get isDockHidden(): boolean {
    if (this.isLightboxOpen) {
      return true;
    }
    if (this.isSearchOpen || this.isDockHovered || this.isBottomEdgeRescueHovered) {
      return false;
    }
    return this.isDockAutoHidden;
  }

  ngOnInit(): void {
    this.returnLabelKey = this.readerService.getReturnLabelKey();

    this.subs.add(
      this.readerService.docs$.subscribe((docs) => {
        this.docs = docs;
        this.returnLabelKey = this.readerService.getReturnLabelKey();
        this.syncActiveDoc();
      }),
    );

    this.subs.add(
      this.readerService.activeId$.subscribe(() => {
        this.syncActiveDoc();
      }),
    );

    this.subs.add(
      this.readerService.saving$.subscribe((saving) => {
        this.isSaving = saving;
        this.rebuildReaderMeta();
        this.cdr.markForCheck();
      }),
    );

    this.subs.add(
      this.noteService.immersiveSettingChangeEvent.subscribe(() => {
        this.cdr.markForCheck();
      }),
    );
  }

  ngAfterViewInit(): void {
    const scroller = this.previewContainerRef?.nativeElement;
    const hostEl = this.overlayHostRef?.nativeElement;

    this.zone.runOutsideAngular(() => {
      if (scroller) {
        const findInnerVerticalScroller = (target: EventTarget | null, dy: number): HTMLElement | null => {
          let el = target instanceof HTMLElement ? target : null;
          while (el && el !== scroller) {
            if (el.scrollHeight > el.clientHeight + 2) {
              const ovY = getComputedStyle(el).overflowY;
              if (ovY === 'auto' || ovY === 'scroll' || ovY === 'overlay') {
                if ((dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) || (dy < 0 && el.scrollTop > 1)) {
                  return el;
                }
              }
            }
            el = el.parentElement;
          }
          return null;
        };
        let lastWheelSyncTop = -1;
        const onWheel = (event: WheelEvent) => {
          if (!this.markdownCompRef?.hasVirtualSections) {
            return;
          }
          if (event.ctrlKey || event.metaKey || event.deltaY === 0) {
            return;
          }
          if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
            return;
          }
          let dy = event.deltaY;
          if (event.deltaMode === 1) {
            dy *= 32;
          } else if (event.deltaMode === 2) {
            dy *= scroller.clientHeight || 600;
          }
          if (findInnerVerticalScroller(event.target, dy)) {
            return;
          }
          event.preventDefault();
          const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          const nextTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + dy));
          if (nextTop !== scroller.scrollTop) {
            scroller.scrollTop = nextTop;
            this.markdownCompRef.ensureSectionsForViewport(scroller);
            lastWheelSyncTop = scroller.scrollTop;
            if (!this.scrollRafId) {
              this.scrollRafId = requestAnimationFrame(() => {
                this.scrollRafId = 0;
                this.syncScrollMetrics(true);
              });
            }
          }
        };
        const onScroll = () => {
          if (lastWheelSyncTop >= 0 && Math.abs(scroller.scrollTop - lastWheelSyncTop) < 1) {
            lastWheelSyncTop = -1;
          } else {
            lastWheelSyncTop = -1;
            this.markdownCompRef?.ensureSectionsForViewport(scroller);
          }
          if (this.scrollRafId) {
            return;
          }
          this.scrollRafId = requestAnimationFrame(() => {
            this.scrollRafId = 0;
            this.syncScrollMetrics(true);
          });
        };
        scroller.addEventListener('wheel', onWheel, {passive: false});
        scroller.addEventListener('scroll', onScroll, {passive: true});
        this.unbindPreviewScroll = () => {
          scroller.removeEventListener('wheel', onWheel);
          scroller.removeEventListener('scroll', onScroll);
        };
        requestAnimationFrame(() => this.syncScrollMetrics());
      }

      if (hostEl) {
        const onMove = (event: MouseEvent) => {
          const winH = window.innerHeight;
          const nearBottom = event.clientY >= winH - 22;
          const farFromBottom = event.clientY < winH - 88;
          if (nearBottom && !this.isBottomEdgeRescueHovered) {
            this.zone.run(() => {
              this.isBottomEdgeRescueHovered = true;
              this.cdr.markForCheck();
            });
          } else if (this.isBottomEdgeRescueHovered && farFromBottom) {
            this.zone.run(() => {
              this.isBottomEdgeRescueHovered = false;
              this.cdr.markForCheck();
            });
          }
        };
        const onLeave = () => {
          if (this.isBottomEdgeRescueHovered) {
            this.zone.run(() => {
              this.isBottomEdgeRescueHovered = false;
              this.cdr.markForCheck();
            });
          }
        };
        hostEl.addEventListener('mousemove', onMove, {passive: true});
        hostEl.addEventListener('mouseleave', onLeave, {passive: true});
        this.unbindPointerMove = () => {
          hostEl.removeEventListener('mousemove', onMove);
          hostEl.removeEventListener('mouseleave', onLeave);
        };
      }
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.dockHoverTimer);
    clearTimeout(this.searchFocusTimer);
    this.cancelSearchDebounce();
    if (this.scrollRafId) {
      cancelAnimationFrame(this.scrollRafId);
      this.scrollRafId = 0;
    }
    clearTimeout(this.scrollUiSettleTimer);
    this.scrollUiSettleTimer = null;
    this.unbindPreviewScroll?.();
    this.unbindPointerMove?.();
    this.subs.unsubscribe();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.isLightboxOpen) {
      return;
    }

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (mod && !event.shiftKey && !event.altKey && (event.code === 'KeyF' || key === 'f')) {
      event.preventDefault();
      event.stopPropagation();
      this.openSearch();
      return;
    }

    if (mod && !event.shiftKey && !event.altKey && key === 's') {
      if (this.activeDoc) {
        event.preventDefault();
        event.stopPropagation();
        void this.saveCurrentToNote();
      }
      return;
    }

    if (event.key === 'Escape') {
      const hasPopup = !!document.querySelector('easy-dialog, context-menu, .cdk-overlay-pane, .img-lightbox-backdrop');
      if (hasPopup) {
        return;
      }
      if (this.markdownCompRef?.clearVirtualSelectAll()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (this.isSearchOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closeSearch();
        return;
      }
      if (!isEditableKeyboardEvent(event)) {
        event.preventDefault();
        event.stopPropagation();
        this.returnToApp();
      }
    }
  }

  private syncActiveDoc(): void {
    const doc = this.readerService.activeDoc;
    this.activeDoc = doc;
    this.rebuildReaderMeta();

    const nextKey = doc?.docKey ?? '';
    if (nextKey !== this.lastActiveDocKey) {
      this.lastActiveDocKey = nextKey;
      this.cancelSearchDebounce();
      this.isSearchPending = false;
      this.searchTotal = 0;
      this.searchCurrentIndex = 0;
      this.searchOverview = null;
      this.resetScrollPos();
      this.cdr.detectChanges();
      if (this.searchKeyword.trim()) {
        setTimeout(() => void this.runSearchNow(), 40);
      }
      this.zone.runOutsideAngular(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            this.readerService.hideTransitionMask(160);
          });
        });
      });
      return;
    }
    this.cdr.markForCheck();
    // 兜底：若重复打开同一未变更文档（docKey 未变），在微任务后确认未切换到新文档即立刻撤下遮罩，绝不等待 6s watchdog
    const unchangedKey = nextKey;
    Promise.resolve().then(() => {
      if (
        this.lastActiveDocKey === unchangedKey &&
        (this.readerService.activeDoc?.docKey ?? '') === unchangedKey
      ) {
        this.readerService.hideTransitionMask(0);
      }
    });
  }

  private rebuildReaderMeta(): void {
    if (!this.activeDoc) {
      this.readerMeta = null;
      return;
    }
    this.readerMeta = {
      docKey: this.activeDoc.docKey,
      fileName: this.activeDoc.fileName,
      path: this.activeDoc.path,
      dirPath: this.activeDoc.dirPath,
      sizeBytes: this.activeDoc.sizeBytes,
      modifiedMs: this.activeDoc.modifiedMs,
      isDiskFile: this.activeDoc.isDiskFile,
      saving: this.isSaving,
    };
  }

  private resetScrollPos(): void {
    this.lastScrollTop = 0;
    this.lastScrollRatio = 0;
    this.scrollDirAccum = 0;
    this.isScrolledDown = false;
    this.showReadingProgress = false;
    this.readingPercent = 0;
    this.readingPercentLabel = '0%';
    this.tocVirtualStart = -1;
    this.tocVirtualEnd = -1;
    this.tocVirtualOffsetY = 0;
    this.isDockAutoHidden = false;
    this.activeTocId = 0;
    this.activeTickIndex = 0;
    this.applyProgressVisuals(0, 0);
    if (this.tocListRef?.nativeElement) {
      this.tocListRef.nativeElement.scrollTop = 0;
    }
    if (this.previewContainerRef?.nativeElement) {
      this.previewContainerRef.nativeElement.scrollTop = 0;
      this.zone.runOutsideAngular(() => {
        requestAnimationFrame(() => this.syncScrollMetrics());
      });
    }
  }

  private applyProgressVisuals(ratio: number, scrollTop: number): void {
    const trackEl = this.progressTrackRef?.nativeElement;
    const barEl = this.progressBarRef?.nativeElement;
    const tipEl = this.progressTipRef?.nativeElement;
    const hasProgress = scrollTop > 6 && ratio > 0;

    if (barEl) {
      const trackW = trackEl?.clientWidth || window.innerWidth || 1280;
      // 清除 macOS 窗口左上角 ~10px 圆角遮挡：只要已向下滚动即保证至少 36px 可视起步条，超过 ~2.8% 后 100% 按真实比例映射
      const barPx = hasProgress ? Math.max(36, ratio * trackW) : 0;
      const visualRatio = trackW > 0 ? Math.min(1, barPx / trackW) : ratio;
      barEl.style.transform = `scaleX(${visualRatio.toFixed(4)})`;
      if (tipEl) {
        const tipX = Math.max(0, Math.min(trackW - 24, barPx - 24));
        tipEl.style.transform = `translate3d(${tipX.toFixed(1)}px, 0, 0)`;
        tipEl.style.opacity = hasProgress ? '1' : '0';
      }
    }

    const railTrack = this.tocRailTrackRef?.nativeElement;
    const railFill = this.tocRailFillRef?.nativeElement;
    const railDot = this.tocRailDotRef?.nativeElement;
    if (railFill) {
      const railRatio = hasProgress ? Math.max(0.015, ratio) : ratio;
      railFill.style.transform = `scaleY(${railRatio.toFixed(4)})`;
    }
    if (railDot && railTrack) {
      const railH = railTrack.clientHeight || 200;
      const dotY = Math.max(0, Math.min(railH - 6, ratio * (railH - 6)));
      railDot.style.transform = `translate3d(0, ${dotY.toFixed(1)}px, 0)`;
    }
  }

  private syncScrollMetrics(skipHydrate = false, forceUiSync = false): void {
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller) {
      return;
    }
    if (!skipHydrate) {
      this.markdownCompRef?.ensureSectionsForViewport(scroller);
    }
    const scrollTop = Math.max(0, scroller.scrollTop);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
    const viewportRatio = scroller.scrollHeight > 0 ? Math.min(1, scroller.clientHeight / scroller.scrollHeight) : 1;
    this.lastScrollRatio = ratio;
    this.currentScrollRatio = ratio;
    this.currentViewportRatio = viewportRatio;
    this.searchMinimapRef?.updateViewportMetrics(ratio, viewportRatio);

    this.applyProgressVisuals(ratio, scrollTop);

    const delta = scrollTop - this.lastScrollTop;
    this.lastScrollTop = scrollTop;

    const now = performance.now();
    if (!forceUiSync && (Math.abs(delta) > 90 || now - this.lastScrollUiSyncTs < 120)) {
      clearTimeout(this.scrollUiSettleTimer);
      this.scrollUiSettleTimer = setTimeout(() => {
        this.scrollUiSettleTimer = null;
        this.syncScrollMetrics(true, true);
      }, 130);
      return;
    }
    clearTimeout(this.scrollUiSettleTimer);
    this.scrollUiSettleTimer = null;
    this.lastScrollUiSyncTs = now;

    let nextAutoHide = this.isDockAutoHidden;
    if (scrollTop <= 48) {
      this.scrollDirAccum = 0;
      nextAutoHide = false;
    } else if (delta > 0) {
      this.scrollDirAccum = Math.max(0, this.scrollDirAccum) + delta;
      if (scrollTop > 88 && this.scrollDirAccum > 28) {
        nextAutoHide = true;
      }
    } else if (delta < 0) {
      this.scrollDirAccum = Math.min(0, this.scrollDirAccum) + delta;
      if (this.scrollDirAccum < -22) {
        nextAutoHide = false;
      }
    }

    const nextScrolledDown = scrollTop > 18;
    const nextHasMoreBelow = maxScroll > 24 && scrollTop < maxScroll - 24;
    const nextShowProgress = maxScroll > 60 && scrollTop > 6;
    const nextPercent = Math.round(ratio * 100);
    const nextPercentLabel = this.formatPercentLabel(ratio, scrollTop);
    const nextActiveTocId =
      this.tocItems.length >= 2 && this.markdownCompRef
        ? this.markdownCompRef.getActiveTocId(scroller)
        : 0;

    const stateChanged =
      nextAutoHide !== this.isDockAutoHidden ||
      nextScrolledDown !== this.isScrolledDown ||
      nextHasMoreBelow !== this.hasMoreBelow ||
      nextShowProgress !== this.showReadingProgress ||
      nextActiveTocId !== this.activeTocId ||
      nextPercentLabel !== this.readingPercentLabel;

    this.readingPercent = nextPercent;

    if (stateChanged) {
      this.zone.run(() => {
        this.isDockAutoHidden = nextAutoHide;
        this.isScrolledDown = nextScrolledDown;
        this.hasMoreBelow = nextHasMoreBelow;
        this.showReadingProgress = nextShowProgress;
        this.readingPercentLabel = nextPercentLabel;
        this.activeTocId = nextActiveTocId;
        this.syncActiveTickIndex();
        this.cdr.markForCheck();
      });
    }
  }

  private formatPercentLabel(ratio: number, scrollTop: number): string {
    if (scrollTop <= 0 || ratio <= 0) {
      return '0%';
    }
    if (ratio >= 0.9995) {
      return '100%';
    }
    const pct = ratio * 100;
    if (pct < 10 || this.tocItems.length > 500) {
      return `${Math.max(0.1, Math.round(pct * 10) / 10).toFixed(1)}%`;
    }
    return `${Math.round(pct)}%`;
  }

  public trackTocItem(_index: number, item: MarkdownTocItem): number {
    return item.id;
  }

  onTocChange(items: MarkdownTocList): void {
    this.tocItems = items;
    if (items.length <= 28) {
      this.visibleTocTicks = items.slice(0, items.length);
    } else {
      const sampled: MarkdownTocItem[] = [];
      const last = items.length - 1;
      for (let i = 0; i < 28; i++) {
        const tick = getTocTickAt(items, Math.round((i * last) / 27));
        if (tick) {
          sampled.push(tick);
        }
      }
      this.visibleTocTicks = sampled;
    }
    this.isTocVirtualized = items.length > TOC_VIRTUAL_THRESHOLD;
    this.tocVirtualTotalHeight = this.isTocVirtualized ? items.length * TOC_ROW_HEIGHT : 0;
    this.tocVirtualStart = -1;
    this.tocVirtualEnd = -1;
    this.tocVirtualOffsetY = 0;
    this.activeTocId = items.length > 0 ? 0 : 0;
    this.syncActiveTickIndex();
    if (!this.isTocVirtualized) {
      this.visibleTocPanelItems = items.slice(0, items.length);
    } else {
      this.updateTocVirtualSlice(0, true);
    }
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
  }

  private syncActiveTickIndex(): void {
    const total = this.tocItems.length;
    if (!total) {
      this.activeTickIndex = 0;
      return;
    }
    const clampedId = Math.min(Math.max(0, this.activeTocId), total - 1);
    if (total <= 28) {
      this.activeTickIndex = clampedId;
    } else {
      const tocRatio = total > 1 ? clampedId / (total - 1) : 0;
      const blendedRatio = this.lastScrollRatio > 0 ? this.lastScrollRatio : tocRatio;
      this.activeTickIndex = Math.min(27, Math.max(0, Math.round(blendedRatio * 27)));
    }
  }

  private updateTocVirtualSlice(scrollTop: number, force = false): void {
    const total = this.tocItems.length;
    if (!this.isTocVirtualized) {
      if (force || this.visibleTocPanelItems.length !== total) {
        this.visibleTocPanelItems = this.tocItems.slice(0, total);
      }
      return;
    }
    const listH = this.tocListRef?.nativeElement?.clientHeight || 390;
    const clampedTop = Math.max(0, Math.min(Math.max(0, this.tocVirtualTotalHeight - listH), scrollTop));
    const start = Math.max(0, Math.floor(clampedTop / TOC_ROW_HEIGHT) - TOC_OVERSCAN);
    const visibleCount = Math.ceil(listH / TOC_ROW_HEIGHT) + TOC_OVERSCAN * 2;
    const end = Math.min(total, start + visibleCount);
    if (!force && start === this.tocVirtualStart && end === this.tocVirtualEnd) {
      return;
    }
    this.tocVirtualStart = start;
    this.tocVirtualEnd = end;
    this.tocVirtualOffsetY = start * TOC_ROW_HEIGHT;
    this.visibleTocPanelItems = this.tocItems.slice(start, end);
  }

  onTocListScroll(): void {
    if (!this.isTocVirtualized) {
      return;
    }
    const listEl = this.tocListRef?.nativeElement;
    if (!listEl) {
      return;
    }
    this.updateTocVirtualSlice(listEl.scrollTop);
  }

  onTocEnter(): void {
    this.isTocOpen = true;
    this.syncActiveTickIndex();
    this.centerTocListOnActive();
  }

  private centerTocListOnActive(): void {
    const listEl = this.tocListRef?.nativeElement;
    if (this.isTocVirtualized) {
      const listH = listEl?.clientHeight || 390;
      const activeIdx = Math.min(Math.max(0, this.activeTocId), Math.max(0, this.tocItems.length - 1));
      const targetTop = Math.max(
        0,
        Math.min(
          Math.max(0, this.tocVirtualTotalHeight - listH),
          Math.round(activeIdx * TOC_ROW_HEIGHT - listH / 2 + TOC_ROW_HEIGHT / 2),
        ),
      );
      this.updateTocVirtualSlice(targetTop, true);
      this.cdr.detectChanges();
      if (listEl) {
        listEl.scrollTop = targetTop;
      }
      this.zone.runOutsideAngular(() => {
        requestAnimationFrame(() => {
          const el = this.tocListRef?.nativeElement;
          if (!el) return;
          const actualH = el.clientHeight || 390;
          const refinedTop = Math.max(
            0,
            Math.min(
              Math.max(0, this.tocVirtualTotalHeight - actualH),
              Math.round(activeIdx * TOC_ROW_HEIGHT - actualH / 2 + TOC_ROW_HEIGHT / 2),
            ),
          );
          if (Math.abs(el.scrollTop - refinedTop) > 2) {
            el.scrollTop = refinedTop;
            this.zone.run(() => {
              this.updateTocVirtualSlice(refinedTop);
              this.cdr.markForCheck();
            });
          }
        });
      });
      return;
    }

    this.cdr.detectChanges();
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        const el = this.tocListRef?.nativeElement;
        const activeBtn = el?.querySelector<HTMLElement>('.toc-item.active');
        if (el && activeBtn) {
          el.scrollTop = Math.max(0, activeBtn.offsetTop - el.clientHeight / 2 + activeBtn.offsetHeight / 2);
        }
      });
    });
  }

  jumpTocList(mode: 'top' | 'current' | 'bottom', event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const listEl = this.tocListRef?.nativeElement;
    if (!listEl || !this.tocItems.length) {
      return;
    }
    if (mode === 'current') {
      this.centerTocListOnActive();
      return;
    }
    const targetTop = mode === 'top' ? 0 : Math.max(0, this.tocVirtualTotalHeight - (listEl.clientHeight || 390));
    if (this.isTocVirtualized) {
      this.updateTocVirtualSlice(targetTop, true);
      this.cdr.detectChanges();
    }
    listEl.scrollTop = targetTop;
  }

  onTocLeave(): void {
    this.isTocOpen = false;
  }

  onDockEnter(): void {
    clearTimeout(this.dockHoverTimer);
    this.isDockHovered = true;
  }

  onDockLeave(): void {
    clearTimeout(this.dockHoverTimer);
    this.dockHoverTimer = setTimeout(() => {
      this.isDockHovered = false;
      this.cdr.markForCheck();
    }, 160);
  }

  onLightboxOpenChange(open: boolean): void {
    this.isLightboxOpen = open;
    this.cdr.markForCheck();
  }

  openSearch(): void {
    this.markdownCompRef?.clearVirtualSelectAll();
    this.isDockAutoHidden = false;
    this.isSearchOpen = true;
    this.cdr.detectChanges();
    clearTimeout(this.searchFocusTimer);
    this.searchFocusTimer = setTimeout(() => {
      this.searchFocusTimer = null;
      if (!this.isSearchOpen) {
        return;
      }
      const input = this.readerSearchInputRef?.nativeElement;
      if (input) {
        input.focus();
        input.select();
      }
    }, 10);
  }

  private cancelSearchDebounce(): void {
    if (this.searchDebounceTimer !== null) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = null;
    }
  }

  onSearchCompositionStart(): void {
    this.isSearchComposing = true;
  }

  onSearchCompositionEnd(event: CompositionEvent): void {
    this.isSearchComposing = false;
    const val = (event.target as HTMLInputElement)?.value ?? this.readerSearchInputRef?.nativeElement?.value ?? '';
    this.searchKeyword = val;
    this.cancelSearchDebounce();
    void this.runSearchNow();
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement)?.value ?? '';
    this.searchKeyword = val;
    if (this.isSearchComposing) {
      return;
    }
    this.cancelSearchDebounce();
    if (!val.trim()) {
      this.isSearchPending = false;
      void this.runSearchNow();
      return;
    }
    this.isSearchPending = true;
    this.searchDebounceTimer = setTimeout(() => {
      this.searchDebounceTimer = null;
      void this.runSearchNow();
    }, 55);
  }

  private async runSearchNow(): Promise<void> {
    if (!this.markdownCompRef) {
      this.isSearchPending = false;
      return;
    }
    const domVal = this.readerSearchInputRef?.nativeElement?.value;
    if (this.isSearchOpen && domVal !== undefined && domVal !== this.searchKeyword) {
      this.searchKeyword = domVal;
    }
    const seq = ++this.searchSeq;
    const res = await this.markdownCompRef.applyIsolatedSearch(this.searchKeyword);
    if (seq !== this.searchSeq) {
      return;
    }
    this.isSearchPending = false;
    this.searchTotal = res.total;
    this.searchCurrentIndex = res.currentIndex;
    this.syncScrollMetrics(true);
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
    this.cdr.markForCheck();
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.isComposing || this.isSearchComposing) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.searchDebounceTimer !== null || this.isSearchPending) {
        this.cancelSearchDebounce();
        void this.runSearchNow();
        return;
      }
      if (this.searchKeyword.trim() && this.searchTotal === 0) {
        void this.runSearchNow();
        return;
      }
      this.stepSearch(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeSearch();
    }
  }

  stepSearch(delta: 1 | -1): void {
    if (!this.markdownCompRef || !this.searchTotal) {
      return;
    }
    const res = this.markdownCompRef.stepIsolatedSearch(delta);
    this.searchTotal = res.total;
    this.searchCurrentIndex = res.currentIndex;
    this.syncScrollMetrics(true);
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
    this.readerSearchInputRef?.nativeElement?.focus();
    this.cdr.markForCheck();
  }

  clearOrCloseSearch(): void {
    this.cancelSearchDebounce();
    this.isSearchComposing = false;
    this.isSearchPending = false;
    const input = this.readerSearchInputRef?.nativeElement;
    const hasText = !!(this.searchKeyword || input?.value);
    if (hasText) {
      this.searchKeyword = '';
      this.searchTotal = 0;
      this.searchCurrentIndex = 0;
      this.searchOverview = null;
      if (input) {
        input.value = '';
        input.focus();
      }
      void this.runSearchNow();
      return;
    }
    this.closeSearch();
  }

  onSearchOverviewChange(overview: MarkdownSearchOverview | null): void {
    this.searchOverview = overview;
    if (overview) {
      this.searchTotal = overview.total;
      this.searchCurrentIndex = overview.currentIndex;
    } else if (!this.isSearchPending) {
      this.searchTotal = 0;
      this.searchCurrentIndex = 0;
    }
    this.cdr.markForCheck();
  }

  onMinimapJumpToMatch(globalIdx: number): void {
    if (!this.markdownCompRef) {
      return;
    }
    const res = this.markdownCompRef.jumpToSearchMatch(globalIdx);
    this.searchTotal = res.total;
    this.searchCurrentIndex = res.currentIndex;
    this.syncScrollMetrics(true);
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
    this.cdr.markForCheck();
  }

  onMinimapScrubToRatio(ratio: number): void {
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller) {
      return;
    }
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.round(Math.min(1, Math.max(0, ratio)) * maxScroll);
    this.syncScrollMetrics();
  }

  closeSearch(): void {
    clearTimeout(this.searchFocusTimer);
    this.searchFocusTimer = null;
    this.cancelSearchDebounce();
    this.isSearchComposing = false;
    this.isSearchPending = false;
    this.searchSeq++;
    this.searchKeyword = '';
    this.searchTotal = 0;
    this.searchCurrentIndex = 0;
    this.searchOverview = null;
    this.isSearchOpen = false;
    if (this.readerSearchInputRef?.nativeElement) {
      this.readerSearchInputRef.nativeElement.value = '';
      this.readerSearchInputRef.nativeElement.blur();
    }
    if (this.markdownCompRef) {
      void this.markdownCompRef.applyIsolatedSearch('');
    }
    this.cdr.markForCheck();
  }

  jumpToHeading(tocId: number): void {
    const scroller = this.previewContainerRef?.nativeElement;
    if (!scroller || !this.markdownCompRef) {
      return;
    }
    this.activeTocId = tocId;
    this.markdownCompRef.scrollToTocHeading(tocId, scroller);
    this.syncScrollMetrics();
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => this.syncScrollMetrics());
    });
  }

  selectDoc(id: string): void {
    this.readerService.selectDoc(id);
  }

  closeDoc(id: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.readerService.closeDoc(id);
  }

  returnToApp(): void {
    this.readerService.exitReader();
  }

  async saveCurrentToNote(): Promise<void> {
    await this.readerService.saveActiveToNote();
  }

  async reloadCurrent(): Promise<void> {
    await this.readerService.reloadActiveDoc();
  }

  async revealInFinder(): Promise<void> {
    await this.readerService.revealActiveDocInFinder();
  }

  async pickLocalFile(): Promise<void> {
    await this.readerService.openLocalFilePicker();
  }
}
