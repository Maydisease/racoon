export {sonCatch,sonPose,sonRelease} from './motion';
export type {SonAction,SonOptions,SonPoint,SonPose} from './motion';
export {sonCap} from './cap';

import {Brush,kit} from '../../tram/art';
import {sonCap} from './cap';
import {head} from './head';
import {SonOptions,SonPose,capWidth,pose} from './motion';
import {capHand,fingers,leg,sleeve} from './limbs';
import {uniform} from './uniform';

/** Full figure, anchored on the ground midway between the shoes. The two
 * thumb layers close over a prop painted in the caller's coordinate system. */
export function son(ctx:Brush,t:number,x:number,y:number,h:number,options:SonOptions={}):SonPose {
  const m=pose(t,x,y,h,options),b=kit(ctx);
  const local=()=>{
    ctx.save();ctx.translate(x,y);ctx.scale(m.scale*m.facing,m.scale);
  };
  local();
  leg(b,m,false);
  leg(b,m,true);
  sleeve(b,m.rear,false);
  fingers(b,m.rear,false,false,m.back);
  // In the exchange his far hand supports the underside of the wing.
  // Keep it behind the other child's fingers as their reach overlaps.
  const supporting=options.held&&options.action!=='offer'&&m.rear.palm.x>m.hip.x+118;
  if(!supporting)fingers(b,m.rear,false,true,m.back);
  uniform(b,m);
  head(b,m);
  if(m.holdingCap)capHand(b,m.fore,m.press,false);
  if(m.cap!==undefined)sonCap(ctx,m.hat.x,m.hat.y,capWidth,m.tilt,1,m.back);
  sleeve(b,m.fore,true);
  if(!m.holdingCap)fingers(b,m.fore,true,false,m.back);
  if(options.held) {
    ctx.restore();ctx.save();
    options.held(ctx,m.marks.hand,m.marks.farHand);
    ctx.restore();local();
    if(supporting)fingers(b,m.rear,false,true,m.back);
  }
  if(m.holdingCap)capHand(b,m.fore,m.press,true);
  else fingers(b,m.fore,true,true,m.back);
  ctx.restore();
  return m.marks;
}
