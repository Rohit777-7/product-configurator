import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshPhysicalMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Group,
  type Material,
} from 'three';
import { useConfigurator } from '../../core/store';
import { WALL_SIDE_ORDER, wallLayout, type WallKind, type WallSide as Side } from '../../core/walls';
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

const HALF_WALL_RATIO = 0.42;

/**
 * The dyed fabric of one wall: a textile-shaded physical material with a
 * blank white map (the weave shader needs UVs); colour is `material.color`.
 */
class WallCloth {
  readonly material: MeshPhysicalMaterial;
  private tween: gsap.core.Tween | null = null;

  constructor(color: string) {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 4, 4);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    this.material = new MeshPhysicalMaterial({ name: 'wall-fabric', map, side: DoubleSide, color: new Color(color) });
  }

  /** Scale the UVs so the weave matches the canopy's thread size. */
  setSize(width: number, height: number, uvPerUnit: number) {
    this.material.map?.repeat.set(width * uvPerUnit, height * uvPerUnit);
  }

  setColor(hex: string, onFrame: () => void) {
    const target = new Color(hex);
    this.tween?.kill();
    if (prefersReducedMotion()) {
      this.material.color.copy(target);
      onFrame();
      return;
    }
    this.tween = gsap.to(this.material.color, { r: target.r, g: target.g, b: target.b, duration: 0.8, ease: 'power2.inOut', onUpdate: onFrame });
  }

  attach(fabric: FabricSurface) {
    fabric.attach(this.material, { sweep: false });
    this.material.needsUpdate = true;
  }

  dispose() {
    this.tween?.kill();
    this.material.map?.dispose();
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

function sidePlacement(side: Side, f: FrameGeometry, inset: number) {
  switch (side) {
    case 'back':
      return { x: f.centerX, z: f.centerZ - f.halfZ + inset, ry: 0, width: 2 * (f.halfX - inset) };
    case 'front':
      return { x: f.centerX, z: f.centerZ + f.halfZ - inset, ry: Math.PI, width: 2 * (f.halfX - inset) };
    case 'left':
      return { x: f.centerX - f.halfX + inset, z: f.centerZ, ry: Math.PI / 2, width: 2 * (f.halfZ - inset) };
    case 'right':
      return { x: f.centerX + f.halfX - inset, z: f.centerZ, ry: -Math.PI / 2, width: 2 * (f.halfZ - inset) };
  }
}

interface WallProps {
  side: Side;
  kind: WallKind | null;
  frame: FrameGeometry;
  color: string;
  fabric: FabricSurface;
  railMaterial: Material | null;
}

/** One side wall. Rolls down when added, rolls up when removed or swapped. */
function SideWall({ side, kind, frame, color, fabric, railMaterial }: WallProps) {
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<Group>(null);
  // The wall currently hanging; it lags behind `kind` while rolling up.
  const [shown, setShown] = useState<WallKind | null>(null);
  const display = shown ?? kind;

  const span = Math.max(frame.halfX, frame.halfZ) * 2;
  const inset = span * 0.008;
  const place = sidePlacement(side, frame, inset);
  const clearance = frame.eaveY - frame.groundY;
  const top = display === 'half' ? frame.groundY + clearance * HALF_WALL_RATIO : frame.eaveY + clearance * 0.03;
  const height = top - frame.groundY - clearance * 0.012;

  const geometry = useMemo(() => drapedPlane(place.width, height), [place.width, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const [cloth] = useState(() => new WallCloth(color));
  useEffect(() => () => cloth.dispose(), [cloth]);
  useEffect(() => {
    cloth.attach(fabric);
    return () => fabric.detach(cloth.material);
  }, [cloth, fabric]);
  useEffect(() => {
    cloth.setSize(place.width, height, frame.uvPerUnit);
    invalidate();
  }, [cloth, place.width, height, frame.uvPerUnit, invalidate]);
  // Colour follows this side's valance, with a soft fade.
  useEffect(() => cloth.setColor(color, invalidate), [cloth, color, invalidate]);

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

  const railRadius = span * 0.006;
  return (
    <group ref={group} position={[place.x, top, place.z]} rotation-y={place.ry} scale-y={0.001} visible={display !== null}>
      <mesh geometry={geometry} material={cloth.material} castShadow receiveShadow />
      {display === 'half' && railMaterial && (
        <mesh material={railMaterial} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[railRadius, railRadius, place.width + inset * 2, 12]} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Side walls generated from the add-on quantities (see `wallLayout`).
 * Each wall is dyed
 * with the background of the valance on the same side.
 */
export function TentWalls({ frame, fabric, railMaterial }: { frame: FrameGeometry; fabric: FabricSurface; railMaterial: Material | null }) {
  const product = useConfigurator((s) => s.product);
  const addons = useConfigurator((s) => s.config.addons);
  const panels = useConfigurator((s) => s.config.panels);

  const kinds = wallLayout(product, addons);

  const colorFor = (side: Side) => {
    const panel = product.panels.find((p) => p.side === side && p.shape === 'rect') ?? product.panels.find((p) => p.side === side);
    return (panel && panels[panel.id]?.background) ?? product.defaults.background;
  };

  return (
    <>
      {WALL_SIDE_ORDER.map((side) => (
        <SideWall
          key={side}
          side={side}
          kind={kinds[side] ?? null}
          frame={frame}
          color={colorFor(side)}
          fabric={fabric}
          railMaterial={railMaterial}
        />
      ))}
    </>
  );
}
