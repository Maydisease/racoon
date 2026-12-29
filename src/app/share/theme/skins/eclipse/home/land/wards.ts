import {cut,Plate} from '../../citadel/plate';
import {collar,lancet,pane,pin,score,Stone,tower} from '../../citadel/masonry';
import {church} from '../../airway/district';
import {buttress,shaft} from '../../airway/basalt';
import {ellipse,metal,pi,tau} from '../../airway/brass';

export const far:Stone={ink:'#43283f',side:'#623a52',wall:'#7c4854',lit:'#c77b5f',edge:'#ffbd74'};
export const middle:Stone={ink:'#312338',side:'#44293b',wall:'#724044',lit:'#b05e42',edge:'#ffce7b'};
export const front:Stone={ink:'#1b1425',side:'#311f34',wall:'#57303b',lit:'#8c4d3c',edge:'#f2a358'};
const sandstone:Stone={ink:'#2c1724',side:'#5e3135',wall:'#8c4635',lit:'#df8a46',edge:'#ffe28c'};

function cornice(p:Plate,a:number,b:number,y:number,size:number,s:Stone):void {
  p.fill([a,y,b,y,b+.45,y+size,a-.22,y+size],s.side,s.ink,.8);
  p.line([a,y,a+(b-a)*.68,y-.29,b,y],s.lit,1.28);
  p.line([a,y-.41,a+(b-a)*.55,y-.74],s.edge,.74);
  const teeth=new Path2D();
  for(let x=a+size*.31;x<b;x+=size*.83)cut(teeth,x,y+size*.57,x,y+size*1.4);
  p.line(teeth,s.ink,Math.min(1.24,size*.42));
}

/** Maisonettes are set into the supporting wall, each with a different
 * footprint and roof pitch. Windows are punched in continuous floor rows. */
function ward(p:Plate,a:number,y:number,w:number,h:number,s:Stone):void{
  const left=a,right=a+w,m=a+w*.54,roof=y-h;
  const pointed=p.rnd()>.39;
  const peak=roof-w*p.rnd(pointed?.64:.19,pointed?1.41:.54);
  p.fill([left,roof,m,peak,right,roof,right,y+1,left,y+2],s.side,s.ink,.91);
  p.fill([left,roof,m,peak,m,y,left,y+1],s.wall);
  p.fill([left-1,roof,m-.48,peak-.67,right+1,roof,m,peak+w*.21],s.ink);
  p.line([left-.34,roof,m,peak,right+.2,roof],s.lit,1.11);
  p.line([left+.35,y,left+.35,roof,m,peak-.34],s.edge,.71);
  p.line([m,peak+w*.19,m,y],s.lit,.66);
  if(w>9){
    const pot=m+w*.24;
    p.line([pot,roof,pot,peak-1.54],s.ink,1.43);
    p.line([pot-.57,roof-w*.06,pot-.57,peak+.41],s.lit,.57);
    p.fill(ellipse(m-.38,roof-.1*w,.08*w),s.ink,s.lit,.67);
    if(pointed)pin(p,left-.49,roof-w*.73,w*.13,y+3,s);
  }
  const slots=Math.max(2,Math.round(w*.29));
  const rows=Math.max(1,Math.floor(h/5.31));
  const width=w/(slots+.42),height=h/(rows+.24);
  const holes=new Path2D(),fires=new Path2D(),sun=new Path2D();
  for(let j=0;j<rows;j++){
    const top=roof+height*(j+.31);
    for(let i=0;i<slots;i++){
      const x=a+(i+.61)*width;
      if(p.rnd()<.24)continue;
      const edge=width*.51;
      const u=height*p.rnd(.34,.67);
      holes.rect(x-edge*.55,top-.26,1.19*edge,u+.49);
      if(p.rnd()<.34)fires.rect(x-edge*.47,top,edge*.84,u*.84);
      if(x<m)cut(sun,x-edge*.45,top,x-edge*.45,top+u);
    }
    if(j%3===0)cut(sun,a+1,top-.75,m,top-.59);
  }
  p.fill(holes,s.ink);
  p.fill(fires,'#ffc367');
  p.line(sun,s.edge+'cf',.68);
  cornice(p,a,right,y,w*.18,s);
}

export function roofs(p:Plate,a:number,y:number,b:number,h:number,size:number,s:Stone):void{
  for(let x=a;x<b;){
    const w=p.rnd(.53,1.52)*size;
    const yy=y+(h-y)*(x-a)/(b-a);
    const height=size*(p.rnd(.72,2.66)+.62*Math.sin(x*.098));
    ward(p,x,yy,w,Math.max(5.4,height),s);
    x+=w*p.rnd(.77,1.01);
  }
}

/** Sloped retaining wall. Long vertical cells hold up the terraces, with
 * the parapet sheared to the road and the ribs perpendicular to the ground. */
export function curtain(p:Plate,x:number,y:number,x2:number,y2:number,h:number,d:number,s:Stone):void{
  const c=p.c;
  c.save();
  c.transform(1,(y2-y)/(x2-x),0,1,x,y);
  const w=x2-x;
  const n=Math.max(1,Math.round(w/d));
  const span=w/n;
  p.fill([0,0,w,0,w,h+span,0,h],p.wash(0,h,s.wall,s.side,s.ink),s.ink,1.1);
  for(let i=0;i<n;i++){
    const u=span*(i+.5);
    const a=u-span*.45,b=u+span*.45;
    const base=h+i/n*span;
    const arch=lancet(u,span*.26,span*.71,base,span*1.08);
    p.fill(arch,p.wash(span*.26,base,s.ink,s.side,s.ink),s.lit,.88);
    p.line(lancet(u,span*.38,span*.57,base,span),s.wall,1.14);
    p.line(lancet(u,span*.49,span*.51,base,span*.94),s.ink,1.21);
    if(span>9){
      pane(p,u,span*.73,span*.19,base*.84,s);
      p.line([u-.96,span*.98,u-.96,base*.65],p.rnd()>.54?s.edge:s.lit,.82);
      p.fill(ellipse(u,span*.186,span*.039),s.edge);
    }
    shaft(p,a-.31,span*.61,span*.19,base-.28*span,s);
    p.line([b,span*.81,b,base],s.wall,.72);
    if(i%4===0)pin(p,u,p.rnd(-1.82,-.33)*span,span*.11,span*.31,s);
  }
  cornice(p,-1,w+1,0,.16*span,s);
  cornice(p,-2,w+2,h*.78,.16*span,s);
  score(p,0,h*.4,w,h*.57,s);
  c.restore();
}

function rose(p:Plate,x:number,y:number,r:number,s:Stone):void{
  const c=p.c;
  c.save();
  c.translate(x,y);
  p.fill(ellipse(0,0,r*1.23),s.ink,s.edge,.91);
  p.line(ellipse(0,0,r*1.11),s.lit,1.28);
  for(let i=0;i<12;i++){
    c.rotate(tau/12);
    const d=r*.17;
    const shape=[-d,-r*.62,-d*.8,-r*.82,0,-r*.96,d*.8,-r*.82,d,-r*.62,0,-r*.32];
    p.fill(shape,i%3===1?'#ff9b4c':'#ffcf70',s.wall,.59);
    p.fill(ellipse(0,-r*.68,r*.071),'#ffe9a5');
    p.line([0,-r*.47,0,-r*.92],s.ink,.43);
  }
  p.fill(ellipse(0,0,r*.24),'#ffe4a1',s.lit,.67);
  c.restore();
}

/** The twin towers, pointed gable, rose and tall copper roof face the
 * broken landing. The rear elevation, in shadow, extends down the ridge. */
export function basilica(p:Plate,x:number,y:number,z:number,s:Stone):void{
  const c=p.c;
  c.save();
  c.translate(x,y);
  c.scale(z,z);
  p.fill([14,-122,104,-89,121,-53,121,13,21,8],s.side,s.ink,1.49);
  p.fill([2,-131,17,-136,106,-92,122,-51,23,-80],s.ink,s.ink,1.12);
  for(let i=0;i<10;i++){
    const a=14+i*9.35,v=-135+i*4.41;
    p.line([a,v,a+15,v+42],s.wall,.94);
    p.line([a,v,a+3.1,v+8.3],s.edge,.73);
    if(i%3===0)pin(p,a+9,v+28,2.7,v+49,s);
    const u=22+i*9.26,w=-78+i*2.91;
    pane(p,u,w,6.13,4,s);
    pane(p,u,w+19,3.84,1,s);
    if(i%2===0)p.line([u-1,w+26,u-1,-8],s.edge,.88);
    if(i%2===1)buttress(p,u+4,w+16,-w+1,5.37,s);
  }
  tower(p,79,-194,15,-53,s);
  tower(p,99,-136,7,-29,s);
  p.fill([-38,-3,-38,-81,-3,-143,37,-88,37,3],s.side,s.ink,1.16);
  p.fill([-36,1,-36,-84,-3,-137,11,-113,-2,0],s.wall);
  p.line([-41,-78,-3,-143,40,-83],s.ink,4.4);
  p.line([-41,-79,-3,-144,34,-91],s.lit,1.7);
  p.line([-40,-81,-3,-145],s.edge,.91);
  p.line([-31,-84,-3,-133,28,-86],s.ink,2.21);
  pin(p,-3,-162,4.1,-117,s);
  pane(p,-3,-123,4.4,-101,s);
  rose(p,-3,-79,16.8,s);
  cornice(p,-28,29,-54,3.5,s);
  for(let i=-3;i<=3;i++){
    const u=-3+i*6.39,top=-48.6+Math.abs(i)*2.23;
    pane(p,u,top,5.19,1,s);
    p.line([u-1,top+4,u-1,-2],i<1?s.edge:s.lit,1.04);
  }
  for(const d of [-1,1]){
    const a=33*d;
    tower(p,a,-211+d*21,17.5,8,d<0?sandstone:s);
    pin(p,a+d*8,-134,4.4,3,s);
    pin(p,a-d*7,-130,3.1,3,s);
    collar(p,a,-105,18.9,s,2.8);
    collar(p,a,-71,19.3,s,2.5);
    for(const v of [-107,-65,-29])p.line([a-3,v,a-3,v+20],s.edge,1.21);
    buttress(p,a+d*11,-84,94,6,s);
  }
  p.line([-46,1,109,8],s.ink,6);
  p.line([-45,-1,104,6],s.lit,1.43);
  c.restore();
}

/** An octagonal lookout capped by a wind-worn copper dome. */
export function watch(p:Plate,x:number,y:number,w:number,h:number,s:Stone):void{
  const a=x-w*.5,b=x+w*.5,t=y-h,r=t+w*.54;
  p.fill([a,r,b,r,b,y,a,y],metal(p,a,b,s.lit,s.wall,s.side,s.ink),s.ink,.96);
  const crown=new Path2D();
  crown.moveTo(a,r);
  crown.bezierCurveTo(a,r-w*.37,x-.16*w,t,x,t-w*.11);
  crown.bezierCurveTo(x+.21*w,t+.07*w,b,r-w*.38,b,r);
  crown.closePath();
  p.fill(crown,s.side,s.ink,.91);
  p.line([a+.31,r,a+w*.08,t+.26*w,x,t-w*.11],s.edge,.95);
  for(let j=0;j<5;j++){
    const q=(j+.52)*pi/5;
    const u=x-w*.5*Math.cos(q);
    p.line([u,r,x+(u-x)*.67,r-.31*w,x,t],j<3?s.lit:s.ink,.94);
    pane(p,u,r+w*.29,w*.14,r+1.64*w,s);
    p.line([u-.41,r+.43*w,u-.41,r+w*1.37],s.edge,.97);
    if(h>3.53*w)pane(p,u,r+2.24*w,w*.12,y,s);
  }
  pin(p,x,t-w*.86,w*.133,t+w*.16,s);
  collar(p,x,r,w*1.16,s,1.6);
  collar(p,x,r+w*1.74,w*1.17,s,1.3);
  collar(p,x,y,w*1.04,s,.8);
}

export function chapel(p:Plate,x:number,y:number,w:number,h:number,s:Stone):void{
  church(p,x,y,w,h,s);
  rose(p,x,y-.699*h,.184*w,s);
}

/** A low market hall. Two aisles under a pitched roof replace the high
 * apse on the windward terraces. A domed stair winds up one corner. */
export function hall(p:Plate,x:number,y:number,w:number,h:number,s:Stone):void{
  const left=x-w*.5,right=x+w*.5,top=y-h;
  const ridge=top+w*.34;
  const a=x-w*.26;
  p.fill([left-1,ridge,a,top,right-w*.06,top+2,right+2,ridge+1],s.side,s.ink,1.08);
  p.fill([left,ridge,a,top,x+.12*w,ridge],s.wall,s.ink,.8);
  p.line([left,ridge,a,top,right-w*.06,top+2],s.edge,1.21);
  p.line([left,top+.33*w,a,top+.06*w,x+.06*w,ridge],s.lit,.79);
  for(let i=1;i<6;i++){
    const k=i/6;
    p.line([a+(right-w*.06-a)*k,top+2*k,x+.11*w+(right-x-.11*w)*k,ridge],s.wall,.86);
  }
  curtain(p,left,ridge,right,ridge+1,h-(ridge-top),w*.11,s);
  for(const q of [left,x+.1*w,right])buttress(p,q,ridge-.05*w,y-ridge+.28*w,.084*w,s);
  pin(p,a,top-.21*w,w*.07,ridge,s);
  watch(p,left-5,y+3,w*.23,h+w*.68,s);
}

