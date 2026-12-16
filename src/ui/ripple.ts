import gsap from 'gsap';

/** Interactive surfaces that get a press ripple. */
const SELECTOR = [
  '.btn',
  '.choice',
  '.step-tab',
  '.stepper button',
  '.segmented button',
  '.camera-presets button',
  '.add-tile',
  '.addon-card',
].join(', ');

/**
 * One document-level listener that adds a GSAP ink ripple at the pointer
 * position on any interactive surface. The ripple lives in its own clipped
 * layer, so overflowing decorations (badges) on the target aren't cut off.
 */
export function installRipple(): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const target = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR);
    if (!target || target.matches(':disabled')) return;
    // A stepper button sits inside a card: ripple the innermost surface only.
    const rect = target.getBoundingClientRect();
    const size = Math.hypot(rect.width, rect.height) * 2;
    const host = document.createElement('span');
    host.className = 'ripple-host';
    host.setAttribute('aria-hidden', 'true');
    const ink = document.createElement('span');
    ink.className = 'ripple';
    Object.assign(ink.style, {
      width: `${size}px`,
      height: `${size}px`,
      left: `${e.clientX - rect.left - size / 2}px`,
      top: `${e.clientY - rect.top - size / 2}px`,
    });
    host.appendChild(ink);
    target.appendChild(host);
    gsap.fromTo(
      ink,
      { scale: 0, opacity: 0.22 },
      { scale: 1, opacity: 0, duration: 0.75, ease: 'power2.out', onComplete: () => host.remove() },
    );
  };

  document.addEventListener('pointerdown', onDown, { passive: true });
  return () => document.removeEventListener('pointerdown', onDown);
}
