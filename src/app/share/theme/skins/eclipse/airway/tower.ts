import {Brush,crop} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {collar,lancet,pane,pin,Stone,tower} from '../citadel/masonry';
import {basalt,buttress,cliff,evening,rust,shaft,slate,viaduct} from './basalt';
import {church} from './district';
import {bead,ellipse,fleur,gild,metal,pi,radial,wear} from './brass';
import {pennant,Wind} from './fabric';
import {bloom,flame} from '../fire';

export const hinge=-111;
export const landing=530;
export const length=392;
export const cabinBerth=hinge-length-75;

/** Stone rib: fill only the arch and piers. There is a real opening through
 * which the next terrace or a distant wall of clouds remains visible. */
function archivolt(p:Plate,x:number,y:number,w:number,h:number,gauge:number,base:number,s:Stone):void {
  const left=x-w/2,right=x+w/2,foot=y+h;
  const face=lancet(x,y,w,base,h);
  face.lineTo(right+gauge,base);
  face.lineTo(right+gauge,foot);
  face.quadraticCurveTo(right+gauge,y-gauge+(h+gauge)*.34,x,y-gauge);
  face.quadraticCurveTo(left-gauge,y-gauge+(h+gauge)*.34,left-gauge,foot);
  face.lineTo(left-gauge,base);
  face.closePath();
  p.fill(face,metal(p,left-gauge,right+gauge,s.side,s.wall,s.side,s.wall,s.lit,s.wall,s.side),s.ink,2.28);
  const joints=new Path2D(),lit=new Path2D();
  for(const dir of [-1,1]){
    for(let j=1;j<34;j++){
      const f=j/34,U=2*f-f*f,V=.68*f+.32*f*f;
      const x1=x+dir*w*.5*U, x2=x1+dir*gauge*U;
      const y1=y+h*V,y2=y1-gauge*(1-V);
      cut(joints,x1,y1,x2,y2);
      cut(lit,x1,y1+1,x2,y2+1);
    }
    const edge=x+dir*w*.5;
    for(let v=foot;v<base;v+=Math.max(6,gauge*.86)){
      cut(joints,edge,v,edge+dir*gauge,v-.55);
      cut(lit,edge,v+.6,edge+dir*gauge,v+.52);
    }
  }
  p.line(joints,s.ink,Math.min(1.72,.051*gauge));
  p.line(lit,s.lit,.97);
  for(const f of [0,.09,.23,.61,.84,1]) {
    const a=gauge*f;
    const rib=lancet(x,y-a,w+a*2,base,h+a);
    p.line(rib,s.ink,Math.min(4,gauge*.21));
    p.line(rib,f===.84?s.edge:f===.61?s.side:s.lit,Math.min(1.49,.087*gauge));
  }
  wear(p,face,left-gauge,y-gauge,w+gauge*2,h+gauge,
    Math.min(2820,Math.ceil(w*h*.019)),s.edge+'90',s.ink+'b2');
  if(w>130) {
    const d=gauge*.51;
    p.fill([x-d,y-gauge*1.19,x+d,y-gauge*1.19,x+.7*d,y,x,y+d*.99,x-.7*d,y],
      s.wall,s.ink,2);
    p.line([x-d*.81,y-gauge,x-d*.57,y,x,y+d*.8],s.edge,1.4);
    fleur(p,x,y-gauge*.48,gauge*.39);
  }
}

function rose(p:Plate,x:number,y:number,r:number,s:Stone):void{
  p.fill(ellipse(x,y,r),radial(p,x,y,r,s.edge,s.lit,'#702827',s.ink),s.ink,r*.13);
  for(let j=0;j<12;j++){
    p.c.save();
    p.c.translate(x,y);
    p.c.rotate(j*pi/6);
    p.c.scale(r,r);
    const petal='M0-.21Q-.38-.5 0-.93Q.38-.5 0-.21Z';
    p.fill(petal,'#431a1d97',s.ink,.056);
    p.line(petal,s.lit,.018);
    p.line([0,-.21,0,-.86],s.edge,.024);
    p.line(ellipse(0,-.57,.099),s.side,.043);
    p.line(ellipse(.17,-.76,.059),s.lit,.021);
    p.c.restore();
  }
  p.line(ellipse(x,y,r*1.07),s.edge,.96);
  p.line(ellipse(x,y,r*.95),s.lit,1.07);
  p.fill(ellipse(x,y,r*.237),s.side,s.edge,1.02);
  fleur(p,x,y,r*.167);
}

function transept(p:Plate):void {
  // The illuminated city steps downhill to the left of the belfry.
  const s=evening;
  viaduct(p,{a:-801,b:-196,y:418,end:198,spans:7,taper:-.42,piers:.17,bed:1503,stone:s});
  viaduct(p,{a:-654,b:-247,y:258,end:77,spans:5,taper:-.21,piers:.19,bed:1485,stone:s});
  viaduct(p,{a:-492,b:-193,y:65,end:-71,spans:4,taper:-.18,piers:.17,bed:1520,stone:s});
  for(let i=0;i<3;i++){
    const x=-622+i*138,y=[239,163,101][i];
    const w=28+i*7;
    shaft(p,x,y+42,w*1.12,1371,slate);
    shaft(p,x-w*.4,y+53,w*.28,1342,basalt);
    collar(p,x,y+86,w*1.29,s,3.3);
    tower(p,x,y-w*4.36,w,y+83,s);
    pin(p,x+w*.57,y-w*5.2,w*.23,y+48,s);
    pin(p,x-w*.56,y-w*3.4,w*.2,y+57,s);
    collar(p,x,y+35,w*1.28,s,4);
  }
  church(p,-539,328,88,132,s);
  cliff(p,[-812,1488,-771,1051,-738,940,-698,922,-670,808,-628,764,
    -575,748,-507,729,-488,699,-457,690,-432,651,-409,632,-359,586,-206,575,53,537],
    1586,slate,-.17,1.39);
  viaduct(p,{a:-697,b:-184,y:739,end:542,spans:5,taper:-.34,piers:.26,bed:1398,stone:basalt});
  for(let j=0;j<6;j++){
    const u=j/5;
    const x=-697+513*u*(1-.34*(1-u));
    const y=739+(542-739)*(x+697)/513;
    tower(p,x,y-34-j*7,14+j*1.24,y+54,basalt);
  }
  buttress(p,-736,814,726,45,basalt);
  buttress(p,-701,612,930,33,slate);
  shaft(p,-794,419,46,1196,s);
  for(const q of [-1,1]){
    shaft(p,-794+q*18,434,12,1110,slate);
    pin(p,-794+q*18,381,10,539,slate);
    shaft(p,-794+q*9,502,4,1134,slate);
  }
  for(const y of [488,517,679,791]) collar(p,-794,y,47,basalt,3.12);
  tower(p,-794,274,35,514,s);
  pin(p,-813,319,11,520,s);
  for(const x of [-731,-701,-638,-579,-531,-442,-377]){
    const y=416-.35*(x+810);
    pin(p,x,y-p.rnd(19,71),p.rnd(4.1,11.7),y+2.1,s);
  }
  p.c.save();
  p.c.globalAlpha=.34;
  p.fill([-701,468,-306,302,-286,744,-731,920],p.wash(300,886,'#6e355100','#69314254','#9a4f5b00'));
  p.c.restore();
}

function canopy(p:Plate):void {
  // Engaged columns and lancets behind the cast bell. The inner slit is
  // nearly black, making the warm metal legible against every time of day.
  const g=lancet(0,-291,573,533,407);
  p.fill(g,p.wash(-300,529,'#140d14','#21151f','#110e18','#21141c','#422029'),basalt.ink,4.22);
  const c=p.c;
  c.save();
  c.clip(g);
  for(let x=-283;x<286;x+=31) {
    shaft(p,x,-282,16,871,basalt,.73);
    pane(p,x+17,20,11,461,basalt);
    p.line([x-3,-169,x-5,488],'#090810',2.46);
  }
  for(const side of [-1,1]){
    const x=side*215;
    pane(p,x,75,41,423,evening);
    p.fill(lancet(x,88,25,410),p.wash(102,421,'#211219','#57201f','#d26933','#381a1c'));
    p.line([x,109,x,422],basalt.ink,4);
    for(let y=145;y<420;y+=43) p.line([x-14,y,x+14,y],basalt.ink,3);
    p.line([side*227,167,side*227,403],'#ed8b4863',1.6);
  }
  c.fillStyle=p.wash(0,529,'#09071190','#1b0614c5','#3710226e','#b4442027');
  c.fillRect(-304,-185,608,749);
  for(const side of [-1,1]) {
    const b=side*210;
    p.line([b,-28,b*.31,-169],basalt.ink,18);
    p.line([b,-28,b*.31,-169],basalt.wall,14);
    p.line([b,-28,b*.31,-169],basalt.side,8.5);
    p.line([b,-28,b*.31,-169],basalt.lit,1.79);
  }
  c.restore();
  const truss=[-260,-47,256,-47,269,-32,265,-13,209,-6,-183,-9,-256,-16];
  p.fill(truss,metal(p,-264,263,'#31232b','#53311f','#2a1321','#68402c','#25131c'),basalt.ink,4);
  p.line([-254,-45,238,-44,263,-34],rust.lit,1.79);
  p.line([-254,-18,264,-14],'#150b17',2.42);
  wear(p,truss,-257,-46,516,43,842);
  for(const x of [-196,-81,53,167]){
    p.fill([x-5,-49,x+4,-49,x+6,-9,x-5,-8],rust.side,basalt.ink,1.9);
    p.line([x-3,-44,x-3,-11],rust.lit,1.72);
    bead(p,x,-36,3.4);
    bead(p,x,-18,3.3);
  }
  gild(p,[-52,-47,-51,-1,-34,15],6.6);
  gild(p,[52,-47,51,0,35,14],6.6);
  p.fill(ellipse(0,-12,19,19),rust.wall,basalt.ink,3.8);
  p.line(ellipse(0,-12,12),rust.lit,2.1);
  bead(p,0,-12,8);
  archivolt(p,0,-266,491,354,52,519,rust);
  archivolt(p,0,-327,595,434,36,528,basalt);
  for(const side of [-1,1]) {
    shaft(p,side*239,76,12,473,evening);
    for(let j=0;j<3;j++) {
      const x=side*(260+23*j);
      shaft(p,x,62,14,475,basalt);
      collar(p,x,57,19,rust,1.6);
      collar(p,x,472,22,rust,2.46);
    }
    for(const y of [109,122,301,441]){
      collar(p,side*286,y,68,rust,3.49);
    }
    rose(p,side*304,-89,21,basalt);
    pin(p,side*319,-282,25,81,rust);
    buttress(p,side*352,-93,1593,43,basalt);
    tower(p,side*337,-409,39,193,slate);
  }
  rose(p,0,-219,50,basalt);
  for(let j=-3;j<=3;j++) {
    const x=j*30;
    const y=-97-Math.abs(j)*1.4;
    pane(p,x,y,18,-51,evening,true);
    p.line([x,y+11,x,-51],basalt.ink,1.2);
  }
}

function abutments(p:Plate):void{
  const s=basalt;
  cliff(p,[-47,711,1,609,102,597,137,517,196,493,258,407,339,432,458,351,692,251,981,225],
    1750,basalt,-.25,1.12);
  viaduct(p,{a:219,b:1026,y:343,end:12,spans:9,bed:1284,taper:.32,piers:.24,stone:slate});
  viaduct(p,{a:294,b:1050,y:128,end:-156,spans:6,bed:486,taper:.2,piers:.19,stone:rust});
  church(p,551,77,115,237,s);
  church(p,764,-56,139,258,slate);
  for(let j=0;j<7;j++) {
    const x=368+j*91;
    const y=134-.35*(x-330);
    tower(p,x,y-p.rnd(129,301),p.rnd(18,52),y+118,s);
    buttress(p,x+18,y+28,1028,p.rnd(24,49),rust);
    if(j%2===0)pin(p,x+38,y-115,16,y+72,basalt);
  }
  for(const [x,y] of [[393,182],[413,156],[476,165],[522,148],[624,41],[683,12],[765,19],[798,-21]]) {
    pane(p,x,y,11,y+85,slate,true);
  }
}

function lowerWard(p:Plate):void {
  const s=rust;
  viaduct(p,{a:-341,b:330,y:557,end:499,spans:6,taper:.06,piers:.22,bed:1510,stone:slate});
  for(let i=0;i<19;i++){
    const x=-273+31*i;
    const y=500-i*.42;
    p.fill([x-16,y,x+16,y,x+16,560,x-16,560],evening.side,slate.ink,1);
    pane(p,x,y+17,15,555,slate,true);
    pin(p,x-9,y-21,5,y+51,rust);
    collar(p,x,y-1,28,basalt,2.1);
  }
  for(const side of [-1,1]){
    shaft(p,side*271,484,46,1032,basalt);
    shaft(p,side*263,451,15,1028,rust);
    buttress(p,side*301,474,1024,26,slate);
    tower(p,side*303,343,23,589,basalt);
  }
  viaduct(p,{a:-219,b:924,y:689,end:382,spans:7,taper:.31,piers:.25,bed:1583,stone:basalt});
  const top=[-194,621,-180,587,-139,571,118,538,236,529,478,489,571,471,646,475,827,441,915,412];
  cliff(p,top,1544,basalt,.09,1.32);
  for(const [x,y,w,h] of [[-109,696,136,361],[115,649,165,405],[366,612,142,343],[601,548,148,413]]){
    p.fill(lancet(x,y,w,1665,h),p.wash(y,1310,'#100d19','#351d28','#1d111d'),s.ink,2.4);
    archivolt(p,x,y,w,h,17,1443,basalt);
    for(const z of [-1,0,1]) pane(p,x+z*w*.23,y+114+Math.abs(z)*56,w*.16,1378,slate,true);
  }
  for(const [x,y,w] of [[-199,549,29],[-11,512,32],[217,449,45],[465,395,43],[741,328,49]]){
    buttress(p,x,y,1117,w,rust);
    tower(p,x-w*.64,y-102,w*.52,y+135,slate);
  }
  // The ledge ends at the hinge. The tilting span is a separate drawing.
  const deck=[hinge,landing,46,landing,298,landing-5,490,landing-49,829,landing-128,
    919,landing-155,933,landing-62,448,landing+19,221,landing+71,-33,landing+42,-105,landing+22];
  p.fill(deck,p.wash(landing-104,landing+81,slate.wall,basalt.wall,basalt.side),basalt.ink,3);
  wear(p,deck,hinge,landing-162,1062,250,3210,rust.edge+'90',basalt.ink+'d3');
  p.line(deck.slice(0,12),s.edge,2.52);
  p.line(deck.slice(0,12).map((u,i)=>i%2?u+4:u),s.ink,2.01);
  const dents=new Path2D(), light=new Path2D();
  for(let x=hinge;x<919;x+=p.rnd(12,21)){
    const y=landing-Math.max(0,x-263)*.23;
    cut(dents,x,y,x+1.26,y+13.5);
    cut(light,x+1.6,y+1,x+2.71,y+11);
    if(p.rnd()<.29) pin(p,x,y-p.rnd(7.4,23),p.rnd(2,5),y+6,s);
  }
  p.line(dents,basalt.ink,1.37);
  p.line(light,s.lit,1.03);
  for(let j=0;j<8;j++){
    const x=-76+39*j;
    pane(p,x,542,16,566,slate);
  }
  p.fill(ellipse(hinge,landing+7,19),'#26131b',basalt.ink,3.1);
  p.line(ellipse(hinge,landing+7,14),s.lit,2.12);
  bead(p,hinge,landing+7,8);
}

// Weight pulls each link into the instantaneous tangent of the chain.
export function links(p:Plate,x:number,y:number,x2:number,y2:number,sag:number,n:number,w:number):void {
  const dx=x2-x,dy=y2-y;
  const at=(u:number)=>[x+dx*u,y+dy*u+sag*(4*u*(1-u))];
  for(let j=0;j<n;j++){
    const a=at(j/n),b=at((j+1)/n);
    const x0=(a[0]+b[0])*.5,y0=(a[1]+b[1])*.5;
    const d=Math.hypot(b[0]-a[0],b[1]-a[1]),v=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const loop=ellipse(x0,y0,d*.62,w*(j%2?.27:.74),v);
    p.line(loop,'#100915',w*.71);
    p.line(loop,j%2?'#c98443':'#874734',w*.37);
    if(j%2===0) p.line([a[0]-.2,a[1]-w*.48,x0,y0-w*.5],'#ffcb71',w*.22);
  }
}

// Keep the static chain above the child's silhouette. Equal arc-length
// sampling preserves the gauge of each link through the bottom of its sag.
export function westChain(p:Plate):void {
  const x=-351,y=419,u=-484,v=537,dip=44;
  const at=(s:number)=>[x+(u-x)*s,y+(v-y)*s+4*dip*s*(1-s)];
  const distances=[0];
  for(let j=1;j<=96;j++){
    const [a,b]=at(j/96),[c,d]=at((j-1)/96);
    distances.push(distances[j-1]+Math.hypot(a-c,b-d));
  }
  let index=1;
  const count=29;
  for(let i=0;i<count;i++){
    const distance=distances[96]*(i+.5)/count;
    while(distances[index]<distance)index++;
    const f=(distance-distances[index-1])/(distances[index]-distances[index-1]);
    const s=(index-1+f)/96;
    const [a,b]=at(s);
    const tilt=Math.atan2(v-y+4*dip*(1-2*s),u-x);
    const ring=ellipse(a,b,distances[96]/count*.63,i%2?.46:1.51,tilt);
    p.line(ring,'#120c1b',1.58);
    p.line(ring,i%2?'#7d5149':'#925844',.87);
    if(!(i%2)){
      const glint=new Path2D();
      glint.ellipse(a,b,distances[96]/count*.63,1.51,tilt,.92,1.81);
      p.line(glint,'#d89b72',.35);
    }
  }
  for(const [a,b,d] of [[u,v,1],[x,y,-1]]){
    const c=p.c;
    c.save();c.translate(a,b);c.scale(d,1);
    p.fill('M-6-7L-3-10 2-10 5-7 5 3 0 6-6 3Z',
      metal(p,-6,5,'#302130','#79503e','#57303a','#191222'),'#150e19',.78);
    p.line('M-5 2L-5-6-3-8 2-8M1 4L4 2 4-4','#af7955',.41);
    p.fill(ellipse(-.5,-2,3.16),'#170f1d','#ba805c',.68);
    p.line(ellipse(.74,-.02,2.69,4.31,-.54),'#140f1e',2.05);
    p.line(ellipse(.74,-.02,2.69,4.31,-.54),'#955b44',.97);
    p.line('M-2.18-1Q-2.57-4 .31-3.54M2 3L3.4 2','#e19657',.58);
    for(const u of [-3,2.31])bead(p,u,-6.46,.76,'#fcaf72');
    c.restore();
  }
}

function paintTower(c:Brush):void {
  c.save();
  c.lineJoin='round';
  const walls=new Plate(c,9586373);
  transept(walls);
  abutments(walls);
  canopy(walls);
  lowerWard(walls);
  links(walls,-241,-68,-622,188,138,48,3.6);
  links(walls,221,-113,481,83,105,39,3.3);
  links(walls,-66,-108,-232,-57,41,23,2.1);
  links(walls,68,-111,236,-53,37,24,2.1);
  westChain(walls);
  c.restore();
}

export const belfry=crop(paintTower,[-850,-515,1750,1798]);

const banners=[[-622,201,91,23],[-527,249,86,23],[-327,113,130,31],[331,12,107,36],[487,343,77,27]];
function standard(p:Plate,t:number,x:number,y:number,len:number,h:number,wind:Wind):void{
  const c=p.c;
  c.save();
  c.translate(x,y);
  const ink='#140e1d',rod=metal(p,-1.9,1.9,ink,'#b57146','#743d2d','#331a28',ink);
  p.fill([-2, h+31,-1.4,-7,1.3,-7,2,h+31],rod,ink,.85);
  p.line([-1,h+29,-.91,-6],'#fdbe68',.4);
  p.fill('M0-19 C-1-14-5-11-2-7 L0-4 2-7 C5-11 1-14 0-19Z',
    metal(p,-3,3,'#60322c','#db8748','#f2b364','#7e432e',ink),ink,.89);
  p.fill('M0-14Q-3-9 0-8Q3-9 0-14Z',ink);
  p.line('M-2.4-9L-.35-16M.5-6L1.9-8','#fee68d',.46);
  for(const v of [-4,h+4,h+27]){
    p.fill([-2.6,v-1,2.5,v-1,2.9,v+.6,1.6,v+1.7,-1.5,v+1.7,-3,v],rod,ink,.54);
    p.line([-2.2,v-.76,1.3,v-.76],'#ffcf73',.51);
  }
  pennant(p,t+x*.01,0,0,len*1.21,h,1,false,wind);
  for(const v of [1.2,h*.5,h-1.2]){
    p.line([-2.2,v-.5,2.3,v+.38],ink,1.9);
    p.line([-2.24,v-.88,1.7,v-.1],'#fdc473',.68);
    bead(p,.35,v,.91);
  }
  c.restore();
}

export function bellWind(c:Brush,t:number,wind:number,light:number,storm?:Wind):void {
  const p=new Plate(c,4261),air=storm??{at:()=>-wind,flash:0};
  const m=c.getTransform(),scale=Math.hypot(m.a,m.b);
  for(const [x,y,len,h] of banners){
    const px=m.a*x+m.c*y+m.e,py=m.b*x+m.d*y+m.f;
    const r=(len*1.21+2*h)*scale;
    if(px>=-r&&py>=-r&&px<c.canvas.width+r&&py<c.canvas.height+r)standard(p,t,x,y,len,h,air);
  }
  for(let i=-1;i<7;i++){
    const x=i*53;
    const v=514-Math.max(0,x-243)*.21;
    const fire=light*(.78+.22*Math.cos(t*3.4+i));
    p.fill([x-7,v-8,x+7,v-8,x+2,v,x+3,v+13,x-3,v+13,x-2,v],basalt.ink,rust.lit,1.2);
    if(fire>.02) flame(c,x,v-9,.43,t+i*.33,wind,fire,false);
  }
  if(light>.11) {
    for(const x of [-259,261]) bloom(c,x,311,79,light*.58);
    bloom(c,0,-225,128,light*.73);
  }
}
