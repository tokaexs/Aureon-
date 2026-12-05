import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ArtworkPalette } from '@/types/sonora';
import { audioEngine } from '@/utils/audioAnalyser';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
}

const PLANET_VERT = `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vPos;
  void main() {
    vPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLANET_FRAG = `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float bands = 0.5 + 0.5 * sin(vPos.y * 3.5 + vPos.x * 2.0 + uTime * 0.15);
    vec3 surface = mix(vec3(0.025, 0.015, 0.05), uSecondary * 0.28, bands * 0.65);
    vec3 rim = mix(uPrimary, uAccent, 0.55) * 1.55;
    vec3 col = mix(surface, rim, fresnel);
    gl_FragColor = vec4(col, 0.42 + fresnel * 0.58);
  }
`;

const RIBBON_VERT = `
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    vUv = uv;
    float angle = atan(position.y, position.x);
    float wave1 = sin(angle * 4.0 + uTime * 1.05) * 0.14;
    float wave2 = cos(angle * 2.0 - uTime * 0.8) * 0.1;
    float disp = (wave1 + wave2) * uAmp;
    vWave = disp;

    vec3 pos = position + normal * disp;
    pos.z += sin(angle * 3.0 + uTime * 0.85) * 0.24 * uAmp;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewDir = normalize(-mvPos.xyz);
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIBBON_FRAG = `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float fresnel = pow(1.0 - abs(dot(N, V)), 1.9);
    float band = smoothstep(0.12, 0.88, abs(sin(vUv.y * 3.14159)));

    float irid = 0.5 + 0.5 * sin(vWave * 9.0 + vUv.x * 6.2831 + uTime * 0.4);
    vec3 baseCol = mix(uSecondary, uPrimary, irid);
    vec3 rimCol = mix(uAccent, vec3(0.96, 0.93, 1.0), 0.5);

    vec3 col = mix(baseCol * 0.55, rimCol * 1.45, fresnel);
    float alpha = (0.14 + fresnel * 0.75) * band;

    gl_FragColor = vec4(col, alpha);
  }
`;

const WATER_VERT = `
  uniform float uTime;
  varying vec2 vUv;
  varying float vElev;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float w1 = sin(pos.x * 2.2 + uTime * 0.9) * cos(pos.y * 2.6 - uTime * 0.7) * 0.07;
    float w2 = sin(pos.x * 5.0 - uTime * 1.2) * 0.03;
    pos.z += w1 + w2;
    vElev = w1 + w2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const WATER_FRAG = `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  uniform float uTime;
  varying vec2 vUv;
  varying float vElev;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float dist = length(p * vec2(0.85, 1.55));
    float centerPath = exp(-abs(p.x + 0.08) * 3.8) * smoothstep(1.0, -0.4, p.y);
    float shimmer = 0.5 + 0.5 * sin(p.y * 34.0 - uTime * 2.2 + vElev * 18.0);
    float horizonGlow = exp(-dist * 1.9);

    vec3 waterBase = mix(vec3(0.02, 0.015, 0.04), uSecondary * 0.16, horizonGlow);
    vec3 reflection = mix(uPrimary, uAccent, shimmer) * (centerPath * shimmer * 0.85 + horizonGlow * 0.35);
    vec3 col = waterBase + reflection;
    float alpha = 0.88 * smoothstep(1.15, 0.15, dist);
    gl_FragColor = vec4(col, alpha);
  }
`;

export default function UniverseScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
}: SceneProps) {
  const { camera } = useThree();
  const ribbon1Ref = useRef<THREE.Mesh>(null);
  const ribbon2Ref = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const phaseRef = useRef(0);
  const motionRef = useRef(0.5);

  const primaryCol = useMemo(() => new THREE.Color(palette.primary), [palette.primary]);
  const secondaryCol = useMemo(() => new THREE.Color(palette.secondary), [palette.secondary]);
  const accentCol = useMemo(() => new THREE.Color(palette.accent), [palette.accent]);

  const sharedUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: 1.0 },
      uPrimary: { value: primaryCol.clone() },
      uSecondary: { value: secondaryCol.clone() },
      uAccent: { value: accentCol.clone() },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const particleCount = lowPerformance ? 220 : 620;
  const particlePositions = useMemo(() => {
    const arr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 18;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 9;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 10 - 1.5;
    }
    return arr;
  }, [particleCount]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const audio = beatSync ? audioEngine.sample(dt, intensity, undefined, isPlaying) : null;
    const beatBoost = reducedMotion || !audio ? 0 : audio.beatPulse * 0.45 + audio.bass * 0.25;
    const targetMotion = reducedMotion ? 0.15 : (isPlaying ? 1.0 : 0.35) * intensity * (1 + beatBoost * 0.45);
    const lerpFactor = 1 - Math.exp(-3.0 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, lerpFactor);
    phaseRef.current += dt * motionRef.current;

    const p = phaseRef.current;
    sharedUniforms.uTime.value = p;
    sharedUniforms.uAmp.value = THREE.MathUtils.lerp(
      sharedUniforms.uAmp.value,
      (isPlaying ? 1.0 : 0.55) + beatBoost * 0.45,
      lerpFactor
    );
    sharedUniforms.uPrimary.value.lerp(primaryCol, lerpFactor);
    sharedUniforms.uSecondary.value.lerp(secondaryCol, lerpFactor);
    sharedUniforms.uAccent.value.lerp(accentCol, lerpFactor);

    if (ribbon1Ref.current) {
      ribbon1Ref.current.rotation.z += dt * 0.06 * motionRef.current;
      ribbon1Ref.current.rotation.x = 1.05 + Math.sin(p * 0.25) * 0.08;
      ribbon1Ref.current.rotation.y = -0.35 + Math.cos(p * 0.2) * 0.08;
    }

    if (ribbon2Ref.current) {
      ribbon2Ref.current.rotation.z -= dt * 0.045 * motionRef.current;
      ribbon2Ref.current.rotation.x = -0.95 + Math.cos(p * 0.22) * 0.08;
      ribbon2Ref.current.rotation.y = 0.4 + Math.sin(p * 0.18) * 0.08;
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y += dt * 0.015 * motionRef.current;
    }

    if (!reducedMotion) {
      const camDamp = 1 - Math.exp(-4 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.14) * 0.22, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.11) * 0.12, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      <ambientLight intensity={0.28} />
      <pointLight position={[-0.5, 1.5, -1]} intensity={2.4} color={primaryCol} />
      <pointLight position={[-4.5, 2.2, 1.5]} intensity={1.8} color={accentCol} />
      <pointLight position={[4.5, -1.0, 2]} intensity={1.4} color={secondaryCol} />

      {/* Eclipsed Glowing Atmosphere Planet Orb */}
      <mesh position={[-0.35, 0.35, -3.5]}>
        <sphereGeometry args={[2.6, lowPerformance ? 24 : 44, lowPerformance ? 24 : 44]} />
        <shaderMaterial
          vertexShader={PLANET_VERT}
          fragmentShader={PLANET_FRAG}
          uniforms={sharedUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Diagonal Sweeping Iridescent Light Ribbons */}
      <mesh ref={ribbon1Ref} position={[-0.25, 0.15, 0.1]} rotation={[1.05, -0.35, 0]}>
        <torusGeometry args={[2.25, 0.25, lowPerformance ? 20 : 32, lowPerformance ? 64 : 104]} />
        <shaderMaterial
          vertexShader={RIBBON_VERT}
          fragmentShader={RIBBON_FRAG}
          uniforms={sharedUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <mesh ref={ribbon2Ref} position={[-0.25, 0.15, -0.2]} rotation={[-0.95, 0.4, 0]}>
        <torusGeometry args={[2.45, 0.18, lowPerformance ? 16 : 28, lowPerformance ? 56 : 96]} />
        <shaderMaterial
          vertexShader={RIBBON_VERT}
          fragmentShader={RIBBON_FRAG}
          uniforms={sharedUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Vertex-Displaced Reflective Water Lake */}
      <mesh position={[0, -2.18, -0.8]} rotation={[-Math.PI / 2.15, 0, 0]}>
        <planeGeometry args={[16, 10, lowPerformance ? 24 : 52, lowPerformance ? 24 : 52]} />
        <shaderMaterial
          vertexShader={WATER_VERT}
          fragmentShader={WATER_FRAG}
          uniforms={sharedUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Luminous Floating Motes */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.048}
          color={accentCol}
          transparent
          opacity={0.7}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
