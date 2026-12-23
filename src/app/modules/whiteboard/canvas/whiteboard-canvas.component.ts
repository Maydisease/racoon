import {ThemeService} from '../../../share/theme/theme.service';
import {I18nService} from '../../../share/i18n';
import {Subscription} from 'rxjs';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {CdkContextMenuTrigger} from '@angular/cdk/menu';
import {shell} from '@tauri-apps/api';
import {readText as readSystemClipboardText} from '@tauri-apps/api/clipboard';
import {open as tauriOpenDialog, save as tauriSaveDialog} from '@tauri-apps/api/dialog';
import {UnlistenFn} from '@tauri-apps/api/event';
import {appWindow} from '@tauri-apps/api/window';
import {MenuDataItem} from '../../../share/components/contextMenu/contextMenu.component';
import {
  getDeepActiveElement,
  hasBlockingOverlay,
  isEditableKeyboardEvent,
  isTextEditableElement,
} from '../../../share/utils/keyboard.util';
import {
  ImageLightboxService,
  LightboxImageItem,
  LightboxSourceRect,
} from '../../../share/components/imageLightbox/image-lightbox.service';
import {PopConfirmDirective} from '../../../share/directives/pop-confirm.directive';
import {
  applyColorToRange,
  colorsEqual,
  contrastRatio,
  inspectNodeTextColors,
  inspectRangeTextColors,
  parseCssColorRgb,
  relativeLuminance,
} from '../whiteboard-rich-text.util';
import {WhiteboardTextSelectionService} from '../widgets/wb-rich-text.component';
import {
  applyWhiteboardHistoryDelta,
  computeWhiteboardHistoryDelta,
  WhiteboardHistoryDelta,
} from '../whiteboard-history';
import {
  AnchorSide,
  ChecklistNodeData,
  CODE_LANGUAGES,
  CodeNodeData,
  EDGE_COLORS,
  EdgeStyleKind,
  EmbedNodeData,
  FileNodeData,
  FRAME_PALETTES,
  FrameNodeData,
  ImageNodeData,
  LinkNodeData,
  MapNodeData,
  MarkdownNodeData,
  NODE_BORDER_COLORS,
  NODE_FILL_COLORS,
  NODE_TEXT_COLORS,
  NoteRefNodeData,
  PEN_COLORS,
  SHAPE_SWATCHES,
  ShapeKind,
  ShapeNodeData,
  STICKY_PALETTES,
  StickyColorKey,
  StickyNodeData,
  TableNodeData,
  TEXT_COLORS,
  TextNodeData,
  TimelineNodeData,
  WhiteboardDoc,
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardNotePreviewRequest,
  WhiteboardPdfOpenRequest,
  WhiteboardRecord,
  WhiteboardSnapshotSummary,
  WhiteboardStroke,
  WhiteboardSummary,
  WhiteboardViewport,
  createEmptyDoc,
} from '../whiteboard.types';
import {WhiteboardApi} from '../whiteboard.api';
import {BoardCollabPeerView} from '../whiteboard-collab.service';
import {MAP_STYLE_OPTIONS} from '../amap.service';
import {
  VoiceLiveUpdate,
  VoiceService,
  formatVoiceDuration,
  mergeVoiceText,
} from '../voice.service';
import {compileNodesToRacoonNote} from '../whiteboard-note-compiler';
import {WHITEBOARD_TEMPLATES, WhiteboardTemplatePreset} from '../whiteboard-templates';
import {resolveFileAccent} from '../widgets/file-widget.component';
import {getWidgetDefinition} from '../whiteboard-widget.registry';
import {WhiteboardAssetService} from '../whiteboard-asset.service';
import {WhiteboardExportService} from '../whiteboard-export.service';
import {PickedNotePayload} from './whiteboard-note-picker.component';
import {WhiteboardSpatialIndex} from './whiteboard-spatial-index';
import {
  LaserTrailPoint,
  LiveDragEdge,
  SnapGuide,
  buildOrthogonalPoints,
  drawLiveEdgesLayer,
  drawStrokesAndGuidesLayer,
  drawWorldLodLayer,
  orthogonalPointsMidpoint,
  orthogonalPointsToSvgPath,
} from './whiteboard-canvas-renderer';
import {WhiteboardMinimapComponent} from './whiteboard-minimap.component';

type CanvasTool = 'select' | 'pan' | 'pen' | 'highlighter' | 'eraser' | 'laser';
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type AlignKind = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'distH' | 'distV';

interface MarqueeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ConnectingState {
  fromNodeId: string;
  fromAnchor: AnchorSide;
  fromX: number;
  fromY: number;
  curX: number;
  curY: number;
  hoverNodeId: string | null;
  hoverAnchor: AnchorSide | null;
}

interface VisibleEdgeView {
  edge: WhiteboardEdge;
  pathD: string;
  arrowPoints: string;
  mid: {x: number; y: number};
}

/** O(1) structural-sharing snapshot — shares immutable object references of untouched nodes/edges/strokes */
interface HistorySnapshot {
  nodes: WhiteboardNode[];
  edges: WhiteboardEdge[];
  strokes: WhiteboardStroke[];
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4.0;
const SNAP_THRESHOLD_PX = 6;
const MAX_HISTORY = 80;
const DOM_ENTER_LOD = 72;
const DOM_EXIT_LOD = 56;

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

@Component({
  selector: 'wb-canvas',
  providers: [WhiteboardTextSelectionService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './whiteboard-canvas.component.html',
  styleUrls: ['./whiteboard-canvas.component.scss'],
})
export class WhiteboardCanvasComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() boardId = '';
  @Input() isActiveBoard = false;
  @Input() boardTitle = '';
  @Input() doc: WhiteboardDoc = createEmptyDoc();
  @Input() viewport: WhiteboardViewport = {x: 0, y: 0, zoom: 1};
  @Input() availableBoards: WhiteboardSummary[] = [];
  @Input() collabPeers: BoardCollabPeerView[] = [];

  @Output() docChange = new EventEmitter<WhiteboardDoc>();
  @Output() viewportChange = new EventEmitter<WhiteboardViewport>();
  @Output() cursorMove = new EventEmitter<{
    x: number;
    y: number;
    editing: boolean;
    tool: string;
    selectedIds: string[];
  }>();
  @Output() openNote = new EventEmitter<{noteId: number; noteHash: string}>();
  @Output() boardsMutated = new EventEmitter<void>();
  @Output() presentModeChange = new EventEmitter<boolean>();
  @Output() boardRestored = new EventEmitter<WhiteboardRecord>();

  @ViewChild('stageRef', {static: true}) stageRef!: ElementRef<HTMLDivElement>;
  @ViewChild('worldRef', {static: true}) worldRef!: ElementRef<HTMLDivElement>;
  @ViewChild('gridCanvasRef', {static: true}) gridCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('worldCanvasRef', {static: true}) worldCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('strokesCanvasRef', {static: true}) strokesCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('minimapRef') minimapRef?: WhiteboardMinimapComponent;
  @ViewChild('fileInputRef') fileInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('searchInputRef') searchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('resizeBadgeRef') resizeBadgeRef?: ElementRef<HTMLDivElement>;
  @ViewChild('ctxAnchor', {static: true}) ctxAnchor!: ElementRef<HTMLDivElement>;
  @ViewChild('ctxTrigger', {static: true}) ctxTrigger!: CdkContextMenuTrigger;

  readonly stickyPaletteList = Object.values(STICKY_PALETTES);
  readonly framePalettes = FRAME_PALETTES;
  readonly shapeSwatches = SHAPE_SWATCHES;
  readonly nodeTextColors = NODE_TEXT_COLORS;
  readonly nodeFillColors = NODE_FILL_COLORS;
  readonly nodeBorderColors = NODE_BORDER_COLORS;
  readonly edgeColors = EDGE_COLORS;
  readonly textColors = TEXT_COLORS;
  readonly penColors = PEN_COLORS;
  readonly codeLanguages = CODE_LANGUAGES;
  readonly mapStyleOptions = MAP_STYLE_OPTIONS;
  readonly penWidths = [2, 4, 7];
  readonly highlighterWidths = [14, 22, 32];
  readonly anchorSides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
  readonly resizeHandles: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  readonly shapeOptions: {kind: ShapeKind; labelKey: string; shortLabelKey: string}[] = [
    {kind: 'rounded', labelKey: 'whiteboard.shape.rounded', shortLabelKey: 'whiteboard.shape.roundedShort'},
    {kind: 'rect', labelKey: 'whiteboard.shape.rect', shortLabelKey: 'whiteboard.shape.rectShort'},
    {kind: 'ellipse', labelKey: 'whiteboard.shape.ellipse', shortLabelKey: 'whiteboard.shape.ellipseShort'},
    {kind: 'diamond', labelKey: 'whiteboard.shape.diamond', shortLabelKey: 'whiteboard.shape.diamondShort'},
    {kind: 'pill', labelKey: 'whiteboard.shape.pill', shortLabelKey: 'whiteboard.shape.pillShort'},
  ];

  // Viewport-culled render lists (keeps DOM tiny even on 10,000+ node boards!)
  visibleDomNodes: WhiteboardNode[] = [];
  visibleEdgeViews: VisibleEdgeView[] = [];
  private domNodeIds = new Set<string>();
  private inCanvasLodMode = false;
  private readonly spatial = new WhiteboardSpatialIndex();

  tool: CanvasTool = 'select';
  spacePressed = false;
  isPanning = false;
  isDragOverFile = false;

  penColor = PEN_COLORS[0];
  penWidth = 3;
  highlighterColor = '#F59E0B';
  highlighterWidth = 22;
  activeStroke: WhiteboardStroke | null = null;

  stageWidth = 1000;
  stageHeight = 700;

  selectedNodeIds = new Set<string>();
  selectedEdgeId: string | null = null;
  hoveredNodeId: string | null = null;
  editingNodeId: string | null = null;
  editingEdgeId: string | null = null;

  openDockMenu:
    | 'shape'
    | 'insert'
    | 'export'
    | 'frames'
    | 'zoom'
    | 'insp-color'
    | 'insp-fg'
    | 'insp-bg'
    | 'insp-border'
    | 'insp-style'
    | 'insp-text'
    | 'insp-more'
    | 'multi-align'
    | null = null;
  private pendingFgOverwrite: {
    nodeId: string;
    nodeType: string;
    color: string;
  } | null = null;
  showMinimap = true;
  presentMode = false;
  presentFrameIndex = 0;
  focusedNodeId: string | null = null;
  transferPicker: {nodeIds: string[]; mode: 'move' | 'copy'; label: string} | null = null;
  transferring = false;
  snapshotsOpen = false;
  snapshotsLoading = false;
  snapshots: WhiteboardSnapshotSummary[] = [];
  readonly templates = WHITEBOARD_TEMPLATES;
  templatePickerOpen = false;
  shortcutsOpen = false;
  private templateInsertAtWorld: {x: number; y: number} | undefined = undefined;
  private laserTrail: LaserTrailPoint[] = [];
  private laserCursor: {x: number; y: number} | null = null;
  private laserDrawing = false;
  private laserRafId: number | null = null;
  private unlistenFileDrop: UnlistenFn | null = null;
  private unlistenVoice: UnlistenFn | null = null;
  private lastNativeDropTs = 0;

  // Live voice dictation onto a canvas sticky node
  voiceTargetNodeId: string | null = null;
  voiceSessionId = '';
  voiceBaseText = '';
  voiceEngineKey = 'whiteboard.voice.engine.live';
  voiceElapsedMs = 0;
  voiceMeterBars: number[] = Array(10).fill(18);
  private voiceSnapshot: HistorySnapshot | null = null;
  toastAction: {label: string; handler: () => void} | null = null;
  private cameraAnimRaf = 0;
  private focusPulseTimer: any = null;
  private lastDrawTool: 'pen' | 'highlighter' = 'pen';
  private menuCloseTimer: any = null;

  searchOpen = false;
  searchText = '';
  searchMatchIds: string[] = [];
  searchMatchIndex = 0;

  notePickerOpen = false;
  activePdfDrawer: WhiteboardPdfOpenRequest | null = null;
  activeNoteDrawer: WhiteboardNotePreviewRequest | null = null;
  private notePickerTargetNodeId: string | null = null;
  private notePickerAtWorld: {x: number; y: number} | undefined = undefined;

  marquee: MarqueeRect | null = null;
  snapGuides: SnapGuide[] = [];
  connecting: ConnectingState | null = null;
  resizingBadge: {text: string; x: number; y: number} | null = null;

  contextMenuData: MenuDataItem[] = [];
  toastText = '';
  private toastTimer: any = null;

  private undoStack: WhiteboardHistoryDelta[] = [];
  private redoStack: WhiteboardHistoryDelta[] = [];
  private nudgeUndoUntil = 0;
  private nudgeBaseSnapshot: HistorySnapshot | null = null;
  private lastEmittedDoc: WhiteboardDoc | null = null;
  private clipboardNodes: WhiteboardNode[] = [];
  private clipboardEdges: WhiteboardEdge[] = [];
  private clipboardRootIds: string[] = [];
  private pasteBump = 0;
  private lastCopyAt = 0;
  private lastCutAt = 0;
  private lastPasteEventAt = 0;
  private nativeEditShortcutHandler?: (action: 'c' | 'x' | 'v', pbChangeCount: number) => void;

  private resizeObserver: ResizeObserver | null = null;
  private gridBitmap: {
    width: number;
    height: number;
    dpr: number;
    zoom: number;
    offsetX: number;
    phaseY: number;
  } | null = null;
  private gridDotRow: HTMLCanvasElement | null = null;
  private worldTransformPending = false;
  private frameRafId: number | null = null;
  private dirtyGrid = true;
  private dirtyWorldLod = true;
  private dirtyStrokes = true;
  private dirtyMinimap = true;
  private worldCanvasHasContent = false;
  private strokesCanvasHasContent = false;
  private viewportEmitTimer: any = null;
  private reconcileTimer: any = null;
  private isZoomingActive = false;
  private isFastScrolling = false;
  private panVelocityPx = 0;
  private lastPanSampleMs = 0;
  private lastReconcileMs = 0;
  private pendingDomHydration: WhiteboardNode[] | null = null;
  private hydrateRafId: number | null = null;
  private liveDragEdges: LiveDragEdge[] = [];

  private panSession: {startX: number; startY: number; origX: number; origY: number} | null = null;
  private dragSession: {
    startWorldX: number;
    startWorldY: number;
    origins: Map<string, {x: number; y: number}>;
    domEls: Map<string, HTMLElement>;
    affectedEdges: Array<{
      edge: WhiteboardEdge;
      fromBase: {x: number; y: number};
      toBase: {x: number; y: number};
      fromDragged: boolean;
      toDragged: boolean;
      groupEl: SVGGElement;
      labelEl: HTMLElement | null;
      labelBase: {x: number; y: number};
    }>;
    edgesHidden: boolean;
    lastDx: number;
    lastDy: number;
    moved: boolean;
    drillCandidateNodeId?: string;
    promoteGroupOnDrag?: string;
    clearSelectionOnClick?: boolean;
    liveGroupContext?: {
      staticMinX: number;
      staticMinY: number;
      staticMaxX: number;
      staticMaxY: number;
      dragged: Array<{origX: number; origY: number; width: number; height: number}>;
      boundsEls: HTMLElement[];
      pad: number;
    };
    frameDrop?: {
      dragCenterX: number;
      dragCenterY: number;
      dragW: number;
      dragH: number;
      isDraggingFrame: boolean;
      frames: Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
        zIndex: number;
        domEl: HTMLElement | null;
      }>;
      activeFrameId: string | null;
      activeFrameEl: HTMLElement | null;
      activeFrameZ: number;
    };
    snapshot: HistorySnapshot;
  } | null = null;
  private lastGroupDrillTime = 0;
  private lastGroupDrillNodeId: string | null = null;
  private resizeSession: {
    nodeId: string;
    handle: ResizeHandle;
    startWorldX: number;
    startWorldY: number;
    stageLeft: number;
    stageTop: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    curX: number;
    curY: number;
    curW: number;
    curH: number;
    minW: number;
    minH: number;
    aspectLocked: boolean;
    domEl: HTMLElement | null;
    pendingClientX: number;
    pendingClientY: number;
    pendingShift: boolean;
    hasPendingFrame: boolean;
    liveGroupContext?: {
      staticMinX: number;
      staticMinY: number;
      staticMaxX: number;
      staticMaxY: number;
      boundsEls: HTMLElement[];
      pad: number;
    };
    affectedEdges: Array<{
      edge: WhiteboardEdge;
      fromNode: WhiteboardNode;
      toNode: WhiteboardNode;
      groupEl: SVGGElement;
      labelEl: HTMLElement | null;
      labelBase: {x: number; y: number};
    }>;
    edgesHidden: boolean;
    moved: boolean;
    snapshot: HistorySnapshot;
  } | null = null;
  private resizeRafId: number | null = null;
  private groupResizeSession: {
    handle: 'nw' | 'ne' | 'sw' | 'se';
    startWorldX: number;
    startWorldY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    curX: number;
    curY: number;
    curW: number;
    curH: number;
    pad: number;
    members: Array<{
      id: string;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      minW: number;
      minH: number;
      curX: number;
      curY: number;
      curW: number;
      curH: number;
      domEl: HTMLElement | null;
    }>;
    memberById: Map<
      string,
      {curX: number; curY: number; curW: number; curH: number}
    >;
    boundsEls: HTMLElement[];
    affectedEdges: Array<{
      edge: WhiteboardEdge;
      fromNode: WhiteboardNode;
      toNode: WhiteboardNode;
      groupEl: SVGGElement;
      labelEl: HTMLElement | null;
      labelBase: {x: number; y: number};
    }>;
    edgesHidden: boolean;
    moved: boolean;
    snapshot: HistorySnapshot;
  } | null = null;
  private marqueeSession: {
    startScreenX: number;
    startScreenY: number;
    additive: boolean;
    baseSelected: Set<string>;
  } | null = null;
  private eraseSession: {
    snapshot: HistorySnapshot;
    erasedAny: boolean;
  } | null = null;

  private gestureLastScale = 1;
  private lastBoardId = '';
  private boundWheel = (e: WheelEvent) => this.onWheel(e);
  private boundGestureStart = (e: any) => this.onGestureStart(e);
  private boundGestureChange = (e: any) => this.onGestureChange(e);
  private boundGestureEnd = (e: any) => this.onGestureEnd(e);
  private boundPointerMove = (e: PointerEvent) => this.onGlobalPointerMove(e);
  private boundPointerUp = (e: PointerEvent) => this.onGlobalPointerUp(e);
  private dprMediaQuery: MediaQueryList | null = null;
  private boundDprChange = () => {
    this.syncCanvasSizes();
    this.requestCanvasFrame(true, true, true);
    this.dirtyMinimap = true;
    this.watchDevicePixelRatio();
  };

  private isDestroyed = false;

  constructor(
    private theme: ThemeService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private router: Router,
    private api: WhiteboardApi,
    private assetService: WhiteboardAssetService,
    private exportService: WhiteboardExportService,
    private voice: VoiceService,
    private imageLightboxService: ImageLightboxService,
    private i18n: I18nService,
    private textSelection: WhiteboardTextSelectionService,
  ) {}

  private canAcceptFileDrop(): boolean {
    if (this.isDestroyed || !this.isActiveBoard || !this.boardId) return false;
    if (!this.router.url.startsWith('/whiteboard')) return false;
    const stage = this.stageRef?.nativeElement;
    if (!stage || !stage.isConnected || !stage.offsetParent) return false;
    const rect = stage.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isActiveBoard'] && !this.isActiveBoard && this.isDragOverFile) {
      this.isDragOverFile = false;
    }
    if (changes['boardId'] && this.boardId !== this.lastBoardId) {
      this.lastBoardId = this.boardId;
      this.selectedNodeIds = new Set();
      this.selectedEdgeId = null;
      this.editingNodeId = null;
      this.editingEdgeId = null;
      this.openDockMenu = null;
      this.searchOpen = false;
      this.searchText = '';
      this.searchMatchIds = [];
      this.undoStack = [];
      this.redoStack = [];
      this.nudgeBaseSnapshot = null;
      this.lastEmittedDoc = null;
      this.transferPicker = null;
      this.snapshotsOpen = false;
      this.templatePickerOpen = false;
      this.shortcutsOpen = false;
      if (this.voiceTargetNodeId) {
        void this.cancelCanvasVoice();
      }
      this.clearLaserTrail();
      if (this.presentMode) {
        this.presentMode = false;
        this.presentModeChange.emit(false);
      }
      this.cancelCameraAnimation();
      this.imageLightboxService.close(this);
      this.activePdfDrawer = null;
      this.activeNoteDrawer = null;
      this.spatial.sync(this.doc.nodes, this.doc.edges, this.doc.strokes || [], true);
      this.reconcileVisibleDom(true);
      this.requestCanvasFrame(true, true, true);
      return;
    }
    if (changes['doc']) {
      // Skip self-echo when parent feeds back the exact doc reference we just emitted locally (prevents full repaint flash!)
      if (this.doc === this.lastEmittedDoc) {
        return;
      }
      this.spatial.sync(this.doc.nodes, this.doc.edges, this.doc.strokes || []);
      // Prune stale selection / editing states if a remote collab peer deleted those nodes/edges
      if (this.selectedNodeIds.size > 0) {
        let pruned = false;
        const nextSel = new Set<string>();
        for (const id of this.selectedNodeIds) {
          if (this.spatial.nodeById.has(id)) {
            nextSel.add(id);
          } else {
            pruned = true;
          }
        }
        if (pruned) this.selectedNodeIds = nextSel;
      }
      if (this.editingNodeId && !this.spatial.nodeById.has(this.editingNodeId)) {
        this.editingNodeId = null;
      }
      if (this.selectedEdgeId && !(this.doc.edges || []).some((e) => e.id === this.selectedEdgeId)) {
        this.selectedEdgeId = null;
      }
      if (this.editingEdgeId && !(this.doc.edges || []).some((e) => e.id === this.editingEdgeId)) {
        this.editingEdgeId = null;
      }
      this.reconcileVisibleDom(true);
      this.requestCanvasFrame(true, true, true);
    }
    if (changes['viewport']) {
      this.applyWorldTransformDirect();
      this.reconcileVisibleDom(false);
      this.requestCanvasFrame(true, true, true);
    }
  }

  private themeSubscription?: Subscription;
  private textSelSubscription?: Subscription;
  private gridDot = '';
  private distantGridDot = '';
  private lodSurface?: string;
  private lodText?: string;
  private inspectorSurfaceLum = 0.008;

  ngAfterViewInit(): void {
    this.themeSubscription = this.theme.theme$.subscribe(() => {
      const style = getComputedStyle(document.documentElement);
      this.gridDot = style.getPropertyValue('--rc-wb-dot').trim();
      this.distantGridDot = style.getPropertyValue('--rc-wb-dot-far').trim();
      this.lodSurface = style.getPropertyValue('--rc-raised').trim() || undefined;
      this.lodText = style.getPropertyValue('--rc-ink').trim() || undefined;
      const layerRgb = parseCssColorRgb(style.getPropertyValue('--rc-layer-rgb').trim());
      this.inspectorSurfaceLum = layerRgb ? relativeLuminance(layerRgb) : 0.008;
      this.gridBitmap = null;
      this.requestCanvasFrame(true, true, true);
    });
    this.textSelSubscription = this.textSelection.changed$.subscribe(() => {
      this.cdr.markForCheck();
    });
    const stage = this.stageRef.nativeElement;
    this.zone.runOutsideAngular(() => {
      stage.addEventListener('wheel', this.boundWheel, {passive: false});
      stage.addEventListener('gesturestart', this.boundGestureStart, {passive: false} as any);
      stage.addEventListener('gesturechange', this.boundGestureChange, {passive: false} as any);
      stage.addEventListener('gestureend', this.boundGestureEnd, {passive: false} as any);
      window.addEventListener('pointermove', this.boundPointerMove, {passive: true});
      window.addEventListener('pointerup', this.boundPointerUp);
      this.watchDevicePixelRatio();
    });

    appWindow
      .onFileDropEvent((event) => {
        if (!this.canAcceptFileDrop()) {
          if (this.isDragOverFile) {
            this.zone.run(() => {
              this.isDragOverFile = false;
              this.cdr.markForCheck();
            });
          }
          return;
        }
        this.zone.run(() => {
          if (event.payload.type === 'hover') {
            if (!this.isDragOverFile) {
              this.isDragOverFile = true;
              this.cdr.markForCheck();
            }
          } else if (event.payload.type === 'drop') {
            this.isDragOverFile = false;
            this.lastNativeDropTs = Date.now();
            this.cdr.markForCheck();
            const paths = event.payload.paths || [];
            if (paths.length) {
              void this.insertLocalFilePaths(paths);
            }
          } else {
            if (this.isDragOverFile) {
              this.isDragOverFile = false;
              this.cdr.markForCheck();
            }
          }
        });
      })
      .then((unlisten) => {
        if (this.isDestroyed) {
          unlisten();
          return;
        }
        this.unlistenFileDrop = unlisten;
      })
      .catch(() => {
        // running outside Tauri window (e.g. browser preview)
      });

    this.voice
      .onLiveUpdate((ev) => {
        if (this.isDestroyed) return;
        this.zone.run(() => this.handleCanvasVoiceUpdate(ev));
      })
      .then((unlisten) => {
        if (this.isDestroyed) {
          unlisten();
          return;
        }
        this.unlistenVoice = unlisten;
      })
      .catch(() => {});

    this.nativeEditShortcutHandler = (action: 'c' | 'x' | 'v', pbChangeCount: number) => {
      this.handleNativeEditShortcut(action, pbChangeCount);
    };
    (window as any).__racoonNativeEditShortcut = this.nativeEditShortcutHandler;

    this.resizeObserver = new ResizeObserver(() => {
      const sized = this.syncCanvasSizes();
      if (!sized) return;
      const changed = this.reconcileVisibleDom(true);
      this.requestCanvasFrame(true, true, true);
      if (changed) {
        this.zone.run(() => this.cdr.markForCheck());
      }
    });
    this.resizeObserver.observe(stage);
    const sized = this.syncCanvasSizes();
    this.spatial.sync(this.doc.nodes, this.doc.edges, this.doc.strokes || [], true);
    this.applyWorldTransformDirect();
    this.reconcileVisibleDom(true);
    this.requestCanvasFrame(true, true, true);
    this.cdr.detectChanges();
    if (!sized) {
      requestAnimationFrame(() => {
        if (this.syncCanvasSizes()) {
          const changed = this.reconcileVisibleDom(true);
          this.requestCanvasFrame(true, true, true);
          if (changed) {
            this.zone.run(() => this.cdr.markForCheck());
          }
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    if ((window as any).__racoonNativeEditShortcut === this.nativeEditShortcutHandler) {
      delete (window as any).__racoonNativeEditShortcut;
    }
    this.themeSubscription?.unsubscribe();
    this.textSelSubscription?.unsubscribe();
    this.isDragOverFile = false;
    this.imageLightboxService.close(this);
    this.cancelCameraAnimation();
    this.clearLaserTrail();
    if (this.webkitRepaintRaf1 !== null) {
      cancelAnimationFrame(this.webkitRepaintRaf1);
      this.webkitRepaintRaf1 = null;
    }
    if (this.webkitRepaintRaf2 !== null) {
      cancelAnimationFrame(this.webkitRepaintRaf2);
      this.webkitRepaintRaf2 = null;
    }
    if (this.unlistenFileDrop) {
      this.unlistenFileDrop();
      this.unlistenFileDrop = null;
    }
    if (this.voiceTargetNodeId) {
      void this.voice.cancel();
      this.voiceTargetNodeId = null;
    }
    if (this.unlistenVoice) {
      this.unlistenVoice();
      this.unlistenVoice = null;
    }
    if (this.focusPulseTimer) {
      clearTimeout(this.focusPulseTimer);
      this.focusPulseTimer = null;
    }
    const stage = this.stageRef?.nativeElement;
    if (stage) {
      stage.removeEventListener('wheel', this.boundWheel);
      stage.removeEventListener('gesturestart', this.boundGestureStart as any);
      stage.removeEventListener('gesturechange', this.boundGestureChange as any);
      stage.removeEventListener('gestureend', this.boundGestureEnd as any);
    }
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.unwatchDevicePixelRatio();
    this.resizeObserver?.disconnect();
    if (this.frameRafId !== null) cancelAnimationFrame(this.frameRafId);
    if (this.hydrateRafId !== null) cancelAnimationFrame(this.hydrateRafId);
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.menuCloseTimer) clearTimeout(this.menuCloseTimer);
    if (this.viewportEmitTimer) clearTimeout(this.viewportEmitTimer);
    if (this.reconcileTimer) clearTimeout(this.reconcileTimer);
  }

  // ==================== Computed getters ====================

  get worldTransform(): string {
    return `translate(${this.viewport.x}px, ${this.viewport.y}px) scale(${this.viewport.zoom})`;
  }

  get zoomPercent(): number {
    return Math.round(this.viewport.zoom * 100);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get isDrawTool(): boolean {
    return this.tool === 'pen' || this.tool === 'highlighter' || this.tool === 'eraser';
  }

  get isLaserTool(): boolean {
    return this.tool === 'laser';
  }

  get strokes(): WhiteboardStroke[] {
    return this.doc?.strokes || [];
  }

  get singleSelectedNode(): WhiteboardNode | null {
    if (this.selectedNodeIds.size !== 1) return null;
    const id = Array.from(this.selectedNodeIds)[0];
    return this.spatial.nodeById.get(id) ?? this.doc.nodes.find((n) => n.id === id) ?? null;
  }

  get selectedEdge(): WhiteboardEdge | null {
    if (!this.selectedEdgeId) return null;
    return this.doc.edges.find((e) => e.id === this.selectedEdgeId) ?? null;
  }

  get hasGroupedSelection(): boolean {
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id);
      if (n?.groupId) return true;
    }
    return false;
  }

  get isMultiSelected(): boolean {
    return this.selectedNodeIds.size > 1;
  }

  /**
   * 统一组 / 多选外包围框（Figma / Miro 风格）：
   * - 整组选中：单一紫色虚线外框 + 顶角组徽章
   * - 多选多个元素：单一蓝色外框
   * - 深入单选组内某一成员（⌥+单击或双击）：极淡虚线参考组框
   */
  get selectionBounds(): {
    x: number;
    y: number;
    width: number;
    height: number;
    kind: 'group' | 'multi' | 'group-context';
    label: string;
    count: number;
    followDrag: boolean;
    hitZIndex: number;
    groupId: string | null;
    allLocked: boolean;
  } | null {
    if (this.isDrawTool || this.isLaserTool || this.selectedNodeIds.size === 0) {
      return null;
    }

    let targetNodes: WhiteboardNode[] = [];
    let kind: 'group' | 'multi' | 'group-context';
    let label = '';
    let followDrag = true;
    let groupId: string | null = null;

    if (this.selectedNodeIds.size === 1) {
      const single = this.singleSelectedNode;
      if (!single?.groupId) return null;
      const members = this.doc.nodes.filter((n) => n.groupId === single.groupId);
      if (members.length <= 1) return null;
      targetNodes = members;
      kind = 'group-context';
      groupId = single.groupId;
      label = this.i18n.t('whiteboard.canvas.boundsGroupContext', {count: members.length});
      followDrag = false;
    } else {
      for (const id of this.selectedNodeIds) {
        const n = this.spatial.nodeById.get(id) ?? this.doc.nodes.find((item) => item.id === id);
        if (n) targetNodes.push(n);
      }
      if (targetNodes.length <= 1) return null;

      const firstGroupId = targetNodes[0].groupId;
      const sameGroup = Boolean(firstGroupId) && targetNodes.every((n) => n.groupId === firstGroupId);
      if (sameGroup) {
        kind = 'group';
        groupId = firstGroupId!;
        label = this.i18n.t('whiteboard.canvas.boundsGroup', {count: targetNodes.length});
      } else {
        kind = 'multi';
        label = this.i18n.t('whiteboard.canvas.boundsMulti', {count: targetNodes.length});
      }
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let allLocked = true;
    for (let i = 0; i < targetNodes.length; i++) {
      const n = targetNodes[i];
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
      if (n.zIndex < minZ) minZ = n.zIndex;
      if (!n.locked) allLocked = false;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

    const pad = 10;
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(24, maxX - minX + pad * 2),
      height: Math.max(24, maxY - minY + pad * 2),
      kind,
      label,
      count: targetNodes.length,
      followDrag,
      hitZIndex: Math.max(1, Number.isFinite(minZ) ? minZ : 1),
      groupId,
      allLocked,
    };
  }

  get isInteracting(): boolean {
    return Boolean(
      this.dragSession ||
        this.resizeSession ||
        this.groupResizeSession ||
        this.marquee ||
        this.connecting ||
        this.isPanning ||
        this.activeStroke ||
        this.eraseSession,
    );
  }

  get inspectorPos(): {left: number; top: number} | null {
    if (this.isInteracting || this.isDrawTool || this.isLaserTool) return null;
    const stage = this.stageRef?.nativeElement;
    if (!stage) return null;
    const w = this.stageWidth || stage.clientWidth;
    const h = this.stageHeight || stage.clientHeight;

    const node = this.singleSelectedNode;
    if (node) {
      const cx = (node.x + node.width / 2) * this.viewport.zoom + this.viewport.x;
      const frameHeadOffset = Math.round(36 * Math.max(0.75, this.viewport.zoom)) + 48;
      const topY = node.y * this.viewport.zoom + this.viewport.y - (node.type === 'frame' ? frameHeadOffset : 54);
      return {
        left: Math.max(200, Math.min(w - 200, cx)),
        top: Math.max(14, Math.min(h - 135, topY)),
      };
    }

    const edge = this.selectedEdge;
    if (edge) {
      const mid = this.getEdgeMidpoint(edge);
      if (!mid) return null;
      const sx = mid.x * this.viewport.zoom + this.viewport.x;
      const sy = mid.y * this.viewport.zoom + this.viewport.y - 52;
      return {
        left: Math.max(200, Math.min(w - 200, sx)),
        top: Math.max(14, Math.min(h - 135, sy)),
      };
    }

    return null;
  }

  isNodeSelected(node: WhiteboardNode): boolean {
    return this.selectedNodeIds.has(node.id);
  }

  isSingleSelected(node: WhiteboardNode): boolean {
    return this.selectedNodeIds.size === 1 && this.selectedNodeIds.has(node.id);
  }

  // ==================== Viewport Culling & Hybrid DOM/Canvas Reconciliation ====================

  private cancelDomHydration(): void {
    if (this.hydrateRafId !== null) {
      cancelAnimationFrame(this.hydrateRafId);
      this.hydrateRafId = null;
    }
    this.pendingDomHydration = null;
  }

  private nodeHydrationWeight(n: WhiteboardNode): number {
    if (
      n.type === 'code' ||
      n.type === 'markdown' ||
      n.type === 'image' ||
      n.type === 'checklist' ||
      n.type === 'map' ||
      n.type === 'table' ||
      n.type === 'embed'
    ) {
      return 4;
    }
    const text = n.data?.text;
    if (typeof text === 'string' && text.length > 4000) {
      return 4;
    }
    return 1;
  }

  private takeHydrationChunk(queue: WhiteboardNode[], budget = 4): WhiteboardNode[] {
    const out: WhiteboardNode[] = [];
    let spent = 0;
    while (queue.length > 0 && (out.length === 0 || spent < budget)) {
      const next = queue[0];
      const w = this.nodeHydrationWeight(next);
      if (out.length > 0 && spent + w > budget) break;
      out.push(queue.shift()!);
      spent += w;
    }
    return out;
  }

  private scheduleDomHydrationStep(): void {
    if (this.hydrateRafId !== null || !this.pendingDomHydration?.length) return;
    this.hydrateRafId = requestAnimationFrame(() => {
      this.hydrateRafId = null;
      if (!this.pendingDomHydration?.length || this.inCanvasLodMode) {
        this.pendingDomHydration = null;
        this.requestCanvasFrame(false, true, false);
        return;
      }
      // Weight-budgeted hydration: at most 1 heavy widget (code/md/image/checklist/mega-text) or 4 light cards per frame!
      const batch = this.takeHydrationChunk(this.pendingDomHydration, 4);
      this.visibleDomNodes = [...this.visibleDomNodes, ...batch];
      for (let i = 0; i < batch.length; i++) {
        this.domNodeIds.add(batch[i].id);
      }
      if (this.pendingDomHydration.length === 0) {
        this.pendingDomHydration = null;
      }
      this.rebuildVisibleEdgeViews();
      this.dirtyWorldLod = true;
      this.zone.run(() => this.cdr.markForCheck());
      this.requestCanvasFrame(false, true, false);
      if (this.pendingDomHydration?.length) {
        this.scheduleDomHydrationStep();
      }
    });
  }

  private reconcileVisibleDom(force: boolean): boolean {
    this.cancelDomHydration();
    this.spatial.sync(this.doc.nodes, this.doc.edges, this.doc.strokes || []);

    const zoom = this.viewport.zoom;
    const mountMargin = 240 / zoom;
    const keepMargin = 400 / zoom;
    const vpRect = {
      minX: -this.viewport.x / zoom - mountMargin,
      minY: -this.viewport.y / zoom - mountMargin,
      maxX: (this.stageWidth - this.viewport.x) / zoom + mountMargin,
      maxY: (this.stageHeight - this.viewport.y) / zoom + mountMargin,
    };
    const keepRect = {
      minX: -this.viewport.x / zoom - keepMargin,
      minY: -this.viewport.y / zoom - keepMargin,
      maxX: (this.stageWidth - this.viewport.x) / zoom + keepMargin,
      maxY: (this.stageHeight - this.viewport.y) / zoom + keepMargin,
    };

    const threshold = this.inCanvasLodMode ? DOM_EXIT_LOD : DOM_ENTER_LOD;
    const fitsEntireBoardInDom = this.doc.nodes.length <= DOM_ENTER_LOD;
    const inView = fitsEntireBoardInDom
      ? this.doc.nodes
      : this.spatial.queryRect(vpRect, Math.max(DOM_ENTER_LOD, DOM_EXIT_LOD) + 2);
    const prevLod = this.inCanvasLodMode;
    const keepLodDuringZoom =
      !fitsEntireBoardInDom &&
      this.isZoomingActive &&
      (prevLod || this.viewport.zoom < 0.65);
    const fastScrollLod = !fitsEntireBoardInDom && this.isFastScrolling;
    const overBudget = !fitsEntireBoardInDom && (inView.length > threshold || keepLodDuringZoom || fastScrollLod);
    this.inCanvasLodMode = overBudget;

    let nextDomNodes: WhiteboardNode[];
    if (overBudget) {
      // Canvas 2D LOD draws the massive/fast-scrolling field; DOM only mounts selected / editing / dragged nodes!
      const pinned = new Map<string, WhiteboardNode>();
      for (const id of this.selectedNodeIds) {
        const n = this.spatial.nodeById.get(id);
        if (n) pinned.set(id, n);
      }
      if (this.editingNodeId) {
        const n = this.spatial.nodeById.get(this.editingNodeId);
        if (n) pinned.set(n.id, n);
      }
      if (this.dragSession) {
        for (const id of this.dragSession.origins.keys()) {
          const n = this.spatial.nodeById.get(id);
          if (n) pinned.set(id, n);
        }
      }
      nextDomNodes = Array.from(pinned.values());
    } else {
      // Normal zoom: mount visible nodes + hysteresis keep-band for already mounted nodes so slight pan reversals don't churn DOM!
      const map = new Map<string, WhiteboardNode>();
      for (let i = 0; i < inView.length; i++) {
        map.set(inView[i].id, inView[i]);
      }
      if (!force && !prevLod) {
        for (let i = 0; i < this.visibleDomNodes.length; i++) {
          const prev = this.visibleDomNodes[i];
          if (map.has(prev.id)) continue;
          const live = this.spatial.nodeById.get(prev.id);
          if (
            live &&
            live.x + live.width >= keepRect.minX &&
            live.x <= keepRect.maxX &&
            live.y + live.height >= keepRect.minY &&
            live.y <= keepRect.maxY &&
            map.size < DOM_ENTER_LOD
          ) {
            map.set(live.id, live);
          }
        }
      }
      for (const id of this.selectedNodeIds) {
        if (!map.has(id)) {
          const n = this.spatial.nodeById.get(id);
          if (n) map.set(id, n);
        }
      }
      if (this.editingNodeId && !map.has(this.editingNodeId)) {
        const n = this.spatial.nodeById.get(this.editingNodeId);
        if (n) map.set(n.id, n);
      }
      nextDomNodes = Array.from(map.values());
    }

    // Progressive hydration whenever mounting > 4 brand-new DOM widgets during pan or exiting Canvas LOD
    // Canvas 2D seamlessly covers queued nodes so zero single-frame >20ms mount spikes ever occur!
    if (!force && !overBudget) {
      const existing = this.domNodeIds;
      const keepNow: WhiteboardNode[] = [];
      const toHydrate: WhiteboardNode[] = [];
      for (let i = 0; i < nextDomNodes.length; i++) {
        const n = nextDomNodes[i];
        if (existing.has(n.id) || this.selectedNodeIds.has(n.id) || n.id === this.editingNodeId) {
          keepNow.push(n);
        } else {
          toHydrate.push(n);
        }
      }
      let totalWeight = 0;
      for (let i = 0; i < toHydrate.length; i++) {
        totalWeight += this.nodeHydrationWeight(toHydrate[i]);
      }
      if (totalWeight > 4) {
        const initialChunk = this.takeHydrationChunk(toHydrate, 4);
        this.visibleDomNodes = [...keepNow, ...initialChunk];
        this.domNodeIds = new Set(this.visibleDomNodes.map((n) => n.id));
        this.pendingDomHydration = toHydrate;
        this.rebuildVisibleEdgeViews();
        this.dirtyWorldLod = true;
        this.scheduleDomHydrationStep();
        return true;
      }
    }

    // Check if DOM set actually changed (skip CD when panning within same visible set!)
    let changed = force || prevLod !== this.inCanvasLodMode || nextDomNodes.length !== this.visibleDomNodes.length;
    if (!changed) {
      for (let i = 0; i < nextDomNodes.length; i++) {
        if (nextDomNodes[i] !== this.visibleDomNodes[i]) {
          changed = true;
          break;
        }
      }
    }

    if (changed) {
      const nextIds = new Set(nextDomNodes.map((n) => n.id));
      let removedAnyNode = false;
      for (const oldId of this.domNodeIds) {
        if (!nextIds.has(oldId)) {
          removedAnyNode = true;
          break;
        }
      }
      this.visibleDomNodes = nextDomNodes;
      this.domNodeIds = nextIds;
      this.rebuildVisibleEdgeViews();
      this.dirtyWorldLod = true;
      if (removedAnyNode) {
        this.scheduleWebkitLayerRepaint();
      }
    }

    return changed;
  }

  private webkitRepaintRaf1: number | null = null;
  private webkitRepaintRaf2: number | null = null;

  /**
   * macOS WKWebView can retain stale drop-shadow / composited tile artifacts inside `.wb-world-clip`
   * when a DOM child with `box-shadow` is removed while `.wb-world` is stationary (`width: 0; height: 0`).
   * Briefly cycling the world transform layer (3D -> 2D) after DOM commit forces a clean tile repaint.
   */
  private scheduleWebkitLayerRepaint(): void {
    if (this.webkitRepaintRaf1 !== null) cancelAnimationFrame(this.webkitRepaintRaf1);
    if (this.webkitRepaintRaf2 !== null) cancelAnimationFrame(this.webkitRepaintRaf2);
    this.zone.runOutsideAngular(() => {
      this.webkitRepaintRaf1 = requestAnimationFrame(() => {
        this.webkitRepaintRaf1 = null;
        if (this.panSession || this.dragSession || this.resizeSession || this.isZoomingActive) return;
        this.applyWorldTransformDirect(true);
        this.webkitRepaintRaf2 = requestAnimationFrame(() => {
          this.webkitRepaintRaf2 = null;
          if (this.panSession || this.dragSession || this.resizeSession || this.isZoomingActive) return;
          this.applyWorldTransformDirect(false);
        });
      });
    });
  }

  private rebuildVisibleEdgeViews(): void {
    const rawEdges = this.inCanvasLodMode
      ? this.doc.edges.filter(
          (e) =>
            e.id === this.selectedEdgeId ||
            e.id === this.editingEdgeId ||
            (this.dragSession &&
              (this.dragSession.origins.has(e.fromNodeId) ||
                this.dragSession.origins.has(e.toNodeId))) ||
            (this.domNodeIds.has(e.fromNodeId) && this.domNodeIds.has(e.toNodeId)),
        )
      : this.spatial.queryVisibleEdges(this.visibleDomNodes, this.doc.edges);

    const views: VisibleEdgeView[] = [];
    for (let i = 0; i < rawEdges.length; i++) {
      const edge = rawEdges[i];
      const fromNode = this.spatial.nodeById.get(edge.fromNodeId);
      const toNode = this.spatial.nodeById.get(edge.toNodeId);
      if (!fromNode || !toNode) continue;
      const p1 = this.getAnchorPoint(fromNode, edge.fromAnchor);
      const p2 = this.getAnchorPoint(toNode, edge.toAnchor);
      let pathD: string;
      let mid: {x: number; y: number};
      if (edge.style === 'orthogonal') {
        const pts = buildOrthogonalPoints(p1.x, p1.y, edge.fromAnchor, p2.x, p2.y, edge.toAnchor);
        pathD = orthogonalPointsToSvgPath(pts, 8);
        mid = orthogonalPointsMidpoint(pts);
      } else {
        pathD = this.buildPath(p1.x, p1.y, edge.fromAnchor, p2.x, p2.y, edge.toAnchor, edge.style);
        mid = {x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5};
      }
      views.push({
        edge,
        pathD,
        arrowPoints: edge.arrowEnd ? this.computeArrowPoints(p1, p2, edge) : '',
        mid,
      });
    }
    this.visibleEdgeViews = views;
  }

  private scheduleReconcileThrottled(): void {
    // During active pinch-zoom or high-speed flick scrolling in Canvas LOD, skip Angular DOM reconciliation completely until settle!
    if (this.isZoomingActive || (this.isFastScrolling && this.inCanvasLodMode)) return;
    const now = performance.now();
    if (now - this.lastReconcileMs >= 95) {
      this.lastReconcileMs = now;
      const changed = this.reconcileVisibleDom(false);
      if (changed) {
        this.zone.run(() => this.cdr.markForCheck());
      }
      return;
    }
    if (!this.reconcileTimer) {
      this.reconcileTimer = setTimeout(() => {
        this.reconcileTimer = null;
        if (this.isZoomingActive || (this.isFastScrolling && this.inCanvasLodMode)) return;
        this.lastReconcileMs = performance.now();
        const changed = this.reconcileVisibleDom(false);
        if (changed) {
          this.zone.run(() => this.cdr.markForCheck());
        }
        this.requestCanvasFrame(false, true, true);
      }, 98);
    }
  }

  // ==================== Canvas 2D Layers (Grid + World LOD + Strokes/Guides) ====================

  private syncCanvasSizes(): boolean {
    const stage = this.stageRef?.nativeElement;
    if (!stage) return false;
    const rawW = Math.floor(stage.clientWidth);
    const rawH = Math.floor(stage.clientHeight);
    if (rawW < 2 || rawH < 2) {
      // Fallback to viewport estimate before first flex layout pass so initial culling never clips to 1x1
      if (typeof window !== 'undefined' && window.innerWidth > 100 && window.innerHeight > 100) {
        this.stageWidth = Math.max(this.stageWidth, window.innerWidth - 64);
        this.stageHeight = Math.max(this.stageHeight, window.innerHeight);
      }
      return false;
    }
    const dpr = window.devicePixelRatio || 1;
    this.stageWidth = rawW;
    this.stageHeight = rawH;
    const pw = Math.floor(rawW * dpr);
    const ph = Math.floor(rawH * dpr);

    for (const ref of [this.worldCanvasRef, this.strokesCanvasRef]) {
      const c = ref?.nativeElement;
      if (c && (c.width !== pw || c.height !== ph)) {
        c.width = pw;
        c.height = ph;
      }
    }
    return true;
  }

  private requestCanvasFrame(grid: boolean, worldLod: boolean, strokes: boolean): void {
    if (grid) this.dirtyGrid = true;
    if (worldLod) this.dirtyWorldLod = true;
    if (strokes) this.dirtyStrokes = true;
    if (this.frameRafId !== null) return;
    this.frameRafId = requestAnimationFrame(() => {
      this.frameRafId = null;
      this.flushCanvasFrame();
    });
  }

  private watchDevicePixelRatio(): void {
    this.unwatchDevicePixelRatio();
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const dpr = window.devicePixelRatio || 1;
    this.dprMediaQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
    this.dprMediaQuery.addEventListener?.('change', this.boundDprChange);
  }

  private unwatchDevicePixelRatio(): void {
    if (this.dprMediaQuery) {
      this.dprMediaQuery.removeEventListener?.('change', this.boundDprChange);
      this.dprMediaQuery = null;
    }
  }

  private flushCanvasFrame(): void {
    const dpr = window.devicePixelRatio || 1;
    const wc = this.worldCanvasRef?.nativeElement;
    if (
      wc &&
      this.stageWidth > 1 &&
      this.stageHeight > 1 &&
      (wc.width !== Math.floor(this.stageWidth * dpr) ||
        wc.height !== Math.floor(this.stageHeight * dpr))
    ) {
      this.syncCanvasSizes();
      this.dirtyGrid = true;
      this.dirtyWorldLod = true;
      this.dirtyStrokes = true;
      this.dirtyMinimap = true;
    }
    if (this.worldTransformPending) {
      this.applyWorldTransformDirect(true);
    }
    if (this.dirtyGrid) {
      this.dirtyGrid = false;
      this.drawGrid();
    }
    if (this.dirtyWorldLod) {
      this.dirtyWorldLod = false;
      const wctx = wc?.getContext('2d');
      if (wctx) {
        const hasLod =
          this.inCanvasLodMode ||
          Boolean(this.pendingDomHydration && this.pendingDomHydration.length > 0);
        const hasLiveEdges = this.liveDragEdges.length > 0;
        if (hasLod) {
          // Use spatial hash query when zoomed in enough (O(visible ~35) instead of scanning all 10,000 nodes!)
          let culledNodes: WhiteboardNode[] | undefined;
          let culledEdges: WhiteboardEdge[] | undefined;
          if (this.viewport.zoom >= 0.42 && this.doc.nodes.length > 180) {
            const z = this.viewport.zoom;
            const pad = 80 / z;
            culledNodes = this.spatial.queryRect({
              minX: -this.viewport.x / z - pad,
              minY: -this.viewport.y / z - pad,
              maxX: (this.stageWidth - this.viewport.x) / z + pad,
              maxY: (this.stageHeight - this.viewport.y) / z + pad,
            });
            culledEdges = this.spatial.queryVisibleEdges(culledNodes, this.doc.edges);
          }
          drawWorldLodLayer(
            wctx,
            this.doc.nodes,
            this.doc.edges,
            this.domNodeIds,
            this.spatial.nodeById,
            this.viewport,
            this.stageWidth,
            this.stageHeight,
            dpr,
            culledNodes,
            culledEdges,
            this.lodSurface,
            this.lodText,
          );
          if (hasLiveEdges) {
            drawLiveEdgesLayer(wctx, this.liveDragEdges, this.viewport, dpr, false, this.stageWidth, this.stageHeight);
          }
          this.worldCanvasHasContent = true;
        } else if (hasLiveEdges) {
          drawLiveEdgesLayer(wctx, this.liveDragEdges, this.viewport, dpr, true, this.stageWidth, this.stageHeight);
          this.worldCanvasHasContent = true;
        } else if (this.worldCanvasHasContent) {
          // Clear full backing store regardless of DPR transitions
          wctx.setTransform(1, 0, 0, 1, 0, 0);
          wctx.clearRect(0, 0, wc.width, wc.height);
          this.worldCanvasHasContent = false;
        }
      }
    }
    if (this.dirtyStrokes) {
      this.dirtyStrokes = false;
      const strokes = this.doc.strokes || [];
      const now = performance.now();
      const hasAnything =
        strokes.length > 0 ||
        Boolean(this.activeStroke) ||
        this.snapGuides.length > 0 ||
        this.laserTrail.length > 0 ||
        Boolean(this.laserCursor);
      if (hasAnything || this.strokesCanvasHasContent) {
        const sc = this.strokesCanvasRef?.nativeElement;
        const sctx = sc?.getContext('2d');
        if (sctx) {
          drawStrokesAndGuidesLayer(
            sctx,
            strokes,
            this.spatial.strokeBounds,
            this.activeStroke,
            this.snapGuides,
            this.viewport,
            this.stageWidth,
            this.stageHeight,
            dpr,
            this.laserTrail,
            now,
            this.laserCursor,
          );
          this.strokesCanvasHasContent = hasAnything;
        }
      }
    }
    if (this.dirtyMinimap) {
      this.dirtyMinimap = false;
      this.minimapRef?.updateCameraFast(this.viewport, this.stageWidth, this.stageHeight);
    }
  }

  private drawGrid(): void {
    const canvas = this.gridCanvasRef?.nativeElement;
    if (!canvas) return;
    if (!this.doc?.settings?.showGrid) {
      canvas.style.visibility = 'hidden';
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const zoom = this.viewport.zoom;
    const worldStep = zoom < 0.42 ? 48 : 24;
    const step = worldStep * zoom * dpr;
    if (step < 6) {
      canvas.style.visibility = 'hidden';
      return;
    }

    const radius = Math.max(0.85, Math.min(2.1, 1.15 * zoom)) * dpr;
    const width = Math.floor(this.stageWidth * dpr);
    const height = Math.floor(this.stageHeight * dpr);
    // Fix the backing size during pinch zoom. Resizing a Retina canvas on
    // each change of scale would allocate and clear tens of MB per frame.
    const padding = Math.ceil((24 * MAX_ZOOM + 2.1) * dpr) + 1;
    const phaseX = ((this.viewport.x * dpr) % step + step) % step;
    const phaseY = ((this.viewport.y * dpr) % step + step) % step;
    const offsetX = Math.round(phaseX - step - radius);
    let bitmap = this.gridBitmap;
    if (!bitmap || bitmap.width !== width || bitmap.height !== height ||
        bitmap.zoom !== zoom || bitmap.dpr !== dpr ||
        (this.viewportEmitTimer === null && (bitmap.offsetX !== offsetX || bitmap.phaseY !== phaseY))) {
      const bitmapWidth = width + padding * 2;
      const bitmapHeight = height + padding * 2;
      if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
      if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
      if (!bitmap || bitmap.dpr !== dpr || bitmap.width !== width || bitmap.height !== height) {
        canvas.style.width = `${bitmapWidth / dpr}px`;
        canvas.style.height = `${bitmapHeight / dpr}px`;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Rasterize the same dots at device resolution. Extra rows keep all edges
      // covered while a fixed-zoom pan shifts this bitmap by up to one grid step.
      const strip = this.gridDotRow ??= document.createElement('canvas');
      if (!bitmap || bitmap.width !== width || bitmap.dpr !== dpr || bitmap.zoom !== zoom) {
        const stripWidth = Math.ceil(width + step * 2);
        const stripHeight = Math.max(4, Math.ceil(radius * 2 + 2));
        if (strip.width !== stripWidth) strip.width = stripWidth;
        if (strip.height !== stripHeight) strip.height = stripHeight;
        const sctx = strip.getContext('2d');
        if (!sctx) return;
        sctx.clearRect(0, 0, stripWidth, stripHeight);
        sctx.fillStyle = zoom < 0.45 ? this.distantGridDot : this.gridDot;
        for (let x = radius; x < stripWidth; x += step) {
          sctx.beginPath();
          sctx.arc(x, stripHeight / 2, radius, 0, Math.PI * 2);
          sctx.fill();
        }
      }

      ctx.clearRect(0, 0, bitmapWidth, bitmapHeight);
      const halfStrip = Math.floor(strip.height / 2);
      for (let y = phaseY - step * 2; y < height + step * 2; y += step) {
        ctx.drawImage(strip, padding + offsetX, padding + Math.round(y - halfStrip));
      }
      bitmap = this.gridBitmap = {width, height, dpr, zoom, offsetX, phaseY};
    }

    const x = (offsetX - bitmap.offsetX - padding) / dpr;
    const y = (Math.round(phaseY - bitmap.phaseY) - padding) / dpr;
    canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    canvas.style.visibility = '';
  }

  private applyWorldTransformDirect(gpuFastPath = false): void {
    this.worldTransformPending = false;
    const worldEl = this.worldRef?.nativeElement;
    if (worldEl) {
      if (gpuFastPath) {
        // Pure GPU 3D compositing during active pan/pinch gestures (0 layout, 0 CPU repaint -> 60-120 FPS)
        worldEl.style.transform = `translate3d(${this.viewport.x}px, ${this.viewport.y}px, 0) scale(${this.viewport.zoom})`;
      } else {
        // Settled state: 2D translate + scale inside .wb-world-clip -> WebKit paints crisp vector text & SVG directly at final scale (15%-400%) with zero layout shift!
        const dpr = window.devicePixelRatio || 1;
        const sx = Math.round(this.viewport.x * dpr) / dpr;
        const sy = Math.round(this.viewport.y * dpr) / dpr;
        worldEl.style.transform = `translate(${sx}px, ${sy}px) scale(${this.viewport.zoom})`;
      }
    }
    // Coalesce minimap camera update into the single per-VSync rAF instead of running synchronously at 120Hz inside onWheel!
    this.dirtyMinimap = true;
    if (!gpuFastPath) {
      this.dirtyMinimap = false;
      this.minimapRef?.syncViewportSettled(this.viewport, this.stageWidth, this.stageHeight);
    }
  }

  // ==================== Coordinate helpers ====================

  private clientToStage(clientX: number, clientY: number): {x: number; y: number} {
    const rect = this.stageRef.nativeElement.getBoundingClientRect();
    return {x: clientX - rect.left, y: clientY - rect.top};
  }

  private screenToWorld(sx: number, sy: number): {x: number; y: number} {
    return {
      x: (sx - this.viewport.x) / this.viewport.zoom,
      y: (sy - this.viewport.y) / this.viewport.zoom,
    };
  }

  private getStageCenterWorld(): {x: number; y: number} {
    return this.screenToWorld(this.stageWidth / 2, this.stageHeight / 2);
  }

  // ==================== Viewport Pan & Zoom (Zero-CD Fast Path!) ====================

  private setViewport(next: WhiteboardViewport, fastPath = false): void {
    const prev = this.viewport;
    this.viewport = next;

    if (fastPath) {
      this.worldTransformPending = true;
      // Velocity-adaptive fast-scroll detection: switch to pure Canvas 2D LOD during high-speed flicks (>44px/frame)
      // so zero Angular component churn occurs mid-scroll, then progressively hydrate DOM on settle!
      const now = performance.now();
      const dt = Math.max(8, Math.min(80, now - this.lastPanSampleMs));
      this.lastPanSampleMs = now;
      const movePx = Math.hypot(next.x - prev.x, next.y - prev.y);
      const normSpeed = (movePx * 16.67) / dt;
      this.panVelocityPx = this.panVelocityPx * 0.45 + normSpeed * 0.55;

      if (!this.isFastScrolling && this.panVelocityPx > 44 && this.doc.nodes.length > DOM_ENTER_LOD) {
        this.isFastScrolling = true;
        const enteredLod = this.reconcileVisibleDom(false);
        if (enteredLod) {
          this.zone.run(() => this.cdr.markForCheck());
        }
      }

      this.requestCanvasFrame(true, true, true);
      this.scheduleReconcileThrottled();
      if (this.viewportEmitTimer) clearTimeout(this.viewportEmitTimer);
      this.viewportEmitTimer = setTimeout(() => {
        this.viewportEmitTimer = null;
        this.isZoomingActive = false;
        this.isFastScrolling = false;
        this.panVelocityPx = 0;
        // Gesture settled: switch to crisp 2D translate + scale and progressively hydrate interactive DOM
        this.applyWorldTransformDirect(false);
        this.zone.run(() => {
          this.reconcileVisibleDom(false);
          this.viewportChange.emit(this.viewport);
          this.cdr.markForCheck();
        });
        this.requestCanvasFrame(true, true, true);
      }, 125);
    } else {
      this.applyWorldTransformDirect();
      this.isFastScrolling = false;
      this.panVelocityPx = 0;
      this.requestCanvasFrame(true, true, true);
      this.reconcileVisibleDom(false);
      this.viewportChange.emit(next);
      this.cdr.markForCheck();
    }
  }

  onMinimapNavigate(target: {worldX: number; worldY: number}): void {
    this.setViewport(
      {
        ...this.viewport,
        x: this.stageWidth / 2 - target.worldX * this.viewport.zoom,
        y: this.stageHeight / 2 - target.worldY * this.viewport.zoom,
      },
      true,
    );
  }

  private zoomAt(screenX: number, screenY: number, factor: number, fastPath = false): void {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.viewport.zoom * factor));
    if (Math.abs(nextZoom - this.viewport.zoom) < 0.0001) return;
    if (fastPath) {
      this.isZoomingActive = true;
    }
    const worldX = (screenX - this.viewport.x) / this.viewport.zoom;
    const worldY = (screenY - this.viewport.y) / this.viewport.zoom;
    this.setViewport(
      {
        x: screenX - worldX * nextZoom,
        y: screenY - worldY * nextZoom,
        zoom: nextZoom,
      },
      fastPath,
    );
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (this.openDockMenu) {
      this.zone.run(() => {
        this.openDockMenu = null;
        this.cdr.markForCheck();
      });
    }
    if (event.ctrlKey || event.metaKey) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const factor = Math.exp(-event.deltaY * 0.008);
      this.zoomAt(pt.x, pt.y, factor, true);
    } else {
      this.setViewport(
        {
          ...this.viewport,
          x: this.viewport.x - event.deltaX,
          y: this.viewport.y - event.deltaY,
        },
        true,
      );
    }
  }

  private onGestureStart(event: any): void {
    event.preventDefault();
    this.gestureLastScale = event.scale || 1;
  }

  private onGestureChange(event: any): void {
    event.preventDefault();
    const scale = event.scale || 1;
    const factor = scale / (this.gestureLastScale || 1);
    this.gestureLastScale = scale;
    const pt = this.clientToStage(event.clientX ?? 0, event.clientY ?? 0);
    this.zoomAt(pt.x, pt.y, factor, true);
  }

  private onGestureEnd(event: any): void {
    event.preventDefault();
    this.gestureLastScale = 1;
  }

  zoomIn(): void {
    this.zoomAt(this.stageWidth / 2, this.stageHeight / 2, 1.2);
  }

  zoomOut(): void {
    this.zoomAt(this.stageWidth / 2, this.stageHeight / 2, 1 / 1.2);
  }

  resetZoom(): void {
    const centerWorld = this.screenToWorld(this.stageWidth / 2, this.stageHeight / 2);
    this.setViewport({
      x: this.stageWidth / 2 - centerWorld.x,
      y: this.stageHeight / 2 - centerWorld.y,
      zoom: 1,
    });
  }

  fitView(): void {
    this.cancelCameraAnimation();
    const strokes = this.doc.strokes || [];
    if (!this.doc.nodes.length && !strokes.length) {
      this.setViewport({x: this.stageWidth / 2, y: this.stageHeight / 2, zoom: 1});
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }
    for (let i = 0; i < strokes.length; i++) {
      const pts = strokes[i].points;
      for (let j = 0; j < pts.length; j++) {
        if (pts[j].x < minX) minX = pts[j].x;
        if (pts[j].y < minY) minY = pts[j].y;
        if (pts[j].x > maxX) maxX = pts[j].x;
        if (pts[j].y > maxY) maxY = pts[j].y;
      }
    }
    this.animateViewportToRect(minX, minY, maxX, maxY, 96, 280);
  }

  zoomToSelection(): void {
    if (!this.selectedNodeIds.size) {
      this.fitView();
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let found = 0;
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id);
      if (!n) continue;
      found++;
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }
    if (!found) {
      this.fitView();
      return;
    }
    this.animateViewportToRect(minX, minY, maxX, maxY, 108, 280);
  }

  private nudgeSelected(dx: number, dy: number): void {
    if (!this.selectedNodeIds.size) return;
    const moveIds = new Set<string>();
    const selectedFrames: WhiteboardNode[] = [];
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id);
      if (!n || n.locked) continue;
      moveIds.add(n.id);
      if (n.type === 'frame') selectedFrames.push(n);
    }
    for (const f of selectedFrames) {
      const candidates = this.spatial.queryRect({
        minX: f.x,
        minY: f.y,
        maxX: f.x + f.width,
        maxY: f.y + f.height,
      });
      for (const c of candidates) {
        if (c.type === 'frame' || c.locked || moveIds.has(c.id)) continue;
        const cx = c.x + c.width * 0.5;
        const cy = c.y + c.height * 0.5;
        if (cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height) {
          moveIds.add(c.id);
        }
      }
    }
    if (!moveIds.size) return;

    const now = Date.now();
    const recordUndo = now > this.nudgeUndoUntil;
    this.nudgeUndoUntil = now + 450;

    if (recordUndo || !this.nudgeBaseSnapshot) {
      this.nudgeBaseSnapshot = this.takeSnapshot();
    }
    const nextNodes = this.doc.nodes.map((n) =>
      moveIds.has(n.id) ? {...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy)} : n,
    );
    const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
    const delta = computeWhiteboardHistoryDelta(this.nudgeBaseSnapshot, nextDoc);
    if (delta) {
      if (recordUndo || this.undoStack.length === 0) {
        this.undoStack.push(delta);
        if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
        this.redoStack = [];
      } else {
        this.undoStack[this.undoStack.length - 1] = delta;
      }
    }
    this.emitDoc(nextDoc);
    this.cdr.markForCheck();
  }

  // ==================== Frame Container, Smooth Camera & Presentation Mode ====================

  get frameNodes(): WhiteboardNode[] {
    return this.doc.nodes
      .filter((n) => n.type === 'frame')
      .sort((a, b) => {
        const rowA = Math.round(a.y / 200);
        const rowB = Math.round(b.y / 200);
        if (rowA !== rowB) return rowA - rowB;
        return a.x - b.x;
      });
  }

  get currentPresentFrame(): WhiteboardNode | null {
    const list = this.frameNodes;
    if (!list.length) return null;
    const idx = Math.max(0, Math.min(list.length - 1, this.presentFrameIndex));
    return list[idx] || null;
  }

  get transferTargetBoards(): WhiteboardSummary[] {
    return (this.availableBoards || []).filter(
      (b) => b.id !== this.boardId && b.kind !== 'quick_sticky',
    );
  }

  get selectedNodeIdsArray(): string[] {
    return Array.from(this.selectedNodeIds);
  }

  getFrameMemberIds(frame: WhiteboardNode): string[] {
    const ids = [frame.id];
    const candidates = this.spatial.queryRect({
      minX: frame.x,
      minY: frame.y,
      maxX: frame.x + frame.width,
      maxY: frame.y + frame.height,
    });
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.id === frame.id || c.type === 'frame') continue;
      const cx = c.x + c.width * 0.5;
      const cy = c.y + c.height * 0.5;
      if (cx >= frame.x && cx <= frame.x + frame.width && cy >= frame.y && cy <= frame.y + frame.height) {
        ids.push(c.id);
      }
    }
    return ids;
  }

  getFrameChildCount(frame: WhiteboardNode): number {
    return Math.max(0, this.getFrameMemberIds(frame).length - 1);
  }

  selectFrameContents(frame: WhiteboardNode): void {
    const ids = this.getFrameMemberIds(frame);
    this.selectedNodeIds = new Set(ids);
    this.selectedEdgeId = null;
    this.editingNodeId = null;
    this.reconcileVisibleDom(true);
    this.cdr.markForCheck();
  }

  async exportFramePng(frame: WhiteboardNode): Promise<void> {
    this.openDockMenu = null;
    const ids = new Set(this.getFrameMemberIds(frame));
    const title = this.asFrame(frame)?.title?.trim() || this.boardTitle || this.i18n.t('whiteboard.toast.frameExportFallback');
    try {
      const res = await this.exportService.exportPngFile(this.doc, title, ids);
      if (res.empty) this.showToast(this.i18n.t('whiteboard.toast.frameEmpty'));
      else if (res.savedPath) this.showToast(this.i18n.t('whiteboard.toast.frameExported', {title}));
    } catch (err) {
      console.error('[Whiteboard] export frame PNG failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.frameExportFailed'));
    }
  }

  private cancelCameraAnimation(): void {
    if (this.cameraAnimRaf) {
      cancelAnimationFrame(this.cameraAnimRaf);
      this.cameraAnimRaf = 0;
    }
  }

  animateViewportToRect(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    padPx = 88,
    durationMs = 340,
  ): void {
    this.cancelCameraAnimation();
    const w = this.stageWidth || this.stageRef?.nativeElement?.clientWidth || 1000;
    const h = this.stageHeight || this.stageRef?.nativeElement?.clientHeight || 700;
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(120, maxY - minY);
    const targetZoom = Math.max(
      MIN_ZOOM,
      Math.min(1.45, (w - padPx * 2) / bw, (h - padPx * 2) / bh),
    );
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const target: WhiteboardViewport = {
      x: w * 0.5 - cx * targetZoom,
      y: h * 0.5 - cy * targetZoom,
      zoom: targetZoom,
    };

    const start = {...this.viewport};
    const startTs = performance.now();
    this.zone.runOutsideAngular(() => {
      const tick = (now: number) => {
        const t = Math.min(1, (now - startTs) / Math.max(1, durationMs));
        const ease = 1 - Math.pow(1 - t, 3);
        const cur: WhiteboardViewport = {
          x: start.x + (target.x - start.x) * ease,
          y: start.y + (target.y - start.y) * ease,
          zoom: start.zoom + (target.zoom - start.zoom) * ease,
        };
        this.viewport = cur;
        this.applyWorldTransformDirect(t < 1);
        this.requestCanvasFrame(true, true, true);
        if (t < 1) {
          this.cameraAnimRaf = requestAnimationFrame(tick);
        } else {
          this.cameraAnimRaf = 0;
          this.zone.run(() => {
            this.setViewport(target);
          });
        }
      };
      this.cameraAnimRaf = requestAnimationFrame(tick);
    });
  }

  focusFrame(frame: WhiteboardNode): void {
    this.openDockMenu = null;
    this.animateViewportToRect(
      frame.x,
      frame.y - 24,
      frame.x + frame.width,
      frame.y + frame.height,
      72,
      360,
    );
  }

  focusNodeById(nodeId: string): void {
    const node = this.spatial.nodeById.get(nodeId) || this.doc.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    this.selectedNodeIds = new Set([node.id]);
    this.selectedEdgeId = null;
    this.editingNodeId = null;
    this.focusedNodeId = node.id;
    this.animateViewportToRect(
      node.x - 40,
      node.y - 40,
      node.x + node.width + 40,
      node.y + node.height + 40,
      120,
      340,
    );
    if (this.focusPulseTimer) clearTimeout(this.focusPulseTimer);
    this.focusPulseTimer = setTimeout(() => {
      this.focusedNodeId = null;
      this.cdr.markForCheck();
    }, 1600);
    this.cdr.markForCheck();
  }

  startPresentation(startFrame?: WhiteboardNode): void {
    const frames = this.frameNodes;
    if (!frames.length) {
      this.showToast(this.i18n.t('whiteboard.toast.noFramesToPresent'));
      return;
    }
    this.openDockMenu = null;
    this.selectedNodeIds = new Set();
    this.selectedEdgeId = null;
    this.editingNodeId = null;
    this.searchOpen = false;
    this.transferPicker = null;
    this.tool = 'select';
    const idx = startFrame ? Math.max(0, frames.findIndex((f) => f.id === startFrame.id)) : 0;
    this.presentFrameIndex = idx;
    this.presentMode = true;
    this.presentModeChange.emit(true);
    this.focusFrame(frames[idx]);
    this.cdr.markForCheck();
  }

  stepPresentation(delta: 1 | -1): void {
    const frames = this.frameNodes;
    if (!frames.length) return;
    this.presentFrameIndex = (this.presentFrameIndex + delta + frames.length) % frames.length;
    this.focusFrame(frames[this.presentFrameIndex]);
    this.cdr.markForCheck();
  }

  exitPresentation(): void {
    if (!this.presentMode) return;
    this.presentMode = false;
    if (this.tool === 'laser') {
      this.tool = 'select';
      this.clearLaserTrail();
    }
    this.presentModeChange.emit(false);
    this.cdr.markForCheck();
  }

  // ==================== Image OCR -> Card, Cross-Board Transfer & Compile to Note ====================

  async extractOcrCardFromImage(node: WhiteboardNode): Promise<void> {
    const data = this.asImage(node);
    if (!data?.assetId) return;
    this.showToast(this.i18n.t('whiteboard.toast.ocrRunning'));
    try {
      const rawText = (await this.api.ocrAsset(data.assetId)).trim();
      if (!rawText) {
        this.showToast(this.i18n.t('whiteboard.toast.ocrEmpty'));
        return;
      }

      const useMarkdown = rawText.length > 260;
      const newId = uid(useMarkdown ? 'md' : 'sticky');
      const cardW = useMarkdown ? 340 : 270;
      const lineCount = Math.max(3, rawText.split(/\r?\n/).length);
      const cardH = useMarkdown
        ? Math.min(440, Math.max(200, lineCount * 24 + 80))
        : Math.min(360, Math.max(150, lineCount * 24 + 54));

      const nextNode: WhiteboardNode = useMarkdown
        ? {
            id: newId,
            type: 'markdown',
            x: Math.round(node.x + node.width + 44),
            y: Math.round(node.y),
            width: cardW,
            height: cardH,
            zIndex: this.nextZIndex(),
            data: {
              title: this.i18n.t('whiteboard.toast.ocrTitle', {name: data.name || this.i18n.t('whiteboard.widgetType.image')}),
              markdown: rawText,
              accent: '#5CB8F6',
            } as MarkdownNodeData,
          }
        : {
            id: newId,
            type: 'sticky',
            x: Math.round(node.x + node.width + 44),
            y: Math.round(node.y),
            width: cardW,
            height: cardH,
            zIndex: this.nextZIndex(),
            data: {
              text: rawText,
              color: 'sky',
              fontSize: 14,
            } as StickyNodeData,
          };

      const edge: WhiteboardEdge = {
        id: uid('edge'),
        fromNodeId: node.id,
        fromAnchor: 'right',
        toNodeId: newId,
        toAnchor: 'left',
        style: 'curve',
        color: '#5CB8F6',
        strokeWidth: 1.8,
        dashed: true,
        arrowEnd: true,
        label: this.i18n.t('whiteboard.toast.ocrEdgeLabel'),
      };

      this.selectedNodeIds = new Set([newId]);
      this.mutateDoc((draft) => {
        draft.nodes = [...draft.nodes, nextNode];
        draft.edges = [...draft.edges, edge];
      });
      this.showToast(this.i18n.t(useMarkdown ? 'whiteboard.toast.ocrDoneMarkdown' : 'whiteboard.toast.ocrDoneSticky'));
    } catch (err) {
      console.error('[Whiteboard] extract OCR card failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.ocrFailed'));
    }
  }

  openTransferPicker(nodeIds: string[], mode: 'move' | 'copy', label?: string): void {
    if (!nodeIds.length) return;
    this.openDockMenu = null;
    this.transferPicker = {
      nodeIds: [...nodeIds],
      mode,
      label:
        label ||
        this.i18n.t(
          mode === 'move' ? 'whiteboard.transfer.moveLabel' : 'whiteboard.transfer.copyLabel',
          {count: nodeIds.length},
        ),
    };
    this.cdr.markForCheck();
  }

  async executeTransferToBoard(targetBoardId: string): Promise<void> {
    const picker = this.transferPicker;
    if (!picker || this.transferring || !this.boardId) return;
    this.transferring = true;
    this.cdr.markForCheck();
    try {
      const removeFromSource = picker.mode === 'move';
      const res = await this.api.transferNodes(
        this.boardId,
        targetBoardId,
        picker.nodeIds,
        removeFromSource,
      );
      this.transferPicker = null;
      if (removeFromSource) {
        const removeSet = new Set(picker.nodeIds);
        this.selectedNodeIds = new Set();
        this.editingNodeId = null;
        this.mutateDoc((draft) => {
          draft.nodes = draft.nodes.filter((n) => !removeSet.has(n.id));
          draft.edges = draft.edges.filter(
            (e) => !removeSet.has(e.fromNodeId) && !removeSet.has(e.toNodeId),
          );
        });
      }
      this.boardsMutated.emit();
      this.showToast(
        this.i18n.t(
          removeFromSource ? 'whiteboard.toast.movedToBoard' : 'whiteboard.toast.copiedToBoard',
          {count: res.movedCount, title: res.targetBoardTitle},
        ),
      );
    } catch (err) {
      console.error('[Whiteboard] transfer nodes failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.opFailed'));
    } finally {
      this.transferring = false;
      this.cdr.markForCheck();
    }
  }

  async createBoardAndTransfer(): Promise<void> {
    const picker = this.transferPicker;
    if (!picker || this.transferring) return;
    try {
      const created = await this.api.create(this.i18n.t('whiteboard.transfer.newArchiveBoard'));
      this.boardsMutated.emit();
      await this.executeTransferToBoard(created.id);
    } catch (err) {
      console.error('[Whiteboard] create board for transfer failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.createTargetBoardFailed'));
    }
  }

  async compileSelectionToNote(explicitNodes?: WhiteboardNode[], suggestedTitle?: string): Promise<void> {
    this.openDockMenu = null;
    const nodes =
      explicitNodes && explicitNodes.length
        ? explicitNodes
        : this.doc.nodes.filter((n) => this.selectedNodeIds.has(n.id));
    if (!nodes.length) {
      this.showToast(this.i18n.t('whiteboard.toast.selectOneCard'));
      return;
    }
    this.showToast(this.i18n.t('whiteboard.toast.compilingNote'));
    try {
      const created = await compileNodesToRacoonNote(
        nodes,
        suggestedTitle || this.boardTitle || this.i18n.t('whiteboard.boardDefaultName'),
        this.api,
      );
      this.showToast(this.i18n.t('whiteboard.toast.compiledNote', {title: created.title}), {
        label: this.i18n.t('whiteboard.toast.openNoteAction'),
        handler: () => {
          this.toastText = '';
          this.toastAction = null;
          this.openNote.emit({noteId: created.noteId, noteHash: created.noteHash});
        },
      });
    } catch (err) {
      console.error('[Whiteboard] compile note failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.compileNoteFailed'));
    }
  }

  // ==================== Keyboard Mindmap (Tab / Enter), Auto-Arrange, Snapshots & Link Meta ====================

  private createMindmapPeerSpec(source: WhiteboardNode): {type: string; width: number; height: number; data: any} {
    if (source.type === 'shape') {
      const s = this.asShape(source);
      return {
        type: 'shape',
        width: Math.max(150, Math.min(260, source.width)),
        height: Math.max(76, Math.min(130, source.height)),
        data: {
          shape: s.shape || 'rounded',
          text: '',
          fill: s.fill,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          strokeStyle: s.strokeStyle || 'solid',
          fontSize: s.fontSize || 15,
          textColor: s.textColor || '#EDF2FA',
          textAlign: s.textAlign || 'center',
          verticalAlign: s.verticalAlign || 'middle',
        } as ShapeNodeData,
      };
    }
    if (source.type === 'text') {
      const t = this.asText(source);
      return {
        type: 'text',
        width: 220,
        height: 54,
        data: {
          text: '',
          fontSize: t.fontSize || 18,
          fontWeight: t.fontWeight || 'normal',
          color: t.color || '#EDF2FA',
          align: t.align || 'left',
          verticalAlign: t.verticalAlign || 'top',
        } as TextNodeData,
      };
    }
    const baseColor = source.type === 'sticky' ? this.asSticky(source).color || 'amber' : 'sky';
    return {
      type: 'sticky',
      width: 230,
      height: 150,
      data: {
        text: '',
        color: baseColor,
        fontSize: 15,
      } as StickyNodeData,
    };
  }

  addMindmapChild(source: WhiteboardNode): void {
    const spec = this.createMindmapPeerSpec(source);
    const childX = Math.round(source.x + source.width + 110);

    // Avoid overlapping existing outgoing children of source
    const existingChildren = this.doc.edges
      .filter((e) => e.fromNodeId === source.id)
      .map((e) => this.spatial.nodeById.get(e.toNodeId))
      .filter((n): n is WhiteboardNode => !!n);

    let childY = Math.round(source.y + (source.height - spec.height) * 0.5);
    if (existingChildren.length > 0) {
      const lowestBottom = Math.max(...existingChildren.map((c) => c.y + c.height));
      childY = Math.round(lowestBottom + 28);
    }

    const newId = uid(spec.type);
    const nextNode: WhiteboardNode = {
      id: newId,
      type: spec.type,
      x: childX,
      y: childY,
      width: spec.width,
      height: spec.height,
      zIndex: this.nextZIndex(),
      data: spec.data,
    };
    const edge: WhiteboardEdge = {
      id: uid('edge'),
      fromNodeId: source.id,
      fromAnchor: 'right',
      toNodeId: newId,
      toAnchor: 'left',
      style: 'curve',
      color: '#7FA6D8',
      strokeWidth: 2,
      dashed: false,
      arrowEnd: true,
    };

    this.selectedNodeIds = new Set([newId]);
    this.selectedEdgeId = null;
    this.editingNodeId = newId;
    this.mutateDoc((draft) => {
      draft.nodes = [...draft.nodes, nextNode];
      draft.edges = [...draft.edges, edge];
    });
    this.ensureNodeInViewport(nextNode);
  }

  addMindmapSibling(source: WhiteboardNode): void {
    const spec = this.createMindmapPeerSpec(source);
    const parentEdge = this.doc.edges.find((e) => e.toNodeId === source.id);
    const parentNode = parentEdge ? this.spatial.nodeById.get(parentEdge.fromNodeId) : null;

    let sibY = Math.round(source.y + source.height + 28);
    if (parentNode) {
      const peers = this.doc.edges
        .filter((e) => e.fromNodeId === parentNode.id)
        .map((e) => this.spatial.nodeById.get(e.toNodeId))
        .filter((n): n is WhiteboardNode => !!n);
      if (peers.length > 0) {
        sibY = Math.round(Math.max(...peers.map((p) => p.y + p.height)) + 28);
      }
    }

    const newId = uid(spec.type);
    const nextNode: WhiteboardNode = {
      id: newId,
      type: spec.type,
      x: Math.round(source.x),
      y: sibY,
      width: spec.width,
      height: spec.height,
      zIndex: this.nextZIndex(),
      data: spec.data,
    };
    const nextEdges: WhiteboardEdge[] = [];
    if (parentNode && parentEdge) {
      nextEdges.push({
        id: uid('edge'),
        fromNodeId: parentNode.id,
        fromAnchor: parentEdge.fromAnchor || 'right',
        toNodeId: newId,
        toAnchor: parentEdge.toAnchor || 'left',
        style: parentEdge.style || 'curve',
        color: parentEdge.color || '#7FA6D8',
        strokeWidth: parentEdge.strokeWidth || 2,
        dashed: !!parentEdge.dashed,
        arrowEnd: parentEdge.arrowEnd !== false,
      });
    }

    this.selectedNodeIds = new Set([newId]);
    this.selectedEdgeId = null;
    this.editingNodeId = newId;
    this.mutateDoc((draft) => {
      draft.nodes = [...draft.nodes, nextNode];
      if (nextEdges.length) draft.edges = [...draft.edges, ...nextEdges];
    });
    this.ensureNodeInViewport(nextNode);
  }

  private ensureNodeInViewport(node: WhiteboardNode): void {
    const sx = node.x * this.viewport.zoom + this.viewport.x;
    const sy = node.y * this.viewport.zoom + this.viewport.y;
    const sw = node.width * this.viewport.zoom;
    const sh = node.height * this.viewport.zoom;
    const margin = 84;
    let dx = 0;
    let dy = 0;
    if (sx + sw > this.stageWidth - margin) dx = this.stageWidth - margin - (sx + sw);
    else if (sx < margin) dx = margin - sx;
    if (sy + sh > this.stageHeight - margin) dy = this.stageHeight - margin - (sy + sh);
    else if (sy < margin) dy = margin - sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      this.setViewport({
        ...this.viewport,
        x: this.viewport.x + dx,
        y: this.viewport.y + dy,
      });
    }
  }

  autoArrangeNodes(selectedOnly = false): void {
    this.openDockMenu = null;
    const targetNodes = (
      selectedOnly && this.selectedNodeIds.size >= 2
        ? this.doc.nodes.filter((n) => this.selectedNodeIds.has(n.id) && !n.locked)
        : this.doc.nodes.filter((n) => n.type !== 'frame' && !n.locked)
    ).sort((a, b) => {
      const rowA = Math.round(a.y / 140);
      const rowB = Math.round(b.y / 140);
      if (rowA !== rowB) return rowA - rowB;
      return a.x - b.x;
    });

    if (targetNodes.length < 2) {
      this.showToast(this.i18n.t('whiteboard.toast.arrangeMinNodes'));
      return;
    }

    const originX = Math.min(...targetNodes.map((n) => n.x));
    const originY = Math.min(...targetNodes.map((n) => n.y));
    const colCount = Math.max(2, Math.min(6, Math.round(Math.sqrt(targetNodes.length * 1.45))));
    const gapX = 28;
    const gapY = 24;
    const avgWidth = Math.max(
      220,
      Math.round(targetNodes.reduce((acc, n) => acc + n.width, 0) / targetNodes.length),
    );
    const colBottoms = new Array<number>(colCount).fill(originY);
    const placements = new Map<string, {x: number; y: number}>();

    for (const n of targetNodes) {
      let bestCol = 0;
      for (let c = 1; c < colCount; c++) {
        if (colBottoms[c] < colBottoms[bestCol]) bestCol = c;
      }
      const x = Math.round(originX + bestCol * (avgWidth + gapX));
      const y = Math.round(colBottoms[bestCol]);
      placements.set(n.id, {x, y});
      colBottoms[bestCol] = y + n.height + gapY;
    }

    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) => {
        const pos = placements.get(n.id);
        return pos ? {...n, x: pos.x, y: pos.y} : n;
      });
    });
    this.showToast(this.i18n.t('whiteboard.toast.arranged', {count: targetNodes.length}));
  }

  async enrichLinkNode(nodeId: string, url: string, forceOverwrite = false): Promise<void> {
    const clean = (url || '').trim();
    if (!/^https?:\/\/\S+$/i.test(clean)) {
      if (forceOverwrite) this.showToast(this.i18n.t('whiteboard.toast.invalidHttpUrl'));
      return;
    }
    if (forceOverwrite) {
      this.showToast(this.i18n.t('whiteboard.toast.fetchingLinkMeta'));
    }
    try {
      const meta = await this.api.fetchLinkMeta(clean);
      const curNode = this.doc.nodes.find((n) => n.id === nodeId);
      if (!curNode || curNode.type !== 'link') return;
      const curData = this.asLink(curNode);
      const patch: Partial<LinkNodeData> = {};
      const defaultHost = (() => {
        try {
          return new URL(clean).hostname.replace(/^www\./, '');
        } catch {
          return '';
        }
      })();
      const defaultLinkTitles = new Set([
        '网页链接',
        '網頁連結',
        'Web Link',
        this.i18n.t('whiteboard.defaults.linkTitle'),
      ]);
      if (meta.title && (forceOverwrite || !curData.title || curData.title === defaultHost || defaultLinkTitles.has(curData.title))) {
        patch.title = meta.title;
      }
      if (meta.description && (forceOverwrite || !curData.note)) {
        patch.note = meta.description;
      }
      if (Object.keys(patch).length > 0) {
        this.patchNodeData(nodeId, patch);
        if (forceOverwrite) this.showToast(this.i18n.t('whiteboard.toast.linkMetaUpdated'));
      } else if (forceOverwrite) {
        this.showToast(this.i18n.t('whiteboard.toast.linkMetaEmpty'));
      }
    } catch {
      if (forceOverwrite) this.showToast(this.i18n.t('whiteboard.toast.linkMetaFailed'));
    }
  }

  async openSnapshotsModal(): Promise<void> {
    this.openDockMenu = null;
    if (!this.boardId) return;
    this.snapshotsOpen = true;
    this.snapshotsLoading = true;
    this.cdr.markForCheck();
    try {
      this.snapshots = await this.api.listSnapshots(this.boardId);
    } catch (err) {
      console.error('[Whiteboard] list snapshots failed:', err);
      this.snapshots = [];
    } finally {
      this.snapshotsLoading = false;
      this.cdr.markForCheck();
    }
  }

  async createManualSnapshot(): Promise<void> {
    if (!this.boardId) return;
    try {
      await this.api.createSnapshot(this.boardId, this.i18n.t('whiteboard.snapshots.manualLabel'));
      this.snapshots = await this.api.listSnapshots(this.boardId);
      this.showToast(this.i18n.t('whiteboard.toast.snapshotSaved'));
      this.cdr.markForCheck();
    } catch (err) {
      console.error('[Whiteboard] create snapshot failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.snapshotSaveFailed'));
    }
  }

  async restoreSnapshot(snap: WhiteboardSnapshotSummary): Promise<void> {
    if (!this.boardId) return;
    try {
      const restored = await this.api.restoreSnapshot(this.boardId, snap.id);
      this.snapshotsOpen = false;
      this.boardRestored.emit(restored);
      this.showToast(
        this.i18n.t('whiteboard.toast.snapshotRestored', {
          label: snap.label || this.i18n.t('whiteboard.snapshots.historyLabel'),
        }),
      );
      this.cdr.markForCheck();
    } catch (err) {
      console.error('[Whiteboard] restore snapshot failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.snapshotRestoreFailed'));
    }
  }

  formatSnapshotTime(ms: number): string {
    if (!ms) return '';
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  async exportBoardPackage(): Promise<void> {
    this.openDockMenu = null;
    if (!this.boardId) return;
    try {
      const safeName = (this.boardTitle || 'whiteboard').replace(/[\\/:*?"<>|]/g, '_');
      const filePath = await tauriSaveDialog({
        defaultPath: `${safeName}.racoon-board`,
        filters: [{name: this.i18n.t('whiteboard.gallery.packageFilter'), extensions: ['racoon-board']}],
      });
      if (!filePath) return;
      const res = await this.api.exportPackage(this.boardId, filePath);
      const kb = Math.max(1, Math.round(res.byteSize / 1024));
      this.showToast(this.i18n.t('whiteboard.toast.packageExported', {count: res.assetCount, kb}));
    } catch (err) {
      console.error('[Whiteboard] export package failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.packageExportFailed'));
    }
  }

  // ==================== O(1) Structural-Sharing History & Mutation ====================

  private takeSnapshot(): HistorySnapshot {
    return {
      nodes: this.doc.nodes.slice(),
      edges: this.doc.edges.slice(),
      strokes: (this.doc.strokes || []).slice(),
    };
  }

  private pushHistory(before: HistorySnapshot, after: WhiteboardDoc): void {
    const delta = computeWhiteboardHistoryDelta(before, after);
    if (!delta) return;
    this.undoStack.push(delta);
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.nudgeBaseSnapshot = null;
  }

  private emitDoc(next: WhiteboardDoc): void {
    const prev = this.doc;
    const nodesOrEdgesChanged = next.nodes !== prev.nodes || next.edges !== prev.edges;
    const removedNodes = next.nodes.length < prev.nodes.length;
    this.doc = next;
    this.lastEmittedDoc = next;
    this.spatial.sync(next.nodes, next.edges, next.strokes || []);
    if (nodesOrEdgesChanged) {
      this.reconcileVisibleDom(true);
      this.requestCanvasFrame(false, true, true);
    } else {
      // Stroke-only mutation (drawing / undo-redo of strokes): skip DOM & edge reconciliation completely!
      this.requestCanvasFrame(false, false, true);
    }
    this.docChange.emit(next);
    this.cdr.markForCheck();
    if (removedNodes) {
      this.flushWorldLayerRepaint();
    }
  }

  private applySelectionBoundsRect(
    els: HTMLElement[],
    bx: number,
    by: number,
    bw: number,
    bh: number,
  ): void {
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.getAttribute('data-bounds-shell') === '1') {
        el.style.left = `${bx - 8}px`;
        el.style.top = `${by - 30}px`;
        el.style.width = `${bw + 16}px`;
        el.style.height = `${bh + 38}px`;
      } else {
        el.style.left = `${bx}px`;
        el.style.top = `${by}px`;
        el.style.width = `${bw}px`;
        el.style.height = `${bh}px`;
      }
    }
  }

  private flushWorldLayerRepaint(): void {
    // WKWebView 2D transform layers with 0x0 bounds can leave stale overflow pixels (drop-shadow / -14px anchors)
    // in .wb-world-clip when a node (especially the last node) is removed from DOM.
    // Cycling .wb-world through 3D compositing before the next paint forces CoreAnimation to discard stale tiles,
    // then immediately restores crisp 2D vector painting on the following frame.
    this.zone.runOutsideAngular(() => {
      requestAnimationFrame(() => {
        if (this.isZoomingActive || this.panSession || this.dragSession) return;
        this.applyWorldTransformDirect(true);
        requestAnimationFrame(() => {
          if (this.isZoomingActive || this.panSession || this.dragSession) return;
          this.applyWorldTransformDirect(false);
        });
      });
    });
  }

  private mutateDoc(mutator: (draft: WhiteboardDoc) => void, recordHistory = true): void {
    const snap = recordHistory ? this.takeSnapshot() : null;
    const draft: WhiteboardDoc = {
      ...this.doc,
      nodes: this.doc.nodes,
      edges: this.doc.edges,
      strokes: this.doc.strokes || [],
      settings: {...this.doc.settings},
    };
    mutator(draft);
    if (snap) {
      this.pushHistory(snap, draft);
    }
    this.emitDoc(draft);
  }

  undo(): void {
    const delta = this.undoStack.pop();
    if (!delta) return;
    this.redoStack.push(delta);
    this.nudgeBaseSnapshot = null;
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;
    const nextDoc = applyWhiteboardHistoryDelta(this.doc, delta, 'undo');
    if (this.selectedNodeIds.size > 0) {
      const alive = new Set(nextDoc.nodes.map((n) => n.id));
      const kept = new Set<string>();
      for (const id of this.selectedNodeIds) if (alive.has(id)) kept.add(id);
      this.selectedNodeIds = kept;
    }
    this.emitDoc(nextDoc);
  }

  redo(): void {
    const delta = this.redoStack.pop();
    if (!delta) return;
    this.undoStack.push(delta);
    this.nudgeBaseSnapshot = null;
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;
    const nextDoc = applyWhiteboardHistoryDelta(this.doc, delta, 'redo');
    this.emitDoc(nextDoc);
  }

  private nextZIndex(): number {
    let maxZ = 10;
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (n.type !== 'frame' && n.zIndex > maxZ) maxZ = n.zIndex;
    }
    return maxZ + 1;
  }

  private minZIndex(): number {
    let minZ = 10;
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (n.type !== 'frame' && n.zIndex < minZ) minZ = n.zIndex;
    }
    return Math.max(2, minZ - 1);
  }

  private nextFrameZIndex(): number {
    let maxFrameZ = 0;
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (n.type === 'frame' && n.zIndex > maxFrameZ) maxFrameZ = n.zIndex;
    }
    return Math.min(9, maxFrameZ + 1);
  }

  // ==================== Creating Nodes ====================

  setTool(next: CanvasTool): void {
    this.tool = next;
    if (next === 'pen' || next === 'highlighter') {
      this.lastDrawTool = next;
    }
    if (next !== 'laser' && (this.laserCursor || this.laserTrail.length)) {
      this.clearLaserTrail();
    }
    this.openDockMenu = null;
    if (next !== 'select') {
      this.editingNodeId = null;
      this.editingEdgeId = null;
      this.selectedNodeIds = new Set();
      this.selectedEdgeId = null;
    }
    this.cdr.markForCheck();
  }

  toggleMarkupMode(): void {
    if (this.isDrawTool) {
      this.setTool('select');
    } else {
      this.setTool(this.lastDrawTool);
    }
  }

  addNode(
    type: string,
    overrides?: Record<string, any>,
    atWorld?: {x: number; y: number},
    customSize?: {width: number; height: number},
    startEditing = false,
  ): WhiteboardNode | null {
    const def = getWidgetDefinition(type);
    if (!def) return null;

    this.tool = 'select';
    const center = atWorld ?? this.getStageCenterWorld();
    const jitter = atWorld ? 0 : ((this.doc.nodes.length % 5) - 2) * 18;
    const width = customSize?.width ?? def.defaultSize.width;
    const height = customSize?.height ?? def.defaultSize.height;

    const node: WhiteboardNode = {
      id: uid(type),
      type,
      x: Math.round(center.x - width / 2 + jitter),
      y: Math.round(center.y - height / 2 + jitter),
      width,
      height,
      zIndex: type === 'frame' ? this.nextFrameZIndex() : this.nextZIndex(),
      data: def.createDefaultData(overrides),
    };

    this.selectedNodeIds = new Set([node.id]);
    this.selectedEdgeId = null;
    this.editingEdgeId = null;
    this.openDockMenu = null;
    this.editingNodeId = startEditing && def.doubleClickToEdit ? node.id : null;

    this.mutateDoc((draft) => {
      draft.nodes = [...draft.nodes, node];
    });
    return node;
  }

  addSticky(color: StickyColorKey = 'amber', atWorld?: {x: number; y: number}): void {
    this.addNode('sticky', {color}, atWorld, undefined, true);
  }

  addText(atWorld?: {x: number; y: number}): void {
    this.addNode('text', {}, atWorld, undefined, true);
  }

  addFrame(atWorld?: {x: number; y: number}): void {
    this.addNode('frame', {}, atWorld, undefined, false);
  }

  addShape(kind: ShapeKind, atWorld?: {x: number; y: number}): void {
    const size =
      kind === 'diamond'
        ? {width: 170, height: 150}
        : kind === 'ellipse'
          ? {width: 190, height: 130}
          : kind === 'pill'
            ? {width: 210, height: 84}
            : {width: 200, height: 126};
    this.addNode('shape', {shape: kind}, atWorld, size, false);
  }

  addMarkdownCard(atWorld?: {x: number; y: number}): void {
    this.addNode('markdown', {}, atWorld, undefined, false);
  }

  addChecklistCard(atWorld?: {x: number; y: number}): void {
    this.addNode('checklist', {}, atWorld, undefined, false);
  }

  addCodeCard(atWorld?: {x: number; y: number}): void {
    this.addNode('code', {}, atWorld, undefined, false);
  }

  addMapCard(atWorld?: {x: number; y: number}): void {
    this.addNode('map', {}, atWorld, undefined, false);
  }

  addTableCard(atWorld?: {x: number; y: number}): void {
    this.addNode('table', {}, atWorld, undefined, false);
  }

  addTimelineCard(atWorld?: {x: number; y: number}): void {
    this.addNode('timeline', {}, atWorld, undefined, false);
  }

  addEmbedCard(atWorld?: {x: number; y: number}): void {
    this.addNode('embed', {}, atWorld, undefined, false);
  }

  addLinkCard(url?: string, atWorld?: {x: number; y: number}): void {
    let title = this.i18n.t('whiteboard.defaults.linkTitle');
    if (url) {
      try {
        title = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        title = url.slice(0, 32);
      }
    }
    const created = this.addNode('link', {url: url || 'https://', title}, atWorld, undefined, !url);
    if (url && created?.id) {
      void this.enrichLinkNode(created.id, url, false);
    }
  }

  openNotePickerForNew(atWorld?: {x: number; y: number}): void {
    this.openDockMenu = null;
    this.notePickerTargetNodeId = null;
    this.notePickerAtWorld = atWorld;
    this.notePickerOpen = true;
    this.cdr.markForCheck();
  }

  openNotePickerForNode(nodeId: string): void {
    this.notePickerTargetNodeId = nodeId;
    this.notePickerAtWorld = undefined;
    this.notePickerOpen = true;
    this.cdr.markForCheck();
  }

  onNotePicked(payload: PickedNotePayload): void {
    this.notePickerOpen = false;
    if (this.notePickerTargetNodeId) {
      const targetId = this.notePickerTargetNodeId;
      this.patchNodeData(targetId, {
        noteId: payload.noteId,
        noteHash: payload.noteHash,
        title: payload.title,
        excerpt: payload.excerpt,
        updatedAt: payload.updatedAt,
      });
      if (this.activeNoteDrawer?.nodeId === targetId) {
        this.activeNoteDrawer = {
          nodeId: targetId,
          noteId: payload.noteId,
          noteHash: payload.noteHash,
          title: payload.title,
        };
      }
      this.notePickerTargetNodeId = null;
      this.showToast(this.i18n.t('whiteboard.toast.noteRefUpdated'));
    } else {
      this.addNode(
        'note_ref',
        {
          noteId: payload.noteId,
          noteHash: payload.noteHash,
          title: payload.title,
          excerpt: payload.excerpt,
          updatedAt: payload.updatedAt,
        },
        this.notePickerAtWorld,
      );
      this.notePickerAtWorld = undefined;
      this.showToast(this.i18n.t('whiteboard.toast.noteRefInserted'));
    }
  }

  triggerImagePicker(): void {
    this.openDockMenu = null;
    this.fileInputRef?.nativeElement.click();
  }

  async onImageFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    await this.insertImageFiles(files);
  }

  private fitImageNodeSize(nw: number, nh: number, maxW = 480, maxH = 520): {width: number; height: number} {
    const rw = Math.max(1, nw || 360);
    const rh = Math.max(1, nh || 240);
    let scale = Math.min(1, maxW / rw, maxH / rh);
    const minEdge = 90;
    if (rw * scale < minEdge && rh * scale < minEdge) {
      scale = Math.min(maxW / rw, maxH / rh, minEdge / Math.min(rw, rh));
    }
    return {
      width: Math.max(48, Math.round(rw * scale)),
      height: Math.max(48, Math.round(rh * scale)),
    };
  }

  public resetImageAspectRatio(node: WhiteboardNode): void {
    const data = this.asImage(node);
    const nw = Number(data.naturalWidth || 0);
    const nh = Number(data.naturalHeight || 0);
    if (nw <= 0 || nh <= 0) return;
    const ratio = nw / nh;
    // Keep roughly the current visual area while snapping to the exact natural aspect ratio
    const area = Math.max(120 * 120, node.width * node.height);
    let nextW = Math.round(Math.sqrt(area * ratio));
    let nextH = Math.round(nextW / ratio);
    if (nextW > 1200 || nextH > 1200) {
      const s = Math.min(1200 / nextW, 1200 / nextH);
      nextW = Math.round(nextW * s);
      nextH = Math.round(nextH * s);
    }
    nextW = Math.max(48, nextW);
    nextH = Math.max(48, nextH);
    const dx = Math.round((node.width - nextW) / 2);
    const dy = Math.round((node.height - nextH) / 2);
    this.openDockMenu = null;
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) =>
        n.id === node.id ? {...n, x: n.x + dx, y: n.y + dy, width: nextW, height: nextH} : n,
      );
    });
    this.cdr.markForCheck();
  }

  private async insertImageFiles(files: File[], dropWorld?: {x: number; y: number}): Promise<void> {
    let offset = 0;
    for (const file of files) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|heic)$/i.test(file.name || '')) continue;
      try {
        const dims = await this.measureImageBlob(file);
        const saved = await this.assetService.saveBlob(file);
        const {width: w, height: h} = this.fitImageNodeSize(dims.width, dims.height);
        const target = dropWorld
          ? {x: dropWorld.x + offset, y: dropWorld.y + offset}
          : undefined;
        this.addNode(
          'image',
          {
            assetId: saved.assetId,
            name: file.name || this.i18n.t('whiteboard.defaultImageName'),
            naturalWidth: dims.width,
            naturalHeight: dims.height,
            rounded: true,
            shadow: true,
          },
          target,
          {width: w, height: h},
          false,
        );
        offset += 28;
      } catch (err) {
        console.error('[Whiteboard] insert image failed:', err);
        this.showToast(this.i18n.t('whiteboard.toast.insertImageFailed'));
      }
    }
  }

  private measureImageBlob(blob: Blob): Promise<{width: number; height: number}> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({width: img.naturalWidth || 360, height: img.naturalHeight || 240});
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({width: 360, height: 240});
      };
      img.src = url;
    });
  }

  // ==================== Freehand Drawing, Highlighter & Bounding-Box Eraser ====================

  private eraseAtWorld(wx: number, wy: number): void {
    const strokes = this.doc.strokes || [];
    if (!strokes.length) return;
    const hitRadius = 14 / this.viewport.zoom;
    const kept: WhiteboardStroke[] = [];
    let removed = false;

    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      const box = this.spatial.strokeBounds.get(s.id);
      if (
        box &&
        (wx + hitRadius < box.minX ||
          wx - hitRadius > box.maxX ||
          wy + hitRadius < box.minY ||
          wy - hitRadius > box.maxY)
      ) {
        kept.push(s);
        continue;
      }
      let hit = false;
      const tol = hitRadius + s.width * 0.5;
      if (s.points.length === 1) {
        hit = Math.hypot(wx - s.points[0].x, wy - s.points[0].y) <= tol;
      } else {
        for (let j = 0; j < s.points.length - 1; j++) {
          const a = s.points[j];
          const b = s.points[j + 1];
          if (distToSegment(wx, wy, a.x, a.y, b.x, b.y) <= tol) {
            hit = true;
            break;
          }
        }
      }
      if (hit) removed = true;
      else kept.push(s);
    }

    if (removed) {
      if (this.eraseSession) this.eraseSession.erasedAny = true;
      this.doc = {...this.doc, strokes: kept};
      this.spatial.sync(this.doc.nodes, this.doc.edges, kept);
      this.requestCanvasFrame(false, false, true);
    }
  }

  clearAllStrokes(): void {
    if (!this.strokes.length) return;
    this.mutateDoc((draft) => {
      draft.strokes = [];
    });
    this.showToast(this.i18n.t('whiteboard.toast.strokesCleared'));
  }

  // ==================== Stage Pointer Interactions ====================

  onStagePointerDown(event: PointerEvent): void {
    this.openDockMenu = null;

    if (event.button === 1 || (event.button === 0 && (this.spacePressed || this.tool === 'pan'))) {
      event.preventDefault();
      this.isPanning = true;
      this.panSession = {
        startX: event.clientX,
        startY: event.clientY,
        origX: this.viewport.x,
        origY: this.viewport.y,
      };
      this.cdr.markForCheck();
      return;
    }

    if (event.button !== 0) return;

    if (this.tool === 'pen' || this.tool === 'highlighter') {
      event.preventDefault();
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      this.activeStroke = {
        id: uid('stroke'),
        tool: this.tool,
        color: this.tool === 'highlighter' ? this.highlighterColor : this.penColor,
        width: this.tool === 'highlighter' ? this.highlighterWidth : this.penWidth,
        opacity: this.tool === 'highlighter' ? 0.36 : 1,
        points: [{x: world.x, y: world.y}],
      };
      this.requestCanvasFrame(false, false, true);
      return;
    }

    if (this.tool === 'eraser') {
      event.preventDefault();
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      this.eraseSession = {snapshot: this.takeSnapshot(), erasedAny: false};
      this.eraseAtWorld(world.x, world.y);
      return;
    }

    if (this.tool === 'laser') {
      event.preventDefault();
      const pt = this.clientToStage(event.clientX, event.clientY);
      this.laserDrawing = true;
      this.pushLaserPoint(pt.x, pt.y, true);
      return;
    }

    // In Canvas LOD mode (zoomed out with > 140 nodes), check O(1) spatial hit-test to promote clicked card to DOM!
    if (this.inCanvasLodMode) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      const hitNode = this.spatial.hitTestPoint(world.x, world.y);
      if (hitNode) {
        this.onNodePointerDown(event, hitNode);
        this.reconcileVisibleDom(true);
        this.cdr.detectChanges();
        this.bindDragDomElements();
        return;
      }
    }

    // Geometric fallback for dragging empty space inside active group / multi-selection bounds
    const sb = this.selectionBounds;
    if (sb && !sb.allLocked && !event.shiftKey) {
      const ptCheck = this.clientToStage(event.clientX, event.clientY);
      const worldCheck = this.screenToWorld(ptCheck.x, ptCheck.y);
      const inBounds =
        worldCheck.x >= sb.x &&
        worldCheck.x <= sb.x + sb.width &&
        worldCheck.y >= sb.y &&
        worldCheck.y <= sb.y + sb.height;
      if (inBounds) {
        if (sb.kind === 'group-context' && sb.groupId) {
          this.onGroupContextEmptyPointerDown(event, sb.groupId);
          return;
        }
        if (sb.kind !== 'group-context') {
          this.onSelectionBoundsPointerDown(event);
          return;
        }
      }
    }

    if (this.activePdfDrawer || this.activeNoteDrawer) {
      this.activePdfDrawer = null;
      this.activeNoteDrawer = null;
      this.editingNodeId = null;
      this.editingEdgeId = null;
      this.selectedEdgeId = null;
      if (!event.shiftKey) {
        this.selectedNodeIds = new Set();
      }
      this.cdr.markForCheck();
      return;
    }

    const hadSelectionBounds = Boolean(sb);
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;
    if (!event.shiftKey) {
      this.selectedNodeIds = new Set();
    }

    const pt = this.clientToStage(event.clientX, event.clientY);
    this.marqueeSession = {
      startScreenX: pt.x,
      startScreenY: pt.y,
      additive: event.shiftKey,
      baseSelected: new Set(this.selectedNodeIds),
    };
    this.reconcileVisibleDom(false);
    this.cdr.markForCheck();
    if (hadSelectionBounds && !event.shiftKey) {
      this.flushWorldLayerRepaint();
    }
  }

  onNodePointerDown(event: PointerEvent, node: WhiteboardNode): void {
    this.openDockMenu = null;
    if (event.button === 1 || this.spacePressed || this.tool === 'pan' || this.isDrawTool || this.isLaserTool) {
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();

    if (this.editingNodeId === node.id) return;

    // 当已选中整组/多选且位于某个背景分区（frame）之上时，点击组内空白不应被底层分区截胡
    if (node.type === 'frame' && !this.selectedNodeIds.has(node.id) && !event.shiftKey) {
      const sb = this.selectionBounds;
      if (sb && !sb.allLocked) {
        const ptCheck = this.clientToStage(event.clientX, event.clientY);
        const worldCheck = this.screenToWorld(ptCheck.x, ptCheck.y);
        if (
          worldCheck.x >= sb.x &&
          worldCheck.x <= sb.x + sb.width &&
          worldCheck.y >= sb.y &&
          worldCheck.y <= sb.y + sb.height
        ) {
          if (sb.kind === 'group-context' && sb.groupId) {
            this.onGroupContextEmptyPointerDown(event, sb.groupId);
            return;
          }
          if (sb.kind !== 'group-context') {
            this.onSelectionBoundsPointerDown(event);
            return;
          }
        }
      }
    }

    const active = getDeepActiveElement();
    if (active instanceof HTMLElement && isTextEditableElement(active)) {
      active.blur();
    }
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;

    const directMemberSelect = event.altKey || event.metaKey || event.ctrlKey;
    const isSameGroupDrill =
      Boolean(node.groupId) &&
      this.selectedNodeIds.size === 1 &&
      this.singleSelectedNode?.groupId === node.groupId;

    const groupIds =
      node.groupId && !directMemberSelect && !isSameGroupDrill
        ? this.doc.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id)
        : [node.id];

    let drillCandidateNodeId: string | undefined;

    if (event.shiftKey) {
      const next = new Set(this.selectedNodeIds);
      const allIn = groupIds.every((id) => next.has(id));
      for (const id of groupIds) {
        if (allIn) next.delete(id);
        else next.add(id);
      }
      this.selectedNodeIds = next;
    } else if (directMemberSelect) {
      // ⌘ / ⌥ + 单击：一步穿透直达单选组内成员
      this.selectedNodeIds = new Set([node.id]);
      this.lastGroupDrillNodeId = node.id;
      this.lastGroupDrillTime = Date.now();
    } else if (!this.selectedNodeIds.has(node.id)) {
      this.selectedNodeIds = new Set(groupIds);
    } else if (node.groupId && this.selectedNodeIds.size > 1) {
      // 整组已选中时再次点击某成员：若拖拽则移动整组，若未拖拽则松手后深入单选该成员（不进编辑态）
      drillCandidateNodeId = node.id;
    }

    if (node.locked) {
      if (drillCandidateNodeId) {
        this.selectedNodeIds = new Set([drillCandidateNodeId]);
        this.lastGroupDrillNodeId = drillCandidateNodeId;
        this.lastGroupDrillTime = Date.now();
      }
      this.cdr.markForCheck();
      return;
    }

    this.startDragForSelectedNodes(event, drillCandidateNodeId);
  }

  onSelectionBoundsPointerDown(event: PointerEvent): void {
    this.openDockMenu = null;
    if (event.button === 1 || this.spacePressed || this.tool === 'pan' || this.isDrawTool || this.isLaserTool) {
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const active = getDeepActiveElement();
    if (active instanceof HTMLElement && isTextEditableElement(active)) {
      active.blur();
    }
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;
    this.startDragForSelectedNodes(event);
  }

  onGroupContextBadgePointerDown(event: PointerEvent): void {
    this.openDockMenu = null;
    if (event.button === 1 || this.spacePressed || this.tool === 'pan' || this.isDrawTool || this.isLaserTool) {
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const sb = this.selectionBounds;
    if (!sb?.groupId) return;

    const active = getDeepActiveElement();
    if (active instanceof HTMLElement && isTextEditableElement(active)) {
      active.blur();
    }
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;

    const members = this.doc.nodes.filter((n) => n.groupId === sb.groupId).map((n) => n.id);
    if (members.length > 1) {
      this.selectedNodeIds = new Set(members);
      this.startDragForSelectedNodes(event);
    }
  }

  onGroupContextEmptyPointerDown(event: PointerEvent, groupId: string): void {
    this.openDockMenu = null;
    if (event.button === 1 || this.spacePressed || this.tool === 'pan' || this.isDrawTool || this.isLaserTool) {
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const active = getDeepActiveElement();
    if (active instanceof HTMLElement && isTextEditableElement(active)) {
      active.blur();
    }
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;

    const members = this.doc.nodes.filter((n) => n.groupId === groupId).map((n) => n.id);
    if (members.length > 1) {
      this.startDragForSelectedNodes(event, undefined, {
        overrideIds: members,
        promoteGroupOnDrag: groupId,
        clearSelectionOnClick: true,
      });
    }
  }

  onSelectionBoundsResizeDown(event: PointerEvent, handle: 'nw' | 'ne' | 'sw' | 'se'): void {
    this.openDockMenu = null;
    if (this.spacePressed || this.tool === 'pan' || this.isDrawTool || this.isLaserTool) {
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    const active = getDeepActiveElement();
    if (active instanceof HTMLElement && isTextEditableElement(active)) {
      active.blur();
    }
    this.editingNodeId = null;
    this.editingEdgeId = null;
    this.selectedEdgeId = null;

    const unlockedNodes: WhiteboardNode[] = [];
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id) ?? this.doc.nodes.find((item) => item.id === id);
      if (n && !n.locked) unlockedNodes.push(n);
    }
    if (unlockedNodes.length < 2) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < unlockedNodes.length; i++) {
      const n = unlockedNodes[i];
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }
    const origW = Math.max(1, maxX - minX);
    const origH = Math.max(1, maxY - minY);

    const pt = this.clientToStage(event.clientX, event.clientY);
    const world = this.screenToWorld(pt.x, pt.y);
    const worldEl = this.worldRef?.nativeElement;

    const domById = new Map<string, HTMLElement>();
    if (worldEl) {
      const domNodes = worldEl.querySelectorAll<HTMLElement>('.wb-node[data-node-id]');
      for (let i = 0; i < domNodes.length; i++) {
        const id = domNodes[i].getAttribute('data-node-id');
        if (id) domById.set(id, domNodes[i]);
      }
    }

    const members: NonNullable<typeof this.groupResizeSession>['members'] = [];
    const memberById = new Map<string, {curX: number; curY: number; curW: number; curH: number}>();
    for (let i = 0; i < unlockedNodes.length; i++) {
      const n = unlockedNodes[i];
      const def = getWidgetDefinition(n.type);
      const entry = {
        id: n.id,
        origX: n.x,
        origY: n.y,
        origW: n.width,
        origH: n.height,
        minW: Math.min(n.width, Math.max(28, Math.round((def?.minSize.width ?? 60) * 0.5))),
        minH: Math.min(n.height, Math.max(24, Math.round((def?.minSize.height ?? 36) * 0.5))),
        curX: n.x,
        curY: n.y,
        curW: n.width,
        curH: n.height,
        domEl: domById.get(n.id) ?? null,
      };
      members.push(entry);
      memberById.set(n.id, entry);
    }

    const boundsEls = worldEl
      ? Array.from(worldEl.querySelectorAll<HTMLElement>('[data-drag-follow="1"]'))
      : [];

    const affectedEdges: NonNullable<typeof this.groupResizeSession>['affectedEdges'] = [];
    if (worldEl) {
      const seenEdges = new Set<string>();
      const edgeGroupById = new Map<string, SVGGElement>();
      const edgeGroups = worldEl.querySelectorAll<SVGGElement>('.wb-edge-group[data-edge-id]');
      for (let i = 0; i < edgeGroups.length; i++) {
        const eid = edgeGroups[i].getAttribute('data-edge-id');
        if (eid) edgeGroupById.set(eid, edgeGroups[i]);
      }
      const labelById = new Map<string, HTMLElement>();
      const labelEls = worldEl.querySelectorAll<HTMLElement>('.wb-edge-label[data-edge-id]');
      for (let i = 0; i < labelEls.length; i++) {
        const eid = labelEls[i].getAttribute('data-edge-id');
        if (eid) labelById.set(eid, labelEls[i]);
      }
      for (const n of unlockedNodes) {
        const connected = this.spatial.edgesByNodeId.get(n.id) || [];
        for (let i = 0; i < connected.length; i++) {
          const edge = connected[i];
          if (seenEdges.has(edge.id)) continue;
          seenEdges.add(edge.id);
          const g = edgeGroupById.get(edge.id);
          const fromNode = this.spatial.nodeById.get(edge.fromNodeId);
          const toNode = this.spatial.nodeById.get(edge.toNodeId);
          if (!g || !fromNode || !toNode) continue;
          const p1 = this.getAnchorPoint(fromNode, edge.fromAnchor);
          const p2 = this.getAnchorPoint(toNode, edge.toAnchor);
          affectedEdges.push({
            edge,
            fromNode,
            toNode,
            groupEl: g,
            labelEl: labelById.get(edge.id) ?? null,
            labelBase: {x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5},
          });
        }
      }
    }

    this.groupResizeSession = {
      handle,
      startWorldX: world.x,
      startWorldY: world.y,
      origX: minX,
      origY: minY,
      origW,
      origH,
      curX: minX,
      curY: minY,
      curW: origW,
      curH: origH,
      pad: 10,
      members,
      memberById,
      boundsEls,
      affectedEdges,
      edgesHidden: false,
      moved: false,
      snapshot: this.takeSnapshot(),
    };
  }

  private startDragForSelectedNodes(
    event: PointerEvent,
    drillCandidateNodeId?: string,
    opts?: {
      overrideIds?: Iterable<string>;
      promoteGroupOnDrag?: string;
      clearSelectionOnClick?: boolean;
    },
  ): void {
    const pt = this.clientToStage(event.clientX, event.clientY);
    const world = this.screenToWorld(pt.x, pt.y);
    const origins = new Map<string, {x: number; y: number}>();
    const selectedFrames: WhiteboardNode[] = [];
    const ids = opts?.overrideIds ?? this.selectedNodeIds;

    for (const id of ids) {
      const n = this.spatial.nodeById.get(id);
      if (n && !n.locked) {
        origins.set(n.id, {x: n.x, y: n.y});
        if (n.type === 'frame') selectedFrames.push(n);
      }
    }

    // Spatial-accelerated Frame children lookup (including strictly nested child frames!)
    for (const f of selectedFrames) {
      const candidates = this.spatial.queryRect({
        minX: f.x,
        minY: f.y,
        maxX: f.x + f.width,
        maxY: f.y + f.height,
      });
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (c.id === f.id || c.locked || origins.has(c.id)) continue;
        if (c.type === 'frame') {
          // 仅携带严格嵌套在当前分区内部的较小子分区
          if (
            c.width >= f.width ||
            c.height >= f.height ||
            c.x < f.x ||
            c.y < f.y ||
            c.x + c.width > f.x + f.width ||
            c.y + c.height > f.y + f.height
          ) {
            continue;
          }
          origins.set(c.id, {x: c.x, y: c.y});
          continue;
        }
        const cx = c.x + c.width * 0.5;
        const cy = c.y + c.height * 0.5;
        if (cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height) {
          // Ensure a dragged Frame only carries children it actually owns (smallest enclosing Frame,
          // tie-broken by highest zIndex), preventing overlapping sibling Frames from stealing cards.
          const owner = this.findOwningFrame(cx, cy);
          if (!owner || owner.id === f.id) {
            origins.set(c.id, {x: c.x, y: c.y});
          }
        }
      }
    }

    if (!origins.size) return;

    this.dragSession = {
      startWorldX: world.x,
      startWorldY: world.y,
      origins,
      domEls: new Map(),
      affectedEdges: [],
      edgesHidden: false,
      lastDx: 0,
      lastDy: 0,
      moved: false,
      drillCandidateNodeId,
      promoteGroupOnDrag: opts?.promoteGroupOnDrag,
      clearSelectionOnClick: opts?.clearSelectionOnClick,
      snapshot: this.takeSnapshot(),
    };
    this.reconcileVisibleDom(this.inCanvasLodMode);
    this.cdr.detectChanges();
    this.bindDragDomElements();
  }

  private bindDragDomElements(): void {
    if (!this.dragSession) return;
    const worldEl = this.worldRef?.nativeElement;
    if (!worldEl) return;
    this.dragSession.domEls.clear();
    this.dragSession.affectedEdges = [];
    this.dragSession.liveGroupContext = undefined;
    if (this.dragSession.frameDrop?.activeFrameEl) {
      this.dragSession.frameDrop.activeFrameEl.classList.remove('is-drop-target');
    }
    this.dragSession.frameDrop = undefined;

    const domById = new Map<string, HTMLElement>();
    const domNodes = worldEl.querySelectorAll<HTMLElement>('.wb-node[data-node-id]');
    for (let i = 0; i < domNodes.length; i++) {
      const el = domNodes[i];
      const id = el.getAttribute('data-node-id');
      if (id) {
        domById.set(id, el);
        if (this.dragSession.origins.has(id)) {
          this.dragSession.domEls.set(id, el);
        }
      }
    }
    const followEls = worldEl.querySelectorAll<HTMLElement>('[data-drag-follow="1"]');
    for (let i = 0; i < followEls.length; i++) {
      this.dragSession.domEls.set(`__selection_bounds_${i}`, followEls[i]);
    }

    // Figma 细节 1：在 group-context 下拖动组内单个成员时，实时伸缩外层虚线参考组框（0 CD）
    const sb = this.selectionBounds;
    if (sb?.kind === 'group-context' && sb.groupId && !this.dragSession.promoteGroupOnDrag) {
      let staticMinX = Infinity;
      let staticMinY = Infinity;
      let staticMaxX = -Infinity;
      let staticMaxY = -Infinity;
      const dragged: Array<{origX: number; origY: number; width: number; height: number}> = [];
      for (let i = 0; i < this.doc.nodes.length; i++) {
        const n = this.doc.nodes[i];
        if (n.groupId !== sb.groupId) continue;
        if (this.dragSession.origins.has(n.id)) {
          dragged.push({origX: n.x, origY: n.y, width: n.width, height: n.height});
        } else {
          if (n.x < staticMinX) staticMinX = n.x;
          if (n.y < staticMinY) staticMinY = n.y;
          if (n.x + n.width > staticMaxX) staticMaxX = n.x + n.width;
          if (n.y + n.height > staticMaxY) staticMaxY = n.y + n.height;
        }
      }
      if (dragged.length > 0) {
        const boundsEls = Array.from(
          worldEl.querySelectorAll<HTMLElement>(
            '.wb-selection-bounds.is-group-context, .wb-selection-bounds-hit[data-drag-follow="0"]',
          ),
        );
        if (boundsEls.length > 0) {
          this.dragSession.liveGroupContext = {
            staticMinX,
            staticMinY,
            staticMaxX,
            staticMaxY,
            dragged,
            boundsEls,
            pad: 10,
          };
        }
      }
    }

    // Figma / FigJam 细节 2：拖拽节点或分组经过分区（frame）上方时，实时高亮目标分区边框
    let dragMinX = Infinity;
    let dragMinY = Infinity;
    let dragMaxX = -Infinity;
    let dragMaxY = -Infinity;
    let isDraggingFrame = false;
    for (const id of this.dragSession.origins.keys()) {
      const n = this.spatial.nodeById.get(id);
      if (!n) continue;
      if (n.type === 'frame') isDraggingFrame = true;
      if (n.x < dragMinX) dragMinX = n.x;
      if (n.y < dragMinY) dragMinY = n.y;
      if (n.x + n.width > dragMaxX) dragMaxX = n.x + n.width;
      if (n.y + n.height > dragMaxY) dragMaxY = n.y + n.height;
    }
    if (Number.isFinite(dragMinX) && Number.isFinite(dragMinY)) {
      const candidateFrames: Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
        zIndex: number;
        domEl: HTMLElement | null;
      }> = [];
      for (let i = 0; i < this.doc.nodes.length; i++) {
        const n = this.doc.nodes[i];
        if (n.type !== 'frame' || this.dragSession.origins.has(n.id)) continue;
        candidateFrames.push({
          id: n.id,
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          zIndex: n.zIndex,
          domEl: domById.get(n.id) ?? null,
        });
      }
      if (candidateFrames.length > 0) {
        // 面积更小的内层嵌套分区优先命中
        candidateFrames.sort((a, b) => a.width * a.height - b.width * b.height);
        this.dragSession.frameDrop = {
          dragCenterX: (dragMinX + dragMaxX) * 0.5,
          dragCenterY: (dragMinY + dragMaxY) * 0.5,
          dragW: dragMaxX - dragMinX,
          dragH: dragMaxY - dragMinY,
          isDraggingFrame,
          frames: candidateFrames,
          activeFrameId: null,
          activeFrameEl: null,
          activeFrameZ: 0,
        };
      }
    }

    // Bind connected SVG edge groups & edge labels ONCE on drag start.
    // Moving edges are rendered on Canvas 2D (#worldCanvasRef) so ZERO SVG mutations occur inside .wb-world!
    const seenEdges = new Set<string>();
    const edgeGroupById = new Map<string, SVGGElement>();
    const edgeGroups = worldEl.querySelectorAll<SVGGElement>('.wb-edge-group[data-edge-id]');
    for (let i = 0; i < edgeGroups.length; i++) {
      const g = edgeGroups[i];
      const eid = g.getAttribute('data-edge-id');
      if (eid) edgeGroupById.set(eid, g);
    }
    const labelById = new Map<string, HTMLElement>();
    const labelEls = worldEl.querySelectorAll<HTMLElement>('.wb-edge-label[data-edge-id]');
    for (let i = 0; i < labelEls.length; i++) {
      const l = labelEls[i];
      const eid = l.getAttribute('data-edge-id');
      if (eid) labelById.set(eid, l);
    }

    for (const nodeId of this.dragSession.origins.keys()) {
      const connected = this.spatial.edgesByNodeId.get(nodeId);
      if (!connected) continue;
      for (let i = 0; i < connected.length; i++) {
        const edge = connected[i];
        if (seenEdges.has(edge.id)) continue;
        seenEdges.add(edge.id);
        const fromNode = this.spatial.nodeById.get(edge.fromNodeId);
        const toNode = this.spatial.nodeById.get(edge.toNodeId);
        if (!fromNode || !toNode) continue;
        const g = edgeGroupById.get(edge.id);
        if (!g) continue;
        const fromBase = this.getAnchorPoint(fromNode, edge.fromAnchor);
        const toBase = this.getAnchorPoint(toNode, edge.toAnchor);
        this.dragSession.affectedEdges.push({
          edge,
          fromBase,
          toBase,
          fromDragged: this.dragSession.origins.has(edge.fromNodeId),
          toDragged: this.dragSession.origins.has(edge.toNodeId),
          groupEl: g,
          labelEl: labelById.get(edge.id) ?? null,
          labelBase: {x: (fromBase.x + toBase.x) * 0.5, y: (fromBase.y + toBase.y) * 0.5},
        });
      }
    }
  }

  onNodeDoubleClick(event: MouseEvent, node: WhiteboardNode): void {
    if (this.isDrawTool || this.isLaserTool) return;
    event.stopPropagation();
    if (node.locked) return;

    // 整组选中时双击（或刚通过第二次点击深入单选该成员）：只深入单选该成员，绝不立刻进入文本编辑模式
    const justDrilled =
      this.lastGroupDrillNodeId === node.id && Date.now() - this.lastGroupDrillTime < 450;
    if (node.groupId && (this.selectedNodeIds.size > 1 || justDrilled)) {
      this.selectedNodeIds = new Set([node.id]);
      this.selectedEdgeId = null;
      this.editingNodeId = null;
      this.lastGroupDrillNodeId = node.id;
      this.lastGroupDrillTime = Date.now();
      this.cdr.markForCheck();
      return;
    }

    const def = getWidgetDefinition(node.type);
    if (def?.doubleClickToEdit) {
      this.selectedNodeIds = new Set([node.id]);
      this.selectedEdgeId = null;
      this.editingNodeId = node.id;
      this.cdr.markForCheck();
    }
  }

  onNodePointerEnter(nodeId: string): void {
    if (this.resizeSession || this.dragSession || this.groupResizeSession) return;
    if (this.hoveredNodeId !== nodeId) {
      this.hoveredNodeId = nodeId;
    }
  }

  onNodePointerLeave(nodeId: string): void {
    if (this.resizeSession || this.dragSession || this.groupResizeSession) return;
    if (this.hoveredNodeId === nodeId) {
      this.hoveredNodeId = null;
    }
  }

  onResizePointerDown(event: PointerEvent, node: WhiteboardNode, handle: ResizeHandle): void {
    event.stopPropagation();
    event.preventDefault();
    if (node.locked) return;

    const stageRect = this.stageRef.nativeElement.getBoundingClientRect();
    const pt = {x: event.clientX - stageRect.left, y: event.clientY - stageRect.top};
    const world = this.screenToWorld(pt.x, pt.y);
    const def = getWidgetDefinition(node.type);

    const worldEl = this.worldRef?.nativeElement;
    const domEl = worldEl?.querySelector<HTMLElement>(`.wb-node[data-node-id="${node.id}"]`) ?? null;
    if (domEl) {
      domEl.classList.add('is-resizing');
    }
    this.stageRef.nativeElement.classList.add('is-resizing-node');
    const affectedEdges: NonNullable<typeof this.resizeSession>['affectedEdges'] = [];
    if (worldEl) {
      const connected = this.spatial.edgesByNodeId.get(node.id) || [];
      if (connected.length) {
        const edgeGroupById = new Map<string, SVGGElement>();
        const edgeGroups = worldEl.querySelectorAll<SVGGElement>('.wb-edge-group[data-edge-id]');
        for (let i = 0; i < edgeGroups.length; i++) {
          const eid = edgeGroups[i].getAttribute('data-edge-id');
          if (eid) edgeGroupById.set(eid, edgeGroups[i]);
        }
        const labelById = new Map<string, HTMLElement>();
        const labelEls = worldEl.querySelectorAll<HTMLElement>('.wb-edge-label[data-edge-id]');
        for (let i = 0; i < labelEls.length; i++) {
          const eid = labelEls[i].getAttribute('data-edge-id');
          if (eid) labelById.set(eid, labelEls[i]);
        }
        for (let i = 0; i < connected.length; i++) {
          const edge = connected[i];
          const g = edgeGroupById.get(edge.id);
          const fromNode = this.spatial.nodeById.get(edge.fromNodeId);
          const toNode = this.spatial.nodeById.get(edge.toNodeId);
          if (!g || !fromNode || !toNode) continue;
          const p1 = this.getAnchorPoint(fromNode, edge.fromAnchor);
          const p2 = this.getAnchorPoint(toNode, edge.toAnchor);
          affectedEdges.push({
            edge,
            fromNode,
            toNode,
            groupEl: g,
            labelEl: labelById.get(edge.id) ?? null,
            labelBase: {x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5},
          });
        }
      }
    }

    let liveGroupContext: NonNullable<typeof this.resizeSession>['liveGroupContext'];
    if (node.groupId && worldEl) {
      let staticMinX = Infinity;
      let staticMinY = Infinity;
      let staticMaxX = -Infinity;
      let staticMaxY = -Infinity;
      let peerCount = 0;
      for (let i = 0; i < this.doc.nodes.length; i++) {
        const n = this.doc.nodes[i];
        if (n.groupId !== node.groupId || n.id === node.id) continue;
        peerCount++;
        if (n.x < staticMinX) staticMinX = n.x;
        if (n.y < staticMinY) staticMinY = n.y;
        if (n.x + n.width > staticMaxX) staticMaxX = n.x + n.width;
        if (n.y + n.height > staticMaxY) staticMaxY = n.y + n.height;
      }
      if (peerCount > 0) {
        const boundsEls = Array.from(
          worldEl.querySelectorAll<HTMLElement>(
            '.wb-selection-bounds.is-group-context, .wb-selection-bounds-hit[data-drag-follow="0"]',
          ),
        );
        if (boundsEls.length > 0) {
          liveGroupContext = {
            staticMinX,
            staticMinY,
            staticMaxX,
            staticMaxY,
            boundsEls,
            pad: 10,
          };
        }
      }
    }

    this.resizeSession = {
      nodeId: node.id,
      handle,
      startWorldX: world.x,
      startWorldY: world.y,
      stageLeft: stageRect.left,
      stageTop: stageRect.top,
      origX: node.x,
      origY: node.y,
      origW: node.width,
      origH: node.height,
      curX: node.x,
      curY: node.y,
      curW: node.width,
      curH: node.height,
      minW: def?.minSize.width ?? 80,
      minH: def?.minSize.height ?? 48,
      aspectLocked: Boolean(def?.aspectLocked),
      domEl,
      pendingClientX: event.clientX,
      pendingClientY: event.clientY,
      pendingShift: event.shiftKey,
      hasPendingFrame: false,
      liveGroupContext,
      affectedEdges,
      edgesHidden: false,
      moved: false,
      snapshot: this.takeSnapshot(),
    };
  }

  onAnchorPointerDown(event: PointerEvent, node: WhiteboardNode, side: AnchorSide): void {
    event.stopPropagation();
    event.preventDefault();
    const pos = this.getAnchorPoint(node, side);
    this.connecting = {
      fromNodeId: node.id,
      fromAnchor: side,
      fromX: pos.x,
      fromY: pos.y,
      curX: pos.x,
      curY: pos.y,
      hoverNodeId: null,
      hoverAnchor: null,
    };
    this.cdr.markForCheck();
  }

  private lastCursorEmitAt = 0;

  get peerCursorScale(): number {
    return Math.max(0.7, Math.min(2.2, 1 / Math.max(0.25, this.viewport.zoom || 1)));
  }

  private onGlobalPointerMove(event: PointerEvent): void {
    // Fast-path: during active node resize, never call getBoundingClientRect() on raw pointermove!
    // Coalesce 120-240Hz pointer events strictly to 1 rAF per vsync for locked 60-120fps in WKWebView.
    if (this.resizeSession) {
      const s = this.resizeSession;
      s.pendingClientX = event.clientX;
      s.pendingClientY = event.clientY;
      s.pendingShift = event.shiftKey;
      s.hasPendingFrame = true;
      if (this.resizeRafId === null) {
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          this.flushResizeFrame();
        });
      }
      return;
    }

    // Live peer cursor broadcast (throttled ~70ms, 100% outside Angular!)
    const nowCursor = Date.now();
    if (nowCursor - this.lastCursorEmitAt >= 70 && this.stageRef?.nativeElement) {
      const rect = this.stageRef.nativeElement.getBoundingClientRect();
      if (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      ) {
        this.lastCursorEmitAt = nowCursor;
        const wpt = this.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
        const editing = Boolean(
          this.dragSession ||
            this.resizeSession ||
            this.activeStroke ||
            this.connecting ||
            this.eraseSession ||
            this.editingNodeId,
        );
        this.cursorMove.emit({
          x: wpt.x,
          y: wpt.y,
          editing,
          tool: this.tool,
          selectedIds: Array.from(this.selectedNodeIds),
        });
      }
    }

    // 1. Pan — 100% outside Angular!
    if (this.panSession) {
      const dx = event.clientX - this.panSession.startX;
      const dy = event.clientY - this.panSession.startY;
      this.setViewport(
        {...this.viewport, x: this.panSession.origX + dx, y: this.panSession.origY + dy},
        true,
      );
      return;
    }

    // 2. Live Freehand Drawing — 100% outside Angular, direct Canvas 2D!
    if (this.activeStroke) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      const pts = this.activeStroke.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(world.x - last.x, world.y - last.y) < 1.8 / this.viewport.zoom) {
        return;
      }
      pts.push({x: world.x, y: world.y});
      this.requestCanvasFrame(false, false, true);
      return;
    }

    // 2b. Live Laser Pointer — 100% outside Angular, zero document mutation!
    if (this.laserDrawing) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      this.laserCursor = pt;
      this.pushLaserPoint(pt.x, pt.y, false);
      return;
    }

    if (this.tool === 'laser') {
      const rect = this.stageRef.nativeElement.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      const nextCursor = inside
        ? {x: event.clientX - rect.left, y: event.clientY - rect.top}
        : null;
      if (nextCursor || this.laserCursor) {
        this.laserCursor = nextCursor;
        this.requestCanvasFrame(false, false, true);
      }
      return;
    }

    // 3. Eraser — 100% outside Angular, spatial AABB culled!
    if (this.eraseSession) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      this.eraseAtWorld(world.x, world.y);
      return;
    }

    // 4. GPU-Composited Zero-CD Node & Group Dragging — 100% outside Angular!
    if (this.dragSession) {
      const s = this.dragSession;
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      let dx = world.x - s.startWorldX;
      let dy = world.y - s.startWorldY;
      if (!s.moved && Math.hypot(dx, dy) < 2) return;
      if (!s.moved && s.promoteGroupOnDrag) {
        const gid = s.promoteGroupOnDrag;
        s.promoteGroupOnDrag = undefined;
        s.clearSelectionOnClick = false;
        this.zone.run(() => {
          const members = this.doc.nodes.filter((n) => n.groupId === gid).map((n) => n.id);
          if (members.length > 1) {
            this.selectedNodeIds = new Set(members);
          }
          this.cdr.detectChanges();
          this.bindDragDomElements();
        });
      }
      s.moved = true;

      let guides: SnapGuide[] = [];
      if (!event.altKey) {
        const snap = this.computeSnap(s.origins, dx, dy);
        dx += snap.adjustX;
        dy += snap.adjustY;
        guides = snap.guides;
      }

      const rdx = Math.round(dx);
      const rdy = Math.round(dy);
      s.lastDx = rdx;
      s.lastDy = rdy;

      // Keep 2D translate (no translate3d / will-change) inside 2D .wb-world so WKWebView never
      // promotes .wb-world to a 1x stretched GPU texture and blurs stationary text at non-100% zoom.
      const transformStr = `translate(${rdx}px, ${rdy}px)`;
      s.domEls.forEach((el) => {
        el.style.transform = transformStr;
      });

      // Figma 细节 1：拖动组内单个成员时，实时伸缩外层虚线参考组框（0 CD）
      if (s.liveGroupContext) {
        const lg = s.liveGroupContext;
        let minX = lg.staticMinX;
        let minY = lg.staticMinY;
        let maxX = lg.staticMaxX;
        let maxY = lg.staticMaxY;
        for (let i = 0; i < lg.dragged.length; i++) {
          const d = lg.dragged[i];
          const nx = d.origX + rdx;
          const ny = d.origY + rdy;
          if (nx < minX) minX = nx;
          if (ny < minY) minY = ny;
          if (nx + d.width > maxX) maxX = nx + d.width;
          if (ny + d.height > maxY) maxY = ny + d.height;
        }
        if (Number.isFinite(minX) && Number.isFinite(minY)) {
          const bx = minX - lg.pad;
          const by = minY - lg.pad;
          const bw = Math.max(24, maxX - minX + lg.pad * 2);
          const bh = Math.max(24, maxY - minY + lg.pad * 2);
          this.applySelectionBoundsRect(lg.boundsEls, bx, by, bw, bh);
        }
      }

      // Figma / FigJam 细节 2：拖拽经过分区（frame）上方时实时高亮目标分区边框（0 CD）
      if (s.frameDrop) {
        const fd = s.frameDrop;
        const cx = fd.dragCenterX + rdx;
        const cy = fd.dragCenterY + rdy;
        let hit: (typeof fd.frames)[number] | null = null;
        for (let i = 0; i < fd.frames.length; i++) {
          const f = fd.frames[i];
          if (fd.isDraggingFrame && (fd.dragW >= f.width || fd.dragH >= f.height)) {
            continue;
          }
          if (cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height) {
            hit = f;
            break;
          }
        }
        const nextId = hit ? hit.id : null;
        if (nextId !== fd.activeFrameId) {
          if (fd.activeFrameEl) {
            fd.activeFrameEl.classList.remove('is-drop-target');
          }
          fd.activeFrameId = nextId;
          fd.activeFrameEl = hit?.domEl ?? null;
          fd.activeFrameZ = hit ? hit.zIndex : 0;
          if (fd.activeFrameEl) {
            fd.activeFrameEl.classList.add('is-drop-target');
          }
        }
      }

      // Real-time connector follow via Canvas 2D (#worldCanvasRef) + GPU label transform:
      // ZERO SVG mutations inside 2D .wb-world -> stationary mega-cards are NEVER repainted during drag!
      if (s.affectedEdges.length) {
        if (!s.edgesHidden) {
          s.edgesHidden = true;
          for (let i = 0; i < s.affectedEdges.length; i++) {
            s.affectedEdges[i].groupEl.style.visibility = 'hidden';
          }
        }
        const live: LiveDragEdge[] = [];
        for (let i = 0; i < s.affectedEdges.length; i++) {
          const ae = s.affectedEdges[i];
          const p1 = {
            x: ae.fromBase.x + (ae.fromDragged ? rdx : 0),
            y: ae.fromBase.y + (ae.fromDragged ? rdy : 0),
          };
          const p2 = {
            x: ae.toBase.x + (ae.toDragged ? rdx : 0),
            y: ae.toBase.y + (ae.toDragged ? rdy : 0),
          };
          live.push({edge: ae.edge, p1, p2, selected: this.selectedEdgeId === ae.edge.id});
          if (ae.labelEl) {
            const ldx = (p1.x + p2.x) * 0.5 - ae.labelBase.x;
            const ldy = (p1.y + p2.y) * 0.5 - ae.labelBase.y;
            ae.labelEl.style.transform = `translate(${ldx}px, ${ldy}px) translate(-50%, -50%)`;
          }
        }
        this.liveDragEdges = live;
        this.requestCanvasFrame(false, true, true);
      } else {
        this.requestCanvasFrame(false, false, true);
      }

      this.snapGuides = guides;
      return;
    }

    if (this.connecting) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      this.zone.run(() => {
        const hit = this.findNearestTargetAnchor(world.x, world.y, this.connecting!.fromNodeId);
        this.connecting = {
          ...this.connecting!,
          curX: hit ? hit.x : world.x,
          curY: hit ? hit.y : world.y,
          hoverNodeId: hit ? hit.nodeId : null,
          hoverAnchor: hit ? hit.side : null,
        };
        this.cdr.markForCheck();
      });
      return;
    }

    if (this.groupResizeSession) {
      const s = this.groupResizeSession;
      const pt = this.clientToStage(event.clientX, event.clientY);
      const world = this.screenToWorld(pt.x, pt.y);
      const dx = world.x - s.startWorldX;
      const dy = world.y - s.startWorldY;

      const minBoxW = Math.max(48, Math.round(s.origW * 0.25));
      const minBoxH = Math.max(40, Math.round(s.origH * 0.25));

      let nx = s.origX;
      let ny = s.origY;
      let nw = s.origW;
      let nh = s.origH;

      if (s.handle.includes('e')) nw = Math.max(minBoxW, s.origW + dx);
      if (s.handle.includes('s')) nh = Math.max(minBoxH, s.origH + dy);
      if (s.handle.includes('w')) {
        nw = Math.max(minBoxW, s.origW - dx);
        nx = s.origX + (s.origW - nw);
      }
      if (s.handle.includes('n')) {
        nh = Math.max(minBoxH, s.origH - dy);
        ny = s.origY + (s.origH - nh);
      }

      if (event.shiftKey) {
        const ratio = s.origW / Math.max(1, s.origH);
        const dw = Math.abs(nw - s.origW);
        const dh = Math.abs(nh - s.origH);
        if (dw >= dh) {
          nh = Math.max(minBoxH, Math.round(nw / ratio));
          if (s.handle.includes('n')) ny = s.origY + (s.origH - nh);
        } else {
          nw = Math.max(minBoxW, Math.round(nh * ratio));
          if (s.handle.includes('w')) nx = s.origX + (s.origW - nw);
        }
      }

      const sx = nw / Math.max(1, s.origW);
      const sy = nh / Math.max(1, s.origH);
      s.moved = true;
      s.curX = Math.round(nx);
      s.curY = Math.round(ny);
      s.curW = Math.round(nw);
      s.curH = Math.round(nh);

      let actualMinX = Infinity;
      let actualMinY = Infinity;
      let actualMaxX = -Infinity;
      let actualMaxY = -Infinity;

      for (let i = 0; i < s.members.length; i++) {
        const m = s.members[i];
        const mx = Math.round(nx + (m.origX - s.origX) * sx);
        const my = Math.round(ny + (m.origY - s.origY) * sy);
        const mw = Math.max(m.minW, Math.round(m.origW * sx));
        const mh = Math.max(m.minH, Math.round(m.origH * sy));
        m.curX = mx;
        m.curY = my;
        m.curW = mw;
        m.curH = mh;
        if (m.domEl) {
          m.domEl.style.left = `${mx}px`;
          m.domEl.style.top = `${my}px`;
          m.domEl.style.width = `${mw}px`;
          m.domEl.style.height = `${mh}px`;
        }
        if (mx < actualMinX) actualMinX = mx;
        if (my < actualMinY) actualMinY = my;
        if (mx + mw > actualMaxX) actualMaxX = mx + mw;
        if (my + mh > actualMaxY) actualMaxY = my + mh;
      }

      if (Number.isFinite(actualMinX) && Number.isFinite(actualMinY)) {
        const bx = actualMinX - s.pad;
        const by = actualMinY - s.pad;
        const bw = Math.max(24, actualMaxX - actualMinX + s.pad * 2);
        const bh = Math.max(24, actualMaxY - actualMinY + s.pad * 2);
        this.applySelectionBoundsRect(s.boundsEls, bx, by, bw, bh);
      }

      const badgeEl = this.resizeBadgeRef?.nativeElement;
      if (badgeEl) {
        const bx = Math.min(this.stageWidth - 96, Math.max(8, (s.curX + s.curW) * this.viewport.zoom + this.viewport.x + 10));
        const by = Math.min(this.stageHeight - 36, Math.max(8, (s.curY + s.curH) * this.viewport.zoom + this.viewport.y + 8));
        badgeEl.textContent = `${s.curW} × ${s.curH}`;
        badgeEl.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0)`;
        badgeEl.style.display = 'block';
      }

      if (s.affectedEdges.length) {
        if (!s.edgesHidden) {
          s.edgesHidden = true;
          for (let i = 0; i < s.affectedEdges.length; i++) {
            s.affectedEdges[i].groupEl.style.visibility = 'hidden';
          }
        }
        const live: LiveDragEdge[] = [];
        for (let i = 0; i < s.affectedEdges.length; i++) {
          const ae = s.affectedEdges[i];
          const fm = s.memberById.get(ae.edge.fromNodeId);
          const tm = s.memberById.get(ae.edge.toNodeId);
          const fromN = fm
            ? {...ae.fromNode, x: fm.curX, y: fm.curY, width: fm.curW, height: fm.curH}
            : ae.fromNode;
          const toN = tm
            ? {...ae.toNode, x: tm.curX, y: tm.curY, width: tm.curW, height: tm.curH}
            : ae.toNode;
          const p1 = this.getAnchorPoint(fromN, ae.edge.fromAnchor);
          const p2 = this.getAnchorPoint(toN, ae.edge.toAnchor);
          live.push({edge: ae.edge, p1, p2, selected: this.selectedEdgeId === ae.edge.id});
          if (ae.labelEl) {
            const ldx = (p1.x + p2.x) * 0.5 - ae.labelBase.x;
            const ldy = (p1.y + p2.y) * 0.5 - ae.labelBase.y;
            ae.labelEl.style.transform = `translate(${ldx}px, ${ldy}px) translate(-50%, -50%)`;
          }
        }
        this.liveDragEdges = live;
        this.requestCanvasFrame(false, true, false);
      }
      return;
    }

    if (this.marqueeSession) {
      const pt = this.clientToStage(event.clientX, event.clientY);
      const x = Math.min(this.marqueeSession.startScreenX, pt.x);
      const y = Math.min(this.marqueeSession.startScreenY, pt.y);
      const width = Math.abs(pt.x - this.marqueeSession.startScreenX);
      const height = Math.abs(pt.y - this.marqueeSession.startScreenY);
      if (width < 4 && height < 4) return;

      const w1 = this.screenToWorld(x, y);
      const w2 = this.screenToWorld(x + width, y + height);

      this.zone.run(() => {
        this.marquee = {x, y, width, height};
        const next = new Set(this.marqueeSession!.additive ? this.marqueeSession!.baseSelected : []);
        const hitGroups = new Set<string>();
        const hits = this.spatial.queryRect({minX: w1.x, minY: w1.y, maxX: w2.x, maxY: w2.y});
        for (let i = 0; i < hits.length; i++) {
          const n = hits[i];
          if (n.type === 'frame') {
            if (n.x >= w1.x && n.x + n.width <= w2.x && n.y >= w1.y && n.y + n.height <= w2.y) {
              next.add(n.id);
              if (n.groupId && !event.metaKey) hitGroups.add(n.groupId);
            }
          } else {
            next.add(n.id);
            if (n.groupId && !event.metaKey) hitGroups.add(n.groupId);
          }
        }
        // Figma 习惯：框选碰到组内任意成员时自动包含整组（按住 ⌘ 可穿透单选）
        if (hitGroups.size > 0) {
          for (let i = 0; i < this.doc.nodes.length; i++) {
            const n = this.doc.nodes[i];
            if (n.groupId && hitGroups.has(n.groupId)) {
              next.add(n.id);
            }
          }
        }
        this.selectedNodeIds = next;
        this.cdr.markForCheck();
      });
    }
  }

  private flushResizeFrame(): void {
    const s = this.resizeSession;
    if (!s || !s.hasPendingFrame) return;
    s.hasPendingFrame = false;

    const ptX = s.pendingClientX - s.stageLeft;
    const ptY = s.pendingClientY - s.stageTop;
    const world = this.screenToWorld(ptX, ptY);
    const dx = world.x - s.startWorldX;
    const dy = world.y - s.startWorldY;

    let nx = s.origX;
    let ny = s.origY;
    let nw = s.origW;
    let nh = s.origH;

    const isCorner = s.handle.length === 2;
    const lockAspect = (s.aspectLocked || s.pendingShift) && isCorner;
    const ratio = s.origW / Math.max(1, s.origH);

    if (s.handle.includes('e')) nw = Math.max(s.minW, s.origW + dx);
    if (s.handle.includes('s')) nh = Math.max(s.minH, s.origH + dy);
    if (s.handle.includes('w')) {
      nw = Math.max(s.minW, s.origW - dx);
      nx = s.origX + (s.origW - nw);
    }
    if (s.handle.includes('n')) {
      nh = Math.max(s.minH, s.origH - dy);
      ny = s.origY + (s.origH - nh);
    }

    if (lockAspect) {
      const dw = Math.abs(nw - s.origW);
      const dh = Math.abs(nh - s.origH);
      if (dw >= dh) {
        nh = Math.max(s.minH, Math.round(nw / ratio));
        if (s.handle.includes('n')) ny = s.origY + (s.origH - nh);
      } else {
        nw = Math.max(s.minW, Math.round(nh * ratio));
        if (s.handle.includes('w')) nx = s.origX + (s.origW - nw);
      }
    }

    const rx = Math.round(nx);
    const ry = Math.round(ny);
    const rw = Math.round(nw);
    const rh = Math.round(nh);
    if (rx === s.curX && ry === s.curY && rw === s.curW && rh === s.curH) {
      return;
    }

    s.moved = true;
    s.curX = rx;
    s.curY = ry;
    s.curW = rw;
    s.curH = rh;

    if (s.domEl) {
      s.domEl.style.left = `${rx}px`;
      s.domEl.style.top = `${ry}px`;
      s.domEl.style.width = `${rw}px`;
      s.domEl.style.height = `${rh}px`;
    }
    if (s.liveGroupContext) {
      const lg = s.liveGroupContext;
      const minX = Math.min(lg.staticMinX, rx);
      const minY = Math.min(lg.staticMinY, ry);
      const maxX = Math.max(lg.staticMaxX, rx + rw);
      const maxY = Math.max(lg.staticMaxY, ry + rh);
      const bx = minX - lg.pad;
      const by = minY - lg.pad;
      const bw = Math.max(24, maxX - minX + lg.pad * 2);
      const bh = Math.max(24, maxY - minY + lg.pad * 2);
      this.applySelectionBoundsRect(lg.boundsEls, bx, by, bw, bh);
    }
    const badgeEl = this.resizeBadgeRef?.nativeElement;
    if (badgeEl) {
      const bx = Math.min(this.stageWidth - 96, Math.max(8, (rx + rw) * this.viewport.zoom + this.viewport.x + 10));
      const by = Math.min(this.stageHeight - 36, Math.max(8, (ry + rh) * this.viewport.zoom + this.viewport.y + 8));
      badgeEl.textContent = `${rw} × ${rh}`;
      badgeEl.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0)`;
      badgeEl.style.display = 'block';
    }
    if (s.affectedEdges.length) {
      if (!s.edgesHidden) {
        s.edgesHidden = true;
        for (let i = 0; i < s.affectedEdges.length; i++) {
          s.affectedEdges[i].groupEl.style.visibility = 'hidden';
        }
      }
      const live: LiveDragEdge[] = [];
      for (let i = 0; i < s.affectedEdges.length; i++) {
        const ae = s.affectedEdges[i];
        const fromN =
          ae.edge.fromNodeId === s.nodeId
            ? {...ae.fromNode, x: rx, y: ry, width: rw, height: rh}
            : ae.fromNode;
        const toN =
          ae.edge.toNodeId === s.nodeId
            ? {...ae.toNode, x: rx, y: ry, width: rw, height: rh}
            : ae.toNode;
        const p1 = this.getAnchorPoint(fromN, ae.edge.fromAnchor);
        const p2 = this.getAnchorPoint(toN, ae.edge.toAnchor);
        live.push({edge: ae.edge, p1, p2, selected: this.selectedEdgeId === ae.edge.id});
        if (ae.labelEl) {
          const ldx = (p1.x + p2.x) * 0.5 - ae.labelBase.x;
          const ldy = (p1.y + p2.y) * 0.5 - ae.labelBase.y;
          ae.labelEl.style.transform = `translate3d(${ldx}px, ${ldy}px, 0) translate(-50%, -50%)`;
        }
      }
      this.liveDragEdges = live;
      this.requestCanvasFrame(false, true, false);
    }
  }

  private onGlobalPointerUp(_event: PointerEvent): void {
    if (this.laserDrawing) {
      this.laserDrawing = false;
    }

    if (this.panSession) {
      this.zone.run(() => {
        this.panSession = null;
        this.isPanning = false;
        this.applyWorldTransformDirect(false);
        this.reconcileVisibleDom(false);
        this.viewportChange.emit(this.viewport);
        this.cdr.markForCheck();
      });
    }

    if (this.activeStroke) {
      const stroke = this.activeStroke;
      this.zone.run(() => {
        this.activeStroke = null;
        if (stroke.points.length >= 2) {
          this.mutateDoc((draft) => {
            draft.strokes = [...draft.strokes, stroke];
          });
        } else {
          this.requestCanvasFrame(false, false, true);
        }
        this.cdr.markForCheck();
      });
    }

    if (this.eraseSession) {
      const s = this.eraseSession;
      this.zone.run(() => {
        this.eraseSession = null;
        if (s.erasedAny) {
          this.pushHistory(s.snapshot, this.doc);
          this.emitDoc(this.doc);
        }
        this.cdr.markForCheck();
      });
    }

    if (this.connecting) {
      const c = this.connecting;
      this.zone.run(() => {
        this.connecting = null;
        if (c.hoverNodeId && c.hoverAnchor && c.hoverNodeId !== c.fromNodeId) {
          const newEdge: WhiteboardEdge = {
            id: uid('edge'),
            fromNodeId: c.fromNodeId,
            fromAnchor: c.fromAnchor,
            toNodeId: c.hoverNodeId,
            toAnchor: c.hoverAnchor,
            style: 'curve',
            color: EDGE_COLORS[0],
            strokeWidth: 2,
            dashed: false,
            arrowEnd: true,
            label: '',
          };
          this.selectedNodeIds = new Set();
          this.selectedEdgeId = newEdge.id;
          this.mutateDoc((draft) => {
            draft.edges = [...draft.edges, newEdge];
          });
        }
        this.cdr.markForCheck();
      });
    }

    if (this.resizeSession) {
      if (this.resizeRafId !== null) {
        cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = null;
      }
      if (this.resizeSession.hasPendingFrame) {
        this.flushResizeFrame();
      }
      const s = this.resizeSession;
      if (s.domEl) {
        s.domEl.classList.remove('is-resizing');
      }
      this.stageRef?.nativeElement?.classList.remove('is-resizing-node');
      this.zone.run(() => {
        if (s.edgesHidden) {
          for (let i = 0; i < s.affectedEdges.length; i++) {
            s.affectedEdges[i].groupEl.style.visibility = '';
            if (s.affectedEdges[i].labelEl) {
              s.affectedEdges[i].labelEl!.style.transform = '';
            }
          }
        }
        this.liveDragEdges = [];
        this.resizeSession = null;
        this.resizingBadge = null;
        if (this.resizeBadgeRef?.nativeElement) {
          this.resizeBadgeRef.nativeElement.style.display = 'none';
        }
        if (s.moved) {
          const nextNodes = this.doc.nodes.slice();
          for (let i = 0; i < nextNodes.length; i++) {
            if (nextNodes[i].id === s.nodeId) {
              nextNodes[i] = {
                ...nextNodes[i],
                x: s.curX,
                y: s.curY,
                width: s.curW,
                height: s.curH,
              };
              break;
            }
          }
          const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
          this.pushHistory(s.snapshot, nextDoc);
          this.emitDoc(nextDoc);
        } else {
          this.requestCanvasFrame(false, true, false);
          this.cdr.markForCheck();
        }
      });
    }

    if (this.groupResizeSession) {
      const s = this.groupResizeSession;
      this.zone.run(() => {
        if (s.edgesHidden) {
          for (let i = 0; i < s.affectedEdges.length; i++) {
            s.affectedEdges[i].groupEl.style.visibility = '';
            if (s.affectedEdges[i].labelEl) {
              s.affectedEdges[i].labelEl!.style.transform = '';
            }
          }
        }
        this.liveDragEdges = [];
        this.groupResizeSession = null;
        if (this.resizeBadgeRef?.nativeElement) {
          this.resizeBadgeRef.nativeElement.style.display = 'none';
        }
        if (s.moved) {
          const nextNodes = this.doc.nodes.map((n) => {
            const m = s.memberById.get(n.id);
            return m
              ? {...n, x: m.curX, y: m.curY, width: m.curW, height: m.curH}
              : n;
          });
          const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
          this.pushHistory(s.snapshot, nextDoc);
          this.emitDoc(nextDoc);
        } else {
          this.requestCanvasFrame(false, true, false);
          this.cdr.markForCheck();
        }
      });
    }

    if (this.dragSession) {
      const s = this.dragSession;
      this.zone.run(() => {
        // Clear temporary 2D drag transforms & restore SVG edges ONCE!
        s.domEls.forEach((el) => {
          el.style.transform = '';
        });
        const dropTargetFrameZ = s.frameDrop?.activeFrameId ? s.frameDrop.activeFrameZ : null;
        if (s.frameDrop?.activeFrameEl) {
          s.frameDrop.activeFrameEl.classList.remove('is-drop-target');
        }
        if (s.edgesHidden) {
          for (let i = 0; i < s.affectedEdges.length; i++) {
            s.affectedEdges[i].groupEl.style.visibility = '';
            if (s.affectedEdges[i].labelEl) {
              s.affectedEdges[i].labelEl!.style.transform = '';
            }
          }
        }
        this.liveDragEdges = [];
        this.dragSession = null;
        this.snapGuides = [];
        if (s.moved && (s.lastDx !== 0 || s.lastDy !== 0)) {
          const nextNodes = this.doc.nodes.slice();
          let bumpZ = dropTargetFrameZ !== null ? Math.max(this.nextZIndex(), dropTargetFrameZ + 1) : 0;
          for (let i = 0; i < nextNodes.length; i++) {
            const orig = s.origins.get(nextNodes[i].id);
            if (orig) {
              const cur = nextNodes[i];
              const needsZRaise =
                dropTargetFrameZ !== null &&
                cur.type !== 'frame' &&
                cur.zIndex <= dropTargetFrameZ;
              nextNodes[i] = {
                ...cur,
                x: Math.round(orig.x + s.lastDx),
                y: Math.round(orig.y + s.lastDy),
                ...(needsZRaise ? {zIndex: bumpZ++} : {}),
              };
            }
          }
          const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
          this.pushHistory(s.snapshot, nextDoc);
          this.emitDoc(nextDoc);
        } else {
          if (s.drillCandidateNodeId) {
            this.selectedNodeIds = new Set([s.drillCandidateNodeId]);
            this.lastGroupDrillNodeId = s.drillCandidateNodeId;
            this.lastGroupDrillTime = Date.now();
          } else if (s.clearSelectionOnClick) {
            this.selectedNodeIds = new Set();
            this.flushWorldLayerRepaint();
          }
          this.requestCanvasFrame(false, true, true);
          this.cdr.markForCheck();
        }
      });
    }

    if (this.marqueeSession) {
      this.zone.run(() => {
        this.marqueeSession = null;
        this.marquee = null;
        this.cdr.markForCheck();
      });
    }
  }

  // ==================== Grouping, Align & Distribute ====================

  groupSelected(): void {
    if (this.selectedNodeIds.size < 2) return;
    const gid = uid('grp');
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) =>
        this.selectedNodeIds.has(n.id) ? {...n, groupId: gid} : n,
      );
    });
    this.showToast(this.i18n.t('whiteboard.toast.grouped', {count: this.selectedNodeIds.size}));
  }

  ungroupSelected(): void {
    if (!this.hasGroupedSelection) return;
    const targetGroups = new Set<string>();
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id) ?? this.doc.nodes.find((item) => item.id === id);
      if (n?.groupId) targetGroups.add(n.groupId);
    }
    if (!targetGroups.size) return;
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) => {
        if (!n.groupId || !targetGroups.has(n.groupId)) return n;
        const copy = {...n};
        delete copy.groupId;
        return copy;
      });
    });
    this.showToast(this.i18n.t('whiteboard.toast.ungrouped'));
  }

  removeSelectedFromGroup(): void {
    if (!this.hasGroupedSelection) return;
    const affectedGroups = new Set<string>();
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id) ?? this.doc.nodes.find((item) => item.id === id);
      if (n?.groupId) affectedGroups.add(n.groupId);
    }
    if (!affectedGroups.size) return;
    this.mutateDoc((draft) => {
      const stripped = draft.nodes.map((n) => {
        if (!this.selectedNodeIds.has(n.id) || !n.groupId) return n;
        const copy = {...n};
        delete copy.groupId;
        return copy;
      });
      // Figma 习惯：若某组移出成员后只剩 1 个孤立节点，自动解散该残余组
      const remainCounts = new Map<string, number>();
      for (const n of stripped) {
        if (n.groupId && affectedGroups.has(n.groupId)) {
          remainCounts.set(n.groupId, (remainCounts.get(n.groupId) || 0) + 1);
        }
      }
      draft.nodes = stripped.map((n) => {
        if (n.groupId && affectedGroups.has(n.groupId) && (remainCounts.get(n.groupId) || 0) <= 1) {
          const copy = {...n};
          delete copy.groupId;
          return copy;
        }
        return n;
      });
    });
    this.showToast(this.i18n.t('whiteboard.toast.removedFromGroup'));
  }

  alignSelected(kind: AlignKind): void {
    const targets: WhiteboardNode[] = [];
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id);
      if (n && !n.locked) targets.push(n);
    }
    if (targets.length < 2) return;
    if ((kind === 'distH' || kind === 'distV') && targets.length < 3) {
      this.showToast(this.i18n.t('whiteboard.toast.distributeMinNodes'));
      return;
    }

    const posMap = new Map<string, {x: number; y: number}>();
    const minX = Math.min(...targets.map((n) => n.x));
    const maxX = Math.max(...targets.map((n) => n.x + n.width));
    const minY = Math.min(...targets.map((n) => n.y));
    const maxY = Math.max(...targets.map((n) => n.y + n.height));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    if (kind === 'distH') {
      const sorted = [...targets].sort((a, b) => a.x - b.x);
      const totalW = sorted.reduce((acc, n) => acc + n.width, 0);
      const firstX = sorted[0].x;
      const lastRight = sorted[sorted.length - 1].x + sorted[sorted.length - 1].width;
      const gap = (lastRight - firstX - totalW) / (sorted.length - 1);
      let cursor = firstX;
      for (const n of sorted) {
        posMap.set(n.id, {x: Math.round(cursor), y: n.y});
        cursor += n.width + gap;
      }
    } else if (kind === 'distV') {
      const sorted = [...targets].sort((a, b) => a.y - b.y);
      const totalH = sorted.reduce((acc, n) => acc + n.height, 0);
      const firstY = sorted[0].y;
      const lastBottom = sorted[sorted.length - 1].y + sorted[sorted.length - 1].height;
      const gap = (lastBottom - firstY - totalH) / (sorted.length - 1);
      let cursor = firstY;
      for (const n of sorted) {
        posMap.set(n.id, {x: n.x, y: Math.round(cursor)});
        cursor += n.height + gap;
      }
    } else {
      for (const n of targets) {
        let nx = n.x;
        let ny = n.y;
        switch (kind) {
          case 'left': nx = minX; break;
          case 'centerX': nx = Math.round(midX - n.width / 2); break;
          case 'right': nx = maxX - n.width; break;
          case 'top': ny = minY; break;
          case 'centerY': ny = Math.round(midY - n.height / 2); break;
          case 'bottom': ny = maxY - n.height; break;
        }
        posMap.set(n.id, {x: nx, y: ny});
      }
    }

    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) => {
        const next = posMap.get(n.id);
        return next ? {...n, x: next.x, y: next.y} : n;
      });
    });
  }

  // ==================== Canvas Search & Jump ====================

  openSearch(): void {
    this.searchOpen = true;
    this.openDockMenu = null;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.searchInputRef?.nativeElement?.focus();
      this.searchInputRef?.nativeElement?.select();
    });
  }

  closeSearch(): void {
    this.searchOpen = false;
    this.searchText = '';
    this.searchMatchIds = [];
    this.searchMatchIndex = 0;
    this.cdr.markForCheck();
  }

  onSearchInput(query: string): void {
    this.searchText = query;
    const q = query.trim().toLowerCase();
    if (!q) {
      this.searchMatchIds = [];
      this.searchMatchIndex = 0;
      this.cdr.markForCheck();
      return;
    }
    const matches: string[] = [];
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (this.extractNodeSearchText(n).toLowerCase().includes(q)) {
        matches.push(n.id);
      }
    }
    this.searchMatchIds = matches;
    this.searchMatchIndex = 0;
    if (matches.length) {
      this.focusNodeById(matches[0]);
    }
    this.cdr.markForCheck();
  }

  stepSearchMatch(delta: number): void {
    if (!this.searchMatchIds.length) return;
    const len = this.searchMatchIds.length;
    this.searchMatchIndex = (this.searchMatchIndex + delta + len) % len;
    this.focusNodeById(this.searchMatchIds[this.searchMatchIndex]);
  }

  private extractNodeSearchText(n: WhiteboardNode): string {
    const d = n.data || {};
    switch (n.type) {
      case 'sticky':
      case 'text':
      case 'shape': return d.text || '';
      case 'frame': return d.title || '';
      case 'image': return d.name || '';
      case 'markdown': return `${d.title || ''} ${d.markdown || ''}`;
      case 'link': return `${d.title || ''} ${d.url || ''} ${d.note || ''}`;
      case 'note_ref': return `${d.title || ''} ${d.excerpt || ''}`;
      case 'checklist': return `${d.title || ''} ${(d.items || []).map((i: any) => i.text || '').join(' ')}`;
      case 'code': return `${d.title || ''} ${d.language || ''} ${d.code || ''}`;
      case 'file': return `${d.name || ''} ${d.path || ''} ${d.note || ''}`;
      case 'map':
        return `${d.title || ''} ${(d.markers || []).map((m: any) => `${m.title || ''} ${m.note || ''}`).join(' ')} ${(d.paths || []).map((p: any) => p.title || '').join(' ')}`;
      case 'table':
        return `${d.title || ''} ${(d.columns || []).map((c: any) => c.name || '').join(' ')} ${(d.rows || []).map((r: any) => Object.values(r.cells || {}).join(' ')).join(' ')}`;
      case 'timeline':
        return `${d.title || ''} ${(d.items || []).map((i: any) => `${i.date || ''} ${i.title || ''} ${i.detail || ''}`).join(' ')}`;
      case 'embed':
        return `${d.title || ''} ${d.url || ''}`;
      default: return '';
    }
  }

  // ==================== Export PNG & Copy ====================

  async exportBoardPng(selectionOnly = false): Promise<void> {
    this.openDockMenu = null;
    try {
      const sel = selectionOnly ? this.selectedNodeIds : undefined;
      const res = await this.exportService.exportPngFile(this.doc, this.boardTitle, sel);
      if (res.empty) this.showToast(this.i18n.t('whiteboard.toast.exportEmpty'));
      else if (res.savedPath) this.showToast(this.i18n.t('whiteboard.toast.exportedPng'));
    } catch (err) {
      console.error('[Whiteboard] export PNG failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.exportPngFailed'));
    }
  }

  async copyBoardAsPng(selectionOnly = false): Promise<void> {
    this.openDockMenu = null;
    try {
      const sel = selectionOnly ? this.selectedNodeIds : undefined;
      const ok = await this.exportService.copyAsPng(this.doc, sel);
      this.showToast(this.i18n.t(ok ? 'whiteboard.toast.copiedCanvasPng' : 'whiteboard.toast.copyCanvasPngFailed'));
    } catch (err) {
      console.error('[Whiteboard] copy PNG failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.copyCanvasPngFailed'));
    }
  }

  // ==================== Spatial-Accelerated Magnetic Snap (O(nearby) instead of O(10,000)!) ====================

  private computeSnap(
    origins: Map<string, {x: number; y: number}>,
    dx: number,
    dy: number,
  ): {adjustX: number; adjustY: number; guides: SnapGuide[]} {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    origins.forEach((orig, id) => {
      const n = this.spatial.nodeById.get(id);
      if (!n) return;
      const nx = orig.x + dx;
      const ny = orig.y + dy;
      if (nx < minX) minX = nx;
      if (ny < minY) minY = ny;
      if (nx + n.width > maxX) maxX = nx + n.width;
      if (ny + n.height > maxY) maxY = ny + n.height;
    });

    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const threshold = SNAP_THRESHOLD_PX / this.viewport.zoom;

    // Query ONLY nearby nodes in spatial grid!
    const pad = 420 / this.viewport.zoom;
    const neighbors = this.spatial.queryRect(
      {minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad},
      60,
    );

    let bestDx = 0;
    let bestDxDist = threshold + 0.01;
    let bestVGuide: SnapGuide | null = null;

    let bestDy = 0;
    let bestDyDist = threshold + 0.01;
    let bestHGuide: SnapGuide | null = null;

    const movingXs = [minX, midX, maxX];
    const movingYs = [minY, midY, maxY];

    for (let i = 0; i < neighbors.length; i++) {
      const other = neighbors[i];
      if (origins.has(other.id)) continue;
      const otherXs = [other.x, other.x + other.width * 0.5, other.x + other.width];
      const otherYs = [other.y, other.y + other.height * 0.5, other.y + other.height];

      for (let a = 0; a < 3; a++) {
        for (let b = 0; b < 3; b++) {
          const d = Math.abs(otherXs[b] - movingXs[a]);
          if (d < bestDxDist) {
            bestDxDist = d;
            bestDx = otherXs[b] - movingXs[a];
            bestVGuide = {
              orientation: 'v',
              pos: otherXs[b],
              start: Math.min(minY, other.y) - 24,
              end: Math.max(maxY, other.y + other.height) + 24,
            };
          }
        }
      }

      for (let a = 0; a < 3; a++) {
        for (let b = 0; b < 3; b++) {
          const d = Math.abs(otherYs[b] - movingYs[a]);
          if (d < bestDyDist) {
            bestDyDist = d;
            bestDy = otherYs[b] - movingYs[a];
            bestHGuide = {
              orientation: 'h',
              pos: otherYs[b],
              start: Math.min(minX, other.x) - 24,
              end: Math.max(maxX, other.x + other.width) + 24,
            };
          }
        }
      }
    }

    const guides: SnapGuide[] = [];
    if (bestVGuide) guides.push(bestVGuide);
    if (bestHGuide) guides.push(bestHGuide);
    return {adjustX: bestDx, adjustY: bestDy, guides};
  }

  // ==================== Connector Geometry ====================

  getAnchorPoint(node: WhiteboardNode, side: AnchorSide): {x: number; y: number} {
    switch (side) {
      case 'top': return {x: node.x + node.width * 0.5, y: node.y};
      case 'right': return {x: node.x + node.width, y: node.y + node.height * 0.5};
      case 'bottom': return {x: node.x + node.width * 0.5, y: node.y + node.height};
      case 'left': return {x: node.x, y: node.y + node.height * 0.5};
    }
  }

  private getAnchorNormal(side: AnchorSide): {nx: number; ny: number} {
    switch (side) {
      case 'top': return {nx: 0, ny: -1};
      case 'right': return {nx: 1, ny: 0};
      case 'bottom': return {nx: 0, ny: 1};
      case 'left': return {nx: -1, ny: 0};
    }
  }

  private findNearestTargetAnchor(
    wx: number,
    wy: number,
    excludeNodeId: string,
  ): {nodeId: string; side: AnchorSide; x: number; y: number} | null {
    const snapRadius = 36 / this.viewport.zoom;
    const candidates = this.spatial.queryRect({
      minX: wx - snapRadius - 120,
      minY: wy - snapRadius - 120,
      maxX: wx + snapRadius + 120,
      maxY: wy + snapRadius + 120,
    });
    let best: {nodeId: string; side: AnchorSide; x: number; y: number; dist: number} | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const node = candidates[i];
      if (node.id === excludeNodeId || node.type === 'frame') continue;
      const insideNode =
        wx >= node.x - 12 &&
        wx <= node.x + node.width + 12 &&
        wy >= node.y - 12 &&
        wy <= node.y + node.height + 12;

      for (const side of this.anchorSides) {
        const pt = this.getAnchorPoint(node, side);
        const dist = Math.hypot(wx - pt.x, wy - pt.y);
        if ((dist <= snapRadius || insideNode) && (!best || dist < best.dist)) {
          best = {nodeId: node.id, side, x: pt.x, y: pt.y, dist};
        }
      }
    }
    return best ? {nodeId: best.nodeId, side: best.side, x: best.x, y: best.y} : null;
  }

  getPreviewEdgePath(): string {
    if (!this.connecting) return '';
    const c = this.connecting;
    const toSide: AnchorSide =
      c.hoverAnchor ??
      (Math.abs(c.curX - c.fromX) >= Math.abs(c.curY - c.fromY)
        ? c.curX >= c.fromX ? 'left' : 'right'
        : c.curY >= c.fromY ? 'top' : 'bottom');
    return this.buildPath(c.fromX, c.fromY, c.fromAnchor, c.curX, c.curY, toSide, 'curve');
  }

  private buildPath(
    x1: number,
    y1: number,
    s1: AnchorSide,
    x2: number,
    y2: number,
    s2: AnchorSide,
    style: EdgeStyleKind,
  ): string {
    if (style === 'straight') return `M ${x1} ${y1} L ${x2} ${y2}`;
    const n1 = this.getAnchorNormal(s1);
    const n2 = this.getAnchorNormal(s2);
    const dist = Math.hypot(x2 - x1, y2 - y1);

    if (style === 'orthogonal') {
      const pts = buildOrthogonalPoints(x1, y1, s1, x2, y2, s2);
      return orthogonalPointsToSvgPath(pts, 8);
    }

    const c = Math.max(44, Math.min(180, dist * 0.42));
    return `M ${x1} ${y1} C ${x1 + n1.nx * c} ${y1 + n1.ny * c}, ${x2 + n2.nx * c} ${y2 + n2.ny * c}, ${x2} ${y2}`;
  }

  private computeArrowPoints(
    p1: {x: number; y: number},
    p2: {x: number; y: number},
    edge: WhiteboardEdge,
  ): string {
    let angle: number;
    if (edge.style === 'straight') {
      angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    } else {
      const n2 = this.getAnchorNormal(edge.toAnchor);
      angle = Math.atan2(-n2.ny, -n2.nx);
    }
    const len = 10;
    const spread = 0.46;
    const ax = p2.x - len * Math.cos(angle - spread);
    const ay = p2.y - len * Math.sin(angle - spread);
    const bx = p2.x - len * Math.cos(angle + spread);
    const by = p2.y - len * Math.sin(angle + spread);
    return `${p2.x},${p2.y} ${ax},${ay} ${bx},${by}`;
  }

  getEdgeMidpoint(edge: WhiteboardEdge): {x: number; y: number} | null {
    const fromNode = this.spatial.nodeById.get(edge.fromNodeId);
    const toNode = this.spatial.nodeById.get(edge.toNodeId);
    if (!fromNode || !toNode) return null;
    const p1 = this.getAnchorPoint(fromNode, edge.fromAnchor);
    const p2 = this.getAnchorPoint(toNode, edge.toAnchor);
    if (edge.style === 'orthogonal') {
      const pts = buildOrthogonalPoints(p1.x, p1.y, edge.fromAnchor, p2.x, p2.y, edge.toAnchor);
      return orthogonalPointsMidpoint(pts);
    }
    return {x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5};
  }

  onEdgeClick(event: MouseEvent, edge: WhiteboardEdge): void {
    if (this.isDrawTool) return;
    event.stopPropagation();
    this.selectedNodeIds = new Set();
    this.editingNodeId = null;
    this.selectedEdgeId = edge.id;
    this.cdr.markForCheck();
  }

  onEdgeDoubleClick(event: MouseEvent, edge: WhiteboardEdge): void {
    if (this.isDrawTool) return;
    event.stopPropagation();
    this.selectedNodeIds = new Set();
    this.selectedEdgeId = edge.id;
    this.editingEdgeId = edge.id;
    this.cdr.markForCheck();
  }

  onEdgeLabelInput(edge: WhiteboardEdge, event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.patchEdge(edge.id, {label: val}, false);
  }

  // ==================== Node & Edge Updates ====================

  onWidgetDataChange(node: WhiteboardNode, patch: Record<string, any>): void {
    const nextNodes = this.doc.nodes.slice();
    for (let i = 0; i < nextNodes.length; i++) {
      if (nextNodes[i].id === node.id) {
        nextNodes[i] = {...nextNodes[i], data: {...nextNodes[i].data, ...patch}};
        break;
      }
    }
    this.emitDoc({...this.doc, nodes: nextNodes});
  }

  onWidgetEditingChange(node: WhiteboardNode, editing: boolean): void {
    if (editing) {
      this.selectedNodeIds = new Set([node.id]);
      this.editingNodeId = node.id;
    } else if (this.editingNodeId === node.id) {
      this.editingNodeId = null;
    }
    this.cdr.markForCheck();
  }

  patchNodeData(nodeId: string, patch: Record<string, any>): void {
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) =>
        n.id === nodeId ? {...n, data: {...n.data, ...patch}} : n,
      );
    });
  }

  patchEdge(edgeId: string, patch: Partial<WhiteboardEdge>, recordHistory = true): void {
    this.mutateDoc(
      (draft) => {
        draft.edges = draft.edges.map((e) => (e.id === edgeId ? {...e, ...patch} : e));
      },
      recordHistory,
    );
  }

  bringSelectedToFront(): void {
    if (!this.selectedNodeIds.size) return;
    let z = this.nextZIndex();
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) =>
        this.selectedNodeIds.has(n.id)
          ? {...n, zIndex: n.type === 'frame' ? this.nextFrameZIndex() : z++}
          : n,
      );
    });
  }

  sendSelectedToBack(): void {
    if (!this.selectedNodeIds.size) return;
    let z = this.minZIndex();
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) =>
        this.selectedNodeIds.has(n.id)
          ? {...n, zIndex: n.type === 'frame' ? 0 : Math.max(2, z--)}
          : n,
      );
    });
  }

  toggleLockSelected(): void {
    const node = this.singleSelectedNode;
    if (!node) return;
    const nextLocked = !node.locked;
    if (nextLocked && this.editingNodeId === node.id) {
      this.editingNodeId = null;
    }
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.map((n) => (n.id === node.id ? {...n, locked: nextLocked} : n));
    });
  }

  private findOwningFrame(cx: number, cy: number): WhiteboardNode | null {
    let best: WhiteboardNode | null = null;
    let bestArea = Infinity;
    for (let i = 0; i < this.doc.nodes.length; i++) {
      const n = this.doc.nodes[i];
      if (n.type !== 'frame') continue;
      if (cx < n.x || cx > n.x + n.width || cy < n.y || cy > n.y + n.height) continue;
      const area = n.width * n.height;
      if (
        !best ||
        area < bestArea ||
        (area === bestArea && n.zIndex > best.zIndex)
      ) {
        best = n;
        bestArea = area;
      }
    }
    return best;
  }

  private collectSelectionPayload(): {
    nodes: WhiteboardNode[];
    edges: WhiteboardEdge[];
    rootIds: string[];
    plainText: string;
  } {
    const nodeMap = new Map<string, WhiteboardNode>();
    const rootIds: string[] = [];
    for (const id of this.selectedNodeIds) {
      const n = this.spatial.nodeById.get(id) ?? this.doc.nodes.find((item) => item.id === id);
      if (!n) continue;
      rootIds.push(n.id);
      nodeMap.set(n.id, n);
      if (n.type === 'frame') {
        for (const memberId of this.getFrameMemberIds(n)) {
          if (nodeMap.has(memberId)) continue;
          const m = this.spatial.nodeById.get(memberId) ?? this.doc.nodes.find((item) => item.id === memberId);
          if (m) nodeMap.set(m.id, m);
        }
      }
    }
    const nodes = Array.from(nodeMap.values())
      .sort((a, b) => {
        const aFrame = a.type === 'frame' ? 0 : 1;
        const bFrame = b.type === 'frame' ? 0 : 1;
        return aFrame - bFrame || a.zIndex - b.zIndex;
      })
      .map((n) => deepClone(n));
    const edges = this.doc.edges
      .filter((e) => nodeMap.has(e.fromNodeId) && nodeMap.has(e.toNodeId))
      .map((e) => deepClone(e));
    const plainLines: string[] = [];
    for (const n of nodes) {
      const d = n.data as Record<string, unknown> | undefined;
      const text =
        (typeof d?.['text'] === 'string' && d['text'].trim()) ||
        (typeof d?.['title'] === 'string' && d['title'].trim()) ||
        (typeof d?.['url'] === 'string' && d['url'].trim()) ||
        '';
      if (text) plainLines.push(text);
    }
    return {nodes, edges, rootIds, plainText: plainLines.join('\n')};
  }

  private encodeClipboardPayload(
    nodes: WhiteboardNode[],
    edges: WhiteboardEdge[],
    rootIds: string[],
  ): {json: string; html: string} | null {
    try {
      const json = JSON.stringify({v: 1, nodes, edges, rootIds});
      const bytes = new TextEncoder().encode(json);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      const b64 = btoa(bin);
      return {
        json,
        html: `<meta charset="utf-8"><span data-racoon-wb="${b64}"></span>`,
      };
    } catch {
      return null;
    }
  }

  private decodeClipboardPayload(
    dt: DataTransfer | null,
  ): {nodes: WhiteboardNode[]; edges: WhiteboardEdge[]; rootIds: string[]} | null {
    if (!dt) return null;
    const parseObj = (parsed: any) => {
      if (parsed && parsed.v === 1 && Array.isArray(parsed.nodes) && parsed.nodes.length > 0) {
        return {
          nodes: parsed.nodes as WhiteboardNode[],
          edges: Array.isArray(parsed.edges) ? (parsed.edges as WhiteboardEdge[]) : [],
          rootIds: Array.isArray(parsed.rootIds) ? (parsed.rootIds as string[]) : [],
        };
      }
      return null;
    };
    try {
      const rawJson = dt.getData('application/x-racoon-whiteboard');
      if (rawJson) {
        const res = parseObj(JSON.parse(rawJson));
        if (res) return res;
      }
    } catch {
      // Fall through to HTML marker check
    }
    try {
      const html = dt.getData('text/html');
      const match = html ? /data-racoon-wb="([A-Za-z0-9+/=]+)"/.exec(html) : null;
      if (match?.[1]) {
        const bin = atob(match[1]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        const res = parseObj(JSON.parse(new TextDecoder().decode(bytes)));
        if (res) return res;
      }
    } catch {
      // Ignore malformed HTML payload
    }
    return null;
  }

  private computePasteOffset(sourceNodes: WhiteboardNode[], bump: number): {dx: number; dy: number} {
    const sourceFrames = sourceNodes.filter((n) => n.type === 'frame');
    if (sourceFrames.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      for (const n of sourceNodes) {
        if (n.x < minX) minX = n.x;
        if (n.x + n.width > maxX) maxX = n.x + n.width;
      }
      const stepX = Math.max(40, Math.round(maxX - minX) + 40);
      let dx = stepX * Math.max(1, bump);
      const dy = 0;
      const existingFrames = this.doc.nodes.filter((n) => n.type === 'frame');
      for (let attempt = 0; attempt < 24; attempt++) {
        const overlapsExisting = sourceFrames.some((sf) => {
          const l1 = sf.x + dx;
          const r1 = l1 + sf.width;
          const t1 = sf.y + dy;
          const b1 = t1 + sf.height;
          return existingFrames.some(
            (ef) => !(r1 <= ef.x || l1 >= ef.x + ef.width || b1 <= ef.y || t1 >= ef.y + ef.height),
          );
        });
        if (!overlapsExisting) break;
        dx += stepX;
      }
      return {dx, dy};
    }
    const step = Math.max(1, bump) * 28;
    return {dx: step, dy: step};
  }

  private insertClonedPayload(
    sourceNodes: WhiteboardNode[],
    sourceEdges: WhiteboardEdge[],
    bump: number,
    rootIds: string[] = [],
  ): void {
    if (!sourceNodes.length) return;
    const {dx, dy} = this.computePasteOffset(sourceNodes, bump);
    const idMap = new Map<string, string>();
    const groupMap = new Map<string, string>();
    let z = this.nextZIndex();
    let frameZ = this.nextFrameZIndex();
    const sorted = [...sourceNodes].sort((a, b) => {
      const aFrame = a.type === 'frame' ? 0 : 1;
      const bFrame = b.type === 'frame' ? 0 : 1;
      return aFrame - bFrame || a.zIndex - b.zIndex;
    });
    const clones: WhiteboardNode[] = sorted.map((n) => {
      const newId = uid(n.type);
      idMap.set(n.id, newId);
      let newGroupId: string | undefined;
      if (n.groupId) {
        if (!groupMap.has(n.groupId)) groupMap.set(n.groupId, uid('grp'));
        newGroupId = groupMap.get(n.groupId);
      }
      const clone: WhiteboardNode = {
        ...deepClone(n),
        id: newId,
        x: n.x + dx,
        y: n.y + dy,
        zIndex: n.type === 'frame' ? frameZ++ : z++,
        locked: false,
      };
      if (newGroupId) clone.groupId = newGroupId;
      else delete clone.groupId;
      return clone;
    });
    const clonedEdges: WhiteboardEdge[] = sourceEdges
      .filter((e) => idMap.has(e.fromNodeId) && idMap.has(e.toNodeId))
      .map((e) => ({
        ...deepClone(e),
        id: uid('edge'),
        fromNodeId: idMap.get(e.fromNodeId)!,
        toNodeId: idMap.get(e.toNodeId)!,
      }));

    const remappedRoots = rootIds.map((rid) => idMap.get(rid)).filter((id): id is string => !!id);
    this.selectedNodeIds = new Set(remappedRoots.length ? remappedRoots : clones.map((c) => c.id));
    this.selectedEdgeId = null;
    this.mutateDoc((draft) => {
      draft.nodes = [...draft.nodes, ...clones];
      if (clonedEdges.length) draft.edges = [...draft.edges, ...clonedEdges];
    });
  }

  private writeSelectionToClipboard(
    event?: ClipboardEvent,
    showCopiedToast = true,
    pbChangeCount?: number,
  ): WhiteboardNode[] {
    if (!this.selectedNodeIds.size) return [];
    const {nodes, edges, rootIds, plainText} = this.collectSelectionPayload();
    if (!nodes.length) return [];
    this.clipboardNodes = nodes;
    this.clipboardEdges = edges;
    this.clipboardRootIds = rootIds;
    this.pasteBump = 0;
    const prevShared = (window as any).__racoonWbClipboard as {pbChangeCount?: number} | undefined;
    (window as any).__racoonWbClipboard = {
      nodes,
      edges,
      rootIds,
      bump: 0,
      pbChangeCount: pbChangeCount ?? prevShared?.pbChangeCount,
    };
    if (event?.clipboardData) {
      const encoded = this.encodeClipboardPayload(nodes, edges, rootIds);
      if (encoded) {
        event.preventDefault();
        try {
          event.clipboardData.setData('application/x-racoon-whiteboard', encoded.json);
        } catch {
          // Some WebKit versions restrict custom MIME types; HTML marker handles it cleanly.
        }
        event.clipboardData.setData('text/html', encoded.html);
        event.clipboardData.setData('text/plain', plainText || ' ');
      }
    }
    if (showCopiedToast) {
      this.showToast(this.i18n.t('whiteboard.toast.copiedElements', {count: nodes.length}));
    }
    return nodes;
  }

  private handleNativeEditShortcut(action: 'c' | 'x' | 'v', pbChangeCount: number): void {
    if (this.isDestroyed) return;
    const triggeredAt = Date.now();
    const delay = action === 'v' ? 25 : 15;
    setTimeout(() => {
      if (this.isDestroyed) return;
      this.zone.run(() => {
        const active = getDeepActiveElement();
        if (this.isClipboardBlocked() || this.isTypingInInput(active)) {
          return;
        }
        if (action === 'c') {
          if (this.hasNonEmptyTextSelection() || !this.selectedNodeIds.size) return;
          if (this.lastCopyAt >= triggeredAt - 20) {
            const shared = (window as any).__racoonWbClipboard;
            if (shared) shared.pbChangeCount = pbChangeCount;
            return;
          }
          this.lastCopyAt = Date.now();
          this.writeSelectionToClipboard(undefined, true, pbChangeCount);
          return;
        }
        if (action === 'x') {
          if (this.hasNonEmptyTextSelection() || !this.selectedNodeIds.size) return;
          if (this.lastCutAt >= triggeredAt - 20) {
            const shared = (window as any).__racoonWbClipboard;
            if (shared) shared.pbChangeCount = pbChangeCount;
            return;
          }
          this.lastCutAt = Date.now();
          const copied = this.writeSelectionToClipboard(undefined, true, pbChangeCount);
          if (copied.length) {
            this.selectedNodeIds = new Set(copied.map((n) => n.id));
            this.deleteSelected();
          }
          return;
        }
        if (action === 'v') {
          if (this.lastPasteEventAt >= triggeredAt - 20) return;
          void this.handleNativePasteFallback(pbChangeCount);
        }
      });
    }, delay);
  }

  private async handleNativePasteFallback(pbChangeCount: number): Promise<void> {
    const shared = (window as any).__racoonWbClipboard as
      | {nodes: WhiteboardNode[]; edges: WhiteboardEdge[]; bump: number; pbChangeCount?: number}
      | undefined;
    const hasWb = this.clipboardNodes.length > 0 || (shared?.nodes?.length ?? 0) > 0;
    const samePasteboard =
      hasWb && (shared?.pbChangeCount === undefined || shared.pbChangeCount === pbChangeCount);
    if (samePasteboard) {
      this.pasteInternalClipboard();
      this.cdr.markForCheck();
      return;
    }
    // Pasteboard changed externally since our last whiteboard copy -> read system text if any
    try {
      const sysText = ((await readSystemClipboardText()) || '').trim();
      if (this.isDestroyed) return;
      if (sysText) {
        if (/^https?:\/\/\S+$/i.test(sysText)) {
          this.addLinkCard(sysText);
          this.showToast(this.i18n.t('whiteboard.toast.pastedLink'));
        } else {
          this.addNode('sticky', {text: sysText, color: 'amber'});
          this.showToast(this.i18n.t('whiteboard.toast.pastedSticky'));
        }
        this.cdr.markForCheck();
        return;
      }
    } catch {
      // Fall back to internal clipboard if system clipboard is unavailable
    }
    if (hasWb) {
      this.pasteInternalClipboard();
      this.cdr.markForCheck();
    }
  }

  private pasteInternalClipboard(): boolean {
    const shared = (window as any).__racoonWbClipboard as
      | {nodes: WhiteboardNode[]; edges: WhiteboardEdge[]; rootIds?: string[]; bump: number}
      | undefined;
    const nodes = this.clipboardNodes.length ? this.clipboardNodes : shared?.nodes || [];
    const edges = this.clipboardNodes.length ? this.clipboardEdges : shared?.edges || [];
    const rootIds = this.clipboardNodes.length ? this.clipboardRootIds : shared?.rootIds || [];
    if (!nodes.length) return false;
    this.pasteBump = (shared ? shared.bump : this.pasteBump) + 1;
    if (shared) shared.bump = this.pasteBump;
    this.insertClonedPayload(nodes, edges, this.pasteBump, rootIds);
    return true;
  }

  duplicateSelected(): void {
    if (!this.selectedNodeIds.size) return;
    const {nodes, edges, rootIds} = this.collectSelectionPayload();
    this.insertClonedPayload(nodes, edges, 1, rootIds);
  }

  deleteSelected(): void {
    if (this.selectedEdgeId) {
      const id = this.selectedEdgeId;
      this.selectedEdgeId = null;
      this.editingEdgeId = null;
      this.mutateDoc((draft) => {
        draft.edges = draft.edges.filter((e) => e.id !== id);
      });
      return;
    }
    if (!this.selectedNodeIds.size) return;
    const removeIds = new Set(this.selectedNodeIds);
    this.selectedNodeIds = new Set();
    this.editingNodeId = null;
    if (this.hoveredNodeId && removeIds.has(this.hoveredNodeId)) {
      this.hoveredNodeId = null;
    }
    this.mutateDoc((draft) => {
      draft.nodes = draft.nodes.filter((n) => !removeIds.has(n.id));
      draft.edges = draft.edges.filter(
        (e) => !removeIds.has(e.fromNodeId) && !removeIds.has(e.toNodeId),
      );
    });
  }

  toggleGrid(): void {
    this.mutateDoc(
      (draft) => {
        draft.settings.showGrid = !draft.settings.showGrid;
      },
      false,
    );
    this.requestCanvasFrame(true, false, false);
  }

  // ==================== Inspector type helpers ====================

  asSticky(node: WhiteboardNode): StickyNodeData { return node.data as StickyNodeData; }
  asText(node: WhiteboardNode): TextNodeData { return node.data as TextNodeData; }
  asShape(node: WhiteboardNode): ShapeNodeData { return node.data as ShapeNodeData; }
  asFrame(node: WhiteboardNode): FrameNodeData { return node.data as FrameNodeData; }
  asImage(node: WhiteboardNode): ImageNodeData { return node.data as ImageNodeData; }
  asMarkdown(node: WhiteboardNode): MarkdownNodeData { return node.data as MarkdownNodeData; }
  asLink(node: WhiteboardNode): LinkNodeData { return node.data as LinkNodeData; }
  asNoteRef(node: WhiteboardNode): NoteRefNodeData { return node.data as NoteRefNodeData; }
  asChecklist(node: WhiteboardNode): ChecklistNodeData { return node.data as ChecklistNodeData; }
  asCode(node: WhiteboardNode): CodeNodeData { return node.data as CodeNodeData; }
  asMap(node: WhiteboardNode): MapNodeData { return node.data as MapNodeData; }
  asTable(node: WhiteboardNode): TableNodeData { return node.data as TableNodeData; }
  asTimeline(node: WhiteboardNode): TimelineNodeData { return node.data as TimelineNodeData; }
  asEmbed(node: WhiteboardNode): EmbedNodeData { return node.data as EmbedNodeData; }

  stepFontSize(node: WhiteboardNode, delta: number, min = 12, max = 48): void {
    const cur = Number(node.data?.fontSize ?? 16);
    const next = Math.max(min, Math.min(max, cur + delta));
    if (next !== cur) this.patchNodeData(node.id, {fontSize: next});
  }

  async copyImageNode(node: WhiteboardNode): Promise<void> {
    const data = this.asImage(node);
    if (!data?.assetId) return;
    try {
      await this.assetService.copyAssetImageToClipboard(data.assetId);
      this.showToast(this.i18n.t('whiteboard.toast.copiedImage'));
    } catch {
      this.showToast(this.i18n.t('whiteboard.toast.copyImageFailed'));
    }
  }

  async openImagePreviewForNode(node: WhiteboardNode): Promise<void> {
    const data = this.asImage(node);
    if (!data?.assetId) return;
    await this.onWidgetPreviewImage(node, {
      assetId: data.assetId,
      url: '',
      name: data.name || this.i18n.t('whiteboard.imagePreview'),
    });
  }

  async onWidgetPreviewImage(
    node: WhiteboardNode,
    payload: {assetId: string; url: string; name: string},
  ): Promise<void> {
    if (!payload?.assetId) return;
    try {
      // Sticky node with multiple attachments: allow swiping/stepping across all attached photos of that sticky
      if (node.type === 'sticky') {
        const atts = this.asSticky(node)?.attachments;
        if (Array.isArray(atts) && atts.length > 1) {
          const items = await this.resolveAttachmentsToLightboxItems(atts);
          const idx = Math.max(0, atts.findIndex((a) => a.assetId === payload.assetId));
          if (items.length) {
            this.openGlobalLightbox(items, idx, this.getWhiteboardNodeImageRect(node.id));
            return;
          }
        }
      }

      // Image node: when board has a reasonable number of image nodes, enable multi-image carousel
      if (node.type === 'image') {
        const imageNodes = this.doc.nodes.filter(
          (n) => n.type === 'image' && !!(n.data as ImageNodeData)?.assetId,
        );
        if (imageNodes.length > 1 && imageNodes.length <= 24) {
          const resolved = await Promise.all(
            imageNodes.map(async (n) => {
              const d = this.asImage(n);
              const src =
                n.id === node.id && payload.url
                  ? payload.url
                  : await this.assetService.resolveUrl(d.assetId);
              return {
                nodeId: n.id,
                item: {
                  src,
                  alt: d.name || this.i18n.t('whiteboard.imagePreview'),
                  naturalWidth: d.naturalWidth || 1200,
                  naturalHeight: d.naturalHeight || 800,
                } as LightboxImageItem,
              };
            }),
          );
          const idx = Math.max(0, resolved.findIndex((r) => r.nodeId === node.id));
          this.openGlobalLightbox(
            resolved.map((r) => r.item),
            idx,
            this.getWhiteboardNodeImageRect(node.id),
            (i) => this.getWhiteboardNodeImageRect(resolved[i]?.nodeId),
          );
          return;
        }
      }

      const url = payload.url || (await this.assetService.resolveUrl(payload.assetId));
      const imgData = node.type === 'image' ? this.asImage(node) : null;
      this.openGlobalLightbox(
        [
          {
            src: url,
            alt: payload.name || this.i18n.t('whiteboard.imagePreview'),
            naturalWidth: imgData?.naturalWidth || 1200,
            naturalHeight: imgData?.naturalHeight || 800,
          },
        ],
        0,
        this.getWhiteboardNodeImageRect(node.id),
      );
    } catch (err) {
      console.error('[Whiteboard] open lightbox failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.imageLoadFailed'));
    }
  }

  private async resolveAttachmentsToLightboxItems(
    atts: Array<{assetId: string; name?: string; naturalWidth?: number; naturalHeight?: number}>,
  ): Promise<LightboxImageItem[]> {
    const out: LightboxImageItem[] = [];
    for (const att of atts) {
      if (!att?.assetId) continue;
      try {
        const src = await this.assetService.resolveUrl(att.assetId);
        out.push({
          src,
          alt: att.name || this.i18n.t('whiteboard.stickyImagePrefix'),
          naturalWidth: att.naturalWidth || 1200,
          naturalHeight: att.naturalHeight || 800,
        });
      } catch {
        // skip broken asset
      }
    }
    return out;
  }

  openLinkNode(node: WhiteboardNode): void {
    const raw = (this.asLink(node)?.url || '').trim();
    if (!raw || raw === 'https://') return;
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    shell.open(href).catch(() => {
      window.open(href, '_blank', 'noopener,noreferrer');
    });
  }

  onStagePointerLeave(): void {
    if (this.laserCursor) {
      this.laserCursor = null;
      this.requestCanvasFrame(false, false, true);
    }
  }

  asFile(node: WhiteboardNode): FileNodeData {
    return node.data as FileNodeData;
  }

  async quicklookFileNode(node: WhiteboardNode): Promise<void> {
    const f = this.asFile(node);
    const p = (f?.path || '').trim();
    const aid = (f?.assetId || '').trim();
    if (!p && !aid) {
      this.showToast(this.i18n.t('whiteboard.toast.filePathEmpty'));
      return;
    }
    try {
      if (p) {
        await this.api.quicklookFile(p);
      } else {
        await this.api.quicklookAsset(aid, f?.name || undefined);
      }
    } catch (err) {
      this.showToast(typeof err === 'string' ? err : this.i18n.t('whiteboard.toast.quicklookFailed'));
    }
  }

  async openFileNode(node: WhiteboardNode, revealInFinder = false): Promise<void> {
    const f = this.asFile(node);
    const p = (f?.path || '').trim();
    const aid = (f?.assetId || '').trim();
    if (!p && !aid) {
      this.showToast(this.i18n.t('whiteboard.toast.filePathEmpty'));
      return;
    }
    try {
      if (p) {
        await this.api.openLocalFile(p, revealInFinder);
      } else {
        await this.api.openAsset(aid, f?.name || undefined, revealInFinder);
      }
    } catch (err) {
      this.showToast(typeof err === 'string' ? err : this.i18n.t('whiteboard.toast.openFileFailed'));
    }
  }

  async pickLocalFiles(atWorld?: {x: number; y: number}): Promise<void> {
    this.openDockMenu = null;
    try {
      const selected = await tauriOpenDialog({multiple: true});
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length) {
        await this.insertLocalFilePaths(paths, atWorld);
      }
    } catch (err) {
      console.error('[Whiteboard] pick local files failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.pickFileFailed'));
    }
  }

  async insertLocalFilePaths(paths: string[], atWorld?: {x: number; y: number}): Promise<void> {
    if (!paths.length) return;
    const imageExts = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic']);
    let offset = 0;
    let addedImages = 0;
    let addedFiles = 0;

    for (const rawPath of paths) {
      const p = (rawPath || '').trim();
      if (!p) continue;
      const ext = p.split('.').pop()?.toLowerCase() || '';
      const target = atWorld ? {x: atWorld.x + offset, y: atWorld.y + offset} : undefined;

      if (imageExts.has(ext)) {
        try {
          const saved = await this.api.importLocalImage(p);
          const url = await this.assetService.resolveUrl(saved.asset_id);
          const dims = await new Promise<{width: number; height: number}>((resolve) => {
            const img = new Image();
            img.onload = () => resolve({width: img.naturalWidth || 360, height: img.naturalHeight || 240});
            img.onerror = () => resolve({width: 360, height: 240});
            img.src = url;
          });
          const {width: w, height: h} = this.fitImageNodeSize(dims.width, dims.height);
          const name = p.split('/').pop() || this.i18n.t('whiteboard.defaultPhotoName');
          this.addNode(
            'image',
            {
              assetId: saved.asset_id,
              name,
              naturalWidth: dims.width,
              naturalHeight: dims.height,
              rounded: true,
              shadow: true,
            },
            target,
            {width: w, height: h},
            false,
          );
          addedImages++;
          offset += 28;
          continue;
        } catch (err) {
          console.error('[Whiteboard] import dropped image failed:', err);
        }
      }

      try {
        const meta = await this.api.statLocalFile(p);
        const isPdf = !meta.isDir && (meta.ext || '').toLowerCase() === 'pdf';
        this.addNode(
          'file',
          {
            name: meta.name,
            path: meta.path,
            size: meta.size,
            ext: meta.ext,
            isDir: meta.isDir,
            note: '',
            accent: resolveFileAccent(meta.ext, meta.isDir),
            ...(isPdf ? {lastPage: 1} : {}),
          },
          target,
          isPdf ? {width: 280, height: 396} : undefined,
          false,
        );
        addedFiles++;
        offset += 28;
      } catch (err) {
        console.error('[Whiteboard] stat local file failed:', err);
      }
    }

    if (addedFiles > 0 && addedImages > 0) {
      this.showToast(this.i18n.t('whiteboard.toast.importedImagesAndFiles', {images: addedImages, files: addedFiles}));
    } else if (addedFiles > 0) {
      this.showToast(this.i18n.t('whiteboard.toast.addedLocalFiles', {files: addedFiles}));
    } else if (addedImages > 0) {
      this.showToast(this.i18n.t('whiteboard.toast.importedImages', {images: addedImages}));
    }
  }

  openTemplatePicker(atWorld?: {x: number; y: number}): void {
    this.openDockMenu = null;
    this.templateInsertAtWorld = atWorld;
    this.templatePickerOpen = true;
    this.cdr.markForCheck();
  }

  insertTemplatePreset(tpl: WhiteboardTemplatePreset): void {
    const built = tpl.build();
    const nodes = built.nodes;
    const edges = built.edges;
    if (!nodes.length) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const target =
      this.templateInsertAtWorld ??
      this.screenToWorld(this.stageWidth * 0.5, this.stageHeight * 0.5);
    const dx = Math.round(target.x - cx);
    const dy = Math.round(target.y - cy);

    let frameZ = this.nextFrameZIndex();
    let cardZ = this.nextZIndex();
    const positioned = nodes.map((n) => ({
      ...n,
      x: n.x + dx,
      y: n.y + dy,
      zIndex: n.type === 'frame' ? frameZ++ : cardZ++,
    }));

    this.templatePickerOpen = false;
    this.templateInsertAtWorld = undefined;
    this.selectedNodeIds = new Set(positioned.map((n) => n.id));
    this.selectedEdgeId = null;

    this.mutateDoc((draft) => {
      draft.nodes = [...draft.nodes, ...positioned];
      draft.edges = [...draft.edges, ...edges];
    });

    this.animateViewportToRect(minX + dx, minY + dy, maxX + dx, maxY + dy, 88, 360);
    this.showToast(this.i18n.t('whiteboard.toast.templateInserted', {name: this.i18n.t(tpl.nameKey)}));
  }

  toggleLaserTool(): void {
    this.setTool(this.tool === 'laser' ? 'select' : 'laser');
  }

  formatVoiceDur(ms: number): string {
    return formatVoiceDuration(ms);
  }

  async toggleStickyVoiceDictation(node: WhiteboardNode): Promise<void> {
    if (node.type !== 'sticky') return;
    if (this.voiceTargetNodeId === node.id) {
      await this.stopCanvasVoice();
      return;
    }
    if (this.voiceTargetNodeId) {
      await this.stopCanvasVoice();
    }
    const stickyData = this.asSticky(node);
    this.voiceBaseText = stickyData.text || '';
    this.voiceSnapshot = this.takeSnapshot();
    this.voiceElapsedMs = 0;
    this.editingNodeId = null;
    try {
      const started = await this.voice.start();
      this.voiceTargetNodeId = node.id;
      this.voiceSessionId = started.sessionId;
      this.voiceEngineKey =
        started.engine === 'sherpa_sensevoice'
          ? 'whiteboard.voice.engine.sensevoice'
          : started.engine === 'sherpa_paraformer'
            ? 'whiteboard.voice.engine.paraformer'
            : 'whiteboard.voice.engine.apple';
      this.cdr.markForCheck();
    } catch (err) {
      this.voiceSnapshot = null;
      this.showToast(typeof err === 'string' ? err : this.i18n.t('whiteboard.toast.voiceStartFailed'));
    }
  }

  async stopCanvasVoice(): Promise<void> {
    const targetId = this.voiceTargetNodeId;
    if (!targetId) return;
    const snap = this.voiceSnapshot;
    const baseText = this.voiceBaseText;
    this.voiceTargetNodeId = null;
    this.voiceSessionId = '';
    this.voiceSnapshot = null;
    this.voiceMeterBars = Array(10).fill(18);
    this.cdr.markForCheck();
    try {
      const res = await this.voice.stop();
      const target = this.doc.nodes.find((n) => n.id === targetId);
      if (!target || target.type !== 'sticky') return;
      const curData = this.asSticky(target);
      const finalText = res.text ? mergeVoiceText(baseText, res.text, '') : curData.text || '';
      const nextClips = Array.isArray(curData.voiceClips) ? [...curData.voiceClips] : [];
      if (res.assetId) {
        nextClips.push({
          assetId: res.assetId,
          durationMs: res.durationMs,
          createdAt: Date.now(),
          engine: res.engine,
        });
      }
      const nextNodes = this.doc.nodes.map((n) =>
        n.id === targetId
          ? {
              ...n,
              data: {
                ...n.data,
                text: finalText,
                voiceClips: nextClips,
              },
            }
          : n,
      );
      const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
      if (snap) {
        this.pushHistory(snap, nextDoc);
      }
      this.doc = nextDoc;
      this.spatial.sync(nextDoc.nodes, nextDoc.edges, nextDoc.strokes || []);
      this.reconcileVisibleDom(true);
      this.emitDoc(nextDoc);
      this.showToast(this.i18n.t(res.assetId ? 'whiteboard.toast.voiceDoneWithClip' : 'whiteboard.toast.voiceDone'));
    } catch (err) {
      this.showToast(typeof err === 'string' ? err : this.i18n.t('whiteboard.toast.voiceStopFailed'));
    } finally {
      this.cdr.markForCheck();
    }
  }

  async cancelCanvasVoice(): Promise<void> {
    const targetId = this.voiceTargetNodeId;
    const baseText = this.voiceBaseText;
    this.voiceTargetNodeId = null;
    this.voiceSessionId = '';
    this.voiceSnapshot = null;
    this.voiceMeterBars = Array(10).fill(18);
    await this.voice.cancel().catch(() => {});
    if (targetId) {
      const nextNodes = this.doc.nodes.map((n) =>
        n.id === targetId ? {...n, data: {...n.data, text: baseText}} : n,
      );
      const nextDoc: WhiteboardDoc = {...this.doc, nodes: nextNodes};
      this.doc = nextDoc;
      this.spatial.sync(nextDoc.nodes, nextDoc.edges, nextDoc.strokes || []);
      this.reconcileVisibleDom(true);
    }
    this.cdr.markForCheck();
  }

  private handleCanvasVoiceUpdate(ev: VoiceLiveUpdate): void {
    const targetId = this.voiceTargetNodeId;
    if (!targetId || (this.voiceSessionId && ev.sessionId !== this.voiceSessionId)) return;
    this.voiceElapsedMs = ev.elapsedMs;
    const lvl = Math.max(0.1, Math.min(1, ev.level || 0));
    this.voiceMeterBars = this.voiceMeterBars.map((_, idx) => {
      const w = 0.65 + 0.35 * Math.sin(Date.now() * 0.016 + idx * 0.75);
      return Math.round(Math.max(18, Math.min(100, lvl * 100 * w)));
    });
    if (ev.confirmedText || ev.partialText) {
      const merged = mergeVoiceText(this.voiceBaseText, ev.confirmedText, ev.partialText);
      const nextNodes = this.doc.nodes.map((n) =>
        n.id === targetId ? {...n, data: {...n.data, text: merged}} : n,
      );
      this.doc = {...this.doc, nodes: nextNodes};
      this.spatial.sync(this.doc.nodes, this.doc.edges, this.doc.strokes || []);
      this.reconcileVisibleDom(true);
    }
    if (ev.error) {
      this.showToast(ev.error);
    }
    this.cdr.markForCheck();
  }

  private pushLaserPoint(x: number, y: number, breakBefore: boolean): void {
    const now = performance.now();
    const last = this.laserTrail[this.laserTrail.length - 1];
    if (!breakBefore && last && Math.hypot(x - last.x, y - last.y) < 2.2) {
      return;
    }
    this.laserTrail.push({x, y, time: now, breakBefore});
    if (this.laserTrail.length > 260) {
      this.laserTrail.splice(0, this.laserTrail.length - 260);
    }
    this.startLaserLoop();
  }

  private startLaserLoop(): void {
    if (this.laserRafId !== null) return;
    const tick = () => {
      this.laserRafId = null;
      const now = performance.now();
      const cutoff = now - 740;
      while (this.laserTrail.length && this.laserTrail[0].time < cutoff) {
        this.laserTrail.shift();
      }
      this.dirtyStrokes = true;
      this.flushCanvasFrame();
      if (this.laserTrail.length > 0 || this.laserDrawing) {
        this.laserRafId = requestAnimationFrame(tick);
      }
    };
    this.zone.runOutsideAngular(() => {
      this.laserRafId = requestAnimationFrame(tick);
    });
  }

  private clearLaserTrail(): void {
    this.laserDrawing = false;
    this.laserTrail = [];
    this.laserCursor = null;
    if (this.laserRafId !== null) {
      cancelAnimationFrame(this.laserRafId);
      this.laserRafId = null;
    }
    this.requestCanvasFrame(false, false, true);
  }

  // ==================== Context Menu ====================

  onStageContextMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const pt = this.clientToStage(event.clientX, event.clientY);
    const world = this.screenToWorld(pt.x, pt.y);

    this.contextMenuData = [
      {label: this.i18n.t('whiteboard.ctx.addSticky'), action: 'add-sticky', iconName: 'plus', handle: () => this.addSticky('amber', world)},
      {label: this.i18n.t('whiteboard.ctx.addText'), action: 'add-text', iconName: 'edit', handle: () => this.addText(world)},
      {label: this.i18n.t('whiteboard.ctx.addFrame'), action: 'add-frame', iconName: 'layout', handle: () => this.addFrame(world)},
      {label: this.i18n.t('whiteboard.ctx.addNoteRef'), action: 'add-note-ref', iconName: 'star', divider: true, handle: () => this.openNotePickerForNew(world)},
      {label: this.i18n.t('whiteboard.ctx.addMarkdown'), action: 'add-markdown', iconName: 'edit-1', handle: () => this.addMarkdownCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addChecklist'), action: 'add-checklist', iconName: 'plus', handle: () => this.addChecklistCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addCode'), action: 'add-code', iconName: 'layout', handle: () => this.addCodeCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addMap'), action: 'add-map', iconName: 'star', handle: () => this.addMapCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addTable'), action: 'add-table', iconName: 'layout', handle: () => this.addTableCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addTimeline'), action: 'add-timeline', iconName: 'plus', handle: () => this.addTimelineCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addEmbed'), action: 'add-embed', iconName: 'preview', handle: () => this.addEmbedCard(world)},
      {label: this.i18n.t('whiteboard.ctx.addImage'), action: 'add-image', iconName: 'preview', handle: () => this.triggerImagePicker()},
      {label: this.i18n.t('whiteboard.ctx.addFile'), action: 'add-file', iconName: 'copy', handle: () => void this.pickLocalFiles(world)},
      {label: this.i18n.t('whiteboard.ctx.insertTemplate'), action: 'insert-template', iconName: 'star', handle: () => this.openTemplatePicker(world)},
      {label: this.i18n.t('whiteboard.ctx.exportPng'), action: 'export-png', iconName: 'copy', divider: true, handle: () => void this.exportBoardPng(false)},
      {label: this.i18n.t('whiteboard.ctx.autoArrangeAll'), action: 'auto-arrange-all', iconName: 'layout', handle: () => this.autoArrangeNodes(false)},
      {label: this.i18n.t('whiteboard.ctx.snapshots'), action: 'open-snapshots', iconName: 'reload', handle: () => void this.openSnapshotsModal()},
      {label: this.i18n.t('whiteboard.ctx.fitView'), action: 'fit-view', iconName: 'edit-tool-max-screen', handle: () => this.fitView()},
      {label: this.i18n.t('whiteboard.ctx.resetZoom'), action: 'reset-zoom', iconName: 'reload', handle: () => this.resetZoom()},
    ];
    this.openContextMenuAt(event);
  }

  onSelectionBoundsContextMenu(event: MouseEvent): void {
    const firstId = this.selectedNodeIds.values().next().value as string | undefined;
    if (!firstId) return;
    const anchorNode =
      this.spatial.nodeById.get(firstId) ?? this.doc.nodes.find((n) => n.id === firstId);
    if (!anchorNode) return;
    this.onNodeContextMenu(event, anchorNode);
  }

  onNodeContextMenu(event: MouseEvent, node: WhiteboardNode): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.selectedNodeIds.has(node.id)) {
      const isSameGroupDrill =
        Boolean(node.groupId) &&
        this.selectedNodeIds.size === 1 &&
        this.singleSelectedNode?.groupId === node.groupId;
      const targetIds =
        node.groupId && !isSameGroupDrill
          ? this.doc.nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id)
          : [node.id];
      this.selectedNodeIds = new Set(targetIds);
      this.selectedEdgeId = null;
    }

    const def = getWidgetDefinition(node.type);
    const items: MenuDataItem[] = [];

    if (node.type === 'image') {
      items.push(
        {label: this.i18n.t('whiteboard.ctx.previewImage'), action: 'preview-image', iconName: 'preview', handle: () => this.openImagePreviewForNode(node)},
        {label: this.i18n.t('whiteboard.ctx.ocrToCard'), action: 'ocr-to-card', iconName: 'edit', handle: () => void this.extractOcrCardFromImage(node)},
        {label: this.i18n.t('whiteboard.ctx.copyImage'), action: 'copy-image', iconName: 'copy', handle: () => this.copyImageNode(node)},
      );
    } else if (node.type === 'frame') {
      const memberIds = this.getFrameMemberIds(node);
      const memberNodes = this.doc.nodes.filter((n) => memberIds.includes(n.id));
      const frameTitle = this.asFrame(node)?.title?.trim() || this.i18n.t('whiteboard.widgetType.frameShort');
      items.push(
        {label: this.i18n.t('whiteboard.ctx.focusFrame'), action: 'focus-frame', iconName: 'preview', handle: () => this.focusFrame(node)},
        {label: this.i18n.t('whiteboard.ctx.presentFrame'), action: 'present-frame', iconName: 'edit-tool-max-screen', handle: () => this.startPresentation(node)},
        {label: this.i18n.t('whiteboard.ctx.selectFrameAll', {count: memberIds.length}), action: 'select-frame-all', iconName: 'layout', handle: () => this.selectFrameContents(node)},
        {label: this.i18n.t('whiteboard.ctx.exportFrame'), action: 'export-frame', iconName: 'copy', divider: true, handle: () => void this.exportFramePng(node)},
        {label: this.i18n.t('whiteboard.ctx.frameToNote'), action: 'frame-to-note', iconName: 'edit-1', handle: () => void this.compileSelectionToNote(memberNodes, frameTitle)},
        {
          label: this.i18n.t('whiteboard.ctx.moveFrame'),
          action: 'move-frame',
          iconName: 'star',
          handle: () =>
            this.openTransferPicker(
              memberIds,
              'move',
              this.i18n.t('whiteboard.transfer.moveFrameLabel', {title: frameTitle, count: memberIds.length}),
            ),
        },
      );
    } else if (node.type === 'note_ref') {
      const nr = this.asNoteRef(node);
      if (nr.noteId) {
        items.push(
          {
            label: this.i18n.t('whiteboard.ctx.previewNoteDrawer'),
            action: 'preview-note-drawer',
            iconName: 'preview',
            handle: () =>
              this.openNoteDrawer({
                nodeId: node.id,
                noteId: nr.noteId,
                noteHash: nr.noteHash || '',
                title: nr.title || '',
              }),
          },
          {
            label: this.i18n.t('whiteboard.ctx.openNote'),
            action: 'open-note',
            iconName: 'edit-tool-max-screen',
            handle: () => this.openNote.emit({noteId: nr.noteId, noteHash: nr.noteHash || ''}),
          },
        );
      }
      items.push(
        {label: this.i18n.t('whiteboard.ctx.pickNote'), action: 'pick-note', iconName: 'edit', handle: () => this.openNotePickerForNode(node.id)},
        {
          label: this.i18n.t('whiteboard.ctx.resetA4'),
          action: 'note-ref-a4',
          iconName: 'layout',
          handle: () => {
            const targetW = Math.max(200, Math.round(node.width || 280));
            const targetH = Math.round(targetW * 1.414);
            this.mutateDoc((doc) => ({
              ...doc,
              nodes: doc.nodes.map((n) => (n.id === node.id ? {...n, width: targetW, height: targetH} : n)),
            }));
          },
        },
      );
    } else if (node.type === 'file') {
      items.push(
        {label: this.i18n.t('whiteboard.inspector.quicklook'), action: 'file-ql', iconName: 'preview', handle: () => void this.quicklookFileNode(node)},
        {label: this.i18n.t('whiteboard.ctx.fileOpenDefault'), action: 'file-open', iconName: 'edit-tool-max-screen', handle: () => void this.openFileNode(node, false)},
        {label: this.i18n.t('whiteboard.inspector.revealInFinder'), action: 'file-finder', iconName: 'layout', handle: () => void this.openFileNode(node, true)},
        {
          label: this.i18n.t('whiteboard.inspector.editFileMeta'),
          action: 'file-edit',
          iconName: 'edit',
          handle: () => {
            this.editingNodeId = node.id;
            this.cdr.markForCheck();
          },
        },
      );
    } else if (def?.doubleClickToEdit && !node.locked) {
      if (node.type === 'sticky') {
        items.push({
          label: this.i18n.t(
            this.voiceTargetNodeId === node.id ? 'whiteboard.inspector.voiceStop' : 'whiteboard.inspector.voiceStart',
          ),
          action: 'sticky-voice',
          iconName: 'star',
          handle: () => void this.toggleStickyVoiceDictation(node),
        });
      }
      items.push({
        label: this.i18n.t('whiteboard.ctx.editContent'),
        action: 'edit-node',
        iconName: 'edit',
        handle: () => {
          this.editingNodeId = node.id;
          this.cdr.markForCheck();
        },
      });
    }

    if (this.selectedNodeIds.size >= 2) {
      items.push(
        {label: this.i18n.t('whiteboard.inspector.groupTip'), action: 'group', iconName: 'layout', divider: items.length > 0, handle: () => this.groupSelected()},
        {label: this.i18n.t('whiteboard.ctx.autoArrangeSel'), action: 'auto-arrange-sel', iconName: 'layout', handle: () => this.autoArrangeNodes(true)},
      );
    }
    if (this.hasGroupedSelection) {
      if (this.selectedNodeIds.size === 1 && node.groupId) {
        items.push({label: this.i18n.t('whiteboard.ctx.removeFromGroup'), action: 'remove-from-group', iconName: 'resize', divider: items.length > 0, handle: () => this.removeSelectedFromGroup()});
      }
      items.push({label: this.i18n.t('whiteboard.inspector.ungroupTip'), action: 'ungroup', iconName: 'resize', handle: () => this.ungroupSelected()});
    }

    const selIds = Array.from(this.selectedNodeIds);
    if (node.type !== 'frame') {
      items.push(
        {
          label: selIds.length > 1
            ? this.i18n.t('whiteboard.ctx.compileMultiNote', {count: selIds.length})
            : this.i18n.t('whiteboard.ctx.compileSingleNote'),
          action: 'compile-note',
          iconName: 'edit-1',
          divider: items.length > 0,
          handle: () => void this.compileSelectionToNote(),
        },
        {
          label: selIds.length > 1
            ? this.i18n.t('whiteboard.ctx.moveMulti', {count: selIds.length})
            : this.i18n.t('whiteboard.ctx.moveSingle'),
          action: 'move-to-board',
          iconName: 'star',
          handle: () => this.openTransferPicker(selIds, 'move'),
        },
        {
          label: this.i18n.t('whiteboard.ctx.copyToBoard'),
          action: 'copy-to-board',
          iconName: 'copy',
          handle: () => this.openTransferPicker(selIds, 'copy'),
        },
      );
    }

    items.push(
      {label: this.i18n.t('whiteboard.ctx.duplicate'), action: 'duplicate', iconName: 'copy', divider: items.length > 0, handle: () => this.duplicateSelected()},
      {label: this.i18n.t('whiteboard.ctx.exportSel'), action: 'export-sel', iconName: 'preview', handle: () => void this.exportBoardPng(true)},
      {label: this.i18n.t('whiteboard.inspector.bringToFront'), action: 'bring-front', iconName: 'layout', handle: () => this.bringSelectedToFront()},
      {label: this.i18n.t('whiteboard.inspector.sendToBack'), action: 'send-back', iconName: 'resize', handle: () => this.sendSelectedToBack()},
      {label: this.i18n.t(node.locked ? 'whiteboard.ctx.unlockItem' : 'whiteboard.inspector.lockPosition'), action: 'toggle-lock', iconName: 'star', handle: () => this.toggleLockSelected()},
      {label: this.i18n.t('common.delete'), action: 'delete', iconName: 'delete', danger: true, divider: true, handle: () => this.deleteSelected()},
    );

    this.contextMenuData = items;
    this.openContextMenuAt(event);
  }

  private openContextMenuAt(event: MouseEvent): void {
    const anchor = this.ctxAnchor.nativeElement;
    anchor.style.left = `${event.clientX}px`;
    anchor.style.top = `${event.clientY}px`;
    this.ctxTrigger?._openOnContextMenu(event);
    this.cdr.markForCheck();
  }

  // ==================== Drag & Drop Finder Images ====================

  onDragEnter(event: DragEvent): void {
    if (!this.canAcceptFileDrop()) return;
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      event.stopPropagation();
      if (!this.isDragOverFile) {
        this.isDragOverFile = true;
        this.cdr.markForCheck();
      }
    }
  }

  onDragOver(event: DragEvent): void {
    if (!this.canAcceptFileDrop()) return;
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      event.stopPropagation();
      if (!this.isDragOverFile) {
        this.isDragOverFile = true;
        this.cdr.markForCheck();
      }
    }
  }

  onDragLeave(event: DragEvent): void {
    const host = event.currentTarget as Element | null;
    const related = event.relatedTarget as Node | null;
    const leftHost = !related || (host ? !host.contains(related) : true);
    if (leftHost && this.isDragOverFile) {
      this.isDragOverFile = false;
      this.cdr.markForCheck();
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  onWindowDragReset(): void {
    if (this.isDragOverFile) {
      this.isDragOverFile = false;
      this.cdr.markForCheck();
    }
  }

  async onDrop(event: DragEvent): Promise<void> {
    this.isDragOverFile = false;
    this.cdr.markForCheck();
    if (!this.canAcceptFileDrop()) return;
    if (Date.now() - this.lastNativeDropTs < 450) return;
    const dt = event.dataTransfer;
    const rawFiles = Array.from(dt?.files || []);
    if (!rawFiles.length) return;
    event.preventDefault();
    event.stopPropagation();

    const pt = this.clientToStage(event.clientX, event.clientY);
    const world = this.screenToWorld(pt.x, pt.y);

    // 区分图片文件与其他文档/附件（PDF、Office、压缩包、文本、代码等）
    const isImageFile = (f: File) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|heic)$/i.test(f.name || '');

    const items = dt?.items ? Array.from(dt.items) : [];
    const dirFileNames = new Set<string>();
    for (const item of items) {
      try {
        const entry = (item as any).webkitGetAsEntry?.();
        if (entry?.isDirectory && entry.name) {
          dirFileNames.add(entry.name);
        }
      } catch {}
    }

    const imageFiles: File[] = [];
    const docFiles: File[] = [];
    let skippedDirCount = 0;

    for (const f of rawFiles) {
      if (dirFileNames.has(f.name) || (f.size === 0 && !f.type && !f.name.includes('.'))) {
        skippedDirCount++;
        continue;
      }
      if (isImageFile(f)) {
        imageFiles.push(f);
      } else {
        docFiles.push(f);
      }
    }

    if (imageFiles.length) {
      await this.insertImageFiles(imageFiles, world);
    }

    if (docFiles.length) {
      const docWorld = imageFiles.length
        ? {x: world.x + imageFiles.length * 28, y: world.y + imageFiles.length * 28}
        : world;
      await this.insertDroppedDocumentFiles(docFiles, docWorld);
    } else if (!imageFiles.length && skippedDirCount > 0) {
      this.showToast(this.i18n.t('whiteboard.toast.dropFolderUnsupported'));
    }
  }

  private async insertDroppedDocumentFiles(
    files: File[],
    dropWorld?: {x: number; y: number},
  ): Promise<void> {
    const MAX_DOC_BYTES = 80 * 1024 * 1024;
    let added = 0;
    let offset = 0;
    const errors: string[] = [];

    for (const file of files) {
      const name = (file.name || this.i18n.t('whiteboard.untitledFile')).trim();
      const dotIdx = name.lastIndexOf('.');
      const ext = dotIdx > 0 && dotIdx < name.length - 1 ? name.slice(dotIdx + 1).toLowerCase() : '';

      if (file.size <= 0) {
        errors.push(this.i18n.t('whiteboard.toast.dropEmptySkipped', {name}));
        continue;
      }
      if (file.size > MAX_DOC_BYTES) {
        errors.push(this.i18n.t('whiteboard.toast.dropTooLarge', {name}));
        continue;
      }

      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error(this.i18n.t('whiteboard.toast.dropReadFailed')));
          reader.readAsDataURL(file);
        });
        const saved = await this.api.saveAsset(dataUrl, ext || 'bin');
        const isPdf = ext === 'pdf';
        let pageCount: number | undefined;
        if (isPdf) {
          try {
            const pdfMeta = await this.api.inspectPdf(saved.asset_id, undefined);
            if (pdfMeta.pageCount > 0) {
              pageCount = pdfMeta.pageCount;
            }
          } catch {}
        }
        const target = dropWorld
          ? {x: dropWorld.x + offset, y: dropWorld.y + offset}
          : undefined;
        this.addNode(
          'file',
          {
            name,
            path: '',
            assetId: saved.asset_id,
            size: saved.byte_size || file.size,
            ext,
            isDir: false,
            note: '',
            accent: resolveFileAccent(ext, false),
            ...(isPdf ? {pageCount, lastPage: 1} : {}),
          },
          target,
          isPdf ? {width: 280, height: 396} : undefined,
          false,
        );
        added++;
        offset += 28;
      } catch (err) {
        console.error('[Whiteboard] import dropped document failed:', err);
        errors.push(this.i18n.t('whiteboard.toast.dropImportFailed', {name}));
      }
    }

    if (added > 0 && errors.length > 0) {
      this.showToast(this.i18n.t('whiteboard.toast.dropAddedWithErr', {count: added, error: errors[0]}));
    } else if (added > 0) {
      const hasPdf = files.some((f) => /\.pdf$/i.test(f.name || ''));
      this.showToast(
        this.i18n.t(hasPdf ? 'whiteboard.toast.dropAddedPdf' : 'whiteboard.toast.dropAddedFiles', {count: added}),
      );
    } else if (errors.length > 0) {
      this.showToast(errors[0]);
    }
  }

  openPdfDrawer(req: WhiteboardPdfOpenRequest): void {
    this.activeNoteDrawer = null;
    this.activePdfDrawer = {...req};
    this.cdr.markForCheck();
  }

  closePdfDrawer(): void {
    if (!this.activePdfDrawer) return;
    this.activePdfDrawer = null;
    this.cdr.markForCheck();
  }

  openNoteDrawer(req: WhiteboardNotePreviewRequest): void {
    this.activePdfDrawer = null;
    this.activeNoteDrawer = {...req};
    this.cdr.markForCheck();
  }

  closeNoteDrawer(): void {
    if (!this.activeNoteDrawer) return;
    this.activeNoteDrawer = null;
    this.cdr.markForCheck();
  }

  onPdfDrawerPageChange(ev: {nodeId: string; page: number; pageCount: number}): void {
    const target = this.doc.nodes.find((n) => n.id === ev.nodeId && n.type === 'file');
    if (!target) return;
    const prevLast = target.data?.['lastPage'];
    const prevCount = target.data?.['pageCount'];
    if (prevLast === ev.page && (ev.pageCount <= 0 || prevCount === ev.pageCount)) {
      return;
    }
    this.mutateDoc(
      (draft) => {
        draft.nodes = draft.nodes.map((n) =>
          n.id === ev.nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  lastPage: ev.page,
                  ...(ev.pageCount > 0 ? {pageCount: ev.pageCount} : {}),
                },
              }
            : n,
        );
      },
      false,
    );
  }

  // ==================== Keyboard & Clipboard ====================

  private isTypingInInput(target: EventTarget | null, event?: KeyboardEvent): boolean {
    if (event) {
      return isEditableKeyboardEvent(event);
    }
    return isTextEditableElement(target);
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.imageLightboxService.isOpen) {
      return;
    }
    if (this.activeNoteDrawer && event.key === 'Escape') {
      event.preventDefault();
      this.closeNoteDrawer();
      return;
    }
    if (this.activePdfDrawer && event.key === 'Escape') {
      event.preventDefault();
      this.closePdfDrawer();
      return;
    }
    if (this.snapshotsOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.snapshotsOpen = false;
        this.cdr.markForCheck();
      }
      return;
    }
    if (this.transferPicker) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.transferPicker = null;
        this.cdr.markForCheck();
      }
      return;
    }
    if (this.presentMode) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.exitPresentation();
        return;
      }
      if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter' || event.key === 'PageDown') {
        event.preventDefault();
        this.stepPresentation(1);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        this.stepPresentation(-1);
        return;
      }
      return;
    }
    if (this.notePickerOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.notePickerOpen = false;
        this.cdr.markForCheck();
      }
      return;
    }
    if (this.templatePickerOpen || this.shortcutsOpen || hasBlockingOverlay()) {
      if (event.key === 'Escape') {
        if (this.templatePickerOpen) {
          event.preventDefault();
          this.templatePickerOpen = false;
          this.cdr.markForCheck();
        } else if (this.shortcutsOpen) {
          event.preventDefault();
          this.shortcutsOpen = false;
          this.cdr.markForCheck();
        }
      }
      return;
    }

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (mod && !event.shiftKey && !event.altKey && (event.code === 'KeyF' || key === 'f')) {
      event.preventDefault();
      this.openSearch();
      return;
    }

    if (event.key === ' ' && !this.isTypingInInput(event.target, event)) {
      if (!this.spacePressed) {
        this.spacePressed = true;
        this.cdr.markForCheck();
      }
      event.preventDefault();
      return;
    }

    if (this.isTypingInInput(event.target, event)) {
      if (event.key === 'Escape') {
        this.editingNodeId = null;
        this.editingEdgeId = null;
        if (this.searchOpen) this.closeSearch();
        this.cdr.markForCheck();
      }
      return;
    }

    if (this.editingNodeId) {
      const editingNode = this.spatial.nodeById.get(this.editingNodeId);
      if ((editingNode?.type === 'map' || editingNode?.type === 'embed') && event.key !== 'Escape' && !mod) {
        return;
      }
    }

    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) this.redo();
      else this.undo();
      return;
    }

    if (mod && key === 'y') {
      event.preventDefault();
      this.redo();
      return;
    }

    if (mod && key === 'g') {
      event.preventDefault();
      if (event.shiftKey) this.ungroupSelected();
      else this.groupSelected();
      return;
    }

    if (mod && key === 'a') {
      event.preventDefault();
      this.selectedNodeIds = new Set(this.doc.nodes.map((n) => n.id));
      this.selectedEdgeId = null;
      this.cdr.markForCheck();
      return;
    }

    if (mod && key === 'd') {
      event.preventDefault();
      this.duplicateSelected();
      return;
    }

    if (mod && (event.code === 'KeyC' || key === 'c')) {
      if (this.selectedNodeIds.size && !this.hasNonEmptyTextSelection()) {
        this.lastCopyAt = Date.now();
        this.writeSelectionToClipboard(undefined, true);
      }
      return;
    }

    if (mod && (event.code === 'KeyX' || key === 'x')) {
      if (this.selectedNodeIds.size && !this.hasNonEmptyTextSelection()) {
        this.lastCutAt = Date.now();
        const copied = this.writeSelectionToClipboard(undefined, true);
        if (copied.length) {
          this.selectedNodeIds = new Set(copied.map((n) => n.id));
          this.deleteSelected();
        }
      }
      return;
    }

    if (mod && !event.shiftKey && !event.altKey && (event.code === 'KeyV' || key === 'v')) {
      // Let native `window:paste` handle clipboardData first (macOS Edit menu / browser paste);
      // if no `paste` event fires within 35ms, fall back to internal whiteboard clipboard.
      const triggeredAt = Date.now();
      setTimeout(() => {
        if (this.lastPasteEventAt < triggeredAt) {
          this.pasteInternalClipboard();
        }
      }, 35);
      return;
    }

    if (mod && (key === '=' || key === '+')) {
      event.preventDefault();
      this.zoomIn();
      return;
    }

    if (mod && key === '-') {
      event.preventDefault();
      this.zoomOut();
      return;
    }

    if (mod && key === '0') {
      event.preventDefault();
      this.resetZoom();
      return;
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      if (this.selectedNodeIds.size || this.selectedEdgeId) {
        event.preventDefault();
        this.deleteSelected();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (this.shortcutsOpen) {
        this.shortcutsOpen = false;
        this.cdr.markForCheck();
        return;
      }
      if (this.templatePickerOpen) {
        this.templatePickerOpen = false;
        this.cdr.markForCheck();
        return;
      }
      this.openDockMenu = null;
      if (this.editingNodeId || this.editingEdgeId) {
        this.editingNodeId = null;
        this.editingEdgeId = null;
        this.cdr.markForCheck();
        return;
      }
      // 组内单选状态按 Esc：先退回选中整组，再按一次 Esc 才取消全部选中
      const single = this.singleSelectedNode;
      if (single?.groupId) {
        const members = this.doc.nodes
          .filter((n) => n.groupId === single.groupId)
          .map((n) => n.id);
        if (members.length > 1) {
          this.selectedNodeIds = new Set(members);
          this.cdr.markForCheck();
          return;
        }
      }
      this.selectedNodeIds = new Set();
      this.selectedEdgeId = null;
      if (this.isDrawTool || this.isLaserTool) {
        this.tool = 'select';
        this.clearLaserTrail();
      }
      if (this.searchOpen) this.closeSearch();
      this.cdr.markForCheck();
      return;
    }

    if (!mod && this.selectedNodeIds.size === 1) {
      const onlyId = Array.from(this.selectedNodeIds)[0];
      const onlyNode = this.spatial.nodeById.get(onlyId);
      if (onlyNode && onlyNode.type !== 'frame') {
        if (event.key === 'Tab') {
          event.preventDefault();
          this.addMindmapChild(onlyNode);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          this.addMindmapSibling(onlyNode);
          return;
        }
      }
    }

    if (!mod && this.selectedNodeIds.size > 0 && !this.presentMode) {
      const step = event.shiftKey ? 10 : 2;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.nudgeSelected(-step, 0);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.nudgeSelected(step, 0);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.nudgeSelected(0, -step);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.nudgeSelected(0, step);
        return;
      }
    }

    if (!mod) {
      if (event.shiftKey && (event.code === 'Digit1' || event.key === '!')) {
        event.preventDefault();
        this.fitView();
        return;
      }
      if (event.shiftKey && (event.code === 'Digit2' || event.key === '@')) {
        event.preventDefault();
        this.zoomToSelection();
        return;
      }
      if (key === 'v') this.setTool('select');
      else if (key === 'h') this.setTool('pan');
      else if (key === 'p') this.setTool('pen');
      else if (key === 'l') this.setTool('highlighter');
      else if (key === 'e') this.setTool('eraser');
      else if (key === 'k') this.toggleLaserTool();
      else if (event.key === '?') {
        event.preventDefault();
        this.shortcutsOpen = !this.shortcutsOpen;
        this.cdr.markForCheck();
      } else if (key === 'm') {
        this.showMinimap = !this.showMinimap;
        this.cdr.markForCheck();
      }
    }
  }

  @HostListener('window:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    if (event.key === ' ') {
      this.spacePressed = false;
      this.cdr.markForCheck();
    }
  }

  private hasNonEmptyTextSelection(): boolean {
    const sel = window.getSelection();
    return !!sel && !sel.isCollapsed && sel.toString().length > 0;
  }

  private isClipboardBlocked(): boolean {
    return (
      this.imageLightboxService.isOpen ||
      !!this.activeNoteDrawer ||
      !!this.activePdfDrawer ||
      this.snapshotsOpen ||
      !!this.transferPicker ||
      this.presentMode ||
      this.notePickerOpen ||
      this.templatePickerOpen ||
      this.shortcutsOpen ||
      hasBlockingOverlay()
    );
  }

  @HostListener('window:copy', ['$event'])
  onCopy(event: ClipboardEvent): void {
    if (this.isClipboardBlocked() || this.isTypingInInput(event.target) || this.hasNonEmptyTextSelection()) {
      return;
    }
    if (!this.selectedNodeIds.size) return;
    const now = Date.now();
    const showToast = now - this.lastCopyAt > 120;
    this.lastCopyAt = now;
    this.writeSelectionToClipboard(event, showToast);
  }

  @HostListener('window:cut', ['$event'])
  onCut(event: ClipboardEvent): void {
    if (this.isClipboardBlocked() || this.isTypingInInput(event.target) || this.hasNonEmptyTextSelection()) {
      return;
    }
    if (!this.selectedNodeIds.size) return;
    const now = Date.now();
    if (now - this.lastCutAt <= 120) {
      // keydown already cut the nodes; still populate OS clipboard if possible
      if (event.clipboardData && this.clipboardNodes.length) {
        const encoded = this.encodeClipboardPayload(
          this.clipboardNodes,
          this.clipboardEdges,
          this.clipboardRootIds,
        );
        if (encoded) {
          event.preventDefault();
          try {
            event.clipboardData.setData('application/x-racoon-whiteboard', encoded.json);
          } catch {}
          event.clipboardData.setData('text/html', encoded.html);
          event.clipboardData.setData('text/plain', ' ');
        }
      }
      return;
    }
    this.lastCutAt = now;
    const copied = this.writeSelectionToClipboard(event, true);
    if (copied.length) {
      this.selectedNodeIds = new Set(copied.map((n) => n.id));
      this.deleteSelected();
    }
  }

  @HostListener('window:paste', ['$event'])
  async onPaste(event: ClipboardEvent): Promise<void> {
    if (this.isClipboardBlocked() || this.isTypingInInput(event.target)) return;
    this.lastPasteEventAt = Date.now();

    const dt = event.clipboardData;
    const wbPayload = this.decodeClipboardPayload(dt);
    if (wbPayload) {
      event.preventDefault();
      this.clipboardNodes = wbPayload.nodes;
      this.clipboardEdges = wbPayload.edges;
      this.clipboardRootIds = wbPayload.rootIds;
      this.pasteBump++;
      const shared = (window as any).__racoonWbClipboard as
        | {nodes: WhiteboardNode[]; edges: WhiteboardEdge[]; rootIds?: string[]; bump: number}
        | undefined;
      if (shared) shared.bump = this.pasteBump;
      this.insertClonedPayload(wbPayload.nodes, wbPayload.edges, this.pasteBump, wbPayload.rootIds);
      return;
    }

    if (dt) {
      const imageFiles: File[] = [];
      for (const item of Array.from(dt.items || [])) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length) {
        event.preventDefault();
        await this.insertImageFiles(imageFiles);
        this.showToast(this.i18n.t('whiteboard.toast.pastedImage'));
        return;
      }

      const text = dt.getData('text/plain').trim();
      if (text) {
        event.preventDefault();
        if (/^https?:\/\/\S+$/i.test(text)) {
          this.addLinkCard(text);
          this.showToast(this.i18n.t('whiteboard.toast.pastedLink'));
        } else {
          this.addNode('sticky', {text, color: 'amber'});
          this.showToast(this.i18n.t('whiteboard.toast.pastedSticky'));
        }
        return;
      }
    }

    if (this.pasteInternalClipboard()) {
      event.preventDefault();
    }
  }

  // ==================== Modal, Hover Menus & Toast ====================

  showToast(text: string, action?: {label: string; handler: () => void}): void {
    this.toastText = text;
    this.toastAction = action ?? null;
    this.cdr.markForCheck();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastText = '';
      this.toastAction = null;
      this.cdr.markForCheck();
    }, action ? 5200 : 1800);
  }

  hasThreeColorControls(node: WhiteboardNode): boolean {
    return node.type === 'shape' || node.type === 'text' || node.type === 'sticky';
  }

  getNodeBaseTextColor(node: WhiteboardNode): string {
    switch (node.type) {
      case 'shape':
        return this.asShape(node).textColor || '#EEF4FC';
      case 'text':
        return this.asText(node).color || '#EDF2FA';
      case 'sticky': {
        const d = this.asSticky(node);
        const pal = STICKY_PALETTES[(d.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
        return d.textColor || pal.text;
      }
      default:
        return '#EDF2FA';
    }
  }

  isColorLowContrast(color?: string | null, threshold = 3.6): boolean {
    const rgb = parseCssColorRgb(color);
    if (!rgb) return false;
    return contrastRatio(relativeLuminance(rgb), this.inspectorSurfaceLum) < threshold;
  }

  getNodeFgState(node: WhiteboardNode): {isMixed: boolean; color: string; badgeMode: 'none' | 'light' | 'dark'} {
    const text = (node.data?.text as string) || '';
    const spans = node.data?.textSpans;
    const baseColor = this.getNodeBaseTextColor(node);
    const sel = this.textSelection.getForNode(node.id);
    const info =
      sel && sel.end > sel.start
        ? inspectRangeTextColors(text, spans, baseColor, sel.start, sel.end)
        : inspectNodeTextColors(text, spans, baseColor);
    const color = info.singleColor || baseColor;
    let badgeMode: 'none' | 'light' | 'dark' = 'none';
    if (!info.isMixed && this.isColorLowContrast(color, 3.6)) {
      badgeMode = this.inspectorSurfaceLum < 0.35 ? 'light' : 'dark';
    }
    return {isMixed: info.isMixed, color, badgeMode};
  }

  getNodeBgDisplay(node: WhiteboardNode): {isNone: boolean; color: string; lowContrast: boolean} {
    if (node.type === 'shape') {
      const fill = this.asShape(node).fill;
      if (!fill || fill === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      const preset = this.nodeFillColors.find((f) => colorsEqual(f.value, fill));
      const color = preset?.swatch || fill;
      return {isNone: false, color, lowContrast: this.isColorLowContrast(color, 2.2)};
    }
    if (node.type === 'text') {
      const fill = this.asText(node).fill;
      if (!fill || fill === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      const preset = this.nodeFillColors.find((f) => colorsEqual(f.value, fill));
      const color = preset?.swatch || fill;
      return {isNone: false, color, lowContrast: this.isColorLowContrast(color, 2.2)};
    }
    if (node.type === 'sticky') {
      const d = this.asSticky(node);
      if (d.fill === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      if (d.fill) {
        const preset = this.nodeFillColors.find((f) => colorsEqual(f.value, d.fill));
        const color = preset?.swatch || d.fill;
        return {isNone: false, color, lowContrast: this.isColorLowContrast(color, 2.2)};
      }
      const pal = STICKY_PALETTES[(d.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
      return {isNone: false, color: pal.swatch, lowContrast: this.isColorLowContrast(pal.swatch, 2.2)};
    }
    return {isNone: true, color: 'transparent', lowContrast: false};
  }

  getNodeBorderDisplay(node: WhiteboardNode): {isNone: boolean; color: string; lowContrast: boolean} {
    if (node.type === 'shape') {
      const stroke = this.asShape(node).stroke;
      if (!stroke || stroke === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      return {isNone: false, color: stroke, lowContrast: this.isColorLowContrast(stroke, 2.4)};
    }
    if (node.type === 'text') {
      const stroke = this.asText(node).stroke;
      if (!stroke || stroke === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      return {isNone: false, color: stroke, lowContrast: this.isColorLowContrast(stroke, 2.4)};
    }
    if (node.type === 'sticky') {
      const d = this.asSticky(node);
      if (d.stroke === 'transparent') return {isNone: true, color: 'transparent', lowContrast: false};
      if (d.stroke) return {isNone: false, color: d.stroke, lowContrast: this.isColorLowContrast(d.stroke, 2.4)};
      const pal = STICKY_PALETTES[(d.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
      return {isNone: false, color: pal.swatch, lowContrast: this.isColorLowContrast(pal.swatch, 2.4)};
    }
    return {isNone: true, color: 'transparent', lowContrast: false};
  }

  isFgSwatchActive(node: WhiteboardNode, color: string): boolean {
    const state = this.getNodeFgState(node);
    return !state.isMixed && colorsEqual(state.color, color);
  }

  isBgSwatchActive(node: WhiteboardNode, fillValue: string): boolean {
    if (fillValue === 'transparent') {
      return this.getNodeBgDisplay(node).isNone;
    }
    const cur = node.data?.fill;
    return !!cur && colorsEqual(cur, fillValue);
  }

  isBorderSwatchActive(node: WhiteboardNode, strokeValue: string): boolean {
    if (strokeValue === 'transparent') {
      return this.getNodeBorderDisplay(node).isNone;
    }
    const cur = node.data?.stroke;
    return !!cur && colorsEqual(cur, strokeValue);
  }

  onPickNodeFgColor(
    node: WhiteboardNode,
    color: string,
    event: MouseEvent,
    fgConfirm?: PopConfirmDirective,
  ): void {
    event.stopPropagation();
    const text = (node.data?.text as string) || '';
    const baseColor = this.getNodeBaseTextColor(node);
    const sel = this.textSelection.getForNode(node.id);

    // 1. Partial text selected inside editing node: color only the selected range
    if (sel && sel.end > sel.start && text.length > 0) {
      const next = applyColorToRange(text, node.data?.textSpans, baseColor, sel.start, sel.end, color);
      if (node.type === 'text') {
        this.patchNodeData(node.id, {color: next.baseColor, textSpans: next.textSpans});
      } else {
        this.patchNodeData(node.id, {textColor: next.baseColor, textSpans: next.textSpans});
      }
      return;
    }

    // 2. No text selected: check whether the node has mixed text colors
    const info = inspectNodeTextColors(text, node.data?.textSpans, baseColor);
    if (info.isMixed && fgConfirm) {
      this.openDockMenu = null;
      this.pendingFgOverwrite = {nodeId: node.id, nodeType: node.type, color};
      fgConfirm.content = this.i18n.t('whiteboard.inspector.mixedFgTitle');
      fgConfirm.popConfirmMessage = this.i18n.t('whiteboard.inspector.mixedFgMsg');
      fgConfirm.popConfirmOk = this.i18n.t('whiteboard.inspector.mixedFgOk');
      fgConfirm.popConfirmCancel = this.i18n.t('common.cancel');
      fgConfirm.popConfirmDanger = false;
      fgConfirm.popConfirmPlacement = this.inspectorPos && this.inspectorPos.top < 170 ? 'bottom' : 'top';
      fgConfirm.show(event);
      this.cdr.markForCheck();
      return;
    }

    this.applyUniformNodeFgColor(node.id, node.type, color);
  }

  confirmFgOverwrite(): void {
    const pending = this.pendingFgOverwrite;
    this.pendingFgOverwrite = null;
    if (pending) {
      this.applyUniformNodeFgColor(pending.nodeId, pending.nodeType, pending.color);
    }
  }

  onFgConfirmOpenChange(isOpen: boolean, fgConfirm: PopConfirmDirective): void {
    if (!isOpen) {
      fgConfirm.content = '';
      this.pendingFgOverwrite = null;
    }
  }

  private applyUniformNodeFgColor(nodeId: string, nodeType: string, color: string): void {
    if (nodeType === 'text') {
      this.patchNodeData(nodeId, {color, textSpans: []});
    } else {
      this.patchNodeData(nodeId, {textColor: color, textSpans: []});
    }
  }

  onPickNodeBgColor(node: WhiteboardNode, fill: string): void {
    this.patchNodeData(node.id, {fill});
  }

  onPickStickyBgPreset(node: WhiteboardNode, key: StickyColorKey): void {
    this.patchNodeData(node.id, {color: key, fill: undefined});
  }

  onPickNodeBorderColor(node: WhiteboardNode, stroke: string): void {
    this.patchNodeData(node.id, {stroke});
  }

  getNodeSwatchColor(node: WhiteboardNode): string {
    switch (node.type) {
      case 'sticky': {
        const pal = STICKY_PALETTES[(this.asSticky(node).color as StickyColorKey) || 'amber'];
        return pal?.swatch || '#F5C656';
      }
      case 'text':
        return this.asText(node).color || '#EDF2FA';
      case 'shape':
        return this.asShape(node).stroke || '#5CB8F6';
      case 'frame':
        return this.asFrame(node).accent || '#5CB8F6';
      case 'markdown':
        return this.asMarkdown(node).accent || '#5CB8F6';
      case 'link':
        return this.asLink(node).accent || '#4AD2A2';
      case 'checklist':
        return this.asChecklist(node).accent || '#4AD2A2';
      case 'code':
        return this.asCode(node).accent || '#A78BFA';
      case 'file':
        return this.asFile(node).accent || '#5CB8F6';
      case 'map':
        return this.asMap(node).accent || '#3B82F6';
      case 'table':
        return this.asTable(node).accent || '#4AD2A2';
      case 'timeline':
        return this.asTimeline(node).accent || '#5CB8F6';
      case 'embed':
        return this.asEmbed(node).accent || '#38BDF8';
      default:
        return '#5CB8F6';
    }
  }

  toggleDockMenu(
    menu:
      | 'shape'
      | 'insert'
      | 'export'
      | 'frames'
      | 'zoom'
      | 'insp-color'
      | 'insp-fg'
      | 'insp-bg'
      | 'insp-border'
      | 'insp-style'
      | 'insp-text'
      | 'insp-more'
      | 'multi-align',
    event: MouseEvent,
  ): void {
    event.stopPropagation();
    if (this.menuCloseTimer) {
      clearTimeout(this.menuCloseTimer);
      this.menuCloseTimer = null;
    }
    this.openDockMenu = this.openDockMenu === menu ? null : menu;
    this.cdr.markForCheck();
  }

  onDockMenuEnter(
    menu:
      | 'shape'
      | 'insert'
      | 'export'
      | 'frames'
      | 'zoom'
      | 'insp-color'
      | 'insp-fg'
      | 'insp-bg'
      | 'insp-border'
      | 'insp-style'
      | 'insp-text'
      | 'insp-more'
      | 'multi-align',
  ): void {
    if (this.isInteracting) return;
    if (this.menuCloseTimer) {
      clearTimeout(this.menuCloseTimer);
      this.menuCloseTimer = null;
    }
    if (this.openDockMenu !== menu) {
      this.openDockMenu = menu;
      this.cdr.markForCheck();
    }
  }

  onDockMenuLeave(
    menu:
      | 'shape'
      | 'insert'
      | 'export'
      | 'frames'
      | 'zoom'
      | 'insp-color'
      | 'insp-fg'
      | 'insp-bg'
      | 'insp-border'
      | 'insp-style'
      | 'insp-text'
      | 'insp-more'
      | 'multi-align',
  ): void {
    if (this.menuCloseTimer) clearTimeout(this.menuCloseTimer);
    this.menuCloseTimer = setTimeout(() => {
      this.menuCloseTimer = null;
      if (this.openDockMenu === menu) {
        this.openDockMenu = null;
        this.cdr.markForCheck();
      }
    }, 140);
  }

  trackById(_index: number, item: {id: string}): string {
    return item.id;
  }

  trackByEdgeView(_index: number, item: VisibleEdgeView): string {
    return item.edge.id;
  }

  async openImageLightboxByAssetId(assetId: string, name?: string): Promise<void> {
    if (!assetId) return;
    try {
      // If this asset belongs to a sticky node with multiple attachments, open the whole sticky's photo gallery!
      const ownerSticky = this.doc.nodes.find((n) => {
        if (n.type !== 'sticky') return false;
        const atts = (n.data as StickyNodeData)?.attachments;
        return Array.isArray(atts) && atts.some((a) => a.assetId === assetId);
      });
      if (ownerSticky) {
        const atts = (ownerSticky.data as StickyNodeData).attachments || [];
        if (atts.length > 1) {
          const items = await this.resolveAttachmentsToLightboxItems(atts);
          const idx = Math.max(0, atts.findIndex((a) => a.assetId === assetId));
          if (items.length) {
            this.openGlobalLightbox(items, idx);
            return;
          }
        }
      }

      const url = await this.assetService.resolveUrl(assetId);
      this.openGlobalLightbox(
        [
          {
            src: url,
            alt: name || this.i18n.t('whiteboard.stickyImagePrefix'),
          },
        ],
        0,
      );
    } catch (err) {
      console.error('[Whiteboard] open lightbox failed:', err);
      this.showToast(this.i18n.t('whiteboard.toast.origImageLoadFailed'));
    }
  }

  private getWhiteboardNodeImageRect(nodeId?: string): LightboxSourceRect | null {
    if (!nodeId) return null;
    const stage = this.stageRef?.nativeElement;
    if (!stage) return null;
    const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(nodeId) : nodeId.replace(/"/g, '\\"');
    const el = (stage.querySelector(`[data-node-id="${safeId}"] img`) ||
      stage.querySelector(`[data-node-id="${safeId}"]`)) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
  }

  private openGlobalLightbox(
    items: LightboxImageItem[],
    initialIndex = 0,
    sourceRect?: LightboxSourceRect | null,
    getSourceRect?: (index: number) => LightboxSourceRect | null,
  ): void {
    this.imageLightboxService.open(items, initialIndex, {
      owner: this,
      singleImageHint: this.i18n.t('whiteboard.singleImageHint'),
      sourceRect: sourceRect ?? null,
      getSourceRect,
    });
  }
}
