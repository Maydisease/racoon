import {ink,Pen,V} from '../hearth/brush';
import {bead} from '../airway/brass';

const lay=7.72;
const repeat=lay*12;
let fibres:ReturnType<typeof hemp>|undefined;

/** Five batched paths per run, irrespective of the number of strands.
 * The ridges travel at the same speed as the coloured serving. */
function hemp() {
  const cut=new Path2D(),glint=new Path2D(),twist=new Path2D();
  const thread=new Path2D(),lint=new Path2D();
  for(let i=-14;i<88;i++) {
    const j=(i+24)%12,x=i*lay;
    const k=Math.cos(19.15*j);
    cut.moveTo(x-.47,-7.41);cut.bezierCurveTo(x+.6,-2.1,x+5.68,.71,x+5.31,7.2);
    glint.moveTo(x+1.48,-6.12);glint.quadraticCurveTo(x+2.16,-4.16,x+4,-2.01+.35*k);
    glint.moveTo(x+5.11,-1.24);glint.lineTo(x+5.73,-.61);
    twist.moveTo(x+3.83,-6.9);twist.quadraticCurveTo(x+5,-2.24,x+8.22,1.93);
    twist.moveTo(x+5.93,-5.83);twist.lineTo(x+7.31,-3.91);
    lint.moveTo(x+6.87,1.78);lint.lineTo(x+8.29,6.1);
    if(j===1||j===4||j===9) {
      thread.moveTo(x+1.78,-7.11);
      thread.quadraticCurveTo(x+2.98,-4.53,x+4.27,-2.93);
      thread.moveTo(x+5.39,-.89);thread.lineTo(x+6.19,.44);
      lint.moveTo(x+1.56,-6.76);lint.quadraticCurveTo(x-1.53,-8.17,x-1.93-3*k,-9.76);
    }
    if(j===6||j===11) {
      lint.moveTo(x+5.93,6.73);lint.quadraticCurveTo(x+6.17,9.41,x+9.41+k,10.78);
      thread.moveTo(x+2.16,-6.85);thread.lineTo(x+4.54,-8.49);
    }
  }
  return {cut,glint,twist,thread,lint};
}

/** Three turns of waxed twine over a red tracer. The short tail ducks
 * back under the last turn. It is possible to follow a single knot
 * from above the bell keeper's wrist all the way down to the child. */
function serving(p:Pen,x:number) {
  p.begin(x,0);
  p.shape('M-8-7L-5-9 5-9 9-8Q11-.5 9 8L6 9-7 9Q-10 2-8-7Z',
    p.wash(-10,10,'#913a25','#db682e','#6c1b24','#300e1b'),ink,1.29);
  for(const i of [-1,0,1]) {
    p.begin(i*5,0,1,.09+.047*i);
    p.shape('M-2.56-9Q.1-12 2.77-9L3.1 1 2.11 8Q.71 11-2.37 10L-3.22 3Z',
      p.wash(-10,10,'#88442a','#ffe595','#e69a3d','#a34c24','#431925'),ink,1.19);
    p.stroke('M-1.16-7L-1.49-3M-1.12-1L-1.29.61','#fff4bf',.92);
    p.stroke('M1.11-8L1.58-6M1.64-2L1.46 1M1.37 3L.8 6','#733128',.55);
    p.end();
  }
  p.stroke('M5 4Q6 8 9 8L11 5','#411521',2.56);
  p.stroke('M5 4Q6 8 9 8L11 5','#d76b33',1.07);
  p.end();
}

function eye(p:Pen) {
  const loop='M-4-1C-10 9-18 22-16 36Q-13 50 0 50Q14 50 16 34C18 22 10 10 4-1';
  p.stroke(loop,ink,13.3);
  p.stroke(loop,p.grad(-19,15,17,32,'#3a1d23','#b16a34','#ffcf74','#813b25','#cb803f'),9.4);
  p.stroke('M-5 5Q-17 24-14 36Q-11 46 2 48M10 9Q18 24 17 32M16 34L15 37','#ffd67d',1.73);
  p.stroke('M-6 7L-11 9M-9 13L-15 15M-12 20L-18 21M-13 26L-20 29M-11 34L-19 35M-9 39L-15 42M9 41L14 44M12 35L20 37M12 28L19 30M10 20L18 22M7 13L14 16','#461b20',1.56);
  p.stroke('M-7 8L-10 9M-10 15L-13 16M-12 22L-14 22M-13 28L-16 29M13 30L16 31M14 37L16 38','#ffcd77',.89);
  p.shape('M-8 45Q-1 48 7 45L9 54Q-1 58-10 54Z',p.wash(43,56,'#bf7029','#ffdc78','#7c3723'),ink,1.77);
  bead(p,1,50,3.98);
  p.shape('M-8-10Q-1-12 9-10L10 8Q2 11-10 8Z',p.grad(-9,-9,9,5,'#561325','#b43c24','#6d1721'),ink,1.93);
  p.begin(0,0,1.19,Math.PI/2);serving(p,0);p.end();
}

export function rope(p:Pen,from:V,to:V,width:number,slide:number,swing:number) {
  const length=p.bone(from,to);
  const scale=width/15;
  const run=length/scale-35;
  p.ctx.scale(scale,scale);
  p.fill([0,-7.5,run,-7.5,run,7.5,0,7.5],
    p.wash(-8,8,'#2e171e','#df9850','#be733f','#69372d','#291523'),ink,1.73);
  const braid=fibres??(fibres=hemp());
  p.ctx.save();p.ctx.beginPath();p.ctx.rect(0,-12,run,24);p.ctx.clip();
  p.begin((slide/scale)%repeat,0);
  p.line(braid.cut,'#281222dd',1.88);
  p.line(braid.glint,'#ffc677',1.15);
  p.line(braid.twist,'#763121a8',.66);
  p.line(braid.lint,'#4b201ed6',.69);
  p.line(braid.thread,'#ffe392',.78);
  p.end();p.end();
  for(let a=(slide%94)/scale;a<run-14;a+=94/scale)if(a>7)serving(p,a);
  p.begin(run,0,1,swing-Math.PI/2);eye(p);p.end();
  p.end();
}
