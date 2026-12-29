import {Pen,ink,offset,V} from '../hearth/brush';
import {bead,ellipse,fleur,gild,metal} from '../airway/brass';
import {cut} from '../citadel/plate';

/** A spring-loaded dog blocks the left train. The contact end dances
 * against the rim under load, then pivots clear once the ropes pull as one.
 * Its arcing motion is mechanically transmitted to the counterweight. */
export function pawl(p:Pen,pressure:number,clear:number,shock:number) {
  const pivot:V=[828,329];
  const theta=-.048*pressure-.72*clear+.026*shock;
  const eye=offset(pivot,-17,56,theta);
  const delta=eye[0]-811;
  const lever=p.bone(eye,[849+delta*.77,456+24*clear]);
  p.line([0,0,lever,0],ink,14);p.line([0,0,lever,0],'#a76532',6);
  p.line([2,-2,lever,-2],'#f3b965',1.3);
  for(let n=0;n<7;n++) {
    const x=lever*(.21+.09*n);
    p.line([x+8,9,x-4,-9],ink,6);
    p.line([x+8,9,x-4,-9],'#8b5428',3.33);
    p.line([x+2,0,x-3,-7],'#f8c375',1.22);
  }
  p.end();
  p.begin(...pivot,1,theta);
  const iron=metal(p,-57,26,'#311f20','#974626','#74432c','#321c22','#703521','#1f131b');
  p.shape('M-40-93L-33-68-4-36 13-22 20-7 21 12 3 33-6 66-32 61-28 33-34 15-30-5-20-13-46-51-56-57-57-69-51-86Z',iron,ink,3.9);
  p.stroke('M-54-63L-51-81-41-89-35-66-5-34 12-17M9 14L-7 35-13 59','#ffbc66',1.97);
  p.stroke('M-52-57L-44-55-21-24M-43-69L-39-59M-30 22L-26 59M-21 28L-18 17','#352124',2);
  p.comb([-52,-61],[-12,-17],[8,-5],15,'#2a1023cc',1.09);
  p.fill([-54,-72,-52,-80,-48,-86,-41,-92,-37,-78,-45,-73],'#c86d2b',ink,1.68);
  for(let i=0;i<15;i++) {
    const x=-53+12*((i*.431)%1),y=-81+(i*13.07)%9;
    p.fill([x,y,x+3,y-1,x,y+3],i%2?'#fcc760':'#712519');
  }
  bead(p,-17,54,7);bead(p,-32,-44,4.4);
  p.end();
  p.begin(...pivot);
  p.oval(0,0,27,27,metal(p,-33,18,'#2e1920','#c37a3b','#713724','#24141c'),ink,3.75);
  p.line(ellipse(0,0,22),'#f8be63',2.11);
  p.oval(0,0,16,16,'#342123',ink,2.32);
  fleur(p,0,0,13);
  p.end();
}

/** Crumbling oxide leaves an almost stationary contact before the first
 * tooth frees. Every fleck has one birth time and a ballistic fall. */
export function rust(p:Pen,t:number,force:number) {
  if(t<-.24||t>2.67)return;
  const dust=new Pen(p.ctx,12609);
  const paths=Array.from({length:3},()=>new Path2D());
  for(let j=0;j<124;j++) {
    const q=t-dust.rnd(-.21,.45);
    const u=dust.rnd(-194,113),v=dust.rnd(-177,55);
    const z=dust.rnd(1,4.51);
    if(q<0||q>1.7)continue;
    const x=780+q*u*force,y=244+q*v+q*q*411;
    const dx=Math.sin(3.12*j+q*u)*z,dy=z*.61+q*5;
    cut(paths[j%3],x,y,x+dx,y+dy);
  }
  p.line(paths[0],'#6e2618',1.81);
  p.line(paths[1],'#ffaf5b',1.18);
  p.line(paths[2],'#d74919',1.43);
}

