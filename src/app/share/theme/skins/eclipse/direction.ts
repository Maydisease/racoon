import {passenger} from './bridge/passenger';
import {crossing} from './bridge/span';
import {foregroundPose, pose, project, reach, SafeFrame} from '../../scenery/direction';

/** The same gust drives the standard, the hand shielding the wick and the
 * birds. The second gust reaches the bridge after the sun breaks through. */
export function eclipseShot(seconds: number, extra: number, safe?: SafeFrame) {
  const beat = seconds % 32;
  const hit = reach(beat, .18, 1.84, 2.15, 3.76);
  const blast = reach(beat, 14.08, 15.8, 16.1, 19.86);
  const wind = .21 + .08 * Math.sin(seconds * 2.3) + hit * 1.12 + blast * 1.36;
  const close = reach(beat, .04, 3.92, 4.85, 10.4);
  const pull = reach(beat, 6.08, 10.92, 12.1, 16.42);
  const breath = Math.sin(.63 * seconds);
  const intimate = reach(beat,17.75,22.14,24.78,29.94);
  const follow = reach(beat,25.78,28.96,29.57,31.89);
  // As the child runs through the middle, tilt down far enough to see
  // the hood below the actual form, including the longer recovery form.
  const dip = Math.min(155,Math.max(0,(safe?.bottom ?? 0)-644))*reach(beat,11.62,16.32,19.69,22.54);
  const descent = reach(beat,26.15,28.66,29.32,30.34);
  const near = foregroundPose(safe,291-144*descent,418,331,728,
    39*close - 32*pull + 4*breath - 61*intimate+38*follow,
    21*close + 6*blast - 5*pull+29*intimate-33*follow+dip,
    1.053 + .435*close + .083*pull + .105*blast + .012*breath + 1.21*intimate + .22*follow);
  const distant = pose(1250 + extra, 747, -20*pull - 4*breath,
    6*close + 8*pull + .92*dip, 1.026 + .11*pull + .024*close + .008*breath);

  // Under totality the upper city sinks behind the intact causeway. The
  // lower arch remains on bedrock while the great upper spurs break free.
  const sink = reach(beat,.35,4.59,7.19,12.42);
  const rise = reach(beat,8.41,15.93,17.01,28.34);
  const strain = reach(beat,8.37,9.15,9.56,11.33);
  const rupture = reach(beat,7.58,11.41,13.58,18.49);
  const shudder = strain*Math.sin(seconds*24.99)+blast*Math.sin(seconds*19.7)*.4;
  const rear = pose(1390+extra,410,
    47*sink+8*rise+1.09*shudder, 32*sink-42*rise+2.1*shudder+.21*dip,
    1.026+.09*sink+.069*rise+.031*pull, -.099*sink+.104*rise);

  // A moment of doubt when no one answers, then the arm straightens again.
  const lift = reach(beat, 2.84, 4.04, 19.63, 21.98)
    - .245 * reach(beat, 4.39, 6.11, 6.32, 7.19);
  const ignite = reach(beat, 2.23, 2.99, 22.69, 24.81);
  const flare = reach(beat, 2.47, 3.05, 3.09, 3.65) + reach(beat, 6.34, 6.92, 7.25, 8.46);
  const strength = (.09 + ignite * .91 + flare * .32) * (1 - .77 * hit);
  const flicker = .94 + .055*Math.sin(seconds*15.1) + .032*Math.sin(seconds*29.5);
  const spent = reach(beat,22.78,23.57,30.26,31.94);
  const fire = strength*flicker*(1-.44*reach(beat,21.02,22.57,24.71,27.63))*(1-spent);
  const bend = reach(beat, .66, 1.84, 2.42, 3.58) + blast * .41;
  const kneel = reach(beat,20.1,22.39,24.45,26.65);
  const gift = reach(beat,21.17,22.7,23.26,24.83);
  const farewell = reach(beat,26.85,28.33,29.63,31.71);
  const turn = .37*bend - .082*lift + .012*Math.sin(seconds*2.24) + .242*kneel+.143*farewell;
  const body = pose(329, 706, 3*bend-.81*kneel,
    7*bend+Math.sin(seconds*2.24)*.75+12.75*kneel, 1, turn);
  let shoulder = 1.16 + .13*bend - 1.85*lift + .13*farewell;
  let forearm = -.06 - .45*bend - 1.18*lift + .91*farewell;
  let angle = -.85 - lift*.54 - turn + .05*Math.sin(seconds*2.26)+1.68*farewell;
  const span = crossing(near,distant,extra);
  const child = passenger(seconds,beat,span);
  if (child && gift>0) {
    // Solve the two rigid bones from the lantern back to the shoulder.
    // Keep the elbow below the wrist while the hot end dips over the wick.
    const pitch = .324;
    const targetX = child.flameX - 26*Math.cos(pitch)-body[2];
    const targetY = child.flameY - 26*Math.sin(pitch)-body[3]-2.5;
    const dx = targetX*body[0]+targetY*body[1]-337;
    const dy = targetY*body[0]-targetX*body[1]-667;
    const d = Math.max(1.21,Math.min(30.38,Math.hypot(dx,dy)));
    const theta = Math.atan2(dy,dx);
    const upper = theta+Math.acos((d*d+15.8**2-14.6**2)/(2*d*15.8));
    const lower = theta-Math.acos((d*d+14.6**2-15.8**2)/(2*d*14.6));
    shoulder += (upper-shoulder)*gift;
    forearm += (lower-forearm)*gift;
    angle += (pitch-turn-angle)*gift;
  }
  const elbowX = 337 + Math.cos(shoulder)*15.8, elbowY = 667 + Math.sin(shoulder)*15.8;
  const handX = elbowX + Math.cos(forearm)*14.6, handY = elbowY + Math.sin(forearm)*14.6;
  const stick = pose(0, 0, handX, handY, 1, angle);
  const [x,y] = project(stick, 26, 0);
  const [wickX,wickY] = project(body, x, y);
  const sunless = reach(beat, .06, 2.66, 12.9, 16.71);
  const morning = reach(beat, 13.35, 16.7, 19.28, 26.8);
  const crown = reach(beat, .07, .65, .72, 1.29) * .47 + reach(beat, 13.71, 15.06, 15.33, 17.92);
  const chorus = reach(beat, 7.26, 13.89, 21, 29.2);
  return {
    seconds, extra, near, distant, rear, rise, sink, strain, beat, wind, fire, lift, bend, body, child, span, kneel, gift,
    elbowX, elbowY, handX, handY, stick, hit, blast, farewell,
    light: {beat, rupture, rise, sink, strain, sunless, morning, crown, chorus, wind, closeIn: close, wickX, wickY, fire,
      lanternX:child?.flameX??0, lanternY:child?.flameY??0,
      lantern:child?.glow??0, lampScale:child?.scale??1},
  };
}

export type EclipseShot = ReturnType<typeof eclipseShot>;
