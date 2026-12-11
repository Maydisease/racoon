import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {ClipboardModule} from '@angular/cdk/clipboard';
import {OverlayModule} from '@angular/cdk/overlay';
import {CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger} from '@angular/cdk/menu';
import {ShareModule} from '../../../share/share.module';
import {MarkdownComponent} from '../content/markdown/markdown.component';
import {markdownToolDirective} from '../content/markdown/markdown.directive';

/**
 * 共享笔记 Markdown 预览模块（零 providers，确保惰性模块复用根 NoteService 单例且渲染与笔记主视图 100% 一致）
 */
@NgModule({
  declarations: [
    MarkdownComponent,
    markdownToolDirective,
  ],
  imports: [
    CommonModule,
    FormsModule,
    ShareModule,
    ClipboardModule,
    OverlayModule,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CdkContextMenuTrigger,
  ],
  exports: [
    MarkdownComponent,
    markdownToolDirective,
  ],
})
export class NotePreviewSharedModule {}
