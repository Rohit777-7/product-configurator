import type { Configuration, ModelVariant, ProductDefinition } from '../types';
import { drawPanel } from './panelRenderer';

/**
 * Composites every panel artboard into the model's UV texture space.
 *
 * Each panel is drawn upright (exactly as in the 2D editor) and then placed
 * into its UV rectangle with the rotation recorded in the product definition.
 * The result is used as the `map` of the print material in the 3D viewer.
 */
export class AtlasRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private product: ProductDefinition;

  constructor(product: ProductDefinition, resolution: number) {
    this.product = product;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = resolution;
    this.ctx = this.canvas.getContext('2d')!;
  }

  render(config: Configuration, variant: ModelVariant) {
    const { ctx, product } = this;
    const S = this.canvas.width;
    const bleedPx = Math.max(2, S * 0.004);

    // 1. Base fill so hems, seams and gaps between panels are never unprinted.
    const firstPanel = config.panels[product.panels[0].id];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = firstPanel?.background ?? '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // 2. Rectangular panels first (with a generous colour bleed toward their
    //    neighbours), then shaped panels on top.
    const ordered = [...product.panels].sort((a, b) => (a.shape === 'rect' ? 0 : 1) - (b.shape === 'rect' ? 0 : 1));

    for (const panel of ordered) {
      const placement = variant.uv[panel.id];
      const design = config.panels[panel.id];
      if (!placement || !design) continue;

      const [nx, ny, nw, nh] = placement.rect;
      const rx = nx * S;
      const ry = ny * S;
      const rw = nw * S;
      const rh = nh * S;
      const quarter = placement.rotation === 90 || placement.rotation === 270;
      const W = quarter ? rh : rw;
      const H = quarter ? rw : rh;

      if (panel.shape === 'rect') {
        const pad = S * 0.012;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = design.background;
        ctx.fillRect(rx - pad, ry - pad, rw + pad * 2, rh + pad * 2);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(rx + rw / 2, ry + rh / 2);
      ctx.rotate((placement.rotation * Math.PI) / 180);
      ctx.translate(-W / 2, -H / 2);
      drawPanel(ctx, design, panel.shape, W, H, config.assets, bleedPx);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
