import {aim,sight} from '../../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit} from '../../tram/art';
import {signal} from '../../tram/cape';
import {gull} from '../../tram/flight';
import {seascape,sunset} from '../../tram/water';
import {paperPlane} from '../../letter';
import {enclosure} from './cabinet';
import {hardware} from './atlas';
import {lamp,flare,shaft} from './light';
import {mechanism} from './mechanism';

export const opticLayers=[sunset,enclosure,hardware] as const;

function outside(c:Brush,t:number,lift:number){
  for(let j=0;j<3;j++){
    const x=1061+207*t-121*j;
    const y=147+124*lift-37*t+35*j+29*Math.cos(1.59*t+3*j);
    gull(c,x,y,.96-j*.17,t,1.58*j,1,-.084-.086*Math.sin(1.59*t+3*j),{dusk:true});
  }
  const x=226+481*t;
  gull(c,x,137+118*lift-32*t+46*Math.sin(2.01*t),2.62-.17*t,t,.62,1,-.06+.11*Math.cos(2.01*t),{dusk:true});
  paperPlane(c,556+252*t,271+113*lift-51*t+42*Math.cos(2.2*t),
    67-4.2*t,-.21-.23*Math.sin(2.2*t),.59+.26*Math.sin(1.7*t),.23,false,1);
  const roll=.64+.25*Math.sin(t*2.97);
  paperPlane(c,221+296*t,313+112*lift-63*t+39*Math.sin(2.18*t),
    193-18*t,-.19+.218*Math.cos(2.18*t),roll,.17+.24*Math.cos(2.6*t),true,1,true);
}

/** Flight 5.5–10.5 s. Rise from the escapement to the turning lens.
 * Use film time for the two short flashes and the long reply. */
export function lensRoom(c:Brush,f:ReelFrame,t:number,base:number):void{
  const lift=ease(.15,2.14,t),push=ease(2.03,5.46,t);
  const angle=-1.06+.307*t;
  const power=signal(f.seconds)*(.42+.58*ease(1.25,4.7,t));
  const horizon=329+243*lift+28*push;
  const {path,sun}=seascape(c,f,{weather:'dusk',horizon,layer:base,
    pan:145-48*lift+29*push,wide:2080});
  outside(c,t,lift);
  c.save();
  aim(c,793,496,844-87*lift+23*push,304+194*lift+22*push,1.13-.12*lift+.031*push);
  f.blit(base+1);
  c.restore();
  glow(c,path,sun,321,'#ffbe75',.35,.48);

  const x=sight(f,502-123*lift+47*push,'left',f.panel?218:301)
    +(f.panel?51*(1-lift)+39*(1-2*push):0);
  const y=-217+572*lift+36*push;
  const scale=1.56-.603*lift+.163*push;
  const roll=-.037*(1-lift)+.006*push;
  c.save();
  aim(c,0,0,x,y,scale,roll);
  const b=kit(c),sheet=f.layers[base+2];
  lamp(b,sheet,f.layers[base],angle,power);
  mechanism(b,sheet,angle,power);
  shaft(c,angle,power,t);
  flare(c,angle,power);
  c.restore();
}
