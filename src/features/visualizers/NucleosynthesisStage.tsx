import {
  Component,
  memo,
  type MutableRefObject,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { ensureVibrantRgb, type Rgb } from '@/utils/edgeLight';
import { LYRIC_LOOKAHEAD_MS } from '@/utils/lyricTimeline';
import {
  buildNucleosynthesisTimeline,
  DEV_HINDI_PREVIEW_TIMELINE,
  evaluateNucleosynthesisTimeline,
  getSpectralEmissionRgb,
  type NucleoSegment,
  type NucleoWord,
  STANDBY_NUCLEO_TIMELINE,
  type WordLifePhase,
} from '@/utils/nucleosynthesis';
import { getLiveProgressMs } from '@/utils/playbackClock';
import { hexToRgb } from '@/utils/starBeat';

const MAX_SHELLS = 7;
const MAX_ELECTRONS = 118;
const TRAIL_SEGMENTS = 16;
const ORBIT_RING_SEGMENTS = 84;

interface LiveNucleoState {
  word: NucleoWord | null;
  wordIndex: number;
  phase: WordLifePhase;
  forgeProgress: number;
  liveProgress: number;
  decayProgress: number;
  effectiveMs: number;
  shockRadius: number;
  shockStrength: number;
  downbeatShimmer: number;
  wordPulse: number;
  beatPulse: number;
  bass: number;
  energy: number;
  isLiveAudio: boolean;
  /** Song-driven vibrant primary RGB (0..1) */
  primary: [number, number, number];
  targetPrimary: [number, number, number];
  /** Song-driven vibrant accent RGB (0..1) */
  accent: [number, number, number];
  targetAccent: [number, number, number];
  /** Active element spectral emission blended with song palette (0..1) */
  spectral: [number, number, number];
  targetSpectral: [number, number, number];
  activeRatio: number;
  bloomAllowed: boolean;
  lastWordTriggerId: number;
  resetGeneration: number;
}

function rgb255ToUnit(rgb: Rgb): [number, number, number] {
  return [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isDevHindiPreviewEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const metaEnv = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
  if (!metaEnv?.DEV) return false;
  try {
    return new URLSearchParams(window.location.search).get('nucleoPreview') === 'hindi';
  } catch {
    return false;
  }
}

class BloomErrorBoundary extends Component<
  { children: ReactNode; onFail: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(): void {
    this.props.onFail();
  }
  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const BACKDROP_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform float uTime;
  uniform float uAspect;
  uniform float uBass;
  uniform float uBeatPulse;
  uniform float uWordPulse;
  uniform float uShockRadius;
  uniform float uShockStrength;
  uniform float uDownbeatShimmer;
  uniform float uReducedMotion;
  uniform vec3 uPrimary;
  uniform vec3 uAccent;
  uniform vec3 uSpectral;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  float starLayer(vec2 uv, float scale, float density) {
    vec2 gv = fract(uv * scale) - 0.5;
    vec2 id = floor(uv * scale);
    float n = hash(id);
    float thresh = smoothstep(density, 1.0, n);
    vec2 off = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.68;
    vec2 p = gv - off;
    float d = length(p);
    float core = smoothstep(0.058, 0.0, d) * thresh;
    float spike =
      (exp(-abs(p.x) * 65.0) * exp(-abs(p.y) * 14.0) +
        exp(-abs(p.y) * 65.0) * exp(-abs(p.x) * 14.0)) *
      thresh * 0.28;
    float twinkle = 0.72 + 0.28 * sin(uTime * (0.85 + n * 1.65) + n * 31.4);
    return (core + spike) * twinkle;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
    float dist = max(length(centered), 0.0001);
    vec2 dir = centered / dist;

    // Gravitational shockwave warp (disabled under reduced motion)
    float lensBand = exp(-pow((dist - uShockRadius) * 28.0, 2.0));
    float lensOffset = lensBand * uShockStrength * (1.0 - uReducedMotion) * 0.036;
    vec2 warped = centered - dir * lensOffset;

    float slowT = uTime * (uReducedMotion > 0.5 ? 0.015 : 0.068);
    float n1 = fbm(warped * 1.55 + vec2(slowT, -slowT * 0.55));
    float n2 = fbm(warped * 2.95 - vec2(slowT * 0.65, slowT * 0.35) + n1 * 1.45);
    float ridge = pow(smoothstep(0.36, 0.92, n2), 1.65);
    float wisp = pow(smoothstep(0.50, 0.95, n1 * n2 * 1.72), 1.25);

    // Rich James Webb deep obsidian void
    vec3 voidBase = vec3(0.0045, 0.0030, 0.0130);
    vec3 nebPrimary = mix(uPrimary, uSpectral, 0.34);
    vec3 nebAccent = mix(uAccent, uPrimary, 0.22);

    vec3 col = voidBase;
    float nebMask = exp(-dist * 1.26);
    float dustCarve = mix(1.0, 0.62, smoothstep(0.52, 0.82, n1) * nebMask);
    vec3 nebCol =
      mix(nebPrimary, nebAccent, n1) * ridge * nebMask * (0.28 + 0.16 * uBass + 0.10 * uBeatPulse) +
      mix(nebAccent, vec3(0.86, 0.92, 1.0), 0.18) * wisp * nebMask * (0.16 + 0.10 * uBass);
    col += nebCol * dustCarve;

    // Subtle crisp warm-white stellar core glow pulsing gently on beats
    float innerCore = exp(-dist * 2.95);
    float coreEnergy = 0.075 + 0.065 * uWordPulse + 0.06 * uBeatPulse + 0.04 * uBass;
    col += mix(uSpectral, vec3(1.0, 0.96, 0.90), 0.52) * innerCore * coreEnergy;

    // Multi-depth pinpoint starfield bent by the gravitational shockwave
    float s1 = starLayer(warped + vec2(slowT * 0.045, 0.0), 15.0, 0.925);
    float s2 = starLayer(warped - vec2(0.0, slowT * 0.035), 26.0, 0.958);
    float s3 = starLayer(warped + vec2(-slowT * 0.02, slowT * 0.02), 38.0, 0.972);
    vec3 starTint = mix(vec3(0.86, 0.91, 1.0), uAccent, 0.18);
    col += starTint * (s1 * 0.48 + s2 * 0.30 + s3 * 0.22);

    // Razor-thin glowing plasma shockwave ring with gentle chromatic dispersion & downbeat shimmer
    float activeShock = uShockStrength * (1.0 - uReducedMotion);
    if (activeShock > 0.002) {
      float disp = 0.007 + uDownbeatShimmer * 0.0055;
      float rRing = exp(-pow((dist - (uShockRadius + disp)) * 64.0, 2.0));
      float gRing = exp(-pow((dist - uShockRadius) * 64.0, 2.0));
      float bRing = exp(-pow((dist - (uShockRadius - disp)) * 64.0, 2.0));
      float trailingGlow = exp(-pow((dist - uShockRadius) * 24.0, 2.0)) * 0.22;

      float angle = atan(centered.y, centered.x);
      float shimmerWave = 0.55 + 0.45 * sin(angle * 7.0 + uTime * 6.5) * cos(angle * 11.0 - uTime * 4.2);
      float shimmerFilament = exp(-pow((dist - (uShockRadius - 0.003)) * 88.0, 2.0));
      float plasmaBoost = uDownbeatShimmer * (0.45 + 0.55 * shimmerWave);
      vec3 shimmerCol = mix(uAccent, vec3(0.95, 0.98, 1.0), 0.62);

      vec3 ringCore = vec3(rRing, gRing, bRing);
      vec3 ringColor = mix(uSpectral, uAccent, 0.35);
      vec3 warmRim = mix(ringColor, vec3(1.0, 0.97, 0.94), 0.55);
      col += ringCore * warmRim * activeShock * (0.85 + plasmaBoost * 0.35);
      col += shimmerCol * shimmerFilament * activeShock * plasmaBoost * 0.95;
      col += ringColor * trailingGlow * activeShock * (0.72 + uDownbeatShimmer * 0.28);
    }

    // High-contrast deep-space vignette keeping outer rim obsidian
    float vig = 1.0 - smoothstep(0.24, 1.04, dist);
    col *= (0.05 + 0.95 * vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const PARTICLE_VERTEX = /* glsl */ `
  attribute float aAngle;
  attribute float aStartRadius;
  attribute float aStartZ;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aNucleusPos;
  attribute vec3 aBurstDir;

  uniform float uTime;
  uniform float uPhase; // 0=gap, 1=forge, 2=live, 3=decay
  uniform float uForge;
  uniform float uLive;
  uniform float uDecay;
  uniform float uBass;
  uniform float uBeatPulse;
  uniform float uWordPulse;
  uniform float uActiveRatio;
  uniform float uReducedMotion;
  uniform float uPixelRatio;
  uniform vec3 uPrimary;
  uniform vec3 uAccent;
  uniform vec3 uSpectral;

  varying float vAlpha;
  varying vec3 vColor;
  varying float vHot;

  void main() {
    if (aSeed > uActiveRatio) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = uSpectral;
      vHot = 0.0;
      return;
    }

    vec3 pos = aNucleusPos;
    float alpha = 0.0;
    float hot = 0.0;
    float sizeScale = 1.0;

    if (uReducedMotion > 0.5) {
      float drift = sin(uTime * 0.55 + aSeed * 19.0) * 0.07;
      pos = aNucleusPos * 1.14 + vec3(cos(aAngle) * 0.34, sin(aAngle) * 0.24 + drift, aStartZ * 0.20);
      if (uPhase > 0.5 && uPhase < 1.5) alpha = uForge * 0.42;
      else if (uPhase >= 1.5 && uPhase < 2.5) alpha = 0.42;
      else if (uPhase >= 2.5) alpha = (1.0 - uDecay) * 0.42;
      else alpha = 0.12;
      hot = 0.15;
    } else if (uPhase > 0.5 && uPhase < 1.5) {
      // FORGE: smooth logarithmic spiral inward arriving at nucleus right at uForge=1
      float p = clamp(uForge, 0.0, 1.0);
      float eased = 1.0 - pow(1.0 - p, 2.55);
      float rem = 1.0 - eased;
      float swirl = aAngle + rem * rem * (4.4 + aSpeed * 4.8);
      float rad = aStartRadius * pow(rem, 1.24);
      float zOff = aStartZ * rem;
      vec3 spiralPos = vec3(cos(swirl) * rad, sin(swirl) * rad * 0.66, zOff);
      pos = mix(spiralPos, aNucleusPos, eased);
      pos *= 1.0 - smoothstep(0.84, 1.0, p) * 0.05;
      alpha = smoothstep(0.0, 0.24, p) * (0.38 + 0.58 * eased);
      hot = smoothstep(0.58, 1.0, p) * 0.92;
      sizeScale = 0.8 + 0.62 * (1.0 - rem);
    } else if (uPhase >= 1.5 && uPhase < 2.5) {
      // LIVE: shimmering corona breathing smoothly with beat & bass
      float orbitT = uTime * (0.48 + aSpeed * 0.82) + aAngle;
      float coronaR = 0.22 + fract(aSeed * 7.31) * 0.52;
      float breathe = 1.0 + uBass * 0.28 + uBeatPulse * 0.22 + uWordPulse * 0.16;
      pos = aNucleusPos + vec3(
        cos(orbitT) * coronaR * 1.48,
        sin(orbitT * 1.12) * coronaR * 0.78,
        sin(orbitT * 0.68 + aSeed * 12.0) * 0.34
      ) * breathe;
      alpha = 0.34 + 0.44 * fract(aSeed * 13.7);
      hot = 0.24 + 0.32 * uWordPulse + 0.22 * uBeatPulse;
      sizeScale = 0.72 + 0.42 * uBass + 0.24 * uBeatPulse;
    } else if (uPhase >= 2.5) {
      // DECAY: shatter radially outward into deep space
      float p = clamp(uDecay, 0.0, 1.0);
      float eased = 1.0 - pow(1.0 - p, 1.75);
      float swirl = uTime * 0.35 + aSeed * 18.0;
      vec3 curl = vec3(-aBurstDir.y, aBurstDir.x, sin(swirl) * 0.42) * p * 0.72;
      float burstBoost = 1.0 + uBeatPulse * 0.28;
      pos = aNucleusPos + (aBurstDir * (1.1 + aStartRadius * 0.66) * burstBoost + curl) * eased;
      alpha = (1.0 - smoothstep(0.18, 1.0, p)) * 0.82;
      hot = (1.0 - p) * 0.65;
      sizeScale = 0.96 + p * 0.48;
    } else {
      // GAP: calm drifting nebula stardust
      float driftT = uTime * (0.12 + aSpeed * 0.11) + aAngle;
      pos = vec3(
        cos(driftT) * aStartRadius * 0.88,
        sin(driftT * 0.80) * aStartRadius * 0.56,
        aStartZ * 0.85
      );
      alpha = 0.14 + 0.12 * sin(uTime * 0.8 + aSeed * 25.0);
      hot = 0.08;
      sizeScale = 0.74;
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float distScale = 16.0 / max(-mvPos.z, 1.5);
    gl_PointSize = clamp(aSize * sizeScale * distScale * uPixelRatio, 1.0, 30.0);

    float sel = fract(aSeed * 5.73);
    vec3 baseCol = sel < 0.45 ? uSpectral : (sel < 0.75 ? uPrimary : uAccent);
    vColor = mix(baseCol, vec3(1.0, 0.97, 0.94), clamp(hot * 0.78, 0.0, 0.88));
    vAlpha = clamp(alpha, 0.0, 1.0);
    vHot = hot;
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vHot;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.06, d);
    float core = smoothstep(0.20, 0.0, d);
    vec3 col = vColor * (0.72 + core * (0.95 + vHot * 0.78));
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

function StellarCoreBackdrop({
  liveRef,
  reducedMotion,
}: {
  liveRef: MutableRefObject<LiveNucleoState>;
  reducedMotion: boolean;
}) {
  const { size } = useThree();
  const matRef = useRef<THREE.ShaderMaterial | null>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAspect: { value: 16 / 9 },
      uBass: { value: 0 },
      uBeatPulse: { value: 0 },
      uWordPulse: { value: 0 },
      uShockRadius: { value: 0 },
      uShockStrength: { value: 0 },
      uDownbeatShimmer: { value: 0 },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
      uPrimary: { value: new THREE.Color(0.28, 0.54, 0.98) },
      uAccent: { value: new THREE.Color(0.92, 0.42, 0.72) },
      uSpectral: { value: new THREE.Color(0.26, 0.82, 1.0) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      geo.dispose();
      mat?.dispose();
    };
  }, [geo]);

  useFrame((state) => {
    const mat = matRef.current;
    if (!mat) return;
    const live = liveRef.current;
    mat.uniforms.uTime.value = state.clock.elapsedTime;
    mat.uniforms.uAspect.value = size.width / Math.max(1, size.height);
    mat.uniforms.uBass.value = live.bass;
    mat.uniforms.uBeatPulse.value = live.beatPulse;
    mat.uniforms.uWordPulse.value = live.wordPulse;
    mat.uniforms.uShockRadius.value = live.shockRadius;
    mat.uniforms.uShockStrength.value = live.shockStrength;
    mat.uniforms.uDownbeatShimmer.value = live.downbeatShimmer;
    mat.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
    mat.uniforms.uPrimary.value.setRGB(live.primary[0], live.primary[1], live.primary[2]);
    mat.uniforms.uAccent.value.setRGB(live.accent[0], live.accent[1], live.accent[2]);
    mat.uniforms.uSpectral.value.setRGB(live.spectral[0], live.spectral[1], live.spectral[2]);
  });

  return (
    <mesh geometry={geo} frustumCulled={false} renderOrder={-10}>
      <shaderMaterial
        ref={matRef}
        vertexShader={BACKDROP_VERTEX}
        fragmentShader={BACKDROP_FRAGMENT}
        uniforms={uniforms}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  );
}

function StellarForgeParticles({
  liveRef,
  maxParticles,
  reducedMotion,
}: {
  liveRef: MutableRefObject<LiveNucleoState>;
  maxParticles: number;
  reducedMotion: boolean;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const { gl } = useThree();

  const geometry = useMemo(() => {
    const rng = seededRand(0x51a7f09e);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(maxParticles * 3);
    const angle = new Float32Array(maxParticles);
    const startRadius = new Float32Array(maxParticles);
    const startZ = new Float32Array(maxParticles);
    const speed = new Float32Array(maxParticles);
    const size = new Float32Array(maxParticles);
    const seed = new Float32Array(maxParticles);
    const nucleusPos = new Float32Array(maxParticles * 3);
    const burstDir = new Float32Array(maxParticles * 3);

    for (let i = 0; i < maxParticles; i++) {
      const a = rng() * Math.PI * 2;
      const r = 2.2 + Math.pow(rng(), 0.72) * 4.8;
      const z = (rng() - 0.5) * 3.8;
      angle[i] = a;
      startRadius[i] = r;
      startZ[i] = z;
      speed[i] = 0.45 + rng() * 1.1;
      size[i] = 0.6 + Math.pow(rng(), 2.15) * 2.0;
      seed[i] = i / Math.max(1, maxParticles);

      const nx = (rng() - 0.5) * 3.6;
      const ny = (rng() - 0.5) * 0.86;
      const nz = (rng() - 0.5) * 0.36;
      nucleusPos[i * 3] = nx;
      nucleusPos[i * 3 + 1] = ny;
      nucleusPos[i * 3 + 2] = nz;

      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      burstDir[i * 3] = Math.sin(phi) * Math.cos(theta) * 1.22;
      burstDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * 0.90;
      burstDir[i * 3 + 2] = Math.cos(phi) * 0.82;

      pos[i * 3] = nx;
      pos[i * 3 + 1] = ny;
      pos[i * 3 + 2] = nz;
    }

    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));
    g.setAttribute('aStartRadius', new THREE.BufferAttribute(startRadius, 1));
    g.setAttribute('aStartZ', new THREE.BufferAttribute(startZ, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aNucleusPos', new THREE.BufferAttribute(nucleusPos, 3));
    g.setAttribute('aBurstDir', new THREE.BufferAttribute(burstDir, 3));
    return g;
  }, [maxParticles]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPhase: { value: 0 },
      uForge: { value: 0 },
      uLive: { value: 0 },
      uDecay: { value: 0 },
      uBass: { value: 0 },
      uBeatPulse: { value: 0 },
      uWordPulse: { value: 0 },
      uActiveRatio: { value: 1 },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uPrimary: { value: new THREE.Color(0.28, 0.54, 0.98) },
      uAccent: { value: new THREE.Color(0.92, 0.42, 0.72) },
      uSpectral: { value: new THREE.Color(0.32, 0.82, 1.0) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      geometry.dispose();
      mat?.dispose();
    };
  }, [geometry]);

  useFrame((state) => {
    const mat = matRef.current;
    if (!mat) return;
    const live = liveRef.current;
    const phaseCode =
      live.phase === 'forge' ? 1 : live.phase === 'live' ? 2 : live.phase === 'decay' ? 3 : 0;

    mat.uniforms.uTime.value = state.clock.elapsedTime;
    mat.uniforms.uPhase.value = phaseCode;
    mat.uniforms.uForge.value = live.forgeProgress;
    mat.uniforms.uLive.value = live.liveProgress;
    mat.uniforms.uDecay.value = live.decayProgress;
    mat.uniforms.uBass.value = live.bass;
    mat.uniforms.uBeatPulse.value = live.beatPulse;
    mat.uniforms.uWordPulse.value = live.wordPulse;
    mat.uniforms.uActiveRatio.value = live.activeRatio;
    mat.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;
    mat.uniforms.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2);
    mat.uniforms.uPrimary.value.setRGB(live.primary[0], live.primary[1], live.primary[2]);
    mat.uniforms.uAccent.value.setRGB(live.accent[0], live.accent[1], live.accent[2]);
    mat.uniforms.uSpectral.value.setRGB(live.spectral[0], live.spectral[1], live.spectral[2]);
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={2}>
      <shaderMaterial
        ref={matRef}
        vertexShader={PARTICLE_VERTEX}
        fragmentShader={PARTICLE_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

interface ShellSpec {
  rx: number;
  ry: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  speed: number;
  count: number;
}

const DEFAULT_FALLBACK_SHELLS = [2, 6];

/**
 * Tightly framed open 3D ellipses strictly clamped away from edge-on angles
 * so orbits never collapse into vertical/diagonal straight glitch lines.
 */
function computeShellSpecs(shells: number[]): ShellSpec[] {
  const n = Math.min(MAX_SHELLS, Math.max(1, shells.length));
  const out: ShellSpec[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const rx = 1.50 + t * 1.15;
    const ry = 0.86 + t * 0.64;
    const rotX = clamp((i % 2 === 0 ? 1 : -1) * (0.28 + t * 0.28), -0.56, 0.56);
    const rotY = clamp((i % 2 === 0 ? -1 : 1) * (0.14 + t * 0.16), -0.32, 0.32);
    const rotZ = (i * Math.PI) / Math.max(2, n) - 0.38;
    out.push({
      rx,
      ry,
      rotX,
      rotY,
      rotZ,
      speed: (i % 2 === 0 ? 1 : -1) * (1.08 - t * 0.46),
      count: shells[i] ?? 1,
    });
  }
  return out;
}

/**
 * Apply Euler rotation in Three.js default 'XYZ' order (X then Y then Z) so
 * electron heads & curved arcs stay 100% locked onto the orbital ellipse.
 */
function rotatePointXYZ(
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotY: number,
  rotZ: number,
  out: THREE.Vector3
): void {
  // Rz * Ry * Rx * v  === THREE.Object3D rotation order 'XYZ'
  const cx = Math.cos(rotX);
  const sx = Math.sin(rotX);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  const x1 = x;

  const cy = Math.cos(rotY);
  const sy = Math.sin(rotY);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  const cz = Math.cos(rotZ);
  const sz = Math.sin(rotZ);
  out.x = x2 * cz - y2 * sz;
  out.y = x2 * sz + y2 * cz;
  out.z = z2;
}

/** Tapered alpha curve: 0 -> smooth peak near head -> 0 at tail tip (no rigid laser stick). */
function trailTaperAlpha(t: number): number {
  const headRamp = Math.min(1, t / 0.16);
  const tailFade = Math.pow(Math.max(0, 1 - t), 1.55);
  return headRamp * tailFade;
}

const ELECTRON_HEAD_VERTEX = /* glsl */ `
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uSize;
  varying vec3 vColor;

  void main() {
    vColor = color;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float distScale = 10.0 / max(-mvPos.z, 1.8);
    gl_PointSize = clamp(uSize * distScale * uPixelRatio, 4.0, 40.0);
  }
`;

const ELECTRON_HEAD_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float halo = exp(-d * d * 18.0);
    float core = smoothstep(0.18, 0.0, d);
    float alpha = clamp(halo * 0.92 + core, 0.0, 1.0);
    vec3 col = vColor * (0.86 + core * 1.12);
    gl_FragColor = vec4(col, alpha);
  }
`;

function RealShellElectronRig({
  liveRef,
  reducedMotion,
}: {
  liveRef: MutableRefObject<LiveNucleoState>;
  reducedMotion: boolean;
}) {
  const { gl } = useThree();
  const ringRefs = useRef<Array<THREE.LineLoop | null>>([]);
  const tempVecA = useMemo(() => new THREE.Vector3(), []);
  const tempVecB = useMemo(() => new THREE.Vector3(), []);
  const spinPhaseRef = useRef(0);
  const rollPhaseRef = useRef(0);
  const prevWordIdRef = useRef(-999);
  const lastResetGenRef = useRef(-1);
  const trailFadeRef = useRef(1);
  const shellsRef = useRef<ShellSpec[]>(computeShellSpecs(DEFAULT_FALLBACK_SHELLS));

  const unitRingGeo = useMemo(() => {
    const pts = new Float32Array(ORBIT_RING_SEGMENTS * 3);
    for (let i = 0; i < ORBIT_RING_SEGMENTS; i++) {
      const a = (i / ORBIT_RING_SEGMENTS) * Math.PI * 2;
      pts[i * 3] = Math.cos(a);
      pts[i * 3 + 1] = Math.sin(a);
      pts[i * 3 + 2] = 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    return g;
  }, []);

  const headGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX_ELECTRONS * 3);
    const col = new Float32Array(MAX_ELECTRONS * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);

  const trailGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const maxVerts = MAX_ELECTRONS * TRAIL_SEGMENTS * 2;
    const pos = new Float32Array(maxVerts * 3);
    const col = new Float32Array(maxVerts * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);

  const headMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ELECTRON_HEAD_VERTEX,
        fragmentShader: ELECTRON_HEAD_FRAGMENT,
        uniforms: {
          uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
          uSize: { value: 15.0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const trailMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  );

  const ringMats = useMemo(
    () =>
      Array.from(
        { length: MAX_SHELLS },
        () =>
          new THREE.LineBasicMaterial({
            color: new THREE.Color(0.55, 0.82, 1.0),
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
      ),
    []
  );

  useEffect(() => {
    return () => {
      unitRingGeo.dispose();
      headGeo.dispose();
      trailGeo.dispose();
      headMat.dispose();
      trailMat.dispose();
      ringMats.forEach((m) => m.dispose());
    };
  }, [unitRingGeo, headGeo, trailGeo, headMat, trailMat, ringMats]);

  useFrame((_, rawDelta) => {
    const live = liveRef.current;
    // Clamp large jumps on seek / tab restore so orbital motion never snaps into straight streaks
    const isJump =
      !Number.isFinite(rawDelta) ||
      rawDelta > 0.05 ||
      live.resetGeneration !== lastResetGenRef.current;
    const dt = isJump ? 0 : clamp(rawDelta, 0.001, 0.033);
    if (isJump) {
      lastResetGenRef.current = live.resetGeneration;
      trailFadeRef.current = 0;
    } else {
      trailFadeRef.current += (1 - trailFadeRef.current) * (1 - Math.exp(-dt * 10));
    }

    if (live.wordIndex !== prevWordIdRef.current) {
      prevWordIdRef.current = live.wordIndex;
      const realShells = live.word?.primaryElement?.shells;
      shellsRef.current = computeShellSpecs(
        realShells && realShells.length > 0 ? realShells : DEFAULT_FALLBACK_SHELLS
      );
    }

    const specs = shellsRef.current;
    const speedFactor = reducedMotion
      ? 0.20
      : 0.92 + live.bass * 0.95 + live.beatPulse * 0.58 + live.wordPulse * 0.45;
    spinPhaseRef.current += clamp(dt * speedFactor, 0, 0.045);
    if (!reducedMotion) {
      rollPhaseRef.current += clamp(dt * 0.08, 0, 0.006);
    }

    let radiusScale = 1;
    let visAlpha = 0;
    if (live.phase === 'forge') {
      const p = clamp(live.forgeProgress, 0, 1);
      radiusScale = 0.42 + (1 - Math.pow(1 - p, 2.2)) * 0.58;
      visAlpha = p * 0.95;
    } else if (live.phase === 'live') {
      radiusScale = 1.0 + live.bass * 0.05 + live.beatPulse * 0.04 + live.wordPulse * 0.03;
      visAlpha = 1.0;
    } else if (live.phase === 'decay') {
      const p = clamp(live.decayProgress, 0, 1);
      radiusScale = 1.0 + p * 0.24;
      visAlpha = 1.0 - p;
    } else {
      radiusScale = 1.06;
      visAlpha = 0.20;
    }
    radiusScale = clamp(radiusScale, 0.38, 1.24);

    const sR = live.spectral[0];
    const sG = live.spectral[1];
    const sB = live.spectral[2];
    const aR = live.accent[0];
    const aG = live.accent[1];
    const aB = live.accent[2];

    const headPosArr = (headGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const headColArr = (headGeo.attributes.color as THREE.BufferAttribute).array as Float32Array;
    const trailPosArr = (trailGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const trailColArr = (trailGeo.attributes.color as THREE.BufferAttribute).array as Float32Array;

    let eCount = 0;
    let tVert = 0;

    for (let s = 0; s < MAX_SHELLS; s++) {
      const ringObj = ringRefs.current[s];
      const ringMat = ringMats[s];
      if (s >= specs.length) {
        if (ringObj) ringObj.visible = false;
        continue;
      }

      const spec = specs[s];
      // Strictly clamped inclinations — NEVER drift edge-on! Only gentle wobble + in-plane roll
      const wobbleX = reducedMotion ? 0 : Math.sin(rollPhaseRef.current * 1.4 + s * 1.1) * 0.07;
      const wobbleY = reducedMotion ? 0 : Math.cos(rollPhaseRef.current * 1.1 + s * 1.7) * 0.10;
      const rotX = clamp(spec.rotX + wobbleX, -0.58, 0.58);
      const rotY = clamp(spec.rotY + wobbleY, -0.36, 0.36);
      const rotZ = spec.rotZ + (reducedMotion ? 0 : rollPhaseRef.current * (s % 2 === 0 ? 1 : -1));

      const rx = spec.rx * radiusScale;
      const ry = spec.ry * radiusScale;

      if (ringObj) {
        ringObj.visible = visAlpha > 0.01;
        ringObj.rotation.order = 'XYZ';
        ringObj.scale.set(rx, ry, 1);
        ringObj.rotation.set(rotX, rotY, rotZ);
      }
      if (ringMat) {
        const mixT = specs.length === 1 ? 0 : s / (specs.length - 1);
        ringMat.color.setRGB(
          sR + (aR - sR) * mixT,
          sG + (aG - sG) * mixT,
          sB + (aB - sB) * mixT
        );
        ringMat.opacity = visAlpha * (0.12 + (s === specs.length - 1 ? 0.07 : 0));
      }

      const activeTrailSegs = spec.count > 18 ? 10 : TRAIL_SEGMENTS;
      const trailArcRad = spec.count > 18 ? 0.52 : 0.96;
      const dirSign = spec.speed >= 0 ? 1 : -1;
      const shellMix = specs.length === 1 ? 0 : s / (specs.length - 1);
      const cr = sR + (aR - sR) * shellMix;
      const cg = sG + (aG - sG) * shellMix;
      const cb = sB + (aB - sB) * shellMix;

      for (let e = 0; e < spec.count && eCount < MAX_ELECTRONS; e++) {
        const baseTheta =
          (e / spec.count) * Math.PI * 2 + spinPhaseRef.current * spec.speed + s * 0.9;

        rotatePointXYZ(
          Math.cos(baseTheta) * rx,
          Math.sin(baseTheta) * ry,
          0,
          rotX,
          rotY,
          rotZ,
          tempVecA
        );
        headPosArr[eCount * 3] = tempVecA.x;
        headPosArr[eCount * 3 + 1] = tempVecA.y;
        headPosArr[eCount * 3 + 2] = tempVecA.z;

        const headGlow = visAlpha * (1.1 + live.bass * 0.3 + live.beatPulse * 0.25 + live.wordPulse * 0.22);
        headColArr[eCount * 3] = (cr * 0.56 + 0.52) * headGlow;
        headColArr[eCount * 3 + 1] = (cg * 0.56 + 0.52) * headGlow;
        headColArr[eCount * 3 + 2] = (cb * 0.56 + 0.52) * headGlow;
        eCount++;

        for (let seg = 0; seg < activeTrailSegs; seg++) {
          const t0 = seg / activeTrailSegs;
          const t1 = (seg + 1) / activeTrailSegs;
          const a0 = baseTheta - dirSign * t0 * trailArcRad;
          const a1 = baseTheta - dirSign * t1 * trailArcRad;

          rotatePointXYZ(Math.cos(a0) * rx, Math.sin(a0) * ry, 0, rotX, rotY, rotZ, tempVecA);
          rotatePointXYZ(Math.cos(a1) * rx, Math.sin(a1) * ry, 0, rotX, rotY, rotZ, tempVecB);

          if (
            !Number.isFinite(tempVecA.x) ||
            !Number.isFinite(tempVecA.y) ||
            !Number.isFinite(tempVecA.z) ||
            !Number.isFinite(tempVecB.x) ||
            !Number.isFinite(tempVecB.y) ||
            !Number.isFinite(tempVecB.z) ||
            tempVecA.z >= 5.5 ||
            tempVecB.z >= 5.5 ||
            tempVecA.distanceToSquared(tempVecB) >= 0.85
          ) {
            continue;
          }

          // Smooth curved arc fade: 0 -> peak -> 0 (softly fades back in after seek/tab return)
          const trailScale = trailFadeRef.current;
          const fade0 = trailTaperAlpha(t0) * visAlpha * 1.18 * trailScale;
          const fade1 = trailTaperAlpha(t1) * visAlpha * 1.18 * trailScale;
          const hot0 = Math.max(0, 1 - t0 * 1.4) * 0.38;
          const hot1 = Math.max(0, 1 - t1 * 1.4) * 0.38;

          const base0 = tVert * 3;
          trailPosArr[base0] = tempVecA.x;
          trailPosArr[base0 + 1] = tempVecA.y;
          trailPosArr[base0 + 2] = tempVecA.z;
          trailColArr[base0] = (cr + hot0) * fade0;
          trailColArr[base0 + 1] = (cg + hot0) * fade0;
          trailColArr[base0 + 2] = (cb + hot0) * fade0;
          tVert++;

          const base1 = tVert * 3;
          trailPosArr[base1] = tempVecB.x;
          trailPosArr[base1 + 1] = tempVecB.y;
          trailPosArr[base1 + 2] = tempVecB.z;
          trailColArr[base1] = (cr + hot1) * fade1;
          trailColArr[base1 + 1] = (cg + hot1) * fade1;
          trailColArr[base1 + 2] = (cb + hot1) * fade1;
          tVert++;
        }
      }
    }

    headGeo.setDrawRange(0, eCount);
    (headGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (headGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    trailGeo.setDrawRange(0, tVert);
    (trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (trailGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    headMat.uniforms.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2);
    headMat.uniforms.uSize.value = 13.0 + live.bass * 5.0 + live.beatPulse * 4.0 + live.wordPulse * 3.5;
  });

  return (
    <group renderOrder={4}>
      {ringMats.map((mat, i) => (
        <lineLoop
          key={i}
          ref={(el) => {
            ringRefs.current[i] = el;
          }}
          geometry={unitRingGeo}
          material={mat}
          visible={false}
        />
      ))}
      <lineSegments geometry={trailGeo} material={trailMat} frustumCulled={false} />
      <points geometry={headGeo} material={headMat} frustumCulled={false} />
    </group>
  );
}

function NucleoSceneController({
  liveRef,
  reducedMotion,
  performanceMode,
  onBloomToggle,
}: {
  liveRef: MutableRefObject<LiveNucleoState>;
  reducedMotion: boolean;
  performanceMode: 'high' | 'balanced' | 'low';
  onBloomToggle: (enabled: boolean) => void;
}) {
  const { camera } = useThree();
  const emaDtRef = useRef(0.016);
  const slowAccumRef = useRef(0);
  const throttleStageRef = useRef(0);

  useEffect(() => {
    camera.position.set(0, 0, 7.6);
    camera.lookAt(0, 0, 0);
  }, [camera]);

  useFrame((state, rawDelta) => {
    const dt = rawDelta > 0.05 ? 0.016 : Math.max(0.001, rawDelta);
    const live = liveRef.current;

    // Smooth ~600ms color lerp for song palette & spectral emission
    const cLerp = 1 - Math.exp(-dt * 4.2);
    for (let i = 0; i < 3; i++) {
      live.primary[i] += (live.targetPrimary[i] - live.primary[i]) * cLerp;
      live.accent[i] += (live.targetAccent[i] - live.accent[i]) * cLerp;
      live.spectral[i] += (live.targetSpectral[i] - live.spectral[i]) * cLerp;
    }

    if (!reducedMotion) {
      const t = state.clock.elapsedTime;
      const pull =
        live.phase === 'decay'
          ? live.decayProgress * 0.28
          : live.phase === 'forge'
            ? (1 - live.forgeProgress) * 0.22
            : 0;
      camera.position.x = Math.sin(t * 0.22) * 0.18;
      camera.position.y = Math.cos(t * 0.18) * 0.10;
      camera.position.z = 7.6 + pull - live.bass * 0.16 - live.beatPulse * 0.08;
      camera.lookAt(0, 0, 0);
    }

    // Adaptive 60fps watchdog for integrated GPUs
    if (performanceMode !== 'low') {
      emaDtRef.current = emaDtRef.current * 0.92 + dt * 0.08;
      if (emaDtRef.current > 0.021) {
        slowAccumRef.current += dt;
        if (slowAccumRef.current > 1.5 && throttleStageRef.current < 2) {
          throttleStageRef.current += 1;
          slowAccumRef.current = 0;
          if (throttleStageRef.current === 1) {
            live.activeRatio = 0.65;
            live.bloomAllowed = false;
            onBloomToggle(false);
          } else {
            live.activeRatio = 0.4;
          }
        }
      } else {
        slowAccumRef.current = Math.max(0, slowAccumRef.current - dt * 0.5);
      }
    }
  });

  return null;
}

function segmentBorderRgb(seg: NucleoSegment, paletteRgb: Rgb, accentRgb: Rgb): Rgb {
  if (seg.kind === 'element') return getSpectralEmissionRgb(seg.element, paletteRgb, accentRgb);
  return [186, 200, 224];
}

export const NucleosynthesisStage = memo(function NucleosynthesisStage() {
  const { lyrics, track, seekToLine } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const [isVisible, setIsVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );
  const [bloomEnabled, setBloomEnabled] = useState(
    () => performanceMode !== 'low' && !reducedMotion
  );
  const [activeWordIndex, setActiveWordIndex] = useState(-1);

  const devHindiMode = useMemo(() => isDevHindiPreviewEnabled(), []);

  useEffect(() => {
    setBloomEnabled(performanceMode !== 'low' && !reducedMotion);
  }, [performanceMode, reducedMotion]);

  useEffect(() => {
    const onVis = () => {
      const visible = document.visibilityState !== 'hidden';
      setIsVisible(visible);
      if (visible) {
        // Reset transient pulses/trails cleanly after tab return
        liveRef.current.resetGeneration += 1;
        liveRef.current.shockStrength = 0;
        liveRef.current.downbeatShimmer = 0;
        liveRef.current.wordPulse = 0;
        lastDownbeatBeatIndexRef.current = -1;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const paletteRgb = useMemo<Rgb>(() => ensureVibrantRgb(hexToRgb(palette.primary)), [palette.primary]);
  const accentRgb = useMemo<Rgb>(() => ensureVibrantRgb(hexToRgb(palette.accent)), [palette.accent]);

  const timeline = useMemo(() => {
    if (devHindiMode) {
      return DEV_HINDI_PREVIEW_TIMELINE;
    }
    if (!track || !lyrics || lyrics.lines.length === 0) {
      return STANDBY_NUCLEO_TIMELINE;
    }
    const built = buildNucleosynthesisTimeline(
      lyrics.lines,
      lyrics.isSynced,
      track.durationMs || 180000
    );
    return built.words.length > 0 ? built : STANDBY_NUCLEO_TIMELINE;
  }, [devHindiMode, track, lyrics]);

  const maxParticles = performanceMode === 'high' ? 3800 : performanceMode === 'balanced' ? 2200 : 1000;
  const dpr: [number, number] =
    performanceMode === 'low' ? [0.75, 1] : performanceMode === 'balanced' ? [0.9, 1.25] : [1, 1.5];

  const liveRef = useRef<LiveNucleoState>({
    word: null,
    wordIndex: -1,
    phase: 'gap',
    forgeProgress: 0,
    liveProgress: 0,
    decayProgress: 0,
    effectiveMs: 0,
    shockRadius: 0,
    shockStrength: 0,
    downbeatShimmer: 0,
    wordPulse: 0,
    beatPulse: 0,
    bass: 0,
    energy: 0.4,
    isLiveAudio: false,
    primary: rgb255ToUnit(paletteRgb),
    targetPrimary: rgb255ToUnit(paletteRgb),
    accent: rgb255ToUnit(accentRgb),
    targetAccent: rgb255ToUnit(accentRgb),
    spectral: rgb255ToUnit(paletteRgb),
    targetSpectral: rgb255ToUnit(paletteRgb),
    activeRatio: 1,
    bloomAllowed: performanceMode !== 'low' && !reducedMotion,
    lastWordTriggerId: -999,
    resetGeneration: 0,
  });

  const wordWrapRef = useRef<HTMLDivElement | null>(null);
  const phaseLabelRef = useRef<HTMLSpanElement | null>(null);
  const demoStartRef = useRef<number>(performance.now());
  const prevPhaseRef = useRef<WordLifePhase>('gap');
  const prevReactIdxRef = useRef<number>(-999);
  const prevEffectiveMsRef = useRef<number>(0);
  const lastDownbeatBeatIndexRef = useRef<number>(-1);
  const paletteRgbRef = useRef<Rgb>(paletteRgb);
  const accentRgbRef = useRef<Rgb>(accentRgb);
  paletteRgbRef.current = paletteRgb;
  accentRgbRef.current = accentRgb;

  useEffect(() => {
    demoStartRef.current = performance.now();
    prevReactIdxRef.current = -999;
    prevEffectiveMsRef.current = 0;
    lastDownbeatBeatIndexRef.current = -1;
    liveRef.current.lastWordTriggerId = -999;
    liveRef.current.resetGeneration += 1;
    liveRef.current.shockStrength = 0;
    liveRef.current.downbeatShimmer = 0;
    liveRef.current.wordPulse = 0;
    setActiveWordIndex(-1);
  }, [timeline]);

  // Single shared rAF loop — zero per-frame React state updates
  useEffect(() => {
    if (!isVisible) return;
    let rafId = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const jumped = rawDt > 0.05;
      const dt = jumped ? 0.016 : Math.max(0.001, rawDt);

      const effectiveMs = timeline.isStandby
        ? (now - demoStartRef.current) % Math.max(1, timeline.totalDurationMs)
        : Math.max(0, getLiveProgressMs() + LYRIC_LOOKAHEAD_MS + lyricOffsetMs);

      // Detect seek or timeline jump cleanly
      const msJump = Math.abs(effectiveMs - prevEffectiveMsRef.current);
      prevEffectiveMsRef.current = effectiveMs;
      const live = liveRef.current;
      if (jumped || (msJump > 900 && !timeline.isStandby)) {
        live.resetGeneration += 1;
        live.shockStrength = 0;
        live.downbeatShimmer = 0;
        live.wordPulse = 0;
        lastDownbeatBeatIndexRef.current = -1;
      }

      const evalRes = evaluateNucleosynthesisTimeline(timeline, effectiveMs);
      live.word = evalRes.word;
      live.wordIndex = evalRes.wordIndex;
      live.phase = evalRes.phase;
      live.forgeProgress = evalRes.forgeProgress;
      live.liveProgress = evalRes.liveProgress;
      live.decayProgress = evalRes.decayProgress;
      live.effectiveMs = effectiveMs;

      // Audio sampling: beatPulse, bass, isBarDownbeat, and wordPulse with frame-rate-independent dt decay
      const audio = audioEngine.sample(
        dt,
        vibeEnergy,
        track?.id ?? 'nucleo-standby',
        timeline.isStandby ? true : isPlaying
      );
      live.isLiveAudio = audio.isLiveAudio;
      const intensityScale = reducedMotion ? 0 : clamp(effectiveIntensity, 0.25, 1.5);
      if (beatSync) {
        const bLerp = 1 - Math.exp(-dt * (audio.isLiveAudio ? 12 : 7.5));
        const rawBass = audio.isLiveAudio
          ? audio.bass
          : Math.max(audio.bass * 0.72, evalRes.phase === 'live' ? 0.18 + 0.14 * (1 - evalRes.liveProgress) : 0.06);
        const rawBeat = audio.isLiveAudio
          ? audio.beatPulse
          : audio.beatPulse * 0.65;
        const targetBass = rawBass * (intensityScale || 1);
        const targetBeat = rawBeat * (intensityScale || 1);
        live.bass += (targetBass - live.bass) * bLerp;
        live.beatPulse += (targetBeat - live.beatPulse) * bLerp;
        live.energy += (audio.energy - live.energy) * bLerp;

        // Rising-edge bar downbeat plasma ring shimmer on the gravitational shockwave
        if (
          !reducedMotion &&
          (timeline.isStandby || isPlaying) &&
          audio.isBarDownbeat &&
          audio.beatIndex !== lastDownbeatBeatIndexRef.current
        ) {
          lastDownbeatBeatIndexRef.current = audio.beatIndex;
          live.downbeatShimmer = clamp(0.85 * intensityScale, 0.25, 1.15);
          if (live.shockStrength < 0.25) {
            live.shockRadius = 0.06;
            live.shockStrength = Math.max(
              live.shockStrength,
              (performanceMode === 'low' ? 0.26 : 0.44) * clamp(intensityScale, 0.3, 1.25)
            );
          }
        }
      } else {
        const targetBass = evalRes.phase === 'live' ? 0.16 + 0.12 * (1 - evalRes.liveProgress) : 0.05;
        const bLerp = 1 - Math.exp(-dt * 5.0);
        live.bass += (targetBass - live.bass) * bLerp;
        live.beatPulse *= Math.exp(-dt * 6.0);
        live.energy += (0.30 - live.energy) * bLerp;
        live.downbeatShimmer = 0;
      }

      // Trigger razor-thin plasma shockwave right as forge crystallizes into live
      const enteredLive = evalRes.phase === 'live' && prevPhaseRef.current !== 'live';
      const newWordCrystallized =
        evalRes.phase === 'live' && evalRes.wordIndex !== live.lastWordTriggerId;

      if (enteredLive || newWordCrystallized) {
        live.lastWordTriggerId = evalRes.wordIndex;
        live.wordPulse = Math.max(0.35, Math.min(1.4, effectiveIntensity));
        if (!reducedMotion) {
          live.shockRadius = 0.04;
          const baseStrength = (performanceMode === 'low' ? 0.55 : 0.92) * Math.max(0.25, Math.min(1.35, effectiveIntensity));
          live.shockStrength =
            evalRes.word?.pacing === 'quick' ? baseStrength * 0.68 : baseStrength;
        }
      }
      prevPhaseRef.current = evalRes.phase;

      // Frame-rate-independent exponential decay
      live.wordPulse *= Math.exp(-dt * 3.4);
      if (beatSync && !reducedMotion) {
        live.downbeatShimmer *= Math.exp(-dt * 3.8);
        if (live.downbeatShimmer < 0.002) live.downbeatShimmer = 0;
      } else {
        live.downbeatShimmer = 0;
      }
      if (live.shockStrength > 0.002) {
        live.shockRadius += dt * 1.12;
        live.shockStrength *= Math.exp(-dt * 2.55);
      } else {
        live.shockStrength = 0;
      }

      // Smooth song-driven palette & element spectral targets
      live.targetPrimary = rgb255ToUnit(paletteRgbRef.current);
      live.targetAccent = rgb255ToUnit(accentRgbRef.current);
      const spectralRgb = evalRes.word
        ? getSpectralEmissionRgb(
            evalRes.word.primaryElement,
            paletteRgbRef.current,
            accentRgbRef.current
          )
        : paletteRgbRef.current;
      live.targetSpectral = rgb255ToUnit(spectralRgb);

      // Direct DOM transforms for active word (zero React re-renders)
      const wrap = wordWrapRef.current;
      if (wrap) {
        if (evalRes.phase === 'forge') {
          const p = clamp(evalRes.forgeProgress, 0, 1);
          const ease = 1 - Math.pow(1 - p, 2.45);
          const scale = reducedMotion ? 1 : 0.80 + ease * 0.20;
          const opacity = clamp(Math.pow(p, 0.7), 0, 1);
          wrap.style.transform = `translate3d(0, ${(1 - ease) * 10}px, 0) scale(${scale.toFixed(4)})`;
          wrap.style.opacity = opacity.toFixed(3);
        } else if (evalRes.phase === 'live') {
          const pulseScale = reducedMotion
            ? 1
            : 1 + live.wordPulse * 0.036 + live.beatPulse * 0.02 + live.bass * 0.02;
          wrap.style.transform = `translate3d(0, 0, 0) scale(${pulseScale.toFixed(4)})`;
          wrap.style.opacity = '1';
        } else if (evalRes.phase === 'decay') {
          const p = clamp(evalRes.decayProgress, 0, 1);
          const scale = reducedMotion ? 1 : 1 + p * 0.12;
          const opacity = clamp(1 - Math.pow(p, 1.35), 0, 1);
          wrap.style.transform = `translate3d(0, ${-p * 8}px, 0) scale(${scale.toFixed(4)})`;
          wrap.style.opacity = opacity.toFixed(3);
        } else {
          wrap.style.transform = 'translate3d(0, 0, 0) scale(0.96)';
          wrap.style.opacity = '0';
        }
      }

      if (phaseLabelRef.current) {
        phaseLabelRef.current.textContent =
          evalRes.phase === 'forge'
            ? 'FUSING'
            : evalRes.phase === 'live'
              ? 'CRYSTALLIZED'
              : evalRes.phase === 'decay'
                ? 'DECAYING'
                : 'NEBULA DRIFT';
      }

      if (evalRes.wordIndex !== prevReactIdxRef.current) {
        prevReactIdxRef.current = evalRes.wordIndex;
        setActiveWordIndex(evalRes.wordIndex);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    timeline,
    isVisible,
    isPlaying,
    vibeEnergy,
    track?.id,
    lyricOffsetMs,
    beatSync,
    reducedMotion,
    performanceMode,
    effectiveIntensity,
  ]);

  const activeWord = activeWordIndex >= 0 ? timeline.words[activeWordIndex] ?? null : null;
  const primaryEl = activeWord?.primaryElement ?? null;
  const primaryRgb = useMemo<Rgb>(() => {
    if (!primaryEl) return paletteRgb;
    return getSpectralEmissionRgb(primaryEl, paletteRgb, accentRgb);
  }, [primaryEl, paletteRgb, accentRgb]);

  const primaryCss = `rgb(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]})`;
  const shellText = primaryEl ? primaryEl.shells.join(' · ') : '';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#020106] select-none">
      {/* Deep Space James Webb Canvas (pauses when window is hidden) */}
      <div className="absolute inset-0">
        <Canvas
          dpr={dpr}
          frameloop={isVisible ? 'always' : 'never'}
          camera={{ position: [0, 0, 7.6], fov: 46, near: 0.1, far: 100 }}
          gl={{
            antialias: performanceMode === 'high',
            powerPreference: 'high-performance',
            alpha: false,
            stencil: false,
          }}
          className="h-full w-full"
        >
          <NucleoSceneController
            liveRef={liveRef}
            reducedMotion={reducedMotion}
            performanceMode={performanceMode}
            onBloomToggle={(enabled) => setBloomEnabled(enabled)}
          />
          <StellarCoreBackdrop liveRef={liveRef} reducedMotion={reducedMotion} />
          <StellarForgeParticles
            liveRef={liveRef}
            maxParticles={maxParticles}
            reducedMotion={reducedMotion}
          />
          <RealShellElectronRig liveRef={liveRef} reducedMotion={reducedMotion} />
          {bloomEnabled && !reducedMotion && performanceMode !== 'low' && (
            <BloomErrorBoundary onFail={() => setBloomEnabled(false)}>
              <EffectComposer multisampling={0}>
                <Bloom
                  mipmapBlur
                  luminanceThreshold={0.55}
                  luminanceSmoothing={0.38}
                  intensity={performanceMode === 'high' ? 0.68 : 0.45}
                  radius={0.58}
                />
              </EffectComposer>
            </BloomErrorBoundary>
          )}
        </Canvas>
      </div>

      {/* Cohesive Phase Status Pill — sits comfortably below TopModeBar */}
      <div
        className={`pointer-events-none absolute top-[5.5rem] sm:top-[5.25rem] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/12 bg-[#06040e]/60 px-3.5 py-1 text-[10px] font-mono uppercase tracking-[0.22em] text-white/80 backdrop-blur-md transition-[opacity,transform] duration-300 ${
          hideHud ? '-translate-y-3 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: primaryCss, boxShadow: `0 0 8px ${primaryCss}` }}
        />
        <span ref={phaseLabelRef}>NEBULA DRIFT</span>
        <span className="text-white/30">•</span>
        <span className="text-white/55">
          {timeline.isStandby ? 'STANDBY PREVIEW' : 'STELLAR FUSION'}
        </span>
      </div>

      {/* Razor-Sharp Foreground Lyric Layer with Soft Radial Depth Scrim */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 overflow-visible">
        <div
          ref={wordWrapRef}
          className="relative flex flex-col items-center gap-5 overflow-visible will-change-[transform,opacity]"
          style={{ opacity: 0 }}
        >
          {/* Soft dark radial scrim behind center word so white lyrics pop through explosions */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-20 -inset-y-16 -z-10 rounded-full"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(3, 2, 8, 0.72) 0%, rgba(3, 2, 8, 0.36) 46%, transparent 74%)',
            }}
          />

          {activeWord && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!timeline.isStandby && lyrics && activeWord.lineIndex >= 0) {
                    seekToLine(activeWord.lineIndex);
                  }
                }}
                className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 overflow-visible focus:outline-none cursor-pointer"
                title={timeline.isStandby ? activeWord.cleaned : 'Click to seek to this line'}
              >
                {activeWord.segments.map((seg, idx) => {
                  if (seg.kind === 'punct') {
                    return (
                      <span
                        key={idx}
                        className="font-display text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.3] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.92)]"
                      >
                        {seg.text}
                      </span>
                    );
                  }
                  if (seg.kind === 'unicode-word') {
                    return (
                      <span
                        key={idx}
                        className="relative inline-flex flex-col items-center justify-center overflow-visible px-4 py-2"
                      >
                        <span
                          className="font-display text-5xl sm:text-6xl md:text-7xl font-bold leading-[1.35] tracking-normal text-white overflow-visible"
                          style={{
                            textShadow: `0 4px 28px rgba(0, 0, 0, 0.92), 0 0 26px rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, 0.38)`,
                          }}
                        >
                          {seg.text}
                        </span>
                        <span
                          aria-hidden="true"
                          className="mt-1 h-[2px] w-full max-w-[160px] rounded-full"
                          style={{
                            background: `linear-gradient(90deg, transparent, rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, 0.9), transparent)`,
                            boxShadow: `0 0 12px rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, 0.65)`,
                          }}
                        />
                      </span>
                    );
                  }
                  if (seg.kind === 'dark-matter') {
                    return (
                      <span
                        key={idx}
                        className="inline-flex h-16 sm:h-20 md:h-24 items-center justify-center rounded-xl border border-white/18 bg-[#05040d]/88 px-3.5 sm:px-4 font-display text-3xl sm:text-4xl md:text-5xl font-semibold tracking-wide text-white shadow-[0_10px_34px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.14)]"
                      >
                        {seg.text}
                      </span>
                    );
                  }
                  const segRgb = segmentBorderRgb(seg, paletteRgb, accentRgb);
                  const segCss = `rgb(${segRgb[0]}, ${segRgb[1]}, ${segRgb[2]})`;
                  return (
                    <span
                      key={idx}
                      className="relative flex aspect-square h-20 sm:h-24 md:h-28 shrink-0 flex-col items-center justify-center rounded-2xl border bg-[#060412]/84 backdrop-blur-sm"
                      style={{
                        borderColor: `rgba(${segRgb[0]}, ${segRgb[1]}, ${segRgb[2]}, 0.80)`,
                        boxShadow: `0 0 28px rgba(${segRgb[0]}, ${segRgb[1]}, ${segRgb[2]}, 0.34), inset 0 0 18px rgba(${segRgb[0]}, ${segRgb[1]}, ${segRgb[2]}, 0.14), 0 14px 40px rgba(0,0,0,0.88)`,
                      }}
                    >
                      <span
                        className="absolute top-1.5 left-2 font-mono text-[9px] sm:text-[10px] font-semibold tabular-nums leading-none"
                        style={{ color: segCss }}
                      >
                        {seg.element.number}
                      </span>
                      <span className="font-display text-3xl sm:text-4xl md:text-5xl font-bold leading-none tracking-tight text-white drop-shadow-[0_2px_12px_rgba(255,255,255,0.34)]">
                        {seg.element.symbol}
                      </span>
                      <span className="mt-1 max-w-[90%] truncate font-mono text-[8px] sm:text-[9px] uppercase tracking-[0.12em] text-white/75 leading-none">
                        {seg.element.name}
                      </span>
                    </span>
                  );
                })}
              </button>

              {/* Sleek Cosmic Fusion Telemetry Readout */}
              <div className="flex flex-col items-center gap-2 text-center overflow-visible">
                {primaryEl && (
                  <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-white/12 bg-[#06040e]/65 px-3.5 py-1 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.16em] text-white/85 tabular-nums backdrop-blur-md">
                    <span style={{ color: primaryCss }}>
                      {String(primaryEl.number).padStart(3, '0')} · {primaryEl.symbol}
                    </span>
                    <span className="text-white/30">|</span>
                    <span className="text-white">{primaryEl.name}</span>
                    <span className="text-white/30">|</span>
                    <span className="text-white/75">SHELLS {shellText}</span>
                    {!activeWord.isResonantMatch && (
                      <>
                        <span className="hidden sm:inline text-white/30">|</span>
                        <span className="hidden sm:inline text-white/65">
                          {primaryEl.electronConfig}
                        </span>
                      </>
                    )}
                    <span className={activeWord.isResonantMatch ? 'text-white/30' : 'hidden md:inline text-white/30'}>|</span>
                    <span
                      className={activeWord.isResonantMatch ? 'inline' : 'hidden md:inline'}
                      style={{ color: primaryCss }}
                    >
                      {activeWord.fusionStageLabel || 'STELLAR FUSION'}
                    </span>
                  </div>
                )}

                {/* Full active lyric line context — generous line height prevents Devanagari clipping */}
                <p className="max-w-2xl line-clamp-2 py-0.5 text-sm sm:text-base font-medium leading-[1.5] tracking-wide text-white/40 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                  {activeWord.lineText}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
