import {cut, path, Plate} from '../citadel/plate';

export const black = '#0d0708';
export const umber = '#281412';
export const stone = '#513029';
export const sun = '#eb9764';

// A chipped edge is a negative shape in the dark ink, with a few facets
// catching light over the cut. All grains are bundled by colour per plane.
export function etch(p: Plate, x: number, y: number, w: number, h: number, slope: number,
                     density = 1, glint = '#c879548a'): void {
  const grains = new Path2D(), dents = new Path2D(), bars = new Path2D(), glints = new Path2D();
  for (let i = 0; i < w * h * density / 25; i++) {
    const a = p.rnd(x,x + w), b = p.rnd(y,y + h);
    const k = slope + p.rnd(-.18,.18);
    const length = p.rnd(2.1,11.2);
    const spacing = p.rnd(.83,1.65);
    const count = p.rnd(1,6);
    const lit = p.rnd() < .23;
    for (let j = 0; j < count; j++) {
      const xx = a + j * spacing, yy = b + p.rnd(-1.2,1.2);
      const d = length * p.rnd(.17,1.16);
      cut(lit ? glints : grains, xx, yy, xx + k * d, yy + d);
    }
    if (i % 3 === 0) {
      const d = length * p.rnd(.62,1.83), l = d * k;
      bars.moveTo(a,b);
      bars.lineTo(a + l * .5 - 1.26,b + d * .4);
      bars.lineTo(a + l,b + d);
      bars.lineTo(a + l * .6 + .82,b + d * .46);
    }
    for (let j = 0; j < 3; j++) {
      const xx = a + p.rnd(-1.8,2.3), yy = b + p.rnd(-2,3);
      cut(dents, xx, yy, xx + p.rnd(.3,2.7), yy + p.rnd(-1,.45));
      if (j === 1 && lit) cut(glints, xx, yy + .7, xx + p.rnd(.73,2), yy + .13);
    }
  }
  p.fill(bars, '#09050791');
  p.line(grains, '#0b0607bf', .56);
  p.line(dents, '#0b0507ca', .95);
  p.line(glints, glint, .53);
}

// A single rough facet with close parallel cuts along its direction of split.
export function facet(p: Plate, vertices: number[], color: string, slope = .1, strength = 1,
                      glint?: string, edge = .87): void {
  const face = path(p.chip(vertices, 3.6, .79));
  p.fill(face, color, black, edge);
  let l = vertices[0], r = l, t = vertices[1], b = t;
  for (let i = 2; i < vertices.length; i += 2) {
    l = Math.min(l,vertices[i]);
    r = Math.max(r,vertices[i]);
    t = Math.min(t,vertices[i+1]);
    b = Math.max(b,vertices[i+1]);
  }
  p.c.save();
  p.c.clip(face);
  etch(p,l-2,t-2,r-l+3,b-t+5,slope,strength,glint);
  p.c.restore();
}

export function edge(p: Plate, line: number[], ink: string, width: number, rough = .47): void {
  const q = p.chip(line, 3.3,rough);
  p.line(q,ink,width);
  const pits = new Path2D();
  for (let i = 2; i < q.length; i += 2) {
    if (p.rnd() > .27) continue;
    cut(pits, q[i], q[i+1] + .2, q[i] + p.rnd(-.82,1.87), q[i+1] + p.rnd(-1.1,1.82));
  }
  p.line(pits,'#160a0996',1.07);
}
