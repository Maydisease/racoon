import {Brush,Reel,ReelFrame,ease,fract,glow,kit,mix,reach,unit} from './art';
import {Deck,bridge,downpour,fragment,railing} from './bridge';
import {TrainPose,railProject,train,rainCel} from './train';
import {day,seascape,storm,turbine} from './water';
import {capeCel,headland,shadow,signalPaper,sparks} from './flight';
import {lightning,rain,roller,spray,surgeCel} from './squall';
import {courier} from './boy';
import {track,travel} from '../../../scenery/lens';

function bay(ctx:Brush,f:ReelFrame,y:number,pan:number,far=true) {
  seascape(ctx,f,{weather:'rain',horizon:y,pan,depth:1.25});
  if(!far)return;
  for(const [x,s] of [[146,.41],[382,.17],[672,.27],[954,.33],[1418,.55]]) {
    turbine(ctx,f.time,x+pan*1.31,y+31*s+13,s,x,'rain');
  }
}

function cone(ctx:Brush,p:TrainPose) {
  if(p.yaw==null||p.yaw<.12||p.x<-120)return;
  const a=railProject(p)(1040,-106,137);
  const {fill,wash}=kit(ctx);
  const z=Math.min(2.2,p.size),u=a.x+667*z;
  for(let k=0;k<6;k++) {
    const wide=14+11*k;
    fill([a.x-7*z,a.y-15*z,u,a.y+(45-wide)*z,u,a.y+(54+wide)*z,a.x-5*z,a.y+16*z],
      wash(a.x,a.y,u,a.y,'#ffce7c19','#ffbd670c','#ffe4ac00'));
  }
  glow(ctx,a.x,a.y,152*z,'#ffd276',.47,.34);
}

function exposed(ctx:Brush,f:ReelFrame,p:TrainPose,d:Deck={}) {
  const deck={rain:true,...d};
  bridge(ctx,f,p,deck);
  cone(ctx,p);
  train(ctx,f,1,{rain:true,...p});
  railing(ctx,p,deck);
}

function squall(ctx:Brush,f:ReelFrame,s:number) {
  const u=s/5.4,sky=478+31*u;
  const cover=ease(.08,4.4,s);
  const pan=134-198*u;
  bay(ctx,f,sky,pan,false);
  if(cover<.998) {
    // The sun vanishes behind a passing squall. Only the two weather
    // plates dissolve. Turbines, contact line, headlamp and rain stay sharp.
    ctx.save();
    ctx.globalAlpha*=1-cover;
    seascape(ctx,f,{horizon:sky,pan,layer:4});
    ctx.restore();
  }
  turbine(ctx,s,1419-235*u,sky+85,.83,2.67,'rain');
  turbine(ctx,s,624-118*u,sky+48,.41,5.39,'rain');
  turbine(ctx,s,364-67*u,sky+36,.29,2.01,'rain');
  const p:TrainPose={x:1201-113*u,y:667+58*u,size:.64+.245*u,yaw:.76+.16*u,horizon:sky,
    travel:1237*s,bounce:.93,passenger:true,spark:.12};
  exposed(ctx,f,p);
  rain(ctx,s,ease(.45,4.36,s),u);
}

function gale(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.2;
  const y=416+56*u;
  const shake=reach(s,1.33,1.52,1.68,2.73);
  const pulse=reach(s,1.28,1.42,1.53,2.09);
  bay(ctx,f,y,-37-129*u);
  turbine(ctx,t,638-176*u,y+52,1.22,4.819,'rain');
  lightning(ctx,392,y,pulse,3256);
  const p:TrainPose={x:927+94*u+6*shake*Math.sin(t*36),y:734-96*u,size:1.43-.47*u,yaw:1.01-.15*u,
    travel:1311*s+370,horizon:y,passenger:true,spark:.32+.23*Math.sin(13.1*t),bounce:1.89};
  exposed(ctx,f,p);
  const bulb=railProject(p)(1040,-105,137);
  glow(ctx,bulb.x,bulb.y,212,'#ffa544',.65);
  if(pulse>.01){
    const b=kit(ctx);
    const x=railProject(p);
    const edge=[x(0,-312),x(1040,-316),x(1040,-313,226)];
    b.line(edge.flatMap(a=>[a.x,a.y]),'#ebf9ff',3.17*pulse);
  }
  spray(ctx,t,325,928,346,reach(s,1.06,1.35,1.9,3.05),1625);
  rain(ctx,t,1,.81+shake);
}

function fallen(ctx:Brush,f:ReelFrame,x:number,y:number,z:number,s:number) {
  const b=kit(ctx,55568);
  ctx.save();ctx.translate(x,y);ctx.scale(z,z);
  // Each severed panel keeps its own centre of mass, angular velocity and
  // time of release. The underside drops first, then the upper flange tears.
  for(let j=0;j<3;j++) {
    const r=Math.max(0,s-[.21,0,.13][j]);
    const a=[0,248,517][j],w=[248,269,251][j];
    const down=r*r*(374+73*j);
    if(down>1432)continue;
    ctx.save();ctx.translate(a+w*.5-[37,151,72][j]*r,down);
    ctx.rotate([.54,-1.47,.91][j]*r);ctx.translate(-w*.5,0);
    fragment(ctx,f,2,a,w);
    b.line([0,-73,w,-73],'#211f35',5.06);
    b.line([0,-75,w,-75],'#c5d2d5',1.63);
    for(let i=9;i<w;i+=113)b.line([i,-75,i,7],'#172338',7.21);
    ctx.restore();
  }
  if(s>0)for(let j=0;j<74;j++){
    const r=Math.max(0,s-b.rand()*.22);
    const x=768*b.rand()+r*(b.rand()-.71)*586;
    const y=r*r*463-r*(116+381*b.rand());
    const len=13+b.rand()*105,thick=3+b.rand()*19;
    if(y>1085)continue;
    ctx.save();ctx.translate(x,y);ctx.rotate(j*3.28+r*(1.24+b.rand()*6)*(j%2?-1:1));
    b.fill([-len*.5,-thick*.5,len*.5,-thick*.4,len*.45,thick*.41,-len*.35,thick*.5],
      j%3?'#465a6f':'#865346','#151932',2);
    b.line([-len*.47,-thick*.51,len*.5,-thick*.41],'#b4c7d7',1.75);
    ctx.restore();
  }
  ctx.restore();
}

function fracture(ctx:Brush,f:ReelFrame,s:number,close=false) {
  const t=f.time;
  const collapse=close?s+.33:s-4.94;
  const launch=close?1:ease(.03,4.67,s);
  const quake=reach(collapse,-.11,.08,.31,1.47);
  const x=(close?319:1008)+quake*9*Math.sin(t*33.3);
  const y=(close?476:595)+quake*12*Math.sin(t*38.76);
  const z=close?1.23:.471;
  const sea=close?333:432;
  bay(ctx,f,sea,145-46*s,!close);
  if(!close) turbine(ctx,t,1271,sea+46,.54,2.83,'rain');
  lightning(ctx,x+(close?817:204),sea,reach(collapse,-.69,-.53,-.38,.37),52176);
  // The first wave is behind the steelwork. A separate crest spills over
  // the foreground and hides the broken ends momentarily.
  roller(ctx,f,x+501*(1-launch)-(close?137:311)*launch-282*Math.max(0,collapse),
    931+261*(1-launch)+194*ease(.08,2.49,collapse),close?1.43:1.11,launch);
  const pos=close?-112:173+s*65;
  const near:TrainPose={x:pos,y,size:z,horizon:sea,travel:(pos-x)/z-1040,
    passenger:true,bounce:1.21,spark:.28};
  const limit=1040+(x-pos)/z;
  const far:TrainPose={x:x+768*z,y,size:z,horizon:sea,travel:-1040};
  bridge(ctx,f,far,{from:1040,rain:true,wire:false});
  railing(ctx,far,{from:1040,rain:true});
  fallen(ctx,f,x,y,z,collapse);
  exposed(ctx,f,near,{to:limit,sag:488*ease(-.04,.79,collapse)});
  const burst=reach(collapse,-.4,.11,.95,2.54);
  spray(ctx,t,x+251*z,y+21,close?898:522,burst,56485);
  spray(ctx,t,x+541*z,y+16,close?561:413,burst,35127);
  if(close) {
    roller(ctx,f,1124-629*s,1271+163*ease(.76,2.64,s),1.34,1);
    spray(ctx,t,1014-293*s,872,756,reach(s,0,.79,1.26,3.34),5213);
  }
  sparks(ctx,x,y,t,1.4,reach(collapse,-.1,.02,.38,.92));
  rain(ctx,t,1,1.11);
}

function brake(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/5.2;
  const d=1329*s-92*s*s;
  const sh=(1-.47*u)*7.2*Math.sin(32.37*t);
  const y=782-97*u+sh,z=2.86-.96*u;
  const p:TrainPose={x:1217+214*z-217*u,y,size:z,travel:d,horizon:521,bounce:1.9,
    rain:true,passenger:true};
  bay(ctx,f,491,160-81*u,false);
  bridge(ctx,f,p,{rain:true,bars:false,wire:false,poles:false});
  train(ctx,f,1,p);
  for(const dx of [-49,49]) {
    const at=railProject(p)(826+dx);
    const k=reach(s,.01,.41,3.46,5.43)*(.81+.18*Math.sin(t*26.5+dx));
    sparks(ctx,at.x,at.y,t+dx*.15,2.4,k);
    sparks(ctx,at.x-11,at.y-4,t*.61,1.44,k*.91);
    spray(ctx,t,at.x-83,at.y,145,.67,1126+dx);
  }
  const {line,rand}=kit(ctx,4718);
  for(let i=0;i<38;i++) {
    const v=fract(rand()+d*.00074);
    const p=1183-1311*v,py=y+v*(118+rand()*91)+sh;
    if(v>.92)continue;
    line([p,py,p+27+rand()*74,py-v*18],i%3?'#f88b34c1':'#fff3b5dc',.91+rand()*2.4);
  }
  rain(ctx,t,1,.83,y);
}

export function damaged(ctx:Brush,f:ReelFrame,p:TrainPose,stop:number,bars=false) {
  const limit=1040+(stop-p.x)/p.size;
  exposed(ctx,f,p,{to:limit,rain:true,bars,sag:302});
  const {line,fill}=kit(ctx);
  const z=p.size;
  ctx.save();ctx.translate(stop,p.y);ctx.scale(z,z);
  fill([-13,8,26,10,24,18,4,23,30,46,0,39,8,67,-3,56,-16,83,-18,35],'#54414a','#12162a',2.2);
  line([-8,-2,37,-2,78,16,103,38],'#141927',9.17);
  line([-9,-6,39,-6,79,12,105,34],'#b5d6de',2.41);
  line([-37,-2,-32,-68,2,-66,73,-37,117,6],darkRail,6.6);
  line([-34,-67,1,-69,75,-42,120,2],'#b4d5e7',2.44);
  line([-24,50,12,138,-14,239],darkRail,11.22);
  line([-18,53,18,145,-7,236],'#b26849',3.44);
  line([-31,92,-23,134,22,207,-11,313],darkRail,3.61);
  ctx.restore();
}

const darkRail='#21233c';
function halt(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time;
  const slow=1-(1-unit(s/2.13))**2;
  const zoom=ease(1.72,5.18,s);
  const x=mix(81,466,slow)+92*zoom,y=748+87*zoom;
  const size=1.07+.44*zoom;
  const door=ease(2.09,2.88,s);
  const p:TrainPose={x,y,size,travel:378*slow,passenger:s<2.08,bounce:1-slow,
    collector:1-.71*ease(.34,1.92,s),doors:door};
  const stop=1193+zoom*429;
  bay(ctx,f,431+28*zoom,-176+80*zoom);
  damaged(ctx,f,p,stop);
  sparks(ctx,x-165*size,y,t,1.42,1-slow);
  const out=ease(2.81,4.72,s);
  const bx=x-145*size+19*out,by=y-71*size+out*(72*size);
  if(out>.001) {
    ctx.save();ctx.globalAlpha*=ease(0,.34,out);
    shadow(ctx,bx,by,186*size);
    courier(ctx,t,bx,by,186*size*(.89+.11*out),{
      wet:ease(2.71,3.26,s),gaze:-.25+.45*ease(4.09,5.27,s),wind:.92,
      step:reach(s,2.87,3.46,3.84,4.43),lean:.28-.19*ease(4.19,5.31,s),
      motion:reach(s,2.67,3.07,4.03,4.87),pace:out*.47,
    });
    ctx.restore();
  }
  spray(ctx,t,stop+81,y+169,407,reach(s,.1,1.32,2.61,4.69),525);
  rain(ctx,t,1,.77,y+4);
}

function dash(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time;
  const u=unit(s/5.4),run=1-ease(3.67,5.23,s);
  const speed=1-(1-unit(s/5.08))**1.58;
  const x=347+79*u,y=811-69*u;
  const near=mix(553,-908,speed);
  const z=1.53-.42*u,h=z*192;
  const stop=near+1469;
  const p:TrainPose={x:near,y,size:z,travel:664,collector:.26,doors:1};
  bay(ctx,f,423-76*u,76-228*u);
  turbine(ctx,t,1263-258*speed,444-76*u,.94,4.83,'rain');
  damaged(ctx,f,p,stop);
  const stride=(554-near)/((z+1.53)*96);
  shadow(ctx,x,y,h);
  courier(ctx,t,x,y,h,{running:true,pace:stride,motion:run,
    lean:.13+.15*run,wet:1,wind:1,gaze:-.16+.41*(1-run),shield:ease(4.21,5.29,s)});
  if(run>.05) spray(ctx,t,x-26,y,57,run,783);
  spray(ctx,t,stop+112,855,392,reach(s,3.1,3.72,4.11,5.39),8834);
  rain(ctx,t,1,.96,y);
}

function distress(ctx:Brush,f:ReelFrame,s:number) {
  const t=f.time,u=s/4.8,push=ease(0,4.8,s);
  const sea=479-76*u;
  bay(ctx,f,sea,13-57*u,false);
  const size=.424+.145*push;
  const bx=1223-24*push,by=sea-85+17*u;
  const strength=s*.93;
  headland(ctx,f,bx,by,size,strength,3,'rain');
  lightning(ctx,327,sea,reach(s,3.16,3.22,3.29,3.75),16653);
  const p:TrainPose={x:-687,y:867+95*u,size:1.85,travel:699};
  damaged(ctx,f,p,581-34*u);
  const h=453+116*push;
  shadow(ctx,374,p.y,h);
  courier(ctx,t,374,p.y,h,{lean:.12,gaze:.07-.42*ease(.02,1.55,s),
    shield:1-ease(3.26,4.63,s),wet:1,wind:1.21,reach:ease(3.42,4.71,s)});
  if(s>3.54) {
    const q=ease(3.54,4.65,s);
    ctx.save();ctx.globalAlpha*=q;
    signalPaper(ctx,506,p.y-.83*h+24*(1-q),177*q,-.22,t,1.73);
    ctx.restore();
  }
  spray(ctx,t,755,902,568,reach(s,.34,.76,1.39,2.5),8348);
  rain(ctx,t,.89,.71,p.y);
}

/** A single shot crosses the 224 s reel boundary. The first four cels
 * have the same order in both reels. Only the incoming reel has the
 * extra trough layer. Continue the train, spray, cloth and rain clocks
 * on the outgoing timebase, even when seeking directly into the dive. */
export function slip(ctx:Brush,f:ReelFrame,s:number,
  trough?:(sea:number,shift:number,amount:number)=>void) {
  const t=41.4+s;
  const after=Math.max(0,s-4.6),pan=travel(after,0,2.92,.3);
  const d=ease(.23,2.46,s);
  // Brake the lateral motion over the first four tenths of a second.
  // This keeps the speed and heading at the splice as well as its image.
  const stop=unit(after/.42);
  const shift=36-112*Math.min(s,4.6)/4.6-112/4.6*after*(1-stop)**2+128*pan;
  const sea=427-229*d-43*pan;
  seascape(ctx,f,{weather:'rain',horizon:sea,pan:shift,depth:1.25+.35*pan});
  if(trough&&pan>0)trough(sea,shift,ease(0,.61,pan));
  headland(ctx,f,1186-129*d+88*pan,sea-61,.49-.11*d,4.69+s,3,'rain');
  const y=942-506*d+193*pan;
  // A square crop would remove the boy just as he follows the letter
  // over the edge. Keep the torn deck, his feet and sleeve together.
  const gap=f.panel?f.panel.left-f.view[0]:1586;
  const narrow=1-ease(396,430,gap);
  const x=376-254*d+132*pan,h=563-187.52*pan;
  const side=f.view[0]+gap*(.362-.071*d+.082*pan);
  if(narrow){
    ctx.save();
    ctx.translate(mix(x,side,narrow),y+64*narrow*d);
    ctx.scale(1-.257*narrow,1-.257*narrow);
    ctx.translate(-x,-y);
  }
  const p:TrainPose={x:-723,y,size:1.89-.63*pan,travel:741};
  damaged(ctx,trough?{...f,time:t}:f,p,641-287*d+92*pan);
  shadow(ctx,x,y,h);
  courier(ctx,t,x,y,h,{lean:.128+.37*d-.17*pan,gaze:-.35+.96*d-.22*pan,
    reach:1-.73*pan,wind:1.15,wet:1,step:.51*d-.44*pan});
  if(narrow)ctx.restore();
  const drift=ease(.26,3.97,s);
  const lift=reach(s,.24,1.23,1.32,2.91);
  let xx=518+688*drift-89*ease(3.53,4.6,s);
  let yy=471+318*ease(1.72,4.6,s)-176*lift+28*Math.sin(3.45*s);
  if(after>0) {
    const y0=789+28*Math.sin(3.45*4.6),vy=28*3.45*Math.cos(3.45*4.6);
    [xx,yy]=track(after,[[0,1117,y0],[1.04,1231,655],[1.83,1154,702],[2.88,1043,966]]);
    yy+=vy*after*(1-unit(after/1.04))**2;
  }
  const angle=-.21+.64*d+.71*Math.sin(2.62*s)*d;
  const roll=1.69+d*(s*2.04-.53)+.48*after*ease(0,.53,after);
  const w=183+69*d-157*pan;
  if(narrow&&f.panel){
    const limit=f.view[0]+f.view[2]-.52*w-12;
    const drift=side+112+(xx-518)*(limit-side-112)/715;
    // In the gust the paper has to clear the top of the glass before
    // pitching right. Blend back to the same descent before the splice.
    const top=Math.min(239,f.panel.top-98);
    const [ax,ay]=track(s,[[0,side+127,471],[.54,side+134,346],[1.17,f.panel.left+12,top],
      [1.84,f.panel.right-11,top-14],[2.38,f.panel.right+126,top+52],[3.3,limit-6,613]]);
    const glide=ease(2.53,3.49,s);
    xx=mix(xx,mix(ax,drift,glide),narrow);
    yy=mix(yy,mix(ay,yy,glide),narrow);
  }
  signalPaper(ctx,xx,yy,w*(1-.21*narrow),angle,t,roll);
  spray(ctx,t,523-131*d+94*pan,843+111*pan,321,.55,19217);
  spray(ctx,after+3,xx+65,886,273,unit((after-1.95)/.84),7246);
  rain(ctx,t,.94,.84);
}

/** 178–224 s. Lightning illuminates the approaching wall of water, then
 * three separate releases expose the gap before the brake shoes engage. */
export const washout:Reel={
  layers:[storm,rainCel,downpour,capeCel,day,surgeCel],
  draw(ctx,f){
    const t=f.time;
    if(t<5.4)squall(ctx,f,t);
    else if(t<10.6)gale(ctx,f,t-5.4);
    else if(t<16.2)fracture(ctx,f,t-10.6);
    else if(t<20.8)fracture(ctx,f,t-16.2,true);
    else if(t<26)brake(ctx,f,t-20.8);
    else if(t<31.2)halt(ctx,f,t-26);
    else if(t<36.6)dash(ctx,f,t-31.2);
    else if(t<41.4)distress(ctx,f,t-36.6);
    else slip(ctx,f,t-41.4);
  }
};
