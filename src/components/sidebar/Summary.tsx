import { Luggage, Package, PanelBottom, RectangleVertical, Weight, type LucideIcon } from 'lucide-react';
import { formatMoney } from '../../core/format';
import type { Quote } from '../../core/types';
import { useConfigurator } from '../../core/store';
import type { QuoteState } from '../../hooks/useQuote';
import { Field, Stepper } from '../ui/controls';


const ADDON_ICONS: Record<string, LucideIcon> = {
  'full-wall': RectangleVertical,
  'half-wall': PanelBottom,
  weights: Weight,
  'roller-bag': Luggage,
};

/** Add-ons as cards: icon, copy, live line price from the quote, quantity stepper. */
export function Addons({ quote }: { quote: Quote | null }) {
  const product = useConfigurator((s) => s.product);
  const addons = useConfigurator((s) => s.config.addons);
  const setAddon = useConfigurator((s) => s.setAddon);
  return (
    <div className="addon-grid">
      {product.addons.map((a) => {
        const qty = addons[a.id] ?? 0;
        const line = quote?.lines.find((l) => l.code === `addon:${a.id}`);
        const Icon = ADDON_ICONS[a.id] ?? Package;
        return (
          <div key={a.id} className={`addon-card${qty > 0 ? ' is-on' : ''}`}>
            <span className="addon-icon" aria-hidden>
              <Icon size={19} strokeWidth={1.8} />
            </span>
            <div className="addon-text">
              <div className="addon-label">{a.label}</div>
              <div className="addon-desc">{a.description}</div>
              {qty > 0 && line && (
                <span className="addon-price">
                  {qty > 1 ? `${qty} × ${formatMoney(line.unitPrice, quote!.currency)} = ` : '+'}
                  {formatMoney(line.total, quote!.currency)}
                </span>
              )}
            </div>
            <Stepper label={a.label} value={qty} max={a.maxQuantity} onChange={(v) => setAddon(a.id, v)} />
          </div>
        );
      })}
    </div>
  );
}

export function QuantityField() {
  const quantity = useConfigurator((s) => s.config.quantity);
  const setQuantity = useConfigurator((s) => s.setQuantity);
  return (
    <Field label="Quantity (tents)" inline>
      <Stepper label="Quantity" value={quantity} min={1} max={999} onChange={setQuantity} />
    </Field>
  );
}

export function PriceBreakdown({ quoteState }: { quoteState: QuoteState }) {
  const { quote, loading, error } = quoteState;
  return (
    <div className="price-box" aria-live="polite">
      <div className="price-box-head">
        <span>Price breakdown</span>
        {loading && <span className="spinner spinner-sm" />}
      </div>
      {error && <p className="error small">Pricing unavailable: {error}</p>}
      {quote && (
        <table className="breakdown">
          <tbody>
            {quote.lines.map((l) => (
              <tr key={l.code} className={l.kind === 'discount' ? 'discount' : ''}>
                <td>
                  {l.label}
                  {l.quantity > 1 && l.kind !== 'discount' && <span className="muted"> × {l.quantity}</span>}
                </td>
                <td>{formatMoney(l.total, quote.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td>{formatMoney(quote.total, quote.currency)}</td>
            </tr>
          </tfoot>
        </table>
      )}
      {quote && <p className="muted tiny">Quote {quote.quoteId} · priced by the pricing API</p>}
    </div>
  );
}
