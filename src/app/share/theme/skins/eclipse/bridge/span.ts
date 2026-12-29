import {ease, Pose, project, reach} from '../../../scenery/direction';
import {spanOffset} from '../../../scenery/stage';

// The two fractured ends belong to different moving cels. Join them
// in stage space. The child's contact foot and the arch use the same
// interpolated height, even as the camera moves in for the handover.
export function crossing(near: Pose, distant: Pose, extra: number) {
  const [x,y] = project(near,431,730);
  // The broken edge is just inside the elastic portion of the skyline.
  const [end,bottom] = project(distant,989+spanOffset(989,extra),771);
  const width = end-x, drop = bottom-y;
  return {x,y,width,drop,near,distant,extra};
}

export type Crossing = ReturnType<typeof crossing>;

/** Walk from under the gate to the last stone by the fire.
 * Distances shrink towards the far bank. Tempo remains unchanged. */
export function across(span: Crossing, beat: number) {
  const {x,y,width,drop,near,distant,extra} = span;
  // First pass the line of torchbearers. Wait at the broken end for the
  // last stone to settle before committing to the crossing.
  const approach = ease(10.08,13.91,beat);
  const run = ease(14.37,21.74,beat);
  const travel = .62*run+.38*run*run;
  const f = 1 - travel;
  const ratio = f*f;
  const pavement = 1366-334*approach;
  const start = (pavement-989+spanOffset(pavement,extra)-spanOffset(989,extra))*distant[0];
  const finish = 24*near[0];
  const offset = width*f + start*ratio - finish*(1-f)**2;
  const v = Math.min(1,Math.max(0,offset/width));
  const wx = x+offset, wy = y+drop*v-9*(1-approach)*distant[0];
  const scale = (near[0]*(1-v)+(.51+.171*approach)*distant[0]*v)/near[0];
  const speed = reach(approach,0,.11,.89,1) + reach(run,0,.09,.94,1);
  const cycle = (16*approach+run*35)*Math.PI;
  const leg = (side:number) => [
    side*(2.35+8.8*Math.cos(cycle)*speed),
    Math.min(0,Math.sin(cycle)*side)*6.24*speed,
  ] as const;
  return {
    x:(wx-near[2])/near[0],y:(wy-near[3])/near[0],scale,
    left:leg(-1), right:leg(1), speed, cycle,
  };
}
