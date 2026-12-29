import {ease,unit} from '../../../scenery/direction';
import {randomStream} from '../../../scenery/paint';
import {Pen,tau} from './brush';

const rand=randomStream(546317);
const mouths=[
  [-142,48,87,16],[-111,51,139,26],[-73,41,103,15],[-38,58,171,35],
  [-5,49,136,18],[22,42,121,26],[68,52,145,25],[105,42,81,14],[127,55,94,26],
].map(([x,y,h,w])=>({x,y,h,w,start:Math.abs(x+32)/232,phase:tau*rand(),speed:5.6+rand()*2.1}));
const trails=Array.from({length:63},()=>({
  x:-133+258*rand(),drift:13+24*rand(),phase:rand(),heat:rand(),
  speed:.43+rand()*.81,reach:84+rand()*192,offset:rand()*tau,
}));
const coal=Array.from({length:74},()=>({
  x:-163+312*rand(),y:63+19*rand(),w:1.76+12.5*rand(),age:rand()*tau,
}));

/** Successive isotherms follow the same moving column of air. A bulge
 * propagates from the split log to the tip, where it can pinch off and
 * rise a little further. The white base stays attached to the fuel. */
export function lick(path:Path2D,x:number,y:number,height:number,radius:number,
              drift:number,phase:number,layer:number,detail=1) {
  const end=layer===0?1:layer===1?.82:layer===2?.54:.31;
  const r=radius*(1-.217*layer);
  const steps=Math.max(6,Math.floor((14+12*end)*detail));
  let baseX=0,baseY=0,lastX=0,lastY=0;
  for(let i=-steps;i<=steps;i++){
    const v=1-Math.abs(i)/steps;
    const z=v*end;
    const a=phase-6.7*z;
    const push=Math.sin(a)+.54*Math.cos(a*1.73+z*5);
    const curl=Math.sin(z*16-1.72*phase)+.43*Math.cos(z*27-2.35*phase);
    const neck=unit((v-.22)*1.42);
    const puff=.89+.22*Math.sin(a*1.6)+.21*Math.sin(13.4*z-1.8*phase)+.14*curl;
    const taper=(1-v*v)*(.27+.77*Math.sin(.71+v*2.25));
    const w=r*taper*Math.max(.09,puff-.18*neck*push);
    const rim=Math.sign(i)*w*(1+.11*Math.cos(a*2+i*.31*layer));
    const dx=drift*z*z+radius*(.66*push+.21*curl)*z+.09*radius*Math.cos(a*1.68);
    const px=x+dx+rim;
    const py=y-height*z+rim*(.19*curl+.082*push)+layer*.71;
    // Smooth the rising folds, keeping a single sharp cusp at the tip.
    if(i===-steps)path.moveTo(baseX=px,baseY=py);
    else if(!i||i===steps)path.quadraticCurveTo(lastX,lastY,px,py);
    else path.quadraticCurveTo(lastX,lastY,(lastX+px)/2,(lastY+py)/2);
    lastX=px;lastY=py;
  }
  path.quadraticCurveTo(x,y+radius*.51,baseX,baseY);
  path.closePath();
}

function embers(p:Pen,t:number,heat:number) {
  const c=p.ctx;
  const ash=new Path2D(),lit=new Path2D(),char=new Path2D();
  for(const {x,y,w,age} of coal){
    const d=(x+31)/226;
    const glow=heat-Math.abs(d)*.64;
    if(glow<.04)continue;
    const e=w*(.31+.3*Math.cos(7.7*t+age)+.19*Math.sin(9.3*t+x));
    const a=age>4.21?lit:ash;
    const l=w*ease(.04,.27,glow);
    a.moveTo(x,y);a.lineTo(x+l*.49,y-e*.21);
    a.lineTo(x+l,y-1+age*.3);a.lineTo(x+l*.37,y+.63+e*.11);a.closePath();
    if(age>3.8){
      char.moveTo(x-1.6,y+2);char.lineTo(x+w*.3,y-2);
      char.lineTo(x+w*.91,y+2);char.lineTo(x+w*.28,y+5);char.closePath();
    }
  }
  p.fill(char,'#310d16');
  p.fill(ash,'#e74a0eb7');
  p.fill(lit,'#ffb634');
  const outer=new Path2D(),core=new Path2D();
  for(const u of trails) {
    const r=u.phase+t*u.speed;
    const v=r-Math.floor(r);
    const ignition=ease(.02,.33,heat-Math.abs(u.x+32)/216);
    const a=u.offset+v*6.1;
    const x=u.x+v*v*u.drift+10*v*Math.sin(a);
    const y=54-u.reach*v;
    const w=ignition*(1-v*v)*(.53+1.27*u.heat);
    if(w<.27||y< -191)continue;
    const draw=u.heat>.55?core:outer;
    const h=w*(2.84+2.74*Math.cos(a*1.1));
    draw.moveTo(x-w,y);
    draw.quadraticCurveTo(x+w*.92,y+1.9*w,x+w,y-h*.76);
    draw.lineTo(x+w+1.36*Math.cos(a),y-h*1.47);
    draw.quadraticCurveTo(x,y-.62*h,x-w,y);
    draw.closePath();
  }
  c.save();c.globalAlpha*=heat;
  p.fill(outer,'#fe671f');
  p.fill(core,'#ffdf81');
  c.restore();
}

export function firebox(p:Pen,t:number,heat:number) {
  const c=p.ctx;
  const sway=.52*Math.cos(t*2.41)+.31*Math.sin(t*4.91)+.17*Math.cos(t*8.61);
  const flame=[new Path2D(),new Path2D(),new Path2D(),new Path2D()];
  const haze=new Path2D(),ribbons=new Path2D();
  for(const {x,y,h,w,start,phase,speed} of mouths){
    const fuel=ease(.013+start*.73,.195+start*.88,heat);
    if(!fuel)continue;
    const clock=t*speed+phase;
    const length=h*fuel*(.93+.124*Math.sin(clock)+.174*Math.cos(1.52*clock)+.123*sway);
    const draw=(sway*24-9+14*Math.sin(clock*.571)+.065*x)*fuel;
    const width=Math.min(w*fuel*(.94-.096*Math.cos(clock)),length*.2);
    lick(haze,x,y,length*1.18,width*1.52,draw,clock,0);
    for(let i=0;i<4;i++)lick(flame[i],x,y,length,width,draw,clock,i);
    // The thin reverse curl travels up the opposite side of each hot core.
    const leaf=clock*.17,age=leaf-Math.floor(leaf);
    const s=age*.82+.12;
    const a=-.71+1.31*Math.sin(phase);
    const px=x+width*(a+.31*Math.cos(clock*.76))+draw*s*s;
    const py=y-s*length;
    const m=Math.sin(age*Math.PI);
    lick(ribbons,px,py,length*(.16+.33*m),width*(.13+.44*m)*m,draw*.21,clock+2,1);
    // A small eddy sheds from the lee edge and vanishes before wrapping.
    const puff=clock*.226+phase;
    const v=puff-Math.floor(puff);
    const z=.33+.73*v;
    const taper=Math.sin(v*Math.PI);
    const cx=x+draw*z*z+(a<0?1:-1)*width*(.88+.3*Math.sin(clock-5.2*z));
    const cy=y-z*length;
    lick(ribbons,cx,cy,length*.25*taper,width*.14*taper,draw*.13*taper,clock-1,1);
    if(fuel>.15)p.pool(x+draw*.43,y-length*.44,width*2.9,length*.86,
      '#ffa10562','#ff510930','#ed201300');
  }
  c.save();
  c.globalAlpha*=ease(0,.21,heat);
  p.fill(haze,p.wash(-165,46,'#e8330900','#f8390f48','#f52909ac'));
  p.fill(flame[0],p.wash(-159,60,'#ed280b64','#fe4308bf','#ff7811','#ffab13'));
  p.fill(ribbons,p.wash(-131,57,'#ff43125c','#ff9c21d9','#fff080d4'));
  p.fill(flame[1],p.wash(-142,51,'#fd5a106b','#ff9617','#ffce35'));
  p.fill(flame[2],p.wash(-63,52,'#ffb719aa','#ffdf54','#fff6a4'));
  p.fill(flame[3],p.wash(-27,55,'#ffe9729b','#fff9ad','#ffffdf'));
  // Exposed dark splits hold a visible silhouette beneath the yellow base.
  const plate=p.wash(-1,13,'#833318','#3b1318','#1c0d18');
  for(const [x,y,w,r] of [[-146,51,78,-.06],[91,41,65,.2],[-74,52,102,.08],[49,59,62,-.18]]) {
    const show=ease(.05,.29,heat-Math.abs(x+32)/244);
    if(!show)continue;
    p.begin(x,y,1,r);
    c.globalAlpha*=show;
    p.fill([0,2,13,-2,19,.8,33,-1,45,4,w,-3,w+2,9,17,15,3,11],
      p.wash(-3,18,'#75301b','#411322','#27121c'),'#62201b',1.32);
    p.stroke('M1 1L11-2 18 0 26-1M30 1L37 1 43 4M2 8L7 4 19 7M26 7L36 4 43 10','#f35916',1.61);
    p.line([w*.6,3.9,w*.7,2,w*.78,4,w-1,-3],'#ffbf42',1.1);
    p.stroke('M6 7Q12 6 15 9L24 7 19 11 31 8 38 10M24 4L37 6 29 2M44 8L49 5 55 6','#1c101b',.94);
    p.oval(2,6.5,4.7,6.9,plate,'#f7721f',1.28,-.21);
    p.stroke('M1 1L0 6 3 8M12 13L19 9 24 11M13 4L23 2 25 4 31 4M36 9L42 8 47 9', '#ef4824',.73);
    p.end();
  }
  embers(p,t,heat);
  c.restore();
}
