import {Plate} from '../citadel/plate';

export interface Layer {
  readonly ink: string;
  readonly scale: number;
}

type Spire = [x: number, peak: number, breadth: number];

function heightAt(crest: number[], x: number): number {
  for (let i = 2; i < crest.length; i += 2) {
    if (x <= crest[i]) {
      const u = (x - crest[i - 2]) / (crest[i] - crest[i - 2]);
      return crest[i - 1] + u * (crest[i + 1] - crest[i - 1]);
    }
  }
  return crest[crest.length - 1];
}

// Perspective flattens these tiny buildings almost to a sign. Keep the
// bell chamber, two collars and the needle as separate shapes on taller ones.
function belfry(p: Plate, spire: Spire, y: number, ink: string): void {
  const [x, top, w] = spire;
  const h = y - top;
  const shoulder = top + h * p.rnd(.29, .51);
  const r = w * .5;
  const crown = shoulder - Math.min(r * .92, h * .09);
  const c = p.c;
  p.fill([x - r, y + 2, x - r, shoulder, x - .73 * r, shoulder,
    x - .66 * r, crown, x - .54 * r, crown, x - .03 * r, top,
    x + .57 * r, crown, x + .7 * r, crown, x + .8 * r, shoulder,
    x + r, shoulder, x + .9 * r, y + 1], ink);
  if (h < 11 || w < 1.9) return;
  p.fill([x - r, y, x - 1.35 * r, y - h * .33, x - .92 * r, shoulder - h * .1,
    x - .55 * r, shoulder + h * .18, x - .49 * r, y], ink);
  p.fill([x + r, y, x + 1.32 * r, shoulder + h * .27, x + .98 * r, shoulder - h * .15,
    x + .64 * r, shoulder + h * .09, x + .3 * r, y], ink);
  c.fillStyle = '#ff996448';
  c.fillRect(x - .54 * r, shoulder + .55, .36 * r, h * .125);
  c.fillRect(x + .18 * r, shoulder + .5, .24 * r, h * .12);
  c.fillRect(x - .91 * r, top + h * .58, .22 * r, h * p.rnd(.12, .41));
  p.line([x - .81 * r, shoulder, x + .13 * r, shoulder], '#ff946644', .55);
  if (h > 28) {
    p.line([x, top - h * .07, x, shoulder], ink, .42);
    c.fillStyle = '#290d1168';
    c.fillRect(x + .24 * r, shoulder + h * .15, .43 * r, y - shoulder);
    c.fillRect(x - 1.12 * r, shoulder + h * .147, r * 2.28, .88);
    p.line([x - .62 * r, crown + h * .08, x, top + .17 * h], '#ff9d6749', .58);
    p.line([x - .99 * r, shoulder + h * .14, x - .99 * r, y + h * .15], '#ff754639', .62);
    p.fill([x - r * 1.62, y, x - 1.52 * r, shoulder + h * .29,
      x - r * 1.25, shoulder + h * .08, x - r * .89, shoulder + h * .31, x - .76 * r, y + .9], ink);
  }
}

/** A distant viaduct. The deck has a single vanishing line. Each arch gets
 * a slightly different springing height and sinks into the haze below it. */
export function crossing(p: Plate, {ink, scale}: Layer, x: number, y: number, end: number,
                         endY: number, arches: number, drop: number): void {
  const c = p.c;
  const w = (end - x) / arches;
  const deck = Math.min(w * .31, 2.25 * scale);
  c.save();
  c.translate(x, y);
  c.transform(1, (endY - y) / (end - x), 0, 1, 0, 0);
  const shade = p.wash(-1, drop, ink, ink + 'ca', ink + '70', ink + '00');
  const stone = new Path2D();
  for (let j = 0; j < arches; j++) {
    const a = w * j;
    const t = w * p.rnd(.087, .159);
    const spring = deck + Math.min(w * p.rnd(.41, .74), drop * .36);
    const face = deck + p.rnd(-.24, .53);
    stone.moveTo(a - .06, 0);
    stone.lineTo(a + w + .06, 0);
    stone.lineTo(a + w + .06, drop);
    stone.lineTo(a + w - t, drop);
    stone.lineTo(a + w - .94 * t, spring);
    stone.lineTo(a + w - 1.38 * t, spring - .41);
    stone.lineTo(a + w - 1.05 * t, spring - .86);
    stone.quadraticCurveTo(a + w - t, face + 1.18, a + w * .5, face);
    stone.quadraticCurveTo(a + t, face + 1.12, a + t, spring - .84);
    stone.lineTo(a + 1.24 * t, spring - .48);
    stone.lineTo(a + .85 * t, spring);
    stone.lineTo(a + t, drop);
    stone.lineTo(a - .06, drop);
    stone.closePath();
    if (p.rnd() < .51) {
      const h = p.rnd(.87, 5.8) * scale;
      p.fill([a - t * .78, 1, a, -h, a + t * .91, 1], ink);
    }
    if (p.rnd() < .74) {
      p.line([a + t, spring, a + t * .85, p.rnd(spring, drop)], '#ffa05139', .57);
    }
  }
  p.fill(stone, shade);
  const wear = new Plate(c, (x * 27 + end * 71) | 0);
  wear.line(wear.chip([0, .1, end - x, .1], 1.86, .58), ink, .69);
  for (let k = 0; k < arches; k++) {
    const a = k * w, r = w * .15;
    wear.fill([a - r, .1, a + r, .1, a + r * .78, w * .95, a + .25, drop * wear.rnd(.37, .86),
      a - r * .66, w * .7], shade);
    wear.line([a, .31, a + wear.rnd(1.6, .92 * w), .31], '#ff955b55', .53);
    if (wear.rnd() < .32) wear.line([a - .27, w * .58, a - .41, drop * .55], '#fb53372e', .63);
  }
  c.restore();
}

function faults(p: Plate, crest: number[], step: number, depth: number, ink: string): void {
  const start = crest[0], end = crest[crest.length - 2];
  const stone = new Plate(p.c, Math.round(start * 13 + end * 661));
  for (let x = start + step; x < end; x += step * stone.rnd(2.47, 7.94)) {
    const k = Math.min(1, (x - start) * 6 / (end - start), (end - x) * 6 / (end - start));
    const y = heightAt(crest, x) + stone.rnd(-1.2, 4);
    const w = stone.rnd(2.7, 8.7) * step * k;
    const d = depth * k * stone.rnd(.42, 1.11);
    const dx = d * stone.rnd(-.26, .08);
    const ridge = stone.chip([x, y, x + dx * .22 - w * .35, y + d * .15, x + dx * .31, y + d * .36,
      x + dx * .62 + w * .2, y + d * .54, x + dx * .88, y + d * .61, x + dx, y + d], 3.1, .94);
    stone.fill([...ridge, x + dx * .43 + w * .9, y + d * .43, x + w * .87, y + .73],
      stone.rnd() < .65 ? ink + '65' : '#320b1338');
    stone.fill([...ridge, x + dx * .51 - w * .7, y + d * .42, x - w * .34, y + 3],
      stone.rnd() < .82 ? '#f95e3920' : '#ff996033');
    if (stone.rnd() < .44) stone.line(ridge.slice(0, 8), '#ff925039', .61 * step);
    for (let j = 0; j < 4; j++) {
      const t = stone.rnd(.04, .6);
      const ax = x + t * dx + w * stone.rnd(-.53, .88), ay = y + d * t;
      stone.line([ax, ay, ax + dx * .26, ay + d * .22], '#28091234', .63 * step);
    }
  }
}

/** The broken lower edge of each cliff merges into fog along its own
 * sloping ridge. A single vertical gradient would erase the uphill end. */
function rock(p: Plate, {ink, scale}: Layer, crest: number[], depth: number): void {
  const start = crest[0], end = crest[crest.length - 2];
  const amount = (x: number) => Math.min(1, (x - start) * 5.5 / (end - start), (end - x) * 5.5 / (end - start));
  const top = p.chip(p.chip(crest, scale * 6.2, scale * 1.86), 1.43 * scale, .76 * scale);
  const fade = p.c.createLinearGradient(start, 0, end, 0);
  fade.addColorStop(0, ink + '00');
  fade.addColorStop(.22, ink);
  fade.addColorStop(.8, ink);
  fade.addColorStop(1, ink + '00');
  const lean = p.rnd(-.26, .06);
  for (const strength of [1.15, .86, .55, .3]) {
    const body = [...top];
    for (let x = end; x > start; x -= p.rnd(2, 6) * scale) {
      const dy = depth * amount(x) * strength * p.rnd(.6, 1.3);
      body.push(x + lean * dy, heightAt(crest, x) + dy);
    }
    p.c.globalAlpha = .34 - strength * .16;
    p.fill(body, fade);
  }
  for (let x = start; x < end; x += p.rnd(.54, 2.14) * scale) {
    p.c.globalAlpha = amount(x);
    const y = heightAt(crest, x);
    const span = p.rnd(.61, 5.1) * scale * amount(x);
    const d = depth * amount(x) * p.rnd(.14, 1.21);
    const dx = (lean * .66 + p.rnd(-.16, .18)) * d;
    const edge = [x, y + p.rnd(-.5, 1.8), x + dx * .44 - span * .25, y + d * .42,
      x + dx * .63 + span * .15, y + d * .59, x + dx - span * .33, y + d];
    const lit = p.rnd();
    p.fill([...edge, x + dx * .41 + span * .75, y + d * .38, x + span * .92, y + 1.39],
      lit < .62 ? ink + '54' : lit < .8 ? '#ff703732' : '#1e090e20');
    if (lit < .2) p.line(edge.slice(0, 6), '#ff904736', .61 * scale);
  }
  p.c.globalAlpha = .52;
  p.line(top, fade, .81 * scale);
  p.c.globalAlpha = 1;
  if (depth >= 29) faults(p, crest, scale, depth, ink);
}

/** A set of hand-placed principal steeples surrounded by lower roofs. */
export function crag(p: Plate, layer: Layer, crest: number[], depth: number, spires: Spire[] = []): void {
  rock(p, layer, crest, depth);
  if (!spires.length) return;
  const {ink, scale} = layer;
  const start = crest[0], end = crest[crest.length - 2];
  for (let x = start; x < end; x += p.rnd(1.18, 3.5) * scale) {
    let skyline = 0;
    for (const [sx, sy] of spires) {
      const h = heightAt(crest, sx) - sy;
      const d = Math.abs(sx - x);
      skyline = Math.max(skyline, h * (1 - d / (h * .77 + scale * 11)));
    }
    const y = heightAt(crest, x);
    if (skyline < 1) continue;
    const h = p.rnd(.09, .38) * skyline + scale * p.rnd(.65, 2.91);
    const w = Math.min(h * .81, scale * p.rnd(1.24, 4.86));
    if (p.rnd() < .38) {
      belfry(p, [x, y - h * 1.51, w * .68], y, ink);
    } else {
      const left = x - w * .5, right = x + w * .5;
      p.fill([left, y + 2, left, y - h, x + w * .16, y - h * p.rnd(1, 1.48),
        right, y - h, right, y + 1], ink);
      p.c.fillStyle = '#ff915637';
      p.c.fillRect(left + .24, y - h * .87, w * .22, h * p.rnd(.11, .72));
    }
  }
  for (const spire of spires) belfry(p, spire, heightAt(crest, spire[0]), ink);
}
