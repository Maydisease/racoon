import {crop} from '../../../scenery/paint';
import type {ReelFrame} from '../../../scenery/reel';
import {ink,Pen} from './brush';
import {articulated} from './gesture';

export const coats = [
  ['#311723','#824036','#e99c54'],['#201622','#52374c','#c99761'],
  ['#331421','#86222a','#ec954b'],['#231324','#67443a','#e5974c'],
  ['#151826','#273e47','#b6936e'],['#2d1329','#763446','#d67842'],
  ['#211322','#514438','#c99a57'],['#381626','#aa583c','#f5b168'],
  ['#200d19','#541d2a','#d87546'],['#1c1321','#533343','#b96c4e'],
  ['#191624','#472632','#bf6343'],['#251524','#554439','#d38b4e'],
];

/** Each profile has an independent neck pivot. The warm side of a face
 * points towards the brand; the side under the coif stays in half-light. */
function profile(p:Pen,n:number) {
  const [dark,cloth,rim]=coats[n];
  const k=n%4, old=n===8||n===11||n===9;
  const skin=p.grad(-13,-182,30,-170,old?'#5c3031':'#6e3026','#b46346',n%3?'#fdb678':'#ec9457','#ffd590');
  const hair=old?'#67514b':n===1?'#78422c':'#341922';
  const light=old?'#d2ad7c':'#af623b';
  const beard=k===0||k===3;
  const cap=p.grad(-39,-185,28,-222,dark,cloth,dark,rim);
  if(k===1||n===6) {
    p.shape('M-13-187Q-23-186-31-193Q-43-208-30-216Q-17-224-12-210Z',
      p.grad(-35,-194,-13,-208,hair,light,hair),ink,1.74);
    p.stroke('M-31-212Q-36-205-28-196M-27-215Q-19-199-31-201M-33-199L-28-196',light,.77);
  }
  const head='M-17-185Q-21-211 3-215Q24-215 29-198L29-190 27-185Q27-182 33.5-179Q35-177.9 29-176L29.7-172 28.2-170.6 29-169 27-167Q28-160 22.3-160L13-161Q7-162-1-168L-13-176Z';
  p.shape(head,skin,ink,1.78);
  p.clip(head);
  p.shape('M-24-200Q8-219 37-201L34-191 25-190Q18-198 11-190L8-183 12-178 5-176Q9-166 21-161L-5-162Z','#79262b62');
  p.shape('M6-188L15-191 23-189Q13-189 10-184L12-179 9-181Z','#73313586');
  p.pool(15,-175,14,9,'#e0583977','#e15f392f','#e15f3900');
  p.stroke('M28-194L28-191M27-184L28-181 32-178.4 29-177M26-166L25-162 21-162','#fff2ba',1.09);
  p.end();
  p.shape('M-18-174Q-35-193-20-212Q-5-228 13-218C29-213 34-202 32-193L27-198 28-193Q22-193 16-199L18-193Q11-195 7-201L9-195 3-198Q3-183-1-179L-3-186-5-177-12-175-11-170Z',
    p.wash(-220,-172,hair,'#23141c',hair),ink,1.58);
  p.stroke('M-10-207Q-2-209 7-201M8-205Q12-199 15-198M14-204L22-198M23-203L30-197M-16-200Q-8-196-7-187M-.5-195L-.5-189',light,.85);
  p.shape('M-3-184Q-8-190-11-186Q-16-176-5-174L-2-175',p.grad(-11,-185,-4,-176,'#c98455','#913c32','#d8925d'),ink,1.18);
  p.stroke('M-10-182Q-8-187-5-181L-7-180-5-178M-4.7-183L-3-180','#5e2028',.98);
  p.stroke('M-10-185L-8-186M-8-177L-6-176','#ffbf6e',.89);
  if(!beard)p.oval(-5.38,-173.88,1.56,2.14,'#ffbd59',ink,.78);
  // Preserve the iris even on the smallest terrace figures.
  p.shape(beard?'M10-188Q14-193 23-189L24-187Q15-190 10-187Z':
    'M10-188Q13-193 20-191L24-191Q23-189 19-189Q14-190 10-188Z',hair,ink,.84);
  p.shape('M11.9-183Q17-187.7 23-184Q22-177 13-181Z','#ffdfb1','#6c2a2b',.78);
  p.oval(19.71,-183,2.87,3.18,'#6f392e',ink,.83);
  p.oval(20.2,-183.56,1.7,2.06,ink);
  p.oval(20.71,-184.46,.93,.86,'#fff5cc');
  p.shape('M9.1-185L12-184.66Q16-188 23.7-185L23-183.44Q17-185 12-182Z',ink);
  p.stroke('M11-181L13-180M14-179L18-179M23-179L24-180M27-178L25-177M24-175L26-174','#78352f',.68);
  p.stroke('M14-176L16-177.6M16-175.7L17.6-177.1M18-175.2L19.42-176.8','#ae5635',.65);
  p.stroke(n%3===0?'M19-171Q23-172 28-171':'M19-171.8Q23.5-169.9 28-171',ink,1.26);
  p.stroke('M22-168.4L25-168.7','#ffdf94',.84);
  if(old)p.stroke('M8-180L11-179M8-178L11-177M18-178L22-179M21-174L18-170M17-171L16-169','#7c3832',.69);
  if(beard) {
    p.shape('M-2-183L4-177 13-172Q20-174 25-172L29-173 29-168 31-162 28-161 28-156 25-157 24-152 20-153 16-150 14-154 9-153 6-158 5-156Q-4-169-2-183Z',
      p.grad(-5,-171,29,-164,'#1e101a',hair,hair,light),ink,1.59);
    p.shape('M15-170L19-171 26-169 28-171 28-168 22-168Z',ink);
    p.stroke('M1-175L6-167M9-171L12-166M5-167L9-162M11-164L13-160M12-163L15-160M19-165L19-161M24-163L23-160M21-157L20-155M25-165L27-166',light,.84);
    p.stroke('M16-170L19-171M20-171L24-170M26-167L27-164M27-163L26-161M24-159L23-156','#f5b369',.78);
    p.comb([-1,-173],[12,-159],[5,-.5],9,'#26101c81',.61);
  }
  if(k===0) {
    // Hammered, fluted iron sallet. Each plate gets a reflected strip.
    p.shape('M-32-196Q-31-218-9-224L-5-227 4-226 7-224Q26-224 32-201L38-194Q30-190 22-192Q-8-196-35-187Z',
      p.grad(-30,-210,29,-214,'#2a1d25','#776050','#432f32','#372939','#ae7851','#f5bc67'),ink,1.89);
    p.shape('M-8-225L0-227Q-6-212-4-199L-11-198Q-14-215-8-225Z',
      p.grad(-12,-214,-2,-214,'#42333b','#c58555','#493038'),ink,.88);
    p.shape('M-34-196Q-14-204 31-199L38-194Q14-199-35-188Z',
      p.wash(-200,-190,'#5d3d34','#2a1c24','#976347'),ink,1.05);
    p.stroke('M-25-206Q-23-216-12-220M-8-223Q-11-211-9-200M11-222Q22-216 24-201M-30-196Q-8-202 26-198M27-198L32-197M-21-192L-4-195','#edaa60',1.07);
    for(let i=0;i<7;i++) {
      const x=-25+i*8.47,y=-196.21+x*x*.004;
      p.oval(x,y,1.32,1.29,'#4f3432',ink,.83);
      p.oval(x+.32,y-.5,.59,.52,'#ffce78');
    }
    p.stroke('M19-218L21-215M21-212L23-208M-18-212L-16-215M11-206L13-208','#fed79498',.73);
  } else if(k===1) {
    p.shape('M-33-199Q-25-221-11-225Q7-229 22-220L34-202Q15-210 1-202L-3-185Q-9-190-14-181L-19-172Q-30-181-33-199Z',
      p.grad(-33,-182,7,-225,'#603436','#a0684e','#d7a06b','#f1bd7c'),ink,1.77);
    p.shape('M-27-199Q-22-212 2-218L-6-213Q3-215 14-213Q-10-212-20-199L-17-206ZM-20-176L-12-201-10-193-4-199-7-190Z','#7e3f3284');
    p.stroke('M-18-221Q-15-224-6-224M-11-221L-3-223M2-222Q19-221 24-213M-22-199Q-10-211 9-211M-4-203Q13-211 30-204','#ffe5a4',1.02);
    p.stroke('M-11-218L4-221M-28-205Q-24-211-19-213M-27-188L-24-197M-17-183L-13-194M3-203Q16-207 28-203','#71332d',.97);
    p.comb([-28,-192],[-22,-181],[4,-7],8,'#51243582',.58);
  } else if(k===2) {
    p.shape('M-24-203Q-39-207-30-220L-11-222Q15-231 27-214L34-206Q12-213-17-200L-27-195Z',cap,ink,1.88);
    p.shape('M-29-204Q-11-219 26-214L34-206Q1-208-27-195Z',
      p.grad(-23,-205,31,-210,dark,cloth,rim),ink,1.28);
    p.stroke('M-27-198Q-8-210 29-209M-19-208Q-4-215 16-214M-19-220L-11-221M11-223Q23-220 25-216',rim,1.1);
    p.stroke('M-22-205L-21-201M-16-207L-14-203M-9-210L-8-206M-1-212L0-208M7-213L8-209M16-213L17-209','#2c102273',1.27);
    p.oval(-16,-204,2.6,2.8,rim,ink,1.07);
  } else {
    p.shape('M-30-158Q-51-181-35-205Q-19-227 8-223L22-220 36-211Q8-215-6-197Q-16-178 1-154L-17-159-20-155Z',cap,ink,1.83);
    p.shape('M-35-184Q-31-201-19-206L-26-197Q-20-202-15-200Q-28-192-29-177L-30-183ZM-26-161Q-15-165-12-179L-19-173-16-180Z','#130915a0');
    p.stroke('M-32-199Q-25-213-13-217M-12-217L-3-219M-8-197Q8-216 31-211M-13-182Q-11-196-8-197M-17-162L-12-163M-21-159L-27-168',rim,1.02);
    p.stroke('M-39-184L-35-174M-31-184Q-29-195-20-201M-2-217L13-220M-6-204L-1-208','#211121',1.02);
    p.comb([-7,-203],[27,-213],[4,-3],14,'#f8b66987',.71);
  }
}

function robe(p:Pen,n:number):void {
  const [shade,cloth,rim]=coats[n];
  const apron=n%3===1;
  const wool=p.grad(-46,-114,52,-123,shade,cloth,shade,cloth,rim);
  const skirt=apron?
    'M-22-161Q-45-155-35-124L-29-100-59-43Q-32-34-16-36L-10-38 6-35Q33-36 53-43L27-112 32-141Q27-164-8-167Z':
    'M-28-162Q-42-158-36-130L-28-90-44-62Q-20-52-4-54L4-56 8-53Q37-54 47-63L30-110 32-141Q19-173-28-162Z';
  p.shape('M-22-170L15-169 24-149-23-147Z','#8d4330',ink,1.89);
  p.shape(skirt,wool,ink,1.98);
  p.clip(skirt);
  p.shape('M-48-138L-25-156-4-138Q-16-97-36-46L-52-30-30-101Z','#16081872');
  if(apron) {
    p.shape('M-12-144L9-136 25-151 31-143 29-109 40-39 21-33 3-36-6-33-32-37-14-105Z',
      p.grad(-26,-103,37,-106,'#582c29','#ad7050','#edb579','#9e5b41','#e4a368'),ink,1.54);
    p.shape('M-15-97L17-111 34-101 24-87 25-97 13-91Q12-72 21-66L13-70 15-58Q6-71 7-88L-4-75-4-82-15-77Z','#7127327d');
    p.stroke('M-10-107L7-116 5-138M-15-58L-8-89M1-85L-5-51M16-90Q16-72 28-61M23-75L25-68M-16-49L-12-65M16-56L18-48','#64222a',1);
    p.stroke('M-12-39Q8-37 37-43M-26-41L-10-80M25-97L33-65M27-117L31-125','#ffcc84',1.28);
  } else {
    p.shape('M-21-99L11-108 19-101 31-70 29-66 34-59Q15-53-11-52L-7-84Z',cloth,ink,1.16);
    p.shape('M-11-93L11-98-4-90 1-82-3-83 0-61ZM11-93L16-88 24-67 17-79 17-71Z',shade);
    p.stroke('M-20-83L-26-68M-14-76L-21-62M-4-83L1-62M6-91L8-72M31-92L37-72M-26-89L-37-69',ink,1.07);
    p.stroke('M-40-65Q-25-58-9-58M-5-58L0-59M8-57Q26-57 44-66M9-89L11-76M20-96L27-76M27-74L30-66',rim,.94);
    for(let i=0;i<4;i++)p.oval(5+1.2*i,-89+8*i,1.32,1.47,rim,ink,.75);
  }
  p.stroke('M-31-82L-39-61M-17-144L-11-128M-29-123Q-24-111-11-108M-12-106L-19-119M20-124L26-130',ink,1.29);
  p.stroke('M-26-113L-13-107M24-146Q31-136 29-113M10-127L13-126M-37-75L-44-61',rim,1.17);
  p.comb([-39,-78],[-26,-119],[16,7],12,'#1e0e188a');
  p.comb([10,-104],[27,-110],[6,7],9,'#1e0e188a',.66);
  p.hatch(-52,-165,102,132,32,'#fb9d65a9');
  p.end();
  p.shape('M-34-156L-24-169 3-160 24-160 33-150 32-143 19-136-3-137-15-140Z',
    p.wash(-167,-135,rim,cloth,shade),ink,1.73);
  p.shape('M-18-161Q-6-155 26-155Q22-150 7-149L16-151Q-9-150-18-161ZM1-140L18-146Q15-140 6-139Z',shade);
  p.stroke('M-24-161Q-5-150 27-154M-4-147L14-149M9-140Q24-141 30-149',ink,1.09);
  p.stroke('M-26-165Q-17-163-4-158M16-157L23-157 29-150M10-144Q23-145 28-150',rim,1.16);
  p.oval(22,-144,4.58,4.67,'#3e2229',rim,1.27);
  p.shape('M22-148L24-144 22-141 20-144Z','#f3ae55',ink,.71);
  p.shape('M-32-106L28-110 31-98-32-94Z',p.wash(-110,-94,'#ac6d40','#522228','#351324'),ink,1.82);
  p.stroke('M-28-104L26-108M-17-99L2-100M19-100L28-101','#c48753',.86);
  p.shape('M3-109L17-109 19-99 4-98Z','#573125','#e5ac58',1.62);
  p.stroke('M7-106L7-101M13-104L21-105','#d09155',1.35);
  if(n%3===0) {
    p.shape('M-39-96Q-23-107-14-97L-10-80-30-73-42-78Z',p.wash(-101,-74,'#b67040','#562022','#3b1721'),ink,1.38);
    p.stroke('M-41-95Q-29-84-15-95M-38-79L-29-76-15-80M-38-95L-25-99',rim,1.08);
    p.oval(-27,-89,1.86,1.96,'#dea357',ink,.93);
    p.stroke('M-35-95L-34-94M-33-93L-31-93M-26-95L-22-95','#ca8151',.73);
  }
}

/** A folded elbow and a stitched wrist, aligned with the two arm bones. */
function sleeve(p:Pen,n:number,lower:boolean) {
  const [dark,cloth,rim]=coats[n];
  const wool=p.wash(-16,17,rim,cloth,cloth,dark);
  if(!lower) {
    p.shape('M-15-1Q-13-15 1-16Q16-18 28-14L34-15 42-13 46-15Q60-15 62-5Q68 10 53 14L45 13 41 16 28 14Q11 18-3 15Q-14 14-15-1Z',wool,ink,1.87);
    p.shape('M-14 4Q-11 11 3 9L20 3 15 8Q21 7 27-1L26 5 36 2 30 8 42 6Q28 14 9 15Q-6 17-14 4Z',dark);
    p.shape('M25-13Q37-12 44-4L41-10 52-6Q39-16 33-13Z',dark);
    p.stroke('M-10-8Q-4-16 12-14M17-15L27-13M32-13L38-12M44-12L50-13M1 8L14 4M25 6L29 4',rim,1.11);
    p.stroke('M-9-1Q-9 10 9 5M8 11L18 7M18-9L28-7M30-10Q40-8 42 .5M34-5L38 1M40-10L45-8',ink,.91);
    p.comb([2,13],[22,9],[-3,-5],9,'#140b1870',.65);
    if(n%4===0) {
      p.shape('M-17-4Q-17-13-7-17L10-18 15-15 15-11Q25 7 10 17Q-12 19-17-4Z',
        p.wash(-18,17,'#b67845','#5d4746','#31212d','#492e32'),ink,1.43);
      p.stroke('M-14-10Q-1-21 9-15M10-14Q22 6 9 15M-13-4L-7-7M-10 5L-4 2',rim,.98);
      p.stroke('M6-13Q18 6 6 16M-9-8L0-12M-8 10L0 5',ink,.83);
      p.oval(8,-8,1.56,1.66,'#f2ae5b',ink,.76);
      p.oval(10,7,1.56,1.66,'#c8894a',ink,.76);
    }
  } else {
    p.shape('M-14-6Q-10-17 3-16L14-14 19-15 32-12 40-13 49-11 50 10 31 11Q23 17 3 15Q-15 17-14-6Z',wool,ink,1.79);
    p.shape('M-13 1Q-10 10 1 8Q14 6 19-5Q20 1 14 6L26 2 22 8 35 6 33 10Q23 15 2 14Q-9 14-13 1Z',dark);
    p.shape('M-9-11Q4-9 15-2L10-7 22-4 16-11 2-15 4-12Z',dark);
    p.stroke('M-9-11L-3-15 2-15M5-14L15-12M20-13L29-11M1-8L6-6M15 6L24 2',rim,1.02);
    p.stroke('M-2-10Q10-7 12-1M18-11Q29-5 25 4M-9 7Q-3 13 9 8M15 10L22 7',ink,1.13);
    p.comb([-6,12],[12,11],[3,-6],8,'#140b1880',.71);
    p.shape('M33-13L46-14Q54-10 51 10L34 13Q40 4 33-13Z',
      p.wash(-14,13,rim,n%2?'#a65a38':cloth,dark),ink,1.58);
    p.stroke('M36-11Q42 0 37 11M43-12Q50 1 46 10',rim,.92);
    p.stroke('M39-9L40-6M41-4L42-1M42 2L42 4M41 6L40 9M45-11L47-8',ink,.79);
  }
}

function boot(p:Pen,n:number) {
  const [dark,cloth,rim]=coats[n];
  p.shape('M-11-20L9-19 7-6Q9-2 16-1Q24-.7 22 9L13 10-2 8-3 11-11 10-11 2-10-4-12-8Z',
    p.grad(-12,-2,12,-4,'#160e1a','#47272a',dark,'#834831'),ink,1.69);
  p.shape('M-13-21L9-22 12-16Q1-12-13-14Z',p.wash(-22,-14,cloth,dark),ink,1.41);
  p.shape('M-11 6L4 6 21 5 23 8Q19 12 11 11L-.9 9-3 11-11 11Z','#21101a',ink,1.1);
  p.stroke('M-9 5L5 6 19 5M-8-15L10-17M-1-11L6-10M2-7L9-7M9-3L13-2M11 1L17 1',rim,.91);
  p.stroke('M-5-11L-1-9M-6-9L-1-7M1-3L5-5M-5 3L8 3',ink,.91);
}

// [source x,y,w,h, pivot x,y] in each tile. The anatomy of a crowd member
// can change pose without re-inking several hundred strokes every sample.
const parts={
  head:[0,0,105,92,51,233],
  chest:[0,92,128,147,66,268],
  upper:[0,240,93,44,22,262],
  lower:[94,240,98,44,115,262],
  fist:[107,0,85,68,148,32],
  boot:[129,69,63,61,153,105],
  loose:[129,131,63,58,156,160],
} as const;
type Part=keyof typeof parts;
const width=192,height=284;
const columns=6,rows=coats.length/columns;

export const costumes=crop(ctx=>{
  const p=new Pen(ctx,45311);
  for(let i=0;i<coats.length;i++) {
    p.begin((i%columns)*width,Math.floor(i/columns)*height);
    const place=(name:Part,paint:()=>void)=>{
      const slot=parts[name];
      p.begin(slot[4],slot[5]);
      paint();p.end();
    };
    place('head',()=>profile(p,i));
    place('chest',()=>robe(p,i));
    place('upper',()=>sleeve(p,i,false));
    place('lower',()=>sleeve(p,i,true));
    place('boot',()=>boot(p,i));
    place('fist',()=>articulated(p,i%3===1?'loop':'grasp',.68,true,.87,{radius:7.5,tilt:.59}));
    place('loose',()=>articulated(p,'rest',.22,false,.71));
    p.end();
  }
},[0,0,width*columns,height*rows],1.72);

interface Piece {
  image:HTMLCanvasElement;
  x:number; y:number; w:number; h:number;
}

// Each of the thirty walkers has ten independently posed parts. WebKit
// resamples the source rectangle for each nine-argument drawImage. Cut the
// seven reusable pieces per costume once for the lifetime of this reel.
function wardrobe() {
  const pieces=coats.map(()=>new Map<Part,Piece>());
  return {
    pieces,
    destroy() {
      for(const outfit of pieces) {
        outfit.forEach(({image})=>image.width=0);
        outfit.clear();
      }
    },
  };
}

export function dressed(p:Pen,f:ReelFrame,n:number,name:Part) {
  const outfit=f.surfaces?.get(wardrobe)?.pieces[n];
  const piece=outfit?.get(name);
  if(piece) {
    p.ctx.drawImage(piece.image,piece.x,piece.y,piece.w,piece.h);
    return;
  }
  const sheet=f.layers[3];
  const [x,y,w,h,px,py]=parts[name];
  const u=sheet.width/(columns*width),v=sheet.height/(rows*height);
  const tx=n%columns*width+x,ty=Math.floor(n/columns)*height+y;
  const sx=tx*u,sy=ty*v;
  if(outfit) {
    // Copy whole texels without a first interpolation. Compensate for the
    // fractional origin at the pivot, keeping fingers locked to the shaft.
    // Multiply before dividing so a sleeve against the last row never
    // rounds up past the bitmap (WebKit then drops the entire draw).
    const left=Math.floor(tx*sheet.width/(columns*width));
    const top=Math.floor(ty*sheet.height/(rows*height));
    const image=document.createElement('canvas');
    image.width=Math.ceil((tx+w)*sheet.width/(columns*width))-left;
    image.height=Math.ceil((ty+h)*sheet.height/(rows*height))-top;
    const ctx=image.getContext('2d');
    if(ctx) {
      ctx.drawImage(sheet,left,top,image.width,image.height,0,0,image.width,image.height);
      const dx=x-px-(sx-left)/u,dy=y-py-(sy-top)/v;
      const dw=image.width/u,dh=image.height/v;
      outfit.set(name,{image,x:dx,y:dy,w:dw,h:dh});
      p.ctx.drawImage(image,dx,dy,dw,dh);
      return;
    }
  }
  p.ctx.drawImage(sheet,sx,sy,w*u,h*v,x-px,y-py,w,h);
}
