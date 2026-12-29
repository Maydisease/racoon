import {ink,lerp,mix,offset,Pen,pigment,rot,V} from '../../hearth/brush';
import type {Action,Grip} from './contact';

type Fingertips=number[][];
// Four finger chains, each with two knuckles and a fingertip. The thumb
// has its own opposing chain and is drawn last, in front of the object.
const cradle:Fingertips=[
  [19,-8,28,-10,36,-14],[20,-3,32,-5,40,-10],[18,4,30,1,36,-3],[15,10,25,8,31,5],
  [-4,-14,1,-22,8,-25],
];
const relaxed:Fingertips=[
  [18,-11,29,-8,36,-4],[20,-5,32,-1,36,5],[18,3,28,6,31,11],[15,10,22,13,25,19],
  [-4,-9,5,-12,13,-10],
];
const clasp:Fingertips=[
  [15,-11,21,-5,15,0],[17,-5,20,3,13,5],[17,2,16,9,10,10],[13,9,12,14,6,16],
  [-6,-15,4,-17,13,-13],
];
const veilGrip:Fingertips=[
  [13,-12,18,-6,10,-3],[14,-5,20,-1,14,3],[12,1,18,4,12,8],[10,8,14,12,8,14],
  [-8,-16,1,-17,6,-11],
];
const shelter:Fingertips=[
  [17,-14,31,-15,38,-10],[20,-8,34,-7,42,-2],[20,0,31,3,39,7],[15,9,24,12,30,17],
  [-9,-16,-3,-25,6,-29],
];
const hair:Fingertips=[
  [17,-14,32,-12,40,-6],[20,-7,35,-4,42,1],[18,1,31,4,38,11],[15,9,26,14,30,20],
  [-6,9,1,21,10,25],
];
const hold:Fingertips=[
  [15,-13,29,-18,34,-22],[18,-5,31,-8,38,-12],[17,2,29,-1,35,-3],[15,9,23,8,29,6],
  [-7,8,-2,20,6,23],
];
const wipe:Fingertips=[
  [18,-10,31,-11,41,-12],[16,-2,26,2,30,6],[15,5,23,10,24,14],[12,11,17,15,18,20],
  [-6,9,-1,20,7,24],
];
const take:Fingertips=[
  [15,-8,25,-10,29,-19],[19,-1,29,-3,33,-11],[18,5,28,3,32,-2],[15,13,23,11,28,6],
  [-5,-16,4,-25,12,-27],
];
const enclose:Fingertips=[
  [17,-11,24,-9,24,-14],[20,-4,26,-5,26,-11],[19,3,25,3,27,-3],[16,10,22,11,25,6],
  [-4,-15,5,-21,15,-21],
];

function blend(a:Fingertips,b:Fingertips,t:number):Fingertips {
  if(t<=0) return a;
  if(t>=1) return b;
  return a.map((digit,i)=>digit.map((v,j)=>mix(v,b[i][j],t)));
}

function pose(act:Action,near:boolean) {
  const {g,h}=act;
  if(!near) {
    const accept=blend(blend(cradle,relaxed,g.e(23.02,24.35)),take,h.accept);
    return blend(blend(accept,relaxed,g.e(63.08,64.59)),shelter,h.last.big);
  }
  const pick=blend(clasp,shelter,h.protect);
  const lamp=blend(cradle,pick,h.ring);
  const knee=blend(lamp,relaxed,g.e(24.87,26.24));
  const wrap=blend(knee,veilGrip,h.unmask);
  const opening=blend(wrap,hair,g.e(36.62,39.58));
  const soft=blend(blend(opening,hold,h.secure*.71+.22*h.stroke),wipe,h.wipe);
  return blend(blend(soft,cradle,g.release),enclose,h.last.close);
}

export interface Palm {
  wrist:V;
  at:V;
  angle:number;
  fingers:Fingertips;
  press:number;
  tear:number;
}

/** For a handle or the folded edge of the scarf the animation mark
 * belongs to the fingertip. Translate the palm back from that contact. */
export function palm(a:Action,near:boolean):Palm {
  const {h}=a;
  const grip:Grip=near?h.near:h.far;
  const {angle}=grip;
  const press=near?(h.down*(1-.48*h.secure)+.34*h.stroke)*(1-h.release):0;
  const tuck=near?Math.max(h.ring*(1-h.protect),h.unmask):0;
  const at=offset(grip.at,-11*tuck,4*tuck-6*press,angle);
  const wrist=offset(at,-28,0,angle);
  const tear=near?a.g.r(43.54,43.8,44.01,44.29):0;
  return {wrist,at,angle,fingers:pose(a,near),press,tear};
}

function bodyLine(a:V,b:V,d:number):V {
  const phi=Math.atan2(b[1]-a[1],b[0]-a[0]);
  return rot(0,d,phi);
}

function finger(p:Pen,start:V,joints:number[],radius:number,light:number,thumb:boolean,press:number):void {
  const a=start,b:V=[joints[0],joints[1]],c:V=[joints[2],joints[3]];
  // The fingertips yield as the hand settles into the soft hood.
  const d:V=[joints[4]-.78*press,joints[5]+press*(thumb?-1.35:4)];
  const r=radius;
  const nb=bodyLine(a,b,r);
  const nc=bodyLine(b,c,r*.91);
  const nd=bodyLine(c,d,r*.78);
  const line=(v:V,n:V,t=1):V=>[v[0]+n[0]*t,v[1]+n[1]*t];
  // Round each joint between the normals of its two phalanges. At the
  // fingertip the arc depends on pad thickness rather than bone length,
  // so a short curled digit never ends in a triangular spike.
  const pad=new Path2D();
  const bc=lerp(b,c,.49);
  pad.moveTo(...line(a,nb,-1));
  pad.lineTo(...line(lerp(a,b,.54),nb,-1));
  pad.bezierCurveTo(...line(b,nb,-1.07),...line(b,nc,-1.09),...line(bc,nc,-1));
  pad.bezierCurveTo(...line(c,nc,-1.01),...line(c,nd,-1.07),...line(lerp(c,d,.49),nd,-1.06));
  pad.lineTo(...line(d,nd,-1));
  const ex:V=[d[0]+1.24*nd[1],d[1]-1.24*nd[0]];
  pad.bezierCurveTo(...line(ex,nd,-.96),...line(ex,nd,1),...line(d,nd));
  pad.lineTo(...line(lerp(c,d,.49),nd,1.03));
  pad.bezierCurveTo(...line(c,nd,1.15),...line(c,nc,1.03),...line(bc,nc));
  pad.bezierCurveTo(...line(b,nc,1.1),...line(b,nb,1.09),...line(lerp(a,b,.52),nb));
  pad.lineTo(...line(a,nb));
  pad.closePath();
  const warm=pigment('#bf805f','#ffc774',light);
  const edge=pigment('#eaba8d','#fff2b2',light);
  const tint=pigment('#8b5245','#d56b3f',light);
  const middle=lerp(b,c,.4);
  const skin=p.wash(middle[1]-r-1,middle[1]+r+1,warm,tint,'#8b4030');
  p.fill(pad,skin,ink,1.36);
  p.ctx.save();p.ctx.clip(pad);
  p.line([...line(lerp(a,b,.41),nb,-.77),...line(lerp(a,b,.92),nb,-.73)],edge,1.05);
  p.line([...line(lerp(b,c,.18),nc,-.72),...line(lerp(b,c,.81),nc,-.68)],edge,.84);
  p.line([...line(b,nb,-.59),...line(lerp(a,b,.89),nb,.04),...line(b,nb,.48)],'#863b2c',.8);
  p.line([...line(lerp(b,c,.15),nc,-.41),...line(lerp(b,c,.11),nc,.21)],'#944131',.57);
  p.line([...line(c,nc,-.53),...line(c,nc,-.11),...line(lerp(b,c,.91),nc,.25)],'#6b322a',.75);
  p.line([...line(lerp(b,c,.75),nc,.33),...line(lerp(b,c,.69),nc,.56)],'#7d342c',.57);
  const nail=lerp(c,d,.81);
  if(d[0]>c[0]||thumb) {
    p.begin(...nail,1,Math.atan2(d[1]-c[1],d[0]-c[0]));
    p.ctx.scale(r*.24,r*.24);
    p.shape('M-2.55-1.58Q-.16-2.5 2.39-1.67Q3.37-.79 2.32 1.02Q-.17 1.72-2.51.74Q-3.14-.31-2.55-1.58Z',
      pigment('#d39572','#ffce86',light),'#80372c',.55);
    p.stroke('M-.86-1.39L1.67-1.19M2.1-.82L2.16-.44',edge,.69);
    p.end();
  }
  p.end();
}

export function glove(p:Pen,m:Palm,light:number,near:boolean):void {
  const {at,angle,fingers,press}=m;
  p.begin(...at,1,angle);
  const rim=pigment('#c28963','#ffe39c',light);
  const edge=pigment('#854436','#d87a3e',light);
  const worn=pigment('#704037','#ac5031',light);
  const brown=p.grad(-15,-18,-4,17,worn,'#462328','#251521','#37191f');
  // Lower layer of split leather, visible in the gaps between the fingers.
  p.shape('M-31-12L-18-15Q-7-22 9-16L14-4 9 15Q1 21-23 16L-30 14Z',brown,ink,2.16);
  const start:V[]=[[5,-11.4],[5,-4.29],[4.7,3.16],[3.9,10.34]];
  // On the far hand the little finger is nearest the camera.
  for(const i of near?[3,2,1,0]:[0,1,2,3]) {
    finger(p,start[i],fingers[i],i===3?3.75:4.34,light-.06*i,false,press);
  }
  if(m.tear>.01) {
    p.begin(fingers[0][4]-.8,fingers[0][5]+press*4+1,m.tear,-angle);
    p.shape('M0-2.3Q4 0 2 3Q-.1 5-2 2.9Q-4 .2 0-2.3Z','#ffe9bbe1','#8b46304f',.58);
    p.stroke('M-1.61 1.3Q-1.24 3 .63 2.94M.18-.36L1.2.13','#fffcef',.98);
    p.end();
  }
  p.shape('M-26-12Q-10-19 5-16Q13-16 10-8Q15-5 10 0Q13 3 10 7Q13 14 8 15Q-9 21-26 13Z',
    brown,ink,1.92);
  p.shape('M-17-11Q-11-15 7-14L1-11-7-11 2-8Q-9-7-17-11ZM-11 5L3 6Q-3 7-8 11Z','#bc61363b');
  p.stroke('M-23-11L-11-14 5-14 9-13M-3-11L5-11M-2-5L5-5M-1 1L6 1M-3 7L4 7M-9 15L5 13',edge,1.07);
  p.stroke('M-11-8L-6-6 10-8M-6 0L0 2 10 0M-8 5L-4 9 10 7M-13 6L-16 11M-22-6L-20 9',ink,1.23);
  p.stroke('M-17-12L-12-13M-4-14L4-15M4-11L7-11M6-5L9-5M5 2L8 2M6 10L8 10',rim,.81);
  p.stroke('M-16-10L-14-8M-12-11L-10-9M-7-12L-5-10M6-13L7-12M8-10L8-9M9-6L9-4M8-2L8-1M8 2L9 4M8 5L8 6M8 9L8 11M7 12L6 14',
    edge,.74);
  p.stroke('M-10-8L-8-6M-10-7L-9-5M-7-3L-5-2M-10 1L-4 3M-14 3L-12 5M-4 10L-.2 11','#9d54358d',.6);
  p.comb([-24,7],[-6,15],[5,-5],12,'#140a12c6',.66);
  p.shape('M-33-16L-24-17-20-13-20 13-24 17-32 17Z',p.wash(-16,14,edge,'#733927','#30171e'),ink,1.96);
  p.stroke('M-31-14L-25-15-22-12M-28-8L-26 4M-27 9L-28 14',rim,.96);
  p.stroke('M-23-11L-23-9M-23-7L-22-5M-22-2L-22 1M-23 4L-23 7M-23 9L-23 11',edge,.84);
  p.oval(-25,-4,2.36,2.43,p.wash(-6,-2,rim,edge,'#452027'),ink,.96);
  p.oval(-25.53,-4.81,.84,.83,rim);
  const thumb=fingers[4];
  const bend=thumb[1]/16;
  const startThumb:V=[-15,3.5*bend];
  finger(p,startThumb,thumb,5.68,light,true,press);
  p.begin(-13,3*bend,1,Math.atan2(thumb[1]-3*bend,thumb[0]+13));
  p.shape('M-6-6Q-1-10 6-8L11-6 10 7 4 8-8 5Z',brown,ink,1.47);
  p.stroke('M-5-6L3-7 9-5M7-5L6 5',edge,1.11);
  p.stroke('M-3-5L3-6M7-3L7-1',rim,.86);
  p.end();p.end();
}
