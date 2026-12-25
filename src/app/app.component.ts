import {ThemeService} from './share/theme/theme.service';
import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {NavigationEnd, NavigationStart, Router} from "@angular/router";
import {appWindow} from "@tauri-apps/api/window";
import {invoke} from "@tauri-apps/api/tauri";
import {listen, UnlistenFn} from "@tauri-apps/api/event";
import {AppService, MODULE_BAR_STATUS} from "./app.service";
import {db} from "./share/services/db.service";
import {Subscription} from "rxjs";
import {environment} from "../environments/environment";
import {markStartup} from "./share/utils/startup-trace";
import {isEditableKeyboardEvent} from "./share/utils/keyboard.util";
import {MdReaderBatchResult, NoteReaderService} from "./modules/note/reader/note-reader.service";
import {VaultService} from "./modules/vault/vault.service";
import {CollabManagerService, NoteYjsMergeService} from "./share/services/collab";
import {
  CloudOnlineClient,
  CloudPresenceSnapshot,
  CloudSyncApi,
  CloudSyncProgressEvent,
  CloudSyncPublicStatus,
} from "./modules/setting/cloudSync/cloud-sync.api";
import {SpotlightWhiteboardTarget} from "./share/components/spotlight/spotlight.component";
import {AppUpdaterService} from "./modules/setting/updater/app-updater.service";
import {SidebarLayoutService} from "./share/services/sidebar-layout.service";
import {MainModuleId, ModuleNavOrderService} from "./share/services/module-nav-order.service";
import {RailActiveMotionController} from "./share/utils/rail-active-motion";
import {I18nService} from "./share/i18n";

const INTERACTIVE_TAGS = new Set([
  'BUTTON',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'A',
  'LABEL',
  'OPTION',
  'SUMMARY',
  'EASY-ICON',
  'EASY-BUTTON',
  'EASY-SELECT',
  'VAULT-SECRET-INPUT',
  'FILE-DROP',
  'SIDEBAR-RESIZE-HANDLE',
]);

const INTERACTIVE_ROLES = new Set([
  'button',
  'tab',
  'menuitem',
  'checkbox',
  'switch',
  'combobox',
  'option',
  'slider',
  'textbox',
  'link',
]);

const INTERACTIVE_CLASSES = [
  'item',
  'nav-item',
  'foot-icon',
  'tab',
  'action',
  'image-manage',
  'flag',
  'close',
  'clear',
  'tool',
  'import-dock',
  'search',
  'back',
  'add',
  'hide-btn',
  'lift',
  'glass-slider',
  'pill',
  'link',
  'resizer',
  'block',
  'react-flow__node',
  'react-flow__handle',
  'react-flow__controls',
  'ant-btn',
  'ant-select',
  'ant-dropdown-trigger',
  'wb-node',
  'wb-edge-group',
  'wb-edge-label',
  'wb-anchor',
  'wb-resize-handle',
  'wb-top-pill',
  'wb-top-right',
  'wb-search-pill',
  'wb-draw-bar',
  'wb-minimap',
  'wb-inspector',
  'wb-multi-bar',
  'wb-dock',
  'wb-board-item',
  'wb-gal-tb-pill-btn',
  'wb-view-switch',
  'wb-gal-search',
  'wb-cat-item',
  'wb-card',
  'presence-popover',
  'sidebar-expand-btn',
  'srh-line',
];

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  title = 'chrome_for_racoon';

  @ViewChild('editorContainer') editorContainer?: ElementRef;
  moduleNavItemsRef?: ElementRef<HTMLElement>;
  @ViewChild('moduleNavItems') set moduleNavItemsSetter(ref: ElementRef<HTMLElement> | undefined) {
    if (this.moduleNavItemsRef?.nativeElement === ref?.nativeElement) return;
    this.moduleNavItemsRef = ref;
    if (ref) {
      queueMicrotask(() => this.attachRailMotion());
    } else {
      this.railMotion.detach();
      this.railMotionReady = false;
    }
  }
  @ViewChild('navActiveCarrier') private navActiveCarrierRef?: ElementRef<HTMLElement>;
  @ViewChild('navActivePill') private navActivePillRef?: ElementRef<HTMLElement>;
  @ViewChild('navActiveRing') private navActiveRingRef?: ElementRef<HTMLElement>;
  @ViewChild('navActiveSheen') private navActiveSheenRef?: ElementRef<HTMLElement>;

  private readonly railMotion = new RailActiveMotionController();
  private railMotionReady = false;
  private routerNavSub?: Subscription;
  private themeRailSub?: Subscription;
  private themeRailRafId = 0;

  readonly navModules = this.moduleNavOrder.modules;
  navDragActive = false;
  navDragId: MainModuleId | null = null;
  navSettlingId: MainModuleId | null = null;
  private navDragCleanup: (() => void) | null = null;
  private navSettleTimer: any = null;
  private navClickSuppressCleanup: (() => void) | null = null;

  name = "";
  age = 5;

  list =[{name: "aaa", id: 333}]

  isFullscreen = false;
  isQuickStickyWindow =
    typeof window !== 'undefined' && window.location.hash.startsWith('#/quick-sticky');
  isQuickFillWindow =
    typeof window !== 'undefined' && window.location.hash.startsWith('#/vault-quick-fill');
  isStandaloneWindow = this.isQuickStickyWindow || this.isQuickFillWindow;
  appGateRequired = this.vault.desktopGate && !this.isStandaloneWindow;
  // 首次解锁前不挂载路由。之后锁定只隔离工作区，不让 Angular 销毁当前模块。
  workspaceMounted = false;
  private focusBeforeLock?: HTMLElement;
  @ViewChild('lockGate') set lockGate(ref: ElementRef<HTMLDialogElement> | undefined) {
    const gate = ref?.nativeElement;
    if (gate && !gate.open) gate.showModal();
    if (!gate && this.appUnlocked && this.focusBeforeLock) {
      const target = this.focusBeforeLock;
      this.focusBeforeLock = undefined;
      requestAnimationFrame(() => {
        if (this.appUnlocked && target.isConnected && document.activeElement === document.body) {
          target.focus({preventScroll: true});
        }
      });
    }
  }
  isMdDragOver = false;
  isReaderOverlayOpen = false;
  spotlightOpen = false;
  unlockSweepActive = false;
  unlockSweepOriginX = -0.02;
  unlockSweepOriginY = 0.5;
  unlockSweepSeq = 0;
  private unlockSweepTimer: any = null;
  private wasAppLocked = true;
  readerToast: { text: string; tone: 'success' | 'info' | 'error' } | null = null;
  private activeRoutedComponent: any = null;
  private pendingWhiteboardId: string | null = null;
  private pendingWhiteboardTimer: any = null;
  private dragEnterDepth = 0;
  private readerToastTimer: any = null;
  private unlistenResize?: UnlistenFn;
  private unlistenFocusChanged?: UnlistenFn;
  private unlistenOpenStickyBoard?: UnlistenFn;
  private unlistenReaderOpenFiles?: UnlistenFn;
  private unlistenReaderActivatePath?: UnlistenFn;
  private unlistenCloudStatus?: UnlistenFn;
  private unlistenCloudProgress?: UnlistenFn;
  private unlistenCloudPresence?: UnlistenFn;
  private unlistenCloudSignalPush?: UnlistenFn;
  private presenceCopyTimer: any = null;
  private readerToastSub?: Subscription;
  private readerOpenSub?: Subscription;
  private vaultUnlockSub?: Subscription;
  private vaultRevealSub?: Subscription;
  private sidebarLayoutSub?: Subscription;
  showSidebarExpand = false;
  sidebarCollapsePreview = false;
  private pendingToggleMaximize: { x: number; y: number } | null = null;

  isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  cloudStatus: CloudSyncPublicStatus | null = null;
  cloudSyncPct: number | null = null;
  onlineClients: CloudOnlineClient[] = [];
  presenceServerTime = 0;
  presencePopoverOpen = false;
  presenceLoading = false;
  togglingCloudMode = false;
  presenceError = '';
  presenceCopiedTip = '';
  expandedPresenceIds = new Set<string>();

  isPresenceExpanded(id: string): boolean {
    return this.expandedPresenceIds.has(id);
  }

  togglePresenceCard(id: string): void {
    if (this.expandedPresenceIds.has(id)) {
      this.expandedPresenceIds.delete(id);
    } else {
      this.expandedPresenceIds.add(id);
    }
    this.cdr.markForCheck();
  }

  formatPresenceSummary(c: CloudOnlineClient): string {
    const parts = [this.formatPresenceTime(c.last_seen)];
    if (c.ip && c.ip !== 'unknown') {
      parts.push(c.ip);
    }
    const city = (c.location || '').split(' · ').filter(Boolean).pop();
    if (city) {
      parts.push(city);
    }
    return parts.join(' · ');
  }

  get cloudDotState(): 'online' | 'syncing' | 'warn' | 'offline' {
    if (!this.isBrowserOnline) {
      return 'offline';
    }
    if (this.cloudStatus && !this.cloudStatus.enabled) {
      return 'offline';
    }
    if (this.cloudSyncPct !== null || this.cloudStatus?.sync_in_flight) {
      return 'syncing';
    }
    if (
      this.cloudStatus?.configured &&
      (this.cloudStatus.auto_sync_paused_kind === 'network_backoff' ||
        this.cloudStatus.auto_sync_paused_kind === 'cloud_gone' ||
        this.cloudStatus.auto_sync_paused_kind === 'auth_failed' ||
        this.cloudStatus.auto_sync_paused_kind === 'stop_loss' ||
        this.cloudStatus.auto_sync_paused_kind === 'safety_guard' ||
        (this.cloudStatus.consecutive_failures ?? 0) >= 2)
    ) {
      return 'warn';
    }
    return 'online';
  }

  get cloudDotLabel(): string {
    if (!this.isBrowserOnline) {
      return this.i18n.t('presence.dot.offline');
    }
    if (this.cloudStatus && !this.cloudStatus.enabled) {
      return this.i18n.t('presence.dot.localOnly');
    }
    if (this.cloudSyncPct !== null) {
      return this.i18n.t('presence.dot.syncingPct', {pct: this.cloudSyncPct});
    }
    if (this.cloudStatus?.sync_in_flight) {
      return this.i18n.t('presence.dot.syncing');
    }
    if (this.cloudStatus?.configured) {
      if (this.cloudStatus.auto_sync_paused_reason) {
        return this.i18n.t('presence.dot.paused', {reason: this.cloudStatus.auto_sync_paused_reason});
      }
      if ((this.cloudStatus.consecutive_failures ?? 0) >= 2) {
        return this.i18n.t('presence.dot.warn');
      }
      const cnt = this.onlineClients.length;
      const rev = this.cloudStatus.last_sync_rev || 0;
      const countPart = cnt > 0 ? this.i18n.t('presence.dot.onlineCount', {count: cnt}) : '';
      return rev > 0
        ? this.i18n.t('presence.dot.onlineRev', {countPart, rev})
        : this.i18n.t('presence.dot.online', {countPart});
    }
    return this.i18n.t('presence.dot.unconfigured');
  }

  refreshCloudStatus(): void {
    if (typeof window === 'undefined' || !(window as any).__TAURI_IPC__) {
      return;
    }
    CloudSyncApi.getStatus()
      .then((st) => {
        this.zone.run(() => {
          this.cloudStatus = st;
          if (!st.sync_in_flight) {
            this.cloudSyncPct = null;
          }
          this.cdr.markForCheck();
        });
      })
      .catch(() => {});
  }

  refreshPresence(): void {
    if (typeof window === 'undefined' || !(window as any).__TAURI_IPC__) {
      return;
    }
    if (this.cloudStatus && !this.cloudStatus.enabled) {
      this.presenceLoading = false;
      this.presenceError = '';
      this.onlineClients = [];
      this.cdr.markForCheck();
      return;
    }
    this.presenceLoading = true;
    this.presenceError = '';
    this.cdr.markForCheck();
    CloudSyncApi.getPresence()
      .then((snap) => {
        this.zone.run(() => {
          this.presenceLoading = false;
          this.onlineClients = snap.online_clients || [];
          this.presenceServerTime = snap.server_time || Date.now();
          this.cdr.markForCheck();
        });
      })
      .catch((err) => {
        this.zone.run(() => {
          this.presenceLoading = false;
          this.presenceError = typeof err === 'string' ? err : (err?.message || this.i18n.t('presence.fetchFailed'));
          this.cdr.markForCheck();
        });
      });
  }

  togglePresencePopover(event: MouseEvent): void {
    event.stopPropagation();
    this.presencePopoverOpen = !this.presencePopoverOpen;
    if (this.presencePopoverOpen) {
      this.refreshCloudStatus();
      this.refreshPresence();
    }
    this.cdr.markForCheck();
  }

  closePresencePopover(): void {
    if (!this.presencePopoverOpen) return;
    this.presencePopoverOpen = false;
    this.cdr.markForCheck();
  }

  toggleSpotlight(): void {
    if (!this.appUnlocked || this.isStandaloneWindow) return;
    if (!this.spotlightOpen && this.presencePopoverOpen) {
      this.presencePopoverOpen = false;
    }
    this.spotlightOpen = !this.spotlightOpen;
    this.cdr.markForCheck();
  }

  closeSpotlight(): void {
    if (!this.spotlightOpen) return;
    this.spotlightOpen = false;
    this.cdr.markForCheck();
  }

  onRouterActivate(component: any): void {
    this.workspaceMounted = true;
    this.activeRoutedComponent = component;
    this.clearMdDragOver();
    if (this.pendingWhiteboardId) {
      this.tryOpenPendingWhiteboard(0);
    }
  }

  onRouterDeactivate(component: any): void {
    this.clearMdDragOver();
    if (this.activeRoutedComponent === component) {
      this.activeRoutedComponent = null;
    }
  }

  openWhiteboardFromSpotlight(target: SpotlightWhiteboardTarget): void {
    clearTimeout(this.pendingWhiteboardTimer);
    this.pendingWhiteboardTimer = null;

    if (target.isQuickSticky) {
      this.pendingWhiteboardId = null;
      void this.router.navigate(['/whiteboard'], {
        queryParams: {open: 'quick_sticky', t: Date.now()},
      });
      return;
    }

    this.pendingWhiteboardId = target.id;
    void this.router
      .navigate(['/whiteboard'], {
        queryParams: {boardId: target.id, t: Date.now()},
      })
      .then(() => {
        this.tryOpenPendingWhiteboard(0);
      });
  }

  private tryOpenPendingWhiteboard(attempt: number): void {
    const boardId = this.pendingWhiteboardId;
    if (!boardId) return;
    const comp = this.activeRoutedComponent;
    if (comp && typeof comp.openBoard === 'function') {
      if (comp.loading || (comp.transitionPhase && comp.transitionPhase !== 'idle')) {
        if (attempt < 40) {
          clearTimeout(this.pendingWhiteboardTimer);
          this.pendingWhiteboardTimer = setTimeout(() => this.tryOpenPendingWhiteboard(attempt + 1), 40);
        } else {
          this.pendingWhiteboardId = null;
        }
        return;
      }
      this.pendingWhiteboardId = null;
      void comp.openBoard(boardId);
      return;
    }
    if (attempt < 40) {
      clearTimeout(this.pendingWhiteboardTimer);
      this.pendingWhiteboardTimer = setTimeout(() => this.tryOpenPendingWhiteboard(attempt + 1), 40);
    } else {
      this.pendingWhiteboardId = null;
    }
  }

  openCloudSettings(): void {
    this.presencePopoverOpen = false;
    void this.router.navigate(['/setting'], { queryParams: { tab: 'cloud_sync' } });
  }

  toggleCloudMode(): void {
    if (this.togglingCloudMode || !this.cloudStatus) return;
    this.togglingCloudMode = true;
    const next = !this.cloudStatus.enabled;
    this.cdr.markForCheck();
    CloudSyncApi.setCloudEnabled(next)
      .then((st) => {
        this.zone.run(() => {
          this.cloudStatus = st;
          this.togglingCloudMode = false;
          if (!st.enabled) {
            this.onlineClients = [];
            this.presenceError = '';
          } else if (st.configured) {
            this.refreshPresence();
          }
          this.cdr.markForCheck();
        });
      })
      .catch(() => {
        this.zone.run(() => {
          this.togglingCloudMode = false;
          this.cdr.markForCheck();
        });
      });
  }

  clientKindLabel(kind: string): string {
    if (kind === 'desktop') return this.i18n.t('presence.kind.desktop');
    if (kind === 'pwa') return 'PWA App';
    return this.i18n.t('presence.kind.browser');
  }

  formatClientNetwork(c: CloudOnlineClient): string {
    return [c.location, c.isp, c.colo ? this.i18n.t('presence.colo', {colo: c.colo}) : ''].filter(Boolean).join(' · ');
  }

  formatPresenceTime(ts: number): string {
    if (!ts) return this.i18n.t('presence.time.justNow');
    const ref = this.presenceServerTime || Date.now();
    const diff = Math.max(0, Math.floor((ref - ts) / 1000));
    if (diff < 15) return this.i18n.t('presence.time.activeNow');
    if (diff < 60) return this.i18n.t('presence.time.secondsAgo', {count: diff});
    return this.i18n.t('presence.time.minutesAgo', {count: Math.floor(diff / 60)});
  }

  copyPresenceText(val: string, label: string): void {
    if (!val) return;
    const done = () => {
      clearTimeout(this.presenceCopyTimer);
      this.presenceCopiedTip = this.i18n.t('presence.copiedItem', {label});
      this.cdr.markForCheck();
      this.presenceCopyTimer = setTimeout(() => {
        this.presenceCopiedTip = '';
        this.cdr.markForCheck();
      }, 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).then(done).catch(() => {
        this.fallbackDesktopCopy(val);
        done();
      });
    } else {
      this.fallbackDesktopCopy(val);
      done();
    }
  }

  private fallbackDesktopCopy(val: string): void {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
  }

  private readonly onWindowOnline = () => {
    this.zone.run(() => {
      this.isBrowserOnline = true;
      this.cdr.markForCheck();
    });
    this.refreshCloudStatus();
  };

  private readonly onWindowOffline = () => {
    this.zone.run(() => {
      this.isBrowserOnline = false;
      this.cdr.markForCheck();
    });
  };

  constructor(
    public readonly i18n: I18nService,
    public readonly theme: ThemeService,
    public router: Router,
    public appService: AppService,
    public vault: VaultService,
    public appUpdater: AppUpdaterService,
    public sidebarLayout: SidebarLayoutService,
    private moduleNavOrder: ModuleNavOrderService,
    private readerService: NoteReaderService,
    private noteYjsMerge: NoteYjsMergeService,
    private collabManager: CollabManagerService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  private ensureDesktopSyncSignalRoom(): void {
    if (typeof window === 'undefined' || !(window as any).__TAURI_IPC__) return;
    if (!this.appUnlocked) return;
    void this.collabManager.ensureSyncSignalRoom(() => {
      if (!this.cloudStatus?.enabled || this.cloudStatus?.sync_in_flight) return;
      void CloudSyncApi.syncNow().catch(() => {});
    });
  }

  get appUnlocked(): boolean {
    if (!this.appGateRequired) {
      return true;
    }
    return (
      !!this.vault.status &&
      this.vault.status.initialized &&
      !this.vault.pendingRecoveryKey &&
      this.vault.status.unlocked
    );
  }

  expandActiveSidebar(event: MouseEvent): void {
    event.stopPropagation();
    this.sidebarLayout.expand();
  }

  lockApp(): void {
    if (!this.appGateRequired) return;
    this.stopUnlockSweep();
    void this.vault.lock();
  }

  triggerUnlockSweep(delayMs = 0, originX = -0.02, originY = 0.5): void {
    if (this.unlockSweepTimer) {
      clearTimeout(this.unlockSweepTimer);
      this.unlockSweepTimer = null;
    }
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const launch = () => {
      this.unlockSweepTimer = null;
      if (!this.appUnlocked) return;
      this.unlockSweepOriginX = originX;
      this.unlockSweepOriginY = originY;
      this.unlockSweepSeq++;
      this.unlockSweepActive = true;
      this.cdr.markForCheck();
    };
    if (delayMs > 0) {
      this.unlockSweepTimer = setTimeout(launch, delayMs);
    } else {
      launch();
    }
  }

  onModuleNavPointerDown(event: PointerEvent, fromIndex: number): void {
    if (event.button !== 0 || this.navSettlingId) return;
    const container = this.moduleNavItemsRef?.nativeElement;
    const draggedEl = event.currentTarget as HTMLElement | null;
    const mod = this.navModules()[fromIndex];
    if (!container || !draggedEl || !mod) return;

    this.navDragCleanup?.();

    const items = Array.from(container.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node.classList.contains('item'),
    );
    if (items.length <= 1 || fromIndex >= items.length) return;

    const rects = items.map((el) => el.getBoundingClientRect());
    const pitch = rects.length >= 2 ? Math.max(40, Math.round(rects[1].top - rects[0].top)) : 48;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const minDy = -fromIndex * pitch - 10;
    const maxDy = (items.length - 1 - fromIndex) * pitch + 10;

    let dragging = false;
    let targetIndex = fromIndex;
    let lastDy = 0;
    let rafId = 0;
    let pendingDy = 0;

    const applySiblingShifts = (nextTarget: number) => {
      for (let idx = 0; idx < items.length; idx++) {
        if (idx === fromIndex) continue;
        let shift = 0;
        if (fromIndex < nextTarget && idx > fromIndex && idx <= nextTarget) {
          shift = -pitch;
        } else if (fromIndex > nextTarget && idx >= nextTarget && idx < fromIndex) {
          shift = pitch;
        }
        items[idx].style.transform = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
      }
    };

    const flushFrame = () => {
      rafId = 0;
      const clamped = Math.max(minDy, Math.min(maxDy, pendingDy));
      lastDy = clamped;
      draggedEl.style.transform = `translate3d(0, ${clamped}px, 0) scale(1.08)`;
      const computedTarget = Math.max(
        0,
        Math.min(items.length - 1, Math.round((fromIndex * pitch + clamped) / pitch)),
      );
      if (computedTarget !== targetIndex) {
        targetIndex = computedTarget;
        applySiblingShifts(targetIndex);
      }
    };

    const cleanupListeners = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onCancel);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      this.navDragCleanup = null;
    };

    const installOneShotClickSuppressor = () => {
      this.navClickSuppressCleanup?.();
      let timer: any = null;
      const onClickCapture = (clickEv: MouseEvent) => {
        clickEv.preventDefault();
        clickEv.stopImmediatePropagation();
        clickEv.stopPropagation();
        clear();
      };
      const clear = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        window.removeEventListener('click', onClickCapture, true);
        if (this.navClickSuppressCleanup === clear) {
          this.navClickSuppressCleanup = null;
        }
      };
      window.addEventListener('click', onClickCapture, true);
      timer = setTimeout(clear, 260);
      this.navClickSuppressCleanup = clear;
    };

    const finishDrag = (cancelled: boolean) => {
      cleanupListeners();
      try {
        if (draggedEl.hasPointerCapture?.(pointerId)) {
          draggedEl.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }

      if (!dragging) return;

      installOneShotClickSuppressor();

      const finalTarget = cancelled ? fromIndex : targetIndex;
      if (cancelled) {
        applySiblingShifts(fromIndex);
      }

      const settleDy = (finalTarget - fromIndex) * pitch;
      this.zone.run(() => {
        this.navDragId = null;
        this.navSettlingId = mod.id;
        this.cdr.markForCheck();
      });

      // Ensure transition starts cleanly from current lastDy to final slot
      draggedEl.style.transform = `translate3d(0, ${lastDy}px, 0) scale(1.06)`;
      void draggedEl.offsetHeight;
      draggedEl.style.transform = `translate3d(0, ${settleDy}px, 0) scale(1)`;

      clearTimeout(this.navSettleTimer);
      this.navSettleTimer = setTimeout(() => {
        this.navSettleTimer = null;
        for (const el of items) {
          el.style.transition = 'none';
          el.style.transform = '';
        }
        this.zone.run(() => {
          this.navDragActive = false;
          this.navDragId = null;
          this.navSettlingId = null;
          if (finalTarget !== fromIndex) {
            const res = this.moduleNavOrder.reorder(fromIndex, finalTarget);
            if (res.defaultChanged) {
              this.showAppToast(
                this.i18n.t('nav.defaultModuleSet', {label: this.i18n.t(res.defaultModule.labelKey)}),
                'success',
              );
            }
          }
          this.cdr.detectChanges();
        });
        this.railMotion.syncPosition(this.resolveMainModuleId(this.router.url), false);
        requestAnimationFrame(() => {
          for (const el of items) {
            el.style.transition = '';
          }
        });
      }, 175);
    };

    const onMove = (moveEv: PointerEvent) => {
      if (moveEv.pointerId !== pointerId) return;
      const dy = moveEv.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < 5) return;
        dragging = true;
        this.railMotion.cancelAll();
        try {
          draggedEl.setPointerCapture?.(pointerId);
        } catch {
          // ignore
        }
        this.zone.run(() => {
          this.navDragActive = true;
          this.navDragId = mod.id;
          this.cdr.markForCheck();
        });
      }
      moveEv.preventDefault();
      pendingDy = dy;
      if (!rafId) {
        rafId = requestAnimationFrame(flushFrame);
      }
    };

    const onUp = (upEv: PointerEvent) => {
      if (upEv.pointerId !== pointerId) return;
      finishDrag(false);
    };

    const onCancel = () => {
      finishDrag(true);
    };

    const onKeyDown = (keyEv: KeyboardEvent) => {
      if (keyEv.key === 'Escape' && dragging) {
        keyEv.preventDefault();
        keyEv.stopPropagation();
        finishDrag(true);
      }
    };

    this.navDragCleanup = () => {
      cleanupListeners();
      for (const el of items) {
        el.style.transform = '';
        el.style.transition = '';
      }
    };

    this.zone.runOutsideAngular(() => {
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onCancel);
    });
  }

  private showAppToast(text: string, tone: 'success' | 'info' | 'error' = 'info'): void {
    clearTimeout(this.readerToastTimer);
    this.readerToast = {text, tone};
    this.cdr.markForCheck();
    this.readerToastTimer = setTimeout(() => {
      this.readerToast = null;
      this.cdr.markForCheck();
    }, 2200);
  }

  onModuleNavClick(event: MouseEvent): void {
    const el = event.currentTarget as HTMLElement | null;
    if (!el || !el.classList.contains('active')) {
      return;
    }
    const modId = el.dataset['modId'] as MainModuleId | undefined;
    if (modId) {
      this.zone.runOutsideAngular(() => {
        this.railMotion.syncPosition(modId, true, true);
      });
    }
    const rect = el.getBoundingClientRect();
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const ox = (rect.left + rect.width * 0.5) / vw;
    const oy = (rect.top + rect.height * 0.5) / vh;
    this.triggerUnlockSweep(0, ox, oy);
  }

  private resolveMainModuleId(url: string): MainModuleId | null {
    const clean = (url || '').split('?')[0].split('#')[0];
    const seg = clean.replace(/^\/+/, '').split('/')[0];
    if (!seg) return null;
    const found = this.navModules().find((m) => m.route === seg);
    return found ? found.id : null;
  }

  private attachRailMotion(): void {
    const container = this.moduleNavItemsRef?.nativeElement;
    const carrier = this.navActiveCarrierRef?.nativeElement;
    const pill = this.navActivePillRef?.nativeElement;
    const ring = this.navActiveRingRef?.nativeElement;
    const sheen = this.navActiveSheenRef?.nativeElement;
    if (!container || !carrier || !pill || !ring || !sheen) return;
    this.zone.runOutsideAngular(() => {
      this.railMotion.attach({container, carrier, pill, ring, sheen});
      this.railMotionReady = true;
      this.railMotion.syncPosition(this.resolveMainModuleId(this.router.url), false);
    });
  }

  onUnlockSweepDone(): void {
    this.unlockSweepActive = false;
    this.cdr.markForCheck();
  }

  private stopUnlockSweep(): void {
    if (this.unlockSweepTimer) {
      clearTimeout(this.unlockSweepTimer);
      this.unlockSweepTimer = null;
    }
    if (this.unlockSweepActive) {
      this.unlockSweepActive = false;
      this.cdr.markForCheck();
    }
  }

  getNoteUnreadCount() {
    const startMs = performance.now();
    markStartup('fe.unread_count_start');
    db.createTable(async () => {
      const notes = await db.getAllNoteSummaries();
      this.appService.noteUnreadCount = notes.filter((note) => note.unread === 1).length;
      markStartup('fe.unread_count_done', {
        noteCount: notes.length,
        durationMs: Math.round((performance.now() - startMs) * 100) / 100,
      });
    })
  }

  get IS_PRODUCTION(){
    return environment.production
  }

  unreadEventSubscription: Subscription | undefined;

  ngOnInit() {
    this.zone.runOutsideAngular(() => {
      window.addEventListener('keydown', this.onCaptureKeyDown, true);
    });

    if (this.isQuickStickyWindow) {
      document.documentElement.classList.add('is-quick-sticky-window');
      document.body.classList.add('is-quick-sticky-window');
      return;
    }
    if (this.isQuickFillWindow) {
      document.documentElement.classList.add('is-quick-fill-window');
      document.body.classList.add('is-quick-fill-window');
      return;
    }
    markStartup('fe.app_ng_on_init');
    this.appUpdater.scheduleStartupSilentCheck();
    void this.noteYjsMerge.ensureStarted();
    this.showSidebarExpand = this.sidebarLayout.showExpandButton;
    this.sidebarCollapsePreview = this.sidebarLayout.isCollapsePreview;
    this.sidebarLayoutSub = new Subscription();
    this.sidebarLayoutSub.add(
      this.sidebarLayout.showExpandButton$.subscribe((visible) => {
        this.showSidebarExpand = visible;
        this.cdr.markForCheck();
      })
    );
    this.sidebarLayoutSub.add(
      this.sidebarLayout.collapsePreview$.subscribe((armed) => {
        this.sidebarCollapsePreview = armed;
        this.cdr.markForCheck();
      })
    );
    this.routerNavSub = this.router.events.subscribe((ev) => {
      if (!this.railMotionReady || this.navDragActive) return;
      if (ev instanceof NavigationStart) {
        this.zone.runOutsideAngular(() => {
          this.railMotion.syncPosition(this.resolveMainModuleId(ev.url), true);
        });
      } else if (ev instanceof NavigationEnd) {
        this.zone.runOutsideAngular(() => {
          this.railMotion.syncPosition(this.resolveMainModuleId(ev.urlAfterRedirects), true);
        });
      }
    });
    this.themeRailSub = this.theme.theme$.subscribe(() => {
      if (!this.railMotionReady) return;
      cancelAnimationFrame(this.themeRailRafId);
      this.zone.runOutsideAngular(() => {
        this.themeRailRafId = requestAnimationFrame(() => {
          this.themeRailRafId = 0;
          this.railMotion.syncPosition(this.resolveMainModuleId(this.router.url), false);
        });
      });
    });
    this.unreadEventSubscription = this.appService.unreadEvent.subscribe(() => {
      if (this.appUnlocked) {
        this.getNoteUnreadCount();
      }
    });
    if (this.appGateRequired) {
      this.vaultUnlockSub = this.vault.unlockedChange.subscribe((unlocked) => {
        if (unlocked) {
          const unlockedFromLocked = this.wasAppLocked;
          this.wasAppLocked = false;
          this.getNoteUnreadCount();
          this.refreshCloudStatus();
          this.refreshPresence();
          this.ensureDesktopSyncSignalRoom();
          if (unlockedFromLocked && !this.vault.unlocking) {
            this.triggerUnlockSweep(80);
          }
        } else {
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.closest('.window') && !active.closest('vault')) {
            this.focusBeforeLock = active;
            // 在进入变更检测前交出焦点，避免显示锁屏时同步触发编辑器失焦。
            active.blur();
          }
          this.wasAppLocked = true;
          this.stopUnlockSweep();
          this.appService.noteUnreadCount = 0;
          this.presencePopoverOpen = false;
          this.spotlightOpen = false;
          this.pendingWhiteboardId = null;
          clearTimeout(this.pendingWhiteboardTimer);
          this.collabManager.stopSyncSignalRoom();
        }
        this.cdr.markForCheck();
      });
      this.vaultRevealSub = this.vault.revealChange.subscribe((revealing) => {
        if (revealing) {
          // Lock frost begins dissolving at ~210ms; start the optical wave right as
          // the main interface emerges so the reveal feels continuous and effortless.
          this.triggerUnlockSweep(280);
        }
        this.cdr.markForCheck();
      });
      void this.vault.refreshStatus(false);
    } else {
      this.getNoteUnreadCount();
    }
    this.syncFullscreen();
    this.initWindowActivityTracking();
    appWindow.onResized(() => this.syncFullscreen()).then((unlisten) => {
      this.unlistenResize = unlisten;
    }).catch(() => {});

    listen<{previewAssetId?: string; previewName?: string} | null>('MAIN_OPEN_QUICK_STICKY_BOARD', (ev) => {
      if (!this.appUnlocked) return;
      const payload = ev?.payload;
      const queryParams: Record<string, any> = {open: 'quick_sticky', t: Date.now()};
      if (payload?.previewAssetId) {
        queryParams['previewAssetId'] = payload.previewAssetId;
        if (payload.previewName) {
          queryParams['previewName'] = payload.previewName;
        }
      }
      this.zone.run(() => {
        void this.router.navigate(['/whiteboard'], {queryParams});
      });
    }).then((unlisten) => {
      this.unlistenOpenStickyBoard = unlisten;
    }).catch(() => {});

    this.readerOpenSub = this.readerService.isOpen$.subscribe((open) => {
      this.zone.run(() => {
        this.isReaderOverlayOpen = open;
        this.cdr.markForCheck();
      });
    });

    this.readerToastSub = this.readerService.toast$.subscribe((toast) => {
      this.zone.run(() => {
        clearTimeout(this.readerToastTimer);
        this.readerToast = {text: toast.text, tone: toast.tone ?? 'info'};
        this.cdr.markForCheck();
        this.readerToastTimer = setTimeout(() => {
          this.readerToast = null;
          this.cdr.markForCheck();
        }, 2600);
      });
    });

    listen<{ path?: string }>('READER_ACTIVATE_PATH', (ev) => {
      const targetPath = ev?.payload?.path;
      if (!targetPath) {
        this.readerService.hideTransitionMask(0);
        return;
      }
      this.zone.run(() => {
        if (!this.readerService.activateDocByPath(targetPath)) {
          void this.readerService.openFromDiskPaths([targetPath]);
        }
      });
    }).then((unlisten) => {
      this.unlistenReaderActivatePath = unlisten;
    }).catch(() => {
    });

    listen<MdReaderBatchResult>('READER_OPEN_PAYLOADS', (ev) => {
      const batch = ev?.payload;
      if (batch) {
        this.zone.run(() => {
          this.readerService.openFromPayloads(batch.payloads || [], batch.errors || []);
        });
      }
    }).then((unlisten) => {
      this.unlistenReaderOpenFiles = unlisten;
      return invoke<MdReaderBatchResult>('md_reader_take_pending_payloads');
    }).then((pending) => {
      if (pending && (pending.payloads?.length || pending.errors?.length)) {
        this.zone.run(() => {
          this.readerService.openFromPayloads(pending.payloads || [], pending.errors || []);
        });
      } else {
        this.readerService.hideTransitionMask(0);
      }
    }).catch(() => {
      this.readerService.hideTransitionMask(0);
    });

    this.zone.runOutsideAngular(() => {
      window.addEventListener('pointerdown', this.onCapturePointerDown, true);
      window.addEventListener('mousedown', this.onCaptureMouseDown, true);
      window.addEventListener('mouseup', this.onCaptureMouseUp, true);
      window.addEventListener('drop', this.onCaptureDragClear, true);
      window.addEventListener('dragend', this.onCaptureDragClear, true);
      window.addEventListener('blur', this.onCaptureDragClear);
      window.addEventListener('online', this.onWindowOnline);
      window.addEventListener('offline', this.onWindowOffline);
    });

    if (typeof window !== 'undefined' && !!(window as any).__TAURI_IPC__) {
      this.refreshCloudStatus();
      this.refreshPresence();
      CloudSyncApi.onSyncStatusChanged((st: CloudSyncPublicStatus) => {
        this.zone.run(() => {
          this.cloudStatus = st;
          if (!st.sync_in_flight) {
            this.cloudSyncPct = null;
          }
          if (st.configured && st.enabled && this.appUnlocked) {
            this.ensureDesktopSyncSignalRoom();
          } else if (!st.enabled) {
            this.collabManager.stopSyncSignalRoom();
          }
          this.cdr.markForCheck();
        });
      }).then((unlisten) => {
        this.unlistenCloudStatus = unlisten;
      }).catch(() => {});

      listen<{ domains?: string[]; rev?: number }>('CLOUD_SYNC_SIGNAL_PUSH', (ev) => {
        const payload = ev?.payload;
        if (payload?.domains?.length) {
          this.collabManager.publishSyncSignal(payload.domains, Number(payload.rev || 0));
        }
      }).then((unlisten) => {
        this.unlistenCloudSignalPush = unlisten;
      }).catch(() => {});

      CloudSyncApi.onSyncProgress((ev: CloudSyncProgressEvent) => {
        this.zone.run(() => {
          this.cloudSyncPct = ev.state === 'running' ? Math.max(0, Math.min(100, Math.round(ev.pct || 0))) : null;
          this.cdr.markForCheck();
        });
      }).then((unlisten) => {
        this.unlistenCloudProgress = unlisten;
      }).catch(() => {});

      CloudSyncApi.onPresenceChanged((snap: CloudPresenceSnapshot) => {
        this.zone.run(() => {
          this.onlineClients = snap.online_clients || [];
          this.presenceServerTime = snap.server_time || Date.now();
          this.cdr.markForCheck();
        });
      }).then((unlisten) => {
        this.unlistenCloudPresence = unlisten;
      }).catch(() => {});
    }
  }

  ngOnDestroy() {
    this.stopUnlockSweep();
    this.railMotion.detach();
    cancelAnimationFrame(this.themeRailRafId);
    this.routerNavSub?.unsubscribe();
    this.themeRailSub?.unsubscribe();
    this.navDragCleanup?.();
    this.navClickSuppressCleanup?.();
    clearTimeout(this.navSettleTimer);
    clearTimeout(this.readerToastTimer);
    clearTimeout(this.presenceCopyTimer);
    clearTimeout(this.pendingWhiteboardTimer);
    this.unreadEventSubscription?.unsubscribe();
    this.readerOpenSub?.unsubscribe();
    this.readerToastSub?.unsubscribe();
    this.vaultUnlockSub?.unsubscribe();
    this.vaultRevealSub?.unsubscribe();
    this.sidebarLayoutSub?.unsubscribe();
    this.unlistenResize?.();
    this.unlistenFocusChanged?.();
    this.teardownWindowActivityTracking();
    this.unlistenOpenStickyBoard?.();
    this.unlistenReaderOpenFiles?.();
    this.unlistenReaderActivatePath?.();
    this.unlistenCloudStatus?.();
    this.unlistenCloudProgress?.();
    this.unlistenCloudPresence?.();
    this.unlistenCloudSignalPush?.();
    this.collabManager.stopSyncSignalRoom();
    window.removeEventListener('keydown', this.onCaptureKeyDown, true);
    window.removeEventListener('pointerdown', this.onCapturePointerDown, true);
    window.removeEventListener('mousedown', this.onCaptureMouseDown, true);
    window.removeEventListener('mouseup', this.onCaptureMouseUp, true);
    window.removeEventListener('drop', this.onCaptureDragClear, true);
    window.removeEventListener('dragend', this.onCaptureDragClear, true);
    window.removeEventListener('blur', this.onCaptureDragClear);
    window.removeEventListener('online', this.onWindowOnline);
    window.removeEventListener('offline', this.onWindowOffline);
  }

  private isWindowActive = true;
  private readonly onWindowActivated = () => this.applyWindowActivityState(true);
  private readonly onWindowDeactivated = () => this.applyWindowActivityState(false);
  private readonly onDocumentVisibilityChanged = () => {
    this.applyWindowActivityState(!document.hidden && document.hasFocus());
  };

  private initWindowActivityTracking(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.applyWindowActivityState(!document.hidden && document.hasFocus());
    this.zone.runOutsideAngular(() => {
      window.addEventListener('focus', this.onWindowActivated, {passive: true});
      window.addEventListener('blur', this.onWindowDeactivated, {passive: true});
      document.addEventListener('visibilitychange', this.onDocumentVisibilityChanged, {passive: true});
      appWindow
        .onFocusChanged(({payload: focused}) => {
          this.applyWindowActivityState(Boolean(focused) && !document.hidden);
        })
        .then((unlisten) => {
          this.unlistenFocusChanged = unlisten;
        })
        .catch(() => {});
    });
  }

  private teardownWindowActivityTracking(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    window.removeEventListener('focus', this.onWindowActivated);
    window.removeEventListener('blur', this.onWindowDeactivated);
    document.removeEventListener('visibilitychange', this.onDocumentVisibilityChanged);
    document.documentElement.classList.remove('rc-window-inactive');
  }

  private applyWindowActivityState(active: boolean): void {
    const next = Boolean(active) && (typeof document === 'undefined' || !document.hidden);
    if (next === this.isWindowActive) {
      document.documentElement.classList.toggle('rc-window-inactive', !next);
      return;
    }
    this.isWindowActive = next;
    document.documentElement.classList.toggle('rc-window-inactive', !next);
    window.dispatchEvent(new CustomEvent('racoon:window-active', {detail: {active: next}}));
  }

  /**
   * 桌面应用禁用 WebView 默认的浏览器历史后退/前进快捷键（尤其是 macOS WKWebView 下
   * 非编辑态按 Backspace 触发 goBack、Shift+Backspace 触发 goForward）。
   * 仅在非文本编辑态调用 preventDefault()，绝不阻止事件传播，确保各模块的删除快捷键正常工作。
   */
  private readonly onCaptureKeyDown = (event: KeyboardEvent) => {
    const key = event.key;
    if (!this.appUnlocked) {
      // 模块可能在 window 捕获阶段监听快捷键。保留密码框原生编辑和解锁键。
      if (key === 'Escape' || event.metaKey || event.ctrlKey || event.altKey) {
        event.stopImmediatePropagation();
      }
      return;
    }
    if (
      this.appUnlocked &&
      !this.isStandaloneWindow &&
      !event.isComposing &&
      !event.repeat &&
      !event.shiftKey &&
      !event.altKey &&
      (event.metaKey !== event.ctrlKey) &&
      (event.code === 'KeyK' || key.toLowerCase() === 'k')
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.zone.run(() => this.toggleSpotlight());
      return;
    }
    if (key === 'Escape' && this.spotlightOpen && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      this.zone.run(() => this.closeSpotlight());
      return;
    }
    if (key === 'Escape' && this.isMdDragOver) {
      this.zone.run(() => this.clearMdDragOver());
      return;
    }
    if (key === 'Escape' && this.presencePopoverOpen) {
      this.zone.run(() => this.closePresencePopover());
      return;
    }
    if (
      this.appGateRequired &&
      this.appUnlocked &&
      !event.isComposing &&
      !event.repeat &&
      event.shiftKey &&
      !event.altKey &&
      (event.metaKey !== event.ctrlKey) &&
      (event.code === 'KeyL' || key.toLowerCase() === 'l')
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.zone.run(() => this.lockApp());
      return;
    }
    if (key === 'BrowserBack' || key === 'BrowserForward') {
      event.preventDefault();
      return;
    }
    if (isEditableKeyboardEvent(event)) {
      return;
    }
    if (key === 'Backspace') {
      event.preventDefault();
      return;
    }
    if (event.altKey && !event.metaKey && !event.ctrlKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      event.preventDefault();
      return;
    }
    if (event.metaKey && !event.ctrlKey && !event.altKey && (key === '[' || key === ']')) {
      event.preventDefault();
    }
  };

  private syncFullscreen() {
    appWindow.isFullscreen().then((fullscreen) => {
      if (this.isFullscreen !== fullscreen) {
        this.zone.run(() => this.isFullscreen = fullscreen);
      }
    }).catch(() => {});
  }

  private shouldDragWindow(event: MouseEvent): boolean {
    if (this.isFullscreen || event.button !== 0 || event.defaultPrevented) {
      return false;
    }
    const rawPath = event.composedPath();
    const elements: Element[] = [];
    let dragRegion: Element | null = null;

    for (const node of rawPath) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (
        node.tagName === 'EASY-DIALOG' ||
        node.tagName === 'CONTEXT-MENU' ||
        node.tagName === 'APP-SPOTLIGHT' ||
        node.classList.contains('cdk-overlay-pane') ||
        node.classList.contains('cdk-overlay-backdrop')
      ) {
        return false;
      }
      if (node.classList.contains('img-lightbox-backdrop')) {
        return !!dragRegion;
      }
      if (!dragRegion && node.hasAttribute('data-tauri-drag-region')) {
        dragRegion = node;
      }
      elements.push(node);
    }

    const wbStage = elements.find((el) => el.classList.contains('wb-stage'));
    if (
      wbStage &&
      (wbStage.classList.contains('is-draw-mode') ||
        wbStage.classList.contains('is-eraser-mode') ||
        wbStage.classList.contains('is-pan-mode'))
    ) {
      return false;
    }

    const topStripHeight = wbStage ? 52 : 28;
    const inTopStrip = event.clientY >= 0 && event.clientY <= topStripHeight;
    if (!dragRegion && !inTopStrip) {
      return false;
    }

    for (const el of elements) {
      if (el === dragRegion || el === document.body || el === document.documentElement) {
        break;
      }
      if (INTERACTIVE_TAGS.has(el.tagName) || (el as HTMLElement).isContentEditable) {
        return false;
      }
      const role = el.getAttribute('role');
      if (role && INTERACTIVE_ROLES.has(role)) {
        return false;
      }
      for (const cls of INTERACTIVE_CLASSES) {
        if (el.classList.contains(cls)) {
          return false;
        }
      }
      if (
        el.tagName === 'SPAN' &&
        el.parentElement &&
        (el.parentElement.classList.contains('tabs') ||
          el.parentElement.parentElement?.classList.contains('tabs'))
      ) {
        return false;
      }
    }

    return true;
  }

  private readonly onCapturePointerDown = (event: PointerEvent) => {
    if (this.shouldDragWindow(event)) {
      event.stopPropagation();
    }
  };

  private readonly onCaptureMouseDown = (event: MouseEvent) => {
    if (!this.shouldDragWindow(event)) {
      this.pendingToggleMaximize = null;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.detail === 2) {
      this.pendingToggleMaximize = { x: event.clientX, y: event.clientY };
      return;
    }
    this.pendingToggleMaximize = null;
    if (event.detail === 1) {
      appWindow.startDragging().catch(() => {});
    }
  };

  private isTogglingMaximize = false;

  private readonly onCaptureMouseUp = (event: MouseEvent) => {
    const pending = this.pendingToggleMaximize;
    if (!pending) {
      return;
    }
    this.pendingToggleMaximize = null;
    if (event.button === 0 && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) <= 4) {
      void this.toggleMaximizeSmooth();
    }
  };

  private async toggleMaximizeSmooth() {
    if (this.isTogglingMaximize) {
      return;
    }
    this.isTogglingMaximize = true;
    try {
      const plan = await invoke<{
        needs_commit: boolean;
        target_width: number;
        target_height: number;
      }>('window_toggle_maximize_prepare_ctrl');

      if (!plan?.needs_commit) {
        return;
      }

      // 等待 WebContent 按目标尺寸完成布局并提交至少一帧新纹理，再瞬时展开 NSWindow（彻底消除黑边）
      await new Promise<void>((resolve) => {
        const deadline = performance.now() + 90;
        let matched = false;
        const step = () => {
          const sized =
            Math.abs(window.innerWidth - plan.target_width) <= 3 &&
            Math.abs(window.innerHeight - plan.target_height) <= 3;
          if (matched || performance.now() >= deadline) {
            resolve();
            return;
          }
          if (sized) {
            matched = true;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      await invoke('window_toggle_maximize_commit_ctrl');
    } catch {
      // 回退到默认切换，确保极端情况仍可放大/还原
      try {
        await invoke('window_toggle_maximize_commit_ctrl');
      } catch {
        const maximized = await appWindow.isMaximized();
        await (maximized ? appWindow.unmaximize() : appWindow.maximize());
      }
    } finally {
      this.isTogglingMaximize = false;
    }
  }

  ngAfterViewInit() {
    markStartup('fe.app_ng_after_view_init');
  }

  private readonly onCaptureDragClear = () => {
    if (this.isMdDragOver || this.dragEnterDepth > 0) {
      this.zone.run(() => this.clearMdDragOver());
    }
  };

  private clearMdDragOver(): void {
    this.dragEnterDepth = 0;
    if (this.isMdDragOver) {
      this.isMdDragOver = false;
      this.cdr.markForCheck();
    }
  }

  private canAcceptGlobalMarkdownDrop(): boolean {
    if (this.isReaderOverlayOpen) {
      return true;
    }
    return this.router.url.startsWith('/note');
  }

  private isPotentialMarkdownDrag(evt: DragEvent): boolean {
    // Only the Note module (or an already-open Markdown reader overlay) should show
    // the global Markdown reader drop overlay; never hijack Whiteboard, Transform,
    // Vault, Bookmark, Setting, or dedicated file-drop widgets.
    if (!this.canAcceptGlobalMarkdownDrop()) {
      return false;
    }
    const targetEl = evt.target instanceof Element ? evt.target : null;
    if (
      targetEl?.closest(
        '.wb-stage, file-drop, .easy-component-file-drop, [data-local-file-drop], image-panel-mange-component, easy-dialog, .img-lightbox-backdrop, note-conflict-merge',
      )
    ) {
      return false;
    }
    if (document.querySelector('easy-dialog, .img-lightbox-backdrop')) {
      return false;
    }
    const dt = evt.dataTransfer;
    if (!dt || !dt.types || !Array.from(dt.types).includes('Files')) {
      return false;
    }
    const items = dt.items;
    if (items && items.length > 0) {
      let hasNonImageFile = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'file' && !it.type.startsWith('image/')) {
          hasNonImageFile = true;
          break;
        }
      }
      if (!hasNonImageFile) {
        return false;
      }
    }
    return true;
  }

  onDragEnter(evt: DragEvent) {
    if (!this.isPotentialMarkdownDrag(evt)) {
      return;
    }
    evt.preventDefault();
    this.dragEnterDepth++;
    if (!this.isMdDragOver) {
      this.isMdDragOver = true;
      this.cdr.markForCheck();
    }
  }

  onDragOver(evt: DragEvent) {
    evt.preventDefault();
    if (this.isPotentialMarkdownDrag(evt)) {
      if (evt.dataTransfer) {
        evt.dataTransfer.dropEffect = 'copy';
      }
      if (!this.isMdDragOver) {
        this.isMdDragOver = true;
        this.cdr.markForCheck();
      }
    } else if (this.isMdDragOver) {
      this.clearMdDragOver();
    }
  }

  onDragLeave(evt: DragEvent) {
    if (this.dragEnterDepth > 0) {
      this.dragEnterDepth--;
    }
    const host = evt.currentTarget as Element | null;
    const related = evt.relatedTarget as Node | null;
    const leftHost = !related || (host ? !host.contains(related) : true);
    if (this.dragEnterDepth <= 0 || leftHost) {
      this.clearMdDragOver();
    }
  }

  onDrop(evt: DragEvent) {
    evt.preventDefault();
    this.clearMdDragOver();
    if (!this.canAcceptGlobalMarkdownDrop()) {
      return;
    }
    const files = evt.dataTransfer?.files;
    if (files && files.length > 0 && this.readerService.hasMarkdownFile(files)) {
      evt.stopPropagation();
      void this.readerService.openFromDroppedFiles(files);
    }
  }

  protected readonly MODULE_BAR_STATUS = MODULE_BAR_STATUS;
}
