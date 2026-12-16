import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Box3, Color, Mesh, MeshStandardMaterial, Sphere, type Object3D } from 'three';
import { getArtboard, getModelVariant } from '../../core/configuration';
import { elementAt, uvToPanel } from '../../core/hitTest';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import { useAtlasTexture } from './useAtlasTexture';

interface Props {
  /** Called with the model's bounding sphere whenever the variant changes. */
  onBounds: (sphere: Sphere) => void;
}

function collectMaterials(root: Object3D): Map<string, MeshStandardMaterial[]> {
  const map = new Map<string, MeshStandardMaterial[]>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = mats.map((m) => {
      const c = (m as MeshStandardMaterial).clone();
      const list = map.get(c.name) ?? [];
      list.push(c);
      map.set(c.name, list);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  return map;
}

export function ProductModel({ onBounds }: Props) {
  const store = useConfiguratorStore();
  const product = useConfigurator((s) => s.product);
  const options = useConfigurator((s) => s.config.options);
  const variant = getModelVariant(product, options);
  const { scene } = useGLTF(variant.url);
  const texture = useAtlasTexture();

  // Clone per variant so materials can be customised without touching the cache.
  const { root, materials } = useMemo(() => {
    const root = scene.clone(true);
    return { root, materials: collectMaterials(root) };
  }, [scene]);

  // Bind the generated print texture.
  useEffect(() => {
    for (const m of materials.get(variant.printMaterial) ?? []) {
      m.map = texture;
      m.color = new Color('#ffffff');
      m.needsUpdate = true;
    }
  }, [materials, texture, variant.printMaterial]);

  // Underside colour follows the first panel's background.
  const underside = useConfigurator((s) => s.config.panels[product.panels[0].id].background);
  useEffect(() => {
    if (!variant.innerMaterial) return;
    for (const m of materials.get(variant.innerMaterial) ?? []) {
      m.color = new Color(underside).multiplyScalar(0.8);
    }
  }, [materials, underside, variant.innerMaterial]);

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
  }, [materials, options, product]);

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
