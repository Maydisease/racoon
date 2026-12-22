const TRAILS_PER_ORBIT = 12;

export class StarTrails {
  readonly fps = 30;
  scale() { return 1; }
  private starSimTime = 0;
  private readonly starSprites: HTMLCanvasElement[];

  // Pre-baked orbit definitions rendered via requestAnimationFrame on a single 1x canvas.
  private readonly orbits = [
    {period: 52, phase: 27}, {period: 48, phase: 7}, {period: 59, phase: 38},
    {period: 46, phase: 18}, {period: 55, phase: 25}, {period: 64, phase: 48},
    {period: 50, phase: 9}, {period: 62, phase: 33}, {period: 53, phase: 14},
    {period: 58, phase: 40}, {period: 67, phase: 29},
  ].map((orbit, group, groups) => ({
    ...orbit,
    trails: Array.from({length: TRAILS_PER_ORBIT}, (_, band) => {
      const index = band * groups.length + (group + band * 7) % groups.length;
      const radius = 269 + 225 * index / (groups.length * TRAILS_PER_ORBIT);
      // Golden-ratio spacing avoids lining up the heads of adjacent trails.
      const angle = (index * .618034 % 1 - .5) * 90;
      const light = .16 + .28 * ((index * 17 % 31) / 30) ** 2;
      return {
        radius,
        angleRad: (angle * Math.PI) / 180,
        light,
        long: index % 5 < 2,
      };
    }),
  }));

  constructor(inkRgb: string) {
    const spriteSize = 512;
    const scale = spriteSize / 1000;

    this.starSprites = this.orbits.map((orbit) => {
      const off = document.createElement('canvas');
      off.width = spriteSize;
      off.height = spriteSize;
      const g = off.getContext('2d');
      if (!g) {
        return off;
      }
      g.translate(spriteSize / 2, spriteSize / 2);
      g.scale(scale, scale);

      for (const trail of orbit.trails) {
        const r = trail.radius;
        const sweepRad = ((trail.long ? 15 : 7) * Math.PI) / 180;
        const startAng = Math.PI / 2;
        const endAng = startAng - sweepRad;

        g.save();
        g.rotate(trail.angleRad);

        const x0 = 0;
        const y0 = r;
        const x1 = Math.cos(endAng) * r;
        const y1 = Math.sin(endAng) * r;

        const grad = g.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, `rgba(${inkRgb}, ${(0.6 * trail.light).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${inkRgb}, 0)`);

        g.beginPath();
        g.arc(0, 0, r, startAng, endAng, true);
        g.strokeStyle = grad;
        g.lineWidth = 1.05;
        g.stroke();

        // Soft star head halo
        g.fillStyle = `rgba(${inkRgb}, ${(0.14 * trail.light).toFixed(3)})`;
        g.beginPath();
        g.arc(x0, y0, 2.8, 0, Math.PI * 2);
        g.fill();

        // Crisp star head point
        g.fillStyle = `rgba(${inkRgb}, ${trail.light.toFixed(3)})`;
        g.beginPath();
        g.arc(x0, y0, 1.15, 0, Math.PI * 2);
        g.fill();

        g.restore();
      }
      return off;
    });
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number) {
    ctx.clearRect(0, 0, w, h);
    this.starSimTime += dt;
    const arcs = [
      {cx: 0.21 * w, cy: -0.35 * h, rot: (-22 * Math.PI) / 180, phaseOffset: 0},
      {cx: 0.84 * w, cy: 1.39 * h, rot: (158 * Math.PI) / 180, phaseOffset: 13},
    ];
    const sx = (1.4 * w) / 1000;
    const sy = (1.2 * h) / 1000;

    for (const arc of arcs) {
      ctx.save();
      ctx.translate(arc.cx, arc.cy);
      ctx.rotate(arc.rot);
      ctx.scale(sx, sy);

      for (let i = 0; i < this.orbits.length; i++) {
        const orbit = this.orbits[i];
        const sprite = this.starSprites[i];
        const period = orbit.period;
        const t = (((this.starSimTime + orbit.phase + arc.phaseOffset) % period) + period) % period / period;

        let alpha = 1;
        if (t < 0.06) {
          alpha = t / 0.06;
        } else if (t > 0.94) {
          alpha = (1 - t) / 0.06;
        }
        if (alpha <= 0.005) {
          continue;
        }

        const deg = -62 + 128 * t;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.rotate((deg * Math.PI) / 180);
        ctx.drawImage(sprite, -500, -500, 1000, 1000);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  destroy() {
    for (const sprite of this.starSprites) {
      sprite.width = sprite.height = 0;
    }
  }
}
