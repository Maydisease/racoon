import type {ReelFrame} from '../../../scenery/reel';
import {ease,reach} from '../../../scenery/direction';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {Corvid,raven,rook} from '../descent/raven';
import {cord} from '../descent/stone';
import {ink,Pen,mix,V,lerp,offset} from '../hearth/brush';
import {drawBody,locate,Person} from '../hearth/figure';
import {lantern} from '../hearth/lamp';
import {dropLight,vapour} from './shaft';

export const arrest=13.33,grasp=25.84,release=33.61;
const rest:V=[-84,-407];

/** One unbroken length of hemp with an eye splice. The three constrictor
 * knots travel with it. The lower strands separate below the last knot. */
export function stay(p:Pen,t:number,x:number,y:number,angle:number,weight:number) {
  const drift=1-weight;
  p.begin(x,y,1,angle);
  const endX=drift*45*Math.sin(t*6.4);
  cord(p,[-2,-3506],[0,-66],23,'#d78655','#67352b');
  cord(p,[0,-73],[endX,139],23,'#de905a','#683428');
  for(const y of [-695,-334,-49,81]) {
    p.begin(y>0?endX*.74:0,y,1,-.13+drift*.11*Math.cos(t*6.31));
    for(let i=0;i<5;i++)
      p.oval(0,i*8-4,16.93,5.73,p.grad(-14,0,16,3,'#3c1c1f','#b46935','#ee9741','#503120','#2b1121'),ink,2.61,-.19);
    p.end();
  }
  p.begin(endX,127,1,-drift*.26+.13*Math.sin(t*5.5));
  for(let j=0;j<12;j++) {
    const strand=new Path2D();
    const u=(j-5.5)*.17;
    strand.moveTo(10*u,0);
    strand.bezierCurveTo(23*u,41,71*u+21*Math.sin(3.6*t+j),54,42*u+24*Math.cos(4.2*t+j),97+j*4.3);
    p.line(strand,ink,5.36);p.line(strand,j%2?'#875133':'#c8824a',2.83);
  }
  p.end();
  p.end();
}

/** In the wide shot the child is small enough that a whole pier can pass
 * between lens and cloak. In the next shot the camera falls with her. */
export function falling(p:Pen,f:ReelFrame) {
  const c=p.ctx,t=f.time;
  const close=t>=4.49;
  const dive=close?travel(t,4.49,8.44):travel(t,0,4.49);
  const left=sight(f,close?389-96*dive:301+168*dive,'left',180);
  dropLight(p,f,close?.78:.05,.21-.58*dive,.16+.69*dive,Math.sin(t*.62));
  const piece=reach(t,2.17,3.06,3.5,4.54);
  const at=close?left+47:mix(f.panel?left:650,518,dive);
  const scale=close?.96+.34*dive:.207+.21*dive;
  const roll=close?mix(-1.21,-.61,dive)+.067*Math.cos(t*4.37):mix(-2.91,-1.21,dive);
  const y=close?458-17*dive:163+436*dive;
  if(!close) {
    const x=1091+184*Math.cos(t*.91);
    p.begin(x,558+324*dive,.31-.11*dive,t*3.36);
    lantern(p,f.seconds,0);p.end();
    for(let j=0;j<6;j++)rook(p,1259-231*t+82*j,211+j*49+83*Math.sin(t*1.2+j),25-j*2,t*9.66+j,.43);
  }
  p.begin(at,y,scale,roll);
  c.translate(0,218);
  const reachUp=reach(t,1.43,4.18,5.54,7.38);
  const a:Person={role:'child',t:f.seconds,x:0,y:0,height:440,carry:'none',glow:0,
    wind:1.39+piece,pace:.67,step:t*1.55,blink:Math.max(blink(t,2.63,4.74,5.23,7.71),
      reach(t,.6,1.33,3.27,4.68)),mouth:.7+.29*Math.cos(t*3.54),surprise:.9,worry:1,
    tear:ease(5.06,7.72,t),bend:.04+.11*Math.cos(t*1.54),warmth:.072,
    look:-.52+.88*reachUp-.46*ease(6.13,7.77,t),gaze:.81,
    far:{at:[99+31*Math.sin(t*3.29),-221-97*reachUp],kind:'open',angle:.59-1.17*reachUp},
    near:{at:[-123+178*reachUp,-219-188*reachUp+17*Math.sin(t*4.74)],kind:'open',
      angle:-3.6+2.41*reachUp,bend:-.91}};
  drawBody(p,locate(a));
  p.end();
  if(close) {
    const [x,y]=track(t,[[4.47,1854,-347],[5.39,1426,157],[6.49,1061,294],[7.14,926,597],[8.43,1032,1422]]);
    raven(p,{x,y,t:f.seconds,face:-1,lift:1,phase:t*11.83,beat:.68,call:reach(t,5.63,5.86,6.38,6.46),
      look:-.41+.68*reach(t,5.31,5.91,6.45,6.79),tag:1,scale:1.81+.47*dive,angle:.22-1.03*dive});
    for(let i=0;i<4;i++) {
      const v=(t-5.48)*1.08-i*.49;
      if(v<-.28||v>1.38)continue;
      raven(p,{x:1694-v*801+73*i,y:-132+v*1121,t:f.seconds+i*.17,face:-1,angle:-.57,
        lift:1,phase:9.17*t+i*3,beat:.78,scale:.46+.14*i});
    }
  }
  const o=ease(3.83,4.62,t);
  if(!close&&o>0){
    p.begin(652,1886-2857*o,1.34,-1.32);
    f.blit(7,-406,-1184,801,2432);
    p.end();
  }
}

/** The grip closes over an actual point of the stay. The long pendulum
 * carries the shoulder, while the hem and ankles lag the change of direction. */
export function swing(t:number) {
  const q=Math.max(0,t-arrest);
  const force=ease(arrest,arrest+.52,t);
  const angular=.64*Math.sin(.791*q-.68)*Math.exp(-.021*q);
  return -.424*(1-force)+angular*force+.037*Math.sin(q*8.21)*Math.exp(-.58*q);
}
export function jerk(t:number) {
  const q=Math.max(0,t-arrest);
  return Math.sin(6.1*q)*Math.exp(-1.88*q);
}
export function hung(t:number):V {
  const a=swing(t);
  return offset([832,-893],0,1171+117*jerk(t),a);
}
export const scale=.641;
export function lunge(t:number) {
  return reach(t,23.04,25.81,26.24,28.4);
}
export function roll(t:number) {
  return .13*Math.sin((t-arrest)*2.43)+.16*jerk(t)-.44*(1-ease(arrest-.39,arrest+.61,t));
}
export function reaching(t:number):V {
  const stretch=lunge(t);
  return [129+28*stretch,-241-54*stretch+11*Math.sin(t*3.27)];
}
export function ring(t:number):V {
  return offset(hung(t),(reaching(t)[0]-rest[0])*scale,(reaching(t)[1]-rest[1])*scale,swing(t)+roll(t));
}

export function slung(t:number):Person {
  const j=jerk(t),land=ease(29.1,31.79,t),give=lunge(t);
  const near=lerp([51+33*Math.sin(2.79*t),-163-57*Math.sin(t*3.54)],reaching(t),ease(22.41,23.8,t));
  const go=ease(25.63,25.87,t),breath=ease(14.45,16.06,t);
  const a:Person={role:'child',x:0,y:0,height:440,t:270+t,carry:'none',warmth:.084,
    wind:1.18-.91*breath+.46*give,pace:.63+.28*land,step:t*.97+Math.cos(t*.94)*.21,
    look:.96-.92*ease(15.28,16.59,t)-.67*give-.91*land,blink:Math.max(
      blink(t,10.93,11.41,12.71,15.47,17.2,23.06,24.6,26.07,28.13,30.74),reach(t,13.26,13.46,13.76,14.19)),
    mouth:.44+.43*j-.31*breath+.38*give,tear:reach(t,14.6,16.71,24.47,25.81),
    tearFlow:ease(15.41,17.47,t),
    worry:.94-.48*go+.21*land,smile:.16*go,glow:0,
    bend:.077+.23*j+.13*land,far:{at:rest,angle:-1.86,bend:-.62,kind:t<arrest-.02?'open':'grasp'},
    near:{at:near,angle:.91*(1-give)-.47*give,kind:go>.54?'grasp':'open'}};
  return a;
}

export function suspension(p:Pen,t:number,loose:V=[0,0]) {
  const hold=hung(t),a=swing(t);
  stay(p,t,...hold,a,ease(arrest-.04,arrest+.23,t));
  p.begin(hold[0]+loose[0],hold[1]+loose[1],scale,a+roll(t));
  p.ctx.translate(-rest[0],-rest[1]);
  drawBody(p,locate(slung(t)));
  p.end();
}

export function catchRope(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx,w=travel(t,8.39,13.4,.16),v=travel(t,13.33,17.4);
  const right=sight(f,1220-68*w,'right',154);
  const left=sight(f,337+44*v,'left',161);
  dropLight(p,f,.38+.43*w,.51-w*.63,w*.89-.117*v,Math.sin(t*.83)*.7);
  const [dx,dy]=track(t,[[8.39,-591,-881],[9.64,-471,-574],[10.92,-66,-371],[11.87,101,-244],[12.85,38,-83],[arrest,0,0]]);
  const hold=hung(t);
  const cut=t<11.57;
  const near=reach(t,11.44,12.84,13.38,15.12);
  let x:number,y:number,z:number;
  if(cut) {
    x=right-31;y=447+101*w;z=.61+.26*w;
  } else if(t<15.37) {
    x=left+(1-w)*136-(f.panel?156:0);y=419+101*jerk(t);z=1.69+1.05*near;
  } else {
    x=right+31-(f.panel?21:160)*v;y=313+124*v;z=1.47-.69*v;
  }
  c.save();
  aim(c,hold[0]+dx*.49,hold[1]+dy*.69,x,y,z,.041*Math.sin(t*2.7)+.14*jerk(t));
  suspension(p,t,[dx,dy]);
  c.restore();
  const birds=reach(t,10.06,11.27,14.56,17.38);
  if(birds>0) {
    for(let i=0;i<11;i++) {
      const u=(t-10.02)*.284-i*.081;
      if(u<-.18||u>1.24)continue;
      const x=1817-2083*u,y=711+166*Math.cos(4*u+i)-i*37;
      rook(p,x,y,41-i*1.9,t*10.93+i*2.04,.23*Math.cos(i+t),.76*birds);
    }
  }
  vapour(p,f,511+171*v,1079-207*v,2189,743,.64*v);
}

/** The little loop below the lid is world-space. Folding legs are
 * replaced by a planted claw on the two sides of the metal handle. */
export function retrieve(p:Pen,f:ReelFrame) {
  const t=f.time,c=p.ctx,q=travel(t,17.34,22.48,.18);
  dropLight(p,f,.33+q*.27,.71-.83*q,.59+.35*q,-.35+.34*q);
  const snap=19.48;
  const [x,y]=track(t,[[17.34,1141,535],[18.14,1095,598],[19.48,1007,685],[20.26,927,756],[21.52,789,562],[22.44,610,482]]);
  const z=1.22+.64*reach(t,17.77,19.29,20.21,22.38);
  const k=ease(18.93,snap,t);
  const angle=mix((t-snap)*2.76,-.31*Math.sin((t-snap)*4.61)*Math.exp(-Math.abs(t-snap)*.88),k);
  const at:V=f.panel?[sight(f,x+174*q,'right',161),y]:[x,y];
  const claw=offset(at,0,-88*z,angle);
  const [dx,dy]=track(t,[[17.34,-972,-613],[18.29,-459,-374],[18.98,-116,-184],[snap,0,0]]);
  const hover=.86+.13*Math.sin(13*t);
  const carrier:Corvid={x:claw[0]+dx+12*z,y:claw[1]+dy+13*z,face:1,t:f.seconds,phase:12.87*t,
    scale:z*1.02,beat:hover,angle:.35*(1-k)+.11*Math.sin(t*4.24),tag:1,look:-.46+.52*k,
    lift:1,call:.86*reach(t,17.94,18.31,18.47,18.72)};
  c.save();
  for(let j=0;j<31;j++){
    const v=(t-17.44)*.52-j*.078;
    if(v<-.14||v>1.17)continue;
    rook(p,300+46*j+87*Math.cos(j),1293-v*1598,
      16.23+32*Math.sin(j*2.92)**4,9.8*t+j,-.81+.21*Math.sin(t*1.62+j),.79);
  }
  p.begin(...at,z,angle);
  lantern(p,f.seconds,0);p.end();
  raven(p,carrier);
  talon(p,offset(claw,dx,dy),z,k);
  const aid=ease(19.73,21.04,t);
  if(aid>0) {
    // The second bird banks below the lantern, then takes the lead.
    const pass=travel(t,19.71,22.45,.134);
    const u=1843-1921*pass,v=508+391*Math.sin(pass*3.5);
    raven(p,{t,x:u,y:v,face:-1,scale:z*.69,lift:1,phase:t*11.14+1.71,beat:.97,
      angle:.79*Math.cos(pass*3.71),look:.58,call:reach(t,20.77,20.91,21.09,21.31)});
  }
  c.restore();
}

export function talon(p:Pen,at:V,s:number,press:number) {
  if(press<.001)return;
  p.begin(...at,s);
  p.ctx.globalAlpha*=press;
  for(const x of [-3,2,6]) {
    p.begin(x,-2,1,.21);
    p.stroke('M-3-10L-5-5Q-7 4 2 4Q7 3 4-3',ink,3.14);
    p.stroke('M-3-9L-5-4Q-5 2-1 2','#ebb463',1.18);
    p.end();
  }
  p.end();
}

