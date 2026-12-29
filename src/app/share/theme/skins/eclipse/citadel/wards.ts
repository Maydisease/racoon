import { Plate } from './plate';
import { arcade, collar, far, gold, pane, pin, roofs, russet, soot, tower } from './masonry';

// The higher camera for the recovery panel can see underneath the
// cathedral. Continue the buttresses down through the mist to bedrock.
export function undercroft(p: Plate) {
  p.layer([1126,291,471,416], deep => {
    deep.fill([1135,391,1364,342,1598,311,1598,617,1543,663,1491,619,
      1422,683,1295,621,1265,666,1227,513,1173,447], deep.wash(367,683,
        '#3d1b21','#4b1b1d','#922a1e','#c84837'));
    arcade(deep,1141,414,1382,351,11,491,626,far);
    arcade(deep,1303,449,1599,348,11,694,585,soot);
    arcade(deep,1207,517,1596,429,9,628,668,russet);
    for(const [x,y,w] of [[1296,441,17],[1382,407,22],[1469,380,24],[1550,347,19]]) {
      tower(deep,x,y,w,665,soot);
    }
    deep.hatch(1264,461,340,146,348,'#ce624369');
  },{fade:[521,682]});
}

/** The small towers trace a slope behind the next headland. Keep the sky
 * visible between the two storeys of each aqueduct. */
export function upperWard(p: Plate): void {
  roofs(p, 1150, 263, 1213, 244, 1.3, far);
  roofs(p, 1260, 194, 1340, 151, 1.24, far);
  roofs(p, 1340, 150, 1421, 112, 1.55, far);
  roofs(p, 1547, 142, 1616, 158, 1.45, soot);
  tower(p, 1554, 7, 14, 176, soot);
  tower(p, 1575, 93, 10, 195, far);
  arcade(p, 1193, 200, 1308, 177, 6, 264, 225, soot);
  arcade(p, 1311, 128, 1377, 157, 5, 237, 194, soot);
  tower(p, 1282, 125, 11, 308, soot);
  tower(p, 1308, 46, 21, 334, russet);
  tower(p, 1298, 90, 11, 332, russet);
  tower(p, 1317, 95, 8, 239, soot);
  tower(p, 1351, 94, 13, 206, russet);
  roofs(p, 1096, 294, 1164, 273, 1.3, soot);
  tower(p, 1156, 196, 12, 433, soot);
  tower(p, 1193, 111, 19, 472, soot);
  tower(p, 1179, 158, 11, 441, russet);
  pin(p, 1204, 184, 6, 314, soot);

  roofs(p, 979, 324, 1017, 335, 1.14, soot);
  roofs(p, 1008, 333, 1058, 361, 1.7, soot);
  roofs(p, 1081, 361, 1145, 353, 1.04, far);
  arcade(p, 1013, 305, 1120, 310, 7, 366, 406, soot);
  tower(p, 1101, 224, 13, 414, russet);
  tower(p, 1124, 251, 8, 404, soot);
  tower(p, 1035, 264, 11, 370, soot);
  tower(p, 1017, 191, 19, 384, russet);
  tower(p, 1002, 237, 11, 344, gold);
  pin(p, 1027, 252, 6, 367, soot);

  arcade(p, 1101, 290, 1153, 272, 4, 415, 440, russet);
  arcade(p, 1152, 273, 1191, 259, 2, 446, 463, russet);
  arcade(p, 1191, 259, 1258, 242, 1, 449, 421, russet, 1.18);
  arcade(p, 1258, 242, 1334, 210, 4, 438, 405, gold);
  arcade(p, 1333, 210, 1392, 168, 3, 401, 377, gold);
  // A deep return under the long span, supported by an inner arcade.
  p.fill('M1191 257L1235 248L1227 261Q1219 263 1218 290L1217 347L1196 364Z',
    p.wash(250, 354, '#1a0e0e', '#281316', '#59211d', '#9a2e1f'));
  pane(p, 1211, 277, 7, 340, soot, true);
  pane(p, 1203, 288, 5, 345, soot, true);
  p.hatch(1198, 267, 17, 69, 44);
  pin(p, 1238, 243, 5, 343, russet);
  collar(p, 1238, 266, 7, russet, .7);
  tower(p, 1186, 206, 9, 449, russet);
  pin(p, 1256, 216, 6, 330, gold);
  tower(p, 1284, 197, 11, 366, russet);
  roofs(p, 1075, 392, 1127, 411, 1.15, far);
  roofs(p, 1125, 416, 1207, 470, 1.46, far);
  roofs(p, 1194, 499, 1298, 552, 1.83, far);
  arcade(p, 1057, 361, 1130, 353, 3, 414, 435, far);
  arcade(p, 1129, 352, 1258, 333, 4, 469, 506, russet);
  arcade(p, 1257, 331, 1384, 274, 7, 491, 470, gold);
  arcade(p, 1117, 438, 1160, 424, 2, 469, 486, far);
  arcade(p, 1160, 425, 1198, 413, 1, 511, 530, russet);
  arcade(p, 1197, 411, 1289, 361, 5, 545, 591, gold);
  arcade(p, 1180, 498, 1264, 478, 3, 556, 580, far);
  tower(p, 1221, 345, 9, 537, russet);
  tower(p, 1287, 248, 15, 419, soot);
  // Light grazes only the western columns; the smaller urban mass catches
  // reflected red from below. Leave the arches open to the sky.
  pin(p, 997, 244, 3.72, 330, gold);
  pin(p, 1013, 246, 4.26, 334, gold);
  pin(p, 1190, 241, 4.18, 345, gold);
  p.line([998,315,999,277,1003,268,1004,277,1004,325], gold.edge, 1.29);
  p.line([1011,326,1011,293,1016,279,1020,289,1020,332], gold.lit, 2.31);
  p.line([1011,328,1012,292,1016,281], gold.edge, 1.03);
  for (const [x, y] of [[1072,360], [1099,355], [1130,353], [1162,347], [1194,343], [1226,338]]) {
    const h = x < 1097 ? 14 : x < 1157 ? 38 : 66;
    p.line([x - 1.52, y + 4, x - 1.52, y + h], russet.lit, 1.38);
    p.line([x - 2.24, y + 5, x - 2.24, y + h - 2], russet.edge, .75);
  }
  for (const [x, y, a, b] of [[1104,289,1190,259], [1188,259,1259,242],
    [1259,242,1332,211], [1073,359,1254,333], [1119,437,1199,412], [1196,411,1245,387]]) {
    balustrade(p, x, y, a, b);
  }
}

export function westernWard(p: Plate): void {
  roofs(p, 779, 406, 843, 414, .97, soot);
  roofs(p, 847, 419, 950, 461, 1.15, far);
  roofs(p, 871, 449, 976, 480, 1.6, far);
  roofs(p, 904, 373, 991, 413, 1.26, far);
  arcade(p, 826, 384, 937, 368, 8, 449, 447, soot);
  arcade(p, 851, 400, 964, 381, 8, 446, 478, far);
  tower(p, 929, 303, 12, 465, far);
  tower(p, 944, 293, 11, 442, russet);
  tower(p, 985, 298, 12, 502, far);
  tower(p, 909, 344, 8, 443, far);
  roofs(p, 938, 427, 1029, 455, 1.12, far);
  arcade(p, 880, 427, 960, 410, 6, 465, 510, russet);
  arcade(p, 961, 406, 1014, 374, 3, 517, 512, russet);
  arcade(p, 918, 438, 1037, 446, 6, 489, 525, far);
  arcade(p, 953, 494, 1056, 509, 5, 527, 557, soot);
  tower(p, 804, 366, 9, 422, soot);
  tower(p, 832, 308, 15, 429, soot);
  tower(p, 819, 333, 9, 423, russet);
  roofs(p, 839, 416, 883, 427, 1.33, soot);
  pin(p, 852, 367, 4, 423, russet);
  tower(p, 956, 361, 8, 492, russet);
  roofs(p, 970, 485, 1025, 505, 1.14, soot);
  roofs(p, 1022, 504, 1059, 530, 1.18, russet);
  balustrade(p, 887,426,961,408);
  balustrade(p, 958,405,988,388);
}

export function outerWard(p: Plate): void {
  roofs(p, 682, 485, 747, 496, .94, soot);
  roofs(p, 751, 501, 783, 517, 1.12, soot);
  roofs(p, 780, 516, 897, 572, 1.18, far);
  arcade(p, 740, 497, 784, 501, 4, 526, 558, soot);
  arcade(p, 783, 501, 855, 503, 4, 551, 593, soot);
  arcade(p, 795, 537, 909, 565, 8, 584, 616, far);
  tower(p, 740, 399, 14, 513, russet);
  tower(p, 731, 434, 7, 502, soot);
  pin(p, 700, 457, 3, 490, soot);
  tower(p, 760, 448, 8, 515, soot);
  tower(p, 783, 468, 6, 537, soot);

  p.layer([930, 599, 126, 138], skyline => {
    roofs(skyline, 948, 650, 1037, 717, 1.24, far);
    tower(skyline, 1017, 651, 9, 728, far);
  }, { fade: [653, 710] });
  roofs(p, 984, 556, 1051, 566, 1.04, soot);
  roofs(p, 1105, 599, 1232, 640, 1.17, far);
  roofs(p, 1224, 548, 1301, 556, 1.26, far);
  roofs(p, 1149, 623, 1294, 690, 1.2, russet);
  tower(p, 1242, 491, 12, 650, far);
  arcade(p, 1172, 545, 1296, 553, 8, 659, 691, far);
  arcade(p, 988, 556, 1107, 576, 6, 594, 635, russet);
  arcade(p, 1107, 576, 1168, 572, 3, 629, 668, russet);
  arcade(p, 1166, 550, 1222, 565, 4, 657, 671, gold);
  arcade(p, 1219, 592, 1345, 583, 5, 679, 734, gold);
  tower(p, 1034, 518, 9, 576, russet);
  tower(p, 1174, 533, 12, 640, russet);
  tower(p, 1218, 498, 15, 670, russet);
  tower(p, 1343, 516, 14, 738, soot);
  roofs(p, 1072, 581, 1172, 624, .75, soot);
}

/** Bright fractured rail on selected spans. */
export function balustrade(p: Plate, x: number, y: number, end: number, floor: number): void {
  const k = (floor - y) / (end - x);
  p.line([x, y + 1.6, end, floor + 1.6], '#55261c', 2.67);
  p.line(p.chip([x, y - .04, end, floor - .04], 7, .28), '#ffb073', 1.54);
  p.line([x, y + 2.91, end, floor + 2.91], '#e38350', .91);
  for (let a = x; a < end; a += p.rnd(1.3, 3.8)) {
    const b = y + (a - x) * k;
    p.line([a, b - p.rnd(0, 1.35), a + p.rnd(-.4,.47), b + p.rnd(.65, 3.83)], soot.side, p.rnd(.42,1.13));
    if (p.rnd() < .18) {
      const rise = p.rnd(2, 7);
      p.line([a, b - rise, a, b], soot.ink, 1.26);
      p.line([a - .4, b - rise + .7, a - .4, b], gold.lit, .84);
    }
  }
}
