import { useEffect, useState } from 'react';
import { toQuoteRequest } from '../core/configuration';
import { useConfigurator } from '../core/store';
import type { Quote, QuoteRequest } from '../core/types';
import { services } from '../services';

export interface QuoteState {
  quote: Quote | null;
  loading: boolean;
  error: string | null;
}

interface Result {
  key: string;
  quote: Quote | null;
  error: string | null;
}

/**
 * Debounced, cancellable quote fetching. The request is derived from the
 * configuration and keyed by its JSON, so moving artwork around (which does
 * not change price) never triggers a network call. Stale responses are
 * aborted; the last good quote stays visible while a new one loads.
 */
export function useQuote(debounceMs = 200): QuoteState {
  const product = useConfigurator((s) => s.product);
  const config = useConfigurator((s) => s.config);
  const requestKey = JSON.stringify(toQuoteRequest(product, config));
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const request = JSON.parse(requestKey) as QuoteRequest;
    const timer = setTimeout(() => {
      services.pricing
        .quote(request, ctrl.signal)
        .then((quote) => setResult({ key: requestKey, quote, error: null }))
        .catch((err: Error) => {
          if (err.name === 'AbortError') return;
          setResult((prev) => ({ key: requestKey, quote: prev?.quote ?? null, error: err.message }));
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [requestKey, debounceMs]);

  return {
    quote: result?.quote ?? null,
    loading: result?.key !== requestKey,
    error: result?.key === requestKey ? result.error : null,
  };
}
