import {blink,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,reach,unit} from '../tram/art';
import {flock,shadow} from '../tram/flight';
import {signal} from '../tram/cape';
import {paperPlane} from '../letter';
import {keeper,keeperPose,keeperRelease,KeeperOptions} from './keeper';
import {son} from './son';
import {asters,coast,landing,lightStation,seeds,windfarm} from './coast';
import {groundBag} from './delivery';

function grip(c:Brush,q:{x:number;y:number},h:number,angle=-.29,bank=-.54) {
  paperPlane(c,q.x+.023*h,q.y-.012*h,.154*h,angle,bank,.12,true,1,true);
}

/** Inhale, hold, look towards the lantern. The same hand position starts
 * the throw. The wind works from the peak of the hood to the braid. */
export function lift(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,0,4.04,.24);
  const horizon=628+74*u;
  coast(c,f,horizon,-348-37*u,2568);
  lightStation(c,f,1471+114*u,horizon+96,1.91);
  const h=f.panel?1478-298*u:1988-393*u;
  const x=sight(f,f.panel?156+43*u:706-55*u,'left',f.panel?102:416);
  const y=h+51-8*u;
  const progress=unit((s-.49)/2.96);
  const tip=ease(.48,3.11,s);
  const option:KeeperOptions={action:'lift',progress,facing:1,turn:.33-.24*tip,wind:.53+.34*tip,
    blink:blink(s,.46,2.2),smile:.23+.42*ease(2.16,3.96,s),
    surprise:.38*(1-tip),speak:.28*reach(s,1.72,2.22,2.61,3.23),
    held:(ctx,h0)=>grip(ctx,h0,h,.24-.53*tip,-.76+.22*tip)};
  const m=keeperPose(t,x,y,h,option);
  option.gaze={x:mix(m.hand.x,1369,tip),y:mix(m.hand.y,163,tip)};
  keeper(c,t,x,y,h,option);
  const power=reach(s,2.41,3.1,3.14,3.77);
  glow(c,m.hand.x+.116*h,m.hand.y-.061*h,92,'#ffcc52',power*.63,.173);
  glow(c,m.hand.x+.116*h,m.hand.y-.061*h,32,'#fff3b8',power*.41);
  seeds(c,t,21);
}

/** Two short flashes and a long one. The lighthouse is lit from the
 * same absolute clock as the window that first called the boy out. */
export function count(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,z=1.54+.12*ease(0,3.54,s);
  const k=signal(t),u=s/3.6;
  const h=492-21*u,x=sight(f,491-17*u,'left',132),y=786+7*u;
  const horizon=586-31*u;
  coast(c,f,horizon,-321+52*u,2368);
  lightStation(c,f,1361-43*u,713-24*u,z);
  flock(c,t,1225-133*s,116+18*s,1.73,6,-1,'dusk');
  landing(f,y,14+84*u,1.09);
  const bx=x-213,by=y-13;
  shadow(c,bx,by,h*1.27);
  son(c,t,bx,by,h*1.27,{action:'watch',progress:.59+.32*u,wind:.79,smile:.72,
    look:-.07-.18*u+.066*k});
  groundBag(c,bx-86,by+24,1.27*h);
  shadow(c,x,y,h);
  keeper(c,t,x,y,h,{action:'lift',progress:1,facing:1,turn:.095,wind:.79,
    look:-.3-.081*ease(2.6,3.5,s),smile:.5,
    held:(ctx,q)=>grip(ctx,q,h)});
  asters(c,t,-34+31*u,1008,715,1.52);
  asters(c,t,1181+31*u,1026,508,1.69,217);
  seeds(c,t,18);
  glow(c,x+92,y-433,71,'#ffd46a',k*.51,.12);
}

const start=.302,span=1.91;
export const release=start+span*keeperRelease;
export function departure(t:number,s:number,x:number,y:number,h:number) {
  const p=unit((s-start)/span);
  const opt:KeeperOptions={facing:1,action:'throw',progress:p,turn:.095,wind:.79,smile:.34+.36*ease(.54,.89,p),
    speak:.27*reach(p,.28,.54,.69,.86),blink:blink(s,.72,2.32)};
  const dt=Math.max(0,s-release);
  const mark=keeperPose(t-dt,x,y,h,{...opt,progress:Math.min(p,keeperRelease)});
  const pitch=-.29-.24*Math.sin(dt*2.41)-.14*reach(p,.11,.31,.31,.54);
  const size=h*(1-.49*ease(0,1.51,dt));
  // Tangent to the fingertips at release. Lift takes over as the arc
  // flattens. The cast is analytic so seeking backwards lands in her hand.
  const px=mark.hand.x+.023*h+h*(.88*dt-.118*dt*dt);
  const py=mark.hand.y-.012*h-h*(.24*dt-.136*dt*dt);
  return {opt,dt,pitch,px,py,size,roll:-.54+.73*Math.sin(dt*2.91)};
}

export function toss(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=ease(.05,2.63,s);
  const h=1161-256*u;
  const x=sight(f,612-254*u,'left',f.panel?181:316);
  const follow=ease(.83,2.16,s);
  const y=1197-218*u+follow*(128+f.view[1]*.69);
  const horizon=654+37*u+follow*127;
  coast(c,f,horizon,-302+83*u,2481);
  windfarm(c,f,horizon,1557-73*u,.88);
  lightStation(c,f,1324-167*u,766+68*u+127*follow,1.293);
  landing(f,y,-71-131*u,1.31);
  shadow(c,x,y,h);
  const a=departure(t,s,x,y,h);
  const plane=(ctx:Brush)=>paperPlane(ctx,a.px,a.py,a.size*.154,a.pitch,a.roll,.12+.21*a.dt,true,1,true);
  if(s<=release)a.opt.held=plane;
  else a.opt.gaze={x:a.px,y:a.py};
  keeper(c,t,x,y,h,a.opt);
  if(s>release)plane(c);
  const b=kit(c,982);
  if(a.dt>0) {
    const [px,py]=[a.px,a.py];
    // The gust lifts the bent seeds after the hand has already passed.
    for(let j=0;j<17;j++){
      const n=unit((a.dt-j*.018)/1.37);
      const u=x+.14*h+(.16+b.rand()*.3)*n*h;
      const v=y-h*(.823+.19*n+.05*Math.sin(6.13*n+j));
      c.save();c.globalAlpha*=reach(n,.03,.23,.52,1);
      b.fill([u,v,u+13,v-6,u+18,v-3,u+4,v+4],j%2?'#ffbf53':'#ffedba');
      c.restore();
    }
    glow(c,px,py,153,'#ffde77',.37*reach(a.dt,.03,.34,.42,1.01),.11);
  }
  asters(c,t,-71-246*u,1101-84*u,681,1.21);
  seeds(c,t,14,1);
}

/** Bank far enough for the new pair on the wing to face the audience. */
export function crossing(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=s/2.29;
  const {path,sun}=coast(c,f,211+414*u,-278+146*u,2782);
  windfarm(c,f,211+414*u,91-236*u,.86);
  const x=729+207*u-(f.panel?438-339*u:0),y=553-187*u+72*Math.sin(5.71*u)-(f.panel?96+84*u:0);
  const size=(683-348*u)*(f.panel?.71:1);
  const roll=-.97-.53*Math.sin(4.11*u);
  paperPlane(c,x,y,size,-.36+.14*Math.cos(5.71*u),roll,.17-.35*u,true,1,true);
  const k=reach(u,.17,.41,.47,.83);
  glow(c,path,sun,246,'#ffcd58',.41*k);
  glow(c,x+.698*size,y-.347*size,143,'#fff6af',k*.54,.16);
}
