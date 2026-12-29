import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {ink,Pen,tau,V} from '../hearth/brush';
import {cord,slab,spray,vault} from '../descent/stone';
import {bead,ellipse,fleur,gild,metal,pi} from '../airway/brass';
import {links} from '../airway/tower';
import {part} from '../airway/parts';
import {bloom} from '../fire';

export const floor=789;
export const drum:V=[951,173];
export const guide:V=[719,283];
const nickel='#e5a556';

function timber(p:Pen,a:V,b:V,width:number,bright=false) {
  const len=p.bone(a,b),h=width*.5;
  const bounds=p.chip([0,-h,len,-h,len,h,0,h],7,1.72);
  p.fill(bounds,p.wash(-h,h,'#1f101b',bright?'#955637':'#623027','#381a1e','#1b1118'),ink,3.77);
  for(let i=0;i<Math.floor(width*1.2);i++) {
    const x=p.rnd(2,len-2),y=p.rnd(-h+2,h-2);
    const d=Math.min(len-x,p.rnd(31,276));
    const k=p.rnd(-3,3);
    p.line(p.chip([x,y,x+d*.42,y+k,x+d,y+k*.42],11,1.91),
      p.rnd()<.29?'#ffcc6b6e':'#100812af',p.rnd(.47,2.51));
  }
  p.line([0,-h,len,-h],bright?'#fac173':'#bc6841',2.12);
  p.line([0,h-6,len,h-6],'#1e0d17',2.43);
  for(let d=33;d<len;d+=251) {
    p.fill([d-15,-h-2,d+12,-h-1,d+11,h+2,d-15,h+2],
      p.grad(d-14,-h,d+8,-h,'#251622','#684633','#361b23','#21121d'),ink,1.95);
    p.line([d-14,-h,d-14,h],'#e7a74c',1.63);
    p.line([d+10,-h,d+10,h],'#8e512d',1.45);
    bead(p,d,-h*.57,4.51);bead(p,d,h*.54,4);
  }
  p.hatch(0,-h,len,width,len*.26);
  p.end();
}

/** A lancet of painted glass is read through the rotating spokes. Pale
 * feathers repeat the outline of the brass bird on the escapement. */
function fanlight(p:Pen,x:number,y:number,r:number) {
  p.begin(x,y,r/143);
  const glass=['#bc532473','#ed82613d','#e399747e','#d52c2d5b','#8a243e83','#5a425b59'];
  p.oval(0,0,144,144,'#39112668',ink,8);
  for(let i=0;i<16;i++) {
    p.begin(0,0,1,i*tau/16);
    p.shape('M0-33C-20-60-26-94 0-138Q38-96 0-33Z',glass[i%6],ink,4.24);
    p.stroke('M1-38Q-20-83-1-134M-1-106L-4-64','#ffb869',1.23);
    p.shape('M2-59Q23-77 18-92Q48-91 2-59Z',glass[(i+3)%6],ink,2.71);
    p.stroke('M-14-102L16-103M-12-75L10-81','#39232d',1.82);
    p.fill([15,-110,16,-130,24,-122,21,-109],i%4?'#ffd28c90':'#af5836',ink,1.33);
    p.end();
  }
  for(const [d,s] of [[148,9],[140,4],[45,7],[29,5]]) {
    p.line(ellipse(0,0,d),ink,s+3.2);
    p.line(ellipse(0,0,d),'#975029',s-1.5);
    p.line(ellipse(1,2,d),'#ffb05f',1.05);
  }
  for(let n=0;n<8;n++) {
    p.begin(0,0,1,n*pi/4);
    fleur(p,0,-37,7);
    p.end();
  }
  p.oval(0,0,21,21,'#200b17',ink,3);
  p.end();
}

function arch(p:Pen,x:number,w:number) {
  p.begin(x,0,w/360);
  const r=741*360/w;
  vault(p,0,183,163,r,.28);
  for(let j=-1;j<2;j++) {
    const u=j*87;
    p.fill([u-4,340,u-3,r,u+4,r,u+5,337],'#2e1425',ink,2.31);
    p.line([u-1,341,u-2,r],'#be723f',1.51);
    if(j<1) {
      const a=new Path2D();
      a.moveTo(u,398);a.quadraticCurveTo(u,348,u+44,306);
      a.quadraticCurveTo(u+84,347,u+87,398);
      p.line(a,ink,10);p.line(a,'#773626',5);p.line(a,nickel,1.33);
      fleur(p,u+44,321,11);
    }
  }
  fanlight(p,0,176,131);
  for(let n=0;n<3;n++) {
    const a=n===0?-114:n===1?0:114;
    const b=n===1?121:44;
    p.fill([a-b*.38,412,a-b*.38,r,a+b*.38,r,a+b*.37,402],n===1?'#ec74361c':'#891e3922');
  }
  for(const y of [451,569,687]) {
    if(y+25>r)continue;
    p.line([-143,y,139,y],ink,6.4);
    p.line([-143,y-1.52,139,y-1.52],'#90502c',2);
    for(let j=-1;j<=1;j++)bead(p,j*87,y,5.31);
  }
  p.end();
}

function gallery(c:Brush) {
  const p=new Pen(c,79111);
  for(let j=-1;j<5;j++) arch(p,87+442*j,387);
  // A sliver of slate behind the balustrade and a view into the street.
  p.fill([-472,693,2021,688,2021,1267,-472,1267],p.wash(689,819,'#33191e','#1b101b'));
  for(let j=-4;j<=17;j++) {
    const x=j*118;
    slab(p,[x,693,x+119,693,x+119,729,x,729],.266,.97);
    slab(p,[x-9,682,x+117,682,x+115,699,x-15,699],.65,.77);
  }
  // The tiles fan away from the drum towards the camera.
  let y=728;
  for(let row=0;row<8;row++) {
    const z=1.009+.018*row;
    const next=y+26+row*13;
    let x=-579-p.rnd(0,197);
    while(x<2032) {
      const w=p.rnd(90,270)*(1+row*.19);
      const a=919+(x-919)*z,b=919+(x+w-919)*z;
      slab(p,[x,y,x+w,y,b,next,a,next],.29+.18*Math.sin(x*.0093+row*.14),.81+row*.17);
      x+=w;
    }
    y=next;
  }
  for(const x of [301,750,1191,1638]) {
    timber(p,[x-14,-102],[x-16,718],55);
    timber(p,[x-13,187],[x+286,-201],45);
    timber(p,[x-21,186],[x-317,-201],45);
    for(let k=0;k<3;k++)slab(p,[x-51-k*4,660+22*k,x+23+k*4,660+22*k,x+24+k*4,684+22*k,x-52-k*4,684+22*k],.39,.94);
  }
  for(const y of [-233,-162,-95,-24]) timber(p,[-411,y],[2027,y],74);
  for(const [x,a] of [[68,285],[1036,152],[1811,181]]) {
    links(p,x-73,-47,x+a,85,113,26,9);
    links(p,x-117,-44,x+a+36,46,79,32,6);
  }
  for(const [x,y,s] of [[54,-3,1.61],[148,41,.98],[229,14,.91],[306,143,.63],[1541,48,1.43],
    [1596,13,1.71],[1714,17,1.78],[1803,14,1.57],[631,-9,.63]])spray(p,x,y,s,.18,true);
  p.fill([-280,-67,1952,-67,1952,921,-280,925],p.wash(0,827,'#100c199e','#240d1b14','#29183114','#1c0d189a'));
  const mask=p.grad(-133,291,1842,536,'#190918b8','#41111c11','#0b081300','#280f1b82');
  p.fill([-490,-13,2059,-13,2056,881,-490,883],mask);
}

function gearRack(c:Brush) {
  const p=new Pen(c,42065);
  // Oak standards and a load-spreading A-frame behind the brass train.
  for(const side of [-1,1] as const) {
    p.begin(...drum,1,0,side);
    timber(p,[44,-443],[189,542],55,true);
    timber(p,[14,-42],[281,259],37);
    links(p,242,8,158,293,38,27,7);
    for(let i=0;i<3;i++){
      const y=494+22*i;
      slab(p,[130-i*11,y,248+i*11,y,253+i*11,y+26,124-i*11,y+26],.35,.78);
    }
    p.end();
  }
  timber(p,[577,155],[1381,159],61,true);
  timber(p,[932,184],[1337,464],43);
  timber(p,[1103,392],[1406,112],39);
  timber(p,[561,318],[1091,312],35);
  for(const x of [641,947,1298]) {
    p.line([x-7,27,x,421],ink,14);
    p.line([x-8,27,x-1,420],'#80412b',8);
    p.line([x-9,27,x-2,420],'#f5af59',1.28);
    for(let n=0;n<5;n++)bead(p,x,95+n*77,4.21);
  }
  for(const x of [555,1372]){
    p.oval(x,135,42,42,metal(p,x-45,x+41,'#301621','#b37040','#3f2120'),ink,3);
    p.oval(x,135,24,24,'#29101d',ink,3);
    for(let k=0;k<6;k++)bead(p,x+31*Math.cos(k*pi/3),135+31*Math.sin(k*pi/3),4);
  }
  cord(p,[649,-88],[676,293],11);
  p.line([684,201,684,259],ink,21);
  p.line([684,201,684,259],nickel,7);
}

export const hall=crop(gallery,[-239,-269,2164,1484],1.15);
export const backplate=crop(gearRack,[477,-218,978,1002],1.41);

/** A splayed light shaft behind the rope. The last motes are caught in
 * the warm updraught and reverse direction after the mechanism turns. */
export function rays(p:Pen,t:number,sun:number,wind:number) {
  const c=p.ctx;
  c.save();c.globalAlpha*=.49+sun*.47;
  for(let j=0;j<4;j++) {
    const x=1510-j*66;
    p.fill([x,157+j*31,x+54,124+j*31,x-466,964,x-621-33*j,1042],
      p.grad(x,240,x-431,853,'#ffbf5546','#ff882421','#d4500c00'));
  }
  bloom(c,1344,295,379,.41+sun*.38);
  for(let j=0;j<172;j++) {
    const s=(p.rnd()+t*p.rnd(.027,.081))%1;
    const d=p.rnd(1,3.21),v=p.rnd(-35,39);
    const x=(2270+p.rnd(0,2146)+wind*127+j%6*9+v*Math.sin(s*9))%2129-199;
    const y=898-s*811;
    const f=Math.sin(s*pi);
    p.line([x,y,x-v*.1*f,y-d*f],j%7?'#fda05598':'#ffe399',d*f*.8+.2);
  }
  c.restore();
}

/** The pinions share the pitch circle of the large wheel. Tooth counts
 * set the relative rotation and prevent slip in a very close shot. */
export function gears(p:Pen,f:ReelFrame,angle:number) {
  const c=p.ctx;
  const [x,y]=drum;
  part(c,f,'wheel',x,y,1.012,angle);
  part(c,f,'pinion',x+254,y+105,1.012,-angle*2+.062);
  part(c,f,'pawl',x+341,y-18,1.012,angle*3-.071);
  part(c,f,'pinion',x-254,y+105,1.012,-angle*2-.031);
  part(c,f,'pawl',x-341,y-18,1.012,angle*3+.04);
  for(const [u,v,r] of [[x,y,41],[x+254,y+105,24],[x-254,y+105,24],[x-341,y-18,16],[x+341,y-18,16]]) {
    p.oval(u,v,r,r,p.grad(u-r,v-r,u+r,v+r,'#29161b','#c8874c','#603725','#21101a'),ink,2.4);
    p.oval(u,v,r*.69,r*.69,'#321921',nickel,1.4);
    p.begin(u,v,1,angle);
    gild(p,[-r*.41,0,r*.41,0],3.69);
    bead(p,0,0,6.41);
    p.end();
  }
}

