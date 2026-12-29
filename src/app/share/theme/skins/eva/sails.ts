import {Brush, randomStream} from '../../scenery/paint';
import {ease, project, reach} from '../../scenery/direction';
import type {SeaShot} from './direction';

type Vec = [number, number];
const random = randomStream(96399);

// Half-span, sweep and width differ for every vane. The seven pivots are
// bolted to the sloping edge of the sunward armour.
const hinges = [
  [1186,403,685,-.056,66], [1169,439,824,-.028,83], [1151,469,801,.063,80],
  [1135,500,676,.158,74], [1116,536,613,.278,66], [1096,561,477,.389,57],
  [1081,588,341,.506,53],
].map(([x,y,length,angle,width],index)=>({
  x,y,length,angle,width,index,
  wear: Array.from({length:84},()=>({
    u:.12+random()*.76,v:random()*.91-.48,d:.001+random()*.024,
    k:random()*.043-.021,depth:random()*.85+.36,lit:random()>.52,
  })),
}));

function vane(ctx: Brush, shot: SeaShot, part: typeof hinges[number]) {
  const {x,y,length,angle,width,index:i} = part;
  const {distant,extra,beat,seconds} = shot;
  const extend = reach(beat,8.34+.292*i,11.83+.32*i,16.93-.076*i,22.16-.27*i);
  if (extend<=.001) return;
  const [hx,hy] = project(distant,x+extra,y);
  const pitch = ease(.08,.97,extend);
  const open = ease(.21,.99,extend);
  const projected = length + Math.max(-71,extra*.36);
  const scale = .085 + .915*Math.sin(Math.PI*.5*extend);
  const reachX = projected*scale;
  const thickness = width*(.086+.914*open);
  // One full wingbeat sends the response into the wind. The distal
  // vanes flex last, leaving open blue sky under the returning letter.
  const dip = reach(beat,11.83+.18*i,13.87+.137*i,14.37+.09*i,15.98+.051*i);
  const flap = reach(beat,14.41+.064*i,16.44+.051*i,17.18,20.54);
  const clear = shot.headroom*.002*reach(beat,14.84,16.29,17.17,19.04);
  const sweep = -.86 + (.86+angle)*pitch + .026*Math.sin(1.51*seconds-i*.38)
    + (.101+.0131*i)*dip - (.283+.129*i+clear)*flap;

  const camber = (-.057-.0072*i-.049*flap+.038*dip+.008*Math.cos(seconds*1.13+i*.42))*reachX;
  ctx.save();
  ctx.translate(hx,hy);
  ctx.scale(-1,1);
  ctx.rotate(sweep);
  ctx.lineJoin='round';
  ctx.lineCap='round';
  ctx.globalAlpha = ease(0,.16,extend);
  // Structural coordinates along the bowed spar and perpendicular to it.
  // Every panel, row of stitching and damaged edge keeps its place when
  // the rib turns edge-on and the folded cloth concertinas shut.
  const at = (u:number,v:number):Vec => {
    const arc = 4*u*(1-u)*camber;
    const span = thickness*(.23+.77*Math.sin(2.46*Math.min(.77,u)));
    return [u*reachX,arc+v*span];
  };
  const path = (data:number[]) => {
    ctx.beginPath();
    ctx.moveTo(...at(data[0],data[1]));
    for(let k=2;k<data.length;k+=2) ctx.lineTo(...at(data[k],data[k+1]));
  };
  const stroke = (ink:string,w:number) => {
    ctx.strokeStyle=ink;
    ctx.lineWidth=w;
    ctx.stroke();
  };
  const line = (data:number[],ink:string,w=1) => {
    path(data);
    stroke(ink,w);
  };
  const panel = (data:number[],colour:string|CanvasGradient,edge?:string,w=1) => {
    path(data);
    ctx.closePath();
    ctx.fillStyle=colour;
    ctx.fill();
    if(edge) stroke(edge,w);
  };
  const rib = (a:number,b:number,v:number,ink:string,w:number) => {
    ctx.beginPath();
    for(let k=0;k<=29;k++) ctx.lineTo(...at(a+(b-a)*k/29,v));
    stroke(ink,w);
  };
  const outline='#1f1931';
  const sun='#ffdda3';
  const copper='#e55529';
  const glow = ctx.createLinearGradient(...at(.02,0),...at(.94,0));
  glow.addColorStop(0,'#361e4b');
  glow.addColorStop(.17,'#785176');
  glow.addColorStop(.48,i%3===0?'#bf8184':'#e2a284');
  glow.addColorStop(.78,'#ffda9e');
  glow.addColorStop(1,'#fffce2');

  // Telescoping truss and tension cables run behind the membrane.
  rib(0,.86,0,outline,7.6);
  rib(0,.78,-.03,'#977883',3.37);
  rib(.06,.81,-.057,'#f0a66c',.87);
  rib(.04,.34,.42,outline,1.45);
  rib(.032,.44,-.4,outline,1.06);
  if(extend>.12) {
    for(let j=0;j<11;j++) {
      const a=.042+j*.0193;
      line([a,0,a+.014,.44,a+.025,.01],outline,1.46);
      line([a,-.06,a+.014,-.36,a+.025,-.05],'#433049',1.19);
      line([a+.014,.4,a+.025,.05],'#ee9b77',.75);
    }
  }

  // The kite-shaped leading edge folds over a second, darker panel.
  panel([.131,-.23, .172,-.38, .301,-.52, .464,-.58, .649,-.6, .731,-.52, .839,-.41,
    .917,-.25, 1,-.16, .851,.19, .764,.36, .736,.35, .721,.4,
    .579,.48, .48,.42, .45,.47, .309,.44, .247,.31, .154,.24],
    glow,outline,1.39);
  panel([.161,.18,.245,.06,.442,.023,.602,.002,.783,-.048,1,-.16,.844,.153,
    .756,.325,.638,.418,.44,.408,.244,.255], i%2?'#4a3459':'#614376',outline,.7);
  panel([.279,.068,.493,.102,.915,-.094,.798,.134,.641,.16,.52,.26], '#a5748e');
  panel([.58,.041,.818,-.08,1,-.16,.858,-.008], '#fff7cc');
  panel([.217,-.28,.474,-.41,.687,-.374,.946,-.207,.811,-.252,.664,-.202,.49,-.26], '#fff6d29b');
  panel([.209,-.11,.442,-.016,.445,.057,.278,.129], '#675872');
  panel([.187,-.16,.273,-.39,.39,-.402,.331,-.286], '#b28676');
  panel([.371,.13,.375,.43,.428,.45,.47,.36], '#534b6e');
  panel([.678,-.51,.731,-.5,.834,-.4,.991,-.17,.812,-.32], '#fffde0');
  rib(.144,.713,-.531,outline,1.93);
  rib(.155,.721,-.558,sun,1.47);
  rib(.185,.701,.028,outline,.76);
  rib(.198,.744,-.016,'#ffefd2',1.03);

  // The connecting pair of vermilion bands is also on the paper letter.
  const mark = .696+.031*Math.sin(i*2.16);
  panel([mark-.028,-.536,mark+.028,-.514,mark+.102,.291,mark+.045,.338],copper,outline,.68);
  panel([mark+.013,-.129,mark+.066,-.154,mark+.101,.285,mark+.048,.34],'#85323b');
  line([mark+.053,-.486,mark+.123,.2],copper,2.4);
  line([mark+.03,-.498,mark+.104,.247],sun,1.38);
  // Expansion joints, hinge plates, the thin comb of vents and seams.
  for(let j=0;j<6;j++) {
    const a=.231+.065*j;
    const v=.027*(j+1);
    line([a,-.491,a+v*.28,-.028,a+v*.54,.37],'#553448b8',.89);
    line([a+.003,-.491,a+v*.28+.004,-.028,a+v*.54+.004,.36],'#ffecd6ae',.91);
    if(j%2===0) {
      panel([a+.011,-.066,a+.038,-.062,a+.044,.041,a+.015,.044], '#433a57',outline,.78);
      line([a+.014,-.038,a+.032,-.037],'#fdb167',.94);
    }
  }
  for(const mark of part.wear) {
    line([mark.u,mark.v,mark.u+mark.d,mark.v+mark.k],
      mark.lit?'#fffce3a6':'#30223761',mark.depth);
  }
  // The drive train is heavy near the root. The exposed white tips stay thin.
  panel([-.012,-.72,.038,-.86,.079,-.58,.155,-.267,.232,-.21,.245,.194,
    .156,.42,.061,.68,.019,.79,-.023,.49], '#3c314d',outline,1.69);
  panel([.005,-.393,.078,-.43,.179,-.197,.061,.04,-.003,.01],'#796581');
  line([.021,-.734,.076,-.586,.116,-.348,.198,-.22],'#ffd38e',1.15);
  line([.064,.23,.114,.091,.196,.027,.218,.085],'#19172a',2.89);
  line([.041,.312,.114,.186,.157,.147],'#ff8e33',1.36);
  for (let n=0;n<6;n++) {
    const a=.056+.013*n;
    line([a,-.356,a+.006,-.016],outline,1.38);
  }
  ctx.restore();
}

export function unfurl(ctx: Brush, shot: SeaShot) {
  if (shot.beat<8.34 || shot.beat>22.85) return;
  for(let i=hinges.length-1;i>=0;i--) vane(ctx,shot,hinges[i]);
}
