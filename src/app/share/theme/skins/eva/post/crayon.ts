import {crop,Brush} from '../../../scenery/paint';
import {kit,Kit,tau,unit} from '../tram/art';
import type {Point} from '../../../scenery/lens';

const blue='#293867',vermillion='#e84224',sky='#3680bf',gold='#ffa021';
function box(b:Kit) {
  function wax(color:string,width:number,xy:number[]) {
    b.line(xy,color+'d3',width*.82);
    for(let n=0;n<4;n++) {
      const p=xy.map(x=>x+(b.rand()-.5)*width*.83);
      b.line(p,color+(n===0?'95':'70'),width*(.22+b.rand()*.24));
    }
    const q=new Path2D();
    for(let i=2;i<xy.length;i+=2) {
      const x=xy[i-2],y=xy[i-1],dx=xy[i]-x,dy=xy[i+1]-y;
      const count=Math.floor(1+Math.hypot(dx,dy)*.56);
      for(let j=0;j<count;j++) {
        const s=b.rand();
        const u=x+s*dx+(b.rand()-.5)*width*1.72,v=y+s*dy+(b.rand()-.5)*width*1.72;
        q.moveTo(u,v);q.lineTo(u+1.27,v+.52);
      }
    }
    b.line(q,color+'b5',.69);
  }
  function circle(x:number,y:number,r:number,color=blue,w=3) {
    const points:number[]=[];
    for(let i=0;i<=19;i++) {
      const a=i*tau/19;
      points.push(x+r*Math.cos(a)+b.rand()-.5,y+r*Math.sin(a)+b.rand()-.5);
    }
    wax(color,w,points);
  }
  function human(x:number,y:number,h:number,shirt:string,arm:number,braid=false) {
    b.ctx.save();b.ctx.translate(x,y);
    const z=h/85;b.ctx.scale(z,z);
    circle(0,-68,14,blue,3.2);
    wax(blue,4,[-14,-72,-9,-80,-10,-76,-3,-83,1,-77,5,-83,8,-78,11,-78,14,-70]);
    if(braid) wax(blue,3,[13,-75,21,-81,25,-72,19,-67,26,-62,22,-69,23,-58]);
    wax(blue,2.3,[-5,-69,-5,-67]);wax(blue,2.3,[5,-69,5,-67]);
    wax(blue,1.69,[-4,-63,0,-61,6,-64]);
    wax(blue,3.31,[0,-53,-1,-20,-15,1,-1,-21,16,-1]);
    wax(blue,3.11,[-27,arm,-1,-47,26,-51,32,-58]);
    wax(shirt,5.43,[-12,-45,1,-51,14,-46,-9,-38,11,-40,-7,-34,8,-34,-8,-26,10,-29,1,-23]);
    b.ctx.restore();
  }
  function beam(x:number,y:number,r:number) {
    circle(x,y,r,vermillion,3.6);
    wax(gold,4,[x-r*.69,y,x,y-r*.53,x-r*.38,y+r*.39,x+r*.6,y-r*.28,x+r*.48,y+r*.23,x,y+r*.61]);
    for(let i=0;i<11;i++){
      const a=i*tau/11;
      wax(gold,3.11,[x+Math.cos(a)*(r+4),y+Math.sin(a)*(r+4),
        x+Math.cos(a)*(r+11+b.rand()*8),y+Math.sin(a)*(r+11+b.rand()*8)]);
    }
  }
  return {wax,circle,human,beam};
}

function towerAndHome(b:Kit,x:number,y:number,s=1) {
  const {wax,beam}=box(b);
  b.ctx.save();b.ctx.translate(x,y);b.ctx.scale(s,s);
  wax(blue,3.75,[-76,-7,-79,-54,-16,-53,-14,-8]);
  wax(vermillion,4.91,[-88,-53,-47,-88,-8,-55,-47,-84,-73,-54,-51,-70,-65,-56,-43,-68,-32,-58,-43,-73,-25,-59,-48,-63]);
  wax(vermillion,3.27,[-43,-8,-43,-35,-30,-34,-30,-8,-36,-28,-39,-10]);
  wax(sky,3.8,[-66,-34,-54,-34,-53,-23,-66,-22,-64,-34,-54,-25]);
  wax(blue,4,[7,-6,18,-121,47,-119,55,-5,5,-6]);
  wax(vermillion,5.73,[15,-53,47,-55,17,-59,46,-64,20,-68,42,-70,16,-72]);
  wax(blue,3.2,[12,-122,7,-127,55,-128,51,-118,40,-122,43,-146,17,-144,17,-126]);
  wax(vermillion,3.65,[9,-144,29,-161,52,-146,21,-146,25,-155,30,-151,42,-147]);
  wax(blue,2.5,[31,-153,32,-174,41,-174,35,-166]);
  beam(29,-134,5);
  wax('#3e7666',4.22,[-110,0,-91,-3,-50,-4,-18,-2,18,-3,66,-4,84,2,74,8]);
  for(let j=0;j<3;j++) {
    const line:number[]=[];
    for(let i=0;i<22;i++) line.push(-116+9*i+j*6,10+j*11+b.rand()*4+Math.sin(i)*3);
    wax(j%2?sky:'#488aa5',2.23,line);
  }
  b.ctx.restore();
}

interface Stroke {ink:string; width:number; path:number[]}
const strokes:Stroke[]=[];
for(let j=0;j<12;j++){
  const x=108+j*9,y=43+10*Math.sin(j*.62);
  strokes.push({ink:blue,width:2.23,path:[x,y,x+2,y+1]});
}
strokes.push(
  {ink:blue,width:3,path:[224,51,307,23,260,72,249,56,223,51,252,52,305,24]},
  {ink:vermillion,width:3.1,path:[226,51,293,29,242,50,258,45]},
);

/** A single stroke list feeds both the child's crayon tip and the paper
 * that eventually folds into wings. Advance by distance, so a long edge
 * takes longer than the tiny returning strokes on the tail. */
export function drawReply(c:Brush,n:number,progress:number):Point {
  const {wax}=box(kit(c,117482));
  let tip:Point=[108,43];
  for(let i=0;i<=n;i++){
    const {ink,width,path}=strokes[i];
    if(i<n||progress>=1) {
      wax(ink,width,path);
      tip=[path[path.length-2],path[path.length-1]];
      continue;
    }
    const distances:number[]=[];
    let length=0;
    for(let j=2;j<path.length;j+=2){
      length+=Math.hypot(path[j]-path[j-2],path[j+1]-path[j-1]);
      distances.push(length);
    }
    const end=length*unit(progress);
    let j=0;
    while(j<distances.length-1&&end>distances[j])j++;
    const start=j?distances[j-1]:0,k=(end-start)/(distances[j]-start);
    const a=path[2*j],b=path[2*j+1];
    tip=[a+(path[2*j+2]-a)*k,b+(path[2*j+3]-b)*k];
    if(end>.001)wax(ink,width,[...path.slice(0,2*j+2),...tip]);
  }
  return tip;
}

function picture(ctx:Brush,kind:'route'|'reply'|'draft'|'childhood') {
  const b=kit(ctx,186);
  const {wax,beam,circle,human}=box(b);
  const {rect,line,fill,stipple}=b;
  rect(-2,-2,464,304,b.wash(0,0,410,290,'#fdecce','#fffadf','#fff8e9','#f5dcae'));
  // The stripe is visible even in the long shots. It winds up on the
  // narrow reverse side of the dart, just beside the pilot's fingers.
  rect(-1,-1,34,304,'#e94a24');
  rect(18,-1,6,304,'#ffbd51');
  rect(40,-1,4,304,'#e34b21');
  for(let i=0;i<4;i++) stipple(0,0,460,300,5800,i%2?'#99644e25':'#ffffff8a',i%2?.91:1.35,-.16);
  if(kind==='route') {
    beam(62,51,13);
    towerAndHome(b,337,197,.84);
    human(424,199,56,'#f3890c',-61,true);
    human(105,228,74,vermillion,-62);
    human(158,229,105,sky,-44);
    wax(blue,2.74,[130,179,135,174,138,176]);
    wax('#38836c',4.41,[49,234,89,228,125,233,167,229,214,236,207,244]);
    for(let j=0;j<3;j++) {
      const y=248+j*8;
      wax(sky,2.82,[68+j*14,y,84+j*22,y-1,123+j*17,y+2,163+j*23,y-2,175+j*17,y]);
    }
    for(let i=0;i<22;i++) {
      const u=i/22;
      const x=126+151*u,y=141-79*Math.sin(Math.PI*u)-41*u;
      if(i>12&&i<17) continue;
      wax('#cd4822',3.52,[x,y,x+2.4,y-2.5*Math.cos(Math.PI*u)]);
    }
    b.ctx.save();b.ctx.translate(228,37);b.ctx.rotate(.32);
    fill([-31,-12,36,0,-28,16,-18,3],'#fff6db');
    wax(blue,3,[-31,-12,36,0,-28,16,-18,3,-30,-11]);
    wax(vermillion,3.11,[-28,-10,23,0,-17,2,7,0,-23,-6]);
    wax(blue,1.85,[-17,3,34,0,-12,7,-9,10]);
    b.ctx.restore();
    wax(vermillion,2.84,[266,89,281,104,262,105]);
    // Loose hand-drawn postmark with a face peeking through the stamp.
    b.ctx.save();b.ctx.translate(348,252);b.ctx.rotate(-.09);
    circle(0,0,21,blue,1.52);circle(0,0,17,blue,1.21);
    wax(blue,1.5,[-12,-5,12,-6,10,7,-9,7,-11,-5,0,2,11,-6]);
    for(let j=0;j<4;j++) wax(blue,1.32,[20,-8+5*j,27,-10+5*j,37,-8+5*j,54,-7+5*j,64,-10+5*j]);
    b.ctx.restore();
  } else {
    beam(393,57,24);
    towerAndHome(b,142,222,.91);
    human(278,219,kind==='childhood'?77:117,vermillion,-59);
    human(337,221,kind==='childhood'?126:93,kind==='childhood'?sky:'#ed9118',-58,kind!=='childhood');
    wax('#3a7366',5,[219,227,304,224,343,230,413,226]);
    wax(sky,4,[246,249,307,248,333,252,373,246]);
    if(kind==='reply') drawReply(ctx,13,1);
  }
  for(const y of [0,300]) {
    for(const x of [98,310]) {
      line([460,150,x,y],'#ad613541',.71);
      line([460,151,x,y+1.3],'#fffef5bc',1.26);
    }
  }
  for(const y of [95,205]) line([0,y,460,150],'#a7714e64',.94);
  line([0,150,460,150],'#c79a6881',1);
  line([0,151,460,151],'#fffce6dd',1.66);
}
export const mapCel=crop(ctx=>picture(ctx,'route'),[0,0,460,300],3.55);
export const draftCel=crop(ctx=>picture(ctx,'draft'),[0,0,460,300],3.19);
export const replyCel=crop(ctx=>picture(ctx,'reply'),[0,0,460,300],3.19);
export const memoryCel=crop(ctx=>picture(ctx,'childhood'),[0,0,460,300],3.06);
