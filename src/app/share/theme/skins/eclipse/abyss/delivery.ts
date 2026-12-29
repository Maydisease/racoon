import type {ReelFrame} from '../../../scenery/reel';
import {crop,Brush,randomStream} from '../../../scenery/paint';
import {ease,reach,unit} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {cut} from '../citadel/plate';
import {links} from '../airway/tower';
import {raven,rook} from '../descent/raven';
import {slab,vault,spray,wall} from '../descent/stone';
import {ink,Pen,V,lerp,offset} from '../hearth/brush';
import {drawBody,locate,Person} from '../hearth/figure';
import {hand} from '../hearth/hands';
import {lantern} from '../hearth/lamp';
import {timber} from '../hearth/materials';
import {dropLight,vapour} from './shaft';
import {grasp,hung,release,ring,roll,scale,slung,stay,suspension,swing,talon} from './fall';

const touch=34.88;
const dice=randomStream(43581);
const feathers=Array.from({length:159},(_,i)=>({
  n:i,phase:dice()*7,x:dice()*1734,y:dice(),z:dice()**2,r:dice()*.42-.26,
}));

/** The flock fans out from the cleft beneath the last arch. Three
 * concentric currents have different lengths and passing frequencies. */
function flock(p:Pen,t:number,shift:number) {
  const q=t-21;
  for(const a of feathers) {
    const lane=a.n%3,dx=203+a.z*221+lane*88;
    const u=((a.x+q*dx)%2381)/2381;
    const theta=a.phase+q*.73;
    const x=-397+u*2381+shift*.16;
    const y=835-722*u+166*Math.sin(u*tau+lane)+344*(a.y-.53)+64*Math.sin(theta);
    const r=3.57+18*a.z;
    const life=unit(1.18-Math.abs(.63-u));
    rook(p,x,y,r,t*8.13+a.phase+lane*1.14,a.r+.39*Math.cos(theta),life);
  }
}
const tau=2*Math.PI;

function carriers(p:Pen,f:ReelFrame) {
  const t=f.time;
  const [x,y]=track(t,[[22.41,751,184],[23.3,508,-68],[24.33,261,119],[25.38,21,23],[grasp,0,0]]);
  const handAt=ring(t);
  const peg=offset(handAt,x,y);
  const swingBack=ease(grasp,grasp+1.38,t);
  const angle=.19*Math.cos(t*4.13)+.43*swing(t);
  const aid=offset(peg,0,88*scale,angle);
  p.begin(...aid,scale,angle);
  lantern(p,f.seconds,0);p.end();
  if(t<28.96) {
    const [dx,dy]=track(t,[[25.91,0,0],[26.67,-23,-161],[27.44,-262,-302],[28.92,-1904,-541]]);
    raven(p,{x:peg[0]+8+dx,y:peg[1]+1+dy,t:f.seconds,tag:1,face:-1,
      phase:t*11.76,angle:-.048+.32*swingBack,lift:1,beat:.74+.19*Math.sin(t*4.11),
      scale:.59,look:-.21+.98*reach(t,25,25.47,26.24,26.74),
      call:reach(t,25.01,25.32,25.48,25.81)});
    talon(p,peg,.66,1-ease(25.89,26.11,t));
  }
  if(t>grasp-.01) {
    p.begin(...handAt,scale,-.38+.43*swingBack+swing(t));
    hand(p,'grasp',.31);
    p.end();
  }
}

export function transfer(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx;
  const u=travel(t,22.42,25.84);
  const pull=travel(t,25.83,28.86);
  const close=reach(t,23.6,24.97,26.32,28.74);
  const wide=1-close;
  const target=ring(t);
  dropLight(p,f,wide*.24,-.61*swing(t),.46+.24*Math.sin(t*.77),-.33+u*.42);
  flock(p,t,197*Math.cos(t*.87));
  c.save();
  const x=sight(f,438-111*close,'left',148);
  const y=417+151*close-22*u;
  const room=f.panel?f.panel.left-f.view[0]:0;
  const aperture=f.panel?Math.min(1,room/818):1;
  const z=(1.01+.31*u+2.92*close-.4*pull)*aperture;
  // The handle arrives from the right as the reader's eye follows the
  // red strip. At full extension the child's knuckles close *over* it.
  const frameX=f.panel?f.view[0]+room*(.754-.056*close):x+592*close;
  aim(c,...target,frameX,y,z,.12*Math.sin(t*1.18)*wide-.14*close);
  suspension(p,t);
  carriers(p,f);
  c.restore();
  if(t>27) {
    const v=travel(t,27.03,28.81,.32);
    raven(p,{t:f.seconds,x:1814-2191*v,y:731-369*v+133*Math.cos(v*5.7),face:-1,angle:.41-.3*v,
      scale:1.68+1.17*v,lift:1,phase:t*10.11,beat:.78});
  }
}

function rampart(c:Brush) {
  const p=new Pen(c,96908);
  p.fill([965,759,2365,747,2370,1564,972,1517],'#251320');
  vault(p,1384,1178,317,1644,.27);
  vault(p,2137,1166,275,1732,.35);
  p.fill([979,793,2529,787,2529,929,1027,913],p.wash(762,917,'#49303a','#16111e'));
  for(let j=0;j<9;j++) {
    const x=993+j*162,y=744-7*Math.sin(j*.54);
    slab(p,[x,y,x+162,y-3,x+161,804,x-5,809],.45,.97);
    slab(p,[x-36,810,x+131,803,x+137,861,x-25,862],.19,1.26);
    slab(p,[x-22,859,x+132,859,x+152,888,x-22,888],.29,.94);
  }
  slab(p,[951,749,1014,747,1027,799,945,828,907,798],.27,1.45);
  timber(p,[1002,949],[927,728],38,.39);
  timber(p,[1562,881],[1378,679],28,.18);
  links(p,941,771,1355,849,199,41,9);
  links(p,932,759,921,1263,11,39,7);
  for(const [x,y,d] of [[1171,812,1.14],[1336,846,1.72],[1082,867,1.32],[1265,839,.93],[1045,762,.74]])
    spray(p,x,y,d,.41);
  for(let j=0;j<74;j++){
    const x=p.rnd(942,1732),y=p.rnd(751,864);
    p.line([x,y,x-7,y+22],'#0d0915aa',p.rnd(.51,1.73));
  }
  p.fill([1341,459,1418,234,1572,163,1621,441,1843,319,1948,497,2007,287,
    2261,267,2368,787,1274,749,1326,672],p.wash(189,731,'#120918','#332035','#1b101d'),ink,3);
  p.clip('M1341 459L1418 234L1572 163L1621 441L1843 319L1948 497L2007 287L2261 267L2368 787L1274 749L1326 672Z');
  wall(p,1274,157,948,562,56,.032);
  p.fill([1250,130,2310,130,2310,775,1250,775],p.wash(197,689,'#200c2181','#230d2362','#1a1024c4'));
  p.end();
  p.shape('M1585 747V319A156 156 0 0 1 1897 319V747Z',p.wash(321,743,'#0d0a18','#412139','#a66457'),ink,5);
  for(let k=0;k<10;k++){
    timber(p,[1591+32*k,218],[1591+32*k,733],16,.05);
  }
  for(const y of [231,408,589]) timber(p,[1560,y],[1924,y],15,.24);
  spray(p,1411,237,.93,-.37);
  spray(p,1363,421,.62,.09);
  for(let i=0;i<29;i++) {
    const y=718-i*19;
    const x=1366+i*8;
    slab(p,[x,y,x+143,y-1,x+138,y+25,x-5,y+29],.19,.71);
  }
  vault(p,1741,312,181,762,.2);
  timber(p,[1425,547],[1671,301],43,.34);
  p.hatch(1243,885,418,96,513);
}
export const shelf=crop(rampart,[878,-13,1364,1424],1.16);

function dust(p:Pen,t:number) {
  if(t<0||t>2.6)return;
  const flux=new Path2D(),light=new Path2D();
  const d=new Pen(p.ctx,712003);
  for(let i=0;i<117;i++){
    const q=t-d.rnd(0,.19);
    const vx=d.rnd(-301,211),vy=d.rnd(-293,-63);
    const x=1165+q*vx,y=746+q*(vy+293*q);
    if(q>0&&(y<752||x<937))cut(i%4?flux:light,x,y,x+q*.03*vx,y+2*q);
  }
  p.line(flux,'#261422c2',3.5);p.line(light,'#e7a082bf',2.13);
}

function leap(p:Pen,f:ReelFrame) {
  const t=f.time;
  const q=t-release;
  const k=unit(q/(touch-release)),brace=reach(t,touch-.14,touch+.14,touch+.54,touch+2.9);
  const base=offset(hung(release),84*scale,407*scale,swing(release)+roll(release));
  const x=base[0]+(1165-base[0])*k+94*travel(t,touch,touch+1.11);
  const y=base[1]+(744-base[1])*(.081*k+.919*k*k);
  const angle=(swing(release)+roll(release))*(1-k)+.081*Math.sin(k*tau);
  const child:Person={...slung(t),carry:'handle',glow:0,
    near:undefined,far:{at:lerp([-84,-407],[136,-187+129*brace],ease(release,release+.87,t)),angle:-1.82+2.31*k,kind:'open'},
    bend:.16*k-.086*brace,wind:1.21-.61*k,look:-1.28+.61*brace,
    crouch:.97*brace,step:.23+3.56*ease(release,35.63,t),pace:1-ease(touch,touch+.87,t),
    mouth:.88*brace,blink:Math.max(reach(t,34.78,34.91,35.23,35.57),blink(t,34.32,35.63)),
    raise:.83-.71*ease(release,34.01,t)+.67*brace};
  const local=offset(ring(release),-base[0],-base[1]);
  const at=offset([0,0],local[0]/scale,local[1]/scale,-angle);
  const wick=lerp(offset(at,0,88),[156+22*brace,-108+58*brace],ease(release,release+.77,t));
  child.wick=wick;
  p.begin(x,y,scale,angle);
  if(k>.91) p.pool(0,1,206,19,'#0d0814de','#1e0e2000');
  drawBody(p,locate(child));p.end();
  dust(p,t-touch);
}

export function cross(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx;
  const turn=swing(t),q=travel(t,28.78,33.63,.174);
  const near=reach(t,30.18,31.49,31.73,32.46);
  const last=ease(33.54,35.84,t);
  dropLight(p,f,.061+.1*q,-.043+.25*turn,.3+.17*q,.09*Math.sin(t*1.1));
  flock(p,t,-310*turn);
  vapour(p,f,437,838,2453,562,.71);
  c.save();
  const a=hung(t);
  if(t<30.76) {
    aim(c,892,506,817,482,.83+.096*q,.084*turn);
  } else if(t<32.48) {
    const lift=f.panel?Math.max(.65,Math.min(1,(f.panel.left-f.view[0])/501)):1;
    aim(c,...a,sight(f,377,'left',f.panel?273:92),319+23*near,(1.45+.32*near)*lift,-.26*turn);
  } else {
    const tx=lerp(a,[1271,609],last);
    aim(c,...tx,sight(f,366+12*last,'left',123),336+159*last,1.29+.11*q+.55*last,.016*Math.sin(t*1.72)*(1-last));
  }
  f.blit(8);
  if(t<release) {
    suspension(p,t);carriers(p,f);
  } else {
    stay(p,t,...a,turn,1-ease(release,release+.52,t));
    leap(p,f);
  }
  c.restore();
}

