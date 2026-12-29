import {Brush,Kit,glow,kit,tau,unit} from '../tram/art';

const stroke='#4b4255';
/** Fold marks and seal are on a light, flexible envelope. The two
 * halves bow in opposite directions in a shear. */
export function envelope(c:Brush,x:number,y:number,w:number,angle:number,bank:number,
                         t:number,hue=0,hot=0) {
  const b=kit(c,2730);
  const {line,fill,oval,wash}=b;
  c.save();
  c.translate(x,y);c.rotate(angle);
  const pose=Math.cos(bank),turn=Math.sin(bank);
  c.transform(1,.011*turn,.26*turn,.087+.913*Math.abs(pose),0,0);
  c.scale(w/100,w/100);
  const d=3.81*Math.sin(1.9*t+x*.003);
  const edge=new Path2D();
  edge.moveTo(-50,-34);
  edge.quadraticCurveTo(0,-34+d,50,-32);edge.lineTo(49,32);
  edge.quadraticCurveTo(0,37+d,-49,32);edge.closePath();
  const white=hue===1?'#ffdfb2':hue===2?'#cdedf3':'#fff7de';
  fill(edge,wash(-13,-32,4,33,white,'#e0e8e6','#98bdca'),stroke,1.38);
  if(pose>=0) {
    fill([-49,32,1,-6,49,32,5,34+d],wash(0,-16,0,32,'#aabcc1','#f7f3dc'),stroke,.73);
    const flap=new Path2D();
    flap.moveTo(-49,-33);flap.quadraticCurveTo(0,-33+d,49,-32);
    flap.quadraticCurveTo(17,0,2,6+d*.3);flap.quadraticCurveTo(-12,0,-49,-33);
    fill(flap,white,stroke,.83);
    oval(0,6,7.31,7.1,'#9f2839',stroke,.91);
    oval(0,4,5.33,5.11,'#d7392c','#5a2437',.77);
    line([-4,3,-2,1,1,.41,3,1.31],'#ffb264',1.2);
    if(w>64) {
      line([-49,-31,-45,-26,-43,-17,-36,-16,-18,-4],'#ffffff94',1.56);
      line([-41,21,-31,15,-27,9,-11,6],'#6a788b44',.77);
      line([41,-14,31,-9,29,-4,17,1],'#97a9a163',.72);
    }
    if(hot)glow(c,0,4,68,'#ffb348',hot);
  } else {
    b.rect(21,-26,21,24,'#a65040',stroke,1.71);
    b.rect(23,-24,17,19,'#fdd397','#fef1c3',1.81);
    line([25,-8,31,-21,36,-7],'#587283',2.19);
    line([-28,1,6,1,-7,6,26,6],stroke,1.4);
    line([-12,12,8,12],stroke,1.56);
    oval(19,-13,9,9,'#2c50651e','#33586b',1.04);
  }
  c.restore();
}

export function scatter(c:Brush,t:number,drift:number) {
  const mail=[
    [1108,657,69,-.31,.54],[1168,613,74,-.41,.91],[1482,489,53,-.46,.36],
    [1353,745,64,-.4,.41],[1238,726,59,-.2,1.17],[737,923,87,-.43,.09],
    [897,944,115,-.35,.73],[1093,913,96,-.16,-.11],[1143,862,178,-.54,-.42],
    [662,831,49,-.6,1.67],[433,931,83,-.13,-.31],[966,712,29,-.4,-1.46],
  ];
  for(let i=0;i<mail.length;i++) {
    const [x,y,w,a,b]=mail[i];
    const r=t-21;
    const k=1.62*i;
    const z=(.44+w/169);
    const u=x+z*(21*Math.sin(r*1.1+k)+r*13-drift);
    const v=y+z*(8*Math.sin(1.63*r+i)-r*16);
    envelope(c,u,v,w,a+.19*Math.sin(1.4*r+i),b+.91*Math.sin(r*.79+k),t+i,i%3);
  }
}

