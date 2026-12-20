import { clamp, mix, Point, Prop, ReaderMotion } from './reader-motion';
import { layoutPaper } from './reader-paper';

type Pen = CanvasRenderingContext2D;
type Pose = ReaderMotion['pose'];
const ink = '#201b18';
const white = '#fffefa';

function ellipse(c: Pen, x: number, y: number, rx: number, ry: number, color: string) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

function line(c: Pen, d: string, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(d));
}

function local(origin: Point, angle: number, x: number, y: number): Point {
  return {
    x: origin.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: origin.y + x * Math.sin(angle) + y * Math.cos(angle),
  };
}

// 保留原版画的刀纹。遮挡关系在运行时由各个关节决定，原画只用作纹理。
function cut(source: HTMLImageElement, x: number, y: number, w: number, h: number, outline: string,
             detail?: (pen: Pen) => void) {
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const pen = layer.getContext('2d')!;
  pen.translate(-x, -y);
  pen.clip(new Path2D(outline), 'evenodd');
  pen.drawImage(source, 0, 0);
  detail?.(pen);
  return (c: Pen) => c.drawImage(layer, x, y);
}

function engravings(image: HTMLImageElement) {
  const piece = cut.bind(null, image);
  return {
    landscape: piece(1180, 108, 510, 300, 'M1181 110H1680V406H1250L1180 372L1212 314L1181 277Z'),
    coat: piece(248, 356, 1000, 406, 'M266 652L329 532L401 423L552 362L635 455L968 531L1100 392L1202 487L968 567L418 438L477 618Q376 595 329 666Z'),
    head: piece(465, 15, 760, 505, 'M571 166L721 31L735 48Q870 -10 1017 38L1110 148L1160 199L1202 323L1150 390L1083 413L1040 432Q1011 534 896 502Q679 469 571 406L512 370L482 359L470 313L502 223Z',
      c => {
        // 镜架单独挂在鼻梁上，镜片后露出眼圈与眼白。
        const fur = (mask: Path2D, dx: number, dy: number) => {
          c.save();
          c.clip(mask);
          c.drawImage(image, dx, dy);
          c.restore();
        };
        fur(new Path2D('M649 293L667 282L804 369L828 371L834 393L776 393Z'), 0, -24);
        fur(new Path2D('M894 372Q945 327 997 365L995 391Q945 365 893 398Z'), 0, -32);
        fur(new Path2D('M1064 345L1077 340L1122 264L1139 271L1099 366L1061 376Z'), -21, 0);
        for (const [x, y, r] of [[856, 382, 62], [1028, 368, 57]]) {
          c.save();
          c.beginPath();
          c.ellipse(x, y, r, 54, -.13, 0, 2 * Math.PI);
          c.clip();
          c.drawImage(image, x - 31, y - 17, 62, 43, x - r, y - 63, r * 2, 122);
          c.restore();
        }
      }),
    nearEar: piece(530, 10, 232, 214, 'M594 199Q508 96 557 27Q628 -26 730 60L751 125L695 152L659 199Z'),
    farEar: piece(988, 0, 208, 201, 'M996 114L1042 12Q1183 -42 1185 71L1153 162L1112 190L1081 133Z'),
    cuff: piece(335, 610, 145, 220, 'M351 738L340 684Q378 625 457 618Q379 678 409 756L458 822Q372 816 351 738Z'),
    right: piece(396, 611, 193, 180, 'M407 707Q428 641 471 623Q548 621 575 652L577 661L568 667Q596 687 568 696Q578 712 553 721Q552 741 506 745L474 767L436 787Z'),
    finger: piece(444, 620, 138, 54, 'M454 644Q477 609 557 638L577 654L574 664Q511 672 454 644Z'),
    left: piece(1294, 606, 148, 150, 'M1435 672L1422 714Q1395 748 1356 739Q1321 735 1322 718L1327 715Q1298 709 1307 691L1315 686Q1289 673 1312 662L1320 657Q1298 650 1326 635L1364 618L1404 613Q1432 617 1435 672Z'),
    saucer: piece(103, 769, 297, 88, 'M114 797Q117 779 181 779L312 780Q381 778 388 800Q339 853 254 850Q132 844 114 797Z',
      c => {
        ellipse(c, 250, 796, 128, 18, white);
        ellipse(c, 250, 799, 105, 14, '#5d5246');
        ellipse(c, 250, 798, 99, 11, '#dedbd2');
        ellipse(c, 250, 798, 76, 9, white);
      }),
    cup: piece(103, 647, 248, 174, 'M162 678C130 655 79 704 135 746L182 775L214 812Q258 820 294 811L299 802Q343 764 341 672Q333 650 250 653Q159 654 162 678Z M159 702C137 654 93 725 171 750Z',
      c => {
        ellipse(c, 249, 681, 73, 7, '#322925');
        line(c, 'M189 680Q214 676 235 678M251 684L299 681', '#b5a590', 2.5);
      }),
  };
}

function jacket(c: Pen) {
  // 原画中被报纸遮住的领口与袖筒用交叉排线补足。
  const twill = document.createElement('canvas');
  twill.width = twill.height = 27;
  const pen = twill.getContext('2d')!;
  pen.fillStyle = '#271f1b';
  pen.fillRect(0, 0, 27, 27);
  for (let i = -3; i < 6; i++) {
    line(pen, `M${i * 9} 0l27 27`, '#f5eddbb0', 3.5);
    line(pen, `M${i * 9} 0l-27 27`, '#1d1715', 4.1);
  }
  return c.createPattern(twill, 'repeat')!;
}

function eye(c: Pen, p: Pose, side: number) {
  c.save();
  c.translate(side < 0 ? 832 : 1021, (side < 0 ? 344 : 332) + 10 * p.gazeY - 12 * p.lift);
  c.scale(side < 0 ? 1 : -.9, 1);
  const open = (1 - p.blink) * (1 - p.anger * .32);
  const top = (32 + 15 * p.lift) * open;
  const brow = p.anger * 24;
  ellipse(c, 0, 0, 52, 38, '#1b1715');
  c.save();
  c.beginPath();
  c.moveTo(-42, 0);
  c.quadraticCurveTo(-10, -top * 1.68, 42, brow * .48);
  c.quadraticCurveTo(5, 64 * open, -42, 0);
  c.clip();
  c.fillStyle = '#f9efdb';
  c.fill();
  const x = -side * (p.glance * 18 - 4 * p.lift), y = -2 + p.gazeY * 10;
  ellipse(c, x, y, 32, 35, '#382b21');
  ellipse(c, x, y, 25, 30, '#120f0d');
  ellipse(c, x + side * 8, y - 11, 10, 8, '#fff');
  ellipse(c, x - side * 10, y + 7, 3, 3, '#fff');
  c.restore();
  const d = `M-55 ${-16 - brow}Q-21 ${-top - 23 - brow} 48 ${-10 + brow}`;
  line(c, d, '#100e0c', 14 + p.anger * 6);
  line(c, `M-44 7Q-7 ${64 * open + 8} 32 ${10 + brow * .3}`, '#b3a998', 3);
  if (p.anger > .03) {
    c.globalAlpha = p.anger;
    line(c, `M-60 ${-28 - brow}Q-32 ${-top - 43 - brow} 50 ${-25 + brow}`, white, 10);
    line(c, `M-71 ${-41 - brow}Q-18 ${-top - 38 - brow} 54 ${-30 + brow}`, ink, 7);
  }
  c.restore();
}

function glasses(c: Pen, p: Pose) {
  c.save();
  c.translate(0, -37 * p.push + 5 * p.lift + 7 * p.flinch);
  const wire = new Path2D('M668 298L789 379L801 379M914 373Q946 346 977 369M1079 359L1088 355L1123 281');
  for (const [x, y, rx] of [[856, 381, 54], [1028, 368, 50]]) {
    wire.moveTo(x + rx, y);
    wire.ellipse(x, y, rx, 48, 0, 0, Math.PI * 2);
    ellipse(c, x, y, rx, 46, '#fff8e811');
    line(c, `M${x - 41} ${y + 4}q6 -29 32 -37`, '#ffffffae', 4.5);
  }
  c.strokeStyle = '#181411';
  c.lineWidth = 13;
  c.stroke(wire);
  c.strokeStyle = '#fffaf0';
  c.lineWidth = 6;
  c.stroke(wire);
  c.restore();
}

function face(c: Pen, art: ReturnType<typeof engravings>, p: Pose) {
  const center = {
    x: 830 + p.yaw * 48 - 36 * p.lift - p.pageX * .118,
    y: 330 + p.breath * 6 - 61 * p.lift + p.flinch * 83 + p.anger * 21,
  };
  const angle = p.tilt + .04 * p.yaw;
  c.save();
  c.translate(center.x, center.y);
  c.rotate(angle);
  c.translate(-830, -330);
  art.head(c);
  for (const side of [-1, 1]) {
    const x = side < 0 ? 680 : 1080;
    c.save();
    c.translate(x, 142);
    c.rotate(side * (.46 * p.anger + .19 * p.flinch + (side < 0 ? .17 : -.08) * p.twitch));
    c.translate(-x, -142);
    (side < 0 ? art.nearEar : art.farEar)(c);
    c.restore();
    eye(c, p, side);
  }
  glasses(c, p);
  for (let i = 0; i < 4; i++) {
    const y = 391 + i * 19 - p.anger * (3 - i) * 13;
    line(c, `M844 ${441 + i * 8}Q718 ${y - 17} 598 ${y}`, '#fffef0', 3.4);
    line(c, `M1025 ${441 + i * 6}Q1100 ${y - 30} ${1228 - 23 * i} ${y - 13}`, '#39322b', 2.3);
  }
  line(c, `M930 500Q952 ${518 - 16 * p.anger} 977 500`, ink, 6);
  c.restore();
  return {
    center,
    mouth: local(center, angle, 118, 174),
    rim: local(center, angle, 241, 49 - 37 * p.push + 5 * p.lift),
    bridge: local(center, angle, 100, 35 - 37 * p.push + 5 * p.lift),
  };
}

// 肘部留在桌上，袖筒延伸到腕口，腕关节可独立转向。
function sleeve(c: Pen, cloth: CanvasPattern, hand: Point, side: number, angle: number) {
  const wrist = local(hand, angle, side * 84, 17);
  const elbow = side === -1 ? { x: 369, y: 715 } : { x: 1325, y: 725 };
  const dx = wrist.x - elbow.x, dy = wrist.y - elbow.y;
  const length = Math.hypot(dx, dy);
  c.save();
  c.translate(elbow.x, elbow.y);
  c.rotate(Math.atan2(dy, dx));
  c.fillStyle = cloth;
  const arm = new Path2D(`M0 -102Q${length * .44} -107 ${length} -77L${length} 80Q${length * .4} 119 0 102A102 102 0 0 1 0 -102`);
  c.fill(arm);
  c.strokeStyle = ink;
  c.lineWidth = 5;
  c.stroke(arm);
  c.clip(arm);
  for (let i = 0; i < 6; i++) {
    const y = 33 + i * 11;
    line(c, `M-99 ${y}Q${.68 * length} ${y + 14} ${length + 40} ${y - 27}`, '#18121092', 6);
  }
  for (let i = 0; i < 4; i++) {
    const x = (.22 + i * .17) * length;
    const crease = `M${x + 47} -110Q${x - 78} -11 ${x + 9} ${72 - (i % 2) * 51}`;
    line(c, crease, '#170e099e', 15);
    line(c, crease, '#efdfc377', 5);
  }
  line(c, `M-88 -52Q-9 -111 ${length + 65} -61`, '#fff6e5bf', 6);
  c.restore();
}

function hand(c: Pen, art: ReturnType<typeof engravings>, at: Point, side: number, angle: number) {
  c.save();
  c.translate(at.x, at.y);
  c.rotate(angle);
  c.save();
  c.scale(-side, 1);
  ellipse(c, -73, 20, 67, 87, '#251e1a');
  c.translate(-495, -692);
  art.cuff(c);
  c.restore();
  if (side < 0) {
    c.translate(-496, -683);
    art.right(c);
  } else {
    c.translate(-1365, -674);
    art.left(c);
  }
  c.restore();
}

// 细长的烟线从烟头出发，杯中水汽则比较宽，尾部随空气扩散。
function vapour(c: Pen, at: Point, time: number, steam: boolean, previous: Point) {
  const count = steam ? 5 : 3;
  const tall = steam ? 296 : 206;
  c.save();
  const fade = c.createLinearGradient(0, at.y, 0, at.y - tall);
  fade.addColorStop(0, steam ? '#69594633' : '#6d5f5244');
  fade.addColorStop(.4, steam ? '#52453595' : '#43393177');
  fade.addColorStop(1, '#635a5100');
  c.strokeStyle = fade;
  for (let i = 0; i < count; i++) {
    c.beginPath();
    for (let n = 0; n <= 32; n++) {
      const k = n / 32;
      const offset = Math.sin(k * 10.3 - time * 2.8 + .17 * i) * (steam ? 46 : 26) +
        Math.cos(k * 15 - time * 2.16) * 15;
      const driftX = clamp(previous.x - at.x, -175, 175);
      const driftY = clamp(previous.y - at.y, -91, 63);
      const width = 4 + k * 7 + 3.5 * Math.sin(k * 9 - time * 1.71);
      c.lineTo(at.x + k * driftX + offset * Math.sqrt(k) + (i - count / 2) * width, at.y - k * (tall - driftY));
    }
    c.lineWidth = i === 0 ? (steam ? 9 : 6) : 3;
    c.stroke();
  }
  c.restore();
}

function cigarette(c: Pen, hand: Point, p: Pose) {
  const end = local(hand, -.1 - .18 * p.puff + .3 * p.grip, 61 + 49 * p.puff, -7 + 6 * p.puff);
  const angle = .88 - .99 * p.puff - .22 * p.grip;
  const length = 202;
  c.save();
  c.translate(end.x, end.y);
  c.rotate(angle);
  c.scale(1, .82);
  c.fillStyle = white;
  c.strokeStyle = ink;
  c.lineWidth = 5;
  c.fillRect(-length, -11, length, 22);
  c.strokeRect(-length, -11, length, 22);
  c.fillStyle = '#b58b5d';
  c.fillRect(-46, -9, 45, 18);
  c.fillStyle = '#33291b40';
  c.fillRect(-length, 3, length, 7);
  for (let i = 0; i < 6; i++) line(c, `M${-length + 4 * i} -9l2 19`, '#635754', 3);
  ellipse(c, -length - 2, 0, 9 + p.coal * 4, 12, p.coal > .4 ? '#ff4c17' : '#c54528');
  ellipse(c, -length - 4, -2, 4, 6 + 3 * p.coal, '#ffbd60');
  c.restore();
  const tip = local(end, angle, -length, 0);
  return { tip, shaft: local(end, angle, -144, 0) };
}

function exhale(c: Pen, mouth: Point, t: number) {
  if (!t || t >= 1) return;
  c.save();
  c.translate(mouth.x, mouth.y);
  for (let n = 0; n < 8; n++) {
    c.beginPath();
    for (let j = 0; j <= 44; j++) {
      const u = j / 44;
      const k = Math.max(0, t - .48 + u * .48);
      c.lineTo(-765 * k - k * 50 * Math.sin(k * 19 + n * .35),
        -480 * k * k + 51 * Math.sin(k * 11 + n * .29) * Math.sqrt(k) + k * (n - 4) * 26);
    }
    c.globalAlpha = Math.sin(Math.PI * t);
    c.strokeStyle = n % 2 ? '#fffcf6ab' : '#83766675';
    c.lineWidth = 4 + t * (n % 2 ? 18 : 8);
    c.stroke();
  }
  c.restore();
}

function table(c: Pen) {
  c.beginPath();
  for (let i = 0; i < 14; i++) {
    const y = 799 + i * 4;
    c.moveTo(86 + 7 * i + 31 * Math.sin(i * 13), y);
    c.lineTo(1458 - i * 6 + Math.sin(i) * 17, y);
  }
  c.strokeStyle = '#45382b99';
  c.lineWidth = 2.5;
  c.stroke();
}

// 上下给耳尖和报角留出运动余量。命中区域随手、头和纸张一起走。
export const stage = { x: -80, y: -149, width: 1934, height: 1154 };

export class ReaderEngraving {
  private lastTime = 0;
  private steam?: Point;
  private smoke?: Point;
  private readonly art;
  private readonly cloth;
  private hit?: (at: Point) => Prop | undefined;

  constructor(private readonly c: Pen, source: HTMLImageElement) {
    this.art = engravings(source);
    this.cloth = jacket(c);
  }

  target(at: Point) { return this.hit?.(at); }

  draw(motion: ReaderMotion) {
    const { c, art, cloth } = this;
    const { pose: p, time } = motion;
    const scale = c.canvas.width / stage.width;
    c.setTransform(scale, 0, 0, scale, -stage.x * scale, -stage.y * scale);
    c.clearRect(stage.x, stage.y, stage.width, stage.height + 2);
    c.lineCap = c.lineJoin = 'round';
    art.landscape(c);
    table(c);
    c.fillStyle = cloth;
    const torso = new Path2D('M302 743Q354 394 643 365L1050 374Q1316 441 1349 812L407 816Z');
    c.fill(torso);
    c.strokeStyle = ink;
    c.lineWidth = 4;
    c.stroke(torso);
    art.coat(c);
    line(c, 'M565 409Q805 513 921 685L1094 411', ink, 51);
    line(c, 'M567 417Q780 542 925 697L1098 417', '#f4ede3', 7);
    const head = face(c, art, p);
    const paper = layoutPaper(motion);
    const tea = {
      x: mix(250 + p.teaX, head.mouth.x - 57, p.sip),
      y: mix(732 + p.teaY, head.mouth.y + 55, p.sip) - 56 * Math.sin(Math.PI * p.sip),
    };
    const right = {
      x: mix(mix(paper.right.x, tea.x - 112, p.grip), head.mouth.x - 106, p.puff),
      y: mix(mix(paper.right.y, tea.y + 11, p.grip) - 104 * Math.sin(Math.PI * p.grip),
        head.mouth.y + 31, p.puff) - 50 * Math.sin(Math.PI * p.puff),
    };
    const left = {
      x: mix(paper.left.x, head.rim.x + 61, p.reach) + 80 * Math.sin(Math.PI * p.reach),
      y: mix(paper.left.y, head.rim.y + 38, p.reach) - 69 * Math.sin(Math.PI * p.reach),
    };
    const ra = -.1 + p.pageX * .0007 - .18 * p.puff + .3 * p.grip - p.tip * .32;
    const la = .14 + p.reach * .31 + p.turnHand * .39;
    const extended = p.turnHand + p.reach;
    sleeve(c, cloth, left, 1, la);
    sleeve(c, cloth, right, -1, ra);
    paper.paint(c);
    if (extended > 0 || p.grip + p.puff > 0) {
      // 袖子原本在报纸后面，手伸出时绕过报纸边缘。
      c.save();
      if (extended > 0) {
        c.globalAlpha = clamp(extended * 2.4);
        sleeve(c, cloth, left, 1, la);
      }
      if (p.grip + p.puff > 0) {
        c.globalAlpha = clamp((p.grip + p.puff) * 2.4);
        sleeve(c, cloth, right, -1, ra);
      }
      c.restore();
    }
    hand(c, art, left, 1, la);
    art.saucer(c);
    hand(c, art, right, -1, ra);
    const {tip, shaft} = cigarette(c, right, p);
    c.save();
    c.translate(right.x, right.y);
    c.rotate(ra);
    c.translate(-496, -683);
    art.finger(c);
    c.restore();
    const angle = .29 * p.tip;
    c.save();
    c.translate(tea.x, tea.y);
    c.rotate(angle);
    c.translate(-250, -732);
    art.cup(c);
    c.restore();
    // 热气离开杯口后会滞留，拖走杯子或移动烟头时烟尾慢半拍。
    const lag = 1 - Math.exp(-5 * (time - this.lastTime));
    const trail = (at: Point, last = at) => ({ x: mix(last.x, at.x, lag), y: mix(last.y, at.y, lag) });
    const water = local(tea, angle, 0, -53);
    this.steam = trail(water, this.steam);
    this.smoke = trail(tip, this.smoke);
    this.lastTime = time;
    vapour(c, water, time, true, this.steam);
    vapour(c, tip, time + 1.7, false, this.smoke);
    exhale(c, head.mouth, p.exhale);

    this.hit = at => {
      const on = (pos: Point, rx: number, ry: number) =>
        ((pos.x - at.x) / rx) ** 2 + ((pos.y - at.y) / ry) ** 2 <= 1;
      if (on(tea, 162, 122)) return 'tea';
      if (on(shaft, 90, 96)) return 'cigarette';
      if (at.x > paper.edge.x - 30 && at.x < paper.end.x + 30 &&
          at.y > paper.spine.y - Math.abs(at.x - paper.spine.x) * .24 - 13 && at.y < 916 + p.pageY) return 'paper';
      if (on(head.bridge, 153, 55)) return 'glasses';
      if (on({ x: head.center.x, y: head.center.y - 77 }, 354, 267)) return 'head';
      return undefined;
    };
  }
}
