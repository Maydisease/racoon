import {Brush,Kit,ease,kit,randomStream,tau} from './art';
import {Weather} from './cloudbanks';

const dice=randomStream(36010);
const backwash=Array.from({length:121},(_,i)=>({
  z:(i+.2+dice()*.6)/121, phase:dice()*tau, offset:dice()*2-1,
  len:3+dice()**2*47, freq:1.1+2.1*dice(), glint:dice(),
}));

/** The footing widens at sea level. Only broken pieces of the nacelle's
 * shaft and the warm rim of the concrete show in the rippled reflection. */
function foundation({fill}:Kit,t:number,z:number,phase:number,weather:Weather):void {
  const rain=weather==='rain',dusk=weather==='dusk';
  const wake=new Path2D(),shadow=new Path2D(),shine=new Path2D();
  const speed=t*(rain?2.24:1)+phase;
  const n=z<.23?7:z<.47?3:1;
  for(let i=0;i<backwash.length;i+=n){
    const k=backwash[i],v=k.z;
    const a=speed*k.freq+k.phase;
    const dx=Math.cos(a)*(.7+.36*Math.sin(a*.41));
    const y=1+v*v*(rain?76:157)+dx*4*v;
    const x=k.offset*(34+53*Math.exp(-v*9))+dx*(rain?15:6)+v*14*Math.sin(39*v+speed);
    const len=k.len*(1-v*.63)*(.69+.41*Math.sin(a));
    const h=(rain?3.6:2.7)*(1-.86*v)*(.83+.55*Math.cos(a));
    const p=k.glint<.17?shine:k.glint<.7?shadow:wake;
    p.moveTo(x-len,y);
    p.lineTo(x-len*.16,y-h*.82);
    p.lineTo(x+len*.41,y-h);
    p.lineTo(x+len,y-.69*h);
    p.lineTo(x+len*.31,y+h);
    p.closePath();
  }
  fill(shadow,rain?'#0c162c95':'#28173583');
  fill(wake,rain?'#74819587':dusk?'#df807a71':'#bda7b570');
  fill(shine,rain?'#c3c5d879':dusk?'#ffd78b8d':'#ffe9d990');
}

const splash=Array.from({length:87},()=>({
  x:dice()*2-1, phase:dice()*tau, amp:.39+dice()*.66, speed:.71+.67*dice(),
}));

function shoal({fill,line}:Kit,t:number,z:number,phase:number,weather:Weather):void {
  const rain=weather==='rain',dusk=weather==='dusk';
  const speed=t*(rain?4.16:2.09)+phase;
  const front=new Path2D(),breakers=new Path2D(),drips=new Path2D();
  const lift=.56+.44*Math.cos(speed);
  const lobe=rain?13:4;
  const n=z<.29?14:35;
  for(let i=0;i<=n;i++){
    const x=(i/n-.5)*182;
    const y=5-x*x*.00049-lobe*lift*(.33+.39*Math.sin(.126*x+speed)+.23*Math.sin(.77*x+speed*.71));
    if(i===0)front.moveTo(x,y);else front.lineTo(x,y);
  }
  front.lineTo(89,5);front.lineTo(41,9);front.lineTo(-49,8);front.lineTo(-94,4);
  fill(front,rain?'#27314b':'#851d3c');
  for(let i=0;i<splash.length;i+=z<.22?6:z<.54?2:1){
    const k=splash[i];
    const a=speed*k.speed+k.phase;
    const drift=Math.cos(a);
    const x=k.x*(123+drift*26);
    const y=(1-k.x*k.x)*(6+k.amp*drift*7)-lobe*lift*(.61+.44*Math.sin(x*.12+speed))*.71;
    const len=(2.3+k.amp*13)*(.81+drift*.33);
    const h=(rain?4.7:1.92)*(.53+k.amp*.46)*(.65+.53*drift);
    breakers.moveTo(x-len,y);
    breakers.lineTo(x-3,y-h*.81);breakers.lineTo(x+2,y-h);
    breakers.lineTo(x+len,y-h*.14);breakers.lineTo(x+2,y+h*.5);
    breakers.closePath();
    if(rain&&z>.24&&lift>.38&&Math.abs(x)>56){
      const scale=(lift-.38)*1.6;
      const v=y-13*(1+drift)*scale;
      const u=x-8*(1+drift)*scale;
      drips.moveTo(u,v);drips.lineTo(u-h*scale,v-h*.57*scale);
    }
  }
  fill(breakers,rain?'#c8d6e8de':dusk?'#ffdda7c9':'#fff6ddd3');
  if(rain)line(drips,'#e8edfabb',2.2);
}

// Shared subassemblies. The gearbox doesn't rotate with the spinner, and
// drawing all the rungs or seams of a gallery takes just one stroke.
function fabricate() {
  const hatch=new Path2D(),gaps=new Path2D(),lips=new Path2D();
  const bands=new Path2D(),bolts=new Path2D(),lit=new Path2D();
  const gallery=new Path2D('M-60-51H64M-54-57H55M-55-66H54');
  for(let i=-4;i<=4;i++){
    gallery.moveTo(i*13,-67);gallery.lineTo(i*13,-49);
    if(Math.abs(i)>3)continue;
    const x=i*19;
    gaps.moveTo(x,-48);gaps.lineTo(x*1.24,-4);
    lips.moveTo(x+2,-44);lips.lineTo(x*1.24+2,-11);
    hatch.rect(x+4,-36,6,11);
  }
  for(let i=0;i<9;i++){
    const y=-514+i*51, w=18+.043*(y+552);
    bands.moveTo(-w,y);bands.quadraticCurveTo(0,y+6.3,w,y);
    for(let j=-3;j<=3;j++){
      const x=w*j*.29;
      bolts.moveTo(x,y+3.37-.24*j*j);bolts.lineTo(x+.77,y+4.61-.21*j*j);
      if(j>0){lit.moveTo(x,y+4.67-.21*j*j);lit.lineTo(x+.69,y+4.7-.21*j*j);}
    }
  }
  const ladder=new Path2D('M-22-281L-24-213-27-121-29-57M-17-281L-19-213-22-121-24-57');
  for(let j=0;j<37;j++){
    const x=-22.1-.19*j, y=-278+5.99*j;
    ladder.moveTo(x,y);ladder.lineTo(x+5.1,y);
  }
  return {
    hatch,gaps,lips,gallery,bands,bolts,lit,ladder,
    base:new Path2D('M-79-5L-59-51H63L84-5 55 5H-59Z'),
    tower:new Path2D('M-39-52L-18-552H20L41-52Z'),
    gearbox:new Path2D('M-21-28L62-21 74 5 30 22-26 20Z'),
    blade:new Path2D('M-11-21L-13-59Q-16-80-12-109C-16-220-7-326 1-378L6-371Q18-249 22-145C23-108 24-85 14-57L10-21Z'),
    twist:new Path2D('M-11-37L-12-83-9-110-6-190 2-376 0-255-2-176 5-112 4-92Z'),
    edge:new Path2D('M9-41L14-63Q17-82 19-113M10-252L16-185'),
    bandsOnBlade:new Path2D('M-10-58H12M-6-287L9-286M-3-344L5-343'),
    flange:new Path2D('M-12-34L-10-22 11-22 12-33M-10-42L12-42'),
  };
}
let parts:ReturnType<typeof fabricate> | undefined;

const palettes={
  day:{edge:'#44517e',bright:'#fff3d6',off:'#ebd3c2',shade:'#9297b7',rim:'#fffae0'},
  rain:{edge:'#161e36',bright:'#909eb5',off:'#55617b',shade:'#2e3c5a',rim:'#bdcade'},
  dusk:{edge:'#592f48',bright:'#ffdb96',off:'#bd7060',shade:'#723d58',rim:'#fff4b5'},
};

/** The centre of the sun-facing strip passes across the rounded shaft as
 * the train rounds the headland. Fade painted seams into the marine haze. */
export function turbine(ctx:Brush,t:number,x:number,water:number,size:number,
                        phase:number,weather:Weather='day') {
  if(x+size*381<-6 || x-size*381>1592 || size<=0)return;
  const b=kit(ctx);
  const {rect,line,fill,oval,wash}=b;
  const rain=weather==='rain',dusk=weather==='dusk';
  const {bright,edge,off,shade,rim}=palettes[weather];
  const m=parts??=fabricate();
  const near=size>.27,close=size>.52;
  const leg=x+size*174>-3 && x-size*174<1590;
  const atSea=leg && water<998 && water+size*159>0;
  const a=phase+t*(rain ? .45 : .242)*(1+.21*Math.cos(phase))+.044*Math.sin(t*.51+phase);
  const angle=.78+.16*Math.sin(phase);
  ctx.save();ctx.translate(x,water);ctx.scale(size,size);
  ctx.globalAlpha*=.55+.45*ease(0,.27,size);
  if(atSea)foundation(b,t,size,phase,weather);
  if(leg){
    const light=dusk?1145:1270;
    const q=.79-.58*ease(light-302,light+302,x);
    const lacquer=(w:number)=>{
      const g=ctx.createLinearGradient(-w,0,w,0);
      g.addColorStop(0,edge);
      g.addColorStop(q*.33,shade);
      g.addColorStop(q*.76,off);
      g.addColorStop(q,bright);
      g.addColorStop(q+(1-q)*.29,bright);
      g.addColorStop(q+(1-q)*.72,shade);
      g.addColorStop(1,edge);
      return g;
    };
    if(atSea || water-size*70<=1000){
      fill(m.base,near?lacquer(78):off,edge,1.92);
      line(m.gaps,edge,1.63);
      if(near){
        line(m.lips,bright,1.42);
        fill(m.hatch,shade,edge,1.2);
      }
    }
    fill(m.tower,lacquer(37),edge,1.91);
    line(m.gallery,edge,2.01);
    if(near){
      fill([-14,-552,21,-552,22,-468,14,-467,-19,-519],edge+'99');
      line('M-20-371H21M-26-235H29M-34-102H37',shade,1.43);
      rect(-5,-93,13,40,shade,edge,1.51);
      line('M-4-91H8V-62M-31-288H-13M-59-56H57M26-65H51',rim,1.3);
      line('M16-57L9-349M23-55L17-273',edge+'8c',.82);
      line(m.bands,edge+'88',1);
      line(m.ladder,edge,1.26);
      line('M-33-275H-12V-288H-31V-275L-26-266M-32-281H-12',edge,1.52);
      rect(-2,-83,5,7,rim+'bb',edge,.65);
      fill('M-55-35L-51-38L-55-14L-59-7Z M46-28L50-31L52-20L48-7Z M25-25L27-23L27-6Z M-9-41L-7-37L-7-21Z',
        dusk?'#9c442b75':'#9a4a476d');
      line('M-72-11L-68-21M39-7L43-17M-44-12L-40-21M-24-7L-20-16',edge+'94',2.4);
      if(close){
        line(m.bolts,edge+'b9',1.1);line(m.lit,rim+'b7',1.16);
        // A blade only casts a shadow on the shaft as it sweeps past.
        const down=a-tau/3*Math.round((a-Math.PI)/(tau/3));
        if(Math.abs(down-Math.PI)<.8){
          ctx.save();ctx.clip(m.tower);
          ctx.globalAlpha*=1-ease(.47,.8,Math.abs(down-Math.PI));
          ctx.translate(24-47*q,-525);ctx.scale(angle,1);ctx.rotate(down);
          fill(m.blade,edge+(rain?'21':'50'));
          ctx.restore();
        }
      }
    }
    if(atSea)shoal(b,t,size,phase,weather);
  }
  ctx.translate(0,-549);
  if(leg){
    fill(m.gearbox,near?wash(0,-28,0,20,bright,off,shade):off,edge,1.62);
    if(near)line('M8-28V-52M27-26L33-39 36-39M41-13H63M41-9H64M42-5H66',edge,1.64);
    if(close){
      line('M47-16L38-16 43-2Q52 0 66-1M21-21L24-15',rim,1.12);
      fill([43,14,68,6,67,9,44,17],edge+'85');
      rect(6,-54,4,3,rim,edge,1.3);
    }
  }
  ctx.translate(-14,-6);ctx.scale(angle,1);
  ctx.save();ctx.rotate(a);
  const paint=near?wash(-16,-77,23,-76,shade,off,bright,bright):bright;
  for(let i=0;i<3;i++){
    ctx.rotate(tau/3);
    fill(m.blade,paint,edge,1.63);
    fill(m.twist,shade+'b4');
    if(near){
      line(m.edge,rim,2.18);
      line(m.bandsOnBlade,shade,1.42);
      line(m.flange,edge,2.39);
    }
  }
  ctx.restore();
  if(leg){
    oval(0,0,30,29,near?wash(-20,-22,23,25,bright,off,shade):off,edge,1.81);
    oval(0,0,19,18,shade,edge,1.86);
    oval(2,-3,16,15,bright,edge,1.15);
    if(near)oval(4,-6,10,9,off);
    if(close){
      ctx.rotate(a);
      for(let j=0;j<9;j++){
        ctx.rotate(tau/9);
        oval(-.5,-24,1.39,1.62,edge+'b9');
      }
    }
  }
  ctx.restore();
}
