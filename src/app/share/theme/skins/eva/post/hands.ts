import {Point} from '../../../scenery/lens';
import {Brush,Cel} from '../../../scenery/paint';
import {ease} from '../../../scenery/direction';
import {kit,mix} from '../tram/art';
import {watchFace} from './watch';
import {Paper,crease,foldSheet} from './folding';

const dark='#392132';
const brown='#9e4c3a';
const peach='#ffbd85';
type Which=1|-1;

/** The two passes are registered to the fold itself, not the camera.
 * The far fingertips turn under the sheet. Only the thumb and its cast
 * shadow are painted over the paper, leaving the pencil drawing legible. */
export function hand(c:Brush,xy:Point,s:number,rot:number,facing:Which,front:boolean,watch:boolean,deep=false) {
  const b=kit(c);
  const {fill,line,wash,mask}=b;
  const key=deep?'#ceffff':'#fff4c9',shine=deep?'#9fdedb':'#ffd397';
  const shadow=deep?'#7a4254':'#a34542',skin=deep?'#d98971':'#ed9666';
  c.save();
  c.translate(...xy);c.scale(s*facing,s);c.rotate(rot);
  if(!front) {
    // Continue the arm beyond the crop in narrow windows. The broadest
    // part of the flexors occurs on the elbow side of the watch strap.
    const arm='M-763 1548L-325 473C-263 334-167 245-139 133Q-127 71-105 33L-79-32Q-71-52-54-56L-9-75Q14-83 15-60L22-62Q43-61 38-44L20-28 29-29Q47-27 40-15L19-1 22 1Q40 7 29 19L15 26C11 76-50 102-69 183Q-104 296-159 501L-556 1584Z';
    fill(arm,wash(-166,165,-83,204,deep?'#cde5d9':'#ffdb9b',peach,skin,shadow),dark,2.41);
    mask(arm,()=>{
      fill('M-211 492L-117 201L-117 174L-90 142L-81 96L-50 91L-17 36L-58 16L-40-29L9-61L24-57L11-36L28-23L10 1L22 10L-9 77L-19 95L-46 139L-109 315Z',shadow+'bb');
      fill('M-199 366Q-146 252-106 223L-135 277L-138 298L-155 341Z',skin+'97');
      fill('M-92 71L-72 43L-53 19L-75 62L-55 45L-39 1L-16-11Q-14 36-41 68L-58 88L-69 113L-87 132Z',skin);
      fill('M-16-63Q-2-75 12-69L22-58L14-34L-11-29L23-31L36-21L18-13L5-8L22-4L25 23L-31 53L-21-16Z',shadow+'6f');
      fill('M-142 143Q-129 124-104 65L-119 133L-145 188Q-139 165-141 145Z',shine);
      line('M-76-19L-64-37Q-43-51-26-55L13-68M-53-22Q-17-41 19-59M-48-8Q-22-24 23-32M-27 11L16 2M-86 110Q-62 95-31 105',brown,1.71);
      line('M-113 61L-91 18M-125 100L-115 72M-132 117L-130 111M-169 198Q-145 156-135 115M-218 297L-172 207M-76-24Q-70-45-56-49L-19-65',key,2.24);
      line('M-119 110L-105 70M-109 118L-89 78M-108 87L-98 60M-140 188L-142 193M-147 198L-157 222',skin,1.43);
      line('M-95 115L-82 129M-110 113Q-101 126-94 126M-94 137L-79 138M-113 126L-108 131M-103 164L-92 180',shadow,1.4);
      line('M-90 181L-117 246M-124 269L-150 334M-82 191L-110 283M-95 129L-83 130',deep?'#89c5ce':'#fb8768',2.49);
      for(const [x,y] of [[5,-65],[24,-50],[25,-19],[14,10]]) {
        line([x-18,y+7,x-16,y+11,x-12,y+13],brown,1.51);
        line([x-21,y+9,x-17,y+13],shadow,1.03);
        line([x-3,y-4,x+4,y-4,x+7,y-.41],key,1.63);
      }
      if(watch) {
        fill('M-174 187L-151 141Q-101 126-58 169L-75 211Q-111 176-174 187Z','#593634',dark,2.68);
        fill('M-163 158Q-96 137-57 185L-62 204Q-107 164-168 179Z','#a16139');
        line('M-156 152Q-112 139-67 176M-162 178Q-112 165-73 202','#f2b768',1.91);
        line('M-151 154L-144 153M-138 152L-132 152M-75 181L-70 184M-154 171L-146 170M-141 170L-136 170M-85 190L-81 193','#ffca76',1.16);
        watchFace(b,-113,168,29,.41);
      }
    });
  } else {
    const thumb='M-109 99C-109 74-116 48-99 18Q-89-2-64-18C-48-27-38-49-25-55Q-6-69 4-55C12-46 10-33 2-23L-19 1Q-26 25-52 43Q-65 69-77 87Q-92 105-109 99';
    c.save();c.translate(3,4);
    fill(thumb,'#66163840');c.restore();
    fill(thumb,wash(-73,2,-20,35,shine,skin,shadow));
    mask(thumb,()=>{
      fill('M-81 88Q-63 39-35 16L-21-2-5-19Q-16-12-11-24L-4-41Q-22-17-32-21L-46 7Z',skin);
      fill('M-100 32Q-85 6-60-9L-40-22L-46-10L-80 14L-76 13Z M-48-25L-35-41L-18-49L-18-43L-39-23Z',shine);
      fill('M-28-43C-24-49-7-58-2-53Q4-46-3-35L-15-24C-25-25-31-33-28-43Z',
        wash(-26,-42,-4,-27,deep?'#cbd8d1':'#ffd7a9','#ffb888'),brown,1.03);
      line('M-22-44Q-16-51-6-51M-4-50L-3-48M-20-29L-16-28',key,1.78);
      line('M-30-38Q-34-32-30-30M-21-22L-18-21M-6-30Q-2-33-1-38',shadow,1.21);
      line('M-86 16L-69 4M-93 28L-90 23M-46-16Q-36-12-29-7M-46-9Q-41-7-39-3M-60-7L-56-2M-54-4L-54 0',brown,1.36);
      line('M-93 10Q-83-6-64-14L-54-21M-51-23L-39-37M-91 7L-88 3M-106 41L-107 60M-27-50Q-10-64 0-54',key,2.03);
      line('M-81 48L-65 35M-90 49L-64 22M-57 13L-43 3M-72 61L-82 70',shadow+'ac',1.43);
      fill('M-131 41L-56 54L-67 108L-137 111Z',wash(-81,50,-91,99,skin+'00',peach+'98'));
      line('M-41 22L-30 14M-53 32L-43 27M-58 44L-64 59',deep?'#9cc5c5':'#ff9772',1.39);
    });
    line(thumb,wash(-77,94,-61,49,shadow+'00',dark),2.41);
  }
  c.restore();
}

export function twoHands(c:Brush,cel:Cel,page:Paper,open:number) {
  const spread=ease(.25,.86,open);
  const right=crease(page,mix(329,448,spread),mix(166,241,spread));
  const left=crease(page,mix(27,17,spread),mix(157,226,spread));
  const s=page.size*.68;
  const pose=(front:boolean)=>{
    hand(c,left,s,.17-.18*spread,1,front,true);
    hand(c,right,s,-.32+.41*spread,-1,front,false);
  };
  pose(false);
  foldSheet(c,cel,page);
  pose(true);
}

/** The pad, rather than the nail, is pinned to the mark. Under load it
 * widens and blanches. A contact shadow contracts under it as the paper
 * or the brass telegram key takes the weight. */
export function finger(c:Brush,point:Point,size:number,tilt:number,which:Which=-1,press=.72,deep=false) {
  const {fill,line,oval,wash,mask}=kit(c);
  const key=deep?'#d8ffff':'#fff5c9',light=deep?'#a0d8d7':'#ffdd99';
  const shade=deep?'#704156':'#a64941',skin=deep?'#d68a72':'#ee9d6a';
  c.save();c.translate(...point);c.scale(which*size,size);c.rotate(tilt);
  c.save();
  c.translate(5-3*press,7-4*press);
  const shadow='M-135 219L-132 115L-84 78L-32 15Q-1-15 13 4Q19 15 4 32L-35 90L-9 144L-66 185Z';
  fill(shadow,wash(8,3,-47,188,'#68243848','#80303d36','#68243800'));
  oval(-4,8,11.13+2.41*press,12.31-3.71*press,'#651b2f59');
  c.restore();
  const back='M-667 1612L-277 486C-199 346-126 241-137 190Q-148 147-116 104L-80 78L-57 94C-31 80-7 93-18 115C-4 109 9 129-4 144Q15 139 12 158Q11 171-12 195L-20 209C-39 234-76 245-91 269Q-133 363-143 475L-456 1623Z';
  fill(back,wash(-126,148,-25,205,light,skin,skin,shade),dark,2.41);
  mask(back,()=>{
    fill('M-133 241L-94 177L-75 165L-70 145L-35 102L-26 116L-42 154L-21 158L-36 176L-17 175L-44 204L-58 210Q-80 224-110 266L-144 328L-121 249Z',shade+'ad');
    fill('M-128 194Q-103 168-84 174L-107 179L-116 197L-115 221L-129 213Z M-96 118L-88 124L-58 109L-73 148L-96 161L-84 130L-112 143Z',skin);
    fill('M-36 91Q-27 100-33 112Q-20 104-16 116L-15 93Z M-22 118Q-8 123-20 145L-4 144L10 131L0 112Z M-3 151L-8 163L-21 171L-39 194L-18 187L16 159L10 143Z',light);
    line('M-124 133L-107 110L-96 105M-137 166L-134 185M-93 259Q-80 239-48 227M-44 225L-30 214',light,1.76);
    line('M-18 111Q-35 124-49 146L-65 163L-82 166M-3 143Q-20 145-34 171Q-40 182-56 190M-105 176Q-87 160-79 142M-93 210L-77 196M-106 159L-99 152',brown,1.47);
    line('M-7 120L-3 125L-4 129M-31 103L-34 97L-40 96M-44 149L-33 134L-26 131M2 149L6 154L5 158M-14 161L-29 182',key,1.64);
    line('M-27 115L-21 112M-29 121L-26 118M-14 143Q-9 141-8 136M-22 170L-13 166M-63 190L-68 197M-75 222L-83 226M-104 224L-109 230',shade,1.04);
    line('M-154 327Q-126 273-126 244M-119 218L-122 237M-162 335L-169 351M-124 217L-131 198',key,1.89);
    line('M-123 332L-98 274L-70 244M-121 313L-111 284M-69 83L-75 106M-40 165L-53 177',deep?'#69c5c5':'#ff956a',2.04);
  });
  const pointer=new Path2D();
  pointer.moveTo(-119,113);
  pointer.quadraticCurveTo(-103,92,-83,77);
  pointer.lineTo(-67,61);
  pointer.quadraticCurveTo(-57,42,-42,28);
  pointer.lineTo(-23-2.1*press,5);
  pointer.bezierCurveTo(-14-press,-7+3.1*press,-3,-7+2.6*press,4+1.21*press,-1);
  pointer.bezierCurveTo(11+1.32*press,4,9+press,12,3+press,20);
  pointer.lineTo(-9,41);
  pointer.quadraticCurveTo(-14,55,-25,65);
  pointer.lineTo(-41,84);
  pointer.quadraticCurveTo(-48,97,-57,106);
  pointer.lineTo(-67,123);
  pointer.bezierCurveTo(-80,131,-89,160,-110,162);
  pointer.quadraticCurveTo(-117,145,-119,113);
  fill(pointer,wash(-58,30,-14,67,light,peach,skin,shade));
  mask(pointer,()=>{
    fill('M-91 84L-68 62L-64 53L-53 43L-42 39L-52 56L-64 69L-64 72Z',light);
    fill('M-59 111Q-55 87-30 66L-21 51L-8 37L8 10L9 25L-30 84L-55 127Z',shade+'ad');
    fill('M-39 33L-31 21L-20 15L-20 7L-9 0Q-29 29-39 33Z',light);
    const pressure=wash(1,-4,-22,29,key,light,skin);
    c.save();c.globalAlpha*=press*.81;oval(-4,6,17,16,pressure);c.restore();
    fill('M-20 10Q-10 1-2 6Q3 9-3 20L-10 29Q-22 28-25 22Z',
      wash(-16,8,-15,28,'#ffe4b9','#ffc498'),brown,1.1);
    line('M-17 10Q-10 4-4 8M-14 12L-16 16M-7 23L-5 20',key,1.77);
    line('M-25 24Q-20 28-15 28M-19 31L-16 32M-31 37Q-23 38-17 44M-37 38L-32 40M-47 60Q-36 61-30 68M-49 64L-42 66M-69 79L-65 83',brown,1.38);
    line('M-105 101L-87 86M-74 74L-66 66M-63 59L-46 37M-42 35L-29 19M-21 9L-17 5M-10 1L-6 1',key,1.83);
    line('M-55 89Q-46 83-39 71M-33 63L-22 52M-18 48L-16 46M-73 101L-64 92',deep?'#8dcfcd':'#ffac77',1.41);
  });
  mask(pointer,()=>{
    fill('M-120 77L-39 83L-39 179L-142 190Z',wash(-78,85,-91,146,skin+'00',skin+'a6',skin));
    line('M-101 94Q-88 95-81 86M-82 89L-76 84M-87 111L-99 137',light,.97);
  });
  line(pointer,wash(-86,115,-73,97,shade+'00',dark),2.43);
  line('M-52 99Q-42 99-38 98M-60 108L-73 117M-90 127L-101 148M-108 159L-109 164',brown,1.47);
  c.restore();
}
