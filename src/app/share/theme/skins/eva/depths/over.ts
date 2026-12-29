import {Brush,Kit,glow,kit} from '../tram/art';
import {paperPlane} from '../letter';

const ink='#0b1e34',seam='#435268',white='#fbefd3',rim='#a5e9e1';
const outline='#442b36';

function crown(b:Kit,t:number,look:number) {
  const {ctx,fill,line,oval}=b;
  ctx.save();ctx.translate(-7,-2);
  ctx.rotate(look+.032*Math.cos(t*2.61));
  fill('M-42 27Q-30 54-61 77L-23 107 27 74 54 75 57 62Q83 41 72 20L51-27-22-41Z',
    '#bf7253',outline,3.38);
  fill('M-38 41Q-22 68-43 79L-19 94 11 63 49 57 44 39Z','#803e40');
  fill('M51 74L65 51 52 36Q47 47 34 56L39 65Z','#edab72');
  // The back of the haircut is a moving fan. The centre remains attached
  // to the neck as locks lift one by one in the slower return current.
  const locks=[[-62,52,-.4],[-84,27,-.12],[-91,-12,.29],[-65,-46,.61],[-36,-57,1.08],
    [-14,-64,1.31],[12,-65,1.64],[39,-56,2.01],[64,-43,2.41],[72,-17,2.94]];
  for(let j=0;j<locks.length;j++){
    const [x,y,a]=locks[j];
    ctx.save();ctx.translate(x,y);ctx.rotate(a+.28*Math.sin(t*2.34-j*.44));
    ctx.scale(.85+.17*Math.sin(t*2.11+j),.73+.21*Math.sin(t*1.46+j*1.48));
    fill('M19-11Q-22-23-36-6L-22-8Q-44 0-52-22C-56 5-29 24 4 15L24 6Z',
      j%2?'#131d2e':'#0d1c2c',ink,2.81);
    line('M-49-12Q-44-1-31 1M-30-7Q-18-13-7-13','#386880',1.74);
    ctx.restore();
  }
  const hair='M-38 65Q-65 46-91 48L-84 36-109 14-88 19Q-96 0-118-8Q-101-13-96-10Q-101-32-117-37Q-89-42-73-28L-85-57Q-78-54-70-43Q-69-60-86-77Q-60-79-46-60Q-55-83-48-99Q-36-77-15-79Q-9-93-19-105Q12-101 14-77Q37-92 51-84L38-72Q63-70 74-82L70-60Q90-54 88-41L81-33Q97-16 83 10L75 29 60 35 47 50 31 45 25 65 11 53 3 66-10 52-21 70Z';
  fill(hair,b.wash(-116,-71,74,57,'#172f49','#15253a','#0b1220','#211923'),ink,3.38);
  fill('M-99-27L-73-23-80-44-59-27-59-45-42-42-47-56-10-38-16-57 8-39 14-60 39-48 68-58 65-33 39-38 42-27 22-35-1-28-4-37-30-32-30-26-50-36-47-23Z',
    '#20425a');
  fill('M-70 35Q-41 29-32 8L-29 27-9 13-13 26Q8 19 29-1L20 26 34 12 29 46 18 59 8 40-9 52-15 41-30 59Z','#0b1627');
  line('M-103-10Q-80-13-73-3M-107-35Q-82-33-69-20M-79-72Q-59-69-51-59M-46-91Q-41-72-20-69M-13-100Q12-91 11-74M23-79L40-84M38-70Q60-71 69-78M77-58L86-45',rim,2.41);
  line('M-57-41L-41-32M-38-48L-17-40M1-53L11-43M54-48L66-53M-89 0L-77 8','#518497',2.71);
  line('M-91 21Q-59 26-49 17M-93-6L-62 8M-65-17Q-54-2-36-2M-43-19L-26-9M-44-57L-3-37M12-76Q26-63 45-64M-14 4L7-5M7 41L19 13M40 10L51-8','#11182a',2.39);
  oval(48,46,12,18,'#e99a69',outline,2.76);
  fill('M38 45Q51 34 57 44Q51 39 49 47L55 53 46 54Z','#944b40');
  line('M43 34Q55 29 58 41M55 55L51 61','#ffdb96',2.04);
  ctx.restore();
}

function flutter(b:Kit,t:number) {
  const {fill,line,ctx}=b;
  const v=17*Math.cos(2.17*t);
  const u=29*Math.sin(1.89*t);
  const peak=-73+u,tip=-376+v;
  const p=new Path2D();
  p.moveTo(-25,92);
  p.bezierCurveTo(-137,61,-232,24,-239,peak+17);
  p.bezierCurveTo(-266,-71+u,-334,18+v,tip-35,-23+v);
  p.bezierCurveTo(tip-24,6+u,tip-7,26+v,tip-38,72+u);
  p.bezierCurveTo(tip+19,59+v,-282,104+u,-312,163+v);
  p.quadraticCurveTo(-249,135+u,-244,235);
  p.lineTo(-127,226);
  p.closePath();
  fill(p,b.wash(-202,11,-238,198,'#dbe1cc','#7594a3','#49637a'),ink,3.78);
  ctx.save();ctx.clip(p);
  fill([-25,91,-211,43,-281,-37+u,-268,14+v,-244,34,-305,17,-330,-6+u,-389,-15+u,
    tip-21,43+u,tip+49,29+u,-271,74,-287,61,-239,69,-175,103,-225,162,-252,143,-258,208,-166,217],
    '#9cadad');
  fill([tip-12,36+v,tip+16,38+v,tip+56,66,-302,46+u,-211,98,-249,102,-210,142+v,-303,101+v,-335,109],
    '#435e76');
  for(let i=0;i<23;i++) {
    const dx=-238-7*i;
    line([dx,41+.33*u,dx+15,.46*u+56],i%3?'#476880':'#42627b',.88);
  }
  ctx.restore();
  const crease=new Path2D();
  crease.moveTo(tip-26,-19+v);
  crease.bezierCurveTo(-332,14+v,-264,-65+u,-239,peak+24);
  line(crease,rim,3.21);
  line([-253,48+u,-280,29+u,-348,13+v],white,2.87);
  line([-329,54+u,-285,47+u,-198,97,-143,96],seam,2.03);
}

function legs(b:Kit,t:number,phase:number) {
  const {ctx,fill,line}=b;
  for(const side of [1,-1]) {
    const angle=.35*Math.cos(phase+side*1.67);
    ctx.save();ctx.translate(-186+side*25,184+side*27);ctx.rotate(.71+angle);
    const knee=199;
    ctx.save();ctx.translate(-14,knee);ctx.rotate(.41+.26*Math.cos(phase-1.11+side*1.67));
    fill('M-53-32L46-3Q43 57 50 77L36 114 43 174 34 236-57 236-52 190-61 178-48 137-54 48Z',
      side===1?'#111c31':'#16243a',ink,4.61);
    fill('M-52-13L-21-6-27 74-15 63-33 99-24 135-43 186-56 180-42 126Z','#253753');
    fill('M-56 224L34 222 43 256Q21 278-16 273L-52 291-135 286-139 270-61 247Z',
      '#332532',ink,4.4);
    line('M-136 282L-54 285-18 268 31 268M-102 254L-77 267M-88 246L-60 257','#6b808b',4.24);
    line('M-55 11L-52 74M-45 84L-50 102M-52 167L-58 182',rim,2.67);
    ctx.restore();
    fill('M-63-28L46-42Q69-9 55 56L48 130 40 188Q46 225 1 241L-55 245-67 219-63 207-76 185-65 124-82 76Z',
      side===1?'#0c1c31':b.wash(-67,13,52,42,'#10243b','#33405c','#19223a','#101831'),ink,3.83);
    fill('M-67 111L-36 76-46 44-21 70-5 46-6 87 8 69 0 180-23 157-25 133-31 167-61 161Z','#293b55');
    line('M-67 211L-39 197-21 213M-58 174L-21 176M-19 118L13 64M38 119L19 154',ink,3.21);
    line('M-57 122L-71 57-61 19M-44 163L-51 181',rim,2.41);
    ctx.restore();
  }
}

/** The shoulder seam continues under the bag. It is not a second belt
 * rotating with the pouch: both ends stay at their attachment points. */
function bag(b:Kit,t:number) {
  const {ctx,fill,line,rounded,oval,wash}=b;
  const swing=.09*Math.sin(t*2.36+.63);
  fill('M-19 71L-14 87C-91 100-162 99-245 161L-266 133Q-132 66-19 71Z',
    wash(-167,81,-176,136,'#512f2b','#a36a39','#d8a250'),ink,3.52);
  line('M-21 75Q-139 76-239 139M-78 84L-106 92','#f1d793',2.18);
  fill('M-132 81L-118 109-98 101-110 72Z','#865132',ink,2.43);
  line('M-128 84L-119 102-105 97-112 79Z','#f4c56d',2.73);
  ctx.save();ctx.translate(-296+19*swing,164+59*swing);ctx.rotate(-.31+swing);
  fill('M-71-49L-54-57 50-48 82-32 87 28 69 52-58 54-82 31Z',
    wash(-62,-50,46,63,'#daa03d','#935428','#5b372a'),ink,3.61);
  rounded(-86,-49,148,91,17,wash(-78,-48,-9,45,'#f5bd50','#c68832','#a86b29'),ink,3.86);
  fill('M-83-38Q-72-52-50-48L45-49 66-31 68 15 58 29-76 22-85 8Z',
    wash(-37,-53,-16,27,'#ffce68','#d69638','#b97932'),ink,2.87);
  line('M-77-37Q-63-48-46-44L49-45 59-28M-78 14L-68 18 53 21','#feeaa1',2.1);
  line('M79-27L69-20 69 31 54 41M-69 30L-37 35M-9 36L48 34','#754127',1.73);
  line('M-37-51L-28-65 28-65 34-48',ink,9.8);
  line('M-36-52L-27-63 27-63 31-49','#82522b',5.46);
  for(const x of [-51,27]){
    rounded(x,-8,15,43,4,'#99502c',ink,2.14);
    rounded(x-1,6,17,13,3,'#e4ad52','#673e29',2.14);
    oval(x+7,29,2.17,2.15,'#ecca6d');
    line([x+4,10,x+12,10,x+12,17],white,1.58);
  }
  b.stipple(-73,-43,114,58,52,'#7644249b',2.8,.17);
  line('M-86-24L-76-46-56-49M-77 33L-56 42-38 42',rim,2.33);
  ctx.restore();
}

function right(b:Kit,t:number,keep:boolean) {
  const {ctx,line,fill,oval,wash}=b;
  const u=Math.cos(t*2.37);
  ctx.save();ctx.translate(-39,108);ctx.rotate(-.018+.094*u);
  fill('M-13-19L36-16Q55 8 29 66L4 103-15 137Q-24 173-49 188L-84 215-123 188-75 120-57 66Z',
    wash(-53,12,12,148,'#ffc991','#de875e','#8b5347'),outline,3.17);
  fill('M-14 1L13 24Q1 64-17 84L-16 106-50 135-69 170-77 199-118 184-77 123-53 55Z','#88494a');
  fill('M-4 56L16 39 25 64 4 98-6 116-29 119Z','#e59667');
  line('M29 39L-2 105-12 136-32 164-67 195','#ffc887',2.68);
  line('M-83 140L-56 136-49 143M-15 126L-9 121 3 113M12 62L17 51',outline,1.76);
  for(let i=0;i<15;i++)line([-64+i*2,111-i,-59+i*2,122-i],'#71393c',.81);
  // The near hand trails the water. The fold turns with the fingers.
  ctx.save();ctx.translate(-105,194);ctx.rotate(-.29+.23*Math.sin(2.3*t));
  if(keep)paperPlane(ctx,29,31,141,-.36,1.26+.23*u,.07,true,1);
  fill('M-21-15L-9-22-2-20 23-2 15 22-9 45-17 45-22 34-31 37-35 32-34 26-42 27-47 20-40 6-44 2Z',
    wash(-21,1,6,38,'#c87552','#dd8b5e','#ffb77c'),outline,3.17);
  fill('M22-1L3 4-10 18-7 27 0 15 16 14Z','#b55e4c');
  line('M-39 21L-23 10M-34 27L-18 17M-24 34L-10 22M-15 41L-4 28M10 21L1 22',outline,1.72);
  line('M18 3L11 17-7 41M-36 26L-44 23','#ffd695',2.37);
  ctx.restore();ctx.restore();
  fill('M-116 93Q-121 48-67 48Q-29 49-6 85L18 103 19 136-2 164Q-22 133-57 129L-95 133-111 142-115 129Z',
    wash(-74,38,-31,145,'#fff2cf','#d8dbcc','#658596'),ink,3.33);
  fill('M-115 102L-95 110-84 79-80 105-44 77-47 91-16 98 9 117 6 143-36 125-79 120-106 135Z','#8d9fac');
  line('M-87 52Q-58 38-17 73M-95 133Q-51 117-19 141M-45 77L-54 104M-4 161L13 137 14 126',seam,2.35);
  line('M-104 61Q-74 36-43 56M-1 89L13 104',white,3.2);
}

/** Rear three-quarter angle, matched to the scale of the submerged door. */
export function over(c:Brush,t:number,x:number,y:number,z:number,turn=0,keep=true) {
  const b=kit(c,62130);
  c.save();c.translate(x,y);c.rotate(turn);c.scale(z,z);
  const {fill,line}=b;
  legs(b,t,t*4.96);
  fill('M-282 169L-149 42-4 46-22 117-78 191-177 235-249 212Z','#632e39',ink,4);
  fill('M-238 201L-166 211-106 188-159 223-201 232Z','#a3433c');
  fill('M-302 105Q-166 69-103 39L-49 22-24 45 16 74-36 171-82 209-175 179-221 203-252 175Z',
    b.wash(-129,41,-112,183,'#e7e4ca','#c2c8b6','#637e91'),ink,4.2);
  fill('M-183 98L-103 96-86 81-111 117-74 124-132 145-158 144-134 165-191 162-242 183Z','#5e8295');
  flutter(b,t);
  crown(b,t,-.114+.06*Math.sin(t*2.17));
  fill('M-131 72L-71 39-29 55 19 73-16 82-75 74-54 92Z',
    b.wash(-103,33,-109,98,'#ebecda','#94b1b1','#5f7987'),ink,2.94);
  line('M-112 68L-71 44-31 61 13 71',white,3.12);
  line('M-201 91Q-128 88-59 64M-103 107L-171 146-128 138M-111 158L-153 174M-150 190L-118 174-119 187',seam,2.42);
  fill('M-112 152L-161 166-129 159-131 144-85 109Z','#4a667e');
  bag(b,t);
  right(b,t,keep);
  glow(c,-86,-77,227,'#93fbf4',.23);
  c.restore();
}

