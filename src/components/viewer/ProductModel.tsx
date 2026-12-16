import { useGLTF } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Box3, Color, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Sphere, type Object3D } from 'three';
import { getArtboard, getModelVariant } from '../../core/configuration';
import { elementAt, uvToPanel } from '../../core/hitTest';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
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
}

/**
 * Clone the cached GLB scene and its materials so they can be customised.
 * The print material becomes a MeshPhysicalMaterial with a soft sheen –
 * polyester canopy fabric catches light at grazing angles.
 */
function prepareModel(scene: Object3D, printMaterial: string): PreparedModel {
  const root = scene.clone(true);
  const materials = new Map<string, MeshStandardMaterial[]>();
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
        c = new MeshPhysicalMaterial({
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
          envMapIntensity: 0.45,
        });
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
  return { root, materials, bakedFabric };
}

export function ProductModel({ onBounds }: Props) {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const variant = getModelVariant(product, options);
  const { scene } = useGLTF(variant.url);
  const atlas = useAtlasTexture();
  const invalidate = useThree((s) => s.invalidate);

  const { root, materials, bakedFabric } = useMemo(
    () => prepareModel(scene, variant.printMaterial),
    [scene, variant.printMaterial],
  );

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

  // Option effects (e.g. frame colour → metal material tint).
  useEffect(() => {
    for (const group of product.optionGroups) {
      const value = group.values.find((v) => v.id === options[group.id]);
      for (const fx of value?.effects ?? []) {
        if (fx.type !== 'materialColor') continue;
        for (const m of materials.get(fx.material) ?? []) {
          m.color = new Color(fx.color);
          if (fx.metalness !== undefined) m.metalness = fx.metalness;
          if (fx.roughness !== undefined) m.roughness = fx.roughness;
        }
      }
    }
    invalidate();
  }, [materials, options, product, invalidate]);

  // Frame the camera whenever the model variant changes.
  const scale = variant.scale ?? 1;
  useEffect(() => {
    root.scale.setScalar(scale);
    const box = new Box3().setFromObject(root);
    onBounds(box.getBoundingSphere(new Sphere()));
  }, [root, scale, onBounds]);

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
    const { aspect } = getArtboard(product, config.options, hit.panelId);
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
    />
  );
}
