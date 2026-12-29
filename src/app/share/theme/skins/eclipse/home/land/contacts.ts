import {ease} from '../../../../scenery/direction';
import {randomStream} from '../../../../scenery/paint';
import {Pen} from '../../hearth/brush';
import {homeMarks,HomePose} from '../people';

const rand=randomStream(135472);
const crumbs=Array.from({length:13},()=>({
  dx:(rand()-.5)*21.3,hop:.52+rand()*.79,delay:rand()*.22,
  weight:.14+.38*rand(),depth:rand()*3.68,
}));

/** Each pane throws a shallow wedge of firelight across the stone. The
 * contact darkens and shortens as the foot ring comes to rest. */
function lamp(p:Pen,t:number,x:number,y:number,width:number,signal:number) {
  const c=p.ctx;
  const down=1-ease(.91,15,y*-1);
  if(!down)return;
  p.begin(x,.61,width/12);
  c.globalAlpha*=down;
  const pulse=.91+.042*Math.cos(t*13.5)+.029*Math.cos(t*18.27);
  p.pool(0,1,19,3.48,'#260d18ed','#32102288','#6b241e00');
  c.save();
  c.globalAlpha*=pulse*signal;
  p.pool(0,3.44,23,6.4,'#ff8732ab','#fc712942','#ff491200');
  p.shape('M-9 0L-22 4-16 7-8 3-5 2ZM-5 2L-9 8 9 8 5 2ZM6 1L13 7 23 6 11 0Z',
    p.wash(0,8,'#ffaf4756','#ffc25f33','#ff791500'));
  p.stroke('M-8 3L-6 2.78M-3 3.74L-1 3.5 3 3.39M4 3.22L7 3.01M-16 4.57L-13 4.34M11 5L14 4.79M-2 5.31L4 5.02',
    '#ffd980b9',.14);
  c.restore();
  p.pool(.37,.14,15.17,1.66,'#110815','#150712dc','#20081900');
  p.oval(0,.13,11.7,.67,'#170b16ac');
  p.end();
}

/** A few loose flakes bounce out from the fresh break, then stay where
 * they landed through the reverse angle and the falling feather. */
export function groundProps(p:Pen,a:HomePose) {
  const t=a.t;
  if(t<22.91)return;
  const m=homeMarks(a),scale=a.height/740;
  lamp(p,t,m.wick[0],m.wick[1]+scale*51,45*scale,m.heat);
  lamp(p,t+60,m.childWick[0],m.childWick[1]+scale*42,36*scale,1);
  if(t<63.1)return;
  const down=ease(63.64,64.64,t);
  const contact=ease(64.31,64.64,t);
  p.begin(m.bread[0],-.41);
  p.ctx.globalAlpha*=down;
  p.pool(0,.52,14.4-2.1*contact,2.7-1.12*contact,'#150714f2','#290d18c0','#48172000');
  p.pool(-.51,-.04,9.47,.88,'#170813ed','#34131cf2','#36152400');
  p.oval(-.14,.22,5.7*contact,.42,'#2b1118e0');
  for(const {dx,hop,delay,weight,depth} of crumbs){
    const z=t-64.4-delay;
    if(z<=0)continue;
    const f=ease(0,.41*hop,z);
    const x=dx*(.72+.73*f);
    const y=depth+.73;
    const h=(1-f)*Math.abs(Math.sin(2.4*Math.PI*f))*hop*2.04;
    p.oval(x+.37,y+.12,weight*1.56,.14,'#34151a9f');
    p.begin(x,y-h,weight*(.68+.32*f),dx+f*4.21);
    p.shape('M-1 .21L-.21-1 .94-.54 1.34 .91-.5 .65Z','#df8d3d','#682d23',.34);
    p.line([-.71,0,0,-.91,.83,-.61],'#ffe9a3',.44);
    p.end();
  }
  p.end();
}
