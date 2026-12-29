import {unit} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import {cut} from '../citadel/plate';
import {ink, Pen, pigment} from './brush';

const seeds = randomStream(6634);
const crumbs = Array.from({length:204},()=>({
  x:seeds(),y:seeds(),angle:seeds()*3.4,r:seeds()**1.8,
}));

const loaf = 'M-109 13C-109-30-72-57-38-60C-4-65 27-65 55-53Q98-39 108 5C116 37 68 53 11 52Q-72 55-95 39Q-110 29-109 13Z';
const torn = 'M0-67L5-55-4-53 3-44-5-39-3-33 4-34-1-25 3-19-3-17-4-11 4-5-1-1 5 7-3 10 2 18 0 26 5 34-3 38 2 46 0 58';
const dark='#57221b';

function score(p: Pen,x: number,y: number,s: number,angle: number,light: number): void {
  p.begin(x,y,s,angle);
  const white=pigment('#d69756','#fff0bf',light);
  // The cut opens to show a thin rim of crumb. Each barb was made with
  // the corner of the same blade. All three scores curve with the crust.
  p.shape('M-2 34Q-10 8-4-10L-2-34Q2-27 0-8Q-3 15 1 34Z',dark,'#a44b24',1.53);
  p.stroke('M-2 30Q-8 1-1-30',white,1.48);
  for(let i=0;i<4;i++) {
    for (const side of [-1,1] as const) {
      p.begin(-3-1.4*Math.sin(.9*i),20-11*i+(side>0?0:2),1-.064*i,0,side);
      p.shape('M0 3Q1-8 14-13Q13-1 0 3Z',dark,'#e38230',.97);
      p.shape('M1 1Q3-8 13-12Q11-5 1 1Z',white);
      p.stroke('M4 1L10-3M12-11L14-14','#ffe39d',1.07);
      p.end();
    }
  }
  p.shape('M-3-22Q-8-31 1-41Q8-30-3-22Z',dark,'#e78233',1);
  p.stroke('M-4-25Q-5-31 1-38',white,2);
  p.end();
}

function crust(p: Pen,light: number): void {
  const rim=pigment('#d2864b','#ffdf86',light);
  p.shape(loaf,p.wash(-63,54,rim,pigment('#9d5629','#ed8f31',light),'#aa4e20','#65261e','#341622'),ink,2.62);
  p.clip(loaf);
  p.pool(-17,-19,105,69,'#ffd8817d','#ffd9812b','#ffaf3200');
  p.shape('M-111-14Q-61-36-43-31L-60-27Q-91-18-106-4ZM45-30Q88-25 112 14Q107-24 79-40Z','#7621196e');
  p.stroke('M-104 24Q-63 42-20 37M38 35Q78 34 104 22M-55 40L-18 43M-91 27L-79 36M59 43L81 39','#5c1f1b',1.45);
  p.stroke('M-96 13Q-76 21-56 20M-80 2L-71 3M45 30Q83 26 97 13M82 25L92 20','#ea8037',1.32);
  const pits=new Path2D(),flour=new Path2D();
  for(const c of crumbs) {
    const x=218*c.x-109,y=120*c.y-64;
    cut(pits,x,y,x+1.5*c.r+.36,y+.72*Math.sin(c.angle));
    if(c.r<.6) cut(flour,x+1,y-1,x+1.66+c.angle,y-1.5);
    if(c.r>.78) {
      cut(pits,x-1,y-2,x+c.angle,y-1);
      cut(pits,x+4,y-3,x+3+c.angle,y-2);
    }
  }
  p.line(pits,'#5d1916b9',1.05);
  p.line(flour,'#fff3b598',.87);
  p.comb([-103,20],[-75,36],[8,-5],13,'#49191b9b');
  p.comb([79,29],[99,13],[4,4],11,'#461817a2');
  p.stroke('M-107 8C-99-37-62-54-32-56Q28-70 71-41M-84-24Q-60-47-34-47M73-38Q93-26 98-12',rim,2.8);
  score(p,-43,-9,.87,-.46,light);
  score(p,45,-9,.87,.46,light);
  score(p,0,-16,1,0,light);
  p.end();
}

function crumb(p: Pen,light:number): void {
  const face='M0-59Q21-36 24-7Q28 27 1 50L-3 39 4 34-1 27 3 21-4 10 4 1-3-8 2-18-2-27-3-36 3-43-4-55Z';
  p.shape(face,p.grad(-5,0,26,0,'#c87830',pigment('#efaf67','#fff1bc',light),'#ffce76'),dark,1.32);
  p.clip(face);
  for (let i=0;i<49;i++) {
    const c=crumbs[i], x=1+22*c.x,y=103*c.y-56;
    p.oval(x,y,.36+2.1*c.r,.76+2.68*c.r,'#8d461ea3','#fff1b4ae',.73,c.angle);
  }
  p.end();
  p.stroke('M1-56Q22-26 21-6Q25 25 2 46','#fff1b9',2.7);
}

/** Width before breaking is 218, origin at the centre. The halves separate
 * along a single cut, revealing the porous cross-section and torn strands. */
export function bread(p: Pen,x: number,y: number,s: number,angle=0,light=.84,
                      gap=0,half?: -1|1): void {
  p.begin(x,y,s,angle);
  if (gap<.01 && !half) crust(p,light);
  else for (const side of [-1,1] as const) {
    if (half && side!==half) continue;
    const split=unit(gap/40);
    p.begin(side*gap,4*split,1,.18*side*split);
    p.clip(torn+(side===-1?'H-120V-71Z':'H120V-71Z'));
    crust(p,light);
    p.end();
    p.begin(0,0,1,0,side===-1?1:-1);
    p.ctx.scale(split,1);
    crumb(p,light);
    p.end();
    p.end();
  }
  if (!half && gap>.8 && gap<46) {
    for(let i=0;i<9;i++) {
      const y=crumbs[i].x*62-35, tension=crumbs[i].y*38+7;
      if(gap>tension) continue;
      const d=gap*.72;
      p.line([-d,y,2,y+4*(1-gap/tension),d,y-3],'#ffdc8a',1.7*(1-.78*gap/tension));
    }
  }
  p.end();
}

/** Only a few changing ribbons of steam, drawn as tapering closed curls.
 * Every time sample is independent, including the instant a loaf is split. */
export function steam(p: Pen,x: number,y: number,s: number,t: number,amount: number,
                      warm=true): void {
  if(amount<=.003) return;
  p.begin(x,y,s);
  for(let i=0;i<5;i++) {
    const age=((t*(.49+.025*i)+i*.346)%1+1)%1;
    const phase=t*2.68+i*1.47;
    const px=19*(i-2)+Math.cos(phase)*5,py=-91*age;
    p.begin(px,py,.63+.48*age,.16*Math.sin(phase*.5),i%2?1:-1);
    p.ctx.globalAlpha *= amount*(1-age)*Math.sin(age*3.14);
    p.shape('M0 5C2-25-34-33-13-67Q11-105-8-132Q16-111-5-67Q-17-44-3-28Q6-12 0 5Z',
      p.wash(-126,0,'#fff5d000',warm?'#ffefcc8c':'#ddedf7aa','#fff7dd15'));
    p.stroke('M-7-22Q-32-53-10-70Q8-95 1-112',warm?'#ffe6b06a':'#d5e1ed79',1.15);
    p.end();
  }
  p.end();
}

export function basket(p: Pen,x: number,y: number,s: number,loaded: boolean): void {
  p.begin(x,y,s);
  const rim='#f2b963', wick='#9b4c27';
  p.stroke('M-105-6Q-120-163-33-159Q32-153 31-9',ink,21.4);
  p.stroke('M-105-6Q-120-163-33-159Q32-153 31-9',wick,15.8);
  for(let i=0;i<=38;i++) {
    const t=i/38,a=Math.PI*t;
    p.begin(-38-68*Math.cos(a),-8-150*Math.sin(a),1,a);
    p.stroke('M-8-3Q3-7 8 3',ink,2.7);
    p.stroke('M-6-5Q-2-7 7 0',rim,1.68);
    p.end();
  }
  p.oval(0,-6,140,31,p.wash(-32,23,'#71351f','#351915','#160c11'),ink,3.7);
  if(loaded) {
    bread(p,47,-60,.87,.07,.64);
    bread(p,-33,-29,.84,-.23,.81);
  }
  const bowl='M-143-9Q3 36 144-8L115 103Q0 125-112 104Z';
  p.shape(bowl,p.grad(-137,12,125,41,'#5a2c23','#a0542b','#582119','#26131b'),ink,3.42);
  p.clip(bowl);
  for(let i=0;i<13;i++) {
    const b=i*9;
    const row=new Path2D();
    row.moveTo(-144,b-7);
    row.quadraticCurveTo(9,b+32,144,b-6);
    p.line(row,ink,3.46);
    p.ctx.translate(0,2.75); p.line(row,rim,1.88); p.ctx.translate(0,-2.75);
    for(let j=-6;j<=6;j++) {
      const x=j*21+i%2*8;
      const y=b+9-17*Math.pow(x/139,2);
      p.line([x-7,y-2,x+6,y+4],ink,3.1);
      p.line([x-6,y-3,x+7,y+3],wick,1.68);
    }
  }
  p.hatch(-130,10,262,112,190,'#ffbd6f99');
  p.end();
  p.stroke('M-138-11Q0 34 140-11',ink,17);
  p.stroke('M-138-11Q0 34 140-11',wick,11.3);
  for(let i=-136;i<136;i+=9) {
    const y=12-21*(i/140)**2;
    p.line([i,y-6,i+6,y+5],ink,2.1);
    p.line([i+2,y-5,i+6,y+2],rim,1.96);
  }
  p.shape('M41-15Q75-31 114-19L142 15 142 80 155 110 126 97 114 103 91 96 75 100Q90 36 41-15Z',
    p.grad(56,21,152,6,'#a55c46','#ecbc84','#bb8159','#744131'),ink,2.38);
  p.stroke('M65-4Q93 34 94 97M105-12Q128 26 131 72M98-4Q103 4 105 12','#704032',1.66);
  p.stroke('M80 77Q89 66 111 76L145 83M79 82Q92 71 110 81L147 88','#8a2823',2.65);
  p.comb([100,8],[123,48],[8,-8],16,'#46222082');
  p.end();
}
