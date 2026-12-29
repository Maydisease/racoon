import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,fract,glow,kit,mix,randomStream,tau,unit} from '../tram/art';

type Point=[number,number];
const ink='#150f2c';
const pink='#c1505d';
const silver='#f9ebdf';

/** Thin pools of crimson between long, cross-hatched rollers. The
 * perspective projection compresses wave heights at the horizon. */
function crest(b:Kit,x:number,y:number,len:number,h:number,near:boolean) {
  const {rand,fill,line,wash,dab}=b;
  const u=rand(),lit=rand()>.69,dir=rand()>.46?1:-1;
  const count=12+Math.ceil(len/57);
  const phase=tau*rand();
  const body:number[]=[],light:number[]=[],tip:number[]=[];
  const at=(t:number):Point=>{
    const curve=Math.sin(t*Math.PI);
    const rise=(u*.18+.81)*curve*(1+.24*Math.sin(3.4*t+phase)+.21*Math.sin(9.3*t+phase)+
      .086*Math.cos(23*t-phase));
    return [x+len*t+dir*h*rise*.68,y-h*rise];
  };
  for(let i=0;i<=count;i++) {
    const t=i/count,q=Math.sin(t*Math.PI),[a,v]=at(t);
    const r=h*(.07*rand()+.03)*q;
    body.push(a,v-r);
    light.push(a,v-r);
    if(t>.23&&t<.81)tip.push(a,v-r*2.1);
  }
  for(let i=count;i>=0;i--) {
    const t=i/count,q=Math.sin(t*Math.PI),[a,v]=at(t);
    body.push(a-dir*h*.44*q,v+h*q*(1.1+rand()*.33));
    light.push(a-dir*h*.16*q,v+h*q*(.03+.53*rand()));
  }
  fill(body,near?wash(x,y-h,x,y+h*.71,'#71364f','#48132f',ink+'cf',ink+'14'):
    rand()>.67?'#3a133bb9':'#42142dce');
  fill(light,lit?'#ed777886':u>.33?'#b8536563':'#69517386');
  if(lit||rand()>.63) {
    line(tip,lit?'#f7a19d9a':'#cc87a49c',Math.max(.71,h*.078));
    const width=(lit?.071:.039)*h;
    for(let i=0;i<(near?54:12);i++) {
      const t=.19+rand()*.63,[a,v]=at(t);
      const w=width*(.72+1.39*rand());
      dab(a,v-width*rand()*3,w*rand()*7,w,rand()>.45?'#ffe8d1b9':'#e398a4bf',-dir*w*2.92);
    }
  }
  if(near) {
    for(let j=0;j<23;j++) {
      const t=.1+rand()*.74,[a,v]=at(t);
      const r=h*(rand()*.51-.08),m=len*.067;
      dab(a,v+r,m*(1+rand()),h*rand()*.081+.67,j%2?'#ec59624a':'#ffc0a460',dir*h*.26);
    }
    const shadow:number[]=[];
    for(let i=2;i<=count-6;i++){
      const [dx,dy]=at(i/count);
      shadow.push(dx-.51*dir*h,dy+h*(.73+.07*rand()));
    }
    if(shadow.length>4)line(shadow,ink+'79',2.2);
  }
}

export const wine=crop(c=>{
  const b=kit(c,833896);
  const {rect,wash,rand}=b;
  rect(0,0,1920,1024,wash(0,0,94,1041,'#ae6570','#812435','#64152f','#410f29','#240f27'));
  for(let i=0;i<162;i++) {
    const z=i/162;
    const y=1054*z**2.46+2;
    const lens=.03+1.2*z**2.37;
    let dx=-670;
    while(dx<1920) {
      const l=(64+rand()*382)*lens+38;
      const r=(6+27*rand())*lens;
      crest(b,dx,y+(rand()-.4)*23*lens,l,r,y>237);
      dx+=l*(.56+.57*rand());
    }
  }
  for(const k of ['#ffbfb54d','#2d193568','#ffeff953']) {
    for(let j=0;j<5191;j++) {
      const y=rand()*1023,d=.31+y/965;
      b.dab(rand()*1920,y,d*(.24+13*rand()),d*(.51+rand()),k,3*d);
    }
  }
},[0,0,1920,1024],.97);

const dice=randomStream(49457);
const fronts=Array.from({length:94},(_,i)=>({
  i,z:dice(),phase:dice()*tau,dx:dice(),w:dice()**1.8,v:dice()*.51+.49,
}));

export function tide(c:Brush,f:ReelFrame,layer:number,y:number,pan:number,a=1) {
  const {line,fill}=kit(c,667914);
  const t=f.time;
  c.save();
  c.globalAlpha*=a;
  const dy=992-y+11;
  f.blit(layer,-164+pan*.59+31*Math.sin(.53*t),y+1,1920,dy);
  const tint=c.createLinearGradient(0,y,0,1006);
  tint.addColorStop(0,'#d8c0be3a');
  tint.addColorStop(.23,'#fc6f6422');
  tint.addColorStop(1,'#41153500');
  c.fillStyle=tint;c.fillRect(0,y+1,1590,dy);
  for(const k of fronts){
    const age=fract(t*.12*k.v+k.z),depth=.29+.76*age;
    const u=fract(k.dx+.019*t*k.v)*2136-327+pan*depth;
    const v=y+dy*age**1.71;
    const size=depth*(53+221*k.w);
    const a=Math.sin(t*1.97*k.v+k.phase);
    const sy=depth*(5.11+11*depth)*(.79+.73*a);
    const w=size*(1.16+.18*a);
    const warm=k.i%4;
    const p=[u,v,u+.26*w,v-.46*sy,u+.51*w,v-.91*sy,u+.62*w,v-sy,
      u+.66*w,v-.74*sy,u+.83*w,v-.36*sy,u+w,v];
    const lineColor=warm?'#ffa89681':'#d9eaf8bb';
    fill([...p,u+.88*w,v+sy*.58,u+.74*w,v+sy*.29,u+.49*w,v+sy*.67,u+.16*w,v+.12*sy],ink+'77');
    line(p,warm?pink+'89':'#fed0d089',sy*.41);
    if(a<.07)continue;
    line(p.slice(2,10),lineColor,(.16+1.14*depth)*a);
    for(let j=0;j<7;j++) {
      const x=u+(.41+fract(k.z*119.02+j*.396)*.29)*w;
      const y0=v-a*fract(k.v*9.1+j*.822)*3.01*depth-sy;
      line([x,y0,x+5*depth,y0-.51*a],lineColor,.81+1.17*depth);
    }
  }
  // The lighthouse glints in a strip of wet water. No geometric beam.
  glow(c,1334+94*Math.cos(t*.37),y+14,139,'#ffab72',.28,.33);
  c.restore();
}

/** Surface tension joins the spray into a perforated sheet. The tips
 * lag its vertical motion, fold outwards and tear into smaller drops. */
export function sheet(c:Brush,t:number,front:boolean,plume:number,radius:number) {
  const b=kit(c,front?634761:72411);
  const {rand,line,fill,oval,wash}=b;
  const rings=front?8:10;
  for(let j=0;j<rings;j++) {
    const phase=(j+.44+.17*rand())*Math.PI/rings;
    const sign=-Math.cos(phase),z=Math.sin(phase);
    const x=sign*radius*(.77+.21*rand());
    const y=(front?1:-1)*z*radius*.143;
    const h0=83+1.13*Math.abs(sign)*(88+86*rand())+(front?11:62)*rand();
    const rise=h0*plume*(.77+.29*rand());
    const w=radius*(.22+rand()*.14);
    const bend=(.46+.4*rand())*sign+Math.sin(t*3.41+8*j)*.21;
    const spill=unit((t-.53)*1.4);
    c.save();
    c.translate(x,y);
    const out=sign<0?-1:1;
    c.scale(out,1);
    const lip=(bend*out*plume+.41*spill)*w;
    const reach=rise*(.77+.26*rand());
    const form=new Path2D();
    form.moveTo(-w,0);
    form.bezierCurveTo(-w*.35,-rise*.24,-w*.67+lip,-rise*.67,lip,-reach);
    form.bezierCurveTo(lip+.25*w,-rise*1.07,lip+.68*w,-rise*(1.04-spill*.24),lip+.77*w,-reach*.88);
    form.bezierCurveTo(lip+.16*w,-rise*.86,lip+.37*w,-rise*.73,lip+.21*w,-rise*.57);
    form.quadraticCurveTo(.4*w,-rise*.27,w*1.34,0);
    form.lineTo(.43*w,rise*.041);
    form.lineTo(-w*.3,rise*.024);
    form.closePath();
    fill(form,wash(0,-rise,0,1,'#effbffea',front?'#c1d8ecb1':'#a7bfd3c6',front?'#b4829893':'#835674a9'));
    b.mask(form,()=>{
      for(let k=0;k<14;k++) {
        const u=rand(),q=u**1.3,v=lip*q+rand()*.73*w-w*.31;
        const top=-rise*u;
        oval(v,top,w*(.021+rand()*.07),rise*(.02+.07*rand()),k%3?'#753d635d':'#fff7e5a8');
      }
    });
    const edge=new Path2D();
    edge.moveTo(-w*.86,-2);
    edge.bezierCurveTo(-w*.27,-rise*.23,-w*.56+lip,-rise*.71,lip,-reach);
    edge.quadraticCurveTo(lip+.34*w,-rise*1.12,lip+.81*w,-reach*.83);
    line(edge,'#d7eeeea4',5.1);
    line(edge,silver,2.44);
    for(let k=0;k<21;k++) {
      const u=rand()*1.94-.87;
      const v=rand()**1.97-.29;
      const a=lip+.27*w+u*w*.76+spill*w;
      const q=-reach+v*rise;
      const size=rand()**2*8.21+1.4;
      oval(a,q,size*1.04,size*.77,k%3?'#d2e2f1c4':'#ffffeceb');
    }
    c.restore();
  }
}

