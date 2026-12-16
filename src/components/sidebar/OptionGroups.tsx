import { useConfigurator } from '../../core/store';
import type { OptionGroup } from '../../core/types';
import { Field } from '../ui/controls';

/** Renders any product option group based on its `display` hint. */
export function OptionGroupControl({ group }: { group: OptionGroup }) {
  const value = useConfigurator((s) => s.config.options[group.id]);
  const setOption = useConfigurator((s) => s.setOption);

  if (group.display === 'swatches') {
    const current = group.values.find((v) => v.id === value);
    return (
      <Field label={`${group.label}: ${current?.label ?? ''}`}>
        <div className="color-picker">
          {group.values.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`swatch swatch-lg${v.id === value ? ' active' : ''}`}
              style={{ background: v.swatch }}
              onClick={() => setOption(group.id, v.id)}
              aria-pressed={v.id === value}
              title={v.label}
              aria-label={v.label}
            />
          ))}
        </div>
      </Field>
    );
  }

  return (
    <Field label={group.label}>
      <div className={group.display === 'cards' ? 'choice-cards' : 'choice-pills'} role="radiogroup" aria-label={group.label}>
        {group.values.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={v.id === value}
            className={`choice${v.id === value ? ' active' : ''}`}
            onClick={() => setOption(group.id, v.id)}
          >
            <span className="choice-label">{v.label}</span>
            {v.description && <span className="choice-desc">{v.description}</span>}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function OptionGroups({ ids }: { ids: string[] }) {
  const product = useConfigurator((s) => s.product);
  return (
    <>
      {product.optionGroups
        .filter((g) => ids.includes(g.id))
        .map((g) => (
          <OptionGroupControl key={g.id} group={g} />
        ))}
    </>
  );
}
