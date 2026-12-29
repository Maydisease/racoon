import {sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,reach,unit} from '../tram/art';
import {hand} from '../post/hands';
import {paperPlane} from '../letter';
import {swimmer} from '../tram/swimmer';
import {letter} from './dive';
import {bank} from './piers';
import {fish,stream} from './shoal';
import {breath,shafts,silt,under} from './light';
import {manta} from './manta';

export function drawing(c:Brush,f:ReelFrame) {
  const t=f.time,u=travel(t,36.94,41.72);
  const examine=reach(t,36.92,38.39,39.09,41.59);
  under(c,f,{layer:4,depth:.44-.24*u,pan:121-191*u});
  bank(c,f,6,-269+92*u,-31-161*u);
  stream(c,f,9,t,{size:49,n:69,pace:.11,from:[-96,817],to:[1726,62],bend:-136,width:345,style:2,alpha:.66});
  const left=f.panel?sight(f,293,'left',246):653;
  const z=f.panel?Math.min(1,(f.panel.left-f.view[0])/913):1;
  const w=(731+226*examine-91*u)*z;
  const angle=-.13-.19*u+.082*Math.cos(2.3*t);
  const x=left+67*examine*z,y=533+46*examine+18*Math.cos(t*1.62);
  const at:[number,number]=[x-.183*w,y+.071*w];
  const s=w/491;
  hand(c,at,s,.59+angle,1,false,true,true);
  paperPlane(c,x,y,w,angle,1.31+.34*examine+.09*Math.cos(3.5*t),.074+.113*u,true,1);
  hand(c,at,s,.59+angle,1,true,true,true);
  breath(c,t,x-.41*w,y+.22*w,.89*z,19,31);
  glow(c,x+.056*w,y-.126*w,.26*w,'#fff9d9',.36*examine);
  // The first amber fish stops one fin's length from the sketched sun.
  const [dx,dy]=track(t,[[36.91,1284,-834],[37.89,853,-455],[38.72,481,-352],
    [39.47,191,-325],[40.29,211,-297],[41.78,-457,-834]]);
  const atX=x+dx*z,atY=y+dy*z;
  if(atX<1862) {
    fish(c,f,9,t,atX,atY,235*z,.07-.47*examine+1.21*ease(40.21,41.64,t),-1,0,.64);
    breath(c,t,atX-91*z,atY+16*z,.51*z,7,-59);
  }
  shafts(c,t,713,.51);
  silt(c,t,-384*u,127*u);
}

export interface SeaSet {sky:number; ruin:number; arch:number; fish:number}
export const below:SeaSet={sky:0,ruin:1,arch:2,fish:4};

/** One uninterrupted shot across the worker boundary. A wing cuts out
 * the light above him, scaring the shoal, then reveals an immense ray. */
export function passage(c:Brush,f:ReelFrame,time:number,set:SeaSet=below) {
  const t=time+45;
  const u=travel(time,-3.33,6.57,.26);
  const pass=travel(time,-3.23,4.36,.22);
  const shade=reach(time,-2.78,-.93,.74,2.91);
  const surprise=ease(-2.71,-1.34,time);
  const leave=ease(2.84,6.53,time);
  under(c,{...f,time:t},{layer:set.sky,depth:.37-.31*u,bright:1.16-.91*shade,pan:144-266*u});
  bank(c,f,set.ruin,-62-186*u,-71+334*u);
  bank(c,f,set.arch,-73-454*u,39+564*u);
  const {rect,wash}=kit(c);
  c.save();c.globalAlpha*=shade;
  rect(0,0,1586,992,wash(0,41,131,904,'#071f3de3','#063655b3','#0b203eed'));
  c.restore();
  const [x,y]=track(time,[[-3.4,-1379,-51],[-2.41,-537,41],[-.03,601,156],[2.36,961,249],[4.82,1251,162],[6.64,1828,38]]);
  const size=6.91-4.63*pass-.48*leave;
  manta(c,{x,y,z:size,phase:2.91+.98*time,roll:-.021-.17*leave,turn:.31-.31*pass});
  shafts(c,t,876,.61*(1-shade));
  const bx=sight(f,329+97*u,'left',174);
  const by=583+136*u+27*Math.cos(1.79*t);
  const h=411-172*pass+81*leave;
  const theta=-.96-.43*surprise+1.09*leave;
  const target={x:bx+h*(.21-.09*leave),y:by+h*(.067+.08*leave)};
  const hero=swimmer(c,t,bx,by,h,{mode:leave>.38?'crawl':'float',turn:.53-.37*leave,
    angle:theta,phase:t*.41,strength:.61+.31*leave,look:-.06-.34*surprise+.58*leave,
    reach:1,target,grip:1,held:(ctx,p)=>letter(ctx,p,.274*h,-.56+.33*Math.cos(t*1.72),1.67)});
  breath(c,t,hero.mouth.x,hero.mouth.y,h/513,31,-135);
  stream(c,f,set.fish,t,{n:85,from:[-188,761+61*shade],to:[1786,391+319*shade],
    pace:.121,width:411+164*shade,bend:-91+162*shade,style:0,size:63-24*pass,
    avoid:{x:bx,y:by-59,radius:h*.71}});
  if(leave>0) {
    stream(c,f,set.fish,t,{n:55,from:[-176,824],to:[1736,131],
      width:247,bend:218,pace:.167,start:70,size:83,alpha:unit(leave*1.41)});
  }
  silt(c,t,-661*u,183*u);
}

