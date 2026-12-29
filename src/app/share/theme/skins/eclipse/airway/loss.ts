import type {ReelFrame} from '../../../scenery/reel';
import {ease,reach,unit} from '../../../scenery/direction';
import {blink,track,travel} from '../../../scenery/lens';
import {bloom} from '../fire';
import {lerp,mix,offset,Pen,rot,V} from '../hearth/brush';
import {drawBody,locate,marks,Person} from '../hearth/figure';
import {lantern} from '../hearth/lamp';
import {deck,grade,grip,pull,releaseGrip,root,tether} from './snap';
import {quench} from './quench';
import {length} from './tower';

export const drop=28.83;
export const contact=29.31;
export const edge=34.24;
const slide=37.46;
const height=92;
const scale=height/440;
const reachDeck=length-2;

function distance(t:number):number {
  return track(t,[[0,43,0],[2.07,127,0],[4.44,197,0],[6.85,197,0],
    [8.7,172,0],[17.61,167,0],[18.71,171,0],[19.76,204,0],[20.49,198,0],
    [22.72,202,0],[23.91,233,0],[25.56,225,0],[27.79,235,0],[28.98,248,0],
    [30.01,249,0],[31.29,255,0],[33.36,297,0],[35.57,337,0],[36.36,350,0],
    [slide,reachDeck,0],[38.2,429,0]])[0];
}

function roll(t:number):number {
  const flip=ease(slide,38.29,t);
  const rock=.123*Math.sin(3.24*t)+.094*Math.sin(2.16*t);
  return mix(grade(t),rock,flip)-.62*ease(releaseGrip,41.73,t)+.16*ease(41.76,43.32,t);
}
const graspAt=(t:number)=>.673+.302*travel(t,grip,releaseGrip,.24);
function clasp(t:number):V { return tether(t,graspAt(t)); }
// A shallow counter-swing exposes the slipping fingers beside the hood.
// Swing on a circular arc about the hand so the reach stays constant.
const swing=(t:number)=>ease(39.35,40.19,t);
function purchase(t:number):V {
  const run=10+10.53*swing(t);
  return [run,-Math.sqrt(76*76+100-run*run)];
}
function hanging(t:number):V {
  const [x,y]=purchase(t);
  return offset(clasp(t),-x,-y,roll(t));
}
function boots(t:number):V {
  if(t<=slide)return deck(t,-distance(t));
  if(t>=releaseGrip){
    const q=t-releaseGrip;
    return offset(hanging(releaseGrip),-37*q-5*q*q,9*q+82*q*q);
  }
  const q=t-slide;
  const loose=offset(root(t),-3-48*q,3+41*q+99*q*q);
  return lerp(loose,hanging(t),ease(slide+.51,grip,t));
}

function protect(t:number,story:number):Person {
  const walk=reach(t,.04,.79,3.39,4.52);
  const reverse=reach(t,6.97,7.51,8.22,8.94);
  const first=reach(t,pull,19.5,19.91,21.98);
  const brace=reach(t,22.12,23.87,24.64,26.23);
  const stumble=reach(t,26.89,drop,29.6,31.72);
  const chase=reach(t,31.44,33.39,35.82,37.57);
  const loose=ease(slide,38.66,t);
  const lost=ease(28.23,29.76,t);
  const strain=reach(t,27.61,28.83,36.46,37.51);
  const lean=roll(t)+.081*walk-.27*first-.171*brace+.15*stumble+.29*chase+.14*loose+.427*strain;
  const light=1-.26*brace-.11*stumble;
  const lampLower=reach(t,28.08,28.83,29.06,29.57);
  const crouch=.43*first+.74*brace+Math.max(.86*stumble+.48*chase,.73*strain)+.16*loose;
  const look=.61*reach(t,2.6,4.1,5.4,6.43)+.67*reach(t,9.84,12.6,18.05,19.42)
    -.37*first-.74*brace-.92*stumble-1.01*lost+.18*loose;
  const pace=unit(.71*walk+.53*reverse+.43*first+.61*chase+.73*loose);
  const step=(distance(t)-43)/29.44+loose*(t-slide)*2.17;
  const actor:Person={
    t:story,role:'child',height,x:0,y:0,face:-1,pace,step,carry:'both',glow:light,look,
    bend:lean,wind:.31+.94*ease(4.31,7.26,t)+.17*Math.cos(4.71*t),crouch,
    raise:.11+.69*reach(t,2.3,4.06,5.84,7.93)+.32*first-.083*brace,
    blink:blink(t,1.29,4.72,6.12,8.05,10.69,14.46,17.73,19.6,22.87,24.11,26.91,28.34,33.45,36.96,38.76,40.39)
      +.61*reach(t,24.29,24.48,25.03,25.27),
    gaze:.64+.29*lost,worry:.34+.63*ease(5.81,7.16,t),mouth:.46*first+.72*stumble+.77*loose,
    warmth:.6-.19*brace-.32*lost,
  };
  if(lampLower>0) {
    const mark=marks(locate(actor)).wick;
    actor.wick=lerp(mark,[-20.4,-23.6],lampLower);
  }
  if(t<drop){
    const shield=reach(t,22.68,23.48,25.21,26.87);
    if(shield>0){
      const mark=marks(locate(actor)).wick;
      actor.far={kind:'shield',at:offset(mark,-5.4,7.5-20*shield),angle:-.24*shield};
    }
    return actor;
  }
  actor.carry='none';
  actor.glow=0;
  const grab=ease(drop,drop+.49,t);
  const arm=reach(t,29.71,30.33,32.81,33.81);
  const flare=reach(t,34.62,35.53,36.71,37.69);
  const scramble=arm+flare;
  const reachOut=lerp([-16,-16],[-33-6*scramble,-12-7*scramble],grab);
  actor.near={kind:'open',at:lerp(reachOut,[-31,-45+9*Math.sin(4.1*t)],loose),angle:.28+.48*loose};
  let trail=lerp([-26,-16],[12+7*scramble,-21-14*scramble],grab);
  trail=lerp(trail,[11,-72],ease(slide,grip-.19,t));
  if(t>grip-.19&&t<=releaseGrip){
    const gripPoint=clasp(t),foot=boots(t);
    const local=rot(gripPoint[0]-foot[0],gripPoint[1]-foot[1],-roll(t));
    trail=lerp(trail,local,ease(grip-.19,grip,t));
  } else if(t>releaseGrip){
    trail=lerp(purchase(releaseGrip),[12,-76+8*Math.sin(t*6.39)],ease(releaseGrip,releaseGrip+.37,t));
  }
  actor.far={kind:t>=grip&&t<releaseGrip?'hawser':'open',at:trail,
    angle:mix(1.07,-1.97,ease(slide,grip,t))-.18*reach(t,39.35,40.19,releaseGrip,releaseGrip+.47),
    bend:t<slide?1:-1};
  if(actor.far.kind==='hawser') {
    // A taut stay runs through the hand while the child swings below it.
    // Project its tangent into the same rolling frame as the fingertips.
    const k=graspAt(t),before=tether(t,k-.004),after=tether(t,k+.004);
    const tilt=Math.atan2(before[0]-after[0],after[1]-before[1])-roll(t);
    actor.far.cable={radius:3.35,tilt,suspended:true};
    actor.far.pressure=(.46+.54*ease(grip,grip+.16,t))*(1-ease(releaseGrip-.48,releaseGrip,t));
  }
  // The lantern can outrun the grasp. Clamp the wrist to the actor's
  // shoulder circle instead of stretching the sleeves after it.
  const rig=locate(actor);
  for(const [hand,side] of [[actor.near,-1],[actor.far,1]] as const){
    const shoulder=offset(rig.hip,25*side,18-rig.chest,rig.bend);
    const angle=hand.angle??0;
    const wrist=offset(rig.local(hand.at),-16,0,angle);
    const d=Math.hypot(wrist[0]-shoulder[0],wrist[1]-shoulder[1]);
    if(d>141)hand.at=rig.world(offset(lerp(shoulder,wrist,141/d),16,0,angle));
  }
  return actor;
}

interface Candle {
  wick:V;angle:number;heat:number;
}
function dim(t:number):number {
  const sputter=reach(t,29.05,29.42,29.51,29.78)*.51+reach(t,30.38,30.66,30.87,31.06)*.39;
  return (.89-sputter)*(1-ease(31.07,31.81,t))*(.95+.05*Math.cos(21.31*t));
}

// The lower support changes on each quarter-turn. Use the convex rim, cap,
// wire handle and three feet, so the lantern never rolls through the planks.
const rim=[[-45,-48],[45,-48],[48,24],[-48,24],[-34,38],[34,38],
  [-18,42],[18,42],[-9,-89],[9,-89],[0,-94],[48,-41],[-48,-41]];
/** Horizontal rim offset and supported wick height in deck coordinates.
 * The splash starts on the touching corner, not at the centre of the lamp. */
export function rimSupport(angle:number):V {
  const s=Math.sin(angle),c=Math.cos(angle);
  let h=0,dx=0;
  for(const [x,y] of rim){
    const v=x*s+y*c;
    if(v>h){h=v;dx=x*c-y*s;}
  }
  return [dx*scale,-h*scale-2.67];
}

function tumble(t:number,start:V,tip:number):Candle{
  const distance=(length+start[0]);
  const roll=Math.min(t,edge)-drop;
  const q=roll/(edge-drop),d=distance*(q*.31+q*q*.69);
  const progress=ease(drop,contact,t);
  const a=tip-d*.069*ease(drop,contact+.43,t);
  const localY=mix(start[1],rimSupport(a)[1],progress*progress)
    -5.2*reach(t,contact,contact+.12,contact+.16,contact+.34)
    -2.91*reach(t,31.15,31.37,31.51,31.77);
  const floor=deck(Math.min(t,edge),start[0]-d,localY);
  const angle=a+grade(Math.min(t,edge));
  if(t<edge)return {wick:floor,angle,heat:dim(t)};
  // A gust below the lip sends the light casing sideways before the fall.
  const [dx,dy]=track(t,[[edge,0,0],[35.38,-87,55],[36.93,-162,157],[38.58,-188,239],
    [40.9,-182,451],[41.82,-197,589],[44.64,-323,1374]]);
  return {wick:offset(floor,dx,dy),angle:angle-2.83*(t-edge),heat:0};
}

export function loss(f:ReelFrame){
  const t=f.time;
  const person=protect(t,f.seconds);
  const body=locate(person),a=roll(t),foot=boots(t);
  const initial=t<drop?body:locate(protect(drop-1e-6,f.seconds-t+drop));
  const w=marks(initial).wick;
  const start:V=[w[0]-distance(drop),w[1]];
  const tumbling=(time:number)=>tumble(time,start,-initial.tilt);
  const candle=t<drop?{wick:offset(foot,...w,a),angle:a-initial.tilt,heat:initial.glow}
    :tumbling(t);
  const head=offset(foot,...marks(body).head,a);
  return {body,a,foot,candle,head,tumbling};
}

export function rolling(p:Pen,f:ReelFrame,st:ReturnType<typeof loss>):void {
  const {a,foot,candle,body}=st;
  const t=f.time,c=p.ctx;
  if(t<slide){
    p.begin(...foot,1,a);
    p.pool(0,-1.8,31,4.31,'#0f0b19c6','#140e1800');
    p.pool(0,-2.54,21.2,1.9,'#0a071ad6','#140e1800');
    p.end();
  }
  quench(p,t,st.tumbling);
  p.begin(...foot,1,a);
  drawBody(p,body);
  p.end();
  if(t<drop)return;
  const {wick,heat,angle}=candle;
  p.begin(...wick,scale,angle,-1);
  lantern(p,f.seconds,heat);
  p.end();
  if(t<edge)bloom(c,...wick,42,heat*.35);
}
