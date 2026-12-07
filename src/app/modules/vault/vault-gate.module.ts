import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {VaultIconComponent} from './icon/vaultIcon.component';
import {StrengthComponent} from './strength/strength.component';
import {SecretInputComponent} from './secretInput/secretInput.component';
import {VaultLockComponent} from './lock/lock.component';
import {VaultSetupComponent} from './setup/setup.component';
import {VaultQuickFillWindowComponent} from './quick-fill/quick-fill-window.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
  ],
  declarations: [
    VaultIconComponent,
    StrengthComponent,
    SecretInputComponent,
    VaultLockComponent,
    VaultSetupComponent,
    VaultQuickFillWindowComponent,
  ],
  exports: [
    VaultIconComponent,
    StrengthComponent,
    SecretInputComponent,
    VaultLockComponent,
    VaultSetupComponent,
    VaultQuickFillWindowComponent,
  ],
})
export class VaultGateModule {
}
