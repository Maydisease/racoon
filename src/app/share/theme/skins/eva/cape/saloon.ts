import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,tau} from '../tram/art';
import {signal} from '../tram/cape';
import {coast} from './coast';
import {sonCap} from './son';

const charcoal='#1c1427',rose='#793440',gold='#e89745',light='#ffcb74';

function rail(b:Kit,x:number,y:number,z:number,w:number) {
  const {rect,wash,rand,oval,line,stipple}=b;
  rect(x,y,z,w,wash(x,y,x+z,y,'#401f27','#a94223','#f59952','#8f4529','#50202c','#241326'),charcoal,6.41);
  line([x+z-9,y,x+z-9,y+w],gold,3.68);
  for(let i=0;i<14;i++) {
    const h=y+i*w/13;
    oval(x+z*.5,h,7.85,7.38,'#c3733b',charcoal,2.93);
    oval(x+z*.49,h-2.48,3.74,2.11,light);
    line([x+z*.47-3,h+2,x+z*.47+5,h-1],rose,1.72);
    for(let j=0;j<9;j++){
      const u=x+8+rand()*(z-16);
      line([u,h,u+1,h+rand()*88],j%2?'#ffaf6677':'#79232179',.76+rand()*2.31);
    }
  }
  stipple(x,y,z,w,Math.floor(w*z*.058),'#511e2f8a',3.54,1.21);
}
function beam(b:Kit,x:number,y:number,w:number,h:number) {
  b.ctx.save();b.ctx.translate(x,y+h);b.ctx.rotate(-Math.PI*.5);rail(b,0,0,h,w);b.ctx.restore();
}

/** Looking through two windows at once. The far mullions are offset
 * from the near ones so the moving band of light can pass through. */
export const woodwork=crop(c=>{
  const b=kit(c,7852);
  const {line,fill,oval,wash,rect,rounded,rand,stipple}=b;
  rect(-221,-216,2083,347,wash(0,-133,2,130,'#191724','#562237','#ac4226','#23182a'));
  rect(-221,623,2087,698,wash(0,623,1,1111,'#67313a','#271b30','#201625'));
  for(let i=0;i<13;i++){
    const x=-173+i*160;
    fill([x,-212,x+110,-212,x+153,108,x+42,108],
      wash(x,-144,x+158,-31,'#462231','#82372c','#3e2030'),charcoal,3.32);
    line([x+2,-202,x+43,116],'#ea8f56',1.49);
  }
  beam(b,-232,87,2126,54);
  for(let j=0;j<4;j++) {
    const x=-96+j*515;
    rounded(x+11,147,477,434,34,'#57547148','#381627',12.15);
    rounded(x+11,147,477,434,34,'#34285144','#ffd095',3.26);
    fill([x+271,156,x+324,156,x+131,567,x+75,567],'#f8c48e2e');
    fill([x+337,156,x+356,156,x+168,567,x+148,567],'#ffe1972b');
    line([x+18,232,x+479,232],charcoal,13.18);
    line([x+18,235,x+479,235],'#d57239',3.82);
    rail(b,x-26,129,33,501);
    rect(x-18,144,15,213,'#121425');
  }
  beam(b,-209,577,2101,81);
  beam(b,-212,644,2096,36);
  // A run of green mohair seats. Worn piping and button tufts.
  rounded(-297,538,2220,611,128,wash(119,534,71,1021,'#548387','#31585d','#23374c','#182137','#111128'),charcoal,12.3);
  for(let j=0;j<12;j++){
    const x=-236+j*199;
    rounded(x,554,195,318,61,wash(x,529,x+21,904,'#62969a','#284d60','#254158','#17263f'),charcoal,4.46);
    line([x+22,596,x+33,578,x+49,567,x+126,565],light,1.81);
    for(let k=0;k<3;k++){
      const y=619+94*k;
      const p=x+91+Math.sin(k*3.42)*16;
      fill([p-61,y-27,p,y-4,p+54,y-18,p+16,y,p+29,y+29,p+1,y+8,p-34,y+34,p-11,y+1],'#13213583');
      oval(p,y,11.72,11.2,'#44546b',charcoal,3.54);
      line([p-5,y-7,p,y-9,p+6,y-6],'#8eb2b4',1.72);
    }
  }
  rounded(-277,799,2223,328,51,wash(0,792,0,1086,'#142039','#476377','#2e4857','#182138','#101225'),charcoal,6.73);
  for(let j=0;j<13;j++) {
    const x=-249+j*186;
    const d=(x-731)*.113;
    line([x,809,x+d,924,x+d*.91,1103],'#142335',5.78);
    line([x+3,814,x+d+3,903],'#9b8678',1.86);
  }
  line([-201,938,1826,938],'#15243b',8.82);line([-201,935,1826,935],'#799095',2.39);
  stipple(-249,549,2127,495,41166,'#0e142874',2.94,.57);
  stipple(-257,558,2132,402,31824,'#bfbfa142',2.79,.68);
  // A band of direct sun rakes the seat. Gold flakes catch on the pile.
  fill([-187,946,667,803,1332,803,723,946],'#f476442d');
  fill([718,946,1326,803,1486,803,1033,946],'#ffe99a3b');
  for(let i=0;i<5500;i++){
    const u=rand(),x=468+u*997-rand()*426,y=810+rand()*129;
    if(x>1386-(y-811)*3.68)continue;
    line([x,y,x+2+rand()*3,y+rand()],i%2?'#ffb77753':'#ff8e4338',.39+rand()*1.37);
  }
},[-194,-158,1992,1398],1.23);

export const lacquer=crop(c=>{
  const b=kit(c,88334);
  const {rect,line,wash,fill,stipple,oval,mask,rand}=b;
  // This side of the glass carries the last little beads of the squall.
  const opening='M104 824V113Q104 65 156 65H1420Q1472 65 1472 117V824Z';
  mask(opening,()=>{
    rect(80,34,1414,817,wash(859,19,964,817,'#3b132937','#2f25480e','#37407632','#13152864'));
    const w=[[-27,111],[228,308],[602,817],[851,891],[1191,1219],[1652,1702]];
    for(const [x,y] of w)fill([x,842,y,842,y+356,54,x+359,54],'#ffe4aa1f');
    for(let i=0;i<850;i++) {
      const left=i%2===0;
      const a=rand()**2.6;
      const x=left?94+1162*a:1485-731*a;
      const y=59+784*rand();
      const r=rand()**3.4*4.67+.22;
      oval(x,y,r,r*1.32,'#48293a2b');
      line([x-r*.5,y+r*.61,x+r*.3,y+r*.74],'#ffeeae96',r*.63+.28);
    }
  });
  rect(-266,-234,198,1466,'#533146');
  rect(1536,-269,391,1459,'#70332c');
  rect(-267,-261,2200,298,'#62213c');
  rect(-266,865,2223,411,wash(0,852,0,1146,'#401529','#a9271e','#b4301c','#802030','#491631'),charcoal,4.76);
  for(let i=0;i<16;i++){
    const x=-194+i*137;
    line([x,865,x,1285],'#521825',4.6);
    line([x+3,865,x+3,1285],'#ee8a489e',2.04);
    for(let j=0;j<4;j++){
      const y=932+89*j;
      oval(x+13,y,4.32,4.77,'#873223',charcoal,2.34);
      line([x+10,y-2,x+15,y-3],'#f2a041',1.83);
    }
  }
  rail(b,-92,-195,183,1268);
  rail(b,1481,-183,105,1334);
  beam(b,-274,-71,2198,125);
  beam(b,87,799,1402,87);
  rect(-272,884,2200,13,'#ffcf76',charcoal,3.2);
  rect(-249,903,2137,11,'#de6329',charcoal,2.21);
  rect(-245,915,2157,46,'#ffce79',charcoal,4.12);
  line([-263,919,1944,919],'#fff4bd',4.71);
  const frame='M94 815V114Q94 51 157 51H1418Q1484 51 1484 113V815Z';
  line(frame,charcoal,26.42);line(frame,'#c3895a',11.54);line(frame,'#5a2632',5.69);
  line('M109 793V117Q109 68 169 68H1425M1470 94V793H109','#ffe3a6',3.77);
  for(let j=0;j<2;j++){
    const u=1396+j*43;
    rect(u,384,43,127,'#c4875e',charcoal,5.36);
    rect(u+4,389,35,117,'#ab6941',charcoal,1.8);
    for(const v of [398,496])oval(u+18,v,4.63,4.56,light,charcoal,1.82);
  }
  stipple(-266,915,2221,303,19114,'#2a182966',3.04,.48);
},[-197,-205,2041,1468],.98);

export function benchLight(c:Brush,f:ReelFrame,layer:number,s:number) {
  const t=f.seconds;
  coast(c,f,493,-128-7*s,2652);
  f.blit(layer);
  const {fill,line,rect,oval,wash}=kit(c);
  for(let i=0;i<4;i++) {
    c.save();c.translate(261+361*i,-24);
    c.rotate(.03+.072*Math.sin(t*2.62-.67*i));
    rect(-13,0,26,198,wash(-13,0,13,0,'#513249','#d2844f','#492837'),charcoal,3.51);
    oval(0,174,5.43,5.78,light,charcoal,2.31);
    oval(0,230,47,47,'#7d47313a',charcoal,16.21);
    oval(0,230,47,47,'#7d473102','#ffd089',8.61);
    line([0,187,23,196,36,211],light,2.59);
    c.restore();
  }
  const bounce=signal(t);
  glow(c,1239,265,285,'#ff8734',.29+.21*bounce);
  glow(c,175,372,286,'#f69a42',.24);
  c.save();c.globalAlpha*=.37+.14*bounce;
  const u=49*Math.sin(.78*s);
  fill([865+u,111,1196+u,111,677+u,979,-175+u,979],
    wash(1031,182,288,909,'#fff8ca30','#ffd4651a','#ffbd635a'));
  c.restore();
}

export function capOnSeat(c:Brush,x:number,y:number,w:number,angle:number,up:number,flash:number) {
  const b=kit(c);
  c.save();c.globalAlpha*=1-.86*up;
  b.oval(x-27,819,w*.67,w*.084,'#150f27ac');
  b.oval(x-22,815,w*.48,w*.062,'#110e1f');
  c.restore();
  const visor=sonCap(c,x,y,w,angle);
  const u=.204*w,v=-.058*w;
  const px=x+u*Math.cos(angle)-v*Math.sin(angle);
  const py=y+v*Math.cos(angle)+u*Math.sin(angle);
  glow(c,px,py,w*.21,'#ffb734',.32+.53*flash);
  if(flash>.001) {
    glow(c,px,py,w*.08,'#fffad4',flash);
    glow(c,px,py,w*.39,'#ffe887',flash,.056);
  }
  return visor;
}
