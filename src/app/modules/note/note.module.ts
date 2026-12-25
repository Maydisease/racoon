import {inject, NgModule} from '@angular/core';

import {NoteTabsComponent} from './tabs/note-tabs.component';
import {NotePanesComponent} from './tabs/note-panes.component';
import {NoteComponent} from './note.component';
import {ContentComponent} from "./content/content.component";
import {ActivatedRouteSnapshot, RouterModule, RouterStateSnapshot, Routes} from "@angular/router";
import {NoteService} from "./note.service";
import {NoteIndexCollabService} from "./shared/note-index-collab.service";
import {FormsModule} from "@angular/forms";
import {ShareModule} from "../../share/share.module";
import {CommonModule} from "@angular/common";
import {CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger} from "@angular/cdk/menu";
import {DefaultComponent} from "./default/default.component";
import {NewsDeskComponent} from "./news/news-desk.component";
import {PretextFlowComponent} from "./news/engine/pretext-flow.component";
import {TimesBroadsheetTemplateComponent} from "./news/templates/times-broadsheet/times-broadsheet.component";
import {TimesWaterfallTemplateComponent} from "./news/templates/times-waterfall/times-waterfall.component";
import {PaperBurnTransitionComponent} from "./news/transition/paper-burn-transition.component";
import {NewsScrollbarComponent} from "./news/news-scrollbar.component";
import {NewsCodexPanelComponent} from "./news/codex-panel/news-codex-panel.component";
import {LiquidGlassComponent} from "../../share/components/liquidGlass/liquid-glass.component";
import {LoaderComponent} from "../../share/components/loader/loader.component";
import {ClipboardModule} from "@angular/cdk/clipboard";
import {OverlayModule} from "@angular/cdk/overlay";
import {ImagePanelMangeComponent} from "./imagePanelManage/imagePanelMange.component";
import {CdkDrag, CdkDragHandle, DragDropModule} from "@angular/cdk/drag-drop";
import {SearchPanelComponent} from "./searchPanel/searchPanel.component";
import {NoteSelectionDirective} from './listBar/note-selection.directive';
import {ListBarComponent} from "./listBar/listBar.component";
import {RouteGuardService} from "../../share/services/routeGuard.service";
import {EditorComponent} from "./content/editor/editor.component";
import {WysiwygEditorComponent} from "./content/wysiwyg/wysiwyg-editor.component";
import {EditorToolComponent} from "./editorTools/editorTool.component";
import {NoteFloatingDockComponent} from "./floatingDock/floatingDock.component";
import {DiffContentPanelComponent} from "./content/diffContentPanel/diffContentPanel.component";
import {NotePreviewSharedModule} from "./shared/note-preview-shared.module";
import {OutputComponent} from "./default/output/output.component";
import {LastWeekComponent} from "./listBar/lastWeek/lastWeek.component";
import {NoteAuditWorkbenchComponent} from "./audit/note-audit-workbench.component";
import {NoteReaderComponent} from "./reader/note-reader.component";
import {SearchMinimapComponent} from "./shared/search-minimap/search-minimap.component";
import {DocLoadingMaskComponent} from "./shared/doc-loading-mask/doc-loading-mask.component";
import {NoteConflictMergeComponent} from "./conflictMerge/note-conflict-merge.component";
import {Invoke} from "../../share/services/invokeInterface.service";
import {db, NoteItem} from "../../share/services/db.service";
import {markStartup, runAfterFirstNoteListPaint} from "../../share/utils/startup-trace";

const routers: Routes = [
  {
    path: 'note',
    component: NoteComponent,
    // canActivate: [canActivateFunction],
    canMatch: [
      (
        route: ActivatedRouteSnapshot,
        state: RouterStateSnapshot
      ) => inject(RouteGuardService).canMatch(route, state)
    ],
    children: [
      {path: '', component: DefaultComponent},
      {path: 'audit', component: NoteAuditWorkbenchComponent},
      {path: ':id', component: DefaultComponent}
    ]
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
    NotePreviewSharedModule,
    PaperBurnTransitionComponent,
    NewsScrollbarComponent,
    NewsCodexPanelComponent,
    LiquidGlassComponent,
    LoaderComponent,
    NoteSelectionDirective,
  ],
  exports: [
    NotePreviewSharedModule,
    ListBarComponent,
    NoteComponent,
    ContentComponent,
    DefaultComponent,
    NewsDeskComponent,
    PretextFlowComponent,
    TimesBroadsheetTemplateComponent,
    TimesWaterfallTemplateComponent,
    EditorComponent,
    WysiwygEditorComponent,
    ImagePanelMangeComponent,
    SearchPanelComponent,
    EditorToolComponent,
    NoteFloatingDockComponent,
    LastWeekComponent,
    DiffContentPanelComponent,
    NoteAuditWorkbenchComponent,
    NoteReaderComponent,
    SearchMinimapComponent,
    DocLoadingMaskComponent,
    NoteConflictMergeComponent
  ],
  declarations: [
    NoteTabsComponent,
    NotePanesComponent,
    LastWeekComponent,
    ListBarComponent,
    NoteComponent,
    ContentComponent,
    DefaultComponent,
    NewsDeskComponent,
    PretextFlowComponent,
    TimesBroadsheetTemplateComponent,
    TimesWaterfallTemplateComponent,
    EditorComponent,
    WysiwygEditorComponent,
    ImagePanelMangeComponent,
    SearchPanelComponent,
    EditorToolComponent,
    NoteFloatingDockComponent,
    DiffContentPanelComponent,
    OutputComponent,
    NoteAuditWorkbenchComponent,
    NoteReaderComponent,
    SearchMinimapComponent,
    DocLoadingMaskComponent,
    NoteConflictMergeComponent
  ],
  providers: [
    NoteService,
    NoteIndexCollabService
  ],
})
export class NoteModule {

  constructor() {
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#/quick-sticky')) {
      return;
    }
    markStartup('fe.note_module_ctor');
    // 笔记主存储已统一迁入 Rust SQLite（note_store），不再需要启动期 IndexedDB -> SQLite 全量镜像同步
  }
}
