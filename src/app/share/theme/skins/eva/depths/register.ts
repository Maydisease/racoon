import {crop} from '../../../scenery/paint';
import {Brush,Kit,kit,tau} from '../tram/art';
import {portrait} from '../post/portrait';
import {paperPlane} from '../letter';
import {badge} from './station';
import {crust,rivets} from './piers';

export const ink='#111d2b',pitch='#081625',rust='#6c3732',brass='#c69352',jade='#49746e';
export const lime='#acced0',light='#ffe6aa',coal='#113340';
const parchment='#dfbe89';
const patina=[pitch,'#183844','#5c9392','#325b5c','#39525a',coal,pitch];
const relief=[pitch,'#703c2f',brass,light,'#b37941',rust,pitch];

function iris(b:Kit) {
  const {line,oval,fill,wash,rand}=b;
  const rim=wash(-184,-165,149,181,...relief);
  oval(0,0,185,185,rim,ink,4);
  oval(0,0,176,176,coal,pitch,4);
  for(let i=0;i<80;i++) {
    const a=tau*i/80,x=Math.cos(a),y=Math.sin(a);
    line([166*x,166*y,175*x,175*y],i%2?jade:brass,1.88);
    if(i%4===0) oval(171*x,171*y,3.78,3.78,brass,pitch,1.51);
  }
  oval(0,0,163,163,rim,pitch,3);
  oval(0,0,152,152,pitch,brass,1.58);
  oval(0,0,144,144,wash(7,-162,23,157,'#844940',parchment,'#ffeeae',parchment,'#a76548'),ink,3.34);
  for(let j=0;j<120;j++) {
    const a=tau*j/120;
    const q=Math.cos(a),s=Math.sin(a);
    const r=j%10===0?112:j%2===0?124:129;
    line([r*q,r*s,134*q,134*s],ink,j%10===0?3.27:j%2?.98:1.74);
    if(j%10===0)oval(104*q,104*s,5,5,rust,pitch,1.31);
  }
  for(const r of [137,119,92,88,75,25,18,9]) oval(0,0,r,r,'#ffffff00',rust,r===92?1.73:.91);
  const compass=new Path2D();
  for(let j=0;j<16;j++) {
    const a=tau*j/16,r=j%4===0?91:j%2?53:72;
    const q=Math.cos(a),s=Math.sin(a);
    fill([0,0,-19*s+19*q,19*q+19*s,r*q,r*s],j%2?brass:'#b08558','#604137',.85);
    fill([0,0,19*s+19*q,-19*q+19*s,r*q,r*s],parchment,'#604137',.85);
    compass.moveTo(76*q,76*s);compass.lineTo(89*q,89*s);
  }
  line(compass,rust,1.33);
  for(let i=0;i<1294;i++){
    const u=rand()*tau,r=rand()**.51*142;
    const [x,y]=[Math.cos(u)*r,Math.sin(u)*r];
    line([x,y,x+rand()*3,y+rand()*4],i%4?'#5b332033':'#fffbe47c',rand()*1.82);
  }
  line('M-82-114L-91-89-85-73-93-51-92-32M-91-89L-108-86-118-74-128-61M124 65L117 63 89 64 77 43 77 55 68 38',
    '#6b443994',1.67);
}

/** A small contact print under cracked varnish. The folds in the far
 * corner cover someone's written date, never an overlay or a caption. */
function photograph(b:Kit) {
  const {ctx:c,rect,line,oval,fill,wash,rand}=b;
  c.save();c.translate(-179,304);c.rotate(-.125);
  rect(-97,-68,194,143,pitch,ink,3.2);
  rect(-97,-71,194,140,wash(-88,-67,85,73,...relief),pitch,3);
  rect(-90,-64,180,126,'#edd1a5',pitch,2.39);
  const opening=[-84,-58,84,-58,84,53,-84,53];
  b.mask(opening,()=>{
    rect(-84,-58,168,112,wash(-18,-69,9,48,'#46829b','#ffe69c','#ed893c','#88392a'));
    oval(8,-22,19,19,'#ffeec9');
    for(let i=0;i<108;i++) {
      const x=rand()*167-84,y=rand()*41+12;
      line([x,y,x+6+rand()*17,y-1],i%4?'#ffc784':'#8f4644',.35+rand());
    }
    portrait(c,{t:1.34,x:49,y:22,face:-1,size:.344,who:'father',smile:1,gaze:.291,iris:.41});
    portrait(c,{t:2.23,x:-47,y:36,size:.262,strap:false,smile:.93,gaze:-.29,iris:.62});
    paperPlane(c,-3,34,42,-.38,1.16,.13,true,1);
    // Very thin oxide veil and bleached corners.
    rect(-86,-61,175,151,wash(-91,53,83,-57,'#8152428f','#c5813d30','#ffcf7f45','#f9e3b2b8'));
    for(let i=0;i<9;i++) {
      const x=rand()*172-86,y=rand()*113-58;
      line([x,y,x+2,y-5,x+11,y-9],i%2?'#ffefbd85':'#fce7cb61',rand()*.62+.17);
    }
    b.stipple(-84,-58,168,111,2503,'#251f2554',.73,-.7);
    fill([13,-58,52,-58,-3,54,-28,54],'#fbe7aa1d');
  });
  line([...opening,-84,-58],rust,1.12);
  for(const x of [-1,1])for(const y of [-1,1]){
    fill([x*91,y*64,x*91,y*41,x*67,y*64],rust,ink,1.07);
    line([x*89,y*44,x*73,y*62],brass,1.01);
    oval(x*85,y*57,2.24,2.24,brass,ink,1);
  }
  line('M76-52L54-49 44-33 48-13 39 2M44-33L26-34 6-25M48-13L56-6','#fde8b292',.63);
  c.restore();
}

function wing(b:Kit) {
  const {fill,line,wash,oval,ctx}=b;
  for(let i=0;i<7;i++) {
    const d=i*32;
    ctx.save();ctx.translate(137,-96+d);ctx.rotate(-.33+i*.062);
    const length=229-i*21;
    fill([0,0,133,-7,length,-16,length-32,12,length-71,24,41,42,0,49],
      wash(74,-23,96,39,ink,'#53a19b',jade,ink),pitch,4.47);
    line([2,2,132,-7,length,-16,length-28,10,length-73,22,73,35],brass,2.21);
    line([5,15,133,4,length-18,-11],lime,2.09);
    line([16,28,length-71,16],ink,2.48);
    for(let j=56;j<length-63;j+=23)oval(j,19,3.2,3.2,brass,ink,1.48);
    ctx.restore();
  }
}

function plumbing(b:Kit) {
  const {line,rect,oval,wash,fill,rand}=b;
  const pipes=[
    'M46-141V-184Q46-221 91-221H139Q200-221 200-276V-438',
    'M176 31H204Q247 31 247-14V-412',
    'M129-103L196-151H242Q299-151 299-99V111Q299 154 339 154H413V459Q413 514 357 514H273',
    'M202 244H276Q348 244 348 327V731',
    'M182 49H234Q267 49 267 89V207',
  ];
  for(const shape of pipes){
    line(shape,ink,35);line(shape,rust,29);line(shape,brass,23);
    line(shape,'#21515c',18);line(shape,'#183b4e',13);line(shape,'#558e88',8);
    line(shape,'#96c1a7',2.7);
  }
  for(const [x,y,n] of [[200,-305,3],[247,-258,4],[298,-56,3],[347,291,8],[412,192,5],[268,93,2]]) {
    for(let i=0;i<n;i++) {
      const v=y+i*63;
      rect(x-21,v,42,14,wash(x-23,v,x+22,v,...relief),pitch,2.87);
      line([x-17,v+4,x+16,v+4],light,1.55);
      oval(x,v+8,4.94,4.94,rust,ink,1.71);
      line([x-1,v+5,x+2,v+9],brass,1.34);
    }
  }
  for(let j=0;j<3;j++){
    const x=217+j*26;
    rect(x,467,20,621,wash(x,567,x+26,567,...patina),ink,2.67);
    for(let i=0;i<11;i++){
      const y=489+i*48;
      rect(x-2,y,26,8,wash(x,y,x+26,y,...relief),ink,1.73);
    }
  }
  for(let j=0;j<10;j++) {
    const x=203+rand()*157,y=371+rand()*223;
    fill([x,y,x+8,y+4,x+6,y+77,x+3,y+29],j%3?jade:rust);
  }
}

function slot(b:Kit) {
  const {line,rect,rounded,oval,wash,fill,rand}=b;
  const surround=wash(-92,237,104,351,...relief);
  rounded(-93,229,186,55,9,surround,ink,3.8);
  rounded(-87,234,174,44,6,'#4d3c36',ink,1.71);
  rounded(-76,241,152,28,4,'#09111e',ink,1.21);
  line([-77,267,-76,245,-68,242,76,242],bronze,1.35);
  line([-73,266,74,266],brass,1.61);
  for(let j=0;j<31;j++) {
    const x=-69+j*4.5;
    line([x,263,x+1,266],j%3?'#7f5543':light,.87);
  }
  for(let j=0;j<3;j++) {
    const y=216-j*11;
    line([-16,y,0,y-8,16,y],ink,6.21);
    line([-16,y,0,y-8,16,y],brass,3.37);
  }
  for(let i=0;i<86;i++) {
    const u=rand()*166-83,v=rand()*9+267;
    line([u,v,u+rand()*6,v-1],i%3?'#3e292471':'#ecdb997a',.97);
  }
  for(const side of [-1,1]) {
    const x=side*82;
    for(const y of [239,271])oval(x,y,2,2,brass,ink,.89);
  }
  // Single enamel pad under the mail slot. Three annunciators record
  // the boy's rhythm, the last one stays down longest.
  rounded(-88,293,176,151,19,patinaWash(b,-93,89),pitch,3.1);
  rounded(-81,299,162,139,12,coal,brass,1.32);
  badge(b.ctx,0,349,1.17,0,0,true);
  for(const x of [-68,68])for(const y of [311,425])oval(x,y,3.9,3.9,brass,ink,1.96);
  for(const [x,w] of [[-37,15],[-13,15],[20,42]]) {
    rounded(x-w/2-2,404,w+4,16,7,rust,ink,2.19);
    rounded(x-w/2,406,w,11,5,wash(x,405,x+2,419,'#774737','#371d29','#732d25'),ink,1);
    line([x-w*.37,408,x+w*.28,408],brass,1.31);
  }
  for(let i=0;i<9;i++){
    const x=-68+16*i;
    fill([x,445,x+11,445,x+7,450,x+2,448],bronze,ink,.61);
  }
}
function patinaWash(b:Kit,a:number,d:number) {return b.wash(a,0,d,1,...patina);}
const bronze='#976947';

function sorter(c:Brush) {
  const b=kit(c,1047);
  const {rect,rounded,line,oval,wash,stipple,rand}=b;
  for(const s of [1,-1]){
    c.save();c.scale(s,1);
    plumbing(b);
    wing(b);
    c.restore();
  }
  rounded(-181,-36,362,1111,53,patinaWash(b,-187,171),pitch,7.21);
  for(const s of [-1,1]){
    const x=s*161;
    rect(x-24,121,48,912,wash(x-22,79,x+24,81,...relief),pitch,4.78);
    for(let j=0;j<16;j++) {
      const y=153+j*51;
      rect(x-27,y,54,14,wash(x-24,y,x+24,y,...patina),pitch,3.01);
      oval(x-5,y+4,2.88,2.59,light,pitch,2.03);
    }
    rounded(x-58,42,116,541,36,wash(x-61,238,x+61,238,...patina),pitch,5.22);
    for(let j=0;j<5;j++) {
      const y=114+j*98;
      rivets(b,x-42,y,88,6,4);line([x-48,y+12,x+47,y+12],brass,2.1);
    }
  }
  const panel=wash(-214,242,194,412,'#0a1e32','#17434e','#267273','#153d45','#132738');
  for(let j=0;j<6;j++){
    const y=501+86*j;
    rounded(-140,y,280,93,11,panel,pitch,4.21);
    for(let k=0;k<4;k++){
      const x=-119+62*k;
      rect(x,y+19,54,47,ink,brass,2.17);
      for(let i=0;i<5;i++){
        line([x+3,y+32+i*5,x+39+14*rand(),y+31+i*5],rand()<.67?lime:parchment,3.57);
      }
    }
    rivets(b,-139,y+78,269,3.7,13);
  }
  rounded(-228,137,456,367,39,panel,ink,7);
  rounded(-217,144,434,351,36,'#06374500',brass,3);
  stipple(-222,158,443,334,6026,'#eedfac4b',1.88,-.14);
  for(let i=0;i<51;i++){
    const x=rand()*422-219,y=169+rand()*288;
    line([x,y,x+2,y+3,x-1,y+19+rand()*27],i%3?'#091c2d5e':'#b74b3246',.44+rand()*5);
  }
  for(let j=0;j<4;j++) {
    const x=154,y=235+j*58;
    rounded(x-43,y-21,82,41,6,rust,ink,3.07);
    rect(x-37,y-15,69,29,wash(x-41,y,x+28,y,ink,'#1d413c',ink),ink,2);
    line([x-27,y+7,x+23,y+7],j%3?brass:light,3.1);
    line([x-27,y+1,x-16,y-9,x-9,y+3,x+19,y-4],brass,1.41);
  }
  for(const y of [171,478])rivets(b,-216,y,427,4.67,19);
  iris(b);
  slot(b);
  photograph(b);
  for(const [x,y,s] of [[-217,466,.86],[216,454,.52],[-173,165,.39],[319,-47,.59],[111,551,.5],
    [321,314,.31],[-201,613,.48],[151,84,.41],[-106,-141,.67],[144,-102,.47],[265,163,.3]]){
    crust(b,x,y,s,true);
  }
  for(let j=0;j<52;j++){
    const x=rand()*231-167,y=rand()*221+191;
    line([x,y,x+9,y-9+rand()*3],j%3?'#051c2c45':'#92b8a64b',.74);
  }
}

export const register=crop(sorter,[-458,-369,916,1365],1.84);

/** An insert needs a fresh high-resolution exposure, not a blow-up
 * of a two-hundred pixel corner of the wide shot. */
export const print=crop(c=>photograph(kit(c,48925)),[-298,199,240,211],6.21);

/** Tube stubs run up into the roof three storeys above the cabinet. */
export function risers(c:Brush) {
  const b=kit(c,37565);
  for(const s of [-1,1]) for(const x of [s*200,s*247]){
    b.rect(x-17,-1570,34,1221,b.wash(x-18,0,x+18,0,...patina),ink,2);
    for(let y=-1480;y<-357;y+=103) {
      b.rect(x-22,y,44,14,b.wash(x-22,y,x+22,y,...relief),ink,2.51);
      b.oval(x,y+6,5,5,rust,ink,1.81);
      b.line([x-1,y+4,x+2,y+9],light,1.33);
    }
  }
  b.rect(-169,966,338,1440,b.wash(-167,0,170,0,...patina),ink,4.21);
}
