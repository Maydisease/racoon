import {Plate, cut, path} from '../citadel/plate';

export type Ink = string | CanvasGradient;
export type Shape = string | number[] | Path2D;
export const pi = Math.PI;
export const tau = Math.PI * 2;

export function ellipse(x: number, y: number, rx: number, ry = rx, angle = 0): Path2D {
  const shape = new Path2D();
  shape.ellipse(x, y, rx, ry, angle, 0, tau);
  return shape;
}

export function metal(p: Plate, x1: number, x2: number, ...tones: string[]): CanvasGradient {
  const g = p.c.createLinearGradient(x1, 0, x2, 0);
  tones.forEach((tone,i) => g.addColorStop(i / (tones.length - 1), tone));
  return g;
}

export function radial(p: Plate, x: number, y: number, r: number, ...tones: string[]): CanvasGradient {
  const g = p.c.createRadialGradient(x,y,0,x,y,r);
  tones.forEach((tone,i) => g.addColorStop(i / (tones.length - 1), tone));
  return g;
}

export function gild(p: Plate, shape: Shape, weight: number, bright = '#ffc878', base = '#995a27'): void {
  const c = p.c, outline = path(shape);
  p.line(outline, '#150c11', weight + 2.5);
  p.line(outline, base, weight + .94);
  c.save();
  c.translate(-weight*.18,-weight*.25);
  p.line(outline, bright, weight * .4 + .27);
  c.restore();
}

/** A cast seam catches the light only on faces pointing towards the foundry. */
export function bead(p: Plate,x: number,y: number,r: number,bright = '#ffe096'): void {
  const boss = ellipse(x,y,r);
  p.fill(boss,'#6a361f','#1c0e10',r*.46);
  p.fill(ellipse(x-r*.16,y-r*.31,r*.67,r*.54),'#d4924b');
  p.fill(ellipse(x-r*.29,y-r*.48,r*.31),bright);
}

export function fleur(p: Plate, x: number, y: number, r: number, dark = '#301821'): void {
  const c = p.c;
  c.save();
  c.translate(x,y);
  c.scale(r/9,r/9);
  p.fill('M0 -10Q4 -5 1 2 C4 -4 10 -3 7 2 Q5 0 2 4 L4 5 1 5 0 9 -1 5 -4 5 -2 4 Q-5 0 -7 2 C-10 -3 -4 -4 -1 2 Q-4 -5 0 -10Z','#c98746',dark,1.21);
  p.line([0,-8,-.74,-4,0,3],'#ffde92',1.13);
  p.line([-3.3,4.1,3.3,4.1],'#ffe293',1);
  c.restore();
}

/** Static engraving. Batches of scratches and ragged oxidised patches keep
 * the fine marks separate from the large areas of reflected light. */
export function wear(p: Plate, shape: Shape, x: number, y: number, w: number, h: number,
                     count: number, gloss='#ffcd887a', tarnish='#1f0c0e85'): void {
  const c = p.c;
  c.save();
  c.clip(path(shape));
  const flecks = new Path2D(), cuts = new Path2D(), glints = new Path2D();
  const stain = new Path2D(), dust = new Path2D();
  for(let i=0;i<count;i++) {
    const a = p.rnd(x,x+w), b = p.rnd(y,y+h);
    const r = p.rnd(.22,2.6);
    if(i%7===0){
      const g = i%2 ? stain : dust;
      g.moveTo(a-r,b);
      g.lineTo(a-r*.28,b+r*2);
      g.lineTo(a+r*.76,b+r*1.58);
      g.lineTo(a+r*.22,b+r*.28);
      g.lineTo(a+1.74*r,b-r*.62);
      g.lineTo(a+r*.32,b-r*1.4);
      g.lineTo(a-r*1.24,b-r*.5);
    }
    const l = p.rnd(.1,1);
    const stroke = l>.75 ? glints : l>.5 ? cuts : flecks;
    const dx = p.rnd(-.26,.7)*r;
    cut(stroke,a,b,a+dx,b-r*(l>.51?2.82:.77));
    if(i%3===0) {
      cut(glints,a-.46,b-r*.35,a+.82,b-.48-r*.38);
      cut(cuts,a+.24,b+1.1,a+.87,b+.9);
    }
  }
  p.fill(stain,'#130f1c44');
  p.fill(dust,'#ffbc631b');
  p.line(cuts,tarnish,.71);
  p.line(glints,gloss,.46);
  p.line(flecks,tarnish,1.12);
  c.restore();
}
