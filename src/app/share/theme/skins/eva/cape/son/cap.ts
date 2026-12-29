import {Brush,Kit,kit} from '../../tram/art';
import {rot,vec} from '../keeper/motion';
import {SonPoint,capWidth,visor} from './motion';

const ink='#10172e',teal='#346e85',sun='#fff0ac',brass='#db9035';

function wings(b:Kit,x:number,y:number,ratio:number) {
  const {ctx,fill,line,wash}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(-.075);ctx.scale(ratio,1);
  // Ridged, cast brass brooch. The small recessed triangle is the inner
  // fold of the same paper aircraft the children pass between them.
  fill('M-26-8L26-12 4 13-2 5-11 9-14 1Z',
    wash(-13,-13,8,10,'#ecad42','#fff6bd','#d38126'),'#482d30',2.02);
  fill('M-14 0L23-11-4 4-11 8Z','#8c4b25');
  fill('M-9 5L-7 1 13-7Z','#ffcf64');
  line('M-23-7L23-11 5 10M-1 3L14-6',sun,1.63);
  line('M-25-2L-17 3M-25 3L-16 8M-22 10L-17 12',brass,2.37);
  line('M-25-3L-17 2M-25 2L-16 7',sun,1.02);
  ctx.restore();
}

function wool(b:Kit,back:boolean) {
  const {ctx,fill,line,wash,oval,mask}=b;
  const end=back?125:149;
  const edge=new Path2D();
  edge.moveTo(17,20);
  edge.bezierCurveTo(69,11,end-21,20,end-2,36);
  edge.quadraticCurveTo(end+1,41,end-7,43);
  edge.bezierCurveTo(107,53,52,44,14,36);
  fill(edge,wash(34,22,132,43,'#1a1b32','#0e182b','#38445b'),ink,3.32);
  mask(edge,()=>{
    fill([21,38,63,39,end-10,30,end,44,83,50,27,47],'#14172c');
    line([57,44,103,46,end-15,41,end-7,38],'#bb8352',2.15);
    line([end-24,27,end-8,33,end-5,36],'#d1c499',2.42);
  });
  const band='M-94-1Q-14-12 76-4L96 25Q93 35 86 37C31 44-44 40-90 50Z';
  fill(band,wash(-88,4,95,27,'#15223f','#223958','#22486c','#356478'),ink,3.53);
  mask(band,()=>{
    fill('M-94 3Q-10-6 93 4L96 19Q-23 12-95 33Z','#131d36');
    line('M-90 35Q-34 23 96 28','#8a5d3c',8.42);
    line('M-90 34Q-34 22 96 27','#ce974f',4.51);
    line('M-83 31Q-30 20 92 25',sun,1.17);
    line('M-86 46Q-28 37 91 34','#4f7795',1.89);
    if(back){
      fill('M-92 16L-76 21-74 41-90 46Z M9 14L22 11 25 38 13 39Z',teal,ink,1.98);
      line('M-72 25L-22 19 7 20 9 33-29 33-74 38Z','#1a1b31',2.21);
      fill('M-68 27L-21 22 6 22 6 31-70 36Z','#77402e');
      for(let i=0;i<4;i++)oval(-49+9*i,29-i*.65,1.61,1.53,'#2f1a29');
      b.rounded(-20,19,20,16,2.41,'#171b2f',brass,2.71);
      line('M-17 18L-3 18M-17 26L-6 26',sun,1.55);
    }
  });
  const button=back?64:3;
  oval(button,26,9.33,9.02,'#7e4420',ink,1.72);
  oval(button,24,7.13,7.41,wash(0,17,0,31,sun,brass,'#94572b'),'#562d22',1.45);
  line([button-4,21,button,19,button+2,20],sun,1.77);
  line([button-3,25,button+3,23],ink,1.33);
  // Shallow crown, dipped above the ear and pinched just above the badge.
  const crown='M-89 27Q-103 17-100 3L-94-3Q-101-21-79-32C-69-45-33-52 6-51Q34-57 59-55L84-51Q98-54 106-37Q113-29 107-14L97-5Q99 10 86 16Q46 11 2 13Q-64 15-89 27Z';
  fill(crown,wash(-92,19,96,-41,'#163453','#205277','#337b97','#60a4ac'),ink,3.87);
  mask(crown,()=>{
    fill('M-101-12L-60-28-30-37-57-20-25-20-43-9-9-18 53-22 5-12-65 6-22 6-12 11 19 8 92 11 79 20-90 36-102 15Z','#142a4ba7');
    fill('M-82-35L-42-35 12-49 48-49 66-36 72-46 96-42 106-33 80-54 67-58 16-59-38-53Z','#82bab2');
    fill('M-82-2Q-58-19-30-23L-55-20-62-21Z M77-41L104-32 100-42 90-49Z','#86bdb9');
    line('M-86 20Q-30 6 89 10M-92 17Q-45 4 31 5M-95-2Q-82-8-75-16M95-6L91 3 82 6','#14304e',1.97);
    line('M-69-30Q-40-48 12-45M29-50Q63-55 85-48M94-47L102-39 106-29','#f9dfaa',2.85);
    line('M-64 9Q-55-10-23-32L10-49M-44-5Q-23-16-3-19M-24-24Q-15-33 9-42M67-47Q84-34 86-13','#163b5d',1.66);
    line('M-61 10Q-48-13-20-31L13-48M-56 11L-37 8M90-36L94-23 92-12','#9cbeb3',1.18);
    for(let i=0;i<19;i++){
      const x=-71+i*8.47,y=7.5-.086*x+.00091*x*x;
      line([x,y,x+3.8,y-.5],'#90b4a9',.97);
    }
    for(let i=0;i<2;i++){
      const x=-36+12*i,y=-12-i*3;
      oval(x,y,2.55,2.37,'#101933','#658c96',1.05);
    }
    line('M-91 8L-83 3-74 2M-66-28L-61-25-54-26M10-39L18-40M5-37L12-37M98-21L100-26','#7aa9ad',1.28);
    b.stipple(-88,-50,185,71,241,'#aee1d424',2.37,-.19);
  });
  ctx.save();ctx.translate(10,-51);ctx.rotate(-.09);
  oval(0,0,9.51,3.66,'#274c66',ink,1.73);
  line('M-5-2L3-3 6-2','#decea5',1.9);
  ctx.restore();
  wings(b,back?83:51,-15,back?.482:.936);
}

/** An independent prop, anchored at the centre of the soft crown. Rotation
 * is the local pitch before mirroring. The returned point touches the bill. */
export function sonCap(ctx:Brush,x:number,y:number,width:number,rotation=0,facing:1|-1=1,back=false):SonPoint {
  const s=width/capWidth;
  ctx.save();ctx.translate(x,y);ctx.scale(s*facing,s);ctx.rotate(rotation);
  wool(kit(ctx),back);
  ctx.restore();
  const p=rot(visor(back),rotation);
  return {...vec(x+p.x*s*facing,y+p.y*s),angle:Math.atan2(Math.sin(rotation),facing*Math.cos(rotation))};
}
