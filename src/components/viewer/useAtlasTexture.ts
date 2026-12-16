import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type WebGLRenderer } from 'three';
import { getModelVariant, isStyleChange } from '../../core/configuration';
import { AtlasRenderer } from '../../core/render/atlasRenderer';
import { imageCache } from '../../core/render/imageCache';
import { useConfiguratorStore } from '../../core/store';
import type { Configuration, ProductDefinition } from '../../core/types';
import { prefersReducedMotion, type TransitionUniforms } from './fabricShader';

/**
 * A print atlas canvas bound to a GPU texture, plus a snapshot of the
 * previous print so the fabric shader can sweep from one to the other.
 */
export class LiveAtlas {
  readonly texture: CanvasTexture;
  readonly transition: TransitionUniforms;
  private renderer: AtlasRenderer;
  private product: ProductDefinition;
  private prevCanvas: HTMLCanvasElement | null = null;
  private prevTexture: CanvasTexture | null = null;
  private tween: gsap.core.Tween | null = null;

  constructor(product: ProductDefinition, gl: WebGLRenderer) {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const res = Math.min(product.atlasResolution, gl.capabilities.maxTextureSize, coarse ? 1024 : 4096);
    this.product = product;
    this.renderer = new AtlasRenderer(product, res);
    this.texture = new CanvasTexture(this.renderer.canvas);
    this.texture.flipY = false; // glTF UV convention: origin top-left
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    this.transition = { uPrevMap: { value: this.texture }, uMix: { value: 1 }, uSeed: { value: 0 } };
  }

  /** Freeze the current print as the "before" image of a transition. */
  private snapshot(): CanvasTexture {
    const src = this.renderer.canvas;
    if (!this.prevCanvas || !this.prevTexture) {
      this.prevCanvas = document.createElement('canvas');
      this.prevCanvas.width = src.width;
      this.prevCanvas.height = src.height;
      this.prevTexture = new CanvasTexture(this.prevCanvas);
      this.prevTexture.flipY = false;
      this.prevTexture.colorSpace = SRGBColorSpace;
      this.prevTexture.anisotropy = this.texture.anisotropy;
    }
    this.prevCanvas.getContext('2d')!.drawImage(src, 0, 0);
    this.prevTexture.needsUpdate = true;
    return this.prevTexture;
  }

  /**
   * Redraw, sweeping the new print over the old one (GSAP-driven shader
   * uniform). Changes that arrive mid-sweep update the incoming print live.
   */
  redrawAnimated(config: Configuration, onFrame: () => void) {
    if (!this.tween && !prefersReducedMotion()) {
      const t = this.transition;
      t.uPrevMap.value = this.snapshot();
      t.uSeed.value = Math.random() * 100;
      t.uMix.value = 0;
      this.tween = gsap.to(t.uMix, {
        value: 1,
        duration: 1.2,
        ease: 'power2.inOut',
        onUpdate: onFrame,
        onComplete: () => {
          this.tween = null;
          onFrame();
        },
      });
    }
    this.redraw(config);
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
    this.tween?.kill();
    this.texture.dispose();
    this.prevTexture?.dispose();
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
    let animate = false;
    const draw = () => {
      frame = 0;
      const { config } = store.getState();
      if (animate) atlas.redrawAnimated(config, invalidate);
      else atlas.redraw(config);
      animate = false;
      invalidate();
    };
    const schedule = (styled = false) => {
      animate ||= styled;
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw();
    const unsubStore = store.subscribe((s, prev) => {
      const a = s.config;
      const b = prev.config;
      if (a.options[modelOption] !== b.options[modelOption]) schedule();
      else if (a.panels !== b.panels || a.assets !== b.assets) schedule(isStyleChange(b.panels, a.panels));
    });
    const unsubImages = imageCache.subscribe(() => schedule());
    return () => {
      cancelAnimationFrame(frame);
      unsubStore();
      unsubImages();
    };
  }, [store, atlas, invalidate]);

  useEffect(() => () => atlas.dispose(), [atlas]);

  return atlas;
}
