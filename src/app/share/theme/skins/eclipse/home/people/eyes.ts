import {ease,unit} from '../../../../scenery/direction';
import {drawFerry} from '../../airway/ferry';
import {ink,mix,Pen,pigment} from '../../hearth/brush';
import type {Base} from './performance';

const lash='#241014';

/** The lower lid lifts with a smile, even when the eye stays closed.
 * Eyelids clip the two reflections independently of the iris. */
export function eye(p:Pen,g:Base,near:boolean):void {
  const {t,concern,awaken,smile,close,light}=g;
  const side=near?1:-1;
  const show=(1-close)*(.76+.4*awaken-.19*smile+.04*concern);
  const crease=-14.6-7.1*awaken-2.2*concern-1.2*smile+.72*close;
  const inner=crease+3.2-6.6*concern-3*smile;
  const edge=pigment('#af735c','#ffdc8c',light);
  p.begin(near?12:49,near?-1:-3,1,near?-.047:-.085,side);
  if(!near) p.ctx.scale(.55,.88);

  // Plane above the eye falls into shadow under a thick, wind-burnt brow.
  const socket=new Path2D();
  socket.moveTo(-23,1);
  socket.bezierCurveTo(-13,crease+2,-6,crease-7,14,inner);
  socket.lineTo(20,inner+7);
  socket.lineTo(15,2);
  socket.quadraticCurveTo(1,10,-17,7);
  p.fill(socket,p.wash(crease,9,'#522027af','#79342952','#9b412b28'));
  const brow=new Path2D();
  brow.moveTo(-22,crease+6);
  brow.quadraticCurveTo(-16,crease-4,-8,crease-4.5);
  brow.quadraticCurveTo(3,crease-4.5,13,inner-2);
  brow.lineTo(18,inner-4); brow.lineTo(17,inner-1);
  brow.lineTo(19,inner-1);
  brow.quadraticCurveTo(17,inner+6,12,inner+4);
  brow.bezierCurveTo(1,inner+2,-9,crease-4,-22,crease+6);
  p.fill(brow,'#2b1619',ink,.86);
  p.begin(0,crease);
  p.stroke('M-23 6Q-18-3-7-6M-19 3L-15-.4M-17 2L-12-2M-10-1L-6-3','#3a191a',.84);
  p.stroke('M-19 1Q-14-4-7-4M-9-2L-6-3M-4-3L-2-3',pigment('#653333','#ac5532',light),.87);
  if(near) {
    p.stroke('M-9-9L-10-7M-12-5L-10-4-11-2-9-.5-10 3-8 6','#8c4a39',1.14);
    p.stroke('M-9-4L-8-1M-10 1L-8 4',edge,.68);
  }
  p.end();
  p.line([19,inner,16,inner+2,18,inner+2],'#2d1515',.91);
  p.line([13,inner+5,15,inner+8,16,inner+11],'#622726',.78);

  const outY=.7+.98*concern-2.14*smile;
  const inY=1.52-1.25*smile+1.12*close;
  const top=1.3-12.4*show-2.14*smile;
  const low=2.86+5.9*show-2.64*smile;
  const upper=new Path2D();
  upper.moveTo(-16.6,outY);
  upper.bezierCurveTo(-11,top-1.45*show,1,top-3.13*show+close,10,top+3.84*show);
  upper.quadraticCurveTo(14,top+6.14*show,15.7,inY);
  const aperture=new Path2D(upper);
  aperture.quadraticCurveTo(9,low+.92,1,low);
  aperture.quadraticCurveTo(-10,low-.29,-16.6,outY);
  if(show>.042) {
    p.fill(aperture,p.wash(top,low,'#885143','#f1c491','#fff4dc'));
    p.ctx.save(); p.ctx.clip(aperture);
    const dx=side*(3.04+6.54*g.gazeX-.47*awaken+.44*g.flint);
    const dy=-.48+3.78*g.gazeY+1.6*smile;
    p.begin(dx,dy,1-.117*awaken);
    p.oval(0,0,7.69,9,p.wash(-9,9,'#0e0b11','#3b211c','#734125',pigment('#bc7844','#f49e37',light)),ink,1.15);
    iris(p,g);
    p.oval(0,-.68,4.53,6.41,p.wash(-6.7,6,'#110b14','#180e11','#2e131b'));
    const seen=g.r(-11.29,-10.66,-8.6,-5);
    p.stroke('M-6 2Q-5 7-2 7M1 7L2 6M4 6L6 3M-4-6L-5-4','#ffe892ae',.91);
    p.stroke('M-5 3L-4 4M-3 6L-2 5M5 2L4 3M3 7L2 5M0 8L0 6','#d17437',.78);
    if(seen>0) reflectedFerry(p,g,seen,near);
    p.begin(side*mix(2.83,3.61,seen),mix(-3.63,-5.6,seen),1-.5*seen);
    p.oval(0,0,2.04,2.21,'#fff7df');
    p.end();
    p.oval(side*5.61,-2.27-.82*seen,.77-.28*seen,.87-.32*seen,'#fff6d9');
    p.oval(-side*3.68,2.79+1.68*seen,1.02-.39*seen,1.21-.48*seen,edge);
    // First the approaching light, then one more when the wick catches.
    const first=ease(-12,-5,t)*(.35+.54*ease(2,10,t))*(1-seen);
    for(const [x,intensity] of [[3.5,first],[-1.33,g.flame],[1,g.spark]]) {
      if(intensity<.01) continue;
      p.begin(side*x,3.71,.42+.46*intensity,.17*Math.cos(t*12+x));
      p.ctx.globalAlpha*=intensity;
      p.pool(0,-1.2,5.1,5.9,'#ffe36fad','#ff800657','#ff581000');
      p.shape('M0 1Q-3 .5-1-2Q0-3-.7-5Q1-4 1.7-1Q2 1 0 1Z','#ffe48a');
      p.oval(.27,-.45,.68,1.06,'#fff7d3');
      p.end();
    }
    p.end();
    p.end();
    p.line(aperture,'#6a3026',.71);
  }
  p.line(upper,lash,2.27);
  const browFold=new Path2D();
  browFold.moveTo(-16,outY-2.03);
  browFold.bezierCurveTo(-13,top-3,-1,top-5.2,9.2,top+1.05);
  p.line(browFold,'#6b2c27',.97);
  p.line([-21,outY-2,-16,outY,-13,outY-2,-17.6,outY-1],lash,1.27);
  p.line([-18.7,outY+1.6,-15.1,outY,-12.1,outY-2],lash,.87);
  p.line([11,low-1,14.68,inY+1,16.42,inY+.03],'#491b1c',.84);
  if(near) {
    const lidFold=new Path2D();
    lidFold.moveTo(-17,outY+5.27);
    lidFold.quadraticCurveTo(-10,low+5.7,.3,low+2.36);
    lidFold.quadraticCurveTo(7.6,low+2.2,11,low+.33);
    p.line(lidFold,'#7c362c',.84);
    p.line([-17,outY+2,-22,outY+5,-18,outY+3.1],'#652527',.67);
    p.line([-14,outY+6,-18,outY+9.04],'#642529',.65);
    p.line([8,low+4,11,low+1.8,14,inY+4.6],'#682527',.82);
    p.line([-10,low+5,-4,low+4.9,1,low+3.76],edge,.86);
    p.comb([-18,outY+7],[-6,low+4.6],[3.2,-3.5],10,'#662521a0',.52);
    if(g.tear>.01) tear(p,g,low);
  }
  p.end();
}

function tear(p:Pen,g:Base,low:number):void {
  const {t,tear}=g;
  const travel=unit((tear-.37)/.63);
  const gather=unit(tear*3.3)*(1-ease(36.7,40.5,t));
  const end=1-ease(36.71,37.48,t);
  if(gather<=0) return;
  p.ctx.save();
  p.ctx.globalAlpha*=gather;
  p.oval(-6,low-.61,7.62,1.41,'#fff1bcbc');
  p.line([-13,low-1.3,-11,low-.13,-6,low+.16,-2,low-.11],'#fffce8',1.01);
  p.oval(4,low-.94,1.47,.61,'#ffe8a5');
  // The droplet clears the scarf only once the guard has lowered it.
  const x=-10+travel*12.1;
  const y=mix(low+1,48.7,travel);
  if(travel>.01) {
    const track=new Path2D();
    track.moveTo(-10,low);
    track.quadraticCurveTo(-9,low+travel*22,x,y);
    p.line(track,'#ffdf9a5c',1.92);
    p.line(track,'#fffdd367',.62);
  }
  if(end>0) {
    const fall=Math.max(0,t-36.58)**2*137;
    p.ctx.globalAlpha*=end;
    p.begin(x+Math.sin(g.pitch)*fall,y+Math.cos(g.pitch)*fall,.21+.6*unit(tear*3.5)+.12*travel,-g.pitch);
    p.shape('M0-5.7Q4-1 3.4 2C2 6-3 5-3.4 1Q-3.9-2 0-5.7Z','#ffdea798','#7d432b',.65);
    p.stroke('M-2.16-.27Q-2.6 3.2.3 3.32M1.48-1.12L.5-3.12','#fffae2',1.14);
    p.oval(1.53,.12,.61,.76,'#fffef7');
    p.end();
  }
  p.end();
}

/** Amber fibres around the pupil. The tiny light and dark cuts follow the
 * eyeball rather than the lid, including when the guardian looks up. */
function iris(p:Pen,g:Base):void {
  const fibres=new Path2D(),shimmer=new Path2D();
  for(let i=0;i<72;i++) {
    const a=i*Math.PI/36,dx=Math.cos(a),dy=Math.sin(a);
    const inner=.54+.064*Math.cos(35*i),outer=.917+.066*Math.cos(23*i);
    const line=i%3===0?shimmer:fibres;
    line.moveTo(dx*inner*7.6,dy*inner*9);
    line.quadraticCurveTo(5.9*dx-.31*dy,6.82*dy+.31*dx,outer*7.6*dx,outer*9*dy);
  }
  p.line(fibres,'#1b0d1886',.133);
  p.line(shimmer,p.wash(-8,8,'#70292a26','#f4a14648','#ffcf6bab'),.112);
  p.oval(0,-.7,4.89,6.72,'#160f1800','#301316',.27);
  if(g.spark>0) p.pool(0,1,8,8,'#ffba396b','#ff832700');
}

/** The reverse shot uses this very same hull, canopy, pilot lamp and child.
 * The vessel approaches off the bright side of the cornea, and drifts into
 * the existing lower glint as the camera turns towards the real ferry. */
function reflectedFerry(p:Pen,g:Base,seen:number,near:boolean):void {
  const {t,e}=g;
  const approach=e(-11.04,-8.37);
  const pass=e(-8.59,-5);
  const size=(.0072+.036*approach)*(.99-.78*pass);
  const x=mix(4.36,-.15,approach)+3.72*pass;
  const y=1.04+1.48*approach+.92*pass+.24*Math.sin(4*t);
  const c=p.ctx;
  p.begin(0,0,1,0,near?1:-1);
  c.beginPath();c.ellipse(0,0,7.45,8.59,0,0,Math.PI*2);c.clip();
  c.globalAlpha*=seen;
  p.pool(x,y-1,9,8,'#ff773833','#ad382016','#16091700');
  p.begin(x,y,size,-.06+.051*Math.sin(t*2.63)-g.pitch+.048);
  p.pool(-4,-43,237,183,'#ffc35eed','#f069255a','#91241b00');
  p.pool(-132,-46,144,42,'#fff9b750','#ff9e0700');
  p.stroke('M-335-40Q-237-34-138-36M-253-24Q-174-29-104-20M-305-63Q-232-58-145-66',
    '#ffda788f',2.42);
  drawFerry(c,0,0,1,0,508+t,true,1);
  p.stroke('M-125-41Q-81-24 4-24Q68-24 132-42M-108-97L-91-108-50-119-42-129-23-116',
    '#fff2a6',2.14);
  for(const [u,v,s] of [[-92,-68,1.1],[-51,-60,.66],[112,-76,.85],[0,23,.92]]) {
    p.pool(u,v,38*s,28*s,'#fffac788','#ffad2c00');
    p.line([u-16*s,v,u+16*s,v],'#fffed997',1.46);
  }
  p.end();
  // A shallow, arcing sky highlight keeps the reflection on the eye.
  p.stroke('M-7.1-1.5Q-6.7-5.2-3.6-6.9M-5.7-2.9L-5.3-3.6 M4.1 5.9Q5.7 5 6.8 2.1',
    '#ffd991ac',.13);
  p.stroke('M-6.8-.6Q-6.6-2-6.1-2.7M-6.62 .6L-6.7 .05M1.63 6.38L2.5 6.2',
    '#fff4c8ca',.17);
  p.oval(5.1,3.78,.33,.27,'#fff0bc');
  p.oval(-5.7,-1.94,.18,.31,'#fff6cf');
  p.end();
}
