import {ease,reach} from '../../../scenery/direction';
import {blink,track} from '../../../scenery/lens';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom} from '../fire';
import {lerp,offset,Pen,V} from '../hearth/brush';
import {drawBody,locate} from '../hearth/figure';
import {fingers} from '../hearth/stage';
import {beacon} from './ferry';
import {framing} from './support';
import {votive} from './offerings';
import {wake} from './fabric';

/** Close to the eaves of the bakery, the first boat rests on two palms.
 * The support points remain fixed to the paper folds until the lift. */
export function family(p:Pen,f:ReelFrame):void{
  const c=p.ctx,t=f.time;
  const move=ease(10.31,15.71,t);
  const [px,z]=framing(f,'right',1253+46*move,1.21-.29*move,181,222);
  const py=811+53*move-103*Math.max(0,1.03-z);
  const lamp=track(t,[[10.42,-67,-158],[11.75,-77,-191],[12.64,-104,-248],[13.25,-131,-338],
    [13.91,-184,-491],[14.56,-374,-652],[15.81,-965,-781]]);
  const lift=ease(12.57,13.16,t);
  const free=ease(12.75,15.82,t);
  const s=1.05-.44*free;
  const angle=.037*Math.cos(t*3.11)+.148*Math.sin(4.17*t)*lift;
  const hands=track(t,[[12.49,-105,-254],[13.16,-109,-251],[13.85,-89,-217],
    [14.69,-72,-167],[15.71,-64,-173]]);
  const hand=(q:number):V=>lerp(offset(lamp,q*26*s,16*s,angle),
      offset(hands,q*13,11+q*6),lift);
  const wave=Math.sin(t*6.11)*reach(t,13.46,14.04,15.49,15.95);
  const hello=offset(hand(1),7*wave,-53*lift-17*wave);
  const girl=locate({role:'girl',t:f.seconds,x:17,y:0,face:-1,height:328,smile:.86,
    look:.97*ease(11.57,14.61,t)-.56*(1-lift),blink:blink(t,11.01,12.56,14.57),
    mouth:.16+.39*lift,wind:.42,warmth:.84,bend:.14-.11*lift,carry:'none',
    far:{kind:lift>.43?'open':'support',at:hand(-1),angle:-.09-.57*lift},
    near:{kind:lift>.43?'open':'support',at:hello,angle:-.04-lift*(.86+.27*wave)}});
  const mother=locate({role:'mother',t:f.seconds,x:185,y:0,face:-1,height:491,smile:.82,
    look:.21*ease(12.81,14.33,t)-.74*(1-lift),blink:blink(t,11.87,14.65),
    warmth:.91,bend:.116-.084*lift,carry:'both',glow:.99,raise:.62+.21*move,wind:.39});
  p.begin(px,py,z);
  f.blit(6);
  beacon(p,t,-81,-510,.93,.94);
  beacon(p,t-.34,264,-392,1.24,.74);
  beacon(p,t+.21,-238,-133,.91,.96);
  p.pool(34,2,242,23,'#140a14f6','#140a1300');
  drawBody(p,mother);
  drawBody(p,girl);
  const colour=.63+.24*Math.cos(t*7.63);
  bloom(c,lamp[0],lamp[1]-15,144,colour);
  p.begin(...lamp,s,angle,-1);
  votive(c,t,0,false);
  p.end();
  if(lift<.61)fingers(p,girl.a,girl.a.near!,.9);
  if(lift>0)wake(c,t,21,...lamp,144*lift,186*lift,1);
  p.end();
}
