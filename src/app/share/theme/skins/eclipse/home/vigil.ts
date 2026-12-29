import type {Reel,ReelFrame} from '../../../scenery/reel';
import {ease,reach} from '../../../scenery/direction';
import {sight,track,travel} from '../../../scenery/lens';
import {Pen,lerp,mix,V} from '../hearth/brush';
import {actor} from '../hearth/stage';
import {bloom} from '../fire';
import {ferryFront,ferryRear} from '../airway/ferry';
import {wake} from '../airway/fabric';
import {machinery} from '../airway/parts';
import {cloudSea,passage} from '../airway/banks';
import {raven} from '../descent/raven';
import {landLayers} from './land';
import {across,birds,Camera,close,depict,drift,expose,Focus,lens,position,skyView,valley} from './stage';

function far(p:Pen,f:ReelFrame,t:number) {
  const u=travel(t,-42.57,-35.96,.24);
  const cam=lens(f,[325,-93],[1266-161*u,497+137*u],.478+.64*u,.028-.057*u,
    skyView(t,341+112*u,254-57*u,74+23*u,218-361*u,165-113*u,1.03+.22*u), 'right',213);
  valley(p.ctx,f,cam.sky);
  birds(p,f,-178,417,.82,t+42.37,1,26);
  expose(p,f,cam,position(t));
  // The tail of the cloud crosses in front of the ledge, revealing
  // that the keeper on the platform has been alone all this time.
  p.ctx.save();
  p.ctx.globalAlpha=.89*(1-ease(-41.63,-37.14,t));
  f.blit(2,982-u*2932,19+433*u,2271,962);
  p.ctx.restore();
  drift(p.ctx,f,.82);
  passage(p.ctx,f,landLayers.length+1);
}

const wait:Focus=(t,f,m)=>{
  if(t< -31.82){
    const u=travel(t,-36.51,-31.68);
    const mark=lerp(m.eye,m.wick,.54+.13*u);
    return lens(f,mark,[1039+87*u,483-61*u],4.52+2.14*u,-.046+.077*u,
      skyView(t,297+86*u,261-44*u,111,-104-135*u,118-177*u,1.09+.25*u),'right',108);
  }
  if(t< -26.49) {
    const u=travel(t,-32.13,-26.33,.23);
    const strike=reach(t,-29.29,-28.95,-28.92,-28.27)+reach(t,-27.21,-26.94,-26.91,-26.3);
    return lens(f,[268+3.7*u,-107+3*u],[612+96*u,477-37*u],10.92+4.36*u+.28*strike,.042-.102*u,
      skyView(t,-53-312*u,78-231*u,119,-194+119*u,29+52*u,1.19-.07*u),'left',53);
  }
  if(t< -22.09) {
    const u=travel(t,-26.64,-21.82);
    return lens(f,lerp(m.eye,[306,-158],.68),[1111-166*u,412-31*u],15.85-4.51*u,.056-.048*u,
      skyView(t,-261+74*u,213-127*u,94,-111+207*u,137-55*u,1.26+.17*u),'right',45);
  }
  if(t< -16.91) {
    const u=travel(t,-22.38,-16.68);
    return lens(f,[f.panel?237-6*u:293,f.panel?-121:-111],[1286-59*u,f.panel?495+45*u:434+39*u],f.panel?1.73+.28*u:2.82+.42*u,-.029+.047*u,
      skyView(t,488-169*u,248-41*u,88,-202+97*u,113+11*u,1.11+.098*u),'right',136);
  }
  if(t< -12.38) {
    const u=travel(t,-17.14,-12.26,.21);
    return lens(f,[150,-16],[434+101*u,616-53*u],9.31+2.24*u,.021-.048*u,
      skyView(t,966+114*u,-233-49*u,91,54-219*u,87-206*u,1.33+.26*u),'left',79);
  }
  if(t>=-10.86) {
    const q=travel(t,-11.14,-8.42,.22);
    const mark:V=[m.eye[0]-.51,m.eye[1]];
    return lens(f,mark,[986-148*q,472+39*q],48.31+24.23*q,.021-.068*q,
      skyView(t,-391,184,78,189,93,1.36),'right',10);
  }
  const u=travel(t,-12.54,-10.62);
  return lens(f,[302,-148-18*u],[1186-151*u,511-73*u],8.32+7.14*u,.028-.037*u,
    skyView(t,-81-149*u,128-143*u,97,103-189*u,75-91*u,1.19+.24*u),'right',71);
};

/** A matching red thread in the close-up of the bird and on the child in
 * the reverse shot carries recognition across the width of the valley. */
function flyBy(p:Pen,f:ReelFrame,t:number) {
  const u=travel(t,-8.94,-3.61,.26),c=p.ctx;
  const sun:V=[1079+126*u,231-55*u];
  const sky=skyView(t,...sun,106+28*u,314-302*u,11+164*u,1.26-.207*u);
  valley(c,f,sky);
  across(p,f,sun,.663+.33*u,19+u*4.68,.88,-61+123*u);
  birds(p,f,1416,351,1.03,t+8.69,-1,27);
  const path=track(t,[[-9.14,-316,576],[-7.98,319,605],[-6.34,409,518],[-4.17,451,631],[-3.58,632,617]]);
  const x=f.panel?mix(path[0],sight(f,path[0],'left',216),ease(-8.63,-7.98,t)):path[0];
  const z=.791+1.89*u,bank=-.123+.171*u+.064*Math.sin(2.58*t);
  const y=path[1]+21*Math.sin(2.01*t);
  wake(c,f.seconds,55,x-118*z,y-16*z,-388*z,112*z,1.31*z);
  p.begin(x,y,z,bank);
  ferryRear(c,f.seconds);
  actor(p,{role:'child',x:11+26*u,y:0,t:f.seconds,height:88,torn:1,face:1,
    carry:'both',glow:1,raise:.42+.5*ease(-7.3,-5.18,t),wind:1,look:.59+.33*u,
    mouth:.31+.43*reach(t,-6.37,-5.99,-5.62,-5.18),smile:.84+.16*u,blink:reach(t,-7.1,-7,-6.97,-6.9),
    warmth:.96});
  ferryFront(c,f.seconds);
  p.end();
  const [bx,by]=track(t,[[-9.3,1213,753],[-7.71,981,303],[-6.4,1136,537],[-5.32,1264,367],[-3.42,1917,209]]);
  raven(p,{x:bx,y:by,t:f.seconds,face:1,scale:.61+.61*u,tag:1,phase:t*9.3,beat:.77,lift:1,
    call:reach(t,-6.61,-6.38,-6.16,-5.92),angle:.26*Math.cos(t*2.44)});
  bloom(c,x+89*z,y-63*z,173,.22);
  drift(c,f,.93);
}

export function dock(f:ReelFrame,t:number):Camera {
  const u=travel(t,-4.27,2.15);
  const z=f.panel?Math.min(2.58,(sight(f,1333,'right',110)-sight(f,281,'left',114))/425):1.47+.69*u;
  const subject:V=[f.panel?-39+139*u:-35+99*u,-66-11*u];
  const px=f.panel?793:709+65*u;
  return {mark:subject,paper:[px,514+43*u],z,roll:-.043+.063*u,
    sky:skyView(t,361+207*u,179+45*u,89,206-217*u,16+117*u,1.05+.16*u)};
}

export const vigil:Reel={
  layers:[...landLayers,machinery,cloudSea],
  draw(c,f) {
    const t=f.time-42;
    if(t< -36.21)far(new Pen(c),f,t);
    else if(t< -8.62)close(c,f,wait,t);
    else if(t< -3.85)flyBy(new Pen(c),f,t);
    else depict(c,f,dock(f,t),position(t));
  },
};
