import {Brush, Kit, kit, mix, tau} from '../../tram/art';
import type {Point} from '../../../../scenery/lens';
import type {Model} from './motion';

/** Same waxed cotton in the full figure and the folding inserts. */
export const keeperCuff={
  base:'#f5a624',sun:'#ffcb40',rim:'#ffe896',shade:'#c35718',dark:'#793137',ink:'#321d2c',snap:'#ffe5a4',
} as const;
const {base,sun,rim,shade,dark,ink,snap}=keeperCuff;
const ochre='#d7761a';
const wool='#c83425';
const wine='#702036';

export function button(b:Kit,x:number,y:number,r:number) {
  const {oval,line,wash}=b;
  oval(x+.17*r,y+.2*r,1.09*r,1.05*r,'#71362490');
  oval(x,y,r,r,wash(x-r,y-r,x+r,y+r,'#fff2b8','#e6a647','#a35229'),ink,.165*r);
  oval(x,y,r*.64,r*.64,'#925636','#ffe496',.079*r);
  oval(x,y,r*.46,r*.46,'#6f3130');
  line([x-r*.76,y-r*.44,x-r*.46,y-r*.74,x+.14*r,y-r*.83],snap,.18*r);
  line([x+r*.22,y+r*.51,x+r*.52,y+r*.33],'#f2b04b',.11*r);
}

/** Draw after the two passes of post/hands.hand. The pointing cutaway
 * has a lower wrist, so pass true when using post/hands.finger instead. */
export function keeperSleeve(ctx:Brush,xy:Point,size:number,rotation:number,facing:1|-1,pointing=false,long=false) {
  const b=kit(ctx);
  const {fill,line,wash}=b;
  ctx.save();ctx.translate(...xy);ctx.scale(size*facing,size);ctx.rotate(rotation);
  // Model the cuff in the plane of the wrist, with its seam perpendicular
  // to the forearm. The two anchor choices follow the actual elbow lines.
  if(pointing){ctx.translate(-102,204);ctx.rotate(.374);}
  else{ctx.translate(-94,122);ctx.rotate(.365);}
  if(long) {
    // Overhead shots can include all the way to the elbow. Continue
    // the sleeve over the arm without stretching the cuff or buttons.
    fill('M-112 394L-106 365 92 368Q126 448 96 549L119 607 192 1234H-239L-121 614-136 538-108 470-128 426Z',
      wash(-106,415,114,438,rim,sun,base,ochre,shade),ink,3.88);
    fill('M13 395L98 392 91 441 46 478 77 467 63 533 93 599 159 895 118 951 25 608-37 563 23 548 36 506-58 543 2 483Z',shade);
    line('M-119 430L-108 464-118 542M-103 602L-91 651',rim,4.2);
    line('M-70 539Q6 481 35 457M66 566L51 514',dark,2.3);
  }
  fill('M-63 3Q-47-21 3-17Q44-16 59 6L60 33-63 35Z',wine,ink,3.1);
  fill('M-59 17Q-30-1 53 12L52 40 81 78 77 126 84 119 91 205 86 269Q96 297 93 377L108 435H-124L-108 343-113 290-101 202-106 149-94 97-89 104-88 74-72 50Z',
    wash(-91,33,83,52,rim,sun,base,ochre,shade),ink,3.65);
  fill('M50 27Q30 62 66 82L-12 134 21 127-40 176 27 151 61 123 45 169 35 198-21 253 13 239-48 322-9 297-44 417 102 435 91 378 81 270 89 202 81 128 76 144 73 73Z',
    shade);
  fill('M-89 89L-60 68-16 62-69 122-44 108-87 179-90 146-99 208-102 177Z',rim);
  fill('M-102 341Q-97 247-39 226L-69 281-37 258Q-66 307-74 337L-72 326-86 401-103 403Z',sun);
  fill('M68 171L70 225 36 281 65 252Q49 295 70 355L82 420H97L88 377 82 276 88 208Z',dark);
  line('M-93 104Q-86 79-61 65M-81 190L-85 153-79 136M-72 238L-60 221M50 159L53 133M-45 184Q45 145 55 99',dark,2.12);
  line('M-92 133L-79 98-62 77M-85 162L-94 220M-98 280L-93 251',rim,4.1);
  fill('M-65 1Q-21-11 58 5L67 39 64 62Q7 48-66 58L-73 37Z',
    wash(-67,21,68,32,'#ffdf78',sun,base,ochre),ink,3.11);
  fill('M-66 44Q18 30 62 46L63 61Q0 47-66 57Z',shade);
  line('M-59 8Q4-1 54 12M-64 47Q-9 39 56 52',dark,1.59);
  line('M-62 2Q-36-5 10-1M-64 42Q-38 36-15 39',rim,2.93);
  fill('M-15 7L52 12 51 49-18 44-32 29Z',base,dark,2.07);
  line('M-15 10L44 14M-20 42L-29 28-15 9',rim,1.52);
  button(b,-10,27,10.8);
  ctx.restore();
}

/** The folded hood and two scarf ends live behind the shoulders. Their
 * anchors share the coat transform, but the free ends have different lag. */
export function trailing(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  const w=m.wind+.52*m.motion;
  const q=tau*m.phase;
  const t=m.t;
  const tail=(short:boolean)=>{
    const z=short ? .68 : 1;
    const drift=Math.tanh(1.17*w);
    const x=-63-z*(78+196*drift)+12*Math.sin(q-.56)*m.motion;
    const y=-318+(short?138:211)*(1-drift)+z*(19*Math.cos(3.28*t)-11*Math.cos(1.93*t))
      +21*m.motion*Math.cos(q*2-.38);
    const cy=mix(-289,y,.54)+27*Math.sin(2.44*t-.29)+13*m.motion*Math.sin(q);
    const edge=new Path2D();
    edge.moveTo(-46,-341);
    edge.bezierCurveTo(-111,-339,-104,-283,-145,cy-21);
    edge.bezierCurveTo(-191,cy-35,x+46,y-30,x-6,y);
    edge.quadraticCurveTo(x+15,y+9,x+6,y+37);
    edge.bezierCurveTo(x+21,y+24,x+42,y+18,x+59,y+27);
    edge.quadraticCurveTo(-123,cy+37,-41,-296);
    fill(edge,short?'#982431':wool,ink,3.91);
    const fold=new Path2D();
    fold.moveTo(-51,-319);
    fold.bezierCurveTo(-111,-328,-126,cy+31,x+71,y+5);
    fold.quadraticCurveTo(x+45,y-1,x+5,y+31);
    fold.quadraticCurveTo(x+27,y+19,x+59,y+27);
    fold.quadraticCurveTo(-123,cy+37,-41,-296);
    fill(fold,wine);
    const seam=new Path2D();
    seam.moveTo(-57,-335);seam.bezierCurveTo(-113,-335,-109,-276,-146,cy-16);
    seam.bezierCurveTo(-190,cy-29,x+45,y-25,x,y+1);
    line(seam,short?'#d85829':'#ff9c56',3.47);
    for(let j=0;j<5;j++){
      const yy=y+7.82*j;
      const xx=x+Math.sin(Math.PI*j*.22)*5;
      line([xx,yy,xx-8-6*Math.cos(t*4.43+j*1.62),yy+3+4.7*Math.sin(t*4.92+j*.52)],
        j%2?wine:wool,3.49);
    }
  };
  ctx.save();ctx.translate(m.hip.x,m.hip.y);ctx.rotate(m.lean);
  tail(true);tail(false);
  if(m.back){ctx.restore();return;}
  const back=-141-24*m.bodyTurn;
  const hood=new Path2D();
  hood.moveTo(-39,-344);
  hood.bezierCurveTo(-107,-356,back,-333,back-6,-288);
  hood.bezierCurveTo(back-27,-261,back+21,-220,-119,-210);
  hood.quadraticCurveTo(-56,-206,-18,-275);
  fill(hood,wash(back,-334,-42,-213,sun,base,ochre,shade),ink,4.48);
  fill([back+7,-266,-108,-282,-116,-271,-61,-293,-52,-249,-83,-224,-121,-216],
    shade);
  line([back+8,-266,-126,-294,-89,-308,-63,-311],dark,2.43);
  line([back+7,-299,-118,-322,-91,-332,-74,-333],rim,3.47);
  ctx.restore();
}

function placket(b:Kit,m:Model,center:number,hem:number) {
  const {fill,line}=b;
  const k=m.bodyTurn,blow=22*m.wind+28*m.motion;
  const lower=center+18-blow*.42;
  const seam=new Path2D();
  seam.moveTo(center-15,-257);
  seam.bezierCurveTo(center-8,-157,center-12,-97,lower-17,hem-38);
  seam.lineTo(lower-16,hem-8);seam.lineTo(lower+13,hem-15);
  seam.quadraticCurveTo(center+19,-89,center+8,-251);
  fill(seam,'#f0a225',dark,2.67);
  const rimLine=new Path2D();
  rimLine.moveTo(center-12,-239);
  rimLine.quadraticCurveTo(center-7,-52,lower-13,hem-18);
  line(rimLine,'#ffe277',2.16);
  for(let i=0;i<4;i++) {
    const x=mix(center-2,lower-2,i*.251);
    const y=-210+87*i;
    button(b,x,y,8.54*(.83+.17*k));
  }
}

function pocket(b:Kit,x:number,y:number,width:number,tilt:number) {
  const {ctx,fill,line}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(tilt);ctx.scale(width/64,1);
  fill('M-31-31Q6-23 31-27L35 21 26 44 2 49-31 37Z',shade,dark,2.41);
  fill('M-31-31Q6-27 30-30L24 24 7 38-26 32Z',base,dark,2.14);
  fill('M-36-42L33-35 31-13 1-4-38-18Z',sun,dark,2.47);
  line('M-32-38L27-32M-34-15L-1-1 29-11',rim,2.68);
  line('M-22-11L-20 29 4 34 20 25M-26 28L-25 18',ochre,1.42);
  button(b,1,-21,6.52);
  ctx.restore();
}

/** A bell-shaped raincoat. The side seam is partly hidden by a pleat.
 * A separate, darker under-hem rolls out when the wind catches it. */
export function oilskin(b:Kit,m:Model) {
  const {ctx,fill,line,wash,mask}=b;
  const k=m.bodyTurn,q=tau*m.phase,t=m.t;
  const w=m.wind+.64*m.motion;
  const shift=7*m.breath;
  const x=79*(1-k);
  const a=142+16*k+26*Math.cos(t*3.14)*m.wind+127*w;
  const d=23*Math.sin(t*3.73-.28)+14*m.motion*Math.sin(q-.87);
  const front=125+31*k+8*Math.sin(t*2.39)+7*m.motion*Math.cos(q);
  const y=126+5.62*Math.cos(t*2.41)+3.72*m.breath;
  const back=y-51*w-51*m.motion+d+6;
  ctx.save();ctx.translate(m.hip.x,m.hip.y);ctx.rotate(m.lean);
  const inside=new Path2D();
  inside.moveTo(-a,back-24);
  inside.bezierCurveTo(-a+46,back+63,-93,y+16,-38,y+23);
  inside.bezierCurveTo(51,y+34,front+12,y+15,front-7,y-34);
  inside.lineTo(-120,28);
  fill(inside,wash(-a,back,front,y,dark,'#5d2733','#873526'),ink,3.93);
  const coat=new Path2D();
  coat.moveTo(-69,-294+shift);
  coat.bezierCurveTo(-116,-288+shift,-116,-230,-104,-177);
  coat.quadraticCurveTo(-101,-107,-116,-71);
  coat.bezierCurveTo(-121,-43,-a*.72,-27,-a-8,back-39);
  coat.quadraticCurveTo(-a+17,back-23,-a,back+5);
  coat.bezierCurveTo(-a+51,back-23,-80,y+17,-36,y+1);
  coat.bezierCurveTo(23,y-21,72,y+6,front,y-13);
  coat.quadraticCurveTo(front+7,y-39,front-9,24);
  coat.bezierCurveTo(111+8*k,-71,86+13*k,-104,100+10*k,-174);
  coat.quadraticCurveTo(116+4*k,-232,82+7*k,-275+shift);
  coat.quadraticCurveTo(37,-334+shift,-69,-294+shift);
  fill(coat,wash(-155,-216,104,42,shade,base,sun,base),ink,4.52);
  mask(coat,()=>{
    // A single shape wraps under the arm and continues into the shadow
    // in the flying folds, keeping the illuminated panels broad and clean.
    const side=new Path2D();
    side.moveTo(-121,-291);
    side.lineTo(-36,-253);
    side.bezierCurveTo(-59,-201,-52,-148,-33,-120);
    side.lineTo(-62,-149);side.lineTo(-66,-82);
    side.lineTo(-44,-124);side.lineTo(-54,-54);
    side.quadraticCurveTo(-99,-1,-79,55);
    side.lineTo(-119,87);side.lineTo(-84,58);
    side.quadraticCurveTo(-125,y+17,-163,y+27);
    side.lineTo(-a-43,y+54);side.lineTo(-a-32,-201);
    fill(side,shade);
    fill([-a-2,back+4,-a+7,back-25,-136,-6,-176,48,-119,8,-93,40,-125,66,
      -101,59,-132,y+19],ochre);
    fill([-a,back-38,-a+47,back-56,-132,-12,-112,-73,-130,-23,-a+51,back-66],
      '#ffbc3b');
    fill('M-76-106Q-48-63-27-64L-56-56-82-69-84-56-104-59Z',dark);
    fill('M-76-110L-48-91-14-82-50-71-67-83-87-78Z',ochre);
    fill('M-53-203Q-35-139-24-129L-19-148-14-131-31-97-15-111-43-63Z',ochre);
    fill('M76-211L109-189 97-158 90-110 70-84 89-99 82-62 97-53 103-41 103-13 77-50 67-56 78-55 74-82 85-122 77-134Z',
      '#cd5c1c94');
    fill('M-47-101Q-17-94 3-104L-12-98 9-94-37-83Z',sun);
    const under=new Path2D();
    under.moveTo(-a+13,back-3);
    under.bezierCurveTo(-a+38,back-72,-118,21,-113,-11);
    under.quadraticCurveTo(-144,34,-150,60);
    fill(under,base);
    const flap=new Path2D();
    flap.moveTo(-a+9,back-13);
    flap.quadraticCurveTo(-a+46,back-39,-89,y-4);
    flap.lineTo(-43,y+26);flap.lineTo(-a,y+26);
    fill(flap,'#8b3026a6');
    const seam=new Path2D();
    seam.moveTo(-a+4,back-5);
    seam.bezierCurveTo(-a+45,back-37,-72,y+4,-39,y-8);
    seam.quadraticCurveTo(52,y-19,front-3,y-21);
    line(seam,'#953c228f',2.12);
    line('M-74-148L-61-100-70-88M-78-71L-60-62-29-75M-61-62L-71-31M108-186L94-136 99-108M92-54L100-43',dark,2.31);
    if(m.back) {
      fill('M-106-243L-12-262 114-219 109-151 38-122 26-124-16-109-75-125-111-119Z',
        '#a84323');
      fill('M-114-246L-8-284 117-231 101-169 24-137-23-126-98-143-124-158Z',
        wash(-81,-186,96,-133,shade,base,sun),dark,2.86);
      line('M-88-147L-12-136 19-144 101-175M-76-68Q-15-31 79-63',dark,2.21);
      line('M-82-140L-20-129 29-140M-58-56L-36-51-7-49M56-55L76-61',rim,2.27);
      fill('M-19-49L-38 38-31 11-32 47-49 108-30 98-20 49-12 77-3 63-11 38Z','#d9701d');
      fill('M19-32Q58 55 64 118L76 122 53 27 49 40Z',sun);
      line('M-17-35L-22 13-32 71M-39 93L-43 107M46 56L58 97',ochre,2.01);
      fill('M-80-78Q-19-57 69-75L77-52Q-7-27-85-54Z',base,dark,2.78);
      line('M-73-74Q-20-58 65-71M-84-56L-59-50',rim,2.37);
      for(const x of [-61,54])button(b,x,-60,7.41);
      return;
    }
    if(k>.31) {
      ctx.save();ctx.globalAlpha*=Math.min(1,(k-.31)*2.62);
      pocket(b,99,19,51,.24);ctx.restore();
    }
    pocket(b,-42-45*k,22,68+9*k,-.19-w*.07);
    placket(b,m,x,y);
  });
  const flare=new Path2D();
  flare.moveTo(99,-206);
  flare.quadraticCurveTo(94,-133,front-26,-28);
  flare.quadraticCurveTo(front,2,front-5,y-42);
  line(flare,'#ffe282',3.86);
  line([-a-6,back-38,-a+14,back-26,-a+2,back+1],rim,2.88);
  ctx.restore();
}

export function scarf(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  const k=m.bodyTurn,h=5*m.breath;
  const offset=-11+11*k;
  ctx.save();ctx.translate(m.hip.x,m.hip.y);ctx.rotate(m.lean);
  ctx.translate(offset,h);
  // Wool inside the stiff, weatherproof collar. Three stacked folds
  // overlap a warm line of cheek light cast back onto the chin.
  fill('M-123-276Q-132-313-82-329L-64-339 4-322 62-339Q99-337 112-285L91-259 22-218-87-223Z',
    shade,ink,4.17);
  fill('M-94-308Q-105-328-86-351L-72-363Q-35-351 2-349L54-354Q74-356 83-333Q92-302 78-281L61-259 3-245-83-274Z',
    wash(-91,-315,62,-286,wine,'#a51e28',wool,'#f15531'),ink,3.62);
  fill('M-73-348Q-23-324 26-335L61-353Q46-310 35-312L76-314Q53-287 6-293L23-300-56-312Z',
    wine);
  fill('M-78-314L-39-304-51-303-10-297-20-292 4-275-32-285-65-296Z','#e8492d');
  fill('M-73-346Q-39-337-23-330L19-334 34-331 13-320-42-328Z','#912032');
  line('M-78-319Q-24-287 55-300M-46-281L-9-273 34-280M64-319L78-324',wine,2.15);
  line('M-83-348L-75-357-50-350M46-346L65-347 72-338M69-289L78-307','#ff9954',3.08);
  // Wool picks up the low red bounce in its seams while the collar
  // catches a harder light. Each row follows the curvature of the fold.
  fill('M-89-337Q-69-358-44-351L-27-344L-47-342L-31-333L-52-341L-58-336Z','#e44031');
  fill('M-67-307L-39-299Q-6-282 35-294L-2-284L-25-288L-22-285Z','#f55e39');
  fill('M-33-339L-13-333L27-336Q46-338 59-348L52-337L15-329L-1-331L7-327Z','#6a233889');
  line('M-85-338Q-62-330-48-327M-43-325Q-28-318 9-318M23-324L29-325M51-340L57-347M43-317L39-312',wine,1.37);
  line('M-79-344L-63-340M-69-340L-60-336M-38-313Q-18-308-3-309M17-302L33-304M74-320L79-326','#ff7244',1.12);
  for(let i=0;i<17;i++) {
    const x=-70+8*i;
    const y=-353+10*Math.sin((i+1)*Math.PI/19);
    line([x,y,x+3.4,y+.93-.081*i],'#ff9c5f',.91);
    if(i%2===0)line([x+2.1,y+4.1,x+5.62,y+5.17],'#872637',.84);
  }
  const meeting=74-63*k;
  const flap=new Path2D();
  flap.moveTo(-133,-313);
  flap.quadraticCurveTo(-112,-291,-57,-295);
  flap.bezierCurveTo(-21,-296,meeting-13,-283,meeting,-235);
  flap.quadraticCurveTo(meeting-16,-247,meeting-34,-248);
  flap.quadraticCurveTo(-80,-230,-138,-278);
  fill(flap,wash(-115,-318,-23,-251,base,sun,base),ink,3.73);
  const fold=new Path2D();
  fold.moveTo(-114,-277);fold.quadraticCurveTo(-53,-279,meeting-9,-252);
  line(fold,'#bf5d1c',2.14);
  const upper=new Path2D();
  upper.moveTo(-119,-302);upper.quadraticCurveTo(-88,-288,-55,-292);
  upper.quadraticCurveTo(meeting-18,-289,meeting-4,-243);
  line(upper,rim,2.9);
  fill([meeting+2,-238,meeting+4,-267,92,-302,108,-292,91,-273,92,-263,meeting+24,-255],
    sun,ink,3.18);
  line([meeting+11,-266,91,-299,103,-293],rim,2.63);
  const cord=new Path2D();
  const pend=10*m.wind*Math.sin(m.t*3.4)+8*m.motion*Math.sin(m.phase*tau);
  cord.moveTo(meeting-38,-269);
  cord.quadraticCurveTo(meeting-45,-230,meeting-48-pend,-196);
  line(cord,ink,6.78);line(cord,'#e4b96f',3.24);
  b.rounded(meeting-54-pend,-204,12,22,5,'#70403a',ink,2.21);
  line([meeting-51-pend,-202,meeting-51-pend,-193],snap,2.31);
  b.oval(meeting-38,-269,5.69,6.1,'#edb447',dark,1.82);
  b.oval(meeting-38,-269,2.54,3.02,'#6d3539');
  ctx.restore();
}
