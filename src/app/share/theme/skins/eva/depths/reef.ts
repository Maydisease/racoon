import {crop} from '../../../scenery/paint';
import {Brush,Kit,ReelFrame,glow,kit,mix,tau} from '../tram/art';
import {crust} from './piers';
import {badge} from './station';

const ink='#10223a',lip='#e99368',rose='#d95450',spark='#ffdfaa';
const oxide='#872f39',moss='#194956';

function cap(b:Kit) {
  const {oval,line,fill,wash,rect}=b;
  const metal=wash(-107,0,91,11,'#172538','#4e2639','#91373c','#ca5141','#632432','#1f243a');
  for(const [y,r,depth] of [[36,86,13],[24,99,12],[10,105,10],[1,112,16],[-14,103,11]]) {
    const top=(i:number)=>y-Math.sin(i)*r*.196;
    const pts:number[]=[],el:number[]=[];
    for(let i=0;i<32;i++) {
      const a=i*Math.PI/31,x=-r*Math.cos(a),v=top(a);
      pts.push(x,v-depth);el.push(x,v-depth);
    }
    for(let i=31;i>=0;i--) {
      const a=i*Math.PI/31;
      pts.push(-r*Math.cos(a),top(a)+4);
    }
    fill(pts,metal,ink,3.77);
    line(el,lip,2.09);
    for(let j=0;j<14;j++){
      const a=(.5+j)/14*Math.PI;
      const x=-r*Math.cos(a),v=top(a)-depth;
      line([x,v+1.7,x+.1,v+6],j%2?ink:'#5d3548',1.49);
      if(j%3===1)line([x-2.1,v+1.7,x-2,v+4.3],spark,1.33);
    }
  }
  fill('M-101-24C-96-67 83-82 102-25Q31-54-101-24Z',
    wash(-61,-58,91,-11,'#ed7052','#832b34','#481e37'),ink,3.48);
  line('M-98-31Q-63-67 35-57',spark,2.31);
  line('M-73-41Q-11-53 61-42','#ffa064',1.77);
  oval(1,-57,19,6.53,oxide,ink,2.37);
  rect(-13,-65,26,7,'#b14536',ink,2);
  oval(0,-66,16,4.12,rose,ink,1.91);
  line('M-15-66Q-9-72 8-68',spark,1.74);
  for(let j=0;j<7;j++){
    const x=24*j-69,y=-42+.0014*x*x;
    line([x,y,x-3,y-9],j%2?'#f8805f':'#6c2632',2.42);
  }
}

function mailSlot(b:Kit) {
  const {fill,rounded,oval,line,wash}=b;
  fill('M-59 57Q-12 39 55 49L59 106Q11 97-57 115Z',
    wash(-61,49,61,96,'#2b1e32','#c55548','#7f2e30','#2c1b32'),ink,3.17);
  fill('M-53 64Q-4 49 49 56L51 96Q12 91-51 106Z','#582130',ink,2.67);
  fill('M-46 71Q-7 61 45 64L45 85Q9 82-46 93Z','#090f21','#170d23',2.73);
  line('M-45 93Q-3 83 44 86M-56 61Q-11 44 45 50','#ffa373',2.03);
  line('M-47 71Q-13 61 43 63',ink,2.78);
  line('M-38 98Q8 87 35 92','#af4b3a',1.52);
  for(const x of [-51,51]) {
    oval(x,103-x*.12,3.34,3.25,ink);
    oval(x-1,102-x*.12,1.43,1.29,'#bda37f');
  }
  rounded(-48,139,82,54,4,'#792a33','#381d32',2.93);
  badge(b.ctx,-8,161,.72,-.054,0,true);
  rounded(-52,214,98,119,9,'#4e1f31',ink,3.47);
  rounded(-46,220,87,108,6,wash(-38,219,56,326,'#9e3b32','#702431','#402035'),ink,1.81);
  for(const x of [-36,27]){
    line([x,223,x,322],x===27?ink:lip,2.43);
    for(const y of [244,293]){
      rounded(x-4,y,11,14,2,'#5b3933',ink,2.24);
      line([x-3,y+1,x+4,y+1],'#aa8d68',1.7);
    }
  }
  oval(1,261,15,18,'#aa8050',ink,3.21);
  oval(1,259,9,11,'#584336',ink,1.81);
  fill('M0 254A4 4 0 1 1 3 261L4 269H-4Z',ink);
}

/** A flared cast-iron collection pillar, viewed from below. Enamel has
 * flaked on the windward side and salt collects along every rolled lip. */
export const pillar=crop(c=>{
  const b=kit(c,119257);
  const {rand,rect,fill,line,oval,wash}=b;
  const paint=wash(-86,73,86,83,'#231e32','#68233a','#b34037','#d44c39','#943135','#842739','#321d33');
  rect(-79,-8,158,424,paint,ink,4.18);
  for(let i=0;i<82;i++) {
    const x=rand()*152-76,v=rand()*348;
    line([x,v,x+rand()*2,v+7+rand()*53],i%4?'#421f304a':'#ed816446',.32+rand()*3.43);
  }
  for(const y of [21,117,354,398]){
    fill([-82,y,-7,y-4,81,y,81,y+22,-81,y+22],paint,ink,3.13);
    line([-79,y+3,-16,y-1,71,y+3],lip,2.23);
    line([-77,y+16,77,y+18],'#331e36',2.47);
    for(let j=-72;j<73;j+=16) {
      const v=y+7+.00071*j*j;
      oval(j,v,3.58,3.61,'#902e34',ink,1.49);
      line([j-1.47,v,j-.3,v-1.67,j+1.22,v-.99],spark,1.09);
    }
  }
  for(const x of [-69,63,69]){
    line([x,3,x,347],ink,4.83);
    line([x-1.3,3,x-1.3,347],'#d55944',1.81);
  }
  mailSlot(b);cap(b);
  const base=wash(-87,397,63,406,'#181a31','#452436','#7d3d43','#163249');
  fill('M-81 375Q-73 419-102 438L-104 469H104V436Q76 420 81 375Z',base,ink,3);
  rect(-87,374,174,13,paint,ink,3);
  rect(-108,444,217,26,base,ink,4.39);
  for(let j=0;j<396;j++) {
    const x=rand()*157-78,y=-33+rand()*478;
    if(y>48&&y<102&&Math.abs(x)<48||y>132&&y<186&&Math.abs(x)<36) continue;
    const d=rand()**2*13+.57;
    fill([x,y,x+d*.44,y-2,x+d,y+d*.41,x+d*.61,y+d*.74,x+d*.36,y+d*1.29,x,y+d*.67],
      j%5?'#391e35aa':'#288582b4');
    if(j%3===1)line([x,y+2,x+1.76,y+d*.79,x+d*.34,y+d*1.13],'#f1906999',1.16);
  }
  b.stipple(-76,-31,148,446,1822,'#90c2b3a5',2.78,1.2);
  for(const [x,y,s] of [[62,-41,.84],[72,97,.59],[-25,-51,.41],[-75,1,.31],[-66,204,.81],
    [52,327,1.14],[-47,363,.58],[81,435,1.23],[-50,447,.72]])crust(b,x,y,s,y<40);
  line('M-99-18Q-66-29-31-32M-76 48L-76 91M-76 164L-76 188','#fee7aa',1.86);
  c.save();c.globalCompositeOperation='source-atop';
  rect(-139,-122,301,663,wash(-105,-31,-17,450,'#2cbbc414','#033b6a39','#052a4383'));
  c.restore();
},[-128,-97,256,591],1.82);

export function box(c:Brush,f:ReelFrame,layer:number,x:number,y:number,z:number,tilt:number,heat=0) {
  c.save();c.translate(x,y);c.rotate(tilt);c.scale(z,z);
  f.blit(layer);
  if(heat>.001) {
    glow(c,-1,76,116,'#ffaf56',heat*.78);
    const {fill,line}=kit(c);
    c.globalAlpha*=heat;
    fill('M-45 72Q-4 61 44 65L44 84Q11 81-45 93Z','#ff8731');
    line('M-45 91Q-1 83 43 84M-43 72L-6 66 39 67','#fff7a8',2.41);
  }
  c.restore();
}

function antler(b:Kit,x:number,y:number,s:number,hue:number) {
  const {ctx,rand,line,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  const [body,bright]=hue===0?['#ba495e','#ffb7ac']:hue===1?['#b34330','#ff8855']:['#346994','#95edcf'];
  function arm(len:number,w:number,rank:number) {
    const dx=len*(rand()-.53)*.64;
    const l=len*(.68+rand()*.46);
    line([0,0,dx*.1,-l*.37,dx,-l],'#342240',w+2.14);
    line([0,0,dx*.1,-l*.37,dx,-l],body,w);
    line([1-w*.3,-1,dx*.1-w*.31,-l*.37,dx-w*.16,-l],bright,w*.31);
    if(rank===0) {
      oval(dx,-l,w*.61,w*.71,bright);
    } else {
      for(let j=0;j<2;j++) {
        ctx.save();ctx.translate(dx,-l+.14*l*j);ctx.rotate((j===0?-.54:.49)+.68*(rand()-.5));
        arm(len*(.63+.23*rand()),w*.72,rank-1);
        ctx.restore();
      }
    }
  }
  arm(31,11,4);
  ctx.restore();
}

function pod(b:Kit,x:number,y:number,z:number) {
  const {ctx,fill,oval,line,wash,rand}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(z,z);
  for(let i=0;i<12;i++) {
    ctx.save();ctx.translate(rand()*53-24,rand()*23-11);ctx.rotate(rand()*1.48-.77);
    const h=rand()*46+20,r=rand()*8+5;
    fill([-4,7,-r,-h,r,-h,7,7],wash(-r,-h,r,-h,'#6c4434','#ebae46','#8b452e'),ink,1.86);
    oval(0,-h,r,r*.73,'#a95930','#fbe084',2.04);
    oval(-1,-h+1,r*.71,r*.44,'#582f3e');
    line([r*.53,-h*.77,3,-h*.33],'#ffd878',1.1);
    ctx.restore();
  }
  ctx.restore();
}

function meadow(b:Kit,x:number,y:number,s:number) {
  const {ctx,fill,line,rand}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(let i=0;i<67;i++){
    const u=rand()*177-89;
    const h=rand()*97+32;
    const d=rand()*91-35;
    const w=rand()*24+8;
    const k=rand()>.43;
    fill([u,19,u-w,-h*.34,u+d*.29-w*.48,-h*.73,u+d,-h,u+d*.3,-h*.61,u+w*.31,-h*.49,u+w,32],
      k?'#176778':moss,ink,1.08);
    line([u,1,u-w*.46,-h*.32,u+d*.27,-h*.62,u+d,-h],k?'#8cad56':'#309688',1.26);
  }
  ctx.restore();
}

export const reef=crop(c=>{
  const b=kit(c,86639);
  const {rand,fill,oval,line}=b;
  const floor=(x:number)=>1047-211*Math.exp(-((x-708)**2)/11172)
    -115*Math.cos(.0059*x)-53*Math.cos(.0151*x)-.13*(x-794);
  for(let j=0;j<151;j++){
    const x=rand()*2041-156,y=floor(x)+19+rand()*53,s=.44+rand()*.77;
    if(j%3===0)meadow(b,x,y,s*.73);
    else antler(b,x,y,s*.77,j%5===1?1:2);
  }
  fill([-171,1481,-171,1191,136,1004,536,906,728,931,1084,937,1414,914,1935,711,1950,1491],
    b.wash(221,1276,1574,841,'#05263d','#18314b','#103855','#105567'));
  for(let j=0;j<433;j++) {
    const x=rand()*2022-138,y=floor(x)+rand()*361;
    const r=rand()**2*84+9;
    const a:number[]=[];
    for(let i=0;i<9;i++) {
      const q=i*tau/9;
      const d=(.76+rand()*.37)*r;
      a.push(x+d*Math.cos(q),y+.87*d*Math.sin(q));
    }
    fill(a,b.wash(x,y-r,x+r*.4,y+r,'#417480',moss,ink),ink,2.8);
    line(a.slice(10,16),'#59ada8',1.49);
    for(let i=0;i<21;i++){
      oval(x+(rand()-.36)*r,y+(rand()-.61)*r*.72,rand()*3+1,rand()*5+1,i%3?'#4a7083b1':'#29506193');
    }
  }
  for(let j=0;j<224;j++){
    const x=rand()*1941-118,y=floor(x)+77+rand()*217,s=.46+rand()*1.13;
    if(j%5===0)pod(b,x,y,s);
    else if(j%5===1)crust(b,x,y,s,j%3===0);
    else if(j%5===2)meadow(b,x,y,s);
    else antler(b,x,y,s,j%4===0?1:0);
  }
  for(const [x,y,s] of [[1288,1007,1.51],[1412,964,1.27],[1141,1028,1.09],[1597,989,1.09],[786,974,.87],[548,997,.71],[75,994,.88]]) {
    for(let j=0;j<11;j++) {
      const u=x+(rand()-.48)*177*s,v=y+rand()*67-27;
      antler(b,u,v,s*(.63+rand()*.68),j%3?0:1);
      crust(b,u,v-13*rand(),.81*s,j%2===1);
    }
  }
  b.stipple(-89,934,1928,293,3924,'#b6e7ddc7',2.83,-.63);
},[-126,541,1979,802],1.15);

export function fronds(c:Brush,t:number,x:number,y:number,s:number) {
  const {line,fill,rand}=kit(c,92821);
  c.save();c.translate(x,y);c.scale(s,s);
  for(let j=0;j<24;j++) {
    const d=19+53*rand();
    const u=rand()*182-113;
    const w=rand()*18+6;
    const h=rand()*146+61;
    const k=t*1.62+j*.25;
    const v=33*Math.sin(k-1.1);
    const a=u+41*Math.sin(k-2)+d;
    const p=new Path2D();
    p.moveTo(u,0);
    p.bezierCurveTo(u+v-w,-h*.46,a-w,-h*.58,a,-h);
    p.quadraticCurveTo(u+v+w*1.41,-h*.47,u+w,6);
    fill(p,j%3?'#195669':'#087275',ink,1.76);
    const vein=new Path2D();
    vein.moveTo(u+3,-3);vein.quadraticCurveTo(u+v,-h*.41,a,-h);
    line(vein,j%4?'#60bfb0':'#a6cb76',1.58);
  }
  c.restore();
}

