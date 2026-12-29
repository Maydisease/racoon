import {blink,Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach,unit} from '../tram/art';
import {shadow,flock} from '../tram/flight';
import {canvasBag,courier} from '../tram/boy';
import {paperPlane} from '../letter';
import {keeper,KeeperOptions,keeperPose} from './keeper';
import {son,sonCatch,SonOptions,sonPose,sonRelease} from './son';
import {asters,coast,landing,lightStation,seeds,windfarm} from './coast';

interface XY {x:number;y:number}
const blend=(a:XY,b:XY,k:number)=>({x:mix(a.x,b.x,k),y:mix(a.y,b.y,k)});
export const gripPoint=(h:XY,g:XY)=>({x:.54*h.x+.46*g.x,y:.8*h.y+.2*g.y});

export function groundBag(c:Brush,x:number,y:number,h:number,tilt=0,slack=1) {
  const z=h/200;
  shadow(c,x,y,h*.68);
  c.save();c.translate(x+54*z*Math.sin(tilt),y-54*z*Math.cos(tilt));c.scale(z,z);
  canvasBag(kit(c),tilt,slack);
  c.restore();
}

/** Follow the weight out of his wrist. The bag comes to rest before he
 * opens his hand, then the two handles settle under their own weight. */
export function putDown(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,0,1.94,.26);
  const h=1478-187*u,x=sight(f,f.panel?191-22*u:615-108*u,'left',f.panel?107:354),y=876-33*u;
  const stoop=reach(s,0,.85,1.17,1.89);
  coast(c,f,331+63*u,-203);
  windfarm(c,f,331+63*u,92-74*u,.42);
  lightStation(c,f,1446+78*u,476,1.57);
  landing(f,y,-174-52*u,1.52);
  const gx=x+h*.879,gh=h*.751;
  const a=travel(s,-.42,2.86,.31);
  const girl=gx+(.62-.89*a)*h;
  shadow(c,girl,y,gh);
  keeper(c,t,girl,y,gh,{facing:-1,action:'run',motion:1-ease(1.13,2.46,s),
    pace:.29+1.181*a,wind:.76,turn:.16,look:-.18,smile:.59});
  shadow(c,x,y,h);
  const onRoad=s>=.85,release=ease(.93,1.2,s);
  const at=x+h*.135;
  if(!onRoad)shadow(c,at,y,h*.68,.4+.6*stoop);
  courier(c,t,x,y,h,{evening:true,smile:.54,lean:.61*stoop,gaze:-.39+.68*stoop,wind:.68,stoop,settingDown:true,grasp:1-release,
    held:(ctx,p)=>{
      if(onRoad) {
        const settle=.021*Math.sin((s-.85)*22)*(1-ease(.85,1.31,s));
        groundBag(ctx,at,y,h,settle,ease(1.09,1.44,s));
        return;
      }
      const z=h/200;
      ctx.save();ctx.translate(p.x,p.y);ctx.scale(z,z);
      canvasBag(kit(ctx),.079*Math.sin(7*s)*(1-stoop));
      ctx.restore();
    }});
  asters(c,t,-61,994,819,1.12);
  asters(c,t,1221,1036,511,1.59,485);
  seeds(c,t,13);
}

/** The dart turns across the lens and sheds speed. The first contact is
 * pinned to the same mark as the grip at the end of the banking turn. */
export function catchLetter(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const p=unit((s-.16)/3.49);
  const k=ease(.09,3.76,s),x=sight(f,f.panel?112+94*k:451-27*k,'left',f.panel?46:315);
  const h=(f.panel?1112:1441)+143*k,y=h+71+26*k;
  const sea=586+73*k;
  coast(c,f,sea,-224+62*k);
  lightStation(c,f,1391+36*k,sea+68,1.45+.17*k);
  flock(c,t,851-59*s,153-14*s,1.06,6,-1,'dusk');
  const model:SonOptions={action:'catch',progress:p,wind:.71,
    blink:blink(s,.74,2.39),smile:ease(2.63,3.71,s)*.46,
    speak:.57*reach(s,.72,1.53,1.87,2.8)};
  const mark=sonPose(t,x,y,h,model);
  const pinch=gripPoint(mark.hand,mark.farHand);
  const at=.16+sonCatch*3.49;
  const [u,v]=track(s,[[-.31,2029,336],[.28,1518,206],[.92,1077,123],[1.39,pinch.x-92,pinch.y-104],
    [at,pinch.x,pinch.y]]);
  const bank=ease(.42,1.85,s);
  const slip=ease(1.11,at,s);
  const px=p<sonCatch?u:pinch.x,py=p<sonCatch?v:pinch.y;
  const plane=(ctx:Brush)=>paperPlane(ctx,px,py,mix(318,.125*h,slip),
    -.14+.17*Math.sin(s*4.4)*(1-slip)+.23*ease(.49,.88,p),
    mix(-1.37+.46*Math.sin(5*s),-.58,slip),mix(3.32,.12,bank),true,1);
  if(p<sonCatch)model.gaze={x:px,y:py};
  if(p>sonCatch-.081) model.held=plane;
  son(c,t,x,y,h,model);
  if(!model.held)plane(c);
  const fire=reach(s,1.78,1.95,2,2.46);
  glow(c,px-37,py+11,126,'#ffbd59',.66*fire,.11);
  glow(c,px-37,py+11,35,'#fff3bc',.71*fire);
  seeds(c,t,9);
}

export function breath(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,.21,4.79,.38);
  const sea=528+101*u;
  coast(c,f,sea,-295-73*u);
  windfarm(c,f,sea,109-137*u,.72);
  lightStation(c,f,1514+117*u,sea+97,1.54+.37*u);
  const h=822+433*u,x=sight(f,992+93*u,'right',f.panel?207:320);
  const y=928+679*u;
  landing(f,y,-94+65*u,1.4);
  const p=unit((s-.15)/3.58);
  shadow(c,x,y,h);
  const tilt=ease(2.57,3.91,s),stop=reach(p,0,.21,.59,1);
  keeper(c,t,x,y,h,{facing:-1,action:'breath',progress:p,wind:.69,
    look:-.19+.49*stop+.09*tilt,turn:.25+.28*tilt,
    gaze:{x:143,y:322-48*tilt},smile:.24+.52*tilt,surprise:.37*tilt,
    blink:Math.max(blink(s,.62,2.4,4.12),.62*reach(s,1.61,1.99,2.17,2.52))});
  // The shoulder in the reverse angle is the boy's right shoulder.
  const bx=33-212*u,H=1.41*h;
  son(c,t,bx,y+.15*h,H,{action:'catch',progress:1,wind:.71,
    held:(ctx,a,b)=>{
      const q=gripPoint(a,b);
      paperPlane(ctx,q.x,q.y,.125*H,.09,-.58,.12,true,1);
    }});
  seeds(c,t,19);
}

interface Exchange {
  boy: SonOptions; girl:KeeperOptions; left:number;right:number;
  foot:number;height:number;player:'him'|'her';point:XY;size:number;heading:number;roll:number;
}

/** A single moving prop shared by the two actor rigs. The fingers start
 * to slide in the last 1/6 of his reach. She takes its weight only after
 * the index fingers of both hands have arrived. No screen-space cut. */
export function handover(t:number,s:number,x:number,y:number,h:number):Exchange {
  const p=unit((s-.51)/5.37),touch=.51+sonRelease*5.37;
  const q=unit(.56+(s-touch)/4.11);
  const left=x,right=x+.55*h,foot=y,height=.78*h;
  const who=p<sonRelease;
  // The first crosswind reaches the loose corner as he lets it go.
  // It rolls the wing around the crease, then dies against her palms.
  const age=s-touch;
  const gust=reach(age,-.04,.147,.36,1.46);
  const flutter=gust*(Math.sin(13.83*age)+.241*Math.sin(31.67*age));
  const boy:SonOptions={action:'offer',progress:p,wind:.58+.12*Math.cos(t*1.76),
    blink:blink(s,1.11,4.74,6.52),smile:.36+.43*ease(2.78,5.8,s)};
  const girl:KeeperOptions={action:'take',progress:q,turn:.165,wind:.72+.17*gust,
    surprise:.54-.44*ease(2.57,5.11,s),smile:.27+.24*ease(4.58,5.93,s),
    blink:blink(s,.31,2.16,5.27)};
  girl.look=-.16+.375*ease(1.93,5.31,s);
  const a=sonPose(t,left,foot,h,boy);
  const b=keeperPose(t,right,foot,height,girl);
  const u=gripPoint(a.hand,a.farHand),v=gripPoint(b.hand,b.farHand);
  const point=blend(u,v,ease(touch-.6,touch+.23,s));
  boy.gaze=blend(point,b.eye,ease(touch-.71,touch+1.79,s));
  girl.gaze=blend(a.eye,point,ease(.91,2.28,s));
  return {boy,girl,left,right,foot,height,player:who?'him':'her',point,
    size:mix(.125*h,.154*height,ease(2.1,5.88,s)),
    heading:.09+.06*ease(2.35,4.29,s)+.18*ease(.54,.97,q)+.009*flutter,
    roll:-.58+.1*ease(1.84,4.23,s)-.22*ease(.54,.97,q)+.069*flutter};
}

export function offer(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const u=travel(s,.17,6.51,.21),sea=563+159*u;
  const close=s>2.63 && s<4.97;
  const h=(f.panel?1584:1265)+122*u;
  const x=f.panel?793-.315*h:793-.303*h-71*u;
  const y=h+(f.panel?158+Math.max(0,f.panel.bottom-661)*.72:67);
  const a=handover(t,s,x,y,h);
  const centre:Point=[a.point.x,a.point.y];
  const sun=coast(c,f,close?452+93*u:sea,-312+92*u,close?2960:2281);
  if(!close){
    lightStation(c,f,1588+170*u,sea+32,1.13);
    flock(c,t,591+134*s,104+46*u,1.5,5,1,'dusk');
  }else glow(c,sun.path,sun.sun,367,'#ffb657',.51,.18);
  const paint=(ctx:Brush)=>paperPlane(ctx,...centre,a.size,a.heading,a.roll,.12,true,1);
  c.save();
  if(close) {
    // Follow the shared crease above the form. The recovery form leaves
    // much less headroom for the fingertips and the watch than sign-in.
    const headroom=f.panel?f.panel.top-f.view[1]:0;
    const push=ease(2.63,4.97,s);
    const zoom=f.panel?Math.min(2.49+.16*push,headroom/(139-7*push)):3.46+.16*push;
    const px=f.panel?793:sight(f,819-77*u,'left',324);
    const py=f.panel?f.view[1]+headroom*.507:476;
    c.translate(px,py);c.scale(zoom,zoom);
    c.translate(-centre[0],-centre[1]);
  }
  // One continuous occlusion order while the fingers of both actors
  // overlap. Re-parenting the plane on the release frame pops a thumb.
  a.girl.held=paint;
  a.boy.held=ctx=>keeper(ctx,t,a.right,a.foot,a.height,a.girl);
  son(c,t,a.left,a.foot,h,a.boy);
  c.restore();
  if(!close)seeds(c,t,11);
}
