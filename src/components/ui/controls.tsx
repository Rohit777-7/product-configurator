import gsap from 'gsap';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function ColorPicker({
  value,
  palette,
  onChange,
  allowNone,
  label,
}: {
  value: string;
  palette: string[];
  onChange: (c: string) => void;
  allowNone?: boolean;
  label: string;
}) {
  return (
    <div className="color-picker" role="group" aria-label={label}>
      {allowNone && (
        <button
          type="button"
          className={`swatch swatch-none${value === '' ? ' active' : ''}`}
          onClick={() => onChange('')}
          title="None"
          aria-label="None"
        />
      )}
      {palette.map((c) => (
        <button
          key={c}
          type="button"
          className={`swatch${value.toLowerCase() === c.toLowerCase() ? ' active' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          title={c}
          aria-label={c}
        />
      ))}
      <label className="swatch swatch-custom" title="Custom colour">
        <input type="color" value={value || '#000000'} onChange={(e) => onChange(e.target.value)} aria-label={`Custom ${label}`} />
      </label>
    </div>
  );
}

export function Stepper({
  value,
  min = 0,
  max = 999,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const prev = useRef(value);
  // The number rolls in from the direction it moved.
  useLayoutEffect(() => {
    const el = input.current;
    const from = prev.current;
    prev.current = value;
    if (!el || from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = gsap.fromTo(el, { y: value > from ? 10 : -10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' });
    return () => {
      t.kill();
    };
  }, [value]);
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Decrease">
        −
      </button>
      <input
        ref={input}
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
        aria-label={label}
      />
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Increase">
        +
      </button>
    </div>
  );
}

export function Field({ label, children, inline }: { label: string; children: ReactNode; inline?: boolean }) {
  return (
    <div className={`field${inline ? ' field-inline' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
    </div>
  );
}

export function Section({
  step,
  title,
  children,
  aside,
}: {
  step?: number;
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="section">
      <header className="section-head">
        <h2>
          {step !== undefined && <span className="step">{step}</span>}
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
