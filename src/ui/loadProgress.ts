import { create } from 'zustand';

/**
 * First-load progress, shared between the lazily loaded 3D viewer (which
 * knows about the GLB / texture downloads) and the preloader in the main
 * bundle (which must not import three or drei).
 */
interface LoadProgress {
  /** The 3D viewer chunk has been fetched and mounted. */
  viewerMounted: boolean;
  /** three.js loading manager progress, 0–100. */
  assets: number;
  /** First model is on screen. */
  ready: boolean;
  /** The preloader has started revealing the app (camera intro may play). */
  revealed: boolean;
  setAssets: (p: number) => void;
  markViewerMounted: () => void;
  markReady: () => void;
  markRevealed: () => void;
}

export const useLoadProgress = create<LoadProgress>((set) => ({
  viewerMounted: false,
  assets: 0,
  ready: false,
  revealed: false,
  setAssets: (p) => set((s) => (p > s.assets ? { assets: p } : s)),
  markViewerMounted: () => set({ viewerMounted: true }),
  markReady: () => set({ ready: true, assets: 100 }),
  markRevealed: () => set({ revealed: true }),
}));

/** Overall 0–100 estimate shown by the preloader counter. */
export function loadPercent(s: Pick<LoadProgress, 'viewerMounted' | 'assets' | 'ready'>): number {
  if (s.ready) return 100;
  return Math.min(96, 14 + (s.viewerMounted ? 18 : 0) + s.assets * 0.64);
}
