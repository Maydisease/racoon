import {blink,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach,unit} from '../tram/art';
import {courier} from '../tram/boy';
import {shadow} from '../tram/flight';
import {paperPlane} from '../letter';
import {keeper,keeperPortrait} from './keeper';
import {asters,coast,landing,lightStation,seeds,windfarm} from './coast';
import {mailbox,swallow} from './letterbox';
import {platform} from './platform';

export function approach(c:Brush,f:ReelFrame,s:number) {
  platform(c,f,s,{cape:1,rail:5,grass:4});
}

/** The first thing she does after the arrival bell is the same thing she
 * does every day. There is nothing inside. The two fingers holding the
 * brass pull are driven by its actual projected hinge. */
export function empty(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,k=ease(.08,4.91,s);
  const h=f.panel?Math.min(712,Math.max(496,(f.panel.left-f.view[0])*1.26))+51*k:851+142*k;
  const x=f.panel?sight(f,279,'left',364)-.205*h:sight(f,513-83*k,'left',256);
  const y=f.panel?h+133+27*k:1004+174*k;
  const d=h*.84;
  const bx=x+h*.379;
  const open=reach(s,.32,1.59,3.05,3.85);
  const a=open*1.803;
  const grip=ease(.07,.36,s)-ease(3.78,4.52,s);
  const head=ease(1.4,2.18,s)-ease(3.74,4.5,s);
  const startle=ease(4.17,4.68,s);
  const latch={x:x+d*(45+106*.59*Math.sin(a))/394,y:y-d*(244+106*(Math.cos(a)-.294*Math.sin(a)))/394};
  coast(c,f,627-52*k,-308-23*k,2579);
  windfarm(c,f,627-52*k,106-96*k,.86);
  lightStation(c,f,1612-71*k,692+56*k,2.21);
  landing(f,y,119-72*k,1.75);
  mailbox(c,x,y,d,open,t,f.layers[6]);
  shadow(c,bx,y,h);
  const [sx,sy]=track(s,[[0,0,0],[4.13,0,0],[4.36,-32,-79],[4.75,-207,-211],[5.5,-862,-371]]);
  const bird={x:x-d*.013+sx,y:y-d*.994+sy};
  swallow(c,t,bird.x,bird.y,1.13+.12*k,s-4.13,-1);
  const near={x:mix(bx-.044*h,latch.x,grip),y:mix(y-.437*h,latch.y,grip)};
  keeper(c,t,bx,y,h,{facing:-1,action:'wait',wind:.37,turn:.186+.146*head+.27*startle,
    look:.064+.245*head-.48*startle,
    gaze:{x:mix(x,bird.x,startle),y:mix(y-d*.784,bird.y,startle)},
    blink:blink(s,.57,2.73,4.06),sad:.32+.59*head-.28*startle,
    surprise:startle*.76,target:near,grip:.22+.63*grip,farGrip:.25});
  if(f.panel)asters(c,t,-36,971,310,1.04);
  seeds(c,t,9);
}

export function hear(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,.05,4.28,.39);
  const {path,sun}=coast(c,f,746+89*u,-291-111*u,2600,false);
  const x=sight(f,940+94*u,'right',f.panel?214:389);
  const y=466-51*u+7*Math.sin(t*2.46);
  const [px,py]=track(s,[[-.4,1743,76],[.55,1208,126],[1.3,626,194],[2.7,235,227],[4.8,-289,74]]);
  const see=ease(.46,1.42,s),hope=ease(2.2,3.96,s);
  keeperPortrait(c,t,x,y,(f.panel?422:604)+146*u,{
    look:-.13-.113*see+.081*hope,turn:.36+.29*see-.24*hope,wind:.61+.23*see,
    sad:.44*(1-see),surprise:.71+.29*see-.89*hope,smile:.84*hope,
    blink:blink(s,1.84,3.79),speak:.63*reach(s,.94,1.73,2.07,2.99)+.16*hope,
    gaze:{x:px,y:py}});
  const size=302-185*ease(.1,1.77,s);
  paperPlane(c,px,py,size,.04-.45*ease(1.08,2.96,s),-.96+.2*Math.sin(3.13*s),3.12,true,1);
  if(s<2.13)swallow(c,t,701-461*s,109+77*Math.sin(2.06*s),1.34-.36*s,s+.92,-1);
  glow(c,path,sun,318,'#ffbb49',.24,.26);
  seeds(c,t,18);
}

/** Lead her for a few strides at ground level, then cut wide. The seaward
 * wall, her boot contacts and the post all use the same ground speed. */
export function dash(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  if(s<2.34) {
    const k=travel(s,0,2.94,.212);
    const z=1.946;
    const h=682;
    const x=sight(f,1124,'right',234)-132*k;
    const y=837-27*k;
    coast(c,f,553-23*k,-128+211*k);
    lightStation(c,f,1278+796*k,623-35*k,1.89);
    landing(f,y,-911+2168*k,z);
    if(k<.58)mailbox(c,x-.385*h+2300*k,y,h*.84,0,t,f.layers[6]);
    shadow(c,x,y,h);
    keeper(c,t,x,y,h,{facing:-1,action:'run',pace:2300*k/h,motion:ease(0,.47,s),look:-.18,
      smile:.76,turn:.19,wind:.86});
    for(let i=0;i<3;i++) {
      const left=-1742+i*818+2476*k;
      if(left<-823||left>1721)continue;
      asters(c,t,left,987,481,1.13,17235+i);
    }
    seeds(c,t);
  } else {
    const u=travel(s,1.95,6.04,.19);
    const dx=(f.panel?717:598)*u;
    const h=368-38*u;
    const x=f.panel?sight(f,1376-237*u,'right',127):1198-307*u;
    const y=816-66*u;
    coast(c,f,469+42*u,-244+118*u);
    windfarm(c,f,469+42*u,84+133*u,.68);
    lightStation(c,f,1379+268*u,597,1.44);
    landing(f,y,-291+dx,1.19);
    const bx=dx-209-(f.panel?140*u:0);
    const bh=h*1.28;
    shadow(c,bx,y,bh);
    courier(c,t,bx,y,bh,{evening:true,smile:.54,wind:.63,bag:true,gaze:-.26-.037*Math.sin(t*4.21)});
    shadow(c,x,y,h);
    keeper(c,t,x,y,h,{action:'run',motion:1-ease(5.06,6.04,s),pace:2.6+905*u/(h+19),wind:.96,
      look:-.183,smile:.8,turn:.095});
    const [px,py]=track(s,[[2,1364,152],[3.67,1042,242],[4.85,839,141],[6.17,552,223]]);
    paperPlane(c,px,py,133-42*u,-.32+.61*Math.cos(2*s),-1.2+.73*Math.sin(t*2),2.97,true,1);
    asters(c,t,dx*1.37-774,948,1073,.98);
    asters(c,t,dx*1.37+366,1001,678,1.39,8231);
    seeds(c,t);
  }
}
