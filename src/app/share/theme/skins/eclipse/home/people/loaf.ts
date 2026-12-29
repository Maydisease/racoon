import {ease} from '../../../../scenery/direction';
import {randomStream} from '../../../../scenery/paint';
import {bread} from '../../hearth/bread';
import {ink,mix,offset,Pen,Sign,V} from '../../hearth/brush';
import type {Action} from './contact';

const seed=randomStream(5617);
const holes=Array.from({length:32},()=>({x:seed(),y:seed(),r:seed(),d:seed()}));
const splitEdge='M54-66L53-55 58-48 52-43 55-35 51-27 56-23 52-17 59-13 54-6 56 1 53 9 58 14 53 21 55 27 52 30 57 36 51 42 56 49 55 63';

/** The baker's daughter gave away the curved end with one full ear of
 * wheat. That very same piece breaks across the scoring a second time. */
function portion(p:Pen,a:Action,left:boolean):void {
  const {g,f}=a;
  const {split,extend}=f;
  const side:Sign=left?-1:1;
  const angle=.13*split*side+(left?.13*extend-.06*f.accepted+1.54*g.setBread:-.21*extend);
  const at=left?f.bread:f.rest;
  p.begin(...at,.686,angle);
  p.ctx.translate(left?-27:-81,0);
  p.clip(splitEdge+(left?'H-32V-68Z':'H123V-68Z'));
  // Preserve the torn, pale face of the original break. Counterrotate
  // the baked half so the new split is vertical in these coordinates.
  bread(p,-26.29,.86,1,-.117,.89+.11*g.light,26,1);
  p.end();
  if(split>.022) {
    p.begin(54,0,1,0,left?1:-1);
    p.ctx.scale(split,1);
    const inside='M0-53Q12-40 13-12Q18 13 1 47L-2 43 3 36-2 31 2 24-1 19 3 12-1 8 2-2-3-9 4-14-1-17 2-22-3-26 1-35-3-41 4-47Z';
    p.shape(inside,p.grad(0,0,15,0,'#c86a2e','#fff1b9','#ffce6d'),'#6c2b1e',1.29);
    p.clip(inside);
    for(const {x,y,r,d} of holes) {
      p.oval(13*x,97*y-53,.54+1.18*r,.92+2.38*d,'#974c21bb','#fce7a9',.67,x*3);
    }
    p.end();
    p.stroke('M0-50Q10-34 11-8Q13 16 1 44','#ffe5a1',1.9);
    p.end();
  }
  p.end();
}

function breakCrust(p:Pen,a:Action):void {
  const {f,g}=a;
  if(g.t<29.5||g.t>30.79)return;
  const {split}=f;
  const x=mix(f.bread[0],f.rest[0],.5),y=mix(f.bread[1],f.rest[1],.5);
  const width=(f.rest[0]-f.bread[0])*.5-15;
  for(let i=0;i<11;i++) {
    const {x:u,y:v,d,r}=holes[i];
    const tension=.22+u*.64;
    if(split<tension) {
      const h=y+v*49-28;
      p.line([x-width,h-3*split,x,h+3*(1-split),x+width,h+2*split],'#ffd980',1.26*(1-.74*split));
      continue;
    }
    const time=g.t-29.54-.59*tension;
    if(time<0||time>.58)continue;
    const xx=x+(r-.5)*98*time;
    const yy=y+v*36-12+572*time*time-61*time;
    p.begin(xx,yy,(1.1+1.96*d)*(1-ease(.3,.58,time)),time*(r-.5)*13);
    p.shape('M-1-.4L.64-1 .9.31-.1.82-1.4.38Z',u<.5?'#ffe580':'#c5702d',ink,.37);
    p.end();
  }
}

function slit(a:Action):V {
  const {rig}=a.b;
  return rig.world(offset(rig.hip,41,-32,rig.bend));
}

/** Reveal the bread at the actual front of the child's coat. The two
 * pieces cross the same seam on their way out. Only one goes back in. */
function coatEdge(p:Pen,a:Action):void {
  const [x,y]=slit(a);
  const c=p.ctx;
  c.save();
  c.beginPath();
  c.moveTo(x-2,y-95);
  c.quadraticCurveTo(x+6,y,x-6,y+72);
  c.lineTo(x-214,y+92);
  c.lineTo(x-214,y-107);
  c.closePath();
  c.clip();
}

export function gift(p:Pen,a:Action):void {
  if(a.g.t<26.97)return;
  if(a.g.setBread>.01) p.pool(a.f.bread[0],.4,57,8,'#140710ca','#1b091100');
  if(a.g.t<30) coatEdge(p,a);
  portion(p,a,true);
  if(a.g.t<30) p.end();
  breakCrust(p,a);
}

export function smallerPiece(p:Pen,a:Action):void {
  const {g}=a;
  if(g.t<26.97||g.t>40.42)return;
  if(g.t<30||g.t>37.94) coatEdge(p,a);
  portion(p,a,false);
  if(g.t<30||g.t>37.94) p.end();
}

/** A small fold drawn forward with the near thumb. */
export function pocket(p:Pen,a:Action):void {
  const {g}=a;
  const show=g.r(26.14,26.94,28.17,28.74)+g.r(37.62,38.31,39.45,40.26);
  if(show<.003)return;
  // A tapered crease returns to the side seam as soon as the second
  // piece has passed it. End it above the sleeve of the reaching arm.
  p.begin(...slit(a),1,.019*a.b.rig.breathing);
  p.ctx.globalAlpha*=Math.min(1,show*1.51);
  p.ctx.scale(.43+.57*show,.91+.09*show);
  p.shape('M1-48Q-3-29-1-16Q-3-1-1 11L5 23Q3 11 9 2Q14-6 8-19Q5-34 1-48Z',
    p.grad(-1,-4,12,-5,'#2e0b19','#7c1b20','#400f1d'));
  p.shape('M1-48Q3-31 6-24L9-10 6-15Q5-26 2-31L1-25Z','#9a3020');
  p.stroke('M1-44Q-2-31-1-16Q-3-3-1 8L2 15M9-9Q9-3 5 3',ink,1.24);
  p.stroke('M2-38L3-28M2-22Q4-17 3-10M2 2L3 7','#ae4127',1.33);
  p.stroke('M1-31L2-28M1-24L2-21M2-18L2-16M2-12L2-9M2-4L2-2','#f87d3c',.76);
  p.end();
}
