import type {LockMotion} from '../../lock-motion';

type Context = CanvasRenderingContext2D;
type Atlas = HTMLImageElement;
type Visit = ReturnType<typeof visit>;
const rad = Math.PI / 180;
const {sin, cos, abs} = Math;

// Each cutout in garden.webp is drawn at 3×. Coordinates include transparent
// gutters so bilinear sampling never picks up the neighbouring petals.
function part(ctx: Context, art: Atlas, x: number, y: number, w: number, h: number, pivotX: number, pivotY: number) {
  ctx.drawImage(art, 3*x, 3*y, 3*w, 3*h, -pivotX, -pivotY, w, h);
}

function ease(x: number) {
  x = Math.min(1, Math.max(0, x));
  return x*x*(3 - 2*x);
}

// The breeze travels from the western panes. Stiffer stems respond later
// than the tips of the leaves and neighbouring plants share the same gust.
function wind(t: number, x: number) {
  return sin(t*1.19 - x*.0039) + .34*sin(t*2.23 - x*.0071) + .17*sin(t*3.21 - x*.0099);
}

function foliage(ctx: Context, art: Atlas, t: number, fade: number, start: number, end: number) {
  for (let i = start; i < end; i++) {
    const [x, y, scale, tilt] = leaves[i];
    const size = abs(scale);
    const gust = wind(t, x + tilt*4) + .27*sin(t*2.8 + i*2.3);
    const angle = tilt*rad + (.016 + .006*size)*fade*gust;
    const s = sin(angle), c = cos(angle);
    ctx.save();
    ctx.transform(c*scale, s*scale, -s*size, c*size, x, y);
    part(ctx, art, 52, 1, 84, 466, 42, 463);
    ctx.restore();
  }
}

const enum Color {Violet, Lilac, Ivory, Bud}

function iris(ctx: Context, art: Atlas, t: number, fade: number, color: Color,
              x: number, y: number, scale: number, tilt: number, nectar?: Visit) {
  const size = abs(scale);
  const gust = wind(t - .19, x);
  const lean = (.012*gust + .003*sin(1.71*t + x))*fade;
  const angle = rad*tilt + lean;
  const s = sin(angle), c = cos(angle);
  // Rotate at the buried end of the stem, never at the flower's centre.
  const stem = Math.min(1050 - y, (color === Color.Bud ? 500 : 735)*size);
  x += stem*(s - sin(rad*tilt));
  y += stem*(cos(rad*tilt) - c);
  ctx.save();
  ctx.transform(c*scale, s*scale, -s*size, c*size, x, y);
  if (color === Color.Bud) {
    part(ctx, art, 138, 1, 84, 640, 42, 133);
    ctx.restore();
    return;
  }
  part(ctx, art, 2, 1, 44, 744, 22, 3);
  part(ctx, art, 232, 572, 170, 156, 78, 12);

  // The lateral petals give at the throat. The standard catches the gust
  // first, while the heavier lower petal trails it.
  const wave = fade*sin(2.64*t + tilt);
  const twist = .017*fade*wind(t + .16, x)*Math.sign(scale);
  // Only the visited petal yields slightly under the butterfly.
  const onRight = (x < 800) === (scale > 0);
  const pressure = nectar ? .021*nectar.landed*abs(nectar.scale) : 0;
  const left = 3*rad + .63*twist + .017*wave - (onRight ? 0 : pressure);
  const right = 5*rad + .75*twist - .019*wave + (onRight ? pressure : 0);
  ctx.save();
  ctx.translate(-1, 4);
  ctx.rotate(left);
  part(ctx, art, 226, color*174, 168, 168, 164, 112);
  ctx.restore();
  ctx.save();
  ctx.translate(2, -4);
  ctx.rotate(right);
  ctx.scale(-.95, .95);
  part(ctx, art, 226, color*174, 168, 168, 164, 112);
  ctx.restore();
  ctx.save();
  ctx.rotate(twist + .01*wave);
  part(ctx, art, 401, color*184, 148, 180, 73, 174);
  ctx.restore();
  ctx.rotate(-.6*twist + .009*wave);
  part(ctx, art, 554, color*184, 138, 180, 69, 64);
  ctx.restore();

  if (nectar) {
    // Project the gold stripe on this petal through both hinges. A resting
    // butterfly stays in contact even when the flower leans away.
    const a = onRight ? right : left;
    const u = onRight ? 62 : -62;
    const dx = scale*((onRight ? 2 : -1) + u*cos(a) + 7*sin(a));
    const dy = size*((onRight ? -4 : 4) + u*sin(a) - 7*cos(a));
    nectar.x = x + c*dx - s*dy;
    nectar.y = y + s*dx + c*dy;
  }
}

// Key poses give each insect a different route, with a pair of stationary
// poses for feeding. Cubic tangents are shared across the loop boundary.
type Pose = [x: number, y: number, bearing: number, feeding?: boolean];
const west: Pose[] = [
  [529, 383, -29], [450, 304, -36], [394, 242, -6], [354, 285, -22],
  [0, 0, -39, true], [0, 0, -39, true], [419, 314, 49], [491, 354, 24],
  [458, 464, -17], [511, 511, 32], [567, 435, 12],
];
const east: Pose[] = [
  [1149, 300, 20], [1192, 210, 35], [1312, 246, 53], [1346, 339, 23],
  [0, 0, 41, true], [0, 0, 41, true], [1283, 354, -32], [1230, 289, -13],
  [1128, 228, -52], [1042, 273, -16], [1084, 353, 32],
];
const small: Pose[] = [
  [1016, 427, -6], [1042, 509, 27], [1095, 545, 33],
  [0, 0, 47, true], [0, 0, 47, true], [1062, 512, -35], [1100, 418, 15],
  [1053, 375, -27],
];

function curve(a: Pose, b: Pose, c: Pose, d: Pose, axis: 0 | 1 | 2, perch: number, u: number) {
  const p = a[3] && axis !== 2 ? perch : a[axis];
  const q = b[3] && axis !== 2 ? perch : b[axis];
  const r = c[3] && axis !== 2 ? perch : c[axis];
  const s = d[3] && axis !== 2 ? perch : d[axis];
  const v = b[3] ? 0 : (r - p)*.5;
  const w = c[3] ? 0 : (s - q)*.5;
  return q + (r - q)*ease(u) + u*(1-u)*((1-u)*v - u*w);
}

function visit(t: number, route: Pose[], scale: number, duration: number, frequency: number) {
  const count = route.length;
  const phase = t/duration % count;
  const i = Math.floor(phase), u = phase - i;
  const a = route[(i + count - 1) % count], b = route[i];
  const c = route[(i + 1) % count], d = route[(i + 2) % count];
  const landed = b[3] ? (c[3] ? 1 : 1 - ease(3*u)) : c[3] ? ease(3*u - 2) : 0;
  return {x: 0, y: 0, a, b, c, d, u, landed, scale, frequency};
}

function butterfly(ctx: Context, art: Atlas, t: number, fade: number, nectar: Visit) {
  const {a, b, c, d, u, landed, scale, frequency} = nectar;
  const airborne = 1 - landed;
  const size = abs(scale);
  const nod = landed*(.5 + .5*sin(4.6*t));
  const flutter = t*frequency + 1.7*sin(3.8*t) + .45*sin(7.3*t);
  const angle = curve(a,b,c,d,2,0,u)*rad + fade*.09*sin(4.3*t)*airborne + .055*nod;
  const reach = (18 - 2*nod)*size;
  const x = curve(a,b,c,d,0,nectar.x - sin(angle)*reach,u) +
    airborne*fade*(5*sin(4.51*t) + 10*sin(.63*t + scale));
  const y = curve(a,b,c,d,1,nectar.y + cos(angle)*reach,u) +
    airborne*fade*(7*sin(5.2*t + scale) + 2.2*sin(flutter) + 13*sin(.92*t - scale));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, size);

  // Projection of two wings folding toward the viewer. Their tips sweep
  // forward as they fold, and a bank foreshortens one side more than the other.
  const beat = .5 - .5*cos(flutter);
  const fold = airborne*beat*1.34 + landed*(.76 + .51*sin(t*2.3));
  const bank = .13*airborne*sin(t*3.1);
  ctx.save();
  ctx.transform(cos(fold + bank), .31*sin(fold), 0, 1, 0, 0);
  part(ctx, art, 405, 574, 64, 82, 61, 56);
  ctx.restore();
  ctx.save();
  ctx.transform(cos(fold - bank), -.34*sin(fold), 0, 1, 0, 0);
  part(ctx, art, 476, 574, 54, 82, 2, 56);
  ctx.restore();
  part(ctx, art, 541, 597, 32, 54, 16, 33);
  ctx.restore();
}

function light(ctx: Context, art: Atlas, t: number, fade: number) {
  // The two amber panes are the light sources. Keep the top edges fixed to
  // the glass as the two fans of refracted sunlight open over the garden.
  for (let side = -1; side <= 1; side += 2) {
    const x = 800 + side*441;
    const shine = fade*(.59 + .41*sin(.87*t + side*1.49));
    ctx.save();
    ctx.translate(x, 132);
    ctx.rotate(side*(.48 + .051*sin(.37*t)));
    ctx.scale(1.36, 1.6);
    ctx.globalAlpha = .29*shine;
    part(ctx, art, 697, 1, 96, 463, 32, 26);
    ctx.rotate(side*.32);
    ctx.scale(.43, .82);
    ctx.globalAlpha = .21*shine;
    part(ctx, art, 697, 1, 96, 463, 32, 26);
    ctx.restore();
    ctx.globalAlpha = .69*shine;
    ctx.drawImage(art, 678*3, 587*3, 336, 336, x-74, 58, 148, 148);
    ctx.drawImage(art, 586*3, 610*3, 84, 120, x-14, 112, 28, 40);
  }
  // Pinpoints advance along the painted reflections on the lake, behind
  // the bronze rails. The still lines are part of the original background.
  for (let i = 0; i < water.length; i++) {
    const [x, y, length] = water[i];
    const phase = 1.43*t + i*8.37;
    const width = length*(.65 + .25*sin(phase));
    ctx.globalAlpha = fade*.39*(1 + cos(phase));
    ctx.drawImage(art, 414*3, 680*3, 396, 30, x + length*.49*sin(phase) - width/2, y-6, width, 12);
  }
  ctx.globalAlpha = 1;
}

function sparkles(ctx: Context, art: Atlas, t: number, fade: number, start: number, end: number) {
  const opacity = start ? 1 : .76;
  for (let i = start; i < end; i++) {
    const [x, y, scale] = glints[i];
    const glow = .5 + .5*sin((1.36 + .19*(i%7))*t + i*3.52);
    const r = scale*(1 + fade*(.91*glow - .75));
    ctx.globalAlpha = opacity*(1 - .88*fade*(1 - glow));
    ctx.drawImage(art, 586*3, 610*3, 84, 120, x-14*r, y-20*r, 28*r, 40*r);
  }
  ctx.globalAlpha = 1;
}

export const motion: LockMotion = {
  width: 1600, height: 1000,
  background: 'base.webp',
  layers: ['garden.webp'],
  draw(ctx, t, images) {
    const art = images[0];
    const fade = ease(t/.9);
    const left = visit(t, west, .95, 1.38, 18.6);
    const right = visit(t, east, -1.22, 1.84, 15.1);
    const lilac = visit(t, small, .55, 1.19, 22.7);
    light(ctx, art, t, fade);
    sparkles(ctx, art, t, fade, 0, 47);

    // Preserve the three overlapping banks of leaves from the illustration.
    foliage(ctx, art, t, fade, 0, 37);
    iris(ctx, art, t, fade, Color.Bud, 67, 222, 1.16, 7);
    iris(ctx, art, t, fade, Color.Bud, 390, 522, .84, 18);
    iris(ctx, art, t, fade, Color.Bud, 1373, 342, 1.12, -10);
    iris(ctx, art, t, fade, Color.Bud, 1530, 278, 1.55, -4);
    iris(ctx, art, t, fade, Color.Ivory, 103, 451, -.88, -23);
    iris(ctx, art, t, fade, Color.Violet, 253, 340, 1.19, 15, left);
    iris(ctx, art, t, fade, Color.Violet, 1478, 417, 1.21, -12, right);
    foliage(ctx, art, t, fade, 37, 59);
    iris(ctx, art, t, fade, Color.Lilac, 1217, 568, -1.18, -18, lilac);
    iris(ctx, art, t, fade, Color.Lilac, 370, 669, .91, 17);
    iris(ctx, art, t, fade, Color.Ivory, 1556, 709, -1.1, -25);
    iris(ctx, art, t, fade, Color.Violet, 111, 772, -1.46, -6);
    foliage(ctx, art, t, fade, 59, leaves.length);
    iris(ctx, art, t, fade, Color.Ivory, 481, 899, .73, 23);
    iris(ctx, art, t, fade, Color.Violet, 1373, 922, -1.72, 9);

    butterfly(ctx, art, t, fade, left);
    butterfly(ctx, art, t, fade, right);
    butterfly(ctx, art, t, fade, lilac);
    sparkles(ctx, art, t, fade, 47, glints.length);
  },
};

// Placement data from the 1600 × 1000 source. Negative scale mirrors a blade.
const water = [
  [576, 616, 23], [872, 653, 78], [619, 681, 47], [1092, 649, 31], [473, 741, 49], [1042, 674, 41],
  [845, 790, 63], [1090, 776, 29], [827, 868, 41], [611, 862, 65], [934, 880, 77], [1050, 935, 89],
  [584, 913, 27], [805, 950, 81], [516, 964, 24], [699, 851, 81], [1045, 823, 43], [528, 635, 33],
];
const leaves = [
  [135, 1018, 0.79, -16], [1, 1064, 0.78, 23], [26, 1093, 1.1, 32], [216, 1097, 1.45, 29], [97, 1071, -1.16, 5],
  [216, 1054, -1.04, 4], [295, 1060, 1.04, -13], [221, 1049, -0.92, 11], [178, 1070, 1.35, 31], [93, 1040, -1.29, 37],
  [-15, 1077, 1.01, 36], [-28, 1107, 1.57, 34], [-3, 1071, -1.24, 40], [66, 1064, -0.88, -37], [319, 1118, 1.56, 12],
  [9, 1064, -1.18, 3], [243, 1077, -1.15, -28], [355, 1108, -1.4, 2], [168, 1102, 1.02, 42], [1479, 1096, -1.56, 31],
  [1366, 1033, -1.11, -25], [1372, 1103, 1.37, -5], [1565, 1113, -1, -41], [1567, 1106, 1.41, 22], [1520, 1052, 1.12, -14],
  [1258, 1034, 1.32, -7], [1353, 1071, -1.16, -24], [1447, 1049, 1.51, 8], [1607, 1080, -1.2, -12], [1255, 1049, -1.5, 5],
  [1507, 1059, -1.39, 9], [1224, 1050, 1.55, -25], [1475, 1119, -1.59, 0], [1565, 1024, -1.06, -1], [1390, 1108, -1.07, 18],
  [1582, 1064, -1.53, 39], [1554, 1116, 1.52, 5], [242, 1107, 1.06, -17], [121, 1081, -0.93, 3], [310, 1103, -0.83, 20],
  [74, 1072, -0.89, 24], [212, 1064, 1, 9], [345, 1117, -1.03, 9], [437, 1015, -0.77, 31], [438, 1044, -0.93, 38],
  [389, 1044, 1.08, 2], [205, 1081, 0.95, 36], [444, 1031, -1.07, -24], [1193, 1034, 0.92, -15], [1557, 1032, 0.84, 13],
  [1571, 1112, -1.08, -39], [1250, 1110, 0.96, -29], [1486, 1099, 0.84, 13], [1586, 1066, -0.78, -32], [1016, 1074, 0.97, 35],
  [1497, 1041, -1.05, 3], [1527, 1021, -0.79, -24], [1243, 1022, 0.77, 1], [1053, 1106, 0.98, -33], [1279, 1114, 0.66, 19],
  [984, 1075, -0.82, 23], [361, 1049, 0.57, 38], [1556, 1073, 0.67, 9], [1028, 1119, -0.55, 6], [1113, 1044, 0.39, 9],
  [0, 1021, -0.39, -39], [-33, 1113, -0.71, 38], [144, 1014, 0.46, -6], [267, 1094, 0.59, -3], [1225, 1089, 0.46, 33],
  [120, 1092, 0.59, -30], [754, 1030, -0.66, -27], [1150, 1118, 0.55, 10], [1542, 1016, -0.66, -32], [939, 1037, 0.35, 17],
  [784, 1016, 0.64, -28], [585, 1062, -0.73, 28], [977, 1063, -0.61, 28], [506, 1035, -0.33, 11], [681, 1092, 0.66, -21],
  [1582, 1037, -0.72, -11], [1399, 1103, 0.67, 11], [1547, 1112, -0.59, -2], [1327, 1106, -0.69, 25], [1326, 1101, -0.63, -41],
  [1631, 1066, -0.57, 11], [1488, 1025, 0.44, -24], [1529, 1070, 0.6, 13], [1583, 1034, 0.53, 42], [1345, 1048, -0.58, -5],
  [1371, 1021, -0.74, -9], [1631, 1051, -0.74, -26],
];
const glints = [
  [833, 558, 0.77], [645, 394, 0.7], [254, 217, 0.87], [1021, 584, 0.87], [273, 774, 0.77],
  [312, 466, 0.9], [837, 715, 1.12], [1115, 766, 0.49], [1352, 205, 0.83], [642, 331, 0.36],
  [1468, 686, 0.38], [995, 535, 0.83], [293, 467, 0.38], [474, 75, 0.47], [343, 742, 1.1],
  [686, 177, 0.26], [429, 371, 1.12], [1018, 188, 0.32], [1191, 295, 0.57], [1003, 381, 0.42],
  [1143, 729, 0.62], [1114, 756, 0.4], [629, 760, 0.29], [391, 634, 0.65], [1028, 353, 0.59],
  [391, 666, 0.72], [806, 748, 0.36], [1243, 22, 0.71], [1046, 56, 0.45], [850, 806, 0.82],
  [1498, 70, 0.43], [425, 436, 0.86], [1370, 252, 0.99], [539, 62, 0.73], [115, 542, 0.59],
  [331, 160, 0.87], [1384, 152, 0.68], [1459, 125, 0.91], [1174, 373, 0.48], [987, 283, 1],
  [1259, 169, 0.33], [79, 681, 0.46], [502, 578, 1.14], [46, 693, 1.03], [379, 315, 0.27],
  [1559, 216, 0.79], [1037, 168, 0.33], [199, 900, 1.1], [187, 904, 1.04], [1102, 98, 0.41],
  [682, 535, 0.81], [925, 28, 0.31], [362, 442, 0.66], [435, 48, 0.82], [63, 670, 0.82],
  [549, 593, 0.64], [78, 421, 0.74], [1542, 847, 0.43], [947, 381, 0.48], [676, 139, 0.47],
  [1087, 391, 1.16], [892, 270, 1.13], [743, 845, 0.81], [539, 396, 0.52], [1193, 365, 0.39],
  [484, 282, 0.59], [807, 915, 0.52], [164, 768, 1.03], [569, 824, 1.08], [1530, 517, 0.7],
];
