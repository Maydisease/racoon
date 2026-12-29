import {ease,unit} from '../../../scenery/direction';
import {lerp,mix,offset,Pen,Sign,V} from '../hearth/brush';

import {ribbon} from './ribbon';

const pitch='#0c0914';
const edge='#d96d3c';
const dusk='#332234';

export interface Corvid {
  x: number; y: number; t: number;
  scale?: number; face?: Sign;
  angle?: number; look?: number; stretch?: number; watchFoot?: number;
  /** 0 at rest, 1 stretched in flight. */
  lift?: number; phase?: number; beat?: number;
  call?: number; tag?: number; blink?: number;
}

/** The root is halfway between the claws even while the legs tuck up.
 * At rest the silhouette measures 237 by 128. Lift sweeps the elbow,
 * folds the wrist on the recovery and loads each primary in turn. */
function wing(p: Pen, far: boolean, f: number, phase: number, beat: number) {
  const sweep=(delay:number)=>.24+.76*Math.sin(phase-delay)*beat+.1*Math.sin(2*(phase-delay))*beat;
  const sn=sweep(0), cs=Math.cos(phase)*beat;
  const depth=far?.86:1;
  const root: V=[6,-52];
  const elbow: V=[-28+f*(9+10*cs),-51-f*depth*46*sn];
  const wrist: V=[-61+f*(61+(far?29:-6)+16*cs),-49-f*depth*(18+98*sweep(.22))];
  // Project a fan of primaries at the wrist onto the plane of the film.
  // Tip paths cross the shoulder line *after* the elbow on a downstroke.
  const points: V[]=[];
  for(let i=0;i<=12;i++) {
    const a=i/12, b=Math.sin(Math.PI*a);
    const reach=sweep(.69-.4*a);
    const dx=-34-60*b-28*a+cs*(33-14*a)+(far?49:0);
    const dy=(1-a*.86)*(17+181*reach+29*b*reach);
    points.push([mix(-112+68*a,dx,f),mix(-48+22*a,-45-dy*depth,f)]);
  }
  const sail=new Path2D();
  sail.moveTo(...root);
  sail.quadraticCurveTo(elbow[0]+19,elbow[1]-9,...elbow);
  sail.quadraticCurveTo(wrist[0]+26,wrist[1]-8,...wrist);
  for(let i=0;i<points.length;i++) {
    const q=lerp(points[i],wrist,.22);
    sail.lineTo(...q);
  }
  sail.quadraticCurveTo(-40,-24,-5,-31);
  sail.closePath();
  p.fill(sail,far?pitch:p.grad(root[0],root[1],wrist[0]-10,wrist[1],dusk,'#121221','#252032',pitch),pitch,2);
  for(let i=12;i>=0;i--) {
    const a=i/12;
    const b=lerp(wrist,elbow,a*a*.91);
    const l=p.bone(b,points[i]);
    const d=3.73+f*(4.7+4.2*Math.sin(Math.PI*a));
    const feather=new Path2D();
    feather.moveTo(-2,-d);
    feather.quadraticCurveTo(l*.63,-1.3*d,l,d*.26);
    feather.quadraticCurveTo(l*.9,d*.98,l*.66,d);
    feather.quadraticCurveTo(l*.35,d*1.17,-2,d);
    p.fill(feather,far?pitch:p.wash(-d,d,i%2?'#292538':'#241f30',pitch,'#1d192b'),pitch,1.15);
    if(!far) {
      // Slightly ragged trailing vanes, with a cooler sheen on the long
      // shafts. The keratin picks up the same warm rim as the beak.
      p.ctx.scale(l/64,d/6);
      p.shape('M5 0Q31-1 59 .97Q36-.08 12 1Z',i<2?'#92534a':'#49344c');
      p.shape('M26-6Q44-6 61 .18Q49-3.83 31-4.35L39-4Q28-4 16-5Z',
        i<2?'#ac675151':'#75678252');
      if(i%3!==1) {
        p.shape('M48-5L44-1.5 51-5M54 6L50 2 57 6Z',pitch);
        p.stroke('M44-3L36-1M40-3.3L35-2M49 2L53 3.7M53 1.74L55 2.79','#88657971',.42);
      }
    }
    p.end();
  }
  if(far) return;
  // Coverts are shorter, shingled from the carpal joint to the shoulder.
  const across=lerp(elbow,wrist,.34);
  p.begin(root[0],root[1],1,Math.atan2(across[1]-root[1],across[0]-root[0])+Math.PI);
  p.ctx.scale(.95+f*.45,1+f*.4);
  p.shape('M5-4Q-5-21-27-15L-44-11Q-53-5-74-5Q-65 2-68 5L-75 11Q-43 15-25 23Q-10 29 3 12Q13 7 5-4Z',
    p.grad(-9,-15,-16,21,'#453043','#141525','#12101e'),pitch,1.53);
  for(let j=2;j>=0;j--) {
    for(let i=0;i<5-j;i++) {
      p.begin(-49+i*10+6*j,-6+j*7+i*1.32,.91+.18*Math.sin(i*.86+j),-.13*j+.077*i);
      p.shape('M7-4Q-8-4-18 1Q-14 3-10 3Q-12 4-14 4Q2 6 7 0',j===0?'#252438':'#161422',pitch,.71);
      p.shape('M-15 1Q-9-2-2-2Q-8-1.5-9-.8L-8-.28Z',j===0?'#7d6578':'#4c4157');
      p.stroke('M-10 1L-5 .81M-13 2L-9 2M-1-1L2 0',j===0?'#584261':'#423246',.35);
      p.end();
    }
  }
  p.shape('M7-5Q-5-21-27-15L-41-11Q-7-20 7-5M-45-10L-55-7.7-47-10Z','#dc805e');
  p.shape('M3 14Q-4 22-13 22L-12 21-18 21-15 20-22 19Q-5 19 3 14Z','#31283d');
  p.stroke('M-27-12Q-15-15-8-12M-13-11Q-5-10-2-6M-39-10L-32-11M-40-9L-37-9.3','#a8746c9e',.55);
  p.stroke('M4-5L1-8M2-5L.3-6.8M-23-13L-19-13.2','#f9ac78',.55);
  p.end();
}

/** Russet, scaly tarsus and articulated toes. The hind toe stays behind
 * the foot as the three forward toes curl during take-off. */
function foot(p:Pen,near:boolean,flex:number) {
  const gleam=near?'#eb9a66':'#9c6152';
  const grey=near?'#483848':'#302535';
  p.shape('M-4-1L1-2 3 5Q5 7 3 11L2 18 2 21Q5 23 2 24L-2 24-5 23-2 20-.29 9-1.98 7Z',grey,pitch,1.2);
  p.shape('M-3-1L-.07 7 1 8-1 21-2 22-2 19-1 9-3 6Z',pitch);
  p.stroke('M-.5 2L1.8 6 2.7 7M2.56 8L1.55 14.3M1.27 16L1.03 19.8',gleam,.81);
  p.stroke('M.33 10.6L2.65 11M.09 13L2.2 13.3M-.38 15.5L1.94 15.68M-.6 17.8L1.24 18.2',pitch,.64);
  p.stroke('M1.22 9L1.67 9.1M.2 14.2L1.46 14.45M.13 16.7L1.14 16.72',gleam,.52);
  p.begin(-1,22,1,-.68*flex);
  p.shape('M-.5-1.45L-6 .03-8 .6Q-12 3-11 6Q-10 4-7.1 3.42L.3 1.4Z',grey,pitch,1.15);
  p.stroke('M-3-.36L-7 1M-8 1.32L-9 2.49',gleam,.58);
  p.end();
  for(let i=0;i<3;i++) {
    p.begin(-1+i*.32,21.82+i*.4,.81+.2*Math.sin(i*2.3),.22*(i-1)+flex*(.55+.1*i));
    p.ctx.scale(1-i*.14,1);
    p.shape('M0-1.44L3.8-1.17Q5.6-2 6.4-.5L10.5 1.04Q13 3 12 6Q11.43 4.16 9.72 3.83L5 .97Q4.4 1.6 2.33 1.23L-.41 1.37',
      grey,pitch,1.17);
    p.shape('M10.4 1.2Q13 2 12.25 6Q11.45 4 9 3.65Z',pitch);
    p.stroke('M.2-.86L3.14-.6M4.19-.75L5.21-.72M6.75-.12L9 1.1M10 1.56L11 2.74',gleam,.71);
    p.stroke('M5.8-.28L5.45.62M8.49.83L8.03 1.74',pitch,.48);
    p.end();
  }
}

function eye(p:Pen,open:number,gaze:number,t:number,watch:number) {
  p.oval(15,-15,10.12,6.89,'#0f0c17');
  p.shape('M6-16Q7-22 15-22Q21-21 24-17Q12-22 6-16Z','#40304a');
  if(open>.018) {
    p.begin(15,-15);p.ctx.scale(1,open);
    p.oval(0,0,4.96,5.03,p.wash(-5,5,'#51232d','#ab5935','#feb957'),'#b38565',.47);
    p.oval(.31+gaze*.69-.96*watch,-.25+1.46*watch,3.44+.12*Math.sin(.88*t),3.69,pitch);
    p.shape('M-3.23-1.3Q-1-5 2.53-2.77Q.66-.37-3.23-1.3Z','#58507583');
    p.stroke('M-3.6 1.76L-3.32 2.26M-2.9 3.36L-2.34 3.63M1.28 4.17L1.46 3.62M2.31 3.83L2.34 3.29','#ffdf96',.49);
    p.oval(1.86,-2.15,1.25,1.18,'#fff6c7');
    p.oval(-1.32,-2.84,.58,.46,'#ffe1a5');
    p.oval(2.56,.32,.32,.33,'#fff2ca');
    p.end();
  }
  p.begin(15,-15,1,-.1);
  p.ctx.scale(1,.13+.87*open);
  p.shape('M-8-2Q-2-10 7-4Q-.24-8-8-2M-6 3Q-3 8 5 5Q-2 7-6 3Z','#b68b7c');
  p.stroke('M-4.9-5L-2.22-6.03M.32-6.17L1.58-6.08M-1 5.42L2 5.31','#daa779',.46);
  p.end();
  p.stroke('M7-12Q8-9 12-8M4-12L6-10M19-8L23-11M21-8L23-9','#795b6694',.49);
}

export function raven(p: Pen,b: Corvid) {
  const {t,face=1,x,y,scale=1,angle=0,lift=0,phase=t*9,beat=1,look=0,call=0,tag=0}=b;
  const f=unit(lift);
  p.begin(x,y,scale,angle,face);
  if(f>.01) wing(p,true,f,phase-.21,beat);
  for(let i=0;i<2;i++) {
    p.begin(i?5:19,-27,1,f*(.98+.32*i));
    foot(p,i===1,f);
    p.end();
  }
  p.begin(0,-36,1,-.028*Math.cos(t*4)+f*.26);
  for(let n=0;n<5;n++) {
    p.begin(-33,-4,1,.035*(n-2)+.02*Math.sin(t*5)+f*(n-2)*.045);
    p.shape('M-4-8L-93-21Q-99-17-94-12L-87-12-92-11-89-8-8 6Z',n===4?'#1c192a':'#11101f',pitch,1.3);
    p.stroke('M-82-15L-21-3','#423347',.82);p.end();
  }
  p.shape('M-82-14Q-55-22-38-25Q-14-41 18-37L37-51Q58-41 51-16Q58-8 48 3L51-5Q48 12 27 14L29 17L14 17L18 21L4 18Q-10 24-25 12L-22 16L-32 9L-42 11L-38 7Q-57-4-82-4Z',
    p.wash(-43,18,'#312638','#0e0d1a','#131121','#33253a'),pitch,2.05);
  p.stroke('M47-7Q47 6 34 11M26 13Q14 17 5 16M-70-15L-42-23',edge,1.15);
  p.stroke('M-13 11L-5 15-4 12M15 11L17 14L22 9M33 5L36 2M41-3L40 1','#67505c',.86);
  p.shape('M-10 4Q-1 15 13 14L8 10 18 13 13 8Q31 15 39 2L36 8 42 6Q33 14 26 14L15 16 13 14 4 16Z','#65506a6b');
  p.stroke('M23 7L25 11 28 8M32 6L31 8M39-3L42-7M43-5L45-9M23 14L15 15M6 11L8 13M1 10L3 13','#b0877c8e',.54);
  p.comb([16,4],[32,3],[-5,-4],10,'#322739',.5);
  const crane=(b.stretch??0)*8;
  p.begin(28-.8*crane,-35-crane+.53*Math.sin(t*4),1,-look*.54+.022*Math.sin(t*6.1));
  p.shape('M-25 11Q-15 2-12-14Q-10-32 8-34C28-35 29-28 35-16Q42-1 29 7L28 13L26 11L24 17L20 14L18 21L17 18L13 26L11 21L6 26L4 20L-4 22L-4 19L-9 21L-12 17Z',
    p.grad(-12,-37,13,23,'#433044','#1d1b30','#0d0a17','#211a28'),pitch,1.43);
  p.shape('M-12-14Q-7-33 5-31Q21-36 27-23Q18-27 11-25L15-24Q9-24 5-22L8-26Q1-22-3-19L0-24Z','#49354c');
  p.shape('M-13-10Q-9-34 11-34L18-33Q27-32 31-24L26-28 24-28Q19-33 9-32L11-31Q4-32-3-28L-.5-31Q-9-25-13-10Z',edge);
  p.stroke('M-7-26Q-4-30 3-32M7-32.9L14-32.87M18-31.97L21-31.26','#ffba81',.56);
  p.stroke('M-11-18L-6-25M-9-18L-6-21M-3-25L3-29M.8-26.7L6-29M6-26L11-29M13-27L16-27.72M18-29L25-27','#cd8a767b',.55);
  p.stroke('M-7-18L-1-24M-2-19L3-22M7-24L10-24M-10-8L-13-2M-13-6L-16-.6M-9-5L-14 4M-19 6L-14 3',pitch,.72);
  p.shape('M-9-7L-15 6L-10 3-14 10-6 1-7 4Q-2-3-1-11L-6-1Z','#46384c');
  p.shape('M-7 6L-9 10-6 9-8 15-3 12-4 17Q2 14 4 4L.5 7 2 3-5 10ZM14 3Q15 9 10 20L14 15 13 19Q17 16 17 11L15 13 18 6 15 8Z','#30273a');
  p.shape('M-10-3L-17 7-12 2-13 6-8-1ZM6 1L2 12 4 10 1 16 7 9 6 11 9 6 6 8ZM21 1L19 12 22 9 24 12 25 6Z','#493748ab');
  p.stroke('M-9-12L-10-9M-9-10L-13-4M-15-1L-17 2M-3-13L-7-4M-1-12L-3-7M-.3 4L-4 11M-1 9L-4 13M8 5L6 9M11 12L11 15M16 7L14 11M19 3L18 6M22 4L22 7M24 3L25 6','#8870889e',.51);
  p.stroke('M-13-11L-15-7M-8-16L-9-13M-11-7L-12-5M20 11L19 14M24 7L24 9',edge,.64);
  if(call>.05) {
    const jaw=new Path2D();
    jaw.moveTo(29,-9);jaw.lineTo(56,-1);jaw.lineTo(54-4*call,call*10-1);jaw.lineTo(29,-2);
    p.fill(jaw,'#6d2834',pitch,.81);
  }
  p.begin(27,-8,1,.39*call);
  p.shape('M0-3L35 6Q14 11 2 6L-3 2Z','#39303b',pitch,1.27);
  p.shape('M1 3L28 6 21 6.72 9 6Z','#6c5054');
  p.stroke('M6 6L12 6.9M14 7L19 6.8M21 6.29L25 6.2','#cc7654',.76);p.end();
  p.shape('M26-17Q51-17 61-6Q67-2 65 6L62 3Q48-1 23-7L31-8Z',
    p.wash(-16,3,'#726068','#3d3446','#0d0b14'),pitch,1.24);
  p.shape('M31-16Q61-15 64-2Q61-7 51-10L53-10Q45-13 39-13Z','#9f7663');
  p.stroke('M32-16Q45-15 54-11M55-10.4L57-9M59-7.9L63-3.8','#ffbb80',.83);
  p.stroke('M42-10L51-7.55M46-7L56-4M49-7.29L52-6M34-7L41-5.48M59-.51L62 .6','#c99d7f9e',.52);
  p.oval(37,-12,4.1,1.07,pitch,undefined,1,.16);
  p.stroke('M35-10.72Q37-9.77 39-10','#da9470',.47);
  p.shape('M23-18L35-14 27-15 34-11 26-12 31-9 25-8 22-12Z','#131321');
  p.stroke('M24-18L29-17M24-16L30-14M24-13L27-11M29-14L33-12','#726078',.55);
  const open=1-(b.blink??(ease(.91,.957,(t*.34)%1)*(1-ease(.957,1,(t*.34)%1))));
  eye(p,open,look,t,b.watchFoot??0);
  p.end();p.end();
  wing(p,false,f,phase,beat);
  if(tag>.005) {
    const root=footKnot(f);
    ribbon(p,...root,t,tag*(1+.12*f),.32+.59*f,-.3-.06*f);
  }
  p.end();
}

/** A small distant bird is read against the sky as five moving points;
 * close birds use the full shoulder rig above. */
export function rook(p: Pen,x: number,y: number,r: number,t: number,bank=0,opacity=1) {
  const c=p.ctx;
  const dy=-.29-.46*Math.sin(t),dy2=dy-.43*Math.sin(t-1.25);
  p.begin(x,y,r,bank);
  c.globalAlpha*=opacity;
  c.fillStyle='#140d1a';
  for(const sign of [1,-1]) {
    c.scale(sign,1);c.beginPath();c.moveTo(0,-.04);
    c.quadraticCurveTo(.18,-.15,.53,dy);
    c.lineTo(1,dy2);
    c.lineTo(.9,dy2+.082);
    c.lineTo(.98,dy2+.076);
    c.lineTo(.81,dy2+.166);
    c.lineTo(.94,dy2+.15);
    c.quadraticCurveTo(.66,dy+.16,.47,dy+.207);
    c.lineTo(.085,.09);c.lineTo(.13,.31);c.lineTo(0,.27);c.fill();
  }
  p.oval(0,-.013,.118,.24,'#130d17');
  p.fill([0,-.19,.21,-.16,.04,-.11],'#130d17');
  p.end();
}

export function flight(p: Pen,t: number,power=1) {
  for(let i=0;i<17;i++) {
    const k=(i*.6572)%1;
    const u=(.8137*i+.071*t+.029*t*k)%1;
    const x=1692-u*1926;
    const y=68+792*k-83*Math.sin(t*.63+3*i)+104*Math.sin(u*5.14);
    const s=6+25*((i*.43987)%1)**3;
    rook(p,x,y,s,i+6.53*t+.64*Math.sin(t*3+i),-.28*Math.sin(t*.79+i),power*(.5+.48*s/31));
  }
}

function footKnot(lift:number):V {
  return offset([5,-27],0,9,lift*1.3);
}

export function ankle(b: Corvid):V {
  const pivot=footKnot(unit(b.lift??0));
  const s=b.scale??1;
  return offset([b.x,b.y],s*(b.face??1)*pivot[0],s*pivot[1],b.angle);
}
