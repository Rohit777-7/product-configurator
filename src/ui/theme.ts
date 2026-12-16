import { create } from 'zustand';

export type Theme = 'light' | 'dark';

const KEY = 'tendra-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const META_COLOR: Record<Theme, string> = { light: '#f3f2ee', dark: '#0b0c0f' };

const isTheme = (v: unknown): v is Theme => v === 'light' || v === 'dark';

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return isTheme(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * `?theme=` (an embedding host) beats the user's saved choice, which beats
 * the OS setting. index.html runs the same logic inline before first paint.
 */
function initialTheme(): Theme {
  const q = new URLSearchParams(window.location.search).get('theme');
  if (isTheme(q)) return q;
  return stored() ?? (window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light');
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = META_COLOR[theme];
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void> };
};

interface ThemeState {
  theme: Theme;
  /** Switch theme; with an origin point the new theme is revealed as a growing circle. */
  setTheme: (theme: Theme, origin?: { x: number; y: number }) => void;
  toggle: (origin?: { x: number; y: number }) => void;
}

export const useTheme = create<ThemeState>((set, get) => ({
  theme: initialTheme(),
  setTheme: (theme, origin) => {
    if (theme === get().theme) return;
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
    const commit = () => {
      apply(theme);
      set({ theme });
    };
    const doc = document as ViewTransitionDoc;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!origin || !doc.startViewTransition || reduced) return commit();

    const transition = doc.startViewTransition(commit);
    transition.ready
      .then(() => {
        const { x, y } = origin;
        const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => undefined);
  },
  toggle: (origin) => get().setTheme(get().theme === 'dark' ? 'light' : 'dark', origin),
}));

apply(useTheme.getState().theme);

// Follow the OS setting until the user picks a theme themselves.
window.matchMedia(DARK_QUERY).addEventListener('change', (e) => {
  if (stored()) return;
  const theme: Theme = e.matches ? 'dark' : 'light';
  apply(theme);
  useTheme.setState({ theme });
});
