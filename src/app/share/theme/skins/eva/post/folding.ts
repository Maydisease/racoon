import {ease} from '../../../scenery/direction';
import {Brush,Cel} from '../../../scenery/paint';
import {between,Point} from '../../../scenery/lens';
import type {ReelFrame} from '../../../scenery/reel';

type Vector=[number,number,number];
type Rotation=(v:Vector)=>Vector;

export interface Paper {
  /** Centre of the fully open page. 460 × 300, the nose at (460,150). */
  x:number;y:number;
  size:number;
  /** 0 flat, 1 corners in, 2 leading edges, 3 centre crease, 4 wings. */
  fold:number;
  roll?:number;
  pitch?:number;
  yaw?:number;
}

/** Match the two readings. As the last fold opens, push in until the
 * father (158) and the beacon (362) are on opposite sides of the glass.
 * Keep the plane at the top of the sheet above the form. The hand poses
 * are derived from this same sheet after the camera move. */
export function frameLetter(frame:ReelFrame,page:Paper,open:number) {
  const panel=frame.panel;
  if(!panel) return;
  const [,top,width,height]=frame.view;
  const span=panel.right-panel.left;
  const size=Math.min(3.58,width/396,Math.max(2.76,(span+186)/204));
  const x=(panel.left+panel.right)*.5-30*size;
  const y=Math.max(top+134*size, Math.min(top+height*.51,panel.top-70+109*size));
  page.x=between(page.x,x,open);
  page.y=between(page.y,y,open);
  page.size=between(page.size,size,open);
}

const axisX:Vector=[1,0,0],axisY:Vector=[0,1,0],axisZ:Vector=[0,0,1];
function rotation(axis:Vector,radians:number):Rotation {
  const c=Math.cos(radians),s=Math.sin(radians);
  const l=Math.hypot(...axis);
  const a=axis[0]/l,b=axis[1]/l,d=axis[2]/l;
  return ([x,y,z])=>{
    const u=(1-c)*(x*a+y*b+z*d);
    return [x*c+(b*z-y*d)*s+u*a,y*c+(d*x-z*a)*s+u*b,z*c+(a*y-b*x)*s+u*d];
  };
}
const chain=(a:Rotation,b:Rotation):Rotation=>v=>a(b(v));
// The corner doubles back over the second diagonal. A further pair of
// creases is therefore required in the original sheet underneath each
// wing. Subdivide the paper in *unfolded* coordinates, including the ray
// through the two tail corners so no triangles project beyond the page.
const first=Math.PI/4, second=first*.5, third=Math.atan2(55,460);
const rays=[0,third,Math.atan2(150,460),second,first-third,first,first+third,
  first+second,Math.PI/2-third,Math.PI/2];
function projectEdge(a:number):Point {
  return [-Math.min(460,150/Math.tan(a)),Math.min(150,460*Math.tan(a))];
}
const sectors=rays.slice(1).map((end,i)=>{
  let theta=(rays[i]+end)*.5;
  const corner=theta>first;
  if(corner) theta=2*first-theta;
  const dart=theta>second;
  if(dart) theta=2*second-theta;
  return {corner,dart,wing:theta>third,begin:projectEdge(rays[i]),end:projectEdge(end)};
});

/** All folds go through one nose. Each successive rotation is composed
 * in the plane of its parent. Hence both ends of a crease agree in every
 * intermediate pose, including while running backwards to open a reply. */
function geometry(p: Paper) {
  const lens=chain(rotation(axisZ,p.roll??0),chain(rotation(axisY,p.yaw??0),rotation(axisX,p.pitch??0)));
  const nose=lens([230,0,0]);
  const tip:Point=[p.x+nose[0]*p.size,p.y+nose[1]*p.size];
  const faces=[];
  for(const sign of [1,-1]) {
    const f=p.fold;
    const body=chain(lens,rotation(axisX,sign*1.478*ease(2,3,f)));
    const wing=rotation([-460,55*sign,0],sign*1.535*ease(3,4,f));
    const dart=rotation([-Math.cos(second),Math.sin(second)*sign,0],sign*Math.PI*ease(1,2,f));
    const point=rotation([-1,sign,0],sign*Math.PI*ease(0,1,f));
    for(let i=0;i<sectors.length;i++) {
      const sector=sectors[i];
      let plane=body;
      if(sector.wing) plane=chain(plane,wing);
      if(sector.dart) plane=chain(plane,dart);
      if(sector.corner) plane=chain(plane,point);
      const [a,b,c]=plane(axisX),[d,e,g]=plane(axisY);
      const normal=plane(axisZ);
      let depth=0;
      const shape=[[0,0],sector.begin,sector.end].map(([x,y]): Point=>{
        depth+=x*c+y*sign*g;
        return [x+460,150+y*sign];
      });
      depth/=shape.length;
      const at=(x:number,y:number):Point=>[
        tip[0]+p.size*((x-460)*a+(y-150)*d),
        tip[1]+p.size*((x-460)*b+(y-150)*e),
      ];
      faces.push({a,b,d,e,shape,normal,depth,i,sign,at});
    }
  }
  faces.sort((a,b)=>a.depth-b.depth);
  return {tip,faces};
}

export function crease(p:Paper,x:number,y:number):Point {
  const half=y<150?-1:1;
  const d=Math.abs(y-150),k=Math.max(0,460-x);
  const theta=Math.atan2(d,k);
  const index=sectors.findIndex((_,i)=>theta<=rays[i+1]);
  return geometry(p).faces.find(a=>a.i===index&&a.sign===half)!.at(x,y);
}

export function foldSheet(ctx:Brush,cel:Cel,p:Paper) {
  const {tip,faces}=geometry(p);
  // The flat stage is one continuous drawing, with no antialiased seams.
  if(p.fold<.0001) {
    const {a,b,d,e}=faces[0];
    ctx.save();ctx.translate(...tip);ctx.scale(p.size,p.size);
    ctx.transform(a,b,d,e,0,0);
    ctx.drawImage(cel,-460,-150,460,300);
    ctx.strokeStyle='#704740';ctx.lineWidth=1.13;ctx.strokeRect(-460,-150,460,300);
    ctx.restore();
  } else {
    for(const face of faces) {
      const {shape,normal,at,i}=face;
      const area=Math.abs(normal[2]);
      if(area<.0013) continue;
      ctx.save();
      ctx.translate(...tip);
      ctx.scale(p.size,p.size);
      ctx.transform(face.a,face.b,face.d,face.e,0,0);
      ctx.translate(-460,-150);
      ctx.beginPath();
      for(const point of shape) ctx.lineTo(...point);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle='#fff0c9';
      ctx.fillRect(-2,-2,464,304);
      if(normal[2]>0) {
        ctx.drawImage(cel,0,0,460,300);
      } else {
        ctx.fillStyle= sectors[i].dart||sectors[i].corner?'#f06520':'#fff9e2';
        ctx.fillRect(0,0,460,300);
        ctx.fillStyle='#d53613';ctx.fillRect(9,0,17,300);
        ctx.fillStyle='#ffc443';ctx.fillRect(27,0,4,300);
      }
      const dir=normal[2]>0?1:-1;
      const k=Math.min(.48,Math.max(0,.39-.36*dir*(normal[2]-.2*normal[0]-.45*normal[1])));
      ctx.globalAlpha*=k;
      ctx.fillStyle='#333752';ctx.fillRect(-1,-1,462,302);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      for(const [x,y] of shape) ctx.lineTo(...at(x,y));
      ctx.closePath();
      ctx.strokeStyle=area<.29?'#47364dcc':'#97604499';
      ctx.lineWidth=1.14*p.size;
      ctx.stroke();
      ctx.restore();
    }
  }
  return tip;
}
