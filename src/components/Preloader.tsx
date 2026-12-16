import gsap from 'gsap';
import { Check, Tent } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { loadPercent, useLoadProgress } from '../ui/loadProgress';

const MIN_VISIBLE_S = 2.2;
const GIVE_UP_MS = 15000;

/** Checklist shown while loading; each item completes at its threshold. */
const STEPS: Array<{ label: string; doneAt: number }> = [
  { label: 'Tent geometry', doneAt: 35 },
  { label: 'Fabric shaders', doneAt: 70 },
  { label: 'Studio lighting', doneAt: 100 },
];

/** Printed area of the tent art: from the valance hem (0 %) up to the apex (100 %). */
const PRINT_BOTTOM = 112;
const PRINT_TOP = 12;

/**
 * First-load preloader.
 *  1. The tent is drawn line by line.
 *  2. Its canopy is "dye-printed" from the hem upward, in step with real
 *     loading progress (viewer chunk → GLB/textures → first frame).
 *  3. At 100 % the content lifts away, the two curtain halves part and the
 *     app UI staggers in while the 3D camera glides into place.
 */
export function Preloader() {
  const [done, setDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const printClip = useRef<SVGRectElement>(null);
  const printHead = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shown = { value: 0 };
    const started = performance.now();
    const steps = Array.from(el.querySelectorAll<HTMLElement>('.pl-step'));
    let exiting = false;
    let unsub = () => {};

    const ctx = gsap.context(() => {
      const render = () => {
        const v = shown.value;
        if (count.current) count.current.textContent = String(Math.round(v)).padStart(3, '0');
        if (bar.current) bar.current.style.transform = `scaleX(${v / 100})`;
        const y = PRINT_BOTTOM - (PRINT_BOTTOM - PRINT_TOP) * (v / 100);
        printClip.current?.setAttribute('y', String(y));
        printHead.current?.setAttribute('transform', `translate(0 ${y})`);
        let activeSet = false;
        for (const [i, li] of steps.entries()) {
          const state = v >= STEPS[i].doneAt ? 'done' : activeSet ? 'pending' : 'active';
          if (state === 'active') activeSet = true;
          if (li.dataset.state !== state) li.dataset.state = state;
        }
      };

      const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
      intro
        .from('.pl-glow', { opacity: 0, scale: 0.7, duration: 1.6 }, 0)
        .from('.pl-reveal > *', { yPercent: 110, duration: 0.9, stagger: 0.08, ease: 'power4.out' }, 0.1)
        .from('.pl-floor ellipse', { opacity: 0, scale: 0.5, transformOrigin: '50% 50%', duration: 1.2, stagger: 0.1 }, 0.2)
        .fromTo('.pl-line', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.1, stagger: 0.09, ease: 'power2.inOut' }, 0.25)
        .from('.pl-apex', { scale: 0, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(3)' }, 0.4)
        .from('.pl-count, .pl-step, .pl-track', { y: 18, opacity: 0, duration: 0.8, stagger: 0.06 }, 0.3);
      if (reduced) intro.progress(1);

      const exit = () => {
        if (exiting) return;
        exiting = true;
        unsub();
        const app = document.querySelectorAll('.app > .topbar, .app > .stage, .app > .panel, .app > .checkout-bar');
        const reveal = () => {
          el.style.pointerEvents = 'none';
          useLoadProgress.getState().markRevealed();
        };
        const tl = gsap.timeline({
          onComplete: () => {
            gsap.set(app, { clearProps: 'transform,opacity' });
            setDone(true);
          },
        });
        if (reduced) {
          tl.add(reveal).to(el, { opacity: 0, duration: 0.25 });
          return;
        }
        tl.to('.pl-head-line', { opacity: 0, duration: 0.3 })
          .to('.pl-printed', { filter: 'brightness(1.35)', duration: 0.25, yoyo: true, repeat: 1 }, '<')
          .to('.pl-line', { stroke: 'rgba(255,255,255,0.95)', duration: 0.4 }, '<')
          .to('.pl-content > *', { y: -28, opacity: 0, duration: 0.55, stagger: 0.05, ease: 'power2.in' }, '+=0.25')
          .to('.pl-glow', { opacity: 0, scale: 1.2, duration: 0.6, ease: 'power2.in' }, '<')
          .add(reveal)
          .to('.pl-curtain-top', { yPercent: -100, duration: 1.05, ease: 'expo.inOut' }, '-=0.1')
          .to('.pl-curtain-bottom', { yPercent: 100, duration: 1.05, ease: 'expo.inOut' }, '<')
          .fromTo(app, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.08, ease: 'power3.out' }, '<0.4');
      };

      // Ease the counter towards the latest real progress; exit at 100.
      const follow = () => {
        const target = loadPercent(useLoadProgress.getState());
        gsap.to(shown, {
          value: target,
          duration: target >= 100 ? 0.6 : 1,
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
      gsap.delayedCall(GIVE_UP_MS / 1000, () => useLoadProgress.getState().markReady());
    }, el);

    return () => {
      unsub();
      ctx.revert();
    };
  }, []);

  if (done) return null;
  return (
    <div className="preloader" ref={root} role="status" aria-live="polite" aria-label="Loading the configurator">
      <div className="pl-curtain pl-curtain-top" />
      <div className="pl-curtain pl-curtain-bottom" />
      <div className="pl-glow" />

      <div className="pl-content">
        <header className="pl-head">
          <span className="pl-reveal">
            <span className="pl-brand">
              <span className="pl-mark">
                <Tent size={16} strokeWidth={2.2} />
              </span>
              Logo Canopy Tent
            </span>
          </span>
          <span className="pl-reveal">
            <span className="pl-tag">Custom print studio</span>
          </span>
        </header>

        <div className="pl-stage">
          <svg className="pl-art" viewBox="0 0 260 190" fill="none" aria-hidden>
            <defs>
              <linearGradient id="pl-roof-a" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#6d97ff" />
                <stop offset="1" stopColor="#1f52e0" />
              </linearGradient>
              <linearGradient id="pl-roof-b" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#4b7cff" />
                <stop offset="1" stopColor="#173fb0" />
              </linearGradient>
              <linearGradient id="pl-head" x1="0" x2="1">
                <stop offset="0" stopColor="#9db8ff" stopOpacity="0" />
                <stop offset="0.5" stopColor="#ffffff" />
                <stop offset="1" stopColor="#9db8ff" stopOpacity="0" />
              </linearGradient>
              <clipPath id="pl-print">
                <rect ref={printClip} x="0" y={PRINT_BOTTOM} width="260" height="200" />
              </clipPath>
            </defs>

            <g className="pl-floor">
              <ellipse cx="132" cy="168" rx="122" ry="18" />
              <ellipse cx="132" cy="168" rx="86" ry="12.5" />
              <ellipse cx="132" cy="168" rx="50" ry="7" />
            </g>

            {/* hidden back edges, later covered by the printed faces */}
            <path className="pl-line pl-faint" pathLength={1} d="M130 18 L100 58 M38 80 L100 58 L222 70 M100 72 L100 136" />

            <g className="pl-printed" clipPath="url(#pl-print)">
              <path d="M130 18 L38 80 L160 96 Z" fill="url(#pl-roof-a)" />
              <path d="M130 18 L160 96 L222 70 Z" fill="url(#pl-roof-b)" />
              <path d="M38 80 L160 96 L160 110 L38 94 Z" fill="#1d4fd6" />
              <path d="M160 96 L222 70 L222 84 L160 110 Z" fill="#153da6" />
              <path d="M72 76 L118 82 M178 77 L205 66" stroke="rgba(255,255,255,0.75)" strokeWidth="3" strokeLinecap="round" />
            </g>

            <path className="pl-line" pathLength={1} d="M130 18 L38 80" />
            <path className="pl-line" pathLength={1} d="M130 18 L160 96" />
            <path className="pl-line" pathLength={1} d="M130 18 L222 70" />
            <path className="pl-line" pathLength={1} d="M38 80 L160 96 L222 70 M38 94 L160 110 L222 84 M38 80 L38 94 M160 96 L160 110 M222 70 L222 84" />
            <path className="pl-line" pathLength={1} d="M38 94 L38 160 M160 110 L160 172 M222 84 L222 146" />
            <path className="pl-line pl-faint" pathLength={1} d="M38 100 L160 136 M38 126 L160 116 M160 116 L222 92 M160 140 L222 112" />
            <circle className="pl-apex" cx="130" cy="18" r="2.6" />

            {/* print head: a light bar that rides the edge of the printed area */}
            <g ref={printHead} className="pl-head-line" transform={`translate(0 ${PRINT_BOTTOM})`}>
              <rect x="24" y="-0.75" width="212" height="1.5" rx="0.75" fill="url(#pl-head)" />
              <rect x="24" y="-5" width="212" height="10" fill="url(#pl-head)" opacity="0.12" />
            </g>
          </svg>
          <p className="pl-caption pl-reveal">
            <span>Printing your canopy</span>
          </p>
        </div>

        <footer className="pl-foot">
          <div className="pl-count" aria-hidden>
            <span ref={count}>000</span>
            <sup>%</sup>
          </div>
          <ol className="pl-steps">
            {STEPS.map((s) => (
              <li key={s.label} className="pl-step" data-state="pending">
                <i className="pl-dot">
                  <Check size={10} strokeWidth={3.5} />
                </i>
                {s.label}
              </li>
            ))}
          </ol>
          <div className="pl-track">
            <span ref={bar} />
          </div>
        </footer>
      </div>
    </div>
  );
}
