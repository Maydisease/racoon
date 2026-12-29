import {Brush, randomStream} from '../../scenery/paint';

/** Small sources paint a local pool, never a uniform tint over the scene. */
export function bloom(ctx: Brush, x: number, y: number, r: number, alpha: number) {
  if (alpha <= 0 || r <= 0) return;
  const light = ctx.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0, '#fff4bc');
  light.addColorStop(.095, '#ffbd54d2');
  light.addColorStop(.27, '#ff661687');
  light.addColorStop(.55, '#ff43162d');
  light.addColorStop(1, '#ef2c0600');
  ctx.save();
  ctx.globalAlpha *= Math.min(1,alpha);
  ctx.fillStyle = light;
  ctx.fillRect(x-r,y-r,2*r,2*r);
  ctx.restore();
}

const random = randomStream(39836);
const sparks = Array.from({length: 37}, () => ({
  start: random(), life: .56 + .84*random(), size: .42 + random(),
  speed: .42 + .94*random(), sway: random() * 15, x: 10*random() - 5,
}));

/** Rising material travels along the same path through four temperatures.
 * The tips detach, accelerate in the wind and cool to cinders. */
export function flame(ctx: Brush, x: number, y: number, scale: number,
                      t: number, wind: number, heat: number, detail = true) {
  if (heat <= .012) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const coverage = ctx.globalAlpha;
  ctx.globalAlpha *= Math.min(1, heat*2.9);
  const speed = t * 10.2;
  const h = Math.min(1.35, Math.pow(heat,.64)) * (.94 + .09*Math.sin(speed) + .07*Math.sin(speed * 1.78));
  const drag = 9 + wind * 25;
  bloom(ctx, -drag*h*.24, -12*h, 82*h + 13, .85*h);
  ctx.scale(Math.sqrt(h), h);
  if (detail) {
    for (const s of sparks) {
      const f = (t / s.life + s.start) % 1;
      const u = s.x + (Math.sin(7*f+s.sway)*8 - drag*(.6+3.9*f)) * f*s.speed;
      const v = -8 - f*(44 + 77*s.speed) + Math.cos(9*f+s.sway)*6;
      ctx.globalAlpha = coverage*Math.min(1,(1-f)*1.7)*Math.min(1,f*7)*Math.min(1,heat*1.7);
      ctx.strokeStyle = f < .29 ? '#fffaba' : f < .63 ? '#ffaf43' : '#f45722';
      ctx.lineWidth = s.size;
      ctx.beginPath();
      ctx.moveTo(u,v);
      ctx.lineTo(u+drag*(.032+.07*f)*s.size,v + (3.2-1.6*f)*s.size);
      ctx.stroke();
    }
    ctx.globalAlpha = coverage*Math.min(1,heat*2.9);
  }
  // Each tongue has an independent, tapered cross section. A pocket of
  // hot gas rolls up from the wick, breaks at the neck and curls downwind.
  const tongues = detail ? 10 : 6;
  const hues = ['#e8370d', '#ff6510', '#ff9825', '#ffcf42', '#fff4ab', '#fffde3'];
  const heatScale = detail ? 1 : .91;
  for (let i=0;i<tongues;i++) {
    const f = i / (tongues-1);
    const a = speed + i*2.47;
    const offset = (i % 2 ? -5.92 : 5.57)*(1-f);
    const length = (44.2 - 31*f) * (1 + .23*Math.sin(a) + .14*Math.cos(2.67*a));
    const bend = -drag * (1.27-f*.85) * (.68+.24*Math.sin(a*.43));
    const width = (6.53 - f*3.1) * (1 + .27*Math.sin(1.7*a));
    const count = detail ? 17 : 9;
    ctx.beginPath();
    for (let j=-count;j<=count;j++) {
      const v = (count-Math.abs(j))/count;
      const lift = Math.sin(v*2.58)*.56 + .47;
      const envelope = (1-v**1.29)*lift;
      const noise = Math.sin(8.1*v - a)*.18 + .11*Math.cos(18.16*v - speed*1.46+i);
      const r = Math.sign(j)*width*envelope*(1+noise);
      const dx = Math.sin(6.84*v - a)*4.23 + Math.cos(12.36*v - 1.67*a)*2.37;
      const x = offset + bend*v**1.56 + (1-.35*f)*dx*v + r;
      const y = (1 - v*length)*heatScale + r*(.22+.38*noise);
      ctx.lineTo(x,y);
    }
    ctx.closePath();
    ctx.fillStyle = hues[Math.floor(f*5)];
    ctx.fill();
  }
  // A narrow bank of incandescent coals remains fixed to the iron cup.
  ctx.fillStyle = '#fffbd6';
  ctx.beginPath();
  ctx.ellipse(0,0,4.25,1.67,0,0,2*Math.PI);
  ctx.fill();
  ctx.restore();
}
