import { CameraControls, ContactShadows, Environment, Lightformer, useGLTF, useProgress } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useRef } from 'react';
import { PerspectiveCamera, Vector2, Vector3, type Sphere } from 'three';
import { useConfigurator } from '../../core/store';
import type { PanelDefinition } from '../../core/types';
import { ProductModel } from './ProductModel';
import { VIEW_ANGLES, viewerBridge, type ViewName } from './viewerBridge';

const SIDE_AZIMUTH: Record<PanelDefinition['side'], number> = {
  front: 0,
  right: Math.PI / 2,
  back: Math.PI,
  left: -Math.PI / 2,
  top: 0,
};


/** Turns the camera toward the selected panel when the 2D side asks for it. */
function CameraFocus({ controls }: { controls: React.RefObject<CameraControls | null> }) {
  const nonce = useConfigurator((s) => s.focusNonce);
  const panelId = useConfigurator((s) => s.selection.panelId);
  const product = useConfigurator((s) => s.product);

  useEffect(() => {
    const c = controls.current;
    const panel = product.panels.find((p) => p.id === panelId);
    if (!c || !panel || nonce === 0) return;
    const target = SIDE_AZIMUTH[panel.side];
    // Rotate the short way round from wherever the user left the camera.
    const current = c.azimuthAngle;
    const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    c.rotateTo(current + delta, panel.group === 'roof' ? 0.95 : 1.3, true);
    // panelId is intentionally read from the latest render only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
  return null;
}

/** Registers the snapshot API used by the PDF / cart preview. */
function CaptureBridge({ controls }: { controls: React.RefObject<CameraControls | null> }) {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    viewerBridge.register({
      async capture(views, width, height) {
        const c = controls.current;
        const target = new Vector3();
        c?.getTarget(target);
        const distance = c?.distance ?? 8;
        const cam = new PerspectiveCamera(35, width / height, 0.1, 200);
        const prevRatio = gl.getPixelRatio();
        const prevSize = gl.getSize(new Vector2());
        const out: Partial<Record<ViewName, string>> = {};
        gl.setPixelRatio(1);
        gl.setSize(width, height, false);
        for (const v of views) {
          const { azimuth, polar } = VIEW_ANGLES[v];
          const r = distance * 1.05;
          cam.position.set(
            target.x + r * Math.sin(polar) * Math.sin(azimuth),
            target.y + r * Math.cos(polar),
            target.z + r * Math.sin(polar) * Math.cos(azimuth),
          );
          cam.lookAt(target);
          gl.render(scene, cam);
          out[v] = gl.domElement.toDataURL('image/jpeg', 0.9);
        }
        gl.setPixelRatio(prevRatio);
        gl.setSize(prevSize.x, prevSize.y, false);
        invalidate();
        return out;
      },
    });
    return () => viewerBridge.register(null);
  }, [gl, scene, invalidate, controls]);
  return null;
}

/** DOM overlay (outside the WebGL canvas) driven by the loader manager. */
function LoadingOverlay() {
  const { active, progress } = useProgress();
  if (!active) return null;
  return (
    <div className="viewer-loader center" role="status">
      <span className="spinner" /> Loading 3D model… {Math.round(progress)}%
    </div>
  );
}

export function Viewer3D() {
  const controls = useRef<CameraControls | null>(null);
  const product = useConfigurator((s) => s.product);

  // Warm the cache for the other sizes once the first model is on screen.
  useEffect(() => {
    const urls = [...new Set(Object.values(product.modelVariants).map((v) => v.url))];
    const id = window.setTimeout(() => urls.forEach((u) => useGLTF.preload(u)), 2500);
    return () => window.clearTimeout(id);
  }, [product]);

  const frameModel = useCallback((sphere: Sphere) => {
    const c = controls.current;
    if (!c) return;
    // Fit the bounding sphere into the narrower of the two fields of view,
    // so portrait (mobile) viewports frame the product as well as desktop.
    const cam = c.camera as PerspectiveCamera;
    const vFov = (cam.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * cam.aspect);
    const distance = (sphere.radius * 0.8) / Math.sin(Math.min(vFov, hFov) / 2);
    c.minDistance = sphere.radius * 1.3;
    c.maxDistance = Math.max(distance * 2, sphere.radius * 6);
    c.setTarget(0, sphere.center.y * 0.85, 0, true);
    c.dollyTo(distance, true);
  }, []);

  return (
    <>
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      shadows="percentage"
      camera={{ position: [5, 3.2, 7], fov: 35, near: 0.1, far: 200 }}
      gl={{ antialias: true }}
      className="viewer-canvas"
    >
      <color attach="background" args={['#eef0f3']} />
      <hemisphereLight args={['#ffffff', '#c9ced6', 0.7]} />
      <directionalLight position={[4, 8, 5]} intensity={1.4} castShadow shadow-mapSize={[1024, 1024]} />
      <Environment resolution={128}>
        <Lightformer intensity={2} position={[0, 5, 5]} scale={[10, 5, 1]} />
        <Lightformer intensity={1} position={[-6, 2, -4]} rotation-y={Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer intensity={1} position={[6, 2, -2]} rotation-y={-Math.PI / 2} scale={[10, 3, 1]} />
      </Environment>
      <Suspense fallback={null}>
        <ProductModel onBounds={frameModel} />
      </Suspense>
      <ContactShadows position={[0, 0.001, 0]} opacity={0.4} scale={14} blur={2.2} far={4} resolution={512} />
      <CameraControls ref={controls} makeDefault maxPolarAngle={Math.PI / 2 - 0.05} smoothTime={0.35} />
      <CameraFocus controls={controls} />
      <CaptureBridge controls={controls} />
    </Canvas>
    <LoadingOverlay />
    </>
  );
}
