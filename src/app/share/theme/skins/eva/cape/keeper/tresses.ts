import {Kit, ease, mix, tau} from '../../tram/art';
import {Model, XY, add, angle, dist, polar, rot, vec} from './motion';

const outline='#121426',hair='#221b2a',plait='#362333',soft='#593039';
const navy='#242238',blue='#414059',bronze='#a04e39',reflect='#efa967';

/** A twelve-part plait. The root follows the nape; the travelling wave
 * and the delay of the tip are sampled analytically, including while seeking. */
export function braid(b:Kit,m:Model) {
  const {ctx,line,fill,wash}=b;
  const t=m.t;
  const q=tau*m.phase;
  const n=12;
  const root=add(m.skull,rot(m.back?vec(-32-19*m.turn,39):vec(-59-9*m.turn,31),m.pitch));
  const path:XY[]=[root];
  for(let j=0;j<n;j++){
    const u=j/n;
    const drag=m.wind*.92+m.motion*.63;
    const rise=Math.sin(2.41*t-3.6*u+.39)*(.09+.33*u)*m.wind;
    const swing=.15*Math.sin(4.16*t-4.9*u+.24)+.29*m.motion*Math.sin(q-2.46*u-.67);
    const rootCurve=.39*Math.exp(-7*u);
    const a=1.87+.87*Math.tanh(.92*drag)+rootCurve+rise+swing+.06*Math.cos(5*u+t);
    path.push(add(path[j],polar(22.31-3.23*u,a)));
  }
  // Tied-off end, with the last three locks free to flutter beyond the band.
  const tip=path[n];
  const last=angle(path[n-1],tip)-Math.PI/2;
  ctx.save();ctx.translate(tip.x,tip.y);
  ctx.rotate(last+.13*Math.sin(t*5.13)*m.wind);
  fill('M-10-8Q-24 22-17 41Q-12 31-8 33L-8 53Q1 45 4 28L11 44Q18 34 13 16L21 25Q17 7 6-4Z',
    hair,outline,2.85);
  fill('M-2-3Q-10 11-9 34L-4 25-3 39Q4 28 6 8L10 19 10 5Z',soft);
  line('M-2 1L-6 19M7 2Q11 9 11 25M-12 9L-15 23',bronze,1.71);
  line('M-17 15Q-19 25-17 35',reflect,1.62);
  ctx.restore();
  // Slightly oblique interlocking sections and a broken strip of reflected
  // sunset distinguish the weave from a string of round beads.
  for(let j=n-1;j>=0;j--){
    const a=path[j],c=path[j+1];
    const side=j%2===0?1:-1;
    const z=1-.39*j/n;
    ctx.save();ctx.translate(a.x,a.y);ctx.rotate(angle(a,c)-Math.PI/2);
    ctx.scale(z*side,dist(a,c)/23);
    fill('M-21-12Q-27 7-19 17L-11 26Q2 30 14 33L19 25Q26 15 22 2L14-10Z',
      navy,outline,2.82);
    fill('M-19-9Q-21 9-9 16Q8 21 14 33L20 23Q24 16 14 8Q6 1-5 1L-7-9Z',
      wash(-13,2,17,17,soft,plait,hair),outline,1.72);
    fill('M-18-3Q-12 7 2 9L-3 6Q9 8 16 19L9 14 9 18Q-9 16-18 6Z',side===1?soft:blue);
    line('M-15 2Q-11 7 0 10M7 13L13 19M-13 21L-4 24',
      side===1?bronze:'#615064',1.24);
    const edge=side===1?'M-20-4Q-23 5-18 12':'M20 3Q24 12 21 19';
    line(edge,side===1?reflect:'#b06b4e',1.38);
    line('M-15-6Q-12 2-4 5M2 7Q13 12 17 23M-14 12Q-4 18 1 20M14 27L17 22',
      side===1?'#a5533f':'#71647f',.74);
    line('M-17 3Q-15 11-6 13M-11 15L-6 17M11 11Q18 15 21 20',outline,.81);
    line('M-13-.13Q-10 4-7 5M-1 8L2 9',side===1?'#ffbd79':'#958299',.71);
    ctx.restore();
    if(j===2||j===7){
      const fly=new Path2D();
      fly.moveTo(a.x,a.y);
      fly.quadraticCurveTo(c.x-26,c.y-34,c.x-22,c.y+17);
      line(fly,hair,1.58);
    }
  }
  ctx.save();ctx.translate(tip.x,tip.y);ctx.rotate(last);
  fill('M-16-5Q-3-10 16-5L15 5Q1 9-17 5Z','#c92c26',outline,2.26);
  line('M-16-4Q-5-8 12-4M-13 4L-4 5','#ffb259',1.9);
  b.oval(-11,-1,5.3,5.8,'#ffb32f',outline,1.54);b.oval(-12,-2,2.09,2.04,'#ffecaf');
  ctx.restore();
}

export function backHair(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  braid(b,m);
  ctx.save();ctx.translate(m.skull.x,m.skull.y);ctx.rotate(m.pitch);
  const t=m.t,wind=m.wind+.38*m.motion;
  for(let i=0;i<6;i++){
    const x=-68+i*9,y=-5+5*i;
    const dx=-51-wind*(28+9*Math.sin(i*1.26))+.34*i;
    const dy=48+19*Math.sin(i+3.62*t)+12*wind;
    const z=1.4*Math.sin(i*.67+2.61*t);
    const lock=new Path2D();lock.moveTo(x-8,y-26);
    lock.bezierCurveTo(x-11,y+13,x+dx*.68,y+dy-37+z,x+dx,y+dy-12);
    lock.quadraticCurveTo(x+dx+27,y+dy-23,x+dx*.68,y+dy-21);
    lock.quadraticCurveTo(x-53,y+dy-19,x-4,y+35);
    fill(lock,i%3===0?plait:hair,outline,1.21);
  }
  const back=new Path2D();
  back.moveTo(-43,64);
  back.bezierCurveTo(-116,56,-140,-81,-61,-109);
  back.quadraticCurveTo(4,-138,39,-114);
  back.bezierCurveTo(79,-98,90,-65,69+18*m.turn,-47);
  back.bezierCurveTo(60+25*m.turn,-13,29+56*m.turn,37,7+58*m.turn,49);
  back.quadraticCurveTo(-26,55,-31,64);
  back.quadraticCurveTo(-42,61,-39,54);
  fill(back,wash(-86,-97,28,65,plait,navy,outline),outline,2.31);
  fill('M-94-19Q-86 39-53 45L-68 43-47 59-69 54-60 59Q-91 49-94-19Z',soft);
  line('M-90-42Q-98 10-78 31M-86-18Q-80 21-50 35',blue,1.36);
  line('M-100-19L-98 7-93 27M-76 48L-69 54',bronze,1.82);
  ctx.restore();
}

export function clips(b:Kit,x:number,y:number,a:number) {
  const {ctx,line,oval}=b;
  ctx.save();ctx.translate(x,y);ctx.rotate(a);
  for(let j=0;j<2;j++){
    const q=8*j;
    line([-12,q+1,9,q,14,q+1],outline,6.42);
    line([-12.41,q,8.96,q-.51,13.24,q+.56],j?'#ed4931':'#ffc54b',4.24);
    line([-10.4,q-.79,5.5,q-.96],j?'#ff9a67':'#ffe998',1.34);
    oval(11.21,q+.31,1.46,1.38,j?'#f18e53':'#e6963d');
    oval(11.29,q-.21,.68,.61,'#fff3b9');
    line([-11.62,q+.81,-9.24,q+.97,-5.16,q+.76],j?'#bd3531':'#ce6428',.71);
  }
  ctx.restore();
}

export function fringe(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  const turn=m.turn;
  const wind=m.wind+.56*m.motion;
  const t=m.t;
  const ear=mix(-24,-80,turn);
  const side=ear+12;
  // The main mass is a broad, soft round silhouette. Keep the uncovered
  // temple clear even as the near eye crosses from profile to frontal.
  const scalp=new Path2D();
  scalp.moveTo(ear-22,26);
  scalp.bezierCurveTo(-108,14,-122,-75,-60,-111);
  scalp.bezierCurveTo(-36,-127,12,-134,42,-114);
  scalp.bezierCurveTo(81,-99,92,-65,80+10*turn,-32);
  scalp.quadraticCurveTo(82+9*turn,-18,78+7*turn,-17+26*turn);
  scalp.bezierCurveTo(74+7*turn,-28,70,-32,61,-52);
  scalp.quadraticCurveTo(62,-45,66,-36);
  scalp.lineTo(47,-41);
  scalp.bezierCurveTo(37,-44,23,-51,11,-57);
  scalp.lineTo(14,-39);
  scalp.quadraticCurveTo(1,-45,-4,-54);
  scalp.quadraticCurveTo(side+17,-38,side+9,-22);
  scalp.bezierCurveTo(side,-8,side-3,9,side+5,19);
  scalp.quadraticCurveTo(ear+6,16,ear+3,5);
  scalp.quadraticCurveTo(ear-5,-6,ear-13,4);
  scalp.lineTo(ear-22,26);
  fill(scalp,wash(-70,-112,17,15,plait,navy,hair),outline,2.16);
  const back=new Path2D();
  back.moveTo(ear-21,25);
  back.quadraticCurveTo(-89,3,-90,-32);
  back.quadraticCurveTo(-83,-12,ear-21,-10);
  back.lineTo(ear-32,-17);
  back.quadraticCurveTo(ear-25,-7,ear-7,-4);
  fill(back,blue);
  // Interrupted highlight on the arc of the crown. Strands taper in the
  // direction of the comb instead of a constant-width stroked outline.
  fill('M-94-41Q-85-82-53-92L-63-82Q-36-105-3-97L-21-95Q4-98 27-89L22-96Q51-87 60-68L44-80 51-68 30-82 33-73Q22-83 7-84L16-80-8-83-25-76-19-83-47-71-42-77-64-63-57-74-84-51-73-67Z',soft);
  fill('M-74-64Q-57-82-31-88L-38-81-23-87-46-72-41-78-61-65-53-76Z',blue);
  fill('M-56-48Q-35-70-20-66L-28-61-18-62-50-42-42-51Z',blue);
  line('M-87-47Q-78-63-67-65M-37-100Q-22-113 2-110M6-105Q30-104 42-87M56-91Q68-81 75-60',bronze,1.39);
  line('M-101-36Q-99-78-64-106M-56-111Q-35-124-19-122M-14-123Q5-126 24-119M63-98Q84-80 87-47',reflect,1.96);
  // Fine strands pick up the changing sunset across the larger locks.
  // They follow the sweep of the comb. Short dark breaks preserve the
  // broad planes of the crown when viewed at full-figure scale.
  b.mask(scalp,()=>{
    fill('M-94-65Q-78-102-33-110L-47-103L-28-107L-56-93L-51-99L-74-84L-67-85L-86-70Z','#834144ad');
    fill('M-85-48Q-65-73-35-81L-43-73L-23-81Q-41-70-41-60Q-57-61-71-41L-69-52L-89-16Z','#57516b99');
    fill('M-51-92Q-14-111 15-104L-5-101L-2-103L-24-97L-18-98L-30-92Z','#e3875e9c');
    line('M-91-64Q-82-89-56-99M-62-101Q-39-114-23-114M-11-115L4-115M22-108Q47-106 64-84M67-78Q82-61 81-41',bronze,.83);
    line('M-87-31Q-78-58-53-66M-81-22Q-72-43-52-54M-60-61Q-43-71-28-74M18-93Q38-87 49-69M48-83Q68-68 69-53','#545068',.92);
    line('M-88-79L-77-93M-73-96L-66-101M-33-116L-24-117M62-90L70-80M72-75L76-66','#ffc97d',.91);
    line('M-62-89Q-38-109-11-108M-88-59L-78-69M-29-94L-21-95M38-102L46-97M28-94L35-90','#d78258',.71);
  });
  const lengths=[-26,-33,-29,-35,-30,-27,-31,-24];
  const positions=[0,.116,.239,.389,.518,.68,.819,.953];
  for(let i=0;i<8;i++){
    const x=mix(side+13,77,positions[i]);
    const a=(Math.sin(t*3.72+i*.71)+.48*Math.cos(t*5.03+i*1.03))*wind;
    const y=lengths[i]+2.16*a;
    const dx=4.23*a+(i-3)*1.61;
    const right=x+dx+4.81,root=x-12.4+1.61*Math.sin(2.18*i);
    const k=new Path2D();
    k.moveTo(root,-76);
    k.bezierCurveTo(x+3,-58,x+dx-14,y-11,x+dx-6,y+1);
    k.quadraticCurveTo(x+dx-3,y-.16,x+dx-1,y-6.31);
    k.quadraticCurveTo(x+dx,y-1.13,right,y+2.77);
    k.bezierCurveTo(right-1.83,y-9,x+9,-55,x+1.11,-68);
    ctx.save();ctx.translate(-1.02,3.37);fill(k,'#9e34352f');ctx.restore();
    fill(k,wash(x,-76,x,y,navy,i%2?navy:plait,hair,outline));
    const glint=new Path2D();
    glint.moveTo(x-3,-58);
    glint.quadraticCurveTo(x+dx-1.26,y-12.23,right-1.86,y-3.64);
    line(glint,i%3===0?'#845348':'#494861',.97);
    const tip=new Path2D();
    tip.moveTo(x-.71,-51);
    tip.quadraticCurveTo(x+dx+.46,y-10.72,right-1.4,y+.09);
    line(tip,'#121222',.81);
    if(i%2===1)line([x-1,-61,x+dx*.33,-57.32,x+dx*.43,-53.2],'#7c5160',.81);
    if(i===1||i===5||i===6) {
      const strand=new Path2D();
      strand.moveTo(x-1.63,-56);
      strand.quadraticCurveTo(x+dx-4.17,y-13.61,x+dx-7.42,y+4.72);
      line(strand,hair,.79);
    }
  }
  // The longest loose lock frames the ear; two short enamel clips echo
  // the orange tape on the paper wing.
  ctx.save();ctx.translate(side,-38);
  ctx.rotate(.09-.091*wind*Math.sin(4.32*t));
  fill('M-7-23Q14-9 5 16Q-2 34 8 59L14 67Q-4 62-7 44L-4 55Q-19 40-14 23L-13 32Q-10 17-15 12Z',hair,outline,1.25);
  fill('M-5-9Q7 3 1 23Q-5 36 1 54L-6 39-4 46Q-13 29-5 19Z',blue);
  line('M2 25Q-3 45 7 58',bronze,1.14);
  line('M-9-8Q-2 3-5 15M-7 28Q-9 39-4 43M-4 31Q-5 47 4 56M-6 44L2 55','#100f22',.77);
  line('M-.7 19Q-6 32-2 46M2 48L6 55','#8d6770',.72);
  line('M5 4Q7 21 4 24M4 38Q5 53 11 59',hair,.73);
  ctx.restore();
  clips(b,side-8,-46,-.42+.18*turn);
  // Small crown wisp and delayed nape hairs read in the windy silhouette.
  ctx.save();ctx.translate(-14,-119);ctx.rotate(.13*wind*Math.sin(3.61*t+.73));
  fill('M-17 3Q-3-14 11-11Q-4-4-5 3M-1 1Q19-18 35-8Q15-12 7 4',hair);
  line('M3-3Q24-17 36-7',bronze,.97);ctx.restore();
  const w=wind*(5.51*Math.cos(t*4.27)-2.83*Math.sin(5.33*t));
  const fly=new Path2D();
  fly.moveTo(-80,-81);fly.bezierCurveTo(-136,-47,-73,1.41*w,-160,35+w);
  line(fly,outline,.94);
  const fine=new Path2D();
  fine.moveTo(-86,-70);fine.bezierCurveTo(-124,-21,-105,18+w,-143,38+1.16*w);
  line(fine,bronze,.72);
  const tuft=new Path2D();
  tuft.moveTo(-49,-111);tuft.quadraticCurveTo(-91,-115-1.1*w,-109,-63-w*.71);
  line(tuft,hair,.81);
  if(turn>.38){
    ctx.save();ctx.globalAlpha*=ease(.38,.72,turn);
    fill('M77-46Q96 10 70 44L76 21Q79 7 73-7L66-34Z',hair);
    line('M81-37Q88-4 77 25',bronze,1.69);
    ctx.restore();
  }
}
