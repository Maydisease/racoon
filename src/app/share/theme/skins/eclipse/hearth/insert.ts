import {ease,reach} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom,flame} from '../fire';
import {ink,mix,Pen,Sign,V} from './brush';
import {lantern} from './lamp';
import {blocking,insertHand,stick,warmFace} from './stage';

/** In both scenes the tip enters through the top, touches the wick and
 * clears the brass lip before moving sideways. Only the direction in which
 * the light travels changes the second time. */
export function splint(p:Pen,f:ReelFrame,progress:number,t:number,
                       mode:'gift'|'take'|'return'):void {
  const {left,right}=blocking(f);
  const receiving=mode==='return';
  const side:Sign=mode==='take'?-1:1;
  const x=side>0?396+left:1190-right;
  const y=715+17*Math.sin(progress*3.1);
  const scale=3.97+.22*Math.sin(progress*3.2);
  const enter=ease(.06,.32,progress);
  const dip=ease(.24,.47,progress);
  const lit=ease(.422,.565,progress);
  const rise=ease(.572,.817,progress);
  const withdraw=ease(.735,1.01,progress);
  const heat=receiving?lit:1;
  const endLight=receiving?1-ease(.55,.82,progress):lit;
  const lid=mode==='gift'?ease(-.085,.185,progress):1;
  const sway=Math.sin(t*5.31)*4;
  const dx=470*(1-enter)+703*withdraw+3*sway;
  // Track the glowing tip over the top of the lock. Release the lift
  // before the dip so contact with the wick is identical on both sides.
  const edge=f.panel ? (side>0?f.panel.left-x:x-f.panel.right) : 0;
  const lift=f.panel ? ease(Math.max(14,edge-171),Math.max(84,edge-36),dx)
    *Math.max(0,400-Math.max(f.view[1]+99,f.panel.top-67)) : 0;
  const dy= -327+306*dip-319*rise+sway-lift;
  const steep=ease(.024,.397,progress)*(1-ease(.68,.969,progress));
  const a=.324+.668*steep-.046*Math.sin(t*4)-lift*.00086;
  const tip:V=[x+side*dx,y+dy];
  const grip:V=[tip[0]+side*581*Math.cos(a),tip[1]-581*Math.sin(a)];
  if(heat>.01) warmFace(p,[x,y-25],3.12,heat*.74);
  if(endLight>.02) warmFace(p,tip,1.43,endLight*.93);
  // Transfer the weight to the rear palm just before the splint touches.
  // The thumb on the brass rim relaxes a fraction later on the way out.
  const brace=reach(progress,.154,.399,.598,.838);
  const settle=reach(progress,.285,.496,.703,.946);
  const heel=scale*38.2;
  insertHand(p,[x+side*(83-6*brace),y+heel-8-4*brace],4.25,side,
    (-.045-.041*brace)*side,'support',.74*heat,false,{near:false,pressure:.59+.39*brace});
  p.begin(x,y,scale,0,side);
  lantern(p,t,heat,lid,mode==='take',()=>{
    const local=(a:V):V=>[(a[0]-x)*side/scale,(a[1]-y)/scale];
    const point=local(tip);
    stick(p,local(grip),point,.91,true);
    p.oval(point[0],point[1],2.19,1.78,ink,'#b64528',.8);
    if(endLight>.002) {
      flame(p.ctx,point[0],point[1],.71,t+.53,.16,endLight,false);
      bloom(p.ctx,point[0],point[1],25,.57*endLight);
    }
  });
  p.end();
  // The arm comes from outside the frame. Its moving grip is drawn after
  // the ribs, as it remains above the lamp throughout the insert.
  insertHand(p,grip,4.91,side>0?-1:1,-side*(.22+.17*steep),'pinch',mix(.67,1,heat),true);
  if(receiving) {
    const shelter=reach(progress,0,.225,.764,1.04);
    insertHand(p,[x-226+23*shelter,y-62+216*(1-shelter)],3.95,1,
      -1.03-.41*shelter,'shield',mix(.24,1,heat),false);
  } else {
    insertHand(p,[x-(96-7*settle)*side,y+heel+1-3*settle],4.43,side,
      (-.152-.043*settle)*side,'support',heat,mode==='take',{near:true,pressure:.46+.46*settle});
  }
}
