import {ease} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import {bloom} from '../fire';
import {ink,Pen,pigment,tau} from './brush';
import {lick} from './embers';

const random=randomStream(117031);
const fireflies=Array.from({length:23},()=>({
  u:random(),v:random()*tau,lean:random()*28,offset:random()*18-9,
  speed:.78+random()*.94,reach:29+random()*48,r:.23+.63*random(),
}));

/** The pitch-soaked cloth wraps across the mouth. Each turn casts a thin
 * shadow over the one below it, with loose charred ends on the hot side. */
function stave(p:Pen,heat:number,close:boolean) {
  const wood=p.grad(-8,33,9,33,'#381c25','#80422c','#b46333','#653024','#411b23');
  p.shape('M-9-2L-6 107Q-1 111 5 108L10-1Z',wood,ink,1.82);
  p.stroke('M-6 20L-4 61-5 91M-3 26L0 64M2 30L4 108','#361720',.86);
  p.stroke('M-5 23L-3 55M-2 26L-1 34M-.3 55L1 70M-5 89L-4 107','#dc8840',.81);
  p.oval(0,108,5.54,1.42,'#804125',ink,.73);
  if(close){
    p.stroke('M4 29Q7 31 4 37L3 44M-5 35L-3 48M-1 47Q3 51 1 59M-5 67Q-1 79-2 89L-1 105M3 86L1 104','#361619',.53);
    p.stroke('M4 30L5 33M1 39L3 26M-6 26L-5 45M-.4 64L-1 72M5 68L4 98','#ffd079',.51);
    p.comb([-8,23],[-6,59],[3,-4],21,'#2a131b88',.35);
    p.comb([8,24],[5,95],[-3,-3],28,'#b668388a',.43);
    p.shape('M-9 17L9 15 9 25Q4 27 0 26L-9 25Z',p.grad(-9,21,9,21,'#24111c','#a55930','#563126','#261219'),ink,.87);
    p.stroke('M-8 23Q0 25 8 23M-6 17L-5 24','#ffb55a',.79);
    p.oval(2,21.8,1.12,1.16,'#e89242',ink,.61);
  }
  p.shape('M-15-17L-14-23-8-19-4-25 2-21 4-17 8-20 15-17 14-6 9 17 1 19-10 15Z',
    p.wash(-22,20,'#140c16',pigment('#442029','#ca4820',heat),'#311422'),ink,1.7);
  for(let n=0;n<5;n++){
    const u=14.88-n*1.26,v=-16+n*6.78;
    const lit=pigment('#935432','#ffa337',heat*(1-n/6));
    p.begin(0,v,u/15,.12+.042*Math.sin(n*3.51));
    p.shape('M-15-4Q-4-.8 14.8-4L15.5 3Q2 6-15 3L-16-.8Z',
      p.grad(-15,-1,14,0,'#31121a',lit,'#61251c','#38161a'),ink,1.13);
    p.stroke('M-14-3Q-7-.6 4-2M7-1L14-2M-14 2L-9 3',lit,.86);
    if(close){
      p.comb([-14,-4],[14,-4],[-2,5.7],23,'#32121f9e',.43);
      p.stroke('M-9 1L-7-2M-7 2L-5-1M3 1L4-3M7 1L8-2M13-3L11 2','#ffce7795',.52);
    }
    p.end();
  }
  p.stroke('M-12-16L-10-21-8-18-6-19-4-22M0-20L3-17 6-18 8-16 12-17',
    pigment('#8f5932','#ffbe44',heat),1.07);
}

/** The shaft tips into its neighbour, the flame still rises against
 * gravity. Both layers share the same ignition point on the cloth. */
export function torch(p:Pen,x:number,y:number,z:number,t:number,heat:number,tilt=0) {
  const c=p.ctx,close=z>2;
  p.begin(x,y,z,tilt);
  stave(p,heat,close);
  if(heat>.003) {
    c.globalAlpha*=ease(0,.3,heat);
    p.begin(0,-15,1,-tilt*.83);
    const s=Math.sqrt(heat),w=t*7.81;
    const pulse=.91+.043*Math.sin(t*15.36)+.05*Math.cos(t*4.21);
    const draw=(6.71*Math.cos(w*.59)+8*Math.sin(w*.31)+4-tilt*8)*s;
    const outer=new Path2D(),thin=new Path2D(),gold=new Path2D(),hot=new Path2D();
    const height=(close?47:72)*s;
    const width=(close?10.4:13.5)*s;
    const density=close?1:.34;
    for(let i=0;i<(close?3:2);i++){
      const a=w*(1+.13*i)+i*2.3;
      const d=i===2?-1:i;
      const h=height*(1+.16*Math.cos(a)+.139*Math.sin(a*1.82))*(1-i*.21);
      const r=width*(1-.29*i);
      const dx=draw+d*5.34*s;
      const x=width*.72*d,y=i?-.1:1.6;
      lick(outer,x,y,h,r*1.16,dx,a,0,density);
      lick(gold,x,y,h,r,dx,a,1,density);
      lick(hot,x,y,h,r*.89,dx,a,2,density);
      if(close) {
        const u=a/tau, v=u-Math.floor(u), k=Math.sin(v*Math.PI);
        lick(thin,x+.66*r*Math.cos(a-2)+dx*v*v,-h*(.28+.54*v),.46*h*k,r*.31*k,dx*.51*k,a-2,0);
      }
    }
    if(close)p.pool(draw*.3,-21,44*s,71*s,'#ffd15ec1','#ff67216e','#ff4a1800');
    bloom(c,draw*.29,-12,95*s,pulse*.81);
    p.fill(outer,p.wash(-58,3,'#ef320d59','#fc4916dc','#ff8412','#d23117'));
    p.fill(gold,p.wash(-48,4,'#ff8a2386','#ffbd1e','#ffe664'));
    p.fill(hot,p.wash(-29,4,'#ffe354','#ffffc0','#fff4a6'));
    if(close){
      p.fill(thin,p.wash(-48,3,'#ff69139a','#ffcb33c6','#fff3ad'));
      const sparks=new Path2D();
      for(const f of fireflies){
        const u=t*f.speed+f.u,a=u-Math.floor(u);
        const sx=f.offset+(f.lean+6*Math.sin(f.v+5*a))*a*a+draw*a*.62;
        const sy=-a*s*f.reach;
        const r=f.r*Math.sin(Math.PI*a);
        sparks.moveTo(sx,sy);
        sparks.lineTo(sx+r,sy-2.1*r);
        sparks.lineTo(sx+r*(1+Math.sin(f.v)),sy-4.2*r);
        sparks.lineTo(sx-r,sy-1.77*r);
        sparks.closePath();
      }
      p.fill(sparks,p.wash(-80,-5,'#ffa54e78','#ffcf4b','#fff8cb'));
      p.begin(0,0,1,tilt*.83);
      p.stroke('M-14-1L-11 1-10-1-7 2-5 1-2 2M-6 6L-2 8 1 6M5 2L8 1 11-2','#ff8e21',.98);
      p.shape('M-9 2L-6 3-4 1-3 3 2 5 6 1 8 1 14-2 12 4 7 3 2 6-6 6Z','#6a1c18d4');
      p.stroke('M-7 4L-4 3-2 4M1 6L5 3M9 2L12 1','#ffdd67',.63);
      p.end();
    }
    p.end();
  }
  p.end();
}
