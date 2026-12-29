import type {Brush} from '../../../../scenery/paint';
import type {ReelFrame} from '../../../../scenery/reel';
import {ease,unit} from '../../../../scenery/direction';
import {Plate} from '../../citadel/plate';
import {oat} from './flora';
import {halo,plate} from './frame';
import {arras} from './arras';

const spikes=[
  [58,-10,21,.68],[64,-11,15,.52],[107,-11,11,.51],[302,-11,12,.53],
  [416,-11,15,.52],[514,-11,22,.69],[549,-12,24,.67],[575,-20,23,.69],
  [745,-36,46,1.08],[723,-41,32,1.27],[20,12,14,.69],[477,12,18,.81],
];

/** Call inside the actor's camera. The projecting end is x=0. Foot
 * coordinates from x=0 through x=740 are on y=0, free of obstacles. */
export function landing(c:Brush,f:ReelFrame,tide=1):void{
  const t=f.seconds,light=unit(tide);
  c.save();
  c.lineCap='round';
  c.lineJoin='round';
  f.blit(6);
  f.blit(7);
  f.blit(8);
  const m=c.getTransform();
  const close=ease(3.33,5.6,Math.hypot(m.a,m.b));
  if(close && m.f+Math.min(64*m.b,385*m.b)-24*m.d<c.canvas.height) {
    c.save();c.globalAlpha*=close;f.blit(9);c.restore();
  }
  arras(c,t);
  const p=new Plate(c,69435);
  for(const [x,y,h,z] of spikes)oat(p,t,x,y,h,z);
  // At a long focal distance only the upper mouldings are visible.
  // At the other extreme, the pier dissolves into two crossing fog banks.
  if(m.d*583+m.f+Math.min(0,1780*m.b)<c.canvas.height){
    const u=2.3*(t-466)+32*Math.cos(t*.043);
    plate(c,f,2,-1174+u,568,2324,798,.97);
    plate(c,f,2,1342-u,571,2037,648,.91);
    plate(c,f,2,-277+u,663,2189,776,.87);
  }
  glimmer(c,t,light);
  halo(c,260,99,32,34,light*.58,'#ffdd89c2','#ff833432','#ff4c1000');
  halo(c,136,1,343,76,.14+.31*light,'#ffd9708f','#ff973e48','#ff6a1900');
  c.restore();
}

function glimmer(c:Brush,t:number,day:number):void{
  const front=-119+973*day;
  const reflected=ease(.03,.81,day);
  if(reflected<.003)return;
  c.save();
  c.globalCompositeOperation='lighter';
  halo(c,front*.34,5,342,49,.13*reflected,'#fff6c785','#ffbd4e8a','#ff7a1500');
  for(const [i,x] of [31,186,353,481,628,786].entries()){
    const flare=ease(x-151,x,front)*(1-ease(x+17,x+129,front));
    const q=.5+.5*Math.cos(t*.97+1.26*i);
    const y=i===3?23:20;
    const strength=reflected*(.87*flare+.17*q*q*q);
    halo(c,x-3,y,32,29,strength,'#ffeb93ca','#ff911e4a','#ff631200');
    halo(c,x-3,y,53,2.7,.83*strength,'#ffffda','#ffc06163','#ff711500');
  }
  c.restore();
}

