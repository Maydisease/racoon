import {ink,Pen,pigment} from '../../hearth/brush';
import type {Base} from './performance';
import {eye} from './eyes';
import {veil} from './veil';
import {forelock,hair} from './hair';

const profile='M-46-34C-26-63 21-70 46-47Q58-35 58-19L57-13 60-8 56 2Q57 7 63 15L58 18 56 24 57 28 54 34 55 41 52 46Q51 54 41 60L30 64Q24 66 18 63L-9 52-25 37-33 23Z';
const mahogany='#642928';
const shadow='#482026';

/** Three-quarter view. The same jaw and stubble are painted under the wrap
 * from the first frame, so lowering it reveals the waiting expression. */
export function portrait(p:Pen,g:Base):void {
  const {head,pitch,light,swallow}=g;
  p.begin(...head,1,pitch);
  const rim=pigment('#e0a385','#fff1af',light);
  const lit=pigment('#c28a73','#ffd38c',light);
  const middle=pigment('#8b5148','#d57641',light);
  hair(p,g);
  // A slight rise in the line of the throat just before he can smile.
  p.shape('M-31 9Q-37 44-50 83L-46 132 34 120 21 77 19 38Z',
    p.grad(-31,69,29,64,'#341524','#74312c',middle),ink,2.27);
  p.shape('M-31 21L-16 58 17 78 25 62Z',shadow);
  p.begin(0,75-7.48*swallow);
  p.stroke('M6-1L13 3 18 1M-21-18L-11 4 6 22M13 6L17 4',mahogany,1.65);
  p.stroke('M-12-2L-5 8M11 1L14 2',lit,1.26);
  p.end();
  p.shape(profile,p.grad(-34,-17,54,14,'#4b2530',middle,lit),ink,2.38);
  p.clip(profile);
  p.shape('M-40 23L-36 3-28 25-25 8-20 5-17-18-9-13-7-23 5-12 1-28 13-37 20-22 22-35 33-21 32-35 52-19 79-4 66-72H-50Z','#50202a87');
  p.shape('M-38-8Q-20 14-18 40L-11 36Q16 54 42 59L24 77-32 57Z','#54252b7f');
  p.shape('M11 12Q23 15 31 12L39 19 37 20 30 19Q29 26 21 27L28 21 23 17 16 17Z','#8d34232b');
  p.shape('M-11 22L1 20-4 17 12 18 2 24 9 32-8 27Z','#922b294a');
  p.pool(9,20,24,13,'#db442684','#bd331900');
  p.pool(50,14,11,11,'#db3a2b66','#881b0600');
  p.pool(48,29,31,46,'#ffcd6579','#ff9d5600');
  p.stroke('M49-35L55-23 54-13 57-8 54 3 60 14 57 17 53 24M53 29L51 33 52 41 49 45M49 48Q46 55 38 57',rim,1.72);
  p.comb([-18,10],[-12,31],[8,-8],13,'#61242a8f',.71);
  p.comb([-13,22],[15,17],[3,-4],16,'#74322c8a',.62);
  p.comb([48,16],[55,11],[2.5,-4],5,'#9f393274',.72);
  p.stroke('M-1 17L1 16M4 16L6 15M7 13L9 13M-6-34L-2-38M47 23L49 21',rim,1.14);
  p.stroke('M-19 23L-12 35-4 41M-17 29L-11 36M6 23L3 27M34 22L30 24M45-22L46-16',mahogany,.84);
  // Wrinkles above the bridge move with the brows.
  p.begin(0,-3.35*g.awaken-1.42*g.concern);
  p.stroke('M30-18Q34-16 33-11M38-24L37-19M38-16L36-9M6-27Q16-31 29-28','#64262683',.97);
  p.stroke('M36-18L34-13M18-30L26-30',lit,.91);
  p.end();
  eye(p,g,false);
  p.shape('M31-9L37-12 39-6 39 3 43 11 48 16 43 19 34 17 31 12 35 7Z','#8f3c326f');
  p.shape('M37 14L47 13 50 15 42 19 32 17 33 15Z','#7e32247a');
  p.stroke('M38-7Q39 3 46 10L50 14 47 17 44 18M32 17Q34 15 38 18M52 17L51 18','#572623',1.29);
  p.stroke('M41-4L42 3 47 9M46 11L49 14M41 20L45 19',rim,1.37);
  p.comb([31,9],[35,15],[-3,-1.5],5,'#71302790',.65);
  mouth(p,g,lit);
  stubble(p,g);
  // Wet track is in front of stubble but tucked inside the cheek.
  eye(p,g,true);
  p.end();
  p.shape('M-30 5Q-44-13-50-1Q-56 8-46 16Q-43 27-35 27L-28 22-26 17Z',
    p.grad(-48,8,-26,16,middle,'#994835',lit),ink,1.88);
  p.stroke('M-47 7Q-52-5-44-2Q-36-1-33 8L-31 15M-44 9Q-42 3-35 9L-40 10-37 18M-37 21L-33 20',shadow,1.59);
  p.stroke('M-47 11L-43 18-40 21M-43 1L-39 3M-38 24L-34 23',rim,1.07);
  forelock(p,g);
  veil(p,g);
  p.end();
}

function mouth(p:Pen,g:Base,lit:string):void {
  const {smile,concern,t,swallow,r}=g;
  const jaw=(.51+.32*Math.cos(t*4.5))*r(33.44,34.49,35.67,36.82)
    +.23*r(37.25,38.23,39.1,40.44)+.28*r(44.08,45.27,45.41,47.2);
  const trembling=.83*Math.sin(t*13.3)*r(33.4,34.23,36.45,37.93);
  p.begin(36,34-1.52*swallow+trembling,1,-.04);
  const corner=.9+3*concern-7.84*smile, left=-13.6-4.87*smile;
  const top=-.56+.76*smile, lower=1.04+4.67*jaw;
  const lips=new Path2D();
  lips.moveTo(left,corner);
  lips.quadraticCurveTo(-8,top+1.29,1,top-.16);
  lips.quadraticCurveTo(6,top-.14,11.4,-.33*smile+.2);
  lips.quadraticCurveTo(5,lower+1.47,0,lower);
  lips.quadraticCurveTo(-7,lower+.34,left,corner);
  if(jaw>.05) {
    p.fill(lips,'#672321',ink,1.12);
    p.ctx.save(); p.ctx.clip(lips);
    p.oval(1,-1.63,13,3.28,'#efc689');
    p.oval(2,lower+1.92,8.73,2.81,'#bc5942');
    p.end();
  } else {
    const mouth=new Path2D();
    mouth.moveTo(left,corner);
    mouth.quadraticCurveTo(-2,3*smile-.6,11.65,-.52);
    p.line(mouth,ink,1.66);
  }
  p.line([left-1,corner+.8,left+.26,corner-1,left+2.4,corner-2.1],mahogany,.97);
  p.line([11.6,-1.86,12.93,-.43,12.78,1.04],mahogany,.96);
  p.line([-3,lower+3.4,3,lower+3.8,7,lower+2],lit,1.46);
  p.line([-5,lower+6,-1,lower+7.4,6,lower+5.7],'#733225',.88);
  p.stroke('M-16 2L-12 5M-20-3L-16-9M12-7L14-5','#7d32288a',.78);
  p.end();
}

function stubble(p:Pen,g:Base):void {
  const beard=pigment('#39232d','#782d21',g.light);
  p.shape('M-28 21L-16 25 1 37 11 35 14 46 28 47 37 44 44 47 52 39 56 34 54 63 30 68-6 56-27 38Z','#37222c4c');
  p.comb([-24,22],[-7,37],[-1.3,4],11,beard,.89);
  p.comb([-16,34],[11,48],[-1.6,3],15,'#5b2624cc',.79);
  p.comb([4,41],[19,49],[-.9,2.3],9,'#662225bb',.82);
  p.comb([17,55],[33,60],[-1,4],9,beard,.98);
  p.comb([39,51],[51,41],[.46,2.7],9,beard,.72);
  p.stroke('M-3 41L-4 44M-1 46L-2 48M9 50L8 52M11 53L10 55M16 51L15 54M22 51L22 53M28 50L27 53M33 51L33 53M37 52L36 55M39 56L38 58M41 48L40 50M46 41L45 43',beard,.84);
  p.stroke('M-8 36L-9 38M1 43L0 45M10 46L9 48M20 56L19 58M24 58L24 61M35 56L34 58M39 53L39 54M48 45L47 47',
    pigment('#c48a6c','#ffdc8a',g.light),.76);
  p.comb([26,26],[36,24],[-3.4,2.52],6,'#6d3026a1',.81);
  p.comb([41,24],[47,25],[1.6,1.95],4,'#6d3026a1',.84);
}
