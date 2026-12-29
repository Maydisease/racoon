import {Brush,crop,randomStream} from '../../../scenery/paint';
import {unit} from '../../../scenery/direction';
import {bloom} from '../fire';
import {cut,Plate} from '../citadel/plate';
import {collar,lancet,pane,pin,score,Stone,tower} from '../citadel/masonry';
import {basalt,cliff,evening,rust,slate,Viaduct,viaduct,violet} from './basalt';

interface Port {
  x:number; y:number; h:number; w:number; phase:number;
}

interface Gable {
  x:number; y:number; h:number; w:number; g:number; pot:boolean;
  slots:Port[]; s:Stone;
}

const roads:Viaduct[]=[
  {a:-273,b:1860,y:772,end:431,spans:50,bed:1064,taper:-.57,piers:.14,stone:violet},
  {a:-231,b:643,y:541,end:701,spans:15,bed:1055,taper:.67,piers:.16,stone:violet},
  {a:141,b:1618,y:739,end:274,spans:17,bed:1407,taper:-.55,piers:.16,stone:evening},
  {a:321,b:1440,y:928,end:604,spans:11,bed:1388,taper:-.31,piers:.2,stone:evening},
  {a:-242,b:643,y:766,end:1026,spans:9,bed:1360,taper:.59,piers:.14,stone:basalt},
  {a:1002,b:1904,y:718,end:387,spans:9,bed:1398,taper:-.21,piers:.23,stone:basalt},
];

// Assign every opening to its building once. Animated illumination takes
// the very same coordinates as the unlit panes on the static plate.
function row(x:number,y:number,end:number,ey:number,size:number,s:Stone):Gable[] {
  const rnd=randomStream((x*973+y*17361)|0);
  const blocks:Gable[]=[];
  for(let a=x;a<end;){
    const w=(.53+rnd()*.94)*size;
    const v=y+(ey-y)*(a-x)/(end-x);
    const h=(.91+rnd()*2.85)*size;
    const floors=Math.max(1,Math.round(h/(size*.53)));
    const n=Math.max(1,Math.floor(1+w/(size*.4)));
    const slots:Port[]=[];
    for(let m=0;m<floors;m++) for(let i=0;i<n;i++){
      const u=w/n,z=h/floors;
      const f=(i+.5)/n;
      const wx=a+u*(i+.5),wy=v-h+z*(m+.26);
      if(rnd()<.22) continue;
      slots.push({x:wx,y:wy+Math.abs(2*f-1)*size*.15,w:.41*u,h:.53*z,phase:rnd()});
    }
    blocks.push({x:a,y:v,h,w,g:size*(.41+rnd()*1.61),pot:rnd()<.48,s,slots});
    a+=w*rnd()*.23+.78*w;
  }
  return blocks;
}

const districts=[
  row(-219,586,126,623,11,evening),
  row(125,626,349,736,9.5,evening),
  row(526,902,815,856,9,violet),
  row(830,773,1044,707,13,evening),
  row(1017,601,1224,448,13,evening),
  row(1261,402,1867,324,18,evening),
  row(1124,681,1499,411,12,evening),
  row(1401,528,1799,317,18,evening),
  row(2,710,264,779,16,slate),
  row(-209,770,87,751,23,basalt),
  row(86,775,234,874,17,basalt),
  row(1013,858,1222,758,16,basalt),
  row(1268,774,1549,602,23,basalt),
  row(1524,635,1818,470,29,basalt),
];

function house(p:Plate, building:Gable):void {
  const {x,y,h,w,g,pot,slots,s}=building;
  const top=y-h,left=x,right=x+w,m=x+w*.52;
  const end=y+w*.29;
  p.fill([left,end,left,top,m,top-g,right,top,right,end,right-w*.27,end+w*.29,
    m,end+w*.17,m-w*.13,end+w*.62,left+.15*w,end+w*.43],s.side,s.ink,.76);
  p.fill([left,end,left,top,m,top-g,m,end,m-w*.22,end+w*.16],s.wall);
  p.fill([left-w*.13,top+.42,m,top-g-.94,right+w*.06,top+.19,m,top-g*.7],s.ink);
  p.line([left,top,m,top-g,right,top],s.lit,Math.min(1.17,w*.064));
  p.line([left+.26,end,left+.26,top,m,top-g],s.edge,.59);
  p.line([m+.24,top-g*.64,m+.24,y],s.ink,.84);
  p.line([left,top,m,top+w*.06,right,top],s.side,1.22);
  if(pot){
    const z=x+w*.23;
    p.line([z,top-g*.03,z,top-g*.93],s.ink,w*.121);
    p.line([z-w*.046,top-g*.27,z-w*.046,top-g*.93],s.lit,.54);
  }
  if(w>12){
    pane(p,m,top-g*.59,w*.13,top-.41,s);
    p.line([left,top+h*.45,right,top+h*.45],s.side,1.1);
    score(p,left,top,w,h,s);
    p.line([left,top+h*.76,m,top+h*.82,right,top+h*.72],s.lit,.84);
    p.line([left,top+h*.79,m,top+h*.85,right,top+h*.76],s.ink,.83);
  }
  for (const {x:a,y:b,w:r,h:u} of slots) {
    p.c.fillStyle=s.ink;
    p.c.fillRect(a-r*.65,b-.42,r*1.3,u+.62);
    if(r>1.7) p.line([a-r*.63,b+u,a-r*.63,b-.12,a+r*.19,b-.31],s.lit,.58);
  }
  p.line([left-.57,y+.22,right+.52,y-.43],s.ink,2.21);
  p.line([left-.58,y-.8,right+.34,y-.99],s.edge,.63);
  for(let j=0;j<3;j++){
    const a=left+w*(j+.5)/3;
    p.line([a,y+.84,a-.49,end+p.rnd(0,w*.25)],s.ink,.89);
    p.line([a-.81,y+.87,a-1.28,end+p.rnd(0,w*.24)],s.lit,.63);
  }
}

function hamlet(p:Plate,i:number):void {
  for(const building of districts[i]) house(p,building);
}

// Two belfries with different profiles: a narrow octagonal campanile
// and a twin-spired hall with a rose window in the central gable.
export function church(p:Plate,x:number,y:number,w:number,h:number,s:Stone):void {
  const top=y-h;
  const left=x-w*.5,right=x+w*.5;
  const cornice=top+h*.27;
  p.fill([left,y,left,cornice,x,top,right,cornice,right,y],s.side,s.ink,1.48);
  p.fill([left,y,left,cornice,x,top,x,y],s.wall);
  for(const dir of [-1,1]){
    p.line([x+dir*w*.45,cornice,x,top],s.lit,2.28);
    p.line([x+dir*w*.36,cornice,x,top+h*.04],s.ink,.96);
  }
  const r=w*.22;
  const cy=cornice+h*.03;
  const glass=new Path2D();
  glass.arc(x,cy,r,0,Math.PI*2);
  p.fill(glass,s.ink,s.lit,1.17);
  for(let j=0;j<7;j++){
    const t=j*Math.PI*2/7;
    const ring=new Path2D();
    ring.arc(x+Math.cos(t)*r*.63,cy+Math.sin(t)*r*.63,r*.29,0,Math.PI*2);
    p.fill(ring,p.wash(cy-r,cy+r,s.side,'#b14e32',s.lit),s.edge,.61);
  }
  p.line([x-r,cy,x+r,cy,x,cy+r,x,cy-r],s.lit,.66);
  for(let k=-1;k<=1;k++){
    const a=x+k*w*.19;
    const t=cy+r+.094*w+Math.abs(k)*h*.053;
    pane(p,a,t,w*.175,y,s);
    p.fill(lancet(a,t+.21*w,w*.112,y),p.wash(t,y,s.side,s.ink,'#843525'),s.wall,.89);
    p.line([a,t+.19*w,a,y],s.lit,.78);
  }
  for(const d of [-1,1]){
    const a=x+d*w*.4;
    tower(p,a,top-h*(d>0?.36:.25),w*.245,y,s);
    pin(p,a+d*w*.121,top,w*.094,y,s);
    collar(p,a,cy+r,w*.26,s,w*.046);
  }
  for(const v of [.72,.84,.92,.96]){
    p.line([left,top+v*h,right,top+v*h],s.ink,1.62);
    p.line([left,top+v*h+1,right,top+v*h+1],s.lit,.76);
  }
  collar(p,x,y-1,w,s,1.5);
  pin(p,x,top-h*.136,w*.056,top+.3*r,s);
}

function brokenSpire(p:Plate,x:number,y:number,w:number,h:number,s:Stone):void {
  tower(p,x,y-h,w,y,s);
  for(const dir of [-1,1]){
    pin(p,x+w*.43*dir,y-.74*h,w*.24,y,s);
    tower(p,x+w*.85*dir,y-h*p.rnd(.34,.53),w*.42,y,s);
  }
  pin(p,x-w*.14,y-h*1.22,w*.14,y-h*.44,s);
}

function skyline(p:Plate):void {
  // Receding aqueducts crossing at different slopes.
  p.c.save();
  p.c.globalAlpha=.56;
  viaduct(p,roads[0]);
  viaduct(p,roads[1]);
  hamlet(p,2);
  cliff(p,[438,928,544,899,612,900,781,873,837,858,989,870],1364,violet,-.21,.71);
  p.c.restore();
  viaduct(p,roads[2]);
  cliff(p,[-212,578,-95,611,36,624,127,630,183,653,230,681,380,728,
    402,770,421,895,459,1055],1420,evening,.14,.78);
  hamlet(p,0);
  brokenSpire(p,106,618,17,119,evening);
  hamlet(p,1);
  church(p,195,662,44,81,evening);
  hamlet(p,3);
  cliff(p,[721,924,789,854,823,775,904,757,970,734,1037,708,1140,758],1357,evening,-.19,.81);
  brokenSpire(p,925,745,12,111,evening);
  viaduct(p,roads[3]);
  cliff(p,[986,774,1001,625,1031,597,1125,554,1154,503,1229,461,1273,414,
    1320,406,1444,389,1528,385,1631,372,1890,322],1410,evening,-.13,1.13);
  hamlet(p,4);
  church(p,1105,546,38,106,evening);
  brokenSpire(p,1172,508,16,176,evening);
  hamlet(p,5);
  church(p,1321,399,84,166,evening);
  brokenSpire(p,1371,379,19,210,evening);
  church(p,1514,411,65,149,evening);
  brokenSpire(p,1638,365,24,184,evening);
  hamlet(p,6);
  hamlet(p,7);
}

function frontages(p:Plate):void {
  viaduct(p,roads[4]);
  viaduct(p,roads[5]);
  cliff(p,[-290,761,-108,769,-53,712,34,715,115,748,139,773,193,779,267,803,
    281,880,335,937,356,977,367,1184],1391,basalt,.13,1.26);
  hamlet(p,8);
  church(p,51,723,62,169,basalt);
  brokenSpire(p,-86,750,24,129,rust);
  hamlet(p,9);
  hamlet(p,10);
  brokenSpire(p,141,838,9.4,93,basalt);
  cliff(p,[903,1135,963,1012,974,920,1018,854,1167,806,1208,769,1261,768,1350,723,
    1422,670,1470,657,1541,607,1596,602,1641,547,1680,538,1708,509,1880,451],
    1440,basalt,-.08,1.32);
  hamlet(p,11);
  church(p,1102,827,55,139,basalt);
  brokenSpire(p,1193,772,16.5,149,slate);
  hamlet(p,12);
  church(p,1341,734,87,174,basalt);
  brokenSpire(p,1436,683,25,193,rust);
  hamlet(p,13);
  brokenSpire(p,1608,605,31,237,slate);
  church(p,1733,544,92,189,basalt);
}

export const district=crop((c:Brush)=>{
  c.save();
  c.lineJoin='round';
  skyline(new Plate(c,4817283));
  frontages(new Plate(c,51384237));
  c.restore();
},[-184,0,1954,1260]);

// Window and parapet lights are stepped by distance, not delayed per frame.
// Batch small shapes by luminosity so thousands can be visible at once.
// Windows belonging to a rear terrace disappear behind the closer abbeys.
const occluders=[
  [51,723,62,169],[195,662,44,81],[1105,546,38,106],[1321,399,84,166],
  [1514,411,65,149],[1102,827,55,139],[1341,734,87,174],[1733,544,92,189],
];
const lamps:Port[]=districts.flatMap(blocks=>blocks.flatMap(house=>house.slots))
  .filter(({x,y,phase})=>phase<.78 && !occluders.some(([a,b,w,h])=>
    Math.abs(x-a)<w*.59 && y>b-h*1.02 && y<b+3));
for(const road of roads) {
  const n=road.spans*4;
  for(let k=0;k<n;k++){
    const f=k/n;
    const u=f*(1+road.taper*(1-f));
    const x=road.a+(road.b-road.a)*u;
    if(x<386 || x>996) continue;
    lamps.push({x,y:road.y+(road.end-road.y)*u-4,w:1.26,h:3.1,phase:(k*.6743)%1});
  }
}
const amber=['#ff7c280f','#ff75182f','#ff882561','#ff94298f','#ffa333cc','#ffca64','#ffdf8e'];

export function districtLights(c:Brush,t:number,phase:number,reply=false,dying=false):void {
  const categories=Array.from({length:amber.length},()=>new Path2D());
  const sparks=new Path2D();
  const spill=new Path2D();
  for(let j=0;j<lamps.length;j++){
    const {x,y,w,h,phase:k}=lamps[j];
    const progress=reply?Math.hypot((x-1250)*.76,y-305)/1280:(x+300)*.00041+(821-y)*.00019;
    const wave=unit((phase-progress-k*.044)*14);
    const alive=(dying?1-wave:wave);
    if(alive<.016) continue;
    const intensity=alive*(.75+.09*Math.sin(3.54*t+k*56)+.25*Math.cos(k*13+t*.37));
    const bin=categories[Math.floor(Math.max(0,Math.min(6,intensity*6.7)))];
    bin.rect(x-w*.37,y,w*.74,h*.94);
    if(intensity>.53) spill.rect(x-w*1.46,y-h*.7,w*2.92,h*2.73);
    if(k<.134 && intensity>.63) cut(sparks,x,y+h,x,y);
    if(j%49===0 && intensity>.32) bloom(c,x,y,14+w*6.88,intensity*.85);
  }
  c.fillStyle='#ff842119';
  c.fill(spill);
  c.strokeStyle='#ffbb6493';
  c.lineWidth=3.1;
  c.stroke(sparks);
  for(let k=0;k<categories.length;k++){
    c.fillStyle=amber[k];
    c.fill(categories[k]);
  }
}

/** Each group releases a small lamp from an existing window or bridge. */
export const berths=lamps.filter((_,i)=>i%Math.ceil(lamps.length/204)===0);
