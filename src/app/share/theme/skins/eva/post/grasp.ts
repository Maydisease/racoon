import type {Point} from '../../../scenery/lens';
import {Brush,ease,kit,mix} from '../tram/art';
import {tones} from './expression';
import type {Portrait} from './portrait';
import {watchFace} from './watch';

const ink='#301827',crease='#913d39';

export interface Wrist {
  tilt:number;
  width:number;
  overlap:number;
  subject:Portrait;
}

/** Solve for an elbow below the shoulder/wrist line. A little perspective
 * shortening as the hand comes towards the camera keeps the elbow in the
 * frame while preserving its arc. No part of the held object drives the
 * shoulder: the paper and the fingers still share the same tip anchor. */
export function readerArm(ctx:Brush,a:Portrait,at:Point,back=false):Wrist {
  const b=kit(ctx);
  const {fill,line,wash}=b;
  const s=a.size??1;
  const adult=a.who==='father',wet=(a.wet??0)>.5;
  const [key,bright,skin,rust,bounce]=tones(a);
  const facing=a.face??1;
  ctx.save();ctx.translate(a.x,a.y);ctx.scale(s*facing,s);
  const x=(at[0]-a.x)*facing/s,y=(at[1]-a.y)/s;
  const pitch=(a.lean??0)+.009*Math.sin(a.t*2.23);
  const sx=back?116:-205,sy=back?137:143;
  const ax=sx*Math.cos(pitch)-sy*Math.sin(pitch);
  const ay=sy*Math.cos(pitch)+sx*Math.sin(pitch)+2.37*Math.sin(a.t*2.41);
  const dx=x-ax,dy=y-ay;
  const span=Math.hypot(dx,dy);
  const reach=Math.max(137,span);
  const slack=1-ease(194,483,span);
  const fore=back?186:adult?224:238;
  const upper=back?189:adult?276:257;
  const u=(upper*upper-fore*fore+reach*reach)/(2*reach);
  const v=Math.sqrt(Math.max(0,upper*upper-u*u))*(1-.26*slack);
  const ex=ax+(u*dx-v*dy)/reach;
  const ey=ay+(u*dy+v*dx)/reach;
  const theta=Math.atan2(ey-ay,ex-ax);
  const len=Math.hypot(ex-ax,ey-ay);
  const tilt=Math.atan2(y-ey,x-ex);
  const overlap=adult?16:14;
  const d=Math.hypot(x-ex,y-ey)-overlap;
  // Paint up to the hollow of the elbow. Leave its crease open towards
  // the inner radius so the forearm can bend without a thick black hinge.
  ctx.save();ctx.translate(ax,ay);ctx.rotate(theta-Math.PI*.5);
  ctx.scale(adult?1.08:1,len/226);
  const bicep='M-40 23Q-38 128-37 155L-31 209Q-30 239-9 247Q13 257 27 237L38 156Q42 138 41 24Z';
  fill(bicep,wash(-34,137,32,163,rust,skin,bright),ink,2.21);
  b.mask(bicep,()=>{
    fill('M-64 108L49 103L36 167L24 185Q14 190 9 210L-14 242L-38 230Z',rust+'cd');
    fill('M-41 123Q-4 155 44 136L38 162Q8 187-27 172L-42 169Z','#57213ba3');
    fill('M-33 164L-27 171L-29 199L-22 230L-24 240L-38 219Z',bounce+'82');
    line('M28 159L30 175M31 145L29 156M-31 179L-28 193',bright,1.61);
    line('M17 167L21 155M23 164L25 158M-16 181L-12 185M-19 180L-14 187',rust,1);
  });
  if(!back) {
    const blue=a.atmosphere==='glass'||wet;
    const cloth=adult?'#34749d':blue?'#c5cbd5':'#fae4bd';
    const shade=adult?'#234166':blue?'#897f93':'#bf826e';
    const edge=adult?'#8ec4ce':blue?'#e0ebe6':'#fff7d9';
    if(adult)ctx.scale(.96,.891);
    const sleeve='M-69-9Q-61-42-19-47Q39-54 61-4L69 20L65 43Q73 85 68 105L72 120Q75 126 70 130C43 151-21 164-59 160L-64 140L-70 127L-62 78L-67 52Z';
    fill(sleeve,wash(-61,106,63,53,shade,cloth,cloth,edge),ink,2.67);
    b.mask(sleeve,()=>{
      fill('M-65-3L-52 13L-49 46L-22 19L-40 65L-33 87L-20 51L-2 74L11 39L16 68L27 81L9 75L-7 90L-2 110L-7 121L-17 111L-25 119L-46 125L-9 141L-78 147Z',shade);
      fill('M-59 91L-22 95L-9 83L-22 101L-16 114L-56 122Z M15 115Q34 93 43 71L33 112L41 117L65 91L54 141L18 148L30 126Z',shade+'b5');
      fill('M-61 5Q-39-31 3-35Q29-27 48-10L25-12L12-3L-14-9L-33 19L-24-1L-49 9Z',edge+'b7');
      fill('M-67 136Q-14 149 69 108L76 124Q36 161-64 162Z',cloth,ink,1.77);
      fill('M-67 136Q-13 149 70 108L72 117Q38 145-65 155Z',shade+'7c');
      line('M-60 143Q-15 151 67 115M-52 157Q11 154 36 141M-38-22L-25-29M33-21Q52-7 56 8M48 49L52 84',edge,1.77);
      line('M-52-15Q-27-46 1-40M13-33Q36-25 39-15M-2-17Q-7 14-19 24M18 14L22 48M50 71L48 83L57 103M-38 92L-25 94',shade,1.34);
      line('M-59 132Q-45 136-17 135M-42 125L-35 131M43 112L59 106M28 103Q48 68 53 53',shade,1.36);
      line('M-57 138Q-49 141-41 141M17 129Q37 124 50 117',edge,1.21);
      line('M-35 148L-30 148M-23 147L-18 146M-12 146L-5 145M4 144L10 142M16 141L22 139M27 137L33 135M38 134L44 131M49 129L53 127',ink+'ad',.82);
    });
  }
  ctx.restore();

  ctx.save();ctx.translate(ex,ey);ctx.rotate(tilt);
  const width=(adult?24:19)*(back?.86:1);
  const forearm=new Path2D();
  forearm.moveTo(-11,-23);
  forearm.bezierCurveTo(20,-29,d*.19,-37,d*.34,-34);
  forearm.bezierCurveTo(d*.62,-31,d*.82,-width-1,d,-width);
  forearm.lineTo(d,width);
  forearm.bezierCurveTo(d*.71,width+3,d*.54,30,d*.32,35);
  forearm.bezierCurveTo(d*.19,38,13,36,-6,28);
  forearm.bezierCurveTo(-31,20,-34,-15,-11,-23);
  fill(forearm,wash(d*.41,-29,d*.45,34,bright,skin,skin,rust));
  b.mask(forearm,()=>{
    fill([ -24,7,d*.17,15,d*.45,18,d*.78,9,d,6,d,width+5,d*.16,47,-34,26],rust+'a0');
    fill([7,31,d*.23,28,d*.55,23,d*.77,15,d*.68,26,d*.32,39,13,37],bounce+'a8');
    fill([-11,-13,26,-19,d*.34,-26,d*.47,-28,d*.25,-18,d*.34,-17,d*.27,-13,d*.18,-15],bright+'99');
    fill([d*.44,-21,d*.87,-16,d*.98,-9,d*.85,-12,d*.88,-8],bright+'b3');
    line([4,-24,d*.24,-31,d*.34,-31],key,1.68);
    line([d*.47,-28,d*.61,-25,d*.83,-18],key,1.52);
    line([d-49,12,d-19,7,d-4,11],rust,1.14);
    line([d*.26,23,d*.36,22,d*.45,17],rust,1.03);
    line('M-23 1L-17 5M-15 9L-12 14M-16 10L-16 13M-12-10Q-6-14 4-15M4-17L9-17',rust,1.29);
    line('M-24 6Q-22 14-16 17M-14 20L-11 22M13 28L21 30',bounce,1.63);
    if(adult)for(let i=0;i<26;i++) {
      const px=17+(i*27.36)%(d*.69),py=23-(i*8.13)%18;
      line([px,py,px+3.6+i%2,py-1.2],rust+'80',.73);
    }
    if(!adult&&!back) {
      ctx.save();ctx.translate(d-51,-1);
      fill('M-16-32L12-29L17 27L-12 30Z','#58302e',ink,1.88);
      fill('M-10-20L10-20L12 20L-8 19Z','#ad5b34');
      line('M-13-26L-12-16M-10 12L-9 22M11-26L12-19M12 17L13 23','#f4a75d',1.35);
      line('M-10-17L-10-14M10 14L10 17M11 20L11 22','#ffcf8b',.88);
      watchFace(b,.27,-1,17.76,Math.PI*.5+.021);
      ctx.restore();
    }
  });
  const contour=new Path2D();
  contour.moveTo(4,-26);
  contour.bezierCurveTo(d*.12,-32,d*.2,-37,d*.34,-34);
  contour.bezierCurveTo(d*.62,-31,d*.82,-width-1,d,-width);
  // Inside the bend the contour narrows to a warm, broken crease.
  // Keep the outer elbow uninterrupted against the darker shirt.
  line(contour,wash(4,0,d*.163,0,rust+'11',rust+'ac',ink),2.13);
  const outside=new Path2D();
  outside.moveTo(d,width);
  outside.bezierCurveTo(d*.71,width+3,d*.54,30,d*.32,35);
  outside.bezierCurveTo(d*.19,38,13,36,-6,28);
  outside.quadraticCurveTo(-17,24,-21,16);
  line(outside,ink,2.13);
  ctx.restore();
  ctx.restore();
  return {tilt,width:width*s,overlap:overlap*s,subject:a};
}

/** The near hand wraps the left paper edge, thumb hidden behind the
 * sheet. As he looks up the little finger uncurls towards the corner. */
export function envelopeGrip(ctx:Brush,at:Point,w:Wrist,lower:number) {
  const {fill,line,wash,mask}=kit(ctx);
  const [key,bright,skin,rust,bounce]=tones(w.subject);
  const z=w.subject.size??1;
  const turn=w.tilt+Math.PI*.5,cos=Math.cos(turn),sin=Math.sin(turn);
  const seam=(x:number,y:number):Point=>[x*cos-y*sin,x*sin+y*cos];
  const half=w.width/z,end=w.overlap/z;
  ctx.save();ctx.translate(...at);ctx.scale(z,z);
  const hand=new Path2D();
  hand.moveTo(...seam(-half,end+.77));
  hand.bezierCurveTo(...seam(-half,end-8.41),-17.77,-8.22,-13.52,-20.18);
  hand.bezierCurveTo(-9.11,-32.87,-3.16,-42.19,7.35,-46.86);
  hand.quadraticCurveTo(14.63,-49.88,25.17,-45.83);
  hand.bezierCurveTo(35.23,-42.02,33.61,-34.68,27.37,-34.68);
  hand.lineTo(19.41,-35.56);
  hand.quadraticCurveTo(26.92,-36.77,35.76,-33.68);
  hand.bezierCurveTo(44.84,-30.02,43.16,-21.78,36.61,-21.92);
  hand.lineTo(22.59,-23.14);
  hand.quadraticCurveTo(26.61,-23.89,31.49,-22.37);
  hand.bezierCurveTo(42.59,-19.26,40.58,-10.4,33.29,-11.02);
  hand.lineTo(19.45,-11.84);
  const little=3.37*lower;
  hand.bezierCurveTo(31.46,-11.99,33.12,-3.71+little,27.17,-1.8+little);
  hand.quadraticCurveTo(23.23,.32+little,17.66,-.48+little);
  hand.bezierCurveTo(13.91,4.26+little,...seam(half,end-7),...seam(half,end+.77));
  fill(hand,wash(...seam(-34,0),...seam(29,0),bright,skin,skin,rust));
  mask(hand,()=>{
    fill([...seam(6,end+.98),...seam(10,end-4),...seam(9,end-9),21,-6,18,2,
      ...seam(half+3,end+1)],wash(...seam(6,end),16,-6,rust+'a0',rust+'52'));
    fill('M-31-57H58V7H-31Z',wash(-6,-44,-1,6,bright,skin,skin+'83',skin+'00'));
    fill('M-13-6Q-2-20 8-19L-2-6 18-16 2-1 11-3-1 6-12 10Z',rust+'3e');
    fill('M-17-7Q-11-26 4-32L-2-24 8-29-4-17-10-9Z',bright+'96');
    line('M-9-25Q-5-33 3-38M-11-14L-9-18M-3-20L4-26M2-10L10-15',bright,1.33);
    line('M-5-18L2-24M2-19L9-24M-2-4L2-8M4-5L10-9',rust+'9c',.85);
    const joints=[
      [3.2,-28,14,-36.3,27.3,-35.37,30.3,-39.14,1.07],
      [7.1,-17.6,15.47,-24.8,36.3,-22.42,40.4,-26.14,.99],
      [8.69,-7.8,17.42,-13.39,33.4,-11.55,37.7,-15.22,.93],
      [9.92,2,17.08,-1.93+little*.6,26.19,-1.91+little,29.39,-5.69+little,.77],
    ];
    for(const [i,[px,py,k,j,tx,ty,nx,ny,size]] of joints.entries()){
      const creasePath=new Path2D();
      creasePath.moveTo(px,py);
      creasePath.quadraticCurveTo(k-4.21,j-.15,k+1.3,j);
      creasePath.quadraticCurveTo(tx-2.86,ty-1.82,tx+.21,ty);
      const fold=new Path2D(creasePath);
      fold.lineTo(nx+1.82,ny-2.7);
      fold.quadraticCurveTo(k+.31,j-5,px,py);
      fill(fold,rust+'91');
      line(creasePath,wash(px,py,k,j,rust+'25',ink),1.12);
      line([k-1.05,j-9,k-2.72,j-6.67,k-2.22,j-4.39],rust,1.08);
      line([k+1.41,j-8.11,k+.8,j-6.71],crease,.61);
      line([px+1.32,py-5.23,k-4.56,j-6.8],i<2?key+'c6':bright,.82);
      ctx.save();ctx.translate(nx,ny);ctx.scale(size,size);ctx.rotate(.18+.061*i);
      fill('M-8.71-2.84Q-5.6-4.71-1-2.97Q1-.4-.51 1.73Q-5.48 2.01-8.44 1.07Q-9.25-.66-8.71-2.84Z',
        wash(-2,-4,-4,2,'#ffe4bb','#eca685'),rust,.7);
      line('M-7.36-2.12Q-4.12-3.37-2.14-2.09',key,.94);
      ctx.restore();
    }
    line('M-11-26Q-4-43 8-45.82L15-46.32',key,1.68);
    line('M24-44L29-41M26-34.67L32-33.77M24-22.06L29-21.69',bright,.94);
    line([...seam(-half+1.7,end-.15),...seam(-half+2.61,end-7.23)],bright,1.1);
    line([...seam(half-1.71,end-.99),...seam(half-2.47,end-6.8)],bounce,1.29);
    line([...seam(6,end-7),...seam(10,end-9),...seam(12,end-7)],rust,.74);
  });
  line(hand,ink,1.88);
  ctx.restore();
}

/** The index and thumb share one contact. On release the index lifts
 * first, then the other fingers fan out from their own knuckles. The
 * bases stay inside a single continuous wrist contour. */
export function pinch(ctx:Brush,at:Point,size=1,angle=0,facing=1,wrist?:Wrist,opening=0) {
  const b=kit(ctx);
  const {fill,line,wash,mask}=b;
  const [key,bright,skin,rust,bounce]=wrist?tones(wrist.subject):['#fff3ba','#ffd392','#f1a16f','#b05b47','#ff9776'];
  const adult=wrist?.subject.who==='father';
  if(adult)size*=1.17;
  ctx.save();ctx.translate(...at);ctx.scale(facing*size,size);ctx.rotate(angle);
  const tilt=(wrist?.tilt??angle)-angle;
  const radius=(wrist?.width??21*size)/size;
  const slide=(wrist?.overlap??24*size)/size;
  const ox=-slide*Math.cos(tilt),oy=-slide*Math.sin(tilt);
  const dx=radius*Math.sin(tilt),dy=-radius*Math.cos(tilt);
  const tangentX=12*Math.cos(tilt),tangentY=12*Math.sin(tilt);
  const palm=new Path2D();
  palm.moveTo(ox+dx,oy+dy);
  palm.bezierCurveTo(ox+dx+tangentX,oy+dy+tangentY,-11,-33,12,-37);
  palm.quadraticCurveTo(29,-39,32,-24);
  palm.lineTo(35,-3);
  palm.quadraticCurveTo(26,11,19,13);
  palm.bezierCurveTo(9.64,16,ox-dx+tangentX,oy-dy+tangentY,ox-dx,oy-dy);
  fill(palm,wash(-11,-26,11,22,bright,skin,rust));
  mask(palm,()=>{
    fill('M-7-5L8-15L16-18L8-9L25-5L32 5L7 21L-17 28Z',rust+'70');
    fill('M-13 11L4 9L14 12L9 18L-10 21Z',bounce+'95');
    line('M-6-18L2-23L11-26M3-9L6-12M1 1L13-4',bright,1.17);
    line('M-11 6L0 8L7 6M-8 9L-3 10',crease,.91);
  });
  const heel=new Path2D();
  heel.moveTo(19,13);
  heel.bezierCurveTo(9.64,16,ox-dx+tangentX,oy-dy+tangentY,ox-dx,oy-dy);
  line(heel,ink,2.12);
  const open=ease(0,.89,opening);
  // Rear thumb is only visible in the open pose.
  if(open>.01) {
    ctx.save();
    ctx.translate(11,-21);ctx.rotate(-.47*open);
    fill('M4 3L11-16L26-23Q35-26 35-19L25-10L22-4L17 2Z',skin,ink,1.73);
    line('M23-13L26-10M26-21L31-21',bright,1.16);
    ctx.restore();
  }
  for(let j=3;j>=0;j--) {
    const u=ease(.12*j,.63+.12*j,opening);
    const px=[5,8,11,11][j],py=-30+10.5*j;
    const len=mix([42,36,29,21][j],[65,67,58,44][j],u);
    const r=[7.38,7.14,6.82,5.94][j];
    const arch=mix([9,6,5,4][j],[1.71,.38,2.26,4.02][j],u);
    const bend=mix([7,6,5,4][j],[-.73,1,3.49,4.92][j],u);
    const y=bend-arch*.28;
    const baseY=3.77;
    ctx.save();ctx.translate(px,py);ctx.rotate(mix(-.15+j*.076,-.36+j*.191,u));
    const tip=new Path2D();
    tip.moveTo(-1,-r*.6);
    tip.bezierCurveTo(8,-r-arch*.46,len*.42,-r-arch,len*.59,-r-arch*.48);
    tip.quadraticCurveTo(len*.78,-r-arch*.32,len*.91,-r+y-1);
    tip.bezierCurveTo(len+3,y-r*.36,len+2,y+r*.48,len-4,y+r*.73);
    tip.lineTo(len*.76,y+r*.49);
    tip.quadraticCurveTo(len*.59,r-arch*.34,len*.45,r*.74-arch*.19);
    tip.quadraticCurveTo(8,r,1,baseY);
    fill(tip,wash(2,-r-arch,len*.11,r,j===0?key:bright,skin,rust));
    line(tip,ink,j===0?1.89:1.63);
    fill([len*.57,-r-arch*.23,len*.72,-r-arch*.13,len-2,y-3,len-3,y+2,len*.82,y-1],skin+'95');
    line([len*.47,-r-arch*.58,len*.43,-r+1,len*.42,-.44-r*.3],crease,.92);
    line([len*.52,-r-arch*.28,len*.49,-r-.51],crease,.72);
    line([len*.69,-r-arch*.27,len*.64,-r+1.31],crease,.72);
    if(j<3||u>.42) {
      const nail=new Path2D();
      nail.moveTo(len-11,y-3.94);
      nail.quadraticCurveTo(len-8,y-6,len-3,y-3.6);
      nail.lineTo(len-3,y+.56);
      nail.quadraticCurveTo(len-9,y+1.69,len-11,y-.86);
      nail.closePath();
      fill(nail,'#ffbb92',crease,.64);
      line([len-9.42,y-3.21,len-6,y-3.32,len-4.68,y-2.76],key,.86);
    }
    line([4,-r-1.43,len*.27,-r-arch*.52,len*.4,-r-arch*.6],key,1.09);
    ctx.restore();
  }
  // Blend the metacarpals into the wrist. Their light dies away well
  // before the knuckles, without a second outline across the hand.
  const back=new Path2D();
  back.moveTo(ox+dx,oy+dy);
  back.bezierCurveTo(ox+dx+tangentX,oy+dy+tangentY,-11,-33,12,-37);
  back.lineTo(26,-40);
  back.lineTo(21,9);
  back.lineTo(18,12);
  back.bezierCurveTo(9,15,ox-dx+tangentX,oy-dy+tangentY,ox-dx,oy-dy);
  fill(back,wash(-9,-18,19,-9,skin,skin+'bf',skin+'00'));
  // A wedge of reflected light follows the wrist into the hand. Its
  // corners follow the radial and ulnar marks even in a reverse angle.
  if(wrist) {
    const edge=new Path2D();
    edge.moveTo(ox+dx-1.1*Math.cos(tilt),oy+dy-1.1*Math.sin(tilt));
    edge.lineTo(ox-dx-1.1*Math.cos(tilt),oy-dy-1.1*Math.sin(tilt));
    edge.quadraticCurveTo(ox-dx+tangentX,oy-dy+tangentY,7,10);
    edge.lineTo(17,-23);
    edge.quadraticCurveTo(-4,-34,ox+dx+tangentX,oy+dy+tangentY);
    fill(edge,wash(ox,oy,ox+tangentX*1.6,oy+tangentY*1.6,skin,skin+'00'));
    const join=new Path2D();
    join.moveTo(ox+dx,oy+dy);
    join.quadraticCurveTo(ox+dx+tangentX,oy+dy+tangentY,1,-21);
    join.quadraticCurveTo(7,-1,ox-dx+tangentX,oy-dy+tangentY);
    join.lineTo(ox-dx,oy-dy);
    fill(join,wash(ox+dx,oy+dy,ox-dx,oy-dy,bright,skin+'8c',skin+'b2',rust+'b9'));
    line([ox+dx*.89,oy+dy*.89,ox+dx*.84+tangentX*.47,oy+dy*.84+tangentY*.47],bright,1.22);
    line(heel,ink,1.8);
  }
  const side=new Path2D();
  side.moveTo(ox+dx,oy+dy);
  side.bezierCurveTo(ox+dx+tangentX,oy+dy+tangentY,-11,-33,12,-37);
  line(side,ink,1.94);
  line('M-6-20Q1-30 10-31M1-22L10-26M5-14L12-17M7-6L12-9',bright,1.21);
  line('M-8-9Q1-21 10-21M-4-1L8-9M-1 6L8 2',crease+'99',.72);
  if(adult)line('M-8-15L-4-19M-3-21L1-24M1-10L4-14M-3 3L0 1M-11-5L-8-7',rust,.8);
  ctx.restore();
}
