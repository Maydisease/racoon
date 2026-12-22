import {Component, Input, OnChanges, OnDestroy, SimpleChanges} from '@angular/core';
import {ItemDetail, TotpCode, VaultApi} from "../vault.api";
import {VaultService} from "../vault.service";
import {avatarColor, avatarInitial, PasswordChar, splitChars} from "../vault.util";
import {I18nService} from "../../../share/i18n";

const REVEAL_MS = 30_000;
const RING_LENGTH = 2 * Math.PI * 8;

@Component({
  selector: 'vault-detail',
  templateUrl: 'detail.component.html',
  styleUrls: ['./detail.component.scss']
})
export class VaultDetailComponent implements OnChanges, OnDestroy {

  @Input() item: ItemDetail | null = null;

  public revealed: Record<string, PasswordChar[]> = {};
  public totp: TotpCode | null = null;
  public historyOpen = false;

  protected readonly avatarColor = avatarColor;
  protected readonly avatarInitial = avatarInitial;
  protected readonly ringLength = RING_LENGTH;

  private hideTimer: any = null;
  private totpTimer: any = null;
  private totpExpiresAt = 0;
  private totpSequence = 0;

  constructor(public vault: VaultService, public i18n: I18nService) {
  }

  get ringOffset(): number {
    return this.totp ? RING_LENGTH * (1 - this.totp.remaining / this.totp.period) : RING_LENGTH;
  }

  get totpDisplay(): string {
    const code = this.totp?.code ?? '';
    const half = Math.ceil(code.length / 2);
    return `${code.slice(0, half)} ${code.slice(half)}`;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['item']) {
      this.hideSecrets();
      this.historyOpen = false;
      this.restartTotp();
    }
  }

  ngOnDestroy() {
    this.hideSecrets();
    this.stopTotp();
  }

  async toggleReveal(field: string) {
    if (!this.item) {
      return;
    }
    if (this.revealed[field]) {
      delete this.revealed[field];
      return;
    }
    try {
      this.revealed[field] = splitChars(await VaultApi.reveal(this.item.id, field));
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => this.hideSecrets(), REVEAL_MS);
    } catch (err) {
      this.vault.fail(err);
    }
  }

  openUrl(url: string) {
    this.vault.openUrl(url);
  }

  private hideSecrets() {
    clearTimeout(this.hideTimer);
    this.revealed = {};
  }

  private stopTotp() {
    clearInterval(this.totpTimer);
    this.totpSequence++;
    this.totp = null;
  }

  private restartTotp() {
    this.stopTotp();
    if (!this.item?.has_totp || this.item.deleted_at !== null) {
      return;
    }
    this.fetchTotp(this.item.id);
    this.totpTimer = setInterval(() => {
      if (!this.totp || !this.item) {
        return;
      }
      const remaining = Math.ceil((this.totpExpiresAt - Date.now()) / 1000);
      if (remaining <= 0) {
        this.fetchTotp(this.item.id);
      } else {
        this.totp = {...this.totp, remaining};
      }
    }, 1000);
  }

  private async fetchTotp(id: string) {
    const sequence = this.totpSequence;
    try {
      const totp = await VaultApi.totp(id);
      if (sequence === this.totpSequence) {
        this.totp = totp;
        this.totpExpiresAt = Date.now() + totp.remaining * 1000;
      }
    } catch (err) {
      if (sequence === this.totpSequence) {
        this.stopTotp();
        this.vault.fail(err);
      }
    }
  }
}
