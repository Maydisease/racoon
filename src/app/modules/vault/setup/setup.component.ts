import {Component, OnDestroy} from '@angular/core';
import {toVaultError} from "../vault.api";
import {VaultService} from "../vault.service";
import {formatRecoveryKey, MIN_MASTER_PASSWORD_LENGTH, StrengthProbe} from "../vault.util";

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

  constructor(public vault: VaultService) {
  }

  get recoveryGroups(): string[] {
    return formatRecoveryKey(this.vault.pendingRecoveryKey ?? '');
  }

  get hint(): string {
    if (this.password && this.password.length < MIN_MASTER_PASSWORD_LENGTH) {
      return `主密码至少需要 ${MIN_MASTER_PASSWORD_LENGTH} 个字符`;
    }
    if (this.confirmPassword && this.password !== this.confirmPassword) {
      return '两次输入的主密码不一致';
    }
    if (this.strength.value && this.strength.value.score < 3) {
      return '主密码偏弱，建议使用更长的短语';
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
      this.vault.copyText(this.vault.pendingRecoveryKey, '恢复密钥', true);
    }
  }

  finish() {
    this.vault.pendingRecoveryKey = null;
  }
}
