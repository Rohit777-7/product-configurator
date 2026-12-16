import { formatMoney } from '../../core/format';
import { useConfigurator } from '../../core/store';
import type { QuoteState } from '../../hooks/useQuote';
import { Field, Stepper } from '../ui/controls';


export function Addons() {
  const product = useConfigurator((s) => s.product);
  const addons = useConfigurator((s) => s.config.addons);
  const setAddon = useConfigurator((s) => s.setAddon);
  return (
    <div className="addons">
      {product.addons.map((a) => (
        <div key={a.id} className="addon">
          <div>
            <div className="addon-label">{a.label}</div>
            <div className="muted small">{a.description}</div>
          </div>
          <Stepper label={a.label} value={addons[a.id] ?? 0} max={a.maxQuantity} onChange={(v) => setAddon(a.id, v)} />
        </div>
      ))}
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
