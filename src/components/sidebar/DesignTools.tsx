import {
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowUp,
  Copy,
  FlipHorizontal2,
  ImagePlus,
  Image as ImageIcon,
  Trash2,
  Type,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { ACCEPTED_IMAGE_TYPES, fileToAsset } from '../../core/assets';
import { activePanels } from '../../core/configuration';
import { useConfigurator } from '../../core/store';
import type { DesignElement, ImageElement, TextElement } from '../../core/types';
import { useUi } from '../../ui/uiStore';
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
      <button type="button" className={`btn btn-sm btn-outline${el.flipX ? ' is-on' : ''}`} onClick={() => update(el.id, { flipX: !el.flipX })} aria-pressed={el.flipX}>
        <FlipHorizontal2 size={14} /> Mirror
      </button>
      <div className="spacer-sm" />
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
      <div className="tool-row" role="toolbar" aria-label="Arrange">
        <button type="button" className="tool" onClick={() => update(el.id, { x: 0.5 })} title="Centre horizontally" aria-label="Centre horizontally">
          <AlignHorizontalJustifyCenter size={16} />
        </button>
        <button type="button" className="tool" onClick={() => update(el.id, { y: 0.5 })} title="Centre vertically" aria-label="Centre vertically">
          <AlignVerticalJustifyCenter size={16} />
        </button>
        <button type="button" className="tool" onClick={() => move(el.id, 1)} title="Bring forward" aria-label="Bring forward">
          <ArrowUp size={16} />
        </button>
        <button type="button" className="tool" onClick={() => move(el.id, -1)} title="Send backward" aria-label="Send backward">
          <ArrowDown size={16} />
        </button>
        <button type="button" className="tool" onClick={() => duplicate(el.id)} title="Duplicate" aria-label="Duplicate">
          <Copy size={16} />
        </button>
        <button type="button" className="tool danger" onClick={() => remove(el.id)} title="Delete" aria-label="Delete">
          <Trash2 size={16} />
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
  const addons = useConfigurator((s) => s.config.addons);
  const setBackground = useConfigurator((s) => s.setBackground);
  const addText = useConfigurator((s) => s.addText);
  const addImage = useConfigurator((s) => s.addImage);
  const selectElement = useConfigurator((s) => s.selectElement);
  const copyPanelDesignTo = useConfigurator((s) => s.copyPanelDesignTo);
  const colorScope = useUi((s) => s.colorScope);
  const setColorScope = useUi((s) => s.setColorScope);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const panel = product.panels.find((p) => p.id === panelId)!;
  // The hint counts printed panels; wider scopes also recolour walls that
  // are not added yet, so they match once added.
  const printed = activePanels(product, addons);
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
      <div className="field">
        <div className="field-head">
          <span className="field-label">Background colour</span>
          <div className="scope-switch" role="radiogroup" aria-label="Apply colour to">
            {(
              [
                ['panel', 'This panel'],
                ['group', `All ${groupLabel}`],
                ['all', 'Whole tent'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={colorScope === id}
                className={colorScope === id ? 'active' : ''}
                onClick={() => setColorScope(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <ColorPicker
          label="background colour"
          value={design.background}
          palette={product.palette}
          onChange={(c) => setBackground(c, colorScope)}
        />
        {colorScope !== 'panel' && (
          <p className="scope-hint">
            {colorScope === 'all'
              ? `Applies to all ${printed.length} panels`
              : `Applies to all ${printed.filter((p) => p.group === panel.group).length} ${groupLabel} panels`}
          </p>
        )}
      </div>

      <div className="add-tiles">
        <button type="button" className="add-tile" onClick={() => addText()}>
          <Type size={20} />
          <span>Add text</span>
        </button>
        <button type="button" className="add-tile" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? <span className="spinner" /> : <ImagePlus size={20} />}
          <span>{busy ? 'Processing…' : 'Upload logo'}</span>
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
                  <span className="layer-kind">{el.type === 'text' ? <Type size={13} /> : <ImageIcon size={13} />}</span>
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
        <p className="hint-card">Tap an element on the artboard — or directly on the 3D tent — to edit it.</p>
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
