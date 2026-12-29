import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {cord,slab,spray,wall} from '../descent/stone';
import {cut} from '../citadel/plate';
import {ink,mix,Pen,V} from './brush';
import {nightTown} from './vista';
import {pavement,timber} from './materials';

export {nightTown};

/** The road is a fan converging under the belfry. One edge has fallen
 * away. The remaining guard stones cast long, broken shadows on the ramp. */
function road(p:Pen):void {
  pavement(p,[1076,387],711,1108,.091);
  p.fill([165,909,1145,454,1451,462,1700,814,1712,1121,269,1067],
    p.grad(487,577,1415,918,'#1d1320','#673335','#311926'),ink,3.35);
  const v=(f:number,u:number):V=>{
    const r=f*f*.74+f*.26;
    return [mix(1148,131,r)+u*mix(260,1579,r),
      mix(474,908,r)+u*mix(-27,122,r)];
  };
  for(let i=0;i<16;i++) {
    const n=i/16,m=(i+1)/16;
    let u=0;
    while(u<1) {
      const stop=Math.min(1,u+p.rnd(.076,.179));
      slab(p,[...v(n,u),...v(n,stop),...v(m,stop),...v(m,u)],.094+.23*(1-n),.34+.72*m);
      u=stop;
    }
    for(const side of [0,1]) {
      const [a,b]=v(n,side),[x,y]=v(m,side);
      const h=9+44*m,w=8+32*m;
      if(side===0&&i>7&&i<14) continue;
      slab(p,[a-w,b-h,x-w,y-h,x+w,y-h+4,a+w,b-h+4],.25,.33+.33*m);
      slab(p,[a+w,b-h+4,x+w,y-h+4,x+w,y,a+w,b],.1,.31+.41*m);
      if(i%3!==1) continue;
      const z=.21+.81*n;
      p.begin(a,b-h,z,i%2?.06:-.03);
      slab(p,[-26,-77,26,-73,28,5,-25,4],.19,.79);
      slab(p,[-35,-87,33,-87,29,-74,-30,-72],.33,.84);
      p.fill([-27,-86,0,-132,29,-87],p.grad(-27,0,21,0,'#9d5141','#4c242c','#281728'),ink,2);
      p.line([-28,-87,0,-131,6,-90],'#cd7054',1.56);
      p.end();
    }
  }
  for(const seam of [[1013,801,961,833,979,859,834,874,704,963],
    [1031,676,971,696,925,685,905,734,881,741],[1171,932,1342,901,1531,916,1602,1008]]) {
    const edge=p.chip(seam,8,5);
    p.line(edge,'#b16346',4.55);
    p.ctx.translate(2,-2);
    p.line(edge,ink,5.26);
    p.ctx.translate(-2,2);
  }
  p.fill([245,789,806,681,951,697,595,786,547,843,1128,793,691,937,140,977],
    p.grad(326,900,833,701,'#160f1bc9','#2c1a2a94','#180e1e13'));
}

/** Half a rib vault, its concentric cuts interrupted by missing voussoirs.
 * The fracture faces remain angular at the closest push-in. */
function brokenRib(p:Pen,x:number,y:number,r:number,depth:number):void {
  p.begin(x,y,r/470);
  const n=(i:number)=>Math.PI+i*.097;
  const pos=(a:number,radius:number):V=>[radius*Math.cos(a),radius*Math.sin(a)];
  for(let i=0;i<14;i++) {
    const a=n(i),b=n(i+1);
    const base=i===13?494:470;
    const min=i===12?402:390;
    const cap=i===13?533:i===12?619:607;
    slab(p,[...pos(a,min),...pos(b,min),...pos(b,base),...pos(a,base)],.055,1.21);
    slab(p,[...pos(a,base),...pos(b,base),...pos(b,cap),...pos(a,cap)],.183,1.46);
    if(i===13) continue;
    const c=(a+b)*.5;
    p.begin(...pos(c,556),1,c+1.572);
    p.shape('M-15-28L0-39 16-27 10 24 0 37-10 26Z','#24121f','#100b12',3.21);
    p.stroke('M-12-26L0-37 14-26 9 23','#b16344',2.04);
    p.stroke('M-9-16L0-27 8-16 0 23Z','#673432',3.14);
    p.end();
  }
  for(const d of [394,451,469,479,499,515,594,608]) {
    const bend=new Path2D();bend.arc(0,0,d,n(0),n(d<490?13.8:12.7));
    p.line(bend,ink,d%2?6:10);
    p.line(bend,d%2?'#78413c':'#97503c',d%2?1.7:2.09);
  }
  for(let j=0;j<5;j++) {
    const a=n(12.45+j*.16),d=412+j*37;
    const tip=pos(a,d);
    slab(p,[...pos(a-.06,d-8),...tip,tip[0]+p.rnd(29,48),tip[1]+p.rnd(-4,25),
      tip[0]+11,tip[1]-21,...pos(a-.18,d+27)],.36,.74);
  }
  for(let h=0;h<depth;h+=75) {
    slab(p,[-470,h,-391,h,-391,h+75,-470,h+75],.032,.92);
    slab(p,[-596,h,-470,h,-470,h+75,-596,h+75],.147,.98);
    slab(p,[-534,h,-503,h,-503,h+75,-533,h+75],.233,.83);
  }
  for(const h of [0,depth-72]) {
    slab(p,[-626,h,-385,h,-390,h+17,-619,h+17],.26,.97);
    slab(p,[-615,h+17,-395,h+17,-407,h+61,-601,h+61],.13,1.21);
    slab(p,[-612,h+61,-391,h+61,-386,h+77,-618,h+77],.31,.97);
    for(let i=0;i<10;i++) {
      const x=-601+i*19;
      p.fill([x,h+21,x+13,h+22,x+7,h+54],ink,'#bf714d',1.85);
    }
  }
  p.end();
}

export function masonry(ctx:Brush):void {
  const p=new Pen(ctx,60743);
  road(p);
  p.fill([-104,-66,83,-48,76,248,132,408,50,578,143,774,-106,889],'#1d1121');
  wall(p,-115,206,122,609,89,.041);
  timber(p,[-27,650],[364,249],51,.22);
  brokenRib(p,544,466,.79*470,469);
  cord(p,[341,115],[333,275],6.3);
  p.stroke('M333 275Q313 297 336 330M333 275Q344 284 338 308M334 276L317 304',ink,4);
  p.stroke('M332 275L329 293M338 291L336 301','#a45c47',1.39);
  spray(p,158,201,.94,-.62);
  spray(p,238,135,.82,-.91,true);
  spray(p,414,129,.85,.29);
  p.pool(42,534,530,744,'#0c0a19ad','#140c203b','#16112200');
  // Ripped banner: the pole still leans into the open sky.
  p.begin(97,-38);
  timber(p,[1600,704],[1417,113],18,.44,false);
  p.fill([1400,121,1403,55,1435,111,1422,133],
    p.grad(1404,102,1425,110,'#c48659','#633331','#22202b'),ink,3);
  p.line([1403,60,1416,115],'#f4a664',2);
  p.end();
  for(let k=0;k<4;k++) {
    const y=699+k*47;
    slab(p,[1431+k*24,y-41,1625,y-109,1713,y+14,1469+k*17,y+45],.102,1.27);
  }
}

function block(p:Pen,x:number,y:number,w:number,h:number,angle:number,light:number):void {
  p.begin(x,y,1,angle);
  p.oval(3,h*.5,w*.69,h*.4,'#130d1aab');
  slab(p,[-w*.5,-h*.12,-.11*w,-.68*h,w*.39,-h*.45,w*.5,-h*.1,.1*w,.21*h],light,.96);
  slab(p,[-w*.5,-h*.12,.1*w,.21*h,.11*w,h*.66,-.43*w,.42*h,-w*.51,.25*h],light*.39,.87);
  slab(p,[.1*w,.21*h,w*.5,-h*.1,.49*w,.34*h,.11*w,h*.66],light*.19,.79);
  p.end();
}

export function shards(ctx:Brush):void {
  const p=new Pen(ctx,44889);
  const edges=new Path2D();
  for(let i=0;i<16;i++) {
    const x=p.rnd(-102,1716),y=p.rnd(920,1089);
    if(x>223&&x<664) continue;
    block(p,x,y,p.rnd(83,223),p.rnd(46,125),p.rnd(-.41,.26),.19);
  }
  for(let i=0;i<144;i++) {
    const x=p.rnd(-44,1637),y=p.rnd(913,1013);
    const w=p.rnd(2,21);
    p.fill([x-w,y,x-w*.3,y-w*.35,x+w*.5,y-2,x+w*.34,y+w*.23],i%3?'#381b21':'#733127',ink,.94);
    cut(edges,x-w,y,x-w*.3,y-w*.35);
  }
  p.line(edges,'#c5654984',1.12);
  block(p,102,936,281,127,.18,.22);
  block(p,42,822,176,118,-.09,.185);
  block(p,1399,966,183,75,-.36,.19);
  block(p,1562,888,193,167,.33,.31);
  spray(p,21,830,.78,-1.33,true);
  spray(p,1553,898,.82,1.1);
}

export const archLayers=[
  crop(nightTown,[-90,-48,1776,938],1.12),
  crop(masonry,[-95,-43,1782,1134],1.12),
  crop(shards,[-83,708,1744,368],1.07),
];

function pennant(p:Pen,t:number):void {
  p.begin(1520,96,.82,-.29);
  const cloth=(f:number,y:number):V=>[-f*188, y*(98-15*f)+f*(19*Math.sin(4.1*t+7*f)+5*Math.cos(12*f+7*t))];
  const path:number[]=[],trim:number[]=[];
  for(let i=0;i<=32;i++) {
    path.push(...cloth(i/32,0));
    trim.push(...cloth(i/32,.096));
  }
  path.push(...cloth(.62,.27),...cloth(.82,.26),...cloth(.51,.48),...cloth(1.23,.56),
    ...cloth(.96,.64),...cloth(1.13,.7),...cloth(.66,.75),...cloth(.43,.87),...cloth(.93,1));
  for(let i=27;i>=0;i--) path.push(...cloth(i/32,1));
  p.fill(path,p.grad(-175,41,0,48,'#421121','#721523','#320e20','#801b24'),ink,2.91);
  p.line(trim,'#cf6d37',1.72);
  p.line([...cloth(.3,.28),...cloth(.44,.32),...cloth(.39,.57),...cloth(.23,.51),...cloth(.3,.28)],
    '#bc6536',2.1);
  p.end();
}

export function ruins(p:Pen,f:ReelFrame,t:number,shift=0):void {
  p.begin(.47*shift,0);
  f.blit(0);
  p.end();
  pennant(p,t);
  f.blit(1);
}
