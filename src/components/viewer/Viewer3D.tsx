import { CameraControls, ContactShadows, Environment, Lightformer, useGLTF, useProgress } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { Suspense, useCallback, useEffect, useRef } from 'react';
import { Color, PerspectiveCamera, Vector2, Vector3, type Sphere } from 'three';
import { useConfigurator, useConfiguratorStore } from '../../core/store';
import type { PanelDefinition } from '../../core/types';
import { useLoadProgress } from '../../ui/loadProgress';
import { useUi, type CameraPreset } from '../../ui/uiStore';
import { prefersReducedMotion } from './fabricShader';
import { ProductModel } from './ProductModel';
import { VIEW_ANGLES, viewerBridge, type ViewName } from './viewerBridge';

const SIDE_AZIMUTH: Record<PanelDefinition['side'], number> = {
  front: 0,
  right: Math.PI / 2,
  back: Math.PI,
  left: -Math.PI / 2,
  top: 0,
};

const PRESETS: Record<CameraPreset, { azimuth: number; polar: number }> = {
  hero: { azimuth: Math.PI / 5, polar: 1.15 },
  front: { azimuth: 0, polar: 1.3 },
  side: { azimuth: Math.PI / 2, polar: 1.3 },
  back: { azimuth: Math.PI, polar: 1.3 },
  top: { azimuth: Math.PI / 4, polar: 0.45 },
};

const STUDIO_BG = new Color('#ecebe7');

type ControlsRef = React.RefObject<CameraControls | null>;

function rotateShortWay(c: CameraControls, azimuth: number, polar: number) {
  const current = c.azimuthAngle;
  const delta = Math.atan2(Math.sin(azimuth - current), Math.cos(azimuth - current));
  c.rotateTo(current + delta, polar, true);
}

/** Turns the camera toward the selected panel, or to a requested preset. */
function CameraDirector({ controls }: { controls: ControlsRef }) {
  const nonce = useConfigurator((s) => s.focusNonce);
  const panelId = useConfigurator((s) => s.selection.panelId);
  const product = useConfigurator((s) => s.product);
  const camera = useUi((s) => s.camera);

  useEffect(() => {
    const c = controls.current;
    const panel = product.panels.find((p) => p.id === panelId);
    if (!c || !panel || nonce === 0) return;
    rotateShortWay(c, SIDE_AZIMUTH[panel.side], panel.group === 'roof' ? 0.95 : 1.3);
    // panelId is intentionally read from the latest render only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  useEffect(() => {
    const c = controls.current;
    if (!c || camera.nonce === 0) return;
    const p = PRESETS[camera.preset];
    rotateShortWay(c, p.azimuth, p.polar);
  }, [camera, controls]);
  return null;
}

/** Re-frames the product when the canvas changes size (layout switches, PiP, rotation). */
function FitOnResize({ refit }: { refit: () => void }) {
  const size = useThree((s) => s.size);
  useEffect(() => {
    const t = setTimeout(refit, 60);
    return () => clearTimeout(t);
  }, [size.width, size.height, refit]);
  return null;
}

/** Registers the snapshot API used by the PDF / cart preview. */
function CaptureBridge({ controls, sphere }: { controls: ControlsRef; sphere: React.RefObject<Sphere | null> }) {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    viewerBridge.register({
      async capture(views, width, height) {
        const c = controls.current;
        const cam = new PerspectiveCamera(30, width / height, 0.1, 200);
        // Frame the product itself, not the user's current zoom, so proofs are
        // consistent: the bounding sphere fills most of the narrower FOV.
        const target = new Vector3();
        let distance = c?.distance ?? 8;
        const s = sphere.current;
        if (s) {
          target.set(0, s.center.y * 0.78, 0);
          const vFov = (cam.fov * Math.PI) / 180;
          const hFov = 2 * Math.atan(Math.tan(vFov / 2) * cam.aspect);
          distance = (s.radius * 0.9) / Math.sin(Math.min(vFov, hFov) / 2);
        } else {
          c?.getTarget(target);
        }
        const prevRatio = gl.getPixelRatio();
        const prevSize = gl.getSize(new Vector2());
        const prevBg = scene.background;
        const out: Partial<Record<ViewName, string>> = {};
        scene.background = STUDIO_BG; // the live canvas is transparent; JPEG needs a backdrop
        gl.setPixelRatio(1);
        gl.setSize(width, height, false);
        for (const v of views) {
          const { azimuth, polar } = VIEW_ANGLES[v];
          const r = distance;
          cam.position.set(
            target.x + r * Math.sin(polar) * Math.sin(azimuth),
            target.y + r * Math.cos(polar),
            target.z + r * Math.sin(polar) * Math.cos(azimuth),
          );
          cam.lookAt(target);
          gl.render(scene, cam);
          out[v] = gl.domElement.toDataURL('image/jpeg', 0.92);
        }
        scene.background = prevBg;
        gl.setPixelRatio(prevRatio);
        gl.setSize(prevSize.x, prevSize.y, false);
        invalidate();
        return out;
      },
    });
    return () => viewerBridge.register(null);
  }, [gl, scene, invalidate, controls, sphere]);
  return null;
}

/** DOM overlay (outside the WebGL canvas) driven by the loader manager. */
function LoadingOverlay() {
  const { active, progress } = useProgress();
  const revealed = useLoadProgress((s) => s.revealed);
  // Feed the first-load preloader (it lives in the main bundle, without drei).
  useEffect(() => {
    if (active) useLoadProgress.getState().setAssets(progress);
  }, [active, progress]);
  useEffect(() => useLoadProgress.getState().markViewerMounted(), []);
  if (!active || !revealed) return null;
  return (
    <div className="viewer-loader" role="status">
      <span className="spinner" />
      <span>Preparing your canopy… {Math.round(progress)}%</span>
    </div>
  );
}

/** Turntable speed (rad/s), and how long it waits after the user takes over. */
const SPIN_SPEED = 0.16;
const RESUME_AFTER_DRAG = 3;
const RESUME_AFTER_CHANGE = 6;

/**
 * Showroom turntable: the product turns slowly and continuously. It stops
 * the moment the user drags or zooms, asks for a view, focuses a panel or
 * edits artwork, and eases back in after a short pause.
 */
function AutoSpin({ controls, ready }: { controls: ControlsRef; ready: () => boolean }) {
  const store = useConfiguratorStore();

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const spin = { speed: 0 };
    let raf = 0;
    let last = 0;
    let held = false; // the user is dragging right now
    let timer = 0;
    let ramp: gsap.core.Tween | null = null;

    const tick = (t: number) => {
      const c = controls.current;
      // Real elapsed time (capped), so slow frames do not slow the turn.
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      if (c && spin.speed > 0 && ready()) {
        // Decreasing azimuth: the camera orbits to the viewer's left, so the
        // tent's front sweeps left-to-right across the screen.
        c.rotate(-spin.speed * dt, 0, false);
        c.update(0); // applies the move and asks the demand-driven canvas for a frame
      }
      raf = requestAnimationFrame(tick);
    };
    const resume = () => {
      ramp?.kill();
      ramp = gsap.to(spin, { speed: SPIN_SPEED, duration: 2, ease: 'power1.in' });
    };
    // Stop at once: a running spin would cut short camera transitions.
    const pause = (seconds: number | null) => {
      ramp?.kill();
      spin.speed = 0;
      window.clearTimeout(timer);
      if (seconds !== null) timer = window.setTimeout(resume, seconds * 1000);
    };

    const onStart = () => {
      held = true;
      pause(null);
    };
    const onEnd = () => {
      held = false;
      pause(RESUME_AFTER_DRAG);
    };
    const onChange = () => {
      if (!held) pause(RESUME_AFTER_CHANGE);
    };

    // Camera controls may mount after this effect; attach once they exist.
    let attached: CameraControls | null = null;
    const attach = () => {
      const c = controls.current;
      if (!c || c === attached) return;
      attached?.removeEventListener('controlstart', onStart);
      attached?.removeEventListener('controlend', onEnd);
      c.addEventListener('controlstart', onStart);
      c.addEventListener('controlend', onEnd);
      attached = c;
    };
    const attachTimer = window.setInterval(attach, 500);
    attach();

    const unsubUi = useUi.subscribe((s, prev) => {
      if (s.camera.nonce !== prev.camera.nonce) onChange();
    });
    const unsubStore = store.subscribe((s, prev) => {
      if (s.focusNonce !== prev.focusNonce || s.config.panels !== prev.config.panels) onChange();
    });

    raf = requestAnimationFrame(tick);
    resume();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.clearInterval(attachTimer);
      ramp?.kill();
      attached?.removeEventListener('controlstart', onStart);
      attached?.removeEventListener('controlend', onEnd);
      unsubUi();
      unsubStore();
    };
  }, [controls, ready, store]);
  return null;
}

/** Hero framing the intro glide ends on. */
const INTRO_FROM = { azimuth: PRESETS.hero.azimuth - 1.25, polar: 0.62, dolly: 1.9 };

export function Viewer3D() {
  const controls = useRef<CameraControls | null>(null);
  const sphereRef = useRef<Sphere | null>(null);
  const product = useConfigurator((s) => s.product);
  const store = useConfiguratorStore();
  /** 'pending' until the preloader lifts, then 'playing', then 'done'. */
  const intro = useRef<'pending' | 'playing' | 'done'>(prefersReducedMotion() ? 'done' : 'pending');

  // Warm the cache for the other sizes once the first model is on screen.
  useEffect(() => {
    const urls = [...new Set(Object.values(product.modelVariants).map((v) => v.url))];
    const id = window.setTimeout(() => urls.forEach((u) => useGLTF.preload(u)), 2500);
    return () => window.clearTimeout(id);
  }, [product]);

  const refit = useCallback(() => {
    const c = controls.current;
    const sphere = sphereRef.current;
    if (!c || !sphere) return;
    // Fit the bounding sphere into the narrower of the two fields of view,
    // so portrait phones, the PiP inset and wide desktops all frame well.
    const cam = c.camera as PerspectiveCamera;
    const vFov = (cam.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * cam.aspect);
    const distance = (sphere.radius * 0.82) / Math.sin(Math.min(vFov, hFov) / 2);
    c.minDistance = sphere.radius * 1.2;
    c.maxDistance = Math.max(distance * 2, sphere.radius * 6);
    if (intro.current === 'playing') return;
    // Model arrived after the reveal (slow network): just frame it.
    if (intro.current === 'pending' && useLoadProgress.getState().revealed) intro.current = 'done';
    if (intro.current === 'pending') {
      // Park the camera high and to the side; the reveal glides it in.
      c.maxDistance = Math.max(c.maxDistance, distance * INTRO_FROM.dolly);
      c.setTarget(0, sphere.center.y * 0.82, 0, false);
      c.rotateTo(INTRO_FROM.azimuth, INTRO_FROM.polar, false);
      c.dollyTo(distance * INTRO_FROM.dolly, false);
      return;
    }
    c.setTarget(0, sphere.center.y * 0.82, 0, true);
    c.dollyTo(distance, true);
  }, []);

  // Cinematic camera glide as the preloader curtain lifts.
  useEffect(() => {
    let tween: gsap.core.Tween | null = null;
    const play = () => {
      const c = controls.current;
      if (intro.current !== 'pending' || !c || !sphereRef.current) return;
      intro.current = 'playing';
      const from = { azimuth: c.azimuthAngle, polar: c.polarAngle, distance: c.distance };
      // Any camera request (preset button, panel focus) takes over from the intro.
      const startPreset = useUi.getState().camera.nonce;
      const startFocus = store.getState().focusNonce;
      const invalidate = () => c.update(0);
      const end = () => {
        intro.current = 'done';
        c.removeEventListener('controlstart', end);
        tween?.kill();
        refit();
      };
      c.addEventListener('controlstart', end); // the user grabbed the camera: hand over
      const cam = c.camera as PerspectiveCamera;
      const vFov = (cam.fov * Math.PI) / 180;
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * cam.aspect);
      const target = (sphereRef.current.radius * 0.82) / Math.sin(Math.min(vFov, hFov) / 2);
      tween = gsap.to(from, {
        azimuth: PRESETS.hero.azimuth,
        polar: PRESETS.hero.polar,
        distance: target,
        duration: 2.4,
        ease: 'power3.inOut',
        onUpdate: () => {
          if (useUi.getState().camera.nonce !== startPreset || store.getState().focusNonce !== startFocus) return end();
          c.rotateTo(from.azimuth, from.polar, false);
          c.dollyTo(from.distance, false);
          invalidate();
        },
        onComplete: end,
      });
    };
    if (useLoadProgress.getState().revealed) play();
    const unsub = useLoadProgress.subscribe((s, prev) => {
      if (s.revealed && !prev.revealed) play();
    });
    return () => {
      unsub();
      tween?.kill();
    };
  }, [refit, store]);


  const frameModel = useCallback(
    (sphere: Sphere) => {
      sphereRef.current = sphere;
      refit();
      useLoadProgress.getState().markReady();
    },
    [refit],
  );

  const spinReady = useCallback(() => intro.current === 'done' && sphereRef.current !== null, []);

  return (
    <>
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        shadows="percentage"
        camera={{ position: [5.5, 3, 7.5], fov: 32, near: 0.1, far: 200 }}
        gl={{ antialias: true, alpha: true, toneMappingExposure: 0.92 }}
        className="viewer-canvas"
      >
        <hemisphereLight args={['#ffffff', '#cfc9bf', 0.3]} />
        <directionalLight
          position={[5, 9, 6]}
          intensity={1.35}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-radius={8}
          shadow-bias={-0.0004}
          shadow-camera-left={-7}
          shadow-camera-right={7}
          shadow-camera-top={7}
          shadow-camera-bottom={-7}
        />
        <directionalLight position={[-6, 4, -5]} intensity={0.3} color="#e8eeff" />
        <Environment resolution={256}>
          {/* Soft studio: large overhead key, two strip lights, warm floor bounce */}
          <Lightformer intensity={1.4} position={[0, 8, 3]} rotation-x={Math.PI / 2} scale={[14, 8, 1]} />
          <Lightformer intensity={0.8} position={[-7, 3, 2]} rotation-y={Math.PI / 2} scale={[12, 2.5, 1]} />
          <Lightformer intensity={0.8} position={[7, 3, -2]} rotation-y={-Math.PI / 2} scale={[12, 2.5, 1]} />
          <Lightformer intensity={0.5} color="#fff3e0" position={[0, -2, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
        </Environment>
        <Suspense fallback={null}>
          <ProductModel onBounds={frameModel} />
        </Suspense>
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.0005, 0]} receiveShadow>
          <circleGeometry args={[9, 64]} />
          <shadowMaterial transparent opacity={0.16} />
        </mesh>
        <ContactShadows position={[0, 0.001, 0]} opacity={0.5} scale={16} blur={2.6} far={5} resolution={512} color="#2b2620" />
        <CameraControls
          ref={controls}
          makeDefault
          maxPolarAngle={Math.PI / 2 - 0.04}
          smoothTime={0.4}
          dollySpeed={0.6}
        />
        <CameraDirector controls={controls} />
        <FitOnResize refit={refit} />
        <CaptureBridge controls={controls} sphere={sphereRef} />
      </Canvas>
      <LoadingOverlay />
      <AutoSpin controls={controls} ready={spinReady} />
    </>
  );
}
