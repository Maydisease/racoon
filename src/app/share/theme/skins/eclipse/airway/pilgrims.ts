import type {Brush} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {bead,ellipse,fleur,gild,metal,wear} from './brass';

const night='#1c1124', bronze='#985027', edge='#ffcf74', ray='#fff3b9';

/** Against the light only a few things read: a stooped head, a heavy coat
 * gathering around the handrail and the catch of light on a raised wrist. */
function pilgrim(p:Plate,x:number,y:number,z:number,facing:number,wave:boolean) {
  const c=p.c;
  c.save();c.translate(x,y);c.scale(facing*z,z);
  p.fill('M-15 8L-12-25Q-10-39 1-41L8-37 12-26 13 6Z',night);
  p.fill('M-11-42Q-11-56 0-57Q7-57 9-50L12-46 9-45 7-39 1-39-1-34-11-36Z',night);
  p.line('M-8-54Q2-61 8-51L12-46 9-46 8-42M3-35L8-31',edge,1.66);
  p.fill('M-14-34Q-9-40 6-36L9-33-7-31-14-20Z',bronze);
  p.line('M-10-32L-5-29-9-16-7-7M-5-30L0-22 0-18','#6f3e45',1.6);
  if(wave){
    p.fill('M1-27L5-34 14-36 20-47 18-53 20-61 21-54 26-63 29-55 28-49 21-31 8-23Z',night);
    p.line([10,-36,15,-37,19,-47,17,-53],edge,1.56);
  }else p.line([6,-31,13,-20,22,-16],night,7);
  c.restore();
}

/** Three ears on unbleached linen, picked out in a faded red madder dye.
 * This is the baker's sail. The little iron pilot boat has no sail. */
function baker(p:Plate) {
  const c=p.c;
  const sail='M-84-139L42-161Q77-111 45-63Q-9-56-85-50Q-51-96-84-139Z';
  p.fill(sail,metal(p,-90,63,'#934134','#ffae4a','#ffe6a4','#ffcc72','#bf5629'),night,2.66);
  c.save();c.clip(new Path2D(sail));
  for(let i=-4;i<5;i++) {
    const x=i*18-10;
    p.line([x,-160,x+12,-133,x+17,-110,x+15,-79,x-5,-46],'#ae481fa8',1.22);
    p.line([x+2,-160,x+15,-133,x+19,-110,x+17,-79,x-2,-46],ray,1.74);
  }
  p.fill('M-93-148L39-166Q80-103 46-60L-93-45-78-57 42-70Q66-111 36-147L-91-126Z','#a22b28');
  p.fill('M-60-151L-42-146Q-13-102-24-46L-73-48Q-29-99-60-151Z','#ffbe5963');
  p.fill('M20-158Q49-105 28-60L46-60Q69-118 20-158','#af3a284d');
  for(let i=-1;i<=1;i++) {
    c.save();
    c.translate(-9,-72);c.rotate(i*.44);
    const length=i===0?63:50;
    p.line([0,1,0,-length+5],'#8d2323',2.1);
    for(let n=0;n<5;n++)for(const s of [-1,1]){
      const y=n*6-length;
      p.fill([0,y+10,s*6,y+6,s*8,y-1,s*3,y+2,0,y+6],'#97282a');
    }
    c.restore();
  }
  p.line('M-29-85Q-12-78 14-89M-32-80Q-6-83 15-76',bronze,2);
  wear(p,sail,-77,-155,141,109,450,'#fff6aea4','#64211670');
  c.restore();
  gild(p,'M-104-139L55-165 M-84-50L54-63',3.15,edge);
  p.line('M-93-155L-99-104-117-24 M48-164L82-124 112-84M47-147L60-83 80-44',night,1.66);
  p.line('M54-133L72-118 93-72M-104-124L-114-72',edge,1.57);
  pilgrim(p,-34,-18,.79,-1,false);pilgrim(p,9,-17,.63,1,true);
  pilgrim(p,68,-28,.84,-1,false);
}

function sanctuary(p:Plate) {
  const top='M-91-82L-71-96Q-44-101-22-115L-6-138 12-116Q30-105 46-99L75-91 86-69Q-21-50-91-82Z';
  const body='M-85-80Q-18-67 77-76L79-16-83-9Z';
  p.fill(body,p.wash(-68,-23,'#52202b','#b34623','#f66918'),night,3.6);
  for(let i=-3;i<=3;i++){
    const x=i*22-5,y=-63-.0018*x*x;
    const pane=[x-9,-15,x-9,y+14,x-6,y+6,x,y,x+6,y+6,x+9,y+14,x+9,-15];
    p.fill(pane,p.wash(y,-21,bronze,'#f48623','#ffec81','#ffc237'),night,2.67);
    p.line([x,y+3,x,-17],bronze,1.51);
    p.line([x-7,y+13,x,y+19,x+7,y+13],'#873624',2);
    p.line([x+2,y+20,x+2,-25],ray,1.67);
  }
  pilgrim(p,-51,-23,.61,1,true);
  pilgrim(p,-28,-20,.56,-1,false);
  pilgrim(p,33,-18,.65,1,false);
  p.fill(top,p.wash(-139,-60,'#643449','#273149','#141329','#382238'),night,2);
  p.c.save();p.c.clip(new Path2D(top));
  for(let x=-89;x<88;x+=13){
    p.line([-6+x*.21,-125,x*.66,-91,x,-60],'#637283',1.98);
    p.line([x*.66-2,-91,x-2,-60],'#160d20',2.1);
  }
  wear(p,top,-85,-127,156,79,290);
  p.c.restore();
  for(const s of [-1,1]) {
    p.c.save();p.c.scale(s,1);
    gild(p,'M-6-135Q25-103 70-93L85-81 M-6-131Q-4-101 47-63 M67-68L69-14',2.26,edge);
    p.c.restore();
  }
  gild(p,'M-94-80Q-26-57 84-72 M-88-77Q-26-49 83-69 M-6-121L-6-155',3.3,edge);
  p.fill(ellipse(-6,-93,16,22),'#bd461d',night,2.2);
  p.line(ellipse(-6,-93,14,20),edge,2);
  fleur(p,-6,-91,13);bead(p,-6,-153,3.69);
}

export function company(c:Brush,galley:boolean) {
  const p=new Plate(c,12299);
  gild(p,'M-115-33L-93-159 M-93-158L-91-26',2.6);
  if(galley){
    gild(p,[47,-169,50,-21],3.31);
    baker(p);
  } else sanctuary(p);
  for(const [x,h] of [[-93,166],[47,170]]){
    if(x>0&&!galley)break;
    p.fill([x-4,-h,x,-h-10,x+4,-h,x,-h+8],bronze,night,1.46);
    bead(p,x,-h,3.5);
  }
  const bolts=new Path2D();
  for(let i=0;i<16;i++){
    const x=-99+i*13,y=-23-x*x*.00124;
    cut(bolts,x,y,x-1,y+10);
  }
  p.line(bolts,edge,1.7);
  p.line('M-115-43Q-25-17 110-43 M-103-35Q-25-11 110-35',night,2);
  p.line('M-106-42Q-25-19 105-42',edge,1.22);
}
