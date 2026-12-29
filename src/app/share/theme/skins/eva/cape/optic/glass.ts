import {Brush,Kit,dark,kit,tau} from '../../tram/art';
import {bolt,brass,copper,enamel,glint,gold,iron,jade,midnight} from './cabinet';

const azure='#1b5270';
const glass='#89e8df';
const pearl='#e6f9dd';
const mint='#4cb9b9';

export const radius=217;
export const step=tau/5;
export const half=radius*Math.tan(step/2);
export const oblique=.091;
const arc=(r:number,d:number,b:number)=>{
  const q=new Path2D();
  q.arc(0,0,r,d,b);
  return q;
};

/** A convex annular step has a broad transmitting bevel and a second,
 * nearly vertical face. The narrow inner face catches the reflected floor
 * on the upper arc, the blue of the lantern roof on the lower arc. */
function prism(b:Kit,r:number,pitch:number,index:number):void{
  const {ctx:c,fill,line,wash,rand}=b;
  const rim=new Path2D();
  rim.arc(0,0,r,0,tau);
  rim.moveTo(r-pitch,0);
  rim.arc(0,0,r-pitch,0,-tau,true);
  const edge=wash(-r*.82,-r,r*.51,r,'#f7ffdc87','#7acbcd8f','#19527066',
    '#17477379','#40999953','#ffbd5c85','#fff4af94','#2f7e9d7a');
  fill(rim,edge,'#142a48a8',1.36);
  const dim=wash(0,-r,0,r,'#543143','#ff9443','#7acaad','#164369','#196c81');
  line(arc(r-.84,0,tau),dim,2.66);
  line(arc(r-2.11,0,tau),pearl,1.18);
  line(arc(r-pitch+2.26,0,tau),'#174264ac',2.48);
  line(arc(r-pitch+.46,0,tau),'#95f2cacc',.94);
  line(arc(r-pitch+1,3.42,4.48),glint,1.43);
  line(arc(r-pitch+1,.21,1.31),glass,1.18);
  line(arc(r-3.46,1.61,2.84),'#7d3245b1',1.53);
  line(arc(r-4.72,4.52,5.36),'#ffc8738d',2.28);
  const sheen=c.createRadialGradient(0,0,r-pitch,0,0,r);
  sheen.addColorStop(0,'#d1f4c700');
  sheen.addColorStop(.51,'#a8f4ee51');
  sheen.addColorStop(.644,'#fcffd986');
  sheen.addColorStop(.91,'#15708500');
  sheen.addColorStop(1,'#39387a79');
  fill(rim,sheen);
  for(let j=0;j<23;j++){
    const angle=rand()*tau,len=rand()*.34;
    const d=r-pitch*.66+rand()*pitch*.28;
    line(arc(d,angle,angle+len),j%4===0?'#fff6c48e':'#11233e44',.38+.93*rand());
  }
  for(const q of [.47,2.24,4.16,5.65]){
    const a=q+.07*Math.cos(index*.83+q);
    line(arc(r-pitch*.45,a,a+.14),q===2.24?gold:pearl,1.4+1.72*rand());
  }
}

/** The transmissive paint is laid over the moving, inverted outside view. */
export function bullseye(c:Brush):void{
  const b=kit(c,728039),{oval,line,fill,wash}=b;
  oval(0,0,150,150,wash(-150,-50,150,66,'#87caad4f','#199ab746','#17365e4f','#70d6c152'),
    midnight,3.19);
  for(let j=0;j<9;j++)prism(b,148-j*12.21,12.21,j);
  const glow=c.createRadialGradient(-11,-17,0,1,1,40);
  for(const [s,q] of [[0,'#fdf9cca9'],[.32,'#ffc95566'],[.65,'#ba592c67'],
    [.76,'#5ac6c0ac'],[.91,'#123361cc'],[1,'#afffde8c']] as const)glow.addColorStop(s,q);
  oval(0,0,38,38,glow,'#164670',2.16);
  line(arc(31,3.54,4.82),'#fff9c8',2.41);
  line(arc(36,.71,2.05),glass,1.67);
  // Rectangular reflections curve towards the polar edge.
  fill('M-125-27Q-104-93-52-115Q-81-76-87-51L-102-48Q-105-40-110-25Z','#e9ffed9a');
  fill('M91 32Q82 81 44 115Q92 97 112 39Z','#f9f9bc79');
  fill('M-47-103Q-29-120-11-121L-26-101Z','#f7ffdaa1');
  line('M-124-28Q-114-69-87-91M86 71Q74 96 52 109','#f5ffcfbb',2.71);
  line(arc(144,.43,1.14),gold,1.54);
}

export function deckLine(r:number,y:number):number[]{
  const xy:number[]=[];
  for(let j=0;j<=36;j++){
    const a=-Math.PI*.5+j*Math.PI/36;
    xy.push(r*Math.sin(a),y+oblique*r*Math.cos(a));
  }
  return xy;
}

function bridge(r:number,y:number,d:number,v:number):number[]{
  const xy=deckLine(r,y),back=deckLine(d,v);
  for(let j=back.length-2;j>=0;j-=2)xy.push(back[j],back[j+1]);
  return xy;
}

/** The upper and lower catadioptric elements narrow towards the cap.
 * Their reflecting surfaces reverse the order of the warm and cool bands. */
export function section(j:number):[number,number]{
  return [264-.43*j*j,140+14.2*j];
}

function barrel(b:Kit,sign:number):void{
  const {fill,line,wash,rand,mask,stipple}=b;
  for(let j=0;j<9;j++){
    const [a,u]=section(j),[d,v]=section(j+1);
    const y=u*sign,h=v*sign;
    const rim=bridge(a,y,d,h);
    const tint=sign<0
      ?wash(-a,y,d,h,iron,enamel,jade,azure,'#e58f52','#386974',midnight,mint,pearl,azure)
      :wash(-a,y,d,h,azure,jade,glass,iron,'#cc643d',midnight,azure,'#ffda79',mint,iron);
    fill(rim,tint,midnight,2.78);
    mask(rim,()=>{
      for(let i=0;i<34;i++){
        const x=rand()*2*a-a;
        const q=y+Math.sqrt(Math.max(0,a*a-x*x))*oblique;
        line([x,q,x-x*.042,q+sign*8],i%3===0?'#ffffc84e':'#18355773',1.2+rand()*13);
      }
      stipple(-a,Math.min(y,h),2*a,46,276,'#ffeca443',2.31,.37);
    });
    line(deckLine(a,y),midnight,2.41);
    line(deckLine(a-1,y+sign*2.31),sign>0?pearl:glass,1.84);
    line(deckLine(a-3,y+sign*4.92),'#144373',1.04);
    line(deckLine(a-3,y+sign*8.4),sign<0?'#ffcf83a9':'#90fec897',2.16);
    line(deckLine(d,h-sign*2.1),sign>0?'#f79638ca':'#2a4369e5',1.51);
  }
}

export function shell(c:Brush):void{
  const b=kit(c,84517),{fill,line,rect,oval,mask,wash,rounded}=b;
  const skin=bridge(267,-158,267,162);
  fill(skin,wash(-263,-42,263,73,'#06284dda','#24637ca1','#68cfb994','#9a773c75',
    '#ec973c94','#225579c8','#20314edf'),iron,3.4);
  mask(skin,()=>{
    for(let j=-3;j<=3;j++){
      const x=j*73;
      rect(x,-165,12,425,'#18487fcf',midnight,1.23);
      line([x+1,-145,x+1,172],'#ffc76d',1.46);
    }
    b.stipple(-267,-166,536,358,1982,'#cef8c858',1.71);
  });
  // Quartz housing and the two copper terminals can be seen through the
  // central pane before the bulb is excited.
  rounded(-29,-81,58,172,27,wash(-29,0,29,0,'#a2efe0be','#ffc9787f','#d9854db7','#2a5878bc'),
    iron,3.4);
  for(const d of [-1,1]){
    rect(-22,d*84-29,44,58,wash(-22,0,22,0,brass,glint,copper,midnight),dark,3.24);
    rect(-32,d*116-8,64,23,copper,iron,2.63);
    rect(-37,d*125-8,74,12,gold,iron,2.13);
    rect(-16,d*141-21,32,42,iron,dark,2.14);
  }
  line('M-11-62V-22L-4-12M14 63V22L6 15',midnight,3.38);
  oval(0,0,13,29,'#f2ac57',copper,2.33);
  barrel(b,-1);
  barrel(b,1);
  for(const d of [-1,1]){
    const r=deckLine(269,d*142);
    line(r,midnight,11.21);
    line(r,brass,6.72);
    line(deckLine(268,d*142-2.31),gold,1.14);
    line(deckLine(268,d*142+1.42),copper,1.67);
  }
}

export function facet(c:Brush):void{
  const b=kit(c,104721);
  const {rect,line,fill,oval,wash}=b;
  rect(-half,-141,2*half,282,wash(-half,0,half,0,
    '#163752df','#377792b9','#d2efbe70','#96dcd485','#125783ad'),midnight,3.16);
  const aperture=new Path2D();
  aperture.rect(-half,-141,2*half,282);
  aperture.moveTo(137,0);
  aperture.arc(0,0,137,0,-tau,true);
  fill(aperture,'#0c41688a');
  for(const dx of [-1,1])for(const dy of [-1,1]){
    c.save();c.scale(dx,dy);
    fill([65,140,half,140,half,41,150,63,137,101,116,123],wash(91,111,half,141,iron,enamel,midnight),
      dark,2.4);
    line([84,137,125,120,146,86,half-3,48],jade,1.46);
    line([97,137,129,123,147,96],brass,2.19);
    oval(138,122,9.28,9.28,iron,midnight,2.24);
    bolt(b,138,122,5.92,true);
    c.restore();
  }
}
