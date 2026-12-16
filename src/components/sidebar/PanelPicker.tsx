import { memo, useEffect, useRef } from 'react';
import { getArtboard } from '../../core/configuration';
import { drawPanel } from '../../core/render/panelRenderer';
import { useConfigurator } from '../../core/store';
import type { PanelDefinition } from '../../core/types';
import { useImageVersion } from '../../hooks/useImageVersion';

const THUMB_H = 34;

/** Live thumbnail; subscribes only to its own panel's design. */
const PanelThumb = memo(function PanelThumb({ panel }: { panel: PanelDefinition }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const design = useConfigurator((s) => s.config.panels[panel.id]);
  const assets = useConfigurator((s) => s.config.assets);
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const imageVersion = useImageVersion();
  const { aspect } = getArtboard(product, options, panel.id);
  const h = THUMB_H;
  const w = Math.min(92, Math.round(h * aspect));
  const hh = Math.round(w / aspect);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr;
    c.height = hh * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hh);
    drawPanel(ctx, design, panel.shape, w, hh, assets);
  }, [design, assets, w, hh, panel.shape, imageVersion]);

  return <canvas ref={ref} style={{ width: w, height: hh }} aria-hidden />;
});

export function PanelPicker() {
  const product = useConfigurator((s) => s.product);
  const selected = useConfigurator((s) => s.selection.panelId);
  const selectPanel = useConfigurator((s) => s.selectPanel);
  const panels = useConfigurator((s) => s.config.panels);

  return (
    <div className="panel-picker">
      {product.panelGroups.map((group) => (
        <div key={group.id} className="panel-group">
          <div className="panel-group-label">{group.label}</div>
          <div className="panel-grid">
            {product.panels
              .filter((p) => p.group === group.id)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`panel-btn${p.id === selected ? ' active' : ''}`}
                  onClick={() => selectPanel(p.id)}
                  aria-pressed={p.id === selected}
                  title={p.label}
                >
                  <PanelThumb panel={p} />
                  <span>
                    {p.side.charAt(0).toUpperCase() + p.side.slice(1)}
                    {panels[p.id].elements.length > 0 && <i className="dot" aria-label="customised" />}
                  </span>
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
