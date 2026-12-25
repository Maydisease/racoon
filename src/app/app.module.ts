import {BrowserModule} from '@angular/platform-browser';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {inject, Injectable, NgModule} from '@angular/core';
import {AppComponent} from './app.component';
import {CommonModule, HashLocationStrategy, LocationStrategy} from "@angular/common";
import {NoteModule} from "./modules/note/note.module";
import {PreloadingStrategy, Route, Router, RouterModule, Routes} from "@angular/router";
import {Observable, of, timer} from "rxjs";
import {mergeMap} from "rxjs/operators";
import {ShareModule} from "./share/share.module";
import {event} from '@tauri-apps/api';
import {ClipboardService} from "./share/services/clipboard.service";
import {WindowShortcutService} from "./share/services/windowShortcut.service";
import {DirectivesModule} from "./share/directives/directives.module";
import {MainThreadEventService} from "./share/services/mainThreadEvent.service";
import {markStartup} from "./share/utils/startup-trace";
import {QuickStickyWindowComponent} from "./modules/whiteboard/quick-sticky/quick-sticky-window.component";
import {VaultGateModule} from "./modules/vault/vault-gate.module";
import {VaultQuickFillWindowComponent} from "./modules/vault/quick-fill/quick-fill-window.component";
import {SpotlightComponent} from "./share/components/spotlight/spotlight.component";
import {UnlockOpticalSweepComponent} from "./share/components/unlock-optical-sweep/unlock-optical-sweep.component";
import {ThemeRailIconComponent} from "./share/theme/icons/theme-rail-icon.component";
import {ModuleNavOrderService} from "./share/services/module-nav-order.service";

const routers: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [() => inject(Router).createUrlTree(['/', inject(ModuleNavOrderService).getDefaultModule().route])],
    children: [],
  },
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
];

@Injectable({providedIn: 'root'})
export class IdlePreloadStrategy implements PreloadingStrategy {
  preload(_route: Route, load: () => Observable<any>): Observable<any> {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash || '';
      if (hash.startsWith('#/quick-sticky') || hash.startsWith('#/vault-quick-fill')) {
        return of(null);
      }
    }
    return timer(1200).pipe(mergeMap(() => load()));
  }
}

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
    ThemeRailIconComponent,
    RouterModule.forRoot(routers, {useHash: true, preloadingStrategy: IdlePreloadStrategy})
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
