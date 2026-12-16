import { ArrowRight, ShoppingBag } from 'lucide-react';
import { formatMoney } from '../../core/format';
import type { useCheckout } from '../../hooks/useCheckout';
import type { QuoteState } from '../../hooks/useQuote';
import { STEPS, useGoToStep, useUi } from '../../ui/uiStore';
import { AnimatedMoney } from '../ui/motion';

/** Live price + primary call to action (next step, or add to cart on review). */
export function CheckoutBar({ quoteState, checkout }: { quoteState: QuoteState; checkout: ReturnType<typeof useCheckout> }) {
  const step = useUi((s) => s.step);
  const goTo = useGoToStep();
  const { quote, loading, error } = quoteState;
  const index = STEPS.findIndex((s) => s.id === step);
  const next = STEPS[index + 1];

  return (
    <div className="checkout-bar">
      <div className="price" aria-live="polite">
        <span className="price-caption">
          {loading ? <span className="spinner spinner-sm" /> : null}
          {quote && quote.unitPrice !== quote.total ? `${formatMoney(quote.unitPrice, quote.currency)} / tent` : 'Total'}
        </span>
        <span className={`price-value${loading ? ' updating' : ''}`}>
          {quote ? <AnimatedMoney value={quote.total} currency={quote.currency} /> : '—'}
        </span>
        {error && <span className="error tiny">Pricing unavailable</span>}
        {checkout.error && <span className="error tiny">{checkout.error}</span>}
      </div>
      {next ? (
        <button type="button" className="btn btn-primary btn-cta" onClick={() => goTo(next.id)}>
          <span>{next.label}</span>
          <ArrowRight size={17} />
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-cta"
          onClick={checkout.addToCart}
          disabled={checkout.busy || !quote}
        >
          {checkout.busy ? <span className="spinner spinner-light" /> : <ShoppingBag size={17} />}
          <span>{checkout.busy ? checkout.stepLabel : 'Add to cart'}</span>
        </button>
      )}
    </div>
  );
}
