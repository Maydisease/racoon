import {aim,sight,track,travel} from '../../../scenery/lens';
import {Brush,Reel,ReelFrame,ease,glow,kit,reach,unit} from '../tram/art';
import {signal} from '../tram/cape';
import {swimmer} from '../tram/swimmer';
import {reef,box,pillar,fronds} from './reef';
import {envelope,scatter} from './mail';
import {over} from './over';
import {under,silt,shafts,water,breath} from './light';
import {faded,bank,column,aqueduct} from './piers';
import {fins,fish,stream} from './shoal';
import {edifice} from './station';
import {stopped} from './dial';
import {manta} from './manta';
import {passage} from './passage';
import {letter} from './dive';
import {address,postcard} from './address';

function pursuit(c:Brush,f:ReelFrame) {
  const t=f.time,v=travel(t,6.48,11.32,.26);
  const x=sight(f,271+163*v,'left',143);
  const y=414+137*v+24*Math.cos(t*1.9);
  const size=627-234*v;
  under(c,f,{depth:.34+.27*v,pan:144-269*v,bright:1.13});
  bank(c,f,1,-110-263*v,-167-224*v);
  bank(c,f,2,-29-537*v,-128-444*v);
  const rayX=756+789*v;
  manta(c,{x:rayX,y:173+214*v,z:2.11-.81*v,phase:.9*t-.61,roll:.32+.17*v,turn:.43});
  stream(c,f,4,t,{size:27,n:83,from:[-183,181],to:[1842,731],width:237,bend:-136,pace:.133,style:2});
  bank(c,f,3,1461-1572*v,-352*v,1.13);
  const a=swimmer(c,t,x,y,size,{angle:-.11+.53*v,mode:'crawl',grip:1,reach:1,phase:t*.86,
    look:-.29+.52*v,target:{x:x+size*.092,y:y+size*.21},turn:.21,
    held:(ctx,p)=>letter(ctx,p,size*.216,-.26+.12*Math.cos(t*2.8),1.11+.37*v)});
  breath(c,t,a.mouth.x,a.mouth.y,.86,24,-327,.69);
  stream(c,f,4,t,{size:87,n:64,from:[-217,521],to:[1811,733],width:363,bend:127,
    pace:.193,start:48,avoid:{x:x+size*.26,y,radius:size*.52}});
  const [px,py]=track(t,[[6.49,1897,946],[8.77,1476,695],[10.07,1166,644],[11.33,962,633]]);
  envelope(c,px,py,67+96*v,-.34+.57*Math.sin(t*1.7),.31+.48*v,t,2);
  breath(c,t,px-21,py,.39,13,-132);
  bank(c,f,3,2131-691*v,-961*v,1.65,-1);
  shafts(c,t,424,.31);
  silt(c,t,-1459*v,-375*v);
}

function lost(c:Brush,f:ReelFrame) {
  const t=f.time,u=travel(t,11.29,15.78);
  const x=sight(f,1221+34*u,'right',202);
  const y=262+82*u;
  const amber=signal(t-11.63);
  under(c,f,{depth:.67,pan:34+92*u});
  bank(c,f,1,-313+98*u,-318);
  bank(c,f,2,-112-257*u,-182);
  box(c,f,6,457+91*u,551,.89,.07);
  box(c,f,6,698+81*u,668,.64,-.05);
  box(c,f,6,x,y,1.61,-.16,amber*.83);
  // A yellow butterflyfish noses at the return slot. A single letter
  // is forced partway out by a rising bubble. Its seal answers the cape.
  const [dx,dy]=track(t,[[11.29,-748,112],[12.36,-168,139],[13.12,-67,116],
    [13.64,-158,92],[14.67,-518,-71],[15.83,-1371,-316]]);
  const [ex,ey]=track(t,[[11.31,0,0],[12.92,0,0],[13.77,-27,-4],[14.46,-87,-44],[15.83,-397,-351]]);
  const emerge=ease(12.97,14.12,t);
  const posX=x+17+ex,posY=y+126+ey;
  if(emerge>.001) {
    c.save();c.globalAlpha*=unit(3.81*emerge);
    envelope(c,posX,posY,126+93*emerge,-.22-.28*u,1.571-1.22*emerge,t,0,amber*.67);
    c.restore();
  }
  fish(c,f,4,t,x+dx,y+dy,165+94*u,-.16-.37*u,1,0,.92);
  breath(c,t,x,y+136,.96,24,-75,.81);
  breath(c,t,x+dx+61,y+dy,.63,9,-61);
  bank(c,f,7,-146,137-147*u,1);
  fronds(c,t,443,969,1.43);
  fronds(c,t,1497,1038,2.29);
  const head=sight(f,217+174*u,'left',119);
  over(c,t,head,628-83*u,1.34-.34*u,.28-.43*u);
  shafts(c,t,891,.63);
  silt(c,t,-336*u,-154*u);
}

/** The wide master. At 4:50 the near hair, clock face, stamped pillar,
 * shoal, and banking ray reach their respective marks at once. */
function square(c:Brush,f:ReelFrame) {
  const t=f.time;
  const pan=travel(t,15.73,25.42,.31)-travel(21,15.73,25.42,.31);
  const r=t-21;
  const vista=1+.118*pan;
  const close=1+.21*pan;
  under(c,f,{depth:.061+.081*pan,pan:57-121*pan,bright:1.39});
  bank(c,f,1,-231-93*pan,67-76*pan,1.17);
  bank(c,f,2,-69-92*pan,37-147*pan,.88);
  const rx=704+948*pan,ry=176-22*pan+41*Math.sin(r*.93);
  manta(c,{x:rx,y:ry,z:2.01-.62*pan,phase:3.76+r*.91,roll:-.04-.11*pan,turn:.13+.11*pan});
  c.save();
  const shift=f.panel?sight(f,1259,'right',109)-1259:0;
  aim(c,1259,224,1259-226*pan+shift,224-67*pan,vista);
  f.blit(5);
  stopped(c,t);
  c.restore();
  shafts(c,t,823,.55);
  stream(c,f,4,t,{size:58,n:73,from:[916,1120],to:[214,227],bend:147,
    width:199,avoid:{x:418+175*pan,y:493,radius:137}});
  c.save();
  aim(c,793,971,793-329*pan,971+116*pan,close);
  for(const [x,y,z] of [[316,934,.32],[414,872,.39],[969,818,.27],[1087,803,.36],
    [1289,804,.41],[623,802,.61],[1481,679,1.17],[1790,768,.74]]) {
    box(c,f,6,x,y,z,x>1240?-.16:.11,signal(t*.83-.0012*x)*.37);
  }
  c.restore();
  scatter(c,t,253*pan);
  c.save();
  aim(c,793,991,793-173*pan,991+189*pan,1+.146*pan);
  f.blit(7);
  fronds(c,t,1283,1122,.92);
  c.restore();
  const left=sight(f,434+171*pan,'left',119);
  const h=491-79*pan+21*Math.sin(1.7*r);
  const size=.96-.57*pan;
  breath(c,t,left-size*311,h+224,2.15,94,-51,.46);
  breath(c,t+17,1214-154*pan,701,1.18,26,113,.54);
  over(c,t,left,h,size,-.03+.072*Math.sin(r*1.16));
  shafts(c,t,742,.54);
  silt(c,t,-611*pan,71*pan);
  breath(c,t,left-211*size,h+462*size,1.47,47,-137,.57);
  breath(c,t+1.51,left-16*size,h+66*size,.71,23,101,.44);
}

function clock(c:Brush,f:ReelFrame) {
  const t=f.time;
  const v=travel(t,25.37,29.31,.33);
  const x=sight(f,f.panel?1285:984,'right',184),y=423-22*v;
  const z=f.panel?2.04+.31*v:2.36+.94*v;
  under(c,f,{depth:.16,pan:87});
  c.save();
  aim(c,1247,224,x,y,z,.051*v);
  f.blit(5);
  stopped(c,t);
  c.restore();
  const pulse=t-Math.floor(t);
  const click=reach(pulse,0,.11,.19,.53);
  glow(c,x+13,y-77*z,68,'#ffbc7a',.56*click);
  breath(c,t,x+23,y-72*z,.89,17,31,.73);
  const drift=travel(t,25.41,29.43,.27);
  const lx=sight(f,288+156*drift,'left',181);
  const yy=597+51*Math.cos(1.21*t);
  const p=swimmer(c,t,lx,yy,594-86*drift,{phase:t*.33,turn:.17,mode:'float',angle:-1.09,
    look:-.27,reach:1,grip:1,target:{x:lx+129,y:yy-91},
    held:(ctx,p)=>letter(ctx,p,132,-.33,1.41)});
  breath(c,t,p.mouth.x,p.mouth.y,.89,23,-58);
  envelope(c,108+1257*drift,1163-337*drift,235+126*v,-.47,-1.68+1.72*v,t);
  shafts(c,t,681,.59);
  silt(c,t,-113*v,316*v);
}

export const soundings:Reel={
  layers:[water,faded,aqueduct,column,fins,edifice,pillar,reef,postcard],
  draw(c,f) {
    const t=f.time;
    if(t<6.54)passage(c,f,t);
    else if(t<11.31)pursuit(c,f);
    else if(t<15.76)lost(c,f);
    else if(t<25.38)square(c,f);
    else if(t<29.31)clock(c,f);
    else address(c,f);
  }
};

