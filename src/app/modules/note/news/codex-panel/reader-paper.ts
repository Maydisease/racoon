import { mix, Point, ReaderMotion } from './reader-motion';

type Page = (across: number, down: number) => Point;
type Pen = CanvasRenderingContext2D;

// 从书脊沿纸宽取样。翻页时先挑起右上角，纸腹受弯，底角稍晚才跟过来。
function surface(motion: ReaderMotion, turn: number): Page {
  const p = motion.pose;
  const side = Math.cos(Math.PI * turn);
  const depth = Math.sin(Math.PI * turn);
  const height = 1 - .48 * p.lower;
  const curl = 197 * depth;
  const x = 969 + p.pageX - 42 * p.lower;
  const y = 568 + p.pageY + 160 * p.lower + 5 * p.breath - 17 * p.turnHand;
  return (u, v) => {
    const spread = mix(540, 443, v);
    const bow = u * (1 - u);
    return {
      x: x - 62 * v + u * (side * spread - 14 - v * 4 + curl * (.68 * v - .29)) + bow * curl,
      y: y + v * 302 * height - (120 + side * 14 - 96 * v) * u * height +
        u * (p.pageX * .14 * side - p.turnHand * side * 26) -
        curl * (u * (.87 - 1.1 * v) + .38 * bow) - bow * (32 + side * 26),
    };
  };
}

function rule(c: Pen, face: Page, u: number, end: number, v: number) {
  const a = face(u, v), b = face(end, v), mid = face((u + end) / 2, v);
  c.moveTo(a.x, a.y);
  c.quadraticCurveTo(2 * mid.x - (a.x + b.x) / 2, 2 * mid.y - (a.y + b.y) / 2, b.x, b.y);
}

function print(c: Pen, face: Page, edition: number, curling = false) {
  const edge = face(1, 0), bottom = face(1, 1), spine = face(0, 0);
  const span = edge.x - spine.x;
  c.save();
  c.beginPath();
  rule(c, face, 0, 1, 0);
  c.lineTo(bottom.x, bottom.y);
  const mid = face(.5, 1), end = face(0, 1);
  c.quadraticCurveTo(2 * mid.x - (end.x + bottom.x) / 2, 2 * mid.y - (end.y + bottom.y) / 2, end.x, end.y);
  c.closePath();
  c.fillStyle = '#fff';
  c.fill();
  const shade = c.createLinearGradient(spine.x, spine.y, edge.x, spine.y);
  shade.addColorStop(0, '#342a2042');
  shade.addColorStop(.07, '#392e2304');
  shade.addColorStop(.64, curling ? '#40342528' : '#392e2300');
  shade.addColorStop(1, curling ? '#fff' : '#4537280c');
  c.fillStyle = shade;
  c.fill();
  c.clip();

  // 双线报眉，短铅字和分栏线都沿曲面走，翻过来时可以看到另一面。
  c.strokeStyle = '#241e18';
  c.beginPath();
  for (let i = 0; i < 6; i++) rule(c, face, .045, .974, .036 + i * .017);
  c.setLineDash([9, 3, 21, 3, 4, 2, 15, 6]);
  c.lineWidth = 1.7;
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  rule(c, face, .046, .865, .18);
  c.lineWidth = 6;
  c.stroke();

  c.beginPath();
  const columns = edition % 3 === 1 ? 3 : 2;
  for (let col = 0; col < columns; col++) {
    const l = .05 + .833 * col / columns;
    const r = l + .833 / columns - .039;
    if (col) {
      const top = face(l - .02, .223), foot = face(l - .02, .958);
      c.moveTo(top.x, top.y);
      c.lineTo(foot.x, foot.y);
    }
    for (let row = 0; row < 21; row++) {
      const v = .24 + row * .035 + Math.sin(row * 14 + col) * .0015;
      if ((row + col + edition) % 12 === 8) continue;
      const cut = (row + col + edition) % 12 === 7 ? .09 : 0;
      rule(c, face, l + (row % 10 === 9 ? .018 : 0), r - cut, v);
    }
  }
  c.setLineDash([23, .9, 8, 1, 37, 1, 29, .6]);
  c.lineWidth = columns === 2 ? 3.4 : 2.9;
  c.stroke();
  c.restore();
  c.beginPath();
  rule(c, face, 0, 1, 0);
  c.lineTo(bottom.x, bottom.y);
  c.strokeStyle = '#211d18';
  c.lineWidth = curling ? 5 : 4;
  c.stroke();
  if (!curling) {
    c.beginPath();
    rule(c, face, .1, .984, -.041);
    c.lineTo(edge.x - Math.sign(span) * 16, edge.y + 1);
    c.fillStyle = '#fffcf8';
    c.fill();
    c.lineWidth = 2.5;
    c.stroke();
  }
}

export function layoutPaper(motion: ReaderMotion) {
  const p = motion.pose;
  const left = surface(motion, 1), right = surface(motion, 0);
  const advancing = p.turn > 0 && p.turn < 1;
  const leaf = advancing ? surface(motion, p.turn) : right;
  const spine = left(0, 0), bottom = left(0, 1);
  const paint = (c: Pen) => {
    print(c, left, motion.page);
    print(c, right, motion.page + (advancing ? 3 : 2));
    if (advancing) {
      const edge = leaf(1, 0), foot = leaf(1, 1);
      c.save();
      c.beginPath();
      c.moveTo(edge.x, edge.y);
      c.lineTo(foot.x, foot.y);
      c.lineWidth = 32 * Math.sin(Math.PI * p.turn);
      c.lineCap = 'butt';
      c.strokeStyle = '#251e1714';
      c.stroke();
      c.restore();
      print(c, leaf, motion.page + (p.turn < .5 ? 2 : 1), true);
    }
    c.beginPath();
    c.moveTo(spine.x, spine.y + 14);
    c.lineTo(bottom.x, bottom.y);
    c.strokeStyle = '#31281d';
    c.lineWidth = 3.5;
    c.stroke();
  };
  // 翻到脊线后手指松开，纸张靠惯性落下。
  const grip = surface(motion, Math.min(.53, p.turn))(.91, .51 - .2 * p.turnHand);
  const rest = right(.91, .53 - .22 * p.lower);
  return {
    paint, right: left(.91, .55 - .24 * p.lower),
    left: { x: mix(rest.x, grip.x, p.turnHand), y: mix(rest.y, grip.y, p.turnHand) },
    spine, edge: left(1, 0), end: right(1, 0),
  };
}
