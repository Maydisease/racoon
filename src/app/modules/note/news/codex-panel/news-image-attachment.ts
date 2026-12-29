import { NewsApi } from '../news.api';

// Keep the output limits in sync with codex_harness/news_input.rs.
export const MAX_NEWS_IMAGES = 4;
const MAX_EDGE = 2560;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SOURCE_BYTES = 16 * 1024 * 1024;
export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif';

export type NewsImageSource = File | { coverKey: string } | { articleId: string; url: string };
export interface NewsImageDraft {
  preview: string;
  dataUrl: string;
}

export class ImageTooLarge extends Error {}

function renderImage(image: HTMLImageElement, edge: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(), type, quality));
}

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function prepareNewsImage(source: NewsImageSource, api: NewsApi): Promise<NewsImageDraft> {
  let src: string;
  let mime: string;
  if (source instanceof File) {
    if (source.size > MAX_SOURCE_BYTES) throw new ImageTooLarge();
    if (!source.size || !IMAGE_TYPES.split(',').includes(source.type)) throw new Error();
    mime = source.type;
    src = URL.createObjectURL(source);
  } else {
    const data = 'coverKey' in source
      ? await api.readCoverBase64(source.coverKey)
      : await api.readInlineImage(source.articleId, source.url);
    if (!data?.data_b64 || !IMAGE_TYPES.split(',').includes(data.mime)) throw new Error();
    mime = data.mime;
    src = `data:${mime};base64,${data.data_b64}`;
  }

  const image = new Image();
  try {
    image.src = src;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
    if (image.naturalWidth * image.naturalHeight > 40_000_000) throw new ImageTooLarge();
    const preview = renderImage(image, 240).toDataURL('image/jpeg', .86);
    // Keep small cached charts intact. Local files are re-encoded to strip
    // metadata, and animated images contribute a single still frame.
    if ('coverKey' in source && (mime === 'image/png' || mime === 'image/jpeg')
        && Math.max(image.naturalWidth, image.naturalHeight) <= MAX_EDGE
        && src.length <= MAX_BYTES * 4 / 3) {
      return { preview, dataUrl: src };
    }
    const canvas = renderImage(image, MAX_EDGE);
    try {
      let blob = await encode(canvas, mime === 'image/png' ? 'image/png' : 'image/jpeg', .93);
      if (blob.size > MAX_BYTES) blob = await encode(canvas, 'image/jpeg', .88);
      if (blob.size > MAX_BYTES) blob = await encode(canvas, 'image/jpeg', .72);
      if (blob.size > MAX_BYTES) throw new ImageTooLarge();
      return { preview, dataUrl: await asDataUrl(blob) };
    } finally {
      canvas.width = canvas.height = 0;
    }
  } finally {
    if (source instanceof File) URL.revokeObjectURL(src);
  }
}
