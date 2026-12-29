import type {ReelFrame} from '../../../scenery/reel';
import {ease,reach} from '../../../scenery/direction';
import {blink,sight,track,travel} from '../../../scenery/lens';
import {approaching} from '../hearth/crowd';
import {ruins} from '../hearth/arch';
import {steam} from '../hearth/bread';
import {lerp,mix,offset,Pen,V} from '../hearth/brush';
import {actor,blocking,lens} from '../hearth/stage';
import {locate,Person} from '../hearth/figure';
import {raven} from '../descent/raven';

/** No light, including in the close shot. A last strand of smoke is
 * carried sideways by the breath and curls back when the child stops. */
function smoke(p:Pen,wick:V,z:number,t:number,blow:number) {
  p.begin(...wick,z);
  const s=new Path2D();
  for(let i=0;i<39;i++) {
    const a=i/38;
    const delay=t-a*.71;
    const bend=41*(blow*.49+.51*reach(delay,41.37,41.79,42.21,42.9));
    const offset=4.3*Math.sin(a*9-delay*3.6)+3.42*Math.sin(a*18-delay*4.38);
    s.lineTo((bend+offset)*a,-1-91*a+6*a*blow);
  }
  p.line(s,p.wash(-89,-4,'#f8e6ff00','#e8d8e15d','#f1f1eb3f'),3.2);
  p.line(s,p.wash(-93,1,'#e5ecf700','#e6edffbe','#fffce575'),.87);
  steam(p,12*blow,-31,.36,t,1,false);
  p.end();
}

function scramble(p:Pen,f:ReelFrame) {
  const t=f.time;
  const rise=ease(35.81,36.86,t);
  const sink=ease(38.14,39.91,t);
  const run=reach(t,36.52,36.94,37.63,38.26);
  const u=travel(t,36.53,38.27,.28);
  const cr=.85*(1-rise)+.68*sink;
  const inspect=ease(38.22,39.84,t);
  const x=sight(f,211+168*u,'left',f.panel?322:192);
  const gs=1.28+.13*rise;
  lens(p,711+83*u,498,1.13);
  ruins(p,f,t-48);
  p.end();
  const [wx,wy]=track(t,[[35.84,172,-57],[36.98,118,-161],[37.92,115,-143],[38.61,142,-128],[39.91,172,-136]]);
  const wick:V=[x+gs*(wx+14*run*Math.cos(u*9)),889+gs*(wy-8*run*Math.sin(u*13))];
  const a:Person={x,y:889,height:440*gs,role:'child',t:t-48,carry:'handle',
    wind:.92,worry:.62+.32*inspect,crouch:cr,bend:.16-.11*rise+.071*sink,
    blink:blink(t,36.37,37.98,39.31),pace:run*.81,look:.09-.93*inspect,gaze:.14-.45*inspect,
    step:u*3.53+.57,mouth:.46-.39*rise+.16*inspect,glow:0,warmth:.053,wick};
  const r=locate(a);
  const base=r.world(r.onLamp(23,35)),handle=r.world(r.handle);
  const under=lerp([x+31,891-gs*(129-63*cr)],base,ease(37.69,38.51,t));
  a.far={at:under,kind:inspect>.04?'support':'rest',angle:.78-.94*inspect};
  a.near={at:lerp(handle,r.world(r.onLamp(-25,37)),ease(38.71,39.57,t)),
    kind:t<38.94?'grasp':'support',angle:.83-1.06*inspect};
  actor(p,a,true);
  steam(p,wick[0],wick[1]-63,.64,t-48,.91*inspect,false);
  const [rx,ry]=track(t,[[35.82,1685,197],[36.79,1202,503],[37.94,944,851],[38.12,941,853]]);
  const settle=ease(37.44,38.21,t);
  raven(p,{x:rx,y:ry,face:-1,t,tag:1,look:.81*inspect,scale:.91+.32*u,
    lift:1-settle,beat:.71,phase:t*10.31,angle:-.53*(1-settle),call:reach(t,38.39,38.55,38.78,38.94)});
  lens(p,711+83*u,498,1.13);
  f.blit(2);p.end();
}

function breathe(p:Pen,f:ReelFrame) {
  const t=f.time;
  const open=reach(t,40.18,41.22,42.83,43.71);
  const air=reach(t,41.34,41.73,42.29,42.86);
  const brace=reach(t,41.02,41.53,42.54,43.41);
  const u=travel(t,39.87,43.79);
  lens(p,771-31*u,557,1.71+.13*u);
  ruins(p,f,t-48);
  p.end();
  const gap=f.panel?f.panel.left-f.view[0]:0;
  const z=f.panel?Math.max(.93,Math.min(3.16,gap/237)):4.19;
  const headX=f.panel?f.panel.left-z*(173-6*u):sight(f,376+31*u,'left',184);
  const x=headX-z*93;
  const y=(f.panel ? 438 : 321)+z*197;
  const wick:V=[x+z*(190-9*brace),y-z*(108+11*brace)];
  const a:Person={role:'child',t:t-48,x,y,height:z*440,carry:'both',wick,lid:-open,crouch:.73,
    bend:.094+.037*brace,glow:0,wind:.76+.38*air,worry:.79+.21*u,blink:Math.max(blink(t,40.23,43.31),.79*air),
    mouth:.05+.37*air,gaze:-.51,look:-.77+.48*brace,warmth:.046,tear:.29*ease(42.63,43.67,t)};
  const r=locate(a);
  // The far hand flicks the cap up by its lip, then comes back to the
  // base as the hinge completes the arc. The near palm takes the weight.
  const lip=offset([44,-47],-86,1,1.78*open);
  const here=r.world(r.onLamp(...lip)),home=r.world(r.onLamp(16,34));
  const guide=reach(t,39.86,40.21,40.81,41.46);
  a.far={at:lerp(home,here,guide),kind:guide>.62?'pinch':'support',angle:-.13-.45*open};
  a.near={at:r.world(r.onLamp(-16,37)),kind:'support',angle:-.19};
  actor(p,a);
  smoke(p,wick,z,t,air);
}

function empty(p:Pen,f:ReelFrame) {
  const {left}=blocking(f);
  const t=f.time-48;
  const pull=1-travel(t,-4.26,-.11,.34),cold=reach(t,-3.71,-3.08,-2.56,-1.41);
  const help=ease(-2.97,-.08,t);
  lens(p,771-157*pull,498+121*pull,1.05+.41*pull);
  ruins(p,f,t,13*pull);
  if(help>0) approaching(p,f,t,1252+79*(1-help),56*help,.34*help);
  const child:Person={role:'child',t,x:297+.72*left,y:911,height:596,
    crouch:.79-.11*pull,bend:.065+.058*cold,glow:0,warmth:.035,
    wind:.97-.27*pull,worry:.9,look:-.46-.35*pull,gaze:-.18,
    blink:Math.max(blink(t,-1.94),cold),mouth:.07+.13*cold,raise:.072+.17*pull,
    tear:.13+.38*cold,tearFlow:.39*ease(-3.64,-1.72,t)};
  const {wick}=actor(p,child,true);
  steam(p,wick[0]-3,wick[1]-54,.64,t,.89,false);
  if(t<-.09) {
    const [x,y]=track(t,[[-4.4,941,857],[-3.08,941,854],[-2.41,894,766],[-1.24,663,373],[-.14,863,-229]]);
    const wings=ease(-3.25,-2.48,t);
    raven(p,{x,y,t,scale:mix(1.17,.52,wings),face:-1,lift:wings,tag:1,
      look:.61-.92*wings,beat:.92,phase:t*10.27,angle:.37*wings,call:reach(t,-3.93,-3.78,-3.36,-3.14)});
  }
  f.blit(2);p.end();
}

export function ashes(p:Pen,f:ReelFrame) {
  if(f.time<39.87) scramble(p,f);
  else if(f.time<43.78) breathe(p,f);
  else empty(p,f);
}

