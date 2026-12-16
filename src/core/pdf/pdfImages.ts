import { MARK } from '../../brand';
import { renderPanelToCanvas, traceSafeArea } from '../render/panelRenderer';
import type { Asset, PanelDesign, PanelShape } from '../types';

/**
 * Canvas-side helpers for the production PDF. jsPDF only places images, so
 * anything with rounded corners, gradients or overlays is composed here first.
 */

/** The brand tile (gradient + white glyph) as a PNG, for headers and the cover. */
export function brandMarkPng(px = 160): string {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  const k = px / 40;
  ctx.scale(k, k);
  const g = ctx.createLinearGradient(0, 0, 40, 40);
  g.addColorStop(0, MARK.gradient[0]);
  g.addColorStop(1, MARK.gradient[1]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(0, 0, 40, 40, MARK.tileRadius);
  ctx.fill();
  ctx.fillStyle = '#fff';
  for (const d of [MARK.roof, MARK.band, MARK.pole]) ctx.fill(new Path2D(d));
  return c.toDataURL('image/png');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Preview image failed to decode'));
    img.src = src;
  });
}

/**
 * Crops a 3D render to the card's aspect ratio (cover-fit) and rounds its
 * corners against the white page, so the PDF gets a clean photo card without
 * relying on PDF clipping paths.
 */
export async function previewCard(
  dataUrl: string,
  aspect: number,
  widthPx: number,
  radiusPx: number,
  backdrop: string,
): Promise<string> {
  const img = await loadImage(dataUrl);
  const W = Math.round(widthPx);
  const H = Math.round(widthPx / aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, radiusPx);
  ctx.clip();
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, W, H);
  const s = Math.max(W / img.width, H / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.restore();
  return c.toDataURL('image/jpeg', 0.9);
}

/** Print artwork with the dashed safe-area guide drawn over it (proof only). */
export function panelProofPng(
  design: PanelDesign,
  shape: PanelShape,
  aspect: number,
  longEdgePx: number,
  assets: Record<string, Asset>,
): string {
  const art = renderPanelToCanvas(design, shape, aspect, longEdgePx, assets);
  const ctx = art.getContext('2d')!;
  const W = art.width;
  const H = art.height;
  const unit = Math.max(W, H) / 400;
  ctx.save();
  traceSafeArea(ctx, shape, W, H);
  ctx.setLineDash([unit * 4, unit * 3]);
  // Two passes keep the guide legible on light and dark backgrounds.
  ctx.lineWidth = unit * 1.6;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.stroke();
  ctx.lineWidth = unit * 0.8;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();
  ctx.restore();
  return art.toDataURL('image/png');
}

/** An uploaded asset on a light checkerboard, so transparency is visible. */
export function assetThumbPng(img: CanvasImageSource, width: number, height: number, px = 160): string {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  const cell = px / 10;
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#eceae5' : '#f8f7f4';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const pad = px * 0.1;
  const s = Math.min((px - pad * 2) / width, (px - pad * 2) / height);
  const w = width * s;
  const h = height * s;
  ctx.drawImage(img, (px - w) / 2, (px - h) / 2, w, h);
  return c.toDataURL('image/png');
}
