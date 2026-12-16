import type { ProductDefinition } from '../core/types';
import { canopyTent } from './canopy-tent/definition';

/**
 * All configurable products. Adding a product = adding a definition here
 * (plus its GLB and price book on the API side). No engine changes needed.
 */
export const products: Record<string, ProductDefinition> = {
  [canopyTent.id]: canopyTent,
};

export const DEFAULT_PRODUCT_ID = canopyTent.id;

export function getProduct(id: string | null | undefined): ProductDefinition {
  return (id && products[id]) || products[DEFAULT_PRODUCT_ID];
}
