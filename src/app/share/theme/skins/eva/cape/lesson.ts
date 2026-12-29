import {aim,blink,Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach,unit} from '../tram/art';
import {crease,foldSheet,Paper} from '../post/folding';
import {hand,finger} from '../post/hands';
import {watchFace} from '../post/watch';
import {portrait,readerArm,pinch,Portrait} from '../post/portrait';
import {paperPlane} from '../letter';
import {keeperSleeve} from './keeper';
import {boards,pageShadow,stick} from './bench';
import {coast,lightStation,seeds} from './coast';
import {shoulders} from './read';

/** A match on the position of the jaw and the thumb. For a moment the
 * father is holding the plane again. The boy is now the older of the
 * pair. His outstretched hand is offering the end of a blue crayon. */
export function teacher(c:Brush,f:ReelFrame,s:number,then:boolean) {
  const t=f.seconds;
  const u=travel(s,0,4.12,.23);
  const room=f.panel?f.panel.left-f.view[0]:0;
  const x=f.panel?f.view[0]+room*.372:sight(f,then?459-42*u:417+67*u,'left',397);
  const y=(then?512-49*u:463+45*u)+(f.panel?81:0);
  const z=(then?1.69+.055*u:1.745+.13*u)*(f.panel?Math.min(.87,room/538):1);
  if(then) {
    c.save();aim(c,789,531,758+53*u,543,1.14+.18*u);f.blit(8);c.restore();
  }else{
    coast(c,f,577+84*u,-287+36*u);
    lightStation(c,f,1334+91*u,642+117*u,1.44+.18*u);
  }
  const k=then?ease(.96,3.91,s):1-ease(.23,3.8,s);
  const a:Portrait={x,y,t,who:then?'father':'son',atmosphere:then?'memory':'evening',pupilY:.19+.53*u,face:1,size:z,strap:!then,
    wind:then?.04:.71,sad:then?.07:.45*(1-u),smile:then?.23+.61*u:.85-.34*u,
    gaze:then?.28-.15*u:.13+.21*u,
    blink:then?blink(s,1.6,3.03):blink(s,.7,2.54),iris:then?-.41+1.2*u:.79-1.04*u,
    speak:then?.34*reach(s,1.13,1.58,1.96,2.36)+.21*reach(s,2.42,2.8,2.91,3.33):
      .19*reach(s,.4,.8,1.14,1.51),light:.41*k};
  portrait(c,a);
  const p:Point=[x+z*(151+109*k),y+z*(214-139*k)+9*Math.sin(t*2.33)];
  if(f.panel) p[1]=Math.min(f.view[1]+f.view[3]-63,f.panel.bottom+161-38*k+7*Math.sin(t*2.41));
  const wrist=readerArm(c,a,p);
  if(then) {
    paperPlane(c,p[0]+58,p[1]-46,241,-.26+.054*Math.cos(t*1.88),-.63-.04*k,.13,true,1);
  } else {
    const theta=2.778+.041*Math.cos(s*2.08);
    // Pass the barrel between the thumb and first knuckle, leaving the
    // short paper-wrapped end visible beyond the palm, above the watch.
    const length=1.38*z;
    stick(c,p[0]+30*z-74*length*Math.cos(theta),
      p[1]-21*z-74*length*Math.sin(theta),.86*z,theta);
  }
  pinch(c,p,z,-.04+.28*k,1,wrist);
  if(then){
    const {oval,rand}=kit(c,75121);
    for(let j=0;j<49;j++){
      const dx=126+rand()*1404+27*Math.sin(1.42*t+j);
      const dy=1011*rand()-51*s+13*Math.cos(t+j);
      oval(dx,dy,1.39+rand()*2.7,1.2+rand()*2.1,'#ffdc91b7');
    }
    glow(c,1037,371,444,'#ffae42',.33);
  } else seeds(c,t,12);
}

/** Two generations of drawings on the bench. The thumb holding down
 * the old page wears the watch. A small hand smooths the new page. */
export function pages(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,k=ease(.13,2.97,s);
  boards(c,f,1.03+.073*k,-8,51*k);
  const left=sight(f,437,'left',f.panel?204:345);
  const right=sight(f,1159,'right',f.panel?215:372);
  const then:Paper={x:left+33*k,y:369+61*k,size:1.79-.231*k,roll:-.18+.077*k,fold:0};
  const now:Paper={x:right+102-164*k,y:937-383*k,size:1.8+.126*k,roll:.29-.168*k,fold:0};
  if(f.panel) {
    const wing=f.panel.left-f.view[0];
    const z=Math.min(1.61,Math.max(1.05,wing/363));
    // Keep both generations of figures and both towers visible at once.
    then.x=f.view[0]+wing*.414+19*k;
    now.x=f.panel.right+wing*.456+51*(1-k);
    then.size=z*(1.09-.09*k);
    now.size=z*(.93+.07*k);
  }
  const a=crease(then,27,244),b=crease(now,437,234);
  const slide=.051*Math.sin(t*1.43);
  pageShadow(c,then);
  hand(c,a,1.37,slide,1,false,true);
  foldSheet(c,f.layers[4],then);
  hand(c,a,1.37,slide,1,true,true);
  pageShadow(c,now);
  hand(c,b,1.1,-.27,-1,false,false);
  foldSheet(c,f.layers[6],now);
  hand(c,b,1.1,-.27,-1,true,false);
  keeperSleeve(c,b,1.1,-.27,-1,false,true);
  stick(c,1532,116,1.57,1.93);
  stick(c,1500,71,1.74,2.861,['#ce3a16','#fa5e2b','#ffab5b','#84162c']);
}

function fingertip(c:Brush,a:Point,scale:number,tilt:number,who:'son'|'keeper') {
  if(who==='keeper') {
    finger(c,a,scale,tilt,-1);keeperSleeve(c,a,scale,tilt,-1,true,true);return;
  }
  finger(c,a,scale,tilt,1);
  // His watch sits below the moving knuckles, in the same coordinate
  // system as the extended finger. Turn it perpendicular to the forearm.
  c.save();c.translate(...a);c.scale(scale,scale);c.rotate(tilt);
  c.translate(-149,305);c.rotate(.32);
  const b=kit(c),{fill,line,wash}=b;
  fill('M-47-21L38-19 42 23-52 19Z',wash(-42,2,43,9,'#472336','#956041','#683429'),'#261d29',3.6);
  line('M-46-15L37-13M-49 13L39 17','#ffc26f',1.74);
  line('M-43-12L-38-12M-36-12L-32-12M-46 10L-40 10M31 13L35 13','#ffd595',1.13);
  watchFace(b,0,0,28);
  c.restore();
}

/** She tries the first fold on her own. It slips open. A longer finger
 * finds the diagonal, she follows it, and the crease finally holds. */
export function instruction(c:Brush,f:ReelFrame,s:number) {
  const u=ease(.28,5.68,s);
  const t=f.seconds,trial=reach(s,.35,1.19,1.34,1.98);
  const settle=ease(4.16,5.53,s);
  boards(c,f,1.23-.09*u,-84+96*u,21);
  const page:Paper={x:662-58*u+(f.panel?341:0),y:507+31*u+4*Math.sin(2.64*t),
    fold:.737*trial+settle,size:(f.panel?2.07:2.49)+.134*u,pitch:-.067+.053*trial,roll:-.167+.11*u};
  if(f.panel) {
    // The diagonal runs to the right edge of the paper. Keep room for
    // both index fingers, including the little failed first attempt.
    const wing=f.view[0]+f.view[2]-f.panel.right;
    page.size=Math.min(page.size,Math.max(1.24,(wing-27)/319));
    page.x=f.view[0]+f.view[2]-page.size*(251+17*u);
  }
  pageShadow(c,page);
  foldSheet(c,f.layers[5],page);
  const [gx,gy]=track(s,[[0,480,296],[.34,434,269],[1.34,436,282],[2.03,444,281],
    [2.97,435,236],[3.41,446,161],[4.19,423,247],[4.96,397,249],[5.57,378,226],[5.91,304,214]]);
  const [ax,ay]=track(s,[[0,-41,391],[1.68,41,344],[2.59,282,129],[3.21,441,148],[4.06,303,32],
    [4.55,312,27],[5.34,332,117],[5.91,166,188]]);
  const teacher=crease(page,ax,ay),girl=crease(page,gx,gy);
  const dash=reach(s,2.87,3.41,4.51,5.16);
  if(dash>.001){
    const m=crease(page,454,148),n=crease(page,310,2);
    c.save();c.globalAlpha*=dash;
    kit(c).line([m[0],m[1],n[0],n[1]],'#c878496d',3.71);c.restore();
  }
  const z=page.size;
  fingertip(c,teacher,z*.739,.29-.18*settle,'son');
  fingertip(c,girl,z*.59,-.11+.24*Math.sin(1.56*s),'keeper');
  glow(c,teacher[0],teacher[1],177,'#fff9cf',.12*dash);
}

export function firstWings(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const a=ease(.21,1.8,s),b=ease(2.03,3.62,s),d=ease(3.87,5.61,s);
  const lift=ease(3.66,6.61,s);
  const size=mix(2.41,1.71,lift)*(f.panel?.81:1);
  boards(c,f,1.09+.156*lift,49-38*lift,91*lift);
  const [x,y]=track(s,[[0,646,545],[1.77,725,485],[3.41,793,451],[4.29,805,508],[6.73,789,429]]);
  const page:Paper={x:x+(f.panel?390:0),y:y-(f.panel?265*ease(1.33,5.52,s):0)+7*Math.sin(2.67*t),
    size,fold:1+a+b+d,yaw:.24*b+.13*Math.sin(t*1.4),pitch:-.12-.98*b+.45*d,
    roll:-.057+.156*a-.13*b-.174*d+.044*Math.sin(t*1.49)};
  if(lift<.91) {
    c.save();c.globalAlpha*=1-ease(.06,.91,lift);
    pageShadow(c,page);c.restore();
  }
  const x0=mix(26,81,lift),x1=mix(415,307,lift);
  const left=crease(page,x0,mix(204,152,b)),right=crease(page,x1,mix(167,153,b));
  const z=size*.631;
  // The child can now make the last three turns herself.
  shoulders(c,left,right,z,-.12-.15*a,.13+.19*lift,()=>foldSheet(c,f.layers[5],page),true);
  if(d<1)glow(c,x+231,y-150,254,'#fff8ba',.29*reach(s,2.1,2.84,2.94,3.41),.29);
}
