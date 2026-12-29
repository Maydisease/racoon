import {Brush,randomStream} from '../../../../scenery/paint';
import {unit} from '../../../../scenery/direction';
import {ReelFrame} from '../../../../scenery/reel';
import {Plate,cut} from '../../citadel/plate';
import {ellipse,tau} from '../../airway/brass';
import {ink} from './stone';

const palette=[
  ['#412c27','#77412c','#c37539','#ffbb66'],
  ['#3c3224','#63522c','#a48438','#e7c254'],
  ['#2a2a21','#4a4b27','#757439','#cab24d'],
  ['#352323','#5e3629','#ad5333','#ef8951'],
] as const;

/** Carve both halves of the leaf in the same coordinates as the branch. */
function leaf(p:Plate,x:number,y:number,angle:number,size:number,kind:number,sun:number):void{
  const tones=palette[kind];
  const u=Math.cos(angle)*size,v=Math.sin(angle)*size;
  const z=p.rnd(.13,.31);
  const a=x+u*.52-v*z,b=y+v*.52+u*z;
  const q=x+u*.26+v*z,r=y+v*.26-u*z;
  const k=p.rnd(.94,1.16);
  const w=x+k*u,h=y+v*k;
  const t=Math.min(2,Math.floor(sun+p.rnd(-.61,.61)+.52));
  const colour=Math.max(0,t);
  p.fill([x,y,a,b,w,h,q,r],tones[colour],ink,Math.min(.79,size*.143));
  p.fill([x,y,a,b,w,h,x+.52*u-v*.041,y+.52*v+u*.041],tones[colour+1]);
  if(size>4.6){
    p.line([x+.18*u,y+.18*v,x+.79*u,y+.79*v],tones[0],.56);
    if(sun>.64)p.line([x+.47*u-v*z,y+.47*v+u*z,w,h],tones[3],.51);
    if(size>8.6)p.line([x+.3*u,y+.3*v,x+.61*u-v*z*.84,y+.61*v+u*z*.84],ink,.37);
  }
}

function tuft(p:Plate,x:number,y:number,d:number,light:number):void{
  const kind=Math.floor(p.rnd(0,4));
  const n=p.rnd(5,13);
  const angle=p.rnd(-2,.81);
  for(let j=0;j<n;j++){
    const a=angle+tau*j/n+p.rnd(-.24,.24);
    leaf(p,x,y,a,d*p.rnd(.42,1.15),kind,light-.47*Math.sin(a));
  }
}

export function creeper(p:Plate,x:number,y:number,dx:number,h:number,z:number):void{
  const n=Math.max(4,Math.floor(h/(5*z)));
  const line:number[]=[];
  let s=0;
  for(let i=0;i<=n;i++){
    const t=i/n;
    s=s*.82+p.rnd(-2.4,2.18)*z;
    line.push(x+dx*t+Math.sin(t*8.62)*4*z+s,y+h*t);
  }
  p.line(line,ink,2*z);
  p.line(line,'#976035',z*.71);
  for(let i=0;i<n*2;i+=2){
    const t=i/(2*n);
    const side=i%4?-1:1;
    const a=line[i],b=line[i+1];
    const w=p.rnd(2,13)*(1-.61*t)*z;
    p.line([a,b,a+side*w,b-.31*w],ink,z*.81);
    leaf(p,a+side*w*.72,b-w*.23,side<0?2.13:.86,p.rnd(.51,1.43)*w,2,1.24);
    if(p.rnd()<.53)tuft(p,a,b,p.rnd(3,10)*(1-.54*t)*z,1.25);
  }
}

export function thicket(p:Plate,x:number,y:number,w:number,h:number,z:number,light=1.61):void{
  const n=w*h/(32*z*z);
  const points=Array.from({length:Math.ceil(n)},()=>{
    const a=p.rnd(-1,1);
    const b=p.rnd(-.81,.94)*Math.sqrt(1-a*a);
    return {x:x+a*w*.5,y:y+b*h*.5,light:light-.71*b-.27*a,r:p.rnd(3.7,10.2)*z};
  });
  points.sort((a,b)=>a.light-b.light);
  for(const a of points)p.fill(ellipse(a.x,a.y,a.r,a.r*.62),ink);
  for(const a of points)tuft(p,a.x,a.y,a.r,a.light);
}

export function grass(p:Plate,x:number,y:number,d:number,n:number,sun=1):void{
  const c=p.c;
  c.save();
  c.translate(x,y);
  c.scale(d,d);
  for(let i=0;i<n;i++){
    const a=p.rnd(-1,1);
    const u=a*7,v=Math.abs(a)*p.rnd(-.59,1.13);
    const b=p.rnd(1,7)+a*11,h=p.rnd(6,21)-6*Math.abs(a);
    const blade=new Path2D();
    blade.moveTo(u,v);
    blade.quadraticCurveTo(b*.55,-h*.71,b*1.17,-h);
    blade.quadraticCurveTo(b*.54+1.43,-h*.56,u+1.26,v+.31);
    blade.closePath();
    const lit=sun+p.rnd(-.66,.71);
    p.fill(blade,lit>1.2?'#b88231':lit>.89?'#77622d':'#4b3a22',ink,.46);
    if(lit>1.27)p.line([u,v-.47,b*.68,-h*.62,b*1.17,-h],'#ffe184',.36);
    if(i%7===0){
      const v=b*1.17;
      for(let j=0;j<5;j++){
        const t=tau*j/5;
        p.fill(ellipse(v+Math.cos(t)*1.06,-h+Math.sin(t)*1.06,1.31,.58,t),
          i%3?'#f6cc67':'#eee9d2',ink,.21);
      }
      p.fill(ellipse(v,-h,.68),'#f38f29');
    }
  }
  c.restore();
}

const rand=randomStream(453216);
const seed=Array.from({length:131},()=>({
  x:rand()*1846,y:rand()*1192,phase:rand()*tau,z:.34+.82*rand(),
  speed:42+rand()*87,turn:.47+2.4*rand(),tilt:rand()*tau,
}));

/** Loose petals tumble through the foreground. The underside of each one
 * replaces the bright half as it rolls edge-on to the light. */
export function drift(c:Brush,f:ReelFrame,strength=1):void{
  if(strength<.002)return;
  const p=new Plate(c,1758934),t=f.seconds;
  const sparks=new Path2D(),bits=new Path2D();
  const alpha=c.globalAlpha*unit(strength);
  c.save();
  for(let i=0;i<seed.length;i++){
    const b=seed[i];
    const w=b.speed*b.z;
    const v=t*b.turn+b.phase;
    const swing=.42*Math.cos(v)+.58*Math.sin(.74*v);
    const x=(b.x+t*w)%1846-119+12*Math.cos(v*.56);
    const y=(b.y+(i<14?t*.4: -t*.23)*w%1192+1192)%1192-96+b.z*43*swing;
    if(x< -45||x>1641||y< -41||y>1043)continue;
    if(i>=14){
      const flare=.5+.5*Math.cos(v*2);
      cut(flare>.6?sparks:bits,x,y,x-(1.4+1.36*flare)*b.z,y+b.z*flare*.63);
      continue;
    }
    const z=(i%3?.54:.86)*b.z;
    c.save();
    c.globalAlpha=alpha*unit(.54+.38*b.z);
    c.translate(x,y);
    c.rotate(b.tilt+.82*swing+.57*v);
    const turn=Math.sin(v*1.31);
    c.scale(z,z*(.19+.81*Math.abs(turn)));
    p.fill([0,0,2,-2.8,5,-3.8,8,-2.7,13,-3,9,1.8,6,2.6,3,2.4],
      turn<0?'#92502f':'#f4ac48','#4c2b24',.79);
    p.fill([0,0,2,-2.7,5,-3.68,8,-2.54,13,-3,5,.24],turn<0?'#b87a3d':'#ffdf78');
    p.line([-2,.4,5,-.45,11,-2.17],'#623620',.56);
    c.restore();
  }
  c.globalAlpha=alpha*.84;
  p.line(sparks,'#ffefbb',1.6);
  p.line(bits,'#ffbc53a8',1.28);
  c.restore();
}

/** Anchored seed heads, distinct from the faster, unmoored petals. */
export function oat(p:Plate,t:number,x:number,y:number,h:number,z:number):void{
  const q=.36+.14*Math.sin(t*1.7+x)+.06*Math.sin(t*4.26+y);
  const tipX=x+h*q,tipY=y-h*Math.cos(q);
  const stem=new Path2D();
  stem.moveTo(x,y);
  stem.quadraticCurveTo(x-h*.041,y-h*.61,tipX,tipY);
  p.line(stem,ink,1.23*z);
  p.line(stem,'#d98c38',.54*z);
  p.line([tipX,tipY,tipX+z*(6.02+7.42*q),tipY-9.52*z],ink,.98*z);
  for(let j=0;j<8;j++){
    const a=j%2===0?-.15:2.49;
    const f=j/8;
    const px=tipX+z*(.86*j+1.06*q*j),py=tipY-z*1.36*j;
    const v=a+f*.83+q*.53;
    p.fill(ellipse(px,py,2.63*z,1.03*z,v),j%3?'#ffd36a':'#c68731',ink,.39*z);
    p.line([px,py,px+z*(j%2===0?4.73:.27),py-z*6.3],'#f1b754',z*.39);
  }
}

