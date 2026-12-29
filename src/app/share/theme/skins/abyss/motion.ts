import type {LockMotion} from '../../lock-motion';

type Context = CanvasRenderingContext2D;
const {sin, cos} = Math;
const deg = Math.PI / 180;

// Positions and curves use the original 1600 × 1000 illustration's coordinates.
// The atlas holds the two translucent bells, undersides and halos at 3×, with a 1× bell inset.
const jellies = [
  // x, y, scale, tilt, opacity, blue, pulse speed, phase
  [459, 122, .39, 28, .52, 1, 1.65, 3.6],
  [192, 529, .55, 18, .82, 1, 1.44, 5.4],
  [237, 245, 1.36, -23, 1, 0, 1.19, -.42],
  [84, 417, .4, 17, .75, 0, 1.68, 1.9],
  [1128, 213, .5, -17, .55, 1, 1.53, 1.3],
  [1317, 407, 1.17, 32, 1, 1, 1.31, 2.7],
  [1482, 168, .66, 12, 1, 0, 1.42, 4.9],
  [1044, 579, .32, 14, .62, 0, 1.75, .5],
];

const arms = [[-42, 5, .82, 10], [32, -3, .86, -20], [6, 3, 1.13, -6], [-17, 4, .69, 4]];
const fish = [
  [-55, 0, .98, 4], [-18, 18, .64, 7], [4, -9, 1.25, -4], [14, 35, .55, 16],
  [31, 60, .36, 20], [73, -26, .61, -7], [58, 10, .69, 11], [95, 30, .46, 5],
  [130, 21, .32, -5], [113, 62, .71, 4], [127, -7, .46, -9], [151, 42, .38, 12],
];
const schools = [
  [680, 103, 1.6, -13, .43, 19], [935, 674, 1, 2, .43, 11], [203, 524, .84, -11, .39, 14],
  [574, 620, 1.56, 11, .51, 21], [1115, 406, 1.22, 14, .6, 17],
];

// Surface origin, aperture, depth, bottom x, intensity.
const shafts = [
  [890, 14, 990, 365, 0.25],
  [657, 14, 576, 235, 0.16],
  [1281, 90, 611, 1165, 0.38],
  [1393, 78, 583, 1339, 0.27],
  [762, 19, 820, 236, 0.19],
  [1538, 18, 978, 1570, 0.23],
  [1289, 40, 645, 1171, 0.12],
  [1568, 63, 529, 1599, 0.34],
  [1502, 35, 694, 1503, 0.18],
  [769, 56, 641, 362, 0.12],
  [710, 60, 822, 145, 0.17],
  [509, 48, 1091, -431, 0.38],
  [1382, 10, 554, 1325, 0.32],
  [563, 16, 844, -125, 0.39],
  [1141, 64, 927, 852, 0.19],
  [703, 21, 373, 444, 0.32],
  [1520, 94, 578, 1530, 0.39],
  [938, 46, 861, 517, 0.17],
  [1383, 87, 559, 1326, 0.23],
  [1214, 11, 633, 1057, 0.12],
  [738, 90, 396, 476, 0.26],
  [1097, 8, 845, 801, 0.35],
  [1539, 93, 1005, 1573, 0.11],
];

// The glints closest to the viewer drift upwards. More distant specks stay in the water.
const motes = [
  [1535.3, 353.8, 2.1, 0.59, 10.5],
  [1285.5, 31, 1, 0.52, 5.7],
  [842.3, 533.6, 1.3, 0.55, 0],
  [601.6, 318.3, 1.9, 0.38, 0],
  [943.4, 856.6, 2, 0.59, 14.2],
  [239.3, 943.1, 1.3, 0.38, 14.6],
  [507.4, 687.5, 1.5, 0.5, 0],
  [1091.7, 769.3, 2, 0.42, 0],
  [380.2, 699.7, 2, 0.58, 0],
  [994, 244.9, 1.6, 0.43, 15.5],
  [960, 178, 1.9, 0.49, 0],
  [505.1, 574.4, 1.4, 0.53, 0],
  [383.3, 71.8, 1.4, 0.52, 12],
  [1333.5, 659.7, 1.7, 0.46, 0],
  [704.4, 361.7, 1.9, 0.35, 0],
  [57.1, 428.3, 1.3, 0.66, 0],
  [317.2, 224.5, 1.6, 0.55, 0],
  [320.4, 686.2, 1.3, 0.31, 10.6],
  [1201.5, 141, 1, 0.66, 0],
  [592.1, 608.1, 1.9, 0.59, 0],
  [296.8, 742.4, 1.9, 0.6, 0],
  [537.2, 371.7, 1.8, 0.61, 0],
  [1419.3, 260, 0.7, 0.23, 9.7],
  [669.4, 227.4, 2.2, 0.34, 0],
  [728.2, 619.3, 1.5, 0.4, 16],
  [587.6, 112.7, 2.1, 0.62, 0],
  [657.3, 437.8, 2.1, 0.31, 0],
  [393.2, 316.6, 0.9, 0.45, 10.7],
  [1571.5, 862.1, 2.1, 0.38, 0],
  [1268.1, 228.5, 1.9, 0.5, 0],
  [1572.2, 191.2, 2.1, 0.55, 0],
  [167.5, 183.8, 1.5, 0.45, 9.7],
  [1314.1, 284.1, 2, 0.68, 0],
  [409.6, 624.9, 1.4, 0.6, 0],
  [306.2, 178.6, 1.7, 0.5, 0],
  [39.4, 694.1, 1.8, 0.6, 8.5],
  [1096.8, 702.8, 1.4, 0.47, 0],
  [526.9, 601.2, 2.1, 0.39, 0],
  [534, 899.6, 2.1, 0.64, 0],
  [1569.4, 931.5, 2.2, 0.66, 0],
  [894, 438.4, 1.6, 0.29, 15.8],
  [110.5, 88.8, 2.2, 0.51, 0],
  [235.6, 433.7, 2, 0.5, 0],
  [1605.4, 392.6, 1.5, 0.28, 11.4],
  [771.2, 362, 2, 0.55, 0],
  [1073.2, 491.1, 1.5, 0.52, 0],
  [1187.6, 824.2, 1.6, 0.51, 0],
  [29.1, 300.7, 1.2, 0.54, 0],
  [1505.7, 474.3, 2, 0.53, 13.6],
  [27.7, 915.5, 1.8, 0.5, 0],
  [343.2, 696.1, 1.9, 0.42, 0],
  [494.5, 816.1, 1.2, 0.31, 14.3],
  [1212.5, 976.6, 2.1, 0.5, 0],
  [215.2, 698.4, 1.4, 0.22, 14.6],
  [1214.3, 248.4, 2.1, 0.56, 0],
  [1460.1, 565.5, 2.1, 0.61, 15.5],
  [1326, 427.2, 2, 0.44, 0],
  [1297.2, 10.6, 0.7, 0.56, 15.8],
  [1308.4, 8.6, 1.8, 0.62, 0],
  [24.6, 544.9, 1.5, 0.47, 0],
  [298.8, 437, 0.8, 0.31, 15.9],
  [783.2, 277.5, 1.9, 0.68, 0],
  [1597.1, 534.2, 1.9, 0.49, 0],
  [732.9, 794, 0.6, 0.51, 8],
  [1390.3, 322.8, 1.7, 0.55, 0],
  [481.7, 403.1, 0.8, 0.2, 5.7],
  [8.6, 334.9, 1.3, 0.57, 0],
  [353.8, 347.5, 1.5, 0.5, 0],
  [684.8, 64, 1.9, 0.67, 15.8],
  [1275.9, 149.1, 1.1, 0.21, 13],
  [1400.1, 989.8, 1.4, 0.47, 0],
  [1059, 310.8, 1.6, 0.41, 0],
  [788.2, 858, 1.1, 0.52, 14.3],
  [1338.1, 484.7, 1.7, 0.66, 0],
  [896.7, 382.8, 0.7, 0.36, 13.3],
  [865.2, 18.5, 1.5, 0.6, 0],
  [1586.7, 921.6, 1.8, 0.63, 0],
  [481, 954.6, 1.7, 0.41, 0],
];

const coralThreads = [
  [-106, -110, -81, 415, 1.7, 0.84],
  [-100, -100, -33, 418, 1.1, 0.95],
  [-92, -121, -149, 223, 2.2, 0.75],
  [-82, -86, 1, 243, 2, 0.97],
  [-73, -69, -131, 207, 1.2, 0.82],
  [-59, -22, -1, 436, 1.9, 0.93],
  [-44, -30, -60, 266, 1.5, 0.96],
  [-13, -32, 16, 442, 2.1, 0.66],
  [8, 33, -50, 450, 1.6, 0.9],
  [29, 49, 114, 287, 1.4, 0.83],
  [58, 91, -16, 266, 1.8, 0.93],
  [66, 81, 130, 414, 1.5, 0.64],
  [74, 67, 99, 281, 1.2, 0.73],
  [87, 103, 21, 301, 1.2, 0.99],
  [96, 118, 169, 406, 1.8, 0.63],
  [105, 86, 65, 257, 1, 0.87],
];

const iceThreads = [
  [-106, -142, -20, 431, 1.6, 0.94],
  [-100, -142, -144, 409, 1.7, 0.84],
  [-92, -94, -3, 454, 1.7, 0.84],
  [-82, -110, -97, 336, 1.1, 0.91],
  [-73, -95, -131, 266, 1.1, 0.8],
  [-59, -54, -56, 255, 1.2, 0.89],
  [-44, -54, 10, 376, 0.8, 0.73],
  [-13, -29, 37, 438, 1.5, 0.8],
  [8, -29, 90, 236, 2.1, 0.85],
  [29, 19, -17, 217, 0.9, 0.74],
  [58, 33, 105, 281, 1.4, 0.93],
  [66, 21, -5, 291, 1.3, 0.83],
  [74, 96, 93, 279, 1.2, 0.87],
  [87, 116, 152, 408, 1.9, 0.68],
  [96, 120, 78, 221, 1.9, 0.66],
  [105, 92, 180, 411, 1.2, 0.88],
];

function armInk(ctx: Context, blue: boolean, start: number, end: number): CanvasGradient {
  const ink = ctx.createLinearGradient(0, start, 0, end);
  ink.addColorStop(0, blue ? '#f0fcfff2' : '#fffbd5f2');
  ink.addColorStop(.13, blue ? '#92f8ffe8' : '#ffdfa9e8');
  ink.addColorStop(.38, blue ? '#30cce2bf' : '#ff926abf');
  ink.addColorStop(.83, blue ? '#1a95bc57' : '#eb566157');
  ink.addColorStop(1, blue ? '#30cce200' : '#ff926a00');
  return ink;
}

function pigments(ctx: Context) {
  const light = ctx.createLinearGradient(0, 0, 0, 1);
  light.addColorStop(0, '#89f6ff59');
  light.addColorStop(.3, '#5ee9f721');
  light.addColorStop(1, '#00bfdc00');
  const jelly = [coralThreads, iceThreads].map((threads, i) => ({
    arm: armInk(ctx, !!i, -8, 228),
    stems: threads.map(p => armInk(ctx, !!i, 5, p[3])),
  }));
  return {light, jelly};
}

const inks = new WeakMap<Context, ReturnType<typeof pigments>>();

// A change of refraction at the surface moves the far end of a shaft the most.
function water(ctx: Context, t: number, atlas: HTMLImageElement, light: CanvasGradient, wake: number) {
  ctx.fillStyle = light;
  for (let i = 0; i < shafts.length; i++) {
    const [x, w, depth, bottom, alpha] = shafts[i];
    const tide = wake * sin(.42 * t + x * .009);
    const ripple = wake * sin(.76 * t + i * 3.1 + x * .005);
    const width = w * (1 + .13 * ripple);
    const a = x + 8 * tide - 3 * ripple;
    const b = bottom + 34 * tide + 9 * ripple;
    ctx.save();
    ctx.globalAlpha = alpha * (1 + .28 * ripple - .12 * tide);
    ctx.scale(1, depth);
    ctx.beginPath();
    ctx.moveTo(a, 0);
    ctx.lineTo(a + width, 0);
    ctx.lineTo(b + width * 2, 1);
    ctx.lineTo(b, 1);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = '#b6f9fb';
  for (let i = 0; i < motes.length; i++) {
    const [x0, y0, r, alpha, halo] = motes[i];
    const y = y0 - t * (r * 2.4 + i % 5);
    const h = y - 1040 * Math.floor((y + 20) / 1040);
    const x = x0 + wake * (7 * sin(.63 * t + i) + 11 * sin(h * .01 + t * .23));
    const flicker = 1 + .28 * wake * sin(i * 3 + 1.21 * t);
    if (halo) {
      ctx.globalAlpha = .37 * flicker;
      ctx.drawImage(atlas, 1146, 672, 240, 240, x - halo, h - halo, 2 * halo, 2 * halo);
    }
    ctx.globalAlpha = alpha * flicker;
    ctx.beginPath();
    ctx.arc(x, h, r, 0, 2 * Math.PI);
    ctx.fill();
  }
}

function school(ctx: Context, t: number, index: number, wake: number) {
  const [x, y, s, a, alpha, speed] = schools[index];
  const phase = .25 * t + index * 2;
  // Wrap the complete group only when its trailing fish has cleared the edge.
  const travel = (1770 - x + speed * t) % 2100;
  ctx.save();
  ctx.translate(1770 - travel, y + 16 * wake * sin(phase));
  ctx.rotate((a - 8 * wake * cos(phase)) * deg);
  ctx.scale(s, s);
  ctx.fillStyle = '#88d7df';
  ctx.globalAlpha = alpha * .76;
  for (let i = 0; i < fish.length; i++) {
    const [dx, dy, scale, angle] = fish[i];
    const beat = wake * sin((6 - scale) * t + i + index);
    const fin = 22 - 3.4 * beat * beat;
    ctx.save();
    ctx.translate(dx + 5 * wake * sin(t * .53 + i), dy + 2.5 * wake * sin(t * .91 - i));
    ctx.scale(scale, scale);
    ctx.rotate((angle + beat * 2.6) * deg);
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.quadraticCurveTo(-6, -6, 4, -4);
    ctx.lineTo(10, -8);
    ctx.lineTo(8, -3);
    ctx.lineTo(15, 0);
    ctx.lineTo(fin, -5 + beat);
    ctx.lineTo(fin - 2, 1 + beat);
    ctx.lineTo(fin, 5 + beat);
    ctx.lineTo(15, 1);
    ctx.quadraticCurveTo(-4, 8, -15, 0);
    ctx.fill();
    ctx.globalAlpha = alpha * 1.25;
    ctx.fillStyle = '#115166';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-4, 0, 12, 1);
    ctx.quadraticCurveTo(-6, 8, -14, 0);
    ctx.fill();
    ctx.fillStyle = '#0a2834';
    ctx.beginPath();
    ctx.arc(-8, 0, .9, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// Cross sections of the four folded oral arms. Both edges and the fine veins
// share the same travelling displacement, keeping every fold attached.
function ribbon(c: Context, time: number, wake: number) {
  const a = 3 * wake * sin(time - .6);
  const b = 7 * wake * sin(time - 1.4);
  const d = 12 * wake * sin(time - 2.3);
  const e = 16 * wake * sin(time - 3.1);
  const f = 20 * wake * sin(time - 3.9);
  c.beginPath();
  c.moveTo(-8, -7);
  c.quadraticCurveTo(-30 + a, 21, -12 + a, 36);
  c.bezierCurveTo(-30 + a, 56, -1 + b, 58, -10 + b, 74);
  c.quadraticCurveTo(-11 + b, 81, -4 + b, 83);
  c.quadraticCurveTo(8 + b, 80, 2 + b, 98);
  c.bezierCurveTo(-11 + d, 119, 20 + d, 113, 13 + d, 127);
  c.bezierCurveTo(6 + d, 141, 27 + d, 133, 30 + e, 151);
  c.bezierCurveTo(34 + e, 166, 3 + e, 163, 17 + e, 194);
  c.bezierCurveTo(31 + e, 225, 49 + f, 209, 45 + f, 228);
  c.quadraticCurveTo(65 + f, 216, 34 + e, 185);
  c.bezierCurveTo(24 + e, 175, 54 + e, 158, 46 + d, 138);
  c.quadraticCurveTo(43 + d, 125, 32 + d, 123);
  c.quadraticCurveTo(39 + d, 106, 28 + b, 98);
  c.quadraticCurveTo(35 + b, 87, 22 + b, 78);
  c.bezierCurveTo(36 + b, 66, 23 + a, 53, 9 + a, 50);
  c.quadraticCurveTo(2 + a, 42, 14 + a, 36);
  c.quadraticCurveTo(24 + a, 23, 8, -8);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(0, 5);
  c.quadraticCurveTo(16 + a, 24, 3 + a, 38);
  c.quadraticCurveTo(-10 + a, 52, 11 + b, 64);
  c.quadraticCurveTo(23 + b, 84, 12 + b, 101);
  c.quadraticCurveTo(1 + d, 118, 30 + d, 131);
  c.quadraticCurveTo(58 + e, 149, 32 + e, 167);
  c.quadraticCurveTo(6 + e, 185, 51 + f, 213);
  c.moveTo(-12 + a, 36);
  c.quadraticCurveTo(-4 + a, 46, 9 + a, 40);
  c.moveTo(-9 + b, 73);
  c.quadraticCurveTo(-1 + b, 80, 23 + b, 77);
  c.moveTo(4 + b, 103);
  c.quadraticCurveTo(2 + d, 113, 31 + d, 111);
  c.moveTo(21 + e, 160);
  c.lineTo(44 + e, 158);
  c.stroke();
}

function jelly(ctx: Context, t: number, atlas: HTMLImageElement, row: number[],
               ink: ReturnType<typeof pigments>['jelly'][number], wake: number) {
  const [x, y, s, tilt, opacity, blue, rate, phase] = row;
  const flow = .62 * t + phase;
  const cycle = rate * t + phase + .17 * sin(flow);
  // The rim draws in quickly and opens slowly. The jet lifts the body
  // slightly after contraction, while the outer filaments trail behind.
  const squeeze = wake * (.83 * sin(cycle) + .19 * sin(2 * cycle));
  const rim = 1 - .096 * squeeze;
  const height = 1 + .069 * squeeze;
  const lift = wake * (8 * sin(cycle - .83) + 1.4 * sin(2 * cycle - 1.46));
  const roll = wake * (3.1 * sin(flow * .67 + phase) + .95 * sin(cycle - .44));
  const drift = wake * (16 * sin(.27 * t + phase) + 6 * sin(flow));
  const bob = wake * (15 * cos(.34 * t + phase * 3) - 4 * sin(flow * .79));
  ctx.save();
  ctx.translate(x + drift, y + bob);
  ctx.rotate((tilt + roll) * deg);
  ctx.scale(s, s);
  ctx.translate(0, -lift);

  ctx.globalAlpha = opacity * (1 + wake * (.13 * sin(cycle - .55) - .13));
  ctx.drawImage(atlas, 528 * blue, 666, 528, 528, -248, -248, 496, 496);
  ctx.globalAlpha = opacity * opacity;
  // Use the smaller bells baked into the bottom of the atlas to keep the
  // distant ribs from shimmering as WebKit downsamples them in motion.
  const res = s < 1 ? 1 : 3;
  const offset = res === 1 ? 1206 : 0;
  const left = (8 + 256 * blue) * res;
  ctx.drawImage(atlas, left, offset + 148 * res, 240 * res, 72 * res, -120 * rim, -28, 240 * rim, 72);

  const threads = blue ? iceThreads : coralThreads;
  for (let i = 0; i < threads.length; i++) {
    const [root, p, q, end, width, alpha] = threads[i];
    const angle = flow + i * .44 + .34 * t;
    const tip = wake * (21 * sin(flow - 2.3) + 13 * sin(angle - end * .014));
    const mid = root + 25 + wake * (12 * sin(flow - 1.4) + 9 * sin(angle - 2));
    const bend = q + wake * (9 * sin(flow - .85) + 7 * sin(angle - 1.35));
    const span = 1 + wake * .033 * sin(cycle - 1 - i * .15);
    ctx.globalAlpha = opacity * alpha;
    ctx.lineWidth = width;
    ctx.strokeStyle = ink.stems[i];
    ctx.beginPath();
    ctx.moveTo(root * rim, 5);
    ctx.bezierCurveTo(p + root * (rim - 1) * .6 + wake * 6 * sin(angle), 72,
      bend, 121 * span, mid, 173 * span);
    // Reflect the last control point to keep the two Béziers tangent.
    ctx.bezierCurveTo(2 * mid - bend, 225 * span, 2 * root + 65 - q + tip * .63,
      end * .76 * span, p + 80 + tip, end * span);
    ctx.stroke();
  }

  ctx.globalAlpha = opacity * opacity;
  ctx.fillStyle = ctx.strokeStyle = ink.arm;
  ctx.lineWidth = 2;
  for (let i = 0; i < arms.length; i++) {
    const [dx, dy, scale, a] = arms[i];
    ctx.save();
    ctx.translate(dx * rim, dy);
    ctx.rotate((a + wake * 2.6 * sin(flow + i - .7)) * deg);
    ctx.scale(scale, scale * (1 + .02 * lift / 8));
    ribbon(ctx, cycle * .84 + i * .79, wake);
    ctx.restore();
  }

  ctx.globalAlpha = opacity;
  ctx.drawImage(atlas, left, offset + res, 240 * res, 144 * res, -120 * rim, -110 * height, 240 * rim, 144 * height);
  ctx.globalAlpha = opacity * wake * (.12 + .1 * sin(cycle - .53));
  ctx.drawImage(atlas, 1146, blue ? 672 : 960, 240, 240, -78, -74, 156, 114);
  ctx.restore();
}

// Small chains of bubbles released by the reef. Their path bends with the
// current and the bubbles expand as pressure falls nearer the surface.
const vents = [[153, 833, .82], [395, 913, .57], [1210, 865, .67], [1490, 673, .95]];
function bubbles(ctx: Context, t: number, wake: number) {
  for (let i = 0; i < vents.length; i++) {
    const [x, y, s] = vents[i];
    for (let k = 0; k < 6; k++) {
      const age = (t * (.032 + .017 * s) + i * .34 + k * .054 + (k > 2 ? .32 : 0)) % 1;
      const size = s * (4 + 2 * cos(7.6 * k + i)) * (.75 + age);
      const left = x + 41 * sin(4 * age + i) + 8 * cos(k + 1.3 * t) + 15 * sin(age * 13);
      ctx.globalAlpha = .49 * s * wake * sin(age * Math.PI);
      const top = y * (1 - age);
      ctx.lineWidth = .65;
      ctx.strokeStyle = '#70d2e2';
      ctx.beginPath();
      ctx.arc(left, top, size, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#d7f5ee';
      ctx.beginPath();
      ctx.arc(left, top, size * .72, 3.4, 4.37);
      ctx.stroke();
    }
  }
}

export const motion: LockMotion = {
  width: 1600,
  height: 1000,
  background: 'water.webp',
  layers: ['plankton.webp', 'reef.webp'],
  draw(ctx, t, [atlas, reef]) {
    let palette = inks.get(ctx);
    if (!palette) {
      palette = pigments(ctx);
      inks.set(ctx, palette);
    }
    const wake = 1 - Math.exp(-t * t * .48);
    ctx.lineCap = ctx.lineJoin = 'round';
    water(ctx, t, atlas, palette.light, wake);
    for (let i = 0; i < 3; i++) school(ctx, t, i, wake);
    bubbles(ctx, t, wake);
    for (const row of jellies) jelly(ctx, t, atlas, row, palette.jelly[row[5]], wake);
    for (let i = 3; i < schools.length; i++) school(ctx, t, i, wake);
    ctx.globalAlpha = 1;
    ctx.drawImage(reef, 0, 375, 1600, 625);
  },
};
