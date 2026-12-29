import {Kit, ease} from '../../tram/art';
import {Model} from './motion';
import {keeperCuff} from './oilskin';
import {braid,clips} from './tresses';

const {ink,base,sun,rim,dark,shade}=keeperCuff;
const hair='#20192a',blue='#3c3850',linework='#151526',red='#a82626';

/** The turn at the seawall reveals the inside fold at the back of the hood.
 * It lies on the shoulders and the free end of the braid passes over it. */
export function hood(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  ctx.save();ctx.translate(m.hip.x,m.hip.y);ctx.rotate(m.lean);
  ctx.translate(0,5*m.breath);
  fill('M-102-315Q-93-354-77-363L-25-355Q34-348 72-366L87-354 95-320 91-292 66-267-31-252-83-280Z',
    wash(-92,-317,82,-339,'#651c31',red,'#dd3a25','#ff7b31'),ink,3.76);
  fill('M-76-356Q-46-333-11-334L-32-329 33-328 42-342 39-329 66-345Q52-321 21-316L29-320-4-316-47-327-79-321Z',
    '#772034');
  line('M-72-356Q-29-338 19-342M-54-331L-19-326M46-339L71-357 79-348','#f0753e',2.63);
  line('M36-322Q66-327 77-344M71-360L84-348','#ffb458',2.34);
  fill('M-123-311Q-92-296-52-309Q-4-317 26-309Q89-307 104-321L117-287 110-261 108-242Q75-202 32-188L-14-179Q-75-198-96-227L-117-253-114-269-126-288Z',
    wash(-88,-284,76,-223,shade,base,sun,base),ink,4.35);
  fill('M-118-304Q-74-282-3-297L-34-286Q12-269 62-285L34-268 96-310 105-285 86-247 41-235 13-207-18-191-75-225-86-252-107-270Z',
    '#cb5b1d');
  fill('M-76-281L-21-287Q19-271 72-285L53-266 81-274 54-252 18-247 36-253-6-245-57-263-32-265Z',
    '#8e342c');
  fill('M-66-250L-38-248-11-231 21-241-7-229-17-208-33-222-52-222Z',dark);
  fill('M-53-219L-28-214-22-197 8-211 22-211 45-229 68-221 33-200-15-182Z',shade);
  fill('M-122-311Q-92-325-57-320Q-4-309 23-316L102-325Q120-313 117-297L94-274 86-287Q41-289 14-277Q-15-275-38-281L-79-289-102-274-116-283Z',
    wash(-94,-316,73,-287,base,sun,base,sun),ink,3.47);
  line('M-112-302L-108-315-80-314-63-311M-28-306Q3-300 41-309M56-311L101-317 110-302',rim,3.25);
  line('M-103-281L-79-297-38-292M-19-287L20-284 53-291 84-293M97-281L111-291',dark,2.13);
  line('M-101-269Q-84-252-66-251M-71-226Q-48-213-26-190M-14-186L-9-215 6-240M10-249L21-270',dark,2.62);
  line('M110-276L103-248 73-223M62-218L39-206M31-203L3-191',rim,3.17);
  ctx.restore();
}

function cheek(b:Kit,m:Model) {
  const {ctx,fill,line,wash,oval}=b;
  const k=m.turn;
  const x=95+5*k;
  const skin=new Path2D();
  skin.moveTo(12,-50);skin.quadraticCurveTo(55,-78,x-11,-46);
  skin.quadraticCurveTo(x-1,-27,x-5,-3);
  skin.quadraticCurveTo(x-5,5,x+7*k,15);
  skin.quadraticCurveTo(x+4*k,21,x-4,21);
  skin.quadraticCurveTo(x-7,28,x-7,34);
  skin.lineTo(x-8,36);skin.lineTo(x-7,39);skin.lineTo(x-10,46);
  skin.quadraticCurveTo(x-14,65,x-25,71);
  skin.quadraticCurveTo(32,75,12,39);
  fill(skin,wash(34,28,99,-7,'#9f4d43','#ef9a68','#ffc981','#ffe8a3'),ink,2.47);
  fill([26,-41,x-5,-36,x-7,-19,x-14,-23,x-15,-13,x-24,-19,x-28,-7,44,18,34,57],
    '#b75947aa');
  fill([24,41,50,43,67,61,x-26,70,48,64,35,57],'#9f413e76');
  const glint=new Path2D();
  glint.moveTo(x-6,-3);glint.quadraticCurveTo(x-6,5,x-2+7*k,15);
  glint.lineTo(x-5,19);
  line(glint,'#fff1b7',2.33);
  line([x-6,23,x-9,32,x-8,35],'#ffe3a4',1.85);
  line([x-10,37,x-14-8*k,37-3*m.expression.smile],ink,1.91);
  line([x-26,68,x-20,64,x-15,57],'#ffda91',2.51);
  const e=m.eye;
  const open=1-m.expression.blink;
  ctx.save();ctx.translate(e.x,e.y);ctx.scale(.51+.42*k,1);
  ctx.globalAlpha*=ease(.01,.3,k);
  const edge=2.2-12.2*open;
  const p=new Path2D();
  p.moveTo(-13,2);
  p.quadraticCurveTo(-6,edge-1.8,6,edge);
  p.lineTo(8,3+open*2);p.quadraticCurveTo(3,9*open,-13,2);
  if(open>.043) {
    fill(p,'#fffbdc');
    b.mask(p,()=>{
      oval(4,0,6.64,9.4,'#432030',linework,1.53);
      oval(4,-2,4.65,6.29,linework);
      oval(4.61,-4.27,2.15,1.84,'#fffde4');
      line([2.4,4.6,3.8,3.53],'#ffb556',1.47);
    });
  }
  const lash=new Path2D();
  lash.moveTo(-16,-1);lash.lineTo(-12,1);
  lash.quadraticCurveTo(-5,edge-2,6,edge);lash.lineTo(9,edge-.6);
  line(lash,linework,2.76);
  line([-12,-16,-7,-21,6,-22],ink,2.14);
  for(let j=0;j<5;j++){
    const u=-15+3.23*j;line([u,11,u+3,17],'#d06a47',1.41);
  }
  ctx.restore();
}

function nape(b:Kit,m:Model) {
  const {ctx,fill,line,wash}=b;
  const offset=-41*m.turn;
  const ear=65+offset;
  const t=m.t;
  const flow=4*m.wind*Math.sin(t*4.2);
  ctx.save();
  ctx.translate(ear,18);ctx.rotate(-.19);
  fill('M-7-13Q8-24 12-9Q16 5 5 14Q-5 24-12 11L-17-1Z',
    '#e8895d',ink,2.19);
  fill('M-7-4Q-1-17 7-10L8-3Q0-6-2 5L-7 6Z','#a8473e');
  line('M3-7Q11-6 7 2L2 7M-3 7L-4 10','#88352f',1.73);
  line('M6-14Q12-10 12-3M8 5L4 12','#ffe199',2.03);
  ctx.restore();
  const dome=new Path2D();
  dome.moveTo(ear-7,3);
  dome.quadraticCurveTo(ear+1,-8,ear+12,7);
  dome.bezierCurveTo(ear+8,-15,ear+19,-27,ear+22,-35);
  dome.quadraticCurveTo(ear+22,-28,ear+19,-18);
  dome.lineTo(89,-39);dome.quadraticCurveTo(91,-25,88,-16);
  dome.bezierCurveTo(112,-70,68,-118,9,-123);
  dome.bezierCurveTo(-70,-134,-118,-88,-110,-21);
  dome.quadraticCurveTo(-109,24,-73+flow,48);
  dome.lineTo(-80+flow,47);dome.lineTo(-63+flow,60);
  dome.lineTo(-42,62);dome.lineTo(-38,69);
  dome.bezierCurveTo(-22,66,ear-35,62,ear-16,38);
  dome.quadraticCurveTo(ear-21,47,ear-28,52);
  dome.quadraticCurveTo(ear-5,42,ear-7,3);
  fill(dome,wash(-66,-111,46,25,'#482331','#241c2d','#222238','#151623'),linework,2.77);
  fill('M-98-59Q-67-101-29-95L-43-92Q-10-105 23-92L15-96 43-83Q62-75 72-55L55-68 58-60Q47-76 31-74L35-70 8-79 10-74-14-80-8-72-33-79-29-74-54-73-48-78-78-66-70-75Z',
    '#64313b');
  fill('M-105-32Q-89 7-47 21L-61 12-25 31-43 28-37 39-66 25-53 38Q-87 19-105-32Z',blue);
  fill('M-96-49Q-84-68-53-73L-63-70Q-27-80 6-64L-14-69-7-62-38-69-27-63-54-65-48-60-76-53-72-59Z',blue);
  line('M-108-46Q-108-89-62-111M-53-114Q-22-124-2-121M8-121Q52-118 78-89M83-81Q98-62 95-43',
    '#f8ac5f',2.31);
  line('M-102-62Q-86-100-54-104M-88-70Q-60-100-16-96M26-92L50-83 70-62','#a25440',1.96);
  line('M-102-5Q-89 27-58 40M-71 18L-53 29M-97-29Q-85 4-46 15','#685068',1.78);
  line('M-56 24Q-16 20 8-10M-29 44Q-12 42 9 21',blue,2.03);
  const stroke=new Path2D();
  stroke.moveTo(ear,-29);stroke.quadraticCurveTo(ear-6,-1,ear-23,12);
  stroke.quadraticCurveTo(ear-15,8,ear-8,-1);
  stroke.quadraticCurveTo(ear-26,29,-27,46);
  stroke.quadraticCurveTo(ear-36,43,ear-18,33);
  stroke.lineTo(ear-22,37);stroke.quadraticCurveTo(ear-8,28,ear-5,17);
  fill(stroke,blue);
  ctx.save();ctx.translate(ear+9,-40);ctx.rotate(.03*flow);
  fill('M-8-23Q24-13 9 22Q1 42 10 56L15 61Q4 60-1 45L-1 51Q-10 40-3 20Z',hair,linework,1.91);
  line('M8 8Q10 23 3 37M3 41L6 55','#9e5140',1.99);
  ctx.restore();
  clips(b,ear+7,-44,-.34);
}

export function reversePortrait(b:Kit,m:Model) {
  const {ctx,line,fill}=b;
  braid(b,m);
  ctx.save();ctx.translate(m.skull.x,m.skull.y);ctx.rotate(m.pitch);
  const t=m.t;
  for(let j=0;j<6;j++) {
    const x=-72+7*j,y=1+6*j;
    const dx=-(38+m.wind*(28+17*Math.cos(j*.9)));
    const dy=7+13*Math.sin(j+2.92*t)+8*m.wind;
    const p=new Path2D();p.moveTo(x+2,y-32);
    p.quadraticCurveTo(x-12,y+8,x+dx,y+dy);
    p.quadraticCurveTo(x-27,y+9+dy,x+6,y+26);
    fill(p,j%3?hair:blue,linework,1.72);
  }
  cheek(b,m);
  nape(b,m);
  const tail=new Path2D();
  tail.moveTo(-93,-76);tail.bezierCurveTo(-143,-13,-91,11,-165,27+9*Math.sin(3.61*t));
  line(tail,hair,1.58);
  fill('M-15-116Q3-138 15-130Q5-131-4-118M-4-119Q15-132 30-126Q5-127 2-115',hair);
  line('M-8-122Q4-134 11-131','#bf7251',1.05);
  ctx.restore();
}
