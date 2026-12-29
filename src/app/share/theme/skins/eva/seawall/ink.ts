import {randomStream} from '../../../scenery/paint';

type Shape = string | number[] | Path2D;
type Color = string | CanvasGradient;

export const ink = '#12121d';
export const rim = '#ffe5bb';

function contour(points: Shape): Path2D {
  if (typeof points === 'string') return new Path2D(points);
  if (!Array.isArray(points)) return points;
  const path = new Path2D();
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
  return path;
}

export function brushes(ctx: CanvasRenderingContext2D, seed: number) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rand = randomStream(seed);

  function line(shape: Shape, color: Color, width = 1): void {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(contour(shape));
  }

  function fill(shape: Shape, color: Color, edge?: Color, width = 1): void {
    const path = contour(shape);
    ctx.fillStyle = color;
    ctx.fill(path);
    if (edge) {
      path.closePath();
      line(path, edge, width);
    }
  }

  function mask(shape: Shape, draw: () => void): void {
    ctx.save();
    ctx.clip(contour(shape));
    draw();
    ctx.restore();
  }

  function wash(x1: number, y1: number, x2: number, y2: number, ...stops: string[]): CanvasGradient {
    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    stops.forEach((s, i) => gradient.addColorStop(i / (stops.length - 1), s));
    return gradient;
  }

  // Broken strokes with a dry, triangular end.
  function dab(x: number, y: number, w: number, h: number, color: string, drift = 0): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + .22 * h);
    ctx.lineTo(x + w * .61 + drift, y + h);
    ctx.lineTo(x + drift, y + .87 * h);
    ctx.fill();
  }

  return {ctx, rand, line, fill, mask, wash, dab};
}

export type Brushes = ReturnType<typeof brushes>;
