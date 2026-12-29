import type {LockMotion} from '../../lock-motion';

type Canvas = CanvasRenderingContext2D;
const {sin, cos, PI} = Math;
const rad = PI / 180;

// Opening of the original arch. The boats can sail behind the piers and the
// foreground still life without redrawing the tiled balustrade on every frame.
const opening = new Path2D('M639 0Q180.97 68.8 100.68 525H128L113 564H98V794H1502V564H1487L1472 525H1499.32Q1418.99 68.8 959 0Z');
const cloud = new Path2D('M0 0Q20-14 53-12Q67-66 143-55Q205-151 302-106Q336-90 337-71Q403-74 416-31Q498-29 556-3L442 0L333-3L292 8L97 7L148 0Z');
const clouds = [[42,224,1.03,41,.053],[499,296,.32,61,.065],[1121,298,.5,75,.072]];
const gulls = [[504,313,.9,-8],[579,276,.54,3],[462,226,.56,0],[1040,340,.55,0],[1070,371,.33,0]];

function sky(ctx: Canvas, t: number, enter: number) {
  ctx.fillStyle = '#fffde7';
  for (const [x,y,k,span,rate] of clouds) {
    ctx.save();
    ctx.translate(x + span * sin(rate*t), y);
    ctx.scale(k,k);
    ctx.fill(cloud);
    ctx.restore();
  }

  ctx.fillStyle = '#173f6c';
  for (let i = 0; i < gulls.length; i++) {
    const [x,y,k,tilt] = gulls[i];
    // The two groups circle on different thermals. Short strokes alternate
    // with longer glides. The wrists lead the tips on the upstroke.
    const phase = t * (i < 3 ? .157 : -.135);
    const beat = t * (6.7 + .16*i) - .78*i;
    const stroke = enter * (.09 + .91 * Math.max(0,cos(t*1.04 - i*1.25)));
    const wrist = 10 * sin(beat) * stroke;
    const tip = 29 * sin(beat - .54) * stroke;
    ctx.save();
    ctx.translate(x + 114*sin(phase) + 14*sin(.5*phase + i)*enter,
      y + (23*sin(phase*1.7 + i*.9) + 7*sin(.78*t + i) - .16*wrist)*enter);
    ctx.rotate(tilt*rad + .23 * sin(phase*2) + .04*sin(beat)*stroke);
    ctx.scale(k*(1 - .25*sin(phase)**2),k);
    ctx.beginPath();
    ctx.moveTo(-39,-11+tip);
    ctx.quadraticCurveTo(-14,-15+wrist,0,-1);
    ctx.quadraticCurveTo(15,-23+wrist,39,-16+tip);
    ctx.quadraticCurveTo(18,-13+wrist,1,6);
    ctx.lineTo(-3,6);
    ctx.quadraticCurveTo(-14,-8+wrist,-39,-11+tip);
    ctx.fill();
    ctx.restore();
  }
}

// Recover the three runs of whitecaps from the poster's original seed.
function wavelets() {
  let seed = 84;
  const next = (n: number) => Math.floor((seed = seed * 16807 % 2147483647) * n / 2147483647);
  return ['#5fe8df87','#085fbd33','#ffffffba'].map((color,group) => {
    const points = [];
    for (let i = 0; i < (group === 2 ? 86 : 60); i++) {
      const x = next(1600), y = next(550)+3, length = next(80)+10;
      const end = length - next(length)-4, height = next(4)+1;
      if (y < 350 && x < 1540) points.push({x,y,length,end,height});
    }
    return {color, points};
  });
}
const ripples = wavelets();
const bands = [
  ['#2284cc', [0,39,722,16,801,18,1377,8,1190,25,1600,20,1600,33,1072,34,792,49,688,46,0,68]],
  ['#14bbd2', [0,162,354,121,666,112,928,92,781,116,1109,98,713,133,740,137,115,197,0,240]],
  ['#49dfcf', [0,251,296,191,689,167,497,199,614,194,312,232,351,241,0,315]],
  ['#7fead0', [0,340,391,269,580,260,230,328,501,290,0,410]],
] as const;
const sunlight = [
  'M685 5L973 2L834 9L918 14L689 16L798 11Z',
  'M751 26L907 24L887 28L920 33L713 37L738 31L778 34L821 30Z',
  'M635 49L816 40L968 47L821 48L771 57L680 55L749 49Z',
  'M746 72L959 61L902 73L795 75L735 84L651 80Z',
  'M913 97L773 104L718 100L809 99L866 87L934 86Z',
  'M646 127L718 119L812 123L900 111L996 115L926 125L863 123L806 130L781 122L697 131Z'
].map(d => new Path2D(d));
const glint = new Path2D('M0-12Q1-2 9 0Q1 1 0 15Q-1 2-9 0Q-1-2 0-12Z');
const highlights = [[883,78,1],[790,153,1.36],[721,137,.8],[803,188,.65],[942,162,.6],[679,222,.8],
  [642,241,.52],[949,204,.9],[744,273,1],[899,334,1.5],[834,314,.7],[987,266,.52],[518,241,.75],
  [1048,101,.82],[503,331,.82],[1375,173,.68]];

function sea(ctx: Canvas, t: number, enter: number) {
  ctx.save();
  ctx.translate(0,455);
  for (const [color, coords] of bands) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < coords.length; i += 2) {
      const x = coords[i], y = coords[i+1];
      const swell = sin(1.08*t + x*.012 - y*.046)*enter;
      ctx.lineTo(x+15*swell, y+(1+y*.014)*swell);
    }
    ctx.fill();
  }
  for (const {color,points} of ripples) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const p of points) {
      const wave = t*1.43 + .024*p.x - .084*p.y;
      const crest = enter * sin(wave);
      const length = 1 + .42*crest;
      const x = p.x + 11*enter*cos(wave) - .21*p.length*crest;
      const y = p.y + (.9+p.y*.01)*crest;
      ctx.moveTo(x,y);
      ctx.lineTo(x+p.length*length,y-3);
      ctx.lineTo(x+p.end*length,y+p.height*(1+.37*crest));
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.fillStyle = '#fff9cc';
  for (let i = 0; i < sunlight.length; i++) {
    const phase = t*1.52 - i*1.43;
    const k = 1 + .105*enter*sin(phase);
    ctx.save();
    ctx.translate(820*(1-k) + 18*cos(phase)*enter, (.8+.48*i)*sin(phase)*enter);
    ctx.scale(k,1);
    ctx.fill(sunlight[i]);
    ctx.restore();
  }
  ctx.fillStyle = '#fffbdf';
  for (const [x,y,size] of highlights) {
    const phase = t*(1.84 + (x%7)*.16) + x;
    const k = size*(1 + enter*(-.36 + .48*sin(phase) + .1*cos(t*3+y)));
    ctx.save();
    ctx.translate(x + 5*sin(t+y)*enter,y + 2.5*cos(phase)*enter);
    ctx.scale(k,k);
    ctx.fill(glint);
    ctx.restore();
  }
  ctx.restore();
}

const hull = new Path2D('M-64-15L64-16L50-2L-44 1Z');
const rail = new Path2D('M-65-17L67-19L59-13L-52-10Z');
const jib = new Path2D('M-8-134L-7-33L-53-21Q-36-86-8-134Z');
const jibShade = new Path2D('M-10-114L-9-37L-41-28L-17-44Z');
const sail = new Path2D('M6-116Q51-70 55-31L6-24Q23-58 6-116Z');
const sailShade = new Path2D('M20-78L46-35L22-32L33-39Z');
const foam = new Path2D('M-100-1l163-1L121 1L36 3L8 7L-36 5L-103 8L-25 1Z');
const reflection = [
  new Path2D('M-43 11L50 8L24 15L3 14L26 20L-45 20L-8 15Z'),
  new Path2D('M-22 26L25 25L4 30L24 34L-6 34L10 42L-21 42L-5 31Z'),
];

function yacht(ctx: Canvas, t: number, enter: number, start: number, y: number, size: number, speed: number) {
  // Both ends of the course lie beyond the opening, including the longest wake.
  const travel = (speed*t + .63*speed*sin(t*.22)) % 1830;
  const x = (start+130-travel+1830)%1830 - 130;
  if (x < 98 - 182*size || x > 1502 + 115*size) return;
  const wave = t*1.53 + x*.017 - y*.068;
  const lift = enter * (3.9*sin(wave) + 1.3*sin(t*2.27+y));
  const wind = sin(t*1.7 + x*.005) + .43*sin(t*3.12);
  ctx.save();
  ctx.translate(x, y + lift*size);
  ctx.scale(size,size);

  // A separate waterline keeps the reflection level while the mast rolls.
  ctx.save();
  ctx.rotate(enter * (.034*cos(wave) + .012*cos(t*2.41+x*.02)));
  ctx.fillStyle = '#093d75';
  ctx.fill(hull);
  ctx.fillStyle = '#e75439';
  ctx.fill(rail);
  ctx.fillStyle = '#335583';
  ctx.fillRect(-2,-146,2,131);
  ctx.save();
  ctx.translate(-8,0);
  ctx.scale(1 + enter*.05*wind,1);
  ctx.translate(8,0);
  ctx.fillStyle = '#fffdf1';
  ctx.fill(jib);
  ctx.fillStyle = '#b6dffa';
  ctx.fill(jibShade);
  ctx.restore();
  ctx.save();
  ctx.translate(6,0);
  ctx.scale(1 + enter*(.063*wind + .015*cos(wave)),1);
  ctx.translate(-6,0);
  ctx.fillStyle = '#fffdf1';
  ctx.fill(sail);
  ctx.fillStyle = '#b6dffa';
  ctx.fill(sailShade);
  ctx.restore();

  const flutter = 7*t + y;
  const tip = 4.4*enter*sin(flutter);
  const bend = 3.6*enter*sin(flutter+1.63);
  ctx.fillStyle = '#ffcb34';
  ctx.beginPath();
  ctx.moveTo(6,-145);
  ctx.quadraticCurveTo(23,-140.5+bend,40,-136+tip);
  ctx.quadraticCurveTo(23,-133+bend,6,-130);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#ffffee';
  ctx.save();
  ctx.scale(1 + .09*enter*cos(wave),1 + .35*enter*sin(wave+.42));
  ctx.fill(foam);
  ctx.restore();
  // Individual foam streaks trail the stern, tapering as they break up.
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const age = (t*.52 + i/3) % 1;
    const width = 36*enter*sin(PI*age);
    const tail = 58 + 102*age;
    const height = 1 + 11*age + 2*sin(wave+i);
    ctx.moveTo(tail-width,height);
    ctx.lineTo(tail+width,height-1.6);
    ctx.lineTo(tail,height+1.65);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = '#85e7ed';
  for (let i = 0; i < 2; i++) {
    const phase = wave*1.46 - i*1.57;
    ctx.save();
    ctx.translate((7+6*i)*sin(phase)*enter,1.8*enter*cos(phase));
    ctx.scale(1+.22*enter*cos(phase),1);
    ctx.fill(reflection[i]);
    ctx.restore();
  }
  ctx.restore();
}

const twig = new Path2D('M409-14Q312 0 206 57T21 118M183 69L114 166M306 12Q281 96 334 182M75 108L54 136');
// x, y, scale and inclination at the point of attachment. Draw in depth order.
const foliage = [
  [256,34,1.1,-156],[165,74,1.04,196],[203,52,1.4,155],[82,103,.95,196],[37,113,.93,122],
  [134,135,1.1,22],[153,123,1.3,96],[268,31,1.08,21],[323,107,1.45,153],[318,145,1,78],
  [311,140,1.1,9],[335,6,1.3,74],[365,51,1.15,-5],
  [52,124,.92,32],[121,147,1.21,-16],[311,141,1.15,23],
  [206,57,1.1,24],[117,138,.76,158],[203,60,1,129],[326,153,.94,37],
  [184,102,.78,0],[318,114,1.07,0],[358,139,.7,0],[26,101,.92,0],
];

function lemons(ctx: Canvas, t: number, enter: number, atlas: HTMLImageElement) {
  const gust = enter * (.71+.29*cos(.84*t));
  const sway = .023*gust*(sin(1.67*t)+.42*sin(2.72*t));
  ctx.save();
  ctx.translate(49,-56);
  ctx.rotate(3*rad);
  ctx.scale(1.03,1.03);
  ctx.translate(306,12);
  ctx.rotate(sway);
  ctx.translate(-306,-12);
  ctx.strokeStyle = '#355539';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.stroke(twig);
  for (let i = 0; i < foliage.length; i++) {
    const [x,y,k,r] = foliage[i];
    const phase = 1.67*t - .006*x;
    const leaf = gust*(.078*sin(phase) + .041*sin(4.23*t + y));
    const fruit = i >= 13 && i <= 15;
    const swing = gust*(.059*sin(phase-.84) + .018*sin(2.72*t + i)) - sway*.6;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(r*rad + (fruit ? swing : leaf));
    ctx.scale(k,k);
    if (fruit) {
      ctx.drawImage(atlas,0,0,432,480,-68,-20,144,160);
    } else if (i >= 20) {
      ctx.drawImage(atlas,252,696,168,168,-28,-28,56,56);
    } else {
      ctx.scale(1,1+.08*gust*cos(phase+y));
      ctx.drawImage(atlas,0,480,432,210,-6,-36,144,70);
    }
    ctx.restore();
  }
  ctx.restore();
}

export const motion: LockMotion = {
  width: 1600, height: 1000, background: 'base.webp',
  layers: ['town.webp','shade.webp','sill.webp','citrus.webp'],
  draw(ctx, t, [town,shade,sill,citrus]) {
    const enter = Math.min(1,t*.72);
    const amount = enter*enter*(3-2*enter);
    ctx.save();
    ctx.clip(opening);
    sky(ctx,t,amount);
    sea(ctx,t,amount);
    yacht(ctx,t,amount,1018,520,.31,2.8);
    yacht(ctx,t,amount,1370,527,.44,2.8);
    ctx.drawImage(town,96,184,570,376);
    // A second sail comes out from behind the parasol as the closest yacht
    // passes the lock panel. All four courses stay clear of one another.
    yacht(ctx,t,amount,1610,634,.71,6.9);
    yacht(ctx,t,amount,462+132*(1-cos(t*.028)),659,.53,6.9);
    yacht(ctx,t,amount,1160,697,1.25,6.9);
    yacht(ctx,t,amount,286,701,.99,6.9);
    ctx.restore();
    ctx.drawImage(shade,1276,588,324,412);
    ctx.drawImage(sill,0,732,430,202);
    lemons(ctx,t,amount,citrus);
  }
};
