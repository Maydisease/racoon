import {crop} from '../../../scenery/paint';
import {Brush,glow,kit,tau} from '../tram/art';
import {arch,block,circle,edge,Face,glass,ink,project,sea,XY} from './masonry';
import {door} from './doors';
import {faceplate} from './dial';
import {crust} from './piers';

/** The same white enamel badge is fitted to the blueprints, post boxes,
 * pediment and paper sorter. The wax seal is the release. */
export function badge(c:Brush,x:number,y:number,s:number,tilt=0,heat=0,weathered=false) {
  const {fill,line,oval,wash,stipple,rect}=kit(c,8807);
  c.save();c.translate(x,y);c.scale(s,s);c.rotate(tilt);
  fill('M-58-33H58V34H-58Z',wash(0,-32,0,34,'#f2e2ba','#9abeb6','#739498'),ink,3.62);
  fill('M-56 31L-16-3 0 7 16-3 55 31Z',wash(0,10,0,28,'#afb9a2','#bfd4c8'),ink,1.7);
  fill('M-57-31H57L8 6Q1 10-8 6Z',wash(-13,-31,0,10,'#e5e4cb','#cbd6ca','#a1b1a7'),ink,2.34);
  line('M-56-32H55L9 4','#eff7dc',2.14);
  line('M-55 27L-18-2M14 2L54 30','#dae6cc',1.69);
  if(weathered) {
    stipple(-57,-27,108,55,91,'#4c767e96',2.96,.19);
    line('M-21 31L-24 22-18 17-19 10M42-32L41-27 46-19','#6b816c',1.06);
    for(const x of [-51,51])for(const y of [-27,27])oval(x,y,1.54,1.74,'#4c5e5b');
    rect(-53,13,5,8,'#58797595');
  }
  oval(0,3,8,7.93,'#872929',ink,1.53);
  oval(.4,1,5.69,5.61,heat>.48?'#ffb132':'#c5422f','#722c2a',1.4);
  line('M-4 1L-2-3 3-2','#ffbe7c',1.37);
  if(heat>0)glow(c,0,1,61,'#ffb04e',heat);
  c.restore();
}

function grille(b:Face,x:number,y:number,w:number,z:number) {
  const {rand}=b.b;
  b.line([x,y-1,x+w,y-1],ink,4,z);
  for(let i=x;i<x+w-15;i+=19) {
    const h=rand()<.07?12:29;
    b.line([i,y,i,y-h],ink,2.94,z);
    b.line([i+1,y,i+1,y-h+1],edge,.86,z);
    b.line([i,y-4,i+9,y-17,i+17,y-4],'#163e4a',1.75,z);
    b.disc(i,y-h,2.74,'#408089',ink,.81,z);
    b.line([i-3,y-7,i+2,y-7],ink,1.61,z);
  }
  b.line([x,y-23,x+w,y-23],ink,3.6,z);
  b.line([x,y-25,x+w-2,y-25],edge,.99,z);
}

function pilaster(b:Face,x:number,y:number,foot:number,w:number,z:number) {
  const {rand}=b.b;
  const left=x-w/2;
  b.rect(left-3,y,w+6,foot-y,ink,'#291a2a',2.3,z-5);
  b.rect(left,y,w,foot-y,b.wash(left,y,left+w,y,'#192e3c','#9d8a75','#6d554b',
    '#554040','#622c33','#814641','#583138','#293c47'),ink,1.14,z);
  for(let v=y+14;v<foot;v+=17){
    b.line([left,v,left+w,v],ink,1,z);
    b.line([left+1,v+.67,left+9,v+.67],edge,.82,z);
    if(rand()>.39)b.line([left+.57*w,v,left+.57*w,v+17],'#1c3547',.91,z);
    if(rand()<.43) {
      const d=rand()*.77*w;
      b.tile([left+d,v,left+7+d,v+.3,left+3+d,v+16,left+1+d,v+27],
        '#6ba09468',undefined,1,z);
    }
  }
  for(const u of [x-.57*w,x+.54*w]){
    b.rect(u-4,y,8,foot-y,b.wash(u-4,y,u+4,y,ink,'#926e5e','#6d7064','#1f4652'),ink,1,z);
    b.line([u-2,y,u-2,foot],edge,.68,z);
  }
  for(const v of [y,foot-42]){
    b.ledge(left-12,v,w+24,10,z+7);
    b.ledge(left-7,v+11,w+14,6,z+4);
    b.rect(left-4,v+19,w+9,15,'#274853',ink,1.27,z+1);
    for(let j=left;j<x+.44*w;j+=9) {
      b.tile([j,v+19,j+4,v+31,j+9,v+19],j%3?'#938975':'#538080',ink,1,z+3);
    }
    b.ledge(left-7,v+33,w+17,6,z+4);
  }
}

function cupola(b:Face,x:number,y:number,w:number,z:number) {
  b.rect(x-w*.43,y-79,w*.86,84,b.wash(x-w*.42,y,x+w*.5,y,'#496672','#81423d','#412738'),ink,1.8,z);
  glass(b,x,y-51,w*.17,y-12,z);
  b.ledge(x-.58*w,y-78,w*1.16,9,z+4);
  b.ledge(x-.58*w,y-12,w*1.16,10,z+4);
  b.tile([x-.57*w,y-81,x-.23*w,y-103,x,y-149,x+.3*w,y-101,x+.57*w,y-81],
    b.wash(x-w*.51,y,x+.51*w,y,ink,'#38858a','#194354','#102639'),ink,1.64,z);
  b.line([x-.53*w,y-81,x-.21*w,y-105,x,y-141],edge,1.94,z+1);
  b.line([x+.44*w,y-83,x+.09*w,y-107,x,y-142],ink,.92,z);
  b.disc(x,y-144,w*.107,'#8d8259',ink,1.4,z);
  b.line([x,y-135,x,y-174],ink,2.4,z);
  b.tile([x-4,y-159,x,y-179,x+4,y-156],edge,ink,.81,z);
}

function annex(b:Face,x:number,count:number) {
  const len=142*count;
  const w=len;
  const z=-41;
  b.brick(x,-8,len,1102,11,.92,z);
  b.rect(x,-24,w,53,b.wash(x,-24,x,29,ink,'#071834',sea),ink,2,z);
  b.rect(x,-17,w,844,b.wash(x,-11,x,875,'#13628109','#0c3d5339','#07264095'),ink,.4,z);
  for(const y of [39,231,255,517,546,861]) {
    b.ledge(x-15,y,w+30,16,z+21);
    b.ledge(x-8,y+17,w+16,6,z+9);
  }
  for(let j=0;j<count;j++) {
    const dx=x+j*142+71;
    for(const [v,h,r] of [[126,227,38],[367,514,45],[675,853,47],[974,1129,45]]) {
      const m=dx+r*.29;
      glass(b,m,v,r,h,z);
      block(b,m,v,r,h,z+3);
      if(v===367&&j%3!==0) {
        b.line([m-r*.91,v-31,m+r*.7,v+36,m+r*.61,v+72],edge,1.56,z+3);
        b.tile([m-r+2,v,m+7,v+3,m+22,v+25,m-34,v+12],'#64c9cb81',undefined,1,z+1);
      }
    }
    pilaster(b,dx-50,48,541,18,z+14);
    pilaster(b,dx-50,541,917,21,z+13);
    if(j%2===0)cupola(b,dx-48,41,42,z+21);
  }
  grille(b,x,41,len,z+9);
  b.line([x,-28,x+w,-28],ink,6,z);
}

function tympanum(b:Face) {
  const height=253;
  const gable=[-219,height,0,126,219,height];
  b.tile(gable,b.wash(-135,177,121,219,'#573138','#954840','#572638'),ink,2.3,51);
  const mask=b.shape(gable,51);
  b.b.mask(mask,()=>b.brick(-223,123,461,139,9,.98,51));
  b.line(gable,ink,21,52);
  b.line(gable,'#968474',15,52);
  b.line(gable,'#325364',8,54);
  b.line(gable,'#d2bb95',2.67,56);
  for(const side of [1,-1]) {
    for(let j=1;j<19;j++){
      const y=132+j*6.33,x=j*11*side;
      b.tile([x-4,y,x+7,y+6,x+3,y+12,x-6,y+9],j%3?'#47616a':'#ae9e82',ink,1.11,51);
      b.line([x-4,y,x+7,y+6],edge,1.19,53);
    }
  }
  b.ledge(-229,248,459,14,61);
  b.ledge(-218,263,440,8,48);
  b.disc(0,123,8.27,'#bba477',ink,2,55);
  const [x,y]=project(0,203,59);
  const c=b.c;
  c.save();c.translate(x,y);
  c.transform(.88,-.235,.1,.818,0,0);
  badge(c,0,0,.99,0,0,true);
  c.restore();
  for(const dx of [-96,96]) {
    for(let k=0;k<3;k++){
      const x=dx+Math.sign(dx)*k*9;
      b.tile([x,206+k*5,x+12,221,x+6,231,x-5,223],ink,'#989680',1.26,54);
    }
  }
}

function mainArch(b:Face) {
  const r=149,top=453,floor=1046;
  const hole=arch(0,top,r,floor);
  b.tile(hole,b.wash(0,top-r,0,floor,'#0a2136','#0d4a60','#0a4961','#031934'),ink,6,23);
  b.b.mask(b.shape(hole,23),()=>{
    const inner=arch(29,471,116,992);
    b.tile(inner,b.wash(56,297,-46,793,'#0a263c','#196787','#275f74'),ink,8);
    for(let j=0;j<31;j++) {
      const q=Math.PI+j*Math.PI/30;
      const u=Math.cos(q),v=Math.sin(q);
      b.tile([r*u,top+r*v,r*u+17,top+r*v-1,32+114*u,471+114*v],
        j%3?'#173648':'#254554',ink,1.01,17);
    }
    glass(b,36,484,86,798,-12);
    b.rect(39,411,88,271,b.wash(66,387,71,712,'#43bbce31','#78ecee3a','#1334444a'));
    for(let j=0;j<16;j++) {
      const y=438+j*27;
      b.rect(-134,y,47,27,j%3?'#1e4459':'#1a3d4e',ink,.94);
      b.rect(114,y,36,27,sea,ink,.94);
    }
    for(const s of [-1,1]){
      b.line([126*s,457,s*126,860],ink,12);
      b.line([121*s,457,s*121,860],edge,2.1);
    }
    b.line([37,421,37,835],ink,5,-10);
    b.line([-47,577,121,577],ink,7,-10);
    for(let i=0;i<19;i++) {
      const z=1+i*6;
      b.ledge(-162,782+i*14,348,16,z);
    }
  });
  door(b.c,0,0,0,0);
  block(b,0,top,r,991,31);
  for(const side of [-1,1]) {
    pilaster(b,side*197,251,937,38,44);
    pilaster(b,side*153,-111,234,26,33);
  }
  tympanum(b);
}

function station(c:Brush) {
  const b=new Face(c,138826);
  annex(b,-1335,8);
  annex(b,169,4);
  b.brick(-208,-153,422,1243,10,1,15);
  for(const side of [-1,1]) {
    const x=side*203;
    pilaster(b,x,-163,261,45,27);
    cupola(b,x,-161,69,17);
    pilaster(b,x,237,881,47,31);
    pilaster(b,x*1.31,47,938,23,23);
  }
  for(const y of [-168,-141,119,123,823,847])b.ledge(-229,y,462,12,38);
  for(let j=-169;j<=169;j+=14) {
    b.tile([j,-128,j+9,-128,j+7,-117,j+2,-113],j%3?'#637b73':'#415861',ink,1.11,33);
    b.line([j,-126,j+7,-125],edge,.94,33);
  }
  for(let j=-4;j<5;j+=1) {
    const x=31*j,d=30*(1-Math.abs(j/4));
    b.rect(x-9,-207-d,18,44+d,'#162d43',ink,2);
    b.line([x-11,-168,x-11,-209-d,x,-239-d,x+10,-211-d,x+10,-166],'#55877b',4);
  }
  b.line([-174,-154,0,-251,169,-151],ink,16,32);
  b.line([-174,-159,0,-256,169,-156],'#8a9c8b',6,32);
  b.ledge(-199,-169,401,12,41);
  grille(b,-215,-155,428,27);
  faceplate(b);
  mainArch(b);
  // Barnacles and colonies of tube worms follow the mortar joints.
  const {rand}=b.b;
  for(let i=0;i<110;i++) {
    const x=rand()*1377-990,y=[38,237,522,851][i%4];
    if(x>-256&&x<246) continue;
    crust(b.b,...project(x,y-2,-21),.14+.21*rand(),i%4===3);
  }
  for(const [x,y,z] of [[-185,229,.71],[-128,259,.47],[205,231,.53],[-172,459,.51],
    [-196,524,.46],[148,782,.31],[93,92,.28],[-97,75,.31],[196,41,.27],[-41,-135,.39]]) {
    crust(b.b,...project(x,y,51),z,true);
  }
  for(let j=0;j<219;j++) {
    const x=rand()*1451-1116,y=rand()*939-121;
    if(x<-214&&y<77||Math.abs(x)<148&&y<109)continue;
    const n=rand()*61,h=rand()*5;
    b.tile([x,y,x+h,y-3,x+h-1,y+n*.36,x+1,y+n,x-1,y+n*.16],j%4?'#12243856':'#74968175',undefined,1,35);
  }
  // Filter red pigment with the water column, increasingly towards the
  // far wing. Leave the enamel and the clock face warm enough to read.
  c.save();c.globalCompositeOperation='source-atop';
  b.b.rect(281,-345,1841,1877,b.b.wash(604,517,1390,206,'#0a46649b','#13758b50','#1c778a32','#33959727'));
  b.b.rect(281,-345,1841,1877,b.b.wash(921,611,883,1127,'#06395b02','#04507884','#051f44db'));
  for(let i=0;i<41;i++) {
    const a=436+rand()*1174,v=-149+rand()*969;
    const len=rand()*231+41;
    b.b.fill([a,v,a+len*.16,v-7,a-len*.61,v+len,a-len*.84,v+len+51],
      b.b.wash(a,v,a-len*.37,v+len,'#8df7eb25','#8ffcf800'));
  }
  c.restore();
}

export const edifice=crop(station,[501,-249,1396,1578],1.33);

export function lanterns(c:Brush,t:number,amount:number) {
  const b=new Face(c,795);
  for(const [x,y,z] of [[-192,261,61],[188,264,61],[-195,472,51],[187,470,51],[0,204,61]]) {
    const [u,v]=project(x,y,z);
    const a=.64+.19*Math.sin(t*1.86+x)+.17*Math.sin(4.26*t+y);
    glow(c,u,v,78,'#ffd173',a*amount);
    if(amount>.01)b.b.oval(u,v,3.7,4.39,'#fffec9');
  }
}

