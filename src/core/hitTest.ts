import { measureElement } from './render/panelRenderer';
import type { Asset, DesignElement, ModelVariant, PanelDefinition, PanelDesign } from './types';

export interface PanelHit {
  panelId: string;
  /** Normalised artboard coordinates (0..1). */
  x: number;
  y: number;
}

/** Map a UV coordinate on the model back to a panel and artboard position. */
export function uvToPanel(u: number, v: number, panels: PanelDefinition[], variant: ModelVariant): PanelHit | null {
  for (const panel of panels) {
    const p = variant.uv[panel.id];
    if (!p) continue;
    const [rx, ry, rw, rh] = p.rect;
    if (u < rx || u > rx + rw || v < ry || v > ry + rh) continue;
    const quarter = p.rotation === 90 || p.rotation === 270;
    const W = quarter ? rh : rw;
    const H = quarter ? rw : rh;
    // Undo the placement transform: translate to rect centre, rotate back.
    const dx = u - (rx + rw / 2);
    const dy = v - (ry + rh / 2);
    const a = (-p.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(a) - dy * Math.sin(a) + W / 2;
    const ly = dx * Math.sin(a) + dy * Math.cos(a) + H / 2;
    const x = lx / W;
    const y = ly / H;
    if (panel.shape === 'triangle' && Math.abs(x - 0.5) > y / 2 + 0.01) continue;
    return { panelId: panel.id, x, y };
  }
  return null;
}

/** Topmost element under a normalised artboard point. */
export function elementAt(
  design: PanelDesign,
  x: number,
  y: number,
  aspect: number,
  assets: Record<string, Asset>,
): DesignElement | null {
  const W = 1000 * aspect;
  const H = 1000;
  for (let i = design.elements.length - 1; i >= 0; i--) {
    const el = design.elements[i];
    const { w, h } = measureElement(el, W, H, assets);
    const dx = (x - el.x) * W;
    const dy = (y - el.y) * H;
    const a = (-el.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return el;
  }
  return null;
}
