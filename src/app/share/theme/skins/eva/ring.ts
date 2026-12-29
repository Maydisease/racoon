import type {SeaShot} from './direction';
import {randomStream} from '../../scenery/paint';

// 在 1586 × 992 画纸上构造。每段装甲的上下沿各用一条二次曲线，
// 接缝、舱口和磨损都用这段曲面自身的横纵坐标 (u, v)。
type Point = [number, number];
type Surface = (u: number, v: number) => Point;
type Paint = string | CanvasGradient;
type Contour = string | Point[];
type Bow = [number, number, number, number, number, number];

const outline = '#101322';
const sun = '#f9e1be';

function between(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function bend([x, y, cx, cy, ex, ey]: Bow, t: number): Point {
  const s = 1 - t;
  return [x * s * s + 2 * s * t * cx + ex * t * t, y * s * s + 2 * s * t * cy + ey * t * t];
}

function shell(upper: Bow, lower: Bow): Surface {
  return (u, v) => between(bend(upper, u), bend(lower, u), v);
}

function arc(face: Surface, v: number, from = 0, to = 1, steps = 8): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; ++i) points.push(face(from + (to - from) * i / steps, v));
  return points;
}

function patch(face: Surface, l = 0, t = 0, r = 1, b = 1): Point[] {
  return arc(face, t, l, r).concat(arc(face, b, r, l));
}

function path(contour: Contour): Path2D {
  if (typeof contour === 'string') return new Path2D(contour);
  const p = new Path2D();
  p.moveTo(...contour[0]);
  for (let i = 1; i < contour.length; ++i) p.lineTo(...contour[i]);
  return p;
}

function ink(ctx: CanvasRenderingContext2D, seed: number) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const random = randomStream(seed);
  function gradient(a: Point, b: Point, ...colors: string[]) {
    const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function line(points: Contour, color: Paint, width = 1) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(path(points));
  }
  function fill(points: Contour, color: Paint, edge?: Paint, width = 1) {
    const shape = path(points);
    shape.closePath();
    ctx.fillStyle = color;
    ctx.fill(shape);
    if (edge) {
      ctx.lineWidth = width;
      ctx.strokeStyle = edge;
      ctx.stroke(shape);
    }
  }
  function clip(points: Contour, draw: () => void) {
    ctx.save();
    ctx.clip(path(points));
    draw();
    ctx.restore();
  }
  return {line, fill, clip, gradient, random};
}
type Pen = ReturnType<typeof ink>;

// 远弧几乎侧对视线。靠近海面后曲率变化快，内外沿分别由两段曲线拼合。
const far: Surface = (u, v) => {
  const outside = v < .65
    ? bend([1185,-20,1024,203,1018,414], v / .65)
    : bend([1018,414,1019,531,1081,601], (v - .65) / .35);
  const inside = v < .65
    ? bend([1254,-20,1063,195,1062,414], v / .65)
    : bend([1062,414,1066,504,1110,568], (v - .65) / .35);
  return between(outside, inside, u);
};

function ribbon(from: number, to: number, l = 0, r = 1, n = 30): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= n; ++i) points.push(far(l, from + (to - from) * i / n));
  for (let i = n; i >= 0; --i) points.push(far(r, from + (to - from) * i / n));
  return points;
}

export function paintFarRing(ctx: CanvasRenderingContext2D): void {
  const {line, fill, gradient, random} = ink(ctx, 352201);
  const air = (a: string, b: string, c: string) => gradient([0,0], [0,595], a,b,c);
  const blue = air('#1a3262','#1b4b8d','#4264a1');
  const silver = air('#ebc5b9','#c6b6be','#e8cfc8');
  const steel = air('#465782','#3a5f9f','#8f95ba');
  fill(ribbon(0,1), blue);
  fill(ribbon(0,1,.06,.15), steel);
  fill(ribbon(0,1,.01,.06), silver);
  fill(ribbon(0,1,.38,.7), '#7aaaf510');
  fill(ribbon(.79,1,.28,.91), air('#263f7a00','#6080bd00','#e2d2d282'));
  // 向后转折处的分段更密。
  const spans = [0,.05,.107,.163,.208,.271,.329,.397,.451,.505,.552,.604,.64,.686,.72,.767,.815,.843,.878,.908,.94,.971,1];
  for (let i = 1; i < spans.length; ++i) {
    const v = spans[i - 1], end = spans[i], h = end - v;
    const facing = v > .813;
    const angle = v < .48 ? .014 : v > .875 ? .019 : .006;
    const p: Surface = (s, t) => far(s, v + t * h + angle * s);
    if (i % 3 === 0 || facing) line([p(0,0),p(1,0)],'#183b78a6',1.3);
    fill([p(.02,.04),p(.11,.02),p(.11,.76),p(.03,.95)], i % 4 ? silver : steel);
    if (i % 3) fill([p(.79,.03),p(.98,.03),p(.98,.93),p(.79,.92)],facing ? silver : '#ffdecb42');
    if (facing) {
      fill([p(.26,0),p(.68,0),p(.75,.89),p(.24,.94)],'#ffdfcb88');
      line([p(.16,0),p(.18,1)],silver,2);
    }
    for (let j = 0; j < 23; ++j) {
      const s = random() ** 2, t = random();
      const a = random();
      const width = random() * .094;
      fill([p(s,t),p(s + width,t),p(s + width,t + a * .35),p(s,t + a * .38)],
        j % 2 ? '#e1c9be66' : '#12266066');
    }
    if (i % 2) line([p(.14,.07),p(.14,.7)],silver,1.2);
    if (i % 4 === 1 || facing) {
      fill([p(.56,.17),p(.74,.16),p(.76,.95),p(.56,.95)],facing ? '#3958977a' : '#e2c4bb45');
      line([p(.58,.26),p(.58,.71)],'#233a769b',1.35);
    }
    for (let j = 0; j < 4; j++) {
      const s = random() * .95;
      line([p(s,.73),p(s + .036,.89)],random() < .5 ? '#09255675' : '#f3d9c491',.55);
    }
    for (let j = 0; j < 3; ++j) {
      const s = random() * .92;
      line([p(s,.04),p(s,.11 + random() * .23)],random() > .4 ? '#f4d7be96' : '#293f799c', .6 + random() * 1.3);
    }
  }
  for (let j = 0; j < 420; ++j) {
    const u = random() * .97, v = random() * .99;
    const t = random(), d = .0008 + random() * .011;
    const s = u < .28 ? .013 : .009;
    const tint = t < .56 ? '#20346379' : t < .9 ? '#f8e5d065' : '#e6d1c7c1';
    line([far(u,v),far(u + s,v + d)],tint,.3 + random() * 1.52);
  }
  for (let j = 0; j < 47; ++j) {
    const v = random(), t = v + .005 + random() * .039;
    const u = random() * .14 - .018;
    fill(ribbon(v,t,u,u + random() * .04,3),j % 3 === 0 ? '#224681bf' : '#ffd8bb8a');
  }
  fill(ribbon(0,.54,-.017,.009),'#ffe9d493');
  fill(ribbon(.66,.95,.1,.13),'#ffe9d476');
  fill(ribbon(0,1), air('#4d81dd17','#78a6f21e','#b9d7ed39'));
}

// 工字梁腹板背光，翼缘上有断续反光。上方受日光，下方反射赤红的海面。
const alloy = ['#51485d', '#cab098', '#ffebcb'];
const deep = ['#202436', '#493d4a', '#906857'];
const oxide = ['#3c1d30', '#8f302d', '#eb6950'];

function spar(pen: Pen, a: Point, b: Point, width: number, metal = alloy) {
  const {line, random} = pen;
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  const sign = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : -Math.sign(dy);
  const nx = sign * dy / length, ny = -sign * dx / length;
  const pt = (t: number, d: number): Point => [a[0] + dx * t + nx * d, a[1] + dy * t + ny * d];
  line([a,b], outline, width + 1.6);
  line([a,b], metal[0], width);
  line([pt(0,width * .42),pt(1,width * .42)], metal[1], Math.min(1.1, width * .3));
  // 用略过断面的三角形碎笔打破硬边。
  for (let i = 0; i < length / 7; ++i) {
    const t = random(), d = (random() - .2) * width * .84;
    const tint = random() > .33 ? outline : metal[2];
    pen.fill([pt(t,d), pt(t + random() * 5 / length,d - .55),pt(t,d + (random() + .3) * 1.5)],tint);
  }
  if (width > 3.5) {
    line([pt(.05,-width * .4),pt(1,-width * .4)],metal[1],.65);
    line([pt(.02,.3),pt(.98,.3)],'#161625b0',width * .31);
    for (let i = 0; i < length / 5; ++i) {
      const t = random(), h = random() - .3;
      line([pt(t,h * width),pt(Math.min(1,t + random() * 7 / length),h * width - .55)],
        random() < .53 ? metal[2] : '#171428', random() * 1.54 + .66);
    }
  }
  const s = random() * .6;
  line([pt(s,width * .4),pt(s + random() * .37,width * .4)],metal[2],1);
}

function framework(pen: Pen, field: Surface, floors: number, struts: number) {
  const {line, random} = pen;
  for (let i = 0; i < floors; ++i) {
    const v = i / floors, b = (i + 1) / floors;
    for (let j = 0; j < struts; ++j) {
      const l = j / struts, r = (j + 1) / struts;
      if (random() < .58) {
        const f = random() < .5;
        spar(pen, field(f ? l : r,v),field(f ? r : l,b),1.7,deep);
      }
      const x = l + random() * (r - l);
      line([field(x,v),field(x + .028,(v + b) / 2),field(x + .09,b)],'#a389765e',.83);
      if (random() > .4) line([field(l,b),field(r,b)],'#91818588',.6);
    }
    if (i) spar(pen,field(0,v),field(1,v),2.25,deep);
  }
  for (let i = 0; i <= struts; ++i) {
    const u = i / struts;
    spar(pen,field(u,0),field(u,1),2.6 + random() * 2,deep);
    const start = random() * .8;
    line([field(u,start),field(u,start + .2)],'#f1cdac82',.9);
  }
}

function ribs(pen: Pen) {
  const {line, fill, clip, random, gradient} = pen;
  const hull = 'M1368 -14 L1351 36 1346 41 1339 67 1336 91 1306 158 1289 167 1283 188 1267 218 1246 264 1223 307 1212 330 1205 333 1202 344 1180 392 1157 439 1143 450 1146 455 1154 456 1129 512 1124 514 1114 538 1095 562 1083 583 1072 597 1099 584 1117 594 1133 580 1148 559 1168 551 1217 528 1226 539 1234 543 1242 522 1253 517 1266 513 1277 536 1281 561 1306 567 1326 549 1391 571 1425 559 1442 582 1484 519 1512 470 1536 428 1567 371 1594 306 1610 -16 Z';
  fill(hull,gradient([1250,255],[1482,540],'#17192d','#101527','#17172c'),outline,2);
  clip(hull, () => {
    const loft = shell([1374,-32,1442,-54,1555,-58],[1112,569,1182,516,1262,502]);
    const channel = shell([1494,-35,1557,-53,1587,-23],[1240,462,1302,435,1338,432]);
    framework(pen,loft,12,7);
    framework(pen,channel,11,3);
    for (let i = 0; i < 760; ++i) {
      const x = 1100 + random() * 470, y = random() * 566;
      const d = .4 + random() * 6;
      line([[x,y],[x + d * (random() < .35 ? -.43 : 1),y + d * random()]],
        i % 4 === 0 ? '#c8956a90' : '#82707b68',random() * 1.36 + .37);
    }
  });
  // 装甲露出的舱室及两条下凹检修通道。
  framework(pen, shell([1449,86,1497,76,1528,89],[1382,251,1417,252,1464,271]),4,3);
  framework(pen, shell([1310,304,1339,291,1385,283],[1257,446,1264,451,1331,432]),4,3);
  framework(pen, shell([1188,451,1229,434,1272,420],[1146,545,1190,521,1222,506]),3,4);
  const litMembers: [Point,Point,number][] = [
    [[1497,-7],[1468,80],1.4], [[1524,-6],[1494,81],2], [[1473,32],[1510,48],2.8],
    [[1454,92],[1531,84],4], [[1488,96],[1460,163],1.5], [[1503,102],[1481,152],1.1],
    [[1402,211],[1470,235],3], [[1391,253],[1446,270],5], [[1427,218],[1412,258],1.4],
    [[1381,290],[1410,305],2.3], [[1345,310],[1320,371],2], [[1366,295],[1306,445],3],
    [[1314,310],[1274,416],1.85], [[1292,374],[1269,427],3], [[1274,426],[1263,429],1.7],
    [[1333,369],[1310,443],3.8], [[1299,395],[1320,413],2.3], [[1311,408],[1293,453],2],
    [[1290,401],[1317,411],1.4], [[1300,372],[1286,406],2.5], [[1288,369],[1374,348],5.8],
    [[1306,364],[1399,345],1], [[1350,369],[1320,458],2.6], [[1338,375],[1323,438],1.5],
    [[1218,432],[1204,513],4.3], [[1207,440],[1191,523],1.7], [[1191,450],[1170,539],2],
    [[1162,505],[1211,481],1.4], [[1184,499],[1175,535],2.9], [[1159,483],[1132,551],2.3],
    [[1237,465],[1221,519],5], [[1225,472],[1319,443],6.5], [[1226,467],[1307,444],1.5],
    [[1326,417],[1313,464],1.7], [[1312,444],[1340,449],2.4], [[1309,455],[1341,460],2.3],
    [[1230,494],[1322,472],8], [[1274,454],[1264,486],1.4], [[1305,452],[1298,474],2.2]
  ];
  for (const [a,b,w] of litMembers) spar(pen,a,b,w);
  line('M1462 133 Q1477 127 1492 143 M1423 251 Q1424 222 1451 230 M1379 299 Q1371 287 1388 282 M1353 322 Q1362 339 1343 351 M1262 408 L1260 425 1270 426 1279 415 M1302 376 Q1304 386 1285 390 M1283 408 Q1306 400 1306 422 M1265 466 Q1277 475 1263 486 M1307 459 Q1307 472 1283 472','#d9bc9e95',1);
  line('M1223 497 Q1271 476 1317 474 M1287 369 L1357 353 M1225 470 L1312 441',sun,1.25);
  line('M1231 498 L1317 480 M1164 555 L1213 532','#8f3b2b',1.6);
}

export function paintNearRing(ctx: CanvasRenderingContext2D): void {
  const pen = ink(ctx, 90371);
  ribs(pen);
  tornDeck(pen);
  engineRoom(pen);
  reflectedPlates(pen);
  sideArmour(pen);
  sunwardArmour(pen);
  leadingEdge(pen);
  flanges(pen);
  gangways(pen);
  brokenPipes(pen);
  scarring(pen);
}

// 顺着机体长边刷底色，铆钉和边缘处着重表现掉漆。
type Finish = 'violet' | 'shade' | 'green' | 'red' | 'ivory';

function armour(pen: Pen, face: Surface, paint: Paint, cols: number, rows: number, finish: Finish) {
  const {line, fill, random} = pen;
  const shadow = finish === 'shade' || finish === 'red';
  const light = finish === 'ivory' || finish === 'green';
  const hi = shadow ? '#ef6244' : light ? '#fff5b2' : '#f1c5af';
  const inkColor = shadow ? '#1b1327ce' : '#151327ca';
  const size = (a: Point, b: Point) => Math.hypot(a[0] - b[0],a[1] - b[1]);
  const w = size(face(0,.5),face(1,.5));
  const h = size(face(.5,0),face(.5,1));
  const body = patch(face);
  fill(body, paint, outline, 2.4);
  for (let j = 0; j < w * .8; ++j) {
    const u = random(), v = random(), b = v + (1 - v) * random();
    const k = .8 + random() * 2;
    line([face(u,v),face(u + random() * .009,b)], j % 3 ? '#22122b10' : '#f6d2ce0e', k);
  }
  for (let i = 0; i < rows; ++i) {
    const v = i / rows, end = (i + 1) / rows;
    for (let j = 0; j < cols; ++j) {
      const u = j / cols, r = (j + 1) / cols;
      const corners = [face(u,v),face(r,v),face(r,end),face(u,end)];
      fill(corners,random() < .42 ? '#fff2dc08' : '#16152d0d');
      if (i) {
        line(arc(face,v,u,r,3),inkColor,.65 + random() * .93);
        if (random() < .7) {
          line(arc(face,v + .8 / h,u,u + random() / cols,3),hi + '78',.45);
        }
      }
      if (j) {
        const d = (random() - .5) / w;
        line([face(u,v),face(u + d,v + .28 / rows),face(u,end)],inkColor,.55 + random() * 1.05);
        if (random() < .5) line([face(u,v),face(u,v + random() * .35 / rows)],outline,1.8);
        if (random() < .65) line([face(u + .8 / w,v),face(u + 1.05 / w,end - .2 / rows)],hi + '52',.56);
      }
      const count = Math.ceil(w * h / (rows * cols * 63));
      for (let k = 0; k < count; ++k) {
        const s = u + random() / cols, t = v + random() / rows;
        const a = random();
        const tone = a < .5 ? '#160f284d' : a < .82 ? hi + '3b' : shadow ? '#df412c62' : '#ede1ed29';
        line([face(s,t),face(s + .004,Math.min(1,t + .9 * random() ** 2 * 5 / h))],tone,.38 + random() * 1.26);
      }
      // 嵌入式锁扣、钻孔与露底漆的擦痕。
      for (let k = 0; k < 2; ++k) {
        const a = k ? r - 2 / w : u + 2 / w, b = k ? end - 2.4 / h : v + 1.8 / h;
        if (random() > .13) line([face(a,b),face(a,b + random() * 2 / h)],'#100e20b8',1.35 + random());
        if (random() < .5) line([face(a,b),face(a + random() * 3 / w,b)],hi + 'b0',.85);
        if (random() < .31) {
          const d = 3 / w, y = (k ? -1 : 1) * (3 + random() * 8) / h;
          line([face(a + d,b),face(a + d,b + y * .88)],'#110b289c',1.05);
          fill([face(a,b),face(a + d,b),face(a + d,b + y * .53),face(a,b + y)],hi + '73');
        }
      }
    }
  }
  line(arc(face,0),inkColor,1.4);
  line(arc(face,1),inkColor,2);
  line([face(0,0),face(0,1)],hi + '9e',1.2);
  line([face(1,0),face(1,1)],inkColor,1.45);
  for (let i = 0; i < h / 4; ++i) {
    const u = i % 2 ? 1 : 0, v = random();
    line([face(u,v),face(u,Math.min(1,v + random() * .08))], random() < .39 ? hi + 'b6' : outline, .65 + random());
  }
  for (let j = 0; j < w / 3; ++j) {
    const u = random(), d = random() * .085, v = random() < .46 ? 0 : 1;
    line([face(u,v),face(Math.min(1,u + d),v)],random() < .53 ? hi + 'a1' : outline,.67 + random() * 1.1);
  }
}

function sideArmour(pen: Pen) {
  const {line, fill, random, gradient} = pen;
  const reflected = gradient([1476,237],[1613,325],'#2e2949','#383154','#443455','#84374c','#ae3c3e');
  const rim = gradient([1533,295],[1600,355],'#392340','#642b40','#bf453e');
  // 沿外轮廓折向背光面。
  fill('M1540 181 L1610 229 1589 310 1573 348 1541 422 1537 423 1536 436 1509 479 1485 524 1478 522 1457 560 1442 587 1424 565 1458 477Z',rim,outline,2);
  line('M1587 314 L1574 346 1561 365 1541 416 1532 424 M1511 463 L1508 475 1484 514 M1457 548 L1440 578','#45162d',2);
  const flank = shell([1579,305,1580,316,1571,344],[1429,548,1442,560,1442,584]);
  armour(pen,flank,rim,2,5,'red');
  const crown = shell([1590,80,1622,83,1641,110],[1515,234,1567,260,1576,317]);
  armour(pen,crown,reflected,4,3,'shade');
  const belt = shell([1465,226,1559,262,1574,325],[1435,298,1518,330,1535,425]);
  armour(pen,belt,reflected,6,2,'shade');
  const belly = shell([1432,304,1513,337,1534,432],[1346,501,1410,511,1435,550]);
  armour(pen,belly,reflected,5,4,'shade');
  line('M1436 300 Q1516 337 1534 425 M1365 456 Q1423 467 1457 519','#140f22',2);
  line('M1347 505 Q1414 515 1431 552 M1346 501 Q1402 509 1426 538','#cb4a32',1.3);
  line('M1467 226 Q1519 249 1545 274 M1431 303 Q1476 320 1494 345','#82607c',.7);
  // 侧壳检修口。
  fill('M1473 383 L1486 396 1474 424 1460 413Z','#101427','#281428',1.65);
  line('M1474 384 L1487 396 M1476 424 L1459 413 M1434 414 L1439 398 1447 403','#b84d41',1.2);
  line('M1475 391 L1484 398 1475 418 M1471 405 L1467 415','#2e253a',1.05);
  fill('M1541 348 L1553 329 1562 348 1554 364Z M1457 515 L1469 494 1478 503 1467 526Z','#181427');
  line('M1550 347 L1554 339 1558 347 M1550 350 L1555 358 1559 350 M1469 501 L1471 507 1467 514','#cf4f37',1.3);
  for (let i = 0; i < 136; ++i) {
    const x = 1502 + random() * 74, y = 340 + (1557 - x) * .93 + (random() - .72) * 90;
    line([[x,y],[x - random() * 3,y + random() * 5]],i % 3 ? '#ee503259' : '#2a112c75',.55 + random() * 2.3);
  }
  line('M1504 454 L1484 491 1484 500 1470 526 1473 534 M1458 521 L1440 556 1430 551 M1520 422 L1520 411 1532 395 M1544 401 L1550 377 1564 345',outline,1.55);
  line('M1508 476 L1493 504 M1536 418 L1547 394 M1478 526 L1465 547','#ff6340',1.4);
}

function sunwardArmour(pen: Pen) {
  const {fill,line,gradient} = pen;
  const purple = gradient([1283,181],[1388,246],'#53486f','#635381','#52456f');
  const pearl = gradient([1188,300],[1324,376],'#4a3e66','#68577f','#433862');
  const leaf = gradient([1347,348],[1402,376],'#4c5534','#818b59','#757a4a');
  const lime = gradient([1481,84],[1555,118],'#5f6645','#81885a','#56613d');
  armour(pen,shell([1409,-59,1460,-98,1525,-110],[1334,129,1380,101,1445,82]),purple,4,4,'violet');
  armour(pen,shell([1536,-29,1549,-37,1568,-38],[1498,83,1511,80,1525,80]),'#57476b',1,3,'violet');
  armour(pen,shell([1435,147,1470,150,1497,162],[1414,202,1442,206,1474,221]),'#574970',2,2,'violet');
  armour(pen,shell([1318,153,1378,114,1445,99],[1224,347,1284,303,1365,290]),purple,4,4,'violet');
  armour(pen,shell([1217,357,1260,328,1303,316],[1167,458,1212,433,1261,419]),pearl,3,2,'violet');
  fill('M1440 4 L1467 -7 1459 19 1432 26Z M1361 165 L1381 160 1377 172 1356 178Z M1275 250 L1291 241 1278 267 1264 274Z','#111322',outline,1);
  line('M1441 1 L1434 23 1460 17 M1461 -3 L1453 17 M1455 -1 L1448 18 M1365 168 L1362 175 1374 170 1377 163 M1283 250 L1275 262 M1273 254 L1287 246','#908295',1.3);
  line('M1435 25 L1459 19 M1369 174 L1371 168 1375 165 M1271 268 L1274 263','#d0ad9a',.85);
  line('M1335 128 Q1389 96 1445 82 M1318 154 L1334 141 1338 143 1354 134 1357 134 1379 122 1382 117 1415 106 1443 99','#ecd0b39e',1.3);
  line('M1226 345 Q1293 301 1365 289 M1168 457 Q1206 434 1260 419 L1264 424','#db7557',1.2);
  fill('M1316 154 L1327 147 1329 140 1351 131 1350 134 1367 128 1374 125 1374 131 1315 166Z','#62547a');
  line('M1316 155 L1326 149 1329 143 1353 131 1354 134 1377 125 1380 120','#211831',1.15);
  line('M1435 100 L1441 100 1437 110 M1337 289 L1340 280 M1234 425 L1239 413 M1184 446 L1198 439 M1452 56 L1460 34',sun,1.55);
  fill('M1365 293 L1405 196 1410 193 1372 294Z','#938a55',outline,1.3);
  line('M1367 289 L1388 240 M1394 222 L1405 197','#f5d88f',1.35);
  // 橄榄绿导轨的朝天切面与背光折边。
  armour(pen,shell([1548,20,1562,-7,1592,-8],[1479,222,1495,231,1512,240]),lime,2,6,'green');
  armour(pen,shell([1540,61,1572,74,1605,100],[1528,91,1556,100,1596,131]),'#838855',3,1,'green');
  fill('M1532 92 L1594 128 1592 133 1560 112Z','#191524');
  line('M1480 213 L1506 149 1514 125 M1529 83 L1538 60 1549 65','#f0e495',1.45);
  armour(pen,shell([1394,291,1410,284,1438,269],[1342,404,1358,408,1377,416]),leaf,2,3,'green');
  fill('M1394 292 L1438 269 1426 302Z','#7f8a5b',outline,.8);
  line('M1439 268 L1394 290 1360 366 M1400 292 L1426 302','#ebe79e',1.3);
  line('M1400 293 L1387 326 1384 325 M1379 337 L1366 369 1362 367 M1359 374 L1348 400','#29292c',1.1);
  line('M1394 290 L1383 310 M1362 368 L1347 401 M1483 219 L1493 191 1490 191 M1533 66 L1538 58','#f6ea99',1.45);
  armour(pen,shell([1341,410,1354,416,1376,422],[1326,443,1347,451,1360,456]),'#443756',1,1,'shade');
  armour(pen,shell([1330,454,1343,459,1359,462],[1316,502,1331,500,1343,504]),'#4e394d',1,1,'shade');
  line('M1325 445 L1359 456 1356 461 1346 457 M1319 501 L1342 504 1357 466','#ce5638',1.4);
}

// 垂缆两端和悬挂点共用船体坐标。中间的下垂段受重力、惯性和上升气流影响。
export function animateRing(ctx: CanvasRenderingContext2D, shot: SeaShot): void {
  const {seconds: t, raised, surge} = shot;
  const tension = 14.7*raised + surge*(9.6 + 4.8*Math.sin(3.27*t));
  const drag = 8.3*surge + 4.75*raised*Math.sin(2.11*t);
  const sway = tension + drag + Math.sin(t * .72) * 2.45 + Math.sin(t * 1.31) * .53;
  const wind = 1.27*tension + Math.sin(t * .57 - .85) * 2.2 + Math.sin(t * 1.16) * .77;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#131625';
  ctx.lineWidth = 1.34;
  ctx.beginPath();
  ctx.moveTo(1158,580);
  ctx.bezierCurveTo(1170 + sway,616,1203 + sway,654,1233,636);
  ctx.moveTo(1160,577);
  ctx.bezierCurveTo(1172 + sway,679-drag,1218 + sway,686-drag,1239,638);
  ctx.moveTo(1298,662);
  ctx.bezierCurveTo(1307 + wind,741-drag,1347 + wind,721-drag,1356,610);
  ctx.stroke();
  ctx.lineWidth = .84;
  ctx.beginPath();
  ctx.moveTo(1155,582);
  ctx.bezierCurveTo(1158 + sway,600,1178 + sway * .9,618,1188 + sway * .75,630);
  ctx.moveTo(1367,598);
  ctx.bezierCurveTo(1362 + wind * .5,628,1355 + wind,674,1345 + wind * .7,676);
  ctx.moveTo(1236,634);
  ctx.quadraticCurveTo(1226 + wind,656,1212 + wind * 2,676);
  ctx.moveTo(1239,639);
  ctx.quadraticCurveTo(1231 + wind,656,1213 + wind * 2,676);
  ctx.stroke();

  const parts = debris ??= {
    metal: new Path2D('M-6 7 L-4 1 0 -6 5 -9 6 -6 4 1 -3 9Z'),
    rust: new Path2D('M-5 6 L-3 0 3 -7 1 -1 -2 6Z'),
    edge: new Path2D('M-5 4 L-2 -2 3 -7 M-1 -4 L2 -2'),
    seam: new Path2D('M-1 5 L2 0 4 0'),
  };
  for (let i = 0; i < shards.length; ++i) {
    const [x,y,r] = shards[i];
    const phase = i * 2.31;
    const f = t * (.42 + (i % 3) * .09) + phase;
    ctx.save();
    ctx.translate(x + Math.sin(f) * 1.75 + tension*(.63+.62*Math.sin(phase+t)),
      y + Math.cos(f * 1.32) * 2.1 + surge*(28+12*Math.sin(phase+t)) + raised*18*Math.cos(f));
    ctx.rotate(raised*Math.sin(f*2.3)*1.95 + Math.sin(f * .8) * .15 + (i % 2 ? -.18 : .07));
    ctx.scale(r,r);
    ctx.fillStyle = '#3d2030';
    ctx.fill(parts.metal);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.35;
    ctx.stroke(parts.metal);
    ctx.fillStyle = '#b06445';
    ctx.fill(parts.rust);
    ctx.strokeStyle = sun;
    ctx.lineWidth = 1.1;
    ctx.stroke(parts.edge);
    ctx.strokeStyle = '#6f3842';
    ctx.lineWidth = 1.45;
    ctx.stroke(parts.seam);
    ctx.restore();
  }
  ctx.fillStyle = '#281724';
  for (let i = 0; i < flecks.length; ++i) {
    const [x,y,r] = flecks[i];
    const u = x + Math.sin(.47 * t + i * 3.4) * (2.8+tension) + 1.4*drag;
    const v = y + Math.cos(.69 * t + i * 1.17) * (2.35+32*raised) + surge*44;
    ctx.beginPath();
    ctx.moveTo(u - r,v);
    ctx.lineTo(u,v - r * 1.35);
    ctx.lineTo(u + r,v - .2);
    ctx.lineTo(u + r * .3,v + r);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = .77;
    ctx.strokeStyle = outline;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(u - .7 * r,v);
    ctx.lineTo(u,v - r);
    ctx.lineWidth = r * .6;
    ctx.strokeStyle = i % 2 ? '#b95f47' : '#cbc2af';
    ctx.stroke();
  }
}

let debris: {metal: Path2D; rust: Path2D; edge: Path2D; seam: Path2D} | undefined;
const shards = [[1106,666,1],[1203,693,.8],[1246,729,.27],[1194,707,.29]];
const flecks = [
  [1110,701,3.05], [1156,712,1.82], [1190,732,1.3], [1137,637,1.06],
  [1144,698,.65], [1137,681,.84], [1093,681,.72], [1208,608,.63],
  [1251,722,.67], [1274,717,.6], [1149,647,.48], [1131,721,.54]
];

function leadingEdge(pen: Pen) {
  const {line,fill} = pen;
  fill('M1364 0 L1384 -6 1370 29 1342 43Z M1286 194 L1306 182 1276 241 1250 259Z M1211 337 L1232 323 1216 354 1198 364Z','#494261',outline,1.2);
  const ivory = '#dcbea5';
  armour(pen,shell([1263,257,1269,253,1277,250],[1228,322,1233,320,1241,314]),ivory,1,2,'ivory');
  armour(pen,shell([1201,370,1208,363,1216,358],[1164,439,1172,434,1179,430]),ivory,1,3,'ivory');
  armour(pen,shell([1151,480,1159,472,1169,467],[1133,515,1139,511,1145,510]),'#bf9e8e',1,1,'ivory');

  const braces: [Point,Point,number][] = [
    [[1369,-12],[1337,74],4.6],[[1345,43],[1371,28],2.4], [[1344,33],[1340,42],2.4],
    [[1341,61],[1329,95],5.2],[[1355,69],[1327,86],3.2], [[1356,64],[1314,163],2.1],
    [[1327,88],[1294,166],3], [[1339,86],[1305,162],2.5], [[1327,89],[1337,86],1.4],
    [[1319,105],[1329,100],1.4], [[1314,117],[1326,115],1.4], [[1314,118],[1320,126],1.3],
    [[1320,125],[1310,131],1], [[1310,130],[1316,134],1], [[1300,147],[1309,142],1],
    [[1286,177],[1318,159],4.3], [[1285,170],[1295,155],1.35], [[1270,182],[1295,176],2.6],
    [[1270,186],[1290,189],1.6], [[1271,179],[1270,186],1.6], [[1288,186],[1234,293],3.4],
    [[1273,203],[1292,196],1.6], [[1257,234],[1268,230],1.9], [[1246,260],[1263,247],2.5],
    [[1269,249],[1233,316],1.7], [[1222,308],[1245,292],3.6], [[1221,311],[1229,299],2.7],
    [[1205,337],[1241,317],4.1], [[1205,338],[1183,389],3], [[1199,357],[1159,432],2.5],
    [[1182,376],[1170,401],2.4], [[1180,380],[1191,375],1.5], [[1170,400],[1184,396],2.1], [[1177,399],[1173,391],1.1], [[1163,411],[1173,409],1.7], [[1161,411],[1147,444],2.4], [[1141,453],[1176,429],5.4],
    [[1147,445],[1140,460],1.75], [[1147,453],[1161,455],2.3], [[1160,446],[1149,470],2.5]
  ];
  for (const [a,b,w] of braces) spar(pen,a,b,w);
  line('M1364 1 L1354 28 M1341 61 L1335 76 M1319 101 L1309 125 M1279 201 L1264 232 M1263 258 L1276 249 M1173 397 L1164 415 M1166 432 L1186 393 M1154 478 L1143 497',sun,1.9);
  line('M1287 180 L1294 154 M1303 175 L1310 163 1320 159 M1257 266 L1246 290 1249 289 M1210 364 L1201 375 M1171 427 L1176 412','#30263a',1.45);
  line('M1351 38 L1350 45 M1326 104 L1316 109 M1236 301 L1244 291 M1161 429 L1155 427','#b9a690',.86);
}

function tornDeck(pen: Pen) {
  const {line,fill,gradient} = pen;
  // 楼板缺损，天空从立柱之间透出。
  fill('M1074 598 L1096 559 1111 544 1129 516 1145 506 1134 546 1174 538 1224 514 1242 518 1232 536 1208 547 1189 555 1162 568 1144 589 1139 613 1110 606 1100 594 1086 595 1081 602Z',
    gradient([1110,538],[1171,594],'#171629','#211a31','#120f21'),outline,1.75);
  fill('M1180 558 L1190 548 1215 540 1228 548 1219 555 1216 580 1207 586 1190 579 1192 562Z','#2b2032',outline,1.6);
  fill('M1186 550 L1214 540 1229 548 1210 556Z M1193 577 L1201 574 1219 580 1207 585Z','#201829','#89352a',1.3);
  fill('M1197 560 L1209 557 1215 559 1214 577 1201 571Z','#302639');
  fill('M1200 549 L1211 546 1215 548 1207 552Z','#4286a5','#815050');
  line('M1187 552 L1196 560 1195 576 1206 581 M1215 558 L1215 576 M1217 566 L1223 563 M1208 551 L1212 548 1206 548','#b56140',1.05);
  const supports: [Point,Point,number][] = [
    [[1151,582],[1194,568],4.8],[[1179,559],[1190,568],1.5],[[1208,543],[1245,560],4.4],
    [[1215,568],[1267,554],4.8],[[1224,557],[1242,536],2.1],[[1233,562],[1237,533],2.3],
    [[1216,540],[1265,523],5.2],[[1245,544],[1261,517],2.1],[[1243,519],[1250,544],2.3],
    [[1234,535],[1266,545],3.6],[[1253,516],[1258,542],3.1],[[1244,547],[1268,534],2.4],
    [[1080,595],[1117,567],3],[[1086,583],[1112,596],3.7],[[1104,565],[1097,606],3.3],
    [[1118,567],[1104,600],4.4],[[1099,595],[1131,610],3.7],[[1129,561],[1112,601],5.5],
    [[1120,552],[1106,590],3.4],[[1128,568],[1128,604],3.8],[[1114,601],[1149,614],3.8],
    [[1155,568],[1139,618],5.3],[[1144,571],[1134,610],3.1], [[1163,562],[1165,585],2.7],
    [[1188,551],[1181,568],3.3],[[1170,579],[1170,589],1.5], [[1231,541],[1226,579],2.1]
  ];
  for (const [a,b,w] of supports) spar(pen,a,b,w,deep);
  line('M1150 586 L1165 581 1176 578 1190 571 M1191 570 Q1192 585 1198 582 M1218 577 L1233 574 1249 565 M1232 578 L1234 564 M1205 584 L1207 590 M1228 544 L1230 536',outline,1.3);
  line('M1092 584 L1103 587 M1118 600 L1116 607 M1128 610 L1140 613 1137 619 M1141 606 L1146 592 M1159 570 L1165 576 1172 570 M1177 567 L1199 575 M1204 585 L1215 582 1216 575 M1223 544 L1240 537 M1247 536 L1264 539','#ad3c2d',1);
  spar(pen,[1125,602],[1107,639],6.4,deep);
  line('M1122 605 L1107 634 1106 637','#ffcc9f',1.4);
  line('M1129 609 L1110 641 M1119 606 L1105 635 M1129 605 L1125 618',outline,1.4);
  line('M1127 606 L1110 639 1107 640','#ae4632',1.45);
  // 断裂甲板受光面和左端的长尖齿。
  spar(pen,[1103,564],[1224,515],9.6);
  spar(pen,[1111,560],[1133,510],4.3);
  spar(pen,[1119,564],[1150,551],3.1,deep);
  spar(pen,[1222,512],[1218,532],5);
  spar(pen,[1105,562],[1078,590],3.4);
  spar(pen,[1102,533],[1077,599],6.7);
  spar(pen,[1076,591],[1061,614],3.5);
  line('M1102 529 L1099 534 1102 536 M1098 539 L1081 585 M1074 592 L1062 612 M1094 557 L1090 567 M1134 548 L1158 540 M1185 526 L1219 513',sun,1.55);
  line('M1067 613 L1075 600 1081 603 1086 591 M1097 562 L1110 552 M1125 562 L1164 545 M1177 531 L1174 542 M1193 522 L1191 533 M1214 513 L1211 523',outline,1.45);
  line('M1105 551 L1095 580 1089 587 M1114 541 L1121 529 M1130 550 L1140 548 1139 553 1129 557Z M1169 536 L1168 544 M1188 532 L1208 524','#39313e',2);
  line('M1141 566 L1178 550 M1188 544 L1197 542 M1204 538 L1216 535 1225 540','#9a3d31',1.25);
}

function engineRoom(pen: Pen) {
  const {line,fill,clip,random,gradient} = pen;
  const end = 'M1262 492 L1319 479 1338 494 1383 521 1428 552 1438 561 1436 577 1425 579 1413 588 1399 585 1390 594 1378 594 1365 605 1358 618 1337 636 1320 659 1311 673 1305 675 1295 669 1286 667 1275 678 1264 680 1271 650 1255 651 1247 645 1231 645 1232 623 1255 618 1267 576 1265 554Z';
  fill(end,gradient([1282,545],[1377,581],'#161729','#211a2e','#101525'),outline,2);
  clip(end, () => {
    framework(pen,shell([1289,487,1336,519,1398,544],[1253,642,1314,649,1347,661]),5,4);
    for (let i = 0; i < 165; ++i) {
      const x = 1227 + random() * 199, y = 500 + random() * 175;
      const t = random();
      const color = random() > .73 ? '#fe714ca1' : '#893f3769';
      line([[x,y],[x + t * 7 - 3,y - t * 6]],color,random() * 1.7 + .4);
    }
    fill('M1281 496 L1420 516 1368 585 1287 612Z','#15142685');
  });
  // 中心活塞与剪断的基座。
  const crown = gradient([1256,530],[1298,529],'#1c1d30','#2b2134','#121527','#161728');
  fill('M1258 506 L1283 489 1303 495 1291 570 1293 615 1271 619 1268 557Z',crown,outline,1.23);
  line('M1264 508 L1273 597 M1269 502 L1276 610 1281 614 1287 584 1286 499 M1299 499 L1290 556 M1251 529 L1258 560 1267 566 M1254 610 L1269 570 M1314 527 L1291 535 M1290 550 L1310 547','#554049',1.6);
  line('M1272 504 L1277 587 1281 612 M1281 498 L1286 573 M1297 491 L1292 574 M1269 594 L1259 615 M1255 618 L1259 595',outline,3);
  line('M1262 493 L1269 513 M1276 577 L1278 615 1290 614 1286 580 M1290 561 L1283 602 M1298 505 L1303 513 1313 510 M1309 531 L1325 518 M1294 552 L1315 550 M1328 520 L1323 546','#a04433',1.4);
  line('M1259 493 L1266 505 M1270 548 L1273 562 M1285 572 L1290 592 M1290 599 L1291 612 1280 614 M1282 568 L1281 575 M1295 585 L1296 593','#cc9e86',1.1);
  const rods: [Point,Point,number][] = [
    [[1253,610],[1250,590],1.6],[[1256,594],[1263,560],3.4],[[1254,597],[1271,594],3.4],
    [[1261,603],[1265,617],3.1],[[1228,641],[1236,612],3.3],[[1233,627],[1270,614],4.8],
    [[1229,643],[1266,631],4.3],[[1260,637],[1271,626],4.6],[[1244,641],[1240,656],4.4],
    [[1268,648],[1257,688],4.2],[[1260,649],[1254,677],1.2],[[1255,651],[1248,681],1.4],
    [[1282,621],[1272,648],5.5],[[1285,630],[1278,665],5.5],[[1273,656],[1261,694],3.8],
    [[1250,681],[1271,675],6.2],[[1245,676],[1242,693],3.5],[[1251,679],[1245,711],6],
    [[1231,696],[1258,683],5.9],[[1232,695],[1226,708],4.9],[[1278,657],[1266,691],6.6],
    [[1295,655],[1283,674],2.8],[[1316,658],[1311,674],4.4]
  ];
  for (const [a,b,w] of rods) spar(pen,a,b,w,a[1] < 635 ? deep : oxide);
  fill('M1234 627 L1268 613 1271 626 1231 639Z','#33263a','#191225',1.23);
  fill('M1234 629 L1264 617 1266 621 1232 635Z','#17162a');
  fill('M1270 613 L1306 612 1301 624 1278 620Z','#522d35','#241628',1.2);
  line('M1225 619 L1237 620 M1233 633 L1275 617 M1246 620 L1245 630 M1258 617 L1255 630 M1285 678 L1289 652 M1266 647 L1259 679 M1266 675 L1251 680 1245 699 M1297 621 L1291 650 M1293 628 L1300 625','#181627',2.5);
  line('M1228 621 L1237 623 M1238 630 L1259 622 M1263 617 L1267 624 M1274 607 L1277 615 1299 614 1301 627 M1287 622 L1278 642 1280 649 1298 647 M1274 646 L1268 665 M1257 676 L1243 681 M1240 693 L1233 694 M1227 701 L1224 708','#c39d83',1.15);
  line('M1229 639 L1231 646 1243 647 M1239 652 L1242 643 M1254 648 L1269 651 M1264 669 L1251 678 M1271 676 L1266 690 M1252 688 L1246 711 M1231 699 L1227 708 M1282 650 L1298 649 1308 659 M1307 661 L1307 670 M1276 619 L1302 622','#b94630',1.87);
  line('M1229 649 L1227 633 M1236 613 L1233 625 M1254 642 L1253 650 M1275 619 L1295 618 M1253 674 L1252 682 M1246 671 L1241 690 M1234 696 L1229 693 M1251 696 L1249 707 M1274 695 L1279 681',outline,1.34);
}

function reflectedPlates(pen: Pen) {
  const {fill,line,random,gradient} = pen;
  const embers = gradient([1311,546],[1365,624],'#64243a','#95313c','#b13e41','#c84138');
  // 内折的残片映出海面暖光，中间露出狭长的深色空腔。
  fill('M1312 505 L1339 512 1371 527 1390 541 1425 549 1436 554 1430 575 1420 582 1405 578 1391 593 1375 596 1364 608 1351 621 1339 637 1326 664 1318 664 1309 659 1294 650 1300 643 1319 587 1327 556 1317 548Z',
    embers,outline,1.8);
  armour(pen,shell([1324,545,1340,550,1356,556],[1298,646,1314,652,1326,663]),embers,2,3,'red');
  fill('M1314 504 Q1398 512 1431 551 L1394 565 1377 572 1358 598 1344 611 1334 603 1354 547 1334 548 1324 535 1318 531Z','#181529','#291528',2);
  fill('M1348 594 L1362 562 1357 588Z M1327 513 L1345 520 1341 538 1326 530Z','#2b1d31');
  line('M1323 511 L1336 523 1360 531 1363 523 M1322 512 L1327 545 M1331 547 L1337 523 M1342 549 L1347 529 1338 527 M1350 550 L1357 534 M1400 535 L1391 553 1373 568 M1423 552 L1395 562 1380 565 M1417 556 L1401 557 1402 550 M1361 589 L1370 567 M1373 570 L1374 559','#823631',1.4);
  line('M1320 532 L1336 551 1322 589 M1338 555 L1317 612 1305 647 M1353 557 L1338 599 1342 604 M1367 563 L1354 590 M1378 572 L1367 594 1356 618 M1331 646 L1368 595 M1400 542 L1394 556 1377 566 M1397 582 L1416 564 1431 572 1438 568 M1414 556 L1429 565',outline,2.1);
  line('M1312 508 L1319 535 1327 546 M1328 553 L1316 593 1302 633 M1314 586 L1316 577 M1343 612 L1327 635 M1376 579 L1366 600 M1357 612 L1349 620 M1396 560 L1411 554 M1408 583 L1421 565','#ee6742',1.3);
  line('M1322 530 L1340 537 M1302 640 L1297 646 1314 650 M1313 652 L1322 659 M1303 620 L1317 626 1321 619 1341 641 M1334 644 L1334 650 M1326 639 L1320 654 M1328 584 L1339 552','#39162a',1.38);
  fill('M1374 587 L1385 570 1410 560 1417 560 1428 552 1438 559 1436 579 1429 577 1426 570 1412 582 1394 581 1376 596Z','#24182a','#41182c',1.3);
  const splinters: [Point,Point,number][] = [
    [[1372,594],[1381,575],2.1], [[1379,584],[1398,569],2.35],[[1390,571],[1423,559],3.4],
    [[1400,577],[1413,565],2.3], [[1394,586],[1428,574],3.2],[[1381,589],[1376,598],2.4],
    [[1419,576],[1409,601],3.6], [[1412,598],[1428,572],3.5],[[1431,564],[1429,579],3.6],
    [[1439,566],[1436,588],4.6], [[1425,572],[1441,554],1.7],[[1441,585],[1455,558],3.5]
  ];
  for (const [a,b,w] of splinters) spar(pen,a,b,w,oxide);
  line('M1416 578 L1407 601 M1384 590 L1393 589 1406 582 1417 584 M1402 569 L1398 571 1390 579 M1431 568 L1429 573 M1434 583 L1439 589',outline,1.7);
  line('M1372 590 L1385 572 1406 566 M1419 579 L1413 595 M1439 586 L1445 578 M1401 585 L1413 580','#f05b38',1.4);
  for (let i = 0; i < 76; ++i) {
    const x = 1350 + random() * 59, y = 522 + random() * 35;
    line([[x,y],[x + random() * 3,y + 2]],i % 2 ? '#af462c59' : '#140d2369',.4 + random() * 1.3);
  }
}

// 板材错层处露出背光的折边、加强筋和断续的反光。
function flanges(pen: Pen) {
  const {line,fill,random} = pen;
  const ledges: [Bow,Bow,boolean][] = [
    [[1335,129,1381,101,1445,82],[1330,136,1379,108,1442,90],false],
    [[1224,347,1285,303,1365,290],[1221,355,1287,310,1364,298],false],
    [[1167,458,1212,433,1261,419],[1164,467,1205,443,1264,427],true],
    [[1345,501,1411,512,1434,550],[1341,508,1407,519,1431,557],true],
    [[1435,298,1518,330,1535,425],[1434,303,1517,335,1536,432],true]
  ];
  for (const [from,to,warm] of ledges) {
    const f = shell(from,to);
    const trim = warm ? '#ab4132' : '#ad867c';
    fill(patch(f),'#161529d9');
    line(arc(f,0),warm ? '#ad4e39' : '#9d736c',.91);
    line(arc(f,1),outline,1.4);
    for (let i = 0; i < 20; ++i) {
      const u = i / 20;
      if (random() > .15) {
        line([f(u,0),f(u + (random() - .4) * .018,.88)],random() > .36 ? '#0f1121' : trim,1.36);
        line([f(u - .016,.4),f(u,.5)],random() > .5 ? trim : '#1b182c',.7);
      }
      line([f(u,.97),f(u + .04,.99)],i % 3 ? trim + 'b5' : '#352335',.52);
    }
  }
  fill('M1571 79 L1588 30 1597 56 1592 98Z','#3a2e4a',outline,1.3);
  line('M1575 72 L1580 62 M1579 75 L1585 54','#6b4f60',1.3);
  line('M1516 232 L1566 119 M1522 233 L1572 119 M1520 205 L1532 200 1523 195 1536 181 1530 174 1542 170 1536 160 1551 153 1543 146 M1492 166 L1483 161 M1508 87 L1494 98 M1571 7 L1567 24','#9658588a',1.24);
  line('M1557 118 L1549 134 1559 130 M1512 232 L1521 221 1524 212 M1528 180 L1532 183 M1497 145 L1494 149','#db8c708f',.92);
  line('M1350 278 L1364 273 1361 279 M1333 291 L1341 286 M1328 97 L1323 109 M1376 148 L1394 143 1392 149 M1371 174 L1366 189 1362 183 M1299 191 L1310 173 1331 163 M1240 372 L1252 366 1261 348','#201830bd',.86);
  line('M1375 283 L1380 278 1384 263 M1392 247 L1398 232 M1405 209 L1407 201 1403 203 M1510 220 L1511 227 M1552 65 L1562 36 M1351 394 L1354 384 M1361 405 L1370 409 M1426 285 L1429 281 M1405 291 L1422 295 M1415 298 L1411 312 M1418 305 L1421 308 M1379 397 L1380 390','#2c2234b5',1.3);
  line('M1370 282 L1371 278 M1375 265 L1387 237 M1425 277 L1433 271 M1398 289 L1403 286 M1384 314 L1391 298 M1352 402 L1359 404','#f7ec9fa3',1.15);
  line('M1458 512 L1469 494 1477 500 M1438 551 L1443 541 1453 524 1450 523 M1431 550 L1425 539 M1569 333 L1557 369 M1485 523 L1483 527 M1463 555 L1466 546','#2a1328',1.73);
}

function scarring(pen: Pen) {
  const {fill,line,random} = pen;
  function wear(a: Point, b: Point, count: number, span: number, c: string) {
    for (let i = 0; i < count; ++i) {
      const [x,y] = between(a,b,random());
      const half = span * (random() - .5), w = random() * 1.72, h = random() * 4.4;
      const d = x + half;
      const color = random() < .49 ? c : '#141224a3';
      fill([[d,y],[d + w,y - .7],[d + w - h * .46,y + h],[d - h * .5,y + h * .59]],color);
      if (i % 4 === 0) line([[d - 1,y - 1],[d + 1.7,y]],c,.7);
    }
  }
  wear([1351,33],[1303,157],67,8,'#ffe1b69c');
  wear([1311,167],[1285,216],41,11,'#2c2237b8');
  wear([1492,5],[1441,76],29,7,'#ffd6b697');
  wear([1447,85],[1545,85],46,5,'#e9dab984');
  wear([1574,0],[1482,218],76,10,'#d1d887aa');
  wear([1410,186],[1368,291],59,4,'#e8e08cb8');
  wear([1392,291],[1341,405],63,8,'#fff6b699');
  wear([1441,267],[1377,420],61,8,'#232231c0');
  wear([1315,138],[1369,119],31,11,'#f4c7a86b');
  wear([1360,166],[1385,158],21,4,'#fccba760');
  wear([1244,292],[1210,341],33,7,'#fdcea583');
  wear([1181,398],[1153,458],44,9,'#f6dcb992');
  wear([1303,323],[1259,425],54,11,'#d6967e90');
  wear([1329,367],[1317,438],32,12,'#f1cea99f');
  wear([1525,322],[1490,389],50,22,'#e9412e73');
  wear([1427,416],[1394,479],33,25,'#e5614350');
  wear([1416,531],[1446,575],54,15,'#cb3e30a3');
  wear([1369,534],[1310,646],91,19,'#f562406d');
  wear([1287,525],[1288,615],57,31,'#c25d4084');
  wear([1271,643],[1250,694],37,13,'#c95036b5');
  wear([1145,553],[1123,605],36,8,'#b3574282');
  wear([1210,540],[1207,579],33,17,'#f5654380');
}

function gangways(pen: Pen) {
  const {line,fill,random} = pen;
  // 最前方的三道断面受光最强。
  const beams: [Point,Point,number][] = [
    [[1287,370],[1357,352],4.1],
    [[1225,470],[1316,443],6.4],
    [[1231,493],[1321,472],7.5],
    [[1137,553],[1215,521],8.4],
    [[1216,524],[1225,470],6.7],
    [[1173,533],[1179,493],3.5]
  ];
  for (const [a,b,w] of beams) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx,dy);
    const p = (u: number,v: number): Point => [a[0] + dx * u + dy / d * v, a[1] + dy * u - dx / d * v];
    fill([p(.03,w * .3),p(1,w * .43),p(.98,-w * .41),p(.07,-w * .37)],'#be9e86');
    line([p(.01,w * .43),p(.98,w * .45)],'#ffe8cd',1.25);
    line([p(.08,-w * .43),p(.72,-w * .46),p(1,-w * .56)],'#2a2230',1.05);
    line([p(.13,w * .07),p(.88,w * .25)],'#3d2c3dbf',1.46);
    for (let i = 0; i < d * .43; ++i) {
      const t = random(), h = (random() - .5) * w, l = random() * 6 / d;
      const color = i % 2 ? '#2a2131c4' : '#fae0bbd6';
      fill([p(t,h),p(t + l,h + .48),p(t + l * .65,h + 1.2),p(t - .005,h + 1.8)],color);
    }
    for (let i = .05; i < .98; i += .12 + random() * .18) {
      line([p(i,w * .49),p(i + .007,-w * .6)],'#21192c',1.33);
      const u = i + .03;
      line([p(u,.55),p(u,-.73)],'#4c3944',2);
      line([p(u,.88),p(u + .01,.85)],sun,1.1);
    }
  }
  line('M1238 490 L1244 476 1248 483 1259 461 M1257 483 L1268 469 1283 479 1291 452 M1284 478 L1298 466 1308 473 M1215 476 L1213 506 M1163 535 L1164 521 1171 527 1176 505 M1185 532 L1187 511 1195 519 M1211 469 L1208 500','#c8ac9387',1.35);
  line('M1308 447 L1314 453 1328 456 1342 456 M1312 459 L1310 472 1315 476 1321 469 M1288 460 L1280 471 M1227 496 L1224 508 1234 497 M1256 463 L1264 453 1273 463 M1290 403 L1301 420 1299 436 M1291 427 L1287 417 1277 416 M1274 431 L1266 443 M1155 522 L1151 534 1145 530','#ebcbaa90',1.1);
  line('M1202 528 L1216 521 1225 469 1232 468 M1291 476 L1303 472 1313 471 M1276 483 L1288 480 M1248 464 L1253 465 1274 458 M1309 448 L1313 439 1315 436 M1180 501 L1172 532 M1173 539 L1155 546 M1342 357 L1355 353',sun,1.05);
  line('M1285 490 L1289 508 1295 510 1301 489 M1290 505 L1296 506 M1267 498 L1275 511 M1246 496 L1252 514 M1216 531 L1234 540 M1310 485 L1317 496 M1173 553 L1168 563 M1141 565 L1171 555','#74382f',1.42);
}

function brokenPipes(pen: Pen) {
  const {fill,line} = pen;
  // 参差的管口与尚未断裂的细管。
  fill('M1268 659 L1291 655 1315 669 1307 674 1297 670 1283 667 1274 678Z','#111526',outline,.96);
  fill('M1313 509 L1319 506 1318 525 1310 531Z M1390 584 L1413 576 1404 584 1399 584 1390 592Z','#2b1f34',outline);
  fill('M1295 584 L1303 581 1300 589Z M1226 554 L1233 552 1234 556Z M1206 548 L1212 548 1207 551Z','#528cb1','#2d3950',.77);
  line('M1101 634 L1107 622 1116 617 M1104 630 L1104 641 1110 636 1114 637 M1109 629 L1118 616 M1114 626 L1129 598 M1118 619 L1121 610 M1097 601 L1098 609 M1132 602 L1125 615 M1146 599 L1145 607 M1150 598 L1145 617 M1176 578 Q1180 592 1180 574 M1192 571 Q1191 586 1196 583 M1207 578 L1207 588 M1234 549 L1232 578 M1247 561 L1250 564 1252 595 M1264 588 L1264 610',outline,1.32);
  line('M1235 609 L1230 622 1225 632 M1227 639 L1219 639 M1224 647 L1230 644 M1232 646 L1236 645 M1244 638 L1240 659 M1256 645 L1250 681 1244 687 M1263 647 L1267 654 M1251 680 L1247 671 M1255 674 L1250 684 M1238 684 L1246 687 M1240 689 L1231 690 1225 703 M1238 699 L1243 692 M1224 708 L1227 711 M1243 713 L1248 710 1252 701 M1261 694 L1262 700 M1271 692 L1275 693 M1302 668 L1299 674 M1319 662 L1318 674',outline,1.53);
  line('M1406 597 L1411 597 M1402 593 L1411 589 M1438 575 L1444 568 1442 579 M1372 601 L1380 590 1391 587 M1363 612 L1358 636 M1360 621 L1365 612 M1312 652 L1325 661 1337 643 M1305 665 Q1299 658 1291 662 L1284 669 M1275 655 L1276 673 M1225 697 L1238 697 M1126 614 L1130 603',outline,1.46);
  line('M1101 633 L1105 636 M1095 543 L1101 534 M1123 528 L1124 517 M1139 556 L1124 560 1120 555 M1105 564 L1099 568 M1182 544 L1197 539 M1267 615 L1268 626 M1278 616 L1279 609 M1291 613 L1299 613 M1288 643 L1291 645 1296 644 M1239 693 L1235 695 M1251 680 L1254 684 M1293 589 L1298 586','#e0be9f',1.16);
  line('M1131 605 L1137 604 M1145 609 L1143 615 M1179 568 L1194 572 M1190 575 L1205 583 M1192 548 L1208 554 1219 551 M1222 531 L1238 536 1244 520 M1267 611 L1274 607 1280 614 M1298 635 L1299 622 M1288 648 L1296 648 M1317 511 L1312 520 M1303 586 L1298 587 M1402 566 L1395 565 1391 573 M1385 583 L1410 579 1408 586 M1421 581 L1427 572 M1324 662 L1329 655','#9a4137',1.2);
}
