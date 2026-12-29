import {Brush,Kit,fract,kit,mix,tau,unit} from './art';

interface Vector {x:number;y:number}
export interface SwimPoint extends Vector {
  /** In screen space. For a hand the vector points from the wrist to the fingertips. */
  angle:number;
}
export interface SwimPose {
  hand:SwimPoint;
  farHand:SwimPoint;
  head:SwimPoint;
  mouth:SwimPoint;
}
export interface SwimmerOptions {
  mode?:'crawl'|'float'|'reach'|'rise';
  /** Heading before reflection. Zero swims horizontally, −π/2 swims up. */
  angle?:number;
  facing?:1|-1;
  /** Accumulated stroke cycles. If absent, the mode supplies its own tempo. */
  phase?:number;
  strength?:number;
  /** Amount of reach, grip and three-quarter turn toward camera. All in [0,1]. */
  reach?:number;
  grip?:number;
  turn?:number;
  /** Relative head pitch. Positive looks down toward the chest. */
  look?:number;
  /** Both wrists stream together during the airborne spring and entry. */
  streamline?:number;
  /** Palm centre in the same coordinates as x,y. Clamped to the arm's reach. */
  target?:Vector;
  /** When collecting something with the free hand, place it between
   * the rear forearm and the grip. All targets are in paper coordinates. */
  farTarget?:Vector;
  farGrip?:number;
  farHeld?:(ctx:Brush,point:SwimPoint)=>void;
  /** Optional object painted in world coordinates behind the near fingers. */
  held?:(ctx:Brush,point:SwimPoint)=>void;
}

const outline='#13223a',ink='#0b1425',sun='#ffdda9',rim='#96eeee';
const add=(a:Vector,b:Vector):Vector=>({x:a.x+b.x,y:a.y+b.y});
const sub=(a:Vector,b:Vector):Vector=>({x:a.x-b.x,y:a.y-b.y});
const length=(v:Vector)=>Math.hypot(v.x,v.y);
const turn=(v:Vector,a:number):Vector=>({
  x:v.x*Math.cos(a)-v.y*Math.sin(a),y:v.x*Math.sin(a)+v.y*Math.cos(a)
});
const shift=(x:number,y:number,a:number):Vector=>turn({x,y},a);
const blend=(a:Vector,b:Vector,u:number):Vector=>({x:mix(a.x,b.x,u),y:mix(a.y,b.y,u)});
const direction=(a:Vector,b:Vector)=>Math.atan2(b.y-a.y,b.x-a.x);

interface Arm {
  shoulder:Vector;
  elbow:Vector;
  wrist:Vector;
  palm:Vector;
  angle:number;
  grip:number;
}
interface Leg {
  hip:Vector;
  knee:Vector;
  ankle:Vector;
  toes:number;
}

type Waypoints=readonly (readonly [number,number])[];
// Periodic Catmull–Rom spline through the catch, pull, finish and recovery.
// Elbow positions are solved afterwards so the hand moves continuously
// through the turn at the hip, even if a scene samples frames out of order.
function stroke(points:Waypoints,t:number):Vector {
  const n=points.length,u=fract(t)*n;
  const i=Math.floor(u),f=u-i;
  function interp(k:number) {
    const a=points[(i+n-1)%n][k],b=points[i][k],c=points[(i+1)%n][k],d=points[(i+2)%n][k];
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
  }
  return {x:interp(0),y:interp(1)};
}

const crawl:Waypoints=[
  [21,-54],[31,-46],[43,-29],[51,-8],[49,14],[34,39],
  [10,55],[-18,43],[-29,17],[-32,-14],[-20,-41],[1,-57],
];
const rise:Waypoints=[
  [16,-56],[36,-42],[48,-16],[47,16],[23,42],[-7,51],[-24,29],[-28,-8],[-12,-43],
];

function solve(shoulder:Vector,goal:Vector,wristTurn:number,grip:number):Arm {
  const a=30.15,b=30.85;
  const v=sub(goal,shoulder),distance=length(v);
  const d=Math.max(2.3,Math.min(a+b-.19,distance));
  const dx=distance<.001?1:v.x/distance,dy=distance<.001?0:v.y/distance;
  const along=(a*a-b*b+d*d)/(2*d);
  const bend=Math.sqrt(Math.max(0,a*a-along*along));
  const elbow=add(shoulder,{x:dx*along-dy*bend,y:dy*along+dx*bend});
  const palm=add(shoulder,{x:dx*d,y:dy*d});
  const angle=direction(elbow,palm)+wristTurn;
  const wrist=add(palm,shift(-4.25,0,angle));
  return {shoulder,elbow,wrist,palm,angle,grip};
}

function pose(t:number,x:number,y:number,height:number,options:SwimmerOptions) {
  const {mode='crawl',facing=1,look=0}=options;
  const resting=mode==='float',reaching=mode==='reach',ascending=mode==='rise';
  const z=Math.max(.00001,height/200);
  const heading=options.angle??(resting?-Math.PI/2:ascending?-1.23:0);
  const body=heading+Math.PI/2;
  const phase=options.phase??t*(resting ? .323:reaching ? .538:ascending ? .852:.96);
  const power=unit(options.strength??1);
  const roll=unit(options.turn??(resting ? .52:.12));
  const lean=unit(options.reach??(reaching||options.target?1:0));
  const p=tau*phase;
  const pulse=Math.sin(p)*power,wave=Math.sin(2*p-.48)*power;
  const shoulderRock=(.09-.063*lean)*pulse;
  const pitch=(resting ? .099:ascending ? .048:.028)+shoulderRock+.039*wave-.037*lean;
  const angle=pitch+body;
  const neck=shift(.34,-56,pitch);
  const skullAngle=pitch+look+(resting?-.14:ascending?-.41:-.81)+.049*wave-.072*lean;
  const lifted=resting?0:lean;
  const skull=add(neck,shift(1.56-6.57*lifted,-18.44-2.13*lifted,skullAngle));
  const local=(v:Vector)=>turn({x:(v.x-x)*facing/z,y:(v.y-y)/z},-body);
  function world(v:Vector,a:number):SwimPoint {
    const u=turn(v,body),d=shift(1,0,a+body);
    return {x:x+facing*z*u.x,y:y+z*u.y,angle:Math.atan2(d.y,d.x*facing)};
  }
  function arm(near:boolean):Arm {
    const side=near?1:-1;
    const base=-side*(4.3+9.17*roll)+.5;
    const shoulder=shift(near?mix(base,1.41,lean):base,-49.8-side*pulse*3.57,pitch);
    const q=phase+(near?0:.5);
    const a=q*tau;
    const idle={x:26*Math.cos(a)*power+4+side*11*roll,y:39+8*Math.sin(a)*power};
    let relative:Vector;
    if(resting||reaching){
      const scull={x:(near?-32:29)+10*Math.cos(a),y:21+18*Math.sin(a)};
      relative=blend(idle,scull,resting ? .72:.49);
    }else{
      const active=stroke(ascending?rise:crawl,q);
      relative=blend(idle,active,power);
    }
    const neutral=add(shoulder,turn(relative,pitch));
    const requested=near?options.target:options.farTarget;
    const target=requested?local(requested):
      add(shoulder,shift(near?28:24+11*roll,near?-53:46,pitch));
    // Project the recovery across the chest, outside the shoulder joint.
    // A straight line to an opposite reach would invert the elbow.
    const u=near?lean:requested?1:lean*.88;
    const along=blend(neutral,target,u);
    const sweep=near?blend(along,add(shoulder,shift(46,1,pitch)),3.12*u*(1-u)):along;
    const goal=blend(sweep,add(shoulder,shift((near?1:11)+3*roll,-60,pitch)),options.streamline??0);
    const wristTurn=(.19*Math.sin(a+.67)+.091*wave)*(1-lean);
    const grip=near?unit(options.grip??0):unit(options.farGrip??(.071+.16*Math.abs(pulse)));
    return solve(shoulder,goal,wristTurn,grip);
  }
  function leg(near:boolean):Leg {
    const side=near?1:-1;
    const q=p*(resting?1:ascending?2:3)+(near?0:Math.PI);
    const flutter=power*(1-lean*.41);
    const hip=shift(-side*(3.86+roll*3.11),1.48,pitch*.23);
    const kneeAngle=(resting ? .41:.13)+(resting ? .24:.36)*Math.sin(q-.36)*flutter
      +side*(.06+.11*lean);
    const bend=(resting ? .47:.16)+(ascending ? .83:.61)*(.5+.5*Math.sin(q+.52))*flutter;
    const shinAngle=kneeAngle-bend*(1-.79*(options.streamline??0));
    const knee=add(hip,shift(0,48.18,-kneeAngle));
    const ankle=add(knee,shift(0,46.73,-shinAngle));
    return {hip,knee,ankle,toes:(resting ? .48:1.18)-shinAngle+.17*Math.sin(q-1.29)*flutter};
  }
  const fore=arm(true),rear=arm(false);
  const mouth=add(skull,shift(13.72-3.14*roll,7.98,skullAngle));
  const points:SwimPose={
    hand:world(fore.palm,fore.angle),farHand:world(rear.palm,rear.angle),
    head:world(skull,skullAngle),mouth:world(mouth,skullAngle),
  };
  return {t,z,facing,roll,lean,body,angle,pitch,pulse,wave,p,power,resting,fore,rear,
    skull,skullAngle,nearLeg:leg(true),farLeg:leg(false),points};
}
type Rig=ReturnType<typeof pose>;

/** Query the pose without allocating a drawing surface. This is also the
 * exact pose returned by swimmer, including reflections and target limits. */
export function swimPose(t:number,x:number,y:number,height:number,options:SwimmerOptions={}):SwimPose {
  return pose(t,x,y,height,options).points;
}

function limb(b:Kit,a:Vector,c:Vector,h:number,draw:()=>void) {
  const ctx=b.ctx;ctx.save();ctx.translate(a.x,a.y);
  ctx.rotate(direction(a,c)-Math.PI/2);
  ctx.scale(1,length(sub(c,a))/h);draw();ctx.restore();
}

function kick(b:Kit,k:Leg,near:boolean) {
  const {ctx,line,fill}=b;
  const pants=near?'#27344e':'#111e32',shade=near?'#101f34':'#09182a';
  const light=near?'#485671':'#223350';
  limb(b,k.hip,k.knee,48,()=>{
    fill('M-9-6Q-1-12 9-6L11 8 9 16 9 27 7 42 9 46 7 51Q3 56-6 53L-10 49-7 39-10 22-11 11Z',pants,ink,1.28);
    fill('M-9-4L4 0 2 6-4 9 4 10-3 14-6 16-5 29-7 41-8 24-10 16-9 4Z',shade);
    fill('M10 6L8 34 5 43 4 31 6 20 4 19Z',light);
    fill('M-7 37L-5 40 6 45 0 46-9 43-5 46-7 50-9 47Z',shade);
    line('M-8 12L-8 18-6 36M-7 39L2 43',near?'#697591':'#344661',.71);
    if(near)line('M-10 9L-10 17-8 26M-8 39L-9 44','#80abc4',1.08);
    line('M5 46L7 47 6 50','#718099',.94);
  });
  limb(b,k.knee,k.ankle,47,()=>{
    fill('M-6 34H6L4 48-5 49Z',near?'#dbdfd7':'#809ba9',outline,.96);
    fill('M-6 37L6 35 4 41-2 42-2 46-5 48Z',near?'#94afbf':'#5d7b8f');
    line('M-4 43L3 42M0 45L3 44','#718ca7',.74);
    fill('M-7-2Q0-6 7-2L9 5 6 10Q8 15 6 24L5 33 7 38 4 41-7 41-8 36-7 33-9 15-8 8Z',pants,ink,1.24);
    fill('M-7 1L4 1-4 4 2 6-6 8-4 16-6 25-4 36-7 38-7 33-9 17-7 12Z',shade);
    fill('M3 8L6 11 5 21 3 31 2 22 3 12M-3 36L6 30 4 34 6 37-5 40Z',light);
    line('M-8 5L-7 9M-8 13L-8 20-6 31M-4 39L5 37',near?'#6f9db6':'#37536e',.94);
    line('M-6 35L2 32-1 35M-6 12L-2 13',ink,.77);
  });
  ctx.save();ctx.translate(k.ankle.x,k.ankle.y);ctx.rotate(k.toes);
  fill('M-7-2L-5-4Q-2-2 2-4L5-5 8-1 16 1Q20 2 20 6Q19 9 13 9H-6L-8 7Z',
    near?'#694538':'#392937',ink,1.14);
  fill('M-7 2L-4-2 0 0 4-3 8 1 5 2 3 5-4 4-6 7Z','#332536');
  fill('M8 3L10 1 17 2 19 5 14 4 13 6 8 6Z',near?'#af7150':'#6e4241');
  fill('M-8 5H5L13 7 20 5 19 8 12 10-7 9Z',shade,ink,.92);
  line('M-7 6L5 6 12 7 18 6M3-3L1 0M6-2L4 1M8 0L6 2',near?'#e3b67b':'#98856f',.84);
  line('M-7-1L-5-3 0-2M12 1L17 2 19 4',near?rim:'#6b8391',.77);
  ctx.restore();
}

function tail(b:Kit,r:Rig,near:boolean) {
  const {fill,line}=b;
  const t=r.t+Number(near)*.34;
  const a=Math.sin(t*3.46+.9),s=Math.sin(t*2.31+.27);
  const still=r.resting?1:.21;
  const flow=(1-still)*(.67+.27*r.power+.16*r.lean);
  const buoyancy=Math.cos(r.angle);
  const drift=-Math.sin(r.angle);
  const x=(near?-19.7:.86)+drift*14+(near?-7:2.1)*a;
  const y=8+flow*(near?33:23)-16*buoyancy+6.16*s+4.31*r.pulse;
  const c=new Path2D();
  c.moveTo(-8,-45);
  c.bezierCurveTo(-17,-44,-22,-29,-23,-15);
  c.bezierCurveTo(-26,-8,x-14,y-17,x-9,y-5);
  c.quadraticCurveTo(x-4,y+6,x+8,y+9);
  c.bezierCurveTo(x+14,y-6,x+21,y+9,x+31,y-6);
  c.quadraticCurveTo(-12,1,-9,-23);
  fill(c,near?'#d8d6c5':'#648791',outline,1.37);
  const shade=new Path2D();
  shade.moveTo(-12,-29);
  shade.bezierCurveTo(-15,-6,x-3,y-22,x+8,y+9);
  shade.quadraticCurveTo(x+12,y-4,x+28,y-3);
  shade.quadraticCurveTo(-11,8,-12,-29);
  fill(shade,near?'#869ba0':'#3d626e');
  const crease=new Path2D();
  crease.moveTo(-18,-31);crease.bezierCurveTo(-27,-9,x-7,y-9,x+4,y+4);
  line(crease,near?'#688999':'#335768',1.25);
  line([x-6,y,x+1,y+6,x+7,y+8],near?'#fff2c5':'#7bb8b6',1.24);
  if(near)line([-20,-24,-22,-15,x-8,y-11,x-8,y-4],rim,1.44);
}

function coat(b:Kit,r:Rig) {
  const {ctx,fill,line,oval}=b;
  const width=1+.17*r.roll;
  ctx.save();ctx.scale(width,1);
  // Belt, wet brick-red knit and two open shirt plackets.
  fill('M-14-7L13-7 15 4 6 10-12 6Z','#17253b',ink,1.27);
  fill('M-14-7L13-10 15-6-13 0Z','#694133',ink,1.11);
  fill('M-5-7L5-8 6-3-5-2Z','#ffc265',ink,.79);
  fill('M-10-53L-7-59 9-56 15-52Q20-40 14-27L14-16 17-11 13-6-11-3-16-21-17-42Z',
    '#852f2c',outline,1.27);
  fill('M11-51L16-45 16-37 10-28 11-20 14-16 5-19 12-14 10-11 1-14-7-11-11-31Z','#531d2c');
  fill('M0-43L9-46 10-40 6-42 2-31-2-35Z','#bd4838');
  line('M3-24L12-30M-4-15L10-9M1-11L8-10','#c85b44',.93);
  // Far lapel is darker against the water.
  fill('M8-58L16-55Q21-48 17-33L15-26 21-10 24-5 19 0 13-2 15-9 11-21 12-42Z',
    '#8eabb0',outline,1.3);
  fill('M9-58L15-55 18-49 14-43 11-27 9-38Z','#dcdcc5');
  line('M16-49L13-40M16-19L20-12 22-6',sun,.93);
  // Loose cloth near the back and the turned collar.
  fill('M-20-32Q-22-49-13-54L-6-59 5-50 2-41 4-21 1-15 3-8-9 7-21 5-20-6-22-16Z',
    '#c8d4c7',outline,1.31);
  fill('M-14-51L-4-45-7-39-15-40-11-33-6-27-3-33 0-23-7-17-14-9-11-5-16-4-17-15-20-24Z','#82989f');
  fill('M-12-45L-6-51-2-45-1-27-5-35-10-25-8-37Z','#eef2d7');
  line('M-13-31L-7-26-4-31M-19-6L-12-16-17-13M-6-8L-9-3','#546c7c',1.04);
  line('M-16-48L-8-54M-21-29L-20-20M1-36L1-23',rim,1.27);
  for(let j=0;j<3;j++)oval(-1,-34+8*j,.86,.85,'#fff5c4','#466677',.46);
  ctx.restore();
}

function satchel(b:Kit,r:Rig) {
  const {ctx,line,fill,rounded,oval,wash}=b;
  const swing=Math.sin(r.t*2.41+1.29)+.64*r.wave;
  const x=-15-5.8*Math.sin(r.angle)+1.91*swing;
  const y=4+.87*swing+2.83*Math.cos(r.p);
  fill([9,-53,12,-51,x+5,y+2,x-3,y-3],'#80441f',outline,1.33);
  line([10,-51,x+3,y-2],'#e5a23d',1.95);
  line([2,-40,6,-37,-1,-29,-4,-32,2,-40],'#ffdf8b',1.24);
  ctx.save();ctx.translate(x,y);
  ctx.rotate(.12+.29*Math.sin(r.angle)+.18*swing);
  line('M-11-5L-8-11 10-10 11-5',outline,3.51);
  line('M-11-6L-8-11 10-10 11-6','#ac6331',1.69);
  rounded(-18,-7,36,29,4,wash(-16,1,13,19,'#f6bf4d','#d89227','#a85c27'),outline,1.49);
  fill('M-17-5L-9-2-11 13-9 20-15 21-17 16Z','#874922',outline,.78);
  fill('M-13-7Q-7-8 13-7L17-4 17 5Q15 9 11 9H-6L-11 7Z',
    wash(-8,-7,9,10,'#ffd052','#df9826','#d3831b'),'#6b361d',1.21);
  fill('M-16 16L-10 13-8 7-4 9 13 9 16 8 15 16 8 14 5 11 0 13-9 11-12 20Z','#ac6629');
  line('M-13-6L11-6 15-4M-9 5L-7 7 10 7M-8 13L-7 18 4 18',
    '#ffe594',1.12);
  for(const a of [-5,10]) {
    rounded(a-2,4,4,13,.95,'#a45024','#442335',.76);
    rounded(a-3,7,6,4,.75,'#b8893a','#553023',.72);
    line([a-2,8,a+2,8],'#ffe6a2',.92);
    oval(a,14,.79,.83,'#ffde84');
  }
  line('M-17-3L-17 11M-15-5L-10-7M-8-8H6',rim,.96);
  ctx.restore();
}

function neck(b:Kit,r:Rig) {
  const {ctx,fill,line}=b;
  const a=shift(-6.68,8.07,r.skullAngle),c=shift(6.1,11,r.skullAngle);
  const u=add(r.skull,a),v=add(r.skull,c);
  line([u.x,u.y,v.x,v.y],outline,1.28);
  const d=shift(-8.2,-53,r.pitch),e=shift(7.5,-49,r.pitch);
  fill([u.x,u.y,v.x,v.y,e.x,e.y,e.x-5,e.y+2,d.x,d.y],'#d08b5d',outline,1.1);
  fill([u.x,u.y,v.x,v.y,e.x-2,e.y-5,d.x+1,d.y],'#834655');
  ctx.save();ctx.rotate(r.pitch);
  fill('M-7-62L-3-58 3-48 4-39-4-45-12-48-18-45-14-54Z','#f1ebc7',outline,1.13);
  fill('M-7-61L-10-52 0-46-5-46-12-48-16-46-13-54Z','#9baeb2');
  line('M-15-52L-7-61-3-55M-6-45L3-41','#fff9d3',1.04);
  ctx.restore();
}

function face(b:Kit,r:Rig) {
  const {ctx,fill,line,oval}=b;
  const t=r.t,a=r.roll;
  ctx.save();ctx.translate(r.skull.x,r.skull.y);ctx.rotate(r.skullAngle);
  // Turn the jaw and nose independently. The far eye appears only in
  // three-quarter poses, and the brow stays furrowed through a blink.
  const skin='#e5a16f',shadow='#ac5b48';
  const cheek=13.55+1.08*a,nose=17-6.28*a;
  const chin=11-5.7*a;
  const jaw=new Path2D();
  jaw.moveTo(-8.56,13.47);
  jaw.quadraticCurveTo(-11.34,5.62,-13.96,-4.7);
  jaw.bezierCurveTo(-13.9,-16.14,5.12,-18.73,12.08,-9.83);
  jaw.quadraticCurveTo(cheek,-7.1,cheek-.44,-.8);
  if(a<.53) {
    jaw.lineTo(nose,4.34);jaw.lineTo(cheek,5.2);
  } else jaw.lineTo(cheek,5.4);
  jaw.lineTo(cheek-.41,7.19);jaw.lineTo(cheek-1.4,8.35);
  jaw.lineTo(cheek-.46,9.2);jaw.lineTo(cheek-1.6,12.31);
  jaw.quadraticCurveTo(chin+.65,14.83,chin-1.82,14.09);
  jaw.lineTo(-4.16,10.2);jaw.lineTo(-6.1,14.2);
  fill(jaw,skin,outline,1.21);
  fill([-11,-4,7,-12,11,-7,3,-5,6,-4,1,-2,-3,.8,-3,5,-.24,10,chin-1,14,-3,11,-7,14,-9,9],
    shadow);
  fill([3,-5,12,-7,cheek-.9,1,cheek-.86,6,chin,10.42,3,7,6,3.06], '#ffbd7b');
  fill([1.61,4.16,8,2.93,9.46,4.15,6.39,5.43,2.41,5.29],'#e99662');
  for(let j=0;j<4;j++)line([2.8+j,4.4,3.2+j,3.12],shadow,.46);
  const blink=unit((Math.cos(1.91*t+.57)-.991)/.009);
  function eye(x:number,scale:number) {
    ctx.save();ctx.translate(x,.12);ctx.scale(scale,1);
    if(blink<.92){
      ctx.save();ctx.scale(1,1-blink);
      fill('M-3-1Q-1.35-2.4 2.59-1.67L3.04 .17Q2.06 2.2-.38 1.81Q-2.07 1.34-3-1Z','#fff4d6');
      oval(1.25,-.02,1.55,1.87,'#493439',ink,.63);
      oval(1.64,-.19,.86,1.32,ink);
      oval(1.12,-.93,.55,.56,'#fffcd9');
      ctx.restore();
    }
    line([-3.17,-.36,-1.97,-1.55+blink*1.82,.4,-1.83+blink*1.98,3.45,-1.19+blink*1.46],ink,1.12);
    fill('M-5-4.1Q-3-5.85 1.82-3.81L3.8-3.27 3.67-2.36-2.77-3.52Z',ink);
    line([-.67,2.04,1.59,1.94],shadow,.52);
    ctx.restore();
  }
  eye(8.11-5.72*a,1.04+.11*a);
  if(a>.43)eye(12.17-.25*a,.65*unit((a-.43)*3.2));
  if(a>.21)line([nose-1.53,-1,nose,4.08,nose-1.81,4.76],shadow,.96);
  line([nose-1.58,4.64,nose-2.56,4.81],outline,.59);
  const lip=13.72-3.14*a;
  line([lip-4.07,7.86,lip-1.46,7.53,lip,7.98],outline,.98);
  line([lip-2.32,9.43,lip-.47,9.84],'#ffcc92',.91);
  line([cheek-.87,-5.11,cheek-.45,-.76,nose-.46,3.97],'#ffde9c',.81);
  line([chin-1.86,13.49,chin+.56,13.14,cheek-1.5,10.83],'#ffc884',.69);
  hair(b,r);
  fill('M-6 4C-8-1-13-.7-12 4.2Q-9.9 9.8-6.9 7.25L-5.2 5.45Z','#d78a5b',outline,1.02);
  line('M-10 4Q-9 .7-7.3 4.09L-8.17 5.44M-9 6.68L-7.66 6.48','#8a4545',.87);
  line('M-11.56 2.36L-11 4.57','#ffce95',.87);
  ctx.restore();
}

function hair(b:Kit,r:Rig) {
  const {fill,line}=b;
  const t=r.t;
  const blue='#183049';
  const tilt=r.body+r.skullAngle;
  const upX=-Math.sin(tilt),upY=-Math.cos(tilt);
  const motion=.62*r.power+(r.resting ? .46:.52);
  for(let i=0;i<8;i++){
    const k=i*.38-1.17;
    const a=Math.sin(t*3.84+i*1.36),e=Math.sin(t*2.31+i*1.95);
    const sx=-8-6*Math.cos(k),sy=-5+10*Math.sin(k);
    const tx=sx+6.8*upX-(3.8+3.88*motion)*Math.cos(k)+1.42*a;
    const ty=sy+6.51*upY+4*Math.sin(k)+2.82*e;
    const p=new Path2D();
    p.moveTo(sx+6,sy+3);
    p.bezierCurveTo(sx-4,sy+5,tx+1.67,ty+3.81*a,tx,ty);
    p.quadraticCurveTo(tx+4+1.16*e,ty+2.33*a,sx+4,sy-5);
    fill(p,i%3===1?blue:ink,ink,.77);
    if(i%2===0)line([tx+.34,ty+.41,tx+2.33,ty+.72*a,tx+4.43,ty+2.08*a],'#638fac',.77);
  }
  fill('M-10 10L-16 7-15 5-20 .5-15 1-19-5-14-4-17-10-13-10-13-14-9-12-8-16-4-16-2-20 3-17 8-17 7-14Q13-16 15-10L18-9 15-8 16-4 12-6 10-3 10-8 7-4 6-7 3-5 4-9-1-5-2 .5-5-2-6 2-11 1-12 4Z',
    ink,'#08111e',1.05);
  fill('M-15-6L-9-8-12-10-5-10-7-14-2-12-2-16 2-14 8-15 7-12 12-13 15-10 8-11 4-9 1-10-5-6-4-8-10-5-9-7Z',blue);
  const a=2.38*Math.sin(3.76*t)+1.06*Math.sin(2.17*t+.8);
  const fore=new Path2D();
  fore.moveTo(-5,-13);fore.quadraticCurveTo(-1,-23,10+a,-20+a*.33);
  fore.quadraticCurveTo(4,-19,4,-15);fill(fore,ink);
  line('M-16-7L-11-8-10-11-5-10-5-13-2-12M4-14L8-15 7-13 12-13',
    '#3b6480',.83);
  line('M-13 4L-14 2M-14-12L-12-13M-3-17L-2-18 1-17M9-14L12-13',rim,.74);
}

function arm(b:Kit,k:Arm,near:boolean) {
  const {fill,line,oval,rounded}=b;
  const skin=near?'#e5a271':'#a06b5e';
  const shade=near?'#ad5849':'#6d4552';
  limb(b,k.shoulder,k.elbow,30,()=>{
    fill('M-4-2L5-1Q7 8 5 16L4 26 5 30Q3 35-3 34L-5 32-5 29-6 14Z',skin,outline,1.27);
    fill('M-5 18L3 19-1 23-3 28-1 32-4 30Z',shade);
    line('M4 18L3 24 4 29',near?sun:'#d19271',1.23);
    // Sleeve folded back by the water. The brass cuff on the satchel
    // remains visible behind the near arm at the extension of a stroke.
    fill('M-9 1Q-9-8 1-8Q10-6 9 3L8 9 11 14 10 21 3 19-4 22-12 20-9 10Z',
      near?'#e9e8cf':'#8499a2',outline,1.26);
    fill('M-8-2L-6 8-1 5-6 14 1 11-2 16 8 17 9 20 3 18-5 21-10 20-8 10Z',
      near?'#82999f':'#3f5d6b');
    fill('M2-6L7 0 5 7 9 13 6 12 3 6Z',near?'#fff5ce':'#afbcaf');
    line('M-10 17L-5 19 4 16 10 18M-4 2L-7 5','#506374',.94);
    line('M-8 0Q-6-7 1-7M-9 11L-11 18',near?rim:'#89acc0',1.25);
  });
  limb(b,k.elbow,k.wrist,26,()=>{
    fill('M-4-1Q0-6 4-2L5 4 3 15 3 26-3 27-4 16-5 8Z',skin,outline,1.12);
    fill('M-4 0L-2 4-1 12-2 21 3 18 2 25-3 26-5 9Z',shade);
    line('M3 0L4 5 2 13M0 15L1 19',near?sun:'#d19771',1.14);
    if(near) {
      fill('M-3 19L3 18 4 22-3 23Z','#422a31',outline,.77);
      rounded(-3.82,17.25,6.65,6.58,2,'#91633c',outline,.73);
      oval(-.51,20.43,3.14,3.1,'#f9db98',outline,.81);
      line('M-.5 18.1V20.5L1.07 21.84',ink,.67);
      line('M-3 19L-1 17.72 .3 17.74','#fff5bf',.83);
    }
  });
}

function hand(b:Kit,k:Arm,near:boolean) {
  const {ctx,line,fill}=b;
  const pigment=near?'#efa875':'#bd7661';
  const g=k.grip;
  ctx.save();ctx.translate(k.palm.x,k.palm.y);ctx.rotate(k.angle-Math.PI/2);
  fill('M-3-5L2.8-5 4-2 3.7 2 1.85 4-3 3-4.12 .8Z',pigment,outline,.89);
  const span=1-.77*g;
  for(let j=0;j<4;j++){
    const x=2.61-j*1.68;
    const d=(1.79-j)*.77*span;
    const y=1.16;
    const r=(j===1?5.64:j===3?3.62:4.98);
    const v=y+r*(1-.64*g)-Math.abs(j-1)*.32;
    const curl=2.63*g;
    const points=[x,y,x+d*.48,y+r*.36,x+d,v,x+d+curl*.44,v-.79*g];
    line(points,outline,2.46-.11*j);
    line(points,pigment,1.67-.1*j);
    line([x+d*.48,y+r*.36,x+d,v],near?sun:'#cd8566',.63);
  }
  line([2.51,-3,4.72,-1,5.69-2.33*g,2.86-.88*g],outline,3.1);
  line([2.51,-3,4.72,-1,5.69-2.33*g,2.86-.88*g],pigment,1.99);
  line([-.98,-1,.8,-1.67,1.94,-.96],near?'#c17451':'#834252',.63);
  ctx.restore();
}

/** Hip anchor with standing stature as the unit of scale. All deformation is
 * skeletal or redrawn cubic cloth. No frame history and no off-screen state. */
export function swimmer(ctx:Brush,t:number,x:number,y:number,height:number,options:SwimmerOptions={}):SwimPose {
  const r=pose(t,x,y,height,options);
  const drawLocal=(draw:(b:Kit)=>void)=>{
    ctx.save();ctx.translate(x,y);ctx.scale(r.facing*r.z,r.z);ctx.rotate(r.body);
    draw(kit(ctx));ctx.restore();
  };
  if(options.farHeld) {
    drawLocal(b=>arm(b,r.rear,false));
    ctx.save();options.farHeld(ctx,r.points.farHand);ctx.restore();
  }
  drawLocal(b=>{
    if(!options.farHeld)arm(b,r.rear,false);
    hand(b,r.rear,false);
    kick(b,r.farLeg,false);
    ctx.save();ctx.rotate(r.pitch);tail(b,r,false);ctx.restore();
    kick(b,r.nearLeg,true);
    ctx.save();ctx.rotate(r.pitch);coat(b,r);tail(b,r,true);ctx.restore();
    neck(b,r);
    ctx.save();ctx.rotate(r.pitch);satchel(b,r);ctx.restore();
    // In a held, foreshortened reach the jaw sits ahead of the upper
    // sleeve. During a stroke the recovering arm passes over the face.
    if(r.lean>.71){arm(b,r.fore,true);face(b,r);}
    else{face(b,r);arm(b,r.fore,true);}
  });
  if(options.held){
    ctx.save();options.held(ctx,r.points.hand);ctx.restore();
  }
  drawLocal(b=>hand(b,r.fore,true));
  return r.points;
}
