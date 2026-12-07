import {ChangeDetectorRef, Component, OnDestroy, OnInit} from '@angular/core';
import {toVaultError} from "../vault.api";
import {VaultService} from "../vault.service";
import {MIN_MASTER_PASSWORD_LENGTH, StrengthProbe} from "../vault.util";

const ENABLE_AFTER_KEY = 'vault.enableTouchIdAfterUnlock';
const SLIDER_TRAVEL_PX = 198;

@Component({
  selector: 'vault-lock',
  templateUrl: 'lock.component.html',
  styleUrls: ['./lock.component.scss']
})
export class VaultLockComponent implements OnInit, OnDestroy {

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
  ) {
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
      return `新主密码至少需要 ${MIN_MASTER_PASSWORD_LENGTH} 个字符`;
    }
    if (this.confirmPassword && this.newPassword !== this.confirmPassword) {
      return '两次输入的新主密码不一致';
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

  ngOnInit() {
    this.mode = this.touchIdReady ? 'touch' : 'password';
    this.startCountdown(this.vault.status?.retry_after_secs ?? 0);
    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('focus', this.windowFocusHandler);
    // Self-heal: a newly mounted <vault-lock> must never sit idle over an already-unlocked session.
    if (this.vault.status?.unlocked && !this.unlocked) {
      queueMicrotask(() => {
        if (!this.destroyed && this.vault.status?.unlocked && !this.unlocked && !this.dissolving) {
          this.vault.finishUnlockReveal();
        }
      });
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('focus', this.windowFocusHandler);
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
    }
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
