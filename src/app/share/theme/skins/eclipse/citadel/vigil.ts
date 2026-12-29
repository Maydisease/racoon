import {Brush} from '../../../scenery/paint';
import {ease, reach} from '../../../scenery/direction';
import {spanOffset} from '../../../scenery/stage';
import type {EclipseShot} from '../direction';
import {bloom, flame} from '../fire';
import {Plate} from './plate';

const shadow = '#100812';

// These silhouettes are seen from the opposite bank. Changing the distance
// travelled changes the number of steps, never the length of a stride.
function courier(ctx: Brush, shot: EclipseShot, from: number, to: number, start: number,
                 arrive: number, light: number, height: number, phase: number) {
  const {seconds, beat, extra, wind} = shot;
  if (beat <= start || beat >= 29 + phase*.36) return;
  const hurry = ease(start, arrive, beat);
  const depart = 23.55+phase*.51;
  const retreat = ease(depart, 29+phase*.36, beat);
  const run = hurry - retreat;
  const x = from + (to-from)*run;
  const ground = 770.1 - .027*(x-997);
  const stride = (retreat>0 ? from-x : x-from) * .332 * 40 / height;
  const move = Math.min(1, Math.sin(Math.PI*run)*1.98);
  const step = Math.cos(stride)*move;
  const bob = Math.abs(Math.sin(stride)) * move * 2.21 + Math.sin(seconds*2.83+phase)*.51;
  const raise = reach(beat,light-.16,light+.71,21.4+phase,23.65+phase);
  const glow = reach(beat,light-.12,light+.24,21.71+phase*.5,25.03+phase*.5);
  const lean = .17*move - .09*raise;
  const robe = wind*4.7 + Math.sin(seconds*4.42+phase)*3;
  ctx.save();
  ctx.translate(x+spanOffset(x,extra),ground);
  // Turn back towards the gate before taking the first step home.
  const facing = 1-2*ease(depart-.34,depart+.26,beat);
  const direction = facing<0 ? -1 : 1;
  ctx.scale(direction*(.42+.58*Math.abs(facing))*height/40,height/40);
  ctx.globalAlpha = ease(0,.16,run);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const p = new Plate(ctx,0x5486);
  p.fill([-9,0,-4,-1,8,-1,11,0,9,1,-4,1], '#190b0be3');
  for (const side of [-1,1]) {
    const back = step*side;
    const foot = 2.8*side + back*7, off = Math.max(0,Math.sin(stride)*side)*move*4.46;
    p.line([side,-14-bob,-2.3+back*3,-8-bob,foot,-1-off,foot-2,-.64-off],shadow,3.07);
    p.line([foot,-3-off,foot-.07,-1-off], '#d56c37',.63);
  }
  ctx.translate(0,-bob);
  ctx.rotate(-lean);
  // The far guard's cloth whips the same way as the near standard.
  ctx.save();
  ctx.scale(direction,1);
  p.fill([0,-31,-5,-30,-11,-24,-21,-22-robe,-28,-23-robe,-20,-19-robe,
    -22,-17-robe,-13,-18-robe*.36,-18,-13-robe*.31,-5,-17,2,-20], '#541519',shadow,.76);
  p.line([-2,-30,-12,-24,-20,-22-robe], '#ef6639',.78);
  ctx.restore();
  p.fill([0,-35,5,-32,4,-24,5,-18,8,-9,3,-11,1,-9,-6,-10,-4,-19,-5,-31],shadow,shadow);
  p.fill([-3.1,-32,-3.5,-37,-2,-40,.7,-41,3.4,-38,3,-35,2,-32],shadow);
  p.line([-3.1,-36,-3,-38,-1.8,-40], '#eda06b',.84);
  const handX = -12.67 + 2.16*raise, handY = -22 - 20*raise;
  const fireX = handX - 6.3 + 3.4*raise, fireY = handY - 13.1;
  p.line([-3,-29,-7,-21-13*raise,handX,handY],shadow,3.7);
  p.line([handX+1,handY+3,fireX,fireY],shadow,1.86);
  p.line([fireX+.18,fireY,fireX-.51,fireY+2.7], '#8e3e24',3.23);
  if (glow > .01) {
    ctx.save();
    ctx.globalAlpha *= glow;
    p.line([-4,-32,-5,-22,-5.5,-19,-4,-16], '#ff9f54',1.03);
    p.line([-6.8,-22-13*raise,handX-.76,handY,fireX,fireY], '#ffcb85',.89);
    ctx.restore();
    ctx.scale(direction,1);
    flame(ctx,fireX*direction,fireY,.69,seconds+phase,wind,glow*(1+reach(beat,light,light+.45,light+.68,light+1.07)*.52),phase===0);
  }
  ctx.restore();
}

/** A single reply first, followed by an answering procession from the gate. */
export function answer(ctx: Brush, shot: EclipseShot) {
  const {seconds, beat, extra, wind} = shot;
  const rail = [1054,1106,1166,1226,1293,1354,1397];
  ctx.save();
  ctx.lineJoin='round';
  for (let i=0;i<rail.length;i++) {
    const x = rail[i]+extra;
    const y = [770,769,739,755,756,749,762][i];
    const cue = 7.02 + .367*i;
    const start = reach(beat,cue,cue+.41,22.3-.19*i,27.8-.14*i);
    const power = start * (.96 + Math.sin(seconds*8+i*1.8)*.094 + .41*reach(beat,cue,cue+.37,cue+.46,cue+1.09));
    const p = new Plate(ctx, 4312+i);
    ctx.save();
    ctx.translate(x,y);
    const w = i===2 ? 1.32 : 1;
    ctx.scale(w,w);
    p.fill([-6,1,-3,-3,-2,-9,-7,-15,7,-15,2,-8,3,-3,6,1],shadow,'#5f342a',.99);
    p.fill([-8,-.5,-6,-2,4,-2,9,.54,8,2,-10,1.8], '#2b1513','#783119',.8);
    p.line([-5,-14,4,-14,6,-13], '#b05e2f', 1.04);
    p.line([-4,0,-2,-3,-1,-8,-5,-14], '#ad6d4d',.78);
    if (power > .02) {
      bloom(ctx,0,-2,49,power*.58);
      p.line([-5,-1,-2,-4,-1,-8,-5,-13], '#eeaa59',1.05);
      p.line([-6,-14,6,-14], '#ffc469',1.52);
      flame(ctx,0,-15,.65,seconds+3*i,wind,power,false);
    }
    ctx.restore();
  }
  // Legs are separate even at the furthest scale. No figures materialise
  // at the lip of the bridge or snap out of sight when the scene settles.
  courier(ctx,shot,1160,1016,3.71,6.05,6.15,43.5,0);
  courier(ctx,shot,1304,1091,6.29,10.82,8.71,27,1);
  courier(ctx,shot,1264,1073,6.51,10.92,8.02,30,1.64);
  courier(ctx,shot,1363,1150,7.25,11.73,9.31,22,2.5);
  courier(ctx,shot,1170,1034,6.18,9.24,7.62,31,1.93);
  courier(ctx,shot,1260,1131,8.43,11.81,9.59,24,2.22);
  ctx.restore();
}
