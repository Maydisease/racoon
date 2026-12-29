import {
  DEFAULT_TINT_TRANSPARENCY, loadSnowTint, parseVaultTints, saveSnowTint, SNOW_CARD, SNOW_TINTS,
  snowCardGlass, snowTint, snowTintKey, VaultTintSwatch,
} from './snow-card-glass';
import {
  resolveVaultCardFaceToken,
  resolveVaultCardStyle,
  usesVaultGlassCanvas,
} from './vault-canvas-skin';
import {SnowLandscapeComponent} from './snow-landscape.component';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {ThemeService} from '../../../share/theme/theme.service';
import {AfterViewInit, ChangeDetectorRef, Component, DoCheck, ElementRef, Injector, NgZone, OnDestroy, QueryList, ViewChild, ViewChildren} from '@angular/core';
import {Subscription} from 'rxjs';
import {MenuDataItem} from "../../../share/components/contextMenu/contextMenu.component";
import {ItemSummary, LayoutEntry, VaultApi} from "../vault.api";
import {VaultCategory, VaultPoint, VaultService, VaultViewport} from "../vault.service";
import {avatarInitial, CARD_COLORS, paletteIndex, hostOf} from "../vault.util";
import {PopConfirmDirective} from "../../../share/directives/pop-confirm.directive";
import {I18nService, TranslationKey} from "../../../share/i18n";
import {environment} from "../../../../environments/environment";
import type {VaultImportComponent} from "../import/import.component";

const CARD_WIDTH = 240;
const PAD_X = 12;
const HEADER_HEIGHT = 42;
const AVATAR_SIZE = 22;
const AVATAR_CENTER_X = PAD_X + AVATAR_SIZE / 2;
const TITLE_X = PAD_X + AVATAR_SIZE + 9;
const LABEL_WIDTH = 56;
const VALUE_X = PAD_X + LABEL_WIDTH + 8;
const VALUE_WIDTH = CARD_WIDTH - VALUE_X - PAD_X;
const LINE_HEIGHT = 15;
const ROW_GAP = 5;
const PAD_BOTTOM = 9;
const MAX_URLS = 2;
const MAX_FIELDS = 4;
const URL_LINES = 3;
const VALUE_LINES = 2;
const MASK = '••••••••';
const REVEAL_LINES = 4;
const REVEAL_MS = 30_000;
const LIFT_OUT_MS = 140;
const HOVER_RESUME_MS = 140;
const WHEEL_LINE_PX = 40;
const LAYOUT_ASPECT = 1.6;
const DRAG_THRESHOLD = 4;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;
const INITIAL_MIN_ZOOM = 0.6;
const DOT_GAP = 29;
const DOT_SIZE = 2;
const FIT_PADDING = 70;
const TOOLBAR_SPACE = 62;
const IMPORT_TOOLBAR_GAP = 16;
const KEEP_VISIBLE = 120;
const DEBOUNCE_ABOVE_ITEMS = 5000;
const SEARCH_DEBOUNCE_MS = 140;
const TILE_PX = 512;
const TILE_BUDGET_MS = 7;
const TILE_BUDGET_CARDS = 160;
const TILE_POOL = 48;
const SETTLE_MS = 160;
const BUFFER_STEP = 128;
const MAX_TILE_STRETCH = 1.6;
const FADE_MS = 180;
const GLIDE_MS = 300;
const ARRANGE_MS = 420;
const INDEX_CELL = 512;
const MAX_COORDINATE = 1_000_000_000;
const AVATAR_FONT = '700 12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
const LABEL_FONT = '10px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
const VALUE_FONT = '11px ui-monospace, "SF Mono", Menlo, monospace';
const DEFAULT_CARD_STYLE = {
  seam: .5, radius: 3, badgeRadius: 4,
  badgeSize: AVATAR_SIZE, headCenter: HEADER_HEIGHT / 2, rowsTop: HEADER_HEIGHT,
  badge: 'rgba(255, 255, 255, .2)', badgeInk: '#FFFFFF', badgeFont: AVATAR_FONT,
  titleFont: '700 14px ui-serif, "New York", "Songti SC", Georgia, serif',
  title: '#FFFFFF',
  label: 'rgba(255, 255, 255, .62)',
  value: 'rgba(255, 255, 255, .95)',
  dim: 'rgba(255, 255, 255, .55)',
  star: '#FFE08A',
  outlineInset: 0,
  selection: '145, 198, 255',
  check: 'rgba(72, 142, 240, .92)',
  checkInk: 'rgba(255, 255, 255, .96)',
  pulse: '141, 219, 140',
  marquee: 'rgba(83, 155, 245, .09)',
  marqueeEdge: 'rgba(145, 198, 255, .82)',
  shadow: 'rgba(0, 0, 0, .55)',
};
const BENCH_URL = 'http://127.0.0.1:47811';

const CATEGORY_TITLE_KEYS: Record<VaultCategory, TranslationKey> = {
  all: 'vault.category.all',
  favorites: 'vault.category.favorites',
  totp: 'vault.category.totp',
  trash: 'vault.category.trash',
};

interface RowSource {
  field: string;
  copy: string;
  secret: boolean;
  url?: string;
  confirm?: string;
}

interface CardRow {
  label: string;
  lines: string[];
  dim: boolean;
  source?: RowSource;
}

interface LiftRow extends CardRow {
  shown: string[];
}

interface LiftView {
  key: number;
  card: CardView;
  item: ItemSummary;
  title: string;
  left: number;
  top: number;
  height: number;
  rows: LiftRow[];
  secrets: boolean;
  revealed: boolean;
  leaving: boolean;
  timer?: any;
}

interface CardView {
  item: ItemSummary;
  palette: number;
  initial: string;
  height: number;
  title?: string;
  snowTitle?: string;
  tintKey?: number;
  rows?: CardRow[];
}

interface Layout {
  cards: Map<string, Hit>;
  cells: Map<string, Set<Hit>>;
  left: number;
  top: number;
  right: number;
  bottom: number;
  highest: number;
}

interface Hit {
  card: CardView;
  left: number;
  top: number;
  z: number;
}

interface Arrangement {
  started: number;
  from: VaultViewport;
  to: VaultViewport;
  paths: {from: Hit, to: Hit}[];
}

export type BatchConfirmKind = 'trash' | 'deleteForever' | 'restore';

export interface BatchConfirmState {
  kind: BatchConfirmKind;
  items: ItemSummary[];
}

interface DragState {
  mode: 'pan' | 'card' | 'group' | 'marquee';
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  pressedLogo: boolean;
  hit: Hit | null;
  grab: VaultPoint;
  groupOffsets?: Map<Hit, VaultPoint>;
  marqueeBase?: Set<string>;
}

interface BenchScenario {
  label: string;
  zoom: number;
  to?: number;
  speed?: number;
}

const DEFAULT_SCENARIOS: BenchScenario[] = [
  {label: 'pan@100%', zoom: 1},
  {label: 'pan@200%', zoom: 2},
  {label: 'pan@25%', zoom: 0.25},
  {label: 'zoom 100%-25%-100%', zoom: 1, to: 0.25},
];

// The first snow frame shares one bitmap across its tiles. They can still be
// invalidated independently when a card moves or the user pans.
type Tile = HTMLCanvasElement | {sheet: HTMLCanvasElement; x: number; y: number};
type TileMap = Map<string, Tile | null>;
type Context = CanvasRenderingContext2D;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function emptyLayout(): Layout {
  return {cards: new Map(), cells: new Map(), left: 0, top: 0, right: 0, bottom: 0, highest: 0};
}

function stackOrder(a: Hit, b: Hit): number {
  return a.z - b.z || a.card.item.id.localeCompare(b.card.item.id);
}

@Component({
  selector: 'vault-canvas',
  providers: [LiquidGlassScene],
  templateUrl: 'canvas.component.html',
  styleUrls: ['./canvas.component.scss']
})
export class VaultCanvasComponent implements AfterViewInit, DoCheck, OnDestroy {

  @ViewChild('surfaceRef', {static: true}) surfaceRef!: ElementRef<HTMLDivElement>;
  @ViewChild('canvasShellRef', {static: true}) private canvasShellRef!: ElementRef<HTMLDivElement>;
  @ViewChild('toolbarRef', {static: true}) private toolbarRef!: ElementRef<HTMLDivElement>;
  @ViewChild('searchRef', {static: true}) private searchRef!: ElementRef<HTMLInputElement>;
  @ViewChild('canvasRef', {static: true}) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('resizeCanvasRef', {static: true}) private resizeCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('zoomRef', {static: true}) zoomRef!: ElementRef<HTMLSpanElement>;
  @ViewChild('viewportRef', {static: true}) viewportRef!: ElementRef<HTMLDivElement>;
  @ViewChild('importPanel', {static: true}) private importPanel!: VaultImportComponent;
  @ViewChildren(PopConfirmDirective) confirms!: QueryList<PopConfirmDirective>;

  public menuData: MenuDataItem[] = [];
  public lifts: LiftView[] = [];
  public searchText = '';
  public selectedCardIds = new Set<string>();
  public selectedItems: ItemSummary[] = [];
  public batchConfirm: BatchConfirmState | null = null;
  public batchBusy = false;

  private items: ItemSummary[] = [];
  private cards = new Map<string, CardView>();
  private cardsKey: ItemSummary[] | null = null;
  private layout = emptyLayout();
  private layoutScope: string | null = null;
  private selectionCategory: string | null = null;
  private freeCache: { key: ItemSummary[], layout: Layout } | null = null;
  private x = 0;
  private y = 0;
  private k = 1;
  private ready = false;
  private destroyed = false;
  private keyBound = false;
  private drag: DragState | null = null;
  private arrangement: Arrangement | null = null;
  private gestureZoom = 1;
  private gestureTarget: EventTarget | null = null;
  private spaceDown = false;
  private shiftDown = false;
  private hover: Hit | null = null;
  private liftSerial = 0;
  private pinned = false;
  private pointer: { x: number, y: number } | null = null;
  private pulseId: string | null = null;
  private arrivalId: string | null = null;
  private cursor = '';
  private zoomLabel = '';

  private ctx: Context | null = null;
  private measureCtx!: Context;
  private narrow = 6.6;
  private wide = 11;
  private dpr = 1;
  private bufferDpr = 0;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private frame = 0;
  private paintPending = false;
  private snowPending = false;
  private firstSnowFrame = false;
  private glideFrame = 0;
  private tiles: TileMap = new Map();
  private tileScale = 0;
  private stale: TileMap | null = null;
  private staleScale = 0;
  private pool: HTMLCanvasElement[] = [];
  private fadeStart = 0;
  private tileCards = 0;
  private dotStrip: HTMLCanvasElement | null = null;
  private dotStripKey = '';

  private pulseTimer: any = null;
  private zoomTimer: any = null;
  private resizeTimer = 0;
  private hoverTimer: any = null;
  private searchTimer: any = null;
  private benchChecked = false;
  private resizeObserver?: ResizeObserver;
  private focusSubscription?: Subscription;
  private initTimer = 0;

  private readonly contextMenuHandler = (event: MouseEvent) => {
    const point = this.toWorld(event.clientX, event.clientY);
    const hit = this.pressed(event);
    if (this.selectedCardIds.size > 0) {
      if (!hit || this.selectedCardIds.has(hit.card.item.id)) {
        this.menuData = this.buildMultiMenu();
        return;
      }
      this.zone.run(() => this.clearSelection());
    }
    this.menuData = this.buildMenu(hit?.card.item ?? null, point);
  };

  private readonly pointerDownHandler = (event: PointerEvent) => {
    const target = event.target as Element;
    if (!target.closest('.lift-actions')) {
      this.closeConfirms();
    }
    if (event.ctrlKey || (event.button !== 0 && event.button !== 1)) {
      return;
    }
    this.finishArrangement();
    if (target.closest('.act')) {
      const hit = event.button === 0 ? this.pressed(event) : null;
      if (hit) {
        this.raiseCard(hit);
      }
      return;
    }
    const panOnly = event.button === 1 || this.spaceDown;
    if (panOnly) {
      event.preventDefault();
      this.drag = {
        mode: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        pressedLogo: false,
        hit: null,
        grab: {x: 0, y: 0},
      };
      return;
    }
    const hit = this.pressed(event);
    const point = this.toWorld(event.clientX, event.clientY);
    if (event.shiftKey && event.button === 0) {
      event.preventDefault();
      this.drag = {
        mode: 'marquee',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        pressedLogo: false,
        hit,
        grab: {x: 0, y: 0},
        marqueeBase: new Set(this.selectedCardIds),
      };
      return;
    }
    if (hit && this.selectedCardIds.has(hit.card.item.id) && this.selectedCardIds.size > 1) {
      const groupOffsets = new Map<Hit, VaultPoint>();
      for (const id of this.selectedCardIds) {
        const member = this.locate(id);
        if (member) {
          groupOffsets.set(member, {x: point.x - member.left, y: point.y - member.top});
        }
      }
      this.drag = {
        mode: 'group',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        pressedLogo: this.isLogo(event, hit),
        hit,
        grab: {x: point.x - hit.left, y: point.y - hit.top},
        groupOffsets,
      };
      return;
    }
    if (hit && this.selectedCardIds.size > 0 && !this.selectedCardIds.has(hit.card.item.id)) {
      this.zone.run(() => this.clearSelection());
    }
    this.drag = {
      mode: hit ? 'card' : 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
      pressedLogo: !!hit && this.isLogo(event, hit),
      hit,
      grab: {x: point.x - (hit?.left ?? 0), y: point.y - (hit?.top ?? 0)},
    };
  };

  private readonly pointerMoveHandler = (event: PointerEvent) => {
    const drag = this.drag;
    this.pointer = {x: event.clientX, y: event.clientY};
    this.shiftDown = event.shiftKey;
    if (!drag || drag.pointerId !== event.pointerId) {
      this.setHover(this.pressed(event));
      return;
    }
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) {
        return;
      }
      drag.moved = true;
      this.hover = null;
      try {
        this.surface.setPointerCapture(event.pointerId);
      } catch {
      }
      this.setCursor(drag.mode === 'marquee' ? 'crosshair' : 'grabbing');
      if (drag.mode === 'card' && drag.hit) {
        this.invalidateCardTiles(drag.hit);
      } else if (drag.mode === 'group' && drag.groupOffsets) {
        this.invalidateGroupTiles(drag.groupOffsets.keys());
      }
    }
    const deltaX = event.clientX - drag.lastX;
    const deltaY = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (drag.mode === 'marquee') {
      const start = this.toWorld(drag.startX, drag.startY);
      const current = this.toWorld(event.clientX, event.clientY);
      const hits = this.cardsIn(
        this.layout,
        Math.min(start.x, current.x),
        Math.min(start.y, current.y),
        Math.max(start.x, current.x),
        Math.max(start.y, current.y),
      );
      const next = new Set(drag.marqueeBase);
      for (const hit of hits) {
        if (hit.card.item.id !== this.arrivalId) {
          next.add(hit.card.item.id);
        }
      }
      this.applySelectionSet(next, false);
      this.invalidate();
      return;
    }
    if (drag.mode === 'card' || drag.mode === 'group') {
      this.invalidate();
    } else {
      this.setView(this.x + deltaX, this.y + deltaY, this.k);
    }
  };

  private readonly pointerUpHandler = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    this.drag = null;
    this.shiftDown = event.shiftKey;
    this.invalidate();
    if (drag.mode === 'marquee') {
      if (event.type === 'pointerup') {
        if (!drag.moved && drag.hit) {
          const next = new Set(this.selectedCardIds);
          const id = drag.hit.card.item.id;
          next.has(id) ? next.delete(id) : next.add(id);
          this.applySelectionSet(next, true);
        } else if (drag.moved && this.selectedCardIds.size > 0) {
          this.zone.run(() => this.importPanel.revealSelectionPanel());
        }
      }
      this.setHover(this.hitAt(event.clientX, event.clientY));
      return;
    }
    if (!drag.moved) {
      const hit = this.pressed(event);
      if (event.type === 'pointerup' && !hit && this.selectedCardIds.size > 0) {
        this.zone.run(() => this.clearSelection());
      }
      if (event.type === 'pointerup' && hit && hit === drag.hit) {
        this.raiseCard(hit);
      }
      this.setHover(hit);
      if (event.type === 'pointerup' && drag.pressedLogo && hit && hit.card === drag.hit?.card && this.isLogo(event, hit)) {
        this.zone.run(() => this.vault.select(hit.card.item.id));
      }
      return;
    }
    if (drag.mode === 'group' && drag.groupOffsets) {
      if (event.type === 'pointerup') {
        this.moveGroup(drag.groupOffsets, this.toWorld(event.clientX, event.clientY));
      } else {
        this.invalidateGroupTiles(drag.groupOffsets.keys());
      }
    } else if (drag.mode === 'card' && drag.hit) {
      if (event.type === 'pointerup' && this.locate(drag.hit.card.item.id) === drag.hit) {
        this.moveCard(drag.hit, this.dragPosition(drag, event.clientX, event.clientY));
      } else {
        this.invalidateCardTiles(drag.hit);
      }
    }
    this.setHover(this.hitAt(event.clientX, event.clientY));
  };

  private readonly pointerLeaveHandler = () => {
    this.pointer = null;
    if (!this.drag) {
      this.setHover(null);
    }
  };

  private isEditableElement(el: Element | null): boolean {
    return !!el?.closest?.('input, textarea, [contenteditable="true"], [contenteditable=""]');
  }

  private hasActiveTextSelection(): boolean {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString()) {
      return false;
    }
    const anchor = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement ?? null;
    return !!anchor?.closest?.('.selectable, .draft-fields');
  }

  private readonly keyHandler = (event: KeyboardEvent) => {
    if (this.destroyed) {
      return;
    }
    const target = event.target as Element | null;
    const active = document.activeElement as Element | null;
    const inEditable = this.isEditableElement(target) || this.isEditableElement(active);
    const inField = inEditable || !!target?.closest?.('.avatar');

    const primaryShortcut =
      event.type === 'keydown' &&
      event.metaKey !== event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey;

    if (
      primaryShortcut &&
      (event.code === 'KeyF' || event.key.toLowerCase() === 'f') &&
      (event.metaKey || !inEditable || active === this.searchRef.nativeElement)
    ) {
      if (
        this.batchConfirm ||
        this.vault.editing ||
        this.vault.detail ||
        this.drag?.moved ||
        !!document.querySelector('.cdk-overlay-pane context-menu')
      ) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        this.focusSearch();
      }
      return;
    }

    if (
      primaryShortcut &&
      (event.code === 'KeyA' || event.key.toLowerCase() === 'a')
    ) {
      if (
        inEditable ||
        this.hasActiveTextSelection() ||
        this.vault.loading ||
        this.batchConfirm ||
        this.vault.editing ||
        this.vault.detail ||
        this.drag?.moved ||
        !!document.querySelector('.cdk-overlay-pane context-menu')
      ) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        this.closeConfirms();
        this.selectAll();
      }
      return;
    }

    if (event.key === 'Shift') {
      const down = event.type === 'keydown' && !inField;
      if (this.shiftDown !== down) {
        this.shiftDown = down;
        if (!this.drag) {
          this.setCursor(this.shiftDown && !this.spaceDown ? 'crosshair' : 'grab');
        }
      }
      return;
    }
    if (event.code === 'Escape' && event.type === 'keydown' && !inField && !this.batchConfirm && !this.vault.editing && !this.vault.detail && this.selectedCardIds.size > 0) {
      this.zone.run(() => this.clearSelection());
      return;
    }
    if (
      event.type === 'keydown' &&
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !inField &&
      !this.vault.loading &&
      !this.batchConfirm &&
      !this.vault.editing &&
      !this.vault.detail &&
      !this.drag?.moved &&
      !document.querySelector('.cdk-overlay-pane context-menu') &&
      this.selectedCardIds.size > 0
    ) {
      event.preventDefault();
      if (!event.repeat) {
        this.zone.run(() => {
          this.closeConfirms();
          this.openBatchConfirm(this.isTrash ? 'deleteForever' : 'trash');
        });
      }
      return;
    }
    if (event.code !== 'Space') {
      return;
    }
    const down = event.type === 'keydown';
    if (down ? inField : !this.spaceDown) {
      return;
    }
    this.spaceDown = down;
    if (!this.drag) {
      this.setCursor(this.spaceDown ? 'grab' : (this.shiftDown ? 'crosshair' : 'grab'));
    }
    event.preventDefault();
  };

  private readonly blurHandler = () => {
    this.endGesture();
    this.spaceDown = false;
    this.shiftDown = false;
    if (!this.drag) {
      this.setCursor('grab');
    }
  };

  private readonly wheelHandler = (event: WheelEvent) => {
    this.finishArrangement();
    this.closeConfirms();
    event.preventDefault();
    this.suspendHover(event.clientX, event.clientY);
    if (event.ctrlKey || event.metaKey) {
      const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
      this.zoomAround(event.clientX, event.clientY, this.k * Math.pow(2, -event.deltaY * unit * (event.ctrlKey ? 10 : 1)));
      return;
    }
    const unit = event.deltaMode === 1 ? WHEEL_LINE_PX : event.deltaMode ? this.surface.clientHeight : 1;
    this.setView(this.x - event.deltaX * unit, this.y - event.deltaY * unit, this.k);
  };

  private readonly gestureStartHandler = (event: Event) => {
    event.preventDefault();
    this.endGesture();
    this.closeConfirms();
    this.gestureZoom = this.k;
    // WebKit keeps dispatching to the original node after its lift leaves the DOM.
    // Listen there for this gesture, since it can no longer bubble to the surface.
    this.gestureTarget = event.target ?? this.surface;
    this.gestureTarget.addEventListener('gesturechange', this.gestureChangeHandler);
    this.gestureTarget.addEventListener('gestureend', this.endGesture);
  };

  private readonly endGesture = () => {
    this.gestureTarget?.removeEventListener('gesturechange', this.gestureChangeHandler);
    this.gestureTarget?.removeEventListener('gestureend', this.endGesture);
    this.gestureTarget = null;
  };

  private readonly gestureChangeHandler = (event: Event) => {
    event.preventDefault();
    const gesture = event as unknown as { scale: number, clientX: number, clientY: number };
    this.suspendHover(gesture.clientX, gesture.clientY);
    this.zoomAround(gesture.clientX, gesture.clientY, this.gestureZoom * gesture.scale);
  };

  private readonly drawFrame = () => {
    this.frame = 0;
    // The raised card is DOM only. Keep the last composited scene intact on hover.
    if (!this.paintPending) {
      this.syncLift();
      return;
    }
    this.paintPending = false;
    const visible = this.ctx;
    if (!visible || !this.viewportWidth || !this.viewportHeight) {
      return;
    }
    if (this.firstSnowFrame && !this.ready) {
      return;
    }
    const ctx = this.viewportContext(visible);
    if (!ctx) {
      return;
    }
    const canvas = ctx.canvas;
    const progress = this.advanceArrangement();
    const scale = this.k * this.dpr;
    const enteringSnow = this.firstSnowFrame && !this.arrangement && this.layout.cards.size > 0;
    if (enteringSnow) {
      const landscape = this.landscape;
      const waitLandscape = Boolean(
        landscape && this.glass && SNOW_CARD.sampleSnow &&
        !landscape.isReadyFor(this.viewportWidth, this.viewportHeight, this.dpr),
      );
      if (waitLandscape && landscape) {
        landscape.onReady = () => this.invalidate();
        landscape.begin(this.viewportWidth, this.viewportHeight, this.k, this.dpr);
      }
      if (this.tileScale !== scale) {
        this.dropTiles();
        this.tileScale = scale;
      }
      if (!this.tiles.size) {
        this.seedSnowTiles(canvas.width, canvas.height);
      }
      // Dense views still build offscreen in bounded batches. Never expose
      // glass for the whole viewport with only a prefix of text tiles ready.
      if (this.prepareTiles(canvas.width, canvas.height).length) {
        this.invalidate('tiles');
        return;
      }
      // Keep foreground cards and snow landscape synchronized on the very first paint
      // so neither naked mountains nor unblurred/shifted pine trees ever flash.
      if (waitLandscape) {
        return;
      }
      this.firstSnowFrame = false;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    this.drawBackground(ctx, canvas.width, canvas.height);
    if (this.landscape && this.glass && SNOW_CARD.sampleSnow && this.snowPending) {
      this.drawSnow(this.landscape, progress);
      this.snowPending = false;
    }
    if (this.arrangement) {
      this.drawArrangement(ctx, scale, progress);
      this.invalidate();
    } else {
      this.drawTiles(ctx, scale, enteringSnow);
      this.drawOverlays(ctx, scale);
    }
    if (ctx !== visible) {
      // Publish the replacement only after drawing it. Changing a visible canvas's bitmap size clears it on WebKit.
      this.ctx = ctx;
      canvas.hidden = false;
      visible.canvas.hidden = true;
      visible.canvas.width = 0;
      visible.canvas.height = 0;
      this.bufferDpr = this.dpr;
    }
    this.syncLift();
  };

  private drawSnow(landscape: SnowLandscapeComponent, progress: number) {
    const {k, x, y, viewportWidth: width, viewportHeight: height} = this;
    const {seam} = this.cardStyle;
    landscape.begin(width, height, k, this.dpr);
    const add = (left: number, top: number, card: CardView) => {
      const px = x + (left + seam) * k, py = y + (top + seam) * k;
      const w = (CARD_WIDTH - 2 * seam) * k, ph = (card.height - 2 * seam) * k;
      if (px < width && py < height && px + w > 0 && py + ph > 0) {
        landscape.add(px, py, w, ph, this.cardTint(card));
      }
    };
    if (this.arrangement) {
      for (const {from, to} of this.arrangement.paths) {
        add(from.left + (to.left - from.left) * progress, from.top + (to.top - from.top) * progress, to.card);
      }
    } else {
      const drag = this.drag?.moved ? this.drag : null;
      const group = drag?.mode === 'group' ? drag.groupOffsets : null;
      const single = drag?.mode === 'card' ? drag.hit : null;
      // The opaque WebGL backdrop must use the same stacking order as the text tiles.
      const visible = this.cardsIn(this.layout, -x / k, -y / k, (width - x) / k, (height - y) / k);
      for (const hit of [...visible].sort(stackOrder)) {
        if (hit !== single && !group?.has(hit) && hit.card.item.id !== this.arrivalId) {
          add(hit.left, hit.top, hit.card);
        }
      }
      if (group && drag) {
        const point = this.toWorld(drag.lastX, drag.lastY);
        for (const hit of [...group.keys()].sort(stackOrder)) {
          const offset = group.get(hit)!;
          add(point.x - offset.x, point.y - offset.y, hit.card);
        }
      }
    }
    landscape.present();
  }

  private drawTiles(ctx: Context, scale: number, prepared: boolean) {
    const canvas = ctx.canvas;
    if (!this.tileScale) {
      this.tileScale = scale;
    }
    const stretch = scale / this.tileScale;
    if (stretch > MAX_TILE_STRETCH || stretch < 1 / MAX_TILE_STRETCH) {
      this.retile();
    }

    const fade = Math.min(1, (performance.now() - this.fadeStart) / FADE_MS);
    ctx.globalAlpha = fade;
    const missing = prepared ? [] : this.prepareTiles(canvas.width, canvas.height);
    if (this.stale && missing.length) {
      ctx.save();
      ctx.beginPath();
      missing.forEach((rect) => ctx.rect(rect[0], rect[1], rect[2], rect[3]));
      ctx.clip();
      this.blit(ctx, this.stale, this.staleScale, canvas.width, canvas.height);
      ctx.restore();
    } else if (this.stale) {
      this.recycle(this.stale);
      this.stale = null;
    }
    this.blit(ctx, this.tiles, this.tileScale, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    if (missing.length || fade < 1) {
      this.invalidate('tiles');
    }
  }

  private advanceArrangement(): number {
    const arrangement = this.arrangement;
    if (!arrangement) {
      return 1;
    }
    const {from, to, started} = arrangement;
    const progress = clamp((performance.now() - started) / ARRANGE_MS, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    this.x = from.x + (to.x - from.x) * eased;
    this.y = from.y + (to.y - from.y) * eased;
    this.k = from.k * Math.pow(to.k / from.k, eased);
    if (progress >= 1) {
      this.arrangement = null;
    }
    this.applyView();
    return eased;
  }

  private drawArrangement(ctx: Context, scale: number, eased: number) {
    ctx.setTransform(scale, 0, 0, scale, this.x * this.dpr, this.y * this.dpr);
    const left = -this.x / this.k;
    const top = -this.y / this.k;
    const right = (ctx.canvas.width / this.dpr - this.x) / this.k;
    const bottom = (ctx.canvas.height / this.dpr - this.y) / this.k;
    for (const path of this.arrangement!.paths) {
      const x = path.from.left + (path.to.left - path.from.left) * eased;
      const y = path.from.top + (path.to.top - path.from.top) * eased;
      const card = path.to.card;
      if (x < right && x + CARD_WIDTH > left && y < bottom && y + card.height > top) {
        this.drawCard(ctx, card, x, y);
      }
    }
  }

  constructor(
    private injector: Injector,
    private theme: ThemeService,
    public vault: VaultService,
    private zone: NgZone,
    private changes: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.searchText = this.vault.search;
  }

  isCardSelected(id: string): boolean {
    return id === this.vault.selectedId || this.selectedCardIds.has(id);
  }

  private setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) {
      return false;
    }
    for (const id of a) {
      if (!b.has(id)) {
        return false;
      }
    }
    return true;
  }

  private applySelectionSet(next: Set<string>, revealPanel: boolean) {
    if (this.setsEqual(this.selectedCardIds, next)) {
      return;
    }
    const wasEmpty = this.selectedCardIds.size === 0;
    this.selectedCardIds = next;
    this.selectedItems = next.size ? this.items.filter(item => next.has(item.id)) : [];
    this.invalidate();
    this.zone.run(() => {
      if (next.size > 0 && revealPanel) {
        this.importPanel.revealSelectionPanel();
      } else if (next.size === 0 && !wasEmpty) {
        this.importPanel.onSelectionCleared();
      }
      this.changes.detectChanges();
    });
  }

  selectAll() {
    if (this.destroyed || this.vault.loading || this.batchConfirm || this.vault.editing || this.vault.detail || !this.items.length) {
      return;
    }
    const next = new Set<string>();
    for (const item of this.items) {
      if (item.id !== this.arrivalId) {
        next.add(item.id);
      }
    }
    if (!next.size) {
      return;
    }
    if (this.setsEqual(this.selectedCardIds, next)) {
      this.zone.run(() => {
        this.importPanel.revealSelectionPanel();
        this.changes.detectChanges();
      });
      return;
    }
    this.applySelectionSet(next, true);
  }

  clearSelection(notifyPanel = true) {
    if (!this.selectedCardIds.size) {
      return;
    }
    this.selectedCardIds = new Set();
    this.selectedItems = [];
    this.invalidate();
    if (notifyPanel) {
      this.importPanel.onSelectionCleared();
    }
  }

  openBatchConfirm(kind: BatchConfirmKind, items = this.selectedItems) {
    if (!items.length || this.batchBusy) {
      return;
    }
    this.batchConfirm = {kind, items: [...items]};
  }

  cancelBatchConfirm() {
    if (!this.batchBusy) {
      this.batchConfirm = null;
    }
  }

  get batchDialogTitle(): string {
    switch (this.batchConfirm?.kind) {
      case 'deleteForever':
        return this.i18n.t('vault.canvas.batch.deleteForeverTitle');
      case 'restore':
        return this.i18n.t('vault.canvas.batch.restoreTitle');
      default:
        return this.i18n.t('vault.canvas.batch.trashTitle');
    }
  }

  get batchPreviewNames(): string {
    const items = this.batchConfirm?.items ?? [];
    const sep = this.i18n.t('vault.listSeparator');
    const sample = items
      .slice(0, 3)
      .map(item => this.i18n.t('vault.canvas.batch.previewItem', {title: item.title}))
      .join(sep);
    return items.length > 3
      ? this.i18n.t('vault.canvas.batch.previewMore', {sample, count: items.length})
      : sample;
  }

  async confirmBatchAction() {
    const pending = this.batchConfirm;
    if (!pending || this.batchBusy) {
      return;
    }
    this.batchBusy = true;
    const ids = pending.items.map(item => item.id);
    try {
      if (pending.kind === 'trash') {
        await this.vault.trashMany(ids);
      } else if (pending.kind === 'restore') {
        await this.vault.restoreMany(ids);
      } else {
        await this.vault.deleteForeverMany(ids);
      }
      this.batchConfirm = null;
      this.clearSelection();
    } finally {
      this.batchBusy = false;
    }
  }

  async batchSetFavorite(favorite: boolean) {
    const ids = this.selectedItems.map(item => item.id);
    if (!ids.length || this.batchBusy) {
      return;
    }
    this.batchBusy = true;
    try {
      await this.vault.setFavoriteMany(ids, favorite);
    } finally {
      this.batchBusy = false;
    }
  }

  get surface(): HTMLDivElement {
    return this.surfaceRef.nativeElement;
  }

  get free(): boolean {
    return this.vault.filter.kind === 'all' && !this.vault.search.trim();
  }

  get title(): string {
    const filter = this.vault.filter;
    return filter.kind === 'tag' ? filter.tag : this.i18n.t(CATEGORY_TITLE_KEYS[filter.kind]);
  }

  get isTrash(): boolean {
    return this.vault.filter.kind === 'trash';
  }

  get emptyText(): string {
    if (this.vault.search.trim()) {
      return this.i18n.t('vault.canvas.emptySearch');
    }
    if (this.isTrash) {
      return this.i18n.t('vault.canvas.emptyTrash');
    }
    return this.i18n.t(this.vault.counts.all ? 'vault.canvas.emptyCategory' : 'vault.canvas.emptyVault');
  }

  cardColors = CARD_COLORS;
  private cardStyle = DEFAULT_CARD_STYLE;
  @ViewChild(SnowLandscapeComponent) private landscape?: SnowLandscapeComponent;
  readonly snowCard = SNOW_CARD;
  readonly tint = loadSnowTint();
  tints: readonly VaultTintSwatch[] = SNOW_TINTS;
  tintOpen = false;

  get landscapeSceneUrl(): string | undefined {
    return this.theme.activeSignal().vaultCanvas.sceneUrl;
  }

  get landscapeTintOpacity(): number {
    const base = 1 - this.tint.transparency / 100;
    const active = this.theme.activeSignal();
    const isDarkGlass = (active.vaultCanvas.glassTone ?? active.scheme) === 'dark';
    return isDarkGlass ? base * 0.52 : base;
  }

  private cardTint(card: CardView) {
    return snowTint(card.tintKey ??= snowTintKey(card.item.id), this.tint.seed, this.tints);
  }

  liftTint(card: CardView) {
    // The raised DOM card has an opaque face. Match the amount of color
    // transmitted by the resting pane, beneath the highlight and text.
    const alpha = this.landscapeTintOpacity * (this.glass?.transmission ?? 0);
    return this.cardTint(card).hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
  }

  saveTint() {
    saveSnowTint(this.tint);
  }

  shuffleTint() {
    this.tint.seed = Math.floor(Math.random() * 0x80000000);
    this.saveTint();
    this.invalidate();
  }

  resetTint() {
    this.tint.transparency = DEFAULT_TINT_TRANSPARENCY;
    this.tint.seed = 0;
    this.saveTint();
    this.invalidate();
  }

  dismissTint(event: PointerEvent) {
    if (!(event.target as Element).closest('.tint-panel, .tint-toggle')) this.tintOpen = false;
  }

  glass?: ReturnType<typeof snowCardGlass>;
  get glassFace() { return this.glass?.face; }
  private snowFace = '';
  get showLandscape() {
    return usesVaultGlassCanvas(this.theme.active);
  }

  private syncGlass() {
    if (!this.showLandscape) this.tintOpen = false;
    this.dotStrip = null;
    this.glass = undefined;
    this.firstSnowFrame = this.showLandscape;
    if (this.firstSnowFrame) {
      const scene = this.injector.get(LiquidGlassScene);
      const active = this.theme.active;
      const tone = active.vaultCanvas.glassTone ?? active.scheme;
      // An explicit glass tone opts into the skin's card palette. Keep the
      // original frosted white recipe for the default light canvas.
      const faceHex = active.vaultCanvas.glassTone || tone === 'dark'
        ? this.snowFace || active.glassSurfaceColor : undefined;
      this.glass = snowCardGlass(scene, CARD_WIDTH, this.cardStyle.seam, tone, faceHex);
    }
    this.dropTiles();
    this.invalidate();
  }

  private canvasColor = '';
  private dotColor = '';
  private themeSubscription?: Subscription;
  private localeSubscription?: Subscription;

  ngAfterViewInit() {
    // Only read CSS when the palette changes, never in the pan/zoom loop.
    this.themeSubscription = this.theme.theme$.subscribe(theme => {
      const style = getComputedStyle(document.documentElement);
      const token = (key: string) => style.getPropertyValue('--rc-vault-' + key).trim();
      const colors = token('cards').split(/\s+/);
      this.cardColors = colors.length === CARD_COLORS.length ? colors : CARD_COLORS;
      this.tints = theme.vaultCanvas.tints?.length ? parseVaultTints(theme.vaultCanvas.tints) : SNOW_TINTS;
      this.snowFace = resolveVaultCardFaceToken(theme, token);
      this.cardStyle = resolveVaultCardStyle(theme, token, DEFAULT_CARD_STYLE);
      for (const lift of this.lifts) lift.title = this.titleOf(lift.card);
      this.canvasColor = style.getPropertyValue('--rc-canvas').trim();
      this.dotColor = style.getPropertyValue('--rc-dot').trim();
      this.syncGlass();
      this.changes.markForCheck();
    });
    let lastLocale = this.i18n.current;
    this.localeSubscription = this.i18n.locale$.subscribe(locale => {
      if (locale === lastLocale) {
        return;
      }
      lastLocale = locale;
      for (const card of this.cards.values()) {
        card.rows = undefined;
      }
      for (const lift of this.lifts) {
        const rebuilt = (lift.card.rows ??= this.buildRows(lift.card.item));
        lift.rows = lift.revealed
          ? rebuilt.map((row, index) => ({...row, shown: lift.rows[index]?.shown ?? row.lines}))
          : rebuilt.map((row) => ({...row, shown: row.lines}));
      }
      this.dropTiles();
      this.invalidate();
      this.changes.markForCheck();
    });
    this.ctx = this.canvasRef.nativeElement.getContext('2d');
    this.measureCtx = document.createElement('canvas').getContext('2d')!;
    this.measureCtx.font = VALUE_FONT;
    this.narrow = this.measureCtx.measureText('0').width || this.narrow;
    this.wide = this.measureCtx.measureText('汉').width || this.wide;
    this.zone.runOutsideAngular(() => {
      const surface = this.surface;
      surface.addEventListener('contextmenu', this.contextMenuHandler, true);
      surface.addEventListener('pointerdown', this.pointerDownHandler);
      surface.addEventListener('pointermove', this.pointerMoveHandler);
      surface.addEventListener('pointerup', this.pointerUpHandler);
      surface.addEventListener('pointercancel', this.pointerUpHandler);
      surface.addEventListener('pointerleave', this.pointerLeaveHandler);
      surface.addEventListener('wheel', this.wheelHandler, {passive: false});
      surface.addEventListener('gesturestart', this.gestureStartHandler);
      this.bindWindowShortcuts();
    });
    this.focusSubscription = this.vault.focusEvent.subscribe((id) => setTimeout(() => this.focusItem(id)));
    if (this.landscape) {
      this.landscape.onReady = () => this.invalidate();
    }
    // Wait one macrotask so Angular finishes detaching the outgoing route from the flex container;
    // reading clientWidth synchronously inside ngAfterViewInit sees a transient squeezed width
    // (e.g. 344px) while both routes coexist, which corrupts the warm snow-landscape cache.
    this.initTimer = window.setTimeout(() => {
      this.initTimer = 0;
      if (this.destroyed) return;
      this.zone.runOutsideAngular(() => {
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.surface);
        this.resizeObserver.observe(this.toolbarRef.nativeElement);
        this.resize();
        this.ready = true;
        this.layoutScope = null;
        this.relayout();
        if (this.firstSnowFrame && this.landscape?.isReadyFor(this.viewportWidth, this.viewportHeight, this.dpr)) {
          cancelAnimationFrame(this.frame);
          this.frame = 0;
          this.drawFrame();
        }
      });
    }, 0);
  }

  ngDoCheck() {
    if (!this.searchTimer && this.searchText !== this.vault.search) {
      this.searchText = this.vault.search;
    }
    if (this.ready && this.vault.visibleItems !== this.items) {
      this.zone.runOutsideAngular(() => this.relayout());
    }
  }

  private bindWindowShortcuts() {
    if (this.keyBound || this.destroyed) {
      return;
    }
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('keyup', this.keyHandler);
    window.addEventListener('blur', this.blurHandler);
    this.keyBound = true;
  }

  private unbindWindowShortcuts() {
    if (!this.keyBound) {
      return;
    }
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('keyup', this.keyHandler);
    window.removeEventListener('blur', this.blurHandler);
    this.keyBound = false;
    this.spaceDown = false;
    this.shiftDown = false;
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.unbindWindowShortcuts();
    this.lifts.forEach((lift) => this.conceal(lift));
    const surface = this.surface;
    surface.removeEventListener('contextmenu', this.contextMenuHandler, true);
    surface.removeEventListener('pointerdown', this.pointerDownHandler);
    surface.removeEventListener('pointermove', this.pointerMoveHandler);
    surface.removeEventListener('pointerup', this.pointerUpHandler);
    surface.removeEventListener('pointercancel', this.pointerUpHandler);
    surface.removeEventListener('pointerleave', this.pointerLeaveHandler);
    surface.removeEventListener('wheel', this.wheelHandler);
    surface.removeEventListener('gesturestart', this.gestureStartHandler);
    this.endGesture();
    this.resizeObserver?.disconnect();
    this.focusSubscription?.unsubscribe();
    this.themeSubscription?.unsubscribe();
    this.localeSubscription?.unsubscribe();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.glideFrame);
    clearTimeout(this.initTimer);
    clearTimeout(this.pulseTimer);
    clearTimeout(this.zoomTimer);
    clearTimeout(this.resizeTimer);
    clearTimeout(this.hoverTimer);
    clearTimeout(this.searchTimer);
    this.ctx = null;
  }

  focusSearch() {
    if (this.destroyed || this.batchConfirm || this.vault.editing || this.vault.detail) {
      return;
    }
    this.spaceDown = false;
    this.shiftDown = false;
    if (!this.drag) {
      this.setCursor('grab');
    }
    this.closeConfirms();
    const input = this.searchRef.nativeElement;
    input.focus({preventScroll: true});
    if (input.value) {
      input.select();
    }
  }

  onSearch(value: string) {
    this.searchText = value;
    clearTimeout(this.searchTimer);
    this.searchTimer = null;
    if (this.vault.items.length <= DEBOUNCE_ABOVE_ITEMS) {
      this.vault.setSearch(value);
      return;
    }
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      this.vault.setSearch(value);
    }, SEARCH_DEBOUNCE_MS);
  }

  clearSearch(focusInput = true) {
    clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.searchText = '';
    if (this.vault.search) {
      this.vault.setSearch('');
    }
    if (focusInput) {
      this.searchRef.nativeElement.focus({preventScroll: true});
    }
  }

  onSearchEscape(event: Event) {
    event.stopPropagation();
    if (this.searchText || this.vault.search) {
      this.clearSearch(true);
    } else {
      this.searchRef.nativeElement.blur();
    }
  }

  zoomBy(factor: number) {
    const rect = this.surface.getBoundingClientRect();
    this.glide(() => this.zoomAround(rect.left + rect.width / 2, rect.top + rect.height / 2, this.k * factor));
  }

  resetZoom() {
    const rect = this.surface.getBoundingClientRect();
    this.glide(() => this.zoomAround(rect.left + rect.width / 2, rect.top + rect.height / 2, 1));
  }

  private get visibleWidth() {
    const surface = this.surface.getBoundingClientRect();
    return this.importPanel.open ? Math.max(1, this.importPanel.left - surface.left - 16) : surface.width;
  }

  private fittedView(minZoom: number): VaultViewport {
    const width = this.visibleWidth;
    const height = this.surface.clientHeight;
    const layout = this.layout;
    if (!layout.cards.size) {
      return {x: width / 2, y: height / 2, k: 1};
    }
    const boxWidth = layout.right - layout.left;
    const boxHeight = layout.bottom - layout.top;
    const k = clamp(Math.min((width - FIT_PADDING * 2) / boxWidth, (height - TOOLBAR_SPACE - FIT_PADDING * 2) / boxHeight, 1), minZoom, 1);
    return {
      x: width / 2 - (layout.left + layout.right) / 2 * k,
      y: (height + TOOLBAR_SPACE) / 2 - (layout.top + layout.bottom) / 2 * k,
      k,
    };
  }

  fitView(animate = true, minZoom = MIN_ZOOM) {
    this.finishArrangement();
    const {x, y, k} = this.fittedView(minZoom);
    const apply = () => this.setView(x, y, k);
    animate ? this.glide(apply) : apply();
  }

  create() {
    const rect = this.surface.getBoundingClientRect();
    const point = this.toWorld(rect.left + this.visibleWidth / 2, rect.top + rect.height / 2);
    this.vault.startCreate(this.free ? point : null);
  }

  arrange() {
    if (!this.ready || this.drag || this.arrivalId || this.arrangement || !this.layout.cards.size) {
      return;
    }
    const previous = this.layout;
    const from = {x: this.x, y: this.y, k: this.k};
    this.layout = this.buildCompact();
    if (this.free) {
      this.freeCache = {key: this.vault.items, layout: this.layout};
      this.vault.saveLayout([...this.layout.cards.values()].map(hit => this.layoutEntry(hit)), []);
    }
    cancelAnimationFrame(this.glideFrame);
    this.dropTiles();
    this.hover = null;
    this.fadeStart = 0;
    const to = this.fittedView(INITIAL_MIN_ZOOM);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.setView(to.x, to.y, to.k);
      return;
    }

    // Animate cards entering or leaving the viewport while keeping offscreen cards out of the frame loop.
    const width = this.surface.clientWidth;
    const height = this.surface.clientHeight;
    const ids = new Set<string>();
    for (const [layout, view] of [[previous, from], [this.layout, to]] as const) {
      this.cardsIn(layout, -view.x / view.k, -view.y / view.k,
        (width - view.x) / view.k, (height - view.y) / view.k)
        .forEach(hit => ids.add(hit.card.item.id));
    }
    const paths = [...ids].map(id => ({from: previous.cards.get(id)!, to: this.layout.cards.get(id)!}));
    paths.sort((a, b) => stackOrder(a.from, b.from));
    this.zone.runOutsideAngular(() => {
      this.arrangement = {started: performance.now(), from, to, paths};
      this.invalidate();
    });
  }

  private finishArrangement() {
    const arrangement = this.arrangement;
    if (arrangement) {
      this.arrangement = null;
      this.setView(arrangement.to.x, arrangement.to.y, arrangement.to.k);
    }
  }

  private toWorld(clientX: number, clientY: number): { x: number, y: number } {
    const rect = this.surface.getBoundingClientRect();
    return {x: (clientX - rect.left - this.x) / this.k, y: (clientY - rect.top - this.y) / this.k};
  }

  toggleReveal(lift: LiftView) {
    if (lift.revealed) {
      this.conceal(lift);
      return;
    }
    const rows = lift.rows.filter((row) => row.source?.secret);
    Promise.all(rows.map((row) => VaultApi.reveal(lift.item.id, row.source!.field))).then((values) => {
      if (lift.leaving) {
        return;
      }
      rows.forEach((row, index) => {
        const lines: string[] = [];
        this.wrap(values[index], REVEAL_LINES, lines);
        row.shown = lines;
      });
      lift.revealed = true;
      clearTimeout(lift.timer);
      lift.timer = setTimeout(() => this.zone.run(() => this.conceal(lift)), REVEAL_MS);
    }, (err) => this.vault.fail(err));
  }

  copyRow(lift: LiftView, row: LiftRow) {
    this.vault.copy(lift.item.id, row.source!.field, row.source!.copy);
  }

  openRow(row: LiftRow) {
    this.vault.openUrl(row.source!.url!);
  }

  pin(open: boolean) {
    this.pinned = open;
    if (!open) {
      const pointer = this.pointer;
      const inside = pointer && (document.elementFromPoint(pointer.x, pointer.y)?.closest('.lift') ?? null);
      if (!inside) {
        this.setHover(pointer ? this.hitAt(pointer.x, pointer.y) : null);
      }
    }
  }

  private suspendHover(clientX: number, clientY: number) {
    this.pointer = {x: clientX, y: clientY};
    this.setHover(null);
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => {
      const pointer = this.pointer;
      if (pointer && !this.drag) {
        this.setHover(this.hitAt(pointer.x, pointer.y));
      }
    }, HOVER_RESUME_MS);
  }

  private closeConfirms() {
    if (this.pinned) {
      this.zone.run(() => this.confirms.forEach((confirm) => confirm.close()));
    }
  }

  private inLift(event: Event): boolean {
    return !!(event.target as Element).closest?.('.lift:not(.leaving)');
  }

  private pressed(event: MouseEvent): Hit | null {
    const hit = this.hitAt(event.clientX, event.clientY);
    const lifted = this.hover;
    if (lifted && this.inLift(event) && (!hit || stackOrder(hit, lifted) <= 0)) {
      return lifted;
    }
    return hit;
  }

  private isLogo(event: PointerEvent, hit: Hit): boolean {
    if (hit === this.hover && this.inLift(event)) {
      return !!(event.target as Element).closest('.avatar');
    }
    const point = this.toWorld(event.clientX, event.clientY);
    const {badgeSize} = this.cardStyle;
    const x = point.x - hit.left - AVATAR_CENTER_X + badgeSize / 2;
    const y = point.y - hit.top - this.headerCenter(hit.card) + badgeSize / 2;
    return x >= 0 && x < badgeSize && y >= 0 && y < badgeSize;
  }

  private headerCenter(card: CardView): number {
    return card.height === HEADER_HEIGHT ? HEADER_HEIGHT / 2 : this.cardStyle.headCenter;
  }

  private titleOf(card: CardView): string {
    // Cache each typeface lazily, without scanning the vault on a theme switch.
    const key = this.cardStyle === DEFAULT_CARD_STYLE ? 'title' : 'snowTitle';
    if (card[key] === undefined) {
      this.measureCtx.font = this.cardStyle.titleFont;
      card[key] = this.fit(this.measureCtx, card.item.title, 14, CARD_WIDTH - TITLE_X - PAD_X - (card.item.favorite ? 18 : 0));
    }
    return card[key]!;
  }

  private conceal(lift: LiftView) {
    clearTimeout(lift.timer);
    lift.revealed = false;
    lift.rows.forEach((row) => row.shown = row.lines);
  }

  private syncLift() {
    if ((this.drag?.moved && (this.drag.mode === 'card' || this.drag.mode === 'group' || this.drag.mode === 'marquee')) || this.arrangement) {
      if (this.lifts.length) {
        this.zone.run(() => {
          this.lifts.forEach(lift => this.conceal(lift));
          this.lifts = [];
        });
      }
      return;
    }
    const hovered = this.drag?.moved ? null : this.hover;
    const hit = hovered && !this.hasCardAbove(hovered) ? hovered : null;
    const current = this.lifts.find((lift) => !lift.leaving) ?? null;
    if (hit?.card === current?.card && (!hit || (hit.top === current!.top && hit.left === current!.left))) {
      return;
    }
    this.zone.run(() => {
      if (current) {
        current.leaving = true;
        this.conceal(current);
        setTimeout(() => this.zone.run(() => this.lifts = this.lifts.filter((lift) => lift !== current)), LIFT_OUT_MS);
      }
      const next = this.lifts.filter((lift) => lift.leaving);
      if (hit) {
        const rows = (hit.card.rows ??= this.buildRows(hit.card.item)).map((row) => ({...row, shown: row.lines}));
        next.push({
          key: ++this.liftSerial,
          card: hit.card,
          item: hit.card.item,
          title: this.titleOf(hit.card),
          left: hit.left,
          top: hit.top,
          height: hit.card.height,
          rows,
          secrets: rows.some((row) => row.source?.secret),
          revealed: false,
          leaving: false,
        });
      }
      this.lifts = next;
    });
  }

  private hitAt(clientX: number, clientY: number): Hit | null {
    if (this.arrangement) {
      return null;
    }
    const {x, y} = this.toWorld(clientX, clientY);
    const key = `${Math.floor(x / INDEX_CELL)}:${Math.floor(y / INDEX_CELL)}`;
    let topmost: Hit | null = null;
    for (const hit of this.layout.cells.get(key) ?? []) {
      if (hit.card.item.id !== this.arrivalId && (!topmost || stackOrder(hit, topmost) > 0) &&
          x >= hit.left && x < hit.left + CARD_WIDTH && y >= hit.top && y < hit.top + hit.card.height) {
        topmost = hit;
      }
    }
    return topmost;
  }

  private dragPosition(drag: DragState, clientX: number, clientY: number): VaultPoint {
    const point = this.toWorld(clientX, clientY);
    return {x: point.x - drag.grab.x, y: point.y - drag.grab.y};
  }

  private locate(id: string): Hit | null {
    return this.layout.cards.get(id) ?? null;
  }

  private setHover(hit: Hit | null) {
    if (this.pinned) {
      return;
    }
    this.setCursor(this.shiftDown && !this.spaceDown ? 'crosshair' : 'grab');
    if (hit?.card !== this.hover?.card) {
      this.hover = hit;
      this.invalidate('lift');
    }
  }

  private setCursor(cursor: string) {
    if (cursor !== this.cursor) {
      this.cursor = cursor;
      this.surface.style.cursor = cursor;
    }
  }

  private layoutEntry(hit: Hit): LayoutEntry {
    return {id: hit.card.item.id, position: {x: hit.left, y: hit.top, z: hit.z}};
  }

  private raiseCard(hit: Hit) {
    if (hit.z === this.layout.highest && !this.hasCardAbove(hit)) {
      return;
    }
    hit.z = ++this.layout.highest;
    if (this.free) {
      this.vault.saveLayout([this.layoutEntry(hit)], []);
    }
    this.invalidateCardTiles(hit);
    this.invalidate();
  }

  private moveCard(hit: Hit, point: VaultPoint) {
    const layout = this.layout;
    this.invalidateCardTiles(hit);
    this.indexCard(layout, hit, false);
    hit.left = clamp(point.x, -MAX_COORDINATE, MAX_COORDINATE);
    hit.top = clamp(point.y, -MAX_COORDINATE, MAX_COORDINATE);
    hit.z = ++layout.highest;
    this.indexCard(layout, hit, true);
    this.measureLayout(layout);
    if (this.free) {
      this.vault.saveLayout([this.layoutEntry(hit)], []);
    }
    this.invalidateCardTiles(hit);
    this.invalidate();
  }

  private invalidateGroupTiles(hits: Iterable<Hit>) {
    let count = 0;
    for (const hit of hits) {
      if (++count > 300) {
        this.dropTiles();
        return;
      }
      this.invalidateCardTiles(hit);
    }
  }

  private moveGroup(offsets: Map<Hit, VaultPoint>, pointer: VaultPoint) {
    const layout = this.layout;
    const ordered = [...offsets.keys()].filter(hit => this.locate(hit.card.item.id) === hit).sort(stackOrder);
    if (!ordered.length) {
      return;
    }
    this.invalidateGroupTiles(ordered);
    for (const hit of ordered) {
      const grab = offsets.get(hit)!;
      this.indexCard(layout, hit, false);
      hit.left = clamp(pointer.x - grab.x, -MAX_COORDINATE, MAX_COORDINATE);
      hit.top = clamp(pointer.y - grab.y, -MAX_COORDINATE, MAX_COORDINATE);
      hit.z = ++layout.highest;
      this.indexCard(layout, hit, true);
    }
    this.measureLayout(layout);
    if (this.free) {
      this.vault.saveLayout(ordered.map(hit => this.layoutEntry(hit)), []);
    }
    this.invalidateGroupTiles(ordered);
    this.invalidate();
  }

  private focusItem(id: string) {
    this.finishArrangement();
    if (this.vault.visibleItems !== this.items) {
      this.relayout();
    }
    const hit = this.locate(id);
    if (!hit) {
      return;
    }
    const width = this.visibleWidth;
    const zoom = clamp(Math.min(this.k < INITIAL_MIN_ZOOM ? 1 : this.k, (width - 24) / CARD_WIDTH), MIN_ZOOM, MAX_ZOOM);
    const height = this.surface.clientHeight;
    this.glide(() => this.setView(width / 2 - (hit.left + CARD_WIDTH / 2) * zoom, height / 2 - (hit.top + hit.card.height / 2) * zoom, zoom));
    this.pulse(id);
  }

  private pulse(id: string) {
    this.pulseId = id;
    clearTimeout(this.pulseTimer);
    this.pulseTimer = setTimeout(() => {
      this.pulseId = null;
      this.invalidate();
    }, 1400);
  }

  beginArrival(id: string, animated: boolean) {
    if (!this.free) {
      this.vault.setSearch('');
      this.vault.setFilter({kind: 'all'});
    }
    this.relayout();
    const hit = this.locate(id);
    if (!hit) {
      return null;
    }
    cancelAnimationFrame(this.glideFrame);
    const surface = this.surface.getBoundingClientRect();
    const width = this.visibleWidth;
    const box = () => new DOMRect(
      surface.left + this.x + hit.left * this.k,
      surface.top + this.y + hit.top * this.k,
      CARD_WIDTH * this.k,
      hit.card.height * this.k,
    );
    let rect = box();
    if (rect.left < surface.left + 12 || rect.right > surface.left + width - 12 ||
        rect.top < surface.top + TOOLBAR_SPACE || rect.bottom > surface.bottom - 50) {
      const zoom = clamp(Math.min(this.k, (width - 32) / CARD_WIDTH,
        (surface.height - TOOLBAR_SPACE - 54) / hit.card.height), MIN_ZOOM, MAX_ZOOM);
      this.setView(width / 2 - (hit.left + CARD_WIDTH / 2) * zoom,
        (surface.height + TOOLBAR_SPACE - 50) / 2 - (hit.top + hit.card.height / 2) * zoom, zoom);
      rect = box();
    }
    if (!animated) {
      return null;
    }
    const art = document.createElement('canvas');
    const scale = this.k * this.dpr;
    art.width = Math.ceil(rect.width * this.dpr);
    art.height = Math.ceil(rect.height * this.dpr);
    const context = art.getContext('2d');
    if (!context) {
      return null;
    }
    context.scale(scale, scale);
    this.drawCard(context, hit.card, 0, 0, true);
    this.arrivalId = id;
    this.invalidateCardTiles(hit);
    this.invalidate();
    return {rect, art};
  }

  finishArrival(id: string, highlight: boolean) {
    if (this.arrivalId === id) {
      this.arrivalId = null;
      const hit = this.locate(id);
      if (hit) {
        this.invalidateCardTiles(hit);
      }
    }
    if (highlight) {
      this.pulse(id);
    }
    this.invalidate();
  }

  private buildMenu(item: ItemSummary | null, point: VaultPoint): MenuDataItem[] {
    if (!item) {
      return [
        {label: this.i18n.t('vault.dialog.createItem'), iconName: 'plus', action: 'ADD', handle: () => this.vault.startCreate(this.free ? point : null)},
        {label: this.i18n.t('vault.canvas.autoArrange'), iconName: 'layout', divider: true, action: 'ARRANGE', handle: () => this.arrange()},
        {label: this.i18n.t('vault.canvas.fitView'), iconName: 'edit-tool-max-screen', action: 'FIT', handle: () => this.fitView()},
        {label: this.i18n.t('vault.canvas.zoomReset'), iconName: 'search-content', action: 'RESET_ZOOM', handle: () => this.resetZoom()},
      ];
    }
    if (item.deleted_at !== null) {
      return [
        {label: this.i18n.t('vault.action.viewDetail'), iconName: 'preview', action: 'OPEN', handle: () => this.vault.select(item.id)},
        {label: this.i18n.t('vault.action.restore'), iconName: 'reload', action: 'RESTORE', handle: () => this.vault.restore(item.id)},
        {label: this.i18n.t('vault.action.deleteForever'), iconName: 'delete', divider: true, action: 'DELETE_FOREVER', danger: true, handle: () => this.zone.run(() => this.openBatchConfirm('deleteForever', [item]))},
      ];
    }
    return [
      {label: this.i18n.t('vault.action.viewDetail'), iconName: 'preview', action: 'OPEN', handle: () => this.vault.select(item.id)},
      {label: this.i18n.t('common.edit'), iconName: 'edit-1', action: 'EDIT', handle: () => this.vault.startEdit(item.id)},
      {label: this.i18n.t('vault.action.copyUsername'), iconName: 'copy', divider: true, action: 'COPY_USERNAME', disabled: !item.username, handle: () => this.vault.copy(item.id, 'username', this.i18n.t('vault.field.username'))},
      {label: this.i18n.t('vault.action.copyPassword'), iconName: 'copy', action: 'COPY_PASSWORD', disabled: !item.has_password, handle: () => this.vault.copy(item.id, 'password', this.i18n.t('vault.field.password'))},
      {label: this.i18n.t('vault.action.copyTotp'), iconName: 'copy', action: 'COPY_TOTP', disabled: !item.has_totp, handle: () => this.vault.copy(item.id, 'totp', this.i18n.t('vault.field.code'))},
      {label: this.i18n.t(item.favorite ? 'vault.action.unfavorite' : 'vault.action.favorite'), iconName: 'star', divider: true, action: 'FAVORITE', handle: () => this.vault.setFavorite(item.id, !item.favorite)},
      {label: this.i18n.t('common.delete'), iconName: 'delete', divider: true, action: 'DELETE', danger: true, handle: () => this.vault.trash(item.id)},
    ];
  }

  private buildMultiMenu(): MenuDataItem[] {
    const items = this.selectedItems;
    const count = items.length;
    if (this.isTrash) {
      return [
        {label: this.i18n.t('vault.canvas.menu.batchRestore', {count}), iconName: 'reload', action: 'BATCH_RESTORE', handle: () => this.zone.run(() => this.openBatchConfirm('restore'))},
        {label: this.i18n.t('vault.canvas.menu.batchDeleteForever', {count}), iconName: 'delete', action: 'BATCH_DELETE_FOREVER', danger: true, handle: () => this.zone.run(() => this.openBatchConfirm('deleteForever'))},
        {label: this.i18n.t('vault.action.cancelSelection'), iconName: 'close', divider: true, action: 'CLEAR_SELECTION', handle: () => this.zone.run(() => this.clearSelection())},
      ];
    }
    const allFav = count > 0 && items.every(entry => entry.favorite);
    return [
      {label: this.i18n.t(allFav ? 'vault.canvas.menu.batchUnfavorite' : 'vault.canvas.menu.batchFavorite', {count}), iconName: 'star', action: 'BATCH_FAVORITE', handle: () => this.zone.run(() => this.batchSetFavorite(!allFav))},
      {label: this.i18n.t('vault.canvas.menu.batchTrash', {count}), iconName: 'delete', action: 'BATCH_DELETE', danger: true, handle: () => this.zone.run(() => this.openBatchConfirm('trash'))},
      {label: this.i18n.t('vault.action.cancelSelection'), iconName: 'close', divider: true, action: 'CLEAR_SELECTION', handle: () => this.zone.run(() => this.clearSelection())},
    ];
  }

  private relayout() {
    this.finishArrangement();
    const filter = this.vault.filter;
    const categoryKey = `${filter.kind}\n${filter.kind === 'tag' ? filter.tag : ''}`;
    const scope = `${categoryKey}\n${this.vault.search}`;
    const firstContent = !this.layout.cards.size && this.vault.visibleItems.length > 0 && !this.vault.canvasView;
    const entering = this.layoutScope === null || firstContent;
    const regrouped = scope !== this.layoutScope || firstContent;
    const categoryChanged = this.selectionCategory !== null && categoryKey !== this.selectionCategory;
    this.selectionCategory = categoryKey;
    this.items = this.vault.visibleItems;
    this.layoutScope = scope;
    this.ensureCards();

    const hadSelection = this.selectedCardIds.size > 0;
    if (categoryChanged) {
      this.selectedCardIds = new Set();
      this.selectedItems = [];
      this.batchConfirm = null;
    } else if (this.selectedCardIds.size) {
      const visibleSet = new Set(this.items.map(item => item.id));
      const kept = new Set<string>();
      for (const id of this.selectedCardIds) {
        if (visibleSet.has(id)) {
          kept.add(id);
        }
      }
      this.selectedCardIds = kept;
      this.selectedItems = kept.size ? this.items.filter(item => kept.has(item.id)) : [];
    }
    if (hadSelection && !this.selectedCardIds.size) {
      queueMicrotask(() => this.zone.run(() => this.importPanel.onSelectionCleared()));
    }

    const cache = this.free ? this.freeCache : null;
    if (cache && cache.key === this.vault.items) {
      this.layout = cache.layout;
    } else if (this.free) {
      this.layout = this.buildFree();
      this.freeCache = {key: this.vault.items, layout: this.layout};
    } else {
      this.layout = this.buildCompact();
    }
    this.dropTiles();
    this.hover = null;

    if (regrouped) {
      const saved = this.free ? this.vault.canvasView : null;
      if (saved) {
        this.setView(saved.x, saved.y, saved.k);
      } else {
        this.fitView(false, INITIAL_MIN_ZOOM);
      }
      // Restoring the snow canvas should not replay the 180ms filter fade.
      this.fadeStart = entering && this.glass ? -FADE_MS : performance.now();
    } else {
      this.applyView();
    }
    this.invalidate();
    if (!environment.production && !this.benchChecked && this.items.length) {
      this.probeBench();
    }
  }

  private ensureCards() {
    if (this.cardsKey === this.vault.items) {
      return;
    }
    this.cardsKey = this.vault.items;
    this.cards = new Map(this.vault.items.map((item) => [item.id, {
      item,
      palette: paletteIndex(item.title),
      initial: avatarInitial(item.title),
      height: this.measure(item),
    }]));
  }

  private eachRow(item: ItemSummary, visit: (label: string, value: string, maxLines: number, dim: boolean, source?: RowSource) => void) {
    const urlLabel = this.i18n.t('vault.field.url');
    for (let index = 0; index < item.urls.length && index < MAX_URLS; index++) {
      const url = item.urls[index];
      visit(index ? '' : urlLabel, url, URL_LINES, false, {
        field: `url:${index}`,
        copy: urlLabel,
        secret: false,
        url,
        confirm: this.i18n.t('vault.canvas.openUrlConfirm', {host: hostOf(url)}),
      });
    }
    if (item.username) {
      const userLabel = this.i18n.t('vault.field.username');
      visit(userLabel, item.username, VALUE_LINES, false, {field: 'username', copy: userLabel, secret: false});
    }
    if (item.has_password) {
      const pwLabel = this.i18n.t('vault.field.password');
      visit(pwLabel, MASK, 1, false, {field: 'password', copy: pwLabel, secret: true});
    }
    if (item.has_totp) {
      const codeLabel = this.i18n.t('vault.field.code');
      visit(codeLabel, '••• •••', 1, false, {field: 'totp', copy: codeLabel, secret: true});
    }
    const fieldFallback = this.i18n.t('vault.field.field');
    for (let index = 0; index < item.fields.length && index < MAX_FIELDS; index++) {
      const field = item.fields[index];
      const fieldLabel = field.label || fieldFallback;
      visit(fieldLabel, field.hidden ? MASK : field.value ?? '', VALUE_LINES, false, {field: `field:${index}`, copy: fieldLabel, secret: field.hidden});
    }
    const more = Math.max(0, item.urls.length - MAX_URLS) + Math.max(0, item.fields.length - MAX_FIELDS);
    if (more) {
      visit('', this.i18n.t('vault.canvas.moreFields', {count: more}), 1, true);
    }
  }

  private wrap(text: string, maxLines: number, out?: string[]): number {
    let lines = 1;
    let start = 0;
    let width = 0;
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index);
      if (code >= 0xDC00 && code <= 0xDFFF) {
        continue;
      }
      const advance = code < 0x2E80 ? this.narrow : this.wide;
      if (width + advance > VALUE_WIDTH && index > start) {
        if (lines === maxLines) {
          out?.push(text.slice(start, Math.max(start, index - 1)) + '…');
          return lines;
        }
        out?.push(text.slice(start, index));
        lines++;
        start = index;
        width = 0;
      }
      width += advance;
    }
    out?.push(text.slice(start));
    return lines;
  }

  private measure(item: ItemSummary): number {
    let height = 0;
    this.eachRow(item, (label, value, maxLines) => height += this.wrap(value, maxLines) * LINE_HEIGHT + ROW_GAP);
    return height ? HEADER_HEIGHT + height - ROW_GAP + PAD_BOTTOM : HEADER_HEIGHT;
  }

  private buildRows(item: ItemSummary): CardRow[] {
    const rows: CardRow[] = [];
    this.measureCtx.font = LABEL_FONT;
    this.eachRow(item, (label, value, maxLines, dim, source) => {
      const lines: string[] = [];
      this.wrap(value, maxLines, lines);
      rows.push({label: label && this.fit(this.measureCtx, label, 10, LABEL_WIDTH), lines, dim, source});
    });
    return rows;
  }

  private columnsFor(cards: CardView[]): number {
    let total = 0;
    for (const card of cards) {
      total += card.height;
    }
    return clamp(Math.ceil(Math.sqrt(LAYOUT_ASPECT * total / CARD_WIDTH)), 1, Math.max(1, cards.length));
  }

  private cellKeys(left: number, top: number, right: number, bottom: number, visit: (key: string) => void) {
    for (let row = Math.floor(top / INDEX_CELL); row < Math.ceil(bottom / INDEX_CELL); row++) {
      for (let col = Math.floor(left / INDEX_CELL); col < Math.ceil(right / INDEX_CELL); col++) {
        visit(`${col}:${row}`);
      }
    }
  }

  private indexCard(layout: Layout, hit: Hit, add: boolean) {
    this.cellKeys(hit.left, hit.top, hit.left + CARD_WIDTH, hit.top + hit.card.height, key => {
      const cell = layout.cells.get(key);
      if (add) {
        if (cell) {
          cell.add(hit);
        } else {
          layout.cells.set(key, new Set([hit]));
        }
      } else if (cell) {
        cell.delete(hit);
        if (!cell.size) {
          layout.cells.delete(key);
        }
      }
    });
  }

  private cardsIn(layout: Layout, left: number, top: number, right: number, bottom: number): Set<Hit> {
    const cards = new Set<Hit>();
    this.cellKeys(left, top, right, bottom, key => {
      for (const hit of layout.cells.get(key) ?? []) {
        if (hit.left < right && hit.left + CARD_WIDTH > left && hit.top < bottom && hit.top + hit.card.height > top) {
          cards.add(hit);
        }
      }
    });
    return cards;
  }

  private hasCardAbove(hit: Hit): boolean {
    const candidates = this.cardsIn(this.layout, hit.left, hit.top, hit.left + CARD_WIDTH, hit.top + hit.card.height);
    for (const candidate of candidates) {
      if (candidate.card.item.id !== this.arrivalId && stackOrder(candidate, hit) > 0) {
        return true;
      }
    }
    return false;
  }

  private place(layout: Layout, card: CardView, left: number, top: number, z = layout.highest + 1) {
    const hit = {card, left, top, z};
    layout.cards.set(card.item.id, hit);
    layout.highest = Math.max(z, layout.highest);
    this.indexCard(layout, hit, true);
    return hit;
  }

  private pack(layout: Layout, cards: CardView[], count: number) {
    const heights = new Float64Array(count);
    for (const hit of layout.cards.values()) {
      const first = Math.max(0, Math.floor(hit.left / CARD_WIDTH));
      const end = Math.min(count, Math.ceil((hit.left + CARD_WIDTH) / CARD_WIDTH));
      for (let col = first; col < end; col++) {
        heights[col] = Math.max(heights[col], hit.top + hit.card.height);
      }
    }
    for (const card of cards) {
      let best = 0;
      for (let col = 1; col < count; col++) {
        if (heights[col] < heights[best]) {
          best = col;
        }
      }
      this.place(layout, card, best * CARD_WIDTH, heights[best]);
      heights[best] += card.height;
    }
  }

  private measureLayout(layout: Layout): Layout {
    if (!layout.cards.size) {
      return layout;
    }
    layout.left = Infinity;
    layout.top = Infinity;
    layout.right = -Infinity;
    layout.bottom = -Infinity;
    for (const hit of layout.cards.values()) {
      layout.left = Math.min(layout.left, hit.left);
      layout.top = Math.min(layout.top, hit.top);
      layout.right = Math.max(layout.right, hit.left + CARD_WIDTH);
      layout.bottom = Math.max(layout.bottom, hit.top + hit.card.height);
    }
    return layout;
  }

  private buildCompact(): Layout {
    const cards = this.items.map(item => this.cards.get(item.id)!);
    const layout = emptyLayout();
    this.pack(layout, cards, this.columnsFor(cards));
    return this.measureLayout(layout);
  }

  private buildFree(): Layout {
    const stored = this.vault.layout;
    const layout = emptyLayout();
    const cards = this.items.map(item => this.cards.get(item.id)!);
    const legacy: {card: CardView, col: number, row: number}[] = [];
    const pending: CardView[] = [];
    for (const card of cards) {
      const entry = stored.get(card.item.id);
      if (entry?.position) {
        const {x, y, z} = entry.position;
        this.place(layout, card, x, y, z);
      } else if (entry) {
        legacy.push({card, col: entry.col ?? 0, row: entry.row ?? 0});
      } else {
        pending.push(card);
      }
    }

    // Reconstruct legacy column positions before persisting absolute coordinates.
    legacy.sort((a, b) => a.col - b.col || a.row - b.row);
    let col: number | undefined;
    let top = 0;
    for (const entry of legacy) {
      if (entry.col !== col) {
        col = entry.col;
        top = 0;
      }
      this.place(layout, entry.card, entry.col * CARD_WIDTH, top);
      top += entry.card.height;
    }

    const hint = this.vault.placeHint;
    this.vault.placeHint = null;
    const hinted = hint ? pending.findIndex(card => card.item.id === hint.id) : -1;
    if (hint && hinted >= 0) {
      this.place(layout, pending.splice(hinted, 1)[0],
        clamp(hint.point.x, -MAX_COORDINATE, MAX_COORDINATE), clamp(hint.point.y, -MAX_COORDINATE, MAX_COORDINATE));
    }
    if (pending.length) {
      this.pack(layout, pending, this.columnsFor(cards));
    }

    const entries = [...layout.cards.values()].filter(hit => !stored.get(hit.card.item.id)?.position).map(hit => this.layoutEntry(hit));
    const known = new Set(this.vault.items.map(item => item.id));
    const removed = [...stored.keys()].filter(id => !known.has(id));
    if (entries.length || removed.length) {
      this.vault.saveLayout(entries, removed);
    }
    return this.measureLayout(layout);
  }

  private glide(action: () => void) {
    const from = {x: this.x, y: this.y, k: this.k};
    action();
    const to = {x: this.x, y: this.y, k: this.k};
    const started = performance.now();
    cancelAnimationFrame(this.glideFrame);
    const step = (now: number) => {
      const progress = clamp((now - started) / GLIDE_MS, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.setView(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased, from.k * Math.pow(to.k / from.k, eased));
      if (progress < 1) {
        this.glideFrame = requestAnimationFrame(step);
      }
    };
    step(started);
    this.glideFrame = requestAnimationFrame(step);
  }

  private zoomAround(clientX: number, clientY: number, zoom: number) {
    this.finishArrangement();
    const rect = this.surface.getBoundingClientRect();
    const pointX = clientX - rect.left;
    const pointY = clientY - rect.top;
    const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    this.setView(pointX - (pointX - this.x) * next / this.k, pointY - (pointY - this.y) * next / this.k, next);
  }

  private setView(x: number, y: number, k: number) {
    if (k !== this.k) {
      clearTimeout(this.zoomTimer);
      this.zoomTimer = setTimeout(() => this.retile(), SETTLE_MS);
    }
    this.x = x;
    this.y = y;
    this.k = k;
    this.applyView();
    this.invalidate();
  }

  private applyView() {
    const layout = this.layout;
    const hasContent = layout.cards.size > 0;
    if (hasContent && !this.arrangement) {
      const width = this.surface.clientWidth;
      const height = this.surface.clientHeight;
      this.x = clamp(this.x, KEEP_VISIBLE - layout.right * this.k, width - KEEP_VISIBLE - layout.left * this.k);
      this.y = clamp(this.y, KEEP_VISIBLE - layout.bottom * this.k, height - KEEP_VISIBLE - layout.top * this.k);
    }
    const viewport = this.viewportRef.nativeElement.style;
    viewport.left = `${Math.round(this.x * this.dpr) / this.dpr}px`;
    viewport.top = `${Math.round(this.y * this.dpr) / this.dpr}px`;
    viewport.setProperty('--vu', `${this.k}px`);
    const label = `${Math.round(this.k * 100)}%`;
    if (label !== this.zoomLabel) {
      this.zoomLabel = label;
      this.zoomRef.nativeElement.textContent = label;
    }
    if (this.free && hasContent) {
      this.vault.canvasView = {x: this.x, y: this.y, k: this.k};
    }
  }

  private resize() {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, this.surface.clientWidth);
    const height = Math.max(1, this.surface.clientHeight);
    const toolbarRight = this.toolbarRef.nativeElement.getBoundingClientRect().right;
    const hasRoomBesideToolbar = toolbarRight + IMPORT_TOOLBAR_GAP <= this.importPanel.left;
    this.canvasShellRef.nativeElement.classList.toggle('import-aligned', hasRoomBesideToolbar);
    if (width === this.viewportWidth && height === this.viewportHeight && dpr === this.dpr) {
      return;
    }

    this.dpr = dpr;
    this.viewportWidth = width;
    this.viewportHeight = height;
    clearTimeout(this.resizeTimer);
    if (!this.firstSnowFrame || this.bufferDpr) {
      this.resizeTimer = window.setTimeout(() => {
        this.resizeTimer = 0;
        this.invalidate();
      }, SETTLE_MS);
    }

    const canvas = this.ctx?.canvas;
    if (!canvas || this.glass || this.bufferDpr !== dpr || canvas.width < width * dpr || canvas.height < height * dpr) {
      this.invalidate();
    }
  }

  private viewportContext(current: Context): Context | null {
    const canvas = current.canvas;
    const bucket = (cssPixels: number) => Math.ceil(Math.ceil(cssPixels / BUFFER_STEP) * BUFFER_STEP * this.dpr);
    let width = bucket(this.viewportWidth);
    let height = bucket(this.viewportHeight);
    if (this.bufferDpr === this.dpr) {
      if (this.resizeTimer) {
        // Keep spare space painted so changing the viewport within the current buffer only changes clipping.
        width = Math.max(width, canvas.width);
        height = Math.max(height, canvas.height);
      }
      if (width === canvas.width && height === canvas.height) {
        return current;
      }
    }

    const first = this.canvasRef.nativeElement;
    const next = canvas === first ? this.resizeCanvasRef.nativeElement : first;
    if (next.width !== width) next.width = width;
    if (next.height !== height) next.height = height;
    next.style.width = `${width / this.dpr}px`;
    next.style.height = `${height / this.dpr}px`;
    return next.getContext('2d');
  }

  private invalidate(layer: 'canvas' | 'lift' | 'tiles' = 'canvas') {
    // Filling more text tiles or fading them in does not move the glass underneath.
    // A view or data change in the same frame always wins.
    if (layer === 'canvas') this.snowPending = true;
    if (layer !== 'lift') this.paintPending = true;
    if (!this.frame) {
      this.frame = requestAnimationFrame(this.drawFrame);
    }
  }

  private recycleTile(tile: Tile | null | undefined) {
    if (tile && !('sheet' in tile) && this.pool.length < TILE_POOL) this.pool.push(tile);
  }

  private recycle(tiles: TileMap) {
    tiles.forEach(tile => this.recycleTile(tile));
    tiles.clear();
  }

  private dropTiles() {
    this.recycle(this.tiles);
    if (this.stale) {
      this.recycle(this.stale);
      this.stale = null;
    }
  }

  private retile() {
    const scale = this.k * this.dpr;
    if (!this.tileScale || Math.abs(scale - this.tileScale) < 1e-6) {
      return;
    }
    if (this.stale) {
      this.recycle(this.tiles);
    } else if (this.tiles.size) {
      this.stale = this.tiles;
      this.staleScale = this.tileScale;
    }
    this.tiles = new Map();
    this.tileScale = scale;
    this.invalidate();
  }

  private drawBackground(ctx: Context, width: number, height: number) {
    if (this.glassFace) {
      // The fixed SVG is behind both viewport buffers. Never bake it into the card tiles.
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = this.canvasColor;
      ctx.fillRect(0, 0, width, height);
    }
    const gap = DOT_GAP * this.k * this.dpr;
    const size = Math.max(1, Math.round(DOT_SIZE * this.k * this.dpr));
    const key = `${gap}:${size}:${width}`;
    let strip = this.dotStrip;
    if (!strip || key !== this.dotStripKey) {
      strip = this.dotStrip ??= document.createElement('canvas');
      strip.width = Math.ceil(width + gap);
      strip.height = size;
      const stripCtx = strip.getContext('2d')!;
      stripCtx.fillStyle = this.dotColor;
      if (this.glassFace) stripCtx.globalAlpha = .47;
      for (let px = 0; px < strip.width; px += gap) {
        stripCtx.fillRect(Math.round(px), 0, size, size);
      }
      this.dotStripKey = key;
    }
    const half = Math.floor(size / 2);
    const startX = Math.round(((this.x * this.dpr) % gap + gap) % gap - gap) - half;
    const startY = ((this.y * this.dpr) % gap + gap) % gap - gap;
    for (let py = startY; py < height; py += gap) {
      ctx.drawImage(strip, startX, Math.round(py) - half);
    }
  }

  private tileRange(tileScale: number, width: number, height: number) {
    const size = TILE_PX * this.k * this.dpr / tileScale;
    const originX = this.x * this.dpr;
    const originY = this.y * this.dpr;
    return {
      size,
      originX,
      originY,
      fromX: Math.floor(-originX / size),
      toX: Math.floor((width - originX) / size),
      fromY: Math.floor(-originY / size),
      toY: Math.floor((height - originY) / size),
    };
  }

  private seedSnowTiles(width: number, height: number) {
    const scale = this.tileScale;
    const span = TILE_PX / scale;
    const range = this.tileRange(scale, width, height);
    const left = Math.max(range.fromX, Math.floor(this.layout.left / span));
    const top = Math.max(range.fromY, Math.floor(this.layout.top / span));
    const right = Math.min(range.toX + 1, Math.ceil(this.layout.right / span));
    const bottom = Math.min(range.toY + 1, Math.ceil(this.layout.bottom / span));
    const cols = right - left, rows = bottom - top;
    if (cols <= 0 || rows <= 0 || cols * rows > TILE_POOL || this.drag || this.arrivalId) return;
    const hits = this.cardsIn(this.layout, left * span, top * span, right * span, bottom * span);
    if (!hits.size || hits.size > TILE_BUDGET_CARDS) return;

    // Draw each visible card once, including cards crossing multiple tile boundaries.
    const sheet = document.createElement('canvas');
    sheet.width = cols * TILE_PX;
    sheet.height = rows * TILE_PX;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, -left * TILE_PX, -top * TILE_PX);
    for (const hit of [...hits].sort(stackOrder)) {
      this.drawCard(ctx, hit.card, hit.left, hit.top);
    }
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        this.tiles.set(`${x}:${y}`, {sheet, x: (x - left) * TILE_PX, y: (y - top) * TILE_PX});
      }
    }
  }

  private prepareTiles(width: number, height: number): number[][] {
    const tiles = this.tiles;
    const {size, originX, originY, fromX, toX, fromY, toY} = this.tileRange(this.tileScale, width, height);
    const deadline = performance.now() + TILE_BUDGET_MS;
    const missing: number[][] = [];
    let rendered = 0;
    for (let tileY = fromY; tileY <= toY; tileY++) {
      for (let tileX = fromX; tileX <= toX; tileX++) {
        const key = `${tileX}:${tileY}`;
        if (tiles.has(key)) {
          continue;
        }
        if (rendered && (rendered >= TILE_BUDGET_CARDS || performance.now() > deadline)) {
          const left = Math.round(originX + tileX * size);
          const top = Math.round(originY + tileY * size);
          missing.push([left, top, Math.round(originX + (tileX + 1) * size) - left, Math.round(originY + (tileY + 1) * size) - top]);
          continue;
        }
        tiles.set(key, this.renderTile(tileX, tileY, this.tileScale));
        rendered += this.tileCards;
      }
    }
    if (tiles.size > (toX - fromX + 3) * (toY - fromY + 3) * 3) {
      for (const [key, tile] of tiles) {
        const [tileX, tileY] = key.split(':').map(Number);
        if (tileX < fromX - 1 || tileX > toX + 1 || tileY < fromY - 1 || tileY > toY + 1) {
          tiles.delete(key);
          this.recycleTile(tile);
        }
      }
    }
    return missing;
  }

  private blit(ctx: Context, tiles: TileMap, tileScale: number, width: number, height: number) {
    const {size, originX, originY, fromX, toX, fromY, toY} = this.tileRange(tileScale, width, height);
    for (let tileY = fromY; tileY <= toY; tileY++) {
      for (let tileX = fromX; tileX <= toX; tileX++) {
        const tile = tiles.get(`${tileX}:${tileY}`);
        if (tile) {
          const left = Math.round(originX + tileX * size);
          const top = Math.round(originY + tileY * size);
          const w = Math.round(originX + (tileX + 1) * size) - left;
          const h = Math.round(originY + (tileY + 1) * size) - top;
          if ('sheet' in tile) {
            ctx.drawImage(tile.sheet, tile.x, tile.y, TILE_PX, TILE_PX, left, top, w, h);
          } else {
            ctx.drawImage(tile, left, top, w, h);
          }
        }
      }
    }
  }

  private invalidateCardTiles(hit: Hit) {
    const invalidate = (tiles: TileMap, scale: number) => {
      if (!scale) {
        return;
      }
      const firstCol = Math.floor(hit.left * scale / TILE_PX);
      const firstRow = Math.floor(hit.top * scale / TILE_PX);
      const lastCol = Math.ceil((hit.left + CARD_WIDTH) * scale / TILE_PX);
      const lastRow = Math.ceil((hit.top + hit.card.height) * scale / TILE_PX);
      for (let row = firstRow; row < lastRow; row++) {
        for (let col = firstCol; col < lastCol; col++) {
          const key = `${col}:${row}`;
          const tile = tiles.get(key);
          tiles.delete(key);
          this.recycleTile(tile);
        }
      }
    };
    invalidate(this.tiles, this.tileScale);
    if (this.stale) {
      invalidate(this.stale, this.staleScale);
    }
  }

  private renderTile(tileX: number, tileY: number, scale: number): HTMLCanvasElement | null {
    const span = TILE_PX / scale;
    const left = tileX * span;
    const top = tileY * span;
    const drag = this.drag?.moved ? this.drag : null;
    const draggedSingle = drag?.mode === 'card' ? drag.hit : null;
    const draggedGroup = drag?.mode === 'group' ? drag.groupOffsets : null;
    const hits = [...this.cardsIn(this.layout, left, top, left + span, top + span)]
      .filter(hit => hit !== draggedSingle && !draggedGroup?.has(hit) && hit.card.item.id !== this.arrivalId)
      .sort(stackOrder);
    this.tileCards = hits.length;
    if (!hits.length) {
      return null;
    }

    const canvas = this.pool.pop() ?? document.createElement('canvas');
    canvas.width = TILE_PX;
    canvas.height = TILE_PX;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, -tileX * TILE_PX, -tileY * TILE_PX);
    for (const hit of hits) {
      this.drawCard(ctx, hit.card, hit.left, hit.top);
    }
    return canvas;
  }

  private fit(ctx: Context, text: string, fontSize: number, maxWidth: number): string {
    if (text.length * fontSize <= maxWidth || ctx.measureText(text).width <= maxWidth) {
      return text;
    }
    let low = 0;
    let high = text.length;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (ctx.measureText(text.slice(0, middle) + '…').width <= maxWidth) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return text.slice(0, low) + '…';
  }

  cardFace(card: CardView): string {
    return this.glass?.backgroundColor || this.snowFace || this.cardColors[card.palette];
  }

  private drawCard(ctx: Context, card: CardView, x: number, y: number, floating = false) {
    const item = card.item;
    const ink = this.cardStyle;
    ctx.beginPath();
    ctx.roundRect(x + ink.seam, y + ink.seam, CARD_WIDTH - ink.seam * 2, card.height - ink.seam * 2, ink.radius);
    if (this.glassFace) {
      ctx.save();
      if (floating) {
        // A single dragged or arriving card has no matching WebGL rectangle.
        ctx.fillStyle = this.cardFace(card);
        ctx.fill();
        ctx.fillStyle = this.cardTint(card).hex;
        ctx.globalAlpha = this.landscapeTintOpacity;
      } else {
        // Erase lower cards only on the foreground. The pane still transmits
        // its own tinted landscape, including when it straddles tile edges.
        ctx.fillStyle = '#fff';
        ctx.globalCompositeOperation = 'destination-out';
      }
      ctx.fill();
      ctx.restore();
      ctx.drawImage(this.glassFace(card.height), x, y, CARD_WIDTH, card.height);
    } else {
      ctx.fillStyle = this.cardFace(card);
      ctx.fill();
    }

    const centerY = y + this.headerCenter(card);
    const badgeX = x + AVATAR_CENTER_X;
    ctx.beginPath();
    ctx.roundRect(badgeX - ink.badgeSize / 2, centerY - ink.badgeSize / 2, ink.badgeSize, ink.badgeSize, ink.badgeRadius);
    ctx.fillStyle = ink.badge;
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = ink.badgeFont;
    ctx.fillStyle = ink.badgeInk;
    ctx.fillText(card.initial, badgeX, centerY + 0.5);

    ctx.textAlign = 'left';
    ctx.font = ink.titleFont;
    ctx.fillStyle = ink.title;
    ctx.fillText(this.titleOf(card), x + TITLE_X, centerY + 0.5);
    if (item.favorite) {
      ctx.beginPath();
      for (let point = 0; point < 10; point++) {
        const angle = -Math.PI / 2 + point * Math.PI / 5;
        const radius = point % 2 ? 2.1 : 4.8;
        ctx.lineTo(x + CARD_WIDTH - PAD_X - 5 + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
      }
      ctx.closePath();
      ctx.fillStyle = ink.star;
      ctx.fill();
    }

    const rows = card.rows ??= this.buildRows(item);
    ctx.font = LABEL_FONT;
    ctx.fillStyle = ink.label;
    let top = y + ink.rowsTop;
    for (const row of rows) {
      if (row.label) {
        ctx.fillText(row.label, x + PAD_X, top + LINE_HEIGHT / 2);
      }
      top += row.lines.length * LINE_HEIGHT + ROW_GAP;
    }
    ctx.font = VALUE_FONT;
    top = y + ink.rowsTop;
    for (const row of rows) {
      ctx.fillStyle = row.dim ? ink.dim : ink.value;
      for (const line of row.lines) {
        ctx.fillText(line, x + VALUE_X, top + LINE_HEIGHT / 2);
        top += LINE_HEIGHT;
      }
      top += ROW_GAP;
    }
  }

  private outline(ctx: Context, hit: Hit, color: string, width: number, alpha = 1) {
    const inset = this.cardStyle.seam + this.cardStyle.outlineInset + width / 2;
    ctx.beginPath();
    ctx.roundRect(hit.left + inset, hit.top + inset, CARD_WIDTH - inset * 2, hit.card.height - inset * 2, Math.max(1.5, this.cardStyle.radius - width * 0.25));
    ctx.strokeStyle = `rgba(${color}, ${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  private drawSelectionBadge(ctx: Context, x: number, y: number, card: CardView) {
    const cx = x + CARD_WIDTH - (card.item.favorite ? 30 : 15);
    const cy = y + this.headerCenter(card);
    const hairline = 1 / this.k;
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = this.cardStyle.check;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, .52)';
    ctx.lineWidth = 0.75 * hairline;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 2.4, cy + 0.1);
    ctx.lineTo(cx - 0.5, cy + 1.9);
    ctx.lineTo(cx + 2.6, cy - 1.6);
    ctx.strokeStyle = this.cardStyle.checkInk;
    ctx.lineWidth = Math.min(1.25, 1.1 * hairline);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  private drawCardMarker(ctx: Context, hit: Hit, color: string, width: number, alpha: number, checked = false) {
    // These markers paint after all tiles, so cut out the same rounded faces
    // that already covered the lower card. Intersect clips for multiple covers.
    let clipped = false;
    if (this.glass) {
      const {left, top, card} = hit;
      const {seam, radius} = this.cardStyle;
      const drag = this.drag?.moved ? this.drag : null;
      for (const above of this.cardsIn(this.layout, left, top, left + CARD_WIDTH, top + card.height)) {
        if (stackOrder(above, hit) <= 0 || above.card.item.id === this.arrivalId ||
            (drag?.mode === 'card' && above === drag.hit) || drag?.groupOffsets?.has(above)) continue;
        if (!clipped) ctx.save();
        clipped = true;
        ctx.beginPath();
        ctx.rect(left, top, CARD_WIDTH, card.height);
        ctx.roundRect(above.left + seam, above.top + seam, CARD_WIDTH - 2 * seam, above.card.height - 2 * seam, radius);
        ctx.clip('evenodd');
      }
    }
    this.outline(ctx, hit, color, width, alpha);
    if (checked) this.drawSelectionBadge(ctx, hit.left, hit.top, hit.card);
    if (clipped) ctx.restore();
  }

  private drawOverlays(ctx: Context, scale: number) {
    ctx.setTransform(scale, 0, 0, scale, this.x * this.dpr, this.y * this.dpr);
    const hairline = 1 / this.k;
    const thin = 1 / Math.min(1, this.k);
    const drag = this.drag;
    const groupDragging = !!(drag?.moved && drag.mode === 'group' && drag.groupOffsets);

    if (this.selectedCardIds.size && !groupDragging) {
      const viewLeft = -this.x / this.k;
      const viewTop = -this.y / this.k;
      const viewRight = (ctx.canvas.width / this.dpr - this.x) / this.k;
      const viewBottom = (ctx.canvas.height / this.dpr - this.y) / this.k;
      const visible = this.cardsIn(this.layout, viewLeft, viewTop, viewRight, viewBottom);
      for (const hit of visible) {
        if (this.selectedCardIds.has(hit.card.item.id)) {
          this.drawCardMarker(ctx, hit, this.cardStyle.selection, hairline, 0.82, true);
        }
      }
    }

    const selected = this.vault.selectedId ? this.locate(this.vault.selectedId) : null;
    if (selected && !this.selectedCardIds.has(selected.card.item.id)) {
      this.drawCardMarker(ctx, selected, this.cardStyle.selection, 1.2 * hairline, 0.88);
    }
    const pulsing = this.pulseId ? this.locate(this.pulseId) : null;
    if (pulsing) {
      this.drawCardMarker(ctx, pulsing, this.cardStyle.pulse, 2 * thin, 0.9);
    }

    if (drag?.moved && drag.mode === 'card' && drag.hit) {
      const {x, y} = this.dragPosition(drag, drag.lastX, drag.lastY);
      if (!this.glass) {
        ctx.save();
        ctx.shadowColor = this.cardStyle.shadow;
        ctx.shadowBlur = 24 * scale;
        ctx.shadowOffsetY = 10 * scale;
        ctx.fillStyle = this.cardFace(drag.hit.card);
        if (this.cardStyle === DEFAULT_CARD_STYLE) {
          ctx.fillRect(x + 1, y + 1, CARD_WIDTH - 2, drag.hit.card.height - 2);
        } else {
          const {seam, radius} = this.cardStyle;
          ctx.beginPath();
          ctx.roundRect(x + seam, y + seam, CARD_WIDTH - seam * 2, drag.hit.card.height - seam * 2, radius);
          ctx.fill();
        }
        ctx.restore();
      }
      this.drawCard(ctx, drag.hit.card, x, y, true);
    } else if (groupDragging && drag?.groupOffsets) {
      const pointer = this.toWorld(drag.lastX, drag.lastY);
      const ordered = [...drag.groupOffsets.keys()].sort(stackOrder);
      for (const hit of ordered) {
        const grab = drag.groupOffsets.get(hit)!;
        const x = pointer.x - grab.x;
        const y = pointer.y - grab.y;
        this.drawCard(ctx, hit.card, x, y);
        this.outline(ctx, {card: hit.card, left: x, top: y, z: hit.z}, this.cardStyle.selection, hairline, 0.82);
        this.drawSelectionBadge(ctx, x, y, hit.card);
      }
    } else if (drag?.moved && drag.mode === 'marquee') {
      const start = this.toWorld(drag.startX, drag.startY);
      const current = this.toWorld(drag.lastX, drag.lastY);
      const left = Math.min(start.x, current.x);
      const top = Math.min(start.y, current.y);
      const width = Math.abs(current.x - start.x);
      const height = Math.abs(current.y - start.y);
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.fillStyle = this.cardStyle.marquee;
      ctx.fill();
      ctx.strokeStyle = this.cardStyle.marqueeEdge;
      ctx.lineWidth = hairline;
      ctx.stroke();
    }
  }

  private probeBench() {
    this.benchChecked = true;
    fetch(`${BENCH_URL}/request`, {cache: 'no-store'})
      .then((res) => res.ok ? res.json() : null)
      .then((options) => options ? this.runBench(options.scenarios ?? DEFAULT_SCENARIOS) : null)
      .catch(() => {
      });
  }

  private async runBench(scenarios: BenchScenario[]) {
    const layout = this.layout;
    if (!layout.cards.size) {
      return;
    }
    const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const rect = this.surface.getBoundingClientRect();
    const saved = {x: this.x, y: this.y, k: this.k};
    const centerAt = (k: number) => {
      const centerX = (layout.left + layout.right) / 2;
      this.setView(rect.width / 2 - centerX * k, rect.height / 2 - (layout.top + layout.bottom) / 2 * k, k);
    };

    await pause(1200);
    const results = [];
    for (const scenario of scenarios) {
      const speed = scenario.speed ?? 16;
      centerAt(scenario.zoom);
      await pause(500);
      const ratio = scenario.to ? Math.pow(scenario.to / scenario.zoom, 1 / 70) : 1;
      const deltas: number[] = [];
      const started = performance.now();
      let last = await nextFrame();
      for (let index = 0; deltas.length < 140 && performance.now() - started < 3000; index++) {
        if (scenario.to) {
          this.zoomAround(rect.left + rect.width / 2, rect.top + rect.height / 2, this.k * (index < 70 ? ratio : 1 / ratio));
        } else {
          this.setView(this.x - speed, this.y - speed * 0.625, this.k);
        }
        const now = await nextFrame();
        deltas.push(now - last);
        last = now;
      }
      const sorted = deltas.slice().sort((a, b) => a - b);
      results.push({
        label: scenario.label,
        frames: deltas.length,
        fps: Math.round(1000 * deltas.length / deltas.reduce((sum, delta) => sum + delta, 0)),
        p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
        max: Math.round(sorted[sorted.length - 1]),
        focused: document.hasFocus(),
      });
    }
    this.setView(saved.x, saved.y, saved.k);
    fetch(`${BENCH_URL}/result`, {
      method: 'POST',
      body: JSON.stringify({
        engine: /Chrome\//.test(navigator.userAgent) ? 'Chrome' : 'WebKit',
        dpr: devicePixelRatio,
        items: this.items.length,
        viewport: [Math.round(rect.width), Math.round(rect.height)],
        results,
      }),
    }).catch(() => {
    });
  }
}
