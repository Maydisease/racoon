import { cut, Plate } from './plate';

/** The sun is on the left. Inside the embrasures the only light comes from below. */
export const far = { ink: '#271014', side: '#3d1b1d', wall: '#642e26', lit: '#a44d35', edge: '#de8258' };
export const soot = { ink: '#110a0d', side: '#231213', wall: '#40201c', lit: '#7f4232', edge: '#cc7551' };
export const gold = { ink: '#170b0d', side: '#2a1516', wall: '#743823', lit: '#ca764b', edge: '#ffb87a' };
export const russet = { ink: '#1d0e10', side: '#331619', wall: '#56281d', lit: '#a65c3b', edge: '#f19961' };
export type Stone = typeof far;

/** One centred lancet arch. y is the crown, floor the base of the jambs. */
export function lancet(x: number, y: number, w: number, floor: number, rise = w): Path2D {
  const d = w * .5, spring = Math.min(floor, y + rise);
  const a = new Path2D();
  a.moveTo(x - d, floor);
  a.lineTo(x - d, spring);
  a.quadraticCurveTo(x - d, y + (spring - y) * .34, x, y);
  a.quadraticCurveTo(x + d, y + (spring - y) * .34, x + d, spring);
  a.lineTo(x + d, floor);
  return a;
}

export function pane(p: Plate, x: number, y: number, w: number, floor: number, s: Stone, glow = false): void {
  if (floor <= y || w <= 0) return;
  const opening = lancet(x, y, w, floor);
  p.fill(opening, glow ? p.wash(y, floor, s.ink, '#451516', '#ba3221') : s.ink,
    s.lit, Math.min(1, w * .19));
  if (w > 3) {
    p.line(lancet(x, y - 1.3, w + 1.7, floor), s.side, .58);
    p.line([x + w * .34, y + w * .56, x + w * .34, floor], s.wall, .7);
    p.line([x - w * .48, y + w * .55, x - w * .48, y + (floor - y) * .64], s.edge, .55);
  }
}

/** Ribs and small gaps in the stone help the sunlit faces survive at 1×. */
export function score(p: Plate, x: number, y: number, w: number, h: number, s: Stone): void {
  if (h <= 0 || w < 1) return;
  const dark = new Path2D(), light = new Path2D();
  for (let k = 0, n = Math.min(w * h / 8, 580); k < n; k++) {
    const ax = x + p.rnd(0, w), ay = y + p.rnd(0, h);
    const g = p.rnd() < .65 ? dark : light;
    if (p.rnd() < .68) cut(g, ax, ay, ax + p.rnd(-.31, .31), Math.min(y + h, ay + p.rnd(1, 11)));
    else cut(g, ax, ay, Math.min(x + w, ax + p.rnd(.3, 3.7)), ay - p.rnd(-.1, .84));
  }
  p.line(dark, s.ink + 'df', .67);
  p.line(light, s.edge + 'a6', .51);
}

export function collar(p: Plate, x: number, y: number, w: number, s: Stone, pitch = 0): void {
  const d = Math.min(w * .24, 3.6), a = x - w * .59, b = x + w * .59;
  p.fill([a, y, x, y - pitch, b, y + pitch, b, y + d + pitch, x, y + d - pitch, a, y + d], s.side, s.ink, .58);
  p.line([a, y, x, y - pitch, b, y + pitch], s.lit, Math.min(1.5, .26 * w));
  if (w > 6) {
    p.line([a, y, x, y - pitch], s.edge, .84);
    p.line([a, y + d * .78, x, y + d * .78 - pitch], s.lit, .64);
    for (let v = a + 1; v < b; v += p.rnd(1.5, 3.8)) {
      const t = (v - a) / (b - a);
      const cy = y - pitch * (1 - Math.abs(t * 2 - 1) * (t > .5 ? 2 : 1));
      p.line([v, cy, v + .39, cy + d * p.rnd(.4, 1.5)], s.ink, .69);
    }
  }
}

/** Individual pinnacles and the projecting buttresses beneath them. */
export function pin(p: Plate, x: number, y: number, w: number, bottom: number, s: Stone): void {
  const a = x - w * .5, b = x + w * .5, h = bottom - y, neck = y + Math.min(w * 4, h * .55);
  p.fill([a, bottom, a, neck + 1, a + w * .13, neck - 1, x, y, b - w * .1, neck, b, neck - 1, b, bottom], s.ink);
  p.line([x, y - 1.8, x, neck], s.ink, Math.min(.98, w * .39));
  p.line([a, bottom, a + .3, neck + .5, x, y + w * 1.4], s.wall, Math.min(1.3, w * .38));
  if (w < 2) return;
  p.line([a + .25, neck + 1, a + .25, bottom - 1], s.lit, Math.min(w * .22, .85));
  p.line([x, neck, x, bottom], s.wall, .76);
  p.line([a - .34, neck, b + .25, neck + .25], s.side, 1.34);
  if (w >= 3.4) {
    p.line([a + .38, neck + 1.4, a + .38, bottom - 1], s.edge, .61);
    p.line([a, neck, x, neck - w * .8, b, neck], s.lit, .63);
    for (let i = 1; i <= 3; i++) {
      const r = w * i / 7, v = y + (neck - y) * i / 4;
      p.line([x - r, v - 1, x, v + .4, x + r, v - .7], s.ink, .7);
    }
    collar(p, x, neck + h * .14, w, s, w * .11);
    p.line([b - .8, neck + 2, b - .8, bottom], s.wall, .65);
    score(p, a, neck + 1, w, bottom - neck - 1, s);
  }
}

export function tower(p: Plate, x: number, top: number, w: number, base: number, s: Stone): void {
  const h = base - top, left = x - w * .5, right = x + w * .5;
  const roof = top + Math.min(w * 2.8, h * .43), cornice = roof + w * .25;
  const belt = roof + (base - roof) * p.rnd(.26, .55);
  p.fill([left, base, left, roof, left + w * .27, roof - w * .86,
    x - w * .12, top + w * .95, x, top, x + .59, top + w * .83, right - w * .23, roof - w * .89,
    right, roof, right, base], s.side, s.ink, .96);
  p.fill([left, base, left, roof, x, roof - w * .6, x + w * .06, base], s.wall);
  p.fill([x, top + w * .2, x - w * .065, roof - w * .44, left + w * .22, roof - w * .15], s.wall);
  p.line([x, top - 2, x, roof], s.ink, 1.06);
  p.line([x - .55, top + w * 1.05, x - 1.4, roof - w * .63], s.lit, .77);
  for (let j = 0; j < 3; j++) {
    const cx = x - w * .28 + j * w * .245;
    pane(p, cx, cornice + p.rnd(-1, 1), w * .16, belt, j < 2 ? s : soot);
    pane(p, cx, belt + w * .21, w * .18, base, j < 2 ? s : soot, p.rnd() < .31);
  }
  if (w > 11) {
    pane(p, x - .42, roof - w * .41, w * .22, cornice, s);
    p.line([left, cornice, x - .4, roof - w * .72, right, cornice], s.lit, .72);
    p.line([left, cornice + 1.2, x - .4, roof - w * .57, right, cornice + 1.2], s.edge, .66);
  }
  collar(p, x, belt, w, s, w * .09);
  if (w > 9 && base - belt > w * 1.34) collar(p, x, base - w, w, s, w * .12);
  score(p, left, roof, w, base - roof, s);
  pin(p, left + w * .06, Math.max(top + 5, roof - w * p.rnd(1, 2.13)), w * .21, base, s);
  pin(p, right - w * .045, Math.max(top + 6, roof - w * p.rnd(.7, 1.84)), w * .19, base, soot);
  pin(p, x + w * .039, roof - w * .24, w * .11, base, s);
}

export function roofs(p: Plate, x: number, y: number, endX: number, endY: number, size: number, s: Stone): void {
  for (let cx = x; cx < endX; cx += p.rnd(1.5, 5.3) * size) {
    const floor = y + (endY - y) * (cx - x) / (endX - x);
    const h = p.rnd(3, 21) * size;
    pin(p, cx, floor - h * p.rnd(.43, 1.6), size * p.rnd(1, 4.8), floor + 3, s);
  }
}

/** A suspended arcade. Shear the deck, not the uprights, to follow the vanishing point. */
export function arcade(p: Plate, x: number, y: number, x2: number, y2: number, count: number,
                       foot: number, foot2: number, s: Stone, depth = 1): void {
  const length = x2 - x, span = length / count, w = span * .205 * depth;
  const cornice = span * .125, rise = span * .62, end = cornice + rise, e = Math.min(1.24, span / 19);
  p.c.save();
  p.c.transform(1, (y2 - y) / length, 0, 1, x, y);
  const rail = [-1, -.28, length + 1, -.28, length + 1, cornice, -1, cornice];
  p.fill(rail, s.wall, s.ink, 1.01);
  for (let n = 0; n < count; n++) {
    const a = n * span, b = a + span, m = (a + b) / 2;
    const dx = w * .46;
    const voussoir = lancet(m, cornice, span - dx * 2, end, rise);
    voussoir.lineTo(b, end);
    voussoir.lineTo(b, 1);
    voussoir.lineTo(a, 1);
    voussoir.lineTo(a, end);
    voussoir.closePath();
    p.fill(voussoir, s.wall, s.ink, .77);
    // Dark thickness visible under the deck; the arch itself is empty.
    const inner = lancet(m + dx * .26, cornice + 1.3, span - dx * 2.6, end, rise);
    p.line(inner, s.ink, Math.max(1.2, span * .099 * depth));
    p.line(lancet(m, cornice - .72, span - dx * 1.64, end, rise), s.lit, e);
    p.line(lancet(m, cornice + 1.18, span - dx * 2.02, end, rise), s.side, e * .86);
    if (span > 22) {
      p.line(lancet(m, cornice + 2.48, span - dx * 2.48, end, rise), s.lit, e * .71);
      for (const d of [-1, 1]) {
        pane(p, m + d * span * .31, cornice + .6, span * .06, cornice + span * .074, s);
        const u = m + d * span * .402;
        p.line([u, cornice + 1, u, cornice + span * .166], s.ink, e);
      }
    }
  }
  for (let n = 0; n <= count; n++) {
    const cx = span * n, left = cx - w * .59, right = cx + w * .58;
    const bottom = foot - y + ((foot2 - y2) - (foot - y)) * n / count;
    if (bottom < cornice) continue;
    const h = Math.min(end, bottom);
    const fog = bottom > 45 && s !== gold;
    const colour = fog ? p.wash(h, bottom, s.side, s.side, '#9a3026') : s.side;
    p.fill([left, cornice, right, cornice, right + w * .23, bottom, left - .3, bottom], colour, s.ink, .82);
    p.line([left, cornice + 1, left - .3, bottom], s.lit, Math.min(1.5, w * .22));
    p.line([cx + .24, cornice, cx, bottom], s.wall, w * .24);
    if (span > 23) {
      p.line([cx - w * .29, h, cx - w * .34, bottom], s.edge, .64);
      p.line([cx + w * .33, h, cx + w * .37, bottom], s.ink, .86);
      score(p, left, cornice, w * .84, bottom - cornice, s);
    }
    if (bottom > end) collar(p, cx, h, w * 1.12, s, Math.min(1.3, .15 * w));
    if (p.rnd() < .72) pin(p, cx + p.rnd(-.4, .4), -span * p.rnd(.13, .57), Math.min(3.7, w * .49), h, s);
  }
  p.line([-.5, -.3, length, -.3], s.ink, 1.9);
  p.line([0, .4, length, .4], s.edge, e);
  p.line([0, cornice * .79, length, cornice * .79], s.lit, e);
  for (let t = 0; t < length; t += p.rnd(.84, 3.38)) {
    const v = p.rnd(-.8, .8);
    p.line([t, v, t + p.rnd(-.34, .36), cornice * p.rnd(.35, 1.25)], s.ink, p.rnd(.31, 1.39));
    if (p.rnd() < .16) p.line([t, 0, t, p.rnd(-.22, -.08) * span], s.ink, .86);
  }
  p.c.restore();
}
