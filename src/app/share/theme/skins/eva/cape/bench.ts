import {crop} from '../../../scenery/paint';
import {Point,sight,track} from '../../../scenery/lens';
import {Brush,Kit,ReelFrame,ease,glow,kit,mix,reach,tau} from '../tram/art';
import {plank} from '../carriage/interior';
import {keeperSleeve} from './keeper';
import {drawReply} from '../post/crayon';
import {crease,foldSheet,Paper} from '../post/folding';
import {finger,hand} from '../post/hands';

const edge='#391c2b',lip='#8d4336',shine='#ffe19b';
const darkBlue=['#233766','#4472a2','#9fd1d2','#21294a'];
const vermilion=['#be301e','#f74d23','#ffa048','#84162c'];

/** Paper-wrapped beeswax crayons. The one in the child's hand and the
 * nubs in the tin have the same peeled, scalloped labels. */
export function stick(c:Brush,x:number,y:number,size:number,a:number,palette=darkBlue,length=173) {
  const {fill,line,oval,wash,stipple}=kit(c,42314);
  const [dark,mid,bright,shade]=palette,w=length;
  c.save();c.translate(x,y);c.rotate(a);c.scale(size,size);
  fill([0,-2,7,-7,24,-12,w,-12,w,12,24,12,9,7,0,3],
    wash(11,-12,11,12,mid,bright,mid,dark,shade),edge,1.85);
  fill([3,0,23,-8,25,0,16,7,9,6],dark);
  fill([12,-6,21,-10,46,-10,39,-7,32,-8,27,-5],bright);
  oval(w,0,3.65,12,shade,edge,1.46);
  const u=Math.min(55,w*.32);
  fill([u-2,-12,u+5,-10,u+6,-13,w-11,-13,w-11,13,u+1,13,u+5,10,u-1,6,u+4,3,u+2,-4],
    wash(0,-13,0,13,'#ffebbe','#ffdd94','#dc8950','#854038'),shade,1.67);
  for(const d of [u+9,w-21,w-15])line([d,-12,d,12],dark,3.07);
  for(let d=u+23;d<w-27;d+=17) {
    fill([d-4,-1,d+2,-6,d+9,0,d+2,5],mid,shade,1.19);
    oval(d+2,-1,1.82,1.99,shine);
  }
  line([u+8,-9,w-17,-9],'#fffbc6',1.57);
  stipple(20,-10,w-28,20,124,'#63304042',1.29);
  c.restore();
}

function shell(b:Kit,x:number,y:number,z:number,a:number) {
  const {ctx,fill,line,wash,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(z,z);
  oval(-13,23,42,39,'#421b2b88');
  fill('M-13 45L-43-4Q-54-23-32-24Q-27-39-12-31Q1-46 14-33Q34-37 34-23Q55-22 43-1L12 43 17 48H-19Z',
    wash(0,-33,0,47,'#fff6cf','#ffd493','#d06844','#813831'),edge,2.6);
  for(let j=-3;j<=3;j++){
    const u=j*12;
    const v=-33+Math.abs(j)**1.4*2;
    line([u*.15,37,u,v],'#944234',2.07);
    line([u*.15-1,31,u-5,v+1],'#fff6d6',2.33);
  }
  line('M-35-17Q0-40 32-18M-19 7Q0-4 21 6','#cf7953',2.03);
  ctx.restore();
}

function sunDesk(c:Brush) {
  const b=kit(c,127561);
  const {fill,rect,rounded,line,wash,stipple,oval,rand}=b;
  rect(-7,-7,1961,1313,edge);
  for(let i=0;i<8;i++) {
    const y=i*166+39;
    plank(b,-19,y,1954,y+8,169,.47);
    for(let j=0;j<2;j++){
      const x=117+1618*j+40*rand(),v=y+17*rand();
      oval(x,v,20,14,'#3c1825c1');
      oval(x,v-2,13,12,'#a25832','#2a182a',2.71);
      line([x-8,v-8,x+7,v+4],'#572831',2.84);
      line([x-9,v-8,x-3,v-11,x+4,v-11],'#ffd887',2.29);
    }
  }
  // Teal tin with a sliding lid and two empty spaces for the crayons in use.
  c.save();c.translate(1564,88);c.rotate(.19);
  rounded(-19,24,318,447,29,'#24152595');
  rounded(0,0,316,432,26,wash(0,-2,209,434,'#78af9d','#286b69','#283c4a','#2c8981'),edge,4.36);
  rounded(11,12,294,393,17,'#963427','#ffebb4',3.66);
  rounded(15,16,285,379,17,wash(12,15,307,402,'#171524','#412436','#995039'),edge,3.65);
  for(let j=0;j<8;j++) {
    const y=42+j*45;
    line([25,y+24,279,y+24],'#cc8a51',3);
    if(j===1||j===5)continue;
    const color=[['#b27137','#edcc78','#fffad7','#8e4b31'],vermilion,
      ['#e47718','#ffb115','#ffeb73','#983726'],['#1d534c','#2d7963','#9dad53','#183334'],
      ['#316697','#5c95cd','#aaf3fa','#164778'],darkBlue,
      ['#482c42','#875472','#d79282','#291930'],['#161628','#392633','#978581','#100e1e']][j];
    const u=1.44;
    stick(c,35+rand()*14,y,u,.036*Math.sin(3.14*j+.51),color,j===0?128:157);
  }
  line('M8 201V28Q8 7 31 7H291M32 409H276','#ffde90',4.23);
  for(let i=0;i<572;i++) {
    const x=22+269*rand(),y=58+226*rand();
    b.dab(x,y,rand()*2.52+1,rand()*2+1,i%3?'#ffd2735d':'#b4312243',2);
  }
  c.restore();
  shell(b,1320,151,1.04,-.76);
  shell(b,1469,148,.78,.44);
  shell(b,1235,74,.42,.21);
  for(let j=0;j<72;j++){
    const x=1419+rand()*208,y=576+rand()*124;
    b.dab(x,y,1.8+rand()*6.61,rand()*4+1,j%2?darkBlue[0]:vermilion[1],2.23);
  }
  // A sample of the old stationery, weathered corners and torn perforations.
  c.save();c.translate(18,748);c.rotate(-.226);
  fill([0,0,400,1,406,322,339,307,317,324,2,322],
    wash(0,1,308,292,'#fce5ae','#ffc679','#b76141'),edge,2.7);
  for(let j=0;j<12;j++)for(let i=0;i<4;i++){
    const x=19+i*86,y=11+j*24;
    if(i===0)line([x,y,x+41,y-1],'#805240',2.56);
    else line([x,y,x+56,y-2],'#8a45394d',1.86);
  }
  for(let i=0;i<29;i++)oval(i*13.61,2,3.42,3.65,'#753333');
  c.restore();
  stipple(0,0,1940,1300,3711,'#ffcf8a34',4.71);
  fill([39,0,591,0,1247,1306,782,1306],'#ffad4631');
  fill([753,0,1390,0,1918,1280,1481,1306],'#ffc3632a');
}
export const bench=crop(sunDesk,[0,0,1938,1300],1.02);

/** A narrow shadow first, then fingers wrapping the wax, then the long
 * crayon between index and thumb. The point stays on the stroke at all
 * wrist angles and shares its trajectory with the shadow. */
function write(c:Brush,at:Point,size:number,angle:number,pressure:number,red:boolean) {
  const {fill,line,wash,oval}=kit(c,5378);
  c.save();c.translate(...at);c.scale(size,size);c.rotate(angle);
  c.save();c.translate(-23*(1-pressure),28-20*pressure);c.globalAlpha*=.26;
  fill([0,0,217,-107,206,-89,134,-40,211,51,281,182,109,167,14,56],lip);
  oval(63,35,57,55,lip);c.restore();
  const skin=wash(25,0,182,153,'#ffce8e','#e78f5b','#aa503e');
  fill('M54-19L76-27Q85-26 90-21L117-19 144-3Q164 10 178 32L203 66 220 100 256 154 178 231 125 183 90 149Q65 142 48 126L31 98 13 62Q7 51 16 40Q13 27 20 17Q27 3 44 12Z',
    skin,edge,3.64);
  fill('M14 44L39 26 67 35 81 15 124 52 166 69 203 149 151 162 99 137 49 115 40 85 38 71 21 63Z','#b85a44');
  line('M17 43L36 39 66 68M19 66L39 64 67 90M34 90L47 90 74 117M69 67L74 46',lip,2.73);
  fill('M27 35Q22 29 25 14Q26-7 43-21L67-29Q86-35 95-13L111 5 89 37 75 25 62 5 53 10Q48 35 40 39Z',
    wash(27,-23,67,37,'#ffdfa0','#ffae73','#bb5543'),edge,3.17);
  line('M30 6L44-16 66-24 79-23M28 13L25 26',shine,4.67);
  stick(c,0,0,1.41,-.361,red?vermilion:darkBlue,164);
  // The index curls over the wax. Its nail and the pale pad of the
  // thumb below it remain on opposite sides of the dark wrapper.
  fill('M145 27L131-6 107-24Q100-31 84-36L65-39Q44-43 32-33L20-14Q11 2 23 10Q35 16 45-2L54-11 72-6 82 12 100 20 109 37',
    wash(62,-38,79,18,'#ffdc9b','#ffb676','#d27950'),edge,3.38);
  fill('M24-13Q26-21 33-22L42-18 39-8 29 2Q21 3 21-6Z','#ffd3a6',lip,1.52);
  fill('M52-10L70-14 76-22 94-18 103-13 114 4 70 11Z','#c56546');
  line('M28-20L38-31 53-35 77-33M88-31L97-28',shine,3.95);
  line('M65-37Q70-30 67-23M93-22L103-25M104-5L111 5',lip,1.73);
  fill('M168 40L138 16Q126-1 112-6L81 2 64-8 46-5Q31-1 34 14Q36 26 51 27L71 27 89 34 99 56Q105 73 133 77L155 101',
    wash(89,-2,86,82,'#ffcd8d','#f6a067','#c56947'),edge,3.38);
  fill('M40 8Q44-3 59-1L70 7 65 20 48 19Q41 18 40 8Z','#ffdab0',lip,1.71);
  fill('M81 27L98 38 105 56 127 69 141 69 119 60 99 26Z','#b85441');
  line('M79 3L83 17M85 4L91 14M113 13L126 19M147 54L159 72M100 87Q113 102 140 97M102 121L127 126 146 123',lip,1.81);
  line('M40 2Q49-4 62-2L76 6 105-1M121 4L135 16M165 29L186 53',shine,3.49);
  keeperSleeve(c,[110,5],1,-.14,-1,false,true);
  c.restore();
}

export function boards(c:Brush,f:ReelFrame,zoom:number,pan:number,dy:number) {
  const t=f.seconds;
  c.save();c.translate(793+pan,496+dy);c.scale(zoom,zoom);c.translate(-970,-650);
  f.blit(7);
  const {line,oval,rand}=kit(c,8140);
  // The mast outside sways across the wood. Keep the sheet of paper
  // above this layer so its changing color comes only from the folds.
  for(let i=0;i<3;i++){
    const x=49+Math.sin(t*1.28+i*.14)*21+33*i;
    line([x,-10,x+596,1330],'#2c13264f',i===1?9:27);
  }
  for(let i=0;i<28;i++){
    const x=rand()*635,y=rand()*672;
    oval(x+21*Math.sin(t*.71+i),y+47*Math.cos(t*.41+i),1+rand()*2,1+rand()*1.6,'#ffe9ab9d');
  }
  c.restore();
}

export function pageShadow(c:Brush,page:Paper) {
  const p:Point[]=[[0,0],[460,0],[460,300],[0,300]];
  if(page.fold>.1)p.splice(2,0,[460,150]);
  const shape=p.map(([x,y])=>crease(page,x,y)).flat();
  const {fill}=kit(c);
  c.save();c.translate(-16,19);
  fill(shape,'#2f0e22a1');
  c.translate(-11,7);fill(shape,'#43132744');
  c.restore();
}

/** A broken blue flight path, the outline and the vermilion wing. Both
 * changes of grip happen during a real lift between crayon strokes. */
export function drawWing(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=ease(.2,6.62,s);
  boards(c,f,1.22-.12*u,-71+69*u,117-58*u);
  const narrow=!!f.panel;
  const target=narrow?sight(f,1069,'right',82):841;
  const size=(narrow?2.01:2.72)-.29*u;
  const page:Paper={
    x:target+(narrow?94-147*u:118-176*u),
    y:(narrow?326:466)+94*u,size,fold:0,roll:-.123+.14*u};
  const a:Paper={x:page.x-684,y:page.y-227,fold:0,size:1.38,roll:-.39};
  if(f.panel) {
    // Let the eye compare her wing with her father's drawing on the left.
    const width=f.panel.left-f.view[0];
    page.x=f.panel.right+width*(.396-.077*u);
    page.y+=31;
    a.x=f.view[0]+width*(.46-.066*u);
    a.y=248+72*u;
  }
  pageShadow(c,a);foldSheet(c,f.layers[4],a);
  pageShadow(c,page);
  const left=crease(page,17,196);
  hand(c,left,size*.65,.04,1,false,false);
  foldSheet(c,f.layers[6],page);
  hand(c,left,size*.65,.04,1,true,false);
  keeperSleeve(c,left,size*.65,.04,1,false,true);
  const dots=11.999*ease(.42,2.16,s),n=Math.floor(dots);
  const ink=s<2.36?n:s<5.41?12:13;
  const amount=ink===13?ease(5.61,6.67,s):ink===12?ease(2.44,4.85,s):ease(0,.64,dots-n);
  c.save();c.translate(page.x,page.y);c.rotate(page.roll!);c.scale(size,size);c.translate(-230,-150);
  const tip=drawReply(c,ink,amount);
  c.restore();
  if(ink<12){
    const t0=Math.min(1,Math.max(0,(dots-n-.64)/.36));
    tip[0]+=7*t0;tip[1]+=10*(Math.sin((n+1)*.62)-Math.sin(n*.62))*t0;
  }
  const [dx,dy]=track(s,[[0,919,313],[.37,0,0],[2.16,0,0],[2.4,0,0],[4.85,0,0],
    [5.31,843,217],[5.41,857,203],[5.61,0,0],[6.67,0,0],[7.36,848,532]]);
  const [x,y]=crease(page,...tip);
  const lift=reach(s,4.85,5.29,5.41,5.61)+1-ease(0,.37,s)+ease(6.67,7.36,s);
  const angle=-.14+.053*Math.sin(t*3.32)+.057*Math.cos(t*1.78)-.22*lift;
  const press=ink<12?1-ease(.61,.81,dots-n):1-lift;
  write(c,[x+dx,y+dy],1.38-.13*u,angle,press,ink===13);
  if(s>5.41)stick(c,1441,65,1.62,1.221);
  else stick(c,1441,65,1.62,1.221,vermilion);
  glow(c,267,43,351,'#ffcc72',.26);
}
