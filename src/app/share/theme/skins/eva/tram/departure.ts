import {Brush,Reel,ReelFrame,ease,fract,glow,kit,mix,reach,unit} from './art';
import {bridge,railing,wire} from './bridge';
import {crossing} from './bridge';
import {train,trainCel,TrainPose,railProject} from './train';
import {facade,pavement,quayside,shelter,stairs,village} from './town';
import {day,seascape,turbine} from './water';
import {capeCel,flock,gull,headland,shadow,signalPaper,sparks} from './flight';
import {courier} from './boy';
import {paperPlane} from '../letter';

function horizon(ctx:Brush,f:ReelFrame,y:number,pan:number,tall=1) {
  seascape(ctx,f,{horizon:y,pan,tall});
  const t=f.time;
  for(const [x,r] of [[134,.28],[563,.17],[776,.11],[1373,.31],[1516,.19]]) {
    turbine(ctx,t,x+pan*1.61,y+17+r*67,r,x);
  }
}

function hand(ctx:Brush,t:number,x:number,y:number,size:number,loose:number) {
  const {fill,line,oval}=kit(ctx);
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  const edge='#3f2430',shade='#bc623f';
  // The thumb presses into the keel; the bent forefinger is behind the fold.
  fill('M-434 411L-283 178Q-235 93-179 37L-128-7-109-44Q-93-91-47-74L-20-71Q-4-64 5-43L14-12 40 4Q72 33 50 74L39 110Q27 148-41 163L-115 181-291 478Z',
    '#df8a5b',edge,3.7);
  fill('M-442 435L-287 194-202 73-132 26-107-16-102 24-68 99-108 138-219 246-283 385Z','#ffbb79');
  fill('M-315 433L-144 144-87 107-54 78 32 31 45 83 13 132-28 154-105 179-276 473Z',shade);
  fill('M-269 175L-239 131Q-176 145-116 234L-134 269Q-201 199-269 175Z','#422d3a',edge,3.82);
  fill('M-271 173L-229 128-198 138-173 184-202 215-251 205Z','#705043',edge,3.12);
  line('M-261 166L-236 138-201 144M-202 212L-177 185','#e1ad78',3.74);
  oval(-221,174,31,27,'#242638','#d49457',4.3);
  oval(-221,174,22,20,'#ffe0ac','#4f4652',3.43);
  line('M-222 157V174L-207 178M-237 172H-233M-223 186V189','#362435',2.23);
  ctx.save();ctx.translate(-71*loose,-19*loose);ctx.rotate(-.49*loose);
  fill('M-99-3Q-92-33-79-49L-70-66Q-57-93-36-83L-9-72Q16-63 11-35L4-13-11-20-18-51-46-48-66 8Z','#f6aa71',edge,3.16);
  line('M-66-57L-58-72-48-78-27-74M-31-51L-16-54-12-45','#ffe4a7',4.64);
  ctx.restore();
  if(loose<.08) paperPlane(ctx,50,-14,521,-.03,-2.01+.08*Math.sin(t*1.7),.17,true,1);
  ctx.save();ctx.translate(-44*loose,24*loose);ctx.rotate(loose*.16);
  for(let i=0;i<3;i++){
    ctx.save();ctx.translate(16-i*14,29+i*32);ctx.rotate(-.26+.21*i+.22*loose);
    fill('M-36 0Q-30-22-14-20L29-17 43-11Q60 9 39 21L-6 18-34 9Z','#ec9d67',edge,3.03);
    fill('M-16-16L20-12 38-10 45-1 42 7 18 3 8 4-9-4Z','#ffce91');
    line('M-12-13L-16-2-14 7M16-11L10-8 9 2M37-7L39 8','#bc6344',2.27);
    ctx.restore();
  }
  ctx.restore();
  ctx.save();ctx.translate(-58*loose,47*loose);ctx.rotate(-1.04*loose);
  fill('M-142 26Q-113-34-76-28L-31-23Q-13-20-5-1L7 28Q11 49-11 53L-36 54-53 37-71 31-91 61-126 79Z',
    '#fbb576',edge,3.65);
  fill('M-100 53L-79 20-43 24-20 42 4 30 3 46-19 53-39 52-60 36-72 35Z','#d7804c');
  fill('M-18-14Q-8-13-5-6L2 18-8 24-26 13-30-4Z','#ffd2aa',shade,2);
  line('M-114-6L-97-19-82-22M-66-20L-48-17M-12-12L-5-5-1 11','#ffecb0',4.46);
  line('M-64-9L-68 5-64 13M-59-6L-61 2M-103 33L-122 54',shade,2.72);
  ctx.restore();ctx.restore();
}

function receive(ctx:Brush,f:ReelFrame,t:number) {
  const rise=ease(.2,3.8,t),loose=ease(3.67,4.53,t),pull=ease(2.6,5.23,t);
  const sea=495-48*rise;
  seascape(ctx,f,{horizon:sea,pan:-62+rise*47,wide:2020});
  const s=.69-.17*rise;
  headland(ctx,f,1234-53*rise,sea-94+rise*38,s,t+.04);
  flock(ctx,t,1471-t*47,195-15*rise,1.28,7,-1);
  const {line}=kit(ctx);
  line([-65,817,1728,914],'#402435',51);
  line([-65,811,1714,907],'#8a382e',39);
  line([-65,797,1714,894],'#ffb86b',6);
  line([-65,838,1714,936],'#472336',11);
  f.blit(5,-293-112*pull,-50,552,1076);
  const x=371-164*pull,y=686+14*Math.sin(t*1.65)+314*pull,size=1.08-.16*rise;
  hand(ctx,t,x,y,size,loose);
  if(loose>=.08){
    const u=ease(3.82,5.2,t);
    paperPlane(ctx,mix(x+size*50,1018,u),mix(y-size*14,169,u)-175*Math.sin(u*Math.PI),
      mix(521*size,92,u),-.03-.43*Math.sin(u*Math.PI),mix(-2.04,.74,u),.17+.3*u,true,1);
  }
}

function climb(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/5.9,t=f.time;
  const d=s*417+42*s*s;
  const x=299+136*ease(0,5.8,s);
  const z=.8+u*.46;
  const feet=835-83*u+18*Math.sin(.86*s),h=319-56*u;
  horizon(ctx,f,377+69*u,135-223*u);
  turbine(ctx,t,1401-44*s,442+58*u,.82,6.3);
  village(ctx,f,183-d*.18,1159-106*u,.887);
  const trainPose:TrainPose={x:1355-52*s,y:572+38*u,size:.47-.091*u,
    yaw:.87,horizon:385+66*u,travel:d*.13,power:0,collector:.21};
  bridge(ctx,f,trainPose);train(ctx,f,1,trainPose);railing(ctx,trainPose);
  const start=x-d,base=feet+d*.3125;
  stairs(ctx,f,start,base,z);
  // An iron handrail just below the upper flight, following the run of stairs.
  const {line}=kit(ctx);
  for(let k=0;k<12;k++){
    const xr=195*k-d%195;
    const y=feet+(x-xr)*.3125+114;
    line([xr,y,xr,y+152],'#37273d',10);
    line([xr-3,y,xr-3,y+152],'#bd693d',3.39);
  }
  const y0=feet+.3125*x+112;
  line([-152,y0+47.5,1698,y0-530.625],'#2d2434',15);
  line([-152,y0+43,1698,y0-535.125],'#e09056',4);
  const pace=d/(319-29*u);
  courier(ctx,t,x,feet-5,h,{running:true,motion:1,pace,lean:.116,gaze:-.22,wind:.47,slope:-.3125});
  signalPaper(ctx,685+501*u,219+40*Math.sin(t*1.11),126-u*30,-.19+.27*Math.sin(t*1.07),t,1.1);
  f.blit(5,-116-d*.81,-54,654,1126);
  if(s>3.6)f.blit(5,2925-(s-3.6)*1696,-140,860,1424);
}

function station(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/4.6,w=ease(.1,3.52,s);
  horizon(ctx,f,498,109-102*u);
  turbine(ctx,t,1263-31*s,576,.77,-1.26);
  const pose:TrainPose={x:1606-298*w,y:753,size:.676,yaw:.74,horizon:498,power:0,collector:.21};
  bridge(ctx,f,pose,{bars:false,poles:false});
  train(ctx,f,1,pose);
  const floor=795;
  shelter(ctx,f,-116-391*w,floor,1.24);
  pavement(ctx,f,-616*w,floor,1.47);
  const run=1-ease(2.37,3.1,s);
  const walk=1-ease(3.34,4.46,s);
  const travel=338*(s-Math.max(0,s-1.54)**2/6.3);
  const x=208+221*ease(-.68,4.31,s);
  shadow(ctx,x,floor+15,269);
  courier(ctx,t,x,floor+15,267,{motion:walk,pace:travel/267,running:run>.06,
    lean:.096*run,gaze:-.21+.1*run-.13*ease(3,4.5,s),wind:.42,reach:reach(s,.8,1.68,3.04,4.27)});
  signalPaper(ctx,644+528*u,281-49*u+12*Math.sin(s*2.8),113-u*34,-.1+.18*Math.sin(s*2.36),t,1.14);
  flock(ctx,t,414-182*u,105+80*u,1.59,5,-1);
  f.blit(5,-94-738*ease(0,.97,s),-68,661,1086);
}

function boarding(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.6;
  const z=1.72+.16*ease(3,5.54,s);
  const door=440-62*u;
  const floor=791+16*u;
  const open=reach(s,0,.86,4.13,5.11);
  const p:TrainPose={x:door+145*z,y:floor+47*z,size:z,power:0,
    collector:.21,doors:open,passenger:false};
  horizon(ctx,f,413,-31*u);
  turbine(ctx,t,1268-53*u,471,.76,.79);
  village(ctx,f,11-72*u,1007,.77);
  bridge(ctx,f,p,{poles:false,bars:false});
  train(ctx,f,1,p);pavement(ctx,f,75-112*u,floor,1.38);
  const arrive=ease(.15,3,s),inside=ease(2.71,3.99,s);
  const x=mix(door-361,door,arrive),y=floor+18*arrive-47*inside;
  const h=z*186*(1-.12*inside);
  if(inside<1){
    shadow(ctx,x,y,h,1-inside);
    ctx.save();
    if(inside>.2) {
      ctx.beginPath();ctx.rect(door-54*z,0,108*z,floor+52);ctx.clip();
      ctx.globalAlpha*=1-ease(.47,1,inside);
    }
    courier(ctx,t,x,y,h,{motion:reach(s,0,.46,2.38,3.15),pace:(x-door+361)/h,
      step:reach(s,2.19,2.91,3.22,3.69),wind:.26,lean:.06+.14*inside,
      gaze:-.14+.26*inside,reach:reach(s,1.49,2.87,3.33,4.21)});
    ctx.restore();
  }
  // A moving shadow of the station canopy skims the lower part of the door.
  kit(ctx).fill([0,794,588,783,724,881,901,974,0,1021],'#30244231');
  flock(ctx,t,1319-41*s,238+25*Math.sin(u*3.14),2.1,8,-1);
}

function contact(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.4;
  const x=454+180*u,z=2.67-.9*ease(1.83,5.4,s);
  const up=.21+.79*ease(2.08,3.64,s);
  const foot=783-97*u;
  const p:TrainPose={x:x+585*z,y:foot+319*z,size:z,collector:up,
    spark:reach(s,1.86,2.04,2.4,2.81)+reach(s,3.47,3.66,3.77,4.65)};
  horizon(ctx,f,791,31-72*u,1.28);
  turbine(ctx,t,1289-u*84,864,1.31,-.448);
  wire(ctx,p);
  train(ctx,f,1,p);
  const h=foot-(47+111*up)*z;
  const approach=ease(0,1.94,s),lift=ease(2.08,3.97,s),depart=ease(3.51,5.39,s);
  const bx=mix(33,x-51*z-66,approach)+depart*1277;
  const by=mix(129,h+61,approach)-90*Math.sin(lift*Math.PI)-137*depart;
  const intensity=reach(s,1.76,1.99,2.14,2.47);
  sparks(ctx,x-51*z,h,t,1.11,intensity,true);
  sparks(ctx,x-51*z,h,t,.87,reach(s,3.44,3.68,3.77,4.12),true);
  signalPaper(ctx,bx,by,197-84*depart,-.14+.36*Math.sin(u*5.27),t,.74+lift*2.27);
  const pulse=ease(3.57,4.94,s),length=1774*pulse;
  if(length>0) {
    const {line}=kit(ctx);
    const y=p.y-478*z;
    line([x-length,y,x+length,y],'#e1fdff',3.2);
    for(const d of [-1,1]){
      glow(ctx,x+d*length,y,238,'#83edff',1,.08);
      sparks(ctx,x+d*length,y,t,.45,1-pulse*.33,true);
    }
  }
}

function ignition(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/4.6;
  const power=reach(s,.63,.75,.88,1.18)+ease(1.34,1.62,s);
  const move=Math.max(0,s-2.34);
  const z=1.17+u*.18+.077*move*move;
  const p:TrainPose={x:982+u*55+move*move*15,y:711+u*48+move*move*22,size:z,
    yaw:1.18-.04*u,travel:move*move*61,horizon:534,passenger:true,power,bounce:unit(move)};
  horizon(ctx,f,534,-80+u*16);
  village(ctx,f,-114-19*u,1122,.89);
  bridge(ctx,f,p);train(ctx,f,1,p);
  const at=railProject(p),lamp=at(1040,-106,137);
  if(power>0) {
    const b=kit(ctx);
    b.fill([lamp.x,lamp.y-21*z,1672,lamp.y-18*z,1703,1031,lamp.x,lamp.y+16*z],
      b.wash(lamp.x,lamp.y,1654,lamp.y,'#ffd67472','#fff4c541','#fdefa100'));
    glow(ctx,lamp.x,lamp.y,266,'#ffc04e',power*.7);
    glow(ctx,lamp.x,lamp.y,242,'#fff8d3',power,.052);
  }
  railing(ctx,p);
  for(let j=0;j<4;j++) {
    // Start on the same upper beam as the foreground railing. The first
    // bird jumps at ignition, the others hear it progressively farther away.
    const perch=at([1352,1442,1514,1575][j]-(p.travel??0),-85,-21);
    const age=s-1.42-.19*j,d=Math.max(0,age);
    const run=(403-17*j)*d*d/(d+.29);
    // Ease out of the crouch over the first few frames. A linear rise
    // from rest would move the third bird six pixels in a single frame.
    const rise=d*d/(.14+d)+.14*ease(0,.82,d);
    const lift=(169-12*j)*rise+42*(1-Math.exp(-4*rise))
      +39*ease(0,.66,d)*Math.sin(d*1.64+j*1.92);
    const z=.59*perch.size+(1.94-.21*j)*ease(.13,3.21,d);
    gull(ctx,perch.x-run,perch.y-lift,z,f.time,j,-1,-.19+.14*ease(.2,2.24,d),{launch:age});
  }
}

function wheels(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/4.1,d=232*s+111*s*s;
  const z=2.38-.9*ease(2.17,4.07,s);
  const x=1205+u*71,y=739+17*Math.sin(u*3.36)-69*u;
  const p:TrainPose={x:x+214*z,y,size:z,travel:d,bounce:1,spark:.19,passenger:true};
  seascape(ctx,f,{horizon:561,pan:-67*u});
  village(ctx,f,-124-d*.119,1091,1.06);
  bridge(ctx,f,p,{poles:false,bars:false,wire:false});
  train(ctx,f,1,p);
  for(const truck of [214,826])for(const dx of [-49,49]){
    const c=railProject(p)(truck+dx);
    const fire=reach(s,.3,.56,1.03,2.84)*(.54+.32*Math.cos(s*21.6+dx));
    sparks(ctx,c.x,c.y,s+.08*dx,1.09,fire);
  }
  const b=kit(ctx);
  for(let k=0;k<41;k++){
    const v=fract(k*.182+d/1149);
    const x=1592-1631*v,h=y-k%13*14;
    b.line([x,h,x+u*87+26,h-1],k%3===0?'#ffdc8c6a':'#dbbb8e36',.72+u*2.1);
  }
  railing(ctx,p);
}

function harbor(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/5.4,d=1176*s+51*s*s,z=1.09-.39*ease(.24,4.86,s);
  const p:TrainPose={x:1329-72*u,y:713-107*u,size:z,yaw:.27*ease(1.62,5.34,s),
    travel:d,horizon:454,passenger:true,bounce:1,spark:.2+.16*Math.sin(s*14.36)};
  horizon(ctx,f,454,-28-u*94);
  turbine(ctx,f.time,1568-d*.127,539,.71,5.74);
  village(ctx,f,229-d*.29,1029,.986);
  bridge(ctx,f,p);train(ctx,f,1,p);railing(ctx,p);
  flock(ctx,f.time,1428-193*u,139+50*u,1.78,6,-1);
  for(const delay of [0,3027,9197]){
    const x=2094-1.64*d+delay;
    if(x>-616&&x<1588)f.blit(5,x,76,759,1331);
  }
}

function viaduct(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/5.1;
  const angle=1.145+.145*u;
  const origin=538+78*ease(0,5,s);
  const lens=1170;
  const vanishing=origin-lens/Math.tan(angle);
  const sea=488+109*u;
  const advance=947*s;
  const ratio=1/(1+advance*Math.sin(angle)/lens);
  const p:TrainPose={x:vanishing+(origin-vanishing)*ratio,y:sea+316*ratio,
    size:1.06*ratio,yaw:angle,horizon:sea,travel:-advance,lens,passenger:true,bounce:.85,power:.2};
  horizon(ctx,f,sea,-193+107*u);
  turbine(ctx,f.time,306+120*u,sea+87,.974,4.17);
  turbine(ctx,f.time,778+81*u,sea+44,.467,2.48);
  ctx.save();ctx.translate(1586,0);ctx.scale(-1,1);
  bridge(ctx,f,p);train(ctx,f,1,p);railing(ctx,p);
  ctx.restore();
  flock(ctx,f.time,185+779*u,214+105*u,2.61,7,1);
  signalPaper(ctx,191+871*u,691-360*u-49*Math.sin(s*1.56),
    212-123*u,-.18-.19*Math.cos(s*1.61),f.time,1.41*Math.cos(.71*s));
}

function windowSeat(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/8.1,a=ease(.1,3.42,s),zoom=ease(3.16,8.1,s);
  const d=1432*s;
  const z=.71+.343*a+1.95*zoom*zoom;
  const yaw=.87*(1-a);
  const anchor=mix(911,1213,a);
  const top=570-28*a;
  const p:TrainPose={x:anchor+392*z*a,y:top+z*212,size:z,yaw,horizon:454,
    travel:d,passenger:true,bounce:.48,spark:.15};
  horizon(ctx,f,454-91*zoom,53-183*u);
  turbine(ctx,f.time,1297-185*s,569,.99,2.7);
  turbine(ctx,f.time,1641-107*s,471,.467,7.9);
  bridge(ctx,f,p);train(ctx,f,1,p);
  if(s<3.16) {
    signalPaper(ctx,201+673*a,262-85*a+37*Math.sin(s*2.3),119-a*42,
      -.11+.22*Math.cos(s*2.47),f.time,1.36+.4*Math.cos(s*2.36));
  } else {
    const b=kit(ctx);
    // Broken bands of window glare cross the frame as we draw level.
    for(let j=0;j<5;j++) {
      const x=1660-fract((s-3.16)*.37+j*.23)*2264;
      b.fill([x,0,x+39,0,x-409,1040,x-502,1040],
        b.wash(x,0,x-478,1020,'#ffffff00','#b9e9f52a','#ffffff00'));
    }
  }
  railing(ctx,p);
}

/** 78–132 s. A glint on the crease carries us from the first coded signal
 * through the pantograph, the lamp filament and the spinning wheel. */
export const departure:Reel={
  layers:[day,trainCel,crossing,capeCel,quayside,facade],
  draw(ctx,f){
    const t=f.time;
    if(t<5.2)receive(ctx,f,t);
    else if(t<11.1)climb(ctx,f,t-5.2);
    else if(t<15.7)station(ctx,f,t-11.1);
    else if(t<21.3)boarding(ctx,f,t-15.7);
    else if(t<26.7)contact(ctx,f,t-21.3);
    else if(t<31.3)ignition(ctx,f,t-26.7);
    else if(t<35.4)wheels(ctx,f,t-31.3);
    else if(t<40.8)harbor(ctx,f,t-35.4);
    else if(t<45.9)viaduct(ctx,f,t-40.8);
    else windowSeat(ctx,f,t-45.9);
  }
};
