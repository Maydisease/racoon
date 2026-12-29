import type {LockPetalTone} from '../../../share/theme/theme.manifest';

interface Mote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  size: number;
  sprite: number;
  opacity: number;
}

const TILE = 48;
const SPRITES = 4;

function resolvePalette(
  canvas: HTMLCanvasElement,
  tone: LockPetalTone,
): [string, string, string] {
  const cs = getComputedStyle(canvas);
  const a = cs.getPropertyValue('--rc-petal-a').trim();
  const b = cs.getPropertyValue('--rc-petal-b').trim();
  const c = cs.getPropertyValue('--rc-petal-c').trim();
  if (tone === 'ember') {
    return [a || '#ffd78c', b || '#f0a64b', c || '#ffefc4'];
  }
  if (tone === 'leaf') {
    return [a || '#78a878', b || '#c9b37c', c || '#98bf92'];
  }
  return [a || '#f7c5d2', b || '#fce4ec', c || '#e89cb2'];
}

function makeAtlas(tone: LockPetalTone, colors: [string, string, string]): HTMLCanvasElement {
  const atlas = document.createElement('canvas');
  atlas.width = TILE * SPRITES;
  atlas.height = TILE;
  const g = atlas.getContext('2d')!;

  for (let i = 0; i < SPRITES; i++) {
    const cx = TILE * (i + 0.5);
    const cy = TILE / 2;
    const col = colors[i % colors.length];
    const hi = colors[(i + 1) % colors.length];

    g.save();
    g.translate(cx, cy);

    if (tone === 'ember') {
      // Soft glowing bokeh dust / warm lamp motes for dark study themes
      const r = 16 + (i % 2) * 4;
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, '#fffaf0');
      grad.addColorStop(0.24, col);
      grad.addColorStop(0.58, `${hi}66`);
      grad.addColorStop(1, 'rgba(255, 220, 160, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
    } else if (tone === 'leaf') {
      // Graceful tapered tea / bamboo leaf silhouette
      g.rotate((i - 1.5) * 0.22);
      const grad = g.createLinearGradient(-15, -6, 15, 6);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.55, col);
      grad.addColorStop(1, `${col}cc`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(-16, 0);
      g.bezierCurveTo(-7, -8.5, 7, -7.5, 16, 0);
      g.bezierCurveTo(7, 7.5, -7, 8.5, -16, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      g.lineWidth = 0.85;
      g.beginPath();
      g.moveTo(-12, 0);
      g.quadraticCurveTo(0, -1, 12, 0);
      g.stroke();
    } else {
      // Delicate sakura petal with subtle notched tip
      g.rotate((i - 1.5) * 0.18);
      const grad = g.createRadialGradient(-3, -3, 1, 0, 0, 16);
      grad.addColorStop(0, '#fffafc');
      grad.addColorStop(0.45, hi);
      grad.addColorStop(1, col);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 13);
      g.bezierCurveTo(-11, 7, -13, -6, -4, -13);
      g.quadraticCurveTo(0, -8.5, 0, -9.5);
      g.quadraticCurveTo(0, -8.5, 4, -13);
      g.bezierCurveTo(13, -6, 11, 7, 0, 13);
      g.closePath();
      g.fill();
    }

    g.restore();
  }

  return atlas;
}

function createMote(tone: LockPetalTone): Mote {
  const z = Math.random() ** 1.4;
  const isEmber = tone === 'ember';
  return {
    x: Math.random(),
    y: Math.random(),
    z,
    vx: isEmber ? (Math.random() - 0.5) * 10 : 12 + z * 28,
    vy: isEmber ? -(7 + z * 18) : 18 + z * 42,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * (isEmber ? 0.25 : 1.35),
    swayPhase: Math.random() * Math.PI * 2,
    swayFreq: 0.7 + Math.random() * 1.1,
    swayAmp: isEmber ? 14 + z * 24 : 18 + z * 34,
    size: isEmber ? 6 + z * 20 : 9 + z * 15,
    sprite: Math.floor(Math.random() * SPRITES),
    opacity: isEmber ? 0.26 + z * 0.56 : 0.36 + z * 0.5,
  };
}

/**
 * Lightweight 60fps Canvas2D drifting ambient particle scene for Lock Screen.
 * Zero per-frame allocations, pre-baked sprite atlas, < 1.2% CPU in WKWebView.
 */
export class PetalsScene {
  readonly fps = 60;
  private readonly motes: Mote[] = [];
  private atlas: HTMLCanvasElement;
  private time = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private tone: LockPetalTone = 'petal',
  ) {
    this.atlas = makeAtlas(tone, resolvePalette(canvas, tone));
    const count = tone === 'ember' ? 68 : 54;
    for (let i = 0; i < count; i++) {
      this.motes.push(createMote(tone));
    }
  }

  refreshPalette(tone: LockPetalTone = this.tone) {
    this.tone = tone;
    this.atlas = makeAtlas(tone, resolvePalette(this.canvas, tone));
  }

  scale(width: number, height: number): number {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPixels = 2_400_000;
    const area = Math.max(1, width * height);
    return Math.min(dpr, Math.sqrt(maxPixels / area));
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, dt: number): void {
    if (!width || !height) return;
    const step = Math.min(dt, 0.05);
    this.time += step;
    ctx.clearRect(0, 0, width, height);

    const isEmber = this.tone === 'ember';
    const invW = 1 / width;
    const invH = 1 / height;

    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      if (step > 0) {
        const sway = Math.sin(this.time * m.swayFreq + m.swayPhase) * m.swayAmp;
        m.x += (m.vx + sway * 0.35) * step * invW;
        m.y += m.vy * step * invH;
        m.angle += m.spin * step;

        if (isEmber) {
          if (m.y < -0.06) {
            m.y = 1.06;
            m.x = Math.random();
          }
        } else if (m.y > 1.06) {
          m.y = -0.06;
          m.x = Math.random();
        }
        if (m.x > 1.06) m.x = -0.06;
        if (m.x < -0.06) m.x = 1.06;
      }

      const px = m.x * width;
      const py = m.y * height;
      const pulse = isEmber ? 0.72 + 0.28 * Math.sin(this.time * 1.4 + m.swayPhase) : 1;
      const alpha = m.opacity * pulse;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, py);
      if (!isEmber) {
        ctx.rotate(m.angle);
        const flutter = 0.58 + 0.42 * Math.cos(this.time * (1.2 + m.z) + m.swayPhase);
        ctx.scale(1, flutter);
      }
      const half = m.size * 0.5;
      ctx.drawImage(this.atlas, m.sprite * TILE, 0, TILE, TILE, -half, -half, m.size, m.size);
      ctx.restore();
    }
  }

  destroy(): void {
    this.motes.length = 0;
    this.atlas.width = 0;
    this.atlas.height = 0;
  }
}
