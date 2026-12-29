import {aim,sight,track,travel} from '../../../scenery/lens';
import {pose} from '../../../scenery/direction';
import {Brush,ReelFrame,ease,glow,reach} from '../tram/art';
import {flock as gulls,gull,shadow} from '../tram/flight';
import {turbine} from '../tram/water';
import {seaShot} from '../direction';
import {animateRing} from '../ring';
import {unfurl} from '../sails';
import {wakeHull} from '../hangar';
import {paperPlane} from '../letter';
import {flock} from './flock';
import {port} from './port';
import {son} from './son';
import {keeper} from './keeper';
import {asters,coast,landing,lightStation,seeds,windfarm} from './coast';

/** First look from the path. The departing wing gets smaller while
 * the whole lighthouse passes in front of the horizon. */
export function updraft(c:Brush,f:ReelFrame) {
  const s=f.time,t=f.seconds;
  const p=travel(s,-1,6.2,.28),lift=ease(.82,5.69,s);
  const horizon=548+178*lift;
  const {path,sun}=coast(c,f,horizon,-211-206*p,2620);
  windfarm(c,f,horizon,839-433*p,.57);
  gulls(c,t,110+227*s,413-135*lift,.71,8,1,'dusk');
  flock(c,s,1250,471,1,'behind');
  const z=1.33+.76*p;
  const x=sight(f,1527-568*p,'right',f.panel?163:74);
  lightStation(c,f,x,horizon+16+160*lift,z,3);
  const feet=894+412*p;
  landing(f,feet,-294*p,1.29,4);
  if(p<.84) {
    const bx=268-923*p;
    shadow(c,bx,feet,453);
    son(c,t,bx,feet,453,{action:'watch',back:true,look:-.29,wind:.81});
    shadow(c,bx+148,feet+4,341);
    keeper(c,t,bx+148,feet+4,341,{action:'wave',back:true,progress:ease(.08,.87,s),
      facing:1,wind:.94,look:-.32,turn:.5});
    asters(c,t,-123-896*p,964+232*p,1032,1.23);
  }
  flock(c,s);
  const [dx,dy]=track(s,[[-.64,-79,509],[1.43,372,361],[2.79,747,175],[4.73,1236,278],[6.24,1818,107]]);
  const w=244-111*ease(-1.05,5.35,s);
  const bank=-.47-.47*Math.cos(2.29*s)-.27*Math.sin(s*1.33);
  paperPlane(c,dx,dy,w,-.19-.27*Math.cos(s*1.26-2.25),bank,.19+.28*Math.sin(2.47*s),true,1,true);
  glow(c,path,sun,258,'#ffb05c',.27);
  seeds(c,t,23,1);
}

/** The three parallax velocities are derived from the same ground
 * speed. The innermost rotor acts as an in-camera wipe. */
export function slalom(c:Brush,f:ReelFrame) {
  const s=f.time,t=f.seconds,u=(s-10.5)/5.36;
  const p=travel(u,-.31,1.32,.19)*1.32-.16;
  const horizon=613+98*Math.cos(5.32*u-.17);
  const {path,sun}=coast(c,f,horizon,-123-416*p,2880);
  for(let i=0;i<10;i++){
    const z=.171+.052*Math.cos(i*2.41);
    turbine(c,t,63+198*i-z*1491*p,horizon+104*z,z,i*3.57,'dusk');
  }
  flock(c,s,1250,471,1,'behind');
  for(let i=0;i<4;i++){
    const z=.71+.21*Math.sin(i*3.96);
    turbine(c,t,191+876*i-z*2228*p,horizon+z*155,z,i+1.17,'dusk');
  }
  // It sees the drawing, dips under the paper's keel and climbs
  // into the clear on the other side of the rotor.
  const dip=reach(u,.14,.38,.57,.79);
  const dive=reach(u,.14,.224,.293,.38)-reach(u,.57,.642,.712,.79);
  gull(c,1272-866*u,329+158*Math.sin(u*3.57)+74*dip,2.81,t,1.22,-1,
    .256*Math.cos(u*3.57)+.17*dive,{dusk:true,glance:-.29*reach(u,.258,.38,.507,.69)});
  const [x,y]=track(u,[[-.16,-169,423],[.27,464,231],[.54,747,423],[.76,1041,368],[1.14,1396,197]]);
  flock(c,s);
  const y0=y-(f.panel?182*reach(u,.16,.34,.66,.82):0);
  const bank=-.86*Math.sin(8.51*u+.62)-.13;
  const w=136+151*reach(u,.07,.32,.51,.74)-98*ease(.71,1.17,u);
  paperPlane(c,x,y0,w,-.11-.35*Math.cos(7.41*u-.51),bank,.43*Math.cos(6.8*u),true,1,true);
  const glare=reach(u,.59,.71,.75,.81);
  glow(c,path,sun,283,'#ffbc56',.26+.36*glare);
  glow(c,path,sun,649,'#ffdb76',.32*glare,.052);
  turbine(c,t,1367-p*3930,horizon+497,1.78,3.28,'dusk');
  turbine(c,t,5358-p*4098,horizon+571,2.14,1.16,'dusk');
}

/** The courier plane crosses the landing gallery, going out of view
 * between the two revolving leaves. The next wing travels the other way. */
function dock(c:Brush,s:number) {
  if(s>20.62)return;
  const [x,y]=track(s,[[14.73,-419,171],[16.34,576,304],[17.42,905,557],[18.52,1133,510],
    [19.88,1211,471],[20.43,1250,471],[20.89,1266,467]]);
  const w=103-77*ease(15.73,19.94,s)-14*ease(19.94,20.57,s);
  const bank=-.77+.15*Math.sin(4*s)+1.53*reach(s,16.47,17.6,18,19.12);
  const slope=.74*reach(s,15.64,16.97,17.05,17.39)-.42*reach(s,17.37,18.45,18.56,19.94);
  c.save();c.globalAlpha*=1-ease(20.36,20.58,s);
  // Preserve the drawing even when the local paper is very small.
  c.translate(x,y);c.scale(w/155,w/155);
  paperPlane(c,0,0,155,slope,bank,.26*Math.cos(3.11*s),true,1,true);
  c.restore();
}

/** Keep both the door and the letter on the same projection even while
 * the camera cuts inside the hull. Move the port clear of the lock panel. */
export function arrival(c:Brush,f:ReelFrame) {
  const s=f.time,t=f.seconds;
  const beat=5.57+1.49*(s-20.43);
  const close=s>=19.84&&s<24.51;
  const charge=ease(15.61,19.97,s);
  const lift=ease(23.14,28.94,s);
  const p=travel(s,19.8,24.81,.23);
  const z=close?8.77+4.83*p-3.87*ease(22.33,24.87,s):1.49+1.51*charge-1.74*lift;
  const focus=close?1006-238*p:1259-302*charge+219*lift;
  const cx=sight(f,focus,'right',f.panel?219:64);
  const cy=close?545-76*p:566+81*charge-188*lift;
  const roll=close?.114+.07*p:-.043+.092*charge-.109*lift;
  const distant=pose(1250,471,cx-1250,cy-471,z,roll);
  const shot={...seaShot(Math.max(0,beat),0),seconds:t,distant};
  const h=721+114*charge-159*lift;
  if(!close) {
    coast(c,f,h,-484+91*charge-142*lift,2970);
    windfarm(c,f,h,262-438*charge+257*lift,.61);
    gulls(c,t,-220+(s-16)*104,433-59*lift,.86,13,1,'dusk');
  } else {
    // A tiny sliver of sunset can show at the lower left of a wide crop.
    coast(c,f,898,-531,3100,false);
  }
  c.save();aim(c,1250,471,cx,cy,z,roll);
  f.blit(5);
  flock(c,s,1250,471,1,'behind');
  f.blit(6);
  animateRing(c,shot);
  wakeHull(c,shot,false);
  port(c,f,s,7);
  c.restore();
  unfurl(c,shot);
  c.save();aim(c,1250,471,cx,cy,z,roll);
  flock(c,s);
  dock(c,s);
  c.restore();
  const shine=reach(s,22.73,23.1,23.32,23.76);
  glow(c,cx,cy,1281,'#ffc657',.39*shine,.13);
}
