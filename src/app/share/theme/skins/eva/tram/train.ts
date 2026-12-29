import {Brush, Kit, ReelFrame, dark, glow, kit,  tau, unit} from './art';
import {crop} from '../../../scenery/paint';
import {perspective} from './projection';

const border='#231b2b', brass='#f3bb65', enamel='#ffe2ad';
const iron='#373043', deep='#291c28', seal='#631d21';
const width=1040;
const sheetW=1380, sheetH=618;
const slide=[85,835];

function rivets(b: Kit, x:number,y:number,dx:number,dy:number,n:number,r=1.4) {
  const {oval}=b;
  for(let j=0;j<n;j++) {
    oval(x+j*dx,y+j*dy,r*1.09,r*1.26,'#411f27c2');
    oval(x+j*dx-.42*r,y+j*dy-.42*r,r*.77,r*.74,'#ffdf9ba3');
  }
}

function postmark(b: Kit,x:number,y:number,scale:number) {
  const {ctx,fill,line,oval} = b;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  for(const d of [-1,1]){
    ctx.save();ctx.scale(d,1);
    fill([29,-12,62,-20,57,-11,33,-6,33,-2,54,-6,49,1,33,3,33,7,46,6,41,12,29,13], '#fff1c6',seal,.68);
    ctx.restore();
  }
  fill('M-29-18H29V18H-29Z','#ffe5b4',seal,1.2);
  line('M-28-17L-3 2Q0 4 4 2L28-17M-28 17L-9-2M27 17L9-2','#c1442a',2.68);
  line('M-27-16L-3 1M-24 17H26V-13','#fff9cd',1.08);
  oval(0,1,4.8,5,'#b02e1b',seal,.95);
  line('M-3 0Q-2-4 2-2','#ffb76f',1.36);
  ctx.restore();
}

// The far wall, opposite windows and hand straps are visible behind the
// glazing. Each pane has its own reflected sky and reflected red water.
function pane(b: Kit,x:number,y:number,w:number,h:number,kind:'side'|'cab'|'door',index:number) {
  const {ctx,fill,line,rect,rounded,wash,oval,rand,stipple,mask}=b;
  const inset=kind==='side'?5:4;
  ctx.save();ctx.translate(x,y);
  rounded(-1,-1,w+2,h+3,7,'#fef1c4','#713f3b',1.5);
  rounded(1,1,w-2,h-2,6,'#9b5e3a',deep,1.64);
  rounded(inset-1,inset-1,w-2*inset+2,h-2*inset+2,4,'#221c2a','#f7ad5c',1.21);
  const area=[inset,inset,w-inset,inset,w-inset,h-inset,inset,h-inset];
  mask(area,()=>{
    rect(0,0,w,h,wash(5,0,0,h,'#242338','#1b222c','#774231','#263e49'));
    fill([0,0,w,0,w,22,0,12], '#35232a');
    for(let j=1;j<6;j++) {
      line([0,j*4,w,3+j*4],j%2?'#775342':'#a76c42',1.13);
    }
    // Golden ceiling lamps, leather loops, brass posts and small mail bags.
    if (kind!=='cab') {
      oval(w*.63,15,12,5,'#713f22');
      oval(w*.63,15,7.2,4.1,'#fff5b5','#f8be66',1.65);
      glow(ctx,w*.63,15,25,'#ffaf40',.38);
    }
    const xo=index%3*13-18;
    for(let j=-1;j<3;j++) {
      const u=xo+j*70;
      rounded(u,31,62,h-42,5,'#db9a51','#391f20',1.57);
      rounded(u+4,35,54,h-49,4,wash(0,33,0,h-21,'#375367','#94aca8','#ffd493','#cc7049'),deep,2);
      line([u+3,h*.58,u+57,h*.58],deep,2.46);
      line([u+4,h*.58-.8,u+55,h*.58-.8],brass,1.26);
      line([u,22,u,h-21],brass,1.8);
    }
    if (kind==='side' && index%3!==2) {
      rounded(-7,h-23,w+13,31,5,'#74503a',border,1.43);
      rounded(-7,h-19,w+12,24,4,'#25464c',deep,1.34);
      line([0,h-18,w,h-18],'#8bb4a1',1.44);
      for(let i=0;i<5;i++)line([11+i*17,h-17,9+i*17,h],'#132831',1.24);
    }
    if(kind==='side' && (index===1||index===2||index===5)) {
      for(let j=0;j<3;j++) {
        const u=-8+j*35, v=h-7-rand()*22;
        fill([u-4,v+13,u,v-12,u+11,v-19,u+8,v-27,u+23,v-30,u+18,v-20,u+33,v-7,u+36,v+16],
          wash(u,v,u+34,v,'#805034','#e2ab64','#ac7541'),deep,1.08);
        line([u+9,v-21,u+18,v-21,u+22,v-19,u+28,v-14],deep,2.3);
        rect(u+6,v-12,14,10,'#ddbe72',deep,.9);
        line([u+5,v-13,u+13,v-7,u+20,v-13],'#9f3f2e',1.5);
      }
    }
    line([0,16,w,16],border,4.81);
    line([0,15,w,15],brass,1.6);
    for (let i=0;i<2;i++) {
      const u=11+i*43+index%3*4;
      line([u,17,u-1,28],deep,4.73);
      line([u-1,17,u-2,27],brass,1.25);
      oval(u-1,34,5.76,7.82,'#211d2828','#231921',3.9);
      oval(u-1.5,33.5,5.7,7.74,'#211d2811','#eab97f',1.68);
    }
    const pole=kind==='cab'?w-15:w*.74;
    line([pole,0,pole,h],deep,4.3);
    line([pole-.85,0,pole-.85,h],'#efbb77',1.44);
    rect(0,0,w,h,wash(0,1,0,h,'#101526b8','#1c293898','#28314760','#c76a4d26'));
    const z=index%4*13;
    fill([w,6,w,z+38,4,z+57,4,z+28,w*.45,z+16], '#85b5be35');
    fill([w*.47,0,w*.83,0,w*.14,h,0,h,0,h*.73], '#a2c8ce39');
    fill([w*.85,0,w*.98,0,w*.24,h,w*.18,h], '#f7f4db37');
    stipple(2,3,w-4,h-7,132,'#f5d8982d',1.52,-.7);
    rect(inset,inset,w-2*inset,6,'#1913239c');
  });
  if(kind==='side') {
    rect(2,h*.69,w-4,4,'#8d512e',deep,1.07);
    line([3,h*.69,w-3,h*.69],'#ffd39a',1.85);
    rect(w*.45,h*.69-2,10,5,'#e1a970',deep,.8);
  }
  line([1,6,1,h-5,5,h-1,w-6,h-.9],'#fff6d2',1.57);
  line([w-2,5,w-2,h-4,w-6,h-1],'#80432e',1.37);
  ctx.restore();
}

function doorway(b:Kit,x:number) {
  const {ctx,fill,rect,line,rounded,wash,stipple}=b;
  ctx.save();ctx.translate(x,0);
  rounded(-5,-277,130,231,7,'#f5bf80',border,1.79);
  rounded(-1,-274,122,225,6,'#301d26','#965243',1.19);
  rect(2,-268,116,210,wash(0,-263,37,-72,'#21141d','#4a3026','#282634'));
  pane(b,34,-246,62,94,'door',1);
  fill([12,-110,101,-110,120,-68,0,-68],'#ad713d',border,1);
  for(let j=0;j<11;j++)line([9+j*9,-110,j*12,-68],deep,1.16);
  rect(0,-72,122,28,'#483742',deep,1.74);
  for(let i=0;i<3;i++){
    const y=-76+i*14;
    rect(-2-i*2,y,124+i*4,6,'#74584c',deep,1.47);
    line([-2-i*2,y,122+i*2,y],'#f1d2a0',1.81);
    stipple(-2-i*2,y,124+i*4,6,59,'#ffd48964',2.88);
  }
  for(const a of [7,112]) {
    line([a,-260,a,-78],border,6.3);
    line([a-1,-256,a-1,-78],brass,2.41);
    line([a-2,-241,a-2,-174],'#ffe3a5',1.05);
    for(const v of [-260,-215,-104,-76]) rect(a-4,v,7,4,'#bd874e',deep,.9);
  }
  ctx.restore();
}

function slider(b:Kit) {
  const {ctx,rect,rounded,line,stipple}=b;
  for(let j=0;j<2;j++){
    ctx.save();ctx.translate(60*j,0);
    rounded(.2,0,59.6,221,3,enamel,deep,2.2);
    rect(2,130,56,88,'#bc3022',seal,1.2);
    rect(2,136,56,3,'#f5b25a',seal,1.2);
    rounded(7,146,46,61,3,'#c84028','#772029',1.34);
    rounded(9,147,42,58,2,'#be3929','#f3723f',1.12);
    pane(b,5,9,50,112,'door',j);
    rect(2,3,56,3,'#804425a0');
    const x=j?5:46;
    rounded(x,114,9,26,2,'#745551',border,1.15);
    line([x+3,116,x+3,134],brass,2.15);
    line([2,217,58,217],'#feb373',1.48);
    stipple(3,135,54,81,414,'#5118285f',1.83,-.12);
    rivets(b,j?55:5,146,0,18,4,1.36);
    ctx.restore();
  }
}

function side(b:Kit,storm:boolean) {
  const {fill,rect,rounded,wash,line,stipple,rand,mask}=b;
  rect(20,-82,1000,45,'#271d2d',border,2.6);
  rounded(31,-63,325,30,12,'#473748',deep,2);
  rounded(628,-63,382,30,12,'#403547',deep,2);
  for(let j=0;j<23;j++) {
    const x=44+42*j;
    rect(x,-58,23+rand()*18,15+rand()*18,j%2?'#332431':'#1a1925',border,2.3);
    line([x,-56,x+33,-56,x+33,-42],'#766052',1.21);
  }
  for(const x of [355,460,589]) {
    rounded(x,-47,87,29,3,wash(0,-51,0,-19,'#141627','#705752','#272534'),border,2);
    for(let i=0;i<6;i++) rect(x+4+i*13,-42,4,20,'#302535');
  }
  line('M9-55L9-36 27-34 29-17 2-17M1028-55V-35H1014V-15H1039',border,6);
  line('M1-22H48M995-23H1039','#433443',12);
  line('M1-25H36M1008-25H1038','#936643',2.8);
  rounded(0,-293,width,243,15,wash(0,-282,0,-49,'#aa7057',enamel,'#ffedbf','#deaf86'),border,3.4);
  const skirt='M2-147H1038L1037-66Q1037-49 1021-49H19Q3-49 2-65Z';
  fill(skirt,wash(0,-147,0,-46,'#f55a32','#d73921','#b93023','#8b2029'),seal,2);
  mask(skirt,()=>{
    for(let i=0;i<19;i++) {
      const x=i*61-7;
      fill([x,-145,x+27,-147,x-14,-51,x-41,-48],i%2?'#ff7b3529':'#3d122325');
      for(let j=0;j<4;j++) {
        const y=-139+rand()*76;
        stipple(x+rand()*46,y,21,17,36,'#4114276e',2.4);
        stipple(x+rand()*46,y+5,27,10,41,'#ffd1904f',1.54);
      }
    }
    stipple(3,-145,1034,93,5130,'#64162a56',1.89,.3);
    stipple(3,-145,1034,93,4188,'#ffd08d45',1.39,-.3);
    line([6,-59,1034,-59],'#681822',3.15);
    line([10,-61,1032,-61],'#f76131',2.3);
    rivets(b,9,-67,11,0,94);
  });
  for(let i=0;i<7;i++){
    const x=208+i*104;
    line([x,-275,x,-55],'#481f2ab5',1.79);
    line([x+1.8,-267,x+1.8,-66],'#fff0b377',1.39);
    rivets(b,x+5,-130,0,11,6,1.49);
    if(i<6)pane(b,x+8,-265,88,111,'side',i);
  }
  pane(b,10,-264,65,110,'cab',1);
  pane(b,965,-264,65,110,'cab',3);
  line('M2-146H1037M1-136H1037',seal,2.28);
  line('M4-140H1036',brass,4.71);
  line('M4-141H1035','#ffffcd',1.6);
  line('M4-149H1035','#fff5bd',2.94);
  postmark(b,726,-99,1.41);
  for(const x of [12,973]) {
    rounded(x,-130,54,51,4,'#973025','#601825',1.9);
    for(let j=0;j<7;j++) {
      const y=-125+j*6;
      line([x+4,y,x+49,y],seal,2.64);
      line([x+4,y+1.4,x+49,y+1.4],'#ee6e39',1.33);
    }
  }
  for(const x of slide)doorway(b,x);
  // Metal fascia, rolled roof edge and longitudinal cooling ribs.
  fill('M-6-284Q-3-317 38-319L992-320Q1046-320 1045-284Z',
    wash(0,-324,0,-283,'#303649','#798292','#46506b','#222838'),border,3.24);
  fill('M0-297L12-308Q49-317 114-315L957-316Q1028-314 1036-299L1002-304H53Z','#adb6bda0');
  line('M-2-286H1043',deep,8.22);
  line('M-3-288H1043','#b48566',1.82);
  line('M-1-283H1041','#fcd397',2.11);
  rect(1,-281,1036,8,'#61302e9e');
  for(let i=0;i<14;i++){
    const x=46+72*i;
    line([x,-318,x-4,-310,x-6,-289],'#252639',2.98);
    line([x+1,-317,x-2,-309,x-4,-292],'#c8c6b7',1.19);
    rivets(b,x+7,-294,9,0,6,1.13);
  }
  for(const x of [88,200,692,807,921]) {
    rounded(x,-332,55,16,4,'#313040',border,1.84);
    for(let j=0;j<5;j++) rect(x+4+j*10,-326,7,11,'#151825');
    line([x+3,-330,x+50,-330],'#a99985',1.93);
  }
  stipple(6,-313,1029,21,1592,'#d9e4e556',1.98);
  stipple(5,-282,1029,9,1972,'#793c3048',2.2);
  if(storm) {
    // Blue bounce on the upper panels, warm reflections remain on the apron.
    rounded(0,-285,width,236,15,wash(0,-287,0,-48,'#1b2c56a9','#1a2954a1','#22183077'));
    for(let i=0;i<114;i++) {
      const x=rand()*1029+4,y=-278+rand()*182;
      line([x,y,x-1,y+6+rand()*24],'#ccfbff59',.78);
    }
    line('M-2-288H1044M6-148H1036M14-60H1029','#a8d4df',1.75);
  }
}

function cab(b:Kit,storm:boolean) {
  const {ctx,rounded,fill,line,oval,wash,stipple}=b;
  fill('M10-58H268L259-16 209-10H65L19-16Z','#1d1c2a',border,2);
  rounded(105,-36,62,22,6,'#443547',deep,4.8);
  rounded(124,-32,30,25,3,'#252536',deep,1.45);
  rounded(113,-26,50,16,3,'#63545a',deep,2.3);
  rounded(1,-300,273,254,18,wash(0,-265,272,-151,'#b9785b','#ffe2ad','#ffebbc','#ba825e'),border,3);
  fill('M0-145L274-144 274-76Q276-49 256-47H21Q1-47 0-76Z',
    wash(1,-84,266,-84,'#922229','#dc3720','#f55a32','#cc3626','#842030'),seal,2.28);
  pane(b,11,-266,75,110,'cab',2);
  pane(b,95,-266,84,110,'cab',0);
  pane(b,188,-266,75,110,'cab',1);
  for(const x of [15,100,195]) {
    line([x+35,-152,x+21,-201,x+10,-236],deep,3.12);
    line([x+35,-152,x+37,-146],brass,4.08);
  }
  for (const x of [7,90,184,268]) {
    line([x,-267,x,-53],seal,1.09);
    rivets(b,x+2,-121,0,14,4);
  }
  line('M1-146H274M1-135H274',seal,2.1);
  line('M1-141H274',brass,4.8);
  line('M1-142H274','#fff0bc',1.7);
  line('M1-149H273','#fff8c7',2.74);
  line('M4-58Q137-51 270-58',deep,9);
  line('M5-61Q137-54 270-61','#c9a17d',2.26);
  stipple(4,-135,264,69,1542,'#36122260',2.1,-.38);
  stipple(5,-135,264,72,1696,'#ffdda258',1.47,-.12);
  for (const x of [32,242]) {
    oval(x,-86,12,12,iron,deep,2.64);
    oval(x,-86,7,7,'#a52728','#ca8361',1.31);
    oval(x-1,-88,3,2,'#ffd7a7');
  }
  oval(137,-104,35,35,deep,seal,1.8);
  oval(137,-106,31,31,wash(114,-137,153,-77,'#ffc683','#735044','#2c2436','#aa845b'),deep,2.03);
  oval(137,-106,24,24,'#281e2b','#e4ad6b',1.9);
  oval(137,-106,21,21,wash(133,-127,138,-83,'#8db6bc','#4f5160','#987358'),'#1e1d29',2.04);
  fill('M119-112Q125-127 147-122L139-115Q129-116 119-105Z','#fbf4d495');
  line('M120-94Q134-80 153-94M124-98Q136-88 148-98','#d69b69',1.41);
  fill('M-6-282Q-6-317 90-320H181Q280-317 280-282Z',
    wash(0,-321,0,-282,'#9ba3b0','#46506b','#2c3345'),deep,3);
  line('M-6-287Q124-292 280-287',deep,7.47);
  line('M-5-286Q124-291 280-286','#e6ae73',1.72);
  rounded(82,-328,110,43,8,'#373546',border,2.45);
  rounded(90,-320,94,28,4,'#1e2532','#ae8d70',2.2);
  ctx.save();postmark(b,137,-306,.52);ctx.restore();
  if(storm) {
    rounded(0,-284,274,233,16,wash(0,-283,0,-52,'#1e28508f','#1c24468e','#3020386a'));
    line('M-4-286Q124-291 280-286M1-149H274M4-58Q137-51 270-58','#b6d2de',1.8);
  }
}

function wheel(b:Kit) {
  const {line,oval,wash}=b;
  oval(0,0,29,29,wash(-18,-26,19,27,'#938780','#312535','#171623','#543b37'),border,1.87);
  oval(0,0,24,24,'#1c1929','#bd9773',1.8);
  oval(0,0,18,18,'#342737',dark,1.92);
  for(let i=0;i<10;i++) {
    const a=i*tau/10, c=Math.cos(a),s=Math.sin(a);
    line([8*c,8*s,19*c,19*s],'#755647',4.2);
    line([8*c-s,8*s+c,19*c-s,19*s+c],deep,1.73);
  }
  oval(0,0,9,9,'#7a5946',deep,2.06);
  oval(0,0,4,4,'#362635','#c89d72',1.2);
}

function chassis(b:Kit) {
  const {rounded,rect,oval,line,wash}=b;
  rounded(-103,-67,206,24,6,wash(0,-67,0,-45,'#484251','#282438','#161829'),deep,2.6);
  for(const x of [-79,-25,23,76]) {
    rect(x-5,-62,15,29,'#443444',deep,1.8);
    for(let k=0;k<5;k++) {
      const y=-61+k*4.9;
      line([x-10,y+2,x+13,y-1],deep,5.14);
      line([x-9,y,x+11,y-2],'#a27a54',1.57);
    }
  }
  line([-92,-40,-68,-29,67,-29,92,-41],deep,12.42);
  line([-92,-42,-68,-31,67,-31,92,-43],'#665052',5.12);
  rivets(b,-24,-30,10,0,6,1.89);
  for (const x of [-49,49]) {
    rounded(x-13,-44,26,26,3,'#443344','#1d1928',2.5);
    oval(x,-30,9,9,'#604b48',deep,2.85);
    line([x-7,-33,x-3,-36,x+2,-37],'#d59961',1.38);
  }
}

/** Four independent moving pieces and two planes in a single worker bitmap. */
function trainPaint(ctx: Brush,storm:boolean) {
  const b=kit(ctx,28172);
  for(const [x,y,draw] of [
    [8,350,()=>side(b,storm)],[1080,350,()=>cab(b,storm)],
    [8,381,()=>slider(b)],[260,461,()=>chassis(b)],[420,431,()=>wheel(b)]
  ] as const) {
    ctx.save();ctx.translate(x,y);draw();ctx.restore();
  }
}
export const trainCel=crop(ctx=>trainPaint(ctx,false),[0,0,sheetW,sheetH],1.29);
export const rainCel=crop(ctx=>trainPaint(ctx,true),[0,0,sheetW,sheetH],1.24);

function collector(ctx:Brush,up:number,t:number,live:number) {
  const {line,rect,oval}=kit(ctx);
  const h=21+111*up;
  const span=168-66*up;
  const top=-h-26;
  for (const x of [-63,66]) {
    rect(x-9,-21,18,23,'#856755',deep,2.6);
    for(let i=0;i<3;i++) {
      rect(x-13,-19+i*5,26,4,'#483746',deep,1.3);
      line([x-12,-19+i*5,x+11,-19+i*5],'#dcc39d',1.15);
    }
  }
  rect(-131,-27,262,7,'#35283a',deep,2.31);
  for(const a of [-1,1]) {
    const pts=[a*34,-27,a*span,-26-h*.48,a*38,top];
    line(pts,deep,7.96);
    line(pts,'#996c51',3.2);
    line([a*37,-28,a*span,-27-h*.48,a*37,top-1],'#e5c19e',1.1);
    line([a*49,-26,a*(span-31),-23-h*.47,a*22,top+2],border,2.8);
    oval(a*span,-26-h*.48,7,7,'#733427',deep,2.29);
    oval(a*span,-26-h*.48,2.5,2.5,brass);
    line([a*121,top+10,a*93,top+2,a*9,top+2],deep,4.94);
  }
  line([-66,-26,66,top+4],deep,2.43);
  line([-87,top,87,top],deep,6.08);
  line([-85,top-2,84,top-2],'#cab396',1.62);
  if(live>.02) {
    glow(ctx,-51,top-2,44,'#85f4ff',live);
    glow(ctx,-51,top-2,21,'#e5f6ff',live);
    for(let i=0;i<9;i++){
      const a=i*2.41+t*2.34;
      const d=8+14*Math.cos(i*7.55+t*44);
      line([-51,top-4,-51+Math.cos(a)*d,top-4+Math.sin(a)*d],'#e9ffff',1.42);
    }
  }
}

export interface TrainPose {
  /** Right end of the near running rail, under the near cabin corner. */
  x:number;
  y:number;
  size:number;
  /** Plan view angle in radians. Zero is a pure side elevation. */
  yaw?:number;
  /** Projected horizontal focal length, in paper units. */
  lens?:number;
  horizon?:number;
  doors?:number;
  rearDoor?:boolean;
  power?:number;
  collector?:number;
  spark?:number;
  travel?:number;
  bounce?:number;
  passenger?:boolean;
  rain?:boolean;
}

/** The track, wheel contacts and overhead wire share a single perspective.
 * u runs along the side from the rear, v goes across the tram, h is up (−).
 * Extending u beyond [0,1040] gives either approach rail. */
export function railProject(p:TrainPose) {
  const angle=p.yaw??0, c=Math.cos(angle),s=Math.sin(angle);
  const lens=p.lens??1280, horizon=p.horizon??p.y-130;
  return (u:number,h=0,v=0) => {
    const dz=(width-u)*s+v*c;
    const size=p.size/(1+dz*p.size/lens);
    return {x:p.x+((u-width)*c+v*s)*size,
      y:horizon+(p.y-horizon)*size/p.size+h*size,size};
  };
}

export function train(ctx:Brush,f:ReelFrame,index:number,p:TrainPose,time=f.time):void {
  const {doors=0,power=1,collector:up=1,spark=0,travel=0,bounce=0,yaw=0,rain=false}=p;
  const loc=railProject(p);
  const img=f.layers[index];
  const sigX=img.width/sheetW,sigY=img.height/sheetH;
  const projection=perspective(ctx,f,img,yaw);
  function patch(x:number,y:number,w:number,h:number,u:number,v:number) {
    ctx.drawImage(img,x*sigX,y*sigY,w*sigX,h*sigY,u,v,w,h);
  }
  /** Narrow vertical facets on raking views; nine continuous vector planes
   * on a broadside. Roof and both wheel trucks have their own pivots. */
  function panel(front:boolean,at:number,h:number,span:number,paint:()=>void) {
    const anchor=front?loc(width,h,at):loc(at,h);
    const next=front?loc(width,h,at+span):loc(at+span,h);
    ctx.save();
    ctx.transform((next.x-anchor.x)/span,(next.y-anchor.y)/span,0,
      (anchor.size+next.size)*.5,anchor.x,anchor.y);
    paint();ctx.restore();
  }
  function sheet(front:boolean,x:number,y:number,w:number,h:number,u:number,v:number) {
    const near=front?loc(width,0,u):loc(u);
    const far=front?loc(width,0,u+w):loc(u+w);
    if(projection) {
      projection.strip(near,far,v,h,x/sheetW,y/sheetH,w/sheetW,h/sheetH);
      return;
    }
    const slices=Math.max(1,Math.ceil(Math.abs(near.size-far.size)*h*.54));
    const stride=w/slices;
    for(let i=0;i<slices;i++) {
      const a=i*stride;
      const padding=i===slices-1?0:Math.min(2,1.24/Math.max(.22,p.size*Math.cos(yaw)));
      panel(front,u+a,v+h/2,stride,()=>patch(x+a,y,stride+padding,h,0,-h/2));
    }
  }
  const bodyY=bounce*Math.sin(travel*.012)*1.35;
  if(yaw>.04){
    const top=[loc(4,-304),loc(13,-303,226),loc(width,-302,263),loc(width,-301)];
    kit(ctx).fill(top.flatMap(k=>[k.x,k.y]),'#46506b',border,Math.max(1,p.size));
  }
  for(const truck of [214,826]){
    for(const x of [truck-49,truck+49]) {
      panel(false,x,-30,8,()=>{
        ctx.rotate(travel/29);
        patch(387,398,66,66,-33,-33);
      });
    }
    panel(false,truck-109,-37,218,()=>patch(151,390,218,65,0,-34));
  }
  sheet(false,0,8,1056,339,-8,-342+bodyY);
  if(yaw>.12) sheet(true,1073,8,289,339,-7,-342+bodyY);
  const wetDoors:[number,number][]=[];
  for(let k=0;k<2;k++) {
    const open=(k===(p.rearDoor?0:1))?unit(doors):0;
    const x=slide[k];
    if(open>.992) continue;
    for(let j=0;j<2;j++) {
      const ww=60*(1-open);
      const from=(j?68:8+open*60);
      const start=x+(j?120-ww:0);
      sheet(false,from,381,ww,221,start,-271+bodyY);
      if(rain) wetDoors.push([start,ww]);
    }
  }
  projection?.flush(ctx);
  for(const [start,ww] of wetDoors) panel(false,start,-160,ww,()=>{
    ctx.fillStyle='#1b285692';ctx.fillRect(0,-111,ww,220);
  });
  // The same courier occupies a side seat clear of the sliding doors.
  if(p.passenger) panel(false,648,-212,8,()=>{
    const b=kit(ctx);
    const {line,fill,oval}=b;
    ctx.translate(0,.8*Math.cos(3*time));
    fill('M-18 53L-16 33-10 25-5 23-5 18 10 15 10 28 20 36 24 53Z',rain?'#6d7590':'#dbc19d',dark,1.6);
    fill('M-8 23L6 26 14 24 14 33 9 37Z','#a5402b',deep,1.16);
    line([10,30,-5,53],'#7f4a26',4.72);
    ctx.rotate(.05*Math.sin(2*time));
    fill('M-9 13L-9-8 10-9 12-4 12 1 15 7 12 8 12 15 4 16-5 15-6 23Z','#dd9674',deep,1.36);
    fill('M-6 21L-11 17-11 13-16 15-14 8-18 5-14 0-18-5-11-5-11-10-5-10-5-14 2-12 7-16 9-11 14-12 12-8 17-3 12-4 10 1 5-5 4 1 0-3-2 5-5 5Z',dark);
    oval(8.8,3,1.43,2.3,deep);line([5,.1,10,.4],deep,1.08);
    line([-12,-5,-7,-9,-4,-9,-5,-12,3,-10],'#63545b',1.38);
    fill([-19,-14,20,-9,17,4,-14,7],'#b8e8ef2d');
  });
  panel(false,455,-319+bodyY,1,()=>collector(ctx,up,time,spark));
  if(yaw>.12 && power>.002) {
    panel(true,137,-106+bodyY,9,()=>{
      const b=kit(ctx);
      ctx.globalAlpha*=unit(power*1.28);
      glow(ctx,0,0,89,'#ff861e',.8);
      b.oval(0,0,21,21,'#ffc14d');
      b.oval(0,0,17,17,'#fff2bb');
      b.oval(-2,-2,12,10,'#fffceb');
    });
    const bulb=loc(width,-106+bodyY,137);
    glow(ctx,bulb.x,bulb.y,82*bulb.size,'#ffb159',power*.82);
    glow(ctx,bulb.x,bulb.y,147*bulb.size,'#ffedb7',power*.55,.07);
  }
}
