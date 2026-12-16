import { useEffect } from 'react';
import type { CheckoutOutcome } from '../hooks/useCheckout';

export function CartModal({ outcome, onClose }: { outcome: CheckoutOutcome; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cart-title" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2 id="cart-title">{outcome.result.ok ? '✓ ' : ''}{outcome.result.message}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <dl className="kv">
          <dt>Configuration</dt>
          <dd>
            <code>{outcome.configurationId}</code>
          </dd>
          <dt>Cart adapter</dt>
          <dd>{outcome.adapter}</dd>
          <dt>Production PDF</dt>
          <dd>
            <a href={outcome.pdfUrl} target="_blank" rel="noreferrer">
              Open PDF
            </a>
          </dd>
        </dl>
        <p className="muted small">
          Payload sent to Shopify <code>POST /cart/add.js</code> (hidden <code>_</code> properties link the order to the
          configuration, quote and PDF):
        </p>
        <pre className="payload">{JSON.stringify(outcome.payload, null, 2)}</pre>
        {outcome.result.cartUrl && (
          <a className="btn btn-primary" href={outcome.result.cartUrl} target="_top">
            View cart
          </a>
        )}
      </div>
    </div>
  );
}
