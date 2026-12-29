import {Brush} from '../../../../scenery/paint';
import {ReelFrame} from '../../../../scenery/reel';
import {aim} from '../../../../scenery/lens';
import {unit} from '../../../../scenery/direction';

export interface DawnView {
  /** Independent position on the paper and apparent radius of the sun. */
  sun?:readonly [number,number,number];
  /** 0 at totality, 1 after the moon clears the disc. */
  rise?:number;
  blue?:number;
  /** Displacement of the principal bridge relative to the centre of the paper. */
  dx?:number;
  dy?:number;
  zoom?:number;
  roll?:number;
}

export function viewOf(v:DawnView):Required<DawnView>{
  return {sun:v.sun??[1090,215,91],rise:unit(v.rise??1),blue:unit(v.blue??0),
    dx:v.dx??0,dy:v.dy??0,zoom:Math.max(.05,v.zoom??1),roll:v.roll??0};
}

/** The abutments and the near citadel are the depth reference. As the
 * camera approaches, a ridge halfway to the horizon moves half as far. */
export function vista(c:Brush,v:Required<DawnView>,depth:number):void{
  const z=1+depth*(v.zoom-1);
  aim(c,793,496,793+v.dx*depth,496+v.dy*depth,z,v.roll*depth);
}

export function plate(c:Brush,f:ReelFrame,i:number,x:number,y:number,w:number,h:number,alpha=1):void{
  if(alpha<.002)return;
  c.save();
  c.globalAlpha*=unit(alpha);
  f.blit(i,x,y,w,h);
  c.restore();
}

export function halo(c:Brush,x:number,y:number,w:number,h:number,opacity:number,...colours:string[]):void {
  if(opacity<.002)return;
  c.save();
  c.translate(x,y);
  c.scale(w,h);
  c.globalAlpha*=unit(opacity);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  colours.forEach((col,i)=>g.addColorStop(i/(colours.length-1),col));
  c.fillStyle=g;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

/** These broad washes have no edge detail. Store only the radial colour
 * ramp at full strength. Each exposure still places, stretches and mixes
 * it in the live camera, in the same order as the clouds and the light. */
export function wash(...colours:string[]) {
  const make=()=>{
    const disc=document.createElement('canvas');
    disc.width=disc.height=512;
    const brush=disc.getContext('2d');
    if(!brush)return null;
    halo(brush,256,256,256,256,1,...colours);
    return {disc,destroy(){disc.width=0;}};
  };
  return (c:Brush,f:ReelFrame,x:number,y:number,w:number,h:number,opacity:number)=>{
    if(opacity<.002)return;
    const light=f.surfaces?.get(make);
    if(!light)return halo(c,x,y,w,h,opacity,...colours);
    const alpha=c.globalAlpha;
    c.globalAlpha=alpha*unit(opacity);
    c.drawImage(light.disc,x-w,y-h,2*w,2*h);
    c.globalAlpha=alpha;
  };
}

