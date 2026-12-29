import {BranchSnow} from './branch-snow';
import {createSnowPoints} from './snow-points';

const MAX_FLAKES = 900;

/** One lock session. Coordinates and snow mass are normalized so resizing preserves the scene. */
interface Flake {
  x: number;
  y: number;
  depth: number;
  phase: number;
  speed: number;
  size: number;
  sprite: number;
  opacity: number;
}

const CELLS = 128;
const TILE = 48;

// Bake depth of field once. The focal plane has small, irregular clusters of ice crystals.
// Closer to the lens the same highlights become large, soft circles of confusion.
function makeFlakes(): HTMLCanvasElement {
  const atlas = document.createElement('canvas');
  atlas.width = TILE * 5;
  atlas.height = TILE;
  const g = atlas.getContext('2d')!;
  for (let i = 0; i < 5; i++) {
    const x = TILE * (i + .5);
    const y = TILE / 2;
    const light = g.createRadialGradient(x, y, 0, x, y, y);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(i >= 4 ? .28 : .18, '#faffffef');
    light.addColorStop(i >= 4 ? .6 : .38, i >= 4 ? '#f5fcffa8' : '#f8fdff78');
    light.addColorStop(1, '#e7faff00');
    g.fillStyle = light;
    g.fillRect(i * TILE, 0, TILE, TILE);
    if (i >= 4) continue;
    g.fillStyle = '#fff';
    for (let arm = 0; arm < 6; arm++) {
      const a = arm * Math.PI / 3 + i * .72;
      const r = 5 + 4 * Math.sin(arm * 23 + 17 * i);
      g.beginPath();
      g.ellipse(x + r * Math.cos(a), y + r * Math.sin(a), 6, 3, a, 0, Math.PI * 2);
      g.fill();
    }
  }
  return atlas;
}

function flake(): Flake {
  // Perspective biases the population towards fine distant flakes.
  const z = Math.random() ** 2;
  const near = z > .84;
  return {
    x: Math.random(),
    y: Math.random(),
    depth: z,
    phase: Math.random() * 2 * Math.PI,
    speed: (23 + z * 105) * (.75 + .5 * Math.random()),
    size: (2.6 + 10 * z + (near ? 95 * (z - .84) : 0)) * (.65 + .65 * Math.random()),
    sprite: near ? 4 : Math.floor(Math.random() * 4),
    opacity: (near ? .4 : .56 + .4 * z) * (.68 + .32 * Math.random()),
  };
}

export class Snowfall {
  private branches?: BranchSnow;
  private gpu: ReturnType<typeof createSnowPoints>;
  private readonly atlas = makeFlakes();
  private readonly flakes: Flake[] = [];
  private readonly bank = document.createElement('canvas');
  private readonly mass = new Float32Array(CELLS + 1);
  private readonly surface = new Float32Array(CELLS + 1);
  private pixels?: ImageData;
  private time = 0;
  private dirty = true;
  private bankUpdated = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.gpu = createSnowPoints(canvas, this.atlas, MAX_FLAKES);
  }

  setForest(image: HTMLImageElement) {
    this.branches?.destroy();
    this.branches = new BranchSnow(image);
    if (!this.branches.sampled) {
      this.branches.destroy();
      this.branches = undefined;
      return false;
    }
    this.branches.update(this.time, image.parentElement?.clientHeight ?? 0, true);
    return true;
  }

  get fps() { return this.gpu ? 60 : 30; }

  scale(width: number, height: number) {
    return Math.min(devicePixelRatio, 1.5, Math.sqrt(2400000 / (width * height)));
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number) {
    if (this.gpu?.lost()) {
      this.gpu.destroy();
      this.gpu = undefined;
    }
    const points = this.gpu?.points;
    let cursor = 0;
    const count = Math.min(MAX_FLAKES, Math.max(110, Math.round(w * h / 2000)));
    while (this.flakes.length < count) this.flakes.push(flake());
    this.time += dt;
    const t = this.time;
    this.branches?.update(t, h, !dt);
    const wind = .12 + .18 * Math.sin(t * .43) + .08 * Math.sin(t * .91);
    const height = Math.ceil(Math.min(134, h * .16));
    const resize = this.bank.width !== w || this.bank.height !== height;
    if (resize) {
      this.bank.width = w;
      this.bank.height = height;
    }
    const changed = resize || (this.dirty && t - this.bankUpdated >= .12);
    if (changed) {
      this.paintBank();
    }
    if (changed || !points || !dt) {
      if (points && dt) ctx.clearRect(0, h - height - 1, w, height + 1);
      else ctx.clearRect(0, 0, w, h);
      ctx.drawImage(this.bank, 0, h - height);
    }
    const scale = ctx.canvas.width / w;
    for (let i = 0; i < count; i++) {
      const f = this.flakes[i];
      const phase = f.phase + t * (.85 + f.depth);
      const eddy = Math.sin(phase + f.y * 4) * .28 + Math.sin(f.y * 7 - t * .63) * .13;
      f.x += (wind + eddy) * f.speed * dt / w;
      f.x -= Math.floor(f.x);
      f.y += f.speed * (1 + .08 * Math.sin(phase * 2)) * dt / h;

      const x = f.x * w;
      const y = f.y * h;
      const bin = Math.round(f.x * CELLS);
      const landing = h - this.surface[bin] + f.depth * height * .1;
      // Only flakes in the forest plane can land on needles. Closer flakes pass in front.
      const caught = dt > 0 && f.depth > .18 && f.depth < .62 && y < landing
        && this.branches?.catchFlake(f.x, f.y);
      if (caught || y >= landing) {
        if (!caught && dt && f.y <= 1) this.settle(bin, f.depth);
        f.y = -f.size / h;
        f.x = Math.random();
        continue;
      }
      // Quiet focus area around the native controls, independent of the selected unlock method.
      const focus = Math.min(1, Math.max(Math.abs(x - w / 2) / 230, Math.abs(y - h / 2) / 185));
      const size = f.size * (1 + .09 * Math.sin(phase * 2.3));
      const opacity = f.opacity * (.9 + .1 * Math.cos(phase * 2)) * (.12 + .88 * focus * focus)
        * Math.min(1, (landing - y) / size);
      if (points) {
        points[cursor++] = f.x;
        points[cursor++] = f.y;
        points[cursor++] = size * scale;
        points[cursor++] = opacity;
        points[cursor++] = f.sprite;
        continue;
      }
      ctx.globalAlpha = opacity;
      ctx.drawImage(this.atlas, f.sprite * TILE, 0, TILE, TILE, x - size / 2, y - size / 2, size, size);
    }
    this.gpu?.draw(cursor / 5);
    ctx.globalAlpha = 1;
  }

  // A landing spreads over neighbouring cells. Compaction caps the height even after hours.
  private settle(bin: number, depth: number) {
    for (let i = Math.max(0, bin - 7); i <= Math.min(CELLS, bin + 7); i++) {
      const weight = .5 + .5 * Math.cos((i - bin) * Math.PI / 8);
      const increment = (.007 + .018 * depth) * weight * (1 - this.mass[i]);
      if (increment < .0001) continue;
      this.mass[i] += increment;
      this.dirty = true;
    }
  }

  // Repaint only this small strip, and only when the profile changes.
  private paintBank() {
    const {width: w, height: h} = this.bank;
    const g = this.bank.getContext('2d')!;
    if (this.pixels?.width !== w || this.pixels.height !== h) {
      this.pixels = g.createImageData(w, h);
    }
    const pixels = this.pixels.data;
    for (let i = 0; i <= CELLS; i++) {
      const u = i / CELLS;
      const rim = (2 * u - 1) ** 2;
      this.surface[i] = h * (.12 + rim * .22 + this.mass[i] * (.41 + rim * .16)
        + .039 * Math.sin(13 * u + .3) + .02 * Math.sin(29 * u) + .009 * Math.sin(64 * u));
    }

    // Stable powder grain and two wind-carved ridges. Shade relative to the local
    // crest, so the lit edge follows deposited snow rather than the window bottom.
    pixels.fill(0);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const i = Math.floor(u * CELLS);
      const rise = this.surface[i] + (this.surface[i + 1] - this.surface[i]) * (u * CELLS - i);
      const top = rise + .55 * Math.sin(x * .18) + .32 * Math.cos(x * .57);
      const fold = rise * (.49 + .24 * Math.sin(u * 14 + 3)) + 1.5 * Math.sin(u * 51);
      const slope = Math.sin(18 * u + .2) + .3 * Math.cos(41 * u);
      for (let y = 0; y < top; y++) {
        const index = (h - y - 1) * w + x;
        // Deterministic spatial noise keeps the snow still between landings.
        const hash = Math.imul(index ^ (index >>> 7), 0x9e3779b1);
        const grain = ((hash >>> 24) - 128) * .052 + ((hash & 63) === 0 ? 20 : 0);
        const back = Math.min(1, (top - y) / (12 + rise * .34));
        const front = Math.min(1, Math.max(0, (fold - y) / 6));
        const light = (1 - front) * (back * (42 + slope * 7))
          + front * (6 + (fold - y) * .47 - slope * 5);
        const offset = index * 4;
        pixels[offset] = 252 - light + grain;
        pixels[offset + 1] = 254 - light * .64 + grain;
        pixels[offset + 2] = 255 - light * .39 + grain;
        pixels[offset + 3] = 255 * (top - y);
      }
    }
    g.putImageData(this.pixels, 0, 0);
    this.dirty = false;
    this.bankUpdated = this.time;
  }

  destroy() {
    this.branches?.destroy();
    this.branches = undefined;
    this.gpu?.destroy();
    this.atlas.width = this.atlas.height = this.bank.width = this.bank.height = 0;
    this.flakes.length = 0;
    this.pixels = undefined;
  }
}
