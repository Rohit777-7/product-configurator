import { useSyncExternalStore } from 'react';

/**
 * Browser full screen for the whole studio. Browsers only grant it from a
 * user gesture (click / key press), so callers must invoke `enterFullscreen`
 * synchronously inside an event handler. iPhone Safari and iframes without
 * `allow="fullscreen"` report `fullscreenEnabled === false`.
 */
export function canFullscreen(): boolean {
  return typeof document !== 'undefined' && document.fullscreenEnabled === true;
}

export function isFullscreen(): boolean {
  return document.fullscreenElement !== null;
}

/** Resolves once the switch has happened (or failed), so layout can be measured after it. */
export function enterFullscreen(): Promise<void> {
  if (!canFullscreen() || isFullscreen()) return Promise.resolve();
  const settled = new Promise<void>((resolve) => {
    const done = () => {
      document.removeEventListener('fullscreenchange', done);
      document.removeEventListener('fullscreenerror', done);
      // One frame for the viewport to settle at its new size.
      requestAnimationFrame(() => resolve());
    };
    document.addEventListener('fullscreenchange', done);
    document.addEventListener('fullscreenerror', done);
    window.setTimeout(done, 900); // never hang the reveal on a silent refusal
  });
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  return settled;
}

export function toggleFullscreen() {
  if (isFullscreen()) void document.exitFullscreen().catch(() => undefined);
  else void enterFullscreen();
}

const subscribe = (cb: () => void) => {
  document.addEventListener('fullscreenchange', cb);
  return () => document.removeEventListener('fullscreenchange', cb);
};

/** Live full-screen state for UI (e.g. the top-bar toggle icon). */
export function useFullscreen(): boolean {
  return useSyncExternalStore(subscribe, isFullscreen, () => false);
}
