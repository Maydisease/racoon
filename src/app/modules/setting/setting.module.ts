import {NgModule} from '@angular/core';

import {RouterModule, Routes} from "@angular/router";
import {CommonModule, DatePipe, NgForOf, NgIf, NgOptimizedImage} from "@angular/common";
import {ShareModule} from "../../share/share.module";
import {SettingComponent} from "./setting.component";
import {OutputComponent} from "./output/output.component";
import {LLMComponent} from "./llm/llm.component";
import {QuickStickySettingComponent} from "./quickSticky/quickSticky.component";
import {VoiceSettingComponent} from "./voice/voice-setting.component";
import {AmapSettingComponent} from "./amap/amap-setting.component";
import {NoteAuditSettingComponent} from "./noteAudit/note-audit-setting.component";
import {NoteEditorSettingComponent} from "./noteEditor/note-editor-setting.component";
import {MdReaderSettingComponent} from "./mdReader/md-reader-setting.component";
import {FormsModule} from "@angular/forms";
import {VaultGateModule} from "../vault/vault-gate.module";
import {VaultSettingsComponent} from "../vault/settings/settings.component";
import {CloudSyncSettingComponent} from "./cloudSync/cloud-sync-setting.component";
import {AppUpdateSettingComponent} from "./updater/app-update-setting.component";
import {AppAboutSettingComponent} from "./about/app-about.component";


export const routers: Routes = [
  {
    path: '',
    component: SettingComponent,
  }
];

@NgModule({
  imports: [RouterModule.forChild(routers), NgOptimizedImage, ShareModule, VaultGateModule, DatePipe, NgIf, NgForOf, CommonModule, FormsModule],
  exports: [OutputComponent],
  declarations: [SettingComponent, OutputComponent, LLMComponent, QuickStickySettingComponent, VoiceSettingComponent, AmapSettingComponent, NoteAuditSettingComponent, NoteEditorSettingComponent, MdReaderSettingComponent, VaultSettingsComponent, CloudSyncSettingComponent, AppUpdateSettingComponent, AppAboutSettingComponent],
  providers: [],
})
export class SettingModule {
}
