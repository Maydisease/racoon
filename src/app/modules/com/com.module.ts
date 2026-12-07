import {inject, NgModule} from '@angular/core';

import {ActivatedRouteSnapshot, RouterModule, RouterStateSnapshot, Routes} from "@angular/router";
import {FormsModule} from "@angular/forms";
import {ShareModule} from "../../share/share.module";
import {CommonModule} from "@angular/common";
import {CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger} from "@angular/cdk/menu";
import {ClipboardModule} from "@angular/cdk/clipboard";
import {OverlayModule} from "@angular/cdk/overlay";
import {CdkDrag, CdkDragHandle, DragDropModule} from "@angular/cdk/drag-drop";
import {RouteGuardService} from "../../share/services/routeGuard.service";
import {ComComponent} from "./com.component";

const routers: Routes = [
  {
    path: '',
    component: ComComponent,
    canMatch: [
      (
        route: ActivatedRouteSnapshot,
        state: RouterStateSnapshot
      ) => inject(RouteGuardService).canMatch(route, state)
    ],
  }
];

@NgModule({
  imports: [
    FormsModule,
    RouterModule.forChild(routers),
    ShareModule,
    CdkDrag,
    CdkMenu,
    DragDropModule,
    CdkMenuItem,
    CdkMenuTrigger,
    CdkDragHandle,
    CommonModule,
    ClipboardModule,
    OverlayModule,
    CdkContextMenuTrigger,
  ],
  exports: [],
  declarations: [
    ComComponent
  ],
  providers: [
  ],
})
export class ComModule {

  constructor() {

  }
}
