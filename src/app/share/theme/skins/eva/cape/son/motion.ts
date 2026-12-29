import {Brush,ease,fract,mix,reach,unit} from '../../tram/art';
import {Arm,XY,add,angle,blend,dist,polar,rot,vec} from '../keeper/motion';

export type SonAction='catch'|'offer'|'watch'|'wave'|'cap';
export interface SonPoint extends XY {
  /** Clockwise from +X, in the caller's coordinates. */
  angle:number;
}
export interface SonPose {
  hand:SonPoint;
  farHand:SonPoint;
  eye:SonPoint;
  head:SonPoint;
  crown:SonPoint;
  /** Centre of the hat and the spot on its visor touched by his fingers. */
  cap:SonPoint;
  capWidth:number;
  brim:SonPoint;
}
export interface SonOptions {
  action?:SonAction;
  /** 0..1 within the gesture. Catch and offer meet at the same pose. */
  progress?:number;
  facing?:1|-1;
  back?:boolean;
  /** From carrying the cap at his chest (0) to wearing it (1). Omit for a
   * bare head. The cap gesture supplies this value from progress by default. */
  cap?:number;
  wind?:number;
  /** Head pitch in radians. Positive looks down, also when mirrored. */
  look?:number;
  gaze?:XY;
  target?:XY;
  farTarget?:XY;
  grip?:number;
  farGrip?:number;
  smile?:number;
  blink?:number;
  speak?:number;
  held?:(ctx:Brush,hand:SonPoint,farHand:SonPoint)=>void;
}

export const sonCatch=.52;
export const sonRelease=.69;
export const faceScale=.706;
export const capWidth=250;
export const visor=(back:boolean)=>vec(back?111:127,back?34:38);

export interface Model {
  t:number;
  x:number;
  y:number;
  facing:1|-1;
  scale:number;
  back:boolean;
  wind:number;
  lean:number;
  hip:XY;
  jaw:XY;
  pitch:number;
  blink:number;
  smile:number;
  iris:number;
  speak:number;
  cap?:number;
  hat:XY;
  tilt:number;
  press:number;
  holdingCap:boolean;
  fore:Arm;
  rear:Arm;
  marks:SonPose;
}

interface Gesture {
  palm:XY;
  elbow?:XY;
  rotation:number;
  grip:number;
  spread:number;
  bend:number;
}

/** A small bend in the arm remains even at full extension. Keep both palm
 * contacts exact inside the reach envelope so a prop can change owners. */
function arm(shoulder:XY,g:Gesture,target:XY|undefined,grip:number|undefined):Arm {
  const dest=target??g.palm;
  const a=angle(shoulder,dest);
  const d=Math.min(315,Math.max(27,dist(shoulder,dest)));
  const l=(145*145-171*171+d*d)/(2*d);
  const tangent=Math.sqrt(Math.max(0,145*145-l*l))*g.bend;
  const elbow=g.elbow&&!target?g.elbow:add(shoulder,rot(vec(l,tangent),a));
  const palm=g.elbow&&!target?dest:add(shoulder,polar(d,a));
  const fore=angle(elbow,palm);
  const delta=g.rotation-fore;
  const rotation=fore+Math.min(1.22,Math.max(-1.22,Math.atan2(Math.sin(delta),Math.cos(delta))));
  return {shoulder,elbow,wrist:add(palm,polar(-30,rotation)),palm,rotation,
    grip:unit(grip??g.grip),spread:g.spread};
}

function gesture(action:SonAction,p:number,t:number,near:boolean,back:boolean,s:XY):Gesture {
  const side=near?1:-1;
  const drift=Math.sin(t*1.88+.88*side);
  const down=add(s,vec((back?36*side:near?39:73)+6*drift,306-5*side+4*drift));
  const idle:Gesture={palm:down,rotation:back?1.54-.08*side:1.34+.09*side,grip:.33,spread:.21,
    bend:back?-.61*side:.63};
  const chest=vec(near?151:213,near?-227:-239);
  const hold=near?-.32:-.72;
  if(action==='catch'){
    const lift=ease(near?.024:0,near?.49:.451,p),settle=ease(.517,.939,p);
    const pause=reach(p,.515,.61,.66,.87);
    const raised=vec(near?226:286,near?-334:-347);
    const palm=blend(blend(down,raised,lift),chest,settle);
    palm.x+=112*Math.sin(lift*Math.PI)-16*pause;
    palm.y+=14*pause;
    const open=ease(.07,.29,p),close=ease(.468,.61,p);
    return {palm,rotation:mix(idle.rotation,near?-.65:-.86,lift)+(near?.33:.14)*settle,
      grip:.33*(1-open)+.74*close,spread:.21+.71*open-.76*close,bend:mix(idle.bend,1,lift)};
  }
  if(action==='offer'){
    const give=ease(.075,.571,p),open=ease(near?.672:.624,near?.764:.698,p);
    const withdraw=ease(near?.723:.679,near?.996:.952,p);
    const tip=vec(near?231:294,near?-117:-128);
    const palm=blend(blend(chest,tip,give),down,withdraw);
    palm.y-=10*Math.sin(give*Math.PI);
    // His supporting palm drops first, clearing her knuckles. The
    // watch hand lingers open before its fingertips turn down.
    const sweep=Math.sin(withdraw*Math.PI);
    palm.x-=(near?39:13)*sweep;
    palm.y+=(near?-9:28)*sweep;
    return {palm,rotation:mix(mix(hold,near?-.27:-.41,give),idle.rotation,withdraw)+(near?-.09:.17)*sweep,
      grip:.74*(1-open)+.33*withdraw,spread:.16+.36*open-.31*withdraw,bend:mix(1,idle.bend,withdraw)};
  }
  if(action==='wave'&&near) {
    // The elbow starts the gesture. The forearm follows on a wider arc,
    // while the hand trails a fraction of a beat behind the wrist.
    const r=ease(0,.34,p),beat=t*4.13+.17*Math.sin(t*1.3);
    const start=arm(s,idle,undefined,undefined);
    const upper=mix(angle(s,start.elbow),-.73+.137*Math.sin(beat-.49),r);
    const lower=mix(angle(start.elbow,start.palm),-1.37+.353*Math.sin(beat),r);
    const elbow=add(s,polar(mix(dist(s,start.elbow),144,r),upper));
    const palm=add(elbow,polar(mix(dist(start.elbow,start.palm),166,r),lower));
    return {palm,elbow,rotation:mix(idle.rotation,-1.38+.536*Math.sin(beat-.31),r),
      grip:.33*(1-r),spread:.21+.76*r,bend:1};
  }
  return idle;
}

function defaultPitch(a:SonAction,p:number):number {
  switch(a){
    case 'catch':return -.353+.22*ease(.12,.486,p)+.422*ease(.51,.97,p);
    case 'offer':return .289-.071*ease(.04,.29,p)+.097*reach(p,.26,.56,.71,.93);
    case 'watch':return .218-.641*ease(.148,.794,p)+.042*ease(.82,1,p);
    case 'wave':return -.148;
    case 'cap':return .111+.251*reach(p,.1,.4,.53,.79)-.215*ease(.684,.98,p);
  }
}

export function pose(t:number,x:number,y:number,h:number,options:SonOptions={}):Model {
  const action=options.action??'watch',p=unit(options.progress??1);
  const scale=Math.max(.000001,h/1000),facing=options.facing??1;
  const back=options.back??(action==='wave'||action==='cap');
  const wind=unit(options.wind??.52);
  const breath=Math.sin(t*2.41);
  const bow=action==='offer'?reach(p,.012,.524,.714,1):0;
  const recoil=action==='catch'?reach(p,.46,.604,.658,.86):0;
  const stretch=action==='catch'?reach(p,.147,.42,.51,.79):0;
  const away=action==='watch'?ease(.14,.82,p):0;
  const hip=vec(3.1*Math.sin(t*1.13)+11*bow-9*recoil+5*stretch,
    -531.5+32*bow+9*recoil+2.4*breath);
  const lean=.026+.012*Math.sin(t*2.12)+.211*bow+.05*stretch-.071*recoil-.054*away;
  const pitch=(options.look??defaultPitch(action,p))+.009*Math.sin(t*2.23)+.012*Math.cos(t*2.87);
  const body=(pt:XY)=>add(hip,rot(pt,lean));
  const jaw=body(vec(5,-311+2.37*faceScale*breath));
  const skull=(pt:XY)=>add(jaw,rot(pt,pitch));
  const eye=skull(vec((back?101:78)*faceScale,-103*faceScale));
  const crown=skull(vec(9*faceScale,-241*faceScale));
  const holdingCap=action==='cap';
  const cap=options.cap!==undefined?unit(options.cap):action==='cap'?p:undefined;
  const don=cap??1;
  const rise=ease(.045,.462,don),seat=ease(.459,.643,don);
  const press=holdingCap?reach(p,.683,.747,.775,.839):0;
  const tilt=pitch+.047+.064*press-.359*(1-rise)+.053*Math.sin(seat*Math.PI);
  const worn=skull(vec(back?-4:2,-142+3*press));
  const hat=blend(blend(body(vec(back?94:75,-157)),add(worn,vec(back?21:22,-54)),rise),worn,seat);
  hat.x+=Math.sin(Math.PI*rise)*(back?126:74);
  const brim=add(hat,rot(visor(back),tilt));
  const local=(pt:XY)=>vec((pt.x-x)*facing/scale,(pt.y-y)/scale);
  const world=(pt:XY,a:number):SonPoint=>({
    x:x+scale*facing*pt.x,y:y+scale*pt.y,angle:Math.atan2(Math.sin(a),facing*Math.cos(a)),
  });
  function reachArm(near:boolean) {
    const s=vec(back?(near?87:-87):(near?-20:35),near?-240:-250);
    const shoulder=body(s),g=gesture(action,p,t,near,back,s);
    const target=near?options.target:options.farTarget;
    g.palm=body(g.palm);g.rotation+=lean;
    if(g.elbow)g.elbow=body(g.elbow);
    if(holdingCap&&near) {
      const letGo=ease(.818,.994,p);
      const finger=reach(p,.597,.669,.783,.871);
      const contact:Gesture={palm:brim,rotation:-1.08-.794*rise-.152*press,
        grip:.74-.53*finger,bend:.96,spread:.11};
      // When he lets go, follow the two joint arcs separately. A straight
      // path down passes through the shoulder and flips the elbow backwards.
      const touch=arm(shoulder,contact,undefined,undefined);
      const down=arm(shoulder,g,undefined,undefined);
      const upper=mix(angle(shoulder,touch.elbow),angle(shoulder,down.elbow),letGo);
      const lower=mix(angle(touch.elbow,touch.palm),angle(down.elbow,down.palm),letGo);
      const elbow=add(shoulder,polar(mix(dist(shoulder,touch.elbow),dist(shoulder,down.elbow),letGo),upper));
      const radius=mix(dist(touch.elbow,touch.palm),dist(down.elbow,down.palm),letGo);
      g.elbow=elbow;g.palm=add(elbow,polar(radius,lower));
      g.grip=mix(contact.grip,g.grip,letGo);
      g.rotation=mix(contact.rotation,g.rotation,letGo);
      g.bend=contact.bend;
    }
    return arm(shoulder,g,target?local(target):undefined,near?options.grip:options.farGrip);
  }
  const fore=reachArm(true),rear=reachArm(false);
  const gaze=options.gaze?local(options.gaze):
    action==='catch'||action==='offer'?blend(fore.palm,rear.palm,.5):undefined;
  const iris=gaze?Math.cos(angle(eye,gaze)-pitch)*.83-.17:.37+.079*Math.cos(t*1.96);
  const blink=unit(options.blink??Math.max(reach(fract((t+.16)/4.71)*4.71,.82,.88,.915,1.03),
    action==='cap'?reach(p,.275,.39,.48,.62):0));
  const smile=unit(options.smile??(action==='offer'?.43*ease(.22,.69,p):action==='watch'?.43+.36*away:.12));
  const speak=unit(options.speak??(action==='catch'?.48*stretch:0));
  const marks:SonPose={
    hand:world(fore.palm,fore.rotation),farHand:world(rear.palm,rear.rotation),
    eye:world(eye,pitch),head:world(skull(vec(0,-89)),pitch),crown:world(crown,pitch),
    cap:world(hat,tilt),capWidth:capWidth*scale,brim:world(brim,tilt),
  };
  return {t,x,y,facing,scale,back,wind,lean,hip,jaw,pitch,blink,smile,iris,speak,
    cap,hat,tilt,press,holdingCap,fore,rear,marks};
}

export function sonPose(t:number,x:number,y:number,h:number,options:SonOptions={}):SonPose {
  return pose(t,x,y,h,options).marks;
}
