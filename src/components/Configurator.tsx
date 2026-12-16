import { lazy, Suspense, useEffect, useState } from 'react';
import { normalizeConfiguration } from '../core/configuration';
import { draftKey } from '../core/format';
import { useConfigurator, useConfiguratorStore } from '../core/store';
import { useCheckout } from '../hooks/useCheckout';
import { useQuote } from '../hooks/useQuote';
import { services } from '../services';
import { isEmbedded, postToParent, startEmbedBridge } from '../services/embedBridge';
import { CartModal } from './CartModal';
import { PanelEditor2D } from './editor/PanelEditor2D';
import { DesignTools } from './sidebar/DesignTools';
import { OptionGroups } from './sidebar/OptionGroups';
import { PanelPicker } from './sidebar/PanelPicker';
import { Addons, PriceBreakdown, QuantityField } from './sidebar/Summary';
import { Section } from './ui/controls';

// three.js + R3F are the heaviest part of the bundle: load them in parallel
// with the rest of the UI rather than blocking first paint.
const Viewer3D = lazy(() => import('./viewer/Viewer3D').then((m) => ({ default: m.Viewer3D })));

function useDraftPersistence() {
  const store = useConfiguratorStore();
  useEffect(() => {
    let t = 0;
    return store.subscribe((s, prev) => {
      if (s.config === prev.config) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        try {
          localStorage.setItem(draftKey(s.product.id), JSON.stringify(s.config));
        } catch {
          /* quota exceeded – drafts are best-effort */
        }
      }, 800);
    });
  }, [store]);
}

function useSharedConfigurationLoader() {
  const store = useConfiguratorStore();
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('config');
    if (!id) return;
    services.configurations.load(id).then((cfg) => {
      if (cfg) store.getState().replaceConfiguration(normalizeConfiguration(store.getState().product, cfg));
    });
  }, [store]);
}

function HistoryButtons() {
  const canUndo = useConfigurator((s) => s.past.length > 0);
  const canRedo = useConfigurator((s) => s.future.length > 0);
  const undo = useConfigurator((s) => s.undo);
  const redo = useConfigurator((s) => s.redo);
  const reset = useConfigurator((s) => s.reset);
  return (
    <div className="history">
      <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
        ↶
      </button>
      <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
        ↷
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => window.confirm('Start over with the default design?') && reset()}
      >
        Reset
      </button>
    </div>
  );
}

function ShareButton() {
  const store = useConfiguratorStore();
  const [label, setLabel] = useState('Save & share');
  const onClick = async () => {
    const saved = await services.configurations.save(store.getState().config);
    store.getState().markSaved(saved.id);
    try {
      await navigator.clipboard.writeText(saved.url);
      setLabel('Link copied ✓');
    } catch {
      window.prompt('Share this link', saved.url);
    }
    setTimeout(() => setLabel('Save & share'), 2500);
  };
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClick}>
      {label}
    </button>
  );
}

export function Configurator() {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const quoteState = useQuote();
  const checkout = useCheckout();
  const embedded = isEmbedded();

  useDraftPersistence();
  useSharedConfigurationLoader();

  useEffect(
    () =>
      startEmbedBridge((cmd) => {
        if (cmd.type === 'set-option') store.getState().setOption(cmd.groupId, cmd.valueId);
      }),
    [store],
  );
  useEffect(() => {
    if (quoteState.quote) postToParent('quote', { total: quoteState.quote.total, currency: quoteState.quote.currency });
  }, [quoteState.quote]);

  return (
    <div className={`app${embedded ? ' embedded' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <h1>{product.name}</h1>
          <p className="muted small hide-sm">{product.tagline}</p>
        </div>
        <div className="topbar-actions">
          <HistoryButtons />
          <ShareButton />
        </div>
      </header>

      <main className="workspace">
        <section className="stage" aria-label="Preview">
          <div className="stage-3d">
            <Suspense fallback={<div className="viewer-loader center"><span className="spinner" /> Loading 3D viewer…</div>}>
              <Viewer3D />
            </Suspense>
            <span className="stage-hint muted small">Drag to orbit · scroll to zoom · click a panel to edit it</span>
          </div>
          <div className="stage-2d">
            <PanelEditor2D />
          </div>
        </section>

        <aside className="sidebar" aria-label="Configuration">
          <div className="sidebar-scroll">
            <Section step={1} title="Size & frame">
              <OptionGroups ids={['size', 'frame', 'frameColor']} />
            </Section>
            <Section step={2} title="Design your canopy">
              <PanelPicker />
              <DesignTools />
            </Section>
            <Section step={3} title="Add-ons">
              <Addons />
            </Section>
            <Section step={4} title="Production & quantity">
              <OptionGroups ids={['production']} />
              <QuantityField />
            </Section>
          </div>

          <footer className="checkout">
            <PriceBreakdown quoteState={quoteState} />
            {checkout.error && <p className="error small">{checkout.error}</p>}
            <div className="checkout-actions">
              <button type="button" className="btn" onClick={checkout.downloadPdf} disabled={checkout.busy}>
                Proof PDF
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={checkout.addToCart}
                disabled={checkout.busy || !quoteState.quote}
              >
                {checkout.busy ? checkout.stepLabel : 'Add to cart'}
              </button>
            </div>
          </footer>
        </aside>
      </main>

      {checkout.outcome && <CartModal outcome={checkout.outcome} onClose={checkout.clearOutcome} />}
    </div>
  );
}
