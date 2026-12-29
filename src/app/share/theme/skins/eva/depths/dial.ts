import {Brush,glow,tau} from '../tram/art';
import {circle,edge,Face,ink,project,XY} from './masonry';

const umber='#533933';
const hub=17;
const numerals=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
const radial=(a:number,length:number,offset=0):XY=>
  [length*Math.sin(a)+offset*Math.cos(a),-length*Math.cos(a)+offset*Math.sin(a)];

/** The dial has no typeface or glyph dependency. The two stems of each
 * slab serif are cut into the limestone at its own polar angle. */
function roman(b:Face,a:number,digit:string) {
  const size=(s:string)=>s==='I'?4.85:9.8;
  let dx=-Array.from(digit).reduce((s,v)=>s+size(v),0)*.5;
  for(const k of digit) {
    const w=size(k),x=dx+w*.5;
    const top=73,base=58;
    const pen=(v:number,u:number,width:number)=>{
      b.line([...radial(a,top,v),...radial(a,base,u)],'#132b31',width,hub);
    };
    if(k==='I')pen(x,x,2.25);
    if(k==='X'){pen(x-3.6,x+3,2.3);pen(x+3.4,x-3.5,1.16);}
    if(k==='V'){pen(x-3.6,x,2.28);pen(x+3.8,x,1.11);}
    for(const r of [top,base]){
      const f=k==='V'&&r===base?1.54:w*.48;
      b.line([...radial(a,r,x-f),...radial(a,r,x+f)],'#10252b',1.12,hub);
    }
    dx+=w;
  }
}

export function faceplate(b:Face) {
  const {rand}=b.b;
  // Carved sunbursts and a tarnished cast-iron bezel.
  b.disc(0,0,124,'#562832',ink,3);
  for(let j=0;j<52;j++) {
    const a=j*tau/52,d=(j+1)*tau/52;
    const r=j%13?124:129;
    b.tile([...radial(a,104),...radial(a,r),...radial(d,r),...radial(d,104)],
      j%3?'#784641':'#644143',ink,1.27,4);
    b.line([...radial(a,106),...radial(a+.007,r-2),...radial(d-.01,r-2)],'#ae846a',1.19,5);
  }
  for(const [r,hue] of [[111,ink],[108,'#776650'],[104,'#203646'],[99,'#585549'],
    [96,'#203b4d'],[91,'#89795f']] as const) {
    b.disc(0,0,r,hue,ink,1.57,9);
    b.line(circle(-1,-1,r-1,91,3.3,6.71),edge,1.12,10);
  }
  for(let j=0;j<64;j++){
    const a=j*tau/64;
    const [x,y]=radial(a,102);
    b.disc(x,y,j%4===0?2.61:1.19,'#b7b79d',ink,.86,11);
    b.line([...radial(a,90),...radial(a,96)],'#1c2f38',1.45,13);
  }
  b.disc(0,0,89,b.wash(-24,-93,41,91,'#879a85','#c3b993','#dfcf9f','#b7ae85','#9d9b80'),
    ink,1.83,hub);
  const mask=b.shape(circle(0,0,88),hub);
  b.b.mask(mask,()=>{
    for(let i=0;i<14;i++) {
      const x=rand()*166-83,y=rand()*190-95;
      b.tile([x,y,x+7,y+3,x+15,y-5,x+8,y+13,x+7,y+38,x-6,y+15],
        i%3?'#8f72422f':'#ffe2a747',undefined,1,hub);
    }
    for(let i=0;i<514;i++){
      const a=rand()*tau,r=rand()**.51*90;
      b.line([...radial(a,r),...radial(a+.013,r+rand()*4)],i%2?'#77624462':'#eee0bc68',.33+rand(),hub);
    }
    b.tile([-98,-89,56,-86,3,104,-81,107],'#e8ecc236',undefined,1,hub);
    b.tile([41,-100,72,-97,-15,113,-22,97],'#f1f7eb48',undefined,1,hub);
    b.line([-91,-21,-49,-25,-52,-43,-35,-60,-34,-85],umber,1.07,hub);
    b.line([-52,-43,-68,-46,-75,-58,-96,-60],umber,.74,hub);
  });
  for(const r of [5,12,45,48,54,76,81,86]) b.line(circle(0,0,r,77),'#38413d',.89,hub);
  for(let j=0;j<60;j++){
    const a=j*tau/60;
    b.line([...radial(a,76),...radial(a,j%5===0?85:81)],ink,j%5===0?1.82:.78,hub);
    b.line([...radial(a,46),...radial(a,j%5===0?53:49)],umber,.64,hub);
    if(j%5===0) {
      b.line([...radial(a,11),...radial(a,45)],'#5c4e3e55',.75,hub);
      roman(b,a,numerals[j/5]);
    }
  }
  for(const a of [1.37,4.51]) {
    const [x,y]=radial(a,32);
    b.disc(x,y,4,'#7d7659',ink,.59,hub);
    b.disc(x,y,1.47,'#f4ca85',ink,.58,hub);
  }
  b.line(circle(0,0,87,64,2.53,5.91),'#17374391',4.34,hub);
}

function needle(b:Face,angle:number,long:boolean) {
  const p=(d:number,w=0)=>radial(angle,d,w);
  const m=long?77:54,thick=long?2.68:4.1;
  const v=[...p(-17,-1.41),...p(-11,-3),...p(17,-1.7),...p(m*.61,-thick),
    ...p(m*.8,-1.32),...p(m*.87,-thick*.83),...p(m),...p(m*.87,thick*.83),...p(m*.8,1.32),
    ...p(m*.61,thick),...p(17,1.7),...p(-11,3),...p(-17,1.41)];
  b.tile(v,'#4a302b6b',undefined,1,hub);
  b.tile(v,ink,'#092230',.71,hub+3);
  b.line([...p(-14,-1),...p(14,-.93),...p(m*.61,-thick*.73),...p(m*.92,-.44)],'#5f8989',.82,hub+3);
  b.disc(...p(m*.61),thick*.54,'#bc9562',undefined,1,hub+3);
}

export function hands(c:Brush,minutes:number,seconds:number,brightness=0) {
  const b=new Face(c);
  const [x,y]=project(0,0,hub);
  if(brightness>.001) {
    glow(c,x,y,141,'#ffde80',brightness*.86);
    b.disc(0,0,84,'#ffe9a333',undefined,0,hub);
  }
  needle(b,minutes*tau/720,false);
  needle(b,minutes*tau/60,true);
  const a=seconds*tau/60;
  b.line([...radial(a,-23),...radial(a,82)],'#982724',1.46,hub+4);
  b.disc(...radial(a,-17),3.13,'#bf4235','#55292c',.61,hub+4);
  b.disc(0,0,6.2,'#174055',ink,1.21,hub+5);
  b.disc(0,0,3.8,'#c3aa75',umber,1.04,hub+5);
  b.line([-1.8,1,1.5,-.93],ink,1,hub+5);
}

export function stopped(c:Brush,t:number) {
  // The escape wheel keeps trying the same tooth, just shy of twelve.
  const step=t-Math.floor(t);
  hands(c,608.99,59.16+.51*Math.sin(8.3*step)*Math.exp(-step*3.7));
}

