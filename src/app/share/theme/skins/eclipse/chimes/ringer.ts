import {ink,Pen,pigment,offset,V,Sign,joint,lerp} from '../hearth/brush';
import {Gesture,hand,inPalm} from '../hearth/hands';
import {skinTones} from '../hearth/gesture';
import {bead,gild,fleur} from '../airway/brass';

export interface Ringer {
  t:number; x:number;y:number;scale:number;face?:Sign;
  bow?:number; pitch?:number; wind?:number; open?:number; heat?:number;
  crouch?:number; step?:number; pace?:number; smile?:number;
  grip?:Gesture;far?:Gesture;
}

const warm='#ffcc7b',dark='#120d16',edge='#382025';
function hair(p:Pen,wind:number,t:number) {
  const wave=wind*(11+5.83*Math.cos(2.92*t));
  p.shape('M-68-29C-95-7-109 52-103 80L-124 103-76 99-38 78 3 28-24-32Z',
    p.grad(-100,57,-33,79,'#42343a','#87705b','#44343b'),dark,2.61);
  for(let k=0;k<7;k++) {
    p.begin(-66+k*5,7+k*4,1-k*.043,.047*wave+.058*Math.sin(t*1.19+k));
    p.shape('M-7-17Q-53 39-46 58C-52 83-75 96-86 99Q-42 107-29 74L-34 86-21 65-22 79Q-1 57 0 19L7 4Z',
      p.grad(-46,41,3,62,'#b39165','#765d51','#3d2c31','#645447'),dark,1.93);
    p.stroke('M-6-11C-53 53-28 63-68 94M-39 76L-23 43M-27 58L-32 71',k%2?'#d99a53':'#a57951',1.21);
    p.end();
  }
}

/** A milky linen band and the three tiny blind stitches are the only
 * bright marks in the old man's face before the child brings the lamp. */
function head(p:Pen,a:Ringer) {
  const heat=a.heat??0,wind=a.wind??0,smile=a.smile??0;
  const voice=a.open??0;
  const lit=pigment('#c67249','#ffca70',heat);
  const gold=pigment('#b78652','#ffe28d',heat);
  p.shape('M-65-21C-67-92-18-102 27-88Q76-77 74-35L72-21 82-15 78-7 88 3 102 24 100 28 87 31 83 37 85 46 82 54 74 60 72 78 46 89 8 80-33 41-54 13Z',
    p.grad(-61,0,94,27,'#41252b','#9c4a2c','#bf7840',lit),ink,2.67);
  p.shape('M23-7L77-16 77-6 65 14 84 32 72 41 28 41-13 1-35 14 9 87 6 124-45 111-53 31-59-4Z','#723227');
  p.shape('M43-3L73-8 67 7 76 22 62 17 46 25 31 31 14 20Z','#e395592b');
  p.stroke('M67 15Q77 16 77 26L88 29M76 32L65 33M25 26L51 49M36 23L55 31M14-61L54-53M30-65L62-54M46-70L61-61M39 1L65 2M30 4L53 11 65 10','#612824',1.41);
  p.stroke('M72-41L69-25M81-3L95 18 100 25M54-73L66-62',warm,1.76);
  p.comb([21,14],[52,24],[3.44,9],13,'#61252cb7',1.16);
  // Jaw, ivory moustache, a single plait held by a brass ring.
  p.begin(51,44,1,.071*voice);
  p.shape('M-70-48C-59-37-46-20-35-13L-39-25-16-12Q11-1 28 5L35 27 43 12 41 32 53 23Q48 82 26 102L28 88Q16 111-14 114L-38 62-53 55-65 25Z',
    p.grad(-47,27,33,6,'#48323a','#81604a','#b99165','#573931','#e9b467'),ink,2.97);
  p.stroke('M-62-34Q-54-6-31 4M-49-14L-27 24M-28-6Q-20 10 6 21M3 40Q19 78 12 95M33 30Q38 53 26 74','#59342e',1.6);
  p.stroke('M-42-10Q-16 43 21 53M14 42Q28 66 15 90M36 47L49 31M-31 22L-15 54M5 23L18 33',gold,1.48);
  p.begin(3,79,1,.061+.15*wind+.063*Math.sin(a.t*2));
  for(let k=0;k<6;k++) {
    p.begin(1,k*10,1-k*.105,.11*Math.cos(k),k%2?-1:1);
    p.shape('M-19-6Q-6-12 13 4L12 21 3 27-15 13Z',p.wash(0,19,'#d2985e','#855942','#37212b'),ink,1.63);
    p.stroke('M-17-3L-4 3 8 12',gold,1.12);p.end();
  }
  p.shape('M-7 52L12 55 9 76-6 69-11 83-13 72Z',p.wash(45,88,'#51302b','#c79553','#3a2530'),ink,1.72);
  p.fill([-13,42,13,44,10,58,-11,57],p.grad(-12,45,11,48,'#362429','#f9d678','#824a25','#4d2b1f'),ink,2.1);
  bead(p,-3,50,3.14);p.end();
  p.end();
  p.begin(68,48,1,-smile*.24);
  p.oval(0,-3,13+smile,1.61+voice*6.48,'#28101a','#6e3021',1.76);
  if(voice>.23)p.line([-7,-voice*6,6,-voice*6],warm,2);
  p.end();
  p.shape('M82 30Q66 25 56 34L21 54 39 55 26 65Q48 59 67 45L70 55 81 41 88 46 86 34Z',
    p.grad(36,57,75,26,'#b17143','#e1aa66','#714931','#f2c676'),ink,1.79);
  p.stroke('M76 33Q65 33 56 42L37 52M83 32L85 40',gold,1.6);
  // A soft band of linen around the eyes. A raised knot lives behind the ear.
  p.shape('M-93-48Q-52-84 26-50Q58-41 80-42L84-10 77-4Q54-1 18-11Q-62-28-92-8L-97-23Z',
    p.grad(-43,-58,-51,-11,'#5e4542','#ccb596','#9b755a','#dec49a','#72483c'),ink,2.62);
  p.clip('M-93-48Q-52-84 26-50Q58-41 80-42L84-10 77-4Q54-1 18-11Q-62-28-92-8L-97-23Z');
  p.weave(14,-35,1.4,1.46);
  p.end();
  p.stroke('M-55-51Q1-46 28-34Q52-25 78-25M-4-31L40-23M-56-20L-19-30M23-18L57-12M-9-50L49-32','#644836',1.72);
  p.stroke('M3-55L34-45 74-41M4-17Q34-10 56-10M61-9L77-10','#ffe4a4',1.84);
  for(let i=0;i<3;i++) {
    const x=58+6*i;
    p.line([x,-38,x+1,-31],edge,3.12);
    p.line([x,-38,x+1,-32],gold,1.29);
  }
  p.shape('M-5-9Q-33-39-35-7Q-30 24-13 26Q-4 25-2 13L-9 1Z',
    p.grad(-32,0,-8,-15,'#6c352b',lit,'#9d4c31'),ink,2.31);
  p.stroke('M-26-5Q-22-18-14-9L-13 7-19 10-15 18M-19-1L-10 3','#6b3629',1.4);
  p.oval(-14,24,4,6,gold,ink,1.57);
  p.oval(-14,32,5,5,'#1f5846',ink,1.24);
  p.shape('M-35 21Q-59 22-78-4L-71 11Q-96 3-101-29L-106-17-107-59Q-98-81-80-83L-90-91-72-87Q-40-115 12-101L32-96Q44-100 59-95L48-91 63-85 86-83Q66-69 45-73L56-63Q22-81 0-65L23-57-12-58Q-31-41-26-16L-43-25-36 1-46-1Z',
    p.grad(-19,-113,-64,4,'#d6b27b','#785d4f','#ab8863','#483443','#60463e'),ink,3.01);
  p.stroke('M-89-55Q-54-98-12-92M-82-34Q-62-81-14-75M-27-101L20-90 42-91M-67-8L-78-42M-52-9L-55-40-30-66M-58 12L-60-26M-42-34L-31-54','#302129',1.69);
  p.stroke('M-56-95L-29-103 9-99M27-97L52-89 72-86M-18-68Q12-82 41-72M-9-95L30-87M-24-56L-31-31',gold,2.01);
  p.comb([-54,-74],[-33,-84],[-19,24],10,'#ffd59578',1.35);
  p.begin(-87,-65,1,wind*.12+.02*Math.sin(a.t*2.33));
  p.oval(-4,0,40,35,p.wash(-38,35,'#9f8465','#4f3941','#846044','#301d2a'),ink,2.42);
  p.stroke('M-36 7Q-48-16-16-31M-18-30Q-42-8-27 18M-8-31Q-28-17-19 17M3-30Q-20-14-4 26M20-28Q3-20 4-6',gold,1.25);
  gild(p,[-36,-34,-16,-15,67,8],3.72);
  fleur(p,-36,-33,12);
  p.end();
}

/** Tendons turn with the palm. The rolled edge of the cuff hides the
 * wider end of the arm, leaving a triangular sliver of amber skin. */
function wrist(p:Pen,d:number,angle:number,heat:number,rotation:number,depth:number) {
  const edge=d*.78;
  const start:V=[d,0];
  const origin=offset(start,22,0,angle);
  const direction=angle+rotation;
  const top=offset(start,-6.41,-11.39,angle);
  const side=offset(start,-6.41,11.39,angle);
  const skin=new Path2D();
  skin.moveTo(edge,-22);
  skin.bezierCurveTo(edge+8,-19,...offset(top,-8,0,angle),...top);
  skin.lineTo(...side);
  skin.bezierCurveTo(...offset(side,-8,0,angle),edge+13,18,edge,24);
  p.fill(skin,p.grad(...offset(origin,0,-13*1.47*depth,direction),
    ...offset(origin,0,14*1.47*depth,direction),...skinTones(heat)));
  p.line(skin,ink,1.93);
  p.ctx.save();p.ctx.clip(skin);
  p.begin(...start,1,angle);
  p.shape('M-39 11Q-25 9-10 6L-12 11-9 16-29 24Z','#6a27294b');
  p.stroke('M-8-11Q-16-8-25-11M-13-6L-21-4M-16-5L-18-1M-8 6Q-14 6-22 11M-7 9L-11 11M-5 3L-7 2','#783425',.99);
  p.stroke('M-14-7L-20-6M-13 1L-7-.24M-21-12L-14-11',warm,1.04);
  p.stroke('M-14-3L-9-2M-11-4L-8-3M-13 1L-10 4M-17 4L-12 7M-23 4L-21 5','#7c352bbd',.78);
  p.comb([-15,6],[-24,8],[-3,-4],5,'#5c2226a0',.78);
  p.end();p.end();
}

function sleeve(p:Pen,from:V,a:Ringer,gesture:Gesture,heat:number,near:boolean) {
  const at=gesture.at;
  const h=gesture.kind,angle=gesture.angle??0;
  const palm=offset(at,-(h==='point'?62:h==='pinch'?53:22),0,angle);
  const jointAt=joint(from,palm,133,128,gesture.bend??(near?1:.69));
  const elbow=gesture.elbow?lerp(jointAt,gesture.elbow,gesture.guide??1):jointAt;
  const length=p.bone(from,elbow);
  p.ctx.scale(length/138,1);
  const cloth=p.wash(-42,44,near?'#58726a':'#374747','#2d403c','#20232d','#1a121f');
  p.shape('M-12-38Q-4-51 23-45L38-32 79-30 96-36 104-32 142-39 158-22 157 24 124 43 118 37 103 47 61 40 43 52 37 46 21 47Q-11 44-27 26L-27-18Z',cloth,ink,3.42);
  p.stroke('M-17-36Q-4-43 18-39L42-23 86-26M61 38L77 23 99 23M34 42L54 22 54 5M82-16L96-31M109-27L133-28','#9e8a5c',1.66);
  p.stroke('M-22-19L-4 14 18 22M13-17Q49-4 42 27L79 4M50 29L71 19M70-13L100-28M76-22L100-31M111 38L102 22M108 26L132 12',ink,2.23);
  p.comb([20,32],[97,35],[-8,-16],23,'#100b188f');
  p.end();
  const d=p.bone(elbow,palm);
  const cable=h==='hawser'?inPalm(gesture,1.47*a.scale,a.face??-1):undefined;
  if(cable)cable.callus=true;
  wrist(p,d,angle-Math.atan2(palm[1]-elbow[1],palm[0]-elbow[0]),heat,cable?.tilt??0,h==='shield'?.75:1);
  p.ctx.scale(d/128,1);
  p.shape('M-29-31L-15-43 13-38 30-44 69-38 78-32 105-32 105 36 101 43 56 41 40 46 34 42 15 48 4 40-15 38-24 17Z',
    p.wash(-43,43,'#3c5a4d','#143637','#282636','#100e16'),ink,3.12);
  p.stroke('M-21-28L10-32 31-41 34-37 65-35M72 34L83 23 84 2M-1 35L13 25M46-29L62-20M66-28L88-22','#b69560',1.5);
  p.stroke('M-18-14L9-18 24-4 29-21M25-23L35-38M48-32L79 21M25 38L45 18 74 13M47 36L76 26 80 31',ink,2.04);
  p.shape('M-11 28Q14 21 24-1L24 7Q34 1 33-10L38 4 58 15Q48 18 27 35L14 40Z','#110d195c');
  p.stroke('M-5 19L5 13 9 4M8 21L15 16M43-16L64 10M45-19L58-5M26 35L37 28M-4-17L3-16M7-14L11-12','#70865b',1.22);
  p.stroke('M-7 29L-2 24M-2 26L1 23M27-18L28-15M36-19L43-9M31 23L45 14M53 6L61 12M59 1L65 7M65 9L72 14M62 28L71 23',ink,1.73);
  p.comb([26,37],[45,25],[-6,-9],11,'#140e198c',.99);
  p.shape('M75-35L103-35Q114-8 108 27L103 37 79 37Q83 0 75-35Z','#130d16',ink,2.72);
  p.shape('M75-38Q90-42 101-39C112-18 112 22 106 36L93 39 80 35Q86 9 75-38Z',
    p.wash(-39,39,'#ffe391','#bf7432','#894124','#672624','#35121c'),ink,2.59);
  p.stroke('M77-38Q91-40 100-38M83-36Q91-12 90 9M84-34L86-26M86-24L87-19M88-14L89-8M90-4L90 1M89 8L89 14M89 18L87 29M96-36Q108-6 102 27','#f4bd69',1.42);
  p.stroke('M80-31Q88-7 86 11M85 14L85 18M84 21L83 23M98-26L101-17M99 8L98 13M98 21L97 28M90 33L98 34','#431724',1.76);
  p.stroke('M83-36L85-31M89-8L90-4M98-29L100-22M100-13L101-9M104 5L104 9M93-33L96-35M88 18L87 22M88 27L87 30','#ffefa5',1.09);
  for(let k=0;k<4;k++)bead(p,[89.1,93.8,95.7,94.6][k],-28+k*16.4,3.34);
  p.end();
  p.begin(at[0],at[1],1.47,angle);
  hand(p,gesture.kind,heat,near,gesture.pressure,cable);
  p.end();
}

/** Feet share the floor with the other figures. All contacts are given in
 * stage coordinates. The staff never slides with the cloak or the beard. */
export function ringmaster(p:Pen,a:Ringer) {
  const sign=a.face??-1,s=a.scale,t=a.t;
  const lift=a.crouch??0,heat=a.heat??0,bend=(a.bow??0)+.18*lift+.018*Math.sin(2.26*t);
  const wind=a.wind??0;
  const pace=a.pace??0,step=a.step??0;
  const gait=Math.sin(Math.PI*step)*pace;
  const breath=3.6*Math.sin(t*2.45);
  const hip:V=[-lift*66,-231+lift*122-7*pace*gait*gait];
  const shoulder=offset(hip,0,-161+breath,bend);
  const neck=offset(shoulder,19,-57,bend);
  const crown=offset(neck,16,-63,.51*bend);
  const local=([x,y]:V):V=>[(x-a.x)*sign/s,(y-a.y)/s];
  p.begin(a.x,a.y,s,0,sign);
  for(const i of [1,-1]) {
    const x=38*i+gait*i*94;
    const y=-Math.max(0,i*Math.cos(Math.PI*step))*36*pace;
    p.begin(x,y,1,-.13*gait*i);
    p.shape('M-34-114L25-118 18-49 35-28 58-15Q67-3 48 1L-26 1-31-11Z',
      p.wash(-56,6,'#341823','#7b392b','#25131a','#160e18'),ink,3);
    p.stroke('M-25-5H55M-26-22L19-38M-29-37L19-51M10-39L38-21','#dc9454',2.05);
    p.end();
  }
  const pose=(g:Gesture|undefined,near:boolean):Gesture=>g?
    {...g,at:local(g.at),elbow:g.elbow&&local(g.elbow)}:
    {at:near?offset(hip,-12+gait*58,74):offset(hip,74-gait*72,76),angle:near?1.1:1.34,kind:'rest'};
  sleeve(p,offset(shoulder,41,8,bend),a,pose(a.far,false),heat*.7,false);
  const hem=-hip[1]-21,dx=wind*(57+27*Math.cos(t*3.16));
  p.begin(...hip);
  const skirt=[-84,-36,54,-41,113,64,131,hem*.73,154,hem-12,98,hem,87,hem-5,43,hem+2,0,hem,-73,hem-6,-119,hem-4,-165-dx,hem-26,-133-dx*.51,hem*.46];
  p.fill(skirt,p.grad(-153,0,101,36,'#130e1c','#242530','#2c4943','#1a1927','#426051'),ink,3.37);
  p.line([-163-dx,hem-36,-94,hem-21,-25,hem-19,63,hem-14,140,hem-21],'#97603b',7.25);
  p.line([-165-dx,hem-34,-94,hem-18,-25,hem-16,63,hem-11,140,hem-18],'#e2a658',2.01);
  for(const x of [-81,-42,18,63]) {
    p.line([x,-21,x*1.23,hem*.37,x*1.6,hem-29],ink,4);
    p.line([x-4,12,x*1.23-7,hem*.51,x*1.63-6,hem-37],'#667359',1.56);
  }
  p.end();
  p.begin(...hip,1,bend);
  const robe='M-102-162Q-68-214-22-211L56-190 81-161 95-97 82-68 98-37 72 7 93 78 21 97-67 79-109 94-120 39-103 14-116-18-107-35-127-71Z';
  p.shape(robe,p.grad(-76,-174,71,-16,'#3b5451','#212f37','#16222b','#41604e'),ink,3);
  p.clip(robe);p.weave(-32,-127,1.42);p.weave(29,0,1.39);p.end();
  p.stroke('M-76-180L-43-184 22-129 39-65M86-114L47-62 37-38M65 3L77 70 33 89M-99 74L-49 60 33 84','#758966',2.3);
  p.shape('M-65-23L-66-44Q3-31 78-65L89-22Q15 7-89 3L-103-24Z',
    p.wash(-52,4,'#a04a28','#4e2621','#20101a'),ink,3);
  p.stroke('M-60-37Q6-21 82-55M-81-1Q23-1 84-31',warm,1.87);
  p.oval(45,-31,24,26,'#51311f',ink,2.39);fleur(p,45,-32,19);
  for(let i=0;i<3;i++) {
    const u=-24+19*i;
    gild(p,[u,-14,u-6+(wind*22+5)*Math.sin(t*2.45+i),39+14*i],2.69);
    bead(p,u-6+(wind*22+5)*Math.sin(t*2.45+i),39+14*i,7.56);
  }
  p.end();
  p.begin(...crown,1,bend*.56+(a.pitch??0));
  hair(p,wind,t);
  p.end();
  p.begin(...shoulder,1,bend);
  p.shape('M-129-24L-84-81-8-95 67-68 99-6 76 12 42 21 36 37-46 13-71 22-111 17-154 11Z',
    p.grad(-74,-104,28,8,'#b67144','#643322','#3b2127','#281621'),ink,3.31);
  p.stroke('M-144 6L-97-52-41-81M-97 12L-75-12 49 24 83 4M-117-12L-87-17-50-7','#e7a75e',2.64);
  p.stroke('M-102-32Q-59-55 24-10M-84-48L-21-27M-40-61L44-26',ink,2.43);
  p.oval(-60,-21,20,20,'#8c5025',ink,3.33);fleur(p,-60,-20,15);
  p.end();
  p.begin(...crown,1,bend*.56+(a.pitch??0));
  head(p,a);
  p.end();
  sleeve(p,offset(shoulder,-52,27,bend),a,pose(a.grip,true),heat,true);
  p.end();
}

