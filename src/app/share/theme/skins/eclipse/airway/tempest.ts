import {ease,reach,unit} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {cut} from '../citadel/plate';
import {Pen} from '../hearth/brush';
import {bank,neighbourhood,sky} from './support';

const dice=randomStream(97536);
const drops=Array.from({length:923},()=>{
  const d=dice()**2;
  return {z:d,x:dice()*1784,y:dice()*1280,du:419+724*d+275*dice(),
    dv:217+451*d+116*dice(),l:7+39*d,phase:dice()*7};
});
export function rain(p:Pen,t:number,vertical=0):void {
  const life=ease(6.33,11.83,t);
  if(life<.004)return;
  const back=new Path2D(),far=new Path2D(),near=new Path2D();
  const u=t-6;
  for(const {x,y,z,du,dv,l,phase} of drops){
    const v=Math.cos(t*.71+phase);
    const a=(x+u*du+55*v+1784)%1784-91;
    const b=(y+u*dv-vertical*z%1280+1280)%1280-96;
    cut(z<.47?back:z<.86?far:near,a,b,a+l,b+l*(dv/du+.053*v));
  }
  p.ctx.save();
  p.ctx.globalAlpha*=life;
  p.line(back,'#e2c7ea44',.61);
  p.line(far,'#b7bed83c',1.16);
  p.line(near,'#abc0e03a',1.81);
  p.ctx.restore();
}

const strikes=[
  [8.86,413,-63,.71,.88],[17.46,246,-61,.68,.71],
  [23.45,481,-51,.51,.61],[36.61,377,-94,.67,.86],
] as const;

// A leader, return stroke and softer second pulse light the same clouds,
// rain and masonry. Time is relative to the start of the squall.
function discharge(q:number):number {
  return .23*reach(q,0,.083,.11,.18)+.83*reach(q,.074,.142,.206,.51)
    +.44*reach(q,.414,.491,.524,.86)+.097*reach(q,.16,.41,.53,1);
}
export function lightningEnvelope(t:number):number {
  let light=0;
  for(const [at,,,duration,energy] of strikes)
    if(t>=at&&t<at+duration)light+=discharge((t-at)/duration)*energy;
  return unit(light);
}

type Node=readonly [number,number];
interface Bolt {spine:Node[]; limbs:Node[][]; twigs:Node[][]}
const traces=new Map<number,Bolt>();

/** A discharge establishes a single conducting path. Fine forks and the
 * return stroke must follow it even when a backwards seek skips the leader. */
function channel(x:number,y:number):Bolt {
  const existing=traces.get(x);
  if(existing)return existing;
  const noise=randomStream(83449+x);
  // Displace perpendicular to each segment. A long lateral step is
  // broken by fine serrations but keeps the direction of the discharge.
  function bend(points:Node[],a:Node,b:Node,spread:number,level:number):void {
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const len=Math.hypot(dx,dy);
    if(level<1||len<3.1){points.push(b);return;}
    const step=.28+.44*noise();
    const offset=spread*(noise()-.5)*(noise()>.71?1.66:1);
    const mid:Node=[a[0]+step*dx+dy*offset,a[1]+step*dy-dx*offset];
    bend(points,a,mid,spread*.88,level-1);
    bend(points,mid,b,spread*.84,level-1);
  }
  const spine:Node[]=[[x,y]],limbs:Node[][]=[],twigs:Node[][]=[];
  const end=x>400?-169:53;
  for(const [k,dx] of [[.09,24],[.19,-26],[.32,43],[.39,36],[.53,-18],[.63,29],[.81,-36],[1,0]]) {
    const target:Node=[x+end*k+dx+74*(noise()-.5),y+902*k];
    bend(spine,spine[spine.length-1],target,.39,6);
  }
  for(let i=3;i<spine.length-1;i+=Math.floor(8+noise()*32)){
    const base=spine[i],side=noise()>.52?1:-1;
    const width=(45+207*noise()**2)*side;
    const height=Math.abs(width)*(.21+noise());
    const to:Node=[base[0]+width,base[1]+height];
    const fork:Node[]=[base];
    bend(fork,base,to,.67,6);
    limbs.push(fork);
    for(let j=4;j<fork.length-1;j+=Math.floor(4+noise()*21)){
      const tip=fork[j],ray:Node[]=[tip];
      bend(ray,tip,[tip[0]+side*(14+71*noise()),tip[1]+noise()*81-21],.74,4);
      twigs.push(ray);
    }
  }
  const bolt={spine,limbs,twigs};
  traces.set(x,bolt);
  return bolt;
}

function bolt(p:Pen,t:number,x:number,y:number,duration:number,strength:number):void {
  if(t<=0||t>=duration)return;
  const c=p.ctx,q=t/duration;
  const {spine,limbs,twigs}=channel(x,y);
  const flash=discharge(q)*strength;
  const head=y+910*ease(0,.127,q);
  const main=new Path2D(),branches=new Path2D(),faint=new Path2D();
  function add(points:Node[],path:Path2D) {
    if(points[0][1]>head)return;
    path.moveTo(...points[0]);
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i];
      if(y>head){
        const [u,v]=points[i-1];
        path.lineTo(u+(x-u)*(head-v)/(y-v),head);
        break;
      }
      path.lineTo(x,y);
    }
  }
  add(spine,main);
  for(const twig of twigs)add(twig,faint);
  for(const limb of limbs)add(limb,branches);
  c.save();
  c.globalAlpha*=flash;
  // Keep the cold halo in the cloud bank. The city in front occludes
  // both the channel and the lower discharge.
  p.pool(x-9,y+119,513,474,'#ebeaffbc','#a39be683','#988bcc00');
  p.pool(x-67,head-112,313,239,'#d5cffe92','#9398ff41','#8585cd00');
  c.save();
  c.globalAlpha*=1-.77*ease(.17,.58,q);
  p.line(faint,'#d6d3ffd3',.71);
  p.line(branches,'#ab9cff47',4.06);
  p.line(branches,p.wash(-21,761,'#fffaff','#efeaffef','#f6f1ff80'),1.17);
  c.restore();
  p.line(main,'#8484e622',31.6);
  p.line(main,'#ab9bff43',13.3);
  p.line(main,'#cfcaff9e',5.73);
  p.line(main,p.wash(-27,831,'#fcf4ff','#ffffff','#f2f3fff7','#e5e4ff46'),1.56+flash*1.51);
  if(q<.166)p.pool(x,head,122,49,'#e3e5ff55','#cad6ff00');
  c.restore();
}

/** The front advances relative to the city. Only the windows behind the
 * windward edge go out. The remaining ember glow stays warm against the rain. */
export function thunder(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const surge=ease(1.71,11.41,t);
  const falling=ease(34.61,43.01,t);
  const pan=77*Math.cos(t*.22);
  sky(f,pan*.53,-21);
  const front=-2381+2265*surge+64*Math.sin(t*.51);
  f.blit(3,front,-99+41*Math.cos(t*.24),2536,1246);
  bank(c,f,177+41*t,364+31*Math.sin(.62*t),1698,619,.31*surge,.09);
  for(const [at,x,y,duration,energy] of strikes)bolt(p,t-at,x,y,duration,energy);
  const dy=t<5.75?-86-44*Math.sin(t*.38):t<9.59?-24:t<11.61?-169:t<17.95?-143:16;
  neighbourhood(c,f,-62+pan,dy-227*falling,1.137,1.17*ease(4.45,11.41,t),'dying');
  const flash=lightningEnvelope(t);
  if(flash>0){
    p.ctx.save();p.ctx.globalAlpha*=flash;
    p.pool(315,344,421,787,'#c0bcf82f','#96a8d200');
    p.ctx.restore();
  }
  bank(c,f,262+57*t%1264,841-472*falling,2191,627,.46+surge*.24,-.13);
  bank(c,f,1266+91*Math.cos(t*.47),821-335*falling,1677,724,surge*.37,.06);
}

/** Flecks of roofing slate and loose crimson threads, moving with the wind. */
export function flotsam(p:Pen,t:number):void {
  if(t<5.7)return;
  const rng=randomStream(89627);
  for(let j=0;j<49;j++){
    const z=.61+1.51*rng();
    const x=(rng()*2076+(t-5.71)*z*364)%2076-211;
    const y=57+rng()*1081+88*Math.sin(t*3.34+j*1.77);
    const spin=Math.sin(t*6.77+j*3.66);
    if(x<-60||x>1667)continue;
    p.begin(x,y,z,.26*spin+.11*Math.sin(5.17*t+j));
    p.ctx.globalAlpha*=unit((t-5.71)*.42);
    if(j%6){
      const a=1.68*spin;
      p.fill([-5,0,2,-a,6,0,2.4,a],j%4?'#16101e':'#622b2c');
    }else{
      p.fill([-23,0,-9,-2*spin,7,spin,19,-4*spin,14,1,21,4*spin,7,3*spin,-11,1.24*spin],
        '#82202a','#251119',.76);
      p.line([-22,.1,-12,-1.6*spin,7,spin],'#cf6835',.76);
    }
    p.end();
  }
}
