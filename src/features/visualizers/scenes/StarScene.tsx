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

const SKY_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = `
  uniform float uTime;
  uniform vec3 uPrimary;
  uniform vec3 uAccent;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;

    // Diagonal Milky-Way stardust band
    float bandCoord = p.y * 0.85 - p.x * 0.42 + sin(p.x * 1.6 + uTime * 0.08) * 0.14;
    float milkyWay = exp(-bandCoord * bandCoord * 3.8);

    // Gentle celestial aurora mist
    float wave = 0.5 + 0.5 * sin(p.x * 1.9 + uTime * 0.12) * cos(p.y * 1.6 - uTime * 0.1);
    float radial = 1.0 - smoothstep(0.15, 1.45, length(p * vec2(0.82, 1.02)));

    vec3 deepNight = vec3(0.009, 0.014, 0.036);
    vec3 celestialBlue = vec3(0.14, 0.25, 0.55);
    vec3 softViolet = mix(vec3(0.24, 0.18, 0.48), uPrimary * 0.38 + uAccent * 0.32, 0.4);

    vec3 col = deepNight;
    col += celestialBlue * milkyWay * (0.22 + 0.08 * wave);
    col += softViolet * wave * radial * 0.26;
    gl_FragColor = vec4(col, 0.96);
  }
`;

const STAR_DOT_VERT = `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  varying float vTwinkle;
  varying float vPhase;
  varying float vSize;

  void main() {
    vPhase = aPhase;
    vSize = aSize;
    vTwinkle = 0.52 + 0.48 * sin(uTime * 1.35 + aPhase * 3.1);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (20.0 / max(1.5, -mvPos.z)) * (0.85 + 0.22 * vTwinkle);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_DOT_FRAG = `
  varying float vTwinkle;
  varying float vPhase;
  varying float vSize;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;

    float core = exp(-r * 11.0);
    float halo = smoothstep(0.5, 0.0, r) * 0.38;

    // Subtle 4-point celestial star glint on larger stars
    float glintWeight = smoothstep(2.4, 3.6, vSize);
    float crossX = exp(-abs(c.y) * 28.0) * smoothstep(0.45, 0.0, abs(c.x));
    float crossY = exp(-abs(c.x) * 28.0) * smoothstep(0.45, 0.0, abs(c.y));
    float glint = (crossX + crossY) * 0.45 * glintWeight;

    vec3 warmWhite = vec3(0.97, 0.96, 1.0);
    vec3 starBlue = vec3(0.56, 0.78, 1.0);
    vec3 softLavender = vec3(0.78, 0.7, 1.0);
    vec3 col = mix(starBlue, softLavender, fract(vPhase * 0.618));
    col = mix(col, warmWhite, clamp(core + glint, 0.0, 1.0));

    float alpha = (core + halo + glint) * vTwinkle;
    gl_FragColor = vec4(col * (1.0 + core * 0.75), alpha);
  }
`;

const COMET_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COMET_FRAG = `
  uniform float uAlpha;
  varying vec2 vUv;

  void main() {
    // Tapered shooting star tail from left (tail) to right (bright head)
    float head = smoothstep(0.75, 1.0, vUv.x);
    float tail = smoothstep(0.0, 0.95, vUv.x);
    float width = exp(-abs(vUv.y - 0.5) * 14.0);
    vec3 col = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.98, 1.0), head);
    float alpha = tail * tail * width * uAlpha;
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

interface StarSeed {
  bx: number;
  by: number;
  bz: number;
  vx: number;
  vy: number;
  phase: number;
  orbitR: number;
  orbitSpeed: number;
}

export default function StarScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
}: SceneProps) {
  const { camera } = useThree();
  const pointsGeomRef = useRef<THREE.BufferGeometry>(null);
  const linesGeomRef = useRef<THREE.BufferGeometry>(null);
  const comet1Ref = useRef<THREE.Mesh>(null);
  const comet2Ref = useRef<THREE.Mesh>(null);

  const phaseRef = useRef(0);
  const motionRef = useRef(0.45);

  const starCount = lowPerformance ? 72 : 124;
  const maxConnections = lowPerformance ? 240 : 520;
  const connectDist = lowPerformance ? 2.15 : 2.3;
  const connectDistSq = connectDist * connectDist;

  const primaryCol = useMemo(() => new THREE.Color(palette.primary), [palette.primary]);
  const accentCol = useMemo(() => new THREE.Color(palette.accent), [palette.accent]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPrimary: { value: primaryCol.clone() },
      uAccent: { value: accentCol.clone() },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const comet1Uniforms = useMemo(() => ({ uAlpha: { value: 0 } }), []);
  const comet2Uniforms = useMemo(() => ({ uAlpha: { value: 0 } }), []);

  const { seeds, starPositions, starSizes, starPhases, linePositions, lineColors } = useMemo(() => {
    const s: StarSeed[] = [];
    const pos = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      const bx = (Math.random() - 0.5) * 12.8;
      const by = (Math.random() - 0.5) * 7.0;
      const bz = (Math.random() - 0.5) * 4.5 - 1.0;
      const phase = Math.random() * Math.PI * 2;
      s.push({
        bx,
        by,
        bz,
        vx: (Math.random() - 0.5) * 0.24,
        vy: (Math.random() - 0.5) * 0.16,
        phase,
        orbitR: 0.25 + Math.random() * 0.65,
        orbitSpeed: 0.18 + Math.random() * 0.32,
      });
      pos[i * 3] = bx;
      pos[i * 3 + 1] = by;
      pos[i * 3 + 2] = bz;
      sizes[i] = 1.4 + Math.random() * 2.4;
      phases[i] = phase;
    }

    return {
      seeds: s,
      starPositions: pos,
      starSizes: sizes,
      starPhases: phases,
      linePositions: new Float32Array(maxConnections * 2 * 3),
      lineColors: new Float32Array(maxConnections * 2 * 3),
    };
  }, [starCount, maxConnections]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetMotion = reducedMotion ? 0.12 : (isPlaying ? 0.72 : 0.3) * intensity;
    const damp = 1 - Math.exp(-2.6 * dt);
    motionRef.current = THREE.MathUtils.lerp(motionRef.current, targetMotion, damp);
    phaseRef.current += dt * motionRef.current;

    const p = phaseRef.current;
    uniforms.uTime.value = p;
    uniforms.uPrimary.value.lerp(primaryCol, damp);
    uniforms.uAccent.value.lerp(accentCol, damp);

    // Update smoothly chasing & drifting star positions
    for (let i = 0; i < starCount; i++) {
      const seed = seeds[i];
      const t = p * seed.orbitSpeed + seed.phase;
      let x = seed.bx + Math.sin(t) * seed.orbitR + p * seed.vx;
      let y = seed.by + Math.cos(t * 0.85) * seed.orbitR * 0.75 + p * seed.vy;
      x = ((((x + 6.6) % 13.2) + 13.2) % 13.2) - 6.6;
      y = ((((y + 3.7) % 7.4) + 7.4) % 7.4) - 3.7;

      starPositions[i * 3] = x;
      starPositions[i * 3 + 1] = y;
      starPositions[i * 3 + 2] = seed.bz + Math.sin(t * 0.5) * 0.25;
    }

    if (pointsGeomRef.current) {
      const attr = pointsGeomRef.current.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }

    // Join nearby stars with chasing constellation lines
    let segCount = 0;
    for (let i = 0; i < starCount && segCount < maxConnections; i++) {
      const ax = starPositions[i * 3];
      const ay = starPositions[i * 3 + 1];
      const az = starPositions[i * 3 + 2];

      for (let j = i + 1; j < starCount && segCount < maxConnections; j++) {
        const bx = starPositions[j * 3];
        const by = starPositions[j * 3 + 1];
        const bz = starPositions[j * 3 + 2];

        const dx = ax - bx;
        const dy = ay - by;
        const dz = az - bz;
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq < connectDistSq) {
          const dist = Math.sqrt(dSq);
          const fade = 1 - dist / connectDist;
          const pulse = 0.52 + 0.48 * Math.sin(p * 1.6 + (i + j) * 0.35);
          const alpha = fade * fade * pulse * 0.62;

          const base = segCount * 6;
          linePositions[base] = ax;
          linePositions[base + 1] = ay;
          linePositions[base + 2] = az;
          linePositions[base + 3] = bx;
          linePositions[base + 4] = by;
          linePositions[base + 5] = bz;

          lineColors[base] = 0.55 * alpha;
          lineColors[base + 1] = 0.78 * alpha;
          lineColors[base + 2] = 1.0 * alpha;
          lineColors[base + 3] = 0.8 * alpha;
          lineColors[base + 4] = 0.7 * alpha;
          lineColors[base + 5] = 1.0 * alpha;

          segCount++;
        }
      }
    }

    if (linesGeomRef.current) {
      const posAttr = linesGeomRef.current.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = linesGeomRef.current.getAttribute('color') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      linesGeomRef.current.setDrawRange(0, segCount * 2);
    }

    // Serene slow shooting stars gliding periodically across the sky
    if (!reducedMotion) {
      const c1 = (p * 0.14) % 1;
      if (comet1Ref.current) {
        comet1Ref.current.position.set(-7 + c1 * 14, 2.8 - c1 * 2.2, -3.4);
        comet1Uniforms.uAlpha.value = Math.sin(c1 * Math.PI) * (c1 < 0.65 ? 0.65 : 0.0);
      }

      const c2 = ((p * 0.11) + 0.52) % 1;
      if (comet2Ref.current) {
        comet2Ref.current.position.set(-7 + c2 * 14, -0.5 - c2 * 1.8, -3.8);
        comet2Uniforms.uAlpha.value = Math.sin(c2 * Math.PI) * (c2 < 0.6 ? 0.52 : 0.0);
      }

      const camDamp = 1 - Math.exp(-2.2 * dt);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(p * 0.09) * 0.18, camDamp);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(p * 0.07) * 0.1, camDamp);
      camera.lookAt(0, 0, 0);
    }
  });

  return (
    <>
      {/* Tranquil Deep Night Sky & Milky-Way Backdrop */}
      <mesh position={[0, 0, -5.0]} scale={[19, 12, 1]}>
        <planeGeometry args={[1, 1, 1, 1]} />
        <shaderMaterial
          vertexShader={SKY_VERT}
          fragmentShader={SKY_FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Gentle Shooting Stars */}
      <mesh ref={comet1Ref} rotation={[0, 0, -0.16]}>
        <planeGeometry args={[2.1, 0.14]} />
        <shaderMaterial
          vertexShader={COMET_VERT}
          fragmentShader={COMET_FRAG}
          uniforms={comet1Uniforms}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <mesh ref={comet2Ref} rotation={[0, 0, -0.13]}>
        <planeGeometry args={[1.7, 0.12]} />
        <shaderMaterial
          vertexShader={COMET_VERT}
          fragmentShader={COMET_FRAG}
          uniforms={comet2Uniforms}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Constellation Joining Lines */}
      <lineSegments frustumCulled={false}>
        <bufferGeometry ref={linesGeomRef}>
          <bufferAttribute attach="attributes-position" args={[linePositions, 3]} />
          <bufferAttribute attach="attributes-color" args={[lineColors, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          vertexColors
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>

      {/* Luminous Twinkling Star Dots */}
      <points frustumCulled={false}>
        <bufferGeometry ref={pointsGeomRef}>
          <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[starSizes, 1]} />
          <bufferAttribute attach="attributes-aPhase" args={[starPhases, 1]} />
        </bufferGeometry>
        <shaderMaterial
          vertexShader={STAR_DOT_VERT}
          fragmentShader={STAR_DOT_FRAG}
          uniforms={uniforms}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}
