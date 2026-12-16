import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type WebGLRenderer } from 'three';
import { getModelVariant } from '../../core/configuration';
import { AtlasRenderer } from '../../core/render/atlasRenderer';
import { imageCache } from '../../core/render/imageCache';
import { useConfiguratorStore } from '../../core/store';
import type { Configuration, ProductDefinition } from '../../core/types';

/** A print atlas canvas bound to a GPU texture. */
export class LiveAtlas {
  readonly texture: CanvasTexture;
  private renderer: AtlasRenderer;
  private product: ProductDefinition;

  constructor(product: ProductDefinition, gl: WebGLRenderer) {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const res = Math.min(product.atlasResolution, gl.capabilities.maxTextureSize, coarse ? 1024 : 4096);
    this.product = product;
    this.renderer = new AtlasRenderer(product, res);
    this.texture = new CanvasTexture(this.renderer.canvas);
    this.texture.flipY = false; // glTF UV convention: origin top-left
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  }

  setShading(source: CanvasImageSource | null, config: Configuration) {
    this.renderer.setShading(source);
    this.redraw(config);
  }

  redraw(config: Configuration) {
    this.renderer.render(config, getModelVariant(this.product, config.options));
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

/**
 * Owns the print texture used by the 3D model.
 *
 * It subscribes to the store *outside* React rendering: design edits only
 * re-composite the canvas (at most once per animation frame) and flag the
 * GPU texture for upload – the R3F tree does not re-render while dragging.
 */
export function useAtlasTexture(): LiveAtlas {
  const store = useConfiguratorStore();
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const [atlas] = useState(() => new LiveAtlas(store.getState().product, gl));

  useEffect(() => {
    const { modelOption } = store.getState().product;
    let frame = 0;
    const draw = () => {
      frame = 0;
      atlas.redraw(store.getState().config);
      invalidate();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw();
    const unsubStore = store.subscribe((s, prev) => {
      const a = s.config;
      const b = prev.config;
      if (a.panels !== b.panels || a.assets !== b.assets || a.options[modelOption] !== b.options[modelOption]) {
        schedule();
      }
    });
    const unsubImages = imageCache.subscribe(schedule);
    return () => {
      cancelAnimationFrame(frame);
      unsubStore();
      unsubImages();
    };
  }, [store, atlas, invalidate]);

  useEffect(() => () => atlas.dispose(), [atlas]);

  return atlas;
}
