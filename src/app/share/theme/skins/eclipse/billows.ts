import {Brush,randomStream} from '../../scenery/paint';
import {unit} from '../../scenery/direction';
import {turbulence} from './storm';

export type Colour=readonly [number,number,number];
export type Billow=readonly [number,number,number,number,number?];

/** Paint the cloud in two operations. A field of domes gives it volume and
 * the direction of its light. A warped field of short streaks then frays
 * the edge, with a much thinner silver lining on the sunward contour.
 * The expensive part is only done when the location enters the worker. */
export function billows(c:Brush,W:number,H:number,colour:Colour[],masses:Billow[],seed:number,
                        margin:number,fade:number):void{
  const w=c.canvas.width,h=c.canvas.height;
  const sx=w/W,sy=h/H;
  const noise=turbulence(),rand=randomStream(seed);
  const light=new Float32Array(w*h);
  const edge=new Float32Array(w*h).fill(-47);
  const ellipse=(x:number,y:number,rx:number,ry:number,exposure:number)=>{
    const a=Math.max(0,Math.floor((x-rx-41)*sx)),b=Math.min(w,(x+rx+41)*sx);
    const start=Math.max(0,Math.floor((y-ry-41)*sy)),end=Math.min(h,(y+ry+41)*sy);
    const radius=Math.min(rx,ry),k=1/Math.max(3,.26*radius);
    const tilt=.26*(x-W*.4)/W-.11;
    for(let j=start;j<end;j++){
      const v=(j/sy-y)/ry;
      for(let i=a;i<b;i++){
        const u=(i/sx-x)/rx;
        const q=1-u*u-v*v;
        const d=q*radius*.54;
        if(d< -39)continue;
        const at=j*w+i;
        const previous=edge[at];
        const ridge=unit((d+8)*k);
        const shade=.345-.257*v-.128*Math.sqrt(Math.max(0,q))+tilt*u
          +.132*unit(1-d*k)+exposure;
        light[at]=previous< -13?shade:light[at]+(shade-light[at])*ridge*.78;
        edge[at]=Math.max(previous,d);
      }
    }
  };
  for(const [x,y,rx,ry,exposure=0] of masses){
    ellipse(x,y,rx,ry,exposure);
    // Uneven offshoots curl into each other. Only some tips break the outline.
    for(let j=0;j<16;j++){
      const a=(j+rand())*.223-.24;
      const radius=.66+.33*rand();
      const x1=x+Math.cos(a)*rx*radius,y1=y-Math.sin(a)*ry*radius;
      const d=(rx+ry)*(.017+.138*rand());
      const e=exposure-.087+.124*rand();
      ellipse(x1,y1,d*(.94+.81*rand()),d,e);
      if(j%7<3)ellipse(x1+.59*d,y1-.63*d,d*.71,d*.66,e+.042);
    }
  }
  const image=c.createImageData(w,h),data=image.data;
  let p=0;
  for(let j=0;j<h;j++){
    const y=j/sy;
    for(let i=0;i<w;i++,p+=4){
      if(edge[j*w+i]<=-38)continue;
      const x=i/sx;
      const a=x*.014+13,b=y*.018+43;
      const lip=noise(a*.72+3,b*.68+3);
      const steam=noise(a,b);
      const u=a+steam*.54,v=b+lip*.61;
      const flow=noise(u*2.42,v*1.83);
      const crest=noise(u*1.43+.51*flow+18,v*1.69+12);
      const frost=noise(u*4.56+.65*crest,v*4.12+.74*flow);
      const tooth=noise(u*9.81+.62*frost,v*11.4+.81*crest);
      const hair=noise(u*18.6+1.1*tooth,v*29+.9*frost);
      const grain=noise(x*.67-y*.21+frost,y*.61+tooth);
      const xx=Math.min(w-1,Math.max(0,i+sx*(19*lip+10*flow+5*frost+1.72*hair)));
      const yy=Math.min(h-1,Math.max(0,j+sy*(12*steam+6*crest+2.5*tooth)));
      const index=(yy|0)*w+(xx|0);
      const fine=2.68*tooth+1.59*hair+1.18*grain;
      const d=edge[index]+4.3*flow+2.62*frost+fine;
      let opacity=unit(.51+d*.251);
      if(!opacity)continue;
      const surface=light[index];
      const rim=unit(1-Math.abs(d-1)*.132);
      const striation=.091*steam+.088*flow+.11*crest+.059*frost+.036*tooth+.026*hair+.017*grain;
      const near=unit(surface+.22);
      const value=unit(.143+.89*surface+striation+rim*(.112+.24*near)+.032*lip);
      const f=Math.min(colour.length-1.001,value*(colour.length-1));
      const slot=f|0,frac=f-slot;
      const A=colour[slot],B=colour[slot+1];
      const bias=rim*rim*29+fine*1.57;
      data[p]=A[0]+frac*(B[0]-A[0])+bias;
      data[p+1]=A[1]+frac*(B[1]-A[1])+bias;
      data[p+2]=A[2]+frac*(B[2]-A[2])+bias*.64;
      const footprint=unit(Math.min(x,W-x)/margin)*unit((H-y)/fade);
      opacity*=footprint*footprint*(3-2*footprint);
      data[p+3]=255*opacity;
    }
  }
  c.putImageData(image,0,0);
}
