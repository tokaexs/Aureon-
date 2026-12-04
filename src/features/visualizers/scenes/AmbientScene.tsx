import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ArtworkPalette } from '@/types/sonora';

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
}

const FRESNEL_VERT = `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRESNEL_FRAG = `
  uniform vec3 uWarm;
  uniform vec3 uLavender;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.5);
    vec3 col = mix(uLavender, uWarm, 0.5 + 0.5 * sin(uTime * 0.3 + vNormal.y * 2.2));
    float alpha = 0.08 + fresnel * 0.72;
    gl_FragColor = vec4(col * (0.6 + fresnel * 1.3), alpha);
  }
`;

const WATER_VERT = `
  uniform float uTime;
  varying vec2 vUv;
  varying float vElev;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float w = sin(pos.x * 1.8 + uTime * 0.55) * cos(pos.y * 2.2 - uTime * 0.45) * 0.04;
    pos.z += w;
    vElev = w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const WATER_FRAG = `
  uniform vec3 uWarm;
  uniform vec3 uLavender;
  uniform float uTime;
  varying vec2 vUv;
  varying float vElev;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float dist = length(p * vec2(0.85, 1.55));
    float sunPath = exp(-abs(p.x + 0.06) * 3.4) * smoothstep(1.0, -0.4, p.y);
    float shimmer = 0.5 + 0.5 * sin(p.y * 28.0 - uTime * 1.4 + vElev * 22.0);
    float horizon = exp(-dist * 1.85);

    vec3 base = mix(vec3(0.03, 0.02, 0.055), uLavender * 0.22, horizon);
    vec3 reflectCol = mix(uWarm, uLavender, 0.35) * (sunPath * shimmer * 0.9 + horizon * 0.38);
    gl_FragColor = vec4(base + reflectCol, 0.9 * smoothstep(1.2, 0.15, dist));
  }
`;

export default function AmbientScene({
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
}: SceneProps) {
  const { camera } = useThree();
  const bubblesRef = useRef<THREE.Group>(null);
  const waveRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const phaseRef = useRef(0);
  const motionRef = useRef(0.5);

  const warmCol = useMemo(() => new THREE.Color('#FDBA74'), []);
  const lavenderCol = useMemo(() => new THREE.Color('#A78BFA'), []);
  const blossomCol = useMemo(() => new THREE.Color('#F472B6'), []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWarm: { value: warmCol },
      uLavender: { value: lavenderCol },
    }),
    [warmCol, lavenderCol]
  );

  // Sweeping 3D Silk Wave Curve across the scene
  const waveGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.2, 2.2, -1.5),
      new THREE.Vector3(-3.0, -0.4, -0.3),
      new THREE.Vector3(-0.3, -1.25, 0.4),
      new THREE.Vector3(2.2, 0.45, -0.4),
      new THREE.Vector3(5.6, -0.9, -1.8),
    ]);
    return new THREE.TubeGeometry(curve, lowPerformance ? 48 : 96, 0.22, 16, false);
  }, [lowPerformance]);

  const floatingBubbles = useMemo(
    () => [
      { pos: [-2.85, 1.55, -1.0] as [number, number, number], scale: 0.58, speed: 0.28, phase: 0.2 },
      { pos: [1.55, 1.65, -2.0] as [number, number, number], scale: 0.24, speed: 0.35, phase: 1.5 },
      { pos: [-3.35, -1.55, -0.6] as [number, number, number], scale: 0.92, speed: 0.12, phase: 2.8 },
    ],
    []
  );

  const particleCount = lowPerformance ? 140 : 340;
  const particlePositions = useMemo(() => {
    const arr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 9;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5;
    }
    return arr;
  }, [particleCount]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetMotion = reducedMotion ? 0.12 : (isPlaying ? 0.85 : 0.35) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp);
    phaseRef.current += dt * motionRef.current;

    const p = phaseRef.current;
    uniforms.uTime.value = p;

    if (bubblesRef.current) {
      bubblesRef.current.children.forEach((child, idx) => {
        const cfg = floatingBubbles[idx];
        if (!cfg) return;
        const amp = idx === 2 ? 0.04 : 0.22;
        child.position.y = cfg.pos[1] + Math.sin(p * cfg.speed + cfg.phase) * amp;
      });
    }

    if (waveRef.current && !reducedMotion) {
      waveRef.current.position.y = Math.sin(p * 0.35) * 0.08;
    }

    if (ringRef.current) {
      const pulse = 1 + Math.sin(p * 0.8) * 0.015;
      ringRef.current.scale.setScalar(pulse);
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y += dt * 0.012 * motionRef.current;
    }

    if (!reducedMotion) {
      const camDamp = 1 - Math.exp(-4 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.12) * 0.14, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.1) * 0.08, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      <ambientLight intensity={0.35} />
      <pointLight position={[-0.25, 0.3, -0.5]} intensity={2.2} color={warmCol} />
      <pointLight position={[3.2, 1.4, 1.0]} intensity={1.6} color={blossomCol} />
      <pointLight position={[-3.5, 1.0, 1.5]} intensity={1.4} color={lavenderCol} />

      {/* Warm Golden-Amber Halo Ring Portal behind Artwork */}
      <mesh ref={ringRef} position={[-0.25, 0.12, -0.5]}>
        <torusGeometry args={[1.72, 0.028, 16, 120]} />
        <meshBasicMaterial color={warmCol} transparent opacity={0.9} />
      </mesh>
      <mesh position={[-0.25, 0.12, -0.55]}>
        <torusGeometry args={[1.72, 0.14, 16, 100]} />
        <meshBasicMaterial
          color={warmCol}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Flowing Translucent Silk Wave Ribbon */}
      <mesh ref={waveRef} geometry={waveGeometry}>
        <shaderMaterial
          vertexShader={FRESNEL_VERT}
          fragmentShader={FRESNEL_FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Floating Glass Bubbles & Half-Submerged Dome */}
      <group ref={bubblesRef}>
        {floatingBubbles.map((b, idx) => (
          <mesh key={idx} position={b.pos} scale={b.scale}>
            <sphereGeometry args={[1, lowPerformance ? 20 : 36, lowPerformance ? 20 : 36]} />
            <shaderMaterial
              vertexShader={FRESNEL_VERT}
              fragmentShader={FRESNEL_FRAG}
              uniforms={uniforms}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>

      {/* Right-Side Rocky Outcrop & Luminous Blossom Tree */}
      <group position={[3.25, -1.55, -1.9]}>
        <mesh scale={[1.65, 0.6, 1.1]} rotation={[0.05, -0.4, 0.08]}>
          <dodecahedronGeometry args={[1.0, 1]} />
          <meshStandardMaterial color="#120e1c" roughness={0.88} metalness={0.2} />
        </mesh>
        <mesh position={[-0.2, 0.85, 0.1]} rotation={[0, 0, -0.15]}>
          <cylinderGeometry args={[0.06, 0.12, 1.1, 8]} />
          <meshStandardMaterial color="#1f1628" roughness={0.9} />
        </mesh>
        <mesh position={[-0.3, 1.55, 0.1]} scale={[1.15, 0.62, 0.9]}>
          <icosahedronGeometry args={[0.85, 1]} />
          <meshStandardMaterial
            color={blossomCol}
            emissive={warmCol}
            emissiveIntensity={0.65}
            roughness={0.55}
          />
        </mesh>
      </group>

      {/* Calm Reflective Sunset/Twilight Lake */}
      <mesh position={[0, -2.18, -0.8]} rotation={[-Math.PI / 2.15, 0, 0]}>
        <planeGeometry args={[16, 10, lowPerformance ? 20 : 44, lowPerformance ? 20 : 44]} />
        <shaderMaterial
          vertexShader={WATER_VERT}
          fragmentShader={WATER_FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Soft Sunset Dust Motes */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.04}
          color={warmCol}
          transparent
          opacity={0.55}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
