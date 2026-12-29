import type {Brush} from '../../../scenery/paint';
import {brushes} from '../seawall/ink';

export {ease, reach, unit} from '../../../scenery/direction';
export {randomStream} from '../../../scenery/paint';
export type {Brush, Painter} from '../../../scenery/paint';
export type {Reel, ReelFrame} from '../../../scenery/reel';

export const dark = '#16182b';
export const amber = '#ffdeaa';
export const tau = 2 * Math.PI;
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
export const fract = (x: number): number => x - Math.floor(x);
export const radians = Math.PI / 180;

export function glow(ctx: Brush, x: number, y: number, r: number, tint: string,
                     alpha = 1, aspect = 1): void {
  if (r <= 0 || alpha <= .001) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, alpha);
  ctx.translate(x, y);
  ctx.scale(1, aspect);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  gradient.addColorStop(0, tint);
  gradient.addColorStop(.14, tint + 'bc');
  gradient.addColorStop(.38, tint + '57');
  gradient.addColorStop(.68, tint + '19');
  gradient.addColorStop(1, tint + '00');
  ctx.fillStyle = gradient;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
}

/** Use the same fibres for a single painted layer and for retained geometry
 * that moves with an object over many frames. */
export function stipplePath(path: CanvasPath, rand: () => number,
                            x: number, y: number, w: number, h: number, n: number,
                            size: number, slope = 0): void {
  for (let j = 0; j < n; j++) {
    const px = x+w*rand(), py = y+h*rand();
    const len = size*(.18+.95*rand()), d = len*(.12+.51*rand());
    path.moveTo(px,py);
    path.lineTo(px+len,py+len*slope);
    path.lineTo(px+len*.5,py+len*slope*.57+d);
    path.lineTo(px-.13*len,py+.41*d);
  }
}

type Pigment = string | CanvasGradient;
export function kit(ctx: Brush, seed = 1791) {
  const b = brushes(ctx, seed);
  function rect(x: number, y: number, w: number, h: number, color: Pigment, stroke?: Pigment, width = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    if (stroke) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.strokeRect(x, y, w, h);
    }
  }
  function rounded(x: number, y: number, w: number, h: number, r: number,
                   color: Pigment, stroke?: Pigment, width = 1) {
    const p = new Path2D();
    p.moveTo(x+r, y);
    p.arcTo(x+w, y, x+w, y+h, r);
    p.arcTo(x+w, y+h, x, y+h, r);
    p.arcTo(x, y+h, x, y, r);
    p.arcTo(x, y, x+w, y, r);
    b.fill(p, color, stroke, width);
  }
  function oval(x: number, y: number, w: number, h: number, color: Pigment, stroke?: Pigment, width = 1) {
    const p = new Path2D();
    p.ellipse(x, y, w, h, 0, 0, tau);
    b.fill(p, color, stroke, width);
  }
  // Dried paint collects just above seams. Fibrous marks are short in the
  // direction of pull and clustered, never a uniform film over the drawing.
  function stipple(x: number, y: number, w: number, h: number, n: number,
                   ink: string, size: number, slope = 0): void {
    ctx.fillStyle = ink;
    ctx.beginPath();
    stipplePath(ctx,b.rand,x,y,w,h,n,size,slope);
    ctx.fill();
  }
  return {...b, rect, rounded, oval, stipple};
}
export type Kit = ReturnType<typeof kit>;
