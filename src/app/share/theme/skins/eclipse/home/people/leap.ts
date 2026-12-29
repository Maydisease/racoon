import {ease} from '../../../../scenery/direction';
import {mix,Pen,V} from '../../hearth/brush';
import {boot,legs} from '../../hearth/costume';
import type {Action} from './contact';

/** Each ankle has its own arc relative to the shared centre of mass. The
 * rear heel releases last. The front heel gets to the pier first and
 * stays planted while the knee absorbs the impact. */
export function crossing(p:Pen,a:Action):void {
  const {g:{e,r,t},b:{rig,y}}=a;
  if(t<=2.12||t>=4.48) {
    legs(p,rig);
    return;
  }

  // The rest of the performance has a deep crouch with one knee down.
  // Here we want a shortened stance, with the knees still in the air.
  const child={...rig,crouch:0};
  const distance=(at:number)=>440*.32*.913*10.55*(ease(0,9,t)-ease(0,9,at));
  const landing=Math.max(0,y);
  const toe=e(2.53,2.695);
  const kick=e(2.675,3.13);
  const follow=e(3.32,4.035);
  const through=e(4,4.4);
  const planted=-5-distance(2.24)+8*toe;
  const rear:V=[mix(planted,-91,kick)+23*follow+99*through,
    -23-9.5*toe-64*kick+34*follow+14*through-landing];
  boot(p,child,false,{ankle:rear,angle:.37*toe+.71*kick-.43*follow-.39*through,
    blend:r(2.12,2.4,4,4.39)});

  const fold=e(2.55,3.155);
  const reach=e(3.33,3.883);
  const settle=e(3.85,4.01);
  const stride=e(2.25,2.645);
  const leading:V=[mix(2+54*stride-35*fold,62+4*(1-reach),reach),
    -54-26*fold+54*reach+3*settle-landing];
  leading[0]=mix(leading[0],54-distance(3.92),e(3.79,3.925));
  boot(p,child,true,{ankle:leading,angle:.28-.13*stride+.29*fold-.565*reach+.125*settle,
    blend:r(2.22,2.58,4.285,4.48)});
}
