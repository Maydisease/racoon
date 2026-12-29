import {unit} from '../../../scenery/direction';
import type {Brush} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';

interface Knot {x:number; y:number; dx:number; dy:number}
type Thread=[number,number];
export interface Wind {
  /** Signed pressure at the hoist, sampled this many seconds ago. */
  at:(lag:number)=>number;
  flash:number;
}

/** Integrate the tangent along the bolt of fabric. A reversal crosses the
 * standard from the eyelets out, with the loose ends lagging by half a beat.
 * Moving the tangent instead of the vertices keeps the cloth's length. */
export function pennant(p:Plate,t:number,x:number,y:number,span:number,
                        width:number,strength=1,blue=false,wind?:Wind):void {
  const c=p.c;
  const m=c.getTransform(),scale=Math.hypot(m.a,m.b);
  const px=m.a*x+m.c*y+m.e,py=m.b*x+m.d*y+m.f;
  const length=Math.abs(span),r=(length+width*2)*scale;
  if(px<-r||py<-r||px>c.canvas.width+r||py>c.canvas.height+r)return;
  const fine=unit((scale*width-7)/19);
  const n=24;
  const fibre:Knot[]=[];
  const phase=t*(wind?4.37:3.11);
  let a=x,b=y+width*.5;
  for(let i=0;i<=n;i++){
    const u=i/n;
    const gust=wind?wind.at((.061+.411*u)*length/114):Math.sign(span)*strength;
    const power=Math.abs(gust),direction=Math.tanh(2.43*gust);
    const slack=Math.exp(-2.37*gust*gust);
    const fold=phase-8.43*u+.34*Math.sin(t*1.71-3.41*u);
    const flutter=Math.sin(fold)*.47+Math.sin(2.12*fold+.47)*.132
      +.23*Math.cos(phase*.691-u*5.69)+.18*u*u*Math.sin(2.7*phase-21*u);
    const tilt=Math.atan2(.08+.76*slack,2.11*gust)-.065*direction*power
      +direction*flutter*(.58+.32*power)*(.71+.29*u);
    const step=length/n*(wind ? .84+.125*Math.tanh(power-1) : 1);
    if(i){a+=Math.cos(tilt)*step;b+=Math.sin(tilt)*step;}
    const twist=u*(.22*Math.sin(fold-.91)-.37*direction*Math.sin(tilt));
    const h=width*(1-.24*u+u*.12*Math.cos(1.17*fold))*(1-.52*slack*u);
    fibre.push({x:a,y:b,dx:h*twist,dy:h*(1-.4*twist*twist)});
  }

  // Evaluate every seam, inlay and frayed thread on the same moving weave.
  const stitch=(u:number,v:number):Thread=>{
    const q=u*n,i=Math.min(n-1,Math.floor(q)),k=q-i;
    const a=fibre[i],b=fibre[i+1],d=v-.5;
    // The two ends cease pulling against each other beyond the tear.
    const whip=Math.max(0,(u-.56)/.44)**2*.124*width*Math.sin(t*9.73-u*17+v*3.4);
    return [a.x+k*(b.x-a.x)+d*(a.dx+k*(b.dx-a.dx)),a.y+k*(b.y-a.y)+d*(a.dy+k*(b.dy-a.dy))+whip];
  };
  const hem=(s:Path2D,from:number,v:number,to:number,w=v)=>{
    const steps=Math.ceil(Math.abs(to-from)*n);
    let [a,b]=stitch(from,v);
    for(let i=1;i<=steps;i++){
      const f=i/steps,[x,y]=stitch(from+f*(to-from),v+f*(w-v));
      s.quadraticCurveTo(a,b,(a+x)/2,(b+y)/2);
      a=x;b=y;
    }
    s.lineTo(a,b);
  };
  const path=(u:number,v:number,until:number,w=v)=>{
    const s=new Path2D();
    s.moveTo(...stitch(u,v));hem(s,u,v,until,w);
    return s;
  };
  const flap=Math.sin(t*6.3)*.089;
  const cloth=path(0,0,.905);
  for(const [u,v] of [[.93,.046],[1,.014-flap],[.931,.149],[.956,.186],[.846,.205],[.896,.236],
    [.821,.29],[.776,.275],[.791,.31],[.65,.388],[.741,.402],[.633,.46],[.677,.519],
    [.773,.49],[.728,.56],[.85,.622],[.824,.696],[.923,.707],[.893,.759],[.971,.834],
    [.926,.832],[.985,.976+flap],[.922,.956],[.90,1.023],[.87,1]])cloth.lineTo(...stitch(u,v));
  hem(cloth,.87,1,0,1);
  cloth.closePath();

  const dye=c.createLinearGradient(x,y+width*.5,a,b);
  for(let j=0;j<=12;j++){
    const u=j/12;
    const v=.53+.33*Math.sin(phase-8.43*u-.86)+.14*Math.cos(1.88*phase-15*u+.63);
    const shade=blue?[20+30*v,25+41*v,42+45*v]:[87+99*v,12+25*v,32+15*v];
    dye.addColorStop(u,'rgb('+shade.map(Math.round).join(',')+')');
  }
  const edge=blue?'#111524':'#210f1c',silk=blue?'#9fcac6':'#df884c';
  p.fill(cloth,dye,edge,width*.046);
  const dark=path(.008,.43,.62,.67);
  hem(dark,.62,.67,.84,.94);hem(dark,.84,.94,.12,.77);
  p.fill(dark,blue?'#0d102066':'#3a08245d');
  const light=path(.025,.163,.77,.08);
  hem(light,.77,.08,.37,.23);hem(light,.37,.23,.025,.163);
  p.fill(light,blue?'#b6dadd35':'#ff754f5e');
  p.line(path(.013,.07,.919,.072),silk,width*.03);
  p.line(path(.03,.924,.735,.92),blue?'#41718e':'#bc5537',width*.031);
  p.line(path(.32,.42,.717,.318),edge,width*.025);
  if(!fine)return;

  c.save();c.globalAlpha*=fine;
  // Echo the hollow lozenge sewn on the high standards in the opening.
  const arms=path(.104,.49,.19,.19);
  hem(arms,.19,.19,.272,.497);
  hem(arms,.272,.497,.19,.81);
  hem(arms,.19,.81,.104,.49);
  p.line(arms,edge,width*.043);p.line(arms,silk,width*.024);
  for(const d of [-1,1]){
    const reed=path(.08,.47+d*.263,.148,.49+d*.094);
    hem(reed,.148,.49+d*.094,.183,.49);
    p.line(reed,edge,width*.03);
    p.line(reed,silk,width*.014);
  }
  p.line(path(.133,.483,.362,.47),silk,width*.019);
  const fray=path(.629,.24,.78,.209);
  hem(fray,.78,.209,.928,.118);
  fray.moveTo(...stitch(.76,.778));hem(fray,.76,.778,.92,.876);
  fray.moveTo(...stitch(.43,.71));hem(fray,.43,.71,.617,.833);
  p.line(fray,edge,width*.012);
  const wear=new Path2D(),glints=new Path2D();
  for(let j=0;j<67;j++){
    const u=.045+((.6192*j) %1)*.539;
    const v=.08+.73*(.3537*j%1);
    const d=.012+.022*Math.sin(t*.91+5*j);
    cut(wear,...stitch(u,v),...stitch(u+.026+(j%3)*.009,v+d));
    if(j%3===1)cut(glints,...stitch(u,v-.021),...stitch(u+.017,v+d-.021));
  }
  p.line(wear,'#14071862',width*.013);
  p.line(glints,blue?'#cfecff85':'#fb966e88',width*.009);
  const thread=new Path2D();
  for(let i=1;i<46;i++){
    const u=i*.019;
    cut(thread,...stitch(u,.873),...stitch(u+.01,.873));
    if(i%7)cut(thread,...stitch(u,.139),...stitch(u+.009,.139));
  }
  p.line(thread,blue?'#bad9f892':'#ffbc785e',width*.014);
  p.line(path(.024,.43,.582,.29),blue?'#d5eeff7e':'#ffbe6c58',width*.013);
  if(wind?.flash){
    c.globalAlpha*=wind.flash;
    p.line(path(.003,.006,.974,.006),'#eceaff',width*.047);
    p.line(path(.23,.235,.73,.13),'#cdceff98',width*.018);
    p.fill(cloth,'#d6dcff1d');
  }
  c.restore();
}

export function blink(seconds:number):number {
  const f=((seconds+.51*Math.cos(seconds*1.27))%3.41+3.41)%3.41;
  return Math.max(0,1-Math.abs(f-1.68)*15);
}

export function wake(c:Brush,t:number,count:number,x:number,y:number,dx:number,dy:number,r=1):void {
  const p=new Plate(c,71855);
  const strength=c.globalAlpha;
  c.save();
  for(let i=0;i<count;i++){
    const speed=p.rnd(.31,.93);
    const u=(t*speed+p.rnd())%1;
    const bob=Math.cos(6.3*u+p.rnd(0,9));
    const px=x+p.rnd(-4,4)+dx*u+dy*.04*bob;
    const py=y+p.rnd(-6,6)+dy*u+dx*.081*bob-Math.sin(u*3)*17;
    const length=p.rnd(.1,1.6)*r;
    c.globalAlpha=strength*Math.sin(Math.PI*u)*p.rnd(.46,1);
    c.fillStyle=u<.55?'#fff6b5':'#ffb249';
    c.fillRect(px,py,length*1.43,length);
  }
  c.restore();
}
