import {Kit} from './art';
import {watchFace} from '../post/watch';

/** Looking at the back of the hand. The thumb hooks behind the load,
 * the fingers fold over its seam, from the little finger inwards. */
export function wrist(b:Kit,near:boolean,rain:boolean,hold:number,load:()=>void) {
  const {ctx,fill,line,wash,oval}=b;
  const ink='#402235',shade=near?rain?'#875666':'#bc5a40':'#943f3d';
  const base=near?rain?'#c78b75':'#f9a872':'#c46a4e';
  const light=near?rain?'#f1b585':'#ffda93':'#ffa069';
  const bone=near?rain?'#f5ccaf':'#fff2c1':'#fbb678';
  const outside=wash(-4,6,4,3,shade,base,light);
  fill('M-3.18-4.8L3.04-4.7 3.11-.78Q5 1.11 5.31 3.47L5.51 6.2 4.41 7.41 1 8.21-2.46 7.72-4.3 6.38Q-5 3.27-3.09.65Z',
    outside,ink,.73);
  fill('M-3.27-.51L3.03-.42 1.61 1.5 .3 1.08-1.8 3.6-2.47 6.8-4.1 5.62Z',shade+'ad');
  ctx.save();
  ctx.translate(3.06,1.23);ctx.rotate(-.39+.56*hold);
  fill('M.13-.48Q1.9-.18 2.45 1.36L3.1 4.39Q3.28 5.92 2.5 6.08Q1.41 6.09 1 4.87L.27 3.31-.2 2.37Z',base,ink,.62);
  line('M1.1-.03L2.03 1.42 2.2 2.27M2.41 3.41L2.72 4.81',bone,.51);
  ctx.restore();
  load();
  const splay=1-hold;
  fill('M-4.33 3.9Q-3.9 1.33-3.1-.22L2.73-.52Q4.58.6 4.52 3.79L3.76 6.43-.94 7.21-3.81 6.11Z',outside);
  line('M-3.31.27L-4.21 2.93-4.22 4.9M3.28.32Q4.2 1.93 4.19 3.26',ink,.58);
  if(!near){
    fill('M-3.14-5.9L2.94-5.9 2.85-2.4-3.01-2Z',base);
    line('M-3.28-5.82L-3.04-1.4M3.02-6.2L2.97-.63',ink,.54);
  }
  line('M-.72 2.1L-.36 3.48M1.76 1.7L1.39 3.92M-2.76 2.74L-2.5 4.19',shade,.31);
  line('M2.49.74L3.24 1.63 3.5 3.27',bone,.48);
  // Each fingertip curls towards the palm at its own rate. The hanging
  // fingertips are longest in the centre, with the knuckles on an arc.
  for(let i=0;i<4;i++) {
    const k=hold*hold*(1.1-.035*i);
    const x=-3.25+i*2.12,y=4.13+Math.abs(i-1.68)*.37;
    const len=[4.87,6.02,6.31,5.7][i]*(1-.48*k);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate((1.87-i)*.119*splay+.067*hold);
    const flex=(i-1.5)*.19*splay-.19*hold;
    const elbow=len*.52;
    const finger=new Path2D();
    finger.moveTo(-1,-.03);
    finger.quadraticCurveTo(-1.27,elbow*.73,-.99,elbow);
    finger.lineTo(-.83+flex,len-.69);
    finger.bezierCurveTo(-.69+flex,len+.23,.34+flex,len+.31,.66+flex,len-.17);
    finger.lineTo(1+flex,elbow+.37);
    finger.quadraticCurveTo(1.28,elbow*.52,.98,.02);
    fill(finger,wash(0,0,0,len,light,base,hold>.45?shade:base),ink,.46);
    line('M-.92.06Q-.18-.49.86-.03',bone,.34);
    line([-.69,elbow+.18,.12,elbow+.12],shade,.26);
    if(k<.66)oval(flex+.14,len-.91,.47,.63,light);
    if(i===3)line([.7,.47,.81,elbow,.51+flex,len-.81],bone,.36);
    ctx.restore();
  }
  if(!near)return;
  fill('M-3.87-8.29L3.77-8.47 3.48-3.22Q-.27-1.84-3.55-3.12Z','#713329',ink,.53);
  line('M-3.58-7.52L3.59-7.71M-3.18-3.51Q.41-2.52 3.13-3.68','#df8d4d',.49);
  watchFace(b,.41,-5.54,2.84,-.074);
}
