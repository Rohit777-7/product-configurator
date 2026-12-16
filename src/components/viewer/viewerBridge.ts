/**
 * Narrow imperative bridge out of the R3F canvas, used by features that need
 * renders of the 3D scene (PDF proofs, cart preview image).
 */
export type ViewName = 'hero' | 'front' | 'back' | 'left' | 'right';

export const VIEW_ANGLES: Record<ViewName, { azimuth: number; polar: number; label: string }> = {
  hero: { azimuth: Math.PI / 5, polar: 1.12, label: 'Perspective' },
  front: { azimuth: 0, polar: 1.25, label: 'Front' },
  right: { azimuth: Math.PI / 2, polar: 1.25, label: 'Right' },
  back: { azimuth: Math.PI, polar: 1.25, label: 'Back' },
  left: { azimuth: -Math.PI / 2, polar: 1.25, label: 'Left' },
};

export const viewLabel = (v: ViewName) => VIEW_ANGLES[v].label;

export interface ViewerApi {
  capture(views: ViewName[], width: number, height: number): Promise<Partial<Record<ViewName, string>>>;
}

let current: ViewerApi | null = null;

export const viewerBridge = {
  register(api: ViewerApi | null) {
    current = api;
  },
  get(): ViewerApi | null {
    return current;
  },
};
