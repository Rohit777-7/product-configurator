import gsap from 'gsap';
import { Box3, Color, Vector2, Vector3, Vector4, type MeshPhysicalMaterial, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { FabricFinish, WeavePattern } from '../../core/types';

/** Uniforms owned by the print atlas: the previous print and the sweep progress. */
export interface TransitionUniforms {
  uPrevMap: { value: Texture };
  uMix: { value: number };
  uSeed: { value: number };
}

const WEAVE_WEIGHTS: Record<WeavePattern, Vector4> = {
  plain: new Vector4(1, 0, 0, 0),
  twill: new Vector4(0, 1, 0, 0),
  basket: new Vector4(0, 0, 1, 0),
  smooth: new Vector4(0, 0, 0, 1),
};

/* -------------------------------------------------------------------------- */
/* GLSL                                                                       */
/* -------------------------------------------------------------------------- */

const VERTEX_HEAD = /* glsl */ `#include <common>
varying vec3 vFabricWorld;`;

const VERTEX_WORLD = /* glsl */ `#include <project_vertex>
vFabricWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`;

const FRAGMENT_HEAD = /* glsl */ `#include <common>
uniform sampler2D uPrevMap;
uniform float uMix;
uniform float uSeed;
uniform vec3 uOrigin;
uniform float uRadius;
uniform vec3 uGlow;
uniform float uWeaveScale;
uniform vec2 uWeaveUv;
uniform float uWeaveStrength;
uniform vec4 uWeaveMix;
uniform float uRim;
varying vec3 vFabricWorld;

float fabricHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

float fabricNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( fabricHash( i ), fabricHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( fabricHash( i + vec2( 0.0, 1.0 ) ), fabricHash( i + vec2( 1.0, 1.0 ) ), u.x ),
    u.y
  );
}

// Cross-section of two interlaced threads: which one is on top is chosen per cell.
float fabricThreads( vec2 f, float warpOnTop ) {
  float weft = sin( PI * f.y );
  float warp = sin( PI * f.x );
  return mix( weft, warp, warpOnTop );
}

// Relief of the textile surface in "thread heights" (0..1).
float fabricHeight( vec2 p ) {
  vec2 c = floor( p );
  vec2 f = fract( p );
  float plain = fabricThreads( f, mod( c.x + c.y, 2.0 ) );
  float twill = fabricThreads( f, step( 1.0, mod( c.x - c.y + 300.0, 3.0 ) ) );
  vec2 cb = floor( c * 0.5 );
  float basket = fabricThreads( f, mod( cb.x + cb.y, 2.0 ) );
  float pebble = fabricNoise( p * 0.35 ) * 0.7 + fabricNoise( p * 1.3 ) * 0.3;
  float h = dot( uWeaveMix, vec4( plain, twill, basket, pebble ) );
  // Slubs: natural thickness variation along each yarn.
  float slub = fabricHash( c ) * 0.25 + fabricNoise( p * vec2( 0.08, 0.6 ) ) * 0.2;
  return h * mix( 0.8 + slub, 1.0, uWeaveMix.w );
}

// Derivative-based bump mapping (Mikkelsen 2010) on a procedural height.
vec3 fabricPerturb( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir ) {
  vec3 sigmaX = normalize( dFdx( surfPos ) );
  vec3 sigmaY = normalize( dFdy( surfPos ) );
  vec3 r1 = cross( sigmaY, surfNorm );
  vec3 r2 = cross( surfNorm, sigmaX );
  float det = dot( sigmaX, r1 ) * faceDir;
  vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
  return normalize( abs( det ) * surfNorm - grad );
}`;

/**
 * Print sampling with a noise-edged sweep from the canopy apex: the new
 * print "washes" over the old one, with a soft light band on the front.
 */
const FRAGMENT_MAP = /* glsl */ `float fabricGlow = 0.0;
float fabricH = 0.64;
float fabricFade = 0.0;
vec2 fabricP = vec2( 0.0 );
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
#ifndef FABRIC_NO_SWEEP
  if ( uMix < 1.0 ) {
    vec4 prevColor = texture2D( uPrevMap, vMapUv );
    float d = distance( vFabricWorld, uOrigin ) / uRadius;
    d += ( fabricNoise( vFabricWorld.xz * 2.4 + vFabricWorld.y * 1.7 + uSeed ) - 0.5 ) * 0.24;
    float edge = uMix * 1.55 - 0.18;
    float reveal = 1.0 - smoothstep( edge - 0.035, edge + 0.035, d );
    sampledDiffuseColor = mix( prevColor, sampledDiffuseColor, reveal );
    fabricGlow = ( 1.0 - smoothstep( 0.0, 0.1, abs( d - edge ) ) ) * sin( PI * uMix );
  }
#endif
  diffuseColor *= sampledDiffuseColor;

  fabricP = vMapUv * uWeaveUv * uWeaveScale;
  vec2 fabricW = fwidth( fabricP );
  // Fade the weave out before it becomes sub-pixel (no moiré at distance).
  fabricFade = 1.0 - smoothstep( 0.22, 0.7, max( fabricW.x, fabricW.y ) );
  fabricH = fabricHeight( fabricP );
  float fabricShade = ( 0.78 + 0.26 * fabricH ) / 0.946;
  diffuseColor.rgb *= mix( 1.0, fabricShade, fabricFade * min( uWeaveStrength, 1.0 ) );
#endif`;

const FRAGMENT_ROUGHNESS = /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor * mix( 1.0, 1.1 - 0.2 * fabricH, fabricFade ), 0.04, 1.0 );`;

const FRAGMENT_NORMAL = /* glsl */ `#include <normal_fragment_maps>
#ifdef USE_MAP
{
  vec3 fabricPos = -vViewPosition;
  // World size of one weave cell, so relief depth is independent of zoom.
  float cellWorld = ( length( dFdx( fabricPos ) ) + length( dFdy( fabricPos ) ) )
    / max( length( dFdx( fabricP ) ) + length( dFdy( fabricP ) ), 1e-5 );
  float hWorld = fabricH * cellWorld * 0.22 * uWeaveStrength * fabricFade;
  normal = fabricPerturb( fabricPos, normal, vec2( dFdx( hWorld ), dFdy( hWorld ) ), faceDirection );
}
#endif`;

const FRAGMENT_EMISSIVE = /* glsl */ `#include <emissivemap_fragment>
{
  float fabricFresnel = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.0 );
  totalEmissiveRadiance += diffuseColor.rgb * fabricFresnel * uRim + uGlow * fabricGlow;
}`;

/* -------------------------------------------------------------------------- */

/**
 * The printed textile surface: procedural weave relief, thread-level
 * shading and roughness, a fresnel rim, and the animated print transition.
 * One instance is shared by every mesh that uses the print material.
 */
export class FabricSurface {
  readonly uniforms;
  private materials: MeshPhysicalMaterial[] = [];
  private finish: FabricFinish | null = null;
  private timeline: gsap.core.Timeline | null = null;

  constructor(transition: TransitionUniforms) {
    this.uniforms = {
      ...transition,
      uOrigin: { value: new Vector3(0, 3, 0) },
      uRadius: { value: 4 },
      uGlow: { value: new Color('#fff4e2').multiplyScalar(0.9) },
      uWeaveScale: { value: 900 },
      uWeaveStrength: { value: 0.5 },
      uWeaveMix: { value: WEAVE_WEIGHTS.plain.clone() },
      uRim: { value: 0.12 },
    };
  }

  /**
   * Extend a material with the textile shader. Materials that are not
   * mapped to the print atlas (e.g. generated side walls) opt out of the
   * print sweep but still follow the selected finish.
   *
   * `weaveUv` scales this material's map UVs into atlas units, so a wall
   * printed from its own texture keeps the canopy's thread size. It is a
   * per-material uniform: every material still shares one shader program.
   */
  attach(material: MeshPhysicalMaterial, { sweep = true, weaveUv = new Vector2(1, 1) } = {}) {
    this.materials.push(material);
    if (this.finish) Object.assign(material, pbrOf(this.finish));
    if (!sweep) material.defines = { ...material.defines, FABRIC_NO_SWEEP: '' };
    const own = { uWeaveUv: { value: weaveUv } };
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, this.uniforms, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', VERTEX_HEAD)
        .replace('#include <project_vertex>', VERTEX_WORLD);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FRAGMENT_HEAD)
        .replace('#include <map_fragment>', FRAGMENT_MAP)
        .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGHNESS)
        .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
        .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE);
    };
    material.customProgramCacheKey = () => (sweep ? 'fabric-surface-v2' : 'fabric-surface-v2-nosweep');
  }

  detach(material: MeshPhysicalMaterial) {
    this.materials = this.materials.filter((m) => m !== material);
  }

  /** Centre the print sweep on the canopy apex. */
  setBounds(box: Box3) {
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    this.uniforms.uOrigin.value.set(center.x, box.max.y, center.z);
    this.uniforms.uRadius.value = Math.max(size.x, size.z) * 0.72;
  }

  /**
   * Switch the textile. The PBR response glides to the new values while
   * the weave relaxes, changes pattern and tightens again.
   */
  setFinish(next: FabricFinish, onFrame: () => void, animate = true) {
    if (next === this.finish) return;
    const u = this.uniforms;
    const pbr = pbrOf(next);
    const weave = WEAVE_WEIGHTS[next.weave];
    this.timeline?.kill();

    if (!animate || !this.finish || prefersReducedMotion()) {
      for (const m of this.materials) Object.assign(m, pbr);
      u.uWeaveMix.value.copy(weave);
      u.uWeaveScale.value = next.weaveScale;
      u.uWeaveStrength.value = next.weaveStrength;
      u.uRim.value = next.rim;
      this.finish = next;
      onFrame();
      return;
    }

    this.finish = next;
    const tl = gsap.timeline({ onUpdate: onFrame, onComplete: onFrame });
    tl.to(this.materials, { ...pbr, duration: 0.9, ease: 'power2.inOut' }, 0)
      .to(u.uRim, { value: next.rim, duration: 0.9, ease: 'power2.inOut' }, 0)
      .to(u.uWeaveStrength, { value: 0, duration: 0.3, ease: 'power2.in' }, 0)
      .add(() => {
        u.uWeaveMix.value.copy(weave);
        u.uWeaveScale.value = next.weaveScale;
      }, 0.3)
      .to(u.uWeaveStrength, { value: next.weaveStrength, duration: 0.6, ease: 'power3.out' }, 0.3);
    this.timeline = tl;
  }

  dispose() {
    this.timeline?.kill();
  }
}

/**
 * PBR parameters of a finish. Sheen / clearcoat stay above zero so every
 * finish shares one shader program (no recompilation hitch on switching).
 */
function pbrOf(f: FabricFinish) {
  return {
    roughness: f.roughness,
    sheen: Math.max(f.sheen, 1e-3),
    sheenRoughness: f.sheenRoughness,
    clearcoat: Math.max(f.clearcoat, 1e-3),
    clearcoatRoughness: f.clearcoatRoughness,
    envMapIntensity: f.envMapIntensity,
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
