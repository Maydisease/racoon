import { Plate, cut, path } from './plate';
import { buttress, rose } from './cathedral';
import { arcade, collar, gold, lancet, pane, pin, roofs, russet, score, soot, tower } from './masonry';

/** Broken cusps and pendants along the inner edge of the west gate. */
function pendants(p: Plate, xy: number[], length: number): void {
  for (let i = 2; i < xy.length; i += 2) {
    const x = xy[i - 2], y = xy[i - 1], dx = xy[i] - x, dy = xy[i + 1] - y;
    const n = Math.ceil(Math.hypot(dx, dy) / 3.2);
    for (let j = 0; j < n; j++) {
      const f = (j + p.rnd()) / n;
      const a = x + f * dx, b = y + f * dy;
      const height = p.rnd() ** 2 * length, d = p.rnd(1.23, 3.2);
      p.fill([a - d, b - 1, a + d, b - 3, a + d * .65, b + height * .44,
        a + d * .33, b + height * .51, a, b + height, a - .86, b + height * .65, a - d * .73, b + height * .48], soot.ink);
      if (height > length * .59) {
        p.line([a - d * .45, b, a - d * .22, b + height * .71], russet.wall, .75);
        p.line([a - d * .56, b + height * .7, a + d * .51, b + height * .7], soot.ink, 1.18);
      }
    }
  }
}

function archivolts(p: Plate): void {
  // The apex retreats 39 units from the front arch to the rear of the vault.
  const lip = [1546,621, 1538,584, 1533,567, 1516,548, 1501,536, 1482,546, 1464,565,
    1453,581, 1440,603, 1431,631, 1423,649, 1417,682, 1414,730, 1417,806];
  const rear = p.chip(lip, 3, 1.64);
  const shape = path([1340,748, 1354,657, 1363,622, 1379,548, 1406,505, 1432,474, 1460,447,
    1498,445, 1539,438, 1561,386, 1598,379, 1675,375, 1677,838, 1545,839, ...rear, 1371,791]);
  shape.closePath();
  p.layer([1320, 352, 365, 497], stone => {
    stone.fill(shape, '#10090b', '#150a0b', 1.2);
    vault(stone);
  }, { mask: shape });
  pendants(p, lip.slice(2, -6), 10.9);
  pendants(p, [1478,550, 1452,586, 1437,626, 1423,654, 1418,714], 14);
  pendants(p, [1437,625, 1443,629, 1433,633], 9);
  p.line('M1391 591Q1401 549 1433 515 M1425 496Q1442 476 1463 459Q1496 471 1520 507',
    '#ffb677', .8);
  p.line('M1382 649L1382 629Q1381 587 1403 543 M1492 468Q1539 509 1550 565', '#ec905e', 1.06);
  // The exposed stones on the lit extrados, up to the keystone.
  const stones = [[1388,537],[1394,520],[1407,502],[1420,483],[1433,474],[1445,463],[1453,452],[1462,448]];
  for (const [x, y] of stones) {
    p.fill([x - 2, y, x, y - 5, x + 5, y - 6, x + 2, y + 2], soot.side, gold.lit, .87);
    p.line([x - 2, y, x, y - 5, x + 3, y - 6], gold.edge);
  }
}

function vault(p: Plate): void {
  // Repeated hand-hewn orders of the arch with skewed vanishing lines.
  const arch = (inset: number): Path2D => {
    const t = inset / 47, a = new Path2D();
    a.moveTo(1373 + inset, 781);
    a.lineTo(1373 + inset * .89, 641 + t * 27);
    a.bezierCurveTo(1370 + inset, 567 + 75 * t, 1404 + inset, 493 + t * 76, 1461 + 37 * t, 448 + t * 83);
    a.bezierCurveTo(1518 + 15 * t, 467 + t * 94, 1557 - 15 * t, 551 + 32 * t, 1557 - 12 * t, 624);
    a.lineTo(1559 - 12 * t, 751);
    return a;
  };
  for (const [d, colour, width] of [
    [1, '#2b1412', 15], [7, '#6a3524', 11], [0, '#df8b5c', 2.42], [2.3, '#160c0e', 1.9],
    [4, '#ffbf80', 1.6], [5.4, '#482319', 1.4], [7, '#ee9b62', 1.67], [9, '#1d0e0f', 2.51],
    [10, '#955439', 1.65], [13, '#4f2119', 1.6], [15, '#a95437', .85], [17.5, '#231210', 2.3],
    [19, '#312019', 1.08], [27, '#4b2019', 1.2], [31, '#251613', 4], [36, '#2c1614', 1.2],
    [39, '#4f291c', .88], [42, '#271414', 2.4], [46, '#a6432b', .68]
  ] as [number, string, number][]) p.line(arch(d), colour, width);
  // Incised voussoirs along both halves of the arch.
  const dark = new Path2D(), ash = new Path2D();
  for (let i = 0; i < 320; i++) {
    const side = p.rnd() < .5 ? 1 : -1;
    const v = p.rnd(.03, 1.44), r = p.rnd(-7, 27);
    const x = 1464 + Math.sin(v) * (side * 92 - r);
    const y = 634 - Math.cos(v) * (184 - r * .6);
    cut(i % 7 ? dark : ash, x, y, x + p.rnd(1, 8), y + p.rnd(0, 7));
  }
  p.line(dark, '#130b0cce', .88);
  p.line(ash, '#c673479c', .63);
  // Gothic blind tracery in the throat of the arch.
  const tracery = path('M1406 589 Q1411 564 1427 549 Q1432 531 1451 522 Q1454 507 1471 504 Q1472 490 1478 485 Q1494 491 1498 504 Q1515 506 1519 521 Q1530 526 1536 543 M1426 548 Q1453 526 1470 524 Q1476 510 1494 505 L1507 514 Q1513 512 1522 526 M1444 536 L1439 521 M1466 524 Q1458 499 1478 484 M1471 504 Q1483 512 1498 504 M1483 497 Q1479 507 1492 516 M1474 487 L1479 502 L1488 502 L1491 494 M1500 507 Q1492 515 1499 520 M1448 525 Q1450 516 1464 521');
  p.line(tracery, '#4e2119', 1.75);
  p.line(tracery, '#cc6340', .64);
  rose(p, 1483, 500, 6.5, russet, 5);
  rose(p, 1464, 513, 4.8, soot, 4);
  p.line('M1388 696L1392 615Q1393 564 1429 523 M1397 677L1401 612Q1411 560 1434 547', '#7e3323', .83);
  for (let n = 0; n < 24; n++) {
    const u = p.rnd(1378, 1414);
    p.line([u, p.rnd(594, 643), u - p.rnd(-2, 1), p.rnd(729, 815)], n % 5 ? '#351615' : '#92402b', p.rnd(.46, 1.75));
  }
  score(p, 1360, 503, 203, 284, soot);
  p.hatch(1364, 448, 191, 286, 1190, '#bb553783');
  // Witness marks crossing the bands, following the two different curves.
  const abrasion = new Path2D(), glints = new Path2D();
  for (let i = 0; i < 393; i++) {
    const t = p.rnd(), u = 1 - t;
    const left = i % 2 === 0;
    const ax = left ? 1373 * u * u + 1371 * 2 * u * t + 1461 * t * t
                    : 1461 * u * u + 1554 * 2 * u * t + 1557 * t * t;
    const ay = left ? 641 * u * u + 518 * 2 * u * t + 448 * t * t
                    : 448 * u * u + 484 * 2 * u * t + 624 * t * t;
    const a = ax + p.rnd(-4,14), b = ay + p.rnd(-5, 13);
    cut(i % 5 ? abrasion : glints, a, b, a + p.rnd(-1, 3), b + p.rnd(.5, 3.45));
  }
  p.line(abrasion, '#180b0cbe', .87);
  p.line(glints, '#ed9e64bf', .66);
}

function gateTowers(p: Plate): void {
  for (let j = 0; j < 6; j++) {
    const x = 1541 + j * 11, y = 438 - j * 9;
    pane(p, x, y, 8, 769, soot, true);
  }
  const tympanum = path('M1463 448L1537 439L1545 518Q1519 474 1463 448Z');
  p.c.save();
  p.c.clip(tympanum);
  p.fill(tympanum, soot.side);
  arcade(p, 1462, 449, 1538, 444, 5, 457, 518, russet);
  rose(p, 1522, 464, 8.5, russet, 6);
  p.c.restore();
  p.line('M1461 448L1538 441', gold.edge, 1.33);
  tower(p, 1587, 342, 23, 730, soot);
  tower(p, 1567, 354, 19, 723, russet);
  tower(p, 1537, 400, 13, 511, gold);
  buttress(p, 1554, 479, 15, 731, gold);
  buttress(p, 1570, 439, 13, 755, soot);
  pin(p, 1561, 432, 8, 751, soot);
  collar(p, 1550, 614, 26, russet, 3.2);
  collar(p, 1547, 622, 19, gold, .8);
  p.fill('M1537 627L1549 624L1553 729L1539 737Z', russet.wall, soot.ink);
  for (let i = 0; i < 6; i++) p.line([1538 + i * 2.4, 625, 1540 + i * 2.4, 739],
    i % 2 ? soot.ink : gold.lit, i % 2 ? 1.2 : .99);
  score(p, 1538, 622, 25, 129, russet);
  collar(p, 1548, 724, 25, russet, 3.4);
  pin(p, 1534, 688, 6, 755, russet);
  arcade(p, 1519, 759, 1585, 742, 4, 812, 775, russet);
  pin(p, 1528, 715, 4, 793, russet);
  score(p, 1552, 397, 46, 312, soot);
  p.hatch(1543, 466, 48, 268, 541);
}

function stairs(p: Plate): void {
  p.fill([1200, 765, 1259, 738, 1291, 720, 1326, 649, 1346, 596, 1372, 544, 1381,742, 1381,799],
    p.wash(610, 805, '#241212', '#2c1514', '#85251c'));
  tower(p, 1376, 499, 13, 756, russet);
  buttress(p, 1378, 558, 12, 757, gold);
  tower(p, 1353, 535, 17, 762, russet);
  pin(p, 1365, 511, 5, 688, gold);
  tower(p, 1334, 622, 14, 748, soot);
  tower(p, 1310, 645, 11, 762, russet);
  pin(p, 1301, 668, 5, 729, gold);
  arcade(p, 1257, 743, 1291, 726, 2, 775, 775, russet);
  arcade(p, 1291, 707, 1331, 683, 2, 772, 765, gold);
  arcade(p, 1328, 656, 1352, 622, 1, 761, 759, gold);
  arcade(p, 1345, 574, 1368, 557, 1, 734, 747, russet);
  pane(p, 1359, 617, 15, 749, russet);
  p.line(lancet(1359, 612, 19, 747, 19), gold.edge, 1.1);
  p.line(lancet(1359, 622, 11, 754, 15), russet.wall);
  buttress(p, 1368, 636, 9, 755, russet);
  pin(p, 1349, 577, 6, 744, gold);
  buttress(p, 1331, 658, 10, 756, russet);
  tower(p, 1214, 694, 9, 777, russet);
  tower(p, 1234, 715, 8, 766, gold);
  arcade(p, 1205, 747, 1286, 733, 5, 771, 778, gold);
  roofs(p, 1244, 738, 1287, 732, .57, russet);
  pin(p, 1285, 706, 4.2, 766, russet);
  score(p, 1310, 685, 74, 69, russet);
  p.hatch(1338, 633, 53, 123, 272);
  p.fill(p.chip([1375, 774, 1410, 767, 1418, 787, 1422, 799, 1448, 812, 1423, 830, 1365, 836], 3, 2), '#341515');
  p.hatch(1385, 789, 31, 22, 57, '#af613f88');
}

export function gate(p: Plate): void {
  archivolts(p);
  gateTowers(p);
  stairs(p);
}
