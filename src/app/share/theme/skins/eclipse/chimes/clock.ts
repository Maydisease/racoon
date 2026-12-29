import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {ease,reach} from '../../../scenery/direction';
import type {ReelFrame,Reel} from '../../../scenery/reel';
import {arrival,carriage,elevation,headstock,rails} from '../airway/haul';
import {cabinBerth,landing,belfry as tower} from '../airway/tower';
import {collapse} from '../airway/snap';
import {district} from '../airway/district';
import {bank,cinders,landingStage,neighbourhood,sky,spire,swarf} from '../airway/support';
import {machinery} from '../airway/parts';
import {scud,vespers,darkFront} from '../airway/weather';
import {rope} from './tackle';
import {raven} from '../descent/raven';
import {bloom} from '../fire';
import {ink,lerp,mix,offset,Pen,V} from '../hearth/brush';
import {Person,drawBody,locate,marks} from '../hearth/figure';
import {lantern} from '../hearth/lamp';
import {bead,gild} from '../airway/brass';
import {hall,backplate,floor,rays,gears} from './gallery';
import {pawl,rust} from './pawl';
import {chimes,warning} from './wind';
import {aviary,bird} from './nightingale';
import {Ringer,ringmaster} from './ringer';

export const bronze=[vespers,district,tower,hall,machinery,scud,backplate,aviary,darkFront];

/** The last steps off the funicular and the return to the bridge share the
 * exact tower-local deck, cable position and height of the next sequence. */
function entrance(p:Pen,f:ReelFrame,leaving=false) {
  const c=p.ctx,t=f.time;
  const q=leaving?travel(t,41.07,46,.135):travel(t,-.52,5.91,.17);
  const x=leaving?mix(153,-154,q):mix(-236,78,q);
  const step=leaving?(153-x)/29.44:(x+236)/28.16;
  const gait=leaving?reach(t,40.86,41.77,45.25,46):reach(t,-1.5,.46,4.78,5.92);
  const facing=leaving?-1:1;
  const actor:Person={role:'child',x,y:landing,t:f.seconds,height:leaving?92:88,face:facing,
    carry:leaving?'both':'handle',glow:1,wind:leaving?.51+.16*Math.cos(t*3):.49,
    raise:leaving?.09:.23+.49*ease(1,4.1,t),look:leaving?.59*(1-q):1.03-.46*q,
    pace:gait*.71,step,blink:blink(t,1.32,4.91,42.21,45.01),worry:leaving?.46:.13,smile:leaving?0:.62};
  sky(f,-25*q);
  neighbourhood(c,f,-147-76*q,-95,1.15,1);
  bank(c,f,796-391*q,866,2267,643,.58);
  if(leaving){c.save();c.globalAlpha*=q*.58;f.blit(8);c.restore();}
  c.save();
  if(leaving) {
    const px=sight(f,1262+34*q,'right',152);
    aim(c,x,landing,px,726-32*q,1.64+.58*q,-.026+.045*q);
  } else {
    const px=sight(f,381+72*q,'left',137);
    aim(c,x,landing,px,663+87*q,1.89+.53*q,.009*Math.sin(t*1.17));
  }
  spire(c,f,1,.97,-.009*Math.sin(1.39*t),.018*Math.cos(t*1.4));
  if(leaving) {
    collapse(p,{...f,time:0});
  } else {
    landingStage(c,f);headstock(c,f,arrival/27);
    c.save();c.translate(cabinBerth-arrival,landing-elevation(arrival));
    rails(c,f,arrival-852,arrival+191);
    carriage(c,f,arrival,-.003*Math.cos(t),ease(.14,1.72,t),undefined,.43);
    c.restore();
  }
  p.pool(x,landing,35,4.1,'#0b0712e6','#14091200');
  drawBody(p,locate(actor));
  c.restore();
  cinders(c,t,-94*t,-29*t,87,leaving?.72:.91);
}

function hush(p:Pen,f:ReelFrame) {
  const c=p.ctx,t=f.time,u=travel(t,5.72,11.23,.264);
  const [x,y]=track(t,[[5.72,0,377],[7.8,-47,288],[9.37,-23,178],[11.23,-7,155]]);
  sky(f);
  neighbourhood(c,f,-148+26*u,-85,1.17,.71);
  c.save();
  aim(c,x,y,sight(f,1205-139*u,'right',177),394+88*u,2.16+1.54*u,.058-.139*u);
  spire(c,f,.72,.71,.0054*Math.sin(t*1.94),.03*Math.cos(t*1.57));
  landingStage(c,f);headstock(c,f,arrival/27);
  p.pool(-39,324,231,63,'#ff973630','#f7661000');
  const s=travel(t,6.18,9.34,.26);
  raven(p,{t,x:-444+s*1046,y:267-51*Math.cos(s*9.4),scale:.39,face:1,
    phase:t*10.43,beat:.84,lift:1,tag:1,angle:.01-.27*Math.sin(s*7),look:-.14});
  c.restore();
  cinders(c,t,-112*t,-61*t,103);
}

export function chamber(p:Pen,f:ReelFrame,turn:number,bright:number,lift:number,call:number,eye:number) {
  f.blit(3);f.blit(6);
  gears(p,f,turn);
  // A stop runs back from the singing bird's tail into the pinion.
  p.line([1252,170,1336,238,1295,396,1211,468],ink,13);
  gild(p,[1252,170,1336,238,1295,396,1211,468],5.11);
  gild(p,[1254,180,1337,239,1364,409,1211,468],4.38);
  bead(p,1336,238,9.22);
  const d=turn*.84;
  const joint:V=[1205+49*Math.cos(d),278+49*Math.sin(d)];
  gild(p,[...joint,1296-35*lift,338,1221,453-8*call],6.77);
  bead(p,...joint,8);
  bead(p,1296-35*lift,338,10);
  bird(p,f,1200,451,.738,lift,call,eye,.0215*Math.sin(f.time*3.38)*bright);
  p.pool(799,774,429,31,'#180c12ba','#18101900');
}

export function roomSky(p:Pen,f:ReelFrame,bright:number) {
  const t=f.time,c=p.ctx;
  sky(f,-43*Math.cos(t*.0837));
  if(bright<1){c.save();c.globalAlpha*=1-bright;f.blit(8);c.restore();}
  neighbourhood(c,f,-263+124*Math.cos(t*.066),-217,.98,.17+bright*.76);
  bank(c,f,866-153*Math.cos(t*.11),619,2406,691,.45);
}

function tension(t:number) {
  return reach(t,25.62,26.71,27.18,27.84)*.52+
    reach(t,28.41,30.1,30.57,31.33)*.82+
    reach(t,31.68,33.72,33.75,34.16)+.16*reach(t,34.19,34.32,34.39,34.66);
}

function effort(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx;
  const load=tension(t);
  const jerk=reach(t,33.55,33.72,33.74,34.27);
  const bright=.98-.54*ease(31.22,41.39,t);
  const sway=.23+.79*ease(36.86,40.84,t);
  const meet=travel(t,11.27,17.27,.17);
  const leave=travel(t,39.19,41.36,.24);
  const x=127+373*meet-351*leave;
  const held=reach(t,34.53,35.58,36.61,37.33);
  const headTurn=reach(t,37.54,38.92,39.4,39.74);
  const child:Person={x,y:floor,height:321,t:f.seconds,role:'child',face:t>39.68?-1:1,front:headTurn*.89,reverseHead:t>38.97&&t<=39.68,
    step:(x-132)/102.72,pace:.66*reach(t,11.03,11.91,16.66,17.28)+.51*ease(39.21,40.11,t),
    wind:sway+.07*Math.cos(t*4.64),look:.74+.32*reach(t,12.06,13.47,15.27,16.47)
      -.98*reach(t,20.89,22.54,23.58,25.13)-.41*load-1.81*reach(t,34.08,35.43,35.76,36.83)-.91*headTurn,
    blink:blink(t,12.22,15.57,17.43,19.36,22.24,24.53,26.73,29.17,33.71,35.58,37.17,39.06,40.89)+.84*jerk+.78*reach(t,35.16,35.45,35.8,36.14),tear:ease(34.52,36.98,t),
    raise:.34+.33*meet,glow:1,carry:'both',smile:.58*reach(t,12.2,14.93,20.14,22.5),
    tearFlow:ease(35.16,37.94,t),
    bend:.071*meet-.28*load+.15*ease(33.94,34.1,t)-.21*ease(34.11,34.41,t),
    mouth:.56*load+.64*jerk,worry:.29+.66*ease(28.68,34.51,t)-.47*ease(36.39,38.91,t),
    warmth:.77-.42*reach(t,21.44,22.94,37.63,38.8),surprise:jerk,
    crouch:Math.max(.41*load+.47*reach(t,33.78,34.14,35.04,36.25),
      reach(t,21.38,23.08,23.47,24.93),reach(t,36.8,37.82,38.26,39.13))};
  const sit=reach(t,21.51,23.09,37.83,39.13);
  const lampHome:V=[642,floor-27.5];
  if(sit>0)child.wick=lerp(marks(locate(child)).wick,lampHome,sit);
  if(t>39.2) {
    // Keep the light in both hands through the pivot, independent of the
    // sign of the face. Do not mirror it across the child in one frame.
    const hold=marks(locate(child)).wick;
    const start=marks(locate({...child,face:1})).wick;
    const end=marks(locate({...child,face:-1})).wick;
    child.wick=[mix(start[0],end[0],ease(39.28,40.08,t)),hold[1]+19*reach(t,39.27,39.67,39.76,40.22)];
  }
  const anchor:V=[606,272];
  const rattle=.68*Math.sin(t*16.11)*load+1.56*Math.cos(t*27)*jerk;
  const haul=load*87+rattle;
  const pay=reach(t,20.43,23.77,33.86,34.71);
  const axisX=604-13*load+1.84*Math.sin(t*4)+rattle
    +12*Math.sin(t*4.41)*reach(t,20.61,21.6,23.15,24.6);
  const point=(h:number):V=>[mix(anchor[0],axisX,(h-anchor[1])/474),h];
  const grabbing=reach(t,23.59,25.29,33.73,34.23);
  if(t>23.06&&t<37.9) {
    child.carry='none';child.glow=0;
    const hold=marks(locate({...child,carry:'both'})).wick;
    const take=reach(t,23.08,23.76,36.48,37.88);
    const right=lerp([hold[0]-17,hold[1]+22],[x+14,688],take);
    const left=lerp([hold[0]+16,hold[1]+26],[x+34,669],take);
    const cable={radius:7.605,tilt:Math.atan2(anchor[0]-axisX,474)};
    const first=reach(t,23.32,24.92,33.79,34.29);
    const press=.53+.47*load+.14*jerk;
    child.near={kind:grabbing>.84?'hawser':'open',at:lerp(right,point(543+haul),grabbing),
      angle:(-.27+.19*load)*grabbing+.71*(1-grabbing),pressure:ease(.84,.994,grabbing)*press,
      cable,elbow:[x+32-14*load,591+49*load],guide:.76*grabbing};
    child.far={kind:first>.84?'hawser':'open',at:lerp(left,point(502+haul),first),
      angle:(-.5+.16*load)*first+.54*(1-first),pressure:ease(.84,.99,first)*press,cable};
  }
  const oldX=918-98*travel(t,14.09,19.18)+55*ease(21.32,24.34,t)-133*reach(t,33.74,35.42,36.85,39.27);
  const listen=reach(t,14.22,15.88,19.59,21.37);
  const explain=reach(t,18.94,20.46,22.36,24.13);
  const help=reach(t,33.84,35.3,36.36,38.13);
  const actor:Ringer={t:f.seconds,x:oldX,y:floor,scale:.813,face:-1,
    wind:sway,pitch:.12+.21*listen-.21*explain+.24*help,
    bow:.13+.18*listen+.16*explain+.18*help,heat:.13+.87*meet-.42*sit,
    smile:.73*reach(t,16.17,17.93,20.81,22.7)+.32*help,open:.31*explain*(1+Math.cos(t*9.37)),
    crouch:.18*listen+.54*help,step:(918-oldX)/154,pace:.43*reach(t,14.11,14.56,18.63,19.23)};
  const fail=reach(t,34.21,35.44,36.29,37.34);
  const reachOut=reach(t,17.24,18.67,20.8,22.3);
  const finger=lerp(lerp([oldX-48,616],[655,505],reachOut),[623,359],explain);
  const crown=marks(locate(child)).head;
  const pat=offset(crown,29-19*held,-52.6+2.04*Math.sin(t*8.73));
  actor.grip={at:lerp(finger,pat,fail),angle:.94-.89*reachOut-.98*explain+.78*reachOut*explain-.88*help,
    kind:explain>.59?'point':help>.41?'shield':reachOut>.71?'open':'rest'};
  actor.far={at:lerp([oldX-82,612],[oldX-102,389],listen),kind:listen>.5?'open':'rest',angle:1.21-2.19*listen};
  const turn=.193*load+.0023*rattle+pay*.23;

  roomSky(p,f,bright);
  c.save();
  const [fx,fy,px,py,z,roll]=camera(f);
  aim(c,fx,fy,px+jerk*Math.sin(t*42)*7,py+jerk*Math.cos(t*38)*6,z,roll+.014*jerk*Math.sin(t*29));
  // A slipping tooth catches once, then lets the head sink back. On the
  // second visit the same mechanism completes the motion.
  const spring=reach(t,19.85,20.48,20.66,21.14);
  const catchAgain=reach(t,21.13,21.29,21.33,21.56);
  const attempt=spring+.23*catchAgain;
  const iris=reach(t,20.04,20.54,20.68,21.04)+.16*catchAgain;
  const beak=reach(t,20.27,20.61,20.7,20.92);
  chamber(p,f,turn+.039*attempt,bright,.01+.32*load+.37*attempt,.29*jerk+.54*beak,.39*jerk+.69*iris);
  pawl(p,load,0,jerk*Math.sin(t*42));rust(p,t-33.77,.74);
  chimes(p,t,.04+.83*ease(36.94,40.11,t));
  const base:V=point(379+284*pay+haul);
  rope(p,anchor,base,15.21,haul+284*pay,.27*load+.11*Math.sin(t*2.34));
  p.pool(oldX,floor,171,21,'#0e0914dc','#11071300');
  if(!help)ringmaster(p,actor);
  p.pool(x,floor,132,13,'#120a13ef','#120b1300');
  drawBody(p,locate(child));
  if(help)ringmaster(p,actor);
  if(child.carry==='none') {
    p.pool(643,floor,104,21,'#ff912c91','#b14c1700');
    p.begin(...lampHome,321/440);lantern(p,f.seconds,1);p.end();
  }
  for(const [j,s] of [[26.72,14],[30.05,29],[33.68,77]]) {
    swarf(c,t-j,781,244,-68,56,.89,s);
    swarf(c,t-j-.19,1205,278,41,76,.63,s);
    bloom(c,781,244,131,reach(t,j-.23,j,j+.09,j+.63)*s/127);
  }
  rays(p,t,.54*bright,t*.22);
  warning(p,f);
  c.restore();
  cinders(c,t,-41*t,-43*t,71,.5*bright);
}

function camera(f:ReelFrame) {
  const t=f.time;
  const right=(x:number,r=163)=>sight(f,x,'right',r);
  const left=(x:number,r=165)=>sight(f,x,'left',r);
  if(t<15.53) {
    const u=travel(t,11.2,15.62);
    return [179+202*u,536,left(269+148*u),517,1.093+.19*u,.013-.022*u];
  }
  if(t<19.55) {
    const u=travel(t,15.46,19.63);
    const z=2.46+.69*u;
    if(f.panel) {
      const zoom=2.94+.47*u;
      return [435+78*u,504,left(262+59*u),635-49*u,zoom,.011-.027*u];
    }
    return [739-44*u,405,1083-57*u,387+12*u,z,.026-.041*u];
  }
  if(t<22.24) {
    const u=travel(t,19.54,22.28);
    if(f.panel){
      const room=f.view[0]+f.view[2]-f.panel.right;
      const z=Math.max(1.33,Math.min(2.6,(room-22)/258));
      return [1218-26*u,391,f.panel.right+room*.5,469-17*u,z*(.98+.13*u),.032-.048*u];
    }
    return [1202-5*u,391,916+47*u,452-19*u,2.79+.54*u,.048-.067*u];
  }
  if(t<25.17) {
    const u=travel(t,22.12,25.19);
    return [579,694-119*u,left(443-63*u),674-164*u,2.54-.62*u,.02*u];
  }
  if(t<31.36){
    const u=travel(t,25.13,31.42);
    return [546,542,left(331+28*u),491,1.84+.49*u,-.023+.051*u];
  }
  if(t<34.19) {
    const u=travel(t,31.31,34.27);
    return [770+14*u,242-4*u,left(351+18*u),441,3.82+.89*u,.079-.17*u];
  }
  if(t<37.91) {
    const u=travel(t,34.15,37.97);
    return [527,526,left(379-66*u),488-44*u,2.73+.69*u,-.027+.047*u];
  }
  if(t>39.68) {
    const k=travel(t,39.68,41.43);
    return [375-253*k,583,right(1328-111*k),516,2.16+.45*k,.031-.043*k];
  }
  const u=travel(t,37.87,41.31);
  return [525-141*u,512,left(404-111*u),421+135*u,1.62-.41*u,.017-.05*u];
}

export const belfry:Reel={
  layers:bronze,
  draw(c,f){
    const t=f.time,p=new Pen(c,5277);
    if(t<5.73)entrance(p,f);
    else if(t<11.23)hush(p,f);
    else if(t<41.22)effort(p,f);
    else entrance(p,f,true);
  },
};

