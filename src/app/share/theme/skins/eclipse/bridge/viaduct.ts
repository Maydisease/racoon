import {cut, path, Plate} from '../citadel/plate';
import {black, edge, etch, facet, stone, umber} from './engraving';

function pier(p: Plate, x: number, y: number, w: number, h: number, collar: number): void {
  const face = x + w * .48;
  const b = y + h;
  p.fill([x,y, face,y-2, x+w,y-6, x+w+1,b, x,b], '#231412',black,1.43);
  p.fill([face,y-2, x+w,y-6, x+w+1,b, face,b], '#56322b');
  // Narrow vertical recesses between the fluted stones remain in shadow.
  p.line([x+1,y, x+1,b], '#110a09',2.8);
  p.line([face+1,y-2, face+.3,b], '#170b0b',2.05);
  p.line([face+2,y-2, face+1.6,b], '#a45a3e',1.22);
  p.line([x+w-1,y-4, x+w-1,b], '#170a0b',2.55);
  p.line([x+w-3,y-4, x+w-3,b], '#754332',.79);
  for (let i = 0; i < w * 1.29; i++) {
    const a = p.rnd(x+1,x+w-1), top = p.rnd(y,b-7);
    const height = p.rnd(7,Math.min(h*.7,b-top));
    p.line(p.chip([a,top,a+.5,top+height], 5,.37), i % 3 ? black : '#a55f44a6',p.rnd(.52,1.65));
  }
  for (let top = y + 11; top < b; top += p.rnd(13,25)) {
    const seam = p.chip([x,top+1,face,top, x+w,top-p.rnd(1.8,4)],2.6,.67);
    p.line(seam, black,p.rnd(.82,1.56));
  }
  for (const band of [y + 3, collar, b-11]) {
    p.fill(p.chip([x-2,band-1,face+.4,band, x+w+2,band-5,x+w+2,band,face,band+5,x-2,band+3],2.2,.66), umber,black,1.29);
    p.line([x-1,band,face,band+.4,x+w+2,band-4], '#9c553c',.81);
    p.line([face,band+3,x+w+1,band-2], '#643829',1.05);
  }
}

// The intrados has a dark return and individual wedge-shaped blocks. Chipped
// joints along the bottom interrupt both of the otherwise very regular curves.
function arch(p: Plate, x: number, top: number, radius: number, height: number, depth: number): void {
  const y = top + height;
  const arc = (offset: number) => {
    const r = radius + offset, h = height + offset;
    const line = new Path2D();
    line.moveTo(x-r,y+7);
    line.lineTo(x-r,y);
    line.bezierCurveTo(x-r,y-h*.56, x-r*.56,y-h*.84, x,y-h);
    line.bezierCurveTo(x+r*.58,y-h*.86, x+r,y-h*.58, x+r,y);
    line.lineTo(x+r,y+7);
    return line;
  };
  p.line(arc(6), black, 1.93);
  p.line(arc(3.7), '#5b3124', 2.52);
  p.line(arc(2.4), '#1e0f0e', 2.08);
  p.line(arc(1.1), '#78402d', 1.21);
  p.line(arc(0), black, 2.15);
  const voussoirs = new Path2D(), edges = new Path2D();
  for (let j = -7; j <= 7; j++) {
    const a = j * Math.PI / 14, dx = Math.sin(a), dy = -Math.cos(a);
    const u = x + dx * radius;
    const v = y + height * dy + 2 * Math.abs(dx);
    cut(voussoirs,u,v,u+dx*7,v+dy*7);
    if (j > 0) cut(edges,u+1,v,u+dx*6+1,v+dy*6);
    p.fill([u-2.1,v,u+.5,v+p.rnd(1.1,4.9),u+1.92,v-1.6],black);
  }
  p.line(voussoirs,'#140808',1.33);
  p.line(edges,'#99543c',.79);
  p.line(arc(-1.6),black,2.91);
  p.fill([x-depth,top+2, x+radius,top+5, x+radius,y+5, x+radius-depth*.81,y+9,
    x+radius-depth,y-6, x+radius*.25,y-height*.75],black);
  edge(p,[x+radius*.38,top+4, x+radius*.73,y-height*.44, x+radius-1,y], '#3c1e18',.77);
}

export function viaduct(p: Plate): void {
  const abutment = path(p.chip([
    241,785, 327,743, 388,729, 433,731, 430,742, 426,748, 421,751, 418,760, 418,775,
    421,777, 420,784, 413,791, 409,802, 409,839, 416,840, 417,862, 424,862, 424,895,
    429,898, 429,937, 377,920, 380,878, 387,877, 387,823, 384,812, 379,809, 373,816,
    371,826, 369,913, 336,895, 333,843, 333,820, 327,809, 321,805, 311,817, 308,825,
    309,839, 315,840, 316,888, 229,882,
  ], 3.2,1.29));
  p.fill(abutment, '#261412', black, 2);
  p.c.save();
  p.c.clip(abutment);
  p.fill([267,790, 431,731, 418,774, 346,812, 301,850], '#39201a');
  p.fill([305,794, 413,765, 397,786, 377,787, 373,804, 339,800, 313,824], '#1a0d0e');
  // The far support broke off along an old repair. Expose the courses.
  for (const [x,y,w,h,c] of [
    [287,789,21,94,839],[331,797,17,103,838],[347,780,22,130,838],
    [386,776,15,142,877],[399,765,12,144,803],[409,845,8,72,875],[416,867,8,60,897],
  ]) pier(p,x,y,w,h,c);
  for (const [x,y,w,h] of [
    [306,758,16,39],[321,751,13,26],[334,747,16,36],[350,742,13,23],
    [363,741,10,40],[373,737,14,23],[387,735,16,36],[403,731,9,26],[412,731,14,23],
  ]) {
    const b = y + h;
    p.fill(p.chip([x,y, x+w,y-4, x+w-1,b-5,x+w*.4,b,x,b], 3,.8), p.rnd() < .43 ? umber : '#47251d', black,1.5);
    p.line([x+w*.32,y, x+w*.22,b-3], '#170b0a', w*.28);
    p.line([x+w*.57,y-1, x+w*.42,b-2], '#0f0608', 1.22);
    p.line([x+w*.82,y-2, x+w*.66,b-4], '#77412d', .97);
  }
  arch(p,325.8,797.8,20.1,29.6,8.2);
  arch(p,382.6,797.1,13.95,23.5,6.9);
  etch(p,278,732,154,188,.04,.96,'#c277527d');
  p.hatch(301,752,112,83,211,'#cb785476');
  p.c.restore();
  for (const [x,y,w,h] of [
    [310,769,9,34],[328,759,10,30],[347,749,11,31],[367,742,9,22],[393,735,12,24],
    [406,733,9,16],[420,733,6,14],[342,837,13,44],[400,843,9,35],
  ]) {
    facet(p,[x,y, x+w,y-3, x+w*.82,y+h*.73, x+w*.5,y+h, x,y+h-2],stone,.04,1.43,'#d4805269');
    p.line([x+w*.2,y,x+w*.2,y+h*.8], black,1.88);
  }
  p.fill(p.chip([390,732,432,730,432,737,427,737,421,743,399,741,393,745,369,745,332,759,300,778,299,767], 2.7,1.28), '#140b0b', black,1.08);
  edge(p,[383,740,411,733,429,734],'#7d432c',1.34);
  p.hatch(354,739,52,7,42,'#e0815267');
}
