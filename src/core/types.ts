/**
 * Core domain types for the configurator engine.
 *
 * Everything in `src/core` is product-agnostic: a product (canopy tent, flag,
 * table cover, apparel…) is described purely by a `ProductDefinition`, and a
 * customer's work is captured by a serialisable `Configuration`.
 */

// ---------------------------------------------------------------------------
// Product definition (static, authored per product)
// ---------------------------------------------------------------------------

export type PanelShape = 'rect' | 'triangle';

/** A printable / customisable section of the product (e.g. "Roof – Front"). */
export interface PanelDefinition {
  id: string;
  label: string;
  /** Logical group used for UI grouping and pricing (e.g. "roof", "valance"). */
  group: string;
  /** Which side of the product the panel faces; used to point the 3D camera. */
  side: 'front' | 'back' | 'left' | 'right' | 'top';
  /** Upright artboard shape. Triangles have their apex at top-centre. */
  shape: PanelShape;
  /**
   * Physical print width of the artboard at the reference size (inches).
   * Height follows the artboard aspect, which comes from the UV layout.
   */
  printWidthIn: number;
  /**
   * Printed on a generated side wall instead of the model's own print
   * material. Such a panel only exists while its side carries a wall (see
   * `wallLayout`); its artboard shape is the wall's (`ModelVariant.wallAspect`).
   */
  surface?: 'wall';
}

export interface PanelGroupDefinition {
  id: string;
  label: string;
}

/**
 * Where an upright panel artboard lives inside the model's UV texture.
 * `rect` is in normalised image space (origin top-left, 0..1). `rotation`
 * is the clockwise rotation (degrees) applied to the upright artboard so it
 * reads correctly when viewed from outside the product.
 */
export interface UvPlacement {
  rect: [x: number, y: number, w: number, h: number];
  rotation: 0 | 90 | 180 | 270;
}

export interface ModelVariant {
  id: string;
  url: string;
  /** Material name in the GLB that receives the generated print texture. */
  printMaterial: string;
  /** Optional material that gets the "underside" colour. */
  innerMaterial?: string;
  /** Frame material (used for generated parts such as wall rails). */
  frameMaterial?: string;
  /** Uniform scale applied to the scene (lets one mesh serve several sizes). */
  scale?: number;
  uv: Record<string, UvPlacement>;
  /**
   * Width / height of the generated full and half side walls, measured from
   * the model's frame (leg spacing and eave height). Gives wall panels their
   * artboard shape without loading the 3D model.
   */
  wallAspect?: { full: number; half: number };
}

/** Tint a named material of the model (e.g. frame colour). */
export interface MaterialColorEffect {
  type: 'materialColor';
  material: string;
  color: string;
  metalness?: number;
  roughness?: number;
}

/** Procedural surface pattern rendered by the fabric shader. */
export type WeavePattern = 'plain' | 'twill' | 'basket' | 'smooth';

/** Physical look of a printed textile (drives the fabric shader + PBR params). */
export interface FabricFinish {
  roughness: number;
  sheen: number;
  sheenRoughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  weave: WeavePattern;
  /** Weave cells across the full texture atlas. */
  weaveScale: number;
  /** Depth of the weave relief (0–1.5). */
  weaveStrength: number;
  /** Fresnel rim highlight strength. */
  rim: number;
}

/** Switch the finish of the printed material. */
export interface FabricFinishEffect {
  type: 'fabricFinish';
  material: string;
  finish: FabricFinish;
}

export type OptionValueEffect = MaterialColorEffect | FabricFinishEffect;

export interface OptionValue {
  id: string;
  label: string;
  description?: string;
  /** Swatch colour for colour-type options. */
  swatch?: string;
  /** Texture preview for material-type options. */
  texture?: WeavePattern;
  /** Short badge shown on the option (e.g. "Bestseller"). */
  badge?: string;
  effects?: OptionValueEffect[];
  /** Variant of the model to load when this value is selected. */
  modelVariant?: string;
  /** Physical scale relative to the reference size (affects print size). */
  printScale?: number;
}

export interface OptionGroup {
  id: string;
  label: string;
  display: 'cards' | 'swatches' | 'pills' | 'materials';
  values: OptionValue[];
}

export interface AddonDefinition {
  id: string;
  label: string;
  description: string;
  maxQuantity: number;
  /** Shown on the 3D model as a side wall of this height, one side per unit. */
  wall?: 'full' | 'half';
  /**
   * Shown on the 3D model as a generated accessory: `leg-weights` puts one
   * bag on every leg per unit (stacked), `carry-bag` sets the bag beside it.
   */
  accessory?: 'leg-weights' | 'carry-bag';
}

export interface ProductDefinition {
  id: string;
  name: string;
  tagline: string;
  /** Option that selects the 3D model variant (e.g. "size"). */
  modelOption: string;
  modelVariants: Record<string, ModelVariant>;
  optionGroups: OptionGroup[];
  addons: AddonDefinition[];
  panelGroups: PanelGroupDefinition[];
  panels: PanelDefinition[];
  /** Resolution of the generated texture atlas (px, square). */
  atlasResolution: number;
  palette: string[];
  fonts: string[];
  defaults: {
    options: Record<string, string>;
    background: string;
    panelOverrides?: Record<string, Partial<PanelDesign>>;
    /** Sample artwork assets (e.g. a demo logo) referenced by `starter`. */
    assets?: Record<string, Asset>;
    /**
     * Starter artwork for a panel, given its artboard aspect (width / height).
     * Falls back to "YOUR LOGO" placeholder text when omitted.
     */
    starter?: (panel: PanelDefinition, aspect: number) => DesignElement[];
  };
}

// ---------------------------------------------------------------------------
// Configuration (dynamic, the customer's work – serialisable JSON)
// ---------------------------------------------------------------------------

interface BaseElement {
  id: string;
  /** Centre position, normalised to the panel artboard (0..1). */
  x: number;
  y: number;
  /** Clockwise rotation in degrees. */
  rotation: number;
  /** Optional human-readable name shown in layer list / PDF. */
  name?: string;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontFamily: string;
  fontWeight: 400 | 700;
  italic: boolean;
  /** Font size as a fraction of artboard height. */
  fontSize: number;
  color: string;
  /** Outline colour; empty string disables the outline. */
  strokeColor: string;
  /** Outline width as a fraction of font size. */
  strokeWidth: number;
  letterSpacing: number;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  assetId: string;
  /** Width as a fraction of artboard width; height follows asset aspect. */
  width: number;
  /** Mirror the image horizontally. */
  flipX: boolean;
}

export type DesignElement = TextElement | ImageElement;

export interface PanelDesign {
  background: string;
  elements: DesignElement[];
}

/** An uploaded customer asset. `src` is a data URL or a CDN URL. */
export interface Asset {
  id: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  src: string;
}

export interface Configuration {
  schemaVersion: 1;
  /** Assigned by the configuration service when saved. */
  id: string | null;
  productId: string;
  options: Record<string, string>;
  addons: Record<string, number>;
  quantity: number;
  panels: Record<string, PanelDesign>;
  assets: Record<string, Asset>;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Pricing (contract with the pricing API)
// ---------------------------------------------------------------------------

/** Minimal, image-free summary of a configuration sent to the pricing API. */
export interface QuoteRequest {
  productId: string;
  options: Record<string, string>;
  addons: Record<string, number>;
  quantity: number;
  customization: {
    panels: Array<{
      panelId: string;
      group: string;
      customized: boolean;
      textElements: number;
      imageElements: number;
    }>;
  };
}

export type QuoteLineKind = 'base' | 'option' | 'customization' | 'addon' | 'rush' | 'discount';

export interface QuoteLine {
  code: string;
  label: string;
  kind: QuoteLineKind;
  unitPrice: number;
  quantity: number;
  total: number;
  /** Shopify variant that represents this line in the cart, if any. */
  shopifyVariantId?: string;
}

export interface Quote {
  quoteId: string;
  currency: string;
  lines: QuoteLine[];
  unitPrice: number;
  subtotal: number;
  discount: number;
  total: number;
  /** Variant of the main product (size × frame) in Shopify. */
  shopifyVariantId: string;
  expiresAt: string;
}
