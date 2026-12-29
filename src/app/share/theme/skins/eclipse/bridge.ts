import {Plate} from './citadel/plate';
import {viaduct} from './bridge/viaduct';
import {stairs} from './bridge/steps';
import {chains} from './bridge/chains';
import {foreground, rubble} from './bridge/scree';
import {carry} from './bridge/lantern';
import {wayfarer} from './bridge/wayfarer';
import type {EclipseShot} from './direction';

/** The near end of the causeway, in 1586 × 992 paper coordinates. */
export function paintBridge(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineJoin = 'round';
  viaduct(new Plate(ctx, 0x52f038));
  stairs(new Plate(ctx, 0x46601));
  rubble(new Plate(ctx, 0x6371));
  chains(new Plate(ctx, 0x63430));
  foreground(new Plate(ctx, 0x9281));
  ctx.restore();
}

export function animateBridge(ctx: CanvasRenderingContext2D, shot: EclipseShot): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  wayfarer(new Plate(ctx, 0x13883), shot);
  carry(ctx,shot);
  ctx.restore();
}
