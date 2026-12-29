import {Brush,Kit,kit,mix,tau} from '../tram/art';

export type XY=[number,number];
export type Pigment=string|CanvasGradient;
export const ink='#102a3a';
export const edge='#96c6b3';
export const sea='#175362';

/** The clock tower is one actual perspective construction. Vanishing
 * points are common to the bricks, cornices, window frames and metal
 * hands. Negative X recedes down the left wing. Z is out of the wall. */
export function project(x:number,y:number,z=0):XY {
  const r=1/(1-.00081*x-.00059*z);
  return [1259+(x+.091*y-.627*z)*r,224+(.984*y-.417*x+.087*z)*r];
}

export class Face {
  readonly b:Kit;
  constructor(readonly c:Brush,seed=520304){ this.b=kit(c,seed); }
  shape(xy:number[],z=0) {
    const p:number[]=[];
    for(let i=0;i<xy.length;i+=2) p.push(...project(xy[i],xy[i+1],z));
    return p;
  }
  line(xy:number[],color:Pigment,w=1,z=0) {
    this.b.line(this.shape(xy,z),color,w);
  }
  tile(xy:number[],lit:Pigment,stroke?:Pigment,w=1,z=0) {
    this.b.fill(this.shape(xy,z),lit,stroke,w);
  }
  rect(x:number,y:number,w:number,h:number,color:Pigment,stroke?:Pigment,d=1,z=0) {
    this.tile([x,y,x+w,y,x+w,y+h,x,y+h],color,stroke,d,z);
  }
  wash(x1:number,y1:number,x2:number,y2:number,...colors:string[]) {
    const [ax,ay]=project(x1,y1),[bx,by]=project(x2,y2);
    // Pigment follows the verticals of a column, even when its sill
    // recedes almost diagonally across the painting.
    return y1===y2 ? this.b.wash(ax,ay,bx,ay-(bx-ax)*.091/.984,...colors)
      : this.b.wash(ax,ay,bx,by,...colors);
  }
  disc(x:number,y:number,r:number,color:Pigment,outline?:Pigment,w=1,z=0) {
    this.tile(circle(x,y,r),color,outline,w,z);
  }
  /** A projecting ledge catches light along just the broken corner. */
  ledge(x:number,y:number,w:number,h:number,z=15,lit=edge) {
    const {b}=this,a=y+h;
    b.fill([...project(x,y,0),...project(x,y,z),...project(x,a,z),...project(x,a,0)],sea,ink,1.16);
    b.fill([...project(x,a,z),...project(x+w,a,z),...project(x+w,a,0),...project(x,a,0)],'#112939',ink,1.24);
    this.rect(x,y,w,h,this.wash(x,y,x,y+h,lit,'#5b817b','#315356','#133644'),ink,1.38,z);
    this.line([x,y+1,x+w,y+1],lit,1.37,z);
    this.line([x,a-1.5,x+w,a-1.5],'#63847a',1.17,z);
    for(let i=x+16;i<x+w-3;i+=b.rand()*28+27) {
      this.line([i,y,i-.62,y+h],ink,.81,z);
      if(b.rand()<.57)this.line([i+1,y+1,i+1,y+h*.53],lit,.89,z);
      this.line([i-4,y+h*.6,i+1,y+h*.46,i+4.1,y+h*.39],b.rand()<.36?'#1d313d':'#abcbb8',.83,z);
    }
  }
  brick(x:number,y:number,w:number,h:number,size=10,light=1,z=0) {
    const {b,c}=this;
    const rand=b.rand;
    const top=this.wash(x,y+14,x+.13*w,y+h,
      light>.64?'#ab5645':'#774543',light>.6?'#93413e':'#593a44','#3f333e','#1f2e3b');
    this.rect(x,y,w,h,top,ink,1.92,z);
    const colors=['#c67854','#ae554c','#632b34','#a55344','#814446','#e09267',
      '#85453c','#622835','#913e39','#652e38','#692638'];
    c.save();
    c.globalAlpha*=.53*light;
    for(let j=0;j<h/size;j++) {
      const v=y+j*size,depth=Math.min(h+y-v,size);
      const n=2.31*size;
      for(let dx=-(j%2)*.5*n;dx<w;dx+=n){
        const k=Math.max(0,dx),l=Math.min(w,dx+n)-k;
        const u=k+x;
        const shade=colors[Math.floor(rand()*colors.length)];
        this.rect(u+.28,v+.26,l-.41,depth-.39,shade,'#1c1c2e',.69,z);
        if(rand()>.46) this.line([u+.31,v+depth-1,u+.38,v+1.25,u+l*rand(),v+.78],
          '#e7b492',.64,z);
        if(rand()>.69) {
          this.tile([u,v+size*.38,u+l*.38,v+.19*size,u+l*.54,v+.49*size,u+l,v+.31*size,
            u+l,v+.72*size,u+.68*l,v+size,u+.35*l,v+.7*size,u,v+size*.93],'#301e37aa',undefined,1,z);
        }
      }
    }
    c.restore();
    for(let j=0;j<w*h*.00176;j++) {
      const u=x+w*rand(),v=y+h*rand(),sz=rand()*3+.26;
      this.tile([u,v,u+sz,v+sz*.73,u+rand()*sz,v+sz*1.21,u-sz,v+sz],
        j%7?j%2?'#15283888':'#04213894':'#d8c3a3b0',undefined,1,z);
    }
  }
}

export function circle(x:number,y:number,r:number,n=44,start=0,end=tau):number[] {
  const a=[];
  for(let i=0;i<=n;i++) {
    const q=mix(start,end,i/n);
    a.push(x+r*Math.cos(q),y+r*Math.sin(q));
  }
  return a;
}

export function arch(x:number,y:number,r:number,floor:number) {
  return [x-r,floor,...circle(x,y,r,31,Math.PI,2*Math.PI),x+r,floor];
}

export function block(b:Face,x:number,y:number,r:number,floor:number,z=0,bright=true) {
  const top=y-r;
  const n=r<43?13:27;
  const margin=r*.179+4;
  const outline=bright?'#1a3848':'#122d40';
  const point=(a:number,d:number)=>[x-d*Math.cos(a*Math.PI/n),y-d*Math.sin(a*Math.PI/n)];
  const colors=['#588184','#6f8c81','#9c8e75','#658888','#79999a','#466574','#98a18d'];
  const d=r+margin;
  b.line(arch(x,y,r-3,floor),'#093044',7,z);
  for(let k=0;k<n;k++){
    const h=k===(n-1)/2;
    const inner=r-(h?margin*.49:0),outer=d+(h?margin*.64:0);
    b.tile([...point(k,inner),...point(k+1,inner),...point(k+1,outer),...point(k,outer)],
      h?'#c5b18b':colors[(k*11+3)%colors.length],outline,1.19,z);
    b.line([...point(k,inner+2),...point(k,outer-3),...point(k+.76,outer-3)],
      h?'#dddfc1':edge,.91,z);
    if(k%2===1)b.line([...point(k+.42,inner+3),...point(k+.41,outer-6)],
        '#243b4d8e',.81,z);
  }
  for(const q of [r+2,d-3,d+2]) {
    const a=circle(x,y,q,61,Math.PI,tau);
    b.line(a,ink,2.11,z);
    b.line(a,edge,.76,z);
  }
  if(r>58) {
    b.rect(x-4,top-margin*1.11,8,margin*1.36,'#806452',ink,1.29,z);
    b.disc(x,top-6,4.13,'#dfb176',ink,.64,z);
  }
  for(const sx of [-1,1]){
    const left=x+(sx<0?-d:r);
    b.rect(left,y,margin,floor-y,b.wash(left,y,left+margin,y,ink,'#937e69','#496276','#9ba094',ink),ink,1.62,z);
    const step=r<40?14:23;
    for(let i=y+step*.41;i<floor;i+=step){
      b.line([left,i,left+margin,i],ink,.81,z);
      b.line([left,i+.8,left+margin*.63,i+.8],edge,.69,z);
    }
    for(const v of [y,floor-8]) {
      b.ledge(left-5,v,margin+11,r>61?12:6,z+7);
      b.ledge(left-2,v+(r>61?12:6),margin+5,r>61?6:3,z+5);
    }
  }
}

export function glass(b:Face,x:number,y:number,r:number,floor:number,z=0,lit=0) {
  const opening=arch(x,y,r,floor);
  const {rand}=b.b;
  const bottom=lit>.53?'#ffbb75':'#1e8395';
  const pitch=lit>.53?'#bd6d47':'#05334c';
  const top=y-r;
  b.tile(opening,b.wash(x,top,x,floor,'#091d32',pitch,bottom,'#15405a'),ink,3,z);
  b.b.mask(b.shape(opening,z),()=>{
    const w=r/1.69,h=w*1.79;
    const shift=r*.07;
    for(let i=0;i<6;i++){
      const a=x+rand()*2*r-r+.07*r,d=rand()*w*.62;
      b.tile([a,top,a+d,top,a+d-r*.87,floor,a-r*.83,floor],i%2?'#55d8d737':'#05213b55',undefined,1,z);
    }
    for(let v=top+r*.54;v<floor;v+=h) {
      b.line([x-r,v,x+r,v],ink,2.77,z);
      b.line([x-r,v-1.77,x+r,v-1.77],edge,.81,z);
    }
    for(let i=-1;i<=1;i++) {
      const u=x+w*i;
      b.line([u,top,u,floor],ink,3.42,z);
      b.line([u+.92,top,u+.92,floor],'#41687c',1.03,z);
    }
    b.line([x-r+shift,y,x-r+shift,floor],ink,w*.56,z);
    for(let i=0;i<7;i++){
      const theta=i*Math.PI/6;
      b.line([x,y,x+r*Math.cos(theta),y-r*Math.sin(theta)],ink,1.51,z);
    }
    b.line([x-r,y,x+r,y],ink,4.14,z);
    b.line(circle(x,y,r*.47,22,Math.PI,tau),ink,2.4,z);
    b.line(arch(x,y,r*.92,floor),'#154260',3.64,z);
    b.line(arch(x,y,r*.86,floor),'#63ababa6',1.6,z);
    b.line(arch(x,y,r-1,floor),'#040d20cc',r*.22,z);
  });
}

