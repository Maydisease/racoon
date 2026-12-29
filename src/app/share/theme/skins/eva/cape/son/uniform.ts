import {satchel} from '../../post/leather';
import {Kit} from '../../tram/art';
import {Model} from './motion';

const ink='#342235',linen='#ffecc5',snow='#fff9dd',shade='#c99171';

function tails(b:Kit,m:Model) {
  const {fill,line,mask,wash}=b;
  const {wind:w,t}=m;
  const fold=Math.sin(t*5.54+.12),lift=Math.sin(t*3.16-1.28),tail=Math.sin(t*6.67+.29);
  const x=-137-133*w-15*fold,y=25-81*w+24*lift+11*tail;
  const p=new Path2D();
  p.moveTo(-41,-236);
  p.bezierCurveTo(-85,-162,-95-75*w,-121,-41-79*w+17*fold,-41);
  p.bezierCurveTo(x+65,-42-78*w+29*fold,x+23,y-10,x,y+7);
  p.quadraticCurveTo(x+27,y+51,x+49,y+82);
  p.bezierCurveTo(x+97,y+54+21*tail,-189,36-33*w+12*lift,-112,37+22*lift);
  p.quadraticCurveTo(-84,41+4*lift,-52,12);
  fill(p,wash(x,y,x+172,-158,linen,'#e7b485','#a9736c'),ink,4.22);
  mask(p,()=>{
    const shadePath=new Path2D();
    shadePath.moveTo(x-6,y+2);
    shadePath.bezierCurveTo(x+57,y-23,x+36,y+66,x+73,y+95);
    shadePath.lineTo(x,y+92);
    fill(shadePath,shade);
    const wrinkle=new Path2D();
    wrinkle.moveTo(-60,-170);
    wrinkle.bezierCurveTo(-91,-100-33*w,-131,-19-53*w+17*fold,x+64,y+36);
    line(wrinkle,'#be805f',3.03);
    line([x+9,y+14,x+39,y+5,x+81,y+9,x+118,y+26],snow,4.62);
    line([x+14,y+14,x+41,y+53,x+48,y+69,x+96,y+49],'#9c6655',2.68);
    line([x+58,y+77,x+109,y+47,x+121,y+48],snow,2.57);
  });
}

function shirt(b:Kit) {
  const {fill,line,wash,oval}=b;
  fill('M-69 3L-71-101-78-175Q-104-249-41-279L-27-298 34-292 42-277 71-262 83-201 72-151 88-87 73-64 93-36 84 3 22-5-21 12Z',
    wash(-75,-190,73,-98,'#c99171',linen,snow),ink,5.21);
  fill('M-68-242L-28-278 12-232 28-181-14-82 33-102 7-77 72-83 53-56 76-39 56-24-66-37Z','#ddab7e');
  fill('M-64-211L-19-178-38-132-5-158-54-72-58-23-71-51Z','#a67065');
  fill('M22-205L46-256 74-202 66-132 70-117 34-107 53-161Z',snow);
  fill('M32-289L59-255 72-222 65-170 53-101 84-68 83-14 49 1 12-18 29-92 24-184 16-224Z',
    wash(26,-204,78,-193,'#76232b','#972d27','#c1442d'),ink,3.8);
  fill('M46-221L63-184 45-110 55-91 36-94 33-147 46-136Z','#c14a32');
  line('M27-204L50-160M39-80L73-58M45-30L74-21','#e67253',2.97);
  fill('M54-280L75-268 89-216 75-189 75-141 60-157 63-221Z',linen,ink,3.75);
  fill('M10-226Q29-202 31-173L39-139 28-104 34-52 21-9-4-1 8-41 2-97 18-151Z',linen,'#925448',3.11);
  line('M63-251L81-212M66-169L71-160M20-180L28-142 20-114M20-76L24-42 13-15',snow,3.88);
  line('M-3-29L13-36M38-78L47-63M-55-63L-22-76M-51-120L-37-157','#ad6856',2.51);
  for(const [x,y] of [[24,-139],[17,-90],[19,-43]])oval(x,y,3.17,3.28,'#fff6e2','#8d584d',1.36);
}

function back(b:Kit) {
  const {fill,line,wash}=b;
  fill('M-96-6L-78-99-91-161-111-236Q-103-271-46-281L-27-301 28-300 47-284Q95-281 107-254L93-148 78-119 91-85 76-68 99-26 96 4 53 8 12-1-37 16Z',
    wash(-81,-91,86,-152,'#ad7767','#edd0a3',linen,snow),ink,4.81);
  fill('M-83-223L-40-246-4-211-27-207 16-155-35-187-58-152-32-103-12-69 51-104 27-74 77-91 55-60 4-30-24-12-86-11-73-96Z',shade);
  fill('M19-250L52-271 85-240 67-173 74-155 47-115 43-169 6-188 52-183Z',snow);
  fill('M-77-235L-94-202-67-147-77-88-62-38-42-56-60-112-57-192Z','#9c6862');
  line('M-88-225Q-11-197 87-230M-80-218Q-7-193 79-223M-5-210L-10-187 11-140M-63-99L-23-47 21-65M-14-27L74-76M51-112L69-124M-58-3L11-12 44-4','#a2695b',2.37);
  line('M10-214L21-179M43-206L71-218M72-170L89-205M83-57L92-28 92-5',snow,3.58);
}

export function uniform(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  ctx.save();ctx.translate(m.hip.x,m.hip.y);ctx.rotate(m.lean);
  fill('M-68-50L78-53 69 43 10 56-59 41Z','#202338','#111524',3.86);
  tails(b,m);
  if(m.back)back(b);else shirt(b);
  fill('M-31-345L32-354 37-287 56-266Q53-241 27-228L-10-270-33-279Z',
    wash(-32,-280,56,-283,'#aa5349','#df8257','#ffb574'),ink,3.49);
  fill('M-28-340L34-349 35-312 10-297 14-266-20-297Z','#9a4745');
  if(!m.back) {
    line('M17-245L30-227 51-243','#e67253',4.21);
    fill('M-42-283L-26-310 8-280 30-221 42-161 5-196-10-242-46-246Z',linen,ink,3.99);
    fill('M-32-275L-7-276 13-243 28-199 5-218-9-250-38-254Z','#e1ab84');
    line('M-21-297L2-276 24-219M14-196L30-177',snow,4.7);
  }else{
    fill('M-56-261L-44-296Q-10-310 43-294L56-264 43-253-9-264-38-253Z',linen,ink,3.8);
    fill('M-53-264L-42-292-29-273 10-268 43-253-8-263-38-254Z',shade);
    line('M-39-292Q-7-305 41-290L51-267',snow,3.28);
  }
  satchel(b,m.back,.043*Math.sin(m.t*2.81)-m.lean*.76-m.wind*.147);
  ctx.restore();
}
