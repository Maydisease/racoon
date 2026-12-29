import {ease,reach,unit} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {ink,lerp,mix,offset,Pen,Sign,V} from './brush';
import {drawBody,locate,marks,Person} from './figure';
import {Gesture, hand} from './hands';

export function blink(t:number,...times:number[]):number {
  let closed=0;
  for(const cue of times) closed=Math.max(closed,reach(t,cue,cue+.072,cue+.105,cue+.218));
  return closed;
}

/** Faces and light sources may move in a narrower player. Offset the actors
 * themselves, so the crop never detaches a palm or splint from its prop. */
export function blocking(f:ReelFrame) {
  const [x,,w]=f.view,mid=x+w*.5;
  const l=Math.min(f.panel?.left??548,mid-.14*w),r=Math.max(f.panel?.right??1038,mid+.14*w);
  const edge=Math.min(.19*w,144);
  const left=Math.max(0,Math.min(l-edge*.53,x+edge)-261);
  const right=Math.max(0,1325-Math.max(r+edge*.53,x+w-edge));
  return {left,right,mid,w,x};
}

/** A camera on a 1586 × 992 painting with enough bleed for a small pan. */
export function lens(p: Pen,x:number,y:number,z:number,toX=793,toY=496):void {
  p.begin(toX,toY,z);
  p.ctx.translate(-x,-y);
}

export function actor(p:Pen,a: Person,ground=false) {
  if(ground) p.pool(a.x,a.y-3,a.height*.37,a.height*.049,'#0b0810dc','#11091086','#110b1600');
  const rig=locate(a);
  drawBody(p,rig);
  return marks(rig);
}

export function aim(at:V,kind:Gesture['kind'],angle=0):Gesture { return {at,kind,angle}; }

/** Draw fingers above a passed object, without drawing a second sleeve. */
export function fingers(p:Pen,a:Person,gesture:Gesture,heat:number):void {
  const scale=a.height*(a.role==='mother'?1.22/609:a.role==='girl'?.94/417:1/440);
  const face=a.face??1;
  p.begin(gesture.at[0],gesture.at[1],scale,(gesture.angle??0)*face,face);
  hand(p,gesture.kind,heat,a.far!==gesture,gesture.pressure);
  p.end();
}

/** Land on a point a fixed arm's length from the moving chest. */
export function palms(a:Person,lift:number,spread:number,hold:Gesture['kind']='open',rub=0):Person {
  const r=locate(a);
  const z=r.adult?1.32:r.girl?.97:1;
  const shake=Math.cos(a.t*22)*rub;
  const hand=(side:Sign):Gesture=>{
    const x=(71+side*(spread+2.3+1.4*shake))*z;
    const y=(42-lift+side*(2.8+6*shake))*z;
    const contact=offset(r.neck,x,y,r.bend);
    const elbow=offset(r.neck,(side<0?-18:28)*z,(96-.44*lift)*z,r.bend);
    return {at:r.world(contact),kind:rub>0?'clap':hold,
      pressure:.68-.2*shake,elbow:r.world(elbow),guide:.75,angle:-1.04-.073*side+.12*shake};
  };
  return {...a,near:hand(-1),far:hand(1)};
}

/** Viewed edge-on the palms meet along a plane. Separate them on its
 * normal, letting the closer elbow trail the hand on the rebound. */
export function applause(a:Person,ready:number,contact:number,recoil:number,settle:number) {
  const r=locate(a);
  const adult=r.adult,z=adult?1.22:.94;
  const x=(adult?79:74)+ready*(adult?12:5)-7*settle;
  const y=(adult?75:57)-ready*(adult?22:24)+3.5*contact+7*settle;
  const centre=offset(r.neck,x*z,y*z,r.bend);
  const plane=(adult?-.98:-1.14)+.08*recoil+.11*settle;
  const open=(adult?27:20)*(1-.46*settle);
  const gap=4.55+(1-contact)*(open+4.9*recoil);
  const hand=(side:Sign):Gesture=>{
    const near=side<0;
    const lead=near?1.76:-1.76;
    const at=offset(centre,z*(lead+side*recoil*3.27),z*side*gap,plane);
    const reach=side*(1-contact);
    const elbow=offset(r.neck,(near?-16+8*contact-6*recoil:33+6*recoil)*z,
      ((near?116:131)-(adult?0:24)-ready*6+4*recoil)*z,r.bend);
    return {at:r.world(at),kind:'clap',angle:plane-.12*reach+.05*side*recoil,
      elbow:r.world(elbow),guide:1,pressure:.08+.92*contact};
  };
  const near=hand(-1),far=hand(1);
  return {pose:{...a,near,far},touch:lerp(near.at,far.at,.5)};
}

export function warmFace(p:Pen,spot:V,s:number,warm:number):void {
  if(warm<.001) return;
  p.ctx.save();
  p.ctx.globalAlpha*=unit(warm);
  p.pool(spot[0],spot[1],182*s,183*s,'#ffbd577a','#ff81352d','#eb361200');
  p.end();
}

/** Wrist and forearm for the very close insert, with the fingertips at
 * the exact grip. The sleeve trails off the edge of the painting. */
export function insertHand(p:Pen,at:V,scale:number,face:Sign,turn:number,
                           kind:Gesture['kind'],warm:number,adult=true,
                           contact?:{radius:number;tilt:number;pressure:number}|{near:boolean;pressure:number}):void {
  p.begin(at[0],at[1],scale,turn,face);
  const anchor=kind==='pinch'?-38:-16;
  p.begin(anchor,0);
  if(adult) {
    p.shape('M-228-40Q-170-34-112-21L-51-15Q-28-14 1-8L1 9Q-22 10-43 17Q-103 29-232 37Z',
      p.wash(-28,26,'#ffdc8b','#dc8a54','#9e503c','#582228'),ink,2.4);
    p.stroke('M-173-26Q-103-22-60-15M-70-15L-20-12M-35-11Q-17-10-3-6','#ffdc9e',1.94);
    p.stroke('M-146 24Q-97 17-49 13M-32 10L-14 6M-24-11L-7-5M-9 3L-8 6M-74-12L-62-9','#81372a',1.14);
    p.comb([-91,12],[-39,11],[8,-7],16,'#752e257f');
    p.stroke('M-80-12L-74-10M-64-8L-60-7M-63-4L-59-5M-53-2L-46-6M-46-3L-44-3M-75-4L-70-4','#ffe5ac95',1.84);
    p.shape('M-223-46L-133-35Q-106-4-137 36L-227 45Z',p.wash(-40,36,'#7e2926','#581223','#2d0c19'),ink,2.67);
    p.shape('M-148-42L-125-37Q-106-11-122 34L-149 40Q-131 4-148-42Z',p.wash(-38,38,'#ffc379','#ad663f','#5d2926'),ink,2.26);
    p.stroke('M-142-34Q-131-16-133 11M-137 30L-135 23M-128-36Q-118-27-119-7','#5c251f',1.3);
  } else {
    p.shape('M-209-33Q-63-23-27-21L-8-22 1-15 0 17-11 18Q-56 14-110 33L-182 43Z',
      p.wash(-28,24,'#952622','#5a1019','#260c16'),ink,2.4);
    p.shape('M-29-21L-10-22Q-2-10-6 17L-23 19Q-21-4-29-21Z','#731923',ink,2.3);
    p.stroke('M-24-19Q-18-7-19 16M-14-19Q-10-7-10 16','#fa8536',1.17);
    p.stroke('M-71-14Q-43-8-35 12M-69-9L-53 2M-64 9L-55 12','#290c19',1.83);
  }
  p.end();
  const pole=contact&&'radius' in contact?contact:undefined;
  const near=contact&&'near' in contact?contact.near:true;
  hand(p,kind,warm,near,contact?.pressure,pole&&{
    radius:pole.radius/scale,tilt:(pole.tilt-turn)*face,
  });
  p.end();
}

/** Iron poker or pine splint, anchored from the far end to its tip. */
export function stick(p:Pen,grip:V,tip:V,scale:number,wood:boolean):void {
  const length=p.bone(grip,tip);
  p.ctx.scale(1,scale);
  const h=wood?3.75:5;
  p.fill([-23,-h,length,-.58*h,length,.6*h,-24,h],p.wash(-h,h,...(wood?
    ['#ffec9b','#d2853f','#69311f']:['#c89a6d','#532f2b','#251322'])),ink,1.54);
  p.line([-20,-h+.8,length-3,-.45*h],wood?'#ffe29a':'#ab7952',.9);
  if(wood) {
    p.line([length-16,-1,length-6,-.1,length-1,1],'#54221b',1.46);
    p.line([1,1.8,length*.67,.68],'#763321',.76);
  } else {
    p.begin(length,0);
    p.shape('M-12-4Q8 0 4-19L15-22Q17 8-12 4Z','#593027',ink,1.74);
    p.stroke('M-5-3Q10 1 9-17','#e2a660',1.09);
    p.end();
  }
  p.end();
}

export function lift(t:number,start:number,end:number,from:V,to:V,arc:number):V {
  const u=ease(start,end,t);
  return [mix(from[0],to[0],u),mix(from[1],to[1],u)-Math.sin(u*Math.PI)*arc];
}
