/** Measures throughout the plate are in the 1586 × 992 design space. */
type Shape = Path2D | string | number[];
type Ink = string | CanvasGradient;

export function path(shape: Shape): Path2D {
  if (shape instanceof Path2D) return shape;
  if (typeof shape === 'string') return new Path2D(shape);
  const p = new Path2D();
  p.moveTo(shape[0], shape[1]);
  for (let i = 2; i < shape.length; i += 2) p.lineTo(shape[i], shape[i + 1]);
  return p;
}

export function cut(p: Path2D, x: number, y: number, x2: number, y2: number): void {
  p.moveTo(x, y);
  p.lineTo(x2, y2);
}

/** Keep each engraving deterministic, including when rendering in a worker. */
export class Plate {
  constructor(readonly c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, private seed: number) {}

  rnd(a = 0, b = 1): number {
    let v = this.seed;
    v ^= v << 13;
    v ^= v >>> 17;
    v ^= v << 5;
    this.seed = v;
    return a + (v >>> 0) * (b - a) / 4294967296;
  }

  wash(y0: number, y1: number, ...inks: string[]): CanvasGradient {
    const g = this.c.createLinearGradient(0, y0, 0, y1);
    inks.forEach((ink, i) => g.addColorStop(i / (inks.length - 1), ink));
    return g;
  }

  line(shape: Shape, ink: Ink, width = .8): void {
    this.c.strokeStyle = ink;
    this.c.lineWidth = width;
    this.c.stroke(path(shape));
  }

  fill(shape: Shape, ink: Ink, border?: Ink, width = .8): void {
    const p = path(shape);
    this.c.fillStyle = ink;
    this.c.fill(p);
    if (border) this.line(p, border, width);
  }

  /** Mask a plate once after engraving. Clipping thousands of individual strokes
   * against the same jagged edge makes high-resolution rasterisation very slow.
   * The opacity ramp only affects this ledge, leaving the valley behind it intact. */
  layer(bounds: [number, number, number, number], draw: (stone: Plate) => void,
        options: {mask?: Path2D, fade?: [number, number]}): void {
    const [x, y, w, h] = bounds;
    const { mask, fade } = options;
    const scale = Math.min(3, Math.abs(this.c.getTransform().a) || 1);
    const buffer = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(Math.ceil(w * scale), Math.ceil(h * scale)) : null;
    const c = buffer?.getContext('2d');
    if (!buffer || !c) {
      this.c.save();
      if (mask) this.c.clip(mask);
      draw(this);
      this.c.restore();
      return;
    }
    c.scale(scale, scale);
    c.translate(-x, -y);
    c.lineJoin = 'round';
    const stone = new Plate(c, this.seed);
    draw(stone);
    this.seed = stone.seed;
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = fade ? stone.wash(fade[0], fade[1], '#fff', '#ffffffdb', '#ffffff62', '#ffffff00') : '#fff';
    if (mask) c.fill(mask);
    else c.fillRect(x - 1, y - 1, w + 2, h + 2);
    this.c.drawImage(buffer, x, y, buffer.width / scale, buffer.height / scale);
    buffer.width = 0;
  }

  /** Clusters of fine diagonal cuts, chips and short copper glints. */
  hatch(x: number, y: number, w: number, h: number, count: number, light = '#ed925b99'): void {
    const pits = new Path2D(), glints = new Path2D(), grain = new Path2D();
    for (let i = 0; i < count; i++) {
      const u = this.rnd(x, x + w), v = this.rnd(y, y + h);
      const d = this.rnd(1, 6), k = this.rnd(-1.3, .12);
      const copper = this.rnd() < .19;
      for (let n = 0; n < 4; n++) {
        const a = u + n * .96, b = v + this.rnd(-1.2, 1.2), length = d * this.rnd(.26, 1.2);
        cut(copper && n <= 2 ? glints : grain, a, b, a + k * length, b + length);
      }
      cut(pits, u - .26, v, u + this.rnd(.27, 2.69), v - this.rnd(-.5, .55));
      if (copper) cut(glints, u - 1, v + 1, u + this.rnd(.1, 2), v + this.rnd(.3, 1.8));
    }
    this.line(pits, '#130a0abc', 1.13);
    this.line(grain, '#0f080994', .51);
    this.line(glints, light, .55);
  }

  /** Chipped edges. Only perturb intermediate points so masonry still meets. */
  chip(xy: number[], step = 4, depth = 1.4): number[] {
    const out = xy.slice(0, 2);
    for (let i = 2; i < xy.length; i += 2) {
      const x = xy[i - 2], y = xy[i - 1], dx = xy[i] - x, dy = xy[i + 1] - y;
      const n = Math.floor(Math.hypot(dx, dy) / step);
      for (let j = 1; j < n; j++) {
        const f = (j + this.rnd(-.45, .45)) / n;
        out.push(x + f * dx + this.rnd(-depth, depth), y + f * dy + this.rnd(-depth, depth));
      }
      out.push(xy[i], xy[i + 1]);
    }
    return out;
  }
}
