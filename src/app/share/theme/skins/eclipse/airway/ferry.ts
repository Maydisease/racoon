import type {Brush} from '../../../scenery/paint';
import {Plate} from '../citadel/plate';
import {bloom,flame} from '../fire';
import {drawChild} from '../hearth/child';
import {Pen,Sign} from '../hearth/brush';
import {bead,fleur,gild,metal} from './brass';
import {blink,pennant} from './fabric';

const ink='#1b0e1b';
const brass='#a15a20';
const gold='#e6a341';
const glint='#fff199';

function finial(p:Plate, x: number, y: number, size=1):void {
  const c=p.c;
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  p.fill([0,-13,1.48,-5,3.28,-1,4,2,1.39,5,1.07,8,-1.07,8,-1.42,5,-4,1,-3.34,-2,-1.35,-5],brass,ink,1.03);
  p.line([-.25,-9,-.7,-3,-2,1,-.78,4],glint,.92);
  p.line([-3,5.24,2.73,5.24],gold,1.26);
  bead(p,.48,.92,1.59);
  c.restore();
}

/** A hexagonal leaded light. The taper and panes are shared by the boats,
 * carriage and wharf so their cast ribs have the same profile up close. */
export function beacon(p:Pen, t:number, x:number, y:number, scale:number, heat=1, small=false):void {
  const c=p.ctx;
  p.begin(x,y,scale);
  const light=heat*(.91+.064*Math.sin(t*6.74+x)+.035*Math.cos(t*10.7));
  if(light>0) bloom(c,0,0,67,light*.81);
  const shell=metal(p,-18,18,'#673720','#ffc355','#9a4e17','#563124','#f8a83f','#743716');
  p.shape('M-18-20L-8-24H8L18-20V17L8 23H-8L-18 17Z',shell,ink,2.67);
  p.shape('M-16.6-18L-8-15H8L16-18V16L7 19H-8L-16.6 16Z',
    heat>.13?p.wash(-21,20,'#e6791c','#ffc74a','#fffbc8','#ffb239','#dd5911'):'#4a3443');
  if(light>.13) {
    p.pool(0,-.8,18,17,'#ffffff','#ffffbcee','#ffe37200');
    if(!small) flame(c,0,10,.34,t,.05,light,false);
  }
  if(!small) {
    p.stroke('M-17-15L-9-6 0-15 8-6 17-15M-17 2L-8 11 8-6 17 2M-16 15L-8 9 1 18 8 9 17 15 M-9-6L8 10M-17 2L-8-7M9 10L17 1',
      '#9e4a22ac',.71);
    p.stroke('M-13-13L-10-10M10-6L14-2M-4-6L1-1','#ffffda9b',1.37);
    p.stroke('M-16-14L-11-1-9-8M9-9L13-4 16-13 M-6-12L0-9 6-12 M-8 16L-4 12 0 16 4 12 8 16',brass,.69);
  }
  for(const side of [-1,1]){
    p.line([side*8.8,-17,side*8.2,19],ink,2.87);
    p.line([side*9.1,-15,side*8.92,18],gold,1.22);
    p.line([side*17,-18,side*17,16],brass,1.8);
    p.line([side*16.4,-15,side*16.4,14],glint,.7);
  }
  p.shape('M-21-20Q-17-30-5-32L-3-36H3L5-32Q17-30 21-20L17-17 8-14H-8L-17-17Z',shell,ink,1.6);
  p.stroke('M-20-20L-8-17H8L20-20 M-8-17Q-9-24-3-32M9-17Q9-24 3-32',ink,1.85);
  p.stroke('M-18-22L-8-18H8L18-22 M-16-25Q-10-30-5-30M-6-21L-4-28M10-20L8-27',glint,1.01);
  p.shape('M-20 15L-8 18 8 18 20 15L16 22 6 27H-6L-16 22Z',shell,ink,1.74);
  p.stroke('M-18 16L-8 20H8L19 16M-10 23L-4 25H5L9 23',glint,1.07);
  if(!small) {
    p.stroke('M-14 20L-12 22-10 21-7 23-4 21-1 23 1 21 4 23 7 21 10 22 14 20 M-13-22L-10-24 M-6-21L0-26 6-21M10-24L14-21',ink,.87);
    bead(p,0,-23,1.52);
    p.clip('M-18-20L-5-32H5L18-20 17 17 8 24-8 24-17 17Z');
    p.weave(0,-5,.39);
    p.end();
  }
  finial(p,0,-37,.72);
  if(light>0) bloom(c,2,1.9,28,light*.41);
  p.end();
}

export function boatFlags(p:Pen,t:number,variant:number):void {
  pennant(p,t,-94,-159,-76,16,.86+Math.cos(t*1.33)*.23,variant===2);
  pennant(p,t+.51,-94,-146,-52,5.45,.82,variant===2);
  if(variant===1)pennant(p,t+1,48,-164,-51,13,.86,true);
}

function canopy(p:Pen, t:number, variant:number,rigged:boolean):void {
  const c=p.ctx;
  // The spindle is also a vane. The double pennant reads as the boat's
  // direction when all that remains of the hull is a spot in the sunset.
  gild(p,[-92,-30,-93,-164],2.57);
  finial(p,-93,-166,1.02);
  if(rigged)boatFlags(p,t,variant);
  const frame='M-116-25L-112-97C-105-113-83-119-74-121Q-55-125-42-129 Q-27-123-11-119 C8-113 42-117 56-102L60-10';
  gild(p,frame,3.42);
  const arc='M-111-87Q-95-113-76-103Q-58-111-42-124Q-22-107-6-103Q27-115 55-92';
  gild(p,arc,2.14,glint,brass);
  const roof='M-111-95Q-102-105-88-111L-56-117-42-128-25-120Q-1-116 23-113L43-106Q10-110-6-101Q-28-109-42-119Q-61-104-76-101Q-99-106-111-90Z';
  p.shape(roof,p.wash(-127,-91,'#ffe084','#dc822e','#72411b','#331123'),ink,1.22);
  p.clip(roof);
  p.weave(-35,-104,.96);
  p.end();
  for(let i=0;i<8;i++){
    const x=-100+i*19.7;
    const h=-106.6-12.2*Math.exp(-((x+42)**2)/350);
    p.line([x,h,x+2,h+4,x+9,h+3],glint,.93);
    bead(p,x,h+2,1.3);
  }
  for(const side of [-1,1]){
    p.begin(side===-1?-110:55,-95,side===-1?.86:1,0,side===-1?1:-1);
    gild(p,'M-1 22 Q3-5 23-8 C34-9 26-20 19-14 C12-8 21-4 23-9',1.36,glint);
    fleur(p,9,-10,6);
    p.end();
  }
  p.stroke('M-109-89L-112-24M54-97L58-16','#ffe798',1);
  p.stroke('M53-86L51-80 52-77 51-71 54-65 M54-36L53-31 M-60-113L-41-124-23-114 M-37-117Q-25-108-11-105',
    '#8e4b23',.65);
  p.stroke('M-42-117L-46-114-42-111-38-114Z M43-96L48-98 49-94 44-93Z',glint,.82);
  gild(p,'M-77-99Q-53-104-42-82 Q-31-105-6-101 M-87-98L-90-30',1.45);
  p.shape('M-48-107Q-41-114-35-107L-42-85Z','#874223',ink,1.16);
  p.stroke('M-46-108L-42-99-40-107',glint,1.08);
  finial(p,-42,-135,1.27);
  p.shape('M-124-38Q-53-22 1-25Q68-24 131-42L127-15Q18 19-115 3Z',
    p.wash(-38,1,'#bd722e','#754521','#472331','#130f20'),ink,2);
  p.stroke('M-116-34Q-30-4 120-37',gold,2.42);
  for(let i=0;i<12;i++){
    const x=-105+i*17;
    const y=-22-.0008*x*x;
    p.line([x,y,x+4,y+17],'#33141c',1.6);
    p.line([x+1.6,y,x+5,y+15],'#ffc359',.76);
  }
  gild(p,'M-105-20L-102-42-91-47-80-42-79-20 M-60-21Q-54-33-58-39Q-51-48-44-39Q-48-31-41-24',2.13);
  beacon(p,t+1,-92,-68,1.31,1,variant!==0);
  beacon(p,t-.86,-51,-60,.78,.88,variant!==0);
  // Bent stem carries the pilot lamp out beyond the bow.
  gild(p,'M87-20Q112-37 108-72L113-93',3.42);
  gild(p,'M94-26 Q95-52 114-50Q124-48 118-43Q112-37 110-46',1.55);
  p.shape('M100-56L124-56 116-51 112-42 107-51Z',brass,ink,1.18);
  p.stroke('M100-56L111-53 123-55',glint,1.07);
  beacon(p,t,112,-76,.89,1,variant!==0);
  if(variant!==0) {
    beacon(p,t,4,-55,1.08,1,true);
    if(variant===2) beacon(p,t,46,-47,.72,.93,true);
  }
  if(variant===1) {
    c.save();
    c.translate(12,0);
    gild(p,'M32-104L36-169',1.74);
    finial(p,36,-170,.91);
    c.restore();
  }
}

function hull(p:Pen, t:number, variant:number):void {
  const bow='M-136-40 C-86-19 25-4 133-42 C122 2 79 40 2 54 Q-39 51-78 36 Q-121 17-136-40Z';
  const c=p.ctx;
  p.shape(bow,p.grad(-126,-27,77,49,'#4c2d23','#25213a','#152039','#242034','#3b1b22','#41221a'),ink,3.39);
  p.clip(bow);
  p.stroke('M-137-27Q-65 16 119-22 M-130-21Q-48 25 118-17 M-89 30Q-26 63 75 27','#733919',3.42);
  p.stroke('M-126-23Q-51 10 115-21M-90 31Q-25 60 82 20',gold,.9);
  for(const side of [-1,1]){
    p.begin(side<0?-3:5,-3,side<0?1:1.03,-side*.056,side<0?-1:1);
    const panel='M34 4Q62-7 104-13 Q85 22 40 36Z';
    p.shape(panel,p.grad(40,0,88,31,'#62341c','#7d3216','#3e2221'),ink,1.52);
    gild(p,panel,1.39);
    p.shape('M56 1Q47 15 46 27 Q63 23 74 2L67 3 64 10 62 2Z','#dd9a41',ink,1.36);
    p.stroke('M45 31Q47 1 67 1 Q97 1 91-7 Q89-13 81-8 Q77-5 82-2','#ffdb70',1.62);
    p.stroke('M48 29Q53 12 67 2M61 20Q59 12 62 9M53 9Q53 13 51 17',brass,.91);
    gild(p,'M42 31 C85 15 89-9 70 6 Q59 20 74 16 Q78 13 75 10Q71 9 71 13',1.12,glint,brass);
    p.stroke('M48 23L50 14 55 10 M47 17L43 14 44 26 M66 14L60 22 53 26 M90-8L96-9 94-2 M70-4L58-1 63 0 M34 34Q22 46 14 40 M36-9Q28-2 20-4 Q13-5 18 1Q21 3 22-1',gold,1.02);
    p.stroke('M36 28L39 9 35 7 32 17 M93-10Q82-6 77-6 M66 18Q53 28 46 28','#ffde71',.67);
    fleur(p,42,9,5.2);
    p.stroke('M-2-12L21 44 M46-19L33 48 M105-28Q84 7 73 23',ink,5);
    p.stroke('M-2-12L21 44 M46-19L33 48 M105-28Q84 7 73 23','#e99236',2.42);
    p.stroke('M46-18L32 48M106-28Q83 7 72 23','#ffed99',.94);
    p.end();
  }
  const stove='M-30 35L-32 21Q-33 11-17 7Q-2 5 0-4 Q6 5 22 7Q33 11 31 21L28 35Q1 45-30 35Z';
  p.shape(stove,p.wash(-3,39,'#6f2914','#df6213','#ffad21','#ffa526','#ffec84'),ink,2.1);
  p.clip(stove);
  if(!variant) flame(c,1,35,.81,t,.17,.84,false);
  else p.pool(0,25,35,22,'#fffcc2','#f8b435','#dc421a00');
  p.stroke('M-29 4L-6 38M-8 2L16 39M13 3L30 25 M26 4L5 35 M5 3L-19 38 M-13 10L-29 29','#874017aa',1.02);
  p.end();
  gild(p,stove,1.55,glint);
  p.stroke('M-130-34Q-118-8-93 14Q-61 40 2 47Q91 31 129-33',gold,2.54);
  p.stroke('M-83 29Q-50 45-8 49M8 49Q51 39 82 17M-125-28L-118-21-112-22-103-14-95-17-90-9-84-16M109-18L114-24 123-24','#ffd267',.87);
  if(!variant) {
    p.weave(-76,0,.77,-.4);
    p.weave(74,0,.77,.31);
    p.weave(0,8,.53);
  }
  p.end();
  for(const side of [-1,1]){
    p.begin(side<0?-1:3,0,1,0,side<0?-1:1);
    p.shape('M102 2Q114-9 121-31L130-42 137-44 133-31Q124-6 102 2',brass,ink,1.34);
    p.stroke('M133-41Q125-15 109-5',glint,1.27);
    gild(p,'M33 44Q60 41 91 11',1.31);
    p.end();
  }
  p.shape('M-12 51L0 55 12 50 6 59 0 62-6 58Z',brass,ink,1.76);
  bead(p,0,55,3.5);
  gild(p,'M-135-40C-85-21 29-5 133-42',4.68,glint,brass);
  gild(p,'M-131-34Q-21 5 131-37',1.3,'#ffd168',brass);
  for(let i=-10;i<=10;i++){
    const x=i*11.89;
    const y=-15.5-x*x*.00121;
    bead(p,x,y,1.47);
  }
  finial(p,-132,-47,1.03);
  finial(p,132,-49,1.08);
  bloom(c,2,23,45,.25+.062*Math.cos(7.84*t));
}

/** The deck centre is (0,0), not the centre of the hull. An actor stepping
 * ashore can keep standing on the same boards between the two passes. */
export function ferryRear(c:Brush,t:number,variant=0,rigged=true):void {
  c.save();
  canopy(new Pen(c),t,variant,rigged);
  c.restore();
}

export function ferryFront(c:Brush,t:number,variant=0):void {
  c.save();
  hull(new Pen(c),t,variant);
  c.restore();
}

export function drawFerry(ctx:Brush,x:number,y:number,scale:number,angle:number,seconds:number,
                          withChild=true,facing:Sign=-1):void {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(scale*facing,scale);
  ferryRear(ctx,seconds);
  if(withChild) {
    drawChild(ctx,{t:seconds,x:5,y:0,height:88,face:1,glow:1,carry:'both',
      look:.39+.23*Math.cos(.87*seconds),smile:.83,blink:blink(seconds),wind:.86,
      raise:.25+.17*Math.sin(1.16*seconds),warmth:1,bend:-.04,gaze:.87});
  }
  ferryFront(ctx,seconds);
  ctx.restore();
}
