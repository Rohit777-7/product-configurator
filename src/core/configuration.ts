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
import { wallLayout, type WallKind } from './walls';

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
  /** Where the panel sits in the model's print atlas; null for generated surfaces (walls). */
  placement: UvPlacement | null;
  aspect: number;
  printWidthIn: number;
  printHeightIn: number;
}

/** Fallback wall shapes for variants without measurements. */
const DEFAULT_WALL_ASPECT = { full: 1.6, half: 4 };

/**
 * The upright artboard of a panel. Wall panels take the shape of the wall
 * hanging on their side, which depends on the add-ons (full or half wall).
 */
export function getArtboard(
  product: ProductDefinition,
  options: Record<string, string>,
  panelId: string,
  addons: Configuration['addons'] = {},
): ArtboardSpec {
  const panel = product.panels.find((p) => p.id === panelId);
  if (!panel) throw new Error(`Unknown panel ${panelId}`);
  const variant = getModelVariant(product, options);
  const printWidthIn = panel.printWidthIn * getPrintScale(product, options);
  if (panel.surface === 'wall') {
    const kind = wallKindOf(product, panel, addons) ?? 'full';
    const aspect = (variant.wallAspect ?? DEFAULT_WALL_ASPECT)[kind];
    return { panel, placement: null, aspect, printWidthIn, printHeightIn: printWidthIn / aspect };
  }
  const placement = variant.uv[panelId];
  const aspect = placementAspect(placement);
  return { panel, placement, aspect, printWidthIn, printHeightIn: printWidthIn / aspect };
}

/** The wall hanging on a wall panel's side, if any. */
export function wallKindOf(
  product: ProductDefinition,
  panel: PanelDefinition,
  addons: Configuration['addons'],
): WallKind | null {
  if (panel.surface !== 'wall' || panel.side === 'top') return null;
  return wallLayout(product, addons)[panel.side] ?? null;
}

/**
 * Whether a panel is part of the product as configured. Model panels always
 * are; a wall panel only while its side carries a wall.
 */
export function isPanelActive(
  product: ProductDefinition,
  panel: PanelDefinition,
  addons: Configuration['addons'],
): boolean {
  return panel.surface !== 'wall' || wallKindOf(product, panel, addons) !== null;
}

/** The panels printed for this configuration (editor, pricing, cart, PDF). */
export function activePanels(product: ProductDefinition, addons: Configuration['addons']): PanelDefinition[] {
  return product.panels.filter((p) => isPanelActive(product, p, addons));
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
    if (p && typeof p.background === 'string' && Array.isArray(p.elements)) {
      panels[panel.id] = repairStarter(product, panel, p, options, addons);
    }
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
      // Only printed panels: a wall panel without a wall costs nothing.
      panels: activePanels(product, config.addons).map((panel) => {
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

/**
 * Half an element's width as a fraction of the panel width. Text width is
 * estimated from its length (no canvas in core); good enough for fitting and
 * collision checks, not for layout.
 */
function estimateHalfWidth(el: DesignElement, aspect: number): number {
  if (el.type === 'image') return el.width / 2;
  const chars = Math.max(...el.text.split('\n').map((l) => l.length));
  return (chars * el.fontSize * (0.62 + el.letterSpacing)) / aspect / 2;
}

/**
 * Drafts saved before designs were refitted on size changes can hold the
 * untouched starter artwork squeezed into a different panel shape (badge
 * running into the wordmark). When a panel still holds exactly the starter
 * elements and two of them collide, lay them out again for the panel's
 * current shape, keeping ids and colours. Edited artwork is never touched.
 */
function repairStarter(
  product: ProductDefinition,
  panel: PanelDefinition,
  design: PanelDesign,
  options: Record<string, string>,
  addons: Configuration['addons'],
): PanelDesign {
  if (!product.defaults.starter) return design;
  const { aspect } = getArtboard(product, options, panel.id, addons);
  const fresh = product.defaults.starter(panel, aspect);
  const els = design.elements;
  const same =
    els.length === fresh.length &&
    els.every((el, i) => {
      const f = fresh[i];
      if (el.type !== f.type || el.name !== f.name) return false;
      return el.type === 'image' ? el.assetId === (f as ImageElement).assetId : el.text === (f as TextElement).text;
    });
  if (!same) return design;
  const collides = els.some((a, i) =>
    els.some((b, j) => {
      if (j <= i || Math.abs(a.y - b.y) > 0.25) return false;
      return Math.abs(a.x - b.x) < estimateHalfWidth(a, aspect) + estimateHalfWidth(b, aspect);
    }),
  );
  if (!collides) return design;
  return {
    ...design,
    elements: els.map((el, i): DesignElement => {
      const f = fresh[i];
      if (el.type === 'image' && f.type === 'image') return { ...el, x: f.x, y: f.y, rotation: f.rotation, width: f.width };
      if (el.type === 'text' && f.type === 'text') {
        return { ...el, x: f.x, y: f.y, rotation: f.rotation, fontSize: f.fontSize, letterSpacing: f.letterSpacing };
      }
      return el;
    }),
  };
}

/** What decides a panel's shape: the options (size → model) and add-ons (wall height). */
export interface ShapeInputs {
  options: Record<string, string>;
  addons: Configuration['addons'];
}

/**
 * Re-lays one design out for a panel whose aspect changed from `from` to `to`.
 *
 * Elements are stored in panel fractions: x / image width as fractions of
 * the width, text size as a fraction of the height. Left alone, an aspect
 * change would slide a logo into its wordmark. Instead every element keeps
 * its place relative to the panel *height* (offsets from the centre and image
 * widths are re-expressed for the new width), and if the design would then
 * run past the edge it is scaled down evenly to fit.
 */
export function refitDesign(panel: PanelDefinition, design: PanelDesign, from: number, to: number): PanelDesign {
  if (!design.elements.length || Math.abs(from - to) < 1e-6) return design;
  const r = from / to;
  let elements: DesignElement[] = design.elements.map((el) => ({
    ...el,
    x: 0.5 + (el.x - 0.5) * r,
    ...(el.type === 'image' ? { width: el.width * r } : {}),
  }));

  // Horizontal extent (in width fractions). Text width is estimated – this
  // only decides whether to shrink, so an approximation is enough.
  const halfW = (el: DesignElement) => estimateHalfWidth(el, to);
  const left = Math.min(...elements.map((el) => el.x - halfW(el)));
  const right = Math.max(...elements.map((el) => el.x + halfW(el)));
  const margin = panel.shape === 'rect' ? 0.04 : 0.12;
  const room = 0.5 - margin;
  const reach = Math.max(0.5 - left, right - 0.5);
  if (reach > room) {
    const k = room / reach;
    elements = elements.map((el) => ({
      ...el,
      x: 0.5 + (el.x - 0.5) * k,
      y: 0.5 + (el.y - 0.5) * k,
      ...(el.type === 'image' ? { width: el.width * k } : { fontSize: el.fontSize * k }),
    }));
  }
  return { ...design, elements };
}

/**
 * Keeps designs intact when a change reshapes panels: the canopy size swaps
 * the UV layout (a valance gets relatively shorter or longer), and trading a
 * full wall for a half wall turns that wall's artboard into a wide strip.
 */
export function refitDesigns(
  product: ProductDefinition,
  panels: Configuration['panels'],
  prev: ShapeInputs,
  next: ShapeInputs,
): Configuration['panels'] {
  let changed = false;
  const out: Configuration['panels'] = {};
  for (const panel of product.panels) {
    const design = panels[panel.id];
    const from = getArtboard(product, prev.options, panel.id, prev.addons).aspect;
    const to = getArtboard(product, next.options, panel.id, next.addons).aspect;
    out[panel.id] = design && refitDesign(panel, design, from, to);
    if (out[panel.id] !== design) changed = true;
  }
  return changed ? out : panels;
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
