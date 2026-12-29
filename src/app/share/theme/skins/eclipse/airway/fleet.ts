import {ease,reach,unit} from '../../../scenery/direction';
import {Brush,randomStream} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {cut} from '../citadel/plate';
import {bloom} from '../fire';
import {Pen,Sign,V} from '../hearth/brush';
import {tau} from './brass';
import {berths} from './district';
import {wake} from './fabric';
import {boatFlags} from './ferry';
import {votive} from './offerings';
import {part} from './parts';

const dice=randomStream(81537);
const patterns=[
  ['galley','barge','skiff','kite','cup'],
  ['galleyMid','bargeMid','skiffMid','kiteMid','cupMid'],
  ['galleyFar','bargeFar','skiffFar','kiteFar','cupFar'],
] as const;
interface Hull {
  x:number;y:number;z:number;angle:number;
  kind:number;face:Sign;phase:number;light:number;
  width?:number;
}

/** The same lantern glass is seen at hundreds of different depths.
 * Store its falloff once, but keep size, brightness and phase per flame.
 * Large close-ups still evaluate the gradient at the camera resolution. */
function lanternLight() {
  const sheet=document.createElement('canvas');
  const r=192;
  sheet.width=sheet.height=2*r;
  const brush=sheet.getContext('2d');
  if(!brush)return null;
  bloom(brush,r,r,r,1);
  return {
    draw(c:Brush,x:number,y:number,radius:number,alpha:number) {
      if(radius>r)return bloom(c,x,y,radius,alpha);
      const base=c.globalAlpha;
      c.globalAlpha=base*Math.min(1,alpha);
      c.drawImage(sheet,x-radius,y-radius,radius*2,radius*2);
      c.globalAlpha=base;
    },
    destroy(){sheet.width=0;},
  };
}

function convoy(p:Pen,f:ReelFrame,row:Hull[]):void {
  const c=p.ctx;
  const glow=f.surfaces?.get(lanternLight)?.draw??bloom;
  row.sort((a,b)=>a.z-b.z);
  // In the last mile there is just enough light to resolve a curved keel,
  // a broken reflection and one flame per craft. They taper into the haze,
  // rather than stacking a column of identical white crosses at infinity.
  const distant=[0,1,2,3].map(()=>({bow:new Path2D(),hull:new Path2D(),
    lamp:new Path2D(),rig:new Path2D(),spark:new Path2D()}));
  let i=0;
  for(;i<row.length&&row[i].z<.067;i++){
    const {x,y,z,phase,angle,face,kind,light,width=1}=row[i];
    if(light<.03||z<.002)continue;
    const d=unit(light*(.61+.39*ease(.012,.059,z)));
    const {hull,bow,lamp,rig,spark}=distant[Math.min(3,Math.floor(4*d))];
    const h=Math.max(.58,47*z);
    const l=h*width*(kind<2?2.5:2.2),s=angle*l;
    hull.moveTo(x-l,y-s-.44*h);
    hull.quadraticCurveTo(x,y+.27*h,x+l,y+s-.48*h);
    hull.quadraticCurveTo(x,y+2.3*h,x-l,y-s-.44*h);
    bow.moveTo(x-l,y-s-.52*h);
    bow.quadraticCurveTo(x,y+.21*h,x+l,y+s-.51*h);
    const r=h*(.36+.087*Math.cos(f.seconds*3.1+phase));
    lamp.rect(x-.47*h,y-1.37*h,.92*h,1.13*h);
    if(kind<2 && z>.029){
      cut(rig,x-.65*l*face,y,x-.59*l*face,y-2.23*h);
      lamp.rect(x+.46*l*face,y-h,.55*h,.72*h);
    }
    if(d>.4 && phase<1.87) {
      cut(spark,x-h,y-h,x+1.51*h,y-1.02*h);
      if(z>.02)glow(c,x,y-h,h*5.6,.41*d);
    }
    if(phase>3.1)cut(spark,x-l*face,y,x-(l+4*r)*face,y+2*r);
  }
  c.save();
  const opacity=c.globalAlpha;
  for(let bucket=0;bucket<distant.length&&i;bucket++){
    const g=distant[bucket];
    c.globalAlpha=opacity*(.21+.19*bucket);
    p.fill(g.hull,'#401830');
    p.line(g.rig,'#4c1724',.91);
    p.line(g.bow,'#ffbb46',.92);
    p.fill(g.lamp,'#fff5bf');
    p.line(g.spark,'#ffe498',.82);
  }
  c.restore();
  for(;i<row.length;i++){
    const {x,y,z,kind,light,angle,face,phase,width=1}=row[i];
    const t=f.seconds+phase;
    const k=(kind<2?1:1.77)*z;
    if(z>.38)wake(c,t,24,x-99*z*face*width,y-13*z,-211*z*face,31*z,z*1.88);
    p.begin(x,y,k,angle,face);
    c.scale(width,1);
    c.globalAlpha*=unit(light)*(.53+.47*ease(.045,.37,z));
    if(z>.18)glow(c,0,-26,161,light*.33);
    if(z>.75&&kind>=2)votive(c,t,kind-2,false);
    else part(c,f,patterns[z>.61?0:z>.233?1:2][kind]);
    if(kind<2&&z>.107){
      c.save();
      c.globalAlpha*=ease(.107,.15,z);
      boatFlags(p,t,kind+1);
      c.restore();
    }
    if(z>.14) {
      const flare=.21+.097*Math.cos(4.28*t);
      if(kind<2){
        glow(c,112,-71,81,flare+.21);
        glow(c,-92,-68,82,flare+.24);
      }else glow(c,3,-21,43,flare);
    }
    p.end();
  }
}

const starts=berths.map(({x,y,phase},i)=>{
  const delay=Math.hypot((x-1250)*.76,y-305)/1280+phase*.044;
  return {x,y,kind:i%7===0?i%2:2+(i%3),phase:tau*dice(),on:10.31+4.87*delay+1.82*dice(),
    speed:.72+.44*dice(),z:.041+.19*dice()**2,drift:63+315*dice()};
});

/** House lamps leave the existing warm windows, rise over the roofs and
 * catch the lateral current. Their discrete wakes have the wind's direction. */
export function lift(p:Pen,f:ReelFrame):void {
  const t=f.time,ships:Hull[]=[];
  for(const h of starts){
    const q=(t-h.on)*h.speed;
    if(q<0||q>14)continue;
    const release=ease(0,.74,q);
    const drift=ease(.81,8.41,q);
    const rise=ease(-.17,7.93,q);
    const dx=h.drift*drift*1.52;
    const x=h.x+dx+Math.sin(q*2.34+h.phase)*9.3*release;
    const y=h.y-39*release-rise*(417+h.z*960)-27*Math.max(0,q-6.39)
      +.26*h.drift*Math.cos(q*.71+h.phase)*drift;
    if(x>1850||x<-238||y< -61)continue;
    const z=h.z*(.38+.76*rise+.28*drift)*release;
    const light=reach(q,0,.61,11.5,13.9);
    const angle=.078*Math.cos(h.phase+t*2.24)-.18*drift;
    if(light>0)ships.push({x,y,z,kind:h.kind,light,angle,phase:h.phase,face:1,
      width:.64+.35*drift+.074*Math.cos(h.phase+.72*t)});
  }
  convoy(p,f,ships);
}

// The landing sites are BELOW the eclipse among the far towers. Each
// starting point is where the camera crosses a lane at unit depth. The
// crossings fan out around two switchbacks, like the bridges underneath.
const streams=[
  [-153,913,1.38,.397,.239,1],
  [-124,558,.91,.318,.217,1],
  [-122,221,.87,.295,.189,1],
  [-135,-127,.76,.304,.217,1],
  [382,-225,.47,.281,.196,1],
  [1751,824,.37,.305,.212,-1],
  [-86,1291,.58,.27,.183,1],
] as const;
const parcels=streams.map(([x,y,size,space,speed,bank],lane)=>{
  const lots=Array.from({length:76},(_,j)=>({
    along:space*(j+.14*dice())+.17*dice(),
    dx:dice()*48-24,dy:dice()*68-34,phase:dice()*tau,
    z:size*(.79+.39*dice()),kind:((j*7+3*lane)%17>=9&&lane!==0)?2+(j%3):(j+lane)%2,
  }));
  const dockX=[-114,52,-36,-68,-125,223,162][lane];
  const dockY=[297,231,219,151,187,212,291][lane];
  return {x,y,bank,speed,lots,dockX,dockY};
});

/** A river seen from beside the ships. The camera may turn around the same
 * axis as the procession, or sail faster than all the surrounding craft. */
export function river(p:Pen,f:ReelFrame,sun:V,spread:number,pace:number,lean=0,
                      between?:()=>void):void {
  const [sx,sy]=sun;
  const t=f.time;
  const ships:Hull[]=[],below:Hull[]=[];
  for(const lane of parcels){
    const endY=sy+(lane.y-sy)*spread+lean;
    const distance=lane.speed*pace;
    const face=lane.x<sx?-1:1;
    for(const b of lane.lots){
      const d=b.along-distance;
      if(d<.71||d>7.48)continue;
      const depth=1/(d*d);
      const z=b.z*depth,phase=b.phase;
      const vx=lane.x-sx+b.dx;
      const ripple=Math.cos(vx*.038+t*1.81+phase)*19;
      const near=unit(depth),far=1-near;
      const bow=Math.sin(5.36*depth+.17*phase+t*.14)*lane.bank*292*near*far;
      const x=sx+vx*depth+(lane.dockX+.59*b.dx)*far+22*Math.sin(phase+t*.46)*depth;
      const y=sy+(endY-sy+b.dy+ripple)*depth+bow+(lane.dockY+.28*b.dy)*far;
      // The first turn shows the prow, the second the long side of the cabin.
      const width=.56+.36*near+.124*Math.sin(phase+depth*5.3+t*.43);
      if(x< -211*z||x>1586+211*z||y< -115*z||y>992+212*z)continue;
      const light=ease(0,2.93,7.48-d)*(.97+.048*Math.sin(phase+t*3.8));
      const angle=.03*lane.bank+.11*Math.sin(phase+2.14*t)
        +(1-unit(depth))*.18*lane.bank;
      const ship:Hull={x,y,z,face,kind:b.kind,angle,light,phase,width};
      // Some boats break through the crest inside the shot. Their lights
      // fade out of the vapour before the gunwale itself becomes clear.
      if(!between || z>=.271)ships.push(ship);
      else if(z<=.198)below.push(ship);
      else {
        const emerged=ease(.198,.271,z);
        below.push({...ship,light:light*(1-emerged)});
        ships.push({...ship,light:light*emerged});
      }
    }
  }
  if(between){
    convoy(p,f,below);
    between();
  }
  convoy(p,f,ships);
}

/** Slower boats cross the tracking shot in loose groups. Stagger their
 * launch points along the elevated roads, leaving space ahead of the
 * child's lamp and a path through the flock for the bird. */
function traffic(strips:number[][],seed:number){
  const rnd=randomStream(seed);
  return strips.flatMap(([altitude,size,space,speed],i)=>{
    const n=Math.ceil(2134/space);
    const offset=rnd()*n;
    return Array.from({length:n},(_,j)=>({
      start:(j+offset+rnd()*.56)*space,
      track:n*space,altitude:altitude+(rnd()-.5)*79,speed,
      phase:rnd()*tau,z:size*(.44+.56*rnd()),kind:(i*11+j*7)%5,
    }));
  });
}

const horizon=traffic([
  [117,.19,135,81],[239,.22,162,117],[359,.14,151,97],
  [527,.23,157,136],[671,.29,143,152],[779,.17,93,116],
],89134);
const high=traffic([
  [97,.18,93,108],[188,.29,146,143],[734,.27,117,170],[841,.11,87,98],
],45928);
const close=traffic([
  [231,.61,397,246],[877,.84,414,337],
],735854);

export function crossing(p:Pen,f:ReelFrame,near=false):void {
  const t=f.time;
  const row:Hull[]=[];
  const lanes=near?close:t<35.57?high:horizon;
  for(const {start,track,altitude,speed,phase,z,kind} of lanes){
    const x=(start+speed*(t-14))%track-268;
    if(x< -196*z||x>1586+196*z)continue;
    const around=ease(459,1011,x);
    const avoid=near?0:altitude<485?-161:244;
    const angle=.12*Math.cos(phase+t*2.11);
    const y=altitude+Math.cos(phase+t*.97)*19+around*avoid
      +Math.sin(x*.0049+phase*.27)*33;
    row.push({x,y,z,angle,kind,face:1,phase,light:1,width:.87+.13*Math.cos(phase+t*.41)});
  }
  convoy(p,f,row);
}
