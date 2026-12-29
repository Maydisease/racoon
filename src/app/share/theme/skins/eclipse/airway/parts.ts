import {Brush,crop} from '../../../scenery/paint';
import {ReelFrame} from '../../../scenery/reel';
import {Plate} from '../citadel/plate';
import {pin,tower} from '../citadel/masonry';
import {basalt,buttress,rust,shaft,slate} from './basalt';
import {drawBell} from './bell';
import {carInside} from './cabin';
import {carShell,trestle,wheel} from './foundry';
import {beacon,ferryFront} from './ferry';
import {Pen} from '../hearth/brush';
import {company} from './pilgrims';
import {votive} from './offerings';

function flyingPier(c:Brush):void {
  const p=new Plate(c,94277);
  shaft(p,0,210,123,1002,basalt);
  tower(p,0,47,129,324,slate);
  pin(p,-7,3,18,296,rust);
  for(const d of [-1,1]) {
    buttress(p,d*62,256,918,46,rust);
    pin(p,d*93,198,19,717,basalt);
    buttress(p,d*31,335,901,33,slate);
  }
  buttress(p,0,491,728,32,basalt);
}

function boats(c:Brush,k:number):void {
  const p=new Pen(c);
  company(c,k===1);
  for(const side of [-1,1]) {
    const x=side===1?112:-92;
    p.line([x,-70,x,-21],'#34112a',4);
    beacon(p,k,x,side===1?-73:-68,.8,1,true);
  }
  ferryFront(c,k,k);
}

type Piece=readonly [number,number,number,number,number,number,(ctx:Brush)=>void,number?];
export const machineryLayout={
  bell:[5,953,-209,-10,418,422,c=>drawBell(c,0,0,1,0,null),1.36],
  wheel:[5,297,-196,-196,392,392,c=>wheel(c,183,48,12),1.65],
  pinion:[1039,462,-102,-102,204,204,c=>wheel(c,91.5,24,8),1.95],
  pawl:[661,754,-69,-69,138,138,c=>wheel(c,61,16,6),2.2],
  pulley:[974,869,-25,-25,50,50,c=>wheel(c,21,16,6),7.2],
  // The lens comes up to 3.46× on the cable car. Leave the window tracery
  // on its own scale, otherwise it blurs relative to the passenger.
  rear:[1179,5,-85,-149,170,206,carInside,2.17],
  front:[661,297,-85,-149,170,206,carShell,2.17],
  span:[5,5,-409,-14,428,104,trestle,2.72],
  skiff:[583,1328,-75,-72,150,100,c=>votive(c,1.05,0)],
  kite:[742,1328,-75,-72,150,100,c=>votive(c,.33,1)],
  cup:[918,1238,-75,-72,150,100,c=>votive(c,1.68,2)],
  galley:[1077,1238,-179,-183,326,252,c=>boats(c,1)],
  barge:[583,1067,-179,-183,326,252,c=>boats(c,2)],
  pier:[1446,462,-111,0,222,1124,flyingPier],
  // Smaller impressions of each hull share unused areas of this sheet.
  // WKWebView otherwise aliases the thin leadwork as it shrinks and rolls.
  galleyMid:[1557,5,-179,-183,326,252,c=>boats(c,1),0.31],
  bargeMid:[1557,93,-179,-183,326,252,c=>boats(c,2),0.31],
  skiffMid:[1343,999,-75,-72,150,100,c=>votive(c,1.05,0),0.55],
  kiteMid:[1343,934,-75,-72,150,100,c=>votive(c,.33,1),0.55],
  cupMid:[1343,869,-75,-72,150,100,c=>votive(c,1.68,2),0.55],
  galleyFar:[918,1145,-179,-183,326,252,c=>boats(c,1),0.098],
  bargeFar:[918,1179,-179,-183,326,252,c=>boats(c,2),0.098],
  skiffFar:[918,1093,-75,-72,150,100,c=>votive(c,1.05,0),0.17],
  kiteFar:[918,1067,-75,-72,150,100,c=>votive(c,.33,1),0.17],
  cupFar:[918,1119,-75,-72,150,100,c=>votive(c,1.68,2),0.17],
} satisfies Record<string,Piece>;

const parts=machineryLayout;
const w=1675,h=1590;
export const machinery=crop((c:Brush)=>{
  for(const [x,y,left,top,width,height,paint,detail=1] of Object.values(parts)){
    c.save();
    c.translate(x,y);
    c.scale(detail,detail);
    c.translate(-left,-top);
    c.beginPath();
    c.rect(left,top,width,height);
    c.clip();
    c.lineJoin='round';
    paint(c);
    c.restore();
  }
},[0,0,w,h],1.45);

// Cutting hundreds of small moving hulls from a large sheet every frame
// forces WKWebView to resample the atlas repeatedly. Keep the impressions at
// their original resolution for this cue, including each distance variant.
function impressions() {
  const pieces=new Map<keyof typeof parts,HTMLCanvasElement>();
  return {
    pieces,
    destroy() {
      pieces.forEach(canvas => canvas.width=0);
      pieces.clear();
    },
  };
}

export function part(c:Brush,f:ReelFrame,name:keyof typeof parts,x=0,y=0,z=1,angle=0):void {
  const layer=f.layers[4],sx=layer.width/w,sy=layer.height/h;
  const [u,v,a,b,width,height,,detail=1]=parts[name];
  const pieces=f.surfaces?.get(impressions)?.pieces;
  let piece=pieces?.get(name);
  if(!piece && pieces) {
    const image=document.createElement('canvas');
    image.width=Math.ceil(width*sx*detail);
    image.height=Math.ceil(height*sy*detail);
    const ctx=image.getContext('2d');
    if(ctx) {
      ctx.drawImage(layer,u*sx,v*sy,width*sx*detail,height*sy*detail,0,0,image.width,image.height);
      pieces.set(name,image);
      piece=image;
    }
  }
  c.save();
  c.translate(x,y);
  if(angle)c.rotate(angle);
  if(z!==1)c.scale(z,z);
  if(piece) c.drawImage(piece,a,b,width,height);
  else c.drawImage(layer,u*sx,v*sy,width*sx*detail,height*sy*detail,a,b,width,height);
  c.restore();
}
