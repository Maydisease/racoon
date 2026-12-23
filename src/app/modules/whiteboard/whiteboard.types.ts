export type WhiteboardNodeType =
  | 'sticky'
  | 'text'
  | 'shape'
  | 'image'
  | 'markdown'
  | 'link'
  | 'frame'
  | 'note_ref'
  | 'checklist'
  | 'code'
  | 'file'
  | 'map'
  | 'table'
  | 'timeline'
  | 'embed';

export type StickyColorKey = 'amber' | 'rose' | 'mint' | 'sky' | 'violet' | 'slate';
export type ShapeKind = 'rounded' | 'rect' | 'ellipse' | 'diamond' | 'pill';
export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type EdgeStyleKind = 'curve' | 'straight' | 'orthogonal';
export type TextAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';

export interface StickyAttachment {
  assetId: string;
  name: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface StickyVoiceClip {
  assetId: string;
  durationMs: number;
  createdAt: number;
  engine?: string;
}

export interface TextColorSpan {
  start: number;
  end: number;
  color: string;
}

export interface StickyNodeData {
  text: string;
  color: StickyColorKey;
  fontSize: number;
  textColor?: string;
  textSpans?: TextColorSpan[];
  fill?: string;
  stroke?: string;
  textAlign?: TextAlign;
  verticalAlign?: VerticalAlign;
  attachments?: StickyAttachment[];
  voiceClips?: StickyVoiceClip[];
}

export interface TextNodeData {
  text: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  color: string;
  textSpans?: TextColorSpan[];
  fill?: string;
  stroke?: string;
  align: TextAlign;
  verticalAlign?: VerticalAlign;
}

export interface ShapeNodeData {
  shape: ShapeKind;
  text: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed';
  fontSize: number;
  textColor: string;
  textSpans?: TextColorSpan[];
  textAlign?: TextAlign;
  verticalAlign?: VerticalAlign;
}

export interface ImageNodeData {
  assetId: string;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  rounded: boolean;
  shadow: boolean;
}

export interface MarkdownNodeData {
  title: string;
  markdown: string;
  accent: string;
}

export interface LinkNodeData {
  url: string;
  title: string;
  note: string;
  accent: string;
}

export interface FrameNodeData {
  title: string;
  tint: string;
  border: string;
  accent: string;
}

export interface NoteRefNodeData {
  noteId: number;
  noteHash: string;
  title: string;
  excerpt: string;
  updatedAt: number;
  accent: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistNodeData {
  title: string;
  accent: string;
  items: ChecklistItem[];
}

export interface CodeNodeData {
  title: string;
  language: string;
  code: string;
  accent: string;
}

export interface FileNodeData {
  name: string;
  path: string;
  /** 拖入白板时内置加密保存的附件 ID（无本地路径依赖，原文件移动/删除后仍可 QuickLook 与打开） */
  assetId?: string;
  size: number;
  ext: string;
  isDir?: boolean;
  note: string;
  accent: string;
  /** PDF 总页数（由原生 PDFKit 解析缓存） */
  pageCount?: number;
  /** PDF 上次阅读页码（1-based） */
  lastPage?: number;
}

export interface PdfPageDim {
  w: number;
  h: number;
}

export interface PdfOutlineEntry {
  title: string;
  page: number;
  depth: number;
}

export interface PdfDocumentMeta {
  pageCount: number;
  title: string;
  pages: PdfPageDim[];
  outline: PdfOutlineEntry[];
}

export interface WhiteboardPdfOpenRequest {
  nodeId: string;
  assetId?: string;
  path?: string;
  name: string;
  page?: number;
}

export interface WhiteboardNotePreviewRequest {
  nodeId: string;
  noteId: number;
  noteHash?: string;
  title?: string;
}

export type MapStyleKind = 'dark' | 'normal' | 'whitesmoke' | 'darkblue' | 'satellite';

export interface MapMarkerItem {
  id: string;
  lng: number;
  lat: number;
  title: string;
  note?: string;
  color: string;
  createdAt: number;
}

export interface MapPathItem {
  id: string;
  kind: 'polyline' | 'polygon';
  title: string;
  color: string;
  points: Array<[number, number]>;
  createdAt: number;
}

export interface MapNodeData {
  title: string;
  accent: string;
  center: [number, number];
  zoom: number;
  mapStyle: MapStyleKind;
  showTraffic?: boolean;
  markers: MapMarkerItem[];
  paths: MapPathItem[];
}

export type TableColumnType = 'text' | 'number' | 'tag' | 'check';

export interface TableColumnDef {
  id: string;
  name: string;
  type: TableColumnType;
  width?: number;
}

export interface TableRowItem {
  id: string;
  cells: Record<string, string>;
}

export interface TableNodeData {
  title: string;
  accent: string;
  columns: TableColumnDef[];
  rows: TableRowItem[];
  showSummary?: boolean;
}

export type TimelineOrientation = 'vertical' | 'horizontal';
export type TimelineItemStatus = 'todo' | 'doing' | 'done';

export interface TimelineItem {
  id: string;
  date: string;
  title: string;
  detail?: string;
  status: TimelineItemStatus;
  color: string;
}

export interface TimelineNodeData {
  title: string;
  accent: string;
  orientation: TimelineOrientation;
  items: TimelineItem[];
}

export interface EmbedNodeData {
  title: string;
  url: string;
  accent: string;
  description?: string;
  imageUrl?: string;
  blockedReason?: string;
}

export interface WhiteboardEmbedProbe {
  embeddable: boolean;
  blockReason: string;
  finalUrl: string;
  title: string;
  description: string;
  imageUrl: string;
}

export type WhiteboardNodeData =
  | StickyNodeData
  | TextNodeData
  | ShapeNodeData
  | ImageNodeData
  | MarkdownNodeData
  | LinkNodeData
  | FrameNodeData
  | NoteRefNodeData
  | ChecklistNodeData
  | CodeNodeData
  | FileNodeData
  | MapNodeData
  | TableNodeData
  | TimelineNodeData
  | EmbedNodeData
  | Record<string, any>;

export interface WhiteboardNode<T = any> {
  id: string;
  type: WhiteboardNodeType | string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  locked?: boolean;
  groupId?: string;
  data: T;
}

export interface WhiteboardEdge {
  id: string;
  fromNodeId: string;
  fromAnchor: AnchorSide;
  toNodeId: string;
  toAnchor: AnchorSide;
  style: EdgeStyleKind;
  color: string;
  strokeWidth: number;
  dashed: boolean;
  arrowEnd: boolean;
  label?: string;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  opacity: number;
  points: StrokePoint[];
}

export interface WhiteboardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface WhiteboardDoc {
  version: number;
  nodes: WhiteboardNode[];
  edges: WhiteboardEdge[];
  strokes: WhiteboardStroke[];
  settings: {
    showGrid: boolean;
  };
}

export const QUICK_STICKY_BOARD_ID = '__quick_sticky_board__';

export interface WhiteboardSummary {
  id: string;
  title: string;
  kind?: 'normal' | 'quick_sticky' | string;
  pinned: boolean;
  node_count: number;
  thumbnail: string;
  created_at: number;
  updated_at: number;
}

export interface QuickStickyNodeData {
  id: string;
  text: string;
  color: StickyColorKey;
  font_size: number;
  attachments?: StickyAttachment[];
  voice_clips?: StickyVoiceClip[];
}

export interface QuickStickyNodeSummary extends QuickStickyNodeData {
  title: string;
}

export interface QuickStickyShortcutConfig {
  enabled: boolean;
  shortcut: string;
}

export interface WhiteboardRecord extends WhiteboardSummary {
  viewport_json: string;
  doc_json: string;
}

export interface WhiteboardAssetMeta {
  asset_id: string;
  mime: string;
  byte_size: number;
}

export interface WhiteboardAssetData {
  asset_id: string;
  mime: string;
  base64: string;
}

export interface WhiteboardGcResult {
  scanned: number;
  removed: number;
  freed_bytes: number;
}

export interface WhiteboardSearchHit {
  boardId: string;
  boardTitle: string;
  isQuickSticky: boolean;
  nodeId: string | null;
  nodeType: string;
  matchSource: 'board' | 'text' | 'ocr' | string;
  snippet: string;
  updatedAt: number;
}

export interface WhiteboardTransferResult {
  movedCount: number;
  targetBoardId: string;
  targetBoardTitle: string;
  sourceNodeCount: number;
  targetNodeCount: number;
}

export interface WhiteboardSnapshotSummary {
  id: string;
  boardId: string;
  label: string;
  nodeCount: number;
  createdAt: number;
}

export interface WhiteboardExportPackageResult {
  savedPath: string;
  assetCount: number;
  byteSize: number;
}

export interface WhiteboardLinkMeta {
  title: string;
  description: string;
}

export interface WhiteboardLocalFileMeta {
  name: string;
  path: string;
  size: number;
  ext: string;
  isDir: boolean;
  exists: boolean;
}

import {i18nT} from '../../share/i18n';

export interface StickyPalette {
  key: StickyColorKey;
  labelKey: string;
  readonly label: string;
  appearance: 'light' | 'dark';
  bg: string;
  flatFill: string;
  border: string;
  text: string;
  swatch: string;
}

export const STICKY_PALETTES: Record<StickyColorKey, StickyPalette> = {
  amber: {
    key: 'amber',
    labelKey: 'whiteboard.palette.sticky.amber',
    get label() { return i18nT(this.labelKey); },
    appearance: 'light',
    bg: 'linear-gradient(165deg, #FFF7D6 0%, #FDECA8 100%)',
    flatFill: '#FEF1BF',
    border: 'rgba(15, 23, 42, .08)',
    text: '#292113',
    swatch: '#F7C948',
  },
  rose: {
    key: 'rose',
    labelKey: 'whiteboard.palette.sticky.rose',
    get label() { return i18nT(this.labelKey); },
    appearance: 'light',
    bg: 'linear-gradient(165deg, #FFEBF1 0%, #FCD6E3 100%)',
    flatFill: '#FDE1EA',
    border: 'rgba(15, 23, 42, .08)',
    text: '#361723',
    swatch: '#F47EA1',
  },
  mint: {
    key: 'mint',
    labelKey: 'whiteboard.palette.sticky.mint',
    get label() { return i18nT(this.labelKey); },
    appearance: 'light',
    bg: 'linear-gradient(165deg, #E8FBF1 0%, #CFF5E1 100%)',
    flatFill: '#DBF8E9',
    border: 'rgba(15, 23, 42, .08)',
    text: '#133024',
    swatch: '#4AD29E',
  },
  sky: {
    key: 'sky',
    labelKey: 'whiteboard.palette.sticky.sky',
    get label() { return i18nT(this.labelKey); },
    appearance: 'light',
    bg: 'linear-gradient(165deg, #EAF4FF 0%, #D3E8FF 100%)',
    flatFill: '#DFEEFF',
    border: 'rgba(15, 23, 42, .08)',
    text: '#142A44',
    swatch: '#60B2F7',
  },
  violet: {
    key: 'violet',
    labelKey: 'whiteboard.palette.sticky.violet',
    get label() { return i18nT(this.labelKey); },
    appearance: 'light',
    bg: 'linear-gradient(165deg, #F3EEFF 0%, #E4DAFF 100%)',
    flatFill: '#ECE4FF',
    border: 'rgba(15, 23, 42, .08)',
    text: '#271C44',
    swatch: '#A589FA',
  },
  slate: {
    key: 'slate',
    labelKey: 'whiteboard.palette.sticky.slate',
    get label() { return i18nT(this.labelKey); },
    appearance: 'dark',
    bg: 'linear-gradient(165deg, #2A2E39 0%, #222630 100%)',
    flatFill: '#262A34',
    border: 'rgba(255, 255, 255, .12)',
    text: '#EEF2FA',
    swatch: '#7E8DA6',
  },
};

export const FRAME_PALETTES = [
  {labelKey: 'whiteboard.palette.frame.slate', get label() { return i18nT(this.labelKey); }, tint: 'rgba(148, 163, 184, 0.06)', border: 'rgba(148, 163, 184, 0.28)', accent: '#94A3B8'},
  {labelKey: 'whiteboard.palette.frame.sky', get label() { return i18nT(this.labelKey); }, tint: 'rgba(92, 184, 246, 0.07)', border: 'rgba(92, 184, 246, 0.34)', accent: '#5CB8F6'},
  {labelKey: 'whiteboard.palette.frame.mint', get label() { return i18nT(this.labelKey); }, tint: 'rgba(74, 210, 162, 0.07)', border: 'rgba(74, 210, 162, 0.34)', accent: '#4AD2A2'},
  {labelKey: 'whiteboard.palette.frame.amber', get label() { return i18nT(this.labelKey); }, tint: 'rgba(245, 184, 65, 0.07)', border: 'rgba(245, 184, 65, 0.34)', accent: '#F5B841'},
  {labelKey: 'whiteboard.palette.frame.rose', get label() { return i18nT(this.labelKey); }, tint: 'rgba(244, 114, 155, 0.07)', border: 'rgba(244, 114, 155, 0.34)', accent: '#F4729B'},
  {labelKey: 'whiteboard.palette.frame.violet', get label() { return i18nT(this.labelKey); }, tint: 'rgba(167, 139, 250, 0.08)', border: 'rgba(167, 139, 250, 0.34)', accent: '#A78BFA'},
];

export const SHAPE_SWATCHES = [
  {labelKey: 'whiteboard.palette.shape.translucent', get label() { return i18nT(this.labelKey); }, fill: 'rgba(35, 42, 56, 0.72)', stroke: '#60A5FA'},
  {labelKey: 'whiteboard.palette.shape.sky', get label() { return i18nT(this.labelKey); }, fill: 'rgba(56, 139, 253, 0.22)', stroke: '#5CB8F6'},
  {labelKey: 'whiteboard.palette.shape.mint', get label() { return i18nT(this.labelKey); }, fill: 'rgba(16, 185, 129, 0.2)', stroke: '#4AD2A2'},
  {labelKey: 'whiteboard.palette.shape.amber', get label() { return i18nT(this.labelKey); }, fill: 'rgba(245, 158, 11, 0.2)', stroke: '#F5B841'},
  {labelKey: 'whiteboard.palette.shape.rose', get label() { return i18nT(this.labelKey); }, fill: 'rgba(244, 63, 94, 0.2)', stroke: '#F4729B'},
  {labelKey: 'whiteboard.palette.shape.violet', get label() { return i18nT(this.labelKey); }, fill: 'rgba(139, 92, 246, 0.22)', stroke: '#A78BFA'},
  {labelKey: 'whiteboard.palette.shape.outline', get label() { return i18nT(this.labelKey); }, fill: 'transparent', stroke: '#CBD5E1'},
];

export const EDGE_COLORS = [
  '#7FA6D8',
  '#5CB8F6',
  '#4AD2A2',
  '#F5B841',
  '#F4729B',
  '#A78BFA',
  '#E2E8F0',
];

export const TEXT_COLORS = [
  '#EDF2FA',
  '#93C5FD',
  '#6EE7B7',
  '#FCD34D',
  '#F9A8D4',
  '#C4B5FD',
  '#94A3B8',
];

export const NODE_TEXT_COLORS = [
  '#1E293B',
  '#64748B',
  '#FFFFFF',
  '#EF4444',
  '#F59E0B',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
];

export const NODE_FILL_COLORS = [
  {value: 'rgba(35, 42, 56, 0.82)', swatch: '#333B4B', labelKey: 'whiteboard.palette.shape.translucent'},
  {value: 'rgba(255, 255, 255, 0.92)', swatch: '#F8FAFC', labelKey: 'whiteboard.palette.fill.white'},
  {value: 'rgba(56, 139, 253, 0.22)', swatch: '#5CB8F6', labelKey: 'whiteboard.palette.shape.sky'},
  {value: 'rgba(16, 185, 129, 0.20)', swatch: '#4AD2A2', labelKey: 'whiteboard.palette.shape.mint'},
  {value: 'rgba(245, 158, 11, 0.22)', swatch: '#F5B841', labelKey: 'whiteboard.palette.shape.amber'},
  {value: 'rgba(244, 63, 94, 0.20)', swatch: '#F4729B', labelKey: 'whiteboard.palette.shape.rose'},
  {value: 'rgba(139, 92, 246, 0.22)', swatch: '#A78BFA', labelKey: 'whiteboard.palette.shape.violet'},
];

export const NODE_BORDER_COLORS = [
  '#475569',
  '#CBD5E1',
  '#5CB8F6',
  '#4AD2A2',
  '#F5B841',
  '#F4729B',
  '#A78BFA',
  '#EF4444',
];

export const PEN_COLORS = [
  '#F43F5E',
  '#F59E0B',
  '#38BDF8',
  '#34D399',
  '#A78BFA',
  '#F8FAFC',
];

export const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'rust',
  'python',
  'go',
  'sql',
  'bash',
  'json',
  'css',
  'html',
];

export interface MigratedFlowchartItem {
  flowchartId: number;
  flowchartKey: string;
  boardId: string;
  title: string;
  nodeCount: number;
  edgeCount: number;
  status: 'migrated' | 'updated' | 'skipped' | string;
}

export interface FlowchartMigrationReport {
  totalFlowcharts: number;
  migratedCount: number;
  updatedCount: number;
  skippedCount: number;
  items: MigratedFlowchartItem[];
}

export function createEmptyDoc(): WhiteboardDoc {
  return {
    version: 1,
    nodes: [],
    edges: [],
    strokes: [],
    settings: {showGrid: true},
  };
}
