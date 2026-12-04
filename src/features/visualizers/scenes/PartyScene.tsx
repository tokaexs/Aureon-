import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ConcertSpeakerRig } from '@/features/visualizers/models/ConcertSpeakerRig';
import { FloatingCrystals } from '@/features/visualizers/models/FloatingCrystals';
import { ArtworkPalette } from '@/types/sonora';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
}

const FLOOR_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLOOR_FRAG = `
  uniform float uTime;
  uniform vec3 uPink;
  uniform vec3 uCyan;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float dist = length(p * vec2(0.8, 1.5));
    float streak = 0.5 + 0.5 * sin(p.x * 9.0 + p.y * 20.0 - uTime * 2.4);
    float mask = exp(-dist * 1.8);
    vec3 col = mix(uPink, uCyan, smoothstep(-0.65, 0.65, p.x)) * (0.28 + streak * 0.55) * mask;
    gl_FragColor = vec4(col + vec3(0.015, 0.01, 0.03), 0.9 * smoothstep(1.2, 0.15, dist));
  }
`;

export default function PartyScene({
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
}: SceneProps) {
  const { camera } = useThree();
  const orbitalRingRef = useRef<THREE.Mesh>(null);
  const lasersGroupRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const phaseRef = useRef(0);
  const speedRef = useRef(0.6);

  const neonPink = useMemo(() => new THREE.Color('#EC4899'), []);
  const neonCyan = useMemo(() => new THREE.Color('#06B6D4'), []);
  const neonViolet = useMemo(() => new THREE.Color('#8B5CF6'), []);

  const floorUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPink: { value: neonPink },
      uCyan: { value: neonCyan },
    }),
    [neonPink, neonCyan]
  );

  const particleCount = lowPerformance ? 200 : 540;
  const particlePositions = useMemo(() => {
    const arr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 9;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1;
    }
    return arr;
  }, [particleCount]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetSpeed = reducedMotion ? 0.2 : (isPlaying ? 1.25 : 0.4) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    speedRef.current = THREE.MathUtils.lerp(speedRef.current, targetSpeed, damp);
    phaseRef.current += dt * speedRef.current;

    const p = phaseRef.current;
    floorUniforms.uTime.value = p;

    if (orbitalRingRef.current) {
      orbitalRingRef.current.rotation.z += dt * 0.35 * speedRef.current;
    }

    if (lasersGroupRef.current && !reducedMotion) {
      lasersGroupRef.current.children.forEach((beam, idx) => {
        const dir = idx % 2 === 0 ? 1 : -1;
        beam.rotation.z =
          (idx - 1.5) * 0.38 + Math.sin(p * 1.15 + idx) * 0.15 * dir;
      });
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y += dt * 0.04 * speedRef.current;
    }

    if (!reducedMotion) {
      const camDamp = 1 - Math.exp(-4 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.35) * 0.16, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.28) * 0.08, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      <hemisphereLight args={['#a78bfa', '#090714', 0.85]} />
      <directionalLight position={[0, 5, 4]} intensity={1.3} color="#ffffff" />
      <pointLight position={[-3.2, 1.8, 2.2]} intensity={2.8} color={neonPink} />
      <pointLight position={[3.2, 1.8, 2.2]} intensity={2.6} color={neonCyan} />
      <pointLight position={[0, 0.8, -1.5]} intensity={2.2} color={neonViolet} />

      <ConcertSpeakerRig
        isPlaying={isPlaying}
        intensity={intensity}
        reducedMotion={reducedMotion}
      />

      {!lowPerformance && (
        <FloatingCrystals
          isPlaying={isPlaying}
          intensity={intensity}
          reducedMotion={reducedMotion}
        />
      )}

      {/* Giant Glowing Neon Ring behind Center Album Artwork */}
      <mesh position={[-0.25, 0.35, -1.25]}>
        <torusGeometry args={[2.05, 0.045, 16, 108]} />
        <meshBasicMaterial color={neonPink} />
      </mesh>
      <mesh position={[-0.25, 0.35, -1.3]}>
        <torusGeometry args={[2.05, 0.16, 16, 84]} />
        <meshBasicMaterial
          color={neonPink}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Tilted Iridescent Orbital Ring wrapping around the Artwork */}
      <mesh ref={orbitalRingRef} position={[-0.25, -0.35, 0.15]} rotation={[1.28, 0.08, 0]}>
        <torusGeometry args={[1.82, 0.09, 16, 96]} />
        <meshStandardMaterial
          color={neonCyan}
          emissive={neonPink}
          emissiveIntensity={0.85}
          metalness={0.85}
          roughness={0.15}
          transparent
          opacity={0.88}
        />
      </mesh>

      {/* Illuminated Circular Stage Pedestal */}
      <mesh position={[-0.25, -1.85, -0.4]}>
        <cylinderGeometry args={[1.75, 1.95, 0.16, 48]} />
        <meshStandardMaterial
          color="#0c0a18"
          emissive={neonCyan}
          emissiveIntensity={0.35}
          metalness={0.8}
          roughness={0.2}
        />
      </mesh>

      {/* Curved Overhead Concert Truss */}
      <mesh position={[-0.25, 2.55, -2.0]} rotation={[1.35, 0, 0]}>
        <torusGeometry args={[3.6, 0.08, 8, 48, Math.PI]} />
        <meshStandardMaterial color="#11101d" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Left & Right Vertical Stage LED Screens */}
      <mesh position={[-4.2, 0.15, -2.8]} rotation={[0, 0.45, 0]}>
        <planeGeometry args={[1.25, 2.8]} />
        <meshBasicMaterial color={neonViolet} transparent opacity={0.42} />
      </mesh>
      <mesh position={[3.6, 0.15, -2.8]} rotation={[0, -0.45, 0]}>
        <planeGeometry args={[1.25, 2.8]} />
        <meshBasicMaterial color={neonPink} transparent opacity={0.42} />
      </mesh>

      {/* Overhead Stage Laser Beams */}
      <group ref={lasersGroupRef} position={[-0.25, 3.2, -2.1]}>
        {[-1.6, -0.55, 0.55, 1.6].map((x, idx) => (
          <mesh key={idx} position={[x, -2.4, 0]}>
            <planeGeometry args={[0.09, 7.6]} />
            <meshBasicMaterial
              color={idx % 2 === 0 ? neonPink : neonCyan}
              transparent
              opacity={0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>

      {/* Reflective Concert Stage Floor */}
      <mesh position={[0, -2.18, -0.8]} rotation={[-Math.PI / 2.15, 0, 0]}>
        <planeGeometry args={[16, 10, 1, 1]} />
        <shaderMaterial
          vertexShader={FLOOR_VERT}
          fragmentShader={FLOOR_FRAG}
          uniforms={floorUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Neon Stage Particles */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.055}
          color={neonCyan}
          transparent
          opacity={0.75}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
