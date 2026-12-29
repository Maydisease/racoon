import type {Reel} from '../../../scenery/reel';
import {track,travel} from '../../../scenery/lens';
import {lerp,V} from '../hearth/brush';
import {landLayers} from './land';
import {close,Focus,lens,pullBack,skyView} from './stage';
import {dock} from './vigil';

/** The last move into the berth runs through the chapter seam. Camera
 * changes while the child is airborne, not between the landing and its
 * little rebound. There are no alternate, puppet-sized hands for inserts. */
const approach:Focus=(t,f,m)=>{
  if(t<1.86)return dock(f,t);
  if(t<5.39) {
    const u=travel(t,1.7,5.57,.22);
    const [x,y]=track(t,[[1.67,-51,-58],[2.58,-34,-74],[3.05,-7,-92],[3.91,26,-69],[5.66,126,-61]]);
    return lens(f,[x,y],[511+154*u,496+44*u],3.82+1.16*u,.023-.051*u,
      skyView(t,-133-105*u,171-59*u,109,179-309*u,147-64*u,1.21+.14*u),'left',117);
  }
  if(t<10.22) {
    const u=travel(t,5.13,10.49,.26);
    if(f.panel) {
      const mid=(m.eye[0]+m.childHead[0])*.5;
      const span=m.eye[0]-m.childHead[0]+68;
      return lens(f,[mid,-77],[1284,507],3.04+1.83*u,-.021+.026*u,
        skyView(t,293+86*u,208-13*u,103,53-108*u,94-46*u,1+.19*u),'right',span);
    }
    const z=2.87+2.21*u;
    return lens(f,[221+47*u,-79],[795+109*u,488+23*u],z,-.021+.026*u,
      skyView(t,293+86*u,208-13*u,103,53-108*u,94-46*u,1+.19*u),'right',211-101*u,-11);
  }
  const u=travel(t,10.02,13.65,.18);
  const [x,y]=f.panel?[274,-88+11*u]:lerp([269,-93],[281,-68],u);
  return lens(f,[x,y],[746+68*u,492-53*u],7.4+.66*u,-.019+.032*u,
    skyView(t,-173-114*u,-26,78,-103+67*u,128-77*u,1.14+.22*u),'left',116);
};

const transfer:Focus=(t,f,m)=>{
  if(t<16.34) {
    const q=travel(t,13.27,16.49);
    return lens(f,f.panel?[277,-68+2*q]:[269,-63+5*q],[542+84*q,489-46*q],f.panel?7.04+.89*q:16.7+4.05*q,.041-.052*q,
      skyView(t,-304,60,92,77,168,1.41),'left',f.panel?103:35);
  }
  if(t<20.46){
    // Let the splint cross from one open lantern to the other. The
    // physical length of the stick stays readable even under the form.
    const q=travel(t,16.09,20.67);
    const mark:V=[272+21*q,-57-6.7*Math.sin(Math.PI*q)];
    const step:V=f.panel?[276+3*q,mark[1]-9]:lerp(mark,m.tip,.26);
    return lens(f,step,[648+261*q,515-53*q],f.panel?7.04+.89*q:15.26-2.73*Math.sin(Math.PI*q)+1.96*q,-.042+.078*q,
      skyView(t,1836+211*q,339-106*q,71,26-77*q,151,1.32),'right',f.panel?103:49);
  }
  if(t<23.38) {
    const q=travel(t,20.11,23.72);
    return lens(f,lerp([301,-119],m.eye,.68),[942+89*q,413-33*q],24.1-10.89*q,.031-.057*q,
      skyView(t,77-306*q,-68-257*q,82,97,74,1.29),'right',44);
  }
  const q=travel(t,23.03,27.71);
  return lens(f,[275,-65+14*q],[963-221*q,475-56*q],5.87-.79*q,-.021+.034*q,
    skyView(t,263-164*q,146-111*q,112,58-112*q,41+72*q,1.21-.08*q),'right',135);
};

const share:Focus=(t,f,m)=>{
  if(t<30.84) {
    const u=travel(t,27.06,31.06);
    const mark=lerp([271,-70],m.bread,.45);
    return lens(f,mark,[582+216*u,539-81*u],12.41+4.51*u,.011-.059*u,
      skyView(t,-211,121,84,82-141*u,12,1.27),'left',52);
  }
  if(t<33.17) {
    const u=travel(t,30.63,33.41);
    return lens(f,[274+6*u,-91-11*u],[744-43*u,524+51*u],8.39+.71*u,-.011+.043*u,
      skyView(t,1715,97,101,-116+157*u,67,1.18),'left',97);
  }
  if(t<37.11) {
    const u=travel(t,32.94,37.29,.29);
    if(f.panel) {
      const z=Math.min(19.4,(f.view[2]-(f.panel.right-f.panel.left)*.45)/69);
      return {mark:lerp(m.eye,m.childHead,.5),paper:[793,493-31*u],z,roll:.017-.036*u,
        sky:skyView(t,308-393*u,-109,92,141-134*u,107,1.08+.21*u)};
    }
    return lens(f,lerp([304,-112],m.eye,.29),[927+115*u,473-48*u],14.51+5.22*u,.027-.055*u,
      skyView(t,143-251*u,-91-25*u,78,-163+119*u,33+63*u,1.32),'right',49);
  }
  if(t<41.81) {
    const u=travel(t,36.92,42.09);
    return lens(f,[272+9*u,-83-12*u],[838-197*u,503+39*u],6.43+1.57*u,-.032+.053*u,
      skyView(t,1852-169*u,143-79*u,69,27-117*u,39+44*u,1.24+.11*u),'left',112);
  }
  if(t<46.42) {
    const u=travel(t,41.66,46.71);
    return lens(f,lerp(m.head,m.childHead,.51),[991-142*u,496+55*u],9.26+3.77*u,.031-.049*u,
      skyView(t,164-379*u,28-121*u,88,179-186*u,74-97*u,1.17+.19*u),'right',83-17*u);
  }
  return pullBack(t,f);
};

export const returning:Reel={
  layers:landLayers,
  draw(c,f) {
    const t=f.time;
    close(c,f,t<13.55?approach:t<27.32?transfer:share,t);
  },
};
