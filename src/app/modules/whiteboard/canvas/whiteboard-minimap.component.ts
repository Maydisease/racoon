import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {WhiteboardDoc, WhiteboardNode, WhiteboardViewport} from '../whiteboard.types';

const MAP_W = 196;
const MAP_H = 128;
const MAP_PAD = 10;

interface MinimapBounds {
  minX: number;
  minY: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

@Component({
  selector: 'wb-minimap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #mapBox
      class="wb-minimap"
      [attr.title]="'whiteboard.minimap.tip' | t"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (mousedown)="$event.stopPropagation()"
    >
      <canvas #mapCanvas class="wb-minimap-canvas"></canvas>
      <div
        #camEl
        class="wb-minimap-cam"
      ></div>
    </div>
  `,
  styles: [`
    .wb-minimap {
      position: absolute;
      right: 16px;
      bottom: 18px;
      width: 196px;
      height: 128px;
      border-radius: 12px;
      background: rgba(var(--rc-layer-rgb, 24, 26, 33), .88);
      border: 1px solid rgba(var(--rc-ink-rgb), .12);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(.44 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .06);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      overflow: hidden;
      cursor: crosshair;
      z-index: 58;
    }
    .wb-minimap-canvas {
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
    }
    .wb-minimap-cam {
      position: absolute;
      left: 0;
      top: 0;
      border-radius: 3px;
      background: rgba(96, 165, 250, .14);
      border: 1.4px solid #60A5FA;
      box-sizing: border-box;
      pointer-events: none;
      transform-origin: 0 0;
    }
  `],
})
export class WhiteboardMinimapComponent implements AfterViewInit, OnChanges {
  @Input() doc!: WhiteboardDoc;
  @Input() viewport!: WhiteboardViewport;
  @Input() stageWidth = 1000;
  @Input() stageHeight = 700;

  @Output() navigateWorld = new EventEmitter<{worldX: number; worldY: number}>();

  @ViewChild('mapBox', {static: true}) mapBox!: ElementRef<HTMLDivElement>;
  @ViewChild('mapCanvas', {static: true}) mapCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('camEl', {static: true}) camEl!: ElementRef<HTMLDivElement>;

  camX = 0;
  camY = 0;
  camW = 24;
  camH = 16;

  private dragging = false;
  private viewReady = false;
  private cachedDocBounds = {minX: -500, minY: -350, maxX: 500, maxY: 350};
  private lastNodesRef: WhiteboardNode[] | null = null;
  private lastCamW = -1;
  private lastCamH = -1;
  private bounds: MinimapBounds = {minX: -500, minY: -350, scale: 0.15, offsetX: MAP_PAD, offsetY: MAP_PAD};

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.syncCanvasSize();
    this.recomputeAndDraw(true);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) return;
    const nodesChanged = this.doc?.nodes !== this.lastNodesRef;
    if (changes['doc'] || nodesChanged) {
      this.recomputeAndDraw(true);
    } else if (changes['viewport'] || changes['stageWidth'] || changes['stageHeight']) {
      this.syncViewportSettled();
    }
  }

  /**
   * Called ONCE per animation frame during active pan/zoom — ZERO canvas bitmap redraws,
   * ZERO left/top layout mutations (pure GPU translate3d on the camera rect!).
   */
  updateCameraFast(vp: WhiteboardViewport, stageW: number, stageH: number): void {
    this.viewport = vp;
    this.stageWidth = stageW;
    this.stageHeight = stageH;
    this.applyCameraRect();
  }

  /** Called once when pan/zoom settles (~125ms after gesture stops) to reframe minimap bounds if viewport left padded area */
  syncViewportSettled(vp?: WhiteboardViewport, stageW?: number, stageH?: number): void {
    if (vp) this.viewport = vp;
    if (typeof stageW === 'number') this.stageWidth = stageW;
    if (typeof stageH === 'number') this.stageHeight = stageH;
    if (!this.viewport) return;
    const prev = this.bounds;
    this.computeBounds();
    const scaleChanged =
      Math.abs(prev.scale - this.bounds.scale) > 0.0005 ||
      Math.abs(prev.minX - this.bounds.minX) > 6 ||
      Math.abs(prev.minY - this.bounds.minY) > 6;
    const canvas = this.mapCanvas?.nativeElement;
    const dpr = window.devicePixelRatio || 1;
    const dprChanged =
      !!canvas &&
      (canvas.width !== Math.round(MAP_W * dpr) || canvas.height !== Math.round(MAP_H * dpr));
    if (scaleChanged || dprChanged) {
      this.drawNodesBitmap();
    }
    this.applyCameraRect();
  }

  private syncCanvasSize(): void {
    const canvas = this.mapCanvas?.nativeElement;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(MAP_W * dpr);
    canvas.height = Math.round(MAP_H * dpr);
  }

  private recomputeAndDraw(redrawNodes: boolean): void {
    const nodes = this.doc?.nodes || [];
    if (nodes !== this.lastNodesRef) {
      this.lastNodesRef = nodes;
      if (!nodes.length) {
        this.cachedDocBounds = {minX: -500, minY: -350, maxX: 500, maxY: 350};
      } else {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n.x < minX) minX = n.x;
          if (n.y < minY) minY = n.y;
          if (n.x + n.width > maxX) maxX = n.x + n.width;
          if (n.y + n.height > maxY) maxY = n.y + n.height;
        }
        this.cachedDocBounds = {minX, minY, maxX, maxY};
      }
    }

    this.computeBounds();
    if (redrawNodes) {
      this.drawNodesBitmap();
    }
    this.applyCameraRect();
  }

  private computeBounds(): void {
    const vp = this.viewport || {x: 0, y: 0, zoom: 1};
    const vpW = this.stageWidth / vp.zoom;
    const vpH = this.stageHeight / vp.zoom;
    const vpLeft = -vp.x / vp.zoom;
    const vpTop = -vp.y / vp.zoom;
    const vpRight = vpLeft + vpW;
    const vpBottom = vpTop + vpH;

    // Add generous breathing room around small boards so panning never forces frequent minimap reframes
    const docSpanX = this.cachedDocBounds.maxX - this.cachedDocBounds.minX;
    const docSpanY = this.cachedDocBounds.maxY - this.cachedDocBounds.minY;
    const padX = docSpanX < vpW * 2 ? vpW * 0.45 : docSpanX * 0.04;
    const padY = docSpanY < vpH * 2 ? vpH * 0.45 : docSpanY * 0.04;

    const minX = Math.min(this.cachedDocBounds.minX - padX, vpLeft - vpW * 0.1);
    const minY = Math.min(this.cachedDocBounds.minY - padY, vpTop - vpH * 0.1);
    const maxX = Math.max(this.cachedDocBounds.maxX + padX, vpRight + vpW * 0.1);
    const maxY = Math.max(this.cachedDocBounds.maxY + padY, vpBottom + vpH * 0.1);

    const spanX = Math.max(400, maxX - minX);
    const spanY = Math.max(260, maxY - minY);
    const usableW = MAP_W - MAP_PAD * 2;
    const usableH = MAP_H - MAP_PAD * 2;
    const scale = Math.min(usableW / spanX, usableH / spanY);
    const offsetX = MAP_PAD + (usableW - spanX * scale) / 2;
    const offsetY = MAP_PAD + (usableH - spanY * scale) / 2;
    this.bounds = {minX, minY, scale, offsetX, offsetY};
  }

  private drawNodesBitmap(): void {
    const canvas = this.mapCanvas?.nativeElement;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(MAP_W * dpr);
    const targetH = Math.round(MAP_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MAP_W, MAP_H);

    const nodes = this.doc?.nodes || [];
    const b = this.bounds;
    // Batch draw frames first, then normal nodes (no sort needed for 10k nodes in minimap!)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const isFrame = n.type === 'frame';
        if ((pass === 0 && !isFrame) || (pass === 1 && isFrame)) continue;
        const x = (n.x - b.minX) * b.scale + b.offsetX;
        const y = (n.y - b.minY) * b.scale + b.offsetY;
        const w = Math.max(1.5, n.width * b.scale);
        const h = Math.max(1.5, n.height * b.scale);
        ctx.fillStyle = this.colorForNode(n.type);
        ctx.fillRect(x, y, w, h);
      }
    }
  }

  private applyCameraRect(): void {
    if (!this.viewport) return;
    const b = this.bounds;
    const vpLeft = -this.viewport.x / this.viewport.zoom;
    const vpTop = -this.viewport.y / this.viewport.zoom;
    const vpW = this.stageWidth / this.viewport.zoom;
    const vpH = this.stageHeight / this.viewport.zoom;
    this.camX = (vpLeft - b.minX) * b.scale + b.offsetX;
    this.camY = (vpTop - b.minY) * b.scale + b.offsetY;
    this.camW = Math.max(8, Math.min(MAP_W - 4, vpW * b.scale));
    this.camH = Math.max(6, Math.min(MAP_H - 4, vpH * b.scale));

    const el = this.camEl?.nativeElement;
    if (el) {
      // Pure GPU translate3d — zero left/top layout/paint on every pan frame!
      el.style.transform = `translate3d(${this.camX}px, ${this.camY}px, 0)`;
      const rw = Math.round(this.camW * 2) / 2;
      const rh = Math.round(this.camH * 2) / 2;
      if (rw !== this.lastCamW) {
        this.lastCamW = rw;
        el.style.width = `${rw}px`;
      }
      if (rh !== this.lastCamH) {
        this.lastCamH = rh;
        el.style.height = `${rh}px`;
      }
    }
  }

  private colorForNode(type: string): string {
    switch (type) {
      case 'frame': return 'rgba(148,163,184,0.16)';
      case 'sticky': return 'rgba(240,188,74,0.72)';
      case 'image': return 'rgba(226,232,240,0.65)';
      case 'markdown': return 'rgba(92,184,246,0.72)';
      case 'note_ref': return 'rgba(243,154,86,0.78)';
      case 'checklist': return 'rgba(74,210,162,0.75)';
      case 'code': return 'rgba(167,139,250,0.75)';
      case 'link': return 'rgba(56,189,248,0.68)';
      case 'file': return 'rgba(92,184,246,0.78)';
      case 'map': return 'rgba(59,130,246,0.82)';
      case 'table': return 'rgba(74,210,162,0.78)';
      case 'timeline': return 'rgba(96,165,250,0.78)';
      case 'embed': return 'rgba(56,189,248,0.74)';
      default: return 'rgba(148,163,184,0.65)';
    }
  }

  onPointerDown(event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.dragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.jumpTo(event);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    event.stopPropagation();
    this.jumpTo(event);
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.dragging) return;
    event.stopPropagation();
    this.dragging = false;
  }

  private jumpTo(event: PointerEvent): void {
    const rect = this.mapBox.nativeElement.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const b = this.bounds;
    const worldX = (mx - b.offsetX) / b.scale + b.minX;
    const worldY = (my - b.offsetY) / b.scale + b.minY;
    this.navigateWorld.emit({worldX, worldY});
  }
}
