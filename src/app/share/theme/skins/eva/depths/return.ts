import {aim,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach} from '../tram/art';
import {paperPlane} from '../letter';
import {swimmer} from '../tram/swimmer';
import {hall} from './dispatch';
import {cascade,plume,well} from './fountain';
import {letter} from './dive';
import {clockwork} from './escapement';
import {bank} from './piers';
import {fish,stream} from './shoal';
import {breath,shafts,silt,under} from './light';
import {manta} from './manta';
import {hands} from './dial';
import {lanterns} from './station';

function sound(c:Brush,f:ReelFrame) {
  const t=f.time,d=t-27.63;
  const u=travel(t,27.53,33.94,.32);
  const flare=ease(27.61,31.24,t);
  const pan=91-142*u,dy=-104+226*u,z=1.34-.37*u;
  hall(c,f,pan,dy,z,0,.28+.72*ease(27.73,30.41,t));
  cascade(c,f,false,d+.13,pan,dy,z);
  const x=sight(f,1141+144*u,'right',221);
  well(c,t,873,69+dy,341+94*u,flare);
  c.save();
  const r=.981-.387*u;
  aim(c,0,0,x,247+397*u,r,-.015-.124*u);
  clockwork(c,f);
  c.restore();
  const [mx,my]=track(t,[[27.64,591,581],[29.92,517,609],[32.76,279,658],[34.11,216,741]]);
  const bx=sight(f,mx,'left',194),h=456-149*u;
  const by=my+31*Math.sin(t*2.53);
  const boy=swimmer(c,t,bx,by,h,{mode:'float',angle:-1-.39*u,turn:.36,
    reach:1,grip:1,look:-.09-.24*u,phase:.49*t,target:{x:bx+.26*h,y:by-.07*h},
    held:(ctx,p)=>letter(ctx,p,h*.249,-.61+.29*Math.sin(1.82*t),1.41)});
  breath(c,t,boy.mouth.x,boy.mouth.y,h/461,27,-96);
  for(const side of [-1,1])breath(c,t,x+side*r*241,851,r*1.38,47,side*64,.74);
  cascade(c,f,true,d+.13,pan,dy,z);
  stream(c,f,3,t,{n:57,from:[-181,1178],to:[1784,342],width:282,bend:-136,pace:.2,
    size:46,avoid:{x:bx,y:by-91,radius:201},alpha:.76});
  well(c,t,873,73+dy,256,.33*flare);
  shafts(c,t,831,.51);
  silt(c,t,-73*u,611*u);
}

function open(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,33.83,37.89,.23);
  const u=ease(34.27,35.97,t);
  const gain=travel(t,35.96,37.87,.47);
  hall(c,f,143-244*k,-111+231*k,1.464-.34*k,-.047+.073*k,1);
  const z=449+136*k;
  well(c,t,1181,14,z,1);
  const water={root:1442,tip:976,width:449,turns:1.02,phase:t-33,size:167,n:186};
  plume(c,f,false,water);
  const gap=f.panel?f.panel.left-f.view[0]:1512;
  const bx=f.panel?f.view[0]+(.183+.08*k)*gap:sight(f,292+161*k,'left',176);
  const by=(f.panel?694-149*k:819-214*k)+16*Math.sin(t*1.94);
  const h=(1340-471*k)*Math.min(1,gap/962);
  const wrist={x:bx+h*(.329+.162*u-.391*gain),y:by-h*(.041+.237*u-.294*gain)};
  const size=h*.206;
  const tilt=-.44-.15*u;
  const bank=1.36+.11*Math.cos(t*2.39);
  const boy=swimmer(c,t,bx,by,h,{turn:.32,mode:'float',angle:-1.39+.19*u-.31*gain,
    look:.28-.32*u-.49*gain,grip:1-ease(35.58,36.16,t),target:wrist,reach:1,phase:t*.34,
    held:t<36.31?(ctx,p)=>letter(ctx,{x:mix(p.x,1221,gain),y:mix(p.y,-171,gain)-112*Math.sin(gain*3.14),angle:0},
      mix(size,118,gain),tilt-.82*gain,bank+gain*2.91):undefined});
  if(t>=35.93) {
    const px=mix(boy.hand.x,1221,gain);
    const py=mix(boy.hand.y,-171,gain)-112*Math.sin(gain*3.14);
    if(t>=36.31)letter(c,{x:px,y:py,angle:0},mix(size,118,gain),tilt-.82*gain,bank+gain*2.91);
    glow(c,px,py,261,'#fffacf',.39*Math.sin(gain*Math.PI));
  }
  breath(c,t,boy.mouth.x,boy.mouth.y,h/797,43,-144);
  plume(c,f,true,{...water,keepClear:{x:boy.hand.x,y:boy.hand.y,r:297}});
  stream(c,f,3,t,{n:28,size:69,from:[-184,919],to:[1826,87],width:186,pace:.19,bend:161,
    avoid:{x:boy.head.x,y:boy.head.y,radius:h*.25}});
  shafts(c,t,1101,.71);
  silt(c,t,-103*k,541*k);
}

/** Back outside. The red second hand has travelled the same number of
 * seconds as the one on the counter. The ray turns into the current. */
function exterior(c:Brush,f:ReelFrame) {
  const t=f.time,u=travel(t,37.74,41.89,.23);
  under(c,f,{layer:7,depth:.083+.1*u,pan:118-131*u,bright:1.19});
  bank(c,f,8,-167-227*u,71+293*u,1.18);
  bank(c,f,9,-212-368*u,146+425*u,1.13);
  const gap=f.panel?f.panel.left-f.view[0]:1586;
  const left=f.panel?f.view[0]+.597*gap:0;
  const limit=f.panel?Math.min(.8,gap/782):1;
  const vortex={root:909-173*u,tip:f.panel?left:482+187*u,width:423,turns:1.43,phase:t-33,size:81,n:201};
  plume(c,f,false,vortex);
  well(c,t,581,1,269,.77);
  const x=sight(f,1211+112*u,'right',171);
  c.save();
  aim(c,1259,224,x,371+231*u,1.18-.32*u,.084-.063*u);
  f.blit(10);
  const passed=t-24.33;
  hands(c,609+passed/60,passed-.84,1);
  lanterns(c,t,1);
  c.restore();
  const [rayX,my]=track(t,[[37.72,-476,1018],[39.71,438,673],[41.93,917,489]]);
  const mx=f.panel?left+(rayX-831)*limit:rayX;
  const q=(3.29-1.76*u)*Math.max(.61,limit);
  manta(c,{x:mx,y:my,z:q,phase:2.37*t,turn:-.08+.41*u,roll:-.37-.12*u});
  const [riderX,cy]=track(t,[[37.69,1092,1024],[39.39,883,535],[40.48,741,448],[41.93,886,347]]);
  const cx=f.panel?left+(riderX-837)*limit: riderX;
  const p=swimmer(c,t,cx,cy,(246-64*u)*Math.max(.69,limit),{mode:'rise',angle:-1.94+1.39*u,phase:t*.7,turn:.26,look:-.29,
    strength:1-.57*u,reach:ease(39.34,40.43,t),target:{x:mx+58,y:my-33}});
  breath(c,t,p.mouth.x,p.mouth.y,.57,19,-48,.74);
  const slide=travel(t,37.69,41.17,.18);
  paperPlane(c,(f.panel?left+117-204*slide:1061-677*slide),782-904*slide,131-84*u,-1.64-.37*Math.cos(4*t),
    t*2.54,1.1*Math.cos(t*2.57),true,1);
  stream(c,f,3,t,{n:98,size:54,from:[-273,1174],to:[1235,-131],width:260,pace:.18,bend:-213});
  plume(c,f,true,{...vortex,keepClear:{x:cx,y:cy,r:179}});
  silt(c,t,-413*u,737*u);
}

function up(c:Brush,f:ReelFrame) {
  const t=f.time;
  const u=travel(t,41.74,46.24,.26),roll=-.309-.439*u;
  const back=ease(43.43,46.11,t);
  under(c,f,{layer:7,depth:.08,pan:118-131*u,bright:1.31,red:.71*back});
  well(c,t,1103,46,269+271*back,.98);
  const jet={root:1576-327*u,tip:1124,width:419+79*u,turns:.93,phase:t-33,size:123,n:181,speed:.31};
  plume(c,f,false,jet);
  const gap=f.panel?f.panel.left-f.view[0]:1586;
  const x=(f.panel?f.view[0]+gap*.41:473-117*u)+1013*ease(44.47,46.52,t);
  const y=761-374*u-658*ease(44.16,46.36,t);
  const z=(4.37-1.62*u)*Math.min(1,gap/814);
  const wave=1.92*t;
  const turn=.16;
  let mouth={x,y},head={x,y};
  manta(c,{x,y,z,phase:wave,turn,roll,passenger:p=>{
    const boy=swimmer(p,t,-23,-34+2.11*Math.cos(wave-.66),157,
      {mode:'crawl',turn:.23,angle:-.12,reach:1,grip:.71,phase:t*.47,
      strength:.57,look:-.596,target:{x:39,y:-16},farTarget:{x:35,y:-26}});
    const toView=(v:{x:number;y:number})=>{
      const a=z*((1-.082*turn)*v.x-.26*turn*v.y);
      const b=z*(.046*turn*v.x+(1+.14*turn)*v.y);
      return {x:x+a*Math.cos(roll)-b*Math.sin(roll),y:y+a*Math.sin(roll)+b*Math.cos(roll)};
    };
    mouth=toView(boy.mouth);head=toView(boy.head);
  }});
  breath(c,t,mouth.x,mouth.y,z*.223,24,-127,.83);
  breath(c,t,x-z*51,y+57*z,z*.41,49,-263,.61);
  stream(c,f,3,t,{size:61,from:[-181,1234],to:[1517,-191],n:93,bend:-257,pace:.28,width:301,
    avoid:{x:head.x,y:head.y,radius:261}});
  plume(c,f,true,jet);
  const [px,py]=track(t,[[41.69,462,1132],[42.93,927,554],[44.01,1202,468],[46.3,1192,-128]]);
  paperPlane(c,px,py,139+111*u,-.74+.31*Math.sin(t*2.17)-.39*back,t*1.79,.26*Math.cos(t*2.37),true,1);
  glow(c,px,py,256,'#ffedaa',.29);
  shafts(c,t,1073,1.14);
  silt(c,t,-661*u,1814*u);
  const b=kit(c);
  c.save();c.globalAlpha*=ease(45.39,46.31,t);
  b.rect(0,0,1586,992,b.wash(1382,0,109,991,'#ffffdd','#ffd997','#ff7f6979'));
  c.restore();
}

export function departure(c:Brush,f:ReelFrame) {
  if(f.time<33.88)sound(c,f);
  else if(f.time<37.77)open(c,f);
  else if(f.time<41.83)exterior(c,f);
  else up(c,f);
}
