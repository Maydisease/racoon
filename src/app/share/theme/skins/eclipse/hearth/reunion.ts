import {ease,reach} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom} from '../fire';
import {ruins} from './arch';
import {bread,steam} from './bread';
import {lerp,mix,Pen,V} from './brush';
import {approaching,witnesses} from './crowd';
import {Person} from './figure';
import {splint} from './insert';
import {actor,aim,blink,blocking,fingers,lens,warmFace} from './stage';

function silence(p:Pen,f:ReelFrame,t:number):void {
  const {left}=blocking(f);
  const settle=ease(.34,2.74,t);
  const lastBreath=reach(t,.76,1.28,1.72,2.61);
  const strain=reach(t,2.48,2.94,4.16,4.97);
  const turn=ease(4.67,5.86,t);
  const press=ease(.28,5.62,t);
  lens(p,771-123*press,498+86*press,1.05+.214*press);
  ruins(p,f,t,21*press);
  approaching(p,f,t,1252-126*press,56+102*press,.34+.66*press);
  const child:Person={role:'child',t,x:297+.72*left,y:911,height:596,
    crouch:.79+.21*settle,bend:.065+.058*lastBreath+.027*strain,
    glow:0,warmth:.035+.088*turn,wind:.78+.19*Math.cos(2.21*t),
    worry:.9,look:-.46-.21*settle+.4*turn,gaze:-.18+.82*turn,
    blink:Math.max(blink(t,.45,5.08),strain),mouth:.07+.31*lastBreath,
    raise:.072+.19*lastBreath,tear:.13+.21*strain};
  const {wick}=actor(p,child,true);
  steam(p,wick[0]-3,wick[1]-54,.64,t,.89*(1-ease(1.83,3.61,t)),false);
  f.blit(2);
  p.end();
}

function listen(p:Pen,f:ReelFrame,t:number):void {
  const {left}=blocking(f);
  const hear=ease(6.84,8.03,t);
  const look=ease(7.69,9.95,t);
  const hope=ease(9.26,10.35,t);
  const w=.12+.61*hope;
  lens(p,616,516,1.57-.21*look);
  ruins(p,f,t,-17*look);
  p.end();
  approaching(p,f,t,1262-86*look,148+51*look,.71);
  const wick:V=[796+left*.29,908-47*look];
  const child:Person={role:'child',t,x:74+.66*left,y:1335,height:1768,crouch:.97-.12*look,
    look:-.43+.82*look,gaze:-.33+1.18*hear,worry:.9-.28*hope,
    mouth:.08+.19*hear,blink:blink(t,6.82,8.07,9.87),tear:.21+.75*ease(5.8,7.39,t),
    wind:.97,glow:0,warmth:w,wick,surprise:look*.62};
  const {head}=actor(p,child);
  warmFace(p,[head[0]+176,head[1]+18],1.4,hope*.34);
}

/** The little baker catches the sleeve with her near hand. The free arm
 * turns from a tentative reach into a point at the red scarf. */
function recognize(p:Pen,f:ReelFrame,t:number):void {
  const {right,left}=blocking(f);
  const spot=ease(10.51,11.33,t);
  const tug=reach(t,11.23,11.74,11.91,12.23)+reach(t,12.15,12.56,12.77,13.21);
  const point=ease(12.29,13.4,t);
  const knows=ease(13.31,14.41,t);
  const go=ease(14.22,14.88,t);
  lens(p,933,454,1.58-.13*knows);
  ruins(p,f,t,-26*knows);
  p.end();
  const panel=f.panel;
  if(panel) {
    const aperture=f.view[0]+f.view[2]-panel.right;
    const scale=Math.max(.49,Math.min(.88,aperture/625));
    p.begin(panel.right-885*scale,1015-1140*scale,scale);
  }
  const bx=1412-(panel?0:right*.78)-64*go;
  const gx=(panel?1094:955-right*.45)-83*go;
  const clasp:V=[bx-(f.panel?162:214)-39*tug,723+37*tug];
  const mother:Person={role:'mother',t,x:bx,y:1140,height:1067,face:-1,
    bend:.015+.094*tug+.08*go,wind:.13,look:-.65+.71*knows,
    worry:.38+.39*spot-.42*knows,smile:.55*knows,
    mouth:.13+.27*knows,gaze:-.39+1.1*ease(12.73,13.75,t),surprise:.65*knows,
    warmth:.72,blink:blink(t,10.77,12.08,13.53),
    far:{...aim(clasp,'rest',.82),bend:.68},carry:'handle',lampScale:.89,
    wick:[bx-16-26*go,831-54*knows]};
  actor(p,mother);
  const far=aim([gx-(panel?112+77*point:169+148*point),677-107*point],point>.49?'point':'rest',.45-.59*point);
  const near={...aim([clasp[0]-16,clasp[1]-4],'grasp',3.26),bend:-.74};
  const girl:Person={role:'girl',t,x:gx,y:1128,height:811,face:-1,
    bend:.11+.09*tug+.19*go,wind:.31,look:-.38+.48*spot,gaze:.79,
    mouth:.1+.24*spot+.38*point+.13*tug,smile:.07+.81*point,
    worry:.31*(1-spot),surprise:.89*spot,blink:blink(t,10.62,12.34,14.21),
    warmth:.84,near,far};
  actor(p,girl);
  if(panel) p.end();
  actor(p,{role:'child',t,x:66+left*.32,y:1263,height:1103,crouch:.92,back:true,
    carry:'none',glow:0,warmth:.13,wind:.9,look:.34+.1*spot,bend:.09});
}

function hurry(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const u=ease(14.59,19.29,t);
  const slow=reach(t,14.37,15.12,17.78,19.3);
  const bend=ease(18.37,20.46,t);
  const lampRise=ease(17.8,20.05,t);
  const meet=ease(16.3,19.85,t);
  const z=1.023+.18*meet;
  lens(p,776+37*meet,501+66*meet,z);
  ruins(p,f,t,-25*u);
  approaching(p,f,t,1474-342*u,177+186*u,1);
  const mx=mix(1405,f.panel?1281:1054,u)-right*.73;
  const my=mix(722,908,u);
  const gh=mix(303,478,u);
  const gy=mix(752,937,u);
  const gx=mix(1206,f.panel?1130:801,u)-right*.44;
  const mother:Person={role:'mother',t,x:mx,y:my,height:mix(421,645,u),face:-1,pace:.83*slow,
    step:3.46*u,stride:.69,carry:'handle',raise:.44+.45*lampRise,
    bend:.074+.11*slow+.08*bend,crouch:.39*bend,
    look:-.15-.36*bend,gaze:.63,smile:.51,mouth:.2+.16*slow,blink:blink(t,15.44,18.04,19.94),
    wind:.42};
  const light=actor(p,mother,true);
  actor(p,{role:'girl',t,x:gx,y:gy,height:gh,face:-1,pace:.95*slow,step:5.37*u,stride:.71,
    wind:.67,smile:.71,mouth:.31+.22*slow,look:-.17-.28*bend,warmth:.76,
    gaze:.76,bend:.055+.13*slow,crouch:.51*bend,blink:blink(t,15.48,17.89,19.75)},true);
  const child:Person={role:'child',t,x:306+left*.72+(f.panel?63*meet:0),y:922,height:582,crouch:.88-.11*meet,
    glow:0,warmth:.14+.65*meet,look:.34+.42*meet-.66*bend,gaze:.69,
    mouth:.21,worry:.77-.32*meet,surprise:.67,wind:.62,raise:.04+.37*bend,
    blink:blink(t,16.03,19.07),tear:.44*(1-meet),tearFlow:1};
  actor(p,child,true);
  bloom(p.ctx,light.wick[0],light.wick[1]+19,178,.22);
  f.blit(2);
  p.end();
}

function rekindle(p:Pen,f:ReelFrame,t:number):void {
  const take=t<22.85;
  const progress=take?(t-20.45)/2.4:(t-22.85)/3.15;
  lens(p,take?1016:568,554,1.91+.12*progress);
  ruins(p,f,t);
  p.end();
  splint(p,f,progress,t,take?'take':'return');
}

function flameAndBread(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const flare=ease(26.13,27.14,t);
  const see=ease(27.14,28.64,t);
  const handOver=ease(28.03,30.32,t);
  const smile=ease(28.97,30.71,t);
  lens(p,720,541,1.86-.26*see);
  ruins(p,f,t,-29*see);
  p.end();
  const wick:V=[597+left*.41-66*handOver,745+115*handOver];
  const child:Person={role:'child',t,x:114+left*.77,y:1256,height:1576,crouch:.85,
    glow:.78+.22*flare,warmth:.46+.54*flare,look:-.27+.71*see,gaze:-.19+.9*see,
    blink:Math.max(blink(t,26.74,28.64),reach(t,29.63,29.8,30.03,30.18)),
    smile:.97*smile,mouth:.12+.43*smile,wind:.68,tear:.5+.48*smile,
    worry:.7*(1-smile),wick};
  actor(p,child);
  const breadAt=lerp([1159-right*.69,831],[967-right*.41,737],handOver);
  const offer=aim([breadAt[0]+95,breadAt[1]+49],'support',-.15);
  const girl:Person={role:'girl',t,x:1370-right*.77-91*handOver,y:1377,height:1215,
    face:-1,bend:.086+.1*handOver,look:.03+.29*smile,warmth:.84,
    gaze:.65,mouth:.23+.32*see,smile:.79+.17*see,near:offer,
    far:aim([breadAt[0]+10,breadAt[1]+51],'support',-.11),
    wind:.32,blink:blink(t,27.68,29.31,30.62)};
  actor(p,girl);
  bread(p,...breadAt,1.58,.11-.18*handOver,1,0,1);
  fingers(p,girl,offer,1);
  warmFace(p,wick,1.94,.25);
}

function helpUp(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const reachOut=ease(31.4,32.57,t);
  const up=ease(32.63,35.19,t);
  const step=ease(35.17,36.48,t);
  const z=1.147-.126*up;
  lens(p,737,531-26*up,z);
  ruins(p,f,t,31*up);
  witnesses(p,f,t,.72+.13*step);
  const x0=(f.panel?234:327)+.83*left+56*up;
  const join:V=[x0+212+21*reachOut-42*up,731-149*up-9*Math.sin(3.14*up)];
  const woman=aim([join[0]+13,join[1]+8],'grasp',.27+.54*up);
  const mother:Person={role:'mother',t,x:x0+498+67*step,y:f.panel?864:914,height:f.panel?807:727,
    face:-1,crouch:(f.panel?.27:.59)*(1-up),bend:.18+.086*reachOut-.16*up,smile:.72,
    look:-.39-.12*reachOut+.33*up,gaze:.68,warmth:.82,wind:.44,
    mouth:.08+.11*step,blink:blink(t,32.27,34.53,35.89),near:woman};
  actor(p,mother,true);
  const hand=aim(lerp([join[0]-126,join[1]+27],[join[0]-7,join[1]],reachOut),'grasp',-.32-.09*up);
  const child:Person={role:'child',t,x:x0,y:928,height:525,crouch:.89*(1-up),
    bend:.091+.114*Math.sin(Math.PI*up)-.12*step,look:.21+.45*up,
    face:1,carry:'handle',raise:.13+.18*up,smile:.6+.31*up,
    wind:.65,far:hand,gaze:.72,mouth:.08+.26*step,blink:blink(t,31.79,34.79)};
  actor(p,child,true);
  fingers(p,mother,woman,.83);
  const girl:Person={role:'girl',t,x:1214-.74*right,y:947,height:529,face:-1,
    carry:'handle',raise:.54+.38*up,smile:.94,look:.15+.3*up,
    mouth:.26+.38*step,wind:.31,blink:blink(t,32.51,35.18)};
  actor(p,girl,true);
  f.blit(2);
  p.end();
}

export function meeting(p:Pen,f:ReelFrame,t:number):void {
  if(t<5.7) silence(p,f,t);
  else if(t<10.3) listen(p,f,t);
  else if(t<14.8) recognize(p,f,t);
  else if(t<20.45) hurry(p,f,t);
  else if(t<26) rekindle(p,f,t);
  else if(t<31.4) flameAndBread(p,f,t);
  else helpUp(p,f,t);
}
