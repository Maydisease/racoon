import {ink,Pen,pigment,tau,V} from '../hearth/brush';
import {path,cut} from '../citadel/plate';
import {unit} from '../../../scenery/direction';

/** Porphyry split along the bedding. The rough chisel facets catch reflected
 * orange light while the courses behind the exposed edge stay cool. */
export function slab(p: Pen, xy: number[], heat=.45, scale=1, edge=true) {
  const c=p.ctx;
  let x=Infinity,y=Infinity,x2=-Infinity,y2=-Infinity;
  for(let i=0;i<xy.length;i+=2) {
    x=Math.min(x,xy[i]); y=Math.min(y,xy[i+1]);
    x2=Math.max(x2,xy[i]); y2=Math.max(y2,xy[i+1]);
  }
  const w=x2-x,h=y2-y, d=Math.min(w,h)*.3;
  const k=unit(heat+p.rnd(-.082,.082));
  const hot=pigment('#38212a','#f0ad75',k),lo=pigment('#1a1017','#915241',k);
  const chisel=p.chip(xy,5.2*scale,1.37*scale);
  const panel=path(chisel);
  p.fill(panel,p.grad(x+.65*w,y,x+.56*w,y2,hot,lo),ink,1.65*scale);
  c.save();c.clip(panel);
  const n=Math.min(56,2+w*h/355/scale/scale);
  const bright=new Path2D(),dark=new Path2D();
  for(let i=0;i<n;i++) {
    const u=p.rnd(x,x2),v=p.rnd(y,y2);
    const f=Math.min(p.rnd(3,14)*scale,d);
    p.fill([u,v,u+f*1.5,v-f*.45,u+f*.46,v+f*.51,u-f*.45,v+f*.68],
      p.rnd()<.4?'#fcb37426':'#1c081334');
    for(let j=0;j<7;j++) {
      const a=u+j*scale*1.5,b=v-p.rnd(-.35,.95)*f;
      cut(j===0?bright:dark,a,b,a+f*.64,b+f*1.05);
    }
  }
  p.line(dark,'#190c1a72',scale*.53);
  p.line(bright,'#ffcf9354',scale*.75);
  p.hatch(x,y,w,h,Math.min(205,w*h/(scale*scale*60)),'#ffd08580');
  if(d>5 && p.rnd()<.64) {
    const u=p.rnd(x,x2),dx=p.rnd(-.21,.21)*w;
    const seam=p.chip([u,y-5,u+dx*.44,y+h*.2,u+dx*.26,y+h*.48,u+dx,y2+4],4*scale,1.8*scale);
    c.translate(.96*scale,0);
    p.line(seam,'#ffbc7d78',1.2*scale);
    c.translate(-.96*scale,0);
    p.line(seam,'#190b14bd',1.42*scale);
  }
  if(edge) {
    c.translate(0,1.4*scale);
    p.line(p.chip(xy.slice(0,4),6*scale,scale),pigment('#69382e','#ffe39a',k),2.5*scale);
  }
  c.restore();
  p.line(panel,'#180e16bb',.79*scale);
}

export function wall(p: Pen,x: number,y: number,w: number,height: number,size: number,heat=.32) {
  let row=0;
  for(let b=y;b<y+height;row++) {
    const h=size*p.rnd(.79,1.23);
    for(let a=x-(row%2)*size;a<x+w;) {
      const r=a+p.rnd(1.36,2.57)*size;
      slab(p,[a,b,r,b,r,b+h,a,b+h],heat+.17*(a-x)/w,Math.pow(size/54,.62));
      a=r;
    }
    b+=h;
  }
}

/** A leaf is built around its petiole. The withering half faces the sky. */
export function spray(p: Pen,x: number,y: number,s: number,angle=0,gold=false) {
  p.begin(x,y,s,angle);
  for(let j=-1;j<=1;j++) {
    p.begin(0,0,p.rnd(.68,1.2),j*.63);
    const d=p.rnd(-27,22),len=p.rnd(65,138);
    p.line([0,0,d*.19,len*.6,d,len],ink,3);
    p.line([0,0,d*.19,len*.6,d,len],'#a76938',.94);
    for(let i=0;i<17;i++) {
      const f=i/17;
      const x=d*f*f,y=len*f;
      const h=p.rnd(11,31)*(1-.46*f);
      p.begin(x,y,h/30,(i%2?1:-1)*p.rnd(.32,1.23),1);
      const bright=p.rnd();
      const body=gold?pigment('#4b231a','#d08a29',bright):pigment('#1c1917','#8a6323',bright);
      p.shape('M0 0Q11 6 9 14L11 16L7 19Q6 24 1 32Q-2 23-6 20L-5 18Q-11 9 0 0Z',body,ink,1.6);
      p.shape('M0 1Q0 18 1 31Q-13 13 0 1','#1e1518a8');
      p.stroke('M0 4L2 23M1 10L6 14M2 16L7 19',gold?'#ffcb58':'#df9940',1);
      p.end();
    }
    p.end();
  }
  p.end();
}

/** Arcade in cross-section. Exposed voussoirs follow the radial joint. */
export function vault(p: Pen,x: number,spring: number,r: number,floor: number,heat=.44) {
  const c=p.ctx;
  p.begin(x,spring,r/120);
  const h=(floor-spring)*120/r;
  const pt=(a: number,rad: number): V=>[rad*Math.cos(a),-rad*Math.sin(a)];
  for(let i=0;i<19;i++) {
    const a=i*Math.PI/19,b=(i+1)*Math.PI/19;
    const cap=i===9?183:168;
    slab(p,[...pt(a,120),...pt(b,120),...pt(b,cap),...pt(a,cap)],heat+.09*Math.cos(a),.76);
    slab(p,[...pt(a,120),...pt(b,120),...pt(b,102),...pt(a,102)],.14+.16*Math.cos(a),.5);
  }
  for(const r of [104,117,124,161,169]) {
    c.beginPath();c.arc(0,0,r,Math.PI,tau);c.lineWidth=4;c.strokeStyle=ink;c.stroke();
    c.lineWidth=1.34;c.strokeStyle=r===104?'#754434':'#d18655';c.stroke();
  }
  for(const sign of [1,-1] as const) {
    p.begin(0,0,1,0,sign);
    for(let n=0;n<h;n+=41) {
      slab(p,[100,n,122,n,122,n+41,100,n+41],sign>0?.21:.06,.78);
      slab(p,[122,n,166,n,166,n+41,122,n+41],heat,.81);
      p.fill([133,n,143,n,143,n+41,133,n+41],p.grad(133,n,143,n,'#361820','#ae6847','#70362b','#2a1420'),ink,.73);
      p.line([154,n+1,154,n+39],'#1a0f18cc',1.7);
    }
    for(const y of [0,h-39]) {
      for(const [j,left,right,dy] of [[0,94,174,9],[9,97,172,4],[13,99,170,16],[29,104,167,5]]) {
        slab(p,[left,y+j,right,y+j,right,y+j+dy,left,y+j+dy],heat+.09,.6);
      }
      for(let j=103;j<=161;j+=9) {
        p.fill([j,y+16,j+3,y+26,j+4,y+23,j+7,y+17],ink,'#c78251',.68);
      }
    }
    p.end();
  }
  p.end();
}

/** Narrow staple or cable. The little diagonal nicks on the light-facing
 * edge turn with the rope, never with the camera. */
export function cord(p: Pen,a: V,b: V,width=12,light='#df9157',base='#69362a') {
  const length=p.bone(a,b);
  const c=p.ctx;
  c.scale(1,width/12);
  p.fill([0,-6,length,-6,length,6,0,6],p.wash(-6,6,'#27131c',light,base,ink),ink,1.5);
  const grooves=new Path2D(),glints=new Path2D();
  for(let x=0;x<length-3;x+=Math.max(width*.5,4.5)) {
    cut(grooves,x,-5,x+4,4);
    cut(glints,x+1,-5,x+3,-2);
  }
  p.line(grooves,'#160d17c9',1.33);
  p.line(glints,'#ffd894a3',1.06);
  p.end();
}
