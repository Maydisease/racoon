import {Brush, randomStream} from '../../scenery/paint';
import type {EclipseShot} from './direction';
import {spanOffset} from '../../scenery/stage';

const tau = Math.PI * 2;
const rand = randomStream(21439);
// Loose groups in a descending order of distance. The common flight line
// turns towards the furthest spire. Wing beat and bank vary per bird.
const count = 117;
const flock = Array.from({length: count}, (_, i) => {
  const distance = rand();
  const wing = 2.05 + 9.5 * distance ** 1.62;
  const spread = (rand() + rand() - 1) * 69;
  return {
    route: (i / count + rand() * .127) % 1,
    speed: 6.1 + 1.14 * wing + 4 * rand(),
    wing,
    drift: spread + 10 * Math.sin(i * .36),
    phase: tau * rand(),
    pitch: rand() * .62 - .37,
    beat: 7 + 4.6 * rand(),
    glide: .34 + .76 * rand(),
  };
});

function flightLine(u: number) {
  return 441 + 32 * Math.sin(u * 4.4 + .08) - 76 * u;
}

export function animateFlock(ctx: Brush, shot: EclipseShot) {
  const {seconds:t, extra, hit, blast} = shot;
  ctx.save();
  ctx.fillStyle = '#120809';
  for (const b of flock) {
    const f = (b.route + t * b.speed / 651) % 1;
    const air = Math.sin(t * .57 + f * 10) + Math.cos(t * .41 + f * 25);
    const x = 131 + f * 651 + Math.cos(t * .45 + b.phase) * 5;
    const y = flightLine(f) + b.drift * (1.15 - .46 * f) + 5 * air + 6 * Math.sin(b.phase + t * .62)
      - hit*(84 + b.drift*1.08 + 13*air) - blast*(42.7 + 17.6*air);
    const span = b.wing * (1.04 - .59 * f ** 2 + .39*hit + .26*blast);
    const beat = b.phase + b.beat * t + Math.sin(t + b.phase) * .6;
    const glide = Math.min(1, Math.max(0, b.glide + Math.sin(.84 * t + b.phase) * .56));
    const lift = Math.sin(beat) * glide;
    const elbow = -.27 - .28 * lift;
    const feathers = -.36 - .54 * Math.sin(beat - .78) * glide;
    ctx.save();
    ctx.globalAlpha = Math.min(1, f * 12, (1 - f) * 16) * Math.min(.96, .58 + span * .067) *
      (1-.64*shot.light.sunless);
    ctx.translate(x + spanOffset(x, extra), y);
    ctx.rotate(b.pitch + .28 * Math.sin(t * .76 + b.phase));
    ctx.scale(span, span);
    ctx.beginPath();
    ctx.moveTo(0, -.07);
    ctx.quadraticCurveTo(-.43, elbow - .11, -.53, elbow);
    ctx.quadraticCurveTo(-.74, elbow - .03, -1, feathers);
    ctx.lineTo(-.86, feathers + .1);
    ctx.quadraticCurveTo(-.51, elbow, -.101, .089);
    ctx.lineTo(-.14, .251);
    ctx.lineTo(.109, .19);
    ctx.lineTo(.115, .08);
    ctx.quadraticCurveTo(.47, elbow - .04, .79, feathers + .12);
    ctx.lineTo(1, feathers - .03);
    ctx.quadraticCurveTo(.62, elbow - .21, .46, elbow - .047);
    ctx.lineTo(.16, -.16);
    ctx.quadraticCurveTo(.02, -.242, 0, -.07);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
