import { uid } from './configuration';
import type { Asset } from './types';

export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_EDGE = 1600;
const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Normalise an uploaded logo: decode, cap the resolution and re-encode as PNG
 * (keeps transparency, rasterises SVG). In production this would be followed
 * by an upload to an asset service, and `src` would become a CDN URL.
 */
export async function fileToAsset(file: File): Promise<Asset> {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) throw new Error('Please upload a PNG, JPG, WEBP or SVG image.');
  if (file.size > MAX_BYTES) throw new Error('Image is larger than 15 MB.');

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1000;
    let h = img.naturalHeight || 1000;
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return { id: uid('asset'), name: file.name, mime: 'image/png', width: w, height: h, src: canvas.toDataURL('image/png') };
  } finally {
    URL.revokeObjectURL(url);
  }
}
