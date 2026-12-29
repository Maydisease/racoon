import {Point,aim,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach} from '../tram/art';
import {swimmer} from '../tram/swimmer';
import {hand,finger} from '../post/hands';
import {envelope} from './mail';
import {letter} from './dive';
import {clockwork,start,telegram} from './escapement';
import {awaken} from './rotunda';
import {bank} from './piers';
import {fish,stream} from './shoal';
import {breath,shafts,silt} from './light';
import {over} from './over';

export function hall(c:Brush,f:ReelFrame,dx:number,dy:number,z:number,roll:number,on=0) {
  c.save();
  aim(c,793,496,793+dx,496+dy,z,roll);
  f.blit(0);
  awaken(c,f.time,on);
  c.restore();
}

function frame(c:Brush,f:ReelFrame,x:number,y:number,px:number,py:number,z:number,
               roll:number,wheels=true) {
  c.save();
  aim(c,x,y,px,py,z,roll);
  clockwork(c,f,wheels);
  c.restore();
}

function enter(c:Brush,f:ReelFrame) {
  const t=f.time,u=travel(t,-.04,6.04,.24);
  const d=travel(t,-.93,4.71);
  hall(c,f,123-192*u,73-97*u,1.024+.081*u,-.056+.069*u);
  stream(c,f,3,t,{size:31,n:94,from:[-219,458],to:[1871,121],bend:-83,width:284,
    pace:.133,style:2});
  const tx=sight(f,1231-136*u,'right',198);
  const ty=381-109*u,scale=.39+.51*u;
  frame(c,f,0,0,tx,ty,scale,-.051+.082*u);
  shafts(c,t,821,.91);
  const [rx,ry]=track(t,[[0,1033,424],[1.57,1187,396],[3.92,861,551],[5.95,735,624]]);
  fish(c,f,3,t,rx,ry,55+61*u,-.43+.49*Math.sin(t*2.13),-1,0);
  const gap=f.panel?f.panel.left-f.view[0]:1660;
  const ax=f.panel?f.view[0]+gap*(.224+.22*u):sight(f,214+254*u,'left',123);
  const ay=338+126*u+36*Math.cos(t*2.16);
  const h=(812-429*u)*Math.min(1,gap/806);
  const p=swimmer(c,t,ax,ay,h,{mode:'crawl',angle:.11+.14*u,turn:.15,
    phase:.59*t,look:-.52,reach:1,grip:1,
    target:{x:ax+.27*h,y:ay+.16*h},
    held:(ctx,at)=>letter(ctx,at,h*.216,-.26,1.09),
    farTarget:{x:ax+.476*h,y:ay+.063*h},farGrip:1,
    farHeld:(ctx,at)=>envelope(ctx,at.x+.067*h,at.y-.047*h,.18*h,-.23+.16*Math.cos(3*t),.44,t)});
  breath(c,t,p.mouth.x,p.mouth.y,h/666,34,-146);
  // The two jambs sweep in opposite directions at the entrance. Keep
  // them between us and the glass dome for a sense of depth.
  bank(c,f,4,21-757*d,-861+243*u,1.43);
  bank(c,f,4,1347+831*d,-741+251*u,1.53,-1);
  stream(c,f,3,t,{size:93,n:47,from:[-316,1071],to:[1812,677],bend:-123,width:201,
    style:0,pace:.158,avoid:{x:ax+.21*h,y:ay,radius:h*.39}});
  silt(c,t,-547*u,511*u);
}

function notice(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,5.91,10.24,.31);
  hall(c,f,124-274*k,-131*k,1.29+.24*k,.037*k);
  const target=f.panel?sight(f,1237,'right',220):973;
  const z=(1.17+.92*k)*(f.panel?.887:1);
  frame(c,f,-149*k,23+257*k,target+(f.panel?51:0),337+97*k,z,-.069+.071*k);
  breath(c,t,target-324,987,1.87,33,81);
  const x=sight(f,331+77*k,'left',141);
  const y=493+66*k+19*Math.sin(t*2.11);
  over(c,t,x,y,1.27+.412*k,-.28+.53*k);
  breath(c,t,x+116,y+71,1.61,23,97);
  shafts(c,t,1081,.63);
  silt(c,t,-712*k,-401*k);
}

/** He follows the crease across the varnish. For a moment his finger
 * meets his father's at the wing of the small aeroplane. */
function picture(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,10.21,15.47,.29);
  hall(c,f,43,0,1.4,0);
  const [viewX]=f.view;
  const right=f.panel?f.panel.right:0;
  const w=f.panel?(1586-viewX-right):1117;
  const z=Math.min(5.74,w/203)*(.863+.127*k);
  const x=f.panel?(1586-viewX+right)*.5:766-42*k;
  const y=471+52*k;
  const a=.047+.067*k;
  c.save();
  aim(c,-179,304,x,y,z,a);
  clockwork(c,f,!!f.panel);
  f.blit(5);
  c.translate(-179,304);c.rotate(-.125);
  const light=reach(t,11.1,13.27,13.83,15.47);
  glow(c,4,13,171,'#ffb04c',.46*light);
  const b=kit(c);
  const dx=-144+227*k;
  b.mask([-88,-61,88,-61,88,58,-88,58],()=>{
    b.fill([dx,-71,dx+21,-71,dx-31,68,dx-62,68],
      b.wash(-81,-46,17,46,'#fffecd2f','#fff9d510'));
  });
  c.restore();
  const [fx,fy]=track(t,[[10.18,-187,224],[11.22,-44,74],[11.95,-7,28],[12.84,31,14],
    [13.44,33,12],[14.32,7,32],[15.48,219,298]]);
  const r=a-.125;
  const pt:Point=[x+z*(fx*Math.cos(r)-fy*Math.sin(r)),y+z*(fx*Math.sin(r)+fy*Math.cos(r))];
  finger(c,pt,.669*z,-.19+.44*k,-1,light,true);
  breath(c,t,x+76*z,y+61*z,z*.164,19,-112);
  shafts(c,t,636,.39);
  silt(c,t,-81*k,-43*k,.56);
}

function post(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,15.46,20.61,.31);
  const down=ease(18.71,20.58,t);
  const gap=f.panel?f.panel.left-f.view[0]:1288;
  const z=Math.min(gap/215,4.24)*(.88+.131*k);
  const tx=f.panel?(f.panel.left+f.view[0])*.5:753+101*k;
  const ty=304-154*down+32*k;
  const r=-.032+.065*k;
  hall(c,f,-143,33,1.31,.021);
  c.save();
  aim(c,0,255,tx,ty,z,r);
  clockwork(c,f,!!f.panel);
  const [x,y]=track(t,[[15.41,83,517],[16.53,16,357],[17.18,-5,321],
    [17.79,0,298],[18.69,0,264],[19.16,0,203]]);
  const lift=ease(15.53,17.92,t),letGo=ease(18.16,19.98,t);
  const turn=-.27+.27*lift;
  const w=136-7*lift,bank=.28-.13*lift;
  const at:Point=[x+49+73*letGo,Math.max(282,y+34)+271*letGo];
  const size=.283;
  hand(c,at,size,-.23+letGo*.83,-1,false,false,true);
  if(t<19.23) {
    c.save();
    c.beginPath();c.rect(-284,253,565,519);c.clip();
    envelope(c,x,y,w,turn,bank,t,1,.39*lift);
    c.restore();
  }
  hand(c,at,size,-.23+letGo*.83,-1,true,false,true);
  c.restore();
  silt(c,t,116*k,-89*k);
  breath(c,t,tx-76*z,ty+14,.63,18,-46,.67,ease(17.81,18.74,t));
  shafts(c,t,763,.32);
}

function tapping(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,20.44,24.61);
  const gap=f.panel?f.panel.left-f.view[0]:1570;
  const x=f.panel?(f.panel.left+f.view[0])*.5:911-74*k;
  const h=f.panel?Math.min(5.41,gap/184):5.07+1.09*k;
  hall(c,f,-83,-14,1.24,.071);
  c.save();
  aim(c,0,353,x,462-61*k,h,-.028+.043*k);
  clockwork(c,f,!!f.panel);
  const q=telegram(t);
  const appear=ease(20.41,start-.073,t);
  const leave=ease(23.99,24.71,t);
  const air=1-q;
  const fingers:Point=[6+132*(1-appear)+15*air+76*leave,
    346+219*(1-appear)+15*air+137*leave+q*4];
  glow(c,0,353,51,'#ffad53',q*.49);
  finger(c,fingers,.339,.37-.067*q+.095*Math.sin(t*3),-1,q,true);
  c.restore();
  silt(c,t,91*k,-91*k,.49);
  shafts(c,t,762,.21);
  for(const dt of [0,.72,1.46]){
    const u=t-start-dt;
    if(u>0&&u<1.26)breath(c,t,x+31*h,458-.16*h-u*263,.41,11,-36,.63,reach(u,0,.26,.64,1.26));
  }
}

function tick(c:Brush,f:ReelFrame) {
  const t=f.time;
  const u=travel(t,24.34,27.77,.37);
  const j=reach(t,24.33,24.52,24.6,24.91);
  const x=f.panel?sight(f,1252,'right',217):759+136*u;
  const z=(f.panel?1.59:2.94)+1.31*(1-u);
  hall(c,f,0,91,1.19,.063,ease(24.91,27.52,t));
  frame(c,f,0,-101*(1-u),x,447+41*u+9*j*Math.sin(53*t),z,-.066+.118*u);
  breath(c,t,x-117*z,631,1.83,48,-139,1.07);
  breath(c,t,x+87*z,769,2.23,37,154,.79);
  shafts(c,t,1057,.52+.46*u);
  silt(c,t,359*u,-612*u);
}

export function dispatch(c:Brush,f:ReelFrame) {
  const t=f.time;
  if(t<5.94)enter(c,f);
  else if(t<10.24)notice(c,f);
  else if(t<15.46)picture(c,f);
  else if(t<20.55)post(c,f);
  else if(t<24.36)tapping(c,f);
  else tick(c,f);
}
