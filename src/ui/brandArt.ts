import { MARK } from '../brand';

/** The brand tile (gradient + white glyph) drawn to a canvas: PDF headers, 3D patches. */
export function brandMarkCanvas(px = 160): HTMLCanvasElement {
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
  return c;
}
