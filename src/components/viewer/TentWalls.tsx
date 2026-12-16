import { useThree, type ThreeEvent } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CanvasTexture,
  DoubleSide,
  MeshPhysicalMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector2,
  type Group,
  type Material,
} from 'three';
import { getArtboard } from '../../core/configuration';
import { elementAt } from '../../core/hitTest';
import { drawPanel } from '../../core/render/panelRenderer';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import type { Asset, PanelDesign } from '../../core/types';
import { WALL_SIDE_ORDER, wallLayout, type WallKind, type WallSide as Side } from '../../core/walls';
import { useImageVersion } from '../../hooks/useImageVersion';
import { prefersReducedMotion, type FabricSurface } from './fabricShader';

/** Frame measurements taken from the loaded model (model-local units). */
export interface FrameGeometry {
  centerX: number;
  centerZ: number;
  /** Half the distance between leg centres, along X and Z. */
  halfX: number;
  halfZ: number;
  groundY: number;
  /** Bottom edge of the valance – where a full wall is hung from. */
  eaveY: number;
  /** Print-atlas UV units per model unit (keeps the weave the same size). */
  uvPerUnit: number;
}

// Keep in step with scripts/measure-walls.mjs (it derives the wall artboard shapes).
const HALF_WALL_RATIO = 0.42;
const FULL_WALL_OVERLAP = 0.03;
const HEM_GAP = 0.012;
const LEG_INSET = 0.008;

/**
 * The printed fabric of one wall: its panel artwork drawn by the same
 * renderer as the 2D editor, on a textile-shaded physical material.
 */
class WallPrint {
  readonly material: MeshPhysicalMaterial;
  readonly texture: CanvasTexture;
  /** Map UV → atlas units, so the weave matches the canopy's thread size. */
  readonly weaveUv = new Vector2(1, 1);
  private canvas = document.createElement('canvas');
  private width: number;

  constructor(anisotropy: number) {
    this.width = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
    this.canvas.width = this.canvas.height = 4;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = anisotropy;
    this.material = new MeshPhysicalMaterial({ name: 'wall-fabric', map: this.texture, side: DoubleSide });
  }

  draw(design: PanelDesign, assets: Record<string, Asset>, aspect: number) {
    const W = this.width;
    const H = Math.max(2, Math.round(W / aspect));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
      this.texture.dispose(); // new size: let the GPU texture be re-allocated
    }
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawPanel(ctx, design, 'rect', W, H, assets);
    this.texture.needsUpdate = true;
  }

  /**
   * Fit the artboard to the hanging sheet without stretching it ("cover").
   * The artboard shapes are measured from the same frame, so the crop is
   * at most a fraction of a percent.
   */
  fit(planeW: number, planeH: number, aspect: number, uvPerUnit: number) {
    const plane = planeW / planeH;
    const rx = plane > aspect ? 1 : plane / aspect;
    const ry = plane > aspect ? aspect / plane : 1;
    this.texture.repeat.set(rx, ry);
    this.texture.offset.set((1 - rx) / 2, (1 - ry) / 2);
    this.weaveUv.set((planeW * uvPerUnit) / rx, (planeH * uvPerUnit) / ry);
  }

  /** Sheet UV → artboard position (0..1, origin top-left). */
  toArtboard(u: number, v: number) {
    const { offset, repeat } = this.texture;
    return { x: offset.x + u * repeat.x, y: 1 - (offset.y + v * repeat.y) };
  }

  attach(fabric: FabricSurface) {
    fabric.attach(this.material, { sweep: false, weaveUv: this.weaveUv });
    this.material.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.material.dispose();
  }
}

/** A hanging fabric sheet: soft vertical folds, deeper toward the free hem. */
function drapedPlane(width: number, height: number): PlaneGeometry {
  const g = new PlaneGeometry(width, height, 48, 12);
  const pos = g.attributes.position;
  const folds = Math.max(3, Math.round(width / (height * 0.28)));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const fromTop = 0.5 - y / height; // 0 at the top edge, 1 at the hem
    const u = x / width + 0.5;
    const pinned = Math.sin(Math.PI * u); // edges are fastened to the legs
    const wave = Math.sin(u * folds * Math.PI * 2) * 0.6 + Math.sin(u * folds * Math.PI * 4.3 + 1.3) * 0.4;
    pos.setZ(i, wave * pinned * width * 0.0045 * (0.35 + 0.65 * fromTop));
  }
  g.computeVertexNormals();
  g.translate(0, -height / 2, 0); // hang from the group's origin
  return g;
}

/** Position and outward-facing rotation of the wall on each side (print reads from outside). */
function sidePlacement(side: Side, f: FrameGeometry, inset: number) {
  switch (side) {
    case 'back':
      return { x: f.centerX, z: f.centerZ - f.halfZ + inset, ry: Math.PI, width: 2 * (f.halfX - inset) };
    case 'front':
      return { x: f.centerX, z: f.centerZ + f.halfZ - inset, ry: 0, width: 2 * (f.halfX - inset) };
    case 'left':
      return { x: f.centerX - f.halfX + inset, z: f.centerZ, ry: -Math.PI / 2, width: 2 * (f.halfZ - inset) };
    case 'right':
      return { x: f.centerX + f.halfX - inset, z: f.centerZ, ry: Math.PI / 2, width: 2 * (f.halfZ - inset) };
  }
}

interface WallProps {
  side: Side;
  kind: WallKind | null;
  frame: FrameGeometry;
  design: PanelDesign;
  assets: Record<string, Asset>;
  /** Artboard width / height of this side's wall panel. */
  aspect: number;
  fabric: FabricSurface;
  railMaterial: Material | null;
  /** Click on the wall, in artboard coordinates. */
  onPick: ((x: number, y: number) => void) | null;
}

/** One side wall. Rolls down when added, rolls up when removed or swapped. */
function SideWall({ side, kind, frame, design, assets, aspect, fabric, railMaterial, onPick }: WallProps) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const imageVersion = useImageVersion();
  const group = useRef<Group>(null);
  // The wall currently hanging; it lags behind `kind` while rolling up.
  const [shown, setShown] = useState<WallKind | null>(null);
  const display = shown ?? kind;

  const span = Math.max(frame.halfX, frame.halfZ) * 2;
  const inset = span * LEG_INSET;
  const place = sidePlacement(side, frame, inset);
  const clearance = frame.eaveY - frame.groundY;
  const top = display === 'half' ? frame.groundY + clearance * HALF_WALL_RATIO : frame.eaveY + clearance * FULL_WALL_OVERLAP;
  const height = top - frame.groundY - clearance * HEM_GAP;

  const geometry = useMemo(() => drapedPlane(place.width, height), [place.width, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const [print] = useState(() => new WallPrint(Math.min(8, gl.capabilities.getMaxAnisotropy())));
  useEffect(() => () => print.dispose(), [print]);
  useEffect(() => {
    print.attach(fabric);
    return () => fabric.detach(print.material);
  }, [print, fabric]);
  useEffect(() => {
    print.fit(place.width, height, aspect, frame.uvPerUnit);
    invalidate();
  }, [print, place.width, height, aspect, frame.uvPerUnit, invalidate]);
  // Redraw the print when its artwork, the wall shape or a late image changes.
  useEffect(() => {
    print.draw(design, assets, aspect);
    invalidate();
  }, [print, design, assets, aspect, imageVersion, invalidate]);

  // Roll down on arrival; roll up before swapping height or removing.
  useEffect(() => {
    const g = group.current;
    if (!g || !display) return;
    const duration = prefersReducedMotion() ? 0 : 1;
    const t =
      kind === display
        ? gsap.fromTo(g.scale, { y: 0.001 }, { y: 1, duration, ease: 'power3.out', onUpdate: invalidate, onComplete: () => setShown(kind) })
        : gsap.to(g.scale, { y: 0.001, duration: duration * 0.45, ease: 'power2.in', onUpdate: invalidate, onComplete: () => setShown(kind) });
    return () => {
      t.kill();
    };
  }, [kind, display, invalidate]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!onPick || !kind || e.delta > 4 || !e.uv) return;
    e.stopPropagation();
    const { x, y } = print.toArtboard(e.uv.x, e.uv.y);
    onPick(x, y);
  };

  const railRadius = span * 0.006;
  return (
    <group ref={group} position={[place.x, top, place.z]} rotation-y={place.ry} scale-y={0.001} visible={display !== null}>
      <mesh geometry={geometry} material={print.material} onClick={onClick} castShadow receiveShadow />
      {display === 'half' && railMaterial && (
        <mesh material={railMaterial} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[railRadius, railRadius, place.width + inset * 2, 12]} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Side walls generated from the add-on quantities (see `wallLayout`). Each
 * wall prints its own panel (`surface: 'wall'`), designed in the 2D editor
 * like the roof and valances; clicking a wall selects that panel. A product
 * without wall panels gets plain walls in the colour of that side's valance.
 */
export function TentWalls({ frame, fabric, railMaterial }: { frame: FrameGeometry; fabric: FabricSurface; railMaterial: Material | null }) {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const addons = useConfigurator((s) => s.config.addons);
  const panels = useConfigurator((s) => s.config.panels);
  const assets = useConfigurator((s) => s.config.assets);

  const kinds = wallLayout(product, addons);

  return (
    <>
      {WALL_SIDE_ORDER.map((side) => {
        const panel = product.panels.find((p) => p.surface === 'wall' && p.side === side);
        let design: PanelDesign;
        let aspect: number;
        if (panel) {
          design = panels[panel.id];
          aspect = getArtboard(product, options, panel.id, addons).aspect;
        } else {
          const valance = product.panels.find((p) => p.side === side && p.shape === 'rect') ?? product.panels.find((p) => p.side === side);
          design = { background: (valance && panels[valance.id]?.background) ?? product.defaults.background, elements: [] };
          aspect = 1.6;
        }
        const onPick = panel
          ? (x: number, y: number) => {
              const { config } = store.getState();
              const el = elementAt(config.panels[panel.id], x, y, aspect, config.assets);
              store.getState().selectPanel(panel.id, { focus: false, elementId: el?.id ?? null });
            }
          : null;
        return (
          <SideWall
            key={side}
            side={side}
            kind={kinds[side] ?? null}
            frame={frame}
            design={design}
            assets={assets}
            aspect={aspect}
            fabric={fabric}
            railMaterial={railMaterial}
            onPick={onPick}
          />
        );
      })}
    </>
  );
}
