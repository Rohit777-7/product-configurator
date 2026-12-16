import gsap from 'gsap';
import { useLayoutEffect, useRef } from 'react';
import { formatMoney } from '../../core/format';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A money amount that counts to its new value instead of jumping. */
export function AnimatedMoney({ value, currency }: { value: number; currency: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);

  // The effect owns the text (React renders an empty span) so tweens and
  // reconciliation never fight over the same text node.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    const state = { v: from ?? value };
    const paint = () => {
      shown.current = state.v;
      el.textContent = formatMoney(Math.round(state.v), currency);
    };
    if (from === null || from === value || reduced()) {
      state.v = value;
      paint();
      return;
    }
    const tween = gsap.to(state, { v: value, duration: 0.7, ease: 'power3.out', onUpdate: paint, onComplete: () => {
      // Land on the exact (possibly fractional) amount.
      shown.current = value;
      el.textContent = formatMoney(value, currency);
    } });
    gsap.fromTo(el, { y: from < value ? 6 : -6 }, { y: 0, duration: 0.45, ease: 'power2.out' });
    return () => {
      tween.kill();
    };
  }, [value, currency]);

  return <span ref={ref} style={{ display: 'inline-block' }} />;
}
