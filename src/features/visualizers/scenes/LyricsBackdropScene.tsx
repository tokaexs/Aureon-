import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ArtworkPalette } from '@/types/cleflyric';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
}

const NEBULA_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEBULA_FRAG = `
  uniform float uTime;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float wave1 = sin(p.x * 2.2 + uTime * 0.25) * cos(p.y * 1.8 - uTime * 0.18);
    float wave2 = sin(p.x * 3.4 - uTime * 0.15 + wave1);
    float radial = 1.0 - smoothstep(0.15, 1.35, length(p * vec2(0.85, 1.05)));

    vec3 col = mix(uSecondary, uPrimary, 0.5 + 0.5 * wave1);
    col = mix(col, uAccent, 0.25 + 0.25 * wave2);
    float alpha = radial * (0.22 + 0.12 * abs(wave1));

    gl_FragColor = vec4(col * 0.7, alpha);
  }
`;

export default function LyricsBackdropScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
}: SceneProps) {
  const dustRef = useRef<THREE.Points>(null);
  const phaseRef = useRef(0);
  const motionRef = useRef(0.5);

  const primaryCol = useMemo(() => new THREE.Color(palette.primary), [palette.primary]);
  const secondaryCol = useMemo(() => new THREE.Color(palette.secondary), [palette.secondary]);
  const accentCol = useMemo(() => new THREE.Color(palette.accent), [palette.accent]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPrimary: { value: primaryCol.clone() },
      uSecondary: { value: secondaryCol.clone() },
      uAccent: { value: accentCol.clone() },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const count = lowPerformance ? 120 : 280;
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 10;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 6 - 2;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetMotion = reducedMotion ? 0.1 : (isPlaying ? 0.85 : 0.3) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp);
    phaseRef.current += dt * motionRef.current;

    uniforms.uTime.value = phaseRef.current;
    const colorLerp = 1 - Math.exp(-2.4 * dt);
    uniforms.uPrimary.value.lerp(primaryCol, colorLerp);
    uniforms.uSecondary.value.lerp(secondaryCol, colorLerp);
    uniforms.uAccent.value.lerp(accentCol, colorLerp);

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
          uniforms={uniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      <points ref={dustRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.032}
          color={accentCol}
          transparent
          opacity={0.35}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
