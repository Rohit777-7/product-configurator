import type { Configuration, PanelDefinition, ProductDefinition } from './types';

export type WallSide = Exclude<PanelDefinition['side'], 'top'>;
export type WallKind = 'full' | 'half';

/** Sides are filled in this order: back first, the front stays open longest. */
export const WALL_SIDE_ORDER: WallSide[] = ['back', 'left', 'right', 'front'];

/**
 * Which side carries which wall, from the add-on quantities: full walls
 * take the first free sides, half walls the next ones (at most one wall
 * per side; extra units are spares).
 */
export function wallLayout(product: ProductDefinition, addons: Configuration['addons']): Partial<Record<WallSide, WallKind>> {
  const out: Partial<Record<WallSide, WallKind>> = {};
  let next = 0;
  for (const kind of ['full', 'half'] as const) {
    for (const addon of product.addons.filter((a) => a.wall === kind)) {
      for (let i = 0; i < (addons[addon.id] ?? 0) && next < WALL_SIDE_ORDER.length; i++) out[WALL_SIDE_ORDER[next++]] = kind;
    }
  }
  return out;
}
