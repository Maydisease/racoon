import {ease,reach} from '../../../scenery/direction';
import {offset,Pen,V} from '../hearth/brush';

type Burner={wick:V;angle:number};

/** Follow the last breath of the flame. Each section rises from where
 * the lantern was when it left the glass, then drifts free of the hand. */
export function quench(p:Pen,t:number,sample:(time:number)=>Burner):void {
  const from=31.44,until=32.37,life=.75;
  if(t<=from||t>=until+life)return;
  const start=Math.max(0,t-until),end=Math.min(life,t-from);
  const centers:V[]=[],weights:number[]=[];
  const n=38;
  for(let i=0;i<=n;i++){
    const age=start+(end-start)*i/n,u=age/life,birth=t-age;
    const {wick,angle}=sample(birth);
    // Heat leaves through the uppermost opening of the overturned lamp.
    const [x,y]=offset(wick,-8.1*Math.tanh(3*Math.sin(angle)),-8.7*Math.tanh(3*Math.cos(angle)),angle);
    const fold=Math.sin(u*13.31-t*6.94)+.46*Math.sin(22*u-t*9.7);
    const eddy=Math.cos(19.73*u-t*8.1)+.36*Math.sin(29*u-13.4*t);
    centers.push([x+u*(1+6*u+4.26*fold),y-u*(21-7*u+2.76*eddy)]);
    weights.push(reach(birth,from,31.81,32.07,until)*(1-ease(.33,.87,u))
      *(.19+1.46*u)*(.8+.21*Math.cos(u*23.62-t*7.04)));
  }
  const ribbon=(spread:number,vane:number,tint:string)=>{
    const edge:V[]=[],thread=new Path2D();
    for(let i=0;i<=n;i++){
      const [x,y]=centers[i],w=weights[i];
      const a=centers[Math.max(i-1,0)],b=centers[Math.min(i+1,n)];
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const shift=vane*(1.37+Math.sin(7.8*t-11.5*i/n));
      const high=offset([x,y],0,(shift-spread)*w,angle);
      edge.push(offset([x,y],0,(shift+spread)*w,angle));
      if(!i)thread.moveTo(...high);
      else thread.lineTo(...high);
    }
    for(let j=n;j>=0;j--)thread.lineTo(...edge[j]);
    thread.closePath();
    p.fill(thread,tint);
  };
  p.ctx.save();
  p.ctx.globalAlpha*=reach(t,from,31.83,32.25,until+life);
  ribbon(2.36,0,'#a8a8c721');
  ribbon(.93,0,'#b8b8d538');
  ribbon(.31,.53,'#fcf1d94a');
  ribbon(.17,-1.33,'#e5e0f352');
  ribbon(.12,1.62,'#c6cbe646');
  p.ctx.restore();
}
