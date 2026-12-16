/**
 * Storefront brand. One place to rename / re-skin the configurator:
 * the top bar, preloader, favicon (index.html), PDF and page title read it.
 */
export const BRAND = {
  name: 'Tendra',
  descriptor: 'Custom canopy studio',
  /** Short line used by the preloader. */
  promise: ['Design it in 2D. See it in 3D.', 'Printed for real.'],
} as const;

/**
 * Logo mark on a 40 × 40 grid: a canopy roof over a valance band, with the
 * centre pole forming a "T" – the tent and the initial in one glyph.
 */
export const MARK = {
  roof: 'M8 18.6 20 8.4l12 10.2Z',
  band: 'M8 20.8h24v3.4H8Z',
  pole: 'M18.3 26.2h3.4v6.6h-3.4Z',
  tileRadius: 11.5,
  gradient: ['#5b86ff', '#1c43d6'] as const,
} as const;
