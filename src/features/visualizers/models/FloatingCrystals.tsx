import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFModel } from './GLTFModel';

interface FloatingCrystalsProps {
  isPlaying: boolean;
  intensity: number;
  reducedMotion: boolean;
}

const CRYSTAL_BASE_Y = [1.25, 1.3, -0.35, -0.3] as const;

export function FloatingCrystals({
  isPlaying,
  intensity,
  reducedMotion,
}: FloatingCrystalsProps) {
  const groupRef = useRef<THREE.Group>(null);
  const phaseRef = useRef(0);
  const speedRef = useRef(0.5);

  useFrame((_, delta) => {
    if (reducedMotion || !groupRef.current) return;
    const dt = Math.min(delta, 0.05);
    const targetSpeed = (isPlaying ? 1.1 : 0.35) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    speedRef.current = THREE.MathUtils.lerp(speedRef.current, targetSpeed, damp);
    phaseRef.current += dt * speedRef.current;

    const p = phaseRef.current;
    const beat = isPlaying ? Math.pow(0.5 + 0.5 * Math.sin(p * 3.8), 3) : 0;
    groupRef.current.children.forEach((child, idx) => {
      child.rotation.y += dt * (0.36 + idx * 0.09) * speedRef.current;
      child.rotation.x = Math.sin(p * 0.8 + idx * 1.1) * 0.14;
      child.rotation.z = Math.cos(p * 0.65 + idx * 1.7) * 0.1;
      child.position.y = CRYSTAL_BASE_Y[idx] + Math.sin(p * 1.35 + idx * 1.4) * 0.18;
      child.scale.setScalar(1 + beat * 0.06);
    });
  });

  return (
    <group ref={groupRef}>
      <group position={[-2.35, CRYSTAL_BASE_Y[0], -0.5]}>
        <GLTFModel url="./models/DispersionTest.glb" scale={1.1} fallbackColor="#A78BFA" />
      </group>

      <group position={[1.75, CRYSTAL_BASE_Y[1], -0.45]}>
        <GLTFModel url="./models/USDShaderBallForGltf.glb" scale={0.95} fallbackColor="#22D3EE" />
      </group>

      <group position={[-2.55, CRYSTAL_BASE_Y[2], -0.85]}>
        <GLTFModel url="./models/IridescenceLamp.glb" scale={0.95} fallbackColor="#EC4899" />
      </group>

      <group position={[1.9, CRYSTAL_BASE_Y[3], -0.85]}>
        <GLTFModel url="./models/DispersionTest.glb" scale={0.85} fallbackColor="#38BDF8" />
      </group>
    </group>
  );
}
