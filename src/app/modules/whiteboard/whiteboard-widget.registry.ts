import {Type} from '@angular/core';
import {i18nT} from '../../share/i18n';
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
  labelKey: string;
  readonly label: string;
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
  labelKey: 'whiteboard.widgetType.sticky',
  get label() { return i18nT(this.labelKey); },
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
  labelKey: 'whiteboard.widgetType.text',
  get label() { return i18nT(this.labelKey); },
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
  labelKey: 'whiteboard.widgetType.shape',
  get label() { return i18nT(this.labelKey); },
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
  labelKey: 'whiteboard.widgetType.frame',
  get label() { return i18nT(this.labelKey); },
  category: 'container',
  defaultSize: {width: 560, height: 380},
  minSize: {width: 220, height: 160},
  doubleClickToEdit: true,
  component: FrameWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.widgetType.frame'),
    tint: FRAME_PALETTES[1].tint,
    border: FRAME_PALETTES[1].border,
    accent: FRAME_PALETTES[1].accent,
    ...overrides,
  }),
};

const imageDef: WhiteboardWidgetDefinition<ImageNodeData> = {
  type: 'image',
  labelKey: 'whiteboard.widgetType.image',
  get label() { return i18nT(this.labelKey); },
  category: 'media',
  defaultSize: {width: 360, height: 240},
  minSize: {width: 100, height: 80},
  aspectLocked: true,
  doubleClickToEdit: false,
  component: ImageWidgetComponent,
  createDefaultData: (overrides) => ({
    assetId: '',
    name: i18nT('whiteboard.defaultImageName'),
    naturalWidth: 360,
    naturalHeight: 240,
    rounded: true,
    shadow: true,
    ...overrides,
  }),
};

const markdownDef: WhiteboardWidgetDefinition<MarkdownNodeData> = {
  type: 'markdown',
  labelKey: 'whiteboard.widgetType.markdown',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 340, height: 268},
  minSize: {width: 220, height: 150},
  doubleClickToEdit: true,
  component: MarkdownWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.defaults.markdownTitle'),
    markdown: i18nT('whiteboard.defaults.markdownBody'),
    accent: '#5CB8F6',
    ...overrides,
  }),
};

const linkDef: WhiteboardWidgetDefinition<LinkNodeData> = {
  type: 'link',
  labelKey: 'whiteboard.widgetType.link',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 300, height: 136},
  minSize: {width: 210, height: 106},
  doubleClickToEdit: true,
  component: LinkWidgetComponent,
  createDefaultData: (overrides) => ({
    url: 'https://',
    title: i18nT('whiteboard.defaults.linkTitle'),
    note: '',
    accent: '#4AD2A2',
    ...overrides,
  }),
};

const noteRefDef: WhiteboardWidgetDefinition<NoteRefNodeData> = {
  type: 'note_ref',
  labelKey: 'whiteboard.widgetType.note_ref',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 280, height: 396},
  minSize: {width: 200, height: 220},
  doubleClickToEdit: false,
  component: NoteRefWidgetComponent,
  createDefaultData: (overrides) => ({
    noteId: 0,
    noteHash: '',
    title: i18nT('whiteboard.defaults.noteRefTitle'),
    excerpt: '',
    updatedAt: 0,
    accent: '#F39A56',
    ...overrides,
  }),
};

const checklistDef: WhiteboardWidgetDefinition<ChecklistNodeData> = {
  type: 'checklist',
  labelKey: 'whiteboard.widgetType.checklist',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 280, height: 240},
  minSize: {width: 210, height: 150},
  doubleClickToEdit: true,
  component: ChecklistWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.widgetType.checklist'),
    accent: '#4AD2A2',
    items: [
      {id: 'ci-1', text: i18nT('whiteboard.defaults.checklistItem1'), done: true},
      {id: 'ci-2', text: i18nT('whiteboard.defaults.checklistItem2'), done: false},
      {id: 'ci-3', text: i18nT('whiteboard.defaults.checklistItem3'), done: false},
    ],
    ...overrides,
  }),
};

const codeDef: WhiteboardWidgetDefinition<CodeNodeData> = {
  type: 'code',
  labelKey: 'whiteboard.widgetType.code',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 360, height: 230},
  minSize: {width: 240, height: 140},
  doubleClickToEdit: true,
  component: CodeWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.defaults.codeTitle'),
    language: 'typescript',
    code: 'export function hello(name: string): string {\n  return `Hello, ${name}!`;\n}',
    accent: '#A78BFA',
    ...overrides,
  }),
};

const fileDef: WhiteboardWidgetDefinition<FileNodeData> = {
  type: 'file',
  labelKey: 'whiteboard.widgetType.file',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 300, height: 132},
  minSize: {width: 220, height: 112},
  doubleClickToEdit: false,
  component: FileWidgetComponent,
  createDefaultData: (overrides) => ({
    name: i18nT('whiteboard.untitledFile'),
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
  labelKey: 'whiteboard.widgetType.map',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 520, height: 380},
  minSize: {width: 320, height: 240},
  doubleClickToEdit: true,
  component: MapWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.widgetType.map'),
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
  labelKey: 'whiteboard.widgetType.table',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 460, height: 248},
  minSize: {width: 280, height: 150},
  doubleClickToEdit: true,
  component: TableWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.defaults.tableTitle'),
    accent: '#4AD2A2',
    showSummary: true,
    columns: [
      {id: 'c1', name: i18nT('whiteboard.defaults.tableCol1'), type: 'text'},
      {id: 'c2', name: i18nT('whiteboard.defaults.tableCol2'), type: 'tag'},
      {id: 'c3', name: i18nT('whiteboard.defaults.tableCol3'), type: 'number'},
      {id: 'c4', name: i18nT('whiteboard.defaults.tableCol4'), type: 'check'},
    ],
    rows: [
      {id: 'r1', cells: {c1: i18nT('whiteboard.defaults.tableRow1'), c2: i18nT('whiteboard.table.tag.done'), c3: '120', c4: '1'}},
      {id: 'r2', cells: {c1: i18nT('whiteboard.defaults.tableRow2'), c2: i18nT('whiteboard.table.tag.doing'), c3: '260', c4: ''}},
      {id: 'r3', cells: {c1: i18nT('whiteboard.defaults.tableRow3'), c2: i18nT('whiteboard.table.tag.todo'), c3: '85', c4: ''}},
    ],
    ...overrides,
  }),
};

const timelineDef: WhiteboardWidgetDefinition<TimelineNodeData> = {
  type: 'timeline',
  labelKey: 'whiteboard.widgetType.timeline',
  get label() { return i18nT(this.labelKey); },
  category: 'card',
  defaultSize: {width: 340, height: 310},
  minSize: {width: 220, height: 180},
  doubleClickToEdit: true,
  component: TimelineWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.defaults.timelineTitle'),
    accent: '#5CB8F6',
    orientation: 'vertical',
    items: [
      {id: 'tl-1', date: 'Day 1', title: i18nT('whiteboard.defaults.timelineItem1Title'), detail: i18nT('whiteboard.defaults.timelineItem1Detail'), status: 'done', color: '#10B981'},
      {id: 'tl-2', date: 'Day 2', title: i18nT('whiteboard.defaults.timelineItem2Title'), detail: i18nT('whiteboard.defaults.timelineItem2Detail'), status: 'doing', color: '#3B82F6'},
      {id: 'tl-3', date: 'Day 3', title: i18nT('whiteboard.defaults.timelineItem3Title'), detail: i18nT('whiteboard.defaults.timelineItem3Detail'), status: 'todo', color: '#8B5CF6'},
    ],
    ...overrides,
  }),
};

const embedDef: WhiteboardWidgetDefinition<EmbedNodeData> = {
  type: 'embed',
  labelKey: 'whiteboard.widgetType.embed',
  get label() { return i18nT(this.labelKey); },
  category: 'media',
  defaultSize: {width: 520, height: 350},
  minSize: {width: 300, height: 220},
  doubleClickToEdit: true,
  component: EmbedWidgetComponent,
  createDefaultData: (overrides) => ({
    title: i18nT('whiteboard.widgetType.embed'),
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
