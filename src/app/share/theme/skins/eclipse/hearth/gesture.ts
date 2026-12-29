import {unit} from '../../../scenery/direction';
import {ink, mix, Pen, pigment,rot} from './brush';

export type Hold = 'support'|'grasp'|'rest'|'point'|'pinch'|'shield'|'open'|'hawser'|'clap'|'embrace'|'loop';

/** The lay of the cable is independent of the angle of the wrist. */
export interface Cable {
  radius:number;
  /** Rotation of the downward tangent from vertical. */
  tilt:number;
  /** The clock keeper's harder grip exposes tendons and worn knuckles. */
  callus?:boolean;
  suspended?:boolean;
}

interface Skin {
  rim: string;
  warm: string;
  base: string;
  half: string;
  shadow: string;
  nail: string;
  knuckle: string;
  shade: CanvasGradient;
}

export function skinTones(light:number) {
  const warm=pigment('#d59673','#ffca79',light);
  const base=pigment('#bb785f','#eea25e',light);
  const half=pigment('#914643','#ca673e',light);
  const shadow=pigment('#5a2929','#7e3624',light);
  return [warm,base,half,shadow];
}

/** Knuckles and the heel of the palm stay in half-light even when the
 * fingers almost touch the flame. Avoid a white outline around the wrist. */
function complexion(p:Pen,light:number):Skin {
  const [warm,base,half,shadow]=skinTones(light);
  return {
    warm,base,half,shadow,
    rim:pigment('#f2c4a6','#fff3b6',light),
    nail:pigment('#dda592','#ffd08d',light),
    knuckle:pigment('#713136','#a04a2c',light),
    shade:p.wash(-13,14,warm,base,half,shadow),
  };
}

function nail(p:Pen,s:Skin,x:number,y:number,r:number,a:number) {
  p.begin(x,y,r,a);
  p.shape('M-2.8-.91Q-2.19-2 2.15-1.36Q3.24-.4 2.4 1.25Q-.1 1.77-2.51 1Q-3.13.35-2.8-.91Z',s.nail,s.knuckle,.49);
  p.stroke('M-.96-1L1.54-.97M2.03-.81L2.26-.35',s.rim,.68);
  p.end();
}

/** The origin is the shared contact with the thread, brush or splint.
 * The metacarpals turn as the pads press together. The other three digits
 * stay curled behind the index and catch the red of the scarf. */
function pinch(p:Pen,s:Skin,pressure:number) {
  const part=1-pressure;
  const back='M-42-7Q-35-9-31-11L-22-14Q-17-15-14-11L-10-4Q-9 3-16 9Q-23 14-30 11L-36 9-42 8';
  p.shape(back,s.shade);
  p.stroke(back,ink,1.32);
  p.shape('M-42-7Q-37-7-34-9Q-39-.77-35 9L-42 8Q-46 1-42-7Z','#5d20286d');
  p.shape('M-39 6Q-30 8-23 4L-12-2Q-13 7-19 10L-26 11-33 9Z','#64202284');
  p.stroke('M-37-7Q-35-7-30-10L-24-12M-35-4L-32-6',s.rim,1.03);
  p.stroke('M-36.5-5.35Q-38-1.11-36 3M-34.9-2L-34.8-.1',s.knuckle,.67);
  p.comb([-34,5],[-29,8],[2.2,-4.4],5,'#68252b92',.51);
  for(let i=2;i>=0;i--) {
    p.begin(-22.8-1.52*i,-6.28+4.43*i,1-.09*i,-.08+.076*i+.19*part);
    p.shape('M-5-2L.1-3.94Q3.4-5 6.47-3.2L10.9.26Q13 2.22 10.42 6.19Q8 10 5.8 8L5.52 5.84 6.54 2.64 2 2.03-7 5.64',
      p.wash(-4,7,i?s.base:s.warm,s.half,s.shadow));
    p.stroke('M-6-1.58L.1-3.8Q3.3-5 6.55-3.3L10.9.26Q13 2.22 10.42 6.19Q8 10 5.8 8',s.shadow,.85);
    p.stroke('M1-3.59L4-3.4 5.25-2.79M8.12-.61L9.18.15',s.warm,.8);
    p.stroke('M5.05-2.79L4.4-1.97M5.84-2.18L5.3-1.53',s.knuckle,.49);
    p.end();
  }
  p.begin(-20,-10,1,-.49*part);
  p.shape('M-9-.66Q-4-4.75 .9-4.36L9.4-3.89Q12.9-3.65 14.25-1.73L21.31 6.56Q23.6 9.54 21.1 10.74Q19.14 11.7 16.83 9.49L10 3.72 2.1 2.5-5 4.67Z',
    p.grad(8,-5,6,5,s.warm,s.base,s.half));
  p.stroke('M-9-.66Q-4-4.75 .9-4.36L9.4-3.89Q12.9-3.65 14.25-1.73L21.31 6.56Q23.6 9.54 21.1 10.74Q19.14 11.7 16.83 9.49L10 3.72',ink,1.26);
  p.stroke('M-9 5.9Q-5 4.2 2 2.42L8.7 3 11.8 4.8M10.73-2.23L9.43-.27M12.1-1.13L11.31.47',s.knuckle,.83);
  p.stroke('M-7.65-.6Q-4.1-3.37 .6-3.25L8.56-2.98M10.86-2.49L12-2.11',s.rim,1.04);
  nail(p,s,18.63,6.11,.87,.865);
  p.end();
  p.begin(-20,7,1,.32*part);
  p.shape('M-11-2.6Q-8.2.73-3.4-1.03L3.6-3.78 8.3-4.72 16.1-8.16Q20.73-9.86 22.38-6.59Q23.73-3.51 18.55-.71L10.01 2.92Q5.68 5.72 1.26 5.07L-6.4 4.24Z',
    p.wash(-9,6,s.warm,s.base,s.half,s.shadow));
  p.stroke('M-6.69 4.23Q1.19 6.23 5.52 4.24L10.01 2.92 18.55-.71Q23.73-3.51 22.38-6.59Q20.73-9.86 16.1-8.16L8.3-4.72',ink,1.51);
  p.stroke('M-10.9-2.6Q-7.5.36-3.3-1.06L3.6-3.78 8.78-4.75M7.44-3.5L9.14-1.21M6.74-2.61L7.6-.94M-3.65-.07L-1.87.89',s.shadow,.89);
  p.stroke('M-2.11-.31L3.34-2.54 6.76-3.15M10.93-4.36L12.8-5.36',s.rim,1.26);
  nail(p,s,17.15,-5.54,1.07,-.42);
  p.end();
  if(pressure>.83) {
    p.begin(0,0);p.ctx.globalAlpha*=unit((pressure-.83)/.17);
    p.stroke('M-.68-1.23Q1.94-1.03 2.49 1.89M1.95-1.4L3.27-.92','#36121a',.78);
    p.end();
  }
}

/** The rear hand curls up under the base, while the nearer thumb pins
 * the rim. Stagger the joints as the load passes from one palm to the
 * next. Both exposed wrists tuck into the short seam of the sleeve. */
function cup(p:Pen,s:Skin,near:boolean,pressure:number) {
  const relax=1-pressure;
  const palm='M-20-7.64Q-14-7.8-6-12Q-3-13-1-11L5-7 10-5 10 10Q3.72 14.17-4.13 12.13L-14.3 8.91-20 8.24';
  p.shape(palm,s.shade);
  p.stroke('M-20-7.64Q-14-7.8-6-12M5 12.18Q.82 13.44-4.13 12.13L-14.3 8.91-20 8.24',ink,1.42);
  p.shape('M-20-7.1Q-21.89-.15-16.77 8.1L-8.4 8.83Q-13.6 3.56-13.03-8Z','#70282a34');
  p.shape('M-13.8 6.66Q-6.4 8.76-.3 6.28L4 11.83Q.28 13.03-2.71 12.05Z','#5e182874');
  p.begin(-11,-6,near?1:.88,(near?.035:.36)-.34*relax);
  p.shape('M-4-1Q1-2 3.1-7.2L4.8-12.12Q6.2-15.96 9.37-15.52Q12-14.72 10.31-9.61L9.92-5.45Q9.84-1.48 13.7 1.21L10.15 6.29 1 5.68Z',
    p.grad(10,-10,3,6,s.warm,s.base,s.half));
  p.stroke('M-4-1Q1-2 3.1-7.2L4.8-12.12Q6.2-15.96 9.37-15.52Q12-14.72 10.31-9.61L9.92-5.45Q9.84-1.48 13.7 1.21',ink,1.57);
  p.stroke('M1-3L4-7.3M5.36-10.7Q5.96-13.22 7.16-13.9',s.rim,1.05);
  p.stroke('M6.4-7.45L8.4-6.46M7.56-5.58L9.28-4.46',s.knuckle,.64);
  if(!near)nail(p,s,7.6,-11.51,.81,-1.15);
  else p.stroke('M7.12-13.92Q8.69-15 9.82-13.79M9.53-12.8L9.5-10.74',s.rim,.66);
  p.end();
  // A different pitch for each proximal segment keeps the little
  // finger low. It bends more tightly but does not reach the brass lip.
  for(let n=3;n>=0;n--) {
    const len=[1.06,1.136,1.039,.843][n]*(near?1:.93);
    const y=(near?[-4.13,.67,5.21,10.03]:[-3.78,1.12,5.83,10.08])[n];
    const axis=(near?[-.074,-.012,.043,.074]:[-.053,.082,.169,.198])[n]+.063*relax;
    const curl=[.3,.36,.43,.59][n]+(near?0:.259)-relax*(.18+.04*n);
    p.begin(3.24-.53*n,y,1,axis);
    p.ctx.scale(len,n===3?.83:1);
    digit(p,s,n,-curl,near?n<3:n<2,n<2,true);
    p.end();
  }
  p.shape('M-18-6Q-7-8-2-7L3-7.1Q2.25-3.96 4.41-1.05Q1.99 2.27 3.29 4.73Q-.47 8.06 1.59 12.11L-13 8Z',s.shade);
  p.stroke('M-1.9-7.07Q.23-8.02 4.52-7.8',ink,1.22);
  p.shape('M-4-1.45L3.24-3.84 8-2.29 5.25-2.48 3.14-1.16M-7.92 1.95L2.82 1.74 6.17 2.67 2.98 3.51ZM-4.37 5.85L.77 5.61 4.3 7.38 1.08 7.31Z','#ffc88f49');
  p.stroke('M-17-6.84L-13-7.89M-8.8-6.17L-6.38-7.83M-2.52-5.72L4.96-6.74M-6.22-1.32L-.67-1.29',s.rim,.84);
  if(near) {
    p.stroke('M-15-3.8L-8.4-5.29M-4-3.66L-3.11-2.81M-10.56.81L-5.42.25M-5.91 4.47L-.4 5.57M-2.2 3.03L1.65 3.11',s.knuckle,.64);
    p.stroke('M-1.72-.42Q1.48-1.24 4.79-1.18M-1.42 7.13L3.36 7.98M1.04 3.45L4.1 3.85',s.knuckle,.76);
  } else {
    p.stroke('M-13.19-4.98Q-2.52 2.42 4.57-.53M-9.53 6.36Q-2.46 2.11 4.49 3.99M-2.83 7.91L3.57 8.43M-9-2.23L-5.49-.78',s.knuckle,.69);
    p.stroke('M-6 1.43Q-4.75 2.4-2.49 2.05M-13.59 4L-10.64 2.98',s.warm,.74);
  }
  p.comb([-16,4.8],[-10,8.14],[3.82,-4],6,'#61232169',.52);
}

/** Each finger flexes at the two interphalangeal joints. Distal segments
 * foreshorten in profile, independently of the spread at the knuckles. */
function digit(p:Pen,s:Skin,n:number,bend:number,dorsal:boolean,exposed:boolean,cupped=false) {
  const middle=8+8.4*Math.cos(.75*bend),y=8*Math.sin(.75*bend);
  const tip=middle+6.35*Math.cos(1.15*bend),v=y+6.35*Math.sin(1.15*bend);
  const turns=1.15*bend;
  const dx=Math.sin(turns),dy=Math.cos(turns);
  const body=new Path2D();
  body.moveTo(-5,-1.89);body.quadraticCurveTo(-3,-4.41,2,-3.57);
  body.lineTo(7.44,-3.27);body.quadraticCurveTo(9.51,-3.28,11,-2.44+.2*y);
  body.lineTo(middle+1,y-2.81);
  body.lineTo(tip+2.47*dx,v-2.47*dy);
  body.bezierCurveTo(tip+3*dy+2.47*dx,v+3*dx-2.47*dy,
    tip+3.43*dy-2.43*dx,v+3.43*dx+2.43*dy,tip-2.35*dx,v+2.35*dy);
  body.lineTo(middle-1,y+2.79);
  body.lineTo(9.12,2.85+.16*y);
  body.quadraticCurveTo(2.59,4.1,-4.65,3.02);
  p.fill(body,cupped?p.grad(8,-4.3,8-.39*y,4.26,n<2?s.warm:s.base,n<2?s.base:s.half,n?s.shadow:s.half)
    :p.grad(14,-4,12,5+y,n<2?s.warm:s.base,n<2?s.base:s.half,s.shadow));
  p.line(body,n===3||(!n&&!cupped)?ink:s.shadow,1.01);
  if(cupped) {
    if(n===0)p.line([1.15,-3.6,7.51,-3.27,9.51,-3.28,11,-2.44+.2*y,middle+1,y-2.81],ink,1.32);
    p.begin(tip,v,1,turns);
    p.stroke('M0-2.47C3-2.47 3.43 2.43 0 2.35',ink,1.21);
    p.end();
  }
  if(exposed) {
    p.line([1.16,-2.74,7.16,-2.47,9.32,-2.03],n<2?s.rim:s.warm,.93);
    p.line([11.47,-1.61+.34*y,middle-.62,y-2.03],n<2?s.rim:s.warm,.63);
  }
  p.line([7.53,-1.13,8.17,.04,7.86,1.17],s.knuckle,.59);
  p.line([9.1,-.72,9.31,.44],s.knuckle,.47);
  p.begin(middle,y,1,turns*.87);
  p.stroke('M-.82-1.3L-.28-.27-.62 1.01',s.knuckle,.58);
  if(dorsal)nail(p,s,5.61,-.48,.82,0);
  else {
    p.shape('M2.7-1.4Q7.86-2.04 8 .14Q6.82 2.46 2.77 1.15Q3.93 0 2.7-1.4',s.base);
    p.stroke('M4.8-1.54L6.63-1.23',s.rim,.62);
  }
  p.end();
}

export function wristDepth(hold:Hold,pressure=1) {
  return hold==='clap'?.87-.14*pressure:hold==='shield'?.75:1;
}

/** The closest hand presents the backs of the fingers. The far palm
 * turns towards us, with its thumb and thenar pad on the opposite edge. */
function spread(p:Pen,s:Skin,hold:Hold,near:boolean,pressure:number) {
  const clap=hold==='clap';
  const embrace=hold==='embrace';
  const rest=hold==='rest';
  const cover=hold==='shield';
  const fan=clap?.61-.47*pressure:embrace?.51:rest?.12:cover?.22:1;
  const flex=clap?.41-.38*pressure:embrace?.18+.6*pressure:rest?.46:cover?.24:.13;
  const narrow=wristDepth(hold,pressure);
  p.ctx.scale(1,near?narrow:-narrow);
  // Pinky and ring finger recede slightly when the hand turns on edge.
  const lengths=[1,1.09,.96,.77];
  for(let i=3;i>=0;i--) {
    const angle=fan*[-.245,-.056,.1,.339][i]+(rest?.058*i:0);
    p.begin(3.15-i*.47,-7.75+5.37*i,1,angle);
    p.ctx.scale(lengths[i]*(clap?.86-.037*i*pressure:1),i===3?.83:1);
    digit(p,s,i,flex*(.85+i*.21),near,i<2||!near);
    p.end();
  }
  const palm='M-20-7.38Q-14-8-9-10L-2-12Q3-12.86 6-10.62L5.4-6.01 4.7 4.83 3.52 9.33Q-1.38 13.37-9.26 10.9L-20 8.07';
  p.shape(palm,s.shade);
  p.stroke('M-20-7.38Q-14-8-9-10L-2-12Q3-12.86 6-10.62M3.52 9.33Q-1.38 13.37-9.26 10.9L-20 8.07',ink,1.35);
  p.shape('M-19 7L-14 6.27-10 6.86Q-3 10 2 8L4 9Q-2 13-9 10.14Z','#62233250');
  p.comb([-15,5.56],[-6,9.61],[2.79,-5.7],7,'#68252b6e',.49);
  if(near) {
    p.stroke('M-13-4L-1-7M-6-1L1-2M-12 1L-.6 4M-3.42-7.13L-.74-7.59M2 5L2.96 6.1',s.knuckle,.63);
    p.stroke('M-11-5L-6-6.44M-1-9.37L3-9.65M-6-.51L-3-.77M-1.51 2.11L1 2.36',s.rim,.75);
  } else {
    p.stroke('M-15-6Q-6-7-3 0M-8 5Q-1 6 2.1-.33M-3-5Q1-3 3-5M-4 7L-.8 7.9',s.knuckle,.84);
    p.stroke('M-16-7L-7-9.61M-4-10.37L.51-11.1M-1 3L1 1',s.rim,.91);
  }
  // Roll the thumb away for the clap and around the shoulder in a hug.
  p.begin(-12.1,-5.53,1,(clap?.24+(near?.16:.42)*pressure:rest?.48:embrace?.34*pressure:-.08));
  p.shape('M-4-1Q-.2-3 2.39-6.51L5.73-11.43Q6.77-14.13 10.58-15.71L13.41-16.65Q17.58-17.51 17.48-13.9Q17.54-12.04 14.91-10.52L12.41-8.02 9.92-3.43Q7.84.47 11.09 3.86L5.94 8.59Q-2.23 6.6-4-1Z',
    p.grad(6,-14,7,7,s.warm,s.base,s.half));
  p.stroke('M-4-1Q-.2-3 2.39-6.51L5.73-11.43Q6.77-14.13 10.58-15.71L13.41-16.65Q17.58-17.51 17.48-13.9Q17.54-12.04 14.91-10.52L12.41-8.02 9.92-3.43Q8.95-1.75 9.05-.03',ink,1.22);
  p.stroke('M2-1L3.56-3M7.62-9.27L10.21-7.4M7.02-8.18L8.39-7.31M8.81.3L10.4 2.46',s.knuckle,.72);
  p.stroke('M.6-3.61L3.9-7.54M5.77-9.48L7.32-11.77M10.3-14.41L12.99-15.31',s.rim,.91);
  if(near)nail(p,s,13.57,-13.11,.87,-.59);
  else p.stroke('M-.85 3Q4 6 8 4.37M1 5.17L4 6.4',s.knuckle,.72);
  p.end();
}

function point(p:Pen,s:Skin) {
  p.begin(-25.49,0,1,-.07);
  digit(p,s,0,.12,true,true);
  p.end();
  p.shape('M-47-8Q-38-11-30-10L-23-6-23-3-18 2Q-16 6-20 9L-25 12Q-32 15-46 8Z',s.shade);
  p.stroke('M-47-8Q-38-11-30-10L-23-6-21-3M-18 2Q-16 6-20 9L-25 12Q-32 15-46 8',ink,1.41);
  p.stroke('M-44-7L-36-9-31-9M-39-3L-34-4M-29-7L-24-5',s.rim,.98);
  for(let i=2;i>=0;i--) {
    p.begin(-23-3.71*i,2+3.89*i,1-i*.15,.08*i);
    p.shape('M-4-4L1-4Q7-4 6 3.57Q4 7 .64 5.81L-2 3.65-5 3',
      p.wash(-3,6,s.warm,s.base,s.half),s.shadow,.96);
    p.stroke('M1-1L.36 1.36M-3 .2L-1.86 1.69',s.knuckle,.61);
    p.end();
  }
  p.shape('M-39-5Q-34-10-30-9L-24-6Q-20-4-25 .8L-33 1Z',
    p.wash(-8,2,s.warm,s.base,s.half));
  p.stroke('M-37-7Q-34-10-30-9L-24-6Q-20-4-25 .8L-31 1',s.shadow,.85);
  nail(p,s,-25.84,-3.44,.81,.63);
}

/** A closed grip fits a tool. The shallower hook around a carrying ring
 * leaves a small sliver of brass visible under the first knuckle. */
function fist(p:Pen,s:Skin,near:boolean,pressure:number,loop:boolean) {
  const palm='M-20-8L-13-9Q-9-14-2-14L7-12 14-9Q18-8 17-3L15 5Q12 11 5 12L-7 12-20 8';
  p.shape(palm,s.shade);p.stroke(palm,ink,1.38);
  p.stroke('M-17-7L-13-8-8-11M-5-12L1-12',s.rim,.96);
  p.shape('M-18 6Q-14 6-7.5 2.42Q-.91 4.43 1 10L-8 11Z','#67202b78');
  p.comb([-14,5],[-8,8],[2,-4],6,'#5721248f',.62);
  if(loop) {
    p.stroke('M-5 6Q2-1 11 .12','#2a1014',4.21);
    p.stroke('M-5 6Q2-1 11 .12','#ffbb64',1.69);
  }
  for(let i=3;i>=0;i--) {
    p.begin(6.92-i*.92+2*(1-pressure),-8+5.66*i,1-i*.08,
      (loop?.27:.12)+i*.09-.14*pressure);
    p.shape('M-2-1.99Q3.4-5.83 8-3.49Q11-2.58 11.21 1.92L9.45 6.38Q8.42 7.8 5.27 7.54L1.02 6.2Q-1 5.3 .21 2.1L4 1-.04-.2Z',
      p.wash(-4,6,i?s.base:s.warm,i?s.half:s.base,s.shadow),i?s.shadow:ink,1.08);
    p.stroke('M2-2.73L5-3.32 7.73-2.82M9-1.69L9.8-.32',i?s.warm:s.rim,.79);
    p.stroke('M3.92.24L6 1M6.98.38L7.16 2.08',s.knuckle,.62);
    if(!near&&i<3)nail(p,s,3.94,4.91,.77,.23);
    p.end();
  }
  p.begin(-13,-6,1,-.09+.23*(1-pressure));
  p.shape('M-3 .8Q1-6 6-8.8Q12-11.7 18-6.14L24-1.36Q26 1.13 23 3.82Q20.7 5.54 16.66 2.51L12.33.56 8.45 1.17Q7 6 3 8Z',
    p.wash(-9,8,s.warm,s.base,s.half));
  p.stroke('M-3 .8Q1-6 6-8.8Q12-11.7 18-6.14L24-1.36Q26 1.13 23 3.82Q20.7 5.54 16.66 2.51L12.33.56 8.45 1.17',ink,1.31);
  p.stroke('M.5-.55Q5.69-8.41 9-8M11-8Q14-7.44 17-5.19',s.rim,.98);
  p.stroke('M13.64-3.91L11.97-2.26M15.39-3.39L13.94-1M8.24 1.24Q6.17 5 4.58 5.85',s.knuckle,.61);
  nail(p,s,21.53,-.45,.95,.65);
  p.end();
}

/** The broken stay is wider than the child's palm. Fingers slide around
 * its visible face as the little finger loses purchase, then the ring and
 * middle, leaving the index and thumb to let go last. */
function hang(p:Pen,s:Skin,pressure:number,cable:Cable) {
  const {tilt,radius:r}=cable;
  const c=Math.cos(tilt),d=Math.sin(tilt);
  const x=-20*c,y=20*d;
  const release=unit((.34-pressure)/.31);
  if(release===1)return spread(p,s,'open',false,0);
  p.begin(0,0,1,tilt);
  const skin=new Path2D();
  skin.moveTo(x-7.84*d,y-7.84*c);
  skin.bezierCurveTo(-9,16,-10,12,-10,5.03);
  skin.lineTo(-9,-7);
  skin.bezierCurveTo(-5,-13,11,-15,15,-9);
  skin.bezierCurveTo(20,-1,17,9,x+7.84*d,y+7.84*c);
  p.fill(skin,p.grad(-16,-10,10,19,s.warm,s.base,s.half,s.shadow));
  p.line(skin,ink,1.48);
  p.shape('M14 2Q14 11 9 14L2 17Q10 18 14 14L16 5Z','#68252a8d');
  p.stroke('M6 12L12 8M9 12L11 11M-1 17Q2 13 6 13',s.knuckle,.84);
  p.comb([3,14],[9,15],[4,-4],6,'#6a26308c',.58);
  for(let n=3;n>=0;n--) {
    const loose=1-unit((pressure-.17*n)*2.37);
    // Unroll into the same finger fan as the open hand on the next
    // shot. Its normal is reflected because the palm faces the viewer.
    const fan=[-.245,-.056,.1,.339][n];
    const [u,v]=rot(3.15-n*.47,7.75-5.37*n,-tilt);
    const straight=unit(release*(.94+.047*n)+.049*n*loose);
    const length=r+[11,13.7,11.95,8.23][n]-loose*(n===3?11:5);
    const len=mix(length,[23.12,25.1,22,17.82][n],straight);
    p.begin(mix(14-.7*n,u,straight),mix(-10+n*5.99+loose*(n-1.42)*1.27,v,straight),1,
      mix(-.059+.078*n+.32*loose,Math.PI-tilt-fan,straight),-1);
    p.ctx.scale(len/28,n===3?.84:1);
    p.shape('M-1 1Q-1-3.39 5-4.21L15-4 23-3.2Q29-2.26 29.57.47Q30.28 3.31 24.61 4.01L17 3.51 8 3.88 3 3Z',
      p.wash(-4,4,n<2?s.warm:s.base,n<2?s.base:s.half,s.shadow),n===0||n===3?ink:s.shadow,1.19);
    p.stroke('M4-2.9L9-3.16M12-3L17-2.77M22.13-2L25-1.43',n<2?s.rim:s.warm,.91);
    p.stroke('M9-2L10-.22 9 1.22M11-1L11 .64M18.73-1.57L18.41 1.16',s.knuckle,.82);
    nail(p,s,25.24,.39,.91,.13);
    p.end();
  }
  p.begin(-3+8*release,11,1,-.048-.47*(1-pressure)+1.97*release);
  p.shape('M2 6Q-6 5-8-3L-12-11Q-14-16-10-18Q-6-20-4-14L-1-10Q4-5 7-4L9 2Z',
    p.grad(-10,-15,6,4,s.warm,s.base,s.half));
  p.stroke('M2 6Q-6 5-8-3L-12-11Q-14-16-10-18Q-6-20-4-14L-1-10Q4-5 7-4',ink,1.36);
  p.stroke('M-10-16L-8-17-6-15M-5-11L-3-8M-.44-6L2-5',s.rim,1.12);
  p.stroke('M-8-7L-5-9M-7-6L-5-7M-3 1L-.41.13',s.knuckle,.76);
  nail(p,s,-8.18,-14.18,.83,1.16);
  p.end();p.end();
}

/** Behind the hawser the second palm turns towards us. Its fingers come
 * round the far edge one by one, leaving the moving rope visible under
 * the thumb. The hand in front bears on its knuckles instead. */
function haul(p:Pen,s:Skin,near:boolean,pressure:number,cable:Cable) {
  const {radius:r,tilt,callus}=cable;
  const slack=1-pressure;
  p.begin(0,0,1,tilt);
  // Transform the corners back to the sleeve's frame. The hand can turn
  // on the rope while retaining a continuous outline at the wrist.
  const c=Math.cos(tilt),d=Math.sin(tilt);
  const x=-20*c,y=20*d;
  const heel=new Path2D();
  heel.moveTo(x-7.86*d,y-7.86*c);
  heel.bezierCurveTo(x+4*c-7.86*d,y-4*d-7.86*c,-15,-11.6,-8,-13);
  if(near) {
    heel.bezierCurveTo(-4,-14.4,1,-14,5,-11.8);
    heel.lineTo(r+1.6,-10);
    heel.lineTo(r+1,8.4);
    heel.quadraticCurveTo(2,14.1,-6,12);
  } else {
    heel.quadraticCurveTo(-6,-12,-r+2.12,-9.4);
    heel.quadraticCurveTo(-r+.65,-3.4,-r+.82,6.84);
    heel.quadraticCurveTo(-r+1.79,10.73,-r-3.31,12.46);
  }
  heel.bezierCurveTo(-13,12.28,x+5*c+7.96*d,y-5*d+7.96*c,x+7.96*d,y+7.96*c);
  p.fill(heel,s.shade);p.line(heel,ink,1.39);
  if(near) {
    p.shape('M-15 7Q-7 9 1 3L4 5 8 8Q-.91 13-10 10Z','#62233262');
    p.stroke('M-14-6Q-8-11-3-11.21M-8-6L-3-7M-6-2L-4-2.64',s.rim,.86);
    p.stroke('M-15-3L-6-6M-11-1L-.9-2M-13 3L-4 1.4M-6 6L-.7 5.43',s.knuckle,.66);
    p.comb([-12,7],[-6,9],[3.5,-5.37],7,'#5721248f',.61);
    if(callus) {
      p.stroke('M-18-2L-14-4M-17 2L-11-.5M-16 4L-10 2M-11 6L-4 4M-11 7L-7 6M-9-4L-4-5',s.warm,.71);
      p.stroke('M-15-1L-12-2M-14 6L-11 5M-9-6L-8-6.7M-8 3L-5 2.2M-6 8L-4 7M-15 5L-14 4',s.knuckle,.46);
      p.oval(-12.5,.96,.45,.61,s.knuckle);
      p.oval(-10.3,1.2,.33,.47,s.knuckle);
    }
  } else {
    p.stroke('M-15-2Q-16 .5-13 2M-16 3Q-15 6-12 6M-17 6L-14 8M-16 8L-14 9.2',s.knuckle,.81);
    p.stroke('M-17-3Q-17-6-14-8M-15 4L-14.1 4.61',s.warm,.8);
    p.line([-r+1,-10,-r+1,9],'#4c182866',2.89);
    p.line([r-1,-12,r-1,11],'#41121895',2.45);
  }
  for(let n=3;n>=0;n--) {
    // The middle finger sets the load first. The ring and little fingers
    // follow through over a shorter arc as the rope takes up the slack.
    const tuck=unit((pressure-[.11,-.02,.07,.26][n])*[1.16,1.12,1.23,1.41][n]);
    const open=1-tuck;
    const k=[.97,1.065,.968,.796][n];
    const h=[-9.37,-3.26,2.86,8.44][n]+open*(n-1.6)*1.12;
    if(near) {
      p.begin(r-6.82+open*.84+[-.24,.36,-.07,-.71][n],h,k,
        [-.093,.011,.097,.184][n]+open*[-.16,-.09,.07,.13][n]);
      p.ctx.scale(1+.41*open+(n===3?-.09:0),1);
      p.shape('M-5-1.96Q-2-4.13 1.63-3.56L5.46-3.72Q9.08-3.6 10.23-1.63L11.14.65Q11 4.33 7.34 4.44L1.04 3.7-2 2.9-4 2.03Z',
        p.grad(3,-4,5,4,n?s.base:s.warm,n?s.half:s.base,s.shadow));
      p.stroke('M-2 2.86L1.04 3.7 7.34 4.44Q11 4.33 11.14.65L10.23-1.63Q9.08-3.6 5.46-3.72L1.63-3.56',
        n&&n!==3?s.shadow:ink,1.12);
      p.stroke('M9.23 3.79Q11 3.33 11.14.65L10.23-1.63Q9.53-2.87 8.41-3.18',ink,.97);
      p.stroke('M1.6-3.48L-1-3.29-3.46-2.34',n?s.knuckle:ink,.89);
      p.stroke('M.37-2.23L2.08-2.47M4.67-2.51L6.53-2.62 8.16-1.96',n>1?s.base:s.rim,.91);
      p.stroke('M3.21-1.84L3.55-.48 3.19 1.41M4.64-.82L4.74.87M8.33-.13L9.06.61',s.knuckle,.66);
      p.stroke('M6.93-1.61L8.17-.92M7.26-.57L7.94-.11',n>1?s.base:s.warm,.52);
      if(callus) {
        p.shape('M5.82-2.4Q9-2.79 9.41-.31L8.49 1.58 6.19 1.34 5.33-.47Z','#ffbc7842');
        p.stroke('M1.47-1.8L2-.73 1.83.22M4.44-1.13L5.16 1.54M7.96-.85L8.94.51M7.89 1.41L8.77 2.15',s.knuckle,.5);
        p.stroke('M6.86-1.42L7.77-1.14M8.98.17L9.45.81M4.99-2.14L5.71-2.12',s.rim,.54);
      }
    } else {
      p.begin(r+[2.28,3.16,2.49,1.02][n]+open*1.57,h,k,
        [.08,-.02,-.1,-.19][n]-[.13,.08,.03,-.05][n]*open);
      p.ctx.scale(.93-.28*open,1);
      p.shape('M1.78-3.34Q4.52-1.41 3.33 1.41L1.16 3.75-3.78 4.42-12.36 3.64Q-16.67 2.87-15.6-.39Q-14.94-2.69-11.84-2.76L-5.38-3.19Q-2.66-4.54 1.78-3.34Z',
        p.wash(-3.61,4.5,n<2?s.warm:s.base,n?s.half:s.base,s.shadow),
        n&&n!==3?s.shadow:ink,1.08);
      p.stroke('M1.78-3.34Q4.52-1.41 3.33 1.41L1.16 3.75',ink,.97);
      p.stroke('M-5.66-1.79L-5.13-.52-5.33 1.21M-4.14-.6L-4.1.86M.57-1.61L1.61-.12',s.knuckle,.66);
      p.stroke('M-3.72-2.46L-1.26-2.72 .06-2.36M-12.72-1.88L-9.68-2.01',n>1?s.base:s.rim,.84);
      nail(p,s,-11.63,-.03,.93,.02);
    }
    p.end();
  }
  p.begin(-r-2.23,-5.52+.9*pressure,1,(near?-.18:.09)-.36*slack);
  p.ctx.scale((r+11.51)/20.69,1);
  p.shape('M-4 .52Q-2-7 4.41-9.56Q9-11.29 13-8.76L19.13-5.81Q22.2-4.1 21.31-1.01Q20.69 1.87 16.24 1.33L10.47-.92 6.57.37Q4.18 6.48-1 6.57Z',
    p.grad(5,-9,6,5,s.warm,s.base,s.half));
  p.stroke('M-4 .52Q-2-7 4.41-9.56Q9-11.29 13-8.76L19.13-5.81Q22.2-4.1 21.31-1.01Q20.69 1.87 16.24 1.33L10.47-.92 6.57.37',ink,1.36);
  p.stroke('M-1.18-3.04Q1.21-7.64 6.41-8.61M8.46-8.77L11.2-8.28',s.rim,1.03);
  p.stroke('M10.92-6.38L10.24-4.37M12.4-5.57L11.73-3.74M6.37.59Q5.33 4.28 1.24 6.03M5.8 3.83L4.11 5.96',s.knuckle,.77);
  if(callus)p.stroke('M2.4-4.2L4.4-5.28M8.64-6.58L8.19-5.37M9.38-5.92L8.9-4.15M17.63.51L19.86-.21',s.knuckle,.47);
  nail(p,s,17.36,-2.78,.93,.37);
  p.end();p.end();
}

/** When the brand tips, the wrist rolls round the shaft. The thumb
 * stays opposed to the first knuckle even at the end of the reach. */
function brand(p:Pen,s:Skin,pressure:number,pole:Cable) {
  const {radius:r,tilt}=pole;
  const c=Math.cos(tilt),d=Math.sin(tilt),slack=1-pressure;
  p.begin(0,0,1,tilt);
  const wrist=19.85;
  const x=-wrist*c,y=wrist*d;
  const palm=new Path2D();
  palm.moveTo(x-7.83*d,y-7.83*c);
  palm.bezierCurveTo(x+7*c-8*d,y-7*d-8*c,-r-10,4.3,-r-6.11,-5.16);
  palm.bezierCurveTo(-r-3,-11.11,-5,-14.21,2,-13.04);
  palm.quadraticCurveTo(r+3.33,-12.13,r+2.91,-5.37);
  palm.lineTo(r+.5,5.51);
  palm.quadraticCurveTo(r-.43,12.38,1,12.96);
  palm.bezierCurveTo(-.72,13.37,x+7*c+8*d,y-7*d+8*c,x+7.85*d,y+7.85*c);
  p.fill([-r+.62,8,r-.88,8,r-1.12,14,0,16,-r+.74,16],'#2407178d');
  p.fill(palm,p.grad(-10,-16,4,16,s.warm,s.base,s.half,s.shadow));
  p.line(palm,ink,1.37);
  p.ctx.save();p.ctx.clip(palm);
  p.shape('M-18-1Q-12 7 1 3L9 7Q6 11 1 13L-7 23-23 20Z','#70212a58');
  p.shape('M-10-5Q-5-11 6-8L-3-4 4-5-5-2-9 1Z','#ffa9765c');
  p.stroke('M-12.1 4Q-9 2-4.3 1.19M-9 5.1L-6 4.33M-10.51 9L-4.7 7.2M-7.6 10L-5.8 9.37',s.knuckle,.64);
  p.stroke('M-13.19 1L-10.74-.46M-9.23.63L-6.41-.47M-11.9 6L-8.37 5.21',s.warm,.71);
  p.comb([-11.16,9.3],[-3.43,12.4],[3.08,-3.72],8,'#59202779',.46);
  p.begin(x,y,1,-tilt);
  p.shape('M-1-8Q7-6.26 14-10.46Q11-6 1-6.3Z',s.warm);
  p.stroke('M1-4L5-2M3-6L7-4M2 5L4 3',s.knuckle,.53);
  p.end();p.end();
  // The index is compressed against the thumb. The longer middle finger
  // is visible beyond it; the little finger drops under the ring finger.
  for(let i=3;i>=0;i--) {
    const k=[.96,1.04,.95,.81][i];
    const a=[-.04,.008,.13,.24][i]+slack*(i-1)*.12;
    p.begin(r-11.13+[.38,.94,.31,-.78][i]+slack*i*.49,
      [-8.74,-2.63,3.36,8.77][i]+slack*(i-1.37),1,a);
    p.ctx.scale(k+.11*slack,i===3?.82:1);
    p.shape('M-4.52-2.46Q-.4-4.08 4.21-3.12L8.91-3.77Q12.86-4.11 14.83-2.07L16.14.3Q16.74 2.81 13.76 4.02L9.11 4.79 3.42 3.65Q-1.71 3.38-4.52 1.76Z',
      p.grad(5,-3.9,7.27,4.71,i<2?s.warm:s.base,i<2?s.base:s.half,i<1?s.half:s.shadow));
    p.shape('M11.63-2.18Q16.27-1 16.08 1.62L14.77 3.14 10.41 4.26 6.71 3.24Q12.18 2.27 11.63-2.18Z','#7921278e');
    p.stroke('M-2.44 2.55Q-.65 3.07 3.42 3.65L9.11 4.79 13.76 4.02Q16.74 2.81 16.14.3L14.83-2.07Q12.86-4.11 8.91-3.77L4.21-3.12',
      i===0||i===3?ink:s.shadow,1.01);
    p.stroke('M12.11 4.03Q16.74 2.83 16.14.3L14.83-2.07Q13.31-3.47 11.73-3.53',ink,1.26);
    p.stroke('M3.72-3.01Q.7-3.7-2.49-2.92M5.51-2.08L6.24-.61 6.11.83M7.03-1.41L7.28.37M11.5-2.74Q12.35-1.92 11.91-.48M12.96-1.69L13.27-.61',s.knuckle,.69);
    p.stroke('M-.8-2.47L3.21-2.09M7.47-2.39L10.53-2.95M12.47-2.53L13.79-1.84',i<2?s.rim:s.warm,.88);
    p.stroke('M.73-.12L2.33-.48M8.41-1.21L10.21-1.47M2.94 1.84L3.58 1.07',i<1?s.warm:s.base,.57);
    p.end();
  }
  p.begin(-r-4.3,-2.71,1,-.18-.19*slack);
  p.ctx.scale((r+13)/20.86,1);
  p.shape('M-3.18 4.63Q-4.12-.37-.49-5.27C2.19-9.13 6.37-11.72 10.72-10.1L19.08-6.82Q23.56-4.75 21.19-1.36Q19.53.92 15.99.1L11.07-1.58Q7.82-2.49 6.26.84Q4.37 5.02-.18 6.43Z',
    p.grad(4,-9,8,6,s.warm,s.base,s.half));
  p.stroke('M-3.18 4.63Q-4.12-.37-.49-5.27C2.19-9.13 6.37-11.72 10.72-10.1L19.08-6.82Q23.56-4.75 21.19-1.36Q19.53.92 15.99.1L11.07-1.58Q7.82-2.49 6.26.84',
    ink,1.34);
  p.stroke('M-2.26.41Q-.55-6.29 6.71-9.09M8.46-9.42L10.64-8.91M11.34-8.37L13.06-7.59',s.rim,1.09);
  p.stroke('M9.86-7.37L8.63-5.03M11.03-6.61L10.4-5.17M6.26.84Q4.72 4.76 1.66 5.83M5.48 4.51L4.02 5.98M1.09-1.53L2.43-3.61',s.knuckle,.72);
  nail(p,s,17.79,-4.33,1.02,.4);
  p.end();p.end();
}

export function articulated(p:Pen,hold:Hold,light:number,near=true,pressure=1,cable?:Cable) {
  const s=complexion(p,unit(light));
  pressure=unit(pressure);
  switch(hold) {
    case 'pinch': return pinch(p,s,pressure);
    case 'support': return cup(p,s,near,pressure);
    case 'point': return point(p,s);
    case 'hawser': return cable?.suspended ? hang(p,s,pressure,cable)
      : haul(p,s,near,pressure,cable??{radius:8,tilt:0});
    case 'grasp': return cable ? brand(p,s,pressure,cable) : fist(p,s,near,pressure,false);
    case 'loop': return fist(p,s,near,pressure,true);
    default: return spread(p,s,hold,near,pressure);
  }
}
