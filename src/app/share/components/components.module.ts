import {NgModule} from '@angular/core';
import {IconComponent} from "./icon/icon.component";
import {ContextMenuComponent} from "./contextMenu/contextMenu.component";
import {CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger} from "@angular/cdk/menu";
import {FileDropComponent} from "./fileDrop/fileDrop.component";
import {TooltipComponent} from "./tooltip/tooltip.component";
import {NgClass, NgForOf, NgIf, NgTemplateOutlet} from "@angular/common";
import {ButtonComponent} from "./button/button.component";
import {EditorComponent} from "./editor/editor.component";
import {SmallListComponent} from "./smallList/smallList.component";
import {DirectivesModule} from "../directives/directives.module";
import {ConfirmTooltipComponent} from "./confirmTooltip/confirmTooltip.component";
import {TabsComponent, TabsContentDirective} from "./tabs/tabs.component";
import {SelectComponent} from "./select/select.component";
import {CdkConnectedOverlay, CdkOverlayOrigin} from "@angular/cdk/overlay";
import {BaseListComponent} from "./select/baseList/baseList.component";
import {InputComponent} from "./input/input.component";
import {DialogComponent} from "./dialog/dialog.component";
import {ImageLightboxComponent} from "./imageLightbox/image-lightbox.component";
import {AuditIconComponent} from "./auditIcon/audit-icon.component";
import {GlassConfirmPopoverComponent} from "./glassConfirmPopover/glass-confirm-popover.component";
import {GlassViewComponent} from "./glassView/glass-view.component";
import {SidebarResizeHandleComponent} from "./sidebarResizeHandle/sidebar-resize-handle.component";
import {CdkDrag, CdkDragHandle} from "@angular/cdk/drag-drop";
import {TPipe} from '../i18n/t.pipe';

@NgModule({
  imports: [
    CdkMenu,
    CdkMenuItem,
    NgForOf,
    DirectivesModule,
    NgClass,
    NgTemplateOutlet,
    NgIf,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    CdkMenuTrigger,
    CdkContextMenuTrigger,
    CdkDrag,
    CdkDragHandle,
    GlassViewComponent,
    SidebarResizeHandleComponent,
    TPipe,
  ],
  exports: [DialogComponent, ImageLightboxComponent, AuditIconComponent, GlassConfirmPopoverComponent, GlassViewComponent, SidebarResizeHandleComponent, IconComponent, InputComponent, ContextMenuComponent, FileDropComponent, TooltipComponent, ConfirmTooltipComponent, ButtonComponent, EditorComponent, SmallListComponent, TabsComponent, SelectComponent, BaseListComponent, TabsContentDirective],
  declarations: [DialogComponent, ImageLightboxComponent, AuditIconComponent, GlassConfirmPopoverComponent, IconComponent, InputComponent, ContextMenuComponent, FileDropComponent, TooltipComponent, ConfirmTooltipComponent, ButtonComponent, EditorComponent, SmallListComponent, TabsComponent, SelectComponent, BaseListComponent, TabsContentDirective],
  providers: [],
})
export class ComponentsModule {
}
