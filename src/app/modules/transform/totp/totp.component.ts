import {Clipboard} from '@angular/cdk/clipboard';
import {ChangeDetectionStrategy, Component, computed, HostListener, OnDestroy, signal} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {I18nService, TranslationKey} from '../../../share/i18n';

interface TotpCode {
  code: string;
  period: number;
  expires_at_ms: number;
}

@Component({
  selector: 'transform-totp',
  templateUrl: './totp.component.html',
  styleUrls: ['./totp.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TotpComponent implements OnDestroy {
  protected readonly secret = signal('');
  protected readonly visible = signal(false);
  protected readonly pending = signal(false);
  protected readonly result = signal<TotpCode | null>(null);
  protected readonly remaining = signal(0);
  protected readonly error = signal('');
  protected readonly copyStatusKey = signal<TranslationKey | ''>('');
  protected readonly canGenerate = computed(() => !!this.secret().trim() && !this.pending());

  private requestId = 0;
  private countdownTimer?: number;

  constructor(
    private readonly clipboard: Clipboard,
    private readonly i18n: I18nService,
  ) {}

  protected changeSecret(value: string): void {
    this.secret.set(value);
    this.resetResult();
  }

  protected clear(): void {
    this.changeSecret('');
    this.visible.set(false);
  }

  protected generate(): void {
    if (this.canGenerate()) {
      void this.requestCode();
    }
  }

  protected copyCode(): void {
    const result = this.result();
    if (!result) return;
    if (!this.isCurrent(result, result.expires_at_ms - Date.now())) {
      this.updateCountdown();
      return;
    }
    this.copyStatusKey.set(this.clipboard.copy(result.code) ? 'transform.totp.copied' : 'transform.totp.copyFailed');
  }

  @HostListener('window:focus')
  protected onFocus(): void {
    this.updateCountdown();
  }

  ngOnDestroy(): void {
    this.clear();
  }

  private async requestCode(): Promise<void> {
    this.resetResult();
    const request = this.requestId;
    this.pending.set(true);
    try {
      const result = await invoke<TotpCode>('easy_util_totp_ctrl', {input: this.secret()});
      if (request !== this.requestId) return;
      this.result.set(result);
      this.updateCountdown();
    } catch (error) {
      if (request === this.requestId) {
        this.error.set(typeof error === 'string' ? error : this.i18n.t('transform.totp.generateFailed'));
      }
    } finally {
      if (request === this.requestId) {
        this.pending.set(false);
      }
    }
  }

  private updateCountdown(): void {
    window.clearTimeout(this.countdownTimer);
    const result = this.result();
    if (!result) return;
    const millisecondsLeft = result.expires_at_ms - Date.now();
    if (!this.isCurrent(result, millisecondsLeft)) {
      void this.requestCode();
      return;
    }

    const secondsLeft = Math.ceil(millisecondsLeft / 1000);
    this.remaining.set(secondsLeft);
    this.countdownTimer = window.setTimeout(
      () => this.updateCountdown(),
      millisecondsLeft - (secondsLeft - 1) * 1000,
    );
  }

  private isCurrent(result: TotpCode, millisecondsLeft: number): boolean {
    return millisecondsLeft > 0 && millisecondsLeft <= result.period * 1000;
  }

  private resetResult(): void {
    window.clearTimeout(this.countdownTimer);
    this.requestId++;
    this.pending.set(false);
    this.result.set(null);
    this.remaining.set(0);
    this.error.set('');
    this.copyStatusKey.set('');
  }
}
