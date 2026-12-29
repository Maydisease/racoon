import { cut, path, Plate } from './plate';
import { collar, gold, lancet, pane, pin, russet, score, soot } from './masonry';

/** The near viaduct has a snapped span and a much deeper soffit than the
 * aqueducts above. Keep the openings clear through to the distant hamlets. */
function piers(p: Plate): void {
  // The sunk left abutment.
  const abutment = path(p.chip([1007,1032, 1021,979, 1026,943, 1033,937, 1035,898, 1041,886, 1042,837,
    1036,836, 1034,831, 1047,824, 1050,814, 1067,807, 1076,789, 1088,782, 1091,802, 1083,856,
    1085,915, 1093,945, 1104,1004, 1108,1048], 4, 1.6));
  p.fill(abutment, '#1b0f10', soot.ink, 1.8);
  p.c.save();
  p.c.clip(abutment);
  p.fill([1011, 1010, 1036, 834, 1079, 786, 1061, 969, 1054, 1033], '#41221c');
  for (let i = 0; i < 29; i++) {
    const x = p.rnd(1010,1098), y = p.rnd(789,967), k = p.rnd(-1,1.9);
    p.line([x, y, x + k, y + p.rnd(7,170)], i % 4 ? soot.ink : russet.lit, p.rnd(.7,5));
  }
  score(p, 1023, 795, 61, 181, russet);
  p.c.restore();
  // A staircase of buttresses recedes under the bridge.
  const mass = path(p.chip([1109,1035, 1128,936, 1135,930, 1141,892, 1148,886, 1149,837, 1159,808,
    1159,778, 1403,763, 1409,825, 1390,846, 1387,800, 1382,791, 1374,788, 1365,804,
    1355,862, 1309,897, 1306,803, 1294,789, 1282,796, 1271,864, 1241,946, 1230,838,
    1223,824, 1218,827, 1210,845, 1205,991, 1152,1027], 3.5, 1.64));
  mass.closePath();
  p.fill(mass, p.wash(781, 932, '#211111', '#301615', '#77251f', '#ab3e32'), soot.ink);
  p.c.save();
  p.c.clip(mass);
  for (let i = 0; i < 120; i++) {
    const x = p.rnd(1121,1394), y = p.rnd(791,879);
    const l = p.rnd(905,1016);
    p.line([x, y, x + p.rnd(-.26, .55), l], p.rnd() < .48 ? '#1d0f11d9' : '#66261e8c', p.rnd(.41, 2.3));
  }
  p.hatch(1120, 783, 286, 157, 697, '#d9684092');
  p.c.restore();
  for (const [x, top, w, base] of [
    [1032,944,10,1024], [1041,891,12,1002], [1051,830,20,1009], [1071,809,21,993],
    [1145,888,12,971], [1156,852,14,967], [1173,790,22,958], [1193,788,20,939],
    [1257,781,15,921], [1273,789,10,886], [1318,781,14,856], [1358,778,13,834], [1390,778,15,815]
  ]) {
    const a = x - w * .5, b = x + w * .5;
    const foot = base + p.rnd(-9, 16);
    p.fill([a, top, b, top, b + 1, foot, a - 1, base], soot.side, soot.ink);
    p.fill([a, top, x, top, x, base, a, base], soot.wall);
    p.line([a + 1, top, a + .42, base], w > 12 ? russet.lit : soot.wall, 1.4);
    p.line([x, top, x, base], soot.ink, w * .17);
    p.line([b - 2, top, b - 2, base], soot.ink, 1.7);
    pane(p, x - w * .14, top + 4, w * .26, base - 12, soot);
    collar(p, x, top, w, soot, .41);
    collar(p, x, top + (base - top) * .4, w, soot, .62);
    score(p, a, top, w, base - top, soot);
  }
  for (const [a, b, y] of [[1038,1077,827], [1147,1205,802], [1250,1273,792], [1313,1322,793]]) {
    p.hatch(a, y, b - a, 126, Math.floor((b - a) * 3.1));
  }
  pin(p, 1092, 935, 5.3, 996, soot);
  // The three diminishing arches. The first opens onto the entire valley.
  const spans = [
    [1120, 790, 78, 846, 0],
    [1232, 781, 53, 822, 7],
    [1292, 778, 34, 806, 3],
    [1343, 775, 31, 800, 2],
    [1378, 773, 22, 791, 1]
  ];
  for (const [x, top, w, foot, depth] of spans) {
    const arch = lancet(x, top, w, foot, foot - top);
    arch.lineTo(x + w * .5 + 10, foot);
    arch.lineTo(x + w * .5 + 10, top - 10);
    arch.lineTo(x - w * .5 - 9, top - 10);
    arch.lineTo(x - w * .5 - 9, foot);
    arch.closePath();
    p.fill(arch, '#271513', soot.ink, 1.6);
    p.line(lancet(x + 1, top + 2.55, w - 4 - depth, foot, foot - top), soot.ink, 4.81 + depth);
    p.line(lancet(x, top - 2, w + 3, foot, foot - top), soot.lit, .83);
    p.line(lancet(x, top - 4, w + 6, foot, foot - top), soot.ink, 1.41);
    p.line(lancet(x, top, w, foot, foot - top), '#713524', 1.17);
    p.c.save();
    p.c.clip(arch);
    p.hatch(x - w / 2 - 9, top - 8, w + 14, foot - top + 11, Math.floor(w * 2.2), '#e37c4f73');
    p.c.restore();
    const chips = new Path2D();
    for (let j = 0; j < w * .47; j++) {
      const a = p.rnd(-1.6, 1.6), u = Math.sin(a), v = Math.cos(a);
      const ax = x + u * (w * .43 - depth), ay = foot - v * (foot - top - 4 - depth);
      cut(chips, ax, ay, ax + u * p.rnd(1,5), ay - v * p.rnd(0,6));
    }
    p.line(chips, '#140a0b', 1.32);
    for (let j = 0; j < w * .36; j++) {
      const v = p.rnd(.06, .88), side = p.rnd() < .5 ? -1 : 1;
      const ax = x + side * w * .465 * Math.sin(v * Math.PI / 2);
      const ay = top + 3 + (foot - top) * (1 - Math.cos(v * Math.PI / 2));
      p.fill([ax - 1, ay, ax, ay + p.rnd(.8, 5.2), ax + p.rnd(1,3), ay - 1.2], soot.ink);
    }
    score(p, x - w / 2, top - 10, w, 11, soot);
  }
  for (const [x, y, w] of [[1059,832,30],[1075,806,17],[1084,850,7],[1151,857,9],
    [1184,822,29],[1268,821,16],[1319,811,14]]) collar(p, x, y, w, soot, 1.36);
  // Masonry joints and broken corbels on the haunches.
  p.line('M1061 827L1065 824L1093 821 M1157 841L1188 840L1201 844 M1186 788L1190 820L1197 822 M1075 789L1161 786', '#884332', .8);
  for (let i = 0; i < 40; i++) {
    const x = p.rnd(1203, 1248), y = p.rnd(796, 811);
    const height = p.rnd(1, x > 1224 ? 46 : 17);
    p.fill([x - p.rnd(.2,3.2), y, x + p.rnd(.2,3.2), y - 3, x + .18, y + height], i % 3 ? '#1b0c0e' : '#361616');
  }
  p.line(p.chip([1146,884,1146,899,1136,931,1130,935,1126,946], 2, 1.3), '#753829', 1.35);
  // Fractured ashlar blocks along the exposed cut.
  for (let j = 0; j < 82; j++) {
    const u = p.rnd(), x = 1037 + u * 43 + p.rnd(-3,5), y = 832 - 43 * u + p.rnd(-3.7, 8);
    const d = p.rnd(.55,4.45);
    p.fill([x - d, y + 1, x - d * .38, y - d, x + d, y - d * .72, x + d * .61, y + d],
      p.rnd() < .64 ? soot.side : russet.wall, soot.ink, .81);
    if (p.rnd() < .62) p.line([x - d, y + 1, x - d * .38, y - d, x + d, y - d * .72], gold.edge, .8);
  }
}

function tornEnd(p: Plate): void {
  const ragged = p.chip([988,771, 1078,771, 1078,786, 1062,794, 1057,806, 1051,810, 1048,798,
    1036,794, 1032,801, 1026,792, 1023,794, 1019,816, 1016,830, 1011,807, 1008,791,
    1001,786, 996,793, 995,777, 988,777, 988,771], 2, 1.38);
  p.fill(ragged, soot.ink, '#0f0809', .66);
  p.c.save();
  p.c.clip(path(ragged));
  score(p, 989, 772, 89, 50, russet);
  for (const x of [995, 1013, 1018, 1033, 1053, 1065]) {
    collar(p, x, 779, p.rnd(5,9), soot, .4);
    p.line([x, 778, x + 1, 817], russet.wall, p.rnd(1.1, 3));
  }
  p.c.restore();
}

/** Shattered cornice and the upper paving, viewed at a grazing angle. */
function pavement(p: Plate): void {
  const dy = (x: number) => 770 - (x - 989) * .024;
  p.fill([1075,775, 1404,763, 1407,772, 1347,776, 1272,779, 1182,784, 1154,790, 1074,794],
    soot.side, soot.ink, 1.32);
  p.fill([989,771, 1038,769, 1131,767, 1282,762, 1399,760, 1403,765, 1290,772, 1158,777, 1088,782, 989,777],
    soot.wall, soot.ink);
  p.line(p.chip([989,771, 1044,769, 1091,769, 1214,766, 1387,760], 6, .67), gold.lit, 1.51);
  p.line(p.chip([990,774, 1090,774, 1213,770, 1400,763], 6, .61), '#c57750', 1.18);
  p.line(p.chip([1069,787, 1091,786, 1210,777, 1399,769], 5, .66), soot.ink, 1.31);
  p.line(p.chip([1060,781, 1166,778, 1312,772, 1400,768], 6, .31), russet.lit, 1.73);
  for (let i = 0; i < 272; i++) {
    const x = p.rnd(989,1395), y = dy(x) + p.rnd(0, x < 1070 ? 7 : 13);
    const w = p.rnd(1.3, x < 1160 ? 11 : 5.6);
    p.line([x, y, x + w, y - p.rnd(-.37,.73)], i % 4 ? soot.ink : gold.lit, p.rnd(.27,1.6));
    if (i % 5 === 0) p.line([x, y, x + p.rnd(-1,1), y + p.rnd(1,4)], soot.ink, 1.21);
  }
  for (const [x, w] of [[1016,11],[1059,7],[1168,13],[1193,19],[1267,10],[1317,8],[1360,8],[1394,6]]) {
    const y = dy(x), h = w * .83;
    p.fill([x - w / 2, y - 1, x + w / 2, y - 1, x + w / 2 - 1, y + h,
      x + w / 2 + .72, y + h + 2, x - w / 2, y + h + 3], soot.wall, soot.ink);
    p.line([x - w / 2, y, x - w / 2 + 1, y + h + 1], gold.lit, 1.3);
    collar(p, x, y + .53, w, russet, 1.1);
    score(p, x - w / 2, y + 2, w, h * .71, soot);
  }
  for (const [x, w, h] of [[1016,5,5],[1065,4,3],[1150,9,5],[1166,14,27],[1180,5,7],[1204,10,9],
    [1226,10,14],[1234,4,5],[1293,7,6],[1333,7,11],[1358,17,14],[1371,8,10]]) {
    const y = dy(x);
    p.fill(p.chip([x - w, y + 3, x - w * .61, y - h * .57, x + 3, y - h, x + w * .48, y - h + .52,
      x + w, y], 2.2, .92), soot.side, soot.ink);
    p.line([x - w, y, x - w * .61, y - h * .57, x + 2, y - h, x + w * .5, y - h + .4], gold.lit, 1.03);
    score(p, x - w * .61, y - h * .7, w * 1.38, h * .82, russet);
  }
  p.hatch(994,769,363,8,178);
  p.hatch(1152,742,24,24,28);
  p.line('M995 771L1009 770L1012 765L1019 765L1020 770L1085 770L1177 766 M1059 778L1134 777L1163 774L1167 790 M1167 738L1164 746L1154 753L1150 756L1149 763L1137 765', gold.edge, .97);
  p.line('M1101 768L1201 766L1276 763 M991 772H1013 M1092 777H1110', '#ffb876', 1.37);
}

export function bridge(p: Plate): void {
  p.layer([975, 740, 460, 329], stone => {
    piers(stone);
    // Mist rises behind the first pier. Let each successive span dissolve earlier.
    const g = stone.c.createLinearGradient(1120, 822, 1172, 933);
    g.addColorStop(0, '#fff');
    g.addColorStop(.46, '#ffffffeb');
    g.addColorStop(.73, '#ffffff6a');
    g.addColorStop(1, '#ffffff00');
    if (stone === p) return;
    stone.c.save();
    stone.c.beginPath();
    stone.c.rect(1099, 827, 147, 216);
    stone.c.clip();
    stone.c.globalCompositeOperation = 'destination-in';
    stone.c.fillStyle = g;
    stone.c.fillRect(975, 740, 460, 329);
    stone.c.restore();
  }, { fade: [930, 1052] });
  tornEnd(p);
  pavement(p);
}
