import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  isDevMode,
} from '@angular/core';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {GlassParams} from '../../../share/components/liquidGlass/liquid-glass-renderer';
import {toVaultError} from "../vault.api";
import {VaultService} from "../vault.service";
import {MIN_MASTER_PASSWORD_LENGTH, StrengthProbe} from "../vault.util";
import {I18nService} from "../../../share/i18n";
import {distinctUntilChanged, map, Subscription} from 'rxjs';
import {appWindow} from '@tauri-apps/api/window';
import {ThemeService} from '../../../share/theme/theme.service';
import {StarTrails} from './star-trails';
import {Snowfall} from './snowfall';
import {PetalsScene} from './petals';
import {IllustratedScene} from './illustrated-scene';
import {warmProceduralStill} from '../../../share/theme/scenery/still-cache';

const ENABLE_AFTER_KEY = 'vault.enableTouchIdAfterUnlock';
const SLIDER_TRAVEL_PX = 198;

@Component({
  selector: 'vault-lock',
  providers: [LiquidGlassScene],
  templateUrl: 'lock.component.html',
  styleUrls: ['./lock.component.scss']
})
export class VaultLockComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild('sceneCanvas', {static: true}) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('lockPanel', {static: true}) private panelRef!: ElementRef<HTMLElement>;
  private scene?: StarTrails | Snowfall | PetalsScene | IllustratedScene;
  private sceneSubscription?: Subscription;
  private sceneResize?: ResizeObserver;
  private sceneFrame = 0;
  private sceneWidth = 0;
  private sceneHeight = 0;
  private context?: CanvasRenderingContext2D;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly motionChanged = () => {
    if (this.reducedMotion.matches && this.scene instanceof IllustratedScene && this.scene.procedural) {
      this.resizeScene();
    } else {
      this.syncScene();
    }
  };
  public windowMinimized = typeof document !== 'undefined' && document.hidden;
  private unlistenWindowResize?: () => void;

  readonly debugGlass = isDevMode();
  glassParams: GlassParams;
  public mode: 'touch' | 'password' | 'recover' = 'password';
  public password = '';
  public recoveryKey = '';
  public newPassword = '';
  public confirmPassword = '';
  public busy = false;
  public unlocked = false;
  public dissolving = false;
  public shaking = false;
  public dragging = false;
  public slideProgress = 0;
  public error = '';
  public retryIn = 0;
  public strength = new StrengthProbe();

  public enableTouchIdAfter = localStorage.getItem(ENABLE_AFTER_KEY) !== '0';

  private destroyed = false;
  private countdownTimer: any = null;
  private shakeTimer: any = null;
  private pendingTimers = new Set<any>();
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragMoved = false;

  private readonly keyDownHandler = (event: KeyboardEvent) => {
    if (
      this.destroyed ||
      this.mode !== 'touch' ||
      this.busy ||
      this.unlocked ||
      this.dissolving ||
      event.isComposing ||
      event.repeat ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.key !== 'Enter'
    ) {
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (active && active.tagName === 'BUTTON' && !active.classList.contains('glass-slider')) {
      return;
    }
    event.preventDefault();
    void this.unlockTouchId();
  };

  constructor(
    public vault: VaultService,
    private changes: ChangeDetectorRef,
    private zone: NgZone,
    readonly theme: ThemeService,
    private i18n: I18nService,
    glass: LiquidGlassScene,
  ) {
    glass.bindSurface('#1c1d20');
    glass.set({tint: 3, rim: 27, width: 8, angle: 326});
    glass.setRenderer('webgl');
    this.glassParams = glass.get();
  }

  get touchLabel(): string {
    return this.i18n.t('vault.lock.useTouchIdUnlock');
  }

  get canRecover(): boolean {
    return !this.busy
      && !this.unlocked
      && this.retryIn === 0
      && this.recoveryKey.trim().length > 0
      && this.newPassword.length >= MIN_MASTER_PASSWORD_LENGTH
      && this.newPassword === this.confirmPassword;
  }

  get recoverHint(): string {
    if (this.newPassword && this.newPassword.length < MIN_MASTER_PASSWORD_LENGTH) {
      return this.i18n.t('vault.lock.newPasswordMinLength', {min: MIN_MASTER_PASSWORD_LENGTH});
    }
    if (this.confirmPassword && this.newPassword !== this.confirmPassword) {
      return this.i18n.t('vault.lock.newPasswordMismatch');
    }
    return '';
  }

  get touchIdReady(): boolean {
    return !!this.vault.status?.touch_id_enabled && !!this.vault.status?.touch_id_available;
  }

  get touchIdOffer(): boolean {
    return !!this.vault.status?.touch_id_available && !this.vault.status?.touch_id_enabled;
  }

  get sliderOpen(): boolean {
    return this.slideProgress >= 0.99;
  }

  setEnableAfter(value: boolean) {
    this.enableTouchIdAfter = value;
    localStorage.setItem(ENABLE_AFTER_KEY, value ? '1' : '0');
  }

  private readonly windowFocusHandler = () => {
    this.refreshMinimizedState();
    if (this.destroyed || this.busy || this.unlocked || this.dissolving) {
      return;
    }
    void this.vault.refreshStatus(false).then(() => {
      if (!this.destroyed && this.mode === 'touch' && !this.touchIdReady) {
        this.switchMode('password');
        this.changes.markForCheck();
      }
    });
  };

  private readonly windowBlurHandler = () => {
    // Keep animating when losing focus (e.g. macOS Keychain / Touch ID dialog or side-by-side apps);
    // only pause if the window was actually minimized.
    this.refreshMinimizedState();
  };

  private readonly visibilityHandler = () => {
    this.refreshMinimizedState();
  };

  ngOnInit() {
    if (this.theme.active.chrome.lockScene === 'procedural') {
      warmProceduralStill(this.theme.active.id);
    }
    this.mode = this.touchIdReady ? 'touch' : 'password';
    this.startCountdown(this.vault.status?.retry_after_secs ?? 0);
    window.addEventListener('keydown', this.keyDownHandler, true);
    window.addEventListener('focus', this.windowFocusHandler);
    window.addEventListener('blur', this.windowBlurHandler);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    if (typeof (window as any).__TAURI_IPC__ === 'function') {
      this.zone.runOutsideAngular(() => {
        appWindow
          .onResized(() => this.refreshMinimizedState())
          .then((unlisten) => {
            if (this.destroyed) unlisten();
            else this.unlistenWindowResize = unlisten;
          })
          .catch(() => {});
      });
    }
    this.refreshMinimizedState();
    // Self-heal: a newly mounted <vault-lock> must never sit idle over an already-unlocked session.
    if (this.vault.status?.unlocked && !this.unlocked) {
      queueMicrotask(() => {
        if (!this.destroyed && this.vault.status?.unlocked && !this.unlocked && !this.dissolving) {
          this.vault.finishUnlockReveal();
        }
      });
    }
  }

  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => {
      const canvas = this.canvasRef.nativeElement;
      this.sceneResize = new ResizeObserver(entries => {
        if (entries.some(entry => entry.target === canvas) ||
            (this.scene instanceof IllustratedScene && this.scene.procedural)) this.resizeScene();
      });
      this.sceneResize.observe(canvas);
      this.sceneResize.observe(this.panelRef.nativeElement);
      this.reducedMotion.addEventListener('change', this.motionChanged);
      this.sceneSubscription = this.theme.theme$.pipe(
        map(theme => ({
          id: theme.id,
          lockScene: theme.chrome.lockScene,
          lockMotion: theme.chrome.lockMotion,
          lockSceneTone: theme.chrome.lockSceneTone ?? 'petal',
          lockSceneColor: theme.chrome.lockSceneColor ?? '',
          lockForest: theme.chrome.lockForest,
          scheme: theme.scheme,
        })),
        distinctUntilChanged(
          (a, b) =>
            a.id === b.id &&
            a.lockScene === b.lockScene &&
            a.lockMotion === b.lockMotion &&
            a.lockSceneTone === b.lockSceneTone &&
            a.lockSceneColor === b.lockSceneColor &&
            a.lockForest === b.lockForest &&
            a.scheme === b.scheme,
        ),
      ).subscribe(({id, lockScene, lockMotion, lockSceneTone, lockSceneColor}) => {
        const inkRgb =
          lockSceneColor ||
          getComputedStyle(canvas).getPropertyValue('--rc-ink-rgb').trim() ||
          '243, 247, 255';
        if (lockScene === 'star-trails' && this.scene instanceof StarTrails) {
          this.scene.setInk(inkRgb);
          this.drawScene(0);
          return;
        }
        if (lockScene === 'petals' && this.scene instanceof PetalsScene) {
          this.scene.refreshPalette(lockSceneTone);
          this.drawScene(0);
          return;
        }
        this.stopScene();
        this.scene?.destroy();
        if ((lockScene === 'illustration' || lockScene === 'procedural') && lockMotion) {
          const isProcedural = lockScene === 'procedural';
          if (isProcedural) warmProceduralStill(id);
          this.scene = new IllustratedScene(canvas, lockMotion, `assets/themes/${id}/motion/`, isProcedural, isProcedural ? id : '');
        } else if (lockScene === 'snowfall') {
          this.scene = new Snowfall(canvas);
        } else if (lockScene === 'petals') {
          this.scene = new PetalsScene(canvas, lockSceneTone);
        } else {
          this.scene = new StarTrails(canvas, inkRgb);
        }
        this.resizeScene();
      });
    });
  }

  async forestReady(image: HTMLImageElement) {
    const scene = this.scene;
    if (!(scene instanceof Snowfall)) return;
    // WebKit occasionally returns entirely transparent pixels on the load
    // event. Only retry a blank sample and discard work if the theme changed.
    if (scene.setForest(image)) return;
    try {
      await image.decode();
      await new Promise(requestAnimationFrame);
    } catch {
      return;
    }
    if (this.scene === scene && !this.destroyed && image.isConnected) scene.setForest(image);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.stopScene();
    this.sceneSubscription?.unsubscribe();
    this.reducedMotion.removeEventListener('change', this.motionChanged);
    this.sceneResize?.disconnect();
    this.scene?.destroy();
    const canvas = this.canvasRef.nativeElement;
    canvas.width = canvas.height = 0;
    window.removeEventListener('keydown', this.keyDownHandler, true);
    window.removeEventListener('focus', this.windowFocusHandler);
    window.removeEventListener('blur', this.windowBlurHandler);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.unlistenWindowResize?.();
    this.unlistenWindowResize = undefined;
    clearInterval(this.countdownTimer);
    clearTimeout(this.shakeTimer);
    this.pendingTimers.forEach(timer => clearTimeout(timer));
    this.pendingTimers.clear();
    this.strength.cancel();
    if (this.vault.unlocking) {
      this.vault.finishUnlockReveal();
    }
  }

  switchMode(mode: 'touch' | 'password' | 'recover') {
    if (this.busy || this.unlocked || this.dissolving) {
      return;
    }
    this.mode = mode;
    this.slideProgress = 0;
    this.dragging = false;
    this.dragPointerId = null;
    this.error = '';
    this.password = '';
    this.recoveryKey = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.strength.update('');
  }

  setNewPassword(value: string) {
    this.newPassword = value;
    this.strength.update(value);
  }

  onSliderPointerDown(event: PointerEvent) {
    if (event.button !== 0 || this.busy || this.unlocked || this.dissolving) {
      return;
    }
    this.error = '';
    this.dragPointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.dragMoved = false;
    this.dragging = false;
    try {
      (event.currentTarget as HTMLElement)?.setPointerCapture(event.pointerId);
    } catch {
    }
  }

  onSliderPointerMove(event: PointerEvent) {
    // Pointer capture keeps the light attached to the track during a drag.
    const track = event.currentTarget as HTMLElement;
    const rect = track.getBoundingClientRect();
    track.style.setProperty('--light-x', (event.clientX - rect.left) + 'px');
    track.style.setProperty('--light-y', (event.clientY - rect.top) + 'px');

    if (this.dragPointerId !== event.pointerId || this.busy || this.unlocked || this.dissolving) {
      return;
    }
    const dx = event.clientX - this.dragStartX;
    if (!this.dragMoved && Math.abs(dx) < 5) {
      return;
    }
    this.dragMoved = true;
    this.dragging = true;
    this.slideProgress = Math.max(0, Math.min(1, dx / SLIDER_TRAVEL_PX));
  }

  onSliderPointerUp(event: PointerEvent) {
    if (this.dragPointerId !== event.pointerId) {
      return;
    }
    const wasDragged = this.dragMoved;
    const progress = this.slideProgress;
    this.dragPointerId = null;
    this.dragMoved = false;
    this.dragging = false;
    if (event.type === 'pointercancel') {
      this.slideProgress = 0;
      return;
    }
    if (!wasDragged || progress >= 0.4) {
      void this.unlockTouchId();
    } else {
      this.slideProgress = 0;
    }
  }

  onSliderSpace(event: Event) {
    event.preventDefault();
    void this.unlockTouchId();
  }

  async unlock() {
    if (this.busy || this.unlocked || this.dissolving || this.retryIn > 0 || !this.password) {
      return;
    }
    const secret = this.password;
    const enableTouchId = this.touchIdOffer && this.enableTouchIdAfter;
    this.password = '';
    await this.attempt(() => this.vault.unlock(secret, enableTouchId, true));
  }

  async unlockTouchId() {
    if (this.busy || this.unlocked || this.dissolving) {
      return;
    }
    this.busy = true;
    this.shaking = false;
    this.error = '';
    this.dragging = false;
    this.dragPointerId = null;
    this.slideProgress = 1;
    this.changes.detectChanges();

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      await this.wait(75);
      if (this.destroyed) {
        return;
      }
    }

    try {
      await this.vault.unlockTouchId(true);
      if (this.destroyed) {
        this.vault.finishUnlockReveal();
        return;
      }
      await this.playUnlockDissolve(reduced);
    } catch (err) {
      if (this.destroyed) {
        return;
      }
      const error = toVaultError(err);
      this.slideProgress = 0;
      this.busy = false;
      await this.vault.refreshStatus();
      if (this.destroyed) {
        return;
      }
      if (error.code === 'touch_id_fallback' || !this.touchIdReady) {
        this.switchMode('password');
      }
      if (error.code !== 'touch_id_cancelled' && error.code !== 'touch_id_fallback') {
        this.error = error.message;
        this.triggerShake();
      }
      this.startCountdown(error.retry_after_secs ?? 0);
    } finally {
      if (!this.unlocked && !this.dissolving) {
        this.busy = false;
      }
    }
  }

  async recover() {
    if (!this.canRecover) {
      return;
    }
    await this.attempt(() => this.vault.recover(this.recoveryKey, this.newPassword, true));
  }

  private async attempt(action: () => Promise<void>) {
    this.busy = true;
    this.shaking = false;
    this.error = '';
    try {
      await action();
      if (this.destroyed) {
        this.vault.finishUnlockReveal();
        return;
      }
      await this.playUnlockDissolve();
    } catch (err) {
      if (this.destroyed) {
        return;
      }
      const error = toVaultError(err);
      this.error = error.message;
      this.triggerShake();
      await this.vault.refreshStatus();
      if (!this.destroyed) {
        this.startCountdown(error.retry_after_secs ?? this.vault.status?.retry_after_secs ?? 0);
      }
    } finally {
      if (!this.unlocked && !this.dissolving) {
        this.busy = false;
      }
    }
  }

  private async playUnlockDissolve(reduced = matchMedia('(prefers-reduced-motion: reduce)').matches) {
    this.unlocked = true;
    this.stopScene();
    this.slideProgress = 1;
    this.changes.detectChanges();

    if (reduced) {
      this.dissolving = true;
      this.changes.detectChanges();
      await this.wait(130);
    } else {
      await this.wait(210);
      if (this.destroyed || !this.vault.status?.unlocked) {
        if (this.destroyed && this.vault.unlocking) {
          this.vault.finishUnlockReveal();
        }
        this.resetInterruptedUnlock();
        return;
      }
      this.dissolving = true;
      this.changes.detectChanges();
      await this.wait(540);
    }

    if (this.destroyed || !this.vault.status?.unlocked) {
      if (this.destroyed && this.vault.unlocking) {
        this.vault.finishUnlockReveal();
      }
      this.resetInterruptedUnlock();
      return;
    }
    this.vault.finishUnlockReveal();
  }

  private resetInterruptedUnlock() {
    if (!this.destroyed) {
      this.unlocked = false;
      this.dissolving = false;
      this.busy = false;
      this.slideProgress = 0;
      this.mode = this.touchIdReady ? 'touch' : 'password';
      this.syncScene();
    }
  }

  private setWindowMinimized(minimized: boolean) {
    if (this.windowMinimized === minimized) {
      return;
    }
    this.windowMinimized = minimized;
    this.changes.markForCheck();
    this.syncScene();
  }

  private refreshMinimizedState() {
    if (this.destroyed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.setWindowMinimized(true);
      return;
    }
    if (typeof (window as any).__TAURI_IPC__ === 'function') {
      appWindow
        .isMinimized()
        .then((minimized) => {
          if (!this.destroyed) {
            this.setWindowMinimized(minimized === true || document.hidden);
          }
        })
        .catch(() => {
          if (!this.destroyed) {
            this.setWindowMinimized(document.hidden);
          }
        });
    } else {
      this.setWindowMinimized(false);
    }
  }

  private uses2dScene(): boolean {
    return !(this.scene instanceof StarTrails) || this.scene.uses2dCanvas;
  }

  private resizeScene() {
    if (!this.scene || this.destroyed) return;
    const canvas = this.canvasRef.nativeElement;
    const width = this.sceneWidth = canvas.clientWidth;
    const height = this.sceneHeight = canvas.clientHeight;
    if (width && height && this.scene instanceof IllustratedScene && this.scene.procedural) {
      // Only sample on layout changes. Transient glass entry and shake
      // transforms should not move the camera or feed a layout read into rAF.
      const panel=this.panelRef.nativeElement;
      this.scene.setPanel(panel.offsetTop/height, (panel.offsetTop+panel.offsetHeight)/height,
        panel.offsetLeft/width, this.reducedMotion.matches);
    }
    if (this.uses2dScene()) {
      // Limit the animated 2D surface independently of Retina density. The controls stay native.
      const scale = this.scene.scale(width, height);
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      this.context = canvas.getContext('2d') ?? undefined;
      if (width && height) {
        this.context?.setTransform(w / width, 0, 0, h / height, 0, 0);
        this.drawScene(0);
      }
    } else {
      if (canvas.width !== 0) canvas.width = 0;
      if (canvas.height !== 0) canvas.height = 0;
      this.context = undefined;
      if (width && height) {
        this.drawScene(0);
      }
    }
    this.syncScene();
  }

  private drawScene(dt: number) {
    if (!this.scene) return;
    if (this.scene instanceof IllustratedScene && !this.scene.procedural && this.reducedMotion.matches) {
      this.context?.clearRect(0, 0, this.sceneWidth, this.sceneHeight);
      return;
    }
    if (this.scene instanceof StarTrails) {
      this.scene.draw(this.context, this.sceneWidth, this.sceneHeight, dt);
      return;
    }
    if (!this.context) return;
    this.scene.draw(this.context, this.sceneWidth, this.sceneHeight, dt);
  }

  private canDisplayScene(): boolean {
    if (this.scene instanceof IllustratedScene && this.scene.unavailable) return false;
    const surfaceReady = this.uses2dScene() ? !!this.context : true;
    return !!this.scene && surfaceReady && !!this.sceneWidth && !!this.sceneHeight && !this.windowMinimized &&
      !this.destroyed && !this.unlocked && !this.dissolving && !this.vault.status?.unlocked &&
      !document.hidden;
  }

  private shouldAnimate(): boolean {
    return !this.reducedMotion.matches && this.canDisplayScene();
  }

  private syncScene() {
    if (this.scene instanceof IllustratedScene && this.reducedMotion.matches) {
      this.stopScene();
      const scene = this.scene;
      if (!scene.procedural) {
        scene.showPoster();
        this.drawScene(0);
      } else if (this.canDisplayScene()) {
        // This scene has no image fallback. Keep the current frame when a
        // user enables reduced motion, or paint time zero on a cold launch.
        if (scene.ready) this.drawScene(0);
        else this.zone.runOutsideAngular(() => void scene.prepare(() => this.syncScene()));
      }
      return;
    }
    if (!this.scene || !this.shouldAnimate()) {
      this.stopScene();
      return;
    }
    if (this.sceneFrame) return;
    const scene = this.scene;
    this.zone.runOutsideAngular(() => {
      if (scene instanceof IllustratedScene && !scene.ready) {
        void scene.prepare(() => this.syncScene());
        return;
      }
      let last = performance.now();
      const targetFps = scene.fps;
      let next = targetFps > 0 ? last + 1000 / targetFps : 0;
      const tick = (now: number) => {
        if (!this.shouldAnimate()) {
          this.sceneFrame = 0;
          return;
        }
        if (targetFps <= 0) {
          this.drawScene(Math.min(.1, Math.max(0, (now - last) / 1000)));
          last = now;
        } else if (now >= next - 3) {
          this.drawScene(Math.min(.1, Math.max(0, (now - last) / 1000)));
          last = now;
          // Retain the cadence across display jitter, but never catch up after a pause.
          const period = 1000 / targetFps;
          next = Math.max(now + period / 2, next + period);
        }
        this.sceneFrame = requestAnimationFrame(tick);
      };
      this.sceneFrame = requestAnimationFrame(tick);
    });
  }

  private stopScene() {
    if (this.sceneFrame) cancelAnimationFrame(this.sceneFrame);
    this.sceneFrame = 0;
  }

  private triggerShake() {
    this.shaking = false;
    clearTimeout(this.shakeTimer);
    requestAnimationFrame(() => {
      if (!this.destroyed) {
        this.shaking = true;
        this.changes.detectChanges();
        this.shakeTimer = setTimeout(() => {
          this.shaking = false;
          this.changes.detectChanges();
        }, 420);
      }
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingTimers.delete(timer);
        resolve();
      }, ms);
      this.pendingTimers.add(timer);
    });
  }

  private startCountdown(seconds: number) {
    clearInterval(this.countdownTimer);
    this.retryIn = seconds;
    if (seconds <= 0) {
      return;
    }
    this.countdownTimer = setInterval(() => {
      this.retryIn = Math.max(0, this.retryIn - 1);
      if (this.retryIn === 0) {
        clearInterval(this.countdownTimer);
        this.error = '';
      }
    }, 1000);
  }
}
