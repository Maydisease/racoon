/** Artwork coordinates are independent of the window size and display density.
 * Only the transparent moving layers are painted at frame rate. The still
 * background and all layer filenames are relative to the skin's motion folder.
 */
export interface LockMotion {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly layers: readonly string[];
  draw(ctx: CanvasRenderingContext2D, seconds: number, images: readonly HTMLImageElement[]): void;
}

/** A renderer that needs a dedicated graphics context. The host owns the
 * frame clock and only mounts the canvas after its first successful draw. */
export interface LockSurface {
  /** Restore an exact frame after a context loss, even with a stopped clock. */
  prepareAt?(seconds: number): Promise<void>;
  /** The centred panel's edges as fractions of the viewport. */
  draw(seconds: number, pixelWidth: number, pixelHeight: number, panel?: PanelBounds): void;
  /** Animated line work on the host's transparent plane, above the surface. */
  drawOverlay?(ctx: CanvasRenderingContext2D, seconds: number): void;
  destroy(): void;
}

export interface PanelBounds {
  top: number;
  bottom: number;
  left: number;
}

export interface LockSurfaceMotion {
  readonly layers: readonly string[];
  /** Optional small, still rendition for the appearance gallery. */
  paintPreview?(canvas: HTMLCanvasElement, signal: AbortSignal, cacheKey?: string): Promise<void>;
  createSurface(
    canvas: HTMLCanvasElement, images: readonly HTMLImageElement[], signal: AbortSignal, software?: boolean,
    cacheKey?: string,
  ): Promise<LockSurface>;
}

export type LoadLockMotion = () => Promise<{motion: LockMotion | LockSurfaceMotion}>;
