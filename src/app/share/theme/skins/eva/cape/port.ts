import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,reach,tau,unit} from '../tram/art';
import {badge} from '../depths/station';
import {paintFarRing,paintNearRing} from '../ring';
import {signal} from '../tram/cape';

const edge='#141221',violet='#473451',copper='#a34431',steel='#77616b';
const gold='#ffbb5c',ivory='#fff5c7';

export const afterRing=crop(c=>{
  paintFarRing(c);
  c.globalCompositeOperation='source-atop';
  kit(c).rect(989,-3,314,661,'#ee814a50');
},[992,0,288,640],1.61);
export const hull=crop(c=>{
  paintNearRing(c);
  c.globalCompositeOperation='source-atop';
  const {rect,wash}=kit(c);
  rect(1022,-2,571,777,wash(1126,171,1441,612,'#ff957425','#93486214','#32172c4c'));
},[1024,0,562,768],2.79);

function girder(b:Kit,x:number,y:number,w:number,h:number) {
  const {fill,line,rect,stipple}=b;
  rect(x,y,w,h,'#151325',edge,2);
  for(let i=0;i<7;i++){
    const u=x+i*w/7,d=w/7;
    fill([u,y,u+d,y+h,u+d-7,y+h,u-6,y],steel,edge,1.8);
    line([u,y+1,u+d,y+h-1],'#ff9e64',1.7);
    line([u,y+h-1,u+d,y+1],copper,2.31);
    line([u,y+h-1,u+d,y+1],'#c47d62',.84);
  }
  line([x,y+1,x+w,y+1],gold,2.33);
  line([x,y+h,x+w,y+h],violet,7.27);
  stipple(x,y,w,h,375,'#37182d53',2.18);
}

/** Scale change inside the broken ship. One unit on this plan is a tenth
 * of a unit on the outer deck. The port is at the same coordinates as the
 * pinhole the boy sent his first plane through in the opening. */
function floodgate(c:Brush) {
  const b=kit(c,472815);
  const {fill,line,rect,wash,mask,stipple,oval,rand,rounded}=b;
  const frame=[-437,-144,-387,-204,361,-204,442,-157,442,147,383,197,-391,197,-437,147];
  fill(frame,wash(-30,-218,17,211,'#6b5068','#423349','#291c34','#151524','#493456'),edge,12);
  line('M-434-141L-386-201H348L439-155M-432 148L-389 189H371','#f6c391',6.3);
  line('M-419-134L-377-190H346M-405 153L-385 167H336','#f37f44',3.19);
  mask(frame,()=>{
    for(let j=0;j<4;j++){
      const d=-420+211*j;
      girder(b,d,-181,201,41);
      girder(b,d,137,201,37);
    }
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      fill([358,-205,386,-205,418,-157,413,142,374,192,359,192],
        wash(348,0,425,0,edge,'#796577','#584959','#bc6a49','#2c1e34'),edge,4.82);
      rect(372,-152,13,291,'#f8a55f',edge,2.6);
      rect(390,-167,17,282,'#1a1729',edge,2.79);
      for(let j=0;j<9;j++) {
        const y=-146+j*33;
        fill([369,y,422,y-9,422,y+3,369,y+11],j%2?steel:violet,edge,2.21);
        line([369,y,422,y-9],'#ffe5a2',1.72);
        oval(398,y+2,4.2,4.1,'#d9906a',edge,1.82);
        line([397,y,401,y+2],edge,1.2);
      }
      for(let j=0;j<27;j++){
        const u=18+j*12.2;
        line([u,-202,u+8,-193],j%2?'#e4ad50':'#332837',6.7);
      }
      c.restore();
    }
    for(let i=0;i<420;i++) {
      const x=rand()*868-434,y=rand()*418-209;
      const v=12+rand()*36;
      line([x,y,x+v,y+rand()*7-3],i%2?'#eeb47955':'#130e20a2',.82+rand()*2.68);
    }
    stipple(-448,-220,896,425,16172,'#241329c6',2.64,-.38);
    stipple(-448,-220,896,425,11839,'#ffcc9c77',1.83,.51);
  });
  const mouth=[-366,-123,-349,-141,339,-141,367,-114,367,108,339,139,-351,139,-366,117];
  fill(mouth,wash(0,-149,0,147,edge,'#291937','#82342d','#342035',edge),edge,9.33);
  line('M-361 111L-348 132H338L364 109M-354-133H339L362-113','#d68858',3.91);
  mask(mouth,()=>{
    for(let i=0;i<9;i++){
      const x=-365+i*84;
      rect(x,-108,76,206,'#161527',edge,3.1);
      for(let j=0;j<4;j++){
        const y=-97+49*j;
        rect(x+5,y,63,41,wash(x,y,x+51,y+44,'#24192d','#463148','#a84831'),edge,2.31);
        line([x+7,y+4,x+61,y+4],'#bc755e',2.61);
        for(let k=0;k<3;k++)rect(x+13+16*k,y+12,11,7,'#ed713f');
      }
      line([x-2,-102,x-2,89],'#de763e',2.46);
      line([x+1,-91,x+67,62],violet,7.21);
    }
    for(let i=0;i<13;i++){
      const x=-329+i*52;
      const h=88+Math.sin(i*17.13)*12;
      rounded(x,-114,21,h,5,'#2b1e2b',edge,3.01);
      rect(x+4,-113,6,h-.21,'#ffaf58');
      rounded(x-1,-119+h,23,8,1.6,'#934a41',edge,1.45);
    }
    girder(b,-364,-139,721,33);
    badge(c,0,-58,.77,0,.36,true);
    fill([-377,103,-276,56,273,56,371,106,375,147,-372,144],
      wash(0,63,0,146,'#c33414','#803131','#261b31','#151325'));
    for(let i=-5;i<=5;i++){
      const x=i*60;
      line([x*.82,57,x*1.42,131],'#ed915b',2.47);
      line([x*.82+4,58,x*1.42+8,133],edge,2.46);
    }
    girder(b,-367,97,723,28);
  });
  for(let i=0;i<20;i++){
    const x=-348+i*36.41;
    for(const y of [-199,180])oval(x,y,3,3.3,'#df9659',edge,1.39);
  }
  // Raised warning panels and a long gallery above the moving door.
  for(const d of [-1,1]){
    c.save();c.scale(d,1);
    fill([127,-196,136,-232,305,-232,318,-196],violet,edge,4.68);
    for(let i=0;i<8;i++){
      const u=152+18*i;
      rect(u,-223,12,18,i%2?'#e46a27':'#ffaf6b',edge,1.4);
      line([u,-222,u+9,-222],ivory,1.78);
    }
    line('M121-196L133-234H303','#ffc176',3.76);
    c.restore();
  }
}
export const portCel=crop(floodgate,[-471,-252,942,489],1.36);

function sailor(b:Kit,t:number,x:number,y:number,h:number,d:number,wave:number,blue:boolean) {
  const {ctx,fill,oval,line}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(d*h/48,h/48);
  const step=Math.sin(t*7.77+x*.043);
  line([-4,-18,-8,-2,-5,-1],edge,6.12);line([2,-19,5+step*1.5,-1,9,-1],edge,6.12);
  line([-5,-27,-11,-17,1,-15],edge,4.15);
  fill('M-6-17L-9-25-6-34 2-38 8-31 4-18Z',blue?'#28618b':'#422238',edge,2.73);
  line([-6,-33,-7,-24,-5,-22],blue?'#fba867':'#eda555',1.71);
  oval(0,-40,5.1,6.4,blue?'#c47951':edge,edge,2.3);
  fill([-7,-39,-6,-47,3,-49,8,-44,1,-44,0,-39,-1,-33,-6,-34],edge);
  const a=-.82+.41*Math.sin(4.84*t+x),z=wave*1.62;
  const ex=6+10*Math.cos(a*.41),ey=-29+8*Math.cos(z*1.37);
  const ux=ex+12*Math.sin(a)*wave,uy=ey+11*Math.cos(z*1.74);
  line([4,-31,ex,ey,ux,uy],edge,4.75);
  if(blue)line([5,-32,ex,ey],'#477fac',3.21);
  ctx.restore();
}

function leaf(c:Brush,d:number,apart:number) {
  const {fill,line,rect,wash,oval}=kit(c);
  c.save();c.scale(1,d);c.translate(0,apart);
  fill([-363,0,363,0,363,137,338,147,-339,147,-363,133],
    wash(0,0,0,148,'#65495f','#392f49','#221b32','#685561'),edge,5.92);
  for(let i=0;i<9;i++){
    const x=-353+i*79;
    fill([x,137,x,37,x+13,16,x+71,16,x+71,141],'#39283c',edge,4.1);
    fill([x+4,73,x+16,48,x+16,19,x+45,19,x+17,51,x+17,122,x+4,138],'#583a4c');
    line([x+5,112,x+5,39,x+18,19,x+66,19],'#b78e74',2.64);
    line([x+14,74,x+40,33,x+57,33],'#f47532',3.76);
    line([x+42,127,x+42,71,x+65,51],'#151426',6.43);
    for(const u of [10,66])oval(x+u,25,2.17,2.44,gold);
    for(let j=0;j<3;j++) rect(x+22+j*13,4,8,6,ivory);
  }
  line([-346,0,352,0],copper,8.7);
  line([-346,0,352,0],gold,3.77);
  c.restore();
}

/** The upper and lower leaves part before the arriving letters. Then
 * two flashes from the gallery are answered by the lantern at the cape. */
export function port(c:Brush,f:ReelFrame,s:number,layer:number) {
  const power=ease(16.2,18.31,s),open=ease(17.02,19.72,s);
  const intake=reach(s,20.16,20.43,20.57,21.09);
  const response=ease(21.43,23.56,s);
  const call=signal(f.seconds);
  const b=kit(c,52646);
  const {line,fill,rect,oval,wash,rand}=b;
  c.save();c.translate(1250,471);
  c.transform(.1,-.0305,-.013,.1,0,0);
  f.blit(layer);
  b.mask([-362,-126,356,-128,359,122,-362,122],()=>{
    const light=.28+.29*call+.19*intake+.23*response;
    const main=wash(0,-126,0,122,'#68303f','#dc4924','#ffdb78','#ff9639','#501a2b');
    c.save();c.globalAlpha*=light*power;
    rect(-358,-116,715,231,main);
    c.restore();
    for(let j=0;j<13;j++){
      const x=-323+j*52;
      const v=fract(s*.86-.11*j);
      const h=33+Math.sin(j*2.13)*9;
      rect(x,-121+71*v,8,h,'#ffb642b6');
      line([x,-120,x,-101+v*76],ivory,1.86);
    }
    for(let j=0;j<48;j++){
      const angle=s*1.69+rand()*7;
      const pitch=-136+rand()*233;
      const x=-356+711*fract(rand()+s*.09);
      const y=pitch+17*Math.sin(angle);
      line([x,y,x+4+6*Math.sin(angle),y-2],j%3?gold:ivory,.66+rand()*1.36);
    }
    // One sailor in blue. He stays on the same balcony, watching this
    // particular plane. The others turn in small, staggered groups.
    for(let i=0;i<21;i++){
      const h=24+rand()*16;
      const center=i===9;
      const x=center?-49:-331+i*33+rand()*12-9+6*Math.sin(s*.92+i*1.3);
      const k=ease(20.49+rand()*2.5,23.7+rand(),s);
      sailor(b,s+i*1.93,x,84,center?52:h,i%3?-1:1,k,center);
    }
    for(let i=-8;i<=8;i++) {
      const u=42*i;
      line([u,73,u,96],edge,3.07);
      line([u+1,76,u+1,90],'#eda462',1.32);
    }
    line([-371,72,368,72],edge,4.2);
    line([-362,72,358,72],gold,1.29);
    leaf(c,1,3.1+119*open);leaf(c,-1,3.1+119*open);
  });
  for(const side of [-1,1])for(let i=0;i<4;i++){
    const x=side*385,y=-124+i*76;
    const k=ease(16.51+.29*i,16.97+.29*i,s);
    oval(x,y,10,9,k>.74?gold:copper,edge,2.47);
    glow(c,x,y,41,'#ffa63c',k*(.43+.38*call));
    if(k>.8)oval(x,y,4,4,ivory);
  }
  const hot=.21*power+.37*intake+.2*response+.12*call;
  glow(c,-39,36,348,'#ff9c2f',hot);
  glow(c,-34,38,272,'#fff5b1',hot*.57,.21);
  const flare=reach(s,22.38,23.07,23.23,23.69);
  if(flare>.001) {
    c.save();c.globalAlpha*=flare;
    for(let j=0;j<21;j++){
      const u=rand()-.45;
      const x=-2477+1714*rand();
      const h=63*rand();
      fill([-102,20,x,2713*u,x+h,2713*u+h*1.89],
        wash(-114,21,x,2713*u,'#fff2a8dc','#ffb05561','#ef623600'));
    }
    glow(c,0,0,855,'#ffbd51',.88);
    glow(c,0,0,463,'#fff8d9',.94);
    c.restore();
  }
  c.restore();
}
