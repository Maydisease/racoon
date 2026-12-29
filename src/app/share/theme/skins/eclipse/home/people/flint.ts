import {ease,unit} from '../../../../scenery/direction';
import {bloom} from '../../fire';
import {ink,Pen,pigment} from '../../hearth/brush';
import type {Action} from './contact';

/** Two dry strikes. Very short lived fragments fall under gravity, with
 * just one ember visible in the bowl before the last spark dies. */
export function strike(p:Pen,a:Action):void {
  const {h,g}=a;
  if(h.striking>.01) {
    p.begin(h.near.at[0]+10,h.near.at[1]+4,h.striking,-.24+.21*g.flint);
    p.shape('M-15-5L-8-8 2-6 9-1 6 5 10 8 1 10-5 8-13 9Z',
      p.grad(-11,-8,3,11,'#513733','#987366','#2f2329'),ink,1.64);
    p.stroke('M-9-4L2-5 7 0 4 4 8 8M-3 4L2 7M-4 2L0-3',pigment('#e5b383','#fff5bf',g.spark),1.14);
    p.stroke('M-11 5L-2 0 4 1M-6-4L-3-1',ink,1.13);
    p.end();
  }
}

export function sparks(p:Pen,a:Action):void {
  const {g,m}=a;
  for(const at of [-28.96,-26.98]) {
    const v=g.t-at;
    if(v<-.02||v>.88) continue;
    p.begin(...m.sparkAt);
    bloom(p.ctx,0,0,81,1.04*g.spark);
    const fleck=unit(1-Math.max(0,v)*7.2);
    p.begin(0,0,.19+fleck);
    p.ctx.globalAlpha*=g.spark;
    p.shape('M-29-6L-6-4-4-15 0-4 15-16 6-3 23-4 4 2 8 11 1 4-2 19-5 3-22 8-10 0Z','#ffdc70');
    p.oval(1,0,5.5,4.06,'#fffbd5');
    p.end();
    for(let i=0;i<14;i++) {
      const u=v-.0026*i;
      const life=.23+.2*(1+Math.sin(i*5.8));
      if(u<0||u>life)continue;
      const vx=101*Math.cos(i*13.9+at)+19,vy=-61+98*Math.sin(i*7.17);
      const x=vx*u,y=vy*u+286*u*u;
      const tone=pigment('#de3e16','#fffb97',1-u/life);
      p.ctx.save();
      p.ctx.globalAlpha*=1-ease(.42*life,life,u);
      p.line([x-vx*.019,y-(vy+572*u)*.019,x,y],tone,1.67);
      p.end();
    }
    const fade=g.r(at+.24,at+.36,at+.39,at+.87);
    if(fade>.01) {
      bloom(p.ctx,-5,48,23,fade*.63);
      p.begin(-5,48,fade);
      p.oval(0,0,3,1.7,'#ff8c39');
      p.end();
    }
    p.end();
  }
}
