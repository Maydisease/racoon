import {Brush,crop,randomStream} from '../../../scenery/paint';
import {weather} from '../../../scenery/weather';
import type {ReelFrame} from '../../../scenery/reel';
import {ease,reach,unit} from '../../../scenery/direction';
import {travel} from '../../../scenery/lens';
import {cut} from '../citadel/plate';
import {arcade,pin,pane,tower,roofs} from '../citadel/masonry';
import {crag} from '../valley/settlements';
import {Pen,ink} from '../hearth/brush';
import {links} from '../airway/tower';
import {slab,wall,spray} from '../descent/stone';
import {timber} from '../hearth/materials';
import {rain} from '../airway/tempest';
import {bloom} from '../fire';

const storm=weather(1819,1294,{
  seed:281162,size:199,slant:-.24,flatten:1.29,silver:.87,
  colors:['#0d0f20','#1e2037','#42354e','#7b5367','#bc6b78','#eb9381','#f7c990'],
},.94);
const mist=weather(1920,693,{
  seed:83367,bank:1.49,opacity:.96,size:193,slant:.21,flatten:1.16,silver:.93,
  colors:['#171526','#22283e','#554966','#876783','#b790a0','#dadce6'],
},.97);

const stone={ink:'#100d19',side:'#241427',wall:'#382138',lit:'#975450',edge:'#e99058'};
const dim={ink:'#341b36',side:'#452743',wall:'#62374f',lit:'#b05555',edge:'#e88769'};
function canyon(c:Brush){
  const p=new Pen(c,837671);
  p.begin(395,267,.65);
  arcade(p,-1077,359,1844,-51,22,1911,2043,dim);
  arcade(p,-1169,744,2104,274,24,2048,2047,dim);
  roofs(p,-238,247,727,105,4.2,dim);
  roofs(p,1118,55,1809,-45,4.4,dim);
  for(const x of [253,375,561,758,1251,1346,1509,1575]){
    const y=199-.136*x;
    tower(p,x,y-p.rnd(94,462),p.rnd(19,44),y+1,dim);
  }
  p.end();
  const far={ink:'#301931',scale:1};
  crag(p,far,[-446,63,-102,153,199,304,477,766,632,903,745,1328],608,
    [[126,139,37],[365,336,43],[421,491,37],[219,96,23],[549,672,38]]);
  crag(p,far,[439,1482,830,942,997,786,1187,597,1231,426,1467,357,1746,145,2121,31],877,
    [[1283,79,43],[1394,116,71],[1192,317,21],[1554,53,29],[1005,584,23]]);
  arcade(p,-301,252,2164,602,11,1822,1738,stone);
  arcade(p,-103,813,1777,557,9,1953,1681,stone);
  for(const [x,y,dir] of [[316,339,-1],[747,408,1],[1243,473,-1],[1466,493,1]] as const) {
    tower(p,x,y-p.rnd(157,251),p.rnd(32,48),y,stone);
    pin(p,x-25*dir,y-111,18,y,stone);
    roofs(p,x-27,y,x+121,y+12,2.8,stone);
    links(p,x-141,y-66,x,y-122,137,45,3.54);
  }
  for(let j=0;j<126;j++){
    const x=p.rnd(-155,1764),y=293+x*.141;
    p.line([x,y-14,x,y-2],ink,1.36);
    if(p.rnd()<.26) {
      p.oval(x,y-14,1.45,2.62,'#ffe993');
      bloom(c,x,y-14,14,.74);
    }
  }
  p.fill([-463,-325,2202,-325,2202,1791,-463,1791],p.wash(0,1356,
    '#38254229','#7330523d','#a55e7b87','#1e172ff7'));
  for(const [x,y,w] of [[44,86,88],[163,167,71],[1502,258,81],[1638,191,111],[1290,596,41]]) {
    tower(p,x,y,w,1438,stone);
    for(let b=y+91;b<1098;b+=88)pane(p,x,b,w*.32,b+59,stone,p.rnd()<.41);
  }
}
function support(c:Brush) {
  const p=new Pen(c,93641);
  // One face sits in front of the arch. The other recedes abruptly
  // into the opening above the cloud bank.
  p.fill([-165,-312,277,-312,279,1545,-165,1545],ink);
  wall(p,-176,-311,344,1811,84,.16);
  for(let j=0;j<15;j++){
    const y=j*131-357;
    slab(p,[157,y,298,y+31,294,y+151,157,y+133],.16+j*.008,1.39);
    slab(p,[283,y+23,315,y+13,318,y+177,294,y+158],.43,1.06);
  }
  for(let j=0;j<6;j++){
    const y=j*354-401;
    for(let i=0;i<3;i++){
      const u=y+14*i,b=302-i*9;
      slab(p,[-16,u,b,u+44,b+46,u+72,11,u+24],.44-i*.13,.89);
    }
    timber(p,[64,y+50],[314,y+247],27,.37);
    pane(p,119,y+152,69,y+356,stone);
    spray(p,266,y+45,.89,.24);
    spray(p,139,y+57,.66,-.54,true);
  }
  for(let j=0;j<3;j++) links(p,j*47+6,-259,24+j*61,1468,29,57,14);
  timber(p,[221,513],[442,296],32,.46);
  timber(p,[73,237],[512,299],44,.42);
  links(p,434,292,431,1164,46,59,6.23);
  links(p,160,19,469,310,53,21,10);
  p.hatch(264,-221,51,1447,1642);
  p.pool(0,521,397,1126,'#0c0a19e8','#180b198a','#150b1700');
}
export const shaft=[storm,mist,crop(canyon,[-137,-277,1929,1712],1.06),
  crop(support,[-119,-285,682,1709],1.21)];

export function vapour(p:Pen,f:ReelFrame,x:number,y:number,w:number,h:number,a:number,angle=0) {
  if(a<.003)return;
  p.begin(x,y,1,angle);
  p.ctx.globalAlpha*=unit(a);
  f.blit(5,-w*.5,-h*.5,w,h);
  p.end();
}

const rng=randomStream(854911);
const chips=Array.from({length:141},()=>({
  x:rng()*2123,y:rng()*1468,s:rng()**2*13+1,v:rng()*531+191,r:rng()*5+.31,
}));

export function dropLight(p:Pen,f:ReelFrame,close:number,cant:number,down:number,gust:number) {
  const t=f.time,c=p.ctx;
  f.blit(4,-123-45*Math.sin(t*.119),-81-77*down,1839,1313);
  p.pool(989,499-103*down,1091,659,'#ff8e6fc5','#8f426697','#54091300');
  const y=13-379*down;
  p.begin(793,503,1.03+.13*close,cant*.174);
  f.blit(6,-938+76*gust,-659+y,1930,1710);
  p.end();
  const u=travel(t,0,34.37);
  vapour(p,f,442+371*u,889-405*down,2588,822,.69,-.13);
  vapour(p,f,1222-519*u,1001-229*down,2261,747,.76,.112);
  const pulse=(at:number)=>reach(t,at,at+.22,at+.28,at+1.04);
  const flash=pulse(4.3)+pulse(11.91)+pulse(16.76)+pulse(25.37);
  if(flash>0) {
    c.save();c.globalAlpha*=flash;
    p.pool(916,401,1070,991,'#f8efffaf','#9cbfeb7b','#918b9a00');
    c.globalAlpha*=.214;
    c.fillStyle='#dcdeff';c.fillRect(0,0,1586,992);c.restore();
  }
  if(close>0) {
    for(const side of [1,-1] as const) {
      const x=side===1?-513+281*close+gust*55:2126-357*close+gust*47;
      p.begin(x,(side===1?557:386)-324*down,side===1?1.14:1.32,cant*.437,side);
      f.blit(7,-166,-622,694,1842);
      p.end();
    }
  }
  for(let i=0;i<chips.length;i++) {
    const k=chips[i],z=1+k.s*.079;
    const x=(((k.x+t*92*z+gust*166)%2123)+2123)%2123-211;
    const y=(((k.y+t*k.v*.47-3311*down*z)%1468)+1468)%1468-206;
    const a=t*k.r+i*2.76;
    p.begin(x,y,k.s*(.43+.4*close),a);
    p.fill([-.56,-.74,.47,-.57,.92,-.11,.59,.43,-.65,.79,-.91,.05],i%3?'#1d1326d6':'#573041cd');
    p.fill([-.55,-.75,.28,-.38,.93,-.11,.11,.07],i%4?'#b983615b':'#da916e');
    p.end();
  }
}

/** Wisps pass the camera faster than the brickwork. Put the rain on
 * this side of the vapour, even with the pupil completely fogged. */
export function debris(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx;
  if(t>=40) return;
  const through=reach(t,0,1.3,1.44,3.1);
  const surge=reach(t,9.63,11.72,12.26,13.79);
  if(t<3.16) {
    c.save();c.globalAlpha*=1-ease(1.13,2.63,t);
    vapour(p,f,759,536-t*301,2569,1103,1);
    vapour(p,f,577+71*t,1022-t*367,2773,1267,.91);
    vapour(p,f,536+196*t,1197-t*237,2074,816,1-through*.32);c.restore();
  }
  vapour(p,f,1193-136*surge,1417-619*surge,2148,801,.72*surge,-.14);
  const trail=unit(1-ease(14.71,36.52,t));
  c.save();c.globalAlpha*=(.41+.57*trail)*(1-ease(34.91,40,t));
  rain(p,t+44,948+Math.min(t,16)*331);
  c.restore();
  const streak=new Path2D();
  for(const k of chips){
    if(k.s<6)continue;
    const n=((k.y+.38*t*k.v)%1214);
    const x=k.x-219,y=1108-n;
    cut(streak,x,y,x-19*trail,y+33*trail);
  }
  c.save();c.globalAlpha*=trail*.54;p.line(streak,'#fff2ec67',.83);c.restore();
}

