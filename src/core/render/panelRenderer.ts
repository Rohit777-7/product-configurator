import type { Asset, DesignElement, PanelDesign, PanelShape, TextElement } from '../types';
import { imageCache } from './imageCache';

/**
 * Pure 2D rendering of a panel design.
 *
 * This single module is used by the 2D editor, the 3D texture atlas and the
 * PDF artwork pages, which guarantees that what the customer edits, what the
 * 3D preview shows and what production receives are pixel-identical.
 *
 * All drawing happens in "artboard space": (0,0) top-left, (W,H) bottom-right
 * of the upright panel. Callers position the artboard with ctx transforms.
 */

const LINE_HEIGHT = 1.15;

let measureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')!;
  return measureCtx;
}

function fontString(el: TextElement, px: number): string {
  return `${el.italic ? 'italic ' : ''}${el.fontWeight} ${px}px "${el.fontFamily}", sans-serif`;
}

function applyLetterSpacing(ctx: CanvasRenderingContext2D, px: number) {
  // Supported in all evergreen browsers; harmless no-op elsewhere.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
}

/** Size of an element in artboard pixels (before rotation). */
export function measureElement(
  el: DesignElement,
  W: number,
  H: number,
  assets: Record<string, Asset>,
): { w: number; h: number } {
  if (el.type === 'image') {
    const asset = assets[el.assetId];
    const w = el.width * W;
    const aspect = asset ? asset.height / asset.width : 1;
    return { w, h: w * aspect };
  }
  const ctx = getMeasureCtx();
  const px = Math.max(1, el.fontSize * H);
  ctx.font = fontString(el, px);
  applyLetterSpacing(ctx, el.letterSpacing * px);
  const lines = el.text.split('\n');
  const w = Math.max(...lines.map((l) => ctx.measureText(l || ' ').width));
  return { w: Math.max(w, px * 0.3), h: px * LINE_HEIGHT * lines.length };
}

export function tracePanelPath(ctx: CanvasRenderingContext2D, shape: PanelShape, W: number, H: number, bleed = 0) {
  ctx.beginPath();
  if (shape === 'triangle') {
    ctx.moveTo(-bleed, H + bleed);
    ctx.lineTo(W + bleed, H + bleed);
    ctx.lineTo(W / 2, -bleed * 2);
    ctx.closePath();
  } else {
    ctx.rect(-bleed, -bleed, W + bleed * 2, H + bleed * 2);
  }
}

/**
 * Print-safe area: artwork inside it stays clear of seams, hems and the
 * hip lines where neighbouring roof panels meet. Triangles are inset
 * about their incentre; rectangles get a fixed margin.
 */
export function traceSafeArea(ctx: CanvasRenderingContext2D, shape: PanelShape, W: number, H: number) {
  ctx.beginPath();
  if (shape === 'triangle') {
    const side = Math.hypot(W / 2, H);
    const r = (W * H) / (W + 2 * side); // inradius
    const cx = W / 2;
    const cy = H - r;
    const k = Math.max(0, (r - SAFE_TRIANGLE * H) / r);
    const pt = (x: number, y: number) => [cx + (x - cx) * k, cy + (y - cy) * k] as const;
    ctx.moveTo(...pt(0, H));
    ctx.lineTo(...pt(W, H));
    ctx.lineTo(...pt(W / 2, 0));
    ctx.closePath();
  } else {
    const m = Math.min(W, H) * SAFE_RECT;
    ctx.rect(m, m, W - 2 * m, H - 2 * m);
  }
}

/** Safe-area insets, as a fraction of panel height / shorter side. */
export const SAFE_TRIANGLE = 0.07;
export const SAFE_RECT = 0.12;

function drawText(ctx: CanvasRenderingContext2D, el: TextElement, H: number) {
  const px = Math.max(1, el.fontSize * H);
  ctx.font = fontString(el, px);
  applyLetterSpacing(ctx, el.letterSpacing * px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = el.text.split('\n');
  const lh = px * LINE_HEIGHT;
  const top = -((lines.length - 1) * lh) / 2;
  lines.forEach((line, i) => {
    const y = top + i * lh;
    if (el.strokeColor && el.strokeWidth > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = el.strokeWidth * px * 2;
      ctx.strokeStyle = el.strokeColor;
      ctx.strokeText(line, 0, y);
    }
    ctx.fillStyle = el.color;
    ctx.fillText(line, 0, y);
  });
}

export function drawElement(
  ctx: CanvasRenderingContext2D,
  el: DesignElement,
  W: number,
  H: number,
  assets: Record<string, Asset>,
) {
  ctx.save();
  ctx.translate(el.x * W, el.y * H);
  ctx.rotate((el.rotation * Math.PI) / 180);
  if (el.type === 'text') {
    drawText(ctx, el, H);
  } else {
    const img = imageCache.get(assets[el.assetId]);
    if (img) {
      const { w, h } = measureElement(el, W, H, assets);
      if (el.flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    }
  }
  ctx.restore();
}

/**
 * Draw a full panel (background + elements) clipped to its shape.
 * `bleed` extends the clip/background outward (used in the UV atlas so
 * seams never show unprinted fabric).
 */
export function drawPanel(
  ctx: CanvasRenderingContext2D,
  design: PanelDesign,
  shape: PanelShape,
  W: number,
  H: number,
  assets: Record<string, Asset>,
  bleed = 0,
) {
  ctx.save();
  tracePanelPath(ctx, shape, W, H, bleed);
  ctx.clip();
  ctx.fillStyle = design.background;
  ctx.fillRect(-bleed, -bleed * 2, W + bleed * 2, H + bleed * 3);
  for (const el of design.elements) drawElement(ctx, el, W, H, assets);
  ctx.restore();
}

/** Render a panel to a standalone canvas (PDF artwork, thumbnails). */
export function renderPanelToCanvas(
  design: PanelDesign,
  shape: PanelShape,
  aspect: number,
  longEdgePx: number,
  assets: Record<string, Asset>,
): HTMLCanvasElement {
  const W = aspect >= 1 ? longEdgePx : Math.round(longEdgePx * aspect);
  const H = aspect >= 1 ? Math.round(longEdgePx / aspect) : longEdgePx;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  drawPanel(ctx, design, shape, W, H, assets);
  return canvas;
}
