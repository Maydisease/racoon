import type {Brush, Cel, Painter} from './paint';

interface LocalSurface {destroy(): void}

/** Extra canvases, textures and programs live only for the shots using
 * them. A dissolve can have two independent sets alive at once. */
export class ReelSurfaces {
  private readonly items = new Map<() => LocalSurface | null, LocalSurface | null>();

  constructor(readonly software: boolean) {}

  get<T extends LocalSurface>(create: () => T | null): T | null {
    if (!this.items.has(create)) this.items.set(create, create());
    return this.items.get(create) as T | null;
  }

  destroy() {
    this.items.forEach(surface => surface?.destroy());
    this.items.clear();
  }
}

/** All shots share the original 1586 × 992 paper. Time is in seconds.
 * The painter's coordinate system is restored between shots. */
export interface ReelFrame {
  /** Time measured from the first frame of this sequence. */
  readonly time: number;
  readonly duration: number;
  /** Time from the beginning of the film. */
  readonly seconds: number;
  /** Visible rectangle in paper coordinates, before an individual camera move. */
  readonly view: readonly [number,number,number,number];
  /** The real login panel. Absent in the full-frame player. */
  readonly panel?: {left: number; top: number; right: number; bottom: number};
  /** Pre-rendered geometry in the order specified by the reel. */
  readonly layers: readonly Cel[];
  readonly surfaces?: ReelSurfaces;
  /** Draw the specified layer into the current transform. Defaults to its
   * declared bounds, including the original offset of a cropped drawing. */
  blit(index: number, x?: number, y?: number, w?: number, h?: number): void;
}

/** A self-contained location or set piece. Only the static painters run
 * in a worker. Animated geometry must be seekable from a single time sample. */
export interface Reel {
  readonly layers: readonly Painter[];
  draw(ctx: Brush, frame: ReelFrame): void;
}
