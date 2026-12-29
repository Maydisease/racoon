export {keeperCuff,keeperSleeve} from './oilskin';
export {keeperPose,keeperPortraitPose,keeperRelease} from './motion';
export type {KeeperPoint,KeeperPose,KeeperOptions,KeeperAction} from './motion';

import {Brush,Kit,kit} from '../../tram/art';
import {KeeperOptions,KeeperPose,Model,pose} from './motion';
import {backHair} from './tresses';
import {oilskin,scarf,trailing} from './oilskin';
import {portrait} from './portrait';
import {hood,reversePortrait} from './back';
import {leg,skirt,sleeve,hand} from './limbs';

function neck(b:Kit,m:Model) {
  const {fill,line}=b;
  const p=m.neck,q=m.skull;
  fill([p.x-42,p.y+43,p.x-32,p.y-6,q.x-36,q.y+27,q.x+37,q.y+39,p.x+33,p.y-13,
    p.x+49,p.y+42,p.x+13,p.y+59], '#df895f','#371f30',3.67);
  fill([p.x-26,p.y+29,q.x-28,q.y+39,q.x+27,q.y+54,p.x+23,p.y+11,p.x+4,p.y+34],
    '#ad5448');
  line([p.x+33,p.y+8,p.x+29,p.y-11,q.x+32,q.y+61],'#ffd090',2.71);
}

function draw(ctx:Brush,m:Model,options:KeeperOptions):KeeperPose {
  const b=kit(ctx);
  const local=()=>{
    ctx.save();ctx.translate(m.x,m.y);ctx.scale(m.size*m.facing,m.size);
  };
  local();
  if(!m.back){
    trailing(b,m);
    backHair(b,m);
  }
  leg(b,m.farLeg,false,m);
  leg(b,m.nearLeg,true,m);
  skirt(b,m);
  if(m.back)oilskin(b,m);
  sleeve(b,m.rear,false);
  hand(b,m.rear,false,false,m.back);
  // The far palm cradles the underside. Its thumb stays behind the
  // folded wing, avoiding a second fingertip coming through the paper.
  hand(b,m.rear,false,true);
  if(!m.back)oilskin(b,m);
  neck(b,m);
  if(m.back){
    sleeve(b,m.fore,true);
    trailing(b,m);
    hood(b,m);
    reversePortrait(b,m);
  }else{
    scarf(b,m);
    portrait(b,m);
    sleeve(b,m.fore,true);
  }
  hand(b,m.fore,true,false,m.back);
  if(options.held) {
    ctx.restore();ctx.save();
    options.held(ctx,m.marks.hand,m.marks.farHand);
    ctx.restore();local();
  }
  hand(b,m.fore,true,true);
  ctx.restore();
  return m.marks;
}

/** Full figure. The anchor is midway between the boots on the ground. */
export function keeper(ctx:Brush,t:number,x:number,y:number,height:number,options:KeeperOptions={}):KeeperPose {
  return draw(ctx,pose(t,x,y,height,options),options);
}

/** Close-up. The anchor is the centre of the nearer eye and height measures
 * from crown to chin. The caller can move the camera independently of gaze. */
export function keeperPortrait(ctx:Brush,t:number,x:number,y:number,headHeight:number,options:KeeperOptions={}):KeeperPose {
  return draw(ctx,pose(t,x,y,headHeight,options,true),options);
}
