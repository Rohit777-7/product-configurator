import { RoundedBox } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CanvasTexture,
  LatheGeometry,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector2,
  type Group,
} from 'three';
import { useConfigurator } from '../../core/store';
import { brandMarkCanvas } from '../../ui/brandArt';
import { prefersReducedMotion } from './fabricShader';
import type { FrameGeometry } from './TentWalls';

/** Most bags stacked on one leg (one per set). */
const MAX_STACK = 4;

/**
 * Mount / unmount with motion: drops in with a small bounce when shown,
 * shrinks away before it is removed. `mounted` lags `visible` while leaving.
 */
function useDropIn(visible: boolean, delay: number, drop: number) {
  const invalidate = useThree((s) => s.invalidate);
  const ref = useRef<Group>(null);
  const [shown, setShown] = useState(false);
  const mounted = visible || shown;

  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    const reduced = prefersReducedMotion();
    if (visible) {
      const tl = gsap.timeline({ delay: reduced ? 0 : delay, onUpdate: invalidate, onComplete: () => setShown(true) });
      tl.fromTo(g.position, { y: drop }, { y: 0, duration: reduced ? 0 : 0.75, ease: 'bounce.out' }, 0).fromTo(
        g.scale,
        { x: 0.001, y: 0.001, z: 0.001 },
        { x: 1, y: 1, z: 1, duration: reduced ? 0 : 0.3, ease: 'power2.out' },
        0,
      );
      return () => {
        tl.kill();
      };
    }
    const t = gsap.to(g.scale, {
      x: 0.001,
      y: 0.001,
      z: 0.001,
      duration: reduced ? 0 : 0.3,
      delay: reduced ? 0 : delay * 0.5,
      ease: 'power2.in',
      onUpdate: invalidate,
      onComplete: () => setShown(false),
    });
    return () => {
      t.kill();
    };
  }, [visible, delay, drop, invalidate]);

  return { ref, mounted };
}

/** Shared materials / geometry, sized from the measured frame. */
class AccessoryKit {
  readonly bagFabric = new MeshPhysicalMaterial({
    name: 'accessory-fabric',
    color: '#24272e',
    roughness: 0.88,
    sheen: 0.6,
    sheenRoughness: 0.75,
    sheenColor: '#7a8090',
  });
  readonly strap = new MeshStandardMaterial({ name: 'accessory-strap', color: '#0e0f12', roughness: 0.7 });
  readonly trim = new MeshStandardMaterial({ name: 'accessory-trim', color: '#3b404b', roughness: 0.55, metalness: 0.2 });
  readonly rubber = new MeshStandardMaterial({ name: 'accessory-rubber', color: '#101114', roughness: 0.6 });
  readonly patch: MeshStandardMaterial;
  readonly pillow: LatheGeometry;
  readonly span: number;
  readonly bagH: number;

  constructor(span: number, bagH: number) {
    this.span = span;
    this.bagH = bagH;
    const map = new CanvasTexture(brandMarkCanvas(256));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    this.patch = new MeshStandardMaterial({ name: 'accessory-patch', map, transparent: true, roughness: 0.6 });
    // A soft sand bag wrapped round the leg: a lathed, slightly puffy ring.
    const ri = span * 0.009;
    const ro = span * 0.032;
    const h = bagH;
    const profile = [
      [ri, 0],
      [ro * 0.82, 0],
      [ro * 0.97, h * 0.12],
      [ro * 1.04, h * 0.5],
      [ro * 0.97, h * 0.86],
      [ro * 0.8, h],
      [ri, h],
    ].map(([x, y]) => new Vector2(x, y));
    this.pillow = new LatheGeometry(profile, 32);
  }

  dispose() {
    this.pillow.dispose();
    this.patch.map?.dispose();
    for (const m of [this.bagFabric, this.strap, this.trim, this.rubber, this.patch]) m.dispose();
  }
}

function LegBag({ kit, x, z, groundY, level, visible, delay }: {
  kit: AccessoryKit;
  x: number;
  z: number;
  groundY: number;
  level: number;
  visible: boolean;
  delay: number;
}) {
  const { ref, mounted } = useDropIn(visible, delay, kit.bagH * 4);
  if (!mounted) return null;
  const h = kit.bagH;
  const ro = kit.span * 0.032;
  return (
    <group position={[x, groundY + level * h * 0.97, z]}>
      <group ref={ref} scale={0.001}>
        <mesh geometry={kit.pillow} material={kit.bagFabric} castShadow receiveShadow />
        {/* velcro strap */}
        <mesh material={kit.strap} position-y={h * 0.5} castShadow>
          <cylinderGeometry args={[ro * 1.06, ro * 1.06, h * 0.2, 32, 1, true]} />
        </mesh>
      </group>
    </group>
  );
}

function CarryBag({ kit, frame, visible }: { kit: AccessoryKit; frame: FrameGeometry; visible: boolean }) {
  const { ref, mounted } = useDropIn(visible, 0, kit.span * 0.12);
  if (!mounted) return null;
  const { span } = kit;
  const L = span * 0.46; // a 10' tent folds into a ~55" bag
  const W = span * 0.1;
  const H = span * 0.085;
  const wheelR = H * 0.3;
  return (
    // Always outside: parallel to the right side, a clear gap beyond the
    // legs, walls and leg weights (its inner edge is ~0.2 × span out).
    <group
      position={[frame.centerX + frame.halfX + span * 0.26, frame.groundY, frame.centerZ - frame.halfZ * 0.2]}
      rotation-y={0.06}
    >
      <group ref={ref} scale={0.001}>
        <RoundedBox args={[W, H, L]} radius={H * 0.32} smoothness={4} position-y={H / 2 + wheelR * 0.35} castShadow receiveShadow>
          <primitive object={kit.bagFabric} attach="material" />
        </RoundedBox>
        {/* zip along the top and a contrast band round the middle */}
        <mesh material={kit.trim} position={[0, H + wheelR * 0.35 + 0.0005, 0]}>
          <boxGeometry args={[W * 0.05, H * 0.02, L * 0.86]} />
        </mesh>
        <mesh material={kit.strap} position={[0, H / 2 + wheelR * 0.35, -L * 0.18]}>
          <boxGeometry args={[W * 1.02, H * 1.02, L * 0.05]} />
        </mesh>
        {/* brand patch */}
        <mesh material={kit.patch} position={[0, H + wheelR * 0.35 + 0.001, L * 0.18]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[W * 0.52, W * 0.52]} />
        </mesh>
        {/* carry handle */}
        <mesh material={kit.strap} position={[0, H + wheelR * 0.35, -L * 0.38]} castShadow>
          <torusGeometry args={[W * 0.22, H * 0.06, 8, 20, Math.PI]} />
        </mesh>
        {/* wheels at the front end */}
        {[-1, 1].map((s) => (
          <mesh key={s} material={kit.rubber} position={[s * (W / 2 + W * 0.04), wheelR, L / 2 - wheelR * 1.3]} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[wheelR, wheelR, W * 0.1, 20]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Accessory add-ons (weights, carry bag) generated from the measured frame. */
export function TentAccessories({ frame }: { frame: FrameGeometry }) {
  const product = useConfigurator((s) => s.product);
  const addons = useConfigurator((s) => s.config.addons);

  const span = Math.max(frame.halfX, frame.halfZ) * 2;
  const kit = useMemo(() => new AccessoryKit(span, span * 0.042), [span]);
  useEffect(() => () => kit.dispose(), [kit]);

  const count = (kind: 'leg-weights' | 'carry-bag') =>
    product.addons.filter((a) => a.accessory === kind).reduce((n, a) => n + (addons[a.id] ?? 0), 0);
  const weights = Math.min(MAX_STACK, count('leg-weights'));
  const bag = count('carry-bag') > 0;

  // Leg centres: the frame box edge, moved in by about one leg radius.
  const legIn = span * 0.006;
  const legs = [
    [frame.centerX - frame.halfX + legIn, frame.centerZ + frame.halfZ - legIn],
    [frame.centerX + frame.halfX - legIn, frame.centerZ + frame.halfZ - legIn],
    [frame.centerX + frame.halfX - legIn, frame.centerZ - frame.halfZ + legIn],
    [frame.centerX - frame.halfX + legIn, frame.centerZ - frame.halfZ + legIn],
  ];

  return (
    <>
      {legs.map(([x, z], li) =>
        Array.from({ length: MAX_STACK }, (_, level) => (
          <LegBag
            key={`${li}-${level}`}
            kit={kit}
            x={x}
            z={z}
            groundY={frame.groundY}
            level={level}
            visible={level < weights}
            delay={li * 0.09}
          />
        )),
      )}
      <CarryBag kit={kit} frame={frame} visible={bag} />
    </>
  );
}
