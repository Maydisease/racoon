import {BrowserModule} from '@angular/platform-browser';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {NgModule} from '@angular/core';
import {AppComponent} from './app.component';
import {CommonModule, HashLocationStrategy, LocationStrategy} from "@angular/common";
import {NoteModule} from "./modules/note/note.module";
import {RouterModule, Routes} from "@angular/router";
import {ShareModule} from "./share/share.module";
import {event} from '@tauri-apps/api';
import {ClipboardService} from "./share/services/clipboard.service";
import {WindowShortcutService} from "./share/services/windowShortcut.service";
import {DirectivesModule} from "./share/directives/directives.module";
import {MainThreadEventService} from "./share/services/mainThreadEvent.service";
import {environment} from "../environments/environment";
import {markStartup} from "./share/utils/startup-trace";
import {QuickStickyWindowComponent} from "./modules/whiteboard/quick-sticky/quick-sticky-window.component";
import {VaultGateModule} from "./modules/vault/vault-gate.module";
import {VaultQuickFillWindowComponent} from "./modules/vault/quick-fill/quick-fill-window.component";
import {SpotlightComponent} from "./share/components/spotlight/spotlight.component";
import {UnlockOpticalSweepComponent} from "./share/components/unlock-optical-sweep/unlock-optical-sweep.component";

const routers: Routes = [
  {path: '', pathMatch: 'full', redirectTo: 'note'},
  {
    path: 'vault-quick-fill',
    component: VaultQuickFillWindowComponent,
  },
  {
    path: 'quick-sticky/:id',
    component: QuickStickyWindowComponent,
  },
  {
    path: 'quick-sticky',
    component: QuickStickyWindowComponent,
  },
  {
    path: 'whiteboard',
    loadChildren: () => import('./modules/whiteboard/whiteboard.module').then(m => m.WhiteboardModule),
  },
  {
    path: 'bookmark',
    loadChildren: () => import('./modules/bookmark/bookmark.module').then(m => m.BookmarkModule),
  },
  {
    path: 'vault',
    loadChildren: () => import('./modules/vault/vault.module').then(m => m.VaultModule),
  },
  {
    path: 'transform',
    loadChildren: () => import('./modules/transform/transform.module').then(m => m.TransformModule),
  },
  {
    path: 'setting',
    loadChildren: () => import('./modules/setting/setting.module').then(m => m.SettingModule),
  },
  ...(!environment.production
    ? [{
        path: 'com',
        loadChildren: () => import('./modules/com/com.module').then(m => m.ComModule),
      }]
    : []),
];

@NgModule({
  declarations: [
    AppComponent,
    SpotlightComponent,
  ],
  imports: [
    CommonModule,
    BrowserModule,
    BrowserAnimationsModule,
    DirectivesModule,
    NoteModule,
    ShareModule,
    VaultGateModule,
    UnlockOpticalSweepComponent,
    RouterModule.forRoot(routers, {useHash: true})
  ],
  bootstrap: [AppComponent],
  providers: [
    {provide: LocationStrategy, useClass: HashLocationStrategy},
    ClipboardService,
    MainThreadEventService
  ]
})
export class AppModule {
  constructor(clipboardService: ClipboardService, windowShortcut: WindowShortcutService) {
    markStartup('fe.app_module_ctor');
  }
}
