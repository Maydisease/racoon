import {ease,reach,unit} from '../../../scenery/direction';
import {aim,sight,track} from '../../../scenery/lens';
import type {Reel,ReelFrame} from '../../../scenery/reel';
import {Pen,V} from '../hearth/brush';
import {drawClapper} from './bell';
import {district} from './district';
import {socketX,socketY} from './haul';
import {loss,rolling} from './loss';
import {machinery,part} from './parts';
import {rainwall} from './rainwall';
import {runoff} from './runoff';
import {collapse,pull} from './snap';
import {bank,cinders,framing} from './support';
import {flotsam,lightningEnvelope,rain,thunder} from './tempest';
import {belfry,bellWind} from './tower';
import {darkFront,rainbank,vespers} from './weather';
import {wetDeck} from './wetdeck';

function pressure(t:number):number {
  return 3.09*ease(4.19,8.68,t)-1-.31*Math.sin(t*2.65)-.17*Math.cos(7.75*t);
}

function stow(p:Pen,f:ReelFrame,actor:ReturnType<typeof loss>):void{
  const c=p.ctx,t=f.time;
  const gust=ease(4.19,8.68,t);
  const waver=.009*Math.sin(t)+.03*gust*Math.cos(1.54*t);
  const flash=lightningEnvelope(t);
  f.blit(2);
  f.blit(6);
  runoff(c,t,pressure(t),flash);
  part(c,f,'bell',0,0,1,waver);
  drawClapper(c,0,0,1,waver,-waver*.91+.038*gust*Math.sin(2.44*t));
  bellWind(c,f.seconds,-pressure(t),1-ease(8.03,10.61,t),{at:lag=>pressure(t-lag),flash});
  collapse(p,f);
  wetDeck(p,f,actor,flash);
  rolling(p,f,actor);
}

function cut(p:Pen,f:ReelFrame,s:ReturnType<typeof loss>):void {
  const t=f.time,c=p.ctx;
  const [x,y]=s.foot;
  const at=(point:V,px:number,py:number,z:number,roll=0)=>aim(c,...point,px,py,z,roll);
  const left=(a:number,d=108)=>sight(f,a,'left',d);
  const right=(a:number,d=128)=>sight(f,a,'right',d);
  if(t<5.75){
    const u=ease(-.93,6.39,t);
    at([x,y],right(1296-114*u),694-41*u,2.23+.62*u,.019*Math.cos(t*.7));
  }else if(t<9.59){
    const u=ease(5.38,10.06,t);
    at([x,y],right(1209-68*u),656-62*u,.937+.115*u,-.031*u);
  }else if(t<11.61){
    const u=ease(9.11,12.08,t);
    at([-622,212],left(238+87*u),236+93*u,2.72+.71*u,-.071+.09*u);
  }else if(t<17.95){
    const u=ease(11.09,18.13,t);
    const [a,b]=track(t,[[11.39,socketX+7,socketY-8],[13.36,socketX,socketY],
      [15.74,socketX-57,socketY-11],[17.49,socketX-77,socketY-18],[18.25,socketX-134,socketY-36]]);
    const hit=reach(t,12.22,12.33,12.42,12.78)+reach(t,14.56,14.64,14.81,15.33)+reach(t,17.61,17.79,17.92,18.21);
    // Keep the winding gear and the fracture in the same clear area.
    // As the strands give, transfer the centre of pressure to the cable.
    const room=f.panel?f.panel.left-f.view[0]:0;
    const focus:V=f.panel?[socketX-17-27*u,socketY-10]:[a,b];
    const px=f.panel?f.view[0]+room*.5:left(331+61*u);
    const zoom=f.panel?Math.max(1.45,Math.min(4.38+.93*u,(room-20)/(190-30*u))):4.38+.93*u;
    at(focus,px+hit*Math.sin(36*t)*7.3,453+9*hit*Math.cos(29*t),
      zoom,.07-.23*u+.021*hit*Math.sin(17*t));
  }else if(t<20.44){
    const u=ease(17.59,20.7,t);
    const kick=reach(t,pull,pull+.41,pull+.83,pull+1.51);
    at([x,y],right(1179-51*u),643+103*u,2.71-.23*u,-.03-.071*kick);
  }else if(t<22.53){
    const u=ease(20.16,23.01,t);
    at([x,y],right(1141+38*u),736-37*u,1.13-.18*u,.013+.031*u);
  }else if(t<28.94){
    const u=ease(21.68,29.63,t);
    const skid=reach(t,22.71,23.77,24.16,25.66)+reach(t,27.11,28.26,28.67,29.22);
    const [px,z]=framing(f,'right',1327-15*u,4.51+.61*u,56,31);
    at([x,y],px,742-81*skid,z,.076+u*.05-.074*skid);
  }else if(t<34.43){
    const u=ease(28.16,34.88,t);
    const [wx,wy]=s.candle.wick;
    const shock=reach(t,29.19,29.31,29.34,29.54)*Math.sin(t*46);
    const [px,z]=framing(f,'left',397-113*u,6.89+.46*u,23,60);
    at([wx,wy],px,649+8*shock+44*u,z,.16-.12*u);
  }else if(t<37.52){
    const u=ease(34.37,37.84,t);
    at([x,y],left(441-106*u),562+63*u,2.36-.73*u,-.078+.072*u);
  }else if(t<41.42){
    const u=ease(36.74,41.98,t);
    const strain=reach(t,38.63,38.95,39.04,39.56);
    at([x,y],right(1153+86*u,156),583+54*u-49*strain,3.23+.46*u,-.044+.121*u);
  }else{
    const u=unit((t-41.42)/2.58);
    at([x,y],left(384-63*u),339+647*u*u,2.16-.73*u,.093*u);
  }
}

function fog(p:Pen,f:ReelFrame):void {
  const t=f.time,c=p.ctx;
  const q=t-34.43;
  if(q<=0)return;
  const fill=ease(37.48,41.39,t);
  const close=ease(41.31,43.86,t);
  bank(c,f,443+137*q,1072-fill*321,2469,796,.39*fill,-.03);
  bank(c,f,723+74*(q-6),1271-339*fill,2497,813,.81*fill,-.02);
  bank(c,f,-606+192*q,1185-218*fill-415*close,2132,714,.63*fill,.11);
  bank(c,f,1111+347*(q-8),1091-442*close,2331,827,.91*close,-.16);
  bank(c,f,452+237*(q-8),944-479*close,2583,924,.93*close,.09);
}

export const squall:Reel={
  layers:[vespers,district,belfry,darkFront,machinery,rainbank,rainwall],
  draw(c,f){
    const p=new Pen(c),s=loss(f),t=f.time;
    thunder(p,f);
    c.save();
    cut(p,f,s);
    if(t<41.42)stow(p,f,s);
    else if(t<43.58){
      c.globalAlpha*=1-ease(42.61,43.58,t);
      rolling(p,f,s);
    }
    c.restore();
    if(t<8.11)cinders(c,t,39*t,-53*t,79,1-ease(3.41,7.69,t));
    flotsam(p,t);
    fog(p,f);
    rain(p,t,944*ease(35.27,43.1,t));
  }
};
