import {unit} from '../../../scenery/direction';
import {add, offset, Pen, rot, V} from './brush';
import type {ChildMarks, ChildPose} from './child';
import {coat, legs, scarf} from './costume';
import {arm, Gesture} from './hands';
import {portrait} from './portrait';
import {lantern} from './lamp';

export type Role = 'child'|'mother'|'girl';
export interface FootPose {ankle:V;angle:number;blend:number}
export interface Person extends ChildPose {
  role: Role;
  /** Far and near ankle targets for steps on sloping ground. */
  feet?: readonly [FootPose,FootPose];
  /** Individual blocking targets, in stage coordinates. */
  near?: Gesture;
  far?: Gesture;
  /** Magnitude raises the cap, a negative angle shows the opposite hinge. */
  lid?: number;
  lampScale?: number;
  /** Head turned towards the viewer, in a three-quarter portrait. */
  front?: number;
  /** Widens the eyes during recognition. */
  surprise?: number;
  /** A cut to the far side of a person whose back is to the camera. */
  reverseHead?: boolean;
  /** The far hand is behind an object and should stay out of the way. */
  hiddenArm?: 'near'|'far';
}

export function locate(a: Person) {
  const adult = a.role === 'mother', girl = a.role === 'girl';
  const height = adult ? 609 : girl ? 417 : 440;
  const face = a.face ?? 1;
  const s = a.height / height;
  const t = a.t;
  const phase = (a.step ?? 0) * Math.PI;
  const crouch = unit(a.crouch ?? 0);
  const pace = unit(a.pace ?? 0)*(1-crouch);
  const run = unit((pace-.65)/.35);
  const chest = adult ? 184 : girl ? 113 : 126;
  const pelvis = adult ? 268 : girl ? 173 : 177;
  const carry = a.carry ?? (a.role === 'child' ? 'both' : 'none');
  const glow = unit(a.glow ?? (carry === 'none' ? 0 : 1));
  const warmth = unit(a.warmth ?? glow*.82);
  const wind = a.wind ?? .2;
  const lift = unit(a.raise ?? 0);
  const mood = a.worry ?? 0;
  const gait = Math.sin(phase);
  const breathing = Math.sin(t*(adult ? 2.73 : 3.31) + (girl ? 1.3 : .1));
  // The pelvis peaks at the passing pose. A small second harmonic gives
  // running an airborne interval without drifting the planted sole.
  const bob = -(8.8+run*11.8)*pace*gait*gait + pace*3.8 + breathing*(1-pace)*1.04;
  const hip: V = [-crouch*(adult ? 49 : 32), -pelvis+pelvis*.68*crouch+bob];
  const shoe = adult ? 1.28 : girl ? .93 : 1;
  const thigh = (adult ? 126 : 83) + (a.feet ? 5 : 0);
  const shin = (adult ? 121 : 79) + (a.feet ? 5 : 0);
  if (a.feet) {
    // The lower foot is still bearing weight as the leading foot lands.
    // Settle the hips before the two bone circles become tangent. A soft
    // maximum avoids a snap in the knee and the lamp above it.
    const reach = (thigh + shin) * .983;
    for (const [i, foot] of a.feet.entries()) {
      const dx = foot.ankle[0] - hip[0] - (i ? -15 : 15) * shoe;
      const limit = foot.ankle[1] + 7 - Math.sqrt(Math.max(0, reach*reach - dx*dx));
      hip[1] += .5 * (limit - hip[1] + Math.hypot(limit - hip[1], 8));
    }
  }
  const bend = (a.bend ?? 0) + .042*pace+.118*run+.42*crouch+.011*breathing;
  const neck = offset(hip,4,-chest-1.48*breathing,bend);
  const head = offset(neck,10+8*crouch,adult ? -70 : -56,bend*.68);
  const pitch = bend*.45 - .33*(a.look ?? 0) + .011*breathing + .024*Math.cos(phase)*pace;
  const lampScale = a.lampScale ?? 1;
  const tilt = carry==='handle'
    ? -.22*Math.cos(phase+.32)*pace+.025*Math.sin(t*2.53)
    : .049*pace*Math.cos(phase-.86) + .009*Math.sin(t*2.2);
  const local = (xy: readonly [number,number]): V => [(xy[0]-a.x)*face/s,(xy[1]-a.y)/s];
  const world = (xy: V): V => [a.x + xy[0]*s*face,a.y+xy[1]*s];
  const centre = add(hip,rot(10,-chest*.85,bend));
  const hanging = carry==='handle';
  const wick: V = a.wick ? local(a.wick) :
    [centre[0]+(hanging?87+40*lift+22*pace*gait:104+31*lift)+12*crouch+3.8*gait*pace,
     Math.min(-53*lampScale,centre[1]+(hanging ? 159-109*lift : 59-109*lift)
       + .9*breathing+5*gait*pace)];
  const onLamp = (x: number,y: number) => offset(wick,lampScale*x,lampScale*y,tilt);
  const base = onLamp(0,38);
  const handle = onLamp(0,-88);
  return {a,adult,girl,t,s,face,pace,run,phase,gait,breathing,crouch,bend,hip,head,neck,pitch,shoe,thigh,shin,
    chest,glow,warmth,wind,lift,mood,carry,wick,tilt,lampScale,base,handle,world,local,onLamp};
}

export type Rig = ReturnType<typeof locate>;

export function marks(r: Rig): ChildMarks {
  return {head:r.world(r.head),wick:r.world(r.wick),base:r.world(r.base),handle:r.world(r.handle)};
}

export function localGesture(r: Rig,g:Gesture):Gesture {
  return {...g,at:r.local(g.at),elbow:g.elbow&&r.local(g.elbow)};
}

function target(r: Rig, near: boolean): Gesture {
  const custom = near ? r.a.near : r.a.far;
  if (custom) return localGesture(r,custom);
  const phase = Math.cos(r.phase-.27)*(near ? 1 : -1);
  if (r.carry === 'both') {
    const at = r.onLamp(near?-24:23,near?38:36);
    return {at,kind:'support',angle:near?-.21:-.03};
  }
  if (r.carry === 'handle' && near) return {at:r.handle,kind:'loop',angle:.88+.07*r.tilt};
  const x = (near?-19:27) + phase*(56+19*r.run)*r.pace;
  const y = (r.adult?53:35)-Math.abs(phase)*24*r.pace - 42*r.run;
  const at = offset(r.hip,x,y,r.bend);
  return {at, kind:r.run>.4?'grasp':'rest',angle:1.18-phase*.43*r.pace};
}

export function drawBody(p: Pen, r: Rig): void {
  const a = r.a;
  p.begin(a.x,a.y,r.s,0,r.face);
  legs(p,r);
  if (a.hiddenArm!=='far') arm(p,r,false,target(r,false));
  if (a.back && r.carry!=='none') drawLamp(p,r);
  if (a.back && a.hiddenArm!=='near') arm(p,r,true,target(r,true));
  coat(p,r);
  p.begin(r.head[0],r.head[1],1,r.pitch,a.reverseHead?-1:1);
  portrait(p,r);
  p.end();
  scarf(p,r);
  if (!a.back) {
    if (r.carry!=='none') drawLamp(p,r);
    if (a.hiddenArm!=='near') arm(p,r,true,target(r,true));
  }
  p.end();
}

function drawLamp(p: Pen, r: Rig): void {
  p.begin(r.wick[0],r.wick[1],r.lampScale,r.tilt);
  lantern(p,r.t,r.glow,r.a.lid??0,r.girl);
  p.end();
}
