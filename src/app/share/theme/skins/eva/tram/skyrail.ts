import {Brush,Reel,ReelFrame,ease,fract,glow,kit,mix,reach,tau,unit} from './art';
import {bridge,crossing} from './bridge';
import {train,trainCel,TrainPose} from './train';
import {seascape,storm,sunset,turbine} from './water';
import {capeCel,flock,headland,shadow,signalPaper} from './flight';
import {courier} from './boy';
import {crossingBack} from './breach';
import {airMail,skytrack} from './ascent';
import {clouds,highlands} from './summit';
import {rain,spray} from './squall';
import {paperPlane} from '../letter';
import {platform} from '../cape/platform';
import {letterboxCel} from '../cape/enamel';
export {cottagePath} from '../cape/platform';

function dusk(ctx:Brush,f:ReelFrame,sea:number,pan=0,tall=1) {
  return seascape(ctx,f,{weather:'dusk',horizon:sea,pan,tall,depth:1.11,shimmer:1});
}

function well(ctx:Brush,t:number,x:number,y:number,radius:number,brightness:number) {
  const {fill,wash,oval,line,rand}=kit(ctx,55162);
  ctx.save();ctx.translate(x,y);ctx.scale(1,.38);
  const r=radius;
  glow(ctx,0,0,r*1.56,'#ff9f32',brightness);
  oval(0,0,r,r*.91,wash(-r,0,r,0,'#69213c','#ed7d36','#fff5aa','#ff984b','#76213b'),
    '#ffe79c',2.79);
  for(let j=0;j<5;j++) {
    const a=t*.34+j*4.14;
    const u=fract(j*.2+t*.43);
    const n=r*(1+u*.66);
    const color=j%2?'#ffdaa1c9':'#fff1b1c4';
    ctx.save();ctx.globalAlpha*=1-u;
    for(let k=0;k<8;k++) {
      ctx.strokeStyle=color;ctx.lineWidth=(1-u)*8.66;
      const b=a+k*tau/8;
      ctx.beginPath();ctx.ellipse(0,0,n,n*.91,0,b,b+tau*.099);ctx.stroke();
    }
    ctx.restore();
  }
  for(let j=0;j<58;j++) {
    const a=j*.124+t*.32,r0=r*(.87+rand()*.16);
    const v0=r0*.79;
    const u=r0*Math.cos(a),v=r0*Math.sin(a);
    const w=v0*Math.cos(a+.28),h=v0*Math.sin(a+.28);
    fill([u,v,w,h,w+rand()*21,h+6,u+12,v+8],
      j%2?'#fff4c79c':'#6a24457c');
    line([u,v,u+18,v+4],j%3?'#f9edba':'#fffdda',2.31);
  }
  glow(ctx,0,0,r*.83,'#ffda63',1);
  glow(ctx,0,0,r*.42,'#fff9b3',1);
  ctx.restore();
  ctx.save();ctx.globalAlpha*=brightness;
  for(let i=0;i<29;i++){
    const dx=(rand()-.5)*r;
    const p=220+rand()*661;
    const l=10+rand()*46;
    const origin=x+dx*.63;
    const tip=x+dx*1.89+Math.sin(t*.72+i)*67;
    fill([origin,y,origin+l,y,tip+l*1.96,y-p,tip,y-p],
      wash(origin,y,tip,y-p,'#ffed9367','#ffc76c4d','#ffe19300'));
  }
  glow(ctx,x,y-46,161,'#ffd260',.94,2.21);
  glow(ctx,x,y-61,89,'#fffaca',.81,2.31);
  ctx.restore();
}

function surface(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/5.7,clear=ease(.36,4.99,s);
  const sea=318+203*clear;
  dusk(ctx,f,sea,-53+127*u);
  if(clear<.99) {
    ctx.save();ctx.globalAlpha*=1-clear;
    seascape(ctx,f,{horizon:sea,weather:'rain',pan:-51+120*u,layer:4});
    ctx.restore();
  }
  const x=1139-48*u,y=749+61*u,scale=175+138*ease(0,4.92,s);
  turbine(ctx,s,357-71*u,sea+44,.497,3.76,'dusk');
  turbine(ctx,s,628-37*u,sea+23,.278,7.99,'dusk');
  const mail={x:x+11,y:y-6,end:1247-813*clear,top:-149,radius:201+194*clear,
    size:57+18*u,n:74,advance:.151,openness:unit(u*1.62),letters:true,turns:1.28};
  well(ctx,s,x,y,scale,.81+Math.sin(4.3*s)*.14);
  airMail(ctx,s,false,mail);
  spray(ctx,s,x-167,y+12,266,.93-.51*clear,781);
  spray(ctx,s,x+181,y+12,241,.94-.66*clear,4511);
  airMail(ctx,s,true,mail);
  crossingBack(ctx,f);
  rain(ctx,s,(1-clear)*.84,.76);
  const hero=ease(.09,4.37,s);
  signalPaper(ctx,x-387*hero-138*Math.sin(3.31*s),y-659*hero,
    196-66*hero,-1.13+hero*.62,s,1.29+.51*Math.sin(2.28*s));
}

function answer(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/4.9;
  dusk(ctx,f,439-81*u,59-96*u);
  const x=331+23*u,y=747+42*u,z=1.04+.07*u;
  headland(ctx,f,1297-33*u,347-48*u,.46,t-.64,3,'dusk');
  const p:TrainPose={x:196-72*u,y,size:z,doors:1,collector:.27,power:.82};
  const limit=1040+(x+124-p.x)/z;
  const mail={x:913,y:1021,end:1173,top:-233,radius:439,size:87,n:54,advance:.16,
    turns:1.46,letters:true};
  airMail(ctx,t,false,mail);
  bridge(ctx,f,p,{to:limit,bars:false,wire:false,poles:false});
  train(ctx,f,1,p);
  const build=ease(.84,3.24,s);
  const rail:TrainPose={x:x+109,y,size:.96,yaw:.08,horizon:211};
  skytrack(ctx,f,rail,{from:1040,tip:1029+build*1734,curve:-.359,car:false});
  shadow(ctx,x,y,282);
  courier(ctx,t,x,y,282,{evening:true,smile:.21+.18*build,bag:true,gaze:-.31+.46*build,wind:.84,wet:0,
    lean:.18-.16*ease(0,1.49,s)});
  airMail(ctx,t,true,mail);
  const r=ease(.51,3.33,s);
  signalPaper(ctx,537+746*r,322-33*r-107*Math.sin(r*Math.PI),
    151-68*r,-.27+.3*Math.sin(1.84*s),t,1.47);
}

function stepAboard(ctx:Brush,f:ReelFrame,s:number) {
  // The boy goes back for the train. The bag hangs in the near hand on
  // both sides of the cut, so its crest is visible as the doors close.
  const u=unit(s/1.86),walk=ease(-.43,1.26,s);
  const t=f.time;
  const size=1.68+.13*u;
  const door=339+36*u;
  const y=852+12*u;
  const lift=ease(.58,1.31,s);
  const p:TrainPose={x:door+145*size,y,size,doors:1-ease(1.26,1.83,s),
    power:1,collector:.27};
  dusk(ctx,f,443-25*u,-67*u);
  headland(ctx,f,1232-16*u,364-43*u,.57+u*.07,t-.64,3,'dusk');
  bridge(ctx,f,p,{to:1250,wire:false,bars:false,poles:false});
  train(ctx,f,1,p);
  if(s<1.37) {
    ctx.save();ctx.globalAlpha*=1-ease(.51,1,lift);
    const x=mix(door+229,door,walk);
    const base=y-70*lift*size;
    shadow(ctx,x,base,311,1-lift);
    courier(ctx,t,x,base,185*size*(1-.09*lift),{
      evening:true,smile:.36,motion:1-.8*lift,pace:walk*.753,facing:-1,gaze:.12,bag:true,
      wind:.31,lean:.12,step:reach(s,.34,.83,.98,1.31)});
    ctx.restore();
  }
  const m={x:692,y:1042,end:1544,top:-76,radius:241,size:67,n:33,advance:.18,turns:1.02};
  airMail(ctx,t,false,m);airMail(ctx,t,true,m);
}

function crossingPoint(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/4.8;
  const sea=405+128*ease(0,4.24,s);
  dusk(ctx,f,sea,77-194*u,1.13);
  turbine(ctx,t,219-134*u,sea+63,.63,3.71,'dusk');
  const mail={x:-117,y:741,end:1719,top:188,radius:348,size:61,n:46,
    turns:1.27,advance:.25};
  airMail(ctx,t,false,mail);
  const p:TrainPose={x:321+64*u,y:737-77*u,size:1.29-.44*u,yaw:.23,horizon:316};
  const tip=1971+611*u;
  skytrack(ctx,f,p,{tilt:-.183,tip,travel:819*s,car:false,curve:-.31});
  airMail(ctx,t,true,mail);
  signalPaper(ctx,1171+129*u,419-144*u+35*Math.sin(t*2.89),
    207-75*u,-.14-.45*u,t,1.47-.45*Math.sin(s*3.3));
  const crossing=ease(1.18,4.51,s);
  paperPlane(ctx,51+1673*crossing,905-567*crossing,309+101*crossing,
    -.35,1.1+.47*Math.sin(s*2.67),.23,false,0);
}

function dispatch(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.1,d=53*s+138*s*s;
  const height=702-97*u;
  dusk(ctx,f,553+131*u,57-113*u);
  const p:TrainPose={x:491+694*ease(-.27,5.44,s),y:height,size:1.02-.383*u,
    yaw:.22+.33*u,horizon:359,lens:1680};
  turbine(ctx,t,1372-d*.21,672+93*u,.91,1.29,'dusk');
  turbine(ctx,t,621-d*.16,619+89*u,.59,6.29,'dusk');
  const mail={x:-211,y:672,end:1828,top:221,radius:301+88*u,size:78,n:64,advance:.154,
    turns:1.27};
  airMail(ctx,t,false,mail);
  const cutoff=1114-d;
  if(cutoff>1040-2410/p.size){
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(-.246*u);ctx.translate(-p.x,-p.y);
    bridge(ctx,f,p,{to:cutoff,wire:false,bars:false,poles:false});ctx.restore();
  }
  skytrack(ctx,f,p,{from:cutoff-98,tip:2436+321*u,tilt:-.246*u,travel:d,curve:-.11});
  airMail(ctx,t,true,mail);
  signalPaper(ctx,p.x+161,p.y-199-46*Math.sin(s*1.34),114-u*45,-.24,t,.8+u*.6);
}

function horizonTrip(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.8;
  const sky=688+92*u;
  const {sun,path}=dusk(ctx,f,sky,39-173*u);
  const x=187+1324*u,y=605-152*Math.sin(Math.PI*u)-186*u;
  const size=.39-.184*Math.sin(Math.PI*u);
  const travel=6591*u;
  const tilt=-Math.atan2(152*Math.PI*Math.cos(Math.PI*u)+186,1324);
  const p:TrainPose={x,y,size,yaw:.07,horizon:88,lens:1880};
  turbine(ctx,t,151-172*u,sky+38,.785,2.37,'dusk');
  turbine(ctx,t,1444-121*u,sky+15,.43,5.55,'dusk');
  clouds(ctx,f,-16-203*u,586+53*u,1.08);
  const flight={x:-176,y:721,end:1822,top:216,radius:184,size:34,n:104,
    advance:.125,turns:1.54};
  airMail(ctx,t,false,flight);
  skytrack(ctx,f,p,{tilt,travel,curve:.062,tip:1040+751/size});
  airMail(ctx,t,true,flight);
  glow(ctx,path,sun,189,'#ffb246',.56,.17);
  clouds(ctx,f,-43-704*u,695-122*u,1.39);
  flock(ctx,t,1271-271*u,127+38*u,1.87,7,-1,'dusk');
  for(let j=0;j<4;j++) {
    const v=fract(.22*s+j*.12+.14);
    paperPlane(ctx,-161+1966*v,653-471*v+92*Math.sin(4.3*v+4.1*j),83+j*23,
      -.38+.22*Math.cos(4.3*v+4.1*j),.8*Math.sin(j+t*1.64),.2,false,j===2?1:0);
  }
}

function amongClouds(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.6;
  const y=702-117*Math.sin(2.1*u);
  const d=1081*s;
  const z=1.03-.31*ease(2.13,5.34,s);
  dusk(ctx,f,831-163*u,-103+81*u);
  clouds(ctx,f,-21-d*.042,443+72*Math.cos(4.91*u),1.15);
  const mail={x:-163,y:859,end:1744,top:97,radius:402,size:104,n:46,
    advance:.232,turns:1.13};
  airMail(ctx,t,false,mail);
  const p:TrainPose={x:1149+116*u,y,size:z,yaw:.83-.54*u,horizon:321,lens:1800};
  skytrack(ctx,f,p,{tilt:-.111+.19*u,travel:d});
  airMail(ctx,t,true,mail);
  const close=reach(s,.87,2.25,2.37,4.03);
  clouds(ctx,f,-136-d*.112,758-331*close,1.41);
  const scoop=ease(.16,5.49,s);
  signalPaper(ctx,33+1254*scoop,731-531*scoop+78*Math.sin(3.56*u),
    229-92*scoop,-.24+.17*Math.sin(s*1.98),t,1.15+1.24*Math.sin(1.43*s));
  for(let j=0;j<5;j++) {
    const u=fract(s*.32+.24*j);
    const sz=97+32*j;
    paperPlane(ctx,-244+2029*u,131+157*j+87*Math.cos(t*2.42+j),sz,
      -.14+.29*Math.cos(7.3*u+3.1*j),.59*Math.sin(j+t*1.87),.26,false,j===1?1:0);
  }
}

function capeApproach(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/4.3;
  const sea=506+75*u;
  dusk(ctx,f,sea,-212+72*u);
  const scale=.67+.328*ease(0,4.3,s);
  const tx=1322-113*u,ty=sea-47*scale;
  headland(ctx,f,tx,ty,scale,t-.66,3,'dusk');
  const p:TrainPose={x:251+592*u,y:667+132*u,size:.73+.13*u,yaw:.67-.51*u,
    horizon:321,lens:1572};
  const mail={x:-121,y:411,end:1544,top:109,radius:254,size:43,n:49,advance:.127,
    turns:1.28};
  airMail(ctx,t,false,mail);
  skytrack(ctx,f,p,{tilt:.148*(1-u),travel:857*s});
  airMail(ctx,t,true,mail);
  clouds(ctx,f,-162-437*u,703+153*u,1.28);
  signalPaper(ctx,531+672*u,198-56*u+51*Math.sin(s*1.74),112-44*u,.02,t,.87+u*1.4);
}

/** 367–411 s. Separate planes of tilted airborne ties, fixed rails and
 * moving paper let the camera pass between the mail and the carriage. */
export const skyrail:Reel={
  layers:[sunset,trainCel,crossing,capeCel,storm,highlands,letterboxCel],
  draw(ctx,f) {
    const t=f.time;
    if(t<5.7)surface(ctx,f,t);
    else if(t<8.74)answer(ctx,f,t-5.7);
    else if(t<10.6)stepAboard(ctx,f,t-8.74);
    else if(t<15.4)crossingPoint(ctx,f,t-10.6);
    else if(t<20.5)dispatch(ctx,f,t-15.4);
    else if(t<26.3)horizonTrip(ctx,f,t-20.5);
    else if(t<31.9)amongClouds(ctx,f,t-26.3);
    else if(t<36.2)capeApproach(ctx,f,t-31.9);
    else platform(ctx,f,t-44,{cape:3,rail:1,grass:5});
  }
};
