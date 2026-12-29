import {Brush, randomStream, WIDTH} from '../../scenery/paint';
import {ease, unit} from '../../scenery/direction';
import {spanOffset} from '../../scenery/stage';
import type {EclipseShot} from './direction';

const random = randomStream(98522);

// Ravens roost low on the battlements during the eclipse. A few of the
// birds approach the lens, so keep the thumbs, tail and primary feathers
// separate and let the wingtips lag the downstroke.
const flights = [0,1].flatMap(group => Array.from({length: group ? 51 : 29}, (_,i) => {
  const rush = i<4;
  const origin = group ? 1147+random()*317 : 555+random()*241;
  return {
    group, rush, origin,
    start: (group?13.07:.14) + (rush ? i*.42+.06 : random()*2.6),
    duration: (group ? 5.9 : 3.4) + (rush ? -.41 : 2.47)*random(),
    height: (group ? 320 : 490) + random()*147,

    roll: random()*.58, pitch: .29 + .32*random(),
    phase: random()*Math.PI*2, pace: 9.47+random()*4.2,
    spread: (random()-.5)*259, span: rush ? 52 + 71*random() : 5.4 + 14*random(),
  };
}).reverse());

function wing(ctx: Brush, side: number, a: number, load: number, close: boolean) {
  const bend = Math.sin(a)*load;
  const reach = Math.cos(a-.43)*load;
  const y = -.14-.39*bend;
  const x = .47-.09*Math.abs(bend);
  const tipX = 1 - .19*Math.abs(reach);
  const tipY = y-.04-.51*Math.sin(a-1.09)*load;
  ctx.save();
  ctx.scale(side,1);
  ctx.beginPath();
  ctx.moveTo(0,-.069);
  ctx.quadraticCurveTo(.125,-.112, x-.055,y-.046);
  ctx.quadraticCurveTo(x+.029,y-.08, x+.116,y-.035);
  ctx.quadraticCurveTo(x+.143,y-.06, tipX,tipY-.049);
  for (let i=0;i<6;i++) {
    const f = i/6;
    const tx = tipX - .183*f - .081*f*f;
    const ty = tipY + f*(y-tipY)*.61+.21*f-.04;
    const notchX = tx - (.083-.047*f);
    ctx.quadraticCurveTo(tx-.013, ty+.022, notchX, ty+(y-tipY)*.23+.031);
    ctx.lineTo(tx-.036-.02*f,ty+(y-tipY)*.089+.043);
  }
  ctx.quadraticCurveTo(x+.066,y+.238,x-.07,y+.198);
  ctx.quadraticCurveTo(.253,y*.74+.24,.047,.105);
  ctx.closePath();
  ctx.fillStyle='#110b11';
  ctx.fill();
  if (close) {
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(.04,-.05);
    ctx.quadraticCurveTo(.35,y*.7-.06,x,y-.015);
    ctx.lineTo(tipX,tipY-.051);
    ctx.strokeStyle='#a7492b';
    ctx.lineWidth=.016;
    ctx.stroke();
    ctx.beginPath();
    for (let i=0;i<9;i++) {
      const f = i/9;
      ctx.moveTo(x-.11+f*.26,y+.042);
      ctx.lineTo(x+.218*f+.04,y+.2+f*(tipY-y)*.35);
    }
    ctx.strokeStyle='#41202b';
    ctx.lineWidth=.014;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function raven(ctx: Brush, phase: number, load: number, detail: boolean) {
  wing(ctx,-1,phase,load,detail);
  wing(ctx,1,phase+.045,load,detail);
  ctx.fillStyle='#0c080e';
  ctx.beginPath();
  ctx.moveTo(-.054,-.104);
  ctx.bezierCurveTo(-.054,-.2,.034,-.19,.041,-.122);
  ctx.lineTo(.064,-.051);
  ctx.quadraticCurveTo(.111,.048,.041,.139);
  ctx.lineTo(.128,.286);
  ctx.lineTo(.062,.309);
  ctx.lineTo(.043,.274);
  ctx.lineTo(.041,.311);
  ctx.lineTo(-.009,.337);
  ctx.lineTo(-.122,.281);
  ctx.lineTo(-.042,.143);
  ctx.quadraticCurveTo(-.143,.056,-.064,-.078);
  ctx.lineTo(-.127,-.132);
  ctx.closePath();
  ctx.fill();
  if (!detail) return;
  ctx.strokeStyle='#be603b';
  ctx.lineWidth=.011;
  ctx.beginPath();
  ctx.moveTo(-.099,-.129);
  ctx.lineTo(-.048,-.115);
  ctx.quadraticCurveTo(-.036,-.183,-.006,-.161);
  ctx.stroke();
}

export function startle(ctx: Brush, shot: EclipseShot) {
  const {beat,extra,seconds,wind} = shot;
  for (const b of flights) {
    const u = (beat - b.start) / b.duration;
    if (u<=0 || u>=1) continue;
    const f = u*(.45+.55*u);
    const depth = f/(1+2.7*(1-f));
    const x0 = b.origin+spanOffset(b.origin,extra);
    const x = x0 - f*(x0+206) + Math.sin(u*6.28+b.phase)*38*u;
    const y = b.height - (b.height-236)*Math.sin(u*Math.PI*.82)
      + b.spread*f + Math.cos(u*7+b.phase)*42*u - 57*wind*u;
    const span = 2.4 + b.span*(b.rush?depth:Math.sqrt(depth));
    if (x<-span*1.5 || x>WIDTH+extra+span || y<-span*1.3) continue;
    const bank = Math.sin(8*u+b.phase)*b.roll + b.pitch*Math.cos(u*3.7);
    const phase = seconds*b.pace+b.phase+Math.sin(3*seconds+b.phase)*.33;
    const load = unit(.71+Math.sin(seconds*2.41+b.phase)*.45);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(bank);
    ctx.scale(span,span);
    ctx.globalAlpha = ease(0,.13,u) * (.83 + .17*unit(span/23));
    raven(ctx,phase,load,span>19);
    ctx.restore();
  }
}
