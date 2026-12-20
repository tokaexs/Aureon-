import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface Props {
  audio: { current: { bass: number; mid: number; beat: number } };
  cols: { c1: THREE.Color; c2: THREE.Color; c3: THREE.Color };
  move: number;
  lowPerformance: boolean;
}

/** Silhouettes with raised arms, drawn once to a texture. */
function crowdTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!;
  let n = seed;
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  g.fillStyle = g.strokeStyle = '#020104';
  g.lineCap = 'round';
  for (let x = 0; x < 2048; x += 46 + r() * 34) {
    const y = 165 + r() * 80;
    const s = 26 + r() * 12;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(x, y + s * 4, s * 2.1, s * 3.3, 0, 0, Math.PI * 2);
    g.fill();
    if (r() > 0.55) {
      const side = r() > 0.5 ? 1 : -1;
      const hx = x + side * (30 + r() * 45);
      const hy = 30 + r() * 80;
      g.lineWidth = s * 0.65;
      g.beginPath();
      g.moveTo(x + side * s, y + s * 2);
      g.quadraticCurveTo(x + side * 80, y, hx, hy);
      g.stroke();
      g.beginPath();
      g.arc(hx, hy, s * 0.48, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillRect(0, 370, 2048, 142);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

const WALL = `
uniform float uTime, uBass, uBeat; uniform vec3 uA, uB; varying vec2 vUv;
void main(){
  vec2 grid = vec2(150.0, 54.0);
  vec2 id = floor(vUv * grid) / grid;
  float led = smoothstep(0.48, 0.15, length(fract(vUv * grid) - 0.5));
  float d = length((id - 0.5) * vec2(2.6, 1.0));
  float rings = pow(0.5 + 0.5 * sin(d * 16.0 - uTime * 4.0), 6.0);
  float sweep = pow(0.5 + 0.5 * sin(id.x * 9.0 + id.y * 5.0 + uTime * 1.3), 4.0);
  vec3 col = mix(uA, uB, sweep) * (rings * (0.25 + uBass) + sweep * 0.18 + uBeat * 0.12);
  float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(1.0, 0.6, vUv.y);
  gl_FragColor = vec4(col * led * edge, 1.0);
  #include <colorspace_fragment>
}`;

const GLOW = `
uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(uColor, pow(max(1.0 - d, 0.0), 2.0) * uOpacity);
  #include <colorspace_fragment>
}`;

function Glow({
  color,
  opacity,
  position,
  scale,
}: {
  color: THREE.Color;
  opacity: number;
  position: [number, number, number];
  scale: [number, number, number];
}) {
  const uniforms = useMemo(
    () => ({ uColor: { value: color.clone() }, uOpacity: { value: opacity } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  uniforms.uColor.value.copy(color);
  uniforms.uOpacity.value = opacity;
  return (
    <mesh position={position} scale={scale}>
      <planeGeometry />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={VERT}
        fragmentShader={GLOW}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

export function ClubLayer({ audio, cols, move, lowPerformance }: Props) {
  const count = lowPerformance ? 140 : 450;
  const confetti = useRef<THREE.InstancedMesh>(null);
  const front = useRef<THREE.Mesh>(null);
  const back = useRef<THREE.Mesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const [texA, texB] = useMemo(() => [crowdTexture(11), crowdTexture(97)], []);
  useEffect(() => () => {
    texA.dispose();
    texB.dispose();
  }, [texA, texB]);
  const bits = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 16,
        z: Math.random() * 12 - 5,
        y: Math.random() * 9,
        v: 0.35 + Math.random() * 0.6,
        p: Math.random() * 6,
      })),
    [count]
  );
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBass: { value: 0 },
      uBeat: { value: 0 },
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
    }),
    []
  );

  useLayoutEffect(() => {
    const list = [cols.c1, cols.c2, new THREE.Color('#ffd27a'), new THREE.Color('#ffffff')];
    bits.forEach((_, i) => confetti.current?.setColorAt(i, list[i % 4]));
    if (confetti.current?.instanceColor) confetti.current.instanceColor.needsUpdate = true;
  }, [bits, cols]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const a = audio.current;
    uniforms.uTime.value = t * move;
    uniforms.uBass.value = a.bass;
    uniforms.uBeat.value = a.beat * move;
    uniforms.uA.value.copy(cols.c1);
    uniforms.uB.value.copy(cols.c2);
    if (front.current) front.current.position.y = -0.45 + a.beat * 0.12 * move;
    if (back.current) back.current.position.y = -0.3 + Math.sin(t * 6.5) * 0.04 * move;
    const m = confetti.current;
    if (!m) return;
    bits.forEach((b, i) => {
      const y = 7 - ((b.y + t * b.v * move) % 9);
      dummy.position.set(b.x + Math.sin(t + b.p) * 0.3, y, b.z);
      dummy.rotation.set(t * 2 * move + b.p, t * 3 * move + b.p, b.p);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <mesh position={[0, 3, -11]}>
        <planeGeometry args={[26, 10]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={VERT}
          fragmentShader={WALL}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* stage haze */}
      <Glow color={cols.c1} opacity={0.16} position={[-5, 0.5, -4]} scale={[11, 6, 1]} />
      <Glow color={cols.c2} opacity={0.16} position={[5, 1, -4]} scale={[11, 6, 1]} />
      {/* anamorphic lens streak */}
      <Glow color={cols.c2} opacity={0.4} position={[0, 0.95, 1.6]} scale={[14, 0.14, 1]} />

      <instancedMesh key={count} ref={confetti} args={[undefined, undefined, count]} frustumCulled={false}>
        <planeGeometry args={[0.045, 0.085]} />
        <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>

      <mesh ref={back} position={[0.3, -0.3, 6]} renderOrder={20}>
        <planeGeometry args={[14, 3.2]} />
        <meshBasicMaterial map={texB} transparent opacity={0.75} depthWrite={false} />
      </mesh>
      <mesh ref={front} position={[0, -0.45, 7]} renderOrder={21}>
        <planeGeometry args={[12, 3]} />
        <meshBasicMaterial map={texA} transparent depthWrite={false} />
      </mesh>
    </>
  );
}
