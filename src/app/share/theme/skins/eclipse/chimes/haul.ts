import {ease,reach,unit} from '../../../scenery/direction';
import {blink,travel} from '../../../scenery/lens';
import type {ReelFrame} from '../../../scenery/reel';
import {ink,lerp,mix,offset,Pen,V} from '../hearth/brush';
import {locate,marks,Person} from '../hearth/figure';
import {actor} from '../hearth/stage';
import {lantern} from '../hearth/lamp';
import {bead,fleur,gild,metal} from '../airway/brass';
import {cord} from '../descent/stone';
import {bloom} from '../fire';
import {rope} from './tackle';
import {floor} from './gallery';
import {Ringer,ringmaster} from './ringer';

function pulls(t:number) {
  const first=reach(t,21.65,23.52,24.27,25.71);
  const next=reach(t,27.92,30.22,31.58,33.6);
  const final=reach(t,35.45,39.39,40.05,41.37);
  return {first,next,final,power:.66*first+.84*next+.97*final};
}

/** The chipped tooth holds through the first two strokes. The small return
 * of the second tooth is what tells the child the brake is starting to give. */
export function stroke(t:number) {
  const pull=(a:number,b:number,c:number,d:number)=>reach(t,a,b,c,d);
  const breath=pull(20.13,21.48,21.63,22.91)+pull(26.32,27.58,28.62,29.69)
    +pull(32.78,34.27,35.32,36.89);
  const {first,next,final,power}=pulls(t);
  const catchAt=pull(39.12,39.39,39.54,39.82);
  const skip=pull(23.47,23.63,23.68,24.29)+pull(30.48,30.57,30.69,31.1);
  const unlock=ease(39.42,39.76,t);
  const recoil=pull(39.47,39.81,39.98,41.04);
  const strain=power*(.81+.16*Math.cos(20.1*t))+.84*catchAt;
  const shake=1.06*strain*Math.sin(t*27.2)+3.4*recoil*Math.cos(t*39.7);
  const run=travel(t,39.47,48.13,.18);
  const turn=.254*power+.017*shake+.071*ease(30.5,30.76,t)-.021*skip+run*Math.PI*3.68;
  const chirp=pull(41.33,41.63,41.72,42.01)+pull(42.16,42.41,42.7,42.98)+pull(43.32,43.78,44.46,44.86);
  const eye=unit(.21*first+.38*next+.41*final+.87*ease(40.42,41.58,t)+.36*chirp);
  const lift=.17*power+.58*ease(40.27,41.81,t)+.39*chirp;
  const wind=.23+.09*Math.cos(t*2.6)+.23*power+.87*ease(39.51,43.81,t);
  const beam=ease(39.1,44.29,t);
  const glare=ease(4.56,10.27,t)*.39+.41*beam;
  return {breath,power,shake,skip,turn,chirp,lift,eye,wind,unlock,recoil,strain,beam,glare};
}
type Force=ReturnType<typeof stroke>;

function hawser(t:number,s:Force,second=false) {
  const {shake,power,breath,recoil}=s;
  const x=second?1136:606;
  const lift=second?ease(14.22,16.88,t):ease(9.66,12.37,t);
  const y=second?264:272;
  const sway=2.1*Math.cos(t*2.06)+shake+(second?8:-7)*power;
  const pay=lift*267;
  const dip=power*78-breath*9+shake+recoil*13+ease(33.59,35.44,t)*12;
  const fall:V=[sway+shake,396+pay+dip-y];
  const at=(h:number):V=>[x+fall[0]*(h+dip-y)/fall[1],h+dip];
  const end:V=[x+fall[0],y+fall[1]];
  const start:V=[x,y];
  const cable={radius:second?6.5:7.5,tilt:Math.atan2(-fall[0],fall[1])};
  return {at,start,end,amount:pay+dip,second,cable};
}

function sheave(p:Pen,h:ReturnType<typeof hawser>) {
  const {start,end,amount,second}=h;
  if(second) {
    const drum:V=[1165,264];
    cord(p,[961,92],[1189,242],11.89);
    p.begin(...drum,1,-amount/29);
    p.oval(0,0,34,34,metal(p,-26,23,'#2c1722','#b86e33','#443024'),ink,3.1);
    p.oval(0,0,26,26,'#220e1a','#dfaf66',2.1);
    for(let n=0;n<6;n++) {
      p.begin(0,0,1,n*Math.PI/3);
      gild(p,[6,0,26,0],3.79);bead(p,26,0,3.03);p.end();
    }
    fleur(p,0,0,14);p.end();
  }
  rope(p,start,end,second?13:15,amount,-(end[0]-start[0])*.018);
}

function carry(p:Pen,t:number,seconds:number,s:Force,h:ReturnType<typeof hawser>) {
  const {power,wind,breath,skip,shake,beam,recoil,unlock}=s;
  const near=travel(t,6.16,10.79,.19);
  const x=mix(87,511,near);
  const release=ease(12.01,13.02,t);
  const grip=ease(13.05,14.21,t);
  const answer=reach(t,14.64,15.58,16.13,17.81);
  const pull=ease(19.44,21.03,t);
  const stoop=reach(t,10.59,11.96,12.29,13.53);
  const raise=reach(t,34.07,35.01,36.24,37.18);
  const press=reach(t,37.39,38.48,39.87,40.47);
  const joy=ease(40.26,42.09,t);
  const hug=reach(t,7.59,9.61,10.57,11.74);
  const face:Person={role:'child',x,y:floor,t:seconds,height:321,face:1,torn:1,
    carry:release<.001?'both':'none',step:(x-86)/100.7,pace:.76*reach(t,6.16,7.04,10,10.84),wind,
    raise:.35+.48*hug,glow:1-release,look:.61-.98*stoop-.54*power-.51*press+.38*answer+.26*raise+.55*joy,
    gaze:.72-.17*stoop+.17*answer-.47*press,front:.38*raise,
    blink:Math.max(blink(t,6.62,9.05,10.97,12.21,13.8,15.52,18.02,20.23,22.56,24.31,25.97,29.42,
      30.62,32.57,33.68,36.68,41.44,44.25),press,skip*.74),
    tear:.23+.3*raise+.46*joy,tearFlow:ease(34.12,42.1,t),
    warmth:.34+.51*near+.14*beam,smile:.57*hug+.36*answer+.25*raise+.86*joy,
    crouch:unit(stoop+.44*power+.18*recoil),
    bend:-.034+.163*stoop-.215*power+.05*breath+.004*shake-.121*recoil,
    worry:.44*(1-pull)+.64*power-.43*raise,mouth:.15+.51*power+.31*joy+.26*hug,
    surprise:.72*skip+.88*unlock*(1-joy)};
  const base:V=[642,floor-27.6];
  if(!release) {
    const hold=marks(locate(face)).wick;
    face.wick=lerp(hold,base,ease(10.69,12.01,t));
  } else {
    p.pool(642,floor,82,16,'#ffb744bc','#bf491900');
    p.begin(...base,321/440);
    lantern(p,seconds,1);
    p.end();
    const hands=(side:number,end:V,amount:number)=>lerp(lerp(offset(base,side*17,26),
      [546+side*12,682],release),end,amount);
    // A tiny slip on the second failed pull. One hand finds a fresh
    // purchase while the other stays taut. Let the knuckles go pale last.
    const slip=reach(t,30.51,30.86,32.08,33.33);
    const gripAgain=reach(t,31.92,32.31,32.75,33.52);
    const strain=pulls(t-.084).power;
    const brace=reach(t,34.58,35.71,36.72,37.92);
    const pressure=ease(.82,.986,grip)*(.59+.49*strain-.27*gripAgain+.17*breath+.21*brace);
    face.near={at:hands(-1,h.at(557+10*slip-2.76*brace),grip),kind:grip>.82?'hawser':'open',
      angle:.36-.61*grip+.22*power+.11*slip-.08*brace,pressure,cable:h.cable,
      elbow:[x+35-19*strain,601+42*strain+16*slip],guide:.71*grip};
    const hold=ease(12.62,13.73,t);
    const relax=reach(t,34.63,35.11,35.31,35.87);
    face.far={at:hands(1,h.at(522-4.33*brace),hold),kind:hold>.81?'hawser':'open',
      angle:.33-.83*hold+.16*power-.07*brace+.04*relax,cable:h.cable,
      pressure:ease(.81,.988,hold)*(.61+.41*power+.18*slip-.24*relax+.19*ease(35.4,36.31,t))};
  }
  actor(p,face,true);
}

function guide(p:Pen,t:number,seconds:number,s:Force,h:ReturnType<typeof hawser>) {
  const {wind,glare,power,breath,unlock,recoil,shake}=s;
  const listen=reach(t,3.11,4.89,6.01,8.22);
  const come=travel(t,6.08,10.73,.17);
  const x=919-124*come;
  const ask=reach(t,8.1,9.98,10.47,12.24);
  const take=ease(13.52,15.14,t);
  const cue=reach(t,18.08,19.31,20.17,21.54);
  const nod=reach(t,14.48,15.43,15.78,16.76);
  const old:Ringer={t:seconds,x,y:floor,scale:.812,face:-1,wind,
    pitch:.13-.31*listen+.19*nod-.22*breath+.17*power-.31*unlock,
    bow:.19-.16*listen+.08*come+.07*ask-.23*power+.15*nod+.004*shake,
    crouch:.21*ask+.49*power+.14*recoil,heat:.17+glare+.31*come,
    step:(919-x)/117,pace:.58*reach(t,6.18,7.01,9.75,10.79),
    smile:.83*ask+.63*nod+.29*come+.68*unlock,
    open:.19*listen+.37*ask*(.6+.4*Math.cos(t*10))+.24*breath+.72*power+.41*cue};
  const right=lerp(lerp([x-22,606],[x-128,378],listen),[637,463],ask);
  const release=ease(44.85,45.98,t);
  const strain=pulls(t+.13).power;
  const course=reach(t,35.34,36.26,37.43,38.62);
  old.grip={at:lerp(lerp(right,h.at(466+2.72*course),take),h.at(515),release),
    angle:1.27-2.36*listen-1.32*ask-1.49*take+.14*power+.36*release+.09*course,
    kind:release>.13?'shield':take>.82?'hawser':listen>.16||ask>.11||take>0?'open':'rest',
    elbow:[714+19*strain,555+62*strain-9*breath],guide:take*.84,
    cable:h.cable,pressure:ease(.82,.991,take)*(.59+.47*strain+.09*breath-.12*course)*(1-release)};
  const peak=lerp([x-81,567],[610,334],cue);
  const far=ease(19.71,21.52,t);
  old.far={at:lerp(peak,h.at(417),far),angle:mix(.93-1.71*cue,-.34+.12*power,far),
    kind:far>.87?'hawser':cue>.16?'point':'rest',
    elbow:[704+11*strain,517+63*strain-13*breath],guide:far,
    cable:h.cable,pressure:ease(.87,.987,far)*(.68+.36*power+.17*release+.19*course)};
  p.pool(x,floor,159,19,'#100a13e4','#100b1600');
  ringmaster(p,old);
}

function neighbours(p:Pen,t:number,seconds:number,s:Force,h:ReturnType<typeof hawser>) {
  for(const little of [false,true]){
    const delta=little?1.13:0;
    const q=t-delta;
    const {glare,power,wind,breath,shake,unlock,recoil}=s;
    const go=travel(q,12.61,17.48,.21);
    const grip=ease(17.29,18.57,q);
    const x=little?mix(847,1043,go):mix(1630,1266,go);
    const side=little?1:-1;
    const greet=reach(q,15.97,17.41,17.92,18.84);
    const cry=reach(t,34.16,35.64,39.36,40.93);
    const look=.51+.21*breath-.23*greet-.75*power+.36*unlock+(little?.46:-.58)*(1-grip);
    const reachUp=ease(16.83,18.07,q);
    const exert=pulls(t-(little?.194:.047)).power;
    const top=little?506:402;
    const right=lerp([x+side*26,little?662:607],h.at(top+45),grip);
    const left=lerp([x+side*62,little?621:551],h.at(top),reachUp);
    actor(p,{role:little?'girl':'mother',x,y:floor,t:seconds+delta,height:little?307:448,face:side,
      step:Math.abs(x-(little?847:1630))/(little?92.73:137),pace:.69*reach(q,12.73,13.54,16.66,17.55),
      near:{at:right,kind:grip>.86?'hawser':'open',angle:1.21-(little?1.54:1.41)*grip+.24*power,
        cable:h.cable,pressure:ease(.86,.989,grip)*(.61+.37*exert+.13*breath)},
      far:{at:left,kind:reachUp>.84?'hawser':'open',angle:1-1.61*reachUp+.17*power,
        cable:h.cable,pressure:ease(.84,.99,reachUp)*(.72+.27*exert+.13*breath)},
      blink:Math.max(blink(q,13.88,15.47,16.29,18.34,20.73,22.44,23.53,27.33,30.17,33.31,38.91,41.02,43.73),
          .91*reach(t,38.28+delta*.21,39.11,39.56,40.28)),
      crouch:(little?.58:.46)*exert+.14*recoil,wind,look,
      bend:(little?-.33:-.23)*exert+.048*breath+.003*shake+.11*greet,
      carry:'none',warmth:.42+glare+.17*grip,smile:.32+.56*greet+.49*unlock-.27*power,
      gaze:.63+.31*greet,mouth:.16+.48*power+.24*cry+.28*unlock},true);
  }
}

export function chorus(p:Pen,f:ReelFrame,s:Force) {
  const t=f.time;
  const line=hawser(t,s),mate=hawser(t,s,true);
  sheave(p,line);
  sheave(p,mate);
  guide(p,t,f.seconds,s,line);
  if(t>6.12)carry(p,t,f.seconds,s,line);
  if(t>=16.55)neighbours(p,t,f.seconds,s,mate);
  if(t>=16.55) {
    p.pool(1354,floor,104,19,'#fc9532bb','#d5692000');
    p.begin(1354,floor-30,.79);lantern(p,f.seconds-.2,1);p.end();
  }
  if(s.beam) bloom(p.ctx,861,373,491,s.beam*.33);
}
