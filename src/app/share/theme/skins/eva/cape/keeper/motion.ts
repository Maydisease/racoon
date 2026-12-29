import {Brush, ease, fract, mix, reach, tau, unit} from '../../tram/art';

/**
 * Timing and poses for the girl at the cape. Distances for the model sheets
 * are in thousandths of standing height. Only the public points are in the
 * caller's paper coordinates. No state carries over from the previous frame.
 */
export interface XY { x:number; y:number }
export interface KeeperPoint extends XY {
  /** Direction in the caller's coordinates, measured clockwise from +X.
   * For a hand this is the line from the wrist through the middle finger. */
  angle:number;
}
export interface KeeperPose {
  hand:KeeperPoint;
  farHand:KeeperPoint;
  eye:KeeperPoint;
  farEye:KeeperPoint;
  mouth:KeeperPoint;
  head:KeeperPoint;
}

export type KeeperAction='wait'|'run'|'breath'|'take'|'read'|'lift'|'throw'|'wave';
export interface KeeperOptions {
  action?:KeeperAction;
  /** Phase in a gesture from 0 to 1. A throw releases at keeperRelease. */
  progress?:number;
  /** Faces the arriving courier by default. */
  facing?:-1|1;
  /** Reverse angle for the farewell. The visible shoulder, braid, hood and
   * boots all turn away. Facing still indicates the direction of the gaze. */
  back?:boolean;
  /** Profile (0) to front (1). In the reverse angle this controls how much
   * of the cheek emerges beyond the hair as she looks over her shoulder. */
  turn?:number;
  /** Head pitch in radians. Negative looks up, also when mirrored. */
  look?:number;
  /** Direct the eyes at an object on the paper. */
  gaze?:XY;
  /** Distance along the path in standing heights, including while slowing. */
  pace?:number;
  /** Amount of the current run cycle. At 0 both shoes settle on the ground. */
  motion?:number;
  wind?:number;
  /** Optional absolute palm targets. Solutions are limited to arm length. */
  target?:XY;
  farTarget?:XY;
  grip?:number;
  farGrip?:number;
  /** Draw the fingertips together above the eyebrow before waving. */
  salute?:number;
  /** Paint a shared prop at the palm contacts, before the thumbs close. */
  held?:(ctx:Brush,hand:KeeperPoint,farHand:KeeperPoint)=>void;
  /** Independent expression envelopes, all 0..1. Explicit blink overrides
   * spontaneous blinks, including a value of zero for locked open eyes. */
  sad?:number;
  surprise?:number;
  smile?:number;
  tears?:number;
  /** Hold back a smile with the lips pressed together. */
  hold?:number;
  blink?:number;
  speak?:number;
}

export const keeperRelease=.54;
export const stature=1000;
export const headHeight=214;
export const cycleLength=1.137;

export const vec=(x:number,y:number):XY=>({x,y});
export const add=(a:XY,b:XY):XY=>vec(a.x+b.x,a.y+b.y);
export const sub=(a:XY,b:XY):XY=>vec(a.x-b.x,a.y-b.y);
export const blend=(a:XY,b:XY,t:number):XY=>vec(mix(a.x,b.x,t),mix(a.y,b.y,t));
export const rot=(p:XY,a:number):XY=>vec(p.x*Math.cos(a)-p.y*Math.sin(a),p.x*Math.sin(a)+p.y*Math.cos(a));
export const polar=(length:number,a:number):XY=>vec(length*Math.cos(a),length*Math.sin(a));
export const dist=(a:XY,b:XY):number=>Math.hypot(b.x-a.x,b.y-a.y);
export const angle=(a:XY,b:XY):number=>Math.atan2(b.y-a.y,b.x-a.x);

interface Gesture {
  pose:XY;
  elbow?:XY;
  wrist:number;
  grip:number;
  bend:number;
  open:number;
}
export interface Arm {
  shoulder:XY;
  elbow:XY;
  wrist:XY;
  palm:XY;
  rotation:number;
  grip:number;
  spread:number;
}
export interface Leg {
  hip:XY;
  knee:XY;
  ankle:XY;
  heel:number;
}
export interface Expression {
  sad:number;
  surprise:number;
  smile:number;
  tears:number;
  hold:number;
  blink:number;
  speak:number;
  /** Both eyes look in the same direction in head-local coordinates. */
  gaze:XY;
}
export interface Model {
  t:number;
  action:KeeperAction;
  progress:number;
  phase:number;
  wind:number;
  motion:number;
  turn:number;
  bodyTurn:number;
  back:boolean;
  breath:number;
  lean:number;
  pitch:number;
  hip:XY;
  neck:XY;
  skull:XY;
  eye:XY;
  farEye:XY;
  lip:XY;
  farLeg:Leg;
  nearLeg:Leg;
  fore:Arm;
  rear:Arm;
  expression:Expression;
  facing:1|-1;
  x:number;
  y:number;
  size:number;
  marks:KeeperPose;
}

function socket(a:XY,c:XY,upper:number,lower:number,bend=1) {
  const v=sub(c,a);
  const distance=Math.hypot(v.x,v.y);
  const d=Math.max(Math.abs(upper-lower)+1,Math.min(upper+lower-.48,distance));
  const dx=distance>.001?v.x/distance:0,dy=distance>.001?v.y/distance:1;
  const u=(upper*upper-lower*lower+d*d)/(2*d);
  const r=Math.sqrt(Math.max(0,upper*upper-u*u))*bend;
  return {
    joint:vec(a.x+dx*u-dy*r,a.y+dy*u+dx*r),
    end:vec(a.x+dx*d,a.y+dy*d),
  };
}

/** A planted sole travels backwards at the exact speed of the run. The
 * knee leads the recovery, then the heel lifts and the ankle unfolds. */
function leg(hip:XY,turn:number,near:boolean,phase:number,motion:number,throwWeight:number):Leg {
  const side=near?-1:1;
  const bone=add(hip,vec(side*(15+29*turn),0));
  const p=fract(phase+(near?0:.5));
  const planted=.315;
  const u=unit((p-planted)/(1-planted));
  const lift=Math.sin(Math.PI*u);
  const half=stature*cycleLength*planted/2;
  const sweep=lift*(.76+.37*Math.cos(Math.PI*u));
  const step=Math.sin(tau*u);
  const swing=u===0 ? half-stature*cycleLength*p
    : -half*Math.cos(Math.PI*u)-step*(79+45*Math.pow(Math.cos(tau*u),18));
  // The heel rises while the toe is still planted. The next arc bends
  // around the ankle rather than spinning the whole boot off the shin.
  const roll=.514*reach(p,.086,planted,.333,.56);
  const kick=1.55*reach(p,.311,.511,.545,.793)-.164*reach(p,.73,.82,.91,1);
  const heel=motion*(roll+kick)+(near?.33:0)*throwWeight;
  const toe=73-38*turn;
  const pivot=roll*motion*motion+(near?.33:0)*throwWeight;
  const footX=mix(side*(53+12*turn)+side*24*throwWeight,swing,motion)
    +toe*(1-Math.cos(pivot))+39*Math.sin(pivot);
  const footY=-41-motion*(sweep*204+9*reach(p,.842,.932,.945,1))-toe*Math.sin(pivot)+39*(1-Math.cos(pivot));
  const ankle=vec(footX,footY);
  const k=socket(bone,ankle,201,199,-1+.65*turn);
  return {hip:bone,knee:k.joint,ankle,heel};
}

function gesture(model:{
  action:KeeperAction; p:number; t:number; side:number; phase:number; breath:number;
  motion:number; turn:number; sh:XY; back:boolean;
}):Gesture {
  const {action,p,t,side,phase,breath,motion,turn,sh}=model;
  const near=side===1;
  const s=Math.sin(t*2.12+.67*side);
  const q=phase*tau;
  const idle=model.back ? add(sh,vec((near?63:-81)+9*s,305-4*side+4*Math.sin(t*2.11)))
    : add(sh,vec(13-(near?46:83)*side*turn+8*s,307-7*side+5*Math.cos(1.6*t)));
  const low=vec(139-59*side,19+8*side);
  const offer=vec(267-35*side,-264);
  const read=vec(203-37*side,-276+17*side);
  const high=vec(183-25*side,near?-451:-461);
  const grip=near ? .26:.18;
  const ready:Gesture={pose:idle,wrist:model.back?1.51-.13*side:1.35+side*.09,
    grip,bend:model.back?-side*.54:.5,open:.28};
  switch(action) {
    case 'run': {
      const lead=-side*Math.cos(q+.53);
      const upper=1.65-1.06*lead;
      const elbow=add(sh,polar(160,upper));
      const hand=add(elbow,polar(169,upper-1.39-.11*Math.sin(q)));
      return {pose:blend(idle,hand,motion),wrist:mix(1.38,upper-1.32,motion),
        grip:mix(grip,.84,motion),bend:mix(.5,1,motion),open:.09};
    }
    case 'breath': {
      const bow=reach(p,0,.18,.62,1);
      return {pose:blend(idle,add(low,vec(14,26+breath*6)),bow),wrist:1.39-.38*bow,
        grip:.18,bend:.6,open:.33};
    }
    case 'take': {
      // Support the belly with the far hand a fraction before pinching
      // the edge with the near one. Keep both there as he opens his palm.
      const lift=ease(near?.05:.027,near?.553:.508,p),settle=ease(.62,1,p);
      const palm=blend(blend(idle,offer,lift),read,settle);
      palm.x+=21*Math.sin(lift*Math.PI);
      return {pose:palm,wrist:mix(1.42,near?-.16:-.38,lift)-settle*.21,
        grip:mix(.08,.79,ease(near?.487:.437,near?.627:.59,p)),bend:mix(.48,1,lift),open:.61-.52*settle};
    }
    case 'read': {
      const close=ease(0,.72,p);
      const palm=add(read,vec(-31*close,-29*close+3*breath));
      return {pose:palm,wrist:near?-.51:-.66,grip:.72,bend:1,open:.15};
    }
    case 'lift': {
      const lift=ease(.04,.93,p);
      const palm=blend(add(read,vec(-31,-29)),high,lift);
      palm.x+=41*Math.sin(Math.PI*lift);
      return {pose:palm,wrist:mix(near?-.51:-.66,near?-.71:-1.17,lift),grip:.67,bend:1,open:.18};
    }
    case 'throw': {
      const prep=ease(.024,.293,p),cast=ease(.304,.625,p),follow=ease(.641,1,p);
      if(!near) {
        // Let the guiding hand slide away from the nose of the plane, then
        // swing down and behind as a counterweight. It clears the other wrist
        // before the backswing and never reverses through the shoulder.
        const carry=ease(.015,.419,p);
        const sweep=ease(.38,.716,p);
        const down=add(sh,vec(48,310));
        const palm=blend(blend(high,down,carry),add(sh,vec(-211,184)),sweep);
        palm.x+=113*Math.sin(Math.PI*carry);
        return {pose:palm,wrist:mix(-1.17,1.39,carry)+.84*sweep,
          grip:.67*(1-ease(.012,.156,p)),bend:1-.56*carry,open:.18+.42*carry};
      }
      // The elbow comes towards the camera on the wind-up. A single planar
      // IK solution would flip it through the shoulder twice in this motion.
      const ready=socket(sh,high,161,172);
      const back=add(sh,vec(-151,21));
      const up=ease(.282,.611,p),arc=Math.sin(up*Math.PI);
      const pin=blend(ready.joint,back,prep);
      pin.y+=69*Math.sin(prep*Math.PI);
      const elbow=blend(pin,add(sh,vec(139,-71)),up);
      elbow.y-=68*arc;
      const pull=blend(high,add(sh,vec(-128,-143)),prep);
      pull.y+=74*Math.sin(prep*Math.PI);
      const palm=blend(pull,add(sh,vec(239,-151)),cast);
      palm.y-=82*ease(.449,.586,p)*(1-ease(.586,.703,p));
      const straight=socket(sh,palm,161,172);
      const forward=blend(elbow,straight.joint,ease(.419,.57,p));
      const finish=socket(sh,vec(245,-320),161,172);
      const release=ease(keeperRelease-.057,keeperRelease+.024,p);
      return {pose:blend(palm,finish.end,follow),elbow:blend(forward,finish.joint,follow),
        wrist:-.71+.26*prep-.57*Math.sin(Math.PI*cast)+.39*follow,
        grip:.67*(1-release),bend:1,open:.18+.58*release};
    }
    case 'wave': {
      if(!near)return ready;
      const raised=ease(0,.29,p);
      const beat=t*5.13+.14*Math.sin(2.1*t);
      const w=.42*Math.sin(beat)+.16*Math.sin(beat+.9);
      if(model.back) {
        const start=socket(sh,idle,161,172,ready.bend);
        const upper=mix(angle(sh,start.joint),-.589+.149*Math.sin(beat-.71),raised);
        const fore=mix(angle(start.joint,start.end),-1.398+w*.68,raised);
        const elbow=add(sh,polar(mix(dist(sh,start.joint),158,raised),upper));
        const palm=add(elbow,polar(mix(dist(start.joint,start.end),171,raised),fore));
        return {pose:palm,elbow,wrist:mix(ready.wrist,-1.41+w,raised),
          grip:mix(ready.grip,0,raised),bend:1,open:.27+.71*raised};
      }
      const elbow=add(sh,polar(160,-.185+.089*Math.sin(beat-.64)));
      const palm=add(elbow,polar(168,-1.19+w*.49));
      return {pose:blend(idle,palm,raised),wrist:mix(1.42,-1.31+w,raised),
        grip:.12*(1-raised),bend:mix(.43,1,raised),open:.25+.71*raised};
    }
    case 'wait':
    default:
      return ready;
  }
}

function arm(shoulder:XY,goal:Gesture,target:XY|undefined,grip:number|undefined):Arm {
  const k=!target&&goal.elbow ? {joint:goal.elbow,end:goal.pose}
    : socket(shoulder,target??goal.pose,161,172,goal.bend);
  // Let the wrist lead the forearm only a little. If its target has moved
  // behind the elbow, hold the palm in a comfortable range as well.
  const fore=angle(k.joint,k.end);
  const delta=goal.wrist-fore;
  const rotation=fore+Math.max(-1.26,Math.min(1.26,Math.atan2(Math.sin(delta),Math.cos(delta))));
  const wrist=add(k.end,polar(-28,rotation));
  return {shoulder,elbow:k.joint,wrist,palm:k.end,rotation,
    grip:unit(grip??goal.grip),spread:goal.open};
}

function expression(t:number,p:number,action:KeeperAction,options:KeeperOptions):Expression {
  const spontaneous=(offset:number,period:number)=>{
    const s=fract((t+offset)/period)*period;
    return reach(s,.15,.218,.26,.354);
  };
  const blink=Math.max(spontaneous(1.71,5.17),spontaneous(.63,9.61));
  const smile=action==='wave' ? .57:action==='run' ? .25:action==='throw' ? .33*ease(.38,.8,p):0;
  const breath=action==='breath'?(.44+.21*Math.cos(8.44*t))*(1-ease(.65,1,p)):0;
  return {
    sad:unit(options.sad??0),
    surprise:unit(options.surprise??0),
    smile:unit(options.smile??smile),
    tears:unit(options.tears??0),
    hold:unit(options.hold??0),
    blink:unit(options.blink??blink),
    speak:unit(options.speak??breath),
    gaze:vec(0,0),
  };
}

function defaultPitch(action:KeeperAction,p:number):number {
  switch(action) {
    case 'run': return -.09;
    case 'breath': return .41*reach(p,0,.21,.59,1)-.1;
    case 'take': return mix(-.17,.217,ease(.17,.93,p));
    case 'read': return .22+.08*ease(.05,.91,p);
    case 'lift': return .29-.65*ease(.05,.83,p);
    case 'throw': return -.36+.14*reach(p,.08,.3,.37,.56)-.11*ease(.41,.68,p);
    case 'wave': return -.31;
    default:return .09-.42*ease(0,.84,p);
  }
}

/** Establish all landmarks before drawing. Portraits use the very same
 * head and body, but their near eye is the camera anchor instead of a boot. */
export function pose(t:number,x:number,y:number,height:number,options:KeeperOptions={},portrait=false):Model {
  const action=options.action??'wait';
  const p=unit(options.progress??1),facing=options.facing??-1;
  const size=Math.max(.00001,height/(portrait?headHeight:stature));
  const back=options.back??false;
  const turn=unit(options.turn??(back?.4:.12));
  const bodyTurn=back?.92-.28*turn:unit(turn*(action==='run' ? .48:.87));
  const motion=unit(options.motion??(action==='run'?1:0));
  const phase=fract((options.pace??1.81*t)/cycleLength);
  const q=tau*phase;
  const wind=unit(options.wind??.44);
  const breath=action==='breath'?Math.sin(t*8.44)*(1-.6*p):Math.sin(t*2.82)+.21*Math.sin(t*5.44);
  const expr=expression(t,p,action,options);
  const stance=action==='breath'?reach(p,0,.27,.56,1):0;
  const pull=action==='throw'?reach(p,0,.24,.32,.51):0;
  const thrust=action==='throw'?ease(.29,.62,p):0;
  const heel=thrust*(1-.66*ease(.66,1,p));
  const bend=stance*26+13*pull;
  const hip=vec(5.13*Math.cos(.89*t)+39*thrust-31*pull-23*stance,
    -435+bend+motion*(55+19*Math.cos(2*q-1.92)));
  const lean=.021+(back?.014*Math.sin(2.67*t):0)+.017*Math.sin(t*1.91)+motion*(.215+.032*Math.sin(q*2.0))
    +.44*stance-.17*pull+.143*heel+.052*expr.sad-.043*expr.surprise;
  const pitch=(options.look??defaultPitch(action,p)*(back?.62:1))+.026*breath+.018*Math.cos(t*1.57)-.021*motion*Math.sin(q*2.0);
  const up=action==='breath'?8.6:3.4;
  const neck=add(hip,rot(vec(1.26,-335+up*breath),lean));
  const skull=add(neck,rot(vec(4-4*turn,-103),pitch));
  const eye=vec(back?mix(93.4,69,turn):mix(43.4,-35,turn),0);
  const farEye=vec(back?96:mix(88.1,35,turn)+7.2*(1-ease(.22,.494,turn)),mix(-1.4,0,turn));
  const lip=vec(back?88:mix(63.7,0,turn),40.31+1.46*expr.surprise-.32*expr.smile);
  const onFace=(p:XY)=>add(skull,rot(p,pitch));
  const marker=onFace(eye);
  if(portrait) {
    x-=marker.x*facing*size;
    y-=marker.y*size;
  }
  const toLocal=(a:XY)=>vec((a.x-x)*facing/size,(a.y-y)/size);
  const toWorld=(v:XY,a:number):KeeperPoint=>({
    x:x+size*facing*v.x,y:y+size*v.y,
    angle:Math.atan2(Math.sin(a),facing*Math.cos(a)),
  });
  function reachArm(side:1|-1) {
    const near=side===1;
    const shoulder=vec(4.5+(back?side:-side)*(22+74*bodyTurn)+14*motion*side*Math.sin(q),
      -277+up*breath+side*5.4*Math.cos(t*1.27)*motion);
    const g=gesture({action,p,t,side,phase,breath,motion,turn:bodyTurn,sh:shoulder,back});
    const target=near?options.target:options.farTarget;
    const convert=(v:XY)=>add(hip,rot(v,lean));
    g.pose=convert(g.pose);g.wrist+=lean;
    if(g.elbow)g.elbow=convert(g.elbow);
    if(near&&options.salute!==undefined){
      const k=unit(options.salute);
      // Open the elbow away from her cheek. The fingertips touch the
      // hairpin without passing the yellow cuff across her expression.
      g.bend=mix(g.bend,-.78,ease(0,.29,k+p));
      g.wrist=mix(g.wrist,-.149,k);
      g.open=mix(g.open,0,k);
    }
    return arm(convert(shoulder),g,target?toLocal(target):undefined,near?options.grip:options.farGrip);
  }
  const fore=reachArm(1),rear=reachArm(-1);
  const nearLeg=leg(hip,bodyTurn,true,phase,motion,heel);
  const farLeg=leg(hip,bodyTurn,false,phase,motion,heel);
  const attention=action==='read'||action==='take'||action==='lift';
  const target=options.gaze?toLocal(options.gaze):attention?blend(fore.palm,rear.palm,.5):undefined;
  const drift=.05*Math.sin(1.3*t)+.02*Math.cos(5.61*t);
  if(target) {
    const v=rot(sub(target,marker),-pitch);
    const d=Math.max(22,Math.hypot(v.x,v.y));
    expr.gaze=vec(.78*v.x/d+.16*(1-turn),.96*v.y/d);
  } else {
    expr.gaze=vec(.63*(1-turn)+drift,-.1-.26*expr.surprise+.43*expr.sad+.06*Math.sin(t*1.1));
  }
  const marks:KeeperPose={
    hand:toWorld(fore.palm,fore.rotation),farHand:toWorld(rear.palm,rear.rotation),
    eye:toWorld(marker,pitch),farEye:toWorld(onFace(farEye),pitch),
    mouth:toWorld(onFace(lip),pitch),head:toWorld(onFace(vec(0,-20)),pitch),
  };
  return {t,action,progress:p,phase,wind,motion,turn,bodyTurn,back,breath,lean,pitch,hip,neck,skull,
    eye,farEye,lip,farLeg,nearLeg,fore,rear,expression:expr,facing,x,y,size,marks};
}

export function keeperPose(t:number,x:number,y:number,height:number,options:KeeperOptions={}):KeeperPose {
  return pose(t,x,y,height,options,false).marks;
}

export function keeperPortraitPose(t:number,x:number,y:number,height:number,options:KeeperOptions={}):KeeperPose {
  return pose(t,x,y,height,options,true).marks;
}
