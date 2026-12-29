import {Brush} from '../../scenery/paint';
import {ease, reach} from '../../scenery/direction';
import {bay, contact, SeaShot} from './direction';
import {brushes, Brushes} from './seawall/ink';

const dark = '#141326';
const steel = '#57495f';

function lamp(ctx: Brush, x: number, y: number, radius: number, level: number, cold = false) {
  if (level<=.004) return;
  ctx.save();
  const g = ctx.createRadialGradient(x,y,0,x,y,radius);
  g.addColorStop(0,'#fffdef');
  g.addColorStop(.07,cold?'#f3ffb3':'#ffeb9e');
  g.addColorStop(.19,cold?'#cfff5991':'#ff942bba');
  g.addColorStop(.46,cold?'#b8f4463b':'#fa621f55');
  g.addColorStop(1,cold?'#a9ff3b00':'#fe352000');
  ctx.globalAlpha *= Math.min(1,level);
  ctx.fillStyle=g;
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  ctx.restore();
}

function port(b: Brushes, shot: SeaShot) {
  const {ctx,fill,line,wash} = b;
  const {seconds,beat,power} = shot;
  const catchLight = reach(beat,contact-.02,contact+.19,contact+.22,contact+.81);
  const respond = reach(beat,12.32,13.59,15.96,19.44);
  const open = reach(beat,contact+.44,8.57,18.72,22.94);
  ctx.save();
  ctx.translate(...bay);
  ctx.transform(1,-.305,-.13,1,0,0);

  // Reinforced frame in the exposed rib cage. The top and bottom shutters
  // move in opposite directions along the deep vertical guide rails.
  fill([-42,-14,-36,-19,40,-19,43,-16,43,12,37,19,-38,19,-42,15],dark,'#b28b79',1.54);
  line('M-40 11L-40 -14L-35 -17H36 M-41 12L-36 17H36L42 11',steel,2.32);
  fill([-37,-14,36,-14,36,13,-37,13], '#111126', '#776676',1.12);
  ctx.save();
  ctx.globalAlpha = power;
  const fire = wash(0,-13,0,14,'#ea511d','#ffe3a1','#fffce2','#ffb838');
  ctx.fillStyle=fire;
  ctx.fillRect(-36,-13,72,26);
  for (let j=0;j<5;j++) {
    const x = j*16-32;
    line([x-3,-13,x+.4,-8,x+.4,8,x+3,13], '#c65815',.86);
    line([x-.7,-11,x-.7,11],'#fffcca',.71);
    line([x-2.5,-13,x+8,-13,x+9.6,-11],'#60262c',1.94);
  }
  ctx.fillStyle='#9f391c';
  ctx.fillRect(-36,9.2,72,1.13);
  line('M-36 11H34 M-36 13H36','#672334',1.1);
  // At this distance a person is a single dark stroke on the viewing deck.
  for (let j=0;j<21;j++) {
    const x = Math.sin(j*3.718)*26 + Math.sin(seconds*.71+j)*3;
    const h = 2.73 + (j%3)*.64;
    line([x,9.2,x+.31,9.2-h], '#662c2d',1.38);
    if(j%3===1) line([x+.31,10.2-h,x+1.31,9.5-h-Math.sin(seconds*3+j)], '#713526',.77);
  }
  ctx.restore();
  for (const side of [-1,1]) {
    ctx.save();
    ctx.scale(1,side);
    const offset = open*11.43;
    ctx.translate(0,offset);
    fill([-36,1.14,36,1.14,36,13,27,15,-31,15,-36,12],
      wash(0,0,0,15, '#453346','#271f34','#282539','#776771'),dark,1.12);
    line([-35,1.52,35,1.52],'#b77751',1.08);
    for (let i=0;i<7;i++) {
      const x=-35+i*10.1;
      line([x,12.6,x,4.1,x+2.2,2.4],dark,1.26);
      line([x+1.2,11.62,x+1.2,4.91,x+3.72,2.35],'#806276',.66);
      line([x+3.1,4.2,x+6.4,4.2],'#e3a055',1.17);
    }
    line('M-34 10L-28 5L-24 5 M25 5L30 5L34 10', '#96838e',1.21);
    ctx.restore();
  }
  for(const side of [-1,1]) {
    const x = side*38;
    line([x,-15,x,15],dark,4.18);
    line([x,-14,x,14],'#a5897f',1.21);
    line([x-1,-11,x-1,9],'#403a51',.83);
    for(let j=0;j<4;j++) {
      const dy = j*9-14;
      fill([x-3,dy-1,x+4,dy-1,x+3,dy+1,x-2,dy+1], steel,dark,.56);
    }
    line([x-2,18,x-2,24,x-7*side,36], '#191932',2.79);
    line([x-2,18,x-2,24,x-7*side,36], '#97827d',.81);
  }
  ctx.save();
  ctx.globalAlpha = power;
  line([-35,0,35,0],'#ff9638',1.34);
  for(let j=-2;j<=2;j++) {
    const a = .62+.27*Math.cos(seconds*2.43+j);
    lamp(ctx,j*15,0,37,a*.75);
  }
  ctx.restore();
  lamp(ctx,0,0,134, .61*power+.27*respond);
  lamp(ctx,0,0,102,catchLight);
  if(catchLight>0) {
    ctx.save();
    ctx.globalAlpha=catchLight;
    ctx.scale(1,.066);
    lamp(ctx,0,0,139,1);
    ctx.restore();
  }
  ctx.restore();
}

/** Guide lights travel away from the one bay that received the plane. Each
 * strip follows an armour seam or a truss in ring.ts, including its curve. */
const rails = [
  [1218,438,1240,428,1260,423, .11,8],
  [1293,441,1324,439,1354,453, .16,7],
  [1207,488,1176,517,1117,553, .24,11],
  [1167,460,1212,434,1260,420, .24,9],
  [1275,499,1281,554,1283,610, .26,9],
  [1350,403,1358,412,1376,417, .38,4],
  [1335,500,1402,509,1432,549, .51,9],
  [1226,347,1283,303,1365,290, .52,14],
  [1435,300,1516,337,1534,425, .58,13],
  [1364,453,1424,464,1458,518, .65,11],
  [1438,275,1409,300,1385,380, .65,9],
  [1298,650,1322,604,1340,551, .7,9],
  [1465,226,1559,262,1575,325, .76,13],
  [1321,148,1378,113,1445,98, .89,12],
  [1334,128,1380,100,1444,82, .96,10],
  [1407,199,1440,206,1473,221, .97,8],
  [1479,215,1516,118,1544,20, 1.12,16],
  [1411,68,1446,18,1460,-10, 1.18,7],
];

/** Angled radiator vanes show the orange core as pressure builds behind
 * them. They fold back into the ribbed black recess at the end of the shot. */
function vents(b: Brushes, shot: SeaShot, x: number, y: number, turn: number, n: number, phase: number) {
  const {ctx,fill,line} = b;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(turn);
  const rise = reach(shot.beat,6.28+phase,7.81+phase,18.4+phase,24.21+phase);
  const w=n*6;
  fill([0,0, w,-1.6, w+3,10, w+1,14, 0,14], '#161421', dark,1.49);
  line([0,0, w,-1.6],'#b59981',.91);
  for (let i=0;i<n;i++) {
    const pitch = ease(i/n*.42,.58+i/n*.42,rise);
    const u = i*6;
    ctx.save();
    ctx.globalAlpha=pitch;
    fill([u+.5,.77,u+5,.7,u+7,12,u+1,12],i%4 ? '#ff8728' : '#ff5122');
    line([u+2.6,1.5,u+3.9,11],'#fff8b7',1.24);
    ctx.restore();
    const lift = pitch*5.76;
    fill([u+1.2-lift,-lift*.77,u+5.8-lift,-lift,u+7-pitch*3,11,u+2,13],
      i%2 ? '#493956' : '#342d46',dark,.69);
    line([u+1.2-lift,-lift*.77,u+5.8-lift,-lift,u+7-pitch*3,11], '#a16e65',.86);
  }
  lamp(ctx,w/2,6,w*.87,rise*.69);
  ctx.restore();
}

export function wakeHull(ctx: Brush, shot: SeaShot, defaultPort=true) {
  const b=brushes(ctx,23865);
  const {seconds,beat,blaze} = shot;
  vents(b,shot,1346,512,.32,10,.08);
  vents(b,shot,1305,519,1.59,8,.38);
  vents(b,shot,1143,545,-.34,8,.23);
  vents(b,shot,1229,352,-.54,7,.68);
  if(defaultPort)port(b,shot);
  if (beat<contact || beat>28.27) return;
  ctx.save();
  for (let i=0;i<rails.length;i++) {
    const [x0,y0,cx,cy,x1,y1,delay,n] = rails[i];
    const cold = i===10 || i===16 || i===5;
    for(let j=0;j<n;j++) {
      const f=(j+.51)/n, u=1-f;
      const start=contact+delay+.29*f;
      const power=reach(beat,start,start+.13,22.08+delay,26.2+delay);
      if (power<.01) continue;
      const x=x0*u*u+2*cx*u*f+x1*f*f;
      const y=y0*u*u+2*cy*u*f+y1*f*f;
      const dx=2*((cx-x0)*u+(x1-cx)*f)/n;
      const dy=2*((cy-y0)*u+(y1-cy)*f)/n;
      const pulse = reach(beat,start,start+.11,start+.14,start+.39);
      const lampOn = .59+.132*Math.sin(seconds*1.67-j*.5-i);
      ctx.globalAlpha = power;
      b.line([x-dx*.37,y-dy*.37,x+dx*.26,y+dy*.26],dark,3.05);
      ctx.globalAlpha = power*Math.min(1,lampOn+pulse*.68);
      b.line([x-dx*.28,y-dy*.28,x+dx*.2,y+dy*.2],cold?'#dfff65':'#ff952b',1.54);
      b.line([x-dx*.26,y-dy*.26,x+dx*.12,y+dy*.12],'#fffed5',.91);
      if(j%4===0 || pulse>.07) lamp(ctx,x,y,6+8*pulse+3.6*blaze,.48+.27*pulse,cold);
    }
  }
  ctx.restore();
  for(const [x,y,i] of [[1099,586,0],[1218,506,1],[1242,637,2],[1310,657,3],
    [1420,533,4],[1355,392,5],[1524,385,6],[1490,185,7],[1334,147,8]]) {
    const phase = .5+.5*Math.sin(3.21*seconds-i*.68);
    lamp(ctx,x,y,11+17*phase,shot.power*(.4+.6*phase));
  }
}
