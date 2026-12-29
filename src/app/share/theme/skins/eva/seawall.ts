import {brushes} from './seawall/ink';
import {poles} from './seawall/poles';
import {breakwater, causeway, nearBlocks} from './seawall/stone';
import {grass, wind} from './seawall/wind';
import {traveller} from './seawall/traveller';
import {reunion} from './seawall/reunion';
import type {SeaShot} from './direction';

export function paintSeawall(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  breakwater(brushes(ctx, 712));
  causeway(brushes(ctx, 315));
  nearBlocks(brushes(ctx, 3003));
  poles(brushes(ctx, 1906));
  grass(brushes(ctx, 609));
  ctx.restore();
}

export function animateSeawall(ctx: CanvasRenderingContext2D, shot: SeaShot): void {
  const b = brushes(ctx, 927);
  wind(b, shot.seconds, shot.wind);
  reunion(b, shot);
  traveller(b, shot);
}
