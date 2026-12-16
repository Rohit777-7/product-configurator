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
  private shading: HTMLCanvasElement | null = null;
  private shadingSource: CanvasImageSource | null = null;

  constructor(product: ProductDefinition, resolution: number) {
    this.product = product;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = resolution;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /**
   * Use the artist's baked fabric texture as a shading layer. Its luminance,
   * normalised so flat fabric = 1.0, is multiplied over the print – folds,
   * seams and creases then darken the customer's artwork like real cloth.
   * Only used for the 3D preview; production artwork stays flat.
   */
  setShading(source: CanvasImageSource | null, strength = 0.9) {
    if (source === this.shadingSource) return;
    this.shadingSource = source;
    if (!source) {
      this.shading = null;
      return;
    }
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size);
    const px = data.data;
    const hist = new Uint32Array(256);
    const lum = new Uint8ClampedArray(size * size);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const l = (px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722) | 0;
      lum[j] = l;
      hist[l]++;
    }
    // The most common luminance is the flat, unwrinkled fabric.
    let ref = 1;
    for (let l = 1; l < 256; l++) if (hist[l] > hist[ref]) ref = l;
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      const shade = Math.min(1, lum[j] / ref);
      const v = 255 * (1 - (1 - shade) * strength);
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    this.shading = c;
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

    if (this.shading) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.shading, 0, 0, S, S);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}
