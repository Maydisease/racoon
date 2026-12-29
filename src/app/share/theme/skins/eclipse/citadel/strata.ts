import { cut, path, Plate } from './plate';

/** Tall split basalt faces. The two slopes meet below the last bridge. */
function grain(p: Plate, x0: number, y0: number, x1: number, y1: number, near: boolean): void {
  const ink = new Path2D(), etch = new Path2D(), grey = new Path2D();
  // A split has a ragged ridge, an illuminated plane and a pitch black return.
  const colours = near ? ['#150d0e', '#251314', '#321b19', '#402322', '#5b2c27', '#733b31']
    : ['#1b1010', '#2b1719', '#391f1c', '#4b2a24', '#593329', '#69382c'];
  const fall = near ? -.59 : .35;
  for (let y = y0 - 28; y < y1 + 26; y += p.rnd(17, 34)) {
    for (let x = x0 - 30; x < x1 + 42; x += p.rnd(4, 14)) {
      const r = p.rnd(2, 15), h = p.rnd(18, 96), k = fall + p.rnd(-.21, .21);
      const a = x + p.rnd(-9, 9), b = y + p.rnd(-16, 16);
      const foot = a + k * h;
      const ridge = [
        a, b, a + k * h * .18 + p.rnd(-r, r) * .4, b + h * .18,
        a + k * h * .44 - r * .32, b + h * .44,
        foot - k * h * .27 + r * .16, b + h * .73, foot, b + h
      ];
      const shadow = [foot - k * h * .38 + r * .78, b + h * .62, a + k * h * .2 + r, b + h * .2];
      p.fill([...ridge, ...shadow], p.rnd() < .65 ? '#100909a8' : '#1c0f10c0');
      const lit = p.rnd() ** 1.5;
      p.fill([...ridge, foot - k * h * .29 - r * .47, b + h * .71, a + k * h * .22 - r * .73, b + h * .22],
        colours[Math.floor(lit * 6)]);
      // Broken burin strokes parallel to the foliation.
      for (let j = 0; j < 7; j++) {
        const v = p.rnd(.05, .7), w = p.rnd(.02, .44);
        const ax = a + k * h * v + p.rnd(-.68, .65) * r, ay = b + v * h;
        const group = j < 4 ? ink : j < 6 || lit < .65 ? grey : etch;
        cut(group, ax, ay, ax + k * h * w + p.rnd(-2, 2), ay + w * h);
      }
      if (lit > .64) {
        const c = p.chip(ridge.slice(0, 6), 2.7, .8);
        etch.moveTo(c[0], c[1]);
        for (let i = 2; i < c.length; i += 2) etch.lineTo(c[i], c[i + 1]);
      }
      if (p.rnd() < .65) {
        const dx = p.rnd(-6, 7);
        p.fill([a, b, a + dx, b + 5, a + k * h * .44, b + h * .44], '#10090ad4');
      }
    }
  }
  p.line(ink, '#0f080aae', .74);
  p.line(grey, '#8a473b57', .52);
  p.line(etch, near ? '#f88462b1' : '#ce7961a2', .53);

  const hatching = new Path2D();
  for (let i = 0; i < (x1 - x0) * (y1 - y0) / 94; i++) {
    const x = p.rnd(x0, x1), y = p.rnd(y0, y1), d = p.rnd(1, 9);
    for (let j = 0; j < 3; j++) cut(hatching, x + j, y, x + j - d * .52, y + d);
  }
  p.line(hatching, '#0b060799', .42);
}

/** A dark fracture around a red seam. Facets narrow to hairlines at both ends. */
function rift(p: Plate, root: number[], size: number, branch = true): void {
  const line = p.chip(p.chip(root, 11, size * 1.6), 3.3, size * .54);
  const sides = (w: number): number[] => {
    const left: number[] = [], right: number[] = [];
    for (let i = 0; i < line.length; i += 2) {
      const f = Math.sin(i / (line.length - 2) * Math.PI);
      const d = w * p.rnd(.03, 1.2) * f;
      left.push(line[i] - d, line[i + 1] + d);
      right.unshift(line[i] + d * p.rnd(.15, 1.5), line[i + 1]);
    }
    return left.concat(right);
  };
  p.fill(sides(size * 3.2), '#bf1c0a42');
  p.fill(sides(size * 2), '#e0200c75');
  p.fill(sides(size * 1.25), '#fd1807bc');
  p.fill(sides(size * .57), '#fc3817ab');
  p.line(line, '#f636138f', size * .29);
  if (!branch) return;
  for (let i = 6; i < line.length - 6; i += 2) {
    const x = line[i], y = line[i + 1];
    if (p.rnd() < .12) {
      const d = p.rnd(-14, 14), h = p.rnd(6, 35);
      rift(p, [x, y, x + d, y - h * .55, x + d * 1.35, y - h], size * p.rnd(.19, .48), false);
    }
    if (p.rnd() < .25) {
      const d = size * (p.rnd() < .5 ? -1 : 1) * p.rnd(1, 3);
      p.fill([x + d, y, x + d * .5, y + 6, x + d * .81, y + p.rnd(7, 19)], '#190909b9');
    }
  }
}

/** Sharp rock shelves, each edge getting a broken double line of sunset. */
function rim(p: Plate, edge: number[], near: boolean): void {
  const bands = near ? 5 : 4;
  let prev = edge;
  for (let i = 0; i < bands; i++) {
    const lower: number[] = [];
    for (let j = edge.length - 2; j >= 0; j -= 2) {
      const reach = (i + 1) * Math.min(1, j * .36);
      lower.push(edge[j] + reach * (near ? -4 : 4), edge[j + 1] + reach * p.rnd(3, near ? 8 : 6));
    }
    const ledge = p.chip(lower, 5, 1.4);
    p.fill([...prev, ...ledge], i === 0 ? '#63372d' : i === 2 ? '#3e2421' : '#1c1111', '#110a0b', .8);
    p.line(prev, i === 0 ? '#ec9c70' : i === 1 ? '#a5644a' : '#744236', i === 0 ? 1.25 : .87);
    for (let j = 2; j < prev.length; j += 2) {
      const x = prev[j - 2], y = prev[j - 1], dx = prev[j] - x, dy = prev[j + 1] - y;
      const n = Math.max(1, Math.floor(Math.hypot(dx, dy) / 4));
      for (let n0 = 0; n0 < n; n0++) {
        const f = (n0 + p.rnd()) / n;
        const a = x + f * dx, b = y + f * dy, d = p.rnd(1, i < 2 ? 5 : 13);
        const len = p.rnd(-5, 8);
        p.fill([a, b - 1, a + d * (near ? -.74 : .8), b + d, a + len, b + Math.sign(len) * dy / n * .38],
          p.rnd() < .73 ? '#130c0df5' : '#bb7455c4');
      }
    }
    prev = [];
    for (let j = lower.length - 2; j >= 0; j -= 2) prev.push(lower[j], lower[j + 1]);
  }
}

function shelf(p: Plate, top: number[], under: number[], fissures: number[][],
               fade: number, near = false): void {
  const edge = p.chip(top, 4, 1.12);
  const shape = path([...edge, ...p.chip(under, 4.2, near ? 2.1 : 1.9)]);
  shape.closePath();
  const x = top[0], y = near ? 624 : top[1];
  const x1 = Math.max(...top.filter((_, i) => i % 2 === 0));
  const bottom = Math.max(...under.filter((_, i) => i % 2));
  p.layer([x - 5, y - 5, x1 - x + 10, bottom - y + 10], stone => {
    stone.fill(shape, '#201314');
    grain(stone, x, near ? 655 : y, x1, bottom, near);
    // Longer cuts break up the fine rock grain and anchor larger masses.
    for (let j = 0; j < (x1 - x) * .32; j++) {
      const ax = stone.rnd(x, x1 + 15), ay = stone.rnd(near ? 720 : y, bottom);
      const h = stone.rnd(40, 160), d = h * (near ? stone.rnd(-.73, -.33) : stone.rnd(.22, .52));
      const w = stone.rnd(5, 26), guide = [ax, ay, ax + d * .48, ay + h * .55, ax + d, ay + h];
      stone.fill([...stone.chip(guide, 9, 2.8), ax + d * .51 + w, ay + h * .4], '#0c07085c');
      stone.line(guide, '#10090a95', stone.rnd(.4, 1.8));
    }
    for (const f of fissures) rift(stone, f, stone.rnd(near ? 2.2 : 1.2, near ? 5.3 : 2.36));
    rim(stone, edge, near);
    // Chips remain visible over both the dark basalt and the hot fissures.
    stone.hatch(x, y, x1 - x, bottom - y, Math.floor((x1 - x) * (bottom - y) / 147),
      near ? '#dc805b8f' : '#d774549a');
    if (!near) {
      stone.fill(shape, stone.wash(fade - 105, bottom, '#ac352c00', '#ad302a26', '#ae302e82', '#ba4536dc'));
    }
  }, { mask: shape, fade: near ? undefined : [fade - 28, fade + 77] });
  const light = near ? '#ea8d60' : p.wash(fade - 68, fade + 45, '#ffb576', '#de856100');
  p.line(p.chip(top, 7, .87), light, 1.68);
  for (let i = 2; i < top.length; i += 2) {
    const ax = top[i - 2], ay = top[i - 1], dx = top[i] - ax, dy = top[i + 1] - ay;
    if (dx < 4 || (!near && ay > fade - 14)) continue;
    for (let n = 0; n < dx; n += p.rnd(3.1, 8.2)) {
      const x0 = ax + n, y0 = ay + dy * n / dx;
      const h = p.rnd(1.6, 7), w = p.rnd(1, near ? 9 : 5);
      p.fill([x0 - .32, y0 - .55, x0 + w, y0 + 1.28, x0 + h * .54, y0 + h], '#201312');
      if (p.rnd() < .69) p.line([x0, y0 + 1, x0 + w, y0 + w * dy / dx + .48], light, 1.09);
    }
  }
  p.line(edge, near ? '#100809' : p.wash(fade - 35, fade + 72, '#100809', '#1e0a0c00'), 1.2);
}

export function highShelf(p: Plate): void {
  shelf(p, [956,320, 979,322, 1012,331, 1037,341, 1056,356, 1085,368, 1127,388, 1155,416,
      1182,427, 1204,455, 1248,503, 1304,552, 1325,655],
    [1323,682, 1186,677, 1151,678, 1132,656, 1117,668, 1104,644, 1097,642, 1080,598, 1074,555,
      1053,502, 1046,494, 1034,462, 1021,454, 1010,414, 1003,410, 987,377, 979,368, 964,336, 956,320],
    [[1040,406, 1050,452, 1058,477, 1058,508], [1090,442, 1114,488, 1091,528, 1103,573, 1100,595],
      [1087,503, 1094,526, 1089,539, 1095,565]], 569);
}

export function middleShelf(p: Plate): void {
  shelf(p, [774,403, 785,403, 816,407, 843,414, 878,428, 899,434, 942,456, 957,470, 980,484, 1004,491,
      1033,503, 1056,522, 1070,543, 1096,580, 1132,634, 1145,717],
    [1122,740, 1024,740, 980,719, 954,692, 910,640, 894,605, 878,547, 860,532, 852,514,
      843,509, 826,470, 811,452, 794,440, 786,422, 774,403],
    [[857,461, 876,490, 884,522, 900,551], [903,477, 923,521, 928,546, 917,581, 928,648],
      [918,494, 922,530, 916,549, 926,570]], 592);
}

export function rightShelf(p: Plate): void {
  shelf(p, [1205,387, 1228,388, 1253,394, 1284,404, 1304,410, 1342,420, 1370,431, 1402,441, 1421,449,
      1432,472, 1403,545],
    [1404,682, 1370,695, 1341,664, 1327,625, 1315,588, 1302,577, 1283,511, 1274,484,
      1241,449, 1236,431, 1223,421, 1205,387],
    [[1298,440, 1314,468, 1305,490, 1318,520, 1320,549], [1308,481, 1318,507, 1319,541, 1336,568]], 561);
}

export function frontShelves(p: Plate): void {
  shelf(p, [667,480, 681,482, 716,488, 749,497, 779,513, 820,534, 854,548, 881,564, 900,589, 923,611,
      948,647, 980,676, 1005,689, 1046,716, 1065,723],
    [1065,790, 985,795, 904,780, 868,742, 826,730, 809,675, 794,650, 783,630, 760,607,
      727,552, 712,539, 697,531, 686,507, 667,480],
    [[737,518, 761,555, 770,594], [804,564, 823,617, 834,640, 837,681], [834,581, 857,610, 884,658, 898,681]], 642);
  shelf(p, [850,673, 872,678, 915,696, 935,710, 962,721, 985,733, 1016,764],
    [1016,784, 971,792, 924,821, 898,795, 889,772, 878,758, 869,724, 861,710, 850,673],
    [[896,689, 917,711, 924,742, 930,767]], 724);
  shelf(p, [962,550, 994,553, 1021,559, 1058,569, 1093,585, 1134,605, 1194,630, 1227,645, 1298,688,
      1367,698, 1382,776],
    [1379,796, 1235,839, 1171,831, 1120,797, 1091,789, 1076,756, 1062,725, 1052,695, 1036,662,
      1015,628, 996,609, 981,579, 962,550],
    [[1076,600, 1097,649, 1080,706, 1080,741], [1093,638, 1091,679, 1116,729, 1127,784],
      [1119,663, 1146,712, 1161,757]], 735);
}

export function foreground(p: Plate): void {
  shelf(p, [1134,1070, 1186,990, 1215,949, 1232,917, 1251,897, 1268,881, 1287,868, 1297,854, 1319,843,
      1330,835, 1360,823, 1380,820, 1399,812, 1417,810, 1444,803, 1472,798, 1507,775, 1530,760,
      1547,743, 1570,716, 1602,656, 1688,632],
    [1695,1078, 1163,1081, 1134,1070],
    [[1319,854, 1295,908, 1280,958, 1249,1001], [1442,818, 1409,855, 1383,909, 1340,956, 1307,1021],
      [1404,876, 1385,923, 1350,947, 1333,986], [1531,796, 1509,860, 1481,906, 1456,955],
      [1565,783, 1543,838, 1526,873, 1517,920]], 0, true);
  shelf(p, [1358,1061, 1390,1000, 1423,969, 1477,926, 1533,890, 1599,835, 1652,813],
    [1652,1082, 1358,1082, 1358,1061], [[1572,874, 1532,924, 1501,971]], 0, true);
}
