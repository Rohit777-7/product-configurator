import { ChevronDown, ClipboardCheck, FileDown, Package, Palette, Ruler } from 'lucide-react';
import { optionLabel } from '../../core/configuration';
import { useConfigurator } from '../../core/store';
import type { useCheckout } from '../../hooks/useCheckout';
import type { QuoteState } from '../../hooks/useQuote';
import { STEPS, useGoToStep, useUi, type StepId } from '../../ui/uiStore';
import { DesignTools } from '../sidebar/DesignTools';
import { OptionGroups } from '../sidebar/OptionGroups';
import { PanelPicker } from '../sidebar/PanelPicker';
import { Addons, PriceBreakdown, QuantityField } from '../sidebar/Summary';
import { useStaggerIn } from '../../hooks/useStaggerIn';

const STEP_ICONS: Record<StepId, typeof Ruler> = {
  build: Ruler,
  design: Palette,
  extras: Package,
  review: ClipboardCheck,
};

export function StepTabs() {
  const step = useUi((s) => s.step);
  const goTo = useGoToStep();
  return (
    <nav className="step-tabs" aria-label="Configuration steps">
      {STEPS.map((s, i) => {
        const Icon = STEP_ICONS[s.id];
        const active = s.id === step;
        return (
          <button
            key={s.id}
            type="button"
            className={`step-tab${active ? ' active' : ''}`}
            aria-current={active ? 'step' : undefined}
            onClick={() => goTo(s.id)}
          >
            <span className="step-num">{i + 1}</span>
            <Icon size={16} className="step-icon" />
            <span className="step-label">{s.short}</span>
          </button>
        );
      })}
    </nav>
  );
}

function Review({ quoteState, checkout }: { quoteState: QuoteState; checkout: ReturnType<typeof useCheckout> }) {
  const product = useConfigurator((s) => s.product);
  const config = useConfigurator((s) => s.config);
  const customized = product.panels.filter((p) => config.panels[p.id].elements.length > 0).length;
  const addons = product.addons.filter((a) => config.addons[a.id] > 0);
  return (
    <div className="review">
      <dl className="summary-list">
        {product.optionGroups.map((g) => (
          <div key={g.id}>
            <dt>{g.label}</dt>
            <dd>{optionLabel(product, g.id, config.options[g.id])}</dd>
          </div>
        ))}
        <div>
          <dt>Custom panels</dt>
          <dd>
            {customized} of {product.panels.length}
          </dd>
        </div>
        <div>
          <dt>Add-ons</dt>
          <dd>{addons.length ? addons.map((a) => `${a.label} ×${config.addons[a.id]}`).join(', ') : 'None'}</dd>
        </div>
        <div>
          <dt>Quantity</dt>
          <dd>{config.quantity}</dd>
        </div>
      </dl>
      <PriceBreakdown quoteState={quoteState} />
      <button type="button" className="btn btn-outline btn-block" onClick={checkout.downloadPdf} disabled={checkout.busy}>
        <FileDown size={16} /> Download production proof (PDF)
      </button>
    </div>
  );
}

function StepContent({ quoteState, checkout }: { quoteState: QuoteState; checkout: ReturnType<typeof useCheckout> }) {
  const step = useUi((s) => s.step);
  switch (step) {
    case 'build':
      return <OptionGroups ids={['size', 'fabric', 'frame', 'frameColor']} />;
    case 'design':
      return (
        <>
          <PanelPicker />
          <DesignTools />
        </>
      );
    case 'extras':
      return (
        <>
          <Addons />
          <div className="spacer" />
          <OptionGroups ids={['production']} />
          <QuantityField />
        </>
      );
    case 'review':
      return <Review quoteState={quoteState} checkout={checkout} />;
  }
}

export function StepPanel({
  quoteState,
  checkout,
  wide,
  footer,
}: {
  quoteState: QuoteState;
  checkout: ReturnType<typeof useCheckout>;
  wide: boolean;
  footer?: React.ReactNode;
}) {
  const step = useUi((s) => s.step);
  const collapsed = useUi((s) => s.sheetCollapsed) && !wide;
  const setCollapsed = useUi((s) => s.setSheetCollapsed);
  const current = STEPS.find((s) => s.id === step)!;
  const body = useStaggerIn<HTMLDivElement>(step);

  return (
    <aside className={`panel${collapsed ? ' collapsed' : ''}`} aria-label="Configuration">
      {!wide && (
        <button
          type="button"
          className="sheet-handle"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand options' : 'Collapse options'}
          aria-expanded={!collapsed}
        >
          <span />
        </button>
      )}
      <StepTabs />
      {!collapsed && (
        <div className="panel-body" key={step} ref={body}>
          {wide && (
            <header className="panel-title">
              <h2>{current.label}</h2>
              <span className="muted small">
                Step {STEPS.indexOf(current) + 1} of {STEPS.length}
              </span>
            </header>
          )}
          <StepContent quoteState={quoteState} checkout={checkout} />
        </div>
      )}
      {!wide && collapsed && (
        <button type="button" className="sheet-expand" onClick={() => setCollapsed(false)}>
          Show {current.label.toLowerCase()} options <ChevronDown size={14} style={{ transform: 'rotate(180deg)' }} />
        </button>
      )}
      {footer}
    </aside>
  );
}
