import {ease,reach} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom} from '../fire';
import {ruins} from './arch';
import {lerp,offset,Pen,V} from './brush';
import {climb} from './climb';
import {drawBody,locate} from './figure';
import {departing,torch,witnesses} from './crowd';
import {blocking,insertHand,lens} from './stage';

/** Tilting the brands brings the tips together. Solve the grips from those
 * contact points so no flame leaps a gap between the two neighbours. */
function relay(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const first=reach(t,36.43,37.28,37.63,38.43);
  const second=reach(t,38.14,39.12,39.48,40.46);
  const rise=ease(39.55,40.69,t);
  const light1=ease(37.26,37.66,t);
  const light2=ease(39.11,39.5,t);
  lens(p,881,524,1.35-.24*rise);
  ruins(p,f,t);
  p.end();
  witnesses(p,f,t,.09+.79*ease(36.7,40.96,t));
  const contact1:V=[435+.63*left,293];
  const contact2:V=[1157-.63*right,271];
  // Pin opposing edges of the cloth, rather than coincident shafts.
  // The receiving bundle dips just into the hot face of the source.
  const a=.17+.19*first,b=-.73*first+.72*second-.13*rise,d=-.19-.24*second;
  const outer=4.77,centre=5.19;
  const meet=(at:V,width:number,angle:number)=>offset(at,-12.87*width,13*Math.abs(width),angle);
  const tips:V[]=[
    lerp([291+left,393-110*rise],meet(contact1,outer,a),first),
    lerp(lerp([797,355-61*rise],meet(contact1,-centre,b),first),meet(contact2,centre,b),second),
    lerp([1333-right,432-137*rise],meet(contact2,-outer,d),second),
  ];
  for(const i of [0,2,1]) {
    const tip=tips[i];
    const heat=i===0?1:i===1?light1:light2;
    const angle=[a,b,d][i];
    const length=i===1?centre:outer;
    const hand=offset(tip,0,78*length,angle);
    torch(p,...tip,length,t+i*.62,heat,angle);
    insertHand(p,hand,4.35,i===2?-1:1,i===2?.88:-.78,'grasp',.47+.53*heat,i!==0,
      {radius:6.86*length,tilt:angle,pressure:.72+.26*(i===0?first:i===1?first+second:second)});
  }
  bloom(p.ctx,...contact1,257,.62*first*light1);
  bloom(p.ctx,...contact2,257,.64*second*light2);
}

function ascent(p:Pen,f:ReelFrame,t:number):void {
  const {u,pan,tilt,zoom,parallax,family}=climb(f,t);
  lens(p,pan,tilt,zoom);
  ruins(p,f,t,parallax);
  departing(p,f,t,u);
  for(const a of family) {
    // A swinging lantern sweeps the tread just ahead of its carrier.
    const rig=locate(a);
    const wick=rig.world(rig.wick);
    const h=a.height;
    p.pool(wick[0],a.y,h*.36,h*.084,'#ffba534d','#fb751e24','#ff650e00');
    p.pool(a.x,a.y-3,h*.37,h*.049,'#0b0810cd','#1109107e','#110b1600');
    // A lifted boot leaves a wider, fainter shadow on the paving.
    for(const {stone,lift} of a.feet) {
      p.begin(...stone,rig.s*rig.shoe);
      p.ctx.globalAlpha*=1-.81*lift;
      p.pool(9-12*lift,0,47+19*lift,6+9*lift,'#0a050efa','#130914ae','#11091600');
      p.end();
    }
    drawBody(p,rig);
    if(a.role==='child')bloom(p.ctx,...wick,h*.38,.37);
  }
  f.blit(2);
  p.end();
}

export function onward(p:Pen,f:ReelFrame,t:number):void {
  if(t<40.7) relay(p,f,t);
  else ascent(p,f,t);
}
