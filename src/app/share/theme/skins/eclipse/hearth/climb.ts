import {ease,unit} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {mix,V} from './brush';
import type {Person,Role} from './figure';

/** All walkers cross the same inclined causeway. A linearly advancing
 * step clock travels a little less ground in each successive stride as
 * the file recedes. Extrapolation lets a shot begin in mid-stride. */
export const climbTime=(t:number)=>(t-40.7)/5.3;
export const uphill=(q:number)=>q*(1+.185*(1-q));
type Trail=(u:number)=>V;

/** Find a footprint in stone coordinates, not relative to a moving hip.
 * Hold that point through stance. During swing lift the heel before
 * moving the toes forward and rolling onto the next patch of stone. */
export function tread(trail:Trail,q:number,count:number,phase:number) {
  const step=q*count+phase;
  const cycle=2*Math.floor(step/2);
  const swing=unit(step-cycle-1);
  const at=(cycle+.5-phase)/count;
  const [x,y]=trail(uphill(at));
  if(!swing)return {x,y,lift:0,angle:0};
  const [dx,dy]=trail(uphill(at+2/count));
  const weight=ease(0,1,swing);
  const arc=Math.sin(Math.PI*swing);
  return {x:mix(x,dx,weight),y:mix(y,dy,weight),
    lift:arc*arc*(1.28-.56*swing),angle:arc*(.57-1.05*swing)};
}

/** The central glass leaves two windows. Track the family through the
 * left one while the bell stays in the right. Both views use the same
 * perspective and the same planted feet as the unobstructed shot. */
export function climb(f:Pick<ReelFrame,'view'|'panel'>,t:number) {
  const q=climbTime(t),u=uphill(q);
  const [left,,width,visibleHeight]=f.view;
  const panel=f.panel;
  const room=panel?panel.left-left:width;
  const fit=panel?Math.max(.44,Math.min(1,room/442)):1;
  // Open the lens a little on a cinema-width screen. Otherwise the
  // top of the bell and the low lamp would leave opposite frame edges.
  const wide=panel?ease(0,114,782-visibleHeight):0;
  const startZoom=1.135-.112*wide,endZoom=1.365-.113*wide;
  // Invert the projected bell position at each end of the dolly.
  // The far edge limits the opening, the glass limits the last stride.
  // A tall crop starts farther along the ramp, so its destination must
  // move with it or the procession would walk backwards up the hill.
  const x0=panel?Math.max(461-66*wide,1244+.47*54-(width-room*.439-96)/startZoom):506;
  const limit=panel?1244+.47*26-(panel.right+Math.min(121,room*.45)-left-room*.524)/endZoom:0;
  const x1=panel?Math.max(x0+78,Math.min(Math.max(668,x0+170),limit)):1045;
  const y0=panel?942-74*wide:959;
  const y1=panel?741:718;
  const height=fit*(panel?mix(311,202,u):mix(379,267,u));
  const zoom=panel?mix(startZoom,endZoom,u):1.182-.147*u;
  const focus=left+room*(.439+.085*u);
  const pan=panel?mix(x0,x1,u)+(793-focus)/zoom:768+38*u;
  const tilt=panel?mix(552-8*wide,509-12*wide,u):517-24*u;
  const parallax=panel?mix(54,26,u):54*(1-u);

  function walker(role:Role) {
    const mother=role==='mother',girl=role==='girl';
    const h=height*(mother?1.34:girl?.94:1);
    const z=h/(mother?609:girl?417:440);
    const boot=mother?1.28:girl?.93:1;
    const count=mother?5.82:girl?7.84:7.14;
    const phase=girl?1.1:mother?.23:0;
    const trail:Trail=v=>{
      const dx=panel?fit*(mother?mix(79,55,v):girl?mix(-117,-91,v):0)
        :mother?99+27*v:girl?-142:0;
      const dy=panel?fit*(mother?-87:girl?-14:0):mother?-93:girl?-11:0;
      return [mix(x0,x1,v)+dx,mix(y0,y1,v)+dy];
    };
    const [x,y]=trail(u);
    const foot=(side:number)=>{
      const sole=tread(trail,q,count,phase+(side>0?1:0));
      const stone:V=[sole.x+side*6,sole.y-side*2];
      const ankle:V=[(stone[0]-x)/z,(stone[1]-y)/z-(23+32*sole.lift)*boot];
      return {ankle,angle:sole.angle,blend:1,stone,lift:sole.lift};
    };
    return {role,t,x,y,height:h,back:true,step:count*q+phase,feet:[foot(1),foot(-1)],
      pace:mother?.69:girl?.79:.74,wind:mother?.59:girl?.57:.93,
      look:mother?.21:girl?0:.4+.35*u,carry:'handle',raise:mother?.42:girl?.71:.46+.32*u} satisfies Person;
  }
  return {u,pan,tilt,zoom,parallax,family:[walker('mother'),walker('girl'),walker('child')]};
}
