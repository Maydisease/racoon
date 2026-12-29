import {ease,unit} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {cut} from '../citadel/plate';
import {Pen,rot} from '../hearth/brush';
import {contact,drop,edge,loss,rimSupport} from './loss';
import {deck,grade,pull} from './snap';
import {hinge,landing,length} from './tower';

// The three open runs stop just short of the iron dogs on the boards.
const clear=[[-380,-291],[-273,-139],[-121,-18]] as const;
const studs=[-length+3,-282,-130,-9];
let engraving:[Path2D,Path2D]|undefined;
function scratches():[Path2D,Path2D] {
  if(engraving)return engraving;
  const dark=new Path2D(),rim=new Path2D(),rnd=randomStream(81336);
  for(const [left,right] of clear){
    for(let i=0;i<93;i++){
      const x=left+(right-left-3)*rnd(),y=rnd()*7.7-2.21;
      const a=Math.min(right,x+.34+rnd()*3.71),b=y+rnd()*.48-.27;
      cut(dark,x,y,a,b);
      if(rnd()>.58)cut(rim,x+.11,y-.21,a-.12,b-.19);
    }
  }
  for(const x of studs){
    for(let j=0;j<28;j++){
      const a=x-5+9.4*rnd(),b=rnd()*16-2;
      cut(dark,a,b,a+rnd()*.73,b+.34+rnd()*.73);
    }
    cut(dark,x-6.1,-5.4,x-6.1,15.41);
    cut(rim,x-4.7,-3.6,x-4.7,12.63);
    for(const [y,r] of [[4,4.2],[15,2.08]]){
      dark.moveTo(x+r,y);dark.arc(x,y,r,0,Math.PI*2);
      rim.moveTo(x-r,y);rim.arc(x,y,r,Math.PI,Math.PI*1.54);
    }
  }
  return engraving=[dark,rim];
}

/** A veil of water only covers the top planes. The broken specular streaks
 * drain towards the free end as the platform tips. */
function film(p:Pen,t:number,flash:number):void {
  const dark=new Path2D(),sky=new Path2D(),glints=new Path2D();
  const slip=Math.max(t-pull,0);
  const drift=t*1.21+slip*4.7+slip*slip*.62;
  for(const [left,right] of clear){
    const span=right-left;
    p.fill([left,-3.53,right,-3.53,right,-.42,left,-.42],
      p.wash(-3.51,-.39,'#8784996e','#27243787','#48719248'));
    for(let i=0;i<span*.4;i++){
      const seed=left*.71+i*3.11;
      const u=(span*43.61+i*17.913-drift*(.63+.37*Math.sin(seed)))%span;
      const v=left+u;
      const y=-3.3+2.6*(.5+.5*Math.cos(seed*2.34));
      const d=Math.min(u,span-u,1+.69*Math.sin(seed*1.3+t*2.17));
      cut(dark,v-d,y+.31,v+d,y+.17);
      cut(sky,v-d,y,v+d,y-.11);
      if(i%4===1)cut(glints,v-d*.18,y-.03,v+.49*d,y-.13);
    }
  }
  for(const x of studs){
    cut(sky,x-5.4,-6.37,x+2.71,-6.37);
    cut(glints,x+.61,-6.39,x+4.14,-6.39);
    cut(dark,x-5.3,-6.03,x+3.7,-6.03);
    cut(sky,x+3.24,4.1,x+3.13,6.61);
  }
  p.line(dark,'#161023a8',.34);
  p.line(sky,'#aaaed473',.23);
  p.line(glints,'#dce8ffc7',.28);
  if(flash>0){
    p.ctx.save();p.ctx.globalAlpha*=flash;
    p.line(sky,'#eff5ff',.51);p.line(glints,'#fff',.64);
    p.ctx.restore();
  }
}

type Action=ReturnType<typeof loss>;
function lamplight(p:Pen,t:number,angle:number,{wick,heat,angle:roll}:Action['candle']):void {
  const [x,y]=rot(wick[0]-hinge,wick[1]-landing,-angle);
  const [dx,height]=rimSupport(roll-angle);
  const close=unit(1-(height-y)*.07);
  if(t>=drop&&close>0){
    p.ctx.save();p.ctx.globalAlpha*=close;
    p.pool(x+.45*dx,-2.79,12.2,2.46,'#160e19e7','#17121a00');
    p.ctx.restore();
  }
  if(heat<.003)return;
  p.ctx.save();
  p.ctx.globalAlpha*=heat;
  p.pool(x,-2.37,59-27*close,10.62-4.16*close,'#ffaf55a1','#fa8e426f','#e5933400');
  const gold=new Path2D(),hot=new Path2D();
  for(let j=0;j<17;j++){
    const u=x+Math.sin(1.38*j+.53*Math.sin(t*1.3))*((j+3)*.96);
    const v=-2.4+.86*Math.cos(t*3.13+j*7);
    const d=(.36+close*.81)*(.71+.59*Math.sin(t*3.41+j*.43));
    cut(j<5?hot:gold,u-d,v,u+d,v-.09);
  }
  p.line(gold,'#ffb155d7',.36);
  p.line(hot,'#fff3b2e1',.54);
  p.ctx.restore();
}

// Launch in the frame of the moving board, then resolve gravity in world
// space. A seek directly into a splash samples the original impact and the
// original speed of the board. Neither follows the rolling lamp afterwards.
function splash(p:Pen,f:ReelFrame,action:Action,at:number,energy:number,angle:number):void {
  const age=f.time-at;
  if(age<=0||age>.61)return;
  const candle=action.tumbling(at);
  const pitch=grade(at);
  const [u]=rot(candle.wick[0]-hinge,candle.wick[1]-landing,-pitch);
  const x=u+rimSupport(candle.angle-pitch)[0];
  const [a,b]=deck(at,x,-2.67),[s,r]=deck(at+.001,x,-2.67);
  const rnd=randomStream(358673);
  const amber=new Path2D(),beads=new Path2D(),fan=new Path2D();
  for(let i=0;i<45;i++){
    const t=age-.028*rnd();
    const side=i%2?1:-1;
    const [dx,dy]=rot((side*(12+93*rnd())-14)*energy,-(26+114*rnd())*energy,pitch);
    const speed=dx+1000*(s-a),lift=dy+1000*(r-b);
    const [px,py]=rot(a-hinge+t*(speed+35*t),b-landing+t*(lift+288*t),-angle);
    if(t<0||py>-2.64||px<-length+1)continue;
    const l=Math.min(.012,.26*t)*unit(1-t*1.82);
    const [vx,vy]=rot(l*(speed+70*t),l*(lift+576*t),-angle);
    cut(i%5===1&&candle.heat>.04?amber:i%3?fan:beads,px,py,px+vx,py+vy);
  }
  p.ctx.save();p.ctx.globalAlpha*=1-ease(.18,.56,age);
  p.line(fan,'#bbd4f0b9',.26);
  p.line(beads,'#f6f5f6db',.42);
  p.line(amber,'#ffcb89d7',.38);
  // Only the first contact scrapes the copper shoe on a raised rivet.
  if(at===contact&&age<.29){
    const points=new Path2D(),trails=new Path2D();
    for(let i=0;i<8;i++){
      const t=age-rnd()*.023;
      const dx=-13-rnd()*104,dy=-14-rnd()*27;
      if(t<=0)continue;
      const px=x+dx*t,py=-2.67+t*(dy+164*t);
      cut(trails,px,py,px+dx*.018,py+(dy+328*t)*.018);
      cut(points,px,py,px+dx*.005,py+(dy+328*t)*.005);
    }
    p.ctx.save();p.ctx.globalAlpha*=1-ease(.11,.29,age);
    p.line(trails,'#e07935c4',.29);
    p.line(points,'#ffebad',.32);
    p.ctx.restore();
  }
  if(age<.33){
    const d=energy*(1+78*age);
    p.ctx.globalAlpha*=1-ease(.08,.33,age);
    for(const dir of [-1,1])p.line([x+dir*d*.42,-2.66,x+dir*d,-2.77],'#ecfaffb7',.29);
  }
  p.ctx.restore();
}

export function wetDeck(p:Pen,f:ReelFrame,action:Action,flash:number):void {
  const t=f.time,angle=grade(t);
  p.begin(hinge,landing,1,angle);
  const [dark,lit]=scratches();
  p.line(dark,'#170c2094',.22);
  p.line(lit,'#ffbb765f',.2);
  if(t>6.72){
    p.ctx.save();p.ctx.globalAlpha*=ease(6.72,11.94,t);
    film(p,t,flash);
    p.ctx.restore();
  }
  if(t<edge)lamplight(p,t,angle,action.candle);
  splash(p,f,action,contact,1,angle);
  splash(p,f,action,contact+.34,.46,angle);
  splash(p,f,action,31.77,.53,angle);
  p.end();
}
