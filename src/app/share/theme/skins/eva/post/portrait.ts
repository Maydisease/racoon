import {Brush,kit,Kit} from '../tram/art';
import {face,tones} from './expression';

export type Who='son'|'father';
export interface Portrait {
  /** Hinge at the back of the jaw. */
  x:number;y:number;t:number;size?:number;
  who?:Who;face?:1|-1;
  lean?:number; gaze?:number; iris?:number; blink?:number;
  smile?:number; speak?:number; sad?:number; resolve?:number;
  wet?:number; wind?:number; light?:number; tear?:number;
  /** Vertical eye-line, in the local frame of the face. */
  pupilY?:number; squint?:number;
  atmosphere?:'coast'|'memory'|'evening'|'glass'|'rain'|'deep';
  strap?:boolean; collar?:boolean;
}

const outline='#2b1c2a';
const lip='#742d33';
export {readerArm,pinch} from './grasp';

function collar(b:Kit,a:Portrait) {
  const {fill,line,wash,ctx}=b;
  const father=a.who==='father',wet=a.wet??0;
  const [key,bright,skin,rust,bounce]=tones(a);
  const evening=a.atmosphere==='evening'||a.atmosphere==='memory';
  const blue=a.atmosphere==='glass'||wet>.5;
  const cloth=father?'#33729a':blue?'#d4d6db':evening?'#ffdfb6':'#f9e7c1';
  const shade=father?'#1b486e':blue?'#85849c':evening?'#b1726c':'#b29189';
  const white=father?'#91bed2':blue?'#ebf4ec':'#fff8df';
  const shadow=father?'#102c50':blue?'#4c455f':'#764959';
  // The jaw casts a shifting shadow on the throat. Tilting the head
  // exposes the warm rim at the front of the neck before the collar rises.
  const neck=father?'M-142 66L-77 10Q-61-27-65-94L53-87Q29 21 75 54L92 98 23 204Z':
    'M-132 76L-72 14Q-57-9-58-105L38-90L42-21Q32 18 57 50L76 74 18 162Z';
  fill(neck,wash(-64,-8,42,18,rust,skin,bright),outline,2.19);
  b.mask(neck,()=>{
    const turn=(a.gaze??0)*43;
    const cast=new Path2D();
    cast.moveTo(-84,-115);
    cast.lineTo(68,-122);cast.lineTo(79,turn-6);
    cast.quadraticCurveTo(40,turn+20,21,turn+10);
    cast.bezierCurveTo(5,turn+24,4,46,15,68);
    cast.quadraticCurveTo(-14,50,-21,31);cast.lineTo(-17,77);
    cast.lineTo(-88,22);cast.closePath();
    fill(cast,wash(-11,-63,-23,45,'#542334',rust,'#bc674f'));
    fill('M-63-34Q-42-21-39-9Q-65 2-64 52L-101 51L-75-33Z M-40-25Q-41 32-14 69L-37 49Z',shadow+'90');
    fill('M-48-19Q-31-3-12 2Q-4 25 7 43Q-16 31-27 16Q-31 1-48-19Z',bounce+'52');
    fill('M30 2L26 21Q33 43 54 53L49 43L56 12Z',rust+'86');
    fill('M-80-48Q-37-60 24-23L10-16Q-6-34-30-24Q-48-22-70-6Z','#51142c56');
    line('M-25-14Q-14 0-11 14Q-8 28-1 35M7 53Q21 66 36 71M19 19L23 26M23 28Q25 39 33 43',rust,1.27);
    line('M37 5Q35 23 49 40M-69-7L-75 12M21 31L28 42M30 44L38 48',key,1.61);
    line('M3 53L9 58M13 63L21 67M18 65L22 72',bounce,1.09);
    if(father)line('M-39-17L-28-7M-29-4Q-21 4-18 17M5 26L14 34M6 31L11 36',lip,.93);
  });
  fill('M-264 263L-253 125Q-246 75-169 51L-107 12-58 27-22 79Q19 116 53 63L128 114 153 340 127 509-207 491Z',
    father?'#15263f':'#972d27',outline,3.14);
  fill('M-60 63L-10 146 6 202-2 162 24 179 19 207 81 129 47 216 58 251 17 299 98 257 68 442-114 462Z',father?'#080e21':'#5f1623');
  line('M-42 71Q14 146 58 75M-31 92Q8 148 47 95','#401423',2.17);
  line('M-18 89Q19 108 50 76M42 110L60 92',father?'#42779b':'#ec7763',1.31);
  fill('M-37 70Q-27 111 8 134Q-21 126-42 101L-48 84Z M19 142Q44 128 56 111Q48 132 43 137L65 127Q42 149 21 182Z',father?'#12213f':'#681f29');
  const cape='M-239 497L-256 349-297 305-308 276Q-300 175-269 117C-258 79-201 53-162 51L-99 5-50 22-36 76-16 125 5 139-27 158 9 234 29 337 0 492Z';
  fill(cape,wash(-256,92,-32,276,white,cloth,cloth,shade),outline,3.25);
  fill('M-275 245L-249 167-239 128-240 173-223 133-220 227-208 213-196 134-177 177-135 139-143 235-124 198-154 324-147 374-104 286-111 238-67 212-18 387-31 499-234 498-257 358-293 311Z',shade);
  fill('M-285 313L-251 260-265 298-204 256-217 281-183 261-208 308-200 391-182 378-208 444-230 433-241 337Z',shadow);
  line('M-215 80Q-190 104-192 139M-203 156L-178 213-165 265M-123 113Q-131 148-152 158M-144 295L-117 243M-122 317Q-118 277-109 268M-60 151L-22 251-8 322',outline,1.79);
  line('M-274 119Q-251 77-195 65M-170 63L-143 47M-247 173L-225 109M-199 93L-190 119',white,3.52);
  fill('M43 64L77 65 123 85Q167 109 161 157L172 247 149 297 153 489H84L102 336 98 246 65 180 93 141 61 120Z',
    wash(94,49,127,320,cloth,shade,cloth),outline,3.02);
  fill('M95 144L147 118 116 187 151 166 117 226 89 206 66 179Z',shadow);
  line('M135 145L108 185M139 212L116 233M113 223L141 249',outline,2.05);
  // Puckered sleeve seams and a button at the far pocket are lit from
  // above. The reflected sea occupies a thinner band below each fold.
  b.mask(cape,()=>{
    fill('M-146 84L-121 78Q-95 119-82 109L-76 136L-35 171L-3 176L-24 202L-62 165L-58 188L-126 124L-143 147Z',shadow+'9f');
    fill('M-123 92Q-168 114-184 138Q-160 109-171 101L-231 131Q-197 67-143 61L-78 28L-62 59Z',white+'89');
    fill('M-126 155L-80 188L-94 180L-109 167Q-77 236-106 272L-109 234L-117 216L-108 208L-137 193Z',cloth+'b2');
    fill('M-277 312L-192 278L-205 310L-236 322L-209 332L-188 322L-220 353L-222 401L-274 351Z',bounce+'44');
    line('M-246 112Q-219 93-187 97Q-140 110-156 217M-158 223L-161 243M-246 117Q-225 101-199 102',shadow,1.37);
    line('M-225 86L-214 79M-209 77L-204 75M-198 73L-191 71M-168 134L-165 151M-164 155L-162 161M-162 176L-161 184M-161 193L-162 198M-162 203L-163 209',white,1.37);
    line('M-128 206L-110 229M-121 204L-110 219M-104 172L-98 178M-198 280L-191 274M-56 216L-51 223M-223 161L-234 193',shade,1.17);
  });
  fill('M123 102Q137 109 146 131L138 121L126 155L116 139L89 147L71 131L81 87Z',shadow+'75');
  line('M146 131L150 139M142 135L146 143M129 136L140 126M116 167L123 159M125 157L129 153',white,1.72);
  if(a.strap!==false&&!father) {
    fill('M88 63L117 76Q7 173-13 244L-119 492H-166L-41 228Q21 110 88 63Z',wash(0,187,43,207,'#372231','#9a572b','#b96f34','#492c30'),outline,3.11);
    line('M101 73Q26 145-36 242L-145 493','#efb676',1.52);
    line('M111 77Q38 142-20 239L-125 486','#592e31',2.16);
    line('M85 80Q48 118 31 137M22 147L17 153M13 157L5 169M-2 182L-6 190M-66 305L-87 349','#ffdc87',1.53);
    for(let j=0;j<16;j++) {
      const k=(j+1)/17;
      const x=(1-k)*(1-k)*97+2*k*(1-k)*23-31*k*k;
      const y=(1-k)*(1-k)*78+2*k*(1-k)*142+246*k*k;
      line([x,y,x-2.33,y+3.31],'#f3bf78',.98);
    }
    fill('M-85 304L-34 328-57 383-109 363Z','#e0a354',outline,3.1);
    fill('M-83 315L-46 332-62 371-100 355Z','#5c3930',outline,2.4);
    line('M-77 342L-47 353',outline,6);
  }
  const flutter=18*(a.wind??.34)*Math.cos(4.2*a.t)*(.87-.6*wet);
  ctx.save();ctx.translate(-62,14);ctx.rotate(flutter*.005);
  fill('M-11-42L19-19Q16 4 39 61L66 144 21 107 30 194 3 155-33 118-18 84-79 118-52 33Z',
    wash(-34,-22,17,126,shade,white,cloth,shade),outline,2.83);
  fill('M-18 83L7 65 18 78 25 113 8 96 26 156 23 171-9 127 4 130Z',shade);
  line('M-70 105L-37 85Q-12 67 7 65L19 79M-28 99L-22 113M19 116L17 137',shadow,1.81);
  line('M-72 105L-51 38-16-33M-9 66L5 61',white,3.1);
  fill('M-10-35L3-14L22 26L11 13L24 62L4 48L-33 60L-17 47L-41 44L-17-21Z',white+'6a');
  line('M-11-35Q-1-9 18 8L22 41M-51 89L-34 81M-31 80L-23 76M-19 74L-8 69M-4 68L4 67M19 90L31 109M32 113L38 122',shade,1.29);
  line('M-70 111L-35 92M-32 90L-21 85M-20 100L-13 111M5 140L18 160',white,1.41);
  ctx.restore();
  fill([46,32,114,58,158+flutter,101,88,84,61,138,62,77],cloth,outline,2.44);
  fill([50,43,104,63,150+flutter,96,109,79,85,79,67,103,61,81],shade+'87');
  line([55,42,109,61,151+flutter,95],white,2.42);
  line([101,71,121,81,135+.67*flutter,88],shade,1.38);
  if(father){
    b.oval(76,123,7.63,7.31,'#2c2d45',outline,1.48);
    b.oval(76,121,6.08,5.85,wash(73,116,77,127,'#a0c5c5','#63778a','#242638'),outline,1.01);
    line([73,121,78,120],outline,1.66);
    line([73,118,75,117,78,117],white,1.04);
  }
}

export function portrait(ctx: Brush,a: Portrait) {
  const b=kit(ctx);
  const size=a.size??1;
  ctx.save();
  ctx.translate(a.x,a.y+Math.sin(a.t*2.41)*2.37*size);
  ctx.scale(size*(a.face??1),size);ctx.rotate((a.lean??0)+.009*Math.sin(a.t*2.23));
  if(a.collar!==false) collar(b,a);
  ctx.rotate((a.gaze??0)+.012*Math.cos(a.t*2.87));
  face(b,a);
  ctx.restore();
}
