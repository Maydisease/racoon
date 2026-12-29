// Sample just the two pine stands in the illustration. Each strip stays in the
// image's coordinate space; CSS scales the snow and its supporting branches together.
const WIDTH = 448;
const HEIGHT = 800;
const SIDE = .23;
const CELL = 32;
const COLS = WIDTH / CELL;

class PineStand {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly ice = this.ctx.createImageData(WIDTH, HEIGHT);
  private readonly coverage = new Uint8Array(WIDTH * HEIGHT);
  private readonly deposits = new Float32Array(COLS * HEIGHT / CELL);
  readonly sampled: boolean;

  constructor(image: HTMLImageElement, right: boolean) {
    const canvas = this.canvas;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    canvas.className = 'lock-forest';
    canvas.style.width = SIDE * 100 + '%';
    if (right) canvas.style.left = 'auto';
    const width = image.naturalWidth * SIDE;
    this.ctx.drawImage(image, right ? image.naturalWidth - width : 0, 0, width, image.naturalHeight,
      0, 0, WIDTH, HEIGHT);
    const data = this.ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
    this.sampled = data.some((v, i) => (i & 3) === 3 && v !== 0);
    this.ctx.clearRect(0, 0, WIDTH, HEIGHT);
    // A ledge has light above dark needles. Sample across the grain to suppress
    // individual needles, vertical trunks and the faint rock faces in the distance.
    const light = (p: number) => (data[4 * p - 8] + 2 * data[4 * p] + data[4 * p + 8]) / 4;
    for (let x = 2; x < WIDTH - 2; x += 2) {
      const distance = (right ? WIDTH - x : x) / WIDTH;
      for (let y = 9; y < HEIGHT - 6; y++) {
        const p = y * WIDTH + x;
        const below = (light(p + WIDTH) + light(p + 4 * WIDTH)) / 2;
        if (below > 145 || light(p + WIDTH) > 162) continue;
        const sky = (light(p - 3 * WIDTH) + light(p - 7 * WIDTH)) / 2;
        if (sky - below < 46) continue;
        const strength = Math.min(1, (sky - below) / 124) * (1 - distance * .52);
        this.cap(x, y, strength);
        y += 6;
      }
    }
    image.after(canvas);
  }

  // Overlapping snow pillows merge at their highest contour. Their undersides
  // stay blue in the shade, leaving the dark spaces between the boughs exposed.
  private cap(x: number, y: number, strength: number) {
    const radius = 2 + strength * 5;
    for (let dx = -6; dx <= 6; dx++) {
      if (x + dx < 0 || x + dx >= WIDTH) continue;
      if (Math.abs(dx) >= radius) continue;
      const edge = Math.sqrt(1 - (dx / radius) ** 2);
      const thickness = edge * (2 + 6 * strength);
      for (let dy = -Math.floor(thickness * .5); dy <= thickness; dy++) {
        const p = (y + dy) * WIDTH + x + dx;
        const depth = dy / thickness;
        const cover = Math.round(255 * (.45 + .55 * strength) * Math.min(1, (radius - Math.abs(dx)) * .7)
          * Math.min(1, (1 - depth) * 2, (depth + .55) * 2.5));
        if (cover <= this.coverage[p]) continue;
        this.coverage[p] = cover;
        const shade = Math.max(0, depth) * 48;
        this.ice.data[4 * p] = 255 - shade;
        this.ice.data[4 * p + 1] = 255 - shade * .58;
        this.ice.data[4 * p + 2] = 255 - shade * .28;
      }
    }
  }

  catchFlake(x: number, y: number): boolean {
    const p = y * WIDTH + x;
    if (!this.coverage[p]) return false;
    const cell = Math.floor(y / CELL) * COLS + Math.floor(x / CELL);
    this.deposits[cell] += .12 * (1 - this.deposits[cell]);
    return true;
  }

  paint(powder: number) {
    const pixels = this.ice.data;
    for (let p = 0; p < this.coverage.length; p++) {
      const cover = this.coverage[p];
      if (!cover) continue;
      const cell = Math.floor(p / (WIDTH * CELL)) * COLS + Math.floor(p % WIDTH / CELL);
      const load = powder + this.deposits[cell] * (1 - powder);
      pixels[4 * p + 3] = Math.min(cover, Math.max(0, (cover + 235 * load - 237) * 1.4));
    }
    this.ctx.putImageData(this.ice, 0, 0);
  }

  destroy() {
    this.canvas.remove();
    this.canvas.width = this.canvas.height = 0;
  }
}

export class BranchSnow {
  private readonly left: PineStand;
  private readonly right: PineStand;
  private updated = -1;
  private ratio = 0;

  constructor(private readonly forest: HTMLImageElement) {
    this.left = new PineStand(forest, false);
    this.right = new PineStand(forest, true);
  }

  get sampled() { return this.left.sampled || this.right.sampled; }

  update(time: number, height: number, resize: boolean) {
    if (resize || !this.ratio) this.ratio = height ? this.forest.clientHeight / height : 0;
    if (time - this.updated < .32 || this.updated >= 75) return;
    const powder = 1 - .65 * Math.exp(-time / 15);
    this.left.paint(powder);
    this.right.paint(powder);
    this.updated = time;
  }

  catchFlake(x: number, y: number): boolean {
    if (!this.ratio || y < 1 - this.ratio || (x >= SIDE && x <= 1 - SIDE)) return false;
    const row = Math.floor(HEIGHT * (1 - (1 - y) / this.ratio));
    if (x < SIDE) return this.left.catchFlake(Math.floor(x * WIDTH / SIDE), row);
    return this.right.catchFlake(Math.floor((x + SIDE - 1) * WIDTH / SIDE), row);
  }

  destroy() {
    this.left.destroy();
    this.right.destroy();
  }
}
