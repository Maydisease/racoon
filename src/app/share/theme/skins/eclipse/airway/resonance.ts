import {ease,reach,unit} from '../../../scenery/direction';
import {sight} from '../../../scenery/lens';
import type {ReelFrame} from '../../../scenery/reel';
import {randomStream} from '../../../scenery/paint';
import {cut} from '../citadel/plate';
import {bloom} from '../fire';
import {offset,Pen,rot,V} from '../hearth/brush';
import {pi,tau} from './brass';
import {headstock} from './haul';
import {bank,cinders,landingStage,neighbourhood,sky,spire} from './support';
import {sunbeams} from './weather';

const strokes=[.36,2.256,4.152];
const random=randomStream(6282);
const filings=Array.from({length:212},()=>({
  a:random()*tau,r:.74+.51*random(),v:random()**2,heat:random(),fall:random()*38,delay:random()*.48
}));

/** The lower edge of a wave is foreshortened. Break up the copper rim
 * around the moving pressure front; do not brighten the whole frame. */
function pulse(p:Pen,t:number,centre:V,radius:number,angle:number,pitch:number,life:number):void{
  if(life<.008)return;
  const c=p.ctx;
  p.begin(...centre,1,angle);
  c.scale(1,pitch);
  c.globalAlpha*=unit(life);
  const long=new Path2D(),veins=new Path2D(),dust=new Path2D(),embers=new Path2D();
  let last:V=[0,0];
  for(let j=0;j<=318;j++){
    const u=tau*j/318;
    const span=(Math.cos(u*12.3+t*1.02)+Math.cos(u*9.13-2.11*t)*.63);
    const r=radius*(1+.008*span+.009*Math.cos(u*19.71+t*.74));
    const a=rot(r,0,u),s=1+Math.cos(u*71+t*3)*.01;
    if(j) {
      if(span>-.77)cut(long,...last,...a);
      if(span>.19)cut(veins,last[0]*s,last[1]*s,a[0]*s,a[1]*s);
      if(j%7===0)cut(veins,last[0]*.91,last[1]*.91,a[0]*.91,a[1]*.91);
    }
    last=a;
  }
  for(const b of filings){
    const r=radius*(b.r*.62+.38);
    const x=r*Math.cos(b.a),y=r*Math.sin(b.a);
    cut(b.heat<.38?dust:embers,x,y,x+x*(.004+.018*b.v),y+y*(.004+.018*b.v));
  }
  const spread=Math.min(radius*.51,102);
  const halo=c.createRadialGradient(0,0,radius-spread,0,0,radius+spread);
  halo.addColorStop(0,'#fdaf2c00');
  halo.addColorStop(.38,'#ff7b1643');
  halo.addColorStop(.49,'#ffdc7187');
  halo.addColorStop(.54,'#ffcb5852');
  halo.addColorStop(1,'#ffb34800');
  c.fillStyle=halo;
  const edge=radius+spread+1;
  c.fillRect(-edge,-edge,2*edge,2*edge);
  p.line(long,'#ffd97588',3.61);
  p.line(veins,'#fff0a7db',1.63);
  p.line(dust,'#e99a56a9',2.31);
  p.line(embers,'#fff6bdcb',1.34);
  p.end();
}

function rim(p:Pen,t:number,point:V,z:number):void {
  const c=p.ctx;
  if(t<0||t>2.04)return;
  p.begin(...point,z);
  const shot=reach(t,0,.09,.24,.94);
  bloom(c,0,0,143,shot);
  const chips=new Path2D(),flash=new Path2D();
  for(const b of filings){
    const q=t-b.delay;
    if(q<0||q>1.53)continue;
    const da=b.a+.47*Math.cos(b.a*3.58+q);
    const r=(51+109*b.r)*q;
    const x=r*Math.cos(da),y=r*.41*Math.sin(da)+q*q*(56+b.fall);
    cut(b.heat<.32?chips:flash,x,y,x+1.34*b.v,y+(3+4*b.v)*q);
  }
  c.globalAlpha*=1-ease(.84,2.04,t);
  p.line(chips,'#ed7e2b',1.31);
  p.line(flash,'#ffe592',1.07);
  p.end();
}

/** Position of the mouth, including the turn about the axle. The striker
 * has its own, later phase. Their impact is also the wave's source. */
export function ringing(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const pull=ease(.64,5.61,t);
  const turn=pi*(t-.36)/1.896;
  const swing=.172*Math.sin(turn-.48);
  const clapper=.575*Math.cos(turn);
  const pulseAt=Math.max(...strokes.map(a=>reach(t,a-.14,a+.08,a+.21,a+.71)));
  const [left,top,width,height]=f.view;
  const z=2.74-1.69*pull;
  const tip=rot(-236*z*Math.sin(clapper),(146+236*Math.cos(clapper))*z,swing);
  // Let the first contact swing below the panel. The reverse stroke
  // catches the outer lip, which needs a little more room on a narrow crop.
  const focus=sight(f,1191+36*pull,'right',179);
  const room=focus+tip[0]+82-left-width;
  const x=focus-(Math.hypot(room,27)+room)*.5;
  const base=f.panel?Math.min(top+height-128,f.panel.bottom+97):667;
  const y=base+(545-base)*pull-356*z;
  const centre=offset([x,y],0,363*z,swing);
  const strike=offset([x,y],...tip);
  sky(f,47,-12);
  f.blit(3,-54-11*t,-103+41*Math.cos(t),2624,1258);
  neighbourhood(c,f,-141+86*pull,-241+237*pull,1.28-.24*pull,0);
  bank(c,f,601+61*t,889,2331,537,.68);
  p.begin(x,y,z);
  spire(c,f,1.16,.91,swing,clapper);
  landingStage(c,f,-.86);
  headstock(c,f,-.24,false);
  p.end();
  p.begin(x,y,z,swing);
  p.pool(0,353,221,58,'#ffbf4989','#ff872843','#f66b1e00');
  p.pool(0,392,326,137,'#ffc54862','#f76b1700');
  for(let i=0;i<3;i++){
    const w=-153+153*i;
    bloom(c,w,364-24*(1-Math.abs(w)/180),93,pulseAt*.44);
  }
  p.end();
  for(const q of strokes){
    const age=t-q;
    const r=Math.max(0,age)*922+128*z;
    pulse(p,age,centre,r,swing,.42+.114*unit(age),reach(age,0,.27,.83,2.1));
    rim(p,age,strike,z);
  }
  cinders(c,t,-16*t,-61*t,161);
}

export function opening(p:Pen,f:ReelFrame):void {
  const c=p.ctx,t=f.time;
  const clear=ease(5.31,10.43,t);
  const blaze=ease(6.56,9.57,t);
  const x=1326+806*clear;
  const y=112-44*clear;
  const q=t-5.31;
  const sun:V=[1138+56*clear,197+42*clear];
  sky(f,sun[0]-1121,sun[1]-203);
  sunbeams(c,f,...sun,1.07*blaze,1.18);
  f.blit(3,-77-2431*clear,-121+46*clear,2574,1284);
  bank(c,f,874-351*clear,422-248*clear,2361,631,.44*(1-clear),-.11);
  neighbourhood(c,f,99*clear-92,54-78*clear,1.087,.16*ease(8.51,10.56,t),'reply');
  bank(c,f,478+432*clear,874,2674,739,.63,-.12);
  p.begin(x,y,1.01);
  const swing=.113*Math.sin(t*1.64-1.02);
  spire(c,f,1,.97,swing,-.33*Math.sin(t*1.64-.49));
  landingStage(c,f,-.86);
  headstock(c,f,-.24,false);
  p.end();
  pulse(p,q,[x,451],211+q*512,.021,.71,reach(q,-.24,.07,1.86,4.71));
  pulse(p,q,[x,451],139+q*452,-.09,.67,reach(q,.11,.55,1.2,4.34)*.59);
  bank(c,f,188-211*clear,718+97*clear,1613,481,.61);
  cinders(c,t,-134*t,-79*t,119);
}
