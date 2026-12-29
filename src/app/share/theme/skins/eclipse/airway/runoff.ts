import {ease,unit} from '../../../scenery/direction';
import type {Brush} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {ledges,pierFoot,piers} from './rainwall';

// The return stroke skims the wet arrises. The sheltered right faces and
// window recesses never go white with the sky.
function sideLight(p:Plate,flash:number):void {
  const faces=new Path2D(),ribs=new Path2D(),rims=new Path2D();
  for(const [x,w,y,base] of piers){
    const a=x-w*.5,b=a+w*.12;
    faces.moveTo(a,y);faces.lineTo(b+.8,y);
    faces.lineTo(b,pierFoot(b,base));faces.lineTo(a-.31,pierFoot(a,base));
    for(const u of [a+.28,b,x+w*.157]){
      const floor=pierFoot(u,base)-1.2;
      for(let v=y+4;v<floor;v+=p.rnd(11,32)){
        const top=v+p.rnd(-1.3,.98),d=Math.min(floor-v,p.rnd(3.31,21));
        cut(ribs,u-.82,v,u-.8,v+d);
        cut(rims,u-.8,top,u-.85,top+d*.29);
        if(p.rnd()<.27)cut(rims,u-.8,top-.48,u-.76,top-1.3);
      }
    }
  }
  for(const [x,w,y,d] of ledges){
    cut(rims,x-w*.51,y,x,y-2);
    cut(rims,x,y-2,x+w*.41,y+1);
    const u=x+d*w*.5;
    cut(rims,u-d*2.4,y-4,u+d*4,y-2);
    cut(rims,u+d*6,y,u+d*10,y+1.1);
  }
  p.c.save();p.c.globalAlpha*=flash;
  p.fill(faces,'#acbdf245');
  p.line(ribs,'#d4dfff70',.74);
  p.line(rims,'#f3f5ffad',.39);
  p.c.restore();
}

export function runoff(c:Brush,t:number,pressure:number,flash:number):void {
  const wet=ease(6.58,12.13,t);
  if(wet<.005)return;
  const p=new Plate(c,389311);
  const m=c.getTransform().inverse();
  const w=c.canvas.width,h=c.canvas.height;
  const left=m.e+Math.min(m.a*w,0)+Math.min(m.c*h,0);
  const top=m.f+Math.min(m.b*w,0)+Math.min(m.d*h,0);
  const right=left+Math.abs(m.a*w)+Math.abs(m.c*h);
  const bottom=top+Math.abs(m.b*w)+Math.abs(m.d*h);
  const glaze=new Path2D(),runs=new Path2D(),beads=new Path2D(),mist=new Path2D();
  // The trickles hug the mouldings. The same wall coordinate drives the
  // glint on the joint and the next pearl released into the air below.
  for(const [x,width,y,base] of piers){
    const a=x-width*.5;
    if(a>right+4||a+width<left-4||y>bottom||base<top)continue;
    for(const u of [a-.16,a+width*.12-.86,x+width*.157-.87]){
      for(let i=0;i<(base-y)/39;i++){
        const seed=17.2*i+u*.41;
        const start=y+39*i;
        const q=(t*(1.26+.38*Math.sin(seed*.38))+(Math.sin(seed*.13)+1)*1.87)%1;
        const v=start+q*39;
        if(v<top-5||v>bottom+4||v>=pierFoot(u,base)-2)continue;
        const k=Math.sin(Math.PI*q),d=k*(.52+.18*Math.cos(seed));
        const b=u+.27*Math.sin(v*.22+u);
        cut(glaze,b,v,b+.15,v-d*13.2);
        cut(runs,b,v,b-.1,v-d*6.7);
        if(Math.sin(seed)>.16)cut(beads,b,v,b+.12,v-.77*d);
      }
    }
  }
  // Individual short jets leave the beaks under gravity. The main stream
  // breaks into disparate droplets and the gust takes their spray leeward.
  for(const [x,width,y,side] of ledges){
    const u=x+side*(width*.5+10.1),v=y+3.28;
    if(u>right+28||u<left-84||v>bottom||v<top-91)continue;
    const delay=1.8+.87*Math.sin(y*1.74);
    const flow=ease(6.21+delay,11.6+delay,t)*unit(.49+.28*Math.cos(.89*t+y)+.23*Math.sin(2.24*t+x));
    const speed=side*(8+34*flow);
    const steer=21+36*pressure;
    const dt=.28+.46*flow;
    runs.moveTo(u,v);
    for(let j=1;j<=7;j++){
      const a=j*dt*.037;
      runs.lineTo(u+a*(speed+steer*a)+a*.71*Math.sin(j-t*21),v+a*(5+118*a));
    }
    for(let j=0;j<23;j++){
      const seed=j*2.43+x+y;
      const q=(t*(1.51+.24*Math.sin(seed))+.719*j+843+.33*x)%1;
      const a=dt*q;
      const dx=speed+a*(steer+q*42*Math.sin(seed));
      const dy=5+a*(118+16*Math.cos(seed));
      const ax=u+a*dx+q*q*Math.cos(seed)*7.3;
      const ay=v+a*dy;
      const l=(.008+.014*flow)*(1-q*q);
      cut(j%8===1?beads:j%3?mist:glaze,ax,ay,ax+l*(dx+a*steer),ay+l*(dy+a*118));
    }
    cut(beads,u-1.8*side,v-.28,u+.13*side,v);
  }
  c.save();
  c.globalAlpha*=wet;
  p.line(glaze,'#8989b343',.88);
  p.line(runs,'#bcc7ed4c',.36);
  p.line(mist,'#d8e3ff67',.28);
  p.line(beads,'#e4eaff77',.35);
  if(flash>0){
    c.globalAlpha*=flash;
    p.line(runs,'#ccd9ffad',.46);
    p.line(beads,'#f8faff',.75);
  }
  c.restore();
  if(flash>0)sideLight(p,flash);
}
