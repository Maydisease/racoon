import {crop,Brush} from '../../../scenery/paint';
import {kit,glow,Kit,mix,tau} from '../tram/art';

const ink='#19121e';
const seat='#122933';

type Edge=number[];

/** Lacquered timber. Broken flecks of gold follow the direction of the grain.
 * The cut face is made of a dark groove, a recessed shoulder and an arris. */
export function plank(b: Kit,a: number,y: number,x2: number,y2: number,thick: number,profile=1) {
  const {ctx,rect,line,fill,rand,wash,stipple}=b;
  ctx.save();
  const w=Math.hypot(x2-a,y2-y);
  ctx.translate(a,y);ctx.rotate(Math.atan2(y2-y,x2-a));
  const h=thick*.5;
  rect(-1,-h,w+2,thick,wash(0,-h,0,h,'#3e2320','#ac6b37','#955338','#5b3022','#a05b30','#371d20'),ink,2.7);
  for(let i=0;i<thick*.73;i++) {
    const u=rand()*w,v=rand()*thick-h;
    const len=Math.min(w-u,rand()*w*.39),r=rand()*1.81;
    if(rand()<.42) {
      fill([u,v,u+len*.47,v-1.1,u+len,v+.57,u+len*.31,v+r],i%2?'#431c2571':'#f2a95754');
    } else {
      const linework=new Path2D();
      linework.moveTo(u,v);
      linework.bezierCurveTo(u+len*.35,v-r*1.8,u+len*.62,v+r,u+len,v-r*.9);
      line(linework,i%2?'#210f1a80':'#ffbf694b',rand()*1.44+.53);
    }
  }
  stipple(0,-h,w,thick,Math.min(w*thick*.035,4700),'#1e151ab3',1.96,-.06);
  stipple(0,-h,w,thick,Math.min(w*thick*.027,3100),'#ffdf896e',1.79,.05);
  const v=profile;
  for(const [d,tone,size] of [[-h+1,'#f6cc77',1.7],[-h+4*v,'#3a1c1c',2.7],[-h+8*v,'#fba54a',1.3],
    [h-8*v,'#412124',3.35],[h-5*v,'#ec9848',1.77],[h-2,'#352022',3.3]] as const) {
    line([0,d,w,d],tone,size*v);
  }
  if(thick>37) for(let i=11;i<w-10;i+=87+77*rand()){
    stud(b,i,0,2.59*v);
    line([i+2,-1,i+12,-1],'#ffdc8065',.92);
  }
  ctx.restore();
}

function stud(b:Kit,x:number,y:number,r:number) {
  b.oval(x+1.67,y+1.23,r*1.12,r*1.24,'#30151799');
  b.oval(x,y,r,r,b.wash(x,y-r,x,y+r,'#302123','#db9347','#4b2828'),ink,.89);
  b.oval(x-r*.27,y-r*.31,r*.44,r*.28,'#ffdf80');
  b.line([x-r*.55,y+r*.39,x+r*.51,y-r*.27],ink,.54);
}

function lamp(b:Kit,x:number,y:number,s:number) {
  const {ctx,fill,line,rect,wash,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  rect(-17,-63,35,59,'#36221e',ink,3);
  rect(-10,-60,7,51,'#a45f2e');
  oval(0,8,66,22,'#5d301e',ink,3.75);
  fill('M-64 8Q-67 69 0 72C55 72 64 43 64 8Z',wash(0,12,0,71,'#d87c25','#ffcf58','#fff9b0','#ffe689'),ink,2.75);
  oval(0,10,68,16,wash(-56,14,64,18,'#563122','#e39e4d','#77371c','#cc7a2c','#432520'),ink,3);
  line('M-63 14Q3 37 63 14M-61 7Q13-13 52 6','#ffce73',1.68);
  for(const d of [-1,1]) {
    line([d*47,13,d*43,41,d*28,64],'#6c3d22',3.6);
    line([d*46,13,d*42,41,d*27,64],'#e28939',1.4);
  }
  line('M-52 46Q2 69 52 46','#af591f',2.43);
  oval(0,69,11,4,'#d68128',ink,2);
  glow(ctx,0,39,137,'#ffb82d',.52);
  glow(ctx,-9,50,74,'#fff6ae',.72);
  ctx.restore();
}

function seatBack(b:Kit,x:number,y:number,scale:number) {
  const {ctx,line,fill,wash,rounded,stipple,mask}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  const frame='M-288 256L-301 4Q-299-28-260-31L164-19Q201-18 208 16L231 283Z';
  fill(frame,wash(-145,-33,-146,269,'#37585b','#203f46',seat,'#0c1725'),ink,5);
  mask(frame,()=>{
    for(let i=0;i<32;i++) {
      const u=-301+i*17;
      line([u,3,u+15,264],'#3e666075',.95);
      line([u+4,3,u+19,264],'#08121e99',1.23);
    }
    stipple(-302,0,532,222,7199,'#8a93875f',2.31,.47);
    stipple(-302,0,532,205,8833,'#040e188f',2.17,-.5);
  });
  line('M-298 4Q-293-24-263-25L171-12Q201-6 203 16L226 270','#d9aa60',4);
  line('M-289 22Q-287-14-260-12L164-2Q191 1 193 21L218 250','#101420',9.7);
  line('M-287 19Q-282-12-253-11L164-1Q190 1 193 21L213 244','#b98a4f',6);
  line('M-272-5L-254-11 83-3M175 2Q191 4 192 21','#ffe295',1.7);
  rounded(46,2,49,30,5,'#9c6439',ink,2);
  rounded(57,6,27,18,3,'#1e2424','#f3c376',1);
  stud(b,51,15,2.53);stud(b,90,15,2.51);
  ctx.restore();
}

function commuter(b:Kit,x:number,y:number,s:number,hat:boolean) {
  const {ctx,fill,line,wash}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  fill('M-103 111Q-87 48-55 38L-35 29-29-27 33-41 35 26Q98 42 107 109Z','#ac6047',ink,3);
  fill('M-136 112Q-113 58-93 49L-44 25 11 38 48 21Q104 46 131 126Z',
    wash(-107,44,104,65,'#614e44','#b29770','#d7b585','#74645a'),ink,3);
  line('M-72 50L-40 36 11 45 55 33M-73 58L-34 51M70 44L113 80M-89 78L-72 63','#543339',2.65);
  fill('M-53-34L-57-64Q-47-121 21-101Q61-88 51-45L45-11Q26-8 25 18L16 3 5 14-11 1-13 10-24-8-35 5-39-12-48-6Z','#151723',ink,2);
  fill('M-51-31Q-69-43-65-28Q-63-6-47-5L-42-15Z','#ac654e',ink,2.14);
  if(hat) {
    fill('M-77-46Q-70-127-8-125Q36-132 49-86L85-54Q88-44 60-48L43-56-8-60-63-33Z',
      wash(-33,-122,17,-37,'#806754','#473632','#685142'),ink,3);
    line('M-73-45Q-25-79 53-61M-31-118Q-7-124 1-114M-49-73Q-4-82 8-82','#b89268',1.9);
    line('M3-119Q25-94 18-72M16-91Q9-104 4-105','#231822',2.33);
    stud(b,1,-124,4);
  }
  ctx.restore();
}

/** Perspective converges onto the vestibule, not the centre of the screen. */
function interior(c:Brush) {
  const b=kit(c,87901);
  const {fill,rect,wash,line,rounded,rand}=b;
  rect(-102,-144,1934,1251,'#21191e');
  const van:Point2=[-75,435];
  const lead=(end:Point2,color:string,w:number)=>line([...van,...end],color,w);
  for(let i=0;i<19;i++) {
    const y=-360+i*79;
    lead([1045,y],i%2?'#352223':'#4b3023',66);
    lead([1045,y-34],'#140f1b',6);
    lead([1045,y-28],'#a66d42',3);
  }
  // The arched saloon ceiling contracts down the length of the car.
  for(let i=0;i<12;i++) {
    const f=(i+1)**2*.0036,y=455-1290*f;
    const v=241*f;
    const arch=new Path2D();
    arch.moveTo(-98,y+v);
    arch.quadraticCurveTo(302*f,y-333*f,991*f+34,y+v);
    line(arch,ink,8+27*f);line(arch,'#613b26',6+23*f);line(arch,'#d89941',.87+4*f);
  }
  for(const [x,y,s] of [[30,391,.16],[50,364,.22],[78,314,.34],[103,244,.53],[149,99,.94]]) {
    lamp(b,x,y,s);
  }
  // A row of progressively larger windows, all looking out over the same sea.
  c.save();c.globalCompositeOperation='destination-out';
  for(const [x1,x2] of [[103,144],[157,211],[233,328],[355,503],[541,747],[803,1922]]) {
    fill([x1,417-x1*.403,x2+2,417-(x2+2)*.403,x2+2,475+(x2+2)*.325,x1,475+x1*.325],'#ffffff');
  }
  c.restore();
  for(const [a,r] of [[91,9],[149,13],[220,23],[341,28],[517,41],[775,68],[1745,88]]) {
    const y=417-a*.403,z=475+a*.325;
    plank(b,a,y-r,a,z+r,r,.26+r*.012);
    line([a-r*.413,y,a-r*.413,z],'#f7d287',.03*r+1);
    line([a+r*.47,y+3,a+r*.47,z+2],'#150f1a',.09*r);
    if(r>19) {
      line([a+r*.27,y-5,a+r*.27,z+5],'#d38d45',1.75);
      for(let v=y+16;v<z;v+=147) stud(b,a+r*.31,v,1.8+r*.031);
    }
  }
  for(const [l,r,s] of [[95,341,.22],[333,521,.46],[513,781,.73],[770,1830,1.43]]) {
    plank(b,l,398-l*.411,r,398-r*.411,s*52,s);
    plank(b,l,493+l*.335,r,493+r*.335,s*65,s);
    plank(b,l,514+l*.35,r,514+r*.35,s*22,s*.71);
    if(s<1)continue;
    for(let y=0;y<5;y++) plank(b,l,558+l*.35+y*65,r,558+r*.35+y*65,67,.93);
  }
  for(const x of [613,1116,1578]) {
    const y=493+x*.332;
    c.save();c.translate(x,y);c.rotate(.31);
    rounded(-42,-16,85,32,6,wash(0,-15,0,20,'#f2c06f','#c48c40','#613723'),ink,2.48);
    rounded(-23,-10,46,20,4,'#151721',ink,2.32);
    line([-17,-5,12,-5],'#997644',3);
    stud(b,-32,0,4.1);stud(b,32,0,4.1);
    c.restore();
  }
  const a: Edge=[53,412,689,-156];
  line(a,ink,15);
  line(a,'#b97629',10.6);
  line([52,411,688,-156],'#f8ce79',3.2);
  line([104,428,904,-179],ink,9.52);
  line([104,425,904,-182],'#d48b34',3.92);
  for(let i=0;i<130;i++) {
    const x=100+rand()*664,y=402-.812*(x-66);
    line([x,y,x+rand()*10,y-rand()*11],'#e5944446',rand()*2+1);
  }
  commuter(b,98,437,.36,false);
  seatBack(b,70,499,.38);
  commuter(b,222,449,.68,true);
  seatBack(b,149,574,.74);
  commuter(b,372,539,.9,false);
  seatBack(b,120,706,1.24);
  for(let j=0;j<3;j++) seatBack(b,-271+j*537,842+j*156,1.59);
}
type Point2=[number,number];
export const car=crop(interior,[-102,-144,1929,1260],1.11);

export function straps(c:Brush,t:number,brake:number) {
  const b=kit(c);
  for(let n=0;n<10;n++) {
    const r=.109*1.347**n,x=51+309*r,y=413-(x-51)*.893;
    c.save();c.translate(x,y);
    c.scale(r,r);
    c.rotate(.051*Math.sin(t*4.26-.16*n)+.017*Math.sin(t*9.48+n*.3)+.32*brake);
    b.fill([-9,-8,8,-7,13,104,7,117,-7,112],b.wash(-9,0,11,0,'#382421','#bc8057','#794235','#d29552'),ink,2.55);
    b.line([-6,-5,-6,83],'#edaa60',1.24);
    b.oval(1,-3,13,15,'#583726',ink,3);
    stud(b,-1,-2,5.5);
    b.oval(4,103,10,11,'#b89456',ink,2.36);
    for(const [k,w] of [[ink,16],['#af6c3e',12],['#f6d18e',7]] as const) {
      c.beginPath();c.ellipse(2,144,33,43,.18,0,tau);c.strokeStyle=k;c.lineWidth=w;c.stroke();
    }
    b.line('M-27 138Q-19 109-6 109M14 181Q19 180 26 169','#fff2b4',3.23);
    c.restore();
  }
}

export function cabinLight(c:Brush,t:number,on:number) {
  for(const [x,y,s] of [[30,391,.16],[50,364,.22],[78,314,.34],[103,244,.53],[149,99,.94]]) {
    const blink=.96+.042*Math.sin(t*17.76+x);
    glow(c,x,y+39*s,245*s,'#ffc039',mix(.24,.55,on)*blink);
  }
}
