import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFModel } from './GLTFModel';

interface FloatingCrystalsProps {
  isPlaying: boolean;
  intensity: number;
  reducedMotion: boolean;
}

export function FloatingCrystals({
  isPlaying,
  intensity,
  reducedMotion,
}: FloatingCrystalsProps) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (reducedMotion || !groupRef.current) return;
    const speed = (isPlaying ? 1.1 : 0.35) * intensity;
    const t = state.clock.elapsedTime;

    groupRef.current.children.forEach((child, idx) => {
      child.rotation.y += delta * (0.32 + idx * 0.08) * speed;
      child.position.y += Math.sin(t * 1.3 * speed + idx * 1.4) * 0.0018;
    });
  });

  return (
    <group ref={groupRef}>
      {/* Refractive Crystal / Dispersion Sculpture — Top Left */}
      <group position={[-2.35, 1.25, -0.5]}>
        <GLTFModel url="./models/DispersionTest.glb" scale={1.1} fallbackColor="#A78BFA" />
      </group>

      {/* Iridescent Geometric Sculpture — Top Right */}
      <group position={[1.75, 1.3, -0.45]}>
        <GLTFModel url="./models/USDShaderBallForGltf.glb" scale={0.95} fallbackColor="#22D3EE" />
      </group>

      {/* Iridescent Lamp / Orb Accent — Mid Left */}
      <group position={[-2.55, -0.35, -0.85]}>
        <GLTFModel url="./models/IridescenceLamp.glb" scale={0.95} fallbackColor="#EC4899" />
      </group>

      {/* Sculptural Crystal — Mid Right */}
      <group position={[1.9, -0.3, -0.85]}>
        <GLTFModel url="./models/DispersionTest.glb" scale={0.85} fallbackColor="#38BDF8" />
      </group>
    </group>
  );
}
