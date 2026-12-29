import {sight,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,fract,glow,randomStream,reach,tau} from '../tram/art';
import {flock as seabirds,shadow} from '../tram/flight';
import {paperPlane} from '../letter';
import {son} from './son';
import {keeper} from './keeper';
import {asters,coast,landing,lightStation,seeds} from './coast';
import {flock} from './flock';
import {river} from './bell';
import {groundBag} from './delivery';

const random=randomStream(71287);
const squadrons=Array.from({length:83},(_,i)=>({
  phase:random(),angle:random()*tau,height:random()+random()-1,
  velocity:.84+random()*.31,weight:random(),tape:i%3!==0,paint:i%2===0,
}));

/** A bank of replies resolves into two ranks around the beam.
 * They are heading inland, away from the sea and above the children. */
function sails(c:Brush,t:number,u:number) {
  for(const v of squadrons) {
    const q=fract(v.phase+t*v.velocity*.136);
    const x=106+1824*q;
    const a=v.angle+4.71*q;
    const y=409+71*u-438*q+111*v.height+81*Math.cos(q*4.16+1.34)+19*Math.sin(a);
    if(x>1720)continue;
    const w=(17+v.weight*34)*(.94+q*.3);
    const tilt=-.23-.18*Math.sin(q*4.16+1.34);
    const r=-.56+.43*Math.cos(1.63*t+v.angle+q);
    c.save();c.globalAlpha*=ease(.08,.27,q)*(1-ease(4.94,6.39,t));
    c.translate(x,y);c.scale(w/39,w/39);
    paperPlane(c,0,0,39,tilt,r,.33*Math.sin(a),v.tape,v.paint?1:0);
    c.restore();
  }
}

/** The wind moves back across the headland. An early wing crosses
 * close to his hand, then the children are alone with the signal. */
export function homeWind(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,-.21,6.71,.21);
  const h=686-53*u;
  const {path,sun}=coast(c,f,h,-503-71*u,2986,false);
  const clear=1-ease(3.37,6.21,s);
  river(c,t,53,449,2013,313,351,1,clear*.72,481);
  flock(c,f.time,1250,471,1,'behind');
  const x=sight(f,1478-136*u,'right',f.panel?146:117);
  lightStation(c,f,x,h+74,1.68-.22*u,3);
  seabirds(c,t,149+139*s,438-43*u,.65,7,1,'dusk');
  sails(c,s,u);
  const room=f.panel?f.panel.left-f.view[0]:0;
  const tall=(706-202*u)*(f.panel?Math.min(1,room/509):1);
  const feet=927-94*u;
  const bx=f.panel?f.view[0]+room*(.702-.048*u):sight(f,438-43*u,'left',169);
  const gx=bx-(f.panel?.336:.391)*tall;
  landing(f,feet,23-84*u,1.276-.156*u,4);
  const wind=.74+.37*reach(s,.26,1.59,3.22,5.18);
  const girl=reach(s,.98,2.33,3.59,5.78);
  const boy=reach(s,.15,1.45,3.13,4.92);
  const turn=ease(4.33,5.93,s);
  shadow(c,gx,feet-21,tall*.79);
  shadow(c,bx,feet,tall);
  keeper(c,t,gx,feet-21,tall*.758,{action:'wave',back:true,facing:1,progress:girl,
    look:-.28+.17*turn,wind,turn:.69-.27*turn});
  son(c,t,bx,feet,tall,{action:'wave',back:true,facing:1,progress:boy,look:-.32+.28*turn,wind});
  groundBag(c,bx+.171*tall,feet+5,tall,0);
  const gust=reach(s,.63,1.22,2.33,3.61);
  glow(c,path,sun,288,'#ffc445',.27+.16*gust);
  glow(c,path,sun,344,'#ffe288',.31*gust,.12);
  asters(c,t,-92-148*u,994-37*u,848,1.16,74381);
  asters(c,t,731-83*u,1095-63*u,974,1.38,915);
  seeds(c,t,27,1);
  flock(c,f.time);
}
