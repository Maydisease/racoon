import {unit} from '../../../scenery/direction';
import {ink, joint, lerp, mix, offset, Pen, pigment, V} from './brush';
import type {FootPose,Rig} from './figure';

export function legs(p: Pen, r: Rig): void {
  const {adult,girl} = r;
  if(adult||girl) {
    p.ctx.save();p.ctx.beginPath();
    p.ctx.rect(-268,-(adult?88:72),536,r.a.feet?192:128);
    p.ctx.clip();
  }
  boot(p,r,false,r.a.feet?.[0]);
  boot(p,r,true,r.a.feet?.[1]);
  if(adult||girl) p.end();
}

/** A director may guide either ankle through a jump. The walk and the
 * landing share the same articulated knee, painted stocking and shoe. */
export function boot(p: Pen, r: Rig, near: boolean, foot?: FootPose): void {
  const {a,adult,girl,hip,pace,crouch,run} = r;
  const z = r.shoe;
  const gait = unit(pace/.65);
  const step = (a.step??0);
  const start: V = [hip[0]+(near?-15:15)*z,hip[1]-7];
  const phase = ((step+(near?0:1))%2+2)%2;
  // The advancing body exactly cancels the sole's travel during stance.
  // The heel comes up before toe-off and the toes relax during the swing.
  const stance = 1-.23*run;
  const swing = unit((phase-stance)/(2-stance));
  const rise = Math.sin(Math.PI*swing);
  const stride = (adult?609:girl?417:440)*.32*(a.stride??1);
  const drift = phase<stance ? stance*.5-phase :
    stance*(swing*swing*(3-2*swing)-.5) - .21*Math.sin(2*Math.PI*swing)*rise
    - .16*run*rise;
  const x = mix((near?-22:15)*z,stride*drift,gait);
  const lift = (25.7+47*run)*rise*gait*(1.3-.52*swing);
  const swingAngle = .75*rise*(1.1+run*.56-swing)*gait;
  const walking: V = lerp([x,-23*z-lift*z],[near?-65*z:47*z,near?-31*z:-23*z],crouch);
  const ankle = foot ? lerp(walking,foot.ankle,foot.blend) : walking;
  const angle = foot ? mix(swingAngle,foot.angle,foot.blend) : swingAngle;
  const knee = joint(start,ankle,r.thigh,r.shin,-1);
  if (near && crouch>0) {
    const end = offset(hip,49*z,32*z);
    knee[0] = mix(knee[0],end[0],crouch);
    knee[1] = mix(knee[1],end[1],crouch);
  }
  const light = near?r.warmth:.1;
  const skin = pigment('#88503e','#ea925b',light);
  const rim = pigment('#ac6449','#ffa353',light);
  // Separate the thigh and stocking from the boot, exposing a sliver of
  // the warm knee when the flared hem lifts off the forward leg.
  const upper = p.bone(start,knee);
  p.ctx.scale(upper/85,z);
  p.shape('M-4-25Q27-27 64-19Q98-17 99-3Q102 16 84 18L18 26-4 27Z',
    p.wash(-19,19,skin,'#763829','#301624'),ink,2.5);
  p.shape('M-6-32L49-26 62-19 59 19Q32 34-8 29Z',p.wash(-29,29,'#39222a','#170f19'),ink,2.25);
  p.stroke('M60-16L79-15Q91-14 96-5',rim,1.55);
  p.end();
  const shin = p.bone(knee,ankle);
  p.ctx.scale(shin/80,z);
  p.shape('M-8-15Q18-19 34-16L78-11 80 11Q15 21-6 13Z',p.wash(-17,17,skin,'#733524','#401e22'),ink,2.3);
  p.stroke('M-3-14L17-15',rim,1.55);
  p.shape('M18-20L36-17Q60-14 64-18L80-14 85 13 51 15 36 19 17 19Z',
    p.wash(-20,17,'#633226','#361d1e','#201116'),ink,2.6);
  p.shape('M13-21L23-20Q22-4 27 21L13 22Z','#4b2521',ink,2);
  p.shape('M24-17L36-15Q46-4 60-4L49-3Q46 3 62 7L34 4 27 9 23 3Z','#1d0b1891');
  p.shape('M28-16L43-14 38-12 42-10 33-12ZM49-11L59-14 55-11 61-9Z','#cb6b377d');
  p.stroke('M16-14L17-11M17-7L18-3M18 3L19 7M19 10L20 13M27 10L32 9M35 9L39 8M42 8L46 7M50 7L53 7','#b46c42',.72);
  p.stroke('M16-20L22-19 23-12M27-17L45-14 58-15M27-12L55-10',rim,1.1);
  p.stroke('M20 14L60 9M58-14L53-9 68-3M45-9L32-4 44 0M57 2L56 7M14 17L26 16',ink,1.38);
  p.end();
  p.begin(ankle[0],ankle[1],z,angle+(near?.24*crouch:0));
  p.shape('M-14-14Q-16-7-18 8L-17 21H-6L-2 17Q20 27 36 18Q42 14 39 8Q34 3 26 3L14-8 10-17Z',
    p.wash(-17,18,'#54291d','#33191c','#150e16'),ink,2.4);
  p.shape('M-17 14L-6 14Q22 20 40 12L39 19Q23 25-2 20L-8 23H-18Z','#21141a',ink,2);
  p.shape('M13 14Q15 6 25 3L28 4Q20 7 19 14Z','#673621');
  p.shape('M-16 8L-9 4 3 8 8 14-5 12-16 12ZM22 13L32 8 39 11Q34 13 22 13Z','#63261f');
  p.stroke('M14 13Q15 6 25 3M-14 1L-8 1 4 5M-5 6L2 9 4 13M6-5L9-9M9-2L13-6M13 1L16-3',ink,1.06);
  p.stroke('M-11 4L-8 4M-5 5L-3 6M0 8L2 10M18 11L21 8M25 7L28 6M-13 19H-9M8 20L12 21M16 21H22M26 20L31 19','#b56838',.76);
  p.stroke('M11-14L15-8 26 3Q38 4 39 10M34 7L30 6M-14-9L-16 5M-13 16L-8 16M7 18Q25 21 37 16',rim,1.2);
  p.stroke('M-12-8Q1-4 14-6M5-8L18 3M10-13L19-2M-7 6L2-3M19 6L14 13',ink,1.72);
  p.end();
}

export function coat(p: Pen, r: Rig): void {
  p.begin(r.hip[0],r.hip[1],1,r.bend);
  if (r.a.role==='child') mantle(p,r);
  else dress(p,r);
  p.end();
}

function mantle(p: Pen, r: Rig): void {
  const {crouch,pace,gait,wind,t} = r;
  const hem = 81-57*crouch;
  const spread = 7.3*pace*gait+15*crouch;
  const gust = 34*pace+28*wind + 4*Math.cos(4*t);
  const left = -101-gust+spread, right = 77+spread;
  const tail = hem-gust*.36;
  const edge = pigment('#8c3837','#f3672f',r.warmth);
  const path = new Path2D();
  path.moveTo(-46,-106);
  path.bezierCurveTo(-64,-82,-56,-40,left*.78,14);
  path.quadraticCurveTo(left*.81,34,left,tail-9);
  path.lineTo(left+2,tail);
  path.quadraticCurveTo(left+21,tail-4,left+32,tail+12);
  path.quadraticCurveTo(-45,hem+4,-14,hem+2);
  path.quadraticCurveTo(30,hem+8,right,hem-10);
  path.quadraticCurveTo(52,-21,51,-87);
  path.quadraticCurveTo(50,-144,-8,-133);
  path.quadraticCurveTo(-36,-130,-46,-106);
  const bg = p.grad(left,0,67,-58,'#250e19','#50101f','#792025','#3c111e','#75151d');
  p.fill(path,bg,ink,3.28);
  p.ctx.save();p.ctx.clip(path);
  p.fill([-44,-100,-41,-12,left*.84,tail+10,left,tail,-65,3],'#1e0b1782');
  p.fill([-30,-41,-43,37,-43,5,left*.65,hem+21,-49,hem+21,-19,16],'#240c16');
  p.fill([-21,-62,15,-109,41,-89,51,34,72,82,36,90,11,-3],'#1d0c1573');
  p.fill([27,-94,52,-79,70,41,41,7,55,83,39,84],'#a8251d7d');
  p.stroke('M-49-101L-39-69Q-55-31-65-16M-36-102Q-43-61-33-31M30-105Q49-48 42-8M2-97Q4-25-10 6',ink,2.23);
  p.line([-36,-55,-45,-7,left*.65,tail-1],ink,1.77);
  p.line([-7,-12,-16,22,left*.32,hem+8],ink,2.7);
  p.line([18,-68,20,4,27,hem],ink,1.64);
  p.line([26,-27,31,16,44,hem],edge,1.01);
  p.line([17,-22,5,37,8,hem],ink,2.1);
  p.line([left+17,tail-5,left*.71,49,-64,3],edge,1.46);
  p.line([left+6,tail-6,left+30,tail-1,left+42,tail+6,-36,hem-5,8,hem-4,right-1,hem-16],ink,1.8);
  p.line([left+4,tail-3,left+29,tail+3,left+37,tail+10,-36,hem-2,8,hem-1,right-1,hem-12],edge,.89);
  p.stroke('M-40-109Q-25-90-12-86M-43-85L-39-92M-42-65L-45-53M25-91Q38-66 39-52M41-50L43-43M14-49L14-35','#c84e3464',.91);
  p.stroke('M-41-85L-42-80M-43-77L-44-73M-47-69L-48-65M-49-61L-51-57M32-95L34-91M36-87L38-82M40-77L41-72M44-67L45-63M46-59L47-55M48-50L49-45','#ff945b87',.72);
  const edging=new Path2D();
  for(let i=0;i<15;i++) {
    const x=mix(-38,right-12,i/15);
    const y=hem-7-Math.max(0,x-7)*10/(right-8);
    edging.moveTo(x,y);edging.lineTo(x+3.46,y-.35);
  }
  p.line(edging,'#ffa56077',.74);
  p.comb([-43,-24],[-33,35],[20,-14],24,'#150b1488');
  p.comb([-58,-6],[left*.87,tail-5],[17,-12],26,'#150b14ac');
  p.comb([19,-43],[20,26],[21,-13],23,'#100913a9');
  p.comb([28,hem-4],[69,hem-14],[-8,-18],13,'#100913ae');
  p.comb([-62,-28],[-62,24],[9,7],21,'#15091494');
  p.weave(-27,-23,1.41,.013);
  p.end();
  p.line([47,-91,51,-69,54,-31,right-3,hem-12,right-24,hem-4],edge,1.87);
  if (!r.a.back) {
    p.stroke('M4-103L6-72 7-57 6-34 7-19',ink,2.4);
    for (let i=0;i<3;i++) {
      const y=-77+i*26;
      p.oval(5.36,y+1.67,5.8,4.46,'#2d0a19b5');
      p.oval(7,y,4.45,4.3,p.wash(y-5,y+5,'#f7bd6c','#9d4e24','#53211f'),ink,1.49);
      p.oval(7,y,2.63,2.53,'#773824','#f09a4b',.73);
      p.oval(8,y-1.4,1.24,1.02,'#ffdd90');
    }
  }
}

function dress(p: Pen, r: Rig): void {
  const {girl,chest,pace,gait,wind,t,crouch} = r;
  const rim = pigment('#bd865f','#ffca74',r.warmth);
  const z=girl?.84:1.17;
  p.ctx.scale(z,z);
  const y=chest/z;
  // Only the bodice follows the bending torso. The apron hangs down from
  // the sash and catches on the forward knee as the baker kneels.
  const waist=offset(r.hip,0,-37*z,r.bend);
  const hem=Math.max(72,(-waist[1]-(girl?34:41)+18*crouch)/z-37-8*pace);
  const swing = -23*pace-16*wind + Math.cos(r.phase-.46)*14*pace+3*Math.sin(t*4);
  const l=-124+swing, rr=119+swing*.26+41*crouch;
  const cloth = p.grad(-105,-82,94,-60,'#4e312d','#a45d3c','#dc9261','#9b593f','#ffd08b');
  const under = p.grad(-100,38,86,8,'#2e1521','#712020','#3c1420','#822526');
  // Linen underdress, apron cut at the waist, overlaid ties.
  p.fill([-45,-y+2,-68,-y+27,-45,-31,-24,-21,20,-16,
    49,-18,63,-y+48,49,-y+16,22,-y+3],girl?cloth:under,ink,2.7);
  p.begin(0,-37,1,-r.bend+.055*gait*pace);
  p.ctx.translate(0,37);
  p.fill([-45,-42,-57,-19,-93,27,l,hem-26,l+30,hem-2,14,hem+4,rr,hem-10,
    78+37*crouch,21,49,-42],girl?cloth:under,ink,2.58);
  p.fill([-58,-26,-81,7,l,hem-21,l+16,hem-17,-53,54,-43,-23],under,ink,1.82);
  p.fill([37,-40,74+35*crouch,10,rr,hem-16,rr-31,hem-7,38,52],under,ink,1.82);
  const skirt = new Path2D();
  skirt.moveTo(-47,-37);
  skirt.bezierCurveTo(-59,-2,l*.71,30,l+23,hem-19);
  skirt.quadraticCurveTo(-35,hem+4,rr-16,hem-17);
  skirt.quadraticCurveTo(73+44*crouch,52-47*crouch,46,-37);
  p.fill(skirt,cloth,ink,2.13);
  p.ctx.save(); p.ctx.clip(skirt);
  // Gathers have a short occlusion below the belt, then spread into
  // broad planes. Keep their tips on the hem even during a deep bow.
  const gather=new Path2D();
  gather.moveTo(-28,-31);
  gather.bezierCurveTo(-34,13,l*.42,hem*.72,l*.57,hem-18);
  gather.lineTo(-50,hem-7);
  gather.quadraticCurveTo(-27,hem*.37,-18,10);
  gather.quadraticCurveTo(-23,hem*.66,-45,hem-9);
  gather.lineTo(-26,hem-7);
  gather.quadraticCurveTo(-22,hem*.57,4,-27);
  p.fill(gather,p.grad(-40,24,-10,28,'#7a361d71','#45202390','#9b45264a'));
  p.fill([19,-24,36,hem-13,26,hem-12,11,43,5,hem-6,-9,hem-6,6,27],'#78402579');
  p.fill([25,-28,41,hem*.52,59,hem-10,72,hem-13,51,hem*.43,46,hem*.41,44,hem*.23],
    p.grad(41,0,52,hem,'#e3ab6566','#ffcd8566','#ffe39547'));
  p.fill([29,-26,31,11,53,hem*.6,53,hem*.32,66,hem*.6,54,hem*.24,46,4],'#67312962');
  p.fill([-38,-27,-29,-28,-38,hem*.33,-56,hem*.77,-66,hem*.85,-43,hem*.38],'#ffe5a13d');
  p.fill([-11,0,-16,hem*.57,-22,hem-2,-19,hem-2,-10,hem*.61,-8,hem*.81,-4,hem*.44],'#ffe6ab74');
  p.shape('M-63-29L56-39 58-21 46-23 49-11 36-23 34-15 29-19 28-11 18-20 16-3 11-14 6-16-.7-8-4-20-18-3-19-18-23-12-29-16-45 1-39-18-58-8Z','#52242a73');
  p.stroke('M-42-24L-47-11M-34-26L-37-17M-24-25L-26-20M-10-24L-16-10M-6-22L-9-17M4-21L6-11M11-21L13-15M19-23L23-9M29-24L32-18M38-25L48-12','#733125',1.13);
  p.stroke('M-40-22L-44-9M-28-21L-32-13M-8-19L-9-14M1-17L1-9M24-20L27-12M36-23L40-15',rim,1.04);
  p.weave(2,76,1.6,.26);
  p.line([-44,-25,-64,45,l+35,hem-23],'#482020',1.82);
  p.line([-15,11,-25,hem*.49,-36,hem-18],'#431e1a',1.15);
  p.line([35,-17,61,56,rr-34,hem-20],'#582722',1.64);
  p.line([29,4,45,63,rr-46,hem-26],rim,1.42);
  p.line([l+27,hem-27,-55,hem-15,21,hem-15,rr-17,hem-25],'#683228',1.23);
  p.line([l+30,hem-24,-41,hem-12,26,hem-12,rr-17,hem-22],rim,1.53);
  // A double turn of linen catches a fine line of lantern light.
  const sewn=new Path2D(), hemTop=new Path2D();
  const hemAt=(u:number,lift:number):V=>[
    (l+23)*(1-u)**2-70*u*(1-u)+(rr-16)*u*u,
    hem-19*(1-u)**2+8*u*(1-u)-17*u*u-lift,
  ];
  hemTop.moveTo(...hemAt(0,4.8));
  for(let i=1;i<=31;i++) {
    const u=i/31;
    hemTop.lineTo(...hemAt(u,4.8));
    sewn.moveTo(...hemAt(u-.023,3));
    sewn.lineTo(...hemAt(u-.009,3.2));
  }
  p.line(hemTop,'#74302596',.94);
  p.line(sewn,'#ffe5b6ba',.76);
  p.comb([-52,7],[l*.72,hem-24],[19,-11],24,'#3015168f');
  p.comb([29,25],[42,hem-16],[13,-10],26,'#32171468');
  p.comb([-28,hem*.53],[-43,hem-9],[14,-9],16,'#3217144c',.73);
  p.comb([58,hem*.51],[rr-28,hem-24],[-8,-11],14,'#54262063',.68);
  p.end();
  p.end();
  p.fill([-46,-y+5,-27,-y+1,-14,-y+32,4,-y+48,28,-y+30,35,-y+7,50,-y+12,45,-36,-45,-30],cloth,ink,2.14);
  p.fill([-41,-y+11,-27,-y+15,-13,-y+40,4,-y+51,24,-y+40,41,-y+13,50,-y+20,26,-y+54,4,-y+62,-23,-y+51],'#fce4ad64');
  p.fill([-44,-y+26,-41,-y+43,-36,-y+53,-38,-72,-28,-56,-27,-36,-45,-36],'#6a252462');
  p.fill([42,-y+21,47,-y+28,43,-40,21,-36,37,-75,37,-y+47,29,-y+53],'#74322556');
  p.fill([-33,-y+40,-11,-y+57,4,-y+66,25,-y+58,16,-y+68,4,-y+71,-21,-y+59,-15,-y+59],'#6a30235e');
  p.line([-35,-y+13,-28,-y+37,4,-y+54,27,-y+37,42,-y+11],'#592b23',1.53);
  p.begin(0,-y);
  p.stroke('M-40 8L-33 34-16 48M-11 51L4 58 21 47M25 44L32 37 44 16',rim,1.01);
  p.stroke('M-39 15L-38 19M-37 22L-36 26M-34 31L-32 35M-28 39L-24 42M-20 45L-17 47M-13 49L-9 51M-6 53L-2 55M2 57L5 57M9 55L13 52M16 50L19 48M23 45L26 43M30 40L32 38M34 34L36 30M38 26L40 22M41 19L43 15','#52231f',.69);
  p.stroke('M-44 22L-43 36M-35 40L-25 49M-30 40L-26 44M13 59L23 54M31 45L35 41M45 30L41 40','#64281f',.93);
  p.comb([-32,44],[-10,60],[7,-2],12,'#4a20184d',.62);
  p.end();
  p.shape('M-27-85Q-9-64 9-58L-1-61 9-49-3-58-1-57ZM37-72Q29-52 10-48L24-50 19-48 35-44Z','#75332474');
  p.shape('M-12-78Q-4-68 14-66L9-67 13-64 1-66ZM34-77L28-62 18-55 27-66 23-63Z','#ffdb9774');
  p.stroke('M-27-92Q-19-72-2-50M-34-86L-23-54M-2-64L8-47M39-93Q35-65 27-56M-44-53L-33-43M39-56L34-46','#572922',1.34);
  p.stroke('M-40-79L-37-72M-36-69L-32-62M-21-64L-16-59M-17-60L-12-53M10-59L14-58M15-63L22-66M13-51L17-53M33-65L37-78M39-73L41-81M42-58L43-56',rim,.82);
  p.comb([-41,-74],[-31,-49],[9,-4],12,'#42191f64',.7);
  p.comb([37,-89],[29,-53],[7,-3],11,'#50202262',.74);
  p.shape('M-51-46Q-15-34 48-48L53-30Q-4-17-58-30Z',p.wash(-49,-22,rim,'#aa6040','#663329'),ink,2.3);
  p.shape('M-47-43Q-25-41-23-37L-32-38-17-34-43-39ZM7-33Q23-35 39-43Q32-36 7-33ZM-12-25Q18-25 44-35L34-30 42-31Q21-25-12-25Z','#5c211e97');
  p.stroke('M-48-39Q-17-30 47-41M-36-33Q-17-29 8-33','#ffd396',1.29);
  p.stroke('M-45-35L-40-34M-35-32L-31-32M-26-31L-22-31M-17-30L-11-30M-7-29L-1-29M4-30L10-30M15-31L21-32M25-33L30-34M34-35L39-36M42-37L48-39','#592624',.76);
  if(r.a.back) {
    apronBow(p,r,rim);
    return;
  }
  p.shape('M-49-36Q-77-55-83-46Q-91-31-63-28L-95 26-78 17-58-11-76 50-60 41-41-30Z',cloth,ink,1.94);
  p.stroke('M-79-41L-61-37M-66-23L-82 8M-54-13Q-67 17-67 26','#613325',1.14);
  p.stroke('M-80-43Q-73-47-59-39M-67-25L-75-11M-80-4L-88 13M-58-7L-61 1M-65 19L-70 36',rim,1.02);
  p.stroke('M-79-36L-73-33M-66-33L-61-34M-48-31L-50-26M-56-4L-61 15M-65 27L-67 36','#632a20',.86);
}

function apronBow(p:Pen,r:Rig,rim:string) {
  const knot=p.grad(-27,-17,31,10,'#a55a39','#e5a464','#69302b','#bc7445','#f5b374');
  p.begin(-7,-34,1,-.13-.036*r.gait);
  for(const side of [-1,1] as const) {
    const swing=.082*Math.cos(r.t*4.11+side)+.11*r.pace*Math.sin(r.phase-.68);
    p.begin(3*side,3,side===1?.86:1,swing+.081*side,side);
    p.shape('M-4 0Q8 22 6 47L12 71 19 63 27 66 20 43Q22 19 11-1Z',
      p.grad(4,23,21,19,'#9b4d31','#ffc477','#a85133'),ink,1.67);
    p.shape('M1 4L12 7Q17 22 12 44L12 25 9 34 8 19Z','#73322b8d');
    p.stroke('M11 5Q20 28 17 39L21 55M6 10L10 19M8 42L10 54','#753022',.94);
    p.stroke('M8 15L10 29M14 11L17 23M17 46L21 60M12 64L15 61',rim,.93);
    p.end();
  }
  p.shape('M-1 1Q-32-24-38-14Q-44-1-37 9Q-29 16-5 6L10 7Q32 19 38 9Q42-5 36-12Q29-18 8-4Z',knot,ink,1.91);
  p.shape('M-35-8Q-18-2-6-1L-15 2-22-1-34 1ZM12-1L30-6 36-4 31-4 18 4Z','#763328ac');
  p.stroke('M-34 5L-22 6-10 2M-30-11L-17-5M13 2L25 5M23-7L31-10','#552025',1.23);
  p.stroke('M-36-10Q-32-14-21-9M-37-6L-38-2M-33 7L-26 8M11-4L25-11M28-12L33-11M36-8L37 2',rim,1.04);
  p.shape('M-8-7L3-11 9-7 10 3 5 10-6 9-10 3Z',p.wash(-10,9,rim,'#bf6940','#713328'),ink,1.58);
  p.stroke('M-6-5L-2-6M-5-2L-4 3M5-6L6 1 2 7','#632721',.92);
  p.end();
}

export function scarf(p: Pen, r: Rig): void {
  if (r.a.role!=='child') return;
  p.begin(r.neck[0],r.neck[1],1,r.bend);
  const edge = pigment('#cd5940','#ff943c',r.warmth);
  for (const near of [false,true]) tail(p,r,near,edge);
  const collar='M-56-14Q-40-24-15-11Q21 1 44-9Q59-15 57 4L54 16Q37 31 15 32Q-7 37-28 27L-48 27Q-64 19-65 7Z';
  p.shape(collar,
    p.wash(-16,31,'#aa2120','#d22a19','#8d1421','#4e0f1c'),ink,3.04);
  p.clip(collar);
  p.shape('M-66-8Q-57-15-39-17L-14-10Q19 2 40-8L56-11 46-6Q12 9-17-4L-15-1Q-39-16-59 3Z',
    p.grad(-17,-12,45,-4,'#ef672f77','#7a1424a8','#fa5e247a'));
  p.shape('M-21 14Q7 24 42 12L34 18Q50 13 57 4L56 13 43 25Q16 34-7 30L5 28-27 24Z',
    p.grad(-20,23,54,12,'#590e1b80','#95101eb4','#ee522870'));
  p.shape('M-62 24L-44 22Q-11 33 18 27L3 29 12 30Q39 26 56 12L59 26-22 41Z','#300d1d8d');
  p.shape('M20 8Q36 4 45-3Q36 7 29 7L34 6Q26 9 20 8M42 18Q54 13 55 1L56 8Q53 16 42 18Z','#cf3625');
  p.ctx.globalAlpha*=.48;
  p.weave(-3,6,.84,1.39);
  p.end();
  p.shape('M-60 6Q-53-12-27 1Q-4 13 30 6Q9 20-15 11L-1 17Q-19 18-32 10Q-41 6-60 10Z','#7d0e18');
  p.stroke('M-60 4Q-54-17-28-9Q8 4 25-3L46-9Q55-10 55-1M24 23Q43 19 51 8',
    edge,2);
  p.stroke('M-57 15Q-46 7-28 14Q-12 20 1 19M25 12Q42 8 52 3M-29-4Q4 6 24 1','#4b0c15',1.47);
  p.stroke('M-47-6Q-41-10-30-5M-40 9L-26 11M14 22L29 18','#ff7443',1.1);
  p.stroke('M-55-6L-52-9M-49-10L-46-11M-42-12L-39-12M-35-11L-31-10M-27-8L-24-7M-20-6L-17-5M-13-4L-9-3M-5-2L-1-1M3 0L7 .2M12 .1L16 0M21-.55L24-1M27-2L31-3M35-4L38-5M42-6L46-7M49-7L52-6','#ffc279a8',.59);
  p.stroke('M-2 27Q24 31 45 16M37 19L42 16M34 22L31 23M-6 24L-1 25M9 26L16 25M20 24L23 23M43 18L46 16','#500b18',.71);
  p.stroke('M10 5L15 5M38 6L41 4M44 2L47 1M45 13L48 10M19 27L22 26M25 25L28 24M-.4 22L2 23M-29-7L-24-6','#ffa75c98',.66);
  p.comb([33,26],[51,15],[-6,-3.7],10,'#39081b9a',.59);
  p.comb([-49,16],[-19,24],[8,-6],13,'#360a158f');
  p.end();
}

/** Two strips follow a travelling wave. The heavy first fold always remains
 * attached to the knot, even at a cut from walking to facing the wind. */
function tail(p: Pen, r: Rig, near: boolean, edge: string): void {
  const {pace,t,wind,bend} = r;
  const exposure = unit(Math.max(wind,pace*.96));
  const torn = near ? unit(r.a.torn??1) : 0;
  const length = (near?198:238)*(1+.14*exposure)*(1-.39*torn);
  const angle = mix(near?1.19:1.47,near?.07:.34,exposure)-.2*bend;
  // A change of gait acts on the current fold only. Multiplying a long
  // elapsed time by a varying pace can whip the tail backwards on stops.
  const phase = t*4.1+.17*pace*Math.sin(r.phase-.55)+(near?0:2.6);
  const run = Math.cos(r.phase)*8*pace;
  const points = (f: number, y: number): V => {
    const w = 13+6*Math.sin(f*5+1)+5.6*f;
    const k = Math.sin(phase-6.4*f)*17*f + Math.sin(phase*1.42-10.8*f)*7*f;
    const fold = f*(run+Math.sin(t*3.1)*4) + k + y*w;
    const reach = f*length;
    return [-36-Math.cos(angle)*reach+Math.sin(angle)*fold,
      6+Math.sin(angle)*reach+Math.cos(angle)*fold];
  };
  const path: number[] = [], line: number[] = [], bottom: number[] = [], seam: number[] = [];
  const ridge: number[] = [], shade: number[] = [];
  const warp=new Path2D(), stitch=new Path2D();
  for (let i=0;i<=30;i++) {
    const f=i/30;
    path.push(...points(f,-1));
    line.push(...points(f,-.87));
    bottom.push(...points(f,.88));
    seam.push(...points(f,.63-.15*Math.sin(f*8)));
    const crest=.14*Math.cos(6.4*f-phase)-.25*Math.sin(f*8);
    ridge.push(...points(f,-.36+crest));
    shade.push(...points(f,.37+crest));
    if(i>3&&i<29) {
      stitch.moveTo(...points(f,-.7));
      stitch.lineTo(...points(f+.016,-.72));
      const u=.09+.34*Math.cos(i*16.8), du=.021+.009*Math.sin(i*6.91);
      warp.moveTo(...points(f,u));
      warp.lineTo(...points(f+du,u+.05));
      if(i%3) {
        warp.moveTo(...points(f+.004,u+.11));
        warp.lineTo(...points(f+du*.84,u+.15));
      }
    }
  }
  const rim=path.slice();
  const notches=[...points(1,-1),...points(.9,-.56),...points(.98,-.27)];
  const tear=(x:number,y:number,u:number,v:number)=>notches.push(...points(mix(x,u,torn),mix(y,v,torn)));
  tear(.95,-.07,.762,-.095);tear(.928,.085,.954,.035);
  tear(.908,.223,.816,.201);tear(.889,.351,.92,.285);
  tear(.87,.46,.83,.465);tear(.96,.45,.95,.541);
  tear(.975,.66,.866,.693);tear(.99,.87,.977,.887);
  path.push(...notches,...points(1,1));
  notches.push(...points(1,1));
  const lower:number[]=[];
  for (let i=30;i>=0;i--) lower.push(...points(i/30,1));
  path.push(...lower);
  const strip = new Path2D();
  for (let i=0;i<path.length;i+=2) strip.lineTo(path[i],path[i+1]);
  strip.closePath();
  p.fill(strip,p.grad(...points(.04,0),...points(.97,0),...(near?
    ['#660f1e','#ce261c','#8a101f','#ca2b23']:['#4d101e','#921920','#59101c','#971821'])));
  p.ctx.save(); p.ctx.clip(strip);
  // Both weave and shadow travel in the material's own coordinates.
  // The edge gleam stops at each notch instead of crossing the torn tip.
  p.fill([...shade,...lower],near?'#56091a76':'#33091b93');
  const upper:number[]=[];
  for(let i=rim.length-2;i>=0;i-=2)upper.push(rim[i],rim[i+1]);
  p.fill([...ridge,...upper],near?'#f9542248':'#cd362846');
  p.line(ridge.slice(6,-10),'#f872424c',.85);
  p.line(line,near?edge:'#d65a38',1.39);
  p.line(stitch,near?'#ffd58b91':'#dd896571',.61);
  p.line(warp,'#39081e93',.61);
  p.line(seam.slice(10,-8),'#521022',.96);
  p.line(bottom.slice(8,-10),'#48121c',1.22);
  p.comb(points(.28,.35),points(.43,.92),[6,-5],9,'#2e0a1591');
  p.end();
  p.line(rim,ink,2.35);
  p.line(lower,ink,2.21);
  p.line(notches,ink,1.84-.65*torn);
  if(torn>.01) {
    p.begin(0,0);
    p.ctx.globalAlpha*=torn;
    for(const [f,h,lag] of [[.93,-.281,0],[.918,.04,1.3],[.877,.31,3.7],[.915,.548,4.49],[.933,.862,5.12]]) {
      const dx=.034*Math.sin(phase*1.45+lag);
      const tip=h+.071*Math.cos(phase*1.32+lag);
      p.line([...points(f-.041,h),...points(f+.022,h+.025),...points(f+.067+dx,tip)],ink,.63);
      p.line([...points(f-.059,h-.02),...points(f-.004,h+.013)],'#ff8a45b8',.58);
    }
    p.end();
  }
}
