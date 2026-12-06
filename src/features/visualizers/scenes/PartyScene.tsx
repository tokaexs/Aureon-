import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ArtworkPalette } from '@/types/sonora';
import { audioEngine } from '@/utils/audioAnalyser';

/**
 * SONORA — PARTY MODE · "Chrome Aurora Arena"
 *
 * A faceted liquid-chrome core that breathes with the bass, caged by
 * gyroscope rings, standing on a mirror-dark arena floor with a polar neon
 * grid, beat-triggered shockwaves, a 3-ring radial spectrum (with reflections),
 * sweeping laser fans, orbiting chrome shards and drifting stardust.
 *
 *  • Colours are pulled from the album-art `palette` (primary / secondary /
 *    accent style keys, or `colors[]`), boosted for neon vibrancy, with a
 *    pink / cyan / violet fallback.
 *  • Pass real FFT data via the optional `bands` prop (0..1 or 0..255, any
 *    length, low → high frequency). Without it a procedural 124-BPM groove
 *    drives everything, scaled by `intensity` and `isPlaying`.
 *  • The scene positions its own camera (set CAMERA_RIG to false to opt out).
 *  • Optional: <Bloom intensity={1.2} luminanceThreshold={0.15} mipmapBlur />
 *    from @react-three/postprocessing for extra glow.
 *  • reducedMotion softens beat flashes and slows everything down.
 */
interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  bands?: ArrayLike<number>;
}

const CAMERA_RIG = true;
const BPM = 124;
const BANDS = 64;
const FLOOR_Y = -1.6;

/* -------------------------------------------------------------------------- */
/*  Types + palette                                                            */
/* -------------------------------------------------------------------------- */

interface Audio {
  bands: Float32Array;
  bass: number;
  mid: number;
  high: number;
  beat: number;
  sinceBeat: number;
  prevPhase: number;
  prevBass: number;
}
type AudioRef = React.MutableRefObject<Audio>;

interface Cols {
  c1: THREE.Color;
  c2: THREE.Color;
  c3: THREE.Color;
}

function vivid(value: unknown, fallback: string) {
  const c = new THREE.Color(fallback);
  if (typeof value === 'string' && /^(#|rgb|hsl)/i.test(value.trim())) {
    c.set(value.trim());
  }
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(hsl.s, 0.78), Math.min(Math.max(hsl.l, 0.5), 0.62));
  return c;
}

function buildCols(palette: ArtworkPalette): Cols {
  // Shiny Red & Black theme for Pop / Party mood
  if (palette?.primary === '#EF4444' && palette?.secondary === '#18050A') {
    return {
      c1: new THREE.Color('#FF1E42'),
      c2: new THREE.Color('#991B1B'),
      c3: new THREE.Color('#140306'),
    };
  }
  // Party Prism theme (Sky Blue, Pink, Purple)
  if (palette?.primary === '#38BDF8' && palette?.secondary === '#EC4899') {
    return {
      c1: new THREE.Color('#38BDF8'),
      c2: new THREE.Color('#EC4899'),
      c3: new THREE.Color('#A855F7'),
    };
  }
  const p = (palette ?? {}) as unknown as Record<string, unknown>;
  const list = Array.isArray(p.colors) ? (p.colors as unknown[]) : [];
  const pick = (keys: string[], idx: number) => {
    for (const k of keys) if (typeof p[k] === 'string') return p[k];
    return list[idx];
  };
  const c1 = vivid(pick(['primary', 'dominant', 'vibrant', 'accent'], 0), '#FF2DAA');
  const c2 = vivid(pick(['secondary', 'lightVibrant', 'muted'], 1), '#00D9FF');
  const c3 = vivid(pick(['tertiary', 'darkVibrant', 'accent'], 2), '#7954FF');

  // Keep the three hues distinct so the scene always has contrast.
  const h1 = { h: 0, s: 0, l: 0 };
  const h2 = { h: 0, s: 0, l: 0 };
  const h3 = { h: 0, s: 0, l: 0 };
  c1.getHSL(h1);
  c2.getHSL(h2);
  c3.getHSL(h3);
  const dist = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  if (dist(h1.h, h2.h) < 0.09) c2.setHSL((h1.h + 0.5) % 1, h2.s, h2.l);
  c2.getHSL(h2);
  if (dist(h3.h, h1.h) < 0.09 || dist(h3.h, h2.h) < 0.09) {
    c3.setHSL((h1.h + 0.75) % 1, h3.s, h3.l);
  }
  return { c1, c2, c3 };
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let glowTex: THREE.CanvasTexture | null = null;
function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/* -------------------------------------------------------------------------- */
/*  Shaders                                                                    */
/* -------------------------------------------------------------------------- */

const ORB_VERT = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uBeat;
varying vec3 vWorld;
varying vec3 vNormalW;

vec3 displace(vec3 p) {
  vec3 n = normalize(p);
  float w  = sin(n.x*3.0 + uTime*0.85) * sin(n.y*2.4 + uTime*1.1) * sin(n.z*3.4 - uTime*0.65);
  float w2 = sin(n.x*6.2 - uTime*1.4) * sin(n.y*5.4 + uTime*1.0) * sin(n.z*6.8 + uTime*1.6);
  float d = w*(0.065 + uBass*0.32) + w2*(0.018 + uBass*0.07) + uBeat*0.055;
  return p + n*d;
}

void main() {
  vec3 p = displace(position);
  // Smooth finite-difference normal on the unit sphere for silky liquid chrome
  vec3 n = normalize(position);
  vec3 t1 = normalize(cross(abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n));
  vec3 t2 = cross(n, t1);
  float eps = 0.025;
  vec3 p1 = displace(normalize(n + t1 * eps) * length(position));
  vec3 p2 = displace(normalize(n + t2 * eps) * length(position));
  vec3 smoothN = normalize(cross(p1 - p, p2 - p));
  if (dot(smoothN, n) < 0.0) smoothN = -smoothN;

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * smoothN);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ORB_FRAG = /* glsl */ `
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
uniform float uTime; uniform float uBeat; uniform float uBass;
varying vec3 vWorld;
varying vec3 vNormalW;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 nrm = normalize(vNormalW);
  vec3 v = normalize(cameraPosition - vWorld);
  float ndv = max(dot(nrm, v), 0.0);
  float fres = pow(1.0 - ndv, 3.0);
  vec3 r = reflect(-v, nrm);

  // Studio softbox & arena horizon reflections
  float horizon = smoothstep(-0.18, 0.22, r.y);
  float studioTop = pow(max(dot(r, normalize(vec3(0.35, 0.9, 0.4))), 0.0), 28.0);
  float studioRim = pow(max(dot(r, normalize(vec3(-0.75, 0.35, 0.55))), 0.0), 18.0);
  float ribbon = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(r.y * 4.5 + r.x * 1.8 + uTime * 0.3));

  vec3 envDark = vec3(0.015, 0.012, 0.028);
  vec3 envWarm = mix(uC3 * 0.45, uC1 * 0.85, ribbon);
  vec3 col = mix(envDark, envWarm, horizon * 0.75);
  col += vec3(1.0, 0.98, 1.0) * studioTop * 1.65;
  col += uC2 * studioRim * 1.5;

  // Subtle chromatic Fresnel edge
  vec3 rimCol = mix(uC1, uC2, 0.5 + 0.5 * sin(r.x * 2.0 + uTime * 0.4));
  col += rimCol * fres * (1.45 + uBeat * 0.75 + uBass * 0.5);
  col *= 0.88 + uBeat * 0.28 + uBass * 0.22;

  gl_FragColor = vec4(pow(aces(col), vec3(0.4545)), 1.0);
}`;

const FLOOR_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FLOOR_FRAG = /* glsl */ `
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
uniform float uPulse; uniform float uPulseA; uniform float uBass;
varying vec2 vUv;
float ln(float x, float w) { return smoothstep(w, 0.0, abs(fract(x + 0.5) - 0.5)); }
void main() {
  vec2 p = (vUv - 0.5) * 44.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float fade = smoothstep(17.0, 1.8, r);

  float rings  = ln(r * 0.55, 0.018);
  float spokes = ln(a / 6.2831853 * 36.0, 0.02) * smoothstep(2.0, 4.5, r);
  float grid = (rings * 0.32 + spokes * 0.18) * fade;

  float pulse = exp(-pow((r - uPulse) * 1.25, 2.0)) * uPulseA;
  float core  = exp(-r * 0.36) * (0.32 + uBass * 0.85);
  // Soft stage specular sheen
  float sheen = exp(-abs(p.x) * 0.38) * smoothstep(14.0, 0.0, r) * 0.16;

  vec3 gc = mix(uC3, uC2, smoothstep(2.0, 12.0, r));
  vec3 rgb = vec3(0.010, 0.008, 0.020)
           + gc * grid * (0.45 + uBass * 0.7)
           + uC1 * pulse * 1.15 * fade
           + mix(uC1, uC2, 0.35) * (core * 0.75 + sheen);
  float alpha = clamp(0.76 * smoothstep(21.0, 5.0, r) + grid * 0.45 + pulse * 0.7 + core, 0.0, 1.0);
  gl_FragColor = vec4(rgb, alpha);
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uC1; uniform vec3 uC3; uniform float uBass;
varying vec3 vDir;
void main() {
  float h = vDir.y;
  vec3 col = vec3(0.009, 0.007, 0.022);
  float horizon = exp(-pow((h + 0.03) * 4.2, 2.0));
  float mist = exp(-pow((h - 0.12) * 2.4, 2.0));
  col += mix(uC3, uC1, 0.5 + 0.5 * vDir.x) * horizon * (0.32 + uBass * 0.45);
  col += uC3 * mist * 0.10;
  gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}`;

const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;

const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  // Soft volumetric edge falloff so cone silhouette never looks like geometry
  float edge = pow(abs(dot(N, V)), 2.2);
  // Bright near fixture (vUv.y = 1), softly diffusing toward floor (vUv.y = 0)
  float lengthFade = smoothstep(0.0, 0.25, vUv.y) * pow(vUv.y, 1.15);
  float alpha = edge * lengthFade * uOpacity;
  gl_FragColor = vec4(uColor * 1.4, alpha);
}`;

/* -------------------------------------------------------------------------- */
/*  Hero: faceted chrome core + wire cage + gyroscope                          */
/* -------------------------------------------------------------------------- */

function HeroCore({
  audio,
  cols,
  lowPerformance,
  move,
}: {
  audio: AudioRef;
  cols: Cols;
  lowPerformance: boolean;
  move: number;
}) {
  const group = useRef<THREE.Group>(null);
  const cage = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const gyro = useRef<THREE.Group>(null);
  const lightA = useRef<THREE.PointLight>(null);
  const lightB = useRef<THREE.PointLight>(null);
  const lightC = useRef<THREE.PointLight>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBass: { value: 0 },
      uBeat: { value: 0 },
      uC1: { value: new THREE.Color() },
      uC2: { value: new THREE.Color() },
      uC3: { value: new THREE.Color() },
    }),
    [],
  );

  const glow = useMemo(() => getGlowTexture(), []);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const a = audio.current;

    uniforms.uTime.value = t;
    uniforms.uBass.value = a.bass;
    uniforms.uBeat.value = a.beat;
    uniforms.uC1.value.copy(cols.c1);
    uniforms.uC2.value.copy(cols.c2);
    uniforms.uC3.value.copy(cols.c3);

    if (group.current) {
      group.current.position.y = 0.95 + Math.sin(t * 0.7) * 0.08 * move;
      group.current.rotation.y += dt * 0.25 * move;
      group.current.rotation.x = Math.sin(t * 0.3) * 0.1 * move;
      group.current.scale.setScalar(1 + a.beat * 0.06 + a.bass * 0.08);
    }
    if (cage.current) {
      cage.current.rotation.y -= dt * 0.12 * move;
      cage.current.rotation.z += dt * 0.07 * move;
      cage.current.scale.setScalar(1 + a.bass * 0.18 + a.beat * 0.05);
    }
    if (halo.current) {
      halo.current.scale.setScalar(9 + a.bass * 3 + a.beat * 1.2);
      (halo.current.material as THREE.MeshBasicMaterial).opacity = 0.28 + a.bass * 0.35;
    }
    if (gyro.current) {
      gyro.current.children.forEach((ring, i) => {
        ring.rotation.y += dt * (0.35 + i * 0.17) * (i % 2 ? -1 : 1) * move;
        ring.rotation.x += dt * 0.05 * (i + 1) * move;
        const bead = ring.children[1];
        if (bead) {
          const R = 2.15 + i * 0.35;
          const th = t * (0.9 + i * 0.35) * (0.4 + move * 0.6);
          bead.position.set(Math.cos(th) * R, Math.sin(th) * R, 0);
          bead.scale.setScalar(1 + a.beat * 1.2);
        }
      });
    }
    if (lightA.current) lightA.current.intensity = 6 + a.beat * 16 + a.bass * 10;
    if (lightB.current) lightB.current.intensity = 6 + a.beat * 16 + a.mid * 10;
    if (lightC.current) lightC.current.intensity = 8 + a.high * 14;
  });

  const detail = lowPerformance ? 5 : 8;

  return (
    <>
      {/* soft aura behind the core */}
      <mesh ref={halo} position={[0, 0.95, -1.4]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glow}
          color={cols.c1}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <group ref={group} position={[0, 0.95, 0]}>
        <mesh>
          <icosahedronGeometry args={[1.25, detail]} />
          <shaderMaterial
            uniforms={uniforms}
            vertexShader={ORB_VERT}
            fragmentShader={ORB_FRAG}
          />
        </mesh>
        <mesh ref={cage}>
          <icosahedronGeometry args={[1.64, 3]} />
          <meshStandardMaterial
            color={cols.c2}
            emissive={cols.c1}
            emissiveIntensity={0.18}
            metalness={0.9}
            roughness={0.15}
            transparent
            opacity={0.1}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* physically-lit brushed chrome gyroscope rings */}
      <group ref={gyro} position={[0, 0.95, 0]}>
        {[cols.c1, cols.c2, cols.c3].map((c, i) => (
          <group key={i} rotation={[0.4 + i * 0.8, i * 0.5, i * 0.7]}>
            <mesh>
              <torusGeometry args={[2.15 + i * 0.35, 0.016, 12, 160]} />
              <meshStandardMaterial
                color="#e2e8f0"
                emissive={c}
                emissiveIntensity={0.45}
                metalness={0.95}
                roughness={0.12}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.055, 12, 12]} />
              <meshBasicMaterial color="#ffffff" toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>

      <pointLight ref={lightA} position={[-3, 2, 3]} color={cols.c1} distance={12} intensity={6} />
      <pointLight ref={lightB} position={[3, 2, 3]} color={cols.c2} distance={12} intensity={6} />
      <pointLight ref={lightC} position={[0, 4.5, -3]} color={cols.c3} distance={14} intensity={8} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Radial spectrum with mirrored reflection                                   */
/* -------------------------------------------------------------------------- */

function RadialBars({
  audio,
  cols,
  count,
  radius,
  width,
  maxH,
  bandStart = 0,
  bandSpan = BANDS,
  reflectionOpacity = 0.2,
}: {
  audio: AudioRef;
  cols: Cols;
  count: number;
  radius: number;
  width: number;
  maxH: number;
  bandStart?: number;
  bandSpan?: number;
  reflectionOpacity?: number;
}) {
  const main = useRef<THREE.InstancedMesh>(null);
  const refl = useRef<THREE.InstancedMesh>(null);
  const barLayout = useMemo(() => {
    const x = new Float32Array(count);
    const z = new Float32Array(count);
    const sinA = new Float32Array(count);
    const cosA = new Float32Array(count);
    const bandIdx = new Uint16Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const u = 1 - Math.abs(2 * t - 1);
      bandIdx[i] = bandStart + Math.min(bandSpan - 1, Math.floor(u * (bandSpan - 1)));
      const ang = t * Math.PI * 2;
      const sa = Math.sin(ang);
      const ca = Math.cos(ang);
      sinA[i] = sa;
      cosA[i] = ca;
      x[i] = sa * radius;
      z[i] = ca * radius;
    }
    return { x, z, sinA, cosA, bandIdx };
  }, [count, radius, bandStart, bandSpan]);

  const matArr = useMemo(() => new Float32Array(16), []);
  const mat = useMemo(() => new THREE.Matrix4(), []);

  useLayoutEffect(() => {
    const col = new THREE.Color();
    const stops = [cols.c1, cols.c2, cols.c3, cols.c1];
    for (let i = 0; i < count; i++) {
      const t = (i / count) * 3;
      const k = Math.min(Math.floor(t), 2);
      col.copy(stops[k]).lerp(stops[k + 1], t - k);
      main.current?.setColorAt(i, col);
      refl.current?.setColorAt(i, col);
    }
    if (main.current?.instanceColor) main.current.instanceColor.needsUpdate = true;
    if (refl.current?.instanceColor) refl.current.instanceColor.needsUpdate = true;
  }, [cols, count]);

  useFrame(() => {
    const m = main.current;
    const r = refl.current;
    if (!m || !r) return;
    const bands = audio.current.bands;
    const { x, z, sinA, cosA, bandIdx } = barLayout;
    const depth = width * 0.55;
    const e = matArr;
    // Column-major affine matrix for Y-rotation + scale(width, h, depth) + translate(px, py, pz)
    e[1] = 0;
    e[3] = 0;
    e[4] = 0;
    e[6] = 0;
    e[7] = 0;
    e[9] = 0;
    e[11] = 0;
    e[15] = 1;

    for (let i = 0; i < count; i++) {
      const v = bands[bandIdx[i]];
      const h = 0.04 + Math.pow(v, 0.85) * maxH;
      const sa = sinA[i];
      const ca = cosA[i];
      e[0] = ca * width;
      e[2] = -sa * width;
      e[5] = h;
      e[8] = sa * depth;
      e[10] = ca * depth;
      e[12] = x[i];
      e[14] = z[i];

      e[13] = FLOOR_Y + h * 0.5;
      mat.fromArray(e);
      m.setMatrixAt(i, mat);

      e[13] = FLOOR_Y - h * 0.5;
      mat.fromArray(e);
      r.setMatrixAt(i, mat);
    }
    m.instanceMatrix.needsUpdate = true;
    r.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh key={`m${count}`} ref={main} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        key={`r${count}`}
        ref={refl}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        renderOrder={3}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial
          toneMapped={false}
          transparent
          opacity={reflectionOpacity}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Arena floor + sky                                                          */
/* -------------------------------------------------------------------------- */

function ArenaFloor({ audio, cols }: { audio: AudioRef; cols: Cols }) {
  const uniforms = useMemo(
    () => ({
      uPulse: { value: 0 },
      uPulseA: { value: 0 },
      uBass: { value: 0 },
      uC1: { value: new THREE.Color() },
      uC2: { value: new THREE.Color() },
      uC3: { value: new THREE.Color() },
    }),
    [],
  );
  const glow = useMemo(() => getGlowTexture(), []);
  const glowRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const a = audio.current;
    uniforms.uPulse.value = Math.min(a.sinceBeat * 7.5, 18);
    uniforms.uPulseA.value = Math.exp(-a.sinceBeat * 1.1);
    uniforms.uBass.value = a.bass;
    uniforms.uC1.value.copy(cols.c1);
    uniforms.uC2.value.copy(cols.c2);
    uniforms.uC3.value.copy(cols.c3);
    if (glowRef.current) {
      const s = 7 + a.bass * 3 + a.beat * 1.5;
      glowRef.current.scale.set(s, s, 1);
      (glowRef.current.material as THREE.MeshBasicMaterial).opacity = 0.25 + a.bass * 0.4;
    }
  });

  return (
    <>
      <mesh position={[0, FLOOR_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[44, 44]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={FLOOR_VERT}
          fragmentShader={FLOOR_FRAG}
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh
        ref={glowRef}
        position={[0, FLOOR_Y + 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glow}
          color={cols.c1}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

function Sky({ audio, cols }: { audio: AudioRef; cols: Cols }) {
  const uniforms = useMemo(
    () => ({
      uBass: { value: 0 },
      uC1: { value: new THREE.Color() },
      uC3: { value: new THREE.Color() },
    }),
    [],
  );
  useFrame(() => {
    uniforms.uBass.value = audio.current.bass;
    uniforms.uC1.value.copy(cols.c1);
    uniforms.uC3.value.copy(cols.c3);
  });
  return (
    <mesh renderOrder={-10}>
      <sphereGeometry args={[60, 32, 24]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={SKY_VERT}
        fragmentShader={SKY_FRAG}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/* -------------------------------------------------------------------------- */
/*  Lasers                                                                     */
/* -------------------------------------------------------------------------- */

function Lasers({
  audio,
  cols,
  count,
  move,
}: {
  audio: AudioRef;
  cols: Cols;
  count: number;
  move: number;
}) {
  const root = useRef<THREE.Group>(null);
  const targetVec = useMemo(() => new THREE.Vector3(), []);

  const beamGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.04, 1.55, 16, 20, 1, true);
    // Point cone tip at origin and fan outward along +Z for lookAt()
    g.translate(0, -8, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  const emitters = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => {
        const a = (i / count) * Math.PI * 2;
        return [Math.cos(a) * 6.8, 6.2, Math.sin(a) * 6.8 - 1] as [number, number, number];
      }),
    [count],
  );

  const beamUniformsList = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        uColor: { value: [cols.c1, cols.c2, cols.c3][i % 3].clone() },
        uOpacity: { value: 0.22 },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [count],
  );

  const paletteArr = useMemo(() => [cols.c1, cols.c2, cols.c3], [cols]);

  useFrame(({ clock }) => {
    const g = root.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const a = audio.current;

    g.children.forEach((child, i) => {
      const dir = i % 2 ? -1 : 1;
      const ang = t * (0.22 + (i % 3) * 0.06) * dir * (0.3 + move * 0.7) + i * 1.7;
      const R = 1.6 + (0.5 + 0.5 * Math.sin(t * 0.4 + i)) * 5.2;
      targetVec.set(Math.cos(ang) * R, FLOOR_Y, Math.sin(ang) * R);
      child.lookAt(targetVec);

      const u = beamUniformsList[i];
      if (u) {
        u.uColor.value.copy(paletteArr[i % 3]);
        u.uOpacity.value = 0.14 + a.beat * 0.16 + a.mid * 0.16;
      }
    });
  });

  return (
    <group ref={root}>
      {emitters.map((p, i) => (
        <group key={i} position={p}>
          <mesh geometry={beamGeo} frustumCulled={false}>
            <shaderMaterial
              vertexShader={BEAM_VERT}
              fragmentShader={BEAM_FRAG}
              uniforms={beamUniformsList[i]}
              transparent
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Chrome shards + stardust                                                   */
/* -------------------------------------------------------------------------- */

function Shards({
  audio,
  cols,
  count,
  move,
}: {
  audio: AudioRef;
  cols: Cols;
  count: number;
  move: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const data = useMemo(() => {
    const r = mulberry32(3);
    return Array.from({ length: count }).map(() => ({
      rad: 3.8 + r() * 3.4,
      ang: r() * Math.PI * 2,
      spd: (0.08 + r() * 0.18) * (r() < 0.5 ? -1 : 1),
      y: -0.6 + r() * 4.4,
      s: 0.08 + r() * 0.2,
      ph: r() * Math.PI * 2,
      rx: r() * 6,
      rz: r() * 6,
    }));
  }, [count]);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const list = [cols.c1, cols.c2, cols.c3];
    for (let i = 0; i < count; i++) m.setColorAt(i, list[i % 3]);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [cols, count]);

  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    const a = audio.current;
    data.forEach((d, i) => {
      const ang = d.ang + t * d.spd * (0.3 + move * 0.7);
      dummy.position.set(
        Math.cos(ang) * d.rad,
        d.y + Math.sin(t * 0.7 + d.ph) * 0.25 * move,
        Math.sin(ang) * d.rad - 1,
      );
      dummy.rotation.set(t * 0.6 * move + d.rx, t * 0.5 * move + d.rz, 0);
      dummy.scale.set(d.s * 0.7, d.s * 1.5, d.s * 0.7).multiplyScalar(1 + a.bands[(i * 3) % BANDS] * 1.3);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh key={count} ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial
        color="#ffffff"
        transparent
        opacity={0.72}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

function Stardust({
  audio,
  count,
  move,
}: {
  audio: AudioRef;
  count: number;
  move: number;
}) {
  const group = useRef<THREE.Group>(null);
  const mat = useRef<THREE.PointsMaterial>(null);

  const { positions, colors } = useMemo(() => {
    const r = mulberry32(99);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const a = new THREE.Color('#ff6fd0');
    const b = new THREE.Color('#7ff3ff');
    for (let i = 0; i < count; i++) {
      const rad = 3 + r() * 11;
      const th = r() * Math.PI * 2;
      positions[i * 3] = Math.cos(th) * rad;
      positions[i * 3 + 1] = -1.2 + r() * 9;
      positions[i * 3 + 2] = Math.sin(th) * rad - 2;
      const c = a.clone().lerp(b, r());
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    return { positions, colors };
  }, [count]);

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += Math.min(delta, 0.05) * 0.03 * move;
    if (mat.current) mat.current.size = 0.05 * (1 + audio.current.high * 0.9);
  });

  return (
    <group ref={group}>
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          ref={mat}
          size={0.05}
          vertexColors
          transparent
          opacity={0.8}
          sizeAttenuation
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Camera                                                                     */
/* -------------------------------------------------------------------------- */

function CameraRig({ audio, move }: { audio: AudioRef; move: number }) {
  const { camera } = useThree();

  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    if (c.isPerspectiveCamera) {
      c.fov = 44;
      c.near = 0.1;
      c.far = 200;
      c.updateProjectionMatrix();
    }
  }, [camera]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    camera.position.set(
      Math.sin(t * 0.15) * 1.4 * move,
      2.6 + Math.sin(t * 0.11) * 0.25 * move,
      11.8 - audio.current.beat * 0.1 * move,
    );
    camera.lookAt(0, 0.35, 0);
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Scene                                                                      */
/* -------------------------------------------------------------------------- */

export default function PartyScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  bands,
}: SceneProps) {
  const cols = useMemo(() => buildCols(palette), [palette]);

  const audio = useRef<Audio>({
    bands: new Float32Array(BANDS),
    bass: 0,
    mid: 0,
    high: 0,
    beat: 0,
    sinceBeat: 9,
    prevPhase: 0,
    prevBass: 0,
  });

  const move = reducedMotion ? 0.15 : isPlaying ? 1 : 0.3;

  // Single source of truth for all audio-reactive values.
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const a = audio.current;
    const liveBands = bands && bands.length > 0 ? bands : audioEngine.isLiveActive() ? audioEngine.sample(dt, intensity, undefined, isPlaying).bands : undefined;
    const live = !!liveBands && liveBands.length > 0 && isPlaying;
    const amp = (isPlaying ? Math.max(intensity, 0.25) : 0.06) * (reducedMotion ? 0.35 : 1);
    const phase = ((t * BPM) / 60) % 1;
    const kick = isPlaying ? Math.pow(1 - phase, 3) : 0;

    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;

    for (let i = 0; i < BANDS; i++) {
      const f = i / (BANDS - 1);
      let v: number;
      if (live) {
        const raw = liveBands![Math.min(liveBands!.length - 1, Math.floor(f * (liveBands!.length - 1)))];
        v = (raw > 1 ? raw / 255 : raw) * amp;
      } else {
        const base = 0.35 + 0.65 * Math.pow(1 - f, 1.5);
        const wobble = 0.5 + 0.5 * Math.sin(t * (1.3 + f * 3) + i * 0.9);
        v = (base * wobble * 0.55 + kick * (1 - f) * 0.5) * amp;
      }
      v = Math.min(v, 1);
      const rate = v > a.bands[i] ? 18 : 6;
      a.bands[i] += (v - a.bands[i]) * (1 - Math.exp(-dt * rate));

      if (i < 9) bassSum += a.bands[i];
      else if (i < 31) midSum += a.bands[i];
      else highSum += a.bands[i];
    }
    a.bass = bassSum / 9;
    a.mid = midSum / 22;
    a.high = highSum / 33;

    // Beat detection
    let hit = false;
    if (live) hit = a.bass - a.prevBass > 0.08 && a.sinceBeat > 0.28;
    else hit = isPlaying && phase < a.prevPhase;
    if (hit) {
      a.beat = reducedMotion ? 0.25 : 1;
      a.sinceBeat = 0;
    }
    a.beat = Math.max(a.beat - dt * 4, 0);
    a.sinceBeat += dt;
    a.prevPhase = phase;
    a.prevBass = a.bass;
  });

  return (
    <>
      <fog attach="fog" args={['#07040f', 14, 38]} />
      <ambientLight intensity={0.25} />
      <spotLight position={[0, 9, 4]} angle={0.6} penumbra={1} intensity={45} color="#E8DFFF" />

      {CAMERA_RIG && <CameraRig audio={audio} move={move} />}
      <Sky audio={audio} cols={cols} />
      <ArenaFloor audio={audio} cols={cols} />

      <HeroCore audio={audio} cols={cols} lowPerformance={lowPerformance} move={move} />

      {/* three-ring radial spectrum */}
      <RadialBars
        audio={audio}
        cols={cols}
        count={lowPerformance ? 56 : 96}
        radius={3.0}
        width={0.12}
        maxH={1.6}
      />
      <RadialBars
        audio={audio}
        cols={cols}
        count={lowPerformance ? 40 : 64}
        radius={2.15}
        width={0.09}
        maxH={0.8}
        bandStart={4}
        bandSpan={40}
        reflectionOpacity={0.15}
      />
      <RadialBars
        audio={audio}
        cols={cols}
        count={lowPerformance ? 72 : 120}
        radius={4.1}
        width={0.07}
        maxH={0.7}
        bandStart={16}
        bandSpan={48}
        reflectionOpacity={0.12}
      />

      <Lasers audio={audio} cols={cols} count={lowPerformance ? 6 : 12} move={move} />
      <Shards audio={audio} cols={cols} count={lowPerformance ? 14 : 30} move={move} />
      <Stardust audio={audio} count={lowPerformance ? 120 : 280} move={move} />
    </>
  );
}
