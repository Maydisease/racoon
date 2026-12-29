import {shoe} from '../../post/leather';
import {Kit,mix} from '../../tram/art';
import {Arm,XY,add,angle,dist,rot,vec} from '../keeper/motion';
import {hand} from '../keeper/grip';
import {watchFace} from '../../post/watch';
import {Model} from './motion';

const ink='#251927',skin='#ec9f6e',lit='#fff0ba';

function along(b:Kit,a:XY,q:XY,length:number,paint:()=>void) {
  const c=b.ctx;
  c.save();c.translate(a.x,a.y);c.rotate(angle(a,q)-Math.PI*.5);
  c.scale(1,dist(a,q)/length);paint();c.restore();
}

export function leg(b:Kit,m:Model,near:boolean) {
  const {fill,line,ctx,wash}=b;
  const side=near?1:-1;
  const hip=add(m.hip,vec((m.back?37:-15)*side,0));
  const ankle=vec(m.back?side*74:near?-60:65,-40);
  const d=Math.min(489.8,dist(hip,ankle)),l=(250*250-240*240+d*d)/(2*d);
  const bend=-Math.sqrt(Math.max(0,250*250-l*l))*(m.back?-.166*side:1);
  const knee=add(hip,rot(vec(l,bend),angle(hip,ankle)));
  const navy=near||m.back?'#25263a':'#101323',edge=near?'#a77764':'#704956';
  const dark=near?'#121628':'#090d1a',fold=near?'#51506a':'#36344d';
  along(b,knee,ankle,240,()=>{
    fill('M-26 179L25 175 26 248-26 249Z',near?'#fff3dd':'#afb7cd',ink,3.39);
    fill('M-24 183L23 187 23 203-11 213-12 223-23 231Z',near?'#d2bfd1':'#656480');
    line('M-12 216L-7 222 19 219M-5 211L19 204','#97787b',1.66);
    fill('M-37-13L34-14 38 4 28 41Q36 74 33 97L27 166 35 184 31 205 6 214-32 212-42 203-34 173-37 81-32 33Z',
      wash(-42,95,36,95,dark,navy,navy),ink,4.75);
    fill('M-30-4L28 17-22 23 8 31-28 52-18 136-32 186-36 107-31 37Z',dark);
    fill('M20 42L32 79 28 138 13 173-3 182 24 146 28 88Z M-36 195L-12 182 14 153 4 178 25 191 3 207-24 207-2 188Z',
      fold+'91');
    line('M-34 179L-24 158M-25 199L13 184 25 195M23 34L10 48M-26 26L-14 37',dark,2.82);
    line('M31 36L32 81 24 165 31 184M-24 206L20 205 28 201',edge,3.05);
    line('M-28 197L-12 201 23 198',fold,1.53);
  });
  along(b,hip,knee,250,()=>{
    fill('M-47-31Q-10-47 45-29L51 44 39 161 44 207 36 241 38 256 7 265-37 259-48 244-37 193-48 106Z',
      wash(-46,86,51,84,dark,navy,navy),ink,4.63);
    fill('M-44 1L31 16-13 36 27 43-34 63-24 147-41 120 M-36 186L17 224-39 213-23 236-45 244Z',dark);
    fill('M32 42L43 74 37 153 22 203 17 130 29 94Z M-26 224L30 241 13 244-9 242Z',fold+'86');
    line('M-35 148L-31 92-37 59M-27 27L6 22M16 60L31 43 28 110M-22 197L31 221M-24 229L-5 242',dark,2.41);
    line('M46 47L39 129 33 171M38 197L39 211 32 235',edge,3.66);
    if(m.back)line('M-31 1L31 1 29 42 2 58-29 43Z M-29 12L29 12','#777086',1.93);
  });
  ctx.save();ctx.translate(ankle.x,ankle.y);shoe(b,near,m.back);ctx.restore();
}

function watch(b:Kit) {
  const {fill,line}=b;
  fill('M-17-39Q-2-37 17-39L16-16Q-1-14-16-17Z','#60362e',ink,1.13);
  fill('M-15-36L16-36L15-19L-14-19Z','#a25d37');
  line('M-16-37L-8-37M10-37L16-37M-15-19L-9-18M12-19L15-19','#f6b063',.91);
  line('M-14-34L-10-34M-14-21L-10-21M12-34L14-34M12-21L14-21','#ffc879',.71);
  watchFace(b,1.14,-28,13.2,.047);
}

export function sleeve(b:Kit,a:Arm,near:boolean) {
  const {ctx,line,fill,wash}=b;
  const tone=near?skin:'#bf6b50',shadow=near?'#b5594b':'#8f4143';
  const edge=near?'#ffcf8d':'#ea9c70',shade=near?'#c99171':'#885357';
  const light=near?'#fff8d8':'#ffd591';
  // One silhouette around both halves of the arm, even in a deep bend.
  const {shoulder:s,elbow:e,wrist:w}=a;
  line([s.x,s.y,e.x,e.y],ink,38);
  line([s.x,s.y,e.x,e.y],tone,34);
  along(b,s,e,145,()=>{
    fill('M-24 66L22 75 20 98 15 135-5 155-16 143-20 110Z',tone);
    fill('M-23 70L21 73 21 117 1 112-9 126-12 145-19 143Z',shadow);
    line('M17 104L15 128',edge,2.38);
  });
  const d=dist(e,w),elbow=new Path2D();
  ctx.save();ctx.translate(e.x,e.y);ctx.rotate(angle(e,w)-Math.PI*.5);
  elbow.moveTo(-15,-9);
  elbow.bezierCurveTo(-23,1,-25,d*.19,-22,d*.35);
  elbow.bezierCurveTo(-19,d*.57,-14.91,d*.72,-14.22,d);
  elbow.lineTo(14.22,d);
  elbow.bezierCurveTo(15,d*.81,18,d*.65,22,d*.39);
  elbow.quadraticCurveTo(26,d*.14,18,5);
  elbow.quadraticCurveTo(11,-13,-2,-15);
  fill(elbow,wash(-16,d*.76,16,d*.76,shadow,tone,tone,edge));
  b.mask(elbow,()=>{
    fill([-18,-5,-12,14,-18,33,-11,d*.62,-14,d*.91,-15,d,-25,d*.47],shadow);
    fill([22,4,17,d*.26,12,d*.4,14,d*.4,9,d*.56,11,d*.53,12,d*.67,23,d*.41],edge+'91');
    fill([-24,d*.44,-12,d*.71,-6,d*.94,-9,d,-16,d,-22,d*.62],shadow+'70');
    line([14,7,19,24,18,d*.37,14,d*.64],edge,1.77);
    line([19,18,21,d*.19,20,d*.34],light,.96);
    line([-17,d*.37,-15,d*.52,-13,d*.62],near?'#ff9567':'#e1765f',1.3);
    line('M-15 24L-13 11M-9 50L-8 63M-18 27L-18 34M5 23L10 19',shadow,.87);
    line([12,d-29,12.58,d-18,10,d-7],edge,1.38);
    line([-9,d-28,-8,d-15,-4,d-11],shadow,.76);
  });
  const contour=new Path2D();
  contour.moveTo(-15,-9);
  contour.bezierCurveTo(-23,1,-25,d*.19,-22,d*.35);
  contour.bezierCurveTo(-19,d*.57,-14.91,d*.72,-14.22,d-3);
  contour.moveTo(14.22,d-3);
  contour.bezierCurveTo(15,d*.81,18,d*.65,22,d*.39);
  contour.quadraticCurveTo(26,d*.14,18,5);
  line(contour,ink,1.52);
  if(near) {
    ctx.translate(0,d);
    watch(b);
  }
  ctx.restore();
  along(b,s,e,145,()=>{
    fill('M-44 5Q-43-46-2-39Q23-38 39-17L44 34 55 69 51 83 57 93Q38 110 8 111L-47 115-50 91-42 66Z',
      wash(-45,15,51,57,shade,near?'#ffecc5':'#c69480',light),ink,4.35);
    fill('M-41 8L-22 44-6 31-29 85 6 73-11 95 25 97-43 111-47 93-39 69Z',shade);
    fill('M-29-16L-14-28Q9-37 24-20L30 32 21 18 14 49 7 15Z',near?'#fff4cf':'#edb885');
    fill('M-46 94Q17 96 48 76L55 92Q31 113-44 113Z',near?'#f2d1a3':'#b57a67','#704651',2.83);
    line('M-39 99Q22 100 51 82M-24-22L-36-5-32 25M-6 1L-16 20-18 29M43 61L18 75','#95685d',2.32);
    line('M3-35Q23-33 34-18L40 31 51 71M-16 109Q24 106 49 93',light,3.27);
    line('M13 81L32 68M-34 85L-15 66',shade,2);
  });
}

export function fingers(b:Kit,a:Arm,near:boolean,front:boolean,back:boolean) {
  hand(b,a,near,front,back,true);
}

/** The thumb lifts the visor from below. The first two fingers then slide
 * across its top while the little ones stay folded against the palm. */
export function capHand(b:Kit,a:Arm,press:number,front:boolean) {
  const {ctx,fill,line,wash,mask}=b;
  const g=a.grip;
  ctx.save();ctx.translate(a.palm.x,a.palm.y);ctx.rotate(a.rotation+Math.PI*.5);
  if(!front) {
    ctx.translate(-9,11);ctx.rotate(.24+.27*press-.43*g);
    fill('M6 6Q-3 12-12 5C-16 3-21.6 .3-24-3Q-27-7-23-10Q-19-12-14-9L-8-6 0-6Z',
      wash(-15,-10,-9,7,'#ffcd8b','#e68c60','#a44a42'),ink,1.65);
    fill('M-23-3Q-16-5-14-2L-13-4-7-1-4 6-13 3Z','#b958468f');
    line('M-22-8.6Q-19-11-15-8M-13-6L-10-4','#ffe2a3',1.06);
    line('M-12-4L-13-1M-11 1L-12 3M-19-2L-16-2','#89433d',.83);
    ctx.restore();
    return;
  }

  // Anchor both edges to the forearm, even when the hand bends right
  // back. The thumb and four fingers straddle the bill on separate layers.
  const turn=angle(a.elbow,a.wrist)-a.rotation,cos=Math.cos(turn),sin=Math.sin(turn);
  const seam=(x:number,y:number):[number,number]=>[cos*x-sin*y,30+sin*x+cos*y];
  const fingers=[-12.91,-4.32,4.58,12.98].map((x,i)=>{
    const y=[-1.41,-3.1,-1.07,2.13][i];
    const curl=Math.max(0,Math.min(1,g+[-.32,-.22,.41,.51][i]*press));
    const len=mix([30.18,33.26,29.45,23.41][i],[11.46,12.31,9.54,7.23][i],curl);
    const lean=(i-1.54)*(.071-.058*g)-.187*g+[-.325,-.282,-.07,-.04][i]*press;
    const dx=Math.sin(lean)*len-1.95*curl,dy=-Math.cos(lean)*len;
    const jointX=x+dx*.43+1.34*curl,jointY=y+dy*.49;
    const r=[4.12,4.28,4.16,3.64][i];
    return {x,y,tx:x+dx,ty:y+dy,jointX,jointY,r,curl};
  });
  const hand=new Path2D();
  hand.moveTo(...seam(-14.22,4.11));
  hand.bezierCurveTo(...seam(-14.22,-4.77),-19,11.13,-17.03,.47);
  for(const [i,digit] of fingers.entries()) {
    const {x,y,tx,ty,jointX:k,jointY:j,r}=digit;
    const pad=r*.87;
    if(i>0)hand.quadraticCurveTo(x-r-.27,y+1.4,x-r,y-1.54);
    hand.bezierCurveTo(x-r-.04,y-3.79,k-r-.66,j+2.26,k-r,j);
    hand.quadraticCurveTo((k+tx)*.5-pad-.21,(j+ty)*.5,tx-pad,ty);
    hand.bezierCurveTo(tx-pad-.16,ty-4.31,tx+pad-.49,ty-4.33,tx+pad,ty-.84);
    hand.bezierCurveTo(tx+pad+.47,ty+1.08,k+r+.15,j-1.78,k+r,j);
    hand.quadraticCurveTo(k+r+.31,j+2.41,x+r,y-.59);
  }
  hand.bezierCurveTo(17.74,6.04,17.41,12.8,16.16,16.52);
  hand.quadraticCurveTo(...seam(14.22,-4.93),...seam(14.22,4.11));
  fill(hand,wash(...seam(-16,0),...seam(16,0),'#ffcf8d',skin,skin,'#b5594b'));
  mask(hand,()=>{
    fill('M-45-44H41V16H-43Z',wash(3,-31,0,16,'#ffca8a','#f3a673','#ef966d9a','#e6916400'));
    fill('M-18 19Q-17 11-11 7L-11 11-2 4-8 11-12 19Z M14 4L12 13 6 19 9 19 4 25 22 22 21 4Z','#b956468c');
    fill('M-18 12Q-11 6-10 2L-16-4-23-1Z M-7 17L-4 8-1 4-1 9Z','#ffd38b7f');
    line('M-12 7L-8 5M-7 4L-5 2M-.83 5L1 4M6 6L8 6M9 15L11 12M-11 14L-9 12','#a748419c',.77);
    line('M-13 6L-9 3M-8 14L-5 8M-3 3L-.5 2M4 11L6 6M-12 24L-11 20','#ffd395',.96);
    line('M-10 23Q-10 16-7 12M-4 16L-3 10M5 18L8 13','#b4524682',.62);
    line([...seam(-12.43,2.63),...seam(-12.41,-3.71)],lit,1.07);
    line([...seam(12.58,2.23),...seam(12.4,-4.65)],'#ff875e',1.07);
    for(const [i,digit] of fingers.entries()){
      const {x,y,tx,ty,jointX:k,jointY:j,r,curl}=digit;
      const side=new Path2D();
      side.moveTo(x+r+.92,y+4.08);side.lineTo(x+r*.33,y-.06);
      side.quadraticCurveTo(k+r*.76,j+.71,tx+.24,ty-.93);
      side.lineTo(tx+r*.73,ty-2.03);side.lineTo(k+r+.42,j);
      side.lineTo(x+r+.21,y);
      fill(side,'#b55247a0');
      line([tx-r*.54,ty-.48,k-r*.57,j-1.19],lit,1.18);
      line([k-r*.62,j+1.81,x-r*.62,y-1.09],'#ffd693',1.16);
      const crease=new Path2D();
      crease.moveTo(k-r*.64,j-.18);
      crease.quadraticCurveTo(k+.23,j-1.19,k+r*.64,j+.32);
      line(crease,'#a74b43',.78);
      line([k-1.11,j+1.49,k+.78,j+1.16],'#be594587',.62);
      ctx.save();ctx.translate(tx,ty);ctx.rotate(Math.atan2(tx-k,j-ty));
      ctx.scale(i===3?.83:.96,mix(.98,.5,curl));
      const lift=i<2?press:0;
      fill('M-2.51 .54Q-2.42-2.09 .05-2.07Q2.23-2.1 2.57 .36L2.32 3.19Q.84 5.14-2.2 3.84Z',
        `rgb(255,${214+lift*14},${162+lift*24})`,'#a64c40',.6);
      line('M-1.77 .22Q-.68-1.31 1.03-.84','#fff3c6',1.09);
      line('M-.64 3.23Q.58 2.74 1.62 3.04','#ffefc0',.69);
      ctx.restore();
    }
  });
  line(hand,ink,1.51);
  ctx.restore();
}
