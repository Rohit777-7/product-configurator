import { useSyncExternalStore } from 'react';
import { imageCache } from '../core/render/imageCache';

/** Re-render when an uploaded image finishes decoding. */
export function useImageVersion(): number {
  return useSyncExternalStore(
    (cb) => imageCache.subscribe(cb),
    () => imageCache.version,
  );
}
