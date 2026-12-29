import {Brush,crop,randomStream} from '../../../scenery/paint';
import {ease,unit} from '../../../scenery/direction';
import {bloom,flame} from '../fire';
import {drawBody,locate} from '../hearth/figure';
import {Pen} from '../hearth/brush';
import {cut,Plate} from '../citadel/plate';
import {collar,lancet,pane,pin,tower} from '../citadel/masonry';
import {basalt,cliff,rust,shaft,slate,viaduct} from './basalt';
import {bead,ellipse,gild,metal,pi,radial,wear} from './brass';
import {links} from './tower';
import {blink,pennant} from './fabric';

export const bakery=-1306;
export const axle=[-324,-224] as const;
export const bearing=[axle[0]-181,axle[1]-Math.sqrt(274.5**2-181**2)] as const;
export const spool=[bearing[0]+Math.sqrt(152.5**2-133**2),bearing[1]-133] as const;
const chasm=[-765,-493];
const ink='#190e18';
const wood='#57291f';
const honey='#ffa946';

interface Casement {x:number;y:number;w:number;h:number;type:'fan'|'porch'|'sash';on:number}
interface Facade {
  x:number; w:number; eaves:number; top:number; side:number; brick:string; lime:string; glass:Casement[];
}

function street():Facade[]{
  const buildings:Facade[]=[];
  const dice=randomStream(41473);
  const houses=[
    [-1742,286,-378,-573,143],[-1464,316,-312,-536,139],
    [-1149,222,-401,-610,81],[-928,170,-277,-452,65]
  ];
  for(let i=0;i<houses.length;i++){
    const [x,w,eaves,top,side]=houses[i],m=x+w*.5;
    const glass:Casement[]=[];
    const light=(a:number,b:number,breadth:number,h:number,type:Casement['type'])=>{
      glass.push({x:a,y:b,w:breadth,h,type,on:i===1&&type!=='sash'?-1:Math.max(.23,(a-bakery)*.014)+Math.abs(b)*.0035+1.6*dice()});
    };
    light(m,-177,w*.32,156,'porch');
    if(w>200){
      light(m-w*.343,-136,w*.183,86,'fan');
      light(m+w*.343,-139,w*.19,92,'fan');
    }
    const n=w>243?3:2;
    for(let j=0;j<n;j++)light(x+w*(j+.5)/n,eaves+34,w/n*.62,-eaves-231,'sash');
    light(m,eaves-(eaves-top)*.48,w*.19,(eaves-top)*.32,'fan');
    buildings.push({x,w,eaves,top,side,glass,brick:['#723830','#934c35','#683039','#4a2b35'][i],
      lime:['#ad684e','#be7954','#7c5351','#77515a'][i]});
  }
  return buildings;
}
const shops=street();

// Shingles are laid out in alternate courses on the receding roof plane.
function slateRoof(p:Plate,x:number,y:number,w:number,h:number,shear:number):void{
  const c=p.c;
  c.save();
  c.transform(1,.104,shear,1,x,y);
  c.fillStyle=p.wash(0,h,'#3b202a','#281725','#421e23');
  c.fillRect(0,0,w,h);
  const shape=new Path2D();
  shape.rect(0,0,w,h);
  c.clip(shape);
  for(let j=0;j<h/11;j++){
    const b=j*11;
    for(let a=j%2===1?-10:0;a<w;a+=20){
      const off=p.rnd(-2.1,2.2);
      const q=[a,b,a+21,b+.22,a+18,b+12+off,a+4,b+13+off,a,b+11];
      p.fill(q,p.rnd()<.7?'#54282b':'#63332a',ink,.93);
      p.line([a+.86,b+2,a+2,b+10,a+14,b+11+off],p.rnd()<.65?'#a45839':'#e58a50',.66);
      p.line([a+8,b+2,a+8.62,b+9],ink,.68);
    }
  }
  c.restore();
}

function timber(p:Plate,x:number,y:number,u:number,v:number,w:number):void{
  const c=p.c,d=Math.hypot(u-x,v-y);
  c.save();
  c.translate(x,y);
  c.rotate(Math.atan2(v-y,u-x));
  p.fill([-1,-w*.5,d+1,-w*.59,d,w*.51,0,w*.51],p.wash(-w*.54,w*.51,'#a85e35','#572520','#28131a'),ink,1.74);
  p.line([.94,-w*.45,d-.93,-w*.46],'#ea9558',.95);
  const marks=new Path2D();
  for(let k=0;k<d*w/38;k++){
    const a=p.rnd(0,d),b=p.rnd(-w*.44,w*.43);
    cut(marks,a,b,Math.min(d,a+p.rnd(2,31)),b+p.rnd(-1.56,1.46));
  }
  p.line(marks,ink+'ce',.65);
  for(let a=5;a<d-2;a+=52) bead(p,a,.24,w*.163);
  c.restore();
}

function windowFrame(p:Plate,pane:Casement):void {
  const {x,y,w,h,type}=pane;
  const a=x-w*.5,b=x+w*.5,bed=y+h;
  const rise=type==='porch'?w*.46:Math.min(h*.48,w*.61);
  const hole=lancet(x,y,w,bed,rise);
  p.line(hole,ink,16);
  p.line(hole,'#713729',12);
  p.line(hole,'#db8849',7);
  p.line(hole,ink,4.2);
  p.fill(hole,p.wash(y,bed,'#130e1b','#27192b','#41303c'));
  p.c.save();
  p.c.clip(hole);
  if(type==='porch'){
    for(let z=a;z<b;z+=w/8){
      p.line([z,y,z,bed],'#120b16',1.75);
      p.line([z+1.1,y,z+1.1,bed],'#8b514475',.76);
    }
    for(const v of [y+h*.31,bed-27]){
      p.line([a,v,b,v],ink,6.3);
      p.line([a,v-1,b,v-1],basalt.lit,1.23);
      bead(p,a+9,v,1.86);
      bead(p,b-9,v,1.82);
    }
    p.fill(ellipse(x+w*.22,bed-h*.39,w*.089),rust.wall,ink,1.78);
    gild(p,ellipse(x+w*.22,bed-h*.36,w*.079,w*.103),1.13);
  } else {
    p.fill([a,y,a,y+h*.35,b,y+h*.77,b,y+h*.55],'#ed99531f');
    const bars=new Path2D();
    for(let k=-4;k<=4;k++){
      const u=x+k*w*.33;
      cut(bars,u-w*.5,y,u+w*.57,bed);
      cut(bars,u+w*.5,y,u-w*.57,bed);
    }
    p.line(bars,'#110c1b',1.14);
    p.line([a,y+h*.48,b,y+h*.48],ink,4.63);
    p.line([x,y,x,bed],ink,4.25);
    p.line([x+1,y,x+1,bed],rust.lit,.83);
    p.line([a+1,y+h*.49,b-1,y+h*.49],rust.lit,.67);
  }
  p.c.restore();
  for(const q of [-1,1]) {
    for(let i=0;i<8;i++){
      const f=i/8,U=q*(2*f-f*f)*w*.5;
      const dy=rise*(.68*f+.32*f*f);
      const dx=U+q*f*8;
      p.line([x+U,y+dy,x+dx,y+dy-7*(1-f)],ink,1.23);
    }
  }
  if(type!=='porch'){
    p.line([a,bed+2,b,bed+2],ink,9);
    p.line([a-5,bed,b+8,bed],'#bb7046',3.1);
    for(const side of [-1,1]){
      const l=x+side*(w*.5+5.5);
      p.line([l,y+rise,l,bed],ink,3);
      p.line([l+.8,y+rise+.1,l+.8,bed-2],slate.lit,.92);
    }
  }else{
    p.line([a-7,bed+4,b+7,bed+4],basalt.ink,11);
    p.line([a-7,bed+1,b+7,bed+1],rust.edge,3.33);
  }
  bead(p,x,y-5,3.97);
}

function home(p:Plate, facade:Facade):void {
  const {x,w,eaves,top,side,brick,glass,lime}=facade;
  const m=x+w*.5,end=x+w;
  const vertical=[x,12,x,eaves,m,top,end,eaves,end,14];
  const chimney=[m+side*.27,top-23,m+side*.43,top-18,m+side*.43,top+167,m+side*.17,top+132];
  p.fill(chimney,rust.side,ink,2.16);
  for(let y=top-15;y<top+137;y+=10){
    p.line([m+side*.22,y,m+side*.45,y+2],ink,1.4);
    p.line([m+side*.24,y-.82,m+side*.43,y+1],rust.lit,.9);
  }
  collar(p,m+side*.35,top-23,side*.24,rust,4);
  p.fill([end,eaves,end+side,eaves+side*.104,end+side,19,end,12],rust.side,ink,1.2);
  slateRoof(p,m,top,side,eaves-top,w*.5/(eaves-top));
  p.fill(vertical,p.wash(top,0,brick,lime,'#532832',brick,'#431f27'),ink,2.86);
  wear(p,vertical,x,top,w,12-top,Math.round(w*(12-top)/38),'#ffb7656c','#2711187e');
  const grid=new Path2D(),light=new Path2D();
  for(let j=0;j<Math.ceil(-eaves/13);j++){
    const y=eaves+j*13;
    cut(grid,x+3,y,end-1,y+.81);
    cut(light,x+4,y+.6,end-1,y+1.4);
    for(let l=x+(j%2?11:21);l<end;l+=p.rnd(24,37)){
      cut(grid,l,y,l-.73,y+13.1);
      if(p.rnd()<.7)cut(light,l-1,y+1,l-1.64,y+10);
    }
  }
  p.line(grid,'#28111a88',.94);
  p.line(light,'#f398575a',.78);
  for(const z of [x+3,m,end-2]) timber(p,z,eaves,z,-5,13.4);
  for(const y of [eaves,-185,-26]) timber(p,x-4,y,end+3,y-.6,14.4);
  for(const q of [-1,1]){
    const a=m+q*w*.5;
    timber(p,m,top-6,a+q*13,eaves+11,17.3);
    timber(p,m+q*w*.042,top+42,m+q*w*.043,eaves,8.2);
    timber(p,m,eaves+10,a,-183,12.2);
    timber(p,m+q*w*.14,-182,a,-27,10.81);
    const l=m+q*w*.326;
    p.line([l,eaves-53,l,eaves],ink,5.6);
  }
  timber(p,m-4,top-11,m+side+5,top+side*.104-12,12);
  for(const z of glass) windowFrame(p,z);
  // Long iron gutter, with hooks at the ends of the beams.
  p.line([x-2,eaves+16,x+1,-27,end+4,-28,end+4,eaves+15],ink,6.88);
  p.line([x-3,eaves+17,x-.4,-29,end+3,-30,end+3,eaves+17],metal(p,x,end,rust.edge,basalt.side,rust.lit),1.54);
}

function loaf(p:Plate,x:number,y:number,w:number,angle:number):void {
  const c=p.c;
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  c.scale(w/41,w/41);
  p.fill(ellipse(0,0,20,9),p.wash(-9,8,'#fee08c','#b25521','#652011'),ink,1.38);
  for(let j=-1;j<2;j++) {
    const u=j*8;
    p.line([u-3,-7,u-.3,-3,u+3,2],'#70321e',2.64);
    p.line([u-4,-7,u,-2,u+1.5,0],'#ffdfa1',1.65);
  }
  c.restore();
}

function bakeryStall(p:Plate):void {
  const c=p.c;
  c.save();
  c.translate(bakery,0);
  gild(p,'M-147-198L-149-256Q-135-281-125-265Q-117-250-134-256 M-148-242L-217-242',3.86);
  links(p,-204,-243,-204,-210,1.1,5,2.9);
  links(p,-166,-243,-166,-210,1.1,5,2.9);
  const disc=ellipse(-185,-184,35);
  p.fill(disc,metal(p,-223,-149,'#431d1e','#91422a','#491c1c'),ink,4.45);
  p.line(ellipse(-185,-184,30),'#e3a458',2.12);
  loaf(p,-185,-183,47,-.36);
  p.line([-201,-169,-193,-164,-179,-163,-170,-169],honey,1.51);
  wear(p,disc,-222,-217,72,73,208);
  timber(p,-149,-121,-72,-119,8.6);
  for(let j=0;j<6;j++){
    const x=-148+j*14;
    p.fill([x,-124,x+14,-124,x+10,-103,x+5,-100,x-5,-102],
      j%2?'#ad261b':'#cf8849',ink,1.38);
    p.line([x,-122,x-4,-104,x+1,-102],'#ecaf65',1.12);
  }
  const bin=[-151,-64,-60,-64,-68,-12,-144,-12];
  p.fill(bin,metal(p,-151,-63,'#4c2223','#884420','#451816'),ink,2.61);
  for(let j=0;j<8;j++) loaf(p,p.rnd(-143,-80),p.rnd(-76,-62),p.rnd(19,33),p.rnd(-.74,.04));
  for(let i=0;i<8;i++) timber(p,-146+10*i,-65,-141+9*i,-14,6.86);
  timber(p,-153,-62,-58,-62,6.6);
  timber(p,-148,-21,-63,-21,5.47);
  c.restore();
}

function winchHouse(p:Plate):void {
  const frame=[-547,-27,-531,-436,-475,-577,-374,-606,-208,-425,-150,-165,-149,-12];
  p.fill(frame,p.wash(-556,0,basalt.wall,basalt.side,basalt.ink,basalt.side),ink,4.12);
  wear(p,frame,-545,-605,435,601,3147);
  for(const x of [-552,-456,-396,-174]){
    const top=x===-174?-354:x===-552?-468:-607;
    shaft(p,x,top,46,-top+361,slate);
    tower(p,x,top-129,23,top+131,basalt);
    pin(p,x-20,top-41,7,top+84,basalt);
    collar(p,x,top+21,56,rust,4.12);
  }
  for(let j=0;j<7;j++) {
    const x=-528+59*j;
    pane(p,x,-393,39,-49,basalt);
    p.line([x,-332,x,-115],slate.wall,3.12);
    for(let y=-321;y<-83;y+=35) p.line([x-11,y,x+12,y+1],rust.side,1.96);
  }
  for(const [x,y,a,b] of [
    [-537,-4,-175,-380],[-186,-16,-533,-482],[-480,-464,-200,-390],
    [-581,-448,-389,-626],[-428,-626,-147,-369],[-579,-216,-117,-216]
  ]) timber(p,x,y,a,b,26.1);
  for(const [x,y,r] of [[...axle,46],[...bearing,29],[...spool,18]]){
    p.fill(ellipse(x,y,r),rust.wall,ink,4.49);
    p.line(ellipse(x,y,r*.88),honey,1.53);
  }
  timber(p,-185,-379,-121,-215,13.2);
  timber(p,-168,-389,-168,-7,16.2);
  links(p,-501,-570,-173,-348,158,43,6);
  links(p,-586,-450,-531,-21,64,36,6);
  p.line([-121,-219,-85,-216,-74,-202],ink,14);
  p.line([-121,-220,-85,-217,-74,-203],rust.lit,7);
}

export function ground(x:number):number {
  const [a,b]=chasm;
  const f=unit((x-a)/(b-a));
  return 12*Math.sin(f*pi)**2;
}

function foundations(p:Plate):void {
  const [a,b]=chasm;
  cliff(p,[-1781,-12,-1594,-24,-1436,-29,-1274,-33,-953,-17,-818,-14,
    a,31],1170,basalt,-.22,1.28);
  cliff(p,[b-14,745,b,341,-422,170,-403,-14,-233,-17,-119,-11,-101,201,-83,428,-66,680],
    1190,slate,.02,1.18);
  viaduct(p,{a:-1540,b:a-8,y:21,end:14,bed:1000,spans:6,piers:.24,taper:-.28,stone:basalt});
  viaduct(p,{a:b,b:-102,y:13,end:6,bed:995,spans:3,piers:.21,taper:.16,stone:rust});
  for(const x of [a,b,-97]) {
    shaft(p,x,9,61,1014,basalt);
    collar(p,x,18,71,rust,2.41);
    collar(p,x,103,64,rust,2.8);
    shaft(p,x-24,11,13,866,rust);
  }
  // The broken stone vault is held by a timber footway. Rope and tread
  // follow the same shallow camber as the walking child's support foot.
  for(const [x,q] of [[a,1],[b,-1]]){
    p.fill([x,15,x+q*25,12,x+q*49,21,x+q*45,37,x+q*23,32,x+q*24,62,x,82],rust.wall,ink,3.6);
    for(let j=0;j<6;j++){
      const xx=x+q*p.rnd(13,40);
      p.line([xx,24,xx-5,28,xx-8,45],ink,2.3);
    }
  }
  links(p,a,15,b,15,86,34,4.34);
  links(p,a-11,50,b+12,67,134,31,5.8);
  for(let x=a;x<b;x+=19) timber(p,x,ground(x)+8,x+25,ground(x+25)+12,15);
  for(const x of [a,b]){
    timber(p,x,-74,x,32,17);
    collar(p,x,-72,21,rust,2);
    collar(p,x,-59,22,rust,1.41);
  }
  p.line('M-765-55Q-682-24-607-41Q-533-62-493-50',ink,4.74);
  p.line('M-765-56Q-682-25-607-42Q-533-63-493-51','#d98c52',1.72);
  for(let x=-1764;x<-78;x+=p.rnd(27,44)){
    const y=ground(x),q=ground(x+38);
    const board=[x-6,y-4,x+39,q-4,x+41,q+2,x+35,q+12,x-4,y+13];
    p.fill(board,p.rnd()<.39?'#732f20':'#854225',ink,2.3);
    p.line([x-2,y+.22,x+37,q+.2],honey,1.55);
    p.line([x-4,y+8,x+31,q+6],ink,.98);
    bead(p,x+4,y+5,1.66);
  }
  timber(p,-114,7,-55,6,11);
}

function stoop(p:Plate, facade:Facade):void {
  const {x,w}=facade;
  const a=x+w*.31,b=x+w*.69;
  timber(p,x,-13,x+w,-13,21);
  for(let i=0;i<3;i++){
    const y=-23+6*i;
    const rect=[a-3*i,y,b+3*i,y,b+4*i,y+6,a-4*i,y+6];
    p.fill(rect,p.wash(y,y+6,slate.lit,slate.side,slate.wall),ink,1.2);
    p.line([a-i*3,y+.34,b+i*3,y+.23],rust.edge,1.05);
    wear(p,rect,a-6,y,b-a+12,6,25);
  }
  for(const dx of [w*.12,w*.84]){
    const u=x+dx;
    const pot=[u-13,-28,u+12,-28,u+9,-3,u-10,-3];
    p.fill(pot,metal(p,u-14,u+14,ink,rust.wall,'#a25a39',wood,ink),ink,1.41);
    for(let i=0;i<34;i++){
      const b=p.rnd(-22,22), h=p.rnd(-38,-7);
      const g=p.rnd();
      p.line([u,-27,u+b*.61,h*.56-28,u+b,h-28],ink,1.35);
      p.fill(ellipse(u+b,h-27,p.rnd(1.4,3.12),p.rnd(2.74,7.11),b*.069),g<.4?'#725223':g<.81?'#af7929':'#d4a24a',ink,.64);
    }
    timber(p,u-13,-27,u+12,-27,4.26);
    p.line([u-11,-11,u+9,-11],ink,2.7);
    p.line([u-11,-13,u+9,-13],honey,.71);
  }
}

function town(c:Brush):void{
  c.save();
  c.lineJoin='round';
  const p=new Plate(c,714235);
  for(const b of shops)home(p,b);
  bakeryStall(p);
  winchHouse(p);
  foundations(p);
  for(const b of shops)stoop(p,b);
  c.restore();
}
export const quay=crop(town,[-1711,-777,1695,1743],1.05);

function neighbour(p:Plate,z:Casement,t:number,amount:number):void {
  const c=p.c as Brush;
  const small=z.type!=='porch';
  const d=small?.39:.91;
  const x=z.x+(small?-3:-16)+Math.sin(t*1.37)*1.27;
  const y=z.y+z.h-3;
  if(!small&&z.x<bakery+288){
    const mother=z.x===bakery;
    const role=mother?'mother':'girl';
    const rig=locate({role,t,x:mother?x-7:z.x+14,y,height:mother?131:92,face:mother?1:-1,
      carry:'both',glow:amount,raise:.37+.19*Math.cos(2.7*t),wind:.11,smile:.79,blink:blink(1.3*t),warmth:.97});
    drawBody(new Pen(c),rig);
    return;
  }
  c.save();c.translate(x,y);c.scale(d,d);
  const lifted=amount*.68+.27*Math.sin(t*4.14);
  const sway=Math.cos(t*2.3)*.8;
  p.fill([-21,0,-16,-63,-9,-84,3,-91,14,-76,18,-48,26,0],p.wash(-91,0,'#321824','#5a2a22','#2a1421'),ink,2.15);
  p.fill(ellipse(0,-92+sway,12.8,14),'#321a1c',ink,1.37);
  p.fill([-13,-98+sway,-10,-105+sway,-2,-110+sway,9,-106+sway,14,-92+sway,2,-100+sway,-12,-84+sway],
    '#c58247',ink,1.47);
  p.fill([4,-98+sway,12,-93+sway,12,-84+sway,6,-82+sway,1,-91+sway],honey);
  p.line([5,-93+sway,9,-93+sway],ink,1.38);
  const wrist=[25+lifted*13,-64-lifted*31];
  const arm=[2,-78,16,-62,...wrist];
  p.line(arm,ink,12.71);
  p.line(arm,wood,8.6);
  p.line([16,-65,...wrist],rust.edge,1.91);
  p.line([wrist[0],wrist[1],wrist[0]+3,wrist[1]-14],ink,4.61);
  flame(c,wrist[0]+3,wrist[1]-13,.37,t,.17,.94,false);
  p.line([-9,-61,-4,-35,7,-7],'#af5435',1.41);
  c.restore();
}

function litPane(p:Plate,z:Casement,t:number,heat:number):void{
  const {x,y,w,h,type}=z;
  const c=p.c as Brush;
  const hole=lancet(x,y,w,y+h,type==='porch'?w*.46:Math.min(h*.48,w*.61));
  c.save();
  c.clip(hole);
  p.fill(hole,p.wash(y,y+h,'#6e3020','#ff8a28','#ffe272','#a5461c'));
  p.fill(hole,radial(p,x,y+h*.63,w*.71,'#ffefa5','#ff953d81','#f9762000'));
  if(type==='porch'){
    neighbour(p,z,t,heat);
    const q=(1-heat)*w;
    if(q>.1){
      c.fillStyle=wood;c.fillRect(x-w*.5,y,q,h);
      p.line([x-w*.5+q,y,x-w*.5+q,y+h],ink,3.16);
    }
  } else {
    if(type==='sash'&& z.on%1>.5)neighbour(p,z,t+z.on,heat);
    const grid=new Path2D();
    for(let j=-3;j<4;j++){
      const x0=x+j*w*.4;
      cut(grid,x0-w*.5,y,x0+w*.52,y+h);
      cut(grid,x0+w*.5,y,x0-w*.52,y+h);
    }
    p.line(grid,'#623021a6',.91);
    p.line([x,y,x,y+h],ink,4.51);
    p.line([x-w*.5,y+h*.57,x+w*.5,y+h*.57],ink,3.8);
  }
  c.restore();
  bloom(c,x,y+h*.63,w*1.32,heat*.44);
}

export function quayFire(c:Brush,t:number):void{
  const p=new Plate(c,13287);
  for(const h of shops){
    for(const window of h.glass) {
      // The striped awning and bread stall stand in front of this window.
      if(h.x===-1464&&window.type==='fan'&&window.y===-136)continue;
      const light=ease(window.on,window.on+.67,t);
      if(light<=.001)continue;
      c.save();
      c.globalAlpha*=light;
      litPane(p,window,t,light);
      c.restore();
    }
    if(h.x>-1691)pennant(p,t*.63,h.x+4,h.eaves+49,-76,21,.88);
  }
  for(const x of [-818,-765,-493,-167,-87]){
    const on=5.82+(x+818)*.011;
    const heat=ease(on,on+.55,t);
    const y=x===-765||x===-493?-78:-54;
    p.line([x,y+7,x,0],ink,7.23);
    p.line([x+.3,y+9,x+.3,-4],copperGold,1.97);
    p.fill([x-9,y,x+9,y,x+4,y+8,x-3,y+8],rust.wall,ink,1.41);
    p.line([x-8,y+.1,x+8,y+.1],rust.edge,1.34);
    if(heat>0)flame(c,x,y,.52,t-x*.046,.7,heat,false);
  }
}

const copperGold='#c89141';
