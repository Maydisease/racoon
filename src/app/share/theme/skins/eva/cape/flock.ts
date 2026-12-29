import {paperPlane} from '../letter';
import {Brush,ease,mix,randomStream,tau} from '../tram/art';

type Pass='behind'|'front';
// Seconds since departure, paper coordinates, projected wing size and bank.
type Knot=readonly [number,number,number,number,number];
type Wave=readonly [first:number,span:number,count:number];

interface Glider {
  departure:number;
  phase:number;
  speed:number;
  depth:number;
  lift:number;
  cross:number;
  marked:boolean;
  reply:number;
}
interface Flight {
  pass:Pass;
  knots:Knot[];
  wing:Glider[];
  first:number;
  last:number;
  direction:number;
  fromSlot:boolean;
  toSlot:boolean;
  spread:number;
}
interface Wing {
  x:number;
  y:number;
  size:number;
  angle:number;
  yaw:number;
  bank:number;
  alpha:number;
  marked:boolean;
  reply:number;
}

const slotX=1250,slotY=471;
const slot=(p:Knot)=>p[1]===slotX&&p[2]===slotY;

/** Each small group leaves in its own gust. The neighbouring sheets inherit
 * that gust at slightly different times, without a particle simulation or
 * mutable clock. Scrubbing the story therefore returns the same formation. */
function flight(pass:Pass,seed:number,spread:number,waves:Wave[],knots:Knot[]):Flight {
  const rand=randomStream(seed);
  const wing:Glider[]=[];
  const start=knots[0],end=knots[knots.length-1];
  let first=Infinity,last=-Infinity;
  for(const [time,span,n] of waves){
    const crosswind=(rand()-.5)*.79;
    for(let i=0;i<n;i++){
      const solo=spread===0;
      const departure=time+span*(i+.8*rand())/n;
      const speed=solo?1:.974+rand()*.055+(.5-i/n)*.044;
      const grain=rand();
      wing.push({
        departure,speed,phase:rand()*tau,
        depth:solo?1:.754+rand()*.517,
        lift:crosswind+((i*.61803399+rand()*.27)%1-.5)*1.94,
        cross:rand()*2-1,
        marked:solo||grain>.75,reply:!solo&&grain<.69?1:0,
      });
      first=Math.min(first,departure);
      last=Math.max(last,departure+end[0]/speed);
    }
  }
  return {pass,knots,wing,first,last,direction:Math.sign(end[1]-start[1]),
    fromSlot:slot(start),toSlot:slot(end),spread};
}

// The long rising diagonal over the headland. Two shallow currents gather
// above the first throw. A closer sheet rolls to reveal its strips of orange tape.
const updraft=[
  flight('behind',35590,69,[[.15,1.42,7],[1.64,2.29,13],[4.53,1.75,9]],[
    [0,-132,581,18,.37],[1.4,128,516,22,.59],[3.2,397,422,26,.46],
    [5.1,701,324,21,.32],[7.3,1085,226,17,.62],[10.7,1771,180,14,.46],
  ]),
  flight('behind',17825,57,[[.59,1.9,7],[2.76,2.42,13]],[
    [0,-152,422,17,-.49],[2.4,260,325,23,-.23],[4.4,581,260,19,.56],
    [7.2,1034,211,14,.41],[10.2,1767,114,14,.73],
  ]),
  flight('front',17833,71,[[1.94,1.61,5],[4.01,1.74,6],[6.77,1.62,4]],[
    [0,-259,670,57,.72],[1.1,115,543,68,.81],[2.9,556,357,53,.39],
    [5.1,1037,259,34,.49],[7.8,1794,233,20,.68],
  ]),
  flight('front',3131,0,[[3.69,0,1]],[
    [0,-345,704,117,-.23],[.99,97,578,147,-.7],[2.02,483,458,119,-.41],
    [3.8,966,311,65,.68],[5.41,1411,171,42,.58],[6.6,1864,78,32,.27],
  ]),
];

// The travelling camera overtakes the lower flights. In the distance the
// papers vanish behind the steel arch. A separate line banks into its slot.
const crossing=[
  flight('behind',55314,63,[[5.52,2.7,10],[8.76,2.16,8],[12.46,2.72,11]],[
    [0,-200,326,19,.48],[2.7,346,387,24,.68],[4.9,814,331,20,-.43],
    [7.6,1272,226,17,-.67],[10.6,1780,206,16,-.41],
  ]),
  flight('behind',107427,58,[[6.21,2.62,7],[10.18,2.31,6],[13.1,1.16,5]],[
    [0,-180,587,36,-.47],[2.18,309,532,25,.53],[4.59,771,430,21,.76],
    [6.28,1064,329,18,.62],[9.32,1739,34,14,.32],
  ]),
  flight('front',28967,94,[[7.02,1.9,4],[9.92,1.19,4],[11.93,1.65,6]],[
    [0,-288,545,96,.86],[1.39,131,528,76,.53],[3.21,633,418,52,.29],
    [5.48,1090,261,33,-.57],[8.2,1813,181,22,-.64],
  ]),
  flight('front',3227,0,[[9.21,0,1]],[
    [0,-389,726,116,.69],[1.16,108,724,172,.95],[2.21,747,565,193,.46],
    [3.05,1264,349,126,-.58],[4.41,1928,246,64,-.39],
  ]),
  flight('front',3259,83,[[11.52,1.51,5],[14.22,1.66,5]],[
    [0,-211,234,57,.37],[1.61,188,275,47,.62],[3.23,594,426,31,.78],
    [4.51,918,511,24,.41],[5.81,1131,498,17,-.42],[6.93,1250,471,13,-.54],
  ]),
  flight('front',100125,39,[[14.3,2.06,7]],[
    [0,-191,523,39,.53],[2.32,381,515,33,.31],[4,802,457,23,-.33],
    [5.64,1081,442,15,.24],[7.02,1250,471,12,.47],
  ]),
];

// A single folded sheet clears the opening before the two extended banks of
// replies. The outer flight passes behind the armour and reappears above it.
const replies=[
  flight('front',3301,0,[[23.17,0,1]],[
    [0,1250,471,16,.63],[1.21,1031,493,38,.4],[2.24,742,417,69,-.65],
    [3.29,408,290,117,-.87],[4.29,-51,193,169,.38],[4.89,-487,174,199,.81],
  ]),
  flight('behind',59090,55,[[23.64,1.7,9],[25.68,3.31,19],[29.21,2.56,8]],[
    [0,1250,471,14,.49],[1.47,1325,310,14,.83],[2.84,1169,184,17,.64],
    [4.71,834,149,19,.36],[6.75,431,180,17,-.34],[9.5,-171,76,15,-.64],
  ]),
  flight('front',92817,74,[[23.79,1.66,9],[25.83,2.41,14],[28.67,2.38,12],[31.41,1.24,5]],[
    [0,1250,471,14,.51],[1.01,1108,446,20,.24],[2.77,827,315,27,.62],
    [4.14,535,226,32,.88],[5.66,151,213,29,.46],[7.02,-234,242,24,-.45],
  ]),
  flight('front',84239,58,[[24.07,1.18,6],[25.57,1.53,9],[27.69,2.81,11],[31.17,1.73,6]],[
    [0,1250,471,13,-.48],[1.26,1069,513,21,-.67],[2.85,810,489,31,-.27],
    [4.2,502,368,44,.49],[5.56,89,348,57,.69],[6.59,-253,402,68,.43],
  ]),
  flight('front',70160,38,[[24.64,1.25,3],[26.49,1.63,5],[29.42,1.96,4]],[
    [0,1250,471,12,.44],[1.78,980,507,28,.72],[3.1,683,534,51,.41],
    [4.19,331,639,74,-.58],[5.37,-384,939,143,-.77],
  ]),
  flight('front',3347,0,[[26.63,0,1]],[
    [0,1250,471,15,.4],[1.51,1047,490,29,.68],[3.15,761,437,65,.99],
    [4.27,474,498,135,.46],[4.99,52,702,218,-.55],[5.57,-573,1027,279,-.95],
  ]),
  flight('front',3359,0,[[29.45,0,1]],[
    [0,1250,471,13,-.41],[1.46,1021,476,36,-.84],[2.59,742,386,83,-.91],
    [3.78,218,121,159,.65],[4.51,-400,-147,197,.97],
  ]),
];

// From the port towards the town. The camera slips in among the nearest
// wings, then the long ranks of smaller letters carry on towards the hills.
const homeward=[
  flight('behind',113134,67,[[31.59,2.1,12],[34.32,1.91,11],[36.84,1.78,7]],[
    [0,1780,479,25,-.38],[1.77,1340,312,29,-.71],[3.36,942,246,21,-.42],
    [5.29,451,274,15,.49],[8.06,-163,345,12,.39],
  ]),
  flight('front',46936,86,[[33.03,1.56,6],[34.93,2.79,7],[37.74,.81,3]],[
    [0,1897,229,103,.53],[1.74,1266,325,82,.88],[3.34,816,386,53,.33],
    [5.12,309,318,33,-.62],[7.53,-277,181,23,-.51],
  ]),
  flight('front',3433,0,[[34.23,0,1]],[
    [0,1963,736,169,-.63],[1.15,1411,604,231,-.78],[2.39,799,416,178,-.37],
    [3.67,321,273,91,.49],[5.1,-371,129,58,.89],
  ]),
  flight('front',3449,0,[[37.37,0,1]],[
    [0,1942,192,118,.51],[1.11,1402,232,153,.82],[1.74,1036,286,163,.33],
    [2.33,685,369,183,-1.86],[2.88,337,490,222,-4.67],
    [3.36,16,630,251,-5.59],[3.97,-616,871,276,-5.94],
  ]),
];

// Looking back at the children: the upper half of the frame carries the
// last little group. The final wing grows into the foreground and leaves
// the cape clear for the cut. None of these sheets is a screen-space glint.
const farewell=[
  flight('behind',77676,62,[[40.91,1.69,9],[42.64,1.29,8]],[
    [0,-182,392,15,.61],[1.62,324,333,21,.79],[3.39,910,192,23,.53],
    [5.08,1780,78,27,.38],
  ]),
  flight('front',84427,70,[[41.81,1.36,4],[43.57,1.24,5]],[
    [0,-214,535,25,.36],[1.81,453,353,39,.61],[3.47,984,245,63,.88],
    [4.73,1908,181,91,-.54],
  ]),
  flight('front',3529,0,[[42.61,0,1]],[
    [0,-234,429,41,-.44],[2.28,439,282,67,-.59],[3.73,904,198,104,.43],
    [5.04,1541,136,163,.78],[5.76,2047,-91,206,.37],
  ]),
  flight('front',3533,0,[[44.23,0,1]],[
    [0,-243,470,43,.47],[1.83,261,454,66,.91],[3.26,677,334,123,.63],
    [4.36,1121,280,197,-.43],[5.03,1648,203,291,-.68],[5.5,2330,24,361,-.32],
  ]),
];
const flights=[...updraft,...crossing,...replies,...homeward,...farewell];

/** Interpolate position, apparent size and banking continuously. The local
 * derivative sets the nose, so neither slope nor speed steps at a key. */
function project(row:Flight,g:Glider,t:number):Wing|undefined {
  const age=(t-g.departure)*g.speed;
  const keys=row.knots;
  const end=keys[keys.length-1][0];
  if(age<0||age>end)return;
  let i=0;
  while(i<keys.length-2&&age>keys[i+1][0])i++;
  const a=keys[i],b=keys[i+1],p=keys[Math.max(0,i-1)],q=keys[Math.min(i+2,keys.length-1)];
  const dt=b[0]-a[0];
  const u=(age-a[0])/dt,v=1-u;
  const inScale=dt/(b[0]-p[0]),outScale=dt/(q[0]-a[0]);
  const value=(j:number)=>a[j]*v*v*(1+2*u)+b[j]*u*u*(1+2*v)
    +u*v*(v*(b[j]-p[j])*inScale-u*(q[j]-a[j])*outScale);
  const rate=(j:number)=>(6*u*v*(b[j]-a[j])
    +v*(1-3*u)*(b[j]-p[j])*inScale+u*(3*u-2)*(q[j]-a[j])*outScale)/dt;
  const fan=row.fromSlot?ease(0,2.23,age):row.toSlot?ease(0,3.17,end-age):1;
  const s=value(3),vx=rate(1),vy=rate(2),vs=rate(3);
  const wind=1.12*t-value(1)*.0049+g.cross*.37;
  const gust=Math.sin(wind),hover=Math.sin(2.71*t+g.phase);
  const vertical=g.lift+.22*gust+.09*hover;
  const x=value(1)+row.spread*fan*(.51*g.cross+.07*Math.sin(age+g.phase));
  const y=value(2)+row.spread*fan*vertical;
  const apparent=s*mix(1,g.depth,fan);
  const size=Math.max(10.21,apparent+4.7*fan*(1-ease(32,76,apparent)));
  const d=row.direction;
  const drift=.22*(1.12-.0049*vx)*Math.cos(wind)+.244*Math.cos(2.71*t+g.phase);
  const angle=Math.atan2(d*(vy+.56*drift*row.spread*fan),Math.max(39,d*vx))+.043*hover+.026*gust;
  const depth=Math.atan2(-487*vs/s,Math.hypot(vx,vy));
  const yaw=(d<0?Math.PI:0)+d*(.94*depth+.113*g.cross+.073*gust);
  const bank=value(4)+.17*Math.sin(t*2.26+g.phase)+.112*Math.sin(t*3.81+g.phase*2)+.082*gust;
  const appear=ease(0,.136,age),disappear=ease(0,.158,end-age);
  return {x,y,size,angle,yaw,bank,alpha:appear*disappear*(.87+.13*ease(10,34,size)),
    marked:g.marked,reply:g.reply};
}

/** The fifty-second flight from the children to the arch and back. Call
 * behind before painting the armour and front afterwards. In unframed
 * views pass (1250,471,1). Coordinates follow the arch's letter opening. */
export function flock(ctx:Brush,t:number,cx=slotX,cy=slotY,zoom=1,pass:Pass='front') {
  if(t<0||t>50||zoom<=0)return;
  const wings:Wing[]=[];
  for(const row of flights) {
    if(row.pass!==pass||t<row.first||t>row.last)continue;
    for(const g of row.wing){
      const wing=project(row,g,t);
      if(wing&&wing.alpha>.001)wings.push(wing);
    }
  }
  wings.sort((a,b)=>a.size-b.size);
  const opacity=ctx.globalAlpha;
  ctx.save();
  ctx.translate(cx,cy);ctx.scale(zoom,zoom);ctx.translate(-slotX,-slotY);
  for(const w of wings){
    ctx.globalAlpha=opacity*w.alpha;
    // Only the hero letter carries the children's drawing. The same model
    // renders plain orange wings up to its close-detail threshold, so keep
    // those sheets at that template size and scale the paper for the camera.
    if(w.reply&&w.size>39){
      ctx.save();ctx.translate(w.x,w.y);ctx.scale(w.size/39,w.size/39);
      paperPlane(ctx,0,0,39,w.angle,w.bank,w.yaw,false,1);
      ctx.restore();
    }else{
      paperPlane(ctx,w.x,w.y,w.size,w.angle,w.bank,w.yaw,w.marked,w.reply);
    }
  }
  ctx.restore();
}
