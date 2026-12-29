import {Brush, randomStream} from '../../../scenery/paint';
import {ease, reach} from '../../../scenery/direction';
import {spanOffset} from '../../../scenery/stage';
import type {EclipseShot} from '../direction';
import {bloom, flame} from '../fire';
import {lancet} from './masonry';

const rand = randomStream(9337);
const arcades = [
  // Starting point, end point, start of the relay, spacing. Follow the
  // balustrades, leaving the air between their pillars perfectly clear.
  [1377,733, 1377,580, 9.04,12], [1389,618, 1428,519, 9.62,14],
  [1429,518,1470,477,10.04,11], [1485,470,1560,399,10.18,12],
  [1567,385,1506,399,10.36,9], [1506,400,1453,419,10.6,8],
  [1347,582,1226,589,9.18,12], [1236,554,1175,546,9.82,7],
  [1288,359,1199,410,10.03,12], [1198,411,1171,423,10.44,9],
  [1391,355,1304,345,10.73,8], [1388,282,1358,292,10.95,8],
  [1355,292,1258,329,11.13,9], [1258,330,1108,353,11.52,11],
  [1388,168,1257,241,11.26,11], [1258,241,1101,289,11.79,13],
  [1452,226,1520,192,11.32,9], [1516,261,1585,249,11.38,11],
  [820,382,935,365,12.09,11], [748,496,856,501,13.12,9],
  [744,493,685,482,13.26,7], [1019,304,1104,310,12.42,9],
];
const walks = arcades.flatMap(([x1,y1,x2,y2,time,spacing]) => {
  const len = Math.floor(Math.hypot(x2-x1,y2-y1)/spacing);
  return Array.from({length: len}, (_, i) => {
    const f = (i + .26 + rand()*.46) / len;
    return {
      x: x1+(x2-x1)*f, y: y1+(y2-y1)*f, height: 1.8+rand()*3.14,
      start: time+.56*f+.21*rand(), size: rand()*1.37+.84, phase: rand()*7,
    };
  });
});

// Major spires and tall blind arches in the facade, measured on the same
// plate as the masonry. Their lamps catch from the bottom upwards.
const districts = [
  [1359,715,1,7,8,9.33], [1344,646,2,6,4,9.45], [1218,593,2,4,4,10.18],
  [1240,565,1,3,3,10.37], [1542,551,2,6,5,9.98], [1562,531,2,6,6,10.05],
  [1483,452,3,3,5,10.34], [1401,436,4,4,5,10.61], [1445,410,2,4,4,10.88],
  [1527,401,6,6,5,10.61], [1364,359,6,3,5,10.98], [1300,352,2,3,4,11.36],
  [1385,249,1,7,4,11.56], [1450,212,2,5,4,11.48], [1474,163,4,7,5,11.69],
  [1542,232,2,5,4,11.8], [1430,37,3,4,5,12.34], [1366,185,1,8,4,11.99],
  [1308,174,2,6,4,12.33], [1193,241,2,6,4,12.19], [1155,258,1,3,4,12.48],
  [1100,282,2,2,3,12.68], [1017,301,2,5,4,12.87], [944,370,1,4,3,13.17],
  [831,398,2,4,3,13.26], [740,481,2,4,3,13.59],
];
const lamps = districts.flatMap(([x,y,cols,rows,w,time]) =>
  Array.from({length: cols*rows}, (_,i) => {
    const row = Math.floor(i/cols), col = i % cols;
    return {
      x: x + (col-(cols-1)*.5)*(w+2.42), y: y - row*(w*2.61+3.81),
      width:w*(.44+.42*rand()), height:w*(1.47+rand()), skip: rand()<.12,
      hue: rand(), start: time + row*.077 + .39*rand(),
    };
  }).filter(l=>!l.skip));

function onRamparts(x: number, y: number): boolean {
  return y<393 || (x>778 && x<1310 && y<452);
}

function streets(ctx: Brush, shot: EclipseShot, upper: boolean) {
  const {beat,seconds,extra} = shot;
  if (beat < 8.96 || beat > 29.85) return;
  const late = ease(21,29.85,beat);
  ctx.save();
  // Moving lights held by people along parapets. These travel along the
  // path just before the fixed, warmer-lit windows behind them.
  for (const p of walks) {
    if (upper!==onRamparts(p.x,p.y)) continue;
    const height = p.height + Math.sin(seconds*4.1+p.phase)*.73;
    const a = ease(p.start,p.start+.32,beat)*(1-late);
    if (a<.02) continue;
    const x = p.x + spanOffset(p.x,extra) + Math.cos(seconds*.82+p.phase)*1.2;
    const y = p.y - height;
    ctx.globalAlpha = a;
    ctx.fillStyle='#32171a';
    ctx.fillRect(x-.51,y+.5,1.13,height+1);
    ctx.fillStyle='#a9320c';
    ctx.fillRect(x-1.17,y-2.06,p.size+1.6,2.74);
    ctx.fillStyle='#ffc16b';
    ctx.fillRect(x-.52,y-2,p.size,2.74);
    ctx.fillStyle='#fff6c1';
    ctx.fillRect(x-.29,y-1.5,p.size*.56,1.7);
    if (p.size>1.59) bloom(ctx,x,y,8.2+p.size,.76);
  }
  for (const l of lamps) {
    if (upper!==onRamparts(l.x,l.y)) continue;
    const a = ease(l.start,l.start+.47,beat)*(1-late);
    if (a<.02) continue;
    const x = l.x + spanOffset(l.x,extra);
    const bright = Math.sin(seconds*3.47 + l.x)*.13;
    ctx.globalAlpha = a*(.55+.26*l.hue+bright);
    ctx.fillStyle=l.hue>.59 ? '#ff8322' : '#ffc263';
    ctx.fill(lancet(x,l.y-l.height,l.width,l.y));
    ctx.fillStyle='#fff3af';
    ctx.fillRect(x-l.width*.32,l.y-l.height*.67,l.width*.41,l.height*.62);
    ctx.fillStyle='#7e2914';
    ctx.fillRect(x-l.width*.5,l.y-l.height*.5,l.width,.87);
    ctx.fillRect(x-.37,l.y-l.height*.8,.58,l.height*.8);
  }
  for (const [x,y,,rows,w,time] of districts) {
    if (upper!==onRamparts(x,y)) continue;
    const a = ease(time,time+.68,beat)*(1-late);
    if (a<=0) continue;
    ctx.globalAlpha = a;
    bloom(ctx,x+spanOffset(x,extra),y-rows*w,rows*w*1.9+19,.4);
  }
  ctx.restore();
}

function stainedGlass(ctx: Brush, x: number, y: number, r: number, petals: number, level: number) {
  if (level<=0) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha = level;
  bloom(ctx,0,0,6*r,.86);
  for (let j=0;j<petals;j++) {
    ctx.rotate(Math.PI*2/petals);
    ctx.beginPath();
    ctx.moveTo(.21*r,0);
    ctx.quadraticCurveTo(.58*r,.274*r,.93*r,0);
    ctx.quadraticCurveTo(.59*r,-.27*r,.21*r,0);
    ctx.fillStyle = j%2 ? '#fff5b2' : '#ffac35';
    ctx.fill();
    ctx.moveTo(.43*r,0);
    ctx.lineTo(.62*r,.26*r);
    ctx.lineTo(.72*r,0);
    ctx.lineTo(.62*r,-.26*r);
    ctx.closePath();
    ctx.strokeStyle='#8e3814';
    ctx.lineWidth=.84;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0,0,r*.224,0,2*Math.PI);
  ctx.fillStyle='#fffddd';
  ctx.fill();
  ctx.restore();
}

function choir(ctx: Brush, shot: EclipseShot, upper: boolean) {
  const {seconds,beat,extra} = shot;
  if (beat<9.56 || beat>=29.52) return;
  ctx.save();
  ctx.translate(extra,0);
  if(!upper) {
    const gate = reach(beat,9.88,10.54,23.55,28.6);
    stainedGlass(ctx,1483,500,6.5,5,gate);
    stainedGlass(ctx,1464,513,4.8,4,gate);
    stainedGlass(ctx,1522,464,8.5,6,gate);
    ctx.restore();
    return;
  }
  const sun = reach(beat,12.03,12.97,22.47,29.47);
  const pulse = .94+.046*Math.sin(seconds*6.63);
  for (let j=-1;j<=1;j++) {
    const cx = 1416 + j*14;
    const base = 143 - Math.abs(j)*6;
    const start = 11.07 + .35*Math.abs(j);
    const value = reach(beat,start,start+.71,23,29.37);
    if (value<=0) continue;
    const top = 254 - (238-base)*ease(start,start+.97,beat);
    ctx.save();
    ctx.globalAlpha=value;
    const warm = ctx.createLinearGradient(0,top,0,263);
    warm.addColorStop(0,'#fff9c6');
    warm.addColorStop(.4,'#ffdb61');
    warm.addColorStop(.78,'#ff9a26');
    warm.addColorStop(1,'#f03e18');
    for (const k of [-1,1]) {
      const axis = cx+k*3.55;
      ctx.fillStyle=warm;
      ctx.fill(lancet(axis,top,4.9,257,12));
      ctx.fillStyle='#8c3415';
      for (let y=248;y>top;y-=14) ctx.fillRect(axis-2.36,y,4.7,.82);
      ctx.fillStyle='#fffccc';
      ctx.fillRect(axis-.82,top+1,1.01,254-top);
    }
    bloom(ctx,cx,top+(.37*(258-top)),49,pulse*.61);
    ctx.restore();
    stainedGlass(ctx,cx,base+10,4,4,sun);
  }
  stainedGlass(ctx,1417,133,17,8,sun);
  stainedGlass(ctx,1416,89.4,4.62,5,sun);
  ctx.restore();
}

/** Flames are offset from the first reply. A wall of lights appearing in
 * one frame would undo both the height and the distance of the city. */
export function beacons(ctx: Brush, shot: EclipseShot, upper: boolean) {
  streets(ctx,shot,upper);
  choir(ctx,shot,upper);
  const {seconds,beat,extra,wind} = shot;
  if (beat<9 || beat>28) return;
  for (const [anchor,y,time,size] of [
    [1368,643,9.18,.62],[1381,574,9.45,.46],[1426,475,9.77,.41],[1351,540,9.8,.51],
    [1222,533,10.24,.32],[1452,425,10.4,.46],[1331,311,10.85,.41],
    [1177,256,11.96,.32],[1003,310,12.4,.45],[807,402,13.07,.4],[703,482,13.47,.27],
  ]) {
    if (upper!==onRamparts(anchor,y)) continue;
    const level = reach(beat,time,time+.57,21,27.9);
    if (!level) continue;
    const x = anchor+spanOffset(anchor,extra);
    flame(ctx,x,y,size,seconds+anchor,wind,level,false);
  }
}
