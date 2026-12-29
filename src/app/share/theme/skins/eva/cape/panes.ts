import {veil} from '../../../scenery/acetate';
import {aim,blink,sight,track,travel} from '../../../scenery/lens';
import {Brush,ReelFrame,ease,fract,glow,kit,mix,reach,tau} from '../tram/art';
import {bridge} from '../tram/bridge';
import {hand} from '../carriage/touch';
import {portrait,Portrait} from '../post/portrait';
import {liftBill} from './son/bill';
import {watchFace} from '../post/watch';
import {courier} from '../tram/boy';
import {train} from '../tram/train';
import {flock,shadow} from '../tram/flight';
import {meadow} from '../tram/summit';
import {cottagePath} from '../tram/skyrail';
import {keeper} from './keeper';
import {coast,lightStation,seeds} from './coast';
import {benchLight,capOnSeat} from './saloon';

export function backToTrain(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds,u=travel(s,-.47,4.45,.31);
  const sea=507-19*u;
  coast(c,f,sea,-294+104*u,2611);
  const approach=travel(s,-.68,2.98,.43);
  const bx=-211+1106*approach;
  lightStation(c,f,1369+159*u,613-23*u,1.26,3);
  cottagePath(c,1369+159*u,613-23*u,1.26);
  const p={x:bx,y:822+13*u,size:1.31+.127*u,horizon:321,travel:1106*approach,doors:ease(2.88,3.91,s),power:1,collector:.26};
  bridge(c,f,p,{wire:false,bars:false,poles:false});
  train(c,f,1,p);
  meadow(c,f,-331+319*u,525,1.227);
  const y=851+11*u;
  const k=travel(s,-.07,3.6,.21);
  const x=f.panel
    ? mix(sight(f,1236,'right',133),sight(f,398,'left',117),k)
    : 1001+549*u-1096*k;
  const h=311+28*u;
  const gx=1278+468*u;
  shadow(c,gx,y-42,226);
  keeper(c,t,gx,y-42,226,{action:'breath',facing:-1,wind:.6,look:-.1-.09*k,smile:.53});
  shadow(c,x,y,h);
  courier(c,t,x,y,h,{evening:true,smile:.54,facing:-1,motion:reach(s,-.23,.69,2.79,3.67),pace:k*3.52,
    bag:true,gaze:-.034-.32*ease(2.25,3.54,s),wind:.71});
  flock(c,t,1076-103*s,289-43*u,.64,8,-1,'dusk');
  seeds(c,t,26,-1);
}

interface Hands {
  bx:number;
  by:number;
  fx:number;
  fy:number;
  angle:number;
  fingers:number;
  tap:number;
}

/** Measure the interval against the answering light at the cape.
 * The palm stays planted. It is the fingertips that lift in between. */
function pair(s:number,panel:boolean):Hands {
  const x=panel?1082:807,y=599;
  const fingers=ease(4.67,6.19,s)*(1-.84*ease(11.47,12.32,s));
  const tap=reach(s,6.49,6.64,6.78,6.93)+reach(s,7.19,7.34,7.48,7.67)+reach(s,7.89,8.12,8.93,9.39);
  const [bx,by]=track(s,[[3.76,x-508,1498],[4.59,x-292,1014],[5.41,x-42,686],
    [5.91,x,y],[11.17,x,y],[11.94,x-38,754],[12.62,x-263,1121],[13.16,x-388,1477]]);
  const [fx,fy]=track(s,[[2.48,x+458,1331],[3.5,x+129,791],[4.01,x,y],[11.76,x,y]]);
  const angle=.016+.37*(1-fingers)+.061*ease(11.26,12.49,s);
  return {bx,by,fx,fy,angle,fingers,tap};
}

/** The viewer sees the young man's hand directly. The older palm, the
 * blue uniform and its reflection are all behind the same piece of glass. */
function remembered(c:Brush,f:ReelFrame,s:number,h:Hands,close:boolean) {
  const t=f.seconds;
  const k=reach(s,.46,2.53,9.83,11.58);
  const px=f.panel?(close?1353:1373):1183;
  const drift=38*(1-k);
  const wave=ease(2.91,4.28,s);
  const nod=reach(s,9.12,9.66,9.86,10.36);
  const father:Portrait={
    who:'father',face:-1,atmosphere:'evening',pupilY:.06+.18*wave-.64*ease(5.73,6.36,s)+.5*nod,t,x:px+drift,y:486+22*nod,
    size:f.panel?1.28:1.54,gaze:.068+.17*nod+.193*ease(10.19,10.84,s),
    iris:-.41+1.04*ease(1.27,2.17,s)-.72*ease(9.9,10.62,s),
    wind:.081,lean:.023*wave,blink:blink(s,1.47,2.32,5.43,8.94,10.21),
    squint:.17+.58*ease(1.54,2.4,s)+.22*ease(8.61,9.44,s),
    smile:.091+.56*ease(1.96,3.04,s)+.18*ease(9.04,9.74,s),sad:.32-.21*wave,
  };
  // Pass the sunset across him only once. The far cushion, already there
  // in the first shot, remains when his shoulder goes out of the light.
  veil(c,f,455,35,1102,873,k*.924,plate=>{
    portrait(plate,father);
    hand(plate,h.fx,h.fy,2.03,.019-.38*(1-wave),wave,'reflection');
    const cut=ease(9.65,11.47,s);
    if(cut>.001){
      plate.save();plate.globalCompositeOperation='destination-in';
      const edge=1633-1087*cut;
      const v=kit(plate).wash(edge-142,275,edge+193,399,'#ffffffff','#ffffffa9','#ffffff00');
      plate.fillStyle=v;plate.fillRect(440,12,1198,931);
      plate.restore();
    }
  },close?2.06:1.36);
}

function glimmer(c:Brush,t:number,s:number,h:Hands) {
  const {line,rect,fill,wash,rand}=kit(c,72319);
  const across=ease(9.48,11.88,s);
  const k=reach(s,9.38,10.27,10.92,11.99);
  const u=1594-1059*across;
  if(k>.001){
    c.save();c.globalAlpha*=k;
    fill([u+114,69,u+247,69,u-78,797,u-207,797],
      wash(u,92,u,813,'#ffeead26','#ffcc7e57','#ffc65409'));
    line([u+165,81,u-149,791],'#fff9c638',5.2);
    glow(c,u,352,289,'#ffc955',.6);
    glow(c,u,358,536,'#fffc94',.62,.09);
    c.restore();
  }
  for(let i=0;i<57;i++) {
    const p=fract(rand()+t*(.034+rand()*.022)),v=rand()*640+121;
    const x=168+1225*p;
    const y=v+19*Math.sin(t*.93+i*.71);
    const r=rand()*1.91;
    if((i%3!==0)&&Math.abs(x-u)>213)continue;
    fill([x-r,y,x-r*.4,y-r*1.6,x+r,y+r*.6,x,y+r],'#fff9afaf');
  }
  if(h.tap>.01){
    // The signal follows the extremity of the longer finger.
    const x=h.bx-8,y=h.by-302;
    glow(c,x,y,85,'#ffd96a',.83*h.tap);
    glow(c,x,y,33,'#fffbb2',.74*h.tap);
    glow(c,x,y,131,'#fff2be',.37*h.tap,.078);
  }
  rect(101,784,1361,17,wash(0,785,0,802,'#42203400','#22153287'));
}

export function passing(c:Brush,f:ReelFrame,s:number) {
  const t=f.seconds;
  const close=s>=6.12&&s<9.13;
  const panel=!!f.panel;
  const u=travel(s,-.22,13.94,.14);
  const h=pair(s,panel);
  // Frame all three beats in clear glass. The father's reflection must
  // stay just beyond the little finger as the camera closes on the tap.
  const aperture=f.panel?f.panel.left-f.view[0]:0;
  const lens=Math.min(1,aperture/520);
  const push=ease(6.03,9.29,s);
  const z=close?(panel?Math.max(1.06,(1.56+.178*push)*lens):1.74+.63*push):1.047+.139*u;
  const center=close&&f.panel?f.panel.right+aperture*.342:793;
  const far=panel?1082:807;
  c.save();
  if(close)aim(c,far,469,center,479,z,.021-.014*u);
  else aim(c,793,494,800+24*u-(panel?42:0),490-19*u,z);
  benchLight(c,f,6,s);
  const peak=reach(s,11.22,11.85,12.04,12.86);
  capOnSeat(c,1106,725,342,-.023,0,peak);
  c.save();
  c.beginPath();c.rect(93,48,1392,781);c.clip();
  remembered(c,f,s,h,close);
  c.restore();
  f.blit(7);
  const lean=ease(1.55,3.88,s);
  const released=ease(10.84,13.16,s);
  const look=ease(11.4,12.24,s);
  const chin=.13-.29*ease(.12,1.68,s)+.047*lean+.376*look;
  // Stage the son across from the paired palms, with room for his eye
  // on the left through the end of the push-in.
  const x=close&&panel
    ? far+(f.view[0]+.514*aperture-center)/Math.max(1.06,1.65*lens)-101
    : (panel?271:347)+36*lean;
  const boy:Portrait={x,y:557-42*lean+28*look,t,size:panel?1.53:1.71,
    who:'son',atmosphere:'evening',light:h.tap,
    pupilY:-.21+.75*ease(5.86,6.41,s)-.34*ease(9.11,9.56,s)+.32*look,gaze:chin,wind:.19+.17*released,iris:.87-.84*look,
    sad:.83*reach(s,.23,1.78,9.41,11.91),tear:ease(9.41,11.82,s),
    squint:.74*ease(7.08,8.76,s),speak:.36*reach(s,.81,1.42,2.12,2.76),smile:.68*ease(7.39,9.34,s)+.15*released,
    blink:Math.max(blink(s,.38,1.37,3.44,5.82,9.49,12.45),reach(s,10.34,10.52,11.28,11.62)),
  };
  portrait(c,boy);
  if(s>11.3) {
    c.save();c.globalAlpha*=.52*(1-ease(11.85,13.24,s));
    hand(c,far,599,1.81,.016,1,'fog');
    c.restore();
  }
  if(s>3.76&&s<13.16){
    hand(c,h.bx,h.by,1.84,h.angle,h.fingers,'inside',h.tap);
  }
  glimmer(c,t,s,h);
  c.restore();
}

/** Change sides of the window. The cap has been on the same seat
 * since before the father appeared. The boy takes the bill between
 * two fingers. The badge is the same folded wing as on the post-bag. */
export function takeCap(c:Brush,f:ReelFrame,s:number) {
  const q=travel(s,0,3.54,.27);
  const k=ease(1.41,3.82,s);
  const x=1106-171*k,y=725-269*k;
  // Follow the visor up the right side of the form. Protect the edges
  // of the carriage painting as the camera moves back with the hand.
  const [left,top,width,height]=f.view;
  const room=f.panel?left+width-f.panel.right:0;
  const dx=f.panel?f.panel.right+room*(.437-.022*q):sight(f,1018-297*q,'right',371);
  const dy=f.panel?top+height*(.623-.178*k):513-122*k;
  const scale=f.panel?Math.max(
    (dx-left)/(x+184),(left+width-dx)/(1788-x),
    (dy-top)/(y+147),(top+height-dy)/(1230-y),
    Math.min(1.26+.07*q,room/(493-11*q))
  ):2.23+.28*q;
  const angle=-.023-.311*ease(1.61,2.43,s)+.047*k;
  const w=342+41*k;
  const [a,b]=track(s,[[0,487,318],[.78,192,137],[1.28,14,28],[1.5,0,0],[3.88,0,0]]);
  c.save();aim(c,x,y,dx,dy,scale);
  benchLight(c,f,6,14+s);
  const ux=w/250*(127*Math.cos(angle)-38*Math.sin(angle));
  const uy=w/250*(127*Math.sin(angle)+38*Math.cos(angle));
  const wrist:[number,number]=[x+ux+9+a,y+uy+14+b];
  const pen=kit(c);
  const {line,fill,wash,mask}=pen;
  const tilt=-.49+.12*q+.07*k;
  // Draw the forearm in the same reflected frame as the knuckles. Its
  // two curves end at the exact wrist edges that the palm starts from.
  c.save();c.translate(...wrist);c.scale(-1,1);c.rotate(tilt);
  const arm='M-27-25C-121-26-153-45-221-37Q-323-28-432 24L-376 142Q-301 87-206 63C-154 51-112 29-27 25';
  fill(arm,wash(-91,-36,-91,44,'#ffcc88','#ef8e65','#ef8e65','#a0404c'));
  mask(arm,()=>{
    fill('M-26 11L-73 14Q-143 25-200 23L-260 27L-314 78L-114 63L-27 26Z',
      wash(-65,0,-27,0,'#a0404c99','#a0404c18'));
    fill('M-27 22L-62 25L-107 37L-140 50L-73 36L-27 25Z',
      wash(-64,0,-27,0,'#ff9776c5','#ff977642'));
    fill('M-125-30L-79-25L-53-16L-79-17L-74-13L-91-19L-89-15Z','#ffe5a788');
    line('M-30-21Q-64-22-104-27M-117-27Q-150-34-207-34','#fff3bd',2.37);
    line('M-88-7L-137-12M-107 21L-144 22M-66 12L-46 7M-38 18L-33 15','#a0404c',1.01);
    fill('M-100-35L-73-34L-69 44L-98 45Z','#623128','#361527',1.87);
    fill('M-95-31L-79-31L-72 38L-89 39Z','#a36037');
    line('M-96-30L-95-15M-77-29L-76-16M-88 30L-87 38M-73 15L-71 31','#dd8a4a',1.63);
    watchFace(pen,-85,-2,22,Math.PI/2);
  });
  line(arm,'#301827',2.02);
  c.restore();
  const open=1-ease(1.13,1.56,s);
  liftBill(pen,wrist,angle,tilt,open,false);
  capOnSeat(c,x,y,w,angle,k,reach(s,.51,1.11,1.29,1.87));
  liftBill(pen,wrist,angle,tilt,open,true);
  c.restore();
}
