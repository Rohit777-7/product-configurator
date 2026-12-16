import { useGLTF } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Box3, Color, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Sphere, type Object3D } from 'three';
import { getArtboard, getModelVariant } from '../../core/configuration';
import type { ModelVariant } from '../../core/types';
import { elementAt, uvToPanel } from '../../core/hitTest';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import { FabricSurface, type TransitionUniforms } from './fabricShader';
import { TentAccessories } from './TentAccessories';
import { TentWalls, type FrameGeometry } from './TentWalls';
import { useAtlasTexture } from './useAtlasTexture';

interface Props {
  /** Called with the model's bounding sphere whenever the variant changes. */
  onBounds: (sphere: Sphere) => void;
}

interface PreparedModel {
  root: Object3D;
  materials: Map<string, MeshStandardMaterial[]>;
  /** The artist's original fabric colour texture (used as a shading layer). */
  bakedFabric: CanvasImageSource | null;
  /** Procedural textile shader shared by every print-material instance. */
  fabric: FabricSurface;
  /** Leg / eave measurements for generated parts (side walls). */
  frame: FrameGeometry | null;
  /** Untextured frame finish for generated rails; follows frame-colour options. */
  railMaterial: MeshStandardMaterial | null;
}

/** Measure where the legs stand and where the valance ends, in model units. */
function measureFrame(root: Object3D, variant: ModelVariant): FrameGeometry | null {
  root.updateMatrixWorld(true);
  const all = new Box3().setFromObject(root);
  const legs = new Box3();
  const print = new Box3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const names = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.name);
    if (variant.frameMaterial && names.includes(variant.frameMaterial)) legs.expandByObject(mesh);
    if (names.includes(variant.printMaterial)) print.expandByObject(mesh);
  });
  if (legs.isEmpty() || print.isEmpty()) return null;
  // Atlas UVs per model unit, from the widest upright (rotation 0) rectangular panel.
  const upright = Object.values(variant.uv).filter((p) => p.rotation === 0).map((p) => p.rect[2]);
  const printWidth = print.max.x - print.min.x;
  return {
    centerX: (legs.min.x + legs.max.x) / 2,
    centerZ: (legs.min.z + legs.max.z) / 2,
    halfX: (legs.max.x - legs.min.x) / 2,
    halfZ: (legs.max.z - legs.min.z) / 2,
    groundY: all.min.y,
    eaveY: print.min.y,
    uvPerUnit: (upright.length ? Math.max(...upright) : 1) / printWidth,
  };
}

/**
 * Clone the cached GLB scene and its materials so they can be customised.
 * The print material becomes a MeshPhysicalMaterial (sheen + clearcoat)
 * extended with the procedural fabric shader.
 */
function prepareModel(scene: Object3D, variant: ModelVariant, transition: TransitionUniforms): PreparedModel {
  const { printMaterial } = variant;
  const root = scene.clone(true);
  const materials = new Map<string, MeshStandardMaterial[]>();
  const fabric = new FabricSurface(transition);
  let bakedFabric: CanvasImageSource | null = null;

  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = source.map((raw) => {
      const m = raw as MeshStandardMaterial;
      let c: MeshStandardMaterial;
      if (m.name === printMaterial) {
        bakedFabric ??= (m.map?.image as CanvasImageSource | undefined) ?? null;
        const physical = new MeshPhysicalMaterial({
          name: m.name,
          side: m.side,
          normalMap: m.normalMap,
          normalScale: m.normalScale.clone().multiplyScalar(0.8),
          roughnessMap: m.roughnessMap,
          roughness: 0.92,
          metalness: 0,
          sheen: 0.22,
          sheenRoughness: 0.55,
          sheenColor: new Color('#ffffff'),
          clearcoat: 1e-3,
          envMapIntensity: 0.45,
        });
        fabric.attach(physical);
        c = physical;
      } else {
        c = m.clone();
      }
      const list = materials.get(c.name) ?? [];
      list.push(c);
      materials.set(c.name, list);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  // The GLB's frame material is texture-mapped (red foot caps share it), so
  // generated rails get a map-free clone, registered alongside it so the
  // frame-colour option tints both.
  let railMaterial: MeshStandardMaterial | null = null;
  const frameList = variant.frameMaterial ? materials.get(variant.frameMaterial) : undefined;
  if (frameList?.length) {
    railMaterial = frameList[0].clone();
    railMaterial.map = null;
    frameList.push(railMaterial);
  }
  return { root, materials, bakedFabric, fabric, frame: measureFrame(root, variant), railMaterial };
}

export function ProductModel({ onBounds }: Props) {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const variant = getModelVariant(product, options);
  const { scene } = useGLTF(variant.url);
  const atlas = useAtlasTexture();
  const invalidate = useThree((s) => s.invalidate);

  const { root, materials, bakedFabric, fabric, frame, railMaterial } = useMemo(
    () => prepareModel(scene, variant, atlas.transition),
    // The variant object is static product data; url + material identify it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene, variant.url, variant.printMaterial, atlas],
  );
  useEffect(() => () => fabric.dispose(), [fabric]);

  // Bind the generated print texture and the baked fabric shading.
  useEffect(() => {
    for (const m of materials.get(variant.printMaterial) ?? []) {
      m.map = atlas.texture;
      m.color = new Color('#ffffff');
      m.needsUpdate = true;
    }
    atlas.setShading(bakedFabric, store.getState().config);
    invalidate();
  }, [materials, atlas, bakedFabric, variant.printMaterial, store, invalidate]);

  // Underside colour follows the first panel's background.
  const underside = useConfigurator((s) => s.config.panels[product.panels[0].id].background);
  useEffect(() => {
    if (!variant.innerMaterial) return;
    for (const m of materials.get(variant.innerMaterial) ?? []) {
      m.color = new Color(underside).multiplyScalar(0.72);
      m.roughness = 0.95;
    }
    invalidate();
  }, [materials, underside, variant.innerMaterial, invalidate]);

  // Option effects (frame colour → metal tint, fabric → textile finish).
  const lastFinish = useRef<FabricSurface | null>(null);
  useEffect(() => {
    for (const group of product.optionGroups) {
      const value = group.values.find((v) => v.id === options[group.id]);
      for (const fx of value?.effects ?? []) {
        if (fx.type === 'fabricFinish') {
          // Animate only finish *changes*, not the first application to a freshly loaded model.
          fabric.setFinish(fx.finish, invalidate, lastFinish.current === fabric);
          lastFinish.current = fabric;
          continue;
        }
        for (const m of materials.get(fx.material) ?? []) {
          m.color = new Color(fx.color);
          if (fx.metalness !== undefined) m.metalness = fx.metalness;
          if (fx.roughness !== undefined) m.roughness = fx.roughness;
        }
      }
    }
    invalidate();
  }, [materials, fabric, options, product, invalidate]);

  // Frame the camera whenever the model variant changes.
  const scale = variant.scale ?? 1;
  useEffect(() => {
    root.scale.setScalar(scale);
    const box = new Box3().setFromObject(root);
    fabric.setBounds(box);
    onBounds(box.getBoundingSphere(new Sphere()));
  }, [root, fabric, scale, onBounds]);

  // Click on the canopy → select the panel (and element) under the pointer.
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4 || !e.uv) return;
    const mesh = e.object as Mesh;
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    if (mat.name !== variant.printMaterial) return;
    e.stopPropagation();
    const hit = uvToPanel(e.uv.x, e.uv.y, product.panels, variant);
    if (!hit) return;
    const { config } = store.getState();
    const { aspect } = getArtboard(product, config.options, hit.panelId, config.addons);
    const el = elementAt(config.panels[hit.panelId], hit.x, hit.y, aspect, config.assets);
    store.getState().selectPanel(hit.panelId, { focus: false, elementId: el?.id ?? null });
  };

  return (
    <primitive
      object={root}
      scale={scale}
      onClick={onClick}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      {frame && <TentWalls frame={frame} fabric={fabric} railMaterial={railMaterial} />}
      {frame && <TentAccessories frame={frame} />}
    </primitive>
  );
}
