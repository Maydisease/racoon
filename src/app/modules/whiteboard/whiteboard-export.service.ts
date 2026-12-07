import {Injectable} from '@angular/core';
import {save} from '@tauri-apps/api/dialog';
import {writeBinaryFile} from '@tauri-apps/api/fs';
import {Invoke} from '../../share/services/invokeInterface.service';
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

@Injectable({providedIn: 'root'})
export class WhiteboardExportService {
  constructor(private assetService: WhiteboardAssetService) {}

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
      minY = Math.min(minY, n.y - (n.type === 'frame' ? 16 : 0));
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
        switch (k) {
          case 'rose': return '#5C2A3B';
          case 'mint': return '#1F4B3E';
          case 'sky': return '#1E3C5C';
          case 'violet': return '#3B2B5C';
          case 'slate': return '#343A47';
          default: return '#5C4A1F';
        }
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
      const imageMap = new Map<string, HTMLImageElement>();
      for (const n of nodes) {
        if (n.type === 'image' && n.data?.assetId) {
          try {
            const url = await this.assetService.resolveUrl(n.data.assetId);
            const img = await this.loadImage(url);
            if (img) imageMap.set(n.id, img);
          } catch {
            // ignore
          }
        }
      }

      const sortedNodes = [...nodes].sort((a, b) => a.zIndex - b.zIndex);
      for (const n of sortedNodes.filter((item) => item.type === 'frame')) {
        this.drawFrame(ctx, n);
      }
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      for (const e of edges) {
        this.drawEdge(ctx, e, nodeById);
      }
      for (const n of sortedNodes.filter((item) => item.type !== 'frame')) {
        this.drawNode(ctx, n, imageMap.get(n.id));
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
      minY = Math.min(minY, n.y - (n.type === 'frame' ? 20 : 0));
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

    // Preload images
    const imageMap = new Map<string, HTMLImageElement>();
    for (const n of nodes) {
      if (n.type === 'image' && n.data?.assetId) {
        try {
          const url = await this.assetService.resolveUrl(n.data.assetId);
          const img = await this.loadImage(url);
          if (img) imageMap.set(n.id, img);
        } catch {
          // ignore missing asset
        }
      }
    }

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
      this.drawNode(ctx, n, imageMap.get(n.id));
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

    const title = d.title || '未命名分组';
    ctx.font = '600 12.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
    const tw = Math.min(n.width - 40, ctx.measureText(title).width + 28);
    this.roundRectPath(ctx, n.x + 14, n.y - 14, tw, 24, 8);
    ctx.fillStyle = '#22252E';
    ctx.fill();
    ctx.strokeStyle = d.border || 'rgba(148,163,184,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = d.accent || '#94A3B8';
    ctx.beginPath();
    ctx.arc(n.x + 25, n.y - 2, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#E7EEF8';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, n.x + 34, n.y - 2, tw - 24);
    ctx.restore();
  }

  private drawNode(
    ctx: CanvasRenderingContext2D,
    n: WhiteboardNode,
    img?: HTMLImageElement,
  ): void {
    ctx.save();
    switch (n.type) {
      case 'sticky': {
        const d = n.data as StickyNodeData;
        const pal = STICKY_PALETTES[(d.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber;
        this.roundRectPath(ctx, n.x, n.y, n.width, n.height, 12);
        ctx.fillStyle = this.stickyFlatFill(pal.key);
        ctx.fill();
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.text;
        ctx.font = `${d.fontSize || 15}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
        this.drawWrappedText(
          ctx,
          d.text || '',
          n.x + 16,
          n.y + 18,
          n.width - 32,
          (d.fontSize || 15) * 1.55,
          n.height - 34,
          d.textAlign || 'left',
          d.verticalAlign || 'top',
        );
        break;
      }
      case 'text': {
        const d = n.data as TextNodeData;
        ctx.fillStyle = d.color || '#EDF2FA';
        ctx.font = `${d.fontWeight === 'bold' ? '650' : '400'} ${d.fontSize || 20}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
        this.drawWrappedText(
          ctx,
          d.text || '',
          n.x + 8,
          n.y + 8,
          n.width - 16,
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
        ctx.fillStyle = d.fill || 'rgba(56,139,253,0.22)';
        ctx.fill();
        if (d.strokeStyle === 'dashed') ctx.setLineDash([7, 5]);
        ctx.strokeStyle = d.stroke || '#5CB8F6';
        ctx.lineWidth = d.strokeWidth || 2;
        ctx.stroke();
        ctx.setLineDash([]);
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
        this.drawCardChrome(ctx, n, d.title || 'Markdown 卡片', d.accent || '#5CB8F6');
        ctx.fillStyle = '#D7E0EE';
        ctx.font = '13px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        this.drawWrappedText(ctx, d.markdown || '', n.x + 14, n.y + 48, n.width - 28, 21, n.height - 60);
        break;
      }
      case 'link': {
        const d = n.data as LinkNodeData;
        this.drawCardChrome(ctx, n, d.title || '网页链接', d.accent || '#4AD2A2');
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
        this.drawCardChrome(ctx, n, `笔记 · ${d.title || '未关联'}`, d.accent || '#F39A56');
        ctx.fillStyle = '#D2DCEB';
        ctx.font = '12.5px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
        this.drawWrappedText(ctx, d.excerpt || '', n.x + 14, n.y + 48, n.width - 28, 20, n.height - 60);
        break;
      }
      case 'checklist': {
        const d = n.data as ChecklistNodeData;
        this.drawCardChrome(ctx, n, d.title || '待办清单', d.accent || '#4AD2A2');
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
        this.drawCardChrome(ctx, n, `${d.title || '代码片段'} (${d.language || 'ts'})`, d.accent || '#A78BFA', '#171921');
        ctx.fillStyle = '#DCE5F2';
        ctx.font = '12px ui-monospace, "SF Mono", Menlo, monospace';
        this.drawWrappedText(ctx, d.code || '', n.x + 14, n.y + 48, n.width - 28, 19, n.height - 58);
        break;
      }
      case 'file': {
        const d = n.data as FileNodeData;
        const tag = d.isDir ? '文件夹' : (d.ext ? d.ext.toUpperCase() : 'FILE');
        this.drawCardChrome(ctx, n, `[${tag}] ${d.name || '本地文件'}`, d.accent || '#5CB8F6');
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
          `📍 ${d.title || '高德地图'}${total ? ` (${total} 标注)` : ''}`,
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
            ctx.fillText(mk.title || `标记 ${idx + 1}`, px + 10, py, 120);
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
        this.drawCardChrome(ctx, n, d.title || '轻表格', d.accent || '#4AD2A2', '#1A1E26');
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
        this.drawCardChrome(ctx, n, d.title || '时间轴', d.accent || '#5CB8F6', '#191D25');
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
        this.drawCardChrome(ctx, n, `🌐 ${d.title || '网页嵌入'}`, d.accent || '#38BDF8', '#161A22');
        ctx.fillStyle = '#7DD3FC';
        ctx.font = '12px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(d.url || '未设置网址', n.x + 14, n.y + 52, n.width - 28);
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
    switch (key) {
      case 'rose': return '#371D26';
      case 'mint': return '#183029';
      case 'sky': return '#18293B';
      case 'violet': return '#28203B';
      case 'slate': return '#242831';
      default: return '#372D17';
    }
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

  private loadImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }
}
