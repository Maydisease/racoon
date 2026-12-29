import {ease,reach} from '../../../scenery/direction';
import type {ReelFrame} from '../../../scenery/reel';
import {bloom,flame} from '../fire';
import {counter,entryDoor,room} from './bakery';
import {bread,basket,steam} from './bread';
import {ink,lerp,mix,offset,Pen,V} from './brush';
import {locate,Person} from './figure';
import {arm} from './hands';
import {splint} from './insert';
import {lantern} from './lamp';
import {actor,aim,applause,blink,blocking,fingers,insertHand,lens,lift,palms,stick,warmFace} from './stage';

function crossing(p:Pen,f:ReelFrame,t:number):void {
  const {left}=blocking(f);
  const arrive=ease(.35,3.92,t);
  const search=ease(1.73,5.36,t);
  const move=reach(t,.28,.98,3.03,3.91);
  const open=(.18+.82*ease(-.36,1.43,t))*(1-ease(3.43,5.18,t));
  const ahead=t<2.7;
  const lensOut=ease(-.28,5.26,t);
  lens(p,mix(599,764,lensOut)-.11*left,492+4*lensOut,1.36-.31*lensOut);
  room(p,f,t,0,open,ahead);
  const chill=.5+.5*Math.sin(t*24.3);
  const girl:Person={role:'girl',t,x:1391,y:927,height:467,face:-1,
    look:.27+.14*search,worry:.93,wind:.04,bend:.12+chill*.018,
    gaze:-.18+.42*search,blink:blink(t,1.57,4.98),mouth:.08+.12*chill};
  actor(p,palms(girl,18,4,'open',.86),true);
  const bend=.27+.08*Math.sin(t*2.69);
  const grip:V=[1020+5*Math.sin(t*2.69),508+20*Math.sin(t*2.69)];
  const tip:V=[1103+36*Math.sin(t*2.69),603+13*Math.cos(t*2.69)];
  stick(p,grip,tip,1.12,false);
  actor(p,{role:'mother',t,x:852,y:930,height:753,bend,look:-.64,
    worry:.88,gaze:.58,near:aim(grip,'grasp',.72),blink:blink(t,2.92)},true);
  const child:Person={role:'child',t,x:274+87*arrive,y:769+186*arrive,
    height:360+157*arrive,pace:.65*move,step:3.63*arrive,wind:.87-.64*arrive,carry:'handle',
    raise:.17+.15*search,look:-.37+.83*search,worry:.21+.36*search,mouth:.1*search,
    blink:blink(t,1.38,3.92),gaze:.82-.45*search,warmth:.64};
  p.ctx.save();
  if(t<1.68) {
    const edge=126-217*ease(.63,1.68,t);
    p.ctx.beginPath();p.ctx.rect(edge,309,1257,735);p.ctx.clip();
  }
  const {wick}=actor(p,child,true);
  bloom(p.ctx,wick[0],wick[1]+57,104,.24);
  p.end();
  if(ahead) entryDoor(p,f,open);
  p.begin(90,0);counter(f);p.end();
  p.end();
}

function cold(p:Pen,f:ReelFrame,t:number):void {
  const z=(f.panel?1.27:1.39)+.106*ease(5.32,11.53,t);
  const {left,right}=blocking(f);
  lens(p,1051+39*ease(5.43,11.47,t),(f.panel?421:452)+31*ease(6.22,11.28,t),z);
  room(p,f,t,0);
  const sigh=ease(8.02,9.94,t);
  const push=reach(t,5.31,5.94,6.18,6.74)+reach(t,6.73,7.32,7.78,8.38);
  const move=reach(t,7.6,8.08,8.23,9.35);
  // Leave her gaze in the light from the window even at the deepest bend.
  // The poker moves with her wrist; the end stays over the cold coals.
  const retreat=f.panel?Math.min(147,Math.max(86,116+(568-f.panel.left)*.38)):0;
  const x=(f.panel?784:835)+left*.42-retreat;
  const grip:V=[1001+39*push+left*.35-retreat,512+24*push-24*sigh+retreat*.39];
  const tip:V=[1109+44*push+left*.29-retreat*.47,606-11*move-21*sigh+retreat*.43];
  stick(p,grip,tip,1.16,false);
  const mother:Person={
    t,x,y:929,height:744,role:'mother',bend:.22+.088*push-.18*sigh,wind:.03,
    worry:.48+.5*sigh,look:-.69+.63*sigh,gaze:.16+.61*ease(8.04,8.47,t),
    blink:Math.max(blink(t,6.49,10.46),reach(t,7.99,8.28,8.58,8.82)),
    mouth:.44*reach(t,8.37,8.73,9.2,9.72),near:aim(grip,'grasp',.68),
  };
  actor(p,mother);
  steam(p,tip[0],tip[1]-22,.58,t,move*.51,false);
  const shiver=.56+.44*Math.sin(t*28);
  const hidden=reach(t,5.28,6,7.82,9.14);
  const ask=ease(9.12,11.53,t);
  const girl:Person={role:'girl',t,x:1396-right*.51,y:939,height:525,face:-1,wind:.04,
    bend:.11+.026*shiver+.095*hidden,look:-.63+.97*ask,worry:.81,
    blink:blink(t,6.96,8.75,10.66),gaze:-.28+.82*ask,mouth:.23+.13*shiver};
  const {head}=actor(p,palms(girl,9+35*hidden,5,'open',.8));
  steam(p,head[0]-47,head[1]+31,.55,t,hidden*.86,false);
  p.begin(97,0);counter(f);p.end();
  p.end();
}

function asking(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const ask=reach(t,11.53,12.46,12.75,13.94);
  const see=ease(11.73,12.42,t);
  lens(p,1074,506,1.56+.27*see);
  room(p,f,t,0);
  p.end();
  const drift=8*Math.sin(t*19);
  const girl:Person={role:'girl',t,x:1359-right*.77,y:1914,height:1856,face:-1,bend:.14-.12*see,
    look:-.58+.86*see,worry:.77+.19*ask,gaze:.04+.71*see,mouth:.12+.34*ask,
    surprise:.48*see,blink:blink(t,11.82,13.43),wind:.065,
    near:aim([968-116*ask-right*.6,721+85*ask+drift],'open',-.98+.77*ask),
    far:aim([871-21*ask-right*.6,719+84*ask-drift],'rest',-.7)};
  const {head}=actor(p,girl);
  steam(p,head[0]-149,head[1]+126,1.57,t,1-.82*see,false);
  actor(p,{role:'child',t,x:29+left*.35,y:1561,height:1276,back:true,carry:'none',
    look:.11,bend:.014,wind:.081,warmth:.38});
}

function pause(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const lift=ease(14.76,16.42,t);
  const ponder=reach(t,14.05,14.52,14.85,15.67);
  lens(p,522,452,1.57+.19*lift);
  room(p,f,t,0);
  p.end();
  const wick:V=[752+left*.58+36*lift,885-114*lift+3*Math.cos(t*6)];
  actor(p,{role:'child',t,x:209+.76*left,y:1930,height:1846,bend:.038+.058*ponder,
    look:.02-.69*ponder+.37*lift,gaze:-.73*ponder+.63*lift,worry:.65-.54*lift,wick,
    mouth:.19*(1-lift),smile:.29*lift,blink:Math.max(blink(t,14.04),reach(t,15.14,15.25,15.44,15.56))});
  actor(p,{role:'girl',t,x:1628-right*.19,y:1591,height:1211,face:-1,carry:'none',
    look:-.04,back:true,bend:.08,wind:.03,warmth:.35});
}

function offer(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const walk=ease(16.58,18.73,t);
  const hold=ease(17.94,20.41,t);
  const reachLamp=ease(19.45,21.93,t);
  const x=(f.panel?119:168)+(f.panel?72:116)*walk+.62*left;
  const y=1260-37*walk;
  const wick:V=[x+248+56*hold,y-447-243*hold];
  const z=1.114+.26*ease(16.56,22.34,t);
  lens(p,838+27*hold,483,z);
  room(p,f,t,0);
  p.end();
  const child:Person={role:'child',t,x,y,height:975,bend:.027+.06*hold,
    look:.17+.55*hold,worry:.29-.19*hold,smile:.24+.19*hold,mouth:.17*hold,
    blink:blink(t,17.91,21.78),wind:.41-.24*walk,step:.43*walk,
    pace:.44*reach(t,16.44,16.85,18.25,18.87),wick};
  const lamp=locate(child);
  const handle=lamp.world(lamp.handle);
  const base=lamp.world(lamp.base);
  const below=lerp([919,798],[base[0]+87,base[1]+13],reachLamp);
  const receive=ease(19.1,22.23,t);
  const above=lerp([864,624],handle,receive);
  const motherX=(f.panel?1208:1098)-right*.55;
  const near={...aim(below,'support',-.48+.27*reachLamp),pressure:.22+.69*reachLamp};
  const far={...aim(above,'pinch',-.57+1.05*receive),
    elbow:lerp([motherX-5,698],[handle[0]+261,handle[1]+37],receive),
    pressure:.32+.68*ease(21.44,22.23,t)};
  const mother:Person={role:'mother',t,x:motherX,y:f.panel?1360:1424,height:1351,face:-1,
    bend:.04+.29*reachLamp,look:-.18-.46*hold,warmth:.37+.61*hold,gaze:.4-.4*hold,
    worry:.61-.52*reachLamp,surprise:.53*hold,mouth:.31*hold,blink:blink(t,18.73,20.97),
    near,far};
  actor(p,mother);
  const girl:Person={role:'girl',t,x:1430-right*.76,y:1135,height:724,face:-1,bend:.13,
    look:.07+.29*hold,warmth:.18+.48*hold,worry:.54-.45*hold,surprise:.67*hold,
    gaze:.5,blink:blink(t,17.27,21.15),mouth:.28+.22*hold,wind:.08};
  actor(p,palms(girl,-12+21*hold,6,'rest'));
  actor(p,child);
  p.ctx.save();p.ctx.globalAlpha*=ease(.78,.96,reachLamp);
  fingers(p,mother,far,.92);p.end();
  warmFace(p,wick,1.82,.22);
  p.begin(0,187,1.03);
  counter(f);
  p.end();
}

function wick(p:Pen,f:ReelFrame,t:number):void {
  const q=(t-22.35)/4.85;
  lens(p,951+127*q,456,1.97+.24*q);
  room(p,f,t,0);
  p.end();
  splint(p,f,q,t,'gift');
}

function ignite(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const swing=ease(27.2,29.06,t);
  const vital=ease(28.96,31.84,t);
  const withdraw=ease(29.76,32.59,t);
  const flameNear=1-ease(29.58,30.79,t);
  const z=2.27+.34*swing-.44*withdraw;
  // With the lock in front, stage the fire and the baker in opposite
  // wings. The splint still turns about her grip and lands on the fuel.
  const pane=f.panel,wing=pane?pane.left-f.view[0]:0;
  const ox=pane?pane.right+84+Math.min(117,wing*.29):1161-right*.69;
  lens(p,1148,548,z,ox,575);
  room(p,f,t,vital);
  p.end();
  const at:V=[ox-32*z,575+53*z];
  // As she draws the burnt end back towards the viewer the stick
  // foreshortens. Delay the turn until the tip is over the coals, so
  // her wrist never cuts through her line of sight.
  const span=pane?(ox-32*2.61-pane.left+74)/Math.cos(.26):426;
  const length=pane?span*(1-.18*withdraw):span;
  const rest:V=pane?[f.view[0]+.704*wing+span*.82,604]:[632+left*.43,723];
  const tip:V=swing<1?lift(t,27.23,29.06,[863+left*.42,262],at,54):
    lift(t,29.79,32.54,at,rest,35);
  if(pane&&swing<1) {
    // Match the high arc on the preceding close-up. Follow the rim of
    // the hearth to the right of the glass, then lower the lit splint.
    tip[0]=mix(pane.right+12,at[0],ease(27.21,28.46,t));
    tip[1]=mix(Math.max(f.view[1]+127,pane.top-88),at[1],ease(27.83,29.06,t));
  }
  const a=pane?-.48+.74*ease(27.83,29.06,t)-.26*withdraw:-.48+.74*swing+.12*withdraw;
  const grip=offset(tip,-length,0,a);
  stick(p,grip,tip,2.19,true);
  flame(p.ctx,tip[0],tip[1],1.53,t,.19,flameNear,false);
  const mother:Person={role:'mother',t,x:30+left*.43+75*swing-289*withdraw,
    y:1768,height:1692,bend:.16+.105*swing-.19*withdraw,look:-.12-.34*swing+.31*withdraw,
    warmth:.41+.57*vital,mouth:.14+.24*vital,surprise:.58*vital,worry:.56*(1-vital),
    gaze:.7,blink:blink(t,28.82,31.62),near:{...aim(grip,'pinch',a-.38*swing),bend:.75}};
  if(pane) {
    const scale=Math.min(1,wing/489);
    mother.height*=scale;
    mother.y=351+(mother.y-351)*scale;
    // Her eyes follow the flame while her wrist retracts under her chin.
    const rig=locate(mother);
    const mark=f.view[0]+wing*(.374+.111*swing-.126*withdraw);
    mother.x+=mark-rig.world(rig.head)[0];
  }
  actor(p,mother);
}

function relief(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const joy=ease(32.88,34.52,t);
  const nod=reach(t,34.35,34.88,35.04,35.57);
  // She starts a quick three-beat clap. Her mother, still looking down
  // at the little girl, answers with two broader flour-dusted strokes.
  const strike=(time:number,delay:number)=>reach(t,time-delay,time,time+.075,time+delay+.087);
  const echo=(time:number)=>reach(t,time+.081,time+.27,time+.31,time+.47);
  const clap=strike(35.95,.32)+strike(36.89,.32);
  const answer=strike(35.55,.2)+strike(36.13,.19)+strike(36.69,.18);
  const settle=ease(37.13,37.89,t);
  lens(p,1072,454,1.75-.38*joy);
  room(p,f,t,1);
  p.end();
  const mother:Person={role:'mother',t,x:255+left,y:1556,height:1459,
    bend:.18+.081*nod+.027*clap,look:.06-.45*joy-.25*nod-.1*clap,gaze:.28+.27*joy,
    smile:.94*joy,blink:Math.max(blink(t,33.47,36.06),reach(t,34.55,34.82,35.22,35.44)),
    worry:.65*(1-joy),mouth:.1+.3*joy+.17*clap-.19*settle,warmth:.9,surprise:.48*(1-joy)};
  const girl:Person={role:'girl',t,x:1337-right,y:1369-13*echo(35.55)-10*echo(36.13),height:1114,face:-1,wind:.08,
    look:.27+.49*joy+.11*answer,gaze:.58,smile:.12+.86*joy,mouth:.18+.48*joy+.19*answer-.28*settle,
    warmth:.94,bend:.14+.034*answer,blink:Math.max(blink(t,33.2,34.58,36.68),.98*reach(t,35.48,35.62,35.72,35.91))};
  if(f.panel) {
    // Keep the answering claps (including the flour) on either side of
    // the taller recovery form. Both arms move with the torso.
    const wing=f.panel.left-f.view[0],k=Math.min(1,wing/516);
    mother.x=f.panel.left-401*k;
    girl.x=f.panel.right+309*k;
    for(const person of [mother,girl]) {
      person.height*=k;
      person.y=411+(person.y-411)*k;
    }
  }
  const baker=applause(mother,ease(34.96,35.68,t),clap,echo(35.95)+echo(36.89),settle);
  actor(p,baker.pose);
  actor(p,applause(girl,ease(33.67,35.13,t),answer,echo(35.55)+echo(36.13)+echo(36.69),settle).pose);
  if(t>35.93) {
    for (const at of [35.95,36.89]) {
      const d=t-at;
      if(d<0||d>.69) continue;
      const palm=applause({...mother,t:at,bend:.207},1,1,0,0).touch;
      p.ctx.save(); p.ctx.globalAlpha*=1-ease(.24,.69,d);
      // A few clumps of flour leave the palms on the two contact frames.
      for(let i=0;i<23;i++) {
        const a=i*4.83+at;
        const drift=1-Math.exp(-d*4);
        p.oval(palm[0]+22*Math.sin(a)+drift*(37+93*Math.sin(a)),
          palm[1]-28*Math.sin(a)-drift*(41+73*Math.cos(a))+237*d*d,
          .83+(i%4)*.46,1.45,i%5?'#ffdf9e':'#fff2d2',undefined,1,a+3*d);
      }
      p.end();
    }
  }
}

function firstLoaf(p:Pen,f:ReelFrame,t:number):void {
  const {left}=blocking(f);
  const pull=ease(37.99,40.01,t);
  const torn=ease(41.35,42.53,t);
  const z=2.35-.73*pull;
  lens(p,1108-135*pull,544+42*pull,z);
  room(p,f,t,1);
  counter(f);
  p.end();
  let x=876-211*pull+.3*left,y=529+188*pull,size=1.48+1.1*pull;
  if(f.panel) {
    // Bring the peel straight out of the oven before sweeping it left.
    // On a tall recovery form break the loaf to the right of the glass.
    const [,top,,height]=f.view,foot=top+height;
    const space=foot-f.panel.bottom;
    const below=ease(177,271,space);
    const wing=(f.panel.right+f.view[0]+f.view[2])*.5;
    const start=mix(wing,1134,.29);
    const end=mix(wing,772+.3*left,below);
    x=mix(start,end,ease(.26,1,pull));
    y=mix(566,mix(foot-232,f.panel.bottom+space*.55,below),1-(1-pull)**2);
    size=mix(1.39,mix(1.36,1.85,below),pull);
  }
  p.begin(x,y,size);
  p.oval(1,53,173,19,'#1c1016a6');
  p.shape('M-132 18Q-21 6 126 9Q145 10 133 33L112 58-153 65-845 109-849 93-151 36Z',
    p.wash(11,67,'#e3a35a','#8b4527','#5b2520'),ink,3);
  p.stroke('M-131 22L23 20M-299 67L-115 39M-285 72L-123 46M-107 55L101 51M-79 40L96 32',
    '#5a281f',1.57);
  p.stroke('M-109 60L110 54M130 28L117 46M-134 62L-202 68','#feb65e',1.48);
  p.end();
  const distanceToHandle=549+664*pull;
  const liftHand:V=[x-distanceToHandle,y+46*size+.071*distanceToHandle];
  insertHand(p,liftHand,3.27,1,.51,'grasp',.71);
  const rise=(f.panel?9:98)*ease(40.62,41.3,t);
  const distance=69*torn;
  bread(p,x,y-18-rise,size,.026,1,distance);
  steam(p,x,y-56*size-rise,size*.88,t,1);
  if(t>=39.31) for(const side of [-1,1] as const) {
    const move=ease(39.39,40.77,t);
    const u=mix(side<0?-183:1775,x+side*size*(97+distance),move);
    const v=y+45+41*(1-move)-rise;
    const grip=.24+.48*move+.28*reach(t,40.82,41.42,41.88,42.43);
    insertHand(p,[u,v],f.panel?size*2.26:4.16,side>0?-1:1,side*.28,'support',1,true,
      {near:side<0,pressure:grip});
  }
}

function share(p:Pen,f:ReelFrame,t:number):void {
  const {left,right}=blocking(f);
  const offer=ease(42.55,44.49,t);
  const draw=ease(44.62,46.25,t);
  const bite=reach(t,45.58,46.16,46.42,46.94);
  const thank=ease(46.33,47.51,t);
  lens(p,874,518,1.13+.15*thank);
  room(p,f,t,1);
  p.end();
  const hx=mix(595,525+left*.57,offer)-116*draw;
  const gx=mix(1005,1146-right*.64,offer)+86*draw;
  const hy=746-71*offer-123*draw+71*thank;
  const gy=751-61*offer-86*draw+55*thank;
  const far={...aim([mix(gx+4,991,draw),mix(gy+59,768,draw)],'support',-.21),
    pressure:.92-.46*draw,bend:.56};
  const near={...aim([mix(hx+14,763,draw),mix(hy+51,774,draw)],'support',.21),bend:.31};
  const mother:Person={role:'mother',t,x:852,y:f.panel?1380:1414,height:1374,face:-1,
    bend:.09+.12*offer-.09*thank,look:-.38-.22*draw,gaze:.61-1.35*thank,smile:.84,
    blink:blink(t,43.88,46.4),warmth:.88,mouth:.19+.2*thank,near,hiddenArm:'far'};
  // She reaches to opposite sides of the counter. The far thumb must
  // point up under the girl's portion, with its wrist towards the baker.
  const other=locate({...mother,face:1,bend:-(mother.bend??0)});
  p.begin(mother.x,mother.y,other.s);
  arm(p,other,false,{...far,at:other.local(far.at)});
  p.end();
  actor(p,mother);
  p.begin(0,158,1.04); counter(f); p.end();
  const child:Person={role:'child',t,x:228+left*.74,y:1159,height:936,carry:'none',
    look:.27-.72*offer+.85*thank,warmth:.84,blink:Math.max(blink(t,43.39),bite),
    mouth:.23+.38*bite+.16*thank,smile:.68+.26*thank,wind:.18,
    near:aim([hx-111,hy+53],'support',-.19),far:aim([hx-42,hy+45],'support',-.12)};
  const girl:Person={role:'girl',t,x:1374-right*.81,y:1183,height:881,face:-1,
    look:.13-.68*offer+.96*thank,wind:.11,smile:.86,blink:Math.max(blink(t,43.94),bite),
    warmth:.92,mouth:.28+.34*bite,near:aim([gx+119,gy+55],'support',-.21),
    far:aim([gx+28,gy+48],'support',-.14)};
  actor(p,child);actor(p,girl);
  bread(p,hx,hy,1.35,-.15,.95,0,-1);
  bread(p,gx,gy,1.35,.15,.95,0,1);
  fingers(p,child,child.near!,1);fingers(p,girl,girl.near!,1);
  const lamp:V=[720,842];
  p.begin(...lamp,1.43);lantern(p,t,1);p.end();
  basket(p,1047,959,.84,true);
  warmFace(p,lamp,1.18,.4);
}

export function inside(p:Pen,f:ReelFrame,t:number):void {
  if(t<5.32) crossing(p,f,t);
  else if(t<11.51) cold(p,f,t);
  else if(t<13.98) asking(p,f,t);
  else if(t<16.6) pause(p,f,t);
  else if(t<22.35) offer(p,f,t);
  else if(t<27.2) wick(p,f,t);
  else if(t<32.6) ignite(p,f,t);
  else if(t<37.9) relief(p,f,t);
  else if(t<42.6) firstLoaf(p,f,t);
  else share(p,f,t);
}
