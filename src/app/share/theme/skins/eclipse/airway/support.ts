import type {Brush} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {unit} from '../../../scenery/direction';
import {sight} from '../../../scenery/lens';
import type {V} from '../hearth/brush';
import {cut,Plate} from '../citadel/plate';
import {drawClapper} from './bell';
import {bead,ellipse,gild,metal} from './brass';
import {districtLights} from './district';
import {part} from './parts';
import {bellWind,hinge,landing,length} from './tower';

/** Frame an asymmetric gesture: both hands and the released object stay
 * in the same clear strip even when the panel occupies half the window. */
export function framing(f:ReelFrame,side:'left'|'right',x:number,zoom:number,
                        before:number,after:number):V {
  const [edge,,width]=f.view;
  if(!f.panel)return [sight(f,x,side,Math.min(before,after)*zoom),zoom];
  const a=(side==='left'?edge:f.panel.right)+11;
  const b=(side==='right'?edge+width:f.panel.left)-11;
  const z=Math.min(zoom,Math.max(.59*zoom,(b-a)/(before+after)));
  return [Math.max(a+before*z,Math.min(x,b-after*z)),z];
}

/** Sky, city, belfry and ironwork keep the same positions in each location's
 * layer list. Wind and clouds can cross a cut independently of the lens. */
export function sky(f:ReelFrame,sx=0,sy=0):void {
  f.blit(0,-83+sx,-55+sy,1752,1102);
}

export function bank(c:Brush,f:ReelFrame,x:number,y:number,w:number,h:number,
                     opacity:number,roll=0):void {
  if(opacity<.002)return;
  c.save();
  c.globalAlpha*=unit(opacity);
  c.translate(x,y);
  if(roll)c.rotate(roll);
  f.blit(5,-w*.5,-h*.5,w,h);
  c.restore();
}

export function neighbourhood(c:Brush,f:ReelFrame,x:number,y:number,z:number,light:number,
                              action:'reply'|'dying'|'glowing'='glowing'):void {
  c.save();
  c.translate(x,y);
  c.scale(z,z);
  f.blit(1);
  if(light>0||action==='dying')districtLights(c,f.seconds,light,action==='reply',action==='dying');
  c.restore();
}

export function spire(c:Brush,f:ReelFrame,wind:number,light:number,swing=0,clapper=0):void {
  f.blit(2);
  part(c,f,'bell',0,0,1,swing);
  drawClapper(c,0,0,1,swing,clapper);
  bellWind(c,f.seconds,wind,light);
}

export function landingStage(c:Brush,f:ReelFrame,angle=0):void {
  c.save();
  c.translate(hinge,landing);
  c.rotate(angle);
  part(c,f,'span');
  const p=new Plate(c,6521);
  gild(p,[-length+6,-8,-length+6,17],4.61);
  bead(p,-length+6,4,3.4);
  p.fill(ellipse(0,6,15),metal(p,-16,16,'#421e23','#9a5235','#36212a'),'#110c19',2.45);
  p.line(ellipse(0,6,11.25),'#eb9c56',1.6);
  bead(p,0,6,7);
  c.restore();
}

// Particles come from several depths. The middle of a falling cinder's
// path flashes just once before cooling to the colour of its surroundings.
export function cinders(c:Brush,t:number,dx:number,dy:number,n:number,heat=1):void{
  const p=new Plate(c,839884);
  const bright=new Path2D(),dim=new Path2D(),core=new Path2D();
  for(let j=0;j<n;j++){
    const z=p.rnd(.37,1),s=p.rnd(0,10);
    const f=(t*.18*z+s)%1;
    const x=(p.rnd(0,1870)+dx*z%1870+1870)%1870-141+17*Math.cos(s*9+t*z);
    const y=(p.rnd(0,1180)+dy*z%1180+1180)%1180-80+27*Math.sin(4*f+7*s);
    const len=1.3*z*(.68+.3*Math.cos(f*31+s));
    const path=f<.46?dim:f<.72?bright:core;
    cut(path,x,y,x+len*.61,y-len);
  }
  c.save();
  c.globalAlpha*=unit(heat);
  p.line(dim,'#f365365f',1.72);
  p.line(bright,'#ff9a46ca',1.67);
  p.line(core,'#ffe387d8',1.25);
  c.restore();
}

/** Flakes ejected by a gear tooth or severed rope. Each one follows its own
 * arc from the contact point. Important when seeking into the impact. */
export function swarf(c:Brush,t:number,x:number,y:number,speed:number,velocity:number,
                      heat:number,count=31):void{
  if(t<0||t>1.74)return;
  const p=new Plate(c,173519);
  const streaks=Array.from({length:5},()=>new Path2D());
  const heads=Array.from({length:5},()=>new Path2D());
  for(let j=0;j<count;j++){
    const a=t-p.rnd(0,.21),flight=p.rnd(.43,1.52);
    const u=p.rnd(-43,53)+p.rnd(.11,1)*speed;
    const v=p.rnd(-1.83,.43)*90+velocity;
    const weight=p.rnd(.19,.59),shutter=p.rnd(.019,.079);
    if(a<=0||a>=flight)continue;
    const r=a/flight;
    const px=x+u*a,py=y+v*a+126*a*a;
    const dy=v+252*a;
    const radius=weight*(1-r*r)*Math.min(1,a*41);
    const scale=radius/Math.max(1,Math.hypot(u,dy));
    const nx=-dy*scale,ny=u*scale;
    // Use the previous point on the parabola. A sharp tail, brightest at
    // the molten tip, naturally foreshortens at the apex of a spark.
    const dt=Math.min(a,shutter*(1-.62*r));
    const k=Math.min(4,Math.floor(5*r+weight*.72));
    const path=streaks[k];
    path.moveTo(px+nx,py+ny);
    path.quadraticCurveTo(px-u*dt*.45,py-dy*dt*.45,px-u*dt,py-dy*dt+126*dt*dt);
    path.lineTo(px-nx,py-ny);
    path.closePath();
    const glow=heads[k];
    glow.moveTo(px+radius,py);
    glow.arc(px,py,radius,0,Math.PI*2);
  }
  c.save();
  c.globalAlpha*=unit(heat);
  const tail=['#ffb239ef','#ff9725ee','#ff6a17e7','#d63d19d2','#a2371c90'];
  const hot=['#fff9c7','#ffd862','#ffb332','#ff7d25','#ef501cbd'];
  for(let i=4;i>=0;i--){
    p.fill(streaks[i],tail[i]);
    p.fill(heads[i],hot[i]);
  }
  c.restore();
}
