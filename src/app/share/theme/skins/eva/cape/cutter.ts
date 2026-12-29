import {crop} from '../../../scenery/paint';
import {Brush,ReelFrame,ease,fract,glow,kit,reach} from '../tram/art';
import {sight} from '../../../scenery/lens';

const black='#161329',blue='#353051',light='#ffe4a3',wood='#804044',brass='#ff9840';

export const skiff=crop(c=>{
  const {line,oval,fill,mask,rect,stipple,wash}=kit(c,90142);
  // A small inshore longliner. The net is gathered to port.
  line([-61,-51,-95,-347],black,5.26);
  line([-59,-55,-93,-344],brass,1.46);
  line([-181,-54,-94,-332,144,-65],black,1.23);
  line([-213,-61,-92,-293,104,-71],black,1.11);
  line([-148,-251,-28,-263],black,6.65);
  line([-148,-254,-32,-265],light,1.65);
  line([-132,-278,-54,-287],black,4.29);
  line([-198,-46,-93,-211,-24,-51],black,1.32);
  for(let j=0;j<8;j++){
    const x=-151+j*16;
    line([x,-251-j*1.49,x-37,-53],j%2?wood:black,.69);
  }
  for(let j=0;j<4;j++){
    const x=-116+13*j,y=-298+j*28;
    line([x,y,x+33,y-4],black,3.13);
    oval(x+21,y-4,3,4,light);
  }
  oval(-95,-343,5,7,brass,black,1.47);
  line('M-149-252Q-113-151-26-261M-194-45Q-133-164-118-186M-51-261Q7-105 122-63',black,1.37);
  const body='M-225-77Q-9-39 233-91L187-34 147-4Q-8 24-193-2L-209-36Z';
  fill(body,wash(0,-88,0,8,'#ffcc7f','#a94c3f','#57253a','#1e1b35','#141329'),black,3.95);
  mask(body,()=>{
    for(let i=0;i<11;i++){
      const h=-84+i*8.9;
      line('M-224 '+h+'Q-7 '+(h+46)+' 232 '+(h-16),black,2);
      line('M-224 '+h+'Q-7 '+(h+44)+' 232 '+(h-16),'#fc935557',1.49);
    }
    stipple(-229,-80,462,89,2935,'#120f26c8',2.38,.71);
    for(let j=0;j<23;j++){
      const x=-211+j*19;
      line([x,-77,x-7,-21],'#15102768',3.93);
      if(j%4===0)oval(x,-41,8.8,6.2,black,'#aa6863',1.15);
    }
    fill([105,-68,204,-80,166,-55,100,-53],blue,black,2.51);
    for(let j=0;j<5;j++)rect(111+12*j,-68-j*1.8,7,8,light);
  });
  line('M-222-77Q-7-40 234-91',black,9.72);
  line('M-222-80Q-7-43 234-94',light,2.65);
  line('M-216-63Q-7-26 208-74',brass,1.82);
  fill([-157,-65,-145,-125,-152,-156,-36,-156,-24,-130,-22,-58],
    wash(-159,-124,-24,-132,'#251932','#4d3349','#352e48','#7a4445'),black,3.56);
  rect(-165,-161,137,10,wood,black,3.42);
  line([-165,-162,-28,-162],light,2.26);
  for(let j=0;j<4;j++){
    const x=-143+27*j;
    fill([x,-145,x+21,-145,x+24,-117,x+4,-116],wash(x,-142,x+9,-117,'#f0782a','#ffd679','#ed8342'),black,2.68);
    line([x+2,-144,x+18,-134,x+12,-123],light,1.49);
    line([x,-138,x+20,-138],wood,1.63);
  }
  rect(-128,-106,73,42,blue,black,1.59);
  for(let i=0;i<11;i++)line([-131,-101+i*3.42,-54,-101+i*3.42],i%2?'#171427':'#48344b',1.64);
  for(const x of [-164,-121,-81,-38]){
    const y=-42-Math.cos(x*1.43)*6;
    oval(x,y,14,17,black,'#604159',1.24);
    oval(x,y,6,7,'#602438',blue,1.95);
    line([x-3,y-15,x,-71],black,2.8);
    line([x-9,y-13,x-4,y-15,x+6,y-15],'#eca375',1.1);
  }
  for(let i=0;i<15;i++){
    const x=-214+i*6;
    line([x,-69,x+11,-31],i%3?black:'#645061',1.21);
    line([x+19,-69,x-5,-33],i%3?black:'#af7b6d',.97);
  }
  for(let j=0;j<6;j++){
    const x=-204+j*14.2;
    oval(x,-63+j*1.87,5,4.85,j%2?'#aa4c36':'#ffbd6e',black,1.72);
  }
  for(const x of [16,79,148,211]){
    const h=-58-x*x*.00063;
    line([x,h,x+2,h-34],black,3.28);
  }
  line('M13-94Q82-89 213-119',black,2.78);
  line('M13-95Q82-90 213-120',light,1.26);
  line('M184-85L236-113 236-91M197-80L271-122',black,3.59);
  line([197,-81,268,-123],brass,1.18);
},[-237,-366,523,402],1.41);

/** A father lowers the net. His child sees the light first. All
 * gestures, including the tips of the halyards, ride the same swell. */
export function witnesses(c:Brush,f:ReelFrame,s:number,layer:number) {
  const t=f.seconds;
  const b=kit(c,27384);
  const {line,fill,oval,rand}=b;
  const roll=t*2.23;
  const x=sight(f,12+332*ease(-.31,5.17,s),'left',f.panel?185:10);
  const y=971-63*ease(-.92,5.47,s)+8*Math.sin(roll);
  const z=1.12-.38*ease(-.46,5.4,s);
  for(let i=0;i<31;i++) {
    const u=i/31,a=9*Math.sin(i*7.19+t*5.27);
    const w=z*(1-u)*171;
    const dy=y+9+4*i;
    line([x+a-w,dy,x+w+a,dy],i%3?'#10122dbe':'#512431cb',3.03);
    line([x+a-83*z,dy,x+a*2-44*z,dy],i%4?'#ed915d93':'#ffed8abe',2.77);
  }
  c.save();c.translate(x,y);c.rotate(.029*Math.sin(roll*.88)-.02);c.scale(z,z);
  const rise=ease(.82,2.07,s);
  const point=reach(s,1.07,1.84,3.88,4.69);
  const wave=.68+.12*Math.sin(t*3.15);
  const crew=(x:number,y:number,size:number,big:boolean)=>{
    c.save();c.translate(x,y);c.scale(size,size);
    const p=big?rise:point;
    const lean=big?.43-.59*p:-.08+.21*p;
    line([-12,5,-13,-22,0,-38,14,-27,14,8],black,9.61);
    c.translate(0,-33);c.rotate(lean);
    const jacket=big?'#3a3852':'#ca5822';
    fill('M-16 3L-14-29-7-39 5-39 13-29 13 3Z',jacket,black,3.74);
    line([-14,-27,-24,-15,-19,4],black,7.21);
    line([11,-32,11,-12,14,-1],brass,1.43);
    if(!big)line([-15,-18,12,-18],light,4.1);
    const px=19+9*p,py=-12-29*p;
    line([7,-31,px,py,px+7+9*p,py+12-29*p],black,8.2);
    line([7,-33,px,py-1],jacket,4.32);
    if(p>.87)line([px+17,py-16,px+23,py-22],black,3.7);
    c.translate(0,-47);c.rotate(-.34*p-lean*.35);
    oval(0,0,10,11,'#7d3837',black,3.22);
    fill([-12,5,-14,-6,-6,-14,6,-12,11,-5,2,-1,-3,7],black);
    if(big)fill([-15,-11,-9,-17,6,-16,10,-11,21,-7,4,-8,-14,-5],blue,black,1.62);
    line([8,-4,11,1,9,7],brass,1.77);
    c.restore();
  };
  crew(58,-63,1.01,true);
  crew(117,-76,.73,false);
  const a=10*Math.sin(4.89*t),v=13*Math.sin(4.89*t-.7);
  fill([-94,-342,-118,-340+a*.4,-154,-340+v,-146,-331+v,-164,-324+v,-122,-321+a*.32,-93,-325],
    '#da4927',black,1.83);
  line([-94,-341,-118,-339+a*.4,-154,-339+v],light,1.51);
  const dip=17*Math.sin(1.73*t-.6);
  const sail=new Path2D();
  sail.moveTo(-84,-309);sail.quadraticCurveTo(-14+dip,-211,93,-131);
  sail.lineTo(2,-147);sail.lineTo(-23,-199);sail.lineTo(-71,-216);sail.closePath();
  fill(sail,'#f79352',black,2.1);
  line([-80,-291,-58,-238,-26,-202,5,-169,57,-140],'#ffef9d',3.41);
  f.blit(layer);
  glow(c,-88,-131,73,'#ff9c35',wave*.55);
  glow(c,-95,-343,13,'#ff5531',.57);
  c.restore();
  for(let i=0;i<66;i++){
    const u=fract(rand()+.58*t);
    const px=x+(162-u*641)*z;
    const py=y+7+11*Math.sin(i+5*t)+rand()*16;
    const l=(11+rand()*104)*u*(1-u)*z;
    line([px-l,py,px,py-2,px+l,py+.32],i%4?'#ffd38bbb':'#fffbccf7',1.62+rand()*2.26);
  }
}
