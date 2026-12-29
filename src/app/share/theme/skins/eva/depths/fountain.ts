import {crop} from '../../../scenery/paint';
import {Brush,ReelFrame,ease,fract,glow,kit,mix,randomStream,tau,unit} from '../tram/art';
import {drawer} from './rotunda';
import {envelope} from './mail';

export const airmail=crop(c=>{
  for(let k=0;k<4;k++) {
    envelope(c,0,83*k,98,0,k===3?Math.PI:0,1.71*k,k);
  }
},[-54,-41.5,108,332],1.72);
const rand=randomStream(0x2398a);
const posts=Array.from({length:403},(_,i)=>{
  const col=1+Math.floor(rand()*3)+4*(Math.floor(rand()*4)-2);
  const row=Math.floor(rand()*4);
  const [x,y]=drawer(row,col,Math.floor(rand()*30));
  return {i,x,y,stamp:i%4,side:rand()-.5,theta:rand()*tau,q:rand(),speed:.76+.38*rand(),
    speed2:.57+rand(),r:rand(),z:rand()**2,lag:rand()*3.25+.311*row+.069*Math.abs(col)};
});

function slip(c:Brush,f:ReelFrame,i:number,x:number,y:number,size:number,angle:number,roll:number) {
  if(size<=0||x<-size||y<-size||x>1586+size||y>992+size)return;
  const A=Math.cos(angle)*size,B=Math.sin(angle)*size;
  const k=Math.sin(roll)*.23;
  const r=.048+.71*Math.abs(Math.cos(roll));
  const s=f.layers[6];
  const j=Math.cos(roll)<0?3:i%3;
  c.save();
  c.transform(A,B,k*A-r*B,k*B+r*A,x,y);
  c.drawImage(s,0,j*s.height/4,s.width,s.height/4,-.5,-.5,1,1);
  c.restore();
}

/** One pulse propagating down the shelves. The letters are untouched
 * while the drawer is dark. They yaw as they enter a rising helical jet. */
export function cascade(c:Brush,f:ReelFrame,front:boolean,progress:number,pan:number,dy:number,
                        zoom:number) {
  const incoming=c.globalAlpha;
  for(const p of posts) {
    const u=progress-p.lag;
    if(u<=0)continue;
    const n=unit(u*p.speed*.207);
    const wind=ease(0,.56,n);
    const suction=ease(.04,.49,n);
    const theta=(p.i%2)*Math.PI+.31*p.theta+u*(1.173+.12*p.speed);
    const depth=Math.sin(theta);
    const d=wind*(1+depth)*.5;
    if((d>.47)!==front)continue;
    const rr=(.24+p.r*.79)*(851-490*ease(.19,1,n));
    const startX=793+pan+(p.x-793)*zoom;
    const startY=496+dy+(p.y-496)*zoom;
    const horizontal=881-.14*pan+rr*Math.cos(theta)+p.side*73;
    const vertical=783+rr*.241*depth+51*Math.sin(u*1.72+p.theta)-831*n;
    const z=(19+p.z*21)*(1+1.79*d)*(.51+.61*wind)*(1-.46*ease(.68,1,n));
    const x=mix(startX,horizontal,suction)+u*7*p.side;
    const y=mix(startY,vertical,suction)-376*ease(.71,1,n);
    const a=-.57*wind+wind*(p.side*2.44+Math.cos(1.66*u+p.theta)*1.85);
    const bank=wind*(1.37*u*p.speed2+p.theta);
    c.globalAlpha=incoming*unit(n*22)*(.82+.18*wind);
    slip(c,f,p.stamp,x,y,z,a,bank);
  }
  c.globalAlpha=incoming;
}

interface Jet {
  root:number;tip:number;
  width:number;turns:number;
  phase:number;
  size:number;n:number;
  /** Upper and lower end of the moving ribbon. */
  bottom?:number;top?:number;speed?:number;
  keepClear?:{x:number;y:number;r:number};
  golden?:number;
}
export function plume(c:Brush,f:ReelFrame,front:boolean,o:Jet) {
  const {root,tip,width,turns,phase,size,n,top=-236,bottom=1252,speed=.246,keepClear,golden=.54}=o;
  const incoming=c.globalAlpha;
  for(let i=0;i<n;i++) {
    const p=posts[i];
    const u=fract(p.q+phase*speed*p.speed);
    const theta=u*tau*turns+p.theta*.29+phase*.27+p.i%2*Math.PI;
    const depth=Math.sin(theta),cross=Math.cos(theta);
    if((depth>0)!==front)continue;
    const rr=width*(.87+.31*Math.sin(u*7.4-1.1))*(.41+.66*p.r);
    const scale=size*(.24+p.z*.72)*(.87+.36*depth);
    const rise=rr*.31*depth+Math.cos(phase*1.22+p.theta)*16;
    let x=mix(root,tip,u)+rr*cross+53*p.side;
    const y=mix(bottom,top,u)+rise;
    if(keepClear && front) {
      const k=unit(1-Math.hypot(x-keepClear.x,y-keepClear.y)/keepClear.r);
      x+=k*k*keepClear.r*Math.tanh((x-keepClear.x)*.023);
    }
    if(x<-scale||y<-scale||x>1586+scale||y>992+scale)continue;
    const spin=phase*p.speed2+theta;
    const alpha=unit(u*16)*unit((1-u)*18);
    c.globalAlpha=incoming*alpha*(front?1:.77);
    if(golden>0&&i%7===1)glow(c,x,y,scale*1.64,'#ffca54',golden);
    slip(c,f,p.stamp,x,y,scale,-.61+1.24*Math.sin(theta)+p.side+.29*Math.cos(2.1*spin),spin);
  }
  c.globalAlpha=incoming;
}

export function well(c:Brush,t:number,x:number,y:number,r:number,power:number) {
  if(power<.003)return;
  const {fill,line,wash}=kit(c,53169);
  c.save();
  c.translate(x,y);
  c.globalAlpha*=power;
  glow(c,0,0,r*1.99,'#fff29b',.87,.59);
  glow(c,0,0,r,'#fffed8',1,.29);
  for(const p of posts) {
    if(p.i>78)break;
    const k=.5+.5*Math.cos(t*p.speed2*1.97+p.theta);
    const a=(p.r-.5)*r;
    const w=(.019+.133*p.z)*r;
    const u=a+41*Math.sin(t*.71+p.theta);
    const v=u+(p.r-.5)*r*1.19+199*p.side;
    const z=431+896*p.speed2;
    c.globalAlpha=power*(.034+.191*k);
    fill([u,0,u+w,0,v+w*1.36,z,v,z],wash(u,0,v,z,'#fff9c6','#ffe38f94','#fff67400'));
    if(p.i%2===1)line([u,1,v,z],wash(u,0,v,z,'#ffffc1','#ffe18a00'),w*.21);
  }
  c.restore();
}
