import gsap from 'gsap';
import { Check, ChevronDown, Copy, Download, FileText, ShoppingBag, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatMoney } from '../core/format';
import { useConfigurator } from '../core/store';
import type { CheckoutOutcome } from '../hooks/useCheckout';

/** Copies text and briefly confirms it in place. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className={`cm-copy${copied ? ' is-done' : ''}`}
      aria-label={copied ? 'Copied' : label}
      title={label}
      onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

export function CartModal({ outcome, onClose }: { outcome: CheckoutOutcome; onClose: () => void }) {
  const productName = useConfigurator((s) => s.product.name);
  const root = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const { result, quote, payload } = outcome;
  const main = payload.items[0];
  // Visible line-item properties are exactly what the shopper sees in the cart.
  const specs = Object.entries(main?.properties ?? {}).filter(([k]) => !k.startsWith('_') && k !== 'Custom panels');
  const quantity = main?.quantity ?? 1;
  const json = JSON.stringify(payload, null, 2);
  const pdfName = `canopy-proof-${outcome.configurationId}.pdf`;

  const close = () => {
    const el = root.current;
    if (closing.current) return;
    closing.current = true;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onClose();
    gsap
      .timeline({ onComplete: onClose })
      .to(el.querySelector('.cm'), { y: 16, autoAlpha: 0, scale: 0.98, duration: 0.22, ease: 'power2.in' })
      .to(el, { autoAlpha: 0, duration: 0.18 }, '<0.06');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Entrance: sheet rises, the check draws itself, content follows.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    el.querySelector<HTMLElement>('.cm')?.focus({ preventScroll: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap
        .timeline({ defaults: { ease: 'power3.out' } })
        .from(el, { autoAlpha: 0, duration: 0.25 })
        .from('.cm', { y: 36, scale: 0.97, autoAlpha: 0, duration: 0.6 }, '<0.05')
        .from('.cm-badge', { scale: 0.4, autoAlpha: 0, duration: 0.5, ease: 'back.out(2.2)' }, '-=0.35')
        .from('.cm-badge-check', { strokeDashoffset: 24, duration: 0.45, ease: 'power2.out' }, '-=0.2')
        .from('.cm-rise', { y: 14, autoAlpha: 0, duration: 0.5, stagger: 0.06 }, '-=0.45')
        .from('.cm-hero img', { scale: 1.08, duration: 1.2, ease: 'power2.out' }, '<');
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div className="modal-backdrop cm-backdrop" ref={root} onClick={close} role="presentation">
      <div
        className="cm"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cm-head">
          <span className={`cm-badge${result.ok ? '' : ' is-error'}`} aria-hidden>
            {result.ok ? (
              <svg viewBox="0 0 24 24" width="22" height="22">
                <path className="cm-badge-check" d="M5.5 12.5 10 17l8.5-9" pathLength={24} />
              </svg>
            ) : (
              <X size={20} />
            )}
          </span>
          <div className="cm-title">
            <h2 id="cart-title">{result.ok ? 'Added to your cart' : 'Could not add to cart'}</h2>
            <p>{result.ok ? `${outcome.adapter} · production proof attached` : result.message}</p>
          </div>
          <button type="button" className="icon-btn cm-close" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="cm-body">
          <section className="cm-product cm-rise">
            <div className="cm-hero">
              {outcome.preview ? <img src={outcome.preview} alt={`${productName} preview`} /> : <ShoppingBag size={36} />}
              <span className="cm-qty">× {quantity}</span>
            </div>
            <div className="cm-product-info">
              <span className="cm-eyebrow">Your design</span>
              <h3>{productName}</h3>
              <ul className="cm-specs">
                {specs.map(([k, v]) => (
                  <li key={k}>
                    <span>{k}</span>
                    <strong>{v}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="cm-lines cm-rise" aria-label="Price breakdown">
            {quote.lines.map((l) => (
              <div className="cm-line" key={l.code}>
                <span>
                  {l.label}
                  {l.quantity > 1 && <em> {l.quantity} × {formatMoney(l.unitPrice, quote.currency)}</em>}
                </span>
                <span className={l.total < 0 ? 'is-saving' : ''}>{formatMoney(l.total, quote.currency)}</span>
              </div>
            ))}
            <div className="cm-total">
              <span>
                Total
                {quote.unitPrice !== quote.total && (
                  <em>{formatMoney(quote.unitPrice, quote.currency)} per tent</em>
                )}
              </span>
              <strong>{formatMoney(quote.total, quote.currency)}</strong>
            </div>
          </section>

          <section className="cm-refs cm-rise">
            <div className="cm-pdf">
              <span className="cm-pdf-icon" aria-hidden>
                <FileText size={18} />
              </span>
              <div>
                <strong>Production proof</strong>
                <span>Artwork, sizes and specification · PDF</span>
              </div>
              <a className="btn btn-outline btn-sm" href={outcome.pdfUrl} target="_blank" rel="noreferrer">
                Open
              </a>
              <a className="icon-btn" href={outcome.pdfUrl} download={pdfName} aria-label="Download PDF" title="Download PDF">
                <Download size={16} />
              </a>
            </div>
            <dl className="cm-ids">
              <div>
                <dt>Configuration</dt>
                <dd>
                  <code>{outcome.configurationId}</code>
                  <CopyButton text={outcome.configurationId} label="Copy configuration ID" />
                </dd>
              </div>
              <div>
                <dt>Quote</dt>
                <dd>
                  <code>{quote.quoteId}</code>
                  <CopyButton text={quote.quoteId} label="Copy quote ID" />
                </dd>
              </div>
            </dl>
          </section>

          <details className="cm-dev cm-rise">
            <summary>
              <span>
                Shopify payload <code>POST /cart/add.js</code>
              </span>
              <ChevronDown size={16} className="cm-chevron" />
            </summary>
            <p className="muted small">
              Hidden <code>_</code> properties link the order to the saved configuration, the locked quote and the
              production PDF.
            </p>
            <div className="cm-code">
              <CopyButton text={json} label="Copy payload JSON" />
              <pre className="payload">{json}</pre>
            </div>
          </details>
        </div>

        <footer className="cm-foot cm-rise">
          <button type="button" className="btn btn-outline" onClick={close}>
            Keep designing
          </button>
          {result.cartUrl ? (
            <a className="btn btn-primary" href={result.cartUrl} target="_top">
              <ShoppingBag size={16} />
              <span>Go to cart</span>
            </a>
          ) : (
            <a className="btn btn-primary" href={outcome.pdfUrl} target="_blank" rel="noreferrer">
              <FileText size={16} />
              <span>View proof</span>
            </a>
          )}
        </footer>
      </div>
    </div>
  );
}
