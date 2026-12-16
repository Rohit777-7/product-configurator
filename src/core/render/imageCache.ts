import type { Asset } from '../types';

type Listener = () => void;

/**
 * Decodes customer assets once and shares the decoded images between the 2D
 * editor, the 3D texture atlas and the PDF generator. Consumers subscribe to
 * be told when a late-loading image becomes drawable.
 */
class ImageCache {
  private images = new Map<string, HTMLImageElement>();
  private listeners = new Set<Listener>();
  /** Increments whenever a new image finishes decoding. */
  version = 0;

  get(asset: Asset | undefined): HTMLImageElement | null {
    if (!asset) return null;
    const key = `${asset.id}:${asset.src.length}`;
    let img = this.images.get(key);
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.version++;
        this.listeners.forEach((l) => l());
      };
      img.src = asset.src;
      this.images.set(key, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  /** Resolves when every asset is decoded (used before PDF export). */
  async ready(assets: Asset[]): Promise<void> {
    await Promise.all(
      assets.map((a) => {
        this.get(a);
        const img = this.images.get(`${a.id}:${a.src.length}`);
        return img?.decode().catch(() => undefined);
      }),
    );
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const imageCache = new ImageCache();
