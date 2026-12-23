import {Injectable} from '@angular/core';
import {save} from '@tauri-apps/api/dialog';
import {writeBinaryFile} from '@tauri-apps/api/fs';
import {i18nT} from '../../share/i18n';
import {db, NoteItem} from '../../share/services/db.service';
import {Invoke} from '../../share/services/invokeInterface.service';
import {WhiteboardApi} from './whiteboard.api';
import {WhiteboardAssetService} from './whiteboard-asset.service';
import {
  buildOrthogonalPoints,
  orthogonalPointsMidpoint,
  traceOrthogonalPoints,
} from './canvas/whiteboard-canvas-renderer';
import {
  AnchorSide,
  ChecklistNodeData,
  CodeNodeData,
  EmbedNodeData,
  FileNodeData,
  FrameNodeData,
  ImageNodeData,
  LinkNodeData,
  MapNodeData,
  MarkdownNodeData,
  NoteRefNodeData,
  ShapeNodeData,
  STICKY_PALETTES,
  StickyColorKey,
  StickyNodeData,
  TableNodeData,
  TextNodeData,
  TimelineNodeData,
  WhiteboardDoc,
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardStroke,
} from './whiteboard.types';

interface PreloadedNotePreview {
  title: string;
  content: string;
  updatedAt: number;
  totalChars: number;
  noteId: number;
  images: Map<string, HTMLImageElement>;
}

@Injectable({providedIn: 'root'})
export class WhiteboardExportService {
  private readonly pdfPageUrlCache = new Map<string, string>();
  private readonly maxPdfPageCache = 32;
  private readonly noteImgUrlCache = new Map<string, string>();
  private readonly maxNoteImgCache = 32;

  constructor(
    private assetService: WhiteboardAssetService,
    private api: WhiteboardApi,
  ) {}

  async exportPngFile(
    doc: WhiteboardDoc,
    boardTitle: string,
    selectedIds?: Set<string>,
  ): Promise<{savedPath: string | null; empty?: boolean}> {
    const rendered = await this.renderToPng(doc, selectedIds);
    if (!rendered) return {savedPath: null, empty: true};

    const safeName = (boardTitle || 'whiteboard').replace(/[\\/:*?"<>|]/g, '_');
    const filePath = await save({
      defaultPath: `${safeName}.png`,
      filters: [{name: 'PNG Image', extensions: ['png']}],
    });
    if (!filePath) return {savedPath: null};

    await writeBinaryFile(filePath, rendered.bytes);
    return {savedPath: filePath};
  }

  async copyAsPng(doc: WhiteboardDoc, selectedIds?: Set<string>): Promise<boolean> {
    const rendered = await this.renderToPng(doc, selectedIds);
    if (!rendered) return false;
    const [err] = await Invoke.send<any, any>('easy_util_copy_image_ctrl', {
      base64: rendered.base64,
    });
    return !err;
  }

  /**
   * 渲染白板缩略预览图（供画廊卡片展示，暗色点阵画布 + 真实卡片/图片/连线/笔迹缩影）
   */
  async renderThumbnail(doc: WhiteboardDoc, width = 460, height = 292): Promise<string> {
    const nodes = doc.nodes || [];
    const edges = doc.edges || [];
    const strokes = doc.strokes || [];

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Dark Freeform canvas backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#242730');
    grad.addColorStop(1, '#1C1E25');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle dot grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    for (let y = 14; y < height; y += 22) {
      for (let x = 14; x < width; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!nodes.length && !strokes.length) {
      return canvas.toDataURL('image/png');
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y - (n.type === 'frame' ? 38 : 0));
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    for (const s of strokes) {
      for (const p of s.points) {
        minX = Math.min(minX, p.x - s.width);
        minY = Math.min(minY, p.y - s.width);
        maxX = Math.max(maxX, p.x + s.width);
        maxY = Math.max(maxY, p.y + s.width);
      }
    }

    const pad = 26;
    const bw = Math.max(220, maxX - minX);
    const bh = Math.max(150, maxY - minY);
    const scale = Math.min((width - pad * 2) / bw, (height - pad * 2) / bh, 0.95);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    ctx.save();
    ctx.translate(width / 2 - cx * scale, height / 2 - cy * scale);
    ctx.scale(scale, scale);

    if (nodes.length > 250) {
      // Fast LOD thumbnail path for massive boards (10,000 nodes renders in ~2ms instead of 3,000ms)
      const stickyFill = (k?: string): string => {
        const pal = STICKY_PALETTES[(k as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
        return pal.flatFill;
      };
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.type === 'frame') {
          ctx.fillStyle = n.data?.tint || 'rgba(148,163,184,0.12)';
          ctx.fillRect(n.x, n.y, n.width, n.height);
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.type === 'frame') continue;
        switch (n.type) {
          case 'sticky': ctx.fillStyle = stickyFill(n.data?.color); break;
          case 'shape': ctx.fillStyle = n.data?.stroke || '#5CB8F6'; break;
          case 'markdown': ctx.fillStyle = '#3B6EA5'; break;
          case 'note_ref': ctx.fillStyle = '#8C5B32'; break;
          case 'checklist': ctx.fillStyle = '#2B7A62'; break;
          case 'code': ctx.fillStyle = '#5B4A8F'; break;
          case 'link': ctx.fillStyle = '#2E6A7D'; break;
          case 'map': ctx.fillStyle = '#25548F'; break;
          case 'table': ctx.fillStyle = '#24665A'; break;
          case 'timeline': ctx.fillStyle = '#2A558F'; break;
          case 'embed': ctx.fillStyle = '#1E4E6E'; break;
          case 'file': ctx.fillStyle = this.isPdfFileData(n.data) ? '#7F2E34' : '#334155'; break;
          case 'image': ctx.fillStyle = '#4B5568'; break;
          default: ctx.fillStyle = 'rgba(220,232,248,0.55)'; break;
        }
        ctx.fillRect(n.x, n.y, n.width, n.height);
      }
      if (strokes.length <= 400) {
        for (const s of strokes) {
          this.drawStroke(ctx, s);
        }
      }
    } else {
      const {imageMap, notePreviewMap} = await this.preloadNodeResources(nodes, () => 560);

      const sortedNodes = [...nodes].sort((a, b) => a.zIndex - b.zIndex);
      for (const n of sortedNodes.filter((item) => item.type === 'frame')) {
        this.drawFrame(ctx, n);
      }
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      for (const e of edges) {
        this.drawEdge(ctx, e, nodeById);
      }
      for (const n of sortedNodes.filter((item) => item.type !== 'frame')) {
        this.drawNode(ctx, n, imageMap.get(n.id), notePreviewMap.get(n.id));
      }
      for (const s of strokes) {
        this.drawStroke(ctx, s);
      }
    }
    ctx.restore();

    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
    return canvas.toDataURL('image/png');
  }

  private async renderToPng(
    doc: WhiteboardDoc,
    selectedIds?: Set<string>,
  ): Promise<{base64: string; bytes: Uint8Array} | null> {
    const useSelection = Boolean(selectedIds && selectedIds.size > 0);
    const nodes = useSelection
      ? doc.nodes.filter((n) => selectedIds!.has(n.id))
      : doc.nodes;
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = doc.edges.filter(
      (e) => nodeIds.has(e.fromNodeId) && nodeIds.has(e.toNodeId),
    );
    const strokes = useSelection ? [] : doc.strokes || [];

    if (!nodes.length && !strokes.length) {
      return null;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y - (n.type === 'frame' ? 40 : 0));
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    for (const s of strokes) {
      for (const p of s.points) {
        minX = Math.min(minX, p.x - s.width);
        minY = Math.min(minY, p.y - s.width);
        maxX = Math.max(maxX, p.x + s.width);
        maxY = Math.max(maxY, p.y + s.width);
      }
    }

    const pad = 56;
    const worldW = Math.max(240, Math.ceil(maxX - minX + pad * 2));
    const worldH = Math.max(180, Math.ceil(maxY - minY + pad * 2));
    const maxDim = 4800;
    const scale = Math.min(2, maxDim / worldW, maxDim / worldH);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(worldW * scale));
    canvas.height = Math.max(1, Math.round(worldH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#1C1E24';
    ctx.fillRect(0, 0, worldW, worldH);

    // Subtle dot grid if enabled
    if (doc.settings?.showGrid) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
      for (let y = 16; y < worldH; y += 24) {
        for (let x = 16; x < worldW; x += 24) {
          ctx.beginPath();
          ctx.arc(x, y, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.save();
    ctx.translate(pad - minX, pad - minY);

    // Preload images, PDF page previews & referenced note contents in parallel
    const {imageMap, notePreviewMap} = await this.preloadNodeResources(nodes, (n) =>
      Math.max(560, Math.min(1600, Math.round(n.width * scale))),
    );

    const sortedNodes = [...nodes].sort((a, b) => a.zIndex - b.zIndex);

    // 1. Frames first
    for (const n of sortedNodes.filter((item) => item.type === 'frame')) {
      this.drawFrame(ctx, n);
    }

    // 2. Edges
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    for (const e of edges) {
      this.drawEdge(ctx, e, nodeById);
    }

    // 3. Regular nodes
    for (const n of sortedNodes.filter((item) => item.type !== 'frame')) {
      this.drawNode(ctx, n, imageMap.get(n.id), notePreviewMap.get(n.id));
    }

    // 4. Freehand strokes on top (so annotations sit over screenshots/cards)
    for (const s of strokes) {
      this.drawStroke(ctx, s);
    }

    ctx.restore();

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split('base64,')[1] || '';
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return {base64, bytes};
  }

  private drawFrame(ctx: CanvasRenderingContext2D, n: WhiteboardNode<FrameNodeData>): void {
    const d = n.data;
    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 18);
    ctx.fillStyle = d.tint || 'rgba(148,163,184,0.06)';
    ctx.fill();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = d.border || 'rgba(148,163,184,0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    const title = d.title || i18nT('whiteboard.untitledFrame');
    ctx.font = '600 12.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
    const tw = Math.min(n.width - 4, ctx.measureText(title).width + 28);
    this.roundRectPath(ctx, n.x + 2, n.y - 35, tw, 26, 9);
    ctx.fillStyle = '#22252E';
    ctx.fill();
    ctx.strokeStyle = d.border || 'rgba(148,163,184,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = d.accent || '#94A3B8';
    ctx.beginPath();
    ctx.arc(n.x + 13, n.y - 22, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#E7EEF8';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, n.x + 22, n.y - 22, tw - 24);
    ctx.restore();
  }

  private drawNode(
    ctx: CanvasRenderingContext2D,
    n: WhiteboardNode,
    img?: HTMLImageElement,
    notePreview?: PreloadedNotePreview,
  ): void {
    ctx.save();
    switch (n.type) {
      case 'sticky': {
        const d = n.data as StickyNodeData;
        const pal = STICKY_PALETTES[(d.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
        const fill = d.fill === 'transparent' ? 'transparent' : (d.fill || this.stickyFlatFill(pal.key));
        const border = d.stroke === 'transparent' ? 'transparent' : (d.stroke || pal.border);
        if (fill !== 'transparent') {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 5;
          this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 10);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.restore();
        }
        if (border !== 'transparent') {
          this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 10);
          ctx.strokeStyle = border;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.fillStyle = d.textColor || pal.text;
        ctx.font = `450 ${d.fontSize || 15}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
        this.drawWrappedText(
          ctx,
          d.text || '',
          n.x + 18,
          n.y + 18,
          n.width - 36,
          (d.fontSize || 15) * 1.55,
          n.height - 34,
          d.textAlign || 'left',
          d.verticalAlign || 'top',
        );
        break;
      }
      case 'text': {
        const d = n.data as TextNodeData;
        if (d.fill && d.fill !== 'transparent') {
          this.roundRectPath(ctx, n.x + 1, n.y + 1, n.width - 2, n.height - 2, 8);
          ctx.fillStyle = d.fill;
          ctx.fill();
        }
        if (d.stroke && d.stroke !== 'transparent') {
          this.roundRectPath(ctx, n.x + 1, n.y + 1, n.width - 2, n.height - 2, 8);
          ctx.strokeStyle = d.stroke;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.fillStyle = d.color || '#EDF2FA';
        ctx.font = `${d.fontWeight === 'bold' ? '650' : '400'} ${d.fontSize || 20}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
        this.drawWrappedText(
          ctx,
          d.text || '',
          n.x + 10,
          n.y + 8,
          n.width - 20,
          (d.fontSize || 20) * 1.45,
          n.height - 16,
          d.align || 'left',
          d.verticalAlign || 'top',
        );
        break;
      }
      case 'shape': {
        const d = n.data as ShapeNodeData;
        ctx.beginPath();
        if (d.shape === 'ellipse') {
          ctx.ellipse(n.x + n.width / 2, n.y + n.height / 2, n.width / 2 - 2, n.height / 2 - 2, 0, 0, Math.PI * 2);
        } else if (d.shape === 'diamond') {
          ctx.moveTo(n.x + n.width / 2, n.y + 2);
          ctx.lineTo(n.x + n.width - 2, n.y + n.height / 2);
          ctx.lineTo(n.x + n.width / 2, n.y + n.height - 2);
          ctx.lineTo(n.x + 2, n.y + n.height / 2);
          ctx.closePath();
        } else {
          const r = d.shape === 'pill' ? Math.min(n.width, n.height) / 2 : d.shape === 'rect' ? 3 : 16;
          this.roundRectPath(ctx, n.x + 1, n.y + 1, n.width - 2, n.height - 2, r);
        }
        if (d.fill && d.fill !== 'transparent') {
          ctx.fillStyle = d.fill;
          ctx.fill();
        }
        if (d.stroke && d.stroke !== 'transparent') {
          if (d.strokeStyle === 'dashed') ctx.setLineDash([7, 5]);
          ctx.strokeStyle = d.stroke;
          ctx.lineWidth = d.strokeWidth || 2;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (d.text) {
          const padX = d.shape === 'diamond' ? n.width * 0.22 : 16;
          const padY = d.shape === 'diamond' ? n.height * 0.24 : 12;
          const fs = d.fontSize || 15;
          ctx.fillStyle = d.textColor || '#EEF4FC';
          ctx.font = `500 ${fs}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
          this.drawWrappedText(
            ctx,
            d.text,
            n.x + padX,
            n.y + padY,
            Math.max(20, n.width - padX * 2),
            fs * 1.4,
            Math.max(20, n.height - padY * 2),
            d.textAlign || 'center',
            d.verticalAlign || 'middle',
          );
        }
        break;
      }
      case 'image': {
        const d = n.data as ImageNodeData;
        const r = d.rounded ? 12 : 2;
        this.roundRectPath(ctx, n.x, n.y, n.width, n.height, r);
        ctx.clip();
        if (img) {
          ctx.drawImage(img, n.x, n.y, n.width, n.height);
        } else {
          ctx.fillStyle = '#252831';
          ctx.fillRect(n.x, n.y, n.width, n.height);
        }
        break;
      }
      case 'markdown': {
        const d = n.data as MarkdownNodeData;
        this.drawCardChrome(ctx, n, d.title || i18nT('whiteboard.widgetType.markdown'), d.accent || '#5CB8F6');
        ctx.fillStyle = '#D7E0EE';
        ctx.font = '13px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        this.drawWrappedText(ctx, d.markdown || '', n.x + 14, n.y + 48, n.width - 28, 21, n.height - 60);
        break;
      }
      case 'link': {
        const d = n.data as LinkNodeData;
        this.drawCardChrome(ctx, n, d.title || i18nT('whiteboard.defaults.linkTitle'), d.accent || '#4AD2A2');
        ctx.fillStyle = '#6DBBF8';
        ctx.font = '12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        ctx.fillText(d.url || '', n.x + 14, n.y + 62, n.width - 28);
        if (d.note) {
          ctx.fillStyle = '#9FB0C9';
          this.drawWrappedText(ctx, d.note, n.x + 14, n.y + 78, n.width - 28, 18, n.height - 86);
        }
        break;
      }
      case 'note_ref': {
        const d = n.data as NoteRefNodeData;
        this.drawNoteRefNode(ctx, n, d, notePreview);
        break;
      }
      case 'checklist': {
        const d = n.data as ChecklistNodeData;
        this.drawCardChrome(ctx, n, d.title || i18nT('whiteboard.widgetType.checklist'), d.accent || '#4AD2A2');
        let cy = n.y + 50;
        ctx.font = '12.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        for (const item of d.items || []) {
          if (cy > n.y + n.height - 16) break;
          ctx.fillStyle = item.done ? '#4AD2A2' : 'rgba(203,213,225,0.5)';
          ctx.fillText(item.done ? '☑' : '☐', n.x + 14, cy + 12);
          ctx.fillStyle = item.done ? 'rgba(186,198,218,0.5)' : '#DCE5F2';
          ctx.fillText(item.text || '', n.x + 34, cy + 12, n.width - 48);
          cy += 24;
        }
        break;
      }
      case 'code': {
        const d = n.data as CodeNodeData;
        this.drawCardChrome(ctx, n, `${d.title || i18nT('whiteboard.defaults.codeTitle')} (${d.language || 'ts'})`, d.accent || '#A78BFA', '#171921');
        ctx.fillStyle = '#DCE5F2';
        ctx.font = '12px ui-monospace, "SF Mono", Menlo, monospace';
        this.drawWrappedText(ctx, d.code || '', n.x + 14, n.y + 48, n.width - 28, 19, n.height - 58);
        break;
      }
      case 'file': {
        const d = n.data as FileNodeData;
        if (this.isPdfFileData(d)) {
          this.drawPdfNode(ctx, n, d, img);
          break;
        }
        const tag = d.isDir ? i18nT('whiteboard.folder') : (d.ext ? d.ext.toUpperCase() : 'FILE');
        this.drawCardChrome(ctx, n, `[${tag}] ${d.name || i18nT('whiteboard.widgetType.file')}`, d.accent || '#5CB8F6');
        ctx.fillStyle = '#9FB0C9';
        ctx.font = '11.5px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(d.path || '', n.x + 14, n.y + 48, n.width - 28);
        if (d.note) {
          ctx.fillStyle = '#D2DCEB';
          ctx.font = '12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          this.drawWrappedText(ctx, d.note, n.x + 14, n.y + 72, n.width - 28, 18, n.height - 82);
        }
        break;
      }
      case 'map': {
        const d = n.data as MapNodeData;
        const markers = Array.isArray(d.markers) ? d.markers : [];
        const paths = Array.isArray(d.paths) ? d.paths : [];
        const total = markers.length + paths.length;
        this.drawCardChrome(
          ctx,
          n,
          `📍 ${d.title || i18nT('whiteboard.widgetType.map')}${total ? i18nT('whiteboard.map.exportCount', {count: total}) : ''}`,
          d.accent || '#3B82F6',
          '#18202C',
        );
        const bx = n.x + 12;
        const by = n.y + 48;
        const bw = Math.max(40, n.width - 24);
        const bh = Math.max(40, n.height - 60);
        ctx.save();
        this.roundRectPath(ctx, bx, by, bw, bh, 8);
        ctx.fillStyle = '#121822';
        ctx.fill();
        ctx.clip();
        // Stylized map grid
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
        ctx.lineWidth = 1;
        for (let gx = bx + 28; gx < bx + bw; gx += 32) {
          ctx.beginPath();
          ctx.moveTo(gx, by);
          ctx.lineTo(gx, by + bh);
          ctx.stroke();
        }
        for (let gy = by + 28; gy < by + bh; gy += 32) {
          ctx.beginPath();
          ctx.moveTo(bx, gy);
          ctx.lineTo(bx + bw, gy);
          ctx.stroke();
        }
        // Plot saved markers & paths proportionally
        const allPts: Array<[number, number]> = [
          ...markers.map((m) => [m.lng, m.lat] as [number, number]),
          ...paths.flatMap((p) => p.points || []),
        ];
        if (allPts.length > 0) {
          let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
          for (const [lng, lat] of allPts) {
            minLng = Math.min(minLng, lng);
            maxLng = Math.max(maxLng, lng);
            minLat = Math.min(minLat, lat);
            maxLat = Math.max(maxLat, lat);
          }
          const spanLng = Math.max(0.01, maxLng - minLng);
          const spanLat = Math.max(0.01, maxLat - minLat);
          const pad = 26;
          const proj = (lng: number, lat: number): [number, number] => [
            bx + pad + ((lng - minLng) / spanLng) * Math.max(10, bw - pad * 2),
            by + bh - pad - ((lat - minLat) / spanLat) * Math.max(10, bh - pad * 2),
          ];
          for (const pt of paths) {
            if (!pt.points?.length) continue;
            ctx.beginPath();
            pt.points.forEach(([lng, lat], i) => {
              const [px, py] = proj(lng, lat);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            if (pt.kind === 'polygon') {
              ctx.closePath();
              ctx.fillStyle = `${pt.color || '#3B82F6'}33`;
              ctx.fill();
            }
            ctx.strokeStyle = pt.color || '#3B82F6';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          markers.forEach((mk, idx) => {
            const [px, py] = proj(mk.lng, mk.lat);
            ctx.beginPath();
            ctx.arc(px, py, 6, 0, Math.PI * 2);
            ctx.fillStyle = mk.color || '#EF4444';
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = '#E2E8F0';
            ctx.font = '11px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(mk.title || i18nT('whiteboard.map.markerIndexed', {index: idx + 1}), px + 10, py, 120);
          });
        } else if (Array.isArray(d.center)) {
          ctx.fillStyle = 'rgba(186, 200, 220, 0.56)';
          ctx.font = '11.5px ui-monospace, "SF Mono", Menlo, monospace';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            `${d.center[0].toFixed(4)}, ${d.center[1].toFixed(4)} · Z${Math.round(d.zoom || 12)}`,
            bx + 14,
            by + bh / 2,
            bw - 28,
          );
        }
        ctx.restore();
        break;
      }
      case 'table': {
        const d = n.data as TableNodeData;
        const cols = Array.isArray(d.columns) ? d.columns : [];
        const rows = Array.isArray(d.rows) ? d.rows : [];
        this.drawCardChrome(ctx, n, d.title || i18nT('whiteboard.widgetType.table'), d.accent || '#4AD2A2', '#1A1E26');
        if (cols.length) {
          const colW = (n.width - 24) / cols.length;
          let y = n.y + 46;
          ctx.font = '600 11px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          ctx.fillStyle = 'rgba(186, 200, 220, 0.72)';
          ctx.textBaseline = 'top';
          cols.forEach((c, ci) => {
            ctx.fillText(c.name || '', n.x + 12 + ci * colW, y, colW - 8);
          });
          y += 22;
          ctx.font = '12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          for (const r of rows) {
            if (y > n.y + n.height - 20) break;
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.beginPath();
            ctx.moveTo(n.x + 12, y - 4);
            ctx.lineTo(n.x + n.width - 12, y - 4);
            ctx.stroke();
            ctx.fillStyle = '#DCE5F2';
            cols.forEach((c, ci) => {
              const raw = r.cells?.[c.id] || '';
              const text = c.type === 'check' ? (raw === '1' || raw === 'true' ? '☑' : '☐') : raw;
              ctx.fillText(text, n.x + 12 + ci * colW, y, colW - 8);
            });
            y += 24;
          }
        }
        break;
      }
      case 'timeline': {
        const d = n.data as TimelineNodeData;
        const items = Array.isArray(d.items) ? d.items : [];
        this.drawCardChrome(ctx, n, d.title || i18nT('whiteboard.widgetType.timeline'), d.accent || '#5CB8F6', '#191D25');
        let y = n.y + 52;
        for (const it of items) {
          if (y > n.y + n.height - 22) break;
          ctx.beginPath();
          ctx.arc(n.x + 22, y + 6, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = it.status === 'done' ? '#10B981' : (it.color || '#3B82F6');
          ctx.fill();
          ctx.fillStyle = it.color || '#93C5FD';
          ctx.font = '600 10.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          ctx.textBaseline = 'top';
          ctx.fillText(it.date || '', n.x + 36, y, n.width - 48);
          ctx.fillStyle = '#EEF3FA';
          ctx.font = '12.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          ctx.fillText(it.title || '', n.x + 36, y + 15, n.width - 48);
          y += 42;
        }
        break;
      }
      case 'embed': {
        const d = n.data as EmbedNodeData;
        this.drawCardChrome(ctx, n, `🌐 ${d.title || i18nT('whiteboard.widgetType.embed')}`, d.accent || '#38BDF8', '#161A22');
        ctx.fillStyle = '#7DD3FC';
        ctx.font = '12px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(d.url || i18nT('whiteboard.embed.noUrl'), n.x + 14, n.y + 52, n.width - 28);
        break;
      }
    }
    ctx.restore();
  }

  private drawCardChrome(
    ctx: CanvasRenderingContext2D,
    n: WhiteboardNode,
    title: string,
    accent: string,
    bg = '#22252E',
  ): void {
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 14);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 14);
    ctx.clip();
    ctx.fillStyle = accent;
    ctx.fillRect(n.x, n.y, n.width, 3);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.moveTo(n.x, n.y + 38);
    ctx.lineTo(n.x + n.width, n.y + 38);
    ctx.stroke();

    ctx.fillStyle = '#EEF3FA';
    ctx.font = '600 13px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, n.x + 14, n.y + 21, n.width - 28);
  }

  private drawEdge(
    ctx: CanvasRenderingContext2D,
    edge: WhiteboardEdge,
    nodeById: Map<string, WhiteboardNode>,
  ): void {
    const a = nodeById.get(edge.fromNodeId);
    const b = nodeById.get(edge.toNodeId);
    if (!a || !b) return;

    const p1 = this.anchorPt(a, edge.fromAnchor);
    const p2 = this.anchorPt(b, edge.toAnchor);

    ctx.save();
    ctx.strokeStyle = edge.color || '#7FA6D8';
    ctx.lineWidth = edge.strokeWidth || 2;
    ctx.lineCap = 'round';
    if (edge.dashed) ctx.setLineDash([7, 5]);

    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    let orthoPts: ReturnType<typeof buildOrthogonalPoints> | null = null;
    if (edge.style === 'straight') {
      ctx.lineTo(p2.x, p2.y);
    } else if (edge.style === 'orthogonal') {
      orthoPts = buildOrthogonalPoints(p1.x, p1.y, edge.fromAnchor, p2.x, p2.y, edge.toAnchor);
      traceOrthogonalPoints(ctx, orthoPts, 8);
    } else {
      const n1 = this.anchorNorm(edge.fromAnchor);
      const n2 = this.anchorNorm(edge.toAnchor);
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const c = Math.max(44, Math.min(180, dist * 0.42));
      ctx.bezierCurveTo(p1.x + n1.nx * c, p1.y + n1.ny * c, p2.x + n2.nx * c, p2.y + n2.ny * c, p2.x, p2.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (edge.arrowEnd) {
      const n2 = this.anchorNorm(edge.toAnchor);
      const angle =
        edge.style === 'straight'
          ? Math.atan2(p2.y - p1.y, p2.x - p1.x)
          : Math.atan2(-n2.ny, -n2.nx);
      const len = 10;
      const spread = 0.46;
      ctx.fillStyle = edge.color || '#7FA6D8';
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - len * Math.cos(angle - spread), p2.y - len * Math.sin(angle - spread));
      ctx.lineTo(p2.x - len * Math.cos(angle + spread), p2.y - len * Math.sin(angle + spread));
      ctx.closePath();
      ctx.fill();
    }

    if (edge.label) {
      const mid = orthoPts ? orthogonalPointsMidpoint(orthoPts) : {x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2};
      const mx = mid.x;
      const my = mid.y;
      ctx.font = '12px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
      const tw = ctx.measureText(edge.label).width + 16;
      this.roundRectPath(ctx, mx - tw / 2, my - 11, tw, 22, 11);
      ctx.fillStyle = '#1B1D24';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#E2E9F5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(edge.label, mx, my);
    }
    ctx.restore();
  }

  private drawStroke(ctx: CanvasRenderingContext2D, s: WhiteboardStroke): void {
    if (!s.points || s.points.length < 2) return;
    ctx.save();
    ctx.globalAlpha = s.opacity ?? (s.tool === 'highlighter' ? 0.36 : 1);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length - 1; i++) {
      const mx = (s.points[i].x + s.points[i + 1].x) / 2;
      const my = (s.points[i].y + s.points[i + 1].y) / 2;
      ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, mx, my);
    }
    const last = s.points[s.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }

  private anchorPt(n: WhiteboardNode, side: AnchorSide): {x: number; y: number} {
    switch (side) {
      case 'top': return {x: n.x + n.width / 2, y: n.y};
      case 'right': return {x: n.x + n.width, y: n.y + n.height / 2};
      case 'bottom': return {x: n.x + n.width / 2, y: n.y + n.height};
      case 'left': return {x: n.x, y: n.y + n.height / 2};
    }
  }

  private anchorNorm(side: AnchorSide): {nx: number; ny: number} {
    switch (side) {
      case 'top': return {nx: 0, ny: -1};
      case 'right': return {nx: 1, ny: 0};
      case 'bottom': return {nx: 0, ny: 1};
      case 'left': return {nx: -1, ny: 0};
    }
  }

  private stickyFlatFill(key: StickyColorKey): string {
    return (STICKY_PALETTES[key] || STICKY_PALETTES.amber).flatFill;
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxW: number,
    lineH: number,
    maxH: number,
    align: 'left' | 'center' | 'right' = 'left',
    vAlign: 'top' | 'middle' | 'bottom' = 'top',
  ): void {
    const lines: string[] = [];
    const maxLines = Math.max(1, Math.floor(maxH / lineH));
    for (const para of text.split('\n')) {
      if (lines.length >= maxLines) break;
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          if (lines.length >= maxLines) {
            line = '';
            break;
          }
          line = ch;
        } else {
          line = test;
        }
      }
      if (lines.length < maxLines) {
        lines.push(line);
      }
    }
    const totalH = lines.length * lineH;
    let curY = y;
    if (vAlign === 'middle') {
      curY = y + Math.max(0, (maxH - totalH) / 2);
    } else if (vAlign === 'bottom') {
      curY = y + Math.max(0, maxH - totalH);
    }
    ctx.textBaseline = 'top';
    ctx.textAlign = align;
    const drawX = align === 'center' ? x + maxW / 2 : align === 'right' ? x + maxW : x;
    for (const ln of lines) {
      ctx.fillText(ln, drawX, curY);
      curY += lineH;
    }
  }

  private isPdfFileData(d?: FileNodeData | null): boolean {
    if (!d || d.isDir) return false;
    const isPdfExt =
      (d.ext || '').trim().toLowerCase() === 'pdf' || /\.pdf$/i.test(d.name || '');
    return isPdfExt && Boolean((d.assetId || '').trim() || (d.path || '').trim());
  }

  private async preloadNodeResources(
    nodes: WhiteboardNode[],
    pdfWidthForNode: (n: WhiteboardNode) => number,
  ): Promise<{
    imageMap: Map<string, HTMLImageElement>;
    notePreviewMap: Map<string, PreloadedNotePreview>;
  }> {
    const imageMap = new Map<string, HTMLImageElement>();
    const notePreviewMap = new Map<string, PreloadedNotePreview>();
    const tasks: Array<Promise<void>> = [];

    for (const n of nodes) {
      if (n.type === 'image' && n.data?.assetId) {
        tasks.push(
          (async () => {
            try {
              const url = await this.assetService.resolveUrl(n.data.assetId);
              const img = await this.loadImage(url);
              if (img) imageMap.set(n.id, img);
            } catch {
              // ignore missing asset
            }
          })(),
        );
      } else if (n.type === 'file' && this.isPdfFileData(n.data as FileNodeData)) {
        const d = n.data as FileNodeData;
        const targetWidth = pdfWidthForNode(n);
        tasks.push(
          (async () => {
            try {
              const img = await this.loadPdfPageImage(d, targetWidth);
              if (img) imageMap.set(n.id, img);
            } catch {
              // ignore unreadable PDF
            }
          })(),
        );
      } else if (n.type === 'note_ref') {
        const d = n.data as NoteRefNodeData;
        if (d?.noteId || d?.noteHash) {
          tasks.push(
            (async () => {
              try {
                const preview = await this.loadNotePreview(d);
                if (preview) notePreviewMap.set(n.id, preview);
              } catch {
                // fallback to node snapshot
              }
            })(),
          );
        }
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
    return {imageMap, notePreviewMap};
  }

  private async loadNotePreview(d: NoteRefNodeData): Promise<PreloadedNotePreview | null> {
    let match: NoteItem | undefined = d.noteId ? await db.get('note', d.noteId) : undefined;
    if (!match && d.noteHash) {
      const summaries = await db.getAllNoteSummaries();
      const hit = summaries.find((item) => item.hash === d.noteHash && !item.isDelete);
      if (hit?.id) {
        match = await db.get('note', hit.id);
      }
    }

    const raw = match ? (match.content || '') : (d.excerpt || '');
    const bounded = raw.length > 2400 ? raw.slice(0, 2400) : raw;
    const images = new Map<string, HTMLImageElement>();

    // 预加载前 2 张本地笔记内嵌图片（走 O(1) getFilesByHashes -> 同源 Blob URL，绝不污染画布）
    const hashMatches: string[] = [];
    const imgRe = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
    let m: RegExpExecArray | null;
    while ((m = imgRe.exec(bounded)) !== null && hashMatches.length < 2) {
      const target = (m[1] || '').trim().replace(/^<|>$/g, '');
      if (
        target &&
        !/^(https?:|data:|blob:|file:|racoon-asset:)/i.test(target) &&
        !hashMatches.includes(target)
      ) {
        hashMatches.push(target);
      }
    }

    if (hashMatches.length > 0) {
      const missingHashes = hashMatches.filter((h) => !this.noteImgUrlCache.has(h));
      if (missingHashes.length > 0) {
        try {
          const files = await db.getFilesByHashes(new Set(missingHashes));
          for (const f of files) {
            if (!f?.hash) continue;
            let blobUrl = '';
            if (f.data instanceof Blob && f.data.size > 0) {
              blobUrl = URL.createObjectURL(f.data);
            } else if (f.fileData?.base64) {
              const rawB64 = f.fileData.base64.includes('base64,')
                ? f.fileData.base64.split('base64,')[1]
                : f.fileData.base64;
              const bin = atob(rawB64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) {
                bytes[i] = bin.charCodeAt(i);
              }
              blobUrl = URL.createObjectURL(
                new Blob([bytes], {type: f.fileData.type || 'image/png'}),
              );
            }
            if (blobUrl) {
              this.noteImgUrlCache.set(f.hash, blobUrl);
              if (this.noteImgUrlCache.size > this.maxNoteImgCache) {
                const oldestKey = this.noteImgUrlCache.keys().next().value;
                if (oldestKey) {
                  const oldestUrl = this.noteImgUrlCache.get(oldestKey);
                  this.noteImgUrlCache.delete(oldestKey);
                  if (oldestUrl) URL.revokeObjectURL(oldestUrl);
                }
              }
            }
          }
        } catch {
          // ignore missing note image
        }
      }

      await Promise.all(
        hashMatches.map(async (h) => {
          const url = this.noteImgUrlCache.get(h);
          if (!url) return;
          const img = await this.loadImage(url);
          if (img) images.set(h, img);
        }),
      );
    }

    return {
      title: match?.title || d.title || i18nT('whiteboard.untitledNote'),
      content: bounded,
      updatedAt: match?.updateDate || match?.createDate || d.updatedAt || 0,
      totalChars: raw.trim().length,
      noteId: match?.id || d.noteId || 0,
      images,
    };
  }

  private drawNoteRefNode(
    ctx: CanvasRenderingContext2D,
    n: WhiteboardNode,
    d: NoteRefNodeData,
    preview?: PreloadedNotePreview,
  ): void {
    const r = 10;
    const title = preview?.title || d.title || i18nT('whiteboard.untitledNote');
    const content = preview?.content ?? d.excerpt ?? '';
    const noteImages = preview?.images;

    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, r);
    ctx.fillStyle = '#1F222A';
    ctx.fill();
    ctx.clip();

    const innerPadX = 16;
    const innerPadTop = 15;
    const contentX = n.x + innerPadX;
    const contentW = Math.max(24, n.width - innerPadX * 2);
    const maxY = n.y + n.height - 10;
    let curY = n.y + innerPadTop;

    // Document title
    ctx.fillStyle = '#F4F7FC';
    ctx.font = '700 13px -apple-system, "SF Pro Display", "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.truncateText(ctx, title, contentW), contentX, curY);
    curY += 20;

    // Subtle divider under title
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentX, curY);
    ctx.lineTo(contentX + contentW, curY);
    ctx.stroke();
    curY += 8;

    // Structured miniature Markdown preview lines (headings, code blocks, quotes, checklists, images, prose)
    const lines = content.split(/\r?\n/);
    let inCode = false;
    let codeBuf: string[] = [];

    const flushCodeBlock = () => {
      if (!codeBuf.length || curY >= maxY) {
        codeBuf = [];
        return;
      }
      const visibleLines = codeBuf.slice(0, 7);
      const boxH = Math.min(maxY - curY, visibleLines.length * 13 + 10);
      if (boxH >= 14) {
        ctx.save();
        this.roundRectPath(ctx, contentX, curY, contentW, boxH, 5);
        ctx.fillStyle = '#151821';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#A9C0DE';
        ctx.font = '400 9.2px ui-monospace, "SF Mono", Menlo, monospace';
        let cy = curY + 5;
        for (const cl of visibleLines) {
          if (cy + 10 > curY + boxH) break;
          ctx.fillText(this.truncateText(ctx, cl, contentW - 10), contentX + 6, cy);
          cy += 13;
        }
        ctx.restore();
        curY += boxH + 6;
      }
      codeBuf = [];
    };

    for (let i = 0; i < lines.length && curY < maxY; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (/^(?:```|~~~)/.test(trimmed)) {
        if (inCode) {
          flushCodeBlock();
          inCode = false;
        } else {
          inCode = true;
          codeBuf = [];
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(rawLine);
        continue;
      }
      if (!trimmed) {
        curY += 5;
        continue;
      }

      // Embedded image ![alt](hash)
      const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)$/);
      if (imgMatch) {
        const key = (imgMatch[2] || '').trim().replace(/^<|>$/g, '');
        const embeddedImg = noteImages?.get(key);
        if (embeddedImg && embeddedImg.naturalWidth > 0 && embeddedImg.naturalHeight > 0) {
          const availImgH = Math.min(132, maxY - curY);
          if (availImgH >= 24) {
            const ratio = Math.min(contentW / embeddedImg.naturalWidth, availImgH / embeddedImg.naturalHeight);
            const dw = Math.max(12, embeddedImg.naturalWidth * ratio);
            const dh = Math.max(12, embeddedImg.naturalHeight * ratio);
            ctx.save();
            this.roundRectPath(ctx, contentX, curY, dw, dh, 4);
            ctx.clip();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(embeddedImg, contentX, curY, dw, dh);
            ctx.restore();
            curY += dh + 7;
          }
          continue;
        }
      }

      // Heading
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const cleanHeading = this.stripInlineMarkdown(headingMatch[2]);
        const fs = level === 1 ? 11.8 : level === 2 ? 10.8 : 10;
        ctx.fillStyle = '#EEF3FA';
        ctx.font = `650 ${fs}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
        curY += this.drawMiniatureLines(ctx, cleanHeading, contentX, curY, contentW, fs + 4.5, maxY) + 3;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const quoteText = this.stripInlineMarkdown(trimmed.replace(/^>+\s*/, ''));
        ctx.fillStyle = 'rgba(182, 196, 218, 0.78)';
        ctx.font = '400 9.6px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        const usedH = this.drawMiniatureLines(ctx, quoteText, contentX + 8, curY, contentW - 8, 14, maxY);
        if (usedH > 0) {
          ctx.fillStyle = 'rgba(88, 166, 255, 0.65)';
          ctx.fillRect(contentX, curY + 1, 2, Math.max(10, usedH - 2));
          curY += usedH + 3;
        }
        continue;
      }

      // Task list or bullet list
      const taskMatch = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
      if (taskMatch) {
        const done = taskMatch[1].toLowerCase() === 'x';
        const itemText = this.stripInlineMarkdown(taskMatch[2]);
        ctx.fillStyle = done ? '#4AD2A2' : 'rgba(186, 198, 218, 0.55)';
        ctx.font = '600 9.6px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        ctx.fillText(done ? '☑' : '☐', contentX, curY);
        ctx.fillStyle = done ? 'rgba(186, 198, 218, 0.52)' : '#C8D3E4';
        ctx.font = '400 9.6px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        curY += this.drawMiniatureLines(ctx, itemText, contentX + 12, curY, contentW - 12, 14, maxY) + 2;
        continue;
      }

      const bulletMatch = trimmed.match(/^[-*+]\s+(.+)$/);
      if (bulletMatch) {
        const itemText = this.stripInlineMarkdown(bulletMatch[1]);
        ctx.fillStyle = '#7AA8E8';
        ctx.beginPath();
        ctx.arc(contentX + 3, curY + 5, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C8D3E4';
        ctx.font = '400 9.6px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        curY += this.drawMiniatureLines(ctx, itemText, contentX + 10, curY, contentW - 10, 14, maxY) + 2;
        continue;
      }

      // Regular paragraph / link line
      const plain = this.stripInlineMarkdown(trimmed);
      if (!plain) continue;
      const isUrlLine = /^https?:\/\/\S+$/i.test(plain);
      ctx.fillStyle = isUrlLine ? '#6DBBF8' : '#C8D3E4';
      ctx.font = '400 9.6px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
      curY += this.drawMiniatureLines(ctx, plain, contentX, curY, contentW, 14.2, maxY) + 3;
    }
    if (inCode) {
      flushCodeBlock();
    }

    // Gentle bottom fade into card surface
    const fadeH = Math.min(34, n.height * 0.16);
    const fadeGrad = ctx.createLinearGradient(0, n.y + n.height - fadeH, 0, n.y + n.height);
    fadeGrad.addColorStop(0, 'rgba(31, 34, 42, 0)');
    fadeGrad.addColorStop(1, '#1F222A');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(n.x, n.y + n.height - fadeH, n.width, fadeH);

    ctx.restore();

    // Clean 1px hairline border
    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, r);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private stripInlineMarkdown(text: string): string {
    return text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .trim();
  }

  private drawMiniatureLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxW: number,
    lineH: number,
    maxY: number,
  ): number {
    if (!text || y >= maxY) return 0;
    let curY = y;
    let line = '';
    for (const ch of text) {
      const next = line + ch;
      if (ctx.measureText(next).width > maxW && line) {
        ctx.fillText(line, x, curY);
        curY += lineH;
        if (curY + lineH * 0.6 > maxY) return curY - y;
        line = ch;
      } else {
        line = next;
      }
    }
    if (line && curY < maxY) {
      ctx.fillText(line, x, curY);
      curY += lineH;
    }
    return curY - y;
  }

  private formatShortDate(ts: number): string {
    const dt = new Date(ts);
    return `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
  }

  private async loadPdfPageImage(
    d: FileNodeData,
    width: number,
  ): Promise<HTMLImageElement | null> {
    const aid = (d.assetId || '').trim();
    const path = (d.path || '').trim();
    if (!aid && !path) return null;
    const page = Math.max(1, Math.round(d.lastPage || 1));
    const safeWidth = Math.max(240, Math.min(1600, Math.round(width)));
    const cacheKey = `${aid}::${path}::${page}::${safeWidth}`;

    let blobUrl = this.pdfPageUrlCache.get(cacheKey);
    if (blobUrl) {
      this.pdfPageUrlCache.delete(cacheKey);
      this.pdfPageUrlCache.set(cacheKey, blobUrl);
    } else {
      const rendered = await this.api.renderPdfPage(
        aid || undefined,
        path || undefined,
        page,
        safeWidth,
      );
      if (!rendered?.base64) return null;
      const mime = rendered.mime || 'image/jpeg';
      const bin = atob(rendered.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], {type: mime});
      blobUrl = URL.createObjectURL(blob);
      this.pdfPageUrlCache.set(cacheKey, blobUrl);
      if (this.pdfPageUrlCache.size > this.maxPdfPageCache) {
        const oldestKey = this.pdfPageUrlCache.keys().next().value;
        if (oldestKey) {
          const oldestUrl = this.pdfPageUrlCache.get(oldestKey);
          this.pdfPageUrlCache.delete(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
        }
      }
    }

    return this.loadImage(blobUrl);
  }

  private drawPdfNode(
    ctx: CanvasRenderingContext2D,
    n: WhiteboardNode,
    d: FileNodeData,
    img?: HTMLImageElement,
  ): void {
    const r = 10;
    const captionH = Math.min(30, Math.max(24, Math.round(n.height * 0.09)));
    const stageH = Math.max(32, n.height - captionH);
    const capY = n.y + stageH;
    const pageCount = Number(d.pageCount || 0);

    // Frameless rounded paper card clipped cleanly
    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, r);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = Math.min(n.width / img.naturalWidth, stageH / img.naturalHeight);
      const drawW = Math.max(1, img.naturalWidth * ratio);
      const drawH = Math.max(1, img.naturalHeight * ratio);
      const drawX = n.x + (n.width - drawW) / 2;
      const drawY = n.y + (stageH - drawH) / 2;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(n.x, n.y, n.width, stageH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } else {
      ctx.fillStyle = '#181B22';
      ctx.fillRect(n.x, n.y, n.width, stageH);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
      ctx.font = '600 12px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PDF', n.x + n.width / 2, n.y + stageH / 2);
    }

    // Ultra-slim single-line bottom caption
    ctx.fillStyle = '#1B1E26';
    ctx.fillRect(n.x, capY, n.width, captionH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(n.x, capY + 0.5);
    ctx.lineTo(n.x + n.width, capY + 0.5);
    ctx.stroke();

    const curPage = Math.max(1, Math.min(Math.max(1, pageCount), Math.round(d.lastPage || 1)));
    const pageLabel = pageCount > 0 ? (curPage > 1 ? `${curPage}/${pageCount}` : i18nT('whiteboard.file.pagesCount', {count: pageCount})) : '';
    let rightReserved = 0;
    if (pageLabel) {
      ctx.font = '500 10px ui-monospace, "SF Mono", Menlo, monospace';
      rightReserved = Math.ceil(ctx.measureText(pageLabel).width) + 10;
      ctx.fillStyle = 'rgba(154, 168, 190, 0.65)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(pageLabel, n.x + n.width - 11, capY + captionH / 2 + 0.5);
    }

    const nameMaxW = Math.max(20, n.width - 22 - rightReserved);
    ctx.fillStyle = 'rgba(232, 238, 248, 0.88)';
    ctx.font = '500 11.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      this.truncateText(ctx, d.name || i18nT('whiteboard.untitledPdf'), nameMaxW),
      n.x + 11,
      capY + captionH / 2 + 0.5,
    );

    ctx.restore();

    // Clean 1px hairline border
    ctx.save();
    this.roundRectPath(ctx, n.x, n.y, n.width, n.height, r);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
    if (ctx.measureText(text).width <= maxW) return text;
    const ellipsis = '…';
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxW) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return text.slice(0, Math.max(1, lo)) + ellipsis;
  }

  private formatFileSize(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  private loadImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }
}
