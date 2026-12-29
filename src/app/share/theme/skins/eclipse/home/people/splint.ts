import {bloom,flame} from '../../fire';
import {ink,Pen,pigment} from '../../hearth/brush';
import type {Action} from './contact';

export function splint(p:Pen,a:Action):void {
  const {m,g}=a;
  if(m.pineLength<.08) return;
  const len=p.bone(m.pinch,m.tip);
  const tail=13*Math.min(1,len/49);
  p.fill([-tail,-2.87,len,-2.17,len+1,2.13,-tail,2.87],
    p.wash(-2.9,2.9,'#ffedaf','#da8c41','#8a4527'),ink,1.17);
  p.line([-tail+.38,-2.24,len-2,-1.02],'#ffe6a2',.79);
  p.line([7,1.06,len*.84,.5],'#984425',.59);
  if(len>11) {
    p.begin(len,0);
    p.shape('M-9-2L-6-1-2-2 2-1 1 1-4 2-8 1Z',pigment('#763826','#ffbe51',m.ember));
    p.stroke('M-9-1L-2-1M-6 1L1 1','#60231a',.76);
    p.end();
  }
  p.end();
  if(m.ember>.004) {
    bloom(p.ctx,...m.tip,87,m.ember*.69);
    flame(p.ctx,...m.tip,.75,g.t+112,.14,m.ember,false);
    p.begin(...m.tip,m.ember,.24*Math.sin(g.t*9.41));
    p.shape('M-2 0Q-8-6-2-12Q1-16-1-20Q4-19 5-9Q5 1-2 0Z','#fffbdb');
    p.end();
  }
}
