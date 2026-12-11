import {Type} from '@angular/core';
import {
  ChecklistNodeData,
  CodeNodeData,
  EmbedNodeData,
  FileNodeData,
  FRAME_PALETTES,
  FrameNodeData,
  ImageNodeData,
  LinkNodeData,
  MapNodeData,
  MarkdownNodeData,
  NoteRefNodeData,
  ShapeKind,
  ShapeNodeData,
  StickyColorKey,
  StickyNodeData,
  TableNodeData,
  TextNodeData,
  TimelineNodeData,
} from './whiteboard.types';
import {WhiteboardWidgetComponent} from './widgets/whiteboard-widget.base';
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

export interface WhiteboardWidgetDefinition<T = any> {
  type: string;
  label: string;
  category: 'basic' | 'media' | 'card' | 'container';
  defaultSize: {width: number; height: number};
  minSize: {width: number; height: number};
  aspectLocked?: boolean;
  doubleClickToEdit?: boolean;
  component: Type<WhiteboardWidgetComponent<T>>;
  createDefaultData: (overrides?: Partial<T>) => T;
}

const stickyDef: WhiteboardWidgetDefinition<StickyNodeData> = {
  type: 'sticky',
  label: '便签',
  category: 'basic',
  defaultSize: {width: 224, height: 212},
  minSize: {width: 140, height: 120},
  doubleClickToEdit: true,
  component: StickyWidgetComponent,
  createDefaultData: (overrides) => ({
    text: '',
    color: (overrides?.color ?? 'amber') as StickyColorKey,
    fontSize: 15,
    ...overrides,
  }),
};

const textDef: WhiteboardWidgetDefinition<TextNodeData> = {
  type: 'text',
  label: '文本',
  category: 'basic',
  defaultSize: {width: 240, height: 64},
  minSize: {width: 96, height: 42},
  doubleClickToEdit: true,
  component: TextWidgetComponent,
  createDefaultData: (overrides) => ({
    text: '',
    fontSize: 20,
    fontWeight: 'bold',
    color: '#EDF2FA',
    align: 'left',
    ...overrides,
  }),
};

const shapeDef: WhiteboardWidgetDefinition<ShapeNodeData> = {
  type: 'shape',
  label: '形状',
  category: 'basic',
  defaultSize: {width: 200, height: 126},
  minSize: {width: 96, height: 64},
  doubleClickToEdit: true,
  component: ShapeWidgetComponent,
  createDefaultData: (overrides) => ({
    shape: (overrides?.shape ?? 'rounded') as ShapeKind,
    text: '',
    fill: 'rgba(56, 139, 253, 0.22)',
    stroke: '#5CB8F6',
    strokeWidth: 2,
    strokeStyle: 'solid',
    fontSize: 15,
    textColor: '#EEF4FC',
    ...overrides,
  }),
};

const frameDef: WhiteboardWidgetDefinition<FrameNodeData> = {
  type: 'frame',
  label: '分组区域',
  category: 'container',
  defaultSize: {width: 560, height: 380},
  minSize: {width: 220, height: 160},
  doubleClickToEdit: true,
  component: FrameWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '分组区域',
    tint: FRAME_PALETTES[1].tint,
    border: FRAME_PALETTES[1].border,
    accent: FRAME_PALETTES[1].accent,
    ...overrides,
  }),
};

const imageDef: WhiteboardWidgetDefinition<ImageNodeData> = {
  type: 'image',
  label: '图片',
  category: 'media',
  defaultSize: {width: 360, height: 240},
  minSize: {width: 100, height: 80},
  aspectLocked: true,
  doubleClickToEdit: false,
  component: ImageWidgetComponent,
  createDefaultData: (overrides) => ({
    assetId: '',
    name: '截图.png',
    naturalWidth: 360,
    naturalHeight: 240,
    rounded: true,
    shadow: true,
    ...overrides,
  }),
};

const markdownDef: WhiteboardWidgetDefinition<MarkdownNodeData> = {
  type: 'markdown',
  label: 'Markdown 卡片',
  category: 'card',
  defaultSize: {width: 340, height: 268},
  minSize: {width: 220, height: 150},
  doubleClickToEdit: true,
  component: MarkdownWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '笔记卡片',
    markdown: '### 想法要点\n\n- 支持 **Markdown** 实时渲染\n- 支持代码块、列表与待办\n- 双击即可直接编辑',
    accent: '#5CB8F6',
    ...overrides,
  }),
};

const linkDef: WhiteboardWidgetDefinition<LinkNodeData> = {
  type: 'link',
  label: '链接书签',
  category: 'card',
  defaultSize: {width: 300, height: 136},
  minSize: {width: 210, height: 106},
  doubleClickToEdit: true,
  component: LinkWidgetComponent,
  createDefaultData: (overrides) => ({
    url: 'https://',
    title: '网页链接',
    note: '',
    accent: '#4AD2A2',
    ...overrides,
  }),
};

const noteRefDef: WhiteboardWidgetDefinition<NoteRefNodeData> = {
  type: 'note_ref',
  label: '笔记引用',
  category: 'card',
  defaultSize: {width: 280, height: 396},
  minSize: {width: 200, height: 220},
  doubleClickToEdit: false,
  component: NoteRefWidgetComponent,
  createDefaultData: (overrides) => ({
    noteId: 0,
    noteHash: '',
    title: '未关联笔记',
    excerpt: '',
    updatedAt: 0,
    accent: '#F39A56',
    ...overrides,
  }),
};

const checklistDef: WhiteboardWidgetDefinition<ChecklistNodeData> = {
  type: 'checklist',
  label: '待办清单',
  category: 'card',
  defaultSize: {width: 280, height: 240},
  minSize: {width: 210, height: 150},
  doubleClickToEdit: true,
  component: ChecklistWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '待办清单',
    accent: '#4AD2A2',
    items: [
      {id: 'ci-1', text: '梳理核心想法', done: true},
      {id: 'ci-2', text: '补充截图与资料', done: false},
      {id: 'ci-3', text: '整理并归档结论', done: false},
    ],
    ...overrides,
  }),
};

const codeDef: WhiteboardWidgetDefinition<CodeNodeData> = {
  type: 'code',
  label: '代码块',
  category: 'card',
  defaultSize: {width: 360, height: 230},
  minSize: {width: 240, height: 140},
  doubleClickToEdit: true,
  component: CodeWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '代码片段',
    language: 'typescript',
    code: 'export function hello(name: string): string {\n  return `Hello, ${name}!`;\n}',
    accent: '#A78BFA',
    ...overrides,
  }),
};

const fileDef: WhiteboardWidgetDefinition<FileNodeData> = {
  type: 'file',
  label: '本地文件',
  category: 'card',
  defaultSize: {width: 300, height: 132},
  minSize: {width: 220, height: 112},
  doubleClickToEdit: false,
  component: FileWidgetComponent,
  createDefaultData: (overrides) => ({
    name: '未命名文件',
    path: '',
    size: 0,
    ext: '',
    isDir: false,
    note: '',
    accent: '#5CB8F6',
    ...overrides,
  }),
};

const mapDef: WhiteboardWidgetDefinition<MapNodeData> = {
  type: 'map',
  label: '高德地图',
  category: 'card',
  defaultSize: {width: 520, height: 380},
  minSize: {width: 320, height: 240},
  doubleClickToEdit: true,
  component: MapWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '高德地图',
    accent: '#3B82F6',
    center: [116.397428, 39.90923],
    zoom: 12,
    mapStyle: 'dark',
    showTraffic: false,
    markers: [],
    paths: [],
    ...overrides,
  }),
};

const tableDef: WhiteboardWidgetDefinition<TableNodeData> = {
  type: 'table',
  label: '轻表格',
  category: 'card',
  defaultSize: {width: 460, height: 248},
  minSize: {width: 280, height: 150},
  doubleClickToEdit: true,
  component: TableWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '对比清单',
    accent: '#4AD2A2',
    showSummary: true,
    columns: [
      {id: 'c1', name: '项目', type: 'text'},
      {id: 'c2', name: '状态', type: 'tag'},
      {id: 'c3', name: '数值', type: 'number'},
      {id: 'c4', name: '确认', type: 'check'},
    ],
    rows: [
      {id: 'r1', cells: {c1: '方案 A', c2: '已完成', c3: '120', c4: '1'}},
      {id: 'r2', cells: {c1: '方案 B', c2: '进行中', c3: '260', c4: ''}},
      {id: 'r3', cells: {c1: '方案 C', c2: '待开始', c3: '85', c4: ''}},
    ],
    ...overrides,
  }),
};

const timelineDef: WhiteboardWidgetDefinition<TimelineNodeData> = {
  type: 'timeline',
  label: '时间轴',
  category: 'card',
  defaultSize: {width: 340, height: 310},
  minSize: {width: 220, height: 180},
  doubleClickToEdit: true,
  component: TimelineWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '里程碑排期',
    accent: '#5CB8F6',
    orientation: 'vertical',
    items: [
      {id: 'tl-1', date: 'Day 1', title: '需求梳理与方案确认', detail: '确定核心目标与范围', status: 'done', color: '#10B981'},
      {id: 'tl-2', date: 'Day 2', title: '核心开发与联调', detail: '完成主要节点与交互', status: 'doing', color: '#3B82F6'},
      {id: 'tl-3', date: 'Day 3', title: '验收与发布归档', detail: '沉淀复盘笔记', status: 'todo', color: '#8B5CF6'},
    ],
    ...overrides,
  }),
};

const embedDef: WhiteboardWidgetDefinition<EmbedNodeData> = {
  type: 'embed',
  label: '网页嵌入',
  category: 'media',
  defaultSize: {width: 520, height: 350},
  minSize: {width: 300, height: 220},
  doubleClickToEdit: true,
  component: EmbedWidgetComponent,
  createDefaultData: (overrides) => ({
    title: '网页嵌入',
    url: '',
    accent: '#38BDF8',
    ...overrides,
  }),
};

/**
 * 可插拔组件注册表：新增渲染组件只需注册一项，画布引擎自动赋予拖拽、缩放、吸附、连线、撤销与持久化能力。
 */
export const WHITEBOARD_WIDGET_REGISTRY: Record<string, WhiteboardWidgetDefinition> = {
  sticky: stickyDef,
  text: textDef,
  shape: shapeDef,
  frame: frameDef,
  image: imageDef,
  markdown: markdownDef,
  link: linkDef,
  note_ref: noteRefDef,
  checklist: checklistDef,
  code: codeDef,
  file: fileDef,
  map: mapDef,
  table: tableDef,
  timeline: timelineDef,
  embed: embedDef,
};

export function getWidgetDefinition(type: string): WhiteboardWidgetDefinition | undefined {
  return WHITEBOARD_WIDGET_REGISTRY[type];
}
