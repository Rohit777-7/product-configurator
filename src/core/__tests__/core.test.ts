import { describe, expect, it } from 'vitest';
import { canopyTent } from '../../products/canopy-tent/definition';
import { calculateQuote } from '../../mock-api/pricingEngine';
import { buildCartPayload } from '../../services/cart';
import {
  activePanels,
  createDefaultConfiguration,
  getArtboard,
  isStyleChange,
  normalizeConfiguration,
  placementAspect,
  refitDesigns,
  toQuoteRequest,
} from '../configuration';
import { uvToPanel } from '../hitTest';
import { createConfiguratorStore } from '../store';
import { wallLayout } from '../walls';
import type { Configuration } from '../types';

const product = canopyTent;

function blankConfig(): Configuration {
  const c = createDefaultConfiguration(product);
  for (const id of Object.keys(c.panels)) c.panels[id] = { background: '#ffffff', elements: [] };
  return c;
}

describe('pricing engine (mock API)', () => {
  it('prices the base variant from size × frame', () => {
    const c = blankConfig();
    const q = calculateQuote(toQuoteRequest(product, c));
    expect(q.total).toBe(849);
    expect(q.shopifyVariantId).toBe('44100402');
    expect(q.lines).toHaveLength(1);
  });

  it('adds customisation, option, add-on and rush lines', () => {
    const c = blankConfig();
    c.options = { ...c.options, size: '8x8', frame: 'standard', frameColor: 'black', production: 'rush' };
    c.panels['roof-front'].elements = [
      { id: 'a', type: 'image', assetId: 'x', width: 0.4, flipX: false, x: 0.5, y: 0.5, rotation: 0 },
    ];
    c.panels['valance-front'].elements = [
      { id: 'b', type: 'text', text: 'Hi', fontFamily: 'Arial', fontWeight: 700, italic: false, fontSize: 0.3, color: '#000', strokeColor: '', strokeWidth: 0, letterSpacing: 0, x: 0.5, y: 0.5, rotation: 0 },
    ];
    c.addons['full-wall'] = 1;
    const q = calculateQuote(toQuoteRequest(product, c));
    // 549 base + 39 black + 35 roof + 15 valance + 10 prepress + 199 wall + 99 rush
    expect(q.total).toBe(946);
    expect(q.lines.map((l) => l.kind)).toEqual(['base', 'option', 'customization', 'customization', 'customization', 'addon', 'rush']);
  });

  it('applies volume discounts on the subtotal', () => {
    const c = blankConfig();
    c.quantity = 5;
    const q = calculateQuote(toQuoteRequest(product, c));
    expect(q.subtotal).toBe(849 * 5);
    expect(q.discount).toBeCloseTo(849 * 5 * 0.1);
    expect(q.total).toBeCloseTo(849 * 5 * 0.9);
    expect(q.unitPrice).toBeCloseTo(849 * 0.9);
  });

  it('charges fabric finishes as option surcharges with readable labels', () => {
    const c = blankConfig();
    c.options = { ...c.options, fabric: 'canvas' };
    const q = calculateQuote(toQuoteRequest(product, c));
    const line = q.lines.find((l) => l.code === 'option:fabric:canvas');
    expect(line?.unitPrice).toBe(89);
    expect(line?.label).toBe('Fabric: Heavy canvas 600D');
    expect(q.total).toBe(849 + 89);
  });

  it('rejects unknown combinations', () => {
    const c = blankConfig();
    c.options.frame = 'titanium';
    expect(() => calculateQuote(toQuoteRequest(product, c))).toThrow(/Unavailable/);
  });
});

describe('Shopify cart payload', () => {
  it('maps every priced line to a variant and links them by configuration id', () => {
    const c = createDefaultConfiguration(product);
    c.addons.weights = 2;
    const q = calculateQuote(toQuoteRequest(product, c));
    const payload = buildCartPayload(product, c, q, { configurationId: 'cfg_1', productionPdfUrl: 'https://x/p.pdf' });
    const [main, ...extras] = payload.items;
    expect(main.id).toBe(44100402);
    expect(main.properties?._configuration_id).toBe('cfg_1');
    expect(main.properties?._quote_id).toBe(q.quoteId);
    expect(main.properties?._production_pdf).toBe('https://x/p.pdf');
    expect(main.properties?.['Canopy size']).toBe("10' × 10'");
    expect(extras.every((i) => i.properties?._configuration_id === 'cfg_1')).toBe(true);
    expect(extras.find((i) => i.id === 44400301)?.quantity).toBe(2);
  });
});

describe('configuration', () => {
  it('normalises untrusted input against the product definition', () => {
    const c = normalizeConfiguration(product, {
      schemaVersion: 1,
      productId: product.id,
      options: { size: '8x8', frame: 'not-a-frame' },
      addons: { weights: 99 },
      quantity: -4,
      panels: {},
    });
    expect(c.options.size).toBe('8x8');
    expect(c.options.frame).toBe(product.defaults.options.frame);
    expect(c.addons.weights).toBe(4);
    expect(c.quantity).toBe(1);
    expect(Object.keys(c.panels)).toHaveLength(product.panels.length);
  });

  it('falls back to defaults for foreign or invalid data', () => {
    expect(normalizeConfiguration(product, null).options).toEqual(product.defaults.options);
    expect(normalizeConfiguration(product, { schemaVersion: 2 }).productId).toBe(product.id);
  });

  it('derives artboard aspect from the UV placement and print width from size', () => {
    const art = getArtboard(product, { ...product.defaults.options, size: '5x5' }, 'valance-left');
    expect(art.aspect).toBeCloseTo(placementAspect(art.placement!));
    expect(art.aspect).toBeGreaterThan(3); // a valance is a long strip, even when rotated in UV space
    expect(art.printWidthIn).toBe(60);
  });
});

describe('UV ↔ artboard mapping', () => {
  /** Forward transform identical to AtlasRenderer (artboard → UV). */
  function toUv(panelId: string, variantId: string, x: number, y: number) {
    const p = product.modelVariants[variantId].uv[panelId];
    const [rx, ry, rw, rh] = p.rect;
    const quarter = p.rotation === 90 || p.rotation === 270;
    const W = quarter ? rh : rw;
    const H = quarter ? rw : rh;
    const lx = x * W - W / 2;
    const ly = y * H - H / 2;
    const a = (p.rotation * Math.PI) / 180;
    return {
      u: rx + rw / 2 + lx * Math.cos(a) - ly * Math.sin(a),
      v: ry + rh / 2 + lx * Math.sin(a) + ly * Math.cos(a),
    };
  }

  for (const variantId of Object.keys(product.modelVariants)) {
    it(`round-trips every panel of the ${variantId} layout`, () => {
      // Panels on the model's print material (walls are generated surfaces).
      for (const panel of product.panels.filter((p) => !p.surface)) {
        const { u, v } = toUv(panel.id, variantId, 0.5, 0.75);
        const hit = uvToPanel(u, v, product.panels, product.modelVariants[variantId]);
        expect(hit?.panelId).toBe(panel.id);
        expect(hit?.x).toBeCloseTo(0.5);
        expect(hit?.y).toBeCloseTo(0.75);
      }
    });
  }

  it('places roof apexes toward the centre of the texture', () => {
    for (const panel of product.panels.filter((p) => p.shape === 'triangle')) {
      const apex = toUv(panel.id, '8x8', 0.5, 0);
      const base = toUv(panel.id, '8x8', 0.5, 1);
      const dist = (q: { u: number; v: number }) => Math.hypot(q.u - 0.5, q.v - 0.5);
      expect(dist(apex)).toBeLessThan(dist(base));
    }
  });
});

describe('3D transition trigger', () => {
  const text = { id: 't', type: 'text', text: 'Hi', fontFamily: 'Arial', fontWeight: 700, italic: false, fontSize: 0.3, color: '#000', strokeColor: '', strokeWidth: 0, letterSpacing: 0, x: 0.5, y: 0.5, rotation: 0 } as const;

  it('animates look changes but not continuous edits', () => {
    const a = blankConfig().panels;
    a['roof-front'] = { background: '#ffffff', elements: [{ ...text }] };
    const moved = { ...a, 'roof-front': { ...a['roof-front'], elements: [{ ...text, x: 0.7, text: 'Hello' }] } };
    const recoloured = { ...a, 'roof-front': { ...a['roof-front'], elements: [{ ...text, color: '#f00' }] } };
    const background = { ...a, 'valance-back': { background: '#123456', elements: [] } };
    const removed = { ...a, 'roof-front': { ...a['roof-front'], elements: [] } };
    expect(isStyleChange(a, a)).toBe(false);
    expect(isStyleChange(a, moved)).toBe(false);
    expect(isStyleChange(a, recoloured)).toBe(true);
    expect(isStyleChange(a, background)).toBe(true);
    expect(isStyleChange(a, removed)).toBe(true);
  });
});

describe('side walls', () => {
  it('hangs full walls first from the back, then half walls, one per side', () => {
    expect(wallLayout(product, {})).toEqual({});
    expect(wallLayout(product, { 'full-wall': 1, 'half-wall': 1 })).toEqual({ back: 'full', left: 'half' });
    expect(wallLayout(product, { 'full-wall': 3, 'half-wall': 3 })).toEqual({ back: 'full', left: 'full', right: 'full', front: 'half' });
  });
});

describe('printed sidewalls', () => {
  const walls = (addons: Record<string, number>) =>
    activePanels(product, addons)
      .filter((p) => p.surface === 'wall')
      .map((p) => p.id)
      .sort();

  it('exist as panels only while their side has a wall', () => {
    expect(walls({})).toEqual([]);
    expect(walls({ 'full-wall': 1, 'half-wall': 1 })).toEqual(['wall-back', 'wall-left']);
    expect(activePanels(product, {})).toHaveLength(8);
  });

  it('take the measured shape of a full or a half wall', () => {
    const options = product.defaults.options;
    const full = getArtboard(product, options, 'wall-back', { 'full-wall': 1 });
    const half = getArtboard(product, options, 'wall-back', { 'half-wall': 1 });
    expect(full.placement).toBeNull();
    expect(full.aspect).toBeCloseTo(1.94);
    expect(half.aspect).toBeCloseTo(4.85);
    expect(full.printWidthIn).toBe(120);
    expect(half.printHeightIn).toBeLessThan(full.printHeightIn);
  });

  it('are priced, carted and selectable only when added', () => {
    const store = createConfiguratorStore(product);
    const priced = () =>
      toQuoteRequest(product, store.getState().config)
        .customization.panels.filter((p) => p.group === 'wall')
        .map((p) => p.panelId);
    expect(priced()).toEqual([]);

    store.getState().setAddon('full-wall', 1);
    expect(priced()).toEqual(['wall-back']);
    const quote = calculateQuote(toQuoteRequest(product, store.getState().config));
    expect(quote.lines.some((l) => l.code === 'custom:wall')).toBe(true);

    // Removing the wall moves the selection off its panel.
    store.getState().selectPanel('wall-back');
    store.getState().setAddon('full-wall', 0);
    expect(store.getState().selection.panelId).not.toBe('wall-back');
    store.getState().undo();
    store.getState().selectPanel('wall-back');
    store.getState().undo();
    expect(store.getState().selection.panelId).toBe(product.panels[0].id);
  });

  it('refit their artwork when a full wall becomes a half wall', () => {
    const store = createConfiguratorStore(product);
    store.getState().setAddon('full-wall', 1);
    const [logoFull] = store.getState().config.panels['wall-back'].elements;
    store.getState().setAddon('full-wall', 0);
    store.getState().setAddon('half-wall', 1);
    const [logoHalf] = store.getState().config.panels['wall-back'].elements;
    if (logoFull.type !== 'image' || logoHalf.type !== 'image') throw new Error('unexpected starter');
    // Same size relative to the wall height, so it is narrower in width fractions.
    expect(logoHalf.width * 4.85).toBeCloseTo(logoFull.width * 1.94, 5);
  });

  it('copies a valance design onto a wall without running off its edges', () => {
    const store = createConfiguratorStore(product);
    store.getState().setAddon('full-wall', 1);
    store.getState().selectPanel('valance-front');
    store.getState().copyPanelDesignTo('all');
    const wall = store.getState().config.panels['wall-back'];
    for (const el of wall.elements) {
      const half = el.type === 'image' ? el.width / 2 : 0;
      expect(el.x - half).toBeGreaterThan(0);
      expect(el.x + half).toBeLessThan(1);
    }
  });
});

describe('starter artwork', () => {
  it('opens every panel with the sample logo and brand name, inside the artboard', () => {
    const c = createDefaultConfiguration(product);
    expect(c.assets['sample-logo']?.mime).toBe('image/png');
    for (const panel of product.panels) {
      const els = c.panels[panel.id].elements;
      expect(els.map((e) => e.type).sort()).toEqual(['image', 'text']);
      for (const e of els) {
        expect(e.x).toBeGreaterThan(0.1);
        expect(e.x).toBeLessThan(0.9);
      }
    }
  });
});

describe('refitDesigns', () => {
  it('keeps the valance logo + wordmark lockup intact on every canopy size', () => {
    const c = createDefaultConfiguration(product);
    const sizes = product.optionGroups.find((g) => g.id === 'size')!.values.map((v) => v.id);
    for (const size of sizes) {
      const options = { ...c.options, size };
      const panels = refitDesigns(product, c.panels, c, { options, addons: c.addons });
      const { aspect } = getArtboard(product, options, 'valance-front');
      const [logo, text] = panels['valance-front'].elements;
      if (logo.type !== 'image' || text.type !== 'text') throw new Error('unexpected starter');
      // Same look relative to the panel height as a freshly laid-out starter…
      expect(logo.width * aspect).toBeCloseTo(0.64, 5);
      // …so the wordmark still starts after the badge.
      const logoRight = logo.x + logo.width / 2;
      const textCentreGap = (text.x - logoRight) * aspect;
      expect(textCentreGap).toBeGreaterThan(0.26);
    }
  });

  it('leaves panels untouched when the aspect does not change', () => {
    const c = createDefaultConfiguration(product);
    expect(refitDesigns(product, c.panels, c, { options: { ...c.options, fabric: 'vinyl' }, addons: c.addons })).toBe(c.panels);
  });

  it('shrinks a design that would run past the panel edge', () => {
    const c = createDefaultConfiguration(product);
    const wide = { ...c.options, size: '10x10' };
    const narrow = { ...c.options, size: '5x5' };
    const panels = {
      ...c.panels,
      'valance-front': {
        background: '#fff',
        elements: [{ ...c.panels['valance-front'].elements[0], x: 0.06, width: 0.1 }],
      },
    };
    const out = refitDesigns(product, panels, { options: wide, addons: {} }, { options: narrow, addons: {} })['valance-front']
      .elements[0];
    if (out.type !== 'image') throw new Error('unexpected');
    expect(out.x - out.width / 2).toBeGreaterThanOrEqual(0.04 - 1e-9);
  });
});

describe('normalizeConfiguration starter repair', () => {
  it('re-lays out a starter lockup that was squeezed by an old size change', () => {
    const c = createDefaultConfiguration(product); // laid out for 10' × 10'
    const broken = { ...c, options: { ...c.options, size: '6.5x6.5' } }; // size changed, layout not refitted
    const fixed = normalizeConfiguration(product, broken);
    const { aspect } = getArtboard(product, fixed.options, 'valance-front');
    const [logo, text] = fixed.panels['valance-front'].elements;
    if (logo.type !== 'image' || text.type !== 'text') throw new Error('unexpected starter');
    expect(logo.width * aspect).toBeCloseTo(0.64, 5);
    expect(logo.id).toBe(c.panels['valance-front'].elements[0].id);
  });

  it('leaves edited artwork alone', () => {
    const c = createDefaultConfiguration(product);
    const edited = structuredClone(c);
    const el = edited.panels['valance-front'].elements[1];
    if (el.type === 'text') el.text = 'ACME';
    const out = normalizeConfiguration(product, { ...edited, options: { ...c.options, size: '6.5x6.5' } });
    expect(out.panels['valance-front']).toEqual(edited.panels['valance-front']);
  });

  it('leaves a correctly laid-out starter alone', () => {
    const c = createDefaultConfiguration(product);
    expect(normalizeConfiguration(product, c).panels).toEqual(c.panels);
  });
});

describe('setBackground scopes', () => {
  const bg = (store: ReturnType<typeof createConfiguratorStore>) =>
    Object.fromEntries(Object.entries(store.getState().config.panels).map(([id, p]) => [id, p.background]));

  it('recolours one panel, its group, or the whole tent in a single undo step', () => {
    const store = createConfiguratorStore(product);
    store.getState().selectPanel('roof-front');
    const before = bg(store);

    store.getState().setBackground('#ff0000');
    expect(bg(store)['roof-front']).toBe('#ff0000');
    expect(bg(store)['roof-back']).toBe(before['roof-back']);

    store.getState().setBackground('#00ff00', 'group');
    for (const p of product.panels) expect(bg(store)[p.id]).toBe(p.group === 'roof' ? '#00ff00' : before[p.id]);

    store.getState().setBackground('#0000ff', 'all');
    for (const p of product.panels) expect(bg(store)[p.id]).toBe('#0000ff');

    store.getState().undo();
    for (const p of product.panels) expect(bg(store)[p.id]).toBe(p.group === 'roof' ? '#00ff00' : before[p.id]);
  });
});
