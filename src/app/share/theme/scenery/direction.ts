import type {Brush} from './paint';

/** A similarity transform in stage coordinates. The GPU looks through its
 * inverse while the animator works in the original coordinates of a cel. */
export type Pose = readonly [number, number, number, number];

/** Visible left edge of the stage, and the three relevant panel edges. */
export interface SafeFrame {
  top: number;
  bottom: number;
  crop: number;
  left: number;
}

export interface Shot {
  seconds: number;
  extra: number;
  rear?: Pose;
  distant: Pose;
  near: Pose;
  /** Named, unitless envelopes shared with the lighting shader. */
  light: Record<string, number>;
}

export function pose(x: number, y: number, dx: number, dy: number, zoom = 1, roll = 0): Pose {
  const a = zoom * Math.cos(roll), b = zoom * Math.sin(roll);
  return [a, b, x + dx - a * x + b * y, y + dy - b * x - a * y];
}

/** Preserve the two figures in a tall window. Constrain the camera, never
 * the actors: their feet, hands and props all stay on the same plane. */
export function foregroundPose(safe: SafeFrame | undefined, left: number, right: number,
                               x: number, y: number, dx: number, dy: number, zoom: number): Pose {
  if (safe && safe.crop>0) {
    const min=safe.crop+13, max=safe.left-12;
    const space=(max-min)/(right-left);
    zoom=Math.min(zoom,Math.max(1,space));
    dx=Math.max(min-x+(x-left)*zoom,Math.min(dx,max-x+(x-right)*zoom));
  }
  return pose(x,y,dx,dy,zoom);
}

export function project([a, b, dx, dy]: Pose, x: number, y: number): [number, number] {
  return [x * a - y * b + dx, x * b + y * a + dy];
}

export function mount(ctx: Brush, [a, b, dx, dy]: Pose): void {
  ctx.transform(a, b, -b, a, dx, dy);
}

export function unit(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function ease(start: number, end: number, time: number): number {
  const f = unit((time - start) / (end - start));
  return f * f * (3 - 2 * f);
}

export function reach(time: number, start: number, peak: number, hold: number, end: number): number {
  return ease(start, peak, time) * (1 - ease(hold, end, time));
}
