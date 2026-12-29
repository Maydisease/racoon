import {ease,reach,unit} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import type {Reel,ReelFrame} from '../../../scenery/reel';
import {raven} from '../descent/raven';
import {bloom} from '../fire';
import {mix,Pen} from '../hearth/brush';
import {drawBody,locate,Person} from '../hearth/figure';
import {pi} from './brass';
import {district} from './district';
import {arrival,carriage,clockwork,elevation,headstock,rails} from './haul';
import {machinery,part} from './parts';
import {axle,bakery,bearing,ground,quay,quayFire,spool} from './quay';
import {bank,cinders,landingStage,neighbourhood,sky,spire,swarf} from './support';
import {belfry,cabinBerth,landing} from './tower';
import {scud,vespers} from './weather';

const towerX=arrival-cabinBerth,towerY=elevation(arrival)-landing;

function run(t:number):number {
  return track(t,[[0,bakery,0],[2.2,-1189,0],[5.6,-918,0],[9.23,-662,0],
    [12.2,-437,0],[16.2,-208,0],[19,-41,0],[20.04,-8,0]])[0];
}
function runner(f:ReelFrame,x:number):Person {
  const t=f.time;
  const pace=(.68+.23*reach(t,2.36,4.06,11.8,14.61))*reach(t,.07,.98,19.3,20.08);
  const y=ground(x);
  const glance=reach(t,5.54,6.88,7.66,8.28)+reach(t,9.32,11.5,16.34,17.54);
  return {t:f.seconds,role:'child',x,y,height:88,face:1,carry:'handle',
    pace,step:(x-bakery)/28.16,raise:.13+.31*reach(t,8.09,8.96,9.32,10.79)+.29*ease(17.8,19.3,t),
    glow:1,wind:.74+.25*Math.cos(3.1*t),look:.72*glance-.64*reach(t,8.14,8.64,9.31,10.23),
    smile:.75-.42*ease(6.14,7.56,t),worry:.51*reach(t,7.78,8.61,9.31,11.14),
    blink:blink(t,1.15,4.82,8.02,10.13,17.91,19.62),gaze:.46+.38*glance};
}

function turn(t:number):number {
  const release=travel(t,11.78,16.67,.23);
  const load=reach(t,11.59,12.47,12.51,13.13);
  return -.32+.198*ease(5.43,11.67,t)+.059*load-.57*release
    +.46*travel(t,16.34,20.28,.18)+.016*Math.sin(3.24*t)*load;
}

function footway(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const x=run(t),street=t<5.59;
  const u=street?ease(-.73,6.1,t):ease(4.82,12.6,t);
  const px=sight(f,street?367-65*u:281+136*u,'left',98);
  const py=street?707-61*u:602-61*Math.sin(pi*u)+68*u;
  const z=street?mix(2.86,1.71,u):.989+.34*u+.093*Math.cos(2*pi*u);
  sky(f,17-t*3);
  neighbourhood(c,f,153-20*t,13,1.06,.18+t*.054);
  bank(c,f,954-29*t,868,1940,547,.79);
  c.save();
  aim(c,x,0,px,py,z,-.012*Math.cos(t*.82));
  f.blit(3);
  quayFire(c,t);
  clockwork(c,f,turn(t));
  rails(c,f,-116,1673);
  carriage(c,f,0,0,0,undefined,.43);
  p.pool(x,ground(x),41,8,'#130915d9','#120b1300');
  drawBody(p,locate(runner(f,x)));
  c.restore();
  cinders(c,t,-72*t,-31*t,74);
}

/** A delayed pawl seats under tension. The kick reaches the larger cog one
 * tooth later, under the sparks at the two pitch tangencies. */
function release(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const [x,y]=track(t,[[11.49,spool[0]-16,spool[1]+49],[13.16,bearing[0]+62,bearing[1]-35],
    [14.72,axle[0]-86,axle[1]-125],[16.43,axle[0]+62,axle[1]-15]]);
  const punch=reach(t,12.74,12.82,12.84,13.27)+reach(t,14.22,14.26,14.33,14.81);
  const roll=Math.sin(41*t)*.013*punch+.093*Math.cos((t-11.3)*.66);
  const z=mix(3.86,2.14,ease(12.23,16.77,t));
  const px=sight(f,374,'left',122);
  sky(f,-35);
  neighbourhood(c,f,-74,21,1.03,.87);
  bank(c,f,1185-33*(t-12),828,2276,453,.77);
  c.save();
  aim(c,x,y,px,447+punch*6.67*Math.cos(t*37),z,roll);
  f.blit(3);
  clockwork(c,f,turn(t));
  const a=bearing[0]+(spool[0]-bearing[0])*.6;
  const b=bearing[1]+(spool[1]-bearing[1])*.6;
  const u=axle[0]+(bearing[0]-axle[0])*2/3;
  const v=axle[1]+(bearing[1]-axle[1])*2/3;
  swarf(c,t-12.71,a,b,127,49,1,59);
  swarf(c,t-14.19,u,v,181,73,1,86);
  bloom(c,a,b,87,reach(t,12.71,12.84,12.97,13.62));
  bloom(c,u,v,104,reach(t,14.22,14.31,14.44,15.25));
  rails(c,f,-115,988);
  carriage(c,f,0,0,0,undefined,.62);
  if(t>15.3)drawBody(p,locate(runner(f,run(t))));
  c.restore();
  cinders(c,t,-34*t,-54*t,136);
}

function passenger(f:ReelFrame):Person {
  const t=f.time;
  const turn=reach(t,22.01,23.09,24.25,25.76);
  const bird=reach(t,25.32,26.71,28.32,30.04);
  const brake=reach(t,38.82,39.89,40.18,41.32);
  const leave=travel(t,41.19,46.33,.15);
  const gait=reach(t,41.21,41.91,45.62,46.42);
  return {
    role:'child',t:f.seconds,x:-8+4*Math.sin(t*2.25)*brake+352*leave,y:0,height:88,
    bend:.18*brake-.11*reach(t,20.45,21.62,22.21,23.61)+.073*bird,
    back:turn>.57,reverseHead:turn>.49,carry:'handle',raise:.42+.39*bird-.22*brake-.19*leave,
    face:1,pace:gait*.73,step:leave*12.5,wind:.65+.26*Math.sin(t*2.3),
    look:.43*turn+.32*Math.cos(2.84*t)*bird-.28*brake+.57*ease(33.7,36.22,t)
      +.54*ease(43.59,45.23,t),smile:.35+.55*bird-.21*brake,
    gaze:.57+.32*bird,worry:.34*brake,blink:blink(t,21.83,25.91,27.55,29.2,33.52,36.76,39.85,42.36,45.17),
  };
}

function cableDistance(t:number):number {
  return travel(t,20.45,40.83,.139)*arrival;
}

function sway(t:number):number {
  const ride=reach(t,20.44,22.19,39.29,40.86);
  const brake=reach(t,38.34,39.57,39.98,40.83);
  return ride*(.025*Math.sin(2.47*t)+.014*Math.sin(3.32*t))
    +.071*reach(t,20.44,21.76,22.01,23.22)
    -.109*brake+.056*reach(t,40.04,40.54,40.66,41.21)
    -.111*reach(t,30.7,31.64,31.77,32.69)
    +.061*reach(t,31.89,32.7,32.8,33.82);
}

function ferryView(p:Pen,f:ReelFrame,px:number,py:number,z:number,roll:number):void {
  const c=p.ctx,t=f.time,x=cableDistance(t);
  const actor=t<20.046?runner(f,run(t)):passenger(f);
  const centre=x+(t<20.046?actor.x:t>41.19?actor.x+8:0);
  const left=centre-(px+193)/z,right=centre+(1782-px)/z;
  c.save();
  aim(c,centre,elevation(x),px,py,z,roll);
  if(left<0){
    f.blit(3);
    quayFire(c,t);
    clockwork(c,f,turn(t)+x/183);
  }
  if(right>towerX-850){
    c.save();
    c.translate(towerX,towerY);
    spire(c,f,1.02,.89,.009*Math.sin(t*1.4),-.012*Math.cos(t*1.4));
    landingStage(c,f);
    headstock(c,f,x/27);
    c.restore();
  }
  rails(c,f,left,right);
  const gate=reach(t,20.12,20.58,40.63,41.21);
  carriage(c,f,x,sway(t),gate,actor,1+.57*Math.cos(t*2.62));
  c.restore();
}

function embark(p:Pen,f:ReelFrame):void {
  const t=f.time,c=p.ctx,u=ease(16.09,22.81,t);
  const px=sight(f,286+88*u,'left',166);
  sky(f,-20*u);
  neighbourhood(c,f,-158+26*u,-82+67*u,1.13,.99);
  bank(c,f,958-81*u,822+40*u,2170,543,.69);
  ferryView(p,f,px,707-38*u,1.74+.63*u,.014*Math.sin(t*1.31));
  cinders(c,t,-106*t,-48*t,81);
}

/** The recognisable red ankle ribbon reappears in the glass as the bird
 * catches up, then overtakes the car and leads it over the high saddle. */
function race(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const close=t>=25.41;
  const u=close?ease(24.78,30.44,t):ease(21.29,26.09,t);
  const px=sight(f,close?379-71*u:335+87*u,'left',159);
  const py=close?694-55*u:591-108*u;
  const z=close?3.04+.42*u:1.49-.61*u;
  const roll=close?.045*Math.sin(t*.84):-.044-.093*Math.sin(u*pi);
  sky(f,62-14*(t-22),-31+9*(t-22));
  neighbourhood(c,f,123-54*(t-22),-176+42*(t-22),1.19,1.05);
  bank(c,f,1692-154*(t-22),682+36*(t-22),1783,523,.81,-.18);
  bank(c,f,2391-177*(t-22),241+108*(t-22),2064,439,.51,-.14);
  ferryView(p,f,px,py,z,roll);
  if(t>23.13) {
    const [x,y]=close?
      track(t,[[25.16,1031,766],[26.45,1160,542],[27.73,1191,361],[28.44,1340,395],[29.73,1908,107]]):
      track(t,[[23.13,-191,822],[24.74,484,631],[25.59,835,560]]);
    const bird=close?mix(sight(f,1191,'right',122),x,unit(Math.abs(t-27.31)*.59)):x;
    const bx=close&&f.panel?mix(sight(f,bird,'right',126),bird,ease(27.36,28.11,t)):bird;
    const flap=reach(t,23.14,23.56,26.39,27.17)+reach(t,27.61,28.07,29.51,30.21);
    raven(p,{t:f.seconds,x:bx,y:y+12*Math.cos(t*4.3),scale:close?1.16-.34*u:.34,
      face:1,angle:-.21+.16*Math.sin(t*3.03),lift:1,beat:.32+.68*flap,
      phase:t*9.56,look:Math.cos(t*2.84)*.15,tag:1,call:reach(t,27.05,27.31,27.42,27.64)});
  }
  bank(c,f,2484-481*(t-22),886+36*Math.cos(t),1711,481,.64,-.16);
  cinders(c,t,-226*t,-67*t,131);
}

function ridge(p:Pen,f:ReelFrame):void{
  const c=p.ctx,t=f.time,u=ease(28.5,35.98,t);
  const px=sight(f,296+123*u,'left',111);
  sky(f,49-66*u,37);
  neighbourhood(c,f,113-246*u,328-82*u,1.09,1);
  bank(c,f,1028-92*(t-29),872,2257,531,.67);
  ferryView(p,f,px,369+198*u,.773+.162*u,-.079+.18*u);
  // Passing buttresses give the foreground a greater angular velocity than
  // the saddle. Their tips never coincide with the child for a held pose.
  const x=1793-(t-30.31)*623;
  part(c,f,'pier',x,513-43*u,1.52);
  part(c,f,'pier',x+411,681-146*u,1.36);
  bank(c,f,2361-218*(t-29),822-69*u,2167,593,.76);
  cinders(c,t,-334*t,56*t,138);
}

function across(p:Pen,f:ReelFrame):void{
  const t=f.time,c=p.ctx,u=ease(34.66,41.43,t);
  const px=sight(f,249+198*u,'left',119);
  sky(f,15-42*u,-28);
  neighbourhood(c,f,84-111*u,-34+21*u,1.003,.99);
  bank(c,f,919-366*u,898-52*u,2138,479,.73,-.05);
  ferryView(p,f,px,408+256*u,1.12+.064*Math.cos(u*2*pi),-.014*Math.cos(pi*u));
  bank(c,f,683-435*u,1007-52*u,1381,418,.41,-.054);
  cinders(c,t,-129*t,-24*t,93);
}

function disembark(p:Pen,f:ReelFrame):void {
  const t=f.time,c=p.ctx,u=ease(40.63,46.81,t);
  const px=sight(f,295+124*u,'left',129);
  sky(f,-18*u,6);
  neighbourhood(c,f,-22-119*u,-113,1.16,1);
  bank(c,f,851-223*u,834,2170,551,.74);
  ferryView(p,f,px,688-43*u,2.71-.76*u,.01*Math.cos(t));
  cinders(c,t,-114*t,-32*t,77);
}

export const ascent:Reel={
  layers:[vespers,district,belfry,quay,machinery,scud],
  draw(c,f) {
    const p=new Pen(c),t=f.time;
    if(t<11.62)footway(p,f);
    else if(t<16.19)release(p,f);
    else if(t<22.03)embark(p,f);
    else if(t<29.52)race(p,f);
    else if(t<35.2)ridge(p,f);
    else if(t<41.04)across(p,f);
    else disembark(p,f);
  }
};
