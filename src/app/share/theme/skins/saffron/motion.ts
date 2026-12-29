import type {LockMotion} from '../../lock-motion';

type Brush = CanvasRenderingContext2D;

const {sin, cos, PI} = Math;
const TAU = 2 * PI;
const speed = 32;
const fraction = (v: number) => v - Math.floor(v);
type Ink = CanvasPattern | string;
const pigments = new WeakMap<HTMLImageElement, Ink>();

// Keep the original stippled paper grain on the moving silhouettes too.
function pigment(ctx: Brush, tile: HTMLImageElement): Ink {
  const cached = pigments.get(tile);
  if (cached) return cached;
  const pattern = ctx.createPattern(tile, 'repeat');
  pattern?.setTransform(new DOMMatrix().scale(.5));
  const ink = pattern ?? '#382436';
  pigments.set(tile, ink);
  return ink;
}

// Elevation of the sand ridge at 200-unit intervals. Each planted foot
// samples the same smooth curve as the shadows, stick and hoof prints.
const heights = [770, 744, 727, 739, 752, 758, 747, 723, 715, 737, 773];
function ground(x: number): number {
  const k = Math.max(0, Math.min(7, Math.floor(x / 200)));
  const u = x / 200 - k;
  const a = heights[k], b = heights[k + 1], c = heights[k + 2], d = heights[k + 3];
  return b + .5 * u * (c - a + u * (2*a - 5*b + 4*c - d + u * (3*(b-c) + d - a)));
}

// During stance the displacement cancels the forward travel exactly.
// The swinging leg comes through from behind with a soft heel strike.
function step(phase: number, stride: number): number {
  const u = Math.max(0, (phase - .62) / .38);
  return stride * (.31 - phase + u * u * (3 - 2 * u));
}

function lift(phase: number): number {
  return phase < .62 ? 0 : sin(PI * (phase - .62) / .38) ** 2;
}

function leg(ctx: Brush, x: number, y: number, scale: number, hip: number, bob: number,
             phase: number, stride: number, fore: boolean, near: boolean, ink: Ink) {
  const h = lift(phase);
  const heel = hip + (fore ? 0 : -4) + step(phase, stride) / scale;
  const floor = (ground(x + heel * scale) - y) / scale + (near ? .8 : -1.3);
  const toe = floor - (fore ? 12 : 10) * h;
  const knee = (hip + heel) / 2 + (fore ? 1 + h * 10 : -4 - h * 6);
  const joint = (bob + toe) * .5 - (fore ? 35 : 31);
  const twist = h * cos(PI * (phase - .62) / .38);
  ctx.fillStyle = near ? ink : '#542c2a';
  ctx.beginPath();
  ctx.moveTo(hip - 7, bob - 66);
  ctx.quadraticCurveTo(hip - 10, bob - 52, knee - 4, joint);
  ctx.lineTo(heel - 3, toe - 7);
  ctx.lineTo(heel, toe);
  ctx.lineTo(heel + 12, toe + 7 * twist);
  ctx.quadraticCurveTo(heel + 13, toe - 3 + 6 * twist, heel + 3, toe - 7);
  ctx.lineTo(knee + 4, joint);
  ctx.quadraticCurveTo(hip + (fore ? 5 : 14), bob - 49, hip + 7, bob - 65);
  ctx.fill();

  // A little sand lofts from the toe as the weight leaves it.
  if (phase > .62) {
    const u = (phase - .62) / .38;
    const last = hip + (fore ? 0 : -4) + stride * (.31 - phase) / scale;
    const level = (ground(x + last * scale) - y) / scale;
    ctx.fillStyle = '#ffde91';
    ctx.globalAlpha = .8 * sin(PI * u);
    for (let i = 0; i < 5; i++) {
      const speck = last + 7 - u * (7 + 4 * i);
      const rise = (3 + i * 1.9) * u * (3.5 - 3.5*u) * (.7 + .3 * sin(i * 5));
      ctx.fillRect(speck, level - rise, 2.3, 1.3);
    }
    ctx.globalAlpha = 1;
  }
}

const torso = new Path2D('M9-50Q3-76 19-83Q30-86 36-101Q45-117 58-111Q65-109 74-93L85-81Q96-71 93-60L89-54L76-56Q64-55 51-49L33-50Q13-40 9-50Z');
const neck = new Path2D('M75-84Q94-65 102-87L108-117L112-124L111-133L118-127Q128-130 132-123L142-116Q144-109 137-108L124-110L119-105L118-84Q116-66 101-60L85-57Z');
const halter = new Path2D('M112-122l18 1 4 12-3 1-4-10-15-1zm-6 15 14 6v3l-15-6z');
const fringe = new Path2D('M24-60l4 9-6 1zm12 2 4 10-7-1zm23 1 4 8-7 1zm14-3 4 8-7 2z');

class Camel {
  y = 0;
  bob = 0;
  nod = 0;
  phase = 0;
  noseX = 0;
  noseY = 0;

  constructor(public x: number, readonly scale: number, readonly stride: number,
              private readonly offset: number) {}

  pose(x: number, t: number) {
    this.x = x;
    this.y = ground(x);
    this.phase = t * speed / this.stride + this.offset;
    const angle = this.phase * TAU;
    this.bob = 1.9 * cos(2 * angle - .45) + .65 * sin(angle);
    this.nod = .053 * sin(angle - .7) + .026 * sin(2 * angle) + .025 * sin(t * 1.29);
    this.noseX = x + this.scale * (87 + 47 * cos(this.nod) + 41 * sin(this.nod));
    this.noseY = this.y + this.scale * (this.bob - 70 + 47 * sin(this.nod) - 41 * cos(this.nod));
  }

  paint(ctx: Brush, kilim: HTMLImageElement, ink: Ink) {
    const {x, y, scale, phase, stride, bob, nod} = this;
    const angle = phase * TAU;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    // Camels pace laterally. The hind foot lifts just before the forefoot
    // on the same side, half a stride before the opposite pair.
    for (let side = 0; side < 2; side++) {
      const beat = phase + (1 - side) * .5;
      leg(ctx, x, y, scale, 17, bob, fraction(beat + .105), stride, false, !!side, ink);
      leg(ctx, x, y, scale, 83, bob, fraction(beat), stride, true, !!side, ink);
    }
    ctx.translate(0, bob);
    ctx.fillStyle = ink;
    ctx.fill(torso);
    const flick = 6 * sin(angle * .5) + 2.5 * sin(3 * angle);
    ctx.beginPath();
    ctx.moveTo(19, -83);
    ctx.quadraticCurveTo(2, -80, -4, -40);
    ctx.lineTo(-9 + flick, -26);
    ctx.quadraticCurveTo(0, -35, 2, -45);
    ctx.quadraticCurveTo(5, -70, 18, -73);
    ctx.fill();

    ctx.save();
    ctx.translate(87, -70);
    ctx.rotate(nod);
    ctx.translate(-87, 70);
    ctx.fill(neck);
    ctx.fillStyle = '#eec16b';
    ctx.fill(halter);
    ctx.fillStyle = '#fff6c5';
    ctx.beginPath();
    ctx.arc(124, -122, 1.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffbe4f';
    ctx.beginPath();
    ctx.arc(116 + 2.6 * sin(angle - 1), -96, 3.2, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.translate(49, -78);
    ctx.rotate(.029 * sin(angle - .4));
    ctx.translate(-49, 78);
    ctx.drawImage(kilim, 15, -119, 68, 68);
    ctx.fillStyle = '#ffd679';
    const sway = .22 * sin(angle - 1.3);
    ctx.transform(1, 0, sway, 1, 57 * sway, 0);
    ctx.fill(fringe);
    ctx.restore();
  }
}

const robe = new Path2D('M-5-68l-8 5-4 21-8 20 17 6 28-5-10-31-3-14Z');
const outer = new Path2D('M-7-67l-6 22-8 19 17 5 11-1-5-42z');
const turban = new Path2D('M-9-72q-6-13 7-15 11-1 12 8l-6 6-2 8-9-1z');
const face = new Path2D('M3-77h7l1 7-6 3H2z');

function guide(ctx: Brush, x: number, t: number) {
  const y = ground(x);
  const stride = 45;
  const beat = t * speed / stride + .07;
  const bob = 1.8 * cos(2 * TAU * (beat - .05));
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#412938';
  for (let i = 0; i < 2; i++) {
    const phase = fraction(beat + i * .5);
    const dx = step(phase, stride);
    const h = lift(phase);
    const dy = ground(x + dx) - y - 6.8 * h;
    const knee = .48 * dx + 2 + 7 * h;
    ctx.beginPath();
    ctx.moveTo(-6, bob - 31);
    ctx.lineTo(knee - 4, dy - 16);
    ctx.lineTo(dx - 3, dy - 3);
    ctx.lineTo(dx - 2, dy);
    ctx.lineTo(dx + 10, dy);
    ctx.lineTo(dx + 8, dy - 3);
    ctx.lineTo(dx + 2, dy - 5);
    ctx.lineTo(knee + 4, dy - 15);
    ctx.lineTo(6, bob - 30);
    ctx.fill();
  }
  const staff = fraction(beat + .5);
  const tipX = 26 + step(staff, stride);
  const tipY = ground(x + tipX) - y - 5 * lift(staff);
  const handX = 23 + (tipX - 26) * .39;
  ctx.strokeStyle = '#522b24';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(handX + (handX - tipX) * .26, -73 + bob);
  ctx.stroke();

  ctx.translate(0, bob);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#412938';
  ctx.beginPath();
  ctx.moveTo(4, -62);
  ctx.lineTo(handX - 6, -52);
  ctx.lineTo(handX, -58);
  ctx.stroke();
  ctx.fill(robe);
  ctx.fillStyle = '#e15e2f';
  ctx.fill(outer);
  ctx.fillStyle = '#ffdda1';
  ctx.fill(turban);
  const ripple = 4 * sin(5 * t);
  const tail = -69 + 6 * sin(5 * t - 1.8) + 2 * sin(8 * t);
  ctx.beginPath();
  ctx.moveTo(-5, -74);
  ctx.bezierCurveTo(-22, -72 + ripple, -38, tail - 17, -49, tail);
  ctx.bezierCurveTo(-32, tail - 10, -27, -60 + ripple, -5, -66);
  ctx.fill();
  ctx.fillStyle = '#502c28';
  ctx.fill(face);
  ctx.restore();
}

const rear = new Camel(179, .97, 66, .035);
const lead = new Camel(347, .922, 63, .135);

function reins(ctx: Brush, camel: Camel, x: number, y: number, slack: number) {
  ctx.strokeStyle = '#502c28';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(camel.noseX, camel.noseY);
  ctx.quadraticCurveTo(camel.noseX + 12, y + slack + 3 * sin(camel.phase * TAU), x, y);
  ctx.stroke();
}

function train(ctx: Brush, t: number, x: number, kilim: HTMLImageElement, ink: Ink) {
  if (x < -386 || x > 1820) return;
  rear.pose(x, t);
  lead.pose(x + 168, t);
  const scout = x + 342;
  ctx.fillStyle = 'rgba(158,49,34,.48)';
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const origin = i === 0 ? x : i === 1 ? lead.x : scout;
    const size = i === 2 ? 35 : 110;
    ctx.moveTo(origin - 84, ground(origin - 84) + 7);
    ctx.lineTo(origin - 24, ground(origin - 24) + 1);
    ctx.lineTo(origin + 7, ground(origin + 7) - 2);
    ctx.lineTo(origin + size, ground(origin + size) - 1);
    ctx.lineTo(origin + size * .74, ground(origin + size * .74) + 3);
    ctx.lineTo(origin - 18, ground(origin - 18) + 8);
    ctx.lineTo(origin - 1, ground(origin - 1) + 5);
  }
  ctx.fill();

  // Footprints stay on the ground and disappear in the wind.
  for (let i = 0; i < 7; i++) {
    const age = fraction((rear.phase + .105) * 2) + i;
    const px = x + 13 * rear.scale + (.31 - .5 * age) * rear.stride;
    ctx.globalAlpha = .53 * (1 - age / 7);
    ctx.beginPath();
    ctx.ellipse(px, ground(px) + 1, 6, 1.65, -.1, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  reins(ctx, rear, lead.x + 16, lead.y + lead.bob - 68, 15);
  reins(ctx, lead, scout - 9, ground(scout) - 55, 2);
  rear.paint(ctx, kilim, ink);
  lead.paint(ctx, kilim, ink);
  guide(ctx, scout, t);
}

// The cloud bank and the sun dial both disappear behind the cliffs.
const sky = new Path2D('M0 0V152l53 8 8 19 30-4 37-2 19 15 6 27 30-5 7 9 7 67 18 13 6 66 21 7 4 38L500 480H1016L1040 449l12-4 31 4 13 36 48 21 31-1 64-21 24-25 89-36 12-21 17-7 10-62 58 8 16 13 27-13 24 6 14 68 13 25 59 9V0Z');
const rays = new Path2D();
for (let i = 0; i < 96; i++) {
  const angle = i * PI / 48;
  const r = i % 8 === 0 ? 217 : i % 2 === 0 ? 202 : 196;
  rays.moveTo(192 * sin(angle), 192 * cos(angle));
  rays.lineTo(r * sin(angle), r * cos(angle));
}
const clouds = [
  [-68, 168, 1.08, 78, .047], [292, 291, .72, 112, .041], [1355, 194, .62, 59, .06],
  [945, 402, .51, 65, .049], [1234, 379, .87, 89, .055],
];
const spark = new Path2D('M0-14Q1-1 10 0 1 1 0 14-1 1-10 0-1-1 0-14Z');
const stars = [[190,62,.8],[967,205,1],[380,206,.45],[483,84,1.2],[1519,267,.8],[1426,98,.6],[309,328,1],[903,324,.5]];
const birds = [[491,337,.8,9],[566,301,.55,-4],[427,310,.47,18],[1296,315,.67,4],[1331,285,.49,12]];

function heavens(ctx: Brush, t: number, cloud: HTMLImageElement) {
  ctx.save();
  ctx.clip(sky);
  ctx.save();
  ctx.translate(1211, 300);
  ctx.rotate(t * .009);
  ctx.strokeStyle = '#fff9da';
  ctx.lineWidth = 2.5;
  ctx.stroke(rays);
  ctx.restore();
  ctx.globalAlpha = .88;
  for (const [x,y,s,drift,rate] of clouds) {
    ctx.drawImage(cloud, x - 2*s - drift * sin(rate * t), y - 64*s, 562*s, 94*s);
  }
  ctx.restore();
  ctx.fillStyle = '#fffde3';
  for (const [x,y,size] of stars) {
    const s = size * (.83 + .19 * cos(t * 1.6 + x) + .11 * cos(t * .9 + y));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fill(spark);
    ctx.restore();
  }

  // Two thermals. A short burst of wingbeats gives way to a banked glide.
  ctx.fillStyle = '#552e31';
  for (let i = 0; i < birds.length; i++) {
    const [x,y,s,bank] = birds[i];
    const turn = t * (i < 3 ? .154 : -.184);
    const arc = turn + .23 * i;
    const effort = Math.max(0, sin(1.21 * t + 1.85 * i)) ** 2;
    const flap = sin(10.2 * t + 2 * i) * effort;
    const wing = 12 + 17 * flap;
    ctx.save();
    ctx.translate(x + (i < 3 ? 129 : 88) * sin(turn) + 21 * sin(t * .41 + i) * sin(turn),
                  y + 17 * (cos(arc) - cos(.23 * i)) + 9 * sin(.58 * t + i) * sin(turn) + 2 * flap);
    ctx.rotate(bank * PI / 180 + .32 * sin(arc) + .12 * effort);
    const span = s * (.85 + .15 * cos(turn) - .21 * Math.abs(flap));
    ctx.scale(span, s);
    ctx.beginPath();
    ctx.moveTo(-32, 2 - wing);
    ctx.quadraticCurveTo(-11, -wing * .84, 0, -1);
    ctx.quadraticCurveTo(10, -wing, 30, -6 - wing);
    ctx.bezierCurveTo(13, -wing * .55, 7, -6, 2, 3);
    ctx.lineTo(3, 7);
    ctx.lineTo(-5, 3);
    ctx.quadraticCurveTo(-12, -wing * .5, -32, 2 - wing);
    ctx.fill();
    ctx.restore();
  }
}

const sandPlane = new Path2D('M0 540V754Q212 817 361 900T876 1000L1184 971L1389 902L1500 854Q1567 785 1600 740V540Z');
const ripples = new Path2D('M515 771q265 32 556-46M1340 777q102-66 245-27M263 941q194-30 398-18M0 783q65-18 138-23');
const crests = [
  // Start, control and end of a sand crest, then travel time.
  [90, 653, 279, 588, 504, 607, 6.8],
  [1140, 712, 1330, 603, 1598, 564, 7.7],
  [420, 856, 893, 848, 1256, 736, 10.1],
  [1222, 749, 1387, 675, 1596, 732, 5.8],
  [512, 884, 776, 864, 1095, 877, 7.6],
];
function sand(ctx: Brush, t: number) {
  ctx.save();
  ctx.clip(sandPlane);
  ctx.strokeStyle = '#ffd377';
  ctx.lineWidth = 2;
  const breeze = sin(t * .85) + .45 * sin(t * 1.61);
  for (let i = 0; i < 7; i++) {
    ctx.save();
    const wave = t * 1.45 - i * .62;
    ctx.globalAlpha = .67 + .19 * sin(wave);
    ctx.translate(i * 4 + 6 * breeze - 3 * sin(wave), i * 5 + 1.15 * sin(wave));
    ctx.stroke(ripples);
    ctx.restore();
  }
  ctx.fillStyle = '#fff7bd';
  for (const [ax,ay,bx,by,cx,cy,period] of crests) {
    for (let i = 0; i < 38; i++) {
      const u = fraction(t / period * (1 + .17 * sin(i)) + i * .618);
      const v = 1 - u;
      const gust = sin(PI * u);
      const x = v*v*cx + 2*u*v*bx + u*u*ax;
      const y = v*v*cy + 2*u*v*by + u*u*ay - gust * (8 + 8 * sin(i * 2.1 + u * 9) + 3 * breeze);
      const length = i % 9 === 0 ? 35 + 19 * cos(i) : 1.4 + i % 4;
      const dy = length * (v * (cy - by) + u * (by - ay)) / (v * (cx - bx) + u * (bx - ax));
      ctx.globalAlpha = gust * (.43 + .17 * cos(t * 1.85 + i));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y + dy);
      ctx.lineTo(x + .68 * length, y + dy * .68 + 1.65);
      ctx.fill();
    }
  }
  ctx.restore();
}

const stalks = [[77,906,1.35,-8],[173,963,1.31,14],[1473,930,1.12,-28],[1564,915,1.71,2]];
const succulents = [[71,991,1.55,0],[234,988,.83,3],[1591,970,1.65,0],[1382,976,.87,0]];
const nearSlope = new Path2D('M0 924Q118 973 314 967L489 1000H1189L1312 978Q1487 943 1600 904V0H0Z');

function foreground(ctx: Brush, t: number, bloom: HTMLImageElement, aloe: HTMLImageElement) {
  ctx.save();
  ctx.clip(nearSlope);
  for (const [x,y,s,angle] of stalks) {
    const gust = .029 * sin(1.3 * t + x / 194) + .013 * sin(2.41 * t + y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * PI / 180 + gust);
    ctx.drawImage(bloom, -46*s, -194*s, 112*s, 196*s);
    ctx.restore();
  }
  for (const [x,y,s,angle] of succulents) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * PI / 180 + .008 * sin(1.3 * t + x / 194));
    ctx.drawImage(aloe, -113*s, -140*s, 226*s, 144*s);
    ctx.restore();
  }
  ctx.restore();
}

export const motion: LockMotion = {
  width: 1600,
  height: 1000,
  background: 'base.webp',
  layers: ['kilim.webp', 'cloud.webp', 'bloom.webp', 'aloe.webp', 'ink.webp'],
  draw(ctx, t, images) {
    heavens(ctx, t, images[1]);
    sand(ctx, t);
    // Wrap in the margin. The guide reappears among the flowers at
    // the left as the last camel clears the right side of the painting.
    const x = (179 + speed * t + 386) % 1856 - 386;
    const ink = pigment(ctx, images[4]);
    train(ctx, t, x, images[0], ink);
    train(ctx, t, x + 1856, images[0], ink);
    foreground(ctx, t, images[2], images[3]);
  },
};
