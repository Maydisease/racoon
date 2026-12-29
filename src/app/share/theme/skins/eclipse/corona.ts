import {Brush, randomStream} from '../../scenery/paint';

const PI2 = Math.PI * 2;
const radius = 117.8;

function halo(ctx: Brush, stops: [number, string][]): CanvasGradient {
  const end = stops[stops.length - 1][0];
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, end);
  for (const [r, col] of stops) g.addColorStop(r / end, col);
  return g;
}

// Bundles of plasma share an axis but peel apart as they cool. Wind shears
// each bundle sideways at the equator. Change direction between successive
// rows so the corona reads as tangled magnetic loops, never a sunburst icon.
function streamers(ctx: Brush) {
  const random = randomStream(843195);
  const hot = halo(ctx, [
    [112, '#ff571000'], [118, '#ff813fd1'], [124,'#ff5429a9'], [137,'#ff432382'],
    [160, '#ff371968'], [187, '#ff301838'], [235, '#ff401724'], [300, '#ff652200'],
  ]);
  const white = halo(ctx, [
    [112, '#ffa66100'], [118, '#ffcb7cf5'], [128, '#ff7548cb'], [153, '#ff542990'],
    [190, '#ff461d89'], [233, '#ff341452'], [310, '#ff642300'],
  ]);
  const flare = halo(ctx, [
    [110,'#fa371200'], [120,'#ff741faf'], [140,'#e2261380'], [160,'#f3210845'], [205,'#ff380e00'],
  ]);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  const jets = 100;
  for (let j = 0; j < jets; j++) {
    const phi = (j + random()) * PI2 / jets;
    const equator = Math.cos(phi) ** 2;
    const belt = .5 + .5 * Math.sin(7 * phi - 1.4);
    const len = 6 + (29 + 33 * belt + 118 * equator) * (.33 + .67 * random());
    const bend = (random() - .5) * 41;
    const wave = 2 + 6 * random();
    const phase = random() * PI2;
    const spin = 1.7 + random() * 3;
    const body = 6 + Math.floor(random() * (9 + 10 * belt));
    for (let k = 0; k < body; k++) {
      const a = phi + (random() - .5) * .115;
      const sn = Math.sin(a), cs = Math.cos(a);
      const long = k === 0;
      const distance = len * (long ? 1 : .055 + random() ** 1.7 * 1.1);
      const n = 8 + Math.round(distance / 2.6);
      const w = (random() - .5) * 29;
      const root = 115 + random() * 4;
      const twist = 7 + 9 * random(), delta = PI2 * random();
      ctx.beginPath();
      for (let s = 0; s <= n; s++) {
        const f = s / n;
        const h = distance * f;
        const p = h / len;
        const d = root + h;
        const offset = (bend * p + w * p * p)
          + wave * Math.sin(spin * p + phase) * Math.min(1, p * 4)
          + Math.sin(twist * f + delta) * (.45 + 1.1 * f)
          + .48 * Math.sin(f * 32 + delta) + .65 * (random() - .5);
        ctx.lineTo(cs * d - sn * offset, sn * d + cs * offset);
      }
      const alpha = (.14 + random() * .51) * (.72 + .48 * belt);
      if (k < 3) {
        ctx.globalAlpha = alpha * .12;
        ctx.lineWidth = 1.5 + random() * 3.7;
        ctx.strokeStyle = flare;
        ctx.stroke();
      }
      ctx.strokeStyle = long || random() < .14 ? white : hot;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = (long ? .52 : .22) + .82 * random();
      ctx.stroke();
    }
  }
  // A few long prominences return to the photosphere.
  for (let i = 0; i < 86; i++) {
    const phi = PI2 * random();
    const height = 2 + 40 * random() ** 2;
    const span = .01 + random() * .15;
    const skew = (random() - .5) * 37;
    ctx.beginPath();
    for (let j = 0; j <= 18; j++) {
      const f = Math.PI * j / 18;
      const r = 116 + Math.sin(f) * height + random() * 1.1;
      const a = phi + span * Math.cos(f) + skew / r * Math.sin(f) + random() * .006;
      ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    ctx.lineWidth = .4 + .64 * random();
    ctx.globalAlpha = .13 + .31 * random();
    ctx.strokeStyle = hot;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// Especially hot threads are rooted in small groups. Each fork follows
// its parent for a while before the two spring apart in the solar wind.
// The wide faint stroke gives the hairline a red edge on a dark cloud.
function filaments(ctx: Brush) {
  const random = randomStream(653342);
  const hot = halo(ctx, [
    [114, '#ffcda600'], [126, '#ffa36756'], [143, '#ff794792'], [179, '#ff683dbd'],
    [213, '#fa49278d'], [266, '#fd43283d'], [300, '#ec451600'],
  ]);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = hot;
  for (let i = 0; i < 81; i++) {
    const a = (i + random()) * PI2 / 81;
    const belt = Math.cos(a) ** 2;
    const length = 26 + (80 + 95 * belt) * random() ** 1.46;
    const curvature = (random() - .5) * .8;
    const phase = random() * PI2;
    const energy = .46 + .54 * random();
    const n = Math.ceil(length / 2.5);
    const bristles = 2 + Math.floor(random() * 4);
    ctx.save();
    ctx.rotate(a);
    for (let j = 0; j < bristles; j++) {
      const root = (random() - .5) * 6;
      const fork = .09 + .43 * random();
      const drift = (random() - .5) * .74;
      const steps = j ? Math.ceil(n * (.27 + .73 * random())) : n;
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const f = k / n;
        const d = f * length;
        const lift = Math.min(1, f * 5);
        const bend = curvature * d * (.36 + f) + lift *
          (4.1 * Math.sin(f * 7 + phase) + 1.2 * Math.cos(f * 23 + 3 * phase));
        const split = Math.max(0, f - fork) * drift * length;
        ctx.lineTo(115.7 + d, root + bend + split + (random() - .5) * (1.2 + 1.4 * f));
      }
      ctx.globalAlpha = energy * (j ? .06 : .11);
      ctx.lineWidth = j ? 2.3 : 4.2;
      ctx.stroke();
      ctx.lineWidth = .38 + .69 * random();
      ctx.globalAlpha = energy * (j ? .48 : .86);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function paintCorona(ctx: Brush) {
  ctx.save();
  ctx.translate(366.8, 208.5);
  ctx.fillStyle = halo(ctx, [
    [0, '#ff691a'], [117,'#ffc17b'], [120,'#f4532c'], [122,'#e03c1a'], [126,'#c5290ef5'],
    [132,'#a01509e8'], [142,'#7b0e05bb'], [158,'#680b0787'], [179,'#6f0e0861'],
    [213,'#980e0a33'], [275,'#880e0600'],
  ]);
  ctx.fillRect(-280, -280, 560, 560);
  streamers(ctx);
  filaments(ctx);

  // Occultation. Very thin incandescent rim and a weak red reflection on
  // the inside edge. Deliberately no full-frame tint or lens flare.
  ctx.fillStyle = halo(ctx, [
    [0,'#100806'], [51,'#110907'], [86,'#150b09'], [103,'#1e0d0b'], [109,'#31110d'],
    [112,'#50170e'], [114,'#832615'], [115,'#ca401c'], [116,'#ff9060'], [117,'#ffe1ad'],
    [radius,'#fff6d7'], [119.2,'#ffd4afbb'], [120.6,'#ffa37961'], [124,'#ff521a00'],
  ]);
  ctx.fillRect(-126, -126, 252, 252);
  ctx.lineWidth = .85;
  ctx.strokeStyle = '#fff9d4ab';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, PI2);
  ctx.stroke();
  const random = randomStream(3764);
  for (const a of [-2.92, -2.34, -1.92, -.37, .056, .28, .88, 1.32, 2.08, 2.49]) {
    ctx.save();
    ctx.rotate(a);
    for (let i = 0; i < 7; i++) {
      const h = random() * 12, y = (random() - .5) * 8;
      ctx.lineWidth = .28 + .63 * random();
      ctx.beginPath();
      ctx.moveTo(126, y * 1.4);
      ctx.bezierCurveTo(120, y, 114, y * .2, 117 - h, y * -1.7);
      ctx.strokeStyle = 'rgba(255,147,83,' + (.18 + random() * .48) + ')';
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}
