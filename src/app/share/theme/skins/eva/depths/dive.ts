import {Point,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,glow,kit,mix,randomStream,reach,tau,unit} from '../tram/art';
import {swimmer,swimPose,SwimmerOptions,SwimPoint} from '../tram/swimmer';
import {paperPlane} from '../letter';
import {breath,bubble,shafts,silt,under} from './light';
import {stream} from './shoal';
import {bank,lights} from './piers';

interface Move {
  x:number;
  y:number;
  h:number;
  pose:SwimmerOptions;
}
type Route=(t:number)=>Move;

const dice=randomStream(8589);
const bubbles=Array.from({length:962},(_,i)=>({
  i,x:dice()+dice()-1,y:dice(),v:dice(),z:dice()**3,r:tau*dice(),k:dice()**2,
}));

/** Each bubble leaves the mouth on the frame of the exhalation. Evaluate
 * the skeleton at that time, then carry the bubble in the current. */
function swim(c:Brush,t:number,route:Route,left:number,rate:number,wind:number,drift=0) {
  const {x,y,h,pose}=route(t);
  const a=swimmer(c,t,x,y,h,pose);
  const count=Math.floor((t-left)*rate);
  for(let j=count;j>=Math.max(0,count-2*rate);j--) {
    const emitted=left+j/rate;
    const q=t-emitted;
    const seed=bubbles[j%bubbles.length];
    if(q>1.46+seed.v*.53)continue;
    const m=route(emitted);
    const from=swimPose(emitted,m.x,m.y,m.h,m.pose).mouth;
    const z=m.h/511;
    const dx=from.x+q*(wind+z*(seed.x*39+13*Math.sin(6.8*q+seed.r)));
    const dy=from.y+q*drift-z*(q*q*67+q*(87+seed.v*114));
    if(dy<-43||dx<-52||dx>1640)continue;
    const size=z*(1.73+seed.k*5.8)*(1+.27*q);
    c.save();c.globalAlpha*=unit((1.46+seed.v*.53-q)*6);
    bubble(c,dx,dy,size,.31*Math.sin(q*6.5+seed.r),.79+.12*Math.sin(t*7.1+seed.r));
    c.restore();
  }
  return a;
}

/** An orange wing is gripped at the inner crease, away from the tip. */
export function letter(c:Brush,p:SwimPoint,w:number,angle:number,bank:number,
                       face:1|-1=1,weight=1) {
  c.save();c.translate(p.x,p.y);c.scale(face,1);c.rotate(angle);
  paperPlane(c,w*.054,-w*.038,w,0,bank,.19*Math.sin(bank+.3),true,weight);
  c.restore();
}

/** The white column is hollow. Near and far edges disperse at different
 * rates and the clear centre lets us read the silhouette from frame one. */
function wake(c:Brush,t:number,x:number,y:number,front:boolean) {
  const q=t-15.11;
  const {line,fill}=kit(c);
  const life=1-ease(1.36,4.73,q);
  const mist=new Path2D(),white=new Path2D();
  if(life<.01)return;
  c.save();c.globalAlpha*=life;
  for(let i=front?0:1;i<bubbles.length;i+=2) {
    const k=bubbles[i],d=k.y*729;
    const fog=unit(.66+d*.002);
    const lobes=81+87*(1-Math.exp(-d*.003))+62*q;
    const w=(.41+.88*Math.abs(k.x))*(.73+.44*Math.sin(k.y*21+q));
    const gap=(k.x>0?1:-1)*w*lobes;
    const bx=x+gap-(.36+.044*Math.cos(q))*d-lobes*.09*Math.sin(q*2+k.r)+q*(k.x*34+11);
    const by=y-d-60*q*k.v-28*q-39*k.z-47*q*q+37*Math.sin(k.r+2*q);
    if(by<-26||bx<0||bx>1604)continue;
    const r=(k.z*16+2.89)*fog*(1-.12*q);
    if(r>8.7&&k.v<.38) {
      bubble(c,bx,by,r,.52*Math.cos(q+k.r),.66+.22*k.y);
    } else {
      const p=k.z>.4?mist:white;
      p.moveTo(bx+r,by);
      p.ellipse(bx,by,r*.84,r*(1.08+.6*k.k),-.27,0,tau);
    }
  }
  fill(mist,front?'#d3ffff6b':'#b6f9fc93');
  line(mist,'#e1fcff81',1.74);fill(white,'#efffffe0');
  c.restore();
}

export function plunge(c:Brush,f:ReelFrame) {
  const t=f.time;
  const depth=travel(t,15.18,20.81,.28),cold=ease(15.79,19.38,t);
  under(c,f,{depth:.11+.45*depth,layer:4,pan:27+119*depth,red:1-cold,bright:1.12});
  bank(c,f,6,-67-208*depth,509-477*depth);
  bank(c,f,8,57,511-916*depth,1.32);
  const start=15.19;
  const route:Route=s=>{
    const u=travel(s,start,20.84,.23),curve=ease(start,17.3,s),lift=ease(16.43,20.41,s);
    const y=156+526*curve-279*lift;
    const x0=sight(f,1206,'right',145);
    const x=f.panel?x0+58*curve-131*lift:819+245*curve-118*lift;
    const h=525-217*u;
    return {x,y,h,pose:{angle:1.19-1.06*lift+.17*Math.sin(Math.PI*u),streamline:1-ease(16.81,18.42,s),
      phase:(s-start)*.8,strength:.19+.76*lift,reach:1-ease(16.63,17.99,s),
      turn:.26+.33*lift,look:.37*(1-lift)-.16*lift}};
  };
  const {x,y}=route(t);
  wake(c,t,x,y,false);
  swim(c,t,route,15.3,21,-33,-76);
  wake(c,t,x,y,true);
  if(cold>.31) {
    c.save();c.globalAlpha*=ease(16.79,18.41,t);
    const px=f.panel?sight(f,1191,'right',125):1265-134*depth;
    const py=922-209*depth;
    paperPlane(c,px,py,108-52*depth,.91-.51*depth,1.11+.67*Math.sin(1.34*t),-.21,true,1);
    breath(c,t,px,py,.38,8,-133);
    c.restore();
  }
  if(t<16.26)glow(c,x-61,27,736,'#efffff',.71*(1-ease(start,16.26,t)));
  shafts(c,t,703,.32);
  silt(c,t,-39*depth,-641*depth,.87);
}

export function miss(c:Brush,f:ReelFrame) {
  const t=f.time,q=travel(t,20.77,25.54,.21);
  const seize=reach(t,20.96,22.93,23.56,25.21);
  const retreat=ease(23.13,25.58,t);
  under(c,f,{layer:4,depth:.53-.25*q,pan:93-166*q,bright:.98});
  bank(c,f,6,-73-184*q,-374*q);
  bank(c,f,7,-83-411*q,704-394*q);
  const target=sight(f,f.panel?302:935,'left',154);
  const z=f.panel?Math.max(.44,Math.min(1,(f.panel.left-f.view[0])/765)):1;
  const route:Route=s=>{
    const a=travel(s,20.77,25.57),b=reach(s,20.85,22.87,23.71,25.55);
    const h=(671+117*b)*z;
    const x=target-h*(.67-.17*a);
    const y=374+144*a;
    return {x,y,h,pose:{mode:'crawl',phase:.67*(s-20.26),angle:.27-.16*b,
      target:{x:target-46,y:534},reach:b,turn:.07+.24*a,look:.12,grip:.61*reach(s,23.31,23.58,23.74,24.31)}};
  };
  const {hand}=swim(c,t,route,20.76,17,-128,-67);
  const drift=track(t,[[20.77,281,96],[21.67,177,133],[22.51,205,52],[23.27,162,17],[23.99,424,-162],[25.56,963,298]]);
  const px=mix(target+238,hand.x,Math.min(1,seize+retreat))+drift[0]*z;
  const py=mix(411,hand.y,Math.min(1,seize+retreat))+drift[1]*z;
  glow(c,px,py,189,'#fff6bd',.15*seize);
  paperPlane(c,px,py,(157+74*seize)*z,.34-.47*seize+.73*retreat,
    1.02+2.38*retreat+.31*Math.sin(t*2.29),.24,true,1);
  breath(c,t,px,py,.44*z,12,-236);
  stream(c,f,9,t,{size:35,n:31,from:[1732,144],to:[-146,872],pace:.113,
    width:183,bend:116,style:2,alpha:.63,avoid:{x:hand.x,y:hand.y,radius:141}});
  if(t>23) {
    const u=travel(t,23.09,24.62);
    stream(c,f,9,t,{size:109,n:65,from:[-137,380+471*u],to:[1721,251+287*u],
      pace:.24,width:247,bend:-67,style:0,alpha:reach(t,23.13,23.62,24.34,25.47),
      avoid:{x:hand.x,y:hand.y,radius:196}});
    shafts(c,t,722,.54);
  }
  silt(c,t,-624*q,-213*q);
}

const hook=27.86,free=29.67;
export function pivot(c:Brush,f:ReelFrame) {
  const t=f.time,u=travel(t,25.53,31.61);
  const grab=ease(hook-.35,hook+.12,t),letGo=ease(free,free+.91,t);
  const move=travel(t,25.55,hook,.34),fly=travel(t,free,31.62);
  const turn=travel(t,hook-.21,free+.24,.24);
  const x=sight(f,(f.panel?1291:1164)-34*move,'right',133)-(f.panel?981:851)*fly;
  const y=644-201*move-142*turn;
  const side=f.panel?-1:1;
  under(c,f,{layer:4,depth:.5+.29*u,pan:131-256*u,bright:1.08});
  bank(c,f,6,-52-86*move-169*fly,137-214*u);
  bank(c,f,7,-88-181*move-273*fly,221-217*move-307*turn);
  bank(c,f,8,x+146,y-38,1.18,-1);
  const edge=x+21;
  const {line,oval}=kit(c);
  const post:Point=[edge,y+11];
  line([edge+51,y-29,edge-63,y-29,edge-63,y+41,edge+51,y+41],'#121e34',17);
  line([edge+51,y-29,edge-63,y-29,edge-63,y+41,edge+51,y+41],'#5c7272',11);
  line([edge+53,y-33,edge-66,y-33,edge-66,y+34],'#a6decb',2.38);
  oval(edge+51,y-28,14,14,'#735043','#112c3e',2);
  oval(edge+51,y+43,14,14,'#735043','#112c3e',2);
  const reachPoint={x:edge-60,y:y+11};
  const h=402+137*grab-173*fly;
  const theta=.62-1.17*turn;
  // Swing about the iron cleat at a nearly fixed radius. Once at the
  // bottom of the arc the kick releases the weight into the next stroke.
  const radius=.477*h;
  const bx=reachPoint.x-radius*Math.cos(theta)-(1-move)*512+1164*fly;
  const by=reachPoint.y-radius*Math.sin(theta)-(1-move)*131-112*fly;
  const swim=swimmer(c,t,bx,by,h,{mode:'crawl',angle:theta+.31*letGo,turn:.17,
    phase:.71*t,strength:.81-.62*grab+.68*letGo,reach:ease(hook-1.44,hook-.09,t)*(1-letGo),
    grip:grab*(1-letGo),look:.16-.29*turn,target:reachPoint});
  breath(c,t,swim.mouth.x,swim.mouth.y,h/655,24,-208);
  if(t>hook)lights(c,t,post[0]+33,post[1]+141,1.13,(t-hook)*.8);
  const q=unit((t-25.44)/6.21);
  const [px,py]=track(q,[[0,1155,721],[.31,1396,887],[.66,1388,683],[.87,1456,401],[1,1523,211]]);
  paperPlane(c,px,py,92+25*turn,-.64+.91*Math.cos(5.1*q),1.16+1.49*q,.16,true,1);
  stream(c,f,9,t,{n:64,size:66,from:[-144,901],to:[1810,427],pace:.073,width:412,bend:94*side,
    avoid:{x:bx+91,y:by,radius:248}});
  shafts(c,t,611,.4);
  silt(c,t,-143*move-1192*fly,-189*u);
}


// The second catch is a close shot. Anchor the plane by the same keel
// both on approach and after contact. The wing swings clear of the jaw.
const caught=34.94;
function catchPose(f:ReelFrame,t:number) {
  const close=travel(t,31.61,35.81,.31);
  const hold=ease(caught-.08,caught+.36,t);
  const wrist=ease(31.76,34.71,t),draw=ease(35.17,36.91,t);
  const z=f.panel?Math.max(.32,Math.min(1,(f.panel.left-f.view[0])/836)):1;
  const h=z*(785+496*close);
  const angle=-.23+.31*close;
  const centre=f.panel?f.panel.left-318*z:955;
  const x=centre-.551*h-(1-wrist)*217*z;
  const y=549-58*close;
  const size=(168+151*close)*z;
  const pitch=-.37+.25*close-.19*draw;
  const roll=1.22+.18*Math.cos((t-34.6)*2.1)+.24*draw;
  const pose:SwimmerOptions={mode:'crawl',phase:.72*t,angle,turn:.16+.23*draw,
    reach:wrist,strength:.81-.61*wrist,look:-.11+.31*draw,
    target:{x:centre-.029*h*draw,y:467-36*close+371*draw},grip:hold};
  if(t>=caught)pose.held=(ctx,p)=>letter(ctx,p,size,pitch,roll);
  return {h,pose,x,y,size,pitch,roll,z};
}

export function catchUp(c:Brush,f:ReelFrame) {
  const t=f.time;
  const away=travel(t,31.61,36.82,.27);
  under(c,f,{layer:4,depth:.29+.12*away,pan:112-243*away,bright:1.17});
  bank(c,f,6,-89-272*away,-381+104*away);
  stream(c,f,9,t,{n:69,from:[-96,881],to:[1891,283],bend:-331,width:266,size:33,
    style:2,alpha:.72,pace:.09});
  const follow=(s:number)=>catchPose(f,s);
  const {hand}=swim(c,t,follow,31.58,11,-141,-44);
  const {size,pitch,roll,z}=follow(t);
  if(t<caught) {
    const [dx,dy]=track(t,[[31.54,512,129],[32.76,512,81],[33.86,188,-36],[34.61,184,14],[caught,0,0]]);
    const a=1-ease(31.67,34.87,t);
    const here={...hand,x:hand.x+dx*z,y:hand.y+dy*z};
    letter(c,here,size,pitch-.61*a*Math.cos(3.2*t),roll+1.72*a);
    breath(c,t,here.x,here.y,.42,9,-127);
  }
  const recoil=reach(t,caught-.06,caught+.13,caught+.24,caught+.87);
  if(recoil>0) {
    c.save();c.globalAlpha*=recoil;
    breath(c,t,hand.x+17,hand.y,1.11*z,19,-161);
    c.restore();
  }
  glow(c,hand.x+23,hand.y-31,241,'#ffb869',.19*recoil);
  shafts(c,t,601,.54);
  silt(c,t,-1141*away,184*away);
}

