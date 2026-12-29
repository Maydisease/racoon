import {blink,Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,randomStream,reach,stipplePath} from '../tram/art';
import {Paper,crease,foldSheet,frameLetter} from '../post/folding';
import {finger,hand} from '../post/hands';
import {keeperPortrait,keeperSleeve} from './keeper';
import {coast,lightStation,seeds} from './coast';
import {flock} from '../tram/flight';

export function shoulders(c:Brush,left:Point,right:Point,z:number,r:number,l:number,
  sheet:()=>void,long=false) {
  const palms=(top:boolean)=>{
    hand(c,left,z,l,1,top,false);
    hand(c,right,z,r,-1,top,false);
  };
  palms(false);
  sheet();
  palms(true);
  keeperSleeve(c,left,z,l,1,false,long);
  keeperSleeve(c,right,z,r,-1,false,long);
}

/** The same crease geometry as the first chapter, read in reverse, but
 * smaller palms. The girl recognizes the yellow mark beside the house. */
export function unfold(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const pull=travel(s,0,5.72,.27);
  const a=ease(.09,1.16,s),b=ease(1.33,2.36,s),d=ease(2.54,3.79,s),e=ease(3.93,5.26,s);
  const [x,y]=track(s,[[0,727,624],[1.16,785,554],[2.54,817,478],[3.04,751,495],[4.19,794,517],[5.93,788,489]]);
  coast(c,f,418-421*pull,126-361*pull,2386);
  lightStation(c,f,1416,278-476*pull,.63);
  const page:Paper={
    x,y:y+6*Math.sin(2.6*t),
    fold:4-a-b-d-e,size:1.68+.77*pull,pitch:-.94+.815*b+.1*Math.cos(t*.98),
    roll:.29-.39*a-.13*b+.26*d-.071*e+.035*Math.sin(2.27*t),
    yaw:-.25*(1-a)+.08*Math.sin(1.74*t)};
  if(f.panel) {
    // She has just taken the plane on the right. Keep its nose in the
    // same hand while opening the tail out across the water.
    const limit=f.view[0]+f.view[2];
    const wing=limit-f.panel.right;
    page.x=limit-wing*.53+.48*(x-785);
    page.y+=141*(1-d);
    page.size=Math.min(1.39,Math.max(.92,wing/452))+.13*pull;
    frameLetter(f,page,ease(1.17,4.77,s));
  }
  const left=crease(page,11+37*(1-b),mix(160,229,d));
  const right=crease(page,mix(306,444,ease(.1,1.95,s)),mix(150,221,ease(3.72,5.33,s)));
  const z=page.size*.643;
  shoulders(c,left,right,z,-.24+.36*d,.26-.18*b,()=>foldSheet(c,f.layers[3],page));
}

/** The camera holds the yellow figure and tower long enough to match the
 * colour of the cuff entering from below. The figure in red is familiar
 * to the viewer from the daylight shot at the seawall. */
export function trace(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,lean=travel(s,.04,3.84,.27);
  const press=reach(s,.35,1.03,2.09,2.88);
  const size=3.43+.36*lean;
  const y=443+31*lean;
  const x=sight(f,1126-47*lean,'right',f.panel?213:331);
  const page:Paper={x:x-size*178,y,size,fold:0,pitch:-.077,roll:-.105+.068*lean+.018*Math.cos(t*1.87)};
  coast(c,f,-18,27);
  const left=crease(page,26,206);
  const z=size*.55;
  hand(c,left,z,.223,1,false,false);
  foldSheet(c,f.layers[3],page);
  hand(c,left,z,.223,1,true,false);
  keeperSleeve(c,left,z,.223,1);
  const [u,v]=track(s,[[0,474,341],[.84,425,205],[1.36,425,183],[1.99,431,179],[2.89,369,112],[3.81,341,49]]);
  const spot=crease(page,u,v);
  const p:Point=[spot[0],spot[1]+54*(1-press)];
  glow(c,p[0]+26,p[1]-9,139,'#ffda84',.14*press);
  finger(c,p,z,-.12-.12*lean);
  keeperSleeve(c,p,z,-.12-.12*lean,-1,true);
}

// The fibres are fixed to the paper. Submit the path in page coordinates
// once instead of sending 10,292 drawing commands per frame to WebKit.
let grain:Path2D|undefined;
function paperGrain():Path2D {
  if (!grain) {
    const path=new Path2D();
    stipplePath(path,randomStream(54831),-881,-115,919,247,2573,2.71,-.137);
    grain=path;
  }
  return grain;
}

export function smile(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,k=ease(.33,4.7,s);
  const x=sight(f,945+96*k,'right',f.panel?219:399);
  const y=444+41*k+4*Math.sin(t*2.13);
  const lift=ease(.57,2.2,s),smile=ease(2.33,4.43,s);
  // A caught breath at the drawing, then the first, tentative smile.
  // Her lower lids tighten before her mouth gives in after the blink.
  const hold=reach(s,1.06,1.7,2.41,3.34);
  const inhale=reach(s,.53,.88,1.05,1.57);
  const h=(f.panel?419:566)+109*k;
  const sea=589+125*k;
  coast(c,f,sea,-303-33*k,2781,false);
  flock(c,t,212+173*s,82+81*k,1.21,5,1,'dusk');
  lightStation(c,f,244-178*k,sea+56,1.18-.13*k);
  keeperPortrait(c,t,x,y,h,{action:'read',progress:1,facing:-1,
    turn:.33+.22*lift-.13*smile,look:.237-.445*lift+.092*smile,
    gaze:{x:467-281*lift,y:739-521*lift},wind:.76,
    surprise:.23+.25*inhale-.19*lift,sad:.32+.41*hold-.29*smile,
    smile:.05+.17*ease(1.65,2.47,s)+.72*smile,hold,
    tears:ease(.63,4.79,s),speak:.17*inhale+.17*reach(s,3.09,3.67,3.88,4.67),
    blink:Math.max(blink(s,.61,2.3),.98*reach(s,3.66,3.82,3.92,4.17)),
    target:{x:x-.674*h,y:y+(.661+.298*lift)*h},
    farTarget:{x:x-1.068*h,y:y+(.387+.231*lift)*h},
    held:(ctx,hand)=>{
      // The near thumb always covers the folded edge. Backlighting
      // reveals the crayon silhouettes through the paper, mirrored.
      ctx.save();ctx.translate(hand.x,hand.y);
      ctx.rotate(.194+.158*lift+.025*Math.sin(t*3.9));
      ctx.scale(h/581,h/581);
      const {fill,line,wash,mask}=kit(ctx,54831);
      const page=[-923,-139,-571,-104,-242,-113,22,-91,51,543,-907,488];
      fill(page,wash(-583,-141,48,337,'#fff4ca','#f8d49c','#fbe5bc'),'#501d27',3.3);
      mask(page,()=>{
        ctx.save();ctx.globalAlpha*=.16;
        ctx.scale(-1,1);ctx.drawImage(f.layers[3],-38,-118,961,626);ctx.restore();
        fill([-30,-97,31,-91,58,543,-2,542],'#da3b1c');
        line([-17,-96,9,549],'#ffb53e',8.5);
        line('M-45-107L-16 529M-275-121L-417 491M-929 201L29 96M-926 196L-362-121','#b770415b',2.11);
        ctx.fillStyle='#a7593d36';
        ctx.fill(paperGrain());
      });
      line('M-667-113L-571-104-242-113 21-91','#ffefb2',3.36);
      ctx.restore();
    }});
  seeds(c,t,6);
}
