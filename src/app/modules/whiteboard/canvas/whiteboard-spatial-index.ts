import {
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardStroke,
} from '../whiteboard.types';

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const CELL_SIZE = 512;

function cellKey(cx: number, cy: number): number {
  // Cantor-safe packed 2D integer key (supports coords up to +/- 16M px)
  return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
}

export class WhiteboardSpatialIndex {
  nodeById = new Map<string, WhiteboardNode>();
  edgesByNodeId = new Map<string, WhiteboardEdge[]>();
  strokeBounds = new Map<string, WorldRect>();

  private grid = new Map<number, WhiteboardNode[]>();
  private lastNodesRef: WhiteboardNode[] | null = null;
  private lastEdgesRef: WhiteboardEdge[] | null = null;
  private lastStrokesRef: WhiteboardStroke[] | null = null;

  sync(
    nodes: WhiteboardNode[],
    edges: WhiteboardEdge[],
    strokes: WhiteboardStroke[],
    force = false,
  ): void {
    if (force || nodes !== this.lastNodesRef) {
      this.rebuildNodes(nodes);
      this.lastNodesRef = nodes;
    }
    if (force || edges !== this.lastEdgesRef) {
      this.rebuildEdges(edges);
      this.lastEdgesRef = edges;
    }
    if (force || strokes !== this.lastStrokesRef) {
      this.rebuildStrokes(strokes);
      this.lastStrokesRef = strokes;
    }
  }

  private rebuildNodes(nodes: WhiteboardNode[]): void {
    this.nodeById.clear();
    this.grid.clear();

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      this.nodeById.set(n.id, n);
      const x0 = Math.floor(n.x / CELL_SIZE);
      const y0 = Math.floor(n.y / CELL_SIZE);
      const x1 = Math.floor((n.x + n.width) / CELL_SIZE);
      const y1 = Math.floor((n.y + n.height) / CELL_SIZE);
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const key = cellKey(cx, cy);
          let bucket = this.grid.get(key);
          if (!bucket) {
            bucket = [];
            this.grid.set(key, bucket);
          }
          bucket.push(n);
        }
      }
    }
  }

  private rebuildEdges(edges: WhiteboardEdge[]): void {
    this.edgesByNodeId.clear();
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      let a = this.edgesByNodeId.get(e.fromNodeId);
      if (!a) {
        a = [];
        this.edgesByNodeId.set(e.fromNodeId, a);
      }
      a.push(e);

      if (e.toNodeId !== e.fromNodeId) {
        let b = this.edgesByNodeId.get(e.toNodeId);
        if (!b) {
          b = [];
          this.edgesByNodeId.set(e.toNodeId, b);
        }
        b.push(e);
      }
    }
  }

  private rebuildStrokes(strokes: WhiteboardStroke[]): void {
    const next = new Map<string, WorldRect>();
    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      const existing = this.strokeBounds.get(s.id);
      if (existing && s.points.length > 0) {
        next.set(s.id, existing);
        continue;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const pad = s.width * 0.6 + 2;
      for (let j = 0; j < s.points.length; j++) {
        const p = s.points[j];
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      if (minX <= maxX) {
        next.set(s.id, {
          minX: minX - pad,
          minY: minY - pad,
          maxX: maxX + pad,
          maxY: maxY + pad,
        });
      }
    }
    this.strokeBounds = next;
  }

  queryRect(rect: WorldRect, limit?: number): WhiteboardNode[] {
    const x0 = Math.floor(rect.minX / CELL_SIZE);
    const y0 = Math.floor(rect.minY / CELL_SIZE);
    const x1 = Math.floor(rect.maxX / CELL_SIZE);
    const y1 = Math.floor(rect.maxY / CELL_SIZE);

    // If query spans too many cells (extreme zoom out), fall back to direct linear scan
    const cellCount = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (cellCount > 400 && this.lastNodesRef) {
      const out: WhiteboardNode[] = [];
      const arr = this.lastNodesRef;
      for (let i = 0; i < arr.length; i++) {
        const n = arr[i];
        if (
          n.x <= rect.maxX &&
          n.x + n.width >= rect.minX &&
          n.y <= rect.maxY &&
          n.y + n.height >= rect.minY
        ) {
          out.push(n);
          if (limit && out.length >= limit) break;
        }
      }
      return out;
    }

    const seen = new Set<string>();
    const out: WhiteboardNode[] = [];
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const bucket = this.grid.get(cellKey(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const n = bucket[i];
          if (seen.has(n.id)) continue;
          if (
            n.x <= rect.maxX &&
            n.x + n.width >= rect.minX &&
            n.y <= rect.maxY &&
            n.y + n.height >= rect.minY
          ) {
            seen.add(n.id);
            out.push(n);
            if (limit && out.length >= limit) return out;
          }
        }
      }
    }
    return out;
  }

  hitTestPoint(wx: number, wy: number): WhiteboardNode | null {
    const cx = Math.floor(wx / CELL_SIZE);
    const cy = Math.floor(wy / CELL_SIZE);
    const bucket = this.grid.get(cellKey(cx, cy));
    if (!bucket || !bucket.length) return null;

    let topNode: WhiteboardNode | null = null;
    for (let i = 0; i < bucket.length; i++) {
      const n = bucket[i];
      const topPad = n.type === 'frame' ? 16 : 0;
      if (wx >= n.x && wx <= n.x + n.width && wy >= n.y - topPad && wy <= n.y + n.height) {
        if (!topNode || n.zIndex >= topNode.zIndex) {
          topNode = n;
        }
      }
    }
    return topNode;
  }

  queryVisibleEdges(visibleNodes: WhiteboardNode[], allEdges: WhiteboardEdge[]): WhiteboardEdge[] {
    if (!allEdges.length || !visibleNodes.length) return [];
    const seen = new Set<string>();
    const out: WhiteboardEdge[] = [];
    for (let i = 0; i < visibleNodes.length; i++) {
      const list = this.edgesByNodeId.get(visibleNodes[i].id);
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const e = list[j];
        if (!seen.has(e.id)) {
          seen.add(e.id);
          out.push(e);
        }
      }
    }
    return out;
  }
}
