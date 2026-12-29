import type {Brush} from './paint';
import type {ReelFrame} from './reel';
import {ease,unit} from './direction';

export type Point=[number,number];
export type Mark=readonly [number,number,number];

export function between(a: number,b: number,k: number) { return a+(b-a)*k; }

/** Position a detail in the clear area of the live window. For an
 * unobstructed projection, retain the original framing of the paper. */
export function sight(f: ReelFrame, x: number, side: 'left'|'right', margin=0) {
  const [first,,width]=f.view;
  const end=first+width;
  const panel=f.panel;
  if(!panel) return Math.max(first+margin,Math.min(end-margin,x));
  const lo=side==='left'?first:panel.right,hi=side==='right'?end:panel.left;
  const d=Math.min(margin,(hi-lo)*.5);
  return Math.min(hi-d,Math.max(lo+d,x));
}

/** Project a mark through a single optical centre. Use the same move on
 * the actor and all the geometry supporting the actor. */
export function aim(c: Brush,x: number,y: number,px: number,py: number,scale: number,roll=0) {
  c.translate(px,py);
  if(roll) c.rotate(roll);
  c.scale(scale,scale);
  c.translate(-x,-y);
}

/** Shape-preserving Hermite interpolation. Accelerate away from the first
 * mark, pass through intermediate marks and come to rest at the last.
 * A local extremum stops only its own axis, never the whole movement. */
function slope(a: Mark | undefined,b: Mark,d: Mark | undefined,index: 1|2) {
  if(!a||!d) return 0;
  const v=(b[index]-a[index])/(b[0]-a[0]);
  const w=(d[index]-b[index])/(d[0]-b[0]);
  return v*w<=0 ? 0 : 2*v*w/(v+w);
}
export function track(t: number,marks: readonly Mark[]): Point {
  let i=0;
  while(i+2<marks.length && marks[i+1][0]<t) ++i;
  const a=marks[i],b=marks[i+1],d=b[0]-a[0];
  const x=unit((t-a[0])/d), y=1-x;
  const axis=(n: 1|2)=>
    between(a[n],b[n],x*x*(3-2*x))+
      d*x*y*(slope(marks[i-1],a,b,n)*y-slope(a,b,marks[i+2],n)*x);
  return [axis(1),axis(2)];
}

/** Linear travel with smooth, finite acceleration and braking zones. */
export function travel(t: number,start: number,end: number,ramp=.18) {
  const u=unit((t-start)/(end-start));
  const r=Math.min(.5,Math.max(.0001,ramp));
  const area=(v: number)=>r*(v*v*v-.5*v*v*v*v);
  if(u<r) return area(u/r)/(1-r);
  if(u>1-r) return 1-area((1-u)/r)/(1-r);
  return (u-r*.5)/(1-r);
}

export function blink(t: number,...at: number[]) {
  let closed=0;
  for(const q of at) closed=Math.max(closed,ease(q-.082,q,t)-ease(q+.013,q+.122,t));
  return closed;
}
