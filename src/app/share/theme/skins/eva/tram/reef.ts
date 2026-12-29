import {Kit,ease,fract,randomStream,reach,tau,unit} from './art';
import type {Weather} from './cloudbanks';

// The bottom edge of the basalt in paintCape spans x=-462 to 393.
// Use the same moving edge to cut the rock, reflect it and break the surf.
const left=-452,right=383,count=47;
const step=(right-left)/count;
const seed=randomStream(7191);
const ledges=Array.from({length:count+1},(_,i)=>({
  x:left+step*i,height:seed()*6-3,depth:seed()*8+9,
}));
const inlets=Array.from({length:16},(_,i)=>({
  x:left+19+(right-left-38)*(i+seed()*.56)/15.56,
  period:3.02+seed()*2.81,phase:seed(),
  strength:.38+seed()**1.36*.84,width:23+seed()**2*46,
  drops:Array.from({length:18},()=>({
    x:seed()*2-1,h:.23+.86*seed(),len:1+seed()**2*4.3,delay:seed()*.31,
  })),
}));
const shards=Array.from({length:235},()=>({
  x:left+seed()*(right-left),phase:seed()*tau,w:4+seed()**2*29,h:.51+seed()*1.97,
  v:seed(),tone:seed(),
}));

export function waterline(t:number,weather:Weather){
  const rain=weather==='rain';
  const clock=t*(rain?1.33:1);
  const cut=[-469,-390,402,-390,402,224];
  const y:number[]=[];
  for(let i=count;i>=0;i--){
    const {x,height}=ledges[i];
    const wave=2.8*Math.sin(1.61*clock-.017*x)+1.8*Math.cos(2.49*clock-.068*x);
    const scale=Math.min(1,i*.42+.11,(count-i)*.47+.11);
    y[i]=228+scale*(3+height+(rain?1.33:1)*wave);
    cut.push(x,y[i]);
  }
  cut.push(-468,228);
  const at=(x:number)=>{
    const f=count*unit((x-left)/(right-left)),i=Math.min(count-1,f|0);
    return y[i]+(y[i+1]-y[i])*(f-i);
  };
  return {cut,at,clock,weather};
}
type Coast=ReturnType<typeof waterline>;

function reflection(b:Kit,coast:Coast) {
  const {fill,wash}=b;
  const {at,clock:t,weather}=coast;
  const rain=weather==='rain',dusk=weather==='dusk';
  const pools:number[]=[],edge:number[]=[];
  for(const {x} of ledges)pools.push(x,at(x)-1.4);
  for(let i=count;i>=0;i--){
    const {x,depth}=ledges[i];
    const v=at(x);
    const width=ease(0,3,i)*ease(0,3,count-i);
    const drop=width*(depth*1.72+4*Math.sin(.033*x+t*2.66));
    pools.push(x-2.8*width,v+drop);
    edge.push(x,v+1.8);
  }
  const dark=rain?'#17203a':dusk?'#351937':'#301a43';
  fill(pools,wash(0,228,0,261,dark+'e3',dark+'78',dark+'00'));
  for(const {x} of ledges)edge.push(x,at(x)-2.91-1.17*Math.sin(.11*x+t*.97));
  fill(edge,dark+'bd');
  const ink=new Path2D(),cliff=new Path2D(),red=new Path2D();
  for(const s of shards){
    const phase=t*(1.72+s.v*1.67)+s.phase;
    const u=.52+.42*Math.sin(phase);
    const x=s.x+6*Math.cos(phase*.63)+14*s.v;
    const y=at(x)+s.v*s.v*31+3.1*u+1;
    const height=s.h*(1-.66*s.v)*(.5+.8*u);
    const w=s.w*(.51+u*.56);
    const p=s.tone>.56?ink:s.tone>.33?cliff:red;
    p.moveTo(x-w,y);p.lineTo(x-w*.18,y-height);
    p.lineTo(x+w,y+.08*height);p.lineTo(x+w*.29,y+height);
    p.closePath();
  }
  fill(ink,dark+'94');
  fill(cliff,rain?'#66758d69':'#9165708d');
  fill(red,rain?'#a3546b71':dusk?'#f0565c81':'#ff696b81');
}

/** The swell runs up a cleft, sheds drops and curls back through the
 * reflected rock. Each bay has a different fetch. A heavy sea shortens
 * this interval and drives the spray further up the stone. */
export function surf(b:Kit,coast:Coast){
  const {at,clock:t,weather}=coast;
  const rain=weather==='rain',dusk=weather==='dusk';
  reflection(b,coast);
  const wash=new Path2D(),edge=new Path2D(),foam=new Path2D(),spray=new Path2D();
  for(const bay of inlets){
    const age=fract(bay.phase+t/bay.period);
    const impact=reach(age,.21,.374,.407,.7);
    const retreat=ease(.416,.94,age);
    const approach=1-ease(.023,.356,age);
    const pulse=reach(age,0,.23,.54,1);
    const v=bay.strength*pulse;
    const h=(rain?27:12)*impact*bay.strength;
    const reachAt=(rain?1.32:1)*bay.width*(.43+.41*pulse+.58*retreat);
    const lead=bay.x+(age-.33)*17;
    const phase=t*3.46+bay.phase*14;
    const upper:number[]=[],bottom:number[]=[];
    for(let i=0;i<=17;i++){
      const q=i/17,offset=2*q-1;
      const weight=Math.sin(Math.PI*q);
      const x=lead+offset*reachAt,rock=at(x);
      const chop=.78*Math.cos(q*25+phase)+.36*Math.sin(53*q-2.76*t)+.31*Math.cos(q*39-phase);
      const distance=16*approach+retreat*(16.72+6*weight);
      const lift=h*weight*(.71+.24*chop+.21*Math.sin(q*11-t*3.46));
      const y=rock+1.22+distance-(1.23+chop)*v-lift;
      upper.push(x,y);
      bottom.push(x,rock+distance+weight*(4+3.1*v+1.39*chop)+1.71);
      const w=weight*v*(1.3+.71*chop);
      if(w<.15)continue;
      const l=(2.6+q*1.28+1.19*Math.cos(i*7.74+t))*w;
      const p=i%3?foam:edge;
      p.moveTo(x-l,y+.57*w);
      p.lineTo(x-l*.21,y-w*1.1);
      p.lineTo(x+.32*l,y-w*.9);
      p.lineTo(x+l,y+.38*w);
      p.lineTo(x-.12*l,y+1.06*w);
      p.closePath();
      const y1=y+1.36*w+2.29;
      edge.moveTo(x-l*.47,y1);edge.lineTo(x+l*.88,y1-.94*w);
      edge.lineTo(x+.41*l,y1+w*.59);edge.closePath();
    }
    if(pulse>.005){
      wash.moveTo(upper[0],upper[1]);
      for(let i=2;i<upper.length;i+=2)wash.lineTo(upper[i],upper[i+1]);
      for(let i=bottom.length-2;i>=0;i-=2){
        wash.lineTo(bottom[i],upper[i+1]+pulse*(bottom[i+1]-upper[i+1]));
      }
      wash.closePath();
    }
    if(age<.24||age>.83)continue;
    for(const k of bay.drops){
      const u=(age-.24-k.delay*.53)/.418;
      if(u<=0||u>=1)continue;
      const arc=4*u*(1-u);
      const x=bay.x+k.x*bay.width*(.18+.51*u)-u*u*(rain?19:7);
      const y=at(x)-arc*k.h*bay.strength*(rain?43:19)+1.73;
      const w=k.len*arc*(rain?1.28:.76)*bay.strength;
      spray.moveTo(x,y);spray.lineTo(x-.58*w,y-w*(1.18-u));
      spray.lineTo(x+.76*w,y-.21*w);spray.lineTo(x+.94*w,y+.57*w);
      spray.closePath();
    }
  }
  b.fill(wash,rain?'#7287ab99':dusk?'#ac6d83b3':'#a57b98b3');
  b.fill(edge,rain?'#a5bfdaaa':dusk?'#ffc89dbc':'#ffd7c6b7');
  b.fill(foam,rain?'#c7daecc9':dusk?'#ffecc5e6':'#fff5e1de');
  b.fill(spray,rain?'#e5f0f6d5':dusk?'#ffefc7cf':'#fff4d6cf');
}
