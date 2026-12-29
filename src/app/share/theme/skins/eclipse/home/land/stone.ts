import {cut,path,Plate} from '../../citadel/plate';
import {Ink,Shape,metal} from '../../airway/brass';

export const ink='#1b1018';
export const recess='#261924';
export const shale='#403039';
export const umber='#764337';
export const sienna='#ad6642';
export const sunlit='#ffbf77';
export const wheat='#ffe8ab';

const tones=[
  ['#2c202b','#35232b','#291d2a','#49303a','#30202e','#382631'],
  ['#5c3832','#694036','#623736','#4d3132','#512f2a','#493033'],
  ['#87533d','#985639','#955537','#b66942','#7e4332','#834b3d'],
  ['#e09560','#d0834d','#cf8050','#bb7149','#eb9f66','#e19359'],
  ['#ffbd72','#ffb971','#ffce84','#f9af68','#ffc67b','#ffbd79'],
];

export function hue(p:Plate,t:number):string{
  return tones[Math.min(4,Math.max(0,t|0))][Math.floor(p.rnd(0,6))];
}

/** Three scales of damage. A fault begins at an actual joint, loses width
 * at a fork and stops in the middle of a block. It never crosses a bevel. */
export function fissure(p:Plate,x:number,y:number,dx:number,dy:number,w:number):void{
  const n=Math.max(3,Math.ceil(Math.hypot(dx,dy)*.41));
  const scar=new Path2D(),bright=new Path2D();
  let a=x,b=y;
  scar.moveTo(x,y);
  for(let j=1;j<=n;j++){
    const f=j/n,u=x+f*dx+p.rnd(-1.48,1.48)*w,v=y+f*dy+p.rnd(-.49,.49)*w;
    scar.lineTo(u,v);
    if(p.rnd()<.63)cut(bright,a+w*.64,b+.22,u+w*.64,v-.21);
    if(j===Math.ceil(n*.53)&&n>7){
      scar.lineTo(u+3.6*w,v+.67*w);
      scar.lineTo(u+6.8*w,v+5.6*w);
      scar.lineTo(u+3.8*w,v+2.7*w);
      scar.lineTo(u,v);
    }
    a=u;b=v;
  }
  p.line(bright,'#ffc68c9b',w*.67);
  p.line(scar,'#170d17dc',w*.92);
}

/** Local stone grain, with steep picks through the rock and much shorter
 * scores along the bedding. Offsets are in the block's own coordinates. */
export function weather(p:Plate,q:Shape,x:number,y:number,w:number,h:number,density=1):void{
  const c=p.c;
  c.save();
  c.clip(path(q));
  const pits=new Path2D(),facet=new Path2D(),glint=new Path2D(),scratch=new Path2D();
  const grit=new Path2D(),patch=new Path2D(),light=new Path2D();
  const n=Math.min(2220,Math.ceil(w*h*.096*density));
  for(let i=0;i<n;i++){
    const a=p.rnd(x,x+w),b=p.rnd(y,y+h);
    const d=p.rnd(.21,1.35),f=p.rnd(-.69,.57);
    const length=p.rnd(.53,3.05);
    const chip=i%5?grit:facet;
    chip.moveTo(a,b);
    chip.lineTo(a-.54*d,b+.56*d);
    chip.lineTo(a+.67*d,b+length*d);
    chip.lineTo(a+d,b+length*d*.47);
    if(i%3===0){
      cut(glint,a-d*.46,b+d*.71,a+.56*d,b+length*d+.33);
      cut(pits,a-d*.73,b+d*.51,a+d,b-.09*d);
    }else if(i%3===1){
      cut(pits,a,b,a+d*.46,b+d*.34);
      cut(glint,a+.19,b+.72,a+d*.54,b+d*.37+.84);
    }else if(i%9===2){
      const q=i%4===0?light:patch;
      const size=d*p.rnd(1.25,6.4);
      q.moveTo(a,b-size*.77);
      for(let j=0;j<9;j++){
        const angle=j*.713;
        q.lineTo(a+size*Math.sin(angle)*p.rnd(.33,1.12),b-size*Math.cos(angle)*p.rnd(.22,1.37));
      }
    }
    if(i%5===0)for(let j=0;j<4;j++){
      const u=a+j*.81,v=b+p.rnd(-1.2,1.2),k=length*p.rnd(.69,2.18);
      cut(scratch,u,v,u+k*f,v+k);
    }
  }
  p.fill(patch,'#150c1344');
  p.fill(light,'#ffb07129');
  p.fill(grit,'#210e1645');
  p.fill(facet,'#1a0d1981');
  p.line(scratch,'#150d175c',.54);
  p.line(pits,'#130c14b6',.61);
  p.line(glint,'#ffd5838e',.36);
  if(w>14&&h>9&&p.rnd()<.59){
    fissure(p,x+p.rnd(.19,.71)*w,y,p.rnd(-.24,.23)*w,p.rnd(.35,1.29)*h,p.rnd(.38,1.17));
  }
  c.restore();
}

export function cutStone(p:Plate,xy:number[],fill:Ink,scale=1,density=1,stroke=ink):void{
  const rough=p.chip(xy,3.42*scale,.69*scale);
  let x=xy[0],y=xy[1],u=x,v=y;
  for(let i=2;i<xy.length;i+=2){
    x=Math.min(x,xy[i]);u=Math.max(u,xy[i]);
    y=Math.min(y,xy[i+1]);v=Math.max(v,xy[i+1]);
  }
  p.fill(rough,fill,stroke,1.19*scale);
  if(density>.001)weather(p,rough,x-1,y-1,u-x+2,v-y+2,density);
}

export function block(p:Plate,x:number,y:number,w:number,h:number,level:number,scale=1,density=1):void{
  const edge=Math.min(3.9*scale,w*.12,h*.22),q=()=>p.rnd(.11,1.14)*edge;
  const a=x+w,b=y+h,d=h*.069;
  const face=[x,y+q(),x+q(),y,a-q(),y-.12*scale,a,y+q(),a-.18*scale,b-q(),
    a-q(),b,x+q(),b,x,b-q(),x,y+edge];
  const v=hue(p,level),base=hue(p,level-1);
  cutStone(p,face,p.wash(y,b,v,v,base),scale,density);
  p.fill([x+edge,y,x+w*.74,y,a-1,y+q()*.57,x+w*.36,y+d,x+q(),y+d*1.56],
    level>1?'#ffcf838b':'#ec905b6b');
  p.fill([x+.31,y+q(),x+edge,y+1,x+edge*.54,b-q(),x+.26,b-edge],
    level>1?'#ffb87389':'#d37c5283');
  p.line(p.chip([x+.26,b-q(),x+.56,y+q(),x+edge,y+.34,x+w*p.rnd(.47,.97),y+.08],2.42*scale,.33*scale),
    level>1?sunlit:sienna,.73*scale);
  p.line(p.chip([x+q(),b-.78,a-edge,b-.41,a-.36,b-edge,a-.18,y+q()],4.1*scale,.72*scale),ink,1.23*scale);
  if(w>20&&p.rnd()>.32){
    const u=p.rnd(x+w*.14,x+w*.88);
    p.fill([u-edge,y,u+.55*edge,y+q(),u+edge,y-.62,u+q(),y+d*1.7],ink);
    p.line([u-edge,y+.37,u+.28*edge,y+d*2.15,u+edge,y+.34],sunlit,.44*scale);
  }
}

/** The mouldings project beyond the drum. Layers narrow towards the
 * lower ovolo, leaving a hard, warm shelf and a deep contact shadow. */
export function ring(p:Plate,x:number,y:number,w:number,h:number,level=1):void{
  const a=x-w*.5,b=x+w*.5;
  p.fill([a,y,b,y,b,y+h*.36,b-w*.057,y+h*.48,b-w*.093,y+h,
    a+w*.104,y+h,a+w*.057,y+h*.55,a,y+h*.37],
    metal(p,a,b,hue(p,level+1),hue(p,level),hue(p,level-1),recess,ink),ink,1.17);
  p.line([a+.4,y+h*.31,b-.74,y+h*.31],ink,h*.11);
  p.line([a+.31,y+h*.13,a+w*.54,y+h*.13],level>1?sunlit:sienna,.87);
  p.line([a+w*.072,y+h*.48,a+w*.46,y+h*.48],level>1?wheat:sienna,.53);
  p.line([a+w*.115,y+h*.84,b-w*.096,y+h*.84],ink,1.1);
  p.line([a+w*.061,y+h*.42,a+w*.081,y+h*.48,a+w*.119,y+h*.88],sunlit,.72);
  for(let u=a+w*.064;u<b-w*.08;u+=Math.max(3,h*.41)){
    const d=p.rnd(.61,1.22);
    p.line([u,y+h*.44,u+d*.51,y+h*.85],ink,1.22);
    p.line([u-.73,y+h*.46,u+d*.43-.31,y+h*.76],sienna,.51);
  }
}

export function drum(p:Plate,x:number,y:number,w:number,h:number,level:number):void{
  const a=x-w*.5,b=x+w*.5;
  const shape=[a,y,b,y,b+.31,y+h,a-.08,y+h,a,y];
  cutStone(p,shape,metal(p,a,b,hue(p,level+1),hue(p,level),hue(p,level-1),recess,ink),.94,.58);
  p.line(p.chip([a+.34,y+.61,a+.33,y+h*.97],3.87,.31),level>=2?sunlit:sienna,.92);
  p.line([x+w*.31,y+.31,x+w*.32,y+h],ink,1.62);
  if(w>16){
    p.line([x-w*.25,y+.31,x-w*.24,y+h],ink,.81);
    p.line([x-w*.19,y+.31,x-w*.18,y+h],sienna,.69);
    p.line([x+w*.05,y+.31,x+w*.07,y+h],ink,1.48);
    p.line([x+w*.1,y+.31,x+w*.11,y+h],umber,.88);
  }
  p.line([a+.8,y+.91,b-.74,y+.68],ink,1.18);
  p.line([a+.84,y+1.38,x+w*.18,y+1.42],level>=2?sunlit:sienna,.78);
}
