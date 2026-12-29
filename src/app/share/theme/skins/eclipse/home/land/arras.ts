import {Brush,randomStream} from '../../../../scenery/paint';
import {Plate,cut} from '../../citadel/plate';
import {ellipse,gild,pi,metal} from '../../airway/brass';
import {ink,sunlit} from './stone';

const length=354;
const rand=randomStream(558811);
const flaws=Array.from({length:131},()=>({u:rand(),v:rand()*.83,h:rand()*.041,w:.004+rand()*.011}));

/** Fabric coordinates. Each column hangs from a point on the same rod.
 * The bottom splits into three uneven strips. A crease running down the
 * cloth reaches the free warp threads later than the leading edge. */
function fabric(p:Plate,t:number):void{
  const bend=.5+.17*Math.cos(t*.91)+.32*Math.cos(t*.39);
  const wave=t*2.47;
  const point=(u:number,v:number):[number,number]=>{
    const a=12.72*v-wave;
    const b=15.36*u+Math.cos(4*v-t*.73)*2.13+.31*Math.cos(wave);
    const drag=v*v*(57+51*bend)+Math.sin(a)*v*26+v*5.4*Math.cos(a*1.79-u*5);
    const roll=v*(.62*Math.sin(wave*.87+u*4.2-v*8)+.21*Math.cos(wave*1.61-u*3.57+14*v));
    const fold=Math.sin(b);
    const x=u*98+drag+fold*(2.38+v*2.23)+6.5*roll;
    const y=length*v+6.43*Math.sin(pi*u)*(1-v)+4.61*fold-14*roll
      -v*v*(9+24*bend)-.069*u*drag;
    return [x,y];
  };
  const seam=(u:number,from:number,to:number,steps=17)=>{
    const a:number[]=[];
    for(let j=0;j<=steps;j++)a.push(...point(u,from+(to-from)*j/steps));
    return a;
  };
  const fold=(v:number,from:number,to:number,steps=17)=>{
    const a:number[]=[];
    for(let j=0;j<=steps;j++)a.push(...point(from+(to-from)*j/steps,v));
    return a;
  };
  const curtain=new Path2D();
  const add=(k:number,v:number)=>curtain.lineTo(...point(k,v));
  curtain.moveTo(...point(0,.83));
  for(let j=16;j>=0;j--)add(0,.83*j/17);
  for(let j=1;j<=16;j++)add(j/16,0);
  for(let j=1;j<=18;j++)add(1,.93*j/18);
  for(const [u,v] of [
    [.948,.878],[.96,1.056],[.86,.95],[.76,.84],[.7,.901],[.669,.796],[.61,.798],
    [.578,.693],[.537,.648],[.51,.866],[.476,.839],[.49,.998],[.426,.941],
    [.42,1.071],[.34,.982],[.31,.962],[.292,.87],[.26,.781],[.214,.853],
    [.186,.627],[.163,.672],[.15,.826],[.099,.791],[.078,.944],[.042,.862],[0,.83],
  ])add(u,v);
  curtain.closePath();
  for(const [u,v,h] of [[.08,.372,.052],[.84,.45,.063],[.6,.71,.031],[.15,.51,.026]]){
    curtain.moveTo(...point(u,v));
    add(u+.06,v+h*.22);
    add(u+.022,v+h*.63);
    add(u+.027,v+h);
    add(u-.013,v+h*.73);
    curtain.closePath();
  }
  const c=p.c;
  c.save();
  c.translate(6,7);
  c.fillStyle='#1c0a1194';
  c.fill(curtain,'evenodd');
  c.restore();
  c.save();
  c.fillStyle=p.wash(0,length,'#581525','#8b202a','#6b1423','#b02b26','#781324');
  c.fill(curtain,'evenodd');
  p.line(curtain,ink,2.41);
  c.clip(curtain,'evenodd');
  for(const [a,b,col] of [[.013,.11,'#bc3d299c'],[.109,.245,'#e1602e83'],[.25,.4,'#200d1a72'],
    [.368,.416,'#2a121f5f'],[.46,.56,'#d5542f7b'],[.62,.81,'#340d1a73'],[.82,.89,'#dc75323f']] as const){
    p.fill([...seam(a,-.09,1.13),...seam(b,1.13,-.09)],col);
  }
  for(const [u,d] of [[.066,1],[.923,-1]]){
    p.line(seam(u,0,1.1),'#3d151d',5.6);
    p.line(seam(u,0,1.1),'#df813a',2.4);
    p.line(seam(u+d*.036,0,1.04),'#de8a43',1.32);
  }
  p.line(fold(.113,0,1),'#4a0e16',6.13);
  p.line(fold(.113,0,1),'#f0a04f',3.13);
  p.line(fold(.128,0,1),'#d37b3a',1.2);
  // A much-worn sunburst in the same weave as the hem.
  const curve=(rx:number,ry:number,spikes=false)=>{
    const a:number[]=[];
    for(let i=0;i<=32;i++){
      const q=pi*i/16;
      const k=spikes&&i%2?.69:1;
      a.push(...point(.5+rx*k*Math.cos(q),.283+ry*k*Math.sin(q)));
    }
    return a;
  };
  p.fill(curve(.346,.101,true),'#d98b48','#4e1820',1.69);
  p.fill(curve(.183,.055),'#64202a','#f6bd63',1.21);
  p.fill(curve(.113,.035),'#f4b057','#591520',2.11);
  const marks=new Path2D(),picks=new Path2D();
  for(const k of flaws){
    const [x,y]=point(k.u,k.v);
    cut(k.w>.009?marks:picks,x,y,x+1.36,y+length*k.h);
  }
  p.line(marks,'#39111b9e',1.36);
  p.line(picks,'#ffb44b7d',.67);
  c.restore();
}

export function arras(c:Brush,t:number):void{
  const p=new Plate(c,629075);
  c.save();
  c.translate(532,45);
  p.fill([-14,4,-14,-8,116,-8,116,4],metal(p,-14,116,'#ce7339','#6f2d22','#231119'),ink,1.95);
  for(const x of [-11,112]){
    p.fill(ellipse(x,-1,8.36),'#773522',ink,2.19);
    p.fill(ellipse(x,-1,5.86),'#c37239',ink,1.42);
    p.fill(ellipse(x-1,-2,2.73),sunlit);
  }
  fabric(p,t);
  for(const x of [3,92])gild(p,[x,-8,x-1,-1,x+1,8],2.44);
  c.restore();
}
