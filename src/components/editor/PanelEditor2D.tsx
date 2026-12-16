import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { activePanels, getArtboard } from '../../core/configuration';
import { drawPanel, measureElement, tracePanelPath, traceSafeArea } from '../../core/render/panelRenderer';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import type { DesignElement } from '../../core/types';
import { useImageVersion } from '../../hooks/useImageVersion';

const SNAP = 0.012;
const PADDING = 4;

type Gesture =
  | { kind: 'move'; id: string; startX: number; startY: number; x0: number; y0: number }
  | { kind: 'scale'; id: string; cx: number; cy: number; d0: number; v0: number; type: DesignElement['type'] }
  | { kind: 'rotate'; id: string; cx: number; cy: number };

/**
 * 2D artboard editor for the selected panel. The canvas is drawn with the
 * same `drawPanel` used by the 3D atlas; interaction happens on an HTML
 * overlay so hit-areas stay crisp and accessible.
 */
export function PanelEditor2D() {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const addons = useConfigurator((s) => s.config.addons);
  const panelId = useConfigurator((s) => s.selection.panelId);
  const selectedId = useConfigurator((s) => s.selection.elementId);
  const design = useConfigurator((s) => s.config.panels[s.selection.panelId]);
  const assets = useConfigurator((s) => s.config.assets);
  const imageVersion = useImageVersion();

  const art = getArtboard(product, options, panelId, addons);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [guides, setGuides] = useState({ v: false, h: false });
  const gesture = useRef<Gesture | null>(null);

  // Fit the artboard into the available space.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const availW = Math.max(0, box.w - PADDING * 2);
  const availH = Math.max(0, box.h - PADDING * 2);
  const W = Math.floor(Math.min(availW, availH * art.aspect));
  const H = Math.floor(W / art.aspect);

  // Draw.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || W <= 0 || H <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawPanel(ctx, design, art.panel.shape, W, H, assets);
    // Seam / edge guide.
    ctx.save();
    tracePanelPath(ctx, art.panel.shape, W, H);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(17,24,39,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Print-safe area: keep logos inside so they don't run into seams.
    traceSafeArea(ctx, art.panel.shape, W, H);
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
    ctx.restore();
  }, [design, assets, W, H, art.panel.shape, imageVersion]);

  const update = store.getState().updateElement;

  const stepPanel = (dir: 1 | -1) => {
    const ids = activePanels(product, addons).map((p) => p.id);
    const next = ids[(ids.indexOf(panelId) + dir + ids.length) % ids.length];
    store.getState().selectPanel(next);
  };

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);

  /** Starts a drag; listeners live on window so the pointer may leave the artboard. */
  const startGesture = (g: Gesture) => {
    stopGesture.current?.();
    store.getState().beginGesture();
    gesture.current = g;

    const onMove = (e: PointerEvent) => {
      const p = toLocal(e);
      if (g.kind === 'move') {
        let x = g.x0 + (p.x - g.startX) / W;
        let y = g.y0 + (p.y - g.startY) / H;
        const snapV = Math.abs(x - 0.5) < SNAP;
        const snapH = Math.abs(y - 0.5) < SNAP;
        if (snapV) x = 0.5;
        if (snapH) y = 0.5;
        setGuides({ v: snapV, h: snapH });
        update(g.id, { x: Math.min(1.1, Math.max(-0.1, x)), y: Math.min(1.1, Math.max(-0.1, y)) }, { transient: true });
      } else if (g.kind === 'scale') {
        const d = Math.hypot(p.x - g.cx, p.y - g.cy);
        const v = Math.max(0.01, (g.v0 * d) / Math.max(1, g.d0));
        update(g.id, g.type === 'text' ? { fontSize: Math.min(1.2, v) } : { width: Math.min(2, v) }, { transient: true });
      } else {
        let deg = (Math.atan2(p.y - g.cy, p.x - g.cx) * 180) / Math.PI + 90;
        deg = ((deg % 360) + 360) % 360;
        const step = e.shiftKey ? 15 : 45;
        const nearest = Math.round(deg / step) * step;
        if (e.shiftKey || Math.abs(nearest - deg) < 4) deg = nearest % 360;
        update(g.id, { rotation: Math.round(deg * 10) / 10 }, { transient: true });
      }
    };
    const onUp = () => {
      gesture.current = null;
      setGuides({ v: false, h: false });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      stopGesture.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    stopGesture.current = onUp;
  };

  const onElementDown = (e: ReactPointerEvent, el: DesignElement) => {
    e.stopPropagation();
    e.preventDefault();
    store.getState().selectElement(el.id);
    const p = toLocal(e);
    startGesture({ kind: 'move', id: el.id, startX: p.x, startY: p.y, x0: el.x, y0: el.y });
  };
  const onScaleDown = (e: ReactPointerEvent, el: DesignElement) => {
    e.stopPropagation();
    e.preventDefault();
    const p = toLocal(e);
    const cx = el.x * W;
    const cy = el.y * H;
    startGesture({ kind: 'scale', id: el.id, cx, cy, d0: Math.hypot(p.x - cx, p.y - cy), v0: el.type === 'text' ? el.fontSize : el.width, type: el.type });
  };
  const onRotateDown = (e: ReactPointerEvent, el: DesignElement) => {
    e.stopPropagation();
    e.preventDefault();
    startGesture({ kind: 'rotate', id: el.id, cx: el.x * W, cy: el.y * H });
  };

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const s = store.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      const id = s.selection.elementId;
      if (!id) return;
      const el = s.config.panels[s.selection.panelId].elements.find((x) => x.id === id);
      if (!el) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        s.removeElement(id);
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        s.duplicateElement(id);
      } else if (e.key === 'Escape') {
        s.selectElement(null);
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 0.02 : 0.004;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        s.updateElement(id, { x: el.x + dx, y: el.y + dy });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  return (
    <div className="editor2d">
      <div className="editor2d-head">
        <div className="panel-nav">
          <button type="button" className="icon-btn sm" onClick={() => stepPanel(-1)} aria-label="Previous panel">
            <ChevronLeft size={17} />
          </button>
          <div className="panel-nav-title">
            <strong>{art.panel.label}</strong>
            <span className="muted">
              {art.printWidthIn.toFixed(0)}″ × {art.printHeightIn.toFixed(0)}″ print
            </span>
          </div>
          <button type="button" className="icon-btn sm" onClick={() => stepPanel(1)} aria-label="Next panel">
            <ChevronRight size={17} />
          </button>
        </div>
        <span className="muted small hide-compact editor-hint">Drag · corner to resize · top handle to rotate · Del to remove</span>
      </div>
      <div className="editor2d-stage" ref={containerRef} onPointerDown={() => store.getState().selectElement(null)}>
        {W > 0 && (
          <div className="artboard" style={{ width: W, height: H }}>
            <canvas ref={canvasRef} style={{ width: W, height: H }} aria-label={`${art.panel.label} artwork`} />
            {guides.v && <div className="guide guide-v" />}
            {guides.h && <div className="guide guide-h" />}
            {design.elements.map((el) => {
              const { w, h } = measureElement(el, W, H, assets);
              const selected = el.id === selectedId;
              return (
                <div
                  key={el.id}
                  className={`el-box${selected ? ' selected' : ''}`}
                  style={{
                    left: el.x * W,
                    top: el.y * H,
                    width: w,
                    height: h,
                    transform: `translate(-50%, -50%) rotate(${el.rotation}deg)`,
                  }}
                  onPointerDown={(e) => onElementDown(e, el)}
                  role="button"
                  aria-label={el.type === 'text' ? `Text: ${el.text}` : 'Image'}
                >
                  {selected && (
                    <>
                      <span className="handle handle-scale" onPointerDown={(e) => onScaleDown(e, el)} title="Resize" />
                      <span className="handle handle-rotate" onPointerDown={(e) => onRotateDown(e, el)} title="Rotate" />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
