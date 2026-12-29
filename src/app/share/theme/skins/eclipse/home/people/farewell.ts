import {lerp,mix,offset,V} from '../../hearth/brush';
import type {Gesture} from '../../hearth/hands';
import type {Grip} from './contact';
import type {Base,Small} from './performance';

/** The little hand finds the larger one before the first step up. Keep a
 * single point of contact on both sides of the cut to the rear camera. */
export function farewell(g:Base,b:Small) {
  const {t,r,e,breath,rise}=g;
  const help=e(64.41,65.87), link=e(64.67,66.03);
  const close=e(65.61,66.16);
  const hold:V=[164-14*rise+3.82*Math.sin(t*2.28)*rise,
    -242-114*rise-3*breath-18*r(65.89,66.68,67.11,68.14)+7*Math.sin(t*1.65)*rise];
  const guard=offset(hold,-11,5-2*close);
  const child=offset(hold,9,-10+5*close);
  // The ferry moves away. A small hesitation before each answer keeps
  // the child's quicker movement distinct from the older traveller's.
  const little=r(72.36,74.12,87.73,90.59);
  const big=r(74.29,76.51,87.37,89.84);
  const quick=5.51*t+.38*Math.sin(t*2.17);
  const slow=3.66*t+.27*Math.sin(t*1.48);
  const littlePulse=Math.sin(quick)*little*(1-.68*r(79.88,80.51,81.05,81.57));
  const bigPulse=Math.sin(slow)*big*(1-.57*r(81.36,82.03,82.72,83.81));
  const farRest=offset(g.hip,g.a.back?-137:116,-1.8*breath-18);
  const wave=lerp(farRest,[-192+42*bigPulse,-710+8*Math.cos(slow*2)+4*breath],big);
  wave[0]-=88*Math.sin(Math.PI*big);
  const guardWave:Grip={at:wave,angle:1.99+2.82*big+.42*bigPulse,bend:-.83};
  const near=offset(b.rig.world(b.rig.hip),46,29);
  const smallWave=lerp(near,[b.x+133+21*littlePulse,-388+6*Math.cos(2*quick)+5*b.rig.breathing],little);
  smallWave[0]+=48*Math.sin(Math.PI*little);
  const childWave:Gesture={at:smallWave,kind:little>.23?'open':'rest',
    angle:1.86+2.91*little-.61*littlePulse,bend:-.85};
  return {hold,guard,child,help,link,close,guardWave,childWave,big,little};
}

export function separate(g:Base,b:Small,covered:V,near:Grip,far:Grip) {
  const last=farewell(g,b);
  const {release,e,r}=g;
  // A last reassuring squeeze, then the left hand turns the bread gently
  // onto its fresh face on the stone instead of dropping it from the waist.
  const down=e(62.15,64.06);
  const front=offset(g.hip,128,-48);
  const free=lerp(near.at,front,down);
  free[0]-=18*Math.sin(down*Math.PI);
  const hold:Grip={at:lerp(free,last.guard,last.help),
    angle:mix(mix(near.angle,.96,down),.17+.35*last.close+.24*g.rise,last.help),bend:near.bend};
  const handOff=e(64.76,65.99);
  const keep=lerp(far.at,offset(covered,-13,-17),e(63.08,64.37));
  const rest=offset(g.hip,99-36*g.rise,-8-43*g.rise);
  const settle:Grip={
    at:lerp(keep,rest,handOff),
    angle:mix(far.angle,.92+.54*handOff,e(63.02,64.77)),
  };
  settle.at[0]+=25*r(64.86,65.24,65.33,65.98);
  return {near:hold,far:g.a.back?last.guardWave:settle,last,release};
}
