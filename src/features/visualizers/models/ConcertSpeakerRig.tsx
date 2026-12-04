import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFModel } from './GLTFModel';

interface ConcertSpeakerRigProps {
  isPlaying: boolean;
  intensity: number;
  reducedMotion: boolean;
}

export function ConcertSpeakerRig({
  isPlaying,
  intensity,
  reducedMotion,
}: ConcertSpeakerRigProps) {
  const leftRef = useRef<THREE.Group>(null);
  const rightRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (reducedMotion || !isPlaying) return;
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 7.5 * intensity) * 0.03;
    if (leftRef.current) leftRef.current.scale.setScalar(pulse);
    if (rightRef.current) rightRef.current.scale.setScalar(pulse);
  });

  return (
    <>
      {/* Left Speaker Tower */}
      <group ref={leftRef} position={[-3.35, -0.75, -1.45]} rotation={[0, 0.42, 0]}>
        <GLTFModel url="./models/BoomBox.glb" scale={2.15} fallbackColor="#EC4899" />
        {/* Illuminated Stage Pedestal */}
        <mesh position={[0, -0.92, 0]}>
          <cylinderGeometry args={[0.95, 1.08, 0.35, 32]} />
          <meshStandardMaterial
            color="#0b0916"
            emissive="#EC4899"
            emissiveIntensity={0.25}
            metalness={0.85}
            roughness={0.25}
          />
        </mesh>
      </group>

      {/* Right Speaker Tower */}
      <group ref={rightRef} position={[2.85, -0.75, -1.45]} rotation={[0, -0.42, 0]}>
        <GLTFModel url="./models/BoomBox.glb" scale={2.15} fallbackColor="#06B6D4" />
        {/* Illuminated Stage Pedestal */}
        <mesh position={[0, -0.92, 0]}>
          <cylinderGeometry args={[0.95, 1.08, 0.35, 32]} />
          <meshStandardMaterial
            color="#0b0916"
            emissive="#06B6D4"
            emissiveIntensity={0.25}
            metalness={0.85}
            roughness={0.25}
          />
        </mesh>
      </group>
    </>
  );
}
