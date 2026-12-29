import {randomStream} from '../../../../scenery/paint';
import {ink,mix,Pen,Pigment,V} from '../../hearth/brush';
import type {Base} from './performance';

type Edge=number[];
export type Billow=(u:number,v:number)=>V;

/** Sample the cut edges and their frays only once, in cloth coordinates.
 * A missing thread stays missing at the same spot through every gust. */
export function fray(edge:Edge,seed:number,pitch=10):Edge {
  const dice=randomStream(seed);
  const path:Edge=[];
  for(let i=0;i<edge.length;i+=2) {
    const x=edge[i],y=edge[i+1],a=edge[(i+2)%edge.length],b=edge[(i+3)%edge.length];
    const count=Math.floor(Math.hypot(a-x,b-y)/pitch);
    path.push(x,y);
    for(let j=1;j<count;j++) {
      const k=(j+dice()*.4-.2)/count;
      const z=Math.min(1,x/117);
      path.push(mix(x,a,k)+(dice()-.5)*6*z,mix(y,b,k)+(dice()-.5)*5*z);
    }
  }
  return path;
}

function trace(line:Path2D,cloth:Billow,coords:Edge):void {
  line.moveTo(...cloth(coords[0],coords[1]));
  for(let i=2;i<coords.length;i+=2) line.lineTo(...cloth(coords[i],coords[i+1]));
}

export function lining(p:Pen,cloth:Billow,edge:Edge,cuts:Edge[],fill:Pigment):void {
  const all=new Path2D();
  for(const shape of [edge,...cuts]) {
    trace(all,cloth,shape);
    all.closePath();
  }
  const c=p.ctx;
  c.fillStyle=fill;
  c.fill(all,'evenodd');
  p.line(all,ink,2.78);
  c.save();
  c.clip(all,'evenodd');
}

export function fold(p:Pen,cloth:Billow,color:Pigment,shape:Edge,width?:number):void {
  const all=new Path2D();
  trace(all,cloth,shape);
  if(width)p.line(all,color,width);
  else p.fill(all,color);
}

export function threads(p:Pen,cloth:Billow,a:V,b:V,dx:number,dy:number,n:number,color:Pigment):void {
  const lines=new Path2D();
  for(let i=0;i<n;i++) {
    const f=i/n,length=.66+.31*Math.cos(i*2.17);
    const x=mix(a[0],b[0],f),y=mix(a[1],b[1],f)+Math.cos(i*17)*2.1;
    lines.moveTo(...cloth(x,y));
    lines.lineTo(...cloth(x+dx*length,y+dy*length));
  }
  p.line(lines,color,1.21);
}

/** Fold velocity lags behind the mast. A second, shorter wave catches the
 * light on the reverse side. Both the mantle and the standard share it. */
export function windAt(g:Base,u:number,v:number,full:number):V {
  const {t,wind}=g;
  const f=u/full;
  const phase=t*2.87+.37*Math.sin(t*2.2)-f*7.18-v*.0037;
  const fine=t*5.49-f*14.94+v*.0076;
  const wave=(.53+.6*wind)*f;
  return [(Math.cos(phase)*21+Math.sin(fine)*8)*wave,
    (Math.sin(phase)*48+Math.cos(fine)*14+Math.sin(t*7.66-f*19.6)*4)*wave];
}
