import {Invoke} from '../services/invokeInterface.service';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

async function fetchImageBlob(src: string, imgEl: HTMLImageElement | null): Promise<{ blob: Blob; ext: string }> {
  try {
    const resp = await fetch(src);
    if (resp.ok) {
      const blob = await resp.blob();
      if (blob.size > 0) {
        const mime = (blob.type || 'image/png').toLowerCase();
        const ext = mime.includes('jpeg') || mime.includes('jpg')
          ? 'jpg'
          : mime.includes('webp')
            ? 'webp'
            : mime.includes('gif')
              ? 'gif'
              : 'png';
        return {blob, ext};
      }
    }
  } catch {
  }

  if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
    const canvas = document.createElement('canvas');
    canvas.width = imgEl.naturalWidth;
    canvas.height = imgEl.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(imgEl, 0, 0);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      canvas.width = 0;
      canvas.height = 0;
      if (pngBlob) {
        return {blob: pngBlob, ext: 'png'};
      }
    }
  }
  throw new Error('unable to extract image blob');
}

async function extractPngDataUrl(
  src: string,
  imgEl: HTMLImageElement | null,
): Promise<{ dataUrl: string; pngBlob: Blob }> {
  const {blob} = await fetchImageBlob(src, imgEl);
  if (blob.type === 'image/png') {
    const dataUrl = await blobToDataUrl(blob);
    return {dataUrl, pngBlob: blob};
  }

  // 非 PNG（如 JPEG / WebP / GIF）在前端无损栅格化为原始分辨率 PNG，再交给 Rust 写入系统剪贴板
  const canvas = document.createElement('canvas');
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(bmp, 0, 0);
    bmp.close();
  } else if (imgEl && imgEl.naturalWidth > 0) {
    canvas.width = imgEl.naturalWidth;
    canvas.height = imgEl.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(imgEl, 0, 0);
  } else {
    const dataUrl = await blobToDataUrl(blob);
    return {dataUrl, pngBlob: blob};
  }

  const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 0;
  canvas.height = 0;
  if (!pngBlob) {
    const dataUrl = await blobToDataUrl(blob);
    return {dataUrl, pngBlob: blob};
  }
  const dataUrl = await blobToDataUrl(pngBlob);
  return {dataUrl, pngBlob};
}

export async function copyImageToNativeClipboard(
  src: string,
  imgEl: HTMLImageElement | null = null,
): Promise<boolean> {
  try {
    const {dataUrl, pngBlob} = await extractPngDataUrl(src, imgEl);
    if ((window as any).__TAURI_IPC__) {
      const [err] = await Invoke.send<{ base64: string }, boolean>('easy_util_copy_image_ctrl', {base64: dataUrl});
      if (!err) {
        return true;
      }
    }
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({'image/png': pngBlob})]);
      return true;
    }
  } catch {
  }
  return false;
}
