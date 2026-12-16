import { useCallback, useState } from 'react';
import { toQuoteRequest } from '../core/configuration';
import { generateProductionPdf, type PdfPreview } from '../core/pdf/productionPdf';
import { useConfiguratorStore } from '../core/store';
import { viewerBridge, viewLabel, type ViewName } from '../components/viewer/viewerBridge';
import { services } from '../services';
import { buildCartPayload, type CartPayload, type CartResult } from '../services/cart';
import type { Quote } from '../core/types';

export type CheckoutStep = 'idle' | 'saving' | 'rendering' | 'pricing' | 'adding' | 'done' | 'error';

export interface CheckoutOutcome {
  result: CartResult;
  payload: CartPayload;
  configurationId: string;
  pdfUrl: string;
  adapter: string;
  /** Price locked for this cart line. */
  quote: Quote;
  /** Hero render of the configured product (data URL), if the viewer was up. */
  preview?: string;
}

const STEP_LABEL: Record<CheckoutStep, string> = {
  idle: '',
  saving: 'Saving configuration…',
  rendering: 'Rendering production proof…',
  pricing: 'Locking price…',
  adding: 'Adding to cart…',
  done: '',
  error: '',
};

async function capturePreviews(): Promise<{ previews: PdfPreview[]; card?: string }> {
  const api = viewerBridge.get();
  if (!api) return { previews: [] };
  const hero = await api.capture(['hero'], 1800, 900);
  const sides: ViewName[] = ['front', 'right', 'back', 'left'];
  const small = await api.capture(sides, 720, 540);
  // 4:3 hero for the cart confirmation card.
  const card = await api.capture(['hero'], 960, 720);
  return {
    previews: [
      ...(hero.hero ? [{ label: viewLabel('hero'), dataUrl: hero.hero }] : []),
      ...sides.filter((v) => small[v]).map((v) => ({ label: viewLabel(v), dataUrl: small[v]! })),
    ],
    card: card.hero,
  };
}

/**
 * Orchestrates "Add to cart":
 *  1. persist the configuration (→ configuration id, the join key for the order)
 *  2. render 3D previews + production PDF and upload it
 *  3. re-quote server-side so the cart reflects an authoritative, fresh price
 *  4. hand the Shopify cart payload to the active cart adapter
 */
export function useCheckout() {
  const store = useConfiguratorStore();
  const [step, setStep] = useState<CheckoutStep>('idle');
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<CheckoutOutcome | null>(null);

  const buildPdf = useCallback(
    async (configurationId: string) => {
      const { product, config } = store.getState();
      const quote = await services.pricing.quote(toQuoteRequest(product, config)).catch(() => null);
      const { previews, card } = await capturePreviews();
      const blob = await generateProductionPdf({ product, config, quote, configurationId, previews });
      return { blob, preview: card };
    },
    [store],
  );

  const downloadPdf = useCallback(async () => {
    setError(null);
    setStep('rendering');
    try {
      const { config } = store.getState();
      const { blob } = await buildPdf(config.id ?? 'DRAFT');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `canopy-proof-${config.id ?? 'draft'}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setStep('idle');
    } catch (e) {
      setError((e as Error).message);
      setStep('error');
    }
  }, [buildPdf, store]);

  const addToCart = useCallback(async () => {
    setError(null);
    try {
      setStep('saving');
      const saved = await services.configurations.save(store.getState().config);
      store.getState().markSaved(saved.id);

      setStep('rendering');
      const { blob: pdf, preview } = await buildPdf(saved.id);
      const doc = await services.configurations.uploadDocument(saved.id, 'production-pdf', pdf);

      setStep('pricing');
      const { product, config } = store.getState();
      const quote = await services.pricing.quote(toQuoteRequest(product, config));

      setStep('adding');
      const payload = buildCartPayload(product, config, quote, {
        configurationId: saved.id,
        productionPdfUrl: doc.url,
      });
      const result = await services.cart.addToCart(payload);
      setOutcome({ result, payload, configurationId: saved.id, pdfUrl: doc.url, adapter: services.cart.name, quote, preview });
      setStep(result.ok ? 'done' : 'error');
      if (!result.ok) setError(result.message);
    } catch (e) {
      setError((e as Error).message);
      setStep('error');
    }
  }, [buildPdf, store]);

  return {
    step,
    busy: step !== 'idle' && step !== 'done' && step !== 'error',
    stepLabel: STEP_LABEL[step],
    error,
    outcome,
    clearOutcome: () => {
      setOutcome(null);
      setStep('idle');
    },
    addToCart,
    downloadPdf,
  };
}
