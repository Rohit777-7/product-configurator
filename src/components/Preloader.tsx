import gsap from 'gsap';
import { ArrowRight, Maximize2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BRAND, MARK } from '../brand';
import { isEmbedded } from '../services/embedBridge';
import { canFullscreen, enterFullscreen } from '../ui/fullscreen';
import { loadPercent, useLoadProgress } from '../ui/loadProgress';

const MIN_VISIBLE_S = 2.6;
const GIVE_UP_MS = 15000;
const STRIPES = 5;
/** Odometer column: 0–9 plus a trailing 0, so 9 → 0 can keep rolling upward. */
const COLUMN = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const CELL = 100 / COLUMN.length;

const PHASES: Array<{ label: string; doneAt: number }> = [
  { label: 'Geometry', doneAt: 35 },
  { label: 'Fabric', doneAt: 70 },
  { label: 'Light', doneAt: 100 },
];

/** Rolls one odometer column to `digit`, always moving upward like a real counter. */
function rollColumn(col: HTMLElement, from: number, to: number) {
  if (from === to) return;
  gsap.killTweensOf(col);
  if (to > from) {
    gsap.to(col, { yPercent: -CELL * to, duration: 0.55, ease: 'power3.out' });
    return;
  }
  gsap
    .timeline()
    .to(col, { yPercent: -CELL * 10, duration: 0.3, ease: 'power2.in' })
    .set(col, { yPercent: 0 })
    .to(col, { yPercent: -CELL * to, duration: to ? 0.4 : 0, ease: 'power3.out' });
}

/**
 * First-load preloader, in the spirit of award-site intros:
 *  • the wordmark rises letter by letter, the logo tile fills with real
 *    loading progress, an odometer counts it, phases tick off;
 *  • a soft light follows the cursor over a slow outlined marquee;
 *  • when loaded, an "Enter studio" call to action appears: its click is the
 *    user gesture browsers require to open full screen (skipped where full
 *    screen is unavailable, e.g. iPhone Safari or an iframe);
 *  • on entering the type exits upward, the logo flies into its place in
 *    the top bar and five shutters lift to reveal the studio.
 */
export function Preloader() {
  const [done, setDone] = useState(false);
  /** Loaded and waiting for the visitor to enter. */
  const [gate, setGate] = useState(false);
  const exitRef = useRef<() => void>(() => {});
  const root = useRef<HTMLDivElement>(null);
  const logo = useRef<SVGSVGElement>(null);
  const fill = useRef<SVGRectElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const light = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shown = { value: 0 };
    const started = performance.now();
    const columns = Array.from(el.querySelectorAll<HTMLElement>('.pl-col'));
    const digits = [0, 0, 0];
    const phases = Array.from(el.querySelectorAll<HTMLElement>('.pl-phase'));
    let exiting = false;
    let unsub = () => {};
    let unbindPointer = () => {};

    const ctx = gsap.context(() => {
      const render = () => {
        const v = shown.value;
        const n = Math.min(100, Math.floor(v));
        const next = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
        next.forEach((d, i) => {
          rollColumn(columns[i], digits[i], d);
          digits[i] = d;
        });
        if (bar.current) bar.current.style.transform = `scaleX(${v / 100})`;
        fill.current?.setAttribute('y', String(40 - 40 * (v / 100)));
        let active = false;
        for (const [i, li] of phases.entries()) {
          const state = v >= PHASES[i].doneAt ? 'done' : active ? 'pending' : 'active';
          if (state === 'active') active = true;
          if (li.dataset.state !== state) li.dataset.state = state;
        }
      };

      // Ambient: slow marquee + cursor light.
      gsap.to('.pl-marquee-track', { xPercent: -50, duration: 38, ease: 'none', repeat: -1 });
      if (light.current && !reduced) {
        const toX = gsap.quickTo(light.current, 'x', { duration: 0.9, ease: 'power3.out' });
        const toY = gsap.quickTo(light.current, 'y', { duration: 0.9, ease: 'power3.out' });
        const onMove = (e: PointerEvent) => {
          toX(e.clientX - window.innerWidth / 2);
          toY(e.clientY - window.innerHeight / 2);
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        unbindPointer = () => window.removeEventListener('pointermove', onMove);
      }

      const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
      intro
        .from('.pl-light', { opacity: 0, scale: 0.6, duration: 2 }, 0)
        .from('.pl-marquee', { opacity: 0, duration: 2 }, 0.3)
        .from('.pl-logo', { scale: 0.4, rotate: -12, opacity: 0, duration: 1.4 }, 0.1)
        .from('.pl-char', { yPercent: 115, rotate: 8, duration: 1.3, stagger: 0.055 }, 0.25)
        .from('.pl-mask > *', { yPercent: 110, duration: 1.1, stagger: 0.05 }, 0.45)
        .from('.pl-progress', { scaleX: 0, transformOrigin: 'left', duration: 1.4, ease: 'expo.inOut' }, 0.3);
      if (reduced) intro.progress(1);

      const exit = () => {
        if (exiting) return;
        exiting = true;
        unsub();
        unbindPointer();
        const app = document.querySelectorAll('.app > .topbar, .app > .stage, .app > .panel, .app > .checkout-bar');
        const target = document.querySelector<HTMLElement>('.topbar .brand-mark');
        const reveal = () => {
          el.style.pointerEvents = 'none';
          useLoadProgress.getState().markRevealed();
        };
        const tl = gsap.timeline({
          onComplete: () => {
            gsap.set([...app, target].filter(Boolean), { clearProps: 'transform,opacity' });
            setDone(true);
          },
        });
        if (reduced) {
          tl.add(reveal).to(el, { opacity: 0, duration: 0.25 });
          return;
        }

        tl.to('.pl-logo-glyph', { scale: 1.12, transformOrigin: '50% 50%', duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.out' })
          .to('.pl-char', { yPercent: -115, duration: 0.7, stagger: 0.035, ease: 'power3.in' }, '+=0.1')
          .to('.pl-mask > *, .pl-odometer', { yPercent: -110, duration: 0.6, stagger: 0.02, ease: 'power3.in' }, '<')
          .to('.pl-progress, .pl-marquee, .pl-light', { opacity: 0, duration: 0.5 }, '<');

        // The logo flies into the top bar (FLIP) while the shutters lift.
        const flight = gsap.timeline();
        if (target && logo.current) {
          const a = logo.current.getBoundingClientRect();
          const b = target.getBoundingClientRect();
          gsap.set(target, { opacity: 0 });
          flight
            .to(logo.current, {
              x: b.left + b.width / 2 - (a.left + a.width / 2),
              y: b.top + b.height / 2 - (a.top + a.height / 2),
              scale: b.width / a.width,
              duration: 1.15,
              ease: 'expo.inOut',
            })
            .set(target, { opacity: 1 })
            .set(logo.current, { opacity: 0 });
        }
        tl.add(reveal, '-=0.25')
          .add(flight, '<')
          .to('.pl-stripe', { yPercent: -100, duration: 1.05, stagger: 0.07, ease: 'expo.inOut' }, '<0.05')
          .fromTo(app, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.08, ease: 'expo.out' }, '<0.45');
      };

      exitRef.current = exit;
      const ready = () => {
        // Full screen needs a click, so offer one; otherwise just go in.
        if (canFullscreen() && !isEmbedded()) setGate(true);
        else exit();
      };

      // Ease the counter towards the latest real progress; exit at 100.
      const follow = () => {
        const target = loadPercent(useLoadProgress.getState());
        gsap.to(shown, {
          value: target,
          duration: target >= 100 ? 0.8 : 1.1,
          ease: 'power2.out',
          overwrite: true,
          onUpdate: render,
          onComplete: () => {
            if (target < 100) return;
            const wait = Math.max(0.15, MIN_VISIBLE_S - (performance.now() - started) / 1000, intro.duration() - intro.time());
            gsap.delayedCall(reduced ? 0 : wait, ready);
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
      unbindPointer();
      ctx.revert();
    };
  }, []);

  // The call to action rises in; Enter / Space work too.
  useLayoutEffect(() => {
    if (!gate || !root.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.pl-enter > *', { y: 24, opacity: 0, duration: 0.9, stagger: 0.08, ease: 'expo.out' });
      gsap.to('.pl-odometer', { opacity: 0.35, duration: 0.6 });
    }, root.current);
    root.current.querySelector<HTMLButtonElement>('.pl-enter-btn')?.focus({ preventScroll: true });
    return () => ctx.revert();
  }, [gate]);

  const [entering, setEntering] = useState(false);
  const enter = (fullscreen: boolean) => {
    if (entering) return;
    setEntering(true);
    // requestFullscreen must run inside this gesture; reveal once the screen has resized.
    const go = () => exitRef.current();
    if (fullscreen) void enterFullscreen().then(go);
    else go();
  };
  useEffect(() => {
    if (!gate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enter(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (done) return null;
  return (
    <div className="preloader" ref={root} role="status" aria-live="polite" aria-label={`Loading ${BRAND.name}`}>
      <div className="pl-stripes" aria-hidden>
        {Array.from({ length: STRIPES }, (_, i) => (
          <span key={i} className="pl-stripe" />
        ))}
      </div>
      <div className="pl-light" ref={light} aria-hidden />
      <div className="pl-marquee" aria-hidden>
        <div className="pl-marquee-track">
          <span>Design it · Print it · Show up · </span>
          <span>Design it · Print it · Show up · </span>
        </div>
      </div>

      <div className="pl-ui">
        <div className="pl-top">
          <span className="pl-mask">
            <span className="pl-meta">{BRAND.descriptor}</span>
          </span>
          <ol className="pl-phases">
            {PHASES.map((p, i) => (
              <li key={p.label} className="pl-phase" data-state="pending">
                <span className="pl-mask">
                  <span>
                    <i>({String(i + 1).padStart(2, '0')})</i> {p.label}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="pl-center">
          <svg className="pl-logo" ref={logo} viewBox="0 0 40 40" aria-hidden>
            <defs>
              <linearGradient id="pl-tile" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor={MARK.gradient[0]} />
                <stop offset="1" stopColor={MARK.gradient[1]} />
              </linearGradient>
              <clipPath id="pl-fill">
                <rect ref={fill} x="0" y="40" width="40" height="40" />
              </clipPath>
            </defs>
            <rect x="0.5" y="0.5" width="39" height="39" rx={MARK.tileRadius} fill="rgba(242,239,233,0.04)" stroke="rgba(242,239,233,0.2)" />
            <rect width="40" height="40" rx={MARK.tileRadius} fill="url(#pl-tile)" clipPath="url(#pl-fill)" />
            <g className="pl-logo-glyph" fill="#fff">
              <path d={MARK.roof} />
              <path d={MARK.band} />
              <path d={MARK.pole} />
            </g>
          </svg>
          <h2 className="pl-word" aria-label={BRAND.name}>
            {[...BRAND.name].map((c, i) => (
              <span key={i} className="pl-char-mask" aria-hidden>
                <span className="pl-char">{c}</span>
              </span>
            ))}
          </h2>
          {gate && (
            <div className={`pl-enter${entering ? ' is-leaving' : ''}`}>
              <button type="button" className="pl-enter-btn" onClick={() => enter(true)} disabled={entering}>
                <Maximize2 size={16} aria-hidden />
                <span>Enter studio</span>
                <ArrowRight size={17} aria-hidden />
              </button>
              <button type="button" className="pl-enter-alt" onClick={() => enter(false)} disabled={entering}>
                or continue in window
              </button>
            </div>
          )}
        </div>

        <div className="pl-bottom">
          <p className="pl-copy">
            {BRAND.promise.map((line) => (
              <span key={line} className="pl-mask">
                <span>{line}</span>
              </span>
            ))}
          </p>
          <div className="pl-odometer-mask">
            <div className="pl-odometer" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="pl-digit">
                  <span className="pl-col">
                    {COLUMN.map((d, j) => (
                      <span key={j}>{d}</span>
                    ))}
                  </span>
                </span>
              ))}
              <span className="pl-pct">%</span>
            </div>
          </div>
        </div>

        <div className="pl-progress">
          <span ref={bar} />
        </div>
      </div>
    </div>
  );
}
