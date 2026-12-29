import {Brush, HEIGHT, randomStream, WIDTH} from '../../scenery/paint';

const horizon = 740;
function wash(ctx: Brush, stops: [number, string][]) {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  for (const [y, color] of stops) gradient.addColorStop(y / HEIGHT, color);
  return gradient;
}

export function paintHeavens(ctx: Brush) {
  ctx.fillStyle = wash(ctx, [
    [0, '#0d4faa'], [80, '#0c50ad'], [190, '#1057b3'], [300, '#1360b9'],
    [420, '#1c73c3'], [510, '#2987c9'], [588, '#3b9dca'], [625, '#4ba6cd'],
    [686, '#74aed5'], [739, '#86afdc'], [HEIGHT, '#aaa3be'],
  ]);
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const low = ctx.createRadialGradient(941, 722, 12, 955, 690, 376);
  low.addColorStop(0, '#70ecf422');
  low.addColorStop(1, '#42e5ff00');
  ctx.fillStyle = low;
  ctx.fillRect(0, 0, WIDTH, horizon);

  // Distant vapour trail, tapering towards the sun. The cloud plate hides
  // its origin and the foremost part of the far ring.
  const rand = randomStream(1728);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ebfcff';
  let last = 0;
  const trail = (u: number) => [
    391 + 717 * u, 198 - 275 * u + 120 * u * u + 1.25 * Math.sin(5 * u),
  ] as const;
  while (last < .997) {
    ctx.beginPath();
    ctx.moveTo(...trail(last));
    const next = Math.min(.998, last + .001 + rand() * .012);
    ctx.lineTo(...trail(next));
    ctx.lineWidth = 1.28 - .67 * last + rand() * .29;
    ctx.globalAlpha = .36 + .58 * rand();
    ctx.stroke();
    last = next + (rand() > .7 ? rand() * .0017 : 0);
  }
  ctx.globalAlpha = 1;
}

function skyline(ctx: Brush) {
  const rand = randomStream(6110);
  // Three horizons. The lower buildings disappear into marine haze. The
  // visible floors on the towers are deliberately uneven, like missing panes.
  function cluster(start: number, end: number, max: number, depth: number) {
    const faces = ['#7398c8', '#587db4', '#33518d', '#243f79'];
    const sides = ['#a2a9c8', '#8299c6', '#7689b0', '#5872a6'];
    const caps = ['#7790c1','#5874a7','#3e4e78','#1e325f'];
    let x = start;
    while (x < end) {
      const focal = Math.sin((x - start) / (end - start) * Math.PI);
      const height = (2.6 + (max - 2.6) * rand() ** 1.85) * (.28 + .72 * focal);
      const w = .87 + rand() * (1.28 + max * .15);
      const y = horizon - height;
      ctx.fillStyle = faces[depth];
      ctx.fillRect(x, y, w, height + 1);
      if (w > 2.1) {
        ctx.fillStyle = sides[depth];
        ctx.fillRect(x + w * .78, y, w * .31, height);
        ctx.fillStyle = caps[depth];
        if (rand() < .45) ctx.fillRect(x + w * .09, y - height * .09, w * .47, height * .11);
        if (height > 9 && rand() < .35) ctx.fillRect(x + w * .22, y - 1 - 4 * rand(), .43, 6);
      }
      if (depth > 0 && height > 5) {
        ctx.fillStyle = '#adc3dc70';
        for (let dy = y + 1.3; dy < horizon; dy += 2.2) {
          if (rand() > .54) ctx.fillRect(x + .71, dy, rand() * w * .5, .83);
        }
      }
      x += w * (.72 + rand() * .87);
    }
  }
  cluster(45, 1460, 7.4, 0);
  cluster(313, 541, 13, 1);
  cluster(430, 998, 21, 1);
  cluster(555, 819, 29, 2);
  cluster(899, 1178, 12, 1);
  cluster(1380, 1615, 12, 1);
  const towers: number[][] = [
    [384,5,10],[406,3,9],[415,6,14],[479,4,10],[501,7,19],[523,3,13],
    [566,6,9],[583,11,12],[607,8,14],[623,10,30],[636,8,32],[645,6,20],
    [660,24,29],[684,12,16],[693,8,19],[703,10,31],[716,5,21],
    [725,10,46],[734,15,49],[751,4,23],[778,5,23],[783,7,26],
    [798,4,10],[842,5,26],[851,6,17],[867,6,11],[901,3,9],[925,3,10],
    [1031,6,12],[1039,10,20],[1047,5,15],[1074,4,12],[1425,10,11],[1498,5,18],[1511,3,10],
  ];
  for (const [x, w, h] of towers) {
    const y = horizon - h;
    ctx.fillStyle = h > 27 ? '#1f376b' : '#3a588f';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#677bad';
    ctx.fillRect(x, y, w * .21, h);
    ctx.fillStyle = '#1b2f5f';
    if (h > 13) {
      ctx.fillRect(x + .43 * w, y - 1.74, w * .37, 1.99);
      if (rand() < .7) ctx.fillRect(x + w * .5, y - .15 * h, .6, .15 * h);
      ctx.fillStyle = '#91a6cdaa';
      ctx.fillRect(x + w * .3, y + 1, .7, h);
      ctx.fillRect(x + w * .9, y, .85, h);
    }
    for (let r = y + 2; r < horizon; r += 2.9) {
      for (let j = x + 1; j < x + w - 1; j += 2.25) {
        const q = rand();
        ctx.fillStyle = q < .06 ? '#f1d6bb' : q < .47 ? '#112951b3' : '#8ba9d09c';
        ctx.fillRect(j, r, .9, .5 + 1.38 * rand());
      }
      if (w > 9 && rand() > .71) ctx.fillRect(x + .5, r, w - 1, .61);
    }
  }
  ctx.fillStyle = '#1b356c';
  for (const x of [726,729,734,738,747]) ctx.fillRect(x, 675 + rand() * 13, .8, 20);
  ctx.fillRect(726, 685, 11, .65);
  ctx.fillRect(726, 688, 14, .65);
  cluster(353, 683, 8, 2);
  cluster(555, 943, 13, 3);
  cluster(857, 1123, 7, 2);
  cluster(1373, 1589, 6, 2);
  ctx.fillStyle = wash(ctx, [[685,'#9174a200'],[733,'#9587b620'],[740,'#b9bfe46b']]);
  ctx.fillRect(0, 685, WIDTH, 56);
  ctx.fillStyle = '#eadbd7';
  ctx.fillRect(0, 739, WIDTH, 1.3);
}

export function paintCoast(ctx: Brush) {
  skyline(ctx);
  ctx.fillStyle = wash(ctx, [
    [740,'#e3a7b4'],[743,'#d67681'], [749,'#cf5058'], [765,'#b93942'],
    [798,'#ad2b34'], [847,'#ab262b'], [919,'#9d2227'], [992,'#881a22'],
  ]);
  ctx.fillRect(0, horizon, WIDTH, HEIGHT - horizon);
  const evening = ctx.createLinearGradient(0, 0, WIDTH, 0);
  evening.addColorStop(0, '#631d3f77');
  evening.addColorStop(.58, '#8b232a00');
  evening.addColorStop(1, '#ef432d35');
  ctx.fillStyle = evening;
  ctx.fillRect(0, horizon, WIDTH, HEIGHT - horizon);
  const rand = randomStream(947);
  const marks = ['#561126','#270e22','#770f20','#390f29','#641222','#fff3d4','#ffc1a9','#f55337','#ff6756','#ff6544'];
  // Foreshortened, discontinuous brush strokes break the broad colour bands.
  for (let i = 0; i < 16000; i++) {
    const depth = rand() ** 1.85;
    const x = WIDTH * rand(), y = horizon + (HEIGHT - horizon) * depth;
    const len = (18 + 78 * depth) * (rand() + .09);
    const h = (.14 + rand() * 1.46) * (.5 + 1.6 * depth);
    const kind = Math.floor(rand() * marks.length);
    ctx.fillStyle = marks[kind];
    ctx.globalAlpha = (kind === 5 || kind === 6 ? .09 : .31) * rand();
    ctx.fillRect(x - len * .5, y, len, h);
    if (rand() > .49) ctx.fillRect(x + len * .6, y - h * .24, len * .31, h * 1.2);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 2500; i++) {
    const x = WIDTH * rand(), y = 740 + rand() ** 2.1 * 252;
    const density = (y - 740) / 252;
    const weight = Math.max(0, 1 - Math.abs(x - 995) / (380 - 135 * density));
    ctx.globalAlpha = (.18 + .82 * rand()) * (.6 + weight * .76) * (1 - density * .53);
    ctx.fillStyle = rand() < .77 ? '#ff8269' : '#ffe9c7';
    ctx.fillRect(x, y, (1 + 5 * density) * (.45 + rand() * 2), .38 + rand() * .79);
  }
  ctx.globalAlpha = 1;
}
