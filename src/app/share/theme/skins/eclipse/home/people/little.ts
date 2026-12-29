import {ease} from '../../../../scenery/direction';
import {ink,lerp,mix,offset,Pen,V} from '../../hearth/brush';
import {coat,scarf} from '../../hearth/costume';
import {crossing} from './leap';
import {arm,Gesture,hand} from '../../hearth/hands';
import {lantern} from '../../hearth/lamp';
import {portrait} from '../../hearth/portrait';
import type {Action} from './contact';

/** The child's existing rig does the walking, crouch and eyelines. Each
 * palm is then pinned to a shared prop in the ground coordinate system. */
function gesture(a:Action,near:boolean):Gesture {
  const {g,b,m,f,h}=a;
  const {e,r,t}=g;
  const {rig}=b;
  if(g.a.back) {
    if(near) return h.last.childWave;
    return {at:h.last.child,kind:'grasp',angle:-.52,bend:.77};
  }
  const home=rig.world(offset(rig.hip,42,-19));
  const rise=r(9.51,10.27,24.98,26.35);
  const open=r(10.28,12.03,21.7,22.85);
  const reach=r(12.1,13.13,21.07,21.71);
  const getBread=e(25.21,26.86);
  const after=e(36.51,38.26);
  const embrace=e(40.32,43.97);
  const press=e(42.33,44.81)*(.72+.27*r(44.79,45.34,45.87,46.63)+.21*h.stroke)*(1-g.release);
  const take=e(26.92,28.43);
  const bear=.31+.39*r(26.46,27.58,near?37.57:36.61,near?39.82:37.74)
    +.3*r(28.74,29.52,29.79,30.31);
  if(!near) {
    const base=lerp(m.childBase,home,e(22.97,24.53));
    const left=lerp(offset(f.leftGift,5,21),home,after);
    const pullIn=offset(g.hip,58-9*press,-138-11*press);
    const at=lerp(base,lerp(home,left,take),getBread);
    const rest=rig.world(offset(rig.hip,28,29));
    return {at:lerp(lerp(at,pullIn,embrace),rest,g.release),
      kind:g.release>.81?'rest':embrace>.43?'embrace':'support',
      pressure:embrace>.43?press:mix(.61+.32*rise,bear,getBread),
      angle:mix(-.13-.086*f.extend-.43*embrace,1.32,g.release),bend:.83};
  }
  const below=offset(m.childWick,24,36);
  const around=lerp(below,m.childLoop,rise);
  const angle=mix(-.13,-.6-.72*open,rise);
  const pinchAngle=-.38-.48*r(13.49,14.28,14.73,15.29)+.39*r(16.73,17.6,18.27,19.03);
  const aiming=mix(angle,pinchAngle,reach);
  const pinching=t>12.74&&t<21.35;
  // Switch from palm contact to the pinching fingertips without moving
  // the wrist by the difference in finger length.
  const under=offset(m.pinch,22,0,-aiming);
  const palm=lerp(around,under,reach);
  const grip=pinching?offset(palm,-22,0,-aiming):palm;
  const tuck=offset(home,-4,-12);
  const right=lerp(tuck,offset(f.rest,10,18),take);
  const flat=lerp(right,offset(g.hip,55-15*press,-91-5*press),embrace);
  const at=lerp(grip,flat,getBread);
  const finalAngle=-.27+.67*e(37.83,40.36)-1.11*embrace;
  const kind=embrace>.31?'embrace':getBread>.58?'support':pinching?'pinch':rise>.36?'loop':'support';
  const turn=mix(aiming,finalAngle,getBread);
  const apart=lerp(at,rig.world(offset(rig.hip,5,28)),g.release);
  const takeHand=lerp(apart,h.last.child,h.last.link);
  const final=mix(mix(turn,1.26,g.release),-.26-.06*h.last.close-.19*g.rise,h.last.link);
  // Offer an open hand. Only the last squeeze happens after the keeper
  // turns his palm over it; closing before contact reads as a fist bump.
  if(h.last.link>.08)return {at:takeHand,kind:h.last.close>.72?'grasp':'embrace',
    angle:final,pressure:h.last.close};
  return {at:takeHand,kind:g.release>.75?'rest':kind,angle:final,
    pressure:kind==='embrace'&&g.release<.75?press:kind==='support'?mix(.66,bear,getBread):1};
}

export function childArm(p:Pen,a:Action,near:boolean):Gesture {
  const {rig}=a.b;
  const k=gesture(a,near);
  const at=rig.local(k.at);
  const wrist=offset(at,k.kind==='pinch'?-38:-16,0,k.angle??0);
  const shoulder=offset(rig.hip,near?-25:26,18-rig.chest,rig.bend);
  const dx=wrist[0]-shoulder[0], dy=wrist[1]-shoulder[1];
  const d=Math.hypot(dx,dy);
  // Over the last few units of arm extension roll the shoulder towards
  // the wrist, keeping a little flexion in the 73 + 70 unit elbow.
  const reach=d>137?(d-141+4*Math.exp((137-d)/4))/d:0;
  const rolled=reach?{...rig,hip:offset(rig.hip,reach*dx,reach*dy)}:rig;
  const bend=(k.bend??1)*(.66+.34*ease(21,60,d));
  arm(p,rolled,near,{...k,at,bend});
  return k;
}

function place(p:Pen,a:Action):void {
  const {rig}=a.b;
  p.begin(rig.a.x,rig.a.y,rig.s,0,rig.face);
}

export function childBack(p:Pen,a:Action):void {
  const {b:{rig,x,y}}=a;
  const shadow=1-a.g.r(2.56,2.68,3.915,4.21);
  if(shadow>0) p.pool(x,Math.min(0,y)-1,108*shadow,12*shadow,'#100910de','#0d061145','#10091200');
  place(p,a);
  crossing(p,a);
  coat(p,rig);
  childArm(p,a,false);
  p.begin(...rig.head,1,rig.pitch);
  portrait(p,rig);
  p.end();
  scarf(p,a.b.cloth);
  p.end();
}

export function childFront(p:Pen,a:Action):void {
  place(p,a);
  childArm(p,a,true);
  p.end();
}

export function childFingers(p:Pen,a:Action):void {
  const {g:{t}}=a;
  if(t>24&&t<27.4||t>37.37) return;
  const k=gesture(a,false);
  const at:V=k.at;
  p.begin(...at,1,-(k.angle??0),-1);
  // When the loaf crosses the far sleeve, the heel of the palm remains
  // in front of it. Close the curve where it enters the cuff.
  if(k.kind==='support') {
    const heel='M-20-7.64Q-24.93-.74-20 8.24';
    p.shape(heel+'L-13 7V-6Z',p.wash(-8,9,'#c6895b','#904534','#5c2726'));
    p.stroke(heel,ink,1.31);
  }
  hand(p,k.kind,a.b.rig.warmth*.65,false,k.pressure);
  p.end();
}

export function smallLamp(p:Pen,a:Action,inside?:()=>void):void {
  const {m,g}=a;
  p.begin(...m.childWick,1,0,-1);
  lantern(p,g.t+60,1,m.smallCap,false,inside?()=>{
    p.begin(m.childWick[0],-m.childWick[1],1,0,-1);
    inside();
    p.end();
  }:undefined);
  p.end();
}
