export interface PmJsonMark {
  type: string;
  attrs?: Record<string, any>;
}

export interface PmJsonNode {
  type: string;
  attrs?: Record<string, any>;
  content?: PmJsonNode[];
  marks?: PmJsonMark[];
  text?: string;
}

export interface RacoonImageAssetInfo {
  url: string;
  width?: number;
  height?: number;
  failed?: boolean;
}

export type RacoonImageResolver = (src: string, attempt?: number) => Promise<RacoonImageAssetInfo | null>;
export type RacoonImageSyncResolver = (src: string) => RacoonImageAssetInfo | null;

export interface RacoonImageHandlers {
  resolveImageSync?: RacoonImageSyncResolver;
  resolveImage?: RacoonImageResolver;
  onImageClick?: (src: string, alt: string, imgEl: HTMLImageElement) => void;
  zoomTrigger?: 'image' | 'button';
  enableResize?: boolean;
  onImageResizeStart?: (src: string, imgEl: HTMLImageElement, wrapEl: HTMLElement) => void;
  onImageSelect?: (pos: number, imgEl: HTMLImageElement, wrapEl: HTMLElement) => void;
}

export interface WysiwygSearchRange {
  from: number;
  to: number;
}
