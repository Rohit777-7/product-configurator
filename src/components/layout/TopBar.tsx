import { Check, Redo2, RotateCcw, Share2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import { BRAND } from '../../brand';
import { services } from '../../services';
import { BrandMark } from '../BrandMark';

function ShareButton() {
  const store = useConfiguratorStore();
  const [copied, setCopied] = useState(false);
  const onClick = async () => {
    const saved = await services.configurations.save(store.getState().config);
    store.getState().markSaved(saved.id);
    try {
      await navigator.clipboard.writeText(saved.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt('Share this link', saved.url);
    }
  };
  return (
    <button type="button" className="btn btn-ghost btn-icon-text" onClick={onClick} title="Save and copy a share link">
      {copied ? <Check size={16} /> : <Share2 size={16} />}
      <span className="hide-compact">{copied ? 'Link copied' : 'Share'}</span>
    </button>
  );
}

export function TopBar() {
  const product = useConfigurator((s) => s.product);
  const canUndo = useConfigurator((s) => s.past.length > 0);
  const canRedo = useConfigurator((s) => s.future.length > 0);
  const undo = useConfigurator((s) => s.undo);
  const redo = useConfigurator((s) => s.redo);
  const reset = useConfigurator((s) => s.reset);

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark className="brand-mark" />
        <div className="brand-text">
          <h1>
            <span className="brand-name">{BRAND.name}</span>
            <span className="brand-product">{product.name}</span>
          </h1>
          <p className="hide-compact">{product.tagline}</p>
        </div>
      </div>
      <div className="topbar-actions">
        <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo2 size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          <Redo2 size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => window.confirm('Start over with the default design?') && reset()}
          title="Start over"
          aria-label="Start over"
        >
          <RotateCcw size={17} />
        </button>
        <span className="divider" />
        <ShareButton />
      </div>
    </header>
  );
}
