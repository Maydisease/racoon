import {ease,unit} from '../../../scenery/direction';
import {Brush,crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {arcade,far,roofs,russet,tower} from '../citadel/masonry';
import {cut} from '../citadel/plate';
import {cord,slab,vault,wall} from '../descent/stone';
import {bloom} from '../fire';
import {firebox} from './embers';
import {ink,mix,Pen,pigment} from './brush';
import {basket} from './bread';
import {copperPan,pavement,sheaf,threeEars,timber,windowGlass} from './materials';

const ovenX=1148, ovenY=548;
const opening='M-191 99V0C-191-106-106-191 0-191C106-191 191-106 191 0V99Z';
const dome='M-333 109L-330-139C-331-322-186-463-103-484Q-23-504 71-492C223-472 338-302 334-129V111Z';

function mark(p:Pen,x:number,y:number,z:number,heat:number):void {
  p.begin(x,y,z);
  p.shape('M-145-12Q-120-98 0-153Q116-97 145-12Q46 6 0 5Q-70 5-145-12Z',
    p.wash(-150,9,'#291621','#5e3025','#301723'),ink,5);
  const border='M-144-12Q-112-96 0-151Q112-96 144-13Q14 5-144-12Z';
  p.stroke(border,pigment('#663733','#ffc46d',heat),2.07);
  p.stroke('M-135-17Q-104-94 0-141Q102-92 135-17M-99-14Q0-4 99-14',
    pigment('#60332c','#d28a46',heat),1.62);
  p.hatch(-86,-79,169,66,86,'#ffca6d78');
  threeEars(p,0,-11,.96,heat);
  p.end();
}

/** The firebox is painted twice with the same chisel seed. On ignition the
 * warm plate can be exposed without moving a single brick or mortar joint. */
function oven(ctx:Brush,heat:number):void {
  const p=new Pen(ctx,39134);
  const shade=mix(.085,.49,heat);
  const rim=pigment('#714039','#ffc85d',heat);
  p.begin(ovenX,ovenY);
  p.shape(dome,p.wash(-500,114,'#542d29','#743729','#42211e'),ink,7.8);
  p.clip(dome);
  wall(p,-353,-512,706,648,54,shade);
  p.pool(9,-12,404,460,'#080810cf','#180c19ab','#130b1600');
  p.fill([-350,-460,-225,-425,-169,-183,-178,103,-401,143],'#120d1992');
  p.stroke('M-330 118L-324-152Q-327-295-207-421M173-439Q327-334 328-136L328 134',
    rim,5.1);
  p.stroke('M-305-96Q-292-233-166-350M112-423Q261-357 303-185M274-278Q302-213 303-141',
    '#26111b',3.72);
  p.end();
  p.stroke('M-333-152C-329-315-204-451-113-481Q-20-505 78-490Q209-463 283-313',
    rim,2.46);
  mark(p,0,-314,1.16,.39+.61*heat);
  p.shape(opening,'#100c14',ink,5.8);
  p.clip(opening);
  wall(p,-199,-192,425,310,39,.06+.24*heat);
  p.shape(opening,p.wash(-180,99,...(heat?
    ['#150a19d9','#3a0e17a6','#a41f1473','#ff7c26b8']:
    ['#080611d9','#0d0a13ba','#18121baa','#180e1a83'])));
  p.fill([-210,69,209,66,204,103,-195,103],p.wash(63,110,
    pigment('#251b21','#da521d',heat),pigment('#150d19','#521323',heat)),ink,2.84);
  p.hatch(-186,68,380,27,233,'#bea18482');
  p.end();
  vault(p,0,0,226,93,.18+.4*heat);
  // Cast iron reveals on the inner and outer edges of the vault.
  for(let i=0;i<3;i++) {
    const r=193+i*13;
    const rimPath=new Path2D();rimPath.arc(0,0,r,Math.PI,2*Math.PI);
    p.line(rimPath,ink,i===0?7:5.2);
    p.line(rimPath,rim,i===0?3.24:1.57);
  }
  for(let j=0;j<=18;j++) {
    const a=Math.PI*j/18;
    const x=248*Math.cos(a),y=-248*Math.sin(a);
    p.begin(x,y,1,Math.PI*.5-a);
    p.shape('M-9-5Q-11-17 0-22Q12-17 8-5L4 11 0 16-6 10Z','#24111d',rim,1.67);
    p.shape('M0-16L4-4 1 10-5-2Z',rim,ink,1.27);
    p.oval(0,-3,3.28,3.2,'#542226',ink,1.33);
    p.end();
  }
  for(let i=0;i<7;i++) {
    const x=i*101-353;
    slab(p,[x+6,92,x+96,92,x+101,126,x,126],.23+.51*heat,1.02);
    slab(p,[x,126,x+101,126,x+97,156,x+3,156],.12+.26*heat,.89);
  }
  p.line([-350,95,348,95],rim,3.01);
  p.line([-349,99,346,99],'#30141d',2.65);
  p.line([-350,129,350,129],rim,1.33);
  // Each charred log has an exposed end, a split and a live edge.
  for(let i=0;i<7;i++) {
    const left=-151+35*i;
    const length=p.rnd(62,100);
    p.begin(left,77-(i%3)*11,1,p.rnd(-.22,.24));
    const color=pigment('#24171d','#6e1d16',heat);
    p.fill([-4,-13,length-4,-11,length+7,8,9,11],
      p.wash(-13,10,color,ink,'#1d0c13'),ink,2.64);
    for(let j=0;j<6;j++) {
      const y=p.rnd(-12,7),x=p.rnd(7,length-30);
      p.line(p.chip([x,y,x+24,y+1],4,1.65),
        pigment('#6d514a',j%2?'#ee531b':'#ffad3b',heat),j%2?.85:1.73);
    }
    p.oval(0,0,8.3,11.72,'#391d1c',ink,2.27,-.18);
    p.oval(-1,-1,5.6,8.3,ink,pigment('#755844','#fa7125',heat),1.43,-.16);
    p.line([2,-9,-1,1,4,6],pigment('#73514b','#ffb532',heat),1);
    p.end();
  }
  for(let i=0;i<108;i++) {
    const x=p.rnd(-178,179),y=p.rnd(79,91),w=p.rnd(2,16);
    p.fill([x,y,x+w,y-3,x+w*.8,y+2,x+1,y+3],
      pigment('#33232a',i%3?'#952217':'#ff9a28',heat),ink,.93);
  }
  p.end();
}

function door(ctx:Brush):void {
  const p=new Pen(ctx,4418);
  for(let i=0;i<8;i++) {
    const x=i*44+22;
    timber(p,[x,0],[x,438],44,.28,false);
  }
  timber(p,[11,17],[341,415],41,.28);
  for(const y of [31,371]) timber(p,[1,y],[351,y],43,.39);
  for(const y of [73,313]) {
    p.begin(0,y);
    p.shape('M0-16L178-8Q216-20 230 0Q215 20 178 8L0 16Z',
      p.wash(-16,16,'#7e5941','#3c2526','#1a1019'),ink,3.6);
    p.stroke('M4-12L181-5 208-7M13 11L168 5','#de884d',1.32);
    for(const x of [19,58,96,152,202]) {
      p.oval(x,0,5.63,5.45,'#633428',ink,1.65);
      p.oval(x-1.6,-2,2.75,2.27,'#d88853');
    }
    p.end();
  }
  p.oval(300,210,24,34,'#6a3725',ink,3);
  p.oval(300,210,19,29,'#31151a','#d68140',1.78);
  p.oval(300,226,23,28,'#150b1755',ink,11.61);
  p.oval(300,226,23,28,'#150b1700','#ad5d2d',5.2);
  p.oval(300,201,9,9,'#743a21','#f3a759',3.68);
  p.line([0,2,352,2,352,437,2,437],ink,5);
}

function kitchen(ctx:Brush):void {
  const p=new Pen(ctx,81861);
  const z='#140d17';
  ctx.fillStyle=z;ctx.fillRect(-94,-62,1783,1127);
  wall(p,-108,-88,1784,887,76,.041);
  pavement(p,[634,454],749,1097,.127);
  // Last red sky through the door, just below a fan of iron tracery.
  p.shape('M121 773V317Q134 146 300 141Q477 149 480 317V778Z',
    p.wash(136,779,'#361722','#842636','#c9382a','#ff985c','#ce5943','#573135'),ink,8.8);
  p.clip('M121 773V317Q134 146 300 141Q477 149 480 317V778Z');
  p.pool(378,427,293,314,'#ffce7b8c','#ff88456f','#f9694000');
  roofs(p,98,517,538,478,3.4,far);
  for (const [x,y,w] of [[145,327,46],[193,286,42],[229,361,29],[389,254,59],[432,199,52]])
    tower(p,x,y,w,655,russet);
  arcade(p,87,535,508,483,5,737,696,russet);
  roofs(p,103,695,508,651,3.8,russet);
  p.fill([105,670,505,628,508,805,106,805],p.wash(631,785,'#291520','#441a22','#934433'),ink,3);
  for(let j=0;j<6;j++) {
    const y=681+17*j;
    p.line([90,y,507,y-24],'#bc5f46',1.76);
    p.line([98,y+2,490,y-22],ink,2.23);
  }
  p.end();
  vault(p,302,329,210,765,.21);
  timber(p,[122,318],[484,318],26,.38);
  for (let j=0;j<9;j++) {
    const a=Math.PI*(j+1)/10;
    const line=[303,316,303+178*Math.cos(a),319-170*Math.sin(a)];
    p.line(line,ink,8.16); p.line(line,'#965033',1.65);
  }
  p.oval(303,313,49,21,'#431f21',ink,6.2);
  p.oval(302,313,41,16,'#713629','#c78146',1.83);
  slab(p,[128,765,481,765,527,781,76,781],.41,.92);
  slab(p,[77,781,526,781,521,800,84,800],.14,.93);
  windowGlass(p,1541,63,242,494,.36);
  windowGlass(p,678,163,151,336,.24);
  p.fill([0,0,1586,0,1586,91,972,83,737,154,399,83,0,116],'#100a149c');
  timber(p,[-113,83],[790,47],66,.21);
  timber(p,[247,-67],[552,179],59,.24);
  timber(p,[573,-72],[573,766],61,.12);
  timber(p,[595,201],[865,-42],62,.2);
  timber(p,[510,3],[510,649],27,.14);
  timber(p,[510,28],[1654,17],49,.17);
  timber(p,[801,706],[1432,706],43,.3);
  timber(p,[545,504],[794,504],52,.19);
  for(let i=0;i<3;i++) {
    const x=610+72*i;
    const s=.72+.15*i,a=Math.sin(i*2)*.13,y=248+21*i;
    cord(p,[x,41],[x+191*s*Math.sin(a),y-191*s*Math.cos(a)],6.4);
    copperPan(p,x,y,s,a,.37);
  }
  // Split logs stacked under the hearth slab.
  p.fill([815,693,1482,693,1476,776,808,779],'#130c13',ink,3);
  for(let j=0;j<3;j++) for(let i=0;i<17;i++) {
    const x=842+i*37+p.rnd(-5,6), y=719+j*27+p.rnd(-5,1);
    const d=p.rnd(13,21);
    p.oval(x,y,d,d*.89,'#522a22',ink,2.76);
    p.oval(x+1,y,d*.68,d*.54,'#2a1520','#8d4b31',1.15);
    p.line([x-2,y-3,x+.7*d,y-d*.77],ink,1.43);
  }
  oven(ctx,0);
  sheaf(p,701,843,.99,.08,.65);
  sheaf(p,566,882,.77,-.16,.47);
  sheaf(p,29,923,1.24,-.13,.51);
  p.pool(138,841,361,201,'#12101c95','#18121a56','#140d1700');
}

function bench(ctx:Brush):void {
  const p=new Pen(ctx,33158);
  timber(p,[678,877],[683,1100],127,.19);
  timber(p,[1428,882],[1456,1122],124,.28);
  timber(p,[581,901],[1622,901],97,.33);
  p.fill([462,858,613,712,644,713,579,901,462,891],'#351621',ink,3.62);
  for(let j=0;j<4;j++) {
    const x=613-j*39, y=730+j*36;
    timber(p,[x,y],[1664,y],36.5,.41+j*.035,false);
    p.line([x,y-18,x-37,y+18],ink,4.64);
    p.line([x+2,y-17,x-34,y+17],'#ffaa64',1.58);
  }
  p.line([461,866,611,714],ink,8.55);
  p.line([462,865,612,714],'#d38144',2.66);
  timber(p,[458,879],[1673,879],36,.62);
  p.shape('M540 865L578 831 625 828Q702 861 779 852L897 837 1168 853 1069 863 916 860 921 865Z','#fbe2a550');
  const flour = new Path2D();
  for(let i=0;i<1574;i++) {
    const x=p.rnd(581,1424), y=p.rnd(750,850);
    cut(flour,x,y,x+p.rnd(.4,3.4),y+p.rnd(-.83,.97));
  }
  p.line(flour,'#ffe5ab87',1.11);
  basket(p,1450,704,.94,false);
}

export const kitchenLayers=[
  crop(kitchen,[-76,-54,1737,1108],1.13),
  crop(ctx=>oven(ctx,1),[786,42,725,668],1.62),
  crop(door,[-6,-4,366,451],1.16),
  crop(bench,[430,493,1226,564],1.12),
];

export function entryDoor(p:Pen,f:ReelFrame,open:number):void {
  if(open>=1) return;
  p.begin(126,329);
  p.ctx.transform(Math.max(.004,Math.cos(open*1.56)),.158*Math.sin(open*1.56),0,1,0,0);
  f.blit(2);
  p.end();
}

export function room(p: Pen,f: ReelFrame,t: number,energy: number,open=0,lateDoor=false):void {
  const c=p.ctx;
  f.blit(0);
  if(open>.014) {
    p.pool(303,610,302,383,'#ff945159','#f16e3627','#f3673500');
    p.fill([122,764,473,764,844,1044,0,1044],p.wash(755,1010,
      'rgba(253,122,66,'+open*.41+')','#fb883600'));
  }
  if(!lateDoor) entryDoor(p,f,open);
  if(energy<=0) return;
  const heat=unit(energy);
  c.save(); c.globalAlpha*=heat;
  f.blit(1);
  c.restore();
  p.begin(ovenX,ovenY);
  const pulse=.892+.059*Math.cos(7.4*t)+.029*Math.cos(15.13*t)+.02*Math.sin(t*3.13);
  p.pool(1,31,436*heat+10,361*heat+10,'#ff7f295b','#ff48152a','#ff341100');
  p.clip(opening);
  c.save(); c.globalAlpha*=heat*pulse;
  p.pool(-3,53,212,223,'#fff490c8','#ff651ba3','#ff501344','#ff611000');
  c.restore();
  firebox(p,t,heat);
  p.end();
  bloom(c,0,45,293,pulse*heat*.26);
  p.end();
}

export function counter(f: ReelFrame):void {f.blit(3);}
