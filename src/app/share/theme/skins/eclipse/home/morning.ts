import type {Reel,ReelFrame} from '../../../scenery/reel';
import {ease,reach} from '../../../scenery/direction';
import {track,travel} from '../../../scenery/lens';
import {bloom} from '../fire';
import {raven} from '../descent/raven';
import {machinery,part} from '../airway/parts';
import {lerp,mix,Pen} from '../hearth/brush';
import {landLayers} from './land';
import {across,birds,close,drift,expose,Focus,homeMarks,lens,position,pullBack,skyView,valley} from './stage';

const embrace:Focus=(t,f,m)=>{
  if(t<55.72)return pullBack(t,f);
  if(t<60.46) {
    const u=travel(t,55.53,60.69);
    const meet=lerp(m.childHead,m.head,.61);
    return lens(f,lerp([302,-107],meet,.41),[881+186*u,501+23*u],14.59-3.33*u,-.023+.054*u,
      skyView(t,-88-179*u,81-139*u,98,181-101*u,94-86*u,1.19+.13*u),'right',69);
  }
  if(t<63.5) {
    const u=travel(t,60.21,63.68);
    return lens(f,[297-21*u,-88+12*u],[1049-162*u,547-72*u],7.44-1.59*u,.019-.038*u,
      skyView(t,147+171*u,84+54*u,82,47-218*u,23+113*u,1.21-.11*u),'right',92+36*u);
  }
  if(t<66.51) {
    const u=travel(t,63.24,66.64);
    const [x,y]=track(t,[[63.21,279,-43],[64.96,279,-19],[65.27,279,-22],[66.81,279,-79]]);
    return lens(f,[x,y],[803+81*u,557-128*u],10.05+1.85*u,.016-.034*u,
      skyView(t,1897,137,77,-96+67*u,176,1.32),'right',86);
  }
  const u=travel(t,66.41,70.13);
  return lens(f,[282,-87-19*u],[831-148*u,510+6*u],5.21-1.15*u,-.021+.043*u,
    skyView(t,1585-238*u,112+76*u,79,52-134*u,77-31*u,1.17-.19*u),'left',129);
};

function wing(p:Pen,f:ReelFrame,t:number) {
  if(t<71.72||t>78.11)return;
  const [x,y]=track(t,[[71.71,-371,-318],[72.93,-171,-129],[74.38,-36,-207],
    [75.77,84,-211],[76.42,218,-262],[77,431,-221],[78.11,1118,-519]]);
  const k=ease(73.48,77.84,t);
  p.begin(x,y,.319+.14*k);
  raven(p,{x:0,y:0,face:1,t:f.seconds,tag:1,angle:.24*Math.sin(2.37*t),beat:1-.71*reach(t,73.1,73.76,74.3,75.57),
    lift:1,phase:t*11.11,look:.18,call:reach(t,74.39,74.57,74.9,75.23)});
  p.end();
}

const goodbye:Focus=(t,f,m)=>{
  if(t<75.69) {
    const u=travel(t,69.36,76.19,.25);
    const cam=lens(f,[281,-108],[1314-55*u,427+39*u],2.87-1.18*u,.011-.018*u,
      skyView(t,401+96*u,212-71*u,104,187-146*u,92-26*u,1.14-.12*u),'right',163);
    if(f.panel)cam.z=Math.min(cam.z,(cam.paper[0]-(f.view[0]+.177*f.view[2]))/506);
    return cam;
  }
  if(t<78.56) {
    const u=travel(t,75.58,78.79);
    const mark=lerp([286,-130],m.hold,.32*u);
    return lens(f,mark,[938-114*u,513+76*u],4.09+.77*u,.027-.036*u,
      skyView(t,164-274*u,128-69*u,113,71-166*u,133-175*u,1.15+.14*u),'right',196);
  }
  if(t<83.18) {
    const u=travel(t,78.38,83.61);
    const [x,y]=track(t,[[78.35,216,-76],[79.73,226,-46],[81.06,249,-14],[83.51,271,-16]]);
    // The quill enters from the left. Keep the joined hands on the same
    // side of the glass, then close in on the bread between the two lamps.
    const centre=f.panel?mix(244,270,ease(78.81,81.76,t)):x;
    const span=f.panel?mix(114,105,ease(78.6,82.5,t)):72+28*u;
    const z=14.46-5.47*u;
    const zoom=f.panel?Math.min(z,Math.max(1.8,(f.panel.left-f.view[0]-24)/span)):z;
    return lens(f,[centre,y],[449+341*u,509+91*u],zoom,-.027+.061*u,
      skyView(t,-217,166,82,21+145*u,136,1.34),'left',span);
  }
  const u=travel(t,82.97,91.12,.26);
  return lens(f,[282,-86],[1226-221*u,474+116*u],.436+2.31*(1-u)**2,.015-.033*u,
    skyView(t,297+225*u,173+61*u,87,132-291*u,75-149*u,1.25-.31*u),'right',171);
};

function ship(p:Pen,f:ReelFrame,t:number) {
  if(t<85.67)return;
  // A last crossing very close to the lens is followed, at a different
  // depth, by the same craft reduced to points of window-light.
  const u=travel(t,85.67,91.41,.23);
  const [x,y]=track(t,[[85.67,2591,1439],[86.71,1236,959],[87.74,732,631],[89.66,515,361],[91.41,467,313]]);
  const z=.109+2.7*(1-u)**5.2;
  const layers=[...f.layers.slice(0,4),f.layers[landLayers.length]];
  p.begin(x,y,z,.039+.137*u+.071*Math.cos(t*2.17),-1);
  part(p.ctx,{...f,layers},z>.76?'barge':z>.28?'bargeMid':'bargeFar');
  bloom(p.ctx,111,-63,83,.54);
  bloom(p.ctx,-92,-63,91,.49);
  p.end();
}

function leave(p:Pen,f:ReelFrame,t:number) {
  const c=p.ctx,a=position(t),cam=goodbye(t,f,homeMarks(a));
  const view=cam.sky;
  const [x,y]=view.sun!;
  valley(c,f,view);
  const age=t-69;
  const veryFar=t>=83.18;
  const depth=veryFar?ease(83.41,87.21,t)*.75:.44*reach(t,70.41,72.51,75.43,75.78);
  across(p,f,[x,y],.99+depth*.28,11.3+age*.59,depth,41);
  if(veryFar){
    birds(p,f,1774,238,.73,t-82.43,-1,39);
    birds(p,f,1542,557,.29,t-81.15,-1,58);
  } else if(t<75.69) birds(p,f,41,261,.73,t-70,1,22);
  expose(p,f,cam,a);
  c.save();
  c.translate(...cam.paper);
  c.rotate(cam.roll);
  c.scale(cam.z,cam.z);
  c.translate(-cam.mark[0],-cam.mark[1]);
  wing(p,f,t);
  c.restore();
  ship(p,f,t);
  drift(c,f,mix(.49,.92,ease(79.26,87.87,t)));
}

export const morning:Reel={
  layers:[...landLayers,machinery],
  draw(c,f) {
    const t=f.time+50;
    if(t<70)close(c,f,embrace,t);
    else leave(new Pen(c),f,t);
  },
};
