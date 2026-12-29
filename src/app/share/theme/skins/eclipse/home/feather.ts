import {ease} from '../../../scenery/direction';
import {track} from '../../../scenery/lens';
import {ink,Pen,pigment,V} from '../hearth/brush';

/** A raven's primary is asymmetrical. The thin, pale rachis splits the
 * narrow leading vane from the softer, cut trailing edge. Passthrough gaps
 * in the outline stay transparent as it tumbles. */
function quill(p:Pen,tilt:number) {
  const blue=pigment('#182038','#5d5381',tilt);
  const edge=pigment('#e18b56','#fff9ba',tilt);
  const path='M-3 0C-17-3-28-4-39-14L-34-9-51-19-45-13Q-71-24-85-38L-88-43-101-53-92-42-112-59Q-120-64-143-83Q-129-81-113-77L-121-80Q-95-74-70-57L-82-61Q-67-58-50-43L-54-50Q-36-42-26-31L-12-19-19-29Q-3-19-3 0Z';
  p.shape(path,p.grad(-48,-9,-28,-51,'#401b2a','#130e1d',blue,'#201327','#100e21','#d27246'),ink,1.39);
  p.clip(path);
  p.shape('M-144-83Q-80-58-3 0L-11 6-79-16-135-53Z','#160f258b');
  for(let j=0;j<46;j++) {
    const k=j/46,x=-5-132*k,y=-3-101*k+26*k*k;
    const w=Math.pow(Math.sin(Math.PI*k),.68);
    const shift=1.35*Math.sin(k*61);
    p.line([x,y,x-19*w,y-5*w+shift,x-31*w,y-8*w+shift],j%4?'#251529':'#ae6b5397',.66);
    p.line([x,y,x-13*w,y-19*w,x-28*w,y-34*w+shift],j%4?'#150d1c':'#977484',.61);
  }
  p.end();
  p.stroke('M-3-1Q-8-14-25-28M-33-36L-49-48M-79-63L-104-76M-122-78L-142-83',edge,1.03);
  p.stroke('M23 21Q-33-35-132-78','#3c1e25',3.37);
  p.stroke('M22.3 20Q-33-35-125-74',edge,1.44);
  p.stroke('M21 18Q15 11 2 2','#ffe9b0',2.7);
  p.stroke('M-4-2Q-18-6-29-4M-1 0Q-20-3-21 1M0 1Q-5-12-14-18M-7-6L-16-10',
    '#1a1021',1.07);
}

export function feather(p:Pen,t:number) {
  if(t<75.77)return;
  const pos:V=track(t,[[75.77,84,-211],[76.43,174,-162],[77.22,226,-152],
    [78.12,192,-89],[78.91,211,-73],[79.63,232,-42],[80.34,222,-19],[81.18,234,-3.7],
    [81.75,232,-2.3],[82.29,231,-1.2],[83.26,230,-.7]]);
  const q=t-75.77;
  const rest=ease(80.77,81.67,t);
  const drift=ease(80.31,83.09,t);
  const turn=(1-rest)*Math.sin(4.73*q+.33*Math.sin(q*4.53));
  const roll=.27+.69*Math.cos(q*3.24)+.19*Math.sin(q*5.66);
  const tilt=.13+.86*Math.pow(.5+.5*Math.sin(q*3.37),2);
  if(pos[1]>-42) {
    p.ctx.save();
    p.ctx.globalAlpha*=ease(-42,-2,pos[1]);
    p.pool(pos[0]-6,0,18,1.12,'#39162aae','#27102300');
    p.ctx.restore();
  }
  p.begin(...pos,.201,-.621+roll*(1-drift)+.042*drift*Math.cos(q*2.16));
  const c=p.ctx;
  c.rotate(.54);
  c.scale(1,(.091+.92*Math.abs(turn))*(1-rest)+.79*rest);
  c.rotate(-.54);
  quill(p,tilt*(1-rest)+.31*rest);
  p.end();
}
