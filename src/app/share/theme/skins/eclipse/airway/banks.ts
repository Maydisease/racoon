import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {reach} from '../../../scenery/direction';
import {Billow,billows,Colour} from '../billows';

// The same opening between the two turbulence cells is visible both ways.
// Some tops stand in front of the tower piers. The centres stay open for
// the taut cable, the launch windows and the last arc of the flock.
const strata:Billow[]=[
  [181,268,203,65],[256,203,97,91],[336,212,123,62],[442,235,143,58,-.07],
  [579,241,139,53,-.08],[692,275,181,33,-.08],[811,284,200,35,-.12],
  [1025,230,183,62,-.08],[1164,216,156,91],[1222,149,92,77],[1375,224,209,76],
  [58,322,150,92,-.13],[221,278,157,102,-.13],[273,277,128,68,-.16],
  [467,309,169,79,-.09],[667,343,208,54,-.12],[977,283,198,66,-.12],
  [1088,296,142,89,-.1],[1238,276,149,115,-.14],[1415,248,181,110,-.19],
  [170,398,223,113,-.33],[411,392,162,106,-.26],[579,364,133,61,-.29],
  [778,417,316,78,-.28],[1154,394,326,104,-.29],[1423,405,193,134,-.3],
];
const evening:Colour[]=[[23,13,32],[41,19,43],[72,25,49],[115,32,46],
  [164,46,45],[217,68,49],[252,112,64],[255,180,83]];
const lit:Colour[]=[[36,22,54],[65,33,67],[106,49,78],[163,69,86],
  [207,94,89],[244,136,91],[255,186,111],[255,242,174]];
const wet:Colour[]=[[13,12,27],[26,20,40],[40,34,52],[56,47,71],
  [73,64,87],[101,88,117],[131,115,137],[175,159,184]];
const clouds=(palette:Colour[])=>crop(c=>billows(c,1586,498,palette,strata,452117,227,135),
  [0,0,1586,498],1.04);
export const scud=clouds(evening);
export const cloudSea=clouds(lit);
export const rainbank=clouds(wet);

/** During the reverse angle the camera flies into a bank, then comes
 * out on the far side looking back at the keeper. Use the same moving
 * cloud plate on both sides of the splice, with a faster near edge. */
export function passage(c:Brush,f:ReelFrame,layer:number) {
  const t=f.seconds-466;
  if(t< -1.31||t>1.54)return;
  c.save();
  const draw=(x:number,y:number,z:number,angle:number,opacity:number)=>{
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.globalAlpha=opacity;
    f.blit(layer,-793*z,-249*z,1586*z,498*z);
    c.restore();
  };
  // Dust scattered between the lit crests fills the thin gaps along
  // their trailing edge. It covers the change of horizon at t=0.
  const haze=reach(t,-.46,-.031,.032,.49);
  if(haze) {
    const fog=c.createLinearGradient(189,0,462,992);
    fog.addColorStop(0,'#ffc894');
    fog.addColorStop(.37,'#be6c64');
    fog.addColorStop(1,'#472c49');
    c.globalAlpha=haze;
    c.fillStyle=fog;
    c.fillRect(0,0,1586,992);
  }
  const air=reach(t,-1.31,-.24,.27,1.54);
  draw(739-1687*t,255-957*t,1.79,-.18,.9*air);
  draw(1185-2137*t,480-1302*t,2.11,-.12,air);
  draw(472-2820*t,836-1532*t,2.36,.14,air);
  draw(1747-3467*t,1135-1734*t,1.91,.17,.83*air);
  c.restore();
}
