import {crop} from '../../../scenery/paint';
import {aim,sight,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,fract,glow,kit,mix,reach,tau,unit} from '../tram/art';
import {skytrack} from '../tram/ascent';
import {flock,gull,shadow} from '../tram/flight';
import {seascape,turbine} from '../tram/water';
import {train} from '../tram/train';
import {swallow,box} from './letterbox';
import {keeper} from './keeper';
import {asters,coast,landing,lightStation,seeds} from './coast';
import {paperPlane} from '../letter';
import {animateRing} from '../ring';
import {seaShot} from '../direction';

/** Once the carriage passes the curve the temporary track falls away.
 * Break it up behind the last wheels, never under the axles. The last
 * three papers stay above the rail for one more beat. */
function inbound(c:Brush,f:ReelFrame,x:number,y:number,z:number,angle:number,u:number) {
  const t=f.seconds;
  const tip=1531+128*u;
  const travel=-1104*u;
  const p={x,y,size:z,collector:.24,travel,power:1,horizon:y-102,bounce:.39};
  const from=1040-(x+496)/(z*Math.cos(angle));
  skytrack(c,f,p,{tilt:angle,tip,travel,from,car:false,curve:.19,sparks:true});
  c.save();aim(c,x,y,x,y,1,angle);
  train(c,f,1,p);
  const b=kit(c,56018);
  c.save();c.translate(x,y);c.scale(z,z);
  const roll=Math.sin(.012*travel)*.52;
  for(let i=0;i<6;i++){
    const a=-813+i*104;
    b.rect(a,-253+roll,64,87,b.wash(a,-253,a,-166,'#ff954952','#ffbc6178','#7131404f'));
    b.line([a+29,-247,a+29,-171],'#502432',2.13);
    b.line([a,-218,a+61,-218],'#522032',2.82);
    glow(c,a+26,-219,103,'#ffbb55',.43);
  }
  // The tiny blue cap is still in the fifth window.
  b.oval(-366,-218,15,19,'#341e34');
  b.fill([-384,-220,-389,-235,-375,-242,-355,-240,-347,-231,-340,-222],'#274a6a','#241a30',3.51);
  b.line([-385,-224,-349,-225,-341,-222],'#efb554',2.44);
  b.fill([-389,-168,-382,-194,-373,-204,-356,-201,-345,-187,-343,-168],'#ffd28b','#653344',2.67);
  c.restore();
  glow(c,x-1016*z,y-107*z,153*z,'#ffb024',.76);
  glow(c,x-1016*z,y-107*z,76*z,'#fff9b0',.97);
  glow(c,x,y-99*z,79*z,'#ff3c19',.91);
  for(let i=0;i<36;i++){
    const v=fract(t*(.46+b.rand()*.26)+b.rand());
    const px=x+v*814*z,py=y+v*v*(139+b.rand()*371)*z;
    const r=(1-v)*z*(2+b.rand()*10);
    b.fill([px-r,py,px-r*.36,py-r,px+r,py+r*1.96],i%3?'#ffb644':'#fff7c5');
  }
  c.restore();
  for(let i=0;i<7;i++){
    const px=x+z*(287+108*i+27*Math.sin(i+t*1.1));
    const py=y-143*z+z*83*Math.sin(t*2.81-i)+z*164*Math.cos(t-7.14*i);
    c.save();c.translate(px,py);c.scale(-1,1);
    paperPlane(c,0,0,z*(36+11*Math.sin(i*2.51)),.21+.24*Math.sin(t+i),.69*Math.cos(3*t+i*2.13),.08,true);
    c.restore();
  }
}

export const closedBox=crop(c=>box(c,0,0,394,0,0),[-197,-439,392,472],1.31);

export function lastHill(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,-.62,5.42,.24);
  const H=626-71*u;
  coast(c,f,H,-314-96*u,2867);
  for(let i=0;i<5;i++){
    const z=.28/(1+i*.47);
    turbine(c,t,42+108*i+13*i*i+129*u,H+24*z,z,13*i,'dusk');
  }
  const bx=sight(f,1284-143*u,'right',f.panel?199:209);
  const {line}=kit(c);
  const railX=1408-76*u;
  lightStation(c,f,railX,722-117*u,1.59-.78*u,3);
  const x=838-581*u;
  const y=601-387*u;
  const z=.672-.521*u;
  inbound(c,f,x,y,z,.163+.212*u,1.37*u);
  flock(c,t,919-149*u,216-67*u,1.09,9,-1,'dusk');
  const feet=965-154*u;
  const h=496-291*u;
  landing(f,feet,-137+324*u,1.29-.16*u,4);
  // The little mail box was empty when the girl first walked to it.
  const p=bx+.51*h;
  c.save();c.translate(p,feet);c.scale(-.753*h/394,.753*h/394);
  f.blit(11);
  c.restore();
  const lift=ease(1.89,3.96,s);
  const birdX=p-h*(.92*lift+lift*lift*2.7);
  const birdY=feet-.754*h-h*(lift*.83+lift*lift*.39);
  swallow(c,t,birdX,birdY,.343*h/326,s-2.04,-1);
  const gaze=-.24-.22*u;
  const k=1-ease(1.77,3.93,s);
  shadow(c,bx,feet,h);
  keeper(c,t,bx,feet,h,{back:true,action:'wave',facing:-1,turn:.63,look:gaze,progress:k,wind:.92});
  const x0=1037+204*u;
  line([x0-13,feet+53,x0+772,feet+16],'#41293a',5.12);
  line([x0-13,feet+49,x0+772,feet+12],'#ffb055',1.72);
  asters(c,t,-32+68*u,1011,981,1.19,3719);
  asters(c,t,937+43*u,1071,912,1.63,85518);
  seeds(c,t,34,-1);
}

/** The next run at sunrise. Back to the sea wall of the first frame.
 * The carriage is a few lights on the horizon by the time a fresh
 * crayon-striped letter slips over the camera. */
export function nextDay(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,-.32,3.91,.17);
  const h=709+31*u;
  const sky={horizon:h,pan:-231+207*u,wide:2169-552*u,depth:1.13};
  seascape(c,f,{...sky,weather:'day',layer:8});
  const sunset=1-ease(0,1.73,s);
  if(sunset>.001){
    c.save();c.globalAlpha*=sunset;
    seascape(c,f,{...sky,weather:'dusk'});
    c.restore();
  }
  const d=1.051+.189*(1-u);
  const x=1409-151*u;
  const y=326+145*u;
  c.save();aim(c,1250,471,x,y,d,.05*(1-u));
  f.blit(9);
  f.blit(10);
  animateRing(c,{...seaShot(0,0),seconds:t});
  c.restore();
  const near=kit(c,21232);
  for(let i=0;i<111;i++) {
    const q=near.rand(),x=913+near.rand()*884;
    const y=h+q*272;
    const r=(9+35*near.rand())*q;
    near.line([x-r,y,x+15*Math.sin(4*t+i),y+2,x+r,y+3],'#24153864',3.87);
  }
  const span=1-ease(.32,3.61,s);
  const x1=208+544*span;
  const y1=h-31-283*span;
  if(span>.001) {
    c.save();c.globalAlpha*=ease(0,.26,span);
    inbound(c,f,x1,y1,.049+.124*span,-.293,1.37+u*1.33);
    c.restore();
  }
  flock(c,t,267+169*s,238+73*u,1.83,9,1);
  gull(c,-119+289*s,241+171*u+56*Math.sin(t*1.84),1.83-.79*u,t,.92,1,.15*Math.cos(t*1.84)+.067);
  glow(c,653-367*u,455+236*u,375,'#ffae42',sunset*.38);
}

/** Camera-space mask. The wings are almost flat to the lens for
 * 0.7 seconds. At that angle the outer paper edge has dx/dy=2.5.
 * The seam follows a line *inside* that physical edge all the way
 * out of the corners of the frame. */
export function dawn(c:Brush,f:ReelFrame,s:number){
  const u=s-39.32;
  const scale=367+1648*reach(u,-.77,-.29,.24,.76);
  const x=694-4350*u;
  const bank=reach(u,-.73,-.42,.29,.74);
  const angle=-.79-.781*bank;
  const nose=x-.55*scale;
  if(nose>-1281)lastHill(c,f,s-34.82);
  if(nose<1591) {
    c.save();
    if(nose>-1281){
      c.beginPath();c.moveTo(nose+1275,-14);
      c.lineTo(nose,496);c.lineTo(nose+1275,1006);
      c.lineTo(3210,1006);c.lineTo(3210,-14);c.closePath();c.clip();
    }
    nextDay(c,f,s-39.32);
    c.restore();
  }
  if(s<38.5||s>40.08)return;
  c.save();c.translate(x,496-153*u*(1-bank));c.scale(-1,1);
  paperPlane(c,0,0,scale,.17*(1-bank),angle,.51*u*(1-bank),true);
  c.restore();
}
