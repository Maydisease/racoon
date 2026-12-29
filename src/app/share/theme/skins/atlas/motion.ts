import type {LockMotion} from '../../lock-motion';

type Brush = CanvasRenderingContext2D;
const {sin, cos, PI} = Math;
const deg = PI / 180;

// 取两层山丘相交处的上轮廓，沿原画曲线裁剪云海，留出钟楼屋顶和风向标。
const sky = new Path2D(
  'M-10 405Q49.9 419.17 113.54 453.26Q159.34 466.62 197.88 494.09' +
  'Q266.94 479.4 326.33 486.58L331 471L336.52 487.99Q389.32 496.17 434.25 522.15' +
  'Q453.14 521.94 471.12 523.33Q535.22 492.53 632 537Q777 477 858 541Q997 456 1162 517' +
  'Q1268.57 422.76 1403.06 456.51Q1429.98 452.22 1455.02 451.16Q1510.36 395.48 1610 378V-10H-10Z' +
  'M329 455H331V471H329Z',
);
const wisp = new Path2D('M0 21L66 15Q75 3 92 8Q120-10 148 9L172 12L131 13L240 21ZM84 28H210L131 32ZM198 17L345 24H263Z');
const wisps = [[172, 107, .9], [805, 188, .74], [1132, 277, .85], [503, 287, 1.55],
  [612, 350, 1], [1043, 438, 1], [92, 435, 1.8]];
const banks = [[935, 255, 1.03], [752, 388, .62], [-15, 333, 1.1], [337, 400, .68], [1660, 330, .88]];

function cirrus(ctx: Brush, start: number, end: number, offset: number) {
  ctx.fillStyle = '#fffcdd';
  for (let i = start; i < end; i++) {
    const [x, y, scale] = wisps[i];
    ctx.save();
    ctx.translate(1650 - (1650 - x + offset) % 2300, y);
    ctx.scale(scale, scale);
    ctx.fill(wisp);
    ctx.restore();
  }
}

function clouds(ctx: Brush, t: number, cloud: HTMLImageElement) {
  ctx.save();
  ctx.clip(sky);
  cirrus(ctx, 0, 4, 7 * t);
  // 大云团留在画框两侧，远处积云穿过整个山谷。
  ctx.drawImage(cloud, -523 - 48 * sin(t * .12), 18, 1178, 437);
  ctx.drawImage(cloud, 1116 - 62 * sin(t * .105), 30, 1190.4, 441.6);
  for (const [x, y, scale] of banks) {
    const left = 1670 - (1670 - x + 4.6 * t) % 2320;
    ctx.drawImage(cloud, left - 36 * scale, y - 2 * scale, 620 * scale, 230 * scale);
  }
  cirrus(ctx, 4, wisps.length, 12 * t);
  ctx.restore();
}

const gulls = [[958, 263, .74, -11], [894, 235, .46, 0], [912, 293, .43, 8],
  [835, 322, .68, 0], [1224, 85, .45, 0], [1260, 99, .54, 6]];

function flock(ctx: Brush, t: number) {
  ctx.fillStyle = '#2a5d67';
  for (let i = 0; i < gulls.length; i++) {
    const [x, y, s, tilt] = gulls[i];
    const phase = t + i * 1.32;
    // 两三下扇翅后借上升气流滑翔。
    const beat = Math.max(0, sin(phase * 1.13)) ** 3 * sin(phase * 10.8);
    const tip = 14 * beat;
    ctx.save();
    ctx.translate(1760 - (1760 - x + t * (i < 4 ? 20 : 12)) % 1960,
      y + 18 * sin(.51 * t) + 7 * sin(phase * .88) - 2 * beat);
    ctx.rotate(tilt * deg + .16 * sin(phase * .71));
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-23, -6 + tip);
    ctx.quadraticCurveTo(-8, -7 + tip * .44, 0, 1);
    ctx.quadraticCurveTo(12, -12 + tip * .44, 24, -11 + tip);
    ctx.quadraticCurveTo(7, -5 + tip * .5, 1, 7);
    ctx.lineTo(-1, 9);
    ctx.quadraticCurveTo(-8, tip * .5, -23, -6 + tip);
    ctx.fill();
    ctx.restore();
  }
}

const route = new Path2D('M-10 59C365-18 987 365 1099 115S487 157 903 306S1680 257 1640 15');
// 展开原画的三个连续三次贝塞尔段，接缝两侧共用切线。向画框外延伸后再循环。
const arcs = [
  [-10, 59, 365, -18, 987, 365, 1099, 115],
  [1099, 115, 1211, -135, 487, 157, 903, 306],
  [903, 306, 1319, 455, 1680, 257, 1640, 15],
];
const dash = [9, 7];
const paper = new Path2D('M-96-12L92 3L-19 45L-3 13Z');
const fold = new Path2D('M-96-12L92 3L-6 15L-33 9L66 3Z');
const shadow = new Path2D('M-19 45L-11 16L77 4Z');

function airmail(ctx: Brush, t: number) {
  ctx.save();
  ctx.strokeStyle = '#fff8cd';
  ctx.lineWidth = 2.8;
  ctx.setLineDash(dash);
  ctx.stroke(route);
  const p = (2.455 + t / 8.7) % 3.25 - .1;
  const index = Math.max(0, Math.min(2, Math.floor(p)));
  const [x0, y0, x1, y1, x2, y2, x3, y3] = arcs[index];
  const u = p - index;
  const v = 1 - u;
  const x = v ** 3 * x0 + 3 * v * u * (v * x1 + u * x2) + u ** 3 * x3;
  const y = v ** 3 * y0 + 3 * v * u * (v * y1 + u * y2) + u ** 3 * y3;
  const dx = v * v * (x1 - x0) + 2 * v * u * (x2 - x1) + u * u * (x3 - x2);
  const dy = v * v * (y1 - y0) + 2 * v * u * (y2 - y1) + u * u * (y3 - y2);
  const scale = .33 + .001 * y;
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx) - .15 - .07 * cos(1.85 * t));
  ctx.scale(scale, scale * (.86 + .14 * cos(2.1 * t)));
  ctx.translate(6, -15);
  ctx.fillStyle = '#fffde4';
  ctx.fill(paper);
  ctx.fillStyle = '#ed552f';
  ctx.fill(fold);
  ctx.fillStyle = '#135357';
  ctx.fill(shadow);
  ctx.restore();
}

const wind = [[-56, -6, 170], [0, 31, 218], [30, 46, 122], [-8, -33, 68]];
const blade = new Path2D('M-20 0Q-8-81-16-1Q-23 85-20 0Z');

function airship(ctx: Brush, t: number, ship: HTMLImageElement) {
  ctx.save();
  // 重心在吊舱上方。让艇首略先于起伏抬起，尾桨与桅杆都用船体坐标。
  const drift = .19 * t;
  const scale = .76 + .025 * sin(drift);
  ctx.translate(78 + 64 * sin(drift) + 54 * (1 - cos(drift)), 258 - 14 * sin(.74 * t) - 11 * sin(.29 * t));
  ctx.rotate(-9 * deg);
  ctx.scale(scale, scale);
  ctx.translate(345, 0);
  ctx.rotate(-.026 * sin(.74 * t + .95) + .021 * cos(.32 * t));
  ctx.translate(-345, 0);
  ctx.strokeStyle = '#ccffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < wind.length; i++) {
    const [x, y, length] = wind[i];
    const start = x + 13 * sin(t * 3 + i * 2);
    ctx.moveTo(start, y);
    ctx.lineTo(start - length - 24 * sin(t * 2 + i), y + length * .05);
  }
  ctx.stroke();
  ctx.drawImage(ship, -34, -126, 726, 280);

  const wave = sin(t * 5.2);
  ctx.fillStyle = '#fff5cd';
  ctx.beginPath();
  ctx.moveTo(327, -117);
  ctx.quadraticCurveTo(317, -114 - wave * 5, 294, -110 + wave * 6);
  ctx.quadraticCurveTo(313, -108 - wave * 6, 327, -107);
  ctx.fill();

  ctx.translate(-18, 0);
  ctx.transform(1, 0, .085 * sin(t * 12), cos(t * 12), 0, 0);
  ctx.translate(18, 0);
  ctx.fillStyle = '#194751';
  ctx.strokeStyle = '#f7c078';
  ctx.fill(blade);
  ctx.stroke(blade);
  ctx.restore();
}

const steam = new Path2D('M0 0Q1-18 34-18Q36-42 72-41Q84-65 118-60Q143-95 174-78Q202-105 248-93Q315-124 391-108Q329-110 275-88L322-92Q249-65 135-42Q75-32 70-13Q44 5 20 0Z');
const vapor = new Path2D('M1 2Q23-18 52-21Q73-48 161-64L95-40Q68-5 30-5L46 0Z');

function railway(ctx: Brush, t: number, train: HTMLImageElement, trees: HTMLImageElement) {
  // 轮轨接触点固定为 y=722，最后一节车厢完全离开才从右边重新进场。
  const travel = t * 74;
  const x = 1630 - (646 + travel) % 2370;
  ctx.save();
  ctx.translate(x + 33, 668);
  ctx.fillStyle = '#fff5c7';
  ctx.save();
  ctx.scale(1 + .045 * sin(t * 1.27), 1 + .08 * sin(t * 1.81));
  ctx.fill(steam);
  ctx.restore();
  // 每团蒸汽从烟囱喷出，离车后上升并逐渐消散。
  for (let i = 0; i < 8; i++) {
    const age = (t / 4.8 + i / 8) % 1;
    const size = 8 + age * 18;
    ctx.globalAlpha = Math.min(age * 25, 1) * (1 - age ** 3);
    ctx.beginPath();
    ctx.ellipse(6 + 364 * age, -4 - 104 * (1 - (1 - age) ** 2), size * 1.7, size * .72, -.4 + .32 * age, 0, 2 * PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fffef0';
  ctx.scale(1 + .1 * sin(2.7 * t), 1 + .12 * sin(3.2 * t));
  ctx.fill(vapor);
  ctx.restore();

  ctx.drawImage(train, x - 2, 662, 724, 64);
  // 连杆随半径为 8 的动轮转动。
  const crankX = x + 26 + 3 * cos(travel / 8);
  const crankY = 715 - 3 * sin(travel / 8);
  ctx.fillStyle = '#db9860';
  ctx.fillRect(crankX, crankY - .8, 72, 1.6);
  ctx.fillStyle = '#ffda89';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    ctx.moveTo(crankX + 18 * i + 1.6, crankY);
    ctx.arc(crankX + 18 * i, crankY, 1.6, 0, 2 * PI);
  }
  ctx.fill();
  ctx.drawImage(trees, 0, 540, 454, 186);
}

// 每束反光都限制在单个桥孔的水面内。
const ripples = [[600, 884], [619, 927], [755, 863], [738, 905], [874, 887], [888, 937], [1011, 872]];
function river(ctx: Brush, t: number) {
  ctx.fillStyle = '#fff8cd';
  for (let i = 0; i < ripples.length; i++) {
    const [x, y] = ripples[i];
    const phase = t * (1.04 + i * .036) + i * 3.7;
    const gleam = .5 - .5 * cos(phase);
    const w = 16 * gleam;
    const center = x + 9 * sin(phase * .67);
    ctx.globalAlpha = .66 * gleam;
    ctx.beginPath();
    ctx.moveTo(center - w, y + 1);
    ctx.lineTo(center + w, y - 1.6);
    ctx.lineTo(center + w * .42, y + .8);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export const motion: LockMotion = {
  width: 1600,
  height: 1000,
  background: 'valley.webp',
  layers: ['cloud.webp', 'airship.webp', 'express.webp', 'cypresses.webp'],
  draw(ctx, t, images) {
    clouds(ctx, t, images[0]);
    airmail(ctx, t);
    flock(ctx, t);
    airship(ctx, t, images[1]);
    railway(ctx, t, images[2], images[3]);
    river(ctx, t);
  },
};
