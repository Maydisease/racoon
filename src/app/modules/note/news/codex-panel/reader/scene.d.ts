export interface ReaderScene {
  setActive(active: boolean): void;
  dispose(): void;
}

export function prepareLandscape(root: HTMLElement): void;

export function createReader(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<ReaderScene>;
