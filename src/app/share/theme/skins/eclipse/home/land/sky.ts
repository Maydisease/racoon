import {ReelFrame} from '../../../../scenery/reel';
import {Brush} from '../../../../scenery/paint';
import {DawnView,plate,vista,wash} from './frame';
import {firmament,sunrise} from './sunrise';

const aureole=wash('#ffbe5500','#ffccb525','#ffa9636e','#ffbc4a00');
const sunlit=wash('#fffccc','#fff8c294','#ffb14500');

export function sky(c:Brush,f:ReelFrame,v:Required<DawnView>):void{
  const t=f.seconds-466,[x,y,r]=v.sun;
  firmament(c,f,v);
  c.save();
  vista(c,v,.12);
  const cloud=-329+1.72*t;
  plate(c,f,0,cloud,-99+7*Math.sin(.17*t),2132,741,.99-.53*v.blue);
  c.restore();
  sunrise(c,f,v);

  c.save();
  vista(c,v,.173);
  const u=2.27*t+7.3*Math.cos(.071*t);
  plate(c,f,1,-491+u,144+28*Math.sin(t*.055),2368,556,.64);
  c.restore();

  c.save();
  vista(c,v,.27);
  const dx=2.86*t+16*Math.sin(.073*t);
  plate(c,f,1,-427+dx,86+8*Math.cos(.023*t),2236,677,.95);
  c.restore();
  if(r>0){
    aureole(c,f,x,y,r*5.43,r*5.94,.54+.16*v.rise);
    sunlit(c,f,x,y,r*2.7,r*2.47,.62*v.rise);
  }
}

