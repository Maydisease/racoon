import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {Subscription} from 'rxjs';
import {I18nService} from '../../../share/i18n';
import {
  QuickFillContext,
  QuickFillGlassStyle,
  QuickFillItem,
  QuickFillMode,
  toVaultError,
  VaultApi,
} from '../vault.api';
import {GenieWarpRenderer, loadImageDataUrl} from './genie-warp';

const DEFAULT_GLASS: QuickFillGlassStyle = {
  material: 'popover',
  appearance: 'dark',
  tint_opacity: 80,
  border_opacity: 14,
  top_sheen: 8,
  grain_opacity: 4,
  corner_radius: 12,
  row_highlight: 9,
  animation: 'genie',
  anim_duration_ms: 320,
  warp_strength: 85,
};

interface ClosingEventPayload {
  close_seq: number;
  reason: string;
  animation: 'genie' | 'spring' | 'none';
  duration_ms: number;
  warp_strength: number;
  anchor_u: number;
  from_top: boolean;
}

interface ReplayEventPayload {
  animation?: 'genie' | 'spring' | 'none';
  duration_ms?: number;
  warp_strength?: number;
  anchor_u?: number;
  from_top?: boolean;
}

@Component({
  selector: 'vault-quick-fill-window',
  templateUrl: './quick-fill-window.component.html',
  styleUrls: ['./quick-fill-window.component.scss'],
})
export class VaultQuickFillWindowComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('listWrap') listWrap?: ElementRef<HTMLDivElement>;
  @ViewChild('cardRoot') cardRoot?: ElementRef<HTMLDivElement>;
  @ViewChild('genieCanvas') genieCanvas?: ElementRef<HTMLCanvasElement>;

  context: QuickFillContext | null = null;
  glass: QuickFillGlassStyle = {...DEFAULT_GLASS};
  query = '';
  showAll = false;
  activeIndex = 0;
  loading = true;
  busy = false;
  error = '';
  toast = '';

  masterPassword = '';
  unlocking = false;
  touchIdPrompting = false;

  warping = false;
  springAnim: '' | 'in' | 'out' = '';

  private genieRenderer?: GenieWarpRenderer;
  private animToken = 0;
  private lastAnimatedOpenSeq = -1;
  private springTimer: any = null;
  private unlistenOpened?: UnlistenFn;
  private unlistenClosing?: UnlistenFn;
  private unlistenReplay?: UnlistenFn;
  private unlistenGlass?: UnlistenFn;
  private unlistenLocked?: UnlistenFn;
  private unlistenUnlocked?: UnlistenFn;
  private localeSub?: Subscription;
  private resizeObs?: ResizeObserver;
  private lastResizedHeight = 0;
  private resizeRaf = 0;
  private toastTimer: any = null;
  private autoTouchIdAttemptedForOpen = false;

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  get isBrowserMode(): boolean {
    return this.context?.mode === 'browser' || this.context?.mode === 'preview';
  }

  get isPreviewMode(): boolean {
    return this.context?.mode === 'preview';
  }

  get glassCssVars(): Record<string, string> {
    const g = this.glass || DEFAULT_GLASS;
    const tint = Math.max(0, Math.min(95, g.tint_opacity ?? 80)) / 100;
    const tintTop = Math.max(0, tint - 0.05);
    const border = Math.max(0, Math.min(40, g.border_opacity ?? 14)) / 100;
    const topRim = Math.min(0.46, border * 1.15);
    const sheen = Math.max(0, Math.min(40, g.top_sheen ?? 8)) / 100;
    const grain = Math.max(0, Math.min(30, g.grain_opacity ?? 4)) / 100;
    const radius = Math.max(6, Math.min(22, g.corner_radius ?? 12));
    const rowHi = Math.max(0, Math.min(24, g.row_highlight ?? 9)) / 100;
    const anchorU = Math.max(0.08, Math.min(0.92, this.context?.anchor_u ?? 0.88));
    const fromTop = this.context?.from_top ?? true;
    const animMs = Math.max(140, Math.min(520, g.anim_duration_ms ?? 320));
    return {
      '--qf-tint-top': `rgba(var(--rc-qf-tint-top), ${tintTop.toFixed(3)})`,
      '--qf-tint-bot': `rgba(var(--rc-qf-tint-bottom), ${tint.toFixed(3)})`,
      '--qf-border': `rgba(255, 255, 255, ${border.toFixed(3)})`,
      '--qf-top-rim': `rgba(255, 255, 255, ${topRim.toFixed(3)})`,
      '--qf-sheen': `rgba(255, 255, 255, ${sheen.toFixed(3)})`,
      '--qf-grain': grain.toFixed(3),
      '--qf-radius': `${radius}px`,
      '--qf-row-active': `rgba(var(--rc-ink-rgb), ${rowHi.toFixed(3)})`,
      '--qf-origin-x': `${(anchorU * 100).toFixed(1)}%`,
      '--qf-origin-y': fromTop ? '0%' : '100%',
      '--qf-anim-ms': `${animMs}ms`,
    };
  }

  get isUnlocked(): boolean {
    return !!this.context?.status.unlocked;
  }

  get isInitialized(): boolean {
    return !!this.context?.status.initialized;
  }

  get canDirectFill(): boolean {
    return this.isBrowserMode || !!this.context?.accessibility_trusted;
  }

  get defaultFillMode(): QuickFillMode {
    if (this.context?.input_kind === 'totp') return 'totp';
    if (this.context?.input_kind === 'password') return 'password';
    return 'user_pass';
  }

  get targetLabel(): string {
    const t = this.context?.target;
    if (!t) return '';
    if (t.page_url) {
      try {
        const u = new URL(t.page_url);
        if (u.host) return this.isBrowserMode ? u.host : `${u.host} · ${t.app_name}`;
      } catch {
        // fallback below
      }
    }
    if (t.page_host) {
      return this.isBrowserMode || !t.app_name ? t.page_host : `${t.page_host} · ${t.app_name}`;
    }
    return t.app_name || '';
  }

  get matchedCount(): number {
    return (this.context?.items ?? []).filter((it) => it.match_score > 0).length;
  }

  get totalCount(): number {
    return this.context?.items?.length ?? 0;
  }

  get filteredItems(): QuickFillItem[] {
    const items = this.context?.items ?? [];
    const q = this.query.trim().toLowerCase();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const out: QuickFillItem[] = [];
      for (const item of items) {
        const hay = `${item.title} ${item.username} ${item.host} ${item.tags.join(' ')}`.toLowerCase();
        if (tokens.every((tok) => hay.includes(tok))) {
          out.push(item);
          if (out.length >= 60) break;
        }
      }
      return out;
    }
    if (this.isPreviewMode && !this.showAll) {
      return items.slice(0, 3);
    }
    // Browser popover defaults strictly to matched site entries; desktop Spotlight shows matched first or all.
    if (this.isBrowserMode && !this.showAll) {
      return items.filter((it) => it.match_score > 0).slice(0, 40);
    }
    return items.slice(0, 60);
  }

  get selectedItem(): QuickFillItem | null {
    const list = this.filteredItems;
    if (!list.length) return null;
    const idx = Math.max(0, Math.min(this.activeIndex, list.length - 1));
    return list[idx];
  }

  get willPromptTouchIdOnFill(): boolean {
    return !!(
      this.context?.require_touch_id_on_fill &&
      this.context?.status.touch_id_available
    );
  }

  async ngOnInit() {
    window.addEventListener('keydown', this.onKeyDown, true);
    this.localeSub = this.i18n.locale$.subscribe(() => {
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    });

    this.unlistenOpened = await listen('VAULT_QUICK_FILL_OPENED', () => {
      this.zone.run(() => {
        this.cancelRunningAnimation();
        this.autoTouchIdAttemptedForOpen = false;
        this.lastResizedHeight = 0;
        void this.refreshContext(true);
      });
    }).catch(() => undefined);

    this.unlistenClosing = await listen<ClosingEventPayload>('VAULT_QUICK_FILL_CLOSING', (ev) => {
      if (ev?.payload) {
        this.zone.run(() => void this.playCloseAnimation(ev.payload));
      }
    }).catch(() => undefined);

    this.unlistenReplay = await listen<ReplayEventPayload>('VAULT_QUICK_FILL_REPLAY_ANIM', (ev) => {
      this.zone.run(() => void this.playReplayAnimation(ev?.payload));
    }).catch(() => undefined);

    this.unlistenGlass = await listen<QuickFillGlassStyle>('VAULT_QUICK_FILL_GLASS_UPDATED', (ev) => {
      if (ev?.payload) {
        this.zone.run(() => {
          this.glass = {...DEFAULT_GLASS, ...ev.payload};
          this.cdr.markForCheck();
        });
      }
    }).catch(() => undefined);

    this.unlistenLocked = await listen('VAULT_LOCKED', () => {
      this.zone.run(() => {
        if (this.context) {
          this.context = {
            ...this.context,
            status: {...this.context.status, unlocked: false},
            items: [],
          };
        }
        this.masterPassword = '';
        this.cdr.markForCheck();
        this.scheduleWindowResize();
      });
    }).catch(() => undefined);

    this.unlistenUnlocked = await listen('VAULT_UNLOCKED', () => {
      this.zone.run(() => {
        if (!this.isUnlocked) {
          void this.refreshContext(false);
        }
      });
    }).catch(() => undefined);

    await this.refreshContext(true);
  }

  ngAfterViewInit() {
    this.ensureGenieRenderer();
    if (typeof ResizeObserver !== 'undefined' && this.cardRoot?.nativeElement) {
      this.resizeObs = new ResizeObserver(() => this.scheduleWindowResize());
      this.resizeObs.observe(this.cardRoot.nativeElement);
    }
    this.scheduleWindowResize();
  }

  ngOnDestroy() {
    clearTimeout(this.toastTimer);
    clearTimeout(this.springTimer);
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.genieRenderer?.destroy();
    this.resizeObs?.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.unlistenOpened?.();
    this.unlistenClosing?.();
    this.unlistenReplay?.();
    this.unlistenGlass?.();
    this.unlistenLocked?.();
    this.unlistenUnlocked?.();
    this.localeSub?.unsubscribe();
    this.masterPassword = '';
  }

  private ensureGenieRenderer(): GenieWarpRenderer | undefined {
    if (!this.genieRenderer && this.genieCanvas?.nativeElement) {
      this.genieRenderer = new GenieWarpRenderer(this.genieCanvas.nativeElement);
    }
    return this.genieRenderer;
  }

  private nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private cancelRunningAnimation() {
    this.animToken++;
    clearTimeout(this.springTimer);
    this.genieRenderer?.cancel();
    if (this.warping || this.springAnim) {
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
    }
  }

  private scheduleWindowResize() {
    if (this.warping || this.resizeRaf) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      if (this.warping) return;
      const el = this.cardRoot?.nativeElement;
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 40 && Math.abs(h - this.lastResizedHeight) >= 2) {
        this.lastResizedHeight = h;
        void VaultApi.quickFillResize(h).catch(() => {});
      }
    });
  }

  private async syncWindowHeightNow(): Promise<void> {
    await this.nextFrame();
    const el = this.cardRoot?.nativeElement;
    if (!el) return;
    const h = Math.ceil(el.getBoundingClientRect().height);
    if (h > 40) {
      this.lastResizedHeight = h;
      await VaultApi.quickFillResize(h).catch(() => {});
      await this.nextFrame();
    }
  }

  async refreshContext(resetQuery: boolean) {
    this.loading = true;
    this.error = '';
    if (resetQuery) {
      this.query = '';
      this.showAll = false;
      this.activeIndex = 0;
      this.masterPassword = '';
    }
    this.cdr.markForCheck();
    try {
      this.context = await VaultApi.quickFillGetContext();
      if (this.context?.glass) {
        this.glass = {...DEFAULT_GLASS, ...this.context.glass};
      }
    } catch (err) {
      this.error = toVaultError(err).message;
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }

    const openSeq = this.context?.open_seq ?? 0;
    const shouldAnimateOpen = resetQuery && openSeq !== this.lastAnimatedOpenSeq;

    if (shouldAnimateOpen) {
      this.lastAnimatedOpenSeq = openSeq;
      await this.syncWindowHeightNow();
      await this.playOpenAnimation();
    } else {
      this.scheduleWindowResize();
    }

    if (this.isUnlocked) {
      this.focusSearchSoon();
    } else if (
      resetQuery &&
      !this.autoTouchIdAttemptedForOpen &&
      this.context?.status.initialized &&
      this.context.status.touch_id_enabled &&
      this.context.status.touch_id_available
    ) {
      this.autoTouchIdAttemptedForOpen = true;
      setTimeout(() => void this.unlockWithTouchId(), 80);
    }
  }

  private async playOpenAnimation(): Promise<void> {
    const token = ++this.animToken;
    const anim = this.glass.animation ?? 'genie';
    const durationMs = Math.max(160, Math.min(520, this.glass.anim_duration_ms ?? 320));
    const warpStrength = Math.max(0.3, Math.min(1.0, (this.glass.warp_strength ?? 85) / 100));
    const anchorU = this.context?.anchor_u ?? 0.88;
    const fromTop = this.context?.from_top ?? true;

    const shouldActivate = !this.isPreviewMode;

    if (anim === 'none') {
      await VaultApi.quickFillSetWarpMode(false, 1.0, shouldActivate).catch(() => {});
      return;
    }

    if (anim === 'spring') {
      this.warping = false;
      this.springAnim = 'in';
      this.cdr.detectChanges();
      await VaultApi.quickFillSetWarpMode(false, 1.0, shouldActivate).catch(() => {});
      this.springTimer = setTimeout(() => {
        if (token === this.animToken) {
          this.springAnim = '';
          this.cdr.detectChanges();
        }
      }, durationMs + 30);
      return;
    }

    // True macOS Genie S-Curve Mesh Reveal
    const renderer = this.ensureGenieRenderer();
    const cardEl = this.cardRoot?.nativeElement;
    if (!renderer?.isReady || !cardEl) {
      await VaultApi.quickFillSetWarpMode(false, 1.0, shouldActivate).catch(() => {});
      return;
    }

    try {
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      const dataUrl = await VaultApi.quickFillCaptureSnapshot();
      if (token !== this.animToken) return;
      const img = await loadImageDataUrl(dataUrl);
      if (token !== this.animToken) return;

      const w = window.innerWidth || Math.ceil(cardEl.getBoundingClientRect().width) || 356;
      const h = window.innerHeight || Math.ceil(cardEl.getBoundingClientRect().height) || 228;
      renderer.uploadImage(img, w, h);

      const opts = {
        direction: 'open' as const,
        durationMs,
        anchorU,
        fromTop,
        warpStrength,
        tintOpacity: (this.glass.tint_opacity ?? 80) / 100,
      };
      // Paint initial pinched frame BEFORE making NSWindow visible -> zero 1-frame flash!
      renderer.drawFrame(1.0, opts);
      this.warping = true;
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      // Hide rectangular NSVisualEffectView & shadow, reveal transparent NSWindow at full alpha & activate key focus
      await VaultApi.quickFillSetWarpMode(true, 1.0, shouldActivate).catch(() => {});
      if (token !== this.animToken) return;

      const completed = await this.zone.runOutsideAngular(() => renderer.play(opts));
      if (!completed || token !== this.animToken) return;

      // Seamless 1:1 landing handoff back to crisp live macOS frosted glass & sharp DOM text
      this.warping = false;
      this.cdr.detectChanges();
      await this.nextFrame();
      await VaultApi.quickFillSetWarpMode(false, 1.0, shouldActivate).catch(() => {});
      if (this.isUnlocked) {
        this.focusSearchSoon();
      }
    } catch {
      if (token === this.animToken) {
        this.warping = false;
        this.cdr.detectChanges();
        await VaultApi.quickFillSetWarpMode(false, 1.0, shouldActivate).catch(() => {});
      }
    }
  }

  private async playCloseAnimation(payload: ClosingEventPayload): Promise<void> {
    const token = ++this.animToken;
    this.genieRenderer?.cancel();
    clearTimeout(this.springTimer);

    const anim = payload.animation ?? this.glass.animation ?? 'genie';
    const durationMs = Math.max(120, Math.min(380, payload.duration_ms || 220));
    const warpStrength = Math.max(0.3, Math.min(1.0, (payload.warp_strength ?? this.glass.warp_strength ?? 85) / 100));
    const anchorU = payload.anchor_u ?? this.context?.anchor_u ?? 0.88;
    const fromTop = payload.from_top ?? this.context?.from_top ?? true;

    const finish = async () => {
      if (token !== this.animToken) return;
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
      await VaultApi.quickFillFinishClose(payload.close_seq).catch(() => {});
    };

    if (anim === 'none') {
      await finish();
      return;
    }

    if (anim === 'spring') {
      this.warping = false;
      this.springAnim = 'out';
      this.cdr.detectChanges();
      await this.sleep(durationMs);
      await finish();
      return;
    }

    const renderer = this.ensureGenieRenderer();
    const cardEl = this.cardRoot?.nativeElement;
    if (!renderer?.isReady || !cardEl) {
      await finish();
      return;
    }

    try {
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      const dataUrl = await VaultApi.quickFillCaptureSnapshot();
      if (token !== this.animToken) return;
      const img = await loadImageDataUrl(dataUrl);
      if (token !== this.animToken) return;

      const w = window.innerWidth || Math.ceil(cardEl.getBoundingClientRect().width) || 356;
      const h = window.innerHeight || Math.ceil(cardEl.getBoundingClientRect().height) || 228;
      renderer.uploadImage(img, w, h);

      const opts = {
        direction: 'close' as const,
        durationMs,
        anchorU,
        fromTop,
        warpStrength,
        tintOpacity: (this.glass.tint_opacity ?? 80) / 100,
      };
      renderer.drawFrame(0.0, opts);
      this.warping = true;
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      await VaultApi.quickFillSetWarpMode(true, 1.0).catch(() => {});
      if (token !== this.animToken) return;

      await this.zone.runOutsideAngular(() => renderer.play(opts));
      await finish();
    } catch {
      await finish();
    }
  }

  private async playReplayAnimation(payload?: ReplayEventPayload): Promise<void> {
    const token = ++this.animToken;
    this.genieRenderer?.cancel();
    clearTimeout(this.springTimer);

    const anim = payload?.animation ?? this.glass.animation ?? 'genie';
    const durationMs = Math.max(160, Math.min(520, payload?.duration_ms ?? this.glass.anim_duration_ms ?? 320));
    const warpStrength = Math.max(0.3, Math.min(1.0, (payload?.warp_strength ?? this.glass.warp_strength ?? 85) / 100));
    const anchorU = payload?.anchor_u ?? this.context?.anchor_u ?? 0.88;
    const fromTop = payload?.from_top ?? this.context?.from_top ?? true;

    if (anim === 'none') {
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
      await VaultApi.quickFillSetWarpMode(false, 1.0).catch(() => {});
      return;
    }

    if (anim === 'spring') {
      this.warping = false;
      this.springAnim = 'out';
      this.cdr.detectChanges();
      await this.sleep(Math.round(durationMs * 0.65));
      if (token !== this.animToken) return;
      this.springAnim = 'in';
      this.cdr.detectChanges();
      await this.sleep(durationMs + 20);
      if (token === this.animToken) {
        this.springAnim = '';
        this.cdr.detectChanges();
      }
      return;
    }

    const renderer = this.ensureGenieRenderer();
    const cardEl = this.cardRoot?.nativeElement;
    if (!renderer?.isReady || !cardEl) return;

    try {
      this.warping = false;
      this.springAnim = '';
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      const dataUrl = await VaultApi.quickFillCaptureSnapshot();
      if (token !== this.animToken) return;
      const img = await loadImageDataUrl(dataUrl);
      if (token !== this.animToken) return;

      const w = window.innerWidth || Math.ceil(cardEl.getBoundingClientRect().width) || 356;
      const h = window.innerHeight || Math.ceil(cardEl.getBoundingClientRect().height) || 228;
      renderer.uploadImage(img, w, h);

      const closeOpts = {
        direction: 'close' as const,
        durationMs: Math.round(durationMs * 0.72),
        anchorU,
        fromTop,
        warpStrength,
        tintOpacity: (this.glass.tint_opacity ?? 80) / 100,
      };
      const openOpts = {
        direction: 'open' as const,
        durationMs,
        anchorU,
        fromTop,
        warpStrength,
        tintOpacity: (this.glass.tint_opacity ?? 80) / 100,
      };

      renderer.drawFrame(0.0, closeOpts);
      this.warping = true;
      this.cdr.detectChanges();
      await this.nextFrame();
      if (token !== this.animToken) return;

      await VaultApi.quickFillSetWarpMode(true, 1.0).catch(() => {});
      if (token !== this.animToken) return;

      const ok1 = await this.zone.runOutsideAngular(() => renderer.play(closeOpts));
      if (!ok1 || token !== this.animToken) return;

      await this.sleep(95);
      if (token !== this.animToken) return;

      const ok2 = await this.zone.runOutsideAngular(() => renderer.play(openOpts));
      if (!ok2 || token !== this.animToken) return;

      this.warping = false;
      this.cdr.detectChanges();
      await this.nextFrame();
      await VaultApi.quickFillSetWarpMode(false, 1.0).catch(() => {});
    } catch {
      if (token === this.animToken) {
        this.warping = false;
        this.cdr.detectChanges();
        await VaultApi.quickFillSetWarpMode(false, 1.0).catch(() => {});
      }
    }
  }

  private focusSearchSoon() {
    setTimeout(() => {
      if (this.warping) return;
      const el = this.searchInput?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
      this.scheduleWindowResize();
    }, 25);
  }

  onQueryChange(val: string) {
    this.query = val;
    this.activeIndex = 0;
    this.error = '';
    this.scheduleWindowResize();
  }

  toggleShowAll() {
    this.showAll = !this.showAll;
    this.activeIndex = 0;
    this.cdr.markForCheck();
    this.scheduleWindowResize();
  }

  async unlockWithTouchId() {
    if (this.touchIdPrompting || this.unlocking) return;
    this.touchIdPrompting = true;
    this.error = '';
    this.cdr.markForCheck();
    try {
      await VaultApi.unlockTouchId();
      await this.refreshContext(true);
    } catch (err) {
      const ve = toVaultError(err);
      if (ve.code !== 'touch_id_cancelled' && ve.code !== 'touch_id_fallback') {
        this.error = ve.message;
      }
    } finally {
      this.touchIdPrompting = false;
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    }
  }

  async unlockWithPassword() {
    if (this.unlocking || !this.masterPassword.trim()) return;
    this.unlocking = true;
    this.error = '';
    this.cdr.markForCheck();
    try {
      await VaultApi.unlock(this.masterPassword);
      this.masterPassword = '';
      await this.refreshContext(true);
    } catch (err) {
      this.error = toVaultError(err).message;
    } finally {
      this.unlocking = false;
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    }
  }

  async requestAccessibility() {
    try {
      const trusted = await VaultApi.quickFillRequestAccessibility();
      if (this.context) {
        this.context = {...this.context, accessibility_trusted: trusted};
      }
      if (!trusted) {
        this.showToast(this.i18n.t('vault.quickFill.toast.axEnable'));
      }
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    } catch (err) {
      this.error = toVaultError(err).message;
      this.cdr.markForCheck();
    }
  }

  async recheckAccessibility() {
    try {
      const trusted = await VaultApi.quickFillCheckAccessibility();
      if (this.context) {
        this.context = {...this.context, accessibility_trusted: trusted};
      }
      this.showToast(this.i18n.t(trusted ? 'vault.settings.toast.axReady' : 'vault.quickFill.toast.axNotDetected'));
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    } catch {
      // ignore
    }
  }

  async executeFill(item: QuickFillItem, mode: QuickFillMode) {
    if (this.busy) return;
    let actualMode: QuickFillMode = mode;
    if (mode === 'user_pass' && !item.username && item.has_password) {
      actualMode = 'password';
    } else if (mode === 'user_pass' && item.username && !item.has_password) {
      actualMode = 'username';
    }
    if (actualMode === 'totp' && !item.has_totp) {
      this.showToast(this.i18n.t('vault.quickFill.toast.noTotp'));
      return;
    }

    this.busy = true;
    this.error = '';
    this.cdr.markForCheck();
    try {
      await VaultApi.quickFillExecute(item.id, actualMode);
    } catch (err) {
      const ve = toVaultError(err);
      if (ve.code !== 'touch_id_cancelled') {
        this.error = ve.message;
      }
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    }
  }

  async copyFallback(item: QuickFillItem, field: 'username' | 'password' | 'totp', ev: MouseEvent) {
    ev.stopPropagation();
    try {
      await VaultApi.copy(item.id, field);
      const label = this.i18n.t(
        field === 'password'
          ? 'vault.field.password'
          : field === 'totp'
            ? 'vault.field.code'
            : 'vault.field.account',
      );
      this.showToast(this.i18n.t('vault.quickFill.toast.copied', {label}));
      setTimeout(() => void this.dismiss(true), 240);
    } catch (err) {
      this.error = toVaultError(err).message;
      this.cdr.markForCheck();
    }
  }

  async dismiss(restoreFocus = true) {
    this.masterPassword = '';
    try {
      await VaultApi.quickFillDismiss(restoreFocus);
    } catch {
      // ignore
    }
  }

  monogram(item: QuickFillItem): string {
    const src = (item.title || item.host || item.username || '?').trim();
    return src ? src[0].toUpperCase() : '?';
  }

  toneClass(item: QuickFillItem): string {
    let hash = 0;
    const s = item.host || item.title || item.id;
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) | 0;
    }
    const idx = Math.abs(hash) % 6;
    return `tone-${idx}`;
  }

  matchBadge(item: QuickFillItem): string {
    if (item.match_reason === 'exact') return this.i18n.t('vault.quickFill.badge.exact');
    if (item.match_reason === 'domain') return this.i18n.t('vault.quickFill.badge.domain');
    if (item.match_reason === 'title') return this.i18n.t('vault.quickFill.badge.title');
    if (item.match_reason === 'app') return this.i18n.t('vault.quickFill.badge.app');
    return '';
  }

  private scrollActiveIntoView() {
    requestAnimationFrame(() => {
      const wrap = this.listWrap?.nativeElement;
      if (!wrap) return;
      const activeEl = wrap.querySelector<HTMLElement>('.qf-row.is-active');
      activeEl?.scrollIntoView({block: 'nearest'});
    });
  }

  private showToast(msg: string) {
    clearTimeout(this.toastTimer);
    this.toast = msg;
    this.cdr.markForCheck();
    this.scheduleWindowResize();
    this.toastTimer = setTimeout(() => {
      this.toast = '';
      this.cdr.markForCheck();
      this.scheduleWindowResize();
    }, 2400);
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.zone.run(() => void this.dismiss(true));
      return;
    }

    if (!this.isUnlocked) {
      return;
    }

    const list = this.filteredItems;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length) {
        this.zone.run(() => {
          this.activeIndex = (this.activeIndex + 1) % list.length;
          this.cdr.markForCheck();
          this.scrollActiveIntoView();
        });
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length) {
        this.zone.run(() => {
          this.activeIndex = (this.activeIndex - 1 + list.length) % list.length;
          this.cdr.markForCheck();
          this.scrollActiveIntoView();
        });
      }
      return;
    }

    if (event.key === 'Enter') {
      const target = this.selectedItem;
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      let mode: QuickFillMode = this.defaultFillMode;
      if (event.shiftKey && event.metaKey) {
        mode = 'totp';
      } else if (event.metaKey) {
        mode = 'password';
      } else if (event.altKey) {
        mode = 'username';
      }
      this.zone.run(() => void this.executeFill(target, mode));
    }
  };
}
