import {Kit,tau} from '../../tram/art';
import {bolt,brass,copper,enamel,flame,glint,gold,iron,jade,midnight} from './cabinet';

function race(b:Kit,y:number,r:number,h:number,warm:boolean):void{
  const {wash,oval,fill,line,stipple}=b;
  const depth=r*.092;
  const dark=warm?'#46202a':'#101631';
  const bottom=warm?'#82503b':iron;
  const highlight=warm?glint:jade;
  const metal=warm
    ?wash(-r,0,r,0,'#5a2630','#d57735',gold,'#ecbb67','#a85830','#612b29','#603335',gold,'#6c2732')
    :wash(-r,0,r,0,'#111329','#1d4158','#357481','#376677','#224157','#162241','#10182f',enamel,'#122540');
  const front=(d:number)=>{
    const points:number[]=[];
    for(let j=0;j<=48;j++){
      const a=j*tau/96;
      points.push(r*Math.cos(a),y+d+depth*Math.sin(a));
    }
    return points;
  };
  oval(0,y+h,r,depth,bottom,midnight,3.27);
  oval(0,y,r,depth,metal,midnight,3.61);
  const cap=new Path2D();
  cap.ellipse(0,y,r,depth,0,0,tau);
  b.mask(cap,()=>{
    stipple(-r,y-depth,2*r,3*depth,2.1*r,'#18204240',3.87,.34);
    stipple(-r,y-depth,2*r,3*depth,2.3*r,'#fff9d72d',4.81,-.19);
  });
  const rim=front(0);
  const side=[...rim];
  for(let j=rim.length-2;j>=0;j-=2)side.push(rim[j],rim[j+1]+h);
  fill(side,metal);
  line(front(h-2.13),dark,4.13);
  line(front(2.33),dark,4.91);
  line(front(.79),highlight,1.67);
  line(front(h*.73),warm?'#fff5c566':'#76bac18a',1.96);
  line([-r,y,-r,y+h],midnight,3.32);
  line([r,y,r,y+h],midnight,3.32);
  if(h>12)b.mask(side,()=>{
    stipple(-r,y,2*r,h+2*depth,r*2.31,'#e98c552d',3.67,.43);
    stipple(-r,y,2*r,h+2*depth,r*1.87,'#140c2743',3.21,-.38);
    for(let j=1;j<25;j++){
      const a=tau*j/50;
      const x=Math.cos(a)*r,t=y+Math.sin(a)*depth;
      bolt(b,x,t+h*.47,Math.min(5.1,h*.214),warm);
    }
  });
}

function sleeve(b:Kit,x:number,y:number,w:number,h:number):void{
  const {rect,line,wash,oval}=b;
  const a=x-w*.5,d=x+w*.5;
  rect(a,y,w,h,wash(a,y,d,y,iron,enamel,jade,iron,midnight,iron,enamel),midnight,3.16);
  line([a+w*.19,y+6,a+w*.19,y+h-4],glint,1.17);
  line([a+w*.46,y+7,a+w*.46,y+h],midnight,3.13);
  for(const u of [y+6,y+24,y+h-32,y+h-16]){
    rect(a-6,u,w+12,12,wash(a,u,d,u,copper,brass,gold,copper,'#472432',brass),midnight,2.51);
    line([a-4,u+1.83,d+4,u+1.83],gold,1.41);
    line([a,u+8,d,u+8],midnight,.94);
  }
  oval(x,y+3,w*.64,w*.11,brass,midnight,2.83);
}

function brake(b:Kit,x:number,y:number,z:number):void{
  const {ctx:c,fill,oval,line,rect,wash}=b;
  c.save();
  c.translate(x,y);c.scale(z,z);
  fill([-37,98,-32,-17,-17,-33,17,-33,32,-15,37,98],
    wash(-32,0,32,0,enamel,iron,midnight,iron),midnight,3.18);
  rect(-22,8,44,86,'#132339',midnight,2.3);
  for(let j=0;j<7;j++)line([-18,26+j*9,18,26+j*9],enamel,2.6);
  oval(0,0,28,28,brass,midnight,3.1);
  oval(0,0,23,23,iron,midnight,2.2);
  oval(0,0,18,18,gold,midnight,2.6);
  bolt(b,0,0,13,true);
  c.restore();
}

function gauge(b:Kit){
  const {ctx:c,fill,oval,line,wash,stipple}=b;
  c.save();
  c.translate(121,389);
  const elbow='M-29 1H-44Q-56 1-56 13V73';
  line(elbow,midnight,16.77);
  line(elbow,copper,12.26);
  line(elbow,brass,6.19);
  line('M-27-1H-46Q-58-1-58 11V73',gold,1.46);
  for(const u of [18,39]){
    b.rect(-64,u,16,6,copper,midnight,1.74);
    line([-63,u+1,-49,u+1],gold,1.11);
  }
  fill([-31,24,-6,32,-18,45,-45,45,-45,-18],iron,midnight,2.32);
  oval(1,3,38.1,37.5,midnight);
  oval(0,0,35.6,35.6,wash(-34,0,34,0,copper,gold,brass,copper),midnight,2.3);
  oval(0,0,30.1,30.1,iron,midnight,2.11);
  oval(0,0,26.51,26.51,wash(0,-26,0,28,'#ffe0a0','#fff3c8','#d6ad86'),midnight,1.55);
  stipple(-18,-17,33,35,158,'#793a2e54',1.81,.43);
  for(let i=0;i<=20;i++){
    const a=i*.228-3.864,u=Math.cos(a),v=Math.sin(a);
    const d=i%5?20:16.61;
    line([d*u,d*v,23*u,23*v],i>16?'#cf3e1c':iron,i%5?1.07:1.89);
  }
  for(const x of [-4,-1,2,5])line([x,13,x+.1,17],copper,1.36);
  c.restore();
}

export function pedestal(b:Kit):void{
  const {ctx:c,rect,line,wash,oval,rounded,fill,stipple}=b;
  rect(-183,475,367,394,wash(-170,0,178,0,midnight,iron,enamel,iron,midnight,iron),midnight,3.66);
  for(let j=0;j<9;j++)sleeve(b,-148+37*j,528,26,294);
  race(b,701,224,38,false);
  race(b,673,212,26,true);
  race(b,654,248,34,false);
  race(b,616,276,39,true);
  race(b,609,282,17,false);
  rect(-231,332,463,282,wash(-228,0,230,0,iron,midnight,'#101226',midnight,iron),midnight,4.73);
  for(let j=0;j<9;j++) {
    const x=-214+53*j;
    rect(x,342,32,263,'#101425',midnight,3.13);
    line([x+3,342,x+3,601],'#263648',2.22);
  }
  for(const d of [-1,1]){
    c.save();c.scale(d,1);
    sleeve(b,246,323,34,309);
    const elbow='M255 376C284 377 302 392 302 418V512Q302 537 261 538';
    line(elbow,midnight,25.17);
    line(elbow,copper,20.36);
    line(elbow,brass,12.13);
    line('M259 371C285 372 306 393 306 423V510',gold,3.27);
    rect(284,436,36,23,wash(284,0,320,0,copper,brass,gold,copper),midnight,3.11);
    rect(283,440,38,7,iron,midnight,1.61);
    rect(283,457,38,6,enamel,midnight,1.73);
    bolt(b,302,452,4.7,true);
    rounded(213,474,56,152,11,iron,midnight,3.31);
    rounded(221,484,40,101,9,midnight,enamel,1.5);
    for(let j=0;j<6;j++)rect(226,492+14*j,30,4.84,enamel,midnight,1.42);
    brake(b,209,559,.69);
    c.restore();
  }
  for(const [x,y,r] of [[-71,491,86],[115,491,41],[171,576.3,33]]){
    oval(x,y,r,r,midnight,iron,6.43);
    oval(x,y,r*.82,r*.82,iron,enamel,3.23);
    oval(x,y,r*.49,r*.49,midnight,brass,3.31);
  }
  // Only the far lip is occluded by the glass drum.
  c.save();
  c.beginPath();
  c.moveTo(-323,241);
  c.lineTo(-241,241);
  c.ellipse(0,241,241,22,0,Math.PI,0,true);
  c.lineTo(323,241);
  c.lineTo(323,415);
  c.lineTo(-323,415);
  c.clip();
  race(b,325,274,16,false);
  race(b,309,259,19,true);
  race(b,282,272,33,false);
  race(b,266,279,18,true);
  race(b,248,258,23,false);
  race(b,242,264,13,true);
  c.restore();
  gauge(b);
  const plate=[-189,686,182,686,205,719,205,784,-207,784,-207,708];
  fill(plate,wash(0,685,0,784,enamel,iron,midnight),midnight,3.44);
  b.mask(plate,()=>stipple(-214,679,418,108,1742,'#ffcb6f3c',4.27,.47));
  for(let j=0;j<19;j++){
    const x=-157+j*17.4;
    rounded(x,697,8.4,67,4.1,'#111731',iron,1.94);
  }
  for(let i=-1;i<=1;i+=2)for(const y of [706,769])bolt(b,182*i,y,7.44,true);
}

export function canopy(b:Kit):void{
  const {rect,line,wash,fill}=b;
  sleeve(b,0,-476,86,171);
  fill([-196,-316,-151,-341,-78,-361,-39,-383,39,-383,77,-359,151,-342,196,-316],
    wash(-193,-333,202,-332,iron,enamel,jade,iron,midnight,enamel),midnight,3.22);
  for(const d of [-1,1])for(const s of [63,121,167]){
    const edge=[d*21,-379,d*s*.46,-354,d*s*.83,-341,d*s,-320];
    line(edge,midnight,4.36);line(edge,jade,1.68);
  }
  rect(-52,-425,104,23,brass,midnight,3.1);
  race(b,-351,141,18,true);
  race(b,-332,201,21,false);
  race(b,-313,229,16,true);
  race(b,-301,265,23,false);
  race(b,-282,275,16,true);
  for(let j=1;j<23;j++){
    const a=j*Math.PI/23,x=272*Math.cos(a),v=25*Math.sin(a);
    line([x,-281+v,x,-285-v],midnight,1.5);
    line([x-2,-281+v,x-2,-284-v],gold,.93);
  }
}

/** The pitch radii are exact multiples of the tooth count. The larger
 * wheel and pinion are drawn separately and counter-rotate at that ratio. */
export function gear(b:Kit,count:number,spokes:number):void{
  const {ctx:c,fill,line,wash,oval,stipple}=b;
  const r=count*3;
  const rim:number[]=[];
  const pitch=tau/count;
  for(let j=0;j<count;j++){
    for(const [u,v] of [[-.5,-7],[-.31,-6.6],[-.23,.4],[-.18,5.2],[.17,5.2],[.24,.4],[.32,-6.6]]){
      const a=(j+u)*pitch;
      rim.push(Math.cos(a)*(r+v),Math.sin(a)*(r+v));
    }
  }
  const ring=new Path2D();
  ring.moveTo(rim[0],rim[1]);
  for(let j=2;j<rim.length;j+=2)ring.lineTo(rim[j],rim[j+1]);
  ring.closePath();
  ring.moveTo(.73*r,0);
  ring.arc(0,0,r*.73,0,-tau,true);
  const bronze=wash(-r*.82,-r,r*.45,r,flame,'#ffe8a0',brass,'#a55032','#754033','#c47b3c');
  c.save();
  c.translate(2.7,5.7);
  fill(ring,'#723a30',midnight,3.16);
  c.restore();
  fill(ring,bronze,midnight,2.87);
  for(const q of [.736,.774,.828]){
    const circle=new Path2D();
    circle.arc(0,0,q*r,0,tau);
    line(circle,q>.8?copper:midnight,2.41);
    const lip=new Path2D();lip.arc(-.4,-.96,q*r,0,tau);
    line(lip,gold,1.06);
  }
  b.mask(ring,()=>stipple(-r,-r,2*r,2*r,count*51,'#4c193e4a',2.62,.62));
  for(let j=0;j<count;j++){
    c.save();c.rotate(j*pitch);
    line([r-6,-4.13,r+4,-2.84,r+4.12,2.16],gold,1.27);
    line([r-7,5.7,r+1,4.74],copper,1.27);
    if(j%2===1)bolt(b,r*.87,0,r*.026,true);
    c.restore();
  }
  for(let i=0;i<spokes;i++){
    c.save();c.rotate(tau*i/spokes);
    const rib=[.11*r,-.12*r,.51*r,-.067*r,.69*r,-.075*r,.756*r,-.13*r,
      .756*r,.13*r,.66*r,.078*r,.31*r,.084*r,.11*r,.13*r];
    fill(rib,wash(0,-.1*r,0,.1*r,gold,brass,copper),midnight,2.27);
    line([.3*r,-.042*r,.69*r,-.039*r],gold,1.86);
    line([.31*r,.026*r,.69*r,.018*r],copper,2.17);
    bolt(b,.646*r,0,.043*r,true);
    c.restore();
  }
  oval(0,0,.302*r,.302*r,bronze,midnight,2.98);
  oval(0,0,.246*r,.246*r,iron,midnight,2.31);
  for(let i=0;i<6;i++){
    const a=tau*i/6;
    bolt(b,r*.199*Math.cos(a),r*.199*Math.sin(a),r*.032,true);
  }
  bolt(b,0,0,r*.13,true);
}
