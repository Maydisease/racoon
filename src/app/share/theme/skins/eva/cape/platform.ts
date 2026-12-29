import {track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,kit,reach,unit} from '../tram/art';
import {airMail} from '../tram/ascent';
import {courier} from '../tram/boy';
import {bridge} from '../tram/bridge';
import {flock,shadow} from '../tram/flight';
import {meadow} from '../tram/summit';
import {train} from '../tram/train';
import {paperPlane} from '../letter';
import {keeper} from './keeper';
import {coast,lightStation,seeds} from './coast';
import {mailbox,swallow} from './letterbox';

export function cottagePath(ctx:Brush,x:number,y:number,z:number) {
  const b=kit(ctx,7084);
  const {line,fill,wash,stipple,rand}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(z,z);
  // The last bend joins the red door and the foreground path over the
  // rock shelf. Every riser follows the changing width of the footpath.
  const road='M-224-1Q-213 17-168 34C-102 57-70 69-123 139L-61 186-311 184-161 123Q-119 84-177 56L-238 15Z';
  fill(road,wash(-221,5,-125,133,'#e8a565','#f8c278','#be754a'),'#603c43',1.11);
  b.mask(road,()=>{
    for(let j=0;j<14;j++){
      const yy=6+j*6;
      line([-245,yy,-93,yy+1.56],j%2?'#8b5144':'#ffdf9f',1.77);
    }
    stipple(-224,3,157,166,576,'#8f524fa2',1.9);
  });
  for(let j=0;j<9;j++){
    const x=-209+97*Math.sin(j*.23),y=4+j*11.7;
    line([x,y,x,y-11],'#40273a',1.71);
    const next=-209+97*Math.sin((j+1)*.23);
    line([x,y-9,next,y+3],'#6f3c35',1.41);
  }
  for(let i=0;i<138;i++){
    const x=-255+rand()*202,y=18+rand()*106;
    if(Math.abs(x-(-193+73*Math.sin(y*.022)))<41) continue;
    line([x,y,x+4,y-3],i%3===0?'#e6a33b':'#637139',3.1);
  }
  ctx.restore();
}

interface Layers {cape:number;rail:number;grass:number}

/** The same take follows the arriving car, the step down and the first
 * glance across the field. At s=0 only the worker's sheet order changes. */
export function platform(c:Brush,f:ReelFrame,s:number,layers:Layers) {
  const t=f.seconds;
  const approach=travel(s,-7.91,-3.32,.24);
  const step=travel(s,-3.61,.11,.26);
  const k=travel(s,.38,5.84,.37);
  const sea=462-17*approach+36*step+23*k;
  coast(c,f,sea,-177+35*approach+6*step-126*k,2110);
  const tx=1260-37*approach-4*step+211*k,ty=582+64*approach+13*step-81*k;
  const z=1.26+.19*approach+.035*step+.56*k;
  lightStation(c,f,tx,ty,z,layers.cape);
  cottagePath(c,tx,ty,z);
  const stop=1-(1-unit((s+7.8)/2.99))**2;
  const shift=421*ease(-3.21,-.02,s);
  const p={x:86+537*stop-shift-509*ease(.43,3.1,s),y:801+7*approach,size:1.34,
    horizon:318,travel:537*stop,doors:ease(-4.72,-3.76,s)-ease(.32,1.04,s),
    power:1,collector:.26,passenger:s< -5.56};
  if(s< -1.18)bridge(c,f,p,{wire:false,bars:false,poles:false});
  kit(c).line([0,704-38*k,1036-113*k,680-53*k],'#493542',12);
  // Preserve the collector phase as the old 44-second reel changes over.
  if(s<3.19)train(c,f,layers.rail,p,s+44);
  meadow(c,f,-57-108*stop-157*step-74*k,511-27*k,1.02+.084*step,layers.grass);
  const bx=1066+22*k+67*(1-step)+(f.panel?106:0),bh=88+49*k-13*(1-step);
  const foot=682-18*k+6*(1-step);
  mailbox(c,bx,foot,bh*.81,0,t,f.layers[6]);
  swallow(c,t,bx-2,foot-.807*bh,.081+.039*k,s-10.41,1);
  keeper(c,t,bx+.39*bh,foot,bh,{look:.11,turn:.19,wind:.72,sad:.34});
  if(s> -3.6){
    const hero=travel(s,.68,5.94,.16);
    const emerged=ease(-3.57,-2.64,s);
    const h=238+39*emerged-63*hero;
    const x=423+17*Math.sin(step*Math.PI)+403*hero-74*k-(f.panel?309*hero:0);
    const y=716+68*emerged-85*hero-19*k;
    c.save();
    c.globalAlpha*=ease(-3.59,-3.11,s);
    shadow(c,x,y,h);
    courier(c,t,x,y,h,{evening:true,smile:.54,bag:true,pace:shift/264+emerged*.26+(f.panel?.61:1.64)*hero,
      motion:reach(s,-3.6,-3.03,-.99,-.12)+reach(s,.7,1.56,4.2,5.94),
      step:reach(s,-3.52,-3.04,-2.83,-2.37),
      gaze:-.13-.12*ease(-1.57,-.17,s)+.3*ease(.4,4.56,s),wind:.63+.09*step});
    c.restore();
  }
  // The last column clears the station. Only one of the planes banks
  // back against the current, staying with the two children.
  if(s< -1.72){
    const gone=ease(-5.01,-1.72,s);
    const mail={x:-98+1880*gone,y:188-141*gone,end:1654+1880*gone,top:114-56*gone,
      radius:156,size:73,n:24,advance:.147,turns:1.26};
    airMail(c,s+44,false,mail);
    airMail(c,s+44,true,mail);
  }
  if(s> -5.52) {
    const [u,v]=track(s,[[-5.52,-191,246],[-3.6,579,217],[-1.52,932,253],[0,1278,133],
      [1.22,1453,159],[2.11,1451,239],[3.23,1232,281],[4.61,911,154],[6.21,431,173]]);
    paperPlane(c,u,v,89-51*step+59*k,.09+.53*Math.sin(1.76*s),1.16+.71*Math.sin(s*2.46),
      .08+2.82*ease(.38,2.69,s),true,1);
  }
  flock(c,t,309+93*s,134-19*s,1.77,6,1,'dusk');
  seeds(c,t,11);
}
