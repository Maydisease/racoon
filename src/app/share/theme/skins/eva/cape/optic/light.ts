import {Cel} from '../../../../scenery/paint';
import {Brush,Kit,glow,kit,tau,ease,unit} from '../../tram/art';
import {place} from './atlas';
import {flame,glint,gold} from './cabinet';
import {oblique,radius,section,step} from './glass';
import {ribs} from './mechanism';

/** A reversed section of the actual horizon seen through the cut glass.
 * Each step changes the field of view and the offset of the refracted image.
 * The innermost button stays transparent for the filament behind it. */
function refract(c:Brush,sea:Cel,sine:number,cosine:number):void{
  if(cosine<.02)return;
  c.save();
  c.scale(-1,-1);
  c.globalAlpha*=.82*ease(.02,.38,cosine);
  const sx=sea.width/1920,sy=sea.height/1332;
  for(let i=0;i<9;i+=2){
    const r=148-i*12.21;
    const u=1196-373*sine+2.6*i*i,v=727-i*9;
    const span=r*(2.3-.111*i);
    const inner=Math.max(38.11,r-24.42);
    c.save();
    c.beginPath();
    c.arc(0,0,r,0,tau);
    c.moveTo(inner,0);
    c.arc(0,0,inner,0,-tau,true);
    c.clip('evenodd');
    c.drawImage(sea,(u-span)*sx,(v-span)*sy,2*span*sx,2*span*sy,-r,-r,2*r,2*r);
    // The narrow window post and its sunlit edge bend across the cuts.
    const mast=(154*sine-48)*(1-.049*i);
    c.rotate(-.108-.28*sine);
    c.fillStyle='#0b395ca1';
    c.fillRect(mast,-r*1.1,17,r*2.2);
    c.fillStyle='#fffbadf8';
    c.fillRect(mast-4.8,-r*1.1,4.8,r*2.2);
    c.restore();
  }
  c.restore();
}

function windowGlass(b:Kit,sheet:Cel,sea:Cel,a:number,power:number):void{
  const {ctx:c,fill,oval,line}=b;
  const sa=Math.sin(a),ca=Math.cos(a);
  if(ca<=.001)return;
  c.save();
  c.transform(ca,-oblique*sa,0,1,radius*sa,oblique*radius*ca);
  place(c,sheet,'panel');
  c.scale(1,.925);
  refract(c,sea,sa,ca);
  const bright=.09+.91*power;
  glow(c,0,0,148,'#ff8725',bright*.76);
  // Warm moving catchlights on the bevels and a diametrically opposed
  // blue-green reflection from the sky.
  place(c,sheet,'lens');
  const hx=-129*sa,hy=-48+19*sa;
  c.save();
  c.globalAlpha*=ca*(.86-.46*power);
  const streak=c.createLinearGradient(hx-43,-63,hx+31,-27);
  streak.addColorStop(0,'#9cf2fa00');
  streak.addColorStop(.28,'#cefff959');
  streak.addColorStop(.32,'#fefffba0');
  streak.addColorStop(.62,'#d7ffff4a');
  streak.addColorStop(.71,'#fcffd49b');
  streak.addColorStop(.78,'#ffca7a35');
  streak.addColorStop(1,'#e7af4e00');
  oval(0,0,143,143,streak);
  glow(c,hx,hy,47,'#ffe989',.89);
  glow(c,hx,hy,21,'#fffde0',.93);
  line([hx-1.2,hy+10,hx+2.7,hy-11],'#fff9d7',1.31);
  line([hx-14,hy-1,hx+15,hy+1],'#fffde8',1.49);
  c.restore();
  for(let j=0;j<9;j++){
    const r=144.5-j*12.21;
    const q=4.38+1.84*sa+j*.092;
    const arc=new Path2D();
    arc.arc(0,0,r,q,q+.19+.055*sa);
    line(arc,'#ffffd3cb',1.8+1.28*ca);
    const hit=new Path2D();
    hit.arc(0,0,r-4.1,q+2.98,q+3.41);
    line(hit,'#97ffe687',3.76);
  }
  const hot=bright*(.23+.77*ca);
  const dx=-sa*23;
  glow(c,dx,0,154,flame,hot*.94);
  glow(c,dx,0,63,'#fff594',hot);
  c.save();
  c.globalAlpha*=unit(power*1.19)*(.32+.68*ca);
  oval(dx,0,19.6,21.14,'#fffde1');
  fill([dx-63,0,dx-9.3,-5,dx,-61,dx+5,-5,dx+57,0,dx+4,6,dx,63,dx-7,4],glint);
  c.restore();
  c.restore();
}

export function lamp(b:Kit,sheet:Cel,sea:Cel,angle:number,power:number):void{
  const {ctx:c,line}=b;
  place(c,sheet,'drum');
  for(let j=0;j<5;j++)windowGlass(b,sheet,sea,angle+j*step,power);
  for(const d of [-1,1])for(let i=0;i<9;i++){
    const [r,h]=section(i+.46);
    const a=angle+.047*i+.42*d;
    const x=r*Math.sin(a),z=oblique*r*Math.cos(a),y=d*h+z;
    line([x-11,y-1,x+9,y,x+33,y-1.54],'#ffffafd6',2.16);
    if(power<.01)continue;
    const lit=new Path2D();
    lit.ellipse(0,d*h,r,oblique*r,0,.43,2.48);
    c.save();
    c.globalAlpha*=power*(.59+.34*Math.cos(a*4));
    line(lit,'#ffcd60',4.86);
    c.restore();
  }
  ribs(b,angle,power);
  place(c,sheet,'top');
}

/** The emanating side beam shares its azimuth with the next bull's-eye.
 * Its elevation and width are projected separately. */
export function shaft(c:Brush,angle:number,power:number,t:number):void{
  if(power<.002)return;
  const {fill,line,rand}=kit(c,279524);
  const a=angle+step,s=Math.max(.63,Math.sin(a)),z=Math.cos(a);
  const slope=1.31*oblique*z/s;
  c.save();
  c.translate(radius*s,radius*z*oblique);
  c.transform(1,slope,0,1,0,0);
  c.globalAlpha*=power;
  const length=1640;
  const rays=[
    [177,288,-16,'#ee36230a','#ff462b07','#ff682105'],
    [155,243,7,'#ff452712','#ff392510','#ff682109'],
    [137,229,-12,'#ff6a2e45','#ff672733','#ff682108'],
    [128,206,-6,'#ff953684','#ff703b4e','#ff5c2b15'],
    [99,161,8,'#ffc24c7b','#ffac5341','#ff955b11'],
    [73,118,0,'#ffda7371','#ffc75540','#ffe87213'],
    [47,74,1,'#ffe68488','#ffbd7058','#ffda8415'],
    [18,49,0,'#fffac3a0','#ffe78f60','#fffab61a'],
    [4,17,0,'#faffdad9','#fff9a660','#fff7be18'],
  ] as const;
  for(const [h,d,offset,start,middle,end] of rays){
    const lens=-59+11*Math.sin(a*2);
    const light=c.createLinearGradient(lens,0,length,0);
    light.addColorStop(0,'#ffecb000');
    light.addColorStop(.085,start);
    light.addColorStop(.43,middle);
    light.addColorStop(1,end);
    const fan=new Path2D();
    fan.moveTo(lens,0);
    fan.quadraticCurveTo(lens,-h,67,-h);
    fan.lineTo(length,offset-d);
    fan.lineTo(length,offset+d);
    fan.lineTo(67,h);
    fan.quadraticCurveTo(lens,h,lens,0);
    fill(fan,light);
  }
  for(let j=0;j<26;j++){
    const y=(rand()-.5)*223;
    const dx=length*(.15+.83*rand()),dy=y*(1+dx*.00031)+2*rand();
    const u=11+rand()*112;
    fill([u-45,y,dx,dy,u,y+rand()*3.24],j%3?'#fff9ba35':'#ff9f361f');
  }
  for(let j=0;j<103;j++){
    const x=rand()*1253+15*t,y=(rand()-.5)*361+18*Math.sin(1.47*t+j);
    const spark=rand()*3.45*(.61+.39*Math.sin(t*3.48+j));
    line([x,y,x+spark,y-.52],glint,spark+.1);
  }
  glow(c,338,3.1,637,'#ffbb34',.57,.235);
  glow(c,0,0,436,'#ff7627',.82,.65);
  glow(c,0,0,201,gold,.84);
  glow(c,0,0,113,'#fff9c9',1,1.55);
  glow(c,0,0,598,'#fffac8',.68,.046);
  c.restore();
}

export function flare(c:Brush,angle:number,power:number):void{
  const x=radius*Math.sin(angle),y=oblique*radius*Math.cos(angle);
  const strength=power*(.36+.64*Math.cos(angle*1.88));
  glow(c,x,y,317,'#ff9d32',.65*strength);
  glow(c,x,y,127,'#ffef99',.97*strength);
  glow(c,x,y,553,'#fffab8',.95*strength,.022);
  glow(c,x,y,39,'#fffedf',strength);
}
