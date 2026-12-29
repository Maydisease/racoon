import {Brush, randomStream} from '../../scenery/paint';
import {ease, project, reach} from '../../scenery/direction';
import {spanOffset} from '../../scenery/stage';
import {bay, flight, SeaShot} from './direction';
import {paperPlane} from './letter';

// The first letters spill down the face of the ship. The upstroke lifts
// the nearer ones over our heads, leaving the marked reply flying alone.
const rng = randomStream(82364);
const letters = Array.from({length:118},(_,i)=>{
  const close = i>=104;
  const low = i>=76 && !close;
  const right = i%4===2 || i%11===5;
  const launch = close ? 12.89+rng()*1.65 : 12.16+rng()**.81*3.2;
  const speed = close ? 2.78+rng()*.67 : 3.71+rng()*2.18;
  const end = right ? 1770+rng()*620 : -210-rng()*343;
  const y = close ? -156+rng()*708 : low ? 564+rng()*324 : 340+rng()*401;
  const sweep = (right ? .82 : 1)*(.56+rng()*.87);
  const size = close ? 64+rng()*75 : low ? 33+rng()*44 : 6.7+rng()**2*30.1;
  const side = right ? 1 : -1;
  return {launch,speed,end,y,sweep,size,side,close,low,
    lane:rng()*2-1,seed:rng()*6.28,dx:36*rng()-18};
}).sort((a,b)=>a.size-b.size);

export function scatter(ctx: Brush, {seconds,beat,extra}: SeaShot) {
  if(beat<12.16 || beat>21.4) return;
  ctx.save();
  for (const {launch,speed,end,y,sweep,size,side,close,low,lane,seed,dx} of letters) {
    const u = (beat-launch)/speed;
    if(u<=0 || u>=1) continue;
    const start = flight(seconds-beat+launch,extra).distant;
    const [px,py] = project(start,bay[0]+extra+dx,bay[1]+lane*7);
    const wind = (beat-launch)*2.48+seed;
    const turn = Math.sin(u*Math.PI);
    const xDest = end+spanOffset(end,extra);
    const ax = (xDest-px)*u*(.36+.64*u);
    const dxWind = (lane*97-30)*turn+23*Math.sin(wind)*turn;
    const x = px+ax+dxWind;
    const dive = (201+lane*126)*sweep + (low ? 93 : 0);
    const climb = close ? 236 : 53;
    const bob = Math.sin(beat*2.4+seed+u*5.21);
    const h = py+(y-py)*u + turn*(dive-climb*ease(.21,.82,u)+37*bob);
    if(x< -190 || x>1790+extra || h< -120 || h>1105) continue;
    const dX = (xDest-px)*(.36+1.28*u);
    const dY = y-py+Math.PI*Math.cos(u*Math.PI)*(dive-climb*ease(.21,.82,u))
        + turn*(Math.cos(beat*2.4+seed+u*5.21)*156 - climb*2.11*reach(u,.15,.41,.68,.83));
    const pitch = Math.atan2(dY, dX);
    // The same folded model is projected at every depth. With distance it
    // reduces to little more than two pieces of ivory against the sky.
    const yaw = side*(.55*Math.cos(wind)+.16*lane);
    const roll = .63+Math.sin(wind+1.4*lane)*.62+turn*.21;
    const scale = close ? 6+size*Math.pow(u,1.65) : 4+size*u;
    ctx.globalAlpha = reach(u,0,.043,.924,1)*(close ? .992 : .93);
    paperPlane(ctx,x,h,scale,pitch,roll,yaw,false);
  }
  ctx.restore();
}
