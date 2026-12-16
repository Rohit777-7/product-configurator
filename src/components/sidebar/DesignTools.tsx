import { useRef, useState } from 'react';
import { ACCEPTED_IMAGE_TYPES, fileToAsset } from '../../core/assets';
import { useConfigurator } from '../../core/store';
import type { DesignElement, ImageElement, TextElement } from '../../core/types';
import { ColorPicker, Field } from '../ui/controls';

function TextInspector({ el }: { el: TextElement }) {
  const product = useConfigurator((s) => s.product);
  const update = useConfigurator((s) => s.updateElement);
  const set = (patch: Partial<TextElement>) => update(el.id, patch);
  return (
    <>
      <Field label="Text">
        <textarea rows={2} value={el.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <div className="row">
        <Field label="Font">
          <select value={el.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })} style={{ fontFamily: el.fontFamily }}>
            {product.fonts.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Style">
          <div className="toggle-group">
            <button type="button" className={el.fontWeight === 700 ? 'active' : ''} onClick={() => set({ fontWeight: el.fontWeight === 700 ? 400 : 700 })} aria-pressed={el.fontWeight === 700} title="Bold">
              <b>B</b>
            </button>
            <button type="button" className={el.italic ? 'active' : ''} onClick={() => set({ italic: !el.italic })} aria-pressed={el.italic} title="Italic">
              <i>I</i>
            </button>
          </div>
        </Field>
      </div>
      <Field label={`Size ${Math.round(el.fontSize * 100)}%`}>
        <input type="range" min={0.03} max={0.9} step={0.005} value={el.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />
      </Field>
      <Field label={`Letter spacing ${el.letterSpacing.toFixed(2)}`}>
        <input type="range" min={-0.05} max={0.5} step={0.01} value={el.letterSpacing} onChange={(e) => set({ letterSpacing: Number(e.target.value) })} />
      </Field>
      <Field label="Text colour">
        <ColorPicker label="text colour" value={el.color} palette={product.palette} onChange={(color) => set({ color })} />
      </Field>
      <Field label="Outline">
        <ColorPicker label="outline colour" value={el.strokeColor} palette={product.palette} allowNone onChange={(strokeColor) => set({ strokeColor })} />
      </Field>
      {el.strokeColor && (
        <Field label={`Outline width ${Math.round(el.strokeWidth * 100)}%`}>
          <input type="range" min={0.01} max={0.2} step={0.005} value={el.strokeWidth} onChange={(e) => set({ strokeWidth: Number(e.target.value) })} />
        </Field>
      )}
    </>
  );
}

function ImageInspector({ el }: { el: ImageElement }) {
  const update = useConfigurator((s) => s.updateElement);
  const asset = useConfigurator((s) => s.config.assets[el.assetId]);
  return (
    <>
      <p className="muted small">
        {asset?.name} · {asset?.width}×{asset?.height}px
      </p>
      <Field label={`Width ${Math.round(el.width * 100)}% of panel`}>
        <input type="range" min={0.03} max={1.2} step={0.005} value={el.width} onChange={(e) => update(el.id, { width: Number(e.target.value) })} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={el.flipX} onChange={(e) => update(el.id, { flipX: e.target.checked })} /> Mirror horizontally
      </label>
    </>
  );
}

function ElementInspector({ el }: { el: DesignElement }) {
  const update = useConfigurator((s) => s.updateElement);
  const remove = useConfigurator((s) => s.removeElement);
  const duplicate = useConfigurator((s) => s.duplicateElement);
  const move = useConfigurator((s) => s.moveElementInStack);
  return (
    <div className="inspector">
      {el.type === 'text' ? <TextInspector el={el} /> : <ImageInspector el={el} />}
      <Field label={`Rotation ${Math.round(el.rotation)}°`}>
        <input type="range" min={0} max={359} step={1} value={el.rotation} onChange={(e) => update(el.id, { rotation: Number(e.target.value) })} />
      </Field>
      <div className="btn-row">
        <button type="button" className="btn btn-sm" onClick={() => update(el.id, { x: 0.5 })} title="Centre horizontally">
          ⇔ Centre
        </button>
        <button type="button" className="btn btn-sm" onClick={() => update(el.id, { y: 0.5 })} title="Centre vertically">
          ⇕ Middle
        </button>
        <button type="button" className="btn btn-sm" onClick={() => move(el.id, 1)} title="Bring forward">
          ↑ Forward
        </button>
        <button type="button" className="btn btn-sm" onClick={() => move(el.id, -1)} title="Send backward">
          ↓ Back
        </button>
        <button type="button" className="btn btn-sm" onClick={() => duplicate(el.id)}>
          Duplicate
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={() => remove(el.id)}>
          Delete
        </button>
      </div>
    </div>
  );
}

export function DesignTools() {
  const product = useConfigurator((s) => s.product);
  const panelId = useConfigurator((s) => s.selection.panelId);
  const design = useConfigurator((s) => s.config.panels[s.selection.panelId]);
  const selectedId = useConfigurator((s) => s.selection.elementId);
  const assets = useConfigurator((s) => s.config.assets);
  const setBackground = useConfigurator((s) => s.setBackground);
  const addText = useConfigurator((s) => s.addText);
  const addImage = useConfigurator((s) => s.addImage);
  const selectElement = useConfigurator((s) => s.selectElement);
  const copyPanelDesignTo = useConfigurator((s) => s.copyPanelDesignTo);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const panel = product.panels.find((p) => p.id === panelId)!;
  const groupLabel = product.panelGroups.find((g) => g.id === panel.group)?.label.toLowerCase() ?? panel.group;
  const selected = design.elements.find((e) => e.id === selectedId) ?? null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      addImage(await fileToAsset(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="design-tools">
      <Field label="Background colour">
        <ColorPicker label="background colour" value={design.background} palette={product.palette} onChange={setBackground} />
      </Field>

      <div className="btn-row">
        <button type="button" className="btn" onClick={() => addText()}>
          + Add text
        </button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? 'Processing…' : '+ Upload logo'}
        </button>
        <input ref={fileRef} type="file" hidden accept={ACCEPTED_IMAGE_TYPES.join(',')} onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      {error && <p className="error small">{error}</p>}

      {design.elements.length > 0 && (
        <Field label="Layers">
          <ul className="layers">
            {[...design.elements].reverse().map((el) => (
              <li key={el.id}>
                <button type="button" className={el.id === selectedId ? 'active' : ''} onClick={() => selectElement(el.id)}>
                  <span className="layer-kind">{el.type === 'text' ? 'T' : '▣'}</span>
                  <span className="layer-name">{el.type === 'text' ? el.text || '(empty)' : assets[el.assetId]?.name ?? 'Image'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Field>
      )}

      {selected ? (
        <ElementInspector el={selected} />
      ) : (
        <p className="muted small">Select an element on the artboard or the 3D model to edit it.</p>
      )}

      <div className="copy-to">
        <span className="field-label">Apply this design to</span>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={() => copyPanelDesignTo('group')}>
            All {groupLabel} panels
          </button>
          <button type="button" className="btn btn-sm" onClick={() => copyPanelDesignTo('all')} title="Artwork is copied to panels of the same shape; others get the background colour">
            Whole canopy
          </button>
        </div>
      </div>
    </div>
  );
}
