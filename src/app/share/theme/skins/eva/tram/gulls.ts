import {Brush,Kit,ease,fract,kit,mix,reach,tau} from './art';

type Heading=1|-1;
type Point=[number,number];
const ink='#2b2940',tip='#23263e';
const daylight={
  crown:'#fffee9',breast:'#fff7d9',shade:'#d6dbe2',mantle:'#abbcd3',far:'#d2d6db',
  wrist:'#d3dde3',light:'#a0b6cb',dark:'#8595b5',rim:'#fff6da'
};
const sunset={
  crown:'#fff8cf',breast:'#ffdeab',shade:'#bd8c98',mantle:'#ac8899',far:'#e2b7a4',
  wrist:'#e9baa0',light:'#ad8190',dark:'#875f7e',rim:'#ffeda2'
};
type Plumage=typeof daylight;

interface Flight {
  /** Seconds relative to the instant both feet leave the rail. */
  launch?:number;
  dusk?:boolean;
  glance?:number;
}

interface Stroke {
  beat:number;
  drive:number;
  bank:number;
  spread:number;
  clearance:number;
  distant:boolean;
  light:Plumage;
}

/** Angle at the wrist lags the upper arm. On the recovery stroke the
 * primaries trail back and the elbow folds, shortening the span. */
function wing(b:Kit,a:Stroke,side:Heading) {
  const {fill,line,mask,wash}=b;
  const {beat,drive,bank,spread,clearance,distant,light}=a;
  const near=side===-1;
  const fold=drive*ease(-.08,.86,-Math.sin(beat-.12));
  const wrist=-.24-.89*drive*Math.cos(beat)+side*bank;
  const hand=.095-.96*drive*Math.cos(beat-.72)+.34*fold+side*bank;
  const z1=(22-4*fold)*Math.cos(wrist),z2=(29-3*fold)*Math.cos(hand);
  const h1=22*Math.sin(wrist),h2=29*Math.sin(hand);
  const height=(v:number)=>v>0?v*clearance:v;
  const x1=.671*side*z1+3.71-5.47*fold;
  const x2=.671*side*z2;
  const sweep=near?11.54+3.27*fold:Math.min(8.17+2.81*fold,x2*.47);
  const y1=height(h1),y2=height(h1+h2)-y1;
  // The chord follows the local tangent. Retain the thickness of the
  // folded feathers where the two spans turn edge-on at different times.
  const roll=(y1+y2)/51;
  const breadth=Math.hypot(.398+.053*drive*Math.sin(beat-.25),1.063*roll);
  const base=Math.hypot(x1,y1)||1,end=Math.hypot(x2-sweep,y2)||1;
  const dx=x1/base,dy=y1/base,ex=(x2-sweep)/end,ey=y2/end;
  function p(span:number,v:number):Point {
    const arm=Math.min(1,span/.44),outer=Math.max(0,(span-.44)/.56);
    const shift=ease(.25,.68,span);
    const tx=mix(dx,ex,shift),ty=mix(dy,ey,shift);
    const caudal=(-.48*tx+.079*ty)*(1-.82*fold);
    const normal=side*breadth*(.96+.036*Math.cos(span*3.1))/Math.max(.51,Math.hypot(tx,ty));
    const x=4.12+x1*arm+x2*outer-sweep*outer*outer+v*(tx*caudal-ty*normal);
    const y=-2.91+y1*arm+y2*outer-1.05*Math.sin(arm*Math.PI)
      +1.24*outer*(1-outer)+v*(ty*caudal+tx*normal+.128*fold*Math.sin(span*Math.PI));
    return [mix(4.12-27.6*span-.76*v,x,spread),
      mix(-2.91+1.94*span+v*.426-1.2*Math.sin(span*Math.PI),y,spread)];
  }
  const front=new Path2D();
  front.moveTo(...p(0,0));
  front.bezierCurveTo(...p(.153,-1.4),...p(.26,-.64),...p(.353,-.46));
  front.quadraticCurveTo(...p(.44,-.69),...p(.543,-.31));
  front.bezierCurveTo(...p(.695,-.31),...p(.85,-.12),...p(1,0));
  const edge=new Path2D(front);
  edge.quadraticCurveTo(...p(1,.85),...p(.971,1.42));
  // The outer fingers are long, swept blades. The secondaries form
  // a rounder scalloped edge which disappears in distance.
  if(distant){
    edge.quadraticCurveTo(...p(.81,10.33),...p(.54,13.6));
    edge.quadraticCurveTo(...p(.27,15.34),...p(.06,11.65));
  }else{
    for(const [u,v] of [[.925,3.82],[.865,6.39],[.796,8.67],[.718,10.74],[.632,12.6],[.544,13.94]]){
      edge.quadraticCurveTo(...p(u+.004,v+.45),...p(u-.037,v-.14));
      edge.lineTo(...p(u-.06,v-1.03));
    }
    for(let i=0;i<5;i++){
      const u=.458-.084*i,v=14.3-i*.52;
      edge.quadraticCurveTo(...p(u-.022,v+.64),...p(u-.061,v-.14));
      edge.lineTo(...p(u-.064,v-.63));
    }
  }
  edge.quadraticCurveTo(...p(.01,10.9),...p(0,8.62));

  const bright=near?light.breast:light.far,cool=near?light.light:light.dark;
  const blue=near?'#637b9d':'#4b5f89';
  const mantle=near?light.wrist:light.mantle;
  const tone=distant?bright:wash(...p(.01,5),...p(.95,5),cool,bright,bright,mantle);
  fill(edge,tone);
  if(distant){
    line(edge,ink,1.32);
    fill([...p(.71,.38),...p(1,0),...p(.916,4.6),...p(.76,9.52)],tip);
    return;
  }
  mask(edge,()=>{
    const cover=new Path2D();
    cover.moveTo(...p(-.03,-3));
    cover.lineTo(...p(.72,-2.8));
    cover.quadraticCurveTo(...p(.64,3.71),...p(.57,5.8));
    for(let i=0;i<6;i++){
      const u=.57-.099*i,v=5.84+Math.sin(i*.66)*1.83;
      cover.quadraticCurveTo(...p(u-.057,v+1.62),...p(u-.112,v-.07));
    }
    fill(cover,wash(...p(.36,0),...p(.33,8),bright,mantle,cool));
    fill([...p(.575,1),...p(.768,-3),...p(1.07,-.4),...p(.86,12),...p(.61,13.54),
      ...p(.676,9.29),...p(.633,7.4),...p(.71,6.34)],tip);
    for(let j=0;j<7;j++){
      const u=.945-.071*j,v=2.9+j*(2.29-.083*j);
      const root=p(.442-.017*j,1.32+.76*j);
      fill([...root,...p(u-.059,v-1.86),...p(u,v)],j<4?'#4d5d7c':'#7783a782');
      line([...root,...p(u-.027,v-1.02)],j<4?'#a5b0c0':'#5f638366',.23);
    }
    for(let i=0;i<5;i++){
      const u=.45-.083*i,v=14.28-.52*i;
      const root=p(.26+.44*u,4.8+i*.39);
      fill([...root,...p(u-.059,v),...p(u-.071,v-.51)],'#51658673');
      line([...p(u-.056,v-.98),...p(u-.026,v-.28)],bright,.58);
    }
    fill([...p(.836,.81),...p(.921,.44),...p(.897,2.08),...p(.868,2.98)],bright);
    fill([...p(.758,4.28),...p(.827,4.35),...p(.805,5.89)],bright);
    line([...p(.028,3.62),...p(.22,4.1),...p(.266,4.92)],blue,.48);
    line(front,near?light.rim:bright,1.42);
  });
  line(edge,ink,.626);
}

function tail(b:Kit,{bank,spread,distant,light}:Stroke,turn:number) {
  const {ctx:c,fill,line}=b;
  c.save();c.translate(-8,.42);c.rotate(turn);
  const fan=.61+spread*(.27+.49*Math.abs(bank));
  c.scale(1,fan);
  fill('M2-2Q-7-1.5-13-4.1Q-14.32-3.4-13.87-1.92Q-15.17-1.63-14.4.39Q-15.52 1.1-14.23 2.32Q-14.66 3.67-13.24 4Q-7 4.21 2 2.4Z',light.breast,ink,distant?1.04:.56);
  if(!distant){
    fill('M-13-3.31L1-2 1 2-11 2.83-6 1.56-12 1Z',light.mantle);
    line('M-14.1.2L-7.4.66M-13.4-2.16L-6-.29M-13 2.73L-8 2.04','#46516c',.36);
  }
  c.restore();
}

function body(b:Kit,{distant,light}:Stroke,alert:number,look:number,blink:number) {
  const {ctx:c,fill,line,oval,wash}=b;
  c.save();c.scale(.25,.25);
  const edge=distant?5:2.32;
  const up=13*alert;
  const cs=Math.cos(look),sn=Math.sin(look);
  const head=(x:number,y:number):Point=>[53+x*cs-y*sn,-21-up+x*sn+y*cs];
  const shape=new Path2D();
  shape.moveTo(-61,-.7);
  shape.bezierCurveTo(-36,-4,-21,-21,8,-17);
  shape.bezierCurveTo(30,-13,...head(-23,-10),...head(-8,-12));
  shape.bezierCurveTo(...head(5,-15),...head(13,-9),...head(15,-3));
  shape.quadraticCurveTo(...head(19,9),...head(6,12));
  shape.bezierCurveTo(...head(-11,15),43,13,18,18);
  shape.bezierCurveTo(-4,24,-32,12,-46,9);
  shape.lineTo(-59,8);
  fill(shape,distant?light.breast:wash(31,-32,31,19,light.crown,light.breast,light.shade));
  line(shape,ink,edge);
  if(!distant){
    fill('M-58 5Q-21-19 6-13L23-9Q16-2 18 4L11 2 14 9 3 6 5 10-10 8-5 11-25 8Z',light.mantle);
    line('M-44 6Q-19 9 2 17M10 16L22 14','#657692',1.62);
    line('M13-15L19-15M3-13L11-13',light.rim,2.63);
  }
  c.translate(53,-21-up);c.rotate(look);
  fill('M10-3Q22-1 32-.2Q38 .54 39 6.34L36 4.91 30 5.7Q25 9 19 6L11 5Z',
    '#efa135',ink,distant?4:1.94);
  if(!distant){
    fill('M25 3L32 3 30 6 25 7Z','#d94f2c');
    line('M11 1.1Q26 2.51 32 1.44M17-.96L20-.51','#744033',1.06);
    line('M15-2L31 .15','#ffdf84',1.41);
    line('M-22 3Q-16 8-4 7M-12 10L-1 9','#8292b1',1.46);
    line('M-11-7L-4-9 1-9','#fffef1',2.2);
    c.translate(0,-2.17);c.scale(1,1-.93*blink);c.translate(0,2.17);
    oval(-1,-2.17,3.88,3.47,'#e38f32',ink,1.18);
    oval(-.63,-2.18,2.75,2.63,'#19162b');
    oval(.21,-3.43,.93,.94,'#ffffff');
  }
  c.restore();
}

/** Feet grip the projected rail until takeoff. The knees compress first.
 * The trailing webs fold up under the tail as the bird gains speed. */
function feet(b:Kit,age:number,y:number) {
  const {ctx:c,oval,line,fill}=b;
  const kick=ease(-.015,.26,age),tuck=ease(.12,.8,age);
  if(age<.025){
    c.save();c.rotate(-.17);c.globalAlpha*=1-ease(-.025,.025,age);
    oval(-2,y,9.86,1.53,'#4f263da1');c.restore();
  }
  for(const a of [-4.93,.3]){
    const x=a-9*kick-2*tuck;
    const v=mix(y-.17*a,4.5,tuck);
    const heel=[a,2,x-1.8+4*kick,v-4.34+3.67*tuck,x,v];
    line(heel,ink,1.39);line(heel,'#f0a549',.67);
    const u=x+4.32-7.53*kick,h=v-.74+3.42*kick-3.68*tuck;
    fill([x-.59,v-.26,x+.37,v+.66,u,h+1,u-.2,h-.37],'#e99036',ink,.46);
  }
}

function draw(b:Kit,x:number,y:number,z:number,t:number,seed:number,
              heading:Heading,pitch:number,distant:boolean,light:Plumage,flight?:Flight) {
  const c=b.ctx;
  const clock=fract(t/(4.57+.47*Math.sin(seed*2.47))+seed*.113);
  const age=flight?.launch,rail=age!==undefined;
  const drive=rail?1-.88*ease(1.71+.062*seed,2.57+.072*seed,age):reach(clock,.02,.14,.39,.59);
  const beat=rail?age*(8.24+.26*seed)+.58*Math.sin(age*2.39):tau*5*clock;
  const spread=rail?ease(-.295,.044,age):1;
  const clearance=rail?ease(.124,.362,age):1;
  const bank=(.41+.178*Math.cos(1.53*t+2.01*seed)+.057*Math.sin(2.07*t-seed))*(1-.19*drive);
  const a={beat,drive,bank,spread,clearance,distant,light};
  const jump=rail?reach(age,-.075,.22,.64,1.69):0;
  const crouch=rail?reach(age,-.41,-.2,-.13,.049):0;
  const offset=rail?13.1-3.4*crouch:0;
  const heave=1.43*drive*Math.cos(beat-.47)*clearance;
  const tilt=pitch-.047+.039*Math.sin(t*1.88+seed)-.294*jump+.034*drive*Math.sin(beat);
  c.save();c.translate(x,y);c.scale(heading*z,z);c.translate(0,-offset+heave);
  if(rail&&age<.8){
    c.save();c.globalAlpha*=1-ease(.52,.8,age);feet(b,age,offset-heave);c.restore();
  }
  c.rotate(tilt*(rail?ease(0,.32,age):1));
  if(spread>.001)wing(b,a,1);
  tail(b,a,.147*Math.cos(1.76*t+seed)-pitch*.33+.18*jump);
  const look=.062+.103*Math.cos(1.62*t+seed)-.55*tilt+(flight?.glance??0);
  const blink=rail?reach(age,-.79,-.74,-.708,-.64):0;
  body(b,a,rail?1-ease(-.48,.074,age):0,look,blink);
  wing(b,a,-1);
  c.restore();
}

export function gull(c:Brush,x:number,y:number,size:number,time:number,seed:number,
                     heading:Heading,pitch=0,flight?:Flight) {
  draw(kit(c),x,y,size,time,seed,heading,pitch,false,flight?.dusk?sunset:daylight,flight);
}

/** The anchor is the right edge of the composition in either direction.
 * A break in the flock between family groups keeps open sky around the lens. */
export function flock(c:Brush,t:number,x:number,y:number,size:number,count:number,heading:Heading,sky:'day'|'dusk'='day') {
  const b=kit(c);
  for(let j=0;j<count;j++){
    const seed=j*8.47+.57;
    const u=j*43+9*Math.sin(j*1.94)+8*(j%4);
    const rise=1.15*t+seed;
    const h=8*j+34*Math.cos(seed)+16*Math.sin(rise)+8*Math.sin(.51*t+j*.4);
    const z=.225+.085*Math.sin(seed*.89)+.045*Math.cos(seed*1.38);
    draw(b,x-size*(u+Math.sin(.73*t+seed)*11),y+size*h,
      size*z,t,seed,heading,.116*Math.cos(rise),true,sky==='dusk'?sunset:daylight);
  }
}
