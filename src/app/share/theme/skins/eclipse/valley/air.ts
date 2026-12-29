import {Plate} from '../citadel/plate';
import {HEIGHT, WIDTH} from '../../../scenery/paint';
import {turbulence} from '../storm';

// Paint in long, almost horizontal strokes at the far end of the valley.
// Nearer the precipice the same strokes break into larger rising eddies.
export function haze(p: Plate, x: number, y: number, w: number, h: number, colour: string, lift = 0): void {
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.transform(w, lift, 0, h, 0, 0);
  const glaze = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  glaze.addColorStop(0, colour);
  glaze.addColorStop(.55, colour);
  glaze.addColorStop(1, colour.slice(0, 7) + '00');
  c.fillStyle = glaze;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

// Push a fine, torn edge of paint along the wind. The two contours meet
// exactly at both ends, even where the brush has run out of pigment.
function mark(p: Plate, x: number, y: number, w: number, h: number, lift: number, colour: string): void {
  const edge: number[] = [];
  const n = Math.min(32, Math.ceil(w * .36) + 3);
  let pressure = 0;
  for (let i = 0; i <= n; i++) {
    const v = 2 * i / n - 1;
    pressure = pressure * .55 + p.rnd(-.51, .48);
    edge.push(x + w * v, y + v * lift - h * (1 - v * v) * (.85 + pressure));
  }
  for (let i = n - 1; i > 0; i--) {
    const v = 2 * i / n - 1;
    edge.push(x + w * v, y + v * lift + h * (1 - v * v) * p.rnd(.08, .64));
  }
  p.fill(edge, colour);
}

/** A gap between banks of stratus, lit along the underside. */
export function lightBreak(p: Plate, x: number, y: number, w: number, h: number, lift = 0): void {
  haze(p, x, y, w, h * 2.2, '#ff552749', lift);
  haze(p, x, y, w * .86, h, '#ff79472c', lift);
  mark(p, x, y, w, h * .71, lift, '#ff69392e');
  let rise = 0;
  for (let i = 0; i < w * .55; i++) {
    const u = p.rnd(-.93, .93);
    const a = x + w * u;
    const b = y + lift * u + h * (Math.sin(13 * u) * .19 + rise * .34);
    const r = p.rnd(1, 20) * (1 - .42 * Math.abs(u));
    rise = rise * .24 + p.rnd(-1.2, 1.2);
    if (p.rnd() < .46) {
      mark(p, a, b - .26 * h, r * 1.41, p.rnd(.61, 3.2), r * lift / w, '#8a201626');
    }
    mark(p, a, b, r, p.rnd(.14, 1.4), p.rnd(-.72, .72) + r * lift / w,
      p.rnd() < .72 ? '#ff804041' : '#ffc67469');
    if (p.rnd() < .16) {
      const dy = h * p.rnd(.21, .86);
      mark(p, a, b + dy, r * .46, p.rnd(.11, .63), .08, '#ffd7804a');
    }
  }
}

// Seen nearly edge-on, the thin fiery seams between the cloud banks are
// interrupted by streaks of darker scud. Only a few rims catch direct light.
export function bank(p: Plate, x: number, y: number, w: number, height: number, lift: number): void {
  const rim = [x - w, y - lift];
  const fill = p.wash(y - height * .42, y + height, '#8f211441', '#8c121c68', '#b2292300');
  let step = 0;
  for (let dx = -w; dx < w; dx += p.rnd(2.4, 8.1)) {
    const f = dx / w;
    const k = 1 - f * f;
    step = step * .68 + p.rnd(-.74, .74);
    const b = y + f * lift - k * (height * .16 * step + 1);
    rim.push(x + dx, b);
    if (p.rnd() < .75) {
      const width = k * p.rnd(3.7, 19);
      mark(p, x + dx, b, width, p.rnd(.32, 1.28), -.11, '#ff854355');
      if (p.rnd() < .58) mark(p, x + dx, b - 1.23, width * .55, p.rnd(.37, .93), .09, '#ffd48d61');
    }
  }
  rim.push(x + w, y + lift);
  for (let i = rim.length - 4; i >= 0; i -= 2) {
    const f = (rim[i] - x) / w;
    rim.push(rim[i], rim[i + 1] + (1 - f * f) * height * 1.24);
  }
  p.fill(rim, fill);
}

/** Long shadows in the distant cloud sea, tiny crests in the gaps. */
export function overcast(p: Plate): void {
  haze(p, 286, 637, 600, 85, '#cc3e2f43');
  haze(p, 609, 621, 336, 79, '#f5532f44', -14);
  haze(p, 1512, 609, 201, 79, '#ff44318d');
  haze(p, 111, 688, 647, 46, '#d0392537');
  haze(p, 590, 749, 478, 49, '#ac282331');
  haze(p, 960, 767, 277, 129, '#94252161', -28);
  haze(p, 1138, 840, 233, 165, '#8b1f2052', -65);
  haze(p, 433, 805, 396, 108, '#fe644036', -12);
  for (let i = 0; i < 270; i++) {
    const x = p.rnd(-42, 888);
    const y = p.rnd(584, 784);
    const r = p.rnd(8, 101);
    const h = p.rnd(2, y > 738 ? 17 : 7);
    mark(p, x, y, r, h, p.rnd(-2.5, 1.2), p.rnd() < .46 ? '#801d1614' : '#ff643318');
  }
  lightBreak(p, 468, 596, 262, 5.7, -2);
  lightBreak(p, 353, 618, 324, 4.8, -2.6);
  lightBreak(p, 377, 600, 91, 2.6, -.2);
  lightBreak(p, 618, 598, 136, 3.7, -1.6);
  bank(p, 496, 600, 215, 11, 0);
  bank(p, 483, 622, 117, 8, -1.8);
  lightBreak(p, 1486, 636, 112, 7, -.55);
}

/** Rotating billows crossing the lower reaches of a cliff. */
export function cloud(p: Plate, x: number, y: number, w: number, h: number, lift: number, colour: string): void {
  haze(p, x, y, w, h, colour + '3f', lift);
  for (let i = 0; i < w * .19; i++) {
    const f = p.rnd(-1, 1);
    const width = p.rnd(.17, .56) * h;
    const k = Math.sqrt(1 - f * f);
    const xx = x + f * w;
    const yy = y + f * lift + (Math.sin(f * 7) * .19 + p.rnd(-.55, .55)) * h * k;
    haze(p, xx, yy, width * 1.85, width, colour + '42', width * p.rnd(-1.08, .2));
    for (let j = 0; j < 4; j++) {
      const t = p.rnd(-1, 1);
      const l = width * p.rnd(.27, 1.15);
      mark(p, xx + t * width * 2, yy - t * width * .65 + p.rnd(-width, width),
        l, l * p.rnd(.25, .9), -l * p.rnd(.15, .92), colour + '1a');
    }
  }
}

// Project an advected noise field across the valley. The compressed layers
// of stratus rise into larger, rolling forms under the nearest precipices.
// No geometry is displaced, so a spire stays sharp even in dense cloud.
export function vapour(ctx: CanvasRenderingContext2D): void {
  if (typeof OffscreenCanvas === 'undefined') return;
  const top = 563;
  const h = HEIGHT - top;
  // The cloud field varies slowly across the valley and quickly in height.
  // Keep more vertical samples for the broken bands near the horizon.
  const veil = new OffscreenCanvas(Math.ceil(WIDTH * .63), Math.ceil(h * .82));
  const c = veil.getContext('2d');
  if (!c) return;
  const noise = turbulence();
  const fog = c.createImageData(veil.width, veil.height);
  const colour = fog.data;
  const dx = WIDTH / veil.width, dy = h / veil.height;
  let j = 0;
  for (let row = 0; row < veil.height; row++) {
    const y = top + row * dy;
    const fade = Math.min(1, (y - top) * .026);
    const rise = Math.min(1, Math.max(0, (y - 704) * .0054));
    const farY = 34 * Math.log1p((y - top) / 140);
    for (let i = 0; i < veil.width; i++) {
      const x = i * dx;
      const u = x * .029;
      const v = farY + rise * (x - 742) * .0082;
      const curl = noise(u * .47, v * .56 + 171);
      const cross = noise(u * .63, v * .39);
      const a = u + .61 * curl + .47 * cross;
      const b = v + (.29 + .65 * rise) * cross;
      const roll = noise(a, b + 45);
      const s = noise(a * 2.37 + .39 * roll, b * 2.61 + .38 * curl);
      const d = noise(a * 5.9 + .91 * s, b * 5.82 + .6 * roll);
      const fine = noise(a * 11 + 1.31 * d, b * 12 + s);
      const light = .21 * curl + .24 * roll + .32 * s + .24 * d + .17 * fine;
      const rim = Math.max(0, .31 - Math.abs(s + .26 * d + .24 * fine));
      const depth = (light + rim * roll) * (.42 + .41 * rise);
      colour[j++] = depth > 0 ? 255 : 115;
      colour[j++] = depth > 0 ? 96 : 17;
      colour[j++] = depth > 0 ? 66 : 24;
      colour[j++] = fade * (5 + 116 * Math.abs(depth));
    }
  }
  c.putImageData(fog, 0, 0);
  ctx.drawImage(veil, 0, top, WIDTH, h);
  veil.width = 0;
}
