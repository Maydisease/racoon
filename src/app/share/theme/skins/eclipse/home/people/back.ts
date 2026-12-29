import {ink,Pen,pigment} from '../../hearth/brush';
import {coat,scarf} from '../../hearth/costume';
import {portrait} from '../../hearth/portrait';
import type {Action} from './contact';
import {childArm} from './little';
import {hair} from './hair';
import {glove} from './gloves';
import {lowerSleeve,sleeve} from './sleeve';
import type {Base} from './performance';

const trim='#87422a';

/** The child has stopped running and set both feet on the parapet.
 * From this angle a pair of profile boots would be entirely hidden by
 * the foreground lantern. The left heel shows beside the brass base. */
function littleHeels(p:Pen,a:Action):void {
  const rim=pigment('#b77858','#ffc672',a.b.rig.warmth);
  for(const side of [1,-1] as const) {
    const left=side<0;
    p.begin(left?-42:31,left?0:-2,1,0,side);
    p.pool(4,-.38,32,4.43,'#1a0a10df','#1a0a1100');
    // The knee is inside the hanging hem, ahead of the stitched cuff.
    p.shape('M-38-146L-6-156Q4-125 13-101L14-78 8-57-15-55-19-82-34-129Z',
      p.grad(-25,-95,12,-89,'#210f1a','#58262b','#2e1721','#793b30'),ink,2.17);
    p.shape('M-15-114L11-103 13-85-4-88-15-83-21-96Z','#1e0f1786');
    p.stroke('M12-96L12-86M-16-93L-9-95M-11-98L-5-98M-2-91L3-91',trim,.89);
    p.shape('M-18-87Q-4-91 15-84L14-57 11-39 14-30 9-13-11-11-15-32-14-45-17-63Z',
      p.grad(-17,-46,16,-48,'#6b3326','#381c1e','#291320','#4f2320','#94472e'),ink,1.87);
    p.shape('M-16-81L12-76 11-69-8-67-5-66-14-63ZM-12-47Q-2-40 10-44L4-40 10-38-11-37-6-41Z','#180c19b8');
    p.shape('M-20-89Q-4-93 17-86L17-76Q2-81-18-79Z',
      p.grad(-18,-85,15,-84,'#512420','#78301f','#32131b','#70271f'),ink,1.69);
    p.stroke('M-17-87Q-5-90 14-85M-15-82L-1-82M4-82L13-80M13-72L11-56M-14-71L-13-64',trim,.88);
    p.stroke('M-15-87L-8-87M10-85L15-84M13-72L12-65M-12-54L-10-49M7-47L11-48M2-34L9-36',rim,.76);
    p.stroke('M-7-77Q-10-57-4-42L-5-27M-2-76L-2-66M-4-57L-3-48M-11-45L-4-42 7-44M-12-35L1-32 10-35',ink,1.17);
    p.stroke('M-5-75L-5-71M-5-67L-5-63M-5-59L-5-56M-5-52L-4-48M-3-40L-3-37','#b06137',.72);
    p.comb([-12,-69],[-9,-47],[5,3],9,'#190c16b5',.56);
    p.shape('M-14-32Q-5-29 12-33Q17-27 24-25Q34-24 35-14L33-6 16-4 10-1-11-1-14-13Z',
      p.grad(-13,-27,18,-5,'#68372b','#31161d','#1b1019','#51241f'),ink,1.91);
    p.shape('M-16-35Q1-32 13-37L18-29Q3-23-15-27Z','#693123',ink,1.47);
    p.shape('M-14-13L7-12Q20-10 35-15L35-8 14-5 9 0H-13Z','#1c1017',ink,1.79);
    p.shape('M-5-37L6-37 8-26-4-25Z','#431619',trim,1.45);
    p.stroke('M-6-36L5-36M-6-30L2-31M11-35L13-35M19-25L25-23M27-22L31-19M-11-11L-4-11M1-10L8-10M19-10L33-12',rim,.86);
    p.stroke('M-10-23L-1-22 8-24M-11-18L-3-17 6-18M10-17L17-18M-10-5H7M22-8L30-9',trim,1.04);
    p.stroke('M-9-21L-6-21M-2-20L1-20M4-20L6-21M9-21L12-22M12-23L18-21',rim,.52);
    p.end();
  }
}

/** The reverse angle sees the heel plates and the old seam down each boot.
 * The sole stays at exactly the same ground mark as in the preceding cut. */
function heels(p:Pen,g:Base):void {
  p.pool(7,0,195,18,'#0b0510e7','#0c081200');
  const rim=pigment('#b56c47','#ffd77b',g.light);
  for(const s of [-1,1] as const) {
    p.begin(s*58,0,1,0,s);
    p.shape('M-45-337L40-337 31-206 38-193 34-162 23-120 24-20-22-13-26-37-33-182-40-213Z',
      p.grad(-41,-113,39,-117,'#5a3029','#1f1521','#301723','#17101a','#5d2b23'),ink,3.14);
    p.shape('M-36-184L-11-190 37-188 34-162 23-59 29-47 25-28-22-20-29-92Z',
      p.grad(-33,-105,31,-96,'#643126','#331821','#1b111c','#482322'),ink,2.84);
    p.stroke('M-32-165L-28-127-21-57M31-167L29-135 21-102M-7-165L3-83 4-47M1-67L-4-40M-12-61L1-67 9-66 17-71M-13-53L0-58M4-57L24-65',ink,2.13);
    p.stroke('M31-154L27-121M25-90L23-65 27-52M-25-117L-21-66M0-105L5-79',trim,1.72);
    p.shape('M-38-181Q1-188 39-182L36-163Q-7-169-36-161Z',p.wash(-185,-161,trim,'#40201d'),ink,2.65);
    p.stroke('M-33-178Q-8-184 35-178M28-178L25-168',rim,1.32);
    p.shape('M-31-109L35-111 31-97-30-93Z','#5a3027',ink,2.16);
    p.stroke('M-27-106L32-109M-25-99L29-100',trim,1.24);
    p.shape('M12-113H31V-97H12Z','#29141b',trim,2.11);
    p.stroke('M13-111H29M15-105H24',rim,1.18);
    p.shape('M-25-39L19-49Q31-45 41-25L52-19 53-9 47-4 27-4 19 0-23-1-29-16Z',
      p.wash(-49,-2,'#683329','#301820','#170f17'),ink,2.73);
    p.shape('M-28-17L-6-13 21-16 25-2-26-1Z','#22131a',ink,2.74);
    p.stroke('M-21-35L-3-40 17-43M-14-28L13-32M24-30L41-22M-25-15L-16-14M5-15L18-16',trim,1.73);
    p.stroke('M19-44L25-41 34-28M38-25L46-21M26-8L46-9M-21-4L-7-4',rim,1.43);
    p.comb([-17,-67],[8,-44],[6,-13],12,'#100a1396');
    p.end();
  }
}

function coatBack(p:Pen,g:Base):void {
  const {hip,lean,t,light,wind}=g;
  const rim=pigment('#bb6741','#ffbc69',light);
  p.begin(...hip,1,lean);
  const flap=-155-44*wind+9*Math.sin(t*3.2);
  const bottom=246+6*Math.cos(t*3.23);
  const moving=new Path2D();
  moving.moveTo(-72,-52);
  moving.quadraticCurveTo(-94,124,flap,bottom-31);
  moving.lineTo(flap+31,bottom-16);
  moving.lineTo(flap+42,bottom-24);
  moving.lineTo(flap+66,bottom-7);
  moving.lineTo(-62,bottom);
  moving.lineTo(-34,bottom-13);
  moving.lineTo(-21,bottom+11);
  moving.lineTo(-10,bottom-4);
  moving.lineTo(9,bottom+7);
  moving.lineTo(50,bottom-2);
  moving.lineTo(72,bottom+5);
  moving.lineTo(113,bottom-9);
  moving.quadraticCurveTo(92,136,74,-41);
  moving.closePath();
  p.fill(moving,p.grad(flap,60,109,56,'#20111b','#441b29','#1a101b','#48232b','#21111d','#502421'),ink,3.22);
  p.ctx.save();p.ctx.clip(moving);
  p.weave(-41,87,2.28,.21);
  p.fill([18,-39,4,67,-15,131,-61,bottom,-74,bottom,-51,147,-55,80,-12,14],'#100b16aa');
  p.fill([46,5,23,154,42,bottom,17,bottom,6,154,16,104],'#100b1699');
  p.fill([-54,41,-93,137,flap+23,bottom,flap+50,bottom,-78,171],'#100b1599');
  p.stroke('M69-31L62 31 75 135 96 212M58 21L54 118 62 199M-54-9L-63 79-106 198M18-21L-1 110-8 191M-42 18L-55 126-66 197',ink,2.1);
  p.stroke('M87 41L93 124 104 206M91 146L92 165M61 109L65 176M17-9L8 72',trim,1.51);
  p.line([flap+22,bottom-35,-109,bottom-22,-62,bottom-11,-32,bottom-21,-12,bottom-14,14,bottom-5,46,bottom-13,76,bottom-8,107,bottom-18],rim,1.19);
  p.comb([-81,29],[-121,182],[18,-12],36,'#0a061398');
  p.comb([25,109],[11,197],[19,-16],23,'#120913aa');
  p.end();
  p.shape('M-106-207L-78-241-46-252 36-252 84-234 97-213 85-166 71-87 85-37 95-1 77 10Q10 27-79 18L-84 1-78-41Z',
    p.grad(-84,-151,89,-121,'#311822','#1c121d','#331624','#19111c','#472326'),ink,3.07);
  p.shape('M-93-119L56-38 64-14-66-78-93-69Z','#140c16');
  p.stroke('M-85-174Q-42-157 34-162L68-175M-59-143L-19-116-12-89M-65-107L13-73 44-98M46-71L60-124M34-83L12-72',ink,2.03);
  p.shape('M-84-75Q-15-61 78-76L82-43Q2-25-84-46Z',
    p.wash(-74,-38,trim,'#4b2123','#27141f'),ink,2.32);
  p.stroke('M-79-70Q1-58 72-70M-78-49Q10-34 78-48',trim,1.77);
  p.stroke('M42-66L67-69M38-41L62-44',rim,1.05);
  for(const x of [-52,17,49]) {
    p.begin(x,-56,1,-.08);
    p.shape('M-6-16L7-16 9 18-6 18Z','#4e2522',ink,2.15);
    p.oval(1,-10,2.42,2.3,rim,ink,1.3);
    p.end();
  }
  p.end();
}

function shoulders(p:Pen,g:Base):void {
  const {hip,lean,light}=g;
  const edge=pigment('#cf7541','#ffcc77',light);
  p.begin(...hip,1,lean);
  p.shape('M-116-212L-51-254-29-269 44-248 73-240 86-213 95-173 33-160 11-111-9-66-33 6-87 38-113 73-153 64-178 82-209 61-166 26-151-34-134-93-146-161Z',
    p.grad(-175,-78,67,-195,'#34121d','#491b24','#271320','#481821','#25111e','#561a1c'),ink,3.57);
  p.shape('M70-218Q27-187-91-161L-133-130Q-52-161 42-169L55-186 24-173Z','#190c178f');
  p.shape('M28-185Q-54-129-88-106L-146-56-119-67-85-88Q-9-116 28-185M12-118Q-59-50-101-25L-163 49-104-3-62-28Z','#110b1599');
  p.stroke('M74-211Q27-182-70-172M7-189Q-49-170-117-155M39-174Q12-146-41-120M-12-102Q-47-69-80-61M-15-84L-58-23M-46-42L-82 8M-124 37L-164 55',trim,1.77);
  p.stroke('M68-218L59-206 33-199M66-177L46-173M-16-64L-27-29M-32-23L-48-10',edge,1.41);
  p.comb([-103,-158],[-146,-53],[25,-31],30,'#0e09159c');
  p.comb([41,-174],[-52,-132],[-21,25],26,'#170a149e');
  p.shape('M-80-241Q-65-270-45-269L61-266 88-242 65-206Q12-193-37-215L-81-219Z',
    p.wash(-270,-202,'#a43a25','#6f1621','#4f101c','#2e111b'),ink,2.83);
  p.stroke('M-66-247Q-39-227 14-229L74-237M-12-218Q15-208 53-224M-57-233L-38-226',ink,1.89);
  p.stroke('M-53-257L-37-243 4-241M35-215L63-224 77-239',trim,1.65);
  p.end();
}

function nape(p:Pen,g:Base):void {
  const {t,light}=g;
  const rim=pigment('#e18c55','#ffdc8f',light);
  const track=g.r(73.41,76.42,86.54,90.01);
  p.begin(...g.head,1,.035*Math.sin(t*1.78)+.16*track-.103);
  p.shape('M-39-5L-46 63 43 74 37-11Z','#7d3a2a',ink,2.54);
  p.shape('M32-29Q62-27 58-9L61 19 47 37 42 46Q34 55 18 56L-14 35Z',
    p.grad(24,-16,68,19,'#38141d','#643029','#8c4e34'),ink,2.83);
  p.stroke('M58-7L58 17 45 34M42 38L32 45',rim,1.55);
  p.shape('M56-7Q67-15 65-1Q62 11 56 15L50 9Z','#985439',ink,1.26);
  p.stroke('M57-3Q62-8 62-2M59 6L57 10',rim,1.07);
  hair(p,g);
  p.shape('M-67-35Q-59-80-19-76Q-2-91 32-77L21-84Q68-81 66-32L74-16 58-23Q63 2 53 26L54 7Q52 35 39 45L39 29Q31 53 13 60L26 43Q21 42-7 51L-3 43Q-31 62-51 42L-34 43Q-49 38-63 18L-46 30Q-73 2-62-32Z',
    p.grad(-25,-81,18,40,'#452126','#28151b','#130e16','#1f1217'),ink,2.77);
  p.stroke('M-65-36Q-46-67-25-60M-57-15Q-48-29-38-55M-32-58Q-28-16-58 7M-35-18Q-30-4-60 31M-12-56Q-12-11-41 19M2-66Q24-47-16-16M30-66Q45-38 27-21M41-59Q68-34 48 2M23-19Q28 17-19 35M-5-42Q-18 16-51 19M10-19Q11 14-28 33',ink,1.74);
  p.stroke('M-18-78Q9-93 33-74M35-80Q63-69 64-35L70-21M50-49L55-34M58-6L52 8M42-57L50-49M22-54L26-47M9-52L8-46M-20-77L-33-70M-45-64L-59-56M-11-60L-10-54',rim,1.48);
  p.stroke('M-51-29L-46-34M-45-27L-41-34M-37-24L-32-31M-24-29L-19-35M-12-25L-7-31M-9-24L-5-28M3-36L4-29M18-33L20-27M22-32L24-25M38-31L36-25M40-29L39-22M52-31L56-24','#b7613d',1.26);
  p.comb([-52,1],[-13,29],[15,-16],22,'#0c081186');
  p.end();
}

/** Draw the rear three-quarter silhouettes in the same ground coordinates.
 * The near elbow and the little hand remain in front of the capes. */
export function rear(p:Pen,a:Action):void {
  const {g,b}=a;
  heels(p,g);
  coatBack(p,g);
  const far=sleeve(p,a,false);
  lowerSleeve(p,far);
  const near=sleeve(p,a,true);
  glove(p,far.hand,g.light,false);
  shoulders(p,g);
  nape(p,g);
  if(!g.a.solo) {
    const r=b.rig;
    p.pool(b.x,0,108,12,'#110a13df','#11091500');
    p.begin(b.x,b.y,1,0,-1);
    littleHeels(p,a);
    childArm(p,a,false);
    coat(p,r);
    childArm(p,a,true);
    p.begin(...r.head,1,r.pitch);
    portrait(p,r);
    p.end();
    scarf(p,b.cloth);
    p.end();
  }
  glove(p,near.hand,g.light,true);
}
