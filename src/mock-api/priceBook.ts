/**
 * MOCK SERVER DATA – in production this lives in the pricing/CRM backend
 * (or is synced from Shopify). The UI never imports this file directly; it
 * is only reachable through `PricingService`.
 *
 * Every chargeable line is backed by a Shopify variant so the cart can be
 * built from the quote alone (see README → Shopify integration).
 */

export interface PricedItem {
  price: number;
  shopifyVariantId: string;
}

export interface ProductPriceBook {
  currency: string;
  /** Main product variants: size × frame. */
  variants: Record<string, Record<string, PricedItem>>;
  /** Option surcharges (per tent). */
  optionSurcharges: Record<string, Record<string, PricedItem>>;
  /** Display names of surcharge lines. */
  optionLabels: Record<string, { group: string; values: Record<string, string> }>;
  /** Fee per customised panel, by panel group (per tent). */
  customization: Record<string, PricedItem & { label: string }>;
  /** Extra fee per panel that carries uploaded artwork (colour-matching / prepress). */
  imagePrepress: PricedItem & { label: string };
  /** Add-ons, optionally priced per size. */
  addons: Record<string, { label: string; bySize?: Record<string, PricedItem>; flat?: PricedItem }>;
  rush: PricedItem;
  /** Quantity breaks applied to the tent subtotal. */
  volumeDiscounts: Array<{ minQty: number; percent: number }>;
}

const v = (price: number, id: number): PricedItem => ({ price, shopifyVariantId: String(id) });

export const priceBooks: Record<string, ProductPriceBook> = {
  'canopy-tent': {
    currency: 'USD',
    variants: {
      '5x5': { standard: v(399, 44100101), commercial: v(529, 44100102), 'heavy-duty': v(679, 44100103) },
      '6.5x6.5': { standard: v(469, 44100201), commercial: v(599, 44100202), 'heavy-duty': v(749, 44100203) },
      '8x8': { standard: v(549, 44100301), commercial: v(699, 44100302), 'heavy-duty': v(879, 44100303) },
      '10x10': { standard: v(649, 44100401), commercial: v(849, 44100402), 'heavy-duty': v(1049, 44100403) },
    },
    optionSurcharges: {
      frameColor: { silver: v(0, 44200001), black: v(39, 44200002), white: v(39, 44200003) },
      fabric: { polyester: v(0, 44210001), satin: v(59, 44210002), canvas: v(89, 44210003), vinyl: v(119, 44210004) },
    },
    optionLabels: {
      frameColor: { group: 'Frame colour', values: { black: 'Black', white: 'White' } },
      fabric: { group: 'Fabric', values: { satin: 'Satin sheen', canvas: 'Heavy canvas 600D', vinyl: 'Coated vinyl' } },
    },
    customization: {
      roof: { label: 'Custom roof artwork', ...v(35, 44300001) },
      valance: { label: 'Custom valance artwork', ...v(15, 44300002) },
      wall: { label: 'Custom sidewall artwork', ...v(25, 44300004) },
    },
    imagePrepress: { label: 'Logo prepress & colour match', ...v(10, 44300003) },
    addons: {
      'full-wall': {
        label: 'Full sidewall',
        bySize: { '5x5': v(139, 44400101), '6.5x6.5': v(169, 44400102), '8x8': v(199, 44400103), '10x10': v(249, 44400104) },
      },
      'half-wall': {
        label: 'Half wall',
        bySize: { '5x5': v(89, 44400201), '6.5x6.5': v(109, 44400202), '8x8': v(129, 44400203), '10x10': v(149, 44400204) },
      },
      weights: { label: 'Weight bags (set of 4)', flat: v(59, 44400301) },
      'roller-bag': { label: 'Roller bag upgrade', flat: v(79, 44400401) },
    },
    rush: v(99, 44500001),
    volumeDiscounts: [
      { minQty: 10, percent: 15 },
      { minQty: 5, percent: 10 },
      { minQty: 2, percent: 5 },
    ],
  },
};
