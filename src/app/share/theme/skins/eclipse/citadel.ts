import { spanOffset } from '../../scenery/stage';
import { bridge } from './citadel/bridge';
import { cathedral } from './citadel/cathedral';
import { gate } from './citadel/gate';
import { Plate } from './citadel/plate';
import { foreground, frontShelves, highShelf, middleShelf, rightShelf } from './citadel/strata';
import { outerWard, undercroft, upperWard, westernWard } from './citadel/wards';

/** Paint once, from the highest distant spires to the broken lip below the gate.
 * Separate seeds keep the geology stable when the skyline changes. */
export function paintRamparts(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineJoin = 'round';
  const towers = new Plate(ctx, 0x112ce5);
  const stone = new Plate(ctx, 0x52b007);
  undercroft(new Plate(ctx, 0x393855));
  upperWard(towers);
  cathedral(towers);
  westernWard(towers);
  highShelf(stone);
  middleShelf(stone);
  rightShelf(stone);
  ctx.restore();
}

export function paintCitadel(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.lineJoin = 'round';
  const towers = new Plate(ctx, 0x726ae5);
  const stone = new Plate(ctx, 0x936884);
  outerWard(towers);
  frontShelves(stone);
  gate(towers);
  bridge(towers);
  foreground(stone);
  ctx.restore();
}

// The furnace glows through the rose window and a handful of volcanic vents.
// Drifting flecks use a fixed phase so frame skips and restarts are harmless.
const vents = [
  [1415, 232, 26], [1099, 530, 13], [919, 554, 12], [1314, 507, 10],
  [829, 620, 8], [1091, 680, 12], [1388, 903, 21], [1514, 852, 19],
];

export function animateCitadel(ctx: CanvasRenderingContext2D, t: number, extra: number, upper: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < vents.length; i++) {
    // The right plate is already translated by the full amount. Vents on
    // the middle terraces follow the smaller shift of their rock faces.
    const [anchor, y, radius] = vents[i];
    if ((i<4)!==upper) continue;
    const x = anchor + spanOffset(anchor, extra) - extra;
    const pulse = Math.sin(t * 1.27 + i * 3.67) + .38 * Math.sin(t * 3.15 + i);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, '#ff370d');
    glow.addColorStop(1, '#f2210700');
    ctx.globalAlpha = .123 + pulse * .075;
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#ff7c38';
    for (let j = 0; j < 3; j++) {
      const phase = i * 1.618 + j * .427;
      const f = (phase + t * (.132 + j * .028)) % 1;
      ctx.globalAlpha = .65 * Math.sin(Math.PI * f) ** 2;
      ctx.fillRect(x + Math.sin(phase * 4 + f * 8) * radius * .38 - 16 * f,
        y - f * (32 + 7 * j), .69 + .14 * j, 1.29 + .3 * j);
    }
  }
  ctx.restore();
}
