import {crop} from '../../../scenery/paint';
import {Brush,ReelFrame,fract,glow,kit,mix,randomStream,tau,unit} from '../tram/art';

/** The eye looks up at the surface from below. A wave cell subtends
 * less of the picture as it recedes from the hole in the clouds. The
 * lightest lines belong to the folds of the water, not a flat horizon. */
const random=randomStream(272651);
const swell=Float32Array.from({length:256*256},()=>random()*2-1);
function noise(x:number,y:number) {
  const l=Math.floor(x),r=Math.floor(y);
  let u=x-l,v=y-r;
  const a=(l&255),b=(l+1)&255,i=(r&255)*256,j=((r+1)&255)*256;
  u*=u*(3-2*u);v*=v*(3-2*v);
  return mix(mix(swell[i+a],swell[i+b],u),mix(swell[j+a],swell[j+b],u),v);
}

function fold(x:number,y:number) {
  const a=Math.floor(x),b=Math.floor(y);
  let nearest=8,next=8;
  for(let j=b-1;j<=b+1;j++) {
    const row=(j&255)*256;
    for(let i=a-1;i<=a+1;i++){
      const h=row+(i&255);
      const dx=i+.51+.47*swell[h]-x,dy=j+.5+.49*swell[(h+827)&65535]-y;
      const d=dx*dx+dy*dy;
      if(d<nearest){next=nearest;nearest=d;}
      else if(d<next) next=d;
    }
  }
  return Math.sqrt(next)-Math.sqrt(nearest);
}

const wide=1920,high=1240;
export const water=crop(c=>{
  const w=c.canvas.width,h=c.canvas.height;
  const fleck=randomStream(92915);
  const image=c.createImageData(w,h),data=image.data;
  // A narrow window of refracted sky above deep Prussian blue. Fold
  // density increases towards the vanishing line, on the distant plane.
  for(let j=0,k=0;j<h;j++) {
    const s=j/h;
    for(let i=0;i<w;i++,k+=4){
      const x=i/w-.464;
      const u=x*11.5,v=s*9;
      const f=noise(u*1.61,v*2.47)+.53*noise(4*u,6*v)+.28*noise(11*u,19*v);
      const a=noise(u*.71+.54*f,v*.6-.13*f)+.32*noise(u*6.7+2,v*3.3+f);
      const t=unit(s+.145*x*x+.024*f+.012*a);
      const core=1/(1+19*x*x+26*t*t);
      const day=.46*Math.exp(-4.4*t)+.72*core;
      const billow=.55+.47*a+.31*f;
      const scatter=Math.exp(-2.07*t);
      let caustic=0;
      if(t<.41) {
        const distant=1/(1-.88*t*2.4);
        const xx=u*distant*1.24+.47*f+.21*noise(u*19,v*8);
        const yy=v*distant*1.82+.33*a+.13*noise(u*9,v*39);
        const d=fold(xx,yy);
        const line=unit(1.2-d*6.38);
        const tooth=noise(u*42,v*55)*.13;
        const pool=unit(.46+.51*a+.51*f+tooth);
        caustic=(line*line*(.32+pool)+pool*.75+tooth)*unit(1.17-t*3.23)**2;
      }
      const blue=unit(scatter+.14*billow+.09*Math.cos(x*18));
      const halo=(.63*day+.3*billow)*caustic;
      const shine=unit((core-.416)*1.92);
      const spark=shine*shine;
      const glow=day+.18*billow*scatter;
      const grain=fleck()*4.47-2.23;
      data[k]  =4+14*blue+18*glow+127*halo+106*spark+grain;
      data[k+1]=29+119*blue+77*glow+113*halo+59*spark+grain;
      data[k+2]=54+124*blue+58*glow+101*halo+46*spark+grain;
      data[k+3]=255;
    }
  }
  c.putImageData(image,0,0);
  const b=kit(c,94360);
  for(let i=0;i<1214;i++) {
    const x=b.rand()*wide,y=b.rand()*high;
    b.oval(x,y,b.rand()+.5,b.rand()+.6,i%3?'#b7f1ee39':'#71e9ff52');
  }
},[0,0,wide,high],.87);

const lightSeed=randomStream(501787);
const bands=Array.from({length:76},(_,i)=>{
  const u=lightSeed()-.5;
  return {i,u,d:u*1571+lightSeed()*147-79,w:4+lightSeed()**2*115,l:422+lightSeed()*992,
    phase:lightSeed()*tau,tilt:.068+lightSeed()*.16};
});
const flecks=Array.from({length:472},(_,i)=>({
  i,z:lightSeed()**2,x:lightSeed(),y:lightSeed(),phase:lightSeed()*tau,v:lightSeed()*.67,
}));

export interface Light {
  /** Apparent depth, zero at the breach. */
  depth?:number;
  pan?:number;
  drift?:number;
  layer?:number;
  bright?:number;
  red?:number;
}

export function under(c:Brush,f:ReelFrame,o:Light={}) {
  const t=f.time;
  const {depth=.24,pan=0,layer=0,bright=1,red=0}=o;
  const x=-188+Math.min(156,Math.max(-156,pan))+18*Math.sin(t*.18);
  const y=-9-211*depth+6*Math.cos(t*.54);
  f.blit(layer,x,y,wide,high);
  const b=kit(c);
  const sx=x+.46*wide;
  if(depth>.39) {
    c.save();c.globalAlpha*=unit((depth-.39)*.98);
    b.rect(0,0,1586,992,b.wash(0,0,0,972,'#0332581a','#04294867','#000723dc'));
    c.restore();
  }
  // Small travelling wavelets follow the Fresnel boundary. Broken
  // crescents only, so the painted ceiling still carries the large forms.
  c.save();
  c.globalAlpha*=.19+.66*unit(1-depth);
  for(let i=0;i<147;i++) {
    const v=b.rand()-.5,r=v*1460,w=b.rand()*52+27;
    const q=t*(.49+b.rand()*.41)+tau*b.rand();
    const a=sx+r+35*Math.sin(q),d=y+15+b.rand()**1.4*239-.00017*r*r+8*Math.cos(q*1.81);
    if(d<0)continue;
    const k=Math.sin(q+v)*.5+.5;
    const n=w*k;
    b.fill([a-n,d-3,a,d-4*k,a+n,d-7,a+.28*n,d+2*k,a-.71*n,d+1],
      i%6===0?'#fffef4b2':i%3?'#a2f8fd97':'#157a90b1');
  }
  c.restore();
  if(red>0) {
    c.save();c.globalAlpha*=red;
    b.rect(0,0,1586,992,b.wash(0,-5,0,913,'#d63842e3','#a1204592','#50153330','#35123800'));
    glow(c,sx,31,783,'#ff8569',.62,.42);
    c.restore();
  }
  shafts(c,t,sx,bright*(1-.45*depth),red);
  glow(c,sx,y+17,650,red>.64?'#ffe9ca':'#adeffe',.345*bright,.59);
}

export function shafts(c:Brush,t:number,source:number,energy:number,red=0) {
  if(energy<.001)return;
  const {fill,wash}=kit(c);
  const gold=red>.7,incoming=c.globalAlpha;
  c.save();
  // Groups of broad shafts and their much thinner caustic edges share
  // a focal point, but their angles are perturbed by separate swells.
  const fades=Array.from({length:14},(_,i)=>wash(0,-121,0,400+70*i,
    gold?'#ffc0a3a0':'#dbffffab',gold?'#ffcccc5a':'#96ffff69','#50cbe922','#46b6d900'));
  for(const q of bands) {
    const gradient=fades[Math.min(13,Math.floor((q.l-400)/70))];
    const a=t*q.tilt+q.phase;
    const k=.5+.5*Math.sin(a*3.97+.18*Math.cos(t*.67+q.i));
    const x=source+q.d*.411-71+16*Math.cos(a*1.92);
    const n=x+q.d*1.28+67*Math.cos(q.phase*3+t*.45)-63;
    const w=q.w*(.41+.69*k);
    const wing=w*(1.46+1.6*q.tilt);
    const alpha=.043+.31*k*k;
    c.globalAlpha=Math.min(1,alpha*energy*incoming);
    fill([x,-117,x+w,-117,n+wing,q.l,n,q.l],gradient);
    if(w>38) {
      c.globalAlpha*=.51;
      fill([x-.3*w,-117,x+.23*w,-117,n+.27*wing,q.l,n-.3*wing,q.l],gradient);
    }
  }
  c.restore();
}

/** The mote velocity has two components. The part caused by the
 * camera scales with inverse distance, the part from the current curls. */
export function silt(c:Brush,t:number,travelX=0,travelY=0,intensity=1) {
  const lit=new Path2D(),trail=new Path2D(),shadow=new Path2D();
  for(const a of flecks) {
    const z=.22+a.z;
    const x=fract(a.x+(travelX*z+t*4.9*z)/1893)*1893-142+23*Math.sin(a.phase+t*a.v);
    const y=fract(a.y+(travelY*z-t*(17+16*a.v)*z)/1202)*1202-97+17*Math.cos(t*.51+a.phase);
    const radius=z*(1+.81*Math.sin(t*a.v+a.phase))+a.z*1.05;
    const p=a.i%7===0?shadow:a.i%4===0?lit:trail;
    p.moveTo(x-radius,y);
    p.lineTo(x+.32*radius,y-radius);
    p.lineTo(x+radius,y+.33*radius);
    p.lineTo(x,y+radius);
    p.closePath();
  }
  c.save();c.globalAlpha*=intensity;
  c.fillStyle='#1d568373';c.fill(shadow);
  c.fillStyle='#b9f9f576';c.fill(trail);
  c.fillStyle='#eefffada';c.fill(lit);
  c.restore();
}

/** Oblique reflections sit inside the air interface. The specular
 * comma is on the lit upper lip, with a blue reverse image below. */
export function bubble(c:Brush,x:number,y:number,r:number,tilt:number,shape=1) {
  c.save();c.translate(x,y);c.rotate(tilt);c.scale(r,r*shape);
  const {line,fill}=kit(c);
  fill('M1 0Q1 .88 .15 1C-.57 1.07-1.17 .61-1-.24Q-.84-1.09 .2-1Q1.04-.9 1 0Z',
    '#4dd6ee27','#bdffffb2',.083);
  fill('M-.97-.12Q-.77-1.22 .21-.94Q-.58-.63-.59-.13L-.71.07Z','#eaffffc3');
  fill('M-.82.42Q-.01.94 .71.23Q.55 1-.08.87Q-.59.81-.82.42Z','#12568b94');
  line('M-.26.92Q.55 1 .85.35','#a9faff',.14);
  line('M.29-.79Q.54-.77 .6-.62','#fffef5e0',.117);
  c.restore();
}

export function breath(c:Brush,t:number,x:number,y:number,scale:number,n=26,
                       drift=-54,rate=.67,age=1) {
  if(scale<=.001)return;
  const dots=new Path2D();
  for(let i=0;i<n;i++) {
    const seed=flecks[i%flecks.length];
    const u=fract(t*rate*(.58+.38*seed.z)+seed.x);
    if(u>age)continue;
    const h=u*(.57+.47*seed.y);
    const a=seed.phase+t*1.3;
    const dx=x+(drift*h+(17+54*u)*Math.sin(a+4.21*u)*u)*scale;
    const dy=y-(461*h+16*u*Math.sin(2*a))*scale;
    const r=(.96+seed.z*8.73)*(1-.81*u**4)*scale;
    if(dx+r<0||dx-r>1586||dy+r<0||dy-r>992)continue;
    if(r<2.31) {
      dots.moveTo(dx+r,dy);
      dots.arc(dx,dy,r,0,tau);
    } else {
      c.save();c.globalAlpha*=unit((1-u)*6);
      bubble(c,dx,dy,r,.36*Math.sin(a),.81+.13*Math.sin(t*6.9+i));
      c.restore();
    }
  }
  c.fillStyle='#ccffff9c';c.fill(dots);
}

