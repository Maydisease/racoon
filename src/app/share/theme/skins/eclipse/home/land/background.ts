import {Brush} from '../../../../scenery/paint';
import {ReelFrame} from '../../../../scenery/reel';
import {DawnView,plate,viewOf,vista,wash} from './frame';
import {sky} from './sky';
import {glints} from './city';

const valleyLight=wash('#ffc270','#ff94663d','#ff8f5200');

function rack(c:Brush,f:ReelFrame,x:number,y:number,w:number,h:number,angle:number,opacity:number):void{
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  plate(c,f,2,-w*.5,-h*.5,w,h,opacity);
  c.restore();
}

/** Panorama, distant ridge, river of cloud and the principal city. Exposed
 * corners of a camera move reveal a deeper layer, never the edge of a plate. */
export function valley(c:Brush,f:ReelFrame,view:DawnView={}):void {
  const v=viewOf(view);
  const [x,y]=v.sun;
  const t=f.seconds-466;
  c.save();
  sky(c,f,v);
  c.save();
  vista(c,v,.53);
  f.blit(4);
  c.restore();
  const d=2.46*t+19*Math.sin(t*.105);
  c.save();
  vista(c,v,.72);
  rack(c,f,732+d,843,1871,399,-.125,.67);
  rack(c,f,-241+d,794,1567,397,.157,.76);
  c.restore();
  valleyLight(c,f,x,y+447,973,278,.22+.13*v.rise);
  c.save();
  vista(c,v,1);
  f.blit(5);
  glints(c,f,v.blue);
  c.restore();
  c.save();
  vista(c,v,.81);
  rack(c,f,1134-d*.57,997,2357,491,-.144,.81);
  c.restore();
  c.save();
  vista(c,v,1.051);
  rack(c,f,-364+3.91*t,902,1793,535,.151,.87);
  rack(c,f,1289+3.64*t,1026,1816,481,-.199,.81);
  c.restore();
  c.restore();
}
