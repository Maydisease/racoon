import {sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach} from './art';
import {canvasBag,courier} from './boy';
import {swimmer} from './swimmer';
import {manta} from '../depths/manta';
import {bridge} from './bridge';
import {train} from './train';
import {pivot} from './pivot';
import {shadow} from './flight';
import {spray} from './squall';

/** A separate ballistic arc for each bead. They detach from the trailing
 * edge of the wing as it leaves the sea and catch the light on their way
 * down. The second fan marks the ray's return to the water. */
function foam(c:Brush,t:number,originX:number,y:number,power:number) {
  const b=kit(c,29337);
  const whites=new Path2D(),gold=new Path2D();
  const mist=ease(0,.24,t)-ease(.53,1.28,t);
  if(t<0||t>2.49)return;
  for(let j=0;j<326;j++) {
    const a=t-b.rand()*.39;
    const x=originX+(b.rand()-.5)*226;
    const speed=(141+b.rand()*791)*power;
    const dx=(b.rand()-.5)*speed*.92-176;
    const dy=-speed*(.62+.59*b.rand());
    const u=x+dx*a,v=y+.89*a*(dy+657*a);
    const h=b.rand()**3*4.51+.86;
    if(a<0||v>y+7)continue;
    const p=j%5?whites:gold;
    p.moveTo(u-h,v);p.lineTo(u,v+h);
    p.lineTo(u+dx*.019+h,v+(dy+1314*a)*.019);p.closePath();
  }
  b.fill(gold,'#ffdfa0ed');b.fill(whites,'#eaf4edca');
  glow(c,originX,y,221,'#ffcf79',.43*mist,.34);
  if(mist>.01)spray(c,t,originX,y,196,mist,103);
}

export function crossingBack(c:Brush,f:ReelFrame) {
  const t=f.time;
  const edge=sight(f,423,'left',84);
  const v=travel(t,.31,5.67,.26);
  const x=edge-164+60*v;
  const y=588+94*v;
  const height=171+46*v;
  const lift=ease(2.53,3.71,t);
  const deck={x:x-.79*height,y,size:height/271,collector:.27,doors:1,power:.83};
  const diving=ease(2.54,4.39,t);
  const open=ease(.54,1.93,t);
  const [mx,my]=track(t,[[.3,1088,1143],[.86,1034,764],[1.66,816,453],
    [2.32,679,382],[2.72,587,401],[3.21,526,501],[3.96,474,834],[4.5,471,1174]]);
  const roll=-.71+.55*open+1.17*diving;
  const waterline=789+43*v;
  const z=1.79-.45*open+.19*v;
  const arc=1.91*t-.4;
  const extent=f.panel?(edge-423)*ease(.7,2.46,t):0;
  const rayX=mx+extent;
  if(t<4.51){
    c.save();c.beginPath();c.rect(-8,-8,1620,waterline+13);c.clip();
    c.translate(rayX,my);c.scale(-1,1);
    manta(c,{x:0,y:0,z,phase:arc,roll,turn:-.04,passenger:t>=2.66?undefined:p=>{
      swimmer(p,t,-19,-37+3.4*Math.cos(arc),142,{angle:-.18,mode:'crawl',turn:.16,phase:t*.37,
        look:-.42,reach:1,grip:.61,strength:.31,target:{x:37,y:-29}});
    }});
    c.restore();
    foam(c,t-.51,1082,waterline,1.16);
  }
  foam(c,t-3.28,478+extent,waterline,.69);
  const distance=x+height*.49-deck.x;
  bridge(c,f,deck,{to:1040+distance/deck.size,bars:false,wire:false,poles:false});
  train(c,f,1,deck);
  // The parcel remained by the door when he dived. He picks it up
  // again after the landing, just before the reverse angle.
  const bagAt=4.969;
  const bagX=edge-98;
  if(t<bagAt) {
    c.save();c.translate(bagX,y-55.31*height/200);c.scale(height/200,height/200);
    canvasBag(kit(c),-.042);c.restore();
  }
  if(t<2.66)return;
  const settle=ease(3.96,4.23,t);
  const bounce=reach(t,3.958,4.029,4.069,4.239);
  const pick=reach(t,4.437,4.939,5.013,5.634);
  const feet=bagX-.271*height+51*ease(5.21,5.76,t);
  shadow(c,feet,y,height,.73*lift);
  if(t<3.96) {
    const u=(t-2.66)/1.3;
    const ax=mix(631+extent,feet,u);
    const ay=mix(334,y-height*.516,u)-149*u*(1-u)*4;
    const h=mix(z*142,height,u);
    const angle=-.19-1.38*ease(.11,.82,u);
    swimmer(c,t,ax,ay,h,{mode:'float',facing:-1,phase:t*.31,turn:.41*u,angle,look:.13+.24*u,
      target:{x:ax-h*.22,y:ay-h*.162},reach:1-ease(.61,1,u),strength:.34+.64*Math.sin(u*Math.PI)});
    for(const side of [-1,1])spray(c,t,ax+side*h*.21,ay+h*.22,27,.51*(1-u),361+side);
  } else if(t<4.21 || t>=4.49) {
    const direction=t>4.31?1:-1;
    const h=height;
    const gust=.31+.54*bounce;
    const motion=.47*reach(t,3.957,4.068,4.087,4.23)+reach(t,5.18,5.37,5.46,5.71);
    courier(c,t,feet,y,h,{facing:direction,motion,pace:.23*settle+.49*lift+.28*ease(5.17,5.78,t),wind:gust,
      lean:.43*bounce+.17+1.012*pick,bag:t>=bagAt,stoop:pick+.81*bounce,
      gaze:.39*bounce+.21*pick-.39*ease(4.92,5.5,t)});
  } else {
    pivot(c,feet,y,height,ease(4.19,4.51,t));
  }
  if(t<4.67)spray(c,t,feet,y-4,69,.76*bounce,947);
}
