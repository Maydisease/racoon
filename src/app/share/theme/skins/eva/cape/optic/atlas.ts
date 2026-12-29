import {Cel,crop} from '../../../../scenery/paint';
import {Brush,kit} from '../../tram/art';
import {pedestal,canopy,gear} from './drive';
import {shell,bullseye,facet} from './glass';

// Keep the local pivot of each part. The drum and all three gears can
// turn independently on a single prepared sheet, including at reduced DPI.
const w=1740,h=934;
const parts={
  pedestal:[8,6,-380,230,760,638,(c:Brush)=>pedestal(kit(c,4413))],
  top:[8,651,-380,-487,760,274,(c:Brush)=>canopy(kit(c,4158))],
  wheel:[815,6,-143,-143,286,286,(c:Brush)=>gear(kit(c,4161),42,8)],
  pinion:[1114,8,-76,-76,152,152,(c:Brush)=>gear(kit(c,4283),20,6)],
  idler:[1277,6,-57,-57,114,114,(c:Brush)=>gear(kit(c,4371),14,5)],
  drum:[810,313,-280,-282,560,588,shell],
  lens:[1410,6,-154,-154,308,308,bullseye],
  panel:[1401,328,-162,-146,324,292,facet],
} as const;

type Part=keyof typeof parts;
export const hardware=crop(c=>{
  for(const [u,v,x,y,width,height,paint] of Object.values(parts)){
    c.save();
    c.beginPath();
    c.rect(u,v,width,height);
    c.clip();
    c.translate(u-x,v-y);
    paint(c);
    c.restore();
  }
},[0,0,w,h],1.46);

export function place(c:Brush,sheet:Cel,part:Part):void{
  const [u,v,x,y,width,height]=parts[part];
  const sx=sheet.width/w,sy=sheet.height/h;
  c.drawImage(sheet,u*sx,v*sy,width*sx,height*sy,x,y,width,height);
}
