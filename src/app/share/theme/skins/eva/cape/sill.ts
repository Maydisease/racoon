import {crop} from '../../../scenery/paint';
import {blink} from '../../../scenery/lens';
import {Brush,Kit,ReelFrame,ease,fract,glow,kit,mix,reach,tau} from '../tram/art';

const lineInk='#2b1824',earth='#a05742',light='#fff0ab',sepia='#633645';

function blossom(b:Kit,x:number,y:number,r:number,n:number) {
  const {ctx,line,fill,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(n*4.37);ctx.scale(r/25,r/25);
  for(let j=0;j<5;j++){
    ctx.rotate(1.25663);
    fill('M0 0Q-19-24-3-26L1-23Q14-26 10-13L4 0Z',n%3?'#f6674c':'#ffb558',sepia,1.44);
    fill('M-3-3L-7-18-2-9 1-19 3-11 8-16 2 0Z','#c8303e');
    line('M-9-19Q-8-26-3-25L1-22',light,2.13);
  }
  oval(0,0,4,3.7,'#833435');
  line([0,-2,-6,-4,-6,-13],'#ffdc61',2.1);
  oval(-6,-13,2.8,2.6,'#fff3a1');
  ctx.restore();
}

function pots(b:Kit,x:number,y:number,h:number) {
  const {ctx,fill,line,oval,rand,wash,stipple}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(h/165,h/165);
  fill([-93,-132,85,-132,58,-9,49,-1,-51,-1,-65,-6],
    wash(-81,0,72,-20,'#e7773c','#a13b2a','#552333','#392037'),lineInk,3.23);
  fill([-107,-152,98,-152,91,-119,-96,-119],
    wash(-101,-121,97,-121,'#ffa851','#a84134','#512334'),lineInk,3.03);
  line([-97,-119,91,-119],'#331730',4.71);
  line([-77,-115,-56,-32,-57,-23],'#ed7443',2.73);
  oval(-4,-153,103,16,sepia,lineInk,3.74);
  oval(-4,-151,91,13,lineInk);
  stipple(-47,-111,96,96,812,'#ffd89742',3.49,-.33);
  for(let j=0;j<32;j++){
    const u=rand(),px=-154+295*u,py=-411+137*Math.abs(u-.47)+211*rand();
    const v=rand()*133-65;
    const stem=new Path2D();
    stem.moveTo(v,-147);stem.quadraticCurveTo(v*.36+px*.64,-225+rand()*33,px,py);
    line(stem,'#282034',4.63);line(stem,'#857738',2.41);
    ctx.save();ctx.translate(px,py);ctx.rotate((rand()-.5)*2.84);
    fill('M0 44Q-63 26-35-32L-21-21Q-9-45 22-42L19-23 31-18Q39 17 0 44Z',
      j%3?'#334738':'#576431',lineInk,2.27);
    line('M0 44Q1 13-13-16M-2 15L19-15M-4 2L-28-6',j%2?'#d4a142':'#94a43b',1.77);
    ctx.restore();
    if(j%2)blossom(b,px,py,19+rand()*13,j);
  }
  ctx.restore();
}

/** The joinery on the room side of the sash. The right half is open. */
export const attic=crop(c=>{
  const b=kit(c,142841);
  const {rect,fill,line,wash,stipple,rand,oval}=b;
  const timber=(x:number,y:number,w:number,h:number,horizontal=false)=>{
    const hue=wash(x,y,x+(horizontal?0:w),y+(horizontal?h:0),'#38192b','#632b2c','#8a4233','#3d202e','#211a29');
    rect(x,y,w,h,hue,lineInk,5.44);
    for(let j=0;j<73;j++){
      const u=x+rand()*w,v=y+rand()*h;
      line([u,v,horizontal?Math.min(x+w,u+rand()*191):u+1,horizontal?v+1:Math.min(y+h,v+rand()*143)],
        j%3?'#1c112657':'#ffac5568',1+rand()*3.1);
    }
    line([x,y+h,x,y,x+w,y],'#ffaf64',4.52);
  };
  for(const x of [-266,1532]){
    rect(x,-289,314,1733,'#3d2435');
    timber(x+201,-281,67,1758);
  }
  timber(19,-271,81,1672);timber(1418,-271,146,1453);
  timber(113,-271,43,1092);timber(1364,-249,49,1104);
  timber(-278,-246,2208,309,true);
  timber(-71,59,1737,52,true);
  timber(-127,815,1961,141,true);
  // The sill is deep enough for a sleeping animal and a geranium.
  const board=[73,784,1468,784,1823,916,-218,916];
  fill(board,wash(0,777,39,916,'#ffbb69','#da7937','#904236','#65323a'),lineInk,4.18);
  line([109,783,1478,783],'#ffe39b',6.31);
  for(let j=0;j<27;j++) {
    const y=794+rand()*112;
    line([-46+rand()*947,y,657+rand()*991,y+1],'#7231357c',rand()*3);
  }
  stipple(-245,791,2091,127,7164,'#ffd48d57',6.11,.002);
  timber(-318,916,2191,73,true);
  rect(-311,986,2176,373,'#301829');
  for(const v of [212,896,1386]){
    oval(v,946,8.42,8.6,'#bb7345',lineInk,2.77);
    line([v-5,949,v+6,943],lineInk,2.35);
  }
  // Cane blinds and the cord hanging down beside them.
  for(let j=0;j<7;j++){
    const y=98+j*11;
    rect(102,y,1331,10,'#985238',lineInk,2.17);
    line([109,y+9,1427,y+9],'#e4974b',1.49);
    for(const x of [163,248,564,925,1237])line([x,y-2,x+2,y+10],lineInk,4.61);
  }
  for(const x of [157,1378]){
    line([x,166,x+8,415],lineInk,3.77);
    oval(x+8,421,8,17,'#dc813c',lineInk,2.19);
    line([x+6,411,x+7,421],light,2.32);
  }
  pots(b,1423,867,176);
},[-255,-232,2092,1581],1.03);

/** Short top fold and two long folds. The free lower edge bellies
 * inward independently of the ribbon holding the curtain. */
export function curtains(c:Brush,t:number,gust:number) {
  const {fill,line,wash}=kit(c);
  for(const side of [-1,1]){
    c.save();c.translate(side===1?83:1471,108);c.scale(side===1?1:-.52,1);
    const k=157+58*Math.sin(t*2.24+side*.5)+102*gust;
    const p=new Path2D();
    p.moveTo(-81,0);p.lineTo(493,0);
    p.bezierCurveTo(457,142,176,254,47,345);
    p.bezierCurveTo(42,412,k+65,506,k+148,628);
    p.quadraticCurveTo(k+55,621,k+22,649);p.quadraticCurveTo(k-51,632,k-75,668);
    p.lineTo(-109,731);p.closePath();
    fill(p,wash(1,16,266,319,'#9f5052','#f79a61','#ffc578','#df7f59'),sepia,3.37);
    for(let i=0;i<6;i++){
      const v=i/5;
      const q=new Path2D();
      q.moveTo(424-74*i,0);q.bezierCurveTo(361-73*i,126,87-i*12,256,21-i*6,334);
      q.bezierCurveTo(21-i*7,439,k-221*v,491,k+99-v*259,634+29*v);
      line(q,i%2?'#723241a6':'#ffe099',12.6+5*v);
    }
    fill([-31,298,71,307,57,355,-19,347],'#af3933',lineInk,3.31);
    line([-27,302,63,311],light,4.32);
    c.restore();
  }
}

function kitty(b:Kit,t:number,look:number,paw:number,eyes:number) {
  const {ctx,oval,fill,line,wash}=b;
  const fur='#fff0c3',patch='#b14125',ink='#3b1d2b';
  oval(4,3,158,19,'#59233894');
  const tail=new Path2D();
  tail.moveTo(71,-31);tail.bezierCurveTo(152,-42,151,48,88,53);
  tail.bezierCurveTo(23,63,17,142,-18+44*Math.sin(t*2.4),106);
  line(tail,lineInk,26);line(tail,'#d06537',20);
  for(let i=0;i<5;i++)line([57+i*11,60-i*2,42+i*11,45-i*2],ink,3.61);
  fill('M-89-5L-79-39Q-102-79-88-133L-80-176-16-185Q11-141 49-126C88-105 131-42 99-4L71 4H-65Z',
    wash(-121,-112,80,-65,'#fff1c5','#ffc580','#d77951','#73334a'),lineInk,3.68);
  fill('M-11-167Q7-137 49-121C78-106 95-83 103-61L82-76Q63-101 55-62L25-72Q39-111-17-135Z',ink);
  fill('M-17-60C-9-119 67-108 71-62L92-31 73-10 25-5 43-22Q-4-23-17-60Z',patch);
  line('M-29-87L-18-40-25-11M15-26Q-39-11-12 4L49 2',sepia,2.86);
  for(let i=0;i<2;i++){
    ctx.save();ctx.translate(-58-i*21,-103);
    ctx.rotate(i===1?paw*1.93:0);
    fill('M-18 1Q-9 44-17 84L-33 89Q-43 102-31 109H6Q19 109 12 89L21 5',
      fur,ink,3.24);
    line('M-29 108Q-34 101-24 96M-16 108Q-20 99-14 96',earth,2.1);
    ctx.restore();
  }
  ctx.save();ctx.translate(-63,-178-18*look);ctx.rotate(.27-.69*look-.17*paw);
  const ear=4*Math.sin(5.1*t)+18*paw;
  fill([-57,-22,-44,-86,-22,-48,18,-55,56+ear,-88,51,-23],ink,lineInk,3.62);
  fill([-43,-42,-42,-71,-29,-52,15,-41,46+ear,-70,41,-31],'#e8795d');
  fill('M-47-44C-21-62 24-57 43-34L55-7 50 21Q15 55-33 39L-56 21-73 17-61 1-66-21Z',
    fur,lineInk,3.32);
  fill('M-53-43Q-39-54-17-52L-30-19-47-11-63-18Z',patch);
  fill('M-14-51Q30-58 49-29L54-3 31 11 15-6Z',ink);
  fill([-71,11,-60,13,-66,19],'#c8524c',ink,1.46);
  line('M-64 19Q-62 26-45 22M-53 10L-94 4M-49 16L-89 21M-49 18L-81 28',ink,1.77);
  ctx.save();ctx.translate(-28,-6);ctx.scale(1,.08+.92*eyes);
  oval(0,0,11.1,12.71,'#e5b938',ink,2.75);
  oval(-4.1,-.63,4,11,ink);oval(-6,-6,2.73,3.1,light);ctx.restore();
  line([-45,-7-6*eyes,-29,-7-7*eyes,-14,-7],ink,2.41);
  line('M-48-44Q-26-56-12-52M-61-23L-59-35',light,3.79);
  ctx.restore();
  line('M-96-139L-65-129-34-135-7-156','#841731',10.2);
  oval(-76,-126,12,13,'#ffaa2f',lineInk,2.21);
  line([-83,-128,-74,-130,-69,-127],light,3.6);
}
export function cat(c:Brush,t:number,s:number,x:number) {
  const awake=ease(.04,.57,s);
  const paw=reach(s,1.54,1.97,2.11,2.75);
  const look=awake-.94*ease(2.4,3.56,s);
  const eyes=awake*(1-blink(s,1.23,2.64,4.26));
  c.save();c.translate(x,853);c.scale(1.33,1.33);
  kitty(kit(c),t,look,paw,eyes);
  c.restore();
}
