// Materials for the hand-painted reels. Only immutable, local outlines are
// memoised. Pose curves and gradients always belong to the current sample.
import {Brush, randomStream} from '../../../scenery/paint';
import {unit} from '../../../scenery/direction';
import {cut, Plate} from '../citadel/plate';

export type V = [number, number];
export type Sign = 1 | -1;
export type Pigment = CanvasGradient | string;
export const ink = '#160c12';
export const tau = 2 * Math.PI;
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const lerp = (a: V, b: V, f: number): V => [mix(a[0],b[0],f),mix(a[1],b[1],f)];
export const add = (a: V, b: V): V => [a[0]+b[0],a[1]+b[1]];
export const rot = (x: number, y: number, a: number): V => [
  x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a),
];
export const offset = (point: V, x: number, y: number, a = 0): V => add(point,rot(x,y,a));

/** Both end points are fixed. The hinge moves on the intersection of
 * the two bone circles. A projected bone may shorten in perspective. */
export function joint(a: V, b: V, upper: number, lower: number, bend: number): V {
  const dx = b[0]-a[0], dy = b[1]-a[1], d = Math.max(Math.hypot(dx,dy),.001);
  const along = Math.min(d*.8,Math.max(d*.2,(d*d+upper*upper-lower*lower)/(2*d)));
  const side = Math.sqrt(Math.max(0,upper*upper-along*along))*bend;
  return [a[0]+(dx*along-dy*side)/d,a[1]+(dy*along+dx*side)/d];
}

const colors = new Map<string,number>();
export function pigment(shade: string, light: string, amount: number): string {
  const is = unit(amount);
  if (is === 0 || shade === light) return shade;
  if (is === 1) return light;
  const color = (hex: string) => {
    let v = colors.get(hex);
    if (v === undefined) { v = parseInt(hex.slice(1),16); colors.set(hex,v); }
    return v;
  };
  const a = color(shade), b = color(light);
  const channel = (n: number) => Math.round(mix((a >>> n)&255,(b >>> n)&255,is));
  return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')';
}

const strokes = new Map<string, Path2D>();
let warp: [Path2D,Path2D] | undefined;
function wool(): [Path2D,Path2D] {
  if (warp) return warp;
  const dice = randomStream(21131), dark = new Path2D(), gold = new Path2D();
  for (let i=0;i<472;i++) {
    const x=dice()*160-80, y=dice()*160-80;
    const a = 1+dice()*4.8, b = dice()-.65;
    const count = Math.floor(1+dice()*2.5);
    for (let j=0;j<count;j++) {
      const u=x+1.2*j, v=y+dice();
      const d=a*(.35+.6*dice());
      cut(dice()<.15?gold:dark,u,v,u+d*b,v+d);
    }
    if (dice()<.28) cut(dark,x-1,y+2,x+1.1,y+.67);
  }
  return warp = [dark,gold];
}
function outline(s: string): Path2D {
  let shape = strokes.get(s);
  if (!shape) {
    shape = new Path2D(s);
    if (strokes.size < 1536) strokes.set(s,shape);
  }
  return shape;
}

export class Pen extends Plate {
  constructor(readonly ctx: Brush, seed = 1449) {
    super(ctx,seed);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }

  shape(s: string, fill: Pigment, border?: Pigment, width = 1.6): void {
    this.fill(outline(s),fill,border,width);
  }

  stroke(s: string, color: Pigment, width = 1): void {
    this.line(outline(s),color,width);
  }

  oval(x: number, y: number, rx: number, ry: number, fill: Pigment,
       border?: Pigment, width = 1, tilt = 0): void {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(x,y,rx,ry,tilt,0,tau);
    c.fillStyle = fill;
    c.fill();
    if (border) { c.strokeStyle = border; c.lineWidth = width; c.stroke(); }
  }

  grad(x1: number, y1: number, x2: number, y2: number, ...colors: string[]) {
    const g = this.ctx.createLinearGradient(x1,y1,x2,y2);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    return g;
  }

  pool(x: number, y: number, rx: number, ry: number, ...colors: string[]): void {
    const c = this.ctx;
    c.save();
    c.translate(x,y);
    c.scale(rx,ry);
    const g = c.createRadialGradient(0,0,0,0,0,1);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    c.fillStyle = g;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }

  begin(x: number, y: number, scale = 1, angle = 0, facing: Sign = 1): void {
    this.ctx.save();
    this.ctx.translate(x,y);
    if (angle) this.ctx.rotate(angle);
    this.ctx.scale(scale*facing, scale);
  }

  /** Local X runs from a to b. The return value is the bone length. */
  bone(a: V, b: V): number {
    const dx = b[0]-a[0], dy = b[1]-a[1];
    this.begin(a[0],a[1],1,Math.atan2(dy,dx));
    return Math.hypot(dx,dy);
  }

  end(): void { this.ctx.restore(); }

  clip(s: string): void {
    this.ctx.save();
    this.ctx.clip(outline(s));
  }

  /** Printed with the moving piece of cloth. The nicks retain their
   * positions at any time sample, with no frame-to-frame grain noise. */
  weave(x: number, y: number, scale: number, angle = 0): void {
    this.begin(x,y,scale,angle);
    const [w,g] = wool();
    this.line(w,'#160b1758',.68);
    this.line(g,'#ffae665d',.58);
    this.end();
  }

  /** A strip of short tapered cuts. End points can move with the fabric. */
  comb(a: V, b: V, spread: V, count: number, color: string, weight = .9): void {
    const path = new Path2D();
    for (let i = 0; i < count; i++) {
      const f = i / count, x = mix(a[0],b[0],f), y = mix(a[1],b[1],f);
      const r = (.36+.64*Math.sin(Math.PI*f))*(1+.24*Math.sin(43*i));
      cut(path,x,y,x+spread[0]*r,y+spread[1]*r);
    }
    this.line(path,color,weight);
  }
}
