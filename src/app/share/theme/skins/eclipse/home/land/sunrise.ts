import {Brush,crop,randomStream} from '../../../../scenery/paint';
import {ReelFrame} from '../../../../scenery/reel';
import {ease,reach,unit} from '../../../../scenery/direction';
import {bloom} from '../../fire';
import {Plate} from '../../citadel/plate';
import {tau,ellipse} from '../../airway/brass';
import {DawnView,halo,wash} from './frame';

const daylight=wash('#ffedaf','#ffa778d6','#ff837169','#ee666600');
const horizon=wash('#ffe798','#ff9d696c','#ff996600');
const corona=wash('#ffe79f','#ffc477e3','#ff8b5940','#ff634000');
const scatter=wash('#ffe8aa','#ffb55299','#fd721650','#e34d1100');
const rimLight=wash('#fffbe2','#ffdc937e','#ffc55f5c','#ff9d2200');

function colour(dusk:number,dawn:number,noon:number,t:number,u:number):string {
  const channel=(b:number)=>{
    const dark=(dusk>>>b)&255,salmon=(dawn>>>b)&255,aqua=(noon>>>b)&255;
    return Math.round((1-u)*(dark+t*(salmon-dark))+aqua*u);
  };
  return 'rgb('+channel(16)+','+channel(8)+','+channel(0)+')';
}

export function firmament(c:Brush,f:ReelFrame,v:Required<DawnView>):void{
  const [x,y]=v.sun,heat=ease(.04,.79,v.rise),blue=v.blue;
  const g=c.createLinearGradient(0,-21,0,1013);
  const stops=[
    [0,0x4e3057,0x8d5879,0x2969a8],[.22,0x9f506a,0xd47f88,0x64add3],
    [.44,0xd77b82,0xffb891,0xa3d8ea],[.59,0xffae84,0xffdec0,0xffe7c8],
    [.74,0xcf717b,0xf5a78b,0xe0b2b3],[1,0x683b60,0x89516f,0x63577f],
  ];
  for(const [stop,dusk,dawn,noon] of stops)g.addColorStop(stop,colour(dusk,dawn,noon,heat,blue));
  c.fillStyle=g;
  c.fillRect(-1,-1,1588,994);
  daylight(c,f,x,y+53,1108,659,.78-.24*blue);
  horizon(c,f,x,y+361,1366,178,.82);
}

function blades(c:Brush):void{
  const r=820;
  const rand=randomStream(88617);
  const ray=(a:number,d:number,spread:number,strength:number)=>{
    c.save();
    c.globalAlpha=strength;
    c.rotate(a);
    const g=c.createLinearGradient(0,0,d,0);
    g.addColorStop(.039,'#fff4d3');
    g.addColorStop(.197,'#ffe5a3e5');
    g.addColorStop(.44,'#ffc16c9e');
    g.addColorStop(1,'#ee713900');
    c.fillStyle=g;
    c.beginPath();
    c.moveTo(29,0);
    c.lineTo(d,-spread*d);
    c.lineTo(d,spread*d);
    c.fill();
    c.restore();
  };
  for(let j=0;j<119;j++){
    const a=rand()*tau;
    const d=(.19+.81*rand())*r;
    ray(a,d,.003+rand()**3*.092,.046+rand()**2*.32);
    if(j%4===0)ray(a-.008,d*.87,.002+rand()*.01,.084+rand()**2*.41);
  }
  for(let j=0;j<37;j++){
    const a=tau*j/37,d=(.31+rand()*.61)*r;
    ray(a,d,.0011+rand()*.0048,.47);
    ray(a+.018,d*.86,.00093,.32);
    ray(a-.004,d*.817,.0013,.44);
  }
}

// A compact sheet of radial strokes is relit in two slowly moving passes.
export const spokes=crop(blades,[-820,-820,1640,1640],.72);

function radial(c:Brush,f:ReelFrame,a:number,z:number,strength:number):void{
  c.save();
  c.rotate(a);
  c.scale(z,z);
  c.globalAlpha*=unit(strength);
  f.blit(3);
  c.restore();
}

const random=randomStream(1689);
const tongues=Array.from({length:81},()=>({
  a:tau*random(),span:.03+.217*random()**2,
  phase:tau*random(),life:2.11+.38*random(),speed:.14+.56*random(),
  h:.027+random()**3*.16,
}));

/** Viewed edge on, tiny eruptions rise, fall back and disappear under the
 * moving limb. Group all the strands by temperature before stroking. */
function prominence(c:Brush,t:number,r:number,strength:number):void {
  if(strength<.004)return;
  const p=new Plate(c,3117882);
  const fire=new Path2D(),cap=new Path2D(),veil=new Path2D();
  const stream=new Path2D(),jets=new Path2D();
  for(const e of tongues){
    const q=(t/e.life+e.phase)%1,depth=Math.sin(Math.PI*q);
    const a=e.a+e.speed*.11*q;
    const d=r*e.h*depth;
    const base=r*.988;
    for(let i=0;i<4;i++){
      const k=(1-i*.13)*d;
      const phase=e.phase+t*.98+i*.63;
      const curl=.28*Math.sin(t*.82+e.a*3)+.25*Math.cos(a*7.39);
      const shape=i===0?veil:i===1?fire:i===2?cap:stream;
      for(let j=0;j<=24;j++){
        const f=j/24;
        const g=Math.sin(Math.PI*f);
        const l=Math.sin(f*5.7-phase);
        const stitch=.043*Math.cos(f*31+phase)+.024*Math.sin(f*53-e.a*2+t*3);
        // Eruptions bow out of the limb, are drawn sideways by the wind
        // and return along a slightly tighter field line.
        const radial=base+g*k*(.87+.26*l+stitch+.062*Math.cos(f*19-phase*2));
        const phi=a+e.span*(f-.5)+g*(e.h*curl+.11*e.span*l+i*.004);
        const x=Math.cos(phi)*radial,y=Math.sin(phi)*radial;
        if(j===0)shape.moveTo(x,y);
        else shape.lineTo(x,y);
      }
      if(i===0)shape.closePath();
    }
    for(let i=0;i<5;i++){
      const q=.81*t+i*.21+e.a,u=q-Math.floor(q),a=e.a+e.span*.4*Math.cos(q*3);
      const z=r+u*d*1.57;
      jets.moveTo(Math.cos(a)*z,Math.sin(a)*z);
      jets.lineTo(Math.cos(a-.006)*(z+3*(1-u)),Math.sin(a-.006)*(z+3*(1-u)));
    }
  }
  c.save();
  c.globalAlpha*=unit(strength);
  p.fill(veil,'#fc50244e');
  p.line(fire,'#fc5d2658',r*.011);
  p.line(fire,'#ff9425dc',r*.0041);
  p.line(cap,'#ffedd0d4',r*.0072);
  p.line(stream,'#fff5cfbf',r*.0087);
  p.line(jets,'#ffb549a8',r*.0046);
  c.restore();
}

function star(c:Brush,x:number,y:number,r:number,energy:number):void{
  if(energy<.003)return;
  c.save();
  c.translate(x,y);
  c.rotate(-.32);
  c.globalCompositeOperation='lighter';
  c.globalAlpha*=unit(energy);
  const p=new Plate(c,41652);
  for(let i=0;i<4;i++){
    c.rotate(tau/8);
    const d=r*(1-i*.137);
    p.fill([-d,0,-d*.09,-.021*d,0,-.087*d,d*.07,-d*.014,d,0,.06*d,d*.013,0,.081*d,-.073*d,.018*d],
      '#fff1bc97');
  }
  halo(c,0,0,r*1.7,r*.22,.91,'#ffffff','#ffb33774','#ff681d00');
  halo(c,0,0,r*.71,r*.68,.76,'#fffcca','#ffab39ce','#ff7a248d','#ff481100');
  c.restore();
}

/** Separation of equal apparent discs is twice the radius at last contact.
 * A narrow aureole leaks around the entire disc at totality. The two contact
 * points then move along its actual limb until the last sliver disappears. */
export function sunrise(c:Brush,f:ReelFrame,v:Required<DawnView>):void{
  const [x,y,r]=v.sun,t=f.seconds,day=v.rise;
  if(r<=0)return;
  const p=new Plate(c,3758009);
  const light=ease(.03,.82,day);
  const pulse=reach(day,0,.16,.24,.62)+.49*reach(day,.71,.92,.96,1);
  const mist=.58+.33*light+.09*Math.cos(t*.96);
  c.save();
  c.translate(x,y);
  const reachR=Math.max(68,r);
  corona(c,f,0,0,reachR*6.83,reachR*5.52,.63+.13*v.rise-.28*v.blue);
  c.save();
  c.globalCompositeOperation='lighter';
  scatter(c,f,0,0,r*4.16,r*4.16,.22+.28*light);
  const scale=.69+Math.min(147,r)*.0034;
  radial(c,f,.091*Math.sin(t*.075),scale,(.24+.45*light+.31*pulse)*mist);
  radial(c,f,1.67-.083*Math.cos(t*.11),scale*.81,.14+.21*light);
  c.restore();
  prominence(c,t,r,1-light);

  // Two sharp rims, separated by a warm strip of chromosphere.
  const glow=c.createRadialGradient(0,0,r*.91,0,0,r*1.3);
  glow.addColorStop(0,'#fffbd9');
  glow.addColorStop(.27,'#fffcd3');
  glow.addColorStop(.39,'#ffbb49b8');
  glow.addColorStop(.62,'#ff7f336e');
  glow.addColorStop(1,'#ff621800');
  c.save();
  c.globalCompositeOperation='lighter';
  c.globalAlpha*=.32+.3*light;
  p.fill(ellipse(0,0,r*1.3),glow);
  c.restore();
  p.fill(ellipse(0,0,r),p.wash(-r,r,'#fffef2','#fffde0','#fff1ad'),'#fffef2',r*.019);
  const a=-2.79;
  const u=unit(day*(.77+.23*day));
  const d=2.016*r*u;
  const mx=d*Math.cos(a),my=d*Math.sin(a);
  if(u<.991){
    c.save();
    c.clip(ellipse(0,0,.986*r));
    const shadow=c.createRadialGradient(mx,my,0,mx,my,r);
    shadow.addColorStop(0,'#190f24');
    shadow.addColorStop(.72,'#301422');
    shadow.addColorStop(.91,'#481a20');
    shadow.addColorStop(1,'#9e4023');
    c.globalAlpha*=1-ease(.44,.987,day)*.81;
    p.fill(ellipse(mx,my,.995*r),shadow,'#ff9633',.018*r);
    c.clip(ellipse(mx,my,.992*r));
    c.globalAlpha*=.116*(1-.63*light);
    f.blit(0,mx-1.8*r,my-1.57*r,4.08*r,3.64*r);
    c.restore();
    const open=Math.acos(u);
    for(const dir of [-1,1]){
      const q=a+dir*open;
      const px=.989*r*Math.cos(q),py=.989*r*Math.sin(q);
      bloom(c,px,py,r*(.37+.31*pulse),.48);
      star(c,px,py,r*(dir>0?.44:.67),(.04+.68*pulse)*(1-ease(.88,.99,day)));
    }
  }
  c.save();
  c.globalCompositeOperation='lighter';
  halo(c,.85*r*Math.cos(a+Math.PI),.78*r*Math.sin(a+Math.PI),r*1.89,r*1.52,
    .83*ease(.08,.6,day),'#ffffdc','#ffc16492','#ff7a1c00');
  rimLight(c,f,0,0,r*2.83,r*2.83,light*.49);
  c.restore();
  star(c,r*.954*.953,r*.954*.302,r*.87,.89*pulse);
  c.restore();
}

