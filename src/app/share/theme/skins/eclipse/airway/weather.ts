import {Brush, crop, HEIGHT, Painter, randomStream, WIDTH} from '../../../scenery/paint';
import {unit} from '../../../scenery/direction';
import {turbulence} from '../storm';
import {tau} from './brass';
import type {ReelFrame} from '../../../scenery/reel';

export {dawn,vespers} from './firmament';

export {scud,cloudSea,rainbank} from './banks';

const squall = [[6,9,20],[23,21,39],[48,45,65],[111,86,100],[171,155,167]] as const;

/** Heavy windward bank. Only the narrow trailing lip passes the sun. */
function thunderhead(ctx:Brush):void {
  const w=ctx.canvas.width,h=ctx.canvas.height;
  const canvas=ctx.createImageData(w,h);
  const noise=turbulence();
  const stepX=WIDTH/w,stepY=HEIGHT/h;
  let j=0;
  for(let iy=0;iy<h;iy++){
    const y=iy*stepY;
    for(let ix=0;ix<w;ix++){
      const x=ix*stepX;
      const dx=x-531,dy=y-226;
      const d=Math.sqrt(dx*dx+dy*dy)+.01;
      const across=.00618*x+71;
      const rise=y*.0087+.0023*x*.82;
      const broad=noise(across*.44+12,rise*.56+51);
      const back=noise(across*.62,rise*.59);
      const surge=noise(across+back*.33,rise+broad*.41);
      const curl=noise(across+31+broad*.68,rise+83+back*.43);
      const u=across+curl*.24+back*.13;
      const v=rise+surge*.21+broad*.25;
      const cloud=noise(u,v);
      const t=noise(u*2.19+surge*.39,v*2.27+curl*.42);
      const l=noise(u*4.13+.57*t,v*4.47+.48*cloud);
      const k=noise(across*9.67+.58*l+.96*t,rise*10.74+.38*t+cloud);
      const fleck=noise(across*23.25+.61*l,rise*22.89+.82*k);
      const scratch=noise(x*.31+l*2.7,y*.53+x*.36+k*3.17);
      const coarse=.35*broad+.29*back+.28*surge+.32*cloud+.24*t;
      const fine=.14*l+.086*k+.062*fleck+.046*scratch;
      const detail=coarse+fine;
      const edge=Math.min(1,.5+.5*(noise(u-.24*dx/d,v-.24*dy/d)-cloud)+.28*t);
      const lip=1.72-x*.00107-y*.00064+.38*detail+.13*cloud;
      const a=unit(.54+lip*10)*unit((WIDTH-x)/124);
      const rim=Math.max(0,1-Math.abs(lip-.035)*5.9);
      const value=.15+.235*detail+.09*l+.09*k-.07*back+.35*rim+.062*scratch+.16*edge;
      const q=Math.min(3.999,4*unit(value));
      const n=q|0, f=q-n;
      const A=squall[n],B=squall[n+1];
      const soot=1-rim*.07;
      const fire=rim*4;
      canvas.data[j++]=(A[0]+(B[0]-A[0])*f)*soot+fire;
      canvas.data[j++]=(A[1]+(B[1]-A[1])*f)*soot+fire*.71;
      canvas.data[j++]=(A[2]+(B[2]-A[2])*f)*soot+fire*.68;
      canvas.data[j++]=255*a;
    }
  }
  ctx.putImageData(canvas,0,0);
}

export const darkFront:Painter=crop(thunderhead,[0,0,WIDTH,HEIGHT],.89);

const dice=randomStream(730841);
const strands=Array.from({length:139},()=>({
  a:dice()*tau,spread:.003+Math.pow(dice(),2.8)*.093,reach:184+dice()**2*811,
  light:.011+dice()**1.71*.13,beat:1.2+dice()*.29,
}));
// Keep each additive pass within a narrow sector. Compositing the same
// radial wash for each of the 139 wedges serialises WebKit's paint queue.
const rays=Array.from({length:36},(_,i)=>{
  const group=strands.filter(r=>Math.floor(r.a*12/tau)*3+Math.floor(r.light*20)===i);
  const energy=group.reduce((e,q)=>e+q.light,0)/Math.max(group.length,1);
  return {group,energy};
});

/** Fans of light lie behind the cities but catch the uppermost sails. */
export function sunbeams(c:Brush,f:ReelFrame,x:number,y:number,intensity:number,radius=1):void {
  const t=f.seconds;

  c.save();
  c.translate(x,y);
  c.scale(radius,radius);
  c.globalCompositeOperation='lighter';
  const life=c.globalAlpha*intensity;
  const g=c.createRadialGradient(0,0,5,0,0,778);
  g.addColorStop(0,'#fff7d2');
  g.addColorStop(.23,'#ffb865');
  g.addColorStop(.57,'#ff81356e');
  g.addColorStop(1,'#db5c2000');
  c.fillStyle=g;
  for(const {group,energy} of rays) {
    if(!energy)continue;
    let intensity=0;
    c.beginPath();
    for(const b of group){
      const a=b.a+Math.sin(t*.147+b.a*3)*.074;
      const flare=.74+.26*Math.cos(t*b.beat+b.a*13);
      const d=b.reach*flare;
      intensity+=flare;
      c.moveTo(0,0);
      c.lineTo(d*Math.cos(a-b.spread),d*Math.sin(a-b.spread));
      c.lineTo(d*Math.cos(a+b.spread),d*Math.sin(a+b.spread));
      c.closePath();
    }
    c.globalAlpha=Math.min(1,energy*life*intensity/group.length);
    c.fill();
  }
  const g2=c.createRadialGradient(0,0,0,0,0,164);
  g2.addColorStop(0,'#fffee2');
  g2.addColorStop(.14,'#ffd273');
  g2.addColorStop(.35,'#ffbd506b');
  g2.addColorStop(1,'#ffa62200');
  c.globalAlpha=Math.min(.97,life*.8);
  c.fillStyle=g2;
  c.fillRect(-166,-166,332,332);
  // This is still totality. The answer to the bell lights the suspended
  // city, not the disk. Daylight returns only when the two wicks meet.
  c.globalCompositeOperation='source-over';
  c.globalAlpha=1;
  const size=.782;
  c.rotate(.037*Math.sin(.086*t));
  f.blit(8,-310*size,-310*size,620*size,620*size);
  c.restore();
}
