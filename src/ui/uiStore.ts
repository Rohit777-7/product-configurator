import { useCallback, useSyncExternalStore } from 'react';
import { create } from 'zustand';

/**
 * Presentation state only (layout, active step, camera presets). Kept apart
 * from the configuration store so nothing here ever reaches pricing, the cart
 * or the saved configuration.
 */
export type ViewMode = 'split' | '3d' | '2d';
export type StepId = 'build' | 'design' | 'extras' | 'review';
export type CameraPreset = 'hero' | 'front' | 'side' | 'back' | 'top';

export const STEPS: Array<{ id: StepId; label: string; short: string }> = [
  { id: 'build', label: 'Size, fabric & frame', short: 'Build' },
  { id: 'design', label: 'Design', short: 'Design' },
  { id: 'extras', label: 'Extras', short: 'Extras' },
  { id: 'review', label: 'Review', short: 'Review' },
];

interface UiState {
  step: StepId;
  viewMode: ViewMode;
  sheetCollapsed: boolean;
  camera: { preset: CameraPreset; nonce: number };
  /** Background colour applies to this panel, its group, or the whole product. */
  colorScope: 'panel' | 'group' | 'all';
  setColorScope: (scope: 'panel' | 'group' | 'all') => void;
  setStep: (step: StepId) => void;
  setViewMode: (mode: ViewMode) => void;
  setSheetCollapsed: (collapsed: boolean) => void;
  requestCamera: (preset: CameraPreset) => void;
}

export const useUi = create<UiState>()((set) => ({
  step: 'build',
  viewMode: 'split',
  sheetCollapsed: false,
  camera: { preset: 'hero', nonce: 0 },
  colorScope: 'panel',
  setColorScope: (colorScope) => set({ colorScope }),
  setStep: (step) => set({ step, sheetCollapsed: false }),
  setViewMode: (viewMode) => set({ viewMode }),
  setSheetCollapsed: (sheetCollapsed) => set({ sheetCollapsed }),
  requestCamera: (preset) => set((s) => ({ camera: { preset, nonce: s.camera.nonce + 1 } })),
}));

const subscribers = new Map<string, (cb: () => void) => () => void>();
function subscribeMedia(query: string) {
  let fn = subscribers.get(query);
  if (!fn) {
    fn = (cb: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    };
    subscribers.set(query, fn);
  }
  return fn;
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(subscribeMedia(query), () => window.matchMedia(query).matches);
}

/** Side-by-side layout: desktops, tablets in landscape and phones in landscape. */
export const WIDE_QUERY = '(min-width: 1024px), (orientation: landscape) and (min-width: 640px)';
/** Enough room to show the 3D stage and 2D editor at the same time. */
export const SPLIT_QUERY = '(min-width: 1024px) and (min-height: 680px)';

/** The view actually shown: "split" falls back to 3D where there is no room for it. */
export function useEffectiveViewMode(): ViewMode {
  const viewMode = useUi((s) => s.viewMode);
  const canSplit = useMediaQuery(SPLIT_QUERY);
  return viewMode === 'split' && !canSplit ? '3d' : viewMode;
}

/**
 * Navigate between steps. On screens without split view the stage follows
 * the step: the 2D editor (with a live 3D inset) while designing, 3D otherwise.
 */
export function useGoToStep(): (step: StepId) => void {
  const canSplit = useMediaQuery(SPLIT_QUERY);
  return useCallback(
    (step: StepId) => {
      const ui = useUi.getState();
      ui.setStep(step);
      if (!canSplit) ui.setViewMode(step === 'design' ? '2d' : '3d');
    },
    [canSplit],
  );
}
