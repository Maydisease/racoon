import {Kit} from '../../tram/art';
import type {Point} from '../../../../scenery/lens';

const ink='#301827',rust='#a0404c';

/** The fingers curl around the hard lip of the bill. The thumb is under
 * it, hidden almost entirely once the fingers close over the top. */
export function liftBill(b:Kit,at:Point,angle:number,tilt:number,open:number,front:boolean) {
  const {ctx,line,fill,mask,wash}=b;
  ctx.save();ctx.translate(...at);ctx.rotate(angle);ctx.scale(-1,1);
  if(!front) {
    ctx.translate(-14,1);ctx.rotate(open*.28);
    fill('M-7 11C-4-4 12-12 26-11L39-9Q60-12 61-5Q63 2 53 5L35 10Q13 21-7 11Z',
      wash(21,-12,19,14,'#e37b5e','#e29364',rust),ink,2.06);
    line('M43-7Q52-8 57-5M29 1L35-3','#ffd299',1.35);
    line('M33-7L36-4 35 1M38-5L39-2M22 8L26 5',rust,.96);
    ctx.restore();return;
  }
  // The arm and the hat turn in different coordinate systems.
  const a=angle+tilt,u=Math.cos(a),v=Math.sin(a);
  const wrist=(x:number,y:number):Point=>[u*x-v*y,v*x+u*y];
  const fingers=[
    [43+12*open,-26-11*open,19,-33-7*open,7.66],
    [49+10*open,-13-3*open,24,-17-4*open,7.45],
    [42+10*open,.31+5*open,22,-1,6.97],
    [30+9*open,12+8*open,17,12+4*open,5.84],
  ];
  const hand=new Path2D();
  hand.moveTo(...wrist(-27.57,-25));
  hand.bezierCurveTo(...wrist(-13.16,-24.88),-1,-36-5*open,19,-40.66-7*open);
  for(const [i,[x,y,k,j,r]] of fingers.entries()){
    if(i>0){
      hand.quadraticCurveTo(k-8.8,j-r+.69,k,j-r);
    }
    hand.bezierCurveTo(k+8.42,j-r,x-2.62,y-r-2.49,x+2.4,y-r+.77);
    hand.bezierCurveTo(x+9.81,y-2.29,x+7.11,y+r+.88,x-2.21,y+r-.24);
    hand.quadraticCurveTo(x-7.3,y+r-.32,k-1.18,j+r);
  }
  hand.bezierCurveTo(9.41,22+5*open,8,29,-2.4,31.02);
  hand.quadraticCurveTo(...wrist(-14.34,24.71),...wrist(-27.57,25));
  ctx.save();ctx.translate(.18,2.81);
  fill(hand,wash(-7,0,46,0,'#26132c00','#26132c26','#26132c56'));ctx.restore();
  fill(hand,wash(...wrist(0,-36),...wrist(0,44),'#ffcc88','#ef8e65','#ef8e65',rust));
  mask(hand,()=>{
    fill('M-18-59H82V19H-4Z',wash(1,-44,17,11,'#ffcf8c','#f39a6a','#ed8d6100'));
    fill([...wrist(-23,12),...wrist(-6,10),2,1,13,2,-1,13,26,9,23,24,...wrist(-14,34)],
      wash(-9,11,2,33,rust+'33',rust+'bf'));
    fill('M-31-21L-9-21 6-23-4-17 5-18-13-10Z','#ffc88187');
    line('M-16-16Q-8-26 8-30M-9-19L2-25M1-6L9-11M-4 10L6 5','#ffd090',1.21);
    line('M-6-15Q-3-20 7-22M-5-8L7-14M-8 11L2 8M6 16L12 13',rust+'ae',1.12);
    line([...wrist(-29,-21),...wrist(-18,-20),-6,-26],'#fff3bd',1.88);
    line([...wrist(-24.2,13),...wrist(-15,12),...wrist(-11,9)],rust+'ad',1.01);
    for(const [i,[x,y,k,j,r]] of fingers.entries()){
      const crease=new Path2D();
      crease.moveTo(k-11.6,j+r+1.63);
      crease.quadraticCurveTo(k-5.13,j+r-2.87,k+1.31,j+r-.72);
      crease.quadraticCurveTo(x-6.23,y+r-.7,x+.02,y+r-.45);
      const shadow=new Path2D(crease);
      shadow.lineTo(x+6,y-.26);shadow.quadraticCurveTo(k+7,j+2.41,k-11.6,j+r+1.63);
      fill(shadow,rust+'83');
      line(crease,wash(k-11,j,k+5,j,rust+'29',rust),.98);
      line([k+2.16,j-r+1.72,k+3.1,j-r+4.89,k+1.91,j-1.21],rust,.97);
      line([k+6,j-r+3,k+6.18,j-r+5],rust,.81);
      line([k-11.42,j-r+2.88,k-5.81,j-r+1.19,k-.91,j-r+1.56],
        i===0?'#fff2c6':'#ffce95',1.38);
      ctx.save();ctx.translate(x-.72,y-.34);
      ctx.rotate(Math.atan2(y-j,x-k));
      ctx.scale(r/7.5,r/7.5);
      fill('M-6.62-4.02Q-.23-5.61 3.19-3.14Q5.18-.96 3.61 2.42Q.23 4.41-5.58 3.77Q-8.41 1-6.62-4.02Z',
        wash(-2,-5,-2,4,'#fff0c2','#ffb788'),rust,.82);
      line('M-5.1-3.13Q.17-4.07 2.56-1.88','#fff8d3',1.2);
      line('M-9.8-3.98L-10.61 .24M-12.2-3.78L-12.58-2.18',rust+'be',.72);
      ctx.restore();
    }
    line('M-21-25Q-12-36 1-39','#fff2b3',1.21);
  });
  line(hand,ink,2.06);
  ctx.restore();
}
