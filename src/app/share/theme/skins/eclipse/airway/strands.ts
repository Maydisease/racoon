import {ease,unit} from '../../../scenery/direction';
import {mix,Pen,pigment,Sign} from '../hearth/brush';
import {cable} from './haul';

// Start at the outside of the lay. The unloaded turns spring apart in pairs,
// alternating above and below the core. The two centre wires fail last.
// time from final parting, radius, break position, kick, stock diameter
const turns=[
  [-5.49, 3.8,-1.36,12.8,.92],[-4.66,-3.64, 3.91,11.2,1.22],
  [-3.14, 2.8, 4.35,14.7,1.41],[-3.08, 3.3, 3.34,12.1,.79],
  [-2.28,-2.43,-5.60,14.8,.88],[-1.65,-1.4,-2.94,8.7,1.52],
  [ -.86, 1.42,-3.28, 9.1,1.1],[-.24,-.67, 2.28, 5.7,.91],
  [ -.03,  .71,-1.91, 4.1,1.33],[0,-.13, .14, 3.92,1.46],
];

/** Both paths run towards the same break point. Keep the original polyline
 * up to the last intact turn, including its motion in the travelling wave. */
export function wireEnd(p:Pen,points:number[],side:Sign,t:number):void {
  const opened=ease(-6.12,-.24,t);
  const last=points.length-2;
  const x=points[last],y=points[last+1];
  const span=Math.hypot(x-points[0],y-points[1]);
  const free=Math.min(18*opened,span*.75);
  if(free<.02){
    cable(p,points,8.9);
    return;
  }
  let i=last-2;
  while(i>0&&Math.hypot(x-points[i],y-points[i+1])<free)i-=2;
  const prev=Math.hypot(x-points[i+2],y-points[i+3]);
  const u=unit((free-prev)/Math.max(.001,Math.hypot(x-points[i],y-points[i+1])-prev));
  const a=mix(points[i+2],points[i],u),b=mix(points[i+3],points[i+1],u);
  const rope=points.slice(0,i+2);
  rope.push(a,b);


  // Separate the jackets while leaving a narrowing load-bearing core.
  const angle=Math.atan2(side*(b-y),side*(a-x));
  p.begin(x,y,1,angle);
  const root=side*free;
  const release=ease(0,.068,t);
  const gauge=mix(11.8,1.45,opened);
  const tail=side*free*.49*release;
  p.line([root,0,tail,0],'#1c101d',gauge);
  p.line([root,0,tail,0],'#8f4930',gauge*.66);
  p.line([root,-.17*gauge,tail,-.17*gauge],'#ffb351',gauge*.13);

  const coil=ease(-6.13,-5.14,t)*ease(0,17,span);
  p.ctx.globalAlpha*=coil;
  for(let j=0;j<turns.length;j++){
    const [at,y0,cut,force,w]=turns[j];
    const since=t-at;
    const wind=ease(-.71,0,since);
    const dt=Math.max(0,since);
    const loose=ease(0,.125+.014*(j%4),dt);
    const after=loose*Math.exp(-3.7*dt)*Math.sin(24*dt);
    const sign=Math.sign(y0);
    const start=root+side*(2.2+1.3*(j%3));
    // The two Béziers share the exact tip and tangent until release.
    // Offset their exposed lengths, so the two torn ends correspond.
    const tip=cut*(.68+.32*opened)+side*(3.7+force*.28+2.8*Math.sin(j*3.81+side))*(loose+.19*after);
    const bend=y0+sign*wind*(1.37+.44*(j%4));
    const drift=loose*(Math.sin(8.3*t+2.8*j+side)*.54+2.25*Math.cos(j*4.64+side));
    const edge=bend+sign*(force-.27*cut*side)*(.59*loose+.34*after)+drift;
    const twist=Math.sin(j*5.1+.74)*1.1;
    const u1=mix(start,tip,.46),v1=y0+twist*1.39;
    const u2=tip+side*(4.2-1.9*loose),v2=mix(bend+side*twist,edge-sign*force*.12+twist*2.3,loose);
    const ribbon=(r:number,shift=0)=>{
      const end=r*(1-loose*.94);
      const path=new Path2D();
      path.moveTo(start,y0*.81-r+shift);
      path.bezierCurveTo(u1,v1-r+shift,u2,v2-r*.71+shift,tip,edge-end);
      path.lineTo(tip,edge+end);
      path.bezierCurveTo(u2,v2+r*.71+shift,u1,v1+r+shift,start,y0*.81+r+shift);
      path.closePath();
      return path;
    };
    // The narrow broken edge catches light for a few frames. Taper the
    // copper and its ink contour together, with no round cap at the join.
    const glint=ease(-.18,.014,since)*(1-ease(.031,.32,since));
    const hue=pigment(j%3===0?'#cf814e':'#f4c482','#fff4c8',glint);
    p.fill(ribbon(.61*w+.38),'#1b0f1d');
    p.fill(ribbon(.51*w),j%3===0?'#8d3d30':'#a9693c');
    p.fill(ribbon((.157+.24*glint)*w,-.2*w),hue);
  }
  p.end();
  cable(p,rope,8.9);
}
