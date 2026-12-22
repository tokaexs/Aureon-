import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ArtworkPalette } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  hasVideoBackdrop?: boolean;
}

// Full-screen organic flowing aurora mist sky synced to the track palette
const AURORA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const AURORA_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime, uAspect, uIntensity, uBeat, uSkyOpacity;
  uniform vec3 uPrimary, uSecondary, uAccent;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = (vUv - 0.5) * vec2(uAspect, 1.0);
    float t = uTime * 0.14;

    // Domain-warped organic aurora curtains
    vec2 warp = vec2(
      fbm(uv * 1.45 + vec2(t, -t * 0.6)),
      fbm(uv * 1.45 + vec2(-t * 0.7, t * 0.8) + 4.3)
    );
    float curtain1 = fbm(uv * 1.9 + warp * 1.6 + vec2(0.0, t * 0.4));
    float curtain2 = fbm(uv * 2.4 - warp * 1.3 + vec2(t * 0.3, -t * 0.2));

    float band = exp(-pow((uv.y - (warp.x - 0.5) * 0.65) * 2.1, 2.0));
    float mist = smoothstep(0.25, 0.85, curtain1) * (0.45 + 0.55 * band);
    float shimmer = smoothstep(0.35, 0.9, curtain2) * 0.65;

    vec3 deep = vec3(0.016, 0.014, 0.032);
    vec3 col = deep;
    col += uPrimary * mist * (0.58 + uBeat * 0.28) * uIntensity;
    col += uSecondary * shimmer * (0.44 + uBeat * 0.24) * uIntensity;
    col += uAccent * pow(mist * shimmer, 1.3) * (0.72 + uBeat * 0.35);

    // Gentle vignette toward edges
    float edge = smoothstep(1.35, 0.2, length(uv * vec2(0.75, 1.0)));
    col = mix(deep, col, 0.35 + 0.65 * edge);

    float alpha = mix(clamp(mist * 0.28 + shimmer * 0.22, 0.06, 0.36), 1.0, uSkyOpacity);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

// Translucent silk aurora ribbon with longitudinal & Fresnel fade
const RIBBON_VERT = /* glsl */ `
  uniform float uTime, uBeat;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(pos.x * 0.85 + uTime * 0.65) * 0.38
               + cos(pos.x * 1.4 - uTime * 0.45) * 0.18;
    pos.y += wave * (1.0 + uBeat * 0.35);
    pos.z += cos(pos.x * 0.7 + uTime * 0.5) * 0.25;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIBBON_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary, uSecondary, uAccent;
  uniform float uTime, uBeat;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float edgeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 1.6);
    vec3 col = mix(uPrimary, uAccent, 0.5 + 0.5 * sin(vUv.x * 4.5 - uTime * 0.5));
    col = mix(col, uSecondary, 0.35 + 0.35 * cos(vUv.y * 3.14));
    float alpha = edgeX * edgeY * (0.12 + fresnel * 0.28) * (0.9 + uBeat * 0.45);
    gl_FragColor = vec4(col * (1.1 + uBeat * 0.35), alpha);
    #include <colorspace_fragment>
  }
`;

// Soft out-of-focus bioluminescent bokeh orbs & dust motes
const ORB_VERT = /* glsl */ `
  attribute float aSize, aPhase, aMix;
  uniform float uTime, uPixelRatio, uBeat;
  varying float vPhase, vMix;
  void main() {
    vPhase = aPhase;
    vMix = aMix;
    vec3 pos = position;
    pos.y += sin(uTime * 0.35 + aPhase * 6.2831) * 0.32;
    pos.x += cos(uTime * 0.24 + aPhase * 6.2831) * 0.24;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float pulse = 1.0 + uBeat * 0.22;
    gl_PointSize = clamp(aSize * pulse * uPixelRatio / max(1.0, -mvPos.z * 0.35), 2.0, 96.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ORB_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uPrimary, uSecondary, uAccent;
  uniform float uTime, uAlphaScale, uBeat;
  varying float vPhase, vMix;

  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float glow = exp(-r * r * 3.2);
    float core = smoothstep(0.55, 0.0, r) * 0.45;
    float breathe = 0.72 + 0.28 * sin(uTime * 0.8 + vPhase * 6.2831);
    vec3 col = mix(uPrimary, uAccent, vMix);
    col = mix(col, uSecondary, 0.35 * sin(vPhase * 12.0));
    float alpha = (glow * 0.55 + core) * breathe * uAlphaScale * (1.0 + uBeat * 0.3);
    gl_FragColor = vec4(col * 1.15, alpha);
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

export default function AmbientScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
  hasVideoBackdrop = false,
}: SceneProps) {
  const { camera, size } = useThree();
  const phaseRef = useRef(0);
  const motionRef = useRef(0.4);
  const beatSmoothRef = useRef(0);

  const primaryCol = useMemo(() => new THREE.Color(palette.primary), [palette.primary]);
  const secondaryCol = useMemo(() => new THREE.Color(palette.secondary), [palette.secondary]);
  const accentCol = useMemo(() => new THREE.Color(palette.accent), [palette.accent]);

  const U = useMemo(() => {
    const shared = {
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uAccent: { value: new THREE.Color(palette.accent) },
    };
    return {
      sky: { ...shared, uAspect: { value: 1 }, uIntensity: { value: 1 }, uSkyOpacity: { value: hasVideoBackdrop ? 0 : 1 } },
      ribbon: shared,
      bokeh: { ...shared, uPixelRatio: { value: 1 }, uAlphaScale: { value: 0.32 } },
      dust: { ...shared, uPixelRatio: { value: 1 }, uAlphaScale: { value: 0.65 } },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    U.sky.uPrimary.value.copy(primaryCol);
    U.sky.uSecondary.value.copy(secondaryCol);
    U.sky.uAccent.value.copy(accentCol);
    U.sky.uSkyOpacity.value = hasVideoBackdrop ? 0 : 1;
  }, [primaryCol, secondaryCol, accentCol, hasVideoBackdrop, U]);

  const orbCount = lowPerformance ? 16 : 36;
  const dustCount = lowPerformance ? 90 : 220;

  const { orbPos, orbSize, orbPhase, orbMix, dustPos, dustSize, dustPhase, dustMix } = useMemo(() => {
    const r = rng(4242);
    const oPos = new Float32Array(orbCount * 3);
    const oSize = new Float32Array(orbCount);
    const oPhase = new Float32Array(orbCount);
    const oMix = new Float32Array(orbCount);
    for (let i = 0; i < orbCount; i++) {
      oPos.set([(r() - 0.5) * 14, (r() - 0.5) * 7.5, -1.5 - r() * 4.0], i * 3);
      oSize[i] = 28 + r() * 52;
      oPhase[i] = r();
      oMix[i] = r();
    }

    const dPos = new Float32Array(dustCount * 3);
    const dSize = new Float32Array(dustCount);
    const dPhase = new Float32Array(dustCount);
    const dMix = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dPos.set([(r() - 0.5) * 15, (r() - 0.5) * 8.5, -0.8 - r() * 4.5], i * 3);
      dSize[i] = 3.5 + r() * 6.5;
      dPhase[i] = r();
      dMix[i] = r();
    }

    return {
      orbPos: oPos,
      orbSize: oSize,
      orbPhase: oPhase,
      orbMix: oMix,
      dustPos: dPos,
      dustSize: dSize,
      dustPhase: dPhase,
      dustMix: dMix,
    };
  }, [orbCount, dustCount]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const audio = beatSync ? audioEngine.sample(dt, intensity, undefined, isPlaying) : null;
    const targetBeat = reducedMotion || !audio ? 0 : audio.beatPulse * 0.75 + audio.bass * 0.25;
    beatSmoothRef.current = THREE.MathUtils.lerp(beatSmoothRef.current, targetBeat, 1 - Math.exp(-6 * dt));
    const bp = beatSmoothRef.current;

    const targetMotion = reducedMotion ? 0.12 : (isPlaying ? 0.75 : 0.32) * intensity * (1 + bp * 0.22);
    const damp = 1 - Math.exp(-2.2 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp);
    phaseRef.current += dt * motionRef.current;

    const p = phaseRef.current;
    const pr = Math.min(state.gl.getPixelRatio(), 2);

    U.sky.uTime.value = p;
    U.sky.uBeat.value = bp;
    U.sky.uAspect.value = size.width / size.height;
    U.sky.uIntensity.value = 0.85 + 0.35 * intensity;
    U.sky.uPrimary.value.lerp(primaryCol, damp * 0.4);
    U.sky.uSecondary.value.lerp(secondaryCol, damp * 0.4);
    U.sky.uAccent.value.lerp(accentCol, damp * 0.4);
    U.bokeh.uPixelRatio.value = pr;
    U.dust.uPixelRatio.value = pr;

    if (!reducedMotion) {
      const camDamp = 1 - Math.exp(-2.5 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.1) * 0.16, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.08) * 0.1, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      {/* Full-bleed Organic Aurora Mist Sky (hidden when live video backdrop is active) */}
      {!hasVideoBackdrop && (
        <mesh frustumCulled={false} renderOrder={-1000}>
          <planeGeometry args={[2, 2]} />
          <shaderMaterial
            vertexShader={AURORA_VERT}
            fragmentShader={AURORA_FRAG}
            uniforms={U.sky}
            transparent
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Two Translucent Silk Aurora Ribbons */}
      <mesh position={[0, 0.35, -1.6]} rotation={[-0.35, 0.08, -0.14]}>
        <planeGeometry args={[14, 2.6, lowPerformance ? 28 : 56, 8]} />
        <shaderMaterial
          vertexShader={RIBBON_VERT}
          fragmentShader={RIBBON_FRAG}
          uniforms={U.ribbon}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <mesh position={[0, -0.7, -2.4]} rotation={[-0.42, -0.1, 0.12]}>
        <planeGeometry args={[15, 2.8, lowPerformance ? 28 : 56, 8]} />
        <shaderMaterial
          vertexShader={RIBBON_VERT}
          fragmentShader={RIBBON_FRAG}
          uniforms={U.ribbon}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Soft Bioluminescent Bokeh Orbs */}
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[orbPos, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[orbSize, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[orbPhase, 1]} />
          <bufferAttribute attach="attributes-aMix" args={[orbMix, 1]} />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={ORB_VERT}
          fragmentShader={ORB_FRAG}
          uniforms={U.bokeh}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Floating Luminous Mist Motes */}
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustPos, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[dustSize, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[dustPhase, 1]} />
          <bufferAttribute attach="attributes-aMix" args={[dustMix, 1]} />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={ORB_VERT}
          fragmentShader={ORB_FRAG}
          uniforms={U.dust}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}
