import {Kit} from '../tram/art';
import type {Portrait} from './portrait';

const ink='#100f1c';
const deep='#101122';

/** The father's off-centre part and close-cropped temples let the eye
 * distinguish the two men even in a very faint double exposure. */
function father(b:Kit,a:Portrait,edge:string) {
  const {ctx,fill,line,mask,wash}=b;
  const cool=a.atmosphere==='glass';
  const shape='M-7-75L-25-88Q-44-73-53-48L-65-67L-63-61Q-81-70-84-90L-91-86L-87-113L-92-111Q-96-142-83-158L-93-154Q-87-177-66-189L-72-190Q-56-201-33-207L-39-210L-20-210Q-11-217 16-217L9-223Q38-225 56-213L59-219Q79-212 85-205L96-209L94-201Q115-192 118-170L113-177Q118-164 112-148Q109-162 102-165L103-149Q91-160 75-158L61-159L64-155Q41-163 32-151L19-142L26-141L7-121L9-113L6-91L3-97L-1-71Z';
  fill(shape,wash(-86,-88,70,-221,'#161326','#2f2335','#1e1b2a',cool?'#425064':'#543d45'),ink,2.32);
  mask(shape,()=>{
    fill('M-90-109Q-62-112-55-127Q-21-157 28-155Q-9-113-16-60L-62-51L-84-87Z',wash(-82,-99,20,-122,'#211d2f','#544758','#2b2639'));
    fill('M-84-159Q-61-192-33-191L-42-186Q-31-193-13-193L-15-189Q18-209 53-199L40-197Q62-196 81-187L66-187Q74-182 83-178L52-184Q12-190-15-180L-10-185Q-32-180-56-171L-46-177Z',cool?'#546481':'#634951');
    fill('M15-151Q48-181 106-168L78-169L98-157L83-161L46-152L15-145Z',ink);
    fill('M-84-132Q-30-152 0-146L-11-138Q-57-140-76-112L-68-129Z','#211827');
    line('M-70-164Q-14-194 66-172M-74-153L-61-161M-47-166Q-22-176 24-176M38-174Q68-180 98-170M-17-205Q18-215 41-206M25-201L43-203M81-189Q103-181 107-170','#0e122370',1.38);
    line('M-84-128L-61-142M-50-145Q-23-155-9-153M-32-147L-17-150M-71-106L-62-113M-30-134L-15-137','#78738592',1.16);
    // Sweep the silver strands along the skull. They narrow to their
    // roots so there is no block of parallel bars at the temple.
    const silver=cool?'#88adc2':'#a5908d';
    for(let j=0;j<19;j++) {
      const x=-34+j*1.77,y=-103-Math.sin(j*.33)*3.2-j*.04;
      const strand=new Path2D();
      const dx=5+Math.cos(j*.81)*5.44;
      strand.moveTo(x,y);
      strand.quadraticCurveTo(x-1.2,y-11.7,x+dx,-130-j*.76);
      strand.quadraticCurveTo(x-.08,y-7.1,x+2.48,y+4.86);
      fill(strand,j%4===1?silver:j%2===1?'#796371':cool?'#74909f':'#837784');
    }
    line('M-41-120Q-38-129-21-136M-38-124L-32-131M-16-128L-7-141M-7-135Q-2-143 12-150M-11-108L-10-99',silver,1.05);
  });
  line('M-80-168Q-75-176-61-185M-58-189L-42-196M-32-200Q-13-209 2-209M47-212Q62-207 67-201M94-196Q112-188 114-171M103-167L109-162',edge,1.34);
  line('M-65-168Q-51-180-27-184M-23-186L-11-188M11-193L26-193M37-193Q64-193 74-183M-51-165L-41-170M78-190L91-184',cool?'#8496a97b':'#dc967c78',1.16);
  ctx.save();ctx.translate(71,-198);ctx.rotate(.034*Math.sin(a.t*2.08));
  fill('M-22 1Q34 0 34 43Q30 35 14 32Q27 33 31 37Q23 7-22 1Z','#282234');
  line('M-9 1Q14 4 20 11M25 17Q34 26 35 44',ink,1.02);
  ctx.restore();
}

function son(b:Kit,a:Portrait,edge:string) {
  const {ctx,fill,line,mask,wash}=b;
  const {t,wind=.3,wet=0}=a;
  const cool=a.atmosphere==='glass'||wet>.5;
  const gust=wind*(1-.58*wet);
  const violet=cool?'#2f3c59':'#352d46';
  const sheen=cool?'#607998':'#8d6570';
  const body='M-8-66Q-12-88-25-89Q-43-87-43-70L-48-47L-53-53L-57-35Q-69-48-74-66L-81-54L-86-78L-96-69Q-102-82-105-102L-117-98L-111-116L-121-120L-108-134L-121-136Q-109-156-95-167L-107-170Q-92-188-67-191L-77-202Q-61-210-45-208L-46-215L-27-214Q-9-235 19-227L17-236Q36-231 47-221L62-226L71-217L99-214L93-205Q117-189 124-171L113-176Q122-153 114-140L108-148L102-128L93-144L90-134L80-149Q78-139 66-131L67-144L51-132L56-146Q39-121 22-116L23-127Q18-116 9-111L10-99L0-89L-1-76L-4-79Z';
  fill(body,wash(-116,-60,88,-215,deep,'#17182b','#151427',violet),ink,2.11);
  mask(body,()=>{
    // Separate the crown into two broad planes before breaking up the
    // bands with individual blades. Leave the dark masses intact.
    fill('M-122-108Q-65-155-20-160L-31-143Q-9-159 18-151L12-125L-5-69L-62-19L-114-74Z','#0a0e1bc4');
    fill('M-94-150Q-72-178-41-182L-60-181Q-40-193-25-190L-30-194L-7-191Q8-199 21-191L20-197Q50-189 63-179Q39-183 32-177L48-174Q3-176-29-151L-22-166Q-52-146-59-138L-58-151Q-72-148-83-133L-76-145Z',violet);
    fill('M-77-174Q-36-191-27-187L-15-184Q-36-185-49-179L-46-182Z M-5-184L-15-188L5-186L19-187L43-182L17-182L7-178Z',sheen+'54');
    fill('M-96-96Q-81-136-36-142Q-60-136-77-111L-69-112L-92-80L-87-103Z M-53-102Q-35-130 1-131L-15-123L-12-121L-28-118Z',violet);
    fill('M8-217Q54-223 82-193Q70-199 47-204Q63-200 78-186Q56-195 41-194Q39-208 8-217Z M71-190Q97-187 116-162L102-171L111-158L85-177Z',sheen+'79');
    fill('M-5-132Q20-163 56-167L45-166Q40-143 16-134L21-145Z M57-159Q81-186 111-153L97-153L89-143L72-150Z','#0b0c1b');
    line('M-115-134Q-98-146-85-151M-102-119L-89-128M-81-89Q-72-118-46-133M-48-108Q-37-123-19-129M-57-95Q-55-107-44-117M-39-142Q-24-163 1-166M-22-148L-11-155M-26-93L-29-109M-43-57L-37-78M-18-119L-10-126M71-212Q89-208 101-192',sheen+'86',1.28);
    line('M-37-135Q-30-152 2-176M-91-163Q-71-186-33-190M-71-171Q-54-181-33-181M-67-158Q-32-179-11-183M-9-191Q19-203 40-191M23-177L60-179M-44-204Q-16-202-2-196M51-202Q75-195 82-179M82-181Q99-171 109-153M-87-130L-79-132M-53-154L-27-174',ink+'a6',1);
    line('M-75-164Q-51-181-24-183M-53-163L-31-176M-18-185L-10-186M3-183L10-184M24-183L37-181M68-190L84-182M-71-133L-79-126M-2-147L9-154',sheen+'ac',1.2);
    line('M-70-187L-62-190M-38-186L-32-187M-26-183L-14-185M16-187L29-186M38-210L47-207M57-203L64-199M87-186L94-181M80-174L84-172',edge+'aa',1.01);
  });
  // Each set of locks has a different attachment, weight and phase.
  for(let j=0;j<7;j++){
    const x=-61-29*Math.sin(j*.477);
    const y=-59-20*j;
    const wave=Math.sin(t*3.24-.54*j)+.49*Math.cos(t*4.42-.87*j);
    ctx.save();ctx.translate(x,y);
    ctx.rotate(.42-j*.098+Math.sin(j*1.23)*.27+(.032+gust*.184)*wave);
    ctx.scale(.52+.13*gust+.33*Math.sin(j*.9),.76+.21*Math.sin(j*1.6));
    fill('M0-11Q-31-14-55 8Q-41 3-35 1Q-49 22-65 17Q-36 36-13 12L-7 0Z',deep);
    line('M-1-11Q-31-15-55 8M-35 1Q-49 22-65 17Q-47 29-33 22',ink,1.52);
    line('M-52 19Q-33 17-25 6M-44 2L-34-4',j%3===2?sheen:violet,1.34);
    ctx.restore();
  }
  ctx.save();ctx.translate(37,-203);
  ctx.rotate(.07*Math.cos(3.9*t)+.193*gust*Math.sin(t*4.23));
  fill('M-12 4Q-11-33-42-44Q-12-42-3-22Q10-41 47-34Q16-34 10-13Q28-22 41-15Q21-19 13 4Z','#171627');
  line('M-13-11Q-20-37-42-44Q-12-42-3-22Q11-42 47-34Q18-33 11-13M1-25Q8-45-14-51',ink,1.21);
  line('M-27-40Q-14-36-7-25M11-32Q23-36 33-35',edge,1.32);
  ctx.restore();
  ctx.save();ctx.translate(42,-171);ctx.rotate(-.09+(.024+.086*gust)*Math.cos(t*3.7));
  fill('M-21-2Q13-27 51 1Q51 28 34 44L39 28Q28 43 7 52Q17 40 16 33Q-6 54-35 61Q-4 42-1 16Z',deep);
  line('M-29 57Q-3 42 1 16M8 51Q20 38 26 25M35 39L42 17',ink,1.16);
  line('M-22 46Q-5 35 1 22M14 36Q32 25 31 9M21 4Q34 3 43 12M-6 32L-1 26',violet,1.54);
  ctx.restore();
  ctx.save();ctx.translate(78,-181);ctx.rotate(.075+(.067+.084*gust)*Math.sin(t*4.12-.86));
  fill('M-14 3Q17-11 33 15Q43 32 33 56Q30 38 17 30Q21 43 10 52Q13 32-11 18Z','#171627');
  line('M31 11Q43 32 33 56Q30 38 18 31M12 52Q13 41 7 34',ink,1.7);
  line('M5 6Q32 9 33 39M-6 10Q1 12 6 18',violet,1.61);
  line('M17 6Q31 12 34 24M36 31L36 37M19 31L24 35',edge,1.12);
  ctx.restore();
  line('M-100-168Q-95-181-73-186M-65-201L-52-202M-40-212L-30-211M-23-215Q-7-228 8-224M20-231L32-224M53-219L62-222L76-214M91-204Q109-193 119-177M113-171L117-162',edge,1.61);
  line('M-101-179Q-76-202-40-189M-71-209Q-55-219-32-210M92-211Q102-203 111-204M109-190Q128-176 126-163M106-168Q133-144 121-135',ink,1.11);
  line('M-96-183L-88-187M-68-210L-55-212M115-183Q123-177 124-173',edge,1);
}

export function locks(b:Kit,a:Portrait) {
  const cool=a.atmosphere==='glass'||(a.wet??0)>.5;
  const edge=cool?'#91b8c7':a.atmosphere==='coast'?'#ced6da':'#f9b17b';
  if(a.who==='father')father(b,a,edge);
  else son(b,a,edge);
}
