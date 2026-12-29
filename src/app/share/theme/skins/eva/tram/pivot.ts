import {Brush,kit,tau} from './art';

/** Reverse three-quarter drawing for the few frames in which he pivots
 * on the left heel. The long strap is slack a moment after he turns. */
export function pivot(c:Brush,x:number,y:number,h:number,u:number) {
  const {fill,line,wash,oval,rounded}=kit(c);
  const q=Math.cos(Math.PI*u),w=Math.sin(Math.PI*u);
  const blue='#19263f',ink='#271e30',skin='#ef9f68',cloth='#ffefc6';
  c.save();c.translate(x,y);c.scale(h/200,h/200);
  for(const s of [1,-1]) {
    const heel=s*(12+4*q);
    const a=4+s*8;
    const lift=s===1?-11*w:0;
    const knee=s*(12+7*w)-12*q;
    line([a,-103,knee,-61,heel,-12+lift],ink,19);
    line([a,-103,knee,-61,heel,-12+lift],blue,16);
    line([a+5,-93,knee+5,-61,heel+4,-18+lift],'#3b4260',3.4);
    fill([heel-9,-17+lift,heel+8,-16+lift,heel+9,-7+lift,heel-15*q+8,-5+lift,
      heel-15*q+8,lift,heel-15*q-9,lift,heel-9,-6+lift],'#703b34',ink,1.63);
    line([heel-7,-4+lift,heel-15*q+5,-3+lift],'#c79762',2.13);
  }
  const a=-13*q;
  c.translate(a,-98);
  for(const s of [1,-1]) {
    const wrist=s*(27+9*w)+11*q;
    const elbow=s*(25+8*w);
    line([s*16,-42,elbow,-17,wrist,13],ink,10.6);
    line([s*16,-42,elbow,-17,wrist,13],skin,8.3);
    oval(wrist,14,4.06,7.38,skin,ink,1.17);
    fill([s*9,-55,s*21,-52,s*26,-42,elbow+s*3,-26,elbow-s*9,-24,s*9,-31],
      cloth,ink,1.74);
  }
  fill('M-15-53L-4-62 16-55 18-37 14-27 21 9 14 18 1 13-14 14-28 7-18-20-21-36Z',
    wash(-19,-43,13,5,'#f8c893',cloth,'#fce5ae'),ink,1.79);
  fill('M-18-24L-4-36-9-17-2-7-13 11-25 5Z','#c48d69');
  line('M-17-41L-3-36 16-46M-13 5L6 1 18 8','#996450',1.77);
  const sx=-16*Math.sin(Math.PI*(u-.45));
  line([-sx,-52,sx,14],ink,7.33);
  line([-sx,-52,sx,14],'#bc7035',4.52);
  c.save();c.translate(sx,8);c.rotate(.29*q);
  rounded(-14,-14,28,27,4,'#e8901e',ink,1.62);
  rounded(-13,-12,26,16,3,'#ffb629',ink,1.27);
  rounded(-1,0,5,9,1,'#a75922',ink,.8);
  c.restore();
  c.translate(-7*q,-75);
  oval(0,0,17,21,skin,ink,1.81);
  const side=q>0?-1:1;
  if(Math.abs(q)>.38){
    fill([side*12,-8,side*21,4,side*13,10],skin,ink,1.32);
    oval(side*15,-1,2,2.39,blue);
  }
  fill('M-15-5L-17-17 12-18 17-7 15 8 4 18-11 15-17 7Z',blue,ink,1.73);
  for(let i=0;i<17;i++){
    const f=i/17*tau,dx=Math.sin(f),dy=-Math.cos(f);
    const tip=21+Math.sin(2.77*i+u*2.1)*3.37;
    fill([dx*12,dy*13,dx*tip+4*Math.sin(f*3),dy*tip-6,dx*15+dy*6,dy*15-dx*5],
      ink);
  }
  line('M-18-11L-15-19-6-16-2-23M11-21L16-15','#547181',1.69);
  c.restore();
}
