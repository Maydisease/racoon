import type {LockMotion} from '../../lock-motion';

type Context = CanvasRenderingContext2D;

// The bridge deck is the fixed datum. Equal distances along it project to
// progressively shorter spans, so the trains slow and shrink towards the east.
const slope = -333 / 1600;
const depth = 0.000096;
const project = (u: number) => 800 - Math.expm1((800 - u) * depth) / depth;
const scaleAt = (x: number) => 1 + (800 - x) * depth;
const level = (x: number, h: number) => 745 + slope * x - h * 1.32 * scaleAt(x);
const consist = [5, 4, 3, 2, 1, 4, 2, 0];
const spacing = 3230;
const stars = [[755, 14], [942, 239], [981, 205], [679, 230], [476, 174],
  [526, 35], [921, 206], [1452, 164], [1126, 181], [1557, 224], [842, 226]];
const roofs = [[168, 396], [240, 468], [355, 446], [439, 423], [573, 362],
  [818, 385], [1009, 320], [1051, 332], [1250, 260], [1403, 272], [1441, 304]];
const windows = [[42, 369], [135, 381], [119, 341], [127, 411], [133, 480], [165, 464, 14],
  [472, 395], [464, 435], [602, 420], [892, 384], [1014, 394], [1072, 380], [1352, 394],
  [1424, 320], [1416, 340], [1438, 392], [1539, 418], [1555, 428]];
const reflections = [300, 984, 1248];
let cloud: Path2D;
let wisp: Path2D;
let water: Path2D;
let cables: Path2D;
let overhead: Path2D;

// The light atlas contains the two cab lights, four colours of bloom,
// a grazing reflection, a window highlight and the original shooting star.
function glow(ctx: Context, lights: HTMLImageElement, colour: number, x: number, y: number, radius: number, opacity: number): void {
  ctx.globalAlpha = opacity;
  ctx.drawImage(lights, colour * 192, 360, 192, 192, x - radius, y - radius, 2 * radius, 2 * radius);
}

function skyline(ctx: Context, t: number, lights: HTMLImageElement): void {
  // Two slivers of the original sky drift across the moon at different depths.
  cloud ??= new Path2D('M-40 74L110 142L78 143L257 186L-40 143Z');
  wisp ??= new Path2D('M-40 266L165 268L87 276L229 280L-40 296Z');
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.translate(22 * Math.sin(t * 0.118), 0);
  ctx.fillStyle = '#273e89';
  ctx.fill(cloud);
  ctx.translate(14 * Math.sin(t * 0.186), 0);
  ctx.fillStyle = '#d18abd';
  ctx.fill(wisp);
  ctx.restore();
  const phase = (t + 1.08) % 18;
  if (phase < 2.5) {
    const dt = phase - 1.08;
    ctx.globalAlpha = Math.min(1, phase * 1.8, (2.5 - phase) * 1.35);
    ctx.drawImage(lights, 204, 684, 432, 165, 511 + dt * 329, 146 - dt * 116, 288, 110);
  }
  for (let i = 0; i < stars.length; i++) {
    const [x, y] = stars[i];
    const twinkle = (0.5 + 0.5 * Math.sin(i * 8.1 + t * (1.2 + i * 0.072))) ** 5;
    glow(ctx, lights, 0, x, y, 22 + 35 * twinkle, 0.16 + twinkle * 0.72);
  }
  const beacon = (0.5 + 0.5 * Math.cos(t * 2.6)) ** 6;
  glow(ctx, lights, 1, 1250, 24, 42 + 20 * beacon, 0.52 + 0.48 * beacon);
  glow(ctx, lights, 3, 1250, 24, 32, beacon * 0.46);
  for (let i = 0; i < roofs.length; i++) {
    const [x, y] = roofs[i];
    glow(ctx, lights, 1, x, y, 38, (0.5 + 0.5 * Math.sin(i * 5 + t * 1.9)) ** 4 * 0.76);
  }
  for (let i = 0; i < windows.length; i++) {
    const [x, y, width] = windows[i];
    const lit = Math.sin(t * (0.37 + (i % 3) * 0.071) + i * 4.7);
    ctx.fillStyle = lit > 0 ? '#ffe6b0' : '#243672';
    ctx.globalAlpha = Math.min(0.94, Math.max(0, Math.abs(lit) - 0.72) * 6);
    ctx.fillRect(x, y - 1.15, width || 4, 2.3);
  }
  glow(ctx, lights, 0, 1216, 207, 84, 0.34 + 0.28 * Math.sin(t * 1.4));
}

function harbour(ctx: Context, t: number, boat: HTMLImageElement, lights: HTMLImageElement): void {
  // The moon's reflection is also visible above the western end of the deck.
  ctx.fillStyle = '#ffde94';
  for (let i = 0; i < 14; i++) {
    const ripple = 0.5 + 0.5 * Math.sin(t * 1.62 + i * 2.27);
    ctx.globalAlpha = ripple * 0.85;
    ctx.fillRect(177 + (i * 61 % 248) + 8 * ripple, 622 + (i * 17 % 27), 6 + 21 * ripple, 2);
  }
  // Only expose the water between the viaduct, its piers and the quayside railing.
  water ??= new Path2D('M315 872L1059 691L1066 703V891L315 922Z M1145 703L1166 666L1600 560V868L1145 887Z');
  ctx.save();
  ctx.clip(water);
  for (let i = 0; i < 64; i++) {
    const gold = i < 18;
    const x = gold ? 317 + (i * 71 % 139) : 490 + (i * 337 % 1110);
    const bottom = 936 - x * 0.0425;
    const y = bottom - (bottom - (950 - x * 0.244)) * ((i * 0.618) % 1);
    const ripple = 0.5 + 0.5 * Math.sin(t * (1.6 + i % 5 * 0.15) + i * 2.7);
    ctx.globalAlpha = (gold ? 0.9 : 0.58) * ripple;
    ctx.fillStyle = gold ? '#ffcf89' : i % 6 ? '#78caff' : '#ff99a6';
    ctx.fillRect(x + 7 * Math.sin(t * 0.82 + i), y + 1.3 * ripple, 4 + 28 * ripple, 1.6);
  }

  const x = ((1427 + t * 10.5) % 1900) - 158;
  const y = 866 + (1269 - x) * 0.035 + 1.4 * Math.sin(t * 1.67);
  ctx.translate(x, y);
  // A trail of broken reflections spreads and fades behind the stern.
  for (let i = 0; i < 26; i++) {
    const age = (i / 26 + t * 0.16) % 1;
    const length = 9 + 34 * age;
    ctx.fillStyle = i % 3 ? '#8dcbff' : '#ffbe92';
    ctx.globalAlpha = (1 - age) * 0.78;
    ctx.fillRect(83 - age * 262 + 7 * Math.sin(i * 33), 4 + (i % 5) * (1.3 + age * 4), length, 1.4);
  }
  ctx.rotate(Math.sin(t * 1.33) * 0.011);
  glow(ctx, lights, 3, -9, 7, 48, 0.17);
  glow(ctx, lights, 1, -15, -78, 46, 0.45 + 0.4 * Math.sin(t * 3.4));
  ctx.globalAlpha = 1;
  ctx.drawImage(boat, -109, -102, 240, 108);
  ctx.restore();
}

function express(ctx: Context, t: number, cars: HTMLImageElement, lights: HTMLImageElement): void {
  // Each row of the atlas is a different coach. Project its two couplers
  // independently, then shear the body along the rail between them.
  const front = (1219 + t * 137) % spacing;
  for (let u = front - spacing; u < 3920; u += spacing) {
    if (u < -640 || u > 3860) continue;
    for (let i = 0; i < consist.length; i++) {
      const tail = i === consist.length - 1;
      const a = u - i * 265;
      const left = project(a);
      const right = project(a + 265);
      if (left > (tail ? 1940 : 1600) || right < (i === 0 ? -340 : 0)) continue;
      const s = (right - left) / 265;
      const w = tail ? -s : s;
      const x = tail ? right - 4 * s : left;
      const bounce = Math.sin(t * 5.8 + i * 2.3) * 0.28;
      ctx.save();
      ctx.transform(w, w * (slope + 65 * depth), 0, s * 1.32, x, level(x, 49) - s * 59.4 + bounce);
      ctx.globalAlpha = 1;
      ctx.drawImage(cars, 0, consist[i] * 288, 696, 288, -8, -46, 348, 144);

      // Stationary sources across the river catch successive panes of glass.
      for (const source of reflections) {
        const shine = (source - x) / w - 67;
        if (shine <= -134 || shine >= 261) continue;
        const crop = Math.max(0, -shine);
        const span = Math.min(134, 261 - shine) - crop;
        ctx.globalAlpha = source === 300 ? 0.17 : 0.13;
        ctx.drawImage(lights, crop * 1.5, 694.5, span * 1.5, 142.5, shine + crop, 12, span, 41);
      }
      if (!i || tail) {
        ctx.globalAlpha = tail ? 0.24 : 0.45;
        ctx.drawImage(lights, 0, 552, 768, 132, 154, 89, 438, 15);
      }
      ctx.restore();

      if (!i || tail) {
        const lampX = x + w * 304;
        const lampY = level(lampX, 30) + bounce;
        ctx.globalAlpha = 0.94 + 0.06 * Math.sin(7 * t);
        if (tail) {
          ctx.drawImage(lights, 0, 222, 768, 138, lampX - 256 * s, lampY - 46 * s, 512 * s, 92 * s);
        } else {
          ctx.drawImage(lights, 0, 0, 768, 216, lampX - 256 * s, lampY - 72 * s, 512 * s, 144 * s);
        }
      }
    }
  }
}

function foreground(ctx: Context, t: number, posts: HTMLImageElement, lights: HTMLImageElement): void {
  if (!overhead) {
    overhead = new Path2D();
    for (const h of [135, 140]) {
      overhead.moveTo(0, level(0, h));
      overhead.lineTo(1600, level(1600, h));
    }
    for (let i = 0; i < 14; i++) {
      const x = project(i * 122);
      overhead.moveTo(x, level(x, 135));
      overhead.lineTo(x, level(x, 140));
    }
    cables = new Path2D('M-20 157Q34 225 85 246Q718 603 1576 43M-20 182L113 242Q773 623 1590 43M-12 408L76 350Q830 661 1574 150');
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#090c22';
  ctx.lineWidth = 1.5;
  ctx.stroke(overhead);
  ctx.strokeStyle = '#0a1434';
  ctx.lineWidth = 2;
  ctx.stroke(cables);
  ctx.drawImage(posts, 0, 0, 240, 1312, 24, 222, 120, 656);
  ctx.drawImage(posts, 240, 0, 208, 1312, 1518, 18, 104, 656);
  for (let i = 0; i < 11; i++) {
    const light = (0.5 + 0.5 * Math.cos(i * 0.82 - t * 1.62)) ** 5;
    glow(ctx, lights, 0, i * 156, 816 - i * 34, 78, 0.52 * light);
  }
}

export const motion: LockMotion = {
  width: 1600,
  height: 1000,
  background: 'base.webp',
  layers: ['coaches.webp', 'ferry.webp', 'lights.webp', 'masts.webp'],
  draw(ctx, t, images) {
    const [cars, boat, lights, posts] = images;
    ctx.imageSmoothingQuality = 'medium';
    skyline(ctx, t, lights);
    harbour(ctx, t, boat, lights);
    express(ctx, t, cars, lights);
    foreground(ctx, t, posts, lights);
  },
};
