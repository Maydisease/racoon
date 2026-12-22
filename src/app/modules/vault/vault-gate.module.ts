import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {LiquidGlassComponent} from '../../share/components/liquidGlass/liquid-glass.component';
import {VaultIconComponent} from './icon/vaultIcon.component';
import {StrengthComponent} from './strength/strength.component';
import {SecretInputComponent} from './secretInput/secretInput.component';
import {GlassDebugComponent} from './lock/glass-debug.component';
import {VaultLockComponent} from './lock/lock.component';
import {VaultSetupComponent} from './setup/setup.component';
import {VaultQuickFillWindowComponent} from './quick-fill/quick-fill-window.component';
import {TPipe} from '../../share/i18n/t.pipe';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    LiquidGlassComponent,
    GlassDebugComponent,
    TPipe,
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
