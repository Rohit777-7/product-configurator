import gsap from 'gsap';
import { useLayoutEffect, useRef } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Staggers the direct children of a container in whenever `trigger` changes. */
export function useStaggerIn<T extends HTMLElement>(trigger: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from(el.children, { y: 14, opacity: 0, duration: 0.5, stagger: 0.045, ease: 'power3.out', clearProps: 'transform,opacity' });
    }, el);
    return () => ctx.revert();
  }, [trigger]);
  return ref;
}
