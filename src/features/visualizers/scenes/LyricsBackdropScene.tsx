import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ArtworkPalette } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
}

const NEBULA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEBULA_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uWarmth;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float wave1 = sin(p.x * 2.2 + uTime * 0.25) * cos(p.y * 1.8 - uTime * 0.18);
    float wave2 = sin(p.x * 3.4 - uTime * 0.15 + wave1);
    float radial = 1.0 - smoothstep(0.15, 1.35, length(p * vec2(0.85, 1.05)));

    // Subtle dark silky center attenuation so centered white lyrics stay razor-sharp
    float centerDist = length(p * vec2(0.78, 1.08));
    float centerQuiet = mix(0.46, 1.0, smoothstep(0.18, 0.92, centerDist));

    vec3 col = mix(uSecondary, uPrimary, 0.5 + 0.5 * wave1);
    col = mix(col, uAccent, 0.25 + 0.25 * wave2);
    // Soft warmth shift & gentle luminance swell driven by bass + beatPulse
    vec3 warmTint = mix(uPrimary, uAccent, 0.42);
    col = mix(col, warmTint, clamp(uWarmth * 0.16, 0.0, 0.22));

    float lum = (0.68 + uWarmth * 0.24) * centerQuiet;
    float alpha = radial * (0.22 + 0.12 * abs(wave1)) * (0.94 + uWarmth * 0.18) * mix(0.68, 1.0, centerQuiet);

    gl_FragColor = vec4(col * lum, alpha);
    #include <colorspace_fragment>
  }
`;

// Soft depth-faded glowing motes with gentle center-quiet fade and high-frequency twinkle
const MOTE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aMix;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHigh;
  varying float vPhase;
  varying float vMix;
  varying float vDepthFade;
  varying float vCenterFade;

  void main() {
    vPhase = aPhase;
    vMix = aMix;

    vec3 pos = position;
    pos.y += sin(uTime * 0.28 + aPhase * 6.2831) * 0.22;
    pos.x += cos(uTime * 0.21 + aPhase * 6.2831) * 0.16;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;
    vec2 ndc = clipPos.xy / max(0.001, clipPos.w);

    float dist = -mvPos.z;
    vDepthFade = smoothstep(11.5, 5.0, dist) * smoothstep(1.2, 3.2, dist);
    vCenterFade = mix(0.32, 1.0, smoothstep(0.18, 0.82, length(ndc * vec2(0.72, 1.05))));

    float tw = 0.5 + 0.5 * sin(uTime * 2.8 + aPhase * 18.8495);
    float pulse = 1.0 + uHigh * (0.14 + 0.24 * tw * tw);
    gl_PointSize = clamp(aSize * pulse * uPixelRatio / max(1.5, dist * 0.42), 1.5, 22.0);
    gl_Position = clipPos;
  }
`;

const MOTE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uHigh;
  uniform vec3 uPrimary;
  uniform vec3 uAccent;
  varying float vPhase;
  varying float vMix;
  varying float vDepthFade;
  varying float vCenterFade;

  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;

    float glow = exp(-r * r * 3.6);
    float core = smoothstep(0.45, 0.0, r) * 0.42;
    float breathe = 0.68 + 0.32 * sin(uTime * 0.9 + vPhase * 6.2831);
    float tw = 0.5 + 0.5 * sin(uTime * 2.8 + vPhase * 18.8495);
    float twinkle = 1.0 + uHigh * (0.22 + 0.55 * tw * tw);

    vec3 col = mix(uPrimary, uAccent, vMix);
    float alpha = (glow * 0.55 + core) * breathe * vDepthFade * vCenterFade * 0.42 * twinkle;
    gl_FragColor = vec4(col * (1.05 + uHigh * 0.25 * tw), alpha);
    #include <colorspace_fragment>
  }
`;

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function LyricsBackdropScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
}: SceneProps) {
  const trackId = useCleflyricStore((s) => s.playback.track?.id);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const dustRef = useRef<THREE.Points>(null);
  const phaseRef = useRef(0);
  const motionRef = useRef(0.5);
  const warmthRef = useRef(0);
  const highRef = useRef(0);

  const primaryCol = useMemo(() => new THREE.Color(palette.primary), [palette.primary]);
  const secondaryCol = useMemo(() => new THREE.Color(palette.secondary), [palette.secondary]);
  const accentCol = useMemo(() => new THREE.Color(palette.accent), [palette.accent]);

  const uniforms = useMemo(() => {
    const shared = {
      uTime: { value: 0 },
      uPrimary: { value: primaryCol.clone() },
      uAccent: { value: accentCol.clone() },
    };
    return {
      nebula: {
        ...shared,
        uWarmth: { value: 0 },
        uSecondary: { value: secondaryCol.clone() },
      },
      motes: {
        ...shared,
        uHigh: { value: 0 },
        uPixelRatio: { value: 1 },
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const count = lowPerformance ? 120 : 260;
  const { positions, sizes, phases, mixes } = useMemo(() => {
    const r = rng(7331);
    const pos = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const ph = new Float32Array(count);
    const mx = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * 16;
      pos[i * 3 + 1] = (r() - 0.5) * 10;
      pos[i * 3 + 2] = (r() - 0.5) * 6 - 2;
      sz[i] = 4.5 + r() * 8.5;
      ph[i] = r();
      mx[i] = r();
    }
    return { positions: pos, sizes: sz, phases: ph, mixes: mx };
  }, [count]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const animScale = Math.min(1.5, Math.max(0.25, animationIntensity));
    const audio = beatSync ? audioEngine.sample(dt, intensity, trackId, isPlaying) : null;
    const reactive = beatSync && !reducedMotion && isPlaying && Boolean(audio);

    const targetWarmth =
      reactive && audio ? Math.min(1.2, (audio.bass * 0.65 + audio.beatPulse * 0.45) * animScale) : 0;
    const targetHigh = reactive && audio ? Math.min(1.2, audio.high * animScale) : 0;

    warmthRef.current = THREE.MathUtils.lerp(warmthRef.current, targetWarmth, 1 - Math.exp(-4.8 * dt));
    highRef.current = THREE.MathUtils.lerp(highRef.current, targetHigh, 1 - Math.exp(-8.5 * dt));

    const targetMotion = reducedMotion ? 0.1 : (isPlaying ? 0.85 : 0.3) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp);
    phaseRef.current += dt * motionRef.current;

    uniforms.nebula.uTime.value = phaseRef.current;
    uniforms.nebula.uWarmth.value = warmthRef.current;
    uniforms.motes.uHigh.value = highRef.current;
    uniforms.motes.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);

    const colorLerp = 1 - Math.exp(-2.4 * dt);
    uniforms.nebula.uPrimary.value.lerp(primaryCol, colorLerp);
    uniforms.nebula.uSecondary.value.lerp(secondaryCol, colorLerp);
    uniforms.nebula.uAccent.value.lerp(accentCol, colorLerp);

    if (dustRef.current) {
      dustRef.current.rotation.y += dt * 0.015 * motionRef.current;
    }
  });

  return (
    <>
      <mesh position={[0, 0, -4.5]} scale={[18, 11, 1]}>
        <planeGeometry args={[1, 1, 1, 1]} />
        <shaderMaterial
          vertexShader={NEBULA_VERT}
          fragmentShader={NEBULA_FRAG}
          uniforms={uniforms.nebula}
          transparent
          depthWrite={false}
        />
      </mesh>

      <points ref={dustRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[phases, 1]} />
          <bufferAttribute attach="attributes-aMix" args={[mixes, 1]} />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={MOTE_VERT}
          fragmentShader={MOTE_FRAG}
          uniforms={uniforms.motes}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}
