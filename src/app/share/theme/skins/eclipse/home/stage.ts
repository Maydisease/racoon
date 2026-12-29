import type {Brush} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {ease,reach,unit} from '../../../scenery/direction';
import {mix,Pen,V} from '../hearth/brush';
import {raven,rook} from '../descent/raven';
import {bloom} from '../fire';
import {ferryFront,ferryRear} from '../airway/ferry';
import {wake} from '../airway/fabric';
import {river} from '../airway/fleet';
import {groundProps} from './land/contacts';
import {feather} from './feather';
import {drift,valley,landing,DawnView,landLayers} from './land';
import {drawHome,homeMarks,HomeMarks,HomePose} from './people';

export type Side='left'|'right';
export interface Camera {
  mark:V;
  paper:V;
  z:number;
  roll:number;
  sky:DawnView;
}

/** Each lens has a subject rather than a fixed displacement. The full
 * frame can hold both figures on one side of the sun. With the login panel
 * present even the two lamps have to fit in the same clear patch. */
export function lens(f:ReelFrame,mark:V,paper:V,z:number,roll:number,
                     sky:DawnView,side:Side='right',span=0,offset=0):Camera {
  const [first,top,width,height]=f.view;
  let [px,py]=paper;
  if(f.panel){
    const room=side==='left'?f.panel.left-first:first+width-f.panel.right;
    if(span>0)z=Math.min(z,Math.max(z*.41,(room-24)/span));
    const margin=Math.max(68,span*z*.5);
    const centre=side==='left'?(first+f.panel.left)*.5:(first+width+f.panel.right)*.5;
    px=mix(centre,sight(f,px,side,margin),.78)+offset*z;
  } else {
    px=sight(f,px,side,Math.min(183,span*z*.34));
  }
  if(height<915)py=mix(py,top+height*(py/992),.84);
  return {mark,paper:[px,py],z,roll,sky};
}

export function skyView(t:number,x:number,y:number,r:number,dx:number,dy:number,zoom:number,roll=0):DawnView {
  // The diamond ring holds until the pine splint catches. The bright sky
  // spreads past the pillars before the travellers finally let go.
  const first=ease(-34,12,t);
  const rise=.017+.064*first+.125*ease(19.13,22.49,t)+.118*ease(29.76,44.82,t)+.676*ease(44.57,62.31,t);
  const blue=.048*first+.095*ease(24,47,t)+.84*ease(51,89,t);
  return {sun:[x,y,r],rise,blue,dx,dy,zoom,roll};
}

export function across(p:Pen,f:ReelFrame,vanishing:V,spread:number,pace:number,alpha:number,lean=0) {
  if(alpha<.002)return;
  // Only the small hull engravings are needed. The rest of the belfry
  // never has to be loaded into this location.
  const layers=[...f.layers.slice(0,4),f.layers[landLayers.length]];
  p.ctx.save();
  p.ctx.globalAlpha*=unit(alpha);
  river(p,{...f,layers},vanishing,spread,pace,lean);
  p.ctx.restore();
}

export function birds(p:Pen,f:ReelFrame,x:number,y:number,z:number,age:number,turn:number,n:number) {
  for(let j=0;j<n;j++){
    const q=j*.935;
    const s=z*(4.1+6.1*(1+Math.sin(q*44.75)));
    const px=x+z*(age*(166+44*Math.cos(j*4.33))*turn-32*j*turn+47*Math.cos(q+age));
    const py=y+z*(24*Math.sin(q*5.19+2.14*age)+7*j*Math.cos(j*8.31)+32*Math.cos(.91*age+q*.44));
    if(px< -s||px>1586+s||py< -s||py>992+s)continue;
    rook(p,px,py,s,(9.3+.9*Math.sin(j))*f.seconds+j,.18*Math.cos(q+age),.84);
  }
}

function scout(p:Pen,t:number) {
  if(t< -22.98 || t> -7.08)return;
  const [x,y]=track(t,[[-22.98,-311,-93],[-21.48,-133,-152],[-20.23,28,-69],
    [-18.96,82,-84],[-17.68,139,-6],[-17.42,150,-1],[-12.28,150,-1],
    [-11.12,171,-70],[-10.62,146,-113],[-9.37,-36,-128],[-7.08,-701,-274]]);
  const turn=ease(-11.34,-10.74,t);
  const lift=1-reach(t,-17.92,-16.77,-12.38,-11.12);
  const beat=1-.78*reach(t,-21.69,-21.46,-20.68,-20.03)-.88*ease(-10.1,-8.28,t);
  const call=reach(t,-15.88,-15.68,-15.43,-15.14)+reach(t,-14.97,-14.72,-14.5,-14.27)
    +reach(t,-13.94,-13.87,-13.44,-13.05);
  p.pool(x,0,25,2.03,'#170d16a2','#290e1300');
  if(lift<1){
    p.ctx.save();p.ctx.globalAlpha*=1-lift;
    p.pool(x+1.13,.18,8.8,.82,'#180c17dc','#31152100');
    p.pool(x-3.11,-.14,6.22,.63,'#180c17cd','#31152100');
    p.ctx.restore();
  }
  p.begin(x,y,1);
  p.ctx.scale(.31+.69*Math.abs(1-2*turn),1);
  raven(p,{t,x:0,y:0,tag:1,scale:.259,phase:10.17*t,beat,lift,face:turn<.5?1:-1,
    angle:.154*Math.sin(t*4.71)*lift+.24*call,call,blink:blink(t,-17.1,-15.12,-13.18,-11.69),
    look:-.29-.19*Math.sin(t*4.46)+.68*reach(t,-17.46,-17.22,-16.92,-16.67)});
  p.end();
}

export function position(t:number):HomePose {
  const run=ease(0,9,t);
  const arc=unit((t-2.68)/1.24);
  const jump=4*arc*(1-arc);
  const settle=reach(t,3.91,4.09,4.13,4.47);
  const wind=.72+.087*Math.cos(t*1.27)+.095*reach(t,-27,-22,-14,-8)
    -.29*ease(29.82,45.53,t)+.31*ease(61.74,77,t);
  return {x:325,y:0,height:198,t,face:-1,wind,solo:t< -8.62,back:t>=70,
    warmth:.19+.16*ease(-11,6,t)+.44*ease(18.19,21.17,t)+.12*ease(45,57,t),
    childX:mix(-121,242,run),childY:-62*jump+2.7*settle};
}

/** The pilot has no cut-out layer. Before he hops over the gunwale draw
 * his feet between the stern and the pierced bow, afterwards in front. */
function berth(p:Pen,f:ReelFrame,a:HomePose) {
  const t=a.t;
  if(a.solo) {drawHome(p.ctx,a);return;}
  const c=p.ctx;
  const [x,y]=track(t,[[-8.63,-1563,283],[-7.38,-1037,48],[-5.82,-692,-103],[-4.73,-481,-64],
    [-3.67,-358,4],[-2.11,-219,-23],[-.35,-181,0],[2.24,-181,0],[3.19,-189,7],[5.82,-226,11],
    [11.17,-261,-19],[38.81,-264,0],[66,-247,-16],[72.53,-231,-11],[76,-299,-76],
    [79.51,-581,-243],[83.54,-961,-162],[88,-1647,-487],[93,-3122,-1064]]);
  const start=1-ease(-1.11,-.41,t);
  const hover=ease(2.32,4.01,t);
  const sail=ease(72.78,88,t);
  const z=1.34-.84*sail;
  const angle=(.056*Math.cos(t*2.04)+.032*Math.sin(1.84*t))*(start+hover)+.14*sail;
  const bob=(start+hover)*(7*Math.cos(1.72*t)+3.1*Math.sin(t*2.14));
  const world:V=[x,y+bob];
  const traveller={...a};
  if(t<0) {
    traveller.childX=x+60*Math.cos(angle);
    traveller.childY=y+bob+60*Math.sin(angle);
  }
  const mx=c.getTransform();
  const sx=mx.a*x+mx.c*world[1]+mx.e;
  const margin=300*z*Math.abs(mx.a);
  const show=sx>-margin&&sx<c.canvas.width+margin;
  const load=t<2.97;
  const shadow=travel(t,3.13,3.93);
  if(show){
    wake(c,f.seconds,41,x-110*z,world[1]-3*z,-374*z,51*z,1.07*z);
    p.begin(...world,z,angle);
    ferryRear(c,f.seconds);
    p.end();
  }
  if(!load && t<9.11)p.pool(Math.max(0,a.childX!),0,29*shadow,2.9*shadow,'#2f1426cf','#42183000');
  if(load)drawHome(c,traveller);
  if(show){
    p.begin(...world,z,angle);
    ferryFront(c,f.seconds);
    bloom(c,112,-69,74,.28+.077*Math.cos(t*4.8));
    p.end();
  }
  if(!load)drawHome(c,a);
}

export function expose(p:Pen,f:ReelFrame,camera:Camera,a:HomePose) {
  const c=p.ctx,t=a.t;
  const {mark,paper,z,roll}=camera;
  c.save();
  aim(c,...mark,...paper,z,roll);
  landing(c,f,camera.sky.rise);
  const glow=ease(18.4,21.65,t);
  p.pool(321,1,102,9,'#201027d1','#29112000');
  if(t>=9) p.pool(242,-.5,49,5,'#41161cb8','#48142900');
  if(glow)p.pool(281,0,68,11,'#ffa22c83','#ffba3100');
  groundProps(p,a);
  berth(p,f,a);
  scout(p,t);
  if(t>=75.77) feather(p,t);
  c.restore();
}

export function depict(c:Brush,f:ReelFrame,cam:Camera,a:HomePose,wind=.68) {
  const p=new Pen(c);
  valley(c,f,cam.sky);
  expose(p,f,cam,a);
  drift(c,f,wind);
}

export type Focus=(t:number,f:ReelFrame,m:HomeMarks)=>Camera;

/** Keep the embrace in a single take across the reel change. The dolly
 * recedes at a constant apparent speed while the moon clears the sun. */
export function pullBack(t:number,f:ReelFrame):Camera {
  const u=travel(t,46.15,56.22,.2);
  const z=7.15*Math.pow(1.3/7.15,u);
  return lens(f,[294+4*u,-99+24*u],[1021+133*u,473+125*u],z,-.019+.028*u,
    skyView(t,252+119*u,151+41*u,108-11*u,47+105*u,78+18*u,1.17-.20*u),'right',106+85*u);
}

export function close(c:Brush,f:ReelFrame,focus:Focus,t:number) {
  const a=position(t);
  depict(c,f,focus(t,f,homeMarks(a)),a,t< -17?.94:t<12?.74:.48);
}

export {valley,drift,homeMarks};
