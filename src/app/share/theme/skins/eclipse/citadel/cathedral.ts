import { balustrade } from './wards';
import { cut, Plate } from './plate';
import { arcade, collar, far, gold, lancet, pane, pin, roofs, russet, score, soot, Stone, tower } from './masonry';

/** A rosette of curved, intersecting petals, repeated on the smaller gables. */
export function rose(p: Plate, x: number, y: number, r: number, s: Stone, petals = 7): void {
  const ring = new Path2D();
  ring.arc(x, y, r, 0, Math.PI * 2);
  p.fill(ring, s.ink, s.lit, .85);
  const q = new Path2D();
  q.arc(x, y, r * .22, 0, Math.PI * 2);
  for (let i = 0; i < petals; i++) {
    const a = i * 2 * Math.PI / petals - Math.PI * .5;
    const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    q.moveTo(x + dx * .19, y + dy * .19);
    q.quadraticCurveTo(x + dx * .58 - dy * .48, y + dy * .58 + dx * .48, x + dx, y + dy);
    q.quadraticCurveTo(x + dx * .58 + dy * .41, y + dy * .58 - dx * .41, x + dx * .19, y + dy * .19);
  }
  p.line(q, s.lit, Math.min(1.17, r * .13));
  p.line(ring, s.edge, .47);
}

export function buttress(p: Plate, x: number, y: number, w: number, bottom: number, s: Stone): void {
  const a = x - w / 2, b = x + w / 2, elbow = y + (bottom - y) * .43;
  p.fill([a - 2, bottom, a, elbow + 3, a + 1, elbow, a + 2, y, x - 1, y - 6, b - 1, y, b, bottom], s.wall, s.ink);
  p.fill([x - 1, y - 5, b, y, b + 1.5, bottom, x + 1, bottom], s.side);
  p.fill([a, bottom, a + 2, y, x - 1.5, y - 3, x - 1, bottom], s.lit);
  p.line([a - 1, bottom, a + .8, elbow, a + 1, y, x - 1, y - 6], s.edge, 1.32);
  p.line([b - 1, y + 2, b, bottom], s.ink, 2.1);
  p.line([x + 1, y, x + 1.5, bottom - 2], s.ink, .8);
  p.line([x - 1, y, x - 1, bottom], s.edge, .66);
  pane(p, x - .84, y + w, w * .32, elbow - 3, s);
  pin(p, x - 1.6, y - w * 2.5, w * .42, y + 4, s);
  pin(p, b - .4, elbow - w * 3.5, w * .35, bottom - 1, soot);
  for (const v of [y + 3, elbow, bottom - w * 1.82]) collar(p, x, v, w, s, 1.25);
  score(p, a - 1, y + 1, w + 1, bottom - y, s);
}

/** A recessed clerestory behind the flying buttresses. */
function lantern(p: Plate): void {
  p.fill([1355, 192, 1387, 100, 1398, 109, 1404, -58, 1521, -58, 1538, 69, 1563, 95,
    1568, 123, 1593, 156, 1654, 162, 1669, 322, 1384, 365], soot.ink, soot.ink, 1.5);
  p.fill([1401, 186, 1408, -57, 1457, -57, 1460, 242], russet.wall);
  p.fill([1463, 262, 1465, -38, 1506, -41, 1513, 133, 1528, 221], '#2f1717');
  for (let j = 0; j < 7; j++) {
    const x = 1413 + j * 7;
    pane(p, x, -22, 4, 102, j <= 3 ? gold : russet);
    p.line([x - 2.5, -23, x - 2.8, 72], gold.lit, p.rnd(.56, 2));
  }
  for (let j = 0; j < 5; j++) {
    const x = 1464 + j * 7;
    pane(p, x, -8 - (2 - Math.abs(j - 2)) * 12, 5, 49, russet);
    pane(p, x, 56 - (2 - Math.abs(j - 2)) * 4, 5.1, 188, russet);
  }
  p.line([1458, 61, 1498, 49, 1520, 68], gold.lit, 1.37);
  p.line([1458, 64, 1498, 52, 1520, 72], soot.wall, 1.03);
  score(p, 1409, -12, 122, 175, russet);
  buttress(p, 1412, -37, 10, 153, gold);
  buttress(p, 1433, -42, 8, 137, gold);
  buttress(p, 1453, -32, 13, 262, gold);
  buttress(p, 1465, 61, 11, 225, russet);
  buttress(p, 1495, -60, 9, 204, russet);
  buttress(p, 1523, 2, 8, 167, soot);
  buttress(p, 1535, 71, 7, 210, soot);
  roofs(p, 1534, 132, 1602, 176, 1.83, soot);
  arcade(p, 1473, 136, 1533, 115, 4, 268, 256, russet);
  arcade(p, 1533, 116, 1562, 148, 3, 250, 247, soot);
  arcade(p, 1540, 181, 1625, 168, 5, 292, 283, russet);
  pin(p, 1497, 73, 5, 187, russet);
  tower(p, 1539, 123, 12, 281, soot);
}

/** The west facade catches the rim of the eclipse. */
function facade(p: Plate): void {
  const x = 1416;
  tower(p, 1377, 12, 20, 318, gold);
  tower(p, 1364, 30, 14, 268, gold);
  tower(p, 1393, 53, 13, 217, russet);
  p.fill([1372, 302, 1378, 145, 1386, 107, 1399, 85, 1415, 58, 1448, 94, 1456, 254, 1461, 288], russet.wall, soot.ink, 2);
  p.fill([1386, 262, 1388, 118, 1415, 60, 1445, 105, 1444, 258], soot.side);
  for (let d = 0; d < 3; d++) {
    const top = 58 + d * 5.1;
    p.line([1383, top + 53, 1402, top + 25, 1415, top, 1431, top + 17, 1447, top + 44],
      d === 1 ? gold.lit : gold.edge, d === 1 ? 1.73 : .77);
  }
  pane(p, 1415, 73, 11.5, 96, gold);
  rose(p, 1415.5, 89.4, 4.63, gold, 5);
  p.line('M1392 106Q1414 94 1440 98L1443 103Q1415 99 1391 110', gold.lit, 1);
  p.line(lancet(x, 99, 56, 269, 44), soot.ink, 6);
  p.line(lancet(x, 100, 55, 270, 45), gold.lit, 2.65);
  p.line(lancet(x, 96, 61, 272, 46), russet.edge, 1);
  p.line(lancet(x, 104, 51, 265, 44), gold.edge, .9);
  p.fill(lancet(x, 107, 47, 267, 43), p.wash(108, 267, '#15090c', '#100a0a', '#341013', '#a42012', '#f14317'));
  rose(p, 1417, 133, 17, gold, 8);
  rose(p, 1417, 133, 5.5, russet, 4);
  for (let j = -1; j <= 1; j++) {
    const cx = x + j * 14;
    const y = 142.4 - Math.abs(j) * 6;
    p.line(lancet(cx, y, 14, 256, 17), gold.lit, 1.07);
    rose(p, cx, y + 11, 4, gold, 4);
    for (const k of [-1, 1]) {
      const a = cx + k * 3.55;
      p.line(lancet(a, y + 15, 6, 258, 12), gold.lit, .84);
      p.line([a - 2.52, y + 26, a - 2.52, p.rnd(181, 238)], gold.edge, .54);
      p.line([a - .3, y + 27, a, 262], '#1d08098a', 1.22);
    }
  }
  const flame = new Path2D();
  for (let i = 0; i < 54; i++) {
    const ax = p.rnd(1395, 1438), ay = p.rnd(180, 267);
    cut(flame, ax, ay, ax + p.rnd(-1.2, 1.2), Math.min(269, ay + p.rnd(3, 22)));
  }
  p.line(flame, '#ff5e278a', .65);
  buttress(p, 1384, 108, 11, 283, gold);
  buttress(p, 1448, 93, 13, 271, russet);
  buttress(p, 1374, 143, 9, 278, gold);
  p.line([1371,249,1371,96,1376,65,1381,93,1381,267], gold.lit, 2.21);
  p.line([1371,224,1371,96,1376,65], gold.edge, .89);
  p.line([1364,223,1364,131,1369,125,1369,233], gold.lit, 2.14);
  p.line([1385,259,1385,130,1398,90], gold.edge, 1.13);
  p.line([1408,-5,1408,62,1413,46,1414,-8], gold.lit, 1.68);
  p.line([1427,-11,1427,63,1432,68,1432,-4], gold.edge, 1.23);
  p.hatch(1364,85,37,152,169,'#ffc080ec');
  p.hatch(1405,-2,53,86,129,'#ffc080d9');
  score(p, 1360, 101, 28, 152, gold);
  score(p, 1394, 115, 46, 137, russet);
  tower(p, 1458, 146, 12, 301, soot);
  pin(p, 1471, 104, 9, 275, russet);
}

function terraces(p: Plate): void {
  p.fill([1278, 324, 1307, 314, 1336, 289, 1343, 252, 1380, 257, 1393, 270, 1420, 255,
    1471, 239, 1501, 226, 1539, 249, 1589, 236, 1640, 220, 1690, 514, 1457, 516, 1276, 427],
    p.wash(302, 515, '#281313', '#391416', '#701d19', '#3e1019a3','#59161500'));
  // Further colonnades visible through the great arches.
  for (let i = 0; i < 26; i++) {
    const x = 1290 + i * 14, y = 333 - (x - 1290) * .208;
    pane(p, x, y, 9, 474 + p.rnd(-14, 21), soot, true);
  }
  // The transept has two short aisles tucked below the rose.
  arcade(p, 1290, 289, 1344, 254, 4, 381, 376, russet);
  arcade(p, 1335, 264, 1373, 249, 3, 376, 332, gold);
  arcade(p, 1369, 280, 1421, 262, 4, 333, 320, gold);
  pin(p, 1358, 208, 6, 303, russet);
  pin(p, 1397, 235, 4.3, 303, gold);
  for (const x of [1305, 1331, 1347]) {
    const y = 243 - (x - 1305) * .54;
    pin(p, x, y, 4, 335, russet);
    collar(p, x, y + 24, 6, gold);
  }
  arcade(p, 1282, 329, 1356, 298, 5, 393, 426, gold);
  arcade(p, 1342, 293, 1447, 257, 6, 377, 353, gold);
  arcade(p, 1447, 256, 1499, 250, 4, 351, 320, russet);
  arcade(p, 1497, 250, 1541, 225, 3, 330, 343, soot);
  arcade(p, 1453, 225, 1520, 192, 4, 278, 275, russet);
  arcade(p, 1520, 191, 1572, 241, 3, 285, 284, soot);
  tower(p, 1341, 214, 12, 357, russet);
  tower(p, 1470, 143, 13, 343, russet);
  buttress(p, 1524, 202, 13, 347, russet);
  arcade(p, 1543, 211, 1641, 200, 7, 292, 277, soot);
  buttress(p, 1540, 181, 9, 299, russet);
  roofs(p, 1294, 323, 1375, 293, .72, gold);
  arcade(p, 1301, 346, 1426, 288, 7, 446, 389, gold);
  arcade(p, 1298, 351, 1373, 359, 5, 444, 452, soot);
  arcade(p, 1374, 359, 1420, 344, 3, 481, 471, russet);
  arcade(p, 1417, 344, 1459, 334, 1, 476, 490, russet);
  arcade(p, 1459, 337, 1505, 318, 2, 485, 449, soot);
  arcade(p, 1498, 265, 1515, 261, 1, 410, 449, russet);
  arcade(p, 1512, 261, 1617, 244, 1, 457, 433, russet, .82);
  // A second, dark arcade receding round the shoulder of the apse.
  arcade(p, 1515, 313, 1614, 304, 5, 450, 432, soot);
  tower(p, 1262, 246, 21, 407, gold);
  tower(p, 1280, 258, 15, 430, soot);
  pin(p, 1299, 315, 9, 422, russet);
  tower(p, 1362, 315, 12, 441, russet);
  tower(p, 1393, 314, 14, 467, soot);
  tower(p, 1438, 198, 18, 336, russet);
  buttress(p, 1457, 254, 14, 443, soot);
  buttress(p, 1486, 327, 14, 481, soot);
  buttress(p, 1507, 276, 10, 427, russet);
  arcade(p, 1450, 425, 1513, 409, 2, 509, 473, gold);
  arcade(p, 1508, 397, 1566, 378, 3, 522, 517, gold);
  arcade(p, 1566, 378, 1650, 411, 4, 496, 517, soot);
  roofs(p, 1461, 423, 1510, 409, .94, russet);
  roofs(p, 1512, 395, 1575, 380, 1.13, gold);
  arcade(p, 1302, 393, 1409, 413, 10, 435, 476, soot);
  roofs(p, 1384, 450, 1454, 460, 1.1, soot);
  tower(p, 1415, 382, 9, 452, russet);
  // Fragments of balconies hit by the only direct light on this side.
  for (const [x, y, end, floor] of [
    [1284,329,1359,297], [1342,293,1447,257], [1303,346,1426,288],
    [1372,358,1457,334], [1449,424,1512,409], [1502,399,1566,377],
    [1499,264,1598,248], [1455,226,1521,192], [1538,182,1592,173]]) {
    balustrade(p, x,y,end,floor);
  }
  for (const [x, y, h] of [[1302,289,42],[1318,277,64],[1336,265,70],[1353,266,73],
    [1365,277,57],[1384,278,51],[1403,272,54],[1421,262,69],[1434,253,84],[1468,167,91]]) {
    p.fill([x - 2.4,y + h, x - 2.9,y, x,y - 5, x + 1,y, x + 1, y + h], gold.lit, russet.side, .71);
    p.line([x - 2, y + h, x - 2.4, y, x - .25,y - 3.6], gold.edge, .87);
    collar(p,x - 1,y + 4,4.53,gold);
    score(p,x - 3,y,3.7,h,gold);
  }
  p.hatch(1370,293,130,134,419, '#ffac71aa');
  p.hatch(1451,57,106,172,375, '#e4825a9c');
  score(p, 1296, 334, 145, 93, russet);
  score(p, 1387, 267, 151, 165, soot);
}

export function cathedral(p: Plate): void {
  lantern(p);
  facade(p);
  terraces(p);
  const gallery = new Plate(p.c,0x73813);
  gallery.layer([1320,374,294,298], stone => {
    arcade(stone,1333,459,1511,456,7,582,637,russet);
    arcade(stone,1508,456,1608,410,4,642,611,soot);
    arcade(stone,1421,500,1603,467,7,627,616,far);
    for (const [x,y,w] of [[1359,435,13],[1412,439,14],[1461,431,16],[1510,409,18],[1568,388,15]]) {
      buttress(stone,x,y,w,613,soot);
    }
    stone.hatch(1387,449,203,118,228,'#efa3668c');
  },{fade:[519,622]});
}
