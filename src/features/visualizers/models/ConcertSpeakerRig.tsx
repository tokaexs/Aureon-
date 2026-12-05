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
  const phaseRef = useRef(0);
  const ampRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetAmp = reducedMotion || !isPlaying ? 0 : 0.055;
    const damp = 1 - Math.exp(-6 * dt);
    ampRef.current = THREE.MathUtils.lerp(ampRef.current, targetAmp, damp);
    phaseRef.current += dt * 5.2 * Math.max(0.25, intensity);

    const kick = Math.pow(Math.max(0, Math.sin(phaseRef.current)), 4);
    const pulse = 1 + kick * ampRef.current;
    const tilt = kick * ampRef.current * 0.45;
    if (leftRef.current) {
      leftRef.current.scale.setScalar(pulse);
      leftRef.current.rotation.x = -tilt;
    }
    if (rightRef.current) {
      rightRef.current.scale.setScalar(pulse);
      rightRef.current.rotation.x = -tilt;
    }
  });

  return (
    <>
      {/* Left Speaker Tower */}
      <group ref={leftRef} position={[-3.35, -0.75, -1.45]} rotation={[0, 0.42, 0]}>
        <GLTFModel url="./models/BoomBox.glb" scale={2.15} fallbackColor="#EC4899" />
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
