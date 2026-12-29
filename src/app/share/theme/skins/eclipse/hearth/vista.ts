import {Brush} from '../../../scenery/paint';
import {weather} from '../../../scenery/weather';
import {drawBell} from '../airway/bell';
import {arcade,collar,far,gold,lancet,pane,pin,roofs,russet,soot,tower} from '../citadel/masonry';
import {crag,crossing} from '../valley/settlements';
import {ink,Pen} from './brush';

const scarlet = weather(1320,861,{
  colors:['#23121e','#4b1929','#85202a','#c8312b','#f9492f','#ffb56a'],
  seed:14664,flatten:1.47,size:163,slant:.21,silver:1.13,
});
const violet = weather(1776,920,{
  colors:['#171221','#211b31','#3b2538','#5d3043','#a9474a','#ff9468'],
  seed:30580,flatten:1.27,size:188,slant:.13,silver:.94,
});

/** A distant view of the same engraved bell that is heard later. It is
 * painted only on these two static vistas, never recast on an animation tick. */
function belfry(p: Pen,x:number,y:number,s:number,cold:boolean):void {
  p.begin(x,y,s);
  for (const side of [-1,1] as const) {
    p.begin(0,0,1,0,side);
    tower(p,104,-204,29,345,side>0?soot:russet);
    tower(p,146,-109,25,361,russet);
    p.fill([106,70,165,188,191,222,193,299,176,297,163,229,111,167],soot.side,soot.ink,2.7);
    p.line([102,71,165,190,190,221],gold.edge,1.81);
    p.line([105,105,163,211,180,222],gold.lit,1.38);
    p.end();
  }
  // Stone chamber and the narrow lights of the stair under its floor.
  p.fill([-91,393,-91,-65,0,-150,91,-65,91,398],
    p.grad(-89,0,91,-4,'#ae4932','#662321','#2b1220','#1b1119'),ink,3);
  p.fill([-91,-67,0,-176,91,-67,91,-44,0,-128,-91,-44],soot.wall,ink,2.5);
  p.line([-91,-67,0,-174,89,-66],'#fda55c',2.15);
  pin(p,0,-286,32,-92,gold);
  for(let i=0;i<3;i++) {
    const w=148-14*i;
    const arch=lancet(0,-106+12*i,w,137,99-8*i);
    const sky=cold?p.wash(-111,136,'#51243b','#8b3647','#d5614f','#d78057'):
      p.wash(-111,136,'#6a1c26','#ec4c2f','#ffb03e','#ffce63');
    p.fill(arch,i===2?sky:'#391621',ink,5);
    p.line(arch,i===2?'#fecd73':'#be652d',1.41);
  }
  p.fill([-64,-6,-65,-16,65,-16,65,-6],'#36131b',ink,1.65);
  p.line([-63,-15,63,-15],'#fa9a4b',1.55);
  drawBell(p.ctx,0,-10,.291,.021);
  for(const y of [135,152,241,255,344]) collar(p,0,y,178,gold,5);
  for(let j=-3;j<=3;j++) {
    pane(p,21*j,171-Math.abs(j)*2,14,238,j>0?russet:gold,j%3===1);
    pane(p,21*j,266,12,342,russet,true);
    p.line([21*j-6,252,21*j-6,342],gold.lit,1.16);
  }
  for(const side of [-1,1] as const) {
    const mat=side>0?soot:gold;
    pin(p,side*80,-142,23,359,mat);
    pin(p,side*65,-112,12,145,mat);
    pin(p,side*52,-115,10,-41,mat);
    pin(p,side*103,124,20,373,mat);
  }
  p.hatch(-72,140,144,199,405,'#ffcc7a85');
  p.end();
}

function town(p: Pen,cold:boolean): void {
  const x=cold?1244:1192,y=cold?253:248;
  p.pool(x,310,709,373,cold?'#ffa46c8a':'#ff9558bb','#ff623a52','#f9483400');
  p.pool(861,514,1027,348,cold?'#842e439f':'#f04838ba','#fa4b4b45','#f95e4a00');
  crossing(p,{ink:cold?'#432237':'#75262b',scale:2},42,356,1341,142,28,255);
  crossing(p,{ink:cold?'#462138':'#741e25',scale:1.5},157,411,1764,337,32,246);
  crag(p,{ink:cold?'#432237':'#62212b',scale:2.09},[-40,307,145,278,268,330,568,421,760,351,862,371,1009,417],343,
    [[115,39,33],[159,95,43],[280,210,34],[304,123,22],[572,269,29],[747,224,28],[778,156,21]]);
  crag(p,{ink:cold?'#351c30':'#4f1c23',scale:2.09},[1017,374,1085,309,1244,351,1332,283,1534,201,1784,321],469,
    [[1092,197,21],[1365,181,17],[1430,82,26],[1537,39,41],[1604,112,23]]);
  p.pool(x,425,805,290,'#f4514f83','#f72e3b21','#f43d2900');
  roofs(p,131,523,1039,398,2.81,far);
  arcade(p,79,566,1171,368,12,852,706,far,1.24);
  arcade(p,1084,375,1806,232,9,725,727,russet);
  roofs(p,949,389,1600,351,2.44,far);
  for (let i=0;i<10;i++) {
    const pos=x+71*(i-4)+p.rnd(-12,12);
    tower(p,pos,p.rnd(193,341),p.rnd(13,34),536,i%2?russet:soot);
  }
  belfry(p,x,y,.94,cold);
  arcade(p,441,678,x+65,419,9,921,775,russet,1.37);
  arcade(p,x-121,481,1768,336,7,897,878,russet,1.31);
  roofs(p,x-121,476,x+121,407,3.14,soot);
  crag(p,{ink:cold?'#241528':'#321421',scale:2.31},[x-147,492,x-67,451,x,436,x+91,396,x+214,422,x+332,440],501,
    [[x-116,316,33],[x+61,337,13],[x+97,269,36]]);
  for (const i of [-1,1]) {
    tower(p,x+172*i,246+i*45,39,554,gold);
    tower(p,x+138*i,315,26,566,soot);
  }
  p.pool(x,613,832,291,cold?'#90394e9e':'#f95c36a6','#e63e450e','#f7433000');
  crag(p,{ink:cold?'#311a31':'#401524',scale:1.65},[82,702,366,594,804,602,942,546,1093,492,1227,473,1452,415,1900,352],422,
    [[717,536,12],[869,421,22],[898,376,27],[1067,406,21],[1498,265,32]]);
  arcade(p,309,695,1674,481,15,916,765,soot);
  roofs(p,789,621,1482,504,1.84,russet);
  p.pool(x,618,847,197,cold?'#c05c6498':'#f37a38a3','#f0584537','#ff4b2900');
  for(let i=0;i<11;i++) {
    const u=689+i*74;
    const h=614-(i-3)*26;
    p.pool(u,h,46,22,'#ffb75144','#ff972500');
  }
}

export function redTown(ctx: Brush): void {
  scarlet(ctx);
  town(new Pen(ctx,7652),false);
}

export function nightTown(ctx: Brush): void {
  violet(ctx);
  town(new Pen(ctx,82117),true);
}
