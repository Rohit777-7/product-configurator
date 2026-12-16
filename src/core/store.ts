import { createContext, useContext } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import {
  activePanels,
  cloneElement,
  createDefaultConfiguration,
  createImageElement,
  createTextElement,
  getArtboard,
  isPanelActive,
  refitDesign,
  refitDesigns,
} from './configuration';
import type { Asset, Configuration, DesignElement, PanelDesign, ProductDefinition, TextElement } from './types';

const HISTORY_LIMIT = 60;

export interface Selection {
  panelId: string;
  elementId: string | null;
}

export type CopyTarget = 'group' | 'all';
/** Which panels a background colour change applies to. */
export type ColorScope = 'panel' | 'group' | 'all';

export interface ConfiguratorState {
  product: ProductDefinition;
  config: Configuration;
  selection: Selection;
  /** Bumped when the 3D camera should turn to the selected panel. */
  focusNonce: number;
  past: Configuration[];
  future: Configuration[];

  // options
  setOption: (groupId: string, valueId: string) => void;
  setAddon: (addonId: string, qty: number) => void;
  setQuantity: (qty: number) => void;

  // selection
  selectPanel: (panelId: string, opts?: { focus?: boolean; elementId?: string | null }) => void;
  selectElement: (elementId: string | null) => void;

  // design
  setBackground: (color: string, scope?: ColorScope) => void;
  addText: (partial?: Partial<TextElement>) => void;
  addImage: (asset: Asset) => void;
  updateElement: (elementId: string, patch: Partial<DesignElement>, opts?: { transient?: boolean }) => void;
  removeElement: (elementId: string) => void;
  duplicateElement: (elementId: string) => void;
  moveElementInStack: (elementId: string, dir: 1 | -1) => void;
  copyPanelDesignTo: (target: CopyTarget) => void;

  // history & lifecycle
  /** Call once at the start of a drag: snapshots history so the gesture is one undo step. */
  beginGesture: () => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  replaceConfiguration: (config: Configuration) => void;
  markSaved: (id: string) => void;
}

type Set = StoreApi<ConfiguratorState>['setState'];
type Get = StoreApi<ConfiguratorState>['getState'];

/** Apply an immutable change to the configuration, optionally recording history. */
function commit(set: Set, get: Get, recipe: (c: Configuration) => Configuration, transient = false) {
  const { config, past } = get();
  const next = { ...recipe(config), updatedAt: new Date().toISOString() };
  if (transient) {
    set({ config: next });
  } else {
    set({ config: next, past: [...past, config].slice(-HISTORY_LIMIT), future: [] });
  }
}

function updatePanel(c: Configuration, panelId: string, recipe: (p: PanelDesign) => PanelDesign): Configuration {
  return { ...c, panels: { ...c.panels, [panelId]: recipe(c.panels[panelId]) } };
}

export function createConfiguratorStore(product: ProductDefinition, initial?: Configuration) {
  return createStore<ConfiguratorState>()((set, get) => {
    const panelOf = () => get().selection.panelId;

    /**
     * A wall panel disappears with its wall (add-on removed, undo, reset…):
     * move the selection to the first panel that still exists.
     */
    const keepSelectionValid = () => {
      const { config, selection } = get();
      const panel = product.panels.find((p) => p.id === selection.panelId);
      if (panel && isPanelActive(product, panel, config.addons)) return;
      set({ selection: { panelId: activePanels(product, config.addons)[0].id, elementId: null } });
    };

    return {
      product,
      config: initial ?? createDefaultConfiguration(product),
      selection: { panelId: product.panels[0].id, elementId: null },
      focusNonce: 0,
      past: [],
      future: [],

      setOption: (groupId, valueId) =>
        commit(set, get, (c) => {
          const options = { ...c.options, [groupId]: valueId };
          // A new size can reshape the panels: keep every design's layout intact.
          return { ...c, options, panels: refitDesigns(product, c.panels, c, { options, addons: c.addons }) };
        }),
      setAddon: (addonId, qty) => {
        commit(set, get, (c) => {
          const addons = { ...c.addons, [addonId]: Math.max(0, qty) };
          // Walls can change height (full ↔ half): refit their artwork too.
          return { ...c, addons, panels: refitDesigns(product, c.panels, c, { options: c.options, addons }) };
        });
        keepSelectionValid();
      },
      setQuantity: (qty) => commit(set, get, (c) => ({ ...c, quantity: Math.max(1, Math.min(999, qty || 1)) })),

      selectPanel: (panelId, opts) =>
        set((s) => ({
          selection: { panelId, elementId: opts?.elementId ?? null },
          focusNonce: opts?.focus === false ? s.focusNonce : s.focusNonce + 1,
        })),
      selectElement: (elementId) => set((s) => ({ selection: { ...s.selection, elementId } })),

      setBackground: (color, scope = 'panel') => {
        const source = product.panels.find((p) => p.id === panelOf())!;
        // One commit, so recolouring the whole tent is a single undo step.
        commit(set, get, (c) => {
          const panels = { ...c.panels };
          for (const panel of product.panels) {
            const inScope =
              scope === 'all' || panel.id === source.id || (scope === 'group' && panel.group === source.group);
            if (inScope) panels[panel.id] = { ...panels[panel.id], background: color };
          }
          return { ...c, panels };
        });
      },

      addText: (partial) => {
        const el = createTextElement(partial);
        commit(set, get, (c) => updatePanel(c, panelOf(), (p) => ({ ...p, elements: [...p.elements, el] })));
        get().selectElement(el.id);
      },

      addImage: (asset) => {
        const el = createImageElement(asset.id);
        commit(set, get, (c) => ({
          ...updatePanel(c, panelOf(), (p) => ({ ...p, elements: [...p.elements, el] })),
          assets: { ...c.assets, [asset.id]: asset },
        }));
        get().selectElement(el.id);
      },

      updateElement: (elementId, patch, opts) =>
        commit(
          set,
          get,
          (c) =>
            updatePanel(c, panelOf(), (p) => ({
              ...p,
              elements: p.elements.map((e) => (e.id === elementId ? ({ ...e, ...patch } as DesignElement) : e)),
            })),
          opts?.transient,
        ),

      removeElement: (elementId) => {
        commit(set, get, (c) =>
          updatePanel(c, panelOf(), (p) => ({ ...p, elements: p.elements.filter((e) => e.id !== elementId) })),
        );
        if (get().selection.elementId === elementId) get().selectElement(null);
      },

      duplicateElement: (elementId) => {
        const src = get().config.panels[panelOf()].elements.find((e) => e.id === elementId);
        if (!src) return;
        const copy = { ...cloneElement(src), x: Math.min(0.95, src.x + 0.04), y: Math.min(0.95, src.y + 0.04) };
        commit(set, get, (c) => updatePanel(c, panelOf(), (p) => ({ ...p, elements: [...p.elements, copy] })));
        get().selectElement(copy.id);
      },

      moveElementInStack: (elementId, dir) =>
        commit(set, get, (c) =>
          updatePanel(c, panelOf(), (p) => {
            const i = p.elements.findIndex((e) => e.id === elementId);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= p.elements.length) return p;
            const elements = [...p.elements];
            [elements[i], elements[j]] = [elements[j], elements[i]];
            return { ...p, elements };
          }),
        ),

      copyPanelDesignTo: (target) => {
        const source = get().selection.panelId;
        const sourcePanel = product.panels.find((p) => p.id === source)!;
        commit(set, get, (c) => {
          const panels = { ...c.panels };
          const aspectOf = (id: string) => getArtboard(product, c.options, id, c.addons).aspect;
          const from = aspectOf(source);
          for (const panel of product.panels) {
            if (panel.id === source) continue;
            if (target === 'group' && panel.group !== sourcePanel.group) continue;
            if (target === 'all' && panel.shape !== sourcePanel.shape) {
              // Different shape: only carry the background colour across.
              panels[panel.id] = { ...panels[panel.id], background: c.panels[source].background };
              continue;
            }
            const copy = {
              background: c.panels[source].background,
              elements: c.panels[source].elements.map((e) => cloneElement(e)),
            };
            // Same shape, other proportions (valance → wall): keep the layout.
            panels[panel.id] = refitDesign(panel, copy, from, aspectOf(panel.id));
          }
          return { ...c, panels };
        });
      },

      beginGesture: () => set((s) => ({ past: [...s.past, s.config].slice(-HISTORY_LIMIT), future: [] })),

      undo: () => {
        const { past, config, future } = get();
        const prev = past[past.length - 1];
        if (!prev) return;
        set({ config: prev, past: past.slice(0, -1), future: [config, ...future] });
        keepSelectionValid();
      },
      redo: () => {
        const { past, config, future } = get();
        const next = future[0];
        if (!next) return;
        set({ config: next, past: [...past, config], future: future.slice(1) });
        keepSelectionValid();
      },
      reset: () => {
        commit(set, get, () => createDefaultConfiguration(product));
        keepSelectionValid();
      },
      replaceConfiguration: (config) => {
        set({ config, past: [], future: [] });
        keepSelectionValid();
      },
      markSaved: (id) => set((s) => ({ config: { ...s.config, id } })),
    };
  });
}

export type ConfiguratorStore = ReturnType<typeof createConfiguratorStore>;

export const ConfiguratorContext = createContext<ConfiguratorStore | null>(null);

export function useConfigurator<T>(selector: (s: ConfiguratorState) => T): T {
  const store = useContext(ConfiguratorContext);
  if (!store) throw new Error('useConfigurator must be used inside <ConfiguratorContext.Provider>');
  return useStore(store, selector);
}

export function useConfiguratorStore(): ConfiguratorStore {
  const store = useContext(ConfiguratorContext);
  if (!store) throw new Error('useConfiguratorStore must be used inside <ConfiguratorContext.Provider>');
  return store;
}
