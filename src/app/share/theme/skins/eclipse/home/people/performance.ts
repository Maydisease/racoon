import {ease,reach,unit} from '../../../../scenery/direction';
import {mix,offset,Sign,V} from '../../hearth/brush';
import {blink} from '../../hearth/stage';
import {locate,Person} from '../../hearth/figure';

/** The origin is the patch of ground between the sentinel's planted boots.
 * One painted metre is about 400 units. Both the camera and the actors
 * sample the same performance, including during an out-of-order seek. */
export interface HomePose {
  /** Seconds from the start of the return. Vigil runs from -42 through 0. */
  t:number;
  x:number;
  y:number;
  height:number;
  face?:Sign;
  /** Optional approach on the actual cliff. Resolves to the shared mark by 9s. */
  childX?:number;
  childY?:number;
  wind?:number;
  warmth?:number;
  solo?:boolean;
  /** Reverse cut to both figures standing at the edge of the cliff. */
  back?:boolean;
}

export interface HomeMarks {
  head:V;
  eye:V;
  wick:V;
  childHead:V;
  childWick:V;
  /** Flame at the end of the child's pine splint. */
  tip:V;
  /** The half that travels into the older hand. */
  bread:V;
  /** Contact at the edge of the mask, then at the red hood. */
  touch:V;
  /** Midpoint of the linked hands, and the palm bidding the ferry farewell. */
  hold:V;
  wave:V;
  /** Point where a flint strikes the steel lip of the lantern. */
  spark:V;
  /** Heat of the returned flame, independent of the unsuccessful sparks. */
  heat:number;
}

export function base(a:HomePose) {
  const t=a.t;
  const e=(lo:number,hi:number)=>ease(lo,hi,t);
  const r=(a:number,b:number,c:number,d:number)=>reach(t,a,b,c,d);
  const strike=(at:number)=>r(at-.56,at-.23,at-.148,at+.013)-.48*r(at-.1,at+.014,at+.16,at+.47);
  const flash=(at:number)=>r(at-.012,at+.041,at+.074,at+.46);
  const flint=strike(-28.96)+strike(-26.98);
  const spark=flash(-28.96)+flash(-26.98);
  const release=e(61.92,64.21);
  const setBread=e(63.1,64.64);
  const reachDown=r(62.95,64.48,64.81,66.15);
  const rise=e(65.17,68.85);
  const dawn=r(55.71,59.28,61.27,63.01)+e(67.01,69.44);
  const stride=r(.59,2.22,67.13,69.18), kneel=e(1.11,5.05)*(1-rise);
  const bow=r(-32.56,-29.74,-24.72,-20.46);
  const horizon=r(-22.18,-18.4,-12.67,-8.85);
  const find=r(-12.4,-10.28,-4.72,-.5);
  const grief=r(-26.65,-25.1,-24.39,-21.01);
  const flame=e(19.24,19.98);
  const hope=r(18.74,20.19,21.6,23.35);
  const bread=r(27.21,29.3,35.32,38.46);
  const embrace=e(41.4,44.64)*(1-release);
  const guardLowers=r(22.17,24.92,25.16,27.52);
  const brace=r(13.08,15.11,19.21,22.28);
  const remove=e(32.95,34.53);
  const wind=unit(a.wind??(.69+.09*Math.cos(t*1.47)-.21*embrace));
  const breath=Math.sin(t*2.16+.37)+.19*Math.sin(t*3.57);
  const warming=unit(a.warmth??(.12+.14*find+.26*e(2.6,9)+.36*flame));
  const live=unit(warming+.21*flame+.28*spark+.17*hope+.08*e(33,52));
  const light=unit(live+.013*Math.sin(t*14.4)*flame);
  const scale=a.height/740;
  const sign=a.face??1;
  const world=(v:V):V=>[a.x+v[0]*scale*sign,a.y+v[1]*scale];
  // Knees yield to the failed attempt, straighten, then take the weight
  // of the first step forwards. The heel rises as the knee nears the rock.
  const hip:V=[-17*bow+12*stride-43*kneel-18*guardLowers+8*embrace-21*reachDown,
    -351+58*bow+183*kneel+4*r(4.28,5.13,5.24,6.36)+9*guardLowers];
  const lean=.03+.22*bow+.11*grief-.07*horizon+.087*find+.14*r(.1,2.78,3.1,4.73)
    +.204*kneel+.051*brace+.24*guardLowers-.092*hope+.071*bread
    +.167*r(37.81,40.68,41.24,43.92)-.105*embrace+.014*breath
    +.508*reachDown-.061*dawn+.061*r(65.81,66.61,67.08,68.02);
  const spine=(x:number,y:number)=>offset(hip,x,y-2.4*breath,lean);
  const shoulder=spine(a.back?62:-18+18*rise,-207+8*rise), farShoulder=spine(a.back?-57:39,-205);
  const head=spine(13+5*bow+9*brace+7*bread,-310+7*grief+4*brace-3*hope+6*embrace-7*dawn);
  const nod=r(35.27,35.88,36.08,36.96);
  const pitch=.12+.324*bow+.17*grief-.24*horizon-.159*find-.13*r(-7.08,-4.3,-2,2.47)
    +.12*kneel+.223*r(9.08,12.06,19.48,21.91)-.14*hope+.25*guardLowers
    +.15*bread-.16*r(32.47,34.54,35.83,37.62)+.139*nod+.204*embrace
    +.012*breath+.022*flint+.046*r(46.8,47.7,47.84,49.18)
    +.46*reachDown-.513*dawn+.14*rise+.123*r(65.83,66.21,66.75,67.69);
  const face=(x:number,y:number)=>offset(head,x,y,pitch);
  const eye=face(12,-1);
  const concern=unit(.47+.29*bow+.26*grief-.25*find+.36*hope+.29*bread-.32*embrace-.15*release);
  const awaken=r(-12.31,-11.62,-10.71,-7.32)+.74*r(-5.81,-4.57,-.42,2.63)
    +r(19.38,20.38,21.35,23.5)+.56*r(30.85,31.79,32.67,34.54)+.24*dawn;
  const smile=unit(.17*find+.24*r(7.39,9.14,11.32,14.5)+.35*flame+.41*remove+.14*embrace
    -.21*bread+.16*r(36.92,38.06,39.72,41.67));
  const gazeX=.31+.18*horizon-.46*bow+.29*find-.29*brace+.19*r(20.13,21.08,22.07,23.63)
    -.38*bread+.39*r(32.02,32.53,34.39,35.42)-.38*embrace+.44*dawn;
  const gazeY=.24+.48*bow+.21*grief-.62*horizon-.38*find+.31*brace
    -.34*r(20.47,20.94,21.8,23.07)+.31*guardLowers+.34*bread-.43*r(31.9,32.46,34,35.68)+.23*embrace-.94*dawn+.45*reachDown;
  const close=Math.max(blink(t,-39.56,-34.72,-31.55,-28.9,-26.92,-20.93,-17.13,-11.26,-8.22,-.14,
    2.79,6.65,8.31,11.92,14.08,18.13,21.62,23.93,26.38,30.35,32.16,34.89,39.84,48.92,58.49,61.91,63.94,66.19,68.28,75.65,80.71,87.28),
    r(-25.68,-25.31,-24.59,-23.91),r(35.32,35.52,36.27,36.65),
    r(43.61,44.23,47.28,48.1),r(51.26,52.28,55.2,56.36));
  const tear=e(19.5,21.37)*.25+.14*e(28.5,32)+.61*e(34.89,36.57);
  const swallow=r(34.38,35.08,35.3,36.17);
  return {a,t,e,r,scale,sign,world,stride,kneel,bow,horizon,find,grief,flint,spark,flame,hope,bread,embrace,
    guardLowers,brace,remove,wind,breath,warming,light,hip,lean,spine,shoulder,farShoulder,
    release,setBread,reachDown,rise,dawn,
    head,pitch,face,eye,concern,awaken,smile,gazeX,gazeY,close,tear,swallow};
}
export type Base=ReturnType<typeof base>;

export function small(g:Base) {
  const {a,scale,sign,t,e,r,embrace,wind,light}=g;
  const travel=e(0,9), arrive=e(6,9);
  const defaultX=1470-1160*travel;
  const meet=e(38.88,41.21)*(1-g.release);
  const approach=a.childX===undefined ? defaultX : mix((a.childX-a.x)*sign/scale,310,arrive);
  const x=approach-52*meet-81*embrace+44*g.reachDown-14*e(65.1,67.9);
  const y=a.childY===undefined ? 0 : (a.childY-a.y)*(1-arrive)/scale;
  const moving=r(-.06,1.8,6.98,9.05);
  // The camera supplies the ballistic path. Drop the hips only for the
  // push-off and for the low point after landing, then resume the run.
  const load=r(2.19,2.47,2.5,2.7);
  const impact=r(3.9,4.07,4.1,4.46);
  const flight=r(2.675,3.08,3.58,3.92);
  const brace=.211*load+.241*impact;
  const glide=r(2.56,3.1,3.8,4.33);
  const feet=1.55*Math.max(0,travel-ease(0,9,2.68))*(1-e(6.14,8.96));
  const step=9*travel+.12+feet+.52*meet+.95*embrace-.34*g.reachDown;
  const pace=.73*moving+.41*r(38.74,39.58,40.29,41.35)+.53*r(41.19,42.11,43.74,44.67)+.66*r(61.91,62.69,63.41,64.23)
    +.39*r(64.88,65.23,65.78,66.34);
  const setDown=r(22.26,24.97,25.24,27.48);
  const carry=r(12.36,15.56,20.79,22.71);
  const offer=r(29.79,31.67,35.68,37.97);
  // At first the mask is all the child can see. Look back at the dead
  // lamp, wait for the offered half to be taken, then see who is inside.
  const doubt=r(5.31,6.74,7.41,8.58);
  const answering=r(7.21,8.59,9.73,10.94);
  const hesitation=r(31.47,32.69,33.43,34.61);
  const recognise=r(33.22,34.62,36.23,38.41);
  const disbelief=r(35.92,37.31,37.89,39.41);
  const releaseBreath=r(39.83,40.53,40.77,42.42);
  const nestle=r(42.91,44.53,46.37,48.61)+.61*r(51.87,53.41,53.86,55.19);
  const morning=r(57.11,59.27,61.68,62.94);
  const swell=e(34.43,38.72)*(1-e(43.54,43.86));
  const ground=.68*r(2.03,2.38,2.51,2.83)+.74*r(3.28,3.72,4.06,4.59);
  const downward=ground+r(9.92,12.13,19.21,21.35)+setDown+.72*r(26.73,28.66,30.23,31.59)+.91*r(62.84,64.27,64.84,66.13);
  const look=.55-.8*doubt+.23*answering-1.37*downward-.22*offer-.84*embrace
    -.56*hesitation+.4*recognise-.52*disbelief+.38*releaseBreath-.18*nestle+.48*g.rise+1.39*morning;
  const blinkAt=Math.max(blink(t,.1,2.93,7.39,8.75,10.85,13.52,16.64,19.51,22.47,24.22,27.15,
    29.23,31.64,33.71,36.42,36.73,39.48,40.93,60.25,62.77,65.47,68.61,74.4,77.52,83.92,89.02),
    r(42.41,43.09,56.92,58.11),.35*r(37.49,37.76,37.81,38.13));
  const person:Person={role:'child',t:t+60,x,y,height:440,face:-1,back:a.back,carry:'none',torn:1,
    step,pace:pace*(1-.77*flight),stride:.913,crouch:.99*setDown+brace,wind:.44*wind+.16*pace+.48*glide,look,
    bend:-.049+.067*load+.176*flight+.092*impact+.12*carry+.087*offer-.049*recognise+.031*disbelief
      +.314*embrace+.019*nestle+.023*g.rise+.087*r(62.94,64.13,64.72,65.77),
    smile:.41+.39*answering-.35*doubt-.33*carry+.42*r(19.93,21.18,22.54,25.36)+.31*offer
      -.39*hesitation-.51*recognise-.28*disbelief+.11*releaseBreath+.48*embrace-.23*morning,
    mouth:.15+.21*pace+.17*flight+.13*answering-.12*carry+.24*recognise+.09*disbelief
      +.22*releaseBreath-.14*embrace+.12*morning,
    tear:.13*answering+.87*swell+.13*morning,tearFlow:r(40.45,44.02,44.12,52.1),
    surprise:.32*doubt+.51*recognise+.37*disbelief+.19*morning,front:.28*disbelief+.31*morning,
    blink:blinkAt,warmth:unit(.58+light*.44),glow:1,gaze:.72-.59*downward-.35*hesitation
      +.15*recognise-.31*disbelief+.16*releaseBreath+.13*morning,
    worry:.4*doubt+.26*carry+.09*offer+.41*hesitation+.65*recognise+.37*disbelief+.19*releaseBreath};
  const body=locate(person);
  // Keep the hem moving at the child's horizontal speed as the gait
  // gives way to the airborne pose.
  const rig=brace||flight ? {...body,pace,gait:body.gait*(1-.77*flight)} : body;
  // Let distance travelled advance the scarf's wave. Multiplying the
  // accumulated clock by a changing pace would whip it backwards at stops.
  const cloth={...rig,pace:0,t:rig.t+.19*(step-.12),wind:Math.max(rig.wind,.96*rig.pace)};
  const head=rig.world(rig.head);
  const hood=(x:number,y:number)=>offset(head,x,y,-rig.pitch);
  return {x,y,head,hood,rig,cloth,setDown,meet,offer,carry,load,flight,impact};
}
export type Small=ReturnType<typeof small>;
