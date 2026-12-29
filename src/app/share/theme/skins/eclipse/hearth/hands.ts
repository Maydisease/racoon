import {unit} from '../../../scenery/direction';
import {ink, joint, lerp, offset, Pen, pigment, V} from './brush';
import type {Rig} from './figure';

import {articulated, Cable, Hold, skinTones, wristDepth} from './gesture';
export type {Hold} from './gesture';
export interface Gesture {
  /** Palm centre in stage coordinates, or fingertip contact point for a pinch. */
  at: V;
  kind: Hold;
  /** Angle relative to the character's forward direction. */
  angle?: number;
  bend?: number;
  /** Contact may be set before the palm closes. */
  pressure?: number;
  /** Geometry stays in stage coordinates until the wrist turns. */
  cable?: Cable;
  /** Sequence-specific guide in the same coordinates as at. */
  elbow?: V;
  guide?: number;
}

export function inPalm(g:Gesture,scale:number,face:number):Cable|undefined {
  return g.cable && {...g.cable,radius:g.cable.radius/scale,tilt:g.cable.tilt*face-(g.angle??0)};
}

const seam = '#2c1018';

/** Stretch marks and compressed folds belong to opposite sides of the
 * elbow. Their lengths follow the bend, even when the arm reverses. */
function crease(p:Pen,turn:number,forearm:boolean,rim:string) {
  const crush=unit((Math.abs(turn)-.04)/1.64);
  if(crush<.012)return;
  p.begin(0,0);
  p.ctx.globalAlpha*=Math.sqrt(crush);
  p.ctx.scale(1,turn>0?1:-1);
  if(forearm) {
    p.shape('M-11-14Q-2-23 28-18Q10-17 6-14L13-15Q-2-13-11-9Z','#220b1797');
    p.stroke('M-8-12Q-1-18 12-17M17-17L27-16',rim,.66);
    p.begin(0,17);
    p.ctx.scale(1,.29+.71*crush);
    p.shape('M-10 2Q-1-6 19-14L10-7Q19-12 25-9Q11-8 6-1L3-2Q-1 3-6 4Z',seam);
    p.shape('M-5 2L1-2 0 2Q6-4 10-5Q4 2 3 3Z','#f9683b8f');
    p.shape('M10-1Q24-7 30-17L27-10 34-12Q27-5 10-1Z','#210817c9');
    p.stroke('M-8 .28Q-5-4 7-8M11-9L17-12M17-4L21-6',rim,.64);
    p.comb([3,-3],[14,-11],[-4,-1],7,'#140913b5',.65);
    p.end();
  } else {
    p.shape('M41 22Q54 18 63 7L61 16Q71 9 74 2Q70 16 59 21L57 17 53 21Z',seam);
    p.shape('M33-20Q61-13 72-19Q54-12 33-20Z','#ab433560');
    p.stroke('M37-21Q53-16 65-18M52-15L56-14M45 22L57 17',rim,.68);
    p.comb([53,18],[61,10],[-7,-4],8,'#1609179a',.61);
  }
  p.end();
}

/** Lining at the wrist is visible under the short herringbone binding.
 * The raised centre seam sits between two rows of gold repair stitches. */
function cuff(p:Pen,girl:boolean,lit:string,dark:string,rim:string) {
  p.shape('M52-20L66-19Q76-7 71 16L54 19Q60-3 52-20Z',
    p.wash(-19,18,lit,girl?'#d38f5a':'#732327',dark),ink,1.78);
  p.shape('M67-17Q77-10 75 10Q74 15 71 16L69 16Q73-6 65-17Z','#200b14',ink,1.1);
  p.shape('M53-19L59-18Q65-3 59 16L55 18Q61-1 53-19Z','#ad35294d');
  p.stroke('M56-17Q63-4 58 15M63-17Q69-4 66 14',girl?'#ffe5a1':'#d26236',.83);
  p.stroke('M56-18L64-17M60-15L61-13M62-10L62.62-7M63.21-3.9L63.72-.89M63 2L63 5M62 9L61 13',rim,.92);
  p.stroke('M57-16L59-12M58-10L60-6M58-4L59-.7M59 3L59 7M59 8L58 12M65-16L67-12M67-10L68-7M68-5L68-2M69 1L69 4',seam,.61);
  p.stroke('M58-16L59-14M59-9L59.41-8M65-14L66-12M67-9L67.6-6','#ffda8d9e',.53);
}

/** The baker's rolled-up sleeves expose the whole forearm. Join the two
 * edges to the hand in its own rotated frame. A fixed straight cut here
 * leaves a conspicuous black corner when her palm turns for the clap. */
function bareArm(p:Pen,l:number,delta:number,warm:number,rim:string,h:Gesture) {
  const end:V=[l,0];
  const w=7.65*wristDepth(h.kind,h.pressure);
  const top=offset(end,-3.48,-w,delta),bottom=offset(end,-3.48,w,delta);
  const bend=Math.sin(delta);
  const arm=new Path2D();
  arm.moveTo(...top);
  arm.bezierCurveTo(...offset(top,-7-6*bend,0,delta),l*.7,-8,l*.53,-12);
  arm.bezierCurveTo(l*.23,-17,l*.08,-20,-5,-16);
  arm.quadraticCurveTo(-20,-7,-14,5);
  arm.quadraticCurveTo(-11,20,4,19);
  arm.bezierCurveTo(l*.25,20,l*.45,12,l*.61,10);
  arm.bezierCurveTo(l*.78,7,...offset(bottom,-8+7*bend,0,delta),...bottom);
  const light=pigment('#be8c72','#ffca88',warm),tone=pigment('#a06252','#dd8654',warm);
  p.fill(arm,p.wash(-17,19,light,tone,'#79372c'));
  p.line(arm,ink,1.52);
  p.ctx.save();p.ctx.clip(arm);
  p.begin(...end,1,delta);
  p.stroke('M-6-1.84L-5 1M-8-2L-7 .16M-10-4L-9-1.67','#71302a8b',.62);
  p.end();
  p.ctx.scale(Math.max(.2,l/89),1);
  p.shape('M-3-12Q3-19 21-14L62-10Q33-11 12-11L21-10 12-8Z','#fff2bb4d');
  p.shape('M9 18L26 6 22 11 63 9 84 1 72 12 23 22Z','#561a2362');
  p.stroke('M-2-16Q8-19 20-15L38-13M44-12L57-11M17-3L34-2M34-10L44-8',rim,1.08);
  p.stroke('M1 17Q21 12 35 11M6 15Q22 10 23 10M51 10L63 8M66 4L72 7M73-5L79-3M78 4L81 3','#7d3c2c',.76);
  p.shape('M11-9L15-11 12-7 22-10 18-6 26-7 22-5 30-4 15-3Z','#fff9df51');
  p.stroke('M14-11L17-12M23-8L25-8M29-6L26-4M32-7L33-8M32-4L36-3M39 1L41-1M32 2L37 1M61 2L64 2M63-6L67-5','#ffe9c2b3',1.37);
  p.stroke('M16-8L18-10M20-6L23-7M36-8L39-7M28 1L29 .4M47-3L49-3M50-2L52-1M69-7L72-5','#ffefc99c',.67);
  p.comb([12,9],[42,10],[6,-4],11,'#7534286b',.63);
  p.end();
  // Fold the blouse around the outer elbow. The linen facing is only
  // exposed along the ridge of the roll, above a deep pocket of shadow.
  p.shape('M-20-8Q-16-21-9-21L3-23 10-18Q18-7 14 14L7 19-2 22Q-16 18-20 8Z',
    p.wash(-23,21,pigment('#782231','#a6402c',warm),'#541324','#250918'),ink,1.48);
  p.shape('M-18-11Q-9-14-3-18L1-20Q-2-7-13-4L-8-8ZM-14 7Q-11 11-5 9L3 6-4 14 4 12-4 19Q-12 14-14 7Z','#280b1a');
  p.shape('M-10-21Q-3-25 3-23L9-21Q20-8 14 10L11 12 13 18Q5 23-3 22L-8 18Q2 10-.22-.88Q-1-5-6-9L-3-12Z',
    p.wash(-23,22,pigment('#ac6044','#e6a161',warm),'#9f5034','#652731'),ink,1.49);
  p.shape('M-5-19Q5-16 5 2L2-6 3 2Q-1-2-4-9L.2-9ZM5 18Q11 10 12-6Q16 7 5 18Z','#69202a');
  p.stroke('M-5-19Q3-10 4 5M5 18L9 11M-3 20L1 15M5-21L9-16M9-16L12-10M11-18L13-14M-15-6L-9-10M-13 11L-9 14','#56202a',.94);
  p.stroke('M-7-20Q-1-23 3-21M5-19L7-17M7-14L9-10M8-10L9-6M8-3L8 3M2 13L.38 18M-17-12L-13-17',rim,.82);
  p.stroke('M-8-19L-5-20M-1-21L2-20M10-12L11-10M7-8L8-6','#ffd99a',.71);
  p.comb([-13,1],[-7,8],[6,-5],7,'#180a18a3',.54);
  p.comb([3,20],[9,16],[3,-1],6,'#52201fb0',.58);
}

export function arm(p: Pen, r: Rig, near: boolean, gesture: Gesture): void {
  const {adult,girl,hip,chest,bend,warmth} = r;
  const z = adult?1.27:girl?.92:1;
  const angle = gesture.angle??0;
  const size = adult?1.22:girl?.94:1;
  const at = gesture.at;
  const radius = gesture.kind==='pinch'?38:gesture.kind==='point'?43:16;
  const wrist: V = offset(at,-radius*size,0,angle);
  const shoulder = offset(hip,(near?-25:26)*z,18*z-chest,bend);
  const natural = joint(shoulder,wrist,z*(adult?90:73),z*(adult?83:70),gesture.bend??1);
  const elbow = gesture.elbow ? lerp(natural,gesture.elbow,gesture.guide??1) : natural;
  const delta=Math.atan2(wrist[1]-elbow[1],wrist[0]-elbow[0])-
    Math.atan2(elbow[1]-shoulder[1],elbow[0]-shoulder[0]);
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const side = near?1:.58;
  const rim = pigment('#b5785a','#ffb558',warmth*side);
  const lit = girl ? pigment('#99745d','#f7c782',warmth*side) :
    adult ? pigment('#652333','#ae3d28',warmth*side) : pigment('#521226','#8b2024',warmth*side);
  const dark = girl?(near?'#673b31':'#51262b'):(near?'#240c17':'#190b17');
  const mid = girl?(near?'#af7855':'#966046'):adult?(near?'#631626':'#4c1020'):(near?'#46111e':'#330f1c');
  const upper = p.bone(shoulder,elbow);
  p.ctx.scale(upper/76,z);
  p.shape('M3-26C17-30 33-25 47-23L54-21 61-22 64-20 72-24Q93-18 93 9Q89 26 76 26L69 24 64 28Q42 23 17 31C-8 35-31 18-24-5Q-22-17-9-22Z',
    p.wash(-27,29,lit,mid,dark),ink,2.16);
  p.shape('M-22 9Q-12 20 4 16Q27 10 36-7Q34 7 19 17Q32 9 46 12L72 5Q45 14 74 25L60 24Q46 20 12 30Q-14 33-22 9Z','#1c0b1382');
  p.shape('M-17-15Q-2-28 21-26L45-23 36-22Q18-25 1-23L-6-20-4-22Z',rim);
  p.shape('M-13 8Q-6 14 12 10L7 13Q25 9 28-6L30 1Q34-2 38-8Q34 8 13 14L26 14Q12 17 4 16Z','#230b1689');
  p.stroke('M-16 4Q-10 20 13 11M-9 22Q6 26 19 20M45-20Q34-17 26-13M28-20L18-14M41 18Q51 13 68 13M53-18Q71-4 72 10M59-18Q60-13 65-11',seam,1.22);
  p.comb([10,22],[46,17],[-9,-8],14,'#170d1692');
  p.stroke('M5-24L12-24M15-24L21-24M24-23L28-23M33-22L36-22M37-17L41-18M47-19L55-18M-14-16L-10-18M-8-18L-7-19',rim,.57);
  p.stroke('M-12-10L-13-7M-11-10L-11-9M13-13L15-11M25-19L29-21M23-17L28-20M21 3L17 6M38-7L40-8M37-5L41-8M16 16L21 12M8 6L4 7M43 9L47 5M47 6L49 4','#1b081894',.7);
  p.stroke('M-5-13L-7-10M-3-14L-4-12M17-18L20-19M39-12L36-11M26-7L23-4M44-13L42-12M18 2L17 3M15 4L11 6','#ffc58861',.59);
  if (!adult)crease(p,turn,false,rim);
  if (adult) {
    p.shape('M45-24Q47-29 57-25Q63-28 70-26L84-22 91 5 78 22L57 27Q49 28 45 24Q54 4 45-24Z',p.wash(-24,27,lit,mid,dark),ink,2.4);
    p.stroke('M55-24Q62-16 61-3M63 7L59 22M69-23L77-8M47-22Q55-9 53 11',seam,1.59);
    p.stroke('M48-22Q51-24 58-22M62-22Q68-26 78-20M47-18Q54-7 54 4',rim,1.19);
    p.comb([59,-5],[68,17],[6,-3],8,'#38151c');
  } else if (girl) {
    p.stroke('M-6-20Q-14-4-3 7M1-21Q-6-14-3-4M10-22Q17-9 12-4M16-20L19-14','#733931',1.4);
    p.stroke('M-6-13L-6-8M6-18L3-11M18-7L14-1M36 4L30 9','#ffdda28e',1.03);
  }
  p.end();
  const lower = p.bone(elbow,wrist);
  if (adult) {
    p.ctx.scale(z,z);
    bareArm(p,lower/z,angle-Math.atan2(wrist[1]-elbow[1],wrist[0]-elbow[0]),warmth*side,rim,gesture);
  } else {
    p.ctx.scale(lower/72,z);
    p.shape('M-16-10C-5-24 18-24 32-22L41-20 48-23 61-18L71-18 73 15 54 18Q45 22 34 21L28 21 21 24Q2 27-6 20Q-22 9-16-10Z',
      p.wash(-23,25,lit,mid,dark),ink,2.13);
    p.shape('M-15 5Q-3 21 19 14Q23 12 34 4L28 14 55 6 54 15Q30 22 17 23Q-7 27-15 5Z','#1e081366');
    p.shape('M-11-12Q4-24 28-20Q10-20 6-17L7-19Q-3-17-11-12M31-20L42-18 49-21 59-17 49-19 41-17Z',rim);
    p.shape('M37-18Q47-15 47 1L48-6 54 12 55 2 49-16 45-14Z','#2f091887');
    p.shape('M24 14Q34 8 35 4L35 8 41 3Q38 11 24 14Z','#250c189c');
    p.stroke('M8 21Q28 16 33 5M32 18L44 11M39-18Q52-8 45 7M50 11L52 8',seam,1.14);
    p.stroke('M18-18L25-18M27-18L30-18M47-17L50-16M49-14L52-11M48-11L50-9M42-16L45-12M46-10L46-8M36 9L39 6M28 13L31 11','#f092626d',.64);
    p.stroke('M-9 4L-7 2M-8 5L-6 4M14-3L18-5M19-6L22-7M21-8L23-9M39-5L37-1M38-2L36 1M41 8L39 10M43 8L41 11M32 12L28 15M32 14L29 16','#170b1887',.66);
    p.comb([-1,12],[17,17],[7,-6],10,'#2a0b178e');
    crease(p,near?turn:turn*.7,true,rim);
    cuff(p,girl,lit,dark,rim);
  }
  p.end();
  const cable=inPalm(gesture,r.s*size,r.face);
  const light=near?warmth:warmth*.65;
  if(!adult&&gesture.kind==='hawser'&&cable) {
    // Draw the shallow oval where skin disappears into the cuff. Keep
    // the same colour plane as the palm, including its rotation on the
    // cable, so no dark cut opens up when the wrist flexes.
    p.begin(...at,size,angle);
    const tone=p.grad(...offset([0,0],0,-13,cable.tilt),...offset([0,0],0,14,cable.tilt),...skinTones(light));
    p.shape('M-19.81-7.81Q-24.37-6.58-23.12.29Q-22.7 6.24-19.79 7.97L-15.79 4-16-4Z',tone);
    p.stroke('M-19.81-7.81Q-24.37-6.58-23.12.29Q-22.7 6.24-19.79 7.97',ink,1.36);
    p.stroke('M-21.5-4.8L-20.8-2.4M-21-1.73L-20-.44M-21.25 3L-20.21 4.5','#713428ab',.61);
    p.end();
  } else if(!adult) {
    p.begin(wrist[0],wrist[1],size,angle);
    p.oval(-.9,0,6.46,8.42*wristDepth(gesture.kind,gesture.pressure),p.wash(-9,8,rim,'#994339','#572026'),ink,1.24);
    p.end();
  }
  p.begin(at[0],at[1],size,angle);
  articulated(p,gesture.kind,light,near,gesture.pressure,cable);
  p.end();
}

export {articulated as hand};
