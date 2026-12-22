import {Component, OnDestroy} from '@angular/core';
import {toVaultError} from "../vault.api";
import {VaultService} from "../vault.service";
import {formatRecoveryKey, MIN_MASTER_PASSWORD_LENGTH, StrengthProbe} from "../vault.util";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'vault-setup',
  templateUrl: 'setup.component.html',
  styleUrls: ['./setup.component.scss']
})
export class VaultSetupComponent implements OnDestroy {

  public password = '';
  public confirmPassword = '';
  public withRecovery = true;
  public savedConfirmed = false;
  public busy = false;
  public error = '';
  public strength = new StrengthProbe();

  constructor(public vault: VaultService, private i18n: I18nService) {
  }

  get recoveryGroups(): string[] {
    return formatRecoveryKey(this.vault.pendingRecoveryKey ?? '');
  }

  get hint(): string {
    if (this.password && this.password.length < MIN_MASTER_PASSWORD_LENGTH) {
      return this.i18n.t('vault.setup.hintMinLength', {min: MIN_MASTER_PASSWORD_LENGTH});
    }
    if (this.confirmPassword && this.password !== this.confirmPassword) {
      return this.i18n.t('vault.setup.hintMismatch');
    }
    if (this.strength.value && this.strength.value.score < 3) {
      return this.i18n.t('vault.setup.hintWeak');
    }
    return '';
  }

  get canCreate(): boolean {
    return !this.busy && this.password.length >= MIN_MASTER_PASSWORD_LENGTH && this.password === this.confirmPassword;
  }

  ngOnDestroy() {
    this.strength.cancel();
  }

  setPassword(value: string) {
    this.password = value;
    this.strength.update(value);
  }

  async create() {
    if (!this.canCreate) {
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      await this.vault.setup(this.password, this.withRecovery);
      this.password = '';
      this.confirmPassword = '';
    } catch (err) {
      this.error = toVaultError(err).message;
    } finally {
      this.busy = false;
    }
  }

  copyRecoveryKey() {
    if (this.vault.pendingRecoveryKey) {
      this.vault.copyText(this.vault.pendingRecoveryKey, this.i18n.t('vault.field.recoveryKey'), true);
    }
  }

  finish() {
    this.vault.pendingRecoveryKey = null;
  }
}
