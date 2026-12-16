import { useEffect } from 'react';
import { normalizeConfiguration } from '../core/configuration';
import { draftKey } from '../core/format';
import { useConfiguratorStore } from '../core/store';
import { useCheckout } from '../hooks/useCheckout';
import { useQuote } from '../hooks/useQuote';
import { services } from '../services';
import { isEmbedded, postToParent, startEmbedBridge } from '../services/embedBridge';
import { useTheme } from '../ui/theme';
import { SPLIT_QUERY, useMediaQuery, useUi, WIDE_QUERY } from '../ui/uiStore';
import { CartModal } from './CartModal';
import { CheckoutBar } from './layout/CheckoutBar';
import { Stage } from './layout/Stage';
import { StepPanel } from './layout/StepPanel';
import { TopBar } from './layout/TopBar';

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

/**
 * On screens without split view, jump to the 2D editor when the user starts
 * working on artwork (an element gets selected while on the design step).
 */
function useCompactEditorFollow() {
  const store = useConfiguratorStore();
  const canSplit = useMediaQuery(SPLIT_QUERY);
  useEffect(() => {
    if (canSplit) return;
    return store.subscribe((s, prev) => {
      const picked = s.selection.elementId && s.selection.elementId !== prev.selection.elementId;
      const ui = useUi.getState();
      if (picked && ui.step === 'design' && ui.viewMode === '3d') ui.setViewMode('2d');
    });
  }, [store, canSplit]);
}

/**
 * App shell. Full-viewport, never scrolls as a page:
 *  • wide    (desktop, tablet/phone landscape): stage | step panel with checkout footer
 *  • stacked (phones, tablet portrait):         stage / bottom sheet / checkout bar
 */
export function Configurator() {
  const store = useConfiguratorStore();
  const quoteState = useQuote();
  const checkout = useCheckout();
  const embedded = isEmbedded();
  const wide = useMediaQuery(WIDE_QUERY);
  const collapsed = useUi((s) => s.sheetCollapsed);

  useDraftPersistence();
  useSharedConfigurationLoader();
  useCompactEditorFollow();

  useEffect(
    () =>
      startEmbedBridge((cmd) => {
        if (cmd.type === 'set-option') store.getState().setOption(cmd.groupId, cmd.valueId);
        else useTheme.getState().setTheme(cmd.theme);
      }),
    [store],
  );
  useEffect(() => {
    if (quoteState.quote) postToParent('quote', { total: quoteState.quote.total, currency: quoteState.quote.currency });
  }, [quoteState.quote]);

  const bar = <CheckoutBar quoteState={quoteState} checkout={checkout} />;

  return (
    <div
      className={[
        'app',
        wide ? 'layout-wide' : 'layout-stacked',
        embedded ? 'embedded' : '',
        !wide && collapsed ? 'sheet-collapsed' : '',
      ].join(' ')}
    >
      <TopBar />
      <Stage />
      <StepPanel quoteState={quoteState} checkout={checkout} wide={wide} footer={wide ? bar : undefined} />
      {!wide && bar}
      {checkout.outcome && <CartModal outcome={checkout.outcome} onClose={checkout.clearOutcome} />}
    </div>
  );
}
