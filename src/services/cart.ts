import { activePanels, optionLabel } from '../core/configuration';
import type { Configuration, ProductDefinition, Quote } from '../core/types';
import { EMBED_SOURCE, isEmbedded, parentOrigin } from './embedBridge';

/** Shopify AJAX Cart API format (`POST /cart/add.js`). */
export interface CartLine {
  id: number | string;
  quantity: number;
  properties?: Record<string, string>;
}

export interface CartPayload {
  items: CartLine[];
}

export interface CartResult {
  ok: boolean;
  message: string;
  cartUrl?: string;
}

export interface CartAdapter {
  readonly name: string;
  addToCart(payload: CartPayload): Promise<CartResult>;
}

export interface CartReferences {
  configurationId: string;
  productionPdfUrl?: string;
  previewUrl?: string;
}

/**
 * Translate a priced configuration into Shopify cart lines.
 *
 *  • main line   – the size × frame variant, with visible line-item properties
 *                  for the customer and hidden `_` properties for operations
 *  • extra lines – one per chargeable option / customisation fee / add-on,
 *                  each mapped to its own Shopify variant (fee products), and
 *                  linked back to the main line via `_configuration_id`.
 *
 * Volume discounts are expected to be an automatic discount in Shopify (or a
 * Cart Transform function keyed on `_quote_id`), so they are not lines here.
 */
export function buildCartPayload(
  product: ProductDefinition,
  config: Configuration,
  quote: Quote,
  refs: CartReferences,
): CartPayload {
  const customized = activePanels(product, config.addons).filter((p) => config.panels[p.id].elements.length > 0);
  const visible: Record<string, string> = {};
  for (const group of product.optionGroups) {
    visible[group.label] = optionLabel(product, group.id, config.options[group.id]);
  }
  visible['Custom panels'] = customized.length ? customized.map((p) => p.label).join(', ') : 'Solid colour';

  const hidden: Record<string, string> = {
    _configuration_id: refs.configurationId,
    _quote_id: quote.quoteId,
    _quote_total: quote.total.toFixed(2),
  };
  if (refs.productionPdfUrl) hidden._production_pdf = refs.productionPdfUrl;
  if (refs.previewUrl) hidden._preview_image = refs.previewUrl;

  const items: CartLine[] = [];
  for (const line of quote.lines) {
    if (!line.shopifyVariantId || line.kind === 'discount') continue;
    if (line.kind === 'base') {
      items.push({ id: Number(line.shopifyVariantId), quantity: line.quantity, properties: { ...visible, ...hidden } });
    } else {
      items.push({
        id: Number(line.shopifyVariantId),
        quantity: line.quantity,
        properties: { For: product.name, _configuration_id: refs.configurationId },
      });
    }
  }
  return { items };
}

/** Same-origin Shopify storefront (configurator served from the theme). */
export class ShopifyAjaxCartAdapter implements CartAdapter {
  readonly name = 'Shopify AJAX Cart API';
  private root: string;
  constructor(root = '/') {
    this.root = root.endsWith('/') ? root : `${root}/`;
  }
  async addToCart(payload: CartPayload): Promise<CartResult> {
    const res = await fetch(`${this.root}cart/add.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { description?: string };
      return { ok: false, message: err.description ?? `Cart error ${res.status}` };
    }
    return { ok: true, message: 'Added to cart', cartUrl: `${this.root}cart` };
  }
}

/**
 * Embedded in an iframe on the Shopify product page: the parent page (theme
 * snippet in /shopify) performs the `/cart/add.js` call on its own origin.
 */
export class PostMessageCartAdapter implements CartAdapter {
  readonly name = 'Parent page (postMessage → Shopify)';
  addToCart(payload: CartPayload): Promise<CartResult> {
    const requestId = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve({ ok: false, message: 'The store page did not respond.' });
      }, 10_000);
      const onMessage = (e: MessageEvent) => {
        const data = e.data as { source?: string; type?: string; requestId?: string; ok?: boolean; message?: string };
        if (data?.source !== EMBED_SOURCE || data.type !== 'add-to-cart:result' || data.requestId !== requestId) return;
        if (parentOrigin() !== '*' && e.origin !== parentOrigin()) return;
        clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        resolve({ ok: !!data.ok, message: data.message ?? (data.ok ? 'Added to cart' : 'Could not add to cart') });
      };
      window.addEventListener('message', onMessage);
      window.parent.postMessage({ source: EMBED_SOURCE, type: 'add-to-cart', requestId, payload }, parentOrigin());
    });
  }
}

/** Demo adapter: records the payload so it can be inspected in the UI. */
export class MockCartAdapter implements CartAdapter {
  readonly name = 'Mock Shopify cart';
  lastPayload: CartPayload | null = null;
  async addToCart(payload: CartPayload): Promise<CartResult> {
    await new Promise((r) => setTimeout(r, 400));
    this.lastPayload = payload;
    console.info('[mock shopify] POST /cart/add.js', payload);
    return { ok: true, message: 'Added to (mock) Shopify cart' };
  }
}

export function createCartAdapter(): CartAdapter {
  if (isEmbedded()) return new PostMessageCartAdapter();
  if (import.meta.env.VITE_SHOPIFY_CART_ROOT) return new ShopifyAjaxCartAdapter(import.meta.env.VITE_SHOPIFY_CART_ROOT);
  return new MockCartAdapter();
}
