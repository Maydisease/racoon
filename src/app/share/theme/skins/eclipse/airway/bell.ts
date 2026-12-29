import type {Brush} from '../../../scenery/paint';
import {Plate} from '../citadel/plate';
import {bead, ellipse, fleur, gild, metal, pi, radial, wear} from './brass';

const iron = '#130d17';
const rim = '#ecba72';
const oldGold = '#8f532b';
const gold = '#d4924c';

// The centre of every ring is higher than its flanks. The camera is
// looking up into the bell from a car suspended far below the belfry.
function band(y: number, r: number, curve: number, lift = 0): number[] {
  const a: number[] = [];
  for(let j=-48;j<=48;j++) {
    const angle = j*pi/96;
    a.push(r*Math.sin(angle), y+lift-curve*Math.cos(angle));
  }
  return a;
}

function shoulder(p: Plate, y: number, r: number, curve: number, h: number): void {
  const arc=band(y,r,curve);
  const back: number[]=[];
  for(let i=arc.length-2;i>=0;i-=2) back.push(arc[i]*1.005,arc[i+1]+h);
  p.fill([...arc,...back],metal(p,-r,r,'#331e1b','#795036','#d9a257','#795337','#633a25','#53301d','#20131c'),iron,1.47);
  p.line(arc,'#251625',2.41);
  p.line(band(y,r,curve,1.34),metal(p,-r,r,'#885532','#ffdb87','#e8bd76','#ad763c','#f7bf68','#82512f'),1.31);
  p.line(band(y,r,curve,h*.71),'#482626',1.06);
  p.line(band(y,r,curve,h+.65),'#e89c5591',.88);
}

// Garland folded over a surface of revolution. The motifs progressively
// narrow around the sides, where the bronze disappears behind the rim.
function circlet(p: Plate, y: number, r: number, dip: number, size: number, n: number): void {
  for(let i=-n;i<=n;i++) {
    const t=i*pi/(2*n+2.34), k=Math.cos(t);
    const cx=Math.sin(t)*r, cy=y-dip*k;
    p.c.save();
    p.c.translate(cx,cy);
    p.c.transform(k*size/18,Math.sin(t)*dip/r*size/18,0,size/18,0,0);
    if(i%2===0) {
      const frame='M-19 0 C-8 -3 -7 -12 0 -15 C7 -12 8 -3 19 0 C9 4 8 11 0 15 C-8 12 -8 4 -19 0Z';
      p.fill(frame,'#34302c');
      gild(p,frame,1.13,rim,oldGold);
      fleur(p,0,.41,10.34);
    } else {
      gild(p,'M-19 0 C-9 0 -5 -16 3 -9 C10 -3 2 2 -1 -2 C-3 -6 4 -6 2 -3 M19 0 C8 0 7 15 -4 9 C-11 5 -2 -3 1 3 Q0 8 -5 5',1.51,rim,'#86502c');
      p.fill('M-9 -3Q-16 -12 -19 -8Q-17 -3 -9 -3M8 3Q16 12 19 8Q17 3 8 3','#c89754',iron,.55);
    }
    bead(p,-17.9,0,1.1);
    p.c.restore();
  }
}

// Three keepers, cast in relief. Each robe hangs differently. The central
// figure carries the same six-sided votive lamp as the child below.
function keeper(p: Plate, x: number, y: number, turn: number): void {
  const c = p.c;
  c.save();
  c.translate(x,y);
  c.rotate(-turn*.105);
  c.scale(turn ? .79*turn : 1, turn ? .93 : 1);
  const cloak = 'M-10 17 Q-21 19 -27 29 L-36 65 -24 73 -19 64 Q-21 94 -41 155 L-35 162 Q-22 159 -16 164 L-2 157 8 162 19 156 34 158 44 151 C31 125 24 90 24 68 L31 76 39 65 29 33 Q27 21 12 17Z';
  const relief=metal(p,-32,36,'#62432d','#e8be7d','#aa6f3d','#edc17a','#795534','#b77e42','#493828');
  c.save();
  c.translate(3.7,3);
  p.fill(cloak,'#090c13a2',iron,3.38);
  c.restore();
  p.fill(ellipse(0,5,20.4),'#4c3725',iron,3.31);
  p.line(ellipse(0,5,18.62),rim,1.23);
  for(let j=0;j<14;j++){
    const a=j*.247-1.57;
    p.line([16*Math.sin(a),5-16*Math.cos(a),12*Math.sin(a),5-12*Math.cos(a)],'#f7c474',.83);
  }
  p.fill(cloak,relief,iron,2.38);
  p.line(cloak,'#ffcc83',.98);
  p.fill('M-11 16 Q-15 2 -8 -7 Q2 -14 9 -6 L13 13 6 20 -4 20Z',relief,iron,2);
  p.fill('M-6 2 Q-3 1 0 -5 Q3 0 6 1 L5 9 1 13 -.4 13 -5 10Z','#ca8e4c',oldGold,.79);
  p.line('M-5 3Q-4 1 -1 3 L-1.4 6.2 0 7 M1.4 3Q4 1 5.4 3 M-2 9Q-.2 10 2 9','#522f21',.95);
  p.line([-4.5,4.7,-2,5,1.2,5,4.4,4.56],'#463121',.66);
  p.line('M-4 5.2L-2.3 5.7 M.16 3L.4 6 M2.4 5.6L3.7 5.1','#f8c773',.77);
  p.line([-5,6,-4,9,0,12],'#ffde91',.93);
  p.fill('M-17 20 Q2 35 15 20 L21 32 Q6 49 -24 30Z','#705235',iron,1.1);
  p.line('M-19 22Q1 38 16 22 M-21 29Q0 45 19 28','#ffd78a',1.39);
  p.line('M-19 28Q-1 42 17 26 M-16 35Q6 48 21 32','#281d1e',.95);
  for(let i=-5;i<=5;i++){
    const f=i/5, a=f*32, b=157-Math.abs(f)*4+p.rnd(-5,3);
    const d=p.rnd(-2,2);
    const fold=[a*.49,62+d,a*.36,74+d,a*.74+p.rnd(-6,3),102,a*.88+d,130,a,b];
    p.fill([...fold,a+3.7,b-4,a*.8+3.8,119,a*.45+3,82],'#321c169c');
    p.line(fold,'#372425',1.54);
    p.line([a*.56-1,77+d,a*.78-3,116,a-1,b-1],'#ffdb93',1.13);
  }
  p.line('M-19 53 Q-4 64 21 57 M-19 58Q-4 69 19 61',iron,1.68);
  p.line('M-19 54Q-3 65 22 58',rim,.88);
  p.line('M-27 33L-31 62 -24 69 -25 52 -19 37 M26 31L26 47 34 63 M22 70Q32 109 42 141',iron,1.61);
  if(turn){
    // The outer two turn their hands towards the lantern.
    gild(p,'M-22 36 L-31 56 Q-37 54 -43 44 L-49 33',5.8,rim,oldGold);
    gild(p,'M19 32 Q22 50 16 62 L3 82',5.1,'#ecc277',oldGold);
    gild(p,'M-51 11Q-41 52 -46 93L-49 153',1.11,rim);
    fleur(p,-51,10,7.1);
    p.line('M-8 91Q9 88 17 72 M-15 88Q0 89 13 72',iron,1.31);
  } else {
    gild(p,'M-19 33L-24 61 -8 47M19 32L23 61 9 48',6.18,rim,oldGold);
    p.fill([-7,45,0,37,7,45,6,59,0,64,-6,59], '#f4ba62',iron,1.3);
    p.line([-6,46,6,46,5,56,-5,56,-6,46,-2,46,-2,57,2,57,2,46], '#60422c',1.03);
    bead(p,0,38,2.1);
    p.line('M-37 146Q-11 122 -9 81 M38 149Q19 127 16 99','#664328',1.45);
  }
  wear(p,cloak,-42,15,84,147,297,'#fffabd97','#2b151672');
  c.restore();
}

function cast(p: Plate): void {
  const c = p.c;
  const ear='M-62 46 L-64 13 Q-63 -3 -44 -1 L38 -1 Q63 -4 65 15 L63 49 41 42 41 19 12 16 12 46 -11 46 -11 17 -43 17 -43 40Z';
  p.fill(ear,metal(p,-65,65,'#16111b','#6d4b35','#cd9452','#59422d','#3a2623'),iron,3);
  wear(p,ear,-64,0,128,47,157);
  p.line('M-62 27L-62 9Q-58 0 -47 0L42 0 M-10 17L-10 35 M40 18L41 40',rim,1.43);
  p.fill([-70,10,69,10,66,18,-65,19],'#342124',iron,2.6);
  for(const side of [-1,1]){
    bead(p,side*52,12,6);
    p.fill(ellipse(side*36,26,12,19),'#473925',iron,2.6);
    p.line(ellipse(side*36,26,9,16),'#aa7b42',1.33);
  }
  const body='M-199 365 Q-206 355 -186 324 Q-169 293 -157 225 Q-142 148 -132 97 Q-127 63 -101 50 Q-68 31 -42 31 L42 31 Q88 36 115 61 Q129 74 133 104 Q150 192 159 236 Q169 302 190 331 Q203 350 199 365 C153 334 66 328 0 328 Q-127 324 -199 365 Z';
  const bronze=metal(p,-195,195,'#352627','#76502c','#36403a','#6e684c','#4e4e3c','#2c3336',
    '#253134','#4c4a3b','#28292d','#231f22','#533624','#252429');
  p.fill(body,bronze,iron,4.71);
  c.save();
  c.clip(new Path2D(body));
  p.fill(body,p.wash(35,351,'#9e744a88','#07061124','#100c2339','#95aa7625','#0c071d6a','#5a532b42'));
  p.fill(body,radial(p,-58,161,174,'#ffc07147','#dea66127','#d5a56100'));
  for(let i=0;i<127;i++){
    const a=p.rnd(-148,164);
    const y=p.rnd(63,240);
    const w=p.rnd(.11,5.7);
    const dx=a*p.rnd(.04,.5);
    p.fill([a,y,a+w,y+p.rnd(12,77),a+dx+w*2,353,a+dx*.39,y+89],i%2 ? '#11111a19' : '#ffcc830c');
  }
  p.line('M-141 269Q-106 65 -92 59 M-128 282L-105 134','#f6d97524',12);
  p.line('M111 71Q136 213 164 310','#0b0e1f48',21);
  wear(p,body,-200,31,400,334,5913,'#e7b96f89','#170c1565');
  c.restore();
  // Crown fillets, medallions, the upper prayer chain.
  shoulder(p,62,112,22,4.2);
  shoulder(p,72,122,25,4.1);
  shoulder(p,88,132,26,7.6);
  shoulder(p,98,133,26,3.62);
  circlet(p,117,131,26,14.7,5);
  shoulder(p,134,139,28,4.8);
  shoulder(p,141,141,29,2.75);
  for(let j=-26;j<=26;j++) {
    const t=j*.058;
    bead(p,132*Math.sin(t),81-24.5*Math.cos(t),1.8);
    bead(p,142*Math.sin(t),149-29.5*Math.cos(t),1.43);
  }
  for(const side of [-1,1]){
    const e = [side*133,126,side*149,246,side*174,301];
    p.line(e,'#281825',6.44);
    p.line(e,gold,1.59);
    keeper(p,side*96,154,side);
    gild(p,[side*52,136,side*55,193,side*57,234,side*62,281],1.26,rim,oldGold);
    fleur(p,side*52,141,7);
    fleur(p,side*59,237,5);
    p.fill([side*144,207,side*148,220,side*150,281,side*136,298], '#d089405d');
  }
  keeper(p,0,135,0);
  shoulder(p,308,179,35,3.6);
  shoulder(p,316,183,38,5.8);
  circlet(p,337,184,38,17,7);
  shoulder(p,352,198,37,4.22);
  shoulder(p,358,200,36,6.23);
  p.line('M-121 72Q-130 95 -134 119L-154 213Q-168 300 -182 320', '#ffdc96',2.29);
  p.line('M114 64Q128 76 133 101L154 214Q165 291 182 316', '#f1ad6091',1.78);
  wear(p,body,-199,38,398,329,3070,'#fae49676','#10091080');
  const mouth=ellipse(0,365,200,37);
  p.fill(mouth,radial(p,62,397,179,'#533222','#19121a','#100d15','#24181a'),iron,2.95);
  p.line(ellipse(0,365,198,36),'#be8647',1.88);
  p.line(ellipse(0,366,193,32),'#4b2f25',2.18);
  p.line('M-198 365Q-178 332 -23 329Q156 327 199 364', '#f7c278',1.43);
  p.line('M-188 378Q-109 407 13 401Q140 399 185 380', '#ffbf615c',1.19);
  wear(p,mouth,-200,328,400,74,819,'#9b604578','#0c0713b3');
}

/** x,y is the suspended axle. The clapper rotates relative to the bell.
 * Only the part below the front lip can be seen. */
export function drawClapper(ctx:Brush,x:number,y:number,scale=1,swing=0,clapper=0):void {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.rotate(swing);
  ctx.beginPath();
  ctx.moveTo(-199,365);
  ctx.bezierCurveTo(-172,317,171,317,199,365);
  ctx.lineTo(240,495);
  ctx.lineTo(-240,495);
  ctx.closePath();
  ctx.clip();
  ctx.translate(0,146);
  ctx.rotate(clapper);
  const p=new Plate(ctx,193336);
  p.fill([-9,167,9,167,7,241,-6,241],metal(p,-9,9,'#170f14','#bc8448','#312527','#0c0b14'),iron,1.78);
  p.fill(ellipse(0,235,13,8),'#96613c',iron,1.91);
  p.fill(ellipse(0,253,24,25),radial(p,-10,240,38,'#c98442','#724129','#321e1d','#110b13'),iron,2.3);
  p.line('M-24 252Q-2 241 24 253 M-24 255Q-4 249 24 257',gold,1.69);
  p.line('M-24 246Q-21 237 -10 233 M-23 264Q-18 271 -8 273',rim,1.3);
  p.line('M-18 243Q-11 237 1 238M-13 242Q-6 239 8 241 M-17 263Q3 273 16 264','#ed9d4f7c',1.06);
  p.fill([-7,275,-6,283,0,288,6,284,8,275],oldGold,iron,2.1);
  bead(p,-1,279,3.8);
  ctx.restore();
}

/** Full-size art at a nominal mouth diameter of 400. Paint once with
 * clapper = null when the hammer needs to swing independently. */
export function drawBell(ctx:Brush,x:number,y:number,scale=1,swing=0,clapper:number|null=0):void {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.rotate(swing);
  ctx.lineJoin='round';
  cast(new Plate(ctx,19412));
  ctx.restore();
  if(clapper!==null) drawClapper(ctx,x,y,scale,swing,clapper);
}
