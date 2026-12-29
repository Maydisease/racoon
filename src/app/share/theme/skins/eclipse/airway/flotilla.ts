import {ease,reach} from '../../../scenery/direction';
import {blink,sight,track} from '../../../scenery/lens';
import type {Reel,ReelFrame} from '../../../scenery/reel';
import {raven} from '../descent/raven';
import {bloom} from '../fire';
import {mix,Pen,V} from '../hearth/brush';
import {drawBody,locate} from '../hearth/figure';
import {district,districtLights} from './district';
import {pennant,wake} from './fabric';
import {family} from './family';
import {drawFerry,ferryFront,ferryRear} from './ferry';
import {crossing,lift,river} from './fleet';
import {arcade,arcadePitch,loggia,votive} from './offerings';
import {machinery,part} from './parts';
import {opening,ringing} from './resonance';
import {bank,cinders,neighbourhood} from './support';
import {belfry} from './tower';
import {crown} from './firmament';
import {passage} from './banks';
import {darkFront,dawn,cloudSea,sunbeams} from './weather';

function sun(p:Pen,f:ReelFrame,source:V,scale:number,heat:number):void {
  f.blit(0,source[0]-1090*scale,source[1]-232*scale,1586*scale,992*scale);
  sunbeams(p.ctx,f,...source,heat,.94+.18*scale);
}

function reply(p:Pen,f:ReelFrame,panoramic:boolean):void {
  const c=p.ctx,t=f.time;
  const u=panoramic?ease(14.57,20.31,t):ease(9.82,16.12,t);
  const source:V=panoramic?[1179-94*u,217-51*u]:[1023-64*u,196+31*u];
  sun(p,f,source,panoramic?1.18:1.32,.78+.24*u);
  const dx=panoramic?-193+254*u:-146+94*u;
  const dy=panoramic?-133+261*u:21+52*u;
  const z=panoramic?1.33-.39*u:1.18-.11*u;
  p.begin(dx,dy,z);
  f.blit(1);
  const phase=.16+ease(10.59,15.61,t);
  districtLights(c,f.seconds,phase,true);
  lift(p,f);
  p.end();
  bank(c,f,657+153*u,964-61*u,2431,592,.68,-.108);
  bank(c,f,-356+713*u,723+226*u,1783,491,.49,.17);
  if(!panoramic)family(p,f);
  cinders(c,t,-28*t,-57*t,127);
}

function through(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time,u=ease(18.97,22.9,t);
  const source:V=[1175-106*u,236-86*u];
  sun(p,f,source,1.18,.91);
  neighbourhood(c,f,115-292*u,31+63*u,1.19,1.21);
  bank(c,f,1164-451*u,836-68*u,2066,651,.63);
  p.begin(59-215*u,43+91*u,1.02);
  lift(p,f);
  p.end();
  const step=185-(t-19.46)*438;
  p.begin(step,-96,1.21,-.046);
  const a=Math.floor(-step/arcadePitch/1.21);
  for(let i=a-1;i<=a+2;i++){
    p.begin(arcadePitch*i,0);
    f.blit(7);
    p.end();
  }
  p.end();
  const x=sight(f,293+136*u,'left',142);
  const y=682-311*u+21*Math.cos(t*2.51);
  p.begin(x,y,2.22-.73*u,-.21+.13*Math.cos(t*1.74));
  wake(c,t,51,-41,9,-278,47,1.47);
  votive(c,t,0,false);
  p.end();
  p.begin(1106+113*u,767-456*u,1.09-.59*u,-.15+.091*Math.sin(t*3.23));
  votive(c,t,1,false);
  p.end();
  cinders(c,t,-433*t,26*t,132);
}

function hero(p:Pen,f:ReelFrame,x:number,y:number,z:number,angle:number,close=false):void {
  const c=p.ctx,t=f.time;
  wake(c,f.seconds,51,x+116*z,y-17*z,389*z,71*z,1.23*z);
  if(!close){
    drawFerry(c,x,y,z,angle,f.seconds);
  }else{
    p.begin(x,y,z,angle,-1);
    ferryRear(c,f.seconds);
    const lift=reach(t,29.63,31.86,33.71,35.45);
    drawBody(p,locate({role:'child',t:f.seconds,x:5,y:0,face:1,height:88,carry:'both',
      bend:-.042+.072*lift,raise:.22+.59*lift+.063*Math.cos(t*2.23),glow:1,wind:.93,smile:.89,
      look:.24+.33*lift+.19*Math.sin(t*1.64),gaze:.76+.18*lift,
      mouth:.25*reach(t,30.67,31.28,31.81,32.11),blink:blink(t,30.76,32.96,34.67),warmth:1}));
    ferryFront(c,f.seconds);
    p.end();
  }
  p.begin(x,y,z,angle,-1);
  bloom(c,112,-73,62,.29+.092*Math.cos(t*4.26));
  bloom(c,0,26,85,.27+.069*Math.sin(t*3.76));
  p.end();
}

function crests(p:Pen,f:ReelFrame) {
  const t=f.time;
  for(const [x,y,z] of [[210+65*Math.cos(t*.58),894,1.14],[1505-72*Math.cos(t*.71),841,.94]]){
    p.begin(x,y,z,.038*Math.sin(t*.31));
    p.ctx.globalAlpha*=.9;
    f.blit(5,-832,-249,1664,519);
    p.end();
  }
}

function armada(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const u=ease(21.91,29.93,t);
  const source:V=[1163-48*u,232-59*u];
  sun(p,f,source,1.17,1.27);
  neighbourhood(c,f,68-97*u,196+115*u,1.004,1.29);
  bank(c,f,736+324*u,921-118*u,2309,708,.76,-.11);
  bank(c,f,-366+273*u,827,1862,631,.64,.12);
  river(p,f,source,1.07-.12*u,t-20,34*u,()=>crests(p,f));
  if(t>26.16){
    const [x,y]=track(t,[[26.16,1787,1104],[27.53,1507,756],[29.42,1242,566]]);
    const come=ease(26.26,29.61,t);
    hero(p,f,x,y,.49+.72*come,.08-.067*Math.sin(t*2.57));
  }
  bank(c,f,102+297*u,1012,2027,471,.46);
  cinders(c,t,-96*t,57*t,193);
}

function escort(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time,u=ease(28.63,36.27,t);
  const source:V=[733+144*u,249-55*u];
  sun(p,f,source,1.82,.77);
  neighbourhood(c,f,-339+382*u,227-154*u,1.34,1.23);
  bank(c,f,268+932*u,782+115*u,2545,841,.74,.091);
  c.save();c.globalAlpha=.78;
  crossing(p,f);
  c.restore();
  const [x,y]=track(t,[[29.01,717,507],[30.93,419,414],[32.53,312,473],
    [33.74,289,323],[35.01,97,252],[35.86,-218,274]]);
  const call=reach(t,30.87,31.13,31.44,31.61)+reach(t,32.01,32.11,32.37,32.52);
  const glide=reach(t,30.23,30.64,31.62,32.21)+reach(t,33.31,33.52,34.21,34.89);
  const focus=reach(t,29.21,30.79,33.27,34.64);
  const bird=mix(x,sight(f,332,'left',149),focus*.73);
  const bx=f.panel?mix(sight(f,bird,'left',131),bird,ease(33.37,34.11,t)):bird;
  raven(p,{t:f.seconds,x:bx,y:y+18*Math.sin(t*4.16),face:-1,tag:1,lift:1,
    beat:1-.75*glide,phase:t*9.41,call,scale:1.26-.33*u,angle:-.09+.19*Math.cos(3*t),look:-.21});
  const px=sight(f,f.panel?1275-37*u:1237-63*u,'right',163);
  const py=673-94*u+18*Math.sin(t*1.94);
  hero(p,f,px,py,(f.panel?2.43:2.69)+.39*Math.sin(Math.PI*u),.07*Math.cos(t*1.87),true);
  bank(c,f,1181+1246*u,1077,2187,486,.53);
  cinders(c,t,222*t,-83*t,144);
}

function abutment(p:Pen,f:ReelFrame,x:number,y:number,z:number):void{
  const c=p.ctx;
  if(x< -387||x>1807)return;
  p.begin(x,y,z);
  part(c,f,'pier');
  pennant(p,f.seconds,-6,18,153,34,1.29);
  p.end();
}

function parapets(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time,u=ease(34.47,42.37,t);
  const source:V=[1059+42*u,222-37*u];
  sun(p,f,source,1.26,.87);
  neighbourhood(c,f,-556+681*u,-63+88*u,1.306,1.29);
  bank(c,f,248+807*u,848-103*u,2383,586,.74,.083);
  crossing(p,f);
  const step=-1023+(t-35.48)*386;
  abutment(p,f,step,264+93*u,1.03);
  abutment(p,f,step+475,113+73*u,.954);
  abutment(p,f,step+1092,327+111*u,.81);
  crossing(p,f,true);
  const y=617+87*Math.sin(Math.PI*u)-131*u;
  const x=sight(f,1274-154*u,'right',136);
  hero(p,f,x,y,1.26-.37*u+.11*Math.cos(t*1.31),-.042+.076*Math.sin(1.64*t));
  const close=-421+(t-35.76)*678;
  abutment(p,f,close,534+216*u,1.64);
  abutment(p,f,close-1291,702-94*u,1.71);
  bank(c,f,-1617+4167*u,879+129*u,2141,601,.61);
  cinders(c,t,422*t,-33*t,172);
}

function sunrise(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time,u=ease(41.45,48.09,t);
  const source:V=[1203-142*u,219-46*u];
  sun(p,f,source,1.16,1.42);
  neighbourhood(c,f,-166+275*u,371-165*u,1.046,1.27);
  bank(c,f,689+472*u,834+74*u,2341,713,.81,-.142);
  bank(c,f,56+223*u,759+54*u,1397,676,.53,.09);
  river(p,f,source,1.61-.51*u,t-8,152-121*u,()=>crests(p,f));
  const x=sight(f,1348-146*u,'right',136);
  hero(p,f,x,618-94*u+27*Math.sin(t*1.71),.83+.51*u,.031+.048*Math.cos(t*2.19));
  cinders(c,t,-48*t,-31*t,215);
}

function returnFlight(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time,u=ease(47.43,51.96,t);
  const source:V=[868+101*u,184+51*u];
  sun(p,f,source,1.53,1.09);
  neighbourhood(c,f,-231+293*u,154-47*u,1.119,1.28);
  bank(c,f,733+483*u,744+71*u,2384,613,.77,-.116);
  crossing(p,f);
  const x=sight(f,1303-103*u,'right',169);
  const y=654-104*u+(1-u)*16*Math.sin(t*2.26);
  hero(p,f,x,y,2.13-.58*u,(.09+.029*Math.cos(2.41*t))*(1-u));
  bank(c,f,1617+291*u,967-38*u,1841,463,.44);
  cinders(c,t,158*t,-52*t,148);
  passage(c,f,5);
}

export const flotilla:Reel={
  layers:[dawn,district,belfry,darkFront,machinery,cloudSea,loggia,arcade,crown],
  draw(c,f) {
    const p=new Pen(c),t=f.time;
    if(t<5.31)ringing(p,f);
    else if(t<10.59)opening(p,f);
    else if(t<15.48)reply(p,f,false);
    else if(t<19.47)reply(p,f,true);
    else if(t<22.49)through(p,f);
    else if(t<29.34)armada(p,f);
    else if(t<35.57)escort(p,f);
    else if(t<41.72)parapets(p,f);
    else if(t<47.68)sunrise(p,f);
    else returnFlight(p,f);
  }
};
