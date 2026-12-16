import { BadgeCheck, Check, Maximize2, Minimize2, Moon, Redo2, RotateCcw, Share2, Sun, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { optionLabel } from '../../core/configuration';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import { BRAND } from '../../brand';
import { canFullscreen, toggleFullscreen, useFullscreen } from '../../ui/fullscreen';
import { useTheme } from '../../ui/theme';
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
    <button
      type="button"
      className={`btn topbar-share${copied ? ' is-done' : ''}`}
      onClick={onClick}
      title="Save and copy a share link"
    >
      {copied ? <Check size={16} /> : <Share2 size={16} />}
      <span className="hide-compact">{copied ? 'Link copied' : 'Share'}</span>
    </button>
  );
}

function FullscreenToggle() {
  const on = useFullscreen();
  if (!canFullscreen()) return null;
  return (
    <button
      type="button"
      className="round-btn fs-toggle"
      onClick={toggleFullscreen}
      aria-label={on ? 'Exit full screen' : 'Full screen'}
      title={on ? 'Exit full screen (Esc)' : 'Full screen'}
    >
      {on ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
    </button>
  );
}

function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const toggle = useTheme((s) => s.toggle);
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      className={`theme-toggle${dark ? ' is-dark' : ''}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
    >
      <Sun size={17} className="theme-icon theme-sun" aria-hidden />
      <Moon size={16} className="theme-icon theme-moon" aria-hidden />
    </button>
  );
}

export function TopBar() {
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const canUndo = useConfigurator((s) => s.past.length > 0);
  const canRedo = useConfigurator((s) => s.future.length > 0);
  const undo = useConfigurator((s) => s.undo);
  const redo = useConfigurator((s) => s.redo);
  const reset = useConfigurator((s) => s.reset);
  // The tagline doubles as the trust strip: "a · b · c" → three chips.
  const highlights = product.tagline.split('·').map((t) => t.trim()).filter(Boolean)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1));
  const model = optionLabel(product, product.modelOption, options[product.modelOption]);

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark className="brand-mark" />
        <div className="brand-text">
          <h1 className="brand-name">{BRAND.name}</h1>
          <p className="brand-descriptor">{BRAND.descriptor}</p>
        </div>
        <span className="brand-sep" aria-hidden />
        <div className="brand-product" title={product.tagline}>
          <span className="brand-product-label">
            <span className="brand-product-dot" aria-hidden />
            Configuring
          </span>
          <span className="brand-product-line">
            <span className="brand-product-name">{product.name}</span>
            <span className="brand-product-size">{model}</span>
          </span>
        </div>
      </div>

      <ul className="topbar-highlights" aria-label="Included">
        {highlights.map((h) => (
          <li key={h}>
            <BadgeCheck size={13} aria-hidden />
            {h}
          </li>
        ))}
      </ul>

      <div className="topbar-actions">
        <div className="toolbar" role="toolbar" aria-label="Editing and view">
          <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={17} />
          </button>
          <span className="history-sep" aria-hidden />
          <button
            type="button"
            className="icon-btn"
            onClick={() => window.confirm('Start over with the default design?') && reset()}
            title="Start over"
            aria-label="Start over"
          >
            <RotateCcw size={16} />
          </button>
          <span className="history-sep" aria-hidden />
          <FullscreenToggle />
          <ThemeToggle />
        </div>
        <ShareButton />
      </div>
    </header>
  );
}
