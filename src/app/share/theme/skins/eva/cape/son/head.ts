import {Kit} from '../../tram/art';
import {portrait} from '../../post/portrait';
import {faceScale,Model} from './motion';

function nape(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  const ink='#18111f',hair='#10121f',shadow='#292636',glint='#bea39a';
  // He looks a little to his right. The ear and a thin slice of cheek
  // remain sunlit even though his eyes have disappeared behind the temple.
  fill('M53-152Q105-164 108-116L103-97 113-80 106-74 102-48 91-26 48-15 30-63Z',
    wash(64,-46,112,-79,'#9b4946','#e7865c','#ffd39a'),ink,2.37);
  line('M105-100L109-84M101-67L96-46 89-30 77-27','#ffe7a8',2.47);
  fill('M-93-99Q-125-126-119-79L-105-61Q-94-52-87-71Z','#b05c49',ink,2);
  fill('M-7-28L-5-13-17-21-25-9-41-30-45-16-66-42-76-32-85-59-92-46-97-73-108-64-107-100-117-85-113-113-128-109-111-142-126-134-111-158-92-178-118-177Q-93-197-69-198L-83-212Q-62-218-45-208L-49-221-32-220Q-19-237 12-230L3-241Q22-241 39-222L57-227 81-215 96-217 89-204Q113-197 125-179L112-179Q129-161 115-141L110-154 103-120 94-138 84-121Q85-89 79-69L63-83 69-44 57-55 48-31 37-39 29-11 18-23 10-14Z',
    hair,ink,2.42);
  fill('M-96-147Q-73-176-51-177L-60-195-37-189-32-201-9-196 3-207 18-193 43-201 40-192 66-197 54-186 95-190Q83-182 59-173L51-181 22-164 24-175-15-156-3-169-20-164-19-173-52-156-45-167Z',shadow);
  fill('M-87-75L-79-123-67-141-66-122-43-143-54-124-44-124-69-79-66-103Z M17-91Q26-142 54-146L42-125 75-152 54-106 53-121 33-83 38-115Z',shadow);
  line('M-105-168Q-98-184-75-190L-64-191M-72-208L-61-211-44-205M-27-222Q-18-233 2-227M15-232L39-219M63-219L81-211M94-202Q115-191 120-183M113-160L114-151 109-155 103-128',glint,2.17);
  line('M-74-139Q-71-171-31-178M-37-126Q-28-143-19-148M-4-139Q12-163 35-167M8-119Q12-142 33-150M-27-79Q-22-104-16-110M-16-67L-14-46-4-28M22-56L28-35M82-166L72-134',shadow,2.48);
  for(let i=0;i<8;i++){
    ctx.save();ctx.translate(-75+12*Math.sin(i),-57-19*i);
    ctx.rotate(-.13+Math.sin(i*1.42)*.29+m.wind*.32*Math.cos(m.t*4.1+i*.53)+.03*Math.sin(m.t*6+i));
    ctx.scale(.59+.32*m.wind+.27*Math.sin(i*1.73),.48+.23*Math.cos(i));
    fill('M0-10Q-42 2-61-24Q-58 6-3 10Z',hair,'#110e19',1.32);
    line('M-55-16Q-45-6-34-8',i%3?shadow:glint,1.18);
    ctx.restore();
  }
  ctx.save();ctx.translate(38,-212);ctx.rotate(.16*m.wind*Math.cos(4*m.t));
  fill('M0 0Q27-28 43-13Q12-21 4 11L-4 5Q10-29-20-43Q9-39 5-15Z',hair);
  line('M-10-37Q-2-35 1-29M24-19L33-18',glint,1.2);
  ctx.restore();
  fill('M59-81Q79-109 91-89Q100-75 83-49L75-41Q67-38 64-50L66-67Z',
    wash(61,-44,85,-75,'#ad5140','#e4966a','#ffbf84'),ink,2.39);
  fill('M69-73Q85-96 88-76Q80-83 81-67L73-56 71-62Z','#9b4946');
  line('M67-75Q82-93 89-79M74-68L79-73 77-64 73-57','#7b3b42',1.89);
  line('M86-91Q97-81 89-65M83-55L76-46','#ffdfa3',2.34);
  fill('M51-105L68-112 59-84 64-53 54-66 47-50Z',hair);
}

export function head(b:Kit,m:Model) {
  const {ctx}=b;
  if(m.back) {
    ctx.save();ctx.translate(m.jaw.x,m.jaw.y);ctx.rotate(m.pitch);ctx.scale(faceScale,faceScale);
    nape(b,m);
    ctx.restore();
  } else {
    const {t}=m;
    // Keep the exact jaw and eye locations from the portrait, including
    // its breathing and the small independent sway at the temples.
    portrait(ctx,{x:m.jaw.x,y:m.jaw.y-2.37*faceScale*Math.sin(t*2.41),size:faceScale,
      t,who:'son',collar:false,atmosphere:'evening',gaze:m.pitch-.009*Math.sin(t*2.23)-.012*Math.cos(t*2.87),
      wind:m.wind,iris:m.iris,blink:m.blink,smile:m.smile,speak:m.speak});
  }
}
