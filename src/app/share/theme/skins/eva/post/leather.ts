import type {Kit} from '../tram/art';

/** Cut from the same patterns for the walk cycle and the closer poses
 * on the cape. The soles touch ground at y=40 on a 1000-unit figure. */
export function shoe(b:Kit,near:boolean,back:boolean) {
  const ink='#251927';
  const {ctx,fill,line,oval,wash}=b;
  if(back) {
    ctx.save();if(!near)ctx.scale(-1,1);
    fill('M-33-9L-26-16 23-13 30-9Q33 1 45 6Q59 15 54 31L22 40-21 38-34 33Z',
      wash(-32,-9,43,19,'#331f2e','#69392d','#ae643d'),ink,4);
    fill('M-29-6Q0 4 23-10L25 5Q35 19 29 33L-27 31Z','#512c2e');
    line('M-30-5Q-4 3 23-9L28-3M-22 27L-19 6Q-1 10 16 4L19 29','#b97751',2.23);
    line('M-31 32Q5 43 32 33L52 28','#151322',8.21);
    line('M-30 29Q5 39 31 30L49 24','#b69b8a',3.1);
    line('M31-3Q46 12 52 13M3 4L20 1','#ffa879',2.75);
    ctx.restore();
  }else {
    fill('M-34 28L-33-8Q-32-17-24-13Q-3-2 14-12L22-13Q33-1 46 4L66 10Q81 15 81 29L73 35 48 39-24 37Z',
      wash(-21,26,54,-12,near?'#311f2b':'#201b29',near?'#69392d':'#362432',near?'#ae633e':'#704143'),ink,4.7);
    fill('M-27-8Q-9 4 12-7L30 4 14 9-2 6-20 11-27 18Z',near?'#ad7149':'#81514b');
    fill('M31 15L40 9 66 13 78 23Q58 19 42 24L24 29Z','#28182796');
    line('M-30 21L-21 12-6 11M-8 25Q17 23 26 1M52 12Q43 17 41 30','#271824',2.2);
    line('M-31 30L-16 34 48 36 71 33 79 30','#151321',8.46);
    line('M-31 27L-15 31 48 33 70 30 78 27M19-6L11 3M27-1L20 8M36 4L29 12',
      near?'#dcb8a0':'#927b78',3.09);
    line('M13-9L19-10 34 1M48 7L65 12 74 17',near?'#ffce88':'#c88a67',3.31);
    oval(-23,0,2.61,2.54,'#d5a15d',ink,1.32);
  }
}

export function satchel(b:Kit,back:boolean,swing:number,rain=false) {
  const ink='#342235',shade=rain?'#887186':'#c99171';
  const {ctx,fill,line,oval,wash,rounded}=b;
  const x=back?-72:-40;
  // The strap remains attached to the shoulder when he bows. The leather
  // case hangs under gravity and continues to swing after his body stops.
  const q=new Path2D();
  q.moveTo(back?73:47,-268);
  q.bezierCurveTo(back?32:21,-184,x+31,-116,x,-4);
  line(q,ink,25.43);
  line(q,'#92542d',19.47);
  line(q,'#bf7841',10.83);
  ctx.save();ctx.translate(-5,-1);
  line(q,'#ffe099',2.18);
  ctx.restore();
  ctx.save();ctx.translate(back?22:11,-163);ctx.rotate(back?.509:.34);
  rounded(-13,-5,26,25,4,'#aa6c37','#573442',3.3);
  rounded(-10,1,20,12,2,'#784129','#f7be61',3.2);
  line('M-9 7L9 7M-11-4L8-4','#ffdc80',2.14);
  ctx.restore();
  ctx.save();ctx.translate(x,-15);
  ctx.rotate(swing);
  fill('M-61-9L-63-24Q-61-40-46-42L-14-41Q-6-39-5-29L-4-8Z','#ab5c27',ink,3.65);
  fill('M-52-12L-54-26Q-51-32-43-32L-16-31-13-13Z',shade,ink,2.31);
  rounded(-75,-14,145,144,19,wash(-75,-8,64,116,'#875023','#c4791e','#ffc835'),ink,5.64);
  fill('M-68 12L-43 8-28 118-63 113Z','#823d20','#5c3230',3.07);
  line('M-65 33L-56 43-48 33-48 75-39 109M-64 103L-49 114','#cc7627',2.93);
  fill('M-44-15L52-15Q75-15 75 1L69 51Q65 75 42 75H-15Q-34 74-37 56Z',
    rain?wash(-32,-13,64,69,'#804530','#cd8924','#efac31'):
      wash(-32,-13,64,69,'#db731a','#ffae24','#ffca3e'),'#713524',4.52);
  line('M-35-6L50-6Q67-6 66 13M-31 43L-26 57Q-23 65-13 65L46 64Q59 62 59 53M62 74L59 103','#ffdd78',3.56);
  line('M-24 70L-21 109Q-21 120-7 120L50 118 58 113M-13-8L19-8','#aa5b25',2.17);
  line('M-65-4Q-60-9-50-9M58-12Q71-9 71 4M-14 126L43 124 59 119','#ffe38a',3.14);
  rounded(10,52,21,56,5,'#9f5225','#59272a',3.2);
  rounded(6,59,29,21,4,'#ffd565','#592823',3.31);
  oval(20,69,4.1,4.21,'#a14b1e','#6c311f',1.7);
  oval(20,96,2.1,2.1,'#48242b');
  line('M9 63L26 63M14 87L14 98 18 102M-18 105L2 105M43 104L58 103','#ffde82',2.71);
  line('M42 15L38 21 49 17M-19 30L-13 22 1 21M-11 100L-9 95M39 95L42 92','#d27120',1.84);
  ctx.restore();
}
