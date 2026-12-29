import {foregroundPose, pose, project, reach, SafeFrame} from '../../scenery/direction';

export const release = 1.43;
export const contact = 5.57;
export const catchTime = 21.37;
export const bay = [1250,471] as const;

/** A pitched throw, a long look out to sea, then reaching up to catch the
 * returning letter. Angles are relative to the torso, in the drawing plane. */
function gesture(t: number, beat: number, gust: number) {
  const windUp = reach(beat,.07,.94,1.07,release);
  const throwArm = reach(beat,1.02,1.51,1.74,3.32);
  const follow = reach(beat,release,1.91,2.38,3.32);
  const wait = reach(beat,1.84,3.32,17.84,19.16);
  const shield = reach(beat,8.81,10.04,12.46,14.08);
  const wave = reach(beat,14.5,15.43,17.12,18);
  const receive = reach(beat,18.28,20.97,catchTime,23.33);
  const read = reach(beat,21.48,23.28,23.79,25.61);
  const keep = reach(beat,22.58,24.43,27.23,30.96);
  const link = reach(beat,22.32,24.23,28.52,30.02);
  const memory = reach(beat,21.77,24.38,26.23,28.77);
  const look = reach(beat,1.03,2.09,18.55,21.86);
  const tilt = -.136*windUp + .279*throwArm - .144*gust + .14*receive + .119*read - .086*keep;
  const body = pose(350,733, 1.87*throwArm - 1.13*gust, .38*Math.sin(2.65*t)+1.4*windUp, 1, tilt);
  const head = -.31*look + .39*read + .08*windUp + .06*Math.sin(2.14*t)
    - .215*reach(beat,23.51,24.58,26.88,27.75) + .24*reach(beat,27.65,28.84,29.07,30.65);
  // The hand does not slide on a straight line between poses. First the
  // shoulder leads, then the elbow straightens and the wrist snaps forward.
  const upper = .913 - windUp*.94 - throwArm*1.69 + follow*.85 + wait*.49
    - shield*1.94 - wave*2.21 - receive*1.56 + read*.022 + keep*.37 + .034*Math.sin(2.71*t);
  const lower = -.517 - windUp*1.22 - throwArm*.39 + follow*.46 + wait*1.89
    - shield*3.53 - wave*(2.94+.5*Math.sin(t*8.65)) - receive*.61 - read*.36 + keep*1.53;
  const elbowX = 357.65 + 15.97*Math.cos(upper);
  const elbowY = 708.55 + 15.97*Math.sin(upper);
  const handX = elbowX + 15.72*Math.cos(lower);
  const handY = elbowY + 15.72*Math.sin(lower);
  const [gripX,gripY] = project(body,handX,handY);
  const pitch = -.15 - .28*windUp - .35*throwArm + .17*receive + .31*read + 1.21*keep + .025*Math.sin(t*3.43);
  // The boy offers his empty hand to the person in the drawing. Both
  // wrists share this anchor for as long as the memory holds.
  const leftAngle = .13*throwArm + gust*.36 - .12*read + link*.821;
  const foreAngle = .23*throwArm + windUp*.16 + gust*.29 + link*.72;
  const ex = 339-15.2*Math.sin(leftAngle), ey = 710+15.2*Math.cos(leftAngle);
  const lx = ex-15.6*Math.sin(foreAngle), ly = ey+15.6*Math.cos(foreAngle);
  const clasp = project(body,lx,ly);
  return {body, head, upper, lower, elbowX, elbowY, handX, handY, gripX, gripY, pitch, wave, throwArm, read,
    leftAngle, ex, ey, lx, ly, link, memory, clasp};
}

export function flight(seconds: number, extra: number) {
  const beat = seconds%34;
  const breath = Math.sin(seconds*.78);
  const recoil = reach(beat,6.19,7.54,7.61,9.12);
  const surge = reach(beat,7.28,9.46,10.08,13.95);
  const raised = reach(beat,7.58,12.48,19.64,30.03);
  // Lift the lowest point out of the water first. A delayed change in
  // attitude carries the exposed decks past the cloudbank.
  const tilt = reach(beat,7.93,13.12,18.34,29.91);
  const dx = -116*tilt - 8.3*surge + 3.25*breath;
  const dy = 8.4 + 26.5*recoil - 224*raised - 17.4*surge + 3.7*breath;
  const yaw = .346*tilt + .012*surge + .004*Math.sin(seconds*.69);
  const distant = pose(1260+extra,705, dx,dy, 1.032 + .053*raised + .033*recoil, yaw);
  return {distant,tilt,breath,recoil,surge,raised};
}

export function seaShot(seconds: number, extra: number, safe?: SafeFrame) {
  const beat = seconds%34;
  const charge = reach(beat,contact,7.38,8.31,10.73);
  const {distant,tilt,breath,recoil,surge,raised} = flight(seconds,extra);
  const power = reach(beat,contact,6.21,21.86,28.01);
  const blaze = reach(beat,7.07,8.41,8.72,11.29);
  const sunset = reach(beat,6.56,11.61,22.11,30.96);
  const gust = reach(beat,8.38,10.45,11.14,14.17);
  const wind = .22 + .114*Math.sin(1.42*seconds) + .07*Math.sin(3.1*seconds)
    + gust*1.19 + .34*reach(beat,.21,1.67,1.72,2.74);
  const close = reach(beat,0,1.38,1.5,4.62) + reach(beat,17.69,21.82,23.72,29.62);
  const shore = reach(beat,20.47,24.42,26.22,31.56);
  const headroom = Math.max(0,Math.min(147,323-(safe?.top ?? 992)));
  const sideCrop = Math.max(0,Math.min(.68,((safe?.crop ?? 0)-61)*.007));
  const waveRoom = reach(beat,20.47,23.87,28.79,31.56);
  const near = foregroundPose(safe,306-77*waveRoom,401,350,781,
    22*close - 41*surge - 17*raised + 3*breath + 41*shore,
    13*close + 7*gust + 2.4*breath + 16*shore, 1.081 + .608*close + .11*gust + .012*breath + (1.07-sideCrop)*shore);
  const [jointX,jointY] = project(distant,1095+extra,572);
  const rear = pose(1088+extra,582, jointX-1088-extra, jointY-582,
    1.024 + .052*recoil, .13*tilt);
  const [tipX,tipY] = project(distant,1260+extra,705);
  const gestureNow = gesture(seconds,beat,gust);
  const hand = project(near,gestureNow.gripX,gestureNow.gripY);
  const dock = project(distant,bay[0]+extra,bay[1]);
  const landing = reach(beat,25.61,29.33,29.73,33.67);
  return {
    seconds,beat,extra,safe,near,distant,rear,wind,charge,recoil,raised,surge,gust,power,blaze,landing,headroom,
    ...gestureNow,hand,dock,
    light: {charge, surge, raised, power, blaze, sunset, tipX:tipX-extra, tipY, wind, landing, beat},
  };
}

export type SeaShot = ReturnType<typeof seaShot>;
