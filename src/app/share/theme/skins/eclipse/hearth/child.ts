import type {Brush} from '../../../scenery/paint';
import {Pen, Sign, V} from './brush';
import {drawBody, locate, marks} from './figure';

export interface ChildPose {
  /** Story time in seconds. The rig has no advancing clock. */
  t: number;
  /** Point on the ground between the feet and standing height, in paper units. */
  x: number;
  y: number;
  height: number;
  face?: Sign;
  back?: boolean;
  /** One unit per footfall, independent of frame rate. A step spans .32 × height. */
  step?: number;
  /** Horizontal length of each step in multiples of the normal stride. */
  stride?: number;
  /** Zero for standing, .65 for walking, 1 for running. */
  pace?: number;
  /** Forward lean in radians, in addition to gait and crouching. */
  bend?: number;
  crouch?: number;
  /** Positive values pitch the head up. */
  look?: number;
  raise?: number;
  carry?: 'both' | 'handle' | 'none';
  glow?: number;
  wind?: number;
  /** Fraction torn from the nearer end of the scarf during the bird rescue. */
  torn?: number;
  /** Exact stage coordinates to meet another prop. Both hands follow. */
  wick?: readonly [number,number];
  smile?: number;
  worry?: number;
  tear?: number;
  /** A tear keeps falling while the wetness of the lid fades. */
  tearFlow?: number;
  blink?: number;
  mouth?: number;
  /** Horizontal gaze in local coordinates, from -1 to 1. */
  gaze?: number;
  /** Ambient warmth of the room or reflected light on a cold face. */
  warmth?: number;
}

export interface ChildMarks {
  head: V;
  wick: V;
  handle: V;
  base: V;
}

export function childMarks(pose: ChildPose): ChildMarks {
  return marks(locate({...pose,role:'child'}));
}

export function drawChild(ctx: Brush, pose: ChildPose): ChildMarks {
  const rig = locate({...pose,role:'child'});
  ctx.save();
  drawBody(new Pen(ctx),rig);
  ctx.restore();
  return marks(rig);
}
