import {ease,Kit,mix} from '../../tram/art';
import {angle,Arm} from './motion';

/** A local frame for both actors. +Y runs from the wrist to the middle
 * fingertip. +X is the thumb edge, irrespective of the camera side. */
type Pair=[number,number];
const ink='#35192a',crease='#913e3b';
const fingerX=[-12.66,-4.61,4.03,12.59];
const rootY=[-.51,1.43,2.12,.82];
const radii=[3.57,3.98,4.15,3.97];
const length=[21.67,29.01,31.92,28.53];

function digit(i:number,a:Arm,near:boolean,older:boolean) {
  // The first finger controls the paper edge. The other fingers stay
  // loose underneath it. Their distal joints fold out of view first.
  const x=fingerX[i],y=rootY[i],r=radii[i];
  const first=i===3;
  const close=ease(.035+.026*(3-i),.81+.014*(3-i),a.grip);
  const lift=(1-close)*(1-.23*a.spread);
  const reach=mix(length[i],[9.78,12.17,13.26,16.13][i],close);
  const fan=(i-1.77)*(1.24+6.57*a.spread*(1-.68*close));
  const tipX=x+fan+(.8-.81*i)*close+(near?-.68:1.46)*lift;
  const tipY=y+reach+(first?.91:0)*a.spread;
  const knuckle=x+.42*fan+(.49+.72*close)*(near?-.85:.64);
  const midY=y+reach*mix(.49,.57,close);
  const nail=(older?1:.94)*mix(.91,.71,close);
  return {x,y,r,tipX,tipY,knuckle,midY,close,nail};
}

function socket(a:Arm,near:boolean,older:boolean,scale:number) {
  const delta=(angle(a.elbow,a.wrist)-a.rotation)*(near?1:-1);
  const width=(older?14.22:12.26)/scale;
  const height=(older?30:28)/scale;
  const u=Math.cos(delta),v=Math.sin(delta);
  const wrist=(x:number,y:number):Pair=>[x*u-y*v,x*v+y*u-height];
  // The arm is still inside the cuff here. Match its tangent even when
  // she bends her wrist back to receive the letter, or he lets go.
  const base=older?-3.81:-6.13;
  return {wrist,width,base};
}

function palm(b:Kit,a:Arm,near:boolean,back:boolean,older:boolean,scale:number) {
  const {ctx,fill,line,wash,mask}=b;
  const key=near?'#fff1b4':'#ffc77e',light=near?'#ffd18a':'#e9925c';
  const skin=near?(older?'#ec9463':'#ffb477'):(older?'#c06951':'#df885a');
  const shadow=near?'#b55447':'#80363c';
  const fingers=fingerX.map((_,i)=>digit(i,a,near,older));
  const {wrist,width,base}=socket(a,near,older,scale);
  const cut=new Path2D();
  cut.moveTo(...wrist(-width,base));
  cut.bezierCurveTo(...wrist(-width,base+8.14),-19,-14.9,-16.3,-2.24);
  for(let i=0;i<4;i++) {
    const {x,y,r,tipX:tx,tipY:ty,knuckle:k,midY:my}=fingers[i];
    const t=r*.84;
    if(i>0) {
      const before=fingers[i-1],gap=(x+before.x)*.5;
      cut.quadraticCurveTo(gap,Math.max(y,before.y)-.2,x-r,y+2.7);
    }
    cut.bezierCurveTo(x-r-.13,y+6.2,k-r-.47,my-2.06,k-r,my);
    cut.quadraticCurveTo((k+tx)*.5-t-.1,my*.34+ty*.66,tx-t,ty-.78);
    cut.bezierCurveTo(tx-t+.04,ty+3.33,tx+t-.54,ty+3.58,tx+t,ty-.31);
    cut.bezierCurveTo(tx+t+.39,ty-3.22,k+r+.41,my+1.76,k+r,my);
    cut.quadraticCurveTo(k+r-.11,my-2.29,x+r,y+2.4);
  }
  cut.bezierCurveTo(16.41,-6.9,16.8,-10.08,14.38,-15.31);
  cut.quadraticCurveTo(...wrist(width,base+9.43),...wrist(width,base));
  const q=near?1:-1;
  const baseLight=older?wash(...wrist(-16*q,0),...wrist(16*q,0),near?'#b5594b':'#8f4143',
    near?'#ec9f6e':'#bf6b50',near?'#ec9f6e':'#bf6b50',near?'#ffcf8d':'#ea9c70'):
    wash(-16,-4,17,1,shadow,skin,skin,light);
  fill(cut,baseLight);
  mask(cut,()=>{
    fill('M-27-43L-19-17Q-14-6-9-4L-5-8-7-4Q-5-2 4-5L9-8Q11-4 17-1L8 2 3 .2-8 3-9 9-16 11-22 5Z',shadow+'76');
    fill('M-17-7Q-16 0-8 2L-13 5-19 4Z M7-16Q4-9 9-6L16-4 18-8 10-10Z',light+'99');
    fill('M-16-23L-6-14L-4-9L-9-12L-5-6Q-13-10-16-18Z',skin+'ae');
    if(older) {
      fill('M-28-11L-30 61H26L24-14Z',
        wash(0,-14,0,22,skin+'00',skin+'4d',light+'35'));
      line([...wrist(-width+2,1.2),...wrist(-width+2.64,5.33)],near?'#ff9769':'#d57256',.91);
    } else {
      fill([...wrist(-16,-13),...wrist(16,-13),...wrist(14,3),...wrist(-7,1),...wrist(-16,4)],'#5b183e85');
      line([...wrist(-8,1),...wrist(0,3),...wrist(5,2)],crease,.81);
    }
    if(back) {
      line('M-10-16Q-7-6-12-1M-6-19L-4-5M-1-17L3-4M4-19Q12-13 12-4',shadow,.66);
      line('M-7-19L-6-15M-6-12L-5-7M-2-19L1-13M2-8L3-4M6-9L11-4',light,.83);
    } else {
      line('M-12-17Q-9-14-4-15M-11-12Q-6-7-4-7M-14-5Q-6-1 3-4M-7 1L-4-.7M0-1L4-2 M5-17Q-1-13 2-7',crease+'b6',.68);
      line('M-11-19L-7-17M-9-6L-4-5M-11-8L-7-6M-3-7L3-10',light,.71);
    }
    for(let i=0;i<4;i++) {
      const {x,y,r,tipX:tx,tipY:ty,knuckle:k,midY:my,close,nail}=fingers[i];
      const rim=new Path2D();
      rim.moveTo(x-r-1,y-1);
      rim.bezierCurveTo(x-r*.43,y+1,k-r*.91,my-2,k-r*.54,my+.36);
      rim.quadraticCurveTo(tx-r*.4,ty-1,tx+.3,ty+2.1);
      rim.lineTo(tx-r-3,ty+5);rim.closePath();
      fill(rim,shadow+'8f');
      fill([k-r+.3,my+1.3,tx-r,ty+1.26,tx,ty+2.5,tx+r,ty-.41,tx+r*.47,ty-1.7,tx+1.2,ty-.22],skin);
      const bottom=new Path2D();
      bottom.moveTo(k-r*.66,my+.17);
      bottom.quadraticCurveTo(k,my+1.12,k+r*.33,my+.01);
      line(bottom,crease+'cf',.71);
      line([k-1.26,my-1.31,k+.49,my-.87],crease+'96',.52);
      line([x+r*.62,y+3.28,k+r*.69,my-1.67],light,.83);
      line([k+r*.61,my+1.22,tx+r*.56,ty-1.97],key,.82);
      const q=close*.76+(back?1:0);
      if(q>0) {
        ctx.save();ctx.translate(tx,ty-.34);ctx.rotate(Math.atan2(k-tx,ty-my));
        ctx.scale(nail,nail*mix(.91,.62,close));
        ctx.globalAlpha*=Math.min(1,q);
        fill('M-2.48 .53Q-2.92-1.02-2.11-3.76Q-.22-5.1 2.04-3.82L2.53 .11Q.62 1.45-2.48 .53Z',near?'#ffd7a9':'#f2af7b',crease,.59);
        line('M-1.65-.23Q-.52 .1 1-.22',key,.78);
        ctx.restore();
      } else {
        line([tx-2.2,ty-2.86,tx-.54,ty-2.27,tx+.66,ty-2.69],crease+'b6',.55);
      }
      line([x-.23,y-.56,x+2.22,y-1.26],light,.67);
      line([x-r*.85,y+4.31,x-r*.36,y+2.63],crease+'a3',.57);
    }
    line([...wrist(width-1.58,3),...wrist(width-1.61,7)],key,1.02);
    line([...wrist(-width+1.29,1.74),...wrist(-width+1.62,6)],near?'#f1845e':'#d37055',1.13);
    if(near)line('M15 4L14.94 7.4M14 10L14 13',key,.84);
  });
  line(cut,ink,near?1.12:1.05);
}

function thumb(b:Kit,a:Arm,near:boolean,older:boolean,scale:number) {
  const {ctx,fill,line,wash,mask}=b;
  const key=near?'#fff7c8':'#ffcb85';
  const light=near?'#ffd29a':'#de8c62';
  const skin=near?(older?'#ef996d':'#ffb57c'):'#d27b5a';
  const shade=near?'#b55244':'#893b3d';
  const g=ease(.041,.733,a.grip);
  const tx=mix(23.51+6.15*a.spread,near?-.44:2.31,g);
  const ty=mix(9.61+5.76*a.spread,near?10.54:10.02,g);
  const k=mix(19.84,10.56,g),q=mix(-3.62,-.61,g);
  const axis=Math.atan2(ty-q,tx-k);
  const u=Math.cos(axis),v=Math.sin(axis);
  const at=(x:number,y:number):Pair=>[tx+u*x-v*y,ty+v*x+u*y];
  // Carry the fleshy base of the thumb over the lower edge of the
  // wing. Both sides of this pad meet the palm before the cuff, even
  // when the wing rolls away from us in the middle of the handover.
  const {wrist,width,base}=socket(a,near,older,scale);
  const turn=older||!near?0:ease(.05,.42,a.grip);
  const root=3.36-13.61*turn;
  const baseOfThumb=wrist(width-5.56*turn,base+2.4+5.63*turn);
  const p=new Path2D();
  p.moveTo(...baseOfThumb);
  p.quadraticCurveTo(...wrist(width-2.56*turn,base+9.43),14.38,-15.31);
  p.bezierCurveTo(16.65,-15.74,k+5.46,q-6.13,k+5.32,q-1.55);
  p.quadraticCurveTo(k+5.1,q+.24,...at(-3.57,-4.72));
  p.bezierCurveTo(...at(-.85,-5.39),...at(4.1,-3.2),...at(4.1,.11));
  p.bezierCurveTo(...at(4,2.82),...at(.76,5.89),...at(-3.12,4.78));
  p.quadraticCurveTo(k-4.81,q+3.59,k-5.46,q+1.16);
  p.bezierCurveTo(k-7.68,q-2.3,1.72,-8.38,3.81,-13.27);
  const bridge=new Path2D(p);
  const heel=new Path2D();
  heel.moveTo(3.81,-13.27);
  const heelEnd=wrist(root,base+4.62+2.31*turn);
  const turnIn=(path:Path2D)=>path.bezierCurveTo(3.13-3.08*turn,-16.1,root+5.47*turn-.82,-18.79+3.64*turn,...heelEnd);
  turnIn(heel);turnIn(bridge);
  // The thenar eminence rolls across the near edge of the paper. Its
  // pressure crease curves into the palm instead of closing at the cuff.
  const rounded=(path:Path2D)=>{
    if(!turn)path.quadraticCurveTo(...wrist(4.41,base+.67),...baseOfThumb);
    else path.bezierCurveTo(...wrist(4.41-10.2*turn,base+.67),
      ...wrist(4.41-1.16*turn,base+.67+2.64*turn),...baseOfThumb);
  };
  rounded(bridge);
  ctx.save();ctx.translate(.3,-1.2-.51*g);
  fill(bridge,shade+'33');ctx.restore();
  fill(bridge,wash(1,-14,15,-5,skin,skin,light));
  mask(bridge,()=>{
    fill([1,-11,4.82,-18.23,5.71,-17.41,...wrist(6,base+7),...wrist(-7,base+4),-5,-16],
      wash(-2,-18,5,-15,shade+'99',shade+'11'));
    line([...wrist(2,base+6.31),...wrist(5,base+8.69)],shade+'a0',.66);
    line([...wrist(width-1.64-5.61*turn,base+7.09+1.49*turn),13.03,-16.54],light,.92);
    fill([2,-11,k-.5,q-3,...at(-1,2),...at(3,3),...at(4,8),k-9,q+5,1,-7],
      wash(...at(-3,4),...at(-3,1),shade,skin));
    fill([k+2.14,q-4.39,...at(-3,-4.64),...at(-5,-.59),k-1.2,q-1.27],light+'b5');
    line([14.45,-14.7,k+3.79,q-2.58,...at(-4.56,-3.56)],key,.83);
    line([k+1.59,q-.92,k-.33,q-2.12,k-1.74,q-1.94],shade,.61);
    line([k+2.37,q-1.63,k+.48,q-3.02],crease+'97',.47);
    line([k-4.65,q+.01,k-3,q+1.64],crease,.66);
    line([5.04,-7,6.82,-5.59],shade,.62);
    ctx.save();ctx.translate(tx,ty);ctx.rotate(axis);
    ctx.scale(1-.26*g,near?1:.81);
    fill('M-3.97-3.19Q-1.12-4.05 1.83-2.77Q3.61-.26 1.87 2.36Q-.83 2.94-3.76 2.21Q-5.27-.41-3.97-3.19Z',
      wash(1.41,-3.86,-2.24,2.9,near?'#fff0bf':'#ffc38a',near?'#ffc59a':'#e68e65'),crease,.52);
    line('M1-2.39Q2.47-1.54 1.31 .68M-2-2.57L-.6-2.54',key,.69);
    line('M2.96-1.77L3.12-.14',light,.44);
    ctx.restore();
  });
  line(p,ink,1.16);
  line(heel,wash(...wrist(root,base+5),4,-12,shade+'79',shade,ink),.93);
  if(turn>0) {
    const wrap=new Path2D();
    wrap.moveTo(...heelEnd);
    rounded(wrap);
    ctx.save();ctx.globalAlpha*=turn;
    line(wrap,wash(...wrist(-6,base+5),...baseOfThumb,shade+'00',shade,ink,ink),1.03);
    const curve=new Path2D();
    curve.moveTo(...wrist(-3.2,base+6.89));
    curve.quadraticCurveTo(...wrist(3.21,base+6.98),5.53,-12.21);
    line(curve,light,.68);
    ctx.restore();
  }
  // No transverse outline at the ball of the thumb. The crease changes
  // curvature as the nail presses the wing against the index finger.
  line([4.31,-13.28,5.16,-15.73,6.43,-17.13],shade,.67);
  line([6.68,-14,7.19,-15.21],light,.72);
}

/** The prop is drawn once between the two passes, including while the
 * actors' grips overlap. A single edge runs from one wrist, between all
 * three web spaces and back up to the opposite edge of the same wrist. */
export function hand(b:Kit,a:Arm,near:boolean,front:boolean,back=false,older=false) {
  const scale=older?mix(1.077,1.104,a.spread):1;
  const {ctx}=b;
  ctx.save();ctx.translate(a.palm.x,a.palm.y);
  ctx.rotate(a.rotation-Math.PI*.5);
  ctx.scale(near?scale:-scale,scale);
  if(front)thumb(b,a,near,older,scale);
  else palm(b,a,near,back,older,scale);
  ctx.restore();
}
