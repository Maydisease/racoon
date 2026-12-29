import {Brush} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {basalt,rust,slate} from './basalt';
import {bead,ellipse,fleur,gild,metal,pi,tau,wear} from './brass';
import {jamb} from './cabin';
import {length} from './tower';

const iron='#150d17', copper='#a25f35', light='#ffbd62';

/** A forged spur wheel with an open web. The teeth and the exposed
 * pitch circles use the same module on both sides of the gear train. */
export function wheel(c:Brush,r:number,teeth:number,spokes:number):void {
  c.save();
  c.lineJoin='round';
  const p=new Plate(c,74357+teeth*31);
  const a=tau/teeth;
  const outline=new Path2D(), burnish=new Path2D(), nick=new Path2D();
  const tooth=Math.min(r*.092,r*a*.59);
  for(let j=0;j<teeth;j++) {
    const u=j*a;
    for(const [f,s] of [[0,.42],[.139,.54],[.315,1],[.674,1],[.808,.48],[1,.42]]){
      const q=r+tooth*(s-.63);
      const x=Math.sin(u+f*a)*q,y=-Math.cos(u+f*a)*q;
      outline.lineTo(x,y);
      if(f===.315) burnish.moveTo(x,y);
      if(f===.674) burnish.lineTo(x,y);
      if(f===.808) nick.moveTo(x,y);
      if(f===1) nick.lineTo(x,y);
    }
  }
  outline.closePath();
  outline.moveTo(.83*r,0);
  outline.arc(0,0,.83*r,0,tau,true);
  const cast=metal(p,-r,r,'#291a22','#552d28','#281620','#995132','#512923','#221a23');
  p.fill(outline,cast,iron,Math.max(1,r*.019));
  p.line(burnish,light,Math.max(.93,r*.0113));
  p.line(nick,iron,Math.max(.81,r*.013));
  for(let j=0;j<spokes;j++){
    c.save();
    c.rotate(tau*j/spokes);
    c.scale(r/152,r/152);
    const rib='M-22-17 Q-1-58-16-110 L-32-134 -3-138 27-132 13-116 Q-10-55 21-21Z';
    p.fill(rib,metal(p,-17,19,'#381d26','#80422c','#b5663c','#4e2d2a','#20101b'),iron,4.23);
    p.line('M-17-23Q0-61-14-110L-28-131 M-5-38Q-1-81-7-109L-15-132',light,.91);
    p.line('M8-23Q-4-78 6-112 L18-130',iron,3);
    p.line('M10-27Q-2-78 8-111',copper,1.73);
    if(r>68) {
      gild(p,'M0-67Q0-111 31-120Q43-121 37-109Q33-103 26-108Q21-113 30-114',1.1,'#ca915e','#6b3927');
      wear(p,rib,-24,-135,48,118,164,'#ffca68a2');
    }
    p.fill([-14,-116,-1,-128,13,-117,0,-105],rust.wall,iron,1.7);
    bead(p,-.3,-116,4.67);
    c.restore();
  }
  p.line(ellipse(0,0,r*.89),iron,r*.124);
  p.line(ellipse(0,0,r*.895),cast,r*.098);
  for(const [f,colour] of [[.846,copper],[.858,iron],[.894,'#3d2425'],[.927,light],[.945,iron]] as const){
    p.line(ellipse(0,0,r*f),colour,Math.max(1,r*.0087));
  }
  for(let j=0;j<teeth;j++){
    const x=Math.cos(j*a)*r*.895,y=Math.sin(j*a)*r*.895;
    if(j%2===0)bead(p,x,y,Math.max(1.25,.019*r));
    else p.fill(ellipse(x,y,r*.013),iron,'#a3582e',r*.007);
  }
  wear(p,outline,-r,-r,2*r,2*r,Math.round(.14*r*r));
  const seat=ellipse(0,0,r*.295);
  p.fill(seat,cast,iron,r*.032);
  p.line(ellipse(0,0,r*.272),light,r*.009);
  p.line(ellipse(0,0,r*.197),iron,r*.032);
  p.line(ellipse(0,0,r*.185),copper,r*.024);
  p.fill(ellipse(0,0,r*.124),metal(p,-.127*r,.127*r,iron,copper,'#d39253','#392426'),iron,r*.022);
  for(let j=0;j<8;j++){
    const b=pi*j*.25;
    bead(p,Math.cos(b)*r*.232,Math.sin(b)*r*.232,r*.024);
  }
  p.fill(ellipse(0,0,.09*r),rust.wall,iron,r*.014);
  fleur(p,0,0,r*.081);
  wear(p,seat,-r*.3,-r*.3,.6*r,.6*r,Math.round(.012*r*r));
  c.restore();
}

export function carShell(c:Brush):void {
  c.save();
  c.lineJoin='round';
  const p=new Plate(c,21356);
  const alloy=metal(p,-85,85,'#28121a','#93521f','#5d3523','#b6712c','#39202a','#ab6831','#36161c');
  const dome='M-81-96 Q-66-125-22-132 L-13-141 11-141 21-132 Q59-126 81-96 L47-89 Q0-104-47-89Z';
  const basket='M-79-9 Q-40 1 40 1 L79-10 71 27 39 40 0 45 -39 39 -71 27Z';
  p.fill(dome,alloy,iron,3.17);
  p.fill(basket,alloy,iron,3.4);
  for(const d of [-1,1]) {
    c.save();
    c.scale(d,1);
    p.fill([8,-138,28,-128,59,-116,71,-102,63,-100,45,-101,36,-116],slate.side,iron,1.4);
    gild(p,'M11-131Q34-128 45-94M22-129 Q58-117 69-99',2.34);
    p.line([13,-130,36,-119,44,-109,51,-116],'#e48227',1.33);
    p.line([22,-126,40,-114,46,-115],'#ffe28e',1.16);
    p.fill([1,-126,9,-119,10,-103,0,-96],slate.side,iron,.97);
    p.fill([12,-126,24,-113,31,-99,20,-100],rust.ink,'#ffcc63',.95);
    jamb(p);
    // Riveted strips between the copper ribs of the dome.
    p.line('M3-129Q17-126 25-101M37-120Q53-112 59-101M53-111L66-100','#35141d',.9);
    p.line('M3-128Q17-125 24-101M39-119L53-108','#ffcc7f',.52);
    for(let i=0;i<7;i++) {
      const x=5+i*7.75,y=-100.6+.0029*x*x;
      bead(p,x,y,1.13);
    }
    p.fill([41,3,73,-4,67,25,38,34],slate.side,iron,1.68);
    p.fill([6,6,34,4,30,34,3,39],basalt.wall,iron,1.09);
    gild(p,'M43-1L37 36 M72-3L67 23 M2 4L2 38',1.16);
    gild(p,'M40 33Q75 13 60 6C49 3 42 16 50 18Q56 19 54 12M5 34C23 26 34 13 22 9Q9 4 10 16Q10 23 16 19Q23 15 17 13',1.23,light);
    p.line('M45 25L56 11 62 19 67 16M5 28Q18 29 28 19M34 25L35 13','#f9cb68',.84);
    for(let x=8;x<72;x+=8) bead(p,x,2-.00156*x*x,1.25);
    bead(p,48,-89,3.3);
    bead(p,74,-94,3.1);
    bead(p,39,2,2.63);
    c.restore();
  }
  gild(p,'M-81-96L-46-91Q0-105 46-91L81-96 M-77-10Q-24 3 37-1L78-9',3.13);
  gild(p,'M-68 25L-39 37 0 41 39 37 68 25',1.94);
  p.fill([-18,-140,-13,-146,12,-146,19,-140,18,-132,-18,-132],alloy,iron,2);
  p.line([-16,-140,17,-140,-2,-136,-11,-135],light,.99);
  p.fill([-16,42,-10,48,0,52,10,48,15,41],brassDark,iron,1.5);
  bead(p,0,47,3.3);
  fleur(p,0,21,13);
  fleur(p,0,-115,10.5);
  wear(p,dome,-82,-142,165,54,432,'#ffd58e61','#26131f70');
  p.line('M-78-99L-48-95Q-1-109 45-95L77-99M-69 21L-41 31M46 30L66 22','#ffd685',.63);
  wear(p,basket,-82,-9,164,58,395);
  c.restore();
}

const brassDark='#774428';

export function trestle(c:Brush):void{
  c.save();
  c.lineJoin='round';
  const p=new Plate(c,4315167);
  const left=-length;
  const frame=[left,-1,6,-1,9,20,-23,48,-80,67,-154,76,-255,77,-340,58,left+8,29];
  const sides=metal(p,left,0,basalt.side,'#5b3029','#361721','#583631','#1e141d');
  p.fill(frame,sides,iron,3.61);
  p.line([left+1,10,-8,12],rust.lit,2.21);
  for(let i=0;i<18;i++){
    const f=i/18,a=left+length*f+4;
    const d=28+41*Math.sin(f*pi);
    const width=length/18-2;
    p.fill([a,13,a+width,12,a+width-2,d,a,d],basalt.ink,rust.lit,.72);
    p.line([a,14,a+width-1,d],rust.wall,2.62);
    p.line([a+width,14,a,d],rust.wall,2.62);
    p.line([a+width*.96,14,a-1,d-2],rust.edge,.63);
    p.line([a-1,11,a-1,d-1],copper,1.74);
    bead(p,a+1,15,1.84);
  }
  gild(p,[left+7,25,-335,51,-257,68,-156,69,-73,60,-24,43,-1,19],3.31,'#c77b4e','#603323');
  p.fill([left,-1,2,-1,2,11,left,10],sides,'#170b0e',2.41);
  for(let x=left;x<-4;x+=p.rnd(12,28)){
    const w=Math.min(p.rnd(15,28),-x);
    const shape=[x-5,1,x-3,-4,x+w,-4,x+w-1,1,x+w-2,7,x-4,6];
    p.fill(shape,p.rnd()<.46?'#5a2d24':'#71361d',basalt.ink,1.3);
    p.line([x-4,0,x+w-1,0],light,1.41);
    p.line([x-1,3,x+w*.64,2],rust.ink,.92);
    bead(p,x+1,4,1.17);
  }
  wear(p,frame,left,-2,length,89,1472);
  for(const x of [left+3,-282,-130,-9]){
    p.fill([x-7,-7,x+7,-7,x+8,16,x,26,x-7,17],slate.wall,iron,1.43);
    p.line([x-5,-5,x-5,15,x,22],rust.edge,1.17);
    bead(p,x,4,4.44);
    bead(p,x,15,2.21);
  }
  c.restore();
}
