import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {RouterModule, Routes} from '@angular/router';
import {CdkMenuModule} from '@angular/cdk/menu';
import {ShareModule} from '../../share/share.module';
import {LoaderComponent} from '../../share/components/loader/loader.component';
import {NotePreviewSharedModule} from '../note/shared/note-preview-shared.module';

import {WhiteboardComponent} from './whiteboard.component';
import {WhiteboardCanvasComponent} from './canvas/whiteboard-canvas.component';
import {WhiteboardMinimapComponent} from './canvas/whiteboard-minimap.component';
import {WhiteboardNotePickerComponent} from './canvas/whiteboard-note-picker.component';
import {WhiteboardPdfDrawerComponent} from './canvas/whiteboard-pdf-drawer.component';
import {WhiteboardNoteDrawerComponent} from './canvas/whiteboard-note-drawer.component';
import {WhiteboardWidgetHostComponent} from './widgets/whiteboard-widget-host.component';
import {StickyWidgetComponent} from './widgets/sticky-widget.component';
import {TextWidgetComponent} from './widgets/text-widget.component';
import {ShapeWidgetComponent} from './widgets/shape-widget.component';
import {ImageWidgetComponent} from './widgets/image-widget.component';
import {MarkdownWidgetComponent} from './widgets/markdown-widget.component';
import {LinkWidgetComponent} from './widgets/link-widget.component';
import {FrameWidgetComponent} from './widgets/frame-widget.component';
import {NoteRefWidgetComponent} from './widgets/note-ref-widget.component';
import {ChecklistWidgetComponent} from './widgets/checklist-widget.component';
import {CodeWidgetComponent} from './widgets/code-widget.component';
import {FileWidgetComponent} from './widgets/file-widget.component';
import {MapWidgetComponent} from './widgets/map-widget.component';
import {TableWidgetComponent} from './widgets/table-widget.component';
import {TimelineWidgetComponent} from './widgets/timeline-widget.component';
import {EmbedWidgetComponent} from './widgets/embed-widget.component';
import {VoiceClipStripComponent} from './widgets/voice-clip-strip.component';
import {WbRichTextComponent} from './widgets/wb-rich-text.component';

const routes: Routes = [
  {
    path: '',
    component: WhiteboardComponent,
  },
];

@NgModule({
  declarations: [
    WhiteboardComponent,
    WhiteboardCanvasComponent,
    WhiteboardMinimapComponent,
    WhiteboardNotePickerComponent,
    WhiteboardPdfDrawerComponent,
    WhiteboardNoteDrawerComponent,
    WhiteboardWidgetHostComponent,
    StickyWidgetComponent,
    TextWidgetComponent,
    ShapeWidgetComponent,
    ImageWidgetComponent,
    MarkdownWidgetComponent,
    LinkWidgetComponent,
    FrameWidgetComponent,
    NoteRefWidgetComponent,
    ChecklistWidgetComponent,
    CodeWidgetComponent,
    FileWidgetComponent,
    MapWidgetComponent,
    TableWidgetComponent,
    TimelineWidgetComponent,
    EmbedWidgetComponent,
    WbRichTextComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    CdkMenuModule,
    ShareModule,
    LoaderComponent,
    NotePreviewSharedModule,
    VoiceClipStripComponent,
    RouterModule.forChild(routes),
  ],
})
export class WhiteboardModule {}
