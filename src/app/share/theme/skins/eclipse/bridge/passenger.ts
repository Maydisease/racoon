import {ease, reach, unit} from '../../../scenery/direction';
import {flight} from './steps';
import {across, Crossing} from './span';

// The small traveller follows the actual stone treads, traversing the turn
// at the foot of the viaduct. Four shorter strides cross the top landing.
// Continue past the bottom edge so the carried light leaves with its owner.
const route = [
  [407,730], [389,730], [372,730], [354,731],
  ...flight.map(([a,b,y],i)=>[a+(b-a)*(.414+.065*Math.cos(.37*i)),y-1.63]),
  [427,1007], [457,1043], [483,1084], [511,1131], [545,1197], [592,1274],
];

function ground(index: number) {
  const n = Math.max(0,Math.min(route.length-2,Math.floor(index)));
  const f = unit(index-n);
  const [x,y] = route[n];
  return [x+(route[n+1][0]-x)*f, y+(route[n+1][1]-y)*f];
}

// One foot stays on the stone for a full stride. The other starts to swing
// after it, touches down on the next tread and only then takes the weight.
function foot(index: number, side: number, speed: number, scale: number) {
  const cycle = (index+(side>0?1:0))%2;
  const start = index-cycle;
  const swing = ease(.46,1.54,cycle);
  const [x,y] = ground(start+2*swing);
  const [cx,cy] = ground(index);
  return [
    (x-cx)*speed/scale+side*2.35,
    (y-cy)*speed/scale-Math.sin(swing*Math.PI)*6.8*speed,
  ] as const;
}

export function passenger(t: number, beat: number, span: Crossing) {
  if(beat<10.08 || beat>32) return;
  const run = ease(26.08,32.48,beat);
  const index = run*31;
  const approach=beat<21.74?across(span,beat):null;
  const [x,y] = approach ? [approach.x,approach.y] : ground(index);
  const scale = approach?.scale ?? Math.min(3.12,1+.00352*(y-730)+.0000036*(y-730)**2);
  const haste = approach?.speed ?? ease(0,1.84,index);
  const stride = approach?.cycle ?? index*Math.PI;
  const raise = reach(beat,20.67,22.56,23.3,24.81);
  const look = reach(beat,20.56,21.54,24.67,26.05);
  const lit = ease(22.73,23.23,beat);
  const flicker = .95+.047*Math.sin(t*14.56)+.038*Math.cos(t*21.45);
  // The traveller has left the frame before the last tread. Let the
  // reflected light leave after the figure, without a cut at the loop.
  const glow = lit*flicker*(1+.26*reach(beat,22.78,23.31,23.36,24.27))*(1-ease(30.48,31.95,beat));
  const face = 2*ease(13.3,17.24,index)-1;
  const lean = .153*haste*face - .043*look;
  const bob = -1.67*Math.sin(stride)**2*haste+.24*Math.sin(t*3.16)*(1-raise);
  // The unlit lantern is raised with both hands for the transfer, then
  // cradled against the coat on the descent.
  const sway = Math.sin(stride+.34)*haste;
  const lampX = (11.68+4.97*raise+1.81*sway)*face;
  const lampY = -24.62-13.1*raise+1.89*sway+bob-4.7*reach(beat,24.4,25.21,25.43,26.54);
  const tilt = -.24*sway+.046*Math.sin(3.57*t)*(1-raise);
  return {
    x,y,scale,index,haste,face,lean,bob,look,glow,raise,sway,lampX,lampY,tilt,
    flameX:x+lampX*scale, flameY:y+lampY*scale,
    left:approach?.left ?? foot(index,-1,haste,scale), right:approach?.right ?? foot(index,1,haste,scale),
  };
}

export type Passenger = NonNullable<ReturnType<typeof passenger>>;
