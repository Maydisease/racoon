import {Brush,Kit,ReelFrame,fract,kit,mix,randomStream,tau,unit} from '../tram/art';
import {crop} from '../../../scenery/paint';

const scaleColors=[
  ['#ffe569','#f5a82c','#d16c18','#995022','#fff5a5','#fceb8e'],
  ['#fdab47','#eb6b32','#af362f','#753449','#ffeec9','#ffd088'],
  ['#aceddf','#75c8cc','#3475a1','#1d416d','#fffbd7','#cdf3ee'],
  ['#96cdde','#346cba','#193468','#122349','#ffec78','#f7c343'],
];
const navy='#11334b';
const w=230,h=133;

function tail(b:Kit,style:number) {
  const {fill,line,wash}=b;
  const [lit,body,_,shadow,spot,rim]=scaleColors[style];
  const fork=style>=2;
  const fin=fork?'M-47-4L-65-10-89-27Q-83-9-71 1L-86 25Q-72 23-62 12L-44 6Z':
    'M-44-3Q-57-5-75-19L-82-22-84-11-81-10Q-82-5-78 0Q-82 5-82 11L-79 13-80 23Q-68 21-57 10L-41 4Z';
  fill(fin,wash(-82,-21,-69,24,rim,style===3?lit:body,shadow),navy,1.56);
  for(let i=-3;i<=3;i++) line([-48,1,-68,4.23*i,-79,6.16*i],i%2?shadow:lit,.94);
  line('M-72-16L-82-21-81-15M-77 19L-66 13',spot,1.38);
}
function koi(b:Kit,style:number) {
  const {fill,line,oval,wash,rand}=b;
  const [lit,body,belly,shadow,spot,rim]=scaleColors[style];
  fill('M-52-7C-39-28-9-23 14-40Q22-38 28-19L-32-2Z',body,navy,1.84);
  fill('M-31 12Q-24 28-32 34Q-17 33-3 18L14 32Q24 29 26 12Z',belly,navy,1.17);
  for(let i=0;i<9;i++) line([-41+8*i,-9,-38+7*i,-16-i*2.44],i%3?shadow:lit,1.4);
  line('M-40-20Q-19-22 14-39L18-33M-24 31L-12 24',rim,1.54);
  const outline='M-53-3C-38-4-24-24 1-26Q28-31 48-10L61-4 59 0 63 2Q52 8 46 12Q28 30 4 25Q-19 22-35 11L-53 6Z';
  fill(outline,wash(12,-28,22,27,lit,body,belly,spot),navy,1.8);
  b.mask(outline,()=>{
    fill('M-48-7Q3 4 53-11L16-33-17-25Z',lit+'b8');
    fill('M-50 3Q16 28 40-2L54 15 11 28Z',spot+'aa');
    if(style===1||style===3){
      for(let j=0;j<3;j++) {
        const x=-36+j*30,k=style===1?5:7;
        fill([x,-32,x+k*1.45,-36,x+k+12,4,x+14,32,x+3,32,x+6,6],style===1?spot:shadow,navy,1.16);
      }
    } else {
      for(let j=0;j<3;j++)line([-47,0,-14,-7+j*5,4,-7+j*8,34,-9+j*9],rim+'af',1.37);
      for(let j=0;j<14;j++){
        const x=rand()*57-38,y=rand()*34-16;
        line([x,y,x+2.1,y+1.67,x+4.3,y],spot+'c9',1);
      }
    }
    fill('M23-18Q11 2 26 10Q23 14 15 16Q30 18 33 12L23 1Z',shadow+'b8');
    line('M21-17Q14-1 26 11L21 14',shadow,1.3);
    line('M24-14Q18-2 29 10',spot,1.54);
    line('M-33-13Q5-35 29-19L44-12',spot,2.3);
    line('M-40 9Q2 27 21 22',spot,1.31);
    oval(41,-6,6.11,6.61,spot,navy,1.39);
    oval(43,-6,3.91,4.74,navy);
    oval(44,-7,1.54,1.56,'#ffffff');
    line('M50 4L60 1',navy,1.24);
  });
  fill('M14 0Q3-1-11 8Q-3 13 7 12L17 4',body,shadow,1.58);
  line('M-8 8L14 2M-3 10L11 6',rim,1.34);
}

export const fins=crop(c=>{
  const b=kit(c,2170);
  for(let i=0;i<4;i++) {
    c.save();c.translate(w*.53,h*(i+.5));
    koi(b,i);
    c.restore();
  }
},[0,0,w,h*4],1.13);

export function fish(c:Brush,f:ReelFrame,layer:number,t:number,x:number,y:number,
                     length:number,angle:number,face:1|-1,style=0,pulse=1) {
  const pic=f.layers[layer],z=length/145;
  const phase=t*8.34*pulse+.47*Math.sin(3.16*t);
  const swing=.97*Math.sin(phase);
  c.save();c.translate(x,y);c.rotate(angle+.056*swing);c.scale(face*z,z);
  if(length>18) {
    c.save();c.translate(-49,0);c.rotate(.26*swing);c.scale(.89+.23*Math.sin(phase+.4),.91+.14*Math.sin(phase));
    c.translate(49,0);
    tail(kit(c),style);c.restore();
  } else {
    const b=kit(c);
    b.fill([-43,1,-84,-22,-79+swing*7,0,-86,27,-43,4],scaleColors[style][1]);
  }
  c.drawImage(pic,0,pic.height*.25*style,pic.width,pic.height*.25,-w*.53,-h*.5,w,h);
  c.restore();
}

const seed=randomStream(786849);
const school=Array.from({length:248},(_,i)=>({
  i,phase:tau*seed(),width:seed()+seed()-1,side:seed()+seed()-1,
  lag:seed(),z:seed()**2,v:.73+seed()*.61,dx:seed(),
}));
export interface Stream {
  n:number;size:number;
  from:[number,number];to:[number,number];
  bend?:number;width?:number;pace?:number;
  start?:number;
  style?:number;
  /** Repulsion is strongest a little before the hand reaches them. */
  avoid?:{x:number;y:number;radius:number};
  alpha?:number;
}
export function stream(c:Brush,f:ReelFrame,layer:number,t:number,o:Stream) {
  const {from,to,n,size,width=227,bend=0,pace=.067,start=0,style=0,avoid,alpha=1}=o;
  if(alpha<.01)return;
  const dx=to[0]-from[0],dy=to[1]-from[1],length=Math.hypot(dx,dy);
  const face=dx<0?-1:1;
  c.save();
  const incoming=c.globalAlpha;
  for(let j=0;j<n;j++) {
    const k=school[(j+start)%school.length];
    const tail=t*pace*(.79+.27*k.z);
    const u=fract(k.lag+tail),v=u*1.13-.06;
    const a=t*k.v+k.phase;
    const slip=Math.sin(a*1.74)*8+14*Math.cos(a*1.02);
    const q=bend*Math.sin(v*Math.PI)+width*(.42+.17*Math.sin(9*v+1.08*t))*k.width+slip;
    const z=size*(.31+.82*k.z);
    let x=mix(from[0],to[0],v)-dy*q/length;
    let y=mix(from[1],to[1],v)+dx*q/length;
    let angle=Math.atan2(dy,dx)+(bend*3.14*Math.cos(Math.PI*v)/length)+.111*Math.cos(a)+.027*k.side;
    if(avoid) {
      const d=Math.max(1,Math.hypot(x-avoid.x,y-avoid.y));
      const k=unit(1-d/avoid.radius);
      const s=Math.min(1.29,k*2.91);
      const e=(y-avoid.y)/d;
      y+=(e>=0?1:-1)*k*avoid.radius*.86;
      x+=k*(x-avoid.x)*.64;
      angle+=s*.52*(e<0?-1:1)*(x>avoid.x?-1:1);
    }
    if(x<-z||x>1586+z||y<-z||y>992+z)continue;
    c.globalAlpha=incoming*alpha*(.66+.34*k.z)*Math.min(1,u*24,(1-u)*21);
    fish(c,f,layer,t+k.i*.17,x,y,z,angle+(face===1?0:Math.PI),face,
      j%13===0?(style+1)%4:style,.82+.21*k.z);
  }
  c.restore();
}

