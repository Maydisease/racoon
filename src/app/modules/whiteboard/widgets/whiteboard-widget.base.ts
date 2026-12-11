import {EventEmitter} from '@angular/core';
import {WhiteboardNode, WhiteboardNotePreviewRequest, WhiteboardPdfOpenRequest} from '../whiteboard.types';

/**
 * 所有可插拔白板渲染组件统一实现的宿主契约。
 * 未来只需新建组件实现此接口并在 WHITEBOARD_WIDGET_REGISTRY 注册，即可自动支持拖拽、缩放、连线、撤销与持久化。
 */
export interface WhiteboardWidgetComponent<T = any> {
  node: WhiteboardNode<T>;
  selected: boolean;
  editing: boolean;
  dataChange: EventEmitter<Partial<T>>;
  editingChange: EventEmitter<boolean>;
  previewImage?: EventEmitter<{assetId: string; url: string; name: string}>;
  openNote?: EventEmitter<{noteId: number; noteHash: string}>;
  openNoteDrawer?: EventEmitter<WhiteboardNotePreviewRequest>;
  pickNote?: EventEmitter<string>;
  openPdfReader?: EventEmitter<WhiteboardPdfOpenRequest>;
}
