import {
  AnchorSide,
  ImageNodeData,
  STICKY_PALETTES,
  StickyColorKey,
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardStroke,
  WhiteboardViewport,
} from '../whiteboard.types';
import {WorldRect} from './whiteboard-spatial-index';

export interface SnapGuide {
  orientation: 'v' | 'h';
  pos: number;
  start: number;
  end: number;
}

export interface LiveDragEdge {
  edge: WhiteboardEdge;
  p1: {x: number; y: number};
  p2: {x: number; y: number};
  selected: boolean;
}

export interface LaserTrailPoint {
  x: number;
  y: number;
  time: number;
  breakBefore?: boolean;
}

function anchorNormal(side: AnchorSide): {nx: number; ny: number} {
  switch (side) {
    case 'top': return {nx: 0, ny: -1};
    case 'right': return {nx: 1, ny: 0};
    case 'bottom': return {nx: 0, ny: 1};
    case 'left': return {nx: -1, ny: 0};
  }
}

export interface OrthogonalPoint {
  x: number;
  y: number;
}

function cleanOrthogonalPoints(raw: OrthogonalPoint[]): OrthogonalPoint[] {
  const dedup: OrthogonalPoint[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      dedup.push(p);
    }
  }
  if (dedup.length <= 2) return dedup;

  const out: OrthogonalPoint[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
    const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
    if (sameX || sameY) continue;
    out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

/**
 * Computes clean, non-backtracking orthogonal (SmoothStep) routing vertices between two anchors.
 * Eliminates fixed-stub overshoot / T-shaped tails when the axial gap is smaller than the stub length.
 */
export function buildOrthogonalPoints(
  x1: number,
  y1: number,
  s1: AnchorSide,
  x2: number,
  y2: number,
  s2: AnchorSide,
  offset = 24,
): OrthogonalPoint[] {
  const n1 = anchorNormal(s1);
  const n2 = anchorNormal(s2);
  const h1 = s1 === 'left' || s1 === 'right';
  const h2 = s2 === 'left' || s2 === 'right';
  const dx = x2 - x1;
  const dy = y2 - y1;

  let raw: OrthogonalPoint[];

  if (!h1 && !h2) {
    // Both vertical (top / bottom)
    if (s1 === s2) {
      const outerY = n1.ny > 0 ? Math.max(y1, y2) + offset : Math.min(y1, y2) - offset;
      raw = [
        {x: x1, y: y1},
        {x: x1, y: outerY},
        {x: x2, y: outerY},
        {x: x2, y: y2},
      ];
    } else {
      const gap = dy * n1.ny;
      if (gap > 0) {
        const midY = (y1 + y2) * 0.5;
        raw = [
          {x: x1, y: y1},
          {x: x1, y: midY},
          {x: x2, y: midY},
          {x: x2, y: y2},
        ];
      } else {
        const e1y = y1 + n1.ny * offset;
        const e2y = y2 + n2.ny * offset;
        const midX =
          Math.abs(dx) >= offset * 2
            ? (x1 + x2) * 0.5
            : dx >= 0
              ? Math.max(x1, x2) + 48
              : Math.min(x1, x2) - 48;
        raw = [
          {x: x1, y: y1},
          {x: x1, y: e1y},
          {x: midX, y: e1y},
          {x: midX, y: e2y},
          {x: x2, y: e2y},
          {x: x2, y: y2},
        ];
      }
    }
  } else if (h1 && h2) {
    // Both horizontal (left / right)
    if (s1 === s2) {
      const outerX = n1.nx > 0 ? Math.max(x1, x2) + offset : Math.min(x1, x2) - offset;
      raw = [
        {x: x1, y: y1},
        {x: outerX, y: y1},
        {x: outerX, y: y2},
        {x: x2, y: y2},
      ];
    } else {
      const gap = dx * n1.nx;
      if (gap > 0) {
        const midX = (x1 + x2) * 0.5;
        raw = [
          {x: x1, y: y1},
          {x: midX, y: y1},
          {x: midX, y: y2},
          {x: x2, y: y2},
        ];
      } else {
        const e1x = x1 + n1.nx * offset;
        const e2x = x2 + n2.nx * offset;
        const midY =
          Math.abs(dy) >= offset * 2
            ? (y1 + y2) * 0.5
            : dy >= 0
              ? Math.max(y1, y2) + 48
              : Math.min(y1, y2) - 48;
        raw = [
          {x: x1, y: y1},
          {x: e1x, y: y1},
          {x: e1x, y: midY},
          {x: e2x, y: midY},
          {x: e2x, y: y2},
          {x: x2, y: y2},
        ];
      }
    }
  } else if (h1 && !h2) {
    // Horizontal source -> vertical target
    const srcForward = dx * n1.nx > 0;
    const tgtForward = (y1 - y2) * n2.ny > 0;
    if (srcForward && tgtForward) {
      raw = [
        {x: x1, y: y1},
        {x: x2, y: y1},
        {x: x2, y: y2},
      ];
    } else if (srcForward && !tgtForward) {
      const turnX = dx * n1.nx > offset ? (x1 + x2) * 0.5 : x1 + n1.nx * offset;
      const e2y = y2 + n2.ny * offset;
      raw = [
        {x: x1, y: y1},
        {x: turnX, y: y1},
        {x: turnX, y: e2y},
        {x: x2, y: e2y},
        {x: x2, y: y2},
      ];
    } else if (!srcForward && tgtForward) {
      const e1x = x1 + n1.nx * offset;
      const turnY = (y1 - y2) * n2.ny > offset ? (y1 + y2) * 0.5 : y2 + n2.ny * offset;
      raw = [
        {x: x1, y: y1},
        {x: e1x, y: y1},
        {x: e1x, y: turnY},
        {x: x2, y: turnY},
        {x: x2, y: y2},
      ];
    } else {
      const e1x = x1 + n1.nx * offset;
      const e2y = y2 + n2.ny * offset;
      raw = [
        {x: x1, y: y1},
        {x: e1x, y: y1},
        {x: e1x, y: e2y},
        {x: x2, y: e2y},
        {x: x2, y: y2},
      ];
    }
  } else {
    // Vertical source -> horizontal target
    const srcForward = dy * n1.ny > 0;
    const tgtForward = (x1 - x2) * n2.nx > 0;
    if (srcForward && tgtForward) {
      raw = [
        {x: x1, y: y1},
        {x: x1, y: y2},
        {x: x2, y: y2},
      ];
    } else if (srcForward && !tgtForward) {
      const turnY = dy * n1.ny > offset ? (y1 + y2) * 0.5 : y1 + n1.ny * offset;
      const e2x = x2 + n2.nx * offset;
      raw = [
        {x: x1, y: y1},
        {x: x1, y: turnY},
        {x: e2x, y: turnY},
        {x: e2x, y: y2},
        {x: x2, y: y2},
      ];
    } else if (!srcForward && tgtForward) {
      const e1y = y1 + n1.ny * offset;
      const turnX = (x1 - x2) * n2.nx > offset ? (x1 + x2) * 0.5 : x2 + n2.nx * offset;
      raw = [
        {x: x1, y: y1},
        {x: x1, y: e1y},
        {x: turnX, y: e1y},
        {x: turnX, y: y2},
        {x: x2, y: y2},
      ];
    } else {
      const e1y = y1 + n1.ny * offset;
      const e2x = x2 + n2.nx * offset;
      raw = [
        {x: x1, y: y1},
        {x: x1, y: e1y},
        {x: e2x, y: e1y},
        {x: e2x, y: y2},
        {x: x2, y: y2},
      ];
    }
  }

  return cleanOrthogonalPoints(raw);
}

export function orthogonalPointsToSvgPath(pts: OrthogonalPoint[], radius = 8): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  if (pts.length === 2 || radius <= 0) {
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x} ${pts[i].y}`;
    return d;
  }

  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    const r = Math.min(radius, len1 * 0.5, len2 * 0.5);
    if (r < 0.5) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const sx = curr.x - (dx1 / len1) * r;
    const sy = curr.y - (dy1 / len1) * r;
    const ex = curr.x + (dx2 / len2) * r;
    const ey = curr.y + (dy2 / len2) * r;
    d += ` L ${sx} ${sy} Q ${curr.x} ${curr.y} ${ex} ${ey}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export function traceOrthogonalPoints(
  ctx: CanvasRenderingContext2D,
  pts: OrthogonalPoint[],
  radius = 8,
): void {
  if (!pts.length) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2 || radius <= 0) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    return;
  }

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    const r = Math.min(radius, len1 * 0.5, len2 * 0.5);
    if (r < 0.5) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }
    const sx = curr.x - (dx1 / len1) * r;
    const sy = curr.y - (dy1 / len1) * r;
    const ex = curr.x + (dx2 / len2) * r;
    const ey = curr.y + (dy2 / len2) * r;
    ctx.lineTo(sx, sy);
    ctx.quadraticCurveTo(curr.x, curr.y, ex, ey);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

export function orthogonalPointsMidpoint(pts: OrthogonalPoint[]): OrthogonalPoint {
  if (!pts.length) return {x: 0, y: 0};
  if (pts.length === 1) return pts[0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (total < 1e-3) return pts[0];
  const half = total * 0.5;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + seg >= half) {
      const t = seg > 0 ? (half - acc) / seg : 0;
      return {
        x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
        y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
      };
    }
    acc += seg;
  }
  return pts[pts.length - 1];
}

/**
 * Draws actively dragged/resized edges directly on Canvas 2D (#worldCanvasRef, z-index 1 — same visual layer as SVG edges).
 * Avoids mutating SVG paths inside 2D-transformed .wb-world during drag/resize, eliminating full-world repaints on heavy boards!
 */
export function drawLiveEdgesLayer(
  ctx: CanvasRenderingContext2D,
  liveEdges: LiveDragEdge[],
  vp: WhiteboardViewport,
  dpr: number,
  clearFirst: boolean,
  stageW: number,
  stageH: number,
): void {
  if (clearFirst) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  const scaleX = stageW > 0 && ctx.canvas.width > 0 ? ctx.canvas.width / stageW : dpr;
  const scaleY = stageH > 0 && ctx.canvas.height > 0 ? ctx.canvas.height / stageH : dpr;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  if (!liveEdges.length) return;

  ctx.save();
  ctx.translate(vp.x, vp.y);
  ctx.scale(vp.zoom, vp.zoom);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < liveEdges.length; i++) {
    const {edge, p1, p2, selected} = liveEdges[i];
    const strokeColor = selected ? '#60A5FA' : edge.color;
    const strokeW = selected ? edge.strokeWidth + 0.8 : edge.strokeWidth;

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeW;
    ctx.setLineDash(edge.dashed ? [7, 5] : []);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);

    if (edge.style === 'straight') {
      ctx.lineTo(p2.x, p2.y);
    } else {
      const n1 = anchorNormal(edge.fromAnchor);
      const n2 = anchorNormal(edge.toAnchor);
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (edge.style === 'orthogonal') {
        const pts = buildOrthogonalPoints(p1.x, p1.y, edge.fromAnchor, p2.x, p2.y, edge.toAnchor);
        traceOrthogonalPoints(ctx, pts, 8);
      } else {
        const c = Math.max(44, Math.min(180, dist * 0.42));
        ctx.bezierCurveTo(
          p1.x + n1.nx * c,
          p1.y + n1.ny * c,
          p2.x + n2.nx * c,
          p2.y + n2.ny * c,
          p2.x,
          p2.y,
        );
      }
    }
    ctx.stroke();

    if (edge.arrowEnd) {
      ctx.setLineDash([]);
      let angle: number;
      if (edge.style === 'straight') {
        angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      } else {
        const n2 = anchorNormal(edge.toAnchor);
        angle = Math.atan2(-n2.ny, -n2.nx);
      }
      const len = 10;
      const spread = 0.46;
      const ax = p2.x - len * Math.cos(angle - spread);
      const ay = p2.y - len * Math.sin(angle - spread);
      const bx = p2.x - len * Math.cos(angle + spread);
      const by = p2.y - len * Math.sin(angle + spread);
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.setLineDash([]);
  ctx.restore();
}

function stickyFlatFill(key?: string): string {
  return (STICKY_PALETTES[(key as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber).flatFill;
}

function nodeLodFill(n: WhiteboardNode, surface?: string): string {
  if (surface && n.type !== 'sticky' && n.type !== 'frame' && n.type !== 'shape' && n.type !== 'text') return surface;
  switch (n.type) {
    case 'sticky': return n.data?.fill === 'transparent' ? 'transparent' : (n.data?.fill || stickyFlatFill(n.data?.color));
    case 'frame': return n.data?.tint || 'rgba(148,163,184,0.08)';
    case 'shape': return n.data?.fill === 'transparent' ? 'transparent' : (n.data?.fill || 'rgba(56,139,253,0.22)');
    case 'image': return '#2A2E39';
    case 'markdown': return '#222630';
    case 'note_ref': return '#272529';
    case 'checklist': return '#21262D';
    case 'code': return '#171921';
    case 'link': return '#21262F';
    case 'file': return '#1F2430';
    case 'map': return '#1A2230';
    case 'table': return '#1B2029';
    case 'timeline': return '#1B202B';
    case 'embed': return '#171C26';
    case 'text': return n.data?.fill && n.data.fill !== 'transparent' ? n.data.fill : 'transparent';
    default: return '#252831';
  }
}

function nodeLodStroke(n: WhiteboardNode): string {
  switch (n.type) {
    case 'sticky': {
      if (n.data?.stroke === 'transparent') return 'transparent';
      if (n.data?.stroke) return n.data.stroke;
      const pal = STICKY_PALETTES[(n.data?.color as StickyColorKey) || 'amber'];
      return pal ? pal.border : 'rgba(245,198,86,0.34)';
    }
    case 'frame': return n.data?.border || 'rgba(148,163,184,0.32)';
    case 'shape': return n.data?.stroke === 'transparent' ? 'transparent' : (n.data?.stroke || '#5CB8F6');
    case 'text': return n.data?.stroke && n.data.stroke !== 'transparent' ? n.data.stroke : 'transparent';
    case 'note_ref': return 'rgba(243,154,86,0.42)';
    case 'markdown': return 'rgba(92,184,246,0.32)';
    case 'checklist': return 'rgba(74,210,162,0.32)';
    case 'code': return 'rgba(167,139,250,0.32)';
    case 'link': return 'rgba(74,210,162,0.28)';
    case 'file': return n.data?.accent || 'rgba(92,184,246,0.34)';
    case 'map': return n.data?.accent || 'rgba(59,130,246,0.45)';
    case 'table': return 'rgba(74,210,162,0.32)';
    case 'timeline': return n.data?.accent || 'rgba(92,184,246,0.36)';
    case 'embed': return 'rgba(56,189,248,0.32)';
    default: return 'rgba(255,255,255,0.14)';
  }
}

function anchorPoint(n: WhiteboardNode, side: AnchorSide): {x: number; y: number} {
  switch (side) {
    case 'top': return {x: n.x + n.width * 0.5, y: n.y};
    case 'right': return {x: n.x + n.width, y: n.y + n.height * 0.5};
    case 'bottom': return {x: n.x + n.width * 0.5, y: n.y + n.height};
    case 'left': return {x: n.x, y: n.y + n.height * 0.5};
  }
}

/**
 * Draws non-DOM visible nodes and edges onto the world Canvas 2D layer when visible count exceeds DOM_BUDGET.
 * Optimized for 10,000+ simultaneous visible cards at 60–120 FPS in WKWebView.
 */
export function drawWorldLodLayer(
  ctx: CanvasRenderingContext2D,
  nodes: WhiteboardNode[],
  edges: WhiteboardEdge[],
  domNodeIds: Set<string>,
  nodeById: Map<string, WhiteboardNode>,
  vp: WhiteboardViewport,
  stageW: number,
  stageH: number,
  dpr: number,
  culledNodes?: WhiteboardNode[],
  culledEdges?: WhiteboardEdge[],
  surface?: string,
  ink?: string,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const scaleX = stageW > 0 && ctx.canvas.width > 0 ? ctx.canvas.width / stageW : dpr;
  const scaleY = stageH > 0 && ctx.canvas.height > 0 ? ctx.canvas.height / stageH : dpr;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  const drawNodes = culledNodes ?? nodes;
  const drawEdges = culledEdges ?? edges;
  if (!drawNodes.length) return;

  const zoom = vp.zoom;
  const vpMinX = -vp.x / zoom - 60 / zoom;
  const vpMinY = -vp.y / zoom - 60 / zoom;
  const vpMaxX = (stageW - vp.x) / zoom + 60 / zoom;
  const vpMaxY = (stageH - vp.y) / zoom + 60 / zoom;

  ctx.save();
  ctx.translate(vp.x, vp.y);
  ctx.scale(zoom, zoom);

  // Edges pass: rich per-edge rendering (color, curve/orthogonal, dash, arrowheads) for normal/medium boards;
  // batched single-path fast pass only for massive >320-edge graphs.
  if (drawEdges.length && zoom >= 0.16) {
    if (drawEdges.length <= 320) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < drawEdges.length; i++) {
        const e = drawEdges[i];
        if (domNodeIds.has(e.fromNodeId) && domNodeIds.has(e.toNodeId)) continue;
        const a = nodeById.get(e.fromNodeId);
        const b = nodeById.get(e.toNodeId);
        if (!a || !b) continue;
        const p1 = anchorPoint(a, e.fromAnchor);
        const p2 = anchorPoint(b, e.toAnchor);
        if (
          Math.max(p1.x, p2.x) < vpMinX ||
          Math.min(p1.x, p2.x) > vpMaxX ||
          Math.max(p1.y, p2.y) < vpMinY ||
          Math.min(p1.y, p2.y) > vpMaxY
        ) {
          continue;
        }
        const strokeColor = e.color || 'rgba(127, 166, 216, 0.72)';
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(1.2, e.strokeWidth || 2);
        ctx.setLineDash(e.dashed ? [7, 5] : []);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        if (e.style === 'straight') {
          ctx.lineTo(p2.x, p2.y);
        } else if (e.style === 'orthogonal') {
          const pts = buildOrthogonalPoints(p1.x, p1.y, e.fromAnchor, p2.x, p2.y, e.toAnchor);
          traceOrthogonalPoints(ctx, pts, 8);
        } else {
          const n1 = anchorNormal(e.fromAnchor);
          const n2 = anchorNormal(e.toAnchor);
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const c = Math.max(44, Math.min(180, dist * 0.42));
          ctx.bezierCurveTo(
            p1.x + n1.nx * c,
            p1.y + n1.ny * c,
            p2.x + n2.nx * c,
            p2.y + n2.ny * c,
            p2.x,
            p2.y,
          );
        }
        ctx.stroke();

        if (e.arrowEnd) {
          ctx.setLineDash([]);
          let angle: number;
          if (e.style === 'straight') {
            angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          } else {
            const n2 = anchorNormal(e.toAnchor);
            angle = Math.atan2(-n2.ny, -n2.nx);
          }
          const len = 10;
          const spread = 0.46;
          ctx.fillStyle = strokeColor;
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y);
          ctx.lineTo(p2.x - len * Math.cos(angle - spread), p2.y - len * Math.sin(angle - spread));
          ctx.lineTo(p2.x - len * Math.cos(angle + spread), p2.y - len * Math.sin(angle + spread));
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.setLineDash([]);
    } else {
      ctx.lineWidth = Math.max(1.2, 1.8);
      ctx.strokeStyle = 'rgba(127, 166, 216, 0.55)';
      ctx.beginPath();
      for (let i = 0; i < drawEdges.length; i++) {
        const e = drawEdges[i];
        if (domNodeIds.has(e.fromNodeId) && domNodeIds.has(e.toNodeId)) continue;
        const a = nodeById.get(e.fromNodeId);
        const b = nodeById.get(e.toNodeId);
        if (!a || !b) continue;
        const p1 = anchorPoint(a, e.fromAnchor);
        const p2 = anchorPoint(b, e.toAnchor);
        if (
          Math.max(p1.x, p2.x) < vpMinX ||
          Math.min(p1.x, p2.x) > vpMaxX ||
          Math.max(p1.y, p2.y) < vpMinY ||
          Math.min(p1.y, p2.y) > vpMaxY
        ) {
          continue;
        }
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
      }
      ctx.stroke();
    }
  }

  const showDetails = zoom >= 0.22;
  const showText = zoom >= 0.34;
  const richVectorBudget = drawNodes.length <= 320;
  const useRounded = zoom >= 0.22 && richVectorBudget && typeof ctx.roundRect === 'function';
  if (showText) {
    ctx.font = '600 13px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
    ctx.textBaseline = 'top';
  }

  // Pass 0: frames, Pass 1: all other non-DOM nodes
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < drawNodes.length; i++) {
      const n = drawNodes[i];
      if (domNodeIds.has(n.id)) continue;
      const isFrame = n.type === 'frame';
      if ((pass === 0 && !isFrame) || (pass === 1 && isFrame)) continue;
      if (
        !culledNodes &&
        (n.x + n.width < vpMinX || n.x > vpMaxX || n.y + n.height < vpMinY || n.y > vpMaxY)
      ) {
        continue;
      }

      if (n.type === 'text') {
        if (showText && n.data?.text) {
          ctx.save();
          const fs = Math.max(11, Number(n.data.fontSize) || 14);
          ctx.font = `${n.data.bold ? '700' : '500'} ${fs}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
          ctx.fillStyle = n.data.color || ink || '#EDF2FA';
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          ctx.fillText(String(n.data.text).split('\n')[0].slice(0, 48), n.x + 6, n.y + 8, Math.max(10, n.width - 12));
          ctx.restore();
        } else {
          ctx.fillStyle = ink || 'rgba(237, 242, 250, 0.35)';
          ctx.fillRect(n.x + 6, n.y + n.height * 0.35, n.width * 0.65, Math.max(4, n.height * 0.25));
        }
        continue;
      }

      if (n.type === 'shape' && richVectorBudget) {
        const sw = Math.max(1, Number(n.data?.strokeWidth) || 2);
        const pad = sw;
        const ix = n.x + pad;
        const iy = n.y + pad;
        const iw = Math.max(4, n.width - pad * 2);
        const ih = Math.max(4, n.height - pad * 2);
        const kind = n.data?.shape || 'rounded';

        ctx.save();
        ctx.fillStyle = nodeLodFill(n, surface);
        ctx.strokeStyle = nodeLodStroke(n);
        ctx.lineWidth = sw;
        if (n.data?.dashed) {
          ctx.setLineDash([7, 5]);
        }
        ctx.beginPath();
        if (kind === 'ellipse') {
          ctx.ellipse(ix + iw * 0.5, iy + ih * 0.5, iw * 0.5, ih * 0.5, 0, 0, Math.PI * 2);
        } else if (kind === 'diamond') {
          ctx.moveTo(ix + iw * 0.5, iy);
          ctx.lineTo(ix + iw, iy + ih * 0.5);
          ctx.lineTo(ix + iw * 0.5, iy + ih);
          ctx.lineTo(ix, iy + ih * 0.5);
          ctx.closePath();
        } else if (typeof ctx.roundRect === 'function') {
          const r = kind === 'rect' ? 3 : kind === 'pill' ? Math.min(iw, ih) * 0.5 : 16;
          ctx.roundRect(ix, iy, iw, ih, Math.min(r, iw * 0.5, ih * 0.5));
        } else {
          ctx.rect(ix, iy, iw, ih);
        }
        ctx.fill();
        if (showDetails) {
          ctx.stroke();
        }
        ctx.setLineDash([]);

        const rawText = String(n.data?.text || '').trim();
        if (showText && rawText) {
          const fs = Math.max(11, Number(n.data?.fontSize) || 15);
          const lh = fs * 1.42;
          const padX = kind === 'diamond' ? n.width * 0.2 : n.width <= 120 ? 7 : 14;
          const padY = kind === 'diamond' ? n.height * 0.22 : n.height <= 64 ? 4 : 10;
          const maxW = Math.max(16, n.width - padX * 2);
          const maxH = Math.max(lh, n.height - padY * 2);
          ctx.font = `500 ${fs}px -apple-system, "SF Pro Text", "PingFang SC", sans-serif`;
          ctx.fillStyle = n.data?.textColor || '#EDF2FA';
          const align = (n.data?.textAlign as CanvasTextAlign) || 'center';
          ctx.textAlign = align;
          ctx.textBaseline = 'middle';

          // Wrap paragraphs cleanly to match DOM shape-label layout
          const wrapped: string[] = [];
          const maxLines = Math.max(1, Math.floor(maxH / lh));
          const paragraphs = rawText.split('\n');
          outer: for (let p = 0; p < paragraphs.length; p++) {
            const para = paragraphs[p];
            if (!para) {
              wrapped.push('');
              if (wrapped.length >= maxLines) break;
              continue;
            }
            let line = '';
            for (const ch of para) {
              const cand = line + ch;
              if (line && ctx.measureText(cand).width > maxW) {
                wrapped.push(line);
                if (wrapped.length >= maxLines) break outer;
                line = ch;
              } else {
                line = cand;
              }
            }
            if (line) {
              wrapped.push(line);
              if (wrapped.length >= maxLines) break;
            }
          }

          const totalH = wrapped.length * lh;
          const vAlign = n.data?.verticalAlign || 'middle';
          let startY =
            vAlign === 'top'
              ? n.y + padY + lh * 0.5
              : vAlign === 'bottom'
                ? n.y + n.height - padY - totalH + lh * 0.5
                : n.y + n.height * 0.5 - totalH * 0.5 + lh * 0.5;
          const anchorX =
            align === 'left'
              ? n.x + padX
              : align === 'right'
                ? n.x + n.width - padX
                : n.x + n.width * 0.5;

          ctx.beginPath();
          ctx.rect(n.x + padX, n.y + padY, maxW, maxH);
          ctx.clip();
          for (let li = 0; li < wrapped.length; li++) {
            ctx.fillText(wrapped[li], anchorX, startY + li * lh);
          }
        }
        ctx.restore();
        continue;
      }

      ctx.fillStyle = nodeLodFill(n, surface);
      if (useRounded) {
        ctx.beginPath();
        ctx.roundRect(n.x, n.y, n.width, n.height, isFrame ? 16 : 11);
        ctx.fill();
        if (showDetails) {
          ctx.strokeStyle = nodeLodStroke(n);
          ctx.lineWidth = Math.max(1, 1.2 / zoom);
          ctx.stroke();
        }
      } else {
        ctx.fillRect(n.x, n.y, n.width, n.height);
        if (showDetails) {
          ctx.strokeStyle = nodeLodStroke(n);
          ctx.lineWidth = Math.max(1, 1.2 / zoom);
          ctx.strokeRect(n.x, n.y, n.width, n.height);
        }
      }

      if (showDetails) {
        // Card accent top bar for widget cards
        if (
          n.type === 'markdown' ||
          n.type === 'note_ref' ||
          n.type === 'checklist' ||
          n.type === 'code' ||
          n.type === 'link' ||
          n.type === 'map'
        ) {
          ctx.fillStyle = n.data?.accent || '#5CB8F6';
          ctx.fillRect(n.x + (useRounded ? 8 : 0), n.y, n.width - (useRounded ? 16 : 0), 3.5);
        }
      }

      if (showText) {
        const label =
          n.data?.title ||
          (n.type === 'image' ? (n.data as ImageNodeData).name : n.data?.text) ||
          '';
        if (label) {
          ctx.fillStyle =
            n.type === 'sticky'
              ? (STICKY_PALETTES[(n.data?.color as StickyColorKey) || 'amber'] || STICKY_PALETTES.amber).text
              : ink || '#DCE4F0';
          ctx.font = '600 13px -apple-system, "SF Pro Text", "PingFang SC", sans-serif';
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          const firstLine = String(label).split('\n')[0].slice(0, 22);
          ctx.fillText(firstLine, n.x + 12, n.y + 14, n.width - 24);
        }
      }
    }
  }

  ctx.restore();
}

/**
 * Draws all viewport-culled committed strokes, active live pen/highlighter stroke,
 * and live magnetic alignment snap guides on the top overlay canvas (above DOM nodes).
 */
export function drawStrokesAndGuidesLayer(
  ctx: CanvasRenderingContext2D,
  strokes: WhiteboardStroke[],
  strokeBounds: Map<string, WorldRect>,
  activeStroke: WhiteboardStroke | null,
  snapGuides: SnapGuide[],
  vp: WhiteboardViewport,
  stageW: number,
  stageH: number,
  dpr: number,
  laserTrail?: LaserTrailPoint[],
  laserNow?: number,
  laserCursor?: {x: number; y: number} | null,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const scaleX = stageW > 0 && ctx.canvas.width > 0 ? ctx.canvas.width / stageW : dpr;
  const scaleY = stageH > 0 && ctx.canvas.height > 0 ? ctx.canvas.height / stageH : dpr;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  const hasLaser = Boolean(laserTrail && laserTrail.length > 0);
  if (!strokes.length && !activeStroke && !snapGuides.length && !hasLaser && !laserCursor) {
    return;
  }

  const zoom = vp.zoom;
  const vpMinX = -vp.x / zoom - 40 / zoom;
  const vpMinY = -vp.y / zoom - 40 / zoom;
  const vpMaxX = (stageW - vp.x) / zoom + 40 / zoom;
  const vpMaxY = (stageH - vp.y) / zoom + 40 / zoom;

  ctx.save();
  ctx.translate(vp.x, vp.y);
  ctx.scale(zoom, zoom);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (!s.points || s.points.length === 0) continue;
    const box = strokeBounds.get(s.id);
    if (box && (box.maxX < vpMinX || box.minX > vpMaxX || box.maxY < vpMinY || box.minY > vpMaxY)) {
      continue;
    }
    paintStroke(ctx, s);
  }

  if (activeStroke && activeStroke.points.length > 0) {
    paintStroke(ctx, activeStroke);
  }

  if (snapGuides.length) {
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = '#F4729B';
    ctx.lineWidth = 1.25 / zoom;
    ctx.setLineDash([4 / zoom, 4 / zoom]);
    ctx.beginPath();
    for (let i = 0; i < snapGuides.length; i++) {
      const g = snapGuides[i];
      if (g.orientation === 'v') {
        ctx.moveTo(g.pos, g.start);
        ctx.lineTo(g.pos, g.end);
      } else {
        ctx.moveTo(g.start, g.pos);
        ctx.lineTo(g.end, g.pos);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();

  if (hasLaser && laserTrail) {
    const now = laserNow ?? performance.now();
    const TTL = 720;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < laserTrail.length; i++) {
      const prev = laserTrail[i - 1];
      const cur = laserTrail[i];
      if (cur.breakBefore) continue;
      const age = now - cur.time;
      if (age >= TTL) continue;
      const life = Math.max(0, 1 - age / TTL);
      const ease = life * life;
      // Outer crimson glow
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.strokeStyle = `rgba(255, 59, 92, ${(ease * 0.42).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, ease * 13);
      ctx.stroke();
      // Inner hot core
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.strokeStyle = `rgba(255, 226, 232, ${(ease * 0.95).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, ease * 4.2);
      ctx.stroke();
    }
    // Glowing head dot at the freshest point
    const head = laserTrail[laserTrail.length - 1];
    const headAge = now - head.time;
    if (headAge < 160) {
      const a = 1 - headAge / 160;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 59, 92, ${(a * 0.35).toFixed(3)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(head.x, head.y, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 240, 244, ${(a * 0.96).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  if (laserCursor) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(laserCursor.x, laserCursor.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 59, 92, 0.24)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(laserCursor.x, laserCursor.y, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 59, 92, 0.92)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(laserCursor.x, laserCursor.y, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 244, 247, 0.98)';
    ctx.fill();
    ctx.restore();
  }
}

function paintStroke(ctx: CanvasRenderingContext2D, s: WhiteboardStroke): void {
  const pts = s.points;
  ctx.globalAlpha = s.opacity ?? (s.tool === 'highlighter' ? 0.36 : 1);
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
  } else {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}
