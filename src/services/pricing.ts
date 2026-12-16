import type { Quote, QuoteRequest } from '../core/types';
import { calculateQuote } from '../mock-api/pricingEngine';

/**
 * Pricing contract. The UI asks for a quote and renders it – it never
 * computes prices itself. Swap the implementation to talk to a real API.
 */
export interface PricingService {
  quote(request: QuoteRequest, signal?: AbortSignal): Promise<Quote>;
}

/** Real API: `POST {baseUrl}/quotes` → Quote JSON. */
export class HttpPricingService implements PricingService {
  private baseUrl: string;
  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }
  async quote(request: QuoteRequest, signal?: AbortSignal): Promise<Quote> {
    const res = await fetch(`${this.baseUrl}/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!res.ok) throw new Error(`Pricing API ${res.status}: ${await res.text()}`);
    return (await res.json()) as Quote;
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

/**
 * Mock API: same contract, simulated network latency, and the request is
 * round-tripped through JSON so nothing can leak by reference.
 */
export class MockPricingService implements PricingService {
  private latencyMs: number;
  constructor(latencyMs = 250) {
    this.latencyMs = latencyMs;
  }
  async quote(request: QuoteRequest, signal?: AbortSignal): Promise<Quote> {
    const wire = JSON.parse(JSON.stringify(request)) as QuoteRequest;
    await sleep(this.latencyMs + Math.random() * 150, signal);
    return JSON.parse(JSON.stringify(calculateQuote(wire))) as Quote;
  }
}
