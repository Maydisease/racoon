import {Plate,cut,path} from '../../citadel/plate';
import {ellipse} from '../../airway/brass';

/** Narrow scrapes along the bedding plane replace the large vertical
 * tool marks on the walls. They shorten and flatten towards the far rim. */
function tooth(p:Plate,slab:number[],x:number,width:number) {
  const c=p.c;
  c.save();c.clip(path(slab));
  const flecks=new Path2D(),light=new Path2D(),dust=new Path2D(),worn=new Path2D();
  const grooves=new Path2D(),soft=new Path2D();
  for(let i=0;i<width*18;i++){
    const u=p.rnd(x,x+width),v=p.rnd(-14,13);
    const l=p.rnd(.1,1.11)*(1+v*.026),k=p.rnd(-.26,.12);
    const a=l*p.rnd(.27,1.84),b=l*k;
    const d=i%4===0?dust:soft;
    cut(d,u,v,u+a,v+b);
    if(i%7===1){
      const q=p.rnd(.15,.47);
      flecks.moveTo(u,v);flecks.lineTo(u+.43*a,v-q);flecks.lineTo(u+a,v+.61*b);
      flecks.lineTo(u+a*.37,v+q*.47);flecks.closePath();
      cut(light,u+.13,v+q*.65,u+a*.82,v+.47*b+.12);
    }
    if(i%18===2){
      const side=p.rnd(-.13,.11);
      const e=p.rnd(.4,1.56);
      for(let j=0;j<5;j++){
        const r=u+j*.29,s=v+p.rnd(-.73,.58),h=e*p.rnd(.57,1.04);
        cut(grooves,r,s,r+h,s-h*.39+side);
        if(j%2===1)cut(light,r,s+.17,r+h*.73,s-h*.29+side+.18);
      }
    }
    if(i%23===5) {
      const r=p.rnd(2.6,9.61);
      worn.moveTo(u,v);
      worn.lineTo(u+.43*r,v-.35*r);
      worn.lineTo(u+.49*r,v-.13*r);
      worn.lineTo(u+.9*r,v-.27*r);
      worn.lineTo(u+r,v-.04*r);
      worn.lineTo(u+.59*r,v+.13*r);
      worn.lineTo(u+.22*r,v+.09*r);
      worn.closePath();
    }
  }
  p.fill(worn,'#53243819');
  p.line(dust,'#3a192948',.138);
  p.line(soft,'#ffe9ae5a',.114);
  p.fill(flecks,'#33142766');
  p.line(grooves,'#3f20334a',.103);
  p.line(light,'#fff1bdaf',.116);
  c.restore();
}

/** A fine break starts at the edge where it was loaded, then branches.
 * The lower lip remains in shadow, the high lip faces the morning sun. */
function split(p:Plate,x:number,y:number,l:number,h:number) {
  const trace=p.chip([x,y,x+l*.24,y+h*.21,x+l*.33,y+h*.46,
    x+l*.67,y+h*.51,x+l*.83,y+h*.82,x+l,y+h],.87,.23);
  const c=p.c;
  c.save();c.translate(.19,.24);
  p.line(trace,'#ffedb7ac',.19);
  c.restore();
  p.line(trace,'#492031bd',.18);
  p.line(trace.slice(0,10),'#34111d9b',.34);
  if(trace.length>20){
    const i=Math.floor(trace.length*.27)*2;
    const a=trace[i],b=trace[i+1];
    p.line(p.chip([a,b,a+1.9,b-.5,a+2.5,b+1.1,a+4.9,b+1.4],.56,.12),'#6c342eb9',.13);
  }
}

function fragment(p:Plate,x:number,y:number,w:number) {
  const h=w*p.rnd(.29,.61);
  p.fill(ellipse(x+w*.51,y+.1,w*1.2,.23*h,.015),'#3d182558');
  p.fill([x-w*.87,y,x-w*.4,y-.69*h,x+w*.05,y-h,x+w*.73,y-.73*h,x+w,y,x+.1,y+.27*h],
    '#7b4135','#391929',Math.min(.21,h*.35));
  p.fill([x-w*.76,y,x-w*.36,y-h*.66,x+.05*w,y-h+.06,x+.14*w,y-.31*h],
    '#e59b5c');
  p.fill([x-.42*w,y-h*.6,x+.04*w,y-h,x+.64*w,y-.64*h,x+.11*w,y-.5*h],'#ffdc8d');
  p.line([x-w*.37,y-.4*h,x+.18*w,y-.26*h,x+w*.38,y],'#ad6040',.17);
}

/** Two staggered courses curve away from the projecting edge. Both the
 * distal and close-up impressions are drawn with the same local seed. */
export function paving(p:Plate) {
  const c=p.c;
  const footprint='M-2 11L23-13 941-13 979 11V14H-2Z';
  p.fill(footprint,'#421e29');
  c.save();c.clip(new Path2D(footprint));
  for(let row=0;row<2;row++){
    const y=row? -4.9:-13.23,v=row?12.4:-5.21;
    const back=(x:number,b:number)=>x+(396-x)*(.00272*(12-b));
    for(let x=row?-3:-19;x<982;){
      const u=x+p.rnd(25,53),d=back(u,y),a=back(x,y),r=back(u,v),l=back(x,v);
      const e=p.rnd(.43,1.45);
      const slab=p.chip([l+.34,v-.76,a+.68,y+.71,a+1.77,y+.17,d-1.32,y+.17,
        d-.19,y+.62,r-.41,v-e*.37,r-1.66,v-.18,l+e,v-.07,l+.34,v-.76],1.24,.178);
      const tone=Math.floor(p.rnd(0,4));
      const mid=['#bf7750','#b96748','#c88051','#af684d'][tone];
      const face=p.wash(y,v,row?'#f2b976':'#ffcf8f',row?'#d18c58':'#e49f62',mid,'#a95a46');
      p.fill(slab,face,'#411a25',.31);
      p.fill([l+.32,v-.83,a+.54,y+.77,a+1.63,y+.28,l+2.68,v-2.96,l+1.36,v-.49],'#ffd6809c');
      p.fill([r-.5,v-1.3,d-.46,y+.54,d-1.05,y+2.75,r-1.33,v-1.57,r-2.94,v-.11,r-1.32,v-.13],'#542536a5');
      tooth(p,slab,Math.min(l,a)-1,Math.max(d,r)-Math.min(l,a)+1);
      p.line(p.chip([l+.67,v-.71,a+.86,y+.81,a+1.79,y+.41,d-1.57,y+.36],1.27,.118),'#ffdf92',.22);
      p.line(p.chip([l+1.51,v-.47,r-e,v-.62,r-.67,v-e],1.27,.109),'#803a3794',.34);
      // Short detached planes catch light on the bevel, especially near
      // a broken corner. Avoid a continuous bright stripe across the shot.
      for(let j=0;j<6;j++){
        const a=p.rnd(l+1.3,r-4),h=p.rnd(.38,1.07),w=p.rnd(1.4,4.47);
        p.fill([a,v-.43,a+.62*w,v-h-.48,a+w,v-h,a+w*.55,v-.26],'#ffc87788');
        p.line([a+.14,v-.54,a+w*.68,v-h-.35],'#ffe4a4aa',.17);
      }
      if(row&&p.rnd()<.83)split(p,l+1.23,v-.45,p.rnd(6,18),p.rnd(-12,-4));
      if(p.rnd()<.73)split(p,d-1.56,y+.4,p.rnd(-11,-4),(v-y)*.61);
      x=u;
    }
  }
  const sheen=c.createLinearGradient(19,-13,531,5);
  sheen.addColorStop(0,'#ffd89363');
  sheen.addColorStop(.36,'#ffd99226');
  sheen.addColorStop(.73,'#b7412221');
  sheen.addColorStop(1,'#34152a6c');
  c.fillStyle=sheen;c.fillRect(-2,-14,981,28);
  const grit=new Path2D();
  for(let i=0;i<1683;i++){
    const x=p.rnd(3,660),y=p.rnd(-12,11);
    cut(grit,x,y,x+p.rnd(.17,3.63),y+p.rnd(-.31,.16));
  }
  p.line(grit,'#ffd18756',.128);
  c.restore();
  for(let i=0;i<135;i++) {
    const x=p.rnd(28,825),d=p.rnd(.31,1.86);
    const y=i%3?p.rnd(-12.52,-7.38):p.rnd(8.41,11.53);
    fragment(p,x,y,d);
    if(i%5===0)fragment(p,x+d*1.72,y+.43,d*.39);
  }
}
