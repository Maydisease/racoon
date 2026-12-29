import type {ReelFrame} from '../../../scenery/reel';
import {ease,reach,unit} from '../../../scenery/direction';
import {cut} from '../citadel/plate';
import {bloom} from '../fire';
import {mix,offset,Pen,V} from '../hearth/brush';
import {bead,gild,pi} from './brass';
import {lightningEnvelope} from './tempest';
import {ratchet} from './ratchet';
import {wireEnd} from './strands';
import {arrival,cable,elevation,headstock,propX,socketX,socketY} from './haul';
import {part} from './parts';
import {landingStage,swarf} from './support';
import {cabinBerth,hinge,landing} from './tower';

export const fracture=17.68;
export const pull=18.49;
export const grip=38.74;
export const releaseGrip=40.38;
const breakX=-544;
const breakY=socketY+elevation(arrival+breakX-cabinBerth)-elevation(arrival+socketX-cabinBerth);
const pin:[number,number]=[hinge,landing];
const anchor:[number,number]=[socketX-9,socketY+14];

/** Both the deck timbers and every planted foot turn about the same pin.
 * Negative rotation is downhill towards the open end. */
export function grade(t:number):number {
  const q=Math.max(0,t-pull);
  const first=.245*ease(0,.89,q)+.073*Math.sin(4.23*q)*Math.exp(-q*.51)*ease(.05,.26,q);
  const second=.218*ease(21.72,24.41,t)-.054*reach(t,24.53,25.09,25.23,26.52);
  const third=.108*ease(27.61,28.64,t)+.293*ease(35.22,37.55,t);
  const recoil=.032*ease(27.86,28.76,t)*Math.sin(4.31*q)*Math.exp(-Math.abs(q-10)*.55);
  const settle=.067*ease(36.46,37.69,t)*Math.sin(2.56*(t-36.46))*Math.exp(-Math.abs(t-37.76)*.73);
  return -first-second-third+recoil+settle;
}
export function deck(t:number,x:number,y=0):V {
  return offset(pin,x,y,grade(t));
}
export function root(t:number):V {
  return deck(t,propX-hinge);
}

function lurch(t:number):number {
  const q=Math.max(0,t-pull);
  const spin=-.971*ease(0,2.1,q)+.76*Math.sin(3.11*q)*Math.exp(-q*.21);
  return -pi*.5-(pi-spin)*ease(0,2.2,q);
}

/** The broken stay initially lashes away from the span, then falls back
 * below its mounting. The final loop straightens under a hand's weight. */
export function tether(t:number,k:number):V {
  const a=root(t);
  const s=ease(pull,pull+.19,t);
  const load=reach(t,grip-.4,grip+.26,releaseGrip,releaseGrip+.47);
  const forward=Math.atan2(anchor[1]-a[1],anchor[0]-a[0]);
  const lean=1.86+.29*Math.sin(2.7*t)+.16*Math.sin(4.84*t);
  const beta=mix(lurch(t),-2*pi+lean,ease(pull+1.19,pull+4.63,t));
  const angle=mix(forward,mix(beta,-4.56+.14*Math.cos(3.2*t),load),s);
  const r=mix(Math.hypot(anchor[1]-a[1],anchor[0]-a[0]),188,s)*k;
  const flex=(1-load)*Math.sin(pi*k)*s;
  const x=17*flex*Math.sin(k*4.9-t*5.2);
  const y=12*flex*Math.cos(t*2.6-k*7.3);
  const path=offset(a,r,0,angle);
  return [path[0]+x,path[1]+y];
}

function tufts(p:Pen,x:number,y:number,theta:number,width:number,t:number):void{
  p.begin(x,y,width,theta);
  const strands=new Path2D(),hot=new Path2D();
  for(let j=0;j<11;j++){
    const v=(j-5)*1.16,a=5.4+9*knot(j);
    const z=v*2.27+Math.sin(t*9+j)*2.76;
    const path=j%2?strands:hot;
    path.moveTo(-4,v*.67);
    path.quadraticCurveTo(a*.62,v*.6,a,z);
    path.lineTo(a+4.2,z+.27*v);
  }
  p.line(strands,'#180d16',1.44);
  p.line(hot,'#dc9051',.94);
  p.end();
}
function knot(i:number):number {return (Math.sin(i*7.4)+1)*.5;}

function stay(p:Pen,t:number):void {
  const points:number[]=[];
  for(let i=0;i<=27;i++)points.push(...tether(t,i/27));
  cable(p,points,6.7);
  if(t>=pull){
    const [u,v,x,y]=points.slice(-4);
    tufts(p,x,y,Math.atan2(y-v,x-u),1,t);
  }
  const [x,y]=root(t);
  gild(p,[x,y-9,x,y+18],3.1);
  bead(p,x,y,4.71);
}

function wireY(x:number):number {
  return socketY+elevation(arrival+x-cabinBerth)-elevation(arrival+socketX-cabinBerth);
}

/** Cable strain is a travelling transverse wave on the left span. The
 * short end runs back through the catch before the support disengages. */
function hawser(p:Pen,t:number):void {
  const q=Math.max(0,t-fracture);
  const run=unit(q/2.7);
  const tip=breakX-1187*run*(2-run);
  const kick=reach(t,fracture,fracture+.42,fracture+.58,fracture+1.27);
  const strain=ease(7.61,14.81,t);
  const wave=(x:number,y:number)=>{
    const d=(tip-x)*.009;
    const noise=Math.sin(2.36*t+d)*7+Math.sin(17*t+d*2.56);
    return y+(noise*strain+Math.cos(6*t+d)*35*run)*unit(d*.64)
      +Math.exp(-d*.52)*(-158*kick+run*run*631+54*Math.sin(11*t-.46*d)*run);
  };
  if(run<1) {
    const path:number[]=[], guide:number[]=[];
    for(let x=-2176;;x=Math.min(tip,x+14)){
      const y=wave(x,wireY(x));
      path.push(x,y);
      guide.push(x,y-10.8-14*strain*unit((tip-x)/206));
      if(x>=tip)break;
    }
    wireEnd(p,path,-1,t-fracture);
    p.line(guide,'#140f1c',3.5);
    p.line(guide,'#b38044',1.15);
  }
  const whip=ease(fracture,fracture+.86,t);
  const turn=-pi+Math.atan2(socketY-breakY,socketX-breakX)-2.01*whip;
  const v=reach(t,fracture,fracture+.13,fracture+.23,fracture+.93);
  const tipV=offset([socketX,socketY],(1-whip)*Math.hypot(socketX-breakX,socketY-breakY),0,turn);
  if(whip<.998) {
    const path:number[]=[];
    for(let j=0;j<=12;j++){
      const k=j/12;
      path.push(mix(socketX,tipV[0],k),mix(socketY,tipV[1],k)-v*21*Math.sin(k*pi));
    }
    wireEnd(p,path,1,t-fracture);
    const guide=[socketX,socketY-10.8,tipV[0],tipV[1]-10.8];
    p.line(guide,'#140f1c',3.5);
    p.line(guide,'#985b37',1.15);
  }
}

function flyingHardware(p:Pen,f:ReelFrame):void{
  const t=f.time;
  if(t<fracture||t>24)return;
  const r=t-fracture;
  // Release the same pinion from its actual bearing, with its tooth phase
  // unchanged. Its former centre is exposed through the copper collar.
  const lift=r*(131*r-103);
  const spin=-1.34*1.86+.07-13*r;
  part(p.ctx,f,'pulley',socketX+35-111*r,socketY-23+lift,.69,spin);
  for(let i=1;i<24;i++){
    const q=r-.84*knot(i);
    if(q<=0)continue;
    const a=offset([socketX,socketY],q*(-53-181*knot(i+2)),q*(-181*knot(i+8)+90*q));
    p.begin(...a,.28+.71*knot(i+4),-q*(2+i*.81));
    if(i%4===1){
      p.oval(0,0,4.4,2.4,'#6f361f','#180e1a',1.01);
      p.oval(0,0,2.1,.91,'#2b1220','#ed9e4a',.49);
    } else {
      p.fill([-6,-1.2,0,-2.1,5,-.8,4,1.61,-4,1.22],'#753f2e','#180e1a',.84);
      p.line([-5,-.89,4,-1.02],'#e2a854',.53);
    }
    p.end();
  }
}

function brake(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const jolt=reach(t,12.21,12.31,12.52,12.99)+reach(t,14.58,14.73,14.94,15.74);
  const shiver=reach(t,11.1,13.36,16.94,17.68)*.074*Math.sin(t*31);
  const phase=ease(8.1,12.59,t)+.34*ease(13.34,14.83,t)+.49*jolt+shiver+3.97*ease(fracture,pull,t);
  headstock(c,f,phase,false);
  p.begin(socketX,socketY);
  ratchet(p,f,phase,-.12-.31*jolt-1.12*ease(fracture,fracture+.51,t)+shiver,lightningEnvelope(t),fracture);
  p.end();
  swarf(c,t-12.21,socketX+27,socketY-13,-78,5,1,54);
  swarf(c,t-14.59,breakX,breakY,-96,39,1,66);
  swarf(c,t-16.81,socketX,socketY,-11,57,1,76);
  swarf(c,t-fracture,breakX,breakY,-241,0,1,163);
  swarf(c,t-pull,socketX-7,socketY+21,186,4,1,77);
  bloom(c,breakX,breakY,82,.55*jolt+reach(t,17.61,17.71,17.76,18.31));
  bloom(c,socketX+18,socketY-12,91,.73*jolt+reach(t,16.69,17.03,17.19,17.68));
}

/** A few droplets catch the brass edge before they ricochet over it. */
function spray(p:Pen,t:number,angle:number):void {
  const strength=ease(7.52,12.94,t);
  if(strength<.02)return;
  p.begin(hinge,landing,1,angle);
  const froth=new Path2D(),shine=new Path2D();
  for(let j=0;j<131;j++){
    const x=-13-375*((j*.1457894)%1);
    const q=(j*.41247+t*(1.64+knot(j)))%1;
    const h=7.57-8.37*q;
    const axial=8*q*knot(j+17);
    cut(froth,x+axial,-4-h*q*4,x+axial+1.44,-4-h*q*4+.45*q);
    if(j%3===0)cut(shine,x,-1,x+5*knot(j),-1.2);
  }
  p.ctx.globalAlpha*=strength;
  p.line(froth,'#cfcee469',.62);
  p.line(shine,'#c7c5e9ac',.91);
  p.end();
}

export function collapse(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const angle=grade(t);
  landingStage(c,f,angle);
  hawser(p,t);
  stay(p,t);
  brake(p,f);
  flyingHardware(p,f);
  spray(p,t,angle);
}
