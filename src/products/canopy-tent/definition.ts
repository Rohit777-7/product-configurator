import { BRAND } from '../../brand';
import { createImageElement, createTextElement } from '../../core/configuration';
import type {
  Asset,
  DesignElement,
  FabricFinish,
  ModelVariant,
  OptionValueEffect,
  PanelDefinition,
  ProductDefinition,
  UvPlacement,
} from '../../core/types';

/**
 * 10x10 Logo Canopy Tent.
 *
 * The UV layout of the supplied GLBs is a "flattened canopy": four roof
 * triangles meeting at the centre of the texture and four valance strips
 * along the outer edges. The numbers below were measured from the meshes
 * (see README → "UV layout extraction") and are the only model-specific data
 * the engine needs.
 */

type Span = [number, number];

interface SquareTentMeasurements {
  /** Normalised start/end of each strip across the texture (perpendicular axis). */
  valance: { back: Span; front: Span; left: Span; right: Span };
  roof: { back: Span; front: Span; left: Span; right: Span };
  /** Extent of each side along its own edge. */
  extent: { back: Span; front: Span; left: Span; right: Span };
}

const BLEED = 0.004;

const rect = (x: Span, y: Span): UvPlacement['rect'] => [
  x[0] - BLEED,
  y[0] - BLEED,
  x[1] - x[0] + BLEED * 2,
  y[1] - y[0] + BLEED * 2,
];

/**
 * Viewed from outside, the front (+Z) panels are upright in texture space,
 * the back (−Z) panels are upside down, and the side panels are rotated by
 * ±90°. This was verified from the UV→surface tangent frames of the meshes.
 */
function squareTentLayout(m: SquareTentMeasurements): Record<string, UvPlacement> {
  return {
    'roof-front': { rect: rect(m.extent.front, m.roof.front), rotation: 0 },
    'roof-back': { rect: rect(m.extent.back, m.roof.back), rotation: 180 },
    'roof-left': { rect: rect(m.roof.left, m.extent.left), rotation: 90 },
    'roof-right': { rect: rect(m.roof.right, m.extent.right), rotation: 270 },
    'valance-front': { rect: rect(m.extent.front, m.valance.front), rotation: 0 },
    'valance-back': { rect: rect(m.extent.back, m.valance.back), rotation: 180 },
    'valance-left': { rect: rect(m.valance.left, m.extent.left), rotation: 90 },
    'valance-right': { rect: rect(m.valance.right, m.extent.right), rotation: 270 },
  };
}

const base = import.meta.env.BASE_URL;

/**
 * Textile finishes. Values are physically motivated: woven polyester is a
 * rough dielectric with a faint sheen; satin has long floats (strong,
 * directional sheen); canvas is a coarse basket weave; the coated vinyl
 * carries a clear lacquer layer.
 */
const FINISHES: Record<string, FabricFinish> = {
  polyester: {
    roughness: 0.9, sheen: 0.28, sheenRoughness: 0.55, clearcoat: 0, clearcoatRoughness: 0.4,
    envMapIntensity: 0.45, weave: 'plain', weaveScale: 620, weaveStrength: 0.85, rim: 0.12,
  },
  satin: {
    roughness: 0.58, sheen: 0.85, sheenRoughness: 0.3, clearcoat: 0, clearcoatRoughness: 0.4,
    envMapIntensity: 0.75, weave: 'twill', weaveScale: 720, weaveStrength: 0.7, rim: 0.22,
  },
  canvas: {
    roughness: 0.97, sheen: 0.14, sheenRoughness: 0.7, clearcoat: 0, clearcoatRoughness: 0.4,
    envMapIntensity: 0.35, weave: 'basket', weaveScale: 400, weaveStrength: 1.35, rim: 0.08,
  },
  vinyl: {
    roughness: 0.42, sheen: 0, sheenRoughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.16,
    envMapIntensity: 0.85, weave: 'smooth', weaveScale: 300, weaveStrength: 0.45, rim: 0.18,
  },
};

/**
 * Sample artwork the canopy starts with: the storefront's own logo and
 * name, so the first impression is a finished, branded tent. Customers
 * replace it with theirs (it is ordinary, editable artwork).
 */
const SAMPLE_LOGO: Asset = {
  id: 'sample-logo',
  name: `${BRAND.name} logo (sample)`,
  mime: 'image/png',
  width: 512,
  height: 512,
  src: `${base}brand/tendra-logo.png`,
};
const SAMPLE_NAME = BRAND.name.toUpperCase();
const TRACKING = 0.14;
/** Rough advance of bold caps in em, used to centre the valance lockup. */
const capsWidthEm = (text: string) => text.length * 0.7 + (text.length - 1) * TRACKING;

function starterArtwork(panel: PanelDefinition, aspect: number): DesignElement[] {
  if (panel.surface === 'wall') {
    // Sidewall: a large badge over the wordmark, centred in the safe area.
    return [
      createImageElement(SAMPLE_LOGO.id, { name: 'Logo', width: 0.34 / aspect, x: 0.5, y: 0.4 }),
      createTextElement({ name: 'Brand name', text: SAMPLE_NAME, y: 0.72, fontSize: 0.13, letterSpacing: TRACKING }),
    ];
  }
  if (panel.shape === 'triangle') {
    // Badge above a wide-tracked wordmark, inside the roof's print-safe area.
    return [
      createImageElement(SAMPLE_LOGO.id, { name: 'Logo', width: 0.15, x: 0.5, y: 0.53 }),
      createTextElement({ name: 'Brand name', text: SAMPLE_NAME, y: 0.785, fontSize: 0.092, letterSpacing: TRACKING }),
    ];
  }
  // Valance: centred lockup – badge, gap, wordmark (all as fractions of the width).
  const textSize = 0.42;
  const logoW = 0.64 / aspect;
  const gap = 0.26 / aspect;
  const textW = (capsWidthEm(SAMPLE_NAME) * textSize) / aspect;
  const left = 0.5 - (logoW + gap + textW) / 2;
  return [
    createImageElement(SAMPLE_LOGO.id, { name: 'Logo', width: logoW, x: left + logoW / 2, y: 0.5 }),
    createTextElement({
      name: 'Brand name',
      text: SAMPLE_NAME,
      x: left + logoW + gap + textW / 2,
      y: 0.53,
      fontSize: textSize,
      letterSpacing: TRACKING,
    }),
  ];
}

const finish = (id: keyof typeof FINISHES): OptionValueEffect[] => [
  { type: 'fabricFinish', material: 'fabric_Mat', finish: FINISHES[id] },
];

const layout5 = squareTentLayout({
  valance: { back: [0.0337, 0.1211], front: [0.8813, 0.9692], left: [0.0205, 0.1079], right: [0.877, 0.9644] },
  roof: { back: [0.1304, 0.4663], front: [0.5352, 0.8716], left: [0.1167, 0.4517], right: [0.5288, 0.8647] },
  extent: { back: [0.2563, 0.7407], front: [0.2559, 0.7461], left: [0.2573, 0.7407], right: [0.2437, 0.7324] },
});

const layout65 = squareTentLayout({
  valance: { back: [0.0068, 0.1128], front: [0.8896, 0.9951], left: [0.0059, 0.1113], right: [0.8901, 0.9956] },
  roof: { back: [0.1216, 0.4834], front: [0.5195, 0.8813], left: [0.1191, 0.481], right: [0.5205, 0.8828] },
  extent: { back: [0.2632, 0.7236], front: [0.269, 0.7295], left: [0.2739, 0.7349], right: [0.269, 0.7295] },
});

const layout8 = squareTentLayout({
  valance: { back: [0.0317, 0.1069], front: [0.8999, 0.9746], left: [0.0132, 0.0884], right: [0.8965, 0.9712] },
  roof: { back: [0.1157, 0.4692], front: [0.54, 0.8911], left: [0.1045, 0.4458], right: [0.5493, 0.8853] },
  extent: { back: [0.2178, 0.7891], front: [0.2129, 0.7827], left: [0.2266, 0.7974], right: [0.228, 0.7993] },
});

/**
 * Side-wall shapes (width / height), measured from each GLB the same way the
 * viewer builds the walls: leg spacing over ground-to-eave height
 * (`npm run measure:walls`, see README → Printed sidewalls).
 */
const WALLS = {
  '5x5': { full: 1.54, half: 3.84 },
  '6.5x6.5': { full: 1.67, half: 4.16 },
  '8x8': { full: 1.94, half: 4.85 },
};

const variant = (
  id: string,
  file: string,
  uv: Record<string, UvPlacement>,
  wallAspect: ModelVariant['wallAspect'],
  scale = 1,
): ModelVariant => ({
  id,
  url: `${base}models/${file}`,
  printMaterial: 'fabric_Mat',
  innerMaterial: 'Inner_fabric',
  frameMaterial: 'Metal_mat',
  scale,
  uv,
  wallAspect,
});

export const canopyTent: ProductDefinition = {
  id: 'canopy-tent',
  name: 'Logo Canopy Tent',
  tagline: 'Dye-sublimation printed canopy · lifetime frame warranty · 2-day production',
  modelOption: 'size',
  modelVariants: {
    '5x5': variant('5x5', 'tent-5x5.glb', layout5, WALLS['5x5']),
    // This GLB was authored at the same footprint as the 5x5 one; scale to 6.5 ft.
    '6.5x6.5': variant('6.5x6.5', 'tent-6_5x6_5.glb', layout65, WALLS['6.5x6.5'], 1.3),
    '8x8': variant('8x8', 'tent-8x8.glb', layout8, WALLS['8x8']),
    // No dedicated 10x10 mesh was supplied: reuse the 8x8 geometry and UVs,
    // scaled up (uniformly, so the wall shapes stay the same).
    // A real 10x10 GLB would just be another entry here.
    '10x10': variant('10x10', 'tent-8x8.glb', layout8, WALLS['8x8'], 1.25),
  },
  optionGroups: [
    {
      id: 'size',
      label: 'Canopy size',
      display: 'pills',
      values: [
        { id: '5x5', label: "5' × 5'", modelVariant: '5x5', printScale: 0.5 },
        { id: '6.5x6.5', label: "6.5' × 6.5'", modelVariant: '6.5x6.5', printScale: 0.65 },
        { id: '8x8', label: "8' × 8'", modelVariant: '8x8', printScale: 0.8 },
        { id: '10x10', label: "10' × 10'", modelVariant: '10x10', printScale: 1 },
      ],
    },
    {
      id: 'fabric',
      label: 'Fabric finish',
      display: 'materials',
      values: [
        { id: 'polyester', label: 'Matte polyester', description: '300D · soft matte', texture: 'plain', badge: 'Popular', effects: finish('polyester') },
        { id: 'satin', label: 'Satin sheen', description: '400D · silky sheen', texture: 'twill', effects: finish('satin') },
        { id: 'canvas', label: 'Heavy canvas', description: '600D · rugged weave', texture: 'basket', effects: finish('canvas') },
        { id: 'vinyl', label: 'Coated vinyl', description: 'PVC · glossy, waterproof', texture: 'smooth', effects: finish('vinyl') },
      ],
    },
    {
      id: 'frame',
      label: 'Frame',
      display: 'cards',
      values: [
        { id: 'standard', label: 'Standard', description: 'Powder-coated steel · 40 lb' },
        { id: 'commercial', label: 'Commercial', description: 'Aluminium hex legs · 32 lb' },
        { id: 'heavy-duty', label: 'Heavy Duty', description: '50mm aluminium hex · wind rated' },
      ],
    },
    {
      id: 'frameColor',
      label: 'Frame colour',
      display: 'swatches',
      values: [
        {
          id: 'silver',
          label: 'Silver',
          swatch: '#c9ccd1',
          effects: [{ type: 'materialColor', material: 'Metal_mat', color: '#ffffff', metalness: 0.9, roughness: 0.35 }],
        },
        {
          id: 'black',
          label: 'Black',
          swatch: '#1f2024',
          effects: [{ type: 'materialColor', material: 'Metal_mat', color: '#2a2b2f', metalness: 0.6, roughness: 0.45 }],
        },
        {
          id: 'white',
          label: 'White',
          swatch: '#f3f3f1',
          effects: [{ type: 'materialColor', material: 'Metal_mat', color: '#f0f0ee', metalness: 0.2, roughness: 0.5 }],
        },
      ],
    },
    {
      id: 'production',
      label: 'Production time',
      display: 'cards',
      values: [
        { id: 'standard', label: 'Standard', description: 'Ships in 2 business days' },
        { id: 'rush', label: 'Rush', description: 'Ships next business day' },
      ],
    },
  ],
  addons: [
    { id: 'full-wall', label: 'Full sidewall', description: 'Full-height printed wall', maxQuantity: 3, wall: 'full' },
    { id: 'half-wall', label: 'Half wall', description: 'Rail-height printed wall', maxQuantity: 3, wall: 'half' },
    { id: 'weights', label: 'Weight bags (set of 4)', description: 'Sand bags with velcro straps', maxQuantity: 4, accessory: 'leg-weights' },
    { id: 'roller-bag', label: 'Roller bag upgrade', description: 'Wheeled carry bag', maxQuantity: 1, accessory: 'carry-bag' },
  ],
  panelGroups: [
    { id: 'roof', label: 'Roof' },
    { id: 'valance', label: 'Valance' },
    { id: 'wall', label: 'Sidewalls' },
  ],
  panels: [
    { id: 'roof-front', label: 'Front roof', group: 'roof', side: 'front', shape: 'triangle', printWidthIn: 120 },
    { id: 'roof-right', label: 'Right roof', group: 'roof', side: 'right', shape: 'triangle', printWidthIn: 120 },
    { id: 'roof-back', label: 'Back roof', group: 'roof', side: 'back', shape: 'triangle', printWidthIn: 120 },
    { id: 'roof-left', label: 'Left roof', group: 'roof', side: 'left', shape: 'triangle', printWidthIn: 120 },
    { id: 'valance-front', label: 'Front valance', group: 'valance', side: 'front', shape: 'rect', printWidthIn: 120 },
    { id: 'valance-right', label: 'Right valance', group: 'valance', side: 'right', shape: 'rect', printWidthIn: 120 },
    { id: 'valance-back', label: 'Back valance', group: 'valance', side: 'back', shape: 'rect', printWidthIn: 120 },
    { id: 'valance-left', label: 'Left valance', group: 'valance', side: 'left', shape: 'rect', printWidthIn: 120 },
    // Printed on generated walls; each exists only while its side has a wall.
    { id: 'wall-front', label: 'Front sidewall', group: 'wall', side: 'front', shape: 'rect', printWidthIn: 120, surface: 'wall' },
    { id: 'wall-right', label: 'Right sidewall', group: 'wall', side: 'right', shape: 'rect', printWidthIn: 120, surface: 'wall' },
    { id: 'wall-back', label: 'Back sidewall', group: 'wall', side: 'back', shape: 'rect', printWidthIn: 120, surface: 'wall' },
    { id: 'wall-left', label: 'Left sidewall', group: 'wall', side: 'left', shape: 'rect', printWidthIn: 120, surface: 'wall' },
  ],
  atlasResolution: 2048,
  palette: [
    '#ffffff', '#f4f1ea', '#111827', '#6b7280', '#c81e1e', '#e8590c', '#f5b400', '#2f9e44',
    '#0b7285', '#1c64f2', '#1e3a8a', '#6d28d9', '#c2255c', '#7c4a1e',
  ],
  fonts: ['Arial', 'Helvetica', 'Georgia', 'Impact', 'Trebuchet MS', 'Verdana', 'Courier New', 'Times New Roman'],
  defaults: {
    options: { size: '10x10', fabric: 'polyester', frame: 'commercial', frameColor: 'silver', production: 'standard' },
    background: '#1c64f2',
    assets: { [SAMPLE_LOGO.id]: SAMPLE_LOGO },
    starter: starterArtwork,
  },
};
