import {ease} from '../../../../scenery/direction';
import {ink,joint,lerp,offset,Pen,pigment,V} from '../../hearth/brush';
import type {Action} from './contact';
import {palm} from './gloves';

export function sleeveMarks(act:Action,near:boolean) {
  const {g,h}=act;
  const hand=palm(act,near);
  const shoulder=near?g.shoulder:g.farShoulder;
  const {wrist}=hand;
  const dx=wrist[0]-shoulder[0];
  const distance=Math.hypot(dx,wrist[1]-shoulder[1]);
  // When the wrist comes back towards the face the upper arm approaches
  // the camera. Its projected length gets shorter. Guiding the elbow in
  // that interval keeps it from flipping through the chest at full flexion.
  const elbowFree=joint(shoulder,wrist,121,113,near?(h.near.bend??1):(h.far.bend??.79));
  const light=g.light*(near?1:.56);
  if(!near)return {shoulder,elbow:elbowFree,hand,light};
  const tucked=offset(shoulder,-37+dx*.31+29*h.unmask,109-17*h.unmask-8*h.protect);
  const jointAt=lerp(tucked,elbowFree,ease(37,94,distance));
  // Turning the ring past the body brings the forearm towards the
  // camera. Keep the elbow below the shoulder through that rotation.
  const roll=.48*(1-ease(-31,37,dx))*(1-ease(103,155,distance))*ease(52,89,distance);
  const bent=offset(shoulder,jointAt[0]-shoulder[0],jointAt[1]-shoulder[1],-roll);
  // Let the hand rise through the space between the faces. Keeping the
  // elbow down avoids swinging the bracer across the keeper's eyes.
  const elbow=lerp(bent,offset(shoulder,126,-12),g.r(39.07,39.89,40.86,41.94));
  return {shoulder,elbow,hand,light};
}

function upperArm(p:Pen,start:V,elbow:V,light:number):void {
  const length=p.bone(start,elbow);
  const edge=pigment('#a65b42','#e9914d',light);
  const metal=pigment('#cc8c5a','#ffcc76',light);
  p.ctx.scale(length/116,1);
  p.shape('M-31 9Q-38-33-2-39L29-42 63-33 73-35 110-30Q138-33 143-6Q149 22 130 29Q108 37 87 33L77 30 65 34 5 39Q-21 42-31 9Z',
    p.wash(-41,38,'#7b392d','#422029','#271727','#1a111d','#311921'),ink,3.21);
  p.shape('M11 6Q36 16 57-13L47 4 77-4 102 9Q78 4 78 16Q110 27 127 17L110 34 74 29 52 32 33 19Z','#100b13a7');
  p.stroke('M-6-36Q22-42 46-35L64-30 73-32 107-28Q138-24 138 4M85-20L95-18',edge,1.61);
  p.stroke('M31-26L49-12 71 7M47-22L68-20 87-3M52 18Q72 11 85 15M91 25L103 28M86 11L110 14',ink,1.72);
  p.comb([54,17],[83,25],[14,-11],14,'#0c0812ac');
  p.shape('M32-39L46-37Q58 4 49 37L32 40Q42 0 32-39Z',p.wash(-36,38,'#a05030','#54252a','#31161e'),ink,2.22);
  p.stroke('M36-35L44-34M47-29L52-9M36 28L40 35',edge,1.43);
  p.shape('M37-13L53-13 55 5 38 4Z','#3f1e22',ink,4);
  p.stroke('M37-13L53-13 55 5 38 4Z',edge,1.99);
  p.stroke('M39-12L51-12M47-5L55-5',metal,.93);
  // A second articulated plate covers the edge of the shoulder.
  p.shape('M-37-12Q-29-53 10-48L27-47 36-23 35 25 18 43-11 42Q-41 20-37-12Z',
    p.wash(-48,41,'#9a5234','#462128','#2a1725','#110d17','#4c1f23'),ink,3.07);
  p.shape('M-35-12Q-27-43 2-44L15-44 8-26-12-2-7 19-20 12Z','#592027');
  p.stroke('M-33-17Q-25-43 4-45L24-44 32-24 32 23 17 39M-23-15L-9-20 4-36M-30-4Q-24 23-8 32',edge,1.67);
  p.stroke('M-24-31Q-17-42 7-43M14-43L22-43 26-33M2-38L-6-25M20 30L29 21',metal,1.12);
  p.stroke('M-24-14L-17 3-6 9 7 30 27 11M-16-7L4-20 16-39M-4-5L3 17M11 8L21-4M2-18L21-21M-31 11L-20 24',ink,1.54);
  for(const pt of [[18,-35],[21,23],[-24,-9]]) {
    p.oval(pt[0],pt[1],3.51,3.62,edge,ink,1.46);
    p.oval(pt[0]-1.13,pt[1]-.66,1.4,1.28,metal);
  }
  p.comb([-14,13],[12,28],[-2,-8],13,'#130a12a4',.91);
  p.end();
}

function bracer(p:Pen,start:V,end:V,light:number):void {
  const length=p.bone(start,end);
  p.ctx.scale(length/110,1);
  const red=pigment('#753327','#aa4321',light);
  const brass=pigment('#97523b','#e58c48',light);
  const gold=pigment('#bb825c','#ffdf88',light);
  p.shape('M-23-12C-19-34 2-33 31-31L48-26 56-29 84-21 93-22 114-18 114 18 71 23 22 30-7 27Q-31 14-23-12Z',
    p.wash(-29,29,'#613329','#331b25','#160e1a','#28141f'),ink,2.88);
  p.shape('M2-29L13-29 30-24 27 0 16 25 4 28Q13-7 2-29Z',p.wash(-28,28,brass,'#502222','#28151e'),ink,2.08);
  p.stroke('M-20-13Q-16-29-3-28L10-27 24-23M8-18L10-4M7 21L11 24',brass,1.34);
  p.stroke('M-14-19L-5-25 4-26M14-27L22-24',gold,1.04);
  p.stroke('M-14-10Q-4 4-10 19M-9-17L0-11 3 5M3 12L-4 15',ink,1.58);
  p.shape('M20-32Q39-35 63-25L80-26 93-21 103-13 97 16 88 21 58 25 28 28 22 24Q32 0 20-32Z',
    p.wash(-30,30,'#81412c','#542428','#32202a','#1f121a','#39161b'),ink,2.64);
  p.shape('M28-28L64-20 92-17 85-10 56-7 35-12Z','#ab462523');
  p.stroke('M24-29L42-29 64-22 78-23 94-18M24 21L30 24 64 21 85 19',brass,1.63);
  p.stroke('M31-27L45-26 68-20M82-21L92-17M37 23L57 21',gold,1.09);
  p.stroke('M35-23L56-17 87-15M29-11L33 14 64 16 74 14M39-8L58-6 85-9M51-4L70 3 86-2M42 15L46 10 60 11',ink,1.49);
  p.comb([37,17],[80,14],[13,-10],19,'#17091098',.89);
  // Three copper rivets match the old arm silhouette and the cap bindings.
  for(const [x,y] of [[33,-17],[75,-14],[84,12]]) {
    p.oval(x,y,2.52,2.59,brass,ink,1.35);
    p.oval(x-.54,y-.73,.92,1.03,gold);
  }
  p.shape('M83-25L94-24 108-21 112 21 92 22 86 23Q94-1 83-25Z',
    p.wash(-25,22,brass,red,'#3e151f'),ink,2.27);
  p.stroke('M87-23L102-20M94-20Q102 1 96 18M107-15L109 9',brass,1.54);
  p.stroke('M87-22L93-21M97-18L101-17M97-13L99-4M94 17L100 17',gold,.99);
  p.end();
}

type Sleeve=ReturnType<typeof sleeveMarks>;

export function sleeve(p:Pen,act:Action,near:boolean):Sleeve {
  const arm=sleeveMarks(act,near);
  upperArm(p,arm.shoulder,arm.elbow,arm.light);
  if(near) lowerSleeve(p,arm);
  return arm;
}

export function lowerSleeve(p:Pen,{elbow,hand,light}:Sleeve):void {
  bracer(p,elbow,hand.wrist,light);
}
