import {Brush,crop,randomStream} from '../../../scenery/paint';
import {weather} from '../../../scenery/weather';
import {ease} from '../../../scenery/direction';
import {arcade,far,gold,roofs,russet,soot,tower} from '../citadel/masonry';
import {rose} from '../citadel/cathedral';
import {crag,crossing} from '../valley/settlements';
import {Pen,mix} from '../hearth/brush';
import {paintCorona} from '../corona';
import {bloom} from '../fire';

export const dusk=weather(1770,1120,{
  colors:['#1c101c','#3b1524','#681828','#9e2830','#da4938','#ff9765'],
  seed:6172,size:152,slant:-.15,flatten:1.57,silver:.89,
});
export const smoke=weather(2100,557,{
  colors:['#360f26','#691a2c','#992234','#b94348','#ec6b5b','#ffb174'],
  seed:912314,bank:1.52,size:134,flatten:1.05,slant:.031,silver:.92,
});
export const solar=crop(paintCorona,[-16,-178,764,772],1.03);

export function blackSun(p: Pen, blit: (i:number)=>void, index: number,
                         x: number,y: number,r: number,t: number) {
  p.begin(x,y,r/118,t*.032);
  p.pool(0,0,420,355,'#ffb438ad','#ff481d85','#ff44203e','#ff321100');
  p.ctx.translate(-366.8,-208.5);
  blit(index);p.end();
  p.begin(x,y,r/118);
  for(let i=0;i<7;i++) {
    const a=i*2.32+.046*t;
    const power=(.5+.5*Math.sin(1.91*t+i*5))**4;
    bloom(p.ctx,118*Math.cos(a),118*Math.sin(a),9+19*power,.07+.56*power);
  }
  p.end();
}

function district(p: Pen,x: number,y: number,right: number,top: number,size: number) {
  const c=p.ctx;
  const f=(a:number)=>mix(y,top,(a-x)/(right-x));
  for(let i=0;i<2;i++) {
    for(let a=x;a<right;) {
      const w=p.rnd(4.1,17.4)*size,b=f(a)+i*12*size;
      const h=p.rnd(5,29)*size;
      const cap=b-h,mid=a+w*p.rnd(.14,.74);
      p.fill([a,b+7,a,cap,mid,cap-w*.48,a+w,cap,a+w,b+7],i?'#351925':'#4f212a','#180e1a',.76);
      p.fill([a,b,a,cap,mid,cap-w*.48,mid,b],i?'#853827':'#69252a');
      p.line([a,cap,mid,cap-w*.48,a+w,cap],'#ff9859',.69*size);
      for(let v=cap+2;v<b-2;v+=5.56*size) {
        for(let u=a+.79;u<a+w-1;u+=3.31*size) {
          c.fillStyle=p.rnd()<.39?'#ffcd64':'#190d19';
          c.fillRect(u,v,size*1.39,2.82*size);
        }
      }
      if(p.rnd()<.12) tower(p,a,cap-p.rnd(17,55)*size,w*.8,b,russet);
      a+=w;
    }
  }
  p.line([x,y+11*size,right,top+11*size],'#27101b',3.42*size);
  p.line([x,y+9*size,right,top+9*size],'#fa9e51',1.25*size);
}

function abbey(p: Pen,x: number,y: number,s: number) {
  p.begin(x,y,s);
  roofs(p,-117,-49,102,-49,2.43,russet);
  const dark='#190f1e';
  for(const a of [-81,-47,58,91]) tower(p,a,p.rnd(-139,-94),19,12,gold);
  p.fill([-89,16,-89,-65,-12,-128,75,-67,75,16],p.grad(-89,0,75,0,'#b46133','#60262d',dark),dark,2);
  for(let j=0;j<3;j++) p.line([-85,-61+j*8,-12,-124+j*8,74,-61+j*8],j===1?dark:'#f8a756',2.5);
  rose(p,-11,-68,21,gold,9);
  for(let i=0;i<11;i++) {
    const a=-83+i*13.4,b=-52+22*(1-Math.abs(i-5)/5);
    p.fill([a,6,a,b+9,a+4,b,a+9,b+11,a+9,6],dark,'#e5a265',1.55);
    p.fill([a+2,0,a+2,b+11,a+4,b+4,a+7,b+13,a+7,0],p.wash(b,0,'#91382a','#ffab3b','#fffbb3'));
    p.line([a+4,b+4,a+4,0],dark,1.1);
    p.line([a,b+16,a+9,b+16],dark,1.65);
  }
  for(const a of [-92,-63,43,83]) tower(p,a,-120+p.rnd(-52,31),a===43?26:18,15,gold);
  p.hatch(-83,-64,157,68,100);
  p.end();
}

const peaks=[1018,414,1093,368,1197,312,1230,222,1295,188,1352,157,1454,142,1650,178,1870,164];
export function borough(ctx: Brush) {
  const p=new Pen(ctx,989443);
  // Switchbacks, successively breaking through the cloud floor.
  crossing(p,{ink:'#5a1827',scale:1.3},344,419,1396,103,27,236);
  crossing(p,{ink:'#501729',scale:1.71},592,431,1294,202,12,223);
  crag(p,{ink:'#4a162b',scale:2.24},[285,304,331,360,467,352,581,408,824,391,978,332],242,
    [[514,294,15],[577,304,13],[622,342,7],[755,349,9]]);
  p.pool(963,342,736,219,'#fc636273','#ff705745','#ff947300');
  crag(p,{ink:'#210f21',scale:2},peaks,456);
  arcade(p,1086,349,1656,167,14,572,435,russet);
  district(p,1084,332,1660,137,1.15);
  district(p,1289,204,1593,149,1.42);
  abbey(p,1477,175,1.05);
  district(p,1370,226,1673,195,1.24);
  arcade(p,1183,339,1686,317,12,525,593,soot);
  district(p,1183,325,1697,298,1.31);
  tower(p,1228,155,21,329,gold);
  tower(p,1310,230,15,338,russet);
  arcade(p,501,456,1236,403,11,737,665,russet,1.13);
  arcade(p,1146,405,1820,372,14,574,572,gold);
  district(p,1033,404,1261,334,1.2);
  crag(p,{ink:'#240f1e',scale:2.39},[184,431,417,397,488,436,615,428,683,463,704,523,774,643],415,
    [[319,288,13],[466,263,13],[566,308,17],[616,371,12],[658,379,8]]);
  roofs(p,376,420,674,455,1.12,soot);
  tower(p,566,271,17,445,soot);
  tower(p,586,323,12,446,russet);
  district(p,445,409,683,444,.78);
  p.pool(1047,649,620,238,'#f05560ae','#ed355564','#fc765100');
  crossing(p,{ink:'#46162b',scale:1.71},766,532,1600,786,16,271);
  crag(p,{ink:'#230f21',scale:3.24},[1150,779,1212,670,1348,641,1436,601,1500,623,1740,677],378,
    [[1330,540,9],[1502,554,13],[1549,509,21]]);
  district(p,1247,659,1578,601,1.42);
  arcade(p,772,562,1324,677,9,905,1020,soot);
  crag(p,{ink:'#301325',scale:2.58},[532,458,634,462,696,495,738,500,757,529,800,554,843,612,887,793],485,
    [[673,413,7],[761,472,10],[729,463,7]]);
  district(p,610,461,781,539,.75);
  p.pool(968,920,572,235,'#ed675bcc','#c0344f94','#c73b4900');
  district(p,1442,565,1697,581,1.67);
  crag(p,{ink:'#27101f',scale:2.83},[408,748,465,664,643,669,744,715,828,734,887,795,1035,872],335,
    [[800,625,13],[822,667,8],[661,609,12],[696,652,7]]);
  p.pool(1048,974,747,177,'#ed454783','#ba3f504d','#cd4b4a00');
  for(const [x,y,r] of [[1399,159,131],[1268,306,72],[1457,600,78],[1195,372,62],[1543,201,62],[623,414,47]]) {
    p.pool(x,y,r,r*.76,'#ffa74c50','#ff8b2836','#ff763300');
  }
}

const dice=randomStream(627);
const lights=Array.from({length:172},(_,i)=>{
  const [x,y,dx,dy]=[[1380,209,279,-31],[1184,317,449,-42],[502,453,756,-56],[1232,650,300,-47],[1040,394,167,-51]][i%5];
  const f=dice();
  return [x+dx*f,y+dy*f-dice()*(i%5===2?0:19),dice()*6.283,dice()*1.61+1];
});
export function glimmers(p: Pen,t: number,amount=1) {
  const c=p.ctx;
  c.save();
  c.globalCompositeOperation='lighter';
  for(const [x,y,a,s] of lights) {
    const pulse=.53+.22*Math.sin(s*t+a)+.079*Math.sin(11*t+a);
    c.globalAlpha=pulse*amount;
    c.fillStyle='#ffab45';c.fillRect(x,y,.87*s,s*1.36);
    if(a<2) bloom(c,x+.5,y,s*8,.42);
  }
  c.restore();
}

export function embers(p: Pen,t: number,count=36,wind=-1,lift=1,tone='#ffac54') {
  const c=p.ctx;
  c.save();
  for(let i=0;i<count;i++) {
    const k=(i*.71838)%1;
    const life=(i*.6321+t*(.07+.073*k))%1;
    const x=((i*419.37+633+wind*640*life+3362)%1882)-90+22*Math.cos(i+t);
    const y=lift>0 ? 1060-955*life : 1025*life;
    const a=ease(0,.21,life)*(1-ease(.71,1,life));
    c.globalAlpha=a*(.31+.48*k);
    const w=.37+1.67*k;
    p.oval(x,y,w,w*(1.32+Math.abs(Math.sin(i+t*2.64))),tone,undefined,0,.68*Math.sin(t+i));
  }
  c.restore();
}
