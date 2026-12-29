import {Brush,crop} from '../../../scenery/paint';
import {ink,Pen,tau,V} from '../hearth/brush';
import {slab,spray,vault,wall} from './stone';

export function stair(i: number) {
  const s=i/21;
  const width=115+145*s+48*s*s;
  const x=238+83*Math.sin(3.04*s-.35)+6*s;
  const y=384+334*s+301*s*s;
  return {x,y,width,tilt:s*.15-.02};
}

function limestone(c: Brush) {
  const p=new Pen(c,31529);
  // Recess in the cliff, facing the last remaining sunlight.
  p.shape('M-130-180H449L436-34L497 3L472 59L489 77L451 145L469 219L417 392L296 596L-156 942Z',
    p.grad(8,0,497,0,'#100b13','#2c161b','#4a2a24'),ink,4);
  for(const [x,y,w,h] of [[80,-100,115,760],[333,-115,103,548],[171,128,131,342]]) {
    wall(p,x,y,w,h,52,.16);
  }
  p.shape('M87 521V171Q98 45 231 53Q352 85 365 172V517Z',
    p.grad(96,11,354,429,'#100710','#150d16','#442124','#a45739'),ink,4);
  p.begin(227,198,.62);
  p.shape('M-163 318V-18A180 189 0 0 1 181-57V371Z',p.wash(-190,393,'#25141e','#552936','#b35938'));
  vault(p,25,13,122,346,.17);
  p.end();
  for(let j=0;j<9;j++) {
    const y=301+9*j;
    const x=159-j*6;
    slab(p,[x,y,326+j*5,y+3,330+j*5,y+16,x-5,y+14],.235+j*.023,.63);
  }
  vault(p,234,196,159,436,.39);
  p.pool(189,217,215,271,'#110a16c4','#18091857','#13081900');
  p.fill([-120,-160,46,-117,96,77,117,78,83,145,121,242,112,347,164,504,114,657,29,819,62,1089,-128,1093],ink);
  for(let j=0;j<22;j++) {
    const x=p.rnd(-99,124);
    let y=p.rnd(-280,27);
    const w=p.rnd(21,59);
    for(let n=0;n<9;n++) {
      const h=p.rnd(59,194),rise=p.rnd(-20,26);
      slab(p,[x-w*.8,y+26,x+w*.31,y,x+w*.52,y+h*.38,x+w*.34+rise,y+h,x-w,y+h*.93],
        .025+.37*(x+99)/213,.96);
      p.line(p.chip([x+w*.31,y,x+w*.51,y+h*.38,x+w*.31+rise,y+h],6,2.5),'#ffb37172',1.67);
      y+=h*.87;
    }
  }
  p.pool(10,451,125,720,'#0b0b15da','#16101c77','#20132600');
  for(let i=0;i<10;i++) {
    const {y,x,width:w}=stair(i);
    slab(p,[x-w-61,y-68,x-w+1,y-71,x-w-6,y+62,x-w-45,y+57],.25,.65);
  }
  for(let i=0;i<25;i++) {
    const {x,y,width:w,tilt}=stair(i), next=stair(i+1);
    const h=next.y-y;
    const a=x-w,b=x+w,v=tilt*w;
    const rim=y+h*.47;
    slab(p,[a+5,y-v-1,b-8,y+v-1,b,rim+v,a,rim-v],.45+.19*Math.sin(i*.23),.54+.032*i);
    slab(p,[a,rim-v,b,rim+v,next.x+next.width,next.y+next.width*next.tilt+1,next.x-next.width,next.y-next.width*next.tilt+1],
      .32+.079*Math.sin(i*.59),.52+.03*i);
    const dx=p.rnd(.4,1.7)*w;
    p.line(p.chip([a+dx,y-v+tilt*dx,a+dx-5,rim-v+tilt*dx,a+dx+4,y+h-v+tilt*dx],4,1.8),ink,.75+.04*i);
    p.line(p.chip([a,rim-v,b,rim+v],6,1.13),'#ffb574bb',.8+.069*i);
    for(let j=0;j<7;j++) {
      const u=p.rnd(a,b);
      p.line([u,y+(u-x)*tilt+h*.21,u+p.rnd(1,21),y+(u-x)*tilt+h*.18],'#fea25e89',.74);
    }
  }
  // Coping, in perspective. The near half turns sharply back towards
  // the viewer; this keeps the descending child off the horizon.
  for(let j=0;j<12;j++) {
    const i=j*2;
    const a=stair(i),b=stair(i+2);
    const x=a.x+a.width-13,y=a.y+a.tilt*a.width-57-i*3.1;
    const u=b.x+b.width-13,v=b.y+b.tilt*b.width-63-i*3.1;
    const size=24+i*3.1,s=.58+.041*i;
    const side:V=[size,-9-i*.73];
    const dy=87+i*3.8;
    slab(p,[x,y,u,v,u+1,v+dy,x-2,y+dy],.26,s);
    slab(p,[x+side[0],y+side[1],u+side[0]+6,v+side[1],u+side[0]+14,v+dy+91,x+side[0]+11,y+dy+97],.15,s);
    slab(p,[x,y,x+side[0],y+side[1],u+side[0]+6,v+side[1],u,v],.75,s);
    slab(p,[u,v,u+side[0]+6,v+side[1],u+side[0]+11,v+dy+21,u,v+dy],.31,s);
    if(j%3===2) spray(p,u+side[0]*.88,v+side[1],.28+i*.023,-.34);
  }
  p.fill([-112,-136,517,-135,368,2,272,84,128,107,-104,527],'#100c127f');
  for(let n=0;n<18;n++) spray(p,p.rnd(-26,352),p.rnd(-175,17),p.rnd(.56,1.41),p.rnd(-.02,.98),p.rnd()<.44);
  for(let n=0;n<9;n++) spray(p,p.rnd(-28,107),p.rnd(202,930),p.rnd(.47,.99),-.33);
  p.pool(44,149,195,367,'#1009128d','#170e154c','#1c131600');
}
export const precipice=crop(limestone,[-116,-146,879,1264],1.55);

export function flagstones(p: Pen,top: number) {
  const c=p.ctx;
  c.save();
  c.translate(0,top);
  p.fill([-780,0,2520,0,2520,633,-780,633],'#291720');
  let y=0;
  for(let n=0;n<6;n++) {
    const h=(n+1)*16;
    for(let x=-450;x<1990;) {
      const w=p.rnd(1.8,4.5)*(h+21);
      const a=x+w;
      slab(p,[x,y,a,y,a+(a-1010)*h*.0011,y+h+2,x+(x-1010)*h*.0011,y+h+2],.69-.086*n,1.03);
      x+=w;
    }
    y+=h;
  }
  c.restore();
}

/** The stain left by the iron ring and the loop of gut that traps the bird. */
function ledge(c: Brush) {
  const p=new Pen(c,910733);
  p.fill([-277,-300,157,-300,177,20,82,670,136,1100,-278,1150],ink);
  wall(p,-61,-200,171,1110,86,.12);
  vault(p,65,271,212,765,.29);
  for(let j=0;j<6;j++) spray(p,p.rnd(77,338),p.rnd(-169,-22),p.rnd(1.3,2.3),.21);
  for(let i=0;i<18;i++) {
    const x=-327+i*137;
    const y=672+4*Math.cos(i*2.2);
    slab(p,[x,y,x+136,y,x+152,y+131,x-11,y+138],.23,1.4);
    slab(p,[x-7,y,x+137,y-1,x+144,y+19,x-12,y+22],.72,1.67);
  }
  flagstones(p,761);
  p.pool(350,828,431,204,'#120d19ce','#1d0c1b96','#030e1500');
  for(let i=0;i<68;i++) {
    const a=p.rnd(50,1832),y=p.rnd(759,953),r=p.rnd(1.47,8.5);
    p.oval(a,y+2,r*1.6,r*.5,'#1f0c15ac');
    p.fill([a-r,y,a-2,y-.77*r,a+4,y-.74*r,a+r,y],p.wash(y-r,y,'#db9364','#5c2d27'),ink,.61);
  }
  p.pool(1316,818,192,49,'#230c18c8','#280d2000');
  {
    p.begin(1277,784,1,.27);
    p.oval(0,22,43,12,'#562a27',ink,4);
    p.oval(0,17,36,9,'#8f5134',ink,4);
    p.oval(0,13,29,6,'#31171c',ink,2);
    p.oval(0,7,17,8,'#8f512c',ink,3);
    p.end();
    p.begin(1277,787,1,.38);
    for(const [w,color] of [[14,ink],[9,'#784638'],[3,'#ca8957']] as const) {
      c.beginPath();c.ellipse(0,-14,17,24,0,0,tau);c.strokeStyle=color;c.lineWidth=w;c.stroke();
    }
    p.end();
  }
}
export const terrace=crop(ledge,[-221,-144,2050,1326],1.18);
