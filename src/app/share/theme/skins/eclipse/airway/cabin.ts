import type {Brush} from '../../../scenery/paint';
import {cut,Plate} from '../citadel/plate';
import {bead,ellipse,gild,metal,radial,wear} from './brass';

const iron='#150c17';
const bronze='#9f5736';
const ivory='#ffd186';

/** Ruby glass is confined to the narrow side lights. The uncoloured
 * central panes leave the changing sky behind the passenger visible. */
function sidelight(p:Plate) {
  const c=p.c;
  const rim='M48-91L75-96 75-9 48-6Z';
  p.fill(rim,p.wash(-95,-7,'#241426','#782633','#cc4821','#dd662b','#511e25'),iron,1.1);
  c.save();c.clip(new Path2D(rim));
  const leaf='M63-84Q53-79 53-62V-30Q54-21 62-16Q72-22 72-35V-63Q72-78 63-84Z';
  p.fill(leaf,p.wash(-84,-16,'#542031','#eb6d2f','#ffd26b','#feaa49','#c13926','#631e25'),iron,1.12);
  p.line('M63-81Q55-76 55-62V-32Q55-22 62-18M70-30V-60','#ffbf5d',.81);
  for(let j=0;j<3;j++) {
    const y=-67+j*19.15;
    p.fill([62,y-11,70,y,62,y+10,54,y],j===1?'#ffe38185':'#d33e2893','#63202b',.71);
    p.line([55,y,62,y-10,69,y],'#ffcd71',.53);
    p.fill([62,y-6.8,65.3,y+.36,62,y+5,58.7,y+.36],j===1?'#fffdd7':'#ffc858','#823422',.68);
    bead(p,62,y+9,1.24);
  }
  p.line('M52-28L50-74M73-25V-70','#ffcd579b',.79);
  p.fill([45,-18,72,-71,76,-62,56,-22],'#fff6ba3b');
  p.line([52,-46,70,-80],'#fff6bb9c',.66);
  c.restore();
}

export function carInside(c:Brush) {
  const p=new Plate(c,314369);
  const glass='M-77-99L-49-121 48-121 77-99 74 4 39 21 -41 21 -76 3Z';
  p.fill(glass,p.wash(-102,-7,'#351324e6','#973e2297','#ffa9509a','#ffb659a8','#80282cb7'),iron,2.4);
  c.save();
  c.clip(new Path2D(glass));
  p.fill(glass,radial(p,-2,-57,65,'#ffdfa8cb','#ffb95266','#8f432633','#380f1a67'));
  const lead=new Path2D(),edge=new Path2D();
  for(let i=-5;i<=5;i++){
    const x=i*19;
    for(const d of [-1,1]) {
      cut(lead,x,-96,x+d*64,-13);
      cut(edge,x+.45,-96,x+d*64+.45,-13);
    }
    for(let j=0;j<7;j++){
      const a=x+(j%2)*9.5,b=-96+j*12.32;
      if(Math.abs(a)>45)continue;
      p.fill([a,b-1.11,a+.87,b,a,b+1.08,a-.87,b],'#813328a7');
      if((i+2*j)%3===0)p.fill([a,b,a+9.5,b-12.3,a+19,b,a+9.5,b+12.3],'#fff19626');
    }
  }
  p.line(lead,'#69243477',.49);
  p.line(edge,'#fff1b366',.35);
  p.fill([29,-106,37,-106,-18,-8,-35,-11],'#fff3a521');
  p.fill([39,-105,42,-105,-8,-12,-14,-11],'#fff3a526');
  for(const d of [-1,1]){
    c.save();c.scale(d,1);
    sidelight(p);
    // Glazed transom in front of the lower wainscot.
    p.fill('M31-99L44-95 45-79Q41-82 31-99Z','#471922');
    p.line('M15-97Q37-96 44-72M40-102V-13','#592026b8',1.14);
    p.line('M15-96Q36-94 43-72M41-102V-13','#ffd075',.51);
    p.fill('M0-21H39L73-14V7H0Z',p.wash(-22,0,'#6e2923','#482125','#2a1220'),iron,.73);
    for(let i=0;i<9;i++) {
      const x=1+i*8,y=-21+Math.max(0,x-39)*.21;
      p.line([x,y,x,-5],'#1e1018',.96);
      p.line([x+.66,y,x+.66,-6],bronze,.63);
    }
    p.line('M0-21H39L75-14','#220e19',2.74);
    p.line('M0-21H39L75-14','#e29550',.9);
    p.line('M0-19H39L73-12','#a85635',.64);
    c.restore();
  }
  c.restore();
  wear(p,glass,-76,-110,153,121,208,'#fff5a55a','#79391f32');
  // Floor seams converge to the same vanishing point as the seat.
  const boards='M-77-7L-39-12 39-12 77-6 75 11 -71 12Z';
  p.fill(boards,p.wash(-12,8,'#4f1920','#d8863c','#623224','#331423'),iron,1.63);
  c.save();c.clip(new Path2D(boards));
  for(let i=-8;i<=8;i++){
    const x=i*7;
    p.line([x,-12,x*1.64,9],'#33151a',1);
    p.line([x+.73,-11,x*1.64+.73,8],'#ffbe69',.48);
    for(let j=0;j<4;j++) {
      const u=x+p.rnd(1.32,6.1),v=p.rnd(-10,-4);
      p.line([u,v,u*1.19,v+5],'#8c412a',.4);
    }
  }
  p.line('M-76-6L-39-12 39-12 77-6',ivory,1.16);
  c.restore();
}

/** Champlevé inlay on the outside of the sliding doors. The brass
 * shoulders carry the roof, leaving a clear arch over the rider. */
export function jamb(p:Plate) {
  const pillar=metal(p,45,53,iron,'#723822','#e69b48','#a45a2a','#371622');
  p.fill('M46-91Q46-84 47-78V-33L44-23V-3L53-6 51-74 56-86 54-93Z',pillar,iron,1.21);
  p.line('M48-83V-30L46-20V-6M51-18V-11','#ffc976',.78);
  for(const y of [-81,-77,-30,-26,-13]) {
    p.fill([45,y-1,52,y-1.8,53,y+1,45,y+1.65],bronze,iron,.74);
    p.line([45,y-.3,52,y-1],ivory,.59);
  }
  p.fill('M50-90L76-95 76-72Q73-82 62-82Q54-80 52-68Z',pillar,iron,1.12);
  p.line('M51-77Q59-95 76-84M52-72Q60-92 75-81','#fac56f',1.08);
  p.fill('M53-89L60-90Q57-85 53-82ZM67-91L74-92 74-87Z','#4c2931',iron,.58);
  p.fill('M49-1L50-29Q56-17 62-15Q69-18 75-30L76-9Z',p.wash(-29,-1,'#743225','#351523','#241421'),iron,1.33);
  p.line('M52-22Q62-6 73-23M52-19Q62-3 74-20M53-8L55-13 59-9M67-11L71-16 72-12','#e39247',.77);
  bead(p,62,-10,2.05);
  p.line('M46-84Q42-93 30-94M44-81Q42-88 35-90Q32-90 34-87Q36-86 36-89',iron,1.56);
  p.line('M46-84Q42-93 30-94M44-81Q42-88 35-90','#d78946',.73);
  gild(p,'M76-96V-13',2.43);
}

/** A pair of folding rails. The vertical pickets stay upright as
 * the brass gate turns edge-on and the rider steps through. */
export function gates(p:Plate,closed:number) {
  if(closed<.006)return;
  const c=p.c;
  for(const d of [-1,1]) {
    c.save();c.scale(d,1);
    const z=47-17*closed;
    const h=-40+9.1*closed;
    p.fill([47,-4,47,-40,z,h,z,-2],p.wash(-39,0,'#dd7b2628','#4b152332','#54142162'),iron,.81);
    c.save();c.translate(47,-39);c.transform(-.83*closed,.16*closed,0,1,0,0);
    p.line('M1 6L18 11M0 31L20 35',iron,2.34);
    p.line('M1 6L18 11M0 31L20 35','#e49845',.82);
    p.line('M1 30Q14 24 16 17Q17 12 12 12C8 12 9 20 13 16M18 34Q7 27 5 19C3 12 9 13 8 17Q7 20 6 17',iron,1.72);
    p.line('M1 30Q14 24 16 17Q17 12 12 12C8 12 9 20 13 16M18 34Q7 27 5 19C3 12 9 13 8 17Q7 20 6 17',bronze,1.02);
    p.line('M4 29Q14 24 16 17M17 32L10 26',ivory,.54);
    p.fill([10,21,13,25,10,30,6.9,25],'#be4625',iron,.82);
    p.line([9,25,10.1,22,11,25],ivory,.81);
    c.restore();
    gild(p,[z,h,z,-2],2.11);
    p.line([47,-40,z,h],iron,4.73);
    p.line([47,-40,z,h],bronze,3.12);
    p.line([46,-40.65,z,h-.56],ivory,1.07);
    for(const y of [h+4,-6])p.fill([z-2,y-1,z+1.91,y-1,z+2,y+1,z-2,y+.75],bronze,iron,.86);
    bead(p,z,h,2.14);
    bead(p,47,-40,2.44);
    c.restore();
  }
}
