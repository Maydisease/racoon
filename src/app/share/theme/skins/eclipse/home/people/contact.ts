import {add,lerp,mix,offset,V} from '../../hearth/brush';
import {separate} from './farewell';
import {base,Base,HomeMarks,HomePose,small,Small} from './performance';

export interface Grip {
  at:V;
  angle:number;
  bend?:number;
}

/** Signed hinge points for the two mirrored caps. The steel lamp has
 * a deeper chamber and a slightly wider carrying ring. */
function ironLoop(wick:V,lid:number):V {
  return offset(add(wick,[-49,-56]),49,-52,-lid*1.69);
}
function brassLoop(wick:V,lid:number):V {
  return offset(add(wick,[44,-47]),-44,-41,lid*1.78);
}
function lamps(g:Base,b:Small) {
  const {t,e,r,bow,horizon,find,kneel,breath,flint,spark}=g;
  const guardCap=r(-31.94,-30.29,-25.42,-23.44)+r(10.83,12.74,21.34,22.76);
  const smallCap=.731*r(10.28,12.04,21.69,22.89);
  const shift=e(5.29,8.42);
  const tremor=1.4*r(17.07,19.65,20.48,22.21);
  const high=r(-19.74,-16.49,-12.41,-9.52);
  const still:V=[156+67*bow+31*horizon+34*find+23*high+2*breath+1.7*flint,
    -409+33*bow-57*horizon-41*find-48*high-1.54*breath-6*spark];
  const kneeling:V=[151-56*shift+1.44*breath+tremor*Math.sin(t*14),
    -198+3*shift-2.42*breath+tremor*Math.cos(t*16)];
  const held=lerp(still,kneeling,kneel);
  const lower=e(22.93,24.95);
  const wick=lerp(held,[71,-49],lower);
  const bottom=add(wick,[0,48]);
  const loop=ironLoop(wick,guardCap);
  const sparkAt=add(wick,[5,-53]);

  const rise=e(7.71,9.79);
  // Cup the lamp against the chest on ascent. The wrists follow the hips
  // a beat later on landing so the brass rim clears the child's face.
  const gait=b.rig.gait*b.rig.pace;
  const carried=b.rig.world(offset(b.rig.hip,97+3*gait+9*(b.load+b.impact)-6*b.flight,
    -27+4.81*gait-9*b.flight+6*b.load+9*r(4,4.14,4.23,4.53)));
  const highAt:V=[216+1.2*b.rig.breathing,-190+.78*b.rig.breathing];
  const childWick=lerp(lerp(carried,highAt,rise),[283,-40],e(22.89,24.94));
  const childLoop=brassLoop(childWick,smallCap);
  const childBase=add(childWick,[6+21*e(9.29,10.28),35]);
  // Tip first, hands second. A steep approach keeps the pine clear of the
  // brass lip on its way in and on its way out on both sides of the gap.
  const over=b.rig.world(offset(b.rig.neck,28,81));
  const pluck=e(13.23,14.64);
  const dip=r(14.37,15.38,15.79,16.89);
  const cross=e(16.83,18.45);
  const kindle=r(18.28,19.28,19.97,20.74);
  const tuck=e(20.39,21.18);
  const taking=offset(childWick,4*(1-dip),-62+58*dip);
  const giving=offset(wick,4*(1-kindle),-67+64*kindle);
  const tip=lerp(lerp(over,lerp(taking,giving,cross),pluck),over,tuck);
  tip[1]-=8*Math.sin(cross*Math.PI)+43*Math.sin(tuck*Math.PI);
  const slant=mix(-1.71,-1,cross)-.16*kindle+.24*tuck;
  const pineLength=81*pluck*(1-tuck);
  const pinch=offset(tip,pineLength,0,slant);
  const ember=r(15.26,15.91,19.58,20.66);
  const shine=r(19.31,19.96,20.12,21.37);
  return {wick,loop,bottom,guardCap,childWick,childLoop,childBase,smallCap,
    sparkAt,ember,tip,pinch,pineLength,shine};
}
export type Lamps=ReturnType<typeof lamps>;

function feast(g:Base,b:Small) {
  const {t,e,r}=g;
  const collect=e(26.95,28.86);
  const press=r(28.82,29.47,29.57,30.05);
  const split=e(29.52,30.12);
  const extend=e(30.18,31.67);
  const accepted=e(36.62,38.66);
  const offered=b.rig.world(offset(b.rig.hip,92,-73));
  const pocket=b.rig.world(offset(b.rig.hip,-16,-31));
  const centre=lerp(pocket,offered,collect);
  centre[1]+=7*press-9*Math.sin(split*Math.PI);
  const left=offset(centre,-18.522-16*split,-4*split);
  const right=offset(centre,18.522+19*split,7*split);
  const exchange:V=[140-7*r(32.17,32.91,33.26,34.08),-275+1.55*Math.sin(t*3.24)];
  const leftGift=lerp(left,exchange,extend);
  leftGift[1]-=11*Math.sin(extend*Math.PI);
  const away=e(41.4,44.64);
  const keep=lerp(offset(g.hip,138+57*away,-133+117*away),[171,-27.45],g.setBread);
  const bread=lerp(leftGift,keep,accepted);
  bread[1]-=21*Math.sin(accepted*Math.PI);
  const own=lerp(right,b.rig.world(offset(b.rig.hip,59,-56)),e(30.51,31.89));
  const rest=lerp(own,b.rig.world(offset(b.rig.hip,-8,-24)),e(37.74,40.42));
  return {bread,rest,collect,split,extend,accepted,leftGift};
}
export type Feast=ReturnType<typeof feast>;

function guardHands(g:Base,b:Small,m:Lamps,f:Feast) {
  const {t,e,r,flint,breath,spine,face,embrace}=g;
  // Far palm under the weight first, later under the much smaller gift.
  const support=offset(m.bottom,-15,-3);
  const knee=offset(g.hip,164,-18-2.1*breath);
  const accept=e(34.21,36.48);
  const doubt=r(31.49,32.64,32.8,33.75);
  const wait=offset(knee,28*doubt,-44*doubt);
  const reach=lerp(wait,offset(f.bread,-14,23),accept);
  reach[1]-=9*Math.sin(accept*Math.PI);
  const free=e(22.98,24.52);
  const far:Grip={at:lerp(support,reach,free),angle:-.083+.2*free-.38*accept+.36*embrace};

  // The thumb follows the ring through the entire swing of the lid.
  const striking=r(-30.41,-29.84,-25.94,-25.22);
  const ring=r(-33.02,-32.03,-23.41,-22.19)+r(9.36,10.79,24.95,26.14);
  const protect=r(12.74,14.13,20.67,21.36);
  const white=offset(m.sparkAt,-37-49*flint,-12-6*flint);
  const shelter=offset(m.wick,-36+5.2*Math.sin(t*2),-132-2*breath);
  const onCap=lerp(lerp(m.loop,white,striking),shelter,protect);
  const rest=offset(m.wick,-41,22);
  const nearEarly=lerp(rest,onCap,ring);
  const unmask=r(31.15,32.87,34.61,35.8);
  const mask=face(20,23+60*g.remove);
  const atBreast=spine(36,-112);
  const prepare=r(35.48,36.91,37.53,39.91);
  const late=lerp(lerp(offset(knee,-101,-44),offset(atBreast,2,-5),prepare),mask,unmask);
  // A hand that stops short gives the child the choice to cross the last
  // few inches. At contact it settles into the crown, then behind the neck.
  const up=e(37.36,40.85);
  const down=e(40.96,42.18);
  const secure=e(42.82,45.15);
  const stroke=r(45.38,46.44,46.76,48.42)+.58*r(51.76,53.17,53.35,55.34)
    +.61*r(55.16,56.33,56.46,57.39)+.46*r(59.48,60.28,60.44,61.67);
  const crown=b.hood(-6-29*(1-down),-78-41*(1-down)+3*down);
  // Trace the turned edge of the hood, then fold the elbow underneath
  // the cheek. A straight sweep to the nape masks both eyes on the cut.
  const temple=e(42.37,43.09);
  const cheek=e(42.77,43.56);
  const fold=e(43.96,45.29);
  const wipe=r(42.95,43.49,44.09,44.64);
  const swipe=e(43.55,44.06);
  // Brush the drop off the cheek with the pad of the index finger.
  // Register it at the moving cheek, not at a screen-space target.
  const dryAngle=-b.rig.pitch-.84;
  const bead=b.hood(-7.4+17*swipe,29.37+5.13*swipe);
  const brush=offset(bead,-40.27,13.71,dryAngle);
  const side=lerp(crown,b.hood(-69,-51),temple);
  const lower=lerp(side,brush,cheek);
  lower[0]-=12*Math.sin(Math.PI*cheek);
  const caress=b.hood(45+4*stroke,101+11*stroke);
  const onHood=lerp(lower,caress,fold);
  onHood[1]+=23*Math.sin(Math.PI*fold);
  const touch=lerp(lerp(nearEarly,late,e(24.98,26.13)),onHood,up);
  touch[0]+=13*Math.sin(Math.PI*up)+8*Math.sin(unmask*Math.PI);
  touch[1]-=49*Math.sin(Math.PI*up)+12*r(39.13,39.76,40.18,40.97);
  const angle=mix(mix(.064+.62*e(25.04,26.24),-.25,ring)-1.72*unmask,
    mix(mix(.02+.22*temple,dryAngle,cheek),1.19-.17*stroke,e(44.04,44.94)),up);
  const near:Grip={at:touch,angle,bend:1-.19*protect};
  return {...separate(g,b,f.bread,near,far),ring,striking,protect,unmask,accept,up,down,secure,stroke,wipe};
}
export type GuardHands=ReturnType<typeof guardHands>;

export function performance(a:HomePose) {
  const g=base(a);
  const b=small(g);
  const m=lamps(g,b);
  const f=feast(g,b);
  const h=guardHands(g,b,m,f);
  return {g,b,m,f,h};
}
export type Action=ReturnType<typeof performance>;

export function markers({g,b,m,f,h}:Action):HomeMarks {
  const w=g.world;
  return {head:w(g.head),eye:w(g.eye),wick:w(m.wick),childHead:w(b.head),childWick:w(m.childWick),
    tip:w(m.tip),bread:w(f.bread),touch:w(h.near.at),spark:w(m.sparkAt),heat:g.flame,
    hold:w(h.last.hold),wave:w(h.far.at)};
}
