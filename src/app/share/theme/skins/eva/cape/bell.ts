import {aim,sight,travel} from '../../../scenery/lens';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,reach,tau,unit} from '../tram/art';
import {gull,flock as seabirds} from '../tram/flight';
import {unfurl} from '../sails';
import {pose} from '../../../scenery/direction';
import {seaShot} from '../direction';
import {signal} from '../tram/cape';
import {turbine} from '../tram/water';
import {coast} from './coast';
import {flock} from './flock';
import {witnesses} from './cutter';
import {admiralty,bearing,hatch,ribbon} from './keel';

const gold='#ffae43',ivory='#fffbd1',ember='#ff5723';

/** A second, open wheel inside the hull. During the long note the
 * answering light travels all the way round it to the torn end. */
function escapement(b:Kit,t:number,s:number) {
  const {ctx,line,oval,fill}=b;
  const drive=.021*s*s+.18*s;
  const energy=signal(t);
  const flare=reach(s,1.54,2.74,3.2,4.78);
  for(let i=0;i<17;i++){
    const a=i*tau/17-drive;
    const sweep=a+.288;
    const low=249-8*Math.sin(3.36*s);
    const p=bearing(a,low,-11),q=bearing(sweep,low,-11);
    line(ribbon(a,sweep,266,-7,6),admiralty,4.6);
    line(ribbon(a,sweep,266,-6,6),'#ff9f53',2.38);
    line(ribbon(a,sweep,low,-11,6),admiralty,2.44);
    line([...p,...bearing(a+.111,266,-6),...q],admiralty,1.37);
    fill([...p,...bearing(a+.041,low-9,-11),...bearing(a+.086,low-9,-11),
      ...bearing(a+.122,low,-11),...bearing(a+.123,266,-6),...bearing(a,266,-6)],
      '#502c54',admiralty,1.32);
    line([...bearing(a+.041,low-9,-11),...bearing(a+.086,low-9,-11)],i%4?gold:ivory,2.24);
    const [gx,gy]=bearing(a+.128,257,-8);
    glow(ctx,gx,gy,43,ember,.41+.46*flare);
    oval(gx,gy,2.54,2.34,ivory);
  }
  const recede=ease(3.18,5.48,s),front=ease(.21,2.91,s);
  for(let i=0;i<81;i++){
    const v=i/81,a=1.03-5.52*v;
    const latest=reach(front-v,-.014,.022,.082,.24);
    const on=ease(v-.014,v+.026,front);
    const u=(.35+.38*energy+.24*latest)*on;
    const [x,y]=bearing(a,286,25);
    line([...bearing(a-.029,286,25),...bearing(a+.012,286,25)],'#2d1f34',3.61);
    if(on<=.001)continue;
    line([...bearing(a-.029,286,25),...bearing(a+.012,286,25)],i%5?gold:'#fff8a6',2.27);
    if(i%3===0||latest>.41)glow(ctx,x,y,23+latest*32,'#ff9b2b',u);
    if(latest>.16)oval(x,y,2.95,2.8,ivory);
  }
  if(front>.045){
    const [x,y]=bearing(1.03-5.52*front,286,25);
    glow(ctx,x,y,144,gold,.89*(1-recede));
    glow(ctx,x,y,66,ivory,.79*(1-recede));
    glow(ctx,x,y,228,ivory,.63*(1-recede),.052);
  }
  const [x,y]=hatch;
  glow(ctx,x,y,173,'#ff6e1e',.86);
  glow(ctx,x,y,94,'#ffc94a',.96);
  glow(ctx,x,y,67,'#fff8c2',.33+.55*energy,.39);
  glow(ctx,x,y,182,'#fff8c2',.49+.33*energy,.042);
  const u=reach(s,2.53,3.27,3.61,4.96);
  if(u>.01) {
    ctx.save();ctx.globalAlpha*=.75*u;
    for(let i=0;i<31;i++) {
      const a=tau*i/31-.16*s,d=56+81*Math.sin(2.16*i+2.1*s);
      const p=bearing(a,242,-9);
      const q=bearing(a+.04,242,-9);
      fill([...p,...q,...bearing(a-.23,d,-9)],b.wash(...p,...bearing(a-.23,d,-9),'#fff9a68f','#ff671521','#fff3a500'));
    }
    ctx.restore();
  }
}

/** The lower ring has just cleared the sea. A broken image of it
 * follows the wavelets, with foam thrown outwards from both sides. */
function wake(c:Brush,f:ReelFrame,x:number,y:number,z:number,sea:number,s:number,plate:number) {
  const {line,rand,fill,oval}=kit(c,85561);
  const t=f.seconds;
  const img=f.layers[plate];
  c.save();c.globalAlpha*=.49;
  const top=2*sea-y-579*z;
  for(let i=0;i<114;i++) {
    const dx=13*Math.cos(3.19*t+i*2.07)+21*Math.sin(2.04*t+i*i);
    const ypos=sea+i*2.57;
    const off=(ypos-top)/(1132*z);
    if(off<0||off>1||ypos>994)continue;
    const height=1.03+rand()*1.39;
    const sy=(1-off)*img.height;
    c.drawImage(img,0,sy,img.width,2.18*img.height/(1132*z),x-491*z+dx,ypos,1086*z,height);
  }
  c.restore();
  const fuel=1-ease(1.63,5.38,s);
  for(let j=0;j<7;j++){
    const k=fract(.113*s+j/7),w=(84+k*546)*z;
    const cy=sea+k*26*z;
    const opacity=reach(k,0,.082,.32,1);
    c.save();c.globalAlpha*=opacity*(.33+.56*fuel);
    for(let a=0;a<8;a++) {
      const q=.85*a+.17*j,d=.47*rand();
      const arc=new Path2D();
      arc.ellipse(x+z*32,cy,w,w*.086,0,q,q+d);
      line(arc,a%2?ivory:'#ff9861',1.3+3*rand());
    }
    c.restore();
  }
  for(let j=0;j<218;j++){
    const d=j%2?-1:1,r=rand()**1.61;
    const u=fract(rand()+s*(.67+rand()*.57));
    const x0=x+(28+90*d+r*d*261*u)*z;
    const h=(71+rand()*138)*(1-r*.81)*fuel;
    const y0=sea+(18*u-h*(u-u*u)*3.62+rand()*22)*z;
    const w=(.59+rand()*3)*z;
    const b=u*(1-u)*w*8.18;
    if(h<1)continue;
    const length=(u>.44?19:-21)*z*(1-r);
    fill([x0-b,y0,x0+2*w,y0+1,x0+length*.13,y0+length],j%3?'#ffebacb1':'#ffe0d678');
    if(j%4===0)oval(x0,y0,b*.62,b*.42,ivory);
  }
  for(let i=0;i<36;i++){
    const off=rand()-.5,k=fract(rand()+t*.73);
    const px=x+(38+off*169)*z;
    const py=y+(416+rand()*27)*z;
    const dy=(sea-py)*k;
    if(py<sea-.1)line([px,py+dy,px-k*k*24*z,py+Math.min(sea-py,dy+8+rand()*51)],'#fff2b758',.7+rand()*1.86);
  }
}

/** Very distant copies are folded triangles with a moving underside.
 * Their curves originate either at the lip of the door or on a
 * commutator inside it. The nearer, fully folded wings cross in front. */
export function river(c:Brush,t:number,x:number,y:number,length:number,height:number,
                      n:number,side:number,exposure=1,seed=37959) {
  const {rand}=kit(c,seed);
  const groups=Array.from({length:6},()=>new Path2D());
  for(let i=0;i<n;i++) {
    const j=i%3;
    const speed=.103+.052*rand(),time=fract(rand()+speed*t);
    const k=unit(time*1.07);
    const angle=16*rand()+7.3*t*speed;
    const v=(rand()+rand()-1)*(113+168*k);
    const whirl=Math.sin(t*.68+7.3*k+j*1.84);
    const px=x+side*(length*k+Math.sin(17*k+angle)*33*k);
    const py=y-k*(height+v)+(Math.sin(6*k)-k*2)*(42+24*j)+whirl*(17+51*j)*k;
    const r=(1.62+rand()*6.13)*(1+k)*Math.min(1,k*9)*(1-ease(.86,1,k));
    if(px<-24||px>1614||py<-23||py>1013||r<.64)continue;
    const bank=(.13+.56*Math.sin(angle*2.86+7*k))*r;
    const dy=-r*(height+v+124*Math.cos(6*k))/length;
    const ax=px+r*side,ay=py+dy,bx=px-.47*r*side,by=py-.47*dy;
    const back=px-r*side;
    const group=groups[j*2+Number(i%7===1)];
    group.moveTo(ax,ay);group.lineTo(back,py-bank-dy);group.lineTo(bx,by);group.closePath();
    const q=groups[i%3*2+Number(i%6===2)];
    q.moveTo(bx,by);q.lineTo(back,py+bank-dy);q.lineTo(ax,ay);q.closePath();
  }
  c.save();c.globalAlpha*=exposure;
  const palette=['#fffdcc','#fc7633','#ffd698','#ff9034','#fff9ef','#eda494'];
  for(let j=0;j<groups.length;j++){
    c.fillStyle=palette[j];c.fill(groups[j]);
  }
  c.restore();
}

export function emergence(c:Brush,f:ReelFrame,plate:number) {
  const s=f.time-28.56,t=f.seconds;
  const u=travel(s,-.36,4.76,.26);
  const rise=ease(-.14,4.91,s);
  const z=mix(1.48,.764,u);
  const x=sight(f,1196-169*u,'right',f.panel?205:164);
  const sea=836-83*u;
  const y=sea-(403+91*rise)*z;
  const roll=-.045+.13*u;
  const {path,sun}=coast(c,f,sea-7,-514+133*u,3129,false);
  const px=x+z*(hatch[0]*Math.cos(roll)-hatch[1]*Math.sin(roll));
  const py=y+z*(hatch[0]*Math.sin(roll)+hatch[1]*Math.cos(roll));
  glow(c,path,sun,321,'#fff869',.21);
  for(let i=0;i<5;i++)turbine(c,t,18+123*i-154*u,sea+11-i*2,.171-.028*i,i*1.3,'dusk');
  river(c,t,px,py,1997,573,407,-1,.79);
  flock(c,f.time,px,py,1,'behind');
  wake(c,f,x,y,z,sea,s,plate);
  c.save();aim(c,0,0,x,y,z,roll);
  f.blit(plate);
  escapement(kit(c),t,s);
  c.restore();
  if(s<2.28) {
    // The same seven spars from the previous angle beat once and fold
    // back into the broken lower hull before the long flash ends.
    c.save();c.translate(px,py);c.rotate(roll-.35);c.scale(.43*z,.43*z);
    const beat=17.68+2.38*s;
    const shot={...seaShot(beat,0),seconds:t,distant:pose(1250,471,-1184,-501,.716,.43)};
    unfurl(c,shot);
    c.restore();
  }
  const h=ease(.27,3.92,s);
  river(c,t,px,py,1783,411+173*h,701,-1,.97,719548);
  flock(c,f.time,px,py);
  glow(c,px,py,166,'#ffb434',.73,.27);
  seabirds(c,t,-322+227*s,641-261*u,.48,15,1,'dusk');
  witnesses(c,f,s,plate+1);
  gull(c,-518+487*s,813-291*u-78*Math.sin(1.32*s),2.91,t,2.91,1,-.061-.105*Math.cos(1.32*s),{dusk:true});
}
