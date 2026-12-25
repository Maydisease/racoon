import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {RouterModule, Routes} from '@angular/router';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {LiquidGlassComponent} from "../../share/components/liquidGlass/liquid-glass.component";
import {LoaderComponent} from "../../share/components/loader/loader.component";
import {ShareModule} from "../../share/share.module";
import {VaultComponent} from "./vault.component";
import {VaultGateModule} from "./vault-gate.module";
import {VaultSidebarComponent} from "./sidebar/sidebar.component";
import {SnowLandscapeComponent} from "./canvas/snow-landscape.component";
import {VaultCanvasComponent} from "./canvas/canvas.component";
import {VaultDetailComponent} from "./detail/detail.component";
import {VaultEditorComponent} from "./editor/editor.component";
import {VaultGeneratorComponent} from "./generator/generator.component";
import {VaultAuditComponent} from "./audit/audit.component";
import {VaultImportComponent} from "./import/import.component";

const routers: Routes = [
  {
    path: '',
    component: VaultComponent,
  }
];

@NgModule({
  imports: [
    RouterModule.forChild(routers),
    CommonModule,
    FormsModule,
    ShareModule,
    LiquidGlassComponent,
    LoaderComponent,
    SnowLandscapeComponent,
    CdkContextMenuTrigger,
    VaultGateModule,
  ],
  declarations: [
    VaultComponent,
    VaultSidebarComponent,
    VaultCanvasComponent,
    VaultDetailComponent,
    VaultEditorComponent,
    VaultGeneratorComponent,
    VaultAuditComponent,
    VaultImportComponent,
  ],
})
export class VaultModule {
}
