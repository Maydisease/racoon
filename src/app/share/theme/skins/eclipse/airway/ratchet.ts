import type {ReelFrame} from '../../../scenery/reel';
import {ease} from '../../../scenery/direction';
import {Pen} from '../hearth/brush';
import {bead,ellipse,pi} from './brass';
import {part} from './parts';

const iron='#170e18', gold='#febb6e';

/** The recess and both bearings sit under the pinion. Once the axle
 * fails the dark, scored socket is left in the same place. */
function seat(p:Pen,f:ReelFrame,phase:number,broken:boolean,light:number) {
  const c=p.ctx;
  p.begin(35,-23);
  const rim=p.grad(-12,-12,11,14,'#2c1320','#d68843','#663321','#301520','#eb9451');
  p.oval(0,0,17.28,17.28,'#261016',iron,1.22);
  p.oval(0,0,16.66,16.66,rim,iron,.57);
  p.oval(0,0,15.52,15.52,'#25111e','#481d24',.53);
  if(!broken){
    part(c,f,'pulley',0,0,.69,-phase*1.86+.07);
  } else {
    p.oval(0,0,14.39,14.39,p.grad(-4,-13,8,14,'#251223','#e38944','#361823'),iron,.78);
    p.oval(0,0,11.74,11.74,'#623421','#e09453',.47);
    p.oval(0,0,9.7,9.7,'#301821',iron,.87);
    for(let j=0;j<13;j++) {
      const q=j*2*pi/13;
      const x=12.98*Math.cos(q),y=12.98*Math.sin(q);
      if(j%3===1)bead(p,x,y,1.15);
      else p.line([x,y,x+.36*Math.cos(q),y+.39*Math.sin(q)],iron,.69);
    }
    p.oval(0,0,8.03,8.03,'#130c17','#f1a454',.76);
    p.oval(1.3,1.9,5.11,4.81,'#251220');
    p.shape('M-6-3L-2-7 2-8 7-3 4-1 5 1 4 4-2 6-5 4-4 1Z',p.wash(-7,5,'#5f2e21','#17111d','#4e241a'),iron,.92);
    p.stroke('M-6-3L-2-7 2-8M2-7L6-3M-6 10L-9 8-10 5','#ffb764',.74);
    p.stroke('M-5 3L-3-2-2 1 1-3M1 2L2-1','#7c3f2f',.61);
  }
  if(light>0){
    c.save();c.globalAlpha*=light;
    p.stroke('M-15 6Q-19-8-7-15M-11-8Q-6-15 2-14M8 12L12 9','#f0eaff',1.39);
    c.restore();
  }
  p.end();
}

/** The copper bonnet is asymmetrical: the front lip sees the lantern
 * while the thin rear edge catches the much colder flash in the clouds. */
export function ratchet(p:Pen,f:ReelFrame,phase:number,turn:number,light:number,fracture:number) {
  const c=p.ctx,age=f.time-fracture;
  const body='M10-30L13-36 29-54 47-53 59-37 57-17 43 6 24 15 18 9Z';
  const metal=p.grad(11,-6,61,-42,'#402029','#c17b40','#663224','#975636','#392031','#613121');
  p.shape(body,metal,iron,2.43);
  p.shape('M12-30L14-36 30-53 46-52 57-37 57-33 45-47 30-48 16-30Z',
    p.wash(-55,-29,'#fbcc71','#ad6131','#3e1a1d'),iron,.8);
  p.stroke('M15-35L30-51 43-50M48-48L55-38M14-27L21 8M25 10L34 3',gold,.67);
  p.clip(body);
  p.stroke('M11-18L26 2 24 7M14-19L29-2 33 3M23-36L31-46 46-45M50-32L58-26','#351622',.63);
  p.stroke('M14-22L26 0M16-16L23-6M28-44L44-43M39-48L42-48','#ffa859',.39);
  p.comb([21,-33],[29,-46],[-2,.14],12,'#411b22',.32);
  p.comb([18,-14],[20,-2],[2,4],7,'#f9ab56',.34);
  p.stroke('M19-16L19-10M21-11L21.6-6M22-9L26-3M48-42L53-39M46-38L48-37M37-49L33-48','#faca78a7',.44);
  p.end();
  for(const [x,y] of [[16,-31],[31,-50],[44,-49],[54,-36],[25,7]])bead(p,x,y,1.97);
  seat(p,f,phase,age>=0,light);
  p.begin(42,0,1,turn);
  p.shape('M-22-21L-16-20-6-13 13-9 21-14 26-4 18 8 6 11 3 22-3 24-8 12-8 4Z',
    p.grad(-11,-21,13,14,'#2a1620','#ec904d','#784024','#301420','#6c3627'),iron,1.86);
  p.stroke('M-19-20L-6-11 14-7 20-11 24-4M-6 13L-2 22 1 21M16 6L21-.4',gold,.93);
  p.shape('M-9-10L10-5 18-9 20-4 16 5 4 6 1 17-4 11-5 2Z',
    p.grad(-3,-12,18,4,'#482025','#ab572c','#542221','#321726'),iron,.84);
  p.stroke('M-7-8L7-4 13-4 17-7M12 3L17-4M-5 8L0 15','#c47a40',.68);
  p.stroke('M-6 18L0 15M-4 21L2 18M-20-19L-10-13M16 1L18-4','#512525',.74);
  p.oval(0,0,7.52,7.52,'#49202a',iron,1.03);
  p.oval(0,0,6.5,6.5,'#1d0e19','#be6933',.71);
  bead(p,0,0,4.84);
  bead(p,14,-1,1.67);
  p.line([-3.04,1.77,2.33,-2.31],'#452024',1.04);
  p.line([-2.89,2.14,.64,-.57],gold,.44);
  p.end();
  if(light>0){
    c.save();c.globalAlpha*=light;
    p.stroke('M-26 0Q-25-24-2-27M7-27L12-25M14-36L29-53 46-52M46-52L53-42M8-16L12-14M16-8L19 1',
      '#f4edff',1.15);
    p.pool(17,-17,71,48,'#e4d6ff4d','#9eacff00');
    c.restore();
  }
  if(age>0&&age<.5) {
    c.save();c.globalAlpha*=1-ease(0,.5,age);
    p.pool(35,-23,22,24,'#ffd6779f','#e4351000');
    c.restore();
  }
}
