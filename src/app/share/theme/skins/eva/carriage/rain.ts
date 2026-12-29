import {crop,Brush,randomStream} from '../../../scenery/paint';
import {ease,unit} from '../../../scenery/direction';
import {fract,kit} from '../tram/art';

/** Fixed beads on the glass survive a change in direction or frame rate;
 * faster rivulets fed by the beads fall in jumps between dry patches. */
export const beads=crop(c=>{
  const {line,rand,fill,oval,wash}=kit(c,7795);
  for(let i=0;i<2480;i++) {
    const x=737+rand()*919,y=rand()*967;
    const s=.6+rand()**3*2.91;
    const r=s*(.89+.67*rand());
    oval(x,y,s*.97,r,'#748eaf5c','#15253973',.27);
    line([x-s*.47,y-r*.35,x+s*.31,y-r*.67],'#e6f7ffbd',.3+s*.28);
    if(s<2.3) continue;
    line([x-.31*s,y+r*.55,x+.45*s,y+.58*r],'#d2dff3cc',.77);
    if(rand()>.29) continue;
    const h=37+126*rand();
    const d=h*(.07+.19*rand());
    const path=new Path2D();
    path.moveTo(x,y);
    path.bezierCurveTo(x+d*.15,y-h*.33,x+d*.8-11,y-h*.65,x+d,y-h);
    line(path,wash(x,y,x,y-h,'#bee5f37d','#99d4f012'),s*.8);
  }
  for(let i=0;i<18;i++) {
    const x=rand()*870+719,w=rand()*33;
    fill([x,-40,x+w,-40,x-124+w,915,x-124,915],i%2?'#e8f0fa09':'#10183011');
  }
},[714,-16,972,1001]);

const rand=randomStream(1348);
const drops=Array.from({length:127},()=>({
  u:rand(),v:rand(),life:rand()*5+1.8,width:rand()**2*3.71+1.2,
  phase:rand()*6.2832,run:rand()*.36+.03,
}));
export function water(c:Brush,t:number,wet:number,shove:number) {
  if(wet<.01) return;
  const b=kit(c);
  c.save();
  for(const a of drops) {
    const u=fract(a.v+t/a.life), d=a.run;
    const x0=756+1083*a.u, y0=39+a.v*413;
    const v=.26*u+.41*ease(.14,.38,u)+.23*ease(.48,.61,u)+.1*ease(.73,1,u);
    const y=y0+v*(1252-y0);
    if(y>984) continue;
    const x=x0-v*d*810+3*Math.sin(v*27+a.phase)+shove*26*d;
    const size=a.width*(.61+.81*u);
    const h=size*(1.39+.59*Math.sin(u*15));
    c.globalAlpha=unit(wet*1.34-a.u*.18)*ease(.01,.11,u)*(1-ease(.83,1,u));
    const drip=new Path2D();
    drip.moveTo(x,y);
    drip.bezierCurveTo(x+.62*d*85,y-48,x+3+d*117,y-93,x+d*180-6,y-171);
    const line=b.wash(x,y,x,y-171,'#bdddf5a1','#adcfeb46','#ccdffd00');
    b.line(drip,line,size*.52);
    if(size<2.5) {
      b.oval(x,y,size,h,'#c3ddff93');
      continue;
    }
    const bulb=new Path2D();
    bulb.moveTo(x,y+h);
    bulb.quadraticCurveTo(x-size*1.3,y+h*.62,x,y-h*2);
    bulb.quadraticCurveTo(x+size*1.5,y+h*.82,x,y+h);
    b.fill(bulb,b.wash(x,y-h,x,y+h,'#6c8ba099','#151931c9','#bdd3efc9'),'#82a3b996',.66);
    b.line([x+size*.22,y-h*.75,x+size*.43,y+h*.23],'#f3fcffde',1.19);
    b.oval(x-.92,y+.52*h,.81,1.38,'#fffedf');
  }
  c.restore();
}

/** The backwards march of the traction poles is continuous across cuts.
 * Cable droop and the leading shoulder of the rail move with the sleepers. */
export function trackside(c:Brush,t:number,y:number,pan:number,night:number) {
  const b=kit(c,476);const {line,rect,fill}=b;
  c.save();
  c.globalAlpha=1-.96*night;
  for(let n=0;n<3;n++){
    const x=2031*n-413+pan-2031*fract(t*.61);
    line([x,y+281,x-11,y-635],'#1c1628',28);
    line([x-7,y+281,x-19,y-635],'#815758',5);
    rect(x-82,y-374,162,11,'#1e172b');
    line([x-62,y-373,x-10,y-332,x+59,y-372],'#1e1527',6);
    for(let j=0;j<3;j++){
      const u=x-57+53*j,h=y-382-9*j;
      line([u,y-366,u,h],'#2d2431',4);
      b.oval(u,h,6,8,'#d8b188','#312137',1.69);
      c.beginPath();c.moveTo(u,h);c.quadraticCurveTo(u+911,h+57,u+2031,h);
      c.lineWidth=1.86;c.strokeStyle='#453448';c.stroke();
    }
  }
  for(let i=0;i<15;i++){
    const x=i*145-145*fract(t*10.61);
    fill([x,y+202,x+8,y+202,x+27,y+422,x+12,y+420],'#251f35');
  }
  line([-124,y+206,1725,y+211],'#282234',13);
  line([-124,y+202,1725,y+207],'#b57854',4.6);
  c.restore();
}
