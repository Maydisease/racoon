import {ease,reach,unit} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom} from '../fire';
import {ink,joint,mix,offset,Pen,pigment,Sign,V} from './brush';
import {coats,dressed} from './guild';
import {torch} from './torch';
import {climbTime,tread} from './climb';

export {costumes} from './guild';
export {torch} from './torch';

interface Marcher {
  x:number;y:number;h:number;face:Sign;stride:number;pace:number;phase:number;
  style:number;flame:number;time:number;look?:number;
  steps?: readonly [ReturnType<typeof tread>,ReturnType<typeof tread>];
}

/** A carried lamp pivots from the ring in the hand. Its flame leans in the
 * opposite direction, briefly lagging each footfall. */
function lamp(p:Pen,heat:number,t:number,sway:number) {
  const rim=pigment('#b57044','#ffd681',heat);
  const gold=p.wash(26,84,rim,'#8b4228','#44212a','#6e3326');
  if(heat>.001)bloom(p.ctx,0,60,104,.84*heat);
  p.stroke('M-14 41Q-24 1 0 0Q23 1 14 41',ink,4.64);
  p.stroke('M-14 41Q-24 1 0 0Q23 1 14 41',rim,1.62);
  p.oval(0,27,4.36,6.43,'#74402c',ink,1.73);
  p.shape('M-25 42L0 26 25 42 21 78 16 84-16 84-21 78Z',gold,ink,1.97);
  p.shape('M-22 44L21 44 18 76-18 76Z',
    p.wash(43,76,pigment('#331924','#ee812f',heat),pigment('#3d2532','#ffc45e',heat),pigment('#332630','#f99638',heat)),ink,1.89);
  p.oval(-.7,75,12.2,2.14,'#732b1c');
  p.stroke('M-1 74L-1 69',ink,2.84);
  if(heat>.001) {
    p.begin(-1,69,Math.sqrt(heat),-.18*sway+.12*Math.cos(9*t));
    p.pool(0,-6,17,19,'#ffffcfff','#ffde6e96','#ffae4900');
    p.shape('M0 0C-8 0-6-8-2-11Q1-15-.5-20Q12-3 0 0Z','#fffaab');
    p.end();
  }
  p.stroke('M-10 44L-8 76M9 44L8 76M-23 42L23 42M-20 77L20 77',ink,2.45);
  p.stroke('M-8 45L-6 69M10 48L10 67M-21 40L21 40M-19 79L18 79M-2 29L-14 37M4 31L13 37',rim,1.25);
  p.stroke('M-16 47L-19 57M-14 47L-17 62M-5 48L-6 53M17 62L15 73','#ffdf9a9f',1.69);
  p.stroke('M-6 35L-6 36M0 34L0 36M6 35L6 36M-9 81L9 81',ink,1.92);
}

function sleeve(p:Pen,f:ReelFrame,n:number,a:V,b:V,c:V) {
  const upper=p.bone(a,b);
  p.ctx.scale(upper/47,.93);dressed(p,f,n,'upper');p.end();
  const fore=p.bone(b,c);
  p.ctx.scale(fore/48,.91);dressed(p,f,n,'lower');p.end();
}

function marcher(p:Pen,f:ReelFrame,a:Marcher):void {
  const {x,y,h,face,phase,pace,style:n,stride,flame:fire,time:t}=a;
  if(h<.01||x<-h*.42-79||x>1662+h*.42) return;
  const [dark,,rim]=coats[n];
  const z=h/225;
  const bob=-6.2*pace*Math.sin(Math.PI*phase)**2;
  const sway=pace*Math.cos(phase*Math.PI);
  const breathe=Math.sin((1.67+n*.048)*t+1.73*n);
  const notice=Math.sin(1.49*t+.83*n);
  p.begin(x,y,z,0,face);
  p.oval(1,-1,41,5.62,'#120817a1');
  for(const side of [-1,1]) {
    const v=((phase+(side<0?1:0))%2+2)%2;
    const swing=unit(v-1);
    const q=v<1?.5-v:swing*swing*(3-2*swing)-.5;
    const mark=a.steps?.[side===1?1:0];
    const x=mark?(mark.x+side*2-a.x)/z:mix(side*12,stride*q,pace);
    const lift=mark?mark.lift:pace*Math.sin(Math.PI*swing);
    const y=mark?(mark.y-a.y)/z-11*.98-21*lift:-11-21*lift;
    const kx=(x+side*9)*.5+6+16*lift;
    const leg=[side*11,-89+bob,kx,-47+bob,x,y];
    p.line(leg,ink,22.7);
    p.line(leg,side>0?dark:'#34212a',18.15);
    p.line([kx+7,-46+bob,x+6,y-10],rim,1.22);
    p.line([kx+8,-50+bob,kx-4,-45+bob,kx+2,-43+bob,kx-5,-40+bob],ink,1.39);
    p.begin(x,y,.98,mark?mark.angle:lift*(.51-.98*swing));
    dressed(p,f,n,'boot');p.end();
  }
  p.begin(0,bob,1,.027*pace+.006*breathe);
  // The trailing arm counters the gait. The shoulders remain below the
  // throat; only the head tips as a neighbour lights the next brand.
  const loose:V=[45+28*sway,-79-3*notice-4*Math.abs(sway)];
  const turn=1.33-.39*sway-.06*breathe;
  sleeve(p,f,n,[17,-142],[35+14*sway,-110],offset(loose,-11,0,turn));
  p.begin(...loose,.63,turn);dressed(p,f,n,'loose');p.end();
  dressed(p,f,n,'chest');
  const pitch=.079-.147*fire+.037*breathe+.044*sway+.061*notice-(a.look??0);
  p.begin(-1,-163+1.36*breathe,.95+.035*Math.cos(58*n),pitch);
  p.ctx.translate(1,163);
  dressed(p,f,n,'head');
  const closed=reach((t+.73*n)%(3.52+.23*(n%5)),.07,.123,.175,.256);
  if(closed>.001) {
    p.begin(0,0);
    p.ctx.globalAlpha*=closed;
    p.shape('M9-187L25-187 24-179 13-179Z','#de9061');
    p.stroke('M11-184Q15-180 23-183',ink,1.68);
    p.end();
  }
  if(fire>.01) {
    p.begin(0,0);p.ctx.globalAlpha*=fire;
    p.pool(24,-176,29,27,'#fca94a48','#f26d2617','#f0591500');
    p.end();
  }
  p.end();
  const ring=n%3===1;
  const hold:V=[57+3.7*sway+2.2*notice+(ring?5:0),
    -127+6*sway-6.3*(n%3)-11*fire+2.45*breathe+(ring?10:0)];
  const tilt=.18+.087*sway+.03*notice;
  const handAngle=ring?-.38+.08*sway:tilt-.59;
  const size=ring?.75:(.72+.13*(n%2))*6.86/7.5;
  const wrist=offset(hold,-16.8*size,0,handAngle);
  const shoulder:V=[-19,-145+1.21*breathe];
  const elbow=joint(shoulder,wrist,44+2*(n%2),46,.95);
  if(ring) {
    p.begin(...hold,.8,.14*sway+.033*breathe);
    lamp(p,fire,t+n,sway);
    p.end();
  } else {
    const z=.72+.13*(n%2);
    const tip=offset(hold,0,-76*z,tilt);
    torch(p,...tip,z,t+n,fire,tilt);
  }
  sleeve(p,f,n,shoulder,elbow,wrist);
  p.begin(...hold,size,handAngle);dressed(p,f,n,'fist');p.end();
  p.end();p.end();
}

/** Arrival comes from the far end of the ramp. Shrinking each step by
 * the same perspective factor as the body keeps the crowd grounded. */
export function approaching(p:Pen,f:ReelFrame,t:number,front:number,scale:number,light:number):void {
  for(let i=18;i>=0;i--) {
    const row=Math.floor(i/2);
    const lane=i%2;
    const d=row+.42*lane;
    const h=scale*(.96+.067*Math.sin(i*31))/(1+.29*d);
    const x=front+scale*(.59*Math.log1p(.74*d)+.176*lane+.081*Math.sin(i*2.65));
    const y=510+.78*h+lane*.111*h-7*row;
    marcher(p,f,{x,y,h,face:-1,stride:64,pace:.67,phase:t*1.52+d*.27,
      style:(7*i+5)%coats.length,flame:light,time:t});
  }
}

/** The final file streams uphill past the camera. More than one road
 * width is visible, so neighbours pass at different depths and timings. */
export function departing(p:Pen,f:ReelFrame,t:number,u:number):void {
  const clock=climbTime(t);
  for(let i=0;i<30;i++) {
    const row=Math.floor(i/2),lane=i%2;
    const start=.947-.068*row-.028*lane+.011*Math.cos(38*i);
    const travel=.068+.182*Math.pow(unit(1-start),1.53);
    const drift=(lane-.5)*(152+46*Math.sin(13*i)),rise=13*Math.cos(7*i);
    const depth=(v:number)=>1-Math.pow(unit(1-start-travel*v),1.53);
    const trail=(v:number):V=>{
      const q=depth(v);
      return [mix(-84,1257,start+travel*v)+drift*(1-.6*q),mix(954,474,q)+lane*(64-24*q)+rise];
    };
    const [x,y]=trail(u);
    const h=mix(340,77,depth(u))*(1+.12*Math.sin(23*i));
    const light=ease(-.7,.29,u+.16*Math.cos(i));
    const count=7.95+.64*Math.cos(32*i),phase=.53*i;
    marcher(p,f,{x,y,h,face:1,stride:71,pace:.77,phase:clock*count+phase,
      steps:[tread(trail,clock,count,phase+1),tread(trail,clock,count,phase)],
      style:(5*i+7)%coats.length,flame:light,time:t});
  }
}

export function witnesses(p:Pen,f:ReelFrame,t:number,power:number,aisle?:Sign):void {
  for(let i=0;i<8;i++) {
    const j=i+(aisle===-1?5:0);
    const pos=i*166+274+21*Math.sin(j*23);
    const flame=ease(i*.091,.18+i*.091,power);
    const wait=t-(.01+.029*(j%6));
    const look=aisle ? .12+.13*reach(wait,20.69,21.62,23.57,23.91)
      +.08*reach(wait,29.52,30.3,30.56,31.26)+.18*ease(44.31,45.02,wait) : 0;
    // In the belfry the two rear treads are level, unlike the sloping
    // causeway. Their tops project to y = 687 and y = 729 in the hall.
    const floor=aisle?695+((j%3===0)?63:0):791-22*i+36*Math.cos(j);
    marcher(p,f,{x:pos,y:floor,h:290+62*Math.sin(j*72),face:aisle?1:i<4?1:-1,
      stride:60,pace:reach(t,28,30,31,33)*.17,phase:t*.73+j*.54,
      style:(7*j+2)%coats.length,flame,time:t,look});
  }
}
