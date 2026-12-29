import {ease,unit} from '../../../scenery/direction';
import {mix,offset,Pen,pigment,V} from './brush';
import type {Rig} from './figure';

const lash='#230e16';

/** The amber crescent grows around the pupil when the light rises.
 * Both eyes share a pair of reflections, even in the reverse angle. */
function iris(p:Pen,r:Rig,near:boolean,joy:number) {
  const {adult,girl,t,a}=r;
  const side=near?1:-1;
  const glow=unit(r.warmth+.07*r.glow*Math.cos(10.67*t));
  const warmth=pigment('#ae8275','#ffbd5d',glow);
  const ring=adult?'#994722':girl?'#b57031':'#b54e23';
  const dark=adult?'#31171a':girl?'#40231d':'#34131b';
  const surprise=unit(a.surprise??0);
  const pupil=1-.17*glow+.14*surprise;
  // Tiny gaze corrections stay inside the visible limbus at the most
  // oblique turns. An eye follows the light a fraction before the head.
  const drift=.16*Math.sin(t*2.46)+.08*Math.sin(5.03*t+.41);
  const x=side*(2.29+3.08*(a.gaze??.24)+drift);
  const y=-.81-1.89*(a.look??0)+.82*joy+.16*r.breathing;
  p.begin(x,y,adult?.94:girl?1.04:1);
  p.oval(0,0,8.24,10.14,p.wash(-7,8,'#210e15',dark,ring,warmth),'#31121a',1.21);
  p.shape('M-7-1Q-4 6 0 6Q5 6 7-1L6 5Q1 12-5 6Z',p.wash(-1,9,ring,dark,warmth));
  p.oval(0,-1.1,5.51*pupil,7.69*pupil,'#160c14');
  p.shape('M-7-3Q-3-10 5-7Q8-5 8-2Q1-6-7-3Z','#8054695a');
  p.shape('M-6 3Q-4 9 1 8L4 7 2 7Q4 6 6 2.88Q4 9-1 9Q-5 8-6 3Z',warmth);
  p.stroke('M-6 2L-5 .43M-5.4 4.14L-4.01 3M-4 5.68L-3.11 4M-1 7L-.72 5.91M3 6L2 4.7M4.71 4L4.25 2.49M6.6 1L6 .58',warmth,.49);
  p.begin(0,0,1,0,side);
  p.shape('M1.38-3.45Q1.51-6.03 4.7-6.19Q7-5.15 6.02-2.88Q5.12-.74 2.17-1.29Q1.28-1.87 1.38-3.45Z','#fff7dd');
  p.oval(-4.21,2.84,1.1,1.04,'#ffead1');
  p.oval(-1.57,-4.33,.68,.59,'#fff0d4');
  p.oval(4.26,-.09,.5,.52,'#ffdfbb');
  if(glow>.03) {
    p.begin(4.31,4.28,.51+.41*glow,.17*Math.cos(t*9.22));
    p.ctx.globalAlpha*=glow;
    p.ctx.scale(1,.91+.19*Math.sin(t*10.48));
    p.shape('M-.13 2Q-2 2-1.3-.34Q.46-1.34-.35-3.47Q2.46.47 1.07 1.84Z','#ffde89');
    p.oval(.13,1,.6,1.14,'#fff5c1');p.end();
  }
  p.end();p.end();
}

/** The meniscus follows the lower lid. Once it overflows, only gravity
 * and cheek contour drive the bead, so a blink cannot pull it back up. */
function wetLid(p:Pen,r:Rig,bottom:number,joy:number,near:boolean) {
  const amount=unit(r.a.tear??0);
  if(amount<.008)return;
  const wet=ease(0,.41,amount);
  const progress=r.a.tearFlow??ease(.34,.98,amount);
  const flow=progress*(.42+.58*progress);
  const blink=unit(r.a.blink??0);
  p.begin(0,bottom-.47+2.38*blink);
  p.ctx.globalAlpha*=wet*(near?1:.64)*(1-.48*blink);
  p.shape('M-13-1.91Q-8 1.51 3 .23Q-.52 2.76-9 .82Z','#ffdfba8b');
  p.stroke('M-11-1.2Q-8 .35-4 .42M-1 .48L1 .24','#fffce1',.83);
  p.oval(-8.36,-.58,.61,.58,'#fff5dd');p.end();
  if(!near)return;
  const y=8.5-1.34*joy;
  const start:V=[-8.9,y];
  const cheek=(u:number):V=>offset(start,2.31*u-4.28*Math.sin(Math.PI*u),27.33*u,-.43*r.pitch);
  const end=cheek(flow);
  p.begin(0,0);p.ctx.globalAlpha*=wet;
  if(flow>.01) {
    const glint=(lo:number,hi:number,width:number)=>{
      if(flow<=lo)return;
      const until=Math.min(hi,flow);
      const run=new Path2D();
      run.moveTo(...cheek(lo));
      run.quadraticCurveTo(...cheek((lo+until)*.5),...cheek(until));
      p.line(run,'#ffc7a365',width*2);
      p.line(run,'#fffcecc5',width);
    };
    glint(.025,.12,.66);glint(.25,.31,.53);glint(.53,.69,.68);glint(.82,.91,.48);
    if(flow>.23)p.oval(...cheek(.17),.64,.74,'#fff5d381');
    if(flow>.5)p.oval(...cheek(.42),.41,.56,'#fff5d39b');
    if(flow>.73)p.oval(...cheek(.64),.59,.69,'#ffead0c9');
  }
  p.begin(...end,.43+.41*wet,-.43*r.pitch);
  p.ctx.scale(.92,1+.14*Math.sin(progress*2.71));
  p.shape('M0-5Q3.51-.23 2.85 2.44Q2.59 5-1 4.7Q-5.56 3.97-2.22-1Z',
    p.wash(-4,5,'#fff1d660','#eecea994','#fffddaeb'),'#983e2c9c',.48);
  p.stroke('M-1.24-1Q-2.73 1.26-1.22 2.66M.02 3.57L.61 3.22M1-1.49L1.38-.52','#fffbea',.95);
  p.oval(.91,.66,.57,.61,'#fff9d8');
  p.end();p.end();
}

function eyebrow(p:Pen,r:Rig,joy:number,fear:number,surprise:number) {
  const y=-15.45-3.41*surprise-1.87*joy+.24*r.breathing;
  const end=y-6.65*fear+1.03+.21*Math.sin(3.45*r.t)*fear;
  const thickness=r.adult?2.01:r.girl?1.93:2.68;
  const arch=new Path2D();
  arch.moveTo(-17.13,y+3.22);
  arch.bezierCurveTo(-10,y-5.41,2.21,y-1.79,11.59,end-.23);
  arch.quadraticCurveTo(15,end-.35,13.6,end+1.83);
  arch.bezierCurveTo(11.82,end+thickness+1.61,-4,y-3.43+thickness,-17.13,y+3.22);
  p.fill(arch,lash);
  p.line([-13,y+.3,-9,y-1.18,-4,y-1.96],'#8e554794',.52);
  p.line([8,end+.44,11,end-1.1,12,end-1.38],'#4c201f',.56);
  p.line([10,end+.29,12,end-1.28],'#5b2924',.44);
}

/** Curves meet at both corners. The edge of the top lid travels down a
 * stationary iris and settles differently in a wince and a smile. */
export function eye(p:Pen,r:Rig,near:boolean):void {
  const {adult,girl,a}=r;
  const joy=unit(a.smile??0),fear=unit(r.mood),surprise=unit(a.surprise??0);
  const open=1-unit(a.blink??0);
  const aperture=1-.23*joy+.07*fear+.27*surprise;
  const rest=adult?.86:girl?1.03:1;
  const ix=near?10.4:44.4;
  p.begin(ix,near?-1:-3.4,rest,near?-.072:-.092,near?1:-1);
  if(!near)p.ctx.scale(.685,.95);
  eyebrow(p,r,joy,fear,surprise);
  const outer=2.2+fear*1.82-joy*2.97;
  const inner=1.47-joy;
  const closed=2.89+1.33*fear-6.91*joy;
  const top=mix(closed,1.28-12.03*aperture-joy*1.36,open);
  const bottom=mix(closed,1.94+7.79*aperture-joy*1.77,open);
  const tension=unit(.71*fear+.23*surprise);
  const a1=top-1.03*open,a2=top-1.89*open;
  const b1=bottom+1.73*open,b2=bottom+.78*open;
  const lid=new Path2D();
  lid.moveTo(-15,outer);
  lid.bezierCurveTo(-10,a1,6.75,a2,12,inner);
  const curve=new Path2D(lid);
  curve.bezierCurveTo(6.75,b2,-10,b1,-15,outer);
  if(open>.045) {
    p.fill(curve,p.wash(top,bottom,'#aa5649','#ffdba5','#fff2d4'));
    p.ctx.save();p.ctx.clip(curve);
    iris(p,r,near,joy);
    p.fill([-15,outer,-9,top+3.7,7,top+4.2,12,inner,9,top-5,-18,top-5],'#49172750');
    p.end();
    p.line(curve,'#6d2e27',.69);
    const edge=new Path2D();
    edge.moveTo(-14,outer+.28);edge.quadraticCurveTo(-10,bottom+.78,-1,bottom+.27);
    p.line(edge,'#793428',.66);
    p.line([-7,bottom-.76,-4,bottom-.14,.7,bottom-.18],'#fff0c3',.62);
  }
  const thick=(adult?2.7:girl?3.08:2.94)*(1-.16*(1-open));
  lid.quadraticCurveTo(11,inner+.51,10.83,inner+.64);
  lid.bezierCurveTo(5.34,a2-thick,-9.66,a1-thick*1.39,-16.6,outer+1.12);
  p.fill(lid,lash,lash,.45);
  p.begin(-15,outer,1,-.18+.24*open);
  p.shape('M3-2Q-2-.67-5.43-4.56L-3-1.01-6.14-1.08Q-3.55 1.71 1.54 .57Z',lash);
  if(adult||girl) {
    p.shape('M5-3Q1-2-2-6.74Q-2.14-2.42.19-.8L3-.54M6-4Q2-6 1-8Q1-4 4-2Z',lash);
  }
  p.end();
  if(open>.16) {
    const crease=new Path2D();
    crease.moveTo(-12,top+2.23);
    crease.quadraticCurveTo(-3,top-3.6,4,top+.06);
    p.begin(0,0);p.ctx.globalAlpha*=ease(.16,.77,open);
    p.line(crease,'#773128',.81);
    p.line([-10,top+.01,-7,top-1.26,-5,top-1.49],'#ffc393',.53);
    p.end();
  }
  if(adult||tension>.01) {
    p.begin(0,8.21-.72*joy);
    p.ctx.globalAlpha*=adult?.77:.26+.45*tension;
    p.stroke('M-11-2Q-7 2.07-1 2.04M-9 2L-6 3.24','#76332b',.58);
    p.stroke('M-6 2.89L-3.3 3.45','#ffdd9a',.64);
    p.end();
  }
  wetLid(p,r,bottom,joy,near);
  p.end();
}

export function lips(p:Pen,r:Rig) {
  const {a,t,adult,girl}=r;
  const joy=unit(a.smile??0),fear=unit(r.mood);
  const shake=fear*unit(a.tear??0)*Math.sin(t*15.4);
  const open=unit((a.mouth??0)+.034*shake);
  p.begin(adult?24.7:27.63,adult?29.32:27.92,adult?1.09:girl?.95:.94,-.06);
  const left=9.32+2.87*joy-2.41*fear;
  const corner=.79+2.93*fear-4.54*joy-.31*shake;
  const depth=10.79*open;
  const right=.81-1.69*joy;
  const lip=new Path2D();
  lip.moveTo(-left,corner);
  lip.quadraticCurveTo(-3,-depth*.39+joy*1.87-1.47*fear,7.6,right);
  const mouth=new Path2D(lip);
  mouth.bezierCurveTo(4.6,depth+joy*2.71,-4.27,depth+joy*2.62,-left,corner);
  if(open>.046) {
    p.fill(mouth,p.wash(-2,8,'#35111b','#741b20','#ae382a'),lash,1.2);
    p.ctx.save();p.ctx.clip(mouth);
    p.oval(-1.72,depth+.61,8.7,4.01,p.wash(depth-4,depth+3,'#c95247','#fd9265'));
    if(joy>.11) {
      p.oval(-3.29,-2.25,12.2,3.5+.61*joy,p.wash(-3,1,'#c78d74','#fff4cf'));
      p.stroke('M-5 .44L-1 .68M.6 .5L3 .25','#fffde3',.62);
    }
    p.end();
  } else {
    const line=new Path2D();
    line.moveTo(-left,corner);
    line.quadraticCurveTo(-2,-1.66*fear+joy*4,7.6,right);
    p.line(line,lash,1.63);
  }
  if(open>.046)p.line(lip,adult?'#712427':'#46131d',.72);
  p.line([-left-.54,corner+.77,-left-.08,corner-.95],'#722527',.87);
  p.begin(0,4.57+depth*.66+.38*shake);
  p.shape('M-6 0Q-1 1.98 4-.66L1 1.76-2.21 1.78Z',adult?'#bd5943':'#c86844a1');
  p.stroke('M-3 2Q.23 2.61 2.51 1.47','#9e4937',.71);
  p.stroke('M-3-.06L-.21 .24M.82 0L1.87-.12','#ffe4b4',.95);
  p.end();p.end();
}
