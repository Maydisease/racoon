import type {Brush} from '../../scenery/paint';
import {ease, unit} from '../../scenery/direction';
import {spanOffset} from '../../scenery/stage';
import {catchTime, contact, release, seaShot, SeaShot} from './direction';

type Point = readonly [number, number, number];
type Fold = [number, number];

const nose: Point = [.775,-.058,0];
const keel: Point = [-.305,.153,0];
const hinge: Point = [-.19,-.055,0];

// On the underside, two figures holding hands on the same strip of shore.
// The crayon drawing lives in the plane of the top fold. It briefly faces
// the camera when the reply banks, then turns away as the boy reads it.
function drawing(ctx: Brush, vertex: (p:Point)=>Fold, together=false) {
  let figures = false;
  const at = (x:number,y:number) => {
    // Match the order and the raised outside hands of the two on the pier.
    if (figures) {x=-11.92-x; y=6+(y-6)*.91;}
    return vertex([-x*.01,-.064-y*.0011,y*.01]);
  };
  const pen = (points:number[],ink:string,width=1.02) => {
    ctx.strokeStyle=ink;
    ctx.lineWidth=width*.01;
    ctx.beginPath();
    for(let j=0;j<points.length;j+=2) ctx.lineTo(...at(points[j],points[j+1]));
    ctx.stroke();
  };
  const ring = (x:number,y:number,r:number,ink:string) => {
    const p:number[]=[];
    for(let i=0;i<=11;i++) {
      const a=2*Math.PI*i/11;
      p.push(x+r*Math.cos(a)*(1+.08*Math.sin(7*a)),y+r*Math.sin(a));
    }
    pen(p,ink,1.13);
  };
  ctx.save();
  ctx.lineCap='round';
  const ink = '#293169', red = '#ed4922';
  // The tiny house outlined in the same blue as the far skyline.
  pen([-34,7,-33,12,-26,12,-26.2,7.4,-32.7,7,-32.8,11],ink);
  pen([-35.2,11.9,-30.5,16.4,-24.6,12,-31.1,15.9,-33.4,12.8,-27.4,13.3],red);
  pen([-30.1,7.6,-30.1,10.4,-28.8,10.1,-28.8,7.4],ink,.67);
  pen([-38,6.8,-30,6,-13,6.7,-16.3,6.1,-4.3,6.8,9.6,6.2,15,7.2],'#54867a',.89);
  pen([-33,4.8,-23.2,5.1,-26.7,4.7,-19.3,4.9,-6,4.4,-1,4.7],'#4886ae',.67);
  // One small hand reaching up to one tall hand.
  figures = true;
  ring(-13.4,16.9,2.73,ink);
  pen([-16.3,17.4,-14.5,19.8,-14.3,18.6,-13.1,20.5,-12.9,18.9,-10.9,19.5,-10.5,17.9],ink);
  pen([-13.6,14.1,-14.1,10.3,-16.1,7.4,-14.3,10.4,-11.9,7],ink);
  pen([-18.2,14.6,-16.1,12.9,-13.3,13.5,-10.3,12.2,-6.9,14.7],ink,1.23);
  pen([-16,14.1,-12,13.6,-14.4,11.3,-13.1,13,-12,10.8, -15.2,11.1],together?'#ef9415':red,1.28);
  if(together){
    pen([-15.9,18.2,-18.6,19.4,-18.1,17.8,-19.6,16.7,-18.2,15.2],ink,1.14);
    pen([-15.4,13.6,-16.6,9.7,-11.5,9.9,-12,13.5,-14.2,9.8],'#ef9415',1.14);
  }
  ring(.5,23,3.37,ink);
  pen([-2.9,24.6,-.8,26.9,-.6,25.7,.8,27.3,2.2,25.6,2.7,26.6,4,23.9],ink,1.22);
  pen([.3,20,.9,12.1,-2.7,6.8,.63,12.6,3.9,6.9],ink,1.23);
  pen([-6.9,14.7,-3.4,16.3,-.1,19,4,18.5,6.6,22.1],ink,1.23);
  pen([-1,18.7,-.9,13,2.6,14,.45,18.3,.8,14.4,2.9,17.7],together?red:'#3279b0',1.38);
  figures = false;
  ring(11,26.6,2.74,'#ff7721');
  pen([9.7,26.8,12.4,27.2,10.3,25.4,11.6,25.9], '#f9a10c',1.61);
  for(let i=0;i<8;i++) {
    const a=.82*i;
    pen([11+4.07*Math.cos(a),26.6+4*Math.sin(a),11+5.7*Math.cos(a),26.6+5.7*Math.sin(a)],'#f37516',.88);
  }
  ctx.restore();
}

/** A folded sheet in local coordinates, with a deep keel to grip. Positive
 * z is towards the viewer. The visible side of the paper changes as it banks. */
export function paperPlane(ctx: Brush, x: number, y: number, size: number,
                           heading: number, roll: number, yaw: number, marked: boolean, reply = 0, together=false) {
  const cr = Math.cos(roll), sr = Math.sin(roll), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const vertex = ([u,v,w]: Point): Fold => {
    const h = (v-.09)*cr-w*sr;
    const depth = (v-.09)*sr + w*cr;
    const f = 5.6/(5.6+u*sy-depth*cy);
    return [(u*cy+depth*sy)*f,h*f];
  };
  const tip = vertex(nose), fold = vertex(hinge);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(heading);
  ctx.scale(size,size);
  ctx.lineJoin='round';
  const edge = .77/size+.0051;
  const patch = (corners: Fold[], fill: string, line?: string, weight = edge) => {
    ctx.beginPath();
    ctx.moveTo(...corners[0]);
    for (let i=1;i<corners.length;i++) ctx.lineTo(...corners[i]);
    ctx.closePath();
    ctx.fillStyle=fill;
    ctx.fill();
    if(line) {
      ctx.strokeStyle=line;
      ctx.lineWidth=weight;
      ctx.stroke();
    }
  };
  const wing = (side: number) => {
    const root = vertex([-.23,-.067,.047*side]);
    const bend = vertex([-.352,-.093,.267*side]);
    const tail = vertex([-.561,-.117,.534*side]);
    const seam = vertex([-.47,-.118,.431*side]);
    const lit = sr*side<0;
    const vermilion = reply && side<0;
    const wingShade = lit ? '#fffce8' : '#e2e8fa';
    const ridge = lit ? '#ffffff' : '#fffbeb';
    patch([tip,fold,root],side>0?'#736383':'#535178');
    patch([tip,root,bend,tail],wingShade,'#404368',edge);
    if (size<10) return;
    patch([tip,tail,seam],ridge);
    if (vermilion) {
      ctx.save();
      ctx.globalAlpha *= reply;
      patch([tip,root,bend,tail],lit?'#ff5b1d':'#b6221d');
      patch([tip,tail,seam],'#ffae36');
      ctx.restore();
    }
    patch([tip,root,vertex([-.269,-.078,.102*side])],reply>.5 && side<0?'#9c1a27':lit?'#e1c8af':'#919fc7');
    if(marked) {
      ctx.save();
      ctx.beginPath();
      for(const p of [tip,root,bend,tail]) ctx.lineTo(...p);
      ctx.closePath();
      ctx.clip();
      // Orange tape is the same colour as the pennants on the seawall.
      const mark = (a: number, b: number) => {
        const v = -.12 + .20*(a+.519);
        const w = .517 - .42*(a+.54);
        return vertex([a,v+.026*b,(w-.369*b)*side]);
      };
      patch([mark(-.339,.016),mark(-.239,.016),mark(-.177,.69),mark(-.27,.69)],
        reply>.5 && side<0?'#fff0bf':lit?'#ff651f':'#dc4618');
      patch([mark(-.218,.013),mark(-.194,.013),mark(-.131,.69),mark(-.155,.69)],'#ffad36');
      ctx.restore();
    }
    if(size<26) return;
    patch([tip,seam,vertex([-.469,-.12,.416*side])],'#b99a8cb5');
    patch([vertex([-.158,-.092,.293*side]),vertex([.326,-.08,.125*side]),tip],
      reply>.5 && side<0?'#ffb2268c':'#fffdf8c9');
    if (reply && side>0 && size>39) {
      ctx.save();
      ctx.beginPath();
      for(const p of [tip,root,bend,tail]) ctx.lineTo(...p);
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha *= reply;
      drawing(ctx,vertex,together);
      ctx.restore();
    }
  };
  const facing = cy*cr>0 ? 1 : -1;
  wing(-facing);
  const bottom = vertex(keel);
  patch([tip,fold,bottom], '#828cb3','#403a54');
  patch([tip,vertex([-.247,.125,0]),bottom],'#fbe0bd');
  patch([tip,fold,vertex([-.24,-.03,.025*facing])],'#56648a');
  wing(facing);
  ctx.restore();
}

// Time, x, y, size, pitch, bank and yaw. Cubic interpolation preserves
// velocity across the turns, including the much closer return pass.
type Key = [number, number, number, number, number, number, number];
function follow(beat: number, path: Key[]) {
  let i=0;
  while (i<path.length-2 && beat>path[i+1][0]) i++;
  const a=path[i], b=path[i+1], left=path[Math.max(0,i-1)], right=path[Math.min(path.length-1,i+2)];
  const length = b[0]-a[0];
  const u = unit((beat-a[0])/length), v = 1-u;
  const at = (j:number) => {
    const before = (b[j]-left[j])/(b[0]-left[0]);
    const after = (right[j]-a[j])/(right[0]-a[0]);
    return (1+2*u)*v*v*a[j] + (1+2*v)*u*u*b[j] + length*u*v*(v*before-u*after);
  };
  const reply = beat>contact ? 1 : 0;
  const opacity = reply ? ease(path[0][0],path[0][0]+.13,beat) : 1-ease(contact-.12,contact,beat);
  return {x:at(1),y:at(2),size:at(3),heading:at(4),roll:at(5),yaw:at(6),reply,opacity};
}

/** Evaluate the whole arc with the same framing as the hand at either end.
 * This also keeps a resize during the return flight continuous. */
export function letterPose(shot: SeaShot) {
  const {seconds,beat,extra,hand,near,pitch,headroom,safe} = shot;
  const lap = seconds-beat;
  const wide = (x:number) => x+spanOffset(x,extra);
  // Bank before the right corner of the recovery form. The shorter
  // unlock form and the unobstructed gallery keep the lower flight path.
  const clearance = safe?.bottom ? 44*(1-ease(288,384,safe.top)) + 19*unit(-extra/220) : 0;
  if(beat<=release || beat>=catchTime) {
    // After catching the reply he holds it up to the light and turns it
    // around in his fingers. The closing pose is also the next opening.
    const turn = beat<=release ? 0 : 1-ease(22.14,23.88,beat);
    const bank = .55+.138*Math.sin(seconds*3.11)-.31*shot.link;
    const catchAngle = beat>=catchTime ? 1.03*(1-ease(catchTime,22.14,beat)) : 0;
    return {x:hand[0],y:hand[1],size:27.9*near[0],heading:pitch-catchAngle,roll:bank,yaw:.08+turn*Math.PI,
      reply:ease(.36,.63,turn),opacity:1};
  } else if(beat<=contact) {
    const opening = seaShot(lap+release,extra,safe);
    const dock = seaShot(lap+contact,extra,safe).dock;
    return follow(beat, [
      [release,...opening.hand,27.9*opening.near[0],opening.pitch,.55+.138*Math.sin((lap+release)*3.11),.08],
      [1.79,497,552,51,-1.22,.49,-.8],
      [2.25,447,389,78,-1.94,1.04,-.96],
      [2.64,431,269,93,-1.02,1.33,-.51],
      [3.31,wide(604),151-.34*headroom,114,-.23,.87,.16],
      [4.13,wide(925),164-.44*headroom,73,.25,-.65,.38],
      [4.88,1113+extra,301-clearance,41,.91,-.87,.2],
      [contact,...dock,13.2,.48,.29,.14],
    ]);
  } else if(beat>=15.42) {
    const dock = seaShot(lap+15.42,extra,safe).dock;
    const closing = seaShot(lap+catchTime,extra,safe);
    // The drawing is on the port wing. Leave room for the nose to turn
    // past the viewer even when the window is taller than it is wide.
    const inset = Math.max(0,(safe?.crop ?? 0)-151);
    return follow(beat,[
      [15.42,...dock,16,-.35,.4,3.33],
      [15.82,1129+extra,375-1.18*headroom-clearance,43,.24,.82,3.51],
      [16.43,wide(869),273-headroom-.81*clearance,76,.38,1.07,3.33],
      [17.23,wide(668),198-.55*headroom,98,.09,.44,3.04],
      [17.94,449+.47*inset,219-.4*inset,163,-.27,1.09,3.05],
      [18.53,382+.87*inset,249-.39*inset,218,-.095,1.437,3.22],
      [19.07,345+inset,270-.35*inset,211,-.137,1.251,3.01],
      [19.59,282+inset,359-.24*inset,154,-1.68,.49,2.74],
      [20.04,378+.71*inset,449,124,-2.42,-.59,3.44],
      [20.63,482+.17*inset,534,73,-1.99,.39,3.91],
      [catchTime,...closing.hand,27.9*closing.near[0],closing.pitch-1.03,.55+.138*Math.sin((lap+catchTime)*3.11),Math.PI+.08],
    ]);
  }
  return undefined; // Inside the dark hangar.
}

export function letter(ctx: Brush, shot: SeaShot) {
  const plane=letterPose(shot);
  if (!plane || plane.opacity<=0) return;
  const {x,y,size,heading,roll,yaw,reply,opacity}=plane;
  ctx.save();
  ctx.globalAlpha*=opacity;
  paperPlane(ctx,x,y,size,heading,roll,yaw,true,reply);
  ctx.restore();
}
