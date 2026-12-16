import type {
  Configuration,
  DesignElement,
  ImageElement,
  ModelVariant,
  PanelDefinition,
  PanelDesign,
  ProductDefinition,
  QuoteRequest,
  TextElement,
  UvPlacement,
} from './types';

export const uid = (prefix = 'el'): string =>
  `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

// ---------------------------------------------------------------------------
// Product geometry helpers
// ---------------------------------------------------------------------------

export function getModelVariant(product: ProductDefinition, options: Record<string, string>): ModelVariant {
  const group = product.optionGroups.find((g) => g.id === product.modelOption);
  const value = group?.values.find((v) => v.id === options[product.modelOption]);
  const variantId = value?.modelVariant ?? Object.keys(product.modelVariants)[0];
  return product.modelVariants[variantId];
}

export function getPrintScale(product: ProductDefinition, options: Record<string, string>): number {
  const group = product.optionGroups.find((g) => g.id === product.modelOption);
  return group?.values.find((v) => v.id === options[product.modelOption])?.printScale ?? 1;
}

/** Width / height of the upright artboard for a UV placement. */
export function placementAspect(p: UvPlacement): number {
  const [, , w, h] = p.rect;
  return p.rotation === 90 || p.rotation === 270 ? h / w : w / h;
}

export interface ArtboardSpec {
  panel: PanelDefinition;
  placement: UvPlacement;
  aspect: number;
  printWidthIn: number;
  printHeightIn: number;
}

export function getArtboard(
  product: ProductDefinition,
  options: Record<string, string>,
  panelId: string,
): ArtboardSpec {
  const panel = product.panels.find((p) => p.id === panelId);
  if (!panel) throw new Error(`Unknown panel ${panelId}`);
  const placement = getModelVariant(product, options).uv[panelId];
  const aspect = placementAspect(placement);
  const printWidthIn = panel.printWidthIn * getPrintScale(product, options);
  return { panel, placement, aspect, printWidthIn, printHeightIn: printWidthIn / aspect };
}

// ---------------------------------------------------------------------------
// Element factories
// ---------------------------------------------------------------------------

export function createTextElement(partial: Partial<TextElement> = {}): TextElement {
  return {
    id: uid('txt'),
    type: 'text',
    text: 'Your text',
    fontFamily: 'Arial',
    fontWeight: 700,
    italic: false,
    fontSize: 0.18,
    color: '#ffffff',
    strokeColor: '',
    strokeWidth: 0.06,
    letterSpacing: 0,
    x: 0.5,
    y: 0.5,
    rotation: 0,
    ...partial,
  };
}

export function createImageElement(assetId: string, partial: Partial<ImageElement> = {}): ImageElement {
  return {
    id: uid('img'),
    type: 'image',
    assetId,
    width: 0.4,
    flipX: false,
    x: 0.5,
    y: 0.6,
    rotation: 0,
    ...partial,
  };
}

export function cloneElement<T extends DesignElement>(el: T): T {
  return { ...el, id: uid(el.type === 'text' ? 'txt' : 'img') };
}

// ---------------------------------------------------------------------------
// Configuration lifecycle
// ---------------------------------------------------------------------------

function starterDesign(product: ProductDefinition, panel: PanelDefinition, background: string): PanelDesign {
  if (product.defaults.starter) {
    const { aspect } = getArtboard(product, product.defaults.options, panel.id);
    return { background, elements: product.defaults.starter(panel, aspect) };
  }
  if (panel.group === 'roof') {
    return {
      background,
      elements: [createTextElement({ text: 'YOUR LOGO', y: 0.7, fontSize: 0.1 })],
    };
  }
  return {
    background,
    elements: [createTextElement({ text: 'YOURBRAND.COM', fontSize: 0.36, y: 0.52 })],
  };
}

export function createDefaultConfiguration(product: ProductDefinition): Configuration {
  const panels: Record<string, PanelDesign> = {};
  for (const panel of product.panels) {
    panels[panel.id] = {
      ...starterDesign(product, panel, product.defaults.background),
      ...product.defaults.panelOverrides?.[panel.id],
    };
  }
  return {
    schemaVersion: 1,
    id: null,
    productId: product.id,
    options: { ...product.defaults.options },
    addons: Object.fromEntries(product.addons.map((a) => [a.id, 0])),
    quantity: 1,
    panels,
    assets: { ...product.defaults.assets },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Validate / migrate a configuration loaded from storage or a URL so that it
 * always matches the current product definition.
 */
export function normalizeConfiguration(product: ProductDefinition, input: unknown): Configuration {
  const fallback = createDefaultConfiguration(product);
  if (!input || typeof input !== 'object') return fallback;
  const raw = input as Partial<Configuration>;
  if (raw.schemaVersion !== 1 || raw.productId !== product.id) return fallback;

  const options = { ...fallback.options };
  for (const group of product.optionGroups) {
    const v = raw.options?.[group.id];
    if (v && group.values.some((x) => x.id === v)) options[group.id] = v;
  }
  const addons = { ...fallback.addons };
  for (const addon of product.addons) {
    const q = Number(raw.addons?.[addon.id] ?? 0);
    addons[addon.id] = Math.max(0, Math.min(addon.maxQuantity, Number.isFinite(q) ? Math.round(q) : 0));
  }
  const panels = { ...fallback.panels };
  for (const panel of product.panels) {
    const p = raw.panels?.[panel.id];
    if (p && typeof p.background === 'string' && Array.isArray(p.elements)) panels[panel.id] = p;
  }
  return {
    ...fallback,
    id: raw.id ?? null,
    options,
    addons,
    quantity: Math.max(1, Math.round(Number(raw.quantity) || 1)),
    panels,
    assets: raw.assets ?? {},
    updatedAt: raw.updatedAt ?? fallback.updatedAt,
  };
}

/** A panel counts as customised when it carries any artwork. */
export function isPanelCustomized(design: PanelDesign): boolean {
  return design.elements.length > 0;
}

/** Image-free projection of the configuration sent to the pricing API. */
export function toQuoteRequest(product: ProductDefinition, config: Configuration): QuoteRequest {
  return {
    productId: product.id,
    options: config.options,
    addons: config.addons,
    quantity: config.quantity,
    customization: {
      panels: product.panels.map((panel) => {
        const design = config.panels[panel.id];
        return {
          panelId: panel.id,
          group: panel.group,
          customized: isPanelCustomized(design),
          textElements: design.elements.filter((e) => e.type === 'text').length,
          imageElements: design.elements.filter((e) => e.type === 'image').length,
        };
      }),
    },
  };
}

/** Configuration without heavy asset payloads (for logs, PDFs, cart properties). */
export function toPortableJson(config: Configuration): Configuration {
  const assets = Object.fromEntries(
    Object.entries(config.assets).map(([id, a]) => [
      id,
      { ...a, src: a.src.startsWith('data:') ? `inline:${a.mime};${Math.round(a.src.length / 1024)}kB` : a.src },
    ]),
  );
  return { ...config, assets };
}

export function optionLabel(product: ProductDefinition, groupId: string, valueId: string): string {
  return product.optionGroups.find((g) => g.id === groupId)?.values.find((v) => v.id === valueId)?.label ?? valueId;
}

/**
 * True when a design change is a *look* change worth animating in 3D
 * (background or element colours, elements added / removed / swapped,
 * a design copied across panels) – as opposed to continuous edits such as
 * dragging, scaling or typing, which must update instantly.
 */
export function isStyleChange(
  prev: Configuration['panels'],
  next: Configuration['panels'],
): boolean {
  if (prev === next) return false;
  for (const id of Object.keys(next)) {
    const a = prev[id];
    const b = next[id];
    if (a === b) continue;
    if (!a || !b || a.background !== b.background || a.elements.length !== b.elements.length) return true;
    for (let i = 0; i < b.elements.length; i++) {
      const x = a.elements[i];
      const y = b.elements[i];
      if (x === y) continue;
      if (x.id !== y.id || x.type !== y.type) return true;
      if (x.type === 'text' && y.type === 'text' && (x.color !== y.color || x.strokeColor !== y.strokeColor)) return true;
      if (x.type === 'image' && y.type === 'image' && x.assetId !== y.assetId) return true;
    }
  }
  return false;
}
