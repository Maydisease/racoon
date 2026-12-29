import {ink,Pen,pigment} from '../../hearth/brush';
import type {Base} from './performance';

/** A folded wool dust wrap. Its top and bottom are separate hems.
 * The thumb pulls the centre down farther than the knot at the nape. */
export function veil(p:Pen,g:Base):void {
  const {remove,light}=g;
  const k=remove;
  const fold=(u:number)=>Math.max(.56,1-k*(.31+u*.17));
  const y=(x:number,q:number)=>{
    const u=Math.min(1,Math.max(0,(x+63)/114));
    const base=15-8*u+15*Math.sin(u*2.95)-8*u*u;
    const sag=34+31*Math.sin(u*1.79)+9*u;
    return base+k*sag+q*fold(u)*(61+14*u)+1.5*Math.sin(4.6*u+q*6.1);
  };
  const x=(a:number,h:number)=>a-(3+11*k)*h+4.1*Math.sin(h*4.1)+k*(2-a*.08);
  const edge=(q:number,a=-66,b=64)=>{
    const points:number[]=[];
    for(let i=0;i<=28;i++) {
      const v=a+(b-a)*i/28;
      points.push(x(v,q),y(v,q));
    }
    return points;
  };
  const side=(u:number,a:number,b:number)=>{
    const points:number[]=[];
    for(let i=1;i<=13;i++) {
      const v=a+(b-a)*i/13;
      points.push(x(u,v),y(u,v));
    }
    return points;
  };
  const rim=pigment('#af614c','#ffb75f',light);
  const brass=pigment('#6c3730','#c57a42',light);
  const shadow=p.grad(-58,11,61,19,'#271420','#130e16','#38202a','#46252a','#7e3a27');
  const contour=new Path2D();
  const coords=[...edge(0),...side(64,0,1),...edge(1,64,-66),...side(-66,1,0)];
  for(let i=0;i<coords.length;i+=2) contour.lineTo(coords[i],coords[i+1]);
  contour.closePath();
  p.fill(contour,shadow,ink,2.48);
  p.ctx.save(); p.ctx.clip(contour);
  p.weave(0,44+52*k,.92,-.18);
  const crease=(a:number,b:number,from:number,to:number,width:number,col:string)=>{
    const top:number[]=[],bottom:number[]=[];
    for(let i=0;i<=22;i++) {
      const t=i/22;
      const q=from+(to-from)*t+.066*Math.sin(3.45*t);
      const v=a+(b-a)*t;
      const h=width*Math.sin(3.14*t);
      top.push(x(v,q),y(v,q)); bottom.unshift(x(v,q+h),y(v,q+h));
    }
    p.fill([...top,...bottom],col);
  };
  crease(-65,54,.31,.17,.17,'#1b0e199c');
  crease(-32,62,.61,.24,.085,ink);
  crease(-65,24,.28,.59,.133,'#702d2b82');
  crease(-29,58,.68,.39,.11,ink);
  crease(-31,67,.64,.39,.042,brass);
  crease(-64,21,.74,.84,.062,'#733627');
  crease(-16,62,.89,.72,.121,'#160c14c9');
  crease(7,64,.88,.64,.027,brass);
  p.line(edge(.083),ink,1.58);
  p.line(edge(.095),brass,.91);
  p.line(edge(.02,-39,64),rim,1.53);
  p.line(edge(.052,17,61),brass,.75);
  p.line(edge(.93,-52,47),ink,1.42);
  p.line(side(62,.15,.6),rim,1.21);
  for(let a=-59;a<58;a+=6.7) p.line([x(a,.044),y(a,.044),x(a+3.3,.044),y(a+3.3,.044)],'#f6b27394',.78);
  p.comb([-48,y(-48,.28)],[-8,y(-8,.44)],[5,-9],18,'#0e07149e',.79);
  p.comb([14,y(14,.75)],[47,y(47,.49)],[4,-7],14,'#11081293',.81);
  p.end();
  // Small notched brass tab on the hem, where the hand reaches.
  p.begin(x(19,.04),y(19,.04),1,.015-.23*(1-k));
  p.shape('M-6-3Q-2-6 4-4L6 6 2 10-4 8Z',brass,ink,1.27);
  p.stroke('M-4-2L3-3 4 3',rim,.95);
  p.oval(0,2,1.53,1.61,ink,rim,.73);
  p.end();
}
