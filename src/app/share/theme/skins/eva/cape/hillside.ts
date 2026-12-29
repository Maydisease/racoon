import {crop} from '../../../scenery/paint';
import {travel} from '../../../scenery/lens';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,randomStream,tau} from '../tram/art';
import {house} from '../tram/town';
import {flock as birds} from '../tram/flight';
import {coast} from './coast';
import {river} from './bell';
import {flock} from './flock';

const dusk='#321d37',rim='#fed08a';
const width=2390,height=606;
interface Terrace {
  x:number;
  y:number;
  w:number;
  h:number;
  variant:number;
  start:number;
  lanterns:boolean[];
  magnolia:boolean;
}
function street(seed:number,number:number,scale:number) {
  const rand=randomStream(seed);
  let x=-42;
  const row:Terrace[]=[];
  for(let j=0;x<width;j++){
    const v=x/width;
    const w=scale*(86+94*rand()),h=scale*(79+84*rand());
    const y=478+Math.sin(10*v+number*.41)*47-157*(1-v)**1.32+117*(number%2)-scale*26;
    row.push({x,y,w,h,variant:j%13,
      start:.21+1.93*(1-v)+rand()*.46+.19*number,
      lanterns:Array.from({length:6},()=>rand()<.67),
      magnolia:rand()<.29});
    x+=w-.17*rand()*w;
  }
  return row;
}
const hills=[street(4211,0,.62),street(4918,1,.89),street(12616,2,1.36),street(1291,3,1.11)];

function tree(b:Kit,x:number,y:number,s:number) {
  const {rand,line,fill,dab}=b;
  line([x,y,x+s*.12,y-s*.68,x-s*.28,y-s*1.17],dusk,s*.082);
  for(let j=0;j<13;j++) {
    const h=s*(.49+rand()*.59);
    const px=x+s*(rand()-.5),py=y-h;
    const d=s*(.16+rand()*.21);
    line([x,y-s*.28,px,py],dusk,s*.057);
    fill([px-d,py,px-.7*d,py-d,px+.71*d,py-.96*d,px+d,py+.1*d,px,py+.62*d],j%2?'#24233b':'#282d3b');
    for(let k=0;k<73;k++){
      const a=tau*rand(),r=d*rand()**.39;
      const u=r*Math.cos(a),v=r*Math.sin(a);
      dab(px+u,py+v,.41+rand()*7,.82+rand()*4,
        v<-.51*d&&u>-.42*d?k%2?'#ed8557':'#9c5e44':k%2?'#352c42':'#191a2e',2.41);
    }
  }
}

/** The same stepped gables the mail tram left in the morning. Windows are
 * lit in front-to-back order, so a newly lit room cannot shine through
 * another house in front of it. */
function maskWall(b:Kit,land:number[],row:Terrace[]){
  const {rand,line,rect,mask,oval}=b;
  mask(land,()=>{
    for(let i=0;i<14;i++)for(let j=0;j<38;j++){
      const u=69*j-(i%2)*34,v=236+i*29;
      rect(u,v,68,28,i%3?'#653646':'#5c3146',dusk,1.27);
      line([u+1,v+2,u+58,v+2],'#c96d57',1.15);
    }
    for(const d of row){
      const {x,y,w}=d;
      for(let i=0;i<3;i++){
        const u=x+w*rand(),h=36+rand()*84;
        if(i<1)tree(b,u,y+h*.88,h*.61);
      }
      line([x,y+3,x+w,y+3],'#ffb261',3.31);
      line([x,y+13,x+w,y+13],dusk,3.1);
      for(let j=0;j<6;j++){
        const xx=x+j*w/6;
        line([xx,y,xx,y+22],dusk,2.57);
      }
      if(d.variant%2) {
        line([x+11,y+9,x+11,y+93],dusk,4.31);
        oval(x+11,y+25,5.21,7.13,'#ffad52',dusk,2.68);
      }
    }
  });
}

function paintStreet(c:Brush,row:Terrace[],shade:string) {
  const b=kit(c,76594);
  const {line,fill,rand,rect,stipple}=b;
  const land:number[]=[0,height];
  for(const d of row)land.push(d.x,d.y-8,d.x+d.w,d.y-8);
  land.push(width,height);
  fill(land,'#422d45');
  maskWall(b,land,row);
  for(const d of row) {
    if(d.magnolia)tree(b,d.x+d.w*.48,d.y-d.h*.11,d.h*.67);
    house(b,d.x,d.y,d.w,d.h,d.variant);
    const {x,y,w,h}=d;
    const u=x+w*.72,v=y-h-w*.14;
    line([u,v,u-3,v-26],dusk,1.59);
    line([u-17,v-17,u+14,v-18],rim,1.2);
    for(let k=0;k<3;k++){
      const a=x+w*.1+k*w*.29;
      rect(a,y+8,w*.12,14,'#271b32');
      for(let m=0;m<4;m++){
        const z=y+30+m*31;
        line([a,z,a+rand()*w*.29,z],'#8a545e',2);
      }
    }
  }
  c.save();c.globalCompositeOperation='source-atop';
  rect(0,0,width,height,shade);
  stipple(0,121,width,height-121,29424,'#ffb86880',1.67,-.42);
  c.restore();
}

export const terraces=crop(c=>{
  for(let j=0;j<4;j++){
    c.save();c.translate(0,j*height);
    kit(c).mask([0,1,width,1,width,height-1,0,height-1],()=>{
      paintStreet(c,hills[j],['#cd5366a1','#6329428c','#291c4692','#201730b5'][j]);
    });
    c.restore();
  }
},[0,0,width,height*4],.92);

function lights(c:Brush,s:number,row:Terrace[]) {
  const {rect,line,oval,fill}=kit(c);
  for(const d of row) {
    if(s<d.start)continue;
    const {x,y,w,h}=d;
    for(let j=0;j<6;j++) {
      if(!d.lanterns[j])continue;
      const n=j%3,floor=Math.floor(j/3);
      const k=ease(d.start+.059*j,d.start+.059*j+.16,s);
      if(k<=.001)continue;
      const a=x+w*(n===2?.793:.71*(.15+.43*n));
      const v=y-h+h*.5*(floor+.19)-(n===2?4:0);
      const g=w*(n===2?.13:.19),z=h*.285;
      c.save();c.globalAlpha*=k;
      rect(a,v,g,z,n===2?'#ef8645':j%2?'#ffcd62':'#ffe491');
      const shadow=Math.sin(s*2.12+j+x);
      if(j===d.variant%5&&g>22) {
        const u=a+g*(.42+shadow*.15);
        oval(u,v+z*.49,g*.124,z*.12,'#67313a');
        fill([u-g*.29,v+z,u-g*.188,v+z*.66,u,v+z*.57,u+g*.18,v+z*.64,u+g*.41,v+z],'#67313a');
      }
      line([a+g*.48,v,a+g*.48,v+z],'#793337',1.28);
      line([a,v+z*.42,a+g,v+z*.42],'#8d4637',1.42);
      if(j%3===0)glow(c,a+g*.5,v+z*.39,h*.39,'#ff9c35',.67);
      c.restore();
    }
  }
}
function lines(b:Kit,x:number,y:number,t:number) {
  const {line,oval,rect}=b;
  line([x,y,x+11,1031],dusk,21);
  line([x+8,y,x+18,1031],'#c95b3e',3.33);
  for(let j=0;j<3;j++) {
    const v=y+44+j*82;
    line([x-118,v,x+119,v-12],dusk,15.73);
    line([x-117,v-7,x+119,v-19],rim,2.32);
    line([x-86,v+4,x,v+64,x+82,v-7],dusk,6.72);
    for(let k=0;k<4;k++){
      const u=x-93+k*61,dy=v-k*3-31;
      for(let m=0;m<3;m++)rect(u-6,dy+m*7.5,15,6,'#7c5660',dusk,2.53);
      const curve=new Path2D();
      curve.moveTo(u,dy);curve.quadraticCurveTo(u-731,dy+154+33*k+3*Math.sin(t+j),u-1691,dy-268);
      curve.moveTo(u,dy);curve.quadraticCurveTo(u+873,dy+331-24*k+3*Math.sin(t+j),u+2290,dy-381);
      line(curve,dusk,k%2?2.36:3.13);
    }
  }
  oval(x+7,y,14,7,'#674553',dusk,1.9);
  rect(x-49,y+306,88,121,'#382538',dusk,5.32);
  for(let j=0;j<9;j++)line([x-45,y+318+11*j,x+31,y+317+11*j],'#9b6559',2.31);
  line([x-65,y+311,x+53,y+308],dusk,11.71);
  line([x-54,y+306,x+54,y+304],rim,2.39);
}
export function overTown(c:Brush,f:ReelFrame,s:number,layer:number) {
  const u=travel(s,-1,4.41,.28),t=f.seconds;
  const {path,sun}=coast(c,f,632-117*u,-134+171*u,2441);
  const sheet=f.layers[layer];
  birds(c,t,432+166*s,383-79*u,.89,11,1,'dusk');
  river(c,t,1631,413,1956,152,430,-1,.64,11226);
  flock(c,f.time,1250,471,1,'behind');
  for(let j=0;j<4;j++) {
    const z=.72+.17*j;
    const left=-62-(1-u)*(94+j*j*101);
    const first=412+j*21-81*u;
    const x=left,y=first-height*.23;
    c.save();c.translate(x,y);c.scale(z,z);
    c.drawImage(sheet,0,j*sheet.height*.25,sheet.width,sheet.height*.25,0,0,width,height);
    lights(c,s,hills[j]);
    c.restore();
  }
  f.blit(layer+1,-883+651*u,746-21*u,2675,415);
  const camera=kit(c);
  lines(camera,-460+1771*u,93+77*u,t);
  glow(c,path,sun,314,'#fca035',.47);
  flock(c,f.time);
}
/** An uninterrupted row of glazed tiles across the foreground.
 * Individual ridges overlap from the eaves toward the chimney. */
export const tiles=crop(c=>{
  const b=kit(c,18396);
  const {rand,line,fill,rect,wash,mask,stipple}=b;
  for(let i=-1;i<6;i++){
    const u=i*406;
    const v=48+rand()*79;
    const e=v+112+38*rand();
    if(i%2)tree(b,u+168,e+27,149);
    rect(u+239,v-12,41,173,wash(u+239,v,u+287,v,'#ba6553','#602737','#221e36'),dusk,3.61);
    rect(u+229,v-18,68,14,'#3a2235',dusk,4.18);
    line([u+227,v-19,u+297,v-19],'#fcbb71',2.96);
    const roof=[u-16,e,u+128,v+27,u+385,v+62,u+585,e+136,u+69,e+58];
    fill([u-22,e,u+120,e-56,u+518,e+116,u+444,429,u-55,414],'#1a182c',dusk,3.18);
    fill(roof,wash(u,v,u+20,e+89,'#fe9b59','#903144','#653042','#251933'),dusk,4.18);
    mask(roof,()=>{
      for(let j=0;j<31;j++){
        const x=u+110+j*10,y=v+21+j*1.04;
        const dx=x-162+j*12.24;
        line([x,y,dx,e+126],j%3?'#30172b':'#50293a',6.82);
        line([x+4,y,dx+4,e+126],'#c45143',2.71);
      }
      for(let j=0;j<9;j++)line([u-39,v+11+21*j,u+585,v+79+j*22],dusk,2.46);
      stipple(u,v,583,285,3517,'#ffb35c66',2.51,.46);
    });
    line([u-14,e,u+128,v+27,u+385,v+62,u+585,e+136],dusk,9.61);
    line([u-16,e-3,u+128,v+22,u+385,v+57,u+585,e+130],rim,3.79);
    line([u+128,v+28,u+177,e+64],'#733040',8.91);
    line([u+130,v+28,u+179,e+64],'#ff8750',1.78);
    if(i%2===0)tree(b,u+8,e+172,163);
  }
},[0,0,width,371],.95);
