import {Brush,crop,randomStream} from '../../../../scenery/paint';
import {ReelFrame} from '../../../../scenery/reel';
import {halo} from './frame';
import {cut,Plate} from '../../citadel/plate';
import {collar,pin,tower} from '../../citadel/masonry';
import {buttress,cliff,shaft,viaduct} from '../../airway/basalt';
import {pennant} from '../../airway/fabric';
import {haze} from '../../valley/air';
import {basilica,chapel,curtain,far,front,hall,middle,roofs,watch} from './wards';

/** A succession of outcrops climbing towards the citadel. Tall openings
 * behind the buttresses are cut clear through to the far mountain rows. */
function east(p:Plate):void{
  viaduct(p,{a:976,b:2162,y:562,end:319,spans:21,taper:-.41,bed:1176,piers:.165,stone:far});
  cliff(p,[1310,667,1374,603,1440,571,1485,564,1531,491,1586,482,
    1630,464,1672,438,1727,437,1741,394,1888,366,1933,377,2134,311],1243,far,.121,.81);
  roofs(p,1358,592,1531,513,12,far);
  roofs(p,1533,490,1780,405,13,far);
  hall(p,1537,510,79,78,far);
  watch(p,1667,448,19,133,far);
  curtain(p,1532,502,1812,392,104,17,far);
  for(const [x,y,w,h] of [[1368,594,16,126],[1472,546,13,131],[1492,504,9,129],
    [1621,483,18,173],[1706,441,22,217],[1789,428,18,133],[1892,382,14,148]]){
    tower(p,x,y-h,w,y,far);
  }
  cliff(p,[1176,584,1224,552,1258,547,1323,495,1402,485,1471,519,1605,511,
    1723,589,1815,587,1931,505,2121,467],1321,middle,.081,.96);
  curtain(p,1206,567,1387,477,91,17,far);
  roofs(p,1227,552,1377,483,14,far);
  curtain(p,1386,477,1694,562,121,19,middle);
  roofs(p,1374,482,1681,556,12,middle);
  watch(p,1355,499,27,104,middle);
  hall(p,1436,504,57,82,middle);
  tower(p,1378,341,17,499,middle);
  tower(p,1390,367,8,514,middle);
  haze(p,1458,604,388,43,'#fd976659',-36);
  viaduct(p,{a:1068,b:1696,y:645,end:551,spans:9,taper:.31,bed:1116,piers:.19,stone:middle});

  // The upper sanctuary and the small streets clustered against its east wall.
  cliff(p,[898,785,928,698,944,628,980,593,1015,566,1093,563,1178,586,
    1251,572,1305,598,1341,672,1444,802],1293,middle,.17,.76);
  tower(p,1114,421,14,603,far);
  chapel(p,1189,582,58,111,far);
  tower(p,1217,404,17,598,far);
  roofs(p,1004,568,1267,582,11.1,far);
  basilica(p,1037,563,.86,middle);
  curtain(p,1008,566,1179,582,114,14,middle);
  curtain(p,1178,582,1304,591,82,18,middle);
  for(const [x,y,w] of [[1017,548,10],[1080,570,7],[1126,565,8],[1152,572,8],
    [1181,562,13],[1231,558,10],[1254,574,9]]){
    buttress(p,x,y,161,w,middle);
  }
  viaduct(p,{a:1130,b:1886,y:723,end:593,spans:9,taper:-.14,bed:1300,piers:.19,stone:middle});
  haze(p,1111,647,196,48,'#fa9e7561',26);
  // Lower city at the bridgehead.
  roofs(p,968,620,1118,640,13,middle);
  roofs(p,1115,633,1261,617,10,middle);
  tower(p,975,489,12.5,623,middle);
  watch(p,956,638,18,94,middle);
  watch(p,1148,650,19,119,middle);
  curtain(p,951,627,1268,640,98,16,middle);
  tower(p,1134,548,9,662,middle);
  shaft(p,929,677,26,384,middle);
  shaft(p,1076,687,28,341,middle);
}

function west(p:Plate):void{
  viaduct(p,{a:-498,b:253,y:520,end:698,spans:13,taper:.37,bed:1140,piers:.17,stone:far});
  cliff(p,[-593,446,-436,509,-287,526,-201,566,-134,551,-13,625,91,604,
    146,629,181,674,264,708,349,782,399,929],1327,middle,-.13,.98);
  roofs(p,-460,498,-111,561,12,middle);
  curtain(p,-215,573,91,624,78,19,middle);
  roofs(p,-231,564,98,629,12,middle);
  chapel(p,-87,612,69,157,middle);
  tower(p,29,419,23,613,middle);
  tower(p,52,479,13,632,middle);
  watch(p,67,638,16,91,middle);
  roofs(p,74,624,194,661,13,middle);
  watch(p,148,666,21,111,front);
  chapel(p,187,688,53,107,middle);
  haze(p,152,687,291,51,'#ffb1785c',46);
}

function pillar(p:Plate,x:number,y:number,w:number,height:number):void{
  shaft(p,x,y,w,height,front);
  for(const d of [-1,1]){
    const u=x+d*w*.41;
    shaft(p,u,y-3,w*.19,height+6,front);
    pin(p,u,y-w*1.31,w*.24,y+w,front);
  }
  pin(p,x,y-w*1.52,w*.21,y+w*.92,front);
  collar(p,x,y+w*.53,w*1.06,front,w*.135);
  collar(p,x,y+w*.84,w*1.12,front,w*.08);
}

function crossing(p:Plate):void{
  viaduct(p,{a:216,b:998,y:747,end:653,spans:9,taper:.42,bed:1250,piers:.157,stone:middle});
  pillar(p,216,745,22,397);
  pillar(p,998,651,19,307);
  for(let k=1;k<9;k++) {
    const u=k/9;
    const t=u*(1+.42*(1-u));
    const x=216+782*t,y=747-94*t;
    const w=86.88*(1+.42*(1-2*u));
    if(k===2||k===6) {
      watch(p,x,y,w*.127,w*.486,middle);
      tower(p,x-w*.064,y-w*.44,w*.043,y,middle);
    }else if(k%2){
      pin(p,x,y-w*.35,w*.072,y+w*.209,middle);
    }
    // Collect the two unequal arch thrusts into a single splayed capital.
    const r=.149*w,b=y+.59*w;
    p.fill([x-r,b,x+r,b-1,x+r*.89,b+.14*w,x+.072*w,b+.24*w,
      x-.072*w,b+.26*w,x-r,b+.17*w],middle.side,middle.ink,.92);
    p.fill([x-r,b,x,b,x-.02*w,b+.24*w,x-.07*w,b+.26*w,x-r,b+.17*w],middle.wall);
    for(const k of [-.93,-.48,0,.48,.93])p.line([x+k*r,b+1,x+k*r*.55,b+.21*w],middle.ink,1.13);
    collar(p,x,b,w*.259,middle,w*.018);
    collar(p,x,b+.114*w,w*.245,middle,w*.012);
    collar(p,x,b+.217*w,w*.173,middle,w*.012);
    const a=x-w*.051;
    p.line([a,y+.66*w,a-1,y+w*2.71],middle.lit,.92);
  }
  // Suspended lamps cast a narrow row of white dashes on the crown.
  const wick=new Path2D();
  for(let i=0;i<121;i++){
    const t=p.rnd();
    const x=216+782*t,y=747-94*t;
    cut(wick,x,y-1.32,x+p.rnd(.28,2.13),y-1.43);
  }
  p.line(wick,'#ffdc83',1.02);
  cliff(p,[-552,485,-304,506,-174,549,-89,597,-6,655,47,697,141,712,204,732,
    257,748,294,842,328,1068],1276,front,-.087,1.14);
  roofs(p,-194,574,51,702,19,middle);
  curtain(p,-155,593,52,702,114,28,front);
  curtain(p,49,702,242,749,129,21,front);
  roofs(p,64,701,208,741,13,front);
  tower(p,93,567,14,717,front);
  tower(p,184,629,13,742,front);
  for(const [x,y,w,h] of [[62,696,11,247],[107,692,17,217],[156,729,14,314],
    [210,739,13,191],[243,745,11,261]])buttress(p,x,y,h,w,front);
  haze(p,164,874,304,117,'#bb706854',99);

  cliff(p,[895,828,936,703,976,695,999,670,1032,670,1068,683,1122,654,1159,699,
    1306,684,1342,632,1452,592,1502,628,1601,585,1734,592,1807,527,1920,488,2114,456],
    1366,front,.09,1.13);
  curtain(p,937,700,991,653,96,17,middle);
  curtain(p,989,653,1141,678,107,19,middle);
  roofs(p,990,651,1147,677,10,middle);
  roofs(p,1146,681,1304,660,14,front);
  tower(p,1082,553,12,679,front);
  hall(p,1195,675,61,68,middle);
  watch(p,1231,665,21,106,middle);
  curtain(p,1140,677,1403,639,127,23,front);
  chapel(p,1552,612,79,146,middle);
  tower(p,1638,399,27,603,middle);
  roofs(p,1397,637,1704,581,18,middle);
  for(const [x,y,w,h] of [[943,691,11,182],[972,666,13,259],[991,654,19,373],[1039,651,13,285],
    [1081,658,16,297],[1138,673,9,253],[1212,663,12,216],[1292,652,16,233],[1428,614,21,375]]){
    buttress(p,x,y,h,w,front);
  }
  haze(p,1189,779,288,44,'#fc90583b',-53);
  viaduct(p,{a:1010,b:2056,y:877,end:644,spans:9,taper:-.36,bed:1349,piers:.19,stone:front});
  cliff(p,[663,1016,716,918,782,865,858,849,922,801,938,796,964,808,1006,782,
    1118,794,1243,832,1287,881,1419,905],1381,front,.157,.96);
  curtain(p,857,846,1009,780,116,21,front);
  curtain(p,1007,782,1218,830,142,24,front);
  roofs(p,784,864,997,784,16,front);
  roofs(p,999,784,1213,824,19,front);
  watch(p,938,805,17,104,middle);
  hall(p,970,792,34,44,middle);
  tower(p,879,716,14,833,front);
  tower(p,893,757,6,826,front);
  watch(p,1116,805,19,101,middle);
}

function bridgePlate(c:Brush):void{
  c.lineJoin='round';
  c.lineCap='round';
  east(new Plate(c,8917441));
  c.globalCompositeOperation='source-atop';
  const light=c.createLinearGradient(928,312,1271,738);
  light.addColorStop(0,'#ffe2978c');
  light.addColorStop(.4,'#ffbd6732');
  light.addColorStop(.91,'#b07fb52f');
  light.addColorStop(1,'#66466e36');
  c.fillStyle=light;
  c.fillRect(804,130,1588,985);
  c.globalCompositeOperation='source-over';
  west(new Plate(c,12446835));
  crossing(new Plate(c,201783));
  // Let each side dissolve into the surrounding atmosphere on a wide pan.
  c.globalCompositeOperation='destination-in';
  const g=c.createLinearGradient(-541,0,2124,0);
  for(const [u,col] of [[0,'#fff0'],[.085,'#fff'],[.912,'#fff'],[1,'#fff0']] as const)g.addColorStop(u,col);
  c.fillStyle=g;
  c.fillRect(-650,128,2923,1301);
  const p=new Plate(c,563873);
  c.fillStyle=p.wash(757,1260,'#fff','#fffd','#fff5','#fff0');
  c.fillRect(-650,128,2923,1301);
}

const lamps=[
  [-97,580,185,701,86],[1020,546,1149,632,71],[957,614,1293,674,93],
  [1229,564,1632,478,151],[848,830,1174,780,105],[-36,634,215,739,82],
] as const;
const jitter=randomStream(66937);
const windows=lamps.flatMap(([x,y,b,z,n])=>Array.from({length:n},()=>{
  const k=jitter();
  return {x:x+(b-x)*k,y:y+(z-y)*k-16+jitter()*33,
    w:.73+jitter()*1.18,h:.62+jitter()*2.21,t:jitter()*37,rate:jitter()*1.62+.93};
}));

export const city=crop(bridgePlate,[-590,164,2801,1136],1.16);

export function glints(c:Brush,f:ReelFrame,light:number):void{
  c.save();
  c.globalAlpha*=.92-.4*light;
  const gold=new Path2D(),white=new Path2D();
  for(const w of windows){
    const q=Math.cos(f.seconds*w.rate+w.t);
    if(q<.53)continue;
    (q>.87?white:gold).rect(w.x,w.y,w.w,w.h*(.61+q*.51));
  }
  c.fillStyle='#ff9b31';
  c.fill(gold);
  c.fillStyle='#ffedb3';
  c.fill(white);
  c.restore();
  for(const [x,y,d] of [[1034,495,38],[187,612,22],[1189,504,24],[148,570,12],[954,565,14]]){
    const glow=(.56-.24*light)*(.81+.19*Math.sin(f.seconds*1.34+x));
    halo(c,x,y,d,d,glow,'#fff8a8b1','#ff921f58','#ec4e1500');
  }
  const p=new Plate(c,51104);
  for(const [x,y,w] of [[148,537,12],[956,529,8],[1034.42,421,14],
    [1355,377,15],[1116,686,11],[67,532,8]]){
    p.line([x,y+2,x,y-11],front.ink,1.09);
    pennant(p,f.seconds+x*.014,x,y-11,w,w*.28,1);
  }
}

