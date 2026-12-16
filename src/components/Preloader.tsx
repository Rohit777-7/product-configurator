import gsap from 'gsap';
import { useLayoutEffect, useRef, useState } from 'react';
import { loadPercent, useLoadProgress } from '../ui/loadProgress';

const MIN_VISIBLE_S = 1.9;
const GIVE_UP_MS = 15000;

const STAGES = ['Fetching tent geometry', 'Weaving fabric shaders', 'Lighting the studio', 'Ready'];

/** Line art of a 3/4-view pop-up canopy (drawn stroke by stroke). */
function TentArt() {
  return (
    <svg className="preloader-art" viewBox="0 0 260 190" fill="none" aria-hidden>
      <defs>
        <linearGradient id="pl-roof-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b8cff" />
          <stop offset="1" stopColor="#1c4fd8" />
        </linearGradient>
        <linearGradient id="pl-roof-b" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f73ff" />
          <stop offset="1" stopColor="#163fb4" />
        </linearGradient>
        <radialGradient id="pl-shadow">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="pl-shadow" cx="132" cy="170" rx="112" ry="16" fill="url(#pl-shadow)" />
      {/* hidden back edges (covered by the printed faces once they fill) */}
      <path className="pl-line pl-faint" pathLength={1} d="M130 18 L100 58 M38 80 L100 58 L222 70 M100 72 L100 136" />
      {/* printed faces, revealed at the end */}
      <path className="pl-fill" d="M130 18 L38 80 L160 96 Z" fill="url(#pl-roof-a)" />
      <path className="pl-fill" d="M130 18 L160 96 L222 70 Z" fill="url(#pl-roof-b)" />
      <path className="pl-fill" d="M38 80 L160 96 L160 110 L38 94 Z" fill="#1a49cc" />
      <path className="pl-fill" d="M160 96 L222 70 L222 84 L160 110 Z" fill="#133a9f" />
      {/* roof */}
      <path className="pl-line" pathLength={1} d="M130 18 L38 80" />
      <path className="pl-line" pathLength={1} d="M130 18 L160 96" />
      <path className="pl-line" pathLength={1} d="M130 18 L222 70" />
      {/* valance */}
      <path className="pl-line" pathLength={1} d="M38 80 L160 96 L222 70 M38 94 L160 110 L222 84 M38 80 L38 94 M160 96 L160 110 M222 70 L222 84" />
      {/* legs + front truss */}
      <path className="pl-line" pathLength={1} d="M38 94 L38 160 M160 110 L160 172 M222 84 L222 146" />
      <path className="pl-line pl-faint" pathLength={1} d="M38 100 L160 136 M38 126 L160 116 M160 116 L222 92 M160 140 L222 112" />
      {/* apex finial */}
      <circle className="pl-dot" cx="130" cy="18" r="3" />
    </svg>
  );
}

/**
 * First-load preloader. A GSAP timeline draws the tent, a counter follows
 * real asset progress, then the curtain lifts and the app UI staggers in.
 */
export function Preloader() {
  const [done, setDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shown = { value: 0 };
    const started = performance.now();
    let exiting = false;
    let unsub = () => {};

    const ctx = gsap.context(() => {
      const render = () => {
        const v = Math.round(shown.value);
        if (count.current) count.current.textContent = String(v).padStart(3, '0');
        if (bar.current) bar.current.style.transform = `scaleX(${shown.value / 100})`;
        if (stage.current) stage.current.textContent = STAGES[v >= 100 ? 3 : v >= 70 ? 2 : v >= 35 ? 1 : 0];
      };

      const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
      intro
        .from('.preloader-glow', { opacity: 0, scale: 0.6, duration: 1.4 }, 0)
        .from('.preloader-meta > *, .preloader-track', { y: 14, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.15)
        .fromTo('.pl-line', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.1, stagger: 0.12, ease: 'power2.inOut' }, 0.1)
        .from('.pl-dot', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(3)' }, 0.25)
        .from('.pl-shadow', { opacity: 0, scaleX: 0.4, transformOrigin: '50% 50%', duration: 1.2 }, 0.4);
      if (reduced) intro.progress(1);

      const exit = () => {
        if (exiting) return;
        exiting = true;
        unsub();
        const app = document.querySelectorAll('.app > .topbar, .app > .stage, .app > .panel, .app > .checkout-bar');
        const tl = gsap.timeline({
          onComplete: () => {
            gsap.set(app, { clearProps: 'transform,opacity' });
            setDone(true);
          },
        });
        if (reduced) {
          tl.to(el, { opacity: 0, duration: 0.25 }).add(() => useLoadProgress.getState().markRevealed(), 0);
          return;
        }
        tl.to('.pl-fill', { opacity: 1, duration: 0.55, stagger: 0.06, ease: 'power2.out' })
          .to('.pl-line', { stroke: 'rgba(255,255,255,0.9)', duration: 0.4 }, '<')
          .to('.preloader-inner', { y: -24, opacity: 0, duration: 0.5, ease: 'power2.in' }, '+=0.15')
          .add(() => useLoadProgress.getState().markRevealed())
          .to(el, { yPercent: -100, duration: 0.95, ease: 'expo.inOut' }, '<0.1')
          .fromTo(app, { y: 28, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.08, ease: 'power3.out' }, '<0.35');
      };

      // Ease the counter towards the latest real progress; exit at 100.
      const follow = () => {
        const target = loadPercent(useLoadProgress.getState());
        gsap.to(shown, {
          value: target,
          duration: target >= 100 ? 0.5 : 0.9,
          ease: 'power2.out',
          overwrite: true,
          onUpdate: render,
          onComplete: () => {
            if (target < 100) return;
            const wait = Math.max(0, MIN_VISIBLE_S - (performance.now() - started) / 1000, intro.duration() - intro.time());
            gsap.delayedCall(reduced ? 0 : wait, exit);
          },
        });
      };
      render();
      follow();
      unsub = useLoadProgress.subscribe(follow);
      gsap.delayedCall(GIVE_UP_MS / 1000, () => {
        useLoadProgress.getState().markReady();
      });
    }, el);

    return () => {
      unsub();
      ctx.revert();
    };
  }, []);

  if (done) return null;
  return (
    <div className="preloader" ref={root} role="status" aria-live="polite" aria-label="Loading the configurator">
      <div className="preloader-glow" />
      <div className="preloader-inner">
        <TentArt />
        <div className="preloader-meta">
          <span className="preloader-eyebrow">Logo Canopy Tent · Studio</span>
          <span className="preloader-count">
            <span ref={count}>000</span>
            <small>%</small>
          </span>
          <span className="preloader-stage" ref={stage}>
            {STAGES[0]}
          </span>
        </div>
        <div className="preloader-track">
          <span ref={bar} />
        </div>
      </div>
    </div>
  );
}
