import {Brush,ReelFrame,ease,glow,kit} from './art';
import {crop} from '../../../scenery/paint';
import {heavens,width,horizon as skyH,height,west as sunX,Weather} from './cloudbanks';

import {farShore,waterPaper,whitecaps} from './seaway';
export {turbine} from './offshore';

export type {Weather} from './cloudbanks';

function seaCel(weather:Weather) {
  return crop(ctx=>{
    const b=kit(ctx,weather==='day'?9513:weather==='rain'?9411:11803);
    heavens(b,weather);
    farShore(kit(ctx,32198),weather);
    waterPaper(b,weather);
  },[0,0,width,height],1);
}
export const day=seaCel('day');
export const storm=seaCel('rain');
export const sunset=seaCel('dusk');

export interface Seascape {
  weather?:Weather;
  horizon:number;
  pan?:number;
  /** Horizontal spread of the cloud plate. */
  wide?:number;
  /** Vertical multiplier, useful for looking up from the rail. */
  tall?:number;
  depth?:number;
  shimmer?:number;
  /** A far island does not move with waves or the camera's near field. */
  layer?:number;
}

/** Clouds and water drift in opposite directions. All animated reflections
 * are anchored to the swells, with a separate narrow path under the sun. */
export function seascape(ctx:Brush,f:ReelFrame,opt:Seascape) {
  const {weather='day',horizon,pan=0,wide:span=2110,tall=1,depth=1,shimmer=1,layer=0}=opt;
  const t=f.seconds,rain=weather==='rain',dusk=weather==='dusk';
  const img=f.layers[layer];
  const x=(1586-span)*.5+pan;
  const h=Math.max(horizon+4,721*tall);
  const waves=Math.max(998-horizon,440*depth);
  const drift=18*Math.sin(.103*t)+12*Math.sin(.31*t);
  const sky=Math.min(-4,Math.max(1590-span,x+drift*.33));
  const water=dusk?sky:Math.min(-4,Math.max(1590-span,x+drift));
  const cut=img.height*skyH/height;
  // A subpixel horizon intersects two filtered edges in a scaled window.
  // Give that row a solid ground under the sky and the water.
  ctx.fillStyle=rain?'#65506a':dusk?'#f9945d':'#d7827a';
  ctx.fillRect(-2,horizon-3,1590,6);
  ctx.drawImage(img,0,0,img.width,cut,sky,horizon-h,span,h+1);
  ctx.drawImage(img,0,cut,img.width,img.height-cut,water,horizon,span,waves);
  const path=sky+sunX*span/width;
  const late=ease(367,595,f.seconds);
  const sun=horizon-(108-32*late)*h/skyH;
  if(dusk){
    const r=h/skyH*37;
    glow(ctx,path,sun,r*6,'#ffbb55',.59);
    glow(ctx,path,sun,r*2.8,'#fff8aa',.93);
    const b=kit(ctx);
    b.oval(path,sun,r,r,'#fffde6');
  }
  if(horizon>=998) return {path,sun};
  whitecaps(kit(ctx),t,weather,water,horizon,span,waves,shimmer);
  return {path,sun};
}
