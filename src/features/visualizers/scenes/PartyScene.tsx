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

const BACKDROP_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKDROP_FRAG = `
  uniform float uTime;
  uniform float uBeat;
  uniform vec3 uPink;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;

    // Deep arena horizon & stage center wash
    float horizon = exp(-abs(p.y + 0.26) * 3.0);
    float centerGlow = exp(-length(p * vec2(0.75, 1.3)) * 1.35);

    // Dual sweeping stadium spotlight cones from upper truss
    float sweep1 = sin(uTime * 0.72) * 0.48;
    float sweep2 = cos(uTime * 0.56) * 0.52;
    float cone1 = exp(-abs((p.x - sweep1 * (1.0 - p.y)) * 3.2)) * smoothstep(-0.95, 0.9, p.y);
    float cone2 = exp(-abs((p.x - sweep2 * (1.0 - p.y)) * 3.2)) * smoothstep(-0.95, 0.9, p.y);

    // Subtle volumetric haze bands
    float haze = 0.5 + 0.5 * sin(p.x * 3.4 + uTime * 0.42) * cos(p.y * 2.8 - uTime * 0.32);
    float aurora = exp(-abs(p.y - 0.15 - sin(p.x * 2.2 + uTime * 0.6) * 0.16) * 4.5);

    vec3 col = vec3(0.012, 0.008, 0.032);
    col += uViolet * (centerGlow * (0.3 + uBeat * 0.24) + haze * 0.08);
    col += uPink * (cone1 * (0.28 + uBeat * 0.3) + horizon * 0.18 * smoothstep(0.45, -0.85, p.x));
    col += uCyan * (cone2 * (0.28 + uBeat * 0.3) + horizon * 0.18 * smoothstep(-0.45, 0.85, p.x));
    col += mix(uPink, uCyan, 0.5 + 0.5 * sin(p.x * 2.0 + uTime)) * aurora * (0.12 + uBeat * 0.16);

    float edgeFade = smoothstep(1.38, 0.22, length(p * vec2(0.82, 0.95)));
    gl_FragColor = vec4(col * edgeFade, 0.96);
  }
`;

const PORTAL_VERT = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PORTAL_FRAG = `
  uniform float uTime;
  uniform float uBeat;
  uniform vec3 uPink;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 1.5);
    float angle = vUv.x * 6.2831853;

    // Traveling energy pulses around the ring
    float pulse1 = pow(0.5 + 0.5 * sin(angle * 2.0 - uTime * 3.4), 6.0);
    float pulse2 = pow(0.5 + 0.5 * cos(angle * 3.0 + uTime * 2.6), 6.0);

    vec3 grad = mix(uPink, uCyan, 0.5 + 0.5 * sin(angle + uTime * 0.9));
    grad = mix(grad, uViolet, 0.25 * cos(angle * 2.0 - uTime * 0.5));
    vec3 highlight = mix(grad, vec3(1.0), 0.65) * (pulse1 + pulse2) * (0.65 + uBeat * 0.85);

    vec3 col = grad * (0.95 + fresnel * 0.9 + uBeat * 0.35) + highlight;
    gl_FragColor = vec4(col, 0.95);
  }
`;

const LED_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LED_FRAG = `
  uniform float uTime;
  uniform float uBeat;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;

  void main() {
    float cols = 10.0;
    float rows = 26.0;
    float colId = floor(vUv.x * cols);
    float rowId = floor(vUv.y * rows);
    vec2 cell = fract(vec2(vUv.x * cols, vUv.y * rows));

    // Per-column animated equalizer height
    float wave = 0.5 + 0.5 * sin(colId * 1.7 + uTime * 4.4);
    float wave2 = 0.5 + 0.5 * cos(colId * 2.9 - uTime * 3.2);
    float level = clamp(0.2 + (wave * 0.45 + wave2 * 0.35) * (0.55 + uBeat * 0.58), 0.12, 0.95);
    float peakRow = floor(min(rows - 1.0, level * rows + 1.5));

    float activeBar = step(vUv.y, level);
    float isPeak = 1.0 - step(0.5, abs(rowId - peakRow));
    float cellMask = smoothstep(0.12, 0.22, cell.x) * smoothstep(0.88, 0.78, cell.x)
                   * smoothstep(0.15, 0.25, cell.y) * smoothstep(0.85, 0.75, cell.y);

    vec3 barCol = mix(uPrimary, uSecondary, vUv.y);
    vec3 col = barCol * activeBar * cellMask * (0.75 + uBeat * 0.8);
    col += mix(uSecondary, vec3(1.0), 0.6) * isPeak * cellMask * (0.9 + uBeat * 0.6);
    float bg = 0.055 * cellMask;

    gl_FragColor = vec4(col + barCol * bg, 0.9);
  }
`;

const LASER_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LASER_FRAG = `
  uniform float uBeat;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float distFromCenter = abs(vUv.x - 0.5) * 2.0;
    float core = exp(-distFromCenter * 5.6);
    float halo = exp(-distFromCenter * 2.0) * 0.48;
    float verticalFade = smoothstep(0.0, 0.36, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
    float alpha = (core + halo) * verticalFade * (0.36 + uBeat * 0.45);
    gl_FragColor = vec4(uColor * (1.25 + core * 0.95), alpha);
  }
`;

const FLOOR_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLOOR_FRAG = `
  uniform float uTime;
  uniform float uBeat;
  uniform vec3 uPink;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float dist = length(p * vec2(0.82, 1.48));

    // Perspective neon grid lines
    vec2 gridUv = vec2(p.x * 8.0, p.y * 12.0 - uTime * 1.45);
    vec2 grid = abs(fract(gridUv - 0.5) - 0.5) / fwidth(gridUv);
    float line = 1.0 - min(min(grid.x, grid.y), 1.0);

    // Dual expanding beat-synced shockwave rings from center pedestal
    float r1 = fract(uTime * 0.48) * 1.15;
    float r2 = fract(uTime * 0.48 + 0.5) * 1.15;
    float shock1 = exp(-abs(dist - r1) * 22.0) * (1.0 - r1 * 0.75);
    float shock2 = exp(-abs(dist - r2) * 24.0) * (1.0 - r2 * 0.78) * 0.6;
    float shockwave = (shock1 + shock2) * (0.45 + uBeat * 0.8);

    // Center stage specular reflection path
    float centerPath = exp(-abs(p.x + 0.05) * 3.2) * smoothstep(1.0, -0.35, p.y);
    float streak = 0.5 + 0.5 * sin(p.x * 8.0 + p.y * 18.0 - uTime * 2.6);
    float mask = exp(-dist * 1.65);

    vec3 baseTint = mix(uPink, uCyan, smoothstep(-0.65, 0.65, p.x));
    vec3 col = baseTint * (0.26 + streak * 0.48 + centerPath * 0.38) * mask;
    col += mix(uViolet, uCyan, 0.5) * line * 0.24 * mask;
    col += mix(uPink, vec3(1.0), 0.35) * shockwave;

    gl_FragColor = vec4(col + vec3(0.015, 0.01, 0.03), 0.92 * smoothstep(1.22, 0.14, dist));
  }
`;

const BOKEH_VERT = `
  attribute float aScale;
  attribute float aPhase;
  uniform float uTime;
  uniform float uBeat;
  varying float vPhase;
  varying float vBeat;

  void main() {
    vPhase = aPhase;
    vBeat = uBeat;
    vec3 pos = position;
    pos.y = mod(pos.y + uTime * (0.18 + aScale * 0.08) + 4.5, 9.0) - 4.5;
    pos.x += sin(uTime * 0.5 + aPhase) * 0.25;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = (18.0 + aScale * 28.0 + uBeat * 10.0) * (1.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BOKEH_FRAG = `
  uniform vec3 uPink;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  varying float vPhase;
  varying float vBeat;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;

    // Soft photographic bokeh disc with subtle bright rim
    float disc = smoothstep(0.5, 0.18, r);
    float rim = smoothstep(0.18, 0.42, r) * smoothstep(0.5, 0.42, r) * 0.45;
    vec3 col = mix(uPink, uCyan, fract(vPhase * 0.37));
    col = mix(col, uViolet, 0.25);
    float alpha = (disc * 0.28 + rim) * (0.55 + vBeat * 0.45);
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

const LASER_CONFIGS = [
  { x: -1.9, baseAngle: 0.42, amp: 0.22, speed: 1.1, isPink: true },
  { x: -1.1, baseAngle: 0.22, amp: 0.18, speed: 1.35, isPink: false },
  { x: -0.35, baseAngle: 0.07, amp: 0.14, speed: 0.95, isPink: true },
  { x: 0.35, baseAngle: -0.07, amp: 0.14, speed: 0.95, isPink: false },
  { x: 1.1, baseAngle: -0.22, amp: 0.18, speed: 1.35, isPink: true },
  { x: 1.9, baseAngle: -0.42, amp: 0.22, speed: 1.1, isPink: false },
] as const;

export default function PartyScene({
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
}: SceneProps) {
  const { camera } = useThree();
  const orbitalRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const neonPortalRef = useRef<THREE.Mesh>(null);
  const lasersGroupRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const phaseRef = useRef(0);
  const speedRef = useRef(0.6);
  const beatRef = useRef(0);

  const neonPink = useMemo(() => new THREE.Color('#EC4899'), []);
  const neonCyan = useMemo(() => new THREE.Color('#06B6D4'), []);
  const neonViolet = useMemo(() => new THREE.Color('#8B5CF6'), []);

  const stageUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uPink: { value: neonPink },
      uCyan: { value: neonCyan },
      uViolet: { value: neonViolet },
    }),
    [neonPink, neonCyan, neonViolet]
  );

  const leftLedUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uPrimary: { value: neonPink },
      uSecondary: { value: neonViolet },
    }),
    [neonPink, neonViolet]
  );

  const rightLedUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uPrimary: { value: neonCyan },
      uSecondary: { value: neonPink },
    }),
    [neonCyan, neonPink]
  );

  const pinkLaserUniforms = useMemo(
    () => ({
      uBeat: { value: 0 },
      uColor: { value: neonPink },
    }),
    [neonPink]
  );

  const cyanLaserUniforms = useMemo(
    () => ({
      uBeat: { value: 0 },
      uColor: { value: neonCyan },
    }),
    [neonCyan]
  );

  const particleCount = lowPerformance ? 180 : 480;
  const particlePositions = useMemo(() => {
    const arr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 9;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1;
    }
    return arr;
  }, [particleCount]);

  const bokehCount = lowPerformance ? 24 : 56;
  const bokehData = useMemo(() => {
    const pos = new Float32Array(bokehCount * 3);
    const scale = new Float32Array(bokehCount);
    const phase = new Float32Array(bokehCount);
    for (let i = 0; i < bokehCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 9;
      pos[i * 3 + 2] = -0.5 - Math.random() * 4.2;
      scale[i] = 0.4 + Math.random() * 1.4;
      phase[i] = Math.random() * Math.PI * 2;
    }
    return { pos, scale, phase };
  }, [bokehCount]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetSpeed = reducedMotion ? 0.2 : (isPlaying ? 1.25 : 0.4) * intensity;
    const damp = 1 - Math.exp(-3.5 * dt);
    speedRef.current = THREE.MathUtils.lerp(speedRef.current, targetSpeed, damp);
    phaseRef.current += dt * speedRef.current;

    const p = phaseRef.current;
    const rawBeat = isPlaying && !reducedMotion ? Math.pow(0.5 + 0.5 * Math.sin(p * 4.2), 3.0) : 0.15;
    beatRef.current = THREE.MathUtils.lerp(beatRef.current, rawBeat, 1 - Math.exp(-10 * dt));
    const beat = beatRef.current;

    stageUniforms.uTime.value = p;
    stageUniforms.uBeat.value = beat;
    leftLedUniforms.uTime.value = p;
    leftLedUniforms.uBeat.value = beat;
    rightLedUniforms.uTime.value = p + 0.7;
    rightLedUniforms.uBeat.value = beat;
    pinkLaserUniforms.uBeat.value = beat;
    cyanLaserUniforms.uBeat.value = beat;

    if (orbitalRingRef.current) {
      orbitalRingRef.current.rotation.z += dt * 0.42 * speedRef.current;
      orbitalRingRef.current.scale.setScalar(1 + beat * 0.035);
    }

    if (innerRingRef.current) {
      innerRingRef.current.rotation.z -= dt * 0.3 * speedRef.current;
      innerRingRef.current.scale.setScalar(1 + beat * 0.025);
    }

    if (neonPortalRef.current) {
      neonPortalRef.current.scale.setScalar(1 + beat * 0.025);
    }

    if (lasersGroupRef.current && !reducedMotion) {
      lasersGroupRef.current.children.forEach((beam, idx) => {
        const cfg = LASER_CONFIGS[idx];
        if (!cfg) return;
        const dir = idx % 2 === 0 ? 1 : -1;
        beam.rotation.z = cfg.baseAngle + Math.sin(p * cfg.speed + idx * 0.9) * cfg.amp * dir;
      });
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y += dt * (0.035 + beat * 0.03) * speedRef.current;
    }

    if (!reducedMotion) {
      const camDamp = 1 - Math.exp(-4 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.35) * 0.22, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.28) * 0.1 + beat * 0.03, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      <hemisphereLight args={['#a78bfa', '#090714', 0.95]} />
      <directionalLight position={[0, 5, 4]} intensity={1.35} color="#ffffff" />
      <pointLight position={[-3.2, 1.8, 2.2]} intensity={3.0} color={neonPink} />
      <pointLight position={[3.2, 1.8, 2.2]} intensity={2.8} color={neonCyan} />
      <pointLight position={[0, 0.8, -1.5]} intensity={2.4} color={neonViolet} />

      {/* Volumetric Concert Arena Backdrop */}
      <mesh position={[-0.2, 0.4, -5.2]} scale={[19, 11.5, 1]}>
        <planeGeometry args={[1, 1, 1, 1]} />
        <shaderMaterial
          vertexShader={BACKDROP_VERT}
          fragmentShader={BACKDROP_FRAG}
          uniforms={stageUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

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

      {/* Iridescent Traveling-Pulse Neon Portal behind Center Album Artwork */}
      <mesh ref={neonPortalRef} position={[-0.25, 0.35, -1.25]}>
        <torusGeometry args={[2.05, 0.052, 20, 120]} />
        <shaderMaterial
          vertexShader={PORTAL_VERT}
          fragmentShader={PORTAL_FRAG}
          uniforms={stageUniforms}
          transparent
        />
      </mesh>
      <mesh position={[-0.25, 0.35, -1.3]}>
        <torusGeometry args={[2.05, 0.22, 16, 84]} />
        <meshBasicMaterial
          color={neonPink}
          transparent
          opacity={0.24}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Dual Counter-Rotating Orbital Rings */}
      <mesh ref={orbitalRingRef} position={[-0.25, -0.35, 0.15]} rotation={[1.28, 0.08, 0]}>
        <torusGeometry args={[1.82, 0.085, 16, 96]} />
        <meshStandardMaterial
          color={neonCyan}
          emissive={neonPink}
          emissiveIntensity={0.95}
          metalness={0.85}
          roughness={0.15}
          transparent
          opacity={0.9}
        />
      </mesh>

      <mesh ref={innerRingRef} position={[-0.25, 0.35, -0.85]} rotation={[0.45, -0.2, 0]}>
        <torusGeometry args={[1.55, 0.032, 12, 84]} />
        <meshBasicMaterial
          color={neonCyan}
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Illuminated Circular Stage Pedestal */}
      <mesh position={[-0.25, -1.85, -0.4]}>
        <cylinderGeometry args={[1.75, 1.95, 0.16, 48]} />
        <meshStandardMaterial
          color="#0c0a18"
          emissive={neonCyan}
          emissiveIntensity={0.45}
          metalness={0.8}
          roughness={0.2}
        />
      </mesh>

      {/* Curved Overhead Concert Truss */}
      <mesh position={[-0.25, 2.55, -2.0]} rotation={[1.35, 0, 0]}>
        <torusGeometry args={[3.6, 0.08, 8, 48, Math.PI]} />
        <meshStandardMaterial color="#11101d" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Left & Right Animated Equalizer Stage LED Screens */}
      <mesh position={[-4.2, 0.15, -2.8]} rotation={[0, 0.45, 0]}>
        <planeGeometry args={[1.35, 2.95]} />
        <shaderMaterial
          vertexShader={LED_VERT}
          fragmentShader={LED_FRAG}
          uniforms={leftLedUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh position={[3.6, 0.15, -2.8]} rotation={[0, -0.45, 0]}>
        <planeGeometry args={[1.35, 2.95]} />
        <shaderMaterial
          vertexShader={LED_VERT}
          fragmentShader={LED_FRAG}
          uniforms={rightLedUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Volumetric Sweeping Stage Laser Beams */}
      <group ref={lasersGroupRef} position={[-0.25, 3.2, -2.1]}>
        {LASER_CONFIGS.map((cfg, idx) => (
          <mesh key={idx} position={[cfg.x, -2.5, 0]} rotation={[0, 0, cfg.baseAngle]}>
            <planeGeometry args={[0.42, 8.2]} />
            <shaderMaterial
              vertexShader={LASER_VERT}
              fragmentShader={LASER_FRAG}
              uniforms={cfg.isPink ? pinkLaserUniforms : cyanLaserUniforms}
              transparent
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>

      {/* Reflective Concert Stage Floor with Dual Beat Shockwaves & Grid */}
      <mesh position={[0, -2.18, -0.8]} rotation={[-Math.PI / 2.15, 0, 0]}>
        <planeGeometry args={[16, 10, 1, 1]} />
        <shaderMaterial
          vertexShader={FLOOR_VERT}
          fragmentShader={FLOOR_FRAG}
          uniforms={stageUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Floating Photographic Bokeh Light Orbs */}
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bokehData.pos, 3]} />
          <bufferAttribute attach="attributes-aScale" args={[bokehData.scale, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[bokehData.phase, 1]} />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={BOKEH_VERT}
          fragmentShader={BOKEH_FRAG}
          uniforms={stageUniforms}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Neon Stage Particles */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.055}
          color={neonCyan}
          transparent
          opacity={0.78}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
