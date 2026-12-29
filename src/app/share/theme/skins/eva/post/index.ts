import {Reel,ReelFrame} from '../../../scenery/reel';
import {aim,blink,Point,sight,track,travel} from '../../../scenery/lens';
import {ease,reach} from '../../../scenery/direction';
import {Brush,crop} from '../../../scenery/paint';
import {portrait,pinch,readerArm,Portrait} from './portrait';
import {day,seascape,turbine} from '../tram/water';
import {capeCel,flock,gull,headland,shadow} from '../tram/flight';
import {courier} from '../tram/boy';
import {kit,mix,glow} from '../tram/art';
import {signal} from '../tram/cape';
import {paperPlane} from '../letter';
import {foldSheet,frameLetter,Paper,crease} from './folding';
import {mapCel} from './crayon';
import {finger,twoHands} from './hands';
import {paintSeawall} from '../seawall';
import {wind} from '../seawall/wind';
import {facade,pavement,quayside} from '../tram/town';

function coast(c:Brush,f:ReelFrame,y:number,pan=0,wide=2030) {
  seascape(c,f,{horizon:y,pan,wide});
  const t=f.time;
  for(const [x,r] of [[129,.24],[513,.16],[670,.113],[819,.084]]) turbine(c,t,x+pan*2,y+38*r,r,x);
}

function resolve(c:Brush,f:ReelFrame,closing=false) {
  const t=f.time;
  const k=closing?ease(34.16,38.98,t):ease(0,4.74,t);
  const close=closing?1-k:k;
  const y=580+57*close;
  coast(c,f,y,-57*close,1962);
  headland(c,f,1269+64*close,y-64-19*close,.443+close*.1,f.seconds,1);
  flock(c,t,249+151*t%2191,169+32*Math.cos(t),1.36,6,1);
  const room=f.panel?f.panel.left-f.view[0]:0;
  const px=f.panel?f.view[0]+room*.424:434;
  const gaze=closing?.29-.62*ease(34.17,35.98,t):.36*ease(.44,2.5,t)-.082;
  const x=px-27*close,h=(1.48+.35*close)*(f.panel?Math.min(1,room/463):1);
  // The first sight of the red stripe should survive the tall recovery
  // form. Lower his elbow with the camera, leaving the eye on the cape.
  const shoulder=473+33*close;
  const rest=167-28*close;
  const low=f.panel?Math.max(0,Math.min(f.panel.bottom+123,f.view[1]+.914*f.view[3])-shoulder-h*rest):0;
  const a:Portrait={t,x,atmosphere:'coast',light:closing?signal(f.seconds):0,
    pupilY:closing?.55-1.01*k:-.24+.79*k,y:shoulder+.62*low,size:h,lean:closing?-.015+.085*k:.068*k,
    gaze,wind:.69+.31*Math.sin(2.36*t),iris:closing?.92*k:-.18,
    smile:closing?.07+.52*k:.37*(1-k),
    sad:closing?.21*(1-k):.39,resolve:closing?k*.84:0,
    blink:blink(t,1.1,3.8,34.56,35.51,37.88)};
  portrait(c,a);
  const hand:Point=[x+h*(123+14*k),a.y+h*(rest+7*Math.cos(1.32*t))+.38*low];
  const size=(closing?159:164)*h;
  const wrist=readerArm(c,a,hand);
  paperPlane(c,hand[0]+56*h,hand[1]-32*h,size,-.23+.25*close+.069*Math.sin(1.1*t),
    -1.41+.34*Math.sin(t*1.68),.19+.1*Math.cos(1.15*t),true,1);
  pinch(c,hand,h,.18+.08*Math.cos(2*t),1,wrist);
  if(closing) {
    const light=signal(f.seconds)*.84;
    glow(c,x+h*108,a.y-79*h,146,'#ffbf43',light*.16);
    const sun=[x+h*91,a.y-103*h];
    glow(c,sun[0],sun[1],23,'#ffe290',light*.4);
  }
}

function study(c:Brush,f:ReelFrame) {
  const t=f.time;
  const open1=ease(5.13,6.68,t),open2=ease(6.71,8.64,t);
  const open3=ease(8.92,10.83,t),open4=ease(11.11,12.71,t);
  const wide=ease(4.75,12.91,t);
  const [x,y]=track(t,[[4.74,707,593],[6.57,826,507],[9,784,501],[12.86,787,482]]);
  const panel=f.panel;
  const page:Paper={
    x,y:y+8*Math.sin(t*2.53),size:2.28-.11*wide,fold:4-open1-open2-open3-open4,
    pitch:-1.04+.98*wide+.13*Math.cos(t*1.54),roll:.18-.29*open1+.13*open2-.09*open3+.043*Math.sin(t*1.64),
    yaw:-.36*(1-open3)+.05*Math.sin(1.03*t),
  };
  seascape(c,f,{horizon:241-305*wide,pan:228-332*wide,wide:2460,depth:2.6});
  const {line,fill}=kit(c);
  fill([0,796,1586,969,1586,1010,0,1010],'#7c6265');
  line([0,796,1586,969],'#fac273',24);
  for(let i=0;i<13;i++) line([125*i,805+13.8*i,125*i-66,1051],'#332739',5);
  if(panel) {
    // At the first turn the fingertips are close to the centre crease.
    // Start on the right thumb and widen the grip as the drawing appears.
    page.size=Math.min(f.view[2]/426,Math.max(2.57,(panel.right-panel.left+366)/298));
    page.x=panel.right+133-page.size*101+.32*(x-783);
    page.y-=123*reach(t,4.51,6.36,7.21,9.88);
    frameLetter(f,page,ease(6.24,8.69,t));
  }
  twoHands(c,f.layers[2],page,panel?ease(5.17,8.83,t):wide);
  if(open1<1) glow(c,page.x+354,(panel?page.y:y)+41,183,'#fff6c3',.53*reach(t,4.89,5.54,5.57,6.09),.26);
}

function reading(c:Brush,f:ReelFrame) {
  const t=f.time;
  const scan=travel(t,13.05,17.96,.21);
  // Begin on the familiar pair from the first letter and follow the
  // child's broken orange line into the far half of the drawing.
  const focusX=mix(145,359,scan);
  const page:Paper={x:795+(230-focusX)*4.66,y:502+61*Math.sin(scan*5.9),
    fold:0,pitch:-.03,roll:-.072+.063*scan,size:4.81+.13*Math.cos(1.72*t)};
  if(f.panel) {
    // The dotted path crosses above the controls. End on the little
    // yellow coat beside the lighthouse, before matching the real cape.
    const tower=f.panel.right+118-(362-230)*page.size;
    page.x=mix(801,tower,scan);
    page.y-=36+47*Math.sin(scan*2.91);
  }
  seascape(c,f,{horizon:127});
  foldSheet(c,f.layers[2],page);
  const [x,y]=track(t,[[12.83,89,243],[13.97,135,187],[14.6,132,148],
    [15.36,183,63],[15.92,247,51],[16.57,288,112],[17.47,353,81],[18.18,414,161]]);
  const joint=crease(page,x,y);
  finger(c,joint,2.37,-.19+.13*Math.cos(t*2.02));
}

function matching(c:Brush,f:ReelFrame) {
  const t=f.time;
  const rise=ease(18.13,20.84,t);
  const fall=ease(21.63,24.55,t);
  const pan=ease(18.13,24.62,t);
  const y=685-115*rise;
  const tx=mix(1116,1246,pan);
  coast(c,f,y,206-316*pan,2374);
  headland(c,f,tx,y-106,.68+pan*.165,f.seconds,1);
  flock(c,t,1451-151*(t-18),195,2.64,8,-1);
  // Compare the illuminated drawing to the real signal. The paper falls
  // out of the shot just before the second cycle starts.
  const page:Paper={
    x:tx-269+14*Math.sin(1.68*t),
    y:y+245-374*rise+793*fall+16*Math.sin(1.3*t),
    size:1.98+.35*rise,fold:0,pitch:-.24-.61*fall,yaw:-.08-.43*fall,
    roll:-.123+.11*rise+.34*fall+.018*Math.cos(t*4.1),
  };
  twoHands(c,f.layers[2],page,1);
  const point=crease(page,362,84);
  glow(c,point[0],point[1],136,'#fc9f2a',rise*(1-fall)*signal(f.seconds)*.87);
}

function watch(c:Brush,f:ReelFrame) {
  const t=f.time,k=ease(24.61,29.13,t);
  coast(c,f,626,-156+77*k);
  const x=1200-64*k;
  headland(c,f,x,537,.97+.2*k,f.seconds,1);
  const light=signal(f.seconds);
  const {fill,wash,line}=kit(c);
  const v=537-297*(.97+.2*k);
  c.save();c.globalAlpha*=light;
  fill([x,v-7,x-1504,v-15,x-1493,v+226,x,v+8],wash(x,v,x-1431,v,'#fff4a4a4','#ffe48d29','#fffacf00'));
  glow(c,x,v,319,'#ffbb64',.76);
  line([x-13,v,x+31,v],'#fff9ca',3.1);c.restore();
  flock(c,t,1473-234*(t-24.61),208-128*k,2.64,9,-1);
  gull(c,1757-417*(t-24.61),476+99*Math.sin(t*2.41),3.12,t,4,-1,.24*Math.cos(t*2.41));
  // Foreground telegraph pole, separated in depth from the island.
  f.blit(5,-116-152*k,-114,580,1244);
}

function folding(c:Brush,f:ReelFrame) {
  const t=f.time,k=travel(t,29.12,34.16,.12);
  seascape(c,f,{horizon:278,pan:k*143});
  headland(c,f,1279,219,.31,f.seconds,1);
  const page:Paper={
    x:758-124*k,y:516+124*k+11*Math.sin(1.23*t),size:1.94-.36*k,
    roll:.11-.26*k,fold:k*4,yaw:.27*k,pitch:-.11-1.21*k,
  };
  if(f.panel) {
    const wing=f.panel.left-f.view[0];
    page.x=f.view[0]+wing*.536;
    page.y+=67*k;
    page.size=Math.min(1.53,Math.max(1.04,wing/415));
    frameLetter(f,page,1-ease(.03,.54,k));
  }
  twoHands(c,f.layers[2],page,1-k);
}

function run(c:Brush,f:ReelFrame) {
  const t=f.time;
  const k=travel(t,38.3,44.4,.18);
  const h=307+63*k;
  const x=341+871*k,y=780+106*k;
  const pan=96-286*k;
  coast(c,f,505+93*k,pan);
  headland(c,f,1214-133*k,459+97*k,.54,f.seconds,1);
  flock(c,t,1492-188*(t-38.8),297-70*k,1.68,7,-1);
  c.save();aim(c,316,790,274-697*k,844,2.56);
  f.blit(3);wind(kit(c),t,.52+.39*k);c.restore();
  pavement(c,f,-329-847*k,778+107*k,1.42,4);
  shadow(c,x,y,h);
  const pace=(871+847)/338.5*k;
  const rail=kit(c);
  const cables=new Path2D();
  for(let j=-1;j<4;j++) {
    const x=-497+1100*j-1876*k%1100;
    rail.line([x+6,775,x+13,345],'#2c2640',10.6);
    rail.line([x+3,775,x+10,345],'#f7b567',2.13);
    rail.line([x-38,408,x+62,405],'#33273a',8.22);
    for(let i=0;i<3;i++) {
      const d=x-29+38*i,a=396-18*i;
      rail.line([d,409,d,a],'#292436',4.32);
      rail.oval(d,a,5,8,'#fddd96','#443451',1.59);
      cables.moveTo(d,a);cables.quadraticCurveTo(d+450,a+42+8*i,d+1100,a);
    }
  }
  rail.line(cables,'#443541',1.74);
  for(let j=0;j<8;j++) {
    const u=-278+271*j-1744*k%271;
    rail.line([u,793+106*k,u,732+106*k],'#473042',9);
    rail.line([u-2,784+106*k,u-2,737+106*k],'#f27736',2.53);
  }
  rail.line([-4,735+106*k,1590,735+106*k],'#462634',8);
  rail.line([-4,732+106*k,1590,732+106*k],'#f69155',3.45);
  courier(c,t,x,y,h,{running:true,pace,motion:ease(38.41,39.77,t),
    gaze:-.18+.17*Math.sin(3.4*t),wind:.69,lean:.083,reach:.46*k,
    held:(ctx,grip)=>paperPlane(ctx,grip.x+8,grip.y-5,h*.18,-.35+.12*Math.sin(t*4),1.14,.1,true,1)});
  for(let j=0;j<3;j++) {
    const u=2014+1395*j-3433*k;
    if(u<-375||u>1790) continue;
    const b=kit(c);
    b.line([u,1011,u+20,-40],'#252339',39+j*9);
    b.line([u-12-j*4,1011,u+10-j*4,-41],'#df7a3c',7);
    b.line([u-4,1011,u+19,-41],'#633a39',9);
    for(let n=0;n<4;n++) b.line([u-21,216+161*n,u+32,217+161*n],'#2a1b2a',14);
    b.line([u-41,112,u-20,492,u-13,711,u-27,1131],'#211e31',4);
  }
  c.save();c.translate(1590,0);c.scale(-1,1);f.blit(5,-618+646*ease(42.6,44,t),-122,948,1272);c.restore();
}

export const letter:Reel={
  layers:[day,capeCel,mapCel,crop(paintSeawall,[0,0,912,992],1.93),quayside,facade],
  draw(c,f) {
    const t=f.time;
    if(t<4.74) resolve(c,f);
    else if(t<12.96) study(c,f);
    else if(t<18.13) reading(c,f);
    else if(t<24.61) matching(c,f);
    else if(t<29.12) watch(c,f);
    else if(t<34.16) folding(c,f);
    else if(t<38.91) resolve(c,f,true);
    else run(c,f);
  }
};
