import {cut, path, Plate} from '../citadel/plate';
import {black, edge, etch, facet, sun, umber} from './engraving';

// Left edge, right edge, front lip and rise at each successive step. The
// widening flight turns twice on the approach to the last two spans.
export const flight = [
  [293,396,732,2], [273,375,736,2.7], [257,361,740,2.4], [242,344,744,3.3],
  [229,331,750,3.5], [210,316,756,4.3], [185,304,763,4.1], [158,295,770,5.9],
  [144,288,779,7.3], [134,276,789,8.6], [124,267,800,10.8], [109,261,814,13.7],
  [102,260,831,15.4], [132,271,852,15.8], [163,312,876,19.7], [199,361,905,13.8],
  [220,389,929,13.2], [256,438,954,11.1], [285,502,975,17.8],
];

function tread(p: Plate, back: number[], front: number[], near: number): void {
  const [a,b,z,rise] = back;
  const [l,r,y] = front;
  const top = z + rise - 1.1, depth = y-top;
  const dy = p.rnd(-.68,1.1) * near;
  const block = path(p.chip([a,top, b,top, r,y+dy, l,y, a,top], 4.6, .7));
  p.fill(block, near < .68 ? '#b36d4e' : '#c37858', black,1.33);
  p.c.save();
  p.c.clip(block);
  const stains = new Path2D(), sparks = new Path2D(), lines = new Path2D();
  for (let i = 0; i < (r-l) * depth / 27; i++) {
    const v = p.rnd(), x = p.rnd(a+(l-a)*v,b+(r-b)*v), u = top + depth*v;
    const k = p.rnd(1.7,22);
    cut(i % 3 ? lines : sparks, x,u,x+k,u+p.rnd(-.8,.51));
    if (i % 3 === 0) {
      const d = p.rnd(-1,4);
      stains.moveTo(x,u);
      stains.lineTo(x-k,u+d);
      stains.lineTo(x-2.5,u+d*.5);
      stains.lineTo(x+6,u+d);
      stains.lineTo(x+k,u);
      stains.lineTo(x-4,u-.8);
    }
  }
  p.fill(stains, '#311412ab');
  p.line(lines, '#391916bc',.78);
  p.line(sparks,'#eea071',.79);
  for (let u = p.rnd(.06,.44); u < .98; u += p.rnd(.25,.57)) {
    const x = l + (r-l)*u, xa = a + (b-a)*u;
    const mid = (xa+x)/2 + p.rnd(-7,7), h = top + depth*.58;
    p.line(p.chip([xa,top-1,mid,h, x,y+1],3.1,.7), black, p.rnd(1.15,2.2));
    p.line([mid+3,h-1,x+4,y],sun,.83);
    p.line([mid,h,mid-10,h+1,mid-14,h+.1],umber,.83);
  }
  p.c.restore();
  edge(p,[a,top,b,top], black,1.24,.63);
  if (near > .39) edge(p,[a+2,top+1.28, b-5,top+.95],'#e38c60b9',.91);
}

function riser(p: Plate, step: number[], near: number): void {
  const [l,r,y,h] = step;
  const b = y+h, w = r-l;
  const edgeY = y+p.rnd(-1,1.3);
  const front = path(p.chip([l,y,r-2,edgeY,r+1,edgeY+2,r,b+1,l,b+1,l,y],4.1,.85));
  p.fill(front, '#381e19', black,1.6);
  p.c.save();
  p.c.clip(front);
  // Flattened fronts are worked with a broad knife, then vertical cross-cuts.
  const bars = new Path2D(), lips = new Path2D(), pits = new Path2D();
  for (let i = 0; i < w*.46; i++) {
    const x = p.rnd(l,r), f = p.rnd(.05,.8), u = y+h*f, dx = p.rnd(-1.8,2.1);
    const t = p.rnd(.63,3.91);
    const mark = i % 3 ? bars : lips;
    mark.moveTo(x-t,b+1);
    mark.lineTo(x+dx-t*.38,u);
    mark.lineTo(x+dx+t*.44,u-.91);
    mark.lineTo(x+t,b+1);
    if (i % 2) cut(pits,x+dx,y+.74,x+dx*.5,y+h*p.rnd(.15,1.1));
  }
  p.fill(lips,'#95563e8c');
  p.fill(bars,'#12090bc6');
  p.line(pits,'#170a0a',1.19);
  for (let x = l+p.rnd(6,32); x < r-5; x += p.rnd(23,54)) {
    const a = x+p.rnd(-3,3);
    p.line(p.chip([x,y,a,b+.83],2.4,.67), black,p.rnd(1.9,3.57));
    edge(p,[x+2,y+1,a+1.6,b],'#885039',1.23);
  }
  if (h > 6) etch(p,l,y,w,h,.13,1.76,'#cc82648a');
  p.c.restore();
  const lip = [l+.61,y,r-2,edgeY,r,edgeY+2];
  edge(p,lip,black,2.18);
  edge(p,lip,near < .5 ? '#c87d58' : '#b36c4b',1.41,.56);
  for (let x = l+p.rnd(1,24); x < r-3; x += p.rnd(8,33)) {
    const yy = y + (edgeY-y)*(x-l)/w;
    const d = Math.min(r-x,p.rnd(3,18));
    p.line([x,yy-.71,x+d,yy-.46],p.rnd()<.39 ? black : sun,1.14);
    p.fill([x,yy-.74,x+3.62,yy-.53,x+1,yy+p.rnd(1.6,4.83)],black);
  }
  p.line([r-4,edgeY,r-.34,edgeY+1,r,b-1],'#ad6042',.92);
}

export function stairs(p: Plate): void {
  const mass = path(p.chip([79,831, 152,769, 197,762, 286,731, 361,726, 416,725, 433,731, 398,734,
    328,755, 318,780, 295,800, 298,846, 324,875, 379,906, 400,948, 503,977, 503,1000, 74,1000],
    4,1.23));
  p.fill(mass,black,black,1.51);
  p.c.save();
  p.c.clip(mass);
  for (let i = 11; i > 0; i--) {
    const [,x,y] = flight[i], [,b,t] = flight[i-1];
    const h = p.rnd(14,29) + (i > 6 ? 21 : 2);
    facet(p,[x-1,y,b+4,t,b+1,t+h,x+4,y+h+2],i % 3 ? '#4e2920' : '#361f19',.12,1.72,'#bd765978');
    p.line([x+.4,y,x+2,y+h],black,1.9);
    edge(p,[x+2,y+1,x+5,y+h-4],'#7a4232',1.05);
    p.line([x,y+11,b,t+10],black,1.34);
  }
  p.c.restore();
  const landing = [332,413,725.8,1.1];
  p.fill([294,732, 326,727, 360,726, 409,724.6, 432,731, 386,733], '#87432a');
  edge(p,[297,732,324,727,366,726,405,725,432,730], '#9d593a',1.35);
  for (let i = 0; i < flight.length; i++) {
    const step = flight[i], near = i / (flight.length-1);
    tread(p,i === 0 ? landing : flight[i-1],step,near);
    riser(p,step,near);
  }
}
